/**
 * `ScrollOfEnchantment`'s three-option window pools.
 *
 * `ScrollOfEnchantment.doRead` offers `Enchantment.randomCommon(existing)`,
 * `Enchantment.randomUncommon(existing)` and `Enchantment.random(existing, …)`
 * (same shape for `Glyph`). Upstream `random(Class...)` first rolls the rarity
 * with `chances(50, 40, 10)` and then picks uniformly inside that class list,
 * skipping already-offered/existing affixes. The port ids below mirror
 * `Weapon.Enchantment`/`Armor.Glyph`; `blazing` is the port's `burning`.
 */
export interface AffixRandom {
  /** Java `Random.Int(bound)`, bound > 0. */
  Int(bound: number): number
  /** Java `Random.chances(float...)`; returns -1 when every weight is 0. */
  chances(weights: readonly number[]): number
}

export type AffixKind = 'enchantment' | 'glyph'

export interface AffixTiers {
  readonly common: readonly string[]
  readonly uncommon: readonly string[]
  readonly rare: readonly string[]
}

export const ENCHANTMENT_TIERS: AffixTiers = Object.freeze({
  common: Object.freeze(['burning', 'chilling', 'kinetic', 'shocking', 'venomous']),
  uncommon: Object.freeze(['blocking', 'blooming', 'eldritch', 'elastic', 'lucky', 'projecting', 'unstable', 'vorpal']),
  rare: Object.freeze(['corrupting', 'crystal', 'grim', 'vampiric']),
})

export const GLYPH_TIERS: AffixTiers = Object.freeze({
  common: Object.freeze(['obscurity', 'sprint', 'viscosity', 'potential']),
  uncommon: Object.freeze(['brimstone', 'stone', 'entanglement', 'repulsion', 'camouflage', 'flow']),
  rare: Object.freeze(['affection', 'antimagic', 'thorns']),
})

export function affixTiers(kind: AffixKind): AffixTiers {
  return kind === 'enchantment' ? ENCHANTMENT_TIERS : GLYPH_TIERS
}

/** `Enchantment.random*`/`Glyph.random*`: uniform pick, skipping the ignore list. */
function pickFrom(random: AffixRandom, pool: readonly string[], ignore: readonly string[]): string | null {
  const remaining = pool.filter(id => !ignore.includes(id))
  if (remaining.length === 0) return null
  return remaining[random.Int(remaining.length)] ?? null
}

/** `Enchantment.random(Class...)`/`Glyph.random(Class...)`. */
function pickRandomTier(random: AffixRandom, tiers: AffixTiers, ignore: readonly string[]): string | null {
  const tier = random.chances([50, 40, 10])
  // `Enchantment.random`: `case 0: default:` is the common pool, so -1 lands there.
  const pool = tier === 1 ? tiers.uncommon : tier === 2 ? tiers.rare : tiers.common
  return pickFrom(random, pool, ignore)
}

/**
 * The exact three options `ScrollOfEnchantment`/`WndEnchantSelect` show.
 * `existing` is the target's current affix; upstream passes it as a class
 * argument so a scroll never re-offers what the item already has.
 */
export function rollAffixTrio(random: AffixRandom, tiers: AffixTiers, existing?: string | null): string[] {
  const ignore = existing ? [existing] : []
  const options: string[] = []
  const common = pickFrom(random, tiers.common, ignore) ?? pickRandomTier(random, tiers, ignore)
  if (common) options.push(common)
  const uncommon = pickFrom(random, tiers.uncommon, [...ignore, ...options]) ?? pickRandomTier(random, tiers, [...ignore, ...options])
  if (uncommon) options.push(uncommon)
  const any = pickRandomTier(random, tiers, [...ignore, ...options])
    ?? pickFrom(random, tiers.common, ignore)
    ?? pickFrom(random, tiers.uncommon, ignore)
    ?? pickFrom(random, tiers.rare, ignore)
  if (any) options.push(any)
  if (options.length < 3) {
    // Only reachable for a degenerate pool (all classes exhausted by `existing`).
    for (const pool of [tiers.common, tiers.uncommon, tiers.rare]) {
      for (const id of pool) {
        if (options.length >= 3) break
        if (id !== existing && !options.includes(id)) options.push(id)
      }
    }
  }
  return options
}