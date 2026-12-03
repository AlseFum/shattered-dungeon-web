/*
 * Shattered Dungeon Web — faithful port of items/Generator.java (pure item
 * category decks, seeds and drop state).
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *   SPD-classes/src/main/java/com/watabou/utils/Random.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Item.java
 *     (`random()` default), Gold.java, rings/Ring.java, wands/Wand.java,
 *     armor/Armor.java, weapon/Weapon.java, weapon/missiles/MissileWeapon.java,
 *     artifacts/Artifact.java, bombs/Bomb.java,
 *     potions/exotic/ExoticPotion.java, scrolls/exotic/ExoticScroll.java,
 *     trinkets/ExoticCrystals.java.
 *
 * Scope and fidelity
 * ------------------
 * This module owns exactly the state and draw order that upstream `Generator`
 * owns: Category enum order and weights, both category decks, per-category
 * decks (`defaultProbs`/`defaultProbs2`/`defaultProbsTotal`), per-category
 * seed + dropped sub-streams, `fullReset`/`generalReset`/`reset`, the two
 * tier tables, armor/weapon/missile/artifact factories, exotic conversion,
 * `undoDrop`, `removeArtifact`, `Category.order`, and Bundle save/restore
 * semantics (as a versioned JSON contract).
 *
 * Item *instances* are deliberately NOT implemented here. Upstream calls
 * `((Item) Reflection.newInstance(itemCls)).random()` at each instantiation site; this
 * port calls an explicitly injected factory at exactly those points, on the
 * same `GeneratorRandom` stream. A factory is responsible for reproducing the
 * class's `random()` draw sequence (see `ITEM_RANDOM_PROFILES`), including
 * conditional draws, nested `pushGenerator`/`popGenerator`, ParchmentScrap
 * multipliers and TrinketState. If no factory is registered the module records
 * a gap and marks the draw `streamExact: false`; it never pretends the item's
 * RNG draws happened.
 *
 * Stable content ids
 * ------------------
 * Existing ids come from content-ids.ts `ITEM_IDS`. Upstream classes without an
 * id are mapped to `contentId: null` and listed in `GENERATOR_CONTENT_GAPS`
 * with a suggested (not registered) id. This file does not create, rename or
 * register content; `content.ts` remains authoritative.
 *
 * Known upstream quirks preserved on purpose
 * -------------------------------------------
 * - `fullReset` both rolls `using2ndProbs` and then `reset(cat)` flips it, so a
 *   dual-deck category ends on the opposite deck from the rolled boolean. Both
 *   `Int(2)` draws are still consumed in that order.
 * - `undoDrop` uses `cls.isAssignableFrom(cat.superClass)`, i.e. the *reverse*
 *   direction from the intuitive one. Consequently it only changes a category
 *   deck when the passed class is both an ancestor of `cat.superClass` and an
 *   exact entry in `cat.classes` (in practice only `Food`, because GOLD has no
 *   deck to restore); concrete item classes are a no-op. Replicated, not
 *   "fixed".
 * - `randomUsingDefaults(POTION|SCROLL)` uses `defaultProbsTotal` and therefore
 *   skips the exotic-conversion `Float()` draw, while `random(POTION|SCROLL)`
 *   performs it. The category seeded sub-stream is used by `random(cat)`, but
 *   not by `randomUsingDefaults(cat)`.
 * - `random(ARTIFACT)` falls back to `randomUsingDefaults(RING)` when the
 *   artifact deck is empty; the ARTIFACT category weight is still decremented.
 * - `restoreFromBundle` calls `fullReset()` first (consuming RNG draws) and then
 *   applies the saved state. `restoreState` does the same.
 *
 * Deliberate web-contract deviations
 * ----------------------------------
 * - Java Bundle keys are replaced by a versioned JSON `ItemGeneratorState`
 *   (seeds as decimal strings so 64-bit values survive JSON). Legacy 12-entry
 *   artifact prob arrays are converted exactly like the pre-v3.3.0 path.
 * - `Category.order` needs `item.image()` for classes outside the modeled
 *   hierarchy; `generatorCategoryOrder(class, imageIndex?)` requires the caller
 *   to supply the image index in that case instead of guessing.
 * - ExoticCrystals state is injected as an initial trinket level plus
 *   `setExoticCrystalsLevel` (-1 = absent, matching the default no-trinket
 *   run). Exotic conversion itself is fully ported.
 *
 * No DOM, canvas, wall clock, Math.random or engine import. Single-threaded.
 */

import { GOLD_ITEM_ID, ITEM_IDS } from './content-ids'
import type { ContentId } from './contracts'

export const ITEM_GENERATOR_SCHEMA = 'shattered-dungeon-web/item-generator' as const
export const ITEM_GENERATOR_VERSION = 1 as const

/** `Generator.Category.values()` order. Category weights, state and order depend on it. */
export const GENERATOR_CATEGORY_ORDER = Object.freeze([
	'TRINKET',
	'WEAPON',
	'WEP_T1',
	'WEP_T2',
	'WEP_T3',
	'WEP_T4',
	'WEP_T5',
	'ARMOR',
	'MISSILE',
	'MIS_T1',
	'MIS_T2',
	'MIS_T3',
	'MIS_T4',
	'MIS_T5',
	'WAND',
	'RING',
	'ARTIFACT',
	'FOOD',
	'POTION',
	'SEED',
	'SCROLL',
	'STONE',
	'GOLD',
] as const)
export type GeneratorCategory = (typeof GENERATOR_CATEGORY_ORDER)[number]

/** `Generator.floorSetTierProbs`, indexed 0..4, weights for tier index 0..4. */
export const GENERATOR_FLOOR_SET_TIER_PROBS: readonly (readonly number[])[] = Object.freeze([
	Object.freeze([0, 75, 20, 4, 1]),
	Object.freeze([0, 25, 50, 20, 5]),
	Object.freeze([0, 0, 40, 50, 10]),
	Object.freeze([0, 0, 20, 40, 40]),
	Object.freeze([0, 0, 0, 20, 80]),
])

/** `Generator.wepTiers`. */
export const GENERATOR_WEAPON_TIERS: readonly GeneratorCategory[] = Object.freeze([
	'WEP_T1',
	'WEP_T2',
	'WEP_T3',
	'WEP_T4',
	'WEP_T5',
])

/** `Generator.misTiers`. */
export const GENERATOR_MISSILE_TIERS: readonly GeneratorCategory[] = Object.freeze([
	'MIS_T1',
	'MIS_T2',
	'MIS_T3',
	'MIS_T4',
	'MIS_T5',
])

/**
 * Minimal `com.watabou.utils.Random` surface used by Generator and the item
 * factories it invokes. `GameRandom` from src/game/random.ts satisfies it.
 * Factories receive this same object so their draws stay in the upstream
 * stream.
 */
export interface GeneratorRandom {
	Int(max: number): number
	Float(): number
	Long(): bigint
	pushGenerator(seed: bigint | number | string): void
	pushGenerator(): void
	popGenerator(): boolean
	chances(weights: readonly number[]): number
}

/** A single class in a Generator category or a class reachable by exotic conversion. */
export interface GeneratorClassInfo {
	readonly upstreamClass: string
	/** Registered stable id, or null when content-ids.ts has no entry yet. */
	readonly contentId: ContentId | null
	/** Suggested but NOT registered id; integration aid for missing content. */
	readonly suggestedContentId: string | null
	readonly category: GeneratorCategory | null
	readonly tier: number | null
	/** Ancestor type names used by `Category.order`'s `isInstance` checks. */
	readonly superTypes: readonly string[]
	/** Sub-ordering classes (Trinket, Potion, ...) this class is an instance of. */
	readonly orderGroups: readonly string[]
	readonly role: 'category' | 'exotic' | 'ordering'
}

export interface GeneratorCategoryInfo {
	readonly name: GeneratorCategory
	readonly firstProb: number
	readonly secondProb: number
	readonly defaultCatProb: number
	readonly superClass: string
	readonly classes: readonly GeneratorClassInfo[]
	/** Deck weights, or null when this category does not use a deck. */
	readonly defaultProbs: readonly number[] | null
	readonly defaultProbs2: readonly number[] | null
	/** Item-wise sum of both decks, used only by `randomUsingDefaults`. */
	readonly defaultProbsTotal: readonly number[] | null
	/** Non-deck `classes` weights (ARMOR/GOLD); empty for WEAPON/MISSILE. */
	readonly fixedProbs: readonly number[]
}

export interface GeneratorItemRequest {
	/** Class whose upstream `random()` must run (after exotic conversion). */
	readonly upstreamClass: string
	/** Class selected from the deck before exotic conversion. */
	readonly baseClass: string
	readonly contentId: ContentId | null
	readonly category: GeneratorCategory | null
	readonly tier: number | null
	readonly depth: number
	readonly exotic: boolean
	readonly exoticSource: string | null
}

/**
 * Factory return value. `upstreamClass`/`contentId` may be overridden when the
 * item's own `random()` swaps the instance (upstream `Bomb.random()` returns a
 * new `DoubleBomb`).
 */
export interface GeneratorFactoryItem<TItem> {
	readonly item: TItem
	readonly upstreamClass?: string
	readonly contentId?: ContentId | null
}

/** Must consume the exact draws of the upstream class's `random()`. */
export type GeneratorItemFactory<TItem> = (
	request: GeneratorItemRequest,
	rng: GeneratorRandom,
) => GeneratorFactoryItem<TItem>

export type GeneratorGapKind =
	| 'missing-item-factory'
	| 'missing-content-id'
	| 'unknown-class'

export interface GeneratorGap {
	readonly kind: GeneratorGapKind
	readonly upstreamClass: string
	readonly contentId: ContentId | null
	readonly suggestedContentId: string | null
	readonly category: GeneratorCategory | null
	readonly tier: number | null
	/** `item-draws-skipped` means the item factory's `.random()` draws were not replayed. */
	readonly streamImpact: 'none' | 'item-draws-skipped'
	readonly note: string
}

export interface GeneratorItemResult<TItem = unknown> {
	/** Null only when a factory is missing; `randomArtifact` can also return null. */
	readonly item: TItem | null
	/** Deck class before exotic conversion (equals `upstreamClass` when not exotic). */
	readonly requestedClass: string
	/** Actual class whose `random()` factory ran (after exotic conversion or factory override). */
	readonly upstreamClass: string
	readonly contentId: ContentId | null
	readonly category: GeneratorCategory | null
	readonly tier: number | null
	readonly exoticFrom: string | null
	/** False iff a missing factory skipped that item's `random()` draws. */
	readonly streamExact: boolean
	readonly gaps: readonly GeneratorGap[]
}

export interface GeneratorContentGap {
	readonly upstreamClass: string
	readonly category: GeneratorCategory | null
	readonly role: GeneratorClassInfo['role']
	readonly suggestedContentId: string
	readonly note: string
}

