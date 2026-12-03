/*
 * Shattered Dungeon Web — badge/achievement registry, display filtering and
 * global profile model.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Badges.java
 *     (Badge enum, BadgeType, filterReplacedBadges, tier/summary/prerequisite
 *      tables, restore/store semantics)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/ui/BadgesGrid.java
 *     (unlocked-first ordering, locked prerequisites, HIDDEN filtering)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/windows/WndBadge.java
 *     (title/description/locked state)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/effects/BadgeBanner.java
 *     (16px frames in assets/interfaces/badges.png)
 *   core/src/main/assets/messages/misc/misc_zh.properties (zh titles/desc)
 *
 *
 *
 * This module defines the pinned badge registry, global-profile persistence
 * and display rules. Run validators and their persisted local set live in
 * badge-triggers.ts; presentation and browser storage stay in adapters.
 */

import { BADGE_RECORDS, type BadgeRecord, type BadgeType } from './badge-data'

export type { BadgeRecord, BadgeType }

export type BadgeId = string

export const BADGE_IMAGE_SIZE = 16
export const BADGE_ATLAS_COLUMNS = 8
/** interfaces/badges.png is 128x256, i.e. 8x16 frames. */
export const BADGE_ATLAS_ROWS = 16

/** `Badges.Badge` values in upstream declaration order. */
export const BADGE_CATALOG: readonly BadgeRecord[] = BADGE_RECORDS

export const BADGE_BY_ID: ReadonlyMap<BadgeId, BadgeRecord> = new Map(
	BADGE_RECORDS.map(record => [record.id, record] as const),
)

const BADGE_ORDER: ReadonlyMap<BadgeId, number> = new Map(
	BADGE_RECORDS.map((record, index) => [record.id, index] as const),
)

/**
 * Badges shown by `BadgesGrid`: every non-HIDDEN badge. Upstream HIDDEN badges
 * are internal tracking values and never get a grid button.
 */
export const VISIBLE_BADGES: readonly BadgeRecord[] = Object.freeze(
	BADGE_RECORDS.filter(record => record.type !== 'hidden' && record.image !== null),
)

export const VISIBLE_BADGE_COUNT = VISIBLE_BADGES.length
export const HIDDEN_BADGE_COUNT = BADGE_RECORDS.length - VISIBLE_BADGE_COUNT

/** `Badges.BadgeType` values that a saved profile may contain. */
export const BADGE_TYPES: readonly BadgeType[] = Object.freeze(['local', 'global', 'journal', 'hidden'])

/** Bumped only if the global profile JSON shape changes. */
export const BADGE_PROFILE_SCHEMA_VERSION = 1 as const

export interface BadgeProfile {
	readonly schemaVersion: typeof BADGE_PROFILE_SCHEMA_VERSION
	readonly unlocked: ReadonlySet<BadgeId>
}

/** Persisted global `badges.dat`-equivalent payload. */
export interface BadgeProfileData {
	readonly schemaVersion: typeof BADGE_PROFILE_SCHEMA_VERSION
	readonly unlocked: readonly BadgeId[]
}

export function emptyBadgeProfile(): BadgeProfile {
	return { schemaVersion: BADGE_PROFILE_SCHEMA_VERSION, unlocked: new Set() }
}

export function isBadgeUnlocked(profile: BadgeProfile, id: BadgeId): boolean {
	return profile.unlocked.has(id)
}

/**
 * Unlock one badge. Returns the same profile object when it was already
 * unlocked, mirroring `Badges.unlock`'s early return.
 */
export function unlockBadge(
	profile: BadgeProfile,
	id: BadgeId,
): { profile: BadgeProfile; newlyUnlocked: boolean } {
	if (!BADGE_BY_ID.has(id)) throw new RangeError(`Unknown badge id: ${id}`)
	if (profile.unlocked.has(id)) return { profile, newlyUnlocked: false }
	const unlocked = new Set(profile.unlocked)
	unlocked.add(id)
	return { profile: { schemaVersion: BADGE_PROFILE_SCHEMA_VERSION, unlocked }, newlyUnlocked: true }
}

/** Badges in upstream enum order, matching `Badges.store`'s stable ordering. */
function orderedBadgeIds(ids: Iterable<BadgeId>): BadgeId[] {
	return [...ids]
		.filter(id => BADGE_BY_ID.has(id))
		.sort((a, b) => (BADGE_ORDER.get(a) ?? 0) - (BADGE_ORDER.get(b) ?? 0))
}

/**
 * Stable enum-order copy of badge ids. The engine's per-run LOCAL codec uses
 * this so a save matches `Badges.store`'s HashSet iteration order instead of
 * command order.
 */
export function sortBadgeIds(ids: Iterable<BadgeId>): BadgeId[] {
	return orderedBadgeIds([...new Set(ids)])
}

export function serializeBadgeProfile(profile: BadgeProfile): BadgeProfileData {
	return {
		schemaVersion: BADGE_PROFILE_SCHEMA_VERSION,
		unlocked: addReplacedBadges(profile.unlocked),
	}
}

