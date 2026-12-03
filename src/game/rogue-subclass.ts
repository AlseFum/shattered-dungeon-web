/*
 * Rogue subclasses: pure rule port of Preparation.java and Momentum.java,
 * including every Hero / Invisibility / Char / Armor / MissileWeapon call site
 * that gives those buffs meaning.
 *
 * Pinned upstream: 57a4e06a4caf162446d1c28caa7983f0493fecf0
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/Preparation.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/Momentum.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/Invisibility.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/hero/Hero.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/Char.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/Mob.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/armor/Armor.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/missiles/MissileWeapon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/TengusMask.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/artifacts/CloakOfShadows.java
 *
 * This module replaces the two Web approximations:
 *   subclass.assassinPreparationMultiplier  (linear +5%/turn, unrelated)
 *   subclass.assassinSurpriseDamage         (flat 1.3x + 0.1/talent, unrelated)
 *   subclass.freerunnerMoveCost             (flat x0.8, unrelated)
 * Upstream has no flat Assassin surprise multiplier and no Freerunner x0.8
 * movement cost. Preparation replaces the whole attack damage roll and can
 * execute; Momentum is a scheduled buff whose speed/evasion/accuracy bonuses
 * depend on freerunTurns (game time), not on a fixed 3-turn marker.
 *
 * The module is pure and standalone: no imports, no DOM, no clock, no RNG of
 * its own. Callers own Actor scheduling, HeroState, the authoritative grid,
 * damageRoll() internals, alignment/invulnerability/death and UI events.
 * Java `float` arithmetic is reproduced with Math.fround where upstream stores
 * or rounds a float; Java int division truncates toward zero.
 *
 * ---------------------------------------------------------------------------
 * PREPARATION RNG CALL ORDER (the caller must draw exactly here)
 * ---------------------------------------------------------------------------
 * 1. In Char.attack, if a Preparation buff exists, upstream does:
 *        dmg = prep.damageRoll(this)        // instead of damageRoll()
 *    preparationDamageRoll() calls the injected roller exactly
 *    `damageRolls` times (1/1/2/3 by level), keeps the maximum, then rounds
 *    `max * (1f + baseDmgBonus)` using Java Math.round(float).
 * 2. Do NOT call the normal damage roll first and then this module. Replacing
 *    the roll (not adding to it) is mandatory for parity.
 * 3. All other damage multipliers/bonuses (dmgMulti, dmgBonus, Berserk, Fury,
 *    Champions, Weakness, defenseProc, dr, Vulnerable, attackProc) remain the
 *    caller's job and run in their normal order after the replacement roll.
 * 4. The module itself consumes no random draws for KO, blink, Bounty Hunter,
 *    Momentum or save/restore. `rollDamage()` must reproduce one complete
 *    attacker.damageRoll() including its own weapon/STR/Ring RNG order.
 *
 * ---------------------------------------------------------------------------
 * TIMING NOTES (Actor.java / Buff.java)
 * ---------------------------------------------------------------------------
 * Actor.TICK = 1. Buff.act() must be driven by the scheduler, not by the number
 * of player commands. Hero speed changes can produce several hero actions per
 * buff tick (e.g. Freerunner running at speed 2). Buff times are float seconds;
 * preparationAct/momentumAct return `spent: 1` for one TICK.
 *
 * Preparation.actPriority = BUFF_PRIO - 1 = -31: it must run AFTER every
 * normal buff (-30), so an expiring Invisibility decrements target.invisible
 * first and Preparation detaches in the same tick. Momentum.actPriority =
 * HERO_PRIO + 1 = 1: it must run BEFORE the hero at the same timestamp.
 *
 * Momentum.gainStack() is called from Hero.move (before Hero.spend) and from
 * Char.swapPositions. Upstream then postpones the buff to
 * `now + target.cooldown() + 1/target.speed()`. momentumPostponeTime() applies
 * Actor.postpone's exact "only move later" and near-integer rounding rules.
 * Freerun activation does NOT spend a turn; doAction only mutates the counters.
 *
 * ---------------------------------------------------------------------------
 * DEPENDENCIES THE CALLER MUST SUPPLY (not available in this pure module)
 * ---------------------------------------------------------------------------
 * - Scheduler/Actor.now, target.cooldown(), target.speed(), buff priorities,
 *   ActionIndicator.setAction/refresh/clearAction, BuffIndicator.refreshHero.
 * - target.invisible count and the Invisibility/Cloak/Tengu Mask attach sites.
 * - Invisibility.dispel() (also detaches Preparation and clears its action).
 * - HeroState.talents points keyed by upstream talent ids.
 * - PathFinder distance map values, level.passable/avoid/trueDistance and the
 *   eight neighbour cells (caller constructs BlinkCandidate values).
 * - defender HP/HT, BOSS/MINIBOSS properties, isInvulnerable(), alignment and
 *   isAlive(); death, loot rolls and the temporary BountyHunterTracker.
 * - Armor STR requirement and the existence of equipped armor for Evasive
 *   Armor (upstream only adds the evasion bonus inside Armor.evasionFactor).
 * - Weapon kind and the final rolled thrown damage for Projectile Momentum
 *   (upstream multiplies the final roll, not damageMin/damageMax).
 */

const f32 = Math.fround

/** Actor.TICK. */
export const ROGUE_TICK = 1
/** Buff.BUFF_PRIO - 1 (Preparation.java). */
export const PREPARATION_ACT_PRIORITY = -31
/** HERO_PRIO + 1 (Momentum.java). */
export const MOMENTUM_ACT_PRIORITY = 1
/** Invisibility.DURATION; used only by the caller's Invisibility buff. */
export const INVISIBILITY_DURATION = 20
/** PathFinder.distance value for unreachable/out-of-range cells. */
export const UNREACHABLE_PATH_DISTANCE = 2147483647
/** Persistent save codec versions for the Web save envelope. */
export const PREPARATION_SAVE_VERSION = 1 as const
export const MOMENTUM_SAVE_VERSION = 1 as const

/** Upstream Talent ids for the six Rogue subclass talents. */
export type RogueTalentId =
  | 'enhanced-lethality'
  | 'assassins-reach'
  | 'bounty-hunter'
  | 'evasive-armor'
  | 'projectile-momentum'
  | 'speedy-stealth'

