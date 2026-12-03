/*
 *
 * Fire/toxic-gas/web hazards extracted from engine.ts. The context is the
 * authoritative Engine; state/event mutations are unchanged.
 */
import type { ActorState, CharState, HazardKind, HazardState, JsonObject, MapState, Mutable, WorldState } from './contracts'
import type { EngineDependencies } from './engine'
import type { ItemDefinition } from './content'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { piranhaImmuneToHazard } from './blob-immunity'
import { consumeVaultHazardFreebieImpl } from './engine-imp-vault'
import { tickSacrificialFire } from './sacrificial-fire'

export interface FireContext {
  readonly w: Mutable<WorldState>
  readonly dep: EngineDependencies
  map(): Mutable<MapState>
  emit(type: 'item' | 'terrain' | 'buff', actor: CharState | null, target: CharState | null, data?: JsonObject, from?: number | null, to?: number | null): void
  readonly random: { Float(max: number): number }
  damage(target: Mutable<CharState>, amount: number, source: CharState | null, sourceBuff?: string): void
  addBuff(target: Mutable<CharState>, kind: 'burning' | 'vertigo' | 'ooze' | 'chill' | 'frost', left: number): void
  /** `Buff.affect(ch, Corrosion.class).set(2f, strength)`: CorrosiveGas only. */
  applyCorrosion(target: Mutable<CharState>, duration: number, damage: number, source?: string | null): void
  setTerrain(cell: number, terrain: number): void
  igniteBomb(cell: number, itemId: string, range: number): void
  shatterPotion(cell: number, typeId: string): void
  /** `Char.Property` list, used by StormCloud's FIERY damage branch. */
  charProperties(target: CharState): readonly string[]
  /** `Heap.freeze()` on the cell, if a plain heap sits there. */
  freezeHeap(cell: number): void
  /** `Statistics.questScores[slot] += delta` (StenchGas fetid-rat penalty). */
  addQuestScore(slot: 0 | 1 | 2 | 3 | 4, delta: number): void
  /** `Actor.findChar(cell)` for `SacrificialFire.evolve` Marked neighbours. */
  charAt(cell: number): Mutable<CharState> | null
  /** `Buff.prolong(Marked, 2)`; true when Marked was absent before the call. */
  markSacrificial(target: Mutable<CharState>): boolean
  /** `CellEmitter.get(cell).burst(SacrificialParticle.FACTORY, count)`. */
  burstSacrificial(cells: readonly number[], count: number): void
  /** `Level.mobCount()`: enemy spawning weight, MINIBOSS excluded. */
  sacrificialMobCount(): number
  /** `HallowedTerrain.evolve()`; the module owns the per-kind rules. */
  evolveHallowedTerrain?(hazard: Mutable<HazardState>): Mutable<HazardState> | null
  /** `Level.spawnMob(4)` for `SacrificialFire.bonusSpawns`. */
  spawnFloorMob(distanceLimit: number): boolean
}

/**
 * Seed a hazard. Gas/freezing callers pass per-cell volume/intensity; webs and
 * electricity stay turn-based. Old gas saves may omit intensity and keep the
 * turn counter, which `tickHazards` still accepts.
 *
 * `strength` is `CorrosiveGas.setStrength` only: it is blob-wide, so it is
 * raised (never lowered) when another source seeds the same gas. Other hazard
 * kinds leave it undefined.
 */
export function addHazard(ctx: FireContext, kind: HazardKind, cells: readonly number[], turns: number, intensity?: readonly number[], strength?: number, source?: string): void {
  const map = ctx.map() as Mutable<MapState>
  const hazards = [...(map.hazards ?? [])]
  const sourceValues = new Map<number, number>()
  if (intensity !== undefined) cells.forEach((cell, index) => sourceValues.set(cell, intensity[index] ?? 0))
  const unique = [...new Set(cells)].filter(cell => cell >= 0 && cell < map.terrain.length && map.passable[cell])
  const values = intensity === undefined ? undefined : unique.map(cell => Math.max(1, Math.floor(sourceValues.get(cell) ?? 0)))
  const volumeKind = kind === 'toxic-gas' || kind === 'paralytic-gas' || kind === 'confusion-gas' || kind === 'corrosive-gas' || kind === 'freezing' || kind === 'smoke-screen' || kind === 'regrowth' || kind === 'storm-cloud' || kind === 'hallowed-terrain'
  if (unique.length > 0) {
    // Upstream blobs are keyed by class: seeding the same gas again adds volume
    // to the existing blob instead of creating a second, double-damaging blob.
    const existing = volumeKind && values !== undefined
      ? hazards.find(entry => entry.kind === kind && entry.levelId === map.id && entry.intensity !== undefined)
      : undefined
    if (existing) {
      const merged = new Map<number, number>()
      existing.cells.forEach((cell, index) => merged.set(cell, existing.intensity?.[index] ?? 1))
      unique.forEach((cell, index) => merged.set(cell, (merged.get(cell) ?? 0) + (values![index] ?? 1)))
      existing.cells = [...merged.keys()]
      existing.intensity = [...merged.values()]
      existing.turns = Math.max(existing.turns, turns)
      existing.lastTick = Math.max(existing.lastTick, Math.floor(ctx.w.scheduler.now))
      if (strength !== undefined && Math.floor(strength) > (existing.strength ?? 0)) {
        existing.strength = Math.max(existing.strength ?? 0, Math.floor(strength))
        if (source !== undefined) existing.corrosiveSource = source
      } else if (strength !== undefined) existing.strength = Math.max(existing.strength ?? 0, Math.floor(strength))
    } else {
      hazards.push({
        id: ctx.w.scheduler.nextActorId++, kind, levelId: map.id, cells: unique, turns,
        lastTick: Math.floor(ctx.w.scheduler.now),
        ...(strength === undefined ? {} : { strength: Math.max(0, Math.floor(strength)) }),
        ...(source === undefined ? {} : { corrosiveSource: source }),
        ...(values === undefined ? {} : { intensity: values }),
      })
    }
  }
  map.hazards = hazards
}

