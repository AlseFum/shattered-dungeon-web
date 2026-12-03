/*
 * Shattered Dungeon Web — deterministic Sewer 1–4 / SewerBoss 5 map generation.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Dungeon.java
 *     (newLevel, seedForDepth)
 *   levels/Level.java (create, setSize, buildFlagMaps, transitions)
 *   levels/RegularLevel.java (build, initRooms, painter, mobLimit/createMobs,
 *     createItems — only the map-affecting portions are used here)
 *   levels/SewerLevel.java, levels/SewerBossLevel.java
 *   levels/painters/*, levels/rooms/**, levels/builders/**
 * at the pinned upstream commit.
 *
 *
 * used. The exact upstream layer-seed derivation is implemented; see the
 * fidelity notes below.
 */

import type {
	Cell,
	ComponentState,
	ContentId,
	Depth,
	HeapState,
	JsonObject,
	LevelTransition,
	MapState,
	MobLootCategory,
} from './contracts'
import {
	GameRandom,
	JavaRandom,
	scrambleSeed,
	type GameRandomState,
} from './random'
import { computeFov, circle8, distanceMap as gridDistanceMap, neighbours4, neighbours8, neighbours9, UNREACHABLE as GRID_UNREACHABLE } from './grid'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'
import { rollElementalKind } from './elemental'
import {
	ratSkullMobSpawnAltChance,
	mossyClumpOverrideNormalLevelChance,
	trapMechanismOverrideNormalLevelChance,
	nextMossyClumpFeeling,
	nextTrapMechanismFeeling,
	type LevelFeelingQueue,
} from './trinkets'
import { buildBossLevelLayout, type BossDepth, type BossLevelLayout } from './boss-levels'
import { Point, type GenerationRandom } from './rooms/geometry'
import {
	ConnectionRoom,
	DOOR_TYPES,
	LevelContext,
	Room,
	SpecialRoom,
	StandardRoom,
	SizeCategory,
	currentGenerationRandom,
	fillCells,
	fillRect,
	withGenerationRandom,
	type CustomTileSpec,
	type GeneratedHazardSpawn,
	type GeneratedItemSpawn,
	type GeneratedMobSpawn,
	type GeneratedTrap,
	type LevelFeeling,
} from './rooms/room'
import { paintDrawInside, paintFillRectInset, paintSetXY } from './rooms/painter'
import { ItemGenerator, type GeneratorRandom, type GeneratorCategory } from './item-generator'
import { randomMobLootUsingDefaults } from './mob-loot'
import { randomWeaponEnchantment } from './wealth-loot'
import { generateImpShopStock, IMP_SHOP_STOCK_COMPONENT_ID } from './engine-shop'
import { rollEquipmentRandom, rollNormalAffix } from './item-generator-equipment'
import { createItemGeneratorFactoryRegistry, rollArtifactRandom, rollRingOrWand } from './item-generator-factories'
import { createEquipmentGeneratorFactoryRegistry } from './item-generator-equipment'
import { ITEM_IDS, MOB_IDS } from './content-ids'
import { rosePetalDropCount } from './artifact-spellbook-rose'
import { championMobKindFor } from './content-mobs'
import {
	CHALLENGE_BITS,
	CHAMPION_MOBS_TO_CHAMPION_INITIAL,
	CHAMPION_TYPES,
	darknessTorchCount,
	growingChampionMultiplier,
	isChallenged,
	plantTakesRoot,
	rollForChampion,
	type ChampionType,
} from './challenges'
import { ITEM_DEFINITIONS } from './content-items'
import type { JournalState } from './journal-state'
import { documentAllPagesFound, found, journalPages, loreDocumentDropped } from './journal-state'
import { GUIDE_PAGE_NAMES, JOURNAL_DOCUMENT_IDS, type JournalDocumentId } from './journal-pages'
import type { ItemDefinition } from './content'
import type { ItemState } from './contracts'
import { normalizeLevelTransition } from './level-transitions'
import {
	WANDMAKER_QUEST_SCHEMA,
	WANDMAKER_QUEST_VERSION,
	WandmakerQuest,
	isWandmakerNpcCellValid,
	isWandmakerQuestSpawnDepth,
	type WandmakerDependencies,
	type WandmakerItemGenerator,
	type WandmakerPlacementRoom,
	type WandmakerQuestSave,
	type WandmakerQuestType,
} from './quest-wandmaker'
import {
	BLACKSMITH_STATIC_GAPS,
	blacksmithQuestRollsOnDepth,
	blacksmithQuestTypeForRoll,
	createInitialBlacksmithQuestSave,
	isBlacksmithQuestSave,
	type BlacksmithQuestSave,
	type BlacksmithQuestType,
} from './quest-blacksmith'
import { CavesPainter, CityPainter, HallsPainter, PrisonPainter, SewerPainter, TRAP_TYPES, type TrapDefinition } from './rooms/painter'
import {
	FigureEightBuilder,
	LoopBuilder,
	type RegularBuilder,
} from './rooms/builders'
import { connectionRoomTypeName, createConnectionRoom } from './rooms/connection'
import { createStandardRoom, standardRoomTypeName } from './rooms/standard-registry'
import {
	createEntranceRoom,
	createExitRoom,
	entranceExitRoomTypeName,
	setActiveGenerationDepth,
} from './rooms/entrance-exit'
import {
	GooBossRoom,
	RatKingRoom,
	SewerBossEntranceRoom,
	SewerBossExitRoom,
	randomGooRoom,
	sewerBossRoomTypeName,
} from './rooms/sewer-boss'
import {
	DemonSpawnerRoom,
	ShopRoom,
	chooseSpecialRoomKinds,
	createSpecialRoom,
	initializeSpecialRoomQueue,
	isPortedSpecialRoom,
	isShopRoom,
	specialRoomKind,
	type PortedSpecialRoom,
	type PortedSpecialRoomKind,
} from './rooms/special'
import {
	MazeConnectionRoom,
	chooseSecretRoomKind,
	createSecretRoom,
	initializeSecretRoomQueue,
	isPortedSecretRoom,
	secretRoomKind,
	type PortedSecretRoom,
	type PortedSecretRoomKind,
} from './rooms/secret'
import { ghostQuestOpenSpace, isGhostQuestSpawnDepth } from './quest-ghost'
import { shopOnLevel } from './shop'
import {
	generateLastLevel,
	LAST_LEVEL_DEPTH,
	LAST_LEVEL_TYPE_ID,
} from './last-level'
import { PlantsRoom } from './rooms/standard-extra-b'
import {
	PLANT_SEED_DECK_ORDER,
	PLANT_SEED_DEFAULT_PROBS,
	PLANT_SEEDS,
	PLANTS_ROOM_FORBIDDEN_SEEDS,
	type PlantKind,
	type PlantSeedKind,
} from './plants'

export type {
	CustomTileSpec,
	GeneratedItemSpawn,
	GeneratedMobSpawn,
	GeneratedTrap,
	LevelFeeling,
} from './rooms/room'
export { SizeCategory } from './rooms/room'

/** `Ghost.Quest.spawn`'s half of `SewerLevel.createMobs`; see sewerGhostQuestSpawn. */
export const GHOST_QUEST_SPAWN_LIMIT = 1000

export const GENERATION_SCHEMA = 'shattered-dungeon-web/generation' as const
export const GENERATION_VERSION = 1 as const
/** `MapState.components` entry produced by this generator. */
export const SEWER_GENERATION_COMPONENT_ID: ContentId = 'level:sewer-generation'

export type SeedMode = 'upstream-layer' | 'raw-layer'

export interface GenerateLevelOptions {
	/** Upstream feeling; defaults to NONE unless `rollFeeling` is enabled. */
	readonly feeling?: LevelFeeling
	/**
	 * Run the `Level.create()` feeling roll before `build()` (ordinary floors
	 * only). Upstream draws it after the pre-build item rolls; this port has no
	 * equivalent pre-build stream, so the roll is the first draw on the layer
	 * stream. MossyClump/TrapMechanism feeling overrides are not wired yet.
	 */
	readonly rollFeeling?: boolean
	/** `MossyClump` level and its persisted feeling queue, when carried. */
	readonly mossyClumpLevel?: number
	readonly mossyClumpQueue?: LevelFeelingQueue
	/** `TrapMechanism` level and its persisted feeling queue, when carried. */
	readonly trapMechanismFeelingLevel?: number
	readonly trapMechanismQueue?: LevelFeelingQueue
	/** `Dungeon.seed` as a Java long; `seedPlusOne` seeds the queue shuffle. */
	readonly feelingSeed?: bigint
	/**
	 * `upstream-layer` (default): treat `seed` as the run seed and derive the
	 * per-depth layer seed exactly like `Dungeon.seedForDepth`.
	 * `raw-layer`: treat `seed` as the layer seed itself (debug/reproduction).
	 */
	readonly seedMode?: SeedMode
	/** Floor-1 tutorial intro state affects unlocked entrance doors. Default false. */
	readonly tutorialIntro?: boolean
	/** Floor-2 guide page state affects unlocked entrance doors. Default true (found). */
	readonly guideSearchingFound?: boolean
	/**
	 * Per-save `journal/Document` page state (`engine:journal`). `EntranceRoom`
	 * reads it to gate the early Guidebook/Searching drops; absent means a fresh
	 * save (both drops happen). See journal-state.ts.
	 */
	readonly journal?: JournalState
	/**
	 * `RegularLevel.createItems` DriedRose petal block: the hero's carried rose
	 * `droppedPetals` when the upstream gate passes (identified, uncursed,
	 * `Ghost.Quest.completed()`), otherwise absent. The block still consumes its
	 * `Random.Long()` stream seed either way.
	 */
	readonly rosePetals?: number
	/** Safety bound for builder retries; upstream has no explicit bound. */
	readonly maxBuildAttempts?: number
	/**
	 * Port regular-mob placement. Defaults to true for depths 1–4. Set false to
	 * inspect the pure map before post-paint mob grass trampling; this is a
	 * debugging/handoff switch, not an upstream rule.
	 */
	readonly placeRegularMobs?: boolean
	/** Opt-in playtest layer for special/secret rooms. Direct parity generation defaults off; gameplay enables it. */
	readonly specialRooms?: boolean
	/**
	 * Run-scoped room queues and secret-room budgets (`SpecialRoom.runSpecials`,
	 * `SecretRoom.regionSecretsThisRun`). Persisted by the caller; generation
	 * rotates/consumes it and returns the new state.
	 */
	readonly runRooms?: RunRoomState
	/**
	 * The run's `Ghost.Quest` is already spawned. `Ghost.Quest.spawn` is skipped
	 * entirely (`if (!spawned && Dungeon.depth > 1 && ...)`), so no RNG is
	 * consumed for the chance roll or placement.
	 */
	readonly ghostQuestSpawned?: boolean
	/**
	 * The run's `Wandmaker.Quest` is already spawned (the dungeon already has a
	 * `mob:wandmaker` record, alive or after the reward). `Quest.spawnRoom` is
	 * skipped entirely, so no Int(10-depth)/Int(3) draws happen on later floors.
	 */
	readonly wandmakerQuestSpawned?: boolean
	/**
	 * The run's `Blacksmith.Quest` is already spawned (`quest:blacksmith` exists
	 * on an earlier Caves floor). `Quest.spawn` is skipped entirely, so no
	 * Int(15-depth)/Int(2) draws happen on later floors.
	 */
	readonly blacksmithQuestSpawned?: boolean
	/**
	 * The run's `Imp.Quest` is already spawned (`quest:imp` exists on an earlier
	 * City floor). The legacy `Imp.Quest.spawn` roll, alternative roll and ring
	 * generation are skipped entirely on later City floors.
	 */
	readonly impQuestSpawned?: boolean
	/** `ShopRoom.ChooseBag` result computed by the caller from the hero backpack. */
	readonly shopBag?: ContentId | null
	/** Missing `TimekeepersHourglass` sandbags to stock (0-5). */
	readonly shopSandBags?: number
	/** `Dungeon.challenges` for this floor (0 when absent). */
	readonly challengesMask?: number
	/** `RatSkull.trinketLevel()`: scales MobSpawner/Elemental alternate chances (-1 absent). */
	readonly ratSkullLevel?: number
	/** `TrapMechanism.trinketLevel()`: hidden-trap reveal chance (-1 absent). */
	readonly trapMechanismLevel?: number
	/** `MimicTooth.trinketLevel()`: mimic chances and stealthy mummies (-1 absent). */
	readonly mimicToothLevel?: number
	/**
	 * `Dungeon.mobsToChampion` before this floor's `createMob` calls. Defaults
	 * to `Dungeon.init`'s 1. The post-generation value is returned so the caller
	 * can persist it across floors.
	 */
	readonly mobsToChampion?: number
}

/** Persisted run state for upstream `SpecialRoom`/`SecretRoom` schedulers. */
export interface RunRoomState {
	/** `SpecialRoom.runSpecials` order (ported room kinds only). */
	readonly specialQueue: readonly PortedSpecialRoomKind[]
	/** `SecretRoom.regionSecretsThisRun` remaining per chapter (depths 1-4, 6-9, ...). */
	readonly secretRegionSecrets: readonly number[]
	/** `SecretRoom.runSecrets` order (ported room kinds only). */
	readonly secretQueue: readonly PortedSecretRoomKind[]
}

/**
 * Upstream `SecretRoom.baseRegionSecrets = {2, 2.25, 2.5, 2.75, 3}` (whole
 * number plus fractional chance for one extra secret per region).
 */
const SECRET_REGION_BASE: readonly number[] = Object.freeze([2, 2.25, 2.5, 2.75, 3])

/**
 * `SpecialRoom.initForRun()` + `SecretRoom.initForRun()` with the run-seed
 * derived RNG. Upstream reads the run-level RNG stream, which this port does not
 * model; `seedForDepth(seed, 0)` gives a deterministic, floor-independent seed.
 */
export function initializeRunRooms(seed: string): RunRoomState {
	const random = layerRandomFromSeed(seedForDepth(seed, 0))
	const specialQueue = initializeSpecialRoomQueue(random)
	const secretRegionSecrets = SECRET_REGION_BASE.map(base => {
		const whole = Math.trunc(base)
		return whole + (random.Float() < base - whole ? 1 : 0)
	})
	// Upstream SecretRoom.initForRun(): roll region budgets, then shuffle runSecrets.
	const secretQueue = initializeSecretRoomQueue(random)
	return { specialQueue, secretRegionSecrets, secretQueue }
}

/**
 * Upstream `SecretRoom.secretsForFloor(depth)`: distribute the region's
 * remaining secrets over its remaining floors, then `Float()` decides the
 * fractional rounding. Depth 1 never has a secret room.
 */
export function secretsForFloor(
	random: GenerationRandom,
	depth: number,
	budgets: readonly number[],
): { count: number; secretRegionSecrets: number[] } {
	const secretRegionSecrets = [...budgets]
	if (depth === 1) return { count: 0, secretRegionSecrets }
	const region = Math.trunc(depth / 5)
	const floor = depth % 5
	const floorsLeft = 5 - floor
	let secrets = secretRegionSecrets[region] ?? 0
	if (floorsLeft !== 0) {
		secrets = secrets / floorsLeft
		secrets = random.Float() < secrets % 1 ? Math.ceil(secrets) : Math.floor(secrets)
	}
	secretRegionSecrets[region] = (secretRegionSecrets[region] ?? 0) - Math.trunc(secrets)
	return { count: Math.trunc(secrets), secretRegionSecrets }
}

export type FidelityLevel = 'ported' | 'partial' | 'unverified'

export interface GenerationFidelity {
	/** How much of the map pipeline is a source translation. */
	readonly mapCore: FidelityLevel
	/** Whether this exact seed is known to match the upstream Java output. */
	readonly sameSeedAsUpstream: 'no' | 'unverified'
	/** Whether upstream's pre-build RNG prefix was reproduced. */
	readonly preBuildRng: 'exact' | 'omitted'
	readonly omitted: readonly string[]
}

export interface GeneratedRoomSummary {
	readonly type: string
	readonly kind: 'standard' | 'connection' | 'boss' | 'entrance' | 'exit' | 'special' | 'secret' | 'other'
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
	readonly sizeCat: SizeCategory | null
	readonly entrance: boolean
	readonly exit: boolean
}

/** `quest:wandmaker` map component payload (also returned by `generateLevel`). */
export interface GeneratedWandmakerQuest {
	readonly quest: WandmakerQuestSave
	readonly npcCell: Cell
	readonly room: {
		readonly kind: 'mass-grave' | 'ritual-site' | 'rot-garden'
		readonly left: number
		readonly top: number
		readonly right: number
		readonly bottom: number
	}
	readonly ritualPos: number | null
	readonly material: {
		readonly contentId: ContentId | null
		readonly placed: boolean
		readonly cells: readonly Cell[]
	}
	readonly gaps: readonly string[]
}

/** `quest:blacksmith` map component payload (also returned by `generateLevel`). */
export interface GeneratedBlacksmithQuest {
	readonly quest: BlacksmithQuestSave
	readonly npcCell: Cell
	readonly room: {
		readonly left: number
		readonly top: number
		readonly right: number
		readonly bottom: number
	}
	/** `BlacksmithRoom.paint`'s two `Generator.random(oneOf(ARMOR, WEAPON, MISSILE))` pedestals. */
	readonly pedestals: readonly {
		readonly cell: Cell
		readonly typeId: ContentId | null
		readonly level: number
	}[]
	readonly branchExitCell: Cell | null
	readonly gaps: readonly string[]
}

/**
 * `quest:imp` map component payload (also returned by `generateLevel`).
 *
 * The port generates the pinned upstream v4.0.0 Vault quest: six reward
 * options on the VaultFinalRoom pedestals, the City belongings handoff and the
 * EscapeCrystal score. The pre-v4 token exchange (`Imp.Quest.oldQuest`) is
 * retained only for legacy quest state. Remaining presentation and legacy
 * score gaps are listed in IMP_QUEST_STATIC_GAPS.
 */
export interface ImpRewardOption {
	readonly typeId: ContentId
	readonly level: number
	readonly cursed: boolean
	readonly identified: boolean
	readonly levelKnown?: boolean
	readonly charges?: number
	readonly enchantment?: string
	readonly glyph?: string
}

export interface GeneratedImpQuest {
	readonly quest: ImpQuestSave
	readonly rewardOptions: readonly ImpRewardOption[]
	readonly npcCell: Cell
	readonly room: {
		readonly left: number
		readonly top: number
		readonly right: number
		readonly bottom: number
	}
	/** `AmbitiousImpRoom`'s `BRANCH_EXIT` portal cell (the room center). */
	readonly branchExitCell: Cell
	readonly gaps: readonly string[]
}

export interface ImpQuestSave {
	readonly schema: typeof IMP_QUEST_SCHEMA
	readonly version: typeof IMP_QUEST_VERSION
	readonly spawned: boolean
	/** False for the generated v4 vault quest; true only for old saves. */
	readonly oldQuest: boolean
	/** Legacy `Imp.Quest.alternative` (absent for v4). */
	readonly alternative?: boolean
	readonly given: boolean
	readonly completed: boolean
	/** Legacy token-exchange reward (null for v4). */
	readonly reward: { readonly typeId: ContentId; readonly level: number } | null
	readonly score: number
	/** v4 `Imp.Quest.hazardFreebies` (default 2). */
	readonly hazardFreebies?: number
	/** v4 `Imp.Quest.mirrorUsed`. */
	readonly mirrorUsed?: boolean
	/** v4 five reward options dropped on the VaultFinalRoom pedestals. */
	readonly rewardOptions?: readonly ImpRewardOption[]
}

/**
 * One `RegularLevel.createItems` region-lore drop. The caller merges
 * `document` into `Dungeon.LimitedDrops.LORE_*` (`engine:journal.loreDropped`);
 * the item itself already carries `document`/`page` in its journal component.
 */
export interface LorePageDrop {
	readonly document: JournalDocumentId
	readonly page: string
	readonly cell: number
}