export interface RogueTalents {
  readonly enhancedLethality: number
  readonly assassinsReach: number
  readonly bountyHunter: number
  readonly evasiveArmor: number
  readonly projectileMomentum: number
  readonly speedyStealth: number
}

export const NO_ROGUE_TALENTS: Readonly<RogueTalents> = Object.freeze({
  enhancedLethality: 0,
  assassinsReach: 0,
  bountyHunter: 0,
  evasiveArmor: 0,
  projectileMomentum: 0,
  speedyStealth: 0,
})

export const ROGUE_TALENT_IDS: Readonly<Record<keyof RogueTalents, RogueTalentId>> = Object.freeze({
  enhancedLethality: 'enhanced-lethality',
  assassinsReach: 'assassins-reach',
  bountyHunter: 'bounty-hunter',
  evasiveArmor: 'evasive-armor',
  projectileMomentum: 'projectile-momentum',
  speedyStealth: 'speedy-stealth',
})

function requireFiniteNumber(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`${label} must be a finite number`)
  return value
}

function requireSafeInteger(value: number, label: string): number {
  const result = requireFiniteNumber(value, label)
  if (!Number.isSafeInteger(result)) throw new RangeError(`${label} must be a safe integer`)
  return result
}

function requireNonNegativeInteger(value: number, label: string): number {
  const result = requireSafeInteger(value, label)
  if (result < 0) throw new RangeError(`${label} must be non-negative`)
  return result
}

function requirePositiveInteger(value: number, label: string): number {
  const result = requireSafeInteger(value, label)
  if (result <= 0) throw new RangeError(`${label} must be positive`)
  return result
}

function requireBoolean(value: boolean, label: string): boolean {
  if (typeof value !== 'boolean') throw new TypeError(`${label} must be a boolean`)
  return value
}

function talentPoints(value: number | undefined, label: string): number {
  if (value === undefined) return 0
  const points = requireSafeInteger(value, label)
  if (points < 0 || points > 3) throw new RangeError(`${label} must be between 0 and 3`)
  return points
}

/** Reads the six Rogue talents, defaulting absent entries to zero. */
export function readRogueTalents(talents: Partial<RogueTalents> = {}): RogueTalents {
  return {
    enhancedLethality: talentPoints(talents.enhancedLethality, 'enhancedLethality'),
    assassinsReach: talentPoints(talents.assassinsReach, 'assassinsReach'),
    bountyHunter: talentPoints(talents.bountyHunter, 'bountyHunter'),
    evasiveArmor: talentPoints(talents.evasiveArmor, 'evasiveArmor'),
    projectileMomentum: talentPoints(talents.projectileMomentum, 'projectileMomentum'),
    speedyStealth: talentPoints(talents.speedyStealth, 'speedyStealth'),
  }
}

/** Reads HeroState.talents (upstream ids) directly. */
export function readRogueTalentsFromRecord(
  talents: Readonly<Record<string, number | undefined>> | undefined,
): RogueTalents {
  return readRogueTalents({
    enhancedLethality: talents?.[ROGUE_TALENT_IDS.enhancedLethality],
    assassinsReach: talents?.[ROGUE_TALENT_IDS.assassinsReach],
    bountyHunter: talents?.[ROGUE_TALENT_IDS.bountyHunter],
    evasiveArmor: talents?.[ROGUE_TALENT_IDS.evasiveArmor],
    projectileMomentum: talents?.[ROGUE_TALENT_IDS.projectileMomentum],
    speedyStealth: talents?.[ROGUE_TALENT_IDS.speedyStealth],
  })
}

/** Java `(int)Math.floor(float + 0.5f)`, i.e. Math.round(float). */
function javaRoundFloat(value: number): number {
  return Math.floor(f32(f32(value) + 0.5))
}

// ===========================================================================
// PREPARATION (Preparation.java)
// ===========================================================================

export type PreparationAttackLevel = 1 | 2 | 3 | 4
type FourNumbers = readonly [number, number, number, number]

export interface PreparationLevelSpec {
  readonly level: PreparationAttackLevel
  /** AttackLevel.turnsReq (1/3/5/9). */
  readonly turnsRequired: number
  /** AttackLevel.baseDmgBonus (10/20/35/50%), stored as a Java float. */
  readonly baseDamageBonus: number
  /** AttackLevel.damageRolls (1/1/2/3). */
  readonly damageRolls: number
  /** AttackLevel.KOThresholds row, indexed by Enhanced Lethality 0..3. */
  readonly koThresholds: FourNumbers
  /** AttackLevel.blinkRanges row, indexed by Assassin's Reach 0..3. */
  readonly blinkDistances: FourNumbers
}

/**
 * AttackLevel enum order is significant: getLvl iterates the reversed list.
 * Turns are buff TICKs while invisible, not player commands.
 */
export const PREPARATION_LEVELS: readonly PreparationLevelSpec[] = Object.freeze([
  Object.freeze({
    level: 1 as const,
    turnsRequired: 1,
    baseDamageBonus: f32(0.10),
    damageRolls: 1,
    koThresholds: Object.freeze([f32(0.03), f32(0.04), f32(0.05), f32(0.06)]) as FourNumbers,
    blinkDistances: Object.freeze([1, 1, 2, 2]) as FourNumbers,
  }),
  Object.freeze({
    level: 2 as const,
    turnsRequired: 3,
    baseDamageBonus: f32(0.20),
    damageRolls: 1,
    koThresholds: Object.freeze([f32(0.10), f32(0.13), f32(0.17), f32(0.20)]) as FourNumbers,
    blinkDistances: Object.freeze([2, 3, 4, 5]) as FourNumbers,
  }),
  Object.freeze({
    level: 3 as const,
    turnsRequired: 5,
    baseDamageBonus: f32(0.35),
    damageRolls: 2,
    koThresholds: Object.freeze([f32(0.20), f32(0.27), f32(0.33), f32(0.40)]) as FourNumbers,
    blinkDistances: Object.freeze([3, 4, 6, 7]) as FourNumbers,
  }),
  Object.freeze({
    level: 4 as const,
    turnsRequired: 9,
    baseDamageBonus: f32(0.50),
    damageRolls: 3,
    koThresholds: Object.freeze([f32(0.50), f32(0.67), f32(0.83), f32(1.00)]) as FourNumbers,
    blinkDistances: Object.freeze([4, 6, 8, 10]) as FourNumbers,
  }),
])

