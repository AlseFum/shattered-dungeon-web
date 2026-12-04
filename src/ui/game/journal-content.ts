/*
 * Journal tab data. Catalog rows are the registered, ported definitions; the
 * install-level discovery/use/encounter counters live in the journal profile
 * adapter. Bestiary grouping follows `journal/Bestiary.java`: the upstream
 * category order, canonical entity conversions and the static per-category
 * rows are authoritative here. Alchemy only lists implemented recipes.
 */
import { ALCHEMY_RECIPES, type AlchemyRecipe } from '../../game/alchemy'
import { ITEM_DEFINITIONS_MAP, MOB_DEFINITIONS_MAP, type ItemCategory } from '../../game/content'
import {
  LANDMARK_ORDER,
  customNoteDepth,
  landmarkDescriptionKey,
  landmarkTitleKey,
  notesStateFromSystems,
  sortCustomNotes,
  type CustomNoteRecord,
  type CustomType,
  type Landmark,
} from '../../game/notes'
import type { WorldState } from '../../game/contracts'
import { PLANT_DEFINITIONS } from '../../game/plants'
import { BESTIARY_CATEGORIES, BESTIARY_CATALOG_ONLY_MOB_INFO } from '../../game/bestiary'
import { SUPPLEMENTAL_MOB_DEFINITIONS } from '../../game/supplemental-content'
import { hasMessage, messageRawText } from './messages'
import { trapInfo } from './trap-info'
import { interfaceIcon, type WindowIconSpec } from './window-icons'
import { t, type UiKey } from './i18n'

export type JournalTab = 'notes' | 'badges' | 'catalog' | 'guide' | 'alchemy'
export type CatalogTab = 'equipment' | 'consumables' | 'bestiary' | 'lore'

function tabLabel(key: UiKey): string { return t(key) }

export const JOURNAL_TABS: readonly { id: JournalTab; label: string }[] = Object.freeze([
  { id: 'badges', get label() { return tabLabel('journal.tab.badges') } },
  { id: 'catalog', get label() { return tabLabel('journal.tab.catalog') } },
  { id: 'guide', get label() { return tabLabel('journal.tab.guide') } },
  { id: 'alchemy', get label() { return tabLabel('journal.tab.alchemy') } },
])

/** In-game WndJournal includes the upstream NotesTab; title JournalScene has four. */
export const IN_GAME_JOURNAL_TABS: readonly { id: JournalTab; label: string }[] = Object.freeze([
  { id: 'notes', get label() { return tabLabel('journal.tab.notes') } },
  ...JOURNAL_TABS,
])

/** `Catalog`/`Bestiary` entity kind labels used by the journal detail card. */
export const CATALOG_KIND_LABELS: Readonly<Record<CatalogEntry['kind'], string>> = Object.freeze({
  get item() { return t('journal.kind.item') },
  get mob() { return t('journal.kind.mob') },
  get trap() { return t('journal.kind.trap') },
  get plant() { return t('journal.kind.plant') },
})

export interface CatalogEntry {
  readonly id: string
  readonly name: string
  readonly kind: 'item' | 'mob' | 'trap' | 'plant'
  readonly category: string
  readonly categoryLabel: string
}

export const CATALOG_TABS: readonly { id: CatalogTab; label: string }[] = Object.freeze([
  { id: 'equipment', get label() { return tabLabel('journal.catalogTab.equipment') } },
  { id: 'consumables', get label() { return tabLabel('journal.catalogTab.consumables') } },
  { id: 'bestiary', get label() { return tabLabel('journal.catalogTab.bestiary') } },
  { id: 'lore', get label() { return tabLabel('journal.catalogTab.lore') } },
])

const EQUIPMENT_CATEGORIES = new Set(['weapon', 'armor', 'wand', 'artifact', 'ring', 'trinket'])
const CONSUMABLE_CATEGORIES = new Set(['potion', 'scroll', 'food', 'bomb', 'remains'])

export interface CatalogSection {
  readonly category: string
  readonly label: string
  readonly entries: readonly CatalogEntry[]
}

/** Item category label from the active catalog; resolved per call. */
function categoryLabel(category: ItemCategory): string {
  return t(`category.${category}` as UiKey)
}

