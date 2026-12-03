/**
 * Turn advance, boomerang return and crystal spire acts — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type HeroState, type MapState, type ItemState, type MobState, SHAKE_CRYSTAL_ALERT, SHAKE_CRYSTAL_WAVE } from './contracts'
import { pointsInTalent } from './talents'
import { nextActor } from './scheduler'
import { requireRule } from './validation'
import { ensureDustGhostSpawnerImpl } from './corpse-dust'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { distanceMap, neighbours8, trueDistance, neighbours4, ballistica, BallisticaFlags, ballisticaSubPath } from './grid'
import { type MobDefinition } from './content'
import { RESURRECT_REQUEST_PREFIX } from './ankh'
import { hungerIsStarving, lockedFloorAllowsRegeneration } from './survival'

export function tickBoomerangReturnImpl(this: Engine): void {
    const pending = this.w.hero.boomerangReturn
    if (!pending || pending.levelId !== this.w.currentLevelId || this.w.scheduler.now < pending.returnAt) return
    const hero = this.w.hero
    ;(hero as Mutable<HeroState>).boomerangReturn = undefined
    const item = this.w.items.find(entry => entry.id === pending.itemId)
    if (!item) return
    const map = this.map()
    for (const heap of map.heaps) if (heap.itemIds.includes(item.id)) {
      ;(heap as Mutable<MapState['heaps'][number]>).itemIds = heap.itemIds.filter(id => id !== item.id)
    }
    map.heaps = map.heaps.filter(heap => heap.itemIds.length > 0)
    // `HeavyBoomerang.doPickUp` is a normal `collect()`, so the returned missile
    // can land in a carried MagicalHolster before falling back to the backpack.
    const container = hero.hp > 0 && hero.pos === pending.returnPos ? this.containerFor(item) : undefined
    if (container !== undefined) {
      ;(item as Mutable<ItemState>).location = { kind: 'inventory', ownerId: hero.id, containerId: container }
      this.stackIntoInventory(item as Mutable<ItemState>, container)
      hero.inventory.push(item.id)
      this.emit('item', hero, null, { action: 'boomerang-catch', itemId: item.id, typeId: item.typeId, cell: pending.returnPos }, pending.returnPos, hero.pos)
    } else {
      ;(item as Mutable<ItemState>).location = { kind: 'heap', levelId: pending.levelId, cell: pending.returnPos }
      let heap = map.heaps.find(entry => entry.cell === pending.returnPos)
      if (!heap) { heap = { cell: pending.returnPos, type: 'heap', seen: true, itemIds: [], components: [] }; (map.heaps as Mutable<MapState['heaps'][number]>[]).push(heap) }
      ;(heap as Mutable<MapState['heaps'][number]>).itemIds = [item.id, ...heap.itemIds]
      this.emit('item', hero, null, { action: 'boomerang-return', itemId: item.id, typeId: item.typeId, cell: pending.returnPos }, pending.returnPos, pending.returnPos)
    }
  }

export function advanceImpl(this: Engine): void {
    if (this.w.phase.kind === 'ended') return
    const heroState = this.w.hero
    if (heroState.endureUntil && heroState.endureUntil <= this.w.scheduler.now) {
      const odds = pointsInTalent(heroState.talents, 'even-the-odds')
      if (odds > 0) {
        const enemies = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.alignment === 'enemy' && mob.levelId === this.w.currentLevelId && this.distance(mob.pos, heroState.pos) <= 2).length
        ;(heroState as Mutable<HeroState>).evenTheOddsUntil = this.w.scheduler.now + 10
        ;(heroState as Mutable<HeroState>).evenTheOddsBonus = 0.05 * odds * enemies
      }
      ;(heroState as Mutable<HeroState>).endureUntil = undefined
    }
    if (this.w.hero.challengeUntil && this.w.hero.challengeUntil <= this.w.scheduler.now && this.w.hero.challengeTargetId) {
      ;(this.w.hero as Mutable<HeroState>).challengeTargetId = undefined
      ;(this.w.hero as Mutable<HeroState>).challengeUntil = undefined
      ;(this.w.hero as Mutable<HeroState>).challengeDamageTaken = 0
      ;(this.w.hero as Mutable<HeroState>).challengeEndedAt = this.w.scheduler.now
    }
    if ((this.w.hero.bodyFormUntil ?? 0) > 0 && this.w.hero.bodyFormUntil! <= this.w.scheduler.now) { (this.w.hero as Mutable<HeroState>).bodyFormUntil = undefined; (this.w.hero as Mutable<HeroState>).bodyFormEnchant = undefined; (this.w.hero as Mutable<HeroState>).bodyFormGlyph = undefined }
    if ((this.w.hero.spiritFormUntil ?? 0) > 0 && this.w.hero.spiritFormUntil! <= this.w.scheduler.now) { (this.w.hero as Mutable<HeroState>).spiritFormUntil = undefined; (this.w.hero as Mutable<HeroState>).spiritFormItemId = undefined }
    if ((this.w.hero.berserkUntil ?? 0) > 0 && this.w.hero.berserkUntil! <= this.w.scheduler.now) { (this.w.hero as Mutable<HeroState>).berserkUntil = undefined; (this.w.hero as Mutable<HeroState>).berserkRecoveringUntil = this.w.scheduler.now + 100 }
    const wall = this.w.hero.lightWall
    if (wall && wall.until <= this.w.scheduler.now) {
      wall.cells.forEach((cell, index) => { this.setTerrain(cell, wall.original[index]!) })
      ;(this.w.hero as Mutable<HeroState>).lightWall = undefined
    }
    // Ring of Might's folded strength follows MagicImmune / ring removal.
    this.reconcileRingStrength()
    this.recomputeHeroHT()
    this.w.hero.ready = false
    this.ensureLockedFloor()
    // A death inside a mob/hazard turn can open WndResurrect (unblessed ankh);
    // upstream `Hero.die` returns before `super.die`, so time must stop there.
    // Only the resurrect dialog pauses advance here: ordinary item/spell
    // selections are resolved *before* advance, and their phase must be allowed
    // to reach the hero branch that restores `awaiting-command`.
    const selectionPending = (): boolean => this.w.phase.kind === 'awaiting-selection'
      && this.w.phase.request.requestId.startsWith(RESURRECT_REQUEST_PREFIX)
    while (this.w.hero.hp > 0) {
      this.tickBoomerangReturn()
      const actor = nextActor([this.w.hero, ...this.w.mobs, ...this.w.actors], this.w.scheduler)
      requireRule(actor, 'unimplemented', 'No active actor')
      // Bomb.Fuse is an Actor at BLOB_PRIO+1 that explodes at its scheduled time;
      // resolve due fuses before the next actor acts.
      const due = this.nextBombFuse()
      if (due && due.explodeAt <= actor.time) {
        this.w.scheduler.now = Math.max(this.w.scheduler.now, due.explodeAt)
        this.detonateDueBombs()
        continue
      }
      this.w.scheduler.now = actor.time; this.w.scheduler.currentActorId = actor.id
      this.tickBossSummons()
      this.tickHazards()
      this.tickKeyWalls()
      this.tickPylonEnergy()
      this.tickFallingRocks()
      if (selectionPending()) return
      if (actor.kind === 'hero') {
        // `PitfallTrap.DelayedPit.act` runs before the hero's next action.
        if (this.tickDelayedPit()) {
          if ((this.w.phase as { kind: string }).kind === 'ended') return
          continue
        }
        this.tickSuperNova()
        this.tickGravityChaos()
        ensureDustGhostSpawnerImpl.call(this)
        // `Hero.act` -> `checkVisibleMobs()` runs before paralysis: a newly
        // visible enemy interrupts rest but does not consume this turn.
        if (this.heroResting) {
          const map = this.map()
          const visible = this.w.mobs.filter(mob => mob.active && mob.hp > 0
            && mob.levelId === map.id && mob.alignment === 'enemy' && map.heroFov[mob.pos])
          const newMob = visible.some(mob => !this.heroRestVisibleIds.has(mob.id))
          this.heroRestVisibleIds = new Set(visible.map(mob => mob.id))
          if (newMob) {
            this.heroResting = false
            this.heroRestTurns = 0
            this.refreshVision()
          }
        }
        if (this.w.hero.disguise) {
          const left = this.w.hero.disguise.turns - 1
          if (left <= 0) delete (this.w.hero as Mutable<HeroState>).disguise
          else (this.w.hero as Mutable<HeroState>).disguise = { ...this.w.hero.disguise, turns: left }
        }
        // Paralysis is a turn-skip counter upstream (Hero loses turns while the
        // Paralysis buff is active).
        if (this.hourglassStasisActive()) {
          // `timeStasis` keeps the hero paralysed for 5*usedCharge turns; each
          // skipped hero turn still advances time and lets mobs/hazards act.
          this.spend(this.w.hero, 1)
          this.tickHourglassStasis()
          this.tickMissingArtifacts()
          continue
        }
        // `MagicalSleep` keeps the hero paralysed until it detaches; upstream
        // `Hero.act` spends the tick without ever becoming ready while asleep.
        if (this.hasBuff(this.w.hero, 'buff:magical-sleep')) {
          this.spend(this.w.hero, 1)
          this.tickMissingArtifacts()
          continue
        }
        if (this.w.hero.paralysed > 0) {
          // A `Paralysis` buff actor owns its count and decrements it on
          // detach (`Paralysis.detach`); only raw-counter sources (gas, traps)
          // tick down here, exactly like `Mob.act`'s skip branch.
          if (!this.hasBuff(this.w.hero, 'buff:paralysis')) this.w.hero.paralysed--
          this.emit('buff', this.w.hero, null, { action: 'paralysis-tick', left: this.w.hero.paralysed })
          this.spend(this.w.hero, 1)
          continue
        }
        // `Hero.act`: while resting and no action was queued, spend one
        // `TIME_TO_REST` constant and schedule the next hero turn directly.
        // Full HP, a floor that blocks regeneration, or starvation would
        // otherwise spin forever synchronously, so stop after one turn when no
        // healing source can make progress (deliberate headless safety bound).
        if (this.heroResting) {
          const survival = this.survival()
          const canRegenerate = lockedFloorAllowsRegeneration(survival)
            && !hungerIsStarving(survival) && this.w.hero.hp < this.w.hero.ht
          const healing = this.hasBuff(this.w.hero, 'buff:healing')
          const stop = this.heroRestTurns >= 100000
            || (this.heroRestTurns > 0 && (this.w.hero.hp >= this.w.hero.ht || (!canRegenerate && !healing)))
          if (stop) {
            this.heroResting = false
            this.heroRestTurns = 0
          } else {
            this.heroRestTurns++
            this.spendConstant(this.w.hero, 1)
            this.tickMissingArtifacts()
            continue
          }
        }
        this.w.hero.ready = true
        // `Hero.ready()` also arms the self-trample branch of `actMove`.
        this.heroSelfTrampleReady = true
        if (this.timeFreezeActive()) {
          // Time is frozen: hero-attached buff actors (wand/artifact charging)
          // keep their scheduled time and must not tick per free action.
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        this.rechargeWands(); this.tickArtifacts(); this.tickMissingArtifacts()
        // A Levitation expiry on a chasm can end the run (fall damage) or move
        // the hero to the next floor; never overwrite that phase.
        if (this.w.phase.kind !== 'awaiting-command') return
        this.w.phase = { kind: 'awaiting-command' }; return
      }
      if (actor.kind === 'mob') this.mobTurn(this.w.mobs.find(m => m.id === actor.id)!)
      else if (actor.kind === 'respawner') this.miningRespawnerTurn(this.w.actors.find(a => a.id === actor.id)!)
      else this.buffTurn(this.w.actors.find(a => a.id === actor.id)!)
      // A mob action that killed the hero left WndResurrect open.
      if (selectionPending()) return
    }
    this.recordHeroDeathCause()
    this.recordBonesLeave()
    this.w.phase = { kind: 'ended', reason: 'hero-dead' }
  }

/** CrystalSpire.interact: the carried pickaxe rolls as owned by the spire. */
export function interactCrystalSpireImpl(this: Engine, spire: Mutable<MobState>): void {
    const hero = this.w.hero
    const pick = this.w.items.find(i => i.typeId === 'item:pickaxe' && (i.location.kind === 'inventory' || i.location.kind === 'equipped') && i.location.ownerId === hero.id)
    if (!pick) return
    const augment = pick.components.find(c => c.typeId === 'content:weapon')?.data.augment
    const factor = augment === 'speed' ? Math.fround(0.7) : augment === 'damage' ? Math.fround(1.5) : 1
    const dmg = Math.round(Math.fround(this.random.NormalIntRange(2 + pick.level, 15 + 3 * pick.level) * factor))
    this.damage(spire, dmg, null, false, { sourceBuff: 'item:pickaxe' })
    spire.crystalSpireCooldown = Math.fround((spire.crystalSpireCooldown ?? 0) - Math.fround(dmg / 10))
    if (!spire.active || spire.hp <= 0) {
      // Quest is global upstream; locate its existing saved component across floors.
      for (const map of this.w.levels) {
        const quest = this.readBlacksmithQuestState(map)
        if (quest) this.writeBlacksmithQuestState(map, { ...quest, bossBeaten: true })
      }
      // Preserve the spire's most recently calculated FOV, as upstream does.
      const fov = spire.fieldOfView.some(Boolean) ? spire.fieldOfView : this.smokeBlockedFov(spire.pos)
      for (let i = 0; i < this.map().terrain.length; i++) if (fov[i] && this.map().terrain[i] === Terrain.MINE_CRYSTAL) this.setTerrain(i, Terrain.EMPTY)
      for (const guardian of this.w.mobs.filter(m => m.active && m.levelId === spire.levelId && m.typeId === 'mob:crystal-guardian' && fov[m.pos])) this.damage(guardian, guardian.ht, null, false, { sourceBuff: 'effect:spire-spike' })
      for (const wisp of this.w.mobs.filter(m => m.active && m.hp > 0 && m.levelId === spire.levelId && m.typeId === 'mob:crystal-wisp' && fov[m.pos])) {
        // Buff.affect, not prolong: an existing Blindness keeps its duration.
        if (!this.hasBuff(wisp, 'buff:blindness')) this.addBuff(wisp, 'blindness', 5)
      }
      this.emit('level', spire, hero, { action: 'crystal-spire-defeated', questBossBeaten: true, shake: SHAKE_CRYSTAL_ALERT }, spire.pos, hero.pos)
    }
    spire.crystalSpireHits = (spire.crystalSpireHits ?? 0) + 1
    if (spire.crystalSpireHits === 1) this.emit('log', spire, hero, { action: 'crystal-spire-warning', messageKey: 'actors.mobs.crystalspire.warning', shake: SHAKE_CRYSTAL_WAVE }, spire.pos, hero.pos)
    if (spire.crystalSpireHits >= 3) {
      if (spire.crystalSpireHits === 3) {
        spire.crystalSpireCooldown = 1
        this.emit('log', spire, hero, { action: 'crystal-spire-alert', messageKey: 'actors.mobs.crystalspire.alert', shake: SHAKE_CRYSTAL_ALERT }, spire.pos, hero.pos)
      }
      for (const wisp of this.w.mobs.filter(m => m.active && m.hp > 0 && m.levelId === spire.levelId && m.typeId === 'mob:crystal-wisp' && m.ai !== 'hunting' && m.target !== spire.pos)) {
        // Mob.beckon: notice, preserve FLEEING, otherwise WANDERING; no aggro.
        if (wisp.ai !== 'fleeing') wisp.ai = 'wandering'
        wisp.target = spire.pos
        this.emit('buff', wisp, spire, { action: 'notice', beckon: true }, wisp.pos, spire.pos)
      }
      const guardians = this.w.mobs.filter(m => m.active && m.hp > 0 && m.levelId === spire.levelId && m.typeId === 'mob:crystal-guardian')
      if (guardians.some(m => m.ai !== 'hunting' && m.target !== spire.pos)) {
        const passable = this.map().terrain.map(t => t === Terrain.MINE_CRYSTAL || (terrainFlags(t) & TerrainFlag.PASSABLE) !== 0)
        const distances = distanceMap(this.map().width, this.map().height, spire.pos, passable)
        for (const guardian of guardians) {
          const d = distances[guardian.pos]!
          if (guardian.ai === 'sleeping') {
            guardian.ai = 'hunting'; guardian.enemyId = hero.id; guardian.target = spire.pos
            if (d < 20) guardian.paralysed = Math.max(guardian.paralysed, 20 - d)
          } else if (guardian.ai !== 'hunting' && guardian.target !== spire.pos) {
            guardian.target = spire.pos; guardian.ai = 'hunting'; guardian.enemyId = hero.id
            if (d > 8) this.addBuff(guardian, 'haste', Math.max(15, Math.round(Math.fround((d - 8) / 2))))
          }
        }
      }
    }
    hero.invisible = 0
    if (this.timeFreezeActive()) this.detachHourglassActive('attack')
    this.dispelCloakStealth()
    this.spend(hero, augment === 'speed' ? Math.fround(2 / 3) : augment === 'damage' ? Math.fround(5 / 3) : 1)
    this.emit('attack', hero, spire, { action: 'crystal-spire-pickaxe', damage: dmg, hits: spire.crystalSpireHits }, hero.pos, spire.pos)
  }

