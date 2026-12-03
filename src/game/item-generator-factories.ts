/*
 * Shattered Dungeon Web — concrete item factories for the Generator categories
 * that are already content-registered.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Item.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Gold.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/food/Food.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/food/Pasty.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/food/MysteryMeat.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/potions/Potion.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/potions/exotic/ExoticPotion.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/scrolls/Scroll.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/scrolls/exotic/ExoticScroll.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/rings/Ring.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/wands/Wand.java
 *
 * Scope
 * -----
 * This is the smallest factory family that can be closed against the current
 * content registry:
 *   - POTION (12 base potions + all 12 registered exotic potions)
 *   - SCROLL (12 base scrolls + the registered exotic ScrollOfEnchantment,
 *     ScrollOfDivination and ScrollOfAntiMagic)
 *   - FOOD   (Food, Pasty, MysteryMeat)
 *   - GOLD   (the supplemental item:gold definition/factory)
 *   - RING   (all 12)
 *   - WAND   (all 13)
 *
 * Potion, ExoticPotion, Scroll, ExoticScroll and Food do not override
 * `Item.random()`; their factory therefore consumes zero RNG. Ring and Wand
 * both override it; those factories replay the exact Int(3)/conditional
 * Int(5)/Float() sequence. Gold replays `IntRange(30 + depth*10,
 * 60 + depth*20)` as the equivalent `min + Int(max - min + 1)`.
 *
 * Exotic conversion is *not* performed here. `ItemGenerator.invokeWithExotic`
 * draws the conversion Float and swaps the class before it calls a factory, so
 * the factories only see the post-conversion class. This keeps the upstream
 * order: deck (`push`/`chances`/`pop`) -> exotic `Float()` -> item `random()`.
 *
 * What is deliberately absent
 * ---------------------------
 * There is no catch-all factory and no fallback to another item class. A class
 * outside this batch is listed in `ITEM_FACTORY_GAPS`; handing the registry to
 * `ItemGenerator` makes that generator record its own `missing-item-factory`
 * gap instead of silently producing a different item. This is important for
 * the nine exotic scroll classes whose content ids are still missing: their
 * classes are named in `ITEM_FACTORY_GAPS`, but no registered base item is
 * substituted for them.
 *
 * Appearance pools (`Potion.initColors`, `Scroll.initLabels`, `Ring.initGems`,
 * `ItemStatusHandler`), identification-by-use state and action/side-effect
 * behavior are outside this module. `content.createItem` remains the authority
 * for the initial ItemState fields; the caller injects its real factory (for
 * example `playtestContent.createItem`) so this module never imports bootstrap
 * and never forms a game -> bootstrap import cycle.
 */

import type { ContentId, ItemId, ItemLocation, ItemState } from './contracts'
import { ITEM_DEFINITIONS } from './content-items'
import {
	GENERATOR_EXOTIC_CONVERSIONS,
	GENERATOR_ITEM_CLASSES,
	itemRandomProfile,
	type GeneratorCategory,
	type GeneratorItemFactory,
	type GeneratorItemRequest,
	type ItemRandomProfileName,
} from './item-generator'
import {
	SUPPLEMENTAL_ITEM_DEFINITIONS,
	SUPPLEMENTAL_ITEM_IDS,
} from './supplemental-content'

export const ITEM_FACTORY_FAMILIES = Object.freeze([
	'potion',
	'scroll',
	'food',
	'gold',
	'ring',
	'wand',
	'trinket',
	'artifact',
] as const)
export type ItemFactoryFamily = (typeof ITEM_FACTORY_FAMILIES)[number]

export type ItemFactoryGapKind =
	| 'not-in-batch'
	| 'missing-content-id'
	| 'missing-content-definition'

