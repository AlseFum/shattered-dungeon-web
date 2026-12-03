/**
 * Throwing items, darts and missiles — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type ItemState, type Cell, type CharState, type HeroState, type ComponentState, type MapState, type MobState, type EquipmentSlot, type PinCushionItemSnapshot } from './contracts'
import { type PlantKind, type PlantSeedKind, activatePlant, throwSeed } from './plants'
import { requireRule, clone } from './validation'
import { ballistica, BallisticaFlags, isAdjacent, neighbours8, distanceMap, UNREACHABLE, type BallisticaResult, neighbours9, trueDistance } from './grid'
import { pointsInTalent, effectiveStrength, pointBlankFactor, sharedUpgradeLevel, durableProjectileUses, durableTipsUses } from './talents'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { ITEM_IDS } from './content-ids'
import { TRINKET_IDS } from './trinkets'
import { itemAllowsBaseActions } from './item-actions'
import { type ItemDefinition, weaponEffectiveLevel } from './content'
import { spiritBowDamageRange, spiritBowStrengthRequirement } from './spirit-bow'
import { snipersMarkBonus, snipersMarkDamageFactor, snipersMarkShotTurns, snipersMarkTurns } from './snipers-mark'
import { PLANT_SEED_BY_TYPE_ID, THROWN_RUNESTONE_TYPE_IDS, DART_TIP_REQUEST_PREFIX, DART_CLEAN_REQUEST_PREFIX } from './engine-constants'
import { hasMagicImmunity } from './magic-immunity'
import { detonateAt } from './engine-bombs'
import { throwHoneypotImpl, dropPotImpl } from './honeypot'
import { trinityEnchantment } from './enchant-chances'
import { runWeaponEnchantProc, type WeaponEnchantProcOutcome } from './weapon-proc'
import type { WeaponDamageTrackers } from './weapon-trackers'
import { isDartType, dartDamageRange, tippedDartEffect, MAX_DURABILITY as DART_MAX_DURABILITY, CROSSBOW_ID, CHARGED_SHOT_AREA_RADIUS, dartDurabilityPerUse, isTippedDartType, tippedDartForSeed, lotusPreserveAt } from './darts'
import { missileDamageFactor, missileDurabilityMultiplier, weaponAugmentOf } from './missile-augment'
import { progressItemIdentification } from './item-identification'
import { EMPTY_PIN_CUSHION, plainDartSnapshot, stickMissile, stuckMissileSnapshot } from './pin-cushion'
import { type CombatProfile, rollMelee } from './combat'
import { momentumStateFromWorld } from './engine'
import { momentumProjectileAccuracyMultiplier, momentumProjectileDamageMultiplier } from './rogue-subclass'
import { invisibleSurpriseAccuracy, mobDefenseSkill, mobSurprisedBy } from './mob-specials'
import { reasonSourceCandidates } from './combat-reason-sources'
import { hitReasonFor, missReasonFor } from './hit-reason'
import { sniperNoBlockDamage, sniperRangedDamage, enragedCatalystMultiplier } from './subclass'
import { blastWaveOpenSpace } from './engine-geometry'

/** `SpiritBow.harmfulPlants`: `Random.element` index order upstream. */
const HARMFUL_PLANTS: readonly PlantKind[] = Object.freeze(['blindweed', 'firebloom', 'icecap', 'sorrowmoss', 'stormvine'])

/** Out-parameter for `Dart.proc`: crossbow.proc's returned damage and trackers. */
export interface DartProcResult {
  outcome?: WeaponEnchantProcOutcome
}

/**
   * `Plant.Seed.onThrow(cell)`: detach the seed, then either plant it or (for
   * ALCHEMY/pit/trap/no-herbalism) let it fall as an ordinary heap item. The
   * Warden's furrowed-grass ring is part of `throwSeed` itself.
   */
export function throwPlantSeedImpl(this: Engine, item: Mutable<ItemState>, cell: Cell, seed: PlantSeedKind): void {
    const hero = this.w.hero
    requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
    requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
    const map = this.map()
    const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: c => this.occupied(hero.id).includes(c),
    })
    const landing = shot.collisionPos
    const hit = this.actorAt(landing)
    const improvised = pointsInTalent(hero.talents, 'improvised-projectiles')
    const itemId = item.id
    const typeId = item.typeId
    this.consume(item, 'throw')
    // `Item.cast` improvised-projectile branch: any non-missile item blinds a
    // hostile target on landing, on its own cooldown.
    if (improvised > 0 && hit?.kind === 'mob' && hit.alignment === 'enemy' && (hero.improvisedCooldown ?? 0) <= this.w.scheduler.now) {
      this.addBuff(hit as Mutable<CharState>, 'blindness', 1 + improvised)
      ;(hero as Mutable<HeroState>).improvisedCooldown = this.w.scheduler.now + 50
      this.emit('buff', hero, hit, { action: 'improvised-projectiles', turns: 1 + improvised }, hero.pos, hit.pos)
    }
    const result = throwSeed(this.plantContext(), seed, landing)
    this.emit('item', hero, null, {
      action: 'throw-seed', itemId, typeId, cell: landing,
      planted: result.planted, reason: result.reason,
      plantKind: result.placement?.plant?.kind ?? null,
    }, hero.pos, landing)
    this.spend(hero, 1)
  }

export function ceremonialCandleComponentImpl(this: Engine, item: ItemState): Mutable<ComponentState> | undefined {
    return item.components.find(component => component.typeId === 'content:ceremonial-candle') as Mutable<ComponentState> | undefined
  }

export function setCeremonialCandleAflameImpl(this: Engine, item: ItemState, aflame: boolean): void {
    const component = this.ceremonialCandleComponent(item)
    if (component) component.data.aflame = aflame
  }

/**
   * `CeremonialCandle.checkCandles`: the four cardinal heaps around
   * `CeremonialCandle.ritualPos` must each be a plain HEAP containing a candle.
   * All four are lit (`aflame = true`), their candles are consumed, and a
   * `NewbornFireElemental` is added in state HUNTING at ritualPos or at a free
   * neighbouring cell when a character stands on ritualPos.
   */
export function checkCeremonialCandlesImpl(this: Engine): void {
    const map = this.map()
    const saved = this.readWandmakerQuestState(map)
    if (!saved || saved.type !== 2 || typeof saved.ritualPos !== 'number' || !Number.isSafeInteger(saved.ritualPos)) return
    const questComponent = this.wandmakerQuestComponent(map)
    const roomData = questComponent?.data.room
    const room = roomData !== null && typeof roomData === 'object' && !Array.isArray(roomData)
      ? roomData as unknown as { readonly kind?: unknown }
      : null
    if (!room || room.kind !== 'ritual-site') return
    const ritualPos = saved.ritualPos
    if (!this.validCell(ritualPos)) return

    const width = map.width
    const offsets = [-width, 1, width, -1]
    const heaps = offsets.map(offset => {
      const target = ritualPos + offset
      return this.validCell(target)
        ? map.heaps.find(heap => heap.cell === target) as Mutable<MapState['heaps'][number]> | undefined
        : undefined
    })

    let allCandles = true
    for (const heap of heaps) {
      if (!heap || heap.type !== 'heap') {
        allCandles = false
        continue
      }
      let found = false
      for (const id of heap.itemIds) {
        const item = this.w.items.find(entry => entry.id === id)
        if (item?.typeId !== 'item:ceremonial-candle') continue
        found = true
        this.setCeremonialCandleAflame(item, true)
      }
      if (!found) allCandles = false
    }
    if (!allCandles) return

    for (const heap of heaps) {
      if (!heap) continue
      const removed = heap.itemIds.filter(id => this.w.items.find(entry => entry.id === id)?.typeId === 'item:ceremonial-candle')
      if (removed.length === 0) continue
      heap.itemIds = heap.itemIds.filter(id => !removed.includes(id))
      this.w.items = this.w.items.filter(entry => !removed.includes(entry.id))
      if (heap.itemIds.length === 0) (map as Mutable<MapState>).heaps = map.heaps.filter(entry => entry !== heap)
    }

    let cell = ritualPos
    if (this.occupied().includes(ritualPos)) {
      const candidates: number[] = []
      for (const offset of neighbours8(width)) {
        const candidate = ritualPos + offset
        if (!this.validCell(candidate)) continue
        if (map.passable[candidate] !== true && map.pit[candidate] !== true) continue
        if (this.occupied().includes(candidate)) continue
        candidates.push(candidate)
      }
      if (candidates.length > 0) cell = candidates[this.random.Int(candidates.length)]!
    }

    const definition = this.dep.definitions.get('mob:newborn-fire-elemental')
    requireRule(definition && definition.status !== 'unimplemented', 'unimplemented', 'Newborn Fire Elemental is not registered')
    const elemental = clone(this.dep.createMob('mob:newborn-fire-elemental', this.w.scheduler.nextActorId++, map, cell, this.random)) as Mutable<MobState>
    elemental.ai = 'hunting'
    elemental.target = this.w.hero.pos
    // `GameScene.add(elemental, 1)`: its first action is one tick later.
    elemental.time = this.w.scheduler.now + 1
    this.w.mobs.push(elemental)
    ;(map as Mutable<MapState>).mobIds.push(elemental.id)
    this.w.scheduler.actorOrder.push(elemental.id)
    this.ascensionOnMobAdded(elemental)
    this.emit('buff', elemental, this.w.hero, { action: 'ceremonial-candles-lit', ritualPos, cell }, ritualPos, cell)
    this.refreshVision()
  }

/** `CeremonialCandle.onThrow`: detach one candle, reset `aflame`, drop, check. */
export function throwCeremonialCandleImpl(this: Engine, item: Mutable<ItemState>, cell: Cell): void {
    const hero = this.w.hero
    const map = this.map()
    requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
    requireRule(!!map.heroFov[cell], 'invalid-target', 'Target cell is not visible')
    const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: candidate => this.occupied(hero.id).includes(candidate),
    })
    const landing = map.terrain[cell] === Terrain.WELL ? cell : map.passable[shot.collisionPos] ? shot.collisionPos : hero.pos

    let thrown = item
    if (item.quantity > 1) {
      // `Item.detach(Bag)`: a stack loses exactly one candle.
      thrown = clone(item) as Mutable<ItemState>
      thrown.id = this.nextItemId()
      thrown.quantity = 1
      item.quantity -= 1
      thrown.location = { kind: 'heap', levelId: map.id, cell: landing }
      this.w.items.push(thrown)
    } else {
      this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
      item.location = { kind: 'heap', levelId: map.id, cell: landing }
    }
    this.setCeremonialCandleAflame(thrown, false)
    let heap = map.heaps.find(entry => entry.cell === landing) as Mutable<MapState['heaps'][number]> | undefined
    if (!heap) {
      heap = { cell: landing, type: 'heap', seen: true, itemIds: [], components: [] }
      ;(map.heaps as Mutable<MapState['heaps'][number]>[]).push(heap)
    }
    heap.itemIds.unshift(thrown.id)
    this.emit('item', hero, null, { action: 'throw', itemId: thrown.id, typeId: thrown.typeId, cell: landing }, hero.pos, landing)
    this.checkCeremonialCandles()
    this.spend(hero, 1)
  }

