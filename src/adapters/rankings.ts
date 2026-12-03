/**
 * Browser/localStorage Rankings adapter for the pinned upstream rules in
 * `src/game/rankings.ts` and the `WorldState` projection in
 * `src/game/ranking-facts.ts`.
 *
 * Storage is versioned independently from the engine contract:
 *   v2 `shattered-dungeon-web:rankings:v2`:
 *     { schemaVersion: 2, rankings: RankingsSaveData, legacy: [...], meta: [...] }
 *   v1 `shattered-dungeon-web:rankings:v1`:
 *     the former Web-slice records, kept verbatim and never rescored.
 *
 * v1 records are migrated into the v2 snapshot as `kind: 'legacy'` rows. Their
 * old Web-slice score is preserved exactly; no upstream score, breakdown or
 * missing Statistics category is invented for them.
 */
import type { WorldState } from '../game/contracts'
import { projectRankingFacts, type RankingFactGap, type RankingFacts } from '../game/ranking-facts'
import {
	createEmptyRankingsState,
	createRankingRecord,
	restoreRankings,
	serializeRankings,
	sortRankingRecords,
	submitRanking,
	type RankingDisposition,
	type RankingRecord,
	type RankingsSaveData,
	type RankingsState,
	type ScoreBreakdown,
} from '../game/rankings'

export const RANKINGS_STORAGE_KEY = 'shattered-dungeon-web:rankings:v2'
/** Pre-v2 Web-slice records. Read for lossless migration; never used for new records. */
export const LEGACY_RANKINGS_STORAGE_KEY = 'shattered-dungeon-web:rankings:v1'
export const RANKINGS_SCHEMA_VERSION = 2 as const

/**
 * The former v1 record shape. Kept field-for-field so migration cannot
 * reinterpret an old score. These rows are display-only; they never enter the
 * upstream 11-row table or its counters.
 */
export interface LegacyRankingRecord {
	readonly schemaVersion: 1
	readonly runId: string
	readonly seed: string
	readonly heroClass: string
	readonly depth: number
	readonly heroLevel: number
	readonly gold: number
	readonly bosses: number
	readonly score: number
	readonly won: boolean
	readonly endedAt: string
}

export type RunOutcomeReason = 'victory' | 'hero-dead' | 'slice-complete' | 'unknown'

/** Per-record result metadata; the score itself lives in the upstream `RankingRecord`. */
export interface RankingRunMeta {
	readonly gameID: string
	/** Full ISO timestamp used by the Web UI; `record.date` is the upstream local `yyyy-MM-dd`. */
	readonly endedAt: string
	readonly phaseReason: RunOutcomeReason
	readonly breakdown: ScoreBreakdown
	readonly gaps: readonly RankingFactGap[]
	readonly scoreComplete: boolean
	readonly recordComplete: boolean
}

export interface UpstreamRankingRow {
	readonly kind: 'upstream'
	readonly record: RankingRecord
	readonly meta: RankingRunMeta | null
}

export interface LegacyRankingRow {
	readonly kind: 'legacy'
	readonly record: LegacyRankingRecord
}

export type RankingRow = UpstreamRankingRow | LegacyRankingRow

export interface StorageLike {
	getItem(key: string): string | null
	setItem(key: string, value: string): void
}

export interface RunRankingOptions {
	/** Defaults to now. Used for `record.date` (local date) and the row date. */
	readonly endedAt?: string
	/** Upstream `Dungeon.customSeedText` when the caller knows it. */
	readonly customSeedText?: string
	/** Upstream `Dungeon.daily` when an authoritative source exists. */
	readonly daily?: boolean
	/** Upstream `Dungeon.dailyReplay`; only meaningful with `daily`. */
	readonly dailyReplay?: boolean
	/** Port build string used for `record.version`; upstream keeps the first `x.y.z`. */
	readonly gameVersion?: string
	/** `Dungeon.fail` cause class/string; the port has no death-cause state, so null is honest. */
	readonly cause?: string | null
	readonly initialVersion?: number
	readonly challengesMask?: number
	readonly heldItemValue?: number
	readonly floorsExplored?: readonly number[]
	readonly bossScores?: readonly number[]
	readonly questScores?: readonly number[]
}

export interface ProjectedRunRanking {
	readonly record: RankingRecord
	readonly facts: RankingFacts
	readonly meta: RankingRunMeta
}

