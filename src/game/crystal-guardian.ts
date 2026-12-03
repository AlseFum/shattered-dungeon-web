/**
 * Pure CrystalGuardian rules from pinned actors/mobs/CrystalGuardian.java.
 * Core rules are consumed by the engine combat/recovery slice and mob registry.
 * Natural MiningLevel placement and remaining parent dependencies are unavailable.
 *
 * Parent Mob/Char behavior stays with the adapter: source-class inheritance,
 * damage modifiers/shields, defenseProc side effects, AI, pathfinding, item
 * throwing, bestiary, scoring and presentation must not be inferred here.
 */
export interface CrystalGuardianState {
  readonly hp: number
  readonly ht: number
  /** Separate from Mob's SLEEPING/HUNTING/etc.; recovery never replaces AI state. */
  readonly recovering: boolean
}

/** Explicit upstream instanceof classifications, including subclasses. No ID/type-name guessing. */
export interface CrystalGuardianBuffFlags {
  readonly isDoom: boolean
  readonly isCripple: boolean
  readonly isPinCushion: boolean
}

export interface CrystalGuardianEffectFlags {
  /** Char.class.isAssignableFrom(effect), NOT the owner/caster of a non-Char effect. */
  readonly isCharacter: boolean
  readonly isHero: boolean
  readonly isCrystalSpire: boolean
}

export const CRYSTAL_GUARDIAN_INITIAL_STATE: CrystalGuardianState = Object.freeze({
  hp: 100,
  ht: 100,
  recovering: false,
})

/** isAlive strips all but Doom/Cripple only when HP <= 0, even if already recovering. */
export function crystalGuardianKeepsBuffOnCollapse(buff: CrystalGuardianBuffFlags): boolean {
  return buff.isDoom || buff.isCripple
}

/**
 * Apply at every upstream isAlive call, including after base Char.damage.
 * Clamp precedes parent isAlive, so deathMarked is irrelevant: the result is alive.
 * Detach returned buffs before applying first-entry bestiary/crumple effects.
 */
export function crystalGuardianIsAlive<T extends CrystalGuardianBuffFlags>(
  state: CrystalGuardianState,
  buffs: readonly T[],
): {
  readonly state: CrystalGuardianState
  readonly alive: true
  readonly enteredRecovery: boolean
  readonly strippedBuffs: readonly T[]
} {
  if (state.hp > 0) {
    return { state, alive: true, enteredRecovery: false, strippedBuffs: [] }
  }
  return {
    state: { ...state, hp: 1, recovering: true },
    alive: true,
    enteredRecovery: !state.recovering,
    strippedBuffs: buffs.filter(buff => !crystalGuardianKeepsBuffOnCollapse(buff)),
  }
}

/**
 * Overrides Mob.act entirely while recovering (even if paralysed).
 * Adapter order: detach PinCushion, processSwarmIntel(false), throwItems(),
 * apply healing, show healing status "5" if visible, end crumple if finished,
 * spend exactly TICK. Do not run base AI on the tick that reaches HT.
 * Other newly attached buffs are not purged by act; collapse handles that.
 */
export function crystalGuardianRecoveryTick<T extends CrystalGuardianBuffFlags>(
  state: CrystalGuardianState,
  buffs: readonly T[],
): {
  readonly state: CrystalGuardianState
  readonly handled: boolean
  readonly spentTime: 0 | 1
  readonly endedRecovery: boolean
  readonly strippedBuffs: readonly T[]
} {
  if (!state.recovering) {
    return { state, handled: false, spentTime: 0, endedRecovery: false, strippedBuffs: [] }
  }
  const hp = Math.min(state.ht, state.hp + 5)
  const endedRecovery = hp === state.ht
  return {
    state: { ...state, hp, recovering: !endedRecovery },
    handled: true,
    spentTime: 1,
    endedRecovery,
    strippedBuffs: buffs.filter(buff => buff.isPinCushion),
  }
}

