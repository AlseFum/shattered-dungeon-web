/**
 * Boss floors: Tengu, DM-300, Dwarf King, Yog — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { WHITE_SCREEN_FLASH, SHAKE_CAVES_SEAL, SHAKE_DM300_DIG, SHAKE_DM300_ROCKS, type Mutable, type JsonObject, type MapState, type ItemState, type ComponentState, type MobState, type CharState, type ContentId, type LevelId } from './contracts'
import { type PrisonFightState, PRISON_TENGU_CELL, PRISON_WIDTH, PRISON_SAFE_ITEM_CELL, PRISON_INITIAL_KEY_CELL, CAVES_PYLON_CELLS, CITY_BOTTOM_DOOR, HALLS_EXIT_CELL, PRISON_TENGU_CENTER, CAVES_ENTRANCE_CELL, CITY_THRONE_CELL, HALLS_BOSS_CELL, CAVES_DIGGABLE, CAVES_GATE, CITY_TOP_DOOR, CITY_PEDESTAL_CELLS } from './engine-geometry'
import { type PrisonBossPhase, buildPrisonBossLevel } from './boss-levels'
import { clone } from './validation'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { neighbours8, ballistica, BallisticaFlags, trueDistance, neighbours9 } from './grid'
import { detonateAt } from './engine-bombs'
import { yogRegularSummonSequence, dwarfKingSummonKind, dwarfKingPhase3SummonDelay, dwarfKingCooldownRange, dwarfKingSummonDelay, dwarfKingPhase2Plan, dwarfKingKingDamagerDamage, dwarfKingLockTimeForDamage, yogDeathGazeRange } from './challenges'
import { type VaultSentryChar, vaultSentryAct } from './vault-sentry'
import { vaultLaserAct } from './vault-laser'
import { consumeVaultHazardFreebieImpl } from './engine-imp-vault'
import { ensureCityImpShopImpl } from './engine-shop'
import { seedForDepth } from './generation'
import { GameRandom } from './random'
import { lockedFloorAddTime } from './survival'
import { deferredTick } from './viscosity'

export function bossArenaDataImpl(this: Engine): Mutable<JsonObject> | undefined {
    const component = this.map().components.find(entry => entry.typeId === 'engine:boss-arena')
    return component ? component.data as Mutable<JsonObject> : undefined
  }

export function prisonFightStateImpl(this: Engine): PrisonFightState {
    const value = this.bossArenaData()?.prisonState
    return value === 'fight_start' || value === 'pause' || value === 'arena' || value === 'won' ? value : 'start'
  }

export function setPrisonFightStateImpl(this: Engine, state: PrisonFightState): void {
    const data = this.bossArenaData()
    if (data) data.prisonState = state
  }

export function prisonInsideImpl(this: Engine, cell: number, area: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }): boolean {
    const x = cell % this.map().width
    const y = Math.floor(cell / this.map().width)
    return x >= area.left && x < area.right && y >= area.top && y < area.bottom
  }

export function randomTenguCellPosImpl(this: Engine): number {
    return this.random.IntRange(PRISON_TENGU_CELL.left + 1, PRISON_TENGU_CELL.right - 2)
      + this.random.IntRange(PRISON_TENGU_CELL.top + 1, PRISON_TENGU_CELL.bottom - 2) * PRISON_WIDTH
  }

/**
   * Items in a cell area are not deleted by `clearEntities`; upstream keeps them
   * in `storedItems` and drops them into the new arena at the end. Parking them
   * on one safe heap keeps every `ItemLocation.heap` valid across save/load.
   */
export function storePrisonItemsImpl(this: Engine, area: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } | null): void {
    const map = this.map() as Mutable<MapState>
    const moving = map.heaps.filter(heap => area === null || this.prisonInside(heap.cell, area))
    if (moving.length === 0) return
    let target = map.heaps.find(heap => heap.cell === PRISON_SAFE_ITEM_CELL)
    if (!target) {
      target = { cell: PRISON_SAFE_ITEM_CELL, type: 'heap', seen: false, itemIds: [], components: [] }
      map.heaps.push(target)
    }
    for (const heap of moving) {
      if (heap === target) continue
      for (const id of heap.itemIds) {
        const item = this.w.items.find(entry => entry.id === id)
        if (item) (item as Mutable<ItemState>).location = { kind: 'heap', levelId: map.id, cell: PRISON_SAFE_ITEM_CELL }
        ;(target.itemIds as string[]).push(id)
      }
      ;(heap.itemIds as string[]).length = 0
    }
    map.heaps = map.heaps.filter(heap => heap.itemIds.length > 0)
  }

/** `clearEntities(area)`: destroy non-Tengu mobs, store items, clear plants. */
export function clearPrisonEntitiesImpl(this: Engine, area: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } | null): void {
    const map = this.map() as Mutable<MapState>
    this.storePrisonItems(area)
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== map.id || mob.typeId === 'mob:tengu') continue
      if (area !== null && !this.prisonInside(mob.pos, area)) continue
      mob.active = false
      mob.hp = 0
      ;(map as { mobIds: number[] }).mobIds = map.mobIds.filter(id => id !== mob.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id)
    }
    if (area === null) {
      ;(map as { plants?: readonly unknown[] }).plants = []
    } else if (map.plants) {
      ;(map as { plants?: readonly { readonly pos: number }[] }).plants = map.plants.filter(plant => !this.prisonInside(plant.pos, area))
    }
  }

/** Replace a 32x32 prison map with one immutable upstream phase. */
export function applyPrisonBossPhaseImpl(this: Engine, phase: PrisonBossPhase, target?: Mutable<MapState>): void {
    const layout = buildPrisonBossLevel(phase)
    const map = target ?? this.map() as Mutable<MapState>
    map.terrain = [...layout.terrain]
    map.passable = [...layout.passable]
    map.solid = [...layout.solid]
    map.water = [...layout.water]
    map.pit = [...layout.pit]
    map.heroFov = new Array<boolean>(map.terrain.length).fill(false)
    map.visited = new Array<boolean>(map.terrain.length).fill(false)
    map.mapped = new Array<boolean>(map.terrain.length).fill(false)
    map.hazards = []
    map.transitions = layout.transitions.map((transition, index) => ({
      id: `transition:${transition.kind}:${index}`,
      cells: [...transition.cells],
      destinationDepth: transition.destinationDepth,
      destinationBranch: transition.destinationBranch,
      destinationCell: null,
      kind: transition.kind,
    }))
    const traps = (map.components as Mutable<ComponentState>[]).find(entry => entry.typeId === 'engine:traps')
    if (traps) traps.data.traps = []
  }

/**
   * Runtime-only boss initialization for a freshly generated floor. The pure
   * generator cannot know that Tengu waits behind his locked door or that the
   * four pylons start neutral.
   */
export function initializeBossFloorStateImpl(this: Engine, map: MapState, mobs: readonly MobState[]): void {
    if (map.typeId === 'level:prison-boss') {
      const component = map.components.find(entry => entry.typeId === 'engine:boss-arena')
      if (component && component.data.prisonState === undefined) (component.data as Mutable<JsonObject>).prisonState = 'start'
      const tengu = mobs.find(mob => mob.typeId === 'mob:tengu')
      if (tengu) {
        const target = tengu as Mutable<MobState>
        target.ai = 'passive'
        target.alerted = false
        target.enemySeen = false
        target.target = null
        target.tenguPhase = 0
        target.tenguJumps = 0
        target.tenguAbilitiesUsed = 0
        target.tenguAbilityCooldown = 2
        delete target.tenguLastAbility
      }
      // `PrisonBossLevel.createItems` drops one IronKey(10) somewhere in the
      // four start cells; a fixed cell keeps generation deterministic.
      const hasKey = this.w.items.some(item => item.typeId === 'item:iron-key'
        && item.location.kind === 'heap' && item.location.levelId === map.id)
      if (!hasKey && map.passable[PRISON_INITIAL_KEY_CELL]) {
        const id = `item:${this.saveData.payload.nextItemSequence++}`
        const item = this.dep.createItem('item:iron-key', id,
          { kind: 'heap', levelId: map.id, cell: PRISON_INITIAL_KEY_CELL }, 1, { depth: 10 })
        this.w.items.push(clone(item) as Mutable<ItemState>)
        let heap = map.heaps.find(entry => entry.cell === PRISON_INITIAL_KEY_CELL) as Mutable<MapState['heaps'][number]> | undefined
        if (!heap) {
          heap = { cell: PRISON_INITIAL_KEY_CELL, type: 'heap', seen: false, itemIds: [], components: [] } as Mutable<MapState['heaps'][number]>
          ;(map.heaps as Mutable<MapState['heaps'][number]>[]).push(heap)
        }
        ;(heap.itemIds as string[]).push(id)
      }
    }
    if (map.typeId === 'level:caves-boss') {
      const dm = mobs.find(mob => mob.typeId === 'mob:dm300')
      if (dm) {
        const target = dm as Mutable<MobState>
        target.ai = 'passive'
        target.alerted = false
        target.enemySeen = false
        target.target = null
        target.dm300Phase = 0
        target.dm300Supercharged = false
        target.dm300Cooldown = this.random.NormalIntRange(5, 9)
        delete target.dm300LastAbility
      }
      for (const mob of mobs) {
        if (mob.typeId !== 'mob:pylon') continue
        const pylon = mob as Mutable<MobState>
        pylon.ai = 'passive'
        pylon.alignment = 'neutral'
        pylon.pylonActive = false
        // `Pylon.targetNeighbor = Random.Int(8)` at construction.
        pylon.pylonRotation = this.random.Int(8)
      }
    }
    if (map.typeId === 'level:city-boss') {
      const king = mobs.find(mob => mob.typeId === 'mob:dwarf-king')
      if (king) {
        const target = king as Mutable<MobState>
        target.ai = 'sleeping'
        target.alerted = false
        target.enemySeen = false
        target.target = null
        target.dwarfPhase = 1
        target.dwarfSummonsMade = 0
        target.dwarfSummonCooldown = 0
        target.dwarfAbilityCooldown = 0
        target.dwarfLastAbility = 0
        target.dwarfSummons = []
        target.dwarfLifelinkIds = []
        target.dwarfBarrierPartial = 0
      }
    }
    if (map.typeId === 'level:halls-boss') {
      const yog = mobs.find(mob => mob.typeId === 'mob:yog')
      if (yog) {
        const target = yog as Mutable<MobState>
        target.ai = 'passive'
        target.alerted = false
        target.enemySeen = false
        target.target = null
        target.yogPhase = 0
        target.yogSummonCooldown = 0
        target.yogAbilityCooldown = 0
      }
    }
  }

