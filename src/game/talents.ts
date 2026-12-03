/*
 * Class/subclass talent point rules. Data is generated from the pinned
 * upstream Talent.java; per-talent gameplay effects are still being ported.
 */
import type { HeroClass, SubclassId } from './contracts'
import {
  CLASS_TALENT_TIERS,
  SUBCLASS_TALENT_TIERS,
  TALENT_DEFINITIONS,
  TALENT_TIER_THRESHOLDS,
  type TalentDefinition,
  type TalentId,
} from './talent-data'

export { TALENT_DEFINITIONS, TALENT_TIER_THRESHOLDS }
export type { TalentDefinition, TalentId }

export type TalentTier = 1 | 2 | 3 | 4
export const ARMOR_TALENT_TIERS: Readonly<Record<string, readonly TalentId[]>> = Object.freeze({
  'heroic-leap': ['body-slam', 'impact-wave', 'double-jump', 'heroic-energy'],
  shockwave: ['expanding-wave', 'striking-wave', 'shock-force', 'heroic-energy'],
  'wild-magic': ['wild-power', 'fire-everything', 'conserved-magic', 'heroic-energy'],
  'shadow-clone': ['shadow-blade', 'cloned-armor', 'perfect-copy', 'heroic-energy'],
  'natures-power': ['growing-power', 'natures-wrath', 'wild-momentum', 'heroic-energy'],
  'elemental-strike': ['elemental-reach', 'striking-force', 'directed-power', 'heroic-energy'],
  trinity: ['body-form', 'mind-form', 'spirit-form', 'heroic-energy'],
  endure: ['sustained-retribution', 'shrug-it-off', 'even-the-odds', 'heroic-energy'],
  'elemental-blast': ['blast-radius', 'elemental-power', 'reactive-barrier', 'heroic-energy'],
  'warp-beacon': ['telefrag', 'remote-beacon', 'longrange-warp', 'heroic-energy'],
  'smoke-bomb': ['hasty-retreat', 'body-replacement', 'shadow-step', 'heroic-energy'],
  'death-mark': ['fear-the-reaper', 'deathly-durability', 'double-mark', 'heroic-energy'],
  'spectral-blades': ['fan-of-blades', 'projecting-blades', 'spirit-blades', 'heroic-energy'],
  'spirit-hawk': ['eagle-eye', 'go-for-the-eyes', 'swift-spirit', 'heroic-energy'],
  feint: ['feigned-retreat', 'expose-weakness', 'counter-ability', 'heroic-energy'],
  challenge: ['close-the-gap', 'invigorating-victory', 'elimination-match', 'heroic-energy'],
  'power-of-many': ['beaming-ray', 'life-link', 'stasis', 'heroic-energy'],
  'ascended-form': ['divine-intervention', 'judgement', 'flash', 'heroic-energy'],
})
export type TalentPoints = Readonly<Record<string, number>>

/** The class tree for one tier, with subclass T3 talents appended when chosen. */
export function tierTalents(heroClass: HeroClass, subclass: SubclassId | undefined, tier: TalentTier, armorAbility?: string): readonly TalentId[] {
  if (tier === 4) return armorAbility ? ARMOR_TALENT_TIERS[armorAbility] ?? [] : []
  const classTier = CLASS_TALENT_TIERS[heroClass][tier - 1] ?? []
  if (tier !== 3 || !subclass) return classTier
  return [...classTier, ...SUBCLASS_TALENT_TIERS[subclass]]
}

export function allTalents(heroClass: HeroClass, subclass: SubclassId | undefined, armorAbility?: string): readonly TalentId[] {
  return [1, 2, 3, 4].flatMap(tier => tierTalents(heroClass, subclass, tier as TalentTier, armorAbility))
}

export function talentTier(heroClass: HeroClass, subclass: SubclassId | undefined, talent: TalentId, armorAbility?: string): TalentTier | null {
  for (const tier of [1, 2, 3, 4] as const) {
    if (tierTalents(heroClass, subclass, tier, armorAbility).includes(talent)) return tier
  }
  return null
}

export function pointsInTalent(talents: TalentPoints | undefined, talent: TalentId): number {
  const points = talents?.[talent]
  return Number.isSafeInteger(points) && points! > 0 ? points! : 0
}

/**
 * `Talent.onArtifactUsed`, non-Cleric Cleanse: `Random.Int(10) < points`.
 * The caller draws the 0..9 roll so RNG consumption stays at the artifact hook.
 */
