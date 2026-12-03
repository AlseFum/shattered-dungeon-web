/**
 * Challenges — pure rules layer for the nine pinned-upstream challenges.
 *
 * Pinned source:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Challenges.java
 *   Dungeon.java (challenges/mobsToChampion state, isChallenged, scalingDepth)
 *   SPDSettings.java (challenge mask bounds), GamesInProgress.java (saved mask)
 *   levels/Level.java (viewDistance, SOU quota, plant, drop)
 *   levels/RegularLevel.java, MiningLevel.java, VaultLevel.java,
 *     rooms/quest/vault/VaultEntranceRoom.java (Into Darkness torches)
 *   levels/PrisonBossLevel.java, CavesBossLevel.java
 *   actors/mobs/Mob.java (swarm intelligence), ChampionEnemy.java (champion buffs)
 *   actors/mobs/Goo.java, Tengu.java, DM300.java, Pylon.java, DwarfKing.java,
 *     YogDzewa.java, YogFist.java (Badder bosses)
 *   actors/Char.java (champion damage/accuracy/evasion hooks)
 *   actors/buffs/WellFed.java, LockedFloor.java, SwarmIntelTracker.java
 *   actors/hero/HeroClass.java, abilities/mage/ElementalBlast.java,
 *     spells/Radiance.java
 *   items/food/Food.java, items/artifacts/HornOfPlenty.java
 *   items/armor/Armor.java, items/wands/WandOfLivingEarth.java
 *   items/potions/PotionOfHealing.java, brews/UnstableBrew.java,
 *     elixirs/ElixirOfAquaticRejuvenation.java, elixirs/ElixirOfHoneyedHealing.java,
 *     exotic/PotionOfShielding.java
 *   items/bombs/RegrowthBomb.java
 *   items/rings/RingOfWealth.java, spells/Recycle.java, scrolls/ScrollOfTransmutation.java,
 *     artifacts/MasterThievesArmband.java
 *   levels/rooms/special/{PitRoom,CryptRoom,CrystalVaultRoom,SacrificeRoom}.java
 *   levels/rooms/special/ShopRoom.java (no challenge hook)
 *   plants/Plant.java, scenes/GameScene.java, items/levels/features/HighGrass.java
 *   Statistics.java, Rankings.java, Badges.java
 *   assets/messages/misc/misc.properties (challenges.* keys)
 *
 * This module is a pure rule layer. It has no Vue/DOM/CSS/Canvas imports, no
 * wall-clock reads, no RNG, no global challenge state and never mutates the
 * world. Every rule takes an explicit `mask` and explicit inputs. Callers own
 * persistence, RNG, actor mutation and UI.
 *
 * Important upstream facts encoded here (not a generic difficulty percentage):
 *   - The mask only selects independent rule toggles; there is exactly one
 *     multiplicative effect in the domain, the end-of-run score multiplier
 *     `1.25 ^ activeChallenges`, rounded to 1/20 (Rankings.java L248-L249).
 *   - No challenge removes healing potions, armor, food or arbitrary loot from
 *     the item pool. NO_SCROLLS withholds every second Scroll of Upgrade quota
 *     (Level.java L233-L240); NO_HERBALISM blocks only Dewdrop drops and plant
 *     rooting (Challenges.isItemBlocked + Level.plant).
 *   - ShopRoom.generateItems has no challenge hook at all in this commit: stock,
 *     prices and the fixed Potion of Healing / armor / food entries are
 *     unchanged. Its drops still pass through Level.drop's item-block guard,
 *     but no fixed shop entry is a Dewdrop.
 *   - Bombs are not globally changed. RegrowthBomb calls PotionOfHealing.heal on
 *     allied characters, so NO_HEALING poisons the hero there; NO_ARMOR changes
 *     the armor DR profile used against physical/explosion damage. No challenge
 *     changes bomb radius or direct bomb damage.
 *   - Unknown mask bits are preserved by `Dungeon.challenges` but ignored by
 *     `Challenges.activeChallenges` (it loops over MASKS only). SPDSettings
 *     clamps its stored value to 0..MAX_VALUE; the in-game editable challenge
 *     window rebuilds the mask from its nine checkboxes and therefore drops
 *     unknown bits on close.
 */

import type { ComponentState } from './contracts'
import { ITEM_IDS } from './content-ids'

export const CHALLENGES_SCHEMA = 'shattered-dungeon-web/challenges' as const
export const CHALLENGES_VERSION = 1 as const

/**
 * Web systems codec id for the persisted `Dungeon.challenges` mask
 * (Dungeon.java L608, saved as "challenges"). It lives in `WorldState.systems`
 * so every adapter (headless, browser, save) reads one authoritative value.
 */
export const CHALLENGE_STATE_COMPONENT = 'engine:challenges' as const
export const CHALLENGE_STATE_VERSION = 1 as const

/* -------------------------------------------------------------------------- */
/* Bits, masks, message keys and UI order                                     */
/* -------------------------------------------------------------------------- */

/** `Challenges` public bit constants (Challenges.java L30-L38). */
export const CHALLENGE_BITS = Object.freeze({
	NO_FOOD: 1,
	NO_ARMOR: 2,
	NO_HEALING: 4,
	NO_HERBALISM: 8,
	SWARM_INTELLIGENCE: 16,
	DARKNESS: 32,
	NO_SCROLLS: 64,
	CHAMPION_ENEMIES: 128,
	STRONGER_BOSSES: 256,
} as const)

export type ChallengeKey = keyof typeof CHALLENGE_BITS
export type ChallengeBit = (typeof CHALLENGE_BITS)[ChallengeKey]

/** `Challenges.MAX_VALUE`. */
export const MAX_VALUE = 511
/** `Challenges.MAX_CHALS`. */
export const MAX_CHALS = 9
/** `Dungeon` bundle keys for challenge state (Dungeon.java L608-L609). */
export const CHALLENGE_SAVE_KEYS = Object.freeze({
	challenges: 'challenges',
	mobsToChampion: 'mobs_to_champion',
} as const)
/** Maximum signed 32-bit value accepted as a persisted `Dungeon.challenges`. */
const MAX_SIGNED_INT = 0x7fffffff

/**
 * `Challenges.NAME_IDS` in exact upstream order (Challenges.java L47-L57).
 * This is the checkbox order used by WndChallenges and WndRanking.
 */
export const CHALLENGE_NAME_IDS = [
	'champion_enemies',
	'stronger_bosses',
	'no_food',
	'no_armor',
	'no_healing',
	'no_herbalism',
	'swarm_intelligence',
	'darkness',
	'no_scrolls',
] as const

export type ChallengeNameId = (typeof CHALLENGE_NAME_IDS)[number]

/** `Challenges.MASKS` in exact upstream order, parallel to NAME_IDS. */
export const CHALLENGE_MASKS = [
	128,
	256,
	1,
	2,
	4,
	8,
	16,
	32,
	64,
] as const

export interface ChallengeDefinition {
	/** Message id used by `Messages.get(Challenges.class, challenge)`. */
	readonly nameId: ChallengeNameId
	/** Upstream constant name. */
	readonly constant: ChallengeKey
	readonly bit: ChallengeBit
	/** Full messages key: `challenges.<nameId>` (misc/misc.properties L216-L233). */
	readonly nameKey: string
	/** Full messages key: `challenges.<nameId>_desc`. */
	readonly descKey: string
	/** English title from the pinned properties file, for headless/debug output. */
	readonly title: string
	/** Upstream source line of the bit constant. */
	readonly sourceLine: string
}

/** The nine definitions in WndChallenges/WndRanking order (NAME_IDS/MASKS). */
export const CHALLENGE_DEFINITIONS: readonly ChallengeDefinition[] = Object.freeze([
	Object.freeze({
		nameId: 'champion_enemies' as const,
		constant: 'CHAMPION_ENEMIES' as const,
		bit: CHALLENGE_BITS.CHAMPION_ENEMIES,
		nameKey: 'challenges.champion_enemies',
		descKey: 'challenges.champion_enemies_desc',
		title: 'Hostile champions',
		sourceLine: 'Challenges.java L37',
	}),
	Object.freeze({
		nameId: 'stronger_bosses' as const,
		constant: 'STRONGER_BOSSES' as const,
		bit: CHALLENGE_BITS.STRONGER_BOSSES,
		nameKey: 'challenges.stronger_bosses',
		descKey: 'challenges.stronger_bosses_desc',
		title: 'Badder bosses',
		sourceLine: 'Challenges.java L38',
	}),
	Object.freeze({
		nameId: 'no_food' as const,
		constant: 'NO_FOOD' as const,
		bit: CHALLENGE_BITS.NO_FOOD,
		nameKey: 'challenges.no_food',
		descKey: 'challenges.no_food_desc',
		title: 'On diet',
		sourceLine: 'Challenges.java L30',
	}),
	Object.freeze({
		nameId: 'no_armor' as const,
		constant: 'NO_ARMOR' as const,
		bit: CHALLENGE_BITS.NO_ARMOR,
		nameKey: 'challenges.no_armor',
		descKey: 'challenges.no_armor_desc',
		title: 'Faith is my armor',
		sourceLine: 'Challenges.java L31',
	}),
	Object.freeze({
		nameId: 'no_healing' as const,
		constant: 'NO_HEALING' as const,
		bit: CHALLENGE_BITS.NO_HEALING,
		nameKey: 'challenges.no_healing',
		descKey: 'challenges.no_healing_desc',
		title: 'Pharmacophobia',
		sourceLine: 'Challenges.java L32',
	}),
	Object.freeze({
		nameId: 'no_herbalism' as const,
		constant: 'NO_HERBALISM' as const,
		bit: CHALLENGE_BITS.NO_HERBALISM,
		nameKey: 'challenges.no_herbalism',
		descKey: 'challenges.no_herbalism_desc',
		title: 'Barren land',
		sourceLine: 'Challenges.java L33',
	}),
	Object.freeze({
		nameId: 'swarm_intelligence' as const,
		constant: 'SWARM_INTELLIGENCE' as const,
		bit: CHALLENGE_BITS.SWARM_INTELLIGENCE,
		nameKey: 'challenges.swarm_intelligence',
		descKey: 'challenges.swarm_intelligence_desc',
		title: 'Swarm intelligence',
		sourceLine: 'Challenges.java L34',
	}),
	Object.freeze({
		nameId: 'darkness' as const,
		constant: 'DARKNESS' as const,
		bit: CHALLENGE_BITS.DARKNESS,
		nameKey: 'challenges.darkness',
		descKey: 'challenges.darkness_desc',
		title: 'Into darkness',
		sourceLine: 'Challenges.java L35',
	}),
	Object.freeze({
		nameId: 'no_scrolls' as const,
		constant: 'NO_SCROLLS' as const,
		bit: CHALLENGE_BITS.NO_SCROLLS,
		nameKey: 'challenges.no_scrolls',
		descKey: 'challenges.no_scrolls_desc',
		title: 'Forbidden runes',
		sourceLine: 'Challenges.java L36',
	}),
])

/** `WndChallenges` title key (`windows/windows.properties`). */
export const CHALLENGE_WINDOW_TITLE_KEY = 'windows.wndchallenges.title'

