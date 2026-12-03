/*
 * Shattered Dungeon Web — pure boss arena layout data for depths 10/15/20/25.
 *
 * Derived at the pinned upstream commit:
 *   levels/PrisonBossLevel.java (Tengu, depth 10; start/pause/arena/end maps)
 *   levels/CavesBossLevel.java (DM-300, depth 15)
 *   levels/CityBossLevel.java (Dwarf King, depth 20)
 *   levels/HallsBossLevel.java (Yog-Dzewa, depth 25)
 *   levels/Level.java (setSize fills WALL; buildFlagMaps border override)
 *   levels/features/LevelTransition.java (inclusive transition rect)
 *   levels/painters/Painter.java (fill/fillEllipse/fillDiamond)
 *   actors/mobs/{Tengu,DM300,Pylon,DwarfKing,YogDzewa}.java (spawn cells)
 *
 * This module intentionally does NOT import generation.ts or engine.ts, owns no
 * world state, and returns deeply frozen data. It is a data snapshot to be
 * integrated into level generation later; it does not generate level IDs,
 * actors, items or component payloads.
 *
 * Deliberate omissions (also listed per layout in `omitted`):
 *   - Level.create's pre-build feeling roll and the RNG stream that follows it.
 *     Boss levels do not use feelings, but upstream still consumes those draws.
 *   - Boss health bar, music, sealing/unsealing side effects and hero/mob
 *     relocation. Only the static maps and their transitions are modelled.
 *   - Random decorators: PrisonBossLevel.addCagesToCells, CavesBossLevel's
 *     water/INACTIVE_TRAP Patch pass, CavesPainter/CityPainter decoration,
 *     HallsBossLevel's statue/water/deco Patch passes and random column sizes.
 *     Where upstream randomizes a structural choice, the builders take an
 *     explicit deterministic option (defaulting to a documented canonical
 *     choice) so the returned data is reproducible.
 *   - Item spawns (IronKey, bones, boss loot) and custom tilemap visuals.
 *   - Cell/trap state that exists only while a boss fight is running
 *     (PrisonBossLevel dart-trap patch, PylonEnergy blob, etc.).
 */

import type { Cell, ContentId } from './contracts'
import { MOB_IDS } from './content-ids'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'

export const BOSS_LEVEL_LAYOUT_SCHEMA = 'shattered-dungeon-web/boss-level-layout' as const
export const BOSS_LEVEL_LAYOUT_VERSION = 1 as const

export type BossDepth = 10 | 15 | 20 | 25
export type BossTileset = 'prison' | 'caves' | 'city' | 'halls'
export type PrisonBossPhase = 'start' | 'pause' | 'arena' | 'end'

export const PRISON_BOSS_PHASES: readonly PrisonBossPhase[] = Object.freeze([
	'start',
	'pause',
	'arena',
	'end',
] as const)

export interface BossLevelTransition {
	readonly kind: 'entrance' | 'exit'
	/** Upstream `LevelTransition.centerCell`; the cell used for destination logic. */
	readonly centerCell: Cell
	/** Every cell of the upstream inclusive `LevelTransition` rect. */
	readonly cells: readonly Cell[]
	readonly destinationDepth: number
	readonly destinationBranch: 0
	readonly note?: string
}

export interface BossSpawnPoint {
	readonly typeId: ContentId
	readonly cell: Cell
	readonly kind: 'boss' | 'add' | 'summon-anchor'
	readonly note?: string
}

