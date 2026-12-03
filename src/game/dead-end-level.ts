/*
 * Shattered Dungeon Web — pure map data for the pinned upstream
 * `levels/DeadEndLevel.java`.
 *
 * Upstream reference (pinned upstream commit):
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/DeadEndLevel.java
 *
 * `Dungeon.newLevel()` returns this 7x7 cave room whenever a side branch
 * continues past its last generated depth (branch 1 depth 15/20 after a chasm
 * fall). It has no mobs, no rooms and no random map generation: the whole
 * layout is the literal `build()` body. This module therefore owns no RNG and
 * does not import generation.ts, engine.ts, Vue, DOM or renderer code.
 *
 * Documented RNG boundary: upstream `createItems()` always evaluates
 * `Random.pushGenerator(Random.Long())` before `Bones.get()`. The Web port does
 * not yet model `Bones` floor drops (the same gap exists for every generated
 * floor), so that one `Long` draw is intentionally not reproduced. It cannot
 * change the fixed terrain.
 */

import type { ActorState, Cell, ContentId, Depth, ItemState, LevelId, MapState, MobState } from './contracts'
import type { LevelTransition, LevelTransitionType } from './contracts'
import { neighbours9 } from './grid'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'

export const DEAD_END_LEVEL_TYPE_ID: ContentId = 'level:dead-end'
/** Upstream `DeadEndLevel.SIZE`. */
export const DEAD_END_SIZE = 5
/** `setSize(7, 7)`. */
export const DEAD_END_WIDTH = 7
export const DEAD_END_HEIGHT = 7
/** `SIZE * width() + SIZE / 2 + 1` = 38 (x3/y5). */
export const DEAD_END_ENTRANCE_CELL: Cell = DEAD_END_SIZE * DEAD_END_WIDTH + Math.floor(DEAD_END_SIZE / 2) + 1
/** `randomRespawnCell()` = `entrance() - width()` = 31 (x3/y4). */
export const DEAD_END_RESPAWN_CELL: Cell = DEAD_END_ENTRANCE_CELL - DEAD_END_WIDTH

/** The subset of `GeneratedLevel` consumed by `changeFloorImpl`. */
export interface DeadEndFloor {
	readonly map: MapState
	readonly mobs: readonly MobState[]
	readonly items: readonly ItemState[]
	readonly actors: readonly ActorState[]
	readonly nextActorId: number
	readonly nextItemSequence: number
	readonly entryCell: Cell
	readonly mobsToChampion: number
}

export interface GenerateDeadEndOptions {
	readonly depth: Depth
	/** DeadEndLevel only appears as a side-branch continuation in this port. */
	readonly branch: 1
	readonly levelId: LevelId
	readonly nextActorId: number
	readonly nextItemSequence: number
}

/**
 * Exact `DeadEndLevel.build()`/`buildFlagMaps()`/`cleanWalls()` result.
 *
 * `build()` first leaves every cell as `Terrain.WALL` (the `setSize` default),
 * paints the 3x3 x2..4/y2..4 interior `EMPTY`, then overwrites the x1/x5 and
 * y1/y5 ring (including its four corners) with `WATER`. Finally cell 38 becomes
 * `ENTRANCE`.
 */
export function generateDeadEndFloor(options: GenerateDeadEndOptions): DeadEndFloor {
	const width = DEAD_END_WIDTH
	const height = DEAD_END_HEIGHT
	const length = width * height
	const terrain = new Array<number>(length).fill(Terrain.WALL)
	for (let i = 2; i < DEAD_END_SIZE; i++) {
		for (let j = 2; j < DEAD_END_SIZE; j++) terrain[i * width + j] = Terrain.EMPTY
	}
	for (let i = 1; i <= DEAD_END_SIZE; i++) {
		terrain[width + i] = Terrain.WATER
		terrain[width * DEAD_END_SIZE + i] = Terrain.WATER
		terrain[width * i + 1] = Terrain.WATER
		terrain[width * i + DEAD_END_SIZE] = Terrain.WATER
	}
	terrain[DEAD_END_ENTRANCE_CELL] = Terrain.ENTRANCE

	const passable = new Array<boolean>(length)
	const solid = new Array<boolean>(length)
	const water = new Array<boolean>(length)
	const pit = new Array<boolean>(length)
	for (let cell = 0; cell < length; cell++) {
		const flags = terrainFlags(terrain[cell]!)
		passable[cell] = (flags & TerrainFlag.PASSABLE) !== 0
		solid[cell] = (flags & TerrainFlag.SOLID) !== 0
		water[cell] = (flags & TerrainFlag.LIQUID) !== 0
		pit[cell] = (flags & TerrainFlag.PIT) !== 0
	}
	// `Level.buildFlagMaps()` border override.
	for (let cell = 0; cell < length; cell++) {
		const x = cell % width
		const y = Math.floor(cell / width)
		if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
			passable[cell] = false
			solid[cell] = true
		}
	}

	// `Level.cleanWalls()`: discoverable when any of the 9 neighbours is not a
	// plain/decorated wall (the cell itself included).
	const offsets = neighbours9(width)
	const discoverable = new Array<boolean>(length).fill(false)
	for (let cell = 0; cell < length; cell++) {
		for (const offset of offsets) {
			const neighbour = cell + offset
			if (neighbour < 0 || neighbour >= length) continue
			const t = terrain[neighbour]!
			if (t !== Terrain.WALL && t !== Terrain.WALL_DECO) { discoverable[cell] = true; break }
		}
	}

	const id = options.levelId
	const type: LevelTransitionType = 'branch-entrance'
	const transition: LevelTransition = {
		id: `${id}:transition:0`,
		type,
		kind: 'branch',
		centerCell: DEAD_END_ENTRANCE_CELL,
		cells: [DEAD_END_ENTRANCE_CELL],
		// Upstream passes `Dungeon.depth`, branch 0, `BRANCH_EXIT`. The returning
		// floor has no BRANCH_EXIT transition, so `getTransition(BRANCH_EXIT)`
		// falls back to its regular entrance (see `ascendImpl`).
		destinationDepth: options.depth,
		destinationBranch: 0,
		destinationType: 'branch-exit',
		destinationCell: null,
	}

	const map: MapState = {
		id,
		typeId: DEAD_END_LEVEL_TYPE_ID,
		depth: options.depth,
		branch: options.branch,
		tileset: 'caves',
		width,
		height,
		terrain,
		passable,
		solid,
		water,
		pit,
		heroFov: new Array(length).fill(false),
		visited: new Array(length).fill(false),
		mapped: new Array(length).fill(false),
		discoverable,
		locked: false,
		transitions: [transition],
		heaps: [],
		mobIds: [],
		components: [],
		hazards: [],
		plants: [],
	}

	return {
		map,
		mobs: [],
		items: [],
		actors: [],
		nextActorId: options.nextActorId,
		nextItemSequence: options.nextItemSequence,
		entryCell: DEAD_END_ENTRANCE_CELL,
		mobsToChampion: 0,
	}
}
