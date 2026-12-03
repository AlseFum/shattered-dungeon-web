/*
 * Shattered Dungeon Web — pure map data for the pinned upstream LastLevel
 * (depth 26, the Amulet floor).
 *
 * Derived at the pinned upstream commit:
 *   levels/LastLevel.java
 *     https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/LastLevel.java
 *   levels/Level.java (setSize, buildFlagMaps, cleanWalls, getTransition,
 *   entrance/exit, drop)
 *   levels/features/LevelTransition.java (inclusive transition rect)
 *   levels/painters/Painter.java (fill)
 *   items/Amulet.java
 *   SPD-classes PathFinder (NEIGHBOURS9)
 *   items/Generator.java and Dungeon.posNeeded/souNeeded/... only for the
 *   documented pre-build RNG boundary.
 *
 * This module intentionally does NOT import generation.ts, engine.ts, Vue,
 * DOM or renderer code. It owns no world state and returns deeply frozen data.
 * The caller supplies the RNG/seed; nothing here reads a clock, entropy API or
 * Math.random().
 *
 * RNG boundary
 * ------------
 * `generateLastLevel({ rng })` expects a generator positioned exactly at the
 * first statement of `LastLevel.build()`, i.e. after the `Level.create()`
 * pre-build block. In that mode the map's only RNG draws are the real upstream
 * `Random.Int(5)` calls in the EMPTY_DECO pass, in ascending cell order.
 *
 * `generateLastLevel({ seed })` derives the depth-26 layer generator exactly
 * like `Dungeon.seedForDepth(26, 0)`, but it starts at the layer boundary. The
 * upstream `Level.create()` pre-build prefix is not modelled because it depends
 * on Generator deck and limited-drop run state. That mode therefore reports
 * `preBuildRng: 'omitted'` and a precise `level-create-prebuild-rng` gap; it
 * must not be described as byte-identical to an upstream run.
 */

import type { Cell, ContentId } from './contracts'
import {
	GameRandom,
	JavaRandom,
	scrambleSeed,
	type GameRandomState,
} from './random'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'

export const LAST_LEVEL_SCHEMA = 'shattered-dungeon-web/last-level-layout' as const
export const LAST_LEVEL_VERSION = 1 as const
export const LAST_LEVEL_DEPTH = 26 as const
export const LAST_LEVEL_TYPE_ID: ContentId = 'level:last'
export const LAST_LEVEL_TILESET = 'halls' as const

/** Upstream `LastLevel.WIDTH`. */
export const LAST_LEVEL_WIDTH = 16
/** Upstream `LastLevel` `setSize(16, 64)`. */
export const LAST_LEVEL_HEIGHT = 64
/** Upstream `LastLevel.ROOM_TOP`. */
export const LAST_LEVEL_ROOM_TOP = 10
/** Upstream `LastLevel.MID = WIDTH / 2`. */
export const LAST_LEVEL_MID = LAST_LEVEL_WIDTH / 2

/**
 * Upstream `AMULET_POS = 12*WIDTH + MID`. `createItems()` drops one Amulet
 * here. The later chamber fills overwrite this cell with EMPTY, so it never
 * receives a random EMPTY_DECO roll.
 */
export const LAST_LEVEL_AMULET_CELL: Cell = 12 * LAST_LEVEL_WIDTH + LAST_LEVEL_MID

/** Upstream `entrance = (height-ROOM_TOP) * width() + MID`. */
export const LAST_LEVEL_ENTRANCE_CELL: Cell =
  (LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP) * LAST_LEVEL_WIDTH + LAST_LEVEL_MID

/**
 * First cell of the lower block, `(height-ROOM_TOP+2)*width` = 896.
 * `buildFlagMaps` forces cells strictly greater than this solid/unpassable.
 */
export const LAST_LEVEL_LOWER_BLOCK_START_CELL =
  (LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP + 2) * LAST_LEVEL_WIDTH

/**
 * `updateCellFlags` uses a different row threshold: it starts the
 * discoverable/visited override at cells greater than
 * `(height-ROOM_TOP+1)*width` = 912. `cleanWalls` starts at 896.
 */
export const LAST_LEVEL_RUNTIME_LOWER_START_CELL =
  (LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP + 1) * LAST_LEVEL_WIDTH

