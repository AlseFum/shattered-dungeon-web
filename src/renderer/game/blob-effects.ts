/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Blob presentation for toxic/paralytic/confusion/corrosive gas, electricity,
 * fire and webs.
 *
 * Upstream sources:
 * - effects/BlobEmitter.java: each visible blob cell emits particles over time.
 * - actors/blobs/ToxicGas.java: `pour(Speck.TOXIC, 0.4f)`.
 * - ParalyticGas/ConfusionGas/CorrosiveGas: Speck presets at 0.4/s.
 * - Electricity: SparkParticle.
 * - Web: WebParticle (three 0xCCCCCC strands per emission).
 * - Fire: FlameParticle (0xEE7722, 0.6s lifespan, gravity -80, additive).
 * - effects/Speck.java: STEAM frame 13 in specks.png; gas alpha is
 *   sqrt(min(p,1-p)*0.5), scale 1+p; hardlight tint per preset.
 *
 * Everything here is display-only. Particle offsets come from a hash of the
 * hazard kind/cell/index and the visual clock, never gameplay RNG, and no
 * world state is read or written beyond the projected scene.
 */
import type { GameSceneVM } from './scene'
import { sacrificialIntervalMs, sacrificialSample, snowSample, webSample, SNOW_INTERVAL_MS, SNOW_LIFESPAN_MS, WEB_INTERVAL_MS, WEB_LIFESPAN_MS, WEB_STRANDS } from './decorative-particles'

const SPECK_SIZE = 7
const STEAM_FRAME = 13
const TILE_WORLD_PX = 16

import type { HazardKind } from '../../game/contracts'

interface GasPreset {
  readonly color: string
  /** Speck gas particles drift up slightly (STEAM: 10–15 world px/s). */
  readonly rise: number
  readonly count: number
  readonly opacity: number
}

const GAS: Readonly<Record<string, GasPreset>> = Object.freeze({
  'toxic-gas': { color: '#50ff60', rise: 0.10, count: 4, opacity: 1 },
  'paralytic-gas': { color: '#ffff66', rise: 0.06, count: 4, opacity: 1 },
  'confusion-gas': { color: '#d08cff', rise: 0.08, count: 5, opacity: 1.25 },
  'corrosive-gas': { color: '#b9b18a', rise: 0.08, count: 4, opacity: 1 },
  // SmokeScreen.pour(Speck.SMOKE, 0.1f): thick dark-grey smoke.
  'smoke-screen': { color: '#8f9196', rise: 0.12, count: 6, opacity: 1.35 },
  // StormCloud.pour(Speck.STORM, 0.4f): pale condensed vapour.
  'storm-cloud': { color: '#b9d8ee', rise: 0.04, count: 4, opacity: 1 },
  // Blizzard.pour(Speck.BLIZZARD, 0.4f) / Inferno.pour(Speck.INFERNO, 0.4f).
  blizzard: { color: '#bfefff', rise: 0.07, count: 5, opacity: 1.15 },
  inferno: { color: '#ff6a1e', rise: 0.10, count: 5, opacity: 1.2 },
})

const tintCache = new Map<string, HTMLCanvasElement>()

/** Tint one 7x7 STEAM speck with `color` while keeping its alpha mask. */
function tintedSpeck(specks: HTMLImageElement, color: string): HTMLCanvasElement | null {
  const cached = tintCache.get(color)
  if (cached) return cached
  if (typeof document === 'undefined' || specks.width < (STEAM_FRAME + 1) * SPECK_SIZE) return null
  const canvas = document.createElement('canvas')
  canvas.width = SPECK_SIZE
  canvas.height = SPECK_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(specks, STEAM_FRAME * SPECK_SIZE, 0, SPECK_SIZE, SPECK_SIZE, 0, 0, SPECK_SIZE, SPECK_SIZE)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, SPECK_SIZE, SPECK_SIZE)
  tintCache.set(color, canvas)
  return canvas
}

/** Stable [0,1) hash for display-only particle jitter. */
function noise(a: number, b: number, c: number, d = 0): number {
  let value = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b)
  value = Math.imul(value ^ b, 0xc2b2ae35)
  value = Math.imul(value ^ c, 0x27d4eb2f)
  value = Math.imul(value ^ d, 0x165667b1)
  value ^= value >>> 15
  return (value >>> 0) / 4294967296
}

function cellOf(cell: number, width: number): { x: number; y: number } {
  return { x: cell % width, y: Math.floor(cell / width) }
}

function hashKind(kind: HazardKind): number {
  let value = 0
  for (let index = 0; index < kind.length; index++) value = (Math.imul(value, 31) + kind.charCodeAt(index)) | 0
  return value
}

