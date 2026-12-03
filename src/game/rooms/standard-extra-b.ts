/*
 * Shattered Dungeon Web — sewer-slice standard room batch B.
 *
 * Derived from the pinned upstream levels/rooms/standard sources listed in
 */

import { Terrain } from '../terrain'
import { Point, Rect, f32, f32Add, f32Div, f32Mul, f32Sub } from './geometry'
import {
	DOOR_TYPES,
	LevelContext,
	Room,
	StandardRoom,
	SizeCategory,
	currentGenerationRandom,
} from './room'
import {
	TrapDefinition,
	paintDrawInside,
	paintDrawLine,
	paintFill,
	paintFillEllipseRectInset,
	paintSet,
	paintSetPoint,
	paintSetXY,
} from './painter'
import { PatchRoom } from './patch-room'
import { TRAP_TYPES } from './painter'
import { mimicToothMimicChanceMultiplier, trapMechanismRevealHiddenTrapChance } from '../trinkets'

// ---------------------------------------------------------------------------
// HallwayRoom
// ---------------------------------------------------------------------------

export class HallwayRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	override canMerge(level: LevelContext, other: Room, p: Point, mergeTerrain: number): boolean {
		return other instanceof HallwayRoom && super.canMerge(level, other, p, mergeTerrain)
	}

	override merge(level: LevelContext, other: Room, mergeRect: Rect, mergeTerrain: number): void {
		super.merge(level, other, mergeRect, mergeTerrain)
		const door = this.connected.get(other)
		if (door) paintSetPoint(level, door, Terrain.EMPTY_SP)
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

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
			paintDrawLine(level, start, mid, Terrain.EMPTY_SP)
			paintDrawLine(level, mid, end, Terrain.EMPTY_SP)
		}

		paintFill(level, c.left, c.top, 3, 3, Terrain.EMPTY_SP)
		if (this.isEntrance()) {
			paintFill(level, c.left + 1, c.top + 1, 1, 1, Terrain.ENTRANCE_SP)
		} else if (this.isExit()) {
			paintFill(level, c.left + 1, c.top + 1, 1, 1, Terrain.EXIT)
		} else if (currentGenerationRandom().Int(2) === 0) {
			paintFill(level, c.left + 1, c.top + 1, 1, 1, Terrain.STATUE_SP)
		} else {
			paintFill(level, c.left + 1, c.top + 1, 1, 1, Terrain.REGION_DECO_ALT)
		}
		level.customTiles.push({ kind: 'carpet', left: c.left, top: c.top, width: 3, height: 3 })

		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
	}

	protected getConnectionSpace(): Rect {
		const c = this.center()
		c.x = Math.max(this.left + 2, Math.min(c.x, this.right - 2))
		c.y = Math.max(this.top + 2, Math.min(c.y, this.bottom - 2))
		return new Rect(c.x - 1, c.y - 1, c.x + 1, c.y + 1)
	}
}

// ---------------------------------------------------------------------------
// LibraryHallRoom
// ---------------------------------------------------------------------------

export class LibraryHallRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override sizeCatProbs(): readonly number[] {
		return [2, 1, 0]
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		let topBottomBooks = 0
		let leftRightBooks = 0
		if (this.width() > this.height()) topBottomBooks += this.width() - this.height()
		else if (this.height() > this.width()) leftRightBooks += this.height() - this.width()

		if (this.width() % 2 === 0 && this.height() % 2 !== 0) topBottomBooks += 2
		else if (this.width() % 2 !== 0 && this.height() % 2 === 0) leftRightBooks += 2

		for (const door of this.connected.values()) {
			if (!door) continue
			if (door.x === this.left || door.x === this.right) topBottomBooks = f32Add(topBottomBooks, 0.1)
			else leftRightBooks = f32Add(leftRightBooks, 0.1)
		}

		const layingOutLeftToRight =
			topBottomBooks > leftRightBooks ||
			(topBottomBooks === leftRightBooks && currentGenerationRandom().Int(2) === 0)

		const majorDim = layingOutLeftToRight ? this.height() : this.width()
		const minorDim = layingOutLeftToRight ? this.width() : this.height()