export interface GeneratorCategoryState {
	readonly probs: readonly number[]
	readonly using2ndProbs: boolean
	readonly seed: string | null
	readonly dropped: number
}

/** Versioned, JSON-safe Generator state (upstream `storeInBundle`). */
export interface ItemGeneratorState {
	readonly schema: typeof ITEM_GENERATOR_SCHEMA
	readonly version: typeof ITEM_GENERATOR_VERSION
	readonly firstDeck: boolean
	/** `Generator.categoryProbs` in `GENERATOR_CATEGORY_ORDER`. */
	readonly generalProbs: readonly number[]
	/** Only deck categories (upstream skips `defaultProbs == null`). */
	readonly categories: Readonly<Partial<Record<GeneratorCategory, GeneratorCategoryState>>>
}

export interface ItemGeneratorOptions<TItem = unknown> {
	readonly rng: GeneratorRandom
	/** Initial `Dungeon.depth`; used by the no-arg armor/weapon/missile overloads. Default 1. */
	readonly depth?: number
	/**
	 * Optional catch-all factory. Resolution order is
	 * `classFactories[upstreamClass]` then `itemFactory` then a gap.
	 */
	readonly itemFactory?: GeneratorItemFactory<TItem>
	readonly classFactories?: Readonly<Record<string, GeneratorItemFactory<TItem>>>
	/**
	 * `record` (default) records a gap and continues; `throw` raises
	 * `missing-item-factory` after the Generator-owned draws already happened.
	 */
	readonly missingFactory?: 'record' | 'throw'
	/** Initial `ExoticCrystals.trinketLevel`: -1 absent (default), 0..n present. */
	readonly exoticCrystalsLevel?: number
}

export type ItemGeneratorErrorCode =
	| 'invalid-option'
	| 'invalid-state'
	| 'missing-item-factory'
	| 'invalid-deck-state'
	| 'unknown-order-class'

export class ItemGeneratorError extends Error {
	readonly code: ItemGeneratorErrorCode

	constructor(code: ItemGeneratorErrorCode, message: string) {
		super(message)
		this.name = 'ItemGeneratorError'
		this.code = code
	}
}

const INT_MAX = 2147483647
const SHORT_MAX = 32767
const LONG_MIN = -(1n << 63n)
const LONG_MAX = (1n << 63n) - 1n

function f32(value: number): number {
	return Math.fround(value)
}

function freezeNumbers(values: readonly number[]): readonly number[] {
	return Object.freeze(values.map(value => f32(value)))
}

function checkedNumbers(values: readonly number[]): readonly number[] {
	for (const value of values) {
		if (typeof value !== 'number' || !Number.isFinite(value)) {
			throw new ItemGeneratorError('invalid-state', 'probability arrays must contain finite numbers')
		}
	}
	return freezeNumbers(values)
}

/* -------------------------------------------------------------------------- */
/* Upstream class tables                                                      */
/* -------------------------------------------------------------------------- */

type RawClass = readonly [upstreamClass: string, contentId: ContentId | null, suggestedContentId: string | null]

const p = (upstreamClass: string, contentId: ContentId): RawClass => [upstreamClass, contentId, null]

const SUPER_CHAINS: Readonly<Record<string, readonly string[]>> = Object.freeze({
	Trinket: Object.freeze(['Trinket', 'Item']),
	MeleeWeapon: Object.freeze(['MeleeWeapon', 'Weapon', 'EquipableItem', 'Item']),
	Armor: Object.freeze(['Armor', 'EquipableItem', 'Item']),
	MissileWeapon: Object.freeze(['MissileWeapon', 'Weapon', 'EquipableItem', 'Item']),
	Wand: Object.freeze(['Wand', 'Item']),
	Ring: Object.freeze(['Ring', 'Item']),
	Artifact: Object.freeze(['Artifact', 'Item']),
	Food: Object.freeze(['Food', 'Item']),
	Potion: Object.freeze(['Potion', 'Item']),
	'Plant.Seed': Object.freeze(['Plant.Seed', 'Item']),
	Scroll: Object.freeze(['Scroll', 'Item']),
	Runestone: Object.freeze(['Runestone', 'Item']),
	Gold: Object.freeze(['Gold', 'Item']),
})

/** `Generator.Category.subOrderings`, keyed by superclass name. */
const SUB_ORDERINGS: Readonly<Record<string, readonly string[]>> = Object.freeze({
	Trinket: Object.freeze(['Trinket', 'TrinketCatalyst']),
	MissileWeapon: Object.freeze(['MissileWeapon', 'Bomb']),
	Potion: Object.freeze([
		'Waterskin',
		'Potion',
		'ExoticPotion',
		'Brew',
		'Elixir',
		'LiquidMetal',
	]),
	Scroll: Object.freeze(['Scroll', 'ExoticScroll', 'Spell', 'ArcaneResin']),
})

interface RawCategory {
	readonly firstProb: number
	readonly secondProb: number
	readonly superClass: string
	readonly classes: readonly RawClass[]
	readonly defaultProbs: readonly number[] | null
	readonly defaultProbs2?: readonly number[] | null
	/** Non-deck category classes weight array. */
	readonly fixedProbs?: readonly number[]
}