/** Supply the already resolved parent defenseSkill, including base surprise/paralysis rules. */
export function crystalGuardianDefenseSkill(state: CrystalGuardianState, parentDefenseSkill: number): number {
  return state.recovering ? 0 : parentDefenseSkill
}

/** parentSurprisedBy must use the same attacking argument as the upstream caller. */
export function crystalGuardianSurprisedBy(state: CrystalGuardianState, parentSurprisedBy: boolean): boolean {
  return !state.recovering && parentSurprisedBy
}

/**
 * Pre-DR defenseProc stage, NOT Char.damage. Apply this HP change immediately,
 * even if a later Char.damage source gate rejects it. Normal Char.attack checks
 * isInvulnerable BEFORE hit/DR/defenseProc; the adapter must run that gate first.
 * Pass the returned
 * damage to Mob.defenseProc/Char.defenseProc, which upstream still calls.
 * With unchanged -1, Char.attack skips DR and attackProc; Char.damage rejects
 * negative damage. Do not route the direct HP loss through shields/modifiers.
 */
export function crystalGuardianDefenseProc(state: CrystalGuardianState, rawDamage: number): {
  readonly state: CrystalGuardianState
  readonly damageForBaseDefenseProc: number
} {
  return state.recovering
    ? { state: { ...state, hp: Math.max(1, state.hp - rawDamage) }, damageForBaseDefenseProc: -1 }
    : { state, damageForBaseDefenseProc: rawDamage }
}

/**
 * Char.damage's source gate; does not itself apply damage or perform isAlive.
 * Non-Char effects retain base invulnerability, even if cast by another mob.
 * Hero/CrystalSpire exemptions never override base invulnerability.
 */
export function crystalGuardianIsInvulnerable(
  state: CrystalGuardianState,
  effect: CrystalGuardianEffectFlags,
  parentInvulnerable: boolean,
): boolean {
  return parentInvulnerable || (state.recovering && effect.isCharacter && !effect.isHero && !effect.isCrystalSpire)
}

/** parentSpeed means super.speed() with buffs/parent modifiers already applied. */
export function crystalGuardianSpeed(parentSpeed: number, openSpace: boolean): number {
  return openSpace ? parentSpeed : Math.max(0.25, Math.fround(parentSpeed / 4))
}

/**
 * Called after a successful base move. A MINE_CRYSTAL destination becomes EMPTY
 * and costs this additional time, on top of normal 1/speed movement time.
 * parentSpeed is super.speed() at the destination, without enclosed-space /4.
 */
export function crystalGuardianCrystalBreakTime(parentSpeed: number, destinationIsMineCrystal: boolean): number {
  return destinationIsMineCrystal ? Math.fround(1 / parentSpeed) : 0
}

/**
 * Gate Sleeping.awaken AFTER base detection/debuff selection, not before RNG.
 * Reachability comes from PathFinder over level.passable, with no crystal
 * expansion. A blocked wake leaves state unchanged; Sleeping.act spends TICK.
 * With no enemy in FOV, base awaken may wander without a reachability check.
 */
export function crystalGuardianCanAwaken(enemyInFov: boolean, enemyReachable: boolean): boolean {
  return !enemyInFov || enemyReachable
}

/** Sleeping ignores beckon; recovery alone does not suppress a base beckon. */
export function crystalGuardianCanBeckon(sleeping: boolean): boolean {
  return !sleeping
}

/**
 * modifyPassable expands crystals only for a hunting guardian with a target
 * and an ordinary-passable path longer than twice level.distance. Caller owns
 * PathFinder (including its unreachable sentinel) and map mutation/copying.
 */
export function crystalGuardianCanPathThroughCrystals(
  hunting: boolean,
  hasTarget: boolean,
  pathDistance: number,
  directDistance: number,
): boolean {
  return hunting && hasTarget && pathDistance > 2 * directDistance
}