function drawGas(
  ctx: CanvasRenderingContext2D,
  kind: HazardKind,
  cell: number,
  width: number,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  time: number,
  specks: HTMLImageElement | undefined,
  intensity: number,
): void {
  const preset = GAS[kind]
  if (!preset) return
  const { x: cellX, y: cellY } = cellOf(cell, width)
  const px = ox + cellX * size
  const py = oy + cellY * size
  const speck = specks ? tintedSpeck(specks, preset.color) : null
  const kindSeed = hashKind(kind)
  // Upstream pours 0.4 particles/s per cell with a 1–3s life (one or two alive
  // at once). The Web draws a few more so a five-cell cloud still reads as gas.
  const density = Math.max(0.55, Math.min(2, Math.sqrt(Math.max(1, intensity) / 100)))
  for (let index = 0; index < Math.max(2, Math.round(preset.count * density)); index++) {
    const life = 1.2 + noise(kindSeed, cell, index, 1) * 1.8
    const phase = (time / life + noise(kindSeed, cell, index, 2)) % 1
    const alpha = Math.min(1, Math.sqrt(Math.min(phase, 1 - phase) * 0.5) * (0.55 + noise(kindSeed, cell, index, 3) * 0.45) * preset.opacity * Math.min(1.25, density))
    if (alpha <= 0.01) continue
    const rise = preset.rise * phase * life
    const jitterX = (noise(kindSeed, cell, index, 4) - 0.5) * 0.55
    const jitterY = (noise(kindSeed, cell, index, 5) - 0.5) * 0.55
    const x = px + size * (0.5 + jitterX) + size * (0.12 * Math.sin(time * 0.7 + index + cell))
    const y = py + size * (0.5 + jitterY) - size * rise
    const side = SPECK_SIZE * scale * (1 + phase) * 0.95
    const angle = noise(kindSeed, cell, index, 6) * Math.PI * 2 + time * 0.5
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(x, y)
    ctx.rotate(angle)
    if (speck) ctx.drawImage(speck, -side / 2, -side / 2, side, side)
    else {
      ctx.fillStyle = preset.color
      ctx.fillRect(-side / 2, -side / 2, side, side)
    }
    ctx.restore()
  }
}

function drawFire(
  ctx: CanvasRenderingContext2D,
  cell: number,
  width: number,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  time: number,
  intensity: number,
): void {
  const { x: cellX, y: cellY } = cellOf(cell, width)
  const px = ox + cellX * size
  const py = oy + cellY * size
  // Soft additive glow replaces a hard per-cell rectangle.
  const glow = ctx.createRadialGradient(px + size * 0.5, py + size * 0.82, 0, px + size * 0.5, py + size * 0.82, size * 0.62)
  glow.addColorStop(0, `rgba(255,120,30,${Math.min(0.32, 0.12 + intensity * 0.02).toFixed(3)})`)
  glow.addColorStop(1, 'rgba(255,120,30,0)')
  ctx.fillStyle = glow
  ctx.fillRect(px, py, size, size)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const flameCount = Math.max(3, Math.min(9, Math.round(4 + intensity)))
  for (let index = 0; index < flameCount; index++) {
    // FlameParticle: 0.6s lifespan, 4px source size, rises with -80px/s².
    const life = 0.45 + noise(11, cell, index, 7) * 0.35
    const phase = (time / life + noise(11, cell, index, 8)) % 1
    const alpha = Math.sqrt(Math.min(phase, 1 - phase) * 0.5)
    if (alpha <= 0.01) continue
    const age = phase * life
    const x = px + size * (0.5 + (noise(11, cell, index, 9) - 0.5) * 0.5)
    const y = py + size * (0.95 - (0.5 * 80 * age * age) / TILE_WORLD_PX) - size * 0.12
    const side = Math.max(1, 4 * scale * (1 - phase * 0.75))
    const warm = Math.round(220 + 35 * (1 - phase))
    ctx.globalAlpha = alpha * 0.9
    ctx.fillStyle = `rgb(${warm},${Math.round(95 + 70 * (1 - phase))},30)`
    ctx.fillRect(Math.round(x - side / 2), Math.round(y - side / 2), Math.round(side), Math.round(side))
  }
  ctx.restore()
}

