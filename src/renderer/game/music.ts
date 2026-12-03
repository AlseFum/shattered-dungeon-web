/*
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Web background music selection, 2026.
 *
 * Presentation only. Upstream picks a level's track list in
 * `levels/{Sewer,Prison,Caves,City,Halls}Level.java#playLevelMusic` and lets
 * `Music.playTracks` roll `Random.Float()` per track. That roll uses the global
 * gameplay RNG, which a port must not consume from the render layer, so the
 * same per-track chances are applied to a deterministic hash of the level id
 * instead: the distribution matches upstream, the world stays reproducible.
 *
 * Boss levels (`SewerBossLevel` .. `HallsBossLevel`) override the list with the
 * looping `*_boss` track and switch to `*_boss_finale` while
 * `BossHealthBar.isBleeding()` holds, which each boss level sets once its boss
 * drops to half HP or enters its last phase.
 *
 * Not ported here: the tense variants (`*_tense`, keyed on quest/amulet state)
 * and the title/victory themes (`theme_*`), which belong to those screens.
 */

export type MusicRegion = 'sewer' | 'prison' | 'caves' | 'city' | 'halls'

/** `WndSettings` default music slider position (6/10) on the game's own scale. */
export const MUSIC_VOLUME = 0.6

interface TrackList {
	readonly tracks: readonly string[]
	readonly chances: readonly number[]
}

function tracks(region: MusicRegion): TrackList {
	// Same 6-slot list and chances for every region, e.g. `SEWER_TRACK_LIST`.
	const base = `music/${region}`
	return Object.freeze({
		tracks: Object.freeze([`${base}_1.ogg`, `${base}_2.ogg`, `${base}_2.ogg`, `${base}_1.ogg`, `${base}_3.ogg`, `${base}_3.ogg`]),
		chances: Object.freeze([1, 1, 0.5, 0.25, 1, 0.5]),
	})
}

export const MUSIC_TRACK_LISTS: Readonly<Record<MusicRegion, TrackList>> = Object.freeze({
	sewer: tracks('sewer'),
	prison: tracks('prison'),
	caves: tracks('caves'),
	city: tracks('city'),
	halls: tracks('halls'),
})

/** `SewerBossLevel`/`PrisonBossLevel`/`CavesBossLevel`/`CityBossLevel`/`HallsBossLevel`. */
export const BOSS_TRACKS: Readonly<Record<MusicRegion, { readonly boss: string; readonly finale: string }>> = Object.freeze({
	sewer: { boss: 'music/sewers_boss.ogg', finale: 'music/sewers_boss.ogg' },
	prison: { boss: 'music/prison_boss.ogg', finale: 'music/prison_boss.ogg' },
	caves: { boss: 'music/caves_boss.ogg', finale: 'music/caves_boss_finale.ogg' },
	city: { boss: 'music/city_boss.ogg', finale: 'music/city_boss_finale.ogg' },
	halls: { boss: 'music/halls_boss.ogg', finale: 'music/halls_boss_finale.ogg' },
})

/** Boss sprites whose `BossHealthBar.assignBoss` turns on the finale track. */
const BOSS_SPRITES: ReadonlySet<string> = new Set([
	'mob:goo', 'mob:tengu', 'mob:dm300', 'mob:dwarf-king', 'mob:yog',
])

export interface MusicSceneLike {
	readonly id: string
	readonly depth: number
	readonly tileset?: MusicRegion
	readonly actors: readonly { readonly sprite: string; readonly hp: number; readonly ht: number }[]
}

export interface MusicDecision {
	readonly track: string
	readonly looping: boolean
}

/** `Dungeon.depth` 5/10/15/20/25 are the five boss levels; `% 5 === 0` covers them. */
function isBossDepth(depth: number): boolean {
	return depth > 0 && depth % 5 === 0
}

function regionForDepth(depth: number): MusicRegion {
	if (depth <= 5) return 'sewer'
	if (depth <= 10) return 'prison'
	if (depth <= 15) return 'caves'
	if (depth <= 20) return 'city'
	return 'halls'
}

/** FNV-1a over the level id; the id already includes the run seed and depth. */
function hash(text: string): number {
	let value = 0x811c9dc5
	for (let i = 0; i < text.length; i++) {
		value ^= text.charCodeAt(i)
		value = Math.imul(value, 0x01000193) >>> 0
	}
	return value >>> 0
}

/**
 * `Music.playTracks` keeps every track whose `Random.Float() < chance` in list
 * order and plays the queue in order, re-rolling when it wraps. We loop one
 * track per level instead, so the queue collapses into a weighted pick: each
 * entry contributes its chance, duplicates accumulate (e.g. `_2` gets
 * `1 + 0.5 = 1.5` of the 4.25 total in every region list).
 */
export function pickTrack(list: TrackList, seed: string): string {
	const total = list.chances.reduce((sum, chance) => sum + chance, 0)
	if (total <= 0) return list.tracks[0] ?? ''
	const roll = (hash(seed) / 0x100000000) * total
	let acc = 0
	for (let i = 0; i < list.tracks.length; i++) {
		acc += list.chances[i] ?? 0
		if (roll < acc) return list.tracks[i] ?? ''
	}
	return list.tracks[list.tracks.length - 1] ?? ''
}

/** The looping track a level view should play, or `null` for a hero-less scene. */
export function musicFor(scene: MusicSceneLike | null | undefined): MusicDecision | null {
	if (!scene) return null
	const region = scene.tileset ?? regionForDepth(scene.depth)
	if (isBossDepth(scene.depth)) {
		const boss = BOSS_TRACKS[region]
		const bleeding = scene.actors.some(actor => BOSS_SPRITES.has(actor.sprite) && actor.ht > 0 && actor.hp * 2 <= actor.ht)
		return { track: bleeding ? boss.finale : boss.boss, looping: true }
	}
	return { track: pickTrack(MUSIC_TRACK_LISTS[region], scene.id), looping: true }
}