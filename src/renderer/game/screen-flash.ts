/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of `GameScene.flash` + `PixelScene.Fader`:
 * - `GameScene.flash(color)` pads a bare RGB value to opaque, then `Fader`
 *   adds a full-screen `ColorBlock` on the UI camera.
 * - `Fader.FADE_TIME = 1f` and `alpha = time / FADE_TIME`, so the block fades
 *   linearly from full opacity to nothing over one second; a second flash
 *   kills and erases the first (`Fader.INSTANCE`).
 * - `lightmode` (default true) draws the block with `Blending.setLightMode`,
 *   i.e. additive, so 0x80FFFFFF whitens the frame instead of grey-washing it.
 *
 * Display-only: the flash comes from event data (`flash` = ARGB int), never
 * from gameplay RNG and never writes authoritative state.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

/** `PixelScene.Fader.FADE_TIME`. */
export const FLASH_FADE_MS = 1000

interface ActiveFlash {
  readonly color: number
  readonly light: boolean
  readonly start: number
}

function argb(color: number): { readonly a: number; readonly r: number; readonly g: number; readonly b: number } {
  const value = color >>> 0
  return { a: (value >>> 24) & 0xff, r: (value >>> 16) & 0xff, g: (value >>> 8) & 0xff, b: value & 0xff }
}

export class ScreenFlash {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private current: ActiveFlash | null = null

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
      const color = event.data.flash
      if (typeof color !== 'number') continue
      // `GameScene.flash`: `color` is opaque-padded unless it already carries alpha.
      const opaque = color > 0 && color < 0x01000000 ? (0xff000000 | color) >>> 0 : color >>> 0
      this.current = { color: opaque, light: event.data.flashLight !== false, start: now }
    }
  }

  alpha(now: number): number {
    if (!this.current) return 0
    const remaining = 1 - (now - this.current.start) / FLASH_FADE_MS
    if (remaining <= 0) return 0
    return argb(this.current.color).a / 255 * Math.min(1, remaining)
  }

  active(now: number): boolean {
    return this.alpha(now) > 0
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number, now: number): void {
    const alpha = this.alpha(now)
    if (!this.current || alpha <= 0) return
    const { r, g, b } = argb(this.current.color)
    ctx.save()
    ctx.globalCompositeOperation = this.current.light ? 'lighter' : 'source-over'
    ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }
}