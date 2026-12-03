/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of `Lightning` (`effects/Lightning.java`). Each `Arc` draws two copies
 * of the `Effects.Type.LIGHTNING` frame (`effects.png` at 16,0,16x8), from the
 * start to a random midpoint (±4 px) and from there to the end; the midpoint is
 * re-rolled every frame, the whole effect lives 0.3 s, fades `life/DURATION`
 * and uses light blending.
 *
 * Arcs already exist in the engine event stream:
 * - `terrain {action:'lightning-zap', arcs:[{from,to}]}` — `WandOfLightning.fx`;
 * - `terrain {action:'flashbang', cell, targets}` — `FlashBangBomb.explode`;
 * - `terrain {action:'stone-shock', phase:'effect', cell, targets}` — StoneOfShock.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

export const LIGHTNING_MS = 300
/** `Effects.get(LIGHTNING)`: the second 16x8 frame of the first row. */
export const LIGHTNING_FRAME = Object.freeze({ sx: 16, sy: 0, w: 16, h: 8 })

export interface LightningArc {
  readonly from: number
  readonly to: number
}

export interface LightningSegment {
  readonly sx: number
  readonly sy: number
  readonly ex: number
  readonly ey: number
  readonly length: number
  readonly angle: number
}

function validCell(cell: unknown, scene: GameSceneVM): cell is number {
  return Number.isSafeInteger(cell) && (cell as number) >= 0 && (cell as number) < scene.width * scene.height
}

function readPair(value: unknown, scene: GameSceneVM): LightningArc | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const pair = value as { readonly from?: unknown; readonly to?: unknown }
  return validCell(pair.from, scene) && validCell(pair.to, scene) ? { from: pair.from, to: pair.to } : null
}

/** Every arc a single event asks the presentation layer to draw. */
export function collectLightningArcs(event: DomainEvent, scene: GameSceneVM): LightningArc[] {
  if (event.levelId !== scene.id) return []
  const data = event.data
  // `VaultSentry.act`: `new Lightning(sentry.center, target.destinationCenter)`
  // when either sprite is visible. The event carries both cell centres.
  if (event.type === 'damage' && data.action === 'vault-sentry-zap' && data.visible === true) {
    const arc = readPair({ from: event.from, to: event.to }, scene)
    return arc ? [arc] : []
  }
  if (event.type === 'terrain' && data.action === 'lightning-zap' && Array.isArray(data.arcs)) {
    return data.arcs.map(arc => readPair(arc, scene)).filter((arc): arc is LightningArc => arc !== null)
  }
  const from = event.type === 'terrain' && data.action === 'flashbang' ? data.cell
    : event.type === 'terrain' && data.action === 'stone-shock' && data.phase === 'effect' ? data.cell
      : undefined
  if (!validCell(from, scene) || !Array.isArray(data.targets)) return []
  return data.targets
    .filter((to): to is number => validCell(to, scene) && to !== from)
    .map(to => ({ from, to }))
}

function arcSeed(id: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Deterministic stand-in for upstream's per-frame `Random.Float(-4, +4)`. */
export function lightningJitter(seed: number, frame: number, axis: number): number {
  let value = Math.imul(seed ^ Math.imul(frame + 1, 0x9e3779b1), 0x85ebca6b) + axis * 0x165667b1
  value ^= value >>> 13
  value = Math.imul(value, 0xc2b2ae35)
  value ^= value >>> 16
  return ((value >>> 0) / 0x100000000) * 8 - 4
}

function segment(sx: number, sy: number, ex: number, ey: number): LightningSegment {
  return { sx, sy, ex, ey, length: Math.sqrt((ex - sx) ** 2 + (ey - sy) ** 2), angle: Math.atan2(ey - sy, ex - sx) }
}

/**
 * The two screen-space segments of one arc. `frame` re-rolls the midpoint like
 * upstream's `Arc.update()`; the jitter is in world px and scaled by `scale`.
 */
export function lightningSegments(
  arc: LightningArc, scene: GameSceneVM, ox: number, oy: number, size: number, scale: number,
  seed: number, frame: number,
): readonly [LightningSegment, LightningSegment] {
  const sx = ox + (arc.from % scene.width + 0.5) * size
  const sy = oy + (Math.floor(arc.from / scene.width) + 0.5) * size
  const ex = ox + (arc.to % scene.width + 0.5) * size
  const ey = oy + (Math.floor(arc.to / scene.width) + 0.5) * size
  const mx = (sx + ex) / 2 + lightningJitter(seed, frame, 0) * scale
  const my = (sy + ey) / 2 + lightningJitter(seed, frame, 1) * scale
  return [segment(sx, sy, mx, my), segment(mx, my, ex, ey)]
}

interface ActiveLightning {
  readonly id: string
  readonly arc: LightningArc
  readonly seed: number
  readonly start: number
}

export class LightningArcs {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private arcs: ActiveLightning[] = []

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.arcs = []
  }

  update(scene: GameSceneVM | null, events: readonly DomainEvent[], now: number, enabled: boolean): void {
    if (!enabled) {
      this.reset()
      this.sceneId = scene?.id ?? null
      for (const event of events) this.seen.add(event.id)
      return
    }
    if (!scene) { this.reset(); return }
    if (this.sceneId !== scene.id) {
      this.reset()
      this.sceneId = scene.id
      for (const event of events) this.seen.add(event.id)
      return
    }
    this.prune(now)
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      const seed = arcSeed(event.id)
      for (const [index, arc] of collectLightningArcs(event, scene).entries()) {
        this.arcs.push({ id: `${event.id}:${index}`, arc, seed: (seed + Math.imul(index, 0x9e3779b1)) >>> 0, start: now })
      }
    }
  }

  private prune(now: number): void {
    this.arcs = this.arcs.filter(arc => now - arc.start < LIGHTNING_MS)
  }

  active(now: number): boolean {
    this.prune(now)
    return this.arcs.length > 0
  }

  count(now: number): number {
    this.prune(now)
    return this.arcs.length
  }

  draw(
    ctx: CanvasRenderingContext2D, scene: GameSceneVM, ox: number, oy: number,
    size: number, scale: number, now: number, image: HTMLImageElement | undefined,
  ): void {
    if (!image) return
    const frame = Math.floor(now / 16)
    for (const active of this.arcs) {
      const age = now - active.start
      if (age < 0 || age >= LIGHTNING_MS) continue
      const alpha = 1 - age / LIGHTNING_MS
      for (const part of lightningSegments(active.arc, scene, ox, oy, size, scale, active.seed, frame)) {
        if (part.length <= 0) continue
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.translate(part.sx, part.sy)
        ctx.rotate(part.angle)
        ctx.globalAlpha = alpha
        ctx.drawImage(
          image, LIGHTNING_FRAME.sx, LIGHTNING_FRAME.sy, LIGHTNING_FRAME.w, LIGHTNING_FRAME.h,
          0, -LIGHTNING_FRAME.h / 2 * scale, part.length, LIGHTNING_FRAME.h * scale,
        )
        ctx.restore()
      }
    }
  }
}