export function catalogSections(tab: CatalogTab = 'equipment'): CatalogSection[] {
  const byCategory = new Map<string, CatalogEntry[]>()
  for (const item of ITEM_DEFINITIONS_MAP.values()) {
    if (item.kind !== 'item' || item.status !== 'ported') continue
    const category = item.category
    if (tab === 'equipment' && !EQUIPMENT_CATEGORIES.has(category)) continue
    if (tab === 'consumables' && !CONSUMABLE_CATEGORIES.has(category)) continue
    if (tab === 'bestiary' || tab === 'lore') continue
    const list = byCategory.get(category) ?? []
    list.push({ id: item.id, name: item.displayName, kind: 'item', category, categoryLabel: categoryLabel(category) })
    byCategory.set(category, list)
  }
  const sections: CatalogSection[] = [...byCategory.entries()].map(([category, entries]) => ({
    category,
    label: categoryLabel(category as ItemCategory),
    entries: entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN')),
  }))
  if (tab !== 'bestiary') return sections
  for (const category of BESTIARY_CATEGORIES) {
    const entries: CatalogEntry[] = []
    for (const id of category.entityIds) {
      // `WandOfRegrowth.Lotus` is a mob definition placed in upstream's plant
      // Bestiary order, so route any `mob:` id through the mob lookup.
      if (category.kind === 'mob' || id.startsWith('mob:')) {
        // `WardSentry` is a catalogue-only subclass, not a spawnable mob row.
        const catalogOnly = BESTIARY_CATALOG_ONLY_MOB_INFO[id]
        if (catalogOnly) {
          entries.push({ id, name: messageRawText(catalogOnly.nameKey), kind: 'mob', category: `mob-${category.id}`, categoryLabel: category.label })
          continue
        }
        const mob = MOB_DEFINITIONS_MAP.get(id) ?? SUPPLEMENTAL_MOB_DEFINITIONS[id as keyof typeof SUPPLEMENTAL_MOB_DEFINITIONS]
        if (!mob || mob.kind !== 'mob' || mob.status !== 'ported') continue
        entries.push({ id, name: mob.displayName, kind: 'mob', category: `mob-${category.id}`, categoryLabel: category.label })
      } else if (category.kind === 'trap') {
        entries.push({ id, name: trapInfo(id).name, kind: 'trap', category: `trap-${category.id}`, categoryLabel: category.label })
      } else {
        const kind = id.slice('plant:'.length) as keyof typeof PLANT_DEFINITIONS
        const definition = PLANT_DEFINITIONS[kind]
        if (!definition) continue
        const name = hasMessage(definition.nameKey) ? messageRawText(definition.nameKey) : kind
        entries.push({ id, name, kind: 'plant', category: `plant-${category.id}`, categoryLabel: category.label })
      }
    }
    if (entries.length > 0) sections.push({ category: `${category.kind}-${category.id}`, label: category.label, entries })
  }
  return sections
}

export function catalogCounts(sections: readonly CatalogSection[]): { items: number; mobs: number } {
  let items = 0
  let mobs = 0
  for (const section of sections) {
    for (const entry of section.entries) {
      if (entry.kind === 'item') items++
      else mobs++
    }
  }
  return { items, mobs }
}

export interface AlchemyView {
  readonly recipe: AlchemyRecipe
  /** `Document.ALCHEMY_GUIDE` page index (0-8), or -1 if upstream has no page. */
  readonly page: number
  readonly inputs: readonly { readonly typeId: string; readonly name: string; readonly quantity: number }[]
  readonly outputName: string
}

/**
 * `WndJournal.AlchemyTab` / `QuickRecipe.getRecipes(pageIdx)` page mapping.
 * Upstream builds the list by recipe class and page, not by display order, so
 * this projection mirrors those nine page groups explicitly. Page 0 is the
 * generic `Potion.SeedToPotion` recipe. It has no fixed typeId/quantity row, so
 * the alchemy window renders it as the seed picker rather than as a table entry.
 */
export function alchemyPageIndex(recipe: AlchemyRecipe): number {
  const id = recipe.id
  const source = recipe.sourcePaths[0] ?? ''
  if (source.includes('Scroll.java#ScrollToStone')) return 1
  if (id === 'meat-pie' || id.startsWith('stewed-meat') || id.startsWith('blandfruit-')) return 2
  if (source.includes('items/potions/exotic/')) return 3
  if (source.includes('items/scrolls/exotic/')) return 4
  if (source.includes('Bomb.java#EnhanceBomb') || id === 'shrapnel-bomb') return 5
  if (source.includes('ArcaneResin') || source.includes('LiquidMetal')) return 6
  if (source.includes('items/potions/brews/') || source.includes('items/potions/elixirs/')) return 7
  if (source.includes('items/spells/')) return 8
  return -1
}

