/**
 * `CorpseDust` / `DustGhostSpawner` / `DustWraith`.
 *
 * Pinned sources: items/quest/CorpseDust.java (spawner formula, candidate
 * selection, dispel), actors/mobs/Wraith.java (`spawnAt` + 2-turn delay),
 * items/quest/CorpseDust.java DustWraith.attack (-100 quest score on the 2nd
 * and 3rd attack against the hero).
 */
import type { Engine } from './engine'
import type { ActorState, Cell, ContentId, MobState, Mutable } from './contracts'
import { challengeMaskFromSystems, levelViewDistance } from './challenges'
import { clone } from './validation'

export const DUST_SPAWNER_COMPONENT: ContentId = 'engine:dust-ghost-spawner'
export const DUST_SPAWNER_ACTOR: ContentId = 'buff:dust-ghost-spawner'
export const CORPSE_DUST_TYPE: ContentId = 'item:corpse-dust'

function heroCarriesDust(engine: Engine): boolean {
  const hero = engine.w.hero
  return engine.w.items.some(item => item.typeId === CORPSE_DUST_TYPE
    && item.location.kind === 'inventory' && item.location.ownerId === hero.id)
}

function dustSpawnerActor(engine: Engine): Mutable<ActorState> | undefined {
  return (engine.w.actors as Mutable<ActorState>[]).find(actor => actor.active
    && actor.typeId === DUST_SPAWNER_ACTOR
    && Number(actor.components[0]?.data.targetId) === engine.w.hero.id)
}

/** Attach the spawner on pickup, or dispel it (killing its wraiths) without the dust. */
export function ensureDustGhostSpawnerImpl(this: Engine): void {
  const engine = this
  const hero = engine.w.hero
  if (hero.hp <= 0) return
  const carries = heroCarriesDust(engine)
  const existing = dustSpawnerActor(engine)
  if (carries && !existing) {
    const id = engine.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId: DUST_SPAWNER_ACTOR, kind: 'buff', levelId: hero.levelId,
      time: engine.w.scheduler.now, priority: -30, active: true,
      components: [{ typeId: DUST_SPAWNER_COMPONENT, version: 1, data: { targetId: hero.id, spawnPower: 0 } }],
    }
    ;(engine.w.actors as Mutable<ActorState>[]).push(buff)
    ;(hero.buffIds as number[]).push(id)
    engine.w.scheduler.actorOrder.push(id)
    engine.emit('buff', hero, null, { action: 'dust-ghost-spawner' }, hero.pos, hero.pos)
    return
  }
  if (!carries && existing) {
    // `DustGhostSpawner.dispel`: detach and kill every DustWraith.
    ;(existing as { active: boolean }).active = false
    hero.buffIds = hero.buffIds.filter(id => id !== existing.id)
    engine.w.scheduler.actorOrder = engine.w.scheduler.actorOrder.filter(id => id !== existing.id)
    engine.w.actors = engine.w.actors.filter(actor => actor.id !== existing.id)
    for (const wraith of engine.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.dustWraith === true)) {
      engine.die(wraith as never)
    }
    engine.emit('buff', hero, null, { action: 'dust-ghost-dispel' }, hero.pos, hero.pos)
  }
}