		if (majorDim >= 11 || majorDim < 9) {
			if (layingOutLeftToRight) {
				paintDrawLine(level, new Point(this.left + 1, this.top + 1), new Point(this.right - 1, this.top + 1), Terrain.BOOKSHELF)
				paintDrawLine(level, new Point(this.left + 1, this.bottom - 1), new Point(this.right - 1, this.bottom - 1), Terrain.BOOKSHELF)
			} else {
				paintDrawLine(level, new Point(this.left + 1, this.top + 1), new Point(this.left + 1, this.bottom - 1), Terrain.BOOKSHELF)
				paintDrawLine(level, new Point(this.right - 1, this.top + 1), new Point(this.right - 1, this.bottom - 1), Terrain.BOOKSHELF)
			}
		}

		const center = this.center()
		let lengthInset = 2
		if (majorDim >= 9) {
			if (minorDim >= 13) lengthInset++
			if (layingOutLeftToRight) {
				paintDrawLine(level, new Point(this.left + lengthInset, center.y - 2), new Point(this.right - lengthInset, center.y - 2), Terrain.BOOKSHELF)
				paintDrawLine(level, new Point(this.left + lengthInset, center.y + 2), new Point(this.right - lengthInset, center.y + 2), Terrain.BOOKSHELF)
			} else {
				paintDrawLine(level, new Point(center.x - 2, this.top + lengthInset), new Point(center.x - 2, this.bottom - lengthInset), Terrain.BOOKSHELF)
				paintDrawLine(level, new Point(center.x + 2, this.top + lengthInset), new Point(center.x + 2, this.bottom - lengthInset), Terrain.BOOKSHELF)
			}
		}

		if (minorDim % 2 === 1 && minorDim < 9) {
			paintSetPoint(level, center, Terrain.REGION_DECO)
		} else {
			let pedestalInset = 2
			if (minorDim >= 10) {
				pedestalInset++
				if (minorDim >= 13) pedestalInset++
			}
			if (layingOutLeftToRight) {
				paintSetXY(level, this.left + pedestalInset, center.y, Terrain.REGION_DECO)
				paintSetXY(level, this.right - pedestalInset, center.y, Terrain.REGION_DECO)
			} else {
				paintSetXY(level, center.x, this.top + pedestalInset, Terrain.REGION_DECO)
				paintSetXY(level, center.x, this.bottom - pedestalInset, Terrain.REGION_DECO)
			}
		}

		for (const door of this.connected.values()) {
			if (!door) continue
			paintDrawInside(level, this, door, 1, Terrain.EMPTY)
			door.setType(DOOR_TYPES.REGULAR)
		}
	}
}

// ---------------------------------------------------------------------------
// LibraryRingRoom
// ---------------------------------------------------------------------------

export class LibraryRingRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 9)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 9)
	}

	override sizeCatProbs(): readonly number[] {
		return [4, 2, 1]
	}

	override resize(w: number, h: number): this {
		super.resize(w, h)
		if (this.sizeCat === SizeCategory.GIANT) {
			if (this.width() % 2 === 1) this.right--
			if (this.height() % 2 === 1) this.bottom--
		}
		return this
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.BOOKSHELF)
		paintFill(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY)
		paintFill(level, this.left + 4, this.top + 4, this.width() - 8, this.height() - 8, Terrain.BOOKSHELF)

		if (this.sizeCat === SizeCategory.GIANT) {
			const c = new Point(Math.trunc((this.left + this.right) / 2), Math.trunc((this.top + this.bottom) / 2))
			paintFill(level, c.x - 4, c.y, 10, 2, Terrain.EMPTY)
			paintFill(level, c.x, c.y - 4, 2, 10, Terrain.EMPTY)
		}

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			paintDrawInside(level, this, door, 2, Terrain.EMPTY)
		}
	}
}

// ---------------------------------------------------------------------------
// StatuesRoom
// ---------------------------------------------------------------------------

export class StatuesRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override sizeCatProbs(): readonly number[] {
		return [9, 3, 1]
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		const rows = Math.trunc((this.width() + 1) / 6)
		const cols = Math.trunc((this.height() + 1) / 6)
		const w = Math.trunc((this.width() - 4 - (rows - 1)) / rows)
		const h = Math.trunc((this.height() - 4 - (cols - 1)) / cols)
		const Wspacing = rows % 2 === this.width() % 2 ? 2 : 1
		const Hspacing = cols % 2 === this.height() % 2 ? 2 : 1
		const random = currentGenerationRandom()

