/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of `PixelScene.shake` + `Camera.shake`:
 * - `PixelScene.shake(magnitude, duration)` scales the magnitude by
 *   `SPDSettings.screenShake()` (0..4, default 2 = "medium") and hands it to
 *   `Camera.main.shake`, which overwrites any shake in progress:
 *   `shakeMagX = shakeMagY = magnitude; shakeTime = shakeDuration = duration`.
 * - `Camera.update` subtracts `Game.elapsed`; while time remains it picks a new
 *   random offset in `[-mag, +mag]` for each axis and damps it by
 *   `shakeTime / shakeDuration`. When the time runs out both offsets are 0.
 * - Offsets are in world pixels (16 per tile) and applied to the camera scroll
 *   before the zoom matrix, so the whole world layer shakes while the UI
 *   camera (`GameScene.flash`, windows) stays still.
 *
 * Deviation: upstream draws these random offsets from the global `Random`
 * stream (`com.watabou.utils.Random`), so a shake would perturb the gameplay
 * RNG every frame. The port must stay deterministic and keeps presentation
 * randomness separate, so offsets come from a hash of the frame
 * index instead: same shape, same damping, no RNG consumption.
 *
 * Display-only: shakes arrive as event data (`shake: {magnitude, duration}`)
 * and never write authoritative state.
 */
import type { DomainEvent, JsonObject } from '../../game/contracts'
import type { GameSceneVM } from './scene'

/** `SPDSettings.screenShake()` default ("medium"). The port has no slider yet. */
export const SHAKE_MULTIPLIER = 2
/** One offset sample per upstream `Game.elapsed` frame (~60 fps). */
export const SHAKE_FRAME_MS = 1000 / 60

interface ActiveShake {
  readonly magnitude: number
  readonly duration: number
  readonly start: number
}

function shakeData(value: unknown): { readonly magnitude: number; readonly duration: number } | null {
  if (!value || typeof value !== 'object') return null
  const data = value as JsonObject
  const magnitude = data.magnitude
  const duration = data.duration
  if (typeof magnitude !== 'number' || typeof duration !== 'number') return null
  if (!(magnitude > 0) || !(duration > 0)) return null
  return { magnitude, duration }
}

/** Deterministic per-frame noise in [-1, 1], replacing upstream `Random.Float`. */
function noise(frame: number, axis: number): number {
  let x = Math.imul(frame, 0x9e3779b1) ^ Math.imul(axis + 1, 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  x ^= x >>> 16
  return ((x >>> 0) / 0xffffffff) * 2 - 1
}

/**
 * `Camera.shake` offset at `now`, already scaled by the settings multiplier.
 * Pure so the damping curve can be tested without a canvas.
 */
export function shakeOffset(
  shake: { readonly magnitude: number; readonly duration: number },
  start: number,
  now: number,
): { readonly x: number; readonly y: number } {
  const durationMs = shake.duration * 1000
  const remaining = 1 - (now - start) / durationMs
  if (remaining <= 0) return { x: 0, y: 0 }
  const damping = remaining
  const frame = Math.floor(Math.max(0, now - start) / SHAKE_FRAME_MS)
  const magnitude = shake.magnitude * SHAKE_MULTIPLIER
  return { x: noise(frame, 0) * magnitude * damping, y: noise(frame, 1) * magnitude * damping }
}

export class ScreenShake {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private current: ActiveShake | null = null

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.current = null
  }

  update(scene: GameSceneVM | null, events: readonly DomainEvent[], now: number, enabled: boolean): void {
    if (!enabled) {
      this.reset()
      this.sceneId = scene?.id ?? null
      for (const event of events) this.seen.add(event.id)
      return
    }
    if (!scene) {
      this.reset()
      return
    }
    if (this.sceneId !== scene.id) {
      this.reset()
      this.sceneId = scene.id
      for (const event of events) this.seen.add(event.id)
      return
    }
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      if (event.levelId !== scene.id) continue
      const shake = shakeData(event.data.shake)
      if (!shake) continue
      // `Camera.shake` replaces the running shake rather than stacking.
      this.current = { magnitude: shake.magnitude, duration: shake.duration, start: now }
    }
  }

  /** World-pixel camera offset, multiplied by the canvas scale by the caller. */
  offset(now: number): { readonly x: number; readonly y: number } {
    if (!this.current) return { x: 0, y: 0 }
    return shakeOffset(this.current, this.current.start, now)
  }

  active(now: number): boolean {
    if (!this.current) return false
    return now - this.current.start < this.current.duration * 1000
  }
}