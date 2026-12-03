/*
 * Shattered Dungeon Web — core sewer standard rooms.
 *
 * Derived from:
 *   levels/rooms/standard/StandardBridgeRoom.java
 *   levels/rooms/standard/WaterBridgeRoom.java
 *   levels/rooms/standard/SewerPipeRoom.java
 *   levels/rooms/standard/RingRoom.java
 *   levels/rooms/standard/RegionDecoPatchRoom.java
 *   levels/rooms/standard/CircleBasinRoom.java
 * at the pinned upstream commit.
 *
 *
 * ported. Item placement inside RingRoom is deliberately not called because
 * the item generator is outside this task; no terrain is affected by that
 * omission.
 */

import { Terrain } from '../terrain'
import {
	DOOR_TYPES,
	LevelContext,
	Room,
	StandardRoom,
	SizeCategory,
	currentGenerationRandom,
} from './room'
import {
	paintDrawInside,
	paintDrawLine,
	paintFill,
	paintFillEllipseRectInset,
	paintSet,
	paintSetPoint,
} from './painter'
import { PatchRoom } from './patch-room'
import { Point, Rect, f32, f32Add, type GenerationRandom } from './geometry'

// ---------------------------------------------------------------------------
// StandardBridgeRoom / WaterBridgeRoom
// ---------------------------------------------------------------------------

export abstract class StandardBridgeRoom extends StandardRoom {
	protected spaceRect: Rect | null = null
	protected bridgeRect: Rect | null = null

	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	override canMerge(level: LevelContext, _other: Room, p: Point, _mergeTerrain: number): boolean {
		const cell = level.pointToCell(this.pointInside(p, 1))
		return level.map[cell] !== this.spaceTile()
	}

	override canPlaceItem(p: Point, level: LevelContext): boolean {
		return super.canPlaceItem(p, level) && (this.spaceRect === null || !this.spaceRect.inside(p))
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && (this.spaceRect === null || !this.spaceRect.inside(p))
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		let doorsXY = 0
		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			if (door.x === this.left || door.x === this.right) doorsXY++
			else doorsXY--
		}
		doorsXY += Math.trunc((this.width() - this.height()) / 2)

		if (doorsXY > 0 || (doorsXY === 0 && currentGenerationRandom().Int(2) === 0)) {
			const spacePoints: Point[] = []
			for (const door of this.connected.values()) {
				if (door && (door.y === this.top || door.y === this.bottom)) spacePoints.push(door)
			}
			spacePoints.push(new Point(this.left + 1, 0))
			spacePoints.push(new Point(this.right - 1, 0))
			spacePoints.sort((d1, d2) => d1.x - d2.x)

			let spaceStart = -1
			let spaceEnd = -1
			for (let i = 0; i < spacePoints.length - 1; i++) {
				if (spaceEnd - spaceStart < spacePoints[i + 1]!.x - spacePoints[i]!.x) {
					spaceStart = spacePoints[i]!.x
					spaceEnd = spacePoints[i + 1]!.x
				}
			}

			while (spaceEnd - spaceStart > this.maxBridgeWidth(this.width()) + 1) {
				if (currentGenerationRandom().Int(2) === 0) spaceStart++
				else spaceEnd--
			}

			this.spaceRect = new Rect(spaceStart + 1, this.top + 1, spaceEnd, this.bottom)
			const bridgeY = currentGenerationRandom().NormalIntRange(
				this.spaceRect.top + 1,
				this.spaceRect.bottom - 2,
			)
			this.bridgeRect = new Rect(this.spaceRect.left, bridgeY, this.spaceRect.right, bridgeY + 1)
		} else {
			const spacePoints: Point[] = []
			for (const door of this.connected.values()) {
				if (door && (door.x === this.left || door.x === this.right)) spacePoints.push(door)
			}
			spacePoints.push(new Point(0, this.top + 1))
			spacePoints.push(new Point(0, this.bottom - 1))
			spacePoints.sort((d1, d2) => d1.y - d2.y)

			let spaceStart = -1
			let spaceEnd = -1
			for (let i = 0; i < spacePoints.length - 1; i++) {
				if (spaceEnd - spaceStart < spacePoints[i + 1]!.y - spacePoints[i]!.y) {
					spaceStart = spacePoints[i]!.y
					spaceEnd = spacePoints[i + 1]!.y
				}
			}

			while (spaceEnd - spaceStart > this.maxBridgeWidth(this.height()) + 1) {
				if (currentGenerationRandom().Int(2) === 0) spaceStart++
				else spaceEnd--
			}

			this.spaceRect = new Rect(this.left + 1, spaceStart + 1, this.right, spaceEnd)
			const bridgeX = currentGenerationRandom().NormalIntRange(
				this.spaceRect.left + 1,
				this.spaceRect.right - 2,
			)
			this.bridgeRect = new Rect(bridgeX, this.spaceRect.top, bridgeX + 1, this.spaceRect.bottom)
		}

