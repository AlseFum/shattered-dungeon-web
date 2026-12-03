/*
 * Shattered Dungeon Web — standalone Wandmaker quest state machine.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/npcs/Wandmaker.java
 *     (Wandmaker, act, damage/add/defenseSkill/reset/interact and Wandmaker.Quest:
 *      reset, storeInBundle/restoreFromBundle, spawnWandmaker, spawnRoom, active, complete)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/windows/WndWandmaker.java
 *     (IconTitle, RewardWindow confirm/cancel, selectReward, detach/identify/pickup/drop)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/PrisonLevel.java
 *     (initRooms -> spawnRoom, createMobs -> spawnWandmaker, playLevelMusic -> active)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/RegularLevel.java
 *     (initRooms/roomEntrance ordering, createMobs order)
 *   levels/rooms/quest/MassGraveRoom.java
 *   levels/rooms/quest/RitualSiteRoom.java
 *   levels/rooms/quest/RotGardenRoom.java
 *   items/quest/CorpseDust.java
 *   items/quest/Embers.java
 *   items/quest/CeremonialCandle.java
 *   plants/Rotberry.java
 *   actors/mobs/RotHeart.java
 *   actors/mobs/Elemental.java (NewbornFireElemental)
 *   items/Generator.java (Category.WAND deck, random(Category), undoDrop)
 *   items/wands/Wand.java (random(), upgrade(), updateLevel(), identify())
 *   items/Item.java (upgrade, identify(boolean), doPickUp, detach)
 *   actors/mobs/npcs/NPC.java (HP 1, neutral, passive, EXP 0)
 *
 * Scope
 * -----
 * This module owns the complete non-UI Wandmaker quest:
 *   - the PrisonLevel depth gate and exact `spawnRoom` RNG order,
 *   - quest type selection (1 corpse dust / 2 embers / 3 rotberry) and the
 *     three room descriptors with their size/door/connectivity constraints,
 *   - `spawnWandmaker` placement (entrance room `random(dist)`, retry/dist
 *     decrement, entrance/solid/door/trap/passable/EMPTY_SP validity),
 *   - the exact two `Generator.random(Category.WAND)` draws including the
 *     duplicate-class reroll loop and `Generator.undoDrop` deck restoration,
 *   - `cursed = false; upgrade()` post-processing (including Wand.upgrade's
 *     `Random.Int(3)` draw and charge/level arithmetic),
 *   - the three quest progress (`active()`) conditions,
 *   - material delivery (`interact`), reward select/cancel/repeat rejection,
 *   - the exact Bundle-equivalent versioned save fields
 *     (spawned/type/given/wand1/wand2/ritualpos).
 *
 * Randomness and item creation are injected, never synthesized:
 *   - `rng` is the run's GeneratorRandom (GameRandom satisfies it).
 *   - `generatorFactory` must return the run's live ItemGenerator (deck state
 *     intact) or an equivalent explicitly wired generator. Constructing a new
 *     ItemGenerator inside spawn would replay fullReset draws and cannot match
 *     upstream. `random('WAND')` and `undoDrop(upstreamClass)` are the only
 *     Generator entry points used here.
 *   - Item factories are injected through ItemGenerator (`classFactories`),
 *     see item-generator-factories.ts. This module never substitutes a fixed
 *     reward and never imports engine/generation/content bootstrap.
 *
 * Missing runtime content is reported, never faked:
 *   - CorpseDust, Embers, Rotberry.Seed and CeremonialCandle are not registered
 *     in content-ids.ts/content-items.ts at this commit. `resolveWandmakerQuestItemRuntime`
 *     inspects the real registries (or an injected view) and returns the exact
 *     missing status + suggested id; `wandmakerDependencyGaps` lists them.
 *   - The three quest rooms, Wandmaker NPC, RotHeart/RotLasher and
 *     NewbornFireElemental are likewise absent and are reported as blockers.
 *
 * The module never imports the engine, generation, bootstrap, Vue, DOM or
 * canvas, and it does not register content.
 */

import type {
	ActorId,
	Cell,
	ContentId,
	ItemId,
	ItemState,
	JsonObject,
	LevelId,
} from './contracts'
import { ITEM_IDS } from './content-ids'
import { ITEM_DEFINITIONS } from './content-items'
import { Terrain } from './terrain'
import type {
	GeneratorCategory,
	GeneratorGap,
	GeneratorItemResult,
	GeneratorRandom,
} from './item-generator'

/* -------------------------------------------------------------------------- */
/* Constants, types and depth gating                                         */
/* -------------------------------------------------------------------------- */

export const WANDMAKER_QUEST_SCHEMA = 'shattered-dungeon-web/quest-wandmaker' as const
export const WANDMAKER_QUEST_VERSION = 1 as const

/** `Wandmaker.Quest.type`: 1 = corpse dust, 2 = elemental embers, 3 = rotberry. */
export const WANDMAKER_QUEST_TYPES = Object.freeze([1, 2, 3] as const)
export type WandmakerQuestType = (typeof WANDMAKER_QUEST_TYPES)[number]

/**
 * `Wandmaker.Quest.spawnRoom` is only called by PrisonLevel.initRooms.
 * Dungeon.java instantiates PrisonLevel for depths 7-9, so those are the only
 * depths where `Random.Int(10 - depth)` is a legal, upstream-reachable draw.
 */
export const WANDMAKER_QUEST_SPAWN_DEPTHS = Object.freeze([7, 8, 9] as const)

export function isWandmakerQuestSpawnDepth(depth: number): boolean {
	return depth === 7 || depth === 8 || depth === 9
}

/** `Random.Int(10 - Dungeon.depth) == 0` for the three Prison depths. */
export function wandmakerQuestSpawnProbability(depth: number): number {
	if (!Number.isSafeInteger(depth) || !isWandmakerQuestSpawnDepth(depth)) return 0
	return 1 / (10 - depth)
}

/** Throws instead of silently accepting a depth outside PrisonLevel. */
export function assertWandmakerQuestSpawnDepth(depth: number): number {
	if (!isWandmakerQuestSpawnDepth(depth)) {
		throw new RangeError(`Wandmaker quest spawn requires depth 7, 8 or 9, received ${depth}`)
	}
	return depth
}

export type WandmakerQuestRoomKind = 'MassGraveRoom' | 'RitualSiteRoom' | 'RotGardenRoom'

/** `Random.Int(3) + 1`. */
export function wandmakerQuestTypeForRoll(roll: number): WandmakerQuestType {
	if (roll !== 0 && roll !== 1 && roll !== 2) {
		throw new RangeError(`Wandmaker quest type roll must be 0..2, received ${roll}`)
	}
	return (roll + 1) as WandmakerQuestType
}

/* -------------------------------------------------------------------------- */
/* Room descriptors                                                          */
/* -------------------------------------------------------------------------- */

export interface WandmakerQuestRoomSpec {
	readonly type: WandmakerQuestType
	readonly upstreamClass: WandmakerQuestRoomKind
	readonly suggestedRoomId: `room:${string}`
	readonly baseClass: 'SpecialRoom' | 'StandardRoom'
	readonly minWidth: number
	readonly maxWidth: number | null
	readonly minHeight: number
	readonly maxHeight: number | null
	readonly entranceDoor: 'BARRICADE' | 'REGULAR' | 'LOCKED'
	/** `Level.addItemToSpawn` calls made by `paint`. */
	readonly scheduledItemSpawns: readonly string[]
	readonly mobSpawns: readonly string[]
	readonly layoutNotes: readonly string[]
	readonly connectivity: readonly string[]
}

export const WANDMAKER_QUEST_ROOMS: Readonly<Record<WandmakerQuestType, WandmakerQuestRoomSpec>> =
	Object.freeze({
		1: Object.freeze({
			type: 1,
			upstreamClass: 'MassGraveRoom',
			suggestedRoomId: 'room:mass-grave',
			baseClass: 'SpecialRoom',
			minWidth: 11,
			maxWidth: 11,
			minHeight: 10,
			maxHeight: 10,
			entranceDoor: 'BARRICADE',
			scheduledItemSpawns: Object.freeze(['PotionOfLiquidFlame']),
			mobSpawns: Object.freeze(['Skeleton (Random.Int(2)+1: 1 or 2)']),
			layoutNotes: Object.freeze([
				'Fixed 11x10 special room; entrance door is set to BARRICADE.',
				'Inner room is filled with CUSTOM_DECO_EMPTY; two raised statue decos and a MassGraveDeco 9x9 tilemap.',
				'Loot is 100% CorpseDust, 2x Gold(1), 2x 30% Gold, 60% Generator.random(), 30% Generator.randomArmor(), all SKELETON heaps.',
			]),
			connectivity: Object.freeze([
				'canConnect(direction) allows BOTTOM only.',
				'canConnect(Point) requires |p.x - center.x| <= 2.',
				'canConnect(Room) rejects an entrance room and any room within 3 connections of the entrance room.',
			]),
		}),
		2: Object.freeze({
			type: 2,
			upstreamClass: 'RitualSiteRoom',
			suggestedRoomId: 'room:ritual-site',
			baseClass: 'StandardRoom',
			minWidth: 10,
			maxWidth: null,
			minHeight: 10,
			maxHeight: null,
			entranceDoor: 'REGULAR',
			scheduledItemSpawns: Object.freeze([
				'CeremonialCandle',
				'CeremonialCandle',
				'CeremonialCandle',
				'CeremonialCandle',
			]),
			mobSpawns: Object.freeze([]),
			layoutNotes: Object.freeze([
				'All connected doors are REGULAR.',
				'Ritual marker is centered at (center.x, center.y + 1); the 3x3 area around it is CUSTOM_DECO_EMPTY.',
				'CeremonialCandle.ritualPos = center.x + level.width * (center.y + 1).',
				'canPlaceItem/canPlaceCharacter require distance >= 2 from ritualPos.',
				'Top wall cells at left+3 and left+6 cannot host doors.',
			]),
			connectivity: Object.freeze([
				'canConnect(Point) rejects top-wall points at left+3 and left+6.',
				'Standard room size rules otherwise apply.',
			]),
		}),
		3: Object.freeze({
			type: 3,
			upstreamClass: 'RotGardenRoom',
			suggestedRoomId: 'room:rot-garden',
			baseClass: 'SpecialRoom',
			minWidth: 10,
			maxWidth: null,
			minHeight: 10,
			maxHeight: null,
			entranceDoor: 'LOCKED',
			scheduledItemSpawns: Object.freeze(['IronKey(depth)']),
			mobSpawns: Object.freeze(['RotHeart', 'RotLasher (up to 6)']),
			layoutNotes: Object.freeze([
				'Entrance door is LOCKED and one IronKey(depth) is scheduled.',
				'Room is HIGH_GRASS with random WALL tiles; layout retries until openCells >= 35 and at least one heart candidate exists.',
				'RotHeart is placed on a GRASS cell at distance >= 7 from the entrance, with candidates trimmed to the closest 5.',
				'Up to 6 RotLashers are placed so a safe path to the heart always remains; adjacent diagonals are opened for gas spread.',
			]),
			connectivity: Object.freeze([
				'Special-room connectivity rules apply; the locked entrance is the only door type override.',
			]),
		}),
	})

