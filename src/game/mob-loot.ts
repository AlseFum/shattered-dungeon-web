/**
 * `Generator.randomUsingDefaults(Category)` for mob loot drops.
 *
 * Mob.createLoot() uses this (not the decked `Generator.random(Category)`) for
 * category loot, so no deck state is consumed. WEAPON/MISSILE choose a floor
 * tier first; ARMOR does the same via randomArmor(); potion/scroll categories
 * also draw the exotic-conversion Float even when no trinket is carried.
 */
import {
  GENERATOR_CATEGORIES,
  GENERATOR_CATEGORY_ORDER,
  GENERATOR_FLOOR_SET_TIER_PROBS,
  GENERATOR_MISSILE_TIERS,
  GENERATOR_WEAPON_TIERS,
  type GeneratorCategory,
} from './item-generator'
import { GOLD_ITEM_ID } from './content-ids'
import type { ContentId } from './contracts'
import { exoticConversionTarget } from './item-generator'

export interface MobLootRandom {
  Float(): number
  chances(weights: readonly number[]): number
  /** Optional because only the GOLD category (a non-deck category) needs it. */
  IntRange?(min: number, max: number): number
}

export interface MobLootDraw {
  readonly upstreamClass: string
  readonly contentId: ContentId
  /** Top-level category the draw came from (weapon/armor tier already applied). */
  readonly category?: GeneratorCategory
  /** `Gold.random()` quantity; only the GOLD category sets it. */
  readonly quantity?: number
}

function drawFromCategory(rng: MobLootRandom, category: GeneratorCategory, deck: GeneratorCategory, exoticChance: number): MobLootDraw {
  const info = GENERATOR_CATEGORIES[deck]
  const probs = info.defaultProbsTotal ?? info.defaultProbs
  if (!probs) throw new RangeError(`category ${deck} has no default probabilities`)
  const index = rng.chances(probs)
  const entry = info.classes[index]
  if (!entry || !entry.contentId) throw new RangeError(`category ${deck} defaults drew an unknown class`)
  // ExoticPotion.regToExo / ExoticScroll.regToExo: the Float is drawn only
  // when the drawn class is convertible, and a hit replaces the class.
  // `defaultProbsTotal` is the combined regular+exotic deck: upstream takes
  // its class directly and never rolls an extra conversion Float.
  if (info.defaultProbsTotal == null && (deck === 'POTION' || deck === 'SCROLL')) {
    const conversion = exoticConversionTarget(entry.upstreamClass)
    if (conversion) {
      const exoticRoll = rng.Float()
      if (exoticChance > 0 && exoticRoll < exoticChance) return conversion
    }
  }
  return { upstreamClass: entry.upstreamClass, contentId: entry.contentId, category }
}

/** `Generator.randomUsingDefaults(cat)` with the depth-derived floor set. */
export function randomMobLootUsingDefaults(
  rng: MobLootRandom,
  category: GeneratorCategory,
  depth: number,
  exoticChance = 0,
  floorSetOverride?: number,
): MobLootDraw {
  if (category === 'WEAPON' || category === 'MISSILE') {
    const floorSet = floorSetOverride ?? Math.max(0, Math.min(GENERATOR_FLOOR_SET_TIER_PROBS.length - 1, Math.trunc(depth / 5)))
    const tierIndex = rng.chances(GENERATOR_FLOOR_SET_TIER_PROBS[floorSet]!)
    const tier = (category === 'WEAPON' ? GENERATOR_WEAPON_TIERS : GENERATOR_MISSILE_TIERS)[tierIndex]
    if (!tier) throw new RangeError(`${category} tier deck drew an unknown tier`)
    return drawFromCategory(rng, category, tier, exoticChance)
  }
  if (category === 'ARMOR') {
    const floorSet = floorSetOverride ?? Math.max(0, Math.min(GENERATOR_FLOOR_SET_TIER_PROBS.length - 1, Math.trunc(depth / 5)))
    const tierIndex = rng.chances(GENERATOR_FLOOR_SET_TIER_PROBS[floorSet]!)
    const armors = GENERATOR_CATEGORIES.ARMOR.classes
    const entry = armors[tierIndex] ?? armors[0]
    if (!entry || !entry.contentId) throw new RangeError('ARMOR tier deck drew an unknown class')
    return { upstreamClass: entry.upstreamClass, contentId: entry.contentId, category: 'ARMOR' }
  }
  return drawFromCategory(rng, category, category, exoticChance)
}

/**
 * `Generator.randomUsingDefaults()` with no category: one `chances` draw over
 * the per-category defaults, then the category's own default deck. Used by
 * level-generation rooms that drop a generic item (`SecretSummoningRoom`,
 * `SecretChestChasmRoom`). The category order is the port's fixed
 * `GENERATOR_CATEGORY_ORDER`, matching `item-generator`'s own no-category
 * `randomUsingDefaults`.
 */
export function randomAnyUsingDefaults(
  rng: MobLootRandom,
  depth: number,
  exoticChance = 0,
  /**
   * `random(ARTIFACT)` consumes the run's artifact deck instead of a default
   * deck; the port approximates that deck, so callers pass their draw here.
   * Returning null is upstream's "out of artifacts" ring fallback.
   */
  pickArtifact?: () => MobLootDraw | null,
): MobLootDraw {
  const probs = GENERATOR_CATEGORY_ORDER.map(category => GENERATOR_CATEGORIES[category].defaultCatProb)
  const index = rng.chances(probs)
  const category = GENERATOR_CATEGORY_ORDER[index]
  if (!category) throw new RangeError('default category deck drew an unknown category')
  // `randomUsingDefaults(GOLD)` has no deck, so upstream falls back to
  // `random(GOLD)`: `Random.chances(probs)` ({Gold: 1}) then `Gold.random()`.
  if (category === 'GOLD') {
    if (!rng.IntRange) throw new RangeError('GOLD default draw requires IntRange')
    rng.chances([1])
    return { upstreamClass: 'Gold', contentId: GOLD_ITEM_ID, category: 'GOLD', quantity: rng.IntRange(30 + depth * 10, 60 + depth * 20) }
  }
  if (category === 'ARTIFACT') {
    const picked = pickArtifact?.()
    if (picked) return { ...picked, category: 'ARTIFACT' }
    // Out of artifacts: upstream returns a ring, without a deck draw.
    return randomMobLootUsingDefaults(rng, 'RING', depth, exoticChance)
  }
  return randomMobLootUsingDefaults(rng, category, depth, exoticChance)
}