/** `Level.occupyCell` boss hooks for the depth-10 and depth-15 maps. */
export function bossArenaEntryImpl(this: Engine): boolean {
    const map = this.map()
    const hero = this.w.hero
    if (map.typeId === 'level:prison-boss') {
      const state = this.prisonFightState()
      const y = Math.floor(hero.pos / map.width)
      if (state === 'start' && y > PRISON_TENGU_CELL.top) { this.startTenguFight(); return true }
      if (state === 'pause' && y <= 8) { this.enterTenguArena(); return true }
      return false
    }
    if (map.typeId === 'level:caves-boss' && !map.locked) {
      const dm = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:dm300')
      if (dm && this.distance(hero.pos, CAVES_PYLON_CELLS.reduce((best, cell) => this.distance(hero.pos, cell) < this.distance(hero.pos, best) ? cell : best, CAVES_PYLON_CELLS[0]!)) <= 3) {
        this.sealCavesBossArena()
        return true
      }
    }
    if (map.typeId === 'level:city-boss' && !map.locked && hero.pos < CITY_BOTTOM_DOOR) {
      this.sealCityBossArena()
      return true
    }
    if (map.typeId === 'level:halls-boss' && !map.locked) {
      const entrance = this.hallsEntranceCell()
      if (entrance >= 0 && map.terrain[entrance] === Terrain.ENTRANCE && map.terrain[HALLS_EXIT_CELL] !== Terrain.EXIT
        && this.distance(hero.pos, entrance) >= 2) {
        this.sealHallsBossArena()
        return true
      }
    }
    return false
  }

export function startTenguFightImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    if (this.prisonFightState() !== 'start') return
    const tengu = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:tengu') as Mutable<MobState> | undefined
    if (!tengu) return
    const occupied = new Set(this.occupied(tengu.id))
    let cell = PRISON_TENGU_CENTER
    if (occupied.has(cell)) {
      const candidates = neighbours8(map.width).map(offset => cell + offset).filter(candidate => map.passable[candidate] && !occupied.has(candidate))
      if (candidates.length > 0) cell = candidates[this.random.Int(candidates.length)]!
      else return
    }
    map.locked = true
    this.ensureLockedFloor()
    this.setTerrain(PRISON_TENGU_CELL.left + 4 + PRISON_TENGU_CELL.top * map.width, Terrain.LOCKED_DOOR)
    tengu.pos = cell
    tengu.previousPos = cell
    tengu.ai = 'hunting'
    tengu.alignment = 'enemy'
    tengu.enemySeen = true
    tengu.alerted = true
    tengu.target = this.w.hero.pos
    tengu.tenguPhase = 0
    this.setPrisonFightState('fight_start')
    if (!(map.mobIds as readonly number[]).includes(tengu.id)) (map.mobIds as number[]).push(tengu.id)
    if (!this.w.scheduler.actorOrder.includes(tengu.id)) this.w.scheduler.actorOrder.push(tengu.id)
    this.refreshVision()
    this.emit('level', tengu, this.w.hero, { action: 'tengu-fight-start', flash: WHITE_SCREEN_FLASH }, cell, this.w.hero.pos)
    this.emit('buff', tengu, this.w.hero, { action: 'notice' }, cell, this.w.hero.pos)
  }

export function enterTenguArenaImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    const tengu = this.w.mobs.find(mob => mob.levelId === map.id && mob.typeId === 'mob:tengu' && mob.hp > 0) as Mutable<MobState> | undefined
    if (!tengu) return
    this.clearPrisonEntities(null)
    this.applyPrisonBossPhase('arena')
    // `progress()` FIGHT_PAUSE only places Tengu; the hero keeps the cell that
    // triggered the arena switch (the top of the start hallway, y <= 8).
    tengu.pos = 10 + 3 * map.width
    tengu.previousPos = tengu.pos
    tengu.active = true
    tengu.ai = 'hunting'
    tengu.alignment = 'enemy'
    tengu.enemySeen = true
    tengu.alerted = true
    tengu.target = this.w.hero.pos
    tengu.tenguPhase = 1
    this.setPrisonFightState('arena')
    map.locked = true
    this.ensureLockedFloor()
    if (!(map.mobIds as readonly number[]).includes(tengu.id)) (map.mobIds as number[]).push(tengu.id)
    if (!this.w.scheduler.actorOrder.includes(tengu.id)) this.w.scheduler.actorOrder.push(tengu.id)
    this.refreshVision()
    this.emit('level', tengu, this.w.hero, { action: 'tengu-arena', flash: WHITE_SCREEN_FLASH }, tengu.pos, this.w.hero.pos)
    this.emit('buff', tengu, this.w.hero, { action: 'notice' }, tengu.pos, this.w.hero.pos)
  }

/** `Tengu.canUseAbility` + `useAbility` for one visible arena turn. */
export function tenguTryAbilityImpl(this: Engine, tengu: Mutable<MobState>): boolean {
    const used = tengu.tenguAbilitiesUsed ?? 0
    const jumps = tengu.tenguJumps ?? 0
    // 1 base use + 2 per arena jump, plus 2 more for jumps 3 and 4.
    const targetUses = 1 + 2 * jumps + Math.max(0, jumps - 2)
    if (used >= targetUses) return false
    let cooldown = (tengu.tenguAbilityCooldown ?? 2) - 1
    const behind = targetUses - used
    if (behind >= 4) cooldown = 0
    else if (behind >= 3) { if (cooldown === -1 || cooldown > 1) cooldown = 1 }
    else if (cooldown === -1) cooldown = 1 + this.random.Int(4)
    tengu.tenguAbilityCooldown = cooldown
    if (cooldown !== 0) return false
    let ability: 'bomb' | 'shocker' | 'fire'
    if (used === 0) ability = 'bomb'
    else if (used === 1) ability = 'shocker'
    else {
      do {
        const roll = this.random.Int(3)
        ability = roll === 0 ? 'bomb' : roll === 1 ? 'fire' : 'shocker'
      } while (ability === tengu.tenguLastAbility && this.random.Int(10) !== 0)
    }
    tengu.tenguAbilitiesUsed = used + 1
    tengu.tenguLastAbility = ability
    // `Tengu.ability*`: every ability is centred on the hero, and being hit by
    // one fails the prison-boss challenge and costs 100 score.
    if (this.w.hero.hp > 0) {
      const stats = this.stats() as { bossChallengeQualified?: boolean; bossChallengeFailed?: Record<string, boolean> }
      stats.bossChallengeQualified = false
      stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '10': true }
      this.addBossScore(1, -100)
    }
    if (ability === 'bomb') {
      this.emit('buff', tengu, this.w.hero, { action: 'tengu-bomb' }, tengu.pos, this.w.hero.pos)
      detonateAt(this.bombContext(), this.w.hero.pos, 2)
    } else if (ability === 'shocker') {
      this.emit('buff', tengu, this.w.hero, { action: 'tengu-shocker' }, tengu.pos, this.w.hero.pos)
      this.addHazard('electricity', this.cellsWithin(this.w.hero.pos, 2), 10)
    } else {
      this.emit('buff', tengu, this.w.hero, { action: 'tengu-fire' }, tengu.pos, this.w.hero.pos)
      this.igniteArea(this.w.hero.pos, 2)
    }
    const usesBehind = targetUses - (tengu.tenguAbilitiesUsed ?? 0)
    this.spend(tengu, usesBehind >= 4 ? 1 : 2)
    return true
  }

/** `Tengu.jump()` while `PrisonBossLevel.State.FIGHT_ARENA`. */
export function sealCavesBossArenaImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    if (map.locked) return
    const dm = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:dm300') as Mutable<MobState> | undefined
    if (!dm) return
    map.locked = true
    this.ensureLockedFloor()
    const data = this.bossArenaData()
    if (data && typeof data.sealedEntranceCell !== 'number') data.sealedEntranceCell = CAVES_ENTRANCE_CELL
    const entrance = CAVES_ENTRANCE_CELL
    if (this.w.hero.pos === entrance) {
      const candidates = neighbours8(map.width).map(offset => entrance + offset).filter(cell => map.passable[cell] && !this.occupied().includes(cell))
      if (candidates.length > 0) this.move(this.w.hero, candidates[this.random.Int(candidates.length)]!)
    }
    this.setTerrain(entrance, Terrain.WALL)
    const entranceHeap = map.heaps.find(heap => heap.cell === entrance)
    if (entranceHeap) {
      let cell = entrance
      for (let tries = 0; tries < 100 && (!map.passable[cell] || this.occupied().includes(cell)); tries++) cell = entrance + neighbours8(map.width)[this.random.Int(8)]!
      ;(entranceHeap as { cell: number }).cell = cell
      for (const id of entranceHeap.itemIds) {
        const item = this.w.items.find(entry => entry.id === id)
        if (item) (item as Mutable<ItemState>).location = { kind: 'heap', levelId: map.id, cell }
      }
    }
    dm.ai = 'hunting'
    dm.alignment = 'enemy'
    dm.enemySeen = true
    dm.alerted = true
    dm.target = this.w.hero.pos
    this.refreshVision()
    this.emit('level', dm, this.w.hero, { action: 'caves-boss-seal', shake: SHAKE_CAVES_SEAL }, dm.pos, this.w.hero.pos)
  }

