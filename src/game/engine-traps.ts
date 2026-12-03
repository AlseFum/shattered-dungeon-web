/**
 * Trap dispatch and trap effects — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { SHAKE_PITFALL, SHAKE_ROCKFALL, WHITE_SCREEN_FLASH, type ActorId, type ComponentState, type JsonObject, type Mutable, type MobState, type CharState, type ItemState, type EquipmentSlot, type Depth, type HeroState, type HeapState, type MapState, type Cell } from './contracts'
import { blastWaveOpenSpace } from './engine-geometry'
import { Terrain } from './terrain'
import { clone, isRecord } from './validation'
import { neighbours9, distanceMap, UNREACHABLE, trueDistance, neighbours4, neighbours8 } from './grid'
import { movePotImpl } from './honeypot'
import { detonateAt } from './engine-bombs'
import { activateGnollRockfall } from './gnoll-rockfall'
import { createMobRotation, drawMobFromRotation } from './generation'
import { TRINKET_IDS } from './trinkets'
import { generationRoomAtImpl } from './engine-travel'

/** `PrisonBossLevel.cleanTenguCell`: refill the cell and drop every trap. */
export function triggerTrapImpl(this: Engine, cell: number): void {
    const component = (this.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
    if (!component || !Array.isArray(component.data.traps)) return
    const traps = component.data.traps as readonly JsonObject[]
    const trap = traps.find(entry => Number(entry.cell) === cell && entry.active === true)
    if (!trap) return
    const typeId = String(trap.typeId)
    if (!['trap:worn-dart', 'trap:chilling', 'trap:toxic', 'trap:ooze', 'trap:teleportation', 'trap:alarm', 'trap:shocking', 'trap:burning', 'trap:explosive', 'trap:summoning', 'trap:confusion', 'trap:flock', 'trap:gateway', 'trap:poison-dart', 'trap:gripping', 'trap:frost', 'trap:storm', 'trap:weakening', 'trap:flashing', 'trap:blazing', 'trap:disintegration', 'trap:rockfall', 'trap:gnoll-rockfall', 'trap:corrosion', 'trap:disarming', 'trap:cursing', 'trap:grim', 'trap:warping', 'trap:geyser', 'trap:distortion', 'trap:pitfall', 'trap:tengu-dart', 'trap:guardian'].includes(typeId)) return
    const repeatable = (trap as { disarmedByActivation?: boolean }).disarmedByActivation === false || typeId === 'trap:gateway'
    ;(trap as { visible?: boolean }).visible = true
    if (!repeatable) {
      ;(trap as { active?: boolean }).active = false
      this.setTerrain(cell, Terrain.INACTIVE_TRAP)
    }
    this.activateTrapEffect(cell, typeId, trap)
  }

/**
   * Trap `activate()` body shared by a normal press and ReclaimTrap's
   * `reclaimed = true` activation. `trap` is the map entry (GatewayTrap stores
   * its teleport destination on it); ReclaimTrap passes a throwaway object
   * because upstream never puts a reclaimed trap into `Level.traps`.
   */
export function activateTrapEffectImpl(this: Engine, cell: number, typeId: string, trap: JsonObject, triggered = true): void {
    const map = this.map()
    const width = map.width
    const affected = [this.w.hero, ...this.w.mobs].filter(actor => {
      if (!actor.active || actor.hp <= 0 || actor.levelId !== this.w.currentLevelId) return false
      const dx = Math.abs(actor.pos % width - cell % width)
      const dy = Math.abs(Math.floor(actor.pos / width) - Math.floor(cell / width))
      return Math.max(dx, dy) <= 1
    })
    // `Trap.trigger` (`Trap.java:96-98`) plays `TRAP` only when the trap is in
    // the hero's field of view, and `activate()` on a reclaimed trap never goes
    // through `trigger()`, so the landed facts are `triggered` (pressed, not
    // reclaimed) and `visible` (FOV at the trap cell).
    this.emit('log', null, this.w.hero, { action: 'trap', typeId, triggered, visible: map.heroFov[cell] === true }, cell, cell)
    switch (typeId) {
      case 'trap:tengu-dart': {
        // `TenguDartTrap.canTarget` excludes Tengu; poisonAmount() is 8.
        let target = this.nearestTrapTarget(cell)
        if (target?.typeId === 'mob:tengu') target = null
        if (target) {
          this.damage(target, this.random.NormalIntRange(4, 8), null)
          this.addBuff(target, 'poison', 8)
        }
        break
      }
      case 'trap:worn-dart': {
        const damage = this.random.NormalIntRange(4, 8)
        this.damage(this.w.hero, damage, null)
        // `WornDartTrap` calls `bloodBurstA`/`flash` on the victim after the
        // dart lands. Presentation only: the event carries the rolled damage
        // and does not affect rules or RNG.
        this.emit('damage', null, this.w.hero, { action: 'trap-dart', typeId, damage }, cell, this.w.hero.pos)
        break
      }
      case 'trap:chilling':
        for (const actor of affected) if (!actor.flying && !(actor.kind === 'hero' && (actor.levitating ?? 0) > 0)) this.addBuff(actor, 'chill', 10)
        break
      case 'trap:toxic':
        // ToxicTrap: Blob.seed(pos, 300 + 20*scalingDepth, ToxicGas).
        this.addHazard('toxic-gas', [cell], 99, [300 + 20 * map.depth])
        break
      case 'trap:confusion':
        // ConfusionTrap: Blob.seed(pos, 300 + 20*scalingDepth, ConfusionGas).
        this.addHazard('confusion-gas', [cell], 99, [300 + 20 * map.depth])
        break
      case 'trap:ooze':
        for (const actor of affected) if (!actor.flying && !(actor.kind === 'hero' && (actor.levitating ?? 0) > 0) && !map.solid[actor.pos]) this.addBuff(actor, 'ooze', 20)
        break
      case 'trap:shocking': {
        const offsets = [-map.width - 1, -map.width, -map.width + 1, -1, 0, 1, map.width - 1, map.width, map.width + 1]
        const cells = offsets.map(offset => cell + offset).filter(candidate => candidate >= 0 && candidate < map.terrain.length && !map.solid[candidate])
        this.addHazard('electricity', [cell, ...cells], 10)
        break
      }
      case 'trap:guardian': {
        // GuardianTrap: beckon every mob, then spawn
        // (scalingDepth-5)/5 wandering Statue Guardians at random respawn cells.
        for (const mob of this.w.mobs) {
          if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId) continue
          if (mob.typeId === 'mob:crystal-guardian' && mob.ai === 'sleeping') continue
          mob.alerted = true
          mob.target = cell
          if (mob.ai === 'sleeping') mob.ai = 'wandering'
          this.emit('buff', mob, this.w.hero, { action: 'alarm', cell }, mob.pos, cell)
        }
        const occupied = new Set(this.occupied())
        const candidates: number[] = []
        for (let candidate = 0; candidate < map.passable.length; candidate++) {
          if (!map.passable[candidate] || occupied.has(candidate)) continue
          if (this.distance(candidate, this.w.hero.pos) < 5) continue
          candidates.push(candidate)
        }
        const count = Math.max(0, Math.trunc((map.depth - 5) / 5))
        for (let index = 0; index < count && candidates.length > 0; index++) {
          const spawn = candidates.splice(this.random.Int(candidates.length), 1)[0]!
          const guardian = clone(this.dep.createMob('mob:guardian', this.w.scheduler.nextActorId++, map, spawn, this.random)) as Mutable<MobState>
          guardian.ai = 'wandering'
          guardian.alerted = true
          guardian.target = this.w.hero.pos
          this.w.mobs.push(guardian); this.map().mobIds.push(guardian.id); this.w.scheduler.actorOrder.push(guardian.id)
          this.emit('buff', guardian, this.w.hero, { action: 'guardian-summon' }, guardian.pos, guardian.pos)
        }
        break
      }
      case 'trap:alarm':
        for (const mob of this.w.mobs) {
          if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId) continue
          if (mob.typeId === 'mob:crystal-guardian' && mob.ai === 'sleeping') continue
          mob.alerted = true
          mob.target = cell
          if (mob.ai === 'sleeping' || mob.ai === 'wandering') mob.ai = 'wandering'
          this.emit('buff', mob, this.w.hero, { action: 'alarm', cell }, mob.pos, cell)
        }
        break
      case 'trap:teleportation':
        relocateAroundImpl.call(this, cell)
        break
      case 'trap:burning': {
        // `BurningTrap.activate`: seed Fire intensity 2 on every non-solid
        // neighbour of the trap (including the trap cell).
        const seeds: { cell: number; intensity: number }[] = []
        for (const offset of neighbours9(width)) {
          const candidate = cell + offset
          if (candidate < 0 || candidate >= map.terrain.length || map.solid[candidate]) continue
          seeds.push({ cell: candidate, intensity: 2 })
        }
        if (seeds.length > 0) this.igniteFire(seeds)
        // `BurningTrap.activate` also bursts `FlameParticle.FACTORY` x5 on every
        // non-solid neighbour (no heroFov gate).
        if (seeds.length > 0) this.emit('terrain', null, null, { action: 'burning-trap', cell, cells: seeds.map(seed => seed.cell) }, cell, cell)
        break
      }
      case 'trap:explosive':
        // `ExplosiveTrap.activate`: `new Bomb().explode(pos)` (range 1).
        detonateAt(this.bombContext(), cell, 1)
        break
      case 'trap:flock':
        this.flockTrap(cell)
        break
      case 'trap:gateway':
        this.gatewayTrap(trap, cell)
        break
      case 'trap:poison-dart': {
        const target = this.nearestTrapTarget(cell)
        if (target) {
          const damage = this.random.NormalIntRange(4, 8)
          this.damage(target, damage, null)
          this.addBuff(target, 'poison', 8 + Math.round(2 * map.depth / 3))
          // `PoisonDartTrap` applies the poison before its `bloodBurstA`/`flash`.
          this.emit('damage', null, target, { action: 'trap-dart', typeId, damage }, cell, target.pos)
        }
        break
      }
      case 'trap:gripping': {
        const target = this.actorAt(cell)
        if (target && !target.flying) {
          const damage = Math.max(0, 2 + Math.floor(map.depth / 2))
          this.damage(target, damage, null)
          this.addBuff(target, 'bleeding', Math.max(1, damage))
          this.addBuff(target, 'cripple', 10)
        }
        break
      }
      case 'trap:frost': {
        const cells = this.cellsWithin(cell, 2)
        for (const actor of [this.w.hero, ...this.w.mobs]) {
          if (!actor.active || actor.hp <= 0 || actor.levelId !== this.w.currentLevelId || !cells.includes(actor.pos)) continue
          this.addBuff(actor, 'chill', 10)
        }
        break
      }
      case 'trap:storm':
        this.addHazard('electricity', this.cellsWithin(cell, 2), 10)
        break
      case 'trap:weakening': {
        // `WeakeningTrap.activate`: 5 `ShadowParticle.UP` at the trap, heroFov only.
        if (this.map().heroFov[cell]) this.emit('terrain', null, null, { action: 'shadow-burst', cell, count: 5 }, cell, cell)
        const target = this.actorAt(cell)
        if (target) this.addBuff(target, 'weakness', 60)
        break
      }
      case 'trap:flashing': {
        const target = this.actorAt(cell)
        if (target) {
          const damage = Math.max(0, 4 + Math.floor(map.depth / 2))
          this.damage(target, damage, null)
          this.addBuff(target, 'bleeding', Math.max(1, damage))
          this.addBuff(target, 'blindness', 10)
          this.addBuff(target, 'cripple', 20)
          if (target.kind === 'mob') { const mob = target as Mutable<MobState>; if (mob.ai === 'hunting') { mob.ai = 'wandering'; mob.target = null } }
        }
        // `FlashingTrap.activate` (`:64-67`): the white flash and BLAST come after
        // the debuffs, and only while the trap tile is in the hero's FOV.
        this.emit('terrain', null, null, { action: 'flashing-trap', visible: map.heroFov[cell] === true, ...(map.heroFov[cell] === true ? { flash: WHITE_SCREEN_FLASH } : {}) }, cell, cell)
        break
      }
      case 'trap:blazing': {
        const seeds = this.cellsWithin(cell, 2).map(candidate => ({ cell: candidate, intensity: map.water[candidate] || map.pit[candidate] ? 1 : 5 }))
        if (seeds.length > 0) this.igniteFire(seeds)
        // `BlazingTrap.activate` bursts `FlameParticle.FACTORY` x5 on every cell
        // the distance map reached (no heroFov gate); carry them for the renderer.
        if (seeds.length > 0) this.emit('terrain', null, null, { action: 'blazing-trap', cell, cells: seeds.map(seed => seed.cell) }, cell, cell)
        break
      }
      case 'trap:disintegration': {
        const target = this.nearestTrapTarget(cell)
        if (target) this.damage(target, this.random.NormalIntRange(30, 50) + map.depth, null, false, { sourceBuff: 'trap:disintegration' })
        break
      }
      case 'trap:gnoll-rockfall': {
        const cells = activateGnollRockfall({
          width: map.width, height: map.height, terrain: map.terrain, solid: map.solid,
          trapCell: cell, miningLevel: map.typeId === 'level:mining', random: this.random,
          characterAt: pos => {
            const target = this.charAtCell(pos)
            return target ? { id: target.id, alive: target.hp > 0, geomancer: target.typeId === 'mob:gnoll-geomancer', guard: target.typeId === 'mob:gnoll-guard', mob: target.kind === 'mob' } : null
          },
          hasTrap: pos => this.trapEntries().some(entry => Number(entry.cell) === pos),
          hasPlant: pos => this.plantAtCell(pos) !== null,
        }, effect => {
          const target = this.charAtCell(effect.cell)
          if (!target || target.id !== effect.targetId) return
          if (target.kind === 'mob') (target as Mutable<MobState>).hazardAssistUntil = Math.max((target as Mutable<MobState>).hazardAssistUntil ?? 0, this.w.scheduler.now + 50)
          this.damage(target, effect.damage, null, false, { sourceBuff: 'trap:gnoll-rockfall' })
          if (!this.isCleansed(target)) target.paralysed = Math.max(target.paralysed, effect.paralysis)
          this.emit('buff', target, null, { action: 'gnoll-rockfall-hit', damage: effect.damage, paralysis: effect.paralysis }, effect.cell, effect.cell)
        }, pos => this.setTerrain(pos, Terrain.MINE_BOULDER))
        const seen = cells.some(candidate => map.heroFov[candidate] === true)
        this.emit('terrain', null, null, { action: 'gnoll-rockfall', cells: [...cells], seen, ...(seen ? { shake: SHAKE_ROCKFALL } : {}) }, cell, cell)
        break
      }
      case 'trap:rockfall': {
        const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
        const rooms = generation && Array.isArray(generation.data.rooms) ? generation.data.rooms : []
        const x = cell % width, y = Math.floor(cell / width)
        const onGround = this.trapEntries().some(entry => entry === trap)
        const room = onGround ? rooms.filter(isRecord).find(entry => x >= Number(entry.left) && x <= Number(entry.right) && y >= Number(entry.top) && y <= Number(entry.bottom)) : undefined
        const distances = room ? null : distanceMap(width, map.height, cell, map.solid.map(value => !value), 2)
        let seen = false
        for (let candidate = 0; candidate < map.terrain.length; candidate++) {
          if (room) {
            const cx = candidate % width, cy = Math.floor(candidate / width)
            if (cx < Number(room.left) || cx > Number(room.right) || cy < Number(room.top) || cy > Number(room.bottom) || map.solid[candidate]) continue
          } else if (distances![candidate] === UNREACHABLE) continue
          if (map.heroFov[candidate] === true) seen = true
          const target = this.charAtCell(candidate)
          if (!target || target.hp <= 0) continue
          if (target.kind === 'mob') (target as Mutable<MobState>).hazardAssistUntil = Math.max((target as Mutable<MobState>).hazardAssistUntil ?? 0, this.w.scheduler.now + 50)
          const damage = Math.max(0, this.random.NormalIntRange(5 + map.depth, 10 + map.depth * 2) - this.drRollFor(target))
          this.damage(target, damage, null, false, { sourceBuff: 'trap:rockfall' })
          if (target.active && !this.isCleansed(target)) target.paralysed = Math.max(target.paralysed, 10)
          this.emit('buff', target, null, { action: 'rockfall-hit', damage, paralysis: 10 }, candidate, candidate)
        }
        this.emit('terrain', null, null, { action: 'rockfall', seen, ...(seen ? { shake: SHAKE_ROCKFALL } : {}) }, cell, cell)
        break
      }
      case 'trap:corrosion':
        // CorrosionTrap: Blob.seed(pos, 80 + 5*scalingDepth, CorrosiveGas).
        this.addHazard('corrosive-gas', [cell], 99, [80 + 5 * map.depth])
        break
      case 'trap:disarming':
        this.disarmingTrap(cell)
        break
      case 'trap:cursing':
        // `CursingTrap.activate`: 5 `ShadowParticle.UP` before the curse attempt.
        if (this.map().heroFov[cell]) this.emit('terrain', null, null, { action: 'shadow-burst', cell, count: 5 }, cell, cell)
        this.cursingTrap(cell)
        break
      case 'trap:grim': {
        // `GrimTrap.activate`: the non-resistant branch bursts 10 at the trap.
        if (this.map().heroFov[cell]) this.emit('terrain', null, null, { action: 'shadow-burst', cell, count: 10 }, cell, cell)
        const target = this.nearestTrapTarget(cell)
        if (target) {
          let damage = Math.round(target.ht / 2 + target.hp / 2)
          if (target.kind === 'hero') damage = Math.min(damage, Math.floor(target.ht * 0.9))
          this.damage(target, damage, null, false, { sourceBuff: 'trap:grim' })
        }
        break
      }
      case 'trap:warping':
        this.warpingTrap(cell)
        break
      case 'trap:geyser':
        this.geyserTrap(cell)
        break
      case 'trap:distortion':
        this.distortionTrap(cell)
        break
      case 'trap:pitfall':
        this.pitfallTrap(cell)
        break
      case 'trap:summoning':
        this.summoningTrap(cell)
        break
    }
  }