export interface GeneratedLevel {
	readonly map: MapState
	readonly mobSpawns: readonly GeneratedMobSpawn[]
	readonly itemSpawns: readonly GeneratedItemSpawn[]
	/** Cell of the entrance transition (the upstream `Level.entrance()`). */
	readonly entranceCell: Cell
	/** Cell of the regular exit transition, or 0 when absent. */
	readonly exitCell: Cell
	/** Exact upstream per-depth layer seed as a signed decimal Java long. */
	readonly layerSeed: string
	/** Contract RandomState after the ported portion (bottom/base first, top last). */
	readonly randomState: GameRandomState
	readonly rooms: readonly GeneratedRoomSummary[]
	readonly traps: readonly GeneratedTrap[]
	readonly hazards: readonly GeneratedHazardSpawn[]
	readonly customTiles: readonly CustomTileSpec[]
	readonly feeling: LevelFeeling
	readonly fidelity: GenerationFidelity
	/** Prison-depth Wandmaker quest room + NPC + rolled reward wands. */
	readonly wandmaker?: GeneratedWandmakerQuest
	/** Caves Blacksmith quest room + NPC + pedestal loot. */
	readonly blacksmith?: GeneratedBlacksmithQuest
	/** City Imp quest room + NPC + legacy token-exchange state. */
	readonly imp?: GeneratedImpQuest
	/** Ported special room (Crypt/Library/Treasury/Pool/Storage/Laboratory), absent on boss floors. */
	readonly specialRoom?: GeneratedSpecialRoom
	/** First ported secret room (Maze/Laboratory/Library). */
	readonly secretRoom?: GeneratedSecretRoom
	/** All secret rooms for this floor (`SecretRoom.secretsForFloor` budget). */
	readonly secretRooms?: readonly GeneratedSecretRoom[]
	/** Feeling queues consumed by the depth's feeling roll (MossyClump/TrapMechanism). */
	readonly feelingQueues?: { readonly mossyClump?: LevelFeelingQueue; readonly trapMechanism?: LevelFeelingQueue }
	/** Updated `SpecialRoom.runSpecials` / `SecretRoom.regionSecretsThisRun` / `runSecrets`. */
	readonly runRooms?: RunRoomState
	/**
	 * Region-lore pages dropped by `RegularLevel.createItems` this floor, with
	 * the `Dungeon.LimitedDrops.LORE_*` bookkeeping the caller must persist.
	 * At most one per floor (upstream `limit.dropped()` gate).
	 */
	readonly loreDropped?: readonly LorePageDrop[]
	/** `Dungeon.mobsToChampion` after this floor's champion rolls. */
	readonly mobsToChampion: number
}

export interface GeneratedSecretRoom {
	readonly kind: PortedSecretRoomKind
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
	readonly cells: readonly number[]
}

export interface GeneratedSpecialRoom {
	readonly kind: PortedSpecialRoomKind
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
	readonly cells: readonly number[]
}

export class LevelGenerationFailure extends Error {
	readonly attempts: number

	constructor(message: string, attempts: number) {
		super(message)
		this.name = 'LevelGenerationFailure'
		this.attempts = attempts
	}
}

/**
 * `Dungeon.seedForDepth(depth, branch)`: push the run seed, skip
 * `depth + 30*branch` longs, draw one long, pop. Branch defaults to the main
 * dungeon for existing callers. A local generator leaves gameplay RNG untouched.
 */
export function seedForDepth(seed: string, depth: number, branch = 0): string {
	if (!Number.isInteger(depth) || depth < 0 || depth > 1000) {
		throw new RangeError('depth must be a non-negative integer')
	}
	if (!Number.isSafeInteger(branch) || branch < 0 || !Number.isSafeInteger(depth + 30 * branch)) {
		throw new RangeError('branch must be a non-negative safe integer')
	}
	const runRandom = new JavaRandom(scrambleSeed(seed))
	for (let i = 0; i < depth + 30 * branch; i++) runRandom.nextLong()
	return runRandom.nextLong().toString(10)
}

/**
 * Build the layer generator equivalent to `Random.pushGenerator(layerSeed)`.
 * Upstream's unseeded `Random.pushGenerator()` draws entropy; the Web layer
 * generator uses the layer seed as its seed source so the separate stream
 * (`EntranceRoom.placeEarlyGuidePages`) stays deterministic per floor instead
 * of reading wall-clock entropy. This module never draws from the base
 * generator; the layer generator is the current/top generator.
 */
export function layerRandomFromSeed(layerSeed: string): GameRandom {
	const random = new GameRandom({ seedSource: () => BigInt(layerSeed) })
	random.pushGenerator(layerSeed)
	return random
}

function layerSeedFor(seed: string, depth: number, mode: SeedMode): string {
	if (mode === 'raw-layer') {
		// Validate as a Java long without interpreting it as a run seed.
		scrambleSeed(seed)
		return BigInt(seed.trim()).toString(10)
	}
	return seedForDepth(seed, depth)
}

function feelingOrDefault(options: GenerateLevelOptions): LevelFeeling {
	const feeling = options.feeling ?? 'none'
	if (
		feeling !== 'none' &&
		feeling !== 'chasm' &&
		feeling !== 'water' &&
		feeling !== 'grass' &&
		feeling !== 'dark' &&
		feeling !== 'large' &&
		feeling !== 'traps' &&
		feeling !== 'secrets'
	) {
		throw new RangeError(`unknown level feeling: ${String(feeling)}`)
	}
	return feeling
}

/**
 * `Level.create()` feeling roll (depth > 1, non-boss):
 * Int(14) -> 0..6 feelings; 7..13 draws MossyClump then TrapMechanism Floats.
 * The trinket override queues are not ported yet, so those draws resolve to NONE.
 */
interface FeelingRollInput {
	readonly mossyClumpLevel: number
	readonly mossyClumpQueue: LevelFeelingQueue | undefined
	readonly trapMechanismLevel: number
	readonly trapMechanismQueue: LevelFeelingQueue | undefined
	readonly seed: bigint
}

interface FeelingRollResult {
	readonly feeling: LevelFeeling
	readonly mossyClumpQueue?: LevelFeelingQueue
	readonly trapMechanismQueue?: LevelFeelingQueue
}

function rollLevelFeeling(random: GameRandom, input: FeelingRollInput): FeelingRollResult {
	const roll = random.Int(14)
	switch (roll) {
		case 0: return { feeling: 'chasm' }
		case 1: return { feeling: 'water' }
		case 2: return { feeling: 'grass' }
		case 3: return { feeling: 'dark' }
		case 4: return { feeling: 'large' }
		case 5: return { feeling: 'traps' }
		case 6: return { feeling: 'secrets' }
		default: {
			// Upstream pre-generates both Floats so Random is called consistently.
			const mossyChance = random.Float()
			const trapMechChance = random.Float()
			if (input.mossyClumpLevel >= 0 && input.mossyClumpQueue
				&& mossyChance < mossyClumpOverrideNormalLevelChance(input.mossyClumpLevel)) {
				const next = nextMossyClumpFeeling(random, input.mossyClumpQueue, input.seed)
				return { feeling: next.feeling, mossyClumpQueue: next.queue }
			}
			if (input.trapMechanismLevel >= 0 && input.trapMechanismQueue
				&& trapMechChance < trapMechanismOverrideNormalLevelChance(input.trapMechanismLevel)) {
				const next = nextTrapMechanismFeeling(random, input.trapMechanismQueue, input.seed)
				return { feeling: next.feeling, trapMechanismQueue: next.queue }
			}
			return { feeling: 'none' }
		}
	}
}

function standardRoomCount(random: GameRandom, feeling: LevelFeeling, depth: number): number {
	if (depth >= 21) {
		if (feeling === 'large') return 14
		return 8 + random.chances([2, 1])
	}
	if (depth >= 16) {
		if (feeling === 'large') return 12
		return 6 + random.chances([1, 3, 1])
	}
	if (depth >= 11) {
		if (feeling === 'large') return 11
		return 6 + random.chances([2, 1])
	}
	if (depth >= 6) {
		if (feeling === 'large') return 9
		return 5 + random.chances([1, 1])
	}
	if (feeling === 'large') return 9 // standardRooms(true)=6, then ceil(6*1.5)
	// `4 + Random.chances([1,3,1])`
	return 4 + random.chances([1, 3, 1])
}

/**
 * Upstream `SewerLevel/PrisonLevel/CavesLevel/CityLevel/HallsLevel`
 * trapClasses/trapChances, filtered to traps whose effects are ported.
 * Missing types (Pitfall, Geyser, Distortion) stay unregistered so the
 * generator never places an inert trap; see TRAPS-236.
 */
function standardTrapLoadout(depth: number): { classes: readonly TrapDefinition[]; chances: readonly number[] } {
	if (depth === 1) {
		return { classes: [TRAP_TYPES.WORN_DART], chances: [1] }
	}
	if (depth <= 5) {
		return {
			classes: [
				TRAP_TYPES.CHILLING, TRAP_TYPES.SHOCKING, TRAP_TYPES.TOXIC, TRAP_TYPES.WORN_DART,
				TRAP_TYPES.ALARM, TRAP_TYPES.OOZE,
				TRAP_TYPES.CONFUSION, TRAP_TYPES.FLOCK, TRAP_TYPES.SUMMONING, TRAP_TYPES.TELEPORTATION, TRAP_TYPES.GATEWAY,
			],
			chances: [4, 4, 4, 4, 2, 2, 1, 1, 1, 1, 1],
		}
	}
	if (depth <= 10) {
		return {
			classes: [
				TRAP_TYPES.CHILLING, TRAP_TYPES.SHOCKING, TRAP_TYPES.TOXIC, TRAP_TYPES.BURNING, TRAP_TYPES.POISON_DART,
				TRAP_TYPES.ALARM, TRAP_TYPES.OOZE, TRAP_TYPES.GRIPPING,
				TRAP_TYPES.CONFUSION, TRAP_TYPES.FLOCK, TRAP_TYPES.SUMMONING, TRAP_TYPES.TELEPORTATION, TRAP_TYPES.GATEWAY, TRAP_TYPES.GEYSER,
			],
			chances: [4, 4, 4, 4, 4, 2, 2, 2, 1, 1, 1, 1, 1, 1],
		}
	}
	if (depth <= 15) {
		return {
			classes: [
				TRAP_TYPES.BURNING, TRAP_TYPES.POISON_DART, TRAP_TYPES.FROST, TRAP_TYPES.STORM, TRAP_TYPES.CORROSION,
				TRAP_TYPES.GRIPPING, TRAP_TYPES.ROCKFALL, TRAP_TYPES.GUARDIAN,
				TRAP_TYPES.CONFUSION, TRAP_TYPES.SUMMONING, TRAP_TYPES.WARPING, TRAP_TYPES.PITFALL, TRAP_TYPES.GATEWAY, TRAP_TYPES.GEYSER,
			],
			chances: [4, 4, 4, 4, 4, 2, 2, 2, 1, 1, 1, 1, 1, 1],
		}
	}
	if (depth <= 20) {
		return {
			classes: [
				TRAP_TYPES.FROST, TRAP_TYPES.STORM, TRAP_TYPES.CORROSION, TRAP_TYPES.BLAZING, TRAP_TYPES.DISINTEGRATION,
				TRAP_TYPES.ROCKFALL, TRAP_TYPES.FLASHING, TRAP_TYPES.GUARDIAN, TRAP_TYPES.WEAKENING,
				TRAP_TYPES.DISARMING, TRAP_TYPES.SUMMONING, TRAP_TYPES.WARPING, TRAP_TYPES.CURSING, TRAP_TYPES.PITFALL, TRAP_TYPES.DISTORTION, TRAP_TYPES.GATEWAY, TRAP_TYPES.GEYSER,
			],
			chances: [4, 4, 4, 4, 4, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1],
		}
	}
	return {
		classes: [
			TRAP_TYPES.FROST, TRAP_TYPES.STORM, TRAP_TYPES.CORROSION, TRAP_TYPES.BLAZING, TRAP_TYPES.DISINTEGRATION,
			TRAP_TYPES.ROCKFALL, TRAP_TYPES.FLASHING, TRAP_TYPES.GUARDIAN, TRAP_TYPES.WEAKENING,
			TRAP_TYPES.DISARMING, TRAP_TYPES.SUMMONING, TRAP_TYPES.WARPING, TRAP_TYPES.CURSING, TRAP_TYPES.GRIM, TRAP_TYPES.PITFALL, TRAP_TYPES.DISTORTION, TRAP_TYPES.GATEWAY, TRAP_TYPES.GEYSER,
		],
		chances: [4, 4, 4, 4, 4, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1],
	}
}

function makeRegularBuilder(random: GameRandom, depth: number): RegularBuilder {
	let builder: RegularBuilder
	if (random.Int(2) === 0) {
		builder = new LoopBuilder().setLoopShape(2, random.Float(0, 0.65), random.Float(0, 0.5))
	} else {
		builder = new FigureEightBuilder().setLoopShape(2, random.Float(0.3, 0.8), 0)
	}
	builder.connectionRoomFactory = () => createConnectionRoom(random, depth)
	builder.mazeConnectionRoomFactory = () => new MazeConnectionRoom()
	return builder
}

function makeBossBuilder(random: GameRandom, depth: number): FigureEightBuilder {
	const builder = new FigureEightBuilder()
		.setLoopShape(2, random.Float(0.3, 0.8), 0)
		.setPathLength(1, [1])
		.setTunnelLength([1, 2], [1])
	builder.connectionRoomFactory = () => createConnectionRoom(random, depth)
	builder.mazeConnectionRoomFactory = () => new MazeConnectionRoom()
	return builder
}

function specialRoomCount(random: GameRandom, depth: number, feeling: LevelFeeling): number {
	const forceMax = feeling === 'large'
	if (depth >= 21) return (forceMax ? 3 : 2 + random.chances([1, 1])) + (forceMax ? 1 : 0)
	if (depth >= 16) return (forceMax ? 3 : 2 + random.chances([2, 1])) + (forceMax ? 1 : 0)
	if (depth >= 11) return (forceMax ? 3 : 2 + random.chances([4, 1])) + (forceMax ? 1 : 0)
	if (depth >= 6) return (forceMax ? 3 : 1 + random.chances([1, 3, 1])) + (forceMax ? 1 : 0)
	return (forceMax ? 2 : 1 + random.chances([1, 4])) + (forceMax ? 1 : 0)
}

function initRegularRooms(
	random: GameRandom,
	depth: number,
	feeling: LevelFeeling,
	withSpecialRooms: boolean,
	runRooms: RunRoomState | null,
	wandmaker: WandmakerRun | null,
	blacksmith: BlacksmithRun | null,
	imp: ImpRun | null,
	shopBag: ContentId | null = null,
	shopSandBags = 0,
): {
	rooms: Room[]
	builder: RegularBuilder
	specialRoom: PortedSpecialRoom | null
	secretRooms: PortedSecretRoom[]
	runRooms: RunRoomState | null
} {
	const builder = makeRegularBuilder(random, depth)
	const initRooms: Room[] = []
	initRooms.push(createEntranceRoom(random, depth))
	initRooms.push(createExitRoom(random, depth))

	const standards = standardRoomCount(random, feeling, depth)
	for (let i = 0; i < standards; i++) {
		let room: StandardRoom
		do {
			room = createStandardRoom(random, depth)
		} while (!room.setSizeCat(standards - i))
		i += room.sizeFactor() - 1
		initRooms.push(room)
	}

	// Shop rooms exist on `Dungeon.shopOnLevel()` depths and are added before the
	// run-scoped special room, matching RegularLevel.initRooms() ordering.
	if (withSpecialRooms && shopOnLevel(depth)) initRooms.push(new ShopRoom(depth, shopBag, shopSandBags))

	// Upstream order inside initRooms(): standards, shop, specials, then
	// `SecretRoom.secretsForFloor(depth)` instances appended after the specials.
	let specialRoom: PortedSpecialRoom | null = null
	const secretRooms: PortedSecretRoom[] = []
	let nextRunRooms = runRooms
	if (withSpecialRooms && runRooms) {
		const count = specialRoomCount(random, depth, feeling)
		const choice = chooseSpecialRoomKinds(random, runRooms.specialQueue, count)
		const specials = choice.kinds.map(kind => createSpecialRoom(kind))
		specialRoom = specials[0] ?? null
		initRooms.push(...specials)

		const secrets = secretsForFloor(random, depth, runRooms.secretRegionSecrets)
		// Upstream adds one secret room for the SECRETS level feeling.
		const secretCount = secrets.count + (feeling === 'secrets' ? 1 : 0)
		let secretQueue = [...runRooms.secretQueue]
		for (let i = 0; i < secretCount; i++) {
			const secret = chooseSecretRoomKind(random, secretQueue)
			secretQueue = secret.nextQueue
			const room = createSecretRoom(secret.kind)
			secretRooms.push(room)
			initRooms.push(room)
		}
		nextRunRooms = {
			specialQueue: choice.nextQueue,
			secretRegionSecrets: secrets.secretRegionSecrets,
			secretQueue,
		}
	}

	// `HallsLevel.initRooms` appends `new DemonSpawnerRoom()` after
	// `super.initRooms()`. It is deliberately outside the run-scoped special
	// queue, so every Halls 21-24 floor gets exactly one spawner room and no
	// queue draw is consumed. This port gates the whole special/secret room
	// layer behind the playtest `specialRooms` flag, so the spawner room follows
	// the same gate instead of appearing on strict realContent floors.
	if (withSpecialRooms && depth >= 21) {
		initRooms.push(new DemonSpawnerRoom())
	}

	// `PrisonLevel.initRooms` returns `Wandmaker.Quest.spawnRoom(super.initRooms())`,
	// so the quest room is appended after standards/shop/specials/secrets and
	// before `RegularLevel.build` shuffles the list.
	if (wandmaker) {
		const outcome = wandmaker.wiring.quest.spawnRoom(depth)
		if (outcome.roomAdded && outcome.type !== null) {
			initRooms.push(createWandmakerQuestRoom(outcome.type))
		}
	}

	// `CavesLevel.initRooms` returns `Blacksmith.Quest.spawn(super.initRooms())`.
	// The type is rolled exactly where upstream rolls it: after the regular room
	// list is assembled and before `RegularLevel.build` shuffles it.
	if (blacksmith && blacksmithQuestRollsOnDepth(depth) && random.Int(15 - depth) === 0) {
		blacksmith.type = blacksmithQuestTypeForRoll(random.Int(2))
		const questRoom = new BlacksmithRoom()
		blacksmith.room = questRoom
		initRooms.push(questRoom)
	}

	// `CityLevel.initRooms` returns `Imp.Quest.spawn(super.initRooms())`.
	// The pinned roll is `depth > 16 && Random.Int(20 - depth) == 0`; the legacy
	// alternative roll and heirloom-ring roll happen here, before the shuffle.
	if (imp && impQuestRollsOnDepth(depth) && random.Int(20 - depth) === 0) {
		const questRoom = new ImpRoom()
		imp.room = questRoom
		imp.rewardOptions = rollImpV4Rewards(random, depth)
		initRooms.push(questRoom)
	}

	random.shuffle(initRooms)
	return { rooms: initRooms, builder, specialRoom, secretRooms, runRooms: nextRunRooms }
}

function initBossRooms(
	random: GameRandom,
	depth: number,
	builder: FigureEightBuilder,
): Room[] {
	const initRooms: Room[] = []
	const entrance = new SewerBossEntranceRoom()
	const exit = new SewerBossExitRoom()
	initRooms.push(entrance, exit)

	const standards = 3 // SewerBossLevel.standardRooms(true)
	for (let i = 0; i < standards; i++) {
		const room = createStandardRoom(random, depth)
		room.setSizeCat(0, 0)
		initRooms.push(room)
	}

	const gooRoom: GooBossRoom = randomGooRoom(random)
	initRooms.push(gooRoom)
	builder.setLandmarkRoom(gooRoom)
	initRooms.push(new RatKingRoom())

	random.shuffle(initRooms)
	return initRooms
}

function buildWithRetries(
	roomsInput: Room[],
	builder: RegularBuilder,
	maxAttempts: number,
): Room[] | null {
	for (let attempt = 0; attempt < maxAttempts; attempt++) {
		for (const room of roomsInput) room.clearConnections()
		const built = builder.build([...roomsInput])
		if (built) return built
	}
	return null
}

/** One plant placed by a room paint (`Level.plant` without hero/lotus state). */
export interface GeneratedPlant {
	readonly kind: PlantKind
	readonly pos: Cell
}

/** Terrain codes `Level.plant()` clears to plain GRASS before placing. */
const PLANT_GENERATION_GRASS: readonly number[] = Object.freeze([
	Terrain.HIGH_GRASS,
	Terrain.FURROWED_GRASS,
	Terrain.EMPTY,
	Terrain.EMBERS,
	Terrain.EMPTY_DECO,
])

/**
 * `PlantsRoom.randomSeed()`: `Generator.randomUsingDefaults(SEED)` rejected and
 * redrawn while it rolls Firebloom.Seed. The weighted draw is the exact upstream
 * `Random.chances(defaultProbs)` call, so the layer stream ordering is kept.
 */
function plantsRoomRandomSeed(random: GenerationRandom): PlantSeedKind {
	for (;;) {
		const index = random.chances(PLANT_SEED_DEFAULT_PROBS)
		if (index < 0 || index >= PLANT_SEED_DECK_ORDER.length) {
			throw new LevelGenerationFailure('PlantsRoom seed deck produced no plant', 1)
		}
		const seed = PLANT_SEED_DECK_ORDER[index]!
		if (!PLANTS_ROOM_FORBIDDEN_SEEDS.includes(seed)) return seed
	}
}

/**
 * `Level.plant()` during level generation: no hero, traps or Lotus. Terrain is
 * normalized to GRASS before the NO_HERBALISM early return, exactly as
 * upstream, so levelgen RNG/terrain stays identical and only the plant entry is
 * withheld.
 */
function plantGeneratedSeed(level: LevelContext, seed: PlantSeedKind, cell: number, plants: GeneratedPlant[], challengesMask: number): void {
	if (cell < 0 || cell >= level.map.length) return
	const terrain = level.map[cell]!
	if (PLANT_GENERATION_GRASS.includes(terrain)) level.map[cell] = Terrain.GRASS
	if (!plantTakesRoot(challengesMask)) return
	plants.push({ kind: PLANT_SEEDS[seed].plant, pos: cell })
}