export function wandmakerQuestRoomSpec(type: number): WandmakerQuestRoomSpec {
	if (type !== 1 && type !== 2 && type !== 3) {
		throw new RangeError(`Unknown Wandmaker quest type ${type}`)
	}
	return WANDMAKER_QUEST_ROOMS[type]
}

/* -------------------------------------------------------------------------- */
/* Quest material specs and runtime availability                             */
/* -------------------------------------------------------------------------- */

export type WandmakerMaterialKey = 'corpse-dust' | 'embers' | 'rotberry-seed'

export interface WandmakerMaterialSpec {
	readonly type: WandmakerQuestType
	readonly materialKey: WandmakerMaterialKey
	readonly upstreamClass: 'CorpseDust' | 'Embers' | 'Rotberry.Seed'
	readonly suggestedContentId: `item:${string}`
	readonly nameKey: string
	readonly displayName: string
	readonly sprite: 'DUST' | 'EMBER' | 'SEED_ROTBERRY'
	readonly unique: true
	readonly stackable: boolean
	readonly cursed: boolean
	readonly cursedKnown: boolean
	readonly identifiedByDefault: true
	readonly upgradable: false
	readonly valueFormula: string
	readonly energyValue: number | null
	readonly pickupEffect: string
	readonly sourcePath: string
}

export const WANDMAKER_MATERIALS: Readonly<Record<WandmakerQuestType, WandmakerMaterialSpec>> =
	Object.freeze({
		1: Object.freeze({
			type: 1,
			materialKey: 'corpse-dust',
			upstreamClass: 'CorpseDust',
			suggestedContentId: 'item:corpse-dust',
			nameKey: 'items.quest.corpsedust.name',
			displayName: '尸尘',
			sprite: 'DUST',
			unique: true,
			stackable: false,
			cursed: true,
			cursedKnown: true,
			identifiedByDefault: true,
			upgradable: false,
			valueFormula: '0',
			energyValue: null,
			pickupEffect: 'doPickUp applies CorpseDust.DustGhostSpawner; onDetach dispels it; no drop/throw actions.',
			sourcePath: 'items/quest/CorpseDust.java',
		}),
		2: Object.freeze({
			type: 2,
			materialKey: 'embers',
			upstreamClass: 'Embers',
			suggestedContentId: 'item:embers',
			nameKey: 'items.quest.embers.name',
			displayName: '元素余烬',
			sprite: 'EMBER',
			unique: true,
			stackable: false,
			cursed: false,
			cursedKnown: false,
			identifiedByDefault: true,
			upgradable: false,
			valueFormula: '0',
			energyValue: null,
			pickupEffect: 'Dropped by Elemental.NewbornFireElemental.die(); carries a 0x660000 glow.',
			sourcePath: 'items/quest/Embers.java',
		}),
		3: Object.freeze({
			type: 3,
			materialKey: 'rotberry-seed',
			upstreamClass: 'Rotberry.Seed',
			suggestedContentId: 'item:rotberry-seed',
			nameKey: 'plants.rotberry$seed.name',
			displayName: '腐莓之种',
			sprite: 'SEED_ROTBERRY',
			unique: true,
			stackable: true,
			cursed: false,
			cursedKnown: false,
			identifiedByDefault: true,
			upgradable: false,
			valueFormula: '30 * quantity',
			energyValue: 3,
			pickupEffect: 'Dropped by RotHeart.die(); plants a Rotberry when thrown (ToxicGas 100, or AdrenalineSurge for Warden).',
			sourcePath: 'plants/Rotberry.java',
		}),
	})

/** `CeremonialCandle`, the type-2 ritual item, is not a handed-in material. */
export const WANDMAKER_CANDLE_SPEC = Object.freeze({
	upstreamClass: 'CeremonialCandle' as const,
	suggestedContentId: 'item:ceremonial-candle' as const,
	nameKey: 'items.quest.ceremonialcandle.name',
	displayName: '仪式蜡烛',
	sprite: 'CANDLE' as const,
	unique: true,
	stackable: true,
	defaultAction: 'THROW',
	quantityForRitual: 4,
	ritualPosField: 'CeremonialCandle.ritualPos',
	note:
		'doDrop/onThrow/doPickUp reset aflame; checkCandles() lights four candle heaps around ritualPos, consumes them and summons Elemental.NewbornFireElemental.',
})

export type WandmakerQuestItemRuntimeStatus =
	| 'available'
	| 'missing-content-id'
	| 'missing-definition'
	| 'unimplemented'

export interface WandmakerQuestItemRuntimeEntry {
	readonly type: WandmakerQuestType
	readonly materialKey: WandmakerMaterialKey
	readonly upstreamClass: WandmakerMaterialSpec['upstreamClass']
	readonly suggestedContentId: `item:${string}`
	/** The id found in the injected/real ITEM_IDS registry, or null. */
	readonly contentId: ContentId | null
	readonly status: WandmakerQuestItemRuntimeStatus
	readonly note: string
}

export interface WandmakerContentRegistryView {
	/** `ITEM_IDS`-shaped registry (name -> id), or any object with the ids as values. */
	readonly contentIds?: Readonly<Record<string, string | undefined>>
	/** `ITEM_DEFINITIONS`-shaped registry (content id -> definition). */
	readonly definitions?: Readonly<Record<string, { readonly status?: string } | undefined>>
}

const DEFAULT_CONTENT_IDS: Readonly<Record<string, string | undefined>> =
	ITEM_IDS as unknown as Readonly<Record<string, string | undefined>>
const DEFAULT_ITEM_DEFINITIONS: Readonly<Record<string, { readonly status?: string } | undefined>> =
	ITEM_DEFINITIONS as unknown as Readonly<Record<string, { readonly status?: string } | undefined>>

function registeredContentId(
	view: WandmakerContentRegistryView,
	suggested: string,
): ContentId | null {
	const registry = view.contentIds ?? DEFAULT_CONTENT_IDS
	for (const value of Object.values(registry)) {
		if (value === suggested) return suggested as ContentId
	}
	return null
}

/**
 * Resolve the three handed-in materials against the real registries (default)
 * or an injected registry view. Never invents an id or a definition.
 */
export function resolveWandmakerQuestItemRuntime(
	view: WandmakerContentRegistryView = {},
): Readonly<Record<WandmakerQuestType, WandmakerQuestItemRuntimeEntry>> {
	const definitions = view.definitions ?? DEFAULT_ITEM_DEFINITIONS
	const entries = {} as Record<WandmakerQuestType, WandmakerQuestItemRuntimeEntry>
	for (const type of WANDMAKER_QUEST_TYPES) {
		const spec = WANDMAKER_MATERIALS[type]
		const contentId = registeredContentId(view, spec.suggestedContentId)
		let status: WandmakerQuestItemRuntimeStatus
		let note: string
		if (contentId === null) {
			status = 'missing-content-id'
			note = `${spec.upstreamClass} has no content-ids.ts entry for ${spec.suggestedContentId}; the engine cannot create, match or hand in this material, so the type-${type} delivery path is unreachable.`
		} else {
			const definition = definitions[contentId]
			if (definition === undefined) {
				status = 'missing-definition'
				note = `${spec.upstreamClass} registers ${contentId}, but content-items.ts exports no definition for it.`
			} else if (definition.status === 'unimplemented') {
				status = 'unimplemented'
				note = `${spec.upstreamClass} is registered as ${contentId} but marked unimplemented.`
			} else {
				status = 'available'
				note = `${spec.upstreamClass} is registered as ${contentId}.`
			}
		}
		entries[type] = Object.freeze({
			type,
			materialKey: spec.materialKey,
			upstreamClass: spec.upstreamClass,
			suggestedContentId: spec.suggestedContentId,
			contentId,
			status,
			note,
		})
	}
	return Object.freeze(entries)
}

/** Runtime view against the real pinned content registries at module load. */
export const WANDMAKER_QUEST_ITEM_RUNTIME: Readonly<
	Record<WandmakerQuestType, WandmakerQuestItemRuntimeEntry>
> = resolveWandmakerQuestItemRuntime()

/* -------------------------------------------------------------------------- */
/* Gaps and hooks                                                            */
/* -------------------------------------------------------------------------- */

export type WandmakerGapArea =
	| 'content'
	| 'engine'
	| 'generation'
	| 'reward'
	| 'persistence'
	| 'ui'
	| 'score'
	| 'placement'
	| 'dependency'
	| 'audio'

export type WandmakerGapSeverity = 'blocker' | 'partial' | 'info'

export interface WandmakerGap {
	readonly code: string
	readonly area: WandmakerGapArea
	readonly severity: WandmakerGapSeverity
	readonly detail: string
}

