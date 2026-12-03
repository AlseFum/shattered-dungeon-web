/*
 * Shattered Dungeon Web — ordinary-floor loot planning (main-branch 1–24).
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Level.java
 *     (create(): addItemToSpawn(Generator.random(FOOD)), posNeeded/souNeeded,
 *      asNeeded/enchStoneNeeded/intStoneNeeded/trinketCataNeeded, feeling LARGE)
 *   levels/RegularLevel.java (createItems(), randomDropCell())
 *   levels/HallsLevel.java (create() adds two Torches before Level.create())
 *   levels/{Sewer,Prison,Caves,City,Halls}Level.java (ordinary level classes;
 *     only HallsLevel adds a pre-build item)
 *   Dungeon.java (LimitedDrops, posNeeded, souNeeded, asNeeded,
 *     enchStoneNeeded, intStoneNeeded, trinketCataNeeded, bossLevel)
 *   items/Generator.java (Category weights, deck selection, FOOD/POTION/SCROLL)
 *   items/Gold.java (random quantity)
 *   items/food/Food.java, items/potions/PotionOfHealing.java,
 *     items/potions/PotionOfStrength.java, items/scrolls/ScrollOfIdentify.java,
 *     items/scrolls/ScrollOfUpgrade.java
 * at the pinned upstream commit.
 *
 * Supported depths are every main-branch ordinary floor in 1–24. Boss floors
 * 5/10/15/20/25 use their own Level subclasses with overridden createItems()
 * and are rejected with `unsupported-depth`.
 *
 * import generation.ts, does not mutate MapState, does not touch the DOM and
 * does not use Math.random. The caller supplies the map, room summaries, run
 * quota state and an explicit generator; the function returns spawn
 * descriptors for the composition layer.
 *
 * Item draw modes
 * ---------------
 * - upstream-generator (normal game path): the caller injects the ported
 *   `ItemGenerator` built from `item-generator.ts`,
 *   `item-generator-factories.ts` and `item-generator-equipment.ts`. Every
 *   ordinary random drop is a real `Generator.random()` category-deck draw and
 *   every item instance comes from an injected factory that replays the
 *   upstream class's `random()` contract (level/cursed/charges/affix). Classes
 *   without a factory (ARTIFACT, SEED, STONE, TRINKET)
 *   stay explicit `unsupported` entries and are never replaced by another item.
 *   `Level.create()`'s Food pick also runs through `Generator.random(FOOD)`, so
 *   Pasty/MysteryMeat can appear exactly like upstream.
 * - source-rates / supported-fill (legacy reduced pool, only when no generator
 *   is injected): the earlier Food/PotionOfHealing/ScrollOfIdentify/Gold
 *   approximation used by focused planner tests. It is NOT the normal path.
 * The pool derivation, differences and dependency list are in the notes above.
 */

import type { ContentId, Depth, ItemState, MapState } from './contracts'
import { ITEM_DEFINITIONS_BY_ID, ITEM_IDS } from './content'
import { GOLD_ITEM_ID } from './content-ids'
import { Terrain } from './terrain'
import {
	GENERATOR_CATEGORIES,
	type GeneratorCategory,
	type ItemGeneratorState,
} from './item-generator'
import {
	ITEM_FACTORY_GAPS,
	ITEM_FACTORY_SUPPORTED_CLASSES,
} from './item-generator-factories'
import {
	EQUIPMENT_FACTORY_GAPS,
	EQUIPMENT_FACTORY_SUPPORTED_CLASSES,
} from './item-generator-equipment'
import type { GeneratedItemSpawn, LevelFeeling } from './rooms/room'
import {
	mimicToothEbonyMimicChance,
	mimicToothExtraRewardItem,
	mimicToothLockedChestMimicChance,
	mimicToothRegularChestMimicChance,
	mimicToothStealthyMimics,
} from './trinkets'

export const LOOT_GENERATION_SCHEMA = 'shattered-dungeon-web/loot-generation' as const
export const LOOT_GENERATION_VERSION = 1 as const

/**
 * Upstream `Dungeon.LimitedDrops` fields that ordinary-floor loot reads or
 * writes. The caller owns this run state; the planner returns the next value.
 */
export interface LootRunQuota {
	readonly strengthPotions: number
	readonly upgradeScrolls: number
	readonly arcaneStyli: number
	readonly enchantStone: boolean
	readonly intStone: boolean
	readonly trinketCatalyst: boolean
}

export function emptyLootQuota(): LootRunQuota {
	return Object.freeze({
		strengthPotions: 0,
		upgradeScrolls: 0,
		arcaneStyli: 0,
		enchantStone: false,
		intStone: false,
		trinketCatalyst: false,
	})
}

/**
 * Minimal generator surface used by this module. `GameRandom` satisfies it;
 * tests can pass a scripted implementation to pin call order.
 */
export interface LootRandom {
	/** Optional Long-seeded sub-stream (`Random.pushGenerator(Random.Long())`). */
	Long?(): bigint
	pushGenerator?(seed: bigint): void
	popGenerator?(): boolean
	Int(max: number): number
	Int(min: number, max: number): number
	Float(): number
	IntRange(min: number, max: number): number
	chances(weights: readonly number[]): number
	shuffle<T>(list: T[]): void
}

/**
 * Structural subset of `GeneratedRoomSummary` (generation.ts) needed by
 * `RegularLevel.randomDropCell`. `sizeCat !== null` means the room is an
 * upstream `StandardRoom` (entrance and exit variants included).
 */
export interface LootRoom {
	readonly type: string
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
	readonly sizeCat: string | null
	readonly entrance: boolean
	readonly exit: boolean
}

export interface LootTrapInput {
	readonly typeId: ContentId
	readonly cell: number
	/** Optional override for a future trap class; the known id set is built in. */
	readonly destroysItems?: boolean
}

export type LootPoolMode = 'source-rates' | 'supported-fill' | 'upstream-generator'

/** Structural `GeneratorItemResult<ItemState>` surface used by the planner. */
export interface LootGeneratorGap {
	readonly kind: string
	readonly upstreamClass: string
	readonly contentId: ContentId | null
	readonly suggestedContentId: string | null
	readonly category: GeneratorCategory | null
	readonly tier: number | null
	readonly streamImpact: 'none' | 'item-draws-skipped'
	readonly note: string
}

export interface LootGeneratorItemResult {
	/** Null when no factory (or content id) exists for the drawn class. */
	readonly item: ItemState | null
	readonly requestedClass: string
	readonly upstreamClass: string
	readonly contentId: ContentId | null
	readonly category: GeneratorCategory | null
	readonly tier: number | null
	readonly exoticFrom: string | null
	/** False when a missing factory skipped that item's `random()` draws. */
	readonly streamExact: boolean
	readonly gaps: readonly LootGeneratorGap[]
}

/**
 * The ported `ItemGenerator<ItemState>` satisfies this surface. Its `rng` must
 * be the same object as `FloorLootInput.rng` so Generator-owned draws and
 * levelgen draws stay in upstream order.
 */
export interface LootItemGenerator {
	random(): LootGeneratorItemResult
	random(category: 'FOOD'): LootGeneratorItemResult
	exportState(): ItemGeneratorState
	/** Mimic prize generation (`Mimic.generatePrize`). */
	randomByClass?(upstreamClass: string): LootGeneratorItemResult
	randomMissile?(useDefaults?: boolean): LootGeneratorItemResult
	randomWeapon?(useDefaults?: boolean): LootGeneratorItemResult
	randomArmor?(): LootGeneratorItemResult
	randomUsingDefaults?(category?: 'RING'): LootGeneratorItemResult
}

/** Generator/factory coverage report persisted with the floor's loot state. */
export interface LootGeneratorReport {
	readonly mode: 'item-generator'
	readonly factoryClasses: number
	readonly gapClasses: number
	/** Positive-deck-weight classes reachable by `Generator.random()` with no factory. */
	readonly reachableGapClasses: readonly string[]
	/** Categories whose positive-weight classes all lack a factory. */
	readonly unsupportedCategories: readonly string[]
	/** Categories that can draw at least one class without a factory. */
	readonly partialCategories: readonly string[]
	readonly firstDeck: boolean
	readonly categoryProbs: readonly number[]
	/** True only when every item draw on this floor had a factory. */
	readonly itemDrawsExact: boolean
	readonly notes: readonly string[]
}

export interface FloorLootInput {
	/** Main-branch ordinary floors only (1–24, excluding 5/10/15/20/25). */
	readonly depth: Depth
	readonly map: MapState
	/** Pass `generated.rooms` directly; the structural subset is compatible. */
	readonly rooms: readonly LootRoom[]
	readonly runQuota: LootRunQuota
	/** Mutated exactly in the documented order. */
	readonly rng: LootRandom
	/**
	 * Normal game path: the ported `ItemGenerator` with the factory registry.
	 * Its rng must be `input.rng` (same object). When present, `poolMode` may
	 * not be supplied; random drops use the upstream category decks and the
	 * factory-created `ItemState` is returned in `LootItemSpawn.item`.
	 */
	readonly generator?: LootItemGenerator
	/**
	 * Legacy reduced-pool options, only valid without `generator`.
	 * `source-rates` (default) keeps the unconditional supported-item
	 * probabilities (26.4/70) and records unsupported random slots instead of
	 * spawning a fallback. `supported-fill` renormalizes to 26.4 so every
	 * random slot gets a supported item; it is a playtest convenience, not the
	 * upstream rate.
	 */
	readonly poolMode?: LootPoolMode
	/** Defaults to `none`. `large` adds two random drops and one extra Food. */
	readonly feeling?: LevelFeeling
	/** Cells occupied by generated mobs; `findMob(pos) == null` is required. */
	readonly mobCells?: readonly number[]
	/** Generated traps; item-destroying traps are excluded as drop cells. */
	readonly traps?: readonly LootTrapInput[]
	/** Existing heap cells, in addition to `map.heaps`. */
	readonly existingItemCells?: readonly number[]
	/** `Challenges.NO_SCROLLS`; every second SOU is counted but not spawned. */
	readonly noScrollsChallenge?: boolean
	/** `MimicTooth.trinketLevel()`: scales mimic/golden-mimic chances (-1 absent). */
	readonly mimicToothLevel?: number
}

export type LootSlot = 'random' | 'prebuild'
export type LootHeapType = 'heap' | 'skeleton' | 'chest' | 'locked-chest' | 'remains'

export interface LootItemSpawn extends GeneratedItemSpawn {
	readonly slot: LootSlot
	readonly heapType: LootHeapType
	readonly upstreamClass: string
	/**
	 * Factory-created instance in upstream-generator mode. Its id/setID/rolls
	 * already came from the real item factory; the composition layer only
	 * attaches it to `cell` and does not recreate it.
	 */
	readonly item?: ItemState
}

/** A planned spawn before `randomDropCell()` assigns its cell. */
type LootSpawnTemplate = Omit<LootItemSpawn, 'cell'>

export type LootUnsupportedStage =
	| 'prebuild-check'
	| 'prebuild-placement'
	| 'random-item'
	| 'heap-container'

export interface LootUnsupportedEntry {
	readonly stage: LootUnsupportedStage
	readonly upstreamClass: string
	readonly category: string | null
	readonly reason: string
	/**
	 * Placement cell when upstream would have selected one. Unsupported items
	 * still consume/reserve their cell so later drops match upstream placement;
	 * the composition layer must not create an item for this entry.
	 */
	readonly cell: number | null
	readonly slotIndex: number | null
	readonly quotaCounted: boolean
}

export interface LootTerrainPatch {
	readonly cell: number
	readonly from: number
	readonly to: number
	readonly reason: string
}

export interface LootQuotaResult {
	readonly before: LootRunQuota
	readonly after: LootRunQuota
	readonly strengthPotionGranted: boolean
	/** The source quota was consumed; the scroll may still be withheld by NO_SCROLLS. */
	readonly upgradeScrollGranted: boolean
	readonly upgradeScrollSpawned: boolean
	readonly upgradeScrollWithheld: boolean
	readonly largeFeelingExtraFood: boolean
}

