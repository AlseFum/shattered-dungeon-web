/**
 * Pinned-upstream Rankings / Statistics scoring and ranking-table rules.
 *
 * Pinned source:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Rankings.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Statistics.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Challenges.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/utils/DungeonSeed.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Dungeon.java
 *     (Dungeon.updateLevelExplored / fail / win)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/SewerLevel.java
 *     (surface transition sets Statistics.ascended)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/HallsBossLevel.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/AscensionChallenge.java
 *     (highestAscent updates)
 *
 * This is a pure rules module: no DOM, storage, Vue, timers or renderer code.
 * The browser/localStorage adapter is separate; this module only takes explicit
 * run facts and returns the upstream score/record/table result.
 *
 * Rankings.localTotal/localWon are cloud-only counters and are not written by
 * Rankings.save(); they are intentionally not part of this persisted model.
 * Rankings.latestDailyReplay is transient: it lives in RankingsState for the
 * duration of the process but is excluded from RankingsSaveData.
 */

/** `Rankings.TABLE_SIZE`. */
export const RANKINGS_TABLE_SIZE = 11

/** `ShatteredPixelDungeon.v1_2_3`; `calculateScore()` uses the modern formula only when `initialVersion > 628`. */
export const LEGACY_SCORE_MAX_VERSION = 628

/** `DungeonSeed.TOTAL_SEEDS = 5429503678976L`. */
export const DUNGEON_TOTAL_SEEDS = 5_429_503_678_976

/** `Challenges` bit constants, in upstream order (Challenges.MASKS). */
export const CHALLENGE_MASKS = [128, 256, 1, 2, 4, 8, 16, 32, 64] as const

export interface HeldItemValue {
	/** `Item.value()` for one item in `Dungeon.hero.belongings`. */
	readonly value: number
	/** True for `CorpseDust`, which overrides `questScores[1]` on deep runs. */
	readonly corpseDust?: boolean
}

/** Run facts shared by the score formula and the ranking record. */
export interface RankingRunFacts {
	readonly heroClass: string
	/** `Dungeon.hero.tier()`: 0 with no armor, 6 for class armor, otherwise armor tier. */
	readonly armorTier: number
	/** `Dungeon.hero.lvl`. */
	readonly heroLevel: number
	/** `Statistics.deepestFloor`. */
	readonly deepestFloor: number
	/** `Statistics.highestAscent`; 0 means the run never started the ascent. */
	readonly highestAscent: number
	/** `Statistics.gameWon`; set by `Dungeon.win()`. */
	readonly gameWon: boolean
	/** `Statistics.ascended`; set by the surface transition after the amulet. */
	readonly ascended: boolean
	/** `Dungeon.challenges` bit mask. */
	readonly challengesMask: number
	/** `Dungeon.initialVersion`, not the current build version. */
	readonly initialVersion: number
}

export interface ScoreInput extends RankingRunFacts {
	/** `Statistics.goldCollected`. */
	readonly goldCollected: number
	/**
	 * `Statistics.heldItemValue`. Upstream only scans the hero's belongings when
	 * this is 0. Pass a nonzero value when it was already persisted; otherwise
	 * supply `heldItems` so the pure call can reproduce the scan.
	 */
	readonly heldItemValue: number
	/**
	 * Belongings values used only when `heldItemValue === 0`. Omitting this while
	 * passing 0 means the caller could not resolve item values; the scan then
	 * contributes 0. This is an explicit input dependency, not a global lookup.
	 */
	readonly heldItems?: readonly HeldItemValue[]
	/** `Statistics.floorsExplored` values (`levelExplorePercent`, 0..1), one per recorded floor. */
	readonly floorsExplored: readonly number[]
	/** `Statistics.bossScores`; upstream has five slots and only positive slots count. */
	readonly bossScores: readonly number[]
	/** `Statistics.questScores`; upstream has five slots and only positive slots count. */
	readonly questScores: readonly number[]
}

export interface ScoreBreakdown {
	readonly rules: 'modern' | 'legacy'
	readonly progressScore: number
	readonly heldItemValue: number
	readonly treasureScore: number
	readonly exploreScore: number
	readonly totalBossScore: number
	readonly totalQuestScore: number
	/** Effective five-slot arrays after the CorpseDust override. */
	readonly bossScores: readonly number[]
	readonly questScores: readonly number[]
	readonly activeChallenges: number
	readonly winMultiplier: number
	readonly challengeMultiplier: number
	readonly totalScore: number
}

