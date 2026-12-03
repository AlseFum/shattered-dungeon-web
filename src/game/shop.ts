/*
 * Shattered Dungeon Web — upstream ShopRoom stock generation (ported item subset).
 *
 * Fixed entries, TippedDart.randomTipped(2), Alchemize, Ankh/Augmentation,
 * ChooseBag, hero-dependent hourglass sandbags, the rare slot and the
 * `Random.Long()`-seeded shuffle and the Honeypot branch are ported. Tier
 * equipment and the rare slot replay the selected class's `random()` stream;
 * the rare category deck itself remains the documented default-probability
 * approximation.
 *
 * Identification follows `ShopRoom.generateItems()`: chapter armor, melee and
 * missile weapons get `identify(false)` (known level and curse, but no Catalog
 * visit), and the rare slot gets `cursedKnown = true`. Every other entry keeps
 * the content default, so potions/scrolls/wands stay unknown while torches,
 * rations and the Ankh are known by definition.
 *
 * Derived from the pinned upstream commit:
 *   levels/rooms/special/ShopRoom.java (`shopOnLevel` depths, `generateItems`)
 *   items/Generator.java (tier decks for weapons/missiles, POTION/SCROLL decks)
 *   Dungeon.java (`shopOnLevel() = depth == 6 || 11 || 16`)
 *
 *
 */

import { ITEM_IDS, type ItemContentId, type ItemDefinition } from './content'
import type { ContentId, ItemState } from './contracts'
import { randomMobLootUsingDefaults } from './mob-loot'
import { tippedDartForSeed } from './darts'
import { equipmentUpstreamClassFor, rollEquipmentRandom } from './item-generator-equipment'
import { rollArtifactRandom, rollRingOrWand } from './item-generator-factories'
import type { GenerationRandom } from './rooms/geometry'

/** `Dungeon.shopOnLevel()`: shops exist on depths 6, 11 and 16. */
export const SHOP_DEPTHS: readonly number[] = Object.freeze([6, 11, 16])

export function shopOnLevel(depth: number): boolean {
	return SHOP_DEPTHS.includes(depth)
}

export const SHOP_BAG_IDS: readonly ContentId[] = Object.freeze([
	ITEM_IDS.velvetPouch, ITEM_IDS.scrollHolder, ITEM_IDS.potionBandolier, ITEM_IDS.magicalHolster,
])

/** `Dungeon.LimitedDrops` bag counter key for a bag content id. */
export function shopBagLimitedDropKey(bagId: ContentId): string {
	switch (bagId) {
		case ITEM_IDS.velvetPouch: return 'velvetPouch'
		case ITEM_IDS.scrollHolder: return 'scrollHolder'
		case ITEM_IDS.potionBandolier: return 'potionBandolier'
		case ITEM_IDS.magicalHolster: return 'magicalHolster'
		default: return 'unknownBag'
	}
}

/** `ShopRoom.ChooseBag`: most inventory-saving missing bag, velvet pouch wins ties. */
export function chooseShopBag(input: {
	readonly items: readonly ItemState[]
	readonly definitions: ReadonlyMap<string, unknown>
	readonly droppedBagIds: readonly ContentId[]
}): ContentId | null {
	const owned = new Set(input.items.map(item => item.typeId))
	const dropped = new Set(input.droppedBagIds)
	const candidates = SHOP_BAG_IDS.filter(id => !owned.has(id) && !dropped.has(id))
	if (candidates.length === 0) return null
	const score = (bagId: ContentId): number => {
		const bag = (input.definitions.get(bagId) as ItemDefinition | undefined)?.bag
		if (!bag) return 0
		let count = bagId === ITEM_IDS.velvetPouch ? 1 : 0
		for (const item of input.items) {
			const definition = input.definitions.get(item.typeId) as ItemDefinition | undefined
			if (!definition) continue
			if (bag.allowedCategories.includes(definition.category)) count++
			else if (bag.allowedTypeIds?.includes(item.typeId)) count++
			else if (definition.weapon && bag.allowedWeaponClasses?.includes(definition.weapon.weaponClass)) count++
		}
		return count
	}
	let best = candidates[0]!
	for (const candidate of candidates.slice(1)) if (score(candidate) > score(best)) best = candidate
	return best
}

export interface ShopStockItem {
	readonly typeId: ItemContentId
	readonly quantity: number
	readonly level: number
	readonly cursed: boolean
	/** `identify(false)` on the chapter equipment; `undefined` keeps the default. */
	readonly identified?: boolean
	/** `rare.cursedKnown = true`; `undefined` keeps the default. */
	readonly cursedKnown?: boolean
}

/** `identify(false)` on chapter equipment: level and curse known, no Catalog visit. */
const EQUIPMENT_IDENTIFIED: Pick<ShopStockItem, 'identified'> = Object.freeze({ identified: true })