export interface LootPoolEntry {
	readonly typeId: ContentId
	readonly upstreamClass: string
	readonly category: 'FOOD' | 'POTION' | 'SCROLL' | 'GOLD'
	/** Upstream item-level weight before conditioning/scaling; 0 = quota only. */
	readonly sourceWeight: number
	/** Integer weight (sourceWeight × 5) used by both limited-pool draws. */
	readonly integerWeight: number
	/** sourceWeight / total category weight (70); 0 = quota only. */
	readonly sourceProbability: number
	/** sourceWeight / supported source total (26.4); 0 = quota only. */
	readonly supportedFillProbability: number
	readonly quotaOnly: boolean
}

export interface LootPoolReport {
	readonly sourceCategoryTotal: number
	readonly supportedSourceTotal: number
	readonly randomEntries: readonly LootPoolEntry[]
	readonly omittedCategories: readonly {
		readonly category: string
		readonly firstProb: number
		readonly secondProb: number
	}[]
	readonly omittedItemClasses: Readonly<Record<'FOOD' | 'POTION' | 'SCROLL', readonly string[]>>
	readonly notes: readonly string[]
}

export interface LootGenerationFidelity {
	readonly poolMode: LootPoolMode
	readonly sameSeedAsUpstream: 'no'
	readonly randomStream: 'not-claimed'
	readonly quotaAlgorithms: 'ported'
	readonly omitted: readonly string[]
	readonly dependencies: readonly string[]
	readonly pool: LootPoolReport
	/** Non-null in upstream-generator mode; null for the legacy reduced pool. */
	readonly generator: LootGeneratorReport | null
}

/** A `Mimic.spawnAt(cell, items)` placement: the mob carries its items. */
export interface LootMimicSpawn {
	readonly typeId: ContentId
	readonly cell: number
	readonly items: readonly ItemState[]
	/** `MimicTooth.stealthyMimics()`: disguised as a plain chest. */
	readonly stealthy: boolean
}

export interface FloorLootResult {
	readonly schema: typeof LOOT_GENERATION_SCHEMA
	readonly version: typeof LOOT_GENERATION_VERSION
	readonly itemSpawns: readonly LootItemSpawn[]
	readonly mobSpawns: readonly LootMimicSpawn[]
	readonly quota: LootQuotaResult
	readonly unsupported: readonly LootUnsupportedEntry[]
	readonly terrainPatches: readonly LootTerrainPatch[]
	readonly fidelity: LootGenerationFidelity
}

export type LootGenerationErrorCode = 'invalid-input' | 'unsupported-depth' | 'placement-failed'

export class LootGenerationError extends Error {
	readonly code: LootGenerationErrorCode

	constructor(code: LootGenerationErrorCode, message: string) {
		super(message)
		this.name = 'LootGenerationError'
		this.code = code
	}
}

/**
 * Upstream `Dungeon.bossLevel(depth)`: these floors are boss Level subclasses,
 * not `RegularLevel`, and override `createItems()`. They never run the
 * ordinary-floor `Level.create()` pre-build block either.
 */
const BOSS_FLOOR_CLASSES: Readonly<Record<number, string>> = Object.freeze({
	5: 'SewerBossLevel',
	10: 'PrisonBossLevel',
	15: 'CavesBossLevel',
	20: 'CityBossLevel',
	25: 'HallsBossLevel',
})

/** Main-branch ordinary floors: 1–4, 6–9, 11–14, 16–19, 21–24. */
export const ORDINARY_LOOT_DEPTHS: readonly Depth[] = Object.freeze([
	1, 2, 3, 4,
	6, 7, 8, 9,
	11, 12, 13, 14,
	16, 17, 18, 19,
	21, 22, 23, 24,
] as const)

/** `Dungeon.bossLevel(depth)` exactly. */
export function isBossFloor(depth: number): boolean {
	return Number.isInteger(depth) && BOSS_FLOOR_CLASSES[depth] !== undefined
}

/**
 * True only for depths whose main-branch level is a `RegularLevel` subclass
 * that runs `Level.create()`/`RegularLevel.createItems()` without a boss
 * override. Bootstrap uses this instead of a hard-coded `depth < 5`.
 */
export function isOrdinaryLootDepth(depth: number): depth is Depth {
	return Number.isInteger(depth) && depth >= 1 && depth <= 25 && !isBossFloor(depth)
}

/**
 * `HallsLevel.create()` adds this many Torches before `Level.create()`.
 * Ordinary Halls floors are 21–24; 25 is HallsBossLevel (rejected above).
 */
const HALLS_TORCH_COUNT = 2
const HALLS_FIRST_DEPTH = 21
const HALLS_LAST_DEPTH = 24

/** Stable item ids used by this planner. Gold is not yet in content.ts. */
export const LOOT_ITEM_IDS = Object.freeze({
	food: ITEM_IDS.food,
	potionOfHealing: ITEM_IDS.potionOfHealing,
	potionOfStrength: ITEM_IDS.potionOfStrength,
	scrollOfIdentify: ITEM_IDS.scrollOfIdentify,
	scrollOfUpgrade: ITEM_IDS.scrollOfUpgrade,
	gold: GOLD_ITEM_ID,
})

const SRC = 'core/src/main/java/com/shatteredpixel/shatteredpixeldungeon'

const SOURCES = Object.freeze({
	food: `${SRC}/items/food/Food.java`,
	potionOfHealing: `${SRC}/items/potions/PotionOfHealing.java`,
	potionOfStrength: `${SRC}/items/potions/PotionOfStrength.java`,
	scrollOfIdentify: `${SRC}/items/scrolls/ScrollOfIdentify.java`,
	scrollOfUpgrade: `${SRC}/items/scrolls/ScrollOfUpgrade.java`,
	gold: `${SRC}/items/Gold.java`,
})

/**
 * Upstream `Generator.Category` first/second deck weights, in enum order for
 * the categories that carry weight. `Generator.fullReset()` chooses one deck
 * per run (`usingFirstDeck`). The supported random items have the same
 * relative weight in both decks, so the conditional supported distribution is
 * deck-invariant.
 */
const CATEGORY_WEIGHTS = Object.freeze({
	TRINKET: { firstProb: 0, secondProb: 0 },
	WEAPON: { firstProb: 2, secondProb: 2 },
	ARMOR: { firstProb: 2, secondProb: 1 },
	MISSILE: { firstProb: 1, secondProb: 2 },
	WAND: { firstProb: 1, secondProb: 1 },
	RING: { firstProb: 1, secondProb: 0 },
	ARTIFACT: { firstProb: 0, secondProb: 1 },
	FOOD: { firstProb: 0, secondProb: 0 },
	POTION: { firstProb: 8, secondProb: 8 },
	SEED: { firstProb: 1, secondProb: 1 },
	SCROLL: { firstProb: 8, secondProb: 8 },
	STONE: { firstProb: 1, secondProb: 1 },
	GOLD: { firstProb: 10, secondProb: 10 },
})

/** `Generator.Category.POTION.defaultProbs` + second deck, summed item-wise. */
const POTION_ITEM_WEIGHTS = Object.freeze({
	potionOfStrength: 0,
	potionOfHealing: 6,
	potionOfMindVision: 4,
	potionOfFrost: 3,
	potionOfLiquidFlame: 3,
	potionOfToxicGas: 3,
	potionOfHaste: 2,
	potionOfInvisibility: 2,
	potionOfLevitation: 2,
	potionOfParalyticGas: 2,
	potionOfPurity: 2,
	potionOfExperience: 1,
})
const POTION_TOTAL_WEIGHT = 30

/** `Generator.Category.SCROLL.defaultProbs` + second deck, summed item-wise. */
const SCROLL_ITEM_WEIGHTS = Object.freeze({
	scrollOfUpgrade: 0,
	scrollOfIdentify: 6,
	scrollOfRemoveCurse: 4,
	scrollOfMirrorImage: 3,
	scrollOfRecharging: 3,
	scrollOfTeleportation: 3,
	scrollOfLullaby: 2,
	scrollOfMagicMapping: 2,
	scrollOfRage: 2,
	scrollOfRetribution: 2,
	scrollOfTerror: 2,
	scrollOfTransmutation: 1,
})
const SCROLL_TOTAL_WEIGHT = 30

const FOOD_ITEM_WEIGHTS = Object.freeze({ food: 4, pasty: 1, mysteryMeat: 0 })
const FOOD_TOTAL_WEIGHT = 5

/**
 * Item-level supported weights are derived, not invented:
 *   category weight (first + second) × item sub-deck weight / sub-deck total.
 * Gold:  20 × 1        = 20
 * Heal:  16 × 6 / 30   = 3.2
 * Ident: 16 × 6 / 30   = 3.2
 * Strength/Upgrade are quota-only (sub-deck weight 0 in levelgen).
 * Food's category weight is 0 in both decks (it only enters via Level.create).
 * We multiply by 5 to use exact integer deck weights: 100 : 16 : 16.
 */
const SUPPORTED_SOURCE_WEIGHTS = Object.freeze({
	gold: 20,
	potionOfHealing: (CATEGORY_WEIGHTS.POTION.firstProb + CATEGORY_WEIGHTS.POTION.secondProb)
		* POTION_ITEM_WEIGHTS.potionOfHealing / POTION_TOTAL_WEIGHT,
	scrollOfIdentify: (CATEGORY_WEIGHTS.SCROLL.firstProb + CATEGORY_WEIGHTS.SCROLL.secondProb)
		* SCROLL_ITEM_WEIGHTS.scrollOfIdentify / SCROLL_TOTAL_WEIGHT,
	potionOfStrength: 0,
	scrollOfUpgrade: 0,
	food: (CATEGORY_WEIGHTS.FOOD.firstProb + CATEGORY_WEIGHTS.FOOD.secondProb)
		* FOOD_ITEM_WEIGHTS.food / FOOD_TOTAL_WEIGHT,
})
const SUPPORTED_SOURCE_TOTAL = Object.values(SUPPORTED_SOURCE_WEIGHTS).reduce((sum, value) => sum + value, 0)
const CATEGORY_SOURCE_TOTAL = Object.values(CATEGORY_WEIGHTS).reduce(
	(sum, weights) => sum + weights.firstProb + weights.secondProb,
	0,
)
const UNSUPPORTED_SOURCE_TOTAL = CATEGORY_SOURCE_TOTAL - SUPPORTED_SOURCE_TOTAL
const POOL_INTEGER_SCALE = 5

function sourceProbabilityOf(key: keyof typeof SUPPORTED_SOURCE_WEIGHTS): number {
	return CATEGORY_SOURCE_TOTAL > 0 ? SUPPORTED_SOURCE_WEIGHTS[key] / CATEGORY_SOURCE_TOTAL : 0
}

function supportedFillProbabilityOf(key: keyof typeof SUPPORTED_SOURCE_WEIGHTS): number {
	return SUPPORTED_SOURCE_TOTAL > 0 ? SUPPORTED_SOURCE_WEIGHTS[key] / SUPPORTED_SOURCE_TOTAL : 0
}