export function sealCityBossArenaImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    if (map.locked) return
    const king = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:dwarf-king') as Mutable<MobState> | undefined
    if (!king) return
    map.locked = true
    this.ensureLockedFloor()
    this.setTerrain(CITY_BOTTOM_DOOR, Terrain.LOCKED_DOOR)
    // `CityBossLevel.seal`: items on the bottom door move one row down.
    const heap = map.heaps.find(entry => entry.cell === CITY_BOTTOM_DOOR)
    if (heap && heap.itemIds.length > 0) {
      const destination = CITY_BOTTOM_DOOR - map.width
      let target = map.heaps.find(entry => entry.cell === destination)
      if (!target) {
        target = { cell: destination, type: 'heap', seen: false, itemIds: [], components: [] }
        map.heaps.push(target)
      }
      for (const id of heap.itemIds) {
        ;(target.itemIds as string[]).push(id)
        const item = this.w.items.find(entry => entry.id === id)
        if (item) (item as Mutable<ItemState>).location = { kind: 'heap', levelId: map.id, cell: destination }
      }
      ;(heap.itemIds as string[]).length = 0
      map.heaps = map.heaps.filter(entry => entry.itemIds.length > 0)
      this.emit('item', king, null, { action: 'city-door-heap-moved', cell: destination }, king.pos, destination)
    }
    const heroAtThrone = this.w.hero.active && this.w.hero.hp > 0 && this.w.hero.pos === CITY_THRONE_CELL
    if (!heroAtThrone) {
      king.previousPos = king.pos
      king.pos = CITY_THRONE_CELL
    }
    king.dwarfPhase = 1
    king.dwarfSummonsMade = 0
    king.dwarfSummonCooldown = 0
    king.dwarfAbilityCooldown = 0
    king.dwarfLastAbility = 0
    king.dwarfSummons = []
    king.dwarfLifelinkIds = []
    king.dwarfLifelinkExpiries = []
    king.dwarfBarrierPartial = 0
    king.shielding = 0
    king.rooted = false
    king.ai = 'hunting'
    king.alignment = 'enemy'
    king.enemySeen = true
    king.alerted = true
    king.target = this.w.hero.pos
    if (!map.mobIds.includes(king.id)) map.mobIds.push(king.id)
    if (!this.w.scheduler.actorOrder.includes(king.id)) this.w.scheduler.actorOrder.push(king.id)
    this.refreshVision()
    this.emit('level', king, this.w.hero, { action: 'city-boss-seal' }, king.pos, this.w.hero.pos)
    this.emit('buff', king, this.w.hero, { action: 'notice' }, king.pos, this.w.hero.pos)
  }

export function sealHallsBossArenaImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    if (map.locked) return
    map.locked = true
    this.ensureLockedFloor()
    const entrance = this.hallsEntranceCell()
    if (entrance >= 0) this.setTerrain(entrance, Terrain.EMPTY_SP)
    let yog = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:yog') as Mutable<MobState> | undefined
    if (!yog) {
      const definition = this.dep.definitions.get('mob:yog')
      if (definition && definition.status !== 'unimplemented') {
        yog = clone(this.dep.createMob('mob:yog', this.w.scheduler.nextActorId++, map, HALLS_BOSS_CELL, this.random)) as Mutable<MobState>
        this.w.mobs.push(yog)
        map.mobIds.push(yog.id)
        this.w.scheduler.actorOrder.push(yog.id)
      }
    }
    if (!yog) return
    // `HallsBossLevel.seal` pushes any char already on Yog's cell away.
    const occupant = this.w.hero.pos === yog.pos && this.w.hero.active ? this.w.hero : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.id !== yog!.id && mob.pos === yog!.pos)
    if (occupant) {
      const candidates = neighbours8(map.width).map(offset => yog!.pos + offset)
        .filter(cell => cell >= 0 && cell < map.passable.length && map.passable[cell] && !this.occupied().includes(cell))
      if (candidates.length > 0) this.move(occupant as Mutable<CharState>, candidates[this.random.Int(candidates.length)]!)
    }
    yog.yogPhase = 0
    yog.yogSummonCooldown = 0
    yog.yogAbilityCooldown = 0
    yog.yogBeamTargets = []
    yog.yogBeamDelay = 0
    yog.yogRegularSummonIndex = 0
    yog.ai = 'hunting'
    yog.alignment = 'enemy'
    yog.enemySeen = true
    yog.alerted = true
    yog.target = this.w.hero.pos
    // Constructor-time lists: fist types use `seedCurDepth()+1`; regular
    // summons use the ordinary gameplay RNG stream and are shuffled.
    yog.yogFistSummons = this.rollYogFistSummons(map.depth)
    // `Statistics.spawnersAlive` counts Halls 21-24 DemonSpawners generated so
    // far. Killing them replaces YogRippers with Larva in the rotation; an
    // untouched run keeps all four YogRippers. STRONGER_BOSSES additionally swaps in
    // two YogRippers and alternates YogEye/YogScorpio; the sequence helper is
    // the pinned upstream rule in both cases.
    const spawnersAlive = Math.max(0, Math.min(4, Number(this.stats().spawnersAlive ?? 0)))
    const summonTypeId: Readonly<Record<string, ContentId>> = {
      'yog-ripper': 'mob:yog-ripper',
      'yog-eye': 'mob:yog-eye',
      'yog-scorpio': 'mob:yog-scorpio',
      larva: 'mob:larva',
    }
    const regular: ContentId[] = yogRegularSummonSequence(spawnersAlive, this.challengeMask())
      .map(kind => summonTypeId[kind]!)
    this.random.shuffle(regular)
    yog.yogRegularSummons = regular
    this.refreshVision()
    this.emit('level', yog, this.w.hero, { action: 'halls-boss-seal' }, yog.pos, this.w.hero.pos)
  }

/** `VaultSentry.act`: cycle scan dirs, zap visible ALLY characters, no movement. */
export function vaultSentryTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    const map = this.map()
    const sentryFov = this.dep.fieldOfView(map, mob.pos, 8)
    const chars: VaultSentryChar[] = [
      { id: this.w.hero.id, cell: this.w.hero.pos, alignment: this.w.hero.alignment, invisible: this.w.hero.invisible },
      ...this.w.mobs
        .filter(entry => entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.id !== mob.id)
        .map(entry => ({ id: entry.id, cell: entry.pos, alignment: entry.alignment, invisible: entry.invisible })),
    ]
    const result = vaultSentryAct({
      state: {
        pos: mob.pos,
        scanDirs: (mob.vaultSentryScanDirs ?? []).map(dir => [...dir]),
        scanDirIdx: mob.vaultSentryScanDirIdx ?? 0,
        scanLength: mob.vaultSentryScanLength ?? 4,
        scanWidth: mob.vaultSentryScanWidth ?? 90,
        curCooldown: mob.vaultSentryCooldown ?? 1,
        afterScanCooldown: mob.vaultSentryAfterScanCooldown ?? 1,
        scansAfterCooldown: mob.vaultSentryScansAfterCooldown ?? 1,
        scansMade: mob.vaultSentryScansMade ?? 0,
        recentZaps: mob.vaultSentryRecentZaps ?? [],
        giveWarning: mob.vaultSentryWarning ?? false,
      },
      world: { width: map.width, height: map.height, passable: map.passable, solid: map.solid },
      sentryFov,
      heroFov: map.heroFov,
      chars,
      rng: this.random,
    })
    mob.vaultSentryScanDirIdx = result.state.scanDirIdx
    mob.vaultSentryCooldown = result.state.curCooldown
    mob.vaultSentryScansMade = result.state.scansMade
    mob.vaultSentryRecentZaps = [...result.state.recentZaps]
    for (const zap of result.zaps) {
      const target = zap.charId === this.w.hero.id ? this.w.hero : this.w.mobs.find(entry => entry.id === zap.charId)
      if (!target) continue
      const before = target.hp
      this.damage(target, zap.damage, null, false, { sourceBuff: 'effect:vault-sentry' })
      // `VaultSentry.act` only draws the bolt when either sprite is visible;
      // the target spark burst/flash additionally needs the target's sprite.
      this.emit('damage', mob, target, {
        amount: before - target.hp,
        action: 'vault-sentry-zap',
        visible: map.heroFov[mob.pos] === true || map.heroFov[target.pos] === true,
        targetVisible: map.heroFov[target.pos] === true,
      }, mob.pos, target.pos)
      if (target.id === this.w.hero.id && target.hp <= 0) this.addQuestScore(3, -100)
    }
    // One throttled `Assets.Sounds.ZAP, 0.5f` per scan with any visible cell.
    if (result.sawHero) this.emit('terrain', mob, null, { action: 'vault-sentry-scan' }, mob.pos, null)
    if (result.warnedCells.length > 0) this.emit('terrain', mob, null, { action: 'vault-sentry-warning', cells: result.warnedCells }, mob.pos, null)
    this.spend(mob, 1)
  }

/** `VaultLaser.act`: beam damage/destruction, direction cycling and warnings. */
export function vaultLaserTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    const map = this.map()
    const result = vaultLaserAct({
      state: {
        pos: mob.pos,
        dirs: mob.vaultLaserDirs ?? [],
        dirIdx: mob.vaultLaserDirIdx ?? 0,
        curCooldown: mob.vaultLaserCooldown ?? 1,
        afterShotCooldown: mob.vaultLaserAfterShotCooldown ?? 1,
        shotsAfterCooldown: mob.vaultLaserShotsAfterCooldown ?? 1,
        shotsFired: mob.vaultLaserShotsFired ?? 0,
        giveWarning: mob.vaultLaserWarning ?? false,
      },
      world: { width: map.width, height: map.height, passable: map.passable, solid: map.solid },
      chars: [
        { id: this.w.hero.id, cell: this.w.hero.pos, alignment: this.w.hero.alignment },
        ...this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.id !== mob.id)
          .map(entry => ({ id: entry.id, cell: entry.pos, alignment: entry.alignment })),
      ],
      heroFov: map.heroFov,
      flamable: cell => (terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0,
      rng: this.random,
    })
    mob.vaultLaserDirIdx = result.state.dirIdx
    mob.vaultLaserCooldown = result.state.curCooldown
    mob.vaultLaserShotsFired = result.state.shotsFired
    for (const cell of result.destroyedCells) this.destroyTerrain(cell, 'fire-destroy')
    for (const zap of result.zaps) {
      const target = zap.charId === this.w.hero.id ? this.w.hero : this.w.mobs.find(entry => entry.id === zap.charId)
      if (!target || !target.active || target.hp <= 0) continue
      const before = target.hp
      this.damage(target, zap.damage, null, false, { sourceBuff: 'effect:vault-laser' })
      this.emit('damage', mob, target, { amount: before - target.hp, action: 'vault-laser-zap' }, mob.pos, target.pos)
      if (target.id === this.w.hero.id && !consumeVaultHazardFreebieImpl.call(this)) this.addQuestScore(3, -100)
    }
    if (result.warnedCells.length > 0) this.emit('terrain', mob, null, { action: 'vault-laser-warning', cells: result.warnedCells }, mob.pos, null)
    this.spend(mob, 1)
  }

