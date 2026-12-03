/**
 * `RingOfArcana.enchantPowerMultiplier`: `1.175^getBuffedBonus`.
 *
 * `RingBuff.buffedLvl()` is `Ring.soloBuffedBonus()`: `level + 1`, or
 * `min(0, level - 2)` while cursed. The port's "enhanced rings" temporary
 * upgrade is applied through `enhanced`.
 */
export function ringBuffedBonus(itemLevel: number, cursed: boolean, enhanced = false): number {
  const buffed = Math.trunc(itemLevel) + (enhanced ? 1 : 0)
  return cursed ? Math.min(0, buffed - 2) : buffed + 1
}

/** `1.175^buffedBonus`, with Java float rounding to match upstream. */
export function arcanaMultiplier(buffedBonus: number): number {
  return Math.fround(Math.pow(1.175, buffedBonus))
}
