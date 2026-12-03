/*
 * Journal document page state — per-save FOUND/READ registry and codec.
 *
 * Sources (pinned upstream commit):
 *   journal/Document.java        (pagesStates, NOT_FOUND/FOUND/READ,
 *                                 findPage/readPage/isPageFound/isPageRead,
 *                                 allPagesFound, page registry order)
 *   items/journal/Guidebook.java (doPickUp lights the seven starter pages)
 *   items/journal/DocumentPage.java (doPickUp findPage + flashForDocument)
 *   levels/rooms/standard/entrance/EntranceRoom.java (placeEarlyGuidePages)
 *   levels/RegularLevel.java (random guide-page and region-lore drops)
 *   Dungeon.java (LimitedDrops.LORE_SEWERS..LORE_HALLS)
 *
 * Explicit port deviation (user-directed): upstream keeps one process-global
 * `Document` enum for the whole install and persists it in the game Journal.
 * The Web port has no cross-save Journal yet, so page state lives in a
 * per-save `engine:journal` systems component. The browser profile's
 * `discoveredPages` remains the separate cross-run discovery display, but a
 * new run now seeds the component from it (`journalStateFromProfilePages`);
 * loaded saves always keep their own component.
 *
 * Registry scope for this slice: the two guide documents and the five region
 * lore documents (53 pages). `Document.INTROS` has no page item/drop path yet
 * and is intentionally not registered here. The last six Adventurer's Guide
 * pages (Strength/Upgrades/Looting/Levelling/Positioning/Magic) are the
 * `RegularLevel.createItems` random-drop pages (see generation.ts).
 */
import type { ComponentState, ItemState } from './contracts'
import { ITEM_IDS } from './content-ids'
import {
	GUIDE_PAGE_NAMES,
	JOURNAL_DOCUMENT_IDS,
	REGION_LORE_DOCUMENTS,
	journalPageComponent,
	journalProfilePageId,
	storyPageIdForJournalPage,
	type JournalDocumentId,
} from './journal-pages'

export const JOURNAL_COMPONENT_ID = 'engine:journal' as const
export const JOURNAL_COMPONENT_VERSION = 1 as const

/** `Document.NOT_FOUND` / `FOUND` / `READ`. */
export const JOURNAL_PAGE_STATE = Object.freeze({
	notFound: 0,
	found: 1,
	read: 2,
} as const)
export type JournalPageState = (typeof JOURNAL_PAGE_STATE)[keyof typeof JOURNAL_PAGE_STATE]

export interface JournalPageRef {
	readonly document: JournalDocumentId
	readonly page: string
}

export interface JournalPageRecord extends JournalPageRef {
	/** `false` = FOUND, `true` = READ. NOT_FOUND pages have no record. */
	readonly read: boolean
}

export interface JournalState {
	/** FOUND/READ pages only, in `Document` registration order when written. */
	readonly pages: readonly JournalPageRecord[]
	/**
	 * `Dungeon.LimitedDrops.LORE_SEWERS..LORE_HALLS.dropped()`: region document
	 * ids whose one RegularLevel lore page already dropped this run. Absent for
	 * saves written before the lore drop was wired.
	 */
	readonly loreDropped?: readonly string[]
}

export interface JournalDocumentEntry {
	readonly document: JournalDocumentId
	readonly pages: readonly string[]
}

/**
 * `journal/Document.java` static block, in enum/page-map order, limited to the
 * documents this slice can discover (see the module header).
 */
