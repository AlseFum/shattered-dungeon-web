/*
 * Per-save `journal/Notes.java` landmark records.
 *
 * Sources (pinned upstream commit):
 *   journal/Notes.java                  (Landmark enum, LandmarkRecord,
 *                                        depth/order/title/desc, add/remove,
 *                                        sort, contains, save bundle)
 *   actors/hero/Hero.java               (`checkVisibleMobs`: mobs + blobs)
 *   scenes/GameScene.java               (floor-feeling landmarks)
 *   scenes/InterlevelScene.java         (`Notes.add(LOST_PACK)`)
 *   items/LostBackpack.java             (`Notes.remove(LOST_PACK)`)
 *   actors/blobs/Alchemy.java           (ALCHEMY)
 *   actors/blobs/SacrificialFire.java   (SACRIFICIAL_FIRE + remove)
 *   actors/blobs/WaterOfHealth.java / WaterOfAwareness.java
 *   levels/rooms/special/WeakFloorRoom.java (DISTANT_WELL)
 *   actors/mobs/npcs/*, actors/mobs/Statue.java, DemonSpawner.java
 *
 * The browser profile has no install-wide Journal file yet, so the upstream
 * per-save `Notes.records` list lives in one versioned `engine:notes` systems
 * component, exactly like `engine:journal` does for `Document` page states.
 *
 * Slice boundary: the 14 landmarks this batch can discover. Floor feelings
 * (CHASM/WATER/GRASS/DARK/LARGE/TRAPS/SECRETS), GARDEN and BEACON_LOCATION are
 * not registered.
 *
 * Custom notes (`Notes.CustomRecord`, `ui/CustomNoteButton.java`) live in the
 * same component (codec v2). Codec v1 only carried landmark records; it is
 * still read so old saves keep their journal, and always written back as v2.
 *
 * Ordering: upstream `Notes.add` sorts `records` by `Record.order()` ascending
 * and `WndJournal.NotesTab` walks `depth = Statistics.deepestFloor..1`, then
 * `Notes.getRecords(depth)` (also `order` ascending). The persisted landmark
 * list here is already in display order: depth deep->shallow, then upstream
 * enum order. Custom notes follow the requested custom-journal order: depth
 * deep->shallow (`CustomRecord.depth()` is the DEPTH type's floor, 0 for the
 * other types), then upstream order (`2000 + ID`, i.e. ID ascending).
 */
import type { ComponentState, ContentId, ItemId, JsonObject, MapState, MobState, WorldState } from './contracts'
import { Terrain } from './terrain'

export const NOTES_COMPONENT_ID = 'engine:notes' as const
/** Custom-note codec. v1 saves (landmarks only) are migrated on read. */
export const NOTES_COMPONENT_VERSION = 2 as const
export const NOTES_COMPONENT_VERSION_LANDMARKS_ONLY = 1 as const

/** `Notes.customRecordLimit()`. */
export const CUSTOM_NOTE_LIMIT = 5
/** `Notes.CustomRecord` title `WndTextInput` maxLength (`50`). */
export const CUSTOM_NOTE_TITLE_MAX = 50
/** `Notes.CustomRecord` body `WndTextInput` maxLength (`500`). */
export const CUSTOM_NOTE_BODY_MAX = 500

/**
 * Exact upstream `Notes.Landmark` ordinals for the registered slice. Gaps are
 * the unregistered enum members (feelings 0..6, GARDEN 9, BEACON_LOCATION 16).
 */
export const LANDMARK_ORDER = Object.freeze({
	SHOP: 7,
	ALCHEMY: 8,
	DISTANT_WELL: 10,
	WELL_OF_HEALTH: 11,
	WELL_OF_AWARENESS: 12,
	SACRIFICIAL_FIRE: 13,
	STATUE: 14,
	LOST_PACK: 15,
	GHOST: 17,
	RAT_KING: 18,
	WANDMAKER: 19,
	TROLL: 20,
	IMP: 21,
	DEMON_SPAWNER: 22,
} as const)