/** Preparation's only saved field. */
export interface PreparationState {
  readonly turnsInvis: number
}

export const PREPARATION_BUFF_NAME = '准备阶段'
export const PREPARATION_ACTION_NAME = '蓄意打击'
export const PREPARATION_INDICATOR_COLOR = 0x444444
export const PREPARATION_ASSASSINATED_MESSAGE = '斩杀'
export const PREPARATION_NO_TARGET_MESSAGE = '这里没有可攻击的目标。'
export const PREPARATION_OUT_OF_REACH_MESSAGE = '你无法冲刺到目标距离。'

export function createPreparationState(): PreparationState {
  return { turnsInvis: 0 }
}

/**
 * AttackLevel.getLvl: the highest threshold <= turnsInvis, defaulting to LVL_1.
 * This intentionally does not cap turnsInvis; only the icon text shows min(9).
 */
export function preparationLevelSpec(turnsInvis: number): PreparationLevelSpec {
  const turns = requireNonNegativeInteger(turnsInvis, 'turnsInvis')
  if (turns >= PREPARATION_LEVELS[3]!.turnsRequired) return PREPARATION_LEVELS[3]!
  if (turns >= PREPARATION_LEVELS[2]!.turnsRequired) return PREPARATION_LEVELS[2]!
  if (turns >= PREPARATION_LEVELS[1]!.turnsRequired) return PREPARATION_LEVELS[1]!
  return PREPARATION_LEVELS[0]!
}

export function preparationAttackLevel(turnsInvis: number): PreparationAttackLevel {
  return preparationLevelSpec(turnsInvis).level
}

/** `AttackLevel.ordinal()+1`; identical to level, exposed for callers/tests. */
export function preparationAttackLevelNumber(turnsInvis: number): number {
  return preparationAttackLevel(turnsInvis)
}

export function preparationDamageBonus(turnsInvis: number): number {
  return preparationLevelSpec(turnsInvis).baseDamageBonus
}

export function preparationDamageRolls(turnsInvis: number): number {
  return preparationLevelSpec(turnsInvis).damageRolls
}

/** AttackLevel.KOThreshold(), including Enhanced Lethality 0..3. */
export function preparationKoThreshold(
  turnsInvis: number,
  talents: Partial<RogueTalents> = {},
): number {
  const points = readRogueTalents(talents).enhancedLethality
  return preparationLevelSpec(turnsInvis).koThresholds[points]!
}

/** Boss/miniboss threshold is `KOThreshold()/5f`. */
export function preparationBossKoThreshold(
  turnsInvis: number,
  talents: Partial<RogueTalents> = {},
): number {
  return f32(preparationKoThreshold(turnsInvis, talents) / 5)
}

export interface PreparationKoContext {
  readonly hp: number
  readonly ht: number
  /** Char.Property.BOSS or Char.Property.MINIBOSS. */
  readonly bossOrMiniboss?: boolean
  readonly invulnerable?: boolean
}

function preparationKoRatio(ctx: PreparationKoContext): { hp: number; ht: number; boss: boolean; invulnerable: boolean } {
  const hp = requireNonNegativeInteger(ctx.hp, 'hp')
  const ht = requirePositiveInteger(ctx.ht, 'ht')
  return {
    hp,
    ht,
    boss: ctx.bossOrMiniboss === true,
    invulnerable: ctx.invulnerable === true,
  }
}

/**
 * AttackLevel.canKO / Preparation.canKO:
 *   invulnerable -> false
 *   normal:  HP/(float)HT < KOThreshold()
 *   boss:    HP/(float)HT < KOThreshold()/5f
 * The comparison is strict, exactly as upstream (`<`).
 */
export function preparationCanKo(
  turnsInvis: number,
  ctx: PreparationKoContext,
  talents: Partial<RogueTalents> = {},
): boolean {
  const { hp, ht, boss, invulnerable } = preparationKoRatio(ctx)
  if (invulnerable) return false
  const ratio = f32(hp / ht)
  return boss
    ? ratio < preparationBossKoThreshold(turnsInvis, talents)
    : ratio < preparationKoThreshold(turnsInvis, talents)
}

/** Alias matching upstream spelling `canKO`. */
export const preparationCanKO = preparationCanKo

export interface PreparationExecuteContext extends PreparationKoContext {
  /** `enemy.isAlive()` after enemy.damage(effectiveDamage, attacker). */
  readonly alive: boolean
  /** `enemy.alignment == attacker.alignment`. */
  readonly sameAlignment: boolean
}

/**
 * The post-damage branch in Char.attack:
 *   enemy.isAlive()
 *   && enemy.alignment != alignment
 *   && prep.canKO(enemy)
 * Execution itself sets HP=0, detaches BruteRage, calls die() (or damage(-1)
 * for an alive-after-zero effect) and shows the "assassinated" status.
 */
export function preparationShouldExecute(
  turnsInvis: number,
  ctx: PreparationExecuteContext,
  talents: Partial<RogueTalents> = {},
): boolean {
  requireBoolean(ctx.alive, 'alive')
  requireBoolean(ctx.sameAlignment, 'sameAlignment')
  if (!ctx.alive || ctx.sameAlignment) return false
  return preparationCanKo(turnsInvis, ctx, talents)
}

/**
 * Mob.lootChance Bounty Hunter addition:
 *   0.02f * 2^(attackLevel-1) * BOUNTY_HUNTER points
 * applied to dropBonus only while BountyHunterTracker is active and a
 * Preparation buff still exists. The caller creates that 0-duration tracker
 * before resolving damage when preparation exists and the talent is >0.
 */
export function preparationBountyHunterLootBonus(turnsInvis: number, points: number): number {
  const talent = talentPoints(points, 'bountyHunter')
  if (talent <= 0) return 0
  const level = preparationAttackLevel(turnsInvis)
  const base = f32(f32(0.02) * f32(Math.pow(2, level - 1)))
  return f32(base * talent)
}

