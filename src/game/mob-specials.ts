/*
 *
 * Pure rule helpers for the sewer mobs whose behaviour is not expressible by a
 * static combat profile: Swarm.defenseProc split, Slime.damage compression,
 * Mob.defenseSkill/surprisedBy (Snake's evasion and sneak-attack response),
 * Crab.baseSpeed, and the Rat -> Albino rare replacement plus Albino.attackProc.
 *
 * Pinned upstream: 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 * This module does not mutate actors, allocate ids, read the clock or import UI.
 * Callers own state mutation, scheduler insertion and content factories. The
 * Source line references are in the pinned upstream source.
 */
import type { Cell, ComponentState, ContentId, LevelId } from './contracts'

/** Must match CONTENT_CODEC_IDS.swarm in content.ts. */
export const SWARM_CODEC_ID = 'content:swarm' as const satisfies ContentId
export const SWARM_ID = 'mob:swarm' as const satisfies ContentId
export const ALBINO_ID = 'mob:albino' as const satisfies ContentId
export const ALBINO_PARENT_ID = 'mob:rat' as const satisfies ContentId
export const SNAKE_ID = 'mob:snake' as const satisfies ContentId
export const CRAB_ID = 'mob:crab' as const satisfies ContentId

/** Swarm.java L57. */
export const SWARM_SPLIT_DELAY = 1
/** Swarm.java L90 (`HP >= damage + 2`). */
export const SWARM_SPLIT_MIN_HP_SURPLUS = 2
/** Swarm.java L45-L49, inherited by a fresh clone before `clone.HP` is assigned. */
export const SWARM_HT = 50
export const SWARM_MAX_LEVEL = 9
/** Swarm.split() L130. */
export const SWARM_CLONE_EXPERIENCE = 0
/** Slime.java L61. */
export const SLIME_COMPRESSION_THRESHOLD = 5
/** Snake.java L39. */
export const SNAKE_DEFENSE_SKILL = 25
/** Crab.java L36. */
export const CRAB_BASE_SPEED = 2
/** Mob.java baseSpeed default; every other sewer mob in this task. */
export const DEFAULT_MOB_BASE_SPEED = 1
/** Albino.java L36-L40 plus inherited Rat.java L36-L40. */
export const ALBINO_RULE = {
  id: ALBINO_ID,
  parentId: ALBINO_PARENT_ID,
  hp: 12,
  ht: 12,
  defenseSkill: 2,
  attackSkill: 8,
  damageMin: 1,
  damageMax: 4,
  /** Additional Rat.drRoll() roll after Char's always-present NormalIntRange(0,0). */
  armorRollMin: 0,
  armorRollMax: 1,
  speed: 1,
  flying: false,
  experience: 2,
  maxLevel: 5,
  initialAi: 'sleeping',
  lootChance: 1,
} as const

/** MobSpawner.swapMobAlts L245 with no RatSkull: float32(1/50). */
export const ALBINO_ALT_CHANCE = Math.fround(1 / 50)
/** Albino.java L39-L40. */
export const ALBINO_LOOT_CHANCE = 1

export interface IntRandom {
  Int(max: number): number
}
export interface FloatRandom {
  Float(): number
}
export interface NormalFloatRandom {
  NormalFloat(min: number, max: number): number
}
export interface AlbinoProcRandom extends IntRandom, NormalFloatRandom {}

function requireInteger(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value)) throw new RangeError(`${label} must be a safe integer`)
  return value as number
}

function requireNonNegativeInteger(value: unknown, label: string): number {
  const result = requireInteger(value, label)
  if (result < 0) throw new RangeError(`${label} must be non-negative`)
  return result
}

function requireFiniteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`${label} must be finite`)
  return value
}

function requireRoll(value: unknown): number {
  const roll = requireFiniteNumber(value, 'roll')
  if (roll < 0 || roll >= 1) throw new RangeError('roll must be in [0, 1)')
  return roll
}

/** Swarm generation codec is the only persistent split state (Swarm.java L63-L74). */
export function readSwarmGeneration(components: readonly ComponentState[]): number | null {
  const component = components.find(candidate => candidate.typeId === SWARM_CODEC_ID && candidate.version === 1)
  if (!component) return null
  const generation = component.data.generation
  return Number.isSafeInteger(generation) && Number(generation) >= 0 ? Number(generation) : null
}

