/*
 * Shattered Dungeon Web — plant runtime domain.
 *
 * Derived from the pinned upstream commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/plants/Plant.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/plants/{Rotberry,
 *     Firebloom,Swiftthistle,Sungrass,Icecap,Stormvine,Sorrowmoss,Mageroyal,
 *     Earthroot,Starflower,Fadeleaf,Blindweed,BlandfruitBush}.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/wands/
 *     WandOfRegrowth.java (Dewcatcher, Seedpod, Lotus)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Level.java
 *     plant(), uproot(), pressCell(), occupyCell() and the grass branch
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/features/
 *     HighGrass.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/hero/Hero.java
 *     canSelfTrample()/actMove()
 *
 * This module is a source-faithful rule slice, not an engine integration. It
 * owns the plant state machine, the trigger/wither ordering, every plant's
 * target selection and effect parameters, seed throwing/planting, high-grass
 * trampling and Swiftthistle's delayed presses. Every world mutation goes
 * through an explicit PlantWorldContext callback; nothing here imports the
 * engine, generation, content registry, renderer or Vue.
 *
 * Deliberate boundary choices:
 *  - RNG draws owned by plant rules use the injected PlantRng. Random seed and
 *    random stone selection is a `dropItem({kind:'random-seed'|'random-stone'})`
 *    callback at the exact upstream call position, so the generator deck keeps
 *    owning its own shuffle state. Callers must use the same generator stack.
 *  - Sound/particle/UI calls are presentation-only and are not part of the
 *    authoritative state. The one upstream presentation RNG draw (trample
 *    sound pitch in pressCell during TimeBubble/time freeze) is deliberately
 *    not taken from gameplay RNG; see PLANTS_KNOWN_GAPS.
 *  - No Frostcap or Dreamfoil class exists in the pinned upstream. Icecap is
 *    the frost plant and Fadeleaf is the teleport plant.
 */

import { Terrain } from './terrain'

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

/** Exact pinned upstream Plant subclasses, including WandOfRegrowth's nested plants. */
export type PlantKind =
	| 'rotberry'
	| 'firebloom'
	| 'swiftthistle'
	| 'sungrass'
	| 'icecap'
	| 'stormvine'
	| 'sorrowmoss'
	| 'mageroyal'
	| 'earthroot'
	| 'starflower'
	| 'fadeleaf'
	| 'blindweed'
	| 'blandfruit-bush'
	| 'dewcatcher'
	| 'seedpod'

/** Every Plant.Seed subclass in the pinned source, including never-dropped ones. */
export type PlantSeedKind =
	| 'rotberry-seed'
	| 'sungrass-seed'
	| 'fadeleaf-seed'
	| 'icecap-seed'
	| 'firebloom-seed'
	| 'sorrowmoss-seed'
	| 'swiftthistle-seed'
	| 'blindweed-seed'
	| 'stormvine-seed'
	| 'earthroot-seed'
	| 'mageroyal-seed'
	| 'starflower-seed'
	| 'blandfruit-bush-seed'
	| 'dewcatcher-seed'
	| 'seedpod-seed'

export type PlantHeroClass = 'warrior' | 'duelist' | 'mage' | 'rogue' | 'huntress' | 'cleric'

export type PlantSubclass =
	| 'none'
	| 'berserker'
	| 'gladiator'
	| 'battlemage'
	| 'warlock'
	| 'assassin'
	| 'freerunner'
	| 'sniper'
	| 'warden'
	| 'champion'
	| 'monk'
	| 'priest'
	| 'paladin'

export type PlantMobState = 'sleeping' | 'wandering' | 'hunting' | 'fleeing' | 'passive'

export interface PlantHero {
	readonly kind: 'hero'
	readonly id: number
	readonly pos: number
	readonly hp: number
	readonly ht: number
	readonly heroClass: PlantHeroClass
	readonly subclass: PlantSubclass
	readonly level: number
	readonly speed: number
	readonly rooted: boolean
	readonly flying: boolean
}

export interface PlantMob {
	readonly kind: 'mob'
	readonly id: number
	readonly pos: number
	readonly hp: number
	readonly ht: number
	readonly immovable: boolean
	readonly state: PlantMobState
}

export type PlantChar = PlantHero | PlantMob

export interface PlantState {
	readonly kind: PlantKind
	readonly pos: number
}

export interface PlantLotus {
	readonly pos: number
	readonly wandLevel: number
}

export interface PlantTrapInfo {
	readonly disarmedByActivation: boolean
}

export type PlantTalent = 'barkskin' | 'natures-aid' | 'natures-bounty'

export type PlantLevelKind = 'regular' | 'mining' | 'vault'

/** Buffs removed by PotionOfHealing.cure(), which Mageroyal reuses verbatim. */
export type PlantCuredBuff =
	| 'poison'
	| 'cripple'
	| 'weakness'
	| 'vulnerable'
	| 'bleeding'
	| 'blindness'
	| 'drowsy'
	| 'slow'
	| 'vertigo'

export type PlantDropItem =
	| { readonly kind: 'seed'; readonly seed: PlantSeedKind }
	| { readonly kind: 'random-seed' }
	| { readonly kind: 'random-stone' }
	| { readonly kind: 'blandfruit' }
	| { readonly kind: 'dewdrop' }
	| { readonly kind: 'berry' }

export type PlantVfxAction = { readonly kind: 'time-bubble-presses'; readonly presses: readonly number[] }

/** Minimal deterministic RNG surface, matching the upstream Random calls used here. */
export interface PlantRng {
	float(): number
	int(max: number): number
}

/**
 * Explicit world boundary. The module never mutates engine/generation state
 * directly.
 *
 * RNG contract: every draw that upstream performs inside plant/grass rules is
 * made here through `rng`, in source order. Callbacks that themselves draw RNG
 * (mobRandomDestination, teleport, dropItem random-seed/random-stone) must use
 * the same generator stack at the point of the call; Generator.Category.SEED
 * and STONE deck draws happen inside dropItem.
 */
export interface PlantWorldContext {
	readonly rng: PlantRng

	// Geometry / terrain
	depth(): number
	scalingDepth(): number
	width(): number
	length(): number
	terrain(cell: number): number
	setTerrain(cell: number, terrain: number): void
	updateMap(cell: number): void
	solid(cell: number): boolean
	passable(cell: number): boolean
	pit(cell: number): boolean
	heroFov(cell: number): boolean
	entrance(): number
	exit(): number
	hasHeap(cell: number): boolean

	// Actors / hero
	targetAt(cell: number): PlantChar | null
	hero(): PlantHero | null
	lotuses(): readonly PlantLotus[]
	talentPoints(talent: PlantTalent): number
	interruptHero(): void
	clearHeroAction(): void
	interfloorTeleportAllowed(): boolean
	beforeLevelTransition(): void
	returnOneFloor(): void
	/** Consumes ScrollOfTeleportation's destination RNG at this call point. */
	teleport(target: PlantChar): void
	/** Consumes level RNG for `Level.randomDestination` at this call point. */
	mobRandomDestination(target: PlantMob): number
	beckonMob(target: PlantMob, cell: number): void
	setMobState(target: PlantMob, state: PlantMobState): void
	heroSpeed(): number
	heroSelfTrampleReady(): boolean
	setHeroSelfTrampleReady(ready: boolean): void

	// Plants / traps / cells
	plantAt(cell: number): PlantState | null
	storePlant(plant: PlantState): void
	uproot(cell: number): void
	trapAt(cell: number): PlantTrapInfo | null
	triggerTrap(cell: number): void
	discoverTrap(cell: number): void
	disarmTrap(cell: number): void
	/** Called after a hard press; must be a no-op when the cell has no Web. */
	clearWeb(cell: number): void
	enterDoor(cell: number): void
	affectWell(cell: number): void

	// Game state queries
	challengeNoHerbalism(): boolean
	levelKind(): PlantLevelKind
	feeling(): string
	isFungiQuestActive(): boolean
	petrifiedSeedGrassLootMultiplier(): number
	petrifiedSeedStoneChance(): number
	naturalism(target: PlantChar): { readonly itemLevel: number; readonly cursed: boolean } | null
	chargeNaturalism(target: PlantChar): void
	berriesDropped(): number
	countBerryDropped(): void
	camouflageGlyphLevel(target: PlantChar): number
	activateCamouflage(target: PlantChar, level: number): void
	isTrampleFrozen(): boolean
	setTrampleFrozen(frozen: boolean): void

