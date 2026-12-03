/**
 * Pure `WorldState` -> upstream `Rankings`/`Statistics` score-fact projection.
 *
 * Pinned sources:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Rankings.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Statistics.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Dungeon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/hero/Hero.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/rings/Ring.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/stones/Runestone.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/quest/MetalShard.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/quest/GooBlob.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Ankh.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Stylus.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/stones/StoneOfEnchantment.java
 *
 * The projection never invents score categories. `Statistics.bossScores`,
 * `questScores` and `floorsExplored` are persisted in `WorldState`, so a real
 * run's boss, quest and exploration score are exact; an explicit option still
 * wins for native-save imports. `Dungeon.challenges` IS stored:
 * the `engine:challenges` systems codec written by `createGame` is read here, so
 * a real run's challenge multiplier and record mask are exact. A save that
 * predates the codec reports a `challenges` gap instead of assuming
 * "no challenges".
 *
 * This module has no DOM, storage, Vue or timer dependencies.
 */
import type { ContentId, ItemState, WorldState } from './contracts'
import { armorTier, ITEM_DEFINITIONS_BY_ID, type ItemDefinition } from './content'
import { challengeMaskFromSystems } from './challenges'
import { ITEM_IDS } from './content-ids'
import { isClassArmor } from './class-armor'
import { itemValue } from './item-value'
import {
	calculateScore,
	type HeldItemValue,
	type RankingRunFacts,
	type ScoreBreakdown,
	type ScoreInput,
} from './rankings'

/**
 * `build.gradle appVersionCode` at the pinned commit. New Web runs start on the
 * pinned upstream version, so `calculateScore()` takes the modern branch.
 */
export const PINNED_UPSTREAM_VERSION_CODE = 922

export type RankingFactGapCode =
	| 'statistics-missing'
	| 'exploration'
	| 'boss-scores'
	| 'quest-scores'
	| 'challenges'
	| 'item-values'
	| 'custom-seed'
	| 'daily'
	/** Record-only gaps appended by the storage adapter. */
	| 'death-cause'
	| 'game-data'

export interface RankingFactGap {
	readonly code: RankingFactGapCode
	/** True when the gap makes the numeric score partial rather than exact. */
	readonly affectsScore: boolean
	/** Technical explanation of the missing source or the explicit policy used. */
	readonly detail: string
}

export interface RankingFactOptions {
	/**
	 * Upstream `Dungeon.customSeedText`. Omit when the caller cannot tell
	 * whether this run used a custom seed; the policy is then "normal run",
	 * and a `custom-seed` gap is reported.
	 */
	readonly customSeedText?: string
	/**
	 * Upstream `Dungeon.daily`. Omit to read `WorldState.daily`; only a save
	 * without that flag reports the `daily` gap.
	 */
	readonly daily?: boolean
	/** Upstream `Dungeon.initialVersion` for imported runs. */
	readonly initialVersion?: number
	/**
	 * Upstream `Dungeon.challenges`. Omit to read the persisted
	 * `engine:challenges` systems codec; a save with no codec reports a
	 * `challenges` gap instead of silently assuming mask 0.
	 */
	readonly challengesMask?: number
	/** An already persisted `Statistics.heldItemValue`; skips the belongings scan. */
	readonly heldItemValue?: number
	/** An authoritative `Statistics.floorsExplored.valueList()`. */
	readonly floorsExplored?: readonly number[]
	/** An authoritative `Statistics.bossScores`. */
	readonly bossScores?: readonly number[]
	/** An authoritative `Statistics.questScores`. */
	readonly questScores?: readonly number[]
}

export interface RankingFacts {
	/** Fully explicit `Rankings.calculateScore()` input. */
	readonly score: ScoreInput
	readonly breakdown: ScoreBreakdown
	readonly customSeed: string
	readonly daily: boolean
	readonly gaps: readonly RankingFactGap[]
	/** No score-affecting gap remains. */
	readonly scoreComplete: boolean
	/** No gap at all remains (score plus record/table classification). */
	readonly recordComplete: boolean
}