// ---------------------------------------------------------------------------
// Swarm.defenseProc split (Swarm.java L88-L120, L127-L143)
// ---------------------------------------------------------------------------

export interface SwarmSplitTerrain {
  readonly width: number
  readonly solid: readonly boolean[]
  /** Level avoid[] = Terrain.AVOID, needed for flying clones (Swarm.java L97). */
  readonly avoid?: readonly boolean[]
  readonly passable: readonly boolean[]
  /** Level openSpace[]; irrelevant while Swarm has no LARGE property. */
  readonly openSpace?: readonly boolean[]
}

export interface SwarmSplitMob {
  readonly hp: number
  readonly pos: Cell
  readonly levelId: LevelId
  readonly generation: number
}

export interface SwarmClonePlan {
  readonly typeId: ContentId
  readonly levelId: LevelId
  readonly pos: Cell
  /** GameScene.add(L1194-L1203) canonical headless equivalent: ceil(now + SPLIT_DELAY). */
  readonly time: number
  readonly priority: -20
  readonly active: true
  readonly hp: number
  readonly ht: number
  readonly generation: number
  readonly experience: 0
  readonly maxLevel: number
  readonly ai: 'hunting'
  readonly target: null
  readonly enemyId: null
  readonly enemySeen: false
  readonly alerted: false
  readonly flying: true
  readonly components: readonly ComponentState[]
}

export interface SwarmSplitPlan {
  readonly split: boolean
  /** HP after `HP -= clone.HP`, BEFORE the ordinary post-DR hit is applied. */
  readonly parentHpAfterSplit: number
  readonly candidates: readonly Cell[]
  readonly clone: SwarmClonePlan | null
  readonly random: {
    readonly intCalls: 0 | 1
    readonly chosenIndex: number | null
  }
  readonly actorChanges: {
    readonly allocateActorId: boolean
    readonly add: readonly SwarmClonePlan[]
    readonly remove: readonly []
    /** Dungeon.level.occupyCell(clone) L113; the Web map has no occupancy array. */
    readonly occupyCell: Cell | null
    /** Pushing is a VFX actor (Pushing.java); never authoritative headless state. */
    readonly pushing: { readonly from: Cell; readonly to: Cell } | null
  }
}

function validateSwarmTerrain(terrain: SwarmSplitTerrain): void {
  const width = requireInteger(terrain.width, 'terrain.width')
  if (width <= 0) throw new RangeError('terrain.width must be positive')
  if (!Array.isArray(terrain.solid) || !Array.isArray(terrain.passable)) throw new RangeError('terrain.solid/passable must be arrays')
  if (terrain.solid.length === 0 || terrain.solid.length % width !== 0) throw new RangeError('terrain length must be a positive multiple of width')
  if (terrain.passable.length !== terrain.solid.length) throw new RangeError('terrain.passable length must equal terrain.solid length')
  if (terrain.avoid !== undefined && terrain.avoid.length !== terrain.solid.length) throw new RangeError('terrain.avoid length must equal terrain.solid length')
  if (terrain.openSpace !== undefined && terrain.openSpace.length !== terrain.solid.length) throw new RangeError('terrain.openSpace length must equal terrain.solid length')
}

/**
 * Swarm.java L91-L101. Neighbour order is exactly +1, -1, +width, -width;
 * that order determines Random.element()'s result. `occupied` must contain every
 * current actor position on the level (Actor.findChar(cell) == null).
 */
export function swarmSplitCandidates(
  terrain: SwarmSplitTerrain,
  pos: Cell,
  occupied: ReadonlySet<Cell>,
  large = false,
): Cell[] {
  validateSwarmTerrain(terrain)
  const cell = requireNonNegativeInteger(pos, 'pos')
  if (cell >= terrain.solid.length) throw new RangeError('pos is outside terrain')
  const neighbours = [cell + 1, cell - 1, cell + terrain.width, cell - terrain.width]
  const candidates: Cell[] = []
  for (const neighbour of neighbours) {
    // Upstream indexes directly; border maps mark those cells solid. The bounds
    // guard only keeps malformed Web maps from reading negative/out-of-range flags.
    if (neighbour < 0 || neighbour >= terrain.solid.length) continue
    if (
      terrain.solid[neighbour] !== true
      && !occupied.has(neighbour)
      && (terrain.passable[neighbour] === true || terrain.avoid?.[neighbour] === true)
      && (!large || terrain.openSpace?.[neighbour] === true)
    ) {
      candidates.push(neighbour)
    }
  }
  return candidates
}

