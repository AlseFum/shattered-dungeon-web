/*
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. UI click sounds, 2026.
 *
 * Upstream every button class calls `Sample.INSTANCE.play(Assets.Sounds.CLICK)`
 * from `onPointerDown`, i.e. before the action runs:
 * - `StyledButton.java:105`, `IconButton.java:56`, `ItemButton.java:48`,
 *   `TalentButton.java:229`, `MenuPane.java:314/398`, `BuffIndicator.java:392`
 *   use the defaults (volume 1, pitch 1);
 * - `InventorySlot.java:122`, `BadgesList.java:122`, `BadgesGrid.java:141`,
 *   `WndTabbed.java:201`, `WndRanking.java:577/629` pass `0.7f, 0.7f, 1.2f`.
 * Quick slots are `Button` subclasses with no pointer-down sound, so they stay
 * silent (`data-ui-click="none"`).
 *
 * Presentation only: this module never touches game state, and a missing audio
 * channel makes it a no-op.
 */
import { gameAudio } from './audio'
import type { SoundCue } from './audio-cues'

/** Which of the two upstream CLICK variants a control uses. */
export type UiClickKind = 'default' | 'slot'

/** The cue for a control press, exactly as `Sample.play` receives it upstream. */
export function uiClickCue(kind: UiClickKind): SoundCue {
	return kind === 'slot' ? { name: 'click', volume: 0.7, pitch: 1.2 } : { name: 'click' }
}

let sink: (cue: SoundCue) => void = cue => gameAudio.play(cue)

/** Replaces the channel (tests) or restores the shared one with `null`. */
export function setUiSoundSink(next: ((cue: SoundCue) => void) | null): void {
	sink = next ?? (cue => gameAudio.play(cue))
}

export function playUiClick(kind: UiClickKind = 'default'): void {
	sink(uiClickCue(kind))
}