/** The bit values selected by the upstream randomize slider (2^i, i = 0..8). */
export const ALL_CHALLENGE_BITS = Object.freeze([1, 2, 4, 8, 16, 32, 64, 128, 256] as const)

/** `Challenges.activeChallenges` counts these bits only. */
export function activeChallenges(mask: number): number {
	assertChallengeMask(mask)
	let count = 0
	for (const bit of CHALLENGE_MASKS) {
		if ((mask & bit) !== 0) count += 1
	}
	return count
}

/**
 * `Dungeon.isChallenged(bit)` / `Challenges.isChallenged(bit)`:
 * `(challenges & bit) != 0`. This is intentionally generic: an unknown bit
 * that is present in the mask still tests true, even though no challenge rule
 * consumes it and `activeChallenges` ignores it.
 */
export function isChallenged(mask: number, bit: number): boolean {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(bit) || bit < 0 || bit > MAX_SIGNED_INT) {
		throw new RangeError('challenge bit must be a non-negative safe 32-bit integer')
	}
	return (mask & bit) !== 0
}

/** Look up a definition by message id; unknown ids are a programming error. */
export function challengeDefinitionByNameId(nameId: string): ChallengeDefinition {
	const definition = CHALLENGE_DEFINITIONS.find(entry => entry.nameId === nameId)
	if (definition === undefined) throw new RangeError(`unknown challenge name id: ${nameId}`)
	return definition
}

/** Convenience wrapper for a known NAME_IDS entry. */
export function isChallengeEnabled(mask: number, nameId: ChallengeNameId): boolean {
	return isChallenged(mask, challengeDefinitionByNameId(nameId).bit)
}

/** Known-bit portion of a mask (equivalent to `mask & Challenges.MAX_VALUE`). */
export function activeChallengeMask(mask: number): number {
	assertChallengeMask(mask)
	return mask & MAX_VALUE
}

/**
 * Bits outside the nine known masks. Upstream preserves these in
 * `Dungeon.challenges`; they contribute nothing to activeChallenges.
 */
export function unknownChallengeBits(mask: number): number {
	assertChallengeMask(mask)
	return mask & ~MAX_VALUE
}

/**
 * `SPDSettings.challenges()` read bounds: `getInt(key, 0, 0, MAX_VALUE)`.
 * Negative values become 0 and values above 511 become 511. This is the
 * settings/new-run boundary, not the persisted `Dungeon.challenges` field
 * (which is restored verbatim by Dungeon.restoreFromBundle).
 */
export function clampChallengeMask(mask: number): number {
	if (typeof mask !== 'number' || !Number.isFinite(mask)) {
		throw new RangeError('challenge mask must be a finite number')
	}
	return Math.min(MAX_VALUE, Math.max(0, Math.trunc(mask)))
}

/** Build a mask from NAME_IDS entries. Unknown ids throw; duplicates are harmless. */
export function challengeMaskFromNameIds(ids: readonly ChallengeNameId[]): number {
	if (!Array.isArray(ids)) throw new RangeError('challenge ids must be an array')
	let mask = 0
	for (const id of ids) mask |= challengeDefinitionByNameId(id).bit
	return mask
}

/** Definitions whose bits are present, in NAME_IDS order. */
export function challengeNameIdsForMask(mask: number): readonly ChallengeNameId[] {
	assertChallengeMask(mask)
	return CHALLENGE_DEFINITIONS.filter(entry => (mask & entry.bit) !== 0).map(entry => entry.nameId)
}

/**
 * Toggle one known challenge while preserving unknown bits, mirroring the
 * in-memory `Dungeon.challenges` mutation a checkbox performs. The editable
 * WndChallenges rebuild-from-boxes behavior is represented by
 * `challengeMaskFromNameIds`, which drops unknown bits.
 */
export function toggleChallenge(mask: number, nameId: ChallengeNameId, enabled?: boolean): number {
	assertChallengeMask(mask)
	const bit = challengeDefinitionByNameId(nameId).bit
	const turnOn = enabled ?? (mask & bit) === 0
	return turnOn ? (mask | bit) : (mask & ~bit)
}

/** Shared validation for every public rule that accepts a `Dungeon.challenges` mask. */
export function assertChallengeMask(mask: number): void {
	if (!Number.isSafeInteger(mask) || mask < 0 || mask > MAX_SIGNED_INT) {
		throw new RangeError('challenge mask must be a non-negative safe 32-bit integer')
	}
}

/* -------------------------------------------------------------------------- */
/* Persisted systems codec (`Dungeon.challenges`)                             */
/* -------------------------------------------------------------------------- */

export interface ChallengeState {
	/** `Dungeon.challenges`, restored verbatim; unknown bits are preserved. */
	readonly mask: number
}

/** `Dungeon.challenges` as the versioned `engine:challenges` systems component. */
export function challengeStateComponent(
	mask: number,
	version: number = CHALLENGE_STATE_VERSION,
): ComponentState {
	assertChallengeMask(mask)
	return { typeId: CHALLENGE_STATE_COMPONENT, version, data: { mask } }
}

/**
 * Decode the systems component. Returns null for any other/older component or
 * a malformed mask, so a bad save is rejected by the validation registry instead
 * of silently falling back to 0.
 */
export function readChallengeState(component: ComponentState): ChallengeState | null {
	if (component.typeId !== CHALLENGE_STATE_COMPONENT) return null
	if (component.version !== CHALLENGE_STATE_VERSION) return null
	const mask = component.data.mask
	if (typeof mask !== 'number' || !Number.isSafeInteger(mask) || mask < 0 || mask > MAX_SIGNED_INT) return null
	return { mask }
}

/** Component validator used by the save registry (`validateComponent`). */
export function isChallengeStateComponent(component: ComponentState): boolean {
	return readChallengeState(component) !== null
}

/**
 * Read `Dungeon.challenges` from a `WorldState.systems` list. `null` means the
 * run predates the challenge codec (or the component is absent); callers decide
 * whether that is mask 0 or an explicit completeness gap.
 */
export function challengeMaskFromSystems(systems: readonly ComponentState[]): number | null {
	for (const component of systems) {
		const state = readChallengeState(component)
		if (state !== null) return state.mask
	}
	return null
}

/* -------------------------------------------------------------------------- */
/* Score multiplier and champion badges                                       */
/* -------------------------------------------------------------------------- */

/** `Badges.validateChampion` thresholds (Badges.java L1153-L1167). */
export const CHAMPION_BADGE_THRESHOLDS = Object.freeze([1, 3, 6] as const)

export type ChampionBadge = 'champion-1' | 'champion-2' | 'champion-3'

/** Java `Math.round(float)` for the score multiplier's positive values. */
function javaRoundFloat(value: number): number {
	return Math.floor(Math.fround(Math.fround(value) + 0.5))
}

/**
 * `Statistics.chalMultiplier = (float)Math.pow(1.25, activeChallenges())`,
 * then `Math.round(multiplier * 20f) / 20f` (Rankings.java L248-L249).
 * The rounding is to 1/20, so two challenges are 1.55x, not 1.5625x.
 */
export function challengeScoreMultiplierForCount(active: number): number {
	if (!Number.isSafeInteger(active) || active < 0 || active > MAX_CHALS) {
		throw new RangeError(`active challenge count must be an integer in 0..${MAX_CHALS}`)
	}
	const raw = Math.fround(Math.pow(1.25, active))
	const rounded = javaRoundFloat(Math.fround(raw * 20))
	return Math.fround(rounded / 20)
}

/** Score multiplier for a mask; unknown bits do not count, exactly as upstream. */
export function challengeScoreMultiplier(mask: number): number {
	return challengeScoreMultiplierForCount(activeChallenges(mask))
}

/**
 * The winning badge chosen by `Badges.validateChampion(activeCount)`:
 * 1/3/6 thresholds, highest matching badge. 0 challenges awards nothing.
 */
export function championBadgeForCount(active: number): ChampionBadge | null {
	if (!Number.isSafeInteger(active) || active < 0 || active > MAX_CHALS) {
		throw new RangeError(`active challenge count must be an integer in 0..${MAX_CHALS}`)
	}
	if (active >= 6) return 'champion-3'
	if (active >= 3) return 'champion-2'
	if (active >= 1) return 'champion-1'
	return null
}

/* -------------------------------------------------------------------------- */
/* Item pool / Level.drop / Level.plant                                      */
/* -------------------------------------------------------------------------- */

/** `Challenges.isItemBlocked` only knows this class (Challenges.java L71-L78). */
export const DEWDROP_UPSTREAM_CLASS = 'Dewdrop'
export const DEWDROP_TYPE_ID = ITEM_IDS.dewdrop

export interface ChallengeItemIdentity {
	/** Port content id, when the caller has a registered item. */
	readonly typeId?: string
	/** Upstream simple class name (`Dewdrop`), for generated/legacy items. */
	readonly upstreamClass?: string
}

/**
 * `Challenges.isItemBlocked(Item)` (Challenges.java L71-L78): exactly Dewdrop
 * under NO_HERBALISM. It is not a general "challenge deletes loot" predicate.
 */
export function isItemBlocked(mask: number, item: ChallengeItemIdentity): boolean {
	assertChallengeMask(mask)
	if (!isChallenged(mask, CHALLENGE_BITS.NO_HERBALISM)) return false
	return item.upstreamClass === DEWDROP_UPSTREAM_CLASS || item.typeId === DEWDROP_TYPE_ID
}

/**
 * `Level.drop(item, cell)` returns a dummy heap when `item == null` or the item
 * is blocked; the item never enters the level. Callers should treat false as
 * "drop swallowed", not as an error.
 */
export function levelDropAllowed(mask: number, item: ChallengeItemIdentity | null): boolean {
	return item !== null && !isItemBlocked(mask, item)
}

/**
 * `Level.create()` Upgrade Scroll quota: `LimitedDrops.UPGRADE_SCROLLS.count`
 * is incremented on every granted SOU, then NO_SCROLLS withholds the
 * `addItemToSpawn` when the new count is even. The quota is still consumed.
 * `countAfterIncrement` is the 1-based post-increment count.
 */
export function upgradeScrollSpawned(countAfterIncrement: number, mask: number): boolean {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(countAfterIncrement) || countAfterIncrement < 0) {
		throw new RangeError('upgrade scroll count must be a non-negative integer')
	}
	if (!isChallenged(mask, CHALLENGE_BITS.NO_SCROLLS)) return true
	return countAfterIncrement % 2 !== 0
}

/**
 * `Level.plant` preserves the terrain-normalization prelude (grass placement
 * affects levelgen RNG) and only then returns early under NO_HERBALISM. Seeds
 * are still items and still spawn; they just do not take root.
 */
export function plantTakesRoot(mask: number): boolean {
	assertChallengeMask(mask)
	return !isChallenged(mask, CHALLENGE_BITS.NO_HERBALISM)
}

/** Alias used by seed-throw/GameScene transition call sites. */
export function seedThrowPlants(mask: number): boolean {
	return plantTakesRoot(mask)
}

/** Level.plant normalizes plantable terrain to GRASS before the challenge check. */
export const PLANT_TERRAIN_NORMALIZED_BEFORE_CHALLENGE = true