export function demonSpawnerTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    if (!mob.demonSpawnerSpawnRecorded) {
      this.stats().spawnersAlive = Number(this.stats().spawnersAlive ?? 0) + 1
      mob.demonSpawnerSpawnRecorded = true
    }
    let cooldown = mob.demonSpawnerCooldown ?? 0
    if (this.hasBuff(this.w.hero, 'buff:ascension-challenge') && cooldown > 20) cooldown = 20
    cooldown = Math.fround(cooldown - 1)
    if (cooldown <= 0) {
      cooldown = Math.max(-20, cooldown)
      const map = this.map()
      const occupied = new Set(this.occupied())
      const cells = neighbours8(map.width).map(offset => mob.pos + offset)
        .filter(cell => cell >= 0 && cell < map.passable.length && map.passable[cell] && !occupied.has(cell))
      if (cells.length > 0) {
        const cell = cells[this.random.Int(cells.length)]!
        const child = clone(this.dep.createMob('mob:ripper-demon', this.w.scheduler.nextActorId++, map, cell, this.random)) as Mutable<MobState>
        child.ai = 'hunting'
        child.time = this.w.scheduler.now + 1
        this.w.mobs.push(child)
        map.mobIds.push(child.id)
        this.w.scheduler.actorOrder.push(child.id)
        this.ascensionOnMobAdded(child)
        this.emit('buff', mob, child, { action: 'demon-spawner-spawn' }, mob.pos, cell)
        cooldown = Math.fround(cooldown + 60)
        if (map.depth > 21) cooldown = Math.fround(cooldown - Math.min(20, Math.fround((map.depth - 21) * Math.fround(6.67))))
      }
    }
    mob.demonSpawnerCooldown = cooldown
    mob.alerted = false
    if (mob.paralysed > 0 && !this.hasBuff(mob, 'buff:paralysis')) mob.paralysed--
    this.spend(mob, 1)
  }

export function rollYogFistSummonsImpl(this: Engine, depth: number): ContentId[] {
    // `Random.pushGenerator(Dungeon.seedCurDepth()+1)`; a separate generator so
    // the main gameplay stream is untouched.
    const layerSeed = BigInt(seedForDepth(this.w.seed, depth))
    const seeded = BigInt.asIntN(64, layerSeed + 1n)
    const local = new GameRandom({ seedSource: () => 0n })
    local.pushGenerator(seeded)
    const list: ContentId[] = [
      local.Int(2) === 0 ? 'mob:yog-fist-burning' : 'mob:yog-fist-soiled',
      local.Int(2) === 0 ? 'mob:yog-fist-rotting' : 'mob:yog-fist-rusted',
      local.Int(2) === 0 ? 'mob:yog-fist-bright' : 'mob:yog-fist-dark',
    ]
    local.shuffle(list)
    return list
  }

export function pylonEnergyCellsImpl(this: Engine): number[] {
    const data = this.bossArenaData()
    return data && Array.isArray(data.pylonEnergyCells) ? (data.pylonEnergyCells as unknown[]).map(Number).filter(cell => Number.isInteger(cell) && cell >= 0 && cell < this.map().terrain.length) : []
  }

export function setPylonEnergyImpl(this: Engine, cells: readonly number[], sourceId: number | null): void {
    const data = this.bossArenaData()
    if (!data) return
    data.pylonEnergyCells = [...new Set(cells)].sort((a, b) => a - b)
    data.pylonEnergyLastTick = Math.floor(this.w.scheduler.now)
    if (sourceId === null) delete data.pylonEnergySourceId
    else data.pylonEnergySourceId = sourceId
  }

export function clearPylonEnergyImpl(this: Engine): void {
    const data = this.bossArenaData()
    if (!data) return
    data.pylonEnergyCells = []
    delete data.pylonEnergySourceId
  }

/** `CavesBossLevel.PylonEnergy.evolve`: infinite 6-12 electric damage. */
export function tickPylonEnergyImpl(this: Engine): void {
    const data = this.bossArenaData()
    if (!data) return
    let cells = this.pylonEnergyCells()
    if (cells.length === 0) return
    const now = Math.floor(this.w.scheduler.now)
    if (now <= Number(data.pylonEnergyLastTick ?? 0)) return
    data.pylonEnergyLastTick = now
    const map = this.map()
    const set = new Set(cells)
    for (let cell = 0; cell < map.terrain.length; cell++) if (map.water[cell]) set.add(cell)
    cells = [...set]
    data.pylonEnergyCells = cells
    for (const actor of [this.w.hero, ...this.w.mobs]) {
      if (!actor.active || actor.hp <= 0 || actor.levelId !== map.id || actor.flying || !set.has(actor.pos)) continue
      if (actor.typeId === 'mob:dm300') continue
      const damage = this.random.NormalIntRange(6, 12)
      this.emit('buff', actor, null, { action: 'pylon-energy-shock', cell: actor.pos }, actor.pos, actor.pos)
      // `CavesBossLevel.PylonEnergy.evolve`: every supercharged shock on the
      // hero costs 200 boss score and fails the DM-300 challenge badge.
      if (actor.id === this.w.hero.id) {
        const stats = this.stats() as { bossChallengeQualified?: boolean; bossChallengeFailed?: Record<string, boolean> }
        stats.bossChallengeQualified = false
        stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '15': true }
        this.addBossScore(2, -200)
      }
      this.damage(actor, damage, null)
    }
  }

export function tickFallingRocksImpl(this: Engine): void {
    const data = this.bossArenaData()
    if (!data || !Array.isArray(data.fallingRocks) || data.fallingRocks.length === 0) return
    const now = this.w.scheduler.now
    const pending: Mutable<JsonObject>[] = []
    for (const entry of data.fallingRocks as Mutable<JsonObject>[]) {
      if (Number(entry.due) > now) { pending.push(entry); continue }
      const source = this.w.mobs.find(mob => mob.id === Number(entry.sourceId))
      const cells = Array.isArray(entry.cells) ? (entry.cells as unknown[]).map(Number) : []
      if (cells.length > 0) this.emit('terrain', source ?? null, null, { action: 'dm300-rockfall', cells: [...cells] }, source?.pos ?? cells[0]!, cells[0]!)
      for (const cell of cells) {
        const target = this.charAtCell(cell)
        if (!target || !target.active || target.hp <= 0 || target.typeId === 'mob:dm300' || target.typeId === 'mob:pylon') continue
        const damage = this.random.NormalIntRange(6, 12)
        this.emit('attack', source ?? null, target, { hit: true, damage, ranged: true, rocks: true, dm300: true }, source?.pos ?? cell, cell)
        this.damage(target, damage, source ?? null)
        if (target.hp > 0 && !this.isCleansed(target)) target.paralysed = Math.max(target.paralysed, 3)
      }
    }
    data.fallingRocks = pending
  }

export function dm300VentGasImpl(this: Engine, mob: Mutable<MobState>, hero: Mutable<CharState>): void {
    const map = this.map()
    const occupied = new Set(this.occupied())
    const shot = ballistica(mob.pos, hero.pos, BallisticaFlags.STOP_TARGET, { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit, hasChar: cell => occupied.has(cell) })
    const collision = shot.collisionPos
    this.addHazard('toxic-gas', [collision], 99, [100])
    let vented = 0
    for (const cell of shot.path.slice(0, shot.dist + 1)) {
      this.addHazard('toxic-gas', [cell], 99, [20])
      vented += 20
    }
    if (vented < 250) {
      const around = Math.ceil((250 - vented) / 8)
      for (const offset of neighbours8(map.width)) this.addHazard('toxic-gas', [mob.pos + offset], 99, [around])
    }
    this.emit('terrain', mob, hero, { action: 'dm300-gas' }, mob.pos, hero.pos)
  }

export function dm300DropRocksImpl(this: Engine, mob: Mutable<MobState>): void {
    const map = this.map()
    const target = this.w.hero
    let rockCenter = target.pos
    if (this.distance(mob.pos, target.pos) === 1) {
      const dx = Math.sign(target.pos % map.width - mob.pos % map.width)
      const dy = Math.sign(Math.floor(target.pos / map.width) - Math.floor(mob.pos / map.width))
      for (let step = 0; step < 2; step++) {
        const next = rockCenter + dx + dy * map.width
        if (!map.passable[next] || this.occupied().includes(next)) break
        rockCenter = next
      }
    } else if (this.distance(mob.pos, target.pos) === 2) {
      const dx = Math.sign(target.pos % map.width - mob.pos % map.width)
      const dy = Math.sign(Math.floor(target.pos / map.width) - Math.floor(mob.pos / map.width))
      const next = rockCenter + dx + dy * map.width
      if (map.passable[next] && !this.occupied().includes(next)) rockCenter = next
    }
    let safeCell = rockCenter
    for (let tries = 0; tries < 100; tries++) {
      const candidate = rockCenter + neighbours8(map.width)[this.random.Int(8)]!
      if (candidate !== mob.pos && (!map.solid[candidate] || this.random.Int(2) === 0) && !this.pylonEnergyCells().includes(candidate)) { safeCell = candidate; break }
    }
    const cells: number[] = []
    const start = rockCenter - map.width * 3 - 3
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const cell = start + x + map.width * y
        if (cell < 0 || cell >= map.terrain.length) continue
        if (!map.solid[cell] && cell !== safeCell && this.random.Int(Math.max(1, this.distance(rockCenter, cell))) === 0) cells.push(cell)
      }
    }
    const data = this.bossArenaData()
    if (data) {
      const existing = Array.isArray(data.fallingRocks) ? data.fallingRocks as Mutable<JsonObject>[] : []
      existing.push({ cells, due: this.w.scheduler.now + 1, sourceId: mob.id })
      data.fallingRocks = existing
    }
    this.emit('buff', mob, this.w.hero, { action: 'dm300-rocks-targeted', cells: [...cells], count: cells.length, shake: SHAKE_DM300_ROCKS }, mob.pos, target.pos)
  }