function purityImmune(actor: Mutable<CharState>): boolean {
  return actor.kind === 'hero' && ((actor as Mutable<CharState> & { purityTurns?: number }).purityTurns ?? 0) > 0
}

/**
 * `Level.setCellToWater(true, cell)`: empty/grass/embers/empty-special/deco
 * become WATER, and an active trap terrain is replaced by water and removed
 * from `Level.traps`. Custom tilemaps (VaultLevel et al.) do not exist in this
 * port, so every eligible cell is allowed.
 */
export function setCellToWater(ctx: FireContext, cell: number): boolean {
  const map = ctx.map()
  const terrain = map.terrain[cell]
  const waterable = terrain === Terrain.EMPTY || terrain === Terrain.GRASS
    || terrain === Terrain.EMBERS || terrain === Terrain.EMPTY_SP
    || terrain === Terrain.HIGH_GRASS || terrain === Terrain.FURROWED_GRASS
    || terrain === Terrain.EMPTY_DECO
  const trap = terrain === Terrain.SECRET_TRAP || terrain === Terrain.TRAP || terrain === Terrain.INACTIVE_TRAP
  if (!waterable && !trap) return false
  ctx.setTerrain(cell, Terrain.WATER)
  if (trap) {
    const component = (map.components as readonly { readonly typeId: string; readonly data: Record<string, unknown> }[])
      .find(entry => entry.typeId === 'engine:traps')
    if (component && Array.isArray(component.data.traps)) {
      ;(component.data as { traps: readonly { readonly cell?: unknown }[] }).traps =
        (component.data.traps as readonly { readonly cell?: unknown }[]).filter(entry => Number(entry.cell) !== cell)
    }
  }
  return true
}

/** PotionOfCleansing.Cleanse blocks negative buffs, including direct Paralysis. */
function cleanseProtected(actor: Mutable<CharState>): boolean {
  return (actor.cleanseTurns ?? 0) > 0
}

/** `Chill` caps at 10 turns; Freezing tops it up each tick (5 in water). */
function prolongChill(ctx: FireContext, actor: Mutable<CharState>, turns: number): void {
  const buff = ctx.w.actors.find(entry => entry.active && entry.typeId === 'buff:chill' && entry.components[0]?.data.targetId === actor.id)
  if (buff) {
    const current = Number(buff.components[0]!.data.left ?? 0)
    const next = Math.min(10, current + Math.max(1, turns))
    if (next >= 10) { ctx.addBuff(actor, 'frost', 10); return }
    buff.components[0]!.data.left = next
    return
  }
  const next = Math.min(10, Math.max(1, turns))
  if (next >= 10) ctx.addBuff(actor, 'frost', 10)
  else ctx.addBuff(actor, 'chill', next)
}

function activeBuffsOf(ctx: FireContext, typeId: string, targetId: number): Mutable<ActorState>[] {
  return ctx.w.actors.filter(entry => entry.active && entry.typeId === typeId && entry.components[0]?.data.targetId === targetId) as Mutable<ActorState>[]
}

/** `Buff.detach`/`clear` for every listed cell of one hazard kind. */
function clearHazardKindCells(hazards: Mutable<HazardState>[], kind: HazardKind, cells: readonly number[]): void {
  if (cells.length === 0) return
  const remove = new Set(cells)
  for (const other of hazards) {
    if (other.kind !== kind || other.intensity === undefined) continue
    const keptCells: number[] = []
    const keptValues: number[] = []
    other.cells.forEach((cell, index) => {
      if (remove.has(cell)) return
      keptCells.push(cell)
      keptValues.push(other.intensity?.[index] ?? 1)
    })
    other.cells = keptCells
    other.intensity = keptValues
  }
}

function removeHazardCell(hazard: Mutable<HazardState>, cell: number): void {
  if (!hazard.cells.includes(cell)) return
  const keptCells: number[] = []
  const keptValues: number[] = []
  hazard.cells.forEach((candidate, index) => {
    if (candidate === cell) return
    keptCells.push(candidate)
    if (hazard.intensity !== undefined) keptValues.push(hazard.intensity[index] ?? 1)
  })
  hazard.cells = keptCells
  if (hazard.intensity !== undefined) hazard.intensity = keptValues
}

/** `Fire.volumeAt(cell, Fire.class)`: this cell's fire intensity, 0 when it is not burning. */
export function fireVolumeAt(map: MapState, cell: number): number {
  const hazard = (map.hazards ?? []).find(entry => entry.kind === 'fire')
  if (!hazard) return 0
  const index = hazard.cells.indexOf(cell)
  return index < 0 ? 0 : Number(hazard.intensity?.[index] ?? 0)
}