export interface ItemPoolChallengeRules {
	readonly healingPotionsRemoved: false
	readonly armorRemoved: false
	readonly foodRemoved: false
	readonly seedsStillSpawn: true
	readonly seedsTakeRoot: boolean
	readonly dewdropsBlocked: boolean
	readonly everySecondUpgradeScrollWithheld: boolean
	readonly shopStockFiltered: false
}

/**
 * Item-generation truth table for the nine challenges. This exists to prevent
 * replacing them with a generic "loot penalty": upstream never removes healing
 * potions, armor, food, seeds or arbitrary categories.
 */
export function itemPoolRules(mask: number): ItemPoolChallengeRules {
	assertChallengeMask(mask)
	return {
		healingPotionsRemoved: false,
		armorRemoved: false,
		foodRemoved: false,
		seedsStillSpawn: true,
		seedsTakeRoot: plantTakesRoot(mask),
		dewdropsBlocked: isChallenged(mask, CHALLENGE_BITS.NO_HERBALISM),
		everySecondUpgradeScrollWithheld: isChallenged(mask, CHALLENGE_BITS.NO_SCROLLS),
		shopStockFiltered: false,
	}
}

/**
 * `Bones.get()`: a challenged run (raw `Dungeon.challenges != 0`, including
 * unknown bits) or a custom-seed run does not receive the prior run's item.
 * The remains item itself can still be returned for the hero class; this
 * predicate only covers the carried item.
 */
export function bonesPriorRunItemAllowed(mask: number, customSeedText: string): boolean {
	assertChallengeMask(mask)
	if (typeof customSeedText !== 'string') throw new RangeError('customSeedText must be a string')
	return mask === 0 && customSeedText.length === 0
}

export interface MobSpawnChallengeRules {
	/** No challenge changes MobSpawner rotation or mob counts. */
	readonly regularMobPoolUnchanged: true
	readonly championOverlay: boolean
	readonly strongerBosses: boolean
	readonly initialMobsToChampion: number
}

/**
 * Mob-spawn truth table: the challenge system never replaces the regular
 * rotation or adds extra spawns. HOSTILE_CHAMPIONS overlays a buff on mobs
 * produced by `Level.createMob`; BADDER_BOSSES changes the bosses themselves.
 */
export function mobSpawnRules(mask: number): MobSpawnChallengeRules {
	assertChallengeMask(mask)
	return {
		regularMobPoolUnchanged: true,
		championOverlay: isChallenged(mask, CHALLENGE_BITS.CHAMPION_ENEMIES),
		strongerBosses: isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES),
		initialMobsToChampion: CHAMPION_MOBS_TO_CHAMPION_INITIAL,
	}
}

/* -------------------------------------------------------------------------- */
/* Hunger / Food / Horn of Plenty                                            */
/* -------------------------------------------------------------------------- */

/** `Hunger.HUNGRY` (Hunger.java L40). */
export const HUNGER_HUNGRY = 300
/** `Hunger.STARVING` (Hunger.java L41). */
export const HUNGER_STARVING = 450
/** `(int)(Hunger.STARVING/5f)`, the Horn's satiety per charge. */
export const HORN_SATIETY_PER_CHARGE_BASE = 90

/**
 * `Food.satisfy`: `float foodVal = energy; if (NO_FOOD) foodVal /= 3f;`.
 * Other satiety sources (e.g. ElixirOfHoneyedHealing's HUNGRY/2) do not call
 * this and are unaffected.
 */
export function foodSatietyValue(baseSatiety: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof baseSatiety !== 'number' || !Number.isFinite(baseSatiety) || baseSatiety < 0) {
		throw new RangeError('base satiety must be a finite non-negative number')
	}
	if (!isChallenged(mask, CHALLENGE_BITS.NO_FOOD)) return Math.fround(baseSatiety)
	return Math.fround(baseSatiety / 3)
}

/**
 * `HornOfPlenty.execute`/`doEatEffect`: `(int)(Hunger.STARVING/5f)` then, under
 * NO_FOOD, integer division `satietyPerCharge /= 3` (90 -> 30). The reduced
 * value is also used to compute how many charges are consumed to fill hunger.
 */
export function hornSatietyPerCharge(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.NO_FOOD)
		? Math.trunc(HORN_SATIETY_PER_CHARGE_BASE / 3)
		: HORN_SATIETY_PER_CHARGE_BASE
}

/**
 * `HornOfPlenty.execute` EAT/SNACK charge selection:
 * `satietyPerCharge = (int)(STARVING/5f)` (then /3 under NO_FOOD),
 * `chargesToUse = max(1, hunger.hunger() / satietyPerCharge)` capped by
 * current charge; snack always uses exactly one. `hungerLevel` is Hunger.level;
 * `hunger.hunger()` is `(int)Math.ceil(level)`.
 */
export function hornChargesToEat(
	hungerLevel: number,
	charge: number,
	snack: boolean,
	mask: number,
): number {
	assertChallengeMask(mask)
	if (typeof hungerLevel !== 'number' || !Number.isFinite(hungerLevel) || hungerLevel < 0) {
		throw new RangeError('hungerLevel must be a finite non-negative number')
	}
	if (!Number.isSafeInteger(charge) || charge < 0) throw new RangeError('charge must be a non-negative integer')
	if (typeof snack !== 'boolean') throw new RangeError('snack must be a boolean')
	if (charge <= 0) return 0
	if (snack) return 1
	const satietyPerCharge = hornSatietyPerCharge(mask)
	const hunger = Math.ceil(hungerLevel)
	return Math.min(charge, Math.max(1, Math.trunc(hunger / satietyPerCharge)))
}

/** `WellFed.reset`: left = (int)Hunger.STARVING; NO_FOOD divides left by 3. */
export function wellFedDurationTurns(mask: number): number {
	assertChallengeMask(mask)
	const left = Math.trunc(HUNGER_STARVING)
	return isChallenged(mask, CHALLENGE_BITS.NO_FOOD) ? Math.trunc(left / 3) : left
}

export interface HungerChallengeRules {
	readonly satietyDivisor: 1 | 3
	readonly foodMultiplier: number
	readonly hornSatietyPerCharge: number
	readonly wellFedTurns: number
}

/** Explicit hunger summary; the divisor is 3 only for NO_FOOD. */
export function hungerRules(mask: number): HungerChallengeRules {
	assertChallengeMask(mask)
	const divisor: 1 | 3 = isChallenged(mask, CHALLENGE_BITS.NO_FOOD) ? 3 : 1
	return {
		satietyDivisor: divisor,
		foodMultiplier: Math.fround(1 / divisor),
		hornSatietyPerCharge: hornSatietyPerCharge(mask),
		wellFedTurns: wellFedDurationTurns(mask),
	}
}

/* -------------------------------------------------------------------------- */
/* Healing / Pharmacophobia                                                  */
/* -------------------------------------------------------------------------- */

export interface HealingTarget {
	/** `ch == Dungeon.hero` in PotionOfHealing.heal. */
	readonly isHero: boolean
	/** `ch.HT`. */
	readonly maxHp: number
	/** `hero.lvl`, used by the poison amount. */
	readonly heroLevel: number
}

export type PotionHealingResult =
	| { readonly mode: 'healing'; readonly amount: number; readonly percentPerTick: number }
	| { readonly mode: 'pharmacophobia'; readonly poison: number }

export type PotionShieldingResult =
	| { readonly mode: 'barrier'; readonly amount: number }
	| { readonly mode: 'pharmacophobia'; readonly poison: number }

export type AquaticRejuvenationResult =
	| { readonly mode: 'aqua-healing'; readonly amount: number }
	| { readonly mode: 'pharmacophobia'; readonly poison: number }

function assertHealingTarget(target: HealingTarget): void {
	if (typeof target.isHero !== 'boolean') {
		throw new RangeError('healing target.isHero must be a boolean')
	}
	if (!Number.isSafeInteger(target.maxHp) || target.maxHp <= 0) {
		throw new RangeError('healing target.maxHp must be a positive integer')
	}
	if (!Number.isSafeInteger(target.heroLevel) || target.heroLevel < 0) {
		throw new RangeError('healing target.heroLevel must be a non-negative integer')
	}
}

/** `PotionOfHealing.pharmacophobiaProc`: Poison amount `4 + hero.lvl/2`. */
export function pharmacophobiaPoison(heroLevel: number): number {
	if (!Number.isSafeInteger(heroLevel) || heroLevel < 0) {
		throw new RangeError('hero level must be a non-negative integer')
	}
	return 4 + Math.trunc(heroLevel / 2)
}

/**
 * `PotionOfHealing.heal(ch)`: NO_HEALING only replaces the effect when the
 * target is the hero; other characters heal normally. Otherwise the Healing
 * buff amount is `(int)(0.8f * HT + 14)`, 25% of it per tick.
 *
 * Caller order matters: `PotionOfHealing.apply`/`ElixirOfHoneyedHealing.apply`/
 * `RegrowthBomb.explode` run `PotionOfHealing.cure` first, so the Poison created
 * here is applied after the cure and remains.
 */
export function potionOfHealingHeal(target: HealingTarget, mask: number): PotionHealingResult {
	assertChallengeMask(mask)
	assertHealingTarget(target)
	if (target.isHero && isChallenged(mask, CHALLENGE_BITS.NO_HEALING)) {
		return { mode: 'pharmacophobia', poison: pharmacophobiaPoison(target.heroLevel) }
	}
	const amount = Math.trunc(Math.fround(Math.fround(Math.fround(0.8) * target.maxHp) + 14))
	return { mode: 'healing', amount, percentPerTick: Math.fround(0.25) }
}

/** `PotionOfShielding.apply`: Barrier `(int)(0.6f*HT + 10)` or poison. */
export function potionOfShieldingApply(target: HealingTarget, mask: number): PotionShieldingResult {
	assertChallengeMask(mask)
	assertHealingTarget(target)
	if (target.isHero && isChallenged(mask, CHALLENGE_BITS.NO_HEALING)) {
		return { mode: 'pharmacophobia', poison: pharmacophobiaPoison(target.heroLevel) }
	}
	return { mode: 'barrier', amount: Math.trunc(Math.fround(Math.fround(Math.fround(0.6) * target.maxHp) + 10)) }
}

/** `ElixirOfAquaticRejuvenation.apply`: AquaHealing `Math.round(HT*1.5f)` or poison. */
export function elixirOfAquaticRejuvenationApply(
	target: HealingTarget,
	mask: number,
): AquaticRejuvenationResult {
	assertChallengeMask(mask)
	assertHealingTarget(target)
	if (target.isHero && isChallenged(mask, CHALLENGE_BITS.NO_HEALING)) {
		return { mode: 'pharmacophobia', poison: pharmacophobiaPoison(target.heroLevel) }
	}
	return { mode: 'aqua-healing', amount: Math.round(Math.fround(target.maxHp * 1.5)) }
}

export interface HoneyedHealingResult {
	readonly heal: PotionHealingResult
	/** `Hunger.HUNGRY/2`, unaffected by NO_FOOD. */
	readonly satiety: number
}

/** `ElixirOfHoneyedHealing.apply`: cure + PotionOfHealing.heal + HUNGRY/2. */
export function honeyedHealingApply(target: HealingTarget, mask: number): HoneyedHealingResult {
	const heal = potionOfHealingHeal(target, mask)
	return { heal, satiety: Math.fround(HUNGER_HUNGRY / 2) }
}