export interface PreparationDamageResult {
  readonly damage: number
  /** Every injected roll, in draw order (max is selected, not summed). */
  readonly rolls: readonly number[]
  readonly maxRoll: number
  /** Java float `1f + baseDmgBonus`. */
  readonly multiplier: number
}

/**
 * Preparation.AttackLevel.damageRoll(attacker):
 *   dmg = attacker.damageRoll()
 *   repeat damageRolls-1 times, keeping the maximum
 *   return Math.round(dmg * (1f + baseDmgBonus))
 * The injected roller is called exactly `damageRolls` times. No extra RNG is
 * consumed for selecting or rounding. Rolls are Java ints.
 */
export function preparationDamageRoll(
  turnsInvis: number,
  rollDamage: () => number,
): PreparationDamageResult {
  if (typeof rollDamage !== 'function') throw new TypeError('rollDamage must be a function')
  const spec = preparationLevelSpec(turnsInvis)
  const rolls: number[] = []
  let maxRoll = -1
  for (let index = 0; index < spec.damageRolls; index++) {
    const roll = requireNonNegativeInteger(rollDamage(), 'rollDamage()')
    rolls.push(roll)
    if (roll > maxRoll) maxRoll = roll
  }
  const multiplier = f32(1 + spec.baseDamageBonus)
  return {
    damage: javaRoundFloat(f32(maxRoll * multiplier)),
    rolls,
    maxRoll,
    multiplier,
  }
}

/** AttackLevel.blinkDistance(), including Assassin's Reach 0..3. */
export function preparationBlinkDistance(
  turnsInvis: number,
  talents: Partial<RogueTalents> = {},
): number {
  const points = readRogueTalents(talents).assassinsReach
  return preparationLevelSpec(turnsInvis).blinkDistances[points]!
}

export function preparationCanBlink(
  turnsInvis: number,
  talents: Partial<RogueTalents> = {},
): boolean {
  return preparationBlinkDistance(turnsInvis, talents) > 0
}

export interface PreparationActResult {
  /** null after detach; Preparation.act detached when target.invisible == 0. */
  readonly state: PreparationState | null
  readonly turnsInvis: number
  readonly attackLevel: PreparationAttackLevel
  readonly damageBonus: number
  readonly damageRolls: number
  readonly blinkDistance: number
  readonly detach: boolean
  /** ActionIndicator.setAction(this) when blinkDistance > 0. */
  readonly setAction: boolean
  /** detach() carries ActionIndicator.clearAction(this). */
  readonly clearAction: boolean
  /** Actor.TICK spent while the buff remains; 0 on detach. */
  readonly spent: number
}

/**
 * One Preparation.act() tick. Call this once per scheduler TICK, after normal
 * buffs at the same time (priority -31), while the buff is attached.
 * Invisibility must already have decremented target.invisible if it expired.
 */
export function preparationAct(
  state: PreparationState,
  invisible: number,
  talents: Partial<RogueTalents> = {},
): PreparationActResult {
  const visibleCount = requireNonNegativeInteger(invisible, 'invisible')
  if (visibleCount === 0) {
    const spec = preparationLevelSpec(state.turnsInvis)
    return {
      state: null,
      turnsInvis: state.turnsInvis,
      attackLevel: spec.level,
      damageBonus: spec.baseDamageBonus,
      damageRolls: spec.damageRolls,
      blinkDistance: spec.blinkDistances[readRogueTalents(talents).assassinsReach]!,
      detach: true,
      setAction: false,
      clearAction: true,
      spent: 0,
    }
  }
  const turnsInvis = state.turnsInvis + 1
  const spec = preparationLevelSpec(turnsInvis)
  const blinkDistance = spec.blinkDistances[readRogueTalents(talents).assassinsReach]!
  return {
    state: { turnsInvis },
    turnsInvis,
    attackLevel: spec.level,
    damageBonus: spec.baseDamageBonus,
    damageRolls: spec.damageRolls,
    blinkDistance,
    detach: false,
    setAction: blinkDistance > 0,
    clearAction: false,
    spent: ROGUE_TICK,
  }
}

/** Invisibility.dispel / Cloak deactivation / explicit removal. */
export interface PreparationDispelResult {
  readonly state: null
  readonly clearAction: true
}

export function preparationDispel(): PreparationDispelResult {
  return { state: null, clearAction: true }
}

/** HeroIcon secondary text: Integer.toString(Math.min(9, turnsInvis)). */
export function preparationIconText(turnsInvis: number): string {
  return String(Math.min(9, requireNonNegativeInteger(turnsInvis, 'turnsInvis')))
}

/** Preparation.tintIcon hardlight colour per attack level. */
export function preparationTint(turnsInvis: number): number {
  switch (preparationAttackLevel(turnsInvis)) {
    case 2:
      return 0xffff00
    case 3:
      return 0xff9900
    case 4:
      return 0xff0000
    case 1:
    default:
      return 0x00ff00
  }
}

export interface PreparationAttachContext {
  readonly isAssassin: boolean
  readonly invisible: number
}

/**
 * Buff.affect(target, Preparation) call sites:
 *   Invisibility.attachTo / CloakOfShadows.cloakStealth.attachTo after
 *   target.invisible++ and subclass == ASSASSIN
 *   TengusMask.choose(ASSASSIN) only while curUser.invisible > 0
 * Affecting an already-present Preparation is a no-op (does not reset turns).
 */
export function preparationAttach(
  current: PreparationState | null,
  ctx: PreparationAttachContext,
): PreparationState | null {
  requireBoolean(ctx.isAssassin, 'isAssassin')
  const invisible = requireNonNegativeInteger(ctx.invisible, 'invisible')
  if (!ctx.isAssassin || invisible <= 0) return current
  return current ?? createPreparationState()
}

/** Preparation's upstream saved field only. */
export interface PreparationSaveData {
  readonly version: typeof PREPARATION_SAVE_VERSION
  readonly turnsInvis: number
}

export function preparationToSave(state: PreparationState): PreparationSaveData {
  return {
    version: PREPARATION_SAVE_VERSION,
    turnsInvis: requireNonNegativeInteger(state.turnsInvis, 'turnsInvis'),
  }
}