/** `Blandfruit.onThrow` shatter branch; false means the generic throw applies. */
export function throwBlandfruitImpl(this: Engine, item: Mutable<ItemState>, cell: Cell): boolean {
    const potion = this.blandfruitPotionType(item)
    if (potion === null) return false
    const shatterPotions: readonly string[] = [
      ITEM_IDS.potionOfLiquidFlame, ITEM_IDS.potionOfToxicGas, ITEM_IDS.potionOfParalyticGas,
      ITEM_IDS.potionOfFrost, ITEM_IDS.potionOfLevitation, ITEM_IDS.potionOfPurity,
    ]
    if (!shatterPotions.includes(potion)) return false
    const map = this.map()
    if (map.terrain[cell] === Terrain.WELL || map.pit[cell]) return false
    const hero = this.w.hero
    requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
    requireRule(!!map.heroFov[cell], 'invalid-target', 'Target cell is not visible')
    const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: candidate => this.occupied(hero.id).includes(candidate),
    })
    const landing = shot.collisionPos
    this.consume(item, 'throw')
    this.shatterPotion(landing, potion)
    const chunks = this.dep.createItem(ITEM_IDS.blandChunks, this.nextItemId(), { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }, 1) as Mutable<ItemState>
    this.w.items.push(chunks)
    this.placeHeapItem(chunks, landing)
    this.emit('item', hero, null, { action: 'shatter', itemId: item.id, typeId: item.typeId, potion, cell: landing }, hero.pos, landing)
    this.spend(hero, 1)
    return true
  }

export interface SnipersMarkShot {
  readonly targetId: number
  readonly bonus: number
  readonly turns: number
  readonly augment: 'none' | 'speed' | 'damage'
}

/**
 * `Potion.onThrow`/`Brew.onThrow` fallback (`Potion.java:309-313`): when the
 * projectile's collision cell is a well or a pit, `super.onThrow(cell)` drops
 * one unit on the heap. `Item.throwPos` uses the level's AVOID cells for the
 * path (`Level.avoid` includes both wells and pits), so those cells are valid
 * landing cells in the first place.
 */
function throwPotionFallback(this: Engine, item: Mutable<ItemState>, cell: Cell): boolean {
  const hero = this.w.hero
  const map = this.map()
  // Invalid targets fall through to the branch validation, which raises the
  // same rule error it always did.
  if (!this.validCell(cell) || cell === hero.pos || !map.heroFov[cell]) return false
  const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
    width: map.width, height: map.height, passable: map.passable, solid: map.solid,
    avoid: this.levelAvoid(), hasChar: c => this.occupied(hero.id).includes(c),
  })
  const landing = map.terrain[cell] === Terrain.WELL ? cell : shot.collisionPos
  if (map.terrain[landing] !== Terrain.WELL && !map.pit[landing]) return false
  let dropped: Mutable<ItemState>
  if (item.quantity > 1) {
    item.quantity--
    dropped = clone(item) as Mutable<ItemState>
    dropped.id = this.nextItemId()
    dropped.quantity = 1
    dropped.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }
    this.w.items.push(dropped)
  } else {
    dropped = item
    ;(hero as Mutable<HeroState>).inventory = hero.inventory.filter(entry => entry !== item.id)
    dropped.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }
  }
  this.placeHeapItem(dropped, landing)
  this.emit('item', hero, null, { action: 'throw', itemId: dropped.id, typeId: item.typeId, cell: landing }, hero.pos, landing)
  this.spend(hero, 1)
  return true
}

