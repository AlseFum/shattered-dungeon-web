/*
 * `actors/mobs/npcs/PrismaticImage.java` numeric rules at pinned commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 *
 * The image copies the hero's level, ring bonuses and armor:
 *   damageRoll  = Random.NormalIntRange(2 + hero.lvl/4, 4 + hero.lvl/2)
 *   attackSkill = (int)((9 + hero.lvl) * RingOfAccuracy.accuracyMultiplier(hero))
 *   defenseSkill= super.defenseSkill(enemy) * (baseEvasion + heroEvasion) / 2
 *   drRoll      = super.drRoll() + hero.drRoll()
 * `super.defenseSkill`/`super.drRoll` and `Sprite` stay in the engine/renderer;
 * this module only owns the Java-exact integer/float arithmetic. No engine,
 * DOM, time or RNG dependency: the caller passes already-resolved hero inputs.
 */
import type { ContentId } from './contracts'

export const PRISMATIC_IMAGE_TYPE_ID = 'mob:prismatic-image' as const satisfies ContentId

/**
 * `PrismaticImage.damageRoll`: Java integer division, so `2 + lvl/4` and
 * `4 + lvl/2` truncate (`NormalIntRange` would otherwise be given floats).
 */
export function prismaticImageDamageRange(heroLevel: number): { readonly min: number; readonly max: number } {
  const lvl = Math.max(0, Math.trunc(heroLevel))
  return { min: 2 + Math.trunc(lvl / 4), max: 4 + Math.trunc(lvl / 2) }
}

/**
 * `(int)((9 + hero.lvl) * RingOfAccuracy.accuracyMultiplier(hero))`.
 * `RingOfAccuracy.accuracyMultiplier` is `(float)Math.pow(1.3f, bonus)`: Java
 * widens the float literal `1.3f` to the double 1.2999999523162842, casts the
 * result back to float, then the int*float product is a Java float.
 */
export function prismaticImageAccuracy(heroLevel: number, accuracyRingBonus: number): number {
  const multiplier = Math.fround(Math.pow(Math.fround(1.3), Math.trunc(accuracyRingBonus)))
  return Math.trunc(Math.fround((9 + Math.trunc(heroLevel)) * multiplier))
}

/**
 * `PrismaticImage.defenseSkill`:
 *   baseEvasion = 4 + hero.lvl
 *   heroEvasion = (int)((4 + hero.lvl) * RingOfEvasion.evasionMultiplier(hero))
 *   if armor != null: heroEvasion = (int)armor.evasionFactor(this, heroEvasion)
 *   return super.defenseSkill(enemy) * (baseEvasion + heroEvasion) / 2
 * `armor.evasionFactor(this, ...)` is called with the IMAGE as owner, so the
 * hero-only STR penalty/Momentum branch never runs and only
 * `Augment.evasionFactor(buffedLvl)` is added (passed in as a resolved bonus).
 * `super.defenseSkill` (surprise/paralysis/illuminated/ally-vs-hero return 0)
 * is applied by the engine after this profile value.
 */
export function prismaticImageEvasion(
  defenseSkill: number,
  heroLevel: number,
  evasionRingBonus: number,
  armorEvasionBonus: number,
): number {
  const lvl = Math.max(0, Math.trunc(heroLevel))
  const baseEvasion = 4 + lvl
  // `RingOfEvasion.evasionMultiplier` has no `f` suffix upstream (double
  // literal), but the returned value is a float: `(float)Math.pow(1.125, b)`.
  const ringMultiplier = Math.fround(Math.pow(1.125, Math.trunc(evasionRingBonus)))
  const heroEvasion = Math.trunc(Math.fround((4 + lvl) * ringMultiplier)) + Math.trunc(armorEvasionBonus)
  return Math.trunc((Math.trunc(defenseSkill) * (baseEvasion + heroEvasion)) / 2)
}