export function alchemyViews(): AlchemyView[] {
  return ALCHEMY_RECIPES.map(recipe => ({
    recipe,
    page: alchemyPageIndex(recipe),
    inputs: recipe.inputs.map(input => ({
      typeId: input.typeId,
      name: ITEM_DEFINITIONS_MAP.get(input.typeId)?.displayName ?? input.typeId,
      quantity: input.quantity,
    })),
    outputName: ITEM_DEFINITIONS_MAP.get(recipe.output.typeId)?.displayName ?? recipe.output.typeId,
  }))
}

/** Recipes for one `Document.ALCHEMY_GUIDE` page, in registry order. */
export function alchemyViewsForPage(page: number): AlchemyView[] {
  return alchemyViews().filter(view => view.page === page)
}

/**
 * `WndJournal.NotesTab` landmark rows. Upstream renders one icon per
 * `Notes.LandmarkRecord`; the sprite/atlas frames are the same `Icons` and
 * mob-sprite frames Notes.java uses. The title/description keys stay separate
 * from the DOM so this projection is testable without the message catalog.
 */
export interface JournalLandmarkEntry {
  readonly landmark: Landmark
  readonly depth: number
  readonly titleKey: string
  readonly descriptionKey: string
  readonly icon: WindowIconSpec
}

export interface JournalLandmarkGroup {
  readonly depth: number
  readonly entries: readonly JournalLandmarkEntry[]
}

/** `journal/Notes.java` `LandmarkRecord.icon()` for the registered slice. */
export function journalLandmarkIcon(landmark: Landmark, depth: number): WindowIconSpec {
  switch (landmark) {
    case 'SHOP':
      // `depth == 20` is the ImpShopkeeper; every other shop uses Shopkeeper.
      return { kind: 'npc', typeId: depth === 20 ? 'mob:imp-shopkeeper' : 'mob:shopkeeper' }
    case 'ALCHEMY': return interfaceIcon('alchemy')
    case 'DISTANT_WELL': return interfaceIcon('distantWell')
    case 'WELL_OF_HEALTH': return interfaceIcon('wellHealth')
    case 'WELL_OF_AWARENESS': return interfaceIcon('wellAwareness')
    case 'SACRIFICIAL_FIRE': return interfaceIcon('sacrificeAltar')
    case 'STATUE': return { kind: 'npc', typeId: 'mob:statue' }
    case 'LOST_PACK': return interfaceIcon('backpackLrg')
    case 'GHOST': return { kind: 'npc', typeId: 'mob:sad-ghost' }
    case 'RAT_KING': return { kind: 'npc', typeId: 'mob:rat-king' }
    case 'WANDMAKER': return { kind: 'npc', typeId: 'mob:wandmaker' }
    case 'TROLL': return { kind: 'npc', typeId: 'mob:blacksmith' }
    case 'IMP': return { kind: 'npc', typeId: 'mob:imp' }
    case 'DEMON_SPAWNER': return { kind: 'npc', typeId: 'mob:demon-spawner' }
  }
}

/**
 * `NotesTab`'s floor walk: depth deep->shallow, then `Record.order()` (the
 * upstream landmark ordinal) within a floor. Sorting here keeps the projection
 * independent of the order a caller hands in.
 */
export function groupJournalLandmarkEntries(entries: readonly JournalLandmarkEntry[]): JournalLandmarkGroup[] {
  const sorted = [...entries].sort((a, b) => a.depth !== b.depth
    ? b.depth - a.depth
    : LANDMARK_ORDER[a.landmark] - LANDMARK_ORDER[b.landmark])
  const groups: { depth: number; entries: JournalLandmarkEntry[] }[] = []
  for (const entry of sorted) {
    let group = groups.find(candidate => candidate.depth === entry.depth)
    if (!group) {
      group = { depth: entry.depth, entries: [] }
      groups.push(group)
    }
    group.entries.push(entry)
  }
  return groups
}

/**
 * Persisted `engine:notes` records grouped exactly like `NotesTab` walks the
 * journal. `Notes.getRecords(depth)` returns order-ascending records, so the
 * component's own display order already matches; grouping re-sorts anyway.
 */
export function journalLandmarkGroups(state?: Pick<WorldState, 'systems'>): JournalLandmarkGroup[] {
  const records = state ? notesStateFromSystems(state.systems)?.records ?? [] : []
  return groupJournalLandmarkEntries(records.map(record => ({
    landmark: record.landmark,
    depth: record.depth,
    titleKey: landmarkTitleKey(record.landmark),
    descriptionKey: landmarkDescriptionKey(record.landmark, record.depth),
    icon: journalLandmarkIcon(record.landmark, record.depth),
  })))
}