		for (let x = 0; x < rows; x++) {
			for (let y = 0; y < cols; y++) {
				const left = this.left + 2 + x * (w + Wspacing)
				const top = this.top + 2 + y * (h + Hspacing)
				paintFill(level, left, top, w, h, Terrain.CUSTOM_DECO_EMPTY)
				paintSetXY(level, left, top, Terrain.STATUE)
				paintSetXY(level, left + w - 1, top, Terrain.STATUE)
				paintSetXY(level, left, top + h - 1, Terrain.STATUE)
				paintSetXY(level, left + w - 1, top + h - 1, Terrain.STATUE)

				if ((w >= 5 && h >= 5) || ((this.isEntrance() || this.isExit()) && rows === 1 && cols === 1)) {
					let cx = left + Math.trunc(w / 2)
					if (w % 2 === 0 && random.Int(2) === 0) cx--
					let cy = top + Math.trunc(h / 2)
					if (h % 2 === 0 && random.Int(2) === 0) cy--
					if (this.isEntrance() && rows === 1 && cols === 1) {
						paintSetXY(level, cx, cy, Terrain.ENTRANCE)
					} else if (this.isExit() && rows === 1 && cols === 1) {
						paintSetXY(level, cx, cy, Terrain.EXIT)
					} else {
						paintSetXY(level, cx, cy, Terrain.REGION_DECO)
					}
				}
				level.customTiles.push({ kind: 'carpet', left, top, width: w, height: h })
			}
		}
	}
}

// ---------------------------------------------------------------------------
// SegmentedLibraryRoom
// ---------------------------------------------------------------------------

export class SegmentedLibraryRoom extends StandardRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 3, 1]
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.BOOKSHELF)
		paintFill(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY_SP)

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			paintDrawInside(level, this, door, 2, Terrain.EMPTY_SP)
		}

		this.createWalls(level, new Rect(this.left + 2, this.top + 2, this.right - 2, this.bottom - 2))
	}

	private createWalls(level: LevelContext, area: Rect): void {
		if (Math.max(area.width() + 1, area.height() + 1) >= 4 && Math.min(area.width() + 1, area.height() + 1) >= 3) {
			let tries = 10
			const random = currentGenerationRandom()
			if (area.width() > area.height() || (area.width() === area.height() && random.Int(2) === 0)) {
				do {
					const splitX = random.IntRange(area.left + 2, area.right - 2)
					if (
						level.map[splitX + level.width * (area.top - 1)] === Terrain.BOOKSHELF &&
						level.map[splitX + level.width * (area.bottom + 1)] === Terrain.BOOKSHELF
					) {
						paintDrawLine(level, new Point(splitX, area.top), new Point(splitX, area.bottom), Terrain.BOOKSHELF)
						const spaceTop = random.IntRange(area.top, area.bottom - 1)
						paintSetXY(level, splitX, spaceTop, Terrain.EMPTY_SP)
						this.createWalls(level, new Rect(area.left, area.top, splitX - 1, area.bottom))
						this.createWalls(level, new Rect(splitX + 1, area.top, area.right, area.bottom))
						return
					}
				} while (--tries > 0)
			} else {
				do {
					const splitY = random.IntRange(area.top + 2, area.bottom - 2)
					if (
						level.map[area.left - 1 + level.width * splitY] === Terrain.BOOKSHELF &&
						level.map[area.right + 1 + level.width * splitY] === Terrain.BOOKSHELF
					) {
						paintDrawLine(level, new Point(area.left, splitY), new Point(area.right, splitY), Terrain.BOOKSHELF)
						const spaceLeft = random.IntRange(area.left, area.right - 1)
						paintSetXY(level, spaceLeft, splitY, Terrain.EMPTY_SP)
						this.createWalls(level, new Rect(area.left, area.top, area.right, splitY - 1))
						this.createWalls(level, new Rect(area.left, splitY + 1, area.right, area.bottom))
						return
					}
				} while (--tries > 0)
			}
		}
	}
}

// ---------------------------------------------------------------------------
// RuinsRoom / ChasmRoom
// ---------------------------------------------------------------------------

export class RuinsRoom extends PatchRoom {
	override sizeCatProbs(): readonly number[] {
		return [4, 2, 1]
	}

	override canMerge(): boolean {
		return true
	}

	protected fill(): number {
		const scale = Math.min(this.width() * this.height(), 18 * 18)
		return f32Add(Math.fround(0.30), Math.fround(scale / 1024))
	}