export function throwItemImpl(this: Engine, id: string, cell: Cell, shoot = false, markShot?: SnipersMarkShot): void {
    const hero = this.w.hero
    const item = this.w.items.find(entry => entry.id === id)
    requireRule(!!item && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === hero.id, 'invalid-target', 'Thrown item must be carried')
    // `Item.onThrow` detaches an equipped artifact; TimeFreeze must end with it.
    if (item!.location.kind === 'equipped') this.handleHourglassEquipmentChange(item!)
    const definition = this.dep.definitions.get(item!.typeId) as ItemDefinition | undefined
    // `CorpseDust.actions` drops the base AC_THROW action, so `Hero.throwItem`
    // is unreachable for it upstream.
    requireRule(itemAllowsBaseActions(definition), 'invalid-target', 'This item cannot be thrown')
    // `Blandfruit.onThrow`: a cooked fruit with a shatter potion bursts at the
    // landing cell and leaves Blandfruit.Chunks; everything else (raw fruit,
    // drinkable imbuments, wells and pits) falls through to `Item.onThrow`.
    if (item.typeId === ITEM_IDS.blandfruit && this.throwBlandfruit(item as Mutable<ItemState>, cell)) return
    // `Potion.onThrow` and `Brew.onThrow`: a potion whose projectile lands in a
    // well or a pit falls through to `Item.onThrow` and is dropped there
    // instead of being pressed/shattered.
    if ((definition?.potion || definition?.brew) && throwPotionFallback.call(this, item as Mutable<ItemState>, cell)) return
    if (definition?.brew) {
      this.throwBrew(item as Mutable<ItemState>, cell)
      return
    }
    if (definition?.elixir) {
      this.throwElixir(item as Mutable<ItemState>, cell)
      return
    }
    // `CeremonialCandle.onThrow` resets `aflame`, drops one candle from the
    // stack and runs `checkCandles`.
    if (item.typeId === 'item:ceremonial-candle') {
      this.throwCeremonialCandle(item as Mutable<ItemState>, cell)
      return
    }
    if (item.typeId === 'item:honeypot') {
      throwHoneypotImpl.call(this, item as Mutable<ItemState>, cell)
      return
    }
    if (definition?.bomb) {
      this.throwBomb(item, cell, definition.bomb)
      return
    }
    // `Plant.Seed` is an ordinary throwable whose `onThrow(cell)` plants instead
    // of leaving a heap (blocked cells fall back to `Item.onThrow`).
    const seedKind = PLANT_SEED_BY_TYPE_ID.get(item.typeId)
    if (seedKind !== undefined) {
      this.throwPlantSeed(item as Mutable<ItemState>, cell, seedKind)
      return
    }
    // `Potion.onThrow` presses the landing cell before `shatter`; StormClouds
    // skips the press so a thrown cloud can still disarm a trap (AquaBrew takes
    // the `throwBrew` path, which skips it explicitly).
    if (definition?.potion?.effect === 'paralytic-gas') {
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const unknown = !item.identified
      this.identifyType(item)
      this.consume(item, 'throw')
      this.pressCell(landing, true)
      this.addHazard('paralytic-gas', [landing], 99, [1000])
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: !unknown, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (definition?.potion?.effect === 'purity') {
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const unknown = !item.identified
      this.identifyType(item)
      this.consume(item, 'throw')
      this.pressCell(landing, true)
      this.clearHazardsAround(landing, 3)
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: !unknown, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (definition?.potion?.effect === 'toxic-gas') {
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const unknown = !item.identified
      this.identifyType(item)
      this.consume(item, 'throw')
      // PotionOfToxicGas: Blob.seed(cell, 1000, ToxicGas); volume spreads.
      this.pressCell(landing, true)
      this.addHazard('toxic-gas', [landing], 99, [1000])
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: !unknown, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (definition?.potion?.effect === 'levitation') {
      // PotionOfLevitation.shatter: seed a 1000-volume ConfusionGas blob.
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const unknown = !item.identified
      this.identifyType(item)
      this.consume(item, 'throw')
      this.pressCell(landing, true)
      this.addHazard('confusion-gas', [landing], 99, [1000])
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: !unknown, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (definition?.potion?.effect === 'cleansing') {
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const target = [this.w.hero, ...this.w.mobs].find(actor => actor.active && actor.hp > 0 && actor.levelId === this.w.currentLevelId && actor.pos === landing)
      const unknown = !item.identified
      this.consume(item, 'throw')
      this.pressCell(landing, true)
      this.shatterPotion(landing, item.typeId)
      // `PotionOfCleansing.shatter`: without a character on the landing cell it
      // falls back to the base splash, which never identifies.
      if (target && map.heroFov[landing]) {
        this.identifyType(item)
        if (unknown) this.emit('item', hero, null, { action: 'identify', itemId: id, typeId: item.typeId, identified: true })
      }
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: item.identified, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (definition?.potion?.effect === 'frost') {
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const unknown = !item.identified
      this.identifyType(item)
      this.consume(item, 'throw')
      // PotionOfFrost: Blob.seed(cell+NEIGHBOURS9, 10, Freezing) on non-solid cells.
      this.pressCell(landing, true)
      const freezingCells = [-map.width - 1, -map.width, -map.width + 1, -1, 0, 1, map.width - 1, map.width, map.width + 1]
        .map(offset => landing + offset)
        .filter(candidate => candidate >= 0 && candidate < map.terrain.length && !map.solid[candidate])
      if (freezingCells.length > 0) this.addHazard('freezing', freezingCells, 99, freezingCells.map(() => 10))
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: !unknown, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (definition?.potion?.effect === 'liquid-flame') {
      // Upstream `PotionOfLiquidFlame.shatter`: seed Fire at intensity 2 on every
      // non-solid cell of the collision cell's 9-neighbourhood.
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const unknown = !item.identified
      this.identifyType(item)
      this.consume(item, 'throw')
      this.pressCell(landing, true)
      const offsets = [-map.width - 1, -map.width, -map.width + 1, -1, 0, 1, map.width - 1, map.width, map.width + 1]
      const seeds = offsets
        .map(offset => landing + offset)
        .filter(candidate => candidate >= 0 && candidate < map.terrain.length && !map.solid[candidate])
        .map(candidate => ({ cell: candidate, intensity: 2 }))
      this.igniteFire(seeds)
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: !unknown, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (definition?.potion) {
      // `Potion.onThrow`: potions outside the specific shatter overrides only
      // splash. Corrosive/Shrouding/SnapFreeze/StormClouds identify when the
      // landing cell is in FOV; Shielding/EarthenArmor/MagicalSight/Stamina/
      // Mastery/Divine/Dragon's Breath never identify from a throw.
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      const landing = shot.collisionPos
      const effect = definition.potion.effect
      const identifies = ['corrosive-gas', 'snap-freeze', 'shrouding-fog', 'storm-clouds'].includes(effect)
      const unknown = !item.identified
      this.consume(item, 'throw')
      if (effect !== 'storm-clouds') this.pressCell(landing, true)
      this.shatterPotion(landing, item.typeId)
      if (identifies && map.heroFov[landing]) {
        this.identifyType(item)
        if (unknown) this.emit('item', hero, null, { action: 'identify', itemId: id, typeId: item.typeId, identified: true })
      }
      this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: item.identified, cell: landing }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    if (THROWN_RUNESTONE_TYPE_IDS.has(item.typeId)) {
      // `Runestone.onThrow`: the stone activates at the projectile's collision
      // cell, except when the thrower is MagicImmune or the landing is an empty
      // pit, in which case upstream falls back to a normal item throw.
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      let landing = shot.collisionPos
      if (item.typeId === 'item:stone-of-blink' && this.actorAt(landing) !== null && shot.dist >= 1) {
        // StoneOfBlink.onThrow: step back over the character at the collision.
        landing = shot.path[shot.dist - 1] ?? landing
      }
      const blockedByMagic = hasMagicImmunity(this.w.actors, hero.id)
      const blockedByPit = !!map.pit[landing] && this.actorAt(landing) === null
      if (!blockedByMagic && !blockedByPit) {
        this.consume(item, 'throw')
        this.maybeRefundRunestone(item.typeId)
        const target = this.actorAt(landing)
        let effect = 'runestone'
        if (item.typeId === 'item:stone-of-blink') {
          effect = 'blink'
          // `ScrollOfTeleportation.teleportToLocation`: destination must be
          // reachable through passable/avoid cells and not occupied by another
          // character. A failed teleport still consumes the stone.
          const passable = map.passable.map((value, index) => value || !!map.pit[index])
          const reachable = distanceMap(map.width, map.height, landing, passable)
          const destinationFree = (map.passable[landing] || map.pit[landing]) && !this.occupied(hero.id).includes(landing)
          if (destinationFree && reachable[hero.pos] !== UNREACHABLE) {
            this.move(hero, landing)
            this.emit('move', hero, null, { action: 'blink' }, hero.previousPos, landing)
          } else {
            this.emit('log', hero, null, { action: 'blink-failed', messageKey: 'items.scrolls.scrollofteleportation.cant_reach' }, hero.pos, landing)
          }
        } else if (item.typeId === 'item:stone-of-aggression') {
          effect = 'stone-aggression'
          if (target && target.kind === 'mob') {
            const properties = this.mobProperties(target)
            if (!properties.includes('BOSS') && !properties.includes('MINIBOSS')) this.attachAggression(target)
          }
        } else if (item.typeId === 'item:stone-of-blast') {
          effect = 'stone-blast'
          detonateAt(this.bombContext(), landing, 1)
        } else if (item.typeId === 'item:stone-of-clairvoyance') {
          effect = 'stone-clairvoyance'
          this.stoneOfClairvoyance(landing)
        } else if (item.typeId === 'item:stone-of-deep-sleep') {
          effect = 'stone-deep-sleep'
          if (target && target.kind === 'mob') this.attachMagicalSleep(target as Mutable<MobState>)
        } else if (item.typeId === 'item:stone-of-fear') {
          effect = 'stone-fear'
          if (target && target.kind === 'mob' && target.alignment !== 'ally') this.affectTerror(target as Mutable<MobState>)
        } else if (item.typeId === 'item:stone-of-flock') {
          effect = 'stone-flock'
          this.stoneOfFlock(landing)
        } else if (item.typeId === 'item:stone-of-shock') {
          effect = 'stone-shock'
          this.stoneOfShock(landing)
        }
        this.w.hero.invisible = 0
        this.emit('item', hero, null, { action: effect, itemId: id, typeId: item.typeId, cell: landing }, hero.pos, landing)
        this.spend(hero, 1)
        return
      }
      // MagicImmune/pit fall through to the generic throw drop below.
    }
    // `LiquidMetal.onThrow`: a well or pit falls through to an ordinary drop;
    // every other cell is pressed and consumes one unit with a shatter splash
    // (no heap). This is the material's only throw behavior.
    if (item.typeId === ITEM_IDS.liquidMetal) {
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      // `Item.cast` passes the projectile collision cell straight to onThrow.
      const landing = map.terrain[cell] === Terrain.WELL ? cell : shot.collisionPos
      if (map.terrain[landing] === Terrain.WELL || map.pit[landing]) {
        let dropped: Mutable<ItemState>
        if (item.quantity > 1) {
          item.quantity--
          dropped = clone(item) as Mutable<ItemState>
          dropped.id = this.nextItemId()
          dropped.quantity = 1
          dropped.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }
          this.w.items.push(dropped)
        } else {
          dropped = item as Mutable<ItemState>
          this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== item.id)
          dropped.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }
        }
        this.placeHeapItem(dropped, landing)
        this.emit('item', hero, null, { action: 'throw', itemId: dropped.id, typeId: item.typeId, cell: landing }, hero.pos, landing)
      } else {
        this.pressCell(landing, true)
        const known = item.identified
        this.detachOneCarried(item as Mutable<ItemState>)
        if (map.heroFov[landing]) {
          this.emit('log', hero, null, { action: 'liquid-metal-shatter', messageKey: 'items.potions.shatter', itemId: id }, hero.pos, landing)
        }
        this.emit('item', hero, null, { action: 'shatter', itemId: id, typeId: item.typeId, identified: known, cell: landing }, hero.pos, landing)
      }
      this.spend(hero, 1)
      return
    }
    // Upstream Hero.throwItem permits any carried item. The port previously
    // rejected non-missile/non-potion items; generic throws are needed for wells
    // and ordinary item relocation. They land as a normal heap.
    if (!definition?.weapon) {
      requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
      requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
      const map = this.map()
      const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
        hasChar: c => this.occupied(hero.id).includes(c),
      })
      let landing = map.terrain[cell] === Terrain.WELL ? cell : map.passable[shot.collisionPos] ? shot.collisionPos : hero.pos
      const hit = this.actorAt(shot.collisionPos)
      const improvised = pointsInTalent(hero.talents, 'improvised-projectiles')
      if (improvised > 0 && hit?.kind === 'mob' && hit.alignment === 'enemy' && (hero.improvisedCooldown ?? 0) <= this.w.scheduler.now) {
        this.addBuff(hit as Mutable<CharState>, 'blindness', 1 + improvised)
        ;(hero as Mutable<HeroState>).improvisedCooldown = this.w.scheduler.now + 50
        this.emit('buff', hero, hit, { action: 'improvised-projectiles', turns: 1 + improvised }, hero.pos, hit.pos)
      }
      const well = this.wellAt(landing)
      const moved = item as Mutable<ItemState>
      const equippedSlot = moved.location.kind === 'equipped' ? moved.location.slot : null
      this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== item.id)
      if (equippedSlot) this.w.hero.equipment[equippedSlot] = null
      let consumedByWell = false
      if (well) consumedByWell = this.applyWell(landing, well, moved)
      // WellWater.affect() moves an unaffected item to a neighbouring passable
      // cell instead of leaving it on the non-passable WELL terrain.
      if (well && !consumedByWell) {
        const neighbour = [-1, 1, -map.width, map.width].map(offset => landing + offset).find(candidate => candidate >= 0 && candidate < map.terrain.length && map.passable[candidate])
        if (neighbour !== undefined) landing = neighbour
      }
      moved.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }
      if (!this.w.hero.inventory.includes(item.id) && !consumedByWell) {
        let heap = map.heaps.find(entry => entry.cell === landing)
        if (!heap) { heap = { cell: landing, type: 'heap', seen: true, itemIds: [], components: [] }; (map.heaps as Mutable<MapState['heaps'][number]>[]).push(heap) }
        heap.itemIds.unshift(item.id)
      }
      // `ShatteredPot.onThrow`: the pot follows the throw, its bees with it.
      if (item.typeId === 'item:shattered-pot') dropPotImpl.call(this, moved, hero.id, landing)
      this.emit('item', hero, null, { action: 'throw', itemId: id, typeId: item.typeId, cell: landing, well: consumedByWell }, hero.pos, landing)
      this.spend(hero, 1)
      return
    }
    const weapon = definition?.weapon
    requireRule(weapon?.weaponClass === 'missile', 'invalid-target', 'Only missile weapons can be thrown')
    const isBow = item.typeId === 'item:spirit-bow'
    const dart = isDartType(item.typeId)
    requireRule(isBow === shoot, 'invalid-target', isBow ? 'SpiritBow must be shot' : 'Only SpiritBow can be shot')
    requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
    requireRule(!!this.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
    const map = this.map()
    const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: c => this.occupied(hero.id).includes(c),
    })
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === shot.collisionPos)
    const distance = this.distance(hero.pos, shot.collisionPos)
    const bowCurseInfusion = isBow && this.curseInfusionBonusOf(item)
    const itemLevel = weaponEffectiveLevel(item)
    const progression = Math.trunc(Math.trunc(Math.sqrt(8 * itemLevel + 1) - 1) / 2)
    const requirement = isBow
      ? spiritBowStrengthRequirement(hero.level, bowCurseInfusion)
      : weapon.strength.base + Math.round(weapon.strength.tierFactor) - progression - weapon.strength.missilePenalty
    const effective = effectiveStrength(hero)
    const strengthPenalty = Math.max(0, requirement - effective)
    // `MissileWeapon.accuracyFactor`: `Weapon.accuracyFactor` (ACC divided by
    // `1.5^enc`) times `adjacentAccFactor` (Point Blank when adjacent, else 1.5).
    // Reported as `HIT_WEP`/`MISS_WEP` by the reason unwind.
    const missileAccuracyFactor = weapon.accuracyFactor * (distance <= 1 ? pointBlankFactor(pointsInTalent(hero.talents, 'point-blank')) : 1.5) / Math.pow(1.5, strengthPenalty)
    const accuracy = Math.max(1, Math.round(Math.fround((9 + hero.level) * Math.fround(missileAccuracyFactor))))
    // `Dart.updateCrossbow` + `ChargedShot`: the crossbow must still be equipped
    // and charged at the damage roll. The charge is detached later by
    // `decrementDurability`, after the whole attack resolved.
    const dartContext = dart ? { crossbowLevel: this.dartCrossbowLevel(), charged: false, chargedCell: cell } : null
    if (dartContext) dartContext.charged = dartContext.crossbowLevel !== null && this.w.hero.crossbowCharged === true
    const dartRange = dart && dartContext
      ? dartDamageRange({ typeId: item.typeId, dartLevel: this.dartLevel(item), crossbowLevel: dartContext.crossbowLevel, chargedShot: dartContext.charged })
      : null
    // Dart damage is computed from `Dart.min/max`; the sharpshooting ring already
    // enters it as extra levels, so the generic missile damage multiplier is not
    // applied again. Healing/Adrenaline/Cleansing/Holy darts deal 0 to allies
    // (`damageRoll` returns 0 when attackTarget has the owner's alignment).
    const dartEffect = dart ? tippedDartEffect(item.typeId) : null
    const allyBenefit = !!target && target.alignment === hero.alignment
      && (dartEffect === 'healing' || dartEffect === 'adrenaline' || dartEffect === 'cleanse' || dartEffect === 'holy')
    const missileAugment = weaponAugmentOf(item)
    const augmentDamage = missileDamageFactor(missileAugment)
    // `SpiritBow.min/max` already contain the sharpshooting ring's integer
    // level bonus. Generic missiles do not read that ring at all; only darts
    // add it as levels (`Dart.buffedLvl`).
    const bowRange = isBow
      ? spiritBowDamageRange(hero.level, this.sharpshootingLevelBonus(), bowCurseInfusion)
      : null
    // `SnipersMark.doAction` aims the bow's arrow at the marked enemy; the
    // sniperSpecial multipliers live in `SpiritBow.damageRoll`.
    const sniperMark = isBow && target && markShot && markShot.targetId === target.id ? markShot : null
    const markDamage = sniperMark ? snipersMarkDamageFactor(sniperMark.bonus, sniperMark.augment, distance) : 1
    const attackProfile: CombatProfile = {
      accuracy,
      evasion: 0,
      damageMin: allyBenefit ? 0 : Math.round((dartRange ? Math.max(0, dartRange.min) : bowRange ? bowRange.min : weapon.damage.minBase + itemLevel * weapon.damage.minPerLevel) * augmentDamage * markDamage),
      damageMax: allyBenefit ? 0 : Math.round((dartRange ? Math.max(0, dartRange.max) : bowRange ? bowRange.max : weapon.damage.maxBase + itemLevel * weapon.damage.maxPerLevel) * augmentDamage * markDamage),
      armorRolls: [], heroDamage: true, excessStrength: Math.max(0, effective - requirement),
      // `Hero.canSurpriseAttack`: the weapon being thrown is `attackingWeapon()`, so the
      // missile's own STR requirement gates surprise, not the equipped melee weapon.
      canSurpriseAttack: strengthPenalty === 0,
      cloverLevel: this.trinketLevel(TRINKET_IDS.thirteenLeafClover),
      weaponAccuracyFactor: missileAccuracyFactor,
    }
    // `Dart.accuracyFactor`: infinite while the charged crossbow is equipped.
    if (dartContext?.charged) attackProfile.infiniteAccuracy = true
    // `SpiritBow.SpiritArrow.accuracyFactor`: a DAMAGE-augmented marked shot
    // cannot miss.
    if (sniperMark?.augment === 'damage') attackProfile.infiniteAccuracy = true
    const talentPoints = pointsInTalent(hero.talents, 'projectile-momentum')
    const momentum = momentumStateFromWorld(this.w)
    const momentumAccuracy = !isBow && momentum ? momentumProjectileAccuracyMultiplier(momentum, { projectileMomentum: talentPoints }) : 1
    if (momentumAccuracy !== 1) attackProfile.accuracy = Math.round(attackProfile.accuracy * momentumAccuracy)
    const momentumDamage = !isBow && momentum ? momentumProjectileDamageMultiplier(momentum, { projectileMomentum: talentPoints }) : 1
    let dartHit = false
    if (item.typeId === ITEM_IDS.forceCube) {
      // `ForceCube.onThrow(cell)`: the cube triggers on the collision cell
      // instead of attacking one target. See throwForceCube for the exact
      // press/hit/drop order.
      this.throwForceCube(item as Mutable<ItemState>, shot, { attackProfile, momentumDamage, momentumAccuracy })
      this.spend(hero, 1)
      return
    }
    if (target) {
      dartHit = this.applyThrownMissileHit({
        item: item as Mutable<ItemState>, target, attackProfile, isBow, dart, dartContext, momentumDamage, momentumAccuracy,
        naturesPower: isBow && !sniperMark,
      })
    }
    if (dart && dartContext) {
      this.finishDartThrow(item, target ?? null, shot, dartContext, dartHit)
      this.spend(hero, 1)
      return
    }
    if (isBow) {
      // `SpiritBow.SpiritArrow.cast` (`SpiritBow.java:389-470`): a SPEED-
      // augmented marked shot is a three-arrow volley for one turn's delay.
      // Each arrow re-aims at the same enemy and the volley stops once it dies.
      if (sniperMark?.augment === 'speed' && target) {
        for (let arrow = 1; arrow < 3 && target.hp > 0; arrow++) {
          this.applyThrownMissileHit({
            item: item as Mutable<ItemState>, target, attackProfile, isBow, dart, dartContext, momentumDamage, momentumAccuracy,
            naturesPower: false,
          })
        }
      }
      const landing = map.passable[shot.collisionPos] ? shot.collisionPos : hero.pos
      const seer = pointsInTalent(hero.talents, 'seer-shot')
      if (!target && seer > 0 && (hero.seerShotReadyAt ?? 0) <= this.w.scheduler.now) {
        for (let c = 0; c < map.terrain.length; c++) if (this.distance(c, landing) <= 1) map.visited[c] = true
        ;(this.w.hero as Mutable<HeroState>).seerShotReadyAt = this.w.scheduler.now + 20
        this.emit('terrain', hero, null, { action: 'seer-shot', cell: landing, turns: 5 * seer }, hero.pos, landing)
      }
      this.emit('item', hero, null, { action: 'shoot', itemId: id, typeId: item.typeId, cell: landing }, hero.pos, landing)
      // `SpiritBow.baseDelay`: a marked shot costs 0/1/2 turns by augment.
      this.spend(hero, sniperMark ? sniperMark.turns : 1)
      return
    }
    let landing = shot.collisionPos
    if (!map.passable[landing]) {
      for (let i = shot.path.length - 1; i >= 0; i--) if (map.passable[shot.path[i]!]) { landing = shot.path[i]!; break }
    }
    const missile = item.components.find(component => component.typeId === 'content:missile')
    if (pointsInTalent(hero.talents, 'shared-upgrades') > 0) {
      const bow = this.w.items.find(entry => entry.typeId === 'item:spirit-bow' && entry.location.kind === 'equipped' && entry.location.ownerId === hero.id)
      if (bow) item.level = sharedUpgradeLevel(item.level, bow.level, pointsInTalent(hero.talents, 'shared-upgrades'))
    }
    const durableBase = durableProjectileUses((weapon.baseUses ?? 1) * Math.pow(1.5, item.level), pointsInTalent(hero.talents, 'durable-projectiles'))
      * missileDurabilityMultiplier(weaponAugmentOf(item))
    const uses = durableTipsUses(durableBase, pointsInTalent(hero.talents, 'durable-tips'))
    const durability = Math.max(0, Number(missile?.data.durability ?? weapon.durability ?? 100) - 100 / uses)
    if (missile) missile.data.durability = durability
    let thrown: Mutable<ItemState> | null = null
    if (item.quantity > 1) {
      item.quantity--
      if (durability > 0) {
        thrown = clone(item) as Mutable<ItemState>
        thrown.id = `item:${this.saveData.payload.nextItemSequence++}`
        thrown.quantity = 1
        thrown.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }
        this.w.items.push(thrown)
      }
    } else if (durability > 0) {
      thrown = item as Mutable<ItemState>
      const equippedSlot = thrown.location.kind === 'equipped' ? thrown.location.slot : null
      thrown.quantity = 1
      thrown.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: landing }
      this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== item.id)
      if (equippedSlot) this.w.hero.equipment[equippedSlot] = null
    } else {
      const equippedSlot = item.location.kind === 'equipped' ? item.location.slot : null
      this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== item.id)
      if (equippedSlot) this.w.hero.equipment[equippedSlot] = null
      this.w.items = this.w.items.filter(entry => entry.id !== item.id)
    }
    if (item.typeId === 'item:heavy-boomerang' && durability > 0) {
      ;(hero as Mutable<HeroState>).boomerangReturn = {
        itemId: item.id, returnPos: hero.pos, returnAt: this.w.scheduler.now + 5, levelId: this.w.currentLevelId,
      }
    }
    this.emit('item', hero, null, { action: 'throw', itemId: id, typeId: item.typeId, cell: landing, durability }, hero.pos, landing)
    this.spend(hero, 1)
  }