/**
 * Swarm.defenseProc split. Call after the melee hit has already been rolled and
 * with `preArmorDamage` = Char.java L483's `Math.round(dmg)` (post damageRoll,
 * pre DR). This function performs ONLY the split; the caller must still apply
 * `max(preArmorDamage - dr, 0)` to the parent as normal.
 */
export function swarmSplit(
  mob: SwarmSplitMob,
  preArmorDamage: number,
  terrain: SwarmSplitTerrain,
  occupied: ReadonlySet<Cell>,
  random: IntRandom,
  now: number,
  large = false,
): SwarmSplitPlan {
  const hp = requireNonNegativeInteger(mob.hp, 'mob.hp')
  const damage = requireInteger(preArmorDamage, 'preArmorDamage')
  const generation = requireNonNegativeInteger(mob.generation, 'mob.generation')
  const time = requireFiniteNumber(now, 'now')
  if (hp < damage + SWARM_SPLIT_MIN_HP_SURPLUS) {
    return {
      split: false,
      parentHpAfterSplit: hp,
      candidates: [],
      clone: null,
      random: { intCalls: 0, chosenIndex: null },
      actorChanges: { allocateActorId: false, add: [], remove: [], occupyCell: null, pushing: null },
    }
  }

  const candidates = swarmSplitCandidates(terrain, mob.pos, occupied, large)
  if (candidates.length === 0) {
    return {
      split: false,
      parentHpAfterSplit: hp,
      candidates,
      clone: null,
      random: { intCalls: 0, chosenIndex: null },
      actorChanges: { allocateActorId: false, add: [], remove: [], occupyCell: null, pushing: null },
    }
  }

  // Random.element(ArrayList) = toArray()[Int(size)], preserving L93 order.
  const chosenIndex = random.Int(candidates.length)
  if (!Number.isInteger(chosenIndex) || chosenIndex < 0 || chosenIndex >= candidates.length) {
    throw new RangeError('random.Int(candidates.length) returned an invalid index')
  }
  const clonePos = candidates[chosenIndex]!
  // Java int division truncates toward zero; the L90 gate makes it positive.
  const cloneHp = Math.trunc((hp - damage) / 2)
  const parentHpAfterSplit = hp - cloneHp
  const cloneGeneration = generation + 1
  const clone: SwarmClonePlan = {
    typeId: SWARM_ID,
    levelId: mob.levelId,
    pos: clonePos,
    time: Math.ceil(Math.fround(time + SWARM_SPLIT_DELAY)),
    priority: -20,
    active: true,
    hp: cloneHp,
    ht: SWARM_HT,
    generation: cloneGeneration,
    experience: SWARM_CLONE_EXPERIENCE,
    maxLevel: SWARM_MAX_LEVEL,
    ai: 'hunting',
    target: null,
    enemyId: null,
    enemySeen: false,
    alerted: false,
    flying: true,
    components: [{
      typeId: SWARM_CODEC_ID,
      version: 1,
      data: { generation: cloneGeneration },
    }],
  }

  return {
    split: true,
    parentHpAfterSplit,
    candidates,
    clone,
    random: { intCalls: 1, chosenIndex },
    actorChanges: {
      allocateActorId: true,
      add: [clone],
      remove: [],
      occupyCell: clonePos,
      pushing: { from: mob.pos, to: clonePos },
    },
  }
}

// ---------------------------------------------------------------------------
// Slime.damage compression (Slime.java L57-L67)
// ---------------------------------------------------------------------------

