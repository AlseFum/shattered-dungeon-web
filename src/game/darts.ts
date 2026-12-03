/*
 * Shattered Dungeon Web — dart damage/durability and the Crossbow's dart
 * enhancement rules.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/melee/Crossbow.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/missiles/MissileWeapon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/missiles/darts/Dart.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/missiles/darts/TippedDart.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/missiles/darts/RotDart.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/hero/Talent.java
 *
 * This module is pure: no DOM, no wall clock, no Math.random. It only encodes
 * the upstream arithmetic so the content table and the engine use one formula.
 */

import { ITEM_IDS } from './content-ids'
import type { ItemContentId } from './content-ids'
import { trueDistance } from './grid'
import { seedPreservation } from './plants'

/** `Crossbow`: a melee weapon that replaces dart damage while equipped. */
export const CROSSBOW_ID: ItemContentId = ITEM_IDS.crossbow

/** The 13 concrete dart items (Dart + the twelve TippedDart subclasses). */
export const DART_TYPE_IDS = [
	ITEM_IDS.dart,
	ITEM_IDS.adrenalineDart,
	ITEM_IDS.blindingDart,
	ITEM_IDS.chillingDart,
	ITEM_IDS.cleansingDart,
	ITEM_IDS.displacingDart,
	ITEM_IDS.healingDart,
	ITEM_IDS.holyDart,
	ITEM_IDS.incendiaryDart,
	ITEM_IDS.paralyticDart,
	ITEM_IDS.poisonDart,
	ITEM_IDS.rotDart,
	ITEM_IDS.shockingDart,
] as const

export type DartTypeId = (typeof DART_TYPE_IDS)[number]

/**
 * One `TippedDart.types` entry, in the upstream insertion order.
 *
 * `effect` is the Web engine's effect key; it is not a gameplay value, only the
 * switch label used by `engine.applyDartProc`.
 */
export interface TippedDartType {
	readonly seedTypeId: ItemContentId
	readonly dartTypeId: ItemContentId
	readonly effect:
		| 'adrenaline'
		| 'blind'
		| 'chill'
		| 'cleanse'
		| 'displace'
		| 'healing'
		| 'holy'
		| 'incendiary'
		| 'paralyse'
		| 'poison'
		| 'rot'
		| 'shock'
}

/** `TippedDart.types`, exactly in upstream `LinkedHashMap` order. */
export const TIPPED_DART_TYPES: readonly TippedDartType[] = Object.freeze([
	{ seedTypeId: ITEM_IDS.rotberrySeed, dartTypeId: ITEM_IDS.rotDart, effect: 'rot' },
	{ seedTypeId: ITEM_IDS.sungrassSeed, dartTypeId: ITEM_IDS.healingDart, effect: 'healing' },
	{ seedTypeId: ITEM_IDS.fadeleafSeed, dartTypeId: ITEM_IDS.displacingDart, effect: 'displace' },
	{ seedTypeId: ITEM_IDS.icecapSeed, dartTypeId: ITEM_IDS.chillingDart, effect: 'chill' },
	{ seedTypeId: ITEM_IDS.firebloomSeed, dartTypeId: ITEM_IDS.incendiaryDart, effect: 'incendiary' },
	{ seedTypeId: ITEM_IDS.sorrowmossSeed, dartTypeId: ITEM_IDS.poisonDart, effect: 'poison' },
	{ seedTypeId: ITEM_IDS.swiftthistleSeed, dartTypeId: ITEM_IDS.adrenalineDart, effect: 'adrenaline' },
	{ seedTypeId: ITEM_IDS.blindweedSeed, dartTypeId: ITEM_IDS.blindingDart, effect: 'blind' },
	{ seedTypeId: ITEM_IDS.stormvineSeed, dartTypeId: ITEM_IDS.shockingDart, effect: 'shock' },
	{ seedTypeId: ITEM_IDS.earthrootSeed, dartTypeId: ITEM_IDS.paralyticDart, effect: 'paralyse' },
	{ seedTypeId: ITEM_IDS.mageroyalSeed, dartTypeId: ITEM_IDS.cleansingDart, effect: 'cleanse' },
	{ seedTypeId: ITEM_IDS.starflowerSeed, dartTypeId: ITEM_IDS.holyDart, effect: 'holy' },
] as const)