	protected clustering(): number {
		return 0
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
		for (let y = this.top + 1; y < this.bottom; y++) {
			for (let x = this.left + 1; x < this.right; x++) {
				if (this.patch[this.xyToPatchCoords(x, y)]) {
					let wall: boolean
					if (y > this.top + 1 && y < this.bottom - 1 && x > this.left + 1 && x < this.right - 1) {
						let adjacent = 0
						if (this.patch[this.xyToPatchCoords(x - 1, y)]) adjacent++
						if (this.patch[this.xyToPatchCoords(x + 1, y)]) adjacent++
						if (this.patch[this.xyToPatchCoords(x, y - 1)]) adjacent++
						if (this.patch[this.xyToPatchCoords(x, y + 1)]) adjacent++
						wall = currentGenerationRandom().Int(2) < adjacent
					} else {
						wall = true
					}
					level.map[y * level.width + x] = wall ? Terrain.WALL : Terrain.REGION_DECO
				}
			}
		}
	}
}

export class ChasmRoom extends PatchRoom {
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
		return f32Add(Math.fround(0.30), Math.fround(scale / 1024))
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

	override merge(level: LevelContext, other: Room, mergeRect: Rect, mergeTerrain: number): void {
		if (mergeTerrain === Terrain.EMPTY && (other instanceof ChasmRoom || other instanceof PlatformRoom)) {
			super.merge(level, other, mergeRect, Terrain.CHASM)
			const door = this.connected.get(other)
			if (door) paintSetPoint(level, door, Terrain.EMPTY)
		} else {
			super.merge(level, other, mergeRect, mergeTerrain)
		}
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
		this.setupPatch(level)
		this.fillPatch(level, Terrain.CHASM)
	}
}

// ---------------------------------------------------------------------------
// SkullsRoom / RitualRoom
// ---------------------------------------------------------------------------

export class SkullsRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override sizeCatProbs(): readonly number[] {
		return [0, 3, 1]
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFillEllipseRectInset(level, this, 2, Terrain.EMPTY)
		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			if (door.x === this.left || door.x === this.right) {
				paintDrawInside(level, this, door, Math.trunc(this.width() / 2), Terrain.EMPTY)
			} else {
				paintDrawInside(level, this, door, Math.trunc(this.height() / 2), Terrain.EMPTY)
			}
		}
		paintFillEllipseRectInset(level, this, 4, Terrain.STATUE)
		paintFillEllipseRectInset(level, this, 6, Terrain.WALL)
	}
}

export class RitualRoom extends PatchRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 9)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 9)
	}

	override sizeCatProbs(): readonly number[] {
		return [6, 3, 1]
	}

	protected fill(): number {
		const scale = Math.min(this.width() * this.height(), 18 * 18)
		return f32Add(Math.fround(0.30), Math.fround(scale / 1024))
	}

	protected clustering(): number {
		return 0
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
		const c = this.center()
		this.setupPatch(level)
		this.fillPatch(level, Terrain.REGION_DECO)

		paintFill(level, c.x - 3, c.y - 3, 7, 7, Terrain.EMPTY)
		paintSetXY(level, c.x - 2, c.y - 1, Terrain.STATUE)
		paintSetXY(level, c.x - 1, c.y - 2, Terrain.STATUE)
		paintSetXY(level, c.x + 2, c.y - 1, Terrain.STATUE)
		paintSetXY(level, c.x + 1, c.y - 2, Terrain.STATUE)
		paintSetXY(level, c.x - 2, c.y + 1, Terrain.STATUE)
		paintSetXY(level, c.x - 1, c.y + 2, Terrain.STATUE)
		paintSetXY(level, c.x + 2, c.y + 1, Terrain.STATUE)
		paintSetXY(level, c.x + 1, c.y + 2, Terrain.STATUE)
		paintFill(level, c.x - 1, c.y - 1, 3, 3, Terrain.EMBERS)
		paintSetPoint(level, c, Terrain.PEDESTAL)
		// Upstream placeloot() consumes Random.Int(2) and item-generator draws.
		// Item generation is out of scope; the pedestal terrain is already set.
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
	}
}

// ---------------------------------------------------------------------------
// PlantsRoom
// ---------------------------------------------------------------------------