/** Character on a cell for single-cell trap effects (`Actor.findChar`). */
export function actorAtImpl(this: Engine, cell: number): Mutable<CharState> | null {
    if (this.w.hero.active && this.w.hero.hp > 0 && this.w.hero.levelId === this.w.currentLevelId && this.w.hero.pos === cell) return this.w.hero
    return this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell) ?? null
  }

/**
   * `PoisonDartTrap`/`DisintegrationTrap`/`GrimTrap` target selection: the
   * character standing on the trap, otherwise the closest character with a
   * projectile line within `max(6, viewDistance)+0.5` (the port uses 8.5).
   */
export function nearestTrapTargetImpl(this: Engine, cell: number): Mutable<CharState> | null {
    const direct = this.actorAt(cell)
    if (direct) return direct
    const map = this.map()
    const range = 8.5
    let best: Mutable<CharState> | null = null
    let bestDistance = Infinity
    for (const actor of [this.w.hero, ...this.w.mobs]) {
      if (!actor.active || actor.hp <= 0 || actor.levelId !== this.w.currentLevelId || actor.invisible > 0) continue
      if (!this.dep.lineOfSight(map, cell, actor.pos)) continue
      const distance = trueDistance(map.width, cell, actor.pos)
      if (distance > range) continue
      if (distance < bestDistance || (distance === bestDistance && actor.kind === 'hero')) {
        best = actor
        bestDistance = distance
      }
    }
    return best
  }