/** `RegrowthBomb.explode` heals same-alignment chars through PotionOfHealing.heal. */
export function regrowthBombHeal(target: HealingTarget, mask: number): PotionHealingResult {
	return potionOfHealingHeal(target, mask)
}

export interface PotionWeight {
	readonly upstreamClass: string
	readonly weight: number
}

/** `UnstableBrew.potionChances` (UnstableBrew.java L60-L70). */
export const UNSTABLE_BREW_BASE_WEIGHTS: readonly PotionWeight[] = Object.freeze([
	Object.freeze({ upstreamClass: 'PotionOfHealing', weight: 3 }),
	Object.freeze({ upstreamClass: 'PotionOfMindVision', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfFrost', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfLiquidFlame', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfToxicGas', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfHaste', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfInvisibility', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfLevitation', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfParalyticGas', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfPurity', weight: 2 }),
	Object.freeze({ upstreamClass: 'PotionOfExperience', weight: 1 }),
])

/**
 * Drinking an Unstable Brew under NO_HEALING temporarily sets the healing
 * weight to 0 and restores it to 3 afterwards. The shatter path never changes
 * the table, but PotionOfHealing is not in `canThrowPots`.
 */
export function unstableBrewWeights(mask: number): readonly PotionWeight[] {
	assertChallengeMask(mask)
	const noHealing = isChallenged(mask, CHALLENGE_BITS.NO_HEALING)
	return UNSTABLE_BREW_BASE_WEIGHTS.map(entry =>
		noHealing && entry.upstreamClass === 'PotionOfHealing'
			? Object.freeze({ upstreamClass: entry.upstreamClass, weight: 0 })
			: entry,
	)
}

/** Weight of PotionOfHealing in the Unstable Brew drink pool. */
export function unstableBrewHealingWeight(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.NO_HEALING) ? 0 : 3
}

/** Sum of the Unstable Brew weights after the NO_HEALING edit. */
export function unstableBrewTotalWeight(mask: number): number {
	return unstableBrewWeights(mask).reduce((total, entry) => total + entry.weight, 0)
}

/* -------------------------------------------------------------------------- */
/* Armor / Faith is my armor                                                 */
/* -------------------------------------------------------------------------- */

export type ArmorAugment = 'none' | 'evasion' | 'defense'

export interface ArmorDrInput {
	/** `Armor.tier`; ClothArmor is tier 1, not 0. */
	readonly tier: number
	/** `buffedLvl()`. */
	readonly level: number
	readonly augment: ArmorAugment
}

export interface ArmorDrRange {
	readonly min: number
	readonly max: number
}

function assertArmorInput(input: ArmorDrInput): void {
	if (!Number.isSafeInteger(input.tier) || input.tier < 0) {
		throw new RangeError('armor tier must be a non-negative integer')
	}
	if (!Number.isSafeInteger(input.level) || input.level < 0) {
		throw new RangeError('armor level must be a non-negative integer')
	}
	if (input.augment !== 'none' && input.augment !== 'evasion' && input.augment !== 'defense') {
		throw new RangeError('armor augment must be none, evasion or defense')
	}
}

/** `Augment.defenseFactor(lvl)`: none 0, evasion -(2+lvl), defense +(2+lvl). */
export function armorAugmentDefenseFactor(level: number, augment: ArmorAugment): number {
	if (!Number.isSafeInteger(level) || level < 0) throw new RangeError('armor level must be a non-negative integer')
	switch (augment) {
		case 'none': return 0
		case 'evasion': return -(2 + level)
		case 'defense': return 2 + level
		default: throw new RangeError('armor augment must be none, evasion or defense')
	}
}

/**
 * `Armor.DRMax(lvl)`:
 *   NO_ARMOR: 1 + tier + lvl + augment.defenseFactor(lvl)
 *   normal:   tier*(2+lvl) + augment.defenseFactor(lvl), clamped by the
 *             odd "+1 then /2" catch-up formula when lvl exceeds that max.
 */
export function armorDrMax(input: ArmorDrInput, mask: number): number {
	assertChallengeMask(mask)
	assertArmorInput(input)
	const augment = armorAugmentDefenseFactor(input.level, input.augment)
	if (isChallenged(mask, CHALLENGE_BITS.NO_ARMOR)) {
		return 1 + input.tier + input.level + augment
	}
	const max = input.tier * (2 + input.level) + augment
	if (input.level > max) return Math.trunc((input.level - max + 1) / 2)
	return max
}

/**
 * `Armor.DRMin(lvl)`: NO_ARMOR is always 0; normally `lvl - DRMax(lvl)` when
 * lvl >= max, otherwise lvl itself. Note this calls DRMax with the same mask.
 */
export function armorDrMin(input: ArmorDrInput, mask: number): number {
	assertChallengeMask(mask)
	assertArmorInput(input)
	if (isChallenged(mask, CHALLENGE_BITS.NO_ARMOR)) return 0
	const max = armorDrMax(input, mask)
	return input.level >= max ? input.level - max : input.level
}

/** Convenience DR roll bounds for the same armor and mask. */
export function armorDrRange(input: ArmorDrInput, mask: number): ArmorDrRange {
	return { min: armorDrMin(input, mask), max: armorDrMax(input, mask) }
}

/**
 * `WandOfLivingEarth.EarthGuardian.drRoll`:
 *   NO_ARMOR: NormalIntRange(wandLevel, 2 + wandLevel)
 *   normal:   NormalIntRange(wandLevel, 3 + 3*wandLevel)
 * The values are inclusive bounds for the caller-owned RNG.
 */
export function earthGuardianDrRange(wandLevel: number, mask: number): ArmorDrRange {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(wandLevel) || wandLevel < 0) {
		throw new RangeError('wand level must be a non-negative integer')
	}
	const max = isChallenged(mask, CHALLENGE_BITS.NO_ARMOR) ? 2 + wandLevel : 3 + 3 * wandLevel
	return { min: wandLevel, max }
}

/** `WandOfLivingEarth.upgradeStat3` text: "min-max". */
export function earthGuardianUpgradeStat(wandLevel: number, mask: number): string {
	const range = earthGuardianDrRange(wandLevel, mask)
	return `${range.min}-${range.max}`
}

/* -------------------------------------------------------------------------- */
/* Into Darkness                                                             */
/* -------------------------------------------------------------------------- */

/** `Level.viewDistance` (Level.java L158). */
export const VIEW_DISTANCE_NORMAL = 8
export const VIEW_DISTANCE_DARKNESS = 2
/** Other light sources are 1/5 duration under DARKNESS. */
export const DARKNESS_LIGHT_DURATION_DIVISOR = 5

export function levelViewDistance(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.DARKNESS) ? VIEW_DISTANCE_DARKNESS : VIEW_DISTANCE_NORMAL
}

/**
 * `YogDzewa.updateVisibility`: base 4, then `max(4-(phase-1), 1)` after phase
 * 1 while the boss is alive; DARKNESS clamps that to at most 2. `alive` is the
 * second half of the upstream condition (`phase > 1 && isAlive()`); after the
 * final death the method is still called once with `isAlive() == false`, which
 * leaves the base 4 and only applies the DARKNESS clamp.
 */
export function yogViewDistance(phase: number, mask: number, alive = true): number {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(phase) || phase < 0) throw new RangeError('phase must be a non-negative integer')
	if (typeof alive !== 'boolean') throw new RangeError('alive must be a boolean')
	let distance = 4
	if (phase > 1 && alive) distance = Math.max(4 - (phase - 1), 1)
	if (isChallenged(mask, CHALLENGE_BITS.DARKNESS)) distance = Math.min(distance, 2)
	return distance
}

export type DarknessTorchLocation = 'regular' | 'mining' | 'vault' | 'vault-entrance'

/**
 * Torches added by the level's createItems, before the item-block guard:
 *   RegularLevel: 1, plus 1 more on a LARGE feeling (separate Random.Long()).
 *   MiningLevel: 1.
 *   VaultLevel: 2 (separate Random.Long()).
 *   VaultEntranceRoom: 1 on each of its three layout cases.
 * With DARKNESS off, none of these hooks run.
 */
export function darknessTorchCount(
	location: DarknessTorchLocation,
	mask: number,
	largeFeeling = false,
): number {
	assertChallengeMask(mask)
	if (typeof largeFeeling !== 'boolean') throw new RangeError('largeFeeling must be a boolean')
	if (!isChallenged(mask, CHALLENGE_BITS.DARKNESS)) return 0
	switch (location) {
		case 'regular': return largeFeeling ? 2 : 1
		case 'mining': return 1
		case 'vault': return 2
		case 'vault-entrance': return 1
		default: throw new RangeError(`unknown darkness torch location: ${String(location)}`)
	}
}

export type LightSource = 'prismatic-light-wand' | 'radiance' | 'elemental-blast-prismatic'

/**
 * `Dungeon.level.viewDistance < 6` gates the Prismatic Light and Radiance light
 * buffs; both call sites use that exact comparison.
 */
export function lightBuffApplies(effectiveViewDistance: number): boolean {
	if (!Number.isFinite(effectiveViewDistance)) throw new RangeError('view distance must be finite')
	return effectiveViewDistance < 6
}

/**
 * Upstream light durations:
 *   WandOfPrismaticLight.onZap:  DARKNESS ? 2f+lvl : 10f+5f*lvl
 *   Radiance.onCast:             DARKNESS ? 20f    : 100f
 *   ElementalBlast (prismatic):  effectMulti * (DARKNESS ? 10f : 50f)
 * All are 1/5 of the normal duration. The caller still owns the
 * `effectiveViewDistance < 6` gate via `lightBuffApplies`.
 */
export function lightSourceDuration(
	source: LightSource,
	level: number,
	mask: number,
	effectMultiplier = 1,
): number {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(level) || level < 0) throw new RangeError('light source level must be a non-negative integer')
	if (typeof effectMultiplier !== 'number' || !Number.isFinite(effectMultiplier) || effectMultiplier < 0) {
		throw new RangeError('effectMultiplier must be a finite non-negative number')
	}
	const dark = isChallenged(mask, CHALLENGE_BITS.DARKNESS)
	switch (source) {
		case 'prismatic-light-wand': return dark ? 2 + level : 10 + 5 * level
		case 'radiance': return dark ? 20 : 100
		case 'elemental-blast-prismatic': return Math.fround(effectMultiplier * (dark ? 10 : 50))
		default: throw new RangeError(`unknown light source: ${String(source)}`)
	}
}

/* -------------------------------------------------------------------------- */
/* Swarm intelligence                                                        */
/* -------------------------------------------------------------------------- */

/** `Mob.processSwarmIntel` / `swarmAlertRange` (Mob.java L315-L352). */
export const SWARM_ALERT_START_RANGE = 2
export const SWARM_ALERT_RANGE_PER_TURN = 2
export const SWARM_ALERT_MAX_RANGE = 12

/**
 * `2 * (int)max(now - timeSeenAt, 0)`, gated to 0..12. First seen sets
 * `timeSeenAt = now-1`, so the first alert range is 2; breaking vision resets
 * `timeSeenAt` to Float.MAX_VALUE, dropping the range back to 0 immediately.
 */
