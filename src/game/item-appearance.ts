/*
 * Per-run secret appearance labels for potions, scrolls and rings.
 *
 * Upstream: Shattered Pixel Dungeon (C) 2014-2026 Evan Debenham,
 * GPL-3.0-or-later. Modified TypeScript adaptation; see the pinned upstream commit.
 *
 * Upstream `Potion`, `Scroll` and `Ring` each own a static `ItemStatusHandler`
 * built from the exact `Generator.Category` class lists. The handler shuffles a
 * fixed label table (12 potion colours, 12 scroll runes, 12 ring gems) once per
 * run, then every item of a class uses that class's label. Exotic potions and
 * scrolls reuse their base class's label with the next sprite row.
 *
 * This module is pure data: no DOM, no engine state and no gameplay RNG. Web
 * does not claim the Java RNG stream here, so the permutation is derived from
 * the persisted `seed` + `runId`. That keeps a save visually stable without
 * consuming or perturbing the rule RNG.
 */

export const POTION_COLORS = [
  'crimson',
  'amber',
  'golden',
  'jade',
  'turquoise',
  'azure',
  'indigo',
  'magenta',
  'bistre',
  'charcoal',
  'silver',
  'ivory',
] as const
export type PotionColor = (typeof POTION_COLORS)[number]

export const SCROLL_RUNES = [
  'KAUNAN',
  'SOWILO',
  'LAGUZ',
  'YNGVI',
  'GYFU',
  'RAIDO',
  'ISAZ',
  'MANNAZ',
  'NAUDIZ',
  'BERKANAN',
  'ODAL',
  'TIWAZ',
] as const
export type ScrollRune = (typeof SCROLL_RUNES)[number]

/** Upstream Ring.gems label order (RING_GARNET .. RING_DIAMOND). */
export const RING_GEMS = [
  'garnet',
  'ruby',
  'topaz',
  'emerald',
  'onyx',
  'opal',
  'tourmaline',
  'sapphire',
  'amethyst',
  'quartz',
  'agate',
  'diamond',
] as const
export type RingGem = (typeof RING_GEMS)[number]

export type ItemAppearance =
  | { readonly kind: 'potion'; readonly color: PotionColor; readonly exotic?: boolean }
  | { readonly kind: 'scroll'; readonly rune: ScrollRune; readonly exotic?: boolean }
  | { readonly kind: 'ring'; readonly gem: RingGem }

/** `Generator.Category.POTION.classes` in declaration order. */
export const POTION_APPEARANCE_CLASSES = [
  'item:potion-of-strength',
  'item:potion-of-healing',
  'item:potion-of-mind-vision',
  'item:potion-of-frost',
  'item:potion-of-liquid-flame',
  'item:potion-of-toxic-gas',
  'item:potion-of-haste',
  'item:potion-of-invisibility',
  'item:potion-of-levitation',
  'item:potion-of-paralytic-gas',
  'item:potion-of-purity',
  'item:potion-of-experience',
] as const

/** `Generator.Category.SCROLL.classes` in declaration order. */
export const SCROLL_APPEARANCE_CLASSES = [
  'item:scroll-of-upgrade',
  'item:scroll-of-identify',
  'item:scroll-of-remove-curse',
  'item:scroll-of-mirror-image',
  'item:scroll-of-recharging',
  'item:scroll-of-teleportation',
  'item:scroll-of-lullaby',
  'item:scroll-of-magic-mapping',
  'item:scroll-of-rage',
  'item:scroll-of-retribution',
  'item:scroll-of-terror',
  'item:scroll-of-transmutation',
] as const

/** `Generator.Category.RING.classes` in declaration order. */
export const RING_APPEARANCE_CLASSES = [
  'item:ring-of-accuracy',
  'item:ring-of-arcana',
  'item:ring-of-elements',
  'item:ring-of-energy',
  'item:ring-of-evasion',
  'item:ring-of-force',
  'item:ring-of-furor',
  'item:ring-of-haste',
  'item:ring-of-might',
  'item:ring-of-sharpshooting',
  'item:ring-of-tenacity',
  'item:ring-of-wealth',
] as const