/** `fire.clear(cell)` for one cell, as `WandOfFireblast.onHit` clears its 3x3. */
export function clearFireCell(ctx: FireContext, cell: number): void {
  const map = ctx.map() as Mutable<MapState>
  const hazards = [...(map.hazards ?? [])] as Mutable<HazardState>[]
  const index = hazards.findIndex(entry => entry.kind === 'fire')
  if (index < 0) return
  removeHazardCell(hazards[index]!, cell)
  if (hazards[index]!.cells.length === 0) hazards.splice(index, 1)
  map.hazards = hazards
}

function hasFireAt(ctx: FireContext, cell: number): boolean {
  return (ctx.map().hazards ?? []).some(hazard => hazard.kind === 'fire' && hazard.cells.includes(cell) && (hazard.intensity?.[hazard.cells.indexOf(cell)] ?? 0) > 0)
}

/**
 * `Freezing.freeze(cell)`: extend an existing Frost, otherwise add the water/land
 * Chill amount capped by `Chill.DURATION - cooldown`, then convert a capped
 * Chill into Frost. Heap freezing is a documented gap (see content-items).
 */
function freezeCell(ctx: FireContext, cell: number): void {
  const actor = [ctx.w.hero, ...ctx.w.mobs].find(entry => entry.active && entry.hp > 0 && entry.levelId === ctx.w.currentLevelId && entry.pos === cell)
  // `BlobImmunity` includes Blizzard (piranhas keep it while Freezing stays effective).
  if (actor && piranhaImmuneToHazard(actor.typeId, 'blizzard')) return
  if (actor) {
    const frost = activeBuffsOf(ctx, 'buff:frost', actor.id)[0]
    if (frost) {
      frost.components[0]!.data.left = Number(frost.components[0]!.data.left ?? 0) + 2
      return
    }
    const chill = activeBuffsOf(ctx, 'buff:chill', actor.id)[0]
    let turnsToAdd = ctx.map().water[cell] ? 5 : 3
    if (chill) turnsToAdd = Math.min(turnsToAdd, 10 - Number(chill.components[0]!.data.left ?? 0))
    if (turnsToAdd > 0) {
      if (chill) chill.components[0]!.data.left = Number(chill.components[0]!.data.left ?? 0) + turnsToAdd
      else ctx.addBuff(actor, 'chill', turnsToAdd)
    }
    const after = activeBuffsOf(ctx, 'buff:chill', actor.id)[0]
    if (after && Number(after.components[0]!.data.left ?? 0) >= 10) ctx.addBuff(actor, 'frost', 10)
  }
  // `Freezing.freeze`: heap.freeze() after the character Chill/Frost rules.
  ctx.freezeHeap(cell)
}

/** `Freezing.freeze(cell)` adapter for callers outside the fire module. */
export function freezeCellAtImpl(this: { fireContext(): FireContext }, cell: number): void {
  freezeCell(this.fireContext(), cell)
}

/**
 * `Blizzard.evolve` and `Inferno.evolve`. Both first run `Blob.evolve` (the
 * ported `evolveGas`), clear Fire/Freezing on their pre-evolve cells, and clear
 * each other on shared cells. Blizzard then freezes its cells twice; Inferno
 * burns characters/heaps, destroys flammable terrain, and seeds Fire 4 on
 * flammable orthogonal neighbours outside the blob.
 */
