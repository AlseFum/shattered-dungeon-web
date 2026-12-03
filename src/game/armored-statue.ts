/**
 * `ArmoredStatue.java` (pinned upstream commit): the armor an armored statue
 * generates in `createWeapon`, and the combat values that armor grants it.
 *
 * Upstream `Generator.randomArmor()` constructs the armor with
 * `augment = Augment.NONE`, so `Armor.DRMin/DRMax` reduce to the plain
 * tier/level formulas and `Armor.evasionFactor` adds `Augment.NONE`'s zero
 * evasion factor. The STR penalty/Momentum branches are Hero-only. The Stone
 * glyph's zero-evasion and damage-reduction halves run for statues in
 * `engine-combat.ts`; other glyphs' `defenseProc` are still not reused on a
 * mob and remain recorded content gaps.
 */
import { armorDrRange } from './content'
import type { MobState } from './contracts'

export const STATUE_MOB = 'mob:statue' as const
export const ARMORED_STATUE_MOB = 'mob:armored-statue' as const

/** The two `Statue` classes share attack/weapon/drop rules in this port. */
export function isStatueMob(typeId: string): boolean {
  return typeId === STATUE_MOB || typeId === ARMORED_STATUE_MOB
}

export type StatueArmorState = NonNullable<MobState['statueArmor']>

/** `ArmoredStatue.drRoll`'s armor term: `NormalIntRange(armor.DRMin(), armor.DRMax())`. */
export function statueArmorDrRange(armor: Pick<StatueArmorState, 'typeId' | 'level'>, challengeMask = 0): { min: number; max: number } {
  return armorDrRange(armor.typeId, armor.level, challengeMask)
}

/**
 * `Math.round(armor.evasionFactor(this, super.defenseSkill(enemy)))`.
 *
 * The generated armor's augment is always `Augment.NONE`
 * (`Armor.Augment.evasionFactor(level) === 0`). `Armor.evasionFactor` still
 * returns zero when the owner has the Stone glyph outside `Stone.proc`'s own
 * `testing` read, so `glyph` is required for that branch.
 */
export function statueArmorEvasion(baseDefenseSkill: number, glyph?: string | null): number {
  if (glyph === 'stone') return 0
  const augmentEvasion = 0
  return Math.round(baseDefenseSkill + augmentEvasion)
}