export const JOURNAL_DOCUMENT_REGISTRY: readonly JournalDocumentEntry[] = Object.freeze([
	{
		document: JOURNAL_DOCUMENT_IDS.adventurersGuide,
		pages: Object.freeze([
			GUIDE_PAGE_NAMES.intro,
			GUIDE_PAGE_NAMES.examining,
			GUIDE_PAGE_NAMES.surpriseAttacks,
			GUIDE_PAGE_NAMES.identifying,
			GUIDE_PAGE_NAMES.food,
			GUIDE_PAGE_NAMES.alchemy,
			GUIDE_PAGE_NAMES.dieing,
			GUIDE_PAGE_NAMES.searching,
			GUIDE_PAGE_NAMES.strength,
			GUIDE_PAGE_NAMES.upgrades,
			GUIDE_PAGE_NAMES.looting,
			GUIDE_PAGE_NAMES.levelling,
			GUIDE_PAGE_NAMES.positioning,
			GUIDE_PAGE_NAMES.magic,
		]),
	},
	{
		document: JOURNAL_DOCUMENT_IDS.alchemyGuide,
		pages: Object.freeze([
			'Potions',
			'Stones',
			'Energy_Food',
			'Exotic_Potions',
			'Exotic_Scrolls',
			'Bombs',
			'Weapons',
			'Brews_Elixirs',
			'Spells',
		]),
	},
	{
		document: JOURNAL_DOCUMENT_IDS.intros,
		pages: Object.freeze([
			'Dungeon',
			'Sewers',
			'Prison',
			'Caves',
			'City',
			'Halls',
		]),
	},
	{
		document: JOURNAL_DOCUMENT_IDS.sewersGuard,
		pages: Object.freeze(['new_position', 'dangerous', 'crabs', 'guild', 'lost', 'not_worth']),
	},
	{
		document: JOURNAL_DOCUMENT_IDS.prisonWarden,
		pages: Object.freeze(['journal', 'recruits', 'mines', 'rotberry', 'no_support', 'letter']),
	},
	{
		document: JOURNAL_DOCUMENT_IDS.cavesExplorer,
		pages: Object.freeze(['expedition', 'gold', 'troll', 'city', 'alive', 'report']),
	},
	{
		document: JOURNAL_DOCUMENT_IDS.cityWarlock,
		pages: Object.freeze(['old_king', 'resistance', 'failure', 'more_powerful', 'new_power', 'seen_it']),
	},
	{
		document: JOURNAL_DOCUMENT_IDS.hallsKing,
		pages: Object.freeze(['Rejection', 'amulet', 'ritual', 'new_king', 'thing', 'attrition']),
	},
])

const JOURNAL_PAGES_BY_DOCUMENT: ReadonlyMap<string, readonly string[]> = new Map(
	JOURNAL_DOCUMENT_REGISTRY.map(entry => [entry.document, entry.pages]),
)

/** All registered pages in upstream order (document order, then page order). */
export const JOURNAL_ALL_PAGES: readonly JournalPageRef[] = Object.freeze(
	JOURNAL_DOCUMENT_REGISTRY.flatMap(entry => entry.pages.map(page => Object.freeze({ document: entry.document, page }))),
)

/**
 * `Guidebook.doPickUp`'s seven `findPage` calls. This port marks them READ
 * because picking up the guidebook flashes its Intro story page (see
 * `flashForDocument`); the browser port has no separate journal-tap read step.
 */
export const JOURNAL_GUIDEBOOK_PAGES: readonly string[] = Object.freeze([
	GUIDE_PAGE_NAMES.intro,
	GUIDE_PAGE_NAMES.examining,
	GUIDE_PAGE_NAMES.surpriseAttacks,
	GUIDE_PAGE_NAMES.identifying,
	GUIDE_PAGE_NAMES.food,
	GUIDE_PAGE_NAMES.alchemy,
	GUIDE_PAGE_NAMES.dieing,
])

function pageKey(document: JournalDocumentId, page: string): string {
	return `${document}:${page}`
}

const PAGE_DOCUMENT = new Map<string, JournalDocumentId>(
	JOURNAL_ALL_PAGES.map(ref => [pageKey(ref.document, ref.page), ref.document]),
)
const PAGE_ORDER = new Map<string, number>(
	JOURNAL_ALL_PAGES.map((ref, index) => [pageKey(ref.document, ref.page), index]),
)

