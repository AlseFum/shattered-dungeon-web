/*
 * Shattered Dungeon Web — sewer-slice standard room batch A.
 *
 * Derived from the pinned upstream levels/rooms/standard sources listed in
 */

import { Terrain } from '../terrain'
import { Point, PointF, Rect, f32 } from './geometry'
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
	paintSetXY,
} from './painter'
import { PatchRoom } from './patch-room'
import { StandardBridgeRoom } from './standard-core'
import { buildDistanceMap } from './patch'
import { angleBetweenPoints } from './builders'

// ---------------------------------------------------------------------------
// EmptyRoom (used as an internal rect by CellBlockRoom; construction draws RNG)
// ---------------------------------------------------------------------------

export class EmptyRoom extends StandardRoom {
	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
	}
}

// ---------------------------------------------------------------------------
// StatueLineRoom / RegionDecoLineRoom
// ---------------------------------------------------------------------------

export class StatueLineRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const sidePreferences = [1, 1, 1, 1]
		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			if (door.y === this.top) sidePreferences[0]! -= 2
			if (door.y === this.top + 1) sidePreferences[0]! -= 1
			if (door.y === this.bottom) sidePreferences[2]! -= 2
			if (door.y === this.bottom - 1) sidePreferences[2]! -= 1
			if (door.x === this.left) sidePreferences[3]! -= 2
			if (door.x === this.left + 1) sidePreferences[3]! -= 1
			if (door.x === this.right) sidePreferences[1]! -= 2
			if (door.x === this.right - 1) sidePreferences[1]! -= 1
		}

		let chosenSide = currentGenerationRandom().chances(sidePreferences)
		while (chosenSide === -1) {
			sidePreferences[0]!++
			sidePreferences[1]!++
			sidePreferences[2]!++
			sidePreferences[3]!++
			chosenSide = currentGenerationRandom().chances(sidePreferences)
		}

		this.fillAlongSide(chosenSide, level)
		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			paintDrawInside(level, this, door, 1, Terrain.EMPTY)
		}
	}

	protected decoTerrain(): number {
		return Terrain.STATUE
	}

	private fillAlongSide(side: number, level: LevelContext): void {
		switch (side) {
			case 0:
				paintDrawLine(level, new Point(this.left + 1, this.top + 1), new Point(this.right - 1, this.top + 1), this.decoTerrain())
				break
			case 1:
				paintDrawLine(level, new Point(this.right - 1, this.top + 1), new Point(this.right - 1, this.bottom - 1), this.decoTerrain())
				break
			case 2:
				paintDrawLine(level, new Point(this.left + 1, this.bottom - 1), new Point(this.right - 1, this.bottom - 1), this.decoTerrain())
				break
			case 3:
				paintDrawLine(level, new Point(this.left + 1, this.top + 1), new Point(this.left + 1, this.bottom - 1), this.decoTerrain())
				break
		}
	}
}

export class RegionDecoLineRoom extends StatueLineRoom {
	protected override decoTerrain(): number {
		return Terrain.REGION_DECO
	}
}

// ---------------------------------------------------------------------------
// RegionDecoBridgeRoom / ChasmBridgeRoom
// ---------------------------------------------------------------------------

export class RegionDecoBridgeRoom extends StandardBridgeRoom {
	override sizeCatProbs(): readonly number[] {
		return [2, 1, 0]
	}

	protected maxBridgeWidth(_roomDimension: number): number {
		return 1
	}

	protected spaceTile(): number {
		return Terrain.REGION_DECO_ALT
	}

	protected override bridgeTile(): number {
		return Terrain.EMPTY_SP
	}
}

export class ChasmBridgeRoom extends StandardBridgeRoom {
	protected maxBridgeWidth(roomDimension: number): number {
		return roomDimension >= 7 ? 2 : 1
	}

	protected spaceTile(): number {
		return Terrain.CHASM
	}
}

// ---------------------------------------------------------------------------
// SegmentedRoom
// ---------------------------------------------------------------------------