		paintFill(level, this.spaceRect.left, this.spaceRect.top, this.spaceRect.width(), this.spaceRect.height(), this.spaceTile())
		paintFill(level, this.bridgeRect.left, this.bridgeRect.top, this.bridgeRect.width(), this.bridgeRect.height(), this.bridgeTile())
	}

	protected abstract maxBridgeWidth(roomDimension: number): number
	protected abstract spaceTile(): number

	protected bridgeTile(): number {
		return Terrain.EMPTY_SP
	}
}

export class WaterBridgeRoom extends StandardBridgeRoom {
	protected maxBridgeWidth(roomDimension: number): number {
		return roomDimension >= 8 ? 3 : 2
	}

	protected spaceTile(): number {
		return Terrain.WATER
	}

	override canPlaceWater(_p: Point): boolean {
		return false
	}
}

// ---------------------------------------------------------------------------
// SewerPipeRoom
// ---------------------------------------------------------------------------

export class SewerPipeRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override sizeCatProbs(): readonly number[] {
		return [3, 2, 1]
	}

	override canMerge(): boolean {
		return false
	}

	override canConnectPoint(p: Point): boolean {
		return (
			super.canConnectPoint(p) &&
			((p.x > this.left + 1 && p.x < this.right - 1) || (p.y > this.top + 1 && p.y < this.bottom - 1))
		)
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		const c = this.getConnectionSpace()

		if (this.connected.size === 1 || (this.connected.size === 2 && this.sizeCat === SizeCategory.NORMAL)) {
			for (const door of this.connected.values()) {
				if (!door) continue
				const start = new Point(door)
				if (start.x === this.left) start.x += 2
				else if (start.y === this.top) start.y += 2
				else if (start.x === this.right) start.x -= 2
				else if (start.y === this.bottom) start.y -= 2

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

				paintDrawLine(level, start, mid, Terrain.WATER)
				paintDrawLine(level, mid, end, Terrain.WATER)
			}
		} else {
			const doorPoints: Point[] = []
			for (const door of this.connected.values()) if (door) doorPoints.push(new Point(door))

			if (doorPoints.length === 2) {
				const p = new Point()
				let valid: boolean
				do {
					valid = true
					if (currentGenerationRandom().Int(2) === 0) {
						p.x = currentGenerationRandom().Int(2) === 0 ? this.left : this.right
						p.y = currentGenerationRandom().IntRange(this.top + 2, this.bottom - 2)
					} else {
						p.x = currentGenerationRandom().IntRange(this.left + 2, this.right - 2)
						p.y = currentGenerationRandom().Int(2) === 0 ? this.top : this.bottom
					}
					for (const door of this.connected.values()) {
						if (door && (door.x === p.x || door.y === p.y)) valid = false
					}
				} while (!valid)
				doorPoints.push(p)
			}

			const pointsToFill: Point[] = []
			for (const door of doorPoints) {
				const p = new Point(door)
				if (p.y === this.top) p.y += 2
				else if (p.y === this.bottom) p.y -= 2
				else if (p.x === this.left) p.x += 2
				else p.x -= 2
				pointsToFill.push(p)
			}

			const pointsFilled: Point[] = [pointsToFill.shift()!]
			while (pointsToFill.length > 0) {
				let shortestDistance = Number.MAX_SAFE_INTEGER
				let from: Point | null = null
				let to: Point | null = null
				for (const f of pointsFilled) {
					for (const t of pointsToFill) {
						const dist = this.distanceBetweenPoints(f, t)
						if (dist < shortestDistance) {
							from = f
							to = t
							shortestDistance = dist
						}
					}
				}
				if (!from || !to) break
				this.fillBetweenPoints(level, from, to, Terrain.WATER)
				pointsFilled.push(to)
				pointsToFill.splice(pointsToFill.indexOf(to), 1)
			}
		}

		const neighbours8 = [
			-level.width - 1,
			-level.width,
			-level.width + 1,
			-1,
			+1,
			+level.width - 1,
			+level.width,
			+level.width + 1,
		]
		for (const p of this.getPoints()) {
			const cell = level.pointToCell(p)
			if (level.map[cell] === Terrain.WATER) {
				for (const i of neighbours8) {
					if (level.map[cell + i] === Terrain.WALL) paintSet(level, cell + i, Terrain.EMPTY)
				}
			}
		}

		for (const r of this.connected.keys()) {
			const door = this.connected.get(r)
			if (!door) continue
			if (r instanceof SewerPipeRoom) {
				paintFill(level, door.x - 1, door.y - 1, 3, 3, Terrain.EMPTY)
				if (door.x === this.left || door.x === this.right) {
					paintFill(level, door.x - 1, door.y, 3, 1, Terrain.WATER)
				} else {
					paintFill(level, door.x, door.y - 1, 1, 3, Terrain.WATER)
				}
				door.setType(DOOR_TYPES.WATER)
			} else {
				door.setType(DOOR_TYPES.REGULAR)
			}
		}
	}

	protected getConnectionSpace(): Rect {
		const c = this.connected.size <= 1 ? this.center() : this.getDoorCenter()
		return new Rect(c.x, c.y, c.x, c.y)
	}

	override canPlaceWater(_p: Point): boolean {
		return false
	}

	protected getDoorCenter(): Point {
		const doorCenter = { x: 0, y: 0 }
		for (const door of this.connected.values()) {
			if (!door) continue
			doorCenter.x += door.x
			doorCenter.y += door.y
		}
		const size = this.connected.size
		const c = new Point(
			Math.trunc(Math.trunc(doorCenter.x) / size),
			Math.trunc(Math.trunc(doorCenter.y) / size),
		)
		const random = currentGenerationRandom()
		if (random.Float() < doorCenter.x % 1) c.x++
		if (random.Float() < doorCenter.y % 1) c.y++
		c.x = Math.max(this.left + 2, Math.min(c.x, this.right - 2))
		c.y = Math.max(this.top + 2, Math.min(c.y, this.bottom - 2))
		return c
	}

	private spaceBetween(a: number, b: number): number {
		return Math.abs(a - b) - 1
	}

	private distanceBetweenPoints(a: Point, b: Point): number {
		if (
			((a.x === this.left + 2 || a.x === this.right - 2) && a.y === b.y) ||
			((a.y === this.top + 2 || a.y === this.bottom - 2) && a.x === b.x)
		) {
			return Math.max(this.spaceBetween(a.x, b.x), this.spaceBetween(a.y, b.y))
		}
		return (
			Math.min(this.spaceBetween(this.left, a.x) + this.spaceBetween(this.left, b.x), this.spaceBetween(this.right, a.x) + this.spaceBetween(this.right, b.x)) +
			Math.min(this.spaceBetween(this.top, a.y) + this.spaceBetween(this.top, b.y), this.spaceBetween(this.bottom, a.y) + this.spaceBetween(this.bottom, b.y)) -
			1
		)
	}

	private corners: Point[] | null = null

	private fillBetweenPoints(level: LevelContext, from: Point, to: Point, floor: number): void {
		if (
			((from.x === this.left + 2 || from.x === this.right - 2) && from.x === to.x) ||
			((from.y === this.top + 2 || from.y === this.bottom - 2) && from.y === to.y)
		) {
			paintFill(
				level,
				Math.min(from.x, to.x),
				Math.min(from.y, to.y),
				this.spaceBetween(from.x, to.x) + 2,
				this.spaceBetween(from.y, to.y) + 2,
				floor,
			)
			return
		}

		if (this.corners === null) {
			this.corners = [
				new Point(this.left + 2, this.top + 2),
				new Point(this.right - 2, this.top + 2),
				new Point(this.right - 2, this.bottom - 2),
				new Point(this.left + 2, this.bottom - 2),
			]
		}

		for (const c of this.corners) {
			if ((c.x === from.x || c.y === from.y) && (c.x === to.x || c.y === to.y)) {
				paintDrawLine(level, from, c, floor)
				paintDrawLine(level, c, to, floor)
				return
			}
		}

		let side: Point
		if (from.y === this.top + 2 || from.y === this.bottom - 2) {
			if (
				this.spaceBetween(this.left, from.x) + this.spaceBetween(this.left, to.x) <=
				this.spaceBetween(this.right, from.x) + this.spaceBetween(this.right, to.x)
			) {
				side = new Point(this.left + 2, this.top + Math.trunc(this.height() / 2))
			} else {
				side = new Point(this.right - 2, this.top + Math.trunc(this.height() / 2))
			}
		} else {
			if (
				this.spaceBetween(this.top, from.y) + this.spaceBetween(this.top, to.y) <=
				this.spaceBetween(this.bottom, from.y) + this.spaceBetween(this.bottom, to.y)
			) {
				side = new Point(this.left + Math.trunc(this.width() / 2), this.top + 2)
			} else {
				side = new Point(this.left + Math.trunc(this.width() / 2), this.bottom - 2)
			}
		}
		this.fillBetweenPoints(level, from, side, floor)
		this.fillBetweenPoints(level, side, to, floor)
	}
}