export interface RankingRecord {
	/** Upstream stores a Class; this port stores its name (null for no cause). */
	readonly cause: string | null
	readonly win: boolean
	readonly heroClass: string
	readonly armorTier: number
	readonly herolevel: number
	readonly depth: number
	readonly ascending: boolean
	/** Opaque game bundle in upstream; this module does not interpret it. */
	readonly gameData: unknown
	readonly gameID: string
	/**
	 * Submission-time `calculateScore()` result. Upstream `WndRanking` can later
	 * recompute the visible score by restoring `gameData`; that game-bundle
	 * reload path is outside this pure module.
	 */
	readonly score: number
	readonly customSeed: string
	readonly daily: boolean
	readonly date: string
	readonly version: string
}

export interface DailyScoreEntry {
	/** `Dungeon.seed` normalized by `Rankings.submit` for daily runs. */
	readonly seed: number
	readonly score: number
}

/**
 * In-memory `Rankings.INSTANCE` state. All fields except `latestDailyReplay`
 * are persisted columns of `rankings.dat`; the replay is process-local and is
 * deliberately omitted from `RankingsSaveData`.
 */
export interface RankingsState {
	readonly records: readonly RankingRecord[]
	readonly lastRecord: number
	readonly totalNumber: number
	readonly wonNumber: number
	readonly latestDaily: RankingRecord | null
	/** Insertion-ordered `LinkedHashMap<Long, Integer>` equivalent. */
	readonly dailyScoreHistory: readonly DailyScoreEntry[]
	/** `Rankings.latestDailyReplay`; not written by `Rankings.save()`. */
	readonly latestDailyReplay: RankingRecord | null
}

/**
 * Logical columns written by `Rankings.save()`. The camelCase fields map to
 * Bundle keys as noted; callers may persist them under those exact keys.
 */
export interface RankingsSaveData {
	/** RECORDS = "records" */
	readonly records: readonly RankingRecord[]
	/** LATEST = "latest" */
	readonly latest: number
	/** TOTAL = "total" */
	readonly total: number
	/** WON = "won" */
	readonly won: number
	/** LATEST_DAILY = "latest_daily" */
	readonly latestDaily: RankingRecord | null
	/** DAILY_HISTORY_DATES = "daily_history_dates" */
	readonly dailyHistoryDates: readonly number[]
	/** DAILY_HISTORY_SCORES = "daily_history_scores" */
	readonly dailyHistoryScores: readonly number[]
}

export interface RankingSubmissionInput {
	readonly score: ScoreInput
	readonly win: boolean
	readonly cause: string | null
	readonly customSeed: string
	readonly daily: boolean
	readonly dailyReplay: boolean
	readonly seed: number
	/** `yyyy-MM-dd`, as produced by upstream's SimpleDateFormat from Game.realTime. */
	readonly date: string
	/** `ShatteredPixelDungeon.version`; only the first `\d+\.\d+\.\d+` is kept. */
	readonly gameVersion: string
	/** Generated by the caller (upstream: `UUID.randomUUID().toString()`). */
	readonly gameID: string
	readonly gameData?: unknown
}

export type RankingDisposition = 'records' | 'daily' | 'daily-replay'

export interface RankingSubmissionResult {
	readonly state: RankingsState
	readonly record: RankingRecord
	readonly disposition: RankingDisposition
	/** Upstream `Rankings.latestDailyReplay`; transient and never persisted. */
	readonly latestDailyReplay: RankingRecord | null
}

export type RankingOutcome = 'ascended' | 'won' | 'death' | 'unknown'

/**
 * `Challenges.activeChallenges(int)`: count only the nine known mask bits.
 * Unknown bits are ignored, matching the upstream MASKS loop.
 */
export function activeChallenges(mask: number): number {
	let count = 0
	for (const challenge of CHALLENGE_MASKS) {
		if ((mask & challenge) !== 0) count += 1
	}
	return count
}