export class SegmentedRoom extends StandardRoom {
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

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			paintSetPoint(level, door, Terrain.EMPTY)
		}

		this.createWalls(level, new Rect(this.left + 1, this.top + 1, this.right - 1, this.bottom - 1))
	}

	private createWalls(level: LevelContext, area: Rect): void {
		if (Math.max(area.width() + 1, area.height() + 1) < 5 || Math.min(area.width() + 1, area.height() + 1) < 3) {
			return
		}
		let tries = 10
		const random = currentGenerationRandom()
		if (area.width() > area.height() || (area.width() === area.height() && random.Int(2) === 0)) {
			do {
				const splitX = random.IntRange(area.left + 2, area.right - 2)
				if (
					level.map[splitX + level.width * (area.top - 1)] === Terrain.WALL &&
					level.map[splitX + level.width * (area.bottom + 1)] === Terrain.WALL
				) {
					tries = 0
					paintDrawLine(level, new Point(splitX, area.top), new Point(splitX, area.bottom), Terrain.WALL)
					const spaceTop = random.IntRange(area.top, area.bottom - 1)
					paintSetXY(level, splitX, spaceTop, Terrain.EMPTY)
					paintSetXY(level, splitX, spaceTop + 1, Terrain.EMPTY)
					this.createWalls(level, new Rect(area.left, area.top, splitX - 1, area.bottom))
					this.createWalls(level, new Rect(splitX + 1, area.top, area.right, area.bottom))
				}
			} while (--tries > 0)
		} else {
			do {
				const splitY = random.IntRange(area.top + 2, area.bottom - 2)
				if (
					level.map[area.left - 1 + level.width * splitY] === Terrain.WALL &&
					level.map[area.right + 1 + level.width * splitY] === Terrain.WALL
				) {
					tries = 0
					paintDrawLine(level, new Point(area.left, splitY), new Point(area.right, splitY), Terrain.WALL)
					const spaceLeft = random.IntRange(area.left, area.right - 1)
					paintSetXY(level, spaceLeft, splitY, Terrain.EMPTY)
					paintSetXY(level, spaceLeft + 1, splitY, Terrain.EMPTY)
					this.createWalls(level, new Rect(area.left, area.top, area.right, splitY - 1))
					this.createWalls(level, new Rect(area.left, splitY + 1, area.right, area.bottom))
				}
			} while (--tries > 0)
		}
	}
}

// ---------------------------------------------------------------------------
// PillarsRoom
// ---------------------------------------------------------------------------

export class PillarsRoom extends StandardRoom {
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

		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		const random = currentGenerationRandom()
		const minDim = Math.min(this.width(), this.height())
		if (minDim === 7 || (this.sizeCat === SizeCategory.NORMAL && random.Int(2) === 0)) {
			const pillarInset = minDim >= 11 ? 2 : 1
			const pillarSize = Math.trunc((minDim - 3) / 2) - pillarInset
			let pillarX: number
			let pillarY: number
			if (random.Int(2) === 0) {
				pillarX = random.IntRange(this.left + 1 + pillarInset, this.right - pillarSize - pillarInset)
				pillarY = this.top + 1 + pillarInset
			} else {
				pillarX = this.left + 1 + pillarInset
				pillarY = random.IntRange(this.top + 1 + pillarInset, this.bottom - pillarSize - pillarInset)
			}
			paintFill(level, pillarX, pillarY, pillarSize, pillarSize, Terrain.WALL)
			pillarX = this.right - (pillarX - this.left + pillarSize - 1)
			pillarY = this.bottom - (pillarY - this.top + pillarSize - 1)
			paintFill(level, pillarX, pillarY, pillarSize, pillarSize, Terrain.WALL)
		} else {
			const pillarInset = minDim >= 12 ? 2 : 1
			const pillarSize = Math.trunc((minDim - 6) / (pillarInset + 1))
			const xSpaces = this.width() - 2 * pillarInset - pillarSize - 2
			const ySpaces = this.height() - 2 * pillarInset - pillarSize - 2
			const minSpaces = Math.min(xSpaces, ySpaces)
			const percentSkew = Math.round(random.Float() * minSpaces) / minSpaces

			paintFill(level, this.left + 1 + pillarInset + Math.round(percentSkew * xSpaces), this.top + 1 + pillarInset, pillarSize, pillarSize, Terrain.WALL)
			paintFill(level, this.right - pillarSize - pillarInset, this.top + 1 + pillarInset + Math.round(percentSkew * ySpaces), pillarSize, pillarSize, Terrain.WALL)
			paintFill(level, this.right - pillarSize - pillarInset - Math.round(percentSkew * xSpaces), this.bottom - pillarSize - pillarInset, pillarSize, pillarSize, Terrain.WALL)
			paintFill(level, this.left + 1 + pillarInset, this.bottom - pillarSize - pillarInset - Math.round(percentSkew * ySpaces), pillarSize, pillarSize, Terrain.WALL)
		}
	}
}