/** Project one run into the upstream score inputs plus explicit completeness metadata. */
export function projectRankingFacts(state: WorldState, options: RankingFactOptions = {}): RankingFacts {
	const stats = state.statistics
	const gaps: RankingFactGap[] = []
	const deepestFloor = stats?.deepestFloor ?? deepestGeneratedDepth(state)
	const highestAscent = stats?.highestAscent ?? 0
	const gameWon = stats?.gameWon ?? (state.phase.kind === 'ended' && state.phase.reason === 'victory')
	const ascended = stats?.ascended ?? false
	const goldCollected = stats?.goldCollected ?? 0

	if (!stats) {
		gaps.push(gap('statistics-missing', true,
			'WorldState.statistics is absent; gold is read as 0 and floor facts from the generated levels.'))
	}

	const armor = heroArmorTier(state)
	if (armor.missing) {
		gaps.push(gap('item-values', true,
			`The equipped armor ${armor.missingItemId ?? ''} has no content definition; armorTier is read as 0.`))
	}

	const heldScan = options.heldItemValue === undefined ? scanHeldItems(state) : null
	if (heldScan && heldScan.missing.length > 0) {
		gaps.push(gap('item-values', true,
			`No ported Item.value() is known for: ${heldScan.missing.join(', ')}. Held item value excludes them.`))
	}

	// `Statistics.floorsExplored` is written by the engine (depth -> percent);
	// `SparseArray.valueList()` is ascending depth order. An explicit option
	// wins for native-save imports.
	const floorsExplored = options.floorsExplored ?? floorsExploredFromStats(stats?.floorsExplored)
	if (floorsExplored === undefined) {
		gaps.push(gap('exploration', true,
			'Statistics.floorsExplored is absent from this save (written before exploration scoring); exploration contributes 0.'))
	}

	// `Statistics.bossScores` is written by the ported boss content (kill awards
	// plus the upstream hazard penalties); an explicit option wins for imports.
	const bossScores = options.bossScores ?? stats?.bossScores
	if (bossScores === undefined) {
		gaps.push(gap('boss-scores', true,
			'Statistics.bossScores is absent from this save (written before boss scoring); boss score contributes 0. No value is derived from kills.'))
	}

	const questScores = options.questScores ?? stats?.questScores
	if (questScores === undefined) {
		gaps.push(gap('quest-scores', true,
			'Statistics.questScores is absent from this save (written before quest scoring); quest score contributes 0 except the exact CorpseDust override, when carried.'))
	}

	// `Dungeon.challenges` is saved with the run; an explicit option (e.g. a
	// native-save importer) wins over the persisted codec.
	const challengesMask = options.challengesMask ?? challengeMaskFromSystems(state.systems) ?? undefined
	if (challengesMask === undefined) {
		gaps.push(gap('challenges', true,
			'This save predates the engine:challenges systems codec, so Dungeon.challenges is unknown; mask 0 is assumed and the challenge multiplier is 1x.'))
	}

	const customSeedText = options.customSeedText
	if (customSeedText === undefined) {
		gaps.push(gap('custom-seed', false,
			'Dungeon.customSeedText was not supplied; the run is classified as a normal (non-custom) run for table sorting and counters.'))
	}

	const daily = options.daily ?? state.daily
	if (daily === undefined) {
		gaps.push(gap('daily', false,
			'Dungeon.daily is absent from both the caller and WorldState; the run is classified as non-daily. Daily tables/replays are not available.'))
	}

	const runFacts: RankingRunFacts = {
		heroClass: state.hero.heroClass,
		armorTier: armor.tier,
		heroLevel: state.hero.level,
		deepestFloor,
		highestAscent,
		gameWon,
		ascended,
		challengesMask: challengesMask ?? 0,
		initialVersion: options.initialVersion ?? PINNED_UPSTREAM_VERSION_CODE,
	}

	const scoreInput: ScoreInput = {
		...runFacts,
		goldCollected,
		heldItemValue: options.heldItemValue ?? 0,
		...(heldScan && heldScan.items.length > 0 ? { heldItems: heldScan.items } : {}),
		floorsExplored: floorsExplored ?? [],
		bossScores: bossScores ?? [],
		questScores: questScores ?? [],
	}
	const breakdown = calculateScore(scoreInput)
	const scoreComplete = gaps.every(entry => !entry.affectsScore)

	return {
		score: scoreInput,
		breakdown,
		customSeed: customSeedText ?? '',
		daily: daily ?? false,
		gaps,
		scoreComplete,
		recordComplete: gaps.length === 0,
	}
}

interface ArmorTierProjection {
	readonly tier: number
	readonly missing: boolean
	readonly missingItemId?: ContentId
}