/** One class this module can instantiate end to end. */
export interface ItemFactorySupportEntry {
	readonly upstreamClass: string
	readonly contentId: ContentId
	readonly family: ItemFactoryFamily
	/** Generator category; exotic conversion targets have no direct category. */
	readonly category: GeneratorCategory | null
	readonly tier: number | null
	/** Name of the upstream `random()` profile this factory must replay. */
	readonly randomProfile: ItemRandomProfileName
	/** Exact draws the factory consumes, in order. Empty means no RNG call. */
	readonly randomCalls: readonly string[]
	/** Wand `initialCharges()`, or null for every other family. */
	readonly initialCharges: number | null
	/** How the initial ItemState is derived (for audit/tests). */
	readonly creation: string
	readonly note: string
}

/** One Generator class deliberately left without a factory in this batch. */
export interface ItemFactoryGap {
	readonly kind: ItemFactoryGapKind
	readonly upstreamClass: string
	readonly contentId: ContentId | null
	readonly suggestedContentId: string | null
	readonly category: GeneratorCategory | null
	readonly family: ItemFactoryFamily | null
	readonly reason: string
}

export interface ItemFactoryCreateOptions {
	readonly level?: number
	readonly cursed?: boolean
	readonly charges?: number
}

/**
 * The caller binds id, location and quantity policy. Keep this structurally
 * compatible with `content.createItem` / `playtestContent.createItem`; the
 * concrete implementation must forward `charges` so wands keep their rolled
 * charge count.
 */
export interface ItemGeneratorFactoryDependencies {
	readonly createItem: (
		typeId: ContentId,
		id: ItemId,
		location: ItemLocation,
		quantity: number,
		options?: ItemFactoryCreateOptions,
	) => ItemState
	readonly nextItemId: () => ItemId
	/** A fixed location, or a fresh one per created item. */
	readonly location: ItemLocation | (() => ItemLocation)
}

export interface ItemGeneratorFactoryRegistry {
	/** Ready for `new ItemGenerator({ rng, classFactories: registry.classFactories })`. */
	readonly classFactories: Readonly<Record<string, GeneratorItemFactory<ItemState>>>
	/** Exact supported class list, in `GENERATOR_ITEM_CLASSES` order. */
	readonly supportedClasses: readonly ItemFactorySupportEntry[]
	/** Every Generator class without a factory here, with the reason. */
	readonly gaps: readonly ItemFactoryGap[]
}

/** `Random.Float() < 0.3f`; Math.fround keeps the Java float boundary. */
const CURSED_CHANCE = Math.fround(0.3)

const FAMILY_BY_CATEGORY: Readonly<Partial<Record<GeneratorCategory, ItemFactoryFamily>>> =
	Object.freeze({
		POTION: 'potion',
		SCROLL: 'scroll',
		FOOD: 'food',
		GOLD: 'gold',
		RING: 'ring',
		WAND: 'wand',
		TRINKET: 'trinket',
		ARTIFACT: 'artifact',
	})

const EXPECTED_DEFINITION_CATEGORY: Readonly<Record<ItemFactoryFamily, string>> = Object.freeze({
	potion: 'potion',
	scroll: 'scroll',
	food: 'food',
	gold: 'currency',
	ring: 'ring',
	wand: 'wand',
	trinket: 'trinket',
	artifact: 'artifact',
})

const FAMILY_NOTES: Readonly<Record<ItemFactoryFamily, string>> = Object.freeze({
	potion:
		'Potion/ExoticPotion do not override Item.random(): zero draws. Exotic conversion happens in ItemGenerator before this factory.',
	scroll:
		'Scroll/ExoticScroll do not override Item.random(): zero draws. Exotic conversion happens in ItemGenerator before this factory.',
	food:
		'Food does not override Item.random(): zero draws. Food.isIdentified() is true, so createItem uses the definition\'s identified flag while levelKnown/cursedKnown stay false.',
	gold:
		'Gold.random() only rolls quantity. Level stays 0, cursed false, identified true; contentDefinitionFor resolves item:gold to the supplemental-content definition and the injected real createItem (playtestContent) builds the stack. No second Gold definition is registered in content.ts.',
	ring:
		'Ring.random(): Int(3), conditional Int(5), then Float() < 0.3f. Both the rolled level and cursed flag are passed to createItem.',
	wand:
		'Wand.random(): Int(3), conditional Int(5), level(n), curCharges += n, then Float() < 0.3f. createItem receives level n and charges = initialCharges + n.',
	trinket:
		'Trinket.random() is Item.random(): zero draws. Generated at level 0; the catalyst confirm identifies the result and the alchemy UpgradeTrinket recipe raises the level.',
	artifact:
		'Artifact.random(): always level 0; cursed = Float() < 0.3f. The factory consumes the curse Float and passes the flag to createItem.',
})

