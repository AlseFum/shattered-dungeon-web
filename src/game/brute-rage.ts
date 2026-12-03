/**
 * `actors/mobs/Brute.BruteRage` and `ArmoredBrute.ArmoredRage`.
 *
 * Upstream both are `ShieldBuff`s attached at the moment a Brute first reaches
 * 0 HP. The shield keeps the mob in the world (`isAlive` is overridden to look
 * at the shield) and drains on the buff's own turns. Regular Brutes lose 4
 * shield and spend one tick per turn; Armored Brutes lose 1 shield and spend
 * three ticks per turn, so both the shield size and the 60-turn lifetime come
 * out of the same `act`. Healing the mob above 0 HP detaches the buff and
 * clears its shield.
 *
 * This module is display-free; the engine owns scheduling and event emission.
 */

import type { MobState, Mutable } from './contracts'

export const BRUTE_TYPE_IDS: readonly string[] = Object.freeze(['mob:brute', 'mob:armored-brute'])

export function isBruteType(typeId: string): boolean {
  return BRUTE_TYPE_IDS.includes(typeId)
}

export function isArmoredBruteType(typeId: string): boolean {
  return typeId === 'mob:armored-brute'
}

/** `Brute.triggerEnrage` / `ArmoredBrute.triggerEnrage`: `setShield(HT/2 + n)`. */
export function bruteRageInitialShield(ht: number, armored: boolean): number {
  return Math.trunc(ht / 2) + (armored ? 1 : 4)
}

/**
 * `Brute.damage`: first arrival at 0 HP triggers the once-only rage. Returns
 * false when the mob is not a Brute, already raged, or still above 0 HP.
 */
export function beginBruteRage(mob: Mutable<MobState>): boolean {
  if (!isBruteType(mob.typeId) || mob.hasRaged || mob.hp > 0) return false
  mob.hasRaged = true
  mob.shielding = bruteRageInitialShield(mob.ht, isArmoredBruteType(mob.typeId))
  return true
}

/** `Brute.damageRoll`: enraged Brutes roll `NormalIntRange(15, 40)`. */
export function bruteRageDamageRange(raged: boolean): { readonly min: number; readonly max: number } {
  return raged ? { min: 15, max: 40 } : { min: 5, max: 25 }
}

export interface BruteRageTickInput {
  readonly hp: number
  readonly shielding: number
  readonly armored: boolean
}

export interface BruteRageTickResult {
  readonly shielding: number
  /** HP recovered: `BruteRage.detach` clears the shield. */
  readonly detached: boolean
  readonly died: boolean
}

/** `BruteRage.act`: absorb 4, ArmoredRage.act: absorb 1. */
export function bruteRageTick(input: BruteRageTickInput): BruteRageTickResult {
  if (input.hp > 0) {
    return { shielding: 0, detached: true, died: false }
  }
  const shielding = input.shielding - (input.armored ? 1 : 4)
  return { shielding: Math.max(0, shielding), detached: false, died: shielding <= 0 }
}

/** `BruteRage.act` spends `TICK`; `ArmoredRage.act` spends `3*TICK`. */
export function bruteRageSpend(armored: boolean): number {
  return armored ? 3 : 1
}