export const LAST_LEVEL_AMULET_TYPE_ID: ContentId = 'item:amulet'

const T = Terrain
const NEIGHBOURS9 = (() => {
  const width = LAST_LEVEL_WIDTH
  return [-width - 1, -width, -width + 1, -1, 0, 1, width - 1, width, width + 1] as const
})()

/* -------------------------------------------------------------------------- */
/* Public data contract                                                       */
/* -------------------------------------------------------------------------- */

/**
 * The minimal RNG surface used by the map builder. `GameRandom` is the
 * canonical implementation; the interface keeps the builder testable with a
 * scripted generator.
 *
 * `Int(max)` must follow upstream `Random.Int(int)`: uniformly in [0, max).
 * `exportState()` must return the post-generation state in the project's
 * `GameRandomState` contract.
 */
export interface LastLevelRandom {
  Int(max: number): number
  exportState(): GameRandomState
}

export type LastLevelSeedMode = 'upstream-layer' | 'raw-layer'

export interface LastLevelRngInput {
  /**
   * Required. Caller-owned generator positioned at the first statement of
   * `LastLevel.build()` (after `Level.create`'s pre-build prefix). It is
   * advanced in place by exactly the EMPTY_DECO `Int(5)` calls.
   */
  readonly rng: LastLevelRandom
}

export interface LastLevelSeedInput {
  /** Upstream run seed, or the raw layer seed when `seedMode` is raw-layer. */
  readonly seed: string
  /**
   * `upstream-layer` (default): derive `Dungeon.seedForDepth(26, 0)`.
   * `raw-layer`: use the supplied decimal Java long as the layer seed.
   */
  readonly seedMode?: LastLevelSeedMode
}

export type LastLevelRandomInput = LastLevelRngInput | LastLevelSeedInput

export type LastLevelRngPosition = 'build-start' | 'layer-start'

export interface LastLevelGap {
  readonly code:
    | 'level-create-prebuild-rng'
    | 'amulet-item'
    | 'custom-tilemap-data'
    | 'presentation'
    | 'runtime-cell-flags'
  readonly detail: string
  readonly upstream: string
}

export interface LastLevelTransition {
  readonly id: 'last-entrance'
  readonly kind: 'entrance'
  readonly type: 'regular-entrance'
  /** Upstream `LevelTransition.centerCell`; `Level.entrance()` returns it. */
  readonly centerCell: Cell
  /** Every cell of the upstream inclusive transition rect. */
  readonly cells: readonly Cell[]
  readonly destinationDepth: 25
  readonly destinationBranch: 0
  readonly destinationType: 'regular-exit'
  readonly note: string
}

export interface LastLevelItemSpawn {
  readonly typeId: ContentId
  readonly cell: Cell
  readonly quantity: 1
  readonly source: string
}