const FAMILY_CREATION: Readonly<Record<ItemFactoryFamily, string>> = Object.freeze({
	potion: 'createItem(contentId, id, location, 1) with Item defaults: level 0, cursed false',
	scroll: 'createItem(contentId, id, location, 1) with Item defaults: level 0, cursed false',
	food: 'createItem(contentId, id, location, 1) with Item defaults: level 0, cursed false',
	gold: 'createItem("item:gold", id, location, min + Int(max - min + 1)) where min = 30 + depth*10, max = 60 + depth*20',
	ring: 'createItem(contentId, id, location, 1, { level: n, cursed })',
	wand: 'createItem(contentId, id, location, 1, { level: n, cursed, charges: initialCharges + n })',
	trinket: 'createItem(contentId, id, location, 1) at level 0 with Item defaults',
	artifact: 'createItem(contentId, id, location, 1, { level: 0, cursed })',
})

/**
 * Upstream `Wand.initialCharges()`: 2 for every wand except
 * WandOfMagicMissile, which returns 3. This is the class method `random()`
 * reads, so it must win over a definition's default charge count.
 *
 * WandOfRegrowth does not override initialCharges() at the pinned commit, and
 * its content definition now records the same 2. This factory still passes the
 * explicit upstream `curCharges` value (initial + n) to createItem so a
 * definition default can never silently change Wand.random().
 */
const UPSTREAM_WAND_INITIAL_CHARGES: Readonly<Record<string, number>> = Object.freeze({
	WandOfMagicMissile: 3,
	WandOfLightning: 2,
	WandOfDisintegration: 2,
	WandOfFireblast: 2,
	WandOfCorrosion: 2,
	WandOfBlastWave: 2,
	WandOfLivingEarth: 2,
	WandOfFrost: 2,
	WandOfPrismaticLight: 2,
	WandOfWarding: 2,
	WandOfTransfusion: 2,
	WandOfCorruption: 2,
	WandOfRegrowth: 2,
})

interface FactoryItemDefinition {
	readonly status: 'unimplemented' | 'ported' | 'validated'
	readonly category: string
	readonly wand?: { readonly initialCharges: number }
}

const CLASS_INFO_BY_NAME = new Map(
	GENERATOR_ITEM_CLASSES.map(info => [info.upstreamClass, info] as const),
)

/**
 * `ExoticPotion.regToExo`/`ExoticScroll.regToExo` target -> source. The source
 * class supplies the Generator category for a target that has `category: null`
 * in `GENERATOR_ITEM_CLASSES`.
 */
const EXOTIC_SOURCE_BY_TARGET: ReadonlyMap<string, string> = new Map(
	Object.entries(GENERATOR_EXOTIC_CONVERSIONS).map(
		([source, conversion]) => [conversion.target, source] as const,
	),
)

function contentDefinitionFor(contentId: ContentId): FactoryItemDefinition | undefined {
	if (contentId === SUPPLEMENTAL_ITEM_IDS.gold) {
		return SUPPLEMENTAL_ITEM_DEFINITIONS[SUPPLEMENTAL_ITEM_IDS.gold]
	}
	const definitions = ITEM_DEFINITIONS as Readonly<Record<string, FactoryItemDefinition | undefined>>
	return definitions[contentId]
}