/**
 * Reproduce `PlantsRoom.paint`'s planting calls without editing the room class
 * (it is outside this batch's file scope).
 *
 * `Room.center()` draws `Int(2)` for each even dimension and the square-room
 * branch draws `Int(2)` too, so those draws are captured while the real paint
 * runs and replayed here instead of being re-drawn. The plant seed draws then
 * happen at the exact position upstream performs them: immediately after this
 * room's paint and before the next room paints.
 */
function paintPlantsRoom(level: LevelContext, room: PlantsRoom, plants: GeneratedPlant[], paint: (level: LevelContext) => void, challengesMask: number): void {
	const random = currentGenerationRandom()
	const intDraws: number[] = []
	const target = random as unknown as { Int: (...args: number[]) => number }
	const original = random.Int as (...args: number[]) => number
	target.Int = function (this: unknown, ...args: number[]): number {
		const value = original.apply(random, args)
		if (args.length === 1 && args[0] === 2) intDraws.push(value)
		return value
	}
	try {
		paint(level)
	} finally {
		delete (random as unknown as { Int?: unknown }).Int
	}

	const width = room.width()
	const height = room.height()
	const widthDraw = width % 2 === 0 ? (intDraws.shift() ?? 0) : 0
	const heightDraw = height % 2 === 0 ? (intDraws.shift() ?? 0) : 0
	const centerX = Math.trunc((room.left + room.right) / 2) + widthDraw
	const centerY = Math.trunc((room.top + room.bottom) / 2) + heightDraw
	const widthCell = level.width
	const plantAt = (x: number, y: number): void => {
		plantGeneratedSeed(level, plantsRoomRandomSeed(random), x + y * widthCell, plants, challengesMask)
	}

	if (Math.max(width, height) >= 9) {
		if (Math.min(width, height) >= 11) {
			// Four plants for very large rooms; both high-grass lines were painted.
			plantAt(centerX - 1, centerY - 1)
			plantAt(centerX + 1, centerY - 1)
			plantAt(centerX - 1, centerY + 1)
			plantAt(centerX + 1, centerY + 1)
		} else {
			// `width() > height() || (width() == height() && Random.Int(2) == 0)`.
			const vertical = width > height || (width === height && (intDraws.shift() ?? 0) === 0)
			if (vertical) {
				plantAt(centerX - 1, centerY)
				plantAt(centerX + 1, centerY)
			} else {
				plantAt(centerX, centerY - 1)
				plantAt(centerX, centerY + 1)
			}
		}
	} else {
		plantAt(centerX, centerY)
	}
}

/**
 * Hook each `PlantsRoom` instance's paint so its `Level.plant` calls run in the
 * same spot upstream performs them. The hook is per-generation and restored by
 * the room instance being discarded afterwards.
 */
function installPlantsRoomHooks(rooms: Room[], plants: GeneratedPlant[], challengesMask: number): void {
	for (const room of rooms) {
		if (!(room instanceof PlantsRoom)) continue
		const original = room.paint.bind(room)
		room.paint = (target: LevelContext): void => {
			paintPlantsRoom(target, room, plants, original, challengesMask)
		}
	}
}

/* -------------------------------------------------------------------------- */
/* Wandmaker quest rooms (PrisonLevel.initRooms -> Wandmaker.Quest.spawnRoom) */
/* -------------------------------------------------------------------------- */

const WANDMAKER_MOB_ID: ContentId = 'mob:wandmaker'
/** Versioned map component consumed by the engine talk path. */
export const WANDMAKER_QUEST_COMPONENT_ID: ContentId = 'quest:wandmaker'
const WANDMAKER_QUEST_COMPONENT_VERSION = 1
const WANDMAKER_ROOM_SOURCE = 'levels/rooms/quest'

function wandmakerMaterialContentId(type: WandmakerQuestType): ContentId {
	switch (type) {
		case 1: return ITEM_IDS.corpseDust
		case 2: return ITEM_IDS.embers
		case 3: return ITEM_IDS.rotberrySeed
	}
}

function questRoomTypeName(room: Room): 'mass-grave' | 'ritual-site' | 'rot-garden' | null {
	if (room instanceof MassGraveRoom) return 'mass-grave'
	if (room instanceof RitualSiteRoom) return 'ritual-site'
	if (room instanceof RotGardenRoom) return 'rot-garden'
	return null
}

function createWandmakerQuestRoom(type: WandmakerQuestType): Room {
	switch (type) {
		case 1: return new MassGraveRoom()
		case 2: return new RitualSiteRoom()
		case 3: return new RotGardenRoom()
	}
}

/**
 * `MassGraveRoom`: fixed 11x10 special room behind a barricade. The CorpseDust
 * material and the upstream skeleton heaps are placed during paint. Optional
 * `Generator.random()`/`randomArmor()` loot is rolled with the exact probability
 * draws but not materialised (the port has no live floor Generator during
 * generation); that gap is recorded in the quest component, never replaced.
 */
class MassGraveRoom extends SpecialRoom {
	override minWidth(): number { return 11 }
	override maxWidth(): number { return 11 }
	override minHeight(): number { return 10 }
	override maxHeight(): number { return 10 }

	/** Non-material loot the room could not materialise, reported by generation. */
	readonly omitted: string[] = []

	paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		const entrance = this.entrance()
		if (entrance) entrance.setType(DOOR_TYPES.BARRICADE)
		level.addItemToSpawn(ITEM_IDS.potionOfLiquidFlame, 1, `${WANDMAKER_ROOM_SOURCE}/MassGraveRoom.java`)

		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CUSTOM_DECO_EMPTY)

		fillCells(level, this.left + 1, this.top + 1, 3, 1, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 2, 2, 1, Terrain.WALL)
		fillCells(level, this.right - 3, this.top + 1, 3, 1, Terrain.WALL)
		fillCells(level, this.right - 2, this.top + 2, 2, 1, Terrain.WALL)
		level.map[level.pointToCell(new Point(this.left + 5, this.top))] = Terrain.WALL_DECO

		level.map[level.pointToCell(new Point(this.left + 3, this.top + 2))] = Terrain.STATUE
		level.map[level.pointToCell(new Point(this.right - 3, this.top + 2))] = Terrain.STATUE

		level.customTiles.push({
			kind: 'mass-grave-deco',
			left: this.left + 1,
			top: this.top,
			width: this.width() - 2,
			height: this.height() - 1,
		})
		for (const x of [this.left + 3, this.right - 3]) {
			level.customTerrain.push({ kind: 'statue-raised', left: x, top: this.top + 2, width: 1, height: 1 })
		}

		// 50% one skeleton, 50% two. `random(1)` is `Room.random(1)`.
		for (let i = 0; i <= random.Int(2); i++) {
			let pos: number
			let p: Point
			do {
				p = this.random(1)
				if (p.y <= this.top + 2) p.x = random.IntRange(this.left + 4, this.right - 4)
				pos = level.pointToCell(p)
			} while (p.y > this.top + 3 || level.findMob(pos) !== undefined)
			level.addMob('mob:skeleton' as ContentId, pos, `${WANDMAKER_ROOM_SOURCE}/MassGraveRoom.java`)
		}

		const place = (typeId: ContentId, quantity: number): void => {
			let pos: number
			let p: Point
			do {
				p = this.random(1)
				if (p.y <= this.top + 2) p.x = random.IntRange(this.left + 4, this.right - 4)
				pos = level.pointToCell(p)
			} while (p.y > this.top + 5 || level.itemCells.has(pos))
			level.drop(typeId, pos, quantity, `${WANDMAKER_ROOM_SOURCE}/MassGraveRoom.java`, 'skeleton')
		}

		// 100% corpse dust, 2x1 coin, 2x30% coin, 60% random item, 30% armor.
		place(ITEM_IDS.corpseDust, 1)
		place('item:gold' as ContentId, 1)
		place('item:gold' as ContentId, 1)
		if (random.Float() <= Math.fround(0.3)) {
			place('item:gold' as ContentId, random.IntRange(30 + level.depth * 10, 60 + level.depth * 20))
		}
		if (random.Float() <= Math.fround(0.3)) {
			place('item:gold' as ContentId, random.IntRange(30 + level.depth * 10, 60 + level.depth * 20))
		}
		if (random.Float() <= Math.fround(0.6)) {
			this.omitted.push('mass-grave-random-item')
		}
		if (random.Float() <= Math.fround(0.3)) {
			this.omitted.push('mass-grave-random-armor')
		}
	}

	override canConnectDirection(direction: number): boolean {
		return super.canConnectDirection(direction) && direction === Room.BOTTOM
	}

	override canConnectPoint(p: Point): boolean {
		// Upstream intentionally accepts any BOTTOM edge point within 2 of the center.
		return Math.abs(p.x - this.center().x) <= 2
	}

	override canConnect(room: Room): boolean {
		if (room.isEntrance()) return false
		// Must have at least 3 rooms between it and the entrance room.
		for (const r1 of room.connected.keys()) {
			if (r1.isEntrance()) return false
			for (const r2 of r1.connected.keys()) {
				if (r2.isEntrance()) return false
				for (const r3 of r2.connected.keys()) {
					if (r3.isEntrance()) return false
				}
			}
		}
		return super.canConnect(room)
	}
}

/**
 * `RitualSiteRoom`: standard room with a ritual marker. `paint` schedules the
 * four `CeremonialCandle`s that `RegularLevel.createItems` later places in a
 * standard room, and records `CeremonialCandle.ritualPos`.
 */
class RitualSiteRoom extends StandardRoom {
	ritualPos: number | null = null

	override minWidth(): number { return Math.max(super.minWidth(), 10) }
	override minHeight(): number { return Math.max(super.minHeight(), 10) }

	paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		fillRect(level, this, Terrain.WALL)
		paintFillRectInset(level, this, 1, Terrain.EMPTY)

		const validTop = new Array<boolean>(Math.max(10, this.width())).fill(true)
		for (const index of [0, 3, 6, 9]) if (index < validTop.length) validTop[index] = false
		for (const door of this.connected.values()) {
			if (!door) continue
			const index = door.x - this.left
			if (index < 0 || index >= validTop.length) continue
			if (door.y === this.top) validTop[index] = false
			else if (door.y <= this.top + 2) {
				if (door.x === this.left) validTop[1] = false
				else validTop[8] = false
			}
		}

		const topRow = new Point(this.left, this.top)
		let cageRow = random.Int(2)
		for (let i = this.left; i < this.right; i += 3) {
			topRow.x = i
			paintDrawInside(level, this, topRow, 2, Terrain.WALL)
			const a = topRow.x + 1 - this.left
			const b = topRow.x + 2 - this.left
			const validA = a >= 0 && a < validTop.length ? validTop[a] : true
			const validB = b >= 0 && b < validTop.length ? validTop[b] : true
			if (!validA && !validB) continue
			if (!validB) topRow.x += 1
			else if (!validA) topRow.x += 2
			else topRow.x += random.IntRange(1, 2)

			const chosen = topRow.x - this.left
			if (chosen >= 0 && chosen < validTop.length) validTop[chosen] = false
			if (cageRow === 0) {
				paintDrawInside(level, this, topRow, 2, Terrain.REGION_DECO)
			} else {
				level.customTerrain.push({ kind: 'ritual-table', left: topRow.x, top: topRow.y + 1, width: 1, height: 2 })
				paintDrawInside(level, this, topRow, 2, Terrain.CUSTOM_DECO)
			}
			cageRow--
		}

		let tries = 100
		do {
			const i = random.IntRange(1, 9)
			if (i < validTop.length && validTop[i]) {
				topRow.x = this.left + i
				paintDrawInside(level, this, topRow, 1, Terrain.REGION_DECO)
				tries = 0
			}
		} while (tries-- > 0)

		const c = this.center()
		c.y++
		level.customTiles.push({ kind: 'ritual-marker', left: c.x - 2, top: c.y - 2, width: 5, height: 5 })
		fillCells(level, c.x - 1, c.y - 1, 3, 3, Terrain.CUSTOM_DECO_EMPTY)
		// `Level.addItemToSpawn(new CeremonialCandle())` x4, placed later by
		// `RegularLevel.createItems` via `randomDropCell(StandardRoom.class)`.
		for (let i = 0; i < 4; i++) {
			level.addItemToSpawn(ITEM_IDS.ceremonialCandle, 1, `${WANDMAKER_ROOM_SOURCE}/RitualSiteRoom.java`)
		}
		this.ritualPos = c.x + level.width * c.y
	}

	override canPlaceItem(p: Point, level: LevelContext): boolean {
		if (!super.canPlaceItem(p, level)) return false
		if (this.ritualPos === null) return true
		return level.distance(this.ritualPos, level.pointToCell(p)) >= 2
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		if (!super.canPlaceCharacter(p, level)) return false
		if (this.ritualPos === null) return true
		return level.distance(this.ritualPos, level.pointToCell(p)) >= 2
	}

	override canConnectPoint(p: Point): boolean {
		if (p.y === this.top && (p.x === this.left + 3 || p.x === this.left + 6)) return false
		return super.canConnectPoint(p)
	}
}

/**
 * `RotGardenRoom`: locked high-grass room. `placePlant` adds the RotHeart and
 * up to six RotLashers as real mobs; `RotHeart.die` drops the Rotberry.Seed
 * material and destroys every lasher.
 */
class RotGardenRoom extends SpecialRoom {
	heartCell: number | null = null
	readonly lasherCells: number[] = []

	override minWidth(): number { return 10 }
	override minHeight(): number { return 10 }

	paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		const entrance = this.entrance()
		if (entrance) entrance.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, `${WANDMAKER_ROOM_SOURCE}/RotGardenRoom.java`, level.depth)

		fillRect(level, this, Terrain.WALL)
		if (entrance) level.map[level.pointToCell(entrance)] = Terrain.LOCKED_DOOR
		const entryPos = entrance ? level.pointToCell(entrance) : level.entrance()

		let candidates: number[] = []
		let passable: boolean[] = []
		let openCells = 0
		let heartPos = -1
		do {
			paintFillRectInset(level, this, 1, Terrain.HIGH_GRASS)
			for (let i = 0; i < 12; i++) level.map[level.pointToCell(this.random(1))] = Terrain.WALL
			for (let i = 0; i < 8; i++) level.map[level.pointToCell(this.random(2))] = Terrain.WALL
			for (let i = 0; i < 4; i++) level.map[level.pointToCell(this.random(3))] = Terrain.WALL
			if (entrance) paintDrawInside(level, this, entrance, 3, Terrain.HIGH_GRASS)

			passable = level.map.map(terrain => terrain !== Terrain.WALL)
			const distance = gridDistanceMap(level.width, level.height, entryPos, passable)
			candidates = []
			openCells = 0
			for (const p of this.getPoints()) {
				const cell = level.pointToCell(p)
				const value = distance[cell] ?? GRID_UNREACHABLE
				if (value !== GRID_UNREACHABLE) {
					openCells++
					if (value >= 7) candidates.push(cell)
				} else if (level.map[cell] === Terrain.HIGH_GRASS) {
					level.map[cell] = Terrain.WALL
				}
			}
			random.shuffle(candidates)
			let closestPos = 7
			while (candidates.length > 5) {
				for (const cell of [...candidates]) {
					if (candidates.length > 5 && distance[cell] === closestPos) {
						const index = candidates.indexOf(cell)
						if (index >= 0) candidates.splice(index, 1)
					}
				}
				closestPos++
			}
		} while (candidates.length === 0 || openCells < 35)

		heartPos = random.element(candidates)
		level.map[heartPos] = Terrain.GRASS
		this.heartCell = heartPos
		// `placePlant(level, heartPos, new RotHeart())` runs before the lasher
		// loop so `validPlantPos`'s `level.findMob(pos+i)` check sees it.
		level.addMob(MOB_IDS.rotHeart, heartPos, `${WANDMAKER_ROOM_SOURCE}/RotGardenRoom.java`)

		const newPassable = [...passable]
		for (let i = 1; i <= 6; i++) {
			let pos: number
			let tries = 50
			do {
				pos = level.pointToCell(this.random())
				tries--
			} while (tries > 0 && !this.validPlantPos(level, passable, newPassable, pos, heartPos, entryPos))
			if (tries <= 0) break
			level.map[pos] = Terrain.GRASS
			level.addMob(MOB_IDS.rotLasher, pos, `${WANDMAKER_ROOM_SOURCE}/RotGardenRoom.java`)
			this.lasherCells.push(pos)
		}

		const circle = circle8(level.width)
		for (let i = 0; i < circle.length; i += 2) {
			if (level.map[heartPos + circle[i]!] !== Terrain.WALL) {
				const cell = heartPos + circle[i + 1]!
				if (cell >= 0 && cell < level.map.length) level.map[cell] = Terrain.HIGH_GRASS
			}
		}
	}

	private validPlantPos(
		level: LevelContext,
		passable: boolean[],
		newPassable: boolean[],
		pos: number,
		heartPos: number,
		entryPos: number,
	): boolean {
		if (level.map[pos] !== Terrain.HIGH_GRASS) return false
		for (const offset of neighbours9(level.width)) {
			const cell = pos + offset
			if (cell >= 0 && cell < level.map.length && level.findMob(cell) !== undefined) return false
		}
		newPassable[pos] = false
		if (level.distance(pos, heartPos) > 2) {
			for (const offset of neighbours4(level.width)) newPassable[pos + offset] = false
		} else {
			for (const offset of neighbours8(level.width)) newPassable[pos + offset] = false
		}
		const distance = gridDistanceMap(level.width, level.height, heartPos, newPassable)
		if ((distance[entryPos] ?? GRID_UNREACHABLE) === GRID_UNREACHABLE) {
			for (let i = 0; i < passable.length; i++) newPassable[i] = passable[i]!
			return false
		}
		for (let i = 0; i < newPassable.length; i++) passable[i] = newPassable[i]!
		return true
	}
}

/** Local ItemState factory for quest reward generation; the engine materialises real ids. */
let wandmakerItemSerial = 0
function createWandmakerGeneratedItem(
	typeId: ContentId,
	id: string,
	location: ItemState['location'],
	quantity: number,
	options?: { readonly level?: number; readonly cursed?: boolean; readonly charges?: number },
): ItemState {
	return Object.freeze({
		id,
		typeId,
		quantity,
		level: options?.level ?? 0,
		levelKnown: false,
		cursed: options?.cursed === true,
		cursedKnown: false,
		identified: false,
		location: Object.freeze({ ...location }),
		...(options?.charges === undefined ? {} : { charges: options.charges }),
		// Reward wands are created by a local factory; give them the same
		// `content:wand-charger` component as content.createItem so natural
		// recharge accumulates partial charge instead of throwing.
		components: Object.freeze(
			typeId.startsWith('item:wand-of-')
				? [{ typeId: 'content:wand-charger', version: 1, data: { partial: 0 } }]
				: [],
		),
	}) as ItemState
}

function createWandmakerItemGenerator(random: GeneratorRandom, depth: number): WandmakerItemGenerator {
	const registry = createItemGeneratorFactoryRegistry({
		createItem: createWandmakerGeneratedItem,
		nextItemId: () => `item:wandmaker-gen-${++wandmakerItemSerial}`,
		location: { kind: 'pending', requestId: 'quest:wandmaker' },
	})
	const generator = new ItemGenerator<ItemState>({ rng: random, depth, classFactories: registry.classFactories })
	return {
		random: category => generator.random(category),
		undoDrop: upstreamClass => generator.undoDrop(upstreamClass),
	}
}

/* -------------------------------------------------------------------------- */
/* Blacksmith quest room (CavesLevel.initRooms -> Blacksmith.Quest.spawn)     */
/* -------------------------------------------------------------------------- */

const BLACKSMITH_MOB_ID: ContentId = 'mob:blacksmith'
/** Versioned map component consumed by the engine talk path. */
export const BLACKSMITH_QUEST_COMPONENT_ID: ContentId = 'quest:blacksmith'
const BLACKSMITH_QUEST_COMPONENT_VERSION = 1
const BLACKSMITH_ROOM_SOURCE = 'levels/rooms/quest/BlacksmithRoom.java'

let blacksmithItemSerial = 0

/**
 * Local factory for the pedestal items. `content.createItem` is not importable
 * from generation, so the equipment component skeleton is built from the item
 * definition here; the equipment factory then attaches its rolled affix
 * metadata. Generation only records class/level/curse on the item spawn, so the
 * affix itself is reported as a gap in the quest component (see the room paint).
 */