/**
 * Preparation.restoreFromBundle stores only turnsInvis. Upstream also calls
 * ActionIndicator.setAction(this) unconditionally on restore.
 */
export function preparationFromSave(data: unknown): PreparationState {
  if (typeof data !== 'object' || data === null) throw new TypeError('preparation save must be an object')
  const record = data as Record<string, unknown>
  if (record.version !== PREPARATION_SAVE_VERSION) {
    throw new RangeError(`unsupported preparation save version: ${String(record.version)}`)
  }
  return { turnsInvis: requireNonNegativeInteger(record.turnsInvis as number, 'turnsInvis') }
}

// ===========================================================================
// PREPARATION BLINK TARGETING (Preparation.attack CellSelector.Listener)
// ===========================================================================

/** PathFinder.NEIGHBOURS8, in its upstream row-major order. */
export const BLINK_NEIGHBOUR_OFFSETS: readonly { readonly dx: number; readonly dy: number }[] = Object.freeze([
  Object.freeze({ dx: -1, dy: -1 }),
  Object.freeze({ dx: 0, dy: -1 }),
  Object.freeze({ dx: 1, dy: -1 }),
  Object.freeze({ dx: -1, dy: 0 }),
  Object.freeze({ dx: 1, dy: 0 }),
  Object.freeze({ dx: -1, dy: 1 }),
  Object.freeze({ dx: 0, dy: 1 }),
  Object.freeze({ dx: 1, dy: 1 }),
])

/** Convenience: the eight cells around `targetCell` in NEIGHBOURS8 order. */
export function preparationBlinkNeighbourCells(targetCell: number, width: number): readonly number[] {
  const cell = requireNonNegativeInteger(targetCell, 'targetCell')
  const mapWidth = requirePositiveInteger(width, 'width')
  return BLINK_NEIGHBOUR_OFFSETS.map(offset => cell + offset.dx + offset.dy * mapWidth)
}

export interface BlinkCandidate {
  readonly cell: number
  /** Actor.findChar(cell) != null. */
  readonly occupied: boolean
  readonly passable: boolean
  readonly avoid: boolean
  /** PathFinder.distance[cell] from the hero with BArray.or(passable, avoid). */
  readonly pathDistance: number
  /** Dungeon.level.trueDistance(hero.pos, cell). */
  readonly trueDistance: number
}

export interface BlinkDestinationContext {
  readonly heroFlying: boolean
  readonly rooted: boolean
}

export type BlinkDestinationInvalidReason = 'no-destination' | 'unreachable' | 'rooted'

export type BlinkDestinationResult =
  | { readonly kind: 'blink'; readonly destination: number }
  | { readonly kind: 'invalid'; readonly reason: BlinkDestinationInvalidReason }

/**
 * The destination loop in Preparation.attack.onSelect:
 *   for each of the eight cells around the target, in NEIGHBOURS8 order:
 *     skip occupied cells
 *     skip !passable unless (hero.flying && avoid)
 *     choose min PathFinder.distance
 *     on a tie choose min trueDistance to the hero, keeping the earlier cell
 *   dest == -1 or distance == Integer.MAX_VALUE or hero.rooted -> out of reach
 * Cells are supplied in NEIGHBOURS8 order; the caller builds `pathDistance`
 * with a distance map limited to blinkDistance.
 */
export function preparationBlinkDestination(
  candidates: readonly BlinkCandidate[],
  ctx: BlinkDestinationContext,
): BlinkDestinationResult {
  requireBoolean(ctx.heroFlying, 'heroFlying')
  requireBoolean(ctx.rooted, 'rooted')
  let best: BlinkCandidate | null = null
  for (const candidate of candidates) {
    requireNonNegativeInteger(candidate.cell, 'candidate.cell')
    requireNonNegativeInteger(candidate.pathDistance, 'candidate.pathDistance')
    requireNonNegativeInteger(candidate.trueDistance, 'candidate.trueDistance')
    requireBoolean(candidate.occupied, 'candidate.occupied')
    requireBoolean(candidate.passable, 'candidate.passable')
    requireBoolean(candidate.avoid, 'candidate.avoid')
    if (candidate.occupied) continue
    if (!candidate.passable && !(ctx.heroFlying && candidate.avoid)) continue
    if (
      best === null ||
      candidate.pathDistance < best.pathDistance ||
      (candidate.pathDistance === best.pathDistance && candidate.trueDistance < best.trueDistance)
    ) {
      best = candidate
    }
  }
  if (best === null) return { kind: 'invalid', reason: 'no-destination' }
  if (best.pathDistance >= UNREACHABLE_PATH_DISTANCE) return { kind: 'invalid', reason: 'unreachable' }
  if (ctx.rooted) return { kind: 'invalid', reason: 'rooted' }
  return { kind: 'blink', destination: best.cell }
}

export type PreparationTargetInvalidReason =
  | 'no-target'
  | 'charmed'
  | 'npc'
  | 'not-in-fov'
  | 'self'

export type PreparationTargetVerdict =
  | { readonly kind: 'invalid'; readonly reason: PreparationTargetInvalidReason }
  | { readonly kind: 'attack' }
  | { readonly kind: 'blink'; readonly destination: number }
  | { readonly kind: 'out-of-reach'; readonly reason: BlinkDestinationInvalidReason }

export interface PreparationTargetContext extends BlinkDestinationContext {
  readonly targetPresent: boolean
  readonly targetIsSelf: boolean
  readonly targetIsNpc: boolean
  readonly inFov: boolean
  /** Hero.isCharmedBy(enemy). */
  readonly charmedByTarget: boolean
  /** Hero.canAttack(enemy): adjacent or weapon reach. */
  readonly canAttack: boolean
  readonly candidates: readonly BlinkCandidate[]
}

/**
 * Preparation.attack listener validation in exact upstream condition order:
 *   enemy == null -> no target
 *   hero.isCharmedBy(enemy) -> no target message
 *   enemy instanceof NPC -> no target message
 *   !heroFOV[cell] -> no target message
 *   enemy == hero -> no target message
 *   hero.canAttack(enemy) -> normal attack (no blink)
 *   otherwise select a blink destination around the target
 */