/**
 * `Statistics.chalMultiplier = Math.round(Math.pow(1.25, n) * 20f) / 20f` with
 * the upstream float rounding at each step.
 */
export function challengeScoreMultiplier(active: number): number {
	const raw = Math.fround(Math.pow(1.25, active))
	const rounded = javaRoundFloat(Math.fround(raw * 20))
	return Math.fround(rounded / 20)
}

/**
 * `Rankings.calculateScore()`. Modern runs (`initialVersion > 628`) use the
 * progress/treasure/explore/boss/quest formula; older runs use the legacy
 * progress/treasure formula. All caps, multipliers and int truncation match
 * the pinned Java source.
 */
export function calculateScore(input: ScoreInput): ScoreBreakdown {
	const modern = input.initialVersion > LEGACY_SCORE_MAX_VERSION
	const bossScores = fiveSlots(input.bossScores)
	const questScores = fiveSlots(input.questScores)
	let heldItemValue = input.heldItemValue

	let progressScore: number
	let treasureScore: number
	let exploreScore = 0
	let totalBossScore = 0
	let totalQuestScore = 0
	let winMultiplier: number

	if (modern) {
		progressScore = Math.min(input.heroLevel * input.deepestFloor * 65, 50_000)

		if (heldItemValue === 0) {
			for (const item of input.heldItems ?? []) {
				heldItemValue += item.value
				if (item.corpseDust === true && input.deepestFloor >= 10) {
					// Upstream also does this while holding CorpseDust on/after floor 10,
					// ignoring prior quest penalties.
					questScores[1] = 2_000
				}
			}
		}

		treasureScore = Math.min(input.goldCollected + heldItemValue, 20_000)

		const scorePerFloor = input.floorsExplored.length * 50
		for (const percentExplored of input.floorsExplored) {
			// Java: Math.round(percentExplored * scorePerFloor) with float operands.
			const product = Math.fround(Math.fround(percentExplored) * scorePerFloor)
			exploreScore += javaRoundFloat(product)
		}

		for (const score of bossScores) {
			if (score > 0) totalBossScore += score
		}
		for (const score of questScores) {
			if (score > 0) totalQuestScore += score
		}

		winMultiplier = 1
		if (input.gameWon) winMultiplier += 1
		if (input.ascended) winMultiplier += 0.5
	} else {
		// Pre-v1.3.0 runs: no caps on progress, treasure only counts gold, and the
		// explore/boss/quest categories do not exist.
		progressScore = input.heroLevel * input.deepestFloor * 100
		treasureScore = Math.min(input.goldCollected, 30_000)
		winMultiplier = input.gameWon ? 2 : 1
	}

	const active = activeChallenges(input.challengesMask)
	const challengeMultiplier = challengeScoreMultiplier(active)
	const subtotal = progressScore + treasureScore + exploreScore + totalBossScore + totalQuestScore
	// Java: totalScore *= winMultiplier * chalMultiplier, with float math and an
	// int compound-assignment cast at the end.
	const multiplier = Math.fround(Math.fround(winMultiplier) * challengeMultiplier)
	const totalScore = javaInt(Math.fround(Math.fround(subtotal) * multiplier))

	return {
		rules: modern ? 'modern' : 'legacy',
		progressScore,
		heldItemValue,
		treasureScore,
		exploreScore,
		totalBossScore,
		totalQuestScore,
		bossScores,
		questScores,
		activeChallenges: active,
		winMultiplier: Math.fround(winMultiplier),
		challengeMultiplier,
		totalScore,
	}
}

/**
 * `Rankings.Record` construction, including the ascent depth rule:
 * `depth = highestAscent == 0 ? deepestFloor : highestAscent`, with
 * `ascending` true only when an ascent was recorded.
 */
export function rankingDepth(deepestFloor: number, highestAscent: number): { readonly depth: number; readonly ascending: boolean } {
	if (highestAscent === 0) return { depth: deepestFloor, ascending: false }
	return { depth: highestAscent, ascending: true }
}

/** `Rankings.submit` version string: `v` + first `\d+\.\d+\.\d+`, else empty. */
export function rankingVersion(gameVersion: string): string {
	const match = /\d+\.\d+\.\d+/.exec(gameVersion)
	return match === null ? '' : `v${match[0]}`
}