function createBlacksmithGeneratedItem(
	typeId: ContentId,
	id: string,
	location: ItemState['location'],
	quantity: number,
	options?: { readonly level?: number; readonly cursed?: boolean; readonly charges?: number },
): ItemState {
	const base = createWandmakerGeneratedItem(typeId, id, location, quantity, options)
	const definition = (ITEM_DEFINITIONS as Record<string, ItemDefinition | undefined>)[typeId]
	if (!definition) return base
	const components = [...base.components]
	if (definition.weapon?.weaponClass === 'melee') {
		components.push({
			typeId: 'content:weapon', version: 1,
			data: {
				tier: definition.weapon.tier,
				usesLeftToID: definition.weapon.usesToID,
				availableUsesToID: definition.weapon.availableUsesToID,
				augment: 'none', enchantment: null, enchantHardened: false,
				curseInfusionBonus: false, masteryPotionBonus: false,
			},
		})
	} else if (definition.weapon?.weaponClass === 'missile') {
		components.push({
			typeId: 'content:missile', version: 1,
			data: {
				durability: definition.weapon.durability ?? 100,
				setID: '0', extraThrownLeft: false, spawned: false,
			},
		})
	} else if (definition.armor) {
		components.push({
			typeId: 'content:armor', version: 1,
			data: {
				tier: definition.armor.tier,
				usesLeftToID: definition.armor.usesToID,
				availableUsesToID: definition.armor.availableUsesToID,
				augment: 'none', glyph: null, glyphHardened: false,
				curseInfusionBonus: false, masteryPotionBonus: false,
			},
		})
	}
	return { ...base, components } as ItemState
}

/**
 * The room's two `Generator.random(Random.oneOf(ARMOR, WEAPON, MISSILE))`
 * pedestal items. Only the rolled class/level/curse is kept for the spawn; the
 * engine's `content.createItem` materialises the real ItemState when the floor
 * is loaded, so the rolled affix is dropped and reported as a gap.
 */
function createBlacksmithPedestalGenerator(random: GeneratorRandom, depth: number): ItemGenerator<ItemState> {
	const registry = createEquipmentGeneratorFactoryRegistry({
		createItem: (typeId, id, location, quantity, options) =>
			createBlacksmithGeneratedItem(typeId, id, location, quantity, options),
		nextItemId: () => `item:blacksmith-gen-${++blacksmithItemSerial}`,
		location: { kind: 'pending', requestId: 'quest:blacksmith' },
	})
	return new ItemGenerator<ItemState>({ rng: random, depth, classFactories: registry.classFactories })
}

/**
 * `levels/rooms/quest/BlacksmithRoom.java`.
 *
 * Upstream extends StandardRoom; the port extends SpecialRoom so the standard
 * room passes (CavesPainter corner filling, mob weighting, randomDropCell
 * placement) skip it. `BlacksmithRoom` is excluded from those upstream too; the
 * visible map result is the same, and the room stays out of `randomDropCell`'s
 * StandardRoom pool just like the wandmaker quest rooms.
 */
class BlacksmithRoom extends SpecialRoom {
	npcCell: number | null = null
	branchExitCell: number | null = null
	readonly pedestalCells: number[] = []
	readonly pedestalItems: { cell: number; typeId: ContentId; level: number }[] = []
	readonly gaps: string[] = []

	override minWidth(): number { return Math.max(super.minWidth(), 8) }
	override maxWidth(): number { return 10 }
	override minHeight(): number { return Math.max(super.minHeight(), 8) }
	override maxHeight(): number { return 10 }

	/** Upstream: TOP accepts a single door; every other direction is a normal Room limit. */
	override maxConnections(direction: number): number {
		if (direction === Room.TOP) return 1
		return direction === Room.ALL ? 16 : 4
	}

	override canConnect(room: Room): boolean {
		if (room.isExit()) return false
		return super.canConnect(room)
	}

	override canConnectPoint(p: Point): boolean {
		if (p.y === this.top && p.x !== this.left + 1 && p.x !== this.right - 1) return false
		if (p.y === this.top + 1) return false
		return super.canConnectPoint(p)
	}

	override canPlaceCharacter(_p: Point, _level: LevelContext): boolean { return false }

	override canPlaceItem(p: Point, level: LevelContext): boolean {
		return level.map[level.pointToCell(p)] === Terrain.EMPTY
	}

	override canPlaceGrass(_p: Point): boolean { return false }
	override canPlaceTrap(_p: Point): boolean { return false }
	override canPlaceWater(_p: Point): boolean { return false }
	override canMerge(_level: LevelContext, _other: Room, _p: Point, _mergeTerrain: number): boolean { return false }

	paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		const width = level.width

		fillRect(level, this, Terrain.WALL)
		paintFillRectInset(level, this, 1, Terrain.EMPTY)
		paintFillRectInset(level, this, 2, Terrain.EMPTY_SP)
		fillCells(level, this.left + 2, this.top + 1, this.width() - 4, 1, Terrain.REGION_DECO_ALT)

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			paintDrawInside(level, this, door, 1, Terrain.EMPTY)
		}

		paintFillRectInset(level, this, 2, Terrain.EMPTY_SP)

		const npc = this.left + 3 + width * (this.top + 3)
		this.npcCell = npc
		level.addMob(BLACKSMITH_MOB_ID, npc, BLACKSMITH_ROOM_SOURCE)
		level.map[npc + 1] = Terrain.CUSTOM_DECO_WTR
		level.map[npc + 1 - width] = Terrain.CUSTOM_DECO
		level.map[npc - width] = Terrain.CUSTOM_DECO
		level.map[npc - 1 - width] = Terrain.CUSTOM_DECO

		let equipPos = this.right - 3 + (this.bottom - 3) * width
		if (this.height() === 8) equipPos += width
		const pedestalGenerator = createBlacksmithPedestalGenerator(random, level.depth)
		for (let i = 0; i < 2; i++) {
			const category = random.element(['ARMOR', 'WEAPON', 'MISSILE'] as const)
			const result = pedestalGenerator.random(category)
			if (result.item !== null) {
				const item = result.item
				level.drop(item.typeId, equipPos, item.quantity, BLACKSMITH_ROOM_SOURCE, undefined, {
					level: item.level,
					cursed: item.cursed,
				})
				this.pedestalCells.push(equipPos)
				this.pedestalItems.push({ cell: equipPos, typeId: item.typeId, level: item.level })
				if (item.components.some(component => component.data.equipmentAffixId !== undefined)) {
					this.gaps.push('blacksmith-pedestal-affix-dropped')
				}
			} else {
				for (const gap of result.gaps) this.gaps.push(`blacksmith-pedestal:${gap.kind}:${gap.upstreamClass}`)
				this.gaps.push('blacksmith-pedestal-generation-gap')
			}
			level.map[equipPos] = Terrain.PEDESTAL
			equipPos--
		}

		let entranceOnLeft = random.Int(2) === 0
		for (const door of this.connected.values()) {
			if (!door) continue
			if (door.y <= this.top + 2) {
				if (door.x <= this.left + 1) entranceOnLeft = false
				else if (door.x >= this.right - 1) entranceOnLeft = true
			}
		}

		const entrancePos = (this.top + 1) * width + (entranceOnLeft ? this.left + 1 : this.right - 1)
		this.branchExitCell = entrancePos
		// `new LevelTransition(level, entrancePos, BRANCH_EXIT, depth, branch + 1,
		// BRANCH_ENTRANCE)`. The engine has no branch floors yet, so this is
		// recorded and ignored by the stairs path (see BLACKSMITH_STATIC_GAPS).
		const point = level.cellToPoint(entrancePos)
		level.transitions.push({
			type: 'branch-exit',
			cell: entrancePos,
			left: point.x,
			top: point.y,
			right: point.x,
			bottom: point.y,
			destDepth: level.depth,
			destBranch: 1,
			destType: 'branch-entrance',
		})
		level.map[entrancePos] = Terrain.EXIT

		level.customTiles.push({
			kind: 'blacksmith-quest-entrance',
			left: point.x,
			top: point.y,
			width: 1,
			height: 1,
		})
		level.customTiles.push({
			kind: 'blacksmith-smithy',
			left: this.left + 2,
			top: this.top + 2,
			width: this.width() - 4,
			height: this.height() - 4,
		})
		const npcPoint = level.cellToPoint(npc)
		level.customWalls.push({
			kind: 'blacksmith-furnace-overhang',
			left: npcPoint.x - 1,
			top: npcPoint.y - 2,
			width: 1,
			height: 1,
		})
	}
}

interface BlacksmithRun {
	room: BlacksmithRoom | null
	type: BlacksmithQuestType | null
}

/* -------------------------------------------------------------------------- */
/* Imp quest room (CityLevel.initRooms -> Imp.Quest.spawn)                    */
/* -------------------------------------------------------------------------- */

export const IMP_QUEST_SCHEMA = 'shattered-dungeon-web/quest-imp' as const
export const IMP_QUEST_VERSION = 1 as const
const IMP_MOB_ID: ContentId = 'mob:imp'
/** Versioned map component consumed by the engine talk/token/reward path. */
export const IMP_QUEST_COMPONENT_ID: ContentId = 'quest:imp'
const IMP_QUEST_COMPONENT_VERSION = 1
const IMP_ROOM_SOURCE = 'levels/rooms/quest/AmbitiousImpRoom.java'

export interface ImpQuestGap {
	readonly code: string
	readonly detail: string
}

/**
 * Explicit dependencies of the pinned v4.0.0 Imp quest that this batch cannot
 * reproduce. The playable quest below is the legacy `Imp.Quest.oldQuest`
 * branch that the pinned `Imp.interact` still handles for pre-4.0.0 saves.
 */
export const IMP_QUEST_STATIC_GAPS: readonly ImpQuestGap[] = Object.freeze([
	Object.freeze({
		code: 'imp-presentation-not-ported',
		detail: 'The v4 quest generates six rewardOptions, runs quest_intro/quest_in_progress/quest_completed dialogue as log events, drops the options on VaultFinalRoom pedestals, stores/restores the backpack through the City BRANCH_EXIT, records the EscapeCrystal score and spawns ImpShopkeeper/ImpShopRoom after score > 2000. Remaining: ImpSprite/yell cues and the remaining CITY_QUEST custom-tile visuals.',
	}),
	Object.freeze({
		code: 'legacy-ring-generation-deck',
		detail: 'The old quest reward is rolled through a fresh ItemGenerator (fullReset + RING deck) seeded by the floor layer stream, because generation has no run-scoped Generator deck. It still reproduces Ring.random() (+0/+1/+2, 30% curse, reroll while cursed, upgrade +2, force curse), but the deck draws and the following map RNG stream are not upstream-equivalent.',
	}),
	Object.freeze({
		code: 'imp-shop-stock-subset',
		detail: 'ImpShopkeeper/ImpShopRoom now spawn and stock after the City boss and earnedShop gate. The stock is a ported subset (~24 items plus hourglass sandbags) with ChooseBag, the honeypot branch and Generator WAND/RING/ARTIFACT rare decks; CityBossLevel pre-rolls it into engine:imp-shop-stock during levelgen and spawnShop places that list.',
	}),
	Object.freeze({
		code: 'legacy-quest-score-and-landmark-not-wired',
		detail: 'Vault completion writes Statistics.questScores[3] through addQuestScore and mirrors it in quest:imp. The legacy pre-v4 token exchange still does not update Statistics.questScores, and Notes.Landmark.IMP/ranking handoff are not modelled.',
	}),
	Object.freeze({
		code: 'imp-old-reward-window-not-rendered',
		detail: 'The v4 intro/quest pages use the shared TitledMessageWindow (WndQuest-style) path. The legacy WndImpOld reward window is not a Vue window: the legacy reward is a confirmation request with messageKey windows.wndimpold.message plus rewardTypeId/rewardLevel/label args, without the upstream icon title or RedButton chrome.',
	}),
	Object.freeze({
		code: 'imp-visuals-not-rendered',
		detail: 'ImpSprite, CITY_QUEST custom tiles (QuestEntrance, EntranceBarrier, WallBanners), the carpet Terrain.CUSTOM_DECO_EMPTY and the animated portal are emitted as custom tile descriptors only; no client renderer consumes them yet.',
	}),
	Object.freeze({
		code: 'imp-act-yells-not-ported',
		detail: 'Imp.act first-sight "hey" yell, AscensionChallenge death and the completed-reward held-item drop are not driven by the actor tick. The tracked quest stages and talk dialogue are ported.',
	}),
])

/**
 * `Imp.Quest.spawn`'s pre-4.0.0 reward roll:
 * `do { reward = Generator.random(RING) } while (reward.cursed);
 *  reward.upgrade(2); reward.cursed = true;`.
 *
 * The pinned class no longer carries this block because fresh v4.0.0 saves use
 * the vault quest; the legacy branch is the only playable token exchange in
 * this port, so its old reward roll is reproduced from the same contract.
 */
/**
 * `Imp.Quest.spawn` v4 reward deck: randomArtifact (+5) or an unidentified ring,
 * a second distinct ring, a T5/T4 weapon pair (one enchanted), inscribed plate
 * armor and a fully-charged wand. Glyph/enchantment selection uses the ported
 * supported affix pools; rings stay unidentified until the boss is defeated.
 */
function rollImpV4Rewards(random: GeneratorRandom, depth: number): ImpRewardOption[] {
	const draw = (category: GeneratorCategory): { readonly upstreamClass: string; readonly contentId: ContentId } => randomMobLootUsingDefaults(random, category, depth)
	const options: ImpRewardOption[] = []
	let firstRingType: ContentId | null = null
	let artifact: { readonly contentId: ContentId } | null = null
	try { artifact = draw('ARTIFACT') } catch { artifact = null }
	if (artifact) {
		rollArtifactRandom(random)
		options.push({ typeId: artifact.contentId, level: 5, cursed: false, identified: true })
	} else {
		const ring = draw('RING')
		firstRingType = ring.contentId
		rollRingOrWand(random)
		options.push({ typeId: ring.contentId, level: random.Int(3) + 2, cursed: false, identified: false, levelKnown: false })
	}
	let second: { readonly contentId: ContentId } | null = null
	for (let attempt = 0; attempt < 100; attempt++) {
		const ring = draw('RING')
		rollRingOrWand(random)
		if (ring.contentId === firstRingType) continue
		second = ring
		break
	}
	if (!second) throw new LevelGenerationFailure('Imp v4 second ring generation exhausted', 1)
	options.push({ typeId: second.contentId, level: random.Int(3) + 2, cursed: false, identified: false, levelKnown: false })

	const swap = random.Int(2) === 0
	const firstCategory: GeneratorCategory = swap ? 'WEP_T5' : 'MIS_T5'
	const secondCategory: GeneratorCategory = swap ? 'MIS_T4' : 'WEP_T4'
	for (const [category, minLevel, maxLevel] of [[firstCategory, 2, 4], [secondCategory, 3, 5]] as const) {
		const weapon = draw(category)
		rollEquipmentRandom(weapon.upstreamClass, random)
		const enchant = randomWeaponEnchantment({ random, emit: () => {} } as never, true)
		options.push({
			typeId: weapon.contentId, level: random.Int(maxLevel - minLevel + 1) + minLevel,
			cursed: false, identified: true,
			...(enchant ? { enchantment: enchant } : {}),
		})
	}
	rollEquipmentRandom('PlateArmor', random)
	const glyph = rollNormalAffix(random, 'glyph').runtimeId
	options.push({
		typeId: 'item:plate-armor' as ContentId, level: random.Int(3) + 2,
		cursed: false, identified: true, ...(glyph ? { glyph } : {}),
	})
	const wand = draw('WAND')
	rollRingOrWand(random)
	const wandLevel = random.Int(3) + 2
	const wandInitial = (ITEM_DEFINITIONS as Record<string, ItemDefinition | undefined>)[wand.contentId]?.wand?.initialCharges ?? 2
	options.push({
		typeId: wand.contentId, level: wandLevel, cursed: false, identified: true,
		charges: Math.min(wandInitial + wandLevel, 10),
	})
	return options
}

export function createInitialImpQuestSave(
	rewardOptions: readonly ImpRewardOption[],
): ImpQuestSave {
	return Object.freeze({
		schema: IMP_QUEST_SCHEMA,
		version: IMP_QUEST_VERSION,
		spawned: true,
		oldQuest: false,
		given: false,
		completed: false,
		reward: null,
		score: 0,
		hazardFreebies: 2,
		mirrorUsed: false,
		rewardOptions: Object.freeze(rewardOptions.map(option => Object.freeze({ ...option }))),
	})
}

/** Strict validation used by the `quest:imp` component codec. */
export function isImpQuestSave(value: unknown): value is ImpQuestSave {
	if (!isJsonRecord(value)) return false
	if (value.schema !== IMP_QUEST_SCHEMA || value.version !== IMP_QUEST_VERSION) return false
	if (typeof value.spawned !== 'boolean' || value.spawned !== true) return false
	if (typeof value.oldQuest !== 'boolean') return false
	if (typeof value.given !== 'boolean' || typeof value.completed !== 'boolean') return false
	if (!Number.isSafeInteger(value.score) || Number(value.score) < 0) return false
	if (value.reward !== null) {
		if (!isJsonRecord(value.reward)) return false
		if (typeof value.reward.typeId !== 'string' || value.reward.typeId.length === 0) return false
		if (!Number.isSafeInteger(value.reward.level) || Number(value.reward.level) < 0) return false
	}
	if (value.oldQuest) {
		if (typeof value.alternative !== 'boolean') return false
	} else {
		if (value.alternative !== undefined && typeof value.alternative !== 'boolean') return false
		if (value.hazardFreebies !== undefined && (!Number.isSafeInteger(value.hazardFreebies) || Number(value.hazardFreebies) < 0)) return false
		if (value.mirrorUsed !== undefined && typeof value.mirrorUsed !== 'boolean') return false
		if (value.rewardOptions !== undefined) {
			if (!Array.isArray(value.rewardOptions) || value.rewardOptions.length > 8) return false
			for (const option of value.rewardOptions) {
				if (!isJsonRecord(option) || typeof option.typeId !== 'string' || typeof option.identified !== 'boolean' || typeof option.cursed !== 'boolean') return false
				if (!Number.isSafeInteger(option.level) || Number(option.level) < 0) return false
			}
		}
	}
	return true
}

/** Validates the `quest:imp` map component written by `makeMapState`. */
export function validateImpQuestComponent(component: ComponentState): boolean {
	if (component.typeId !== IMP_QUEST_COMPONENT_ID) return false
	if (component.version !== IMP_QUEST_COMPONENT_VERSION) return false
	const data = component.data
	if (!isImpQuestSave(data.quest)) return false
	if (!Number.isSafeInteger(data.npcCell) || Number(data.npcCell) < 0) return false
	if (!isJsonRecord(data.room)) return false
	for (const key of ['left', 'top', 'right', 'bottom'] as const) {
		if (!Number.isSafeInteger(data.room[key])) return false
	}
	if (!Number.isSafeInteger(data.branchExitCell) || Number(data.branchExitCell) < 0) return false
	if (!Array.isArray(data.gaps) || !data.gaps.every(gap => typeof gap === 'string')) return false
	return true
}

export function isImpQuestSpawnDepth(depth: number): boolean {
	return depth > 16 && depth < 20
}

/** `Dungeon.depth > 16 && Random.Int(20 - Dungeon.depth) == 0`. */
export function impQuestSpawnProbability(depth: number): number {
	if (!Number.isSafeInteger(depth) || !isImpQuestSpawnDepth(depth)) return 0
	return 1 / (20 - depth)
}

export function impQuestRollsOnDepth(depth: number): boolean {
	return isImpQuestSpawnDepth(depth)
}

/**
 * `levels/rooms/quest/AmbitiousImpRoom.java`: a fixed 9x9 special room with the
 * Imp, a central BRANCH_EXIT portal and CITY_QUEST decoration descriptors.
 */
class ImpRoom extends SpecialRoom {
	npcCell: number | null = null
	branchExitCell: number | null = null

	override minWidth(): number { return 9 }
	override maxWidth(): number { return 9 }
	override minHeight(): number { return 9 }
	override maxHeight(): number { return 9 }

	override canPlaceCharacter(_p: Point, _level: LevelContext): boolean { return false }

	override canPlaceItem(_p: Point, _level: LevelContext): boolean { return false }

	override canPlaceTrap(_p: Point): boolean { return false }