/** All supported item classes, including quota-only entries with weight 0. */
export const LOOT_POOL_ITEMS: readonly LootPoolEntry[] = Object.freeze([
	Object.freeze({
		typeId: LOOT_ITEM_IDS.gold,
		upstreamClass: 'Gold',
		category: 'GOLD',
		sourceWeight: SUPPORTED_SOURCE_WEIGHTS.gold,
		integerWeight: SUPPORTED_SOURCE_WEIGHTS.gold * POOL_INTEGER_SCALE,
		sourceProbability: sourceProbabilityOf('gold'),
		supportedFillProbability: supportedFillProbabilityOf('gold'),
		quotaOnly: false,
	}),
	Object.freeze({
		typeId: LOOT_ITEM_IDS.potionOfHealing,
		upstreamClass: 'PotionOfHealing',
		category: 'POTION',
		sourceWeight: SUPPORTED_SOURCE_WEIGHTS.potionOfHealing,
		integerWeight: SUPPORTED_SOURCE_WEIGHTS.potionOfHealing * POOL_INTEGER_SCALE,
		sourceProbability: sourceProbabilityOf('potionOfHealing'),
		supportedFillProbability: supportedFillProbabilityOf('potionOfHealing'),
		quotaOnly: false,
	}),
	Object.freeze({
		typeId: LOOT_ITEM_IDS.scrollOfIdentify,
		upstreamClass: 'ScrollOfIdentify',
		category: 'SCROLL',
		sourceWeight: SUPPORTED_SOURCE_WEIGHTS.scrollOfIdentify,
		integerWeight: SUPPORTED_SOURCE_WEIGHTS.scrollOfIdentify * POOL_INTEGER_SCALE,
		sourceProbability: sourceProbabilityOf('scrollOfIdentify'),
		supportedFillProbability: supportedFillProbabilityOf('scrollOfIdentify'),
		quotaOnly: false,
	}),
	Object.freeze({
		typeId: LOOT_ITEM_IDS.potionOfStrength,
		upstreamClass: 'PotionOfStrength',
		category: 'POTION',
		sourceWeight: SUPPORTED_SOURCE_WEIGHTS.potionOfStrength,
		integerWeight: 0,
		sourceProbability: sourceProbabilityOf('potionOfStrength'),
		supportedFillProbability: supportedFillProbabilityOf('potionOfStrength'),
		quotaOnly: true,
	}),
	Object.freeze({
		typeId: LOOT_ITEM_IDS.scrollOfUpgrade,
		upstreamClass: 'ScrollOfUpgrade',
		category: 'SCROLL',
		sourceWeight: SUPPORTED_SOURCE_WEIGHTS.scrollOfUpgrade,
		integerWeight: 0,
		sourceProbability: sourceProbabilityOf('scrollOfUpgrade'),
		supportedFillProbability: supportedFillProbabilityOf('scrollOfUpgrade'),
		quotaOnly: true,
	}),
	Object.freeze({
		typeId: LOOT_ITEM_IDS.food,
		upstreamClass: 'Food',
		category: 'FOOD',
		sourceWeight: SUPPORTED_SOURCE_WEIGHTS.food,
		integerWeight: 0,
		sourceProbability: sourceProbabilityOf('food'),
		supportedFillProbability: supportedFillProbabilityOf('food'),
		quotaOnly: true,
	}),
])

/** Positive supported-pool deck; order defines the `chances` index mapping. */
export const LOOT_RANDOM_POOL: readonly LootPoolEntry[] = Object.freeze(
	LOOT_POOL_ITEMS.filter(entry => entry.integerWeight > 0),
)

/** `supported-fill`: renormalized supported weights, sum 132. */
export const LOOT_SUPPORTED_FILL_WEIGHTS: readonly number[] = Object.freeze(
	LOOT_RANDOM_POOL.map(entry => entry.integerWeight),
)

/**
 * `source-rates`: supported weights plus one explicit unsupported outcome,
 * scaled by 5. Sum = 350 (category total 70 × 5); unsupported = 218.
 */
export const LOOT_SOURCE_RANDOM_WEIGHTS: readonly number[] = Object.freeze([
	...LOOT_SUPPORTED_FILL_WEIGHTS,
	Math.round(UNSUPPORTED_SOURCE_TOTAL * POOL_INTEGER_SCALE),
])

const OMITTED_CATEGORIES = Object.freeze([
	Object.freeze({ category: 'WEAPON', firstProb: 2, secondProb: 2 }),
	Object.freeze({ category: 'ARMOR', firstProb: 2, secondProb: 1 }),
	Object.freeze({ category: 'MISSILE', firstProb: 1, secondProb: 2 }),
	Object.freeze({ category: 'WAND', firstProb: 1, secondProb: 1 }),
	Object.freeze({ category: 'RING', firstProb: 1, secondProb: 0 }),
	Object.freeze({ category: 'ARTIFACT', firstProb: 0, secondProb: 1 }),
	Object.freeze({ category: 'TRINKET', firstProb: 0, secondProb: 0 }),
	Object.freeze({ category: 'SEED', firstProb: 1, secondProb: 1 }),
	Object.freeze({ category: 'STONE', firstProb: 1, secondProb: 1 }),
])

const OMITTED_ITEM_CLASSES = Object.freeze({
	FOOD: Object.freeze(['Pasty', 'MysteryMeat']),
	POTION: Object.freeze([
		'PotionOfMindVision', 'PotionOfFrost', 'PotionOfLiquidFlame', 'PotionOfToxicGas',
		'PotionOfHaste', 'PotionOfInvisibility', 'PotionOfLevitation', 'PotionOfParalyticGas',
		'PotionOfPurity', 'PotionOfExperience',
		'ExoticPotion subclasses', 'Brew subclasses', 'Elixir subclasses', 'LiquidMetal',
	]),
	SCROLL: Object.freeze([
		'ScrollOfRemoveCurse', 'ScrollOfMirrorImage', 'ScrollOfRecharging',
		'ScrollOfTeleportation', 'ScrollOfLullaby', 'ScrollOfMagicMapping',
		'ScrollOfRage', 'ScrollOfRetribution', 'ScrollOfTerror', 'ScrollOfTransmutation',
		'ExoticScroll subclasses', 'Spell subclasses', 'ArcaneResin',
	]),
})

const POOL_NOTES = Object.freeze([
	'source-rates (default) keeps the unconditional supported probabilities: sourceWeight / 70. Unsupported random slots are recorded, not re-rolled or spawned.',
	'supported-fill renormalizes to the supported total 26.4 so every random slot gets an item; use it only as an explicit playtest-density choice.',
	'Gold uses 20 item-level source weight; healing potion and identify scroll each use 3.2. Scaled integer weights are 100:16:16, with 218 unsupported in source-rates mode.',
	'PotionOfStrength and ScrollOfUpgrade have levelgen sub-deck weight 0; they enter only through Dungeon.posNeeded()/souNeeded().',
	'Food has Generator.Category.FOOD weight 0 in both decks; one Food is added by Level.create(), plus one more for Feeling.LARGE.',
	'Unsupported categories and item classes are listed here and in fidelity.omitted; they are not silently re-rolled into supported items.',
])

export const LOOT_POOL_REPORT: LootPoolReport = Object.freeze({
	sourceCategoryTotal: CATEGORY_SOURCE_TOTAL,
	supportedSourceTotal: SUPPORTED_SOURCE_TOTAL,
	randomEntries: LOOT_POOL_ITEMS,
	omittedCategories: OMITTED_CATEGORIES,
	omittedItemClasses: OMITTED_ITEM_CLASSES,
	notes: POOL_NOTES,
})

/* -------------------------------------------------------------------------- */
/* Ported Generator/factory coverage (upstream-generator mode)                */
/* -------------------------------------------------------------------------- */

interface FactoryGapRow {
	readonly upstreamClass: string
	readonly category: GeneratorCategory | null
	readonly family: string | null
	readonly kind: string
	readonly reason: string
}

function equipmentFamilyFor(category: GeneratorCategory | null): string | null {
	if (category === 'ARMOR') return 'armor'
	if (category !== null && category.startsWith('WEP_')) return 'melee'
	if (category !== null && category.startsWith('MIS_')) return 'missile'
	return null
}

const FACTORY_SUPPORTED_CLASS_SET: ReadonlySet<string> = new Set(
	[...ITEM_FACTORY_SUPPORTED_CLASSES, ...EQUIPMENT_FACTORY_SUPPORTED_CLASSES]
		.map(entry => entry.upstreamClass),
)

/**
 * Both registries list the same equipment classes in their gaps (the POTION/
 * SCROLL/FOOD/GOLD/RING/WAND registry calls them "not-in-batch", the equipment
 * registry knows their category), so gap rows are deduplicated by class and
 * rows for classes another registry *does* support are dropped.
 */
function dedupeGapRows(rows: readonly FactoryGapRow[]): readonly FactoryGapRow[] {
	const seen = new Set<string>()
	const unique: FactoryGapRow[] = []
	for (const row of rows) {
		if (seen.has(row.upstreamClass) || FACTORY_SUPPORTED_CLASS_SET.has(row.upstreamClass)) continue
		seen.add(row.upstreamClass)
		unique.push(Object.freeze(row))
	}
	return Object.freeze(unique)
}

const FACTORY_GAP_ROWS: readonly FactoryGapRow[] = dedupeGapRows([
	...ITEM_FACTORY_GAPS.map(gap => ({
		upstreamClass: gap.upstreamClass,
		category: gap.category,
		family: gap.family,
		kind: gap.kind,
		reason: gap.reason,
	})),
	...EQUIPMENT_FACTORY_GAPS.map(gap => ({
		upstreamClass: gap.upstreamClass,
		category: gap.category as GeneratorCategory,
		family: equipmentFamilyFor(gap.category as GeneratorCategory),
		kind: gap.kind,
		reason: gap.note,
	})),
])

/** Every Generator/order-only class the two factory registries can create. */
export const LOOT_GENERATOR_FACTORY_CLASSES: readonly string[] = Object.freeze([
	...ITEM_FACTORY_SUPPORTED_CLASSES.map(entry => entry.upstreamClass),
	...EQUIPMENT_FACTORY_SUPPORTED_CLASSES.map(entry => entry.upstreamClass),
])

/**
 * Highest weight this class has in any of its category's decks. 0 means the
 * deck can never select it (Dart, Pickaxe, Rotberry.Seed, ...).
 */
function deckWeightOf(upstreamClass: string, category: GeneratorCategory): number {
	const definition = GENERATOR_CATEGORIES[category]
	const index = definition.classes.findIndex(entry => entry.upstreamClass === upstreamClass)
	if (index < 0) return 0
	let weight = 0
	for (const deck of [definition.defaultProbs, definition.defaultProbs2, definition.fixedProbs]) {
		if (deck !== null && deck !== undefined) weight = Math.max(weight, deck[index] ?? 0)
	}
	return weight
}

/** `WEAPON`/`MISSILE` delegate to the floor-set tier decks. */
function categoryReachWeight(category: GeneratorCategory): number {
	if (category.startsWith('WEP_')) return GENERATOR_CATEGORIES.WEAPON.defaultCatProb
	if (category.startsWith('MIS_')) return GENERATOR_CATEGORIES.MISSILE.defaultCatProb
	return GENERATOR_CATEGORIES[category].defaultCatProb
}

function isReachableFactoryGap(gap: FactoryGapRow): boolean {
	// category null = exotic conversion target or ordering-only class; ordinary
	// loot never draws them (ExoticCrystals is absent in the current runtime).
	if (gap.category === null) return false
	if (categoryReachWeight(gap.category) <= 0) return false
	return deckWeightOf(gap.upstreamClass, gap.category) > 0
}

const REACHABLE_FACTORY_GAP_ROWS: readonly FactoryGapRow[] = Object.freeze(
	FACTORY_GAP_ROWS.filter(isReachableFactoryGap),
)

function categoryCoverage(category: GeneratorCategory): { supported: number; gaps: number } {
	const positive = GENERATOR_CATEGORIES[category].classes
		.filter(entry => deckWeightOf(entry.upstreamClass, category) > 0)
	let supported = 0
	let gaps = 0
	for (const entry of positive) {
		if (FACTORY_SUPPORTED_CLASS_SET.has(entry.upstreamClass)) supported++
		else gaps++
	}
	return { supported, gaps }
}

const UNSUPPORTED_GENERATOR_CATEGORIES: readonly string[] = Object.freeze(
	[...new Set(REACHABLE_FACTORY_GAP_ROWS.map(gap => gap.category!))]
		.filter(category => {
			const coverage = categoryCoverage(category)
			return coverage.supported === 0 && coverage.gaps > 0
		})
		.sort(),
)