const CATEGORY_RAW: Readonly<Record<GeneratorCategory, RawCategory>> = Object.freeze({
	TRINKET: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'Trinket',
		classes: [
			p('RatSkull', ITEM_IDS.ratSkull),
			p('ParchmentScrap', ITEM_IDS.parchmentScrap),
			p('PetrifiedSeed', ITEM_IDS.petrifiedSeed),
			p('ExoticCrystals', ITEM_IDS.exoticCrystals),
			p('MossyClump', ITEM_IDS.mossyClump),
			p('DimensionalSundial', ITEM_IDS.dimensionalSundial),
			p('ThirteenLeafClover', ITEM_IDS.thirteenLeafClover),
			p('TrapMechanism', ITEM_IDS.trapMechanism),
			p('MimicTooth', ITEM_IDS.mimicTooth),
			p('WondrousResin', ITEM_IDS.wondrousResin),
			p('EyeOfNewt', ITEM_IDS.eyeOfNewt),
			p('SaltCube', ITEM_IDS.saltCube),
			p('VialOfBlood', ITEM_IDS.vialOfBlood),
			p('ShardOfOblivion', ITEM_IDS.shardOfOblivion),
			p('ChaoticCenser', ITEM_IDS.chaoticCenser),
			p('FerretTuft', ITEM_IDS.ferretTuft),
			p('CrackedSpyglass', ITEM_IDS.crackedSpyglass),
		],
		defaultProbs: [
			1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
		],
	},
	WEAPON: {
		firstProb: 2,
		secondProb: 2,
		superClass: 'MeleeWeapon',
		classes: [],
		defaultProbs: null,
		fixedProbs: [],
	},
	WEP_T1: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MeleeWeapon',
		classes: [
			p('WornShortsword', ITEM_IDS.wornShortsword),
			p('MagesStaff', ITEM_IDS.magesStaff),
			p('Dagger', ITEM_IDS.dagger),
			p('Gloves', ITEM_IDS.gloves),
			p('Rapier', ITEM_IDS.rapier),
			p('Cudgel', ITEM_IDS.cudgel),
		],
		defaultProbs: [2, 0, 2, 2, 2, 2],
	},
	WEP_T2: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MeleeWeapon',
		classes: [
			p('Shortsword', ITEM_IDS.shortsword),
			p('HandAxe', ITEM_IDS.handAxe),
			p('Spear', ITEM_IDS.spear),
			p('Quarterstaff', ITEM_IDS.quarterstaff),
			p('Dirk', ITEM_IDS.dirk),
			p('Sickle', ITEM_IDS.sickle),
			p('Pickaxe', ITEM_IDS.pickaxe),
		],
		defaultProbs: [2, 2, 2, 2, 2, 2, 0],
	},
	WEP_T3: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MeleeWeapon',
		classes: [
			p('Sword', ITEM_IDS.sword),
			p('Mace', ITEM_IDS.mace),
			p('Scimitar', ITEM_IDS.scimitar),
			p('RoundShield', ITEM_IDS.roundShield),
			p('Sai', ITEM_IDS.sai),
			p('Whip', ITEM_IDS.whip),
		],
		defaultProbs: [2, 2, 2, 2, 2, 2],
	},
	WEP_T4: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MeleeWeapon',
		classes: [
			p('Longsword', ITEM_IDS.longsword),
			p('BattleAxe', ITEM_IDS.battleAxe),
			p('Flail', ITEM_IDS.flail),
			p('RunicBlade', ITEM_IDS.runicBlade),
			p('AssassinsBlade', ITEM_IDS.assassinsBlade),
			p('Crossbow', ITEM_IDS.crossbow),
			p('Katana', ITEM_IDS.katana),
		],
		defaultProbs: [2, 2, 2, 2, 2, 2, 2],
	},
	WEP_T5: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MeleeWeapon',
		classes: [
			p('Greatsword', ITEM_IDS.greatsword),
			p('WarHammer', ITEM_IDS.warHammer),
			p('Glaive', ITEM_IDS.glaive),
			p('Greataxe', ITEM_IDS.greataxe),
			p('Greatshield', ITEM_IDS.greatshield),
			p('Gauntlet', ITEM_IDS.gauntlet),
			p('WarScythe', ITEM_IDS.warScythe),
		],
		defaultProbs: [2, 2, 2, 2, 2, 2, 2],
	},
	ARMOR: {
		firstProb: 2,
		secondProb: 1,
		superClass: 'Armor',
		classes: [
			p('ClothArmor', ITEM_IDS.clothArmor),
			p('LeatherArmor', ITEM_IDS.leatherArmor),
			p('MailArmor', ITEM_IDS.mailArmor),
			p('ScaleArmor', ITEM_IDS.scaleArmor),
			p('PlateArmor', ITEM_IDS.plateArmor),
			p('WarriorArmor', ITEM_IDS.warriorArmor),
			p('MageArmor', ITEM_IDS.mageArmor),
			p('RogueArmor', ITEM_IDS.rogueArmor),
			p('HuntressArmor', ITEM_IDS.huntressArmor),
			p('DuelistArmor', ITEM_IDS.duelistArmor),
			p('ClericArmor', ITEM_IDS.clericArmor),
		],
		defaultProbs: null,
		fixedProbs: [1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
	},
	MISSILE: {
		firstProb: 1,
		secondProb: 2,
		superClass: 'MissileWeapon',
		classes: [],
		defaultProbs: null,
		fixedProbs: [],
	},
	MIS_T1: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MissileWeapon',
		classes: [
			p('ThrowingStone', ITEM_IDS.throwingStone),
			p('ThrowingKnife', ITEM_IDS.throwingKnife),
			p('ThrowingSpike', ITEM_IDS.throwingSpike),
			p('Dart', ITEM_IDS.dart),
		],
		defaultProbs: [3, 3, 3, 0],
	},
	MIS_T2: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MissileWeapon',
		classes: [
			p('FishingSpear', ITEM_IDS.fishingSpear),
			p('ThrowingClub', ITEM_IDS.throwingClub),
			p('Shuriken', ITEM_IDS.shuriken),
		],
		defaultProbs: [3, 3, 3],
	},
	MIS_T3: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MissileWeapon',
		classes: [
			p('ThrowingSpear', ITEM_IDS.throwingSpear),
			p('Kunai', ITEM_IDS.kunai),
			p('Bolas', ITEM_IDS.bolas),
		],
		defaultProbs: [3, 3, 3],
	},
	MIS_T4: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MissileWeapon',
		classes: [
			p('Javelin', ITEM_IDS.javelin),
			p('Tomahawk', ITEM_IDS.tomahawk),
			p('HeavyBoomerang', ITEM_IDS.heavyBoomerang),
		],
		defaultProbs: [3, 3, 3],
	},
	MIS_T5: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'MissileWeapon',
		classes: [
			p('Trident', ITEM_IDS.trident),
			p('ThrowingHammer', ITEM_IDS.throwingHammer),
			p('ForceCube', ITEM_IDS.forceCube),
		],
		defaultProbs: [3, 3, 3],
	},
	WAND: {
		firstProb: 1,
		secondProb: 1,
		superClass: 'Wand',
		classes: [
			p('WandOfMagicMissile', ITEM_IDS.wandOfMagicMissile),
			p('WandOfLightning', ITEM_IDS.wandOfLightning),
			p('WandOfDisintegration', ITEM_IDS.wandOfDisintegration),
			p('WandOfFireblast', ITEM_IDS.wandOfFireblast),
			p('WandOfCorrosion', ITEM_IDS.wandOfCorrosion),
			p('WandOfBlastWave', ITEM_IDS.wandOfBlastWave),
			p('WandOfLivingEarth', ITEM_IDS.wandOfLivingEarth),
			p('WandOfFrost', ITEM_IDS.wandOfFrost),
			p('WandOfPrismaticLight', ITEM_IDS.wandOfPrismaticLight),
			p('WandOfWarding', ITEM_IDS.wandOfWarding),
			p('WandOfTransfusion', ITEM_IDS.wandOfTransfusion),
			p('WandOfCorruption', ITEM_IDS.wandOfCorruption),
			p('WandOfRegrowth', ITEM_IDS.wandOfRegrowth),
		],
		defaultProbs: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
	},
	RING: {
		firstProb: 1,
		secondProb: 0,
		superClass: 'Ring',
		classes: [
			p('RingOfAccuracy', ITEM_IDS.ringOfAccuracy),
			p('RingOfArcana', ITEM_IDS.ringOfArcana),
			p('RingOfElements', ITEM_IDS.ringOfElements),
			p('RingOfEnergy', ITEM_IDS.ringOfEnergy),
			p('RingOfEvasion', ITEM_IDS.ringOfEvasion),
			p('RingOfForce', ITEM_IDS.ringOfForce),
			p('RingOfFuror', ITEM_IDS.ringOfFuror),
			p('RingOfHaste', ITEM_IDS.ringOfHaste),
			p('RingOfMight', ITEM_IDS.ringOfMight),
			p('RingOfSharpshooting', ITEM_IDS.ringOfSharpshooting),
			p('RingOfTenacity', ITEM_IDS.ringOfTenacity),
			p('RingOfWealth', ITEM_IDS.ringOfWealth),
		],
		defaultProbs: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
	},
	ARTIFACT: {
		firstProb: 0,
		secondProb: 1,
		superClass: 'Artifact',
		classes: [
			p('AlchemistsToolkit', ITEM_IDS.alchemistsToolkit),
			p('ChaliceOfBlood', ITEM_IDS.chaliceOfBlood),
			p('CloakOfShadows', ITEM_IDS.cloakOfShadows),
			p('DriedRose', ITEM_IDS.driedRose),
			p('EtherealChains', ITEM_IDS.etherealChains),
			p('HolyTome', ITEM_IDS.holyTome),
			p('HornOfPlenty', ITEM_IDS.hornOfPlenty),
			p('MasterThievesArmband', ITEM_IDS.masterThievesArmband),
			p('SandalsOfNature', ITEM_IDS.sandalsOfNature),
			p('SkeletonKey', ITEM_IDS.skeletonKey),
			p('TalismanOfForesight', ITEM_IDS.talismanOfForesight),
			p('TimekeepersHourglass', ITEM_IDS.timekeepersHourglass),
			p('UnstableSpellbook', ITEM_IDS.unstableSpellbook),
		],
		defaultProbs: [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1],
	},
	FOOD: {
		firstProb: 0,
		secondProb: 0,
		superClass: 'Food',
		classes: [
			p('Food', ITEM_IDS.food),
			p('Pasty', ITEM_IDS.pasty),
			p('MysteryMeat', ITEM_IDS.mysteryMeat),
		],
		defaultProbs: [4, 1, 0],
	},
	POTION: {
		firstProb: 8,
		secondProb: 8,
		superClass: 'Potion',
		classes: [
			p('PotionOfStrength', ITEM_IDS.potionOfStrength),
			p('PotionOfHealing', ITEM_IDS.potionOfHealing),
			p('PotionOfMindVision', ITEM_IDS.potionOfMindVision),
			p('PotionOfFrost', ITEM_IDS.potionOfFrost),
			p('PotionOfLiquidFlame', ITEM_IDS.potionOfLiquidFlame),
			p('PotionOfToxicGas', ITEM_IDS.potionOfToxicGas),
			p('PotionOfHaste', ITEM_IDS.potionOfHaste),
			p('PotionOfInvisibility', ITEM_IDS.potionOfInvisibility),
			p('PotionOfLevitation', ITEM_IDS.potionOfLevitation),
			p('PotionOfParalyticGas', ITEM_IDS.potionOfParalyticGas),
			p('PotionOfPurity', ITEM_IDS.potionOfPurity),
			p('PotionOfExperience', ITEM_IDS.potionOfExperience),
		],
		defaultProbs: [0, 3, 2, 1, 2, 1, 1, 1, 1, 1, 1, 1],
		defaultProbs2: [0, 3, 2, 2, 1, 2, 1, 1, 1, 1, 1, 0],
	},
	SEED: {
		firstProb: 1,
		secondProb: 1,
		superClass: 'Plant.Seed',
		classes: [
			p('Rotberry.Seed', ITEM_IDS.rotberrySeed),
			p('Sungrass.Seed', ITEM_IDS.sungrassSeed),
			p('Fadeleaf.Seed', ITEM_IDS.fadeleafSeed),
			p('Icecap.Seed', ITEM_IDS.icecapSeed),
			p('Firebloom.Seed', ITEM_IDS.firebloomSeed),
			p('Sorrowmoss.Seed', ITEM_IDS.sorrowmossSeed),
			p('Swiftthistle.Seed', ITEM_IDS.swiftthistleSeed),
			p('Blindweed.Seed', ITEM_IDS.blindweedSeed),
			p('Stormvine.Seed', ITEM_IDS.stormvineSeed),
			p('Earthroot.Seed', ITEM_IDS.earthrootSeed),
			p('Mageroyal.Seed', ITEM_IDS.mageroyalSeed),
			p('Starflower.Seed', ITEM_IDS.starflowerSeed),
		],
		defaultProbs: [0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1],
	},
	SCROLL: {
		firstProb: 8,
		secondProb: 8,
		superClass: 'Scroll',
		classes: [
			p('ScrollOfUpgrade', ITEM_IDS.scrollOfUpgrade),
			p('ScrollOfIdentify', ITEM_IDS.scrollOfIdentify),
			p('ScrollOfRemoveCurse', ITEM_IDS.scrollOfRemoveCurse),
			p('ScrollOfMirrorImage', ITEM_IDS.scrollOfMirrorImage),
			p('ScrollOfRecharging', ITEM_IDS.scrollOfRecharging),
			p('ScrollOfTeleportation', ITEM_IDS.scrollOfTeleportation),
			p('ScrollOfLullaby', ITEM_IDS.scrollOfLullaby),
			p('ScrollOfMagicMapping', ITEM_IDS.scrollOfMagicMapping),
			p('ScrollOfRage', ITEM_IDS.scrollOfRage),
			p('ScrollOfRetribution', ITEM_IDS.scrollOfRetribution),
			p('ScrollOfTerror', ITEM_IDS.scrollOfTerror),
			p('ScrollOfTransmutation', ITEM_IDS.scrollOfTransmutation),
		],
		defaultProbs: [0, 3, 2, 1, 2, 1, 1, 1, 1, 1, 1, 1],
		defaultProbs2: [0, 3, 2, 2, 1, 2, 1, 1, 1, 1, 1, 0],
	},
	STONE: {
		firstProb: 1,
		secondProb: 1,
		superClass: 'Runestone',
		classes: [
			p('StoneOfEnchantment', ITEM_IDS.stoneOfEnchantment),
			p('StoneOfIntuition', ITEM_IDS.stoneOfIntuition),
			p('StoneOfDetectMagic', ITEM_IDS.stoneOfDetectMagic),
			p('StoneOfFlock', ITEM_IDS.stoneOfFlock),
			p('StoneOfShock', ITEM_IDS.stoneOfShock),
			p('StoneOfBlink', ITEM_IDS.stoneOfBlink),
			p('StoneOfDeepSleep', ITEM_IDS.stoneOfDeepSleep),
			p('StoneOfClairvoyance', ITEM_IDS.stoneOfClairvoyance),
			p('StoneOfAggression', ITEM_IDS.stoneOfAggression),
			p('StoneOfBlast', ITEM_IDS.stoneOfBlast),
			p('StoneOfFear', ITEM_IDS.stoneOfFear),
			p('StoneOfAugmentation', ITEM_IDS.stoneOfAugmentation),
		],
		defaultProbs: [0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 0],
	},
	GOLD: {
		firstProb: 10,
		secondProb: 10,
		superClass: 'Gold',
		classes: [p('Gold', GOLD_ITEM_ID)],
		defaultProbs: null,
		fixedProbs: [1],
	},
})

function tierOfCategory(category: GeneratorCategory): number | null {
	const weapon = /^WEP_T([1-5])$/.exec(category)
	if (weapon) return Number(weapon[1])
	const missile = /^MIS_T([1-5])$/.exec(category)
	if (missile) return Number(missile[1])
	return null
}

function orderGroupsFor(chain: readonly string[]): readonly string[] {
	const groups: string[] = []
	for (const list of Object.values(SUB_ORDERINGS)) {
		for (const group of list) {
			if (chain.includes(group)) groups.push(group)
		}
	}
	return Object.freeze(groups)
}

