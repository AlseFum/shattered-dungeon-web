import { GENERATOR_CATEGORIES } from './item-generator'
import type { MiningLayout } from './mining-generation'
import type { MiningFlags, MiningPopulation } from './mining-population'
import { GameRandom, type GameRandomState } from './random'
import { MineEntrance, MineSmallRoom } from './rooms/mining'
import { LevelGenerationError } from './rooms/painter'
import { LevelContext, withGenerationRandom, type GeneratedItemSpawn, type Room } from './rooms/room'
import { Terrain } from './terrain'

/** Already resolved Bones.get output, NOT raw prior-run loot or a bones store.
 * Provider owns daily/seed/depth/branch gates, artifact uniqueness, curse/level
 * transforms and reset. All supplied descriptor metadata is retained. This slice
 * reports heap haunted state only; Heap.drop stacking/order and its per-drop
 * setHauntedIfCursed cursedKnown mutation still require a real heap adapter. */
export type MiningBonesItem = Omit<GeneratedItemSpawn, 'cell' | 'source' | 'heapType'> & {
  readonly cursedKnown?: boolean
}
export interface MiningItemsOptions {
  /** Required explicit absence (null), resolved items, or Bones.get adapter.
   * Adapter receives the pushed Long-seeded stream, before cell selection.
   * No cross-run storage/eligibility or ItemState/heap stack merging is ported. */
  readonly bones: readonly MiningBonesItem[] | null | ((random: GameRandom) => readonly MiningBonesItem[] | null)
}
export interface MiningItemSpawn extends GeneratedItemSpawn {
  readonly cursedKnown?: boolean
  /** REMAINS heap's setHauntedIfCursed result, shared by its descriptors. */
  readonly haunted?: boolean
}
export interface MiningItems {
  readonly scope: 'postpopulation-normal-items'
  readonly map: number[]
  readonly flags: MiningFlags
  /** Room-painted items first, unchanged; source-order bones then food. */
  readonly items: readonly MiningItemSpawn[]
  readonly addedItems: readonly MiningItemSpawn[]
  /** randomRoom shuffles persist even across the isolated Bones stream. */
  readonly rooms: readonly Room[]
  readonly randomState: GameRandomState
}

const DESTROYING_TRAPS = new Set([
  'trap:burning', 'trap:blazing', 'trap:chilling', 'trap:frost',
  'trap:explosive', 'trap:disintegration', 'trap:pitfall',
])

export interface MiningDropContext {
  readonly level: LevelContext
  readonly flags: Pick<MiningFlags, 'passable' | 'solid'>
  /** Caller-owned mutable order; never pass layout.rooms directly. */
  readonly rooms: Room[]
  readonly heapCells: ReadonlySet<number>
  readonly mobCells: ReadonlySet<number>
}

/** MiningLevel.randomDropCell -> RegularLevel.randomDropCell(MineSmallRoom).
 * Source cap is already 100: return -1 on failure. Every attempt shuffles ALL
 * rooms and selects the FIRST matching instance, not a filtered random choice.
 * Plants, benign traps, trap.active/visible and entrance FOV are NOT exclusions.
 */
export function randomMiningDropCell(context: MiningDropContext, random: GameRandom): number {
  const { level, flags, rooms, heapCells, mobCells } = context
  const exit = level.transitions.find(transition => transition.type === 'regular-exit')?.cell ?? level.entrance()
  return withGenerationRandom(random, () => {
    for (let tries = 100; tries > 0; tries--) {
      random.shuffle(rooms)
      const room = rooms.find(candidate => candidate instanceof MineSmallRoom)
      if (!room) return -1
      if (room.isEntrance()) continue
      const cell = level.pointToCell(room.random())
      if (!flags.passable[cell] || flags.solid[cell] || cell === exit || heapCells.has(cell)
        || !room.canPlaceItem(level.cellToPoint(cell), level) || mobCells.has(cell)) continue
      const trap = level.traps.find(candidate => candidate.cell === cell)
      if (!trap || !DESTROYING_TRAPS.has(trap.typeId)) return cell
    }
    return -1
  })
}

