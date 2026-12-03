/**
 * Journal-backed catalog badges — `Badges.validateCatalogBadges`
 * (journal/Badges.java:632-710, pinned upstream commit).
 *
 * The Web journal profile (adapters/journal-profile.ts) stands in for
 * upstream's process-global `Catalog`/`Bestiary`/`Document` state, so these
 * rules read the cross-run profile instead of the engine:
 *   - RESEARCHER_1..5 (:634-677): `totalSeen` sums every `Catalog` and
 *     `Bestiary` category plus every non-lore `Document` page that is at least
 *     FOUND (`isPageFound`), against the same `totalThings` universe.
 *     Thresholds 40/80/160/320 and RESEARCHER_5 needs `totalSeen ==
 *     totalThings`. Each tier cascades `unlock(previous)`; upstream displays
 *     only the highest tier reached in one validation, so GameApp toasts only
 *     the highest newly earned researcher id per pass.
 *   - CATALOG_ONE_EQUIPMENT (:681-692): every catalog in
 *     `equipmentCatalogs` except ENCHANTMENTS/GLYPHS has `totalSeen() > 0`.
 *   - ALL_RARE_ENEMIES (:702-704): `Bestiary.RARE.totalSeen() >= 10`.
 *   - RODNEY (:706-708): `Document.HALLS_KING.isPageRead(ATTRITION)` — a
 *     found-but-unread page is not enough.
 *   - CATALOG_POTIONS_SCROLLS (:695-700) is LOCAL and per-run identified
 *     knowledge gated on a live hero, so it lives with the run-local badge
 *     rules in badge-triggers.ts / statistics.ts, not here.
 *
 * Documented deviations from upstream bookkeeping:
 *   - The researcher universe is the port's own registries: every item
 *     definition except the `journal` page pseudo-items, every
 *     `BESTIARY_CATEGORIES` entity, and the 23 non-lore guide pages. Upstream
 *     counts only explicit Catalog registrations, so rows without an upstream
 *     catalog (quest items, keys, tipped darts, remains items,
 *     `item:vault-beacon`) count here, while the ENCHANTMENTS/GLYPHS rows have
 *     no local registry at all.
 *   - The ARMOR group includes the six class armors (upstream
 *     `Generator.Category.ARMOR` has only the five base armors).
 *   - `all-rare-enemies` needs 10 of the 15 RARE rows, matching upstream
 *     `Bestiary.RARE.totalSeen() >= 10`.
 *   - Exotic identification does not rewrite the engine knowledge registry;
 *     `expandExoticKnowledge` applies `exoToReg` at the badge-fact layer only
 *     (statistics.ts), mirroring `ExoticPotion.isKnown`.
 */
import type { BadgeId } from './badges'
import { BESTIARY_CATEGORIES } from './bestiary'
import { ITEM_DEFINITIONS_BY_ID, ITEM_IDS } from './content'
import type { ContentId } from './contracts'
import {
  JOURNAL_DOCUMENT_IDS,
  journalProfilePageId,
  storyPageIdForJournalPage,
} from './journal-pages'
import { JOURNAL_DOCUMENT_REGISTRY } from './journal-state'

/** Cross-run discovery state the catalog rules evaluate (`Badges.java:632-710`). */
export interface CatalogDiscovery {
  readonly discoveredItems: ReadonlySet<string>
  readonly discoveredMobs: ReadonlySet<string>
  /** Pages at least FOUND (`Document.isPageFound`). */
  readonly discoveredPages: ReadonlySet<string>
  /** Pages READ (`Document.isPageRead`); read implies found in practice. */
  readonly readPages: ReadonlySet<string>
}

/** `Document.KING_ATTRITION` — the page `badge:rodney` requires READ. */
export const RODNEY_PAGE_ID = 'halls_king:attrition'

/** `Badges.researchTier` thresholds (`Badges.java:640-672`). */
export const RESEARCHER_THRESHOLDS: readonly [40, 80, 160, 320] = Object.freeze([40, 80, 160, 320] as const)

/** `Bestiary.RARE.totalSeen() >= 10` (:703). */
export const ALL_RARE_ENEMIES_REQUIRED = 10

