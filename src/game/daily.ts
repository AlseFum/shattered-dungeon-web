/**
 * Pinned `Dungeon.daily` helpers: seed derivation, UTC date label, and the
 * `HeroSelectScene` availability window. Pure functions only.
 *
 * Upstream `Dungeon.initSeed()` (Dungeon.java L216-L224):
 *   seed = SPDSettings.lastDaily() + DungeonSeed.TOTAL_SEEDS
 *   customSeedText = UTC yyyy-MM-dd of lastDaily
 * `HeroSelectScene` (L690-L800) uses `(lastDaily + DAY) - realTime`; the seed
 * range starts at 20544 days after the epoch (2026-04-01).
 */

export const DAILY_DAY_MS = 86_400_000
/** `DungeonSeed.TOTAL_SEEDS`, kept as a decimal string for exact seed math. */
export const DUNGEON_TOTAL_SEEDS = '5429503678976'
/** Earliest possible daily (2026-04-01), in days after the Unix epoch. */
export const DAILY_FIRST_DAY = 20_544

export type DailyLaunch =
	| { readonly kind: 'unavailable'; readonly days: number }
	| { readonly kind: 'new'; readonly date: number }
	| { readonly kind: 'replay'; readonly date: number }

function dayStart(now: number): number {
	return Math.floor(now / DAILY_DAY_MS) * DAILY_DAY_MS
}

/**
 * `HeroSelectScene` daily button decision at `now` (epoch ms).
 *
 * - `diff > 24h`: lastDaily is still too far in the future (+1 day displayed);
 * - `diff <= 0`: a fresh daily is available for today's UTC date;
 * - otherwise: today's daily was already started, so only a replay is offered.
 */
export function dailyLaunch(lastDaily: number, now = Date.now()): DailyLaunch {
	// Upstream's 0 default makes the first daily unreachable (0 + DAY is far
	// in the past). The Web port treats "never started" as a fresh daily; this
	// bootstrap deviation only affects a profile with no daily history.
	if (!(lastDaily > 0)) {
		return { kind: 'new', date: Math.max(dayStart(now), DAILY_FIRST_DAY * DAILY_DAY_MS) }
	}
	const diff = lastDaily + DAILY_DAY_MS - now
	if (diff > DAILY_DAY_MS) {
		return { kind: 'unavailable', days: Math.trunc(diff / DAILY_DAY_MS) + 1 }
	}
	if (diff <= 0) {
		return { kind: 'new', date: Math.max(dayStart(now), DAILY_FIRST_DAY * DAILY_DAY_MS) }
	}
	return { kind: 'replay', date: lastDaily }
}

/** `SPDSettings.lastDaily() + DungeonSeed.TOTAL_SEEDS` as the engine seed string. */
export function dailySeed(date: number): string {
	const base = BigInt(Math.trunc(date))
	return (base + BigInt(DUNGEON_TOTAL_SEEDS)).toString()
}

/** `Dungeon.customSeedText` for a daily: UTC `yyyy-MM-dd` of the daily date. */
export function dailyDateText(date: number): string {
	const value = new Date(date)
	const year = value.getUTCFullYear().toString().padStart(4, '0')
	const month = (value.getUTCMonth() + 1).toString().padStart(2, '0')
	const day = value.getUTCDate().toString().padStart(2, '0')
	return `${year}-${month}-${day}`
}

/**
 * Recover `Dungeon.lastDaily` from a daily seed (`seed - TOTAL_SEEDS`).
 * Returns null for a seed outside the daily range.
 */
export function dailyDateFromSeed(seed: string): number | null {
	if (!/^-?\d+$/.test(seed)) return null
	const value = BigInt(seed) - BigInt(DUNGEON_TOTAL_SEEDS)
	if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) return null
	return Number(value)
}
