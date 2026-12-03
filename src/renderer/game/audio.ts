/*
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Web audio playback, 2026.
 *
 * Presentation only: plays the cues `audio-cues.ts` projects from the event
 * stream. Nothing here reads or writes authoritative state, and every failure
 * mode is silent so headless/无 AudioContext environments keep working.
 */
import type { ActorId, DomainEvent } from '../../game/contracts'
import { SOUND_FILES, audioCuesFor, type SoundCue, type SoundName } from './audio-cues'

/** Upstream retriggers a sound freely; we cap overlap per cue to avoid clipping. */
const MAX_VOICES = 3
/** Bound on remembered event ids, matching the effect modules' de-dupe window. */
const SEEN_LIMIT = 512
const MUTE_KEY = 'sd:audio'

function assetUrl(path: string): string {
	const base = import.meta.env.BASE_URL ?? '/'
	return `${base}assets/${path}`
}

export class GameAudio {
	private readonly voices = new Map<SoundName, HTMLAudioElement[]>()
	private nextVoice = new Map<SoundName, number>()
	private readonly seen: string[] = []
	private readonly seenSet = new Set<string>()
	private muted = readMuted()
	private gain = 1

	get isMuted(): boolean {
		return this.muted
	}

	/** `Sample.INSTANCE.volume(SFXVol * SFXVol / 100)`, 0..1 (`ShatteredPixelDungeon.java:68`). */
	setVolume(gain: number): void {
		this.gain = Math.min(1, Math.max(0, gain))
	}

	setMuted(muted: boolean): void {
		this.muted = muted
		if (muted) this.stopAll()
		try {
			localStorage.setItem(MUTE_KEY, muted ? 'off' : 'on')
		} catch {
			// Storage can be unavailable (private mode); the in-memory flag still holds.
		}
	}

	/** Clears de-dupe state, e.g. when a new level view replaces the scene. */
	reset(): void {
		this.seen.length = 0
		this.seenSet.clear()
		this.stopAll()
	}

	/**
	 * Plays the cues for every event not seen yet; already-seen ids are skipped.
	 * `typeIdOf` supplies the mob type id used by the per-sprite sound tables.
	 */
	update(events: readonly DomainEvent[], heroId: ActorId | null, typeIdOf?: (id: ActorId | null) => string | undefined): void {
		for (const event of events) {
			if (this.seenSet.has(event.id)) continue
			this.remember(event.id)
			for (const cue of audioCuesFor(event, heroId, typeIdOf)) this.play(cue)
		}
	}

	play(cue: SoundCue): void {
		if (this.muted || typeof Audio === 'undefined') return
		const { name } = cue
		const pool = this.pool(name)
		if (pool.length === 0) return
		const index = this.nextVoice.get(name) ?? 0
		this.nextVoice.set(name, (index + 1) % pool.length)
		const voice = pool[index]
		if (!voice) return
		try {
			// `Sample.INSTANCE.play(id, volume, volume, pitch)`: libgdx resamples, so a
			// pitch shift also changes speed. `preservesPitch = false` matches that.
			voice.volume = this.gain * Math.min(1, Math.max(0, cue.volume ?? 1))
			voice.playbackRate = Math.min(4, Math.max(0.25, cue.pitch ?? 1))
			if (typeof voice.preservesPitch === 'boolean') voice.preservesPitch = false
			voice.currentTime = 0
			const started = voice.play()
			// Autoplay rejection before the first user gesture is expected; the cue
			// is simply dropped rather than throwing into the render loop.
			if (started && typeof started.catch === 'function') started.catch(() => undefined)
		} catch {
			// Ignore: audio is never allowed to break drawing.
		}
	}

	stopAll(): void {
		for (const pool of this.voices.values()) {
			for (const voice of pool) {
				try {
					voice.pause()
					voice.currentTime = 0
				} catch {
					// Ignore.
				}
			}
		}
	}

	private pool(name: SoundName): HTMLAudioElement[] {
		const existing = this.voices.get(name)
		if (existing) return existing
		const pool: HTMLAudioElement[] = []
		for (let i = 0; i < MAX_VOICES; i++) {
			const voice = new Audio(assetUrl(SOUND_FILES[name]))
			voice.preload = 'auto'
			pool.push(voice)
		}
		this.voices.set(name, pool)
		return pool
	}

	private remember(id: string): void {
		this.seen.push(id)
		this.seenSet.add(id)
		if (this.seen.length > SEEN_LIMIT) {
			const dropped = this.seen.shift()
			if (dropped !== undefined) this.seenSet.delete(dropped)
		}
	}
}

function readMuted(): boolean {
	try {
		return localStorage.getItem(MUTE_KEY) === 'off'
	} catch {
		return false
	}
}

/** Shared with `music-player.ts` so one settings toggle silences both. */
export function readAudioMuted(): boolean {
	return readMuted()
}

/**
 * The app-wide `Sample.INSTANCE`: one channel so the settings' SFX mute/volume
 * cover gameplay cues and UI clicks alike (`ShatteredPixelDungeon.java:67-68`).
 */
export const gameAudio = new GameAudio()