export class PlantsRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 5)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 5)
	}

	override sizeCatProbs(): readonly number[] {
		return [3, 1, 0]
	}

	override merge(level: LevelContext, other: Room, mergeRect: Rect, mergeTerrain: number): void {
		if (mergeTerrain === Terrain.EMPTY && (other instanceof PlantsRoom || other instanceof GrassyGraveRoom)) {
			super.merge(level, other, mergeRect, Terrain.GRASS)
		} else {
			super.merge(level, other, mergeRect, mergeTerrain)
		}
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.GRASS)
		paintFill(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.HIGH_GRASS)
		if (Math.min(this.width(), this.height()) >= 7) {
			paintFill(level, this.left + 3, this.top + 3, this.width() - 6, this.height() - 6, Terrain.GRASS)
		}

		const center = this.center()
		const random = currentGenerationRandom()
		if (Math.max(this.width(), this.height()) >= 9) {
			if (Math.min(this.width(), this.height()) >= 11) {
				paintDrawLine(level, new Point(this.left + 2, center.y), new Point(this.right - 2, center.y), Terrain.HIGH_GRASS)
				paintDrawLine(level, new Point(center.x, this.top + 2), new Point(center.x, this.bottom - 2), Terrain.HIGH_GRASS)
			} else if (this.width() > this.height() || (this.width() === this.height() && random.Int(2) === 0)) {
				paintDrawLine(level, new Point(center.x, this.top + 2), new Point(center.x, this.bottom - 2), Terrain.HIGH_GRASS)
			} else {
				paintDrawLine(level, new Point(this.left + 2, center.y), new Point(this.right - 2, center.y), Terrain.HIGH_GRASS)
			}
		}

		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
	}

	override canPlaceItem(p: Point, level: LevelContext): boolean {
		return super.canPlaceItem(p, level)
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level)
	}
}

// ---------------------------------------------------------------------------
// AquariumRoom / PlatformRoom / BurnedRoom / FissureRoom
// ---------------------------------------------------------------------------

export class AquariumRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 7)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 7)
	}

	override sizeCatProbs(): readonly number[] {
		return [3, 1, 0]
	}

	override canPlaceItem(p: Point, level: LevelContext): boolean {
		return super.canPlaceItem(p, level) && level.map[level.pointToCell(p)] !== Terrain.WATER
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.map[level.pointToCell(p)] !== Terrain.WATER
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		paintFill(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY_SP)
		paintFill(level, this.left + 3, this.top + 3, this.width() - 6, this.height() - 6, Terrain.WATER)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		// AquariumRoom.paint: numFish = (minDim - 4) / 3, each placed on a free water cell.
		const random = currentGenerationRandom()
		const numFish = Math.trunc((Math.min(this.width(), this.height()) - 4) / 3)
		for (let i = 0; i < numFish; i++) {
			random.Float() // Piranha.random(): 1/50 PhantomPiranha roll; variant is not implemented
			let cell = -1
			for (let attempt = 0; attempt < 200; attempt++) {
				const p = this.random(3)
				cell = level.pointToCell(p)
				if (level.map[cell] === Terrain.WATER && !level.mobs.some(mob => mob.cell === cell)) break
				cell = -1
			}
			if (cell >= 0) level.mobs.push({ typeId: 'mob:piranha', cell, source: 'AquariumRoom.paint' })
		}
	}
}

export class PlatformRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 6)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 6)
	}

	override sizeCatProbs(): readonly number[] {
		return [6, 3, 1]
	}

	override merge(level: LevelContext, other: Room, mergeRect: Rect, mergeTerrain: number): void {
		if (
			mergeTerrain !== Terrain.CHASM &&
			this.connected.has(other) &&
			(other instanceof PlatformRoom || other instanceof ChasmRoom)
		) {
			super.merge(level, other, mergeRect, Terrain.CHASM)
			const door = this.connected.get(other)
			if (door) paintSetPoint(level, door, Terrain.EMPTY_SP)
		} else {
			super.merge(level, other, mergeRect, mergeTerrain)
		}
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)

		const platforms: Rect[] = []
		this.splitPlatforms(new Rect(this.left + 2, this.top + 2, this.right - 2, this.bottom - 2), platforms)
		for (const platform of platforms) {
			paintFill(level, platform.left, platform.top, platform.width() + 1, platform.height() + 1, Terrain.EMPTY_SP)
		}

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			paintDrawInside(level, this, door, 2, Terrain.EMPTY_SP)
		}
	}

	private splitPlatforms(curPlatform: Rect, allPlatforms: Rect[]): void {
		const curArea = (curPlatform.width() + 1) * (curPlatform.height() + 1)
		const random = currentGenerationRandom()
		if (random.Float() < f32Div(curArea - 25, 11)) {
			if (curPlatform.width() > curPlatform.height() || (curPlatform.width() === curPlatform.height() && random.Int(2) === 0)) {
				const splitX = random.IntRange(curPlatform.left + 2, curPlatform.right - 2)
				this.splitPlatforms(new Rect(curPlatform.left, curPlatform.top, splitX - 1, curPlatform.bottom), allPlatforms)
				this.splitPlatforms(new Rect(splitX + 1, curPlatform.top, curPlatform.right, curPlatform.bottom), allPlatforms)
				const bridgeY = random.NormalIntRange(curPlatform.top, curPlatform.bottom)
				allPlatforms.push(new Rect(splitX - 1, bridgeY, splitX + 1, bridgeY))
			} else {
				const splitY = random.IntRange(curPlatform.top + 2, curPlatform.bottom - 2)
				this.splitPlatforms(new Rect(curPlatform.left, curPlatform.top, curPlatform.right, splitY - 1), allPlatforms)
				this.splitPlatforms(new Rect(curPlatform.left, splitY + 1, curPlatform.right, curPlatform.bottom), allPlatforms)
				const bridgeX = random.NormalIntRange(curPlatform.left, curPlatform.right)
				allPlatforms.push(new Rect(bridgeX, splitY - 1, bridgeX, splitY + 1))
			}
		} else {
			allPlatforms.push(curPlatform)
		}
	}
}

