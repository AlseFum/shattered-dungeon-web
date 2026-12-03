/**
 * Fire/hazards and on-hit mob effects — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type ItemDefinition, type MobDefinition } from './content'
import { type Mutable, type ItemState, type ComponentState, type HazardKind, type HazardState, type MapState, type MobState, type CharState, type Cell, type HazardSacrificePrize, SHAKE_DM100 } from './contracts'
import { type FireContext, addHazard, tickHazards, igniteFire, destroyTerrain } from './engine-fire'
import { addBombFuse } from './engine-bombs'
import { ballistica, BallisticaFlags, neighbours8 } from './grid'
import { clone } from './validation'
import { type CombatProfile, rollMelee } from './combat'
import { GOLD_ITEM_ID } from './content-ids'
import { defaultAscensionSpawningWeight } from './engine-ascension'
import { SACRIFICIAL_MARKED_BUFF_TYPE, SACRIFICIAL_MARKED_COMPONENT_TYPE, SACRIFICIAL_MARKED_DURATION, sacrificeCharacter } from './sacrificial-fire'
import { evolveHallowedTerrain } from './hallowed-terrain'
import { lockedFloorAllowsRegeneration } from './survival'

/** `Wand.Charger.gainCharge`: float partial charge per carried/equipped wand. */
export function chargeWandsImpl(this: Engine, amount: number): void {
    for (const raw of this.w.items) {
      if (raw.location.kind !== 'inventory' && raw.location.kind !== 'equipped') continue
      const definition = this.dep.definitions.get(raw.typeId) as ItemDefinition | undefined
      const wand = definition?.kind === 'item' ? definition.wand : undefined
      if (!wand) continue
      const item = raw as Mutable<ItemState>
      const max = this.wandMaxCharges(item, definition!)
      if ((item.charges ?? 0) >= max) continue
      const charger = item.components.find(component => component.typeId === 'content:wand-charger') as Mutable<ComponentState> | undefined
      if (!charger) continue
      let partial = Number(charger.data.partial ?? 0) + amount
      let charges = item.charges ?? 0
      while (partial >= 1 && charges < max) { charges++; partial-- }
      if (charges >= max) partial = 0
      charger.data.partial = partial
      item.charges = charges
      this.emit('item', this.w.hero, null, { action: 'wand-charge', itemId: item.id, charges, partial }, this.w.hero.pos, this.w.hero.pos)
    }
  }

export function weaponStatsImpl(this: Engine): NonNullable<ItemDefinition['weapon']> | undefined {
    const id = this.w.hero.equipment.weapon
    if (!id) return undefined
    const item = this.w.items.find(entry => entry.id === id)
    const definition = item ? this.dep.definitions.get(item.typeId) as ItemDefinition | undefined : undefined
    return definition?.weapon
  }