/** Pinned MiningLevel.java#createItems, NORMAL crystal/gnoll only.
 * Continues population RNG: Long -> push -> Bones.get adapter -> optional cell,
 * grass + remains -> pop -> cell + grass -> defaults FOOD -> optional gnoll
 * second cell + grass + defaults FOOD. DARKNESS Torch is intentionally omitted
 * under the user's no-challenges scope; this is not a full Level.create port.
 *
 * Reuses the authoritative Generator FOOD table (Food/Pasty/MysteryMeat 4/1/0).
 * All three inherit Item.random(), returning this with ZERO random draws;
 * descriptor generation therefore needs exactly chances(defaultProbs), no item
 * factory or holiday/time lookup. Creating ItemGenerator here would incorrectly
 * run Dungeon.init's fullReset and consume RNG. Defaults never use/decrement a
 * deck, and no run generator state is needed for this FOOD-only path.
 *
 * Inputs, room graph, map, population flags and RNG are not mutated. This returns
 * descriptors, not ItemStates/MapState/actors; no dispatcher/engine registration.
 * Source's -1 drop cell would index invalid terrain; we explicitly throw a
 * generation error there, matching the existing loot requireDropCell safety
 * convention rather than manufacturing a fallback cell or partial result.
 */
export function createMiningItems(layout: MiningLayout, population: MiningPopulation, options: MiningItemsOptions): MiningItems {
  const entrance = layout.rooms.find((room): room is MineEntrance => room instanceof MineEntrance)
  if (layout.scope !== 'layout+paint' || population.scope !== 'postpaint-flags+ordinary-mobs'
    || !entrance || !['crystal', 'gnoll'].includes(entrance.questType) || layout.level.feeling !== 'none'
    || population.map.length !== layout.level.map.length) throw new RangeError('expected normal mining layout and its population')
  if (!options || !Object.hasOwn(options, 'bones')) throw new RangeError('explicit bones input or adapter required')
  const map = [...population.map]
  const flags = Object.fromEntries(Object.entries(population.flags).map(([name, values]) => [name, [...values]])) as unknown as MiningFlags
  // Preserve LevelContext methods, but placement predicates see the post-mob map.
  const level = Object.assign(Object.create(LevelContext.prototype) as LevelContext, layout.level, { map })
  const rooms = [...layout.rooms]
  const heapCells = new Set([...level.itemCells.keys(), ...level.items.map(item => item.cell)])
  const mobCells = new Set(population.mobs.map(mob => mob.cell))
  const random = GameRandom.fromState(population.randomState)
  const addedItems: MiningItemSpawn[] = []
  const dropCell = (): number => {
    const cell = randomMiningDropCell({ level, flags, rooms, heapCells, mobCells }, random)
    if (cell === -1) throw new LevelGenerationError('mining randomDropCell returned -1', 'createItems')
    if (map[cell] === Terrain.HIGH_GRASS || map[cell] === Terrain.FURROWED_GRASS) {
      map[cell] = Terrain.GRASS
      flags.losBlocking[cell] = false
    }
    return cell
  }
  random.pushGenerator(random.Long())
  try {
    const bones = typeof options.bones === 'function' ? options.bones(random) : options.bones
    // Empty but non-null is still a source get() result, and consumes placement.
    if (bones !== null) {
      if (!Array.isArray(bones)) throw new TypeError('bones adapter must return descriptors or null')
      const cell = dropCell()
      const haunted = bones.some(item => item.cursed === true)
      for (const item of bones) addedItems.push({
        ...item, cell, source: 'levels/MiningLevel.java#createItems:Bones.get', heapType: 'remains', haunted,
      })
      if (bones.length) heapCells.add(cell)
    }
  } finally { random.popGenerator() }
  const food = GENERATOR_CATEGORIES.FOOD
  for (let i = 0; i < (entrance.questType === 'gnoll' ? 2 : 1); i++) {
    const cell = dropCell()
    const entry = food.classes[random.chances(food.defaultProbs!)]!
    if (!entry.contentId) throw new Error('FOOD generator content id missing')
    addedItems.push({ typeId: entry.contentId, cell, quantity: 1, source: 'levels/MiningLevel.java#createItems:FOOD', heapType: 'heap' })
    heapCells.add(cell)
  }
  return { scope: 'postpopulation-normal-items', map, flags, items: [...level.items, ...addedItems], addedItems, rooms, randomState: random.exportState() }
}