export interface LastLevelVisualPlacement {
  readonly kind: 'custom-floor' | 'center-piece-visuals' | 'center-piece-walls'
  readonly texture: 'HALLS_SP'
  /** `CustomTilemap.tileX`. */
  readonly left: number
  /** `CustomTilemap.tileY`. */
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface LastLevelLandmark {
  readonly id: string
  readonly kind: 'chamber' | 'corridor' | 'entrance' | 'amulet' | 'lower-solid'
  readonly cells: readonly Cell[]
  readonly note?: string
}

export interface LastLevelLayout {
  readonly schema: typeof LAST_LEVEL_SCHEMA
  readonly version: typeof LAST_LEVEL_VERSION
  readonly depth: typeof LAST_LEVEL_DEPTH
  readonly typeId: ContentId
  readonly tileset: typeof LAST_LEVEL_TILESET
  readonly width: number
  readonly height: number
  /** `LastLevel` field initializer `color1 = 0x801500`. */
  readonly color1: number
  /** `LastLevel` field initializer `color2 = 0xa68521`. */
  readonly color2: number
  /** `LastLevel.build()` sets viewDistance = 4. */
  readonly viewDistance: 4
  /** `LastLevel.build()` sets Feeling.NONE. */
  readonly feeling: 'none'
  /** `Level.entrance()` / the REGULAR_ENTRANCE center cell. */
  readonly entranceCell: Cell
  /** The only transition on this level is the ascent entrance. */
  readonly ascentCell: Cell
  /**
   * There is no REGULAR_EXIT transition. `Level.exit()` nevertheless falls
   * back to the entrance because `getTransition(REGULAR_EXIT)` returns
   * `getTransition(null)`. This field records that upstream fallback cell.
   */
  readonly upstreamExitFallbackCell: Cell
  readonly exitCell: null
  /** Exact pinned Terrain integer codes, row-major: x + y * width. */
  readonly terrain: readonly number[]
  /** `Level.buildFlagMaps` + LastLevel's lower-block override. */
  readonly passable: readonly boolean[]
  readonly solid: readonly boolean[]
  readonly water: readonly boolean[]
  readonly pit: readonly boolean[]
  /** LastLevel's override sets avoid=false on chasms and the lower block. */
  readonly avoid: readonly boolean[]
  /** `LastLevel.cleanWalls` result, including its lower-area override. */
  readonly discoverable: readonly boolean[]
  /** `LastLevel.cleanWalls` marks the lower centre strip visited. */
  readonly visited: readonly boolean[]
  readonly transitions: readonly LastLevelTransition[]
  readonly itemSpawns: readonly LastLevelItemSpawn[]
  /** Convenience alias for the single Amulet spawn (`itemSpawns[0]`). */
  readonly amuletSpawn: LastLevelItemSpawn
  /** Exact placement rects for the three custom visuals; data omitted. */
  readonly visualPlacements: readonly LastLevelVisualPlacement[]
  readonly landmarks: readonly LastLevelLandmark[]
  /** Human-readable omissions, one per `status.gaps` entry. */
  readonly omitted: readonly string[]
}

export interface LastLevelStatus {
  /** The map core is a source translation of LastLevel.build(). */
  readonly mapCore: 'ported'
  readonly rngPosition: LastLevelRngPosition
  readonly preBuildRng: 'caller-positioned' | 'omitted'
  readonly sameSeedAsUpstream: 'unverified' | 'no'
  /** Number of logical `Int(5)` calls made by the EMPTY_DECO pass. */
  readonly drawCalls: number
  readonly gaps: readonly LastLevelGap[]
  /** Exact semantic consequences of LastLevel/Level, not missing features. */
  readonly notes: readonly string[]
}

export interface LastLevelSuccess {
  readonly ok: true
  readonly layout: LastLevelLayout
  /** State after the builder's draws (bottom/base first, top/current last). */
  readonly randomState: GameRandomState
  /** Present only for the seed input path. */
  readonly layerSeed?: string
  readonly status: LastLevelStatus
}

export type LastLevelFailureCode =
  | 'missing-random-source'
  | 'ambiguous-random-source'
  | 'invalid-random-source'
  | 'invalid-seed'

export interface LastLevelFailure {
  readonly ok: false
  readonly code: LastLevelFailureCode
  readonly message: string
}

export type LastLevelResult = LastLevelSuccess | LastLevelFailure

/* -------------------------------------------------------------------------- */
/* Gap reporting                                                              */
/* -------------------------------------------------------------------------- */

const PREBUILD_GAP: LastLevelGap = Object.freeze({
  code: 'level-create-prebuild-rng' as const,
  detail:
    'Level.create() pre-build RNG is not modelled: Generator.random(FOOD), posNeeded/souNeeded/asNeeded/enchStoneNeeded/intStoneNeeded/trinketCataNeeded, and the depth>1 feeling roll all consume run-state-dependent draws before build(). Seed input starts at the layer boundary, so its EMPTY_DECO stream differs from a complete upstream run.',
  upstream:
    'levels/Level.java create(); items/Generator.java random(Category); Dungeon.java posNeeded/souNeeded/asNeeded/enchStoneNeeded/intStoneNeeded/trinketCataNeeded',
})

const COMMON_GAPS: readonly LastLevelGap[] = Object.freeze([
  Object.freeze({
    code: 'amulet-item' as const,
    detail:
      'Amulet is not registered in content-ids.ts/content-items.ts. The layout returns the exact createItems() spawn descriptor item:amulet at cell 200, but does not create a heap, item instance, pickup, victory or AmuletScene flow.',
    upstream: 'items/Amulet.java; levels/LastLevel.java createItems()',
  }),
  Object.freeze({
    code: 'custom-tilemap-data' as const,
    detail:
      'CustomFloor.CANDLES, CenterPieceVisuals.map and CenterPieceWalls.map are not emitted as tile data. Their exact placement rects are returned in visualPlacements; the arrays need HALLS_SP, Statistics.amuletObtained and DungeonTileSheet.tileVariance.',
    upstream:
      'levels/LastLevel.java CustomFloor, CenterPieceVisuals, CenterPieceWalls',
  }),
  Object.freeze({
    code: 'presentation' as const,
    detail:
      'Music.THEME_FINALE/ending behavior, HALLS tilesTex/waterTex, color fields (returned as data), tileName/tileDesc overrides and HallsLevel.addHallsVisuals are presentation, not map generation.',
    upstream:
      'levels/LastLevel.java playLevelMusic/tilesTex/waterTex/tileName/tileDesc/addVisuals; levels/HallsLevel.java',
  }),
  Object.freeze({
    code: 'runtime-cell-flags' as const,
    detail:
      'build-time flags and cleanWalls visibility are returned. LastLevel.updateCellFlags and Level.updateCellFlags/updateOpenSpace/blob hooks are runtime mutations and are not applied here.',
    upstream: 'levels/LastLevel.java updateCellFlags(); levels/Level.java updateCellFlags/updateOpenSpace',
  }),
])

function gapsFor(seedInput: boolean): readonly LastLevelGap[] {
  return Object.freeze(seedInput ? [PREBUILD_GAP, ...COMMON_GAPS] : [...COMMON_GAPS])
}

const STATUS_NOTES: readonly string[] = Object.freeze([
  Object.freeze(
    'LastLevel.build() adds only REGULAR_ENTRANCE. Level.exit() falls back to the entrance because getTransition(REGULAR_EXIT) returns getTransition(null); exitCell is null and upstreamExitFallbackCell records the fallback.',
  ),
  Object.freeze(
    'LastLevel.buildFlagMaps forces every cell > (height-ROOM_TOP+2)*width = 896 solid/unpassable. That includes the row-56 ENTRANCE decoration; only row 54/55 x=8 is passable entrance floor.',
  ),
  Object.freeze(
    'build() sets feeling NONE and viewDistance 4 after the Level.create() pre-build feeling roll; the returned values are the post-build values.',
  ),
])

/* -------------------------------------------------------------------------- */
/* Grid / painting helpers (exact ports)                                      */
/* -------------------------------------------------------------------------- */

interface BuiltTerrain {
  readonly terrain: number[]
  readonly drawCalls: number
}

/** Upstream `Painter.fill(Level, x, y, w, h, value)` for this fixed-size map. */
function fill(
  map: number[],
  x: number,
  y: number,
  w: number,
  h: number,
  value: number,
): void {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    !Number.isInteger(w) ||
    !Number.isInteger(h)
  ) {
    throw new TypeError('LastLevel paint coordinates must be integers')
  }
  if (w < 0 || h < 0) {
    throw new RangeError('LastLevel paint width/height must not be negative')
  }
  if (x < 0 || y < 0 || x + w > LAST_LEVEL_WIDTH || y + h > LAST_LEVEL_HEIGHT) {
    throw new RangeError(
      `LastLevel paint outside ${LAST_LEVEL_WIDTH}x${LAST_LEVEL_HEIGHT}: (${x},${y},${w},${h})`,
    )
  }
  for (let row = y; row < y + h; row++) {
    const start = row * LAST_LEVEL_WIDTH + x
    map.fill(value, start, start + w)
  }
}

