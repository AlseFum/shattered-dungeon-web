/*
 * `items/artifacts/CloakOfShadows.java` (including `cloakRecharge` and
 * `cloakStealth`) plus the shared `Artifact` charge rules at pinned commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 *
 * This module is a pure rules/codec layer. It does not create actors, spend
 * turns, read a wall clock, or mutate engine state. The engine stores the
 * active stealth's `turnsToCost` on the cloak item itself (upstream stores the
 * `cloakStealth` bundle inside `CloakOfShadows`), so save/load restores the
 * exact drain cadence without a separate buff actor.
 */

/** `CloakOfShadows.levelCap = 10`. */
export const CLOAK_OF_SHADOWS_LEVEL_CAP = 10
/** `Math.min(level()+3, 10)` in `CloakOfShadows` / `upgrade()`. */
export const CLOAK_OF_SHADOWS_MAX_CHARGE = 10
/** `cloakStealth.turnsToCost = 4` after every charge use. */
export const CLOAK_STEALTH_TURNS_PER_CHARGE = 4
/** `exp >= (level()+1) * 50` level-up threshold. */
export const CLOAK_LEVEL_UP_EXP_FACTOR = 50
/**
 * Item component key for the persisted `cloakStealth` state. Upstream's
 * `CloakOfShadows.storeInBundle` puts the nested buff bundle on the item;
 * an absent key means the stealth buff is not attached.
 */
export const CLOAK_STEALTH_TURNS_KEY = 'stealthTurnsToCost' as const

export type CloakStealthReason = 'toggle' | 'attack' | 'dispel' | 'unequip' | 'drop' | 'no-charge'

function requireUInt(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer`)
  }
  return value
}

function requireInt(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer`)
  }
  return value
}

/**
 * `chargeCap = Math.min(level()+3, 10)`.
 * `CloakOfShadows.upgrade()` raises the stored cap by one per level, which is
 * exactly this formula for every reachable level.
 */
export function cloakChargeCap(level: number): number {
  // Upstream artifact levels are never negative; developer-only items may be,
  // and a negative level must not throw during a later tick.
  return Math.min(Math.max(0, requireInt(level, 'cloak level')) + 3, CLOAK_OF_SHADOWS_MAX_CHARGE)
}

/**
 * `CloakOfShadows` initializer: `charge = Math.min(level()+3, 10)` and
 * `chargeCap = Math.min(level()+3, 10)`. A newly generated artifact is level 0,
 * i.e. 3/3. The class kit and every generator path use level 0.
 */
export function cloakInitialCharge(level: number): number {
  return cloakChargeCap(level)
}

/**
 * `Artifact.restoreFromBundle` clamps the stored charge to the current
 * `chargeCap`. The cloak's cap is level-dependent, so legacy/developer saves
 * that stored more than `min(level()+3, 10)` (or a fractional charge) are
 * normalized when the item is next read.
 */
export function cloakNormalizeCharge(level: number, charge: unknown): number {
  if (typeof charge !== 'number' || !Number.isFinite(charge)) return 0
  return Math.min(cloakChargeCap(level), Math.max(0, Math.floor(charge)))
}

/**
 * `cloakStealth.act()` experience gain for one spent charge:
 * `lvlDiffFromTarget = hero.lvl - (1 + level()*2)`, with one extra level
 * subtracted per cloak level past 6, then
 * `10 * 1.1^diff` (or `10 * 0.75^-diff` when the hero is below the target).
 * Java uses `1.1f`/`0.75f`; `Math.fround` preserves those float constants.
 */
export function cloakExpGain(heroLevel: number, cloakLevel: number): number {
  requireUInt(heroLevel, 'hero level')
  const level = Math.max(0, requireInt(cloakLevel, 'cloak level'))
  let levelDiffFromTarget = heroLevel - (1 + level * 2)
  if (level >= 7) levelDiffFromTarget -= level - 6
  const base = Math.fround(levelDiffFromTarget >= 0 ? 1.1 : 0.75)
  return Math.round(10 * Math.pow(base, Math.abs(levelDiffFromTarget)))
}

export interface CloakStealthTickInput {
  readonly charge: number
  readonly exp: number
  /** Current artifact level (before this tick's possible level-up). */
  readonly level: number
  readonly turnsToCost: number
  readonly heroLevel: number
}

export interface CloakStealthTickResult {
  readonly charge: number
  readonly exp: number
  readonly level: number
  readonly turnsToCost: number
  /** `charge--` ran this tick. */
  readonly spentCharge: boolean
  /** `charge` went below zero: upstream detaches and interrupts. */
  readonly ended: boolean
  readonly expGained: number
  readonly leveledUp: boolean
}

/**
 * One `cloakStealth.act()` tick.
 *
 * Upstream order: decrement `turnsToCost`; if it reaches zero, spend a charge.
 * A charge below zero means the cloak is empty: clamp to 0, detach and
 * interrupt without experience. Otherwise award exp, level up at most once,
 * and reset `turnsToCost = 4`.
 */
