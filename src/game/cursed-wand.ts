/*
 * Cursed wand rules, pinned upstream 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 *
 * Upstream source read in full for this module:
 *   items/wands/CursedWand.java
 *   items/wands/Wand.java (cursed branch of the zapper, wandUsed)
 *   actors/buffs/Burning.java / Frost.java / Ooze.java / Poison.java
 *   actors/buffs/Paralysis.java / Recharging.java / Hex.java
 *   actors/blobs/Fire.java / ToxicGas.java / ConfusionGas.java / ParalyticGas.java
 *   actors/blobs/Freezing.java / Regrowth.java
 *   levels/traps/BurningTrap.java / ChillingTrap.java / ShockingTrap.java
 *   levels/traps/GeyserTrap.java / FlockTrap.java / SummoningTrap.java
 *   levels/traps/CursingTrap.java
 *   items/scrolls/ScrollOfTeleportation.java (teleportChar, randomRespawnCell)
 *   items/scrolls/ScrollOfMirrorImage.java (spawnImages)
 *   items/bombs/Bomb.java (ConjuredBomb)
 *   items/wands/WandOfBlastWave.java (BlastWave is VFX-only)
 *   mechanics/ConeAOE.java
 *   items/trinkets/WondrousResin.java (chance source; trinkets are not ported)
 *
 * Everything in this module is engine-free: the world mutation and RNG are
 * explicit callbacks on CursedWandHost. `engine.ts` owns the single zap branch
 * that builds the host, then applies Wand.wandUsed's charge/time rules.
 *
 * Draw order is part of the contract and mirrors upstream exactly:
 *   1. `Random.Float()` for WondrousResin.positiveCurseEffectChance() whenever
 *      the user is the hero (chance is 0 here because trinkets are not
 *      ported), so the draw is still consumed.
 *   2. `Random.chances({60,30,9,1})` for the effect category.
 *   3. repeated `Random.element(list)` until `valid()` accepts the effect.
 *      Unimplemented effects still run their real `valid()` predicates, so
 *      the re-roll count does not change.
 *
 * Effects whose runtime dependencies are not ported are deliberately NOT
 * replaced by another effect. They are selected exactly as upstream, then
 * reported as `unavailable` with a reason so the engine can record the gap in
 * the event log; the cast still consumes one charge and one turn like
 * `Wand.wandUsed()`.
 */

import type { Cell, CharState, HazardKind, JsonObject, MapState, Mutable, HeroState, ItemState } from './contracts'
import { ballistica, BallisticaFlags, neighbours9 } from './grid'
import { coneAoe } from './cone'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'

export type CursedEffectCategory = 'common' | 'uncommon' | 'rare' | 'very-rare'
export type CursedEffectStatus = 'implemented' | 'partial' | 'unavailable'

export type CursedEffectId =
  | 'burn-and-freeze' | 'spawn-regrowth' | 'random-teleport' | 'random-gas'
  | 'random-area-effect' | 'bubbles' | 'random-wand' | 'self-ooze'
  | 'random-plant' | 'health-transfer' | 'explosion' | 'lightning-bolt'
  | 'geyser' | 'summon-sheep' | 'levitate' | 'alarm'
  | 'sheep-polymorph' | 'curse-equipment' | 'inter-floor-teleport' | 'summon-monsters'
  | 'fire-ball' | 'cone-of-colors' | 'mass-invuln' | 'petrify'
  | 'forest-fire' | 'spawn-golden-mimic' | 'abort-retry-fail' | 'random-transmogrify'
  | 'hero-shape-shift' | 'super-nova' | 'sink-hole' | 'gravity-chaos'

/** `CursedWand.EFFECT_CAT_CHANCES`. */
export const EFFECT_CATEGORY_CHANCES = Object.freeze([60, 30, 9, 1] as const)

/**
 * `WondrousResin.positiveCurseEffectChance()` with no trinket equipped. The
 * engine passes the carried trinket's chance through the host; the constant is
 * the absent-trinket fallback and keeps the draw order unchanged.
 */
export const CURSED_POSITIVE_CHANCE = 0

/** The RNG surface used by CursedWand. `GameRandom` satisfies it structurally. */
export interface CursedWandRandom {
  Float(): number
  Int(maxExclusive: number): number
  NormalIntRange(min: number, max: number): number
  chances(weights: readonly number[]): number
  element<T>(list: readonly T[]): T
}