// ---------------------------------------------------------------------------
// CellBlockRoom
// ---------------------------------------------------------------------------

export class CellBlockRoom extends StandardRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 3, 1]
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		paintFill(level, this.left + 3, this.top + 3, this.width() - 6, this.height() - 6, Terrain.WALL)

		const internal = new EmptyRoom()
		internal.set(this.left + 3, this.top + 3, this.right - 3, this.bottom - 3)

		const rows = Math.trunc((internal.width() - 1) / 3)
		const cols = Math.trunc((internal.height() - 1) / 3)
		const rowsAdjusted = internal.width() === 11 ? rows - 1 : rows
		const colsAdjusted = internal.height() === 11 ? cols - 1 : cols
		const w = Math.trunc((internal.width() - 2 - (rowsAdjusted - 1)) / rowsAdjusted)
		const h = Math.trunc((internal.height() - 2 - (colsAdjusted - 1)) / colsAdjusted)
		const Wspacing = rowsAdjusted * w + (rowsAdjusted + 1) === internal.width() ? 1 : 2
		const Hspacing = colsAdjusted * h + (colsAdjusted + 1) === internal.height() ? 1 : 2

		const random = currentGenerationRandom()
		let topBottomDoors: boolean | null =
			rowsAdjusted > colsAdjusted || (rowsAdjusted === colsAdjusted && random.Int(2) === 0)
		if (rowsAdjusted === 1 || colsAdjusted === 1) topBottomDoors = !topBottomDoors
		if (rowsAdjusted === 1 && colsAdjusted === 1) topBottomDoors = null

		let openRooms = rowsAdjusted * colsAdjusted
		if (openRooms === 9) openRooms--
		const guaranteeOpenRoom = this.isEntrance() || this.isExit()

		for (let x = 0; x < rowsAdjusted; x++) {
			for (let y = 0; y < colsAdjusted; y++) {
				if (rowsAdjusted === 3 && colsAdjusted === 3 && x === 1 && y === 1) continue
				const cellLeft = internal.left + 1 + x * (w + Wspacing)
				const cellTop = internal.top + 1 + y * (h + Hspacing)

				if (random.Int(w * h) === 0 && (!guaranteeOpenRoom || openRooms > 1)) {
					paintFill(level, cellLeft, cellTop, w, h, Terrain.REGION_DECO)
					openRooms--
				} else {
					paintFill(level, cellLeft, cellTop, w, h, Terrain.EMPTY_SP)
				}

				if (topBottomDoors === null) {
					switch (random.Int(4)) {
						case 0:
							paintSetXY(level, internal.left, internal.top + Math.trunc(internal.height() / 2), Terrain.DOOR)
							break
						case 1:
							paintSetXY(level, internal.left + Math.trunc(internal.width() / 2), internal.top, Terrain.DOOR)
							break
						case 2:
							paintSetXY(level, internal.right, internal.top + Math.trunc(internal.height() / 2), Terrain.DOOR)
							break
						case 3:
							paintSetXY(level, internal.left + Math.trunc(internal.width() / 2), internal.bottom, Terrain.DOOR)
							break
					}
				} else if (topBottomDoors) {
					if (y === 0) paintSetXY(level, cellLeft + Math.trunc(w / 2), cellTop - 1, Terrain.DOOR)
					else if (y === colsAdjusted - 1) paintSetXY(level, cellLeft + Math.trunc(w / 2) - 1, cellTop + h, Terrain.DOOR)
					else if (x === 0) paintSetXY(level, cellLeft - 1, cellTop + Math.trunc(h / 2) - 1, Terrain.DOOR)
					else if (x === rowsAdjusted - 1) paintSetXY(level, cellLeft + w, cellTop + Math.trunc(h / 2), Terrain.DOOR)
				} else {
					if (x === 0) paintSetXY(level, cellLeft - 1, cellTop + Math.trunc(h / 2) - 1, Terrain.DOOR)
					else if (x === rowsAdjusted - 1) paintSetXY(level, cellLeft + w, cellTop + Math.trunc(h / 2), Terrain.DOOR)
					else if (y === 0) paintSetXY(level, cellLeft + Math.trunc(w / 2), cellTop - 1, Terrain.DOOR)
					else if (y === colsAdjusted - 1) paintSetXY(level, cellLeft + Math.trunc(w / 2) - 1, cellTop + h, Terrain.DOOR)
				}
			}
		}

		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
	}
}