function buildClassInfo(
	raw: RawClass,
	category: GeneratorCategory | null,
	tier: number | null,
	chain: readonly string[],
	role: GeneratorClassInfo['role'],
): GeneratorClassInfo {
	const [upstreamClass, contentId, suggestedContentId] = raw
	return Object.freeze({
		upstreamClass,
		contentId,
		suggestedContentId,
		category,
		tier,
		superTypes: Object.freeze(chain.slice(1)),
		orderGroups: orderGroupsFor(chain),
		role,
	})
}

function buildCategory(name: GeneratorCategory, raw: RawCategory): GeneratorCategoryInfo {
	const tier = tierOfCategory(name)
	const classes = raw.classes.map(entry =>
		buildClassInfo(entry, name, tier, [entry[0], ...(SUPER_CHAINS[raw.superClass] ?? [raw.superClass, 'Item'])], 'category'),
	)
	const defaultProbs = raw.defaultProbs === null ? null : checkedNumbers(raw.defaultProbs)
	const defaultProbs2 = raw.defaultProbs2 == null ? null : checkedNumbers(raw.defaultProbs2)
	let defaultProbsTotal: readonly number[] | null = null
	if (defaultProbs !== null && defaultProbs2 !== null) {
		const total: number[] = []
		for (let i = 0; i < defaultProbs.length; i++) {
			total.push(f32(defaultProbs[i]! + defaultProbs2[i]!))
		}
		defaultProbsTotal = Object.freeze(total)
	}
	if (defaultProbs !== null && defaultProbs.length !== classes.length) {
		throw new Error(`Generator category ${name} deck/classes length mismatch`)
	}
	if (defaultProbs2 !== null && defaultProbs2.length !== classes.length) {
		throw new Error(`Generator category ${name} second deck/classes length mismatch`)
	}
	const fixedSource = raw.fixedProbs === undefined ? [] : raw.fixedProbs
	const fixedProbs = checkedNumbers(fixedSource)
	// `fixedProbs` (upstream `Category.probs`) only drives non-deck categories.
	if (defaultProbs === null && fixedProbs.length !== classes.length) {
		throw new Error(`Generator category ${name} fixed probs/classes length mismatch`)
	}
	return Object.freeze({
		name,
		firstProb: raw.firstProb,
		secondProb: raw.secondProb,
		defaultCatProb: f32(raw.firstProb + raw.secondProb),
		superClass: raw.superClass,
		classes: Object.freeze(classes),
		defaultProbs,
		defaultProbs2,
		defaultProbsTotal,
		fixedProbs,
	})
}

export const GENERATOR_CATEGORIES: Readonly<Record<GeneratorCategory, GeneratorCategoryInfo>> =
	Object.freeze(
		Object.fromEntries(
			GENERATOR_CATEGORY_ORDER.map(name => [name, buildCategory(name, CATEGORY_RAW[name])]),
		) as Record<GeneratorCategory, GeneratorCategoryInfo>,
	)

/* -------------------------------------------------------------------------- */
/* Exotic conversion and extra classes                                        */
/* -------------------------------------------------------------------------- */

interface ExtraClassRaw {
	readonly upstreamClass: string
	readonly chain: readonly string[]
	readonly contentId: ContentId | null
	readonly suggestedContentId: string | null
	readonly role: 'exotic' | 'ordering'
}

const EXOTIC_POTION_TARGETS: Readonly<Record<string, { target: string; contentId: ContentId | null; suggested: string }>> =
	Object.freeze({
		PotionOfStrength: { target: 'PotionOfMastery', contentId: ITEM_IDS.potionOfMastery, suggested: 'item:potion-of-mastery' },
		PotionOfHealing: { target: 'PotionOfShielding', contentId: ITEM_IDS.potionOfShielding, suggested: 'item:potion-of-shielding' },
		PotionOfMindVision: { target: 'PotionOfMagicalSight', contentId: ITEM_IDS.potionOfMagicalSight, suggested: 'item:potion-of-magical-sight' },
		PotionOfFrost: { target: 'PotionOfSnapFreeze', contentId: ITEM_IDS.potionOfSnapFreeze, suggested: 'item:potion-of-snap-freeze' },
		PotionOfLiquidFlame: { target: 'PotionOfDragonsBreath', contentId: ITEM_IDS.potionOfDragonsBreath, suggested: 'item:potion-of-dragons-breath' },
		PotionOfToxicGas: { target: 'PotionOfCorrosiveGas', contentId: ITEM_IDS.potionOfCorrosiveGas, suggested: 'item:potion-of-corrosive-gas' },
		PotionOfHaste: { target: 'PotionOfStamina', contentId: ITEM_IDS.potionOfStamina, suggested: 'item:potion-of-stamina' },
		PotionOfInvisibility: { target: 'PotionOfShroudingFog', contentId: ITEM_IDS.potionOfShroudingFog, suggested: 'item:potion-of-shrouding-fog' },
		PotionOfLevitation: { target: 'PotionOfStormClouds', contentId: ITEM_IDS.potionOfStormClouds, suggested: 'item:potion-of-storm-clouds' },
		PotionOfParalyticGas: { target: 'PotionOfEarthenArmor', contentId: ITEM_IDS.potionOfEarthenArmor, suggested: 'item:potion-of-earthen-armor' },
		PotionOfPurity: { target: 'PotionOfCleansing', contentId: ITEM_IDS.potionOfCleansing, suggested: 'item:potion-of-cleansing' },
		PotionOfExperience: { target: 'PotionOfDivineInspiration', contentId: ITEM_IDS.potionOfDivineInspiration, suggested: 'item:potion-of-divine-inspiration' },
	})

const EXOTIC_SCROLL_TARGETS: Readonly<Record<string, { target: string; contentId: ContentId | null; suggested: string }>> =
	Object.freeze({
		ScrollOfUpgrade: { target: 'ScrollOfEnchantment', contentId: ITEM_IDS.scrollOfEnchantment, suggested: 'item:scroll-of-enchantment' },
		ScrollOfIdentify: { target: 'ScrollOfDivination', contentId: ITEM_IDS.scrollOfDivination, suggested: 'item:scroll-of-divination' },
		ScrollOfRemoveCurse: { target: 'ScrollOfAntiMagic', contentId: ITEM_IDS.scrollOfAntimagic, suggested: 'item:scroll-of-antimagic' },
		ScrollOfMirrorImage: { target: 'ScrollOfPrismaticImage', contentId: ITEM_IDS.scrollOfPrismaticImage, suggested: 'item:scroll-of-prismatic-image' },
		ScrollOfRecharging: { target: 'ScrollOfMysticalEnergy', contentId: ITEM_IDS.scrollOfMysticalEnergy, suggested: 'item:scroll-of-mystical-energy' },
		ScrollOfTeleportation: { target: 'ScrollOfPassage', contentId: ITEM_IDS.scrollOfPassage, suggested: 'item:scroll-of-passage' },
		ScrollOfLullaby: { target: 'ScrollOfSirensSong', contentId: ITEM_IDS.scrollOfSirensSong, suggested: 'item:scroll-of-sirens-song' },
		ScrollOfMagicMapping: { target: 'ScrollOfForesight', contentId: ITEM_IDS.scrollOfForesight, suggested: 'item:scroll-of-foresight' },
		ScrollOfRage: { target: 'ScrollOfChallenge', contentId: ITEM_IDS.scrollOfChallenge, suggested: 'item:scroll-of-challenge' },
		ScrollOfRetribution: { target: 'ScrollOfPsionicBlast', contentId: ITEM_IDS.scrollOfPsionicBlast, suggested: 'item:scroll-of-psionic-blast' },
		ScrollOfTerror: { target: 'ScrollOfDread', contentId: ITEM_IDS.scrollOfDread, suggested: 'item:scroll-of-dread' },
		ScrollOfTransmutation: { target: 'ScrollOfMetamorphosis', contentId: ITEM_IDS.scrollOfMetamorphosis, suggested: 'item:scroll-of-metamorphosis' },
	})

/**
 * ExoticPotion.regToExo / ExoticScroll.regToExo lookup by regular upstream
 * class name. Returns the converted class when a mapping exists.
 */
export function exoticConversionTarget(
  upstreamClass: string,
): { readonly upstreamClass: string; readonly contentId: ContentId } | null {
  const entry = EXOTIC_POTION_TARGETS[upstreamClass] ?? EXOTIC_SCROLL_TARGETS[upstreamClass]
  if (!entry || !entry.contentId) return null
  return { upstreamClass: entry.target, contentId: entry.contentId }
}

const EXTRA_CLASSES_RAW: readonly ExtraClassRaw[] = Object.freeze([
	...Object.values(EXOTIC_POTION_TARGETS).map(entry => ({
		upstreamClass: entry.target,
		chain: [entry.target, 'ExoticPotion', 'Potion', 'Item'],
		contentId: entry.contentId,
		suggestedContentId: entry.suggested,
		role: 'exotic' as const,
	})),
	...Object.values(EXOTIC_SCROLL_TARGETS).map(entry => ({
		upstreamClass: entry.target,
		chain: [entry.target, 'ExoticScroll', 'Scroll', 'Item'],
		contentId: entry.contentId,
		suggestedContentId: entry.suggested,
		role: 'exotic' as const,
	})),
	{
		upstreamClass: 'Waterskin',
		chain: ['Waterskin', 'Item'],
		contentId: ITEM_IDS.waterskin,
		suggestedContentId: null,
		role: 'ordering' as const,
	},
	{
		upstreamClass: 'Bomb',
		chain: ['Bomb', 'Item'],
		contentId: ITEM_IDS.bomb,
		suggestedContentId: null,
		role: 'ordering' as const,
	},
	{
		// Reachable as a `Bomb.random()` result, and `DoubleBomb` inherits that
		// random() obligation; modelled so Category.order can place it.
		upstreamClass: 'DoubleBomb',
		chain: ['DoubleBomb', 'Bomb', 'Item'],
		contentId: ITEM_IDS.doubleBomb,
		suggestedContentId: null,
		role: 'ordering' as const,
	},
	{
		upstreamClass: 'TrinketCatalyst',
		chain: ['TrinketCatalyst', 'Item'],
		contentId: ITEM_IDS.trinketCatalyst,
		suggestedContentId: null,
		role: 'ordering' as const,
	},
	{
		upstreamClass: 'ArcaneResin',
		chain: ['ArcaneResin', 'Item'],
		contentId: ITEM_IDS.arcaneResin,
		suggestedContentId: null,
		role: 'ordering' as const,
	},
	{
		upstreamClass: 'LiquidMetal',
		chain: ['LiquidMetal', 'Item'],
		contentId: ITEM_IDS.liquidMetal,
		suggestedContentId: null,
		role: 'ordering' as const,
	},
])