export const WANDMAKER_STATIC_GAPS: readonly WandmakerGap[] = Object.freeze([
	Object.freeze({
		code: 'wandmaker-npc-not-registered', area: 'content', severity: 'blocker',
		detail: 'Wandmaker has no MOB_IDS/content-mobs entry. Suggested id mob:wandmaker is intentionally not registered by this module, so the engine cannot add the NPC yet.',
	}),
	Object.freeze({
		code: 'quest-rooms-not-generated', area: 'generation', severity: 'blocker',
		detail: 'PrisonLevel.initRooms does not call Wandmaker.Quest.spawnRoom, and generation.ts explicitly lists the wandmaker quest room as unimplemented. MassGraveRoom/RitualSiteRoom/RotGardenRoom are descriptors only.',
	}),
	Object.freeze({
		code: 'quest-room-paint-not-implemented', area: 'generation', severity: 'blocker',
		detail: 'None of the three rooms paints terrain, doors, statues, ritual markers, skeletons, RotHeart/RotLasher or loot yet. The returned room spec only carries the upstream constraints.',
	}),
	Object.freeze({
		code: 'spawn-room-order-not-wired', area: 'generation', severity: 'blocker',
		detail: 'spawnRoom must run exactly inside PrisonLevel.initRooms after super.initRooms() (before RegularLevel.build shuffles rooms) and spawnWandmaker inside PrisonLevel.createMobs before super.createMobs. Any other order changes the shared RNG stream.',
	}),
	Object.freeze({
		code: 'ritual-pos-not-assigned', area: 'generation', severity: 'partial',
		detail: 'CeremonialCandle.ritualPos is set by RitualSiteRoom.paint. Call setRitualPosition() from the room paint so the type-2 save field and candle heaps match upstream.',
	}),
	Object.freeze({
		code: 'candle-ritual-not-implemented', area: 'engine', severity: 'blocker',
		detail: 'CeremonialCandle aflame state, checkCandles(), the four heap positions around ritualPos and the NewbornFireElemental summon are outside this rules-only module. The type-2 material cannot be obtained until they exist.',
	}),
	Object.freeze({
		code: 'rot-heart-and-lashers-not-registered', area: 'content', severity: 'blocker',
		detail: 'RotHeart and RotLasher are absent from MOB_IDS/content-mobs; the rotberry seed drop and the type-3 active() check are unreachable in-game.',
	}),
	Object.freeze({
		code: 'newborn-fire-elemental-not-registered', area: 'content', severity: 'blocker',
		detail: 'Elemental.NewbornFireElemental is absent from MOB_IDS/content-mobs; the embers drop and the type-2 active() check are unreachable in-game.',
	}),
	Object.freeze({
		code: 'no-interact-command', area: 'engine', severity: 'blocker',
		detail: 'There is no talk/interact PlayerCommand or NPC encounter phase. The interact reducer and material delivery are not reachable from the headless protocol yet.',
	}),
	Object.freeze({
		code: 'no-window-renderer', area: 'ui', severity: 'partial',
		detail: 'WndWandmaker/WndQuest/RewardWindow structure is returned as data. No Vue window renders the intro pages, material message, two wand buttons or confirm/cancel yet.',
	}),
	Object.freeze({
		code: 'quest-save-not-registered', area: 'persistence', severity: 'blocker',
		detail: 'This module has a stable versioned save payload, but engine/contracts save roots cannot be modified by this batch. Integration must register it in the run-save codec.',
	}),
	Object.freeze({
		code: 'generator-deck-state-must-be-run-instance', area: 'generation', severity: 'blocker',
		detail: 'generatorFactory must return the run ItemGenerator with its live WAND deck/seed state. Constructing a fresh ItemGenerator here would replay fullReset draws and cannot match upstream.',
	}),
	Object.freeze({
		code: 'no-quest-score-state', area: 'score', severity: 'blocker',
		detail: 'Statistics.questScores[1] is not part of the authoritative world. complete() returns +2000 for type 1 only; RotHeart/NewbornFireElemental award the other +2000 when they die, which is mob code outside this module.',
	}),
	Object.freeze({
		code: 'no-landmark-state', area: 'engine', severity: 'partial',
		detail: 'Notes.Landmark.WANDMAKER and Notes.remove have no journal model; the landmark id is returned for a future registry.',
	}),
	Object.freeze({
		code: 'music-sound-log-side-effects', area: 'audio', severity: 'info',
		detail: 'Music switching (Prison tense track), GLog messages, yell/sprite.die and Sample effects are returned as cues/message keys only; the engine/renderer must perform them.',
	}),
	Object.freeze({
		code: 'wand-charge-known-not-modeled', area: 'persistence', severity: 'partial',
		detail: 'Wand.identify(false) also sets curChargeKnown = true, but ItemState has no charge-known field. selectReward sets levelKnown/cursedKnown only and reports this gap.',
	}),
	Object.freeze({
		code: 'material-detach-pickup-not-applied', area: 'engine', severity: 'partial',
		detail: 'selectReward returns the quest item id to detach and the reward location; the engine must actually remove the material, add the reward and destroy the NPC.',
	}),
	Object.freeze({
		code: 'reward-items-use-placeholder-location', area: 'persistence', severity: 'info',
		detail: 'Spawned reward wands need an ItemLocation before selection. The injected generator location is persisted verbatim; selectReward replaces it with inventory or the NPC-cell heap.',
	}),
])

export function wandmakerRuntimeGaps(
	runtime: Readonly<Record<WandmakerQuestType, WandmakerQuestItemRuntimeEntry>> =
		WANDMAKER_QUEST_ITEM_RUNTIME,
): readonly WandmakerGap[] {
	const gaps: WandmakerGap[] = []
	for (const type of WANDMAKER_QUEST_TYPES) {
		const entry = runtime[type]
		if (entry.status === 'available') continue
		gaps.push(Object.freeze({
			code: `${entry.materialKey}-runtime-missing`,
			area: 'dependency',
			severity: 'blocker',
			detail: entry.note,
		}))
	}
	return Object.freeze(gaps)
}

export function wandmakerDependencyGaps(
	runtime?: Readonly<Record<WandmakerQuestType, WandmakerQuestItemRuntimeEntry>>,
): readonly WandmakerGap[] {
	return Object.freeze([...WANDMAKER_STATIC_GAPS, ...wandmakerRuntimeGaps(runtime)])
}

function materialRuntimeGaps(type: WandmakerQuestType): readonly WandmakerGap[] {
	return wandmakerRuntimeGaps().filter(gap =>
		gap.code === `${WANDMAKER_MATERIALS[type].materialKey}-runtime-missing`)
}

export interface WandmakerHook {
	readonly id: string
	readonly upstream: string
	readonly moduleFunction: string
	readonly requiredIntegration: string
}

export const WANDMAKER_HOOKS: readonly WandmakerHook[] = Object.freeze([
	Object.freeze({ id: 'prison-init-rooms', upstream: 'PrisonLevel.initRooms -> Wandmaker.Quest.spawnRoom', moduleFunction: 'WandmakerQuest.spawnRoom', requiredIntegration: 'call after super.initRooms() and before RegularLevel.build shuffles; same run RNG' }),
	Object.freeze({ id: 'prison-create-mobs', upstream: 'PrisonLevel.createMobs -> Wandmaker.Quest.spawnWandmaker(this, roomEntrance)', moduleFunction: 'WandmakerQuest.spawnWandmaker', requiredIntegration: 'entrance-room bounds, pointToCell, level validity, live ItemGenerator' }),
	Object.freeze({ id: 'wandmaker-placement', upstream: 'room.random(dist) + entrance/solid/door/trap/passable/EMPTY_SP checks', moduleFunction: 'WandmakerQuest.spawnWandmaker / isWandmakerNpcCellValid', requiredIntegration: 'Room.random bounds and Level terrain/trap arrays' }),
	Object.freeze({ id: 'wandmaker-act', upstream: 'Wandmaker.act (AscensionChallenge -> die)', moduleFunction: 'wandmakerAct', requiredIntegration: 'AscensionChallenge buff check and NPC death' }),
	Object.freeze({ id: 'wandmaker-defense', upstream: 'Wandmaker.defenseSkill/damage/add/reset', moduleFunction: 'WANDMAKER_ACTOR_SPEC', requiredIntegration: 'INFINITE_EVASION, damage no-op, add buff false, reset true' }),
	Object.freeze({ id: 'wandmaker-interact', upstream: 'Wandmaker.interact', moduleFunction: 'WandmakerQuest.interact', requiredIntegration: 'talk command, hero belongings lookup, WndQuest/WndWandmaker' }),
	Object.freeze({ id: 'quest-active', upstream: 'Wandmaker.Quest.active / PrisonLevel.playLevelMusic', moduleFunction: 'WandmakerQuest.active / wandmakerQuestActive', requiredIntegration: 'room-kind provider, mob list, buff list, inventory/heap candle counts' }),
	Object.freeze({ id: 'quest-complete', upstream: 'Wandmaker.Quest.complete / WndWandmaker.selectReward', moduleFunction: 'WandmakerQuest.selectReward', requiredIntegration: 'detach material, identify reward, pickup/drop, NPC death, Notes.remove, quest score' }),
	Object.freeze({ id: 'quest-cancel', upstream: 'WndWandmaker.RewardWindow cancel', moduleFunction: 'WandmakerQuest.cancelReward', requiredIntegration: 'window close only, no state change' }),
	Object.freeze({ id: 'quest-save', upstream: 'Wandmaker.Quest.storeInBundle/restoreFromBundle', moduleFunction: 'WandmakerQuest.save/restore', requiredIntegration: 'run-save codec registration' }),
	Object.freeze({ id: 'quest-type', upstream: 'Wandmaker.Quest.spawnRoom type roll', moduleFunction: 'WandmakerQuest.spawnRoom / wandmakerQuestTypeForRoll', requiredIntegration: 'Prison initRooms RNG position' }),
	Object.freeze({ id: 'quest-rooms', upstream: 'MassGraveRoom/RitualSiteRoom/RotGardenRoom', moduleFunction: 'WANDMAKER_QUEST_ROOMS', requiredIntegration: 'room registry, painter and builder connectivity' }),
	Object.freeze({ id: 'quest-materials', upstream: 'CorpseDust/Embers/Rotberry.Seed', moduleFunction: 'WANDMAKER_MATERIALS / resolveWandmakerQuestItemRuntime', requiredIntegration: 'content-ids/content-items registration + mob drops' }),
	Object.freeze({ id: 'candle-ritual', upstream: 'CeremonialCandle.checkCandles', moduleFunction: 'WANDMAKER_CANDLE_SPEC / setRitualPosition', requiredIntegration: 'heap/item/level engine and NewbornFireElemental summon' }),
	Object.freeze({ id: 'wnd-wandmaker', upstream: 'WndWandmaker', moduleFunction: 'wandmakerRewardDialogue / WANDMAKER_WINDOW_SPEC', requiredIntegration: 'icon title, text block, two ItemButtons, RewardWindow confirm/cancel' }),
])

export function describeWandmakerIntegration(): {
	readonly hooks: readonly WandmakerHook[]
	readonly gaps: readonly WandmakerGap[]
	readonly rooms: Readonly<Record<WandmakerQuestType, WandmakerQuestRoomSpec>>
	readonly materials: Readonly<Record<WandmakerQuestType, WandmakerMaterialSpec>>
	readonly runtimeItems: Readonly<Record<WandmakerQuestType, WandmakerQuestItemRuntimeEntry>>
	readonly window: typeof WANDMAKER_WINDOW_SPEC
} {
	return Object.freeze({
		hooks: WANDMAKER_HOOKS,
		gaps: wandmakerDependencyGaps(),
		rooms: WANDMAKER_QUEST_ROOMS,
		materials: WANDMAKER_MATERIALS,
		runtimeItems: WANDMAKER_QUEST_ITEM_RUNTIME,
		window: WANDMAKER_WINDOW_SPEC,
	})
}

/* -------------------------------------------------------------------------- */
/* Dialogue and window data                                                  */
/* -------------------------------------------------------------------------- */

const WANDMAKER_NAME_KEY = 'actors.mobs.npcs.wandmaker.name'
const WANDMAKER_NAME = '老杖匠'