function familyFor(info: (typeof GENERATOR_ITEM_CLASSES)[number]): ItemFactoryFamily | null {
	const direct = info.category === null ? undefined : FAMILY_BY_CATEGORY[info.category]
	if (direct !== undefined) return direct
	if (info.role !== 'exotic') return null
	const source = EXOTIC_SOURCE_BY_TARGET.get(info.upstreamClass)
	if (source === undefined) return null
	const sourceInfo = CLASS_INFO_BY_NAME.get(source)
	if (sourceInfo === undefined || sourceInfo.category === null) return null
	return FAMILY_BY_CATEGORY[sourceInfo.category] ?? null
}

function contentIdFor(info: (typeof GENERATOR_ITEM_CLASSES)[number]): ContentId | null {
	if (info.category === 'GOLD') return SUPPLEMENTAL_ITEM_IDS.gold
	return info.contentId
}

function buildSupportEntry(
	info: (typeof GENERATOR_ITEM_CLASSES)[number],
	family: ItemFactoryFamily,
	contentId: ContentId,
	initialCharges: number | null,
): ItemFactorySupportEntry {
	const profile = itemRandomProfile(info.upstreamClass)
	return Object.freeze({
		upstreamClass: info.upstreamClass,
		contentId,
		family,
		category: info.category,
		tier: info.tier,
		randomProfile: profile.name,
		randomCalls: profile.draws,
		initialCharges,
		creation: FAMILY_CREATION[family],
		note: FAMILY_NOTES[family],
	})
}

function buildGap(
	info: (typeof GENERATOR_ITEM_CLASSES)[number],
	family: ItemFactoryFamily | null,
	kind: ItemFactoryGapKind,
	reason: string,
): ItemFactoryGap {
	return Object.freeze({
		kind,
		upstreamClass: info.upstreamClass,
		contentId: contentIdFor(info),
		suggestedContentId: info.suggestedContentId,
		category: info.category,
		family,
		reason,
	})
}

const SUPPORT: ItemFactorySupportEntry[] = []
const GAPS: ItemFactoryGap[] = []

for (const info of GENERATOR_ITEM_CLASSES) {
	const family = familyFor(info)
	if (family === null) {
		GAPS.push(
			buildGap(
				info,
				null,
				'not-in-batch',
				`${info.upstreamClass} is outside the POTION/SCROLL/FOOD/GOLD/RING/WAND factory batch. No factory is registered and ItemGenerator must report missing-item-factory instead of substituting a supported item.`,
			),
		)
		continue
	}
	const contentId = contentIdFor(info)
	if (contentId === null) {
		GAPS.push(
			buildGap(
				info,
				family,
				'missing-content-id',
				`${info.upstreamClass} is reachable through ${family} exotic conversion, but content-ids.ts has no registered id. The factory cannot call content.createItem and does not substitute ${family === 'potion' ? 'PotionOfHealing' : 'ScrollOfIdentify'} or any other existing item.`,
			),
		)
		continue
	}
	const definition = contentDefinitionFor(contentId)
	if (definition === undefined) {
		GAPS.push(
			buildGap(
				info,
				family,
				'missing-content-definition',
				`${info.upstreamClass} has content id ${contentId} but no item definition is exported for it. No factory is registered.`,
			),
		)
		continue
	}
	if (definition.status === 'unimplemented') {
		GAPS.push(
			buildGap(
				info,
				family,
				'missing-content-definition',
				`${info.upstreamClass} definition ${contentId} is marked unimplemented; no factory is registered.`,
			),
		)
		continue
	}
	if (definition.category !== EXPECTED_DEFINITION_CATEGORY[family]) {
		GAPS.push(
			buildGap(
				info,
				family,
				'missing-content-definition',
				`${info.upstreamClass} definition ${contentId} has category ${definition.category}, expected ${EXPECTED_DEFINITION_CATEGORY[family]}; no factory is registered.`,
			),
		)
		continue
	}
	let initialCharges: number | null = null
	if (family === 'wand') {
		if (definition.wand === undefined) {
			GAPS.push(
				buildGap(
					info,
					family,
					'missing-content-definition',
					`${info.upstreamClass} definition ${contentId} has no wand stats; the factory cannot preserve curCharges.`,
				),
			)
			continue
		}
		const upstreamCharges = UPSTREAM_WAND_INITIAL_CHARGES[info.upstreamClass]
		if (upstreamCharges === undefined) {
			GAPS.push(
				buildGap(
					info,
					family,
					'missing-content-definition',
					`${info.upstreamClass} has no recorded upstream Wand.initialCharges() value; the factory cannot preserve curCharges.`,
				),
			)
			continue
		}
		initialCharges = upstreamCharges
	}
	SUPPORT.push(buildSupportEntry(info, family, contentId, initialCharges))
}

