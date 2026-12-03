/**
 * `RegularLevel.randomRespawnCell` for the Thief escape.
 *
 * Pinned sources:
 *   levels/RegularLevel.java L319-L346
 *   levels/rooms/Room.java L145-L152 (`random(m)` = two `IntRange` draws)
 *   levels/RegularLevel.java L707-L720 (`randomRoom` shuffles `rooms` first)
 *   actors/mobs/Thief.java L197-L245 (`escaped()` retries up to 32 times)
 *
 * The caller passes the generation room summaries and the engine RNG; the room
 * list is shuffled **in place**, matching upstream's `Random.shuffle(rooms)`
 * mutation (the shuffled order stays for later `randomDestination` calls when
 * the caller persists it).
 */
import { roomCanPlaceCharacter, type WanderRoom } from './wander-destination'

export interface RespawnMapFacts {
	readonly width: number
	readonly height: number
	readonly terrain: readonly number[]
	readonly passable: readonly boolean[]
	readonly solid: readonly boolean[]
	readonly water: readonly boolean[]
	readonly heroFov: readonly boolean[]
	readonly plantCells: ReadonlySet<number>
	readonly toxicGasCells: ReadonlySet<number>
	readonly eternalFireCells: ReadonlySet<number>
	readonly exitCell: number
	readonly emptySp: number
	/** `Level.openSpace` (only consulted for LARGE characters). */
	readonly openSpace: readonly boolean[] | null
}

export interface RespawnRandom {
	shuffle<T>(list: T[]): void
	IntRange(min: number, max: number): number
}

/**
 * `RegularLevel.randomRespawnCell(ch)`: 30 attempts of
 * `Random.shuffle(rooms)` + first `StandardRoom` + `room.random(1)`.
 * Returns -1 when every attempt is rejected.
 */
export function roomRespawnCell(
	rooms: WanderRoom[],
	map: RespawnMapFacts,
	random: RespawnRandom,
	occupied: (cell: number) => boolean,
	large: boolean,
): number {
	for (let attempt = 0; attempt < 30; attempt++) {
		random.shuffle(rooms)
		// `room(StandardRoom.class)`: the first standard room in the shuffled order.
		const room = rooms.find(entry => entry.kind === 'standard')
		if (!room || room.entrance === true) continue
		const left = room.left + 1
		const right = room.right - 1
		const top = room.top + 1
		const bottom = room.bottom - 1
		if (right < left || bottom < top) continue
		const x = random.IntRange(left, right)
		const y = random.IntRange(top, bottom)
		if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue
		const cell = x + y * map.width
		if (cell < 0 || cell >= map.terrain.length) continue
		if (map.heroFov[cell] || occupied(cell) || !map.passable[cell] || map.solid[cell]) continue
		if (large && map.openSpace && map.openSpace[cell] !== true) continue
		if (!roomCanPlaceCharacter(room, map, cell)) continue
		if (cell === map.exitCell) continue
		return cell
	}
	return -1
}

/**
 * `Thief.Fleeing.escaped()`: up to 32 `randomRespawnCell` calls, accepting only
 * cells outside the hero's FOV and at least `count/3` away from `from`.
 */
export function thiefEscapeCell(
	rooms: WanderRoom[],
	map: RespawnMapFacts,
	random: RespawnRandom & { Int(max: number): number },
	occupied: (cell: number) => boolean,
	large: boolean,
	from: number,
	chebyshev: (a: number, b: number) => number,
): number {
	let count = 32
	let cell = -1
	while (true) {
		cell = roomRespawnCell(rooms, map, random, occupied, large)
		// Java post-decrement: the check sees the old count, the loop condition
		// (distance threshold) sees the decremented one.
		if (count-- <= 0) return cell
		if (cell !== -1 && cell !== from && !map.heroFov[cell] && chebyshev(cell, from) >= Math.trunc(count / 3)) return cell
	}
}