/**
 * Exact `LastLevel.build()` terrain painting and the only RNG in the class:
 * `if (map[i] == Terrain.EMPTY && Random.Int(5) == 0) map[i] = EMPTY_DECO`.
 * Java short-circuits, so `Int(5)` is called once per EMPTY cell at that point,
 * in ascending cell order, and never for other terrain.
 */
function buildTerrain(rng: LastLevelRandom): BuiltTerrain {
  const map = new Array<number>(LAST_LEVEL_WIDTH * LAST_LEVEL_HEIGHT).fill(T.CHASM)
  const mid = LAST_LEVEL_MID

  fill(map, 0, LAST_LEVEL_HEIGHT - 1, LAST_LEVEL_WIDTH, 1, T.WALL)
  fill(map, mid - 1, 10, 3, LAST_LEVEL_HEIGHT - 11, T.EMPTY)
  fill(map, mid - 2, LAST_LEVEL_HEIGHT - 3, 5, 1, T.EMPTY)
  fill(map, mid - 3, LAST_LEVEL_HEIGHT - 2, 7, 1, T.EMPTY)

  const entrance = LAST_LEVEL_ENTRANCE_CELL
  fill(map, 0, LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP, LAST_LEVEL_WIDTH, 2, T.WALL)
  map[entrance] = T.ENTRANCE
  map[entrance + LAST_LEVEL_WIDTH] = T.ENTRANCE

  fill(
    map,
    0,
    LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP + 2,
    LAST_LEVEL_WIDTH,
    8,
    T.EMPTY,
  )
  fill(map, mid - 1, LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP + 2, 3, 1, T.ENTRANCE)

  let drawCalls = 0
  const length = map.length
  for (let i = 0; i < length; i++) {
    if (map[i] === T.EMPTY) {
      drawCalls++
      if (rng.Int(5) === 0) map[i] = T.EMPTY_DECO
    }
  }

  fill(map, mid - 2, 9, 5, 7, T.EMPTY)
  fill(map, mid - 3, 10, 7, 5, T.EMPTY)

  return { terrain: map, drawCalls }
}