export function dm300DigImpl(this: Engine, mob: Mutable<MobState>): boolean {
    const map = this.map()
    const width = map.width
    const dug: number[] = []
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue
        const cell = mob.pos + dx + dy * width
        if (cell < 0 || cell >= map.terrain.length) continue
        const cx = cell % width
        const cy = Math.floor(cell / width)
        if (cx < CAVES_DIGGABLE.left || cx >= CAVES_DIGGABLE.right || cy < CAVES_DIGGABLE.top || cy >= CAVES_DIGGABLE.bottom) continue
        if (map.terrain[cell] !== Terrain.WALL && map.terrain[cell] !== Terrain.WALL_DECO) continue
        // Never break the gate or the two wall columns beside it.
        if (cy < CAVES_GATE.bottom && cx >= CAVES_GATE.left - 2 && cx < CAVES_GATE.right + 2) continue
        this.setTerrain(cell, Terrain.EMPTY_DECO)
        dug.push(cell)
      }
    }
    if (dug.length === 0) return false
    const occupied = new Set(this.occupied(mob.id))
    let best = mob.pos
    for (const offset of neighbours8(width)) {
      const cell = mob.pos + offset
      if (cell < 0 || cell >= map.passable.length || !map.passable[cell] || occupied.has(cell)) continue
      if (this.distance(best, this.w.hero.pos) > this.distance(cell, this.w.hero.pos)) best = cell
    }
    this.emit('terrain', mob, this.w.hero, { action: 'dm300-dig', cells: dug, shake: SHAKE_DM300_DIG }, mob.pos, this.w.hero.pos)
    this.spend(mob, 3)
    if (best !== mob.pos) this.move(mob, best)
    return true
  }

export function unsealBossArenaImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    // HallsBossLevel has no arena component (its sealed state is terrain-only).
    if (map.typeId === 'level:halls-boss') {
      const entrance = this.hallsEntranceCell()
      if (entrance >= 0) this.setTerrain(entrance, Terrain.ENTRANCE)
      this.setTerrain(HALLS_EXIT_CELL, Terrain.EXIT)
      map.locked = false
      this.refreshVision()
      this.emit('terrain', this.w.hero, null, { action: 'halls-boss-unsealed' }, this.w.hero.pos, HALLS_EXIT_CELL)
      return
    }
    const component = map.components.find(entry => entry.typeId === 'engine:boss-arena')
    if (!component) return
    // `PrisonBossLevel.progress()` already installed the end map (with its own
    // DOOR and EXIT tiles); unsealing only lifts the level lock.
    if (map.typeId === 'level:prison-boss') {
      map.locked = false
      this.refreshVision()
      this.emit('terrain', this.w.hero, null, { action: 'boss-unsealed' }, this.w.hero.pos, null)
      return
    }
    if (map.typeId === 'level:caves-boss') {
      this.clearPylonEnergy()
      delete (component.data as Mutable<JsonObject>).fallingRocks
      const entranceValue = component.data.sealedEntranceCell
      if (typeof entranceValue === 'number' && Number.isInteger(entranceValue) && entranceValue >= 0 && entranceValue < map.terrain.length) {
        this.setTerrain(entranceValue, Terrain.ENTRANCE)
      }
      const gateCells = Array.isArray(component.data.gateCells) ? component.data.gateCells.map(Number) : []
      for (const cell of gateCells) {
        if (cell < 0 || cell >= map.terrain.length) continue
        this.setTerrain(cell, Terrain.EMPTY)
        if (map.heroFov[cell]) this.emit('terrain', this.w.hero, null, { action: 'caves-gate-break', cell }, this.w.hero.pos, cell)
      }
      map.locked = false
      this.refreshVision()
      this.emit('terrain', this.w.hero, null, { action: 'boss-unsealed' }, this.w.hero.pos, null)
      return
    }
    if (map.typeId === 'level:city-boss') {
      // `CityBossLevel.unseal`: both arena doors become normal DOORs.
      this.setTerrain(CITY_BOTTOM_DOOR, Terrain.DOOR)
      this.setTerrain(CITY_TOP_DOOR, Terrain.DOOR)
      map.locked = false
      ensureCityImpShopImpl.call(this)
      this.refreshVision()
      this.emit('terrain', this.w.hero, null, { action: 'boss-unsealed' }, this.w.hero.pos, null)
      return
    }
    const gateCells = Array.isArray(component.data.gateCells) ? component.data.gateCells.map(Number) : []
    const doorCells = Array.isArray(component.data.doorCells) ? component.data.doorCells.map(Number) : []
    for (const cell of gateCells) {
      if (cell < 0 || cell >= map.terrain.length) continue
      map.terrain[cell] = Terrain.EMPTY
      map.passable[cell] = true
      map.solid[cell] = false
    }
    for (const cell of doorCells) {
      if (cell < 0 || cell >= map.terrain.length) continue
      map.terrain[cell] = Terrain.OPEN_DOOR
      map.passable[cell] = true
      map.solid[cell] = false
    }
    map.locked = false
    this.refreshVision()
    this.emit('terrain', this.w.hero, null, { action: 'boss-unsealed' }, this.w.hero.pos, null)
  }

export function isYogFistImpl(this: Engine, typeId: string): boolean {
    return typeId.startsWith('mob:yog-fist')
  }

export function isDwarfKingMinionImpl(this: Engine, typeId: string): boolean {
    return typeId === 'mob:dk-ghoul' || typeId === 'mob:dk-monk' || typeId === 'mob:dk-warlock' || typeId === 'mob:dk-golem'
  }

export function findYogFistImpl(this: Engine, levelId: LevelId | null): Mutable<MobState> | null {
    if (levelId === null) return null
    return this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === levelId && this.isYogFist(mob.typeId)) ?? null
  }

export function hallsEntranceCellImpl(this: Engine): number {
    return this.map().transitions.find(transition => transition.kind === 'entrance')?.cells[0] ?? -1
  }

export function addLockedFloorTimeImpl(this: Engine, amount: number): void {
    if (!this.map().locked) return
    const state = this.survival()
    const result = lockedFloorAddTime(state, {
      target: { hp: this.w.hero.hp, ht: this.w.hero.ht, shielding: this.w.hero.shielding },
      now: this.w.scheduler.now,
      amount,
    })
    if (result.ok) this.commitSurvival(result)
  }

/**
   * `Char.damage` LifeLink branch. Dwarf King links are symmetric: the king
   * stores every linked subject id, and each linked subject damages its king.
   * The returned amount is the share applied to the original target.
   */
export function dwarfKingPreTurnImpl(this: Engine, king: Mutable<MobState>): boolean {
    if (!king.dwarfPhase || !this.map().locked) return false
    if (king.dwarfPhase === 3 && (king.dwarfDeferred ?? 0) > 0) {
      // `Viscosity.DeferedDamage.act`: the tick is a real damage instance with the
      // buff as its source, so shielding, tenacity and death all apply. The
      // deferred marker keeps `DwarfKing.damage` from deferring it again.
      const { tick, left } = deferredTick(king.dwarfDeferred ?? 0)
      king.dwarfDeferred = left
      this.damage(king, tick, null, false, { sourceBuff: 'deferred-damage', deferred: left })
      if (king.hp <= 0) return true
    }
    if (king.dwarfPhase === 2) {
      this.dwarfKingPhaseTwoTurn(king)
      return true
    }
    if (king.dwarfPhase === 3) {
      if ((king.dwarfSummons ?? []).length < 4) {
        const made = king.dwarfSummonsMade ?? 0
        let kind = dwarfKingSummonKind(made, 0, 0)
        if (kind === 'monk' || kind === 'warlock') kind = dwarfKingSummonKind(made, 0, this.random.Int(2))
        if (this.dwarfKingScheduleSummon(king, this.dwarfKingTypeFor(kind), dwarfKingPhase3SummonDelay(0))) king.dwarfSummonsMade = made + 1
      }
      return false
    }
    // Phase 1: cooldown/summon logic runs before the paralysis check.
    const range = dwarfKingCooldownRange(0)
    if ((king.dwarfSummonCooldown ?? 0) <= 0) {
      if (this.dwarfKingScheduleSubject(king, dwarfKingSummonDelay(0))) {
        king.dwarfSummonsMade = (king.dwarfSummonsMade ?? 0) + 1
        king.dwarfSummonCooldown = (king.dwarfSummonCooldown ?? 0) + this.random.NormalIntRange(range.min, range.max)
      }
    } else {
      king.dwarfSummonCooldown = (king.dwarfSummonCooldown ?? 0) - 1
    }
    if (king.paralysed > 0) return false
    if ((king.dwarfAbilityCooldown ?? 0) <= 0) {
      let last = king.dwarfLastAbility ?? 0
      if (last === 0) last = this.random.Int(2) === 0 ? 1 : 2
      else if (last === 1) last = this.random.Int(8) === 0 ? 1 : 2
      else last = this.random.Int(8) !== 0 ? 1 : 2
      king.dwarfLastAbility = last
      if (last === 1 && this.dwarfKingLifeLink(king)) {
        king.dwarfAbilityCooldown = (king.dwarfAbilityCooldown ?? 0) + this.random.NormalIntRange(range.min, range.max)
        this.spend(king, 1)
        return true
      }
      if (this.dwarfKingTeleport(king)) {
        king.dwarfLastAbility = 2
        king.dwarfAbilityCooldown = (king.dwarfAbilityCooldown ?? 0) + this.random.NormalIntRange(range.min, range.max)
        this.spend(king, 1)
        return true
      }
    } else {
      king.dwarfAbilityCooldown = (king.dwarfAbilityCooldown ?? 0) - 1
    }
    return false
  }

