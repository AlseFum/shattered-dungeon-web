import { circle8, computeFov, distanceMap, neighbours9, UNREACHABLE } from './grid'
import { GameRandom, type GameRandomState } from './random'
import type { MiningLayout } from './mining-generation'
import { MineEntrance } from './rooms/mining'
import { LevelGenerationError } from './rooms/painter'
import { StandardRoom, withGenerationRandom, type GeneratedMobSpawn, type LevelContext } from './rooms/room'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'

/** Plain Level.buildFlagMaps + cleanWalls data; spelling follows pinned Level. */
export interface MiningFlags {
  passable: boolean[]
  losBlocking: boolean[]
  flamable: boolean[]
  secret: boolean[]
  solid: boolean[]
  avoid: boolean[]
  water: boolean[]
  pit: boolean[]
  openSpace: boolean[]
  discoverable: boolean[]
}

/** No actors are constructed. A future actor adapter must inject variant without another draw. */
export type MiningOrdinarySpawn = GeneratedMobSpawn & (
  | { readonly typeId: 'mob:crystal-wisp'; readonly spriteVariant: 'blue' | 'green' | 'red' }
  | { readonly typeId: 'mob:gnoll-guard' }
)

export interface MiningPopulationOptions {
  /** Safety deviation: source outer while is unbounded. Default 10000 room visits; exhaustion throws. */
  readonly maxRoomVisits?: number
  /** Explicit plant occupancy for the source plants.get check. Normal mining paint creates none. */
  readonly plantCells?: readonly number[]
}

export interface MiningPopulation {
  readonly scope: 'postpaint-flags+ordinary-mobs'
  /** New terrain array after trampling grass under ALL mobs, including room-painted mobs. */
  readonly map: number[]
  readonly flags: MiningFlags
  readonly ordinarySpawns: readonly MiningOrdinarySpawn[]
  /** Room-painted descriptors first, unchanged; ordinary descriptors appended in source order. */
  readonly mobs: readonly GeneratedMobSpawn[]
  readonly mobLimit: number
  readonly roomVisits: number
  /** Continuation of layout.randomState, same stack, with no push/pop or seed reset. */
  readonly randomState: GameRandomState
}

/**
 * Pinned Level.buildFlagMaps then cleanWalls, before createMobs. No blob hooks
 * are implemented here: nonempty hazards are explicitly rejected by the entry.
 * cleanWalls intentionally checks index bounds only (including source row wrap).
 */
export function buildMiningFlagMaps(level: Pick<LevelContext, 'width' | 'height' | 'map'>): MiningFlags {
  const { width, height, map } = level
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 3 || height < 3 || map.length !== width * height) {
    throw new RangeError('invalid mining grid')
  }
  const flags: MiningFlags = {
    passable: [], losBlocking: [], flamable: [], secret: [], solid: [], avoid: [], water: [], pit: [],
    openSpace: new Array<boolean>(map.length).fill(false), discoverable: [],
  }
  const bits = {
    passable: TerrainFlag.PASSABLE, losBlocking: TerrainFlag.LOS_BLOCKING, flamable: TerrainFlag.FLAMABLE,
    secret: TerrainFlag.SECRET, solid: TerrainFlag.SOLID, avoid: TerrainFlag.AVOID,
    water: TerrainFlag.LIQUID, pit: TerrainFlag.PIT,
  }
  for (let cell = 0; cell < map.length; cell++) {
    const terrain = terrainFlags(map[cell]!)
    for (const name of Object.keys(bits) as (keyof typeof bits)[]) flags[name].push((terrain & bits[name]) !== 0)
  }
  for (let cell = 0; cell < map.length; cell++) {
    if (cell < width || cell >= map.length - width || cell % width === 0 || cell % width === width - 1) {
      flags.passable[cell] = flags.avoid[cell] = false
      flags.losBlocking[cell] = flags.solid[cell] = true
    }
  }
  const circle = circle8(width)
  const around = neighbours9(width)
  for (let cell = 0; cell < map.length; cell++) {
    if (!flags.solid[cell]) {
      for (let j = 1; j < circle.length; j += 2) {
        if (flags.solid[cell + circle[j]!]) flags.openSpace[cell] = false
        else if (!flags.solid[cell + circle[(j + 1) % 8]!] && !flags.solid[cell + circle[(j + 2) % 8]!]) {
          flags.openSpace[cell] = true
          break
        }
      }
    }
    flags.discoverable[cell] = around.some(offset => {
      const n = cell + offset
      return n >= 0 && n < map.length && map[n] !== Terrain.WALL && map[n] !== Terrain.WALL_DECO
    })
  }
  return flags
}

/**
 * Independent normal CRYSTAL/GNOLL postpaint entry. Input is the unmodified
 * generateMiningLayout result; its level, cyclic room graph, mobs, encounters,
 * items, and RNG snapshot are never mutated. Quest is read from MineEntrance.
 *
 * Runs Level.buildFlagMaps/cleanWalls then inherited RegularLevel.createMobs:
 * limit = Regular - 1; weighted StandardRoom list in painter order, one shuffle;
 * entrance shadow radius 8 + distance-map limit 8; constructor BEFORE room
 * selection; 30 usable trials plus the source's discarded 31st position draw;
 * failed constructors reused across rooms, including failed secondary spawns;
 * secondary Int(4) only after primary success while more mobs remain.
 * Wisp constructor draws Int(3); Guard has no constructor RNG. Neither is LARGE,
 * so source's LARGE/openSpace predicate is inapplicable to these two types.
 *
 * Returns plain flags/map/spawns/RNG only. No dispatcher, branch/MapState,
 * createItems/Bones, respawner, or full-Level creation. Room encounter metadata
 * stays on the original layout and must accompany these results when assembled.
 * The bounded outer loop throws on exhaustion, never silently drops a mob.
 */