const PARTIAL_GENERATOR_CATEGORIES: readonly string[] = Object.freeze(
	[...new Set(REACHABLE_FACTORY_GAP_ROWS.map(gap => gap.category!))]
		.filter(category => {
			const coverage = categoryCoverage(category)
			return coverage.supported > 0 && coverage.gaps > 0
		})
		.sort(),
)

const GENERATOR_UNSUPPORTED_CATEGORY_WEIGHT = UNSUPPORTED_GENERATOR_CATEGORIES.reduce(
	(sum, category) => sum + GENERATOR_CATEGORIES[category as GeneratorCategory].defaultCatProb,
	0,
)

const GENERATOR_POOL_REPORT: LootPoolReport = Object.freeze({
	sourceCategoryTotal: CATEGORY_SOURCE_TOTAL,
	// Categories that can reach at least one factory-backed class.
	supportedSourceTotal: CATEGORY_SOURCE_TOTAL - GENERATOR_UNSUPPORTED_CATEGORY_WEIGHT,
	// Actually a deck walk, not a fixed weighted list: see fidelity.generator.
	randomEntries: Object.freeze([]),
	omittedCategories: Object.freeze([
		Object.freeze({ category: 'ARTIFACT', firstProb: 0, secondProb: 1 }),
		Object.freeze({ category: 'SEED', firstProb: 1, secondProb: 1 }),
		Object.freeze({ category: 'STONE', firstProb: 1, secondProb: 1 }),
		Object.freeze({ category: 'TRINKET', firstProb: 0, secondProb: 0 }),
	]),
	omittedItemClasses: Object.freeze({
		FOOD: Object.freeze([]),
		POTION: Object.freeze(ITEM_FACTORY_GAPS
			.filter(gap => gap.family === 'potion' && gap.kind === 'missing-content-id')
			.map(gap => gap.upstreamClass)),
		SCROLL: Object.freeze(ITEM_FACTORY_GAPS
			.filter(gap => gap.family === 'scroll' && gap.kind === 'missing-content-id')
			.map(gap => gap.upstreamClass)),
	}),
	notes: Object.freeze([
		'upstream-generator mode draws Generator.random()/Generator.random(Category) over the real category decks; randomEntries is empty because no fixed item-weight list is used.',
		`Supported factory classes: ${LOOT_GENERATOR_FACTORY_CLASSES.length}. Unsupported categories: ${UNSUPPORTED_GENERATOR_CATEGORIES.join(', ') || 'none'}. Partial categories: ${PARTIAL_GENERATOR_CATEGORIES.join(', ') || 'none'}.`,
		'TRINKET has category weight 0 in both overall decks, so ordinary loot never draws it; it still has no factory.',
	]),
})

const GENERATOR_NOTES = Object.freeze([
	'Generator.random() draws the overall category deck, then the category deck, then the item factory replays the exact class random() contract.',
	'fullReset()/restoreState() run on the per-floor loot stream before any draw; upstream runs fullReset at Dungeon.init, so the surrounding stream is not bit-identical.',
	'WEAPON and MISSILE delegate to floorSetTierProbs tier decks; every MIS_T5 class, including ForceCube, is a registered factory class. Crossbow (WEP_T4) and Dart (MIS_T1, weight 0) are registered factory classes too.',
	'ARTIFACT/SEED/STONE draws are reported as unsupported; their item .random() draws are not replayed, so later cells in that floor can differ.',
	'ExoticPotion.regToExo/ExoticScroll.regToExo Float() is drawn whenever a mapping exists; ExoticCrystals is absent, so conversion chance is 0%.',
])

const OMITTED_FIDELITY_GENERATOR = Object.freeze([
	'Generator-owned stream placement: fullReset()/restoreState() run on the per-floor loot stream (upstream runs fullReset at Dungeon.init)',
	'unported Generator classes with no factory: ARTIFACT, SEED, STONE and TRINKET categories; their slots are recorded and never re-rolled into another item',
	'exotic Potion/Scroll targets whose content ids are missing (the conversion Float is drawn at 0%, but the target cannot be created)',
	'MimicTooth and Mimic/GoldenMimic/EbonyMimic containers; a rolled mimic is recorded as unsupported and consumes the item',
	'cursed skeleton Heap.setHauntedIfCursed: the skeleton heap is kept and the Wraith behavior is recorded as unsupported',
	'challenge/trinket state except an explicit NO_SCROLLS flag; MossyClump/TrapMechanism feeling overrides and DARKNESS torches are not modelled',
	'Bones, DriedRose petals, Cached Rations, guide/lore pages and Cracked Spyglass extra loot, including their own pushGenerator(Long)/popGenerator sections',
	'HallsLevel.create() pre-build Torches (two per floor 21–24); they are recorded as unsupported prebuild placements and still consume their randomDropCell and high-grass patch',
	'region-specific level/room hooks that schedule items: Wandmaker, Blacksmith, Imp and Halls DemonSpawnerRoom are outside this planner; room-scheduled items are supplied by the caller as existingItemCells',
	'boss floors 5/10/15/20/25 use boss Level subclasses with overridden createItems(); generateFloorLoot rejects them',
	'exact losBlocking, plant and heap runtime state; bridge-room spaceRect is inferred from painted terrain',
	'floorSetTierProbs is read by the injected ItemGenerator from its depth, but full category-deck draw parity with a live upstream run is not claimed',
	'unsupported factory slots still consume the category deck draw but not the unknown item .random() draws, so later cells in that floor can differ',
])

const DEPENDENCIES_GENERATOR = Object.freeze([
	'content-ids.ts/content-items.ts: every ARTIFACT/SEED/STONE/TRINKET class needs a registered id and item definition before factories can be added',
	'item factories for ARTIFACT/SEED/STONE/TRINKET and the missing exotic potion/scroll targets',
	'Torch content (fuel/lighting) for Halls 21–24 pre-build Torches',
	'MimicTooth / Mimic, GoldenMimic and EbonyMimic spawn behavior',
	'challenges and trinkets (MossyClump, TrapMechanism, MimicTooth, ExoticCrystals, ParchmentScrap) and their levelgen overrides',
	'Bones, DriedRose, guide/lore Document state and Cached Rations talent integration',
	'region quest/special-room generation and its room-scheduled item handoff',
	'upstream Dungeon.init-time Generator.fullReset ordering relative to level generation',
])

/** Full factory-coverage report for `LootGenerationFidelity.generator`. */
export function lootGeneratorReport(
	generator: LootItemGenerator,
	itemDrawsExact: boolean,
): LootGeneratorReport {
	const state = generator.exportState()
	return Object.freeze({
		mode: 'item-generator',
		factoryClasses: LOOT_GENERATOR_FACTORY_CLASSES.length,
		gapClasses: FACTORY_GAP_ROWS.length,
		reachableGapClasses: Object.freeze(REACHABLE_FACTORY_GAP_ROWS.map(gap => gap.upstreamClass)),
		unsupportedCategories: UNSUPPORTED_GENERATOR_CATEGORIES,
		partialCategories: PARTIAL_GENERATOR_CATEGORIES,
		firstDeck: state.firstDeck,
		categoryProbs: Object.freeze([...state.generalProbs]),
		itemDrawsExact,
		notes: GENERATOR_NOTES,
	})
}


const OMITTED_FIDELITY = Object.freeze([
	'full Generator category/sub-deck state (Dungeon.init Generator.fullReset: usingFirstDeck, per-category seeds, dropped counters and deck depletion)',
	'unsupported Generator categories: WEAPON, ARMOR, MISSILE, WAND, RING, ARTIFACT, TRINKET, SEED, STONE',
	'unsupported FOOD entries Pasty and MysteryMeat; the pre-build Food pick is supported-pool Food only',
	'unsupported POTION and SCROLL item classes (including exotic conversions); source-rates records their slots, supported-fill renormalizes them away',
	'MimicTooth and Mimic/GoldenMimic/EbonyMimic containers; a rolled case-5 mimic is recorded as unsupported and consumes the item',
	'cursed/haunted skeleton behavior (generated supported items are uncursed in this planner)',
	'challenge/trinket state except an explicit NO_SCROLLS flag; MossyClump/TrapMechanism feeling overrides and DARKNESS torches are not modelled',
	'Bones, DriedRose petals, Cached Rations, guide/lore pages and Cracked Spyglass extra loot',
	'HallsLevel.create() pre-build Torches (two per floor 21–24); they are recorded as unsupported prebuild placements and still consume their randomDropCell and high-grass patch',
	'region-specific level/room hooks that schedule items: Wandmaker (PrisonLevel.initRooms), Blacksmith (CavesLevel.initRooms), Imp (CityLevel.initRooms) and Halls DemonSpawnerRoom are outside this planner; room-scheduled items are supplied by the caller as existingItemCells',
	'boss floors 5/10/15/20/25 use boss Level subclasses with overridden createItems(); generateFloorLoot rejects them',
	'floorSetTierProbs weapon/missile tier weighting; the supported POTION/SCROLL/GOLD/FOOD weights are tier-invariant',
	'exact losBlocking, plant and heap runtime state; bridge-room spaceRect is inferred from painted terrain, not read from a runtime Rect',
	'the upstream layer RNG prefix before the caller-supplied generator; full random-stream equality is not claimed',
	'source-rates unsupported slots consume only the pool draw (unknown item .random() calls are not replayed); supported-fill is not an upstream distribution',
])

const DEPENDENCIES = Object.freeze([
	'content.ts has no item:gold definition; the experimental Generator path uses supplemental-content item:gold via playtestContent.createItem, while the legacy planner still needs that base-content integration',
	'content.ts must register Torch (fuel/lighting) before Halls 21–24 prebuild Torches can spawn; until then they stay unsupported entries with consumed cells',
	'full Generator port: Category decks, fullReset(category seeds/dropped), randomUsingDefaults, subOrderings and item .random() draw counts',
	'item factories for every omitted potion/scroll/food class and their identification/curse initialization',
	'MimicTooth / Mimic, GoldenMimic and EbonyMimic spawn behavior for createItems heap rolls',
	'Dungeon challenges and trinkets (MossyClump, TrapMechanism, RatSkull, MimicTooth, CrackedSpyglass) for non-default runs, including DARKNESS torches',
	'Bones, DriedRose, guide/lore Document state and Cached Rations talent integration',
	'region quest/special-room generation (Wandmaker, Blacksmith, Imp, Halls DemonSpawnerRoom) and their room-scheduled item handoff',
	'MapState support for losBlocking/plants and exact room canPlaceItem state (StandardBridgeRoom.spaceRect)',
	'engine/bootstrap support for heap types skeleton/chest/locked-chest and mimic occupancy if those cases are enabled',
])

/** Throw on an invalid run quota; exported for codec/integration tests. */
export function validateLootQuota(quota: LootRunQuota): void {
	assertQuotaInteger(quota.strengthPotions, 'runQuota.strengthPotions')
	assertQuotaInteger(quota.upgradeScrolls, 'runQuota.upgradeScrolls')
	assertQuotaInteger(quota.arcaneStyli, 'runQuota.arcaneStyli')
	for (const key of ['enchantStone', 'intStone', 'trinketCatalyst'] as const) {
		if (typeof quota[key] !== 'boolean') {
			throw new LootGenerationError('invalid-input', `runQuota.${key} must be a boolean`)
		}
	}
}

function assertQuotaInteger(value: unknown, label: string): asserts value is number {
	if (!Number.isSafeInteger(value) || (value as number) < 0) {
		throw new LootGenerationError('invalid-input', `${label} must be a non-negative integer`)
	}
}

function cloneQuota(quota: LootRunQuota): LootRunQuota {
	return Object.freeze({
		strengthPotions: quota.strengthPotions,
		upgradeScrolls: quota.upgradeScrolls,
		arcaneStyli: quota.arcaneStyli,
		enchantStone: quota.enchantStone,
		intStone: quota.intStone,
		trinketCatalyst: quota.trinketCatalyst,
	})
}