export function dwarfKingPhaseTwoTurnImpl(this: Engine, king: Mutable<MobState>): void {
    // `DKBarrior.act` -> `Barrier.act`: +1 shield, then drain 1 per full point
    // of `min(1, shielding/20)`. Above 20 shield these exactly cancel.
    king.shielding += 1
    king.dwarfBarrierPartial = (king.dwarfBarrierPartial ?? 0) + Math.min(1, king.shielding / 20)
    if ((king.dwarfBarrierPartial ?? 0) >= 1) {
      king.shielding = Math.max(0, king.shielding - 1)
      king.dwarfBarrierPartial = king.dwarfBarrierPartial - 1
    }
    let plan = dwarfKingPhase2Plan(king.dwarfSummonsMade ?? 0, king.shielding, 0, 0)
    if (plan.kind === 'mixed') plan = dwarfKingPhase2Plan(king.dwarfSummonsMade ?? 0, king.shielding, 0, this.random.Int(2))
    if (plan.kind === 'wave-1' || plan.kind === 'wave-2' || plan.kind === 'wave-3') {
      this.emit('buff', king, this.w.hero, { action: 'dwarf-king-wave', wave: plan.kind, shielding: king.shielding }, king.pos, this.w.hero.pos)
    }
    for (const minion of plan.summons) {
      this.dwarfKingScheduleSummon(king, this.dwarfKingTypeFor(minion), plan.summonDelay)
    }
    king.dwarfSummonsMade = plan.nextSummonsMade
    this.spend(king, plan.spendTicks)
  }

export function dwarfKingTypeForImpl(this: Engine, kind: 'ghoul' | 'monk' | 'warlock' | 'golem'): ContentId {
    switch (kind) {
      case 'ghoul': return 'mob:dk-ghoul'
      case 'monk': return 'mob:dk-monk'
      case 'warlock': return 'mob:dk-warlock'
      case 'golem': return 'mob:dk-golem'
    }
  }

export function dwarfKingSubjectsImpl(this: Engine, king: MobState): Mutable<MobState>[] {
    return this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === king.levelId && mob.summonerId === king.id && this.isDwarfKingMinion(mob.typeId)) as Mutable<MobState>[]
  }

export function dwarfKingSummoningPosImpl(this: Engine, king: MobState): number {
    const component = this.map().components.find(entry => entry.typeId === 'engine:boss-arena')
    const portals = component && Array.isArray(component.data.portalCells) ? component.data.portalCells.map(Number).filter(cell => Number.isInteger(cell) && cell >= 0 && cell < this.map().terrain.length) : []
    const pedestals = portals.length > 0 ? portals : CITY_PEDESTAL_CELLS
    const queued = new Set((king.dwarfSummons ?? []).map(entry => entry.pos))
    const clear = pedestals.filter(cell => !queued.has(cell))
    return clear.length === 0 ? -1 : clear[this.random.Int(clear.length)]!
  }

export function dwarfKingScheduleSubjectImpl(this: Engine, king: Mutable<MobState>, delay: number): boolean {
    const made = king.dwarfSummonsMade ?? 0
    let kind = dwarfKingSummonKind(made, 0, 0)
    if (kind === 'monk' || kind === 'warlock') kind = dwarfKingSummonKind(made, 0, this.random.Int(2))
    return this.dwarfKingScheduleSummon(king, this.dwarfKingTypeFor(kind), delay)
  }

export function dwarfKingScheduleSummonImpl(this: Engine, king: Mutable<MobState>, typeId: ContentId, delay: number): boolean {
    const pos = this.dwarfKingSummoningPos(king)
    if (pos < 0) return false
    const pending = [...(king.dwarfSummons ?? []), { pos, typeId, delay, dueAt: this.w.scheduler.now + delay }]
    king.dwarfSummons = pending
    this.emit('buff', king, this.w.hero, { action: 'dwarf-king-summoning', typeId, pos, delay }, king.pos, pos)
    return true
  }

/**
   * `DwarfKing.Summoning` is its own TICK actor, independent of the king's
   * action cost. Resolve pending entries by absolute game time so a 3-tick
   * summon still lands after 3 ticks when the king spends 3 ticks on a wave.
   */
export function tickBossSummonsImpl(this: Engine): void {
    const now = this.w.scheduler.now
    for (const king of this.w.mobs) {
      if (!king.active || king.hp <= 0 || king.typeId !== 'mob:dwarf-king' || king.levelId !== this.w.currentLevelId) continue
      this.expireDwarfKingLifelinks(king as Mutable<MobState>)
      if ((king.dwarfSummons ?? []).length === 0) continue
      const due: { pos: number; typeId: ContentId; delay: number; dueAt?: number }[] = []
      const remaining: { pos: number; typeId: ContentId; delay: number; dueAt?: number }[] = []
      for (const entry of king.dwarfSummons ?? []) {
        const dueAt = entry.dueAt ?? (now + entry.delay)
        if (dueAt <= now) due.push(entry)
        else remaining.push({ ...entry, dueAt })
      }
      king.dwarfSummons = remaining
      for (const entry of due) this.dwarfKingResolveSummon(king, entry.typeId, entry.pos)
    }
  }

export function dwarfKingResolveSummonImpl(this: Engine, king: Mutable<MobState>, typeId: ContentId, targetPos: number): void {
    const map = this.map()
    let pos = targetPos
    const occupied = new Set(this.occupied())
    if (occupied.has(pos)) {
      const candidates = neighbours8(map.width)
        .map(offset => pos + offset)
        .filter(cell => cell >= 0 && cell < map.passable.length && map.passable[cell] && !occupied.has(cell))
      if (candidates.length > 0) pos = candidates[this.random.Int(candidates.length)]!
    }
    const occupant = this.w.hero.pos === pos && this.w.hero.active && this.w.hero.hp > 0
      ? this.w.hero
      : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === pos) as Mutable<CharState> | undefined
    if (occupant?.typeId === 'mob:sheep') this.die(occupant)
    if (!this.w.mobs.some(mob => mob.active && mob.hp > 0 && mob.pos === pos && mob.levelId === this.w.currentLevelId) && !(this.w.hero.pos === pos && this.w.hero.active && this.w.hero.hp > 0)) {
      const definition = this.dep.definitions.get(typeId)
      if (!definition || definition.status === 'unimplemented') return
      const minion = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, pos, this.random)) as Mutable<MobState>
      minion.summonerId = king.id
      minion.ai = 'hunting'
      minion.alignment = 'enemy'
      minion.target = this.w.hero.pos
      minion.dwarfKingDamager = king.dwarfPhase === 2
      this.w.mobs.push(minion)
      map.mobIds.push(minion.id)
      this.w.scheduler.actorOrder.push(minion.id)
      this.ascensionOnMobAdded(minion)
      this.emit('buff', king, minion, { action: 'dwarf-king-summon', typeId }, king.pos, pos)
      return
    }
    const victim = this.w.hero.pos === pos ? this.w.hero : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === pos)
    if (!victim) return
    const damage = this.random.NormalIntRange(20, 40)
    this.emit('attack', king, victim, { hit: true, damage, summonBlocked: true }, king.pos, pos)
    this.damage(victim, damage, king)
    if (king.dwarfPhase === 2) this.dwarfKingKingDamagerHit(king)
  }

export function dwarfKingKingDamagerHitImpl(this: Engine, king: Mutable<MobState>): void {
    const damage = dwarfKingKingDamagerDamage(king.ht, 0)
    if (king.dwarfPhase === 2) {
      king.shielding = Math.max(0, king.shielding - damage)
      this.addLockedFloorTime(dwarfKingLockTimeForDamage(damage, 0))
      this.emit('buff', king, null, { action: 'dwarf-king-shield', shielding: king.shielding, damage }, king.pos, king.pos)
      if (king.shielding === 0) this.dwarfKingBreakBarrier(king)
    } else if (king.dwarfPhase === 3) {
      king.dwarfDeferred = (king.dwarfDeferred ?? 0) + damage
      this.emit('buff', king, null, { action: 'dwarf-king-deferred', deferred: king.dwarfDeferred }, king.pos, king.pos)
    }
  }

export function dwarfKingBreakBarrierImpl(this: Engine, king: Mutable<MobState>): void {
    king.dwarfPhase = 3
    king.dwarfSummonsMade = 1
    king.rooted = false
    king.ai = 'hunting'
    this.emit('buff', king, this.w.hero, { action: 'dwarf-king-phase-3', enraged: true }, king.pos, this.w.hero.pos)
    this.refreshVision()
  }

export function dwarfKingLifeLinkImpl(this: Engine, king: Mutable<MobState>): boolean {
    const linked = new Set(king.dwarfLifelinkIds ?? [])
    let furthest: Mutable<MobState> | null = null
    for (const subject of this.dwarfKingSubjects(king)) {
      if (linked.has(subject.id)) continue
      if (furthest === null || this.distance(king.pos, furthest.pos) < this.distance(king.pos, subject.pos)) furthest = subject
    }
    if (furthest === null) return false
    king.dwarfLifelinkIds = [...linked, furthest.id]
    const until = this.w.scheduler.now + 100
    king.dwarfLifelinkExpiries = [...(king.dwarfLifelinkExpiries ?? []), { id: furthest.id, until }]
    this.emit('buff', king, furthest, { action: 'dwarf-king-lifelink', linkId: furthest.id, duration: 100 }, king.pos, furthest.pos)
    return true
  }

export function expireDwarfKingLifelinksImpl(this: Engine, king: Mutable<MobState>): void {
    const ids = king.dwarfLifelinkIds ?? []
    if (ids.length === 0) return
    const now = this.w.scheduler.now
    const expiries = king.dwarfLifelinkExpiries ?? ids.map(id => ({ id, until: Number.POSITIVE_INFINITY }))
    const active = expiries.filter(entry => entry.until > now
      && this.w.mobs.some(mob => mob.id === entry.id && mob.active && mob.hp > 0 && mob.levelId === king.levelId))
    if (active.length === expiries.length && active.length === ids.length) return
    king.dwarfLifelinkIds = active.map(entry => entry.id)
    king.dwarfLifelinkExpiries = active
    this.emit('buff', king, null, { action: 'dwarf-king-lifelink-expire', links: active.length }, king.pos, king.pos)
  }

