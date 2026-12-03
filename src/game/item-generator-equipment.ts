/*
 * Shattered Dungeon Web — concrete melee weapon / armor / missile factories for
 * `items/Generator.java`, including the complete upstream enchantment/glyph
 * random tables.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Item.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/Weapon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/melee/MeleeWeapon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/armor/Armor.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/missiles/MissileWeapon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/trinkets/ParchmentScrap.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/trinkets/Trinket.java
 *   SPD-classes/src/main/java/com/watabou/utils/Random.java
 *
 * Scope
 * -----
 * This batch continues the existing POTION/SCROLL/FOOD/GOLD/RING/WAND factory
 * registry (57 classes) with the 58 registered equipment classes:
 *   32 melee weapons (including MagesStaff and Crossbow), 11 armors,
 *   15 missile weapons (including Dart; the tipped darts are crafted from
 *   seeds via Dart.AC_TIP and are not Generator classes).
 * It never modifies Generator's category tables, the existing factory registry,
 * the loot planner or the content registry.
 *
 * Exact random() contract
 * -----------------------
 * Weapon.random(), Armor.random() and MissileWeapon.random() all share:
 *
 *   Int(4)                         // 75/20/5 level roll
 *   Int(5) when Int(4) == 0
 *   Long()                         // OUTER generator; argument evaluated first
 *   pushGenerator(that long)       // nested generator
 *     Float()                      // effect roll
 *     if effect < 0.3f * ParchmentScrap.curseChanceMultiplier():
 *       Enchantment.randomCurse() -> Int(10)   // or Glyph: Int(8)
 *     else if effect >= 1f - base * ParchmentScrap.enchantChanceMultiplier():
 *       Enchantment.random() -> chances([50,40,10]) then Int(pool size)
 *       Glyph.random()       -> chances([50,40,10]) then Int(pool size)
 *   popGenerator()
 *
 * `base` is 0.1f for weapons/missiles and 0.15f for armor. Level and the
 * effect/affix selection therefore use different generator frames: the outer
 * Long() seed must be drawn before push, and every affix selection draw must
 * happen inside the pushed frame. This module reproduces that nesting exactly.
 *
 * Affix table
 * -----------
 * The complete upstream class pools and their order are in
 * `ENCHANTMENT_AFFIX_POOL` / `GLYPH_AFFIX_POOL`; the factory actually uses them,
 * so this is not a display-only table. Random.element uses uniform Int(poolSize)
 * inside each tier; tiers use the weights [50, 40, 10].
 *
 * Runtime gap policy
 * ------------------
 * The current Web runtime only implements a subset of upstream affixes. This
 * module always rolls the exact upstream class first and stores the exact
 * affix id in the ItemState component metadata:
 *   equipmentAffixId / equipmentAffixClass / equipmentAffixTier /
 *   equipmentAffixRuntimeSupported / equipmentAffixRuntimeId
 * When the runtime has an executable id it is also written to the schema's
 * `enchantment` / `glyph` field. When it does not, that field stays null and
 * `equipmentAffixRuntimeSupported` is false; no other affix (especially not
 * Chilling) is substituted. The metadata lives inside the existing
 * `content:weapon` / `content:armor` / `content:missile` component; content.ts'
 * validator accepts additional fields, so the rolled id survives save/load
 * without adding a new codec or modifying content.ts. Missile weapons have no
 * schema affix field in the current codec, so their roll is always reported as
 * metadata-only even when the same affix is executable on melee weapons.
 */
import type { ContentId, ItemId, ItemLocation, ItemState, JsonObject } from './contracts'
import { CONTENT_CODEC_IDS, type ItemDefinition } from './content'
import { ITEM_DEFINITIONS } from './content-items'
import {
	GENERATOR_ITEM_CLASSES,
	itemRandomProfile,
	type GeneratorCategory,
	type GeneratorItemFactory,
	type GeneratorItemRequest,
	type GeneratorRandom,
} from './item-generator'
import type {
	ItemFactoryCreateOptions,
	ItemGeneratorFactoryDependencies,
} from './item-generator-factories'

export const EQUIPMENT_FACTORY_FAMILIES = Object.freeze(['melee', 'armor', 'missile'] as const)
export type EquipmentFactoryFamily = (typeof EQUIPMENT_FACTORY_FAMILIES)[number]

export const EQUIPMENT_AFFIX_KINDS = Object.freeze(['enchantment', 'glyph'] as const)
export type EquipmentAffixKind = (typeof EQUIPMENT_AFFIX_KINDS)[number]

export const EQUIPMENT_AFFIX_TIERS = Object.freeze(['common', 'uncommon', 'rare', 'curse'] as const)
export type EquipmentAffixTier = (typeof EQUIPMENT_AFFIX_TIERS)[number]

/** `Enchantment.typeChances` and `Armor.Glyph.typeChances`, both [50, 40, 10]. */
export const EQUIPMENT_AFFIX_TYPE_WEIGHTS = Object.freeze([50, 40, 10] as const)

/** A concrete upstream class in one of the four pools. */
export interface EquipmentAffixDefinition {
	/** Stable upstream-derived id (kebab case, e.g. `blazing`, `anti-magic`). */
	readonly affixId: string
	readonly upstreamClass: string
	readonly kind: EquipmentAffixKind
	readonly tier: EquipmentAffixTier
	readonly curse: boolean
	/** Tier weight (50/40/10); 0 for the uniform curse pool. */
	readonly typeWeight: number
	/** Probability of the tier before selecting a member: 0.5/0.4/0.1, 1 for curses. */
	readonly typeChance: number
	readonly poolSize: number
	/** Overall probability conditioned on the matching curse/enchant branch. */
	readonly chance: number
	/**
	 * True when the runtime has an executable schema value for this affix on its
	 * native item kind. `EquipmentAffixRoll` additionally downgrades missile
	 * weapons because `content:missile` has no affix field.
	 */
	readonly runtimeSupported: boolean
	/** Schema value written to `enchantment`/`glyph`; null when unsupported. */
	readonly runtimeId: string | null
	readonly runtimeNote: string
}