/** Cells reachable through non-solid terrain within `radius` (4-neighbour BFS). */
export function cellsWithinImpl(this: Engine, cell: number, radius: number): number[] {
    const map = this.map()
    const distance = new Map<number, number>([[cell, 0]])
    const queue = [cell]
    while (queue.length > 0) {
      const current = queue.shift()!
      const depth = distance.get(current)!
      if (depth >= radius) continue
      for (const offset of neighbours4(map.width)) {
        const next = current + offset
        if (next < 0 || next >= map.terrain.length || distance.has(next) || map.solid[next]) continue
        distance.set(next, depth + 1)
        queue.push(next)
      }
    }
    return [...distance.keys()].sort((a, b) => a - b)
  }

/**
   * `FlockTrap.activate`: build a PathFinder distance map up to 2 through
   * non-solid cells and spawn a `Sheep` on every reachable free non-pit cell.
   * Each sheep is initialized with lifespan 6 (`spend(6 + Float(-2, 2))`).
   * Upstream presses the cell after adding the sheep, so a trap under the new
   * sheep is revealed and activated before `occupyCell`; `triggerTrap` already
   * reveals and counts the encounter.
   */
export function flockTrapImpl(this: Engine, cell: number): void {
    const map = this.map()
    const width = map.width
    const distances = new Map<number, number>([[cell, 0]])
    const queue: number[] = [cell]
    while (queue.length > 0) {
      const current = queue.shift()!
      const distance = distances.get(current)!
      if (distance >= 2) continue
      for (const offset of neighbours4(width)) {
        const next = current + offset
        if (next < 0 || next >= map.terrain.length || distances.has(next) || map.solid[next]) continue
        distances.set(next, distance + 1)
        queue.push(next)
      }
    }
    const occupied = new Set(this.occupied())
    const spawned: number[] = []
    for (const spawn of [...distances.keys()].sort((a, b) => a - b)) {
      if (occupied.has(spawn) || map.pit[spawn]) continue
      const mob = clone(this.dep.createMob('mob:sheep', this.w.scheduler.nextActorId++, map, spawn, this.random)) as Mutable<MobState>
      mob.ai = 'passive'
      mob.sheepLifespan = 6
      mob.time = Math.fround(this.w.scheduler.now + 6 + this.random.Float(-2, 2))
      this.w.mobs.push(mob)
      map.mobIds.push(mob.id)
      this.w.scheduler.actorOrder.push(mob.id)
      occupied.add(spawn)
      spawned.push(mob.id)
      this.emit('buff', this.w.hero, mob, { action: 'flock-trap', typeId: mob.typeId }, cell, spawn)
      if (this.trapTypeAt(spawn) !== null) this.triggerTrap(spawn)
    }
    if (spawned.length > 0) this.emit('buff', this.w.hero, null, { action: 'flock-trap-spawned', mobIds: spawned }, cell, cell)
  }