/** Tier deck index for the shop's chapter weapon/armor: depth 6/11/16 → 2/3/4. */
function shopTier(depth: number): number {
	if (depth >= 16) return 4
	if (depth >= 11) return 3
	return 2
}

/**
 * `Generator.wepTiers` / `misTiers` filtered to ported items, indexed by the
 * weapon tier number (0 unused) so `shopTier()` can return the chapter tier.
 */
const MELEE_BY_TIER: readonly (readonly ItemContentId[])[] = Object.freeze([
	Object.freeze([]),
	Object.freeze([ITEM_IDS.wornShortsword, ITEM_IDS.dagger, ITEM_IDS.gloves, ITEM_IDS.rapier, ITEM_IDS.cudgel]),
	Object.freeze([ITEM_IDS.shortsword, ITEM_IDS.handAxe, ITEM_IDS.spear, ITEM_IDS.quarterstaff, ITEM_IDS.dirk, ITEM_IDS.sickle]),
	Object.freeze([ITEM_IDS.sword, ITEM_IDS.mace, ITEM_IDS.scimitar, ITEM_IDS.roundShield, ITEM_IDS.sai, ITEM_IDS.whip]),
	Object.freeze([ITEM_IDS.longsword, ITEM_IDS.battleAxe, ITEM_IDS.flail, ITEM_IDS.runicBlade, ITEM_IDS.assassinsBlade, ITEM_IDS.katana]),
	Object.freeze([ITEM_IDS.greatsword, ITEM_IDS.warHammer, ITEM_IDS.glaive, ITEM_IDS.greataxe, ITEM_IDS.greatshield, ITEM_IDS.gauntlet, ITEM_IDS.warScythe]),
])

const MISSILE_BY_TIER: readonly (readonly ItemContentId[])[] = Object.freeze([
	Object.freeze([]),
	Object.freeze([ITEM_IDS.throwingStone, ITEM_IDS.throwingKnife, ITEM_IDS.throwingSpike]),
	Object.freeze([ITEM_IDS.fishingSpear, ITEM_IDS.throwingClub, ITEM_IDS.shuriken]),
	Object.freeze([ITEM_IDS.throwingSpear, ITEM_IDS.kunai, ITEM_IDS.bolas]),
	Object.freeze([ITEM_IDS.javelin, ITEM_IDS.tomahawk, ITEM_IDS.heavyBoomerang]),
	Object.freeze([ITEM_IDS.trident, ITEM_IDS.throwingHammer]),
])

const ARMOR_BY_TIER: readonly (readonly ItemContentId[])[] = Object.freeze([
	Object.freeze([]),
	Object.freeze([ITEM_IDS.clothArmor]),
	Object.freeze([ITEM_IDS.leatherArmor]),
	Object.freeze([ITEM_IDS.mailArmor]),
	Object.freeze([ITEM_IDS.scaleArmor]),
	Object.freeze([ITEM_IDS.plateArmor]),
])

/** `Generator.Category.POTION.defaultProbs` filtered to ported potions. */
const POTION_DECK: readonly (readonly [ItemContentId, number])[] = Object.freeze([
	[ITEM_IDS.potionOfHealing, 3],
	[ITEM_IDS.potionOfLiquidFlame, 2],
	[ITEM_IDS.potionOfFrost, 1],
	[ITEM_IDS.potionOfToxicGas, 1],
	[ITEM_IDS.potionOfPurity, 1],
	[ITEM_IDS.potionOfMindVision, 1],
	[ITEM_IDS.potionOfLevitation, 1],
	[ITEM_IDS.potionOfParalyticGas, 1],
	[ITEM_IDS.potionOfHaste, 1],
	[ITEM_IDS.potionOfInvisibility, 1],
	[ITEM_IDS.potionOfExperience, 1],
] as const)

/** `Generator.Category.SCROLL.defaultProbs` filtered to ported scrolls. */
const SCROLL_DECK: readonly (readonly [ItemContentId, number])[] = Object.freeze([
	[ITEM_IDS.scrollOfIdentify, 3],
	[ITEM_IDS.scrollOfRemoveCurse, 2],
	[ITEM_IDS.scrollOfTerror, 1],
	[ITEM_IDS.scrollOfRage, 1],
	[ITEM_IDS.scrollOfRetribution, 1],
	[ITEM_IDS.scrollOfRecharging, 2],
	[ITEM_IDS.scrollOfTeleportation, 1],
	[ITEM_IDS.scrollOfLullaby, 1],
	[ITEM_IDS.scrollOfMagicMapping, 1],
	[ITEM_IDS.scrollOfTransmutation, 1],
] as const)

function weightedPick(random: GenerationRandom, deck: readonly (readonly [ItemContentId, number])[]): ItemContentId {
	return deck[random.chances(deck.map(entry => entry[1]))]![0]
}