export function swarmAlertRange(turnsSinceFirstSeen: number): number {
	if (typeof turnsSinceFirstSeen !== 'number' || !Number.isFinite(turnsSinceFirstSeen)) {
		throw new RangeError('turnsSinceFirstSeen must be a finite number')
	}
	const elapsed = Math.trunc(Math.max(turnsSinceFirstSeen, 0))
	const range = SWARM_ALERT_RANGE_PER_TURN * elapsed
	return Math.min(Math.max(range, 0), SWARM_ALERT_MAX_RANGE)
}

export interface SwarmIntelInput {
	readonly mask: number
	readonly alignment: 'enemy' | 'ally' | 'neutral'
	readonly hunting: boolean
	readonly enemyInFov: boolean
	readonly enemyAlive: boolean
	readonly enemyAlly: boolean
}

/**
 * The alert branch requires: enemy alignment, HUNTING state, challenge on,
 * `enemyInFOV`, a non-null living enemy whose alignment is ALLY. Otherwise
 * `timeSeenAt` resets.
 */
export function swarmIntelShouldAlert(input: SwarmIntelInput): boolean {
	assertChallengeMask(input.mask)
	if (typeof input.hunting !== 'boolean' || typeof input.enemyInFov !== 'boolean'
		|| typeof input.enemyAlive !== 'boolean' || typeof input.enemyAlly !== 'boolean') {
		throw new RangeError('swarm intel boolean flags must be booleans')
	}
	if (!isChallenged(input.mask, CHALLENGE_BITS.SWARM_INTELLIGENCE)) return false
	return input.alignment === 'enemy' && input.hunting && input.enemyInFov
		&& input.enemyAlive && input.enemyAlly
}

/** Nearby enemies with `state != HUNTING` and `paralysed <= 0` are beckoned. */
export function swarmIntelBeckons(mobParalysed: number, mobHunting: boolean): boolean {
	if (typeof mobParalysed !== 'number' || !Number.isFinite(mobParalysed)) {
		throw new RangeError('mobParalysed must be a finite number')
	}
	return mobParalysed <= 0 && !mobHunting
}

/* -------------------------------------------------------------------------- */
/* Hostile champions                                                         */
/* -------------------------------------------------------------------------- */

export const CHAMPION_TYPES = [
	'blazing',
	'projecting',
	'antimagic',
	'giant',
	'blessed',
	'growing',
] as const

export type ChampionType = (typeof CHAMPION_TYPES)[number]

export interface ChampionTypeDefinition {
	readonly upstreamClass: string
	/** Nested-class message key, e.g. `actors.buffs.championenemy$blazing.name`. */
	readonly nameKey: string
	readonly color: number
	readonly rays: number
	readonly meleeDamageFactor: number
	readonly damageTakenFactor: number
	readonly evasionAndAccuracyFactor: number
	/** Extra melee reach in tiles; 0 means normal adjacency. */
	readonly extraReachTiles: number
	readonly grantsLargeProperty: boolean
	readonly immuneToBurning: boolean
	/** AntiMagic.RESISTS: full immunity to the listed magical effects/damage. */
	readonly immuneToMagic: boolean
	readonly ignitesOnHit: boolean
	readonly spreadsFireOnDeath: boolean
	readonly growing: boolean
}

/** All six ChampionEnemy subclasses and their pinned constants. */
export const CHAMPION_TYPE_DEFINITIONS: Readonly<Record<ChampionType, ChampionTypeDefinition>> = Object.freeze({
	blazing: Object.freeze({
		upstreamClass: 'ChampionEnemy.Blazing',
		nameKey: 'actors.buffs.championenemy$blazing.name',
		color: 0xFF8800,
		rays: 4,
		meleeDamageFactor: 1.25,
		damageTakenFactor: 1,
		evasionAndAccuracyFactor: 1,
		extraReachTiles: 0,
		grantsLargeProperty: false,
		immuneToBurning: true,
		immuneToMagic: false,
		ignitesOnHit: true,
		spreadsFireOnDeath: true,
		growing: false,
	}),
	projecting: Object.freeze({
		upstreamClass: 'ChampionEnemy.Projecting',
		nameKey: 'actors.buffs.championenemy$projecting.name',
		color: 0x8800FF,
		rays: 4,
		meleeDamageFactor: 1.25,
		damageTakenFactor: 1,
		evasionAndAccuracyFactor: 1,
		extraReachTiles: 4,
		grantsLargeProperty: false,
		immuneToBurning: false,
		immuneToMagic: false,
		ignitesOnHit: false,
		spreadsFireOnDeath: false,
		growing: false,
	}),
	antimagic: Object.freeze({
		upstreamClass: 'ChampionEnemy.AntiMagic',
		nameKey: 'actors.buffs.championenemy$antimagic.name',
		color: 0x00FF00,
		rays: 5,
		meleeDamageFactor: 1,
		damageTakenFactor: 0.5,
		evasionAndAccuracyFactor: 1,
		extraReachTiles: 0,
		grantsLargeProperty: false,
		immuneToBurning: false,
		immuneToMagic: true,
		ignitesOnHit: false,
		spreadsFireOnDeath: false,
		growing: false,
	}),
	giant: Object.freeze({
		upstreamClass: 'ChampionEnemy.Giant',
		nameKey: 'actors.buffs.championenemy$giant.name',
		color: 0x0088FF,
		rays: 5,
		meleeDamageFactor: 1,
		damageTakenFactor: Math.fround(0.2),
		evasionAndAccuracyFactor: 1,
		extraReachTiles: 2,
		grantsLargeProperty: true,
		immuneToBurning: false,
		immuneToMagic: false,
		ignitesOnHit: false,
		spreadsFireOnDeath: false,
		growing: false,
	}),
	blessed: Object.freeze({
		upstreamClass: 'ChampionEnemy.Blessed',
		nameKey: 'actors.buffs.championenemy$blessed.name',
		color: 0xFFFF00,
		rays: 6,
		meleeDamageFactor: 1,
		damageTakenFactor: 1,
		evasionAndAccuracyFactor: 4,
		extraReachTiles: 0,
		grantsLargeProperty: false,
		immuneToBurning: false,
		immuneToMagic: false,
		ignitesOnHit: false,
		spreadsFireOnDeath: false,
		growing: false,
	}),
	growing: Object.freeze({
		upstreamClass: 'ChampionEnemy.Growing',
		nameKey: 'actors.buffs.championenemy$growing.name',
		color: 0xFF2222,
		rays: 6,
		meleeDamageFactor: 1.19,
		damageTakenFactor: Math.fround(1 / Math.fround(1.19)),
		evasionAndAccuracyFactor: Math.fround(1.19),
		extraReachTiles: 0,
		grantsLargeProperty: false,
		immuneToBurning: false,
		immuneToMagic: false,
		ignitesOnHit: false,
		spreadsFireOnDeath: false,
		growing: true,
	}),
})

export const CHAMPION_SPAWN_WARNING_KEY = 'actors.buffs.championenemy.warn'
export const CHAMPION_MOBS_TO_CHAMPION_INITIAL = 1
export const CHAMPION_ROLL_COUNT = 6
export const GROWING_CHAMPION_TICK = 4
export const GROWING_CHAMPION_STEP = 0.01
export const GROWING_CHAMPION_INITIAL = 1.19

/**
 * `ChampionEnemy.rollForChampion` counter refill:
 * `8 - Math.min(20, scalingDepth-1)/10f`. This is the exact float, so a depth
 * 11 refill is 7 and a depth 21+ refill is 6 (the properties text rounds these
 * to "1/8" and "1/6").
 */
export function championMobsUntilNext(scalingDepth: number): number {
	if (!Number.isSafeInteger(scalingDepth) || scalingDepth < 1) {
		throw new RangeError('scalingDepth must be a positive integer')
	}
	return Math.fround(8 - Math.fround(Math.min(20, scalingDepth - 1) / 10))
}

export type ChampionMobKind = 'crab' | 'thief' | 'guard' | 'bat' | 'other'

/** Standout enemies cannot become champions below the listed scaling depths. */
export function championMobEligible(mobKind: ChampionMobKind, scalingDepth: number): boolean {
	if (!Number.isSafeInteger(scalingDepth) || scalingDepth < 1) {
		throw new RangeError('scalingDepth must be a positive integer')
	}
	switch (mobKind) {
		case 'crab': return scalingDepth > 3
		case 'thief': return scalingDepth > 4
		case 'guard': return scalingDepth > 7
		case 'bat': return scalingDepth > 9
		case 'other': return true
		default: throw new RangeError(`unknown champion mob kind: ${String(mobKind)}`)
	}
}

export interface ChampionRollInput {
	readonly mask: number
	/** Current `Dungeon.mobsToChampion` (a float; may be negative in a save). */
	readonly mobsToChampion: number
	/** `Dungeon.scalingDepth()`, 26 during ascent. */
	readonly scalingDepth: number
	readonly mobKind: ChampionMobKind
	/** `mob.state == mob.PASSIVE`; only PASSIVE is preserved. */
	readonly mobPassive: boolean
	/** The 0..5 result of the always-drawn `Random.Int(6)` type roll. */
	readonly typeRoll: number
}

export interface ChampionRollResult {
	/** Counter after the unconditional decrement and possible refill. */
	readonly mobsToChampion: number
	/** Rolled type. The roll is consumed even when no champion is applied. */
	readonly rolledType: ChampionType
	readonly applied: boolean
	/** True when the challenge was on and the mob-kind depth guard blocked it. */
	readonly blockedByMobKind: boolean
	/** `m.state = m.WANDERING` if it was not PASSIVE. */
	readonly newState: 'wandering' | 'passive'
	readonly stateChanged: boolean
	readonly typeRollConsumed: true
}

/**
 * `ChampionEnemy.rollForChampion(m)`.
 *
 * Always decrements `mobsToChampion` and always consumes the six-way type
 * roll, even when the challenge is off or the mob is blocked, so levelgen RNG
 * draw counts stay constant. A blocked mob leaves the counter at <= 0 (the
 * next spawn rolls again). A successful application refills the counter by
 * `championMobsUntilNext(scalingDepth)` and wakes a non-PASSIVE mob.
 */
export function rollForChampion(input: ChampionRollInput): ChampionRollResult {
	assertChallengeMask(input.mask)
	if (typeof input.mobsToChampion !== 'number' || !Number.isFinite(input.mobsToChampion)) {
		throw new RangeError('mobsToChampion must be a finite number')
	}
	if (!Number.isSafeInteger(input.typeRoll) || input.typeRoll < 0 || input.typeRoll >= CHAMPION_ROLL_COUNT) {
		throw new RangeError(`typeRoll must be an integer in 0..${CHAMPION_ROLL_COUNT - 1}`)
	}
	const rolledType = CHAMPION_TYPES[input.typeRoll]
	if (rolledType === undefined) throw new RangeError('invalid champion type roll')
	const counter = Math.fround(input.mobsToChampion - 1)
	const base = {
		rolledType,
		typeRollConsumed: true as const,
	} as const
	if (counter > 0 || !isChallenged(input.mask, CHALLENGE_BITS.CHAMPION_ENEMIES)) {
		return {
			...base,
			mobsToChampion: counter,
			applied: false,
			blockedByMobKind: false,
			newState: input.mobPassive ? 'passive' : 'wandering',
			stateChanged: false,
		}
	}
	if (!championMobEligible(input.mobKind, input.scalingDepth)) {
		return {
			...base,
			mobsToChampion: counter,
			applied: false,
			blockedByMobKind: true,
			newState: input.mobPassive ? 'passive' : 'wandering',
			stateChanged: false,
		}
	}
	const refill = championMobsUntilNext(input.scalingDepth)
	const newState = input.mobPassive ? 'passive' : 'wandering'
	return {
		...base,
		mobsToChampion: Math.fround(counter + refill),
		applied: true,
		blockedByMobKind: false,
		newState,
		stateChanged: !input.mobPassive,
	}
}

