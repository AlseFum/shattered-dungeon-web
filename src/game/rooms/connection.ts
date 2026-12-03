/*
 * Shattered Dungeon Web — upstream connection rooms for the Sewer slice.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/connection/*.java
 * at the pinned upstream commit.
 *
 *
 * ring variants used by depths 1–5 are ported. MazeConnectionRoom is only
 * used by secret rooms, which are not generated in this slice.
 */

import { Terrain } from '../terrain'
import { Point, PointF, Rect, f32, gate, type GenerationRandom } from './geometry'
import {
	ConnectionRoom,
	DOOR_TYPES,
	LevelContext,
	currentGenerationRandom,
} from './room'
import {
	paintDrawLine,
	paintFill,
	paintSet,
} from './painter'

const CIRCLE8_OFFSETS = (width: number): number[] => [
	-width - 1,
	-width,
	-width + 1,
	+1,
	+width + 1,
	+width,
	+width - 1,
	-1,
]

export class TunnelRoom extends ConnectionRoom {
	paint(level: LevelContext): void {
		const floor = level.tunnelTile()
		const c = this.getConnectionSpace()

		for (const door of this.connected.values()) {
			if (!door) continue
			const start = new Point(door)
			if (start.x === this.left) start.x++
			else if (start.y === this.top) start.y++
			else if (start.x === this.right) start.x--
			else if (start.y === this.bottom) start.y--

			let rightShift: number
			let downShift: number

			if (start.x < c.left) rightShift = c.left - start.x
			else if (start.x > c.right) rightShift = c.right - start.x
			else rightShift = 0

			if (start.y < c.top) downShift = c.top - start.y
			else if (start.y > c.bottom) downShift = c.bottom - start.y
			else downShift = 0

			let mid: Point
			let end: Point
			if (door.x === this.left || door.x === this.right) {
				mid = new Point(start.x + rightShift, start.y)
				end = new Point(mid.x, mid.y + downShift)
			} else {
				mid = new Point(start.x, start.y + downShift)
				end = new Point(mid.x + rightShift, mid.y)
			}

			paintDrawLine(level, start, mid, floor)
			paintDrawLine(level, mid, end, floor)
		}

		if (this.width() >= 7 && this.height() >= 7 && this.connected.size >= 4 && c.square() === 0) {
			const cell = level.pointToCell(new Point(c.left, c.top))
			const ofs = 2 * currentGenerationRandom().Int(4)
			const circle8 = CIRCLE8_OFFSETS(level.width)
			if (
				level.map[cell + circle8[(ofs + 7) % 8]!] === floor &&
				level.map[cell + circle8[(ofs + 1) % 8]!] === floor
			) {
				paintSet(level, cell + circle8[ofs]!, floor)
			}
		}

		for (const door of this.connected.values()) {
			door?.setType(DOOR_TYPES.TUNNEL)
		}
	}

	protected getConnectionSpace(): Rect {
		const c = this.getDoorCenter()
		return new Rect(c.x, c.y, c.x, c.y)
	}

	protected getDoorCenter(): Point {
		const doorCenter = new PointF(0, 0)
		for (const door of this.connected.values()) {
			if (!door) continue
			doorCenter.x = f32(doorCenter.x + door.x)
			doorCenter.y = f32(doorCenter.y + door.y)
		}
		const size = this.connected.size
		const c = new Point(
			Math.trunc(Math.trunc(doorCenter.x) / size),
			Math.trunc(Math.trunc(doorCenter.y) / size),
		)
		const random = currentGenerationRandom()
		if (random.Float() < doorCenter.x % 1) c.x++
		if (random.Float() < doorCenter.y % 1) c.y++
		c.x = gate(this.left + 1, c.x, this.right - 1)
		c.y = gate(this.top + 1, c.y, this.bottom - 1)
		return c
	}
}

export class BridgeRoom extends TunnelRoom {
	override paint(level: LevelContext): void {
		if (Math.min(this.width(), this.height()) > 3) {
			paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)
		}
		super.paint(level)

		for (const r of this.neigbours) {
			if (r instanceof BridgeRoom || r instanceof RingBridgeRoom || r instanceof WalkwayRoom) {
				const i = this.intersect(r)
				if (i.width() !== 0) {
					i.left++
					i.right--
				} else {
					i.top++
					i.bottom--
				}
				paintFill(level, i.left, i.top, i.width() + 1, i.height() + 1, Terrain.CHASM)
			}
		}
	}

	override canMerge(_l: LevelContext, _other: import('./room').Room, _p: Point, mergeTerrain: number): boolean {
		return mergeTerrain === Terrain.CHASM
	}
}

export class PerimeterRoom extends ConnectionRoom {
	paint(level: LevelContext): void {
		const floor = level.tunnelTile()
		fillPerimiterPaths(level, this, floor)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.TUNNEL)
	}
}

function spaceBetween(a: number, b: number): number {
	return Math.abs(a - b) - 1
}