export function artifactCleanseTriggered(points: number, roll: number): boolean {
  return points > 0 && roll < points
}

/**
 * `Char.hit`: a non-Cleric hero's allied characters multiply both their
 * accuracy and evasion rolls by `1.01 + 0.02 * points` (3%/5% at 1/2 points).
 */
export function blessAllyCombatFactor(heroClass: HeroClass, points: number, alignment: string): number {
  return heroClass !== 'cleric' && points > 0 && alignment === 'ally' ? 1.01 + 0.02 * points : 1
}

export function talentPointsSpent(heroClass: HeroClass, subclass: SubclassId | undefined, tier: TalentTier, talents: TalentPoints | undefined, armorAbility?: string): number {
  return tierTalents(heroClass, subclass, tier, armorAbility).reduce((sum, talent) => sum + pointsInTalent(talents, talent), 0)
}

/**
 * `Hero.talentPointsAvailable`: tiers start at levels 2/7/13/21; tier 3 needs a
 * subclass and tier 4 a chosen armor ability. `Hero.bonusTalentPoints(tier)`
 * returns 2 when `PotionOfDivineInspiration.DivineInspirationTracker` boosted
 * that tier; the caller passes the boosted tier list from that buff actor.
 */
export function bonusTalentPoints(tier: TalentTier, boostedTiers: readonly number[] | undefined): number {
  return boostedTiers?.includes(tier) ? 2 : 0
}

export function talentPointsAvailable(
  level: number,
  heroClass: HeroClass,
  subclass: SubclassId | undefined,
  armorAbility: string | undefined,
  tier: TalentTier,
  talents: TalentPoints | undefined,
  boostedTiers?: readonly number[],
): number {
  if (tier < 1 || tier > 4) return 0
  if (level < TALENT_TIER_THRESHOLDS[tier]! - 1) return 0
  if (tier === 3 && !subclass) return 0
  if (tier === 4 && !armorAbility) return 0
  const spent = talentPointsSpent(heroClass, subclass, tier, talents, armorAbility)
  const bonus = bonusTalentPoints(tier, boostedTiers)
  const next = TALENT_TIER_THRESHOLDS[tier + 1]
  if (next !== undefined && level >= next) return Math.max(0, next - TALENT_TIER_THRESHOLDS[tier]! - spent + bonus)
  return Math.max(0, 1 + level - TALENT_TIER_THRESHOLDS[tier]! - spent + bonus)
}

export function availableTalentPoints(
  level: number,
  heroClass: HeroClass,
  subclass: SubclassId | undefined,
  armorAbility: string | undefined,
  talents: TalentPoints | undefined,
  boostedTiers?: readonly number[],
): Readonly<Record<TalentTier, number>> {
  return {
    1: talentPointsAvailable(level, heroClass, subclass, armorAbility, 1, talents, boostedTiers),
    2: talentPointsAvailable(level, heroClass, subclass, armorAbility, 2, talents, boostedTiers),
    3: talentPointsAvailable(level, heroClass, subclass, armorAbility, 3, talents, boostedTiers),
    4: talentPointsAvailable(level, heroClass, subclass, armorAbility, 4, talents, boostedTiers),
  }
}

export function lethalMomentumChance(points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return 0
  return 0.34 + 0.33 * Math.min(2, points)
}

/** Upstream Food.TIME_TO_EAT (Food.java L47). Berry/SupplyRation override the base to 1. */
export const FOOD_TIME_TO_EAT = 3

/**
 * Food.eatingTime speed-up list (Food.java L101-L112). Any one of these talents
 * returns TIME_TO_EAT - 2; Berry/SupplyRation override the same six checks to 0.
 */
export const ACCELERATED_MEAL_TALENTS = [
  'iron-stomach',
  'energizing-meal',
  'mystical-meal',
  'invigorating-meal',
  'focused-meal',
  'enlightening-meal',
] as const satisfies readonly TalentId[]

export function hasAcceleratedMealTalent(talents: TalentPoints | undefined): boolean {
  return ACCELERATED_MEAL_TALENTS.some(talent => pointsInTalent(talents, talent) > 0)
}

/**
 * Food.eatingTime for an item whose untalented base time is `baseTime` ticks.
 * The six accelerated meal talents replace `TIME_TO_EAT - 2`; Berry/SupplyRation
 * replace their own base-1 override with 0, which is max(0, baseTime - 2).
 */