	// Buffs
	detachBuff(target: PlantChar, buff: PlantCuredBuff): void
	applyPoison(target: PlantChar, duration: number): void
	prolongHazardAssist(target: PlantChar, duration: number): void
	applyInvisibility(target: PlantChar, duration: number): void
	prolongBlindness(target: PlantChar, duration: number): void
	prolongCripple(target: PlantChar, duration: number): void
	applyLevitation(target: PlantChar, duration: number): void
	applyVertigo(target: PlantChar, duration: number): void
	applyBlobImmunity(target: PlantChar, duration: number): void
	prolongBless(target: PlantChar, duration: number): void
	prolongRecharging(target: PlantChar, duration: number): void
	applyFireImbue(target: PlantChar, duration: number): void
	applyFrostImbue(target: PlantChar, duration: number): void
	applyToxicImbue(target: PlantChar, duration: number): void
	applyAdrenalineSurge(target: PlantChar, boost: number, interval: number): void
	applyHealing(target: PlantChar, amount: number, percentPerTick: number, flatPerTick: number): void
	applyBarkskin(target: PlantChar, level: number, interval: number): void
	applyEarthrootArmor(target: PlantChar, hitPoints: number): void
	applySungrassHealth(target: PlantChar, hitPoints: number): void
	applyHaste(target: PlantChar, duration: number): void
	applyTimeBubble(target: PlantChar): void

	// Blobs / items
	freezeCell(cell: number): void
	addBlob(cell: number, kind: 'fire' | 'toxic-gas', amount: number): void
	/** Level.drop equivalent. `random-seed`/`random-stone` owns the Generator deck draw at this call point. */
	dropItem(item: PlantDropItem, cell: number, fromCell?: number): void
	countSeedUse(seed: PlantSeedKind): void
	detachSeedFromBackpack(seed: PlantSeedKind): void
	busyHero(): void
	spendHero(time: number): void
	spendAndNextHero(time: number): void
	operateHero(): void

	// Swiftthistle TimeBubble storage / scheduling
	timeBubble(target: PlantChar): TimeBubbleState | null
	setTimeBubble(target: PlantChar, state: TimeBubbleState | null): void
	hasTimeFreeze(): boolean
	delayTimeFreezePress(cell: number): void
	queueVfxAction(action: PlantVfxAction): void
	nextTurn(target: PlantChar): void

	// Journal / presentation hooks
	logHeroRefreshed(): void
	bestiarySeen(kind: PlantKind): void
	bestiaryCount(kind: PlantKind): void
	playPlantSound(cell: number): void
	markPlantSpawned(cell: number, kind: PlantKind): void
	burstLeaves(cell: number, count: number): void
	/** `Firebloom.activate` bursts `FlameParticle.FACTORY` x5 when the cell is in FOV. */
	burstFlames?(cell: number, count: number): void
	/** `Sorrowmoss.activate` bursts `PoisonParticle.SPLASH` x3 when the cell is in FOV. */
	burstPoison?(cell: number, count: number): void
	/** `Sungrass.activate` starts `ShaftParticle.FACTORY` x3 (200 ms apart) when in FOV. */
	burstShaft?(cell: number, count: number): void
	/** `Speck LIGHT` 爆点：`burst(count)` 或 `start(gap, count)` 都走这里（gap 单位 ms，0 = 同时）。 */
	burstLights?(cell: number, count: number, gap: number): void
	observe(): void
}

/* -------------------------------------------------------------------------- */
/* Source-exact constants                                                     */
/* -------------------------------------------------------------------------- */

export const PLANT_DURATIONS = Object.freeze({
	invisibility: 20,
	blindness: 10,
	cripple: 10,
	frost: 10,
	levitation: 20,
	vertigo: 10,
	bless: 30,
	recharging: 30,
	haste: 1,
	blobImmunity: 20,
	hazardAssist: 50,
	fireImbue: 50,
	frostImbue: 50,
	toxicImbue: 50,
	adrenalineSurge: 200,
	timeBubbleTurns: 6,
})

/** `Seed.TIME_TO_PLANT`. */
export const PLANT_SEED_TIME_TO_PLANT = 1

/** `Plant.Seed` item behavior shared by every seed subclass. */
export const PLANT_SEED_ITEM_BEHAVIOR = Object.freeze({
	stackable: true,
	defaultAction: 'THROW',
	plantAction: 'PLANT',
	upgradable: false,
	identified: true,
	timeToPlant: PLANT_SEED_TIME_TO_PLANT,
})

/** `InterlevelScene` values used by Fadeleaf's Warden return. */
export const FADELEAF_RETURN_POS = -2
export const FADELEAF_RETURN_BRANCH = 0

/** `Math.max(1, Dungeon.depth - 1)` for the Warden Fadeleaf return. */
export function fadeleafReturnDepth(depth: number): number {
	return Math.max(1, depth - 1)
}

/** `Generator.Category.SEED.classes` order and default deck probabilities. */
export const PLANT_SEED_DECK_ORDER: readonly PlantSeedKind[] = Object.freeze([
	'rotberry-seed',
	'sungrass-seed',
	'fadeleaf-seed',
	'icecap-seed',
	'firebloom-seed',
	'sorrowmoss-seed',
	'swiftthistle-seed',
	'blindweed-seed',
	'stormvine-seed',
	'earthroot-seed',
	'mageroyal-seed',
	'starflower-seed',
])

export const PLANT_SEED_DEFAULT_PROBS: readonly number[] = Object.freeze([
	0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1,
])

/** `PlantsRoom.randomSeed()` rejects Firebloom.Seed and draws again. */
export const PLANTS_ROOM_FORBIDDEN_SEEDS: readonly PlantSeedKind[] = Object.freeze(['firebloom-seed'])

export const PLANT_CURED_BUFFS: readonly PlantCuredBuff[] = Object.freeze([
	'poison',
	'cripple',
	'weakness',
	'vulnerable',
	'bleeding',
	'blindness',
	'drowsy',
	'slow',
	'vertigo',
])

/** Terrain codes that `Level.plant()` clears to plain GRASS before placing. */
const PLANTABLE_GRASS_TERRAIN: readonly number[] = Object.freeze([
	Terrain.HIGH_GRASS,
	Terrain.FURROWED_GRASS,
	Terrain.EMPTY,
	Terrain.EMBERS,
	Terrain.EMPTY_DECO,
])

/** Terrain codes Warden's seed-throw converts to FURROWED_GRASS. */
const WARDEN_SEED_GRASS_TERRAIN: readonly number[] = Object.freeze([
	Terrain.EMPTY,
	Terrain.EMPTY_DECO,
	Terrain.EMBERS,
	Terrain.GRASS,
])

export interface PlantDefinition {
	readonly kind: PlantKind
	readonly imageIndex: number
	readonly seed: PlantSeedKind
	/** `Plant.seedClass`, i.e. what wither() may drop. Null when upstream never sets it. */
	readonly witherSeed: PlantSeedKind | null
	/** Rotberry overrides wither() and always drops its seed, with no RNG draw. */
	readonly alwaysDropsSeed: boolean
	readonly nameKey: string
	readonly descKey: string
	readonly wardenDescKey: string
	readonly sourcePath: string
}

export interface PlantSeedDefinition {
	readonly kind: PlantSeedKind
	readonly plant: PlantKind
	readonly typeId: string
	readonly imageIndex: number | null
	/** Per-unit values; upstream multiplies by quantity. */
	readonly value: number
	readonly energyValue: number
	readonly unique: boolean
	readonly bones: boolean
	/** True for the twelve Generator.Category.SEED deck entries. */
	readonly deckSeed: boolean
	readonly sourcePath: string
}