/** Registered exotic items and their base class (`ExoticPotion.regToExo`). */
export const EXOTIC_POTION_BASE: Readonly<Record<string, string>> = Object.freeze({
  'item:potion-of-mastery': 'item:potion-of-strength',
  'item:potion-of-shielding': 'item:potion-of-healing',
  'item:potion-of-magical-sight': 'item:potion-of-mind-vision',
  'item:potion-of-snap-freeze': 'item:potion-of-frost',
  'item:potion-of-dragons-breath': 'item:potion-of-liquid-flame',
  'item:potion-of-corrosive-gas': 'item:potion-of-toxic-gas',
  'item:potion-of-stamina': 'item:potion-of-haste',
  'item:potion-of-shrouding-fog': 'item:potion-of-invisibility',
  'item:potion-of-storm-clouds': 'item:potion-of-levitation',
  'item:potion-of-earthen-armor': 'item:potion-of-paralytic-gas',
  'item:potion-of-cleansing': 'item:potion-of-purity',
  'item:potion-of-divine-inspiration': 'item:potion-of-experience',
})
export const EXOTIC_SCROLL_BASE: Readonly<Record<string, string>> = Object.freeze({
  // Upstream `ExoticScroll.regToExo` insertion order.
  'item:scroll-of-enchantment': 'item:scroll-of-upgrade',
  'item:scroll-of-divination': 'item:scroll-of-identify',
  'item:scroll-of-antimagic': 'item:scroll-of-remove-curse',
  'item:scroll-of-prismatic-image': 'item:scroll-of-mirror-image',
  'item:scroll-of-mystical-energy': 'item:scroll-of-recharging',
  'item:scroll-of-passage': 'item:scroll-of-teleportation',
  'item:scroll-of-sirens-song': 'item:scroll-of-lullaby',
  'item:scroll-of-foresight': 'item:scroll-of-magic-mapping',
  'item:scroll-of-challenge': 'item:scroll-of-rage',
  'item:scroll-of-psionic-blast': 'item:scroll-of-retribution',
  'item:scroll-of-dread': 'item:scroll-of-terror',
  'item:scroll-of-metamorphosis': 'item:scroll-of-transmutation',
})

/**
 * `Scroll.handler` is keyed by the *base* scroll class, and
 * `ExoticScroll.isKnown()/reset()` look up `exoToReg` for their sprite and rune.
 * These helpers expose that shared rune pool without an engine dependency.
 */
export function scrollBaseType(typeId: string | null | undefined): string | null {
  if (typeof typeId !== 'string') return null
  const exoticBase = EXOTIC_SCROLL_BASE[typeId]
  if (exoticBase !== undefined) return exoticBase
  return (SCROLL_APPEARANCE_CLASSES as readonly string[]).includes(typeId) ? typeId : null
}

/** The base scroll plus every registered exotic scroll that shares its rune. */
export function scrollFamily(typeId: string | null | undefined): readonly string[] {
  const base = scrollBaseType(typeId)
  if (base === null) return []
  return [base, ...Object.entries(EXOTIC_SCROLL_BASE).filter(([, value]) => value === base).map(([exotic]) => exotic)]
}

export type RunItemAppearances = Readonly<Record<string, ItemAppearance>>

function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index) & 0xff
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(values: readonly T[], seed: string, salt: string): T[] {
  const result = [...values]
  const random = mulberry32(fnv1a(`${seed}\u0000${salt}`))
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1))
    const value = result[index]!
    result[index] = result[swap]!
    result[swap] = value
  }
  return result
}

/**
 * Deterministic per-run label table. Same seed + runId always produces the same
 * appearances; different runs produce independent permutations. Each category
 * uses its own salted stream so potion, scroll and ring tables are unrelated.
 */
export function appearancesForRun(seed: string | number, runId: string): RunItemAppearances {
  const runSeed = `${String(seed)}|${runId}`
  const colors = shuffled(POTION_COLORS, runSeed, 'potions')
  const runes = shuffled(SCROLL_RUNES, runSeed, 'scrolls')
  const gems = shuffled(RING_GEMS, runSeed, 'rings')

  const entries: Array<[string, ItemAppearance]> = []
  POTION_APPEARANCE_CLASSES.forEach((typeId, index) => {
    entries.push([typeId, Object.freeze({ kind: 'potion', color: colors[index]! })])
  })
  SCROLL_APPEARANCE_CLASSES.forEach((typeId, index) => {
    entries.push([typeId, Object.freeze({ kind: 'scroll', rune: runes[index]! })])
  })
  RING_APPEARANCE_CLASSES.forEach((typeId, index) => {
    entries.push([typeId, Object.freeze({ kind: 'ring', gem: gems[index]! })])
  })
  for (const [exoticId, baseId] of Object.entries(EXOTIC_POTION_BASE)) {
    const base = entries.find(([typeId]) => typeId === baseId)?.[1]
    if (base?.kind === 'potion') entries.push([exoticId, Object.freeze({ ...base, exotic: true })])
  }
  for (const [exoticId, baseId] of Object.entries(EXOTIC_SCROLL_BASE)) {
    const base = entries.find(([typeId]) => typeId === baseId)?.[1]
    if (base?.kind === 'scroll') entries.push([exoticId, Object.freeze({ ...base, exotic: true })])
  }
  return Object.freeze(Object.fromEntries(entries))
}

export function appearanceForType(
  appearances: RunItemAppearances | null | undefined,
  typeId: string | null | undefined,
): ItemAppearance | null {
  if (!appearances || typeof typeId !== 'string') return null
  return Object.hasOwn(appearances, typeId) ? appearances[typeId]! : null
}
