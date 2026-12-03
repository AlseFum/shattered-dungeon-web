/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Upstream Effects.Type.EXCLAMATION: 6x9 frame at (0,16) in effects.png.
 * Mob.notice() calls sprite.showAlert(); Mob.defenseProc calls Surprise.hit()
 * when surprisedBy(enemy). Both display the same exclamation mark for 1s,
 * fading with sqrt(1-t), y-scale 1+t, x-scale 1+t/4.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

interface Alert {
  readonly id: string
  readonly cell: number
  readonly start: number
}

const LIFETIME_MS = 1000

export class AlertEffects {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private alerts: Alert[] = []

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.alerts = []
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
      if (event.levelId !== scene.id || event.to === null) continue
      if (event.type === 'attack' && event.data.surprised === true) this.add(event, now, event.to)
    }
  }

  private add(event: DomainEvent, now: number, cell: number | null): void {
    if (cell !== null && !this.alerts.some(alert => alert.id === event.id)) this.alerts.push({ id: event.id, cell, start: now })
  }

  private prune(now: number): void {
    this.alerts = this.alerts.filter(alert => now - alert.start < LIFETIME_MS)
  }

  active(now: number): boolean {
    this.prune(now)
    return this.alerts.length > 0
  }

  draw(ctx: CanvasRenderingContext2D, scene: GameSceneVM, ox: number, oy: number, size: number, scale: number, now: number, icon: HTMLImageElement | undefined): void {
    for (const alert of this.alerts) {
      if (scene.tiles[alert.cell]?.visibility !== 'visible') continue
      const t = (now - alert.start) / LIFETIME_MS
      if (t < 0 || t >= 1) continue
      const alpha = Math.sqrt(1 - t)
      const yScale = 1 + (1 - t)
      const xScale = 1 + (1 - t) / 4
      const x = ox + (alert.cell % scene.width + 0.5) * size
      const y = oy + Math.floor(alert.cell / scene.width) * size + size * 0.28
      const w = 6 * scale * xScale
      const h = 9 * scale * yScale
      ctx.save()
      ctx.globalAlpha = alpha
      if (icon) {
        ctx.drawImage(icon, 0, 16, 6, 9, Math.round(x - w / 2), Math.round(y - h), Math.round(w), Math.round(h))
      } else {
        // Fallback pixel exclamation if the effects atlas is unavailable.
        ctx.fillStyle = '#ffe36b'
        ctx.fillRect(Math.round(x - scale), Math.round(y - h), Math.round(2 * scale), Math.round(5 * scale))
        ctx.fillRect(Math.round(x - scale), Math.round(y - 2.5 * scale), Math.round(2 * scale), Math.round(2 * scale))
      }
      ctx.restore()
    }
  }
}