/**
   * `SummoningTrap.activate`: 1 mob, 50% for a second, then 50% for a third;
   * each occupies a random free adjacent passable/avoid cell and enters
   * GameScene with a 2-time-unit delay. Shared by the trap case and the cursed
   * wand SummonMonsters effect.
   */
export function summoningTrapImpl(this: Engine, cell: number): void {
    const map = this.map()
    const width = map.width
    let count = 1
    if (this.random.Int(2) === 0) {
      count++
      if (this.random.Int(2) === 0) count++
    }
    const occupied = new Set(this.occupied())
    const candidates: number[] = []
    for (const offset of neighbours8(width)) {
      const candidate = cell + offset
      if (candidate < 0 || candidate >= map.terrain.length || occupied.has(candidate)) continue
      if (!map.passable[candidate] && !map.pit[candidate]) continue
      candidates.push(candidate)
    }
    const summoned: number[] = []
    const summonCells: number[] = []
    const rotation = createMobRotation(this.random, map.depth, this.trinketLevel(TRINKET_IDS.ratSkull))
    while (count > 0 && candidates.length > 0) {
      const index = this.random.Int(candidates.length)
      const spawn = candidates.splice(index, 1)[0]!
      const drawn = drawMobFromRotation(this.random, map.depth, rotation, this.trinketLevel(TRINKET_IDS.ratSkull))
      const typeId = drawn.typeId
      const definition = this.dep.definitions.get(typeId)
      count--
      if (!definition || definition.status === 'unimplemented') continue
      const mob = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, spawn, this.random)) as Mutable<MobState>
      if (drawn.lootCategory) mob.lootCategory = drawn.lootCategory
      this.applyChampionRoll(mob, drawn.championType, this.artifactScalingDepth())
      if (mob.ai !== 'passive') mob.ai = 'wandering'
      mob.time = this.w.scheduler.now + 2
      this.w.mobs.push(mob)
      map.mobIds.push(mob.id)
      this.w.scheduler.actorOrder.push(mob.id)
      this.ascensionOnMobAdded(mob)
      summoned.push(mob.id)
      summonCells.push(spawn)
      this.emit('buff', this.w.hero, mob, { action: 'trap-summon', typeId: mob.typeId }, cell, spawn)
    }
    // `SummoningTrap.activate` presses every spawned mob's cell only after all
    // of them have been added, so traps cannot pre-empt occupancy.
    for (const spawn of summonCells) if (this.trapTypeAt(spawn) !== null) this.triggerTrap(spawn)
    if (summoned.length > 0) this.emit('buff', this.w.hero, null, { action: 'trap-summoned', mobIds: summoned }, cell, cell)
  }

/**
 * `Heap.pickUp()` + `Dungeon.level.drop(item, cell)` for a whole heap: the item
 * records follow the heap, and a `ShatteredPot` re-homes its bees. Merges into
 * an existing plain heap on the target cell like `drop()` does.
 */
function placeHeapImpl(this: Engine, heap: Mutable<HeapState>, target: Cell, potFrom: Cell): void {
  const map = this.map()
  const existing = map.heaps.find(entry => entry.cell === target && entry.type === 'heap' && entry !== heap)
  if (existing) {
    ;(existing as Mutable<HeapState>).itemIds = [...existing.itemIds, ...heap.itemIds]
    ;(map as Mutable<MapState>).heaps = map.heaps.filter(entry => entry !== heap)
  } else {
    ;(heap as Mutable<HeapState>).cell = target
    ;(heap as Mutable<HeapState>).seen = true
  }
  for (const id of heap.itemIds) {
    const item = this.w.items.find(entry => entry.id === id)
    if (!item) continue
    ;(item as Mutable<ItemState>).location = { kind: 'heap', levelId: this.w.currentLevelId, cell: target }
    if (item.typeId === 'item:shattered-pot') movePotImpl.call(this, item as Mutable<ItemState>, potFrom, target)
  }
}

