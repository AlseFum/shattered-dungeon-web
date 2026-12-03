/**
 * `PhantomPiranha.damage`: non-adjacent damage is halved, then the piranha
 * teleports into water near the attacker (or away from hero FOV).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type MobState } from './contracts'

export function phantomPiranhaTeleportAwayImpl(this: Engine, mob: Mutable<MobState>, source: { readonly pos: number } | null): boolean {
  const map = this.map()
  const occupied = new Set(this.occupied())
  occupied.delete(mob.pos)
  const adjacentWater = (pos: number): number[] => {
    const width = map.width
    const cells: number[] = []
    for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
      const cell = pos + offset
      if (cell >= 0 && cell < map.terrain.length && map.water[cell] && !occupied.has(cell)) cells.push(cell)
    }
    return cells
  }
  let candidates: number[] = []
  if (source && this.distance(mob.pos, source.pos) > 1) candidates = adjacentWater(source.pos)
  if (candidates.length === 0) {
    const inFov: number[] = [], outFov: number[] = []
    for (let cell = 0; cell < map.terrain.length; cell++) {
      if (!map.water[cell] || occupied.has(cell)) continue
      if (map.heroFov[cell]) inFov.push(cell)
      else outFov.push(cell)
    }
    candidates = outFov.length > 0 ? outFov : inFov
  }
  if (candidates.length === 0) return false
  const destination = candidates[this.random.Int(candidates.length)]!
  const from = mob.pos
  mob.previousPos = from
  mob.pos = destination
  mob.fieldOfView = [...this.dep.fieldOfView(map, destination)]
  this.refreshVision()
  this.emit('buff', mob, this.w.hero, { action: 'phantom-piranha-teleport', from, to: destination }, from, destination)
  return true
}

export function phantomPiranhaAfterDamageImpl(this: Engine, mob: Mutable<MobState>, source: { readonly pos: number; readonly kind: string } | null): void {
  if (mob.typeId !== 'mob:phantom-piranha' || mob.hp <= 0 || !mob.active) return
  phantomPiranhaTeleportAwayImpl.call(this, mob, source)
}

/** `Piranha.act`/`PhantomPiranha.dieOnLand` land branch. */
export function piranhaLandCheckImpl(this: Engine, mob: Mutable<MobState>): boolean {
  if (mob.typeId !== 'mob:piranha' && mob.typeId !== 'mob:phantom-piranha') return false
  if (this.map().water[mob.pos]) return false
  if (mob.typeId === 'mob:phantom-piranha' && phantomPiranhaTeleportAwayImpl.call(this, mob, null)) {
    this.spend(mob, 1)
    return true
  }
  mob.hp = 0
  this.die(mob)
  return true
}