// ---------------------------------------------------------------------------
// RingRoom
// ---------------------------------------------------------------------------

export class RingRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 7)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 7)
	}

	override sizeCatProbs(): readonly number[] {
		return [9, 3, 1]
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const minDim = Math.min(this.width(), this.height())
		const passageWidth = Math.floor(f32(0.2 * (minDim + 3)))
		paintFill(level, this.left + passageWidth + 1, this.top + passageWidth + 1, this.width() - (passageWidth + 1) * 2, this.height() - (passageWidth + 1) * 2, Terrain.WALL)

		if (minDim >= 10) {
			paintFill(level, this.left + passageWidth + 2, this.top + passageWidth + 2, this.width() - (passageWidth + 2) * 2, this.height() - (passageWidth + 2) * 2, this.centerDecoTiles())
			const center = this.center()
			let xDir = 0
			let yDir = 0

			if (currentGenerationRandom().Int(2) === 0) {
				if (center.x < (this.left + this.right) / 2) xDir = 1
				else if (center.x > (this.left + this.right) / 2) xDir = -1
				else xDir = currentGenerationRandom().Int(2) === 0 ? 1 : -1
			} else {
				if (center.y < (this.top + this.bottom) / 2) yDir = 1
				else if (center.y > (this.top + this.bottom) / 2) yDir = -1
				else yDir = currentGenerationRandom().Int(2) === 0 ? 1 : -1
			}

			paintSetPoint(level, center, Terrain.EMPTY_SP)
			this.placeCenterDetail(level, level.pointToCell(center))
			center.x += xDir
			center.y += yDir
			while (level.map[level.pointToCell(center)] !== Terrain.WALL) {
				paintSetPoint(level, center, Terrain.EMPTY_SP)
				center.x += xDir
				center.y += yDir
			}
			paintSetPoint(level, center, Terrain.DOOR)
		}

		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
	}

	protected centerDecoTiles(): number {
		return Terrain.REGION_DECO_ALT
	}

	/**
	 * Upstream drops a prize item here. Item generation is outside this task;
	 * entrance/exit subclasses override this to write a transition instead.
	 */
	protected placeCenterDetail(_level: LevelContext, _cell: number): void {
		// intentionally no item drop in this slice
	}
}