export const PLANT_DEFINITIONS: Readonly<Record<PlantKind, PlantDefinition>> = Object.freeze({
	rotberry: {
		kind: 'rotberry',
		imageIndex: 0,
		seed: 'rotberry-seed',
		witherSeed: 'rotberry-seed',
		alwaysDropsSeed: true,
		nameKey: 'plants.rotberry.name',
		descKey: 'plants.rotberry.desc',
		wardenDescKey: 'plants.rotberry.warden_desc',
		sourcePath: 'plants/Rotberry.java',
	},
	firebloom: {
		kind: 'firebloom',
		imageIndex: 1,
		seed: 'firebloom-seed',
		witherSeed: 'firebloom-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.firebloom.name',
		descKey: 'plants.firebloom.desc',
		wardenDescKey: 'plants.firebloom.warden_desc',
		sourcePath: 'plants/Firebloom.java',
	},
	swiftthistle: {
		kind: 'swiftthistle',
		imageIndex: 2,
		seed: 'swiftthistle-seed',
		witherSeed: 'swiftthistle-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.swiftthistle.name',
		descKey: 'plants.swiftthistle.desc',
		wardenDescKey: 'plants.swiftthistle.warden_desc',
		sourcePath: 'plants/Swiftthistle.java',
	},
	sungrass: {
		kind: 'sungrass',
		imageIndex: 3,
		seed: 'sungrass-seed',
		witherSeed: 'sungrass-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.sungrass.name',
		descKey: 'plants.sungrass.desc',
		wardenDescKey: 'plants.sungrass.warden_desc',
		sourcePath: 'plants/Sungrass.java',
	},
	icecap: {
		kind: 'icecap',
		imageIndex: 4,
		seed: 'icecap-seed',
		witherSeed: 'icecap-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.icecap.name',
		descKey: 'plants.icecap.desc',
		wardenDescKey: 'plants.icecap.warden_desc',
		sourcePath: 'plants/Icecap.java',
	},
	stormvine: {
		kind: 'stormvine',
		imageIndex: 5,
		seed: 'stormvine-seed',
		witherSeed: 'stormvine-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.stormvine.name',
		descKey: 'plants.stormvine.desc',
		wardenDescKey: 'plants.stormvine.warden_desc',
		sourcePath: 'plants/Stormvine.java',
	},
	sorrowmoss: {
		kind: 'sorrowmoss',
		imageIndex: 6,
		seed: 'sorrowmoss-seed',
		witherSeed: 'sorrowmoss-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.sorrowmoss.name',
		descKey: 'plants.sorrowmoss.desc',
		wardenDescKey: 'plants.sorrowmoss.warden_desc',
		sourcePath: 'plants/Sorrowmoss.java',
	},
	mageroyal: {
		kind: 'mageroyal',
		imageIndex: 7,
		seed: 'mageroyal-seed',
		witherSeed: 'mageroyal-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.mageroyal.name',
		descKey: 'plants.mageroyal.desc',
		wardenDescKey: 'plants.mageroyal.warden_desc',
		sourcePath: 'plants/Mageroyal.java',
	},
	earthroot: {
		kind: 'earthroot',
		imageIndex: 8,
		seed: 'earthroot-seed',
		witherSeed: 'earthroot-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.earthroot.name',
		descKey: 'plants.earthroot.desc',
		wardenDescKey: 'plants.earthroot.warden_desc',
		sourcePath: 'plants/Earthroot.java',
	},
	starflower: {
		kind: 'starflower',
		imageIndex: 9,
		seed: 'starflower-seed',
		witherSeed: 'starflower-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.starflower.name',
		descKey: 'plants.starflower.desc',
		wardenDescKey: 'plants.starflower.warden_desc',
		sourcePath: 'plants/Starflower.java',
	},
	fadeleaf: {
		kind: 'fadeleaf',
		imageIndex: 10,
		seed: 'fadeleaf-seed',
		witherSeed: 'fadeleaf-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.fadeleaf.name',
		descKey: 'plants.fadeleaf.desc',
		wardenDescKey: 'plants.fadeleaf.warden_desc',
		sourcePath: 'plants/Fadeleaf.java',
	},
	blindweed: {
		kind: 'blindweed',
		imageIndex: 11,
		seed: 'blindweed-seed',
		witherSeed: 'blindweed-seed',
		alwaysDropsSeed: false,
		nameKey: 'plants.blindweed.name',
		descKey: 'plants.blindweed.desc',
		wardenDescKey: 'plants.blindweed.warden_desc',
		sourcePath: 'plants/Blindweed.java',
	},
	'blandfruit-bush': {
		kind: 'blandfruit-bush',
		imageIndex: 12,
		seed: 'blandfruit-bush-seed',
		witherSeed: null,
		alwaysDropsSeed: false,
		nameKey: 'plants.blandfruitbush.name',
		descKey: 'plants.blandfruitbush.desc',
		wardenDescKey: 'plants.plant.warden_desc',
		sourcePath: 'plants/BlandfruitBush.java',
	},
	dewcatcher: {
		kind: 'dewcatcher',
		imageIndex: 13,
		seed: 'dewcatcher-seed',
		witherSeed: null,
		alwaysDropsSeed: false,
		nameKey: 'items.wands.wandofregrowth$dewcatcher.name',
		descKey: 'items.wands.wandofregrowth$dewcatcher.desc',
		wardenDescKey: 'plants.plant.warden_desc',
		sourcePath: 'items/wands/WandOfRegrowth.java (Dewcatcher)',
	},
	seedpod: {
		kind: 'seedpod',
		imageIndex: 14,
		seed: 'seedpod-seed',
		witherSeed: null,
		alwaysDropsSeed: false,
		nameKey: 'items.wands.wandofregrowth$seedpod.name',
		descKey: 'items.wands.wandofregrowth$seedpod.desc',
		wardenDescKey: 'plants.plant.warden_desc',
		sourcePath: 'items/wands/WandOfRegrowth.java (Seedpod)',
	},
})

export const PLANT_SEEDS: Readonly<Record<PlantSeedKind, PlantSeedDefinition>> = Object.freeze({
	'rotberry-seed': {
		kind: 'rotberry-seed',
		plant: 'rotberry',
		typeId: 'item:rotberry-seed',
		imageIndex: 0,
		value: 30,
		energyValue: 3,
		unique: true,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Rotberry.java',
	},
	'sungrass-seed': {
		kind: 'sungrass-seed',
		plant: 'sungrass',
		typeId: 'item:sungrass-seed',
		imageIndex: 3,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: true,
		deckSeed: true,
		sourcePath: 'plants/Sungrass.java',
	},
	'fadeleaf-seed': {
		kind: 'fadeleaf-seed',
		plant: 'fadeleaf',
		typeId: 'item:fadeleaf-seed',
		imageIndex: 10,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Fadeleaf.java',
	},
	'icecap-seed': {
		kind: 'icecap-seed',
		plant: 'icecap',
		typeId: 'item:icecap-seed',
		imageIndex: 4,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Icecap.java',
	},
	'firebloom-seed': {
		kind: 'firebloom-seed',
		plant: 'firebloom',
		typeId: 'item:firebloom-seed',
		imageIndex: 1,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Firebloom.java',
	},
	'sorrowmoss-seed': {
		kind: 'sorrowmoss-seed',
		plant: 'sorrowmoss',
		typeId: 'item:sorrowmoss-seed',
		imageIndex: 6,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Sorrowmoss.java',
	},
	'swiftthistle-seed': {
		kind: 'swiftthistle-seed',
		plant: 'swiftthistle',
		typeId: 'item:swiftthistle-seed',
		imageIndex: 2,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Swiftthistle.java',
	},
	'blindweed-seed': {
		kind: 'blindweed-seed',
		plant: 'blindweed',
		typeId: 'item:blindweed-seed',
		imageIndex: 11,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Blindweed.java',
	},
	'stormvine-seed': {
		kind: 'stormvine-seed',
		plant: 'stormvine',
		typeId: 'item:stormvine-seed',
		imageIndex: 5,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Stormvine.java',
	},
	'earthroot-seed': {
		kind: 'earthroot-seed',
		plant: 'earthroot',
		typeId: 'item:earthroot-seed',
		imageIndex: 8,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: true,
		deckSeed: true,
		sourcePath: 'plants/Earthroot.java',
	},
	'mageroyal-seed': {
		kind: 'mageroyal-seed',
		plant: 'mageroyal',
		typeId: 'item:mageroyal-seed',
		imageIndex: 7,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Mageroyal.java',
	},
	'starflower-seed': {
		kind: 'starflower-seed',
		plant: 'starflower',
		typeId: 'item:starflower-seed',
		imageIndex: 9,
		value: 30,
		energyValue: 3,
		unique: false,
		bones: false,
		deckSeed: true,
		sourcePath: 'plants/Starflower.java',
	},
	'blandfruit-bush-seed': {
		kind: 'blandfruit-bush-seed',
		plant: 'blandfruit-bush',
		typeId: 'item:blandfruit-bush-seed',
		imageIndex: null,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: false,
		sourcePath: 'plants/BlandfruitBush.java',
	},
	'dewcatcher-seed': {
		kind: 'dewcatcher-seed',
		plant: 'dewcatcher',
		typeId: 'item:dewcatcher-seed',
		imageIndex: null,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: false,
		sourcePath: 'items/wands/WandOfRegrowth.java (Dewcatcher.Seed)',
	},
	'seedpod-seed': {
		kind: 'seedpod-seed',
		plant: 'seedpod',
		typeId: 'item:seedpod-seed',
		imageIndex: null,
		value: 10,
		energyValue: 2,
		unique: false,
		bones: false,
		deckSeed: false,
		sourcePath: 'items/wands/WandOfRegrowth.java (Seedpod.Seed)',
	},
})

export const PLANT_KINDS: readonly PlantKind[] = Object.freeze(
	Object.keys(PLANT_DEFINITIONS) as PlantKind[],
)

export const PLANT_SEED_KINDS: readonly PlantSeedKind[] = Object.freeze(
	Object.keys(PLANT_SEEDS) as PlantSeedKind[],
)

export function isPlantKind(value: unknown): value is PlantKind {
	return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLANT_DEFINITIONS, value)
}

export function isPlantSeedKind(value: unknown): value is PlantSeedKind {
	return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLANT_SEEDS, value)
}

/* -------------------------------------------------------------------------- */
/* Small Java-compatible helpers                                              */
/* -------------------------------------------------------------------------- */

const f32 = Math.fround
const DETACH_EPSILON = f32(-0.001)