export function foodEatingTime(baseTime: number, talents: TalentPoints | undefined): number {
  if (!Number.isFinite(baseTime) || baseTime < 0) return FOOD_TIME_TO_EAT
  return hasAcceleratedMealTalent(talents) ? Math.max(0, baseTime - 2) : baseTime
}

/**
 * `Talent.WarriorFoodImmunity` branch of `Hero.damage` (Hero.java L1670-L1673):
 * 1 point divides the incoming damage by 4 and rounds (not truncates); 2 points
 * zero it out. The caller owns the buff time window.
 */
export function ironStomachDamage(amount: number, points: number): number {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(points) || points <= 0) return Math.max(0, amount)
  return points >= 2 ? 0 : Math.round(amount / 4)
}

export function strongmanBonus(strength: number, points: number): number {
  if (!Number.isFinite(strength) || !Number.isSafeInteger(points) || points <= 0) return 0
  return Math.floor(strength * (0.03 + 0.05 * Math.min(3, points)))
}

export function effectiveStrength(hero: { readonly strength: number; readonly talents?: TalentPoints }): number {
  return hero.strength + strongmanBonus(hero.strength, pointsInTalent(hero.talents, 'strongman'))
}

export function rejuvenatingCooldown(points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return 0
  return 15 - 5 * Math.min(3, points)
}

export function searchRadius(heroClass: HeroClass, points: number): number {
  return (heroClass === 'rogue' ? 2 : 1) + (points > 0 ? 1 : 0)
}

export function searchIsCircular(points: number): boolean {
  return points === 1
}

export function silentStepsPreventsWake(points: number, distance: number): boolean {
  if (!Number.isSafeInteger(points) || points <= 0) return false
  return points >= 2 ? distance >= 2 : distance >= 3
}

export function roguesForesightChance(points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return 0
  return points >= 2 ? 1 : 0.75
}

export function divineSenseRange(heroClass: HeroClass, points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return 0
  return heroClass === 'cleric' ? 4 + 4 * points : 1 + 2 * points
}

export function farsightViewRadius(base: number, points: number): number {
  if (!Number.isFinite(base) || base <= 0) return 0
  return Math.max(1, Math.round(base * (1 + 0.25 * Math.max(0, points))))
}

export function durableProjectileUses(baseUses: number, points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return Math.max(1, Math.round(baseUses))
  return Math.max(1, Math.round(baseUses * (1.25 + 0.25 * points)))
}

export function durableTipsUses(baseUses: number, points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return Math.max(1, Math.round(baseUses))
  return Math.max(1, Math.round(baseUses * (1 + points)))
}

export function cachedRationsCap(points: number): number {
  return Number.isSafeInteger(points) && points > 0 ? 2 + 2 * points : 0
}

export function sharedUpgradeLevel(itemLevel: number, bowLevel: number, points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return itemLevel
  return Math.max(itemLevel, bowLevel)
}

export function speedyStealthMoveCost(base: number, points: number, invisible: number): number {
  if (points < 3 || invisible <= 0) return base
  return base / 2
}

export function projectileMomentumMultiplier(points: number): { accuracy: number; damage: number } {
  if (!Number.isSafeInteger(points) || points <= 0) return { accuracy: 1, damage: 1 }
  return { accuracy: 1 + 0.5 * points, damage: 1 + 0.15 * points }
}

export function evasiveArmorBonus(excessStrength: number, points: number, invisible: number): number {
  if (points <= 0 || invisible <= 0 || excessStrength <= 0) return 0
  return excessStrength * points
}

export function endureDamageMultiplier(points: number): number {
  if (!Number.isSafeInteger(points) || points <= 0) return 0.5
  return 0.5 * Math.pow(0.8, Math.min(4, points))
}

export function pointBlankFactor(points: number): number {
  return [0.5, 0.75, 1, 1.25][Math.min(3, Math.max(0, points))] ?? 0.5
}