interface FlagMaps {
  readonly passable: boolean[]
  readonly solid: boolean[]
  readonly water: boolean[]
  readonly pit: boolean[]
  readonly avoid: boolean[]
}

/**
 * Exact `Level.buildFlagMaps()` plus LastLevel's override. The base border
 * override runs before LastLevel's chasm/lower-block override; the final
 * `solid` values are therefore true for the whole lower block even though its
 * terrain is EMPTY/ENTRANCE.
 */
function buildFlagMaps(terrain: readonly number[]): FlagMaps {
  const length = terrain.length
  const passable = new Array<boolean>(length).fill(false)
  const solid = new Array<boolean>(length).fill(false)
  const water = new Array<boolean>(length).fill(false)
  const pit = new Array<boolean>(length).fill(false)
  const avoid = new Array<boolean>(length).fill(false)

  for (let i = 0; i < length; i++) {
    const flags = terrainFlags(terrain[i]!)
    passable[i] = (flags & TerrainFlag.PASSABLE) !== 0
    solid[i] = (flags & TerrainFlag.SOLID) !== 0
    water[i] = (flags & TerrainFlag.LIQUID) !== 0
    pit[i] = (flags & TerrainFlag.PIT) !== 0
    avoid[i] = (flags & TerrainFlag.AVOID) !== 0
  }

  const lastRow = length - LAST_LEVEL_WIDTH
  for (let i = 0; i < LAST_LEVEL_WIDTH; i++) {
    passable[i] = false
    avoid[i] = false
    solid[i] = true
    passable[lastRow + i] = false
    avoid[lastRow + i] = false
    solid[lastRow + i] = true
  }
  for (let i = LAST_LEVEL_WIDTH; i < lastRow; i += LAST_LEVEL_WIDTH) {
    passable[i] = false
    avoid[i] = false
    solid[i] = true
    passable[i + LAST_LEVEL_WIDTH - 1] = false
    avoid[i + LAST_LEVEL_WIDTH - 1] = false
    solid[i + LAST_LEVEL_WIDTH - 1] = true
  }

  for (let i = 0; i < length; i++) {
    if (pit[i] || i > LAST_LEVEL_LOWER_BLOCK_START_CELL) {
      passable[i] = false
      avoid[i] = false
      solid[i] = true
    }
  }

  return { passable, solid, water, pit, avoid }
}

interface Visibility {
  readonly discoverable: boolean[]
  readonly visited: boolean[]
}

