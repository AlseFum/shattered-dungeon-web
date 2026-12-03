/*
 * Journal document pages — shared ids, item component and discovery events.
 *
 * Sources (pinned upstream commit):
 *   items/journal/DocumentPage.java   (page field, doPickUp -> findPage)
 *   items/journal/GuidePage.java      (Document.ADVENTURERS_GUIDE)
 *   items/journal/AlchemyPage.java    (Document.ALCHEMY_GUIDE)
 *   items/journal/RegionLorePage.java (five region documents)
 *   items/journal/Guidebook.java      (doPickUp finds the first seven pages)
 *   journal/Document.java             (page names, documents, GUIDE_* constants)
 *
 * Upstream keeps page state in the process-global `Document` enum. This port
 * stores FOUND/READ per save in the `engine:journal` codec (journal-state.ts)
 * and still emits the pickup as a domain event so the browser Journal profile
 * can keep its cross-run discovery display. This module is dependency-free
 * domain data: no Vue, no DOM.
 */
import type { DomainEvent, ItemState, JsonObject } from './contracts'
import { ITEM_IDS } from './content-ids'

/** `content:journal-page`: the `DocumentPage.page` Bundle field. */
export const JOURNAL_PAGE_COMPONENT_ID = 'content:journal-page'

/** `journal/Document.java` enum names (message keys use the same lowercase form). */
export const JOURNAL_DOCUMENT_IDS = {
	adventurersGuide: 'adventurers_guide',
	alchemyGuide: 'alchemy_guide',
	intros: 'intros',
	sewersGuard: 'sewers_guard',
	prisonWarden: 'prison_warden',
	cavesExplorer: 'caves_explorer',
	cityWarlock: 'city_warlock',
	hallsKing: 'halls_king',
} as const
export type JournalDocumentId = (typeof JOURNAL_DOCUMENT_IDS)[keyof typeof JOURNAL_DOCUMENT_IDS]

export const JOURNAL_DOCUMENT_ID_LIST: readonly JournalDocumentId[] = Object.freeze([
	JOURNAL_DOCUMENT_IDS.adventurersGuide,
	JOURNAL_DOCUMENT_IDS.alchemyGuide,
	JOURNAL_DOCUMENT_IDS.intros,
	JOURNAL_DOCUMENT_IDS.sewersGuard,
	JOURNAL_DOCUMENT_IDS.prisonWarden,
	JOURNAL_DOCUMENT_IDS.cavesExplorer,
	JOURNAL_DOCUMENT_IDS.cityWarlock,
	JOURNAL_DOCUMENT_IDS.hallsKing,
])

/** `RegionLorePage.pageForDoc` — the five lore documents with an item variant. */
export const REGION_LORE_DOCUMENTS: readonly JournalDocumentId[] = Object.freeze([
	JOURNAL_DOCUMENT_IDS.sewersGuard,
	JOURNAL_DOCUMENT_IDS.prisonWarden,
	JOURNAL_DOCUMENT_IDS.cavesExplorer,
	JOURNAL_DOCUMENT_IDS.cityWarlock,
	JOURNAL_DOCUMENT_IDS.hallsKing,
])

/** `Document.GUIDE_*` page names, in `Document`'s page-map order. */
export const GUIDE_PAGE_NAMES = Object.freeze({
	intro: 'Intro',
	examining: 'Examining',
	surpriseAttacks: 'Surprise_Attacks',
	identifying: 'Identifying',
	food: 'Food',
	alchemy: 'Alchemy',
	dieing: 'Dieing',
	searching: 'Searching',
	strength: 'Strength',
	upgrades: 'Upgrades',
	looting: 'Looting',
	levelling: 'Levelling',
	positioning: 'Positioning',
	magic: 'Magic',
})

/**
 * `Guidebook.doPickUp` findPage() calls, in upstream order. These map to the
 * existing story-content ids (`guide:intro`, `guide:examining`, ...).
 */
export const GUIDEBOOK_PAGE_IDS: readonly string[] = Object.freeze([
	'guide:intro',
	'guide:examining',
	'guide:surprise_attacks',
	'guide:identifying',
	'guide:food',
	'guide:alchemy',
	'guide:dieing',
])

const JOURNAL_PAGE_ITEM_DOCUMENT: Readonly<Record<string, JournalDocumentId | null>> = Object.freeze({
	[ITEM_IDS.guidePage]: JOURNAL_DOCUMENT_IDS.adventurersGuide,
	[ITEM_IDS.alchPage]: JOURNAL_DOCUMENT_IDS.alchemyGuide,
	[ITEM_IDS.regionLorePage]: null,
})

export interface JournalPageRef {
	readonly document: JournalDocumentId
	readonly page: string
}

export function isJournalDocument(value: unknown): value is JournalDocumentId {
	return typeof value === 'string' && (JOURNAL_DOCUMENT_ID_LIST as readonly string[]).includes(value)
}

/** True for `DocumentPage` subclasses (guide/alchemy/region lore pages). */
export function isJournalPageItem(typeId: string): boolean {
	return Object.prototype.hasOwnProperty.call(JOURNAL_PAGE_ITEM_DOCUMENT, typeId)
}