export type Landmark = keyof typeof LANDMARK_ORDER

/** Registered landmarks in upstream enum order. */
export const LANDMARKS: readonly Landmark[] = Object.freeze(Object.keys(LANDMARK_ORDER) as Landmark[])

const LANDMARK_TITLE_KEYS: Readonly<Record<Landmark, string>> = Object.freeze({
	SHOP: 'journal.notes$landmark.shop',
	ALCHEMY: 'journal.notes$landmark.alchemy',
	DISTANT_WELL: 'journal.notes$landmark.distant_well',
	WELL_OF_HEALTH: 'journal.notes$landmark.well_of_health',
	WELL_OF_AWARENESS: 'journal.notes$landmark.well_of_awareness',
	SACRIFICIAL_FIRE: 'journal.notes$landmark.sacrificial_fire',
	STATUE: 'journal.notes$landmark.statue',
	// `LandmarkRecord.title()` special-cases these two to the item name.
	LOST_PACK: 'items.lostbackpack.name',
	GHOST: 'journal.notes$landmark.ghost',
	RAT_KING: 'journal.notes$landmark.rat_king',
	WANDMAKER: 'journal.notes$landmark.wandmaker',
	TROLL: 'journal.notes$landmark.troll',
	IMP: 'journal.notes$landmark.imp',
	DEMON_SPAWNER: 'journal.notes$landmark.demon_spawner',
})

const LANDMARK_DESCRIPTION_KEYS: Readonly<Record<Exclude<Landmark, 'SHOP'>, string>> = Object.freeze({
	ALCHEMY: 'levels.level.alchemy_desc',
	DISTANT_WELL: 'levels.rooms.special.weakfloorroom$hiddenwell.desc',
	WELL_OF_HEALTH: 'actors.blobs.waterofhealth.desc',
	WELL_OF_AWARENESS: 'actors.blobs.waterofawareness.desc',
	SACRIFICIAL_FIRE: 'actors.blobs.sacrificialfire.desc',
	STATUE: 'actors.mobs.statue.desc',
	LOST_PACK: 'items.lostbackpack.desc',
	GHOST: 'actors.mobs.npcs.ghost.desc',
	// Upstream calls `new RatKing().description()`, whose text varies with holiday
	// and crown state. The stable base description is used until that hook exists.
	RAT_KING: 'actors.mobs.npcs.ratking.desc',
	WANDMAKER: 'actors.mobs.npcs.wandmaker.desc',
	TROLL: 'actors.mobs.npcs.blacksmith.desc',
	IMP: 'actors.mobs.npcs.imp.desc',
	DEMON_SPAWNER: 'actors.mobs.demonspawner.desc',
})

/** `LandmarkRecord.title()` message key. */
export function landmarkTitleKey(landmark: Landmark): string {
	return LANDMARK_TITLE_KEYS[landmark]
}

/**
 * `LandmarkRecord.desc()` message key. Depth 20 is the ImpShopkeeper shop, the
 * only depth-sensitive landmark description upstream.
 */
export function landmarkDescriptionKey(landmark: Landmark, depth: number): string {
	if (landmark === 'SHOP') {
		return depth === 20 ? 'actors.mobs.npcs.impshopkeeper.desc' : 'actors.mobs.npcs.shopkeeper.desc'
	}
	return LANDMARK_DESCRIPTION_KEYS[landmark]
}

export interface LandmarkRecord {
	readonly landmark: Landmark
	readonly depth: number
}

/** `Notes.CustomType` order. */
export const CUSTOM_TYPES = Object.freeze(['TEXT', 'DEPTH', 'ITEM_TYPE', 'SPECIFIC_ITEM'] as const)
export type CustomType = (typeof CUSTOM_TYPES)[number]