/**
 * Slime.damage compression. `incomingDamage` is the damage reaching Slime.damage,
 * i.e. AFTER Char.attack has subtracted DR / run attackProc (Char.java L483-L511).
 * It applies to every damage source, not only melee.
 *
 * Java evaluates each float operation with float32 rounding, then casts the
 * final float product to int with truncation toward zero (Slime.java L65).
 * `scaleFactor` is AscensionChallenge.statModifier(); this slice only permits 1.
 */
export function slimeCompressedDamage(incomingDamage: number, scaleFactor = 1): number {
  const damage = requireInteger(incomingDamage, 'incomingDamage')
  const scale = requireFiniteNumber(scaleFactor, 'scaleFactor')
  if (scale <= 0) throw new RangeError('scaleFactor must be positive')
  const factor = Math.fround(scale)
  let scaled = Math.fround(Math.fround(damage) / factor)
  if (scaled >= SLIME_COMPRESSION_THRESHOLD) {
    // 4 + (float)(sqrt(8*(scaled-4)+1)-1)/2, with Java float rounding per step.
    const radicand = Math.fround(Math.fround(8 * Math.fround(scaled - 4)) + 1)
    const rootTerm = Math.fround(Math.fround(Math.sqrt(radicand) - 1) / 2)
    scaled = Math.fround(4 + rootTerm)
  }
  return Math.trunc(Math.fround(scaled * factor))
}

// ---------------------------------------------------------------------------
// Shared Mob.defenseSkill / surprisedBy (Mob.java L818-L840, L906-L914)
// ---------------------------------------------------------------------------

export interface MobSurpriseDefender {
  readonly alignment: 'ally' | 'neutral' | 'enemy'
  readonly paralysed: number
  readonly enemySeen: boolean
  /** Mob id; used for Piranha's overridden `surprisedBy`. */
  readonly typeId?: string
  /** Mob.state == SLEEPING. */
  readonly sleeping?: boolean
  /** Mob.fieldOfView from the mob's last act(); null means "not valid". */
  readonly fieldOfView: readonly boolean[] | null
  /** Dungeon.level.length(), compared with fieldOfView.length exactly as L912. */
  readonly levelLength: number
}

export interface MobSurpriseAttacker {
  readonly isHero: boolean
  readonly pos: Cell
  readonly invisible: number
  /** Hero.canSurpriseAttack(): false for insufficient STR or Flail. */
  readonly canSurpriseAttack: boolean
}

function validateDefender(defender: MobSurpriseDefender): void {
  if (!['ally', 'neutral', 'enemy'].includes(defender.alignment)) throw new RangeError('invalid alignment')
  requireNonNegativeInteger(defender.paralysed, 'defender.paralysed')
  requireNonNegativeInteger(defender.levelLength, 'defender.levelLength')
}

function validateAttacker(attacker: MobSurpriseAttacker): void {
  requireNonNegativeInteger(attacker.pos, 'attacker.pos')
  requireNonNegativeInteger(attacker.invisible, 'attacker.invisible')
}

/**
 * Mob.surprisedBy (L910-L914). The attacker must be the hero, and at least one of
 * invisibility / last-turn enemySeen=false / current FOV missing the hero must
 * hold. `attacking` false skips the hero's canSurpriseAttack gate.
 */
export function mobSurprisedBy(
  defender: MobSurpriseDefender,
  attacker: MobSurpriseAttacker,
  attacking = true,
): boolean {
  validateDefender(defender)
  validateAttacker(attacker)
  if (!attacker.isHero) return false
  const fovValid = defender.fieldOfView !== null && defender.fieldOfView.length === defender.levelLength
  // `Piranha.surprisedBy`: ignores `enemySeen` and uses SLEEPING/FOV/invisibility.
  if (defender.typeId === 'mob:piranha' && (!attacking || attacker.canSurpriseAttack)) {
    return defender.sleeping === true || !(fovValid && defender.fieldOfView![attacker.pos] === true) || attacker.invisible > 0
  }
  const hidden = attacker.invisible > 0
    || !defender.enemySeen
    || (fovValid && defender.fieldOfView![attacker.pos] !== true)
  return hidden && (!attacking || attacker.canSurpriseAttack)
}