const EXTRA_CLASSES: readonly GeneratorClassInfo[] = Object.freeze(
	EXTRA_CLASSES_RAW.map(raw =>
		Object.freeze({
			upstreamClass: raw.upstreamClass,
			contentId: raw.contentId,
			suggestedContentId: raw.suggestedContentId,
			category: null,
			tier: null,
			superTypes: Object.freeze(raw.chain.slice(1)),
			orderGroups: orderGroupsFor(raw.chain),
			role: raw.role,
		}),
	),
)

const ALL_CLASS_INFOS: readonly GeneratorClassInfo[] = Object.freeze([
	...GENERATOR_CATEGORY_ORDER.flatMap(category => GENERATOR_CATEGORIES[category].classes),
	...EXTRA_CLASSES,
])

/**
 * Every class a run can ask this module to instantiate: all deck/category
 * classes plus exotic conversion targets and the ordering-only extras
 * (Waterskin/Bomb/DoubleBomb/TrinketCatalyst/ArcaneResin/LiquidMetal). Use this
 * to enumerate `classFactories` when wiring the engine's item factory.
 */
export const GENERATOR_ITEM_CLASSES: readonly GeneratorClassInfo[] = ALL_CLASS_INFOS

const CLASS_INDEX: ReadonlyMap<string, GeneratorClassInfo> = new Map(
	ALL_CLASS_INFOS.map(info => [info.upstreamClass, info]),
)

export interface GeneratorExoticConversion {
	readonly target: string
	readonly targetContentId: ContentId | null
}

/**
 * `ExoticPotion.regToExo` + `ExoticScroll.regToExo` reduced to Generator ability
 * classes. Existence of the mapping (not the trinket chance) determines whether
 * a `Float()` is drawn.
 */
export const GENERATOR_EXOTIC_CONVERSIONS: Readonly<Record<string, GeneratorExoticConversion>> =
	Object.freeze(
		Object.fromEntries(
			[...Object.entries(EXOTIC_POTION_TARGETS), ...Object.entries(EXOTIC_SCROLL_TARGETS)].map(
				([source, entry]) => [
					source,
					Object.freeze({ target: entry.target, targetContentId: entry.contentId }),
				],
			),
		),
	)

/**
 * Upstream Generator classes whose content id is not registered in
 * content-ids.ts. The suggested ids are NOT registered and must not be treated
 * as available content until content.ts/content-ids.ts adds them.
 */
export const GENERATOR_CONTENT_GAPS: readonly GeneratorContentGap[] = Object.freeze(
	ALL_CLASS_INFOS.filter(info => info.contentId === null).map(info =>
		Object.freeze({
			upstreamClass: info.upstreamClass,
			category: info.category,
			role: info.role,
			suggestedContentId: info.suggestedContentId ?? `item:${info.upstreamClass}`,
			note: 'content-ids.ts has no ITEM_IDS entry; factory may still model the upstream class, but content.ts cannot instantiate it',
		}),
	),
)

/* -------------------------------------------------------------------------- */
/* Item random() profiles (factory obligations)                               */
/* -------------------------------------------------------------------------- */

export type ItemRandomProfileName =
	| 'none'
	| 'gold'
	| 'ring'
	| 'wand'
	| 'artifact'
	| 'weapon'
	| 'armor'
	| 'missile'
	| 'bomb'
	| 'unknown'

export interface ItemRandomProfile {
	readonly name: ItemRandomProfileName
	readonly draws: readonly string[]
	readonly note: string
}

const ITEM_RANDOM_PROFILE_DEFS: Readonly<Record<ItemRandomProfileName, ItemRandomProfile>> = Object.freeze({
	none: Object.freeze({
		name: 'none',
		draws: Object.freeze([]),
		note: 'Item.random() returns this and consumes no RNG.',
	}),
	gold: Object.freeze({
		name: 'gold',
		draws: Object.freeze(['IntRange(30 + depth*10, 60 + depth*20)']),
		note: 'Gold.random(): quantity only. Use request.depth; `IntRange(min,max)` is `min + Int(max-min+1)`, so the minimal GeneratorRandom surface is enough.',
	}),
	ring: Object.freeze({
		name: 'ring',
		draws: Object.freeze([
			'Int(3)',
			'Int(5) when the first Int(3) == 0',
			'Float() for the 30% curse roll',
		]),
		note: 'Ring.random(): +0/+1/+2 level roll then cursed = Float() < 0.3f.',
	}),
	wand: Object.freeze({
		name: 'wand',
		draws: Object.freeze([
			'Int(3)',
			'Int(5) when the first Int(3) == 0',
			'Float() for the 30% curse roll',
		]),
		note: 'Wand.random(): level roll, curCharges += n, then cursed = Float() < 0.3f.',
	}),
	artifact: Object.freeze({
		name: 'artifact',
		draws: Object.freeze(['Float() for the 30% curse roll']),
		note: 'Artifact.random(): always +0; cursed = Float() < 0.3f.',
	}),
	weapon: Object.freeze({
		name: 'weapon',
		draws: Object.freeze([
			'Int(4)',
			'Int(5) when the first Int(4) == 0',
			'Long() on the outer stream',
			'pushGenerator(that long)',
			'Float() effect roll inside the pushed generator',
			'Enchantment.randomCurse() -> Int(element) when cursed (pushed)',
			'Enchantment.random() -> Float(chances) + Int(element) when enchanted (pushed)',
			'popGenerator()',
		]),
		note: 'Weapon.random(): 75/20/5 level; curse = Float() < 0.3f*ParchmentScrap.curseChanceMultiplier(), else enchant = Float() >= 1f - 0.1f*enchantChanceMultiplier(). Both multiplier reads need TrinketState. The enchant/glyph selection draws happen inside the pushed generator; the factory must replay them, not just the effect Float.',
	}),
	armor: Object.freeze({
		name: 'armor',
		draws: Object.freeze([
			'Int(4)',
			'Int(5) when the first Int(4) == 0',
			'Long() on the outer stream',
			'pushGenerator(that long)',
			'Float() effect roll inside the pushed generator',
			'Glyph.randomCurse() -> Int(element) when cursed (pushed)',
			'Glyph.random() -> Float(chances) + Int(element) when inscribed (pushed)',
			'popGenerator()',
		]),
		note: 'Armor.random(): 75/20/5 level; curse = Float() < 0.3f*ParchmentScrap.curseChanceMultiplier(), else glyph = Float() >= 1f - 0.15f*enchantChanceMultiplier(). Multipliers and Glyph tables are outside this module; the factory must replay selection draws inside the pushed generator.',
	}),
	missile: Object.freeze({
		name: 'missile',
		draws: Object.freeze([
			'Int(4)',
			'Int(5) when the first Int(4) == 0',
			'Long() on the outer stream',
			'pushGenerator(that long)',
			'Float() effect roll inside the pushed generator',
			'Enchantment.randomCurse() -> Int(element) when cursed (pushed)',
			'Enchantment.random() -> Float(chances) + Int(element) when enchanted (pushed)',
			'popGenerator()',
		]),
		note: 'MissileWeapon.random(): 75/20/5 level; curse 30% or enchant 10%, both scaled by ParchmentScrap multipliers. Selection draws happen inside the pushed generator.',
	}),
	bomb: Object.freeze({
		name: 'bomb',
		draws: Object.freeze(['Int(4)']),
		note: 'Bomb.random(): Int(4); case 0 returns a new DoubleBomb, otherwise this. Use the factory class/content overrides for the DoubleBomb result.',
	}),
	unknown: Object.freeze({
		name: 'unknown',
		draws: Object.freeze([]),
		note: 'Class is not in the ported Generator/order tables; the injected factory owns its random() contract.',
	}),
})

/** Class -> profile for every class reachable from Generator plus order-only classes. */
export function itemRandomProfile(upstreamClass: string): ItemRandomProfile {
	const info = CLASS_INDEX.get(upstreamClass)
	if (!info) return ITEM_RANDOM_PROFILE_DEFS.unknown
	switch (info.category) {
		case 'GOLD': return ITEM_RANDOM_PROFILE_DEFS.gold
		case 'RING': return ITEM_RANDOM_PROFILE_DEFS.ring
		case 'WAND': return ITEM_RANDOM_PROFILE_DEFS.wand
		case 'ARTIFACT': return ITEM_RANDOM_PROFILE_DEFS.artifact
		case 'ARMOR': return ITEM_RANDOM_PROFILE_DEFS.armor
		case 'WEAPON':
		case 'WEP_T1':
		case 'WEP_T2':
		case 'WEP_T3':
		case 'WEP_T4':
		case 'WEP_T5':
			return ITEM_RANDOM_PROFILE_DEFS.weapon
		case 'MISSILE':
		case 'MIS_T1':
		case 'MIS_T2':
		case 'MIS_T3':
		case 'MIS_T4':
		case 'MIS_T5':
			return ITEM_RANDOM_PROFILE_DEFS.missile
		default:
			// DoubleBomb inherits Bomb.random() (Int(4)) when instantiated directly.
			if (upstreamClass === 'Bomb' || upstreamClass === 'DoubleBomb') {
				return ITEM_RANDOM_PROFILE_DEFS.bomb
			}
			return ITEM_RANDOM_PROFILE_DEFS.none
	}
}

/* -------------------------------------------------------------------------- */
/* Category.order                                                             */
/* -------------------------------------------------------------------------- */

function isInstanceOf(info: GeneratorClassInfo, type: string): boolean {
	return info.upstreamClass === type || info.superTypes.includes(type)
}

/**
 * Port of `Generator.Category.order(Item)`. Known classes use the modeled
 * upstream hierarchy. Unknown classes fall back to
 * `Short.MAX_VALUE + item.image()`, so `imageIndex` is required for them (this
 * module does not own sprite indices). Upstream's "last match wins" behavior
 * (e.g. every melee weapon resolves to the WEP_T5 category bucket) is kept.
 */
export function generatorCategoryOrder(upstreamClass: string, imageIndex?: number): number {
	const info = CLASS_INDEX.get(upstreamClass)
	if (!info) {
		if (imageIndex === undefined) {
			throw new ItemGeneratorError(
				'unknown-order-class',
				`${upstreamClass} is not in the modeled Generator hierarchy; pass its upstream image index`,
			)
		}
		return SHORT_MAX + imageIndex
	}
	let catResult = -1
	let subResult = 0
	for (let i = 0; i < GENERATOR_CATEGORY_ORDER.length; i++) {
		const cat = GENERATOR_CATEGORIES[GENERATOR_CATEGORY_ORDER[i]!]
		const groups = SUB_ORDERINGS[cat.superClass]
		if (groups !== undefined) {
			for (let j = 0; j < groups.length; j++) {
				if (info.orderGroups.includes(groups[j]!)) {
					catResult = i
					subResult = j
				}
			}
		} else if (isInstanceOf(info, cat.superClass)) {
			catResult = i
			subResult = 0
		}
	}
	if (catResult !== -1) return catResult * 100 + subResult
	if (imageIndex === undefined) {
		throw new ItemGeneratorError(
			'unknown-order-class',
			`${upstreamClass} has no Generator category; pass its upstream image index`,
		)
	}
	return SHORT_MAX + imageIndex
}

