/*
 *
 * Bomb fuse/explosion mechanics extracted from engine.ts. The context is the
 * authoritative Engine; this module mutates the same world and emits the same
 * events, so headless and graphical play keep one rule implementation.
 */
import type { ActorState, CharState, ComponentState, HazardKind, ItemState, JsonObject, MapState, Mutable, WorldState } from './contracts'
import type { ItemDefinition } from './content'
import type { EngineDependencies } from './engine'
import { WHITE_SCREEN_FLASH } from './contracts'
import { ballistica, BallisticaFlags } from './grid'
import { PLANT_SEED_DECK_ORDER, PLANT_SEED_DEFAULT_PROBS, type PlantSeedKind } from './plants'
import type { GameRandom } from './random'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { clone, requireRule } from './validation'
import { destroyPotImpl } from './honeypot'

export type BombSpecial = 'noisemaker' | 'regrowth' | 'smoke' | 'woolly'

export interface BombContext {
  readonly w: Mutable<WorldState>
  readonly dep: EngineDependencies
  readonly random: GameRandom
  map(): Mutable<MapState>
  validCell(cell: unknown): cell is number
  occupied(except?: number): number[]
  emit(type: 'item' | 'damage' | 'terrain' | 'buff' | 'heal' | 'log', actor: CharState | null, target: CharState | null, data?: JsonObject, from?: number | null, to?: number | null): void
  spend(actor: Mutable<ActorState>, cost: number): void
  destroyTerrain(cell: number, action: 'fire-destroy' | 'explosion-destroy' | 'disintegration-destroy'): void
  damage(target: Mutable<CharState>, amount: number, source: CharState | null, physical?: boolean, options?: { readonly sourceBuff?: string }): void
  shatterPotion(cell: number, typeId: string): void
  igniteArea(cell: number, range: number): void
  chillArea(cell: number, range: number): void
  nextItemId(): string
  /** BFS through non-solid cells, sorted by `PathFinder.distance` order. */
  cellsWithin(cell: number, radius: number): number[]
  addHazard(kind: HazardKind, cells: readonly number[], turns: number, intensity?: readonly number[]): void
  /** `PotionOfHealing.cure`: detach the ported curable debuffs. */
  cureTarget(target: Mutable<CharState>): void
  /** `PotionOfHealing.heal`: attach the 80%-HT Healing buff. */
  healTarget(target: Mutable<CharState>): void
  /** `Level.plant(seed, cell)` for RegrowthBomb's random seeds. */
  plantSeed(seed: PlantSeedKind, cell: number): void
  /** `Mob.beckon(cell)` for the armed Noisemaker; NPCs ignore it. */
  beckonMobs(cell: number): void
  /** `Sheep.initialize(lifespan)` + `GameScene.add`: returns the new mob id. */
  spawnSheep(cell: number, lifespan: number): number
}

export interface BombFuse {
  cell: number
  itemId: string
  explodeAt: number
  range: number
  fireRange?: number
  frostRange?: number
  shrapnel?: boolean
  destructive?: boolean
  variant?: 'arcane' | 'flashbang' | 'holy'
  special?: BombSpecial
  /** `NoisemakerFuse.triggered`: first trigger arms instead of exploding. */
  triggered?: boolean
  /** `NoisemakerFuse.left`: ticks until the next alert. */
  left?: number
}

export interface BombFuseExtras {
  readonly fireRange?: number
  readonly frostRange?: number
  readonly shrapnel?: boolean
  readonly destructive?: boolean
  readonly variant?: BombFuse['variant']
  readonly special?: BombSpecial
  readonly triggered?: boolean
  readonly left?: number
}

/**
 * `Bomb.onThrow` + `Fuse`: a lit bomb lands as a heap item and explodes after
 * `bomb.fuseTurns` time units. Picking it up snuffs the fuse (`doPickUp`).
 */