/**
 * Mob.defenseSkill (L818-L840), excluding the GuidingLight/cleric branch that is
 * outside the no-talent slice. Snake's entire evasion rule is this inherited hook
 * with baseDefenseSkill=25; it has no Snake-specific dodge override.
 */
export function mobDefenseSkill(
  baseDefenseSkill: number,
  defender: MobSurpriseDefender,
  attacker: MobSurpriseAttacker,
  attacking = true,
): number {
  const base = requireNonNegativeInteger(baseDefenseSkill, 'baseDefenseSkill')
  const surprised = mobSurprisedBy(defender, attacker, attacking)
  if (!surprised && defender.paralysed === 0 && !(defender.alignment === 'ally' && attacker.isHero)) return base
  return 0
}

/**
 * Char.hit L627-L644: an invisible attacker that can surprise sets acuStat to
 * INFINITE_ACCURACY, so the two Random.Float hit rolls are skipped entirely.
 * Infinite evasion still wins when both flags are present (rollMelee already
 * checks infiniteEvasion first).
 */
export function invisibleSurpriseAccuracy(
  attacker: Pick<MobSurpriseAttacker, 'invisible' | 'canSurpriseAttack'>,
): boolean {
  const invisible = requireNonNegativeInteger(attacker.invisible, 'attacker.invisible')
  return invisible > 0 && attacker.canSurpriseAttack
}

// ---------------------------------------------------------------------------
// Speed / action delay (Mob.java L790-L794, L901-L904; Char.java L770-L783)
// ---------------------------------------------------------------------------

/**
 * Movement delay for a mob with no slow/haste/adrenaline buffs and no Ascension
 * modifier: `1 / speed()` = `1 / baseSpeed` (Mob.java L901-L904, Char.java L770).
 * Crab's baseSpeed=2 therefore spends 0.5 per step.
 */
export function mobMoveDelay(baseSpeed: number): number {
  const speed = requireFiniteNumber(baseSpeed, 'baseSpeed')
  if (speed <= 0) throw new RangeError('baseSpeed must be positive')
  return Math.fround(1 / Math.fround(speed))
}

/** Mob.attackDelay is 1 unless Adrenaline is present (Mob.java L790-L794). */
export function mobAttackDelay(): number {
  return 1
}

export function mobActionDelay(baseSpeed: number, action: 'move' | 'attack'): number {
  if (action === 'move') return mobMoveDelay(baseSpeed)
  if (action === 'attack') return mobAttackDelay()
  throw new RangeError(`unknown mob action ${String(action)}`)
}

// ---------------------------------------------------------------------------
// Rat -> Albino rare replacement (MobSpawner.java L243-L262) and Albino attack
// ---------------------------------------------------------------------------

/**
 * MobSpawner.swapMobAlts draws exactly one Random.Float() per rotation entry and
 * then checks `< altChance`; callers pass that already-drawn roll here. Non-Rat
 * entries stay unchanged, but the Float is still consumed upstream.
 * RatSkull.exoticChanceMultiplier is 1 in this no-trinket slice; ALBINO_ALT_CHANCE
 * is float32(1/50) exactly.
 */
export function resolveAlbinoAlt(typeId: ContentId, roll: number): ContentId {
  const value = requireRoll(roll)
  if (typeId !== ALBINO_PARENT_ID) return typeId
  return value < ALBINO_ALT_CHANCE ? ALBINO_ID : typeId
}

export interface AlbinoBleedingRoll {
  /** Random.NormalFloat(2,3) passed to Bleeding.set (Albino.java L47). */
  readonly firstRoll: number
  /** The second NormalFloat(level/2, level) inside Bleeding.set. */
  readonly proposedLevel: number
  /** Bleeding.set only raises an existing level; equal/higher existing wins. */
  readonly storedLevel: number
  readonly changed: boolean
}

export interface AlbinoAttackProcResult {
  readonly damage: number
  readonly bleeding: AlbinoBleedingRoll | null
  readonly randomCalls: { readonly int: 0 | 1; readonly normalFloat: 0 | 2 }
}