/** Exact supported list, in `GENERATOR_ITEM_CLASSES` order. */
export const ITEM_FACTORY_SUPPORTED_CLASSES: readonly ItemFactorySupportEntry[] =
	Object.freeze(SUPPORT.map(entry => Object.freeze(entry)))

/** Every Generator class without a factory in this batch. */
export const ITEM_FACTORY_GAPS: readonly ItemFactoryGap[] =
	Object.freeze(GAPS.map(gap => Object.freeze(gap)))

const SUPPORT_BY_NAME: ReadonlyMap<string, ItemFactorySupportEntry> = new Map(
	ITEM_FACTORY_SUPPORTED_CLASSES.map(entry => [entry.upstreamClass, entry] as const),
)

export function itemFactorySupport(upstreamClass: string): ItemFactorySupportEntry | undefined {
	return SUPPORT_BY_NAME.get(upstreamClass)
}

export function isItemFactorySupported(upstreamClass: string): boolean {
	return SUPPORT_BY_NAME.has(upstreamClass)
}

function requireRequest(request: GeneratorItemRequest, expected: ItemFactorySupportEntry): void {
	if (request.upstreamClass !== expected.upstreamClass) {
		throw new Error(
			`Item factory for ${expected.upstreamClass} received ${request.upstreamClass}; registry keys and request classes must match`,
		)
	}
}

function resolveLocation(dependencies: ItemGeneratorFactoryDependencies): ItemLocation {
	const location = dependencies.location
	return typeof location === 'function' ? location() : location
}

function materialize(
	dependencies: ItemGeneratorFactoryDependencies,
	expected: ItemFactorySupportEntry,
	quantity: number,
	options?: ItemFactoryCreateOptions,
): ItemState {
	return dependencies.createItem(
		expected.contentId,
		dependencies.nextItemId(),
		resolveLocation(dependencies),
		quantity,
		options,
	)
}

function resultFor(expected: ItemFactorySupportEntry, item: ItemState) {
	return { item, upstreamClass: expected.upstreamClass, contentId: expected.contentId }
}

function makeNoDrawFactory(
	dependencies: ItemGeneratorFactoryDependencies,
	expected: ItemFactorySupportEntry,
): GeneratorItemFactory<ItemState> {
	return (request, _rng) => {
		requireRequest(request, expected)
		return resultFor(expected, materialize(dependencies, expected, 1))
	}
}

function makeGoldFactory(
	dependencies: ItemGeneratorFactoryDependencies,
	expected: ItemFactorySupportEntry,
): GeneratorItemFactory<ItemState> {
	return (request, rng) => {
		requireRequest(request, expected)
		// Gold.random(): Random.IntRange(30 + depth*10, 60 + depth*20).
		const min = 30 + request.depth * 10
		const max = 60 + request.depth * 20
		const quantity = min + rng.Int(max - min + 1)
		return resultFor(expected, materialize(dependencies, expected, quantity))
	}
}

/** Shared Ring.random()/Wand.random() level + curse prefix. */
export function rollRingOrWand(rng: { Int(max: number): number; Float(): number }): { level: number; cursed: boolean } {
	let level = 0
	if (rng.Int(3) === 0) {
		level++;
		if (rng.Int(5) === 0) level++
	}
	const cursed = rng.Float() < CURSED_CHANCE
	return { level, cursed }
}