// ---------------------------------------------------------------------------
// Patch-based core rooms
// ---------------------------------------------------------------------------

export class RegionDecoPatchRoom extends PatchRoom {
	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	protected fill(): number {
		const scale = Math.min(this.width() * this.height(), 10 * 10)
		return f32Add(Math.fround(0.20), Math.fround(scale / 1024))
	}

	protected clustering(): number {
		return 1
	}

	protected ensurePath(): boolean {
		return this.connected.size > 0
	}

	protected cleanEdges(): boolean {
		return true
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
		this.setupPatch(level)
		this.fillPatch(level, Terrain.REGION_DECO)
	}
}

export class CircleBasinRoom extends PatchRoom {
	override minWidth(): number {
		return super.minWidth() + 1
	}

	override minHeight(): number {
		return super.minHeight() + 1
	}

	override sizeCatProbs(): readonly number[] {
		return [0, 3, 1]
	}

	override resize(w: number, h: number): this {
		super.resize(w, h)
		if (this.width() % 2 === 0) this.right--
		if (this.height() % 2 === 0) this.bottom--
		return this
	}

	protected fill(): number {
		return 0.5
	}

	protected clustering(): number {
		return 5
	}

	protected ensurePath(): boolean {
		return false
	}

	protected cleanEdges(): boolean {
		return false
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFillEllipseRectInset(level, this, 1, Terrain.EMPTY)

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			if (door.x === this.left || door.x === this.right) {
				paintDrawInside(level, this, door, Math.trunc(this.width() / 2), Terrain.EMPTY)
			} else {
				paintDrawInside(level, this, door, Math.trunc(this.height() / 2), Terrain.EMPTY)
			}
		}

