/**
 * `ScrollOfTeleportation` destination selection.
 *
 * Pinned sources:
 *   items/scrolls/ScrollOfTeleportation.java
 *     - `teleportPreferringUnseen` (regular unlocked levels): unvisited,
 *       non-secret, passable, unoccupied cells of rooms (special rooms whose
 *       border has a locked/crystal door or barricade are skipped);
 *     - `teleportChar` fallback: up to 20 `randomRespawnCell` draws rejecting
 *       secret cells;
 *     - `teleportInNonRegularLevel(ch, true)`: BFS-reachable non-secret,
 *       unoccupied cells, preferring unvisited over unseen over visible.
 *
 * Documented deviation: the special-room entrance adjustment in
 * `teleportPreferringUnseen` (placing the hero just outside the room's assigned
 * door) is not modelled because the port's room summaries do not store the
 * special room's entrance door; the chosen interior cell is used instead.
 *
 * Pure rules only; the caller owns the RNG and authoritative map state.
 */
import { charPlaceablePoints, type WanderMapFacts, type WanderRoom } from './wander-destination'
import { terrainFlags, Terrain, TerrainFlag } from './terrain'
import { distanceMap, UNREACHABLE } from './grid'

export interface TeleportRandom {
	Int(max: number): number
}

export interface TeleportLevelFacts extends WanderMapFacts {
	readonly visited: readonly boolean[]
	readonly heroFov: readonly boolean[]
	/** `Level.openSpace`, only consulted for LARGE characters. */
	readonly openSpace?: readonly boolean[] | null
}

/** `Level.secret[cell]`: terrain with the SECRET flag. */
export function isSecretCell(map: Pick<TeleportLevelFacts, 'terrain'>, cell: number): boolean {
	const terrain = map.terrain[cell]
	if (terrain === undefined) return false
	return (terrainFlags(terrain) & TerrainFlag.SECRET) !== 0
}

/** Border terrain of every room point; any locked/crystal door or barricade blocks the room. */
function roomHasLockedEntrance(room: WanderRoom, map: TeleportLevelFacts): boolean {
	for (let y = room.top; y <= room.bottom; y++) {
		for (let x = room.left; x <= room.right; x++) {
			const terrain = map.terrain[x + y * map.width]
			if (terrain === Terrain.LOCKED_DOOR || terrain === Terrain.CRYSTAL_DOOR || terrain === Terrain.BARRICADE) return true
		}
	}
	return false
}

/**
 * `teleportPreferringUnseen` regular-level candidate pick; `-1` means no
 * candidate exists and the caller must fall back to `teleportChar`.
 */
export function preferringUnseenCell(
	rooms: readonly WanderRoom[],
	map: TeleportLevelFacts,
	random: TeleportRandom,
	occupied: (cell: number) => boolean,
): number {
	const candidates: number[] = []
	for (const room of rooms) {
		// SpecialRoom / VaultTreasureRoom: skip rooms whose entrance is blocked.
		if (room.kind === 'special' && roomHasLockedEntrance(room, map)) continue
		for (const cell of charPlaceablePoints(room, map)) {
			if (!map.passable[cell] || map.visited[cell] || isSecretCell(map, cell) || occupied(cell)) continue
			candidates.push(cell)
		}
	}
	if (candidates.length === 0) return -1
	return candidates[random.Int(candidates.length)]!
}

/**
 * `teleportInNonRegularLevel` with `preferNotSeen = true`: BFS-reachable cells
 * that are non-secret and unoccupied, ordered as not-seen > not-visible >
 * visible. Returns -1 when nothing qualifies.
 */
export function nonRegularTeleportCell(
	map: TeleportLevelFacts & { readonly solid: readonly boolean[] },
	from: number,
	large: boolean,
	random: TeleportRandom,
	occupied: (cell: number) => boolean,
): number {
	const size = map.width * map.height
	const passable = map.passable.map((value, cell) => large ? value && map.openSpace?.[cell] === true : value)
	passable[from] = true
	const distances = distanceMap(map.width, map.height, from, passable)
	const notSeen: number[] = []
	const notVisible: number[] = []
	const visible: number[] = []
	for (let cell = 0; cell < size; cell++) {
		if (distances[cell] === UNREACHABLE || isSecretCell(map, cell) || occupied(cell)) continue
		if (!map.visited[cell]) notSeen.push(cell)
		else if (map.heroFov[cell]) visible.push(cell)
		else notVisible.push(cell)
	}
	const pool = notSeen.length > 0 ? notSeen : notVisible.length > 0 ? notVisible : visible
	if (pool.length === 0) return -1
	return pool[random.Int(pool.length)]!
}