function assertDepthForQuota(depth: number): void {
	if (!Number.isSafeInteger(depth) || depth < 0) {
		throw new LootGenerationError('invalid-input', 'depth must be a non-negative integer')
	}
}

/**
 * `Dungeon.posNeeded()` exactly. `count` is `LimitedDrops.STRENGTH_POTIONS.count`.
 * The `Int(2)` draw happens only for odd (depth % 5) values.
 */
export function strengthPotionNeeded(depth: number, count: number, rng: LootRandom): boolean {
	assertDepthForQuota(depth)
	assertQuotaInteger(count, 'strength potion count')
	const posLeftThisSet = 2 - (count - Math.trunc(depth / 5) * 2)
	if (posLeftThisSet <= 0) return false
	const floorThisSet = depth % 5
	let targetPOSLeft = 2 - Math.trunc(floorThisSet / 2)
	if (floorThisSet % 2 === 1 && rng.Int(2) === 0) targetPOSLeft--
	return targetPOSLeft < posLeftThisSet
}

/**
 * `Dungeon.souNeeded()` exactly. `count` is `LimitedDrops.UPGRADE_SCROLLS.count`.
 * `Int(5 - depth % 5)` is drawn whenever quota remains.
 */
export function upgradeScrollNeeded(depth: number, count: number, rng: LootRandom): boolean {
	assertDepthForQuota(depth)
	assertQuotaInteger(count, 'upgrade scroll count')
	const souLeftThisSet = 3 - (count - Math.trunc(depth / 5) * 3)
	if (souLeftThisSet <= 0) return false
	const floorThisSet = depth % 5
	return rng.Int(5 - floorThisSet) < souLeftThisSet
}

/** `Dungeon.asNeeded()` exactly. `count` is `LimitedDrops.ARCANE_STYLI.count`. */
export function arcaneStylusNeeded(depth: number, count: number, rng: LootRandom): boolean {
	assertDepthForQuota(depth)
	assertQuotaInteger(count, 'arcane stylus count')
	const asLeftThisSet = 1 - (count - Math.trunc(depth / 5))
	if (asLeftThisSet <= 0) return false
	const floorThisSet = depth % 5
	return rng.Int(5 - floorThisSet) < asLeftThisSet
}

/** `Dungeon.enchStoneNeeded()` exactly. The Int draw happens only in region > 1. */
export function enchantmentStoneNeeded(depth: number, dropped: boolean, rng: LootRandom): boolean {
	assertDepthForQuota(depth)
	if (dropped) return false
	const region = 1 + Math.trunc(depth / 5)
	if (region > 1) {
		let floorsVisited = depth - 5
		if (floorsVisited > 4) floorsVisited--
		return rng.Int(9 - floorsVisited) === 0
	}
	return false
}

/** `Dungeon.intStoneNeeded()` exactly. */
export function intuitionStoneNeeded(depth: number, dropped: boolean, rng: LootRandom): boolean {
	assertDepthForQuota(depth)
	return depth < 5 && !dropped && rng.Int(4 - depth) === 0
}

/** `Dungeon.trinketCataNeeded()` exactly. */
export function trinketCatalystNeeded(depth: number, dropped: boolean, rng: LootRandom): boolean {
	assertDepthForQuota(depth)
	return depth < 5 && !dropped && rng.Int(4 - depth) === 0
}

const FEELINGS: ReadonlySet<string> = new Set([
	'none', 'chasm', 'water', 'grass', 'dark', 'large', 'traps', 'secrets',
])

const DESTROYING_TRAP_IDS: ReadonlySet<string> = new Set([
	'trap:burning',
	'trap:blazing',
	'trap:chilling',
	'trap:frost',
	'trap:explosive',
	'trap:disintegration',
	'trap:pitfall',
])

type SupportedKey = 'food' | 'potionOfHealing' | 'potionOfStrength' | 'scrollOfIdentify' | 'scrollOfUpgrade'

function requiredPoolEntry(typeId: ContentId): LootPoolEntry {
	const entry = LOOT_POOL_ITEMS.find(candidate => candidate.typeId === typeId)
	if (!entry) throw new Error(`supported loot pool is missing ${typeId}`)
	return entry
}

const SUPPORTED_BY_KEY: Readonly<Record<SupportedKey, LootPoolEntry>> = Object.freeze({
	food: requiredPoolEntry(LOOT_ITEM_IDS.food),
	potionOfHealing: requiredPoolEntry(LOOT_ITEM_IDS.potionOfHealing),
	potionOfStrength: requiredPoolEntry(LOOT_ITEM_IDS.potionOfStrength),
	scrollOfIdentify: requiredPoolEntry(LOOT_ITEM_IDS.scrollOfIdentify),
	scrollOfUpgrade: requiredPoolEntry(LOOT_ITEM_IDS.scrollOfUpgrade),
})

interface PendingSpawn {
	readonly kind: 'spawn'
	readonly spawn: LootSpawnTemplate
	readonly slotIndex: number
}

interface PendingUnsupported {
	readonly kind: 'unsupported'
	readonly upstreamClass: string
	readonly category: string | null
	readonly reason: string
	readonly quotaCounted: boolean
	readonly catalystKey: boolean
	readonly slotIndex: number
}

type PendingPrebuild = PendingSpawn | PendingUnsupported

interface PlacementState {
	rooms: LootRoom[]
	readonly occupied: Set<number>
	readonly mobs: Set<number>
	readonly destroyingTrapCells: Set<number>
	readonly exitCell: number
}

function assertMapShape(map: MapState, depth: number): void {
	if (!map || typeof map !== 'object') {
		throw new LootGenerationError('invalid-input', 'map is required')
	}
	if (!Number.isSafeInteger(map.width) || map.width <= 0 || !Number.isSafeInteger(map.height) || map.height <= 0) {
		throw new LootGenerationError('invalid-input', 'map width/height must be positive integers')
	}
	if (map.depth !== depth) {
		throw new LootGenerationError('invalid-input', `map.depth ${map.depth} does not match input depth ${depth}`)
	}
	if (map.branch !== 0) {
		throw new LootGenerationError('invalid-input', 'only main-branch floors (branch 0) use ordinary-floor loot')
	}
	const length = map.width * map.height
	for (const key of ['terrain', 'passable', 'solid'] as const) {
		if (!Array.isArray(map[key]) || map[key].length !== length) {
			throw new LootGenerationError('invalid-input', `map.${key} length must equal width*height`)
		}
	}
}

function assertRooms(rooms: readonly LootRoom[], map: MapState): void {
	if (!Array.isArray(rooms) || rooms.length === 0) {
		throw new LootGenerationError('invalid-input', 'rooms must be a non-empty array')
	}
	let standards = 0
	for (const room of rooms) {
		if (!room || typeof room.type !== 'string') {
			throw new LootGenerationError('invalid-input', 'every room needs a stable type string')
		}
		for (const key of ['left', 'top', 'right', 'bottom'] as const) {
			if (!Number.isSafeInteger(room[key])) {
				throw new LootGenerationError('invalid-input', `room ${room.type}.${key} must be an integer`)
			}
		}
		if (room.left < 0 || room.top < 0 || room.right >= map.width || room.bottom >= map.height ||
			room.left > room.right || room.top > room.bottom) {
			throw new LootGenerationError('invalid-input', `room ${room.type} rectangle is outside the map`)
		}
		if (typeof room.entrance !== 'boolean' || typeof room.exit !== 'boolean') {
			throw new LootGenerationError('invalid-input', `room ${room.type} entrance/exit flags must be boolean`)
		}
		if (room.sizeCat !== null && typeof room.sizeCat !== 'string') {
			throw new LootGenerationError('invalid-input', `room ${room.type}.sizeCat must be a string or null`)
		}
		if (room.sizeCat !== null) standards++
	}
	if (standards === 0) {
		throw new LootGenerationError('invalid-input', 'rooms must include at least one StandardRoom (sizeCat !== null)')
	}
}

function assertCells(cells: readonly number[], map: MapState, label: string): void {
	for (const cell of cells) {
		if (!Number.isSafeInteger(cell) || cell < 0 || cell >= map.width * map.height) {
			throw new LootGenerationError('invalid-input', `${label} contains an out-of-bounds cell`)
		}
	}
}

function exitCellOf(map: MapState): number {
	for (const transition of map.transitions) {
		if (transition.kind === 'exit') return transition.cells[0] ?? -1
	}
	return -1
}

function roomCanPlaceItem(room: LootRoom, cell: number, map: MapState): boolean {
	const x = cell % map.width
	const y = Math.floor(cell / map.width)
	// Room.inside() is strict; randomDropCell's random point is normally inside
	// already, but degenerate rooms must still be rejected like upstream.
	if (!(x > room.left && x < room.right && y > room.top && y < room.bottom)) return false
	const terrain = map.terrain[cell] ?? Terrain.WALL
	// Overrides are inferred from the stable room type and painted terrain;
	// no hidden StandardBridgeRoom.spaceRect state is read.
	switch (room.type) {
		case 'AquariumRoom':
			return terrain !== Terrain.WATER
		case 'CavesFissureRoom':
			return terrain !== Terrain.EMPTY_SP
		case 'PlantsRoom':
			// Plant state is outside this slice; upstream checks plants.get(cell) == null.
			return true
		case 'WaterBridgeRoom':
		case 'WaterBridgeEntranceRoom':
		case 'WaterBridgeExitRoom':
			// StandardBridgeRoom.spaceRect is the painted WATER band; the
			// bridge tile inside it is EMPTY_SP. Both are excluded by upstream.
			return terrain !== Terrain.WATER && terrain !== Terrain.EMPTY_SP
		case 'RegionDecoBridgeRoom':
			return terrain !== Terrain.REGION_DECO_ALT && terrain !== Terrain.EMPTY_SP
		case 'ChasmBridgeRoom':
			return terrain !== Terrain.CHASM && terrain !== Terrain.EMPTY_SP
		default:
			return true
	}
}

/**
 * `RegularLevel.randomDropCell(StandardRoom.class)` exactly for the data
 * available in MapState + GeneratedRoomSummary. Upstream shuffles the room
 * list on every one of the 100 attempts and tries one random point per attempt.
 */
function randomDropCell(state: PlacementState, map: MapState, rng: LootRandom): number {
	for (let tries = 100; tries > 0; tries--) {
		rng.shuffle(state.rooms)
		const room = state.rooms.find(candidate => candidate.sizeCat !== null)
		if (!room) return -1
		if (room.entrance) continue
		const x = rng.IntRange(room.left + 1, room.right - 1)
		const y = rng.IntRange(room.top + 1, room.bottom - 1)
		const cell = x + y * map.width
		if (cell < 0 || cell >= map.width * map.height) continue
		if (state.occupied.has(cell) || state.mobs.has(cell) || state.destroyingTrapCells.has(cell)) continue
		if (map.passable[cell] !== true || map.solid[cell] === true) continue
		if (cell === state.exitCell) continue
		if (!roomCanPlaceItem(room, cell, map)) continue
		return cell
	}
	return -1
}

function requireDropCell(state: PlacementState, map: MapState, rng: LootRandom, context: string): number {
	const cell = randomDropCell(state, map, rng)
	if (cell < 0) {
		throw new LootGenerationError('placement-failed', `randomDropCell returned -1 while placing ${context}`)
	}
	return cell
}

function patchHighGrass(
	map: MapState,
	cell: number,
	patches: LootTerrainPatch[],
	patched: Set<number>,
): void {
	const terrain = map.terrain[cell]
	if (terrain !== Terrain.HIGH_GRASS && terrain !== Terrain.FURROWED_GRASS) return
	if (patched.has(cell)) return
	patched.add(cell)
	patches.push({
		cell,
		from: terrain,
		to: Terrain.GRASS,
		reason: 'RegularLevel.createItems clears HIGH_GRASS/FURROWED_GRASS under a heap',
	})
}

