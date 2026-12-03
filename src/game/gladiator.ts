/*
 * Gladiator Combo: complete pure-rule port of Combo.java and every Hero/Char
 * call site that gives it meaning.
 *
 * Pinned upstream: 57a4e06a4caf162446d1c28caa7983f0493fecf0
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/Combo.java
 *   .../actors/hero/Hero.java              (shoot L462-495, onAttackComplete L2355-2380,
 *                                           defenseSkill L566-612, defenseVerb L614-640,
 *                                           drRoll L642-666, damageRoll L668-..., canAttack L754-780,
 *                                           attackDelay L782-813, spendAndNext L830-834)
 *   .../actors/Char.java                   (attack L372-591, hit L618-674, drRoll L701-707,
 *                                           damage L830-832: negative damage is ignored)
 *   .../items/wands/WandOfBlastWave.java   (throwChar L203-275)
 *   .../items/BrokenSeal.java              (WarriorShield.reduceCooldown L358-361)
 *   .../actors/buffs/HoldFast.java         (buffDecayFactor L73-89)
 *   .../actors/hero/abilities/warrior/Endure.java (Combo.addTime(3f) L59-62)
 *   .../actors/buffs/FlavourBuff.java      (ParryTracker expiry)
 *   .../windows/WndCombo.java              (move names / requirement labels)
 *   core/src/main/assets/messages/actors/actors_zh.properties L167-187
 *
 * This module is the replacement for the old `subclass.gladiatorComboDamage`
 * slice. Upstream has NO passive +10% damage per combo point. A normal
 * Gladiator attack only increments the combo counter and refreshes its window;
 * all damage changes come from the five explicit combo moves below. Any engine
 * that keeps applying `gladiatorComboDamage` is wrong and must be migrated.
 *
 * The module is pure and standalone: no imports, no engine/contracts edits, no
 * DOM, no clock, no mutation of caller objects, no random source. Callers own
 * actor state, scheduler time, actor order, RNG and every visual event. Floating
 * point arithmetic follows Java `float` where upstream stores/rounds a float
 * (Math.fround below); Java `int` division truncates toward zero.
 *
 * ---------------------------------------------------------------------------
 * RNG CALL ORDER (this module never draws; the caller must draw exactly here)
 * ---------------------------------------------------------------------------
 * 1. Combo build/tick/parry tracker/knockback/fury loop consume NO random.
 * 2. Every combo move attacks with `Char.INFINITE_ACCURACY`. The caller must
 *    short-circuit Char.hit to `true` BEFORE drawing accuracy/evasion. If it
 *    rolls anyway, parity is lost.
 * 3. SLAM: BEFORE the attack, draw `hero.drRoll()` in Hero order
 *    (Char Barkskin NormalIntRange, armor NormalIntRange, weapon NormalIntRange;
 *    each is two Random.Float draws) and pass it as `slamDrRoll`. Then run the
 *    ordinary attack: enemy.drRoll -> Hero.damageRoll -> defenseProc -> attackProc.
 * 4. CRUSH primary attack: ordinary attack order. Then, in the engine's
 *    deterministic Actor.chars() order, for each eligible secondary enemy call
 *    `heroDamageRoll()` and then `targetDrRoll(id)` and apply the returned
 *    damage in that same order. `crushAoeHits` invokes the callbacks in exactly
 *    that order and skips ineligible targets without drawing.
 * 5. CLOBBER/PARRY/FURY: ordinary attack order per hit. FURY repeats the full
 *    ordinary attack (including enchantment procs) for every remaining hit.
 * 6. Kill windows/hit combo refresh/ParryTracker expiry/Lethal Defense consume
 *    no random.
 *
 * ---------------------------------------------------------------------------
 * WHO CALLS Combo.hit
 * ---------------------------------------------------------------------------
 * Combo.doAttack's whole on-hit switch sits inside `if (hero.attack(...))`, so
 * every effect below requires Char.attack to return true (it returns false for
 * an invulnerable target, and INFINITE_ACCURACY can still lose to
 * INFINITE_EVASION). Inside that branch:
 *   - CLOBBER: `if (!wasAlly) hit(enemy);` (Combo.java L389), after the knockback
 *     distance is computed and before the throwChar call, and before the
 *     post-attack switch, so `clobberUsed` and `getHighestMove()` see the
 *     POST-hit count while `clobberKnockback` must see the PRE-hit count.
 *   - PARRY:   `hit(enemy);` unconditionally (Combo.java L395), including when the
 *     target counts as an ally.
 *   - SLAM, CRUSH, FURY: no Combo.hit call. Normal hero attacks build combo in
 *     Hero.onAttackComplete/Hero.shoot, NOT through Combo.doAttack, so an engine
 *     must not run both paths for one combo move.
 * `comboAfterAttack` applies that hit itself, in upstream order, and returns the
 * ComboHitResult so the caller can run ActionIndicator/GLog/Badges side effects.
 * ---------------------------------------------------------------------------
 *
 * Integration gaps that this pure module deliberately cannot close (the engine
 * currently has no API for them) are listed below. The most important are:
 * pre-armor damage multipliers and
 * flat bonus damage, true infinite accuracy, a persistent Combo state, a per-
 * tick Combo actor, ParryTracker/RiposteTracker actors, and immediate
 * knockback/pit/AOE resolution.
 */

const f32 = Math.fround

/** Actor.TICK (Actor.java L39). */
export const COMBO_TICK = 1
/** Combo.base window `5f` (Combo.java L63, L93-95). */
export const COMBO_BASE_WINDOW = 5
/** Combo.hit kill window `15f` (Combo.java L99). */
export const COMBO_KILL_WINDOW = 15
/** `15f*pointsInTalent(CLEAVE)` (Combo.java L99). */
export const COMBO_CLEAVE_BONUS_PER_POINT = 15
/** First combo requirement and move grid (Combo.java L211-216). */
export const COMBO_AOE_LIMIT = 3
/** ParryTracker duration: `Buff.affect(..., Actor.TICK)` (Combo.java L294). */
export const PARRY_TRACKER_DURATION = COMBO_TICK
/** ParryTracker `actPriority = HERO_PRIO+1` (Combo.java L304; Actor.java L49). */
export const PARRY_TRACKER_PRIORITY = 1
/** Combo extends Buff, so its `actPriority` is `BUFF_PRIO` (Buff.java L42; Actor.java L52). */
export const COMBO_ACT_PRIORITY = -30
/** RiposteTracker `actPriority = VFX_PRIO` (Combo.java L317; Actor.java L48). */
export const RIPOSTE_TRACKER_PRIORITY = 100
/** WarriorShield COOLDOWN_START (BrokenSeal.java L261). */
export const WARRIOR_SHIELD_COOLDOWN_START = 150
/** reduceCooldown lower clamp (BrokenSeal.java L360). */
export const WARRIOR_SHIELD_MIN_COOLDOWN = -150
/** Badges.validateMasteryCombo milestone (Badges.java L1008-1013). */
export const COMBO_MASTERY_BADGE_COUNT = 10
/** FURY's Java `0.6f`, kept as a float32 value. */
export const FURY_DAMAGE_MULTIPLIER = f32(0.6)
/** CRUSH's Java `0.25f`. */
export const CRUSH_DAMAGE_PER_COMBO = 0.25
/** Vulnerable's Java `1.33f`. */
export const VULNERABLE_DAMAGE_MULTIPLIER = f32(1.33)
/** Persistent combo codec version for the Web save envelope. */
export const COMBO_SAVE_VERSION = 1 as const