/** `DustGhostSpawner.act`: 1/4/9/16/25/36/49/49... turns of power per wraith. */
export function dustGhostSpawnerTickImpl(this: Engine, buff: Mutable<ActorState>): void {
  const engine = this
  const hero = engine.w.hero
  const component = buff.components[0]!
  const data = component.data as Mutable<Record<string, unknown>>
  if (Number(data.targetId) !== hero.id) {
    detachSpawner(engine, buff)
    return
  }
  if (!heroCarriesDust(engine)) {
    data.spawnPower = 0
    engine.spend(buff, 1)
    return
  }
  data.spawnPower = Number(data.spawnPower ?? 0) + 1
  const dustWraiths = engine.w.mobs.filter(mob => mob.active && mob.hp > 0
    && mob.levelId === engine.w.currentLevelId && mob.dustWraith === true)
  const wraiths = 1 + dustWraiths.length
  const needed = Math.min(49, wraiths * wraiths)
  if (Number(data.spawnPower) >= needed) {
    const candidates = dustSpawnCandidates(engine)
    if (candidates.length > 0) {
      const cell = candidates[engine.random.Int(candidates.length)]!
      spawnDustWraithImpl.call(this, cell)
      data.spawnPower = Number(data.spawnPower) - needed
      engine.emit('buff', hero, null, { action: 'dust-wraith-spawn', cell }, hero.pos, cell)
    } else {
      // Prevents excessive spawn power buildup.
      data.spawnPower = Math.min(Number(data.spawnPower), 2 * wraiths)
    }
  }
  engine.spend(buff, 1)
}

function detachSpawner(engine: Engine, buff: Mutable<ActorState>): void {
  ;(buff as { active: boolean }).active = false
  engine.w.hero.buffIds = engine.w.hero.buffIds.filter(id => id !== buff.id)
  engine.w.scheduler.actorOrder = engine.w.scheduler.actorOrder.filter(id => id !== buff.id)
  engine.w.actors = engine.w.actors.filter(actor => actor.id !== buff.id)
}

/** Hero-FOV cells more than `round(viewDistance/3)` tiles away, unoccupied and non-solid. */
export function dustSpawnCandidates(engine: Engine): Cell[] {
  const map = engine.map()
  const hero = engine.w.hero
  const fov = map.heroFov
  const occupied = new Set(engine.occupied())
  const width = map.width
  const view = levelViewDistance(challengeMaskFromSystems(engine.w.systems) ?? 0)
  const minDist = Math.round(view / 3)
  const candidates: Cell[] = []
  for (let cell = 0; cell < map.solid.length; cell++) {
    if (!fov[cell] || map.solid[cell] || occupied.has(cell)) continue
    const distance = Math.max(Math.abs((cell % width) - (hero.pos % width)), Math.abs(Math.floor(cell / width) - Math.floor(hero.pos / width)))
    if (distance <= minDist) continue
    candidates.push(cell)
  }
  return candidates
}

/** `Wraith.spawnAt(cell, DustWraith.class)`: HUNTING with the 2-turn spawn delay. */
export function spawnDustWraithImpl(this: Engine, cell: Cell): Mutable<MobState> | null {
  const engine = this
  const map = engine.map()
  if (!engine.validCell(cell) || map.solid[cell] || engine.occupied().includes(cell)) return null
  const wraith = clone(engine.dep.createMob('mob:wraith' as ContentId, engine.w.scheduler.nextActorId++, map, cell, engine.random)) as Mutable<MobState>
  wraith.dustWraith = true
  wraith.dustWraithAtkCount = 0
  wraith.ai = 'hunting'
  wraith.target = engine.w.hero.pos
  wraith.enemyId = engine.w.hero.id
  wraith.enemySeen = true
  wraith.time = Math.ceil(engine.w.scheduler.now + 2)
  ;(engine.w.mobs as Mutable<MobState>[]).push(wraith)
  map.mobIds.push(wraith.id)
  engine.w.scheduler.actorOrder.push(wraith.id)
  return wraith
}

/** `DustWraith.attack`: the 2nd and 3rd attack against the hero cost 100 quest points. */
export function dustWraithAttackCountImpl(this: Engine, attacker: Mutable<MobState>, defender: { readonly id: number }): void {
  const engine = this
  if (attacker.dustWraith !== true || defender.id !== engine.w.hero.id) return
  const count = Number(attacker.dustWraithAtkCount ?? 0) + 1

  attacker.dustWraithAtkCount = count
  if (count === 2 || count === 3) engine.addQuestScore(1, -100)
}