const WANDMAKER_MESSAGES = Object.freeze({
	introWarriorKey: 'actors.mobs.npcs.wandmaker.intro_warrior',
	introWarrior:
		'哦，你好！能在这片压抑的地方遇见一位北境战士可真是个惊喜！想必你走了很远才来到此地。如果你对冒险有足够的兴趣，我这有个差事给你。',
	introRogueKey: 'actors.mobs.npcs.wandmaker.intro_rogue',
	introRogue:
		'天哪，你吓了我一跳！在这里这么久你是我见过的第一个尚有理智的强盗，所以你肯定是从地表下来的！如果你愿意帮助我这样一名陌生人的话，这有一个任务或许你能帮上忙。',
	introMageKey: 'actors.mobs.npcs.wandmaker.intro_mage',
	introMage:
		'哦，你好啊%s！我好像听说你在法师学院那里搞了不少麻烦？算了这没关系，反正我也不喜欢那些墨守成规的榆木脑袋。如果你愿意的话，我这有个任务可以让你帮忙。',
	introHuntressKey: 'actors.mobs.npcs.wandmaker.intro_huntress',
	introHuntress:
		'啊，你好啊姑娘！能在这下面见到一张友善的面孔真是太惊喜了，你说是吧？咦，说来，我敢打赌以前在哪见过你，但想不起具体...哦算了，不用在意，如果你是来这里冒险的话，我这有个任务交给你做。',
	introDuelistKey: 'actors.mobs.npcs.wandmaker.intro_duelist',
	introDuelist:
		'哦，小姐你好！多么压抑的地方，多么美妙的偶遇！如果你有兴趣帮助一位糟老头子的话，我有份小差事可以交给你。',
	introClericKey: 'actors.mobs.npcs.wandmaker.intro_cleric',
	introCleric:
		'哦，您好陛下！能在如此压抑之地与您相遇实为一件幸事！我虽无意打扰，但我有一事请您相助。',
	intro1Key: 'actors.mobs.npcs.wandmaker.intro_1',
	intro1:
		'\n\n我在这里是为了寻找一个制作法杖需要的稀有材料，但我迷了路，而且身上的魔法盾也在慢慢减弱。我必须马上离开这里，但我不想空手而归。',
	introDustKey: 'actors.mobs.npcs.wandmaker.intro_dust',
	introDust:
		'我在寻找一些_尸尘_。这是一种通常出现在这种地方的被诅咒的特殊骨灰。它应该就在附近某个被隔住的房间里，我很肯定你能在那里找到一些尸尘。不过要小心，尸尘上的诅咒相当强大，_尽快将它带回来_，我会净化其中的诅咒。',
	introEmberKey: 'actors.mobs.npcs.wandmaker.intro_ember',
	introEmber:
		'我在寻找能从新生火焰元素身上获得的_元素余烬_。元素生物通常出现在失控的召唤仪式上，因此要召唤它只需要去找到一些蜡烛和一个仪式场地——我很确定你能找到这样的地方。另外，与其战斗时，你不会想要_与其近身肉搏_的，你可能会需要一些_有冻结效果的物品_。新生火焰元素强大而狂暴，但难以抵御寒冷。',
	introBerryKey: 'actors.mobs.npcs.wandmaker.intro_berry',
	introBerry:
		'这个监狱以前的典狱长养着一株_腐莓_，我想要一粒它的种子。现如今，这株植物的长势可能已经失控，所以想搞到它的种子绝非易事。它所在的花园应该就在这附近。你若想全身而退的话，就尽量_远离它的触手藤_。纵火烧死腐莓听起来很可行，但请别这么做，烧死它也会烧毁它的种子。',
	intro2Key: 'actors.mobs.npcs.wandmaker.intro_2',
	intro2:
		'\n\n如果你能把它带给我，我愿意用一根我精心制作的法杖当做酬劳！我带了两根过来，你可以挑一根自己喜欢的。',
	reminderDustKey: 'actors.mobs.npcs.wandmaker.reminder_dust',
	reminderDust: '尸尘找的怎么样了，%s？试着寻找一些_障碍物_。',
	reminderEmberKey: 'actors.mobs.npcs.wandmaker.reminder_ember',
	reminderEmber: '余烬找的怎么样了，%s？你需要找到_四根蜡烛_和一个_仪式场地_。',
	reminderBerryKey: 'actors.mobs.npcs.wandmaker.reminder_berry',
	reminderBerry: '腐莓种子找的怎么样了，%s？它就在一个_充满植被的房间_里。',
	dustRewardKey: 'windows.wndwandmaker.dust',
	dustReward:
		'哦，我注意到你已经获得了尸尘！别担心那些怨灵，我能解决它们。就像我承诺的，你可以选择我制作的一根高品质法杖。',
	emberRewardKey: 'windows.wndwandmaker.ember',
	emberReward:
		'哦，我注意到你已经获得了余烬！希望那个火焰元素没有造成太多麻烦。就像我承诺的，你可以选择我制作的一根高品质法杖。',
	berryRewardKey: 'windows.wndwandmaker.berry',
	berryReward:
		'哦，我注意到你已经获得了腐莓！希望那株植物没有对你造成太多困扰。就像我承诺的，你可以选择我制作的一根高品质法杖。',
	farewellKey: 'windows.wndwandmaker.farewell',
	farewell: '祝你在试炼中好运，%s！',
	confirmKey: 'windows.wndsadghost.confirm',
	confirm: '确定',
	cancelKey: 'windows.wndsadghost.cancel',
	cancel: '取消',
})

export type WandmakerHeroClass = 'warrior' | 'rogue' | 'mage' | 'huntress' | 'duelist' | 'cleric'

export interface WandmakerDialogueText {
	readonly key: string
	readonly text: string
}

export interface WandmakerDialogue {
	readonly titleKey: string
	readonly title: string
	/** Primary message key; `textKeys` carries the concatenated keys. */
	readonly textKey: string
	readonly textKeys: readonly string[]
	readonly text: string
}

/** `Messages.titleCase(hero.name())` for the English/Chinese title-case path. */
export function wandmakerTitleCase(name: string): string {
	const noCaps = new Set(['a', 'an', 'and', 'of', 'by', 'to', 'the', 'x', 'for'])
	let result = ''
	for (const word of name.split(/(?<=\s)/u)) {
		const trimmed = word.trim().toLowerCase().replace(/[:0-9]/g, '')
		result += noCaps.has(trimmed) ? word : word.slice(0, 1).toUpperCase() + word.slice(1)
	}
	return result.slice(0, 1).toUpperCase() + result.slice(1)
}

const HERO_CLASS_INTRO: Readonly<Record<WandmakerHeroClass, { readonly key: string; readonly text: string }>> =
	Object.freeze({
		warrior: Object.freeze({ key: WANDMAKER_MESSAGES.introWarriorKey, text: WANDMAKER_MESSAGES.introWarrior }),
		rogue: Object.freeze({ key: WANDMAKER_MESSAGES.introRogueKey, text: WANDMAKER_MESSAGES.introRogue }),
		mage: Object.freeze({ key: WANDMAKER_MESSAGES.introMageKey, text: WANDMAKER_MESSAGES.introMage }),
		huntress: Object.freeze({ key: WANDMAKER_MESSAGES.introHuntressKey, text: WANDMAKER_MESSAGES.introHuntress }),
		duelist: Object.freeze({ key: WANDMAKER_MESSAGES.introDuelistKey, text: WANDMAKER_MESSAGES.introDuelist }),
		cleric: Object.freeze({ key: WANDMAKER_MESSAGES.introClericKey, text: WANDMAKER_MESSAGES.introCleric }),
	})

const MATERIAL_INTRO: Readonly<
	Record<WandmakerQuestType, { readonly key: string; readonly text: string }>
> = Object.freeze({
	1: Object.freeze({ key: WANDMAKER_MESSAGES.introDustKey, text: WANDMAKER_MESSAGES.introDust }),
	2: Object.freeze({ key: WANDMAKER_MESSAGES.introEmberKey, text: WANDMAKER_MESSAGES.introEmber }),
	3: Object.freeze({ key: WANDMAKER_MESSAGES.introBerryKey, text: WANDMAKER_MESSAGES.introBerry }),
})

const MATERIAL_REMINDER: Readonly<
	Record<WandmakerQuestType, { readonly key: string; readonly text: string }>
> = Object.freeze({
	1: Object.freeze({ key: WANDMAKER_MESSAGES.reminderDustKey, text: WANDMAKER_MESSAGES.reminderDust }),
	2: Object.freeze({ key: WANDMAKER_MESSAGES.reminderEmberKey, text: WANDMAKER_MESSAGES.reminderEmber }),
	3: Object.freeze({ key: WANDMAKER_MESSAGES.reminderBerryKey, text: WANDMAKER_MESSAGES.reminderBerry }),
})

const MATERIAL_REWARD: Readonly<
	Record<WandmakerQuestType, { readonly key: string; readonly text: string }>
> = Object.freeze({
	1: Object.freeze({ key: WANDMAKER_MESSAGES.dustRewardKey, text: WANDMAKER_MESSAGES.dustReward }),
	2: Object.freeze({ key: WANDMAKER_MESSAGES.emberRewardKey, text: WANDMAKER_MESSAGES.emberReward }),
	3: Object.freeze({ key: WANDMAKER_MESSAGES.berryRewardKey, text: WANDMAKER_MESSAGES.berryReward }),
})

/**
 * `Wandmaker.interact` opens `WndQuest(msg1)` and, on hide, `WndQuest(msg2)`.
 * msg1 = class intro + intro_1; msg2 = type intro + intro_2.
 */
export function wandmakerIntroDialoguePages(
	type: WandmakerQuestType,
	heroClass: WandmakerHeroClass,
	heroName: string,
): readonly [WandmakerDialogue, WandmakerDialogue] {
	const classIntro = HERO_CLASS_INTRO[heroClass]
	if (classIntro === undefined) {
		throw new RangeError(`Unknown hero class ${String(heroClass)}`)
	}
	const materialIntro = MATERIAL_INTRO[type]
	const name = wandmakerTitleCase(heroName)
	const first = classIntro.text.includes('%s')
		? classIntro.text.replace('%s', name)
		: classIntro.text
	return Object.freeze([
		Object.freeze({
			titleKey: WANDMAKER_NAME_KEY,
			title: WANDMAKER_NAME,
			textKey: classIntro.key,
			textKeys: Object.freeze([classIntro.key, WANDMAKER_MESSAGES.intro1Key]),
			text: `${first}${WANDMAKER_MESSAGES.intro1}`,
		}),
		Object.freeze({
			titleKey: WANDMAKER_NAME_KEY,
			title: WANDMAKER_NAME,
			textKey: materialIntro.key,
			textKeys: Object.freeze([materialIntro.key, WANDMAKER_MESSAGES.intro2Key]),
			text: `${materialIntro.text}${WANDMAKER_MESSAGES.intro2}`,
		}),
	])
}

/** `Messages.get(this, "reminder_dust"/"reminder_ember"/"reminder_berry", titleCase(hero.name()))`. */
export function wandmakerReminderDialogue(
	type: WandmakerQuestType,
	heroName: string,
): WandmakerDialogue {
	const reminder = MATERIAL_REMINDER[type]
	return Object.freeze({
		titleKey: WANDMAKER_NAME_KEY,
		title: WANDMAKER_NAME,
		textKey: reminder.key,
		textKeys: Object.freeze([reminder.key]),
		text: reminder.text.replace('%s', wandmakerTitleCase(heroName)),
	})
}

export interface WandmakerRewardDialogue {
	readonly titleKey: string
	readonly title: string
	readonly messageKey: string
	readonly message: string
	readonly confirmKey: string
	readonly confirm: string
	readonly cancelKey: string
	readonly cancel: string
}

/** `WndWandmaker`: IconTitle(material) + Material message + two ItemButtons. */
export function wandmakerRewardDialogue(type: WandmakerQuestType): WandmakerRewardDialogue {
	const material = WANDMAKER_MATERIALS[type]
	const reward = MATERIAL_REWARD[type]
	return Object.freeze({
		titleKey: material.nameKey,
		title: material.displayName,
		messageKey: reward.key,
		message: reward.text,
		confirmKey: WANDMAKER_MESSAGES.confirmKey,
		confirm: WANDMAKER_MESSAGES.confirm,
		cancelKey: WANDMAKER_MESSAGES.cancelKey,
		cancel: WANDMAKER_MESSAGES.cancel,
	})
}