/** `PathFinder.NEIGHBOURS8` offsets, evaluated against the supplied width. */
export function neighbourOffsets8(width: number): readonly number[] {
	return [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]
}

/** `PathFinder.NEIGHBOURS9` offsets (0 is fifth, matching upstream). */
export function neighbourOffsets9(width: number): readonly number[] {
	return [-width - 1, -width, -width + 1, -1, 0, 1, width - 1, width, width + 1]
}

/** `Level.trueDistance`: Euclidean distance evaluated with Java float math. */
export function plantTrueDistance(a: number, b: number, width: number): number {
	const ax = a % width
	const ay = (a - ax) / width
	const bx = b % width
	const by = (b - bx) / width
	const dx = Math.abs(ax - bx)
	const dy = Math.abs(ay - by)
	return f32(Math.sqrt(dx * dx + dy * dy))
}

/** `Random.NormalIntRange`: two Float() draws, Java float arithmetic, truncation. */
export function plantNormalIntRange(rng: PlantRng, min: number, max: number): number {
	const first = rng.float()
	const second = rng.float()
	const span = max - min + 1
	const scaled = f32(f32(f32(first + second) * span) / 2)
	return min + Math.trunc(scaled)
}

/** Java `Math.round(float)` for the positive durations used by plants. */
function javaRound(value: number): number {
	return Math.floor(value + 0.5)
}

function plantDefinitionForSeed(seedKind: PlantSeedKind): PlantDefinition {
	return PLANT_DEFINITIONS[PLANT_SEEDS[seedKind].plant]
}

/** `WandOfRegrowth.Lotus.seedPreservation`: 40% + 4% per wand level, capped at 1. */
export function seedPreservation(wandLevel: number): number {
	return Math.min(1, f32(0.4 + f32(0.04 * wandLevel)))
}

function isWardenHero(ch: PlantChar | null): ch is PlantHero {
	return ch !== null && ch.kind === 'hero' && ch.subclass === 'warden'
}

function inside(ctx: PlantWorldContext, cell: number): boolean {
	return Number.isInteger(cell) && cell >= 0 && cell < ctx.length()
}

/* -------------------------------------------------------------------------- */
/* Wither / trigger                                                           */
/* -------------------------------------------------------------------------- */

export interface WitherResult {
	readonly plant: PlantState
	/** Null for Rotberry (its wither override draws no RNG). */
	readonly seedRoll: number | null
	readonly seedChance: number
	readonly droppedSeed: PlantSeedKind | null
}

/**
 * `Plant.wither()` / `Rotberry.wither()`.
 *
 * Ordering that matters: uproot first, then the leaf burst query, then the
 * single unconditional `Random.Float()` seed roll (skipped entirely by the
 * Rotberry override), then the seed drop. Every non-Rotberry plant draws that
 * Float even when no Lotus is in range or seedClass is null.
 */
export function witherPlant(ctx: PlantWorldContext, plant: PlantState): WitherResult {
	const definition = PLANT_DEFINITIONS[plant.kind]
	ctx.uproot(plant.pos)
	if (ctx.heroFov(plant.pos)) ctx.burstLeaves(plant.pos, 6)

	if (definition.alwaysDropsSeed) {
		const seed = definition.witherSeed
		if (seed !== null) ctx.dropItem({ kind: 'seed', seed }, plant.pos)
		return { plant, seedRoll: null, seedChance: 0, droppedSeed: seed }
	}

	let chance = 0
	for (const lotus of ctx.lotuses()) {
		if (plantTrueDistance(lotus.pos, plant.pos, ctx.width()) <= lotus.wandLevel) {
			chance = Math.max(chance, seedPreservation(lotus.wandLevel))
		}
	}
	const roll = ctx.rng.float()
	let dropped: PlantSeedKind | null = null
	if (roll < chance && definition.witherSeed !== null && definition.witherSeed !== 'rotberry-seed') {
		dropped = definition.witherSeed
		ctx.dropItem({ kind: 'seed', seed: dropped }, plant.pos)
	}
	return { plant, seedRoll: roll, seedChance: chance, droppedSeed: dropped }
}

export interface PlantTriggerResult {
	readonly plant: PlantState
	readonly target: PlantChar | null
	readonly wither: WitherResult
}

/**
 * `Plant.trigger()`. Wither happens before activate, and the plant is already
 * uprooted while its effect resolves. Bestiary is recorded last, after the
 * effect (which may itself have changed the world).
 */
export function triggerPlant(ctx: PlantWorldContext, plant: PlantState): PlantTriggerResult {
	const target = ctx.targetAt(plant.pos)

	if (target !== null && target.kind === 'hero') {
		ctx.interruptHero()
		const points = ctx.talentPoints('barkskin')
		if (points > 0) {
			ctx.applyBarkskin(target, Math.trunc((target.level * points) / 3), 1)
		}
	}

	const hero = ctx.hero()
	if (hero !== null && ctx.heroFov(plant.pos)) {
		const points = ctx.talentPoints('natures-aid')
		if (points > 0) ctx.applyBarkskin(hero, 2, 1 + 2 * points)
	}

	const wither = witherPlant(ctx, plant)
	activatePlant(ctx, plant, target)
	ctx.bestiarySeen(plant.kind)
	ctx.bestiaryCount(plant.kind)
	return { plant, target, wither }
}

/**
 * Direct `Plant.activate(Char)` without interrupt/wither/bestiary. Upstream
 * callers that bypass trigger(), such as SandalsOfNature activation, need this
 * exact entry point.
 */