/**
 * `Notes.CustomRecord` for the Web slice.
 *
 * Upstream stores `type`, `depth` (deprecated: only `CustomRecord.depth()` for
 * DEPTH), `itemClass` and `title`/`body`; the live `Item.customNoteID` links a
 * SPECIFIC_ITEM record to one item instance. The port carries the stable content
 * id (`itemTypeId`) plus, for SPECIFIC_ITEM, the item id it was created from.
 * A note survives the item being lost, so `itemId` is a reference, not a live
 * invariant.
 */
export interface CustomNoteRecord {
	readonly id: number
	readonly type: CustomType
	/** DEPTH notes only; `CustomRecord.depth()` is 0 for every other type. */
	readonly depth?: number
	readonly itemTypeId?: ContentId
	readonly itemId?: ItemId
	readonly title: string
	readonly body: string
}

export interface NotesState {
	/** Display order: depth deep->shallow, then upstream enum order. */
	readonly records: readonly LandmarkRecord[]
	/** Display order: depth deep->shallow, then ID (upstream `order()`) ascending. */
	readonly customRecords: readonly CustomNoteRecord[]
	/** Upstream `Notes.nextCustomID`; monotonic, never rolled back by remove. */
	readonly nextCustomId: number
}

export function emptyNotesState(): NotesState {
	return { records: [], customRecords: [], nextCustomId: 0 }
}

export function isLandmark(value: unknown): value is Landmark {
	return typeof value === 'string' && Object.hasOwn(LANDMARK_ORDER, value)
}

export function sortNotes(records: readonly LandmarkRecord[]): LandmarkRecord[] {
	return [...records].sort((a, b) => {
		if (a.depth !== b.depth) return b.depth - a.depth
		return LANDMARK_ORDER[a.landmark] - LANDMARK_ORDER[b.landmark]
	})
}

export function containsLandmark(state: NotesState, landmark: Landmark, depth: number): boolean {
	return state.records.some(record => record.landmark === landmark && record.depth === depth)
}

/** `Notes.add(landmark, depth)`: idempotent on (landmark, depth). */
export function addLandmark(state: NotesState, landmark: Landmark, depth: number): NotesState {
	if (containsLandmark(state, landmark, depth)) return state
	return { ...state, records: sortNotes([...state.records, { landmark, depth }]) }
}

/** `Notes.remove(landmark, depth)`: no-op when the record is absent. */
export function removeLandmark(state: NotesState, landmark: Landmark, depth: number): NotesState {
	if (!containsLandmark(state, landmark, depth)) return state
	return { ...state, records: state.records.filter(record => record.landmark !== landmark || record.depth !== depth) }
}

/* ----------------------------- Custom notes ----------------------------- */

export function isCustomType(value: unknown): value is CustomType {
	return typeof value === 'string' && (CUSTOM_TYPES as readonly string[]).includes(value)
}

/** `CustomRecord.depth()`: the DEPTH type's floor, otherwise 0. */
export function customNoteDepth(record: CustomNoteRecord): number {
	return record.type === 'DEPTH' ? record.depth ?? 0 : 0
}

/** Depth deep->shallow, then upstream `order()` (`2000 + ID`) ascending. */
export function sortCustomNotes(records: readonly CustomNoteRecord[]): CustomNoteRecord[] {
	return [...records].sort((a, b) => customNoteDepth(b) - customNoteDepth(a) || a.id - b.id)
}

export function findCustomNote(state: NotesState, id: number): CustomNoteRecord | null {
	return state.customRecords.find(record => record.id === id) ?? null
}

/** `Notes.customRecordLimit()` check used by `CustomNoteButton.onClick`. */
export function customNoteLimitReached(state: NotesState): boolean {
	return state.customRecords.length >= CUSTOM_NOTE_LIMIT
}

/**
 * Text limits from `CustomNoteButton`: title `WndTextInput` maxLength 50 and a
 * non-empty confirmation text; body maxLength 500 and may stay empty (upstream
 * creates the note with `""` and edits the body later).
 */