/* -------------------------------------------------------------------------- */
/* State parsing                                                              */
/* -------------------------------------------------------------------------- */

interface ParsedCategoryState {
	readonly probs: readonly number[]
	readonly using2ndProbs: boolean
	readonly seed: bigint | null
	readonly dropped: number
}

interface ParsedGeneratorState {
	readonly firstDeck: boolean
	readonly generalProbs: readonly number[]
	readonly categories: ReadonlyMap<GeneratorCategory, ParsedCategoryState>
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseJavaLong(value: unknown, label: string): bigint {
	if (typeof value !== 'string' || !/^[+-]?[0-9]+$/.test(value)) {
		throw new ItemGeneratorError('invalid-state', `${label} must be a decimal Java long string`)
	}
	const parsed = BigInt(value)
	if (parsed < LONG_MIN || parsed > LONG_MAX) {
		throw new ItemGeneratorError('invalid-state', `${label} is outside the Java signed 64-bit range`)
	}
	return parsed
}

function parseState(input: ItemGeneratorState | string): ParsedGeneratorState {
	let value: unknown = input
	if (typeof input === 'string') {
		try {
			value = JSON.parse(input)
		} catch {
			throw new ItemGeneratorError('invalid-state', 'Generator state is not valid JSON')
		}
	}
	if (!isRecord(value)) {
		throw new ItemGeneratorError('invalid-state', 'Generator state must be an object')
	}
	if (value.schema !== ITEM_GENERATOR_SCHEMA || value.version !== ITEM_GENERATOR_VERSION) {
		throw new ItemGeneratorError('invalid-state', 'Unsupported Generator state schema/version')
	}
	if (typeof value.firstDeck !== 'boolean') {
		throw new ItemGeneratorError('invalid-state', 'Generator state firstDeck must be a boolean')
	}
	if (!Array.isArray(value.generalProbs)) {
		throw new ItemGeneratorError('invalid-state', 'Generator state generalProbs must be an array')
	}
	const generalProbs = checkedNumbers(value.generalProbs as number[])

	if (!isRecord(value.categories)) {
		throw new ItemGeneratorError('invalid-state', 'Generator state categories must be an object')
	}
	const categories = new Map<GeneratorCategory, ParsedCategoryState>()
	for (const [key, rawEntry] of Object.entries(value.categories)) {
		if (!(GENERATOR_CATEGORY_ORDER as readonly string[]).includes(key)) {
			throw new ItemGeneratorError('invalid-state', `Unknown Generator category in state: ${key}`)
		}
		const category = key as GeneratorCategory
		if (!isRecord(rawEntry)) {
			throw new ItemGeneratorError('invalid-state', `Generator category ${key} state must be an object`)
		}
		if (!Array.isArray(rawEntry.probs)) {
			throw new ItemGeneratorError('invalid-state', `Generator category ${key} probs must be an array`)
		}
		const probs = checkedNumbers(rawEntry.probs as number[])
		let using2ndProbs = false
		if (rawEntry.using2ndProbs !== undefined && typeof rawEntry.using2ndProbs !== 'boolean') {
			throw new ItemGeneratorError('invalid-state', `Generator category ${key} using2ndProbs must be a boolean`)
		}
		if (typeof rawEntry.using2ndProbs === 'boolean') using2ndProbs = rawEntry.using2ndProbs
		let seed: bigint | null = null
		let dropped = 0
		if (rawEntry.seed !== undefined && rawEntry.seed !== null) {
			seed = parseJavaLong(rawEntry.seed, `Generator category ${key} seed`)
			if (rawEntry.dropped !== undefined) {
				if (!Number.isSafeInteger(rawEntry.dropped) || (rawEntry.dropped as number) < 0) {
					throw new ItemGeneratorError('invalid-state', `Generator category ${key} dropped must be a non-negative integer`)
				}
				dropped = rawEntry.dropped as number
			}
		} else if (rawEntry.dropped !== undefined) {
			throw new ItemGeneratorError('invalid-state', `Generator category ${key} dropped requires seed`)
		}
		if (category === 'ARTIFACT') {
			const defaultLength = GENERATOR_CATEGORIES.ARTIFACT.defaultProbs!.length
			if (probs.length > defaultLength) {
				throw new ItemGeneratorError(
					'invalid-state',
					`Generator category ARTIFACT legacy probs length ${probs.length} exceeds ${defaultLength}`,
				)
			}
		}
		categories.set(category, Object.freeze({ probs, using2ndProbs, seed, dropped }))
	}
	return Object.freeze({ firstDeck: value.firstDeck, generalProbs, categories })
}

/* -------------------------------------------------------------------------- */
/* Runtime generator                                                          */
/* -------------------------------------------------------------------------- */

interface MutableCategoryState {
	probs: number[]
	using2ndProbs: boolean
	seed: bigint | null
	dropped: number
}

function initialCategoryState(def: GeneratorCategoryInfo): MutableCategoryState {
	return {
		probs: [...(def.defaultProbs ?? def.fixedProbs)],
		using2ndProbs: false,
		seed: null,
		dropped: 0,
	}
}

export class ItemGenerator<TItem = unknown> {
	readonly rng: GeneratorRandom
	private currentDepth: number
	private currentExoticCrystalsLevel: number
	private readonly missingFactory: 'record' | 'throw'
	private readonly itemFactory: GeneratorItemFactory<TItem> | undefined
	private readonly classFactories: Readonly<Record<string, GeneratorItemFactory<TItem>>>
	private readonly categories = {} as Record<GeneratorCategory, MutableCategoryState>
	private readonly defaultCatProbs: number[] = new Array(GENERATOR_CATEGORY_ORDER.length).fill(0)
	private readonly categoryProbs: number[] = new Array(GENERATOR_CATEGORY_ORDER.length).fill(0)
	private usingFirstDeck = false
	private readonly gapLog: GeneratorGap[] = []

	constructor(options: ItemGeneratorOptions<TItem>) {
		if (!options || typeof options !== 'object') {
			throw new ItemGeneratorError('invalid-option', 'ItemGenerator options are required')
		}
		if (!options.rng || typeof options.rng !== 'object') {
			throw new ItemGeneratorError('invalid-option', 'ItemGenerator requires an explicit rng')
		}
		const depth = options.depth ?? 1
		if (!Number.isSafeInteger(depth) || depth < 0) {
			throw new ItemGeneratorError('invalid-option', 'depth must be a non-negative integer')
		}
		const exoticLevel = options.exoticCrystalsLevel ?? -1
		if (!Number.isSafeInteger(exoticLevel) || exoticLevel < -1) {
			throw new ItemGeneratorError('invalid-option', 'exoticCrystalsLevel must be -1 or a non-negative integer')
		}
		const missingFactory = options.missingFactory ?? 'record'
		if (missingFactory !== 'record' && missingFactory !== 'throw') {
			throw new ItemGeneratorError('invalid-option', 'missingFactory must be record or throw')
		}
		this.rng = options.rng
		this.currentDepth = depth
		this.currentExoticCrystalsLevel = exoticLevel
		this.missingFactory = missingFactory
		this.itemFactory = options.itemFactory
		this.classFactories = options.classFactories ?? Object.freeze({})
		for (const category of GENERATOR_CATEGORY_ORDER) {
			this.categories[category] = initialCategoryState(GENERATOR_CATEGORIES[category])
		}
		// Upstream always performs this at `Dungeon.init`; there is no valid Generator
		// state before it, so construction is not a separate configuration surface.
		this.fullReset()
	}

	get firstDeck(): boolean {
		return this.usingFirstDeck
	}

	/** All gaps recorded since construction. Static content gaps are exported separately. */
	get gaps(): readonly GeneratorGap[] {
		return Object.freeze([...this.gapLog])
	}

	get dungeonDepth(): number {
		return this.currentDepth
	}

	/**
	 * Updates the `Dungeon.depth` this instance reads. Upstream is static and
	 * reads `Dungeon.depth` on every no-arg armor/weapon/missile draw; a web run
	 * keeps one Generator for the whole run, so the caller must sync depth after
	 * each descent. This never touches deck, seed or dropped state.
	 */
	setDepth(depth: number): void {
		if (!Number.isSafeInteger(depth) || depth < 0) {
			throw new ItemGeneratorError('invalid-option', 'depth must be a non-negative integer')
		}
		this.currentDepth = depth
	}

	/**
	 * Updates `ExoticCrystals.trinketLevel`; upstream reads it on every
	 * conversion, so equip/unequip must be synced without recreating the run's
	 * deck state. -1 means the trinket is absent. This never consumes RNG.
	 */
	setExoticCrystalsLevel(level: number): void {
		if (!Number.isSafeInteger(level) || level < -1) {
			throw new ItemGeneratorError('invalid-option', 'exoticCrystalsLevel must be -1 or a non-negative integer')
		}
		this.currentExoticCrystalsLevel = level
	}

	/**
	 * `Generator.fullReset()`: one deck choice, category probability reset, then
	 * one `Int(2)` per dual-deck category, `reset(cat)` (which flips that
	 * boolean again) and one `Long()` seed per deck category.
	 */
	fullReset(): void {
		this.usingFirstDeck = this.rng.Int(2) === 0
		this.generalReset()
		for (const category of GENERATOR_CATEGORY_ORDER) {
			const def = GENERATOR_CATEGORIES[category]
			const state = this.categories[category]
			state.using2ndProbs = def.defaultProbs2 !== null && this.rng.Int(2) === 0
			this.reset(category)
			if (def.defaultProbs !== null) {
				state.seed = this.rng.Long()
				state.dropped = 0
			}
		}
	}

	/** `Generator.generalReset()`: category weights from the current overall deck. */
	generalReset(): void {
		for (let i = 0; i < GENERATOR_CATEGORY_ORDER.length; i++) {
			const def = GENERATOR_CATEGORIES[GENERATOR_CATEGORY_ORDER[i]!]
			this.categoryProbs[i] = f32(this.usingFirstDeck ? def.firstProb : def.secondProb)
			this.defaultCatProbs[i] = def.defaultCatProb
		}
	}

	/** `Generator.reset(Category)`. Dual-deck categories flip deck here. */
	reset(category: GeneratorCategory): void {
		const def = GENERATOR_CATEGORIES[category]
		const state = this.categories[category]
		if (def.defaultProbs === null) return
		if (def.defaultProbs2 !== null) {
			state.using2ndProbs = !state.using2ndProbs
			state.probs = [...(state.using2ndProbs ? def.defaultProbs2 : def.defaultProbs)]
		} else {
			state.probs = [...def.defaultProbs]
		}
	}