/** `wandmaker.yell(Messages.get(this, "farewell", titleCase(hero.name())))`. */
export function wandmakerFarewell(heroName: string): WandmakerDialogueText {
	return Object.freeze({
		key: WANDMAKER_MESSAGES.farewellKey,
		text: WANDMAKER_MESSAGES.farewell.replace('%s', wandmakerTitleCase(heroName)),
	})
}

export const WANDMAKER_WINDOW_SPEC = Object.freeze({
	width: 120,
	buttonSize: 32,
	buttonGap: 5,
	gap: 2,
	titleIcon: 'ItemSprite(questItem.image(), null)',
	title: 'Messages.titleCase(questItem.name())',
	buttons: Object.freeze([
		Object.freeze({ slot: 'wand1' as const, rect: '((WIDTH - BTN_GAP) / 2 - BTN_SIZE, message.top() + message.height() + BTN_GAP, BTN_SIZE, BTN_SIZE)' }),
		Object.freeze({ slot: 'wand2' as const, rect: '(btnWand1.right() + BTN_GAP, btnWand1.top(), BTN_SIZE, BTN_SIZE)' }),
	]),
	buttonClickGuard: 'Dungeon.hero.belongings.contains(questItem) && item() != null; otherwise hide()',
	rewardWindow: 'WndInfoItem + RedButton(confirm: 确定) + RedButton(cancel: 取消)',
	resize: '(WIDTH, btnWand2.bottom())',
})

/* -------------------------------------------------------------------------- */
/* NPC actor / act                                                           */
/* -------------------------------------------------------------------------- */

export const WANDMAKER_LANDMARK = 'WANDMAKER' as const
export const WANDMAKER_SUGGESTED_CONTENT_ID = 'mob:wandmaker' as const

export const WANDMAKER_ACTOR_SPEC = Object.freeze({
	upstreamClass: 'Wandmaker' as const,
	suggestedContentId: WANDMAKER_SUGGESTED_CONTENT_ID,
	sprite: 'WandmakerSprite',
	landmark: WANDMAKER_LANDMARK,
	hp: 1,
	ht: 1,
	exp: 0,
	alignment: 'NEUTRAL',
	state: 'PASSIVE',
	properties: Object.freeze(['IMMOVABLE']),
	defenseSkill: 'INFINITE_EVASION',
	damage: 'no-op',
	addBuff: false,
	reset: true,
})

export interface WandmakerActOutcome {
	readonly die: boolean
	readonly reason: 'ascension-challenge' | 'none'
	readonly removeLandmark: boolean
}

/** `Wandmaker.act`: die(null) while the hero has AscensionChallenge, otherwise the NPC act. */
export function wandmakerAct(hasAscensionChallenge: boolean): WandmakerActOutcome {
	return Object.freeze({
		die: hasAscensionChallenge,
		reason: hasAscensionChallenge ? 'ascension-challenge' as const : 'none' as const,
		removeLandmark: false,
	})
}

export interface WandmakerActorSpawn {
	readonly upstreamClass: typeof WANDMAKER_ACTOR_SPEC.upstreamClass
	readonly suggestedContentId: typeof WANDMAKER_SUGGESTED_CONTENT_ID
	readonly landmark: typeof WANDMAKER_LANDMARK
	readonly cell: Cell
	readonly placementRoom: 'EntranceRoom'
	readonly spec: typeof WANDMAKER_ACTOR_SPEC
	readonly source: 'actors/mobs/npcs/Wandmaker.java'
}

/* -------------------------------------------------------------------------- */
/* NPC placement validity                                                    */
/* -------------------------------------------------------------------------- */

export interface WandmakerPlacementRoom {
	readonly upstreamClass: 'EntranceRoom'
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

export interface WandmakerNpcCellQuery {
	readonly cell: Cell
	readonly width: number
	readonly entrance: Cell
	readonly terrain: readonly number[]
	readonly solid: readonly boolean[]
	readonly passable: readonly boolean[]
	readonly hasTrap: boolean
}

/**
 * Exact upstream `spawnWandmaker` cell validity:
 *   npc.pos == level.entrance() || level.solid[npc.pos] -> invalid
 *   any PathFinder.NEIGHBOURS4 map cell == Terrain.DOOR -> invalid
 *   level.traps.get(npc.pos) != null || !level.passable[npc.pos]
 *     || level.map[npc.pos] == Terrain.EMPTY_SP -> invalid
 * The bounds guard replaces upstream's out-of-array read; valid room cells
 * never rely on it.
 */
export function isWandmakerNpcCellValid(query: WandmakerNpcCellQuery): boolean {
	const { cell, width, entrance, terrain, solid, passable, hasTrap } = query
	if (!Number.isSafeInteger(cell) || cell < 0 || cell >= terrain.length) return false
	if (cell === entrance || solid[cell] === true) return false
	for (const offset of [-width, -1, 1, width]) {
		const neighbor = cell + offset
		if (neighbor >= 0 && neighbor < terrain.length && terrain[neighbor] === Terrain.DOOR) {
			return false
		}
	}
	if (hasTrap || passable[cell] !== true || terrain[cell] === Terrain.EMPTY_SP) return false
	return true
}

/* -------------------------------------------------------------------------- */
/* Quest progress (active)                                                   */
/* -------------------------------------------------------------------------- */

export interface WandmakerActiveContext {
	/** `Dungeon.level instanceof RegularLevel`. */
	readonly isRegularLevel: boolean
	/** `Dungeon.hero != null`. */
	readonly heroPresent: boolean
	/** `((RegularLevel) level).room(hero.pos)` kind, or null when outside a quest room. */
	readonly heroRoom: WandmakerQuestRoomKind | null
	readonly hasDustGhostSpawner?: boolean
	readonly hasNewbornFireElemental?: boolean
	readonly inventoryCandleCount?: number
	readonly ritualRoomHeapCandleCount?: number
	readonly hasLiveRotHeart?: boolean
}

function requireCount(value: number | undefined, label: string): number {
	if (value === undefined) return 0
	if (!Number.isSafeInteger(value) || value < 0) {
		throw new RangeError(`${label} must be a non-negative integer`)
	}
	return value
}

/**
 * `Wandmaker.Quest.active()` for one type. The caller still has to check that
 * wand1/wand2 are non-null; `WandmakerQuest.active` does that before delegating.
 */
export function wandmakerQuestActive(
	type: WandmakerQuestType,
	context: WandmakerActiveContext,
): boolean {
	if (!context.isRegularLevel || !context.heroPresent) return false
	switch (type) {
		case 1:
			if (context.heroRoom === 'MassGraveRoom') return true
			return context.hasDustGhostSpawner === true
		case 2: {
			if (context.hasNewbornFireElemental === true) return true
			if (context.heroRoom !== 'RitualSiteRoom') return false
			const inventory = requireCount(context.inventoryCandleCount, 'inventoryCandleCount')
			const heaps = requireCount(context.ritualRoomHeapCandleCount, 'ritualRoomHeapCandleCount')
			return inventory >= WANDMAKER_CANDLE_SPEC.quantityForRitual
				|| heaps >= WANDMAKER_CANDLE_SPEC.quantityForRitual
		}
		case 3:
			return context.heroRoom === 'RotGardenRoom' && context.hasLiveRotHeart === true
	}
}

/* -------------------------------------------------------------------------- */
/* Save contract                                                             */
/* -------------------------------------------------------------------------- */

export interface WandmakerQuestSave {
	readonly schema: typeof WANDMAKER_QUEST_SCHEMA
	readonly version: typeof WANDMAKER_QUEST_VERSION
	readonly spawned: boolean
	readonly type?: WandmakerQuestType
	readonly given?: boolean
	readonly wand1?: ItemState | null
	readonly wand2?: ItemState | null
	readonly ritualPos?: number
}

export type WandmakerQuestStage =
	| 'unspawned'
	| 'awaiting-quest'
	| 'quest-given'
	| 'reward-unavailable'
	| 'completed'

export interface WandmakerQuestSnapshot {
	readonly spawned: boolean
	readonly type: WandmakerQuestType | null
	readonly given: boolean
	readonly wand1: ItemState | null
	readonly wand2: ItemState | null
	readonly ritualPos: number | null
	readonly stage: WandmakerQuestStage
	readonly landmark: typeof WANDMAKER_LANDMARK
}

/* -------------------------------------------------------------------------- */
/* Dependency injection                                                      */
/* -------------------------------------------------------------------------- */

export type WandmakerRandom = GeneratorRandom

export interface WandmakerItemGenerator {
	random(category: GeneratorCategory): GeneratorItemResult<ItemState>
	undoDrop(upstreamClass: string): void
}

export interface WandmakerGeneratorFactoryContext {
	readonly rng: WandmakerRandom
	readonly depth: number
}

export type WandmakerGeneratorFactory = (
	context: WandmakerGeneratorFactoryContext,
) => WandmakerItemGenerator

export interface WandmakerDependencies {
	readonly rng: WandmakerRandom
	/**
	 * Return the run's live ItemGenerator (WAND deck state intact). Its
	 * classFactories must be the explicitly injected item factory registry.
	 * Never call ItemGenerator.fullReset here.
	 */
	readonly generatorFactory: WandmakerGeneratorFactory
	/**
	 * `Room` passed to `Wandmaker.Quest.spawnWandmaker(this, roomEntrance)`:
	 * PrisonLevel passes the EntranceRoom, not the quest room.
	 */
	readonly placementRoom: WandmakerPlacementRoom | (() => WandmakerPlacementRoom)
	/** `Level.pointToCell(room.random(dist))`, including the level's width. */
	readonly pointToCell: (x: number, y: number) => Cell
	readonly entranceCell: Cell
	/** All Level checks for the cell except the entrance-cell equality check. */
	readonly isNpcCellValid: (cell: Cell) => boolean
	/** Safety bound for upstream's potentially unbounded dist=0 loop. Default 1000. */
	readonly maxPlacementAttempts?: number
	/** Safety bound for the duplicate-wand-class loop. Default 1000. */
	readonly maxWandGenerationAttempts?: number
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                    */
/* -------------------------------------------------------------------------- */

export type WandmakerErrorCode =
	| 'missing-dependency'
	| 'invalid-depth'
	| 'spawn-placement-exhausted'
	| 'invalid-placement-room'
	| 'invalid-save'
	| 'incompatible-version'
	| 'reward-generation-failed'
	| 'reward-generation-exhausted'
	| 'invalid-state'

export class WandmakerError extends Error {
	readonly code: WandmakerErrorCode

