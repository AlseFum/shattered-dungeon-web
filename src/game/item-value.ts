/*
 * Shattered Dungeon Web — upstream `Item.value()` for the ported item subset,
 * plus the Shopkeeper/WndTradeItem price helpers.
 *
 * Derived from the pinned upstream commit:
 *   items/Item.java (value() = 0)
 *   items/potions/Potion.java (30 * quantity), items/scrolls/Scroll.java (30 * quantity)
 *   items/food/Food.java (10 * quantity), items/food/MysteryMeat.java (5 * quantity)
 *   items/weapon/melee/MeleeWeapon.java (20*tier, enchant/curse/level modifiers)
 *   items/weapon/missiles/MissileWeapon.java (5*tier*quantity, modifiers)
 *   items/armor/Armor.java (seal => 0; 20*tier, glyph/curse/level modifiers)
 *   items/armor/ClassArmor.java (value() = 0)
 *   items/EnergyCrystal.java (no value() override; inherits Item.value() = 0)
 *   items/rings/Ring.java (75, known curse/level modifiers)
 *   items/wands/Wand.java (75, curse/resin/level modifiers)
 *   items/artifacts/Artifact.java (100 + 20*visiblyUpgraded, curse modifier)
 *   items/bags/VelvetPouch.java (30), ScrollHolder.java (40),
 *   PotionBandolier.java (40), MagicalHolster.java (60); plain Bag is 0
 *   actors/mobs/npcs/Shopkeeper.java (sellPrice = value*5*(depth/5+1))
 *   windows/WndTradeItem.java (buying at Shopkeeper.sellPrice; selling credits item.value)
 *
 *
 */

import type { ItemState } from './contracts'
import { armorEffectiveLevel, weaponEffectiveLevel } from './content'
import type { ItemDefinition } from './content'
import { isClassArmor } from './class-armor'
import { wandLevel } from './wand-level'
import { dartValueFactor, isDartType } from './darts'

/** Java int division (`/`) for positive operands. */
function intDiv(value: number, divisor: number): number {
	return Math.trunc(value / divisor)
}

function componentData(item: ItemState, typeId: string): Record<string, unknown> | undefined {
	return item.components.find(component => component.typeId === typeId)?.data as Record<string, unknown> | undefined
}

function hasSeal(item: ItemState): boolean {
	return item.components.some(component => component.typeId === 'content:seal-attachment')
}

function hasGoodGlyph(item: ItemState): boolean {
	const glyph = componentData(item, 'content:armor')?.glyph
	// Glyph curses are not implemented; a non-null glyph is treated as good.
	return typeof glyph === 'string' && glyph.length > 0
}

function hasGoodEnchant(item: ItemState): boolean {
	const enchantment = componentData(item, 'content:weapon')?.enchantment
		?? componentData(item, 'content:missile')?.enchantment
	// Enchantment curses are not implemented; a non-null enchantment is good.
	return typeof enchantment === 'string' && enchantment.length > 0
}

function weaponEnchantment(item: ItemState): string | null {
	const enchantment = componentData(item, 'content:weapon')?.enchantment
		?? componentData(item, 'content:missile')?.enchantment
	return typeof enchantment === 'string' && enchantment.length > 0 ? enchantment : null
}

/**
 * `Item.value()` for one carried/heaped item instance. `definition` is the
 * content definition for `item.typeId`. Items not in a ported value branch
 * return 0, matching `Item.value()`.
 */
export function itemValue(item: ItemState, definition: ItemDefinition): number {
	// EnergyCrystal inherits Item.value() == 0 (it is alchemy currency, not stock).
	if (item.typeId === 'item:energy-crystal' || item.typeId === 'item:goo-blob') return 0
	switch (definition.category) {
		case 'potion':
			return 30 * item.quantity
		case 'scroll':
			// Most Scroll subclasses override value() with `isKnown() ? N*quantity
			// : super.value()`. The base Scroll value is 30; N is the definition's
			// known value (30/40/50 for the ported scrolls).
			return (item.identified ? definition.value.base : 30) * item.quantity
		case 'food':
			return (definition.id === 'item:mystery-meat' ? 5 : 10) * item.quantity
		case 'key':
			return 0
		case 'quest':
			// `Item.value()` base * quantity. Most quest items use base 0, but
			// Torch (8), StoneOfEnchantment (30) and similar shop-visible items
			// override it, so the definition value is authoritative.
			return definition.value.perQuantity ? definition.value.base * item.quantity : definition.value.base
		case 'spell': {
			const formula = definition.value.formula
			if (formula) {
				const scaled = /^\(int\)\((\d+) \* quantity\/(\d+)\)$/.exec(formula)
				if (scaled) return intDiv(Number(scaled[1]) * item.quantity, Number(scaled[2]))
				const plain = /^(\d+) \* quantity$/.exec(formula)
				if (plain) return Number(plain[1]) * item.quantity
				if (formula === '0') return 0
			}
			return definition.value.perQuantity ? definition.value.base * item.quantity : definition.value.base
		}
		case 'bag':
			// Bag subclasses only override value(): VelvetPouch 30, ScrollHolder 40,
			// PotionBandolier 40, MagicalHolster 60; base Bag is 0.
			return definition.value.base
		case 'ring':
			return ringValue(item)
		case 'wand':
			return wandValue(item)
		case 'artifact':
			return artifactValue(item, definition)
		case 'bomb':
			// Bomb.value() = 15 * quantity.
			return 15 * item.quantity
		case 'armor':
			return armorValue(item, definition)
		case 'weapon':
			return definition.weapon?.weaponClass === 'missile'
				? missileValue(item, definition)
				: meleeValue(item, definition)
		default:
			return 0
	}
}