const DART_SET = new Set<string>(DART_TYPE_IDS)
const TIPPED_DART_SET = new Set<string>(TIPPED_DART_TYPES.map(entry => entry.dartTypeId))
const DART_FOR_SEED = new Map<string, ItemContentId>(TIPPED_DART_TYPES.map(entry => [entry.seedTypeId, entry.dartTypeId]))
const SEED_FOR_DART = new Map<string, ItemContentId>(TIPPED_DART_TYPES.map(entry => [entry.dartTypeId, entry.seedTypeId]))
const EFFECT_FOR_DART = new Map<string, TippedDartType['effect']>(TIPPED_DART_TYPES.map(entry => [entry.dartTypeId, entry.effect]))

/** `item instanceof Dart`, including every TippedDart subclass. */
export function isDartType(typeId: string): typeId is DartTypeId {
	return DART_SET.has(typeId)
}

/** `item instanceof TippedDart`. */
export function isTippedDartType(typeId: string): boolean {
	return TIPPED_DART_SET.has(typeId)
}

/** `TippedDart.types.get(seed.getClass())`; null for a seed with no dart tip. */
export function tippedDartForSeed(seedTypeId: string): ItemContentId | null {
	return DART_FOR_SEED.get(seedTypeId) ?? null
}

/** Reverse of `TippedDart.types`, used by the CLEAN action. */
export function seedForTippedDart(dartTypeId: string): ItemContentId | null {
	return SEED_FOR_DART.get(dartTypeId) ?? null
}

/** The engine effect key for a tipped dart; null for a plain Dart. */
export function tippedDartEffect(typeId: string): TippedDartType['effect'] | null {
	return EFFECT_FOR_DART.get(typeId) ?? null
}

/** `Crossbow.max(lvl)`: 20 + 4*lvl (min is the inherited tier + lvl = 4 + lvl). */
export function crossbowMeleeDamage(level: number): { readonly min: number; readonly max: number } {
	return { min: 4 + level, max: 20 + 4 * level }
}

/** `Crossbow.dartMin(lvl)` / `dartMax(lvl)`: the equipped-bow dart curve. */
export function crossbowDartDamage(level: number): { readonly min: number; readonly max: number } {
	return { min: 4 + level, max: 12 + 3 * level }
}

export interface DartDamageOptions {
	readonly typeId: string
	/** Dart level after `RingOfSharpshooting.levelDamageBonus` (`buffedLvl`). */
	readonly dartLevel: number
	/**
	 * Equipped Crossbow level (`buffedLvl`), or null when no crossbow is in the
	 * weapon or second-weapon slot.
	 */
	readonly crossbowLevel: number | null
	/** `Crossbow.ChargedShot` is attached at damage-roll time. */
	readonly chargedShot: boolean
}

/**
 * `Dart.min(lvl)` / `Dart.max(lvl)` plus the charged-shot bonus.
 *
 * The charged-shot bonus applies only to an untipped Dart; a TippedDart gets
 * extra uses and the 7x7 proc area instead. `MissileWeapon.min()` clamps the
 * result at 0, which the caller still has to do.
 */
export function dartDamageRange(options: DartDamageOptions): { readonly min: number; readonly max: number } {
	const level = options.dartLevel
	if (options.crossbowLevel === null) {
		return { min: 1 + level, max: 2 + 2 * level }
	}
	const bow = crossbowDartDamage(options.crossbowLevel)
	if (options.chargedShot && !isTippedDartType(options.typeId)) {
		// +4 + bow.buffedLvl(): "increases base dmg by 50%, scaling by 50%".
		const bonus = 4 + options.crossbowLevel
		return {
			min: bow.min + bonus + level,
			max: bow.max + bonus + 2 * level,
		}
	}
	return { min: bow.min + level, max: bow.max + 2 * level }
}