function spawnFor(
	entry: LootPoolEntry,
	cell: number,
	quantity: number,
	slot: LootSlot,
	heapType: LootHeapType,
): LootItemSpawn {
	return {
		typeId: entry.typeId,
		cell,
		quantity,
		source: sourceFor(entry),
		slot,
		heapType,
		upstreamClass: entry.upstreamClass,
	}
}

function sourceFor(entry: LootPoolEntry): string {
	switch (entry.upstreamClass) {
		case 'Food': return SOURCES.food
		case 'PotionOfHealing': return SOURCES.potionOfHealing
		case 'PotionOfStrength': return SOURCES.potionOfStrength
		case 'ScrollOfIdentify': return SOURCES.scrollOfIdentify
		case 'ScrollOfUpgrade': return SOURCES.scrollOfUpgrade
		case 'Gold': return SOURCES.gold
		default: return `${SRC}/items/Generator.java`
	}
}

function drawRandomItem(rng: LootRandom, mode: Exclude<LootPoolMode, 'upstream-generator'>): LootPoolEntry | null {
	if (mode === 'source-rates') {
		const index = rng.chances(LOOT_SOURCE_RANDOM_WEIGHTS)
		// Index 3 is the explicit unsupported outcome, not a supported item.
		return LOOT_RANDOM_POOL[index] ?? null
	}
	const index = rng.chances(LOOT_SUPPORTED_FILL_WEIGHTS)
	const entry = LOOT_RANDOM_POOL[index]
	if (!entry) {
		throw new LootGenerationError('invalid-input', `supported-fill pool returned invalid index ${index}`)
	}
	return entry
}

interface HeapChoice {
	readonly heapType: LootHeapType
	readonly mimic: boolean
}

/**
 * `RegularLevel.createItems()` heap roll. The case 1–4 `Float()` is always
 * consumed: with MimicTooth absent the chance is zero, but the draw still
 * advances the level's RNG. Case 5 is a Mimic for depth > 1 and consumes the
 * item. MimicTooth scales case 1–4 via `(multiplier - 1) / 4`.
 */
function chooseHeap(depth: number, rng: LootRandom, mimicToothLevel: number): HeapChoice {
	const roll = rng.Int(20)
	if (roll === 0) return { heapType: 'skeleton', mimic: false }
	if (roll >= 1 && roll <= 4) {
		// MimicTooth regular-chest chance: (mimicChanceMultiplier - 1) / 4.
		const mimicChance = mimicToothRegularChestMimicChance(mimicToothLevel)
		if (rng.Float() < mimicChance) return { heapType: 'heap', mimic: true }
		return { heapType: 'chest', mimic: false }
	}
	if (roll === 5) {
		// findMob(cell) is false by construction for a fresh drop cell.
		if (depth > 1) return { heapType: 'heap', mimic: true }
		return { heapType: 'chest', mimic: false }
	}
	return { heapType: 'heap', mimic: false }
}

function normalizeFeeling(input: FloorLootInput): LevelFeeling {
	const feeling = input.feeling ?? 'none'
	if (!FEELINGS.has(feeling)) {
		throw new LootGenerationError('invalid-input', `unknown level feeling: ${String(feeling)}`)
	}
	return feeling
}

function buildSpawnForPrebuild(pending: PendingSpawn): LootSpawnTemplate {
	return pending.spawn
}

/** `GoldenKey` source; `new GoldenKey(Dungeon.depth)` is scheduled by createItems(). */
const GOLDEN_KEY_SOURCE = `${SRC}/items/keys/GoldenKey.java`
/** `TrinketCatalyst` source; placed by Level.create + RegularLevel.createItems. */
const TRINKET_CATALYST_SOURCE = `${SRC}/items/trinkets/TrinketCatalyst.java`

/**
 * `RegularLevel.createItems` extra-loot block (`CrackedSpyglass`).
 *
 * Upstream pushes a Long-seeded generator, computes
 * `(int)(Random.Float() + CrackedSpyglass.extraLootChance())` and drops that
 * many `Generator.randomUsingDefaults()` items on `randomDropCell()` heaps.
 * The caller supplies the current cell occupancy so this runs after the main
 * createItems loop without overlapping its spawns.
 */
export interface CrackedSpyglassLootInput {
	readonly map: MapState
	readonly rooms: readonly LootRoom[]
	readonly rng: LootRandom & { Long(): bigint; pushGenerator(seed: bigint): void; popGenerator(): boolean }
	readonly generator: { randomUsingDefaults(): LootGeneratorItemResult }
	readonly level: number
	readonly mobCells?: readonly number[]
	readonly existingItemCells?: readonly number[]
	readonly traps?: readonly LootTrapInput[]
}

export interface CrackedSpyglassLootResult {
	readonly itemSpawns: readonly LootItemSpawn[]
	readonly terrainPatches: readonly LootTerrainPatch[]
	readonly unsupported: readonly LootUnsupportedEntry[]
}

/** `CrackedSpyglass.extraLootChance(level)`: absent = 0, otherwise 0.375*(level+1). */
export function crackedSpyglassExtraLootChance(level: number): number {
	return level <= -1 ? 0 : Math.fround(Math.fround(0.375) * (level + 1))
}

export function generateCrackedSpyglassLoot(input: CrackedSpyglassLootInput): CrackedSpyglassLootResult {
	const itemSpawns: LootItemSpawn[] = []
	const terrainPatches: LootTerrainPatch[] = []
	const unsupported: LootUnsupportedEntry[] = []
	if (input.level < 0) return { itemSpawns, terrainPatches, unsupported }

	const existingItemCells = [...(input.existingItemCells ?? []), ...input.map.heaps.map(heap => heap.cell)]
	const destroyingTrapCells = new Set<number>()
	for (const trap of input.traps ?? []) {
		if (trap.destroysItems === true || DESTROYING_TRAP_IDS.has(trap.typeId)) destroyingTrapCells.add(trap.cell)
	}
	const placement: PlacementState = {
		rooms: [...input.rooms],
		occupied: new Set(existingItemCells),
		mobs: new Set(input.mobCells ?? []),
		destroyingTrapCells,
		exitCell: exitCellOf(input.map),
	}
	const patched = new Set<number>()

	input.rng.pushGenerator(input.rng.Long())
	try {
		const count = Math.trunc(input.rng.Float() + crackedSpyglassExtraLootChance(input.level))
		for (let i = 0; i < count; i++) {
			const cell = requireDropCell(placement, input.map, input.rng, 'CrackedSpyglass extra loot')
			patchHighGrass(input.map, cell, terrainPatches, patched)
			const drawn = input.generator.randomUsingDefaults()
			placement.occupied.add(cell)
			if (drawn.item === null) {
				unsupported.push({
					stage: 'random-item',
					upstreamClass: drawn.upstreamClass,
					category: drawn.category,
					reason: 'CrackedSpyglass extra loot drew an item without a playable factory',
					cell,
					slotIndex: -1,
					quotaCounted: false,
				})
				continue
			}
			itemSpawns.push({
				typeId: drawn.item.typeId,
				cell,
				quantity: drawn.item.quantity,
				source: `${SRC}/levels/RegularLevel.java (CrackedSpyglass extra loot)`,
				slot: 'random',
				heapType: 'heap',
				upstreamClass: drawn.upstreamClass,
				item: drawn.item,
			})
		}
	} finally {
		input.rng.popGenerator()
	}
	return { itemSpawns, terrainPatches, unsupported }
}


function sourceForClass(upstreamClass: string): string {
	switch (upstreamClass) {
		case 'Food':
		case 'Pasty':
		case 'MysteryMeat':
			return SOURCES.food
		case 'PotionOfHealing':
			return SOURCES.potionOfHealing
		case 'PotionOfStrength':
			return SOURCES.potionOfStrength
		case 'ScrollOfIdentify':
			return SOURCES.scrollOfIdentify
		case 'ScrollOfUpgrade':
			return SOURCES.scrollOfUpgrade
		case 'Gold':
			return SOURCES.gold
		default:
			return `${SRC}/items/Generator.java#${upstreamClass}`
	}
}

function legacyPrebuildSpawn(key: SupportedKey): LootSpawnTemplate {
	const entry = SUPPORTED_BY_KEY[key]
	return {
		typeId: entry.typeId,
		quantity: 1,
		source: sourceFor(entry),
		slot: 'prebuild',
		heapType: 'heap',
		upstreamClass: entry.upstreamClass,
	}
}

function generatorSpawnTemplate(
	result: LootGeneratorItemResult,
	item: ItemState,
	slot: LootSlot,
	heapType: LootHeapType,
): LootSpawnTemplate {
	return {
		typeId: item.typeId,
		quantity: item.quantity,
		level: item.level,
		cursed: item.cursed,
		source: sourceForClass(result.upstreamClass),
		slot,
		heapType,
		upstreamClass: result.upstreamClass,
		item,
	}
}

function generatorGapReason(result: LootGeneratorItemResult): string {
	if (result.gaps.length === 0) {
		return `${result.requestedClass} was drawn but the item generator returned no factory item (streamExact=${String(result.streamExact)})`
	}
	return result.gaps
		.map(gap => `${gap.kind}[${gap.upstreamClass}]: ${gap.note}`)
		.join(' | ')
}

/**
 * `RegularLevel.createItems()` locked-chest branch:
 *   (toDrop instanceof Artifact && Random.Int(2) == 0)
 *   || (toDrop.isUpgradable() && Random.Int(4 - toDrop.level()) == 0)
 * The artifact check short-circuits the upgradable `Int` draw exactly like
 * Java. Only items created through the upstream-generator path can reach it.
 */
/**
 * `Mimic.generatePrize(useDecks)`: roll Int(5) until a playable item exists,
 * then (stealthy mimics) one extra `Generator.randomUsingDefaults()` item.
 * Returns null when a draw has no factory; the caller records the gap.
 */
function generateMimicPrize(
	generator: LootItemGenerator,
	rng: LootRandom,
	mimicToothLevel: number,
	useDecks = true,
): readonly ItemState[] | null {
	const prizes: ItemState[] = []
	for (let tries = 0; tries < 100; tries++) {
		const roll = rng.Int(5)
		let drawn: LootGeneratorItemResult | undefined
		if (roll === 0) drawn = generator.randomByClass?.('Gold')
		else if (roll === 1) drawn = generator.randomMissile?.(!useDecks)
		else if (roll === 2) drawn = generator.randomArmor?.()
		else if (roll === 3) drawn = generator.randomWeapon?.(!useDecks)
		else drawn = useDecks
			? (generator as { random(category: string): LootGeneratorItemResult }).random('RING')
			: generator.randomUsingDefaults?.('RING')
		if (drawn === undefined) return null
		if (drawn.item === null) continue
		prizes.push(drawn.item)
		break
	}
	if (prizes.length === 0) return null
	if (mimicToothExtraRewardItem(mimicToothLevel)) {
		const extra = generator.randomUsingDefaults?.()
		if (extra && extra.item) prizes.push(extra.item)
	}
	return prizes
}

/**
 * `RegularLevel.createItems` ebony-mimic block: a Long-seeded stream decides
 * whether an `EbonyMimic` replaces a heap/door/exit cell. Requires the Long
 * sub-stream; callers without it skip the block (no draws).
 */