export function activatePlant(ctx: PlantWorldContext, plant: PlantState, target: PlantChar | null): void {
	switch (plant.kind) {
		case 'firebloom': {
			if (isWardenHero(target)) {
				ctx.applyFireImbue(target, PLANT_DURATIONS.fireImbue * 0.3)
			}
			if (target !== null && target.kind === 'mob') {
				ctx.prolongHazardAssist(target, PLANT_DURATIONS.hazardAssist)
			}
			ctx.addBlob(plant.pos, 'fire', 2)
			if (ctx.heroFov(plant.pos)) ctx.burstFlames?.(plant.pos, 5)
			return
		}
		case 'icecap': {
			if (isWardenHero(target)) {
				ctx.applyFrostImbue(target, PLANT_DURATIONS.frostImbue * 0.3)
			}
			for (const offset of neighbourOffsets9(ctx.width())) {
				const cell = plant.pos + offset
				if (!inside(ctx, cell) || ctx.solid(cell)) continue
				ctx.freezeCell(cell)
				const occupant = ctx.targetAt(cell)
				if (occupant !== null && occupant.kind === 'mob') {
					ctx.prolongHazardAssist(occupant, PLANT_DURATIONS.hazardAssist)
				}
			}
			return
		}
		case 'sorrowmoss': {
			if (isWardenHero(target)) {
				ctx.applyToxicImbue(target, PLANT_DURATIONS.toxicImbue * 0.3)
			}
			if (target !== null) {
				if (target.kind === 'mob') ctx.prolongHazardAssist(target, PLANT_DURATIONS.hazardAssist)
				const duration = 5 + javaRound(f32((2 * ctx.scalingDepth()) / 3))
				ctx.applyPoison(target, duration)
			}
			if (ctx.heroFov(plant.pos)) ctx.burstPoison?.(plant.pos, 3)
			return
		}
		case 'stormvine': {
			if (target !== null) {
				if (isWardenHero(target)) {
					ctx.applyLevitation(target, PLANT_DURATIONS.levitation / 2)
				} else {
					if (target.kind === 'mob') ctx.prolongHazardAssist(target, PLANT_DURATIONS.hazardAssist)
					ctx.applyVertigo(target, PLANT_DURATIONS.vertigo)
				}
			}
			return
		}
		case 'blindweed': {
			if (target !== null) {
				if (isWardenHero(target)) {
					ctx.applyInvisibility(target, PLANT_DURATIONS.invisibility / 2)
				} else {
					ctx.prolongBlindness(target, PLANT_DURATIONS.blindness)
					ctx.prolongCripple(target, PLANT_DURATIONS.cripple)
					if (target.kind === 'mob') {
						ctx.prolongHazardAssist(target, PLANT_DURATIONS.hazardAssist)
						if (target.state === 'hunting') ctx.setMobState(target, 'wandering')
						const destination = ctx.mobRandomDestination(target)
						ctx.beckonMob(target, destination)
					}
				}
			}
			// `Blindweed.activate`: 4 LIGHT at the plant, only when the hero sees it.
			if (ctx.heroFov(plant.pos)) ctx.burstLights?.(plant.pos, 4, 0)
			return
		}
		case 'earthroot': {
			if (target !== null) {
				if (isWardenHero(target)) {
					const hero = ctx.hero()
					if (hero !== null) ctx.applyBarkskin(hero, hero.level + 5, 5)
				} else {
					ctx.applyEarthrootArmor(target, target.ht)
				}
			}
			return
		}
		case 'fadeleaf': {
			if (target !== null && target.kind === 'hero') {
				ctx.clearHeroAction()
				if (target.subclass === 'warden' && ctx.interfloorTeleportAllowed()) {
					ctx.beforeLevelTransition()
					ctx.returnOneFloor()
				} else {
					ctx.teleport(target)
				}
			} else if (target !== null && target.kind === 'mob' && !target.immovable) {
				ctx.prolongHazardAssist(target, PLANT_DURATIONS.hazardAssist)
				ctx.teleport(target)
			}
			// `Fadeleaf.activate`: `start(LIGHT, 0.2f, 3)` at the plant, heroFov only.
			if (ctx.heroFov(plant.pos)) ctx.burstLights?.(plant.pos, 3, 200)
			return
		}
		case 'rotberry': {
			if (isWardenHero(target)) {
				ctx.applyAdrenalineSurge(target, 1, PLANT_DURATIONS.adrenalineSurge)
			} else {
				ctx.addBlob(plant.pos, 'toxic-gas', 100)
			}
			return
		}
		case 'mageroyal': {
			if (target !== null) {
				for (const buff of PLANT_CURED_BUFFS) ctx.detachBuff(target, buff)
				if (target.kind === 'hero') {
					ctx.logHeroRefreshed()
					if (target.subclass === 'warden') {
						ctx.applyBlobImmunity(target, PLANT_DURATIONS.blobImmunity / 2)
					}
				}
			}
			return
		}
		case 'starflower': {
			if (target !== null) {
				ctx.prolongBless(target, PLANT_DURATIONS.bless)
				if (isWardenHero(target)) {
					ctx.prolongRecharging(target, PLANT_DURATIONS.recharging)
				}
			}
			return
		}
		case 'sungrass': {
			if (target !== null) {
				if (isWardenHero(target)) {
					ctx.applyHealing(target, target.ht, 0, 1)
				} else {
					ctx.applySungrassHealth(target, target.ht)
				}
			}
			if (ctx.heroFov(plant.pos)) ctx.burstShaft?.(plant.pos, 3)
			return
		}
		case 'swiftthistle': {
			if (target !== null) {
				ctx.applyTimeBubble(target)
				if (isWardenHero(target)) ctx.applyHaste(target, PLANT_DURATIONS.haste)
			}
			return
		}
		case 'blandfruit-bush': {
			ctx.dropItem({ kind: 'blandfruit' }, plant.pos)
			return
		}
		case 'dewcatcher': {
			const drops = plantNormalIntRange(ctx.rng, 3, 6)
			const candidates = neighbourCells(ctx, plant.pos)
			for (let i = 0; i < drops && candidates.length > 0; i++) {
				const index = ctx.rng.int(candidates.length)
				const cell = candidates[index]!
				candidates.splice(index, 1)
				const from = ctx.hasHeap(cell) ? cell : plant.pos
				ctx.dropItem({ kind: 'dewdrop' }, cell, from)
			}
			return
		}
		case 'seedpod': {
			const drops = plantNormalIntRange(ctx.rng, 2, 4)
			const candidates = neighbourCells(ctx, plant.pos)
			for (let i = 0; i < drops && candidates.length > 0; i++) {
				const index = ctx.rng.int(candidates.length)
				const cell = candidates[index]!
				candidates.splice(index, 1)
				ctx.dropItem({ kind: 'random-seed' }, cell, plant.pos)
			}
			return
		}
	}
}

/** `PathFinder.NEIGHBOURS8` passable cells excluding the entrance and exit. */
function neighbourCells(ctx: PlantWorldContext, pos: number): number[] {
	const candidates: number[] = []
	const entrance = ctx.entrance()
	const exit = ctx.exit()
	for (const offset of neighbourOffsets8(ctx.width())) {
		const cell = pos + offset
		if (!inside(ctx, cell)) continue
		if (ctx.passable(cell) && cell !== entrance && cell !== exit) candidates.push(cell)
	}
	return candidates
}

/* -------------------------------------------------------------------------- */
/* Level.plant / Seed throwing                                                */
/* -------------------------------------------------------------------------- */

export interface PlantPlacementResult {
	readonly plant: PlantState | null
	readonly replaced: PlantState | null
	readonly terrainChanged: boolean
	readonly blockedByNoHerbalism: boolean
	readonly triggeredByLotus: boolean
}

/**
 * `Level.plant(Seed, pos)` including the RNG-free but stateful prelude.
 *
 * The existing plant withers before the terrain update; terrain is normalized
 * to GRASS *before* the NO_HERBALISM check (upstream preserves this ordering
 * because grass placement affects levelgen RNG), and the Lotus instant trigger
 * runs only after the plant is registered.
 */
export function plantSeed(ctx: PlantWorldContext, seed: PlantSeedKind, pos: number): PlantPlacementResult {
	const seedDefinition = PLANT_SEEDS[seed]

	const replaced = ctx.plantAt(pos)
	if (replaced !== null) witherPlant(ctx, replaced)

	let terrainChanged = false
	const terrain = ctx.terrain(pos)
	if (PLANTABLE_GRASS_TERRAIN.includes(terrain)) {
		ctx.setTerrain(pos, Terrain.GRASS)
		ctx.updateMap(pos)
		terrainChanged = true
	}

	if (ctx.challengeNoHerbalism()) {
		return {
			plant: null,
			replaced,
			terrainChanged,
			blockedByNoHerbalism: true,
			triggeredByLotus: false,
		}
	}

	const plant: PlantState = { kind: seedDefinition.plant, pos }
	if (ctx.heroFov(pos)) ctx.playPlantSound(pos)
	ctx.storePlant(plant)
	ctx.markPlantSpawned(pos, plant.kind)

	for (const lotus of ctx.lotuses()) {
		if (plantTrueDistance(lotus.pos, pos, ctx.width()) <= lotus.wandLevel && ctx.targetAt(pos) !== null) {
			triggerPlant(ctx, plant)
			return {
				plant: null,
				replaced,
				terrainChanged,
				blockedByNoHerbalism: false,
				triggeredByLotus: true,
			}
		}
	}

	return {
		plant,
		replaced,
		terrainChanged,
		blockedByNoHerbalism: false,
		triggeredByLotus: false,
	}
}

export type SeedThrowReason = 'planted' | 'alchemy' | 'pit' | 'trap' | 'no-herbalism' | 'no-hero'

export interface SeedThrowResult {
	readonly planted: boolean
	readonly reason: SeedThrowReason
	readonly placement: PlantPlacementResult | null
	readonly wardenGrass: readonly number[]
}

/**
 * `Plant.Seed.onThrow(cell)`.
 *
 * Blocked throws fall through to `Item.onThrow` (the seed lands as a heap) and
 * do not count as a use. A successful throw counts the seed use, plants, then
 * Warden converts eligible 8-neighbours to FURROWED_GRASS.
 */
export function throwSeed(ctx: PlantWorldContext, seed: PlantSeedKind, cell: number): SeedThrowResult {
	let blocked: SeedThrowReason | null = null
	if (ctx.terrain(cell) === Terrain.ALCHEMY) blocked = 'alchemy'
	else if (ctx.pit(cell)) blocked = 'pit'
	else if (ctx.trapAt(cell) !== null) blocked = 'trap'
	else if (ctx.challengeNoHerbalism()) blocked = 'no-herbalism'

	if (blocked !== null) {
		ctx.dropItem({ kind: 'seed', seed }, cell)
		return { planted: false, reason: blocked, placement: null, wardenGrass: [] }
	}

	ctx.countSeedUse(seed)
	const placement = plantSeed(ctx, seed, cell)

	const wardenGrass: number[] = []
	const hero = ctx.hero()
	if (hero !== null && hero.subclass === 'warden') {
		for (const offset of neighbourOffsets8(ctx.width())) {
			const neighbour = cell + offset
			if (!inside(ctx, neighbour)) continue
			if (WARDEN_SEED_GRASS_TERRAIN.includes(ctx.terrain(neighbour))) {
				ctx.setTerrain(neighbour, Terrain.FURROWED_GRASS)
				ctx.updateMap(neighbour)
				ctx.burstLeaves(neighbour, 4)
				wardenGrass.push(neighbour)
			}
		}
	}

	return { planted: placement.plant !== null || placement.triggeredByLotus, reason: 'planted', placement, wardenGrass }
}

export interface InventoryPlantResult extends SeedThrowResult {
	readonly timeSpent: number
}

/** `Plant.Seed.execute(hero, AC_PLANT)`: busy, detach, onThrow(hero.pos), spend 1. */
export function plantSeedFromInventory(ctx: PlantWorldContext, seed: PlantSeedKind): InventoryPlantResult {
	const hero = ctx.hero()
	if (hero === null) {
		return {
			planted: false,
			reason: 'no-hero',
			placement: null,
			wardenGrass: [],
			timeSpent: 0,
		}
	}
	ctx.busyHero()
	ctx.detachSeedFromBackpack(seed)
	const result = throwSeed(ctx, seed, hero.pos)
	ctx.spendHero(PLANT_SEED_TIME_TO_PLANT)
	ctx.operateHero()
	return { ...result, timeSpent: PLANT_SEED_TIME_TO_PLANT }
}