function makeRingFactory(
	dependencies: ItemGeneratorFactoryDependencies,
	expected: ItemFactorySupportEntry,
): GeneratorItemFactory<ItemState> {
	return (request, rng) => {
		requireRequest(request, expected)
		const { level, cursed } = rollRingOrWand(rng)
		return resultFor(expected, materialize(dependencies, expected, 1, { level, cursed }))
	}
}

/** `Artifact.random()`: always +0, one curse Float. */
export function rollArtifactRandom(rng: { Float(): number }): boolean {
	return rng.Float() < CURSED_CHANCE
}

function makeArtifactFactory(
	dependencies: ItemGeneratorFactoryDependencies,
	expected: ItemFactorySupportEntry,
): GeneratorItemFactory<ItemState> {
	return (request, rng) => {
		requireRequest(request, expected)
		const cursed = rollArtifactRandom(rng)
		return resultFor(expected, materialize(dependencies, expected, 1, { level: 0, cursed }))
	}
}

function makeWandFactory(
	dependencies: ItemGeneratorFactoryDependencies,
	expected: ItemFactorySupportEntry,
): GeneratorItemFactory<ItemState> {
	const initialCharges = expected.initialCharges
	if (initialCharges === null) {
		throw new Error(`Wand factory ${expected.upstreamClass} is missing initialCharges`)
	}
	return (request, rng) => {
		requireRequest(request, expected)
		const { level, cursed } = rollRingOrWand(rng)
		// Wand.random(): level(n) clamps curCharges to maxCharges, then
		// curCharges += n. Starting from initialCharges this is initial + n.
		const charges = initialCharges + level
		return resultFor(expected, materialize(dependencies, expected, 1, { level, cursed, charges }))
	}
}

/**
 * Builds the exact class-factory map for the supported families. The injected
 * `createItem` is the real content factory (tests pass
 * `playtestContent.createItem`), so no bootstrap import is needed here.
 *
 * Usage:
 *   const registry = createItemGeneratorFactoryRegistry({
 *     createItem: playtestContent.createItem,
 *     nextItemId: () => allocateItemId(),
 *     location: () => nextItemLocation(),
 *   })
 *   new ItemGenerator({ rng, classFactories: registry.classFactories })
 */
export function createItemGeneratorFactoryRegistry(
	dependencies: ItemGeneratorFactoryDependencies,
): ItemGeneratorFactoryRegistry {
	if (!dependencies || typeof dependencies !== 'object') {
		throw new Error('ItemGeneratorFactoryDependencies are required')
	}
	if (typeof dependencies.createItem !== 'function') {
		throw new Error('ItemGeneratorFactoryDependencies.createItem must be a function')
	}
	if (typeof dependencies.nextItemId !== 'function') {
		throw new Error('ItemGeneratorFactoryDependencies.nextItemId must be a function')
	}
	const location = dependencies.location
	if (location === undefined || location === null) {
		throw new Error('ItemGeneratorFactoryDependencies.location is required')
	}
	if (typeof location !== 'function' && typeof location !== 'object') {
		throw new Error('ItemGeneratorFactoryDependencies.location must be a location or a function')
	}

	const factories: Record<string, GeneratorItemFactory<ItemState>> = {}
	for (const expected of ITEM_FACTORY_SUPPORTED_CLASSES) {
		switch (expected.family) {
			case 'potion':
			case 'scroll':
			case 'food':
			case 'trinket':
				factories[expected.upstreamClass] = makeNoDrawFactory(dependencies, expected)
				break
			case 'gold':
				factories[expected.upstreamClass] = makeGoldFactory(dependencies, expected)
				break
			case 'artifact':
				factories[expected.upstreamClass] = makeArtifactFactory(dependencies, expected)
				break
			case 'ring':
				factories[expected.upstreamClass] = makeRingFactory(dependencies, expected)
				break
			case 'wand':
				factories[expected.upstreamClass] = makeWandFactory(dependencies, expected)
				break
		}
	}
	return Object.freeze({
		classFactories: Object.freeze(factories),
		supportedClasses: ITEM_FACTORY_SUPPORTED_CLASSES,
		gaps: ITEM_FACTORY_GAPS,
	})
}