	/** `Generator.random()`: overall category deck, then category/item generation. */
	random(): GeneratorItemResult<TItem>
	/** `Generator.random(Category)`. */
	random(category: GeneratorCategory): GeneratorItemResult<TItem>
	random(category?: GeneratorCategory): GeneratorItemResult<TItem> {
		if (category !== undefined) return this.drawCategory(category)
		// Upstream calls the `Random.chances(HashMap)` overload here; see mapChances.
		let index = this.mapChances(this.categoryProbs)
		if (index === -1) {
			this.usingFirstDeck = !this.usingFirstDeck
			this.generalReset()
			index = this.mapChances(this.categoryProbs)
			if (index === -1) {
				throw new ItemGeneratorError('invalid-deck-state', 'category deck reset produced no category')
			}
		}
		const chosen = GENERATOR_CATEGORY_ORDER[index]!
		this.categoryProbs[index] = f32(this.categoryProbs[index]! - 1)
		if (chosen === 'SEED') {
			// Upstream deliberately uses the default deck (no category seed/deck).
			return this.randomUsingDefaults(chosen)
		}
		return this.drawCategory(chosen)
	}

	/** `Generator.randomUsingDefaults()` with no category. */
	randomUsingDefaults(): GeneratorItemResult<TItem>
	/** `Generator.randomUsingDefaults(Category)`. */
	randomUsingDefaults(category: GeneratorCategory): GeneratorItemResult<TItem>
	randomUsingDefaults(category?: GeneratorCategory): GeneratorItemResult<TItem> {
		if (category === undefined) {
			const index = this.mapChances(this.defaultCatProbs)
			if (index === -1) {
				throw new ItemGeneratorError('invalid-deck-state', 'default category probabilities are empty')
			}
			return this.randomUsingDefaults(GENERATOR_CATEGORY_ORDER[index]!)
		}
		if (category === 'WEAPON') return this.randomWeapon(true)
		if (category === 'MISSILE') return this.randomMissile(true)
		const def = GENERATOR_CATEGORIES[category]
		if (def.defaultProbs === null || category === 'ARTIFACT') {
			return this.random(category)
		}
		if (def.defaultProbsTotal !== null) {
			const index = this.rng.chances(def.defaultProbsTotal)
			const entry = def.classes[index]
			if (!entry) {
				throw new ItemGeneratorError('invalid-deck-state', `${category} total deck returned index ${index}`)
			}
			return this.invokeFactory(entry, category, null, null)
		}
		const index = this.rng.chances(def.defaultProbs)
		const entry = def.classes[index]
		if (!entry) {
			throw new ItemGeneratorError('invalid-deck-state', `${category} default deck returned index ${index}`)
		}
		return this.invokeWithExotic(entry, category)
	}

	/** `Generator.random(Category)` body. */
	private drawCategory(category: GeneratorCategory): GeneratorItemResult<TItem> {
		const def = GENERATOR_CATEGORIES[category]
		const state = this.categories[category]
		switch (category) {
			case 'ARMOR':
				return this.randomArmor()
			case 'WEAPON':
				return this.randomWeapon()
			case 'MISSILE':
				return this.randomMissile()
			case 'ARTIFACT': {
				const artifact = this.randomArtifact()
				return artifact ?? this.randomUsingDefaults('RING')
			}
			default:
				break
		}

		const seeded = def.defaultProbs !== null && state.seed !== null
		if (seeded) {
			this.rng.pushGenerator(state.seed!)
			for (let i = 0; i < state.dropped; i++) this.rng.Long()
		}
		let index = this.rng.chances(state.probs)
		if (index === -1) {
			this.reset(category)
			index = this.rng.chances(state.probs)
			if (index === -1) {
				throw new ItemGeneratorError('invalid-deck-state', `${category} deck reset produced no item`)
			}
		}
		if (def.defaultProbs !== null) state.probs[index] = f32(state.probs[index]! - 1)
		const entry = def.classes[index]
		if (!entry) {
			throw new ItemGeneratorError('invalid-deck-state', `${category} deck returned index ${index}`)
		}
		if (seeded) {
			this.rng.popGenerator()
			state.dropped++
		}
		return this.invokeWithExotic(entry, category)
	}

	/** `Generator.random(Class)`: direct class factory, no deck state. */
	randomByClass(upstreamClass: string): GeneratorItemResult<TItem> {
		const info = CLASS_INDEX.get(upstreamClass)
		if (info) return this.invokeFactory(info, info.category, info.tier, null)
		return this.invokeUnknown(upstreamClass)
	}

	/** `Generator.randomArmor()` / `randomArmor(int floorSet)`. */
	randomArmor(): GeneratorItemResult<TItem>
	randomArmor(floorSet: number): GeneratorItemResult<TItem>
	randomArmor(floorSetInput?: number): GeneratorItemResult<TItem> {
		const floorSet = this.gateFloorSet(floorSetInput ?? Math.trunc(this.currentDepth / 5))
		const index = this.rng.chances(GENERATOR_FLOOR_SET_TIER_PROBS[floorSet]!)
		const entry = GENERATOR_CATEGORIES.ARMOR.classes[index]
		if (!entry) {
			throw new ItemGeneratorError('invalid-deck-state', `armor tier deck returned index ${index}`)
		}
		return this.invokeFactory(entry, 'ARMOR', null, null)
	}

	/** `Generator.randomWeapon()` overloads. */
	randomWeapon(): GeneratorItemResult<TItem>
	randomWeapon(floorSet: number): GeneratorItemResult<TItem>
	randomWeapon(useDefaults: boolean): GeneratorItemResult<TItem>
	randomWeapon(floorSet: number, useDefaults: boolean): GeneratorItemResult<TItem>
	randomWeapon(first?: number | boolean, second?: boolean): GeneratorItemResult<TItem> {
		let floorSetInput = Math.trunc(this.currentDepth / 5)
		let useDefaults = false
		if (typeof first === 'number') {
			floorSetInput = first
			useDefaults = second ?? false
		} else if (typeof first === 'boolean') {
			useDefaults = first
		}
		const floorSet = this.gateFloorSet(floorSetInput)
		const tierIndex = this.rng.chances(GENERATOR_FLOOR_SET_TIER_PROBS[floorSet]!)
		const tierCategory = GENERATOR_WEAPON_TIERS[tierIndex]
		if (!tierCategory) {
			throw new ItemGeneratorError('invalid-deck-state', `weapon tier deck returned index ${tierIndex}`)
		}
		return useDefaults ? this.randomUsingDefaults(tierCategory) : this.random(tierCategory)
	}

	/** `Generator.randomMissile()` overloads. */
	randomMissile(): GeneratorItemResult<TItem>
	randomMissile(floorSet: number): GeneratorItemResult<TItem>
	randomMissile(useDefaults: boolean): GeneratorItemResult<TItem>
	randomMissile(floorSet: number, useDefaults: boolean): GeneratorItemResult<TItem>
	randomMissile(first?: number | boolean, second?: boolean): GeneratorItemResult<TItem> {
		let floorSetInput = Math.trunc(this.currentDepth / 5)
		let useDefaults = false
		if (typeof first === 'number') {
			floorSetInput = first
			useDefaults = second ?? false
		} else if (typeof first === 'boolean') {
			useDefaults = first
		}
		const floorSet = this.gateFloorSet(floorSetInput)
		const tierIndex = this.rng.chances(GENERATOR_FLOOR_SET_TIER_PROBS[floorSet]!)
		const tierCategory = GENERATOR_MISSILE_TIERS[tierIndex]
		if (!tierCategory) {
			throw new ItemGeneratorError('invalid-deck-state', `missile tier deck returned index ${tierIndex}`)
		}
		return useDefaults ? this.randomUsingDefaults(tierCategory) : this.random(tierCategory)
	}

	/**
	 * `Generator.randomArtifact()`: always uses the seeded artifact deck (even
	 * when empty), returns null when no artifact remains.
	 */
	randomArtifact(): GeneratorItemResult<TItem> | null {
		const def = GENERATOR_CATEGORIES.ARTIFACT
		const state = this.categories.ARTIFACT
		const seeded = def.defaultProbs !== null && state.seed !== null
		if (seeded) {
			this.rng.pushGenerator(state.seed!)
			for (let i = 0; i < state.dropped; i++) this.rng.Long()
		}
		const index = this.rng.chances(state.probs)
		if (seeded) {
			this.rng.popGenerator()
			state.dropped++
		}
		if (index === -1) return null
		state.probs[index] = f32(state.probs[index]! - 1)
		const entry = def.classes[index]
		if (!entry) {
			throw new ItemGeneratorError('invalid-deck-state', `artifact deck returned index ${index}`)
		}
		return this.invokeFactory(entry, 'ARTIFACT', null, null)
	}

	/** `Generator.removeArtifact(Class)`. */
	removeArtifact(upstreamClass: string): boolean {
		const state = this.categories.ARTIFACT
		const classes = GENERATOR_CATEGORIES.ARTIFACT.classes
		for (let i = 0; i < classes.length; i++) {
			if (classes[i]!.upstreamClass === upstreamClass && state.probs[i]! > 0) {
				state.probs[i] = 0
				return true
			}
		}
		return false
	}

	/** `Generator.undoDrop(Class)`, including the upstream assignable direction quirk. */
	undoDrop(upstreamClass: string): void {
		for (const category of GENERATOR_CATEGORY_ORDER) {
			const def = GENERATOR_CATEGORIES[category]
			if (def.defaultProbs === null) continue
			if (!categorySuperIsInstanceOf(upstreamClass, def.superClass)) continue
			const state = this.categories[category]
			for (let i = 0; i < def.classes.length; i++) {
				if (def.classes[i]!.upstreamClass === upstreamClass) {
					state.probs[i] = f32(state.probs[i]! + 1)
				}
			}
		}
	}

	/** `Generator.Category.order(item)`. */
	order(upstreamClass: string, imageIndex?: number): number {
		return generatorCategoryOrder(upstreamClass, imageIndex)
	}

	getCategoryState(category: GeneratorCategory): GeneratorCategoryState {
		const state = this.categories[category]
		return Object.freeze({
			probs: Object.freeze([...state.probs]),
			using2ndProbs: state.using2ndProbs,
			seed: state.seed === null ? null : state.seed.toString(10),
			dropped: state.dropped,
		})
	}

	getCategoryProbability(category: GeneratorCategory): number {
		return this.categoryProbs[GENERATOR_CATEGORY_ORDER.indexOf(category)]!
	}

	getCategoryProbabilities(): readonly number[] {
		return Object.freeze([...this.categoryProbs])
	}

	getDefaultCategoryProbabilities(): readonly number[] {
		return Object.freeze([...this.defaultCatProbs])
	}