/** Common/uncommon/rare/very-rare effect lists in upstream declaration order. */
export const COMMON_EFFECTS: readonly CursedEffectId[] = Object.freeze([
  'burn-and-freeze', 'spawn-regrowth', 'random-teleport', 'random-gas',
  'random-area-effect', 'bubbles', 'random-wand', 'self-ooze',
])
export const UNCOMMON_EFFECTS: readonly CursedEffectId[] = Object.freeze([
  'random-plant', 'health-transfer', 'explosion', 'lightning-bolt',
  'geyser', 'summon-sheep', 'levitate', 'alarm',
])
export const RARE_EFFECTS: readonly CursedEffectId[] = Object.freeze([
  'sheep-polymorph', 'curse-equipment', 'inter-floor-teleport', 'summon-monsters',
  'fire-ball', 'cone-of-colors', 'mass-invuln', 'petrify',
])
export const VERY_RARE_EFFECTS: readonly CursedEffectId[] = Object.freeze([
  'forest-fire', 'spawn-golden-mimic', 'abort-retry-fail', 'random-transmogrify',
  'hero-shape-shift', 'super-nova', 'sink-hole', 'gravity-chaos',
])

export const CURSED_EFFECTS_BY_CATEGORY: Readonly<Record<CursedEffectCategory, readonly CursedEffectId[]>> = Object.freeze({
  common: COMMON_EFFECTS,
  uncommon: UNCOMMON_EFFECTS,
  rare: RARE_EFFECTS,
  'very-rare': VERY_RARE_EFFECTS,
})

/**
 * Runtime availability per effect. `partial` means the gameplay path is
 * implemented but a documented sub-branch is not; `unavailable` means the
 * decisive upstream dependency is missing and the effect must only be
 * recorded, never replaced.
 */
export const CURSED_EFFECT_INFO: Readonly<Record<CursedEffectId, {
  readonly category: CursedEffectCategory
  readonly status: CursedEffectStatus
  readonly reason?: string
  /** `partial` only applies when this sub-branch is actually used. */
  readonly partialWhenPositiveOnly?: boolean
}>> = Object.freeze({
  'burn-and-freeze': { category: 'common', status: 'implemented' },
  'spawn-regrowth': { category: 'common', status: 'implemented' },
  'random-teleport': { category: 'common', status: 'implemented', reason: 'Locked/non-regular teleport destinations and secret-room preference are not modeled' },
  'random-gas': { category: 'common', status: 'implemented' },
  'random-area-effect': { category: 'common', status: 'implemented', reason: 'Freezing is modeled as the engine freezing hazard' },
  bubbles: { category: 'common', status: 'implemented', reason: 'pressCell is modeled as trap activation only' },
  'random-wand': { category: 'common', status: 'implemented', reason: 'The temporary wand cast is turn-free and uses the ported Wand onZap dispatch' },
  'self-ooze': { category: 'common', status: 'implemented' },
  'random-plant': { category: 'uncommon', status: 'implemented', reason: 'Plant/Seed system is not ported' },
  'health-transfer': { category: 'uncommon', status: 'implemented' },
  explosion: { category: 'uncommon', status: 'implemented' },
  'lightning-bolt': { category: 'uncommon', status: 'implemented', reason: 'Recharging is modeled as engine:recharging turns' },
  geyser: { category: 'uncommon', status: 'implemented', reason: 'GeyserTrap source/assist attribution and exact blast knockback are approximations' },
  'summon-sheep': { category: 'uncommon', status: 'implemented' },
  levitate: { category: 'uncommon', status: 'implemented' },
  alarm: { category: 'uncommon', status: 'partial', reason: 'Positive-only ScrollOfChallenge.ChallengeArena branch is not ported', partialWhenPositiveOnly: true },
  'sheep-polymorph': { category: 'rare', status: 'implemented' },
  'curse-equipment': { category: 'rare', status: 'implemented', reason: 'Random curse enchantment/glyph rolls are not ported; only cursed flags are applied' },
  'inter-floor-teleport': { category: 'rare', status: 'implemented', reason: 'Fallback scroll teleport is used when the depth/branch gate rejects' },
  'summon-monsters': { category: 'rare', status: 'implemented' },
  'fire-ball': { category: 'rare', status: 'implemented' },
  'cone-of-colors': { category: 'rare', status: 'implemented' },
  'mass-invuln': { category: 'rare', status: 'implemented' },
  petrify: { category: 'rare', status: 'implemented', reason: 'TimeStasis is modeled as a hero paralysis/invisibility turn counter' },
  'forest-fire': { category: 'very-rare', status: 'implemented' },
  'spawn-golden-mimic': { category: 'very-rare', status: 'implemented', reason: 'Reward level is normalized to 1 instead of re-rolling until level >= 1' },
  'abort-retry-fail': { category: 'very-rare', status: 'partial', reason: 'Upstream closes the native application; the Web port only records the event' },
  'random-transmogrify': { category: 'very-rare', status: 'implemented' },
  'hero-shape-shift': { category: 'very-rare', status: 'implemented' },
  'super-nova': { category: 'very-rare', status: 'implemented', reason: 'Positive-only ally immunity and the halo VFX are not modeled' },
  'sink-hole': { category: 'very-rare', status: 'implemented', reason: 'DelayedPit resolves on the next hero turn; visual floor collapse is omitted' },
  'gravity-chaos': { category: 'very-rare', status: 'implemented', reason: 'Push physics uses the ported blast-wave adapter; no sprite moving-wait/visuals' },
})

