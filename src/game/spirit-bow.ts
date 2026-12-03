/**
 * `SpiritBow.java` level/stat arithmetic at the pinned upstream commit.
 *
 * The bow is not upgraded directly: `level()` is `hero.lvl / 5`, then the
 * curse-infusion term is applied to that derived level. `buffedLvl()` returns
 * `level()` unchanged, so Degrade (not modelled) never affects it either.
 */

/** `SpiritBow.level()`: `heroLvl/5`, plus `1 + level/6` when curse-infused. */
export function spiritBowLevel(heroLevel: number, curseInfusionBonus: boolean): number {
  let level = Math.max(0, Math.trunc(heroLevel / 5))
  if (curseInfusionBonus) level += 1 + Math.trunc(level / 6)
  return level
}

export interface SpiritBowDamageRange {
  readonly min: number
  readonly max: number
}

/**
 * `SpiritBow.min/max`: the hero-level terms and the sharpshooting ring's
 * integer level bonus. These are not the generic KindOfWeapon min/max, so the
 * bow's stored `level` field is intentionally unused.
 */
export function spiritBowDamageRange(
  heroLevel: number,
  sharpshootingLevelBonus: number,
  curseInfusionBonus: boolean,
): SpiritBowDamageRange {
  const hero = Math.max(0, Math.trunc(heroLevel))
  const ring = Math.max(0, Math.trunc(sharpshootingLevelBonus))
  const min = 1 + Math.trunc(hero / 5) + ring
    + (curseInfusionBonus ? 1 + Math.trunc(hero / 30) : 0)
  const max = 6 + Math.trunc(hero / 2.5) + 2 * ring
    + (curseInfusionBonus ? 2 + Math.trunc(hero / 15) : 0)
  return { min: Math.max(0, min), max: Math.max(0, max) }
}

/** `SpiritBow.STRReq(int lvl)`: `STRReq(1, lvl)`, i.e. the tier-1 formula. */
export function spiritBowStrengthRequirement(heroLevel: number, curseInfusionBonus: boolean): number {
  const level = spiritBowLevel(heroLevel, curseInfusionBonus)
  return 10 - Math.trunc((Math.sqrt(8 * level + 1) - 1) / 2)
}