/** `Hero.tier()`: 0 without armor, 6 for class armor, otherwise `Armor.tier`. */
function heroArmorTier(state: WorldState): ArmorTierProjection {
	const armorId = state.hero.equipment.armor
	if (!armorId) return { tier: 0, missing: false }
	const item = state.items.find(entry => entry.id === armorId)
	if (!item) return { tier: 0, missing: true }
	if (isClassArmor(item.typeId)) return { tier: 6, missing: false }
	const definition = ITEM_DEFINITIONS_BY_ID.get(item.typeId)
	if (!definition?.armor) return { tier: 0, missing: true, missingItemId: item.typeId }
	return { tier: armorTier(item), missing: false }
}

interface HeldItemScan {
	readonly items: readonly HeldItemValue[]
	/** Item types whose `Item.value()` is not available to this port. */
	readonly missing: readonly ContentId[]
}

/**
 * `for (Item i : Dungeon.hero.belongings)`: equipped items plus the backpack
 * (which recursively yields bag contents). Heaped and shop-owned items are not
 * belongings.
 */
function scanHeldItems(state: WorldState): HeldItemScan {
	const items: HeldItemValue[] = []
	const missing: ContentId[] = []
	for (const item of state.items) {
		if (!isHeroBelonging(item, state.hero.id)) continue
		const definition = ITEM_DEFINITIONS_BY_ID.get(item.typeId)
		if (!definition) {
			missing.push(item.typeId)
			continue
		}
		const value = heldItemValue(item, definition)
		if (value === null) {
			missing.push(item.typeId)
			continue
		}
		items.push({ value, ...(item.typeId === CORPSE_DUST_ID ? { corpseDust: true } : {}) })
	}
	return { items, missing }
}

function isHeroBelonging(item: ItemState, heroId: number): boolean {
	return (item.location.kind === 'inventory' || item.location.kind === 'equipped')
		&& item.location.ownerId === heroId
}

const CORPSE_DUST_ID: ContentId = 'item:corpse-dust'

/**
 * `Item.value()` for the ported content. `src/game/item-value.ts` covers the
 * shop-facing subset; rings, runestones and quest items below are the exact
 * upstream overrides that module does not yet include.
 */
function heldItemValue(item: ItemState, definition: ItemDefinition): number | null {
	switch (definition.category) {
		case 'ring':
			return ringValue(item)
		case 'runestone':
			return 15 * item.quantity
		case 'quest':
			return questItemValue(item)
		default:
			return itemValue(item, definition)
	}
}

/** `SparseArray.valueList()` over `Statistics.floorsExplored`: ascending depth order. */
function floorsExploredFromStats(floors: Readonly<Record<string, number>> | undefined): readonly number[] | undefined {
	if (floors === undefined) return undefined
	return Object.keys(floors)
		.map(depth => Number(depth))
		.filter(depth => Number.isInteger(depth))
		.sort((left, right) => left - right)
		.map(depth => floors[String(depth)]!)
}

/** `Ring.value()`: 75, halved for a known curse, then scaled by a known level. */
function ringValue(item: ItemState): number {
	let price = 75
	if (item.cursed && item.cursedKnown) price = Math.trunc(price / 2)
	if (item.levelKnown) {
		if (item.level > 0) price *= item.level + 1
		else if (item.level < 0) price = Math.trunc(price / (1 - item.level))
	}
	return Math.max(1, price)
}

/**
 * Exact `value()` overrides for the ported `category: 'quest'` items. The
 * remaining quest entries inherit `Item.value() == 0`; an unknown quest type
 * returns null so the caller reports an incomplete held-item value instead of
 * inventing a price.
 */
function questItemValue(item: ItemState): number | null {
	switch (item.typeId) {
		case ITEM_IDS.metalShard:
		case ITEM_IDS.ankh:
			return 50 * item.quantity
		case ITEM_IDS.gooBlob:
		case ITEM_IDS.stylus:
		case ITEM_IDS.stoneOfEnchantment:
			return 30 * item.quantity
		case ITEM_IDS.dewdrop:
		case ITEM_IDS.energyCrystal:
		case ITEM_IDS.brokenSeal:
		case ITEM_IDS.waterskin:
		case ITEM_IDS.tengusMask:
		case ITEM_IDS.kingsCrown:
		case ITEM_IDS.amulet:
		// `LostBackpack` has no value() override: Item.value() == 0.
		case ITEM_IDS.lostBackpack:
		case CORPSE_DUST_ID:
			return 0
		default:
			return null
	}
}

function deepestGeneratedDepth(state: WorldState): number {
	let deepest = 0
	for (const level of state.levels) {
		if (level.branch === 0 && level.depth > deepest) deepest = level.depth
	}
	return deepest
}

function gap(code: RankingFactGapCode, affectsScore: boolean, detail: string): RankingFactGap {
	return { code, affectsScore, detail }
}