export interface BadgeProfileParseResult {
	readonly profile: BadgeProfile
	/** Ids removed from an otherwise valid profile because they are not pinned. */
	readonly unknownIds: readonly BadgeId[]
	/** False when the payload is not a supported profile; the profile is empty. */
	readonly accepted: boolean
}

/**
 * Parse a persisted global profile. Mirrors `Badges.restore`: unknown badge
 * names are ignored rather than failing the whole profile. A wrong schema
 * version is rejected instead of guessed.
 */
export function parseBadgeProfile(value: unknown): BadgeProfileParseResult {
	let data = value
	if (typeof data === 'string') {
		try {
			data = JSON.parse(data)
		} catch {
			return { profile: emptyBadgeProfile(), unknownIds: [], accepted: false }
		}
	}
	if (typeof data !== 'object' || data === null || Array.isArray(data)) {
		return { profile: emptyBadgeProfile(), unknownIds: [], accepted: false }
	}
	const record = data as Record<string, unknown>
	if (record.schemaVersion !== BADGE_PROFILE_SCHEMA_VERSION) {
		return { profile: emptyBadgeProfile(), unknownIds: [], accepted: false }
	}
	if (!Array.isArray(record.unlocked) || !record.unlocked.every(id => typeof id === 'string')) {
		return { profile: emptyBadgeProfile(), unknownIds: [], accepted: false }
	}

	const unlocked = new Set<BadgeId>()
	const unknownIds: BadgeId[] = []
	for (const id of record.unlocked as string[]) {
		if (BADGE_BY_ID.has(id)) unlocked.add(id)
		else if (!unknownIds.includes(id)) unknownIds.push(id)
	}
	return {
		profile: { schemaVersion: BADGE_PROFILE_SCHEMA_VERSION, unlocked: new Set(addReplacedBadges(unlocked)) },
		unknownIds,
		accepted: true,
	}
}

// ---------------------------------------------------------------------------
// Display rules (BadgesGrid + Badges.filterReplacedBadges)
// ---------------------------------------------------------------------------

/** `Badges.tierBadgeReplacements`: only the highest unlocked tier is shown. */
const TIER_REPLACEMENTS: readonly (readonly BadgeId[])[] = Object.freeze([
	Object.freeze(['badge:monsters-slain-1', 'badge:monsters-slain-2', 'badge:monsters-slain-3', 'badge:monsters-slain-4', 'badge:monsters-slain-5']),
	Object.freeze(['badge:gold-collected-1', 'badge:gold-collected-2', 'badge:gold-collected-3', 'badge:gold-collected-4', 'badge:gold-collected-5']),
	Object.freeze(['badge:item-level-1', 'badge:item-level-2', 'badge:item-level-3', 'badge:item-level-4', 'badge:item-level-5']),
	Object.freeze(['badge:level-reached-1', 'badge:level-reached-2', 'badge:level-reached-3', 'badge:level-reached-4', 'badge:level-reached-5']),
	Object.freeze(['badge:strength-attained-1', 'badge:strength-attained-2', 'badge:strength-attained-3', 'badge:strength-attained-4', 'badge:strength-attained-5']),
	Object.freeze(['badge:food-eaten-1', 'badge:food-eaten-2', 'badge:food-eaten-3', 'badge:food-eaten-4', 'badge:food-eaten-5']),
	Object.freeze(['badge:items-crafted-1', 'badge:items-crafted-2', 'badge:items-crafted-3', 'badge:items-crafted-4', 'badge:items-crafted-5']),
	Object.freeze(['badge:boss-slain-1', 'badge:boss-slain-2', 'badge:boss-slain-3', 'badge:boss-slain-4']),
	Object.freeze(['badge:researcher-1', 'badge:researcher-2', 'badge:researcher-3', 'badge:researcher-4', 'badge:researcher-5']),
	Object.freeze(['badge:high-score-1', 'badge:high-score-2', 'badge:high-score-3', 'badge:high-score-4', 'badge:high-score-5']),
	Object.freeze(['badge:games-played-1', 'badge:games-played-2', 'badge:games-played-3', 'badge:games-played-4', 'badge:games-played-5']),
	Object.freeze(['badge:champion-1', 'badge:champion-2', 'badge:champion-3']),
])