/** Exact `Level.cleanWalls()` plus `LastLevel.cleanWalls()`'s lower override. */
function cleanWalls(terrain: readonly number[]): Visibility {
  const length = terrain.length
  const discoverable = new Array<boolean>(length).fill(false)
  const visited = new Array<boolean>(length).fill(false)

  for (let i = 0; i < length; i++) {
    let d = false
    for (const offset of NEIGHBOURS9) {
      const n = i + offset
      if (n >= 0 && n < length) {
        const tile = terrain[n]!
        if (tile !== T.WALL && tile !== T.WALL_DECO) {
          d = true
          break
        }
      }
    }
    discoverable[i] = d
  }

  for (let i = LAST_LEVEL_LOWER_BLOCK_START_CELL; i < length; i++) {
    // Upstream compares x against literal 4 and 12, not width-relative values.
    if (i % LAST_LEVEL_WIDTH < 4 || i % LAST_LEVEL_WIDTH > 12 || i >= length - LAST_LEVEL_WIDTH) {
      discoverable[i] = false
    } else {
      visited[i] = true
    }
  }

  return { discoverable, visited }
}

/* -------------------------------------------------------------------------- */
/* Transitions, items, landmarks                                              */
/* -------------------------------------------------------------------------- */

function entranceTransition(): LastLevelTransition {
  const center = LAST_LEVEL_ENTRANCE_CELL
  const cx = center % LAST_LEVEL_WIDTH
  const cy = Math.floor(center / LAST_LEVEL_WIDTH)
  // new LevelTransition(...) is a 1x1 rect; LastLevel then does left--,
  // right++, bottom += 2. LevelTransition treats the rect as inclusive.
  const left = cx - 1
  const right = cx + 1
  const top = cy
  const bottom = cy + 2
  const cells: Cell[] = []
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) cells.push(x + y * LAST_LEVEL_WIDTH)
  }
  return Object.freeze({
    id: 'last-entrance' as const,
    kind: 'entrance' as const,
    type: 'regular-entrance' as const,
    centerCell: center,
    cells: Object.freeze(cells),
    destinationDepth: 25 as const,
    destinationBranch: 0 as const,
    destinationType: 'regular-exit' as const,
    note: 'REGULAR_ENTRANCE created at (height-ROOM_TOP)*width+MID; left--, right++, bottom += 2.',
  })
}

function amuletSpawn(): LastLevelItemSpawn {
  return Object.freeze({
    typeId: LAST_LEVEL_AMULET_TYPE_ID,
    cell: LAST_LEVEL_AMULET_CELL,
    quantity: 1 as const,
    source: 'LastLevel.createItems(): drop(new Amulet(), AMULET_POS)',
  })
}

const VISUAL_PLACEMENTS: readonly LastLevelVisualPlacement[] = Object.freeze([
  Object.freeze({
    kind: 'custom-floor' as const,
    texture: 'HALLS_SP' as const,
    left: 5,
    top: 0,
    width: 7,
    height: LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP,
  }),
  Object.freeze({
    kind: 'center-piece-visuals' as const,
    texture: 'HALLS_SP' as const,
    left: 0,
    top: LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP,
    width: 16,
    height: 10,
  }),
  Object.freeze({
    kind: 'center-piece-walls' as const,
    texture: 'HALLS_SP' as const,
    left: 0,
    top: LAST_LEVEL_HEIGHT - LAST_LEVEL_ROOM_TOP - 1,
    width: 16,
    height: 9,
  }),
])