	/** Versioned JSON-safe state. Only deck categories are stored, like upstream. */
	exportState(): ItemGeneratorState {
		const categories: Partial<Record<GeneratorCategory, GeneratorCategoryState>> = {}
		for (const category of GENERATOR_CATEGORY_ORDER) {
			const def = GENERATOR_CATEGORIES[category]
			if (def.defaultProbs === null) continue
			const state = this.categories[category]
			const saved: {
				probs: readonly number[]
				using2ndProbs?: boolean
				seed?: string
				dropped?: number
			} = {
				probs: Object.freeze([...state.probs]),
			}
			if (def.defaultProbs2 !== null) saved.using2ndProbs = state.using2ndProbs
			if (state.seed !== null) {
				saved.seed = state.seed.toString(10)
				saved.dropped = state.dropped
			}
			categories[category] = Object.freeze(saved) as GeneratorCategoryState
		}
		return Object.freeze({
			schema: ITEM_GENERATOR_SCHEMA,
			version: ITEM_GENERATOR_VERSION,
			firstDeck: this.usingFirstDeck,
			generalProbs: Object.freeze([...this.categoryProbs]),
			categories: Object.freeze(categories),
		})
	}

	exportStateJson(): string {
		return JSON.stringify(this.exportState())
	}

	/**
	 * `Generator.restoreFromBundle`: validate first, then `fullReset()` (which
	 * consumes RNG exactly like upstream), then apply the saved values.
	 * `Dungeon.depth` and the ExoticCrystals level are not part of this state;
	 * call `setDepth`/`setExoticCrystalsLevel` after loading.
	 */
	restoreState(input: ItemGeneratorState | string): void {
		const parsed = parseState(input)
		this.fullReset()
		this.usingFirstDeck = parsed.firstDeck
		if (parsed.generalProbs.length === GENERATOR_CATEGORY_ORDER.length) {
			for (let i = 0; i < parsed.generalProbs.length; i++) {
				this.categoryProbs[i] = parsed.generalProbs[i]!
			}
		}
		for (const category of GENERATOR_CATEGORY_ORDER) {
			const saved = parsed.categories.get(category)
			if (!saved) continue
			const def = GENERATOR_CATEGORIES[category]
			const state = this.categories[category]
			if (def.defaultProbs !== null && saved.probs.length === def.defaultProbs.length) {
				state.probs = [...saved.probs]
			}
			state.using2ndProbs = saved.using2ndProbs
			if (saved.seed !== null) {
				state.seed = saved.seed
				state.dropped = saved.dropped
			}
			if (category === 'ARTIFACT' && def.defaultProbs !== null && saved.probs.length !== def.defaultProbs.length) {
				// pre-v3.3.0 artifact save: insert 1 at keyIDX 9 (SkeletonKey).
				const keyIndex = 9
				const converted = [...state.probs]
				let j = 0
				for (let i = 0; i < saved.probs.length; i++) {
					if (j === keyIndex) {
						converted[j] = 1
						j++
					}
					converted[j] = saved.probs[i]!
					j++
				}
				state.probs = converted
			}
		}
	}

	/* ---------------------------------------------------------------------- */

	/**
	 * `Random.chances(HashMap<K,Float>)`, used only for the overall category deck
	 * and `defaultCatProbs`. Unlike the `float[]` overload it does **not** clamp
	 * negative weights to zero, so this is kept separate from `rng.chances`.
	 * Undefined entries (the last `probs[i + 1]` read upstream) count as zero.
	 */
	private mapChances(weights: readonly number[]): number {
		let sum = 0
		for (const weight of weights) sum = f32(sum + f32(weight))
		if (sum <= 0) return -1
		const value = f32(this.rng.Float() * sum)
		let running = f32(weights[0] ?? 0)
		for (let i = 0; i < weights.length; i++) {
			if (value < running) return i
			running = f32(running + f32(weights[i + 1] ?? 0))
		}
		return -1
	}

	private gateFloorSet(floorSet: number): number {
		if (!Number.isFinite(floorSet)) {
			throw new ItemGeneratorError('invalid-option', 'floorSet must be finite')
		}
		const truncated = Math.trunc(floorSet)
		return Math.max(0, Math.min(GENERATOR_FLOOR_SET_TIER_PROBS.length - 1, truncated))
	}

	private exoticChance(): number {
		const level = this.currentExoticCrystalsLevel
		if (level === -1) return 0
		// Java: 0.2f + 0.2f*level, with float rounding at each step.
		return f32(f32(0.2) + f32(f32(0.2) * level))
	}

	private invokeWithExotic(entry: GeneratorClassInfo, category: GeneratorCategory): GeneratorItemResult<TItem> {
		let upstreamClass = entry.upstreamClass
		let contentId = entry.contentId
		let suggestedContentId = entry.suggestedContentId
		let exoticFrom: string | null = null
		const conversion = GENERATOR_EXOTIC_CONVERSIONS[upstreamClass]
		if (conversion !== undefined) {
			// Upstream draws this Float whenever a regToExo mapping exists, even at 0%.
			if (this.rng.Float() < this.exoticChance()) {
				exoticFrom = upstreamClass
				upstreamClass = conversion.target
				contentId = conversion.targetContentId
				suggestedContentId = CLASS_INDEX.get(conversion.target)?.suggestedContentId ?? null
			}
		}
		return this.invokeFactory(
			{
				...entry,
				upstreamClass,
				contentId,
				suggestedContentId,
			},
			category,
			entry.tier,
			exoticFrom,
			entry.upstreamClass,
		)
	}

	private invokeUnknown(upstreamClass: string): GeneratorItemResult<TItem> {
		const gaps: GeneratorGap[] = [
			Object.freeze({
				kind: 'unknown-class',
				upstreamClass,
				contentId: null,
				suggestedContentId: null,
				category: null,
				tier: null,
				streamImpact: 'none',
				note: 'Class is not in the ported Generator tables; no category or content id can be resolved.',
			}),
		]
		const result = this.callFactory({
			upstreamClass,
			baseClass: upstreamClass,
			contentId: null,
			category: null,
			tier: null,
			depth: this.currentDepth,
			exotic: false,
			exoticSource: null,
		})
		if (result === null) {
			return this.missingResult(upstreamClass, upstreamClass, null, null, null, null, gaps)
		}
		return this.buildResult(result, upstreamClass, upstreamClass, null, null, null, null, gaps)
	}

	private invokeFactory(
		entry: GeneratorClassInfo,
		category: GeneratorCategory | null,
		tier: number | null,
		exoticFrom: string | null,
		baseClass: string = entry.upstreamClass,
	): GeneratorItemResult<TItem> {
		const request: GeneratorItemRequest = Object.freeze({
			upstreamClass: entry.upstreamClass,
			baseClass,
			contentId: entry.contentId,
			category,
			tier,
			depth: this.currentDepth,
			exotic: exoticFrom !== null,
			exoticSource: exoticFrom,
		})
		const gaps: GeneratorGap[] = []
		if (entry.contentId === null) {
			gaps.push(
				Object.freeze({
					kind: 'missing-content-id',
					upstreamClass: entry.upstreamClass,
					contentId: null,
					suggestedContentId: entry.suggestedContentId,
					category,
					tier,
					streamImpact: 'none',
					note: 'content-ids.ts has no ITEM_IDS entry for this class; the factory may still reproduce its random() draws.',
				}),
			)
		}
		const result = this.callFactory(request)
		if (result === null) {
			return this.missingResult(
				baseClass,
				entry.upstreamClass,
				entry.contentId,
				category,
				tier,
				exoticFrom,
				gaps,
			)
		}
		return this.buildResult(
			result,
			baseClass,
			entry.upstreamClass,
			entry.contentId,
			category,
			tier,
			exoticFrom,
			gaps,
		)
	}

	private callFactory(request: GeneratorItemRequest): GeneratorFactoryItem<TItem> | null {
		const factory = this.classFactories[request.upstreamClass] ?? this.itemFactory
		if (factory === undefined) {
			if (this.missingFactory === 'throw') {
				throw new ItemGeneratorError(
					'missing-item-factory',
					`no item factory for ${request.upstreamClass}; refusing to skip its random() draws`,
				)
			}
			return null
		}
		return factory(request, this.rng)
	}

	private missingResult(
		requestedClass: string,
		missingClass: string,
		contentId: ContentId | null,
		category: GeneratorCategory | null,
		tier: number | null,
		exoticFrom: string | null,
		gaps: readonly GeneratorGap[],
	): GeneratorItemResult<TItem> {
		const gap: GeneratorGap = Object.freeze({
			kind: 'missing-item-factory',
			upstreamClass: missingClass,
			contentId,
			suggestedContentId: CLASS_INDEX.get(missingClass)?.suggestedContentId ?? null,
			category,
			tier,
			streamImpact: 'item-draws-skipped',
			note: 'No factory was registered, so this class\'s random() draws were not replayed; streamExact is false.',
		})
		this.gapLog.push(...gaps, gap)
		return Object.freeze({
			item: null,
			requestedClass,
			upstreamClass: missingClass,
			contentId,
			category,
			tier,
			exoticFrom,
			streamExact: false,
			gaps: Object.freeze([...gaps, gap]),
		})
	}

	private buildResult(
		result: GeneratorFactoryItem<TItem>,
		requestedClass: string,
		defaultClass: string,
		defaultContentId: ContentId | null,
		category: GeneratorCategory | null,
		tier: number | null,
		exoticFrom: string | null,
		gaps: readonly GeneratorGap[],
	): GeneratorItemResult<TItem> {
		const upstreamClass = result.upstreamClass ?? defaultClass
		const contentId = result.contentId === undefined ? defaultContentId : result.contentId
		this.gapLog.push(...gaps)
		return Object.freeze({
			item: result.item,
			requestedClass,
			upstreamClass,
			contentId,
			category,
			tier,
			exoticFrom,
			streamExact: true,
			gaps: Object.freeze([...gaps]),
		})
	}
}

function categorySuperIsInstanceOf(upstreamClass: string, superClass: string): boolean {
	if (superClass === upstreamClass) return true
	const chain = SUPER_CHAINS[superClass]
	return chain !== undefined && chain.includes(upstreamClass)
}

/** `GameMath.gate(0, floorSet, 4)` + `(int)` for callers without an instance. */
export function gateGeneratorFloorSet(floorSet: number): number {
	if (!Number.isFinite(floorSet)) {
		throw new ItemGeneratorError('invalid-option', 'floorSet must be finite')
	}
	return Math.max(0, Math.min(GENERATOR_FLOOR_SET_TIER_PROBS.length - 1, Math.trunc(floorSet)))
}

/** Integer weight total for a category deck (diagnostics/tests). */
export function generatorDeckTotal(weights: readonly number[]): number {
	let total = 0
	for (const weight of weights) total = f32(total + Math.max(0, f32(weight)))
	return total
}

/** Exposed for callers that need the upstream short-range fallback constant. */
export const GENERATOR_ORDER_FALLBACK_BASE = SHORT_MAX

/** Exposed so adapters can validate depth-like values without importing internals. */
export const GENERATOR_MAX_INT = INT_MAX