/**
   * One `Hero.shoot(target, missile)` resolution for the generic missile path
   * and for ForceCube's per-target loop. Returns whether the attack hit.
   *
   * `ForceCube.onThrow` calls `curUser.shoot(target, this)` once per character
   * in the impact area; reusing this helper keeps the same accuracy/damage,
   * shared-enchantment and combo semantics as a single thrown missile.
   */
export function applyThrownMissileHitImpl(this: Engine, args: {
    readonly item: Mutable<ItemState>
    readonly target: Mutable<CharState>
    readonly attackProfile: CombatProfile
    readonly isBow: boolean
    readonly dart: boolean
    readonly dartContext: { readonly crossbowLevel: number | null; readonly charged: boolean; readonly chargedCell?: number } | null
    readonly momentumDamage: number
    /** `HIT_MOMEN` factor already applied to `attackProfile.accuracy`; 1 = none. */
    readonly momentumAccuracy: number
    /** `SpiritBow.proc`: skipped for a marked shot (`sniperSpecial`). */
    readonly naturesPower?: boolean
  }): boolean {
    const { item, target, attackProfile, isBow, dart, dartContext, momentumDamage, momentumAccuracy } = args
    const hero = this.w.hero
    const map = this.map()
    const targetAlignment = target.alignment
    const targetIsMimic = this.isMimicTarget(target)
    const defense = this.dep.combatProfile(target, this.w)
    const canSurpriseAttack = attackProfile.canSurpriseAttack ?? true
    const attacker = { isHero: true, pos: hero.pos, invisible: hero.invisible, canSurpriseAttack }
    // `Mob.surprisedBy` for the hero's current target; a recovering crystal
    // guardian is never surprised, exactly like the melee path.
    const surprised = target.kind === 'mob'
      && !(target.typeId === 'mob:crystal-guardian' && (target as unknown as MobState).crystalGuardianRecovering)
      && mobSurprisedBy({ ...(target as unknown as MobState), levelLength: map.terrain.length }, attacker)
    // `Mob.defenseSkill`: every missile attack, not just darts, lands on evasion
    // 0 against a surprised or paralysed mob (`Char.attack` calls the hook for
    // all weapon types).
    if (target.kind === 'mob') {
      defense.evasion = mobDefenseSkill(
        defense.evasion, { ...(target as unknown as MobState), levelLength: map.terrain.length }, attacker)
    }
    // `Char.hit`: an invisible attacker with `canSurpriseAttack` has infinite accuracy.
    if (invisibleSurpriseAccuracy(attacker)) attackProfile.infiniteAccuracy = true
    // `Kunai`/`ThrowingKnife.damageRoll`: a surprise attack rolls from a higher
    // floor (`min + round(diff*0.6f)` / `0.75f`) instead of min..max.
    const surpriseFloor = (this.dep.definitions.get(item.typeId) as ItemDefinition | undefined)?.weapon?.surpriseFloor
    if (surprised && surpriseFloor !== undefined) {
      attackProfile.damageMin += Math.round((attackProfile.damageMax - attackProfile.damageMin) * surpriseFloor)
    }
    const result = rollMelee(this.random, attackProfile, defense)
    // `FloatingText.getHitReasonIcon`: a missile reports the weapon factor and,
    // while freerunning with `PROJECTILE_MOMENTUM`, `HIT_MOMEN`; the melee-only
    // trackers and stances never apply to a thrown or shot weapon. Bless, hex,
    // daze and ring modifiers are not listed because this path does not fold
    // them into the missile accuracy/evasion stats.
    const reasonSources = reasonSourceCandidates({
      accuracyRingBonus: 0, evasionRingBonus: 0, swordDance: false, preciseAssaultUses: 0,
      liquidAgilityAccuracy: 0, defensiveStance: false, liquidAgilityEvasion: 0, paralysedHero: false,
      weaponAccuracyFactor: attackProfile.weaponAccuracyFactor, momentumAccuracy,
    })
    const rollFacts = { accuracyRoll: result.accuracyRoll, evasionRoll: result.evasionRoll }
    const hitReason = !result.hit ? undefined : hitReasonFor({
      ...rollFacts, illuminated: false, attackerInvisible: hero.invisible > 0,
      surprised, defenderParalysed: target.kind === 'mob' && target.paralysed > 0, stoneGlyphArmor: false,
    }, reasonSources.hit)
    const missReason = result.hit ? undefined : missReasonFor(rollFacts, reasonSources.miss)
    this.emit('attack', hero, target, { hit: result.hit, damage: result.damage, thrown: !isBow, shot: isBow, typeId: item.typeId, ...(missReason ? { missReason } : {}) }, hero.pos, target.pos)
    if (result.hit && pointsInTalent(hero.talents, 'deadly-followup') > 0) (hero as Mutable<HeroState>).deadlyFollowupTargetId = target.id
    if (result.hit && pointsInTalent(hero.talents, 'followup-strike') > 0) (hero as Mutable<HeroState>).followupStrikeTargetId = target.id
    if (result.hit) {
      if (item.components.some(component => component.typeId === 'content:missile')) {
        progressItemIdentification(this, item as Mutable<ItemState>, 'missile', hero.talents)
      }
      if (target.kind === 'mob') this.stats().thrownAttacks = (this.stats().thrownAttacks ?? 0) + 1
      if (!item.identified && pointsInTalent(hero.talents, 'survivalists-intuition') >= 2) { item.identified = true; this.emit('item', hero, null, { action: 'survivalists-intuition', itemId: item.id, typeId: item.typeId }) }
      let thrownDamage = sniperRangedDamage(hero, target.typeId === 'mob:piranha' ? Math.max(result.damage, Math.floor(target.hp / 2)) : result.damage, isBow)
      if (momentumDamage !== 1) thrownDamage = Math.round(thrownDamage * momentumDamage)
      // `Char.attack`: attackProc (the tip proc, the bow enchantment and the
      // charged-shot area) runs before `enemy.damage`. `Dart.proc` returns the
      // crossbow proc's damage, so carry it into the charged-shot area and the
      // main damage event instead of discarding it.
      const dartTrackers: WeaponDamageTrackers = {}
      let dartKinetic = false
      if (dart) {
        const procResult: DartProcResult = {}
        const ran = this.dartProc(item, target, thrownDamage, false, procResult)
        if (procResult.outcome) {
          thrownDamage += procResult.outcome.damageBonus
          dartKinetic = procResult.outcome.kineticSelected
          Object.assign(dartTrackers, procResult.outcome.trackers)
        }
        if (ran && dartContext?.charged) this.processChargedShot(item, target, thrownDamage, dartContext.chargedCell ?? target.pos)
      }
      // `SpiritArrow.proc` delegates to `SpiritBow.proc` -> `Weapon.proc`, so the
      // equipped bow's enchantment fires on every arrow hit. BodyForm's trinity
      // enchant only applies to a MeleeWeapon, which the bow is not.
      const bowTrackers: WeaponDamageTrackers = {}
      let bowDamage = thrownDamage
      let bowKinetic = false
      if (isBow && !hasMagicImmunity(this.w.actors, hero.id)) {
        const enchantment = item.components.find(component => component.typeId === 'content:weapon')?.data.enchantment
        if (typeof enchantment === 'string' && enchantment.length > 0) {
          const catalystPoints = pointsInTalent(hero.talents, 'enraged-catalyst')
          const catalyst = catalystPoints > 0 ? enragedCatalystMultiplier(catalystPoints, hero.rage ?? 0) : 1
          const enchantChance = this.enchantPowerMultiplier()
          const outcome = runWeaponEnchantProc(this, {
            enchantment, attacker: hero, defender: target, weapon: item, damage: thrownDamage,
            enchantMultiplier: enchantChance * catalyst, enchantChance, catalyst, kineticStrike: thrownDamage,
          })
          bowDamage += outcome.damageBonus
          bowKinetic = outcome.kineticSelected
          Object.assign(bowTrackers, outcome.trackers)
        }
      }
      // `Char.java:1031-1037`: a sniper's missile hit on a non-adjacent target
      // bypasses armor for the damage icon, so the number carries `noBlock`.
      const sniperNoBlock = sniperNoBlockDamage(hero, isAdjacent(map.width, hero.pos, target.pos))
      const bowHpBefore = target.hp
      this.damage(target, bowDamage, hero, false, {
        trackers: { ...dartTrackers, ...bowTrackers },
        ...(sniperNoBlock ? { noBlock: true } : {}),
        ...(hitReason ? { hitReason } : {}),
      })
      if (bowKinetic || dartKinetic) this.applyKineticAfterDamage(hero, target, 0, bowHpBefore, bowDamage)
      // `SpiritBow.proc` schedules a VFX-priority actor: while Nature's Power
      // is active an `Int(12)` roll may activate one of the five harmful plants
      // on the defender's cell, and a kill extends the tracker by Wild
      // Momentum. The bow's own proc runs before the Sniper subclass block.
      if (args.naturesPower && (hero.naturesPowerUntil ?? 0) > this.w.scheduler.now) {
        const wrath = pointsInTalent(hero.talents, 'natures-wrath')
        if (this.random.Int(12) < wrath) {
          const kind = HARMFUL_PLANTS[this.random.Int(HARMFUL_PLANTS.length)]!
          activatePlant(this.plantContext(), { kind, pos: target.pos }, target.hp > 0 ? this.plantChar(target) : null)
          this.emit('buff', hero, target, { action: 'natures-wrath', plant: kind }, hero.pos, target.pos)
        }
        if (target.hp <= 0) {
          const momentum = pointsInTalent(hero.talents, 'wild-momentum')
          if (momentum > 0 && (hero.naturesPowerExtensions ?? 0) > 0) {
            ;(hero as Mutable<HeroState>).naturesPowerUntil = (hero.naturesPowerUntil ?? 0) + momentum
            ;(hero as Mutable<HeroState>).naturesPowerExtensions = Math.max(0, (hero.naturesPowerExtensions ?? 0) - 1)
            this.emit('buff', hero, target, { action: 'wild-momentum', turns: momentum }, hero.pos, target.pos)
          }
        }
      }
      // `Hero.java:1554-1573`: a Sniper marks the target of every non-bow
      // missile hit that is still alive when the VFX-priority actor runs.
      if (!isBow && hero.subclass === 'sniper' && target.kind === 'mob' && target.hp > 0) {
        const points = pointsInTalent(hero.talents, 'shared-upgrades')
        // `SnipersMark.set`: `belongings.getItem(SpiritBow.class)` is the
        // equipped bow; absent means `bow.buffedLvl()` contributes nothing.
        const bow = hero.equipment.weapon ? this.w.items.find(entry => entry.id === hero.equipment.weapon) : undefined
        const bowLevel = bow?.typeId === 'item:spirit-bow' ? bow.level : 0
        const bonus = snipersMarkBonus(points, bowLevel)
        const turns = snipersMarkTurns(points, bowLevel)
        ;(hero as Mutable<HeroState>).snipersMarkTargetId = target.id
        ;(hero as Mutable<HeroState>).snipersMarkBonus = bonus
        ;(hero as Mutable<HeroState>).snipersMarkUntil = this.w.scheduler.now + turns
        this.emit('buff', hero, target, { action: 'snipers-mark', bonus, turns }, hero.pos, target.pos)
      }
      if (item.typeId === 'item:tomahawk') this.addBuff(target, 'bleeding', this.random.NormalFloat(3 + item.level / 2, 6 + item.level))
      if (item.typeId === 'item:bolas') this.addBuff(target, 'cripple', 10)
      const shared = pointsInTalent(hero.talents, 'shared-enchantment')
      const bow = hero.equipment.weapon ? this.w.items.find(entry => entry.id === hero.equipment.weapon) : undefined
      const enchantment = bow?.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment
      if (!dart && shared > 0 && enchantment && this.random.Int(3) < shared) {
        if (enchantment === 'chilling') this.addBuff(target, 'chill', 5)
        else if (enchantment === 'venomous') this.addBuff(target, 'poison', 5)
        else if (enchantment === 'burning') this.addBuff(target, 'burning', 4)
        else if (enchantment === 'vampiric') { const heal = Math.max(1, Math.round(thrownDamage * 0.2)); hero.hp = Math.min(hero.ht, hero.hp + heal); this.emit('heal', hero, hero, { amount: heal, action: 'shared-enchantment' }) }
        else if (enchantment === 'lucky') this.applyLuckProc(target, Math.max(0, bow.level), 1)
        else if (enchantment === 'unstable') this.addBuff(target, this.random.Int(2) === 0 ? 'chill' : 'poison', 4)
        this.emit('buff', hero, target, { action: 'shared-enchantment', enchantment }, hero.pos, target.pos)
      }
    }
    if (result.hit) this.recordComboHit(target, 'thrown', targetAlignment, targetIsMimic)
    return result.hit
  }