export function throwBomb(ctx: BombContext, item: Mutable<ItemState>, cell: number, bomb: NonNullable<ItemDefinition['bomb']>): void {
  const hero = ctx.w.hero
  requireRule(ctx.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
  requireRule(!!ctx.map().heroFov[cell], 'invalid-target', 'Target cell is not visible')
  const map = ctx.map()
  const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
    width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
    hasChar: candidate => ctx.occupied(hero.id).includes(candidate),
  })
  let landing = shot.collisionPos
  if (!map.passable[landing]) {
    for (let index = shot.path.length - 1; index >= 0; index--) if (map.passable[shot.path[index]!]) { landing = shot.path[index]!; break }
  }
  requireRule(map.passable[landing], 'invalid-target', 'Bomb cannot land there')

  let bombItem: Mutable<ItemState>
  if (item.quantity > 1) {
    item.quantity--
    bombItem = clone(item) as Mutable<ItemState>
    bombItem.id = ctx.nextItemId()
    bombItem.quantity = 1
    ctx.w.items.push(bombItem)
  } else {
    bombItem = item
    hero.inventory = hero.inventory.filter(id => id !== item.id)
    if (item.location.kind === 'equipped') hero.equipment[item.location.slot] = null
  }
  bombItem.location = { kind: 'heap', levelId: ctx.w.currentLevelId, cell: landing }
  const heaps = ctx.map() as Mutable<MapState>
  let heap = heaps.heaps.find(entry => entry.cell === landing)
  if (!heap) { heap = { cell: landing, type: 'heap', seen: !!map.heroFov[landing], autoExplored: true, itemIds: [], components: [] }; heaps.heaps.push(heap) }
  ;(heap as Mutable<MapState['heaps'][number]>).itemIds.push(bombItem.id)
  addBombFuse(ctx, landing, bombItem.id, ctx.w.scheduler.now + bomb.fuseTurns, bomb.range, {
    fireRange: bomb.fireRange, frostRange: bomb.frostRange, shrapnel: bomb.shrapnel,
    destructive: bomb.destructive, variant: bomb.variant, special: bomb.special,
  })
  ctx.emit('item', hero, null, { action: 'light-throw', itemId: bombItem.id, typeId: bombItem.typeId, cell: landing }, hero.pos, landing)
  ctx.spend(hero, 1)
}

function bombFuses(ctx: BombContext): Mutable<ComponentState> {
  const map = ctx.map() as Mutable<MapState>
  const components = map.components as Mutable<ComponentState>[]
  let component = components.find(entry => entry.typeId === 'engine:bomb-fuses')
  if (!component) {
    component = { typeId: 'engine:bomb-fuses', version: 1, data: { fuses: [] } } as unknown as Mutable<ComponentState>
    components.push(component)
  }
  if (!Array.isArray(component.data.fuses)) component.data.fuses = []
  return component
}

function readBombFuse(record: JsonObject): BombFuse {
  const variant = record.variant
  const special = record.special
  return {
    cell: Number(record.cell), itemId: String(record.itemId), explodeAt: Number(record.explodeAt), range: Number(record.range),
    ...(Number.isFinite(Number(record.fireRange)) ? { fireRange: Number(record.fireRange) } : {}),
    ...(Number.isFinite(Number(record.frostRange)) ? { frostRange: Number(record.frostRange) } : {}),
    ...(record.shrapnel === true ? { shrapnel: true } : {}),
    ...(record.destructive === false ? { destructive: false } : {}),
    ...(variant === 'arcane' || variant === 'flashbang' || variant === 'holy' ? { variant } : {}),
    ...(special === 'noisemaker' || special === 'regrowth' || special === 'smoke' || special === 'woolly' ? { special } : {}),
    ...(record.triggered === true ? { triggered: true } : {}),
    ...(Number.isFinite(Number(record.left)) ? { left: Number(record.left) } : {}),
  }
}