export type CombatAlignment = 'enemy' | 'ally' | 'neutral'
export type ComboMoveId = 'clobber' | 'slam' | 'parry' | 'crush' | 'fury'

export interface ComboMoveSpec {
  readonly id: ComboMoveId
  /** ComboMove.comboReq (Combo.java L212-216). */
  readonly comboReq: number
  /** ComboMove.tintColor (Combo.java L212-216). */
  readonly tintColor: number
  /** Upstream `actors_zh.properties` name for this move. */
  readonly name: string
  /** Upstream message key, used by WndCombo. */
  readonly messageKey: string
}

/** Enum order is significant: getHighestMove iterates it (Combo.java L269-277). */
export const COMBO_MOVES: readonly ComboMoveSpec[] = [
  { id: 'clobber', comboReq: 2, tintColor: 0x00ff00, name: '冲击', messageKey: 'actors.buffs.combo$combomove.clobber' },
  { id: 'slam', comboReq: 4, tintColor: 0xccff00, name: '撞击', messageKey: 'actors.buffs.combo$combomove.slam' },
  { id: 'parry', comboReq: 6, tintColor: 0xffff00, name: '招架', messageKey: 'actors.buffs.combo$combomove.parry' },
  { id: 'crush', comboReq: 8, tintColor: 0xffcc00, name: '横扫', messageKey: 'actors.buffs.combo$combomove.crush' },
  { id: 'fury', comboReq: 10, tintColor: 0xff0000, name: '暴雨', messageKey: 'actors.buffs.combo$combomove.fury' },
]

const MOVE_BY_ID: ReadonlyMap<ComboMoveId, ComboMoveSpec> = new Map(COMBO_MOVES.map(move => [move.id, move]))

export function comboMoveSpec(move: ComboMoveId): ComboMoveSpec {
  const spec = MOVE_BY_ID.get(move)
  if (!spec) throw new RangeError(`Unknown combo move: ${String(move)}`)
  return spec
}

export function comboMoveName(move: ComboMoveId): string {
  return comboMoveSpec(move).name
}

/** WndCombo.java L56: `windows.wndcombo.combo_req=(%d连击)`. */
export function comboRequirementLabel(comboReq: number): string {
  return `(${requireNonNegativeInteger(comboReq, 'comboReq')}连击)`
}

/** Persistent Combo fields (Combo.java L61-63, L145-156, L266-267). */
export interface ComboState {
  readonly count: number
  /** Java float, remaining turns. Combo.java L62. */
  readonly comboTime: number
  /** Java float, only used by iconFadePercent (Combo.java L63, L81-83). */
  readonly initialComboTime: number
  readonly clobberUsed: boolean
  readonly parryUsed: boolean
}

/** Talent points are capped at 3 upstream (Talent.java L107). */
export interface ComboTalents {
  readonly cleave: number
  readonly enhancedCombo: number
  readonly lethalDefense: number
}

export const NO_COMBO_TALENTS: Readonly<ComboTalents> = Object.freeze({ cleave: 0, enhancedCombo: 0, lethalDefense: 0 })

export function readComboTalents(talents: Partial<ComboTalents> = {}): ComboTalents {
  return {
    cleave: talentPoints(talents.cleave, 'cleave'),
    enhancedCombo: talentPoints(talents.enhancedCombo, 'enhancedCombo'),
    lethalDefense: talentPoints(talents.lethalDefense, 'lethalDefense'),
  }
}

function requireFiniteNumber(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new RangeError(`${label} must be a finite number`)
  return value
}

