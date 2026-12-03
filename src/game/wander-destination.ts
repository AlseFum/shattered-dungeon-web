/**
 * `RegularLevel.randomDestination(Char)` at the pinned commit.
 *
 * Source: levels/RegularLevel.java L349-L375, levels/rooms/Room.java L369-L382.
 * Up to 30 attempts: draw a room with `Random.element(rooms)` (one `Int`), build
 * `room.charPlaceablePoints(level)` (interior points, x outer / y inner), then
 * draw a point with `Random.element(points)` (one `Int`); accept it only when
 * the cell is passable and, for `Char.Property.LARGE`, in open space.
 *
 * `charPlaceablePoints` starts from strict interior `Room.inside` and is refined
 * by per-room `canPlaceCharacter` overrides. This module reproduces the
 * overrides that change the point set for the ported rooms; the remaining
 * deviations are listed per room below and in `docs` style comments rather than
 * guessed:
 *   - `StandardBridgeRoom.spaceRect` (bridge deck exclusion) is not modelled.
 *   - `RitualSiteRoom` (distance >= 2 from the ritual position) is not modelled.
 *   - Statue/exit variants that exclude specific statue rows are not modelled;
 *     exit rooms still exclude `Level.exit()`.
 *
 * Pure rules only: the caller owns the RNG source and the authoritative map.
 */

export interface WanderRoom {
	readonly type: string
	readonly kind?: string
	readonly entrance?: boolean
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

export interface WanderRandom {
	Int(max: number): number
}

export interface WanderMapFacts {
	readonly width: number
	readonly height: number
	readonly terrain: readonly number[]
	readonly passable: readonly boolean[]
	readonly solid: readonly boolean[]
	readonly water: readonly boolean[]
	/** `Level.plants` cells. */
	readonly plantCells: ReadonlySet<number>
	/** `ToxicGas` blob cells with positive volume. */
	readonly toxicGasCells: ReadonlySet<number>
	/** `MagicalFireRoom.EternalFire` cells (the port's `fire` hazard). */
	readonly eternalFireCells: ReadonlySet<number>
	/** `Level.exit()` (`-1` when the floor has no exit). */
	readonly exitCell: number
	/** `Terrain.EMPTY_SP` code; only compared, never interpreted. */
	readonly emptySp: number
}

function isExitRoom(type: string): boolean {
	return type === 'ExitRoom' || type.endsWith('ExitRoom')
}

/**
 * `Room.charPlaceablePoints`; returns points in upstream order (x outer loop,
 * y inner loop) already filtered by `canPlaceCharacter`.
 */
/** `Room.canPlaceCharacter` for one cell (the per-room overrides the port models). */
export function roomCanPlaceCharacter(room: WanderRoom, map: WanderMapFacts, cell: number): boolean {
	if (room.type === 'QuestRoom:blacksmith' || room.type === 'QuestRoom:ambitious-imp') return false
	const x = cell % map.width
	const y = Math.floor(cell / map.width)
	// `Room.inside`: strict interior.
	if (!(x > room.left && x < room.right && y > room.top && y < room.bottom)) return false
	if ((room.type === 'CavesFissureRoom' || room.type === 'SecretRoom:runestone' || room.type === 'SpecialRoom:magical-fire')
		&& map.terrain[cell] === map.emptySp) return false
	if (room.type === 'AquariumRoom' && map.water[cell]) return false
	if (room.type === 'PlantsRoom' && map.plantCells.has(cell)) return false
	if (room.type === 'SpecialRoom:toxic-gas' && map.toxicGasCells.has(cell)) return false
	if (room.type === 'SpecialRoom:magical-fire' && map.eternalFireCells.has(cell)) return false
	if (isExitRoom(room.type) && cell === map.exitCell) return false
	return true
}

export function charPlaceablePoints(room: WanderRoom, map: WanderMapFacts): number[] {
	const points: number[] = []
	for (let x = room.left; x <= room.right; x++) {
		for (let y = room.top; y <= room.bottom; y++) {
			const cell = x + y * map.width
			if (roomCanPlaceCharacter(room, map, cell)) points.push(cell)
		}
	}
	return points
}

/** `Level.openSpace`-style 3x3 passability for `Char.Property.LARGE`. */
export function openSpaceAt(map: WanderMapFacts, cell: number): boolean {
	const x = cell % map.width
	const y = Math.floor(cell / map.width)
	for (let oy = -1; oy <= 1; oy++) {
		for (let ox = -1; ox <= 1; ox++) {
			const nx = x + ox
			const ny = y + oy
			if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) return false
			if (!map.passable[nx + ny * map.width]) return false
		}
	}
	return true
}

/**
 * `RegularLevel.randomDestination`: returns `-1` when all 30 attempts fail.
 * Each attempt consumes `Int(rooms.length)` and, when the chosen room has any
 * point, `Int(points.length)`.
 */
export function roomRandomDestination(
	rooms: readonly WanderRoom[],
	map: WanderMapFacts,
	random: WanderRandom,
	large: boolean,
): number {
	if (rooms.length === 0) return -1
	for (let attempt = 1; attempt <= 30; attempt++) {
		const room = rooms[random.Int(rooms.length)]
		if (!room) continue
		const points = charPlaceablePoints(room, map)
		if (points.length === 0) continue
		const cell = points[random.Int(points.length)]!
		if (map.passable[cell] && (!large || openSpaceAt(map, cell))) return cell
	}
	return -1
}