function ebonyMimicSpawn(
	input: FloorLootInput,
	generator: LootItemGenerator,
	mimicToothLevel: number,
): LootMimicSpawn | null {
	if (mimicToothLevel < 0) {
		// The chance is 0, but upstream still draws inside the Long frame.
		if (input.rng.Long === undefined || input.rng.pushGenerator === undefined || input.rng.popGenerator === undefined) return null
		input.rng.pushGenerator(input.rng.Long())
		try { input.rng.Float() } finally { input.rng.popGenerator() }
		return null
	}
	if (input.rng.Long === undefined || input.rng.pushGenerator === undefined || input.rng.popGenerator === undefined) return null
	const chance = mimicToothEbonyMimicChance(mimicToothLevel)
	input.rng.pushGenerator(input.rng.Long())
	try {
		if (input.rng.Float() >= chance) return null
		let cells: number[] = []
		if (input.rng.Int(2) === 0) {
			cells = input.map.heaps
				.filter(heap => heap.type === 'heap')
				.map(heap => heap.cell)
				.filter(cell => !input.map.heaps.some(other => other.cell === cell && other.type !== 'heap'))
		}
		if (cells.length === 0) {
			const exit = exitCellOf(input.map)
			if (input.rng.Int(5) === 0 && exit >= 0) cells.push(exit)
			else {
				for (let i = 0; i < input.map.terrain.length; i++) {
					if (input.map.terrain[i] === Terrain.DOOR) cells.push(i)
				}
			}
		}
		if (cells.length === 0) return null
		const cell = cells[input.rng.Int(cells.length)]!
		const prizes = generateMimicPrize(generator, input.rng, mimicToothLevel, false)
		if (prizes === null) return null
		return { typeId: 'mob:ebony-mimic' as ContentId, cell, items: prizes, stealthy: mimicToothStealthyMimics(mimicToothLevel) }
	} finally {
		input.rng.popGenerator()
	}
}

function rollLockedChest(
	depth: number,
	item: ItemState,
	rng: LootRandom,
	mimicToothLevel: number,
): { readonly locked: boolean; readonly goldenMimic: boolean } {
	const definition = ITEM_DEFINITIONS_BY_ID.get(item.typeId)
	const artifact = definition?.category === 'artifact'
	const upgradable = definition?.upgradable === true
	let locked = artifact && rng.Int(2) === 0
	if (!locked && upgradable) locked = rng.Int(4 - item.level) === 0
	if (!locked) return { locked: false, goldenMimic: false }
	// `Dungeon.depth > 1 && Random.Float() < 1/10f && findMob(cell) == null`;
	// a fresh drop cell never holds a mob.
	const goldenChance = mimicToothLockedChestMimicChance(mimicToothLevel)
	const goldenMimic = depth > 1 && rng.Float() < goldenChance
	return { locked: true, goldenMimic }
}

function pickSupportedRandomQuantity(entry: LootPoolEntry, depth: number, rng: LootRandom): number {
	if (entry.upstreamClass === 'Gold') {
		// Gold.random(): IntRange(30 + depth*10, 60 + depth*20), both inclusive.
		return rng.IntRange(30 + depth * 10, 60 + depth * 20)
	}
	return 1
}

/**
 * `Level.create()`'s `addItemToSpawn(Generator.random(Generator.Category.FOOD))`
 * and the LARGE-feeling extra Food. In generator mode the FOOD category deck is
 * drawn (seed sub-stream), so Pasty/MysteryMeat can appear. A factory gap keeps
 * the cell consumed as an unsupported placement and never substitutes Food.
 */
function drawFoodPrebuild(
	generator: LootItemGenerator | undefined,
	slotIndex: number,
): PendingPrebuild {
	if (generator === undefined) {
		return { kind: 'spawn', spawn: legacyPrebuildSpawn('food'), slotIndex }
	}
	const drawn = generator.random('FOOD')
	if (drawn.item === null || !drawn.streamExact) {
		return {
			kind: 'unsupported',
			upstreamClass: drawn.requestedClass,
			category: drawn.category,
			reason: generatorGapReason(drawn),
			quotaCounted: false,
			catalystKey: false,
			slotIndex,
		}
	}
	return {
		kind: 'spawn',
		spawn: generatorSpawnTemplate(drawn, drawn.item, 'prebuild', 'heap'),
		slotIndex,
	}
}

/**
 * Plan all ordinary-floor item drops for one floor.
 *
 * RNG call order (source order, upstream-generator mode):
 *   1. Level.create() pre-build checks: Dungeon.posNeeded() / souNeeded() /
 *      asNeeded() / enchStoneNeeded() / intStoneNeeded() / trinketCataNeeded().
 *      The Food pick is `Generator.random(FOOD)` (its own seeded category deck,
 *      no main-stream draw); HallsLevel's two Torches are scheduled before it.
 *   2. RegularLevel.createItems(): nItems, then for each item type + cell +
 *      heap roll + the locked-chest/upgradable roll, then itemsToSpawn
 *      placement cells in insertion order. Golden keys scheduled by a locked
 *      chest are appended to itemsToSpawn during the item loop, exactly like
 *      upstream.
 *   3. `itemsToSpawn` placement: HallsLevel's Torches, Food, quota items,
 *      LARGE-feeling Food, locked-chest GoldenKeys.
 *
 * The caller-supplied `rng` is advanced in place and must be the same object
 * held by `input.generator`. This function does not mutate `map`; high-grass
 * clearing is returned as `terrainPatches`. Factory-created items are returned
 * in `LootItemSpawn.item`; the composition layer only attaches them to cells.
 */