	override canPlaceGrass(p: Point): boolean {
		const c = this.center()
		return Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) >= 5
	}

	override canPlaceWater(p: Point): boolean {
		const c = this.center()
		return Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) >= 5
	}

	paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		const width = level.width

		fillRect(level, this, Terrain.WALL_DECO)
		paintFillRectInset(level, this, 1, Terrain.EMPTY)

		const c = this.center()
		for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
			paintSetXY(level, c.x + dx, c.y + dy, Terrain.REGION_DECO)
		}
		for (const [dx, dy] of [[-3, -3], [3, -3], [-3, 3], [3, 3]] as const) {
			paintSetXY(level, c.x + dx, c.y + dy, Terrain.WALL_DECO)
		}

		const entrance = this.entrance()
		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			paintDrawInside(level, this, door, 1, Terrain.EMPTY)
		}

		const centerCell = level.pointToCell(c)
		let npcCell = centerCell
		if (entrance) {
			if (entrance.x === this.left || entrance.x === this.right) {
				npcCell += random.IntRange(-1, 1) * width
				npcCell += entrance.x === this.left ? -2 : 2
			} else if (entrance.y === this.top || entrance.y === this.bottom) {
				npcCell += random.IntRange(-1, 1)
				npcCell += width * (entrance.y === this.top ? -2 : 2)
			}
		}
		this.npcCell = npcCell
		level.addMob(IMP_MOB_ID, npcCell, IMP_ROOM_SOURCE)

		// `Painter.fill(level, left+1, top+3, 7, 3, CUSTOM_DECO_EMPTY)` and the
		// rotated cross. The four cross tiles form the carpet, not terrain walls.
		fillCells(level, this.left + 1, this.top + 3, 7, 3, Terrain.CUSTOM_DECO_EMPTY)
		fillCells(level, this.left + 3, this.top + 1, 3, 7, Terrain.CUSTOM_DECO_EMPTY)

		this.branchExitCell = centerCell
		const point = level.cellToPoint(centerCell)
		level.transitions.push({
			type: 'branch-exit',
			cell: centerCell,
			left: point.x,
			top: point.y,
			right: point.x,
			bottom: point.y,
			destDepth: level.depth,
			destBranch: 1,
			destType: 'branch-entrance',
		})
		level.map[centerCell] = Terrain.EXIT

		level.customTiles.push(
			{ kind: 'imp-quest-entrance', left: c.x - 2, top: c.y - 2, width: 5, height: 5 },
			{ kind: 'imp-entrance-barrier', left: c.x - 1, top: c.y - 1, width: 3, height: 3 },
			{ kind: 'imp-carpet', left: this.left + 1, top: this.top + 3, width: 7, height: 3 },
			{ kind: 'imp-carpet', left: this.left + 3, top: this.top + 1, width: 3, height: 7 },
		)
		// `AmbitiousImpRoom.WallBanners` is added through `level.customTerrain`;
		// its per-tile banner picks depend on wall passability and are a renderer gap.
		level.customTerrain.push(
			{ kind: 'imp-wall-banners', left: this.left + 1, top: this.top, width: 7, height: 3 },
		)
	}
}

interface ImpRun {
	room: ImpRoom | null
	rewardOptions: readonly ImpRewardOption[]
}

/**
 * `PrisonLevel.createMobs -> Wandmaker.Quest.spawnWandmaker(this, roomEntrance)`
 * setup. Placement bounds and the entrance cell are filled in after the map is
 * painted; both are only read by `spawnWandmaker`, which runs after paint.
 */
export interface WandmakerGenerationWiring {
	readonly quest: WandmakerQuest
	/** Called after rooms are built and painted, immediately before spawnWandmaker. */
	prepare(rooms: readonly Room[], level: LevelContext): void
}

export function createWandmakerGenerationWiring(
	random: GameRandom,
	depth: number,
): WandmakerGenerationWiring {
	let placementRoom: WandmakerPlacementRoom | null = null
	const dependencies = {
		rng: random,
		generatorFactory: () => createWandmakerItemGenerator(random, depth),
		placementRoom: (): WandmakerPlacementRoom => {
			if (!placementRoom) throw new Error('Wandmaker placement room is not available yet')
			return placementRoom
		},
		pointToCell: (x: number, y: number) => x + y * currentLevelWidth,
		entranceCell: 0,
		isNpcCellValid: (cell: number) => isWandmakerNpcCellValid({
			cell,
			width: currentLevelWidth,
			entrance: dependencies.entranceCell,
			terrain: currentTerrain,
			solid: currentTerrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.SOLID) !== 0),
			passable: currentTerrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.PASSABLE) !== 0),
			hasTrap: currentTraps.some(trap => trap.cell === cell),
		}),
	} as unknown as WandmakerDependencies
	let currentLevelWidth = 0
	let currentTerrain: number[] = []
	let currentTraps: readonly { readonly cell: number }[] = []
	const quest = new WandmakerQuest(dependencies)
	return {
		quest,
		prepare: (rooms, level) => {
			currentLevelWidth = level.width
			currentTerrain = level.map
			currentTraps = level.traps
			const entrance = rooms.find(room => room.isEntrance())
			if (!entrance) throw new LevelGenerationFailure('Wandmaker has no entrance room', 1)
			placementRoom = {
				upstreamClass: 'EntranceRoom',
				left: entrance.left,
				top: entrance.top,
				right: entrance.right,
				bottom: entrance.bottom,
			}
			;(dependencies as unknown as { entranceCell: number }).entranceCell = level.entrance()
		},
	}
}

function describeWandmakerQuest(
	quest: WandmakerQuest,
	level: LevelContext,
	questRoom: Room,
	npcCell: Cell,
	gaps: readonly string[],
): GeneratedWandmakerQuest {
	const snapshot = quest.snapshot()
	const type = snapshot.type
	if (type === null) throw new LevelGenerationFailure('Wandmaker quest has no type after spawn', 1)
	const kind = questRoomTypeName(questRoom)
	if (kind === null) throw new LevelGenerationFailure('Wandmaker quest room kind is unknown', 1)
	const materialId = wandmakerMaterialContentId(type)
	const materialCells = level.items
		.filter(item => item.typeId === materialId
			&& level.cellToPoint(item.cell).x >= questRoom.left
			&& level.cellToPoint(item.cell).x <= questRoom.right
			&& level.cellToPoint(item.cell).y >= questRoom.top
			&& level.cellToPoint(item.cell).y <= questRoom.bottom)
		.map(item => item.cell)
	return {
		quest: quest.save(),
		npcCell,
		room: {
			kind,
			left: questRoom.left,
			top: questRoom.top,
			right: questRoom.right,
			bottom: questRoom.bottom,
		},
		ritualPos: snapshot.ritualPos,
		material: {
			contentId: materialId,
			placed: materialCells.length > 0,
			cells: Object.freeze([...materialCells]),
		},
		gaps: Object.freeze([...new Set(gaps)]),
	}
}

interface WandmakerRun {
	readonly wiring: WandmakerGenerationWiring
}

interface PaintedLevel {
	level: LevelContext
	rooms: Room[]
	random: GameRandom
	layerSeed: string
	specialRoom: PortedSpecialRoom | null
	secretRooms: PortedSecretRoom[]
	runRooms: RunRoomState | null
	plants: GeneratedPlant[]
	wandmaker: GeneratedWandmakerQuest | null
	blacksmith: GeneratedBlacksmithQuest | null
	imp: GeneratedImpQuest | null
	mobsToChampion: number
	/** `RegularLevel.createItems` lore drops + `LimitedDrops.LORE_*` updates. */
	loreDropped: LorePageDrop[]
}

function generateOnce(
	depth: number,
	layerSeed: string,
	feeling: LevelFeeling,
	options: GenerateLevelOptions,
	initialRunRooms: RunRoomState | null,
	seedRandom?: GameRandom,
): PaintedLevel {
	const random = seedRandom ?? layerRandomFromSeed(layerSeed)
	setActiveGenerationDepth(depth)
	try {
		const level = new LevelContext(depth, feeling, {
			'mimic-tooth': options.mimicToothLevel ?? -1,
			'rat-skull': options.ratSkullLevel ?? -1,
			'trap-mechanism': options.trapMechanismLevel ?? -1,
		})
		level.tutorialIntro = options.tutorialIntro ?? false
		level.guideSearchingFound = options.guideSearchingFound ?? true
		level.journal = options.journal
		let mobsToChampion = options.mobsToChampion ?? CHAMPION_MOBS_TO_CHAMPION_INITIAL
		// Reset with the rest of the level state on every builder retry.
		const loreDropped: LorePageDrop[] = []

		const maxAttempts = options.maxBuildAttempts ?? 200
		return withGenerationRandom(random, () => {
			for (let outer = 0; outer < 50; outer++) {
				// Upstream Level.create resets width/height/transitions/mobs/
				// heaps/traps/custom tiles before each build() retry.
				level.map = []
				level.width = 0
				level.height = 0
				level.transitions.length = 0
				level.mobs.length = 0
				level.items.length = 0
				level.itemsToSpawn.length = 0
				level.itemCells.clear()
				level.plants.length = 0
				level.traps.length = 0
				level.customTiles.length = 0
				level.customWalls.length = 0
				level.customTerrain.length = 0
				level.rooms.length = 0
				loreDropped.length = 0

				let builder: RegularBuilder
				let initRooms: Room[]
				let specialRoom: PortedSpecialRoom | null = null
				let secretRooms: PortedSecretRoom[] = []
				let runRooms: RunRoomState | null = initialRunRooms
				let wandmaker: WandmakerRun | null = null
				let blacksmith: BlacksmithRun | null = null
				let imp: ImpRun | null = null
				if (depth === 5) {
					builder = makeBossBuilder(random, depth)
					initRooms = initBossRooms(random, depth, builder as FigureEightBuilder)
				} else {
					// `PrisonLevel.initRooms` is the only caller of
					// `Wandmaker.Quest.spawnRoom`; the run owns at most one quest.
					if (isWandmakerQuestSpawnDepth(depth) && options.wandmakerQuestSpawned !== true) {
						wandmaker = { wiring: createWandmakerGenerationWiring(random, depth) }
					}
					// `CavesLevel.initRooms` is the only caller of `Blacksmith.Quest.spawn`.
					if (blacksmithQuestRollsOnDepth(depth) && options.blacksmithQuestSpawned !== true) {
						blacksmith = { room: null, type: null }
					}
					// `CityLevel.initRooms` is the only caller of `Imp.Quest.spawn`.
					if (impQuestRollsOnDepth(depth) && options.impQuestSpawned !== true) {
						imp = { room: null, rewardOptions: [] }
					}
					const initialized = initRegularRooms(random, depth, feeling, options.specialRooms === true, initialRunRooms, wandmaker, blacksmith, imp, options.shopBag ?? null, options.shopSandBags ?? 0)
					builder = initialized.builder
					initRooms = initialized.rooms
					specialRoom = initialized.specialRoom
					secretRooms = initialized.secretRooms
					runRooms = initialized.runRooms
				}

				const rooms = buildWithRetries(initRooms, builder, maxAttempts)
				if (!rooms) {
					throw new LevelGenerationFailure('builder failed to place all rooms', maxAttempts)
				}

				const painter = makePainter(depth, feeling, random).setTrapMechanism(options.trapMechanismLevel ?? -1)
				// PlantsRoom's `Level.plant` calls are hooked before painting so
				// their SEED deck draws stay in the room-paint RNG position.
				const plants: GeneratedPlant[] = []
				installPlantsRoomHooks(rooms, plants, options.challengesMask ?? 0)
				const painted = painter.paint(level, rooms)
				if (!painted) continue
				// Room paints (Garden/SecretGarden/SecretLarder) record their
				// `Level.plant` entries through `LevelContext.plant`; merge them into
				// the same GeneratedPlant output the PlantsRoom hook writes to.
				plants.push(...level.plants)
				level.rooms.push(...rooms)
				let wandmakerState: GeneratedWandmakerQuest | null = null
				if (wandmaker) {
					const questRoom = rooms.find(room => questRoomTypeName(room) !== null)
					if (questRoom) {
						// `PrisonLevel.createMobs` runs before `super.createMobs`.
						wandmaker.wiring.prepare(rooms, level)
						if (questRoom instanceof RitualSiteRoom && questRoom.ritualPos !== null) {
							wandmaker.wiring.quest.setRitualPosition(questRoom.ritualPos)
						}
						const spawn = wandmaker.wiring.quest.spawnWandmaker({ depth })
						if (!spawn.spawned || !spawn.npc) {
							throw new LevelGenerationFailure(`Wandmaker quest room produced no NPC (${spawn.reason})`, 1)
						}
						level.addMob(WANDMAKER_MOB_ID, spawn.npc.cell, 'actors/mobs/npcs/Wandmaker.java')
						const gaps: string[] = spawn.gaps.map(gap => gap.code)
						if (questRoom instanceof MassGraveRoom) gaps.push(...questRoom.omitted)
						wandmakerState = describeWandmakerQuest(
							wandmaker.wiring.quest,
							level,
							questRoom,
							spawn.npc.cell,
							gaps,
						)
					}
				}
				if (depth !== 5) {
					// `SewerLevel.createMobs()` runs `Ghost.Quest.spawn(this, roomExit)`
					// before `super.createMobs()`, so the quest roll/placement draws
					// precede every regular MobSpawner draw on depths 2-4.
					if (options.ghostQuestSpawned !== true) sewerGhostQuestSpawn(level, rooms, random)
					if (options.placeRegularMobs ?? true) {
						mobsToChampion = createRegularMobs(
							level, rooms, random, depth, feeling,
							options.challengesMask ?? 0, mobsToChampion,
							options.ratSkullLevel ?? -1,
						)
					}
				}
				let blacksmithState: GeneratedBlacksmithQuest | null = null
				if (blacksmith?.room && blacksmith.type !== null) {
					const room = blacksmith.room
					if (room.npcCell === null) {
						throw new LevelGenerationFailure('BlacksmithRoom produced no NPC cell', 1)
					}
					if (!level.findMob(room.npcCell)) {
						throw new LevelGenerationFailure('BlacksmithRoom did not place its NPC', 1)
					}
					blacksmithState = {
						quest: createInitialBlacksmithQuestSave(blacksmith.type),
						npcCell: room.npcCell,
						room: {
							left: room.left,
							top: room.top,
							right: room.right,
							bottom: room.bottom,
						},
						pedestals: room.pedestalItems.map(item => ({ ...item })),
						branchExitCell: room.branchExitCell,
						gaps: Object.freeze([
							...BLACKSMITH_STATIC_GAPS.map(gap => gap.code),
							...room.gaps,
						]),
					}
				}
				let impState: GeneratedImpQuest | null = null
				if (imp?.room) {
					const room = imp.room
					if (room.npcCell === null) {
						throw new LevelGenerationFailure('AmbitiousImpRoom produced no NPC cell', 1)
					}
					if (!level.findMob(room.npcCell)) {
						throw new LevelGenerationFailure('AmbitiousImpRoom did not place its NPC', 1)
					}
					if (room.branchExitCell === null) {
						throw new LevelGenerationFailure('AmbitiousImpRoom produced no branch portal', 1)
					}
					impState = {
						quest: createInitialImpQuestSave(imp.rewardOptions),
						rewardOptions: [...imp.rewardOptions],
						npcCell: room.npcCell,
						room: {
							left: room.left,
							top: room.top,
							right: room.right,
							bottom: room.bottom,
						},
						branchExitCell: room.branchExitCell,
						gaps: Object.freeze(IMP_QUEST_STATIC_GAPS.map(gap => gap.code)),
					}
				}
				placePendingItems(level, rooms, random)
				placeDarknessTorches(level, rooms, random, depth, feeling, options.challengesMask ?? 0)
				placeRosePetals(level, rooms, random, depth, options.rosePetals)
				placeGuidePageDrop(level, rooms, random, depth, options.journal)
				const loreDrop = placeLorePageDrop(level, rooms, random, depth, options.journal)
				if (loreDrop) loreDropped.push(loreDrop)
				return {
					level, rooms, random, layerSeed, specialRoom, secretRooms, runRooms, plants,
					wandmaker: wandmakerState,
					blacksmith: blacksmithState,
					imp: impState,
					mobsToChampion,
					loreDropped,
				}
			}
			throw new LevelGenerationFailure('painter failed repeatedly', 50)
		})
	} finally {
		// no module-level RNG state is retained
	}
}

/**
 * Upstream `RegularLevel.createItems`: items scheduled by a room through
 * `Level.addItemToSpawn` are placed at a random cell of a standard room after
 * mobs exist, using `randomDropCell(StandardRoom.class)`.
 */
/**
 * `RegularLevel.createItems` DARKNESS branch: one Torch (two on a LARGE floor)
 * on a separate `Random.pushGenerator(Random.Long())` stream. `drop` clears
 * high grass first, and the generator push/pop is preserved so the main layer
 * stream keeps upstream's draw sequence.
 *
 * Gap: MiningLevel/VaultLevel/VaultEntranceRoom torch hooks are not reachable
 * because those level types are not ported.
 */
function placeDarknessTorches(
	level: LevelContext,
	rooms: Room[],
	random: GameRandom,
	depth: number,
	feeling: LevelFeeling,
	challengesMask: number,
): void {
	if (depth === 5 || !isChallenged(challengesMask, CHALLENGE_BITS.DARKNESS)) return
	const count = darknessTorchCount('regular', challengesMask, feeling === 'large')
	const torchSeed = random.Long()
	random.pushGenerator(torchSeed)
	try {
		for (let index = 0; index < count; index++) {
			const cell = randomDropCell(level, rooms, random)
			if (cell < 0) continue
			if (level.map[cell] === Terrain.HIGH_GRASS || level.map[cell] === Terrain.FURROWED_GRASS) {
				level.map[cell] = Terrain.GRASS
			}
			level.drop(ITEM_IDS.torch, cell, 1, 'levels/RegularLevel.java#createItems')
		}
	} finally {
		random.popGenerator()
	}
}

/**
 * `RegularLevel.createItems` DriedRose petal block. Upstream always draws the
 * stream seed (`Random.pushGenerator(Random.Long())` runs unconditionally), then
 * only drops when the hero carries an identified, uncursed rose whose ghost
 * quest is finished. `rosePetals` is that rose's persisted `droppedPetals`;
 * `undefined` means the gate failed. The loop is `petalsNeeded` iterations with
 * an inner `droppedPetals < 11` guard, so it can place fewer than requested.
 * The caller advances the rose's `droppedPetals` by the placed petal count.
 */
function placeRosePetals(
	level: LevelContext,
	rooms: Room[],
	random: GameRandom,
	depth: number,
	rosePetals: number | undefined,
): void {
	const seed = random.Long()
	random.pushGenerator(seed)
	try {
		if (rosePetals === undefined) return
		const count = rosePetalDropCount(depth, rosePetals)
		for (let index = 0; index < count; index++) {
			const cell = randomDropCell(level, rooms, random)
			if (cell < 0) continue
			trampleGrass(level, cell)
			level.drop(ITEM_IDS.driedRosePetal, cell, 1, 'levels/RegularLevel.java#createItems', 'heap')
		}
	} finally {
		random.popGenerator()
	}
}

/**
 * `RegularLevel.createItems` guide-page block, on its own
 * `Random.pushGenerator(Random.Long())` stream.
 *
 * Upstream order is preserved exactly: derive the missing Adventurer's Guide
 * pages in `Document` page-map order, never drop `GUIDE_SEARCHING` (the depth-2
 * entrance room places it), draw `Random.Long()` for the stream seed,
 * `Random.Float()` against `0.25f*(depth-1)`, then take the first missing page
 * and a `randomDropCell()`. Floor 1's chance is 0, so the guidebook from the
 * entrance room stays the only guide item there.
 *
 * `journal` is the per-save `engine:journal` state. `undefined` (fresh save or
 * pre-journal save) means every non-Searching page is missing, matching a
 * fresh upstream install.
 */
export function placeGuidePageDrop(
	level: LevelContext,
	rooms: Room[],
	random: GameRandom,
	depth: number,
	journal: JournalState | undefined,
): void {
	// SewerBossLevel.createItems overrides RegularLevel and never calls super.
	if (depth === 5) return
	const seed = random.Long()
	random.pushGenerator(seed)
	try {
		const missingPages = journalPages(JOURNAL_DOCUMENT_IDS.adventurersGuide).filter(
			page => page !== GUIDE_PAGE_NAMES.searching
				&& !(journal !== undefined && found(journal, JOURNAL_DOCUMENT_IDS.adventurersGuide, page)),
		)
		// upstream: 0/25/50/75/100% for floors 1/2/3/4/5+
		const dropChance = 0.25 * (depth - 1)
		// Short-circuit matches upstream: no Float draw when nothing is missing.
		if (missingPages.length > 0 && random.Float() < dropChance) {
			const cell = randomDropCell(level, rooms, random)
			if (cell < 0) return
			trampleGrass(level, cell)
			level.drop(ITEM_IDS.guidePage, cell, 1, 'levels/RegularLevel.java#createItems guide pages', undefined, {
				journalPage: { document: JOURNAL_DOCUMENT_IDS.adventurersGuide, page: missingPages[0]! },
			})
		}
	} finally {
		random.popGenerator()
	}
}

/**
 * `RegularLevel.createItems` region-lore block, on its own
 * `Random.pushGenerator(Random.Long())` stream, immediately after the guide
 * block in the upstream draw order.
 *
 * Gate order (levels/RegularLevel.java#createItems):
 *   1. `Document.ADVENTURERS_GUIDE.allPagesFound()`;
 *   2. region = 1 + (depth-1)/5 -> SEWERS_GUARD .. HALLS_KING;
 *   3. `!regionDoc.allPagesFound()`;
 *   4. `limit == null || !limit.dropped()` (`Dungeon.LimitedDrops.LORE_*`);
 *   5. first missing page, percentComplete = pagesFound/6,
 *      targetFloor = 5*(region-1)+1+round(3*percentComplete), depth >= targetFloor.
 * Only then does upstream draw `randomDropCell()`, trample high/furrowed grass
 * and `drop(page, cell)` + `limit.drop()`.
 *
 * `journal` is the per-save `engine:journal` state; `undefined` (fresh save)
 * means the guide is incomplete, so no lore draws happen besides the seeded
 * sub-stream itself.
 */