export class BurnedRoom extends PatchRoom {
	override sizeCatProbs(): readonly number[] {
		return [4, 1, 0]
	}

	override canMerge(level: LevelContext, _other: Room, p: Point, _mergeTerrain: number): boolean {
		const cell = level.pointToCell(this.pointInside(p, 1))
		return level.map[cell] === Terrain.EMPTY
	}

	protected fill(): number {
		return Math.min(1, f32Sub(Math.fround(1.48), f32Mul(this.width() + this.height(), Math.fround(0.03))))
	}

	protected clustering(): number {
		return 2
	}

	protected ensurePath(): boolean {
		return false
	}

	protected cleanEdges(): boolean {
		return false
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		this.setupPatch(level)
		const random = currentGenerationRandom()
		let revealInc = 0
		for (let y = this.top + 1; y < this.bottom; y++) {
			for (let x = this.left + 1; x < this.right; x++) {
				if (!this.patch[this.xyToPatchCoords(x, y)]) continue
				const cell = y * level.width + x
				let terrain: number
				switch (random.Int(5)) {
					case 0:
					default:
						terrain = Terrain.EMPTY
						break
					case 1:
						terrain = Terrain.EMBERS
						break
					case 2:
						terrain = Terrain.TRAP
						this.setTrap(level, TRAP_TYPES.BURNING, cell, true, true)
						break
					case 3: {
						// TrapMechanism.revealHiddenTrapChance(): same cumulative reveal
						// rule as upstream BurnedRoom.
						revealInc += trapMechanismRevealHiddenTrapChance(level.trinketLevel('trap-mechanism'))
						if (revealInc >= 1) {
							revealInc--
							terrain = Terrain.TRAP
							this.setTrap(level, TRAP_TYPES.BURNING, cell, true, true)
						} else {
							terrain = Terrain.SECRET_TRAP
							this.setTrap(level, TRAP_TYPES.BURNING, cell, false, true)
						}
						break
					}
					case 4:
						terrain = Terrain.INACTIVE_TRAP
						this.setTrap(level, TRAP_TYPES.BURNING, cell, true, false)
						break
				}
				level.map[cell] = terrain
			}
		}
	}

	private setTrap(level: LevelContext, trap: TrapDefinition, cell: number, visible: boolean, active: boolean): void {
		level.setTrap({
			typeId: trap.typeId,
			cell,
			visible,
			active,
			avoidsClosedSpaces: trap.avoidsClosedSpaces,
			source: trap.source,
		})
	}

	override canPlaceWater(p: Point): boolean {
		return !this.inside(p) || !this.patch[this.xyToPatchCoords(p.x, p.y)]
	}

	override canPlaceGrass(p: Point): boolean {
		return !this.inside(p) || !this.patch[this.xyToPatchCoords(p.x, p.y)]
	}

	override canPlaceTrap(p: Point): boolean {
		return !this.inside(p) || !this.patch[this.xyToPatchCoords(p.x, p.y)]
	}
}