/* -------------------------------------------------------------------------- */
/* High grass trampling                                                       */
/* -------------------------------------------------------------------------- */

export interface TrampleResult {
	readonly pos: number
	readonly skippedFrozen: boolean
	readonly terrainBefore: number
	readonly terrainAfter: number
	readonly naturalismLevel: number
	readonly seedDropped: boolean
	readonly dewDropped: boolean
	readonly berryDropped: boolean
	readonly camouflage: boolean
}

/**
 * `HighGrass.trample()`.
 *
 * The whole loot block lives inside the non-FURROWED branch, so stepping on
 * already-furrowed grass never rolls loot or berries; Huntress furrowed grass
 * is left untouched entirely. Huntress high grass becomes FURROWED_GRASS and
 * sets the trample-freeze guard around drops. The guard is always cleared
 * before the map update/leaf burst, exactly like the upstream static field.
 */
export function trampleHighGrass(ctx: PlantWorldContext, pos: number): TrampleResult {
	const terrainBefore = ctx.terrain(pos)
	if (ctx.isTrampleFrozen()) {
		return {
			pos,
			skippedFrozen: true,
			terrainBefore,
			terrainAfter: terrainBefore,
			naturalismLevel: 0,
			seedDropped: false,
			dewDropped: false,
			berryDropped: false,
			camouflage: false,
		}
	}

	const target = ctx.targetAt(pos)
	const hero = target !== null && target.kind === 'hero' ? target : null
	let naturalismLevel = 0
	let seedDropped = false
	let dewDropped = false
	let berryDropped = false
	let camouflage = false

	try {
		if (terrainBefore === Terrain.FURROWED_GRASS) {
			if (hero !== null && hero.heroClass === 'huntress') {
				ctx.setTrampleFrozen(true)
			} else {
				ctx.setTerrain(pos, Terrain.GRASS)
			}
		} else {
			if (hero !== null && hero.heroClass === 'huntress') {
				const points = ctx.talentPoints('barkskin')
				if (points > 0) ctx.applyBarkskin(hero, Math.trunc((hero.level * points) / 3), 1)
				ctx.setTerrain(pos, Terrain.FURROWED_GRASS)
				ctx.setTrampleFrozen(true)
			} else {
				ctx.setTerrain(pos, Terrain.GRASS)
			}

			if (target !== null) {
				const naturalism = ctx.naturalism(target)
				if (naturalism !== null) {
					if (naturalism.cursed) {
						naturalismLevel = -1
					} else {
						naturalismLevel = naturalism.itemLevel + 1
						ctx.chargeNaturalism(target)
					}
				}

				if (target.kind === 'hero') {
					const points = ctx.talentPoints('natures-bounty')
					if (points > 0) {
						const available = 2 + 2 * points - ctx.berriesDropped()
						if (available > 0) {
							let targetFloor = 2 + 2 * points
							targetFloor -= available
							targetFloor += targetFloor >= 5 ? 3 : 2

							let droppingBerry = false
							if (ctx.depth() > targetFloor) droppingBerry = ctx.rng.int(10) === 0
							else if (ctx.depth() === targetFloor) droppingBerry = ctx.rng.int(30) === 0
							else if (ctx.depth() < targetFloor) droppingBerry = ctx.rng.int(90) === 0

							if (droppingBerry) {
								ctx.countBerryDropped()
								ctx.dropItem({ kind: 'berry' }, pos)
								berryDropped = true
							}
						}
					}
				}
			}

			if (ctx.levelKind() === 'mining' && ctx.isFungiQuestActive() && ctx.rng.int(3) !== 0) {
				naturalismLevel = -1
			}

			if (naturalismLevel >= 0) {
				let lootChance = f32(1 / f32(25 - naturalismLevel * 4))
				lootChance = f32(lootChance * ctx.petrifiedSeedGrassLootMultiplier())
				if (ctx.levelKind() === 'vault') lootChance = f32(lootChance / 3)

				if (ctx.rng.float() < lootChance) {
					seedDropped = true
					if (ctx.rng.float() < ctx.petrifiedSeedStoneChance()) {
						ctx.dropItem({ kind: 'random-stone' }, pos)
					} else {
						ctx.dropItem({ kind: 'random-seed' }, pos)
					}
				}

				let dewChance = f32(1 / f32(6 - f32(naturalismLevel / 2)))
				if (ctx.feeling() === 'grass') dewChance = f32(dewChance / 2)
				if (ctx.rng.float() < dewChance) {
					dewDropped = true
					ctx.dropItem({ kind: 'dewdrop' }, pos)
				}
			}

			if (target !== null) {
				const glyphLevel = ctx.camouflageGlyphLevel(target)
				ctx.activateCamouflage(target, glyphLevel)
				camouflage = glyphLevel !== -1
			}
		}
	} finally {
		ctx.setTrampleFrozen(false)
	}

	ctx.updateMap(pos)
	ctx.burstLeaves(pos, 4)
	if (ctx.heroFov(pos)) ctx.observe()

	return {
		pos,
		skippedFrozen: false,
		terrainBefore,
		terrainAfter: ctx.terrain(pos),
		naturalismLevel,
		seedDropped,
		dewDropped,
		berryDropped,
		camouflage,
	}
}

/* -------------------------------------------------------------------------- */
/* pressCell ordering (trap -> plant), Hero self-trample                      */
/* -------------------------------------------------------------------------- */

export interface PressCellResult {
	readonly cell: number
	readonly hard: boolean
	readonly trampled: boolean
	readonly trapTriggered: boolean
	readonly plantTriggered: boolean
	readonly trapDelayed: boolean
	readonly plantDelayed: boolean
}

/**
 * `Level.pressCell(cell, hard)`.
 *
 * Grass trampling happens in the terrain switch *before* trap/plant lookup.
 * Trap resolves before plant, and a Swiftthistle TimeBubble or Timekeepers'
 * time freeze delays both to the same ordered press list instead of triggering.
 */
export function pressCell(ctx: PlantWorldContext, cell: number, hard = true): PressCellResult {
	let trap: PlantTrapInfo | null = null
	let trampled = false

	switch (ctx.terrain(cell)) {
		case Terrain.SECRET_TRAP:
			if (hard) trap = ctx.trapAt(cell)
			break
		case Terrain.TRAP:
			trap = ctx.trapAt(cell)
			break
		case Terrain.HIGH_GRASS:
		case Terrain.FURROWED_GRASS:
			trampled = true
			trampleHighGrass(ctx, cell)
			break
		case Terrain.WELL:
			ctx.affectWell(cell)
			break
		case Terrain.DOOR:
			ctx.enterDoor(cell)
			break
		default:
			break
	}

	const hero = ctx.hero()
	let bubble = hero !== null ? ctx.timeBubble(hero) : null
	const timeFreeze = ctx.hasTimeFreeze()

	let trapTriggered = false
	let trapDelayed = false
	if (trap !== null) {
		if (bubble !== null && hero !== null) {
			ctx.discoverTrap(cell)
			bubble = addTimeBubblePress(bubble, cell)
			ctx.setTimeBubble(hero, bubble)
			trapDelayed = true
		} else if (timeFreeze) {
			ctx.discoverTrap(cell)
			ctx.delayTimeFreezePress(cell)
			trapDelayed = true
		} else {
			if (hero !== null && hero.pos === cell) ctx.interruptHero()
			ctx.triggerTrap(cell)
			trapTriggered = true
		}
	}

	const plant = ctx.plantAt(cell)
	let plantTriggered = false
	let plantDelayed = false
	if (plant !== null) {
		if (bubble !== null && hero !== null) {
			bubble = addTimeBubblePress(bubble, cell)
			ctx.setTimeBubble(hero, bubble)
			plantDelayed = true
		} else if (timeFreeze) {
			ctx.delayTimeFreezePress(cell)
			plantDelayed = true
		} else {
			triggerPlant(ctx, plant)
			plantTriggered = true
		}
	}

	if (hard) ctx.clearWeb(cell)

	return {
		cell,
		hard,
		trampled,
		trapTriggered,
		plantTriggered,
		trapDelayed,
		plantDelayed,
	}
}

/** `Hero.canSelfTrample()` for the hero's current cell. */
export function canHeroSelfTrample(ctx: PlantWorldContext): boolean {
	const hero = ctx.hero()
	if (hero === null) return false
	if (!ctx.heroSelfTrampleReady() || hero.rooted || hero.flying) return false
	const terrain = ctx.terrain(hero.pos)
	return (
		terrain === Terrain.HIGH_GRASS ||
		(hero.heroClass !== 'huntress' && terrain === Terrain.FURROWED_GRASS) ||
		ctx.plantAt(hero.pos) !== null
	)
}