/**
 * Browser-profile page id -> registered document page. Profile ids are the
 * presentation form produced by `journalProfilePageIds`/`journalDiscoveryPages`
 * (`intro`, `alchemy:potions`, `sewers_guard:lost`, ...), so the index is built
 * with the same conversion and compared case-insensitively. Unknown ids simply
 * miss the map.
 */
const PROFILE_PAGE_INDEX: ReadonlyMap<string, JournalPageRef> = new Map(
	JOURNAL_ALL_PAGES.map(ref => [
		journalProfilePageId(storyPageIdForJournalPage(ref.document, ref.page)).toLowerCase(),
		ref,
	]),
)

/**
 * `Journal.GUIDE_INTRO..GUIDE_DIEING` are only ever lit by `Guidebook.doPickUp`,
 * which this port marks READ (`JOURNAL_GUIDEBOOK_PAGES`). A profile entry for
 * one of them therefore means READ, not merely FOUND.
 */
const GUIDEBOOK_PROFILE_PAGES: ReadonlySet<string> = new Set(
	JOURNAL_GUIDEBOOK_PAGES.map(page => pageKey(JOURNAL_DOCUMENT_IDS.adventurersGuide, page)),
)

/** True when `document`/`page` is part of the registered upstream page map. */
export function isJournalRegistryPage(document: unknown, page: unknown): boolean {
	return typeof document === 'string' && typeof page === 'string' && PAGE_DOCUMENT.has(pageKey(document as JournalDocumentId, page))
}

/** Registered page names for a document (empty for `intros`/unknown). */
export function journalPages(document: JournalDocumentId): readonly string[] {
	return JOURNAL_PAGES_BY_DOCUMENT.get(document) ?? []
}

export function emptyJournalState(): JournalState {
	return { pages: [] }
}

/**
 * Map one browser-profile page id to a registered document page. Returns
 * `null` for unknown ids, other documents (`intros` has no registered pages)
 * and malformed values. Accepts both the profile form and a legacy `guide:`
 * prefixed id, case-insensitively.
 */
export function journalPageForProfileId(pageId: unknown): JournalPageRef | null {
	if (typeof pageId !== 'string' || pageId.length === 0) return null
	const normalized = journalProfilePageId(pageId).toLowerCase()
	return PROFILE_PAGE_INDEX.get(normalized) ?? null
}

/**
 * `NewGameOptions.journalPages` -> initial `engine:journal` state. Upstream
 * `Document` page state is install-wide (`journal/Document.java`), so a new run
 * inherits every page the browser profile has discovered:
 *   - the seven Guidebook starter pages become READ, because this port only
 *     ever lights them from `Guidebook.doPickUp` (which marks READ);
 *   - every other discovered page becomes FOUND.
 * Unknown ids are ignored and duplicates collapse; an absent/empty list keeps
 * the fresh-install NOT_FOUND state. Dropping the guidebook is gated on
 * `isPageRead(GUIDE_INTRO)` and the depth-2 Searching page on `isPageFound`,
 * so both gates see this state on floor 1/2 generation.
 */
export function journalStateFromProfilePages(pageIds: readonly string[]): JournalState {
	let state = emptyJournalState()
	if (!Array.isArray(pageIds)) return state
	const seen = new Set<string>()
	for (const pageId of pageIds) {
		const ref = journalPageForProfileId(pageId)
		if (ref === null) continue
		const key = pageKey(ref.document, ref.page)
		if (seen.has(key)) continue
		seen.add(key)
		state = GUIDEBOOK_PROFILE_PAGES.has(key)
			? markRead(state, ref.document, ref.page)
			: markFound(state, ref.document, ref.page)
	}
	return state
}