// ---------------------------------------------------------------------------
// CaveRoom (patch)
// ---------------------------------------------------------------------------

export class CaveRoom extends PatchRoom {
	override sizeCatProbs(): readonly number[] {
		return [4, 2, 1]
	}

	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	protected fill(): number {
		const scale = Math.min(this.width() * this.height(), 18 * 18)
		return Math.fround(Math.fround(0.30) + Math.fround(scale / 1024))
	}

	protected clustering(): number {
		return 3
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
		this.fillPatch(level, Terrain.WALL)
	}
}

// ---------------------------------------------------------------------------
// CavesFissureRoom
// ---------------------------------------------------------------------------

const DEGREES_PER_RADIAN = 180 / Math.PI

export class CavesFissureRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override sizeCatProbs(): readonly number[] {
		return [9, 3, 1]
	}

	override canMerge(level: LevelContext, _other: Room, p: Point, mergeTerrain: number): boolean {
		if (mergeTerrain === Terrain.CHASM) return true
		const cell = level.pointToCell(this.pointInside(p, 1))
		return level.map[cell] !== Terrain.CHASM
	}

	override canPlaceItem(p: Point, level: LevelContext): boolean {
		return super.canPlaceItem(p, level) && level.map[level.pointToCell(p)] !== Terrain.EMPTY_SP
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.map[level.pointToCell(p)] !== Terrain.EMPTY_SP
	}

	paint(level: LevelContext): void {
		let pathable = true
		do {
			paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
			paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

			for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

			const center = new PointF(this.center())
			center.x = f32(center.x + 0.5)
			center.y = f32(center.y + 0.5)

			const doorAngles: number[] = []
			for (const d of this.connected.values()) {
				if (!d) continue
				const doorCenter = new PointF(f32(d.x + 0.5), f32(d.y + 0.5))
				let doorAngle = angleBetweenPoints(center, doorCenter)
				if (doorAngle < 0) doorAngle = f32(doorAngle + 360)
				doorAngles.push(doorAngle)
			}

			const lineAngles: number[] = []
			const numLines = 1 + this.sizeFactor()
			const random = currentGenerationRandom()
			for (let i = 0; i < numLines; i++) {
				let tries = 100
				let valid: boolean
				do {
					valid = true
					const lineAngle = random.Float(0, 360)
					for (const doorAngle of doorAngles) {
						let angleDiff = Math.abs(lineAngle - doorAngle)
						if (angleDiff > 180) angleDiff = 360 - angleDiff
						if (angleDiff <= (this.sizeCat === SizeCategory.NORMAL ? 30 : 15)) {
							valid = false
							break
						}
					}
					if (!valid) continue
					for (const existingLineAngle of lineAngles) {
						let angleDiff = Math.abs(lineAngle - existingLineAngle)
						if (angleDiff > 180) angleDiff = 360 - angleDiff
						if (angleDiff <= (numLines === 2 ? 120 : 60)) {
							valid = false
							break
						}
					}
					if (valid) lineAngles.push(lineAngle)
				} while (!valid && --tries > 0)
			}

			if (lineAngles.length < 2) return

			for (const lineAngle of lineAngles) {
				let dX = f32(Math.cos(lineAngle / DEGREES_PER_RADIAN - Math.PI / 2.0))
				let dY = f32(Math.sin(lineAngle / DEGREES_PER_RADIAN - Math.PI / 2.0))

				let horizontal: boolean
				if (Math.abs(dX) >= Math.abs(dY)) {
					horizontal = true
					dY = f32(dY / Math.abs(dX))
					dX = f32(dX / Math.abs(dX))
				} else {
					horizontal = false
					dX = f32(dX / Math.abs(dY))
					dY = f32(dY / Math.abs(dY))
				}

				const curr = new PointF(center)
				let cell = Math.trunc(curr.x) + Math.trunc(curr.y) * level.width
				paintSet(level, cell, Terrain.CHASM)
				do {
					if (!horizontal) {
						if (level.map[cell - 1] === Terrain.EMPTY && (curr.x % 1 <= 0.5 || this.sizeCat === SizeCategory.GIANT)) {
							paintSet(level, cell - 1, Terrain.CHASM)
						}
						if (level.map[cell] === Terrain.EMPTY) paintSet(level, cell, Terrain.CHASM)
						if (level.map[cell + 1] === Terrain.EMPTY && (curr.x % 1 > 0.5 || this.sizeCat === SizeCategory.GIANT)) {
							paintSet(level, cell + 1, Terrain.CHASM)
						}
					} else {
						if (level.map[cell - level.width] === Terrain.EMPTY && (curr.y % 1 <= 0.5 || this.sizeCat === SizeCategory.GIANT)) {
							paintSet(level, cell - level.width, Terrain.CHASM)
						}
						if (level.map[cell] === Terrain.EMPTY) paintSet(level, cell, Terrain.CHASM)
						if (level.map[cell + level.width] === Terrain.EMPTY && (curr.y % 1 > 0.5 || this.sizeCat === SizeCategory.GIANT)) {
							paintSet(level, cell + level.width, Terrain.CHASM)
						}
					}
					curr.x = f32(curr.x + dX)
					curr.y = f32(curr.y + dY)
					cell = Math.trunc(curr.x) + Math.trunc(curr.y) * level.width
				} while (level.map[cell] === Terrain.EMPTY || level.map[cell] === Terrain.CHASM)
			}

			if (lineAngles.length >= 3) {
				if (this.sizeCat === SizeCategory.GIANT) {
					paintFill(level, Math.trunc(center.x) - 2, Math.trunc(center.y) - 2, 5, 5, Terrain.CHASM)
				} else {
					paintFill(level, Math.trunc(center.x) - 1, Math.trunc(center.y) - 1, 3, 3, Terrain.CHASM)
				}
			}

			if (lineAngles.length === 2) {
				this.buildBridge(level, random.element(lineAngles), center, 1)
			} else {
				for (const angle of lineAngles) this.buildBridge(level, angle, center, this.sizeFactor())
			}

			let doorPoint = 0
			for (const door of this.connected.values()) {
				if (!door) continue
				paintDrawInside(level, this, door, 1, Terrain.EMPTY)
				if (door.x === this.left) doorPoint = this.xyToRoomCoords(door.x + 1, door.y)
				else if (door.x === this.right) doorPoint = this.xyToRoomCoords(door.x - 1, door.y)
				else if (door.y === this.top) doorPoint = this.xyToRoomCoords(door.x, door.y + 1)
				else if (door.y === this.bottom) doorPoint = this.xyToRoomCoords(door.x, door.y - 1)
			}

			pathable = true
			const patchWidth = this.width() - 2
			const patchHeight = this.height() - 2
			const passable = new Array<boolean>(patchWidth * patchHeight).fill(false)
			for (const p of this.shrink().getPoints()) {
				const i = this.xyToRoomCoords(p.x, p.y)
				passable[i] = level.map[level.pointToCell(p)] !== Terrain.CHASM
			}
			const distance = buildDistanceMap(patchWidth, patchHeight, doorPoint, passable)
			for (const p of this.shrink().getPoints()) {
				const i = this.xyToRoomCoords(p.x, p.y)
				if (passable[i] && distance[i] === 0xffffffff) {
					pathable = false
					break
				}
			}
		} while (!pathable)
	}

	private buildBridge(level: LevelContext, fissureAngle: number, center: PointF, centerMargin: number): void {
		let dX = f32(Math.cos(fissureAngle / DEGREES_PER_RADIAN - Math.PI / 2.0))
		let dY = f32(Math.sin(fissureAngle / DEGREES_PER_RADIAN - Math.PI / 2.0))
		const edgemargin = 2
		const random = currentGenerationRandom()

		if (Math.abs(dY) >= Math.abs(dX)) {
			let Y: number
			if (dY > 0) Y = random.IntRange(Math.trunc(center.y) + centerMargin, this.bottom - edgemargin)
			else Y = random.IntRange(this.top + edgemargin, Math.trunc(center.y) - centerMargin)

			let foundChasm = false
			if (dX <= 0) {
				for (let X = this.left + 1; X <= this.right - 1; X++) {
					const cell = X + Y * level.width
					if (level.map[cell] === Terrain.CHASM) {
						foundChasm = true
						paintSet(level, cell, Terrain.EMPTY_SP)
					} else if (foundChasm) break
				}
			} else {
				for (let X = this.right - 1; X >= this.left + 1; X--) {
					const cell = X + Y * level.width
					if (level.map[cell] === Terrain.CHASM) {
						foundChasm = true
						paintSet(level, cell, Terrain.EMPTY_SP)
					} else if (foundChasm) break
				}
			}
		} else {
			let X: number
			if (dX > 0) X = random.IntRange(Math.trunc(center.x) + centerMargin, this.right - edgemargin)
			else X = random.IntRange(this.left + edgemargin, Math.trunc(center.x) - centerMargin)

			let foundChasm = false
			if (dY <= 0) {
				for (let Y = this.top + 1; Y <= this.bottom - 1; Y++) {
					const cell = X + Y * level.width
					if (level.map[cell] === Terrain.CHASM) {
						foundChasm = true
						paintSet(level, cell, Terrain.EMPTY_SP)
					} else if (foundChasm) break
				}
			} else {
				for (let Y = this.bottom - 1; Y >= this.top + 1; Y--) {
					const cell = X + Y * level.width
					if (level.map[cell] === Terrain.CHASM) {
						foundChasm = true
						paintSet(level, cell, Terrain.EMPTY_SP)
					} else if (foundChasm) break
				}
			}
		}
	}

	protected xyToRoomCoords(x: number, y: number): number {
		return x - this.left - 1 + (y - this.top - 1) * (this.width() - 2)
	}
}