/**
   * `ForceCube.onThrow(cell)`:
   *   1. a pit with no character falls through to `MissileWeapon.onThrow`, i.e.
   *      an ordinary drop with no durability loss and no blast;
   *   2. otherwise `rangedHit(null, cell)` spends one use and drops the cube at
   *      the impact cell (`sticky = false`, so it never sticks to a target);
   *   3. `Dungeon.level.pressCell(cell)` plus the NEIGHBOURS8 ring, except
   *      TenguDartTrap cells;
   *   4. `curUser.shoot()` resolves for the centre character and every
   *      neighbour, sorted furthest-to-closest by true distance (elastic order);
   *   5. `WandOfBlastWave.BlastWave.blast(cell)` is visual-only, so the port
   *      emits the blast event without any knockback.
   *
   * Hero self-damage is real: dying to the cube logs `ondeath` and fails the run.
   */
export function throwForceCubeImpl(this: Engine, item: Mutable<ItemState>, shot: BallisticaResult, attack: { readonly attackProfile: CombatProfile; readonly momentumDamage: number; readonly momentumAccuracy: number }): void {
    const hero = this.w.hero
    const map = this.map()
    const cell = shot.collisionPos
    const centerChar = this.charAtCell(cell)
    const pitFallback = !!map.pit[cell] && centerChar === null
    const weapon = (this.dep.definitions.get(item.typeId) as ItemDefinition | undefined)?.weapon
    const missile = item.components.find(component => component.typeId === 'content:missile') as Mutable<ComponentState> | undefined
    let durability = Math.max(0, Number(missile?.data.durability ?? weapon?.durability ?? DART_MAX_DURABILITY))
    if (!pitFallback) {
      // `MissileWeapon.rangedHit(null, cell)` -> `decrementDurability()`.
      // `MissileWeapon.durabilityPerUse`: Durable Projectiles only. Durable Tips
      // is a TippedDart override and does not apply to ForceCube.
      const uses = durableProjectileUses((weapon?.baseUses ?? 1) * Math.pow(1.5, item.level), pointsInTalent(hero.talents, 'durable-projectiles'))
      durability = Math.max(0, durability - 100 / uses)
      if (missile) missile.data.durability = durability
    }
    // Drop the thrown cube before the area resolves, matching `rangedHit`'s
    // `Dungeon.level.drop(this, cell)` order. A cube that broke is not dropped.
    let thrown: Mutable<ItemState> | null = null
    if (item.quantity > 1) {
      // `MissileWeapon.split`: the detached projectile starts at full
      // durability while the carried parent stack loses the use. When the
      // parent was about to break, the thrown cube breaks instead and the
      // stack resets to full durability.
      item.quantity--
      if (durability <= 0) {
        if (missile) missile.data.durability = DART_MAX_DURABILITY
      } else {
        thrown = clone(item) as Mutable<ItemState>
        thrown.id = this.nextItemId()
        thrown.quantity = 1
        const thrownMissile = thrown.components.find(entry => entry.typeId === 'content:missile') as Mutable<ComponentState> | undefined
        if (thrownMissile) thrownMissile.data.durability = DART_MAX_DURABILITY
        thrown.location = { kind: 'heap', levelId: this.w.currentLevelId, cell }
        this.w.items.push(thrown)
      }
    } else if (pitFallback || durability > 0) {
      const equippedSlot = item.location.kind === 'equipped' ? item.location.slot : null
      item.quantity = 1
      item.location = { kind: 'heap', levelId: this.w.currentLevelId, cell }
      this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== item.id)
      if (equippedSlot) this.w.hero.equipment[equippedSlot] = null
      thrown = item
    } else {
      const equippedSlot = item.location.kind === 'equipped' ? item.location.slot : null
      this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== item.id)
      if (equippedSlot) this.w.hero.equipment[equippedSlot] = null
      this.w.items = this.w.items.filter(entry => entry.id !== item.id)
    }
    if (thrown) this.placeHeapItem(thrown, cell)
    if (pitFallback) {
      this.emit('item', hero, null, { action: 'throw', itemId: item.id, typeId: item.typeId, cell, durability }, hero.pos, cell)
      return
    }

    // `pressCell` is a hard press; upstream checks `traps.get(cell+i)`
    // instanceof TenguDartTrap for every NEIGHBOURS9 cell (centre included).
    for (const offset of neighbours9(map.width)) {
      const target = cell + offset
      if (!this.validCell(target)) continue
      if (this.trapTypeAt(target) === 'trap:tengu-dart') continue
      this.pressCell(target, true)
    }

    const targets: Mutable<CharState>[] = []
    if (centerChar) targets.push(centerChar)
    for (const offset of neighbours8(map.width)) {
      const target = cell + offset
      if (!this.validCell(target)) continue
      const character = this.charAtCell(target)
      if (character && !targets.some(entry => entry.id === character.id)) targets.push(character)
    }
    // `Collections.sort`: furthest from the hero first, for elastic knockback.
    targets.sort((a, b) => trueDistance(map.width, b.pos, hero.pos) - trueDistance(map.width, a.pos, hero.pos))
    for (const target of targets) {
      this.applyThrownMissileHit({
        item, target, attackProfile: attack.attackProfile, isBow: false, dart: false, dartContext: null,
        momentumDamage: attack.momentumDamage, momentumAccuracy: attack.momentumAccuracy,
      })
      // An unblessed ankh leaves an `awaiting-selection` WndResurrect instead.
      if (target.id === hero.id && !this.charAlive(target) && this.w.phase.kind !== 'awaiting-selection') {
        this.emit('log', hero, null, { action: 'force-cube-self-kill', messageKey: 'items.weapon.missiles.forcecube.ondeath' }, hero.pos, hero.pos)
        this.recordHeroDeathCause()
        this.recordBonesLeave()
        this.w.phase = { kind: 'ended', reason: 'hero-dead' }
        break
      }
    }
    // `WandOfBlastWave.BlastWave.blast(cell)` is a visual effect only.
    this.emit('terrain', hero, null, { action: 'force-cube-blast', cell, targets: targets.map(target => target.id) }, hero.pos, cell)
    this.emit('item', hero, null, { action: 'throw', itemId: item.id, typeId: item.typeId, cell, durability, blast: true }, hero.pos, cell)
  }