function sortPages(pages: readonly JournalPageRecord[]): JournalPageRecord[] {
	return [...pages].sort((a, b) => (PAGE_ORDER.get(pageKey(a.document, a.page)) ?? 0) - (PAGE_ORDER.get(pageKey(b.document, b.page)) ?? 0))
}

function recordFor(state: JournalState, document: JournalDocumentId, page: string): JournalPageRecord | undefined {
	return state.pages.find(entry => entry.document === document && entry.page === page)
}

/** `Document.isPageFound`: FOUND or READ. */
export function found(state: JournalState, document: JournalDocumentId, page: string): boolean {
	return recordFor(state, document, page) !== undefined
}

/** `Document.isPageRead`: READ only. */
export function read(state: JournalState, document: JournalDocumentId, page: string): boolean {
	return recordFor(state, document, page)?.read === true
}

/** Raw `pagesStates` value for one page. */
export function journalPageState(state: JournalState, document: JournalDocumentId, page: string): JournalPageState {
	const record = recordFor(state, document, page)
	return record === undefined ? JOURNAL_PAGE_STATE.notFound : record.read ? JOURNAL_PAGE_STATE.read : JOURNAL_PAGE_STATE.found
}

/** `Document.findPage`: NOT_FOUND -> FOUND; READ is never downgraded. */
export function markFound(state: JournalState, document: JournalDocumentId, page: string): JournalState {
	if (!isJournalRegistryPage(document, page)) return state
	const record = recordFor(state, document, page)
	if (record !== undefined) return state
	return { ...state, pages: sortPages([...state.pages, { document, page, read: false }]) }
}

/**
 * `Document.readPage`: sets READ even when the page was still NOT_FOUND
 * (upstream only requires the page name to exist in the map).
 */
export function markRead(state: JournalState, document: JournalDocumentId, page: string): JournalState {
	if (!isJournalRegistryPage(document, page)) return state
	const record = recordFor(state, document, page)
	if (record?.read === true) return state
	if (record === undefined) return { ...state, pages: sortPages([...state.pages, { document, page, read: true }]) }
	return { ...state, pages: sortPages(state.pages.map(entry => entry === record ? { ...entry, read: true } : entry)) }
}

/** `Document.allPagesFound` for the registered slice. */
export function allPagesFound(state: JournalState): boolean {
	return JOURNAL_ALL_PAGES.every(ref => found(state, ref.document, ref.page))
}

/**
 * `Document.allPagesFound()` for one document. Upstream's method is a member
 * of the document, not a global test; the guide/lore drop gates need the
 * per-document form (`ADVENTURERS_GUIDE.allPagesFound()`, `regionDoc.allPagesFound()`).
 */
export function documentAllPagesFound(state: JournalState, document: JournalDocumentId): boolean {
	const pages = journalPages(document)
	return pages.length > 0 && pages.every(page => found(state, document, page))
}

/** True for one of the five `Document` lore documents (`Document.isLoreDoc`). */
export function isRegionLoreDocument(value: unknown): value is JournalDocumentId {
	return typeof value === 'string' && (REGION_LORE_DOCUMENTS as readonly string[]).includes(value)
}

/**
 * `Dungeon.LimitedDrops.LORE_*.dropped()` for one region document. A region
 * gets at most one lore-page drop per run.
 */
export function loreDocumentDropped(state: JournalState, document: JournalDocumentId): boolean {
	return state.loreDropped?.includes(document) === true
}

/** `Dungeon.LimitedDrops.LORE_*.drop()`: record the one lore drop for a region. */
export function markLoreDocumentDropped(state: JournalState, document: JournalDocumentId): JournalState {
	if (!isRegionLoreDocument(document) || loreDocumentDropped(state, document)) return state
	return { ...state, loreDropped: [...(state.loreDropped ?? []), document] }
}

/** `Document.anyPagesFound` for the registered slice. */
export function anyPagesFound(state: JournalState): boolean {
	return JOURNAL_ALL_PAGES.some(ref => found(state, ref.document, ref.page))
}