export function crystalSpireTurnImpl(this: Engine, spire: Mutable<MobState>): void {
    const map = this.map(), hero = this.w.hero
    spire.fieldOfView = [...this.smokeBlockedFov(spire.pos)]
    this.throwCrystalActorItem(spire)
    spire.enemyId = hero.id
    spire.enemySeen = hero.hp > 0 && !!spire.fieldOfView[hero.pos] // tracks invisibility
    const queue = spire.crystalSpireTargetedCells ?? []
    const cells = queue.shift()
    if (cells) {
      // Terrain changes all precede damage and movement. Resolve occupants again per cell.
      for (const cell of cells) if (!this.w.mobs.some(m => m.active && m.levelId === map.id && m.pos === cell && m.typeId === 'mob:crystal-spire')) this.setTerrain(cell, Terrain.MINE_CRYSTAL)
      for (const cell of cells) {
        const ch = hero.active && hero.pos === cell ? hero : this.w.mobs.find(m => m.active && m.hp > 0 && m.levelId === map.id && m.pos === cell)
        if (!ch || ch.typeId === 'mob:crystal-spire' || ch.typeId === 'mob:crystal-wisp') continue
        let dmg = this.random.NormalIntRange(6, 15)
        if (ch.typeId === 'mob:crystal-guardian') { dmg += 12; this.addBuff(ch, 'cripple', 30) }
        // `CrystalSpire.SpikeWave`: the hero loses 100 mining quest points before damage.
        else if (ch.kind === 'hero') this.addQuestScore(2, -100)
        this.damage(ch, dmg, null, false, { sourceBuff: 'effect:spire-spike' })
        const origin = ch.typeId === 'mob:crystal-guardian' ? hero.pos : spire.pos
        const properties = (this.dep.definitions.get(ch.typeId) as MobDefinition | undefined)?.properties ?? []
        let move = cell
        if (ch.typeId === 'mob:crystal-guardian' || !properties.includes('IMMOVABLE')) for (const offset of neighbours8(map.width)) {
          const next = cell + offset
          if (this.validCell(next) && !map.solid[next] && !this.occupied().includes(next) && trueDistance(map.width, next, origin) > trueDistance(map.width, move, origin)) move = next
        }
        if (ch.active && ch.hp > 0 && move !== cell) {
          ch.previousPos = ch.pos; ch.pos = move
          this.occupyPushedChar(ch)
          this.emit('move', ch, null, { action: 'crystal-spire-knockback' }, cell, move)
        }
      }
      // `PixelScene.shake(1, 0.7f)` + `Assets.Sounds.SHATTER` fire once the wave
      // has resolved, before the next wave's targeted cells are shown.
      this.emit('level', spire, hero, { action: 'crystal-spire-wave', cells, shake: SHAKE_CRYSTAL_WAVE }, spire.pos, hero.pos)
      if (queue.length) this.emit('buff', spire, hero, { action: 'crystal-spire-target', cells: queue[0]!, delay: 1 }, spire.pos, hero.pos)
    }
    spire.crystalSpireTargetedCells = queue
    if ((spire.crystalSpireHits ?? 0) < 3 || !spire.enemySeen) { this.spend(spire, 1); return }
    if ((spire.crystalSpireCooldown ?? 0) > 0) {
      spire.crystalSpireCooldown = Math.fround(spire.crystalSpireCooldown! - 1)
      this.spend(spire, 1); return
    }
    const spread = (current: number[]) => {
      const result: number[] = []
      for (const cell of current) for (const offset of neighbours4(map.width)) {
        const next = cell + offset
        if (this.validCell(next) && (!map.solid[next] || map.terrain[next] === Terrain.MINE_CRYSTAL) && !current.includes(next) && !result.includes(next)) result.push(next)
      }
      return result
    }
    const diamond = this.random.Int(2) === 0
    let target: number[]
    if (diamond) { target = [hero.pos]; target.push(...spread(target)) }
    else {
      const aim = ballistica(spire.pos, hero.pos, BallisticaFlags.WONT_STOP, this.ballisticaWorld())
      target = []
      for (const cell of ballisticaSubPath(aim, 1, 7)) {
        if (map.solid[cell] && map.terrain[cell] !== Terrain.MINE_CRYSTAL) break
        target.push(cell)
      }
    }
    const waves = [[...target]]
    if (spire.hp < Math.fround(2 * spire.ht / 3)) {
      target.push(...spread(target)); waves.push([...target])
      if (spire.hp < Math.fround(spire.ht / 3)) { target.push(...spread(target)); waves.push([...target]) }
    }
    spire.crystalSpireTargetedCells = waves
    spire.crystalSpireCooldown = Math.fround((spire.crystalSpireCooldown ?? 0) + 15)
    const delay = Math.max(1, Math.min(3, Math.ceil(Math.max(0, hero.time - this.w.scheduler.now))))
    this.emit('buff', spire, hero, { action: 'crystal-spire-target', cells: waves[0]!, delay, pattern: diamond ? 'diamond' : 'line' }, spire.pos, hero.pos)
    this.spend(spire, delay)
  }
