/**
 * `SnipersMark` (`actors/buffs/SnipersMark.java`) at the pinned upstream commit.
 *
 * A Sniper marks the target of every non-bow missile hit for `DURATION + levelBonus`
 * turns (`DURATION = 4f`), where `levelBonus = min(2*points(SHARED_UPGRADES), bow.buffedLvl())`
 * and the stored damage bonus is `levelBonus / 6f` (max 2/4/6 = +33%/+67%/+100%).
 * The ActionIndicator action fires the spirit bow at that target with
 * `SpiritBow.sniperSpecial = true`, which:
 *   - multiplies `damageRoll` by `1 + bonus`;
 *   - then scales by augment: NONE x0.667, SPEED x0.5, DAMAGE x
 *     `min(3, 1.2 * 1.125^(distance-1))`;
 *   - sets the shot's `baseDelay` to 0 / 1 / 2 turns for NONE / SPEED / DAMAGE;
 *   - ignores evasion for the DAMAGE augment (`accuracyFactor` is infinite);
 *   - skips the `Nature's Power` plant proc (the arrow is not a normal proc).
 */

/** `min(2*points, bow.buffedLvl())/6f` from `Hero.java:1562-1567`. */
export function snipersMarkBonus(sharedUpgradesPoints: number, bowLevel: number): number {
  const points = Math.max(0, Math.trunc(sharedUpgradesPoints))
  if (points <= 0) return 0
  const levelBonus = Math.min(2 * points, Math.max(0, Math.trunc(bowLevel)))
  return levelBonus / 6
}

/** `SnipersMark.DURATION + levelBonus` turns: the mark's own lifetime. */
export function snipersMarkTurns(sharedUpgradesPoints: number, bowLevel: number): number {
  return 4 + Math.round(snipersMarkBonus(sharedUpgradesPoints, bowLevel) * 6)
}

export type SnipersMarkAugment = 'none' | 'speed' | 'damage'

/** `SpiritBow.baseDelay` for the marked shot: 0 / 1 / 2 turns. */
export function snipersMarkShotTurns(augment: SnipersMarkAugment): number {
  return augment === 'speed' ? 1 : augment === 'damage' ? 2 : 0
}

/**
 * `SpiritBow.damageRoll` sniperSpecial branch. `distance` is the true distance
 * from the shooter to the targeted cell (`Dungeon.level.distance(owner.pos, targetPos)`).
 */
export function snipersMarkDamageFactor(bonus: number, augment: SnipersMarkAugment, distance: number): number {
  let factor = 1 + Math.max(0, bonus)
  if (augment === 'speed') factor *= 0.5
  else if (augment === 'damage') factor *= Math.min(3, 1.2 * Math.pow(1.125, Math.max(0, distance - 1)))
  else factor *= 0.667
  return factor
}