export function cloakStealthTick(input: CloakStealthTickInput): CloakStealthTickResult {
  const charge = requireUInt(input.charge, 'cloak charge')
  const exp = requireUInt(input.exp, 'cloak exp')
  const level = Math.max(0, requireInt(input.level, 'cloak level'))
  const heroLevel = requireUInt(input.heroLevel, 'hero level')
  if (typeof input.turnsToCost !== 'number' || !Number.isInteger(input.turnsToCost)) {
    throw new RangeError('cloak turnsToCost must be an integer')
  }
  const turnsToCost = input.turnsToCost - 1
  if (turnsToCost > 0) {
    return { charge, exp, level, turnsToCost, spentCharge: false, ended: false, expGained: 0, leveledUp: false }
  }
  const remaining = charge - 1
  if (remaining < 0) {
    return { charge: 0, exp, level, turnsToCost: 0, spentCharge: true, ended: true, expGained: 0, leveledUp: false }
  }
  const expGained = cloakExpGain(heroLevel, level)
  let nextExp = exp + expGained
  let nextLevel = level
  let leveledUp = false
  if (nextExp >= (level + 1) * CLOAK_LEVEL_UP_EXP_FACTOR && level < CLOAK_OF_SHADOWS_LEVEL_CAP) {
    nextLevel = level + 1
    // `upgrade()` increments level first, then `exp -= level()*50` uses the new level.
    nextExp -= nextLevel * CLOAK_LEVEL_UP_EXP_FACTOR
    leveledUp = true
  }
  return {
    charge: remaining,
    exp: nextExp,
    level: nextLevel,
    turnsToCost: CLOAK_STEALTH_TURNS_PER_CHARGE,
    spentCharge: true,
    ended: false,
    expGained,
    leveledUp,
  }
}

/**
 * `cloakStealth.dispel()`: if the four-turn cost timer has not started yet
 * (`turnsToCost <= 0`) the pending charge is taken before detaching.
 * Attack and the explicit `Invisibility.dispel()` paths use this. Manual
 * cancel, unequip and dropping use plain `detach()` and do not take a charge.
 */
export function cloakDispelCharge(charge: number, turnsToCost: number): number {
  requireUInt(charge, 'cloak charge')
  if (typeof turnsToCost !== 'number' || !Number.isInteger(turnsToCost)) {
    throw new RangeError('cloak turnsToCost must be an integer')
  }
  return turnsToCost <= 0 && charge > 0 ? charge - 1 : charge
}

/** `cloakStealth.activeBuff == null` while a persisted `turnsToCost` exists. */
export function cloakStealthActive(turnsToCost: unknown): boolean {
  return turnsToCost !== undefined
}

export interface CloakRechargeInput {
  readonly charge: number
  readonly partialCharge: number
  readonly level: number
  readonly cursed: boolean
  readonly magicImmune: boolean
  /** `Regeneration.regenOn()`: locked floors without regeneration disable it. */
  readonly regenerationOn: boolean
  readonly equipped: boolean
  readonly lightCloakPoints: number
  /** `RingOfEnergy.artifactChargeMultiplier(target)` including its Light Cloak term. */
  readonly chargeMultiplier: number
}

export interface CloakRechargeResult {
  readonly charge: number
  readonly partialCharge: number
}

/**
 * `cloakRecharge.act()` for one turn.
 *
 * ```
 * missing = chargeCap - charge;
 * if (level > 7) missing += 5*(level - 7)/3f;
 * turnsToCharge = (45 - missing) / RingOfEnergy.artifactChargeMultiplier(target);
 * chargeToGain = 1/turnsToCharge;
 * if (!isEquipped) chargeToGain *= 0.75f*pointsInTalent(LIGHT_CLOAK)/3f;
 * partialCharge += chargeToGain;
 * ```
 * `Math.fround` mirrors the Java float evaluation order.
 */
export function cloakRechargeTick(input: CloakRechargeInput): CloakRechargeResult {
  let charge = requireUInt(input.charge, 'cloak charge')
  const level = Math.max(0, requireInt(input.level, 'cloak level'))
  const lightCloakPoints = requireUInt(input.lightCloakPoints, 'Light Cloak points')
  if (typeof input.partialCharge !== 'number' || !Number.isFinite(input.partialCharge) || input.partialCharge < 0 || input.partialCharge >= 1) {
    throw new RangeError('cloak partialCharge must be in [0, 1)')
  }
  let partialCharge = Math.fround(input.partialCharge)
  const cap = cloakChargeCap(level)
  if (charge < cap && !input.cursed && !input.magicImmune) {
    if (input.regenerationOn) {
      let missing = Math.fround(cap - charge)
      if (level > 7) missing = Math.fround(missing + Math.fround(5 * (level - 7) / 3))
      let turnsToCharge = Math.fround(45 - missing)
      turnsToCharge = Math.fround(turnsToCharge / Math.fround(input.chargeMultiplier))
      let chargeToGain = Math.fround(1 / turnsToCharge)
      if (!input.equipped) chargeToGain = Math.fround(chargeToGain * Math.fround(Math.fround(0.75 * lightCloakPoints) / 3))
      partialCharge = Math.fround(partialCharge + chargeToGain)
    }
    while (partialCharge >= 1) {
      charge++
      partialCharge = Math.fround(partialCharge - 1)
      if (charge === cap) partialCharge = 0
    }
  } else {
    partialCharge = 0
  }
  return { charge, partialCharge }
}

/**
 * `RingOfEnergy.artifactChargeMultiplier`: the Energy ring factor, then the
 * non-Rogue Light Cloak bonus (`1 + 0.2*points/3`). Rogues get the talent's
 * benefit through the unequipped-recharge discount instead.
 */
export function cloakChargeMultiplier(ringMultiplier: number, heroClass: string, lightCloakPoints: number): number {
  if (typeof ringMultiplier !== 'number' || !Number.isFinite(ringMultiplier) || ringMultiplier <= 0) {
    throw new RangeError('charge multiplier must be positive and finite')
  }
  const points = requireUInt(lightCloakPoints, 'Light Cloak points')
  let multiplier = Math.fround(ringMultiplier)
  if (heroClass !== 'rogue' && points > 0) {
    multiplier = Math.fround(multiplier * Math.fround(1 + Math.fround(Math.fround(0.2 * points) / 3)))
  }
  return multiplier
}