/** Buff kinds CursedWand can attach with an available engine counterpart. */
export type CursedBuffKind = 'burning' | 'frost' | 'ooze' | 'poison' | 'chill' | 'hex'

/**
 * Hero-death attribution for the effects that can kill the hero. Upstream keeps
 * two things apart: `Dungeon.fail(...)` names the ranking cause and
 * `Badges.validateDeathFrom*` picks the badge. `tag` is that ranking cause;
 * `friendlyMagic` is true only for the `user == Dungeon.hero && origin != null`
 * branch, which fails the origin item and unlocks the friendly-magic badge.
 */
export interface CursedWandDeathCause {
  readonly tag: string
  readonly friendlyMagic: boolean
}

/**
 * Everything the CursedWand port needs from the authoritative engine. Reads
 * only observe state; every write is a callback so headless and graphical
 * play share one rule implementation.
 */
export interface CursedWandHost {
  readonly random: CursedWandRandom
  readonly user: Mutable<CharState>
  readonly userIsHero: boolean
  /** `WondrousResin.positiveCurseEffectChance()` for the user's carried trinket. */
  readonly positiveCurseChance?: number
  readonly origin: Mutable<ItemState> | null
  readonly originIsWand: boolean
  readonly originCarried: boolean
  readonly sourcePos: Cell
  readonly collisionPos: Cell
  readonly depth: number
  readonly branch: number
  readonly noHerbalismChallenge: boolean
  map(): Mutable<MapState>
  hero(): Mutable<HeroState>
  actorAt(cell: Cell): Mutable<CharState> | null
  properties(target: Mutable<CharState>): readonly string[]
  isNpcNeutral(target: Mutable<CharState>): boolean
  hasTrap(cell: Cell): boolean
  cellsWithin(origin: Cell, radius: number): readonly Cell[]
  fieldOfView(origin: Cell, radius: number): readonly boolean[]
  coneCells(source: Cell, collision: Cell, maxDist: number, degrees: number): readonly Cell[]
  addBuff(target: Mutable<CharState>, kind: CursedBuffKind, left: number): void
  addHazard(kind: HazardKind, cells: readonly Cell[], turns: number, intensity?: readonly number[]): void
  /**
   * `Dungeon.fail(culprit)` + the `validateDeathFrom*` split, resolved from the
   * current user/origin. `HealthTransfer` fails the healed character, the bolt
   * effects fail the user.
   */
  deathCause(culprit: Mutable<CharState>): CursedWandDeathCause
  damage(target: Mutable<CharState>, amount: number, source: Mutable<CharState> | null, cause?: CursedWandDeathCause): void
  heal(target: Mutable<CharState>, amount: number): void
  ignite(seeds: readonly { readonly cell: Cell; readonly intensity: number }[]): void
  pressCell(cell: Cell): void
  teleport(actor: Mutable<CharState>): boolean
  explode(cell: Cell, range: number): void
  geyser(cell: Cell): void
  flock(cell: Cell): void
  summonMobs(cell: Cell): void
  spawnMirrorImages(cell: Cell, count: number): void
  /** `Dungeon.level.plant(RandomSeed, cell)`; false when the cell/trap/challenge gate rejects. */
  plantRandomSeed(cell: Cell): boolean
  /** `SheepPolymorph`: replace the target mob with a 10-turn Sheep. */
  polymorphToSheep(target: Mutable<CharState>): boolean
  /** `Level.randomDestination(null)`: a random passable cell. */
  randomDestination(): number
  /** `MassInvuln`: Invulnerability + Bless on every character. */
  massInvulnerability(turns: number): void
  /** `InterlevelScene.Mode.RETURN` to a weighted previous depth; false when disallowed. */
  interFloorTeleport(): boolean
  /** `Levitation` for 20 turns on the target. */
  levitate(target: Mutable<CharState>, turns: number): void
  /** `TimeStasis`: freeze the hero for the given number of turns. */
  timeStasis(turns: number): void
  /** `RandomWand`: draw a wand and run its onZap on the collision cell. */
  randomWandZap(collision: Cell): boolean
  /** `SpawnGoldenMimic`: reveal a golden mimic, with a reward unless positive-only. */
  spawnGoldenMimic(collision: Cell, positiveOnly: boolean): boolean
  /** `SinkHole`: schedule DelayedPit for the next hero turn. */
  sinkHole(ignoreAllies: boolean): void
  /** `SuperNovaTracker`: arm a 10-turn countdown at the collision cell. */
  superNova(collision: Cell, harmsAllies: boolean): void
  /** `RandomTransmogrify`: replace the origin carried item with a cursed item. */
  transmogrify(origin: Mutable<ItemState> | null, positiveOnly: boolean): boolean
  /** `HeroDisguise`: cosmetic class override for the given turns. */
  heroDisguise(turns: number): void
  /** `GravityChaosTracker`: periodic random 3-cell pushes. */
  gravityChaos(positiveOnly: boolean): void
  beckonAll(cell: Cell): void
  curseEquipment(): void
  wandProc(target: Mutable<CharState>): void
  rechargeHero(turns: number): void
  /** Effect-specific presentation/telemetry; never changes state. */
  emit(data: JsonObject, from?: Cell | null, to?: Cell | null): void
}

