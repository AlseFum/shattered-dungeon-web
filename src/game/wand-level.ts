/**
 * `Wand.java` (pinned upstream commit) level arithmetic.
 *
 * `Wand.level()` is the stored upgrade level plus the curse-infusion term plus
 * the arcane-resin bonus. `updateLevel()` derives `maxCharges` from that level
 * and clamps the current charge. The staff/talent modifiers in
 * `Wand.buffedLvl()` are layered on top by `wandCastLevel`.
 */

/** `Wand.level()`'s level terms, without the staff/talent modifiers. */
export function wandLevel(storedLevel: number, resinBonus: number, curseInfusionBonus: boolean): number {
  let level = Math.max(0, Math.trunc(storedLevel))
  if (curseInfusionBonus) level += 1 + Math.trunc(level / 6)
  return level + Math.max(0, Math.trunc(resinBonus))
}

/** `Wand.updateLevel()`: `min(initialCharges() + level(), 10)`. */
export function wandMaxCharges(initialCharges: number, level: number): number {
  return Math.min(Math.max(0, Math.trunc(initialCharges)) + Math.max(0, Math.trunc(level)), 10)
}