function landmarks(transition: LastLevelTransition): readonly LastLevelLandmark[] {
  const chamber: Cell[] = []
  for (let y = 9; y <= 15; y++) {
    const minX = y === 9 || y === 15 ? 6 : 5
    const maxX = y === 9 || y === 15 ? 10 : 11
    for (let x = minX; x <= maxX; x++) chamber.push(x + y * LAST_LEVEL_WIDTH)
  }

  const corridor: Cell[] = []
  for (let y = 16; y <= 53; y++) {
    for (let x = 7; x <= 9; x++) corridor.push(x + y * LAST_LEVEL_WIDTH)
  }

  const lowerSolid: Cell[] = []
  for (let cell = LAST_LEVEL_LOWER_BLOCK_START_CELL + 1; cell < LAST_LEVEL_WIDTH * LAST_LEVEL_HEIGHT; cell++) {
    lowerSolid.push(cell)
  }

  return Object.freeze([
    Object.freeze({
      id: 'last-chamber' as const,
      kind: 'chamber' as const,
      cells: Object.freeze(chamber),
      note: 'y9 x6..10, y10..14 x5..11, y15 x6..10; all painted EMPTY after the deco pass.',
    }),
    Object.freeze({
      id: 'last-corridor' as const,
      kind: 'corridor' as const,
      cells: Object.freeze(corridor),
      note: 'x7..9, y16..53; the 3-wide shaft below the chamber.',
    }),
    Object.freeze({
      id: 'last-entrance' as const,
      kind: 'entrance' as const,
      cells: transition.cells,
      note: 'The inclusive REGULAR_ENTRANCE rect; row 56 cells are terrain ENTRANCE but forced solid.',
    }),
    Object.freeze({
      id: 'last-amulet' as const,
      kind: 'amulet' as const,
      cells: Object.freeze([LAST_LEVEL_AMULET_CELL]),
      note: 'AMULET_POS = 12*WIDTH + MID.',
    }),
    Object.freeze({
      id: 'last-lower-solid' as const,
      kind: 'lower-solid' as const,
      cells: Object.freeze(lowerSolid),
      note: 'Cells > (height-ROOM_TOP+2)*width, forced solid/unpassable by LastLevel.buildFlagMaps.',
    }),
  ])
}

/* -------------------------------------------------------------------------- */
/* Random-state / result helpers                                              */
/* -------------------------------------------------------------------------- */

function freezeRandomState(state: GameRandomState): GameRandomState {
  return Object.freeze({
    algorithm: state.algorithm,
    stack: Object.freeze(
      state.stack.map(entry =>
        Object.freeze({ seed48: entry.seed48, draws: entry.draws }),
      ),
    ),
  })
}

function failure(code: LastLevelFailureCode, message: string): LastLevelFailure {
  return Object.freeze({ ok: false as const, code, message })
}

function isLastLevelRandom(value: unknown): value is LastLevelRandom {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { Int?: unknown }).Int === 'function' &&
    typeof (value as { exportState?: unknown }).exportState === 'function'
  )
}

/** `Dungeon.seedForDepth(26, 0)` with the caller's run seed. */
function upstreamLayerSeed(runSeed: string): string {
  const runRandom = new JavaRandom(scrambleSeed(runSeed))
  for (let i = 0; i < LAST_LEVEL_DEPTH; i++) runRandom.nextLong()
  return runRandom.nextLong().toString(10)
}

/** Validate a raw decimal Java long and return its canonical decimal form. */
function rawLayerSeed(seed: string): string {
  const text = seed.trim()
  if (!/^[+-]?[0-9]+$/.test(text)) {
    throw new TypeError('raw-layer seed must be a decimal Java long string')
  }
  const value = BigInt(text)
  if (value < -(1n << 63n) || value > (1n << 63n) - 1n) {
    throw new RangeError('raw-layer seed is outside the Java long range')
  }
  return value.toString(10)
}

/**
 * Equivalent to `Random.pushGenerator(layerSeed)` over a base generator. The
 * base is never drawn from by this module, matching generation.ts.
 */
function randomFromLayerSeed(layerSeed: string): GameRandom {
  const rng = new GameRandom({ seedSource: () => 0n })
  rng.pushGenerator(layerSeed)
  return rng
}

function layoutFor(
  rng: LastLevelRandom,
  gaps: readonly LastLevelGap[],
): { layout: LastLevelLayout; drawCalls: number } {
  const built = buildTerrain(rng)
  const flags = buildFlagMaps(built.terrain)
  const visibility = cleanWalls(built.terrain)
  const transition = entranceTransition()
  const amulet = amuletSpawn()

  const layout: LastLevelLayout = Object.freeze({
    schema: LAST_LEVEL_SCHEMA,
    version: LAST_LEVEL_VERSION,
    depth: LAST_LEVEL_DEPTH,
    typeId: LAST_LEVEL_TYPE_ID,
    tileset: LAST_LEVEL_TILESET,
    width: LAST_LEVEL_WIDTH,
    height: LAST_LEVEL_HEIGHT,
    color1: 0x801500,
    color2: 0xa68521,
    viewDistance: 4 as const,
    feeling: 'none' as const,
    entranceCell: LAST_LEVEL_ENTRANCE_CELL,
    ascentCell: LAST_LEVEL_ENTRANCE_CELL,
    upstreamExitFallbackCell: LAST_LEVEL_ENTRANCE_CELL,
    exitCell: null,
    terrain: Object.freeze([...built.terrain]),
    passable: Object.freeze([...flags.passable]),
    solid: Object.freeze([...flags.solid]),
    water: Object.freeze([...flags.water]),
    pit: Object.freeze([...flags.pit]),
    avoid: Object.freeze([...flags.avoid]),
    discoverable: Object.freeze([...visibility.discoverable]),
    visited: Object.freeze([...visibility.visited]),
    transitions: Object.freeze([transition]),
    itemSpawns: Object.freeze([amulet]),
    amuletSpawn: amulet,
    visualPlacements: VISUAL_PLACEMENTS,
    landmarks: landmarks(transition),
    omitted: Object.freeze(gaps.map(gap => gap.detail)),
  })

  return { layout, drawCalls: built.drawCalls }
}