export function placeLorePageDrop(
	level: LevelContext,
	rooms: Room[],
	random: GameRandom,
	depth: number,
	journal: JournalState | undefined,
): LorePageDrop | null {
	// SewerBossLevel.createItems overrides RegularLevel and never calls super.
	if (depth === 5) return null
	const seed = random.Long()
	random.pushGenerator(seed)
	try {
		if (journal === undefined || !documentAllPagesFound(journal, JOURNAL_DOCUMENT_IDS.adventurersGuide)) return null
		const region = 1 + Math.trunc((depth - 1) / 5)
		const document = REGION_LORE_DOCUMENT_BY_REGION[region - 1]
		if (document === undefined || documentAllPagesFound(journal, document)) return null
		if (loreDocumentDropped(journal, document)) return null
		const pages = journalPages(document)
		let pagesFound = 0
		let pageToDrop: string | null = null
		for (const page of pages) {
			if (found(journal, document, page)) pagesFound++
			else if (pageToDrop === null) pageToDrop = page
		}
		if (pageToDrop === null) return null
		// `float percentComplete = pagesFound/totalPages; Math.round(3*percentComplete)`.
		const percentComplete = Math.fround(pagesFound / pages.length)
		const targetFloor = 5 * (region - 1) + 1 + Math.round(Math.fround(3 * percentComplete))
		if (depth < targetFloor) return null
		const cell = randomDropCell(level, rooms, random)
		if (cell < 0) return null
		trampleGrass(level, cell)
		level.drop(ITEM_IDS.regionLorePage, cell, 1, LORE_DROP_SOURCE, undefined, {
			journalPage: { document, page: pageToDrop },
		})
		return { document, page: pageToDrop, cell }
	} finally {
		random.popGenerator()
	}
}

/** `RegionLorePage.pageForDoc`: chapter index 1-5 -> its `Document` lore doc. */
const REGION_LORE_DOCUMENT_BY_REGION: readonly JournalDocumentId[] = Object.freeze([
	JOURNAL_DOCUMENT_IDS.sewersGuard,
	JOURNAL_DOCUMENT_IDS.prisonWarden,
	JOURNAL_DOCUMENT_IDS.cavesExplorer,
	JOURNAL_DOCUMENT_IDS.cityWarlock,
	JOURNAL_DOCUMENT_IDS.hallsKing,
])

const LORE_DROP_SOURCE = 'levels/RegularLevel.java#createItems lore pages'

/** `map[cell] = Terrain.GRASS` for HIGH_GRASS/FURROWED_GRASS before a drop. */
function trampleGrass(level: LevelContext, cell: number): void {
	if (cell < 0) return
	if (level.map[cell] === Terrain.HIGH_GRASS || level.map[cell] === Terrain.FURROWED_GRASS) {
		level.map[cell] = Terrain.GRASS
	}
}

function placePendingItems(level: LevelContext, rooms: Room[], random: GameRandom): void {
	if (level.itemsToSpawn.length === 0) return
	for (const pending of level.itemsToSpawn) {
		const cell = randomDropCell(level, rooms, random)
		if (cell < 0) continue
		level.drop(
			pending.typeId,
			cell,
			pending.quantity,
			pending.source,
			undefined,
			{
				...(pending.depth !== undefined ? { depth: pending.depth } : {}),
				...(pending.options ?? {}),
			},
		)
	}
	level.itemsToSpawn.length = 0
}

/** Traps that would destroy the item before the player can pick it up. */
const ITEM_DESTROYING_TRAPS = new Set(['chilling', 'burning', 'blazing', 'frost', 'explosive', 'disintegration', 'pitfall'])

function randomDropCell(level: LevelContext, rooms: Room[], random: GameRandom): number {
	const standardRooms = rooms.filter(room => room instanceof StandardRoom)
	if (standardRooms.length === 0) return -1
	const exit = level.exit()
	for (let tries = 0; tries < 100; tries++) {
		const room = standardRooms[random.Int(standardRooms.length)]
		if (!room) return -1
		const point = room.random()
		const cell = level.pointToCell(point)
		const flags = terrainFlags(level.map[cell] ?? Terrain.WALL)
		if ((flags & TerrainFlag.PASSABLE) === 0 || (flags & TerrainFlag.SOLID) !== 0) continue
		if (cell === exit) continue
		if (level.itemCells.has(cell)) continue
		if (!room.canPlaceItem(point, level)) continue
		if (level.findMob(cell)) continue
		const trap = level.traps.find(entry => entry.cell === cell)
		if (trap && ITEM_DESTROYING_TRAPS.has(String(trap.typeId).replace(/^trap:/, ''))) continue
		return cell
	}
	return -1
}

function makePainter(depth: number, feeling: LevelFeeling, random: GameRandom): SewerPainter | PrisonPainter | CavesPainter | CityPainter | HallsPainter {
	const trapLoadout = standardTrapLoadout(depth)
	if (depth === 5) {
		return new SewerPainter()
			.setWater(0.5, 5)
			.setGrass(0.2, 4)
			.setTraps(0, trapLoadout.classes, trapLoadout.chances)
	}
	const nTraps = random.NormalIntRange(2, 3 + Math.trunc(depth / 5))
	if (depth >= 21) {
		return new HallsPainter()
			.setWater(feeling === 'water' ? 0.70 : 0.15, 6)
			.setGrass(feeling === 'grass' ? 0.65 : 0.10, 3)
			.setTraps(nTraps, trapLoadout.classes, trapLoadout.chances)
	}
	if (depth >= 16) {
		return new CityPainter()
			.setWater(feeling === 'water' ? 0.90 : 0.30, 4)
			.setGrass(feeling === 'grass' ? 0.80 : 0.20, 3)
			.setTraps(nTraps, trapLoadout.classes, trapLoadout.chances)
	}
	if (depth >= 11) {
		return new CavesPainter()
			.setWater(feeling === 'water' ? 0.85 : 0.30, 6)
			.setGrass(feeling === 'grass' ? 0.65 : 0.15, 3)
			.setTraps(nTraps, trapLoadout.classes, trapLoadout.chances)
	}
	if (depth >= 6) {
		return new PrisonPainter()
			.setWater(feeling === 'water' ? 0.90 : 0.30, 4)
			.setGrass(feeling === 'grass' ? 0.80 : 0.20, 3)
			.setTraps(nTraps, trapLoadout.classes, trapLoadout.chances)
	}
	return new SewerPainter()
		.setWater(feeling === 'water' ? 0.85 : 0.3, 5)
		.setGrass(feeling === 'grass' ? 0.8 : 0.2, 4)
		.setTraps(nTraps, trapLoadout.classes, trapLoadout.chances)
}


// ---------------------------------------------------------------------------
// Regular mob spawning (MobSpawner + RegularLevel.createMobs)
// ---------------------------------------------------------------------------

/**
 * Stable content ids for the mob classes reachable from the depth 1–4
 * MobSpawner rotation. These ids are the generation/engine handoff; actual
 * stats/AI live in the content module.
 */
export const SEWER_MOB_IDS = Object.freeze({
	rat: 'mob:rat',
	snake: 'mob:snake',
	gnoll: 'mob:gnoll',
	swarm: 'mob:swarm',
	crab: 'mob:crab',
	slime: 'mob:slime',
	thief: 'mob:thief',
	albino: 'mob:albino',
	gnollExile: 'mob:gnoll-exile',
	hermitCrab: 'mob:hermit-crab',
	causticSlime: 'mob:caustic-slime',
} as const satisfies Record<string, ContentId>)

const MOB_SOURCES: Readonly<Record<string, string>> = Object.freeze({
	'mob:rat': 'actors/mobs/Rat.java',
	'mob:snake': 'actors/mobs/Snake.java',
	'mob:gnoll': 'actors/mobs/Gnoll.java',
	'mob:swarm': 'actors/mobs/Swarm.java',
	'mob:crab': 'actors/mobs/Crab.java',
	'mob:slime': 'actors/mobs/Slime.java',
	'mob:thief': 'actors/mobs/Thief.java',
	'mob:albino': 'actors/mobs/Albino.java',
	'mob:gnoll-exile': 'actors/mobs/GnollExile.java',
	'mob:hermit-crab': 'actors/mobs/HermitCrab.java',
	'mob:caustic-slime': 'actors/mobs/CausticSlime.java',
})

const MOB_RARE_ALTS: Readonly<Record<string, ContentId>> = Object.freeze({
	'mob:rat': 'mob:albino',
	'mob:gnoll': 'mob:gnoll-exile',
	'mob:crab': 'mob:hermit-crab',
	'mob:slime': 'mob:caustic-slime',
	'mob:thief': 'mob:bandit',
	'mob:necromancer': 'mob:spectral-necromancer',
	'mob:brute': 'mob:armored-brute',
	'mob:dm200': 'mob:dm201',
	'mob:monk': 'mob:senior',
	'mob:scorpio': 'mob:acidic',
})

function standardMobRotation(depth: number): ContentId[] {
	switch (depth) {
		case 1:
		default:
			// 3x rat, 1x snake
			return ['mob:rat', 'mob:rat', 'mob:rat', 'mob:snake']
		case 2:
			// 2x rat, 1x snake, 2x gnoll
			return ['mob:rat', 'mob:rat', 'mob:snake', 'mob:gnoll', 'mob:gnoll']
		case 3:
			// 1x rat, 1x snake, 3x gnoll, 1x swarm, 1x crab
			return ['mob:rat', 'mob:snake', 'mob:gnoll', 'mob:gnoll', 'mob:gnoll', 'mob:swarm', 'mob:crab']
		case 4:
		case 5:
			// 1x gnoll, 1x swarm, 2x crab, 2x slime
			return ['mob:gnoll', 'mob:swarm', 'mob:crab', 'mob:crab', 'mob:slime', 'mob:slime']
		case 6:
			// 3x skeleton, 1x thief, 1x swarm
			return ['mob:skeleton', 'mob:skeleton', 'mob:skeleton', 'mob:thief', 'mob:swarm']
		case 7:
			// 3x skeleton, 1x thief, 1x DM-100, 1x guard
			return ['mob:skeleton', 'mob:skeleton', 'mob:skeleton', 'mob:thief', 'mob:dm100', 'mob:guard']
		case 8:
			// 2x skeleton, 1x thief, 2x DM-100, 2x guard, 1x necromancer
			return ['mob:skeleton', 'mob:skeleton', 'mob:thief', 'mob:dm100', 'mob:dm100', 'mob:guard', 'mob:guard', 'mob:necromancer']
		case 9:
		case 10:
			// 1x skeleton, 1x thief, 2x DM-100, 2x guard, 2x necromancer
			return ['mob:skeleton', 'mob:thief', 'mob:dm100', 'mob:dm100', 'mob:guard', 'mob:guard', 'mob:necromancer', 'mob:necromancer']
		case 11:
			// 3x bat, 1x brute, 1x shaman (variant resolved in drawMob)
			return ['mob:bat', 'mob:bat', 'mob:bat', 'mob:brute', 'mob:shaman']
		case 12:
			return ['mob:bat', 'mob:bat', 'mob:brute', 'mob:brute', 'mob:shaman', 'mob:spinner']
		case 13:
			return ['mob:bat', 'mob:brute', 'mob:brute', 'mob:shaman', 'mob:shaman', 'mob:spinner', 'mob:spinner', 'mob:dm200']
		case 14:
		case 15:
			return ['mob:bat', 'mob:brute', 'mob:shaman', 'mob:shaman', 'mob:spinner', 'mob:spinner', 'mob:dm200', 'mob:dm200']
		case 16:
			return ['mob:ghoul', 'mob:ghoul', 'mob:ghoul', 'mob:elemental', 'mob:warlock']
		case 17:
			return ['mob:ghoul', 'mob:elemental', 'mob:elemental', 'mob:warlock', 'mob:monk']
		case 18:
			return ['mob:ghoul', 'mob:elemental', 'mob:warlock', 'mob:warlock', 'mob:monk', 'mob:monk', 'mob:golem']
		case 19:
			return ['mob:elemental', 'mob:warlock', 'mob:warlock', 'mob:monk', 'mob:monk', 'mob:golem', 'mob:golem', 'mob:golem']
		case 21:
			return ['mob:succubus', 'mob:succubus', 'mob:eye']
		case 22:
			return ['mob:succubus', 'mob:eye']
		case 23:
			return ['mob:succubus', 'mob:eye', 'mob:eye', 'mob:scorpio']
		case 24:
			return ['mob:succubus', 'mob:eye', 'mob:eye', 'mob:scorpio', 'mob:scorpio', 'mob:scorpio']
	}
}

function getMobRotation(random: GameRandom, depth: number, ratSkullLevel = -1): ContentId[] {
	const rotation = standardMobRotation(depth)

	// MobSpawner.addRareMobs: only depth 4 has a sewer rare addition.
	if (depth === 4 && random.Float() < Math.fround(0.025)) {
		rotation.push(SEWER_MOB_IDS.thief)
	}
	if (depth === 9 && random.Float() < Math.fround(0.025)) rotation.push('mob:bat')
	if (depth === 14 && random.Float() < Math.fround(0.025)) rotation.push('mob:ghoul')

	// MobSpawner.swapMobAlts: one Float per rotation entry; RatSkull scales the chance.
	const altChance = ratSkullMobSpawnAltChance(ratSkullLevel)
	for (let i = 0; i < rotation.length; i++) {
		if (random.Float() < altChance) {
			const alt = MOB_RARE_ALTS[rotation[i]!]
			if (alt) rotation[i] = alt
		}
	}

	random.shuffle(rotation)
	return rotation
}

/** One `Level.createMob` draw: the final type plus the always-drawn champion roll. */
export interface DrawnMob {
	readonly typeId: ContentId
	readonly championType: ChampionType
	/** Constructor-time loot category for DM200/Golem/Thief variants. */
	readonly lootCategory?: MobLootCategory
}

function drawMob(random: GameRandom, depth: number, rotation: ContentId[], ratSkullLevel = -1): DrawnMob {
	if (rotation.length === 0) rotation.push(...getMobRotation(random, depth, ratSkullLevel))
	let typeId = rotation.shift()!
	// Shaman.random() draws one Float and picks red/blue/purple.
	if (typeId === 'mob:elemental') {
		const kind = rollElementalKind(random, ratSkullMobSpawnAltChance(ratSkullLevel))
		typeId = `mob:${kind}-elemental`
	}
	if (typeId === 'mob:shaman') {
		const roll = random.Float()
		typeId = roll < 0.4 ? 'mob:shaman-red' : roll < 0.8 ? 'mob:shaman-blue' : 'mob:shaman-purple'
	}
	// Constructors draw Random.oneOf(WEAPON, ARMOR) for DM200/Golem and
	// Random.oneOf(RING, ARTIFACT) for Thief. The result is kept because it
	// decides createLoot() later.
	let lootCategory: MobLootCategory | undefined
	if (typeId === 'mob:dm200' || typeId === 'mob:dm201' || typeId === 'mob:golem' || typeId === 'mob:dk-golem') {
		lootCategory = random.Int(2) === 0 ? 'WEAPON' : 'ARMOR'
	}
	if (typeId === SEWER_MOB_IDS.thief || typeId === 'mob:bandit') {
		lootCategory = random.Int(2) === 0 ? 'RING' : 'ARTIFACT'
	}
	// ChampionEnemy.rollForChampion always draws Random.Int(6).
	const championType = CHAMPION_ROLL_TYPES[random.Int(6)]!
	return { typeId, championType, ...(lootCategory ? { lootCategory } : {}) }
}

/** `ChampionEnemy.rollForChampion` switch order. */
const CHAMPION_ROLL_TYPES: readonly ChampionType[] = Object.freeze([
	'blazing', 'projecting', 'antimagic', 'giant', 'blessed', 'growing',
])

/**
 * `Level.createMob()` for out-of-generation spawns (e.g. `SummoningTrap`):
 * build a fresh MobSpawner rotation, randomize alts, then draw mobs with the
 * same extra constructor/champion rolls as regular placement. Upstream caches
 * the remaining queue on the level; callers that spawn several mobs at once
 * should build one rotation and reuse it.
 */
export function createMobRotation(random: GameRandom, depth: number, ratSkullLevel = -1): ContentId[] {
	return getMobRotation(random, depth, ratSkullLevel)
}

export function drawMobFromRotation(random: GameRandom, depth: number, rotation: ContentId[], ratSkullLevel = -1): DrawnMob {
	return drawMob(random, depth, rotation, ratSkullLevel)
}

function regularMobLimit(random: GameRandom, depth: number, feeling: LevelFeeling): number {
	let mobs = 3 + (depth % 5) + random.Int(3)
	if (feeling === 'large') mobs = Math.ceil(Math.fround(mobs * Math.fround(1.33)))
	return mobs
}

function mobCellValid(
	level: LevelContext,
	room: StandardRoom,
	cell: number,
	entranceFov: readonly boolean[],
	distance: Int32Array,
	passable: readonly boolean[],
	solid: readonly boolean[],
): boolean {
	if (level.findMob(cell) !== undefined) return false
	if (entranceFov[cell]) return false
	if (distance[cell] !== GRID_UNREACHABLE) return false
	if (!passable[cell]) return false
	if (solid[cell]) return false
	if (!room.canPlaceCharacter(level.cellToPoint(cell), level)) return false
	if (cell === level.exit()) return false
	if (level.traps.some(trap => trap.cell === cell)) return false
	// Plants are not generated in this slice; upstream also checks plants here.
	// Sewer mobs have no LARGE property, and champion promotion is challenge-only.
	return true
}

function createRegularMobs(
	level: LevelContext,
	rooms: Room[],
	random: GameRandom,
	depth: number,
	feeling: LevelFeeling,
	challengesMask: number,
	mobsToChampion: number,
	ratSkullLevel = -1,
): number {
	const mobsToSpawn = depth === 1 ? 8 : regularMobLimit(random, depth, feeling)
	const stdRooms: StandardRoom[] = []
	for (const room of rooms) {
		if (room instanceof StandardRoom) {
			const weight = room.mobSpawnWeight()
			for (let i = 0; i < weight; i++) stdRooms.push(room)
		}
	}
	if (stdRooms.length === 0) return mobsToChampion
	random.shuffle(stdRooms)

	const entranceRoom = rooms.find(room => room.isEntrance())
	if (!entranceRoom) throw new LevelGenerationFailure('regular level has no entrance room', 0)
	const entrance = level.entrance()
	const losBlocking = level.map.map(terrain => (terrainFlags(terrain) & TerrainFlag.LOS_BLOCKING) !== 0)
	const entranceFov = computeFov(level.width, level.height, entrance % level.width, Math.floor(entrance / level.width), losBlocking, 8)

	const walkable = new Array<boolean>(level.map.length)
	const passable = new Array<boolean>(level.map.length)
	const solid = new Array<boolean>(level.map.length)
	for (let i = 0; i < level.map.length; i++) {
		const flags = terrainFlags(level.map[i] ?? Terrain.WALL)
		passable[i] = (flags & TerrainFlag.PASSABLE) !== 0
		solid[i] = (flags & TerrainFlag.SOLID) !== 0
		walkable[i] = !solid[i]
	}
	// Doors inside the entrance room are ignored for this walk, but doors on
	// the edge are not (upstream RegularLevel.createMobs).
	for (let y = entranceRoom.top + 1; y < entranceRoom.bottom; y++) {
		for (let x = entranceRoom.left + 1; x < entranceRoom.right; x++) {
			const cell = x + y * level.width
			if (passable[cell]) walkable[cell] = true
		}
	}
	const distance = gridDistanceMap(level.width, level.height, entrance, walkable, 8)

	let stdRoomIndex = 0
	type PendingMob = DrawnMob & { champion?: { type: ChampionType; multiplier: number } }
	let pendingMob: PendingMob | null = null
	const rotation: ContentId[] = []
	let remaining = mobsToSpawn
	let guard = 0
	let mobsToChampionLeft = mobsToChampion

	const drawPending = (): PendingMob => {
		const drawn = drawMob(random, depth, rotation, ratSkullLevel)
		const roll = rollForChampion({
			mask: challengesMask,
			mobsToChampion: mobsToChampionLeft,
			scalingDepth: depth,
			mobKind: championMobKindFor(drawn.typeId),
			mobPassive: false,
			typeRoll: Math.max(0, CHAMPION_TYPES.indexOf(drawn.championType)),
		})
		mobsToChampionLeft = roll.mobsToChampion
		return roll.applied
			? { ...drawn, champion: { type: roll.rolledType, multiplier: growingChampionMultiplier(0) } }
			: drawn
	}

	while (remaining > 0) {
		if (++guard > 10000) throw new LevelGenerationFailure('regular mob placement did not converge', guard)
		if (!pendingMob) pendingMob = drawPending()
		const roomToSpawn = stdRooms[stdRoomIndex % stdRooms.length]!
		stdRoomIndex++

		const tryPlace = (): boolean => {
			let tries = 30
			let valid = false
			do {
				const cell = level.pointToCell(roomToSpawn.random())
				tries--
				valid = mobCellValid(level, roomToSpawn, cell, entranceFov, distance, passable, solid)
				if (valid) {
					level.addMob(pendingMob!.typeId, cell, MOB_SOURCES[pendingMob!.typeId] ?? 'actors/mobs/MobSpawner.java', pendingMob!.champion, pendingMob!.lootCategory ? { lootCategory: pendingMob!.lootCategory } : undefined)
					remaining--
					pendingMob = null
					return true
				}
			} while (tries >= 0)
			return false
		}

		if (!tryPlace()) continue

		// Chance to add a second mob to this room, except on floor 1.
		if (depth > 1 && remaining > 0 && random.Int(4) === 0) {
			pendingMob = drawPending()
			tryPlace()
		}
	}

	for (const mob of level.mobs) {
		if (level.map[mob.cell] === Terrain.HIGH_GRASS || level.map[mob.cell] === Terrain.FURROWED_GRASS) {
			level.map[mob.cell] = Terrain.GRASS
		}
	}
	return mobsToChampionLeft
}

