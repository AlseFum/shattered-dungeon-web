/**
 * Web slice of `Hero.defenseSkill(Char enemy)`:
 *
 *   actors/hero/Hero.java            (defenseSkill field 5 +1/level, talent multipliers
 *                                     from RingOfEvasion/LiquidAgil/Quarterstaff, paralysis
 *                                     halving, then Armor.evasionFactor)
 *   items/armor/Armor.java           (evasionFactor: STR penalty, Momentum, augment)
 *   talents/Talent.java              (LiquidAgilEVATracker 3x / infinite)
 *
 * Kept pure: the engine profile supplies every multiplier and the final damage
 * bookkeeping stays in `bootstrap.combatProfile`.
 */

/** The engine treats any evasion >= 1000 as a guaranteed miss (`Char.INFINITE_EVASION`). */
export const HERO_INFINITE_EVASION = 1000

export interface HeroDefenseInput {
  /** `Hero.lvl`; the upstream field starts at 5 and grows by 1 per level. */
  readonly level: number
  /** `Char.paralysed > 0`. */
  readonly paralysed: boolean
  /** `Armor.STRReq() - Hero.STR()`, clamped at 0 by the caller. */
  readonly armorPenalty: number
  /** `pointsInTalent(Talent.LIQUID_AGILITY)` while its EVA tracker is active. */
  readonly liquidAgilityPoints: number
  /** `buff(Quarterstaff.DefensiveStance.class) != null`. */
  readonly defensiveStance: boolean
  /** `Momentum.evasionBonus(...)` from `Armor.evasionFactor`. */
  readonly momentumBonus?: number
  /** `Armor.augment.evasionFactor(buffedLvl())`. */
  readonly augmentEvasion?: number
}

/** `Hero.defenseSkill`: 5 at level 1, +1 per level. */
export function heroBaseDefenseSkill(level: number): number {
  return 5 + Math.max(0, level - 1)
}

export function heroDefenseSkill(input: HeroDefenseInput): number {
  let evasion = heroBaseDefenseSkill(input.level)

  // `LiquidAgilEVATracker`: 3x at talent level 1, INFINITE_EVASION at 2. The
  // infinite branch returns before paralysis, so it cannot be halved.
  if (input.liquidAgilityPoints === 2) return HERO_INFINITE_EVASION
  if (input.liquidAgilityPoints === 1) evasion *= 3

  if (input.defensiveStance) evasion *= 3

  // Paralysis is applied after the talent multipliers and before the armor
  // factor, matching the field assignment order in `Hero.defenseSkill`.
  if (input.paralysed) evasion /= 2

  evasion /= Math.pow(1.5, Math.max(0, input.armorPenalty))
  evasion += input.momentumBonus ?? 0
  evasion += input.augmentEvasion ?? 0

  return Math.max(1, Math.round(evasion))
}