/**
 * Growing champion float field: starts at 1.19f and adds 0.01f once every
 * 4 ticks (`act()`), with Java float accumulation. `acts` is the number of
 * completed 4-tick acts since the buff was applied.
 */
export function growingChampionMultiplier(acts: number): number {
	if (!Number.isSafeInteger(acts) || acts < 0) throw new RangeError('acts must be a non-negative integer')
	let multiplier = Math.fround(GROWING_CHAMPION_INITIAL)
	for (let i = 0; i < acts; i += 1) multiplier = Math.fround(multiplier + Math.fround(GROWING_CHAMPION_STEP))
	return multiplier
}

export interface GrowingChampionStats {
	readonly multiplier: number
	readonly meleeDamageFactor: number
	readonly damageTakenFactor: number
	readonly evasionAndAccuracyFactor: number
	/** `(int)(100*(multiplier-1))` from Growing.desc(). */
	readonly damageBoostPercent: number
	/** `(int)(100*(1-1/multiplier))` from Growing.desc(). */
	readonly damageReductionPercent: number
}

export function championGrowingStats(acts: number): GrowingChampionStats {
	const multiplier = growingChampionMultiplier(acts)
	return {
		multiplier,
		meleeDamageFactor: multiplier,
		damageTakenFactor: Math.fround(1 / multiplier),
		evasionAndAccuracyFactor: multiplier,
		damageBoostPercent: Math.trunc(Math.fround(100 * Math.fround(multiplier - 1))),
		damageReductionPercent: Math.trunc(Math.fround(100 * Math.fround(1 - Math.fround(1 / multiplier)))),
	}
}

function championGrowingValue(type: ChampionType, growingMultiplier: number | undefined): number | null {
	if (type !== 'growing') return null
	const multiplier = growingMultiplier ?? growingChampionMultiplier(0)
	if (typeof multiplier !== 'number' || !Number.isFinite(multiplier) || multiplier <= 0) {
		throw new RangeError('growingMultiplier must be a finite positive number')
	}
	return multiplier
}

/** `ChampionEnemy.meleeDamageFactor`. */
export function championMeleeMultiplier(type: ChampionType, growingMultiplier?: number): number {
	const growing = championGrowingValue(type, growingMultiplier)
	if (growing !== null) return growing
	const definition = CHAMPION_TYPE_DEFINITIONS[type]
	if (definition === undefined) throw new RangeError(`unknown champion type: ${String(type)}`)
	return definition.meleeDamageFactor
}

/** `ChampionEnemy.damageTakenFactor`. */
export function championDamageTakenFactor(type: ChampionType, growingMultiplier?: number): number {
	const growing = championGrowingValue(type, growingMultiplier)
	if (growing !== null) return Math.fround(1 / growing)
	const definition = CHAMPION_TYPE_DEFINITIONS[type]
	if (definition === undefined) throw new RangeError(`unknown champion type: ${String(type)}`)
	return Math.fround(definition.damageTakenFactor)
}

/** `ChampionEnemy.evasionAndAccuracyFactor`. */
export function championEvasionAccuracyFactor(type: ChampionType, growingMultiplier?: number): number {
	const growing = championGrowingValue(type, growingMultiplier)
	if (growing !== null) return growing
	const definition = CHAMPION_TYPE_DEFINITIONS[type]
	if (definition === undefined) throw new RangeError(`unknown champion type: ${String(type)}`)
	return definition.evasionAndAccuracyFactor
}

/** `ChampionEnemy.canAttackWithExtraReach` maximum distance. */
export function championExtraReach(type: ChampionType): number {
	const definition = CHAMPION_TYPE_DEFINITIONS[type]
	if (definition === undefined) throw new RangeError(`unknown champion type: ${String(type)}`)
	return definition.extraReachTiles
}

/**
 * `Char.damage`: for each champion buff,
 * `dmg = (int)Math.ceil(dmg * damageTakenFactor())`. A character can have
 * multiple champion buffs in a tampered save; pass them in order.
 */
export function championDamageTaken(
	baseDamage: number,
	types: readonly ChampionType[],
	growingMultiplier?: number,
): number {
	if (!Number.isFinite(baseDamage) || baseDamage < 0) throw new RangeError('baseDamage must be a finite non-negative number')
	let damage = baseDamage
	for (const type of types) {
		damage = Math.ceil(Math.fround(damage * championDamageTakenFactor(type, growingMultiplier)))
	}
	return damage
}

/** `Char.attack`: the buff factor is multiplied into the float damage, then rounded. */
export function championMeleeDamage(
	baseDamage: number,
	type: ChampionType,
	growingMultiplier?: number,
): number {
	if (!Number.isFinite(baseDamage) || baseDamage < 0) throw new RangeError('baseDamage must be a finite non-negative number')
	return Math.round(Math.fround(baseDamage * championMeleeMultiplier(type, growingMultiplier)))
}

/** `ChampionEnemy` immunities.add(AllyBuff.class): champions cannot be allies. */
export const CHAMPION_CANNOT_BE_TURNED_ALLY = true
/** `Level.spawnMob` logs the hero warning when the spawned mob is a champion. */
export const CHAMPION_SPAWN_WARNS_HERO = true
/** `ChampionEnemy.Giant` adds Char.Property.LARGE via Char.properties(). */
export function championGrantsLargeProperty(type: ChampionType): boolean {
	const definition = CHAMPION_TYPE_DEFINITIONS[type]
	if (definition === undefined) throw new RangeError(`unknown champion type: ${String(type)}`)
	return definition.grantsLargeProperty
}

/* -------------------------------------------------------------------------- */
/* Badder bosses                                                             */
/* -------------------------------------------------------------------------- */

export type BossKey = 'goo' | 'tengu' | 'dm300' | 'dwarf-king' | 'yog-dzewa' | 'pylon' | 'yog-fist'

/** `LockedFloor` initial `left` and cap (LockedFloor.java L33, L48-L51). */
export const LOCKED_FLOOR_TURNS = 50
export const LOCKED_FLOOR_TURNS_STRONGER_BOSSES = 20
export const LOCKED_FLOOR_MAX_TURNS = 50

export function lockedFloorInitialTurns(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
		? LOCKED_FLOOR_TURNS_STRONGER_BOSSES
		: LOCKED_FLOOR_TURNS
}

/**
 * Boss max HP in the pinned sources:
 *   Goo 100/120, Tengu 200/250, DM-300 300/400, Dwarf King 300/450,
 *   Pylon 50/80, Yog-Dzewa 1000 both, YogFist 300 both.
 */
export function bossMaxHp(boss: BossKey, mask: number): number {
	assertChallengeMask(mask)
	const strong = isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
	switch (boss) {
		case 'goo': return strong ? 120 : 100
		case 'tengu': return strong ? 250 : 200
		case 'dm300': return strong ? 400 : 300
		case 'dwarf-king': return strong ? 450 : 300
		case 'pylon': return strong ? 80 : 50
		case 'yog-dzewa': return 1000
		case 'yog-fist': return 300
		default: throw new RangeError(`unknown boss: ${String(boss)}`)
	}
}

/* Goo ---------------------------------------------------------------------- */

/** Goo heal increment ramp: cap 1 normally, cap 3 and +1 per water heal on challenge. */
export function gooHealIncrement(current: number, mask: number): number {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(current) || current < 1) throw new RangeError('goo heal increment must be a positive integer')
	if (isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) && current < 3) return current + 1
	return current
}

/** Goo pumps up by 1 per action normally, 2 on challenge (one turn instead of two). */
export function gooPumpPerTurn(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 2 : 1
}

/** Goo damage -> LockedFloor.addTime: normal `dmg*1.5`, challenge `dmg`. */
export function gooLockTimeForDamage(damage: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) throw new RangeError('damage must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? damage : Math.fround(damage * 1.5)
}

/** Goo water heal -> LockedFloor.removeTime: normal `heal*1.5`, challenge `heal`. */
export function gooLockTimeForHeal(heal: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof heal !== 'number' || !Number.isFinite(heal) || heal < 0) throw new RangeError('heal must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? heal : Math.fround(heal * 1.5)
}

/* Tengu -------------------------------------------------------------------- */

/** `TenguDartTrap.poisonAmount`: 8 normally, 15 on challenge. */
export function tenguDartPoison(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 15 : 8
}

/**
 * `PrisonBossLevel.placeTrapsInTenguCell`: challenge replaces the requested
 * fill with `0.675f + fill/4f` (the patch then ramps 78%-90%).
 */
export function tenguTrapFill(requestedFill: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof requestedFill !== 'number' || !Number.isFinite(requestedFill) || requestedFill < 0 || requestedFill > 1) {
		throw new RangeError('requestedFill must be a finite number in [0,1]')
	}
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
		? Math.fround(0.675 + requestedFill / 4)
		: Math.fround(requestedFill)
}

/**
 * `Tengu.useAbility` raw ability roll: normal `Random.Int(3)` (0/1/2), challenge
 * `Random.Int(2)*2` (0/2; fire is excluded as a base roll). The reroll-on-same
 * loop is caller-owned.
 */
export function tenguAbilityChoice(mask: number, roll: number): 0 | 1 | 2 {
	assertChallengeMask(mask)
	if (isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)) {
		if (!Number.isSafeInteger(roll) || roll < 0 || roll > 1) throw new RangeError('challenge tengu roll must be 0 or 1')
		return (roll * 2) as 0 | 2
	}
	if (!Number.isSafeInteger(roll) || roll < 0 || roll > 2) throw new RangeError('tengu roll must be 0..2')
	return roll as 0 | 1 | 2
}

/**
 * `Tengu.useAbility` spend: challenge spends no time when >=4 uses behind,
 * otherwise one tick; normal spends one tick when >=4 behind, otherwise two.
 */
export function tenguAbilitySpendTicks(usesBehind: number, mask: number): number {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(usesBehind) || usesBehind < 0) throw new RangeError('usesBehind must be a non-negative integer')
	if (isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)) return usesBehind >= 4 ? 0 : 1
	return usesBehind >= 4 ? 1 : 2
}

/** Challenge casts an extra FIRE ability after any non-fire ability use. */
export function tenguCastsExtraFire(mask: number): boolean {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
}

/** Tengu damage -> LockedFloor.addTime: normal `dmg`, challenge `2*dmg/3`. */
export function tenguLockTimeForDamage(damage: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) throw new RangeError('damage must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? Math.fround(2 * damage / 3) : damage
}

/* DM-300 and Pylons -------------------------------------------------------- */