function tickBrewBlob(ctx: FireContext, hazards: Mutable<HazardState>[], hazard: Mutable<HazardState>): Mutable<HazardState> | null {
  const map = ctx.map()
  const width = map.width
  const previous = [...hazard.cells]
  const previousSet = new Set(previous)
  clearHazardKindCells(hazards, 'fire', previous)
  clearHazardKindCells(hazards, 'freezing', previous)
  const blocked = new Set<number>()
  if (hazard.kind === 'blizzard') {
    const inferno = hazards.find(entry => entry !== hazard && entry.kind === 'inferno' && entry.intensity !== undefined)
    if (inferno) {
      for (const cell of previous) {
        if (!inferno.cells.includes(cell)) continue
        blocked.add(cell)
        removeHazardCell(inferno, cell)
      }
    }
    for (const cell of previous) {
      if (blocked.has(cell)) continue
      freezeCell(ctx, cell)
      freezeCell(ctx, cell)
    }
  } else {
    const blizzard = hazards.find(entry => entry !== hazard && entry.kind === 'blizzard' && entry.intensity !== undefined)
    if (blizzard) {
      for (const cell of previous) {
        if (!blizzard.cells.includes(cell)) continue
        blocked.add(cell)
        removeHazardCell(blizzard, cell)
      }
    }
    for (const cell of previous) {
      if (blocked.has(cell)) continue
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (actor.active && actor.hp > 0 && actor.levelId === ctx.w.currentLevelId && actor.pos === cell) ctx.addBuff(actor, 'burning', 8)
      }
      burnHeap(ctx, cell)
      if ((terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0) destroyTerrain(ctx, cell, 'fire-destroy')
    }
    const seeds: { cell: number; intensity: number }[] = []
    for (const cell of previous) {
      for (const offset of [-1, 1, -width, width]) {
        const neighbour = cell + offset
        if (neighbour < 0 || neighbour >= map.terrain.length || previousSet.has(neighbour)) continue
        if ((terrainFlags(map.terrain[neighbour] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) === 0) continue
        if (hasFireAt(ctx, neighbour)) continue
        if (!seeds.some(seed => seed.cell === neighbour)) seeds.push({ cell: neighbour, intensity: 4 })
      }
    }
    if (seeds.length > 0) igniteFire(ctx, seeds)
  }
  const evolved = evolveGas(ctx, hazard)
  if (!evolved) return null
  if (blocked.size === 0) return evolved
  const cells: number[] = []
  const intensity: number[] = []
  evolved.cells.forEach((cell, index) => {
    if (blocked.has(cell)) return
    cells.push(cell)
    intensity.push(evolved.intensity?.[index] ?? 1)
  })
  return cells.length > 0 ? { ...evolved, cells, intensity } : null
}

export function tickHazards(ctx: FireContext): void {
  const now = Math.floor(ctx.w.scheduler.now)
  const map = ctx.map() as Mutable<MapState>
  let hazards = [...(map.hazards ?? [])] as Mutable<HazardState>[]
  let changed = false
  for (let i = 0; i < hazards.length; i++) {
    const hazard = hazards[i]!
    if (now <= hazard.lastTick) continue
    const volumeGas = hazard.intensity !== undefined && (hazard.kind === 'toxic-gas' || hazard.kind === 'paralytic-gas' || hazard.kind === 'confusion-gas' || hazard.kind === 'corrosive-gas' || hazard.kind === 'smoke-screen')
    if (hazard.kind === 'hallowed-terrain') {
      // `HallowedTerrain.evolve()`: grass growth, Fire clearing, 1-point ally
      // heal/shield and Cripple on grounded enemies, then lose one volume.
      const evolved = ctx.evolveHallowedTerrain ? ctx.evolveHallowedTerrain(hazard) : null
      if (!evolved) { hazards.splice(i, 1); i--; changed = true; continue }
      hazards[i] = { ...evolved, lastTick: now }
      changed = true
      continue
    }
    if (hazard.kind === 'electricity') {
      if (hazard.intensity !== undefined) {
        // `Electricity.evolve`: spread the current power through water first,
        // then shock/paralyse and decrement every live cell. `cur[cell] % 2 == 1`
        // rolls round(Random.Float(2 + scalingDepth/5)); the Paralysis buff is
        // represented by the ported remaining-turn counter.
        const live = new Map<number, number>()
        hazard.cells.forEach((cell, index) => live.set(cell, Math.max(live.get(cell) ?? 0, hazard.intensity?.[index] ?? 0)))
        const spread = (cell: number, power: number): void => {
          if (cell < 0 || cell >= map.terrain.length) return
          if ((live.get(cell) ?? 0) < power) live.set(cell, power)
          for (const offset of [-1, 1, -map.width, map.width]) {
            const next = cell + offset
            if (next < 0 || next >= map.terrain.length || !map.water[next]) continue
            if ((live.get(next) ?? 0) < power) spread(next, power)
          }
        }
        for (const [cell, power] of [...live.entries()]) spread(cell, power)
        for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
          if (!actor.active || actor.hp <= 0 || !live.has(actor.pos) || purityImmune(actor)) continue
          if (actor.typeId === 'mob:shock-elemental' || actor.typeId === 'mob:pylon' || actor.typeId === 'mob:dm300') continue
          const power = live.get(actor.pos) ?? 0
          if (power <= 0) continue
          if (actor.paralysed <= 0 && !cleanseProtected(actor)) {
            ;(actor as unknown as { paralysed: number }).paralysed = Math.max(actor.paralysed, power)
            ctx.emit('buff', actor, null, { action: 'paralysis', turns: actor.paralysed }, actor.pos, actor.pos)
          }
          if (power % 2 === 1) ctx.damage(actor, Math.round(ctx.random.Float(2 + map.depth / 5)), null, 'blob:electricity')
        }
        const nextCells: number[] = []
        const nextValues: number[] = []
        for (const [cell, power] of live) {
          if (power - 1 > 0) { nextCells.push(cell); nextValues.push(power - 1) }
        }
        if (nextCells.length === 0) { hazards.splice(i, 1); i--; changed = true; continue }
        hazards[i] = { ...hazard, cells: nextCells, intensity: nextValues, lastTick: now }
        changed = true
        continue
      }
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (!actor.active || actor.hp <= 0 || !hazard.cells.includes(actor.pos) || purityImmune(actor)) continue
        if (actor.typeId === 'mob:shock-elemental' || actor.typeId === 'mob:pylon' || actor.typeId === 'mob:dm300') continue
        ctx.damage(actor, 2 + Math.floor(map.depth / 5), null, 'blob:electricity')
        if (!cleanseProtected(actor)) (actor as unknown as { paralysed: number }).paralysed = Math.max(actor.paralysed, 2)
      }
    } else if (hazard.kind === 'vault-flame') {
      // `VaultFlameTraps`: evolve applies burning to occupied cells, then the
      // per-cell cooldown loop seeds the next flame burst.
      const cells = hazard.cells
      const volume = [...(hazard.intensity ?? cells.map(() => 0))]
      const cooldowns = [...(hazard.vaultFlameCooldowns ?? cells.map(() => 0))]
      const after = [...(hazard.vaultFlameAfter ?? cells.map(() => -1))]
      const triggers = [...(hazard.vaultFlameTriggers ?? cells.map(() => 0))]
      for (let index = 0; index < cells.length; index++) {
        const cell = cells[index]!
        const actor = ctx.w.hero.pos === cell && ctx.w.hero.active
          ? ctx.w.hero
          : ctx.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === map.id && entry.pos === cell) ?? null
        if ((volume[index] ?? 0) > 0 && actor) {
          if (actor.id === ctx.w.hero.id && !consumeVaultHazardFreebieImpl.call(ctx as never)) ctx.addQuestScore(3, -100)
          if (!ctx.charProperties(actor).includes('FIRE')) ctx.addBuff(actor, 'burning', 4)
          burnHeap(ctx, cell)
          const plants = map.plants
          if (plants?.some(plant => plant.pos === cell)) {
            ;(map as Mutable<MapState>).plants = plants.filter(plant => plant.pos !== cell)
          }
        }
        if ((volume[index] ?? 0) > 0) volume[index] = volume[index]! - 1
        if ((after[index] ?? -1) > -1) {
          if ((cooldowns[index] ?? 0) <= 0) cooldowns[index] = after[index]!
          cooldowns[index] = cooldowns[index]! - 1
          if ((cooldowns[index] ?? 0) <= 0) volume[index] = (volume[index] ?? 0) + (triggers[index] ?? 0)
        }
      }
      hazards[i] = {
        ...hazard, intensity: volume, vaultFlameCooldowns: cooldowns,
        vaultFlameAfter: after, vaultFlameTriggers: triggers, lastTick: now,
      }
      changed = true
      continue
    } else if (hazard.kind === 'blizzard' || hazard.kind === 'inferno') {
      const evolved = tickBrewBlob(ctx, hazards, hazard)
      if (evolved === null) { hazards.splice(i, 1); i-- } else hazards[i] = evolved
      changed = true
      continue
    } else if (hazard.kind === 'paralytic-gas') {
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (actor.active && actor.hp > 0 && hazard.cells.includes(actor.pos) && !purityImmune(actor) && !cleanseProtected(actor)
          && !piranhaImmuneToHazard(actor.typeId, hazard.kind)) {
          ;(actor as unknown as { paralysed: number }).paralysed = Math.max(actor.paralysed, 10)
        }
      }
    } else if (hazard.kind === 'toxic-gas') {
      const damage = 1 + Math.floor(map.depth / 5)
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (!actor.active || actor.hp <= 0 || !hazard.cells.includes(actor.pos) || purityImmune(actor)) continue
        if (piranhaImmuneToHazard(actor.typeId, hazard.kind)) continue
        // `PrismaticImage.immunities` includes ToxicGas.
        if (actor.typeId === 'mob:prismatic-image') continue
        // `ToxicImbue` immunity to ToxicGas (ElixirOfToxicEssence).
        if (ctx.w.actors.some(entry => entry.active && entry.typeId === 'buff:toxic-imbue' && entry.components[0]?.data.targetId === actor.id)) continue
        ctx.damage(actor, damage, null, 'blob:toxic-gas')
      }
    } else if (hazard.kind === 'confusion-gas') {
      // `ConfusionGas.evolve`: every character standing in gas is
      // `Buff.prolong(ch, Vertigo.class, 2)`; mobs use the same redirect in
      // `mobTravel`.
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (actor.active && actor.hp > 0 && hazard.cells.includes(actor.pos) && !purityImmune(actor)
          && !piranhaImmuneToHazard(actor.typeId, hazard.kind)) ctx.addBuff(actor, 'vertigo', 2)
      }
    } else if (hazard.kind === 'corrosive-gas') {
      // `CorrosiveGas.evolve` first runs `Blob.evolve` (which computes the next
      // volume), and only then applies `Corrosion.set(2f, strength)` to the
      // characters in the PRE-evolve `cur` cells. It also skips the application
      // entirely when the new volume is 0 (the blob is dying this tick).
      const evolved = evolveGas(ctx, hazard)
      if (evolved !== null) {
        const strength = Number.isFinite(hazard.strength) ? Math.max(0, Math.floor(hazard.strength!)) : 0
        for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
          if (!actor.active || actor.hp <= 0 || !hazard.cells.includes(actor.pos)) continue
          if (piranhaImmuneToHazard(actor.typeId, hazard.kind)) continue
          ctx.applyCorrosion(actor, 2, strength, hazard.corrosiveSource ?? null)
        }
        hazards[i] = evolved
      } else {
        hazards.splice(i, 1)
        i--
      }
      changed = true
      continue
    } else if (hazard.kind === 'freezing') {
      const previousCells = [...hazard.cells]
      const values = hazard.intensity ?? hazard.cells.map(() => 1)
      const nextCells: number[] = []
      const nextValues: number[] = []
      hazard.cells.forEach((cell, index) => {
        const volume = (values[index] ?? 1) - 1
        if (volume <= 0) return
        nextCells.push(cell); nextValues.push(volume)
      })
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (!actor.active || actor.hp <= 0 || !hazard.cells.includes(actor.pos) || purityImmune(actor)) continue
        prolongChill(ctx, actor, map.water[actor.pos] ? 5 : 3)
      }
      // `Freezing.evolve` freezes the heaps on its previous cells.
      for (const cell of previousCells) ctx.freezeHeap(cell)
      // `Freezing.evolve`: a freezing cell extinguishes Fire on that cell.
      const frozen = new Set(hazard.cells)
      const fireIndex = hazards.findIndex(entry => entry.kind === 'fire')
      if (fireIndex >= 0) {
        const fire = hazards[fireIndex]!
        const cells = fire.cells.filter(cell => !frozen.has(cell))
        const intensity = (fire.intensity ?? []).filter((_, index) => !frozen.has(fire.cells[index]!))
        if (cells.length === 0) { hazards.splice(fireIndex, 1); if (fireIndex < i) i--; }
        else hazards[fireIndex] = { ...fire, cells, intensity }
        changed = true
      }
      if (nextCells.length === 0) { hazards.splice(i, 1); i--; changed = true; continue }
      hazards[i] = { ...hazard, cells: nextCells, intensity: nextValues, lastTick: now }
      changed = true
      continue
    } else if (hazard.kind === 'regrowth') {
      // `Regrowth.evolve`: `Blob.evolve()` first (so `cur` is the next volume and
      // `off` the previous one), then empty/embers/deco cells become grass (high
      // grass when the next volume is >9 and no character stands there), grass
      // can overgrow to high grass, and characters with previous volume >1 get
      // Rooted for one tick. `isImmune(Regrowth.class)` mobs are not modeled.
      const previousCells = [...hazard.cells]
      const previousValues = hazard.intensity === undefined ? previousCells.map(() => 1) : [...hazard.intensity]
      const evolved = evolveGas(ctx, hazard)
      // `Regrowth.evolve` only applies its terrain/Roots effects when the new
      // volume is still positive (`if (volume > 0)` after `super.evolve()`).
      if (evolved) {
        const nextVolume = new Map<number, number>()
        evolved.cells.forEach((cell, index) => nextVolume.set(cell, evolved.intensity?.[index] ?? 0))
        for (let index = 0; index < previousCells.length; index++) {
          const cell = previousCells[index]!
          if ((previousValues[index] ?? 0) <= 0) continue
          const character = [ctx.w.hero, ...ctx.w.mobs]
            .find(actor => actor.active && actor.hp > 0 && actor.levelId === ctx.w.currentLevelId && actor.pos === cell) ?? null
          const current = map.terrain[cell] ?? Terrain.WALL
          const volume = nextVolume.get(cell) ?? 0
          let changedTerrain: number | null = null
          if (current === Terrain.EMPTY || current === Terrain.EMBERS || current === Terrain.EMPTY_DECO) {
            changedTerrain = volume > 9 && !character ? Terrain.HIGH_GRASS : Terrain.GRASS
          } else if ((current === Terrain.GRASS || current === Terrain.FURROWED_GRASS)
            && volume > 9 && !character && !(map.plants ?? []).some(plant => plant.pos === cell)) {
            changedTerrain = Terrain.HIGH_GRASS
          }
          if (changedTerrain !== null && changedTerrain !== current) ctx.setTerrain(cell, changedTerrain)
          if (character && !character.flying && (previousValues[index] ?? 0) > 1
            && !piranhaImmuneToHazard(character.typeId, hazard.kind)) {
            const target = character as Mutable<CharState>
            target.rooted = true
            target.rootedTurns = (target.rootedTurns ?? 0) + 1
            ctx.emit('buff', target, null, { action: 'roots', turns: target.rootedTurns }, target.pos, target.pos)
          }
        }
        hazards[i] = evolved
      } else {
        hazards.splice(i, 1)
        i--
      }
      changed = true
      continue
    } else if (hazard.kind === 'stench-gas') {
      // `StenchGas.evolve`: volume decays like other gases, and every character
      // inside is paralysed for `Paralysis.DURATION / 5` each tick. A fetid rat
      // on the floor costs the hero quest score slot 0 when it gets paralysed.
      const values = hazard.intensity ?? hazard.cells.map(() => 1)
      const nextCells: number[] = []
      const nextValues: number[] = []
      hazard.cells.forEach((cell, index) => {
        const volume = (values[index] ?? 1) - 1
        if (volume <= 0) return
        nextCells.push(cell); nextValues.push(volume)
      })
      const fetidRatPresent = ctx.w.mobs.some(mob => mob.active && mob.levelId === ctx.w.currentLevelId && mob.typeId === 'mob:fetid-rat')
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (!actor.active || actor.hp <= 0 || !hazard.cells.includes(actor.pos)) continue
        if (actor.typeId === 'mob:fetid-rat') continue
        if (piranhaImmuneToHazard(actor.typeId, hazard.kind)) continue
        if (actor.id === ctx.w.hero.id && actor.paralysed <= 0 && fetidRatPresent) ctx.addQuestScore(0, -100)
        actor.paralysed = Math.max(actor.paralysed, Math.trunc(10 / 5))
      }
      if (nextCells.length === 0) { hazards.splice(i, 1); i--; changed = true; continue }
      hazards[i] = { ...hazard, cells: nextCells, intensity: nextValues, lastTick: now }
      changed = true
      continue
    } else if (hazard.kind === 'storm-cloud') {
      // `StormCloud.evolve` runs `Blob.evolve()` first, then applies its water,
      // Fire-clear and FIERY-damage effects to the PRE-evolve `cur` cells.
      const stormCells = [...hazard.cells]
      for (const cell of stormCells) setCellToWater(ctx, cell)
      for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
        if (!actor.active || actor.hp <= 0 || !stormCells.includes(actor.pos) || purityImmune(actor)) continue
        if (!ctx.charProperties(actor).some(property => property === 'FIRE' || property === 'FIERY')) continue
        ctx.damage(actor, 1 + Math.floor(map.depth / 5), null)
      }
      const fireIndex = hazards.findIndex(entry => entry.kind === 'fire')
      if (fireIndex >= 0) {
        const fire = hazards[fireIndex]!
        const cells = fire.cells.filter(cell => !stormCells.includes(cell))
        const intensity = (fire.intensity ?? []).filter((_, index) => !stormCells.includes(fire.cells[index]!))
        if (cells.length === 0) { hazards.splice(fireIndex, 1); if (fireIndex < i) i--; }
        else hazards[fireIndex] = { ...fire, cells, intensity }
      }
      const evolved = evolveGas(ctx, hazard)
      if (evolved === null) { hazards.splice(i, 1); i-- }
      else hazards[i] = evolved
      changed = true
      continue
    } else if (hazard.kind === 'sacrificial-fire') {
      // `SacrificialFire.evolve`: static volume, Marked neighbours, bonus spawns.
      tickSacrificialFire({
        width: map.width,
        cellCount: map.terrain.length,
        visited: map.visited,
        heroFov: map.heroFov,
        charAt: cell => ctx.charAt(cell),
        mark: target => ctx.markSacrificial(target),
        burst: (cells, count) => ctx.burstSacrificial(cells, count),
        mobCount: () => ctx.sacrificialMobCount(),
        spawnMob: limit => ctx.spawnFloorMob(limit),
      }, hazard)
      hazards[i] = { ...hazard, lastTick: now }
      changed = true
      continue
    } else if (hazard.kind === 'fire') {
      const evolved = evolveFire(ctx, hazard)
      if (!evolved) { hazards.splice(i, 1); i--; changed = true; continue }
      hazards[i] = evolved; changed = true; continue
    }
    if (volumeGas) {
      const evolved = evolveGas(ctx, hazard)
      if (!evolved) { hazards.splice(i, 1); i--; changed = true; continue }
      hazards[i] = evolved; changed = true; continue
    }
    const turns = hazard.turns - 1
    if (turns <= 0) { hazards.splice(i, 1); i--; changed = true }
    else { hazards[i] = { ...hazard, turns, lastTick: now }; changed = true }
  }
  if (changed) map.hazards = hazards
}