/** `WndDailies` view: the latest daily record plus the complete daily score history. */
export interface DailyHistoryView {
	readonly latestDaily: RankingRecord | null
	/** Ascending insertion order, like `Rankings.dailyScoreHistory`; the window reverses it. */
	readonly history: RankingsState['dailyScoreHistory']
	/**
	 * `Rankings.latestDailyReplay` is explicitly not stored upstream. A replay
	 * record only exists in memory for the session that submitted it, so a
	 * fresh page load correctly reports null.
	 */
	readonly latestDailyReplay: RankingRecord | null
}

export interface RecordRunOutcome {
	readonly duplicate: boolean
	/** True only when the v2 snapshot was written to storage. */
	readonly saved: boolean
	readonly disposition: RankingDisposition | 'duplicate'
	readonly record: RankingRecord | null
	readonly rows: readonly RankingRow[]
	readonly totalNumber: number
	readonly wonNumber: number
	readonly legacyNumber: number
	readonly legacyWon: number
	/** Score/record projection for this run; null for a duplicate run id. */
	readonly meta: RankingRunMeta | null
}

/**
 * `Rankings.INSTANCE.latestDailyReplay`: process-local, reset on reload and on
 * `clearRankings`. `writeSnapshot` deliberately omits it.
 */
let sessionLatestDailyReplay: RankingRecord | null = null

interface RankingsSnapshot {
	readonly rankings: RankingsState
	readonly legacy: readonly LegacyRankingRecord[]
	readonly meta: readonly RankingRunMeta[]
}

/** Build the upstream record plus result metadata without touching storage. */
export function projectRunRanking(state: WorldState, options: RunRankingOptions = {}): ProjectedRunRanking {
	const endedAt = options.endedAt ?? new Date().toISOString()
	const facts = projectRankingFacts(state, {
		...(options.customSeedText === undefined ? {} : { customSeedText: options.customSeedText }),
		...(options.daily === undefined ? {} : { daily: options.daily }),
		...(options.initialVersion === undefined ? {} : { initialVersion: options.initialVersion }),
		...(options.challengesMask === undefined ? {} : { challengesMask: options.challengesMask }),
		...(options.heldItemValue === undefined ? {} : { heldItemValue: options.heldItemValue }),
		...(options.floorsExplored === undefined ? {} : { floorsExplored: options.floorsExplored }),
		...(options.bossScores === undefined ? {} : { bossScores: options.bossScores }),
		...(options.questScores === undefined ? {} : { questScores: options.questScores }),
	})
	const win = facts.score.gameWon
	// `Dungeon.fail(cause)` is frozen into WorldState at hero death.
	const cause = options.cause ?? state.deathCause ?? null
	const record = createRankingRecord({
		score: facts.score,
		win,
		cause,
		customSeed: facts.customSeed,
		daily: facts.daily,
		dailyReplay: options.dailyReplay === true,
		seed: numericSeed(state.seed),
		date: upstreamDate(endedAt),
		gameVersion: options.gameVersion ?? '',
		gameID: state.runId,
		gameData: null,
	})

	const recordGaps: RankingFactGap[] = []
	if (!record.win && cause === null) {
		recordGaps.push({
			code: 'death-cause',
			affectsScore: false,
			detail: 'The failure happened before any damage source was recorded; the result row cannot name a death cause.',
		})
	}
	recordGaps.push({
		code: 'game-data',
		affectsScore: false,
		detail: 'The upstream game bundle is not persisted; WndRanking-style score recomputation, talents/items replay and copy-seed are unavailable.',
	})

	const gaps = [...facts.gaps, ...recordGaps]
	const meta: RankingRunMeta = {
		gameID: record.gameID,
		endedAt,
		phaseReason: state.phase.kind === 'ended' ? state.phase.reason : 'unknown',
		breakdown: facts.breakdown,
		gaps,
		scoreComplete: facts.scoreComplete,
		recordComplete: facts.recordComplete && recordGaps.length === 0,
	}
	return { record, facts, meta }
}

/**
 * Submit one finished run into the local upstream table. Duplicate run ids are
 * ignored. The v1 legacy list is carried forward unchanged.
 */
