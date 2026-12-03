/*
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Web music playback, 2026.
 *
 * Mirrors `com.watabou.noosa.audio.Music`: one looping player, switched by
 * `update()` when the level view changes. Selection itself lives in the pure
 * `music.ts`; this file only owns the element, volume and mute state.
 *
 * Like `audio.ts`, every failure mode is silent so headless environments and
 * autoplay-blocked pages keep running.
 */
import { MUSIC_VOLUME, musicFor, type MusicSceneLike } from './music'
import { readAudioMuted } from './audio'

function assetUrl(path: string): string {
	const base = import.meta.env.BASE_URL ?? '/'
	return `${base}assets/${path}`
}

export class GameMusic {
	private element: HTMLAudioElement | null = null
	private track: string | null = null
	private muted = readAudioMuted()

	get isMuted(): boolean {
		return this.muted
	}

	get currentTrack(): string | null {
		return this.track
	}

	setMuted(muted: boolean): void {
		this.muted = muted
		if (this.element) this.element.muted = muted
	}

	/** Switches to the track for this level view; a repeat scene is a no-op. */
	update(scene: MusicSceneLike | null | undefined): void {
		const decision = musicFor(scene)
		if (!decision) {
			this.stop()
			return
		}
		if (decision.track === this.track) return
		this.stop()
		this.track = decision.track
		if (typeof Audio === 'undefined') return
		try {
			const element = new Audio(assetUrl(decision.track))
			element.loop = decision.looping
			element.volume = MUSIC_VOLUME
			element.muted = this.muted
			element.preload = 'auto'
			this.element = element
			const started = element.play()
			// Autoplay stays blocked until the first gesture; the next level change
			// calls play() again and succeeds once the page has activation.
			if (started && typeof started.catch === 'function') started.catch(() => undefined)
		} catch {
			this.element = null
		}
	}

	stop(): void {
		const element = this.element
		this.element = null
		this.track = null
		if (!element) return
		try {
			element.pause()
			element.currentTime = 0
		} catch {
			// Ignore.
		}
	}

	/** Stops playback and forgets the track, e.g. when the stage unmounts. */
	reset(): void {
		this.stop()
	}
}