/**
 * `SewerLevel.createMobs -> Ghost.Quest.spawn(this, roomExit)`.
 *
 * Only the first half of upstream `Quest.spawn` lives here: the
 * `Random.Int(5 - Dungeon.depth) == 0` roll and the unlimited
 * `level.pointToCell(roomExit.random())` loop until the cell is not solid, is
 * `openSpace`, and is not the level exit. The ghost mob is added immediately
 * (before `createRegularMobs`, matching upstream's call order).
 *
 * The reward half (armor/weapon tiers, item level, enchant/glyph, item
 * creation) cannot run here: the real item factory and the run's Generator
 * live in the engine. `quest-ghost.ts` records that split in
 * `GHOST_QUEST_GAPS.reward-rolls-run-on-first-interaction`.
 */
function sewerGhostQuestSpawn(level: LevelContext, rooms: Room[], random: GameRandom): void {
	const depth = level.depth
	if (!isGhostQuestSpawnDepth(depth)) return
	// Always consumed on SewerLevel depths 2-4, including a failed roll.
	if (random.Int(5 - depth) !== 0) return
	const roomExit = rooms.find(room => room.isExit())
	if (!roomExit) throw new LevelGenerationFailure('SewerLevel has no exit room for Ghost.Quest.spawn', 0)
	// `Level.create()` runs buildFlagMaps() before createMobs(), so solid and
	// openSpace are the post-paint maps; border cells are forced solid.
	const flags = buildFlagMaps(level, level.width, level.height)
	const openSpace = ghostQuestOpenSpace({ width: level.width, height: level.height, solid: flags.solid })
	const exit = level.exit()
	for (let attempt = 0; attempt < GHOST_QUEST_SPAWN_LIMIT; attempt++) {
		const cell = level.pointToCell(roomExit.random())
		if (cell < 0 || cell >= level.map.length) continue
		if (flags.solid[cell] || !openSpace[cell] || cell === exit) continue
		level.addMob('mob:sad-ghost', cell, 'levels/SewerLevel.java#createMobs')
		return
	}
	// Upstream loops without a bound; fail the build instead of hanging.
	throw new LevelGenerationFailure('Sad Ghost placement did not converge', GHOST_QUEST_SPAWN_LIMIT)
}

function buildFlagMaps(level: LevelContext, width: number, height: number): {
	passable: boolean[]
	solid: boolean[]
	water: boolean[]
	pit: boolean[]
} {
	const length = width * height
	const passable = new Array<boolean>(length).fill(false)
	const solid = new Array<boolean>(length).fill(false)
	const water = new Array<boolean>(length).fill(false)
	const pit = new Array<boolean>(length).fill(false)

	for (let i = 0; i < length; i++) {
		const flags = terrainFlags(level.map[i] ?? Terrain.WALL)
		passable[i] = (flags & TerrainFlag.PASSABLE) !== 0
		solid[i] = (flags & TerrainFlag.SOLID) !== 0
		water[i] = (flags & TerrainFlag.LIQUID) !== 0
		pit[i] = (flags & TerrainFlag.PIT) !== 0
	}

	const lastRow = length - width
	for (let i = 0; i < width; i++) {
		passable[i] = false
		solid[i] = true
		passable[lastRow + i] = false
		solid[lastRow + i] = true
	}
	for (let i = width; i < lastRow; i += width) {
		passable[i] = false
		solid[i] = true
		passable[i + width - 1] = false
		solid[i + width - 1] = true
	}

	return { passable, solid, water, pit }
}

function transitionKind(type: string): 'entrance' | 'exit' | 'branch' {
	if (type === 'regular-exit') return 'exit'
	if (type === 'branch-entrance' || type === 'branch-exit') return 'branch'
	return 'entrance'
}

function buildContractTransitions(level: LevelContext): LevelTransition[] {
	return level.transitions.map((transition, index) => {
		const cells: number[] = []
		for (let y = transition.top; y <= transition.bottom; y++) {
			for (let x = transition.left; x <= transition.right; x++) {
				cells.push(x + y * level.width)
			}
		}
		return {
			id: `transition:${transition.type}:${index}`,
			type: transition.type,
			destinationType: transition.destType,
			centerCell: transition.cell,
			cells,
			destinationDepth: transition.destDepth,
			destinationBranch: transition.destBranch,
			destinationCell: null,
			kind: transitionKind(transition.type),
		}
	})
}

function roomKind(room: Room): GeneratedRoomSummary['kind'] {
	if (room.isEntrance()) return 'entrance'
	if (room.isExit()) return 'exit'
	if (room instanceof GooBossRoom || room instanceof RatKingRoom) return 'boss'
	if (questRoomTypeName(room) !== null || room instanceof BlacksmithRoom || room instanceof ImpRoom) return 'special'
	if (room instanceof StandardRoom) return 'standard'
	if (room instanceof ConnectionRoom) return 'connection'
	if (isPortedSecretRoom(room)) return 'secret'
	if (isPortedSpecialRoom(room) || isShopRoom(room)) return 'special'
	return 'other'
}

function stableRoomType(room: Room): string {
	const boss = sewerBossRoomTypeName(room)
	if (boss) return boss
	const quest = questRoomTypeName(room)
	if (quest) return `QuestRoom:${quest}`
	if (room instanceof BlacksmithRoom) return 'QuestRoom:blacksmith'
	if (room instanceof ImpRoom) return 'QuestRoom:ambitious-imp'
	const entranceExit = entranceExitRoomTypeName(room)
	if (entranceExit) return entranceExit
	const connection = connectionRoomTypeName(room)
	if (connection) return connection
	if (room instanceof StandardRoom) {
		const standard = standardRoomTypeName(room)
		if (standard) return standard
	}
	if (isPortedSecretRoom(room)) return `SecretRoom:${secretRoomKind(room)}`
	if (isPortedSpecialRoom(room)) return `SpecialRoom:${specialRoomKind(room)}`
	if (isShopRoom(room)) return 'SpecialRoom:shop'
	return 'Room'
}

function buildRoomSummaries(rooms: Room[]): GeneratedRoomSummary[] {
	return rooms.map(room => ({
		type: stableRoomType(room),
		kind: roomKind(room),
		left: room.left,
		top: room.top,
		right: room.right,
		bottom: room.bottom,
		sizeCat: room instanceof StandardRoom ? room.sizeCat : null,
		entrance: room.isEntrance(),
		exit: room.isExit(),
	}))
}

function describeSpecialRoom(room: PortedSpecialRoom, level: LevelContext): GeneratedSpecialRoom {
	const cells: number[] = []
	for (let y = room.top + 1; y < room.bottom; y++) {
		for (let x = room.left + 1; x < room.right; x++) cells.push(x + y * level.width)
	}
	return {
		kind: specialRoomKind(room),
		left: room.left,
		top: room.top,
		right: room.right,
		bottom: room.bottom,
		cells,
	}
}

function describeSecretRoom(room: PortedSecretRoom, level: LevelContext): GeneratedSecretRoom {
	const cells: number[] = []
	for (let y = room.top + 1; y < room.bottom; y++) {
		for (let x = room.left + 1; x < room.right; x++) cells.push(x + y * level.width)
	}
	return {
		kind: secretRoomKind(room),
		left: room.left,
		top: room.top,
		right: room.right,
		bottom: room.bottom,
		cells,
	}
}

function buildFidelity(depth: number, feeling: LevelFeeling, specialRooms = false): GenerationFidelity {
	if (depth >= 21) {
		return { mapCore: 'partial', sameSeedAsUpstream: 'no', preBuildRng: 'omitted', omitted: ['Halls special/secret rooms (twenty-one special and twelve secret types are ported, and only when specialRooms is enabled)', 'Halls room merging/region-deco variants', 'Halls trap pool (sewer traps used as placeholder)', 'Halls mob rotation beyond depth 22'] }
	}
	if (depth >= 16) {
		return { mapCore: 'partial', sameSeedAsUpstream: 'no', preBuildRng: 'omitted', omitted: ['City special/secret rooms (twenty-one special and twelve secret types are ported, and only when specialRooms is enabled); the legacy Imp token quest room is generated on depths 17-19', 'City room merging/decorations beyond simple wall/empty deco', 'City trap pool (sewer traps used as placeholder)', 'City mob rotation beyond depth 16', 'City 20 ImpShopkeeper stock depth/ordering details'] }
	}
	if (depth >= 11) {
		return {
			mapCore: 'partial', sameSeedAsUpstream: 'no', preBuildRng: 'omitted',
			omitted: [
				'Caves special/secret rooms (twenty-one special and twelve secret types are ported, and only when specialRooms is enabled); the Blacksmith quest room is generated on depths 12-14',
				'Caves room merging/corner filling and chasm/gold decoration',
				'Caves trap pool (sewer traps used as placeholder)',
				'Cave mob rotation beyond depth 11',
				'MiningLevel branch floor (MineEntrance/MineGiantRoom/MineSecretRoom) and the Blacksmith reward/mine boss content',
			],
		}
	}
	if (depth >= 6) {
		return {
			mapCore: 'partial', sameSeedAsUpstream: 'no', preBuildRng: 'omitted',
			omitted: [
				'Prison special/secret rooms (twenty-one special and twelve secret types are ported, and only when specialRooms is enabled); the Wandmaker quest room is generated on depths 7-9',
				'Prison trap classes (sewer trap pool retained as a temporary placeholder)',
				'Prison chasm decoration pass',
				'Prison mob rotation beyond depth 6',
				'Wandmaker MassGrave random item/armor loot is rolled but not materialised',
				'run-state pre-build RNG and item generation',
			],
		}
	}
	if (depth === 5) {
		return {
			mapCore: 'ported',
			sameSeedAsUpstream: 'unverified',
			preBuildRng: 'exact',
			omitted: [
				'Bones.get() item remains in SewerBossLevel.createItems (no bones state supplied)',
				'custom tile texture payloads are descriptors, not rendered image data',
				'seal()/unseal() gameplay terrain changes are not part of level generation',
			],
		}
	}
	const omitted = [
		'special rooms: all upstream special rooms are ported (Crypt/Library/Treasury/Pool/Storage/Laboratory/Armory/Traps/MagicalFire/ToxicGas/WeakFloor/Statue/Pit/CrystalVault/CrystalChoice/CrystalPath/MagicWell/Sentry/Runestone/Garden/Sacrifice). Storage uses the Fire hazard to burn its barricade. Shops are generated on depths 6/11/16 with ported stock and FOR_SALE heaps (no trade UI yet). SpecialRoom.runSpecials rotation and the 6/3/1 weighting are implemented over the ported types; secret-room counts follow SecretRoom.secretsForFloor and all twelve upstream secret rooms are ported (Maze/Laboratory/Library/Garden/Larder/Well/Runestone/Artillery/ChestChasm/Honeypot/Hoard/Summoning)',
		'run-state pre-build RNG: initial food/strength/upgrade/stylus/stone item rolls; the depth>1 feeling roll is now drawn first on the layer stream (MossyClump/TrapMechanism overrides not wired)',
		'item generation/drops (Generator decks, heaps, mimics, keys, lore pages)',
		'PlantsRoom planting is ported (SEED deck draws in room-paint order) via a per-instance paint hook in generation.ts; GardenRoom/SecretGardenRoom/SecretLarderRoom plants are recorded through LevelContext.plant and merged into the same plants output. The upstream Foliage light blob for the two gardens is not ported (lighting-only gap)',
		'Sad Ghost reward rolls (armor/weapon tiers, item level, enchant/glyph) happen on the first ghost talk with a web-owned Generator deck, not inside SewerLevel.createMobs; the spawn roll and Ghost placement are ported here',
		'Sad Ghost Wandering heap/exit avoidance: the registered Ghost is a passive neutral NPC',
		'mob champion promotion/trinkets (no challenge or trinket state; the Int(6) roll is still consumed)',
		'early guide-page drop gating reads the per-save journal state (SPDSettings.intro replay not wired); RegularLevel guide-page and RegionLorePage lore drops are wired on pushed Random.Long() streams',
	]
	if (feeling === 'large') {
		omitted.push('LARGE feeling extra food item and extra special room')
	}
	if (feeling === 'secrets') {
		omitted.push('SECRETS feeling extra secret room')
	}
	if (specialRooms) {
		const index = omitted.indexOf('special rooms: the ported special rooms are Crypt/Library/Treasury/Pool/Storage/Laboratory/Armory/Traps/MagicalFire/ToxicGas/WeakFloor/Statue/Pit/CrystalVault/CrystalChoice/CrystalPath/MagicWell/Sentry/Runestone/Garden; Sacrifice and the remaining upstream special types are not implemented. Storage uses the Fire hazard to burn its barricade. Shops are generated on depths 6/11/16 with ported stock and FOR_SALE heaps (no trade UI yet). SpecialRoom.runSpecials rotation and the 6/3/1 weighting are implemented over the ported subset; secret-room counts follow SecretRoom.secretsForFloor and five of the twelve upstream secret types are ported (Maze/Laboratory/Library/Garden/Larder)')
		if (index >= 0) {
			omitted[index] = 'special rooms: one ported room per floor chosen by the upstream runSpecials rotation and 6/3/1 weighting over all upstream types (Crypt/Library/Treasury/Pool/Storage/Laboratory/Armory/Traps/MagicalFire/ToxicGas/WeakFloor/Statue/Pit/CrystalVault/CrystalChoice/CrystalPath/MagicWell/Sentry/Runestone/Garden/Sacrifice). Secret rooms use upstream per-floor counts over all twelve ported types (Maze/Laboratory/Library/Garden/Larder/Well/Runestone/Artillery/ChestChasm/Honeypot/Hoard/Summoning)'
		}
	}
	return {
		mapCore: 'partial',
		sameSeedAsUpstream: 'no',
		preBuildRng: 'omitted',
		omitted,
	}
}

function makeMapState(
	depth: Depth,
	level: LevelContext,
	rooms: Room[],
	layerSeed: string,
	feeling: LevelFeeling,
	fidelity: GenerationFidelity,
	plants: readonly GeneratedPlant[],
	wandmaker: GeneratedWandmakerQuest | null,
	blacksmith: GeneratedBlacksmithQuest | null,
	imp: GeneratedImpQuest | null,
): MapState {
	const width = level.width
	const height = level.height
	const flags = buildFlagMaps(level, width, height)
	const transitions = buildContractTransitions(level)
	const roomSummaries = buildRoomSummaries(rooms)

	const generationData: JsonObject = {
		schema: `${GENERATION_SCHEMA}/${GENERATION_VERSION}`,
		depth,
		feeling,
		layerSeed,
		fidelity: {
			mapCore: fidelity.mapCore,
			sameSeedAsUpstream: fidelity.sameSeedAsUpstream,
			preBuildRng: fidelity.preBuildRng,
			omitted: [...fidelity.omitted],
		},
		rooms: roomSummaries.map(room => ({
			type: room.type,
			kind: room.kind,
			left: room.left,
			top: room.top,
			right: room.right,
			bottom: room.bottom,
			sizeCat: room.sizeCat,
			entrance: room.entrance,
			exit: room.exit,
		})),
		traps: level.traps.map(trap => ({
			typeId: trap.typeId,
			cell: trap.cell,
			visible: trap.visible,
			active: trap.active,
		})),
		customTiles: level.customTiles.map(tile => ({
			kind: tile.kind,
			left: tile.left,
			top: tile.top,
			width: tile.width,
			height: tile.height,
		})),
		customWalls: level.customWalls.map(tile => ({
			kind: tile.kind,
			left: tile.left,
			top: tile.top,
			width: tile.width,
			height: tile.height,
		})),
		customTerrain: level.customTerrain.map(tile => ({
			kind: tile.kind,
			left: tile.left,
			top: tile.top,
			width: tile.width,
			height: tile.height,
		})),
		mobSpawns: level.mobs.map(mob => ({ typeId: mob.typeId, cell: mob.cell })),
	}

	const components: ComponentState[] = [
		{
			typeId: SEWER_GENERATION_COMPONENT_ID,
			version: GENERATION_VERSION,
			data: generationData,
		},
	]
	if (wandmaker) {
		components.push({
			typeId: WANDMAKER_QUEST_COMPONENT_ID,
			version: WANDMAKER_QUEST_COMPONENT_VERSION,
			data: JSON.parse(JSON.stringify(wandmaker)) as JsonObject,
		})
	}
	if (blacksmith) {
		components.push({
			typeId: BLACKSMITH_QUEST_COMPONENT_ID,
			version: BLACKSMITH_QUEST_COMPONENT_VERSION,
			data: JSON.parse(JSON.stringify(blacksmith)) as JsonObject,
		})
	}
	if (imp) {
		components.push({
			typeId: IMP_QUEST_COMPONENT_ID,
			version: IMP_QUEST_COMPONENT_VERSION,
			data: JSON.parse(JSON.stringify(imp)) as JsonObject,
		})
	}

	const heaps: HeapState[] = []

	const levelId = depth === 5 ? `level:sewer-boss:${depth}` : `level:sewer:${depth}`
	const typeId: ContentId = depth === 5 ? 'level:sewer-boss' : 'level:sewer'

	return {
		id: levelId,
		typeId,
		depth,
		branch: 0,
		width,
		height,
		terrain: [...level.map],
		passable: flags.passable,
		solid: flags.solid,
		water: flags.water,
		pit: flags.pit,
		tileset: depth >= 21 ? 'halls' : depth >= 16 ? 'city' : depth >= 11 ? 'caves' : depth >= 6 ? 'prison' : 'sewer',
		heroFov: new Array<boolean>(width * height).fill(false),
		visited: new Array<boolean>(width * height).fill(false),
		mapped: new Array<boolean>(width * height).fill(false),
		locked: false,
		transitions,
		heaps,
		mobIds: [],
		components,
		...(plants.length > 0 ? { plants: plants.map(plant => ({ kind: plant.kind, pos: plant.pos })) } : {}),
	}
}

/**
 * Generate one main-branch floor. `seed` is the run seed by default; the
 * per-depth layer seed is derived exactly like `Dungeon.seedForDepth`.
 *
 * The returned map is a pure data snapshot. mobSpawns/itemSpawns are kept
 * separate because actor/item instance IDs are owned by the engine.
 */

/**
 * Build a playable MapState from the exact upstream boss layout data. The
 * depth-10 level is the `PrisonBossLevel` start map: its REGULAR_EXIT transition
 * is deliberately wall-embedded until the engine installs the end map after
 * Tengu dies. The engine owns the start/pause/arena/end state machine.
 */