export interface CursedRoll {
  readonly positiveOnly: boolean
  readonly categoryIndex: number
  readonly category: CursedEffectCategory
  readonly effect: CursedEffectId
}

export interface CursedEffectOutcome extends CursedRoll {
  readonly status: CursedEffectStatus
  readonly applied: boolean
  readonly reason?: string
}

function categoryFor(index: number): CursedEffectCategory {
  switch (index) {
    case 1: return 'uncommon'
    case 2: return 'rare'
    case 3: return 'very-rare'
    // `Random.chances` returning -1 falls into upstream's `case 0: default`.
    default: return 'common'
  }
}

function hasProperty(host: CursedWandHost, target: Mutable<CharState>, property: string): boolean {
  return host.properties(target).includes(property)
}

function isAlly(target: Mutable<CharState>): boolean {
  return target.kind === 'mob' && target.alignment === 'ally'
}

function bossLevel(depth: number): boolean {
  return depth === 5 || depth === 10 || depth === 15 || depth === 20 || depth === 25
}

/**
 * The `valid` overrides in CursedWand. Unimplemented effects keep their real
 * predicate so the re-roll layer consumes exactly the upstream draws.
 */
export function cursedEffectValid(effect: CursedEffectId, host: CursedWandHost, positiveOnly: boolean): boolean {
  const target = host.actorAt(host.collisionPos)
  switch (effect) {
    case 'random-teleport':
      return !(positiveOnly && (target === null || hasProperty(host, target, 'IMMOVABLE')))
    case 'random-wand':
      return host.originIsWand
    case 'random-plant': {
      const map = host.map()
      const pos = host.collisionPos
      return map.terrain[pos] !== Terrain.ALCHEMY
        && !map.pit[pos]
        && !host.hasTrap(pos)
        && !host.noHerbalismChallenge
    }
    case 'health-transfer':
      return target !== null
    case 'levitate':
      return positiveOnly || target !== null
    case 'sheep-polymorph':
      return target !== null
        && target.kind !== 'hero'
        && !hasProperty(host, target, 'BOSS')
        && !hasProperty(host, target, 'MINIBOSS')
        && !host.isNpcNeutral(target)
    case 'petrify':
      return host.userIsHero
    case 'random-transmogrify':
      return positiveOnly || (host.origin !== null && host.userIsHero && host.originCarried)
    case 'hero-shape-shift':
      return host.userIsHero || (host.actorAt(host.collisionPos)?.kind === 'hero')
    case 'sink-hole':
      return !bossLevel(host.depth) && host.depth <= 25 && host.branch === 0
    default:
      return true
  }
}