export function validateCustomNoteText(title: unknown, body: unknown): string | null {
	if (typeof title !== 'string') return '笔记标题必须是文本'
	if (title.length === 0) return '笔记标题不能为空'
	if (title.length > CUSTOM_NOTE_TITLE_MAX) return `笔记标题不能超过 ${CUSTOM_NOTE_TITLE_MAX} 个字符`
	if (typeof body !== 'string') return '笔记正文必须是文本'
	if (body.length > CUSTOM_NOTE_BODY_MAX) return `笔记正文不能超过 ${CUSTOM_NOTE_BODY_MAX} 个字符`
	return null
}

export interface CustomNoteDraft {
	readonly title: string
	readonly body: string
	/** DEPTH note floor (`Notes.CustomRecord(int depth, ...)`). */
	readonly depth?: number
	/** ITEM_TYPE / SPECIFIC_ITEM class link (`Notes.CustomRecord(Class itemCls, ...)`). */
	readonly itemTypeId?: ContentId
	/** SPECIFIC_ITEM instance link (`Notes.CustomRecord(Item item, ...)`). */
	readonly itemId?: ItemId
}

/** The `CustomRecord` constructor the supplied links select. */
export function customNoteTypeFor(draft: Pick<CustomNoteDraft, 'depth' | 'itemId' | 'itemTypeId'>): CustomType {
	if (draft.itemId !== undefined) return 'SPECIFIC_ITEM'
	if (draft.itemTypeId !== undefined) return 'ITEM_TYPE'
	if (draft.depth !== undefined) return 'DEPTH'
	return 'TEXT'
}

export type CustomNoteMutation =
	| { readonly ok: true; readonly state: NotesState; readonly record: CustomNoteRecord }
	| { readonly ok: false; readonly message: string }

function customNoteFailure(message: string): CustomNoteMutation {
	return { ok: false, message }
}

/**
 * `Notes.add(CustomRecord)`: `assignID()` then append and sort. The limit and
 * the item-link uniqueness checks mirror `CustomNoteButton`'s pre-checks
 * (`records.size >= limit`, `findCustomRecord(itemClass|ID) == null`), so a
 * rejected note never consumes an id.
 */
export function addCustomNote(state: NotesState, draft: CustomNoteDraft): CustomNoteMutation {
	const textError = validateCustomNoteText(draft.title, draft.body)
	if (textError !== null) return customNoteFailure(textError)
	const type = customNoteTypeFor(draft)
	if (type === 'DEPTH') {
		if (!Number.isSafeInteger(draft.depth) || (draft.depth as number) < 1 || (draft.depth as number) > 26) return customNoteFailure('笔记楼层必须在 1..26 之间')
	} else if (draft.depth !== undefined) {
		return customNoteFailure('只有楼层笔记可以指定楼层')
	}
	if (type === 'ITEM_TYPE' || type === 'SPECIFIC_ITEM') {
		if (typeof draft.itemTypeId !== 'string' || draft.itemTypeId.length === 0) return customNoteFailure('物品笔记需要物品类型')
	} else if (draft.itemTypeId !== undefined) {
		return customNoteFailure('只有物品笔记可以指定物品类型')
	}
	if (type === 'SPECIFIC_ITEM' && (typeof draft.itemId !== 'string' || draft.itemId.length === 0)) {
		return customNoteFailure('单件物品笔记需要物品 id')
	}
	if (type !== 'SPECIFIC_ITEM' && draft.itemId !== undefined) {
		return customNoteFailure('只有单件物品笔记可以指定物品 id')
	}
	if (customNoteLimitReached(state)) return customNoteFailure(`自定义笔记已达上限（${CUSTOM_NOTE_LIMIT} 条）`)
	if (type === 'ITEM_TYPE' && state.customRecords.some(record => record.type === 'ITEM_TYPE' && record.itemTypeId === draft.itemTypeId)) {
		return customNoteFailure('该物品类型已经有笔记')
	}
	if (type === 'SPECIFIC_ITEM' && state.customRecords.some(record => record.type === 'SPECIFIC_ITEM' && record.itemId === draft.itemId)) {
		return customNoteFailure('该物品已经有笔记')
	}
	const id = state.nextCustomId
	const record: CustomNoteRecord = {
		id,
		type,
		...(type === 'DEPTH' ? { depth: draft.depth } : {}),
		...(type === 'ITEM_TYPE' || type === 'SPECIFIC_ITEM' ? { itemTypeId: draft.itemTypeId } : {}),
		...(type === 'SPECIFIC_ITEM' ? { itemId: draft.itemId } : {}),
		title: draft.title,
		body: draft.body,
	}
	return {
		ok: true,
		record,
		state: {
			...state,
			customRecords: sortCustomNotes([...state.customRecords, record]),
			nextCustomId: id + 1,
		},
	}
}