/**
 * `Generator.Category.POTION.classes` — the twelve regular potions
 * (`Potion.allKnown`, Potion.java:411-412). Exotics and brews/elixirs are
 * separate upstream catalogs.
 */
export const BASE_POTION_TYPE_IDS: readonly string[] = Object.freeze([
  'item:potion-of-healing',
  'item:potion-of-invisibility',
  'item:potion-of-haste',
  'item:potion-of-experience',
  'item:potion-of-liquid-flame',
  'item:potion-of-paralytic-gas',
  'item:potion-of-levitation',
  'item:potion-of-mind-vision',
  'item:potion-of-purity',
  'item:potion-of-toxic-gas',
  'item:potion-of-frost',
  'item:potion-of-strength',
])

/** `Generator.Category.SCROLL.classes` — the twelve regular scrolls. */
export const BASE_SCROLL_TYPE_IDS: readonly string[] = Object.freeze([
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
])

/**
 * `ExoticPotion.exoToReg` / `ExoticScroll.exoToReg`: knowing an exotic class
 * marks its regular class known (`ExoticPotion.java:40-42`).
 */
export const EXOTIC_TO_BASE_TYPE_IDS: Readonly<Record<string, string>> = Object.freeze({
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
 * `ExoticPotion.isKnown`/`setKnown` read through `exoToReg`, so the registry
 * effectively stores base classes; expanding here lets the per-run knowledge
 * component keep exotic ids untouched.
 */
export function expandExoticKnowledge(knownTypeIds: ReadonlySet<string>): ReadonlySet<string> {
  const known = new Set(knownTypeIds)
  for (const typeId of knownTypeIds) {
    const base = EXOTIC_TO_BASE_TYPE_IDS[typeId]
    if (base !== undefined) known.add(base)
  }
  return known
}

/** `Catalog.MISC_EQUIPMENT.addItems(...)` (`Catalog.java:254-255`). */
const MISC_EQUIPMENT_TYPE_IDS: readonly string[] = Object.freeze([
  ITEM_IDS.brokenSeal,
  ITEM_IDS.spiritBow,
  ITEM_IDS.waterskin,
  ITEM_IDS.velvetPouch,
  ITEM_IDS.potionBandolier,
  ITEM_IDS.scrollHolder,
  ITEM_IDS.magicalHolster,
  ITEM_IDS.amulet,
])

/** The port universe one validation pass evaluates; memoized (static upstream data). */
export interface CatalogUniverse {
  /** Item rows counted for researcher totals (all defs minus `journal` pseudo-items). */
  readonly itemIds: ReadonlySet<string>
  /** Every `Bestiary` entity id (mobs, traps, plants). */
  readonly entityIds: ReadonlySet<string>
  /** Non-lore `Document` pages (`Document.isLoreDoc()` excludes INTROS). */
  readonly pageIds: ReadonlySet<string>
  /** The 8 non-enchant/glyph `equipmentCatalogs` groups, in registration order. */
  readonly equipmentGroups: readonly (readonly string[])[]
  /** `Bestiary.RARE` rows actually ported. */
  readonly rareEntityIds: readonly string[]
}

let universeCache: CatalogUniverse | null = null

export function catalogUniverse(): CatalogUniverse {
  if (universeCache !== null) return universeCache
  const items = [...ITEM_DEFINITIONS_BY_ID.values()].filter(
    entry => entry.kind === 'item' && entry.category !== 'journal',
  )
  const weaponClass = (typeId: ContentId): string | undefined =>
    ITEM_DEFINITIONS_BY_ID.get(typeId)?.weapon?.weaponClass
  // THROWN_WEAPONS = the MissileWeapon tiers; `item:spirit-bow` is
  // MISC_EQUIPMENT upstream, and the tipped darts are the TIPPED_DARTS
  // consumable catalog (no equipment group).
  const groups: readonly (readonly string[])[] = Object.freeze([
    Object.freeze(items.filter(entry => weaponClass(entry.id) === 'melee').map(entry => entry.id)),
    Object.freeze(items.filter(entry => entry.category === 'armor').map(entry => entry.id)),
    Object.freeze(
      items
        .filter(entry => weaponClass(entry.id) === 'missile' && entry.id !== ITEM_IDS.spiritBow)
        .map(entry => entry.id),
    ),
    Object.freeze(items.filter(entry => entry.category === 'wand').map(entry => entry.id)),
    Object.freeze(items.filter(entry => entry.category === 'ring').map(entry => entry.id)),
    Object.freeze(items.filter(entry => entry.category === 'artifact').map(entry => entry.id)),
    Object.freeze(items.filter(entry => entry.category === 'trinket').map(entry => entry.id)),
    MISC_EQUIPMENT_TYPE_IDS,
  ])
  // `Document.isLoreDoc()` — INTROS is a lore document too, so only the two
  // guide documents count toward researcher totals (Document.java:218-220).
  const nonLoreDocs: readonly string[] = [
    JOURNAL_DOCUMENT_IDS.adventurersGuide,
    JOURNAL_DOCUMENT_IDS.alchemyGuide,
  ]
  const rareCategory = BESTIARY_CATEGORIES.find(category => category.id === 'rare')
  universeCache = {
    itemIds: new Set(items.map(entry => entry.id)),
    entityIds: new Set(BESTIARY_CATEGORIES.flatMap(category => category.entityIds)),
    pageIds: new Set(
      JOURNAL_DOCUMENT_REGISTRY
        .filter(entry => nonLoreDocs.includes(entry.document))
        .flatMap(entry =>
          entry.pages.map(page => journalProfilePageId(storyPageIdForJournalPage(entry.document, page))),
        ),
    ),
    equipmentGroups: groups,
    rareEntityIds: rareCategory ? rareCategory.entityIds : [],
  }
  return universeCache
}

function countUniverseSeen(universe: ReadonlySet<string>, discovered: ReadonlySet<string>): number {
  let seen = 0
  for (const id of discovered) if (universe.has(id)) seen++
  return seen
}

/**
 * `Badges.validateCatalogBadges` over the journal profile. Returns only
 * JOURNAL badge ids in cascade order; the LOCAL
 * `badge:catalog-potions-scrolls` rule is engine-side (badge-triggers.ts).
 */
export function earnedCatalogBadges(discovery: CatalogDiscovery): readonly BadgeId[] {
  const result: BadgeId[] = []
  const universe = catalogUniverse()

  // Badges.java:634-654 — Catalog + Bestiary seen entries and non-lore pages
  // found (FOUND or READ). Discovery outside the universe (lore/intro pages,
  // rows the upstream catalogs do not track) is ignored.
  const pagesSeen = new Set(discovery.discoveredPages)
  for (const id of discovery.readPages) pagesSeen.add(id)
  const totalSeen =
    countUniverseSeen(universe.itemIds, discovery.discoveredItems)
    + countUniverseSeen(universe.entityIds, discovery.discoveredMobs)
    + countUniverseSeen(universe.pageIds, pagesSeen)
  const totalThings = universe.itemIds.size + universe.entityIds.size + universe.pageIds.size

  // Badges.java:657-677 — the tier cascade; tier 5 additionally requires the
  // full catalog. Reaching a tier implies every lower tier, so listing each
  // met tier matches upstream's `unlock(previous)` chain.
  if (totalSeen >= RESEARCHER_THRESHOLDS[0]) result.push('badge:researcher-1')
  if (totalSeen >= RESEARCHER_THRESHOLDS[1]) result.push('badge:researcher-2')
  if (totalSeen >= RESEARCHER_THRESHOLDS[2]) result.push('badge:researcher-3')
  if (totalSeen >= RESEARCHER_THRESHOLDS[3]) result.push('badge:researcher-4')
  if (totalSeen >= totalThings && totalThings > 0) result.push('badge:researcher-5')

  // Badges.java:681-692 — every equipment catalog has totalSeen() > 0.
  if (universe.equipmentGroups.every(group => group.some(id => discovery.discoveredItems.has(id)))) {
    result.push('badge:catalog-one-equipment')
  }

  if (universe.rareEntityIds.filter(id => discovery.discoveredMobs.has(id)).length >= ALL_RARE_ENEMIES_REQUIRED) {
    result.push('badge:all-rare-enemies')
  }
  // Badges.java:706-708 — the Attrition page must be READ.
  if (discovery.readPages.has(RODNEY_PAGE_ID)) result.push('badge:rodney')
  return result
}