/**
 * The result branch of `Rankings.Record.desc()` without message lookup:
 * ascended win, ordinary win, death with a cause, or the upstream "something"
 * fallback when no cause class was stored.
 */
export function rankingOutcome(record: Pick<RankingRecord, 'win' | 'ascending' | 'cause'>): RankingOutcome {
	if (record.win) return record.ascending ? 'ascended' : 'won'
	return record.cause === null ? 'unknown' : 'death'
}

/** Build the record exactly as `Rankings.submit` fills it before table insertion. */
export function createRankingRecord(input: RankingSubmissionInput): RankingRecord {
	const depth = rankingDepth(input.score.deepestFloor, input.score.highestAscent)
	return {
		cause: input.cause,
		win: input.win,
		heroClass: input.score.heroClass,
		armorTier: input.score.armorTier,
		herolevel: input.score.heroLevel,
		depth: depth.depth,
		ascending: depth.ascending,
		gameData: input.gameData ?? null,
		gameID: input.gameID,
		score: calculateScore(input.score).totalScore,
		customSeed: input.customSeed,
		daily: input.daily,
		date: input.date,
		version: rankingVersion(input.gameVersion),
	}
}

/**
 * `Rankings.submit` after the score/record is built:
 * - dailies update latestDaily/dailyScoreHistory and are not added to records;
 * - daily replays are transient only;
 * - normal/custom runs are sorted, capped at TABLE_SIZE, and counted only when
 *   the custom seed is empty.
 */
export function submitRanking(state: RankingsState, input: RankingSubmissionInput): RankingSubmissionResult {
	const record = createRankingRecord(input)

	if (input.daily) {
		if (input.dailyReplay) {
			return {
				state: { ...state, latestDailyReplay: record },
				record,
				disposition: 'daily-replay',
				latestDailyReplay: record,
			}
		}

		const entry: DailyScoreEntry = { seed: dailyScoreSeed(input.seed), score: record.score }
		return {
			state: {
				...state,
				latestDaily: record,
				dailyScoreHistory: upsertDailyScore(state.dailyScoreHistory, entry),
			},
			record,
			disposition: 'daily',
			latestDailyReplay: state.latestDailyReplay,
		}
	}

	const records = sortRankingRecords([...state.records, record])
	let lastRecord = records.indexOf(record)
	let size = records.length
	while (size > RANKINGS_TABLE_SIZE) {
		if (lastRecord === size - 1) {
			// Upstream keeps the just-submitted record even when it is the worst row.
			records.splice(size - 2, 1)
			lastRecord -= 1
		} else {
			records.splice(size - 1, 1)
		}
		size = records.length
	}

	const countsAsNormal = input.customSeed.length === 0
	return {
		state: {
			...state,
			records,
			lastRecord,
			totalNumber: state.totalNumber + (countsAsNormal ? 1 : 0),
			wonNumber: state.wonNumber + (countsAsNormal && input.win ? 1 : 0),
		},
		record,
		disposition: 'records',
		latestDailyReplay: state.latestDailyReplay,
	}
}

/**
 * `Rankings.scoreComparator`:
 * 1. empty custom seed sorts before a custom seed;
 * 2. score descending via Java int signum;
 * 3. equal scores use Java `String.hashCode` descending, including int wrap.
 */
export function compareRankingRecords(lhs: RankingRecord, rhs: RankingRecord): number {
	const lhsNormal = lhs.customSeed.length === 0
	const rhsNormal = rhs.customSeed.length === 0
	if (rhsNormal && !lhsNormal) return 1
	if (lhsNormal && !rhsNormal) return -1

	const scoreDifference = (rhs.score - lhs.score) | 0
	if (scoreDifference !== 0) return scoreDifference > 0 ? 1 : -1

	const idDifference = (javaStringHash(rhs.gameID) - javaStringHash(lhs.gameID)) | 0
	return idDifference === 0 ? 0 : idDifference > 0 ? 1 : -1
}

/** Stable `Collections.sort(records, scoreComparator)` equivalent. */
export function sortRankingRecords(records: readonly RankingRecord[]): RankingRecord[] {
	return [...records].sort(compareRankingRecords)
}