/**
 * One `Notes.CustomRecord` row in `NotesTab`'s custom-note group. The title and
 * body are player text, not message keys (upstream `CustomRecord.title()` /
 * `desc()` return the stored strings verbatim).
 */
export interface JournalCustomNoteSecondaryDepth {
  readonly kind: 'depth'
  readonly depth: number
}
export interface JournalCustomNoteSecondaryItem {
  readonly kind: 'item'
  readonly icon: WindowIconSpec
}
export interface JournalCustomNote {
  readonly id: number
  readonly type: CustomType
  /** `CustomRecord.depth()`: DEPTH floor, otherwise 0. */
  readonly depth: number
  readonly itemTypeId?: string
  readonly itemId?: string
  readonly title: string
  readonly body: string
  readonly icon: WindowIconSpec
  /** `CustomRecord.secondIcon()`: depth number or the identified-item mini icon. */
  readonly secondary?: JournalCustomNoteSecondaryDepth | JournalCustomNoteSecondaryItem
}

/**
 * `Notes.CustomRecord.icon()`: TEXT -> `Icons.SCROLL_COLOR`, DEPTH ->
 * `Icons.STAIRS`, ITEM_TYPE/SPECIFIC_ITEM -> a fresh `ItemSprite` of the class
 * (an un-identified instance, like `Reflection.newInstance`).
 */
export function journalCustomNoteIcon(record: Pick<CustomNoteRecord, 'type' | 'itemTypeId'>): WindowIconSpec {
  switch (record.type) {
    case 'DEPTH': return interfaceIcon('stairs')
    case 'ITEM_TYPE':
    case 'SPECIFIC_ITEM': return record.itemTypeId !== undefined
      ? { kind: 'item', typeId: record.itemTypeId, identified: false }
      : interfaceIcon('scrollColor')
    default: return interfaceIcon('scrollColor')
  }
}

/** Persisted `engine:notes` custom records in the requested display order. */
export function journalCustomNotes(state?: Pick<WorldState, 'systems'> & { readonly items?: WorldState['items'] }): JournalCustomNote[] {
  const records = state ? notesStateFromSystems(state.systems)?.customRecords ?? [] : []
  return sortCustomNotes(records).map(record => {
    const depth = customNoteDepth(record)
    const specific = record.itemId !== undefined ? state?.items?.find(item => item.id === record.itemId) : undefined
    const typeId = specific?.typeId ?? record.itemTypeId
    const secondary: JournalCustomNote['secondary'] = record.type === 'DEPTH' && depth > 0
      ? { kind: 'depth', depth }
      : record.type !== 'TEXT' && typeId !== undefined && specific?.identified === true
        ? { kind: 'item', icon: { kind: 'item', typeId, identified: true } }
        : undefined
    return {
      id: record.id,
      type: record.type,
      depth,
      ...(record.itemTypeId !== undefined ? { itemTypeId: record.itemTypeId } : {}),
      ...(record.itemId !== undefined ? { itemId: record.itemId } : {}),
      title: record.title,
      body: record.body,
      icon: journalCustomNoteIcon(record),
      ...(secondary !== undefined ? { secondary } : {}),
    }
  })
}

/** `WndJournalItem` content for one `NotesTab` grid item. */
export interface JournalLandmarkDetail {
  readonly landmark: Landmark
  readonly depth: number
  readonly icon: WindowIconSpec
  readonly title: string
  readonly description: string
}

/** Fallbacks for a landmark whose pinned message key has no bundle entry. */
export const LANDMARK_TITLE_FALLBACK = '未知地标'
export const LANDMARK_DESCRIPTION_FALLBACK = '没有关于此处标的记录。'

/** Resolve a pinned message key; `null` when the bundle has no entry. */
export type JournalMessageLookup = (key: string) => string | null

/**
 * `WndJournalItem(rec.icon(), Messages.titleCase(rec.title()), rec.desc())`.
 * Both strings come from the message keys `notes.ts` already models; a missing
 * key shows an explicit fallback instead of leaking the raw key into the card.
 */
export function journalLandmarkDetail(entry: JournalLandmarkEntry, lookup: JournalMessageLookup): JournalLandmarkDetail {
  return {
    landmark: entry.landmark,
    depth: entry.depth,
    icon: entry.icon,
    title: lookup(entry.titleKey) ?? LANDMARK_TITLE_FALLBACK,
    description: lookup(entry.descriptionKey) ?? LANDMARK_DESCRIPTION_FALLBACK,
  }
}