function statusFor(
  rngPosition: LastLevelRngPosition,
  drawCalls: number,
  gaps: readonly LastLevelGap[],
): LastLevelStatus {
  return Object.freeze({
    mapCore: 'ported' as const,
    rngPosition,
    preBuildRng: rngPosition === 'build-start' ? ('caller-positioned' as const) : ('omitted' as const),
    sameSeedAsUpstream: rngPosition === 'build-start' ? ('unverified' as const) : ('no' as const),
    drawCalls,
    gaps,
    notes: STATUS_NOTES,
  })
}

/* -------------------------------------------------------------------------- */
/* Public entry point                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Build the depth-26 LastLevel map.
 *
 * Exactly one random source is required. There is no global unseeded fallback
 * and no clock/entropy read. The returned layout is deeply frozen; the input
 * RNG is advanced in place (the seed path creates and returns its own generator
 * state instead).
 */
export function generateLastLevel(input: LastLevelRandomInput): LastLevelResult {
  if (typeof input !== 'object' || input === null) {
    return failure(
      'missing-random-source',
      'generateLastLevel requires exactly one of { rng } or { seed }; no RNG is acquired internally.',
    )
  }

  const hasRng = 'rng' in input && (input as { rng?: unknown }).rng !== undefined
  const hasSeed = 'seed' in input && (input as { seed?: unknown }).seed !== undefined

  if (hasRng && hasSeed) {
    return failure(
      'ambiguous-random-source',
      'generateLastLevel accepts either { rng } or { seed }, not both.',
    )
  }
  if (!hasRng && !hasSeed) {
    return failure(
      'missing-random-source',
      'generateLastLevel requires exactly one of { rng } or { seed }; no RNG is acquired internally.',
    )
  }

  if (hasRng) {
    const rng = (input as LastLevelRngInput).rng
    if (!isLastLevelRandom(rng)) {
      return failure(
        'invalid-random-source',
        'rng must provide Int(max: number): number and exportState(): GameRandomState.',
      )
    }
    const gaps = gapsFor(false)
    const built = layoutFor(rng, gaps)
    return Object.freeze({
      ok: true as const,
      layout: built.layout,
      randomState: freezeRandomState(rng.exportState()),
      status: statusFor('build-start', built.drawCalls, gaps),
    })
  }

  const seedInput = input as LastLevelSeedInput
  if (typeof seedInput.seed !== 'string') {
    return failure('invalid-seed', 'seed must be a string.')
  }
  const mode = seedInput.seedMode ?? 'upstream-layer'
  if (mode !== 'upstream-layer' && mode !== 'raw-layer') {
    return failure('invalid-seed', `unknown seedMode: ${String(mode)}`)
  }

  let layerSeed: string
  try {
    layerSeed = mode === 'raw-layer' ? rawLayerSeed(seedInput.seed) : upstreamLayerSeed(seedInput.seed)
  } catch (error) {
    return failure(
      'invalid-seed',
      error instanceof Error ? error.message : 'invalid seed',
    )
  }

  const rng = randomFromLayerSeed(layerSeed)
  const gaps = gapsFor(true)
  const built = layoutFor(rng, gaps)
  return Object.freeze({
    ok: true as const,
    layout: built.layout,
    randomState: freezeRandomState(rng.exportState()),
    layerSeed,
    status: statusFor('layer-start', built.drawCalls, gaps),
  })
}