/** `DM300`: MIN_COOLDOWN 5; MAX_COOLDOWN 9 normally, 7 on challenge. */
export function dm300AbilityCooldownRange(mask: number): ArmorDrRange {
	assertChallengeMask(mask)
	return { min: 5, max: isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 7 : 9 }
}

/** `DM300.ventGas`: ToxicGas seed multiplier 1 normally, 2 on challenge. */
export function dm300GasMultiplier(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 2 : 1
}

/**
 * `DM300.damage` supercharge threshold:
 *   normal:    HT/3 * (2 - pylonsActivated)
 *   challenge: HT/4 * (3 - pylonsActivated)
 * Java int division happens before the multiplication.
 */
export function dm300SuperchargeThreshold(maxHp: number, pylonsActivated: number, mask: number): number {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(maxHp) || maxHp <= 0) throw new RangeError('maxHp must be a positive integer')
	if (!Number.isSafeInteger(pylonsActivated) || pylonsActivated < 0 || pylonsActivated > 3) {
		throw new RangeError('pylonsActivated must be an integer in 0..3')
	}
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
		? Math.trunc(maxHp / 4) * (3 - pylonsActivated)
		: Math.trunc(maxHp / 3) * (2 - pylonsActivated)
}

/** `DM300.totalPylonsToActivate`: 2 normally, 3 on challenge. */
export function dm300TotalPylons(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 3 : 2
}

/** `CavesBossLevel.eliminatePylon` final pylons remaining: 2 normally, 1 on challenge. */
export function dm300FinalPylonsRemaining(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 1 : 2
}

/** `DM300.supercharge` spend: 3 ticks normally, 2 on challenge. */
export function dm300SuperchargeSpend(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 2 : 3
}

/** `DM300` rock-move spend: 3 ticks normally, 2 on challenge. */
export function dm300RockMoveSpend(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 2 : 3
}

/** `DM300.FallingRockBuff.affectChar` damage ranges. */
export function dm300FallingRockDamageRange(mask: number): ArmorDrRange {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? { min: 10, max: 20 } : { min: 6, max: 12 }
}

/** `DM300.FallingRockBuff` paralysis duration: 3 normally, 5 on challenge. */
export function dm300FallingRockParalysis(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 5 : 3
}

/**
 * `CavesBossLevel.create`: exposed-wire trap chance is `Random.Int(8)==0`
 * normally and `Random.Int(4)==0` on challenge. Return the Int denominator.
 */
export function dm300TrapChanceDenominator(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 4 : 8
}

/** DM-300 damage -> LockedFloor.addTime: normal `dmg`, challenge `dmg/2`. */
export function dm300LockTimeForDamage(damage: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) throw new RangeError('damage must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? Math.fround(damage / 2) : damage
}

/** `Pylon` HP is exposed via `bossMaxHp('pylon')`; shock pattern differs. */
export function pylonShockOffsets(targetNeighbor: number, mask: number): readonly number[] {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(targetNeighbor) || targetNeighbor < 0 || targetNeighbor > 7) {
		throw new RangeError('targetNeighbor must be an integer in 0..7')
	}
	// Pylon.zap: the target-adjacent cell is always first; challenge adds the
	// +3 and +5 CIRCLE8 neighbours, normal adds the opposite (+4) neighbour.
	if (isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)) {
		return [targetNeighbor, (targetNeighbor + 3) % 8, (targetNeighbor + 5) % 8]
	}
	return [targetNeighbor, (targetNeighbor + 4) % 8]
}

/** Pylon damage -> LockedFloor.addTime: normal `dmg`, challenge `dmg/2`. */
export function pylonLockTimeForDamage(damage: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) throw new RangeError('damage must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? Math.fround(damage / 2) : damage
}

/* Dwarf King --------------------------------------------------------------- */

export type DwarfKingMinion = 'ghoul' | 'monk' | 'warlock' | 'golem'

/** `DwarfKing` ability cooldown: 10-14 normally, 8-10 on challenge. */
export function dwarfKingCooldownRange(mask: number): ArmorDrRange {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? { min: 8, max: 10 } : { min: 10, max: 14 }
}

/** `DwarfKing.summonSubject(delay)`: phase 1/3 delay 3 normally, 2 on challenge. */
export function dwarfKingSummonDelay(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 2 : 3
}

/**
 * `DwarfKing.summonSubject(int)` type selection. Challenge cycles every 3rd
 * summon to monk/warlock, and every 9th to a golem; normal cycles every 4th to
 * monk/warlock. `sideRoll` is the 0/1 `Random.Int(2)` used for monk vs warlock.
 */
export function dwarfKingSummonKind(
	summonsMade: number,
	mask: number,
	sideRoll = 0,
): DwarfKingMinion {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(summonsMade) || summonsMade < 0) throw new RangeError('summonsMade must be a non-negative integer')
	if (!Number.isSafeInteger(sideRoll) || sideRoll < 0 || sideRoll > 1) throw new RangeError('sideRoll must be 0 or 1')
	if (isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)) {
		if (summonsMade % 3 !== 2) return 'ghoul'
		if (summonsMade % 9 === 8) return 'golem'
		return sideRoll === 0 ? 'monk' : 'warlock'
	}
	if (summonsMade % 4 === 3) return sideRoll === 0 ? 'monk' : 'warlock'
	return 'ghoul'
}

/** Phase 1 -> phase 2 HP floor: 50 normally, 100 on challenge. */
export function dwarfKingPhase1HpFloor(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 100 : 50
}

/** Phase 2 barrier wave HP thresholds: [200,100] normally, [300,150] on challenge. */
export function dwarfKingPhase2ShieldThresholds(mask: number): readonly [number, number] {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? [300, 150] : [200, 100]
}

export type DwarfKingWaveKind =
	| 'wave-1'
	| 'wave-2'
	| 'wave-3'
	| 'ghoul'
	| 'ghoul-pair'
	| 'mixed'
	| 'golem-pair'
	| 'idle'

export interface DwarfKingWavePlan {
	readonly kind: DwarfKingWaveKind
	readonly summons: readonly DwarfKingMinion[]
	/** Delay passed to each `summonSubject(delay, class)` call. */
	readonly summonDelay: number
	/** `spend()` called by DwarfKing.act for this action. */
	readonly spendTicks: number
	/** Value to write to summonsMade after the summons are scheduled. */
	readonly nextSummonsMade: number
}

/**
 * `DwarfKing.act` phase 2 branch, including the 2x minion challenge waves.
 * `shield` is `shielding()`, `summonsMade` the current counter. The caller
 * schedules the Summoning buffs and detaches the king's shield appropriately.
 */
export function dwarfKingPhase2Plan(
	summonsMade: number,
	shield: number,
	mask: number,
	sideRoll = 0,
): DwarfKingWavePlan {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(summonsMade) || summonsMade < 0) throw new RangeError('summonsMade must be a non-negative integer')
	if (typeof shield !== 'number' || !Number.isFinite(shield) || shield < 0) throw new RangeError('shield must be finite and >= 0')
	if (!Number.isSafeInteger(sideRoll) || sideRoll < 0 || sideRoll > 1) throw new RangeError('sideRoll must be 0 or 1')
	const challenge = isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
	if (challenge) {
		if (summonsMade < 6) {
			return {
				kind: summonsMade === 0 ? 'wave-1' : 'ghoul-pair',
				summons: ['ghoul', 'ghoul'],
				summonDelay: 3,
				spendTicks: 3,
				nextSummonsMade: summonsMade + 2,
			}
		}
		if (shield <= 300 && summonsMade < 12) {
			return {
				kind: summonsMade === 6 ? 'wave-2' : 'mixed',
				summons: summonsMade === 6 ? ['ghoul', 'ghoul', 'monk'] : ['ghoul', 'ghoul', 'warlock'],
				summonDelay: 3,
				spendTicks: 3,
				nextSummonsMade: summonsMade + 3,
			}
		}
		if (shield <= 150 && summonsMade < 18) {
			if (summonsMade === 12) {
				return {
					kind: 'wave-3',
					summons: ['warlock', 'monk', 'ghoul', 'ghoul'],
					summonDelay: 3,
					spendTicks: 3,
					nextSummonsMade: 16,
				}
			}
			return {
				kind: 'golem-pair',
				summons: ['golem', 'golem'],
				summonDelay: 3,
				spendTicks: 1,
				nextSummonsMade: summonsMade + 2,
			}
		}
		return { kind: 'idle', summons: [], summonDelay: 0, spendTicks: 1, nextSummonsMade: summonsMade }
	}
	if (summonsMade < 4) {
		return {
			kind: summonsMade === 0 ? 'wave-1' : 'ghoul',
			summons: ['ghoul'],
			summonDelay: 3,
			spendTicks: 3,
			nextSummonsMade: summonsMade + 1,
		}
	}
	if (shield <= 200 && summonsMade < 8) {
		return {
			kind: summonsMade === 4 ? 'wave-2' : summonsMade === 7 ? 'mixed' : 'ghoul',
			summons: summonsMade === 7 ? [sideRoll === 0 ? 'monk' : 'warlock'] : ['ghoul'],
			summonDelay: 3,
			spendTicks: 1,
			nextSummonsMade: summonsMade + 1,
		}
	}
	if (shield <= 100 && summonsMade < 12) {
		return {
			kind: 'wave-3',
			summons: ['warlock', 'monk', 'ghoul', 'ghoul'],
			summonDelay: 4,
			spendTicks: 1,
			nextSummonsMade: 12,
		}
	}
	return { kind: 'idle', summons: [], summonDelay: 0, spendTicks: 1, nextSummonsMade: summonsMade }
}

/** `KingDamager.detach`: king takes `HT / 12` normally, `HT / 18` on challenge. */
export function dwarfKingKingDamagerDamage(maxHp: number, mask: number): number {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(maxHp) || maxHp <= 0) throw new RangeError('maxHp must be a positive integer')
	return Math.trunc(maxHp / (isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 18 : 12))
}

/** Dwarf King damage -> LockedFloor.addTime: normal `dmg/3`, challenge `dmg/5`. */
export function dwarfKingLockTimeForDamage(damage: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) throw new RangeError('damage must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? Math.fround(damage / 5) : Math.fround(damage / 3)
}

/** Phase 3 summon delay: 3 normally, 2 on challenge (DwarfKing.act). */
export function dwarfKingPhase3SummonDelay(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 2 : 3
}

/* Yog-Dzewa ---------------------------------------------------------------- */

/** `YogDzewa` death-gaze damage: 20-30 normally, 30-50 on challenge. */
export function yogDeathGazeRange(mask: number): ArmorDrRange {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? { min: 30, max: 50 } : { min: 20, max: 30 }
}

/** Challenge adds one extra fist (paired counterpart) at each phase increment. */
export function yogExtraFistPerPhase(mask: number): boolean {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
}

/** `YogDzewa` regular summon cycle length: 4 normally, 6 on challenge. */
export function yogRegularSummonCount(mask: number): number {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? 6 : 4
}

export type YogSummon = 'yog-ripper' | 'larva' | 'yog-eye' | 'yog-scorpio'

/**
 * `YogDzewa` regularSummons list before `Random.shuffle`:
 *   normal: 4 entries; i >= spawnersAlive -> Larva, else YogRipper.
 *   challenge: 6 entries; i >= 4 -> YogRipper, i >= spawnersAlive -> Larva,
 *              otherwise alternating YogEye / YogScorpio.
 * `Statistics.spawnersAlive` is 0..4.
 */
