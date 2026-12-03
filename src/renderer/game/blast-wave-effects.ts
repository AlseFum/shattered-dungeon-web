/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * `WandOfBlastWave.BlastWave` (items/wands/WandOfBlastWave.java:242-276) is an
 * `Image` of `Effects.Type.RIPPLE` (effects.png frame 0,0,16x16). `reset` sets
 * scale 0; `update` fades alpha with `p = time / TIME_TO_FADE` and sets
 * `scale = (1 - p) * size`, where `blast(pos)` passes size 3. The event is
 * emitted for a staff proc after damage and before the 3-turn tracker.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

interface BlastWave {
  readonly id: string
  readonly cell: number
  readonly start: number
}

/** `BlastWave.TIME_TO_FADE = 0.2f`. */
export const BLAST_WAVE_FADE_MS = 200
/** `blast(pos)` default radius/size, in tiles. */
export const BLAST_WAVE_RADIUS = 3

export class BlastWaveEffects {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private waves: BlastWave[] = []

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.waves = []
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
    this.waves = this.waves.filter(wave => now - wave.start < BLAST_WAVE_FADE_MS)
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      if (event.levelId !== scene.id || event.data.action !== 'blast-wave-proc') continue
      const cell = typeof event.data.cell === 'number' ? event.data.cell : event.to
      if (cell === null || cell === undefined || cell < 0 || cell >= scene.width * scene.height) continue
      this.waves.push({ id: event.id, cell, start: now })
    }
  }

  active(now: number): boolean {
    return this.waves.some(wave => now - wave.start < BLAST_WAVE_FADE_MS)
  }

  count(): number { return this.waves.length }

  draw(ctx: CanvasRenderingContext2D, scene: GameSceneVM, ox: number, oy: number, size: number, now: number, image: HTMLImageElement | undefined): void {
    if (!image) return
    for (const wave of this.waves) {
      const age = now - wave.start
      if (age < 0 || age >= BLAST_WAVE_FADE_MS) continue
      // Upstream starts at `time = TIME_TO_FADE` with alpha 1 and scale 0, so
      // `p` is the remaining fraction of the fade.
      const p = 1 - age / BLAST_WAVE_FADE_MS
      const side = BLAST_WAVE_RADIUS * size * (1 - p)
      if (side <= 0) continue
      const x = ox + (wave.cell % scene.width + 0.5) * size - side / 2
      const y = oy + (Math.floor(wave.cell / scene.width) + 0.5) * size - side / 2
      ctx.save()
      // `alpha(p)` and `scale.y = scale.x = (1-p)*size`.
      ctx.globalAlpha = p
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(image, 0, 0, 16, 16, Math.round(x), Math.round(y), Math.round(side), Math.round(side))
      ctx.restore()
    }
  }
}