/**
 * `Ring.value()`: every ported ring subclass inherits this. The curse is only
 * priced once it is known, and the level only once it is known; negative known
 * levels divide, and the result never drops below 1.
 */
function ringValue(item: ItemState): number {
	let price = 75
	if (item.cursed && item.cursedKnown) price = intDiv(price, 2)
	if (item.levelKnown) {
		if (item.level > 0) price *= item.level + 1
		else if (item.level < 0) price = intDiv(price, 1 - item.level)
	}
	return Math.max(1, price)
}

function wandValue(item: ItemState): number {
	const charger = componentData(item, 'content:wand-charger')
	const resinBonus = Math.max(0, Math.trunc(Number(charger?.resinBonus ?? 0)))
	const curseInfusionBonus = item.components.some(component => component.typeId === 'content:curse-infusion')
	const level = wandLevel(item.level, resinBonus, curseInfusionBonus)
	let price = 75
	if (item.cursed && item.cursedKnown) price = intDiv(price, 2)
	if (item.levelKnown) {
		if (level > 0) price *= level + 1
		else if (level < 0) price = intDiv(price, 1 - level)
	}
	return Math.max(1, price)
}

function artifactValue(item: ItemState, definition: ItemDefinition): number {
	const levelCap = definition.artifact?.levelCap ?? 10
	let price = 100
	if (item.level > 0) {
		// `Artifact.visiblyUpgraded()`: scaled by levelCap and only when level is known.
		const visiblyUpgraded = item.levelKnown ? Math.round((item.level * 10) / levelCap) : 0
		price += 20 * visiblyUpgraded
	}
	if (item.cursed && item.cursedKnown) price = intDiv(price, 2)
	return Math.max(1, price)
}

function armorValue(item: ItemState, definition: ItemDefinition): number {
	// ClassArmor.value() always returns 0, regardless of tier/level/glyph/seal.
	if (isClassArmor(item.typeId)) return 0
	if (hasSeal(item)) return 0
	let price = 20 * (definition.armor?.tier ?? 1)
	if (hasGoodGlyph(item)) price = Math.trunc(price * 1.5)
	if (item.cursedKnown && item.cursed) price = intDiv(price, 2)
	const level = armorEffectiveLevel(item)
	if (item.levelKnown && level > 0) price *= level + 1
	return Math.max(1, price)
}

function meleeValue(item: ItemState, definition: ItemDefinition): number {
	let price = 20 * (definition.weapon?.tier ?? 1)
	if (hasGoodEnchant(item)) {
		price = Math.trunc(price * 1.5)
		// `MeleeWeapon.value`: Crystal is the only enchantment with an extra
		// multiplier.
		if (weaponEnchantment(item) === 'crystal') price *= 3
	}
	if (item.cursedKnown && item.cursed) price = intDiv(price, 2)
	const level = weaponEffectiveLevel(item)
	if (item.levelKnown && level > 0) price *= level + 1
	return Math.max(1, price)
}

function missileValue(item: ItemState, definition: ItemDefinition): number {
	// `Dart.value()` = round(super.value()/2) = round(2.5*quantity);
	// `TippedDart.value()` = round(7.5*quantity). Neither override keeps the
	// MissileWeapon modifiers (darts cannot be upgraded, cursed or enchanted),
	// so the dart branch returns before them.
	if (isDartType(item.typeId)) return Math.max(1, Math.round(dartValueFactor(item.typeId) * item.quantity))
	let price = 5 * (definition.weapon?.tier ?? 1) * item.quantity
	if (hasGoodEnchant(item)) price = Math.trunc(price * 1.5)
	if (item.cursedKnown && item.cursed) price = intDiv(price, 2)
	const level = weaponEffectiveLevel(item)
	if (item.levelKnown && level > 0) price *= level + 1
	return Math.max(1, price)
}

/** `Shopkeeper.sellPrice(item)`: what the hero pays to buy from the shop. */
export function shopBuyPrice(value: number, depth: number): number {
	return value * 5 * (intDiv(depth, 5) + 1)
}

/** `WndTradeItem.sell`: what the hero receives when selling to the shop. */
export function shopSellPrice(value: number): number {
	return value
}