export function recordRunRanking(
	state: WorldState,
	options: RunRankingOptions = {},
	storage: StorageLike | null = storageOrNull(),
): RecordRunOutcome {
	const snapshot = loadSnapshot(storage)
	const legacyWon = snapshot.legacy.filter(record => record.won).length
	if (hasRun(snapshot, state.runId)) {
		return {
			duplicate: true,
			saved: false,
			disposition: 'duplicate',
			record: null,
			rows: rowsFromSnapshot(snapshot),
			totalNumber: snapshot.rankings.totalNumber,
			wonNumber: snapshot.rankings.wonNumber,
			legacyNumber: snapshot.legacy.length,
			legacyWon,
			meta: snapshot.meta.find(entry => entry.gameID === state.runId) ?? null,
		}
	}

	const projected = projectRunRanking(state, options)
	const result = submitRanking(snapshot.rankings, {
		score: projected.facts.score,
		win: projected.record.win,
		cause: projected.record.cause,
		customSeed: projected.record.customSeed,
		daily: projected.record.daily,
		dailyReplay: options.dailyReplay === true,
		seed: numericSeed(state.seed),
		date: projected.record.date,
		gameVersion: options.gameVersion ?? '',
		gameID: projected.record.gameID,
		gameData: null,
	})
	const nextSnapshot: RankingsSnapshot = {
		rankings: result.state,
		legacy: snapshot.legacy,
		meta: mergeMeta(snapshot.meta, projected.meta).filter(entry =>
			result.state.records.some(record => record.gameID === entry.gameID)
			|| result.state.latestDaily?.gameID === entry.gameID),
	}
	if (result.state.latestDailyReplay) sessionLatestDailyReplay = result.state.latestDailyReplay
	const saved = writeSnapshot(storage, nextSnapshot)
	return {
		duplicate: false,
		saved,
		disposition: result.disposition,
		record: result.record,
		rows: rowsFromSnapshot(nextSnapshot),
		totalNumber: result.state.totalNumber,
		wonNumber: result.state.wonNumber,
		legacyNumber: snapshot.legacy.length,
		legacyWon,
		meta: projected.meta,
	}
}

/** Display rows: upstream table first, then preserved v1 rows. */
export function loadRankings(storage: StorageLike | null = storageOrNull()): readonly RankingRow[] {
	return rowsFromSnapshot(loadSnapshot(storage))
}

/** Read-only projection for `WndDailies` / the RankingsScene calendar panel. */
export function loadDailyHistory(storage: StorageLike | null = storageOrNull()): DailyHistoryView {
	const rankings = loadSnapshot(storage).rankings
	return {
		latestDaily: rankings.latestDaily,
		history: rankings.dailyScoreHistory,
		latestDailyReplay: sessionLatestDailyReplay ?? rankings.latestDailyReplay,
	}
}

/** Clears both the v2 snapshot and any v1 migration source. */
export function clearRankings(storage: StorageLike | null = storageOrNull()): boolean {
	sessionLatestDailyReplay = null
	if (!storage) return false
	try {
		storage.setItem(LEGACY_RANKINGS_STORAGE_KEY, JSON.stringify({ records: [] }))
		storage.setItem(RANKINGS_STORAGE_KEY, JSON.stringify({
			schemaVersion: RANKINGS_SCHEMA_VERSION,
			rankings: serializeRankings(createEmptyRankingsState()),
			legacy: [],
			meta: [],
		}))
		return true
	} catch {
		return false
	}
}

function loadSnapshot(storage: StorageLike | null): RankingsSnapshot {
	const v2 = readJson(storage, RANKINGS_STORAGE_KEY)
	const validV2 = isRecord(v2) && v2.schemaVersion === RANKINGS_SCHEMA_VERSION
	const rankings = validV2 ? restoreRankings(sanitizeSave(v2.rankings)) : createEmptyRankingsState()
	const meta = validV2 && Array.isArray(v2.meta)
		? v2.meta.flatMap(value => { const entry = sanitizeMeta(value); return entry === null ? [] : [entry] })
		: []

	const migrated = new Map<string, LegacyRankingRecord>()
	const v2Legacy = validV2 && Array.isArray(v2.legacy) ? v2.legacy : []
	for (const value of v2Legacy) {
		const record = sanitizeLegacy(value)
		if (record) migrated.set(record.runId, record)
	}
	for (const record of readV1Legacy(storage)) {
		if (!migrated.has(record.runId)) migrated.set(record.runId, record)
	}
	return { rankings, legacy: [...migrated.values()], meta }
}