function distanceBetweenPoints(r: import('./room').Room, a: Point, b: Point): number {
	if (
		((a.x === r.left + 1 || a.x === r.right - 1) && a.y === b.y) ||
		((a.y === r.top + 1 || a.y === r.bottom - 1) && a.x === b.x)
	) {
		return Math.max(spaceBetween(a.x, b.x), spaceBetween(a.y, b.y))
	}
	return (
		Math.min(spaceBetween(r.left, a.x) + spaceBetween(r.left, b.x), spaceBetween(r.right, a.x) + spaceBetween(r.right, b.x)) +
		Math.min(spaceBetween(r.top, a.y) + spaceBetween(r.top, b.y), spaceBetween(r.bottom, a.y) + spaceBetween(r.bottom, b.y)) -
		1
	)
}

function fillBetweenPoints(level: LevelContext, r: import('./room').Room, from: Point, to: Point, floor: number): void {
	if (
		((from.x === r.left + 1 || from.x === r.right - 1) && from.x === to.x) ||
		((from.y === r.top + 1 || from.y === r.bottom - 1) && from.y === to.y)
	) {
		paintFill(
			level,
			Math.min(from.x, to.x),
			Math.min(from.y, to.y),
			spaceBetween(from.x, to.x) + 2,
			spaceBetween(from.y, to.y) + 2,
			floor,
		)
		return
	}

	const corners = [
		new Point(r.left + 1, r.top + 1),
		new Point(r.right - 1, r.top + 1),
		new Point(r.right - 1, r.bottom - 1),
		new Point(r.left + 1, r.bottom - 1),
	]

	for (const c of corners) {
		if ((c.x === from.x || c.y === from.y) && (c.x === to.x || c.y === to.y)) {
			paintDrawLine(level, from, c, floor)
			paintDrawLine(level, c, to, floor)
			return
		}
	}

	let side: Point
	if (from.y === r.top + 1 || from.y === r.bottom - 1) {
		if (spaceBetween(r.left, from.x) + spaceBetween(r.left, to.x) <= spaceBetween(r.right, from.x) + spaceBetween(r.right, to.x)) {
			side = new Point(r.left + 1, r.top + Math.trunc(r.height() / 2))
		} else {
			side = new Point(r.right - 1, r.top + Math.trunc(r.height() / 2))
		}
	} else {
		if (spaceBetween(r.top, from.y) + spaceBetween(r.top, to.y) <= spaceBetween(r.bottom, from.y) + spaceBetween(r.bottom, to.y)) {
			side = new Point(r.left + Math.trunc(r.width() / 2), r.top + 1)
		} else {
			side = new Point(r.left + Math.trunc(r.width() / 2), r.bottom - 1)
		}
	}
	fillBetweenPoints(level, r, from, side, floor)
	fillBetweenPoints(level, r, side, to, floor)
}

export function fillPerimiterPaths(level: LevelContext, r: import('./room').Room, floor: number): void {
	const pointsToFill: Point[] = []
	for (const door of r.connected.values()) {
		if (!door) continue
		const p = new Point(door)
		if (p.y === r.top) p.y++
		else if (p.y === r.bottom) p.y--
		else if (p.x === r.left) p.x++
		else p.x--
		pointsToFill.push(p)
	}
	if (pointsToFill.length === 0) return
	const pointsFilled: Point[] = [pointsToFill.shift()!]

	while (pointsToFill.length > 0) {
		let shortestDistance = Number.MAX_SAFE_INTEGER
		let from: Point | null = null
		let to: Point | null = null
		for (const f of pointsFilled) {
			for (const t of pointsToFill) {
				const dist = distanceBetweenPoints(r, f, t)
				if (dist < shortestDistance) {
					from = f
					to = t
					shortestDistance = dist
				}
			}
		}
		if (!from || !to) break
		fillBetweenPoints(level, r, from, to, floor)
		pointsFilled.push(to)
		pointsToFill.splice(pointsToFill.indexOf(to), 1)
	}
}

export class WalkwayRoom extends PerimeterRoom {
	override paint(level: LevelContext): void {
		if (Math.min(this.width(), this.height()) > 3) {
			paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)
		}
		super.paint(level)

		for (const r of this.neigbours) {
			if (r instanceof BridgeRoom || r instanceof RingBridgeRoom || r instanceof WalkwayRoom) {
				const i = this.intersect(r)
				if (i.width() !== 0) {
					i.left++
					i.right--
				} else {
					i.top++
					i.bottom--
				}
				paintFill(level, i.left, i.top, i.width() + 1, i.height() + 1, Terrain.CHASM)
			}
		}
	}

	override canMerge(_l: LevelContext, _other: import('./room').Room, _p: Point, mergeTerrain: number): boolean {
		return mergeTerrain === Terrain.CHASM
	}
}