// ---------------------------------------------------------------------------
// CirclePitRoom / CircleWallRoom
// ---------------------------------------------------------------------------

export class CirclePitRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(8, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(8, super.minHeight())
	}

	override sizeCatProbs(): readonly number[] {
		return [4, 2, 1]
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

		const random = currentGenerationRandom()
		if (this.sizeCat !== SizeCategory.NORMAL && random.Int(4 - this.sizeFactor()) === 0) {
			const center = this.center()
			center.x += random.IntRange(-1, 1)
			center.y += random.IntRange(-1, 1)
			const edge = new Point(center)
			switch (random.Int(4)) {
				case 0:
					edge.x = this.left
					break
				case 1:
					edge.y = this.top
					break
				case 2:
					edge.x = this.right
					break
				case 3:
					edge.y = this.bottom
					break
			}
			let valid = true
			for (const door of this.connected.values()) {
				if (door && door.equals(edge)) valid = false
			}
			if (valid) {
				paintDrawLine(level, edge, center, Terrain.REGION_DECO_ALT)
				paintDrawInside(level, this, edge, 1, Terrain.EMPTY_SP)
				paintSetPoint(level, edge, Terrain.WALL)
			}
		}
	}
}

export class CircleWallRoom extends StandardRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 3, 1]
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
		paintFillEllipseRectInset(level, this, 3, Terrain.WALL)
	}
}

export const standardExtraABatch = Object.freeze({
	empty: EmptyRoom,
	statueLine: StatueLineRoom,
	regionDecoLine: RegionDecoLineRoom,
	regionDecoBridge: RegionDecoBridgeRoom,
	chasmBridge: ChasmBridgeRoom,
	segmented: SegmentedRoom,
	pillars: PillarsRoom,
	cellBlock: CellBlockRoom,
	cave: CaveRoom,
	cavesFissure: CavesFissureRoom,
	circlePit: CirclePitRoom,
	circleWall: CircleWallRoom,
})