function drawElectricity(
  ctx: CanvasRenderingContext2D,
  cell: number,
  width: number,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  time: number,
  energySource?: number,
): void {
  const { x: cellX, y: cellY } = cellOf(cell, width)
  const px = ox + cellX * size
  const py = oy + cellY * size
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = '#fff7b0'
  if (energySource !== undefined) {
    // `PylonEnergy.DIRECTED_SPARKS`: 12.5 emissions/s per cell, each spark
    // attracted toward the Pylon/DM-300 at 48 world px/s and shrinking.
    const unit = size / TILE_WORLD_PX
    for (let index = 0; index < 3; index++) {
      const spark = directedSparkSample(cell, energySource, width, time, index)
      if (spark === null) continue
      const side = Math.max(1, spark.size * scale)
      ctx.globalAlpha = spark.alpha
      ctx.fillRect(
        Math.round(px + size / 2 + spark.dx * unit - side / 2),
        Math.round(py + size / 2 + spark.dy * unit - side / 2),
        Math.round(side), Math.round(side),
      )
    }
    ctx.restore()
    return
  }
  for (let index = 0; index < 3; index++) {
    const life = 0.18 + noise(17, cell, index, 9) * 0.35
    const phase = (time / life + noise(17, cell, index, 10)) % 1
    const alpha = Math.sin(phase * Math.PI)
    if (alpha <= 0.05) continue
    const side = Math.max(1, 2 * scale)
    const x = px + size * (0.15 + noise(17, cell, index, 11) * 0.7)
    const y = py + size * (0.15 + noise(17, cell, index, 12) * 0.7)
    ctx.globalAlpha = alpha
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(side), Math.round(side * 2))
  }
  ctx.restore()
}

export interface DirectedSparkSample {
  /** Offset from the cell centre in world px. */
  readonly dx: number
  readonly dy: number
  readonly size: number
  readonly alpha: number
  /** Attraction velocity toward the source in world px/s. */
  readonly vx: number
  readonly vy: number
}

/**
 * One `SparkParticle.resetAttracting(x, y, energySourceSprite)`:
 * `Random.Float(360) > dist` gates the emission (`dist` is Chebyshev world-px
 * distance minus 40, clamped to 0..320), lifespan is 0.2..0.35 s, the initial
 * position is `speed/8` opposite the source, and the particle travels toward
 * the source at 48 world px/s while shrinking from 5 px.
 */
export function directedSparkSample(
  cell: number, source: number, width: number, time: number, index: number,
): DirectedSparkSample | null {
  const cx = cell % width
  const cy = Math.floor(cell / width)
  const sx = source % width
  const sy = Math.floor(source / width)
  const dx = (sx - cx) * TILE_WORLD_PX
  const dy = (sy - cy) * TILE_WORLD_PX
  const dist = Math.min(320, Math.max(0, Math.max(Math.abs(dx), Math.abs(dy)) - 40))
  if (noise(23, cell, index, 1) * 360 <= dist) return null
  const life = 0.2 + noise(23, cell, index, 2) * 0.15
  const phase = (time / life + noise(23, cell, index, 3)) % 1
  if (phase >= 1) return null
  const length = Math.max(1, Math.hypot(dx, dy))
  const speedX = dx / length * 48
  const speedY = dy / length * 48
  return {
    dx: (noise(23, cell, index, 4) - 0.5) * TILE_WORLD_PX - speedX / 8 + speedX * phase * life,
    dy: (noise(23, cell, index, 5) - 0.5) * TILE_WORLD_PX - speedY / 8 + speedY * phase * life,
    size: 5 * (1 - phase),
    alpha: 1,
    vx: speedX,
    vy: speedY,
  }
}

function emissionAges(now: number, interval: number, lifespan: number, offset: number): { slot: number; age: number }[] {
  const ages: { slot: number; age: number }[] = []
  const first = Math.max(0, Math.ceil((now - lifespan - offset) / interval))
  const last = Math.floor((now - offset) / interval)
  for (let slot = first; slot <= last; slot++) ages.push({ slot, age: now - (offset + slot * interval) })
  return ages
}

function drawWeb(
  ctx: CanvasRenderingContext2D,
  cell: number,
  width: number,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  time: number,
): void {
  const { x: cellX, y: cellY } = cellOf(cell, width)
  const px = ox + cellX * size
  const py = oy + cellY * size
  const unit = size / TILE_WORLD_PX
  const now = time * 1000
  const offset = noise(23, cell, 0, 1) * WEB_INTERVAL_MS
  ctx.save()
  ctx.fillStyle = '#cccccc'
  for (const { slot, age } of emissionAges(now, WEB_INTERVAL_MS, WEB_LIFESPAN_MS, offset)) {
    if (age < 0) continue
    for (let strand = 0; strand < WEB_STRANDS; strand++) {
      const sample = webSample(cell * 31 + 7, slot * WEB_STRANDS + strand, age)
      if (sample.alpha <= 0.02) continue
      ctx.globalAlpha = sample.alpha
      ctx.save()
      ctx.translate(px + sample.x * unit, py + sample.y * unit)
      ctx.rotate(sample.angle ?? 0)
      ctx.fillRect((-sample.w * scale) / 2, (-sample.h * scale) / 2, Math.max(1, sample.w * scale), sample.h * scale)
      ctx.restore()
    }
  }
  ctx.restore()
}