export interface DartDurabilityOptions {
	readonly typeId: string
	/** Dart level (`buffedLvl`); darts are not upgradable, so normally 0. */
	readonly level: number
	readonly crossbowLevel: number | null
	readonly chargedShot: boolean
	/** `Talent.DURABLE_PROJECTILES` points (1-3). */
	readonly durableProjectiles: number
	/** `Talent.DURABLE_TIPS` points (1-3). */
	readonly durableTips: number
	/** `RingOfSharpshooting` effective level for the durability multiplier. */
	readonly sharpshootingLevel: number
	/** Highest `Lotus.seedPreservation()` covering the source or destination cell. */
	readonly lotusPreserve?: number
}

/** A `WandOfRegrowth.Lotus` actor as seen by `TippedDart.durabilityPerUse`. */
export interface LotusPreservationSource {
	readonly pos: number
	/** The owner's wand level; `Lotus.inRange` is `trueDistance <= wandLvl`. */
	readonly wandLevel: number
}

/**
 * `TippedDart.durabilityPerUse` checks the throw destination and the thrower's
 * cell against every `Lotus`, taking the strongest `seedPreservation`.
 */
export function lotusPreserveAt(
	sources: readonly LotusPreservationSource[],
	positions: readonly number[],
	mapWidth: number,
): number {
	let preserve = 0
	for (const source of sources) {
		for (const position of positions) {
			if (trueDistance(mapWidth, source.pos, position) <= source.wandLevel) {
				preserve = Math.max(preserve, seedPreservation(source.wandLevel))
			}
		}
	}
	return preserve
}

/** `MissileWeapon.MAX_DURABILITY`. */
export const MAX_DURABILITY = 100

/**
 * `MissileWeapon.durabilityPerUse(level)` for darts, including the
 * `TippedDart` override.
 *
 * - A plain Dart has `baseUses = 1000`; once usages reach 100 upstream returns
 *   exactly 0, so the dart is effectively eternal and never drops durability.
 * - A TippedDart has `baseUses = 1`, `useRoundingInDurabilityCalc = false`, and
 *   round(100 / adjusted use) applies. Durable Tips divides the per-use cost,
 *   which is the same as multiplying the raw usage count.
 * - RotDart overrides `durabilityPerUse` completely: always five uses, and
 *   neither Durable Tips nor Charged Shot changes it.
 * - The charged-shot bonus is `3 + crossbow.buffedLvl()` extra uses.
 *
 * Deliberate omissions (reported by the batch): MagicalHolster durability,
 * Crystal enchant repair and weapon augments are not modelled for thrown
 * weapons in this port.
 */
export function dartDurabilityPerUse(options: DartDurabilityOptions): number {
	if (!isTippedDartType(options.typeId)) return 0
	if (options.typeId === ITEM_IDS.rotDart) return MAX_DURABILITY / 5
	const projectiles = options.durableProjectiles > 0 ? 1.25 + 0.25 * options.durableProjectiles : 1
	const sharp = Math.pow(1.2, Math.max(0, options.sharpshootingLevel))
	const raw = Math.pow(1.5, options.level) * projectiles * sharp
	// `TippedDart.durabilityPerUse`: use = (MAX_DURABILITY / raw) / (1 + DURABLE_TIPS),
	// then `use *= (1 - lotusPreserve)`; usages = round(MAX_DURABILITY / use).
	const preserve = Math.max(0, Math.min(1, options.lotusPreserve ?? 0))
	if (preserve >= 1) return 0
	let usages = Math.max(1, Math.round(raw * (1 + Math.max(0, options.durableTips)) / (1 - preserve)))
	if (options.crossbowLevel !== null && options.chargedShot) usages += 3 + options.crossbowLevel
	if (usages >= 100) return 0
	return MAX_DURABILITY / usages + 0.001
}

/** `Dart.value()` / `TippedDart.value()` before quantity-carrying items divide. */
export function dartValueFactor(typeId: string): number {
	return isTippedDartType(typeId) ? 7.5 : 2.5
}

/** `TippedDart` uses a 7x7 proc area (`PathFinder` distance 3) on Charged Shot. */
export const CHARGED_SHOT_AREA_RADIUS = 3