export interface SelfTrampleResult {
	readonly cell: number
	readonly time: number
}

/**
 * `Hero.actMove()` in-place branch: only when the requested destination is the
 * hero's current cell and canSelfTrample() passed. The flag is cleared before
 * the press, then the hero spends 1/speed().
 */
export function heroSelfTrample(ctx: PlantWorldContext, destination?: number): SelfTrampleResult | null {
	const hero = ctx.hero()
	if (hero === null || !canHeroSelfTrample(ctx)) return null
	if (destination !== undefined && destination !== hero.pos) return null
	ctx.setHeroSelfTrampleReady(false)
	pressCell(ctx, hero.pos, true)
	const time = 1 / ctx.heroSpeed()
	ctx.spendAndNextHero(time)
	return { cell: hero.pos, time }
}

/* -------------------------------------------------------------------------- */
/* Swiftthistle.TimeBubble                                                    */
/* -------------------------------------------------------------------------- */

export interface TimeBubbleState {
	/** `left` is a Java float; reset(6) stores 7 because the action spends 1. */
	readonly left: number
	/** Insertion-ordered, de-duplicated delayed press cells. */
	readonly presses: readonly number[]
}

/** `TimeBubble.reset(turns)`: only left changes; existing presses stay. */
export function resetTimeBubble(state: TimeBubbleState | null, turns: number = PLANT_DURATIONS.timeBubbleTurns): TimeBubbleState {
	return { left: turns + 1, presses: state?.presses ?? [] }
}

/** `TimeBubble.setDelayedPress(cell)`: append if absent, preserve order. */
export function addTimeBubblePress(state: TimeBubbleState, cell: number): TimeBubbleState {
	if (state.presses.includes(cell)) return state
	return { ...state, presses: [...state.presses, cell] }
}

/** `TimeBubble.processTime(time)`: detaches when left < -0.001f. */
export function processTimeBubble(
	state: TimeBubbleState,
	time: number,
): { readonly state: TimeBubbleState | null; readonly detached: boolean } {
	const left = f32(state.left - f32(time))
	if (left < DETACH_EPSILON) return { state: null, detached: true }
	return { state: { ...state, left }, detached: false }
}

/**
 * `TimeBubble.triggerPresses()`: each recorded cell triggers its current plant
 * first, then its trap. This happens from a VFX-priority actor after detach.
 */
export function triggerTimeBubblePresses(ctx: PlantWorldContext, presses: readonly number[]): void {
	for (const cell of presses) {
		const plant = ctx.plantAt(cell)
		if (plant !== null) triggerPlant(ctx, plant)
		if (ctx.trapAt(cell) !== null) ctx.triggerTrap(cell)
	}
}

/**
 * `TimeBubble.disarmPresses()` before a level transition: plants are uprooted
 * without withering/seed drops, except Rotberry; traps only if
 * `disarmedByActivation`.
 */
export function disarmTimeBubblePresses(ctx: PlantWorldContext, presses: readonly number[]): void {
	for (const cell of presses) {
		const plant = ctx.plantAt(cell)
		if (plant !== null && plant.kind !== 'rotberry') ctx.uproot(cell)
		const trap = ctx.trapAt(cell)
		if (trap !== null && trap.disarmedByActivation) ctx.disarmTrap(cell)
	}
}

/**
 * `TimeBubble.detach()`: clear the buff, queue the VFX-priority press
 * resolution, then call target.next(). The engine must later invoke
 * triggerTimeBubblePresses with the queued list.
 */
export function detachTimeBubble(ctx: PlantWorldContext, target: PlantChar, state: TimeBubbleState): void {
	ctx.setTimeBubble(target, null)
	ctx.queueVfxAction({ kind: 'time-bubble-presses', presses: state.presses })
	ctx.nextTurn(target)
}

export interface TimeBubbleDisarmResult {
	readonly state: TimeBubbleState
}

/** Disarm + clear the press list, returning the state to store on the buff. */
export function disarmTimeBubble(ctx: PlantWorldContext, target: PlantChar, state: TimeBubbleState): TimeBubbleDisarmResult {
	disarmTimeBubblePresses(ctx, state.presses)
	const cleared: TimeBubbleState = { left: state.left, presses: [] }
	ctx.setTimeBubble(target, cleared)
	return { state: cleared }
}

/* -------------------------------------------------------------------------- */
/* Earthroot.Armor / Sungrass.Health pure state                               */
/* -------------------------------------------------------------------------- */

export interface EarthrootArmorState {
	readonly pos: number
	readonly level: number
}

/** `Earthroot.Armor.blocking()` with Java integer division. */
export function earthrootArmorBlocking(scalingDepth: number): number {
	return Math.trunc((scalingDepth + 5) / 2)
}

/** `Armor.level(value)`: raise the shield and re-anchor only when it grows. */
export function levelEarthrootArmor(
	state: EarthrootArmorState | null,
	targetPos: number,
	hitPoints: number,
): EarthrootArmorState {
	if (state !== null && state.level >= hitPoints) return state
	return { pos: targetPos, level: hitPoints }
}

export interface EarthrootArmorAbsorbResult {
	readonly state: EarthrootArmorState | null
	readonly damage: number
	readonly blocked: number
}

/** `Armor.absorb(damage)`: detaches on movement or when the shield breaks. */
export function absorbEarthrootArmor(
	state: EarthrootArmorState,
	targetPos: number,
	damage: number,
	scalingDepth: number,
): EarthrootArmorAbsorbResult {
	if (state.pos !== targetPos) {
		return { state: null, damage, blocked: 0 }
	}
	const block = Math.min(damage, earthrootArmorBlocking(scalingDepth))
	if (state.level <= block) {
		return { state: null, damage: damage - block, blocked: block }
	}
	return { state: { pos: state.pos, level: state.level - block }, damage: damage - block, blocked: block }
}

export interface SungrassHealthState {
	readonly pos: number
	/** Java float `partialHeal`. */
	readonly partialHeal: number
	readonly level: number
}

export function createSungrassHealthState(targetPos: number, hitPoints: number): SungrassHealthState {
	return { pos: targetPos, partialHeal: 0, level: hitPoints }
}

/** `Health.boost(amount)`: adds healing without capping and re-anchors. */
export function boostSungrassHealth(
	state: SungrassHealthState,
	amount: number,
	targetPos: number,
): SungrassHealthState {
	return { ...state, level: state.level + amount, pos: targetPos }
}

export interface SungrassHealthTickResult {
	readonly state: SungrassHealthState | null
	readonly hp: number
	readonly healed: number
	readonly detached: boolean
}

/**
 * One `Sungrass.Health.act()` tick. Upstream detaches after a position change
 * but still completes the current tick, and detaches when level reaches zero.
 * `partialHeal` uses Java float math.
 */
export function tickSungrassHealth(
	state: SungrassHealthState,
	targetPos: number,
	hp: number,
	hitPoints: number,
): SungrassHealthTickResult {
	let detached = state.pos !== targetPos
	let level = state.level
	let nextHp = hp
	let healed = 0
	let partialHeal = f32(state.partialHeal + f32((40 + hitPoints) / 150))

	if (partialHeal > 1) {
		const healThisTurn = Math.trunc(partialHeal)
		partialHeal = f32(partialHeal - healThisTurn)
		level -= healThisTurn
		if (nextHp < hitPoints) {
			const before = nextHp
			nextHp = Math.min(hitPoints, nextHp + healThisTurn)
			healed = nextHp - before
		}
	}

	if (level <= 0) detached = true
	return {
		state: detached ? null : { pos: state.pos, partialHeal, level },
		hp: nextHp,
		healed,
		detached,
	}
}

/* -------------------------------------------------------------------------- */
/* Save codecs                                                                */
/* -------------------------------------------------------------------------- */

export const PLANTS_SAVE_VERSION = 1
export const PLANT_BUFF_SAVE_VERSION = 1

export interface PlantSaveRecord {
	readonly kind: PlantKind
	readonly pos: number
}

export interface PlantsSaveState {
	readonly version: typeof PLANTS_SAVE_VERSION
	readonly plants: readonly PlantSaveRecord[]
}

export class PlantStateError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'PlantStateError'
	}
}

function recordOf(value: unknown): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null
}

function finiteNumber(value: unknown, label: string): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		throw new PlantStateError(`${label} must be a finite number`)
	}
	return value
}

function integer(value: unknown, label: string): number {
	const number = finiteNumber(value, label)
	if (!Number.isInteger(number)) throw new PlantStateError(`${label} must be an integer`)
	return number
}

/** Sorted by cell, matching upstream SparseArray.valueList() save order. */
export function encodePlants(plants: readonly PlantState[]): PlantsSaveState {
	const sorted = [...plants].sort((a, b) => a.pos - b.pos)
	return {
		version: PLANTS_SAVE_VERSION,
		plants: sorted.map(plant => ({ kind: plant.kind, pos: plant.pos })),
	}
}