export function preparationTargetVerdict(ctx: PreparationTargetContext): PreparationTargetVerdict {
  requireBoolean(ctx.targetPresent, 'targetPresent')
  if (!ctx.targetPresent) return { kind: 'invalid', reason: 'no-target' }
  requireBoolean(ctx.charmedByTarget, 'charmedByTarget')
  if (ctx.charmedByTarget) return { kind: 'invalid', reason: 'charmed' }
  requireBoolean(ctx.targetIsNpc, 'targetIsNpc')
  if (ctx.targetIsNpc) return { kind: 'invalid', reason: 'npc' }
  requireBoolean(ctx.inFov, 'inFov')
  if (!ctx.inFov) return { kind: 'invalid', reason: 'not-in-fov' }
  requireBoolean(ctx.targetIsSelf, 'targetIsSelf')
  if (ctx.targetIsSelf) return { kind: 'invalid', reason: 'self' }
  requireBoolean(ctx.canAttack, 'canAttack')
  if (ctx.canAttack) return { kind: 'attack' }
  const destination = preparationBlinkDestination(ctx.candidates, ctx)
  if (destination.kind === 'blink') return destination
  return { kind: 'out-of-reach', reason: destination.reason }
}

// ===========================================================================
// MOMENTUM (Momentum.java)
// ===========================================================================

export const MOMENTUM_MAX_STACKS = 10
export const MOMENTUM_FREERUN_TURNS_PER_STACK = 2
export const MOMENTUM_COOLDOWN_BASE = 10
export const MOMENTUM_COOLDOWN_PER_STACK = 4
/** `0.667f` in Momentum.act. */
export const MOMENTUM_DECAY_FACTOR = f32(0.667)
/** Projectile Momentum: `1f + points/2f` accuracy, `1f + 0.15f*points` damage. */
export const PROJECTILE_MOMENTUM_ACCURACY_PER_POINT = 0.5
export const PROJECTILE_MOMENTUM_DAMAGE_PER_POINT = f32(0.15)
export const MOMENTUM_BUFF_NAME = '动量积蓄'
export const MOMENTUM_RUNNING_NAME = '逸动'
export const MOMENTUM_RESTING_NAME = '恢复'
export const MOMENTUM_ACTION_NAME = '逸动'
export const MOMENTUM_INDICATOR_COLOR = 0x444444

export interface MomentumState {
  readonly stacks: number
  readonly freerunTurns: number
  readonly freerunCooldown: number
  /** Runtime-only; not in Momentum.storeInBundle (restore forces false). */
  readonly movedLastTurn: boolean
}

export function createMomentumState(): MomentumState {
  // Field initializer is `private boolean movedLastTurn = true;`.
  return { stacks: 0, freerunTurns: 0, freerunCooldown: 0, movedLastTurn: true }
}

function makeMomentumState(
  stacks: number,
  freerunTurns: number,
  freerunCooldown: number,
  movedLastTurn: boolean,
): MomentumState {
  const stackCount = requireNonNegativeInteger(stacks, 'stacks')
  if (stackCount > MOMENTUM_MAX_STACKS) throw new RangeError('stacks must be at most 10')
  return {
    stacks: stackCount,
    freerunTurns: requireNonNegativeInteger(freerunTurns, 'freerunTurns'),
    freerunCooldown: requireNonNegativeInteger(freerunCooldown, 'freerunCooldown'),
    movedLastTurn: requireBoolean(movedLastTurn, 'movedLastTurn'),
  }
}

function validateMomentumState(state: MomentumState): void {
  makeMomentumState(state.stacks, state.freerunTurns, state.freerunCooldown, state.movedLastTurn)
}

function copyMomentum(state: MomentumState, patch: Partial<MomentumState>): MomentumState {
  return makeMomentumState(
    patch.stacks ?? state.stacks,
    patch.freerunTurns ?? state.freerunTurns,
    patch.freerunCooldown ?? state.freerunCooldown,
    patch.movedLastTurn ?? state.movedLastTurn,
  )
}

export function momentumFreerunning(state: MomentumState): boolean {
  return state.freerunTurns > 0
}

/** `freerunCooldown <= 0 && !freerunning()`. */
export function momentumCanGainStack(state: MomentumState): boolean {
  validateMomentumState(state)
  return state.freerunCooldown <= 0 && !momentumFreerunning(state)
}

/**
 * Actor.postpone(target.cooldown() + (1/target.speed())) as used by
 * Momentum.gainStack. `currentActAt` is the buff's current Actor.time.
 * Postpone only moves the time later; near-integer results are rounded.
 * The caller must call this only when the gainStack branch ran (cooldown 0
 * and not running), including when the stack count is already capped at 10.
 */
export function momentumPostponeTime(
  currentActAt: number,
  now: number,
  actorCooldown: number,
  actorSpeed: number,
): number {
  const current = requireFiniteNumber(currentActAt, 'currentActAt')
  const currentNow = requireFiniteNumber(now, 'now')
  const cooldown = requireFiniteNumber(actorCooldown, 'actorCooldown')
  const speed = requireFiniteNumber(actorSpeed, 'actorSpeed')
  if (speed <= 0) throw new RangeError('actorSpeed must be positive')
  const delay = f32(f32(cooldown) + f32(1 / speed))
  const proposed = f32(f32(currentNow) + delay)
  if (!(current < proposed)) return current
  const fraction = Math.abs(proposed % 1)
  return fraction < 0.001 ? Math.round(proposed) : proposed
}

export interface MomentumGainResult {
  readonly state: MomentumState
  /** True when the stack count actually increased (cap may block it). */
  readonly gained: boolean
  /** The gainStack branch ran (cooldown 0 and not running). */
  readonly triggered: boolean
  readonly setAction: boolean
  readonly refreshHero: boolean
}

/**
 * Momentum.gainStack, called once per Hero.move and Char.swapPositions when
 * the hero is a Freerunner:
 *   movedLastTurn = true
 *   if cooldown <= 0 && !freerunning: stacks = min(stacks+1, 10)
 * At the cap the action indicator still refreshes, but `gained` is false.
 * The caller must separately call momentumPostponeTime for the buff deadline.
 */