/**
   * `Dart.updateCrossbow()`: the hero's equipped Crossbow, preferring the main
   * weapon slot and falling back to the Champion second slot.
   */
export function crossbowForDartsImpl(this: Engine): Mutable<ItemState> | null {
    const hero = this.w.hero
    for (const slot of ['weapon', 'second-weapon'] as const) {
      const id = hero.equipment[slot]
      const item = id ? this.w.items.find(entry => entry.id === id) : undefined
      if (item?.typeId === CROSSBOW_ID) return item as Mutable<ItemState>
    }
    return null
  }

/** `bow.buffedLvl()` for dart math; null when no crossbow is equipped. */
export function dartCrossbowLevelImpl(this: Engine): number | null {
    const bow = this.crossbowForDarts()
    return bow ? Math.max(0, weaponEffectiveLevel(bow)) : null
  }

/** `RingOfSharpshooting.levelDamageBonus(hero)`. */
export function sharpshootingLevelBonusImpl(this: Engine): number {
    const ringId = this.w.hero.equipment.ring
    const ring = ringId ? this.w.items.find(entry => entry.id === ringId) : undefined
    const definition = ring ? this.dep.definitions.get(ring.typeId) as ItemDefinition | undefined : undefined
    if (!ring || definition?.ring?.effect !== 'sharpshooting') return 0
    if (this.hasBuff(this.w.hero, 'buff:magic-immune')) return 0
    // `Ring.getBuffedBonus` includes the ring buff's base level.
    return 1 + Math.max(0, ring.level) + this.spiritRingLevel('sharpshooting')
  }

/** `Dart.buffedLvl()`: the dart's curse-adjusted level plus the aim bonus. */
export function dartLevelImpl(this: Engine, item: ItemState): number {
    return weaponEffectiveLevel(item) + this.sharpshootingLevelBonus()
  }

export function clearCrossbowChargeImpl(this: Engine, action: 'spent' | 'expired' | 'melee', target: Mutable<CharState> | null = null): void {
    const hero = this.w.hero
    if (hero.crossbowCharged !== true) return
    ;(hero as Mutable<HeroState>).crossbowCharged = undefined
    this.emit('buff', hero, target, { action: `charged-shot-${action}` }, hero.pos, target ? target.pos : hero.pos)
  }

/** `Crossbow.doUnequip`: clear ChargedShot when no crossbow remains equipped. */
export function syncCrossbowChargeImpl(this: Engine): void {
    if (this.w.hero.crossbowCharged !== true) return
    if (this.crossbowForDarts() !== null) return
    this.clearCrossbowCharge('expired')
  }

/**
   * `Dart.crossbowHasEnchant` + `Dart.proc` -> `bow.proc(attacker, defender,
   * damage)`: the dart hit runs the crossbow's whole `Weapon.proc` chain, so
   * every enchantment the melee path supports works through a crossbow. The
   * BodyForm trinity enchantment comes along because `Crossbow` extends
   * `MeleeWeapon`. `HolyWeapon`'s branch cannot trigger here: only the Cleric
   * gains that buff and cannot equip a crossbow.
   */
export function applyCrossbowEnchantProcImpl(this: Engine, target: Mutable<CharState>, damage: number): WeaponEnchantProcOutcome {
    const outcome: { damageBonus: number; kineticSelected: boolean; trackers: WeaponDamageTrackers } = { damageBonus: 0, kineticSelected: false, trackers: {} }
    const bow = this.crossbowForDarts()
    if (!bow) return outcome
    if (hasMagicImmunity(this.w.actors, this.w.hero.id)) return outcome
    const enchantment = bow.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment
    if (typeof enchantment !== 'string' || enchantment.length === 0) return outcome
    const hero = this.w.hero
    // `Enchantment.genericProcChanceMultiplier` and `RingOfArcana` read the
    // crossbow itself, exactly as they would for a melee swing with it.
    const catalystPoints = pointsInTalent(hero.talents, 'enraged-catalyst')
    const catalyst = catalystPoints > 0 ? enragedCatalystMultiplier(catalystPoints, hero.rage ?? 0) : 1
    const enchantChance = this.enchantPowerMultiplier()
    const body = (hero.bodyFormUntil ?? 0) > this.w.scheduler.now ? hero.bodyFormEnchant : undefined
    const trinity = trinityEnchantment(enchantment, body)
    for (const procEnchant of [enchantment, trinity]) {
      if (procEnchant === undefined) continue
      const proc = runWeaponEnchantProc(this, {
        enchantment: procEnchant, attacker: hero, defender: target, weapon: bow as ItemState, damage,
        enchantMultiplier: enchantChance * catalyst, enchantChance, catalyst, kineticStrike: damage,
        // `Grim.proc` badges only when `weapon.hasEnchant(Grim)` is true.
        badgeEligible: procEnchant === 'grim' && (enchantment === 'grim' || trinity === 'grim'),
      })
      outcome.damageBonus += proc.damageBonus
      outcome.kineticSelected = outcome.kineticSelected || proc.kineticSelected
      Object.assign(outcome.trackers, proc.trackers)
    }
    return outcome
  }

/**
   * `Dart.proc` / the twelve `TippedDart` `proc` overrides for one target.
   *
   * `processingChargedShot` is upstream's guard while the charged-shot area is
   * being applied: harmful tips then only affect enemies and beneficial tips
   * only affect allies (the hero is excluded by the same `defender == attacker`
   * checks). Returns false exactly when the tip short-circuits with `return 0`
   * (ally Healing/Adrenaline/Cleansing/Holy), which also skips the area proc.
   */
export function dartProcImpl(this: Engine, item: Mutable<ItemState>, defender: Mutable<CharState>, damage: number, processingChargedShot: boolean, result?: DartProcResult): boolean {
    const attacker = this.w.hero
    // `Dart.proc`: crossbow.proc runs only for the primary target; the area
    // pass has processingChargedShot = true and therefore skips it.
    if (!processingChargedShot) {
      const outcome = this.applyCrossbowEnchantProc(defender, damage)
      if (result) result.outcome = outcome
    }
    const ally = defender.alignment === attacker.alignment
    const depth = this.artifactScalingDepth()
    const effect = tippedDartEffect(item.typeId)
    switch (effect) {
      case null:
        return true
      case 'adrenaline':
        // AdrenalineDart: hero is skipped during the charged-shot pass.
        if (processingChargedShot && defender.id === attacker.id) return true
        if (ally) { this.attachTimedBuff(defender, 'buff:adrenaline', 'engine:adrenaline', 10); return false }
        this.prolongNamedBuff(defender, 'cripple', 5)
        return true
      case 'blind':
        if (!processingChargedShot || !ally) this.prolongNamedBuff(defender, 'blindness', 10)
        return true
      case 'chill':
        if (!processingChargedShot || !ally) {
          this.prolongNamedBuff(defender, 'chill', this.map().water[defender.pos] ? 10 : 6)
        }
        return true
      case 'cleanse':
        if (processingChargedShot && defender.id === attacker.id) return true
        if (ally) { this.cleanseActor(defender, 10); return false }
        this.cleanseDartPositiveBuffs(defender)
        // Cleansing can remove the buffs keeping a mob alive (upstream checks
        // `!defender.isAlive()` right after the detach loop).
        if (defender.hp <= 0 || !defender.active) { this.die(defender); return true }
        if (defender.kind === 'mob') {
          const mob = defender as Mutable<MobState>
          if (mob.ai === 'hunting' || mob.ai === 'fleeing') mob.ai = 'wandering'
          mob.alerted = true
          mob.enemySeen = true
          mob.target = this.plantRandomDestination(mob)
          this.emit('buff', attacker, mob, { action: 'cleansing-dart-wander', cell: mob.target }, attacker.pos, mob.pos)
        }
        return true
      case 'displace':
        if (!(processingChargedShot && ally)) this.displacingDartTeleport(defender)
        return true
      case 'healing':
        if (processingChargedShot && (defender.id === attacker.id || !ally)) return true
        this.cureActor(defender)
        this.setHealing(defender.id, Math.trunc(0.5 * defender.ht + 30), 0.25, 0)
        if (ally) return false
        return true
      case 'holy':
        if (processingChargedShot && defender.id === attacker.id) return true
        if (ally) { this.dartBlessTarget(defender); return false }
        if (this.charProperties(defender).some(property => property === 'UNDEAD' || property === 'DEMONIC')) {
          const amount = this.random.NormalIntRange(10 + Math.trunc(depth / 3), 20 + Math.trunc(depth / 3))
          this.emit('buff', attacker, defender, { action: 'holy-dart', damage: amount }, attacker.pos, defender.pos)
          this.damage(defender, amount, attacker)
        } else if (!processingChargedShot) {
          this.dartBlessTarget(defender)
        }
        return true
      case 'incendiary':
        if (!processingChargedShot || !ally) this.addBuff(defender, 'burning', 8)
        return true
      case 'paralyse':
        if (!processingChargedShot || !ally) {
          defender.paralysed += 5
          this.emit('buff', attacker, defender, { action: 'paralysis', turns: defender.paralysed }, attacker.pos, defender.pos)
        }
        return true
      case 'poison':
        if (!processingChargedShot || !ally) this.addBuff(defender, 'poison', 3 + Math.trunc(depth / 2))
        return true
      case 'rot':
        if (!(processingChargedShot && ally)) {
          const properties = this.charProperties(defender)
          if (properties.includes('BOSS') || properties.includes('MINIBOSS')) this.applyCorrosion(defender, 5, Math.trunc(depth / 3))
          else this.applyCorrosion(defender, 10, depth)
        }
        return true
      case 'shock':
        if (!processingChargedShot || !ally) {
          const amount = this.random.NormalIntRange(5 + Math.trunc(depth / 4), 10 + Math.trunc(depth / 4))
          this.emit('buff', attacker, defender, { action: 'shocking-dart', damage: amount }, attacker.pos, defender.pos)
          this.damage(defender, amount, attacker)
        }
        return true
    }
  }

