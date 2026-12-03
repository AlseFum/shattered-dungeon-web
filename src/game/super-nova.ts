/**
 * `CursedWand.SuperNova` + `SuperNovaTracker`: after ten hero turns, detonate a
 * ConjuredBomb on every non-solid cell in radius-8 FOV of the target cell.
 */
import type { Engine } from './engine'
import { computeFov } from './grid'
import { detonateAt } from './engine-bombs'
import { SHAKE_SUPER_NOVA, WHITE_SCREEN_FLASH, type HeroState, type Mutable } from './contracts'

export function scheduleSuperNovaImpl(this: Engine, pos: number, harmsAllies: boolean): void {
    const map = this.map()
    ;(this.w.hero as Mutable<HeroState>).superNova = { pos, depth: map.depth, branch: map.branch, turnsLeft: 10, harmsAllies }
  }

export function tickSuperNovaImpl(this: Engine): void {
    const hero = this.w.hero
    const nova = hero.superNova
    if (!nova) return
    const map = this.map()
    if (nova.depth !== map.depth || nova.branch !== map.branch) {
      delete (hero as Mutable<HeroState>).superNova
      return
    }
    if (nova.turnsLeft > 0) {
      ;(hero as Mutable<HeroState>).superNova = { ...nova, turnsLeft: nova.turnsLeft - 1 }
      this.emit('buff', hero, null, { action: 'super-nova-countdown', turnsLeft: nova.turnsLeft }, nova.pos, nova.pos)
      return
    }
    delete (hero as Mutable<HeroState>).superNova
    const fov = computeFov(map.width, map.height, nova.pos % map.width, Math.floor(nova.pos / map.width), map.solid, 8)
    this.emit('terrain', hero, null, { action: 'super-nova', cell: nova.pos, flash: WHITE_SCREEN_FLASH, shake: SHAKE_SUPER_NOVA }, nova.pos, nova.pos)
    for (let cell = 0; cell < map.terrain.length; cell++) {
      if (!fov[cell] || map.solid[cell]) continue
      detonateAt(this.bombContext(), cell, 1)
    }
  }