/**
 * `GatewayTrap.activate`: the first activation fixes `telePos` (persisted as
 * `tele_pos`) to the landing cell of the first character in the 3x3
 * neighbourhood that `teleportChar` accepts, or to the landing cell of the
 * first plain heap. Every activation then teleports each movable character in
 * the neighbourhood onto a cell next to `telePos` (LARGE characters only onto
 * cells with `openSpace`) and drops the plain heaps on `telePos`. The trap
 * never disarms (`disarmedByActivation = false`).
 */
export function gatewayTrapImpl(this: Engine, trap: JsonObject, cell: number): void {
    const map = this.map()
    const width = map.width
    const charAt = (target: number): CharState | null => this.actorAt(target)
    const area = (origin: number, offsets: readonly number[]): number[] => offsets
      .map(offset => origin + offset)
      .filter(target => target >= 0 && target < map.terrain.length)

    let telePos = Number((trap as { telePos?: unknown }).telePos)
    if (!Number.isSafeInteger(telePos) || telePos < 0 || telePos >= map.terrain.length || !map.passable[telePos]) telePos = -1

    if (telePos === -1) {
      for (const anchorCell of area(cell, neighbours9(width))) {
        const anchor = charAt(anchorCell)
        if (anchor && this.teleportChar(anchor as Mutable<CharState>, 'teleport-trap')) {
          if (anchor.kind === 'mob' && (anchor as MobState).ai === 'hunting') {
            ;(anchor as Mutable<MobState>).ai = 'wandering'
            ;(anchor as Mutable<MobState>).hazardAssistUntil = Math.max((anchor as Mutable<MobState>).hazardAssistUntil ?? 0, this.w.scheduler.now + 50)
          }
          telePos = anchor.pos
          break
        }
        const heap = map.heaps.find(entry => entry.cell === anchorCell && entry.type === 'heap')
        if (heap) {
          const landing = this.randomRespawnCell(null)
          // Upstream picks the item up before checking the landing cell; the
          // port keeps the heap intact when no landing exists so a saturated
          // level cannot silently destroy it.
          if (landing !== -1) {
            placeHeapImpl.call(this, heap as Mutable<HeapState>, landing, anchorCell)
            telePos = landing
            break
          }
        }
      }
      if (telePos === -1) return
      ;(trap as { telePos?: number }).telePos = telePos
    }

    const positions: number[] = []
    for (const target of area(telePos, neighbours8(width))) {
      if (map.passable[target] && charAt(target) === null) positions.push(target)
    }
    this.random.shuffle(positions)
    if (map.passable[telePos] && charAt(telePos) === null) positions.unshift(telePos)
    const openSpace = blastWaveOpenSpace(map.width, map.height, map.solid)
    const largePositions = positions.filter(target => openSpace[target] === true)

    const teleported: ActorId[] = []
    let heapCount = 0
    for (const near of area(cell, neighbours9(width))) {
      const target = charAt(near)
      const properties = target ? this.charProperties(target) : []
      if (target && !properties.includes('IMMOVABLE')) {
        const pool = properties.includes('LARGE') ? largePositions : positions
        const newPos = pool.length > 0 ? pool[0]! : -1
        if (newPos !== -1) {
          for (const list of [positions, largePositions]) {
            const index = list.indexOf(newPos)
            if (index >= 0) list.splice(index, 1)
          }
          const from = target.pos
          if (this.spellTeleportToLocation(target as Mutable<CharState>, newPos)) {
            // `teleportToLocation` detaches Roots; the port stores Roots on the
            // character instead of as a buff actor.
            ;(target as Mutable<CharState>).rooted = false
            ;(target as Mutable<CharState>).rootedTurns = 0
            if (target.kind === 'mob' && (target as MobState).ai === 'hunting') (target as Mutable<MobState>).ai = 'wandering'
            teleported.push(target.id)
            this.emit('buff', target, null, { action: 'gateway-trap', telePos }, from, target.pos)
          }
        }
      }
      const heap = map.heaps.find(entry => entry.cell === near && entry.type === 'heap')
      if (heap) {
        placeHeapImpl.call(this, heap as Mutable<HeapState>, telePos, near)
        heapCount++
      }
    }
    this.emit('buff', this.w.hero, null, { action: 'gateway-trap-activated', telePos, actorIds: teleported, heapCount }, cell, telePos)
  }

/**
   * `DisarmingTrap`: teleports the heap under the trap (the ShatteredPot carries
   * its bees along) and then the hero's non-cursed equipped weapon to a free
   * cell 10-20 path steps away. The Statue and quickslot branches are not ported.
   */
export function disarmingTrapImpl(this: Engine, cell: number): void {
    const hero = this.w.hero
    const map = this.map()
    // Upstream `Heap.Type.HEAP` gate: shop/chest heaps are left alone.
    const trapHeap = map.heaps.find(entry => entry.cell === cell && entry.type === 'heap')
    if (trapHeap) {
      // `Level.randomRespawnCell(null)`: the loop in `DisarmingTrap.activate`
      // only re-rolls while the old heap is missing (it is not), so this is one
      // draw.
      const heapTarget = this.randomRespawnCell(null)
      if (heapTarget !== -1) {
        placeHeapImpl.call(this, trapHeap as Mutable<HeapState>, heapTarget, cell)
        // `for (int i : PathFinder.NEIGHBOURS9) mapped[cell+i] = true`.
        const mapped = map.mapped as Mutable<boolean[]>
        for (const offset of neighbours9(map.width)) {
          const mappedCell = heapTarget + offset
          if (mappedCell >= 0 && mappedCell < mapped.length) mapped[mappedCell] = true
        }
        this.emit('item', hero, null, { action: 'disarm-trap-heap', targetCell: heapTarget, itemCount: trapHeap.itemIds.length }, cell, heapTarget)
      }
    }
    if (hero.pos !== cell || hero.flying) return
    const id = hero.equipment.weapon
    if (!id) return
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.cursed) return
    const distances = new Map<number, number>([[cell, 0]])
    const queue = [cell]
    while (queue.length > 0) {
      const current = queue.shift()!
      const distance = distances.get(current)!
      if (distance >= 20) continue
      for (const offset of neighbours4(map.width)) {
        const next = current + offset
        if (next < 0 || next >= map.terrain.length || distances.has(next) || !map.passable[next]) continue
        distances.set(next, distance + 1)
        queue.push(next)
      }
    }
    const occupied = new Set(this.occupied(hero.id))
    const candidates = [...distances.entries()]
      .filter(([candidate, distance]) => distance >= 10 && distance <= 20 && map.passable[candidate] && !occupied.has(candidate))
      .map(([candidate]) => candidate)
      .sort((a, b) => a - b)
    if (candidates.length === 0) return
    const target = candidates[this.random.Int(candidates.length)]!
    ;(hero.equipment as { weapon: string | null }).weapon = null
    ;(item as Mutable<ItemState>).location = { kind: 'heap', levelId: this.w.currentLevelId, cell: target }
    let heap = map.heaps.find(entry => entry.cell === target)
    if (!heap) {
      heap = { cell: target, type: 'heap', seen: true, itemIds: [], components: [] }
      ;(map as { heaps: typeof map.heaps }).heaps = [...map.heaps, heap]
    }
    ;(heap as Mutable<typeof heap>).itemIds = [...heap.itemIds, id]
    this.emit('item', hero, null, { action: 'disarm-trap', itemId: id, targetCell: target }, cell, target)
  }