export function dwarfKingTeleportImpl(this: Engine, king: Mutable<MobState>): boolean {
    const hero = this.w.hero
    if (!hero.active || hero.hp <= 0) return false
    const subjects = this.dwarfKingSubjects(king)
    if (subjects.length === 0) return false
    const furthest = subjects.reduce((best, subject) => this.distance(king.pos, subject.pos) > this.distance(king.pos, best.pos) ? subject : best)
    const map = this.map()
    const occupied = new Set(this.occupied(king.id))
    let bestPos = king.pos
    const trajectory = ballistica(hero.pos, king.pos, BallisticaFlags.STOP_TARGET, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
    })
    const targetCell = trajectory.path[trajectory.dist + 1]
    if (targetCell !== undefined && targetCell >= 0 && targetCell < map.passable.length && !occupied.has(targetCell) && !map.solid[targetCell]) {
      bestPos = targetCell
    } else {
      let bestDistance = trueDistance(map.width, king.pos, hero.pos)
      for (const offset of neighbours8(map.width)) {
        const candidate = king.pos + offset
        if (candidate < 0 || candidate >= map.passable.length || occupied.has(candidate) || map.solid[candidate]) continue
        const distance = trueDistance(map.width, candidate, hero.pos)
        if (distance > bestDistance) { bestPos = candidate; bestDistance = distance }
      }
    }
    if (bestPos !== king.pos) {
      king.previousPos = king.pos
      king.pos = bestPos
      this.emit('move', king, null, { action: 'dwarf-king-teleport', to: bestPos }, king.previousPos, bestPos)
    }
    let bestSubjectPos = hero.pos
    let bestDistance = trueDistance(map.width, hero.pos, king.pos)
    for (const offset of neighbours8(map.width)) {
      const candidate = hero.pos + offset
      if (candidate < 0 || candidate >= map.passable.length) continue
      if (occupied.has(candidate) || map.solid[candidate] || !map.passable[candidate]) continue
      if (this.w.hero.pos === candidate) continue
      const distance = trueDistance(map.width, candidate, king.pos)
      if (distance < bestDistance) { bestSubjectPos = candidate; bestDistance = distance }
    }
    if (bestSubjectPos !== hero.pos) this.teleportMob(furthest, bestSubjectPos, 'dwarf-king-teleport-subject')
    this.emit('buff', king, furthest, { action: 'dwarf-king-teleport', to: bestSubjectPos }, king.pos, bestSubjectPos)
    return true
  }

export function yogPreTurnImpl(this: Engine, yog: Mutable<MobState>): boolean {
    const map = this.map()
    const phase = yog.yogPhase ?? 0
    if (phase === 0 && !map.locked) return false
    yog.fieldOfView = [...this.smokeBlockedFov(yog.pos)]
    if (phase === 0) {
      if (map.heroFov[yog.pos]) this.yogNotice(yog)
      this.spend(yog, 1)
      return true
    }
    const hero = this.w.hero
    if ((yog.yogBeamTargets ?? []).length > 0 && !hero.rooted) this.yogFireDeathRays(yog)
    if ((yog.yogAbilityCooldown ?? 0) <= 0) this.yogScheduleDeathRays(yog)
    else this.spend(yog, 1)
    while ((yog.yogSummonCooldown ?? 0) <= 0 && this.yogSummonOnce(yog)) { /* cooldown is raised by the summon */ }
    if ((yog.yogSummonCooldown ?? 0) > 0) yog.yogSummonCooldown = (yog.yogSummonCooldown ?? 0) - 1
    if ((yog.yogAbilityCooldown ?? 0) > 0) yog.yogAbilityCooldown = (yog.yogAbilityCooldown ?? 0) - 1
    if ((yog.yogPhase ?? 0) === 5) {
      if ((yog.yogAbilityCooldown ?? 0) > 2) yog.yogAbilityCooldown = 2
      if ((yog.yogSummonCooldown ?? 0) > 3) yog.yogSummonCooldown = 3
    }
    return true
  }

export function yogNoticeImpl(this: Engine, yog: Mutable<MobState>): void {
    if ((yog.yogPhase ?? 0) !== 0) return
    yog.yogPhase = 1
    yog.yogSummonCooldown = this.random.NormalFloat(10, 15)
    yog.yogAbilityCooldown = this.random.NormalFloat(10, 15)
    yog.ai = 'hunting'
    yog.alignment = 'enemy'
    this.emit('buff', yog, this.w.hero, { action: 'yog-notice', phase: 1 }, yog.pos, this.w.hero.pos)
    this.refreshVision()
  }

export function yogScheduleDeathRaysImpl(this: Engine, yog: Mutable<MobState>): void {
    const map = this.map()
    const hero = this.w.hero
    const phase = yog.yogPhase ?? 1
    const beams = 1 + Math.floor((yog.ht - yog.hp) / 400)
    const targets: number[] = []
    const affected = new Set<number>()
    for (let index = 0; index < beams; index++) {
      let targetPos = hero.pos
      if (index !== 0) {
        for (let tries = 0; tries < 100; tries++) {
          const candidate = hero.pos + neighbours8(map.width)[this.random.Int(8)]!
          if (candidate < 0 || candidate >= map.passable.length) continue
          if (trueDistance(map.width, yog.pos, hero.pos) > trueDistance(map.width, yog.pos, candidate)) continue
          targetPos = candidate
          break
        }
      }
      targets.push(targetPos)
      const shot = ballistica(yog.pos, targetPos, BallisticaFlags.WONT_STOP, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      })
      for (const cell of shot.path) affected.add(cell)
    }
    let allAdjacentTargeted = true
    for (const offset of neighbours9(map.width)) {
      const cell = hero.pos + offset
      if (cell < 0 || cell >= map.passable.length) continue
      if (!affected.has(cell) && map.passable[cell]) { allAdjacentTargeted = false; break }
    }
    if (allAdjacentTargeted && targets.length > 1) targets.pop()
    const delay = Math.max(1, Math.min(3, Math.ceil(Number(this.dep.actionDelay(this.w.hero, 'attack', this.w)) || 1)))
    yog.yogBeamTargets = targets
    yog.yogBeamDelay = delay
    this.emit('buff', yog, hero, { action: 'yog-beam-warning', targets, delay, cells: [...affected].sort((a, b) => a - b) }, yog.pos, hero.pos)
    this.spend(yog, delay)
    yog.yogAbilityCooldown = (yog.yogAbilityCooldown ?? 0) + this.random.NormalFloat(10, 15) - (phase - 1)
  }

export function yogFireDeathRaysImpl(this: Engine, yog: Mutable<MobState>): void {
    const map = this.map()
    const targets = [...(yog.yogBeamTargets ?? [])]
    if (targets.length === 0) return
    const affected = new Map<number, Mutable<CharState>>()
    for (const targetCell of targets) {
      const shot = ballistica(yog.pos, targetCell, BallisticaFlags.WONT_STOP, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      })
      for (const cell of shot.path) {
        if ((terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0) this.destroyTerrain(cell, 'fire-destroy')
        const char = this.charAtCell(cell)
        if (char && char.id !== yog.id && (char.alignment !== yog.alignment || char.typeId === 'mob:bee')) affected.set(char.id, char)
      }
      this.emit('terrain', yog, null, { action: 'yog-death-ray', target: targetCell, cells: [...shot.path] }, yog.pos, targetCell)
    }
    this.emit('terrain', yog, null, { action: 'yog-death-ray-fire', cells: [...affected.values()].map(char => char.pos) }, yog.pos, null)
    yog.invisible = 0
    const range = yogDeathGazeRange(0)
    for (const char of affected.values()) {
      if (!char.active || char.hp <= 0) continue
      // `YogDzewa.act`: a hero caught by the death rays loses 500 boss score
      // before the gaze hit resolves.
      if (char.id === this.w.hero.id) this.addBossScore(4, -500)
      const damage = this.random.NormalIntRange(range.min, range.max)
      this.emit('attack', yog, char, { hit: true, damage, ranged: true, beam: true, yog: true, deathRay: true }, yog.pos, char.pos)
      this.damage(char, damage, yog, false, { sourceBuff: 'effect:enemy-magic' })
    }
    yog.yogBeamTargets = []
    yog.yogBeamDelay = 0
  }

export function yogSummonOnceImpl(this: Engine, yog: Mutable<MobState>): boolean {
    const map = this.map()
    const list = yog.yogRegularSummons ?? []
    if (list.length === 0) return false
    const index = (yog.yogRegularSummonIndex ?? 0) % list.length
    const typeId = list[index]!
    yog.yogRegularSummonIndex = (index + 1) % list.length
    const occupied = new Set(this.occupied())
    let spawnPos = -1
    for (const offset of neighbours8(map.width)) {
      const cell = yog.pos + offset
      if (cell < 0 || cell >= map.passable.length || !map.passable[cell] || occupied.has(cell)) continue
      if (spawnPos === -1 || trueDistance(map.width, this.w.hero.pos, spawnPos) > trueDistance(map.width, this.w.hero.pos, cell)) spawnPos = cell
    }
    if (spawnPos === -1) {
      for (const offset of neighbours8(map.width)) {
        const cell = yog.pos + offset
        const mob = this.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.pos === cell)
        if (mob?.typeId !== 'mob:sheep') continue
        if (spawnPos === -1 || trueDistance(map.width, this.w.hero.pos, spawnPos) > trueDistance(map.width, this.w.hero.pos, cell)) spawnPos = cell
      }
      if (spawnPos !== -1) {
        const sheep = this.w.mobs.find(entry => entry.active && entry.pos === spawnPos && entry.levelId === this.w.currentLevelId)
        if (sheep) this.die(sheep)
      }
    }
    if (spawnPos === -1) return false
    const definition = this.dep.definitions.get(typeId)
    if (!definition || definition.status === 'unimplemented') return false
    const summon = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, spawnPos, this.random)) as Mutable<MobState>
    summon.ai = 'hunting'
    summon.alignment = 'enemy'
    summon.target = this.w.hero.pos
    summon.summonerId = yog.id
    this.w.mobs.push(summon)
    map.mobIds.push(summon.id)
    this.w.scheduler.actorOrder.push(summon.id)
    this.ascensionOnMobAdded(summon)
    const phase = yog.yogPhase ?? 1
    yog.yogSummonCooldown = (yog.yogSummonCooldown ?? 0) + this.random.NormalFloat(10, 15) - (phase - 1)
    if (this.findYogFist(yog.levelId) !== null) yog.yogSummonCooldown = (yog.yogSummonCooldown ?? 0) + 10 - (phase - 1)
    this.emit('buff', yog, summon, { action: 'yog-summon', typeId }, yog.pos, spawnPos)
    return true
  }