/**
 * `ShopRoom.generateItems()` for the ported content: chapter equipment,
 * TippedDart.randomTipped(2), Alchemize, ChooseBag, the potion/scroll set,
 * SmallRation x2, the bomb/honeypot slot, Ankh/Augmentation, hero sandbags and
 * the rare slot, then the separate `Random.Long()` shuffle.
 */
export function generateShopStock(depth: number, random: GenerationRandom, shopBag: ContentId | null = null, sandBags = 0): ShopStockItem[] {
	const tier = shopTier(depth)
	const stock: ShopStockItem[] = []
	const add = (typeId: ItemContentId, quantity = 1, flags: Pick<ShopStockItem, 'identified' | 'cursedKnown'> = {}): void => {
		stock.push({ typeId, quantity, level: 0, cursed: false, ...flags })
	}
	// `ShopRoom.generateItems()` adds the chapter armor before the rolled
	// weapon/missile. The insertion order only affects the final shuffle.
	add(ARMOR_BY_TIER[tier]![0]!, 1, EQUIPMENT_IDENTIFIED)
	// `Generator.random(wepTiers[tier])` picks a class and then calls its
	// `Weapon.random()`/`MissileWeapon.random()` before the shop forces level 0
	// and clears the enchantment (`enchant(null)` itself draws nothing).
	const melee = MELEE_BY_TIER[tier]![random.Int(MELEE_BY_TIER[tier]!.length)]!
	rollEquipmentRandom(equipmentUpstreamClassFor(melee), random)
	add(melee, 1, EQUIPMENT_IDENTIFIED)
	const missile = MISSILE_BY_TIER[tier]![random.Int(MISSILE_BY_TIER[tier]!.length)]!
	rollEquipmentRandom(equipmentUpstreamClassFor(missile), random)
	add(missile, 1, EQUIPMENT_IDENTIFIED)
	// TippedDart.randomTipped(2): reroll SEED defaults until a tipped seed.
	for (let attempt = 0; attempt < 1000; attempt++) {
		const seedId = randomMobLootUsingDefaults(random, 'SEED', depth).contentId
		const dart = tippedDartForSeed(seedId)
		if (!dart) continue
		add(dart, 2)
		break
	}
	add(ITEM_IDS.alchemize, random.IntRange(2, 3))
	if (shopBag) add(shopBag as ItemContentId)
	add(ITEM_IDS.potionOfHealing)
	add(weightedPick(random, POTION_DECK))
	add(weightedPick(random, POTION_DECK))
	add(ITEM_IDS.scrollOfIdentify)
	add(ITEM_IDS.scrollOfRemoveCurse)
	add(ITEM_IDS.scrollOfMagicMapping)
	for (let i = 0; i < 2; i++) {
		const potion = random.Int(2) === 0
		add(potion ? weightedPick(random, POTION_DECK) : weightedPick(random, SCROLL_DECK))
	}
	add(ITEM_IDS.smallRation)
	add(ITEM_IDS.smallRation)
	// `Random.Int(4)`: 0=Bomb, 1/2=DoubleBomb, 3=Honeypot.
	const bombRoll = random.Int(4)
	if (bombRoll === 0) add(ITEM_IDS.bomb)
	else if (bombRoll < 3) add(ITEM_IDS.doubleBomb)
	else add(ITEM_IDS.honeypot)
	add(ITEM_IDS.ankh)
	add(ITEM_IDS.stoneOfAugmentation)
	// `TimekeepersHourglass.sandBag`: the caller computed the missing count from
	// the hero's artifact (20/25/50% of remaining bags by depth).
	for (let index = 0; index < sandBags; index++) add(ITEM_IDS.sandBag as ItemContentId)
	const rareRoll = random.Int(10)
	if (rareRoll < 3) {
		const category = rareRoll === 0 ? 'WAND' : rareRoll === 1 ? 'RING' : 'ARTIFACT'
		const rare = randomMobLootUsingDefaults(random, category, depth).contentId as ItemContentId
		if (category === 'ARTIFACT') rollArtifactRandom(random)
		else rollRingOrWand(random)
		// `rare.cursed = false; rare.cursedKnown = true` — the slot is never cursed
		// and always shows that fact; the name/level stay at the content default.
		add(rare, 1, { cursedKnown: true })
	} else add(ITEM_IDS.stylus)
	shuffleShopStock(stock, random)
	return stock
}

/** `ShopRoom.generateItems`: `Random.pushGenerator(Random.Long())` then shuffle. */
export function shuffleShopStock(stock: ShopStockItem[], random: GenerationRandom): void {
	const seed = random.Long()
	random.pushGenerator(seed)
	try { random.shuffleArray(stock) } finally { random.popGenerator() }
}