export class FissureRoom extends StandardRoom {
	override sizeCatProbs(): readonly number[] {
		return [6, 3, 1]
	}

	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		if (this.square() <= 25) {
			const p = this.center()
			paintSetPoint(level, p, Terrain.CHASM)
		} else {
			const smallestDim = Math.min(this.width(), this.height())
			const floorW = Math.trunc(Math.sqrt(smallestDim))
			let edgeFloorChance = f32(Math.sqrt(smallestDim) % 1)
			edgeFloorChance = f32Div(f32Add(edgeFloorChance, f32Mul(floorW - 1, 0.5)), floorW)
			const random = currentGenerationRandom()
			for (let y = this.top + 2; y <= this.bottom - 2; y++) {
				for (let x = this.left + 2; x <= this.right - 2; x++) {
					const v = Math.min(y - this.top, this.bottom - y)
					const h = Math.min(x - this.left, this.right - x)
					if (Math.min(v, h) > floorW || (Math.min(v, h) === floorW && random.Float() > edgeFloorChance)) {
						paintSetXY(level, x, y, Terrain.CHASM)
					}
				}
			}
		}
	}
}

// ---------------------------------------------------------------------------
// GrassyGraveRoom / StripedRoom / StudyRoom / SuspiciousChestRoom / MinefieldRoom
// ---------------------------------------------------------------------------

export class GrassyGraveRoom extends StandardRoom {
	override merge(level: LevelContext, other: Room, mergeRect: Rect, mergeTerrain: number): void {
		if (mergeTerrain === Terrain.EMPTY && (other instanceof GrassyGraveRoom || other instanceof PlantsRoom)) {
			super.merge(level, other, mergeRect, Terrain.GRASS)
		} else {
			super.merge(level, other, mergeRect, mergeTerrain)
		}
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.GRASS)
	}
}

export class StripedRoom extends StandardRoom {
	override sizeCatProbs(): readonly number[] {
		return [2, 1, 0]
	}

	override merge(level: LevelContext, other: Room, mergeRect: Rect, mergeTerrain: number): void {
		if (other instanceof StripedRoom && mergeTerrain === Terrain.EMPTY) {
			super.merge(level, other, mergeRect, Terrain.EMPTY_SP)
		} else {
			super.merge(level, other, mergeRect, mergeTerrain)
		}
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		if (this.sizeCat === SizeCategory.NORMAL) {
			paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)
			if (this.width() > this.height() || (this.width() === this.height() && currentGenerationRandom().Int(2) === 0)) {
				for (let x = this.left + 2; x < this.right; x += 2) {
					paintFill(level, x, this.top + 1, 1, this.height() - 2, Terrain.HIGH_GRASS)
				}
			} else {
				for (let y = this.top + 2; y < this.bottom; y += 2) {
					paintFill(level, this.left + 1, y, this.width() - 2, 1, Terrain.HIGH_GRASS)
				}
			}
		} else if (this.sizeCat === SizeCategory.LARGE) {
			const layers = Math.trunc((Math.min(this.width(), this.height()) - 1) / 2)
			for (let i = 1; i <= layers; i++) {
				paintFill(level, this.left + i, this.top + i, this.width() - 2 * i, this.height() - 2 * i, i % 2 === 1 ? Terrain.EMPTY_SP : Terrain.HIGH_GRASS)
			}
		}
	}
}

export class StudyRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 7)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 7)
	}

	override sizeCatProbs(): readonly number[] {
		return [2, 1, 0]
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.BOOKSHELF)
		paintFill(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY_SP)

		for (const door of this.connected.values()) {
			if (!door) continue
			paintDrawInside(level, this, door, 2, Terrain.EMPTY_SP)
			door.setType(DOOR_TYPES.REGULAR)
		}

		if (this.sizeCat === SizeCategory.LARGE) {
			const pillarW = Math.trunc((this.width() - 7) / 2)
			const pillarH = Math.trunc((this.height() - 7) / 2)
			paintFill(level, this.left + 3, this.top + 3, pillarW, 1, Terrain.BOOKSHELF)
			paintFill(level, this.left + 3, this.top + 3, 1, pillarH, Terrain.BOOKSHELF)
			paintFill(level, this.left + 3, this.bottom - 3, pillarW, 1, Terrain.BOOKSHELF)
			paintFill(level, this.left + 3, this.bottom - 2 - pillarH, 1, pillarH, Terrain.BOOKSHELF)
			paintFill(level, this.right - 2 - pillarW, this.top + 3, pillarW, 1, Terrain.BOOKSHELF)
			paintFill(level, this.right - 3, this.top + 3, 1, pillarH, Terrain.BOOKSHELF)
			paintFill(level, this.right - 2 - pillarW, this.bottom - 3, pillarW, 1, Terrain.BOOKSHELF)
			paintFill(level, this.right - 3, this.bottom - 2 - pillarH, 1, pillarH, Terrain.BOOKSHELF)
		}

		const center = this.center()
		paintSetPoint(level, center, Terrain.PEDESTAL)
		// Upstream drops a prize item here; item generation is out of scope.
	}
}