		paintFillEllipseRectInset(level, this, 3, Terrain.CHASM)

		const start = new Point(this.left + Math.trunc(this.width() / 2), this.top + 3)
		const end = new Point(this.left + Math.trunc(this.width() / 2), this.bottom - 3)
		paintDrawLine(level, start, end, Terrain.EMPTY_SP)

		start.set(this.left + 3, this.top + Math.trunc(this.height() / 2))
		end.set(this.right - 3, this.top + Math.trunc(this.height() / 2))
		paintDrawLine(level, start, end, Terrain.EMPTY_SP)

		if (this.width() > 11 || this.height() > 11) {
			const center = this.center()
			paintFill(level, center.x - 1, center.y - 1, 3, 3, Terrain.EMPTY_SP)
			paintSetPoint(level, center, Terrain.WALL)
		}

		this.setupPatch(level)
		for (let y = this.top + 1; y < this.bottom; y++) {
			for (let x = this.left + 1; x < this.right; x++) {
				const cell = y * level.width + x
				if (level.map[cell] === Terrain.EMPTY && this.patch[this.xyToPatchCoords(x, y)]) {
					level.map[cell] = Terrain.WATER
					if (level.map[cell - level.width] === Terrain.WALL) {
						level.map[cell - level.width] = Terrain.WALL_DECO
					}
				}
			}
		}
	}
}

export const CORE_SEWER_ROOMS = [
	SewerPipeRoom,
	RingRoom,
	WaterBridgeRoom,
	RegionDecoPatchRoom,
	CircleBasinRoom,
] as const

export function createCoreSewerRoom(index: number, _random: GenerationRandom): StandardRoom {
	const Ctor = CORE_SEWER_ROOMS[index]
	if (!Ctor) throw new Error(`invalid core sewer room index ${index}`)
	return new Ctor()
}