export function generateFloorLoot(input: FloorLootInput): FloorLootResult {
	const depth = input.depth
	if (!Number.isInteger(depth) || depth < 1 || depth > 25) {
		throw new LootGenerationError('invalid-input', 'depth must be an integer in 1..25')
	}
	const bossClass = BOSS_FLOOR_CLASSES[depth]
	if (bossClass !== undefined) {
		throw new LootGenerationError(
			'unsupported-depth',
			`${bossClass} overrides createItems() and does not use ordinary-floor loot (depth ${depth})`,
		)
	}
	assertMapShape(input.map, depth)
	assertRooms(input.rooms, input.map)
	if (!input.runQuota || typeof input.runQuota !== 'object') {
		throw new LootGenerationError('invalid-input', 'runQuota is required')
	}
	validateLootQuota(input.runQuota)
	if (!input.rng || typeof input.rng !== 'object') {
		throw new LootGenerationError('invalid-input', 'rng is required')
	}
	const feeling = normalizeFeeling(input)
	const generator = input.generator
	if (generator !== undefined) {
		if (typeof generator.random !== 'function' || typeof generator.exportState !== 'function') {
			throw new LootGenerationError('invalid-input', 'generator must expose random() and exportState()')
		}
		if (input.poolMode !== undefined) {
			throw new LootGenerationError(
				'invalid-input',
				'poolMode is only valid without generator; the generator path uses the upstream category decks',
			)
		}
	}
	const usingGenerator = generator !== undefined
	const poolMode: LootPoolMode = usingGenerator ? 'upstream-generator' : (input.poolMode ?? 'source-rates')
	if (!usingGenerator && poolMode !== 'source-rates' && poolMode !== 'supported-fill') {
		throw new LootGenerationError('invalid-input', `unknown poolMode: ${String(poolMode)}`)
	}
	const legacyPoolMode: Exclude<LootPoolMode, 'upstream-generator'> =
		poolMode === 'supported-fill' ? 'supported-fill' : 'source-rates'
	if (input.noScrollsChallenge !== undefined && typeof input.noScrollsChallenge !== 'boolean') {
		throw new LootGenerationError('invalid-input', 'noScrollsChallenge must be a boolean when supplied')
	}

	const mobCells = [...(input.mobCells ?? [])]
	const existingItemCells = [
		...(input.existingItemCells ?? []),
		...input.map.heaps.map(heap => heap.cell),
	]
	assertCells(mobCells, input.map, 'mobCells')
	assertCells(existingItemCells, input.map, 'existingItemCells')

	const destroyingTrapCells = new Set<number>()
	for (const trap of input.traps ?? []) {
		assertCells([trap.cell], input.map, 'traps')
		if (trap.destroysItems === true || DESTROYING_TRAP_IDS.has(trap.typeId)) {
			destroyingTrapCells.add(trap.cell)
		}
	}

	const placement: PlacementState = {
		rooms: [...input.rooms],
		occupied: new Set(existingItemCells),
		mobs: new Set(mobCells),
		destroyingTrapCells,
		exitCell: exitCellOf(input.map),
	}

	const mimicToothLevel = input.mimicToothLevel ?? -1

	const mobSpawns: LootMimicSpawn[] = []
	const before = cloneQuota(input.runQuota)
	let strengthPotions = before.strengthPotions
	let upgradeScrolls = before.upgradeScrolls
	let arcaneStyli = before.arcaneStyli
	let enchantStone = before.enchantStone
	let intStone = before.intStone
	let trinketCatalyst = before.trinketCatalyst

	const pending: PendingPrebuild[] = []
	const unsupported: LootUnsupportedEntry[] = []
	const terrainPatches: LootTerrainPatch[] = []
	const patched = new Set<number>()
	let slotIndex = 0

	// HallsLevel.create() runs before Level.create(): it adds two Torches to
	// itemsToSpawn, so they precede Food and every quota item. Torch content is
	// not implemented, but upstream still consumes a randomDropCell and clears
	// high grass for each, so record the unsupported placements in order.
	if (depth >= HALLS_FIRST_DEPTH && depth <= HALLS_LAST_DEPTH) {
		for (let torch = 0; torch < HALLS_TORCH_COUNT; torch++) {
			pending.push({
				kind: 'unsupported',
				upstreamClass: 'Torch',
				category: null,
				reason: `HallsLevel.create() adds two Torches to itemsToSpawn; Torch content/lighting is not implemented (depth ${depth})`,
				quotaCounted: false,
				catalystKey: false,
				slotIndex: slotIndex++,
			})
		}
	}

	// Level.create() order. Food is `Generator.random(Generator.Category.FOOD)`
	// in generator mode; the legacy reduced pool keeps a fixed Food item.
	pending.push(drawFoodPrebuild(generator, slotIndex++))

	const strengthGranted = strengthPotionNeeded(depth, strengthPotions, input.rng)
	if (strengthGranted) {
		strengthPotions++
		pending.push({ kind: 'spawn', spawn: legacyPrebuildSpawn('potionOfStrength'), slotIndex: slotIndex++ })
	}

	const upgradeGranted = upgradeScrollNeeded(depth, upgradeScrolls, input.rng)
	let upgradeWithheld = false
	if (upgradeGranted) {
		upgradeScrolls++
		if (input.noScrollsChallenge === true && upgradeScrolls % 2 === 0) {
			upgradeWithheld = true
			unsupported.push({
				stage: 'prebuild-check',
				upstreamClass: 'ScrollOfUpgrade',
				category: 'SCROLL',
				reason: 'Challenges.NO_SCROLLS counts this SOU but skips addItemToSpawn(new ScrollOfUpgrade())',
				cell: null,
				slotIndex: null,
				quotaCounted: true,
			})
		} else {
			pending.push({ kind: 'spawn', spawn: legacyPrebuildSpawn('scrollOfUpgrade'), slotIndex: slotIndex++ })
		}
	}

	if (arcaneStylusNeeded(depth, arcaneStyli, input.rng)) {
		arcaneStyli++
		pending.push({
			kind: 'unsupported',
			upstreamClass: 'Stylus',
			category: 'ARCANE_STYLI',
			reason: 'Arcane stylus content/actions are not implemented in this slice',
			quotaCounted: true,
			catalystKey: false,
			slotIndex: slotIndex++,
		})
	}
	if (enchantmentStoneNeeded(depth, enchantStone, input.rng)) {
		enchantStone = true
		pending.push({
			kind: 'unsupported',
			upstreamClass: 'StoneOfEnchantment',
			category: 'STONE',
			reason: 'StoneOfEnchantment content/actions are not implemented in this slice',
			quotaCounted: true,
			catalystKey: false,
			slotIndex: slotIndex++,
		})
	}
	if (intuitionStoneNeeded(depth, intStone, input.rng)) {
		intStone = true
		pending.push({
			kind: 'unsupported',
			upstreamClass: 'StoneOfIntuition',
			category: 'STONE',
			reason: 'StoneOfIntuition content/actions are not implemented in this slice',
			quotaCounted: true,
			catalystKey: false,
			slotIndex: slotIndex++,
		})
	}
	if (trinketCatalystNeeded(depth, trinketCatalyst, input.rng)) {
		trinketCatalyst = true
		// `Level.create()` adds the catalyst, and `RegularLevel.createItems()`
		// drops it as a LOCKED_CHEST with a GoldenKey on a second randomDropCell.
		pending.push({
			kind: 'spawn',
			slotIndex: slotIndex++,
			spawn: {
				typeId: ITEM_IDS.trinketCatalyst,
				quantity: 1,
				source: TRINKET_CATALYST_SOURCE,
				slot: 'prebuild',
				heapType: 'locked-chest',
				upstreamClass: 'TrinketCatalyst',
			},
		})
		pending.push({
			kind: 'spawn',
			slotIndex: slotIndex++,
			spawn: {
				typeId: ITEM_IDS.goldenKey,
				quantity: 1,
				depth,
				source: GOLDEN_KEY_SOURCE,
				slot: 'prebuild',
				heapType: 'heap',
				upstreamClass: 'GoldenKey',
			},
		})
	}

	const largeFeelingExtraFood = feeling === 'large'
	if (largeFeelingExtraFood) {
		pending.push(drawFoodPrebuild(generator, slotIndex++))
	}

	// RegularLevel.createItems(): 3/4/5 items at 60%/30%/10%, +2 for LARGE.
	const randomDropCount = 3 + input.rng.chances([6, 3, 1]) + (largeFeelingExtraFood ? 2 : 0)
	const itemSpawns: LootItemSpawn[] = []
	let itemDrawsExact = true

	for (let randomIndex = 0; randomIndex < randomDropCount; randomIndex++) {
		if (generator !== undefined) {
			const drawn = generator.random()
			if (drawn.item === null || !drawn.streamExact) {
				itemDrawsExact = false
				// The category deck draw happened, but the item's own .random()
				// draws were not replayed. No cell is allocated because later
				// placements cannot be aligned to upstream from here.
				unsupported.push({
					stage: 'random-item',
					upstreamClass: drawn.requestedClass,
					category: drawn.category,
					reason: generatorGapReason(drawn),
					cell: null,
					slotIndex: randomIndex,
					quotaCounted: false,
				})
				continue
			}
			const item = drawn.item
			const cell = requireDropCell(placement, input.map, input.rng, `${drawn.upstreamClass} random drop`)
			patchHighGrass(input.map, cell, terrainPatches, patched)

			const heap = chooseHeap(depth, input.rng, mimicToothLevel)
			if (heap.mimic) {
				// Upstream consumes the item into a Mimic; it carries the item plus
				// its generated prize and drops everything on death.
				const prizes = generateMimicPrize(input.generator as LootItemGenerator, input.rng, mimicToothLevel)
				placement.mobs.add(cell)
				if (prizes === null) {
					unsupported.push({
						stage: 'heap-container',
						upstreamClass: 'Mimic',
						category: null,
						reason: 'Mimic prize generation drew a class without a playable factory',
						cell,
						slotIndex: randomIndex,
						quotaCounted: false,
					})
					continue
				}
				mobSpawns.push({ typeId: 'mob:mimic' as ContentId, cell, items: [item, ...prizes], stealthy: mimicToothStealthyMimics(mimicToothLevel) })
				continue
			}

			// RegularLevel.createItems() upgradable/artifact double roll.
			const locked = rollLockedChest(depth, item, input.rng, mimicToothLevel)
			if (locked.locked) {
				if (locked.goldenMimic) {
					const prizes = generateMimicPrize(input.generator as LootItemGenerator, input.rng, mimicToothLevel)
					placement.mobs.add(cell)
					if (prizes === null) {
						unsupported.push({
							stage: 'heap-container',
							upstreamClass: 'GoldenMimic',
							category: null,
							reason: 'GoldenMimic prize generation drew a class without a playable factory',
							cell,
							slotIndex: randomIndex,
							quotaCounted: false,
						})
						continue
					}
					mobSpawns.push({ typeId: 'mob:golden-mimic' as ContentId, cell, items: [item, ...prizes], stealthy: mimicToothStealthyMimics(mimicToothLevel) })
					continue
				}
				placement.occupied.add(cell)
				itemSpawns.push({ ...generatorSpawnTemplate(drawn, item, 'random', 'locked-chest'), cell })
				// `addItemToSpawn(new GoldenKey(Dungeon.depth))`; placed in the
				// itemsToSpawn pass below, after every pre-build item.
				pending.push({
					kind: 'spawn',
					slotIndex: slotIndex++,
					spawn: {
						typeId: ITEM_IDS.goldenKey,
						quantity: 1,
						depth,
						source: GOLDEN_KEY_SOURCE,
						slot: 'prebuild',
						heapType: 'heap',
						upstreamClass: 'GoldenKey',
					},
				})
				continue
			}

			placement.occupied.add(cell)
			itemSpawns.push({ ...generatorSpawnTemplate(drawn, item, 'random', heap.heapType), cell })
			if (heap.heapType === 'skeleton' && item.cursed) {
				unsupported.push({
					stage: 'heap-container',
					upstreamClass: 'Wraith',
					category: null,
					reason: `Heap.setHauntedIfCursed would mark this Skeleton heap haunted (${drawn.upstreamClass}); the Wraith spawn on looting is not implemented`,
					cell,
					slotIndex: randomIndex,
					quotaCounted: false,
				})
			}
			continue
		}

		const entry = drawRandomItem(input.rng, legacyPoolMode)
		if (entry === null) {
			// source-rates: the upstream category is not in the supported pool.
			// No item is fabricated and no cell is allocated, because the
			// unsupported item's own .random() draw count is unknown.
			unsupported.push({
				stage: 'random-item',
				upstreamClass: 'UnsupportedGeneratorItem',
				category: null,
				reason: 'source-rates slot would be an unsupported Generator category/item; no item spawned and no cell allocated',
				cell: null,
				slotIndex: randomIndex,
				quotaCounted: false,
			})
			continue
		}
		const quantity = pickSupportedRandomQuantity(entry, depth, input.rng)
		const cell = requireDropCell(placement, input.map, input.rng, `${entry.upstreamClass} random drop`)
		patchHighGrass(input.map, cell, terrainPatches, patched)

		const heap = chooseHeap(depth, input.rng, mimicToothLevel)
		if (heap.mimic) {
			placement.mobs.add(cell)
			// The legacy pool has no materialized item to carry; keep the gap.
			unsupported.push({
				stage: 'heap-container',
				upstreamClass: 'Mimic',
				category: null,
				reason: `legacy-pool heap roll would contain a Mimic (${entry.upstreamClass}); mimic spawning requires the generator path`,
				cell,
				slotIndex: randomIndex,
				quotaCounted: false,
			})
			continue
		}

		placement.occupied.add(cell)
		itemSpawns.push(spawnFor(entry, cell, quantity, 'random', heap.heapType))
	}

	for (const pendingItem of pending) {
		const cell = requireDropCell(placement, input.map, input.rng, `${pendingItem.kind} pre-build item`)
		patchHighGrass(input.map, cell, terrainPatches, patched)

		if (pendingItem.kind === 'spawn') {
			placement.occupied.add(cell)
			itemSpawns.push({ ...buildSpawnForPrebuild(pendingItem), cell })
			continue
		}

		placement.occupied.add(cell)
		unsupported.push({
			stage: 'prebuild-placement',
			upstreamClass: pendingItem.upstreamClass,
			category: pendingItem.category,
			reason: pendingItem.reason,
			cell,
			slotIndex: pendingItem.slotIndex,
			quotaCounted: pendingItem.quotaCounted,
		})

		if (pendingItem.catalystKey) {
			// TrinketCatalyst placement also drops a GoldenKey on a second
			// randomDropCell; consume/reserve it so later cells are consistent.
			const keyCell = requireDropCell(placement, input.map, input.rng, 'GoldenKey for TrinketCatalyst')
			patchHighGrass(input.map, keyCell, terrainPatches, patched)
			placement.occupied.add(keyCell)
			unsupported.push({
				stage: 'prebuild-placement',
				upstreamClass: 'GoldenKey',
				category: 'KEY',
				reason: `TrinketCatalyst golden key is not implemented (depth ${depth})`,
				cell: keyCell,
				slotIndex: pendingItem.slotIndex,
				quotaCounted: false,
			})
		}
	}

	// A FOOD factory gap would be a prebuild placement, not a random item draw.
	if (unsupported.some(entry => entry.stage === 'prebuild-placement' && entry.category === 'FOOD')) {
		itemDrawsExact = false
	}

	const after: LootRunQuota = Object.freeze({
		strengthPotions,
		upgradeScrolls,
		arcaneStyli,
		enchantStone,
		intStone,
		trinketCatalyst,
	})

	if (input.generator !== undefined) {
		const ebony = ebonyMimicSpawn(input, input.generator, mimicToothLevel)
		if (ebony !== null) mobSpawns.push(ebony)
	}

	return {
		schema: LOOT_GENERATION_SCHEMA,
		version: LOOT_GENERATION_VERSION,
		itemSpawns,
		mobSpawns,
		quota: {
			before,
			after,
			strengthPotionGranted: strengthGranted,
			upgradeScrollGranted: upgradeGranted,
			upgradeScrollSpawned: upgradeGranted && !upgradeWithheld,
			upgradeScrollWithheld: upgradeWithheld,
			largeFeelingExtraFood,
		},
		unsupported,
		terrainPatches,
		fidelity: usingGenerator && generator !== undefined
			? {
				poolMode,
				sameSeedAsUpstream: 'no',
				randomStream: 'not-claimed',
				quotaAlgorithms: 'ported',
				omitted: OMITTED_FIDELITY_GENERATOR,
				dependencies: DEPENDENCIES_GENERATOR,
				pool: GENERATOR_POOL_REPORT,
				generator: lootGeneratorReport(generator, itemDrawsExact),
			}
			: {
				poolMode,
				sameSeedAsUpstream: 'no',
				randomStream: 'not-claimed',
				quotaAlgorithms: 'ported',
				omitted: OMITTED_FIDELITY,
				dependencies: DEPENDENCIES,
				pool: LOOT_POOL_REPORT,
				generator: null,
			},
	}
}

/**
 * Apply the returned high-grass patches to a mutable copy of the map. Kept
 * separate so `generateFloorLoot` remains side-effect free for MapState.
 */
export function applyLootTerrainPatches(
	map: MapState,
	patches: readonly LootTerrainPatch[],
): MapState {
	if (patches.length === 0) return map
	const terrain = [...map.terrain]
	for (const patch of patches) terrain[patch.cell] = patch.to
	return { ...map, terrain }
}

/** Human-readable summary for handoff/debugging. */
export function describeFloorLoot(result: FloorLootResult): Record<string, unknown> {
	return {
		itemSpawns: result.itemSpawns.map(spawn => ({
			typeId: spawn.typeId,
			cell: spawn.cell,
			quantity: spawn.quantity,
			slot: spawn.slot,
			heapType: spawn.heapType,
		})),
		quota: result.quota,
		unsupported: result.unsupported,
		terrainPatchCount: result.terrainPatches.length,
		fidelity: {
			poolMode: result.fidelity.poolMode,
			sameSeedAsUpstream: result.fidelity.sameSeedAsUpstream,
			randomStream: result.fidelity.randomStream,
			generator: result.fidelity.generator === null ? null : {
				mode: result.fidelity.generator.mode,
				factoryClasses: result.fidelity.generator.factoryClasses,
				reachableGapClasses: result.fidelity.generator.reachableGapClasses,
				unsupportedCategories: result.fidelity.generator.unsupportedCategories,
				itemDrawsExact: result.fidelity.generator.itemDrawsExact,
			},
		},
	}
}