function drawFreezing(
  ctx: CanvasRenderingContext2D,
  cell: number,
  width: number,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  time: number,
): void {
  const { x: cellX, y: cellY } = cellOf(cell, width)
  const px = ox + cellX * size
  const py = oy + cellY * size
  const unit = size / TILE_WORLD_PX
  const now = time * 1000
  const offset = noise(31, cell, 0, 1) * SNOW_INTERVAL_MS
  ctx.save()
  ctx.fillStyle = '#ffffff'
  for (const { slot, age } of emissionAges(now, SNOW_INTERVAL_MS, SNOW_LIFESPAN_MS, offset)) {
    if (age < 0) continue
    const sample = snowSample(cell * 17 + 3, slot, age)
    if (sample.alpha <= 0.02) continue
    ctx.globalAlpha = Math.min(1, sample.alpha)
    ctx.fillRect(
      Math.round(px + sample.x * unit),
      Math.round(py + sample.y * unit),
      Math.max(1, Math.round(sample.w * scale)),
      Math.max(1, Math.round(sample.h * scale)),
    )
  }
  // A faint cold bloom, no hard cell rectangle.
  const glow = ctx.createRadialGradient(px + size / 2, py + size / 2, 0, px + size / 2, py + size / 2, size * 0.55)
  glow.addColorStop(0, 'rgba(150,220,255,0.12)')
  glow.addColorStop(1, 'rgba(150,220,255,0)')
  ctx.fillStyle = glow
  ctx.fillRect(px, py, size, size)
  ctx.restore()
}

function drawSacrificial(
  ctx: CanvasRenderingContext2D,
  cell: number,
  width: number,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  time: number,
  volume: number,
  depth: number,
  cellIndex: number,
): void {
  const { x: cellX, y: cellY } = cellOf(cell, width)
  const px = ox + cellX * size
  const py = oy + cellY * size
  const unit = size / TILE_WORLD_PX
  const now = time * 1000
  const interval = sacrificialIntervalMs(volume, depth)
  const offset = noise(41, cell, cellIndex, 2) * interval
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = '#4488ee'
  for (const { slot, age } of emissionAges(now, interval, 600, offset)) {
    if (age < 0) continue
    const sample = sacrificialSample(cell * 13 + cellIndex, slot, age)
    if (sample.alpha <= 0.02) continue
    ctx.globalAlpha = sample.alpha
    ctx.fillRect(
      Math.round(px + sample.x * unit - (sample.w * scale) / 2),
      Math.round(py + sample.y * unit - (sample.h * scale) / 2),
      Math.max(1, Math.round(sample.w * scale)),
      Math.max(1, Math.round(sample.h * scale)),
    )
  }
  ctx.restore()
}

export function hasBlobAnimation(scene: GameSceneVM | null): boolean {
  return (scene?.hazards?.length ?? 0) > 0
}

/**
 * Draw the projected hazard cells. `now` is the visual clock in milliseconds;
 * callers freeze it when reduced motion is requested.
 */
export function drawBlobHazards(
  ctx: CanvasRenderingContext2D,
  scene: GameSceneVM,
  ox: number,
  oy: number,
  size: number,
  scale: number,
  now: number,
  specks: HTMLImageElement | undefined,
): void {
  const time = now / 1000
  for (const hazard of scene.hazards ?? []) {
    hazard.cells.forEach((cell, index) => {
      const intensity = hazard.intensity?.[index] ?? (hazard.kind === 'fire' ? 5 : hazard.kind === 'freezing' ? 10 : 100)
      switch (hazard.kind) {
        case 'fire':
          drawFire(ctx, cell, scene.width, ox, oy, size, scale, time, intensity)
          break
        case 'sacrificial-fire':
          drawSacrificial(ctx, cell, scene.width, ox, oy, size, scale, time, hazard.cells.length, scene.depth, index)
          break
        case 'electricity':
          drawElectricity(ctx, cell, scene.width, ox, oy, size, scale, time,
            scene.energyCells?.includes(cell) ? scene.energySource : undefined)
          break
        case 'web':
          drawWeb(ctx, cell, scene.width, ox, oy, size, scale, time)
          break
        case 'freezing':
          drawFreezing(ctx, cell, scene.width, ox, oy, size, scale, time)
          break
        default:
          drawGas(ctx, hazard.kind, cell, scene.width, ox, oy, size, scale, time, specks, intensity)
      }
    })
  }
}