/** `CustomRecord.editText(title, desc)`: edits both strings, keeps identity. */
export function editCustomNote(state: NotesState, id: number, title: string, body: string): CustomNoteMutation {
	const existing = findCustomNote(state, id)
	if (existing === null) return customNoteFailure(`没有 ID 为 ${id} 的自定义笔记`)
	const textError = validateCustomNoteText(title, body)
	if (textError !== null) return customNoteFailure(textError)
	const record: CustomNoteRecord = { ...existing, title, body }
	return {
		ok: true,
		record,
		state: { ...state, customRecords: state.customRecords.map(entry => entry.id === id ? record : entry) },
	}
}

/** `Notes.remove(CustomRecord)`: no-op id is an explicit error for commands. */
export function removeCustomNote(state: NotesState, id: number): CustomNoteMutation {
	const existing = findCustomNote(state, id)
	if (existing === null) return customNoteFailure(`没有 ID 为 ${id} 的自定义笔记`)
	return { ok: true, record: existing, state: { ...state, customRecords: state.customRecords.filter(entry => entry.id !== id) } }
}

/* -------------------------------- Codec -------------------------------- */

function landmarkData(record: LandmarkRecord): JsonObject {
	return { landmark: record.landmark, depth: record.depth }
}

function customNoteData(record: CustomNoteRecord): JsonObject {
	return {
		id: record.id,
		type: record.type,
		...(record.depth !== undefined ? { depth: record.depth } : {}),
		...(record.itemTypeId !== undefined ? { itemTypeId: record.itemTypeId } : {}),
		...(record.itemId !== undefined ? { itemId: record.itemId } : {}),
		title: record.title,
		body: record.body,
	}
}

/** The `engine:notes` codec body. Records are written in display order. */
export function notesComponent(state: NotesState): ComponentState {
	return {
		typeId: NOTES_COMPONENT_ID,
		version: NOTES_COMPONENT_VERSION,
		data: {
			records: sortNotes(state.records).map(landmarkData),
			customRecords: sortCustomNotes(state.customRecords).map(customNoteData),
			nextCustomId: state.nextCustomId,
		},
	}
}

function readLandmarkRecords(records: unknown): LandmarkRecord[] | null {
	if (!Array.isArray(records)) return null
	const seen = new Set<string>()
	const parsed: LandmarkRecord[] = []
	for (const raw of records) {
		if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
		const entry = raw as Record<string, unknown>
		if (!isLandmark(entry.landmark)) return null
		if (!Number.isSafeInteger(entry.depth) || Number(entry.depth) < 1 || Number(entry.depth) > 26) return null
		const key = `${entry.landmark}:${entry.depth}`
		if (seen.has(key)) return null
		seen.add(key)
		parsed.push({ landmark: entry.landmark, depth: Number(entry.depth) })
	}
	return sortNotes(parsed)
}