	constructor(code: WandmakerErrorCode, message: string) {
		super(message)
		this.name = 'WandmakerError'
		this.code = code
	}
}

/* -------------------------------------------------------------------------- */
/* Outcome types                                                             */
/* -------------------------------------------------------------------------- */

export type WandmakerRoomSpawnReason =
	| 'room-added'
	| 'type-retained-room-added'
	| 'already-spawned'
	| 'spawn-depth-outside-prison'
	| 'chance-failed'

export interface WandmakerRoomSpawnOutcome {
	/** True when this call appended a quest room descriptor. */
	readonly roomAdded: boolean
	readonly reason: WandmakerRoomSpawnReason
	readonly type: WandmakerQuestType | null
	readonly room: WandmakerQuestRoomSpec | null
	readonly questRoomSpawned: boolean
	readonly state: WandmakerQuestSnapshot
	readonly gaps: readonly WandmakerGap[]
}

export type WandmakerNpcSpawnReason = 'placed' | 'quest-room-not-spawned'

export interface WandmakerNpcSpawnOutcome {
	readonly spawned: boolean
	readonly reason: WandmakerNpcSpawnReason
	readonly npc: WandmakerActorSpawn | null
	readonly placementAttempts: number
	readonly wand1: ItemState | null
	readonly wand2: ItemState | null
	readonly state: WandmakerQuestSnapshot
	readonly gaps: readonly WandmakerGap[]
}

export type WandmakerInteractKind =
	| 'not-spawned'
	| 'silent'
	| 'quest-dialogue'
	| 'quest-reminder'
	| 'reward-window'
	| 'quest-completed'

export interface WandmakerRewardOption {
	readonly slot: 'wand1' | 'wand2'
	readonly item: ItemState
}

export interface WandmakerInteractContext {
	readonly isHero: boolean
	/** `Item` presence in `Dungeon.hero.belongings` for the current quest type. */
	readonly hasQuestItem?: boolean
	readonly heroClass?: WandmakerHeroClass
	/** `Messages.titleCase(Dungeon.hero.name())`; only used by intro/reminder. */
	readonly heroName?: string
}

export interface WandmakerInteractOutcome {
	readonly kind: WandmakerInteractKind
	readonly turnToHero: boolean
	readonly introPages: readonly WandmakerDialogue[]
	readonly reminder: WandmakerDialogue | null
	readonly rewardDialogue: WandmakerRewardDialogue | null
	readonly rewardOptions: readonly WandmakerRewardOption[]
	readonly cancel: 'allowed' | 'not-applicable'
	readonly material: WandmakerQuestItemRuntimeEntry | null
	readonly state: WandmakerQuestSnapshot
	readonly gaps: readonly WandmakerGap[]
}

export interface WandmakerRewardSelectionContext {
	readonly slot: 'wand1' | 'wand2'
	readonly heroId: ActorId
	readonly levelId: LevelId
	/** `wandmaker.pos`, used only when `doPickUp` fails. */
	readonly npcCell: Cell
	/** The concrete inventory Item to detach (upstream `questItem.detach(backpack)`). */
	readonly questItemId?: ItemId
	/** WndWandmaker button guard. Defaults true (confirm after the window opened). */
	readonly hasQuestItem?: boolean
	/** `Item.doPickUp(hero)` result. Defaults true. */
	readonly canPickUp?: (item: ItemState) => boolean
	readonly heroName?: string
}

export interface WandmakerRewardSelectionOutcome {
	readonly selected: boolean
	readonly reason:
		| 'selected'
		| 'no-reward-window'
		| 'quest-completed'
		| 'slot-empty'
		| 'quest-item-missing'
	readonly item: ItemState | null
	readonly detachedQuestItemId: ItemId | null
	readonly farewell: WandmakerDialogueText | null
	readonly npcDestroyed: boolean
	readonly removeLandmark: boolean
	readonly scoreDelta: number
	readonly state: WandmakerQuestSnapshot
	readonly gaps: readonly WandmakerGap[]
}

export interface WandmakerCancelOutcome {
	readonly cancelled: boolean
	readonly reason: 'cancelled' | 'no-reward-window'
	readonly state: WandmakerQuestSnapshot
	readonly gaps: readonly WandmakerGap[]
}

/* -------------------------------------------------------------------------- */
/* Internal state/helpers                                                    */
/* -------------------------------------------------------------------------- */

interface MutableWandmakerQuestState {
	spawned: boolean
	type: WandmakerQuestType | 0
	given: boolean
	wand1: ItemState | null
	wand2: ItemState | null
	ritualPos: number | null
}

function initialState(): MutableWandmakerQuestState {
	return {
		spawned: false,
		type: 0,
		given: false,
		wand1: null,
		wand2: null,
		ritualPos: null,
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isItemStateLike(value: unknown): value is ItemState {
	if (!isRecord(value)) return false
	return typeof value.id === 'string'
		&& typeof value.typeId === 'string'
		&& Number.isSafeInteger(value.quantity)
		&& Number.isSafeInteger(value.level)
		&& typeof value.levelKnown === 'boolean'
		&& typeof value.cursed === 'boolean'
		&& typeof value.cursedKnown === 'boolean'
		&& typeof value.identified === 'boolean'
		&& isRecord(value.location)
		&& Array.isArray(value.components)
}

function cloneItem(item: ItemState): ItemState {
	const components = item.components.map(component => Object.freeze({
		...component,
		data: cloneJsonObject(component.data),
	}))
	return Object.freeze({
		...item,
		location: Object.freeze({ ...item.location }),
		components: Object.freeze(components),
	})
}

function cloneJsonValue(value: unknown): unknown {
	if (Array.isArray(value)) return Object.freeze(value.map(cloneJsonValue))
	if (isRecord(value)) return cloneJsonObject(value)
	return value
}

function cloneJsonObject(value: Readonly<Record<string, unknown>>): JsonObject {
	const data: { [key: string]: unknown } = {}
	for (const [key, entry] of Object.entries(value)) data[key] = cloneJsonValue(entry)
	return Object.freeze(data) as JsonObject
}

function parseItem(value: unknown, label: string): ItemState | null {
	if (value === null || value === undefined) return null
	if (!isItemStateLike(value)) throw new WandmakerError('invalid-save', `Invalid saved ${label}`)
	return cloneItem(value)
}

function mapGeneratorGap(gap: GeneratorGap): WandmakerGap {
	return Object.freeze({
		code: `generator-${gap.kind}`,
		area: 'reward',
		severity: 'blocker',
		detail: `${gap.upstreamClass}: ${gap.note}`,
	})
}

function readPlacementRoom(
	dependency: WandmakerDependencies,
): WandmakerPlacementRoom {
	const room = typeof dependency.placementRoom === 'function'
		? dependency.placementRoom()
		: dependency.placementRoom
	if (!isRecord(room)) {
		throw new WandmakerError('invalid-placement-room', 'placementRoom must be bounds')
	}
	for (const key of ['left', 'top', 'right', 'bottom'] as const) {
		if (!Number.isSafeInteger(room[key])) {
			throw new WandmakerError('invalid-placement-room', `placementRoom.${key} must be an integer`)
		}
	}
	return room as unknown as WandmakerPlacementRoom
}

function validateDependencies(dependency: WandmakerDependencies): void {
	if (!isRecord(dependency)) {
		throw new WandmakerError('missing-dependency', 'WandmakerDependencies object is required')
	}
	for (const key of [
		'rng',
		'generatorFactory',
		'placementRoom',
		'pointToCell',
		'entranceCell',
		'isNpcCellValid',
	] as const) {
		const value = dependency[key]
		if (value === undefined || value === null) {
			throw new WandmakerError('missing-dependency', `WandmakerDependencies.${key} is required`)
		}
	}
	if (typeof dependency.rng !== 'object') {
		throw new WandmakerError('missing-dependency', 'WandmakerDependencies.rng must be a GeneratorRandom')
	}
	for (const key of ['generatorFactory', 'pointToCell', 'isNpcCellValid'] as const) {
		if (typeof dependency[key] !== 'function') {
			throw new WandmakerError('missing-dependency', `WandmakerDependencies.${key} must be a function`)
		}
	}
	if (!Number.isSafeInteger(dependency.entranceCell)) {
		throw new WandmakerError('missing-dependency', 'entranceCell must be an integer cell')
	}
	const maxPlacement = dependency.maxPlacementAttempts ?? 1000
	if (!Number.isSafeInteger(maxPlacement) || maxPlacement <= 0) {
		throw new WandmakerError('missing-dependency', 'maxPlacementAttempts must be a positive integer')
	}
	const maxWands = dependency.maxWandGenerationAttempts ?? 1000
	if (!Number.isSafeInteger(maxWands) || maxWands <= 0) {
		throw new WandmakerError('missing-dependency', 'maxWandGenerationAttempts must be a positive integer')
	}
}

/* -------------------------------------------------------------------------- */
/* WandmakerQuest                                                            */
/* -------------------------------------------------------------------------- */

interface DrawnWand {
	readonly item: ItemState | null
	readonly upstreamClass: string
}

export class WandmakerQuest {
	private readonly dependency: WandmakerDependencies
	private state: MutableWandmakerQuestState
	/** Upstream transient `Wandmaker.Quest.questRoomSpawned` (never saved). */
	private questRoomSpawned = false
	/**
	 * Transient completion marker. Upstream has no field: `complete()` clears
	 * the two wands and destroys the NPC. Keeping the flag avoids treating a
	 * generation-gap state (both wands null before any reward) as completed.
	 * `restore` infers it from spawned+given+both-null exactly like a real
	 * completed save.
	 */
	private delivered = false
	private generator: WandmakerItemGenerator | null = null

	constructor(dependency: WandmakerDependencies, options: { readonly save?: unknown } = {}) {
		validateDependencies(dependency)
		this.dependency = dependency
		this.state = initialState()
		if (options.save !== undefined) this.restore(options.save)
	}

	get rng(): WandmakerRandom {
		return this.dependency.rng
	}

	snapshot(): WandmakerQuestSnapshot {
		return Object.freeze({
			spawned: this.state.spawned,
			type: this.state.type === 0 ? null : this.state.type,
			given: this.state.given,
			wand1: this.state.wand1 === null ? null : cloneItem(this.state.wand1),
			wand2: this.state.wand2 === null ? null : cloneItem(this.state.wand2),
			ritualPos: this.state.type === 2 ? this.state.ritualPos : null,
			stage: this.stage(),
			landmark: WANDMAKER_LANDMARK,
		})
	}

	stage(): WandmakerQuestStage {
		if (!this.state.spawned) return 'unspawned'
		if (!this.state.given) return 'awaiting-quest'
		if (this.delivered) return 'completed'
		const first = this.state.wand1 !== null
		const second = this.state.wand2 !== null
		if (first && second) return 'quest-given'
		return 'reward-unavailable'
	}

	/**
	 * `Wandmaker.Quest.spawnRoom(PrisonLevel.initRooms)`.
	 *
	 * Exact order:
	 *   questRoomSpawned = false
	 *   if (spawned) no draw
	 *   else if (type != 0) add room, no draw
	 *   else if (depth > 6 && Random.Int(10 - depth) == 0) { if (type == 0) type = Random.Int(3)+1; add room }
	 * The depth guard only suppresses draws outside PrisonLevel, where upstream
	 * never calls this method.
	 */
	spawnRoom(depth: number): WandmakerRoomSpawnOutcome {
		this.questRoomSpawned = false
		if (this.state.spawned) {
			return this.roomOutcome(false, 'already-spawned', null, null)
		}
		if (this.state.type !== 0) {
			this.questRoomSpawned = true
			return this.roomOutcome(true, 'type-retained-room-added', this.state.type, wandmakerQuestRoomSpec(this.state.type))
		}
		if (!isWandmakerQuestSpawnDepth(depth)) {
			return this.roomOutcome(false, 'spawn-depth-outside-prison', null, null, [Object.freeze({
				code: 'spawn-depth-outside-prison',
				area: 'placement',
				severity: 'blocker',
				detail: `Wandmaker.Quest.spawnRoom is only called by PrisonLevel on depths 7-9; depth ${depth} consumed no RNG and added no room.`,
			})])
		}
		const roll = this.dependency.rng.Int(10 - depth)
		if (roll !== 0) {
			return this.roomOutcome(false, 'chance-failed', null, null)
		}
		const type = wandmakerQuestTypeForRoll(this.dependency.rng.Int(3))
		this.state.type = type
		this.questRoomSpawned = true
		return this.roomOutcome(true, 'room-added', type, wandmakerQuestRoomSpec(type))
	}

	private roomOutcome(
		roomAdded: boolean,
		reason: WandmakerRoomSpawnReason,
		type: WandmakerQuestType | null,
		room: WandmakerQuestRoomSpec | null,
		gaps: readonly WandmakerGap[] = [],
	): WandmakerRoomSpawnOutcome {
		return Object.freeze({
			roomAdded,
			reason,
			type,
			room,
			questRoomSpawned: this.questRoomSpawned,
			state: this.snapshot(),
			gaps: Object.freeze([...gaps]),
		})
	}

	/**
	 * `Wandmaker.Quest.spawnWandmaker(level, roomEntrance)`.
	 *
	 * Placement draws two `IntRange` calls per attempt (`room.random(dist)`).
	 * After 31 failed attempts `tries > 30` resets tries and decrements dist
	 * (2 -> 1 -> 0); dist 0 retries forever upstream, so a safety bound exists.
	 */
	spawnWandmaker(context: { readonly depth?: number } = {}): WandmakerNpcSpawnOutcome {
		if (!this.questRoomSpawned) {
			return this.npcOutcome(false, 'quest-room-not-spawned', null, 0, [], [null, null])
		}
		// Upstream clears this flag immediately after entering the branch.
		this.questRoomSpawned = false

		const room = readPlacementRoom(this.dependency)
		const maxAttempts = this.dependency.maxPlacementAttempts ?? 1000
		let tries = 0
		let dist = 2
		let attempts = 0
		let cell: Cell = -1
		for (;;) {
			attempts++
			if (attempts > maxAttempts) {
				throw new WandmakerError(
					'spawn-placement-exhausted',
					`Wandmaker placement exhausted ${maxAttempts} attempts`,
				)
			}
			if (tries > 30 && dist > 0) {
				tries = 0
				dist--
			}
			const minX = room.left + dist
			const maxX = room.right - dist
			const x = minX + this.dependency.rng.Int(maxX - minX + 1)
			const minY = room.top + dist
			const maxY = room.bottom - dist
			const y = minY + this.dependency.rng.Int(maxY - minY + 1)
			cell = this.dependency.pointToCell(x, y)
			const valid = cell !== this.dependency.entranceCell
				&& this.dependency.isNpcCellValid(cell)
			tries++
			if (valid) break
		}

		const gaps: WandmakerGap[] = []
		const depth = context.depth ?? 1
		if (!Number.isSafeInteger(depth) || depth < 0) {
			throw new WandmakerError('invalid-depth', `spawnWandmaker depth must be a non-negative integer, received ${depth}`)
		}

		let wand1: ItemState | null = null
		let wand2: ItemState | null = null
		try {
			this.generator = this.dependency.generatorFactory({ rng: this.dependency.rng, depth })
			const first = this.drawWand(gaps, 'wand1')
			if (first.item === null) {
				gaps.push(Object.freeze({
					code: 'wand1-generation-gap',
					area: 'reward',
					severity: 'blocker',
					detail: `Generator WAND produced no wand1 item (${first.upstreamClass}); no substitute reward is used.`,
				}))
			} else {
				wand1 = this.applyWandmakerUpgrade(first.item, gaps, 'wand1')
				wand2 = this.generateSecondWand(first.upstreamClass, gaps)
			}
		} catch (error) {
			if (error instanceof WandmakerError) throw error
			throw new WandmakerError('reward-generation-failed', `Wand generation failed: ${String(error)}`)
		}

		this.state.spawned = true
		this.state.given = false
		this.state.wand1 = wand1
		this.state.wand2 = wand2
		this.delivered = false

		const npc: WandmakerActorSpawn = Object.freeze({
			upstreamClass: WANDMAKER_ACTOR_SPEC.upstreamClass,
			suggestedContentId: WANDMAKER_SUGGESTED_CONTENT_ID,
			landmark: WANDMAKER_LANDMARK,
			cell,
			placementRoom: 'EntranceRoom' as const,
			spec: WANDMAKER_ACTOR_SPEC,
			source: 'actors/mobs/npcs/Wandmaker.java' as const,
		})
		return this.npcOutcome(true, 'placed', npc, attempts, gaps, [wand1, wand2])
	}

	private npcOutcome(
		spawned: boolean,
		reason: WandmakerNpcSpawnReason,
		npc: WandmakerActorSpawn | null,
		placementAttempts: number,
		gaps: readonly WandmakerGap[],
		wands: readonly [ItemState | null, ItemState | null],
	): WandmakerNpcSpawnOutcome {
		return Object.freeze({
			spawned,
			reason,
			npc,
			placementAttempts,
			wand1: wands[0],
			wand2: wands[1],
			state: this.snapshot(),
			gaps: Object.freeze([...gaps]),
		})
	}

	private drawWand(gaps: WandmakerGap[], label: 'wand1' | 'wand2'): DrawnWand {
		if (this.generator === null) {
			throw new WandmakerError('invalid-state', 'generatorFactory was not initialized')
		}
		const result = this.generator.random('WAND')
		for (const gap of result.gaps) gaps.push(mapGeneratorGap(gap))
		if (!result.streamExact) {
			gaps.push(Object.freeze({
				code: `${label}-stream-inexact`,
				area: 'reward',
				severity: 'blocker',
				detail: `${label} (${result.upstreamClass}) reported streamExact=false; its item random() draws were not replayed.`,
			}))
		}
		return Object.freeze({
			item: result.item === null ? null : cloneItem(result.item),
			upstreamClass: result.upstreamClass,
		})
	}

	/**
	 * `while (wand2.getClass() == wand1.getClass()) { toUndo.add(wand2); wand2 = random(WAND); }
	 *  for (i : toUndo) undoDrop(i);`
	 */
	private generateSecondWand(firstClass: string, gaps: WandmakerGap[]): ItemState | null {
		if (this.generator === null) {
			throw new WandmakerError('invalid-state', 'generatorFactory was not initialized')
		}
		const generator = this.generator
		const maxAttempts = this.dependency.maxWandGenerationAttempts ?? 1000
		const toUndo: string[] = []
		let attempt = 0
		let second = this.drawWand(gaps, 'wand2')
		while (second.upstreamClass === firstClass) {
			toUndo.push(second.upstreamClass)
			attempt++
			if (attempt > maxAttempts) {
				throw new WandmakerError(
					'reward-generation-exhausted',
					`Second wand still matched ${firstClass} after ${maxAttempts} rerolls`,
				)
			}
			second = this.drawWand(gaps, 'wand2')
		}
		for (const upstreamClass of toUndo) generator.undoDrop(upstreamClass)
		if (second.item === null) {
			gaps.push(Object.freeze({
				code: 'wand2-generation-gap',
				area: 'reward',
				severity: 'blocker',
				detail: `Generator WAND produced no wand2 item (${second.upstreamClass}); no substitute reward is used.`,
			}))
			return null
		}
		return this.applyWandmakerUpgrade(second.item, gaps, 'wand2')
	}

	/**
	 * `wand.cursed = false; wand.upgrade()`.
	 *
	 * Wand.upgrade() always consumes `Random.Int(3)`. Starting from the factory
	 * state level=n, charges=initialCharges+n, the exact result is level=n+1 and
	 * charges=min(initialCharges+n+1, 10) == min(charges+1, 10).
	 */
	private applyWandmakerUpgrade(
		item: ItemState,
		gaps: WandmakerGap[],
		label: 'wand1' | 'wand2',
	): ItemState {
		this.dependency.rng.Int(3)
		if (item.charges === undefined) {
			gaps.push(Object.freeze({
				code: `${label}-charges-missing`,
				area: 'reward',
				severity: 'partial',
				detail: `${label} has no ItemState.charges; Wand.upgrade()'s curCharges+1 could not be applied.`,
			}))
		}
		const charges = item.charges === undefined ? undefined : Math.min(item.charges + 1, 10)
		return Object.freeze({
			...item,
			level: item.level + 1,
			cursed: false,
			...(charges === undefined ? {} : { charges }),
		})
	}

	/** `RitualSiteRoom.paint` assigns `CeremonialCandle.ritualPos` after the room is placed. */
	setRitualPosition(cell: Cell): WandmakerQuestSnapshot {
		if (!Number.isSafeInteger(cell) || cell < 0) {
			throw new WandmakerError('invalid-state', 'ritualPos must be a non-negative integer cell')
		}
		this.state.ritualPos = cell
		return this.snapshot()
	}

	/**
	 * `Wandmaker.interact`. Upstream sets `Quest.given = true` as soon as the
	 * first intro window is shown, so the next interaction is the reminder path
	 * unless the material is already carried.
	 */
	interact(context: WandmakerInteractContext): WandmakerInteractOutcome {
		if (!this.state.spawned) {
			return this.interactOutcome('not-spawned', false, [], null, null, [], 'not-applicable', null, [Object.freeze({
				code: 'wandmaker-not-spawned',
				area: 'engine',
				severity: 'blocker',
				detail: 'Wandmaker.interact is unreachable before spawnWandmaker; no NPC actor exists.',
			})])
		}
		if (!context.isHero) {
			return this.interactOutcome('silent', true, [], null, null, [], 'not-applicable', null, [])
		}
		const type = this.requireType()
		const material = WANDMAKER_QUEST_ITEM_RUNTIME[type]
		const runtimeGaps = materialRuntimeGaps(type)

		if (!this.state.given) {
			this.state.given = true
			const heroClass = context.heroClass ?? 'warrior'
			const pages = wandmakerIntroDialoguePages(type, heroClass, context.heroName ?? '英雄')
			return this.interactOutcome('quest-dialogue', true, pages, null, null, [], 'not-applicable', material, runtimeGaps)
		}

		if (this.delivered) {
			return this.interactOutcome('quest-completed', true, [], null, null, [], 'not-applicable', material, [
				...runtimeGaps,
				Object.freeze({
					code: 'wandmaker-npc-already-destroyed',
					area: 'engine',
					severity: 'info',
					detail: 'selectReward already destroyed the NPC; this interaction should be unreachable.',
				}),
			])
		}

		if (context.hasQuestItem === true) {
			const options: WandmakerRewardOption[] = []
			if (this.state.wand1 !== null) {
				options.push(Object.freeze({ slot: 'wand1' as const, item: cloneItem(this.state.wand1) }))
			}
			if (this.state.wand2 !== null) {
				options.push(Object.freeze({ slot: 'wand2' as const, item: cloneItem(this.state.wand2) }))
			}
			const rewardGaps = options.length === 0
				? [...runtimeGaps, Object.freeze({
					code: 'wand-generation-gap',
					area: 'reward',
					severity: 'blocker',
					detail: 'Both reward wand slots are empty. Upstream would render two empty ItemButtons; no fixed reward is substituted and completion is not claimed.',
				})]
				: runtimeGaps
			return this.interactOutcome(
				'reward-window',
				true,
				[],
				null,
				wandmakerRewardDialogue(type),
				options,
				'allowed',
				material,
				rewardGaps,
			)
		}
		return this.interactOutcome(
			'quest-reminder',
			true,
			[],
			wandmakerReminderDialogue(type, context.heroName ?? '英雄'),
			null,
			[],
			'not-applicable',
			material,
			runtimeGaps,
		)
	}

	private interactOutcome(
		kind: WandmakerInteractKind,
		turnToHero: boolean,
		introPages: readonly WandmakerDialogue[],
		reminder: WandmakerDialogue | null,
		rewardDialogue: WandmakerRewardDialogue | null,
		rewardOptions: readonly WandmakerRewardOption[],
		cancel: 'allowed' | 'not-applicable',
		material: WandmakerQuestItemRuntimeEntry | null,
		gaps: readonly WandmakerGap[],
	): WandmakerInteractOutcome {
		return Object.freeze({
			kind,
			turnToHero,
			introPages: Object.freeze([...introPages]),
			reminder,
			rewardDialogue,
			rewardOptions: Object.freeze([...rewardOptions]),
			cancel,
			material,
			state: this.snapshot(),
			gaps: Object.freeze([...gaps]),
		})
	}

	private requireType(): WandmakerQuestType {
		if (this.state.type === 0) {
			throw new WandmakerError('invalid-state', 'Spawned Wandmaker quest has no type')
		}
		return this.state.type
	}

	/** `Wandmaker.Quest.active()`: both wands exist and the type-specific condition holds. */
	active(context: WandmakerActiveContext): boolean {
		if (this.state.wand1 === null || this.state.wand2 === null) return false
		const type = this.state.type
		if (type === 0) return false
		return wandmakerQuestActive(type, context)
	}

	/** Raw per-type `active()` without the wand1/wand2 guard (for tests/integration). */
	static activeForType(type: WandmakerQuestType, context: WandmakerActiveContext): boolean {
		return wandmakerQuestActive(type, context)
	}

	/** `WndWandmaker.RewardWindow` Cancel: close the window, leave the quest untouched. */
	cancelReward(): WandmakerCancelOutcome {
		const canCancel = this.state.spawned
			&& this.state.given
			&& (this.state.wand1 !== null || this.state.wand2 !== null)
		return Object.freeze({
			cancelled: canCancel,
			reason: canCancel ? 'cancelled' as const : 'no-reward-window' as const,
			state: this.snapshot(),
			gaps: Object.freeze([]),
		})
	}

	/**
	 * `WndWandmaker.selectReward(reward)`: guard on the carried material, detach
	 * it, identify(false) the chosen wand, pick up or drop at the NPC cell,
	 * yell the farewell, destroy the NPC and `Quest.complete()`.
	 */
	selectReward(context: WandmakerRewardSelectionContext): WandmakerRewardSelectionOutcome {
		const gaps: WandmakerGap[] = []
		if (!this.state.spawned || !this.state.given) {
			return this.selectionOutcome('no-reward-window', null, null, false, 0, gaps)
		}
		if (this.delivered) {
			return this.selectionOutcome('quest-completed', null, null, false, 0, gaps)
		}
		if (context.hasQuestItem === false) {
			return this.selectionOutcome('quest-item-missing', null, null, false, 0, gaps)
		}
		const chosen = context.slot === 'wand1' ? this.state.wand1 : this.state.wand2
		if (chosen === null) {
			if (this.state.wand1 === null && this.state.wand2 === null) {
				gaps.push(Object.freeze({
					code: 'wand-generation-gap',
					area: 'reward',
					severity: 'blocker',
					detail: 'Both reward wand slots are empty; selection is rejected and no fixed reward is substituted.',
				}))
			}
			return this.selectionOutcome('slot-empty', null, null, false, 0, gaps)
		}

		const pickedUp = context.canPickUp?.(chosen) ?? true
		// Wand.identify(false): levelKnown = true, cursedKnown = true, curChargeKnown = true.
		const item = Object.freeze({
			...cloneItem(chosen),
			levelKnown: true,
			cursedKnown: true,
			location: pickedUp
				? Object.freeze({ kind: 'inventory' as const, ownerId: context.heroId, containerId: null })
				: Object.freeze({ kind: 'heap' as const, levelId: context.levelId, cell: context.npcCell }),
		}) as ItemState
		gaps.push(Object.freeze({
			code: 'wand-charge-known-not-modeled',
			area: 'persistence',
			severity: 'partial',
			detail: 'Wand.identify(false) sets curChargeKnown=true; ItemState stores no charge-known flag, so the engine must preserve it separately.',
		}))
		if (!pickedUp) {
			gaps.push(Object.freeze({
				code: 'reward-dropped-at-npc',
				area: 'engine',
				severity: 'info',
				detail: 'Item.doPickUp returned false; the reward is placed in a heap at wandmaker.pos.',
			}))
		}

		this.state.wand1 = null
		this.state.wand2 = null
		this.delivered = true
		const scoreDelta = this.state.type === 1 ? 2000 : 0
		return Object.freeze({
			selected: true,
			reason: 'selected' as const,
			item,
			detachedQuestItemId: context.questItemId ?? null,
			farewell: wandmakerFarewell(context.heroName ?? '英雄'),
			npcDestroyed: true,
			removeLandmark: true,
			scoreDelta,
			state: this.snapshot(),
			gaps: Object.freeze([...gaps]),
		})
	}

	private selectionOutcome(
		reason: WandmakerRewardSelectionOutcome['reason'],
		item: ItemState | null,
		detachedQuestItemId: ItemId | null,
		npcDestroyed: boolean,
		scoreDelta: number,
		gaps: readonly WandmakerGap[],
	): WandmakerRewardSelectionOutcome {
		return Object.freeze({
			selected: false,
			reason,
			item,
			detachedQuestItemId,
			farewell: null,
			npcDestroyed,
			removeLandmark: false,
			scoreDelta,
			state: this.snapshot(),
			gaps: Object.freeze([...gaps]),
		})
	}

	/** `Wandmaker.Quest.completed()`: both reward wands cleared by a completed delivery. */
	completed(): boolean {
		return this.state.spawned && this.state.given && this.delivered
	}

	/** `Wandmaker.Quest.complete()`: clears only the two wands. */
	complete(): WandmakerQuestSnapshot {
		this.state.wand1 = null
		this.state.wand2 = null
		this.delivered = true
		return this.snapshot()
	}

	/**
	 * `Wandmaker.Quest.reset()`: spawned=false, type=0, wands=null. Upstream
	 * deliberately leaves `given` untouched (spawnWandmaker clears it).
	 */
	reset(): WandmakerQuestSnapshot {
		this.state.spawned = false
		this.state.type = 0
		this.state.wand1 = null
		this.state.wand2 = null
		this.state.ritualPos = null
		this.questRoomSpawned = false
		this.delivered = false
		this.generator = null
		return this.snapshot()
	}

	/**
	 * Versioned web equivalent of `Wandmaker.Quest.storeInBundle`. Like
	 * upstream, only spawned/type/given/wands are written when spawned, and
	 * ritualpos is written only for type 2.
	 */
	save(): WandmakerQuestSave {
		const base = {
			schema: WANDMAKER_QUEST_SCHEMA,
			version: WANDMAKER_QUEST_VERSION,
			spawned: this.state.spawned,
		}
		if (!this.state.spawned) return Object.freeze(base)
		return Object.freeze({
			...base,
			type: this.requireType(),
			given: this.state.given,
			wand1: this.state.wand1 === null ? null : cloneItem(this.state.wand1),
			wand2: this.state.wand2 === null ? null : cloneItem(this.state.wand2),
			...(this.state.type === 2
				? { ritualPos: this.state.ritualPos ?? 0 }
				: {}),
		})
	}

	/** Restore a save payload. Unknown schema/version are rejected. */
	restore(save: unknown): WandmakerQuestSnapshot {
		const parsed = typeof save === 'string' ? JSON.parse(save) as unknown : save
		if (!isRecord(parsed)) {
			throw new WandmakerError('invalid-save', 'Wandmaker quest save must be an object')
		}
		if (parsed.schema !== WANDMAKER_QUEST_SCHEMA) {
			throw new WandmakerError('invalid-save', `Unexpected Wandmaker quest schema ${String(parsed.schema)}`)
		}
		if (parsed.version !== WANDMAKER_QUEST_VERSION) {
			throw new WandmakerError('incompatible-version', `Unsupported Wandmaker quest save version ${String(parsed.version)}`)
		}
		if (typeof parsed.spawned !== 'boolean') {
			throw new WandmakerError('invalid-save', 'spawned must be a boolean')
		}
		if (!parsed.spawned) {
			this.state = initialState()
			this.questRoomSpawned = false
			this.delivered = false
			this.generator = null
			return this.snapshot()
		}
		const type = parsed.type
		if (type !== 1 && type !== 2 && type !== 3) {
			throw new WandmakerError('invalid-save', 'Invalid Wandmaker quest type')
		}
		if (typeof parsed.given !== 'boolean') {
			throw new WandmakerError('invalid-save', 'given must be a boolean')
		}
		let ritualPos: number | null = null
		if (type === 2) {
			const saved = parsed.ritualPos === undefined ? 0 : parsed.ritualPos
			if (!Number.isSafeInteger(saved) || (saved as number) < 0) {
				throw new WandmakerError('invalid-save', 'Invalid ritualPos')
			}
			ritualPos = saved as number
		}
		const wand1 = parseItem(parsed.wand1, 'wand1')
		const wand2 = parseItem(parsed.wand2, 'wand2')
		this.state = {
			spawned: true,
			type,
			given: parsed.given,
			wand1,
			wand2,
			ritualPos,
		}
		// A real completed save has spawned+given and both wands null; upstream
		// stores no separate completion flag.
		this.delivered = parsed.given && wand1 === null && wand2 === null
		this.questRoomSpawned = false
		return this.snapshot()
	}

	/** Alias matching upstream naming. */
	store(): WandmakerQuestSave {
		return this.save()
	}

	/** Alias matching upstream naming. */
	restoreFromSave(save: unknown): WandmakerQuestSnapshot {
		return this.restore(save)
	}
}
