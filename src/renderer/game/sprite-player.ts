import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM, SceneActor } from './scene'
import { LIGHT_ALLY_DIE, SPRITE_ACTIONS, type SpriteAnimation } from './sprite-animations'

type Gesture = 'operate' | 'read'
type Clip = { kind: 'attack' | 'die' | Gesture; animation: SpriteAnimation; start: number; end: number }
/** Pure display timeline. Never acknowledges events or writes engine state. */
export class SpritePlayer {
  private previous: GameSceneVM | null = null
  private seen = new Set<string>()
  private clips = new Map<number, Clip[]>()
  private corpses = new Map<number, SceneActor>()
  private facing = new Map<number, boolean>()
  private runs = new Map<number, { start: number; end: number }>()
  private charges = new Map<number, number>()
  reset() { this.previous = null; this.seen.clear(); this.clips.clear(); this.corpses.clear(); this.facing.clear(); this.runs.clear(); this.charges.clear() }
  update(scene: GameSceneVM | null, events: readonly DomainEvent[], now: number, enabled: boolean) {
    const old = this.previous
    if (!enabled || !scene || old?.id !== scene.id) {
      this.reset(); this.previous = scene
      for (const event of events) this.seen.add(event.id)
      return
    }
    this.prune(now)
    const current = new Map(scene.actors.map(a => [a.id, a]))
    const previous = new Map(old.actors.map(a => [a.id, a]))
    for (const [id, corpse] of this.corpses) if (scene.tiles[corpse.cell]?.visibility !== 'visible') { this.corpses.delete(id); this.clips.delete(id) }
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      if (event.levelId !== scene.id || event.actorId === null) continue
      const actor = current.get(event.actorId) ?? previous.get(event.actorId)
      const eventCell = event.type === 'move' ? event.to ?? actor?.cell : actor?.cell
      if (!actor || actor.sprite === 'other' || eventCell === undefined || scene.tiles[eventCell]?.visibility !== 'visible') continue
      const target = event.targetId === null ? undefined : current.get(event.targetId) ?? previous.get(event.targetId)
      const from = event.from ?? actor.cell, to = event.to ?? target?.cell
      if (to !== undefined && to !== null && to % scene.width !== from % scene.width) this.facing.set(actor.id, to % scene.width < from % scene.width)
      // `DM300Sprite.charge` loops until the next movement or attack replaces it.
      if (event.type === 'move' || (event.type === 'attack' && event.data.stage !== 'windup')) this.charges.delete(actor.id)
      if (event.type === 'buff' && event.data.action === 'dm300-charging') this.charges.set(actor.id, now)
      if (event.type === 'move' && to !== undefined && to !== null) {
        const dx = Math.abs(to % scene.width - from % scene.width)
        const dy = Math.abs(Math.floor(to / scene.width) - Math.floor(from / scene.width))
        if (Math.max(dx, dy) <= 1) {
          const existing = this.runs.get(actor.id)
          this.runs.set(actor.id, { start: existing && existing.end > now ? existing.start : now, end: now + 280 })
        } else this.runs.delete(actor.id)
      }
      const kind: Clip['kind'] | null = event.type === 'death' ? 'die'
        : event.type === 'attack' && event.data.stage !== 'windup' ? 'attack'
          : event.type === 'item' && (event.data.animation === 'operate' || event.data.animation === 'read') ? event.data.animation
            : null
      if (!kind) continue
      const definition = SPRITE_ACTIONS[actor.sprite]
      const base = kind === 'die' && actor.typeId === 'mob:light-ally'
        ? LIGHT_ALLY_DIE
        : kind === 'attack' && previous.get(actor.id)?.charging && definition.pumpAttack
          ? definition.pumpAttack : definition[kind]
      const animation = base && actor.enraged && actor.sprite === 'dm300'
        ? { ...base, frames: base.frames.map(frame => frame + 10) } : base
      if (!animation) continue
      let queue = this.clips.get(actor.id) ?? []
      // Bound visual lag: keep the active attack and only the newest pending one.
      // Death takes priority over stale attacks; rules have already settled.
      if (queue.some(clip => clip.kind === 'die')) continue
      queue = kind === 'die' || kind === 'operate' || kind === 'read' ? [] : queue.slice(0, 1)
      const start = Math.max(now, queue.at(-1)?.end ?? now)
      queue.push({ kind, animation, start, end: start + animation.frames.length * 1000 / animation.fps })
      this.clips.set(actor.id, queue)
      if (kind === 'die') this.corpses.set(actor.id, { ...actor, hp: 0, charging: false })
    }
    for (const id of this.clips.keys()) if (!current.has(id) && !this.corpses.has(id)) this.clips.delete(id)
    for (const id of this.facing.keys()) if (!current.has(id) && !this.corpses.has(id)) this.facing.delete(id)
    for (const id of this.runs.keys()) if (!current.has(id) || this.corpses.has(id)) this.runs.delete(id)
    for (const id of this.charges.keys()) if (!current.has(id) || this.corpses.has(id)) this.charges.delete(id)
    this.previous = scene
  }
  private prune(now: number) {
    for (const [id, queue] of this.clips) {
      while (queue[0] && queue[0].end + (queue[0].kind === 'die' ? 3000 : 0) <= now) {
        const done = queue.shift()!
        if (done.kind === 'die') this.corpses.delete(id)
      }
      if (!queue.length) this.clips.delete(id)
    }
  }
  actors(scene: GameSceneVM, now: number) {
    this.prune(now)
    return [...scene.actors.filter(a => !this.corpses.has(a.id)), ...this.corpses.values()]
  }
  frame(actor: SceneActor, now: number, movingSince: number | null): number | null {
    this.prune(now)
    const clip = this.clips.get(actor.id)?.[0]
    if (clip) return clip.animation.frames[Math.min(clip.animation.frames.length - 1, Math.max(0, Math.floor((now - clip.start) * clip.animation.fps / 1000)))] ?? null
    // `LightAllySprite.die` holds its one idle frame; never substitute the
    // party hero's death pose for the borrowed class sheet.
    if (actor.typeId === 'mob:light-ally' && actor.hp <= 0) return 0
    // A fading PrismaticImage keeps its idle frame (upstream only tints it);
    // other hero-sprite actors use the hero death frame.
    if (actor.sprite === 'hero' && actor.hp <= 0 && actor.tint !== 'prismatic') return SPRITE_ACTIONS.hero.die?.frames.at(-1) ?? null
    if (actor.sprite === 'other') return null
    // `HeroSprite.idle`/`move` replace the idle or run pose with `fly` while
    // `Char.flying`; the animation is a single hovering frame.
    if (actor.flying) {
      const fly = SPRITE_ACTIONS[actor.sprite].fly
      if (fly) return fly.frames[0] ?? null
    }
    const charge = this.charges.get(actor.id)
    if (charge !== undefined) {
      const animation = SPRITE_ACTIONS[actor.sprite].charge
      if (animation) return animation.frames[Math.floor(Math.max(0, now - charge) * animation.fps / 1000) % animation.frames.length] ?? null
    }
    const running = this.runs.get(actor.id)
    const start = running && now < running.end ? running.start : movingSince
    if (start === null) return null
    const run = SPRITE_ACTIONS[actor.sprite].run
    if (!run) return null
    const frame = run.frames[Math.floor(Math.max(0, now - start) * run.fps / 1000) % run.frames.length]
    return frame !== undefined && actor.enraged && actor.sprite === 'dm300' ? frame + 10 : frame ?? null
  }
  flipped(id: number) { return this.facing.get(id) ?? false }
  dying(id: number) { return this.corpses.has(id) }
  opacity(id: number, now: number) {
    const clip = this.clips.get(id)?.[0]
    if (clip?.kind !== 'die') return 1
    const corpse = this.corpses.get(id)
    // Hero corpses keep their death frame without fading. A LightAlly keeps its
    // upstream alpha 0.8 (`actor.alpha`) on the corpse instead of fading to 0.
    if (corpse?.sprite === 'hero' || corpse?.typeId === 'mob:light-ally') return 1
    return Math.max(0, 1 - Math.max(0, now - clip.end) / 3000)
  }
  active(now: number) {
    this.prune(now)
    for (const [id, run] of this.runs) if (run.end <= now) this.runs.delete(id)
    return this.clips.size > 0 || this.runs.size > 0 || this.charges.size > 0
  }
}
