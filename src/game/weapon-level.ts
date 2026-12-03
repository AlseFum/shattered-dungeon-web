/**
 * `Weapon.java` (pinned upstream commit) level arithmetic.
 *
 * `Weapon.level()` is the stored upgrade level plus the curse-infusion term.
 * Missile weapons, SpiritBow and melee weapons all inherit this, so base damage,
 * STR requirements, abilities and enchantment procs read the same value.
 * `buffedLvl()` only adds the temporary Degrade penalty upstream, which this
 * port does not model, so the effective level is also the buffed level.
 */

/** `Weapon.level()`'s level terms. */
export function weaponLevel(storedLevel: number, curseInfusionBonus: boolean): number {
  let level = Math.max(0, Math.trunc(storedLevel))
  if (curseInfusionBonus) level += 1 + Math.trunc(level / 6)
  return level
}
