/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Ambient blob/visual emitters that live for as long as their owning effect:
 *
 *   WindParticle.Wind       Level.addVisuals: every hero-FOV chasm cell.
 *   FlowParticle.Flow       Level.addVisuals: water directly above a chasm.
 *   SpectralWallParticle    SkeletonKey.KeyWall: each wall cell.
 *   ChallengeParticle       ScrollOfChallenge.ChallengeArena.positions.
 *
 * Unlike `blob-effects`, these are not `HazardState`: they have no gameplay
 * lifetime and no damage. Everything here is a deterministic function of the
 * scene and the visual clock, so it neither reads nor advances gameplay RNG.
 */
import type { GameSceneVM } from './scene'
import {
  FLOW_INTERVAL_MS,
  FLOW_LIFESPAN_MS,
  SPECTRAL_INTERVAL_MS,
  SPECTRAL_LIFESPAN_MS,
  WIND_INTERVAL_MS,
  challengeSample,
  decorativeNoise,
  flowSample,
  spectralWallSample,
  windSample,
} from './decorative-particles'

interface Slot {
  readonly slot: number
  readonly age: number
}

/** Every emission of `interval` still alive at `now`, including its slot id. */
function activeSlots(now: number, interval: number, lifespan: number, offset: number): Slot[] {
  const slots: Slot[] = []
  const first = Math.max(0, Math.ceil((now - lifespan - offset) / interval))
  const last = Math.floor((now - offset) / interval)
  for (let slot = first; slot <= last; slot++) slots.push({ slot, age: now - (offset + slot * interval) })
  return slots
}

/** True when any ambient emitter is present; keeps the render loop alive. */
export function hasAmbientParticles(scene: GameSceneVM | null): boolean {
  if (!scene) return false
  return (scene.windCells?.length ?? 0) > 0
    || (scene.flowCells?.length ?? 0) > 0
    || (scene.spectralWalls?.length ?? 0) > 0
    || (scene.challengeArena?.length ?? 0) > 0
}

function windOffset(cell: number): number {
  return decorativeNoise(cell, 701) * WIND_INTERVAL_MS
}

/**
 * `Wind` pours at 2.5/s (400 ms). `WindParticle` has a random 1–2 s life and a
 * per-emission speed direction; the upstream static angle is seeded per cell so
 * the drift stays stable while the particle is alive.
 */
function drawWind(
  ctx: CanvasRenderingContext2D,
  scene: GameSceneVM,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  now: number,
): void {
  const unit = size / 16
  ctx.save()
  ctx.fillStyle = '#ffffff'
  for (const cell of scene.windCells ?? []) {
    const px = ox + (cell % scene.width) * size
    const py = oy + Math.floor(cell / scene.width) * size
    const offset = windOffset(cell)
    for (const { slot, age } of activeSlots(now, WIND_INTERVAL_MS, 2000, offset)) {
      if (age < 0) continue
      const sample = windSample(cell, slot, age)
      if (sample.alpha <= 0.01 || sample.w <= 0) continue
      ctx.globalAlpha = sample.alpha
      const side = Math.max(1, sample.w * scale)
      ctx.fillRect(Math.round(px + sample.x * unit - side / 2), Math.round(py + sample.y * unit - side / 2), Math.round(side), Math.round(side))
    }
  }
  ctx.restore()
}

/** `Flow` pours at 20/s from the tile's bottom edge, accelerating downward. */
function drawFlow(
  ctx: CanvasRenderingContext2D,
  scene: GameSceneVM,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  now: number,
): void {
  const unit = size / 16
  ctx.save()
  ctx.fillStyle = '#ffffff'
  for (const cell of scene.flowCells ?? []) {
    const px = ox + (cell % scene.width) * size
    const py = oy + Math.floor(cell / scene.width) * size
    const offset = decorativeNoise(cell, 702) * FLOW_INTERVAL_MS
    for (const { slot, age } of activeSlots(now, FLOW_INTERVAL_MS, FLOW_LIFESPAN_MS, offset)) {
      if (age < 0) continue
      const sample = flowSample(cell, slot, age)
      if (sample.alpha <= 0.01 || sample.w <= 0) continue
      ctx.globalAlpha = sample.alpha
      const side = Math.max(1, sample.w * scale)
      ctx.fillRect(Math.round(px + sample.x * unit - side / 2), Math.round(py + sample.y * unit), Math.max(1, Math.round(side)), Math.max(1, Math.round(side)))
    }
  }
  ctx.restore()
}

/**
 * `SpectralWallParticle` is emitted at 20/s for the whole 3 s wall lifetime; the
 * type depends on depth and each type snaps to a different pixel grid.
 */
function drawSpectralWalls(
  ctx: CanvasRenderingContext2D,
  scene: GameSceneVM,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  now: number,
): void {
  const unit = size / 16
  ctx.save()
  for (const cell of scene.spectralWalls ?? []) {
    const px = ox + (cell % scene.width) * size
    const py = oy + Math.floor(cell / scene.width) * size
    const offset = decorativeNoise(cell, 703) * SPECTRAL_INTERVAL_MS
    for (const { slot, age } of activeSlots(now, SPECTRAL_INTERVAL_MS, SPECTRAL_LIFESPAN_MS, offset)) {
      if (age < 0) continue
      const sample = spectralWallSample(scene.depth, cell, slot, age, cell, scene.width)
      if (sample.alpha <= 0.02 || sample.w <= 0) continue
      ctx.globalAlpha = sample.alpha
      ctx.fillStyle = sample.color
      const w = Math.max(1, sample.w * scale)
      const h = Math.max(1, sample.h * scale)
      ctx.fillRect(
        Math.round(px + sample.x * unit - w / 2),
        Math.round(py + sample.y * unit - h / 2),
        Math.round(w), Math.round(h),
      )
    }
  }
  ctx.restore()
}

/** `ChallengeArena.fx(true)`: every arena cell pours at 20/s while the buff holds. */
function drawChallengeArena(
  ctx: CanvasRenderingContext2D,
  scene: GameSceneVM,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  now: number,
): void {
  const unit = size / 16
  ctx.save()
  for (const cell of scene.challengeArena ?? []) {
    const px = ox + (cell % scene.width) * size
    const py = oy + Math.floor(cell / scene.width) * size
    const offset = decorativeNoise(cell, 704) * 50
    for (const { slot, age } of activeSlots(now, 50, 600, offset)) {
      if (age < 0) continue
      const sample = challengeSample(cell * 7 + 3, slot, age)
      if (sample.alpha <= 0.02 || sample.w <= 0) continue
      ctx.globalAlpha = sample.alpha
      ctx.fillStyle = sample.color
      const side = Math.max(1, sample.w * scale)
      ctx.fillRect(Math.round(px + sample.x * unit - side / 2), Math.round(py + sample.y * unit - side / 2), Math.round(side), Math.round(side))
    }
  }
  ctx.restore()
}

/**
 * Draw all ambient emitters. `now` is the visual clock in milliseconds and is
 * frozen by the caller when reduced motion is requested.
 */
export function drawAmbientParticles(
  ctx: CanvasRenderingContext2D,
  scene: GameSceneVM,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  now: number,
): void {
  drawWind(ctx, scene, ox, oy, size, scale, now)
  drawFlow(ctx, scene, ox, oy, size, scale, now)
  drawSpectralWalls(ctx, scene, ox, oy, size, scale, now)
  drawChallengeArena(ctx, scene, ox, oy, size, scale, now)
}