/**
   * `Dart.processChargedShot`: apply the tip to every other character within
   * `PathFinder` distance 3 of the charged shot's target cell. Only the tip
   * effect is applied; no damage is dealt by the area pass.
   */
export function processChargedShotImpl(this: Engine, item: Mutable<ItemState>, primary: Mutable<CharState>, damage: number, center: number): void {
    const map = this.map()
    // `Dart.onThrow` stores the aimed cell before on-hit effects can move the
    // primary target; `processChargedShot` measures from that cell, not from
    // `primary.pos` after a DisplacingDart teleport or a knockback.
    const distances = distanceMap(map.width, map.height, center, map.passable, CHARGED_SHOT_AREA_RADIUS)
    const victims = [this.w.hero, ...this.w.mobs]
    let applied = 0
    for (const victim of victims) {
      if (!victim.active || victim.hp <= 0 || victim.levelId !== this.w.currentLevelId || victim.id === primary.id) continue
      const distance = distances[victim.pos] ?? UNREACHABLE
      if (distance === UNREACHABLE) continue
      this.dartProc(item, victim as Mutable<CharState>, damage, true)
      applied++
    }
    this.emit('buff', this.w.hero, primary, { action: 'charged-shot-area', cell: center, victims: applied }, this.w.hero.pos, primary.pos)
  }

/** `DisplacingDart.proc`: teleport to a passable cell 8-10 tiles away. */
export function displacingDartTeleportImpl(this: Engine, defender: Mutable<CharState>): void {
    if (this.charProperties(defender).includes('IMMOVABLE')) return
    const attacker = this.w.hero
    const map = this.map()
    const avoid = this.levelAvoid()
    const walkable = map.passable.map((passable, index) => passable || avoid[index] === true)
    const distances = distanceMap(map.width, map.height, attacker.pos, walkable)
    const large = this.charProperties(defender).includes('LARGE')
    const openSpace = large ? blastWaveOpenSpace(map.width, map.height, map.solid) : null
    const visible: number[] = []
    const hidden: number[] = []
    for (let pos = 0; pos < map.terrain.length; pos++) {
      const distance = distances[pos] ?? UNREACHABLE
      if (!map.passable[pos] || distance < 8 || distance > 10) continue
      if (openSpace && !openSpace[pos]) continue
      if (this.charAtCell(pos) !== null) continue
      if (map.heroFov[pos]) visible.push(pos)
      else hidden.push(pos)
    }
    const pool = visible.length > 0 ? visible : hidden
    let chosen = -1
    for (const pos of pool) {
      if (chosen === -1 || trueDistance(map.width, defender.pos, chosen) > trueDistance(map.width, defender.pos, pos)) chosen = pos
    }
    if (chosen === -1) return
    const from = defender.pos
    this.move(defender, chosen)
    this.emit('buff', attacker, defender, { action: 'displacing-dart', cell: chosen, visible: map.heroFov[chosen] === true }, from, chosen)
    if (defender.id !== attacker.id && !map.heroFov[chosen]) {
      const hero = attacker as Mutable<HeroState>
      hero.charAwareness = [...(hero.charAwareness ?? []), { charId: defender.id, turns: 5 }]
      this.emit('buff', attacker, defender, { action: 'char-awareness', charId: defender.id, turns: 5 }, attacker.pos, chosen)
    }
    if (defender.kind === 'hero') this.refreshVision()
  }

/** `CleansingDart`: detach every positive buff from an enemy. */
export function cleanseDartPositiveBuffsImpl(this: Engine, target: Mutable<CharState>): void {
    const positive = [
      'buff:healing', 'buff:haste', 'buff:adrenaline', 'buff:bless', 'buff:barrier',
      'buff:adrenaline-surge', 'buff:fire-imbue', 'buff:frost-imbue', 'buff:toxic-imbue',
    ]
    for (const buff of this.w.actors.filter(actor => actor.active && positive.includes(actor.typeId) && target.buffIds.includes(actor.id))) {
      buff.active = false
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
    }
    if (target.kind === 'hero') (target as Mutable<HeroState>).blessUntil = undefined
  }

/** `PotionOfHealing.cure`: detach the nine cured buffs (drowsy/slow unported). */
export function cureActorImpl(this: Engine, target: Mutable<CharState>): void {
    // PotionOfHealing.cure: also Drowsy and Slow; Paralysis and Doom are not curable.
    const curable = ['buff:poison', 'buff:cripple', 'buff:weakness', 'buff:vulnerable', 'buff:bleeding', 'buff:blindness', 'buff:drowsy', 'buff:slow', 'buff:vertigo']
    for (const buff of this.w.actors.filter(actor => actor.active && curable.includes(actor.typeId) && target.buffIds.includes(actor.id))) {
      buff.active = false
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
    }
  }

/** `Buff.affect(target, Bless.class, 30f)`: hero deadline or mob timer. */
export function dartBlessTargetImpl(this: Engine, target: Mutable<CharState>): void {
    if (target.kind === 'hero') {
      const hero = target as Mutable<HeroState>
      hero.blessUntil = Math.max(hero.blessUntil ?? this.w.scheduler.now, this.w.scheduler.now) + 30
      this.emit('buff', hero, null, { action: 'bless', turns: 30 }, hero.pos, hero.pos)
      return
    }
    this.attachTimedBuff(target, 'buff:bless', 'engine:bless', 30)
  }

/** `Level.drop`: push an item onto the heap at `cell` (creating it if needed). */
export function placeHeapItemImpl(this: Engine, item: Mutable<ItemState>, cell: number): void {
    const map = this.map() as Mutable<MapState>
    let heap = map.heaps.find(entry => entry.cell === cell && entry.type === 'heap')
    if (!heap) {
      heap = { cell, type: 'heap', seen: !!map.heroFov[cell], itemIds: [], components: [] }
      map.heaps = [...map.heaps, heap]
    }
    ;(heap as Mutable<MapState['heaps'][number]>).itemIds = [item.id, ...heap.itemIds]
  }

/**
   * `MissileWeapon.rangedHit/rangedMiss` for one thrown dart.
   *
   * Durability is tracked on the carried stack, mirroring the `parent` split:
   * - a hit (or an incendiary dart burning an empty flamable cell) spends one
   *   `durabilityPerUse`; a plain Dart's cost is 0 and never breaks;
   * - when a >1 stack is at or below one use, the thrown dart expires, the
   *   stack resets to MAX_DURABILITY, and a plain Dart is created
   *   (TippedDart.rangedHit);
   * - a miss never spends durability and the one detached dart lands intact.
   *
   * `PinCushion`: a hit on a live, non-allied mob sticks the surviving
   * projectile into that mob instead of dropping it on the heap, merging by
   * `MissileWeapon.isSimilar`/`merge` (see pin-cushion.ts). A tipped dart whose
   * tip expires creates a plain Dart and sticks *that* dart; it never both
   * sticks and drops one. Everything else (misses, dead targets, allies, the
   * incendiary empty-cell branch) still lands on the heap.
   */