/** `Document.pageNames()` order: every NOT_FOUND page of the registered slice. */
export function missingPages(state: JournalState): JournalPageRef[] {
	return JOURNAL_ALL_PAGES.filter(ref => !found(state, ref.document, ref.page))
}

/**
 * The `engine:journal` codec body. Only FOUND/READ pages are stored, exactly
 * like `Document.store` skipping NOT_FOUND values.
 */
export function journalComponent(state: JournalState): ComponentState {
	return {
		typeId: JOURNAL_COMPONENT_ID,
		version: JOURNAL_COMPONENT_VERSION,
		data: {
			pages: sortPages(state.pages).map(entry => ({ document: entry.document, page: entry.page, read: entry.read })),
			...(state.loreDropped !== undefined ? { loreDropped: [...state.loreDropped] } : {}),
		},
	}
}

/**
 * Strict restore of the `engine:journal` codec. Unknown documents/pages,
 * duplicates, malformed flags or a wrong version invalidate the component.
 */
export function readJournalComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): JournalState | null {
	if (component.typeId !== JOURNAL_COMPONENT_ID || component.version !== JOURNAL_COMPONENT_VERSION) return null
	if (typeof component.data !== 'object' || component.data === null || Array.isArray(component.data)) return null
	const { pages, loreDropped } = component.data
	if (!Array.isArray(pages)) return null
	const seen = new Set<string>()
	const records: JournalPageRecord[] = []
	for (const raw of pages) {
		if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
		const entry = raw as Record<string, unknown>
		if (typeof entry.document !== 'string' || typeof entry.page !== 'string' || typeof entry.read !== 'boolean') return null
		if (!isJournalRegistryPage(entry.document, entry.page)) return null
		const key = pageKey(entry.document as JournalDocumentId, entry.page)
		if (seen.has(key)) return null
		seen.add(key)
		records.push({ document: entry.document as JournalDocumentId, page: entry.page, read: entry.read })
	}
	if (loreDropped !== undefined) {
		if (!Array.isArray(loreDropped) || loreDropped.some(value => typeof value !== 'string' || value.length === 0 || value.length > 64)) return null
		if (new Set(loreDropped).size !== loreDropped.length) return null
	}
	return {
		pages: sortPages(records),
		...(loreDropped !== undefined ? { loreDropped: [...(loreDropped as string[])] } : {}),
	}
}

export function validateJournalComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
	return readJournalComponent(component) !== null
}

/** Read the per-save component; `null` for saves written before this slice. */
export function journalStateFromSystems(systems: readonly ComponentState[]): JournalState | null {
	const component = systems.find(entry => entry.typeId === JOURNAL_COMPONENT_ID)
	return component ? readJournalComponent(component) : null
}

/** Replace (or append) the single `engine:journal` systems component. */
export function writeJournalStateToSystems(systems: readonly ComponentState[], state: JournalState): void {
	const component = journalComponent(state)
	const index = systems.findIndex(entry => entry.typeId === JOURNAL_COMPONENT_ID)
	if (index >= 0) (systems as ComponentState[])[index] = component
	else (systems as ComponentState[]).push(component)
}

/**
 * `items/journal/*.doPickUp` page-state effect. Guidebook lights the seven
 * starter pages (marked READ by this port's flash semantics); every other
 * journal page marks its own page FOUND. Non-journal items are unchanged, so
 * the caller can apply this unconditionally.
 */
export function applyJournalPickup(state: JournalState, item: Pick<ItemState, 'typeId' | 'components'>): JournalState {
	if (item.typeId === ITEM_IDS.guidebook) {
		let next = state
		for (const page of JOURNAL_GUIDEBOOK_PAGES) next = markRead(next, JOURNAL_DOCUMENT_IDS.adventurersGuide, page)
		return next
	}
	const ref = journalPageComponent(item)
	return ref ? markFound(state, ref.document, ref.page) : state
}