/**
 * Albino.attackProc (Albino.java L43-L51). Call AFTER DR/attackProc damage is
 * final and BEFORE the target receives that damage (Char.java L483-L511).
 *
 * draws: 0 when damage <= 0; 1 Int(2) when damage > 0; if Int(2) == 0 then
 * 2 NormalFloat calls (four Random.Float draws), the second being Bleeding.set's
 * own reroll. The returned storedLevel must be applied directly, never re-rolled.
 * Bleeding.settle/act RNG is a Buff-task dependency outside this module.
 */
export function albinoAttackProc(
  damage: number,
  random: AlbinoProcRandom,
  existingBleedingLevel = 0,
): AlbinoAttackProcResult {
  const value = requireInteger(damage, 'damage')
  const existing = requireFiniteNumber(existingBleedingLevel, 'existingBleedingLevel')
  if (existing < 0) throw new RangeError('existingBleedingLevel must be non-negative')
  if (value <= 0) return { damage: value, bleeding: null, randomCalls: { int: 0, normalFloat: 0 } }

  const proc = random.Int(2)
  if (proc !== 0) return { damage: value, bleeding: null, randomCalls: { int: 1, normalFloat: 0 } }

  const firstRoll = random.NormalFloat(2, 3)
  const proposedLevel = random.NormalFloat(Math.fround(firstRoll / 2), firstRoll)
  const changed = proposedLevel > existing
  return {
    damage: value,
    bleeding: {
      firstRoll,
      proposedLevel,
      storedLevel: changed ? proposedLevel : existing,
      changed,
    },
    randomCalls: { int: 1, normalFloat: 2 },
  }
}

// ---------------------------------------------------------------------------
// Limited loot rolls (Mob.java L1096-L1133; Swarm L145-L155; Slime L69-L83)
// ---------------------------------------------------------------------------

export function mobLootEligible(heroLevel: number, maxLevel: number): boolean {
  const hero = requireNonNegativeInteger(heroLevel, 'heroLevel')
  const max = requireNonNegativeInteger(maxLevel, 'maxLevel')
  return hero <= max + 2
}

/** Swarm.lootChance L146-L149. Count is Dungeon.LimitedDrops.SWARM_HP.count. */
export function swarmLootChance(generation: number, limitedCount: number): number {
  const gen = requireNonNegativeInteger(generation, 'generation')
  const count = requireNonNegativeInteger(limitedCount, 'limitedCount')
  const base = Math.fround(1 / Math.fround(6 * (gen + 1)))
  const limited = Math.fround(Math.fround(5 - count) / 5)
  return Math.fround(base * limited)
}

/** Slime.lootChance L69-L74. Count is Dungeon.LimitedDrops.SLIME_WEP.count. */
export function slimeLootChance(limitedCount: number): number {
  const count = requireNonNegativeInteger(limitedCount, 'limitedCount')
  const decay = Math.fround(Math.pow(1 / 4, count))
  return Math.fround(Math.fround(0.2) * decay)
}

export interface LootRoll {
  readonly chance: number
  readonly roll: number
  readonly drop: boolean
}

export interface LimitedLootRoll extends LootRoll {
  readonly limitedCountAfter: number
}

/**
 * Mob.rollToDropLoot L1096-L1107: one Random.Float() is consumed whenever the
 * hero-level gate passed, even when lootChance() is 0 or negative.
 */
function rollLoot(random: FloatRandom, chance: number): LootRoll {
  const value = requireFiniteNumber(chance, 'chance')
  const roll = random.Float()
  return { chance: value, roll, drop: roll < value }
}

export function rollSwarmLoot(random: FloatRandom, generation: number, limitedCount: number): LimitedLootRoll {
  const chance = swarmLootChance(generation, limitedCount)
  const result = rollLoot(random, chance)
  return { ...result, limitedCountAfter: limitedCount + (result.drop ? 1 : 0) }
}

export function rollSlimeLoot(random: FloatRandom, limitedCount: number): LimitedLootRoll {
  const chance = slimeLootChance(limitedCount)
  const result = rollLoot(random, chance)
  return { ...result, limitedCountAfter: limitedCount + (result.drop ? 1 : 0) }
}

/** Albino has lootChance=1f but still draws once; Float() is always < 1. */
export function rollAlbinoLoot(random: FloatRandom): LootRoll {
  return rollLoot(random, ALBINO_LOOT_CHANCE)
}