export function finishDartThrowImpl(this: Engine, item: Mutable<ItemState>, target: Mutable<CharState> | null, shot: BallisticaResult, context: { readonly crossbowLevel: number | null; readonly charged: boolean }, hit: boolean): void {
    const hero = this.w.hero
    const map = this.map()
    let landing = shot.collisionPos
    if (!map.passable[landing]) {
      for (let index = shot.path.length - 1; index >= 0; index--) {
        const cell = shot.path[index]!
        if (map.passable[cell]) { landing = cell; break }
      }
    }
    const dropCell = target ? target.pos : landing
    const component = item.components.find(entry => entry.typeId === 'content:missile') as Mutable<ComponentState> | undefined
    const currentDurability = Math.max(0, Number(component?.data.durability ?? DART_MAX_DURABILITY))
    const flamableLanding = target === null && item.typeId === ITEM_IDS.incendiaryDart
      && (terrainFlags(map.terrain[landing] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0
    if (flamableLanding) {
      this.igniteFire([{ cell: landing, intensity: 4 }])
      this.emit('terrain', hero, null, { action: 'incendiary-dart', cell: landing }, hero.pos, landing)
    }
    const spends = hit || flamableLanding
    let stackDurability = currentDurability
    let thrownSurvives = true
    if (spends) {
      // `TippedDart.rangedHit` records the destination cell, then
      // `durabilityPerUse` checks that cell and the thrower's own cell against
      // every Lotus. Upstream leaves targetPos set only on a hit, and the cost
      // is only read here when the dart was spent.
      const lotusPreserve = lotusPreserveAt(this.plantContext().lotuses(), [dropCell, hero.pos], map.width)
      const cost = dartDurabilityPerUse({
        typeId: item.typeId,
        level: item.level,
        crossbowLevel: context.crossbowLevel,
        chargedShot: context.charged,
        durableProjectiles: pointsInTalent(hero.talents, 'durable-projectiles'),
        durableTips: pointsInTalent(hero.talents, 'durable-tips'),
        sharpshootingLevel: this.sharpshootingLevelBonus(),
        lotusPreserve,
      }) / missileDurabilityMultiplier(weaponAugmentOf(item))
      if (cost > 0) {
        if (item.quantity > 1) {
          if (stackDurability <= cost) { stackDurability = DART_MAX_DURABILITY; thrownSurvives = false }
          else stackDurability -= cost
        } else {
          stackDurability -= cost
          thrownSurvives = stackDurability > 0
        }
      }
      // `Dart.decrementDurability` detaches ChargedShot on any hit, including a
      // plain dart whose own durability is infinite.
      if (context.charged) this.clearCrossbowCharge('spent', target)
    }
    if (component && (item.quantity > 1 || thrownSurvives)) component.data.durability = stackDurability
    // `MissileWeapon.rangedHit`: stick to a live, non-allied character
    // (`enemy.isActive() && enemy.alignment != ALLY`) instead of dropping.
    // Every dart is sticky (`MissileWeapon.sticky` defaults to true); the
    // generic missile path is a separate upstream branch and keeps its heap
    // behaviour in this slice.
    const pinTarget = hit && target !== null && target.kind === 'mob' && target.active && target.hp > 0
      && target.alignment !== 'ally'
      ? target as Mutable<MobState>
      : null
    const stick = (projectile: PinCushionItemSnapshot): void => {
      const mob = pinTarget as Mutable<MobState>
      // `Mutable<MobState>` deep-mutates the stored list; the pure helper keeps
      // its readonly contract.
      mob.pinCushion = stickMissile(mob.pinCushion ?? EMPTY_PIN_CUSHION, projectile) as Mutable<MobState>['pinCushion']
      this.emit('buff', hero, mob, {
        action: 'pin-cushion-stick', typeId: projectile.typeId, quantity: projectile.quantity,
        durability: projectile.durability, level: projectile.level,
      }, hero.pos, mob.pos)
    }
    let createdPlainDart = false
    let stuck = false
    if (item.quantity > 1) {
      item.quantity -= 1
      if (thrownSurvives) {
        if (pinTarget) {
          // `MissileWeapon.split`: the detached projectile starts at full
          // durability; the carried parent paid the use above.
          stick(stuckMissileSnapshot(item.typeId, item.level, DART_MAX_DURABILITY))
          stuck = true
        } else {
          const thrown = clone(item) as Mutable<ItemState>
          thrown.id = this.nextItemId()
          thrown.quantity = 1
          const thrownComponent = thrown.components.find(entry => entry.typeId === 'content:missile') as Mutable<ComponentState> | undefined
          if (thrownComponent) thrownComponent.data.durability = DART_MAX_DURABILITY
          thrown.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: dropCell }
          this.w.items.push(thrown)
          this.placeHeapItem(thrown, dropCell)
        }
      }
    } else {
      const equippedSlot = item.location.kind === 'equipped' ? item.location.slot : null
      this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
      if (equippedSlot) (this.w.hero as Mutable<HeroState>).equipment[equippedSlot] = null
      if (thrownSurvives) {
        if (pinTarget) {
          stick(stuckMissileSnapshot(item.typeId, item.level, stackDurability))
          // The projectile now lives only in the mob's PinCushion snapshot;
          // its ItemState is removed so it has exactly one owner on reload.
          this.w.items = this.w.items.filter(entry => entry.id !== item.id)
          stuck = true
        } else {
          item.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: dropCell }
          this.placeHeapItem(item, dropCell)
        }
      } else {
        this.w.items = this.w.items.filter(entry => entry.id !== item.id)
      }
    }
    if (!thrownSurvives && isTippedDartType(item.typeId)) {
      // `TippedDart.rangedHit`: the tip expires and a fresh plain Dart is
      // created. It is stuck when the target can hold a PinCushion, otherwise
      // dropped at the enemy's cell; never both.
      if (pinTarget) {
        stick(plainDartSnapshot(1))
        stuck = true
      } else {
        this.spawnItem(ITEM_IDS.dart, dropCell, 1)
      }
      createdPlainDart = true
      this.emit('item', hero, null, { action: 'dart-tip-expired', cell: dropCell, dartTypeId: item.typeId, stuck }, hero.pos, dropCell)
    }
    // `Dart.throwSound`: the cue depends on a crossbow still being equipped.
    const crossbow = this.crossbowForDarts() !== null
    this.emit('item', hero, null, {
      action: 'throw', itemId: item.id, typeId: item.typeId, cell: dropCell,
      durability: stackDurability, charged: context.charged, crossbow, hit, plainDart: createdPlainDart, stuck,
    }, hero.pos, dropCell)
  }

/** `Dart.AC_TIP`: WndBag over carried seeds, then WndOptions. */
export function dartTipStartImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    requireRule(item.location.kind === 'inventory' && item.location.ownerId === hero.id, 'invalid-target', 'Darts must be carried')
    requireRule(!isTippedDartType(item.typeId), 'invalid-target', 'These darts are already tipped')
    const candidates = this.w.items.filter(entry =>
      entry.quantity > 0
      && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped')
      && entry.location.ownerId === hero.id
      && tippedDartForSeed(entry.typeId) !== null,
    ).map(entry => entry.id)
    requireRule(candidates.length > 0, 'invalid-target', 'No seeds are available to tip darts with')
    const requestId = `dart-tip:${hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: item.id, candidates, cancel: 'allowed' } }
    this.emit('item', hero, null, { action: 'dart-tip-select', itemId: item.id, requestId, candidates }, hero.pos, hero.pos)
  }

/** `Dart.itemSelector.onSelect` after a seed is chosen. */
export function dartTipOptionsImpl(this: Engine, item: Mutable<ItemState>, seed: Mutable<ItemState>): void {
    const hero = this.w.hero
    const maxToTip = Math.min(item.quantity, seed.quantity * 2)
    const options = item.quantity === 1 ? ['one', 'cancel'] : maxToTip <= 2 ? ['two', 'cancel'] : ['all', 'two', 'cancel']
    const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'confirmation', requestId, options,
      messageKey: `${DART_TIP_REQUEST_PREFIX}|${item.id}|${seed.id}`, cancel: 'allowed',
    } }
    this.emit('item', hero, null, {
      action: 'dart-tip-options', itemId: item.id, seedId: seed.id, options, maxToTip,
    }, hero.pos, hero.pos)
  }

/** `Dart.itemSelector.onSelect` option branches. */
export function applyDartTipImpl(this: Engine, item: Mutable<ItemState>, seed: Mutable<ItemState>, option: 'all' | 'two' | 'one'): void {
    const hero = this.w.hero
    const tippedType = tippedDartForSeed(seed.typeId)
    requireRule(tippedType !== null, 'invalid-target', 'Selected item is not a usable seed')
    const dartQuantity = item.quantity
    const seedQuantity = seed.quantity
    const maxToTip = Math.min(dartQuantity, seedQuantity * 2)
    const maxSeeds = Math.trunc((maxToTip + 1) / 2)
    const single = dartQuantity === 1 ? 1 : 2
    let seedsUsed: number
    let dartsUsed: number
    if (option === 'all') {
      seedsUsed = maxSeeds
      dartsUsed = maxToTip
    } else {
      seedsUsed = 1
      dartsUsed = single
    }
    requireRule(seedsUsed > 0 && seedsUsed <= seedQuantity && dartsUsed > 0 && dartsUsed <= dartQuantity, 'invalid-target', 'Not enough seeds or darts')
    this.detachStackUnits(seed, seedsUsed)
    this.detachStackUnits(item, dartsUsed)
    const tipped = this.giveCreatedItemToHero(tippedType!, dartsUsed)
    this.emit('item', hero, null, {
      action: 'dart-tip', itemId: tipped.id, typeId: tippedType!, dartId: item.id, seedId: seed.id,
      quantity: dartsUsed, seedsUsed, mode: option,
    }, hero.pos, hero.pos)
  }

/** `TippedDart.AC_CLEAN` option window. */
export function dartCleanStartImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    requireRule(item.location.kind === 'inventory' && item.location.ownerId === hero.id, 'invalid-target', 'Darts must be carried')
    requireRule(isTippedDartType(item.typeId), 'invalid-target', 'Only tipped darts can be cleaned')
    const options = item.quantity > 1 ? ['all', 'one', 'cancel'] : ['one', 'cancel']
    const requestId = `dart-clean:${hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'confirmation', requestId, options,
      messageKey: `${DART_CLEAN_REQUEST_PREFIX}|${item.id}`, cancel: 'allowed',
    } }
    this.emit('item', hero, null, { action: 'dart-clean-options', itemId: item.id, options }, hero.pos, hero.pos)
  }

/** `TippedDart.execute(AC_CLEAN)` branches: revert to plain Dart. */
export function applyDartCleanImpl(this: Engine, item: Mutable<ItemState>, option: 'all' | 'one'): void {
    const hero = this.w.hero
    if (option === 'all') {
      const quantity = item.quantity
      this.detachStackUnits(item, quantity)
      const darts = this.giveCreatedItemToHero(ITEM_IDS.dart, quantity)
      this.emit('item', hero, null, { action: 'dart-clean', itemId: darts.id, typeId: darts.typeId, quantity, tippedTypeId: item.typeId }, hero.pos, hero.pos)
      return
    }
    this.detachStackUnits(item, 1)
    // Upstream resets the remaining stack's durability after cleaning one dart.
    if (item.quantity > 0) {
      const component = item.components.find(entry => entry.typeId === 'content:missile') as Mutable<ComponentState> | undefined
      if (component) component.data.durability = DART_MAX_DURABILITY
    }
    const darts = this.giveCreatedItemToHero(ITEM_IDS.dart, 1)
    this.emit('item', hero, null, { action: 'dart-clean', itemId: darts.id, typeId: darts.typeId, quantity: 1, tippedTypeId: item.typeId }, hero.pos, hero.pos)
  }

/** `Item.detach` a whole number of stack units (all of them removes the item). */
export function detachStackUnitsImpl(this: Engine, item: Mutable<ItemState>, units: number): void {
    requireRule(Number.isSafeInteger(units) && units > 0 && units <= item.quantity, 'invalid-target', 'Invalid stack quantity')
    item.quantity -= units
    if (item.quantity > 0) return
    const containerId = item.location.kind === 'inventory' ? item.location.containerId : null
    this.w.items = this.w.items.filter(entry => entry.id !== item.id)
    this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
    const equipment = this.w.hero.equipment as Mutable<HeroState['equipment']>
    for (const slot of Object.keys(equipment) as EquipmentSlot[]) if (equipment[slot] === item.id) equipment[slot] = null
    this.refillBag(containerId)
  }

/**
 * `SnipersMark.doAction` (`actors/buffs/SnipersMark.java:122-142`): auto-aim the
 * marked enemy, set `sniperSpecial` on the bow and cast one spirit arrow. The
 * ActionIndicator click is exposed as the headless `snipers-mark` command; the
 * buff is detached before the cast, exactly like upstream.
 */
export function snipersMarkImpl(this: Engine): void {
    const hero = this.w.hero
    const targetId = hero.snipersMarkTargetId
    requireRule((hero.snipersMarkUntil ?? 0) > this.w.scheduler.now && targetId !== undefined, 'invalid-target', "No Sniper's Mark is active")
    const target = this.w.mobs.find(mob => mob.id === targetId && mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId)
    requireRule(!!target, 'invalid-target', 'The marked target is gone')
    requireRule(this.validCell(target!.pos) && !!this.map().heroFov[target!.pos], 'invalid-target', 'The marked target is not visible')
    // `belongings.getItem(SpiritBow.class)`: carried, not necessarily equipped.
    const bow = this.w.items.find(entry => entry.typeId === 'item:spirit-bow'
      && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped'))
    requireRule(!!bow, 'invalid-target', 'The spirit bow is required')
    const augment = weaponAugmentOf(bow!)
    const shot = { targetId: target!.id, bonus: hero.snipersMarkBonus ?? 0, turns: snipersMarkShotTurns(augment), augment }
    ;(hero as Mutable<HeroState>).snipersMarkTargetId = undefined
    ;(hero as Mutable<HeroState>).snipersMarkBonus = undefined
    ;(hero as Mutable<HeroState>).snipersMarkUntil = undefined
    this.emit('buff', hero, target!, { action: 'snipers-mark-spent', bonus: shot.bonus }, hero.pos, target!.pos)
    this.throwItem(bow!.id, target!.pos, true, shot)
}