export function yogRegularSummonSequence(spawnersAlive: number, mask: number): readonly YogSummon[] {
	assertChallengeMask(mask)
	if (!Number.isSafeInteger(spawnersAlive) || spawnersAlive < 0 || spawnersAlive > 4) {
		throw new RangeError('spawnersAlive must be an integer in 0..4')
	}
	const sequence: YogSummon[] = []
	if (isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)) {
		for (let i = 0; i < 6; i += 1) {
			if (i >= 4) sequence.push('yog-ripper')
			else if (i >= spawnersAlive) sequence.push('larva')
			else sequence.push(i % 2 === 0 ? 'yog-eye' : 'yog-scorpio')
		}
	} else {
		for (let i = 0; i < 4; i += 1) {
			sequence.push(i >= spawnersAlive ? 'larva' : 'yog-ripper')
		}
	}
	return Object.freeze(sequence)
}

/** Challenge Yog awards the boss-challenge badge only with all four spawners alive. */
export function yogBadgeRequiresAllSpawners(mask: number): boolean {
	assertChallengeMask(mask)
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES)
}

/** Yog damage -> LockedFloor.addTime: normal `dmg/2`, challenge `dmg/3`. */
export function yogLockTimeForDamage(damage: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) throw new RangeError('damage must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? Math.fround(damage / 3) : Math.fround(damage / 2)
}

/** Yog fist damage -> LockedFloor.addTime: normal `dmg/2`, challenge `dmg/4`. */
export function yogFistLockTimeForDamage(damage: number, mask: number): number {
	assertChallengeMask(mask)
	if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) throw new RangeError('damage must be finite and >= 0')
	return isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES) ? Math.fround(damage / 4) : Math.fround(damage / 2)
}

/* -------------------------------------------------------------------------- */
/* Explosions and shop                                                       */
/* -------------------------------------------------------------------------- */

export interface ExplosionChallengeRules {
	/** No challenge modifies bomb explosion radius or direct damage. */
	readonly directBombDamageMultiplier: 1
	readonly bombRadiusMultiplier: 1
	/** Armor DR uses the NO_ARMOR profile against physical/explosion damage. */
	readonly armorDrProfile: 'normal' | 'no-armor'
	readonly regrowthBombHeroEffect: 'heal' | 'pharmacophobia'
	readonly regrowthBombAllyEffect: 'heal'
	readonly regrowthBombPlantsTakeRoot: boolean
}

/**
 * Explosion truth table. The only upstream interactions are armor DR
 * (Armor.DRMin/DRMax) and RegrowthBomb's PotionOfHealing.heal/plant calls.
 * There is no challenge-wide explosion multiplier.
 */
export function explosionRules(mask: number): ExplosionChallengeRules {
	assertChallengeMask(mask)
	const noHealing = isChallenged(mask, CHALLENGE_BITS.NO_HEALING)
	return {
		directBombDamageMultiplier: 1,
		bombRadiusMultiplier: 1,
		armorDrProfile: isChallenged(mask, CHALLENGE_BITS.NO_ARMOR) ? 'no-armor' : 'normal',
		regrowthBombHeroEffect: noHealing ? 'pharmacophobia' : 'heal',
		regrowthBombAllyEffect: 'heal',
		regrowthBombPlantsTakeRoot: plantTakesRoot(mask),
	}
}

export interface ShopChallengeRules {
	/** ShopRoom.generateItems has no `Dungeon.challenges` read. */
	readonly affectsStock: false
	readonly affectsPrices: false
	readonly removesHealingPotions: false
	readonly removesArmor: false
	readonly removesFood: false
	/** Shop drops pass through Level.drop, but no fixed shop entry is blocked. */
	readonly affectedStockClasses: readonly string[]
	readonly blockedStockClasses: readonly string[]
}

/**
 * Pinned ShopRoom truth table. The shop still stocks PotionOfHealing under
 * NO_HEALING, armor under NO_ARMOR and SmallRation under NO_FOOD; only the
 * effects on use/eat change. No price multiplier exists.
 */
export function shopRules(mask: number): ShopChallengeRules {
	assertChallengeMask(mask)
	return {
		affectsStock: false,
		affectsPrices: false,
		removesHealingPotions: false,
		removesArmor: false,
		removesFood: false,
		affectedStockClasses: [],
		blockedStockClasses: [],
	}
}

/* -------------------------------------------------------------------------- */
/* Combined summary (never used as a generic difficulty scalar)               */
/* -------------------------------------------------------------------------- */

export interface ChallengeRuleMatrix {
	readonly activeMask: number
	readonly activeCount: number
	readonly unknownBits: number
	readonly scoreMultiplier: number
	readonly foodSatietyDivisor: 1 | 3
	readonly hornSatietyPerCharge: number
	readonly wellFedTurns: number
	readonly armorDrProfile: 'normal' | 'no-armor'
	readonly healingHero: 'normal' | 'pharmacophobia'
	readonly dewdrops: 'allowed' | 'blocked'
	readonly plants: 'take-root' | 'blocked'
	readonly upgradeScrolls: 'all' | 'every-second-withheld'
	readonly levelViewDistance: number
	readonly swarmAlerts: boolean
	readonly championSpawns: boolean
	readonly strongerBosses: boolean
	readonly shop: 'unchanged'
	readonly explosionDamage: 'unchanged'
}

/**
 * One explicit matrix for debug/UI/tests. Every field is derived from its own
 * upstream rule; nothing is collapsed into a single difficulty multiplier.
 */
export function challengeRuleMatrix(mask: number): ChallengeRuleMatrix {
	assertChallengeMask(mask)
	const noFood = isChallenged(mask, CHALLENGE_BITS.NO_FOOD)
	const noHerbalism = isChallenged(mask, CHALLENGE_BITS.NO_HERBALISM)
	const noHealing = isChallenged(mask, CHALLENGE_BITS.NO_HEALING)
	return {
		activeMask: activeChallengeMask(mask),
		activeCount: activeChallenges(mask),
		unknownBits: unknownChallengeBits(mask),
		scoreMultiplier: challengeScoreMultiplier(mask),
		foodSatietyDivisor: noFood ? 3 : 1,
		hornSatietyPerCharge: hornSatietyPerCharge(mask),
		wellFedTurns: wellFedDurationTurns(mask),
		armorDrProfile: isChallenged(mask, CHALLENGE_BITS.NO_ARMOR) ? 'no-armor' : 'normal',
		healingHero: noHealing ? 'pharmacophobia' : 'normal',
		dewdrops: noHerbalism ? 'blocked' : 'allowed',
		plants: noHerbalism ? 'blocked' : 'take-root',
		upgradeScrolls: isChallenged(mask, CHALLENGE_BITS.NO_SCROLLS) ? 'every-second-withheld' : 'all',
		levelViewDistance: levelViewDistance(mask),
		swarmAlerts: isChallenged(mask, CHALLENGE_BITS.SWARM_INTELLIGENCE),
		championSpawns: isChallenged(mask, CHALLENGE_BITS.CHAMPION_ENEMIES),
		strongerBosses: isChallenged(mask, CHALLENGE_BITS.STRONGER_BOSSES),
		shop: 'unchanged',
		explosionDamage: 'unchanged',
	}
}

/* -------------------------------------------------------------------------- */
/* Source / integration notes                                                */
/* -------------------------------------------------------------------------- */

/** Files that define or consume challenge behavior in the pinned checkout. */
export const CHALLENGE_SOURCE_FILES: readonly string[] = Object.freeze([
	'Challenges.java',
	'Dungeon.java',
	'SPDSettings.java',
	'GamesInProgress.java',
	'Bones.java',
	'levels/Level.java',
	'levels/RegularLevel.java',
	'levels/MiningLevel.java',
	'levels/VaultLevel.java',
	'levels/rooms/quest/vault/VaultEntranceRoom.java',
	'levels/PrisonBossLevel.java',
	'levels/CavesBossLevel.java',
	'levels/traps/TenguDartTrap.java',
	'actors/mobs/Mob.java',
	'actors/buffs/ChampionEnemy.java',
	'actors/buffs/LockedFloor.java',
	'actors/buffs/Hunger.java',
	'actors/buffs/WellFed.java',
	'actors/buffs/SwarmIntelTracker.java',
	'actors/mobs/Goo.java',
	'actors/mobs/Tengu.java',
	'actors/mobs/DM300.java',
	'actors/mobs/Pylon.java',
	'actors/mobs/DwarfKing.java',
	'actors/mobs/YogDzewa.java',
	'actors/mobs/YogFist.java',
	'actors/mobs/Mimic.java',
	'actors/Char.java',
	'actors/hero/HeroClass.java',
	'actors/hero/abilities/mage/ElementalBlast.java',
	'actors/hero/spells/Radiance.java',
	'items/food/Food.java',
	'items/artifacts/HornOfPlenty.java',
	'items/armor/Armor.java',
	'items/armor/glyphs/AntiMagic.java',
	'items/wands/WandOfLivingEarth.java',
	'items/wands/WandOfPrismaticLight.java',
	'items/wands/CursedWand.java',
	'items/wands/WandOfRegrowth.java',
	'items/potions/PotionOfHealing.java',
	'items/potions/brews/UnstableBrew.java',
	'items/potions/elixirs/ElixirOfAquaticRejuvenation.java',
	'items/potions/elixirs/ElixirOfHoneyedHealing.java',
	'items/potions/exotic/PotionOfShielding.java',
	'items/bombs/RegrowthBomb.java',
	'items/scrolls/ScrollOfTransmutation.java',
	'items/spells/Recycle.java',
	'items/rings/RingOfWealth.java',
	'items/artifacts/MasterThievesArmband.java',
	'levels/rooms/special/PitRoom.java',
	'levels/rooms/special/CryptRoom.java',
	'levels/rooms/special/CrystalVaultRoom.java',
	'levels/rooms/special/SacrificeRoom.java',
	'levels/rooms/special/ShopRoom.java',
	'plants/Plant.java',
	'scenes/GameScene.java',
	'levels/features/HighGrass.java',
	'Statistics.java',
	'Rankings.java',
	'Badges.java',
	'assets/messages/misc/misc.properties',
	'assets/messages/windows/windows.properties',
])

/**
 * Places this module intentionally stops at a pure boundary. The caller still
 * owns actor mutation, RNG and persistence; these are not approximations.
 */
export const CHALLENGE_INTEGRATION_NOTES: readonly string[] = Object.freeze([
	'No challenge mask is added to WorldState by this module; callers pass the explicit Dungeon.challenges mask.',
	'Champion aura colors/rays are data only; sprite tinting/aura rendering stays in the renderer.',
	'Boss helpers return pinned constants/formulas; boss AI state machines and RNG draw order remain in the engine.',
	'lightSourceDuration returns the duration only; the caller checks lightBuffApplies(level.viewDistance).',
	'rollForChampion consumes a caller-supplied typeRoll; the caller must draw Random.Int(6) unconditionally.',
	'SPDSettings clamp and Dungeon restore semantics are separate functions (clampChallengeMask vs verbatim mask).',
])