function requireNonNegativeNumber(value: number, label: string): number {
  const result = requireFiniteNumber(value, label)
  if (result < 0) throw new RangeError(`${label} must be non-negative`)
  return result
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

function talentPoints(value: number | undefined, label: string): number {
  if (value === undefined) return 0
  const points = requireSafeInteger(value, label)
  if (points < 0 || points > 3) throw new RangeError(`${label} must be between 0 and 3`)
  return points
}

function makeComboState(
  count: number,
  comboTime: number,
  initialComboTime: number,
  clobberUsed: boolean,
  parryUsed: boolean,
): ComboState {
  const initial = requireFiniteNumber(initialComboTime, 'initialComboTime')
  if (initial <= 0) throw new RangeError('initialComboTime must be positive')
  return {
    count: requireNonNegativeInteger(count, 'count'),
    comboTime: f32(requireFiniteNumber(comboTime, 'comboTime')),
    initialComboTime: f32(initial),
    clobberUsed,
    parryUsed,
  }
}

function copyCombo(state: ComboState, patch: Partial<ComboState>): ComboState {
  return makeComboState(
    patch.count ?? state.count,
    patch.comboTime ?? state.comboTime,
    patch.initialComboTime ?? state.initialComboTime,
    patch.clobberUsed ?? state.clobberUsed,
    patch.parryUsed ?? state.parryUsed,
  )
}

/** Java `(int)Math.floor(float + 0.5f)` (Math.round(float)). */
function javaRoundFloat(value: number): number {
  return Math.floor(f32(f32(value) + 0.5))
}

/** Combo's initial fields: count=0, comboTime=0f, initialComboTime=5f. */
export function createComboState(): ComboState {
  return makeComboState(0, 0, COMBO_BASE_WINDOW, false, false)
}

// ---------------------------------------------------------------------------
// Combo accumulation and timing (Combo.java L61-134, Hero.java L2355-2380/L462-495)
// ---------------------------------------------------------------------------

/**
 * Hero.onAttackComplete / Hero.shoot only create/increment Combo when the hero
 * is a Gladiator, the hit was successful, the attack was melee or a thrown
 * weapon, and the target counted as an enemy at attack start. A Mimic that is
 * still neutral is explicitly treated as an enemy (Hero.java L2355-2362).
 * Wand/ability/other attacks do not call Combo.hit at all.
 */
export interface ComboTriggerContext {
  readonly hit: boolean
  readonly subclass: string | undefined
  readonly attackKind: 'melee' | 'thrown' | 'other'
  readonly targetAlignment: CombatAlignment
  readonly targetIsMimic: boolean
}

export function shouldBuildCombo(input: ComboTriggerContext): boolean {
  if (!input.hit || input.subclass !== 'gladiator') return false
  if (input.attackKind !== 'melee' && input.attackKind !== 'thrown') return false
  return input.targetAlignment === 'enemy' || (input.targetIsMimic && input.targetAlignment === 'neutral')
}

export interface ComboHitOptions {
  /** `enemy.isAlive()` AFTER the attack resolved. */
  readonly enemyAlive: boolean
  /**
   * `enemy.buff(Corruption.class) != null && enemy.HP == enemy.HT`: a corrupted
   * enemy restored to full HP treated as a kill for the window (Combo.java L98).
   */
  readonly corruptedAtFullHp?: boolean
}

export interface ComboHitResult {
  readonly state: ComboState
  readonly highestMove: ComboMoveId | null
  /** GLog.p + ActionIndicator.setAction (Combo.java L103-110). */
  readonly announceCombo: boolean
  /** Badges.validateMasteryCombo(count) is called whenever a move is unlocked. */
  readonly validateMasteryCombo: boolean
  readonly comboWindowExtendedByKill: boolean
}

/**
 * Combo.hit (Combo.java L90-114):
 *   count++
 *   if comboTime <= 5: comboTime = max(comboTime, 5); initialComboTime = 5
 *   if dead or corrupted-full-hp: comboTime = initialComboTime = 15 + 15*CLEAVE
 * Returns the state even when a combo move's own hit() call should follow.
 */
export function comboOnHit(
  state: ComboState,
  options: ComboHitOptions,
  talents: Partial<ComboTalents> = {},
): ComboHitResult {
  const points = readComboTalents(talents)
  let comboTime = state.comboTime
  let initialComboTime = state.initialComboTime
  if (comboTime <= COMBO_BASE_WINDOW) {
    comboTime = Math.max(comboTime, COMBO_BASE_WINDOW)
    initialComboTime = COMBO_BASE_WINDOW
  }
  const killWindow = !options.enemyAlive || options.corruptedAtFullHp === true
  if (killWindow) {
    // Cleave's 15-turn base is unconditional; the talent adds 15 per point.
    comboTime = f32(COMBO_KILL_WINDOW + COMBO_CLEAVE_BONUS_PER_POINT * points.cleave)
    initialComboTime = comboTime
  }
  const next = copyCombo(state, { count: state.count + 1, comboTime, initialComboTime })
  const highestMove = highestComboMove(next)
  return {
    state: next,
    highestMove,
    announceCombo: highestMove !== null,
    validateMasteryCombo: highestMove !== null && next.count === COMBO_MASTERY_BADGE_COUNT,
    comboWindowExtendedByKill: killWindow,
  }
}

export interface ComboActResult {
  readonly state: ComboState
  readonly detached: boolean
  /** detach() also clears the ActionIndicator (Combo.java L120-124). */
  readonly clearAction: boolean
  readonly spent: number
}

/**
 * Combo.act (Combo.java L127-134):
 *   comboTime -= TICK * HoldFast.buffDecayFactor(target); spend(TICK)
 *   detach when comboTime <= 0
 * The caller must tick this once per scheduler TICK while the buff exists.
 * HoldFast factors: 1 / 0.5 / 0.25 / 0 (HoldFast.java L73-89).
 */
export function comboAct(state: ComboState, holdFastDecayFactor = 1): ComboActResult {
  const factor = requireNonNegativeNumber(holdFastDecayFactor, 'holdFastDecayFactor')
  const comboTime = f32(state.comboTime - f32(factor))
  const detached = comboTime <= 0
  return {
    state: copyCombo(state, { comboTime }),
    detached,
    clearAction: detached,
    spent: COMBO_TICK,
  }
}

/** Combo.addTime (Combo.java L116-118), used by Endure's +3f (Endure.java L59-62). */
export function comboAddTime(state: ComboState, time: number): ComboState {
  return copyCombo(state, { comboTime: f32(state.comboTime + f32(requireFiniteNumber(time, 'time'))) })
}

/** Combo.iconFadePercent (Combo.java L80-83). */
export function comboIconFadePercent(state: ComboState): number {
  if (state.initialComboTime <= 0) return 0
  const fade = f32(f32(state.initialComboTime - state.comboTime) / state.initialComboTime)
  return Math.max(0, fade)
}

/** Combo.iconTextDisplay: `Integer.toString((int)comboTime)` (Combo.java L86-88). */
export function comboIconText(state: ComboState): string {
  return String(Math.trunc(state.comboTime))
}

/** DecimalFormat("#.##") for the reachable non-negative float values. */
export function formatComboTurns(value: number): string {
  const text = Math.max(0, requireFiniteNumber(value, 'value')).toFixed(2)
  return text.replace(/\.?0+$/, '')
}

/** Combo.desc with the zh `actors.buffs.combo.desc` text (actors_zh L172). */
export function comboDescription(state: ComboState): string {
  return (
    '角斗士在成功击中对手时会积累战斗气势。每次攻击命中都会增加1次连击，但长时间不进行攻击，连击数就会归零。只要角斗士仍在积攒连击，其破碎纹章提供的护盾就不会衰减。\n' +
    '积攒连击可以激活必定命中的连击战技！当连击数到达2、4、6、8、10时可分别激活不同的连击战技。部分连击战技会重置连击数，部分则不会，但每种连击战技在每次连击中只能使用一次。\n\n' +
    `当前连击：${state.count}\n\n连击归零剩余回合：${formatComboTurns(state.comboTime)}`
  )
}

/** `GLog.p(Messages.get(this, "combo", count))` (Combo.java L108). */
export function comboLogMessage(count: number): string {
  return `${requireNonNegativeInteger(count, 'count')}连击！`
}

export const COMBO_BAD_TARGET_MESSAGE = '你的目标必须是攻击距离以内的敌人。'
export const COMBO_PROMPT_MESSAGE = '选择一个攻击目标'
export const COMBO_WINDOW_TITLE = '选择连击战技'

// ---------------------------------------------------------------------------
// Move unlocking, availability and presentation (Combo.java L173-301)
// ---------------------------------------------------------------------------

/** Combo.getHighestMove (Combo.java L269-277): last enum entry whose req is met. */
export function highestComboMove(state: ComboState): ComboMoveId | null {
  let best: ComboMoveId | null = null
  for (const move of COMBO_MOVES) {
    if (state.count >= move.comboReq) best = move.id
  }
  return best
}

/** Combo.canUseMove (Combo.java L283-287). */
export function canUseComboMove(state: ComboState, move: ComboMoveId): boolean {
  if (move === 'clobber' && state.clobberUsed) return false
  if (move === 'parry' && state.parryUsed) return false
  return comboMoveSpec(move).comboReq <= state.count
}

/**
 * ComboMove.desc's empowered branch conditions (Combo.java L229-261). These
 * gate the localized description only; actual leap range is decided by
 * comboTargetVerdict, and actual Clobber empowerment by clobberKnockback.
 */
export function comboMoveEmpowered(
  state: ComboState,
  move: ComboMoveId,
  talents: Partial<ComboTalents> = {},
): boolean {
  const enhanced = readComboTalents(talents).enhancedCombo
  switch (move) {
    case 'clobber':
      return state.count >= 7 && enhanced >= 1
    case 'parry':
      return state.count >= 9 && enhanced >= 2
    case 'slam':
    case 'crush':
    case 'fury':
      return state.count >= 3 && enhanced >= 3
  }
}

/** Combo.ComboMove.desc in zh (Combo.java L229-261; actors_zh L173-187). */
export function comboMoveDescription(
  state: ComboState,
  move: ComboMoveId,
  talents: Partial<ComboTalents> = {},
): string {
  const empowered = comboMoveEmpowered(state, move, talents)
  const leap = Math.trunc(state.count / 3)
  const count = state.count
  switch (move) {
    case 'clobber':
      return empowered
        ? '将一名敌人_击退3格，施加眩晕，并且可以将其击落深渊_，但不造成伤害。提升1点连击数。'
        : '将一名敌人击退2格，但不造成伤害，也不能将其击落深渊。提升1点连击数。'
    case 'slam':
      return empowered
        ? `_跳跃最多${leap}格以接近目标_，并对其造成等同于自身防御${count * 20}%(连击数x20%)的额外伤害。使用后重置连击数。`
        : `造成等同于自身防御${count * 20}%(连击数x20%)的额外伤害。使用后重置连击数。`
    case 'parry':
      return empowered
        ? '使用后，招架下一回合内受到的_所有攻击_，并立即进行反击。若未触发招架，则重置连击数。'
        : '使用后，招架下一回合内受到的首次攻击，并立即进行反击。若未触发招架，则重置连击数。'
    case 'crush':
      return empowered
        ? `_跳跃最多${leap}格以接近目标_，对主要目标造成${count * 25}%（连击数x25%）的伤害，并对7x7范围内的其它敌人造成一半伤害。使用后重置连击数。`
        : `对目标造成${count * 25}%(连击数x25%)的伤害，并对7x7范围内的其它敌人造成一半伤害。使用后重置连击数。`
    case 'fury':
      return empowered
        ? `_跳跃最多${leap}格以接近目标_，并根据你当前的连击数对敌人发动同等次数的攻击，每次攻击造成60%的伤害并可触发附魔效果。使用后重置连击数。`
        : '你每有1点连击数便对一个敌人攻击一次，每次攻击造成60%伤害，并可触发武器附魔。使用后重置连击数。'
  }
}

/**
 * Combo.indicatorColor (Combo.java L192-204): 0xDFDFDF with no unlocked move,
 * otherwise the highest move's tint darkened by 0.875 per channel.
 */
export function comboIndicatorColor(state: ComboState): number {
  const best = highestComboMove(state)
  if (best === null) return 0xdfdfdf
  const tint = comboMoveSpec(best).tintColor
  const r = Math.trunc((tint >> 16) * 0.875)
  const g = Math.trunc(((tint >> 8) & 0xff) * 0.875)
  const b = Math.trunc((tint & 0xff) * 0.875)
  return (r << 16) + (g << 8) + b
}

export type ComboMoveUnavailableReason = 'combo-too-low' | 'already-used'

export type ComboMoveStart =
  | {
      readonly kind: 'parry'
      readonly state: ComboState
      readonly parry: ParryTrackerState
      /** spendAndNext(Actor.TICK) (Combo.java L295). */
      readonly spend: number
      readonly finishTurn: true
      readonly busy: true
      /** Combo.useMove PARRY does Invisibility.dispel() (Combo.java L293). */
      readonly dispelInvisibility: true
    }
  | {
      readonly kind: 'select-target'
      readonly state: ComboState
      readonly move: Exclude<ComboMoveId, 'parry'>
    }
  | {
      readonly kind: 'unavailable'
      readonly state: ComboState
      readonly move: ComboMoveId
      readonly reason: ComboMoveUnavailableReason
    }

/**
 * Combo.useMove (Combo.java L289-301). WndCombo enables buttons with
 * canUseMove, so an unavailable result is exactly the disabled-button case and
 * must not mutate state.
 *
 * PARRY: parryUsed = true; comboTime = max(comboTime, 5); dispel invisibility;
 *        attach a 1-tick ParryTracker; spend and end the turn.
 * Others: set moveBeingUsed and enter CellSelector target selection.
 */
export function beginComboMove(state: ComboState, move: ComboMoveId): ComboMoveStart {
  if (move === 'clobber' && state.clobberUsed) {
    return { kind: 'unavailable', state, move, reason: 'already-used' }
  }
  if (move === 'parry' && state.parryUsed) {
    return { kind: 'unavailable', state, move, reason: 'already-used' }
  }
  if (!canUseComboMove(state, move)) {
    return { kind: 'unavailable', state, move, reason: 'combo-too-low' }
  }
  if (move === 'parry') {
    const next = copyCombo(state, {
      parryUsed: true,
      comboTime: Math.max(state.comboTime, COMBO_BASE_WINDOW),
    })
    return {
      kind: 'parry',
      state: next,
      parry: { parried: false },
      spend: COMBO_TICK,
      finishTurn: true,
      busy: true,
      dispelInvisibility: true,
    }
  }
  return { kind: 'select-target', state, move }
}

// ---------------------------------------------------------------------------
// ParryTracker / RiposteTracker (Combo.java L303-338, Hero.java L566-640)
// ---------------------------------------------------------------------------

/** ParryTracker's only field (Combo.java L306). It is not saved upstream. */
export interface ParryTrackerState {
  readonly parried: boolean
}

export interface ParryIncomingOptions {
  readonly canAttack: boolean
  readonly charmedByEnemy: boolean
}

export interface ParryDefenseDecision {
  readonly infiniteEvasion: true
  readonly riposte: boolean
}

/**
 * Hero.defenseSkill while ParryTracker is active (Hero.java L568-575):
 * return INFINITE_EVASION and attach RiposteTracker if the enemy is attackable
 * and the hero is not charmed by it. Callers must process this before any
 * accuracy/evasion roll.
 */
export function parryOnIncomingAttack(options: ParryIncomingOptions): ParryDefenseDecision {
  return { infiniteEvasion: true, riposte: options.canAttack && !options.charmedByEnemy }
}

export interface ParryVerbResult {
  /** null = tracker detaches. */
  readonly parryTracker: ParryTrackerState | null
  /** Combo is never dropped here: parried=true protects it in detach(). */
  readonly comboDropped: false
}

/**
 * Hero.defenseVerb (Hero.java L615-625), called on the guaranteed miss:
 *   parry.parried = true
 *   detach unless combo exists AND count >= 9 AND ENHANCED_COMBO >= 2
 * The Web engine has no sprite branch; it must still invoke this on every
 * parried hit, including when rendering is skipped.
 */
export function parryAfterDefenseVerb(
  state: ComboState | null,
  talents: Partial<ComboTalents> = {},
): ParryVerbResult {
  const keep =
    state !== null && state.count >= 9 && readComboTalents(talents).enhancedCombo >= 2
  return { parryTracker: keep ? { parried: true } : null, comboDropped: false }
}

export interface ParryExpiryResult {
  readonly comboDropped: boolean
}

/**
 * ParryTracker.detach (Combo.java L308-312): if nothing was parried and Combo
 * still exists, Combo is detached. Called when the 1-tick FlavourBuff expires.
 */
export function parryTrackerExpired(
  state: ComboState | null,
  tracker: ParryTrackerState,
): ParryExpiryResult {
  return { comboDropped: state !== null && !tracker.parried }
}

export interface ComboRipostePlan {
  readonly move: 'parry'
  readonly parameters: ComboAttackParameters
}

/**
 * RiposteTracker.act (Combo.java L320-338): if Combo still exists at act time,
 * perform doAttack(enemy) with moveBeingUsed=PARRY. Returns null when Combo was
 * lost before the riposte resolved. The riposte is a free attack: no turn is
 * spent, and post-attack PARRY does nothing.
 */
export function comboRiposte(state: ComboState | null): ComboRipostePlan | null {
  if (state === null) return null
  return { move: 'parry', parameters: comboAttackParameters(state, 'parry') }
}

// ---------------------------------------------------------------------------
// Attack parameters and per-move damage (Combo.java L340-480, Char.java L372-591)
// ---------------------------------------------------------------------------

export interface ComboAttackParameters {
  readonly move: ComboMoveId
  /** Passed as Char.attack's `dmgMulti` (pre-armor, Java float). */
  readonly damageMultiplier: number
  /** Passed as Char.attack's `dmgBonus` (added after the multiplier). */
  readonly damageBonus: number
  /** Char.INFINITE_ACCURACY: the accuracy/evasion roll must be skipped. */
  readonly infiniteAccuracy: true
}

export interface ComboAttackRollInput {
  /** REQUIRED for slam: the already-rolled Hero.drRoll() value. */
  readonly slamDrRoll?: number
}

/**
 * doAttack's damageMultiplier/dmgBonus switch + Char.attack's INFINITE_ACCURACY
 * (Combo.java L350-370).
 *   CLOBBER: 0 damage
 *   SLAM:    1x + round(hero.drRoll * count / 5f)   [roll before the attack]
 *   PARRY:   1x (riposte)
 *   CRUSH:   0.25f * count (primary hit; AOE is crushAoeHits)
 *   FURY:    0.6f
 */
export function comboAttackParameters(
  state: ComboState,
  move: ComboMoveId,
  input: ComboAttackRollInput = {},
): ComboAttackParameters {
  switch (move) {
    case 'clobber':
      return { move, damageMultiplier: 0, damageBonus: 0, infiniteAccuracy: true }
    case 'slam': {
      if (input.slamDrRoll === undefined) {
        throw new RangeError('slam requires the Hero.drRoll() value (slamDrRoll) before the attack')
      }
      return {
        move,
        damageMultiplier: 1,
        damageBonus: slamDamageBonus(state.count, input.slamDrRoll),
        infiniteAccuracy: true,
      }
    }
    case 'parry':
      return { move, damageMultiplier: 1, damageBonus: 0, infiniteAccuracy: true }
    case 'crush':
      return {
        move,
        damageMultiplier: f32(CRUSH_DAMAGE_PER_COMBO * state.count),
        damageBonus: 0,
        infiniteAccuracy: true,
      }
    case 'fury':
      return { move, damageMultiplier: FURY_DAMAGE_MULTIPLIER, damageBonus: 0, infiniteAccuracy: true }
  }
}

/** SLAM's `Math.round(target.drRoll() * count / 5f)` (Combo.java L359). */
export function slamDamageBonus(count: number, heroDrRoll: number): number {
  const combo = requireNonNegativeInteger(count, 'count')
  const dr = requireNonNegativeInteger(heroDrRoll, 'heroDrRoll')
  return javaRoundFloat(f32((dr * combo) / 5))
}

export interface CrushAoeTarget {
  readonly id: string
  readonly alignment: CombatAlignment
  /**
   * PathFinder distance from the HERO (not the primary target) using
   * `BArray.not(level.solid)` and limit 3 (Combo.java L399). Infinity when the
   * distance map left the cell at Integer.MAX_VALUE. 8-directional steps.
   */
  readonly distanceFromHero: number
  readonly vulnerable: boolean
  /** DwarfKing damage is attributed to the Combo buff (Combo.java L407-411). */
  readonly isDwarfKing?: boolean
}

export interface ComboAoeRandom {
  /** Hero.damageRoll(): a fresh weapon damage roll per AOE target. */
  heroDamageRoll(): number
  /** target.drRoll(): a fresh DR roll per AOE target. */
  targetDrRoll(targetId: string): number
}

export interface CrushAoeHit {
  readonly targetId: string
  readonly damage: number
  readonly heroDamageRoll: number
  readonly targetDrRoll: number
  /** Char.damage source for badge/challenge attribution. */
  readonly attribution: 'hero' | 'combo-buff'
}

/** Eligibility test from Combo.java L400-402. */
export function crushAoeEligible(target: CrushAoeTarget, primaryEnemyId: string): boolean {
  if (target.id === primaryEnemyId) return false
  if (target.alignment !== 'enemy') return false
  return (
    Number.isFinite(target.distanceFromHero) &&
    Number.isInteger(target.distanceFromHero) &&
    target.distanceFromHero >= 0 &&
    target.distanceFromHero <= COMBO_AOE_LIMIT
  )
}

/**
 * One CRUSH secondary hit (Combo.java L403-418):
 *   int aoeHit = round(hero.damageRoll() * 0.25f * count)
 *   aoeHit /= 2
 *   aoeHit -= target.drRoll()
 *   if vulnerable: aoeHit = (int)(aoeHit * 1.33f)
 * Negative results are returned as-is; Char.damage ignores dmg < 0
 * (Char.java L830-832), so the caller must not heal or clamp it to 0 damage.
 */
export function crushAoeDamage(
  heroDamageRoll: number,
  count: number,
  targetDrRoll: number,
  vulnerable: boolean,
): number {
  const roll = requireNonNegativeInteger(heroDamageRoll, 'heroDamageRoll')
  const combo = requireNonNegativeInteger(count, 'count')
  const dr = requireNonNegativeInteger(targetDrRoll, 'targetDrRoll')
  let aoeHit = javaRoundFloat(f32(f32(roll * CRUSH_DAMAGE_PER_COMBO) * combo))
  aoeHit = Math.trunc(aoeHit / 2)
  aoeHit -= dr
  if (vulnerable) aoeHit = Math.trunc(f32(aoeHit * VULNERABLE_DAMAGE_MULTIPLIER))
  return aoeHit
}

/**
 * CRUSH AOE in deterministic Actor.chars() order. The caller passes the ordered
 * chars snapshot; this function invokes heroDamageRoll() then targetDrRoll(id)
 * for each eligible target and skips ineligible ones without drawing. The
 * primary target is excluded because it already took the main attack.
 */
export function crushAoeHits(
  state: ComboState,
  primaryEnemyId: string,
  targets: readonly CrushAoeTarget[],
  random: ComboAoeRandom,
): readonly CrushAoeHit[] {
  const hits: CrushAoeHit[] = []
  for (const target of targets) {
    if (!crushAoeEligible(target, primaryEnemyId)) continue
    const heroDamageRoll = requireNonNegativeInteger(random.heroDamageRoll(), 'heroDamageRoll()')
    const targetDrRoll = requireNonNegativeInteger(random.targetDrRoll(target.id), 'targetDrRoll()')
    hits.push({
      targetId: target.id,
      damage: crushAoeDamage(heroDamageRoll, state.count, targetDrRoll, target.vulnerable),
      heroDamageRoll,
      targetDrRoll,
      attribution: target.isDwarfKing ? 'combo-buff' : 'hero',
    })
  }
  return hits
}

export interface ClobberTrajectory {
  /** Ballistica.dist of the post-enemy projectile (Combo.java L375-377). */
  readonly dist: number
  /** `Dungeon.level.pit[trajectory.path.get(index)]`; 0 is the enemy cell. */
  pitAt(index: number): boolean
}

export interface ClobberKnockback {
  /** Power passed to WandOfBlastWave.throwChar. */
  readonly distance: number
  /** Base Vertigoprolong duration; apply target.resist(Vertigo.class) upstream. */
  readonly vertigoTurns: number
  readonly empowered: boolean
}

export interface ClobberKnockbackInput {
  readonly enemyAlive: boolean
  readonly enemyFlying: boolean
  readonly trajectory: ClobberTrajectory
}

/**
 * CLOBBER's on-hit knockback selection (Combo.java L372-393):
 *   dist = 2
 *   if alive && count >= 7 && ENHANCED_COMBO >= 1: dist = 3, Vertigo 3
 *   else if !flying: while (dist > trajectory.dist || (dist > 0 && pit[path[dist]])) dist--
 * This whole block is inside `if (hero.attack(...))`, so the engine must only
 * call it when `outcome.hit` is true. It reads `count` BEFORE the
 * `if (!wasAlly) hit(enemy)` call, so pass the state comboAfterAttack received,
 * not the post-hit state it returns. throwChar runs only if the enemy did not
 * move (Combo.java L390).
 */
export function clobberKnockback(
  state: ComboState,
  input: ClobberKnockbackInput,
  talents: Partial<ComboTalents> = {},
): ClobberKnockback {
  const trajectoryDist = requireNonNegativeInteger(input.trajectory.dist, 'trajectory.dist')
  const empowered =
    input.enemyAlive && state.count >= 7 && readComboTalents(talents).enhancedCombo >= 1
  let distance = 2
  let vertigoTurns = 0
  if (empowered) {
    distance = 3
    vertigoTurns = 3
  } else if (!input.enemyFlying) {
    while (distance > trajectoryDist || (distance > 0 && input.trajectory.pitAt(distance))) {
      distance--
    }
  }
  return { distance: Math.max(0, distance), vertigoTurns, empowered }
}

export interface ThrowCharTrajectory {
  /** Number of steps available after the enemy cell (path[0] is the enemy). */
  readonly dist: number
  readonly openSpaceAt?: (index: number) => boolean
  readonly occupiedAt: (index: number) => boolean
}

export interface ThrowCharOptions {
  readonly power: number
  readonly boss: boolean
  readonly rooted: boolean
  readonly immovable: boolean
  readonly large: boolean
}

export interface ThrowCharPlan {
  readonly moved: boolean
  /** Final path index; 0 means no movement. */
  readonly distance: number
  readonly collided: boolean
}

/**
 * The distance part of WandOfBlastWave.throwChar (L203-275) used by CLOBBER
 * (`closeDoors=true`, `collideDmg=false`). The caller must then:
 *   - move the char to trajectory.path[distance] (Pushing order upstream),
 *   - close an open door at the old cell,
 *   - run occupyCell (pit fall when !flying, cell press, etc.).
 * Boss power is halved `(power+1)/2`; rooted/immovable do not move; LARGE
 * cannot enter a non-open cell; an occupied destination reduces distance by 1;
 * landing on path[0] is no movement.
 */
export function throwCharPlan(trajectory: ThrowCharTrajectory, options: ThrowCharOptions): ThrowCharPlan {
  const trajectoryDist = requireNonNegativeInteger(trajectory.dist, 'trajectory.dist')
  let power = requireNonNegativeInteger(options.power, 'power')
  if (options.boss) power = Math.trunc((power + 1) / 2)
  let distance = Math.min(trajectoryDist, power)
  let collided = distance === trajectoryDist
  if (distance <= 0 || options.rooted || options.immovable) {
    return { moved: false, distance: 0, collided: false }
  }
  if (options.large) {
    if (!trajectory.openSpaceAt) throw new RangeError('openSpaceAt is required for LARGE targets')
    for (let index = 1; index <= distance; index++) {
      if (!trajectory.openSpaceAt(index)) {
        distance = index - 1
        collided = true
        break
      }
    }
  }
  if (trajectory.occupiedAt(distance)) {
    distance--
    collided = true
  }
  if (distance <= 0) return { moved: false, distance: 0, collided }
  return { moved: true, distance, collided }
}

// ---------------------------------------------------------------------------
// Target selection, leap validation and post-attack state (Combo.java L340-545)
// ---------------------------------------------------------------------------

export interface ComboTargetContext {
  readonly targetPresent: boolean
  readonly targetIsSelf: boolean
  readonly inFov: boolean
  /** `target.isCharmedBy(enemy)` (Combo.java L491). */
  readonly charmedByEnemy: boolean
  /** Hero.canAttack(enemy) (Hero.java L754-780). */
  readonly canAttack: boolean
  /** Dungeon.level.distance: Chebyshev. */
  readonly distance: number
  /** Ballistica(PROJECTILE).collisionPos === enemy.pos. */
  readonly projectileReachesTarget: boolean
  /** passable[leapPos] for `Ballistica.path.get(c.dist-1)`. */
  readonly leapCellPassable: boolean
  /** avoid[leapPos]. */
  readonly leapCellAvoid: boolean
  readonly heroFlying: boolean
  readonly rooted: boolean
}

export type ComboTargetInvalidReason =
  | 'no-target'
  | 'self'
  | 'not-in-fov'
  | 'charmed'
  | 'out-of-range'
  | 'blocked'
  | 'impassable'
  | 'rooted'

export type ComboTargetVerdict =
  | { readonly kind: 'attack' }
  | { readonly kind: 'leap'; readonly range: number }
  | { readonly kind: 'invalid'; readonly reason: ComboTargetInvalidReason }

/**
 * Combo.listener.onSelect validation (Combo.java L485-539), shared by all
 * non-PARRY moves:
 *   1. no target / self / not in FOV / charmed -> bad target
 *   2. canAttack -> normal attack
 *   3. ENHANCED_COMBO >= 3 and distance <= 1 + count/3 (int division)
 *   4. projectile must collide exactly on the enemy
 *   5. leap cell passable, or (flying and avoid)
 *   6. not rooted
 *   7. leap to path[c.dist-1], then attack
 */
export function comboTargetVerdict(
  state: ComboState,
  context: ComboTargetContext,
  talents: Partial<ComboTalents> = {},
): ComboTargetVerdict {
  if (!context.targetPresent) return { kind: 'invalid', reason: 'no-target' }
  if (context.targetIsSelf) return { kind: 'invalid', reason: 'self' }
  if (!context.inFov) return { kind: 'invalid', reason: 'not-in-fov' }
  if (context.charmedByEnemy) return { kind: 'invalid', reason: 'charmed' }
  if (context.canAttack) return { kind: 'attack' }
  if (readComboTalents(talents).enhancedCombo < 3) {
    return { kind: 'invalid', reason: 'out-of-range' }
  }
  const range = 1 + Math.trunc(state.count / 3)
  const distance = requireNonNegativeInteger(context.distance, 'distance')
  if (distance > range) return { kind: 'invalid', reason: 'out-of-range' }
  if (!context.projectileReachesTarget) return { kind: 'invalid', reason: 'blocked' }
  if (!context.leapCellPassable && !(context.heroFlying && context.leapCellAvoid)) {
    return { kind: 'invalid', reason: 'impassable' }
  }
  if (context.rooted) return { kind: 'invalid', reason: 'rooted' }
  return { kind: 'leap', range }
}

export interface ComboAttackOutcome {
  /** `enemy.isAlive()` AFTER the attack resolved. */
  readonly enemyAlive: boolean
  /**
   * `enemy.alignment == target.alignment` captured BEFORE the attack. Gates
   * CLOBBER's `if (!wasAlly) hit(enemy)`; PARRY ignores it.
   */
  readonly wasAlly: boolean
  /** `enemy.alignment` AFTER the attack resolved. */
  readonly enemyAlignment: CombatAlignment
  readonly heroAlignment: CombatAlignment
  /** `Hero.canAttack(enemy)` AFTER the attack (FURY continuation only). */
  readonly canAttack: boolean
  /** `hero.paralysed != 0` AFTER the attack (FURY continuation only). */
  readonly paralysed: boolean
  /**
   * Return value of `hero.attack(enemy, dmgMulti, dmgBonus, INFINITE_ACCURACY)`.
   * Combo.doAttack wraps its entire on-hit switch in `if (hero.attack(...))`, so
   * this gate is real even though combo moves always use INFINITE_ACCURACY:
   * Char.attack returns false for an invulnerable target (and loses to
   * INFINITE_EVASION). The post-attack switch and Lethal Defense still run.
   * Upstream stores exactly this value in `boolean hit = attack(...)`.
   */
  readonly hit: boolean
  /**
   * `enemy.buff(Corruption.class) != null && enemy.HP == enemy.HT` after the
   * attack: Combo.hit's kill-window override (Combo.java L98).
   */
  readonly corruptedAtFullHp?: boolean
}

export interface ComboRuntimeState {
  /** Static FuryTracker `furyHitsLeft` for recursive hits (Combo.java L341). */
  readonly furyHitsLeft?: number
}

export interface ComboAfterAttackOptions extends ComboRuntimeState {
  /**
   * Hero talent points. Only CLEAVE matters here: the kill window applied by the
   * CLOBBER/PARRY Combo.hit call is `15 + 15*CLEAVE` (Combo.java L99).
   */
  readonly talents?: Partial<ComboTalents>
}

export interface ComboPostAttackResult {
  /** null = Combo detaches (or already detached during a FURY chain). */
  readonly state: ComboState | null
  readonly move: ComboMoveId
  readonly detach: boolean
  readonly spend: 'attack-delay' | 'none'
  /** hero.next() / spendAndNext; PARRY retaliation never ends the turn. */
  readonly finishTurn: boolean
  readonly repeatAttack: boolean
  readonly furyHitsLeft: number
  readonly clearAction: boolean
  /** CLOBBER only: `if (getHighestMove() == null) clearAction` (post-hit count). */
  readonly clearActionIfNoHighest: boolean
  /**
   * The Combo.hit(enemy) call that Combo.doAttack performs for CLOBBER/PARRY,
   * already folded into `state`. null when the move does not call it (SLAM,
   * CRUSH, FURY) or when `outcome.hit` is false. The caller must run its side
   * effects: setAction on announceCombo, GLog.p(comboLogMessage), and
   * Badges.validateMasteryCombo on validateMasteryCombo.
   */
  readonly comboHit: ComboHitResult | null
}

/**
 * The post-attack switch in Combo.doAttack (L430-472), INCLUDING the on-hit
 * Combo.hit call that precedes it:
 *   CLOBBER: if the attack landed and !wasAlly, hit(enemy) (count++, window
 *            refresh/kill window); then clobberUsed=true; maybe clearAction;
 *            spendAndNext(attackDelay)
 *   PARRY:   if the attack landed, hit(enemy) unconditionally (count++, window
 *            refresh/kill window); nothing else (free riposte)
 *   FURY:    no hit; first hit copies count to furyHitsLeft, count=0, detach,
 *            spend(attackDelay); then one hit per furyHitsLeft. Repeats only
 *            while hits remain && enemy alive && canAttack && !paralysed &&
 *            (wasAlly || enemy alignment != hero alignment). At the end:
 *            hero.next().
 *   default (SLAM/CRUSH): no hit; detach; clearAction; spendAndNext(attackDelay)
 * The hit calls are gated by `outcome.hit` (the Char.attack return value), not
 * applied unconditionally. The post-attack switch itself never depends on it.
 * The caller performs the repeated FURY attack (same 0.6f parameters) and
 * feeds back state=null with the returned furyHitsLeft.
 */
export function comboAfterAttack(
  state: ComboState | null,
  move: ComboMoveId,
  outcome: ComboAttackOutcome,
  options: ComboAfterAttackOptions = {},
): ComboPostAttackResult {
  if (move !== 'fury' && state === null) throw new RangeError(`${move} requires a live Combo state`)
  if (typeof outcome.hit !== 'boolean') {
    throw new TypeError('outcome.hit must be the Char.attack return value')
  }
  const appliesHit =
    outcome.hit && (move === 'parry' || (move === 'clobber' && !outcome.wasAlly))
  const comboHit = appliesHit
    ? comboOnHit(
        state!,
        { enemyAlive: outcome.enemyAlive, corruptedAtFullHp: outcome.corruptedAtFullHp },
        options.talents ?? {},
      )
    : null
  const current = comboHit === null ? state : comboHit.state
  switch (move) {
    case 'clobber': {
      const next = copyCombo(current!, { clobberUsed: true })
      return {
        state: next,
        move,
        detach: false,
        spend: 'attack-delay',
        finishTurn: true,
        repeatAttack: false,
        furyHitsLeft: 0,
        clearAction: false,
        clearActionIfNoHighest: highestComboMove(next) === null,
        comboHit,
      }
    }
    case 'parry':
      return {
        state: current,
        move,
        detach: false,
        spend: 'none',
        finishTurn: false,
        repeatAttack: false,
        furyHitsLeft: 0,
        clearAction: false,
        clearActionIfNoHighest: false,
        comboHit,
      }
    case 'fury': {
      let nextState = state
      let hitsLeft: number
      let spend: 'attack-delay' | 'none' = 'none'
      if (state !== null && state.count > 0) {
        hitsLeft = state.count
        nextState = null
        spend = 'attack-delay'
      } else {
        hitsLeft = requireNonNegativeInteger(options.furyHitsLeft ?? 0, 'furyHitsLeft')
      }
      const remaining = hitsLeft - 1
      const repeatAttack =
        remaining > 0 &&
        outcome.enemyAlive &&
        outcome.canAttack &&
        !outcome.paralysed &&
        (outcome.wasAlly || outcome.enemyAlignment !== outcome.heroAlignment)
      const finishTurn = !repeatAttack
      return {
        state: repeatAttack ? nextState : nextState === null ? null : nextState,
        move,
        detach: state !== null && state.count > 0,
        spend,
        finishTurn,
        repeatAttack,
        furyHitsLeft: finishTurn ? 0 : remaining,
        clearAction: finishTurn,
        clearActionIfNoHighest: false,
        comboHit,
      }
    }
    case 'slam':
    case 'crush':
      return {
        state: null,
        move,
        detach: true,
        spend: 'attack-delay',
        finishTurn: true,
        repeatAttack: false,
        furyHitsLeft: 0,
        clearAction: true,
        clearActionIfNoHighest: false,
        comboHit,
      }
  }
}

// ---------------------------------------------------------------------------
// LETHAL_DEFENSE (Combo.java L416-418, L474-478; BrokenSeal.java L358-361)
// ---------------------------------------------------------------------------

/** `Math.round(COOLDOWN_START * points/3f)` = 50 / 100 / 150. */
export function lethalDefenseReduction(talents: Partial<ComboTalents> = {}): number {
  const points = readComboTalents(talents).lethalDefense
  if (points <= 0) return 0
  return javaRoundFloat(f32(WARRIOR_SHIELD_COOLDOWN_START * f32(points / 3)))
}

/** Primary-target trigger after any combo move (Combo.java L474-477). */
export function lethalDefensePrimaryTrigger(outcome: ComboAttackOutcome): boolean {
  return (
    !outcome.enemyAlive ||
    (!outcome.wasAlly && outcome.enemyAlignment === outcome.heroAlignment)
  )
}

/** CRUSH AOE trigger: only actual kills, not alignment changes (L416). */
export function lethalDefenseAoeTrigger(enemyAlive: boolean): boolean {
  return !enemyAlive
}

/**
 * WarriorShield.reduceCooldown. `currentCooldown === null` means the hero has no
 * WarriorShield buff; upstream Buff.affect creates one at cooldown 0 first, so a
 * kill can create a negative cooldown (down to -150) even without a seal.
 * The caller must apply this only when a trigger above is true.
 */
export function applyLethalDefense(
  currentCooldown: number | null,
  talents: Partial<ComboTalents> = {},
): number | null {
  const reduction = lethalDefenseReduction(talents)
  if (reduction <= 0) return currentCooldown
  const current = currentCooldown === null ? 0 : requireSafeInteger(currentCooldown, 'currentCooldown')
  return Math.max(WARRIOR_SHIELD_MIN_COOLDOWN, current - reduction)
}

// ---------------------------------------------------------------------------
// Save/restore (Combo.java L145-171)
// ---------------------------------------------------------------------------

export interface ComboSaveData {
  readonly version: typeof COMBO_SAVE_VERSION
  readonly count: number
  readonly comboTime: number
  readonly initialComboTime: number
  readonly clobberUsed: boolean
  readonly parryUsed: boolean
}

/** Persists exactly Combo.storeInBundle's five fields (plus a version). */
export function comboToSave(state: ComboState): ComboSaveData {
  return {
    version: COMBO_SAVE_VERSION,
    count: state.count,
    comboTime: state.comboTime,
    initialComboTime: state.initialComboTime,
    clobberUsed: state.clobberUsed,
    parryUsed: state.parryUsed,
  }
}

/** Restores Combo.restoreFromBundle's five fields. */
export function comboFromSave(data: unknown): ComboState {
  if (typeof data !== 'object' || data === null) throw new TypeError('combo save must be an object')
  const record = data as Record<string, unknown>
  if (record.version !== COMBO_SAVE_VERSION) {
    throw new RangeError(`unsupported combo save version: ${String(record.version)}`)
  }
  if (typeof record.clobberUsed !== 'boolean' || typeof record.parryUsed !== 'boolean') {
    throw new TypeError('combo save clobberUsed/parryUsed must be booleans')
  }
  const initial = requireNonNegativeNumber(record.initialComboTime as number, 'initialComboTime')
  if (initial <= 0) throw new RangeError('initialComboTime must be positive')
  return makeComboState(
    requireNonNegativeInteger(record.count as number, 'count'),
    requireNonNegativeNumber(record.comboTime as number, 'comboTime'),
    initial,
    record.clobberUsed,
    record.parryUsed,
  )
}
