/**
 * `CursedWand.GravityChaos` + `GravityChaosTracker`: every 1-3 hero turns push
 * every non-immovable character three cells along one random 8-neighbour
 * direction. Blocked characters retry on the next tick.
 */
import type { Engine } from './engine'
import type { CharState, HeroState, Mutable } from './contracts'

const OFFSETS = [0, 1, 2, 3, 4, 5, 6, 7]

export function scheduleGravityChaosImpl(this: Engine, positiveOnly: boolean): void {
    const left = this.random.NormalIntRange(30, 70)
    ;(this.w.hero as Mutable<HeroState>).gravityChaos = { left, positiveOnly, idx: 0, blockedIds: [], delay: 0 }
    this.emit('buff', this.w.hero, null, { action: 'gravity-chaos', left, positiveOnly }, this.w.hero.pos, this.w.hero.pos)
  }

export function tickGravityChaosImpl(this: Engine): void {
    const hero = this.w.hero
    const state = hero.gravityChaos
    if (!state) return
    if (state.delay > 0) {
      ;(hero as Mutable<HeroState>).gravityChaos = { ...state, delay: state.delay - 1 }
      return
    }
    const map = this.map()
    const neighbours = [-map.width - 1, -map.width, -map.width + 1, -1, 1, map.width - 1, map.width, map.width + 1]
    const actors = [this.w.hero, ...this.w.mobs].filter(actor => actor.active && actor.hp > 0 && actor.levelId === this.w.currentLevelId)
    const pushActor = (actor: Mutable<CharState>, idx: number): boolean => {
      const offset = neighbours[idx]!
      const definition = this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined
      if (definition?.properties?.includes('IMMOVABLE')) return true
      if (state.positiveOnly && actor.alignment === 'ally') return true
      if (actor.kind === 'mob' && (actor as unknown as { ai: string }).ai === 'sleeping') (actor as unknown as { ai: string }).ai = 'wandering'
      const first = actor.pos + offset
      if (first < 0 || first >= map.terrain.length || map.solid[first] || this.charAtCell(first)) return false
      let destination = first
      for (let step = 1; step < 3; step++) {
        const next = destination + offset
        if (next < 0 || next >= map.terrain.length || map.solid[next] || this.charAtCell(next)) break
        destination = next
      }
      this.resolveBlastPush({
        character: actor, from: actor.pos, destination,
        distance: Math.max(1, Math.round(this.distance(actor.pos, destination))),
        collided: destination !== first, collideDmg: false, closeDoors: false,
      })
      return true
    }
    let blocked = state.blockedIds
    if (blocked.length > 0) {
      const still: number[] = []
      for (const id of blocked) {
        const actor = actors.find(entry => entry.id === id)
        if (!actor || !pushActor(actor as Mutable<CharState>, state.idx)) still.push(id)
      }
      blocked = still
      if (still.length > 0) {
        ;(hero as Mutable<HeroState>).gravityChaos = { ...state, blockedIds: still }
        return
      }
    }
    const idx = this.random.Int(OFFSETS.length)
    const nextBlocked: number[] = []
    for (const actor of actors) {
      if (!pushActor(actor as Mutable<CharState>, idx)) nextBlocked.push(actor.id)
    }
    if (nextBlocked.length > 0) {
      ;(hero as Mutable<HeroState>).gravityChaos = { ...state, idx, blockedIds: nextBlocked }
      return
    }
    const left = state.left - 1
    if (left <= 0) {
      delete (hero as Mutable<HeroState>).gravityChaos
      this.emit('buff', hero, null, { action: 'gravity-chaos-end' }, hero.pos, hero.pos)
      return
    }
    ;(hero as Mutable<HeroState>).gravityChaos = { ...state, left, idx, blockedIds: [], delay: this.random.IntRange(1, 3) }
  }