/**
   * `CursingTrap.curse(Hero)`: curse one equipped, currently non-cursed item,
   * preferring the weapon then armor (upstream also has a second weapon slot and
   * random curse enchantments, which are not ported).
   */
export function cursingTrapImpl(this: Engine, cell: number): void {
    const hero = this.w.hero
    if (hero.pos !== cell || hero.flying) return
    const slots: readonly EquipmentSlot[] = ['weapon', 'armor', 'ring', 'misc', 'artifact']
    const candidates = slots
      .map(slot => ({ slot, item: this.w.items.find(entry => entry.id === hero.equipment[slot]) }))
      .filter((entry): entry is { slot: EquipmentSlot; item: Mutable<ItemState> } => !!entry.item && !entry.item.cursed)
    if (candidates.length === 0) return
    const chosen = candidates[0]!.item
    chosen.cursed = true
    chosen.cursedKnown = true
    this.emit('item', hero, null, { action: 'curse-trap', itemId: chosen.id, typeId: chosen.typeId }, cell, cell)
  }

/**
 * `TeleportationTrap.activate`: every character and plain heap in the 3x3
 * neighbourhood is relocated, one `teleportChar`/`randomRespawnCell` draw per
 * entry in `NEIGHBOURS9` order.
 */
function relocateAroundImpl(this: Engine, cell: number): void {
  const map = this.map()
  for (const offset of neighbours9(map.width)) {
    const charCell = cell + offset
    const actor = [this.w.hero, ...this.w.mobs].find(entry => entry.active && entry.hp > 0 && entry.levelId === map.id && entry.pos === charCell)
    if (actor && this.teleportChar(actor as Mutable<CharState>, 'teleport-trap')) {
      // `Thief`-style HUNTING mobs lose their chase when dumped elsewhere.
      if (actor.kind === 'mob' && (actor as MobState).ai === 'hunting') (actor as Mutable<MobState>).ai = 'wandering'
    }
    const heap = map.heaps.find(entry => entry.cell === charCell && entry.type === 'heap')
    if (!heap) continue
    const landing = this.randomRespawnCell(null)
    if (landing === -1) continue
    placeHeapImpl.call(this, heap as Mutable<HeapState>, landing, cell)
    this.emit('item', this.w.hero, null, { action: 'teleport-trap-heap', targetCell: landing }, charCell, landing)
  }
}

/**
   * `WarpingTrap` = TeleportationTrap over the 3x3 neighbourhood plus a map
   * memory wipe when the hero is adjacent (wipe first, then relocate).
   */
export function warpingTrapImpl(this: Engine, cell: number): void {
    const map = this.map()
    const width = map.width
    // `WarpingTrap.activate` wipes the hero's map memory BEFORE `super.activate()`
    // runs the TeleportationTrap body.
    const wipe = Math.max(Math.abs(this.w.hero.pos % width - cell % width), Math.abs(Math.floor(this.w.hero.pos / width) - Math.floor(cell / width))) <= 1
    if (wipe) {
      ;(map.visited as boolean[]).fill(false)
      ;(map.mapped as boolean[]).fill(false)
    }
    relocateAroundImpl.call(this, cell)
    if (wipe) {
      // `GameScene.updateFog()` + `Dungeon.observe()` re-mark the hero's view.
      this.refreshVision()
      ;(map as Mutable<MapState>).mapped = map.mapped.map((seen, index) => seen || map.heroFov[index] === true)
    }
  }

/**
   * `GeyserTrap`: flood reachable cells within 2 (distance-2 cells have a 2/3
   * chance), clear Fire from them, damage FIERY characters, detach Burning and
   * knock characters up to 2 cells away from the trap. Collision damage from
   * the upstream BlastWave throw is not modelled.
   */