function readV1Legacy(storage: StorageLike | null): readonly LegacyRankingRecord[] {
	const parsed = readJson(storage, LEGACY_RANKINGS_STORAGE_KEY)
	if (parsed === null) return []
	const records = Array.isArray(parsed) ? parsed : isRecord(parsed) && Array.isArray(parsed.records) ? parsed.records : []
	return records.flatMap(value => { const record = sanitizeLegacy(value); return record === null ? [] : [record] })
}

function rowsFromSnapshot(snapshot: RankingsSnapshot): readonly RankingRow[] {
	const metaByID = new Map(snapshot.meta.map(entry => [entry.gameID, entry]))
	const upstream = sortRankingRecords(snapshot.rankings.records).map((record): UpstreamRankingRow => ({
		kind: 'upstream',
		record,
		meta: metaByID.get(record.gameID) ?? null,
	}))
	const legacy = [...snapshot.legacy]
		.sort((lhs, rhs) => rhs.score - lhs.score || lhs.endedAt.localeCompare(rhs.endedAt))
		.map((record): LegacyRankingRow => ({ kind: 'legacy', record }))
	return [...upstream, ...legacy]
}

function hasRun(snapshot: RankingsSnapshot, runId: string): boolean {
	return snapshot.rankings.records.some(record => record.gameID === runId)
		|| snapshot.rankings.latestDaily?.gameID === runId
		|| snapshot.legacy.some(record => record.runId === runId)
		|| snapshot.meta.some(entry => entry.gameID === runId)
}

function mergeMeta(existing: readonly RankingRunMeta[], next: RankingRunMeta): RankingRunMeta[] {
	const merged = existing.filter(entry => entry.gameID !== next.gameID)
	merged.push(next)
	return merged
}

function writeSnapshot(storage: StorageLike | null, snapshot: RankingsSnapshot): boolean {
	if (!storage) return false
	try {
		storage.setItem(RANKINGS_STORAGE_KEY, JSON.stringify({
			schemaVersion: RANKINGS_SCHEMA_VERSION,
			rankings: serializeRankings(snapshot.rankings),
			legacy: snapshot.legacy,
			meta: snapshot.meta,
		}))
		return true
	} catch {
		return false
	}
}

function storageOrNull(): StorageLike | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage
	} catch {
		return null
	}
}

function readJson(storage: StorageLike | null, key: string): unknown {
	if (!storage) return null
	try {
		const raw = storage.getItem(key)
		return raw === null ? null : JSON.parse(raw)
	} catch {
		return null
	}
}

function numericSeed(seed: string): number {
	const value = Number(seed)
	return Number.isSafeInteger(value) ? value : 0
}

/** Upstream `SimpleDateFormat("yyyy-MM-dd", Locale.ROOT)` on `Game.realTime` (local). */
function upstreamDate(iso: string): string {
	const date = new Date(iso)
	if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
	const month = String(date.getMonth() + 1).padStart(2, '0')
	const day = String(date.getDate()).padStart(2, '0')
	return `${date.getFullYear()}-${month}-${day}`
}

function sanitizeSave(value: unknown): RankingsSaveData {
	const data = isRecord(value) ? value : {}
	const records = Array.isArray(data.records)
		? data.records.flatMap(entry => { const record = sanitizeUpstreamRecord(entry); return record === null ? [] : [record] })
		: []
	return {
		records,
		latest: safeInteger(data.latest),
		total: safeInteger(data.total),
		won: safeInteger(data.won),
		latestDaily: sanitizeUpstreamRecord(data.latestDaily),
		dailyHistoryDates: numberArray(data.dailyHistoryDates),
		dailyHistoryScores: numberArray(data.dailyHistoryScores),
	}
}

function sanitizeUpstreamRecord(value: unknown): RankingRecord | null {
	if (!isRecord(value)) return null
	const {
		cause, win, heroClass, armorTier, herolevel, depth, ascending, gameID, score,
		customSeed, daily, date, version,
	} = value
	if (typeof heroClass !== 'string' || typeof gameID !== 'string') return null
	if (typeof customSeed !== 'string' || typeof date !== 'string' || typeof version !== 'string') return null
	if (typeof win !== 'boolean' || typeof ascending !== 'boolean' || typeof daily !== 'boolean') return null
	if (cause !== null && typeof cause !== 'string') return null
	return {
		cause,
		win,
		heroClass,
		armorTier: safeInteger(armorTier),
		herolevel: safeInteger(herolevel),
		depth: safeInteger(depth),
		ascending,
		gameData: value.gameData ?? null,
		gameID,
		score: safeInteger(score),
		customSeed,
		daily,
		date,
		version,
	}
}