/** `Dungeon.seed` -> daily history key (`seed - TOTAL_SEEDS` for replay seeds). */
export function dailyScoreSeed(seed: number): number {
	return seed <= DUNGEON_TOTAL_SEEDS ? seed : seed - DUNGEON_TOTAL_SEEDS
}

/** `Rankings.save()` bundle columns. */
export function serializeRankings(state: RankingsState): RankingsSaveData {
	return {
		records: [...state.records],
		latest: state.lastRecord,
		total: state.totalNumber,
		won: state.wonNumber,
		latestDaily: state.latestDaily,
		dailyHistoryDates: state.dailyScoreHistory.map(entry => entry.seed),
		dailyHistoryScores: state.dailyScoreHistory.map(entry => entry.score),
	}
}

/**
 * `Rankings.load()` fallbacks:
 * - totalNumber == 0 -> records.size;
 * - wonNumber == 0 -> count winning records;
 * - missing/old latest-daily data -> empty history;
 * - daily history is a zipped LinkedHashMap (duplicate dates update in place).
 */
export function restoreRankings(save?: Partial<RankingsSaveData> | null): RankingsState {
	const records = Array.isArray(save?.records) ? [...save.records] : []
	const rawTotal = save?.total ?? 0
	const rawWon = save?.won ?? 0
	const latestDaily = save?.latestDaily ?? null
	const dates = Array.isArray(save?.dailyHistoryDates) ? save.dailyHistoryDates : []
	const scores = Array.isArray(save?.dailyHistoryScores) ? save.dailyHistoryScores : []

	let dailyScoreHistory: readonly DailyScoreEntry[] = []
	// Rankings.load only reads the history inside `if (bundle.contains(LATEST_DAILY))`;
	// a null latestDaily is not stored, so the paired arrays are ignored.
	if (latestDaily !== null) {
		const count = Math.min(dates.length, scores.length)
		for (let index = 0; index < count; index += 1) {
			const seed = dates[index]
			const score = scores[index]
			if (seed === undefined || score === undefined) continue
			dailyScoreHistory = upsertDailyScore(dailyScoreHistory, { seed, score })
		}
	}

	return {
		records,
		lastRecord: save?.latest ?? 0,
		totalNumber: rawTotal === 0 ? records.length : rawTotal,
		wonNumber: rawWon === 0 ? records.filter(record => record.win).length : rawWon,
		latestDaily,
		dailyScoreHistory,
		latestDailyReplay: null,
	}
}

export function createEmptyRankingsState(): RankingsState {
	return {
		records: [],
		lastRecord: 0,
		totalNumber: 0,
		wonNumber: 0,
		latestDaily: null,
		dailyScoreHistory: [],
		latestDailyReplay: null,
	}
}

function fiveSlots(values: readonly number[]): number[] {
	const slots = [0, 0, 0, 0, 0]
	const count = Math.min(5, values.length)
	for (let index = 0; index < count; index += 1) {
		slots[index] = values[index] ?? 0
	}
	return slots
}

function upsertDailyScore(history: readonly DailyScoreEntry[], entry: DailyScoreEntry): DailyScoreEntry[] {
	const index = history.findIndex(existing => existing.seed === entry.seed)
	if (index < 0) return [...history, entry]
	return history.map((existing, current) => (current === index ? entry : existing))
}

/** Java `Math.round(float)`: `floor(a + 0.5f)` with float32 operands. */
function javaRoundFloat(value: number): number {
	return Math.floor(Math.fround(Math.fround(value) + 0.5))
}

/** Java `(int)` cast of a float/double: truncate toward zero with saturation. */
function javaInt(value: number): number {
	if (Number.isNaN(value)) return 0
	if (value >= 2_147_483_647) return 2_147_483_647
	if (value <= -2_147_483_648) return -2_147_483_648
	const truncated = Math.trunc(value)
	return truncated === 0 ? 0 : truncated
}

/** Java `String.hashCode()` over UTF-16 code units, including 32-bit wrap. */
function javaStringHash(value: string): number {
	let hash = 0
	for (let index = 0; index < value.length; index += 1) {
		hash = (Math.imul(31, hash) + value.charCodeAt(index)) | 0
	}
	return hash
}
