/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of `Beam.DeathRay` (`Beam.java:55-57`): the wand's `fx` draws a
 * 0.5-second ray from the caster's sprite centre to
 * `DungeonTilemap.raisedTileCenterToWorld(path[min(dist, distance())])`
 * (`WandOfDisintegration.java:147-153`). `Beam.update` fades alpha and the
 * y-scale by `p = timeLeft/duration`; the image is 16x8 (`Effects.java:62`,
 * frame at 16,16) and `draw()` uses light blending.
 *
 * `terrain {action:'disintegration'}` already carries the exact affected path
 * in `data.cells`, whose last entry is that endpoint.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

export const DEATH_RAY_MS = 500
/** `Effects.get(DEATH_RAY)` frame in effects.png. */
export const DEATH_RAY_FRAME = Object.freeze({ sx: 16, sy: 16, w: 16, h: 8 })

export interface DeathRayGeometry {
  readonly sx: number
  readonly sy: number
  readonly ex: number
  readonly ey: number
  readonly length: number
  readonly angle: number
}

/** `sprite.center()` → `raisedTileCenterToWorld`; x/y are canvas coordinates. */
export function deathRayGeometry(
  from: number, to: number, width: number, ox: number, oy: number, size: number,
): DeathRayGeometry {
  const sx = ox + (from % width + 0.5) * size
  const sy = oy + (Math.floor(from / width) + 0.5) * size
  const ex = ox + (to % width + 0.5) * size
  // DungeonTilemap.raisedTileCenterToWorld: (row + 0.1) * SIZE.
  const ey = oy + (Math.floor(to / width) + 0.1) * size
  const length = Math.sqrt((ex - sx) ** 2 + (ey - sy) ** 2)
  return { sx, sy, ex, ey, length, angle: Math.atan2(ey - sy, ex - sx) }
}

interface DeathRay {
  readonly id: string
  readonly from: number
  readonly to: number
  readonly start: number
}

export class DeathRayEffects {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private rays: DeathRay[] = []

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.rays = []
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
      if (event.levelId !== scene.id) continue
      if (event.type !== 'terrain' || event.data.action !== 'disintegration') continue
      if (event.from === null || !Array.isArray(event.data.cells) || event.data.cells.length === 0) continue
      const to = event.data.cells[event.data.cells.length - 1]
      if (typeof to !== 'number') continue
      this.rays.push({ id: event.id, from: event.from, to, start: now })
    }
  }

  private prune(now: number): void {
    this.rays = this.rays.filter(ray => now - ray.start < DEATH_RAY_MS)
  }

  active(now: number): boolean {
    this.prune(now)
    return this.rays.length > 0
  }

  draw(
    ctx: CanvasRenderingContext2D, scene: GameSceneVM, ox: number, oy: number,
    size: number, scale: number, now: number, image: HTMLImageElement | undefined,
  ): void {
    if (!image) return
    for (const ray of this.rays) {
      const p = 1 - (now - ray.start) / DEATH_RAY_MS
      if (p <= 0 || p > 1) continue
      const geo = deathRayGeometry(ray.from, ray.to, scene.width, ox, oy, size)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.translate(geo.sx, geo.sy)
      ctx.rotate(geo.angle)
      ctx.globalAlpha = p
      ctx.drawImage(
        image, DEATH_RAY_FRAME.sx, DEATH_RAY_FRAME.sy, DEATH_RAY_FRAME.w, DEATH_RAY_FRAME.h,
        0, -4 * scale, geo.length, DEATH_RAY_FRAME.h * scale * p,
      )
      ctx.restore()
    }
  }
}