function readCustomNoteRecord(raw: unknown): CustomNoteRecord | null {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
	const entry = raw as Record<string, unknown>
	if (!isCustomType(entry.type)) return null
	if (!Number.isSafeInteger(entry.id) || Number(entry.id) < 0) return null
	const textError = validateCustomNoteText(entry.title, entry.body)
	if (textError !== null) return null
	const type = entry.type
	if (type === 'DEPTH') {
		if (!Number.isSafeInteger(entry.depth) || Number(entry.depth) < 1 || Number(entry.depth) > 26) return null
	} else if (entry.depth !== undefined) return null
	if (type === 'ITEM_TYPE' || type === 'SPECIFIC_ITEM') {
		if (typeof entry.itemTypeId !== 'string' || entry.itemTypeId.length === 0) return null
	} else if (entry.itemTypeId !== undefined) return null
	if (entry.itemId !== undefined && (typeof entry.itemId !== 'string' || entry.itemId.length === 0)) return null
	if (entry.itemId !== undefined && type !== 'SPECIFIC_ITEM') return null
	return {
		id: Number(entry.id),
		type,
		...(type === 'DEPTH' ? { depth: Number(entry.depth) } : {}),
		...(type === 'ITEM_TYPE' || type === 'SPECIFIC_ITEM' ? { itemTypeId: entry.itemTypeId as ContentId } : {}),
		...(type === 'SPECIFIC_ITEM' && entry.itemId !== undefined ? { itemId: entry.itemId as ItemId } : {}),
		title: entry.title as string,
		body: entry.body as string,
	}
}

function readCustomNotes(raw: unknown, nextCustomId: unknown): { customRecords: CustomNoteRecord[]; nextCustomId: number } | null {
	if (!Array.isArray(raw) || raw.length > CUSTOM_NOTE_LIMIT) return null
	const parsed: CustomNoteRecord[] = []
	const ids = new Set<number>()
	const itemTypes = new Set<string>()
	const itemIds = new Set<string>()
	for (const value of raw) {
		const record = readCustomNoteRecord(value)
		if (record === null || ids.has(record.id)) return null
		ids.add(record.id)
		if (record.type === 'ITEM_TYPE') {
			if (itemTypes.has(record.itemTypeId!)) return null
			itemTypes.add(record.itemTypeId!)
		}
		if (record.type === 'SPECIFIC_ITEM' && record.itemId !== undefined) {
			if (itemIds.has(record.itemId)) return null
			itemIds.add(record.itemId)
		}
		parsed.push(record)
	}
	if (!Number.isSafeInteger(nextCustomId) || Number(nextCustomId) < 0) return null
	// `nextCustomID` must be able to assign a fresh id after every stored record.
	for (const id of ids) if (Number(nextCustomId) <= id) return null
	return { customRecords: sortCustomNotes(parsed), nextCustomId: Number(nextCustomId) }
}

/**
 * Strict restore of the `engine:notes` codec: unknown landmarks, non-integer or
 * out-of-range depths, duplicates, malformed records or a wrong version
 * invalidate the whole component. Version 1 (landmarks only) restores with an
 * empty custom-note list and `nextCustomId = 0`; it is written back as v2.
 */
export function readNotesComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): NotesState | null {
	if (component.typeId !== NOTES_COMPONENT_ID) return null
	if (typeof component.data !== 'object' || component.data === null || Array.isArray(component.data)) return null
	const records = readLandmarkRecords(component.data.records)
	if (records === null) return null
	if (component.version === NOTES_COMPONENT_VERSION_LANDMARKS_ONLY) {
		return { records, customRecords: [], nextCustomId: 0 }
	}
	if (component.version !== NOTES_COMPONENT_VERSION) return null
	const custom = readCustomNotes(component.data.customRecords, component.data.nextCustomId)
	if (custom === null) return null
	return { records, customRecords: custom.customRecords, nextCustomId: custom.nextCustomId }
}

export function validateNotesComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
	return readNotesComponent(component) !== null
}