function writeBombFuse(fuse: BombFuse): Mutable<JsonObject> {
  return {
    cell: fuse.cell, itemId: fuse.itemId, explodeAt: fuse.explodeAt, range: fuse.range,
    ...(fuse.fireRange !== undefined ? { fireRange: fuse.fireRange } : {}),
    ...(fuse.frostRange !== undefined ? { frostRange: fuse.frostRange } : {}),
    ...(fuse.shrapnel ? { shrapnel: true } : {}),
    ...(fuse.destructive === false ? { destructive: false } : {}),
    ...(fuse.variant ? { variant: fuse.variant } : {}),
    ...(fuse.special ? { special: fuse.special } : {}),
    ...(fuse.triggered ? { triggered: true } : {}),
    ...(fuse.left !== undefined ? { left: fuse.left } : {}),
  }
}

export function addBombFuse(ctx: BombContext, cell: number, itemId: string, explodeAt: number, range: number, extras: BombFuseExtras = {}): void {
  const fuse: BombFuse = {
    cell, itemId, explodeAt, range,
    ...(extras.fireRange !== undefined ? { fireRange: extras.fireRange } : {}),
    ...(extras.frostRange !== undefined ? { frostRange: extras.frostRange } : {}),
    ...(extras.shrapnel ? { shrapnel: true } : {}),
    ...(extras.destructive === false ? { destructive: false } : {}),
    ...(extras.variant ? { variant: extras.variant } : {}),
    ...(extras.special ? { special: extras.special } : {}),
    ...(extras.triggered ? { triggered: true } : {}),
    ...(extras.left !== undefined ? { left: extras.left } : {}),
  }
  ;(bombFuses(ctx).data.fuses as Mutable<JsonObject>[]).push(writeBombFuse(fuse))
}