function sanitizeLegacy(value: unknown): LegacyRankingRecord | null {
	if (!isRecord(value) || value.schemaVersion !== 1) return null
	const { runId, seed, heroClass, endedAt } = value
	if (typeof runId !== 'string' || typeof seed !== 'string' || typeof heroClass !== 'string' || typeof endedAt !== 'string') return null
	const depth = safeInteger(value.depth)
	const heroLevel = safeInteger(value.heroLevel)
	const gold = safeInteger(value.gold)
	const bosses = safeInteger(value.bosses)
	const score = safeInteger(value.score)
	if (score < 0) return null
	return {
		schemaVersion: 1,
		runId,
		seed,
		heroClass,
		depth,
		heroLevel,
		gold,
		bosses,
		score,
		won: value.won === true,
		endedAt,
	}
}

const GAP_CODES = new Set([
	'statistics-missing', 'exploration', 'boss-scores', 'quest-scores', 'challenges',
	'item-values', 'custom-seed', 'daily', 'death-cause', 'game-data',
])

function sanitizeMeta(value: unknown): RankingRunMeta | null {
	if (!isRecord(value)) return null
	const { gameID, endedAt, scoreComplete, recordComplete, phaseReason } = value
	if (typeof gameID !== 'string' || typeof endedAt !== 'string') return null
	if (typeof scoreComplete !== 'boolean' || typeof recordComplete !== 'boolean') return null
	if (phaseReason !== 'victory' && phaseReason !== 'hero-dead' && phaseReason !== 'slice-complete' && phaseReason !== 'unknown') return null
	const breakdown = sanitizeBreakdown(value.breakdown)
	if (!breakdown) return null
	if (!Array.isArray(value.gaps)) return null
	const gaps: RankingFactGap[] = []
	for (const entry of value.gaps) {
		if (!isRecord(entry)) return null
		const code = entry.code
		if (typeof code !== 'string' || !GAP_CODES.has(code)) return null
		if (typeof entry.affectsScore !== 'boolean' || typeof entry.detail !== 'string') return null
		gaps.push({ code: code as RankingFactGap['code'], affectsScore: entry.affectsScore, detail: entry.detail })
	}
	return { gameID, endedAt, phaseReason, breakdown, gaps, scoreComplete, recordComplete }
}

function sanitizeBreakdown(value: unknown): ScoreBreakdown | null {
	if (!isRecord(value) || (value.rules !== 'modern' && value.rules !== 'legacy')) return null
	const fields = [
		'progressScore', 'heldItemValue', 'treasureScore', 'exploreScore', 'totalBossScore',
		'totalQuestScore', 'activeChallenges', 'winMultiplier', 'challengeMultiplier', 'totalScore',
	] as const
	for (const field of fields) {
		if (typeof value[field] !== 'number' || !Number.isFinite(value[field])) return null
	}
	const bossScores = numberArray(value.bossScores)
	const questScores = numberArray(value.questScores)
	if (bossScores.length !== 5 || questScores.length !== 5) return null
	return {
		rules: value.rules,
		progressScore: value.progressScore as number,
		heldItemValue: value.heldItemValue as number,
		treasureScore: value.treasureScore as number,
		exploreScore: value.exploreScore as number,
		totalBossScore: value.totalBossScore as number,
		totalQuestScore: value.totalQuestScore as number,
		bossScores,
		questScores,
		activeChallenges: value.activeChallenges as number,
		winMultiplier: value.winMultiplier as number,
		challengeMultiplier: value.challengeMultiplier as number,
		totalScore: value.totalScore as number,
	}
}

function numberArray(value: unknown): number[] {
	if (!Array.isArray(value)) return []
	return value.filter((entry): entry is number => typeof entry === 'number' && Number.isFinite(entry))
}

function safeInteger(value: unknown): number {
	return typeof value === 'number' && Number.isSafeInteger(value) ? value : 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}