function bossLevel(depth: BossDepth, seed: string, options: GenerateLevelOptions = {}): GeneratedLevel {
	const layout: BossLevelLayout = buildBossLevelLayout(depth, depth === 10 ? { prisonPhase: 'start' } : undefined)
	const layerSeed = layerSeedFor(seed, depth, 'upstream-layer')
	const random = layerRandomFromSeed(layerSeed)
	const width = layout.width
	const height = layout.height
	// HallsBossLevel.build keeps the exit behind WALL_DECO until `unseal()`.
	// The layout exposes both snapshots; play must start from the sealed one.
	const terrain = [...(layout.sealedTerrain ?? layout.terrain)]
	const passable = [...layout.passable]
	const solid = [...layout.solid]
	const water = [...layout.water]
	const pit = [...layout.pit]
	if (layout.sealedTerrain) {
		for (let cell = 0; cell < terrain.length; cell++) {
			const flags = terrainFlags(terrain[cell] ?? Terrain.WALL)
			passable[cell] = (flags & TerrainFlag.PASSABLE) !== 0
			solid[cell] = (flags & TerrainFlag.SOLID) !== 0
			water[cell] = (flags & TerrainFlag.LIQUID) !== 0
			pit[cell] = (flags & TerrainFlag.PIT) !== 0
		}
		const lastRow = terrain.length - width
		for (let cell = 0; cell < width; cell++) {
			passable[cell] = false
			solid[cell] = true
			passable[lastRow + cell] = false
			solid[lastRow + cell] = true
		}
		for (let cell = width; cell < lastRow; cell += width) {
			passable[cell] = false
			solid[cell] = true
			passable[cell + width - 1] = false
			solid[cell + width - 1] = true
		}
	}
	const transitions = layout.transitions.map((transition, index) => normalizeLevelTransition({
		id: `transition:${transition.kind}:${index}`,
		cells: [...transition.cells],
		centerCell: transition.centerCell,
		destinationDepth: transition.destinationDepth,
		destinationBranch: transition.destinationBranch,
		destinationCell: null,
		kind: transition.kind,
	}, 0))
	if (depth === 15) {
		const arena = layout.rooms.find(room => room.kind === 'arena') ?? layout.rooms[0]
		const candidates = passable
			.map((value, cell) => value && cell !== layout.entranceCell && cell !== layout.exitCell ? cell : -1)
			.filter(cell => cell >= 0)
			.filter(cell => arena ? cell % width >= arena.left && cell % width <= arena.right && Math.floor(cell / width) >= arena.top && Math.floor(cell / width) <= arena.bottom : true)
		for (let index = 0; index < Math.min(4, candidates.length); index++) {
			const cell = candidates[Math.floor((index + 1) * candidates.length / 5)]!
			terrain[cell] = Terrain.INACTIVE_TRAP
			passable[cell] = true
			solid[cell] = false
		}
	}
	// `CityBossLevel.pedestals`: the four fixed arena corners. DwarfKing's
	// `getSummoningPos()` picks a clear pedestal; they are not random floor cells.
	const portalCells: number[] = depth === 20
		? [...(layout.landmarks.find(landmark => landmark.id === 'city-summoning-pedestals')?.cells ?? [])]
		: []
	const map: MapState = {
		id: `${layout.typeId}:${depth}`, typeId: layout.typeId, depth, tileset: layout.tileset, branch: 0,
		width, height, terrain,
		passable, solid, water, pit,
		heroFov: new Array<boolean>(width * height).fill(false), visited: new Array<boolean>(width * height).fill(false), mapped: new Array<boolean>(width * height).fill(false),
		locked: false,
		transitions,
		heaps: [], mobIds: [],
		components: (() => {
			const gateCells = layout.landmarks.filter(landmark => landmark.kind === 'gate').flatMap(landmark => landmark.cells)
			const doorCells = layout.landmarks.filter(landmark => landmark.kind === 'door').flatMap(landmark => landmark.cells)
			const throneCells = layout.landmarks.filter(landmark => landmark.kind === 'throne').flatMap(landmark => landmark.cells)
			return gateCells.length || doorCells.length || throneCells.length || portalCells.length ? [{ typeId: 'engine:boss-arena', version: 1, data: { gateCells, doorCells, throneCells, portalCells } }] : []
		})(),
	}
	if (depth === 20) {
		// `CityBossLevel.build` -> `ImpShopRoom.paint` rolls the stock during
		// levelgen; `spawnShop()` only places the stored list after DK dies.
		const stock = generateImpShopStock(20, random, options.shopBag ?? null, options.shopSandBags ?? 0)
		;(map.components as any[]).push({ typeId: IMP_SHOP_STOCK_COMPONENT_ID, version: 1, data: { stock } })
	}
	const spawnCell = (cell: number): number => {
		if (map.passable[cell]) return cell
		for (let radius = 1; radius <= 4; radius++) {
			for (let dy = -radius; dy <= radius; dy++) {
				for (let dx = -radius; dx <= radius; dx++) {
					const candidate = cell + dx + dy * width
					if (candidate >= 0 && candidate < map.passable.length && map.passable[candidate]) return candidate
				}
			}
		}
		return cell
	}
	const mobSpawns: GeneratedLevel['mobSpawns'][number][] = [
		// CityBossLevel.seal places the king on the CUSTOM_DECO throne tile;
		// GameScene.add does not require passability, so do not relocate it.
		...layout.bossSpawns.map(spawn => ({
			typeId: spawn.typeId,
			cell: depth === 20 && spawn.typeId === MOB_IDS.dwarfKing ? spawn.cell : spawnCell(spawn.cell),
			source: spawn.note ?? `${layout.phase} boss spawn`,
		})),
		...layout.addSpawns.filter(spawn => spawn.kind === 'add' && depth !== 25).map(spawn => ({ typeId: spawn.typeId, cell: spawnCell(spawn.cell), source: spawn.note ?? `${layout.phase} add spawn` })),
	]
	const rooms: GeneratedRoomSummary[] = layout.rooms.map(room => ({
		type: room.kind,
		kind: room.kind === 'entrance' ? 'entrance' : room.kind === 'exit' ? 'exit' : room.kind === 'boss-room' ? 'boss' : 'other',
		left: room.left, top: room.top, right: room.right, bottom: room.bottom,
		sizeCat: null, entrance: room.kind === 'entrance', exit: room.kind === 'exit',
	}))
	const entranceCell = layout.entranceCell ?? layout.transitions.find(transition => transition.kind === 'entrance')?.centerCell ?? 0
	const exitCell = layout.exitCell ?? 0
	const itemSpawns: GeneratedItemSpawn[] = []
	if (depth === 10) {
		// `PrisonBossLevel.createItems`: one IronKey(10) in a random start cell.
		const startCells = layout.rooms.filter(room => room.kind === 'side-room')
		const room = startCells[random.Int(startCells.length)] ?? layout.rooms[0]!
		const cell = random.IntRange(room.left + 1, room.right - 2)
			+ random.IntRange(room.top + 1, room.bottom - 2) * width
		if (passable[cell]) {
			itemSpawns.push({
				typeId: ITEM_IDS.ironKey, cell, quantity: 1, depth: 10,
				source: 'levels/PrisonBossLevel.java createItems IronKey(10)',
			})
		}
	}
	return {
		map, mobSpawns, itemSpawns, entranceCell, exitCell, layerSeed, randomState: random.exportState(),
		rooms, traps: [], hazards: [], customTiles: [], feeling: 'none',
		fidelity: {
			mapCore: 'partial', sameSeedAsUpstream: 'no', preBuildRng: 'omitted',
			omitted: [...layout.omitted, 'boss createItems decorators (cages), boss loot and challenge variants'],
		},
		// Boss createMobs() is empty, so the run counter carries across the floor.
		mobsToChampion: options.mobsToChampion ?? CHAMPION_MOBS_TO_CHAMPION_INITIAL,
	}
}

/**
 * Depth-26 `LastLevel`. This is a direct projection of `generateLastLevel`:
 * the fixed 16x64 layout, its exact build-time passable/solid/water/pit flags,
 * the cleanWalls visited strip, the single REGULAR_ENTRANCE transition and the
 * Amulet spawn at `AMULET_POS`.
 *
 * LastLevel has no REGULAR_EXIT (`Level.exit()` only falls back to the
 * entrance), so `exitCell` is the contract's "absent" value 0. No room, mob,
 * trap or hazard pipeline runs because upstream LastLevel does not use
 * RegularLevel/`createMob`.
 */
function lastLevel(seed: string, options: GenerateLevelOptions): GeneratedLevel {
	const seedMode: SeedMode = options.seedMode ?? 'upstream-layer'
	const generated = generateLastLevel({ seed, seedMode })
	if (!generated.ok) {
		throw new RangeError(`LastLevel generation failed (${generated.code}): ${generated.message}`)
	}
	const layout = generated.layout
	const depth = LAST_LEVEL_DEPTH
	const width = layout.width
	const height = layout.height
	const transitions: LevelTransition[] = layout.transitions.map((transition, index) => normalizeLevelTransition({
		id: `transition:${transition.kind}:${index}`,
		cells: [...transition.cells],
		centerCell: transition.centerCell,
		destinationDepth: transition.destinationDepth,
		destinationBranch: transition.destinationBranch,
		destinationCell: null,
		kind: transition.kind,
	}, 0))
	const map: MapState = {
		id: `${LAST_LEVEL_TYPE_ID}:${depth}`,
		typeId: LAST_LEVEL_TYPE_ID,
		depth,
		branch: 0,
		width,
		height,
		tileset: layout.tileset,
		terrain: [...layout.terrain],
		passable: [...layout.passable],
		solid: [...layout.solid],
		water: [...layout.water],
		pit: [...layout.pit],
		heroFov: new Array<boolean>(width * height).fill(false),
		visited: [...layout.visited],
		mapped: new Array<boolean>(width * height).fill(false),
		locked: false,
		transitions,
		heaps: [],
		mobIds: [],
		components: [],
	}
	return {
		map,
		// LastLevel.createMob() returns null and createMobs() is empty.
		mobSpawns: [],
		itemSpawns: layout.itemSpawns.map(spawn => ({ ...spawn })),
		entranceCell: layout.entranceCell,
		exitCell: 0,
		layerSeed: generated.layerSeed ?? layerSeedFor(seed, depth, seedMode),
		randomState: generated.randomState,
		// LastLevel does not use the RegularLevel room pipeline.
		rooms: [],
		traps: [],
		hazards: [],
		customTiles: layout.visualPlacements.map(placement => ({
			kind: placement.kind,
			left: placement.left,
			top: placement.top,
			width: placement.width,
			height: placement.height,
		})),
		feeling: layout.feeling,
		fidelity: {
			mapCore: generated.status.mapCore,
			sameSeedAsUpstream: generated.status.sameSeedAsUpstream,
			preBuildRng: generated.status.preBuildRng === 'omitted' ? 'omitted' : 'exact',
			omitted: [...layout.omitted],
		},
		mobsToChampion: options.mobsToChampion ?? CHAMPION_MOBS_TO_CHAMPION_INITIAL,
	}
}

export function generateLevel(
	depth: Depth,
	seed: string,
	options: GenerateLevelOptions = {},
): GeneratedLevel {
	if (depth < 1 || depth > LAST_LEVEL_DEPTH) {
		throw new RangeError('only depths 1-26 are supported by this generator')
	}
	// LastLevel is not a RegularLevel: it always builds a fixed map with
	// Feeling.NONE and never consumes a feeling/special-room RNG stream.
	if (depth === LAST_LEVEL_DEPTH) {
		if ((options.feeling ?? 'none') !== 'none') {
			throw new RangeError('LastLevel does not roll a level feeling')
		}
		return lastLevel(seed, options)
	}
	// Boss floors 5/10/15/20/25 are separate level types. All five have a
	// playable slice; 10/15/20/25 are reduced single-arena layouts.
	if (depth === 5 && (options.feeling ?? 'none') !== 'none') {
		throw new RangeError('SewerBossLevel does not roll a level feeling')
	}
	if (depth === 10 || depth === 15 || depth === 20 || depth === 25) return bossLevel(depth, seed, options)
	const seedMode: SeedMode = options.seedMode ?? 'upstream-layer'
	const layerSeed = layerSeedFor(seed, depth, seedMode)
	// `Level.create` rolls the feeling after the pre-build items and before
	// `build()`; retries reuse the same generator, so the RNG instance is shared.
	let feeling = feelingOrDefault(options)
	let layerRandom: GameRandom | undefined
	let feelingQueues: { mossyClump?: LevelFeelingQueue; trapMechanism?: LevelFeelingQueue } | undefined
	if (options.rollFeeling === true && depth > 1) {
		layerRandom = layerRandomFromSeed(layerSeed)
		const mossyLevel = options.mossyClumpLevel ?? -1
		const trapLevel = options.trapMechanismFeelingLevel ?? -1
		const rolled = rollLevelFeeling(layerRandom, {
			mossyClumpLevel: mossyLevel,
			mossyClumpQueue: options.mossyClumpQueue,
			trapMechanismLevel: trapLevel,
			trapMechanismQueue: options.trapMechanismQueue,
			seed: options.feelingSeed ?? BigInt(layerSeed),
		})
		feeling = rolled.feeling
		if (rolled.mossyClumpQueue !== undefined) feelingQueues = { ...feelingQueues, mossyClump: rolled.mossyClumpQueue }
		if (rolled.trapMechanismQueue !== undefined) feelingQueues = { ...feelingQueues, trapMechanism: rolled.trapMechanismQueue }
	}

	const initialRunRooms = options.runRooms ?? (options.specialRooms === true ? initializeRunRooms(seed) : null)
	const painted = generateOnce(depth, layerSeed, feeling, options, initialRunRooms, layerRandom)
	if (depth !== 5 && options.specialRooms === true && initialRunRooms && !painted.specialRoom) {
		throw new LevelGenerationFailure('special room selection produced no ported room', 1)
	}
	const specialRoom = painted.specialRoom && isPortedSpecialRoom(painted.specialRoom)
		? describeSpecialRoom(painted.specialRoom, painted.level)
		: undefined
	const secretRooms = painted.secretRooms.map(room => describeSecretRoom(room, painted.level))
	const secretRoom = secretRooms[0]
	const fidelity = buildFidelity(depth, feeling, options.specialRooms === true)
	const map = makeMapState(depth, painted.level, painted.rooms, layerSeed, feeling, fidelity, painted.plants, painted.wandmaker, painted.blacksmith, painted.imp)

	// Upstream SewerBossLevel.createMobs() is empty. Its createItems() pushes a
	// separate bones generator after drawing one Long from the main stream.
	if (depth === 5) {
		const bonesSeed = painted.random.Long()
		painted.random.pushGenerator(bonesSeed)
		painted.random.popGenerator()
	}

	return {
		map,
		mobSpawns: painted.level.mobs.map(mob => ({ ...mob })),
		itemSpawns: painted.level.items.map(item => ({ ...item })),
		entranceCell: painted.level.entrance(),
		exitCell: painted.level.exit(),
		layerSeed,
		randomState: painted.random.exportState(),
		rooms: buildRoomSummaries(painted.rooms),
		traps: painted.level.traps.map(trap => ({ ...trap })),
		hazards: painted.level.hazards.map(hazard => ({ ...hazard, cells: [...hazard.cells], intensity: [...hazard.intensity] })),
		customTiles: painted.level.customTiles.map(tile => ({ ...tile })),
		feeling,
		fidelity,
		...(painted.wandmaker ? { wandmaker: painted.wandmaker } : {}),
		...(painted.blacksmith ? { blacksmith: painted.blacksmith } : {}),
		...(painted.imp ? { imp: painted.imp } : {}),
		...(specialRoom ? { specialRoom } : {}),
		...(secretRoom ? { secretRoom } : {}),
		...(secretRooms.length > 0 ? { secretRooms } : {}),
		...(painted.runRooms ? { runRooms: painted.runRooms } : {}),
		...(painted.loreDropped.length > 0 ? { loreDropped: painted.loreDropped.map(drop => ({ ...drop })) } : {}),
		...(feelingQueues ? { feelingQueues } : {}),
		mobsToChampion: painted.mobsToChampion,
	}
}


/**
 * Validator for the project-local `level:sewer-generation` component. The
 * composition/engine validation registry must register this id/version; an
 * unknown component must never be silently loaded (architecture boundary).
 * This validates the container shape, not every room rectangle again.
 */
export function validateSewerGenerationComponent(component: ComponentState): boolean {	if (component.typeId !== SEWER_GENERATION_COMPONENT_ID) return false
	if (component.version !== GENERATION_VERSION) return false
	const data = component.data
	if (data.schema !== `${GENERATION_SCHEMA}/${GENERATION_VERSION}`) return false
	if (!Number.isInteger(data.depth) || Number(data.depth) < 1 || Number(data.depth) > 25) return false
	if (typeof data.feeling !== 'string') return false
	if (typeof data.layerSeed !== 'string') return false
	if (!Array.isArray(data.rooms)) return false
	for (const room of data.rooms) {
		if (typeof room !== 'object' || room === null || Array.isArray(room)) return false
		const value = room as Record<string, unknown>
		if (typeof value.type !== 'string') return false
		for (const key of ['left', 'top', 'right', 'bottom'] as const) {
			if (!Number.isInteger(value[key])) return false
		}
		if (typeof value.entrance !== 'boolean' || typeof value.exit !== 'boolean') return false
	}
	if (!Array.isArray(data.traps)) return false
	for (const trap of data.traps) {
		if (typeof trap !== 'object' || trap === null || Array.isArray(trap)) return false
		const value = trap as Record<string, unknown>
		if (typeof value.typeId !== 'string') return false
		if (!Number.isInteger(value.cell)) return false
		if (typeof value.visible !== 'boolean' || typeof value.active !== 'boolean') return false
	}
	for (const key of ['customTiles', 'customWalls', 'customTerrain', 'mobSpawns'] as const) {
		if (!Array.isArray(data[key])) return false
	}
	return true
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWandmakerSavedItem(value: unknown): boolean {
	if (!isJsonRecord(value)) return false
	return typeof value.id === 'string'
		&& typeof value.typeId === 'string'
		&& Number.isSafeInteger(value.quantity) && Number(value.quantity) > 0
		&& Number.isSafeInteger(value.level)
		&& typeof value.levelKnown === 'boolean'
		&& typeof value.cursed === 'boolean'
		&& typeof value.cursedKnown === 'boolean'
		&& typeof value.identified === 'boolean'
		&& isJsonRecord(value.location)
		&& Array.isArray(value.components)
}

/**
 * Validates the `quest:wandmaker` map component written by `makeMapState`.
 * The engine's validation registry must call this for the id/version.
 */
export function validateWandmakerQuestComponent(component: ComponentState): boolean {
	if (component.typeId !== WANDMAKER_QUEST_COMPONENT_ID) return false
	if (component.version !== WANDMAKER_QUEST_COMPONENT_VERSION) return false
	const data = component.data
	const quest = data.quest
	if (!isJsonRecord(quest)) return false
	if (quest.schema !== WANDMAKER_QUEST_SCHEMA || quest.version !== WANDMAKER_QUEST_VERSION) return false
	if (typeof quest.spawned !== 'boolean') return false
	if (quest.spawned) {
		if (quest.type !== 1 && quest.type !== 2 && quest.type !== 3) return false
		if (typeof quest.given !== 'boolean') return false
		for (const key of ['wand1', 'wand2'] as const) {
			if (quest[key] !== null && quest[key] !== undefined && !isWandmakerSavedItem(quest[key])) return false
		}
		if (quest.type === 2 && !(Number.isSafeInteger(quest.ritualPos) && Number(quest.ritualPos) >= 0)) return false
	}
	if (!Number.isSafeInteger(data.npcCell) || Number(data.npcCell) < 0) return false
	if (!isJsonRecord(data.room)) return false
	if (!['mass-grave', 'ritual-site', 'rot-garden'].includes(String(data.room.kind))) return false
	for (const key of ['left', 'top', 'right', 'bottom'] as const) {
		if (!Number.isSafeInteger(data.room[key])) return false
	}
	if (data.ritualPos !== null && !(Number.isSafeInteger(data.ritualPos) && Number(data.ritualPos) >= 0)) return false
	if (!isJsonRecord(data.material)) return false
	if (data.material.contentId !== null && typeof data.material.contentId !== 'string') return false
	if (typeof data.material.placed !== 'boolean') return false
	if (!Array.isArray(data.material.cells) || !data.material.cells.every(cell => Number.isSafeInteger(cell) && Number(cell) >= 0)) return false
	if (!Array.isArray(data.gaps) || !data.gaps.every(gap => typeof gap === 'string')) return false
	return true
}

/**
 * Validates the `quest:blacksmith` map component written by `makeMapState`.
 * The engine's validation registry must call this for the id/version.
 */
export function validateBlacksmithQuestComponent(component: ComponentState): boolean {
	if (component.typeId !== BLACKSMITH_QUEST_COMPONENT_ID) return false
	if (component.version !== BLACKSMITH_QUEST_COMPONENT_VERSION) return false
	const data = component.data
	if (!isBlacksmithQuestSave(data.quest)) return false
	if (!Number.isSafeInteger(data.npcCell) || Number(data.npcCell) < 0) return false
	if (!isJsonRecord(data.room)) return false
	for (const key of ['left', 'top', 'right', 'bottom'] as const) {
		if (!Number.isSafeInteger(data.room[key])) return false
	}
	if (!Array.isArray(data.pedestals)) return false
	for (const pedestal of data.pedestals) {
		if (!isJsonRecord(pedestal)) return false
		if (!Number.isSafeInteger(pedestal.cell) || Number(pedestal.cell) < 0) return false
		if (pedestal.typeId !== null && typeof pedestal.typeId !== 'string') return false
		if (!Number.isSafeInteger(pedestal.level)) return false
	}
	if (data.branchExitCell !== null && !(Number.isSafeInteger(data.branchExitCell) && Number(data.branchExitCell) >= 0)) return false
	if (!Array.isArray(data.gaps) || !data.gaps.every(gap => typeof gap === 'string')) return false
	return true
}

/** Export a compact structural summary for handoff/debugging. */
export function describeGeneratedLevel(level: GeneratedLevel): JsonObject {
	return {
		id: level.map.id,
		typeId: level.map.typeId,
		depth: level.map.depth,
		width: level.map.width,
		height: level.map.height,
		layerSeed: level.layerSeed,
		feeling: level.feeling,
		entranceCell: level.entranceCell,
		exitCell: level.exitCell,
		mobSpawns: level.mobSpawns.map(mob => ({ typeId: mob.typeId, cell: mob.cell })),
		itemSpawns: level.itemSpawns.map(item => ({
			typeId: item.typeId,
			cell: item.cell,
			quantity: item.quantity,
		})),
		roomCount: level.rooms.length,
		trapCount: level.traps.length,
		fidelity: {
			mapCore: level.fidelity.mapCore,
			sameSeedAsUpstream: level.fidelity.sameSeedAsUpstream,
			preBuildRng: level.fidelity.preBuildRng,
		},
	}
}