/** `Badges.summaryBadgeReplacements`: the summary badge hides its components. */
const SUMMARY_REPLACEMENTS: readonly (readonly BadgeId[])[] = Object.freeze([
	Object.freeze(['badge:death-from-fire', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-gas', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-hunger', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-poison', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-falling', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-enemy-magic', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-friendly-magic', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-sacrifice', 'badge:death-from-all']),
	Object.freeze(['badge:death-from-grim-trap', 'badge:death-from-all']),
])

/**
 * `Badges.addReplacedBadges`: store/restore expands higher tiers and summary
 * badges back into their component ids. This is codec normalization, not an
 * unlock event, and leaves the caller's collection unchanged.
 */
export function addReplacedBadges(ids: Iterable<BadgeId>): BadgeId[] {
	const result = new Set(ids)
	for (const group of [...TIER_REPLACEMENTS, ...SUMMARY_REPLACEMENTS]) {
		for (let i = group.length - 1; i > 0; i--) {
			if (!result.has(group[i]!)) continue
			for (let j = 0; j < i; j++) result.add(group[j]!)
			break
		}
	}
	return sortBadgeIds(result)
}

/** `Badges.prerequisiteBadges`: do not reveal later badges before prerequisites. */
const PREREQUISITE_REPLACEMENTS: readonly (readonly BadgeId[])[] = Object.freeze([
	Object.freeze(['badge:boss-slain-1', 'badge:boss-challenge-1']),
	Object.freeze(['badge:boss-slain-2', 'badge:boss-challenge-2']),
	Object.freeze(['badge:boss-slain-3', 'badge:boss-challenge-3']),
	Object.freeze(['badge:boss-slain-4', 'badge:boss-challenge-4']),
	Object.freeze(['badge:victory', 'badge:boss-challenge-5']),
	Object.freeze(['badge:happy-end', 'badge:pacifist-ascent']),
	Object.freeze(['badge:victory', 'badge:taking-the-mick']),
])

/** `Badges.leaveBest`: keep the last (highest) present entry. */
function leaveBest(ids: BadgeId[], group: readonly BadgeId[]): void {
	for (let i = group.length - 1; i > 0; i--) {
		if (ids.includes(group[i]!)) {
			for (let j = 0; j < i; j++) {
				const index = ids.indexOf(group[j]!)
				if (index >= 0) ids.splice(index, 1)
			}
			break
		}
	}
}

/** `Badges.leaveWorst`: keep the first (lowest) present entry. */
function leaveWorst(ids: BadgeId[], group: readonly BadgeId[]): void {
	for (let i = 0; i < group.length; i++) {
		if (ids.includes(group[i]!)) {
			for (let j = i + 1; j < group.length; j++) {
				const index = ids.indexOf(group[j]!)
				if (index >= 0) ids.splice(index, 1)
			}
			break
		}
	}
}

/**
 * `Badges.filterReplacedBadges(List)`: used for the unlocked part of the grid.
 * Returns a new array; input order is preserved (callers pass enum order).
 */
export function filterReplacedBadges(ids: readonly BadgeId[]): BadgeId[] {
	const result = [...ids]
	for (const group of TIER_REPLACEMENTS) leaveBest(result, group)
	for (const group of SUMMARY_REPLACEMENTS) leaveBest(result, group)
	return result
}

/**
 * `Badges.filterBadgesWithoutPrerequisites`: used for the locked part of the
 * grid. Later tiers and gated badges are hidden until the earlier entry shows.
 */
export function filterLockedBadges(ids: readonly BadgeId[]): BadgeId[] {
	const result = [...ids]
	for (const group of PREREQUISITE_REPLACEMENTS) leaveWorst(result, group)
	for (const group of TIER_REPLACEMENTS) leaveWorst(result, group)
	result.sort((a, b) => (BADGE_ORDER.get(a) ?? 0) - (BADGE_ORDER.get(b) ?? 0))
	return result
}

export interface BadgeDisplayEntry {
	readonly badge: BadgeRecord
	readonly unlocked: boolean
}

/**
 * `BadgesGrid(global=true)` ordering: unlocked badges first (with replaced
 * lower tiers hidden), then still-locked badges in enum order (future tiers
 * hidden until their prerequisite tier is reached).
 */
export function badgeDisplay(profile: BadgeProfile): readonly BadgeDisplayEntry[] {
	const unlockedIds = VISIBLE_BADGES
		.filter(badge => profile.unlocked.has(badge.id))
		.map(badge => badge.id)
	const shownUnlocked = filterReplacedBadges(unlockedIds)

	const lockedIds = VISIBLE_BADGES
		.filter(badge => !profile.unlocked.has(badge.id))
		.map(badge => badge.id)
	const shownLocked = filterLockedBadges(lockedIds)

	return [
		...shownUnlocked.map(id => ({ badge: BADGE_BY_ID.get(id)!, unlocked: true })),
		...shownLocked.map(id => ({ badge: BADGE_BY_ID.get(id)!, unlocked: false })),
	]
}

/** Number of visible badges unlocked, including ones hidden by tier upgrades. */
export function unlockedVisibleCount(profile: BadgeProfile): number {
	let count = 0
	for (const badge of VISIBLE_BADGES) if (profile.unlocked.has(badge.id)) count++
	return count
}

/**
 * `Badges.filterReplacedBadges(false)` for the run-end badge list: only LOCAL
 * badges are shown, hidden/global/journal entries stay out, and lower tiers are
 * replaced by the highest earned tier. Order is the pinned enum order.
 */
export function localBadgeDisplay(ids: readonly BadgeId[]): readonly BadgeRecord[] {
	const local = sortBadgeIds(ids).filter(id => BADGE_BY_ID.get(id)?.type === 'local')
	return filterReplacedBadges(local).map(id => BADGE_BY_ID.get(id)!)
}

/** True when a badge should be listed in `BadgesGrid` at all. */
export function isVisibleBadge(id: BadgeId): boolean {
	const badge = BADGE_BY_ID.get(id)
	return badge !== undefined && badge.type !== 'hidden' && badge.image !== null
}