export interface BossLevelRoom {
	readonly id: string
	readonly kind:
		| 'entrance'
		| 'corridor'
		| 'arena'
		| 'side-room'
		| 'boss-room'
		| 'exit'
		| 'shop'
		| 'chamber'
	/** Exclusive right/bottom, matching upstream `Rect`. */
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

export interface BossLevelLandmark {
	readonly id: string
	readonly kind:
		| 'arena'
		| 'gate'
		| 'bridge'
		| 'pylon'
		| 'throne'
		| 'pedestal'
		| 'chamber'
		| 'door'
		| 'torch'
		| 'exit'
		| 'chasm'
		| 'shop'
	readonly cells: readonly Cell[]
	readonly note?: string
}

export interface BossLevelLayout {
	readonly schema: typeof BOSS_LEVEL_LAYOUT_SCHEMA
	readonly version: typeof BOSS_LEVEL_LAYOUT_VERSION
	readonly depth: BossDepth
	readonly typeId: ContentId
	readonly tileset: BossTileset
	/**
	 * `start|pause|arena|end` for depth 10, `main` for 15/20 and `revealed` for
	 * 25 (see `sealedTerrain`).
	 */
	readonly phase: string
	readonly width: number
	readonly height: number
	/**
	 * Passable entrance/exit cells of *this* map state. They are null when the
	 * map state has no usable transition (PrisonBossLevel pause/arena maps, and
	 * the Prison start map whose exit rect is deliberately inside the walls).
	 */
	readonly entranceCell: Cell | null
	readonly exitCell: Cell | null
	/** Exact pinned Terrain integer codes, row-major: x + y * width. */
	readonly terrain: readonly number[]
	/** Terrain flags after `Level.buildFlagMaps`, including the solid border. */
	readonly passable: readonly boolean[]
	readonly solid: readonly boolean[]
	readonly water: readonly boolean[]
	readonly pit: readonly boolean[]
	readonly transitions: readonly BossLevelTransition[]
	readonly bossSpawns: readonly BossSpawnPoint[]
	readonly addSpawns: readonly BossSpawnPoint[]
	readonly rooms: readonly BossLevelRoom[]
	readonly landmarks: readonly BossLevelLandmark[]
	readonly omitted: readonly string[]
	/**
	 * Exact upstream build-state terrain when `terrain` exposes a later state.
	 * HallsBossLevel keeps its exit behind WALL_DECO until `unseal()`; the main
	 * `terrain` here is the revealed (post-Yog) state so the exit is usable.
	 */
	readonly sealedTerrain?: readonly number[]
}

/* -------------------------------------------------------------------------- */
/* Local painter helpers (exact ports of levels/painters/Painter.java)         */
/* -------------------------------------------------------------------------- */

interface Grid {
	readonly width: number
	readonly height: number
	readonly terrain: number[]
}

interface LayoutRect {
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

const T = Terrain
const NONE = -1

function rect(left: number, top: number, right: number, bottom: number): LayoutRect {
	return { left, top, right, bottom }
}

function makeGrid(width: number, height: number): Grid {
	return { width, height, terrain: new Array<number>(width * height).fill(T.WALL) }
}

function put(grid: Grid, x: number, y: number, value: number): void {
	if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) {
		throw new RangeError(`boss layout paint outside ${grid.width}x${grid.height}: (${x},${y})`)
	}
	grid.terrain[x + y * grid.width] = value
}

function putCell(grid: Grid, cell: number, value: number): void {
	if (!Number.isInteger(cell) || cell < 0 || cell >= grid.terrain.length) {
		throw new RangeError(`boss layout cell outside map: ${cell}`)
	}
	grid.terrain[cell] = value
}

/** `Painter.fill(level, x, y, w, h, value)`; negative sizes paint nothing. */
function fill(grid: Grid, x: number, y: number, w: number, h: number, value: number): void {
	for (let row = y; row < y + h; row++) {
		for (let col = x; col < x + w; col++) {
			put(grid, col, row, value)
		}
	}
}

function fillRect(grid: Grid, area: LayoutRect, value: number): void {
	fill(grid, area.left, area.top, area.right - area.left, area.bottom - area.top, value)
}

/** `Painter.fill(level, rect, m, value)`. */
function fillRectInset(grid: Grid, area: LayoutRect, inset: number, value: number): void {
	fill(
		grid,
		area.left + inset,
		area.top + inset,
		area.right - area.left - inset * 2,
		area.bottom - area.top - inset * 2,
		value,
	)
}

/** Exact port of `Painter.fillEllipse(Level, int x, int y, int w, int h, int)`. */
function fillEllipse(grid: Grid, x: number, y: number, w: number, h: number, value: number): void {
	const radH = h / 2
	const radW = w / 2
	for (let i = 0; i < h; i++) {
		const rowY = -radH + 0.5 + i
		let rowW = 2.0 * Math.sqrt(radW * radW * (1.0 - (rowY * rowY) / (radH * radH)))
		if (w % 2 === 0) {
			rowW = Math.round(rowW / 2.0) * 2.0
		} else {
			rowW = Math.floor(rowW / 2.0) * 2.0 + 1
		}
		const width = Math.trunc(rowW)
		const start = x + Math.trunc((w - width) / 2)
		fill(grid, start, y + i, width, 1, value)
	}
}

/** Exact port of `Painter.fillDiamond(Level, int x, int y, int w, int h, int)`. */
function fillDiamond(grid: Grid, x: number, y: number, w: number, h: number, value: number): void {
	let diamondWidth = w - (h - 2 - (h % 2))
	diamondWidth = Math.max(diamondWidth, w % 2 === 0 ? 2 : 3)
	for (let i = 0; i <= h; i++) {
		const start = x + Math.trunc((w - diamondWidth) / 2)
		fill(grid, start, y + i, diamondWidth, h - 2 * i, value)
		diamondWidth += 2
		if (diamondWidth > w) break
	}
}

function cellOf(width: number, x: number, y: number): number {
	return x + y * width
}

/** Inclusive transition rect -> cells (`LevelTransition` overrides width/height). */
function transitionCells(area: LayoutRect, width: number): number[] {
	const cells: number[] = []
	for (let y = area.top; y <= area.bottom; y++) {
		for (let x = area.left; x <= area.right; x++) {
			cells.push(cellOf(width, x, y))
		}
	}
	return cells
}

interface FlagMaps {
	readonly passable: boolean[]
	readonly solid: boolean[]
	readonly water: boolean[]
	readonly pit: boolean[]
}

/**
 * `Level.buildFlagMaps`: terrain flags plus the border override that forces the
 * outermost ring solid/unpassable regardless of terrain.
 */
function buildFlagMaps(grid: Grid): FlagMaps {
	const length = grid.width * grid.height
	const passable = new Array<boolean>(length).fill(false)
	const solid = new Array<boolean>(length).fill(false)
	const water = new Array<boolean>(length).fill(false)
	const pit = new Array<boolean>(length).fill(false)

	for (let i = 0; i < length; i++) {
		const flags = terrainFlags(grid.terrain[i] ?? T.WALL)
		passable[i] = (flags & TerrainFlag.PASSABLE) !== 0
		solid[i] = (flags & TerrainFlag.SOLID) !== 0
		water[i] = (flags & TerrainFlag.LIQUID) !== 0
		pit[i] = (flags & TerrainFlag.PIT) !== 0
	}

	const lastRow = length - grid.width
	for (let i = 0; i < grid.width; i++) {
		passable[i] = false
		solid[i] = true
		passable[lastRow + i] = false
		solid[lastRow + i] = true
	}
	for (let i = grid.width; i < lastRow; i += grid.width) {
		passable[i] = false
		solid[i] = true
		passable[i + grid.width - 1] = false
		solid[i + grid.width - 1] = true
	}

	return { passable, solid, water, pit }
}

/* -------------------------------------------------------------------------- */
/* Immutable value construction                                               */
/* -------------------------------------------------------------------------- */

interface LayoutInput {
	readonly depth: BossDepth
	readonly typeId: ContentId
	readonly tileset: BossTileset
	readonly phase: string
	readonly grid: Grid
	readonly entranceCell: Cell | null
	readonly exitCell: Cell | null
	readonly transitions: readonly BossLevelTransition[]
	readonly bossSpawns: readonly BossSpawnPoint[]
	readonly addSpawns: readonly BossSpawnPoint[]
	readonly rooms: readonly BossLevelRoom[]
	readonly landmarks: readonly BossLevelLandmark[]
	readonly omitted: readonly string[]
	readonly sealedTerrain?: readonly number[]
}

function freezeTransition(value: BossLevelTransition): BossLevelTransition {
	return Object.freeze({
		...value,
		cells: Object.freeze([...value.cells]),
	})
}

function freezeSpawn(value: BossSpawnPoint): BossSpawnPoint {
	return Object.freeze({ ...value })
}

function freezeRoom(value: BossLevelRoom): BossLevelRoom {
	return Object.freeze({ ...value })
}

function freezeLandmark(value: BossLevelLandmark): BossLevelLandmark {
	return Object.freeze({ ...value, cells: Object.freeze([...value.cells]) })
}

function finalize(input: LayoutInput): BossLevelLayout {
	const flags = buildFlagMaps(input.grid)
	const layout: BossLevelLayout = {
		schema: BOSS_LEVEL_LAYOUT_SCHEMA,
		version: BOSS_LEVEL_LAYOUT_VERSION,
		depth: input.depth,
		typeId: input.typeId,
		tileset: input.tileset,
		phase: input.phase,
		width: input.grid.width,
		height: input.grid.height,
		entranceCell: input.entranceCell,
		exitCell: input.exitCell,
		terrain: Object.freeze([...input.grid.terrain]),
		passable: Object.freeze(flags.passable),
		solid: Object.freeze(flags.solid),
		water: Object.freeze(flags.water),
		pit: Object.freeze(flags.pit),
		transitions: Object.freeze(input.transitions.map(freezeTransition)),
		bossSpawns: Object.freeze(input.bossSpawns.map(freezeSpawn)),
		addSpawns: Object.freeze(input.addSpawns.map(freezeSpawn)),
		rooms: Object.freeze(input.rooms.map(freezeRoom)),
		landmarks: Object.freeze(input.landmarks.map(freezeLandmark)),
		omitted: Object.freeze([...input.omitted]),
		...(input.sealedTerrain
			? { sealedTerrain: Object.freeze([...input.sealedTerrain]) }
			: {}),
	}
	return Object.freeze(layout)
}

/* ========================================================================== */
/* Depth 10 — PrisonBossLevel (Tengu)                                         */
/* ========================================================================== */

const PRISON_WIDTH = 32
const PRISON_HEIGHT = 32

const PRISON_ENTRANCE_CELL = 10 + 4 * PRISON_WIDTH
const PRISON_ENTRANCE_ROOM = rect(8, 2, 13, 8)
const PRISON_START_HALLWAY = rect(9, 7, 12, 24)
/** `startCells`: four side rooms reachable from the start hallway. */
const PRISON_START_CELLS: readonly LayoutRect[] = Object.freeze([
	rect(5, 9, 10, 16),
	rect(11, 9, 16, 16),
	rect(5, 15, 10, 22),
	rect(11, 15, 16, 22),
])
const PRISON_TENGU_CELL = rect(6, 23, 15, 32)
const PRISON_TENGU_CELL_CENTER = cellOf(PRISON_WIDTH, 10, 27)
const PRISON_TENGU_DOOR = cellOf(PRISON_WIDTH, 10, 23)
const PRISON_START_TORCHES: readonly Cell[] = Object.freeze(
	([
		[10, 2],
		[7, 9],
		[13, 9],
		[7, 15],
		[13, 15],
		[8, 23],
		[12, 23],
	] as const).map(([x, y]) => cellOf(PRISON_WIDTH, x, y)),
)

/** `arena` = Rect(3, 1, 18, 16); Tengu's second-phase ellipse. */
const PRISON_ARENA = rect(3, 1, 18, 16)
/** `setMapArena` puts Tengu at (arena.left + arena.width()/2, arena.top+2). */
const PRISON_ARENA_TENGU_CELL = cellOf(PRISON_WIDTH, 10, 3)

/** `endStart` = (startHallway.left+2, startHallway.top+2) = (11, 9). */
const PRISON_END_START_X = 11
const PRISON_END_START_Y = 9
/** `levelExit` = endStart + (11, 6) = (22, 15); the transition rect is inflated. */
const PRISON_EXIT_CELL = cellOf(PRISON_WIDTH, 22, 15)
const PRISON_EXIT_RECT = rect(22, 15, 24, 18)

const PRISON_W = T.WALL
const PRISON_D = T.WALL_DECO
const PRISON_E = T.EMPTY
const PRISON_X = T.EXIT
const PRISON_C = T.CHASM

/**
 * `PrisonBossLevel.endMap`: 23 rows x 14 columns copied from (11, 9). It
 * replaces the east half of the start map with the chasm exit hall.
 */
const PRISON_END_MAP: readonly number[] = Object.freeze([
	PRISON_W, PRISON_W, PRISON_D, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W,
	PRISON_W, PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W,
	PRISON_W, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_E, PRISON_E, PRISON_W,
	PRISON_E, PRISON_W, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_X, PRISON_X, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_X, PRISON_X, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_C, PRISON_X, PRISON_X, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_C, PRISON_W,
	PRISON_W, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_C, PRISON_W,
	PRISON_W, PRISON_E, PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_W, PRISON_D, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_E, PRISON_E, PRISON_E, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
	PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_W, PRISON_C, PRISON_C, PRISON_W,
] as const)

const PRISON_START_ROOMS: readonly BossLevelRoom[] = Object.freeze([
	{ id: 'prison-entrance', kind: 'entrance', left: 8, top: 2, right: 13, bottom: 8 },
	{ id: 'prison-start-hallway', kind: 'corridor', left: 9, top: 7, right: 12, bottom: 24 },
	{ id: 'prison-start-cell-nw', kind: 'side-room', left: 5, top: 9, right: 10, bottom: 16 },
	{ id: 'prison-start-cell-ne', kind: 'side-room', left: 11, top: 9, right: 16, bottom: 16 },
	{ id: 'prison-start-cell-sw', kind: 'side-room', left: 5, top: 15, right: 10, bottom: 22 },
	{ id: 'prison-start-cell-se', kind: 'side-room', left: 11, top: 15, right: 16, bottom: 22 },
	{ id: 'prison-tengu-cell', kind: 'arena', left: 6, top: 23, right: 15, bottom: 32 },
] as const)

/** `setMapStart`; transitions are added by the phase builder, not here. */
function paintPrisonStart(grid: Grid): void {
	fill(grid, 0, 0, PRISON_WIDTH, PRISON_HEIGHT, T.WALL)

	fillRect(grid, PRISON_ENTRANCE_ROOM, T.WALL)
	fillRectInset(grid, PRISON_ENTRANCE_ROOM, 1, T.EMPTY)
	put(grid, 10, 4, T.ENTRANCE)

	fillRect(grid, PRISON_START_HALLWAY, T.WALL)
	fillRectInset(grid, PRISON_START_HALLWAY, 1, T.EMPTY)
	put(grid, PRISON_START_HALLWAY.left + 1, PRISON_START_HALLWAY.top, T.DOOR)

	for (const room of PRISON_START_CELLS) {
		fillRect(grid, room, T.WALL)
		fillRectInset(grid, room, 1, T.EMPTY)
	}

	put(grid, PRISON_START_HALLWAY.left, PRISON_START_HALLWAY.top + 5, T.DOOR)
	put(grid, PRISON_START_HALLWAY.right - 1, PRISON_START_HALLWAY.top + 5, T.DOOR)
	put(grid, PRISON_START_HALLWAY.left, PRISON_START_HALLWAY.top + 11, T.DOOR)
	put(grid, PRISON_START_HALLWAY.right - 1, PRISON_START_HALLWAY.top + 11, T.DOOR)

	fillRect(grid, PRISON_TENGU_CELL, T.WALL)
	fillRectInset(grid, PRISON_TENGU_CELL, 1, T.EMPTY)
	put(grid, PRISON_TENGU_CELL.left + 4, PRISON_TENGU_CELL.top, T.LOCKED_DOOR)

	for (const cell of PRISON_START_TORCHES) putCell(grid, cell, T.WALL_DECO)

	// Omitted: addCagesToCells() rolls up to five random REGION_DECO cells on
	// the current depth's RNG.
}

/** `setMapPause`: start map with the entrance sealed and a shortcut carved. */
function paintPrisonPause(grid: Grid): void {
	paintPrisonStart(grid)
	put(grid, PRISON_TENGU_CELL.left + 4, PRISON_TENGU_CELL.top, T.DOOR)

	const cell = PRISON_START_CELLS[1]!
	fill(grid, cell.left, cell.top + 3, 1, 7, T.EMPTY)
	fill(grid, cell.left + 2, cell.top + 2, 3, 10, T.EMPTY)

	fillRect(grid, PRISON_ENTRANCE_ROOM, T.WALL)
	put(grid, PRISON_START_HALLWAY.left + 1, PRISON_START_HALLWAY.top, T.EMPTY)
	put(grid, PRISON_START_HALLWAY.left + 1, PRISON_START_HALLWAY.top + 1, T.DOOR)
}

/** `setMapArena`: only the inset ellipse exists; all transitions are cleared. */
function paintPrisonArena(grid: Grid): void {
	fill(grid, 0, 0, PRISON_WIDTH, PRISON_HEIGHT, T.WALL)
	fillRect(grid, PRISON_ARENA, T.WALL)
	fillEllipse(grid, PRISON_ARENA.left + 1, PRISON_ARENA.top + 1, 13, 13, T.EMPTY)
}

/** `setMapEnd`: start map plus the endMap block copied from (11, 9). */
function paintPrisonEnd(grid: Grid): void {
	fill(grid, 0, 0, PRISON_WIDTH, PRISON_HEIGHT, T.WALL)
	paintPrisonStart(grid)
	put(grid, PRISON_TENGU_CELL.left + 4, PRISON_TENGU_CELL.top, T.DOOR)

	for (let row = 0; row < 23; row++) {
		for (let col = 0; col < 14; col++) {
			put(
				grid,
				PRISON_END_START_X + col,
				PRISON_END_START_Y + row,
				PRISON_END_MAP[row * 14 + col]!,
			)
		}
	}
	// Omitted: addCagesToCells(), ExitVisual/ExitVisualWalls custom tilemaps.
}

function prisonTransitions(withExit: boolean): BossLevelTransition[] {
	const transitions: BossLevelTransition[] = [
		{
			kind: 'entrance',
			centerCell: PRISON_ENTRANCE_CELL,
			cells: Object.freeze([PRISON_ENTRANCE_CELL]),
			destinationDepth: 9,
			destinationBranch: 0,
		},
	]
	if (withExit) {
		transitions.push({
			kind: 'exit',
			centerCell: PRISON_EXIT_CELL,
			cells: Object.freeze(transitionCells(PRISON_EXIT_RECT, PRISON_WIDTH)),
			destinationDepth: 11,
			destinationBranch: 0,
		})
	}
	return transitions
}

const PRISON_START_LANDMARKS: readonly BossLevelLandmark[] = Object.freeze([
	{
		id: 'prison-tengu-door',
		kind: 'door',
		cells: Object.freeze([PRISON_TENGU_DOOR]),
		note: 'LOCKED_DOOR at build; needs the depth-10 IronKey. Re-locked when the fight starts.',
	},
	{
		id: 'prison-start-doors',
		kind: 'door',
		cells: Object.freeze([
			cellOf(PRISON_WIDTH, 10, 7),
			cellOf(PRISON_WIDTH, 9, 12),
			cellOf(PRISON_WIDTH, 11, 12),
			cellOf(PRISON_WIDTH, 9, 18),
			cellOf(PRISON_WIDTH, 11, 18),
		]),
	},
	{
		id: 'prison-start-torches',
		kind: 'torch',
		cells: PRISON_START_TORCHES,
		note: 'WALL_DECO torches from setMapStart().',
	},
	{
		id: 'prison-tengu-cell',
		kind: 'arena',
		cells: Object.freeze([PRISON_TENGU_CELL_CENTER]),
		note: 'Tengu first appears at the cell center when the hero crosses y > 23.',
	},
])

const PRISON_OMITTED: readonly string[] = Object.freeze([
	'Level.create pre-build feeling roll and RNG consumption',
	'addCagesToCells random REGION_DECO cells',
	'placeTrapsInTenguCell randomized TenguDartTrap patch',
	'IronKey and bones item spawns',
	'hero/Tengu relocation, sealing and boss-fight sequencing',
	'ExitVisual/ExitVisualWalls custom tilemaps',
])

/**
 * Build one map state of depth 10. Upstream rewrites the same 32x32 map four
 * times; each state is a separate immutable snapshot here.
 */
export function buildPrisonBossLevel(phase: PrisonBossPhase = 'start'): BossLevelLayout {
	const grid = makeGrid(PRISON_WIDTH, PRISON_HEIGHT)
	let entranceCell: Cell | null = null
	let exitCell: Cell | null = null
	let transitions: BossLevelTransition[] = []
	let bossSpawns: BossSpawnPoint[] = []
	let addSpawns: BossSpawnPoint[] = []
	let rooms: BossLevelRoom[] = [...PRISON_START_ROOMS]
	let landmarks: BossLevelLandmark[] = [...PRISON_START_LANDMARKS]
	let omitted: readonly string[] = PRISON_OMITTED

	switch (phase) {
		case 'start': {
			paintPrisonStart(grid)
			entranceCell = PRISON_ENTRANCE_CELL
			// Upstream adds a REGULAR_EXIT transition in the walls for
			// consistency with other levels; it is not a usable exit here.
			transitions = prisonTransitions(true)
			bossSpawns = [
				{
					typeId: MOB_IDS.tengu,
					cell: PRISON_TENGU_CELL_CENTER,
					kind: 'boss',
					note: 'Placed by progress() when the hero enters the tengu cell.',
				},
			]
			landmarks = [
				...landmarks,
				{
					id: 'prison-hidden-exit-stairs',
					kind: 'exit',
					cells: Object.freeze(transitionCells(PRISON_EXIT_RECT, PRISON_WIDTH)),
					note: 'Exit transition rect exists in the walls; only the end map has real EXIT tiles.',
				},
			]
			break
		}
		case 'pause': {
			paintPrisonPause(grid)
			// setMapPause() clears all transitions and seals the entrance.
			rooms = [
				...PRISON_START_ROOMS,
				{ id: 'prison-pause-passage', kind: 'corridor', left: 11, top: 11, right: 16, bottom: 21 },
			]
			break
		}
		case 'arena': {
			paintPrisonArena(grid)
			rooms = [{ id: 'prison-tengu-arena-ellipse', kind: 'arena', left: 3, top: 1, right: 18, bottom: 16 }]
			landmarks = [
				{
					id: 'prison-arena-floor',
					kind: 'arena',
					cells: Object.freeze([PRISON_ARENA_TENGU_CELL]),
					note: 'Inset ellipse floor; Tengu appears at (10, 3).',
				},
			]
			bossSpawns = [
				{
					typeId: MOB_IDS.tengu,
					cell: PRISON_ARENA_TENGU_CELL,
					kind: 'boss',
					note: 'progress() FIGHT_PAUSE places Tengu here.',
				},
			]
			omitted = Object.freeze([
				...PRISON_OMITTED,
				'pauseSafeArea item/char preservation and camera/visual reset',
			])
			break
		}
		case 'end': {
			paintPrisonEnd(grid)
			entranceCell = PRISON_ENTRANCE_CELL
			exitCell = PRISON_EXIT_CELL
			transitions = prisonTransitions(true)
			rooms = [
				...PRISON_START_ROOMS,
				{ id: 'prison-end-hall', kind: 'exit', left: 11, top: 9, right: 25, bottom: 32 },
			]
			bossSpawns = [
				{
					typeId: MOB_IDS.tengu,
					cell: PRISON_TENGU_CELL_CENTER,
					kind: 'boss',
					note: 'Tengu is moved here and killed as the end map is installed.',
				},
			]
			landmarks = [
				...landmarks,
				{
					id: 'prison-exit-stairs',
					kind: 'exit',
					cells: Object.freeze([
						cellOf(PRISON_WIDTH, 22, 15),
						cellOf(PRISON_WIDTH, 23, 15),
						cellOf(PRISON_WIDTH, 22, 16),
						cellOf(PRISON_WIDTH, 23, 16),
						cellOf(PRISON_WIDTH, 22, 17),
						cellOf(PRISON_WIDTH, 23, 17),
					]),
					note: 'EXIT tiles of endMap; the transition rect also covers wall cells.',
				},
				{
					id: 'prison-end-chasm',
					kind: 'chasm',
					cells: Object.freeze(
						[...grid.terrain.keys()].filter(cell => grid.terrain[cell] === T.CHASM),
					),
					note: 'CHASM (pit) cells around the exit stairs.',
				},
			]
			break
		}
		default: {
			throw new RangeError(`unknown PrisonBossLevel phase: ${String(phase)}`)
		}
	}

	return finalize({
		depth: 10,
		typeId: 'level:prison-boss',
		tileset: 'prison',
		phase,
		grid,
		entranceCell,
		exitCell,
		transitions,
		bossSpawns,
		addSpawns,
		rooms,
		landmarks,
		omitted,
	})
}

/* ========================================================================== */
/* Depth 15 — CavesBossLevel (DM-300)                                         */
/* ========================================================================== */

const CAVES_WIDTH = 33
const CAVES_HEIGHT = 42
const CAVES_ARENA = rect(5, 14, 28, 37)
const CAVES_GATE = rect(14, 13, 19, 14)
const CAVES_ENTRANCE_CELL = cellOf(CAVES_WIDTH, 16, 25)
const CAVES_EXIT_CELL = cellOf(CAVES_WIDTH, 16, 2)
const CAVES_EXIT_RECT = rect(14, 0, 18, 2)
/**
 * `CavesBossLevel.pylonPositions`; these four EMPTY_SP pedestals are also the
 * build() reachability check targets.
 */
const CAVES_PYLON_CELLS: readonly Cell[] = Object.freeze([
	cellOf(CAVES_WIDTH, 4, 13),
	cellOf(CAVES_WIDTH, 28, 13),
	cellOf(CAVES_WIDTH, 4, 37),
	cellOf(CAVES_WIDTH, 28, 37),
])
/**
 * DM300's position is rolled inside mainArena (openSpace, not EMPTY_SP,
 * unoccupied). (16,15) is a representative valid cell; integration must roll.
 */
const CAVES_BOSS_CELL = cellOf(CAVES_WIDTH, 16, 15)

const CAVES_ENTRANCE_VARIANTS: readonly (readonly number[])[] = Object.freeze([
	Object.freeze([
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, NONE, T.WALL, T.EMPTY, T.WALL, T.WALL,
		NONE, NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL,
		NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY,
		NONE, NONE, T.EMPTY, T.EMPTY, T.EMPTY, T.WALL, T.WALL, T.EMPTY,
		NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.WALL, T.EMPTY, T.EMPTY,
		NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY,
	] as const),
	Object.freeze([
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, NONE, NONE, T.EMPTY, T.EMPTY, T.EMPTY,
		NONE, NONE, NONE, T.WALL, T.EMPTY, T.WALL, T.WALL, T.EMPTY,
		NONE, NONE, NONE, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY,
		NONE, NONE, T.EMPTY, T.WALL, T.EMPTY, T.WALL, T.WALL, T.EMPTY,
		NONE, NONE, T.EMPTY, T.WALL, T.EMPTY, T.WALL, T.EMPTY, T.EMPTY,
		NONE, NONE, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY,
	] as const),
	Object.freeze([
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL,
		NONE, NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL,
		NONE, NONE, NONE, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY,
		NONE, NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.WALL, T.EMPTY,
		NONE, NONE, NONE, T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.EMPTY,
	] as const),
	Object.freeze([
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE,
		NONE, NONE, NONE, NONE, NONE, NONE, NONE, T.EMPTY,
		NONE, NONE, NONE, NONE, NONE, NONE, T.WALL, T.EMPTY,
		NONE, NONE, NONE, NONE, NONE, T.WALL, T.WALL, T.EMPTY,
		NONE, NONE, NONE, NONE, T.WALL, T.WALL, T.WALL, T.EMPTY,
		NONE, NONE, NONE, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY,
		NONE, NONE, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY, T.EMPTY,
		NONE, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY,
	] as const),
])

const CAVES_CORNER_VARIANTS: readonly (readonly number[])[] = Object.freeze([
	Object.freeze([
		T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY, T.EMPTY, T.EMPTY, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.WALL,
		T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY, NONE,
		T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE,
		T.WALL, T.EMPTY, T.EMPTY, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.WALL, NONE, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.EMPTY, T.EMPTY, NONE, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE, NONE, NONE, NONE,
	] as const),
	Object.freeze([
		T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY, T.EMPTY,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, NONE, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.WALL, NONE, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.EMPTY, T.EMPTY, NONE, NONE, NONE, NONE, NONE,
	] as const),
	Object.freeze([
		T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY, T.WALL, NONE,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY, T.EMPTY, NONE,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE, NONE, NONE, NONE,
	] as const),
	Object.freeze([
		T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY, T.EMPTY, T.EMPTY, T.WALL, T.WALL, T.WALL,
		T.WALL, T.EMPTY_SP, T.EMPTY_SP, T.EMPTY_SP, T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, NONE,
		T.WALL, T.WALL, T.EMPTY, T.WALL, T.WALL, T.WALL, T.EMPTY, T.EMPTY, NONE, NONE,
		T.WALL, T.WALL, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, T.EMPTY, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, T.EMPTY, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE, NONE, NONE,
		T.WALL, T.WALL, T.WALL, T.WALL, NONE, NONE, NONE, NONE, NONE, NONE,
	] as const),
])

export interface CavesBossLayoutOptions {
	/**
	 * Upstream `Random.oneOf(entranceVariants)`. Default 0 is the canonical
	 * representative; all four are legal upstream outcomes.
	 */
	readonly entranceVariant?: 0 | 1 | 2 | 3
	/** Upstream `Random.oneOf(cornerVariants)`. Default 0 is canonical. */
	readonly cornerVariant?: 0 | 1 | 2 | 3
}

function paintCavesEntrance(grid: Grid, variant: number): void {
	const entrance = CAVES_ENTRANCE_CELL
	let nw = entrance - 7 - 7 * CAVES_WIDTH
	let ne = entrance + 7 - 7 * CAVES_WIDTH
	let se = entrance + 7 + 7 * CAVES_WIDTH
	let sw = entrance - 7 + 7 * CAVES_WIDTH
	const tiles = CAVES_ENTRANCE_VARIANTS[variant]!
	for (let i = 0; i < tiles.length; i++) {
		if (i % 8 === 0 && i !== 0) {
			nw += CAVES_WIDTH - 8
			ne += CAVES_WIDTH + 8
			se -= CAVES_WIDTH - 8
			sw -= CAVES_WIDTH + 8
		}
		const tile = tiles[i]!
		if (tile !== NONE) {
			putCell(grid, nw, tile)
			putCell(grid, ne, tile)
			putCell(grid, se, tile)
			putCell(grid, sw, tile)
		}
		nw++
		ne--
		sw++
		se--
	}
	putCell(grid, entrance, T.ENTRANCE)
}

function paintCavesCorners(grid: Grid, variant: number): void {
	let nw = 2 + 11 * CAVES_WIDTH
	let ne = 30 + 11 * CAVES_WIDTH
	let se = 30 + 39 * CAVES_WIDTH
	let sw = 2 + 39 * CAVES_WIDTH
	const tiles = CAVES_CORNER_VARIANTS[variant]!
	for (let i = 0; i < tiles.length; i++) {
		if (i % 10 === 0 && i !== 0) {
			nw += CAVES_WIDTH - 10
			ne += CAVES_WIDTH + 10
			se -= CAVES_WIDTH - 10
			sw -= CAVES_WIDTH + 10
		}
		const tile = tiles[i]!
		if (tile !== NONE) {
			putCell(grid, nw, tile)
			putCell(grid, ne, tile)
			putCell(grid, se, tile)
			putCell(grid, sw, tile)
		}
		nw++
		ne--
		sw++
		se--
	}
}

const CAVES_ROOMS: readonly BossLevelRoom[] = Object.freeze([
	{ id: 'caves-diggable-area', kind: 'arena', left: 2, top: 11, right: 31, bottom: 40 },
	{ id: 'caves-main-arena', kind: 'arena', left: 5, top: 14, right: 28, bottom: 37 },
	{ id: 'caves-gate', kind: 'boss-room', left: 14, top: 13, right: 19, bottom: 14 },
	{ id: 'caves-entrance-cross', kind: 'entrance', left: 9, top: 18, right: 24, bottom: 33 },
	{ id: 'caves-exit-bridge', kind: 'exit', left: 14, top: 0, right: 19, bottom: 13 },
	{ id: 'caves-exit-stairs', kind: 'exit', left: 15, top: 0, right: 18, bottom: 3 },
] as const)

function buildCavesLandmarks(grid: Grid): BossLevelLandmark[] {
	const gateCells: number[] = []
	for (let y = CAVES_GATE.top; y < CAVES_GATE.bottom; y++) {
		for (let x = CAVES_GATE.left; x < CAVES_GATE.right; x++) gateCells.push(cellOf(CAVES_WIDTH, x, y))
	}
	const bridgeCells: number[] = []
	for (let y = 3; y <= 12; y++) {
		for (let x = 14; x <= 18; x++) bridgeCells.push(cellOf(CAVES_WIDTH, x, y))
	}
	return [
		{
			id: 'caves-gate',
			kind: 'gate',
			cells: Object.freeze(gateCells),
			note: 'CUSTOM_DECO gate row; becomes EMPTY on unseal after DM-300 dies.',
		},
		{
			id: 'caves-pylons',
			kind: 'pylon',
			cells: CAVES_PYLON_CELLS,
			note: 'Fixed EMPTY_SP pylon pedestals outside the arena ellipse.',
		},
		{
			id: 'caves-exit-bridge',
			kind: 'bridge',
			cells: Object.freeze(bridgeCells),
			note: 'Chasm bridge: 5-wide EMPTY corridor with STATUE rows at y=5,7,9 and a 1-wide EMPTY_SP walkway at x=16.',
		},
		{
			id: 'caves-exit-stairs',
			kind: 'exit',
			cells: Object.freeze(transitionCells(CAVES_EXIT_RECT, CAVES_WIDTH)),
			note: 'EXIT tiles at y=0..2, x=15..17.',
		},
		{
			id: 'caves-main-arena-ellipse',
			kind: 'arena',
			cells: Object.freeze([CAVES_BOSS_CELL, CAVES_ENTRANCE_CELL]),
			note: 'Inset-free fillEllipse over mainArena; entrance sits inside the arena.',
		},
		{
			id: 'caves-chasm',
			kind: 'chasm',
			cells: Object.freeze(
				[...grid.terrain.keys()].filter(cell => grid.terrain[cell] === T.CHASM),
			),
		},
	]
}

const CAVES_OMITTED: readonly string[] = Object.freeze([
	'Level.create pre-build feeling roll and RNG consumption',
	'Patch-generated WATER and random INACTIVE_TRAP cells inside mainArena',
	'CavesPainter random EMPTY_DECO/WALL_DECO decoration',
	'random DM300 open-arena spawn cell (canonical cell exported)',
	'random entrance/corner variant choice (explicit options exported)',
	'bones item spawn',
	'CityEntrance/EntranceTerrain/EntranceOverhang/ArenaVisuals custom tilemaps',
	'PylonEnergy blob and pylon activation rules',
])

/** Build depth 15 (CavesBossLevel / DM-300). */
export function buildCavesBossLevel(options: CavesBossLayoutOptions = {}): BossLevelLayout {
	const entranceVariant = options.entranceVariant ?? 0
	const cornerVariant = options.cornerVariant ?? 0
	if (![0, 1, 2, 3].includes(entranceVariant)) {
		throw new RangeError(`CavesBossLevel entrance variant must be 0-3, got ${String(entranceVariant)}`)
	}
	if (![0, 1, 2, 3].includes(cornerVariant)) {
		throw new RangeError(`CavesBossLevel corner variant must be 0-3, got ${String(cornerVariant)}`)
	}

	const grid = makeGrid(CAVES_WIDTH, CAVES_HEIGHT)

	// build(): gate, arena ellipse, then random water/traps (omitted here).
	fillRect(grid, CAVES_GATE, T.CUSTOM_DECO)
	fillEllipse(grid, CAVES_ARENA.left, CAVES_ARENA.top, 23, 23, T.EMPTY)

	// buildEntrance() then buildCorners(); both use Random.oneOf upstream.
	paintCavesEntrance(grid, entranceVariant)
	paintCavesCorners(grid, cornerVariant)

	// Exit area above the arena, after CavesPainter (decoration omitted).
	fill(grid, 0, 3, CAVES_WIDTH, 4, T.CHASM)
	fill(grid, 6, 7, 21, 1, T.CHASM)
	fill(grid, 9, 3, 1, 6, T.REGION_DECO_ALT)
	fill(grid, 23, 3, 1, 6, T.REGION_DECO_ALT)
	fill(grid, 10, 8, 13, 1, T.CHASM)
	fill(grid, 12, 9, 9, 1, T.CHASM)
	fill(grid, 13, 10, 7, 1, T.CHASM)
	fill(grid, 14, 3, 5, 10, T.EMPTY)

	fill(grid, 15, 2, 3, 3, T.EMPTY_SP)
	fill(grid, 15, 5, 3, 1, T.STATUE)
	fill(grid, 15, 7, 3, 1, T.STATUE)
	fill(grid, 15, 9, 3, 1, T.STATUE)
	fill(grid, 16, 5, 1, 6, T.EMPTY_SP)
	fill(grid, 15, 0, 3, 3, T.EXIT)

	const pylonSpawns: BossSpawnPoint[] = CAVES_PYLON_CELLS.map(cell => ({
		typeId: MOB_IDS.pylon,
		cell,
		kind: 'add',
		note: 'createMobs() places all four pylons at fixed cells.',
	}))

	return finalize({
		depth: 15,
		typeId: 'level:caves-boss',
		tileset: 'caves',
		phase: 'main',
		grid,
		entranceCell: CAVES_ENTRANCE_CELL,
		exitCell: CAVES_EXIT_CELL,
		transitions: [
			{
				kind: 'entrance',
				centerCell: CAVES_ENTRANCE_CELL,
				cells: Object.freeze([CAVES_ENTRANCE_CELL]),
				destinationDepth: 14,
				destinationBranch: 0,
			},
			{
				kind: 'exit',
				centerCell: CAVES_EXIT_CELL,
				cells: Object.freeze(transitionCells(CAVES_EXIT_RECT, CAVES_WIDTH)),
				destinationDepth: 16,
				destinationBranch: 0,
			},
		],
		bossSpawns: [
			{
				typeId: MOB_IDS.dm300,
				cell: CAVES_BOSS_CELL,
				kind: 'boss',
				note: 'seal() rolls a random open mainArena cell; this is one valid canonical cell.',
			},
		],
		addSpawns: pylonSpawns,
		rooms: CAVES_ROOMS,
		landmarks: buildCavesLandmarks(grid),
		omitted: CAVES_OMITTED,
	})
}

/* ========================================================================== */
/* Depth 20 — CityBossLevel (Dwarf King)                                      */
/* ========================================================================== */

const CITY_WIDTH = 15
const CITY_HEIGHT = 48
const CITY_ENTRY = rect(1, 37, 14, 48)
const CITY_ARENA = rect(1, 25, 14, 38)
const CITY_END = rect(0, 0, 15, 22)

const CITY_BOTTOM_DOOR = 7 + (CITY_ARENA.bottom - 1) * CITY_WIDTH
const CITY_TOP_DOOR = 7 + CITY_ARENA.top * CITY_WIDTH
const CITY_ENTRANCE_CELL = cellOf(CITY_WIDTH, 7, 44)
const CITY_EXIT_CELL = cellOf(CITY_WIDTH, 7, 8)
const CITY_EXIT_RECT = rect(4, 4, 10, 8)
const CITY_THRONE_CELL = cellOf(CITY_WIDTH, 7, 31)
const CITY_PEDESTAL_CELLS: readonly Cell[] = Object.freeze([
	cellOf(CITY_WIDTH, 4, 28),
	cellOf(CITY_WIDTH, 10, 28),
	cellOf(CITY_WIDTH, 10, 34),
	cellOf(CITY_WIDTH, 4, 34),
])
/**
 * `CityBossLevel`: `impShop.set(end.left+3, end.top+12, end.left+11, end.top+20)`.
 * The stored `Rect` spans 8x8, but `Room.width()/height()` add one (inclusive
 * right/bottom) so the room is 9x9 to `Room.center()`/`inside()`/the spiral
 * filler, whose last column/row is `right-1`/`bottom-1`.
 */
export const CITY_IMP_SHOP_BOUNDS = Object.freeze({ left: 3, top: 12, right: 11, bottom: 20 })

const CITY_IMP_SHOP = rect(CITY_IMP_SHOP_BOUNDS.left, CITY_IMP_SHOP_BOUNDS.top, CITY_IMP_SHOP_BOUNDS.right, CITY_IMP_SHOP_BOUNDS.bottom)

/**
 * `ImpShopRoom.placeShopkeeper()` scans `getPoints()` for the PEDESTAL, which
 * `CityBossLevel` paints at the deterministic room center (span 8 is even, so
 * `Room.center()` consumes no `Random.Int(2)`).
 */
export const CITY_IMP_SHOP_CENTER = cellOf(CITY_WIDTH, 7, 16)

const CITY_ROOMS: readonly BossLevelRoom[] = Object.freeze([
	{ id: 'city-entry-room', kind: 'entrance', left: 1, top: 37, right: 14, bottom: 48 },
	{ id: 'city-boss-arena', kind: 'boss-room', left: 1, top: 25, right: 14, bottom: 38 },
	{ id: 'city-exit-hall', kind: 'exit', left: 0, top: 0, right: 15, bottom: 22 },
	{ id: 'city-imp-shop', kind: 'shop', left: 3, top: 12, right: 11, bottom: 20 },
] as const)

const CITY_OMITTED: readonly string[] = Object.freeze([
	'Level.create pre-build feeling roll and RNG consumption',
	'CityPainter random EMPTY_DECO/WALL_DECO decoration',
	'DwarfKing pedestal choice (getSummoningPos is random among four)',
	'bones item spawn',
	'CustomGroundVisuals/CustomTerrainVisuals/CustomWallVisuals tilemaps',
])

/** Build depth 20 (CityBossLevel / Dwarf King). */
export function buildCityBossLevel(): BossLevelLayout {
	const grid = makeGrid(CITY_WIDTH, CITY_HEIGHT)

	// Entrance room.
	fillRect(grid, CITY_ENTRY, T.WALL)
	fillRectInset(grid, CITY_ENTRY, 1, T.BOOKSHELF)
	fillRectInset(grid, CITY_ENTRY, 2, T.EMPTY)
	fill(grid, CITY_ENTRY.left + 3, CITY_ENTRY.top + 3, 1, 5, T.BOOKSHELF)
	fill(grid, CITY_ENTRY.right - 4, CITY_ENTRY.top + 3, 1, 5, T.BOOKSHELF)
	put(grid, CITY_ENTRY.left + 5, CITY_ENTRY.top + 1, T.REGION_DECO)
	put(grid, CITY_ENTRY.left + 7, CITY_ENTRY.top + 1, T.REGION_DECO)

	const entryCenter = { x: 7, y: 42 }
	fill(grid, entryCenter.x - 1, entryCenter.y - 2, 3, 1, T.STATUE)
	fill(grid, entryCenter.x - 1, entryCenter.y, 3, 1, T.STATUE)
	fill(grid, entryCenter.x - 1, entryCenter.y + 2, 3, 1, T.STATUE)
	fill(grid, entryCenter.x, CITY_ENTRY.top + 1, 1, 6, T.CUSTOM_DECO_EMPTY)
	put(grid, entryCenter.x, CITY_ENTRY.top, T.DOOR)
	put(grid, entryCenter.x, entryCenter.y + 2, T.ENTRANCE)

	// Dwarf King's throne room.
	fillDiamond(grid, CITY_ARENA.left + 1, CITY_ARENA.top + 1, 11, 11, T.EMPTY)
	fillRectInset(grid, CITY_ARENA, 5, T.CUSTOM_DECO_EMPTY)
	fillRectInset(grid, CITY_ARENA, 6, T.CUSTOM_DECO)

	const arenaCenter = { x: 7, y: 31 }
	put(grid, arenaCenter.x - 3, arenaCenter.y, T.STATUE)
	put(grid, arenaCenter.x - 4, arenaCenter.y, T.STATUE)
	put(grid, arenaCenter.x + 3, arenaCenter.y, T.STATUE)
	put(grid, arenaCenter.x + 4, arenaCenter.y, T.STATUE)
	for (const cell of CITY_PEDESTAL_CELLS) putCell(grid, cell, T.PEDESTAL)
	fill(grid, arenaCenter.x, arenaCenter.y + 2, 1, 4, T.CUSTOM_DECO_EMPTY)
	put(grid, arenaCenter.x, CITY_ARENA.top, T.LOCKED_DOOR)

	// Exit hallway above the arena.
	fillRect(grid, CITY_END, T.CHASM)
	fill(grid, CITY_END.left + 4, CITY_END.top + 5, 7, 18, T.EMPTY)
	fill(grid, CITY_END.left + 4, CITY_END.top + 5, 7, 4, T.EXIT)

	// Imp shop room: ImpShopRoom.paint() only rolls stock, so its floor is the
	// exit hallway floor already painted above.
	putCell(grid, CITY_IMP_SHOP_CENTER, T.PEDESTAL)
	put(grid, CITY_IMP_SHOP.left + 2, CITY_IMP_SHOP.top, T.STATUE)
	put(grid, CITY_IMP_SHOP.left + 6, CITY_IMP_SHOP.top, T.STATUE)

	fill(grid, CITY_END.left + 5, CITY_END.bottom + 1, 5, 1, T.EMPTY)
	fill(grid, CITY_END.left + 6, CITY_END.bottom + 2, 3, 1, T.EMPTY)

	// Pillars last, no decoration on these.
	fill(grid, CITY_END.left + 1, CITY_END.top + 2, 2, 2, T.WALL)
	fill(grid, CITY_END.left + 1, CITY_END.top + 7, 2, 2, T.WALL)
	fill(grid, CITY_END.left + 1, CITY_END.top + 12, 2, 2, T.WALL)
	fill(grid, CITY_END.left + 1, CITY_END.top + 17, 2, 2, T.WALL)
	fill(grid, CITY_END.right - 3, CITY_END.top + 2, 2, 2, T.WALL)
	fill(grid, CITY_END.right - 3, CITY_END.top + 7, 2, 2, T.WALL)
	fill(grid, CITY_END.right - 3, CITY_END.top + 12, 2, 2, T.WALL)
	fill(grid, CITY_END.right - 3, CITY_END.top + 17, 2, 2, T.WALL)

	const summonAnchors: BossSpawnPoint[] = CITY_PEDESTAL_CELLS.map(cell => ({
		typeId: MOB_IDS.dwarfKing,
		cell,
		kind: 'summon-anchor',
		note: 'DwarfKing.getSummoningPos() picks a random clear pedestal; actual summon type is chosen by AI.',
	}))

	return finalize({
		depth: 20,
		typeId: 'level:city-boss',
		tileset: 'city',
		phase: 'main',
		grid,
		entranceCell: CITY_ENTRANCE_CELL,
		exitCell: CITY_EXIT_CELL,
		transitions: [
			{
				kind: 'entrance',
				centerCell: CITY_ENTRANCE_CELL,
				cells: Object.freeze([CITY_ENTRANCE_CELL]),
				destinationDepth: 19,
				destinationBranch: 0,
			},
			{
				kind: 'exit',
				centerCell: CITY_EXIT_CELL,
				cells: Object.freeze(transitionCells(CITY_EXIT_RECT, CITY_WIDTH)),
				destinationDepth: 21,
				destinationBranch: 0,
			},
		],
		bossSpawns: [
			{
				typeId: MOB_IDS.dwarfKing,
				cell: CITY_THRONE_CELL,
				kind: 'boss',
				note: 'seal() places the king on the CUSTOM_DECO throne tile; GameScene.add does not require passable.',
			},
		],
		addSpawns: summonAnchors,
		rooms: CITY_ROOMS,
		landmarks: [
			{
				id: 'city-throne',
				kind: 'throne',
				cells: Object.freeze([CITY_THRONE_CELL]),
				note: 'CUSTOM_DECO throne tile at arena.center(); also CityBossLevel.throne static.',
			},
			{
				id: 'city-summoning-pedestals',
				kind: 'pedestal',
				cells: CITY_PEDESTAL_CELLS,
				note: 'arena.center() +/-3 on each axis; DwarfKing summon targets.',
			},
			{
				id: 'city-arena-doors',
				kind: 'door',
				cells: Object.freeze([CITY_BOTTOM_DOOR, CITY_TOP_DOOR]),
				note: 'bottom door is DOOR at build, top door LOCKED_DOOR until the king dies (unseal sets both to DOOR).',
			},
			{
				id: 'city-imp-shop-pedestal',
				kind: 'pedestal',
				cells: Object.freeze([CITY_IMP_SHOP_CENTER]),
				note: 'Imp shopkeeper/stock anchor; shop appears only after the boss and Imp quest gate.',
			},
			{
				id: 'city-exit-stairs',
				kind: 'exit',
				cells: Object.freeze(transitionCells(CITY_EXIT_RECT, CITY_WIDTH)),
				note: 'EXIT tiles at y=5..8, x=4..10; transition rect also covers the CHASM row y=4.',
			},
			{
				id: 'city-exit-chasm',
				kind: 'chasm',
				cells: Object.freeze(
					[...grid.terrain.keys()].filter(cell => grid.terrain[cell] === T.CHASM),
				),
			},
		],
		omitted: CITY_OMITTED,
	})
}

/* ========================================================================== */
/* Depth 25 — HallsBossLevel (Yog-Dzewa)                                      */
/* ========================================================================== */

const HALLS_WIDTH = 32
const HALLS_HEIGHT = 32
const HALLS_ROOM_LEFT = HALLS_WIDTH / 2 - 4 // 12
const HALLS_ROOM_RIGHT = HALLS_WIDTH / 2 + 4 // 20
const HALLS_ROOM_TOP = 8
const HALLS_ROOM_BOTTOM = HALLS_ROOM_TOP + 8 // 16
const HALLS_EXIT_CELL = cellOf(HALLS_WIDTH, 16, 9)
const HALLS_BOSS_CELL = HALLS_EXIT_CELL + HALLS_WIDTH * 3
/** YogDzewa.addFist() spawns at exit+width, with +/-1 fallbacks. */
const HALLS_FIST_CELLS: readonly Cell[] = Object.freeze([
	HALLS_EXIT_CELL + HALLS_WIDTH,
	HALLS_EXIT_CELL + HALLS_WIDTH - 1,
	HALLS_EXIT_CELL + HALLS_WIDTH + 1,
])
const HALLS_EXIT_RECT = rect(15, 8, 17, 9)

/**
 * Upstream rolls each column's top/bottom in these ranges:
 *   i=0/4: top 7..11, bottom 18..22
 *   i=1/3: top 3..7,  bottom 22..26
 *   i=2:   top 2..5,  bottom 24..28
 * These canonical in-range values keep the level deterministic.
 */
const HALLS_DEFAULT_COLUMN_TOPS: readonly [number, number, number, number, number] = Object.freeze([
	9, 5, 3, 5, 9,
] as const)
const HALLS_DEFAULT_COLUMN_BOTTOMS: readonly [number, number, number, number, number] = Object.freeze([
	20, 24, 26, 24, 20,
] as const)

export interface HallsBossLayoutOptions {
	/** Override upstream's random column top rows (5 entries, in-range). */
	readonly columnTops?: readonly [number, number, number, number, number]
	/** Override upstream's random column bottom rows (5 entries, in-range). */
	readonly columnBottoms?: readonly [number, number, number, number, number]
}

function hallsRooms(
	tops: readonly [number, number, number, number, number],
	bottoms: readonly [number, number, number, number, number],
): BossLevelRoom[] {
	const rooms: BossLevelRoom[] = []
	for (let i = 0; i < 5; i++) {
		rooms.push({
			id: `halls-column-${i}`,
			kind: 'corridor',
			left: 4 + i * 5,
			top: tops[i]!,
			right: 9 + i * 5,
			bottom: bottoms[i]! + 1,
		})
	}
	rooms.push(
		{ id: 'halls-arena-chamber', kind: 'arena', left: 12, top: 8, right: 21, bottom: 17 },
		{ id: 'halls-inner-sanctum', kind: 'boss-room', left: 15, top: 10, right: 18, bottom: 14 },
	)
	return rooms
}

const HALLS_OMITTED: readonly string[] = Object.freeze([
	'Level.create pre-build feeling roll and RNG consumption',
	'random 5-column top/bottom ranges (canonical in-range options exported)',
	'first Patch pass (STATUE / REGION_DECO) inside the random columns',
	'second Patch pass (WATER over EMPTY/STATUE/REGION_DECO)',
	'random EMPTY_DECO and REGION_DECO_ALT conversion',
	'bones item spawn',
	'CenterPieceVisuals/CenterPieceWalls custom tilemaps and exit-seal visuals',
	'YogDzewa fist type pairs and summon waves',
])

function buildHallsLandmarks(sealedTerrain: readonly number[]): BossLevelLandmark[] {
	const wallDecoCells: number[] = []
	const chamberFloorCells: number[] = []
	for (let y = HALLS_ROOM_TOP; y < HALLS_ROOM_BOTTOM; y++) {
		for (let x = HALLS_ROOM_LEFT; x < HALLS_ROOM_RIGHT; x++) {
			const cell = cellOf(HALLS_WIDTH, x, y)
			const tile = sealedTerrain[cell]
			if (tile === T.WALL_DECO) wallDecoCells.push(cell)
			else if (tile === T.EMPTY_SP) chamberFloorCells.push(cell)
		}
	}
	return [
		{
			id: 'halls-chamber-walls',
			kind: 'chamber',
			cells: Object.freeze(wallDecoCells),
			note: 'WALL_DECO rows y=8..9 and corners at y=15..16; the exit is sealed inside the top row until unseal.',
		},
		{
			id: 'halls-chamber-floor',
			kind: 'chamber',
			cells: Object.freeze(chamberFloorCells),
			note: '9x9 EMPTY_SP chamber minus WALL_DECO rows and the inner EMPTY sanctum.',
		},
		{
			id: 'halls-inner-sanctum',
			kind: 'arena',
			cells: Object.freeze([HALLS_BOSS_CELL]),
			note: '3x4 EMPTY carve at (15,10) where Yog-Dzewa stands (exit + 3 rows).',
		},
		{
			id: 'halls-exit-seal',
			kind: 'exit',
			cells: Object.freeze([HALLS_EXIT_CELL]),
			note: 'WALL_DECO at build; unseal() writes EXIT here. `terrain` is the revealed state.',
		},
		{
			id: 'halls-fist-spawns',
			kind: 'arena',
			cells: HALLS_FIST_CELLS,
			note: 'YogDzewa.addFist() targets exit+width first, then the two adjacent cells.',
		},
	]
}

/**
 * Build depth 25 (HallsBossLevel / Yog-Dzewa).
 *
 * `terrain` is the post-Yog revealed state (exit at `exitCell` is EXIT), so the
 * exported entrance/exit contract is usable; `sealedTerrain` is the exact
 * build() state, where the exit center is WALL_DECO.
 */
export function buildHallsBossLevel(options: HallsBossLayoutOptions = {}): BossLevelLayout {
	const tops = options.columnTops ?? HALLS_DEFAULT_COLUMN_TOPS
	const bottoms = options.columnBottoms ?? HALLS_DEFAULT_COLUMN_BOTTOMS
	if (tops.length !== 5 || bottoms.length !== 5) {
		throw new RangeError('HallsBossLevel needs exactly five column tops and bottoms')
	}
	for (let i = 0; i < 5; i++) {
		const minTop = i === 2 ? 2 : i === 1 || i === 3 ? 3 : 7
		const maxTop = i === 2 ? 5 : i === 1 || i === 3 ? 7 : 11
		const minBottom = i === 2 ? 24 : i === 1 || i === 3 ? 22 : 18
		const maxBottom = i === 2 ? 28 : i === 1 || i === 3 ? 26 : 22
		if (tops[i]! < minTop || tops[i]! > maxTop) {
			throw new RangeError(`HallsBossLevel column ${i} top out of upstream range`)
		}
		if (bottoms[i]! < minBottom || bottoms[i]! > maxBottom) {
			throw new RangeError(`HallsBossLevel column ${i} bottom out of upstream range`)
		}
		if (bottoms[i]! <= tops[i]!) {
			throw new RangeError(`HallsBossLevel column ${i} bottom must be below its top`)
		}
	}

	const grid = makeGrid(HALLS_WIDTH, HALLS_HEIGHT)
	const entranceCell = cellOf(HALLS_WIDTH, 6 + 2 * 5, bottoms[2]! - 1)

	for (let i = 0; i < 5; i++) {
		fill(grid, 4 + i * 5, tops[i]!, 5, bottoms[i]! - tops[i]! + 1, T.EMPTY)
	}
	putCell(grid, entranceCell, T.ENTRANCE)

	// Central chamber overlay, then deterministic structural paint. Upstream's
	// two random Patch passes and deco rolls are omitted (see `omitted`).
	fill(grid, HALLS_ROOM_LEFT - 1, HALLS_ROOM_TOP - 1, 11, 11, T.EMPTY)
	fill(grid, HALLS_ROOM_LEFT, HALLS_ROOM_TOP, 9, 9, T.EMPTY_SP)
	fill(grid, HALLS_ROOM_LEFT, HALLS_ROOM_TOP, 9, 2, T.WALL_DECO)
	fill(grid, HALLS_ROOM_LEFT, HALLS_ROOM_BOTTOM - 1, 2, 2, T.WALL_DECO)
	fill(grid, HALLS_ROOM_RIGHT - 1, HALLS_ROOM_BOTTOM - 1, 2, 2, T.WALL_DECO)
	fill(grid, HALLS_ROOM_LEFT + 3, HALLS_ROOM_TOP + 2, 3, 4, T.EMPTY)

	const sealedTerrain = Object.freeze([...grid.terrain])
	// unseal(): set(exit(), Terrain.EXIT); everything else stays unchanged.
	putCell(grid, HALLS_EXIT_CELL, T.EXIT)

	return finalize({
		depth: 25,
		typeId: 'level:halls-boss',
		tileset: 'halls',
		phase: 'revealed',
		grid,
		entranceCell,
		exitCell: HALLS_EXIT_CELL,
		transitions: [
			{
				kind: 'entrance',
				centerCell: entranceCell,
				cells: Object.freeze([entranceCell]),
				destinationDepth: 24,
				destinationBranch: 0,
			},
			{
				kind: 'exit',
				centerCell: HALLS_EXIT_CELL,
				cells: Object.freeze(transitionCells(HALLS_EXIT_RECT, HALLS_WIDTH)),
				destinationDepth: 26,
				destinationBranch: 0,
				note: 'LevelTransition default REGULAR_EXIT; depth 26 is the amulet/ascension branch.',
			},
		],
		bossSpawns: [
			{
				typeId: MOB_IDS.yog,
				cell: HALLS_BOSS_CELL,
				kind: 'boss',
				note: 'seal() places Yog-Dzewa at exit() + 3*width.',
			},
		],
		addSpawns: HALLS_FIST_CELLS.map(cell => ({
			typeId: MOB_IDS.yogFist,
			cell,
			kind: 'add' as const,
			note: 'YogDzewa.addFist() preferred spawn (challenge rules may forbid the first cell).',
		})),
		rooms: hallsRooms(tops, bottoms),
		landmarks: buildHallsLandmarks(sealedTerrain),
		omitted: HALLS_OMITTED,
		sealedTerrain,
	})
}

/* ========================================================================== */
/* Dispatcher                                                                 */
/* ========================================================================== */

export interface BuildBossLevelLayoutOptions {
	/** Depth 10 only; ignored for other depths. Defaults to `start`. */
	readonly prisonPhase?: PrisonBossPhase
	readonly caves?: CavesBossLayoutOptions
	readonly halls?: HallsBossLayoutOptions
}

/** Build the layout data for one boss depth (10/15/20/25). */
export function buildBossLevelLayout(
	depth: BossDepth,
	options: BuildBossLevelLayoutOptions = {},
): BossLevelLayout {
	switch (depth) {
		case 10:
			return buildPrisonBossLevel(options.prisonPhase ?? 'start')
		case 15:
			return buildCavesBossLevel(options.caves)
		case 20:
			return buildCityBossLevel()
		case 25:
			return buildHallsBossLevel(options.halls)
		default:
			throw new RangeError(`no boss layout for depth ${String(depth)}`)
	}
}
