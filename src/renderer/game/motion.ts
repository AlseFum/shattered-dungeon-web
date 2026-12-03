import type { GameSceneVM, SceneActor } from './scene'

/** Presentation only. CharSprite.DEFAULT_MOVE_INTERVAL at pinned upstream is 0.1s.
 * Health numbers are not derived here: `floating-text.ts` ports upstream
 * `FloatingText` from engine damage events instead.
 * Pixel Dungeon © 2012–2015 Oleg Dolya; Shattered Pixel Dungeon © 2014–2026
 * Evan Debenham. GPL-3.0-or-later. Modified Web presentation, 2026.
 */
export class SceneMotion {
  private scene: GameSceneVM | null = null
  private moves = new Map<number, { x: number; y: number; start: number }>()
  reset() { this.scene = null; this.moves.clear() }
  update(next: GameSceneVM | null, now: number, enabled: boolean) {
    const previous = this.scene
    if (!enabled || !next || previous?.id !== next.id) this.reset()
    if (enabled && next && previous?.id === next.id) {
      const oldActors = new Map(previous.actors.map(actor => [actor.id, actor]))
      for (const actor of next.actors) {
        const old = oldActors.get(actor.id)
        if (!old) continue
        if (old.cell !== actor.cell) {
          const dx = Math.abs(old.cell % next.width - actor.cell % next.width)
          const dy = Math.abs(Math.floor(old.cell / next.width) - Math.floor(actor.cell / next.width))
          // Teleports snap; never draw a trail through hidden map cells.
          if (Math.max(dx, dy) <= 1) this.moves.set(actor.id, { ...this.position(old, next.width, now), start: now })
          else this.moves.delete(actor.id)
        }
      }
      const ids = new Set(next.actors.map(a => a.id))
      for (const id of this.moves.keys()) if (!ids.has(id)) this.moves.delete(id)
    }
    this.scene = next
  }
  position(actor: SceneActor, width: number, now: number) {
    const x = actor.cell % width, y = Math.floor(actor.cell / width), move = this.moves.get(actor.id)
    if (!move) return { x, y }
    const p = Math.max(0, Math.min(1, (now - move.start) / 100))
    return { x: move.x + (x - move.x) * p, y: move.y + (y - move.y) * p }
  }
  movingSince(id: number, now: number): number | null {
    const move = this.moves.get(id)
    return move && now - move.start < 100 ? move.start : null
  }
  active(now: number) {
    for (const [id, move] of this.moves) if (now - move.start >= 100) this.moves.delete(id)
    return this.moves.size > 0
  }
}