/** The fuse record for one bomb item, or null when it is unlit/snuffed. */
export function bombFuseFor(ctx: BombContext, itemId: string): BombFuse | null {
  const component = (ctx.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:bomb-fuses')
  const fuses = component && Array.isArray(component.data.fuses) ? component.data.fuses as readonly JsonObject[] : []
  const record = fuses.find(entry => entry.itemId === itemId)
  return record ? readBombFuse(record) : null
}

export function snuffBombFuse(ctx: BombContext, itemId: string): void {
  const component = (ctx.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:bomb-fuses')
  if (!component || !Array.isArray(component.data.fuses)) return
  const remaining = (component.data.fuses as readonly JsonObject[]).filter(fuse => fuse.itemId !== itemId)
  ;(component as Mutable<ComponentState>).data.fuses = clone(remaining) as Mutable<JsonObject[]>
}

export function nextBombFuse(ctx: BombContext): BombFuse | null {
  const component = (ctx.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:bomb-fuses')
  const fuses = component && Array.isArray(component.data.fuses) ? component.data.fuses as readonly JsonObject[] : []
  let next: BombFuse | null = null
  for (const fuse of fuses) {
    const candidate = readBombFuse(fuse)
    if (!next || candidate.explodeAt < next.explodeAt) next = candidate
  }
  return next
}

/**
 * `Bomb.explode(cell)` for a blast without a fuse/item (e.g. `ExplosiveTrap`),
 * using the same `Bomb` range and rules as a thrown bomb.
 */
export function detonateAt(ctx: BombContext, cell: number, range: number): void {
  explodeBomb(ctx, { cell, itemId: '', explodeAt: ctx.w.scheduler.now, range })
}

/**
 * `Noisemaker.NoisemakerFuse.act()` once its scheduled time arrives.
 *
 * The first trigger only arms the fuse (upstream does not spend time then), so
 * the same resolution immediately runs the armed branch: a character on the
 * bomb cell blows it up, otherwise the zeroed `left` counter alerts and beckons
 * nearby mobs and the fuse is rescheduled one tick later. Every later tick
 * checks the cell again, decrements `left` and alerts whenever it reaches 0.
 * `freeze`/pickup are refused once `triggered` is set (see engine pickup).
 */
function noisemakerAct(ctx: BombContext, fuse: BombFuse): BombFuse | null {
  const map = ctx.map() as Mutable<MapState>
  const heap = map.heaps.find(entry => entry.itemIds.includes(fuse.itemId))
  // The bomb was removed by something else; upstream clears `bomb.fuse` and
  // removes the actor without exploding.
  if (!heap) return null
  const occupant = [ctx.w.hero, ...ctx.w.mobs].find(actor =>
    actor.active && actor.hp > 0 && actor.levelId === ctx.w.currentLevelId && actor.pos === heap.cell)
  if (occupant) {
    // `trigger` -> `super.trigger`: remove the bomb from its heap, then explode.
    const cell = heap.cell
    heap.itemIds = heap.itemIds.filter(id => id !== fuse.itemId)
    if (heap.itemIds.length === 0) map.heaps = map.heaps.filter(entry => entry !== heap)
    ctx.w.items = ctx.w.items.filter(item => item.id !== fuse.itemId)
    explodeBomb(ctx, { ...fuse, cell })
    return null
  }
  const left = (fuse.triggered ? (fuse.left ?? 0) : 0) - 1
  if (left <= 0) {
    ctx.emit('log', null, null, { action: 'noisemaker-alert', cell: heap.cell }, heap.cell, heap.cell)
    ctx.beckonMobs(heap.cell)
    return { ...fuse, triggered: true, left: 6, explodeAt: ctx.w.scheduler.now + 1 }
  }
  return { ...fuse, triggered: true, left, explodeAt: ctx.w.scheduler.now + 1 }
}

export function detonateDueBombs(ctx: BombContext): void {
  const now = ctx.w.scheduler.now
  const component = (ctx.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:bomb-fuses')
  if (!component || !Array.isArray(component.data.fuses)) return
  const due: BombFuse[] = []
  const remaining: JsonObject[] = []
  for (const record of component.data.fuses as readonly JsonObject[]) {
    const fuse = readBombFuse(record)
    if (fuse.explodeAt <= now) due.push(fuse)
    else remaining.push(record)
  }
  if (due.length === 0) return
  due.sort((a, b) => a.explodeAt - b.explodeAt)
  for (const fuse of due) {
    if (fuse.special === 'noisemaker') {
      const next = noisemakerAct(ctx, fuse)
      if (next) remaining.push(writeBombFuse(next))
      continue
    }
    explodeBomb(ctx, fuse)
  }
  ;(component as Mutable<ComponentState>).data.fuses = clone(remaining) as Mutable<JsonObject[]>
}

/**
 * `Bomb.explode`: BFS over cells that are non-solid or flamable within the
 * bomb range; flamable terrain is destroyed, eligible heap items are removed,
 * containers open, and characters take `NormalIntRange(4+depth, 12+3*depth)`.
 * Heap chain detonation and potion shattering are not implemented.
 */
function explodeBomb(ctx: BombContext, fuse: BombFuse): void {
  const map = ctx.map() as Mutable<MapState>
  const originHeaps = map.heaps as Mutable<MapState['heaps'][number]>[]
  const originHeap = originHeaps.find(entry => entry.cell === fuse.cell && entry.itemIds.includes(fuse.itemId))
  if (originHeap) {
    originHeap.itemIds = originHeap.itemIds.filter(id => id !== fuse.itemId)
    if (originHeap.itemIds.length === 0) map.heaps = map.heaps.filter(entry => entry !== originHeap)
  }
  ctx.w.items = ctx.w.items.filter(item => item.id !== fuse.itemId)

  // `RegrowthBomb.explodesDestructively()` is false, so `Bomb.explode` skips
  // terrain, heaps and damage entirely and the subclass effect runs instead.
  if (fuse.special === 'regrowth') {
    regrowthBlast(ctx, fuse)
    return
  }

  if (fuse.variant === 'arcane') {
    const visited = new Set<number>([fuse.cell])
    let frontier = [fuse.cell]
    const cells = [fuse.cell]
    const allowed = (cell: number): boolean => map.solid[cell] !== true
    for (let step = 0; step < fuse.range; step++) {
      const next: number[] = []
      for (const cell of frontier) {
        for (const neighbour of [cell - 1, cell + 1, cell - map.width, cell + map.width]) {
          if (neighbour < 0 || neighbour >= map.terrain.length) continue
          if (visited.has(neighbour) || !allowed(neighbour)) continue
          if (Math.abs((neighbour % map.width) - (cell % map.width)) > 1) continue
          visited.add(neighbour); next.push(neighbour); cells.push(neighbour)
        }
      }
      frontier = next
    }
    for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
      if (!actor.active || actor.hp <= 0 || actor.levelId !== ctx.w.currentLevelId || !cells.includes(actor.pos)) continue
      const arcaneDamage = ctx.random.NormalIntRange(4 + map.depth, 12 + 3 * map.depth)
      ctx.emit('damage', null, actor, { action: 'arcane-bomb', damage: arcaneDamage, cell: fuse.cell }, fuse.cell, actor.pos)
      ctx.damage(actor, arcaneDamage, null, false, { sourceBuff: 'item:arcane-bomb' })
    }
    return
  }

  const allowed = (cell: number): boolean => (terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0 || map.solid[cell] !== true
  const affected: number[] = []
  const visited = new Set<number>([fuse.cell])
  let frontier = [fuse.cell]
  affected.push(fuse.cell)
  for (let step = 0; step < fuse.range; step++) {
    const next: number[] = []
    for (const cell of frontier) {
      for (const neighbour of [cell - 1, cell + 1, cell - map.width, cell + map.width]) {
        if (neighbour < 0 || neighbour >= map.terrain.length) continue
        if (visited.has(neighbour) || !allowed(neighbour)) continue
        if (Math.floor(neighbour / map.width) !== Math.floor(cell / map.width) && Math.abs((neighbour % map.width) - (cell % map.width)) !== 0) continue
        visited.add(neighbour); next.push(neighbour); affected.push(neighbour)
      }
    }
    frontier = next
  }

  const destroyedItems: string[] = []
  const chained: { cell: number; range: number; fireRange?: number; frostRange?: number; shrapnel?: boolean; destructive?: boolean; variant?: 'arcane' | 'flashbang' | 'holy'; special?: BombSpecial }[] = []
  for (const cell of affected) {
    if (fuse.destructive !== false && (terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0) ctx.destroyTerrain(cell, 'explosion-destroy')
    const heap = originHeaps.find(entry => entry.cell === cell)
    if (!heap) continue
    if (heap.type !== 'heap' && heap.type !== 'for_sale') {
      ;(heap as Mutable<MapState['heaps'][number]>).type = 'heap'
      continue
    }
    const kept: string[] = []
    for (const id of heap.itemIds) {
      const item = ctx.w.items.find(entry => entry.id === id)
      const definition = item ? ctx.dep.definitions.get(item.typeId) as ItemDefinition | undefined : undefined
      if (!item || !definition) { kept.push(id); continue }
      if (definition.category === 'bomb') {
        // `Heap.explode()` chain-detonates bombs caught in the blast.
        if (definition.bomb) chained.push({ cell, range: definition.bomb.range, fireRange: definition.bomb.fireRange, frostRange: definition.bomb.frostRange, shrapnel: definition.bomb.shrapnel, destructive: definition.bomb.destructive, variant: definition.bomb.variant, special: definition.bomb.special })
        destroyedItems.push(id)
        continue
      }
      if (definition.category === 'potion' && definition.unique === false) {
        // Heap.burn(): non-unique potions shatter; the ported liquid-flame
        // effect seeds fire, other potions only splash (no effect).
        destroyedItems.push(id)
        ctx.shatterPotion(cell, item.typeId)
        continue
      }
      if (item.typeId === 'item:shattered-pot') {
        // `Heap.explode()`: a ShatteredPot is destroyed with its bee home.
        destroyPotImpl.call(ctx, item as Mutable<ItemState>, cell)
        destroyedItems.push(id)
        continue
      }
      if (definition.unique || definition.upgradable || definition.equipmentSlot !== null) { kept.push(id); continue }
      destroyedItems.push(id)
    }
    ;(heap as Mutable<MapState['heaps'][number]>).itemIds = kept
    if (kept.length === 0) map.heaps = map.heaps.filter(entry => entry !== heap)
  }
  if (destroyedItems.length > 0) {
    ctx.w.items = ctx.w.items.filter(item => !destroyedItems.includes(item.id))
    ctx.emit('item', null, null, { action: 'explosion-destroy', cell: fuse.cell, itemIds: destroyedItems })
  }

  const damage = ctx.random.NormalIntRange(4 + map.depth, 12 + 3 * map.depth)
  // `FlashBangBomb.explode` arcs to every character the blast reached, including
  // one the initial blast killed (its damage loop skips corpses but the arc list
  // was built from the affected cells).
  const flashbangTargets = fuse.variant === 'flashbang'
    ? [ctx.w.hero, ...ctx.w.mobs]
      .filter(actor => actor.active && actor.levelId === ctx.w.currentLevelId && affected.includes(actor.pos))
      .map(actor => actor.pos)
    : []
  if (fuse.variant === 'flashbang') {
    // `FlashBangBomb.explode`: 20 `SparkParticle.FACTORY` at the bomb cell and a
    // white screen flash only while the hero itself stood in the blast.
    ctx.emit('terrain', null, null, {
      action: 'flashbang', cell: fuse.cell, targets: flashbangTargets,
      ...(flashbangTargets.includes(ctx.w.hero.pos) ? { flash: WHITE_SCREEN_FLASH } : {}),
    }, fuse.cell, fuse.cell)
  }
  for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
    if (!actor.active || actor.hp <= 0 || actor.levelId !== ctx.w.currentLevelId || !affected.includes(actor.pos)) continue
    ctx.emit('damage', null, actor, { action: 'explosion', damage, cell: fuse.cell }, fuse.cell, actor.pos)
    ctx.damage(actor, damage, null)
  }
  if (fuse.variant === 'flashbang' || fuse.variant === 'holy') {
    for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
      if (!actor.active || actor.hp <= 0 || actor.levelId !== ctx.w.currentLevelId || !affected.includes(actor.pos)) continue
      if (fuse.variant === 'holy') {
        const properties = (ctx.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
        if (!properties.includes('UNDEAD') && !properties.includes('DEMONIC')) continue
      }
      const extra = fuse.variant === 'flashbang' ? Math.round(damage / 4) : Math.round(damage * 0.5)
      ctx.emit('damage', null, actor, { action: fuse.variant, damage: extra, cell: fuse.cell }, fuse.cell, actor.pos)
      ctx.damage(actor, extra, null, false, fuse.variant === 'holy' ? { sourceBuff: 'item:holy-bomb' } : undefined)
      if (fuse.variant === 'flashbang' && actor.hp > 0) (actor as Mutable<CharState>).paralysed = Math.max(actor.paralysed, 10)
    }
  }

  if (fuse.shrapnel) {
    const shrapnelWidth = map.width
    // ShrapnelBomb.explode casts shadow over explosionRange() = 8 and bursts
    // BlastParticle x5 on every heroFOV non-solid cell; carry those cells so the
    // renderer can reproduce the burst fan (`renderer/game/particle-bursts.ts`).
    const shrapnelCells: number[] = []
    for (let cell = 0; cell < map.terrain.length; cell++) {
      if (map.solid[cell] || map.heroFov[cell] !== true) continue
      const dx = Math.abs(cell % shrapnelWidth - fuse.cell % shrapnelWidth)
      const dy = Math.abs(Math.floor(cell / shrapnelWidth) - Math.floor(fuse.cell / shrapnelWidth))
      if (Math.max(dx, dy) > 8 || !ctx.dep.lineOfSight(map, fuse.cell, cell)) continue
      shrapnelCells.push(cell)
    }
    if (shrapnelCells.length > 0) {
      ctx.emit('terrain', null, null, { action: 'shrapnel', cell: fuse.cell, cells: shrapnelCells }, fuse.cell, fuse.cell)
    }
    for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
      if (!actor.active || actor.hp <= 0 || actor.levelId !== ctx.w.currentLevelId) continue
      const dx = Math.abs(actor.pos % shrapnelWidth - fuse.cell % shrapnelWidth)
      const dy = Math.abs(Math.floor(actor.pos / shrapnelWidth) - Math.floor(fuse.cell / shrapnelWidth))
      if (Math.max(dx, dy) > 8 || !ctx.dep.lineOfSight(map, fuse.cell, actor.pos)) continue
      const shrapnelDamage = ctx.random.NormalIntRange(4 + map.depth, 12 + 3 * map.depth)
      ctx.emit('damage', null, actor, { action: 'shrapnel', damage: shrapnelDamage, cell: fuse.cell }, fuse.cell, actor.pos)
      ctx.damage(actor, shrapnelDamage, null)
    }
  }
  if (fuse.special === 'smoke') smokeBlast(ctx, fuse)
  if (fuse.special === 'woolly') woollyBlast(ctx, fuse)
  ctx.emit('terrain', ctx.w.hero, null, { action: 'explosion', cell: fuse.cell, cells: affected, range: fuse.range }, fuse.cell, fuse.cell)
  if (fuse.fireRange) ctx.igniteArea(fuse.cell, fuse.fireRange)
  if (fuse.frostRange) ctx.chillArea(fuse.cell, fuse.frostRange)
  // Simplified upstream order: the current blast resolves first, then chained bombs
  // explode at their cells (upstream returns early and replaces the current blast).
  for (const chain of chained) explodeBomb(ctx, { cell: chain.cell, itemId: '', explodeAt: fuse.explodeAt, range: chain.range, fireRange: chain.fireRange, frostRange: chain.frostRange, shrapnel: chain.shrapnel, destructive: chain.destructive, variant: chain.variant, special: chain.special })
}

/**
 * `Generator.randomUsingDefaults(SEED)` for RegrowthBomb: the default
 * probability table on the main RNG (no category deck, no exotic conversion).
 */
function drawDefaultPlantSeed(ctx: BombContext): PlantSeedKind {
  const index = ctx.random.chances(PLANT_SEED_DEFAULT_PROBS)
  return PLANT_SEED_DECK_ORDER[index >= 0 ? index : 1]!
}

/**
 * `RegrowthBomb.explode`: 10 Regrowth volume on every non-solid cell within
 * range 3, `PotionOfHealing.cure`/`heal` for same-alignment characters, then
 * `Random.chances({0,0,2,1})` random SEED plants (2 or 3) followed by one of
 * Dewcatcher/Seedpod/Starflower (`{0,6,3,1}`).
 */
function regrowthBlast(ctx: BombContext, fuse: BombFuse): void {
  const hero = ctx.w.hero
  const map = ctx.map()
  const cells = ctx.cellsWithin(fuse.cell, fuse.range)
  const plantCandidates: number[] = []
  const healed: number[] = []
  for (const cell of cells) {
    const target = [hero, ...ctx.w.mobs].find(actor =>
      actor.active && actor.hp > 0 && actor.levelId === ctx.w.currentLevelId && actor.pos === cell) as Mutable<CharState> | undefined
    if (target) {
      if (target.alignment === hero.alignment) {
        ctx.cureTarget(target)
        ctx.healTarget(target)
        healed.push(target.id)
      }
      continue
    }
    const terrain = map.terrain[cell] ?? Terrain.WALL
    const plantable = terrain === Terrain.EMPTY || terrain === Terrain.EMPTY_DECO || terrain === Terrain.EMBERS
      || terrain === Terrain.GRASS || terrain === Terrain.FURROWED_GRASS || terrain === Terrain.HIGH_GRASS
    if (plantable && !(map.plants ?? []).some(plant => plant.pos === cell)) plantCandidates.push(cell)
  }
  // `GameScene.add(Blob.seed(i, 10, Regrowth.class))` on every distance-map cell.
  if (cells.length > 0) ctx.addHazard('regrowth', cells, 100, cells.map(() => 10))

  const planted: string[] = []
  const plantCount = ctx.random.chances([0, 0, 2, 1])
  for (let index = 0; index < plantCount; index++) {
    if (plantCandidates.length === 0) break
    const cell = ctx.random.element(plantCandidates)
    const seed = drawDefaultPlantSeed(ctx)
    ctx.plantSeed(seed, cell)
    planted.push(seed)
    plantCandidates.splice(plantCandidates.indexOf(cell), 1)
  }
  if (plantCandidates.length > 0) {
    const specialCell = ctx.random.element(plantCandidates)
    const roll = ctx.random.chances([0, 6, 3, 1])
    const seed: PlantSeedKind = roll === 2 ? 'seedpod-seed' : roll === 3 ? 'starflower-seed' : 'dewcatcher-seed'
    ctx.plantSeed(seed, specialCell)
    planted.push(seed)
  }

  ctx.emit('terrain', hero, null, {
    action: 'explosion', cell: fuse.cell, cells, range: fuse.range, destructive: false, special: 'regrowth',
  }, fuse.cell, fuse.cell)
  ctx.emit('buff', hero, null, { action: 'regrowth-bomb', cell: fuse.cell, healed, plants: planted }, fuse.cell, fuse.cell)
}

/**
 * `SmokeBomb.explode`: `Blob.seed(i, 40, SmokeScreen)` on every non-solid cell
 * within range 2 (merged into the existing blob), and the volume of blocked
 * cells is added to the centre (`centerVolume = 40*25`).
 */
function smokeBlast(ctx: BombContext, fuse: BombFuse): void {
  const cells = ctx.cellsWithin(fuse.cell, fuse.range)
  let centerVolume = 40 * 25
  const values = cells.map(() => 40)
  centerVolume -= 40 * cells.length
  const centerIndex = cells.indexOf(fuse.cell)
  if (centerIndex >= 0 && centerVolume > 0) values[centerIndex] = values[centerIndex]! + centerVolume
  if (cells.length > 0) ctx.addHazard('smoke-screen', cells, 100, values)
  ctx.emit('terrain', ctx.w.hero, null, { action: 'smoke-bomb', cell: fuse.cell, cells }, fuse.cell, fuse.cell)
}

/**
 * `WoollyBomb.explode`: one `Sheep` on every free non-pit cell within
 * `explosionRange() + 2` (through non-solid cells). Lifespan is 20 on boss
 * floors, otherwise 200; `Sheep.initialize` spends `lifespan + Float(-2, 2)`.
 */
function woollyBlast(ctx: BombContext, fuse: BombFuse): void {
  const map = ctx.map()
  const order = [...ctx.cellsWithin(fuse.cell, fuse.range + 2)]
  const occupied = new Set(ctx.occupied())
  const boss = [5, 10, 15, 20, 25].includes(map.depth)
  const spawned: number[] = []
  const spawnedCells: number[] = []
  for (const cell of order) {
    if (occupied.has(cell) || map.pit[cell]) continue
    spawned.push(ctx.spawnSheep(cell, boss ? 20 : 200))
    spawnedCells.push(cell)
    occupied.add(cell)
  }
  ctx.emit('buff', ctx.w.hero, null, { action: 'woolly-bomb', cell: fuse.cell, mobIds: spawned, cells: spawnedCells }, fuse.cell, fuse.cell)
}