export function geyserTrapImpl(this: Engine, cell: number, centerDirection?: number): void {
    const map = this.map()
    const width = map.width
    const distances = new Map<number, number>([[cell, 0]])
    const queue = [cell]
    while (queue.length > 0) {
      const current = queue.shift()!
      const distance = distances.get(current)!
      if (distance >= 2) continue
      for (const offset of neighbours4(width)) {
        const next = current + offset
        if (next < 0 || next >= map.terrain.length || distances.has(next) || map.solid[next]) continue
        distances.set(next, distance + 1)
        queue.push(next)
      }
    }
    const flooded = [...distances.entries()]
      .filter(([candidate, distance]) => !map.solid[candidate] && (distance < 2 || this.random.Int(3) > 0))
      .map(([candidate]) => candidate)
      .sort((a, b) => a - b)
    for (const candidate of flooded) this.setTerrain(candidate, Terrain.WATER)
    const floodedSet = new Set(flooded)
    const hazards = (map.hazards ?? []) as readonly { kind: string; cells: readonly number[]; intensity?: readonly number[] }[]
    const fires = hazards.filter(hazard => hazard.kind === 'fire')
    if (fires.length > 0) {
      const kept = fires.flatMap(hazard => {
        const cells: number[] = []
        const intensity: number[] = []
        hazard.cells.forEach((candidate, index) => {
          if (!floodedSet.has(candidate)) { cells.push(candidate); intensity.push(hazard.intensity?.[index] ?? 1) }
        })
        return cells.length > 0 ? [{ ...hazard, cells, intensity }] : []
      })
      ;(map as { hazards?: readonly unknown[] }).hazards = [...hazards.filter(hazard => hazard.kind !== 'fire'), ...kept] as typeof map.hazards
    }

    const occupied = new Set(this.occupied())
    const push = (actor: Mutable<CharState>, dx: number, dy: number): void => {
      let target = actor.pos
      for (let step = 0; step < 2; step++) {
        const x = target % width + dx
        const y = Math.floor(target / width) + dy
        if (x < 0 || x >= width || y < 0 || y >= map.height) break
        const next = x + y * width
        if (!map.passable[next] || occupied.has(next)) break
        target = next
      }
      if (target === actor.pos) return
      occupied.delete(actor.pos)
      occupied.add(target)
      const from = actor.pos
      this.move(actor, target)
      this.emit('buff', actor, null, { action: 'geyser-knockback' }, from, target)
    }
    const affected = [this.w.hero, ...this.w.mobs].filter(actor => actor.active && actor.hp > 0 && actor.levelId === this.w.currentLevelId)
    for (const actor of affected) {
      const dx = actor.pos % width - cell % width
      const dy = Math.floor(actor.pos / width) - Math.floor(cell / width)
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 1) continue
      const definition = this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined
      if (definition?.properties?.includes('FIERY')) {
        let damage = this.random.NormalIntRange(5 + map.depth, 10 + map.depth * 2)
        if (actor.pos !== cell) damage = Math.floor(damage * 0.67)
        this.damage(actor, damage, null, false, { sourceBuff: 'trap:geyser' })
      }
      if (actor.hp <= 0) continue
      this.removeBuffs(actor, 'buff:burning')
      if (actor.pos === cell) {
        // `GeyserTrap.centerKnockBackDirection` from AquaBrew's trajectory wins;
        // otherwise the hero picks a random direction whose two-cell path is
        // avoid-free, and mobs pick any random NEIGHBOURS8 direction.
        const avoid = this.levelAvoid()
        const candidates = neighbours8(width)
          .filter(offset => {
            const first = cell + offset
            const second = cell + offset + offset
            return this.validCell(first) && this.validCell(second) && !avoid[first] && !avoid[second]
          })
          .map(offset => ({
            x: Math.sign((cell + offset) % width - cell % width),
            y: Math.sign(Math.floor((cell + offset) / width) - Math.floor(cell / width)),
          }))
        let direction: { x: number; y: number } | undefined
        if (centerDirection !== undefined && this.validCell(centerDirection)) {
          direction = {
            x: Math.sign(centerDirection % width - cell % width),
            y: Math.sign(Math.floor(centerDirection / width) - Math.floor(cell / width)),
          }
        } else if (actor.kind === 'hero') {
          if (candidates.length > 0) direction = candidates[this.random.Int(candidates.length)]
        } else {
          const offset = neighbours8(width)[this.random.Int(8)]!
          direction = {
            x: Math.sign((cell + offset) % width - cell % width),
            y: Math.sign(Math.floor((cell + offset) / width) - Math.floor(cell / width)),
          }
        }
        if (!direction || (direction.x === 0 && direction.y === 0)) continue
        push(actor, direction.x, direction.y)
      } else {
        push(actor, Math.sign(dx), Math.sign(dy))
      }
    }
    this.emit('terrain', this.w.hero, null, { action: 'geyser', cells: flooded }, cell, cell)
  }

/**
   * `DistortionTrap`: 3-5 mobs drawn from random non-boss depths. The upstream
   * special second summon (Wraith/Piranha/Mimic/Statue) and fourth rare-alt
   * branch are not modelled; each slot uses the normal depth rotation.
   */
export function distortionTrapImpl(this: Engine, cell: number): void {
    let count = 3
    if (this.random.Int(2) === 0) {
      count++
      if (this.random.Int(2) === 0) count++
    }
    const map = this.map()
    const occupied = new Set(this.occupied())
    const candidates: number[] = []
    for (const offset of neighbours8(map.width)) {
      const candidate = cell + offset
      if (candidate < 0 || candidate >= map.terrain.length || occupied.has(candidate)) continue
      if (!map.passable[candidate] && !map.pit[candidate]) continue
      candidates.push(candidate)
    }
    const summoned: number[] = []
    const summonCells: number[] = []
    while (count > 0 && candidates.length > 0) {
      const index = this.random.Int(candidates.length)
      const spawn = candidates.splice(index, 1)[0]!
      let floor = this.random.Int(25)
      while (floor === 5 || floor === 10 || floor === 15 || floor === 20) floor = this.random.Int(25)
      const rotation = createMobRotation(this.random, floor, this.trinketLevel(TRINKET_IDS.ratSkull))
      const drawn = drawMobFromRotation(this.random, floor, rotation, this.trinketLevel(TRINKET_IDS.ratSkull))
      const typeId = drawn.typeId
      const definition = this.dep.definitions.get(typeId)
      count--
      if (!definition || definition.status === 'unimplemented') continue
      const mob = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, spawn, this.random)) as Mutable<MobState>
      if (drawn.lootCategory) mob.lootCategory = drawn.lootCategory
      this.applyChampionRoll(mob, drawn.championType, this.artifactScalingDepth())
      if (mob.ai !== 'passive') mob.ai = 'wandering'
      mob.time = this.w.scheduler.now + 2
      this.w.mobs.push(mob)
      map.mobIds.push(mob.id)
      this.w.scheduler.actorOrder.push(mob.id)
      this.ascensionOnMobAdded(mob)
      summoned.push(mob.id)
      summonCells.push(spawn)
      this.emit('buff', this.w.hero, mob, { action: 'distortion-trap', typeId: mob.typeId, floor }, cell, spawn)
    }
    for (const spawn of summonCells) if (this.trapTypeAt(spawn) !== null) this.triggerTrap(spawn)
    if (summoned.length > 0) this.emit('buff', this.w.hero, null, { action: 'distortion-trap-summoned', mobIds: summoned }, cell, cell)
  }

/** Detach every active buff of one content type from a character. */
export function removeBuffsImpl(this: Engine, target: Mutable<CharState>, typeId: string): void {
    const removed = this.w.actors.filter(actor => actor.active && actor.typeId === typeId && target.buffIds.includes(actor.id))
    for (const buff of removed) {
      buff.active = false
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
    }
    if (removed.length > 0) this.w.actors = this.w.actors.filter(actor => !removed.includes(actor))
  }

/**
   * `PitfallTrap`/`Chasm`: on regular floors, non-flying characters and plain
   * heaps in the 3x3 neighbourhood fall. Mobs die; the hero drops to the next
   * depth and takes Chasm.heroLand damage (cripple + bleed + max(HP/2,
   * NormalIntRange(HP/2, HT/4))). Upstream delays the collapse by one tick and
   * opens the floor visually; this port resolves it immediately.
   */