export const IMPLEMENTED_TALENTS: ReadonlySet<TalentId> = new Set(['hearty-meal', 'provoked-anger', 'liquid-willpower', 'iron-will', 'improvised-projectiles', 'lethal-momentum', 'iron-stomach', 'strongman', 'invigorating-meal', 'liquid-nature', 'rejuvenating-steps', 'heightened-senses', 'strengthening-meal', 'patient-strike', 'empowering-meal', 'sucker-punch', 'wide-search', 'silent-steps', 'enhanced-combo', 'mystical-meal', 'inscribed-stealth', 'energizing-meal', 'backup-barrier', 'enlightening-meal', 'protective-shadows', 'rogues-foresight', 'divine-sense', 'lingering-magic', 'shield-battery', 'swift-equip', 'lethal-haste', 'farsight', 'unencumbered-spirit', 'shielding-dew', 'inscribed-power', 'arcane-vision', 'liquid-agility', 'recall-inscription', 'aggressive-barrier', 'deadly-followup', 'durable-projectiles', 'followup-strike', 'barkskin', 'enhanced-lethality', 'durable-tips', 'hold-fast', 'searing-light', 'shield-of-light', 'satiated-spells', 'sunray', 'cleanse', 'cached-rations', 'focused-meal', 'holy-intuition', 'light-reading', 'lay-on-hands', 'aura-of-protection', 'holy-lance', 'mnemonic-prayer', 'bless', 'hallowed-ground', 'wall-of-light', 'veterans-intuition', 'shared-upgrades', 'enhanced-rings', 'speedy-stealth', 'projectile-momentum', 'evasive-armor', 'shared-enchantment', 'precise-assault', 'body-slam', 'impact-wave', 'double-jump', 'shrug-it-off', 'blast-radius', 'elemental-power', 'reactive-barrier', 'telefrag', 'remote-beacon', 'hasty-retreat', 'shadow-step', 'fan-of-blades', 'projecting-blades', 'spirit-blades', 'feigned-retreat', 'expose-weakness', 'close-the-gap', 'invigorating-victory', 'swift-spirit', 'eagle-eye', 'fear-the-reaper', 'deathly-durability', 'life-link', 'stasis', 'divine-intervention', 'judgement', 'flash', 'counter-ability', 'elimination-match', 'double-mark', 'longrange-warp', 'beaming-ray', 'body-replacement', 'go-for-the-eyes', 'sustained-retribution', 'even-the-odds', 'point-blank', 'adventurers-intuition', 'thiefs-intuition', 'scholars-intuition', 'seer-shot', 'natures-aid', 'ally-warp', 'survivalists-intuition', 'desperate-power', 'excess-charge', 'empowered-strike', 'mystical-charge', 'cleave', 'lethal-defense', 'bounty-hunter', 'assassins-reach', 'monastic-vigor', 'soul-eater', 'soul-siphon', 'necromancers-minions', 'natures-bounty', 'heroic-energy', 'endless-rage', 'deathless-fury', 'enraged-catalyst', 'light-cloak', 'twin-upgrades', 'weapon-recharging', 'varied-charge', 'combined-lethality', 'combined-energy', 'wand-preservation', 'runic-transference', 'expanding-wave', 'striking-wave', 'shock-force', 'wild-power', 'fire-everything', 'conserved-magic', 'shadow-blade', 'cloned-armor', 'perfect-copy', 'growing-power', 'natures-wrath', 'wild-momentum', 'elemental-reach', 'striking-force', 'directed-power', 'body-form', 'mind-form', 'spirit-form'])
export function talentImplemented(talent: TalentId): boolean { return IMPLEMENTED_TALENTS.has(talent) }

export function canUpgradeTalent(
  level: number,
  heroClass: HeroClass,
  subclass: SubclassId | undefined,
  armorAbility: string | undefined,
  talents: TalentPoints | undefined,
  talent: TalentId,
  boostedTiers?: readonly number[],
): boolean {
  const tier = talentTier(heroClass, subclass, talent, armorAbility)
  if (!tier || !talentImplemented(talent)) return false
  const definition = TALENT_DEFINITIONS[talent]
  if (pointsInTalent(talents, talent) >= definition.maxPoints) return false
  return talentPointsAvailable(level, heroClass, subclass, armorAbility, tier, talents, boostedTiers) > 0
}

export function upgradedTalents(talents: TalentPoints | undefined, talent: TalentId): TalentPoints {
  return { ...(talents ?? {}), [talent]: pointsInTalent(talents, talent) + 1 }
}

/** Tier 4 armor-ability data is added with the ClassArmor batch. */
export const ARMOR_ABILITY_TALENTS_AVAILABLE = false