export class SuspiciousChestRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(5, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(5, super.minHeight())
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
		const center = level.pointToCell(this.center())
		paintSet(level, center, Terrain.PEDESTAL)

		// SuspiciousChestRoom: 1/3 * MimicTooth.mimicChanceMultiplier(), otherwise a
		// chest. The chest prize is restricted to the implemented pool (documented gap).
		const random = currentGenerationRandom()
		const mimicToothLevel = level.trinketLevel('mimic-tooth')
		const mimicMultiplier = mimicToothMimicChanceMultiplier(mimicToothLevel)
		if (random.Float() < Math.fround(Math.fround(1 / 3) * mimicMultiplier)) {
			level.mobs.push({ typeId: 'mob:mimic', cell: center, source: 'SuspiciousChestRoom.paint' })
		} else {
			const prizes = ['item:worn-shortsword', 'item:cloth-armor', 'item:potion-of-healing'] as const
			level.items.push({ typeId: prizes[random.Int(prizes.length)]!, cell: center, quantity: 1, source: 'SuspiciousChestRoom.paint', heapType: 'chest' })
		}
	}
}

export class MinefieldRoom extends StandardRoom {
	override sizeCatProbs(): readonly number[] {
		return [4, 1, 0]
	}

	override canMerge(level: LevelContext, _other: Room, p: Point, _mergeTerrain: number): boolean {
		const cell = level.pointToCell(this.pointInside(p, 1))
		return level.map[cell] === Terrain.EMPTY
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		let mines = Math.round(Math.sqrt(this.square()))
		switch (this.sizeCat) {
			case SizeCategory.NORMAL:
				mines -= 3
				break
			case SizeCategory.LARGE:
				mines += 3
				break
			case SizeCategory.GIANT:
				mines += 9
				break
		}

		const random = currentGenerationRandom()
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
		// TrapMechanism.revealHiddenTrapChance(): the same cumulative reveal rule
		// RegularPainter uses for ordinary traps.
		const revealedChance = trapMechanismRevealHiddenTrapChance(level.trinketLevel('trap-mechanism'))
		let revealInc = 0
		for (let i = 0; i < mines; i++) {
			let pos: number
			do {
				pos = level.pointToCell(this.random(1))
			} while (level.traps.some(trap => trap.cell === pos))

			for (let j = 0; j < 8; j++) {
				const c = pos + neighbours8[random.Int(8)]!
				if (!level.traps.some(trap => trap.cell === c) && level.map[c] === Terrain.EMPTY) {
					paintSet(level, c, Terrain.EMBERS)
				}
			}

			revealInc += revealedChance
			const visible = revealInc >= 1
			if (visible) revealInc--
			paintSet(level, pos, visible ? Terrain.TRAP : Terrain.SECRET_TRAP)
			level.setTrap({
				typeId: TRAP_TYPES.EXPLOSIVE.typeId,
				cell: pos,
				visible,
				active: true,
				avoidsClosedSpaces: TRAP_TYPES.EXPLOSIVE.avoidsClosedSpaces,
				source: TRAP_TYPES.EXPLOSIVE.source,
			})
		}
	}
}

export const STANDARD_EXTRA_B = {
	hallway: HallwayRoom,
	libraryHall: LibraryHallRoom,
	libraryRing: LibraryRingRoom,
	statues: StatuesRoom,
	segmentedLibrary: SegmentedLibraryRoom,
	ruins: RuinsRoom,
	chasm: ChasmRoom,
	skulls: SkullsRoom,
	ritual: RitualRoom,
	plants: PlantsRoom,
	aquarium: AquariumRoom,
	platform: PlatformRoom,
	burned: BurnedRoom,
	fissure: FissureRoom,
	grassyGrave: GrassyGraveRoom,
	striped: StripedRoom,
	study: StudyRoom,
	suspiciousChest: SuspiciousChestRoom,
	minefield: MinefieldRoom,
} as const