/** Read the per-save component; `null` for saves written before this slice. */
export function notesStateFromSystems(systems: readonly ComponentState[]): NotesState | null {
	const component = systems.find(entry => entry.typeId === NOTES_COMPONENT_ID)
	return component ? readNotesComponent(component) : null
}

/** Replace (or append) the single `engine:notes` systems component. */
export function writeNotesStateToSystems(systems: readonly ComponentState[], state: NotesState): void {
	const component = notesComponent(state)
	const index = systems.findIndex(entry => entry.typeId === NOTES_COMPONENT_ID)
	if (index >= 0) (systems as ComponentState[])[index] = component
	else (systems as ComponentState[]).push(component)
}

/** Engine helper: add one landmark record to a world's systems component. */
export function addLandmarkToSystems(systems: readonly ComponentState[], landmark: Landmark, depth: number): boolean {
	const current = notesStateFromSystems(systems) ?? emptyNotesState()
	const next = addLandmark(current, landmark, depth)
	if (next === current) return false
	writeNotesStateToSystems(systems, next)
	return true
}

/** Engine helper: remove one landmark record from a world's systems component. */
export function removeLandmarkFromSystems(systems: readonly ComponentState[], landmark: Landmark, depth: number): boolean {
	const current = notesStateFromSystems(systems)
	if (current === null) return false
	const next = removeLandmark(current, landmark, depth)
	if (next === current) return false
	writeNotesStateToSystems(systems, next)
	return true
}

/** Engine `note-add` wiring; pure rules stay in `addCustomNote`. */
export function addCustomNoteToSystems(systems: readonly ComponentState[], draft: CustomNoteDraft): CustomNoteMutation {
	const current = notesStateFromSystems(systems) ?? emptyNotesState()
	const result = addCustomNote(current, draft)
	if (result.ok) writeNotesStateToSystems(systems, result.state)
	return result
}

/** Engine `note-edit` wiring. */
export function editCustomNoteInSystems(systems: readonly ComponentState[], id: number, title: string, body: string): CustomNoteMutation {
	const current = notesStateFromSystems(systems) ?? emptyNotesState()
	const result = editCustomNote(current, id, title, body)
	if (result.ok) writeNotesStateToSystems(systems, result.state)
	return result
}

/** Engine `note-remove` wiring. */
export function removeCustomNoteFromSystems(systems: readonly ComponentState[], id: number): CustomNoteMutation {
	const current = notesStateFromSystems(systems) ?? emptyNotesState()
	const result = removeCustomNote(current, id)
	if (result.ok) writeNotesStateToSystems(systems, result.state)
	return result
}

/**
 * `Mob.landmark()` for the registered slice. `Statue.landmark()` returns STATUE
 * only for `levelGenStatue`; the port's level-generated statue is exactly the
 * `mob:statue` / `mob:armored-statue` spawned by `StatueRoom`, so decorative
 * `Terrain.STATUE` is deliberately not treated as a landmark.
 *
 * Quest gating that upstream performs inside `Blacksmith.landmark()` /
 * `Imp.landmark()` is not applied here; those NPCs are deactivated on quest
 * completion, which also stops future discovery.
 */
export function landmarkForMob(typeId: string, depth: number): Landmark | null {
	switch (typeId) {
		case 'mob:shopkeeper':
		case 'mob:imp-shopkeeper':
			return 'SHOP'
		case 'mob:sad-ghost':
			return 'GHOST'
		case 'mob:rat-king':
			// `RatKing.landmark()` returns RAT_KING only on depth 5.
			return depth === 5 ? 'RAT_KING' : null
		case 'mob:wandmaker':
			return 'WANDMAKER'
		case 'mob:blacksmith':
			return 'TROLL'
		case 'mob:imp':
			return 'IMP'
		case 'mob:demon-spawner':
			return 'DEMON_SPAWNER'
		case 'mob:statue':
		case 'mob:armored-statue':
			return 'STATUE'
		default:
			return null
	}
}