export function fireContextImpl(this: Engine): FireContext {
    const self = this
    return {
      w: this.w,
      dep: this.dep,
      map: () => self.map(),
      emit: (type, actor, target, data, from, to) => self.emit(type, actor, target, data, from, to),
      random: this.random,
      damage: (target, amount, source, sourceBuff) => self.damage(target, amount, source, false, sourceBuff === undefined ? {} : { sourceBuff }),
      addBuff: (target, kind, left) => self.addBuff(target, kind, left),
      applyCorrosion: (target, duration, damage, source) => self.applyCorrosion(target, duration, damage, source),
      setTerrain: (cell, terrain) => self.setTerrain(cell, terrain),
      igniteBomb: (cell, itemId, range) => self.igniteBomb(cell, itemId, range),
      shatterPotion: (cell, typeId) => self.shatterPotion(cell, typeId),
      charProperties: target => self.charProperties(target),
      freezeHeap: cell => { self.freezeHeapAt(cell) },
      addQuestScore: (slot, delta) => self.addQuestScore(slot, delta),
      charAt: cell => self.charAtCell(cell),
      markSacrificial: target => {
        const newlyMarked = !self.hasBuff(target, SACRIFICIAL_MARKED_BUFF_TYPE)
        self.upsertTimedBuff(
          target, SACRIFICIAL_MARKED_BUFF_TYPE, SACRIFICIAL_MARKED_COMPONENT_TYPE,
          SACRIFICIAL_MARKED_DURATION, {}, 'max',
        )
        return newlyMarked
      },
      burstSacrificial: (cells, count) => {
        self.emit('terrain', self.w.hero, null, { action: 'sacrificial-burst', cells, count }, cells[0] ?? null, null)
      },
      sacrificialMobCount: () => {
        let count = 0
        for (const mob of self.w.mobs) {
          if (!mob.active || mob.hp <= 0 || mob.levelId !== self.w.currentLevelId || mob.alignment !== 'enemy') continue
          const properties = (self.dep.definitions.get(mob.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
          if (properties.includes('MINIBOSS')) continue
          count += defaultAscensionSpawningWeight(mob)
        }
        return Math.round(count)
      },
      spawnFloorMob: limit => self.spawnSacrificialMob(limit),
      evolveHallowedTerrain: hazard => evolveHallowedTerrainImpl.call(self, hazard),
    }
  }

/** `HallowedGround.HallowedTerrain.evolve()` adapter for the hazard tick. */
export function evolveHallowedTerrainImpl(this: Engine, hazard: Mutable<HazardState>): Mutable<HazardState> | null {
    return evolveHallowedTerrain({
      w: this.w,
      map: () => this.map(),
      randomInt: max => this.random.Int(max),
      setTerrain: (cell, terrain) => this.setTerrain(cell, terrain),
      actorAt: cell => this.actorAt(cell),
      charFlying: target => this.charFlying(target),
      regenerationOn: () => lockedFloorAllowsRegeneration(this.survival()),
      lifeLinkAlly: () => this.lifeLinkSpellAlly(),
      addBuff: (target, kind, left) => this.addBuff(target, kind, left),
      incBarrierShield: (target, amount) => this.incBarrierShield(target, amount),
      emit: (type, actor, target, data, from, to) => this.emit(type, actor, target, data, from, to),
    }, hazard)
  }

/**
   * `SacrificialFire.sacrifice(Char)` for the engine: volume consumption,
   * XP/bonus-spawn bookkeeping, reward drop and the death-from-sacrifice badge.
   */
export function triggerSacrificialFireImpl(this: Engine, target: Mutable<CharState>): void {
    const self = this
    sacrificeCharacter({
      map: this.map(),
      depth: this.map().depth,
      random: this.random,
      log: messageKey => self.emit('log', self.w.hero, null, { action: 'sacrificial-fire', messageKey }),
      burst: (cells, count) => self.emit('terrain', self.w.hero, null, { action: 'sacrificial-burst', cells, count }, cells[0] ?? null, null),
      dropPrize: (prize, cell) => dropSacrificialPrize(this, prize, cell),
      unlockDeathFromSacrifice: () => self.unlockRunBadges(['badge:death-from-sacrifice']),
      removeLandmark: () => self.unnoteLandmark('SACRIFICIAL_FIRE'),
    }, target)
  }

/** Materialise the paint-time `SacrificeRoom.prize` roll on the fire cell. */
function dropSacrificialPrize(engine: Engine, prize: HazardSacrificePrize, cell: number): void {
    if (prize.typeId === GOLD_ITEM_ID) {
      engine.spawnItem(GOLD_ITEM_ID, cell, prize.quantity)
      return
    }
    engine.spawnItem(prize.typeId, cell, 1, item => {
      item.level = prize.level
      item.levelKnown = false
      item.cursed = prize.cursed
      item.cursedKnown = prize.cursedKnown
      item.identified = false
      const component = item.components.find(entry => entry.typeId === 'content:weapon')
      if (!component) return
      if (prize.enchantment !== undefined) component.data.enchantment = prize.enchantment
      if (prize.affix) {
        component.data.equipmentAffixId = prize.affix.affixId
        component.data.equipmentAffixClass = prize.affix.upstreamClass
        component.data.equipmentAffixTier = prize.affix.tier
        component.data.equipmentAffixRuntimeSupported = prize.affix.runtimeId !== null
        if (prize.affix.runtimeId !== null) component.data.equipmentAffixRuntimeId = prize.affix.runtimeId
      }
    })
  }

export function addHazardImpl(this: Engine, kind: HazardKind, cells: readonly number[], turns: number, intensity?: readonly number[], strength?: number, source?: string): void {
    addHazard(this.fireContext(), kind, cells, turns, intensity, strength, source)
  }

export function tickHazardsImpl(this: Engine): void {
    tickHazards(this.fireContext())
  }

export function igniteFireImpl(this: Engine, seeds: readonly { readonly cell: number; readonly intensity: number }[], add = false): void {
    igniteFire(this.fireContext(), seeds, add)
  }

/** Used through `BombContext`; kept public so the cast target satisfies the interface. */
export function destroyTerrainImpl(this: Engine, cell: number, action: 'fire-destroy' | 'explosion-destroy' | 'disintegration-destroy'): void {
    destroyTerrain(this.fireContext(), cell, action)
  }

/** FrostBomb post-explosion chill area. */
export function chillAreaImpl(this: Engine, cell: number, range: number): void {
    const map = this.map()
    for (const actor of [this.w.hero, ...this.w.mobs]) {
      if (!actor.active || actor.hp <= 0 || actor.levelId !== this.w.currentLevelId || map.solid[actor.pos]) continue
      const dx = Math.abs(actor.pos % map.width - cell % map.width)
      const dy = Math.abs(Math.floor(actor.pos / map.width) - Math.floor(cell / map.width))
      if (Math.max(dx, dy) <= range) this.addBuff(actor, 'chill', 10)
    }
  }

/** Firebomb post-explosion Fire seeds. */
export function igniteAreaImpl(this: Engine, cell: number, range: number): void {
    const map = this.map()
    const seeds: { cell: number; intensity: number }[] = []
    for (let candidate = 0; candidate < map.terrain.length; candidate++) {
      if (map.solid[candidate]) continue
      const dx = Math.abs(candidate % map.width - cell % map.width)
      const dy = Math.abs(Math.floor(candidate / map.width) - Math.floor(cell / map.width))
      if (Math.max(dx, dy) <= range) seeds.push({ cell: candidate, intensity: 10 })
    }
    if (seeds.length > 0) this.igniteFire(seeds)
  }

/** Used through `FireContext`: burning heaps light their bomb fuse at the current time. */
export function igniteBombImpl(this: Engine, cell: number, itemId: string, range: number): void {
    addBombFuse(this.bombContext(), cell, itemId, this.w.scheduler.now, range)
  }

/** `PotionOfPurity.shatter`: clear harmful blobs within PathFinder distance 3. */
export function clearHazardsAroundImpl(this: Engine, cell: number, distance: number): void {
    const map = this.map() as Mutable<MapState>
    if (!map.hazards?.length) return
    const width = map.width
    // PathFinder.buildDistanceMap(cell, solid, distance): solid cells block.
    const allowed = new Set<number>()
    if (!map.solid[cell]) {
      allowed.add(cell)
      let frontier = [cell]
      for (let step = 0; step < distance; step++) {
        const next: number[] = []
        for (const current of frontier) {
          for (const neighbour of [current - 1, current + 1, current - width, current + width]) {
            if (neighbour < 0 || neighbour >= map.terrain.length || map.solid[neighbour] || allowed.has(neighbour)) continue
            allowed.add(neighbour); next.push(neighbour)
          }
        }
        frontier = next
      }
    }
    const hadSacrificialFire = map.hazards.some(hazard => hazard.kind === 'sacrificial-fire' && hazard.levelId === map.id)
    map.hazards = map.hazards.flatMap(hazard => {
      if (hazard.levelId !== this.w.currentLevelId) return [hazard]
      const cells: number[] = []
      const intensity: number[] = []
      hazard.cells.forEach((entry, index) => {
        if (allowed.has(entry)) return
        cells.push(entry)
        if (hazard.intensity !== undefined) intensity.push(hazard.intensity[index] ?? 1)
      })
      return cells.length > 0 ? [{ ...hazard, cells, ...(hazard.intensity !== undefined ? { intensity } : {}) }] : []
    })
    // `SacrificialFire` volume 0 -> `Notes.remove(landmark())`.
    if (hadSacrificialFire && !map.hazards.some(hazard => hazard.kind === 'sacrificial-fire' && hazard.levelId === map.id)) {
      this.unnoteLandmark('SACRIFICIAL_FIRE')
    }
  }

/** `Potion.shatter` subset used by Heap.burn/bomb explosion and potion throws. */
export function dm200GasImpl(this: Engine, mob: Mutable<MobState>, hero: Mutable<CharState>): void {
    const map = this.map()
    const occupied = new Set(this.occupied())
    const bolt = ballistica(mob.pos, hero.pos, BallisticaFlags.MAGIC_BOLT, { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit, hasChar: cell => occupied.has(cell) })
    const cells = [...bolt.path.filter(cell => map.passable[cell]), ...this.cellsWithin(mob.pos, 1)]
    while (cells.length > 10) cells.shift()
    // DM-201 vents CorrosiveGas; DM-200 vents ToxicGas.
    const kind = mob.typeId === 'mob:dm201' ? 'corrosive-gas' : 'toxic-gas'
    // DM200: 20 ToxicGas along the path, 100 at the collision cell; DM201
    // vents 15/5 CorrosiveGas. Use the ported hazard volume model.
    const collision = bolt.collisionPos
    const values = cells.map(candidate => candidate === collision ? 100 : 20)
    this.addHazard(kind, [...cells, hero.pos], 99, [...values, 100])
    this.emit('terrain', mob, hero, { action: mob.typeId === 'mob:dm201' ? 'dm201-gas' : 'dm200-gas' }, mob.pos, hero.pos)
  }

export function blinkAdjacentImpl(this: Engine, mob: Mutable<MobState>): boolean {
    const hero = this.w.hero
    const occupied = new Set(this.occupied())
    const width = this.map().width
    for (const offset of [0, -width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
      const cell = hero.pos + offset
      if (cell < 0 || cell >= this.map().passable.length || !this.map().passable[cell] || occupied.has(cell)) continue
      if (!this.smokeBlockedFov(cell)[mob.pos]) continue
      this.move(mob, cell)
      this.emit('move', mob, hero, { action: 'succubus-blink', to: cell }, mob.previousPos, cell)
      return true
    }
    return false
  }

export function teleportMobImpl(this: Engine, mob: Mutable<MobState>, cell: number | null, action: string): void {
    const map = this.map()
    let destination = cell
    if (destination === null || !map.passable[destination] || this.occupied().includes(destination)) {
      const candidates: number[] = []
      for (let c = 0; c < map.passable.length; c++) if (map.passable[c] && !this.occupied().includes(c)) candidates.push(c)
      if (candidates.length === 0) return
      destination = candidates[this.random.Int(candidates.length)]!
    }
    const from = mob.pos
    this.move(mob, destination)
    this.emit('move', mob, null, { action, from, to: destination }, from, destination)
  }

export function golemTeleportImpl(this: Engine, golem: Mutable<MobState>): void {
    const hero = this.w.hero
    const occupied = new Set(this.occupied())
    const width = this.map().width
    let best: Cell | null = null
    let bestDistance = this.distance(golem.pos, hero.pos)
    for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
      const cell = golem.pos + offset
      if (cell < 0 || cell >= this.map().passable.length || !this.map().passable[cell] || occupied.has(cell)) continue
      const distance = this.distance(cell, hero.pos)
      if (distance > bestDistance) { best = cell; bestDistance = distance }
    }
    if (best === null) return
    this.move(hero, best)
    this.emit('move', golem, hero, { action: 'golem-teleport', to: best }, hero.previousPos, best)
  }

export function necromancerSummonImpl(this: Engine, mob: Mutable<MobState>): void {
    const occupied = new Set(this.occupied())
    const width = this.map().width
    for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
      const cell = mob.pos + offset
      if (cell < 0 || cell >= this.map().passable.length || !this.map().passable[cell] || occupied.has(cell)) continue
      const summon = (this.dep.definitions.get(mob.typeId) as MobDefinition | undefined)?.special
      if (summon?.kind !== 'necromancer-summon') return
      const definition = this.dep.definitions.get(summon.minionTypeId)
      if (!definition || definition.status === 'unimplemented') return
      const minion = clone(this.dep.createMob(summon.minionTypeId, this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
      minion.summonerId = mob.id
      this.w.mobs.push(minion)
      this.map().mobIds.push(minion.id)
      this.w.scheduler.actorOrder.push(minion.id)
      this.ascensionOnMobAdded(minion)
      this.emit('buff', mob, minion, { action: 'necromancer-summon' }, mob.pos, cell)
      return
    }
  }

export function guardChainImpl(this: Engine, guard: Mutable<MobState>, hero: Mutable<CharState>): boolean {
    const map = this.map()
    const occupied = new Set(this.occupied())
    const chain = ballistica(guard.pos, hero.pos, BallisticaFlags.PROJECTILE, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: cell => occupied.has(cell),
    })
    if (chain.collisionPos !== hero.pos) return false
    let pull: Cell | null = null
    for (let i = 1; i < chain.path.length; i++) {
      const cell = chain.path[i]!
      if (cell === hero.pos) break
      if (map.solid[cell] || map.pit[cell] || occupied.has(cell)) continue
      pull = cell
      break
    }
    if (pull === null) return false
    this.move(hero, pull)
    // Guard.pullEnemy: Cripple 4 after the chain pull.
    this.addBuff(hero, 'cripple', 4)
    guard.target = hero.pos
    this.emit('move', guard, hero, { action: 'guard-chain', from: hero.previousPos, to: hero.pos, cripple: 4 }, hero.previousPos, hero.pos)
    return true
  }

/** CrystalWisp.zap: fixed TICK, dispel before magic hit, no DR/proc draws. */
export function crystalWispZapImpl(this: Engine, mob: Mutable<MobState>, target: Mutable<CharState>): void {
    this.spend(mob, 1)
    mob.invisible = 0
    const hit = this.eyeRipperHit(mob, target, true)
    const damage = hit ? this.random.NormalIntRange(5, 10) : 0
    this.emit('attack', mob, target, { hit, damage, ranged: true, zap: true, sourceEffect: 'effect:crystal-wisp-light-beam' }, mob.pos, target.pos)
    if (hit) this.damage(target, damage, mob, false, { sourceBuff: 'effect:crystal-wisp-light-beam' })
  }

export function shamanZapImpl(this: Engine, mob: Mutable<MobState>, hero: Mutable<CharState>): void {
    const attackProfile: CombatProfile = { ...this.dep.combatProfile(mob, this.w), damageMin: 6, damageMax: 15, armorRolls: [] }
    const defense = this.dep.combatProfile(hero, this.w)
    const result = rollMelee(this.random, attackProfile, defense)
    this.emit('attack', mob, hero, { hit: result.hit, damage: result.damage, ranged: true, zap: true }, mob.pos, hero.pos)
    if (result.hit) {
      this.damage(hero, result.damage, mob, false, { sourceBuff: 'effect:shaman-earthen-bolt' })
      if (this.random.Int(2) === 0) {
        const hex = mob.typeId === 'mob:shaman-red' ? 'weakness' : mob.typeId === 'mob:shaman-blue' ? 'vulnerable' : 'hex'
        // `Shaman.zap` (`Shaman.java:120-123`): DEBUFF plays for the hero as soon
        // as the hex roll succeeds, even if the buff is then resisted.
        this.emit('buff', hero, null, { action: 'shaman-hex', typeId: `buff:${hex}` }, hero.pos, hero.pos)
        this.addBuff(hero, hex, 10)
      }
    }
  }

export function magicBoltHitsImpl(this: Engine, from: Cell, to: Cell): boolean {
    const map = this.map()
    const occupied = new Set(this.occupied())
    const bolt = ballistica(from, to, BallisticaFlags.MAGIC_BOLT, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: cell => occupied.has(cell),
    })
    return bolt.collisionPos === to
  }

export function retreatStepImpl(this: Engine, mob: Mutable<MobState>): Cell | null {
    const hero = this.w.hero
    const map = this.map()
    const occupied = new Set(this.occupied(mob.id))
    let best: Cell | null = null
    let bestDistance = this.distance(mob.pos, hero.pos)
    for (const offset of neighbours8(map.width)) {
      const candidate = mob.pos + offset
      if (candidate < 0 || candidate >= map.terrain.length || !map.passable[candidate] || occupied.has(candidate)) continue
      const distance = this.distance(candidate, hero.pos)
      if (distance > bestDistance) { best = candidate; bestDistance = distance }
    }
    return best
  }

export function dm100ZapImpl(this: Engine, mob: Mutable<MobState>, hero: Mutable<CharState>): void {
    const attackProfile: CombatProfile = { ...this.dep.combatProfile(mob, this.w), damageMin: 3, damageMax: 10, armorRolls: [] }
    const defense = this.dep.combatProfile(hero, this.w)
    const result = rollMelee(this.random, attackProfile, defense)
    this.emit('attack', mob, hero, { hit: result.hit, damage: result.damage, ranged: true, zap: true, ...(result.hit ? { shake: SHAKE_DM100 } : {}) }, mob.pos, hero.pos)
    if (result.hit) this.damage(hero, result.damage, mob, false, { sourceBuff: 'effect:dm100-lightning-bolt' })
  }

export function potionSplashImpl(this: Engine, cell: number): void {
    this.clearFireCell(cell)
    const target = this.actorAt(cell)
    if (target && target.alignment === 'ally') {
      this.removeBuffType(target as Mutable<CharState>, 'buff:burning')
      this.removeBuffType(target as Mutable<CharState>, 'buff:ooze')
    }
  }

export function freezingAffectImpl(this: Engine, target: Mutable<CharState>): void {
    const turns = this.map().water[target.pos] ? 30 : 10
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:frost' && actor.components[0]?.data.targetId === target.id)
    if (existing) {
      existing.components[0]!.data.left = Number(existing.components[0]!.data.left ?? 0) + turns
      return
    }
    this.addBuff(target, 'frost', turns)
  }

export function clearFireCellImpl(this: Engine, cell: number): void {
    const map = this.map() as Mutable<MapState>
    if (!map.hazards?.length) return
    map.hazards = map.hazards.flatMap(hazard => {
      if (hazard.kind !== 'fire' || hazard.levelId !== map.id) return [hazard]
      const cells: number[] = []
      const intensity: number[] = []
      hazard.cells.forEach((entry, index) => {
        if (entry === cell) return
        cells.push(entry)
        if (hazard.intensity !== undefined) intensity.push(hazard.intensity[index] ?? 1)
      })
      return cells.length > 0 ? [{ ...hazard, cells, ...(hazard.intensity !== undefined ? { intensity } : {}) }] : []
    })
  }