export function momentumGainStack(state: MomentumState): MomentumGainResult {
  validateMomentumState(state)
  const triggered = momentumCanGainStack(state)
  if (!triggered) {
    return {
      state: copyMomentum(state, { movedLastTurn: true }),
      gained: false,
      triggered: false,
      setAction: false,
      refreshHero: false,
    }
  }
  const stacks = Math.min(state.stacks + 1, MOMENTUM_MAX_STACKS)
  return {
    state: copyMomentum(state, { stacks, movedLastTurn: true }),
    gained: stacks > state.stacks,
    triggered: true,
    setAction: true,
    refreshHero: true,
  }
}

/**
 * `GameMath.gate(0, stacks-1, Math.round(stacks * 0.667f))`.
 * Note GameMath.gate's signature is (min, value, max), so this is effectively
 * min(stacks-1, round(stacks*0.667f)) with a lower bound of 0.
 */
export function momentumDecayStacks(stacks: number): number {
  const count = requireNonNegativeInteger(stacks, 'stacks')
  const rounded = javaRoundFloat(f32(count * MOMENTUM_DECAY_FACTOR))
  return Math.max(0, Math.min(count - 1, rounded))
}

export interface MomentumActContext {
  readonly invisible: number
  readonly talents?: Partial<RogueTalents>
}

export interface MomentumActResult {
  readonly state: MomentumState
  /** 0.5/1/2 turns of Hero speed are handled by the caller; buffs always spend 1. */
  readonly spent: number
  /** Speedy Stealth +1 passive granted its +2 stacks this tick. */
  readonly speedyStealthTriggered: boolean
  /** The no-movement decay branch ran. */
  readonly decayed: boolean
  readonly setAction: boolean
  readonly clearAction: boolean
  readonly refreshActionIndicator: boolean
  readonly refreshHero: boolean
  readonly iconVisible: boolean
}

/**
 * One Momentum.act() tick (priority HERO_PRIO+1, i.e. before the hero).
 * Order is upstream:
 *   1. decrement freerunCooldown
 *   2. if cooldown == 0 && !running && invisible && Speedy Stealth >= 1:
 *        +2 stacks (once, not per talent point), movedLastTurn = true, set action
 *   3. if running: freerunTurns-- unless (invisible && Speedy Stealth >= 2)
 *      else if !movedLastTurn: decay
 *   4. movedLastTurn = false; spend(TICK)
 * The buff never detaches by itself.
 */
export function momentumAct(state: MomentumState, ctx: MomentumActContext): MomentumActResult {
  validateMomentumState(state)
  const invisible = requireNonNegativeInteger(ctx.invisible, 'invisible')
  const talents = readRogueTalents(ctx.talents ?? {})
  let stacks = state.stacks
  let freerunTurns = state.freerunTurns
  let freerunCooldown = state.freerunCooldown
  let movedLastTurn = state.movedLastTurn
  let speedyStealthTriggered = false
  let decayed = false
  let setAction = false
  let clearAction = false
  let refreshActionIndicator = false
  let refreshHero = false

  if (freerunCooldown > 0) freerunCooldown--

  if (
    freerunCooldown === 0 &&
    freerunTurns === 0 &&
    invisible > 0 &&
    talents.speedyStealth >= 1
  ) {
    stacks = Math.min(stacks + 2, MOMENTUM_MAX_STACKS)
    movedLastTurn = true
    speedyStealthTriggered = true
    setAction = true
    refreshHero = true
  }

  if (freerunTurns > 0) {
    if (invisible === 0 || talents.speedyStealth < 2) freerunTurns--
  } else if (!movedLastTurn) {
    stacks = momentumDecayStacks(stacks)
    decayed = true
    if (stacks <= 0) {
      clearAction = true
      refreshHero = true
    } else {
      refreshActionIndicator = true
    }
  }
  movedLastTurn = false

  const next = makeMomentumState(stacks, freerunTurns, freerunCooldown, movedLastTurn)
  return {
    state: next,
    spent: ROGUE_TICK,
    speedyStealthTriggered,
    decayed,
    setAction,
    clearAction,
    refreshActionIndicator,
    refreshHero,
    iconVisible: momentumIconVisible(next),
  }
}

export interface MomentumActivationResult {
  readonly state: MomentumState
  /** Momentum.doAction does not spend a turn. */
  readonly spent: 0
  readonly previousStacks: number
  readonly clearAction: true
  readonly refreshHero: true
  /** Speck JET burst count: 5 + momentumStacks. */
  readonly burstSpeckCount: number
}

/**
 * Momentum.doAction (ActionIndicator click):
 *   freerunTurns = 2*momentumStacks
 *   freerunCooldown = 10 + 4*momentumStacks
 *   momentumStacks = 0
 *   clear action indicator
 * The comment upstream notes the cooldown is functionally 10+2*stacks when
 * the active effect ends, because cooldown also ticks during freerunning.
 */
export function momentumActivate(state: MomentumState): MomentumActivationResult {
  validateMomentumState(state)
  return {
    state: copyMomentum(state, {
      stacks: 0,
      freerunTurns: MOMENTUM_FREERUN_TURNS_PER_STACK * state.stacks,
      freerunCooldown: MOMENTUM_COOLDOWN_BASE + MOMENTUM_COOLDOWN_PER_STACK * state.stacks,
    }),
    spent: 0,
    previousStacks: state.stacks,
    clearAction: true,
    refreshHero: true,
    burstSpeckCount: 5 + state.stacks,
  }
}

export interface MomentumVisibilityContext {
  readonly invisible: number
  readonly talents?: Partial<RogueTalents>
}

/**
 * Momentum.speedMultiplier:
 *   freerunning -> 2
 *   else invisible && Speedy Stealth == 3 -> 2
 *   else -> 1
 * It is applied by Hero.speed() after armor speed penalties and Ring of Haste.
 * It affects movement cost (`delay / speed()`), not Hero.attackDelay().
 */
export function momentumSpeedMultiplier(
  state: MomentumState,
  ctx: MomentumVisibilityContext,
): number {
  const invisible = requireNonNegativeInteger(ctx.invisible, 'invisible')
  const talents = readRogueTalents(ctx.talents ?? {})
  if (state.freerunTurns > 0) return 2
  return invisible > 0 && talents.speedyStealth === 3 ? 2 : 1
}