export function populateMiningLayout(layout: MiningLayout, options: MiningPopulationOptions = {}): MiningPopulation {
  const { level, rooms } = layout
  const entranceRoom = rooms.find((room): room is MineEntrance => room instanceof MineEntrance)
  if (layout.scope !== 'layout+paint' || !entranceRoom || level.depth < 11 || level.depth > 14 || level.feeling !== 'none') {
    throw new RangeError('expected a normal unmodified mining layout')
  }
  const quest = entranceRoom.questType
  if (quest !== 'crystal' && quest !== 'gnoll') throw new RangeError('unsupported mining quest')
  if (level.hazards.length) throw new Error('mining population does not implement blob buildFlagMaps hooks')
  const maxRoomVisits = options.maxRoomVisits ?? 10000
  if (!Number.isSafeInteger(maxRoomVisits) || maxRoomVisits < 1) throw new RangeError('maxRoomVisits must be a positive safe integer')
  const plants = new Set(options.plantCells ?? [])
  for (const cell of plants) if (!Number.isInteger(cell) || cell < 0 || cell >= level.map.length) throw new RangeError('invalid plant cell')
  const flags = buildMiningFlagMaps(level)
  const map = [...level.map]
  const mobs = [...level.mobs]
  const occupied = new Set(mobs.map(mob => mob.cell))
  const traps = new Set(level.traps.map(trap => trap.cell))
  const ordinarySpawns: MiningOrdinarySpawn[] = []
  const random = GameRandom.fromState(layout.randomState)
  return withGenerationRandom(random, () => {
    const mobLimit = 2 + level.depth % 5 + random.Int(3)
    let remaining = mobLimit
    const weighted: StandardRoom[] = []
    for (const room of rooms) if (room instanceof StandardRoom) {
      for (let i = 0; i < room.mobSpawnWeight(); i++) weighted.push(room)
    }
    if (!weighted.length) throw new LevelGenerationError('mining has no weighted spawn rooms', quest)
    random.shuffle(weighted)
    const entrance = level.entrance()
    // Level.getTransition(REGULAR_EXIT) falls back to the entrance in a mine.
    const exit = level.transitions.find(transition => transition.type === 'regular-exit')?.cell ?? entrance
    const entranceFov = computeFov(level.width, level.height, entrance % level.width, Math.floor(entrance / level.width), flags.losBlocking, 8)
    const walkable = flags.solid.map(solid => !solid)
    for (let y = entranceRoom.top + 1; y < entranceRoom.bottom; y++) {
      for (let x = entranceRoom.left + 1; x < entranceRoom.right; x++) {
        const cell = x + y * level.width
        if (flags.passable[cell]) walkable[cell] = true
      }
    }
    const distance = distanceMap(level.width, level.height, entrance, walkable, 8)
    type Pending =
      | { readonly typeId: 'mob:crystal-wisp'; readonly source: string; readonly spriteVariant: 'blue' | 'green' | 'red' }
      | { readonly typeId: 'mob:gnoll-guard'; readonly source: string }
    let pending: Pending | null = null
    const createMob = (): Pending => quest === 'crystal'
      ? { typeId: 'mob:crystal-wisp', source: 'levels/MiningLevel.java#createMob', spriteVariant: (['blue', 'green', 'red'] as const)[random.Int(3)]! }
      : { typeId: 'mob:gnoll-guard', source: 'levels/MiningLevel.java#createMob' }
    let roomVisits = 0
    while (remaining > 0) {
      if (roomVisits >= maxRoomVisits) throw new LevelGenerationError('mining ordinary mob placement retry limit exhausted', `${roomVisits} visits; ${remaining} mobs remain`)
      if (!pending) pending = createMob()
      const room = weighted[roomVisits++ % weighted.length]!
      const tryPlace = (): boolean => {
        let tries = 30
        let cell: number
        do {
          cell = level.pointToCell(room.random())
          tries--
        } while (tries >= 0 && (occupied.has(cell) || entranceFov[cell] || distance[cell] !== UNREACHABLE
          || !flags.passable[cell] || flags.solid[cell] || !room.canPlaceCharacter(level.cellToPoint(cell), level)
          || cell === exit || traps.has(cell) || plants.has(cell)))
        if (tries < 0) return false
        const spawn = { ...pending!, cell } as MiningOrdinarySpawn
        ordinarySpawns.push(spawn)
        mobs.push(spawn)
        occupied.add(cell)
        remaining--
        pending = null
        return true
      }
      if (tryPlace() && remaining > 0 && random.Int(4) === 0) {
        pending = createMob()
        tryPlace()
      }
    }
    for (const mob of mobs) if (map[mob.cell] === Terrain.HIGH_GRASS || map[mob.cell] === Terrain.FURROWED_GRASS) {
      map[mob.cell] = Terrain.GRASS
      flags.losBlocking[mob.cell] = false
    }
    return { scope: 'postpaint-flags+ordinary-mobs', map, flags, ordinarySpawns, mobs, mobLimit, roomVisits, randomState: random.exportState() }
  })
}