/**
 * `CursedWand.randomValidEffect`: one category draw, then element re-rolls.
 * Does NOT consume the positive-only Float (that happens in `rollCursedZap`).
 */
export function drawCursedEffect(host: CursedWandHost, positiveOnly: boolean): CursedRoll {
  const categoryIndex = host.random.chances(EFFECT_CATEGORY_CHANCES)
  const category = categoryFor(categoryIndex)
  const list = CURSED_EFFECTS_BY_CATEGORY[category]
  let effect = host.random.element(list)
  while (!cursedEffectValid(effect, host, positiveOnly)) effect = host.random.element(list)
  return { positiveOnly, categoryIndex, category, effect }
}

/**
 * `CursedWand.cursedZap` selection half: the WondrousResin Float (hero only),
 * then the category/element draws. FX can run between this and execution.
 */
export function rollCursedZap(host: CursedWandHost): CursedRoll {
  const positiveOnly = host.userIsHero && host.random.Float() < (host.positiveCurseChance ?? CURSED_POSITIVE_CHANCE)
  return drawCursedEffect(host, positiveOnly)
}

type Executor = (host: CursedWandHost, positiveOnly: boolean) => boolean

const EXECUTORS: Readonly<Partial<Record<CursedEffectId, Executor>>> = Object.freeze({
  'inter-floor-teleport': (host, positiveOnly) => {
    if (!positiveOnly && host.userIsHero && host.interFloorTeleport()) return true
    host.teleport(host.user)
    return true
  },

  levitate: (host, positiveOnly) => {
    const target = host.actorAt(host.collisionPos)
    const canLevitate = target !== null && ((!positiveOnly) || target.typeId === 'mob:piranha') && !target.flying && !hasProperty(host, target, 'IMMOVABLE')
    host.levitate(canLevitate ? target : host.user, 20)
    return true
  },

  'random-wand': (host) => host.randomWandZap(host.collisionPos),

  'spawn-golden-mimic': (host, positiveOnly) => host.spawnGoldenMimic(host.collisionPos, positiveOnly),
  'random-transmogrify': (host, positiveOnly) => host.transmogrify(host.origin, positiveOnly),
  'gravity-chaos': (host, positiveOnly) => {
    host.gravityChaos(positiveOnly)
    host.emit({ action: 'cursed-wand-gravity-chaos', positiveOnly }, host.user.pos, host.user.pos)
    return true
  },
  'abort-retry-fail': (host) => {
    host.emit({ action: 'cursed-wand-abort-retry-fail' }, host.user.pos, host.user.pos)
    return true
  },
  'hero-shape-shift': (host) => {
    host.heroDisguise(1000)
    host.emit({ action: 'cursed-wand-hero-shape-shift' }, host.user.pos, host.user.pos)
    return true
  },
  'super-nova': (host, positiveOnly) => {
    host.superNova(host.collisionPos, !positiveOnly)
    host.emit({ action: 'cursed-wand-super-nova', harmsAllies: !positiveOnly }, host.user.pos, host.collisionPos)
    return true
  },
  'sink-hole': (host, positiveOnly) => {
    host.sinkHole(positiveOnly)
    host.emit({ action: 'cursed-wand-sinkhole', ignoreAllies: positiveOnly }, host.user.pos, host.collisionPos)
    return true
  },


  petrify: (host) => {
    host.timeStasis(100)
    host.emit({ action: 'cursed-wand-petrify' }, host.user.pos, host.user.pos)
    return true
  },

  'mass-invuln': (host) => {
    host.massInvulnerability(10)
    host.emit({ action: 'cursed-wand-mass-invuln' }, host.user.pos, host.user.pos)
    return true
  },

  'forest-fire': (host, positiveOnly) => {
    const map = host.map()
    const cells: number[] = []
    for (let cell = 0; cell < map.terrain.length; cell++) cells.push(cell)
    host.addHazard('regrowth', cells, 99, cells.map(() => 15))
    if (!positiveOnly) {
      do {
        host.ignite([{ cell: host.randomDestination(), intensity: 10 }])
      } while (host.random.Int(5) !== 0)
    }
    host.emit({ action: 'cursed-wand-forest-fire', positiveOnly }, host.user.pos, host.user.pos)
    return true
  },

  'burn-and-freeze': (host, positiveOnly) => {
    const target = host.actorAt(host.collisionPos)
    if (host.random.Int(2) === 0) {
      if (target) host.addBuff(target, 'burning', 8)
      if (!positiveOnly) host.addBuff(host.user, 'frost', 10)
    } else {
      if (!positiveOnly) host.addBuff(host.user, 'burning', 8)
      if (target) host.addBuff(target, 'frost', 10)
    }
    if (target) host.wandProc(target)
    return true
  },

  'spawn-regrowth': (host) => {
    const target = host.actorAt(host.collisionPos)
    if (!target) host.pressCell(host.collisionPos)
    host.addHazard('regrowth', [host.collisionPos], 99, [30])
    if (target) host.wandProc(target)
    return true
  },

  'random-plant': (host) => {
    if (!host.plantRandomSeed(host.collisionPos)) return false
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    return true
  },

  'random-teleport': (host, positiveOnly) => {
    const target = host.actorAt(host.collisionPos)
    if (target !== null
      && !hasProperty(host, target, 'IMMOVABLE')
      && (positiveOnly || host.random.Int(2) === 0)) {
      host.teleport(target)
      host.wandProc(target)
      return true
    }
    if (positiveOnly || !host.userIsHero || hasProperty(host, host.user, 'IMMOVABLE')) return false
    host.teleport(host.user)
    return true
  },

  'random-gas': (host) => {
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    else host.pressCell(host.collisionPos)
    switch (host.random.Int(3)) {
      case 0: default:
        host.addHazard('confusion-gas', [host.collisionPos], 99, [800])
        break
      case 1:
        host.addHazard('toxic-gas', [host.collisionPos], 99, [500])
        break
      case 2:
        host.addHazard('paralytic-gas', [host.collisionPos], 99, [200])
        break
    }
    host.emit({ action: 'cursed-wand-gas', cell: host.collisionPos }, host.user.pos, host.collisionPos)
    return true
  },

  'random-area-effect': (host) => {
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    else host.pressCell(host.collisionPos)
    const map = host.map()
    const cells: Cell[] = []
    for (const offset of neighbours9(map.width)) {
      const cell = host.collisionPos + offset
      if (cell < 0 || cell >= map.terrain.length || map.solid[cell]) continue
      cells.push(cell)
    }
    switch (host.random.Int(3)) {
      case 0: default:
        // BurningTrap.activate: Blob.seed(pos+i, 2, Fire.class) on non-solid cells.
        if (cells.length > 0) host.ignite(cells.map(cell => ({ cell, intensity: 2 })))
        break
      case 1:
        // ChillingTrap.activate: Blob.seed(pos+i, 10, Freezing.class).
        if (cells.length > 0) host.addHazard('freezing', cells, 99, cells.map(() => 10))
        break
      case 2:
        // ShockingTrap.activate: Blob.seed(pos+i, 10, Electricity.class).
        if (cells.length > 0) host.addHazard('electricity', cells, 10)
        break
    }
    host.emit({ action: 'cursed-wand-area', cell: host.collisionPos, cells }, host.user.pos, host.collisionPos)
    return true
  },

  bubbles: (host) => {
    const target = host.actorAt(host.collisionPos)
    if (!target) host.pressCell(host.collisionPos)
    if (target) host.wandProc(target)
    host.emit({ action: 'cursed-wand-bubbles', cell: host.collisionPos }, host.user.pos, host.collisionPos)
    return true
  },

  'self-ooze': (host, positiveOnly) => {
    for (const cell of host.cellsWithin(host.user.pos, 2)) {
      const character = host.actorAt(cell)
      if (!character) continue
      if (positiveOnly && (character.kind === 'hero' || isAlly(character))) continue
      host.addBuff(character, 'ooze', 20)
    }
    host.emit({ action: 'cursed-wand-self-ooze', cell: host.user.pos }, host.user.pos, host.user.pos)
    return true
  },

  'health-transfer': (host, positiveOnly) => {
    const target = host.actorAt(host.collisionPos)
    if (!target) return false
    const damage = host.depth * 2
    const heal = Math.trunc(damage / 2)
    const healUser = positiveOnly || host.random.Int(2) === 0
    const toHeal = healUser ? host.user : target
    const toDamage = healUser ? target : host.user
    host.heal(toHeal, heal)
    host.damage(toDamage, damage, null, host.deathCause(toHeal))
    host.emit({
      action: 'cursed-wand-health-transfer',
      damage,
      heal,
      healedId: toHeal.id,
      damagedId: toDamage.id,
    }, toHeal.pos, toDamage.pos)
    host.wandProc(target)
    return true
  },

  explosion: (host) => {
    host.explode(host.collisionPos, 1)
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    return true
  },

  'lightning-bolt': (host, positiveOnly) => {
    const map = host.map()
    const affected: Mutable<CharState>[] = []
    const seen = new Set<number>()
    for (const offset of neighbours9(map.width)) {
      const character = host.actorAt(host.user.pos + offset)
      if (!character || seen.has(character.id)) continue
      seen.add(character.id)
      affected.push(character)
    }
    for (const offset of neighbours9(map.width)) {
      const character = host.actorAt(host.collisionPos + offset)
      if (!character || seen.has(character.id)) continue
      seen.add(character.id)
      affected.push(character)
    }
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    for (const character of affected) {
      if (character.kind === 'hero') host.rechargeHero(10)
      if (!isAlly(character) || !positiveOnly) {
        const amount = host.random.NormalIntRange(5 + Math.trunc(host.depth / 4), 10 + Math.trunc(host.depth / 4))
        host.damage(character, amount, null, host.deathCause(host.user))
        if (character.hp > 0) character.paralysed = Math.max(character.paralysed, 5)
        host.emit({ action: 'cursed-wand-lightning', damage: amount, targetId: character.id }, character.pos, host.collisionPos)
      }
    }
    return true
  },

  geyser: (host) => {
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    host.geyser(host.collisionPos)
    return true
  },

  'sheep-polymorph': (host) => {
    const target = host.actorAt(host.collisionPos)
    if (!target || !host.polymorphToSheep(target)) return false
    host.wandProc(target)
    return true
  },

  'summon-sheep': (host) => {
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    host.flock(host.collisionPos)
    return true
  },

  alarm: (host, positiveOnly) => {
    host.beckonAll(host.user.pos)
    host.emit({ action: 'cursed-wand-alarm', positiveOnly }, host.user.pos, host.user.pos)
    return true
  },

  'curse-equipment': (host, positiveOnly) => {
    if (positiveOnly || !host.userIsHero) {
      const target = host.actorAt(host.collisionPos)
      if (target) host.addBuff(target, 'hex', 30)
      return true
    }
    host.curseEquipment()
    return true
  },

  'summon-monsters': (host, positiveOnly) => {
    if (positiveOnly && host.userIsHero) host.spawnMirrorImages(host.collisionPos, 2)
    else host.summonMobs(host.collisionPos)
    return true
  },

  'fire-ball': (host, positiveOnly) => {
    const map = host.map()
    const fieldOfView = host.fieldOfView(host.collisionPos, 3)
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    const seeds: { cell: Cell; intensity: number }[] = []
    for (let cell = 0; cell < map.terrain.length; cell++) {
      if (!fieldOfView[cell] || map.solid[cell]) continue
      const character = host.actorAt(cell)
      if (positiveOnly && character && isAlly(character)) continue
      if (character) {
        host.addBuff(character, 'burning', 8)
        const damage = host.random.NormalIntRange(5 + host.depth, 10 + host.depth * 2)
        host.damage(character, damage, null)
        host.emit({ action: 'cursed-wand-fireball-damage', damage, targetId: character.id }, host.collisionPos, cell)
      }
      if ((terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0) seeds.push({ cell, intensity: 4 })
    }
    if (seeds.length > 0) host.ignite(seeds)
    host.emit({ action: 'cursed-wand-fireball', cell: host.collisionPos, cells: seeds.map(seed => seed.cell) }, host.user.pos, host.collisionPos)
    return true
  },

  'cone-of-colors': (host, positiveOnly) => {
    const cells = host.coneCells(host.user.pos, host.collisionPos, 8, 90)
    const affected: Mutable<CharState>[] = []
    const seen = new Set<number>()
    for (const cell of cells) {
      if (cell === host.user.pos) continue
      const character = host.actorAt(cell)
      if (!character || seen.has(character.id)) continue
      seen.add(character.id)
      affected.push(character)
    }
    const target = host.actorAt(host.collisionPos)
    if (target) host.wandProc(target)
    const cause = host.deathCause(host.user)
    for (const character of affected) {
      if (positiveOnly && isAlly(character)) continue
      const damage = host.random.NormalIntRange(5 + host.depth, 10 + host.depth * 2)
      switch (host.random.Int(5)) {
        case 0: default:
          host.addBuff(character, 'burning', 8)
          host.damage(character, damage, null, cause)
          break
        case 1:
          host.damage(character, damage, null, cause)
          if (character.hp > 0) host.addBuff(character, 'frost', 10)
          break
        case 2:
          host.addBuff(character, 'poison', 3 + Math.trunc(host.depth / 2))
          host.damage(character, damage, null, cause)
          break
        case 3:
          host.addBuff(character, 'ooze', 20)
          host.damage(character, damage, null, cause)
          break
        case 4:
          host.damage(character, damage, null, cause)
          if (character.hp > 0) character.paralysed = Math.max(character.paralysed, 10)
          break
      }
      host.emit({ action: 'cursed-wand-cone-hit', damage, targetId: character.id }, host.user.pos, character.pos)
    }
    host.emit({ action: 'cursed-wand-cone', cell: host.collisionPos, cells }, host.user.pos, host.collisionPos)
    return true
  },
})

/**
 * `CursedWand.CursedEffect.effect` half. Unimplemented effects return
 * `applied: false`; the engine records `status`/`reason` and still runs
 * Wand.wandUsed. No other effect is ever substituted.
 */
export function executeCursedEffect(host: CursedWandHost, effect: CursedEffectId, positiveOnly: boolean): CursedEffectOutcome {
  const info = CURSED_EFFECT_INFO[effect]
  const executor = EXECUTORS[effect]
  const base = { positiveOnly, categoryIndex: -1, category: info.category, effect }
  if (!executor) {
    return { ...base, status: info.status, applied: false, ...(info.reason === undefined ? {} : { reason: info.reason }) }
  }
  const applied = executor(host, positiveOnly)
  const partial = info.status === 'partial' && (!info.partialWhenPositiveOnly || positiveOnly)
  return {
    ...base,
    status: partial ? 'partial' : 'implemented',
    applied,
    ...(partial && info.reason !== undefined ? { reason: info.reason } : {}),
  }
}

/** Full `CursedWand.cursedZap` resolution without FX separation. */
export function resolveCursedZap(host: CursedWandHost): CursedEffectOutcome {
  const roll = rollCursedZap(host)
  return { ...executeCursedEffect(host, roll.effect, roll.positiveOnly), categoryIndex: roll.categoryIndex }
}

/** Exposed for engine callers that need the upstream Ballistica/ConeAOE math. */
export function cursedConeCells(
  map: MapState,
  source: Cell,
  collision: Cell,
  maxDist: number,
  degrees: number,
  hasChar: (cell: Cell) => boolean,
): readonly Cell[] {
  const world = {
    width: map.width,
    height: map.height,
    passable: map.passable,
    solid: map.solid,
    avoid: map.pit,
    hasChar,
  }
  const bolt = ballistica(source, collision, BallisticaFlags.STOP_SOLID, world)
  return coneAoe(source, bolt.collisionPos, maxDist, degrees, BallisticaFlags.STOP_SOLID, world).cells
}