/**
 * Upstream `Fire.evolve()`: burning cells lose one intensity per turn; a cell
 * whose fire expires destroys flamable terrain (`Level.destroy`), and flamable
 * 4-neighbours of a burning cell ignite at intensity 4. Chars standing in fire
 * catch the Burning buff. Heap/plant burning is not implemented (see docs).
 */
function evolveFire(ctx: FireContext, hazard: Mutable<HazardState>): Mutable<HazardState> | null {
  const map = ctx.map()
  const now = Math.floor(ctx.w.scheduler.now)
  const cells = [...hazard.cells]
  const intensity = [...(hazard.intensity ?? [])]
  const width = map.width
  const nextCells: number[] = []
  const nextIntensity: number[] = []
  const nextIndex = new Set<number>()
  const push = (cell: number, value: number): void => {
    if (nextIndex.has(cell)) return
    nextIndex.add(cell); nextCells.push(cell); nextIntensity.push(value)
  }
  for (let index = 0; index < cells.length; index++) {
    const cell = cells[index]!
    for (const actor of [ctx.w.hero, ...ctx.w.mobs]) {
      if (actor.active && actor.hp > 0 && actor.levelId === ctx.w.currentLevelId && actor.pos === cell && !purityImmune(actor)) ctx.addBuff(actor, 'burning', 6)
    }
    burnHeap(ctx, cell)
    const remaining = (intensity[index] ?? 1) - 1
    if (remaining > 0) push(cell, remaining)
    else if ((terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0) burnTerrain(ctx, cell)
  }
  for (const cell of cells) {
    for (const neighbour of [cell - 1, cell + 1, cell - width, cell + width]) {
      if (neighbour < 0 || neighbour >= map.terrain.length) continue
      if (cells.includes(neighbour)) continue
      if ((terrainFlags(map.terrain[neighbour] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) === 0) continue
      push(neighbour, 4)
    }
  }
  if (nextCells.length === 0) return null
  const turns = hazard.turns - 1
  if (turns <= 0) return null
  return { ...hazard, cells: nextCells, intensity: nextIntensity, turns, lastTick: now }
}

/**
 * Upstream `Blob.evolve()` for gas volume: each non-solid cell averages itself
 * and its non-solid 4-neighbours, then loses one unit. Gas expands one cell per
 * turn and disappears only when no cell has volume left, instead of a fixed
 * turn count. `cur` is the pre-evolve map, matching the upstream double buffer.
 */
function evolveGas(ctx: FireContext, hazard: Mutable<HazardState>): Mutable<HazardState> | null {
  const map = ctx.map()
  const now = Math.floor(ctx.w.scheduler.now)
  const width = map.width
  const current = new Map<number, number>()
  hazard.cells.forEach((cell, index) => current.set(cell, hazard.intensity?.[index] ?? 0))
  if (current.size === 0) return null
  let left = width, right = -1, top = map.height, bottom = -1
  for (const cell of current.keys()) {
    const x = cell % width, y = Math.floor(cell / width)
    left = Math.min(left, x); right = Math.max(right, x)
    top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  const nextCells: number[] = []
  const nextIntensity: number[] = []
  for (let y = top - 1; y <= bottom + 1; y++) {
    for (let x = left - 1; x <= right + 1; x++) {
      if (x < 0 || y < 0 || x >= width || y >= map.height) continue
      const cell = x + y * width
      if (map.solid[cell]) continue
      let sum = current.get(cell) ?? 0
      let count = 1
      for (const neighbour of [cell - 1, cell + 1, cell - width, cell + width]) {
        if (neighbour < 0 || neighbour >= map.terrain.length || map.solid[neighbour]) continue
        sum += current.get(neighbour) ?? 0
        count++
      }
      const value = sum >= count ? Math.floor(sum / count) - 1 : 0
      if (value > 0) { nextCells.push(cell); nextIntensity.push(value) }
    }
  }
  if (nextCells.length === 0) return null
  return { ...hazard, cells: nextCells, intensity: nextIntensity, lastTick: now }
}

/**
 * Upstream `Heap.burn()` for the ported item subset: non-unique scrolls burn
 * away, dewdrops evaporate, MysteryMeat becomes ChargrilledMeat, and bombs are
 * ignited by the fire (their fuse resolves on the next advance; upstream
 * explodes a destructive bomb inline and returns). Potions are untouched:
 * `Heap.burn` only branches on Scroll, Dewdrop, the two meats and Bomb.
 */
function burnHeap(ctx: FireContext, cell: number): void {
  const map = ctx.map() as Mutable<MapState>
  const heap = map.heaps.find(entry => entry.cell === cell)
  if (!heap || heap.type !== 'heap') return
  const burned: string[] = []
  const evaporated: string[] = []
  const cooked: string[] = []
  const kept: string[] = []
  for (const id of heap.itemIds) {
    const item = ctx.w.items.find(entry => entry.id === id)
    const definition = item ? ctx.dep.definitions.get(item.typeId) as ItemDefinition | undefined : undefined
    if (!item || !definition) { kept.push(id); continue }
    if (definition.category === 'scroll' && definition.unique === false) burned.push(id)
    else if (item.typeId === 'item:dewdrop') evaporated.push(id)
    else if (definition.category === 'bomb' && definition.bomb) {
      kept.push(id)
      ctx.igniteBomb(cell, id, definition.bomb.range)
    } else if (item.typeId === 'item:mystery-meat' || item.typeId === 'item:frozen-carpaccio') {
      // `Heap.burn`: MysteryMeat and FrozenCarpaccio both cook into ChargrilledMeat.
      const cow = item as Mutable<typeof item>
      cow.typeId = 'item:chargrilled-meat'
      for (const component of cow.components) if (component.typeId === 'content:food') component.data.energy = 150
      cooked.push(id)
    } else kept.push(id)
  }
  if (burned.length > 0) {
    ctx.w.items = ctx.w.items.filter(item => !burned.includes(item.id))
    ctx.emit('item', null, null, { action: 'burn', cell, itemIds: burned })
  }
  if (evaporated.length > 0) {
    ctx.w.items = ctx.w.items.filter(item => !evaporated.includes(item.id))
    // `Heap.evaporateFX` only runs inside the hero's field of view.
    if (ctx.map().heroFov[cell]) ctx.emit('item', null, null, { action: 'evaporate', cell, itemIds: evaporated })
  }
  if (cooked.length > 0) ctx.emit('item', null, null, { action: 'cook', cell, itemIds: cooked })
  ;(heap as Mutable<MapState['heaps'][number]>).itemIds = kept
  if (kept.length === 0) map.heaps = map.heaps.filter(entry => entry !== heap)
}

/** `Level.destroy` for a flamable/empty cell: becomes EMBERS. */
export function destroyTerrain(ctx: FireContext, cell: number, action: 'fire-destroy' | 'explosion-destroy' | 'disintegration-destroy'): void {
  const from = ctx.map().terrain[cell] ?? Terrain.WALL
  ctx.setTerrain(cell, Terrain.EMBERS)
  ctx.emit('terrain', ctx.w.hero, null, { action, cell, from }, cell, cell)
}

function burnTerrain(ctx: FireContext, cell: number): void {
  destroyTerrain(ctx, cell, 'fire-destroy')
}

/**
 * Upstream `Fire` absorption of the liquid-flame / fireblast ignitions.
 *
 * `Blob.seed` adds volume to an already burning cell; `add` mirrors that for
 * callers such as ElementalStrike's Blazing branch. The legacy max merge is
 * kept as the default because existing fire sources were tuned against it.
 */
export function igniteFire(ctx: FireContext, seeds: readonly { readonly cell: number; readonly intensity: number }[], add = false): void {
  const map = ctx.map() as Mutable<MapState>
  const hazards = [...(map.hazards ?? [])] as Mutable<HazardState>[]
  let fire = hazards.find(hazard => hazard.kind === 'fire') as Mutable<HazardState> | undefined
  if (!fire) {
    fire = {
      id: ctx.w.scheduler.nextActorId++, kind: 'fire', levelId: map.id,
      cells: [], intensity: [], turns: 200, lastTick: Math.floor(ctx.w.scheduler.now),
    }
    hazards.push(fire)
  }
  const cells = [...fire.cells]
  const intensity = [...(fire.intensity ?? [])]
  const index = new Map(cells.map((cell, position) => [cell, position]))
  for (const seed of seeds) {
    if (seed.cell < 0 || seed.cell >= map.terrain.length || seed.intensity <= 0) continue
    const position = index.get(seed.cell)
    if (position !== undefined) {
      intensity[position] = add
        ? (intensity[position] ?? 0) + seed.intensity
        : Math.max(intensity[position] ?? 1, seed.intensity)
    }
    else { index.set(seed.cell, cells.length); cells.push(seed.cell); intensity.push(seed.intensity) }
  }
  fire.cells = cells
  fire.intensity = intensity
  map.hazards = hazards
  if (cells.length > 0) ctx.emit('terrain', ctx.w.hero, null, { action: 'ignite', cells: [...new Set(cells)] }, null, null)
}