export class RingTunnelRoom extends TunnelRoom {
	private connSpace: Rect | null = null

	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	override paint(level: LevelContext): void {
		super.paint(level)
		const floor = level.tunnelTile()
		const ring = this.getConnectionSpace()
		paintFill(level, ring.left, ring.top, 3, 3, floor)
		paintFill(level, ring.left + 1, ring.top + 1, 1, 1, Terrain.WALL)
	}

	protected override getConnectionSpace(): Rect {
		if (this.connSpace === null) {
			const c = this.getDoorCenter()
			c.x = gate(this.left + 2, c.x, this.right - 2)
			c.y = gate(this.top + 2, c.y, this.bottom - 2)
			this.connSpace = new Rect(c.x - 1, c.y - 1, c.x + 1, c.y + 1)
		}
		return this.connSpace
	}
}

export class RingBridgeRoom extends RingTunnelRoom {
	override paint(level: LevelContext): void {
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)
		super.paint(level)

		for (const r of this.neigbours) {
			if (r instanceof BridgeRoom || r instanceof RingBridgeRoom || r instanceof WalkwayRoom) {
				const i = this.intersect(r)
				if (i.width() !== 0) {
					i.left++
					i.right--
				} else {
					i.top++
					i.bottom--
				}
				paintFill(level, i.left, i.top, i.width() + 1, i.height() + 1, Terrain.CHASM)
			}
		}
	}

	override canMerge(_l: LevelContext, _other: import('./room').Room, _p: Point, mergeTerrain: number): boolean {
		return mergeTerrain === Terrain.CHASM
	}
}

/** `ConnectionRoom.createRoom()` probabilities per depth. */
export const CONNECTION_ROOM_CHANCES: Readonly<Record<number, readonly number[]>> = Object.freeze({
	1: [20, 1, 0, 2, 2, 1],
	2: [20, 1, 0, 2, 2, 1],
	3: [20, 1, 0, 2, 2, 1],
	4: [20, 1, 0, 2, 2, 1],
	5: [20, 0, 0, 0, 0, 0],
	6: [0, 0, 22, 3, 0, 0],
	7: [0, 0, 22, 3, 0, 0],
	8: [0, 0, 22, 3, 0, 0],
	9: [0, 0, 22, 3, 0, 0],
	10: [0, 0, 22, 3, 0, 0],
	11: [12, 0, 0, 5, 5, 3],
	12: [12, 0, 0, 5, 5, 3],
	13: [12, 0, 0, 5, 5, 3],
	14: [12, 0, 0, 5, 5, 3],
	15: [12, 0, 0, 5, 5, 3],
	16: [0, 0, 18, 3, 3, 1],
	17: [0, 0, 18, 3, 3, 1],
	18: [0, 0, 18, 3, 3, 1],
	19: [0, 0, 18, 3, 3, 1],
	21: [20, 0, 0, 0, 0, 0],
	22: [15, 4, 0, 2, 3, 2],
	23: [15, 4, 0, 2, 3, 2],
	24: [15, 4, 0, 2, 3, 2],
})

const CONNECTION_ROOM_CLASSES = [
	TunnelRoom,
	BridgeRoom,
	PerimeterRoom,
	WalkwayRoom,
	RingTunnelRoom,
	RingBridgeRoom,
] as const

/** Stable names parallel to CONNECTION_ROOM_CLASSES (survive minification). */
export const CONNECTION_ROOM_TYPE_NAMES = [
	'TunnelRoom',
	'BridgeRoom',
	'PerimeterRoom',
	'WalkwayRoom',
	'RingTunnelRoom',
	'RingBridgeRoom',
] as const

const CONNECTION_ROOM_NAME_ORDER = [
	RingBridgeRoom,
	RingTunnelRoom,
	BridgeRoom,
	TunnelRoom,
	WalkwayRoom,
	PerimeterRoom,
] as const
const CONNECTION_ROOM_NAME_ORDER_NAMES = [
	'RingBridgeRoom',
	'RingTunnelRoom',
	'BridgeRoom',
	'TunnelRoom',
	'WalkwayRoom',
	'PerimeterRoom',
] as const

export function connectionRoomTypeName(room: ConnectionRoom): string | null {
	const index = CONNECTION_ROOM_NAME_ORDER.findIndex(Ctor => room instanceof Ctor)
	return index >= 0 ? CONNECTION_ROOM_NAME_ORDER_NAMES[index]! : null
}

/** Exact `ConnectionRoom.createRoom()` selection for the supported depths. */
export function createConnectionRoom(random: GenerationRandom, depth: number): ConnectionRoom {
	const chances = CONNECTION_ROOM_CHANCES[depth]
	if (!chances) throw new Error(`no connection-room table for depth ${depth}`)
	const index = random.chances(chances)
	const RoomClass = CONNECTION_ROOM_CLASSES[index]
	if (!RoomClass) throw new Error(`invalid connection-room index ${index}`)
	return new RoomClass()
}