export function pitfallTrapImpl(this: Engine, cell: number): void {
    const map = this.map()
    if (map.depth >= 25 || map.depth === 5 || map.depth === 10 || map.depth === 15 || map.depth === 20 || map.branch !== 0) return
    const width = map.width
    const cells = neighbours9(width)
      .map(offset => cell + offset)
      .filter(candidate => candidate >= 0 && candidate < map.terrain.length && (!map.solid[candidate] || map.passable[candidate]))
    let heroFell = false
    for (const candidate of cells) {
      const actor = this.actorAt(candidate)
      if (!actor || actor.flying) continue
      if (actor.kind === 'mob') {
        const definition = this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined
        if (actor.alignment === 'neutral' && definition?.properties?.includes('IMMOVABLE')) continue
        this.die(actor, { cause: 'chasm' })
      } else {
        heroFell = true
      }
    }
    const lostHeaps = map.heaps.filter(heap => heap.type === 'heap' && cells.includes(heap.cell))
    if (lostHeaps.length > 0) {
      const lostIds = new Set(lostHeaps.flatMap(heap => heap.itemIds))
      ;(map as { heaps: typeof map.heaps }).heaps = map.heaps.filter(heap => !lostHeaps.includes(heap))
      this.w.items = this.w.items.filter(item => !lostIds.has(item.id))
      this.emit('item', null, null, { action: 'pitfall-destroy', cells: lostHeaps.map(heap => heap.cell) }, cell, cell)
    }
    if (!heroFell) return
    this.heroLandAfterFall(cell)
  }

/**
   * `Chasm.heroLand` after dropping one floor. Shared by PitfallTrap and by a
   * blast-wave knockback that pushes the hero onto a chasm.
   */
export function heroLandAfterFallImpl(this: Engine, fellFrom: number): void {
    const map = this.map()
    const nextDepth = map.depth + 1
    // `InterlevelScene.fall()` keeps the branch and always increments depth.
    // Main branch depth 26 is LastLevel; side-branch 14->15 and 19->20 are the
    // only reachable DeadEndLevel cases in the ported 1..26 depth range.
    const supported = nextDepth <= 26 && (map.branch === 0 || (map.branch === 1 && (nextDepth === 15 || nextDepth === 20)))
    if (!supported) {
      this.emit('log', this.w.hero, null, { action: 'pitfall-unimplemented', cell: fellFrom }, this.w.hero.pos, fellFrom)
      return
    }
    // `Chasm.heroFall` arms `InterlevelScene.fallIntoPit` only when the hero
    // dropped inside a WeakFloorRoom, and consumes the Distant Well landmark.
    const fallIntoPit = generationRoomAtImpl(map, fellFrom)?.type === 'SpecialRoom:weak-floor'
    if (fallIntoPit) this.unnoteLandmark('DISTANT_WELL', map.depth)
    const hero = this.w.hero
    this.changeFloor(nextDepth as Depth, null, map.branch, undefined, fallIntoPit)
    if (this.w.phase.kind === 'ended') return
    // `Chasm.heroLand`: FeatherBuff.processFall spends 10 turns and absorbs the
    // whole fall (no cripple/bleed/damage). Detach once the budget is gone.
    const feather = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:feather-fall' && actor.components[0]?.data.targetId === hero.id)
    if (feather) {
      const left = Number(feather.components[0]!.data.left ?? 0) - 10
      this.emit('buff', hero, null, { action: 'feather-fall', left: Math.max(0, left) }, hero.pos, hero.pos)
      if (left <= 0) {
        feather.active = false
        hero.buffIds = hero.buffIds.filter(id => id !== feather.id)
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== feather.id)
        this.w.actors = this.w.actors.filter(actor => actor.id !== feather.id)
      } else {
        feather.components[0]!.data.left = left
      }
      return
    }
    this.addBuff(hero, 'cripple', 10)
    const ratio = hero.ht > 0 ? hero.hp / hero.ht : 0
    // `Chasm.heroLand`: `Bleeding.set(..., Chasm.class)` — the source only
    // gates `Badges.validateDeathFromFalling` when the bleed kills the hero.
    const bleedLevel = Math.max(1, Math.round(hero.ht / (6 + 6 * ratio)))
    this.addBuff(hero, 'bleeding', bleedLevel)
    this.markBleedSource(hero, 'chasm', bleedLevel)
    const damage = Math.max(Math.floor(hero.hp / 2), this.random.NormalIntRange(Math.floor(hero.hp / 2), Math.floor(hero.ht / 4)))
    this.damage(hero, damage, null, false, { sourceBuff: 'chasm' })
    this.emit('level', hero, null, { action: 'pitfall-fall', depth: map.depth + 1, shake: SHAKE_PITFALL }, fellFrom, hero.pos)
  }

/**
 * `SinkHole`: `DelayedPit` positions are every cell within path-distance 5 of
 * the hero where `!solid || passable`. The pit resolves on the next hero turn.
 */
export function scheduleSinkHoleImpl(this: Engine, ignoreAllies: boolean): void {
    const map = this.map()
    const passable = map.solid.map((solid, cell) => !solid || !!map.passable[cell])
    const walkable = map.solid.map((solid, cell) => !solid || !!map.passable[cell])
    const distances = distanceMap(map.width, map.height, this.w.hero.pos, passable, 5)
    const positions: number[] = []
    for (let cell = 0; cell < map.terrain.length; cell++) {
      if (distances[cell] !== UNREACHABLE && walkable[cell]) positions.push(cell)
    }
    ;(this.w.hero as Mutable<HeroState>).delayedPit = { positions, depth: map.depth, branch: map.branch, ignoreAllies }
  }

/** `PitfallTrap.DelayedPit.act` on the next hero turn. Returns true on a floor change. */
export function tickDelayedPitImpl(this: Engine): boolean {
    const hero = this.w.hero
    const pit = hero.delayedPit
    if (!pit) return false
    delete (hero as Mutable<HeroState>).delayedPit
    const map = this.map()
    if (pit.depth !== map.depth || pit.branch !== map.branch) return false
    let heroFell = false
    for (const cell of pit.positions) {
      if (cell < 0 || cell >= map.terrain.length || (map.solid[cell] && !map.passable[cell])) continue
      const actor = this.actorAt(cell)
      if (actor && !actor.flying) {
        const definition = this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined
        const neutralImmovable = actor.alignment === 'neutral' && definition?.properties?.includes('IMMOVABLE')
        const ignoredAlly = actor.alignment === 'ally' && pit.ignoreAllies
        if (!neutralImmovable && !ignoredAlly) {
          if (actor.kind === 'hero') heroFell = true
          else this.die(actor, { cause: 'chasm' })
        }
      }
      if (!pit.ignoreAllies) {
        const heap = map.heaps.find(entry => entry.cell === cell && entry.type === 'heap')
        if (heap) {
          const lostIds = new Set(heap.itemIds)
          ;(map as { heaps: readonly HeapState[] }).heaps = map.heaps.filter(entry => entry !== heap)
          this.w.items = this.w.items.filter(item => !lostIds.has(item.id))
          this.emit('item', null, null, { action: 'pitfall-destroy', cells: [cell] }, cell, cell)
        }
      }
    }
    if (!heroFell) return false
    this.heroLandAfterFall(hero.pos)
    return true
  }
