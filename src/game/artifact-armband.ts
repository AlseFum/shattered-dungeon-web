/**
 * `items/artifacts/MasterThievesArmband.java` charge rules at the pinned commit.
 *
 * Two entry points matter for the port:
 *   - `Thievery.gainCharge(levelPortion)` from `Hero.earnExp`
 *     (gain = (3 + 0.15*level) * levelPortion * artifact multiplier; the rollover
 *     uses a STRICT `partialCharge > 1`).
 *   - `MasterThievesArmband.charge(hero, amount)` from ArtifactRecharge
 *     (partialCharge += 0.1*amount, clamp at cap).
 * The cap is `5 + level()/2` (Java int division) and `upgrade()` refreshes it.
 */

export function armbandChargeCap(level: number): number {
  return 5 + Math.trunc(level / 2)
}

export interface ArmbandGainChargeInput {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  readonly levelPortion: number
  readonly chargeMultiplier: number
  readonly cursed: boolean
  readonly magicImmune: boolean
}

export interface ArmbandGainChargeResult {
  readonly charge: number
  readonly partialCharge: number
  readonly full: boolean
}

export function armbandGainCharge(input: ArmbandGainChargeInput): ArmbandGainChargeResult {
  if (input.cursed || input.magicImmune) {
    return { charge: input.charge, partialCharge: input.partialCharge, full: false }
  }
  const cap = armbandChargeCap(input.level)
  if (input.charge >= cap) return { charge: input.charge, partialCharge: 0, full: false }
  let charge = input.charge
  let partial = Math.fround(input.partialCharge)
  // Java float: (3 + 0.15*level) * levelPortion, then the ring multiplier.
  const gain = Math.fround(Math.fround(3 + 0.15 * input.level) * input.levelPortion) * input.chargeMultiplier
  partial = Math.fround(partial + gain)
  let full = false
  while (partial > 1) {
    partial = Math.fround(partial - 1)
    charge++
    if (charge >= cap) {
      full = true
      partial = 0
      charge = cap
      break
    }
  }
  return { charge, partialCharge: partial, full }
}

export interface ArmbandArtifactRechargeInput {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  readonly amount: number
  readonly cursed: boolean
  readonly magicImmune: boolean
}

/** `MasterThievesArmband.charge(Hero, amount)`: 0.1 partial per unit. */
export function armbandArtifactRecharge(input: ArmbandArtifactRechargeInput): { readonly charge: number; readonly partialCharge: number; readonly full: boolean } {
  if (input.cursed || input.magicImmune) return { charge: input.charge, partialCharge: input.partialCharge, full: false }
  const cap = armbandChargeCap(input.level)
  if (input.charge >= cap) return { charge: input.charge, partialCharge: input.partialCharge, full: false }
  let charge = input.charge
  let partial = input.partialCharge + 0.1 * input.amount
  let full = false
  while (partial >= 1) {
    partial -= 1
    charge++
  }
  if (charge >= cap) { charge = cap; partial = 0; full = true }
  return { charge, partialCharge: partial, full }
}