export function yogProcessFistDeathImpl(this: Engine, yog: Mutable<MobState>): void {
    if (yog.yogPhase !== 4 || this.findYogFist(yog.levelId) !== null) return
    yog.yogPhase = 5
    yog.yogSummonCooldown = -15
    this.emit('buff', yog, this.w.hero, { action: 'yog-phase-5', hope: true }, yog.pos, this.w.hero.pos)
    this.refreshVision()
  }

export function yogFistPreTurnImpl(this: Engine, fist: Mutable<MobState>): boolean {
    if (!fist.active || fist.hp <= 0) return false
    if ((fist.yogFistDeferred ?? 0) > 0) {
      // Same `Viscosity.DeferedDamage.act` tick as the Dwarf King's phase 3 pool.
      const { tick, left } = deferredTick(fist.yogFistDeferred ?? 0)
      fist.yogFistDeferred = left
      this.damage(fist, tick, null, false, { sourceBuff: 'deferred-damage', deferred: left })
      if (fist.hp <= 0) return true
    }
    if (fist.paralysed > 0) return false
    if ((fist.yogFistRangedCooldown ?? 0) > 0) fist.yogFistRangedCooldown = (fist.yogFistRangedCooldown ?? 0) - 1
    // `YogFist.viewDistance = Light.DISTANCE` (6).
    fist.fieldOfView = [...this.smokeBlockedFov(fist.pos, 6)]
    const hero = this.w.hero
    const visible = !!fist.fieldOfView[hero.pos] && hero.invisible <= 0
    if (visible) {
      fist.enemyId = hero.id
      if (fist.ai !== 'hunting') { fist.ai = 'hunting'; fist.alerted = true }
      fist.enemySeen = true
      fist.target = hero.pos
    }
    const adjacent = visible && this.distance(fist.pos, hero.pos) <= 1
    const canRangedInMelee = fist.typeId !== 'mob:yog-fist-bright' && fist.typeId !== 'mob:yog-fist-dark'
    const rangedReady = (fist.yogFistRangedCooldown ?? 0) <= 0
    if (adjacent && (!canRangedInMelee || !rangedReady)) return false
    const canZap = visible && rangedReady && this.magicBoltHits(fist.pos, hero.pos)
    if (!canZap) return false
    this.yogFistZap(fist, hero)
    if (canRangedInMelee) fist.yogFistRangedCooldown = (fist.yogFistRangedCooldown ?? 0) + this.random.NormalFloat(8, 12)
    this.spend(fist, 1)
    return true
  }

export function yogFistZapImpl(this: Engine, fist: Mutable<MobState>, hero: Mutable<CharState>): void {
    const map = this.map()
    const typeId = fist.typeId
    if (typeId === 'mob:yog-fist-burning') {
      if (map.terrain[hero.pos] === Terrain.WATER) this.setTerrain(hero.pos, Terrain.EMPTY)
      // `BurningFist.zap`: `Buff.affect(...).reignite(enemy)` with no explicit
      // duration, i.e. `Burning.DURATION` (8 turns).
      else this.addBuff(hero, 'burning', 8)
      for (const offset of neighbours9(map.width)) {
        const cell = hero.pos + offset
        if (cell < 0 || cell >= map.passable.length || map.water[cell] || map.solid[cell]) continue
        const volume = this.fireVolumeAt(cell)
        if (volume < 4) this.igniteFire([{ cell, intensity: 4 - volume }])
      }
      this.emit('attack', fist, hero, { hit: true, damage: 0, ranged: true, zap: true, yogFist: true, burning: true }, fist.pos, hero.pos)
      this.spend(fist, 1)
      return
    }
    if (typeId === 'mob:yog-fist-soiled') {
      fist.invisible = 0
      const hit = this.fistHit(fist, hero)
      this.emit('attack', fist, hero, { hit, damage: 0, ranged: true, zap: true, yogFist: true, soiled: true }, fist.pos, hero.pos)
      if (hit) {
        hero.rooted = true
        hero.rootedTurns = Math.max(hero.rootedTurns ?? 0, 3)
        this.emit('buff', hero, fist, { action: 'roots', turns: 3 }, hero.pos, fist.pos)
      }
      for (const offset of neighbours9(map.width)) {
        const cell = hero.pos + offset
        if (!this.yogCanSpreadGrass(cell)) continue
        this.setTerrain(cell, this.random.Int(5) === 0 ? Terrain.FURROWED_GRASS : Terrain.GRASS)
      }
      this.spend(fist, 1)
      return
    }
    if (typeId === 'mob:yog-fist-rotting') {
      this.addHazard('toxic-gas', [hero.pos], 99, [100])
      this.emit('attack', fist, hero, { hit: true, damage: 0, ranged: true, zap: true, yogFist: true, toxicGas: true }, fist.pos, hero.pos)
      this.spend(fist, 1)
      return
    }
    if (typeId === 'mob:yog-fist-rusted') {
      this.addBuff(hero, 'cripple', 4)
      this.emit('attack', fist, hero, { hit: true, damage: 0, ranged: true, zap: true, yogFist: true, cripple: true }, fist.pos, hero.pos)
      this.spend(fist, 1)
      return
    }
    if (typeId === 'mob:yog-fist-bright') {
      fist.invisible = 0
      const hit = this.fistHit(fist, hero)
      const damage = hit ? this.random.NormalIntRange(10, 20) : 0
      this.emit('attack', fist, hero, { hit, damage, ranged: true, zap: true, yogFist: true, lightBeam: true }, fist.pos, hero.pos)
      if (hit) {
        this.damage(hero, damage, fist, false, { sourceBuff: 'effect:yog-light-beam' })
        this.addBuff(hero, 'blindness', 5)
      }
      this.spend(fist, 1)
      return
    }
    if (typeId === 'mob:yog-fist-dark') {
      fist.invisible = 0
      const hit = this.fistHit(fist, hero)
      const damage = hit ? this.random.NormalIntRange(10, 20) : 0
      this.emit('attack', fist, hero, { hit, damage, ranged: true, zap: true, yogFist: true, darkBolt: true }, fist.pos, hero.pos)
      if (hit) {
        this.damage(hero, damage, fist, false, { sourceBuff: 'effect:yog-dark-bolt' })
        const light = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:light' && actor.components[0]?.data.targetId === hero.id)
        if (light) {
          const left = Math.max(0, Number(light.components[0]?.data.left ?? 0) - 50)
          if (left <= 0) light.active = false
          else light.components[0]!.data.left = left
        }
      }
      this.spend(fist, 1)
      return
    }
  }

/** `Char.hit(fist, hero, true)` without rolling damage: two Float draws. */
export function fistHitImpl(this: Engine, fist: Mutable<MobState>, hero: Mutable<CharState>): boolean {
    const attack = this.dep.combatProfile(fist, this.w)
    const defense = this.dep.combatProfile(hero, this.w)
    return Math.fround(this.random.Float(attack.accuracy)) >= this.random.Float(defense.evasion)
  }

export function yogFistAfterTurnImpl(this: Engine, fist: Mutable<MobState>): void {
    const map = this.map()
    if (!fist.active || fist.hp <= 0 || fist.levelId !== this.w.currentLevelId) return
    if (fist.typeId === 'mob:yog-fist-burning') {
      if (map.terrain[fist.pos] === Terrain.WATER) this.setTerrain(fist.pos, Terrain.EMPTY)
      const evaporated = this.random.chances([0, 1, 2])
      for (let index = 0; index < evaporated; index++) {
        const cell = fist.pos + neighbours8(map.width)[this.random.Int(8)]!
        if (cell < 0 || cell >= map.passable.length) continue
        if (map.terrain[cell] === Terrain.WATER) this.setTerrain(cell, Terrain.EMPTY)
      }
      for (const offset of neighbours9(map.width)) {
        const cell = fist.pos + offset
        if (cell < 0 || cell >= map.passable.length || map.water[cell] || map.solid[cell]) continue
        const volume = this.fireVolumeAt(cell)
        if (volume < 4) this.igniteFire([{ cell, intensity: 4 - volume }])
      }
      return
    }
    if (fist.typeId === 'mob:yog-fist-soiled') {
      const furrowed = this.random.chances([0, 2, 1])
      for (let index = 0; index < furrowed; index++) {
        const cell = fist.pos + neighbours9(map.width)[this.random.Int(9)]!
        if (cell < 0 || cell >= map.passable.length) continue
        if (map.terrain[cell] === Terrain.GRASS) this.setTerrain(cell, Terrain.FURROWED_GRASS)
      }
      for (const offset of neighbours9(map.width)) {
        const cell = fist.pos + offset
        if (this.yogCanSpreadGrass(cell)) this.setTerrain(cell, Terrain.GRASS)
      }
      return
    }
    if (fist.typeId === 'mob:yog-fist-rotting') {
      if (map.water[fist.pos] && fist.hp < fist.ht) {
        const heal = Math.min(fist.ht - fist.hp, Math.floor(fist.ht / 50))
        if (heal > 0) {
          fist.hp += heal
          this.emit('heal', fist, fist, { action: 'rotting-fist-water-heal', amount: heal }, fist.pos, fist.pos)
        }
      }
    }
  }

export function yogCanSpreadGrassImpl(this: Engine, cell: number): boolean {
    if (cell < 0 || cell >= this.map().terrain.length) return false
    const map = this.map()
    if (map.solid[cell]) return false
    if (this.distance(cell, HALLS_BOSS_CELL) <= 4) return false
    return map.terrain[cell] !== Terrain.FURROWED_GRASS && map.terrain[cell] !== Terrain.HIGH_GRASS
  }

/** Dispatch scripted city/halls boss actions ahead of the generic Mob AI. */
export function bossPreTurnImpl(this: Engine, mob: Mutable<MobState>): boolean {
    if (mob.typeId === 'mob:dwarf-king') return this.dwarfKingPreTurn(mob)
    if (mob.typeId === 'mob:yog') return this.yogPreTurn(mob)
    if (this.isYogFist(mob.typeId)) return this.yogFistPreTurn(mob)
    return false
  }

export function despawnMobImpl(this: Engine, mob: Mutable<MobState>): void {
    mob.active = false
    mob.hp = 0
    const map = this.map()
    ;(map as { mobIds: number[] }).mobIds = map.mobIds.filter(id => id !== mob.id)
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id)
    this.emit('death', mob, null, { action: 'sheep-vanish' }, mob.pos, mob.pos)
  }