/**
 * Momentum.evasionBonus(heroLvl, excessArmorStr):
 *   freerunning -> heroLvl/2 (Java int division) + excessArmorStr*EvasiveArmor
 *   otherwise -> 0
 * Caller context: excessArmorStr = max(0, hero.STR() - armor.STRReq()) and the
 * bonus is only reached inside Armor.evasionFactor when armor is equipped.
 */
export function momentumEvasionBonus(
  state: MomentumState,
  heroLevel: number,
  excessArmorStrength: number,
  talents: Partial<RogueTalents> = {},
): number {
  const level = requireNonNegativeInteger(heroLevel, 'heroLevel')
  const excess = requireNonNegativeInteger(excessArmorStrength, 'excessArmorStrength')
  const points = readRogueTalents(talents).evasiveArmor
  if (state.freerunTurns <= 0) return 0
  return Math.trunc(level / 2) + excess * points
}

/**
 * Hero.attackSkill missile branch: while freerunning, accuracy is multiplied
 * by `1f + points/2f` (1.5/2/2.5). This is applied before the hit RNG draws.
 * Upstream applies it to every MissileWeapon attacking weapon; projectile
 * damage below only applies to thrown weapons, not SpiritBow (which overrides
 * damageRoll and does not call MissileWeapon.damageRoll).
 */
export function momentumProjectileAccuracyMultiplier(
  state: MomentumState,
  talents: Partial<RogueTalents> = {},
): number {
  if (state.freerunTurns <= 0) return 1
  return 1 + readRogueTalents(talents).projectileMomentum * PROJECTILE_MOMENTUM_ACCURACY_PER_POINT
}

/**
 * MissileWeapon.damageRoll: while freerunning, AFTER the weapon damage roll,
 * augment and excess-STR bonus, multiply the final int by `1f + 0.15f*points`
 * and Math.round. Do not scale damageMin/damageMax before rolling: that changes
 * both the distribution and the rounding. Kunai/ThrowingKnife apply it to
 * their surprise-attack branch as well; SpiritBow does not.
 */
export function momentumProjectileDamageMultiplier(
  state: MomentumState,
  talents: Partial<RogueTalents> = {},
): number {
  if (state.freerunTurns <= 0) return 1
  const points = readRogueTalents(talents).projectileMomentum
  return f32(1 + f32(PROJECTILE_MOMENTUM_DAMAGE_PER_POINT * points))
}

/** Buff icon is shown when stacks > 0 or the cooldown is still running. */
export function momentumIconVisible(state: MomentumState): boolean {
  return state.stacks > 0 || state.freerunCooldown > 0
}

/** Momentum.iconFadePercent; upstream does not clamp the result. */
export function momentumIconFadePercent(state: MomentumState): number {
  if (state.freerunTurns > 0) return f32((20 - state.freerunTurns) / 20)
  if (state.freerunCooldown > 0) return f32(state.freerunCooldown / 30)
  return 0
}

/** Momentum.iconTextDisplay. */
export function momentumIconText(state: MomentumState): string {
  if (state.freerunTurns > 0) return String(state.freerunTurns)
  if (state.freerunCooldown > 0) return String(state.freerunCooldown)
  return ''
}

/** Momentum.name. */
export function momentumName(state: MomentumState): string {
  if (state.freerunTurns > 0) return MOMENTUM_RUNNING_NAME
  if (state.freerunCooldown > 0) return MOMENTUM_RESTING_NAME
  return MOMENTUM_BUFF_NAME
}

/** Momentum.tintIcon: yellow while ready/running, blue otherwise. */
export function momentumTint(state: MomentumState): number {
  if (state.freerunCooldown === 0 || state.freerunTurns > 0) return 0xffff00
  return 0x8080ff
}

/** Momentum's three saved fields. movedLastTurn is deliberately excluded. */
export interface MomentumSaveData {
  readonly version: typeof MOMENTUM_SAVE_VERSION
  readonly stacks: number
  readonly freerunTurns: number
  readonly freerunCooldown: number
}

export function momentumToSave(state: MomentumState): MomentumSaveData {
  validateMomentumState(state)
  return {
    version: MOMENTUM_SAVE_VERSION,
    stacks: state.stacks,
    freerunTurns: state.freerunTurns,
    freerunCooldown: state.freerunCooldown,
  }
}

/**
 * Momentum.restoreFromBundle: restores three ints, sets movedLastTurn=false,
 * and calls ActionIndicator.setAction(this) only when
 * `momentumStacks > 0 && freerunTurns <= 0`.
 */
export function momentumFromSave(data: unknown): MomentumState {
  if (typeof data !== 'object' || data === null) throw new TypeError('momentum save must be an object')
  const record = data as Record<string, unknown>
  if (record.version !== MOMENTUM_SAVE_VERSION) {
    throw new RangeError(`unsupported momentum save version: ${String(record.version)}`)
  }
  return makeMomentumState(
    record.stacks as number,
    record.freerunTurns as number,
    record.freerunCooldown as number,
    false,
  )
}

/** restoreFromBundle's conditional ActionIndicator.setAction. */
export function momentumRestoreSetsAction(state: MomentumState): boolean {
  return state.stacks > 0 && state.freerunTurns <= 0
}

/**
 * Persisted `engine:momentum` component payload. Momentum.storeInBundle writes
 * only these three ints; `movedLastTurn` is runtime-only and restore sets it
 * back to false.
 */
export function momentumFromComponent(
  data: Readonly<Record<string, unknown>>,
  movedLastTurn = false,
): MomentumState {
  return makeMomentumState(
    data.stacks as number,
    data.freerunTurns as number,
    data.freerunCooldown as number,
    movedLastTurn,
  )
}

/** The `engine:momentum` component data counterpart to momentumFromComponent. */
export function momentumToComponent(
  targetId: number,
  state: MomentumState,
): { readonly targetId: number; readonly stacks: number; readonly freerunTurns: number; readonly freerunCooldown: number } {
  validateMomentumState(state)
  return {
    targetId: requireNonNegativeInteger(targetId, 'targetId'),
    stacks: state.stacks,
    freerunTurns: state.freerunTurns,
    freerunCooldown: state.freerunCooldown,
  }
}