/**
 * `Hero.checkVisibleMobs` landmark half for the port's terrain/custom-tile
 * world model:
 *  - ALCHEMY terrain (upstream `Alchemy` blob is always visible and sits on the
 *    ALCHEMY cell; the terrain is the engine's authoritative marker);
 *  - wells, by `well-health` / `well-awareness` custom tiles (upstream
 *    WaterOfHealth / WaterOfAwareness blobs), and the WeakFloorRoom
 *    `weak-floor` custom tile (upstream HiddenWell + WellID blob);
 *  - a sacrificial fire hazard with any positive, visible cell;
 *  - STATUE terrain in a floor that still has its level-generated statue mob;
 *  - landmark mobs in `heroFov`.
 *
 * Only cells currently in `heroFov` count. The result is deduplicated and
 * returned in upstream enum order.
 */
export function discoverVisibleLandmarks(world: Pick<WorldState, 'mobs'>, map: MapState): Landmark[] {
	const found = new Set<Landmark>()
	const fov = map.heroFov
	// Upstream STATUE comes from a level-generated `Statue` mob (`levelGenStatue`),
	// not from decorative `Terrain.STATUE`. The port's StatueRoom carries both the
	// mob and a decorative statue line, so the terrain counts only while a living
	// level-generated statue exists on this floor. Other rooms with decorative
	// statues (Treasury/ToxicGas/Armory/Sacrifice) have no such mob and cannot
	// produce a false landmark.
	const levelGenStatue = world.mobs.some(mob => mob.active && mob.hp > 0 && mob.levelId === map.id
		&& (mob.typeId === 'mob:statue' || mob.typeId === 'mob:armored-statue'))

	for (let cell = 0; cell < fov.length; cell++) {
		if (!fov[cell]) continue
		const terrain = map.terrain[cell]
		if (terrain === Terrain.ALCHEMY) found.add('ALCHEMY')
		else if (levelGenStatue && (terrain === Terrain.STATUE || terrain === Terrain.STATUE_SP)) found.add('STATUE')
	}

	// `Level.customTiles` are persisted inside the generation component; the
	// engine's well interaction reads the same channel (see engine-inventory).
	const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
	const customTiles = generation && Array.isArray(generation.data.customTiles)
		? generation.data.customTiles as readonly Record<string, unknown>[]
		: []
	for (const tile of customTiles) {
		if (typeof tile !== 'object' || tile === null) continue
		if (!Number.isSafeInteger(tile.left) || !Number.isSafeInteger(tile.top)) continue
		const left = Number(tile.left)
		const top = Number(tile.top)
		if (left < 0 || top < 0 || left >= map.width || top >= map.height) continue
		const cell = left + top * map.width
		if (!fov[cell]) continue
		if (tile.kind === 'well-health') found.add('WELL_OF_HEALTH')
		else if (tile.kind === 'well-awareness') found.add('WELL_OF_AWARENESS')
		else if (tile.kind === 'weak-floor') found.add('DISTANT_WELL')
	}

	for (const hazard of map.hazards ?? []) {
		if (hazard.kind !== 'sacrificial-fire' || hazard.levelId !== map.id) continue
		const intensity = hazard.intensity ?? []
		const visible = hazard.cells.some((cell, index) => cell >= 0 && cell < fov.length && fov[cell] && (intensity[index] ?? 0) > 0)
		if (visible) found.add('SACRIFICIAL_FIRE')
	}

	for (const mob of world.mobs as readonly MobState[]) {
		if (!mob.active || mob.hp <= 0 || mob.levelId !== map.id) continue
		if (!fov[mob.pos]) continue
		const landmark = landmarkForMob(mob.typeId, map.depth)
		if (landmark !== null) found.add(landmark)
	}

	return LANDMARKS.filter(landmark => found.has(landmark))
}