/** `DocumentPage` constructor rule: document must match the item subclass. */
export function isJournalPageForItem(typeId: string, ref: JournalPageRef): boolean {
	if (!isJournalPageItem(typeId) || !isJournalDocument(ref.document)) return false
	if (typeof ref.page !== 'string' || ref.page.length === 0 || ref.page.length > 64) return false
	const expected = JOURNAL_PAGE_ITEM_DOCUMENT[typeId]
	if (expected != null && ref.document !== expected) return false
	return expected === null ? (REGION_LORE_DOCUMENTS as readonly string[]).includes(ref.document) : true
}

/** Read the `content:journal-page` component (invalid/missing data returns null). */
export function journalPageComponent(item: Pick<ItemState, 'components'>): JournalPageRef | null {
	const component = item.components.find(entry => entry.typeId === JOURNAL_PAGE_COMPONENT_ID)
	if (!component) return null
	const document = component.data.document
	const page = component.data.page
	if (!isJournalDocument(document) || typeof page !== 'string' || page.length === 0) return null
	return { document, page }
}

/**
 * Port page id for a document page. Guide pages reuse the existing story ids
 * (`guide:<page>`); the alchemy guide uses `alchemy:<page>` (WndJournal's
 * AlchemyTab reads those story pages), and region documents use
 * `<document>:<page>`.
 */
export function storyPageIdForJournalPage(document: JournalDocumentId, page: string): string {
	const normalized = page.toLowerCase()
	if (document === JOURNAL_DOCUMENT_IDS.adventurersGuide) return `guide:${normalized}`
	if (document === JOURNAL_DOCUMENT_IDS.alchemyGuide) return `alchemy:${normalized}`
	if (document === JOURNAL_DOCUMENT_IDS.intros) return `intro:${normalized}`
	return `${document}:${normalized}`
}

/**
 * Domain event data emitted when a journal item enters the hero's inventory.
 * `Guidebook.doPickUp` lights all seven starter pages at once; a single
 * `DocumentPage` lights its own page. `null` for every other item.
 */
export function journalDiscoveryEvent(item: ItemState): JsonObject | null {
	if (item.typeId === ITEM_IDS.guidebook) {
		return {
			action: 'journal-document',
			document: JOURNAL_DOCUMENT_IDS.adventurersGuide,
			pageIds: [...GUIDEBOOK_PAGE_IDS],
			source: item.typeId,
			itemId: item.id,
		}
	}
	const ref = journalPageComponent(item)
	if (!ref) return null
	return {
		action: 'journal-page',
		document: ref.document,
		pageId: storyPageIdForJournalPage(ref.document, ref.page),
		source: item.typeId,
		itemId: item.id,
	}
}

/**
 * Reverse of `storyPageIdForJournalPage`: the registered page for a Journal
 * story id (`guide:intro`, `alchemy:potions`, `sewers_guard:new_position`).
 * Returns null for intro pages and unknown ids.
 */
export function journalPageRefForStoryId(
  pageId: string,
  documents: readonly { readonly document: JournalDocumentId; readonly pages: readonly string[] }[],
): { readonly document: JournalDocumentId; readonly page: string } | null {
  for (const entry of documents) {
    for (const page of entry.pages) {
      if (storyPageIdForJournalPage(entry.document, page) === pageId) return { document: entry.document, page }
    }
  }
  return null
}

/**
 * Profile ids stored by the existing Journal UI. `guide-content.ts` uses bare
 * ids (`intro`, `searching`, ...) while story-content uses `guide:` prefixes;
 * stripping keeps `discoveredPages` meaningful for both views. Alchemy guide
 * ids (`alchemy:potions`) and region lore ids (`sewers_guard:lost`) are already
 * story ids and pass through unchanged, which is what `JournalTabs` looks up.
 */
export function journalProfilePageId(pageId: string): string {
	return pageId.startsWith('guide:') ? pageId.slice('guide:'.length) : pageId
}

/**
 * Profile page ids for the per-save `engine:journal` FOUND/READ records
 * (`journal-state.ts`). Upstream `Document` page state is install-wide, so a
 * loaded run must light every page its save knows. Duplicates collapse and the
 * upstream document/page order is preserved.
 */
export function journalProfilePageIds(pages: readonly { readonly document: JournalDocumentId; readonly page: string }[]): string[] {
	const ids: string[] = []
	const seen = new Set<string>()
	for (const ref of pages) {
		const id = journalProfilePageId(storyPageIdForJournalPage(ref.document, ref.page))
		if (seen.has(id)) continue
		seen.add(id)
		ids.push(id)
	}
	return ids
}

/**
 * Pure consumer used by GameApp: turn the session's domain-event stream into
 * profile page ids. Unknown/malformed events are ignored, duplicates collapse.
 */
export function journalDiscoveryPages(events: readonly DomainEvent[]): string[] {
	const pages: string[] = []
	const seen = new Set<string>()
	const add = (pageId: unknown): void => {
		if (typeof pageId !== 'string' || pageId.length === 0) return
		const id = journalProfilePageId(pageId)
		if (seen.has(id)) return
		seen.add(id)
		pages.push(id)
	}
	for (const event of events) {
		if (event.type !== 'item') continue
		const action = event.data.action
		if (action === 'journal-document') {
			const ids = event.data.pageIds
			if (Array.isArray(ids)) for (const pageId of ids) add(pageId)
		} else if (action === 'journal-page') {
			add(event.data.pageId)
		}
	}
	return pages
}
