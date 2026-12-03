/**
 * Candidate `text_icons.png` reasons for the modifiers our combat profile
 * already applies, following `FloatingText.getHitReasonIcon` /
 * `getMissReasonIcon`.
 *
 * The engine gathers the facts (which rings are on, which timed stances and
 * talent trackers are active) and this module turns them into the
 * `(reason, multiplier)` pairs `hit-reason.ts` unwinds. Values mirror upstream
 * exactly: `RingOfAccuracy/RingOfEvasion` read through `getBuffedBonus`,
 * `Weapon.accuracyFactor` for `HIT_WEP`/`MISS_WEP`, the armour
 * `testingNoArmDefSkill` ratio for `HIT_ARM`/`MISS_ARM`/`MISS_RUN`,
 * `Scimitar.SwordDance` 1.5, `Quarterstaff.DefensiveStance` 3,
 * `Talent.PreciseAssaultTracker` 2x/5x, `Talent.LiquidAgil{ACC,EVA}Tracker` 3x,
 * `HIT_MOMEN` `1 + points/2` for missiles and the hero-only `HIT_SUPR` 0.5 from
 * `defender.paralysed > 0`.
 */
import { ringAccuracyMultiplier, ringEvasionMultiplier } from './ring-bonus'
import type { HitReasonCandidate, MissReasonCandidate } from './hit-reason'

export const SWORD_DANCE_ACCURACY = 1.5
export const DEFENSIVE_STANCE_EVASION = 3
export const LIQUID_AGILITY_MULTIPLIER = 3
export const PARALYSED_HERO_EVASION = 0.5

export interface ReasonSourceFacts {
  /** `Ring.getBuffedBonus` of the equipped accuracy ring; 0 when absent. */
  readonly accuracyRingBonus: number
  /** `Ring.getBuffedBonus` of the equipped evasion ring; 0 when absent. */
  readonly evasionRingBonus: number
  /** `attacker.buff(Scimitar.SwordDance.class) != null` */
  readonly swordDance: boolean
  /** `Talent.PreciseAssaultTracker` multiplier: 0, 2 or 5 (infinite is separate). */
  readonly preciseAssaultUses: number
  /** `Talent.LiquidAgilACCTracker` multiplier: 0 or 3 (infinite is separate). */
  readonly liquidAgilityAccuracy: number
  /** `defender.buff(Quarterstaff.DefensiveStance.class) != null` */
  readonly defensiveStance: boolean
  /** `Talent.LiquidAgilEVATracker` multiplier: 0 or 3 (infinite is separate). */
  readonly liquidAgilityEvasion: number
  /** `defender instanceof Hero && defender.paralysed > 0` */
  readonly paralysedHero: boolean
  /** `Weapon.accuracyFactor`: `ACC / 1.5^encumbrance`; 1 when unarmed/absent. */
  readonly weaponAccuracyFactor?: number
  /** `FloatingText`'s armour ratio (see `CombatProfile.armorEvasionRatio`); 1 = no armour. */
  readonly armorEvasionRatio?: number
  /** `defender.buff(Momentum.class) != null`: the armour icon becomes `MISS_RUN`. */
  readonly momentum?: boolean
  /**
   * `HIT_MOMEN`: `1 + points/2` from `PROJECTILE_MOMENTUM` while the attacker
   * is freerunning and the attacking weapon is a missile; 1 when not applied.
   */
  readonly momentumAccuracy?: number
}

export interface ReasonSourceCandidates {
  readonly hit: readonly HitReasonCandidate[]
  readonly miss: readonly MissReasonCandidate[]
}

export function reasonSourceCandidates(facts: ReasonSourceFacts): ReasonSourceCandidates {
  const accuracyRing = ringAccuracyMultiplier(facts.accuracyRingBonus)
  const evasionRing = ringEvasionMultiplier(facts.evasionRingBonus)
  const weaponFactor = facts.weaponAccuracyFactor ?? 1
  const armorRatio = facts.armorEvasionRatio ?? 1
  const hit: HitReasonCandidate[] = []
  const miss: MissReasonCandidate[] = []
  // `Wep.accuracyFactor(...) > 1` (light/accurate weapons).
  if (weaponFactor > 1) hit.push({ reason: 'weapon', multiplier: weaponFactor })
  // Accuracy boosts (always > 1).
  if (accuracyRing > 1) hit.push({ reason: 'accuracy', multiplier: accuracyRing })
  if (facts.swordDance) hit.push({ reason: 'sword-dance', multiplier: SWORD_DANCE_ACCURACY })
  if (facts.preciseAssaultUses > 0) hit.push({ reason: 'precise-assault', multiplier: facts.preciseAssaultUses })
  if (facts.liquidAgilityAccuracy > 0) hit.push({ reason: 'liquid-agility', multiplier: facts.liquidAgilityAccuracy })
  // `FloatingText`: missile weapons replace the melee trackers with `HIT_MOMEN`.
  if ((facts.momentumAccuracy ?? 1) > 1) hit.push({ reason: 'momentum', multiplier: facts.momentumAccuracy! })
  // Evasion reductions (always < 1).
  if (evasionRing < 1) hit.push({ reason: 'evasion', multiplier: evasionRing })
  // `arm.evasionFactor(defender, 100) < 100`: heavy armour makes the hero easier to hit.
  if (armorRatio < 1) hit.push({ reason: 'armor', multiplier: armorRatio })
  if (facts.paralysedHero) hit.push({ reason: 'surprise', multiplier: PARALYSED_HERO_EVASION })
  // Evasion boosts (always > 1) for the miss icon.
  if (evasionRing > 1) miss.push({ reason: 'evasion', multiplier: evasionRing })
  if (facts.defensiveStance) miss.push({ reason: 'defense', multiplier: DEFENSIVE_STANCE_EVASION })
  // `arm.evasionFactor(defender, 100) > 100`: augment or Momentum; upstream tags
  // the Momentum case `MISS_RUN`.
  if (armorRatio > 1) miss.push({ reason: facts.momentum ? 'run' : 'armor', multiplier: armorRatio })
  if (facts.liquidAgilityEvasion > 0) miss.push({ reason: 'liquid-agility', multiplier: facts.liquidAgilityEvasion })
  // Accuracy reductions (always < 1).
  if (weaponFactor < 1) miss.push({ reason: 'weapon', multiplier: weaponFactor })
  if (accuracyRing < 1) miss.push({ reason: 'accuracy', multiplier: accuracyRing })
  return { hit, miss }
}