export interface EquipmentAffixPool {
	readonly kind: EquipmentAffixKind
	readonly typeWeights: readonly number[]
	readonly typeChances: readonly number[]
	readonly common: readonly EquipmentAffixDefinition[]
	readonly uncommon: readonly EquipmentAffixDefinition[]
	readonly rare: readonly EquipmentAffixDefinition[]
	readonly curses: readonly EquipmentAffixDefinition[]
	/** common + uncommon + rare, in upstream table order. */
	readonly normal: readonly EquipmentAffixDefinition[]
	/** normal + curses. */
	readonly all: readonly EquipmentAffixDefinition[]
}

export interface EquipmentAffixRoll {
	readonly affixId: string
	readonly upstreamClass: string
	readonly kind: EquipmentAffixKind
	readonly tier: EquipmentAffixTier
	readonly curse: boolean
	readonly typeChance: number
	readonly chance: number
	readonly runtimeSupported: boolean
	readonly runtimeId: string | null
	readonly runtimeNote: string
}

export interface EquipmentAffixGap {
	readonly kind: 'unsupported-affix-runtime'
	readonly affixId: string
	readonly upstreamClass: string
	readonly affixKind: EquipmentAffixKind
	readonly tier: EquipmentAffixTier
	readonly note: string
}

export interface EquipmentRandomRoll {
	readonly upstreamClass: string
	readonly contentId: ContentId
	readonly family: EquipmentFactoryFamily
	readonly category: GeneratorCategory
	readonly tier: number | null
	/** MissileWeapon defaultQuantity; 1 for melee/armor. */
	readonly quantity: number
	readonly level: number
	readonly cursed: boolean
	readonly affix: EquipmentAffixRoll | null
	/** Always true here: every upstream random() draw is replayed. */
	readonly streamExact: true
	readonly gaps: readonly EquipmentAffixGap[]
}

export interface StoredEquipmentAffix {
	readonly affixId: string
	readonly upstreamClass: string
	readonly kind: EquipmentAffixKind
	readonly tier: EquipmentAffixTier | null
	readonly runtimeSupported: boolean
	readonly runtimeId: string | null
}

export interface EquipmentItemOutcome {
	readonly item: ItemState
	readonly roll: EquipmentRandomRoll
	readonly storedAffix: StoredEquipmentAffix | null
}

export interface EquipmentFactorySupportEntry {
	readonly upstreamClass: string
	readonly contentId: ContentId
	readonly family: EquipmentFactoryFamily
	readonly category: GeneratorCategory
	readonly tier: number | null
	readonly randomProfile: 'weapon' | 'armor' | 'missile'
	readonly randomCalls: readonly string[]
	readonly quantity: number
	readonly creation: string
}

export type EquipmentFactoryGapKind = 'missing-content-id' | 'missing-content-definition' | 'definition-not-equipment'

export interface EquipmentFactoryGap {
	readonly kind: EquipmentFactoryGapKind
	readonly upstreamClass: string
	readonly category: GeneratorCategory
	readonly tier: number | null
	readonly contentId: ContentId | null
	readonly suggestedContentId: string | null
	readonly note: string
}

export interface EquipmentGeneratorFactoryDependencies extends ItemGeneratorFactoryDependencies {
	/**
	 * ParchmentScrap.buffedLvl(): -1 when the trinket is absent. A function is
	 * read once per factory call so equipping/upgrading the trinket is visible
	 * without rebuilding the registry.
	 */
	readonly parchmentScrapLevel?: number | (() => number)
}

export interface EquipmentRandomOptions {
	/** Absent means -1, matching `Trinket.trinketLevel` with no hero. */
	readonly parchmentScrapLevel?: number
}

export interface EquipmentItemRollOptions extends EquipmentRandomOptions {
	readonly id?: ItemId
	readonly location?: ItemLocation
}

export interface EquipmentGeneratorFactoryRegistry {
	readonly classFactories: Readonly<Record<string, GeneratorItemFactory<ItemState>>>
	readonly supportedClasses: readonly EquipmentFactorySupportEntry[]
	readonly gaps: readonly EquipmentFactoryGap[]
}

/* -------------------------------------------------------------------------- */
/* Affix table                                                                */
/* -------------------------------------------------------------------------- */

interface RuntimeAffixMapping {
	readonly runtimeId: string
	readonly note: string
}

/**
 * Exact ids understood by the local engine/content codec at this commit.
 * Blazing is stored as `burning`, Swiftness as `sprint`, Obfuscation as
 * `obscurity`, and AntiMagic as `antimagic`; these aliases are the runtime's
 * existing vocabulary for the same upstream class, not substitutions with a
 * different enchantment.
 */
const ENCHANTMENT_RUNTIME: Readonly<Record<string, RuntimeAffixMapping>> = Object.freeze({
	Blazing: Object.freeze({ runtimeId: 'burning', note: 'The local engine/content codec calls Blazing "burning"; the rolled upstream class remains Blazing.' }),
	Chilling: Object.freeze({ runtimeId: 'chilling', note: 'Exact runtime id.' }),
	Kinetic: Object.freeze({ runtimeId: 'kinetic', note: 'Exact runtime id.' }),
	Blooming: Object.freeze({ runtimeId: 'blooming', note: 'Exact runtime id.' }),
	Eldritch: Object.freeze({ runtimeId: 'eldritch', note: 'Exact runtime id.' }),
	Projecting: Object.freeze({ runtimeId: 'projecting', note: 'Exact runtime id.' }),
	Corrupting: Object.freeze({ runtimeId: 'corrupting', note: 'Exact runtime id.' }),
	Crystal: Object.freeze({ runtimeId: 'crystal', note: 'Exact runtime id.' }),
	Shocking: Object.freeze({ runtimeId: 'shocking', note: 'Exact runtime id.' }),
	Venomous: Object.freeze({ runtimeId: 'venomous', note: 'Exact runtime id.' }),
	Blocking: Object.freeze({ runtimeId: 'blocking', note: 'Exact runtime id.' }),
	Elastic: Object.freeze({ runtimeId: 'elastic', note: 'Exact runtime id.' }),
	Lucky: Object.freeze({ runtimeId: 'lucky', note: 'Exact runtime id.' }),
	Unstable: Object.freeze({ runtimeId: 'unstable', note: 'Exact runtime id.' }),
	Grim: Object.freeze({ runtimeId: 'grim', note: 'Exact runtime id.' }),
	Vampiric: Object.freeze({ runtimeId: 'vampiric', note: 'Exact runtime id.' }),
	Vorpal: Object.freeze({ runtimeId: 'vorpal', note: 'Exact runtime id.' }),
	Polarized: Object.freeze({ runtimeId: 'polarized', note: 'Exact runtime id. Curse enchantment: the strike is either zeroed or rounded to 1.5x before the hit lands.' }),
	Friendly: Object.freeze({ runtimeId: 'friendly', note: 'Exact runtime id. Curse enchantment: a charmed attacker deals no damage to its charmer, otherwise 1/10 chance to charm both ways.' }),
	Pressurized: Object.freeze({ runtimeId: 'pressurized', note: 'Exact runtime id. Curse enchantment: 1/8 chance to drop a GeyserTrap under the defender.' }),
	Displacing: Object.freeze({ runtimeId: 'displacing', note: 'Exact runtime id. Curse enchantment: 1/12 chance to teleport the defender away.' }),
	Dazzling: Object.freeze({ runtimeId: 'dazzling', note: 'Exact runtime id. Curse enchantment: 1/10 chance to blind everyone who can see the defender.' }),
	Wayward: Object.freeze({ runtimeId: 'wayward', note: 'Exact runtime id. Curse enchantment: 1/4 chance to toggle a 10-turn debuff that divides weapon accuracy by 5.' }),
	Wondrous: Object.freeze({ runtimeId: 'wondrous', note: 'Exact runtime id. Curse enchantment: 1/8 chance to fire a random CursedWand effect at the defender.' }),
	Sacrificial: Object.freeze({ runtimeId: 'sacrificial', note: 'Exact runtime id. Curse enchantment: 1/10 chance to bleed the wielder for (HP/HT)^2*HT/8, scaled by the second roll.' }),
	Explosive: Object.freeze({ runtimeId: 'explosive', note: 'Exact runtime id. Curse enchantment: each hit burns IntRange(0,10)*mult durability, detonating a range-1 bomb at 0.' }),
	Annoying: Object.freeze({ runtimeId: 'annoying', note: 'Exact runtime id. Curse enchantment: 1/20 chance to beckon every mob to the hero and break invisibility.' }),
})

const GLYPH_RUNTIME: Readonly<Record<string, RuntimeAffixMapping>> = Object.freeze({
	Obfuscation: Object.freeze({ runtimeId: 'obscurity', note: 'The local engine calls Obfuscation "obscurity"; the rolled upstream class remains Obfuscation.' }),
	Swiftness: Object.freeze({ runtimeId: 'sprint', note: 'The local engine calls Swiftness "sprint"; the rolled upstream class remains Swiftness.' }),
	Viscosity: Object.freeze({ runtimeId: 'viscosity', note: 'Exact runtime id.' }),
	Brimstone: Object.freeze({ runtimeId: 'brimstone', note: 'Exact runtime id.' }),
	Stone: Object.freeze({ runtimeId: 'stone', note: 'Exact runtime id.' }),
	Entanglement: Object.freeze({ runtimeId: 'entanglement', note: 'Exact runtime id.' }),
	Repulsion: Object.freeze({ runtimeId: 'repulsion', note: 'Exact runtime id.' }),
	Flow: Object.freeze({ runtimeId: 'flow', note: 'Exact runtime id.' }),
	Camouflage: Object.freeze({ runtimeId: 'camouflage', note: 'Exact runtime id.' }),
	Potential: Object.freeze({ runtimeId: 'potential', note: 'Exact runtime id.' }),
	Affection: Object.freeze({ runtimeId: 'affection', note: 'Exact runtime id.' }),
	AntiMagic: Object.freeze({ runtimeId: 'antimagic', note: 'The local engine/content codec calls AntiMagic "antimagic"; the rolled upstream class remains AntiMagic.' }),
	Thorns: Object.freeze({ runtimeId: 'thorns', note: 'Exact runtime id.' }),
	Bulk: Object.freeze({ runtimeId: 'bulk', note: 'Exact runtime id.' }),
	Metabolism: Object.freeze({ runtimeId: 'metabolism', note: 'Exact runtime id.' }),
	Displacement: Object.freeze({ runtimeId: 'displacement', note: 'Exact runtime id.' }),
	Corrosion: Object.freeze({ runtimeId: 'corrosion', note: 'Exact runtime id.' }),
	AntiEntropy: Object.freeze({ runtimeId: 'anti-entropy', note: 'Kebab-case runtime id.' }),
	Overgrowth: Object.freeze({ runtimeId: 'overgrowth', note: 'Exact runtime id.' }),
	Stench: Object.freeze({ runtimeId: 'stench', note: 'Exact runtime id.' }),
	Multiplicity: Object.freeze({ runtimeId: 'multiplicity', note: 'Exact runtime id.' }),
})

interface RawAffixPools {
	readonly common: readonly string[]
	readonly uncommon: readonly string[]
	readonly rare: readonly string[]
	readonly curses: readonly string[]
}

/** Exact `Weapon.Enchantment` arrays and order. */
const ENCHANTMENT_RAW: RawAffixPools = Object.freeze({
	common: Object.freeze(['Blazing', 'Chilling', 'Kinetic', 'Shocking', 'Venomous']),
	uncommon: Object.freeze(['Blocking', 'Blooming', 'Eldritch', 'Elastic', 'Lucky', 'Projecting', 'Unstable', 'Vorpal']),
	rare: Object.freeze(['Corrupting', 'Crystal', 'Grim', 'Vampiric']),
	curses: Object.freeze([
		'Annoying', 'Displacing', 'Dazzling', 'Explosive', 'Friendly',
		'Polarized', 'Pressurized', 'Sacrificial', 'Wayward', 'Wondrous',
	]),
})

/** Exact `Armor.Glyph` arrays and order. */
const GLYPH_RAW: RawAffixPools = Object.freeze({
	common: Object.freeze(['Obfuscation', 'Swiftness', 'Viscosity', 'Potential']),
	uncommon: Object.freeze(['Brimstone', 'Stone', 'Entanglement', 'Repulsion', 'Camouflage', 'Flow']),
	rare: Object.freeze(['Affection', 'AntiMagic', 'Thorns']),
	curses: Object.freeze([
		'AntiEntropy', 'Corrosion', 'Displacement', 'Metabolism',
		'Multiplicity', 'Stench', 'Overgrowth', 'Bulk',
	]),
})

function kebabCase(className: string): string {
	return className
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
		.toLowerCase()
}

function buildAffix(
	kind: EquipmentAffixKind,
	upstreamClass: string,
	tier: EquipmentAffixTier,
	typeWeight: number,
	poolSize: number,
): EquipmentAffixDefinition {
	const runtime = kind === 'enchantment' ? ENCHANTMENT_RUNTIME[upstreamClass] : GLYPH_RUNTIME[upstreamClass]
	const typeChance = tier === 'curse' ? 1 : typeWeight / 100
	return Object.freeze({
		affixId: kebabCase(upstreamClass),
		upstreamClass,
		kind,
		tier,
		curse: tier === 'curse',
		typeWeight,
		typeChance,
		poolSize,
		chance: typeChance / poolSize,
		runtimeSupported: runtime !== undefined,
		runtimeId: runtime?.runtimeId ?? null,
		runtimeNote: runtime?.note ?? `The local runtime has no executable ${kind} for ${upstreamClass}; the exact affix id is stored as metadata and the schema field stays null.`,
	})
}

function buildAffixPool(kind: EquipmentAffixKind, raw: RawAffixPools): EquipmentAffixPool {
	const tiers: Readonly<Record<'common' | 'uncommon' | 'rare', readonly string[]>> = {
		common: raw.common,
		uncommon: raw.uncommon,
		rare: raw.rare,
	}
	const buildTier = (tier: 'common' | 'uncommon' | 'rare', index: number): readonly EquipmentAffixDefinition[] =>
		Object.freeze(tiers[tier].map(upstreamClass =>
			buildAffix(kind, upstreamClass, tier, EQUIPMENT_AFFIX_TYPE_WEIGHTS[index]!, tiers[tier].length),
		))
	const common = buildTier('common', 0)
	const uncommon = buildTier('uncommon', 1)
	const rare = buildTier('rare', 2)
	const curses = Object.freeze(raw.curses.map(upstreamClass =>
		buildAffix(kind, upstreamClass, 'curse', 0, raw.curses.length),
	))
	return Object.freeze({
		kind,
		typeWeights: EQUIPMENT_AFFIX_TYPE_WEIGHTS,
		typeChances: Object.freeze([0.5, 0.4, 0.1]),
		common,
		uncommon,
		rare,
		curses,
		normal: Object.freeze([...common, ...uncommon, ...rare]),
		all: Object.freeze([...common, ...uncommon, ...rare, ...curses]),
	})
}

export const ENCHANTMENT_AFFIX_POOL: EquipmentAffixPool = buildAffixPool('enchantment', ENCHANTMENT_RAW)
export const GLYPH_AFFIX_POOL: EquipmentAffixPool = buildAffixPool('glyph', GLYPH_RAW)

export const EQUIPMENT_AFFIXES: readonly EquipmentAffixDefinition[] = Object.freeze([
	...ENCHANTMENT_AFFIX_POOL.all,
	...GLYPH_AFFIX_POOL.all,
])

const AFFIX_BY_ID: ReadonlyMap<string, EquipmentAffixDefinition> = new Map(
	EQUIPMENT_AFFIXES.map(affix => [affix.affixId, affix] as const),
)

export function equipmentAffix(affixId: string): EquipmentAffixDefinition | undefined {
	return AFFIX_BY_ID.get(affixId)
}

/* -------------------------------------------------------------------------- */
/* ParchmentScrap                                                             */
/* -------------------------------------------------------------------------- */

export interface ParchmentScrapMultipliers {
	readonly enchant: number
	readonly curse: number
}

/**
 * `ParchmentScrap.enchantChanceMultiplier(level)` and
 * `curseChanceMultiplier(level)`, with the switch `default: 1` branch preserved.
 * `-1` (trinket absent) also falls through to 1/1.
 */
export function parchmentScrapMultipliers(level: number): ParchmentScrapMultipliers {
	if (!Number.isSafeInteger(level) || level < -1) {
		throw new Error('ParchmentScrap level must be -1 or a non-negative safe integer')
	}
	switch (level) {
		case 0: return Object.freeze({ enchant: 2, curse: 1.5 })
		case 1: return Object.freeze({ enchant: 4, curse: 2 })
		case 2: return Object.freeze({ enchant: 7, curse: 1 })
		case 3: return Object.freeze({ enchant: 10, curse: 0 })
		default: return Object.freeze({ enchant: 1, curse: 1 })
	}
}

/* -------------------------------------------------------------------------- */
/* Equipment class support / gaps                                             */
/* -------------------------------------------------------------------------- */

function familyFor(category: GeneratorCategory): EquipmentFactoryFamily | null {
	if (category === 'ARMOR') return 'armor'
	if (category.startsWith('WEP_')) return 'melee'
	if (category.startsWith('MIS_')) return 'missile'
	return null
}

function expectedDefinitionCategory(family: EquipmentFactoryFamily): string {
	return family === 'armor' ? 'armor' : 'weapon'
}

function expectedWeaponClass(family: EquipmentFactoryFamily): 'melee' | 'missile' | null {
	if (family === 'melee') return 'melee'
	if (family === 'missile') return 'missile'
	return null
}

/** `itemRandomProfile` calls melee equipment `weapon`; missile keeps `missile`. */
function expectedRandomProfile(family: EquipmentFactoryFamily): 'weapon' | 'armor' | 'missile' {
	if (family === 'armor') return 'armor'
	if (family === 'missile') return 'missile'
	return 'weapon'
}

const DEFINITIONS = ITEM_DEFINITIONS as Readonly<Record<string, ItemDefinition | undefined>>

const SUPPORT: EquipmentFactorySupportEntry[] = []
const GAPS: EquipmentFactoryGap[] = []

for (const info of GENERATOR_ITEM_CLASSES) {
	const family = info.category === null ? null : familyFor(info.category)
	if (family === null || info.category === null) continue
	if (info.contentId === null) {
		GAPS.push(Object.freeze({
			kind: 'missing-content-id',
			upstreamClass: info.upstreamClass,
			category: info.category,
			tier: info.tier,
			contentId: null,
			suggestedContentId: info.suggestedContentId,
			note: `${info.upstreamClass} has no ITEM_IDS entry; no equipment factory is registered and no other weapon/armor/missile is substituted.`,
		}))
		continue
	}
	const contentId = info.contentId
	const definition = DEFINITIONS[contentId]
	if (definition === undefined) {
		GAPS.push(Object.freeze({
			kind: 'missing-content-definition',
			upstreamClass: info.upstreamClass,
			category: info.category,
			tier: info.tier,
			contentId,
			suggestedContentId: info.suggestedContentId,
			note: `${info.upstreamClass} maps to ${contentId}, but content-items.ts exports no definition for it; no factory is registered.`,
		}))
		continue
	}
	if (definition.status === 'unimplemented') {
		GAPS.push(Object.freeze({
			kind: 'definition-not-equipment',
			upstreamClass: info.upstreamClass,
			category: info.category,
			tier: info.tier,
			contentId,
			suggestedContentId: info.suggestedContentId,
			note: `${info.upstreamClass} definition ${contentId} is marked unimplemented; no factory is registered.`,
		}))
		continue
	}
	if (definition.category !== expectedDefinitionCategory(family)) {
		GAPS.push(Object.freeze({
			kind: 'definition-not-equipment',
			upstreamClass: info.upstreamClass,
			category: info.category,
			tier: info.tier,
			contentId,
			suggestedContentId: info.suggestedContentId,
			note: `${info.upstreamClass} definition ${contentId} has category ${definition.category}, expected ${expectedDefinitionCategory(family)}; no factory is registered.`,
		}))
		continue
	}
	const weaponClass = expectedWeaponClass(family)
	if (weaponClass !== null && definition.weapon?.weaponClass !== weaponClass) {
		GAPS.push(Object.freeze({
			kind: 'definition-not-equipment',
			upstreamClass: info.upstreamClass,
			category: info.category,
			tier: info.tier,
			contentId,
			suggestedContentId: info.suggestedContentId,
			note: `${info.upstreamClass} definition ${contentId} has weaponClass ${definition.weapon?.weaponClass ?? 'none'}, expected ${weaponClass}; no factory is registered.`,
		}))
		continue
	}
	const profile = itemRandomProfile(info.upstreamClass)
	const expectedProfile = expectedRandomProfile(family)
	if (profile.name !== expectedProfile) {
		GAPS.push(Object.freeze({
			kind: 'definition-not-equipment',
			upstreamClass: info.upstreamClass,
			category: info.category,
			tier: info.tier,
			contentId,
			suggestedContentId: info.suggestedContentId,
			note: `${info.upstreamClass} Generator profile is ${profile.name}, expected ${expectedProfile}; the factory cannot claim the exact random() sequence.`,
		}))
		continue
	}
	const quantity = family === 'missile' ? definition.weapon?.defaultQuantity ?? 1 : 1
	SUPPORT.push(Object.freeze({
		upstreamClass: info.upstreamClass,
		contentId,
		family,
		category: info.category,
		tier: info.tier,
		randomProfile: expectedProfile,
		randomCalls: profile.draws,
		quantity,
		creation: family === 'armor'
			? `createItem(${contentId}, id, location, 1, { level, cursed }) then content:armor.glyph/metadata`
			: family === 'missile'
				? `createItem(${contentId}, id, location, ${quantity}, { level, cursed }) then content:missile metadata only (no schema affix field)`
				: `createItem(${contentId}, id, location, ${quantity}, { level, cursed }) then content:weapon.enchantment/metadata`,
	}))
}

export const EQUIPMENT_FACTORY_SUPPORTED_CLASSES: readonly EquipmentFactorySupportEntry[] =
	Object.freeze(SUPPORT.map(entry => Object.freeze(entry)))

export const EQUIPMENT_FACTORY_GAPS: readonly EquipmentFactoryGap[] =
	Object.freeze(GAPS.map(gap => Object.freeze(gap)))

const SUPPORT_BY_NAME: ReadonlyMap<string, EquipmentFactorySupportEntry> = new Map(
	EQUIPMENT_FACTORY_SUPPORTED_CLASSES.map(entry => [entry.upstreamClass, entry] as const),
)

const SUPPORT_BY_CONTENT_ID: ReadonlyMap<ContentId, EquipmentFactorySupportEntry> = new Map(
	EQUIPMENT_FACTORY_SUPPORTED_CLASSES.map(entry => [entry.contentId, entry] as const),
)

/** Upstream factory class for a generated equipment content id. */
export function equipmentUpstreamClassFor(contentId: ContentId): string {
	const support = SUPPORT_BY_CONTENT_ID.get(contentId)
	if (support === undefined) throw new Error(`${contentId} has no equipment factory class`)
	return support.upstreamClass
}

export function equipmentFactorySupport(upstreamClass: string): EquipmentFactorySupportEntry | undefined {
	return SUPPORT_BY_NAME.get(upstreamClass)
}

export function isEquipmentFactorySupported(upstreamClass: string): boolean {
	return SUPPORT_BY_NAME.has(upstreamClass)
}

/* -------------------------------------------------------------------------- */
/* Exact random() replay                                                      */
/* -------------------------------------------------------------------------- */

const FLOAT_0_3 = Math.fround(0.3)
const FLOAT_0_1 = Math.fround(0.1)
const FLOAT_0_15 = Math.fround(0.15)

function f32(value: number): number {
	return Math.fround(value)
}

function rollLevel(rng: GeneratorRandom): number {
	let level = 0
	// Upstream checks the first draw before evaluating the second.
	if (rng.Int(4) === 0) {
		level++
		if (rng.Int(5) === 0) level++
	}
	return level
}

function affixPool(kind: EquipmentAffixKind): EquipmentAffixPool {
	return kind === 'enchantment' ? ENCHANTMENT_AFFIX_POOL : GLYPH_AFFIX_POOL
}

function pickPoolMember(
	rng: GeneratorRandom,
	pool: readonly EquipmentAffixDefinition[],
	label: string,
): EquipmentAffixDefinition {
	const index = rng.Int(pool.length)
	if (!Number.isInteger(index) || index < 0 || index >= pool.length) {
		throw new Error(`${label} Int(${pool.length}) returned ${index}`)
	}
	return pool[index]!
}

function rolledAffix(definition: EquipmentAffixDefinition): EquipmentAffixRoll {
	return Object.freeze({
		affixId: definition.affixId,
		upstreamClass: definition.upstreamClass,
		kind: definition.kind,
		tier: definition.tier,
		curse: definition.curse,
		typeChance: definition.typeChance,
		chance: definition.chance,
		runtimeSupported: definition.runtimeSupported,
		runtimeId: definition.runtimeId,
		runtimeNote: definition.runtimeNote,
	})
}

/**
 * `Weapon.Enchantment.random()` / `Armor.Glyph.random()`: tier chances then a
 * uniform pool pick. `toIgnoreUpstreamClass` mirrors the varargs `toIgnore`
 * used by `Weapon.enchant()`/`Armor.inscribe()`, which pass the old affix
 * class so a forced reroll cannot pick the same class again. If the tier is
 * emptied by the exclusion, upstream calls `random()` again from the top.
 */
export function rollNormalAffix(
	rng: GeneratorRandom,
	kind: EquipmentAffixKind,
	toIgnoreUpstreamClass?: string,
): EquipmentAffixRoll {
	const pool = affixPool(kind)
	const tierIndex = rng.chances(pool.typeWeights)
	if (!Number.isInteger(tierIndex) || tierIndex < 0 || tierIndex >= 3) {
		throw new Error(`${kind} chances(${pool.typeWeights.join(',')}) returned ${tierIndex}`)
	}
	const tier = (['common', 'uncommon', 'rare'] as const)[tierIndex]!
	const candidates = toIgnoreUpstreamClass === undefined
		? pool[tier]
		: pool[tier].filter(definition => definition.upstreamClass !== toIgnoreUpstreamClass)
	if (candidates.length === 0) return rollNormalAffix(rng, kind)
	const definition = pickPoolMember(rng, candidates, `${kind}.${tier}`)
	return rolledAffix(definition)
}

/**
 * `Weapon.Enchantment.randomCurse()` / `Armor.Glyph.randomCurse()`:
 * `Random.element(curses)` is a uniform `Int(pool.length)`. Exported because
 * `SacrificeRoom.prize` rolls a curse on the outer stream after the weapon's
 * own pushed `random()` stream.
 */
export function rollCurseAffix(rng: GeneratorRandom, kind: EquipmentAffixKind): EquipmentAffixRoll {
	const pool = affixPool(kind)
	return rolledAffix(pickPoolMember(rng, pool.curses, `${kind}.curse`))
}

interface EffectRollResult {
	readonly cursed: boolean
	readonly affix: EquipmentAffixRoll | null
}

/**
 * `Random.Long()` -> `pushGenerator(seed)` -> effect Float and (conditional)
 * affix selection -> `popGenerator()`.
 */
function rollEffect(
	rng: GeneratorRandom,
	family: EquipmentFactoryFamily,
	multipliers: ParchmentScrapMultipliers,
): EffectRollResult {
	const kind: EquipmentAffixKind = family === 'armor' ? 'glyph' : 'enchantment'
	const seed = rng.Long()
	rng.pushGenerator(seed)
	try {
		// Random.Float() is a Java float; GameRandom returns f32 already, but
		// fround keeps a scripted test RNG on the same boundary.
		const effectRoll = f32(rng.Float())
		const curseChance = f32(FLOAT_0_3 * f32(multipliers.curse))
		const enchantBase = family === 'armor' ? FLOAT_0_15 : FLOAT_0_1
		const enchantChance = f32(1 - f32(enchantBase * f32(multipliers.enchant)))
		if (effectRoll < curseChance) {
			return { cursed: true, affix: rollCurseAffix(rng, kind) }
		}
		if (effectRoll >= enchantChance) {
			return { cursed: false, affix: rollNormalAffix(rng, kind) }
		}
		return { cursed: false, affix: null }
	} finally {
		rng.popGenerator()
	}
}

/**
 * Pure replay of the upstream `random()` draws. The caller owns createItem.
 * The returned affix keeps the exact upstream class/id even when the local
 * runtime cannot execute it; `gaps` names that runtime limitation.
 */
export function rollEquipmentRandom(
	upstreamClass: string,
	rng: GeneratorRandom,
	options: EquipmentRandomOptions = {},
): EquipmentRandomRoll {
	const support = SUPPORT_BY_NAME.get(upstreamClass)
	if (support === undefined) {
		throw new Error(`${upstreamClass} is not a supported equipment factory class`)
	}
	const level = rollLevel(rng)
	const multipliers = parchmentScrapMultipliers(options.parchmentScrapLevel ?? -1)
	const effect = rollEffect(rng, support.family, multipliers)
	// `content:missile` has no enchantment/glyph schema field in the current
	// content codec, and the engine has no thrown-weapon affix proc. Keep the
	// exact rolled id in metadata, but report it as a runtime gap for missiles.
	const missileAffixGap = support.family === 'missile' && effect.affix !== null
	const affix = effect.affix === null
		? null
		: Object.freeze({
			...effect.affix,
			runtimeSupported: effect.affix.runtimeSupported && !missileAffixGap,
			runtimeId: missileAffixGap ? null : effect.affix.runtimeId,
			runtimeNote: missileAffixGap
				? `${effect.affix.runtimeNote} The current content:missile codec has no enchantment field and the engine has no thrown-weapon affix proc, so this is metadata-only.`
				: effect.affix.runtimeNote,
		})
	const gaps: EquipmentAffixGap[] = []
	if (affix !== null && !affix.runtimeSupported) {
		gaps.push(Object.freeze({
			kind: 'unsupported-affix-runtime',
			affixId: affix.affixId,
			upstreamClass: affix.upstreamClass,
			affixKind: affix.kind,
			tier: affix.tier,
			note: `Rolled ${affix.upstreamClass} (${affix.affixId}). ${affix.runtimeNote} No substitute affix is used.`,
		}))
	}
	return Object.freeze({
		upstreamClass: support.upstreamClass,
		contentId: support.contentId,
		family: support.family,
		category: support.category,
		tier: support.tier,
		quantity: support.quantity,
		level,
		cursed: effect.cursed,
		affix,
		streamExact: true,
		gaps: Object.freeze(gaps),
	})
}

/* -------------------------------------------------------------------------- */
/* ItemState components                                                       */
/* -------------------------------------------------------------------------- */

function affixComponentType(family: EquipmentFactoryFamily): string {
	if (family === 'armor') return CONTENT_CODEC_IDS.armor
	if (family === 'missile') return CONTENT_CODEC_IDS.missile
	return CONTENT_CODEC_IDS.weapon
}

/** Missile items have no executable affix field in the current content codec. */
function affixSchemaField(family: EquipmentFactoryFamily): 'glyph' | 'enchantment' | null {
	if (family === 'armor') return 'glyph'
	if (family === 'missile') return null
	return 'enchantment'
}

/**
 * Writes the runtime schema value plus the exact upstream-affix metadata into
 * the existing content component. The component is cloned, so callers keep
 * immutable ItemState-style values.
 */
export function attachEquipmentAffix(
	item: ItemState,
	affix: EquipmentAffixRoll | null,
	family: EquipmentFactoryFamily,
): ItemState {
	if (affix === null) return item
	const typeId = affixComponentType(family)
	const index = item.components.findIndex(component => component.typeId === typeId)
	if (index < 0) {
		throw new Error(`${item.typeId} has no ${typeId} component to attach ${affix.upstreamClass}`)
	}
	const component = item.components[index]!
	const schemaField = affixSchemaField(family)
	const data: JsonObject = {
		...component.data,
		equipmentAffixId: affix.affixId,
		equipmentAffixClass: affix.upstreamClass,
		equipmentAffixTier: affix.tier,
		equipmentAffixRuntimeSupported: affix.runtimeSupported,
		...(affix.runtimeId === null ? {} : { equipmentAffixRuntimeId: affix.runtimeId }),
		...(affix.runtimeSupported && affix.runtimeId !== null && schemaField !== null
			? { [schemaField]: affix.runtimeId }
			: {}),
	}
	// Keep the ItemState object graph mutable, exactly like content.createItem:
	// engine item actions assign into component.data (enchant/inscribe/upgrade).
	const components = item.components.map((entry, componentIndex) =>
		componentIndex === index ? { ...entry, data } : entry,
	)
	return { ...item, components }
}

/**
 * Reads the module metadata back from an ItemState. Returns null for items that
 * were not created by this factory (including engine-applied enchantments that
 * have no upstream-affix metadata).
 */