export function decodePlants(raw: unknown): PlantState[] {
	const record = recordOf(raw)
	if (record === null) throw new PlantStateError('plants save state must be an object')
	if (record.version !== PLANTS_SAVE_VERSION) {
		throw new PlantStateError(`unsupported plants save version: ${String(record.version)}`)
	}
	if (!Array.isArray(record.plants)) throw new PlantStateError('plants save state must contain a plants array')

	const seen = new Set<number>()
	const plants: PlantState[] = []
	for (const entry of record.plants) {
		const plant = recordOf(entry)
		if (plant === null) throw new PlantStateError('plant record must be an object')
		if (!isPlantKind(plant.kind)) throw new PlantStateError(`unknown plant kind: ${String(plant.kind)}`)
		const pos = integer(plant.pos, 'plant.pos')
		if (pos < 0) throw new PlantStateError('plant.pos must be non-negative')
		if (seen.has(pos)) throw new PlantStateError(`duplicate plant at cell ${pos}`)
		seen.add(pos)
		plants.push({ kind: plant.kind, pos })
	}
	return plants.sort((a, b) => a.pos - b.pos)
}

export interface TimeBubbleSaveState {
	readonly version: typeof PLANT_BUFF_SAVE_VERSION
	readonly left: number
	readonly presses: readonly number[]
}

export function encodeTimeBubble(state: TimeBubbleState): TimeBubbleSaveState {
	return { version: PLANT_BUFF_SAVE_VERSION, left: state.left, presses: [...state.presses] }
}

export function decodeTimeBubble(raw: unknown): TimeBubbleState {
	const record = recordOf(raw)
	if (record === null) throw new PlantStateError('time bubble save state must be an object')
	if (record.version !== PLANT_BUFF_SAVE_VERSION) {
		throw new PlantStateError(`unsupported time bubble save version: ${String(record.version)}`)
	}
	const left = finiteNumber(record.left, 'timeBubble.left')
	if (!Array.isArray(record.presses)) throw new PlantStateError('timeBubble.presses must be an array')
	const presses: number[] = []
	for (const value of record.presses) {
		const cell = integer(value, 'timeBubble.press')
		if (cell < 0) throw new PlantStateError('timeBubble press must be non-negative')
		if (presses.includes(cell)) throw new PlantStateError(`duplicate time bubble press: ${cell}`)
		presses.push(cell)
	}
	return { left, presses }
}

export interface EarthrootArmorSaveState {
	readonly version: typeof PLANT_BUFF_SAVE_VERSION
	readonly pos: number
	readonly level: number
}

export function encodeEarthrootArmor(state: EarthrootArmorState): EarthrootArmorSaveState {
	return { version: PLANT_BUFF_SAVE_VERSION, pos: state.pos, level: state.level }
}

export function decodeEarthrootArmor(raw: unknown): EarthrootArmorState {
	const record = recordOf(raw)
	if (record === null) throw new PlantStateError('earthroot armor save state must be an object')
	if (record.version !== PLANT_BUFF_SAVE_VERSION) {
		throw new PlantStateError(`unsupported earthroot armor save version: ${String(record.version)}`)
	}
	const pos = integer(record.pos, 'earthrootArmor.pos')
	const level = integer(record.level, 'earthrootArmor.level')
	if (pos < 0 || level < 0) throw new PlantStateError('earthroot armor pos/level must be non-negative')
	return { pos, level }
}

export interface SungrassHealthSaveState {
	readonly version: typeof PLANT_BUFF_SAVE_VERSION
	readonly pos: number
	readonly partialHeal: number
	readonly level: number
}

export function encodeSungrassHealth(state: SungrassHealthState): SungrassHealthSaveState {
	return {
		version: PLANT_BUFF_SAVE_VERSION,
		pos: state.pos,
		partialHeal: state.partialHeal,
		level: state.level,
	}
}

export function decodeSungrassHealth(raw: unknown): SungrassHealthState {
	const record = recordOf(raw)
	if (record === null) throw new PlantStateError('sungrass health save state must be an object')
	if (record.version !== PLANT_BUFF_SAVE_VERSION) {
		throw new PlantStateError(`unsupported sungrass health save version: ${String(record.version)}`)
	}
	const pos = integer(record.pos, 'sungrassHealth.pos')
	const partialHeal = finiteNumber(record.partialHeal, 'sungrassHealth.partialHeal')
	const level = integer(record.level, 'sungrassHealth.level')
	if (pos < 0 || level < 0) throw new PlantStateError('sungrass health pos/level must be non-negative')
	return { pos, partialHeal, level }
}

/* -------------------------------------------------------------------------- */
/* Integration checklist                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Concrete engine/generation wiring points still required before this module
 * is playable. Exported so integration tasks can pin the list instead of
 * re-deriving it from prose.
 */
export const PLANTS_INTEGRATION_POINTS: readonly string[] = Object.freeze([
	'contracts/MapState: add plants (cell -> {kind,pos}) and level-scoped persistence; save/restore via encodePlants/decodePlants.',
	'generation: instantiate Level.plant callers (PlantsRoom, GardenRoom, SecretGardenRoom, SecretLarderRoom) and add plants to GeneratedLevel/MapState; PlantsRoom must reject firebloom-seed and redraw.',
	'generation: high-grass loot must share the Generator stack; dropItem(random-seed/random-stone) owns Generator.category SEED/STONE deck draws at the same position as HighGrass.',
	'engine movement: Char.move -> Level.occupyCell -> pressCell(hard = hero or sheep); grass trample before trap/plant; Hero.canSelfTrample/actMove in-place branch -> heroSelfTrample.',
	'engine hero: subclass/talent accessors, interrupt/clearHeroAction, ready() resetting canSelfTrample, spendAndNextHero(1/speed) for self-trample.',
	'engine traps/web: trapAt/triggerTrap/discoverTrap/disarmTrap/clearWeb, plus TimekeepersHourglass time-freeze delayed press list; TimeBubble queue resolved at VFX priority.',
	'engine actors: targetAt/hero/lotuses; Blindweed randomDestination+beckon and mob state; Fadeleaf teleport and floor-return transition.',
	'engine buffs: Poison/FireImbue/FrostImbue/ToxicImbue/AdrenalineSurge/Healing/Barkskin/BlobImmunity/Bless/Recharging/Invisibility/Blindness/Cripple/Levitation/Vertigo/Haste, plus Earthroot Armor and Sungrass Health pure helpers and TimeBubble lifecycle.',
	'engine blobs: FireBlob seed 2, ToxicGas seed 100, Freezing.affect cell (Frost 10/30 in water, clears fire, freezes heaps).',
	'engine items: seed content definitions/actions (plant, throw), detach from backpack, Catalog use count, random seed drops, Blandfruit/Dewdrop/Berry heaps, drop pressCell trigger and trample freeze.',
	'engine journal: Bestiary seen/encounter per plant class, Mageroyal refreshed log, Warden plant descriptions.',
	'engine FOV: Warden sees through HIGH_GRASS/FURROWED_GRASS except during the mining fungi quest (Level.updateFieldOfView).',
	'presentation: plant/grass sprite indices 0..14, cell particles/sounds; trample sound pitch must stay on presentation RNG, not gameplay RNG.',
])

/** Known deviations / unclosed upstream behavior for this slice. */
export const PLANTS_KNOWN_GAPS: readonly string[] = Object.freeze([
	'No Frostcap or Dreamfoil exists at the pinned commit; Icecap covers frost and Fadeleaf covers teleport.',
	'Presentation RNG (trample sound pitch Random.Float(0.96,1.05) in pressCell during TimeBubble/time freeze) is intentionally not drawn from gameplay RNG.',
	'Seed/stone deck selection is a callback; its internal Generator deck draws are not implemented here.',
	'Generator.Category.SEED RNG for PlantsRoom, WandOfRegrowth, CursedWand, RegrowthBomb, SandalsOfNature and SecretGarden planting is outside this runtime slice.',
	'Bestiary/Catalog persistence and message resources are callback boundaries.',
	'BlandfruitBush/Dewcatcher/Seedpod seeds have no upstream item type id; their item:* ids are project-local placeholders and are never in the Generator.SEED deck.',
	'Plant.Seed.PlaceHolder is a bag-filter placeholder with no plant behavior and is intentionally outside PlantSeedKind.',
])

/** Every definition, useful for registry validation without importing content. */
export function plantDefinitions(): readonly PlantDefinition[] {
	return PLANT_KINDS.map(kind => PLANT_DEFINITIONS[kind])
}

/** Map a seed to its plant without going through the seed definition record twice. */
export function plantForSeed(seed: PlantSeedKind): PlantDefinition {
	return plantDefinitionForSeed(seed)
}
