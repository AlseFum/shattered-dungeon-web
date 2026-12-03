/*
 * Shattered Dungeon Web — browser adapter for the global badge profile.
 *
 * Upstream stores global badges in `badges.dat` (Badges.loadGlobal/saveGlobal).
 * The web shell has no account system, so the equivalent profile lives in
 * localStorage under a versioned key. This module is intentionally outside
 * `src/game`: the domain never reads browser storage.
 */
import {
	emptyBadgeProfile,
	parseBadgeProfile,
	serializeBadgeProfile,
	type BadgeProfile,
} from '../game/badges'

export const BADGE_PROFILE_STORAGE_KEY = 'shattered-dungeon-web:badges:v1'

export interface BadgeStorageLike {
	getItem(key: string): string | null
	setItem(key: string, value: string): void
}

export interface BadgeProfileLoadResult {
	readonly profile: BadgeProfile
	readonly unknownIds: readonly string[]
	readonly error: string | null
}

function defaultStorage(): BadgeStorageLike | null {
	try {
		if (typeof localStorage === 'undefined') return null
		return localStorage
	} catch {
		return null
	}
}

/**
 * Load the global profile. A missing entry is a fresh profile, not an error;
 * malformed entries fall back to empty so a broken profile can never block the
 * game or title screen.
 */
export function loadBrowserBadgeProfile(storage: BadgeStorageLike | null = defaultStorage()): BadgeProfileLoadResult {
	if (!storage) return { profile: emptyBadgeProfile(), unknownIds: [], error: '当前环境不提供本地成就档案。' }
	let raw: string | null
	try {
		raw = storage.getItem(BADGE_PROFILE_STORAGE_KEY)
	} catch {
		return { profile: emptyBadgeProfile(), unknownIds: [], error: '读取成就档案失败。' }
	}
	if (raw === null || raw.trim() === '') return { profile: emptyBadgeProfile(), unknownIds: [], error: null }
	const parsed = parseBadgeProfile(raw)
	if (!parsed.accepted) {
		return { profile: emptyBadgeProfile(), unknownIds: [], error: '成就档案版本或格式无效，已按空档案载入。' }
	}
	return { profile: parsed.profile, unknownIds: parsed.unknownIds, error: null }
}

/** Persist the global profile. Used by future unlock validators and tests. */
export function saveBrowserBadgeProfile(
	profile: BadgeProfile,
	storage: BadgeStorageLike | null = defaultStorage(),
): { ok: boolean; error: string | null } {
	if (!storage) return { ok: false, error: '当前环境不提供本地成就档案。' }
	try {
		storage.setItem(BADGE_PROFILE_STORAGE_KEY, JSON.stringify(serializeBadgeProfile(profile)))
		return { ok: true, error: null }
	} catch {
		return { ok: false, error: '保存成就档案失败。' }
	}
}