export function storedEquipmentAffix(item: ItemState): StoredEquipmentAffix | null {
	for (const component of item.components) {
		if (
			component.typeId !== CONTENT_CODEC_IDS.weapon
			&& component.typeId !== CONTENT_CODEC_IDS.armor
			&& component.typeId !== CONTENT_CODEC_IDS.missile
		) continue
		const data = component.data
		const affixId = data.equipmentAffixId
		const upstreamClass = data.equipmentAffixClass
		if (typeof affixId !== 'string' || typeof upstreamClass !== 'string') continue
		const rawTier = data.equipmentAffixTier
		const tier = typeof rawTier === 'string' && (EQUIPMENT_AFFIX_TIERS as readonly string[]).includes(rawTier)
			? rawTier as EquipmentAffixTier
			: null
		const rawRuntimeId = data.equipmentAffixRuntimeId
		return Object.freeze({
			affixId,
			upstreamClass,
			kind: component.typeId === CONTENT_CODEC_IDS.armor ? 'glyph' : 'enchantment',
			tier,
			runtimeSupported: data.equipmentAffixRuntimeSupported === true,
			runtimeId: typeof rawRuntimeId === 'string' ? rawRuntimeId : null,
		})
	}
	return null
}

/** Materializes an already-rolled item through the injected content factory. */
export function materializeEquipmentRoll(
	roll: EquipmentRandomRoll,
	dependencies: EquipmentGeneratorFactoryDependencies,
	id: ItemId,
	location: ItemLocation,
): ItemState {
	const options: ItemFactoryCreateOptions = { level: roll.level, cursed: roll.cursed }
	const item = dependencies.createItem(roll.contentId, id, location, roll.quantity, options)
	return attachEquipmentAffix(item, roll.affix, roll.family)
}

function resolveLocation(dependencies: EquipmentGeneratorFactoryDependencies): ItemLocation {
	const location = dependencies.location
	return typeof location === 'function' ? location() : location
}

function readParchmentScrapLevel(dependencies: EquipmentGeneratorFactoryDependencies): number {
	const value = dependencies.parchmentScrapLevel
	const level = typeof value === 'function' ? value() : value ?? -1
	if (!Number.isSafeInteger(level) || level < -1) {
		throw new Error('EquipmentGeneratorFactoryDependencies.parchmentScrapLevel must be -1 or a non-negative safe integer')
	}
	return level
}

/**
 * Roll and create one equipment item through the injected real content factory.
 * Tests and the engine can call this directly when they need the exact rolled
 * affix id (including unsupported-runtime ids) before it is stored.
 */
export function rollEquipmentItem(
	upstreamClass: string,
	rng: GeneratorRandom,
	dependencies: EquipmentGeneratorFactoryDependencies,
	options: EquipmentItemRollOptions = {},
): EquipmentItemOutcome {
	const support = SUPPORT_BY_NAME.get(upstreamClass)
	if (support === undefined) {
		throw new Error(`${upstreamClass} is not a supported equipment factory class`)
	}
	const roll = rollEquipmentRandom(upstreamClass, rng, {
		parchmentScrapLevel: options.parchmentScrapLevel ?? readParchmentScrapLevel(dependencies),
	})
	const item = materializeEquipmentRoll(
		roll,
		dependencies,
		options.id ?? dependencies.nextItemId(),
		options.location ?? resolveLocation(dependencies),
	)
	return Object.freeze({ item, roll, storedAffix: storedEquipmentAffix(item) })
}

/* -------------------------------------------------------------------------- */
/* Factory registry                                                           */
/* -------------------------------------------------------------------------- */

function requireRequest(request: GeneratorItemRequest, expected: EquipmentFactorySupportEntry): void {
	if (request.upstreamClass !== expected.upstreamClass) {
		throw new Error(
			`Equipment factory for ${expected.upstreamClass} received ${request.upstreamClass}; registry keys and request classes must match`,
		)
	}
}

/**
 * Build the class-factory map for all 56 registered equipment classes. The
 * caller injects `createItem` (tests use playtestContent.createItem) and owns
 * id/location allocation.
 */
export function createEquipmentGeneratorFactoryRegistry(
	dependencies: EquipmentGeneratorFactoryDependencies,
): EquipmentGeneratorFactoryRegistry {
	if (!dependencies || typeof dependencies !== 'object') {
		throw new Error('EquipmentGeneratorFactoryDependencies are required')
	}
	if (typeof dependencies.createItem !== 'function') {
		throw new Error('EquipmentGeneratorFactoryDependencies.createItem must be a function')
	}
	if (typeof dependencies.nextItemId !== 'function') {
		throw new Error('EquipmentGeneratorFactoryDependencies.nextItemId must be a function')
	}
	const location = dependencies.location
	if (location === undefined || location === null) {
		throw new Error('EquipmentGeneratorFactoryDependencies.location is required')
	}
	if (typeof location !== 'function' && typeof location !== 'object') {
		throw new Error('EquipmentGeneratorFactoryDependencies.location must be a location or a function')
	}

	const factories: Record<string, GeneratorItemFactory<ItemState>> = {}
	for (const expected of EQUIPMENT_FACTORY_SUPPORTED_CLASSES) {
		factories[expected.upstreamClass] = (request, rng) => {
			requireRequest(request, expected)
			const outcome = rollEquipmentItem(expected.upstreamClass, rng, dependencies)
			return {
				item: outcome.item,
				upstreamClass: expected.upstreamClass,
				contentId: expected.contentId,
			}
		}
	}
	return Object.freeze({
		classFactories: Object.freeze(factories),
		supportedClasses: EQUIPMENT_FACTORY_SUPPORTED_CLASSES,
		gaps: EQUIPMENT_FACTORY_GAPS,
	})
}
