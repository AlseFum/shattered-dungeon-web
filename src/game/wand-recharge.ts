/**
 * `Wand.WandCharger` recharge cadence and `RingOfEnergy` multipliers
 * (Wand.java L803-L857, RingOfEnergy.java L82-L97).
 *
 * Upstream keeps the charger's fractional progress per wand. The turns to the
 * next charge grow with the number of missing charges, the Ring of Energy
 * multiplies the base rate, and each active `Recharging` buff adds a flat
 * quarter-charge scaled by its remaining cooldown.
 */

const f = Math.fround

export const WAND_BASE_CHARGE_DELAY = 10
export const WAND_SCALING_CHARGE_ADDITION = 40
export const WAND_NORMAL_SCALE_FACTOR = 0.875
export const RECHARGING_BUFF_BONUS = 0.25

/** `Wand.Charger.recharge`: `10 + 40 * 0.875^missing`. */
export function wandTurnsToCharge(missingCharges: number): number {
  const missing = Math.max(0, Math.trunc(missingCharges))
  return f(WAND_BASE_CHARGE_DELAY + f(WAND_SCALING_CHARGE_ADDITION * Math.pow(WAND_NORMAL_SCALE_FACTOR, missing)))
}

/**
 * `RingOfEnergy.wandChargeMultiplier`: `1.175^Energy.buffedLvl`, then the
 * non-Cleric Light Reading talent scales it by `1 + 0.2*points/3`.
 */
export function wandChargeMultiplier(energyBuffLevel: number, heroClass: string, lightReadingPoints: number): number {
  let bonus = f(Math.pow(1.175, energyBuffLevel))
  if (heroClass !== 'cleric' && lightReadingPoints > 0) {
    bonus = f(bonus * f(1 + f(f(0.2 * lightReadingPoints) / 3)))
  }
  return bonus
}

/** `Recharging.remainder`: a buff contributes at most one turn of cooldown. */
export function rechargingRemainder(turns: number): number {
  return Math.min(1, Math.max(0, turns))
}

/** Per-turn charger progress from the base rate and Recharging buffs. */
export function wandChargeGain(input: {
  readonly missingCharges: number
  readonly regenerationOn: boolean
  readonly energyMultiplier: number
  readonly rechargingTurns: number
}): number {
  const turns = wandTurnsToCharge(input.missingCharges)
  let gain = 0
  if (input.regenerationOn) gain = f(gain + f(f(1 / turns) * input.energyMultiplier))
  gain = f(gain + f(RECHARGING_BUFF_BONUS * rechargingRemainder(input.rechargingTurns)))
  return gain
}