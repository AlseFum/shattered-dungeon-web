/*
 * Shattered Dungeon Web — SewerBossLevel rooms (Goo arena, boss entrance/exit,
 * Rat King secret room).
 *
 * Derived from:
 *   levels/SewerBossLevel.java
 *   levels/rooms/sewerboss/{GooBossRoom,DiamondGooRoom,WalledGooRoom,
 *     ThinPillarsGooRoom,ThickPillarsGooRoom,SewerBossEntranceRoom,SewerBossExitRoom}.java
 *   levels/rooms/secret/RatKingRoom.java
 * at the pinned upstream commit.
 *
 *
 * placement and boss transitions are ported. Rat KingRoom's carpet/statue/
 * pillow custom tiles are rendered by DungeonStage from
 * `environment/custom_tiles/rat_king_room.png`; the Goo nest and sewer exit
 * CustomTilemap payloads are still descriptors only. None of them affect rules
 * state.
 */

import { Terrain } from '../terrain'
import { Point, type GenerationRandom } from './geometry'
import {
	DOOR_TYPES,
	LevelContext,
	Room,
	SecretRoom,
	StandardRoom,
	currentGenerationRandom,
} from './room'
import {
	paintDrawInside,
	paintFill,
	paintFillDiamond,
	paintSet,
	paintSetPoint,
} from './painter'
import { fillPerimiterPaths } from './connection'
import { EntranceRoom, ExitRoom } from './entrance-exit'

// ---------------------------------------------------------------------------
// Goo arena
// ---------------------------------------------------------------------------

export abstract class GooBossRoom extends StandardRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 1, 0]
	}

	override canMerge(): boolean {
		return false
	}

	protected setupGooNest(level: LevelContext): void {
		level.customTiles.push({
			kind: 'goo-nest',
			left: this.left + Math.trunc(this.width() / 2) - 2,
			top: this.top + Math.trunc(this.height() / 2) - 2,
			width: 4 + (this.width() % 2),
			height: 4 + (this.height() % 2),
			data: { texture: 'sewer_boss' },
		})
	}

	protected spawnGoo(level: LevelContext): void {
		const cell = level.pointToCell(this.center())
		level.addMob('mob:goo', cell, 'levels/rooms/sewerboss/GooBossRoom.java#Goo')
	}
}

export class DiamondGooRoom extends GooBossRoom {
	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFillDiamond(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			let dirX: number
			let dirY: number
			if (door.x === this.left) {
				dirX = 1
				dirY = 0
			} else if (door.y === this.top) {
				dirX = 0
				dirY = 1
			} else if (door.x === this.right) {
				dirX = -1
				dirY = 0
			} else {
				dirX = 0
				dirY = -1
			}

			const curr = new Point(door)
			do {
				paintSetPoint(level, curr, Terrain.EMPTY_SP)
				curr.x += dirX
				curr.y += dirY
			} while (level.map[level.pointToCell(curr)] === Terrain.WALL)
		}

		paintFill(level, this.left + Math.trunc(this.width() / 2) - 1, this.top + Math.trunc(this.height() / 2) - 2, 2 + (this.width() % 2), 4 + (this.height() % 2), Terrain.WATER)
		paintFill(level, this.left + Math.trunc(this.width() / 2) - 2, this.top + Math.trunc(this.height() / 2) - 1, 4 + (this.width() % 2), 2 + (this.height() % 2), Terrain.WATER)

		this.setupGooNest(level)
		this.spawnGoo(level)
	}

	override canPlaceWater(_p: Point): boolean {
		return false
	}
}

export class WalledGooRoom extends GooBossRoom {
	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)
		paintFill(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY)

		const pillarW = Math.trunc((this.width() - 6) / 2)
		const pillarH = Math.trunc((this.height() - 6) / 2)

		paintFill(level, this.left + 2, this.top + 2, pillarW, 1, Terrain.WALL)
		paintFill(level, this.left + 2, this.top + 2, 1, pillarH, Terrain.WALL)

		paintFill(level, this.left + 2, this.bottom - 2, pillarW, 1, Terrain.WALL)
		paintFill(level, this.left + 2, this.bottom - 1 - pillarH, 1, pillarH, Terrain.WALL)

		paintFill(level, this.right - 1 - pillarW, this.top + 2, pillarW, 1, Terrain.WALL)
		paintFill(level, this.right - 2, this.top + 2, 1, pillarH, Terrain.WALL)

		paintFill(level, this.right - 1 - pillarW, this.bottom - 2, pillarW, 1, Terrain.WALL)
		paintFill(level, this.right - 2, this.bottom - 1 - pillarH, 1, pillarH, Terrain.WALL)

		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		paintFill(level, this.left + Math.trunc(this.width() / 2) - 1, this.top + Math.trunc(this.height() / 2) - 2, 2 + (this.width() % 2), 4 + (this.height() % 2), Terrain.WATER)
		paintFill(level, this.left + Math.trunc(this.width() / 2) - 2, this.top + Math.trunc(this.height() / 2) - 1, 4 + (this.width() % 2), 2 + (this.height() % 2), Terrain.WATER)

		this.setupGooNest(level)
		this.spawnGoo(level)
	}

	override canPlaceWater(_p: Point): boolean {
		return false
	}
}

export class ThinPillarsGooRoom extends GooBossRoom {
	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.WATER)

		const pillarW = (this.width() === 14 ? 4 : 2) + (this.width() % 2)
		const pillarH = (this.height() === 14 ? 4 : 2) + (this.height() % 2)

		if (this.height() < 12) {
			paintFill(level, this.left + Math.trunc((this.width() - pillarW) / 2), this.top + 2, pillarW, 1, Terrain.WALL)
			paintFill(level, this.left + Math.trunc((this.width() - pillarW) / 2), this.bottom - 2, pillarW, 1, Terrain.WALL)
		} else {
			paintFill(level, this.left + Math.trunc((this.width() - pillarW) / 2), this.top + 3, pillarW, 1, Terrain.WALL)
			paintFill(level, this.left + Math.trunc((this.width() - pillarW) / 2), this.bottom - 3, pillarW, 1, Terrain.WALL)
		}

		if (this.width() < 12) {
			paintFill(level, this.left + 2, this.top + Math.trunc((this.height() - pillarH) / 2), 1, pillarH, Terrain.WALL)
			paintFill(level, this.right - 2, this.top + Math.trunc((this.height() - pillarH) / 2), 1, pillarH, Terrain.WALL)
		} else {
			paintFill(level, this.left + 3, this.top + Math.trunc((this.height() - pillarH) / 2), 1, pillarH, Terrain.WALL)
			paintFill(level, this.right - 3, this.top + Math.trunc((this.height() - pillarH) / 2), 1, pillarH, Terrain.WALL)
		}

		fillPerimiterPaths(level, this, Terrain.EMPTY_SP)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		this.setupGooNest(level)
		this.spawnGoo(level)
	}
}

export class ThickPillarsGooRoom extends GooBossRoom {
	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.WATER)

		const pillarW = Math.trunc((this.width() - 8) / 2)
		const pillarH = Math.trunc((this.height() - 8) / 2)

		paintFill(level, this.left + 2, this.top + 2, pillarW + 1, pillarH + 1, Terrain.WALL)
		paintFill(level, this.left + 2, this.bottom - 2 - pillarH, pillarW + 1, pillarH + 1, Terrain.WALL)
		paintFill(level, this.right - 2 - pillarW, this.top + 2, pillarW + 1, pillarH + 1, Terrain.WALL)
		paintFill(level, this.right - 2 - pillarW, this.bottom - 2 - pillarH, pillarW + 1, pillarH + 1, Terrain.WALL)

		fillPerimiterPaths(level, this, Terrain.EMPTY_SP)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		this.setupGooNest(level)
		this.spawnGoo(level)
	}
}

export function randomGooRoom(random: GenerationRandom): GooBossRoom {
	switch (random.Int(4)) {
		case 0:
		default:
			return new DiamondGooRoom()
		case 1:
			return new WalledGooRoom()
		case 2:
			return new ThinPillarsGooRoom()
		case 3:
			return new ThickPillarsGooRoom()
	}
}

// ---------------------------------------------------------------------------
// SewerBossEntranceRoom / SewerBossExitRoom
// ---------------------------------------------------------------------------

export class SewerBossEntranceRoom extends EntranceRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 7)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 7)
	}

	override paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, 1, Terrain.WALL_DECO)
		paintFill(level, this.left + 1, this.top + 2, this.width() - 2, 1, Terrain.WATER)

		let entrance: number
		do {
			entrance = level.pointToCell(this.random(3))
		} while (level.findMob(entrance) !== undefined)
		paintSet(level, entrance, Terrain.ENTRANCE)
		level.addTransition(entrance, 'regular-entrance')

		for (const door of this.connected.values()) {
			if (!door) continue
			door.setType(DOOR_TYPES.REGULAR)
			if (door.y === this.top || door.y === this.top + 1) {
				paintDrawInside(level, this, door, 1, Terrain.WATER)
			}
		}
	}
}

export class SewerBossExitRoom extends ExitRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 8)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 8)
	}

	override paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		const c = this.center()
		paintFill(level, c.x - 1, c.y - 1, 3, 2, Terrain.WALL)
		paintFill(level, c.x - 1, c.y + 1, 3, 1, Terrain.EMPTY_SP)

		const exitCell = level.pointToCell(c)
		paintSetPoint(level, c, Terrain.LOCKED_EXIT)
		const transition = level.addTransition(exitCell, 'regular-exit')
		level.transitions[level.transitions.indexOf(transition)] = {
			...transition,
			left: transition.left - 1,
			top: transition.top - 1,
			right: transition.right + 1,
		}

		level.customTiles.push({ kind: 'sewer-exit', left: c.x - 1, top: c.y, width: 3, height: 3 })
		level.customWalls.push({ kind: 'sewer-exit-overhang', left: c.x - 1, top: c.y - 2, width: 3, height: 2 })
	}
}

// ---------------------------------------------------------------------------
// RatKingRoom
// ---------------------------------------------------------------------------

export class RatKingRoom extends SecretRoom {
	override minWidth(): number {
		return 7
	}

	override maxWidth(): number {
		return 7
	}

	override minHeight(): number {
		return 7
	}

	override maxHeight(): number {
		return 7
	}

	override canConnect(room: Room): boolean {
		return !(room instanceof SewerBossEntranceRoom) && super.canConnect(room)
	}

	override canPlaceWater(_p: Point): boolean {
		return false
	}

	override canPlaceGrass(_p: Point): boolean {
		return false
	}

	override canPlaceTrap(_p: Point): boolean {
		return false
	}

	override paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		paintFill(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY_SP)

		const entrance = this.entrance()
		if (!entrance) throw new Error('RatKingRoom has no entrance door')
		entrance.setType(DOOR_TYPES.HIDDEN)
		const door = level.pointToCell(entrance)

		const center = level.pointToCell(this.center())
		const w = level.width
		const statuePositions = [
			center - 2 - 2 * w,
			center - 2 * w,
			center + 2 - 2 * w,
			center + 2,
			center + 2 + 2 * w,
			center + 2 * w,
			center - 2 + 2 * w,
			center - 2,
		]
		for (const cell of statuePositions) {
			if (level.distance(door, cell) >= 2) paintSet(level, cell, Terrain.CUSTOM_DECO)
		}

		level.customTiles.push({ kind: 'rat-king-carpet', left: this.left + 2, top: this.top + 2, width: this.width() - 4, height: this.height() - 4 })
		level.customTiles.push({ kind: 'rat-king-deco', left: this.left + 1, top: this.top + 1, width: this.width() - 2, height: this.height() - 2 })
		level.customTerrain.push({ kind: 'rat-king-statues', left: this.left + 1, top: this.top, width: this.width() - 2, height: this.height() })
		level.customWalls.push({ kind: 'statue-overhang', left: this.left + 1, top: this.top, width: this.width() - 2, height: this.height() })

		level.addMob('mob:rat-king', center, 'levels/rooms/secret/RatKingRoom.java#RatKing')

		for (const p of this.getPoints()) {
			const cell = level.pointToCell(p)
			if (cell !== center && (level.map[cell] === Terrain.EMPTY || level.map[cell] === Terrain.EMPTY_SP)) {
				const quantity = currentGenerationRandom().IntRange(5, 20)
				level.drop('item:gold', cell, quantity, 'levels/rooms/secret/RatKingRoom.java#Gold')
			}
		}
	}
}

// ---------------------------------------------------------------------------
// Level-level boss spawn helper
// ---------------------------------------------------------------------------

/** Stable boss/secret room names (survive minification). */
export function sewerBossRoomTypeName(room: Room): string | null {
	if (room instanceof DiamondGooRoom) return 'DiamondGooRoom'
	if (room instanceof WalledGooRoom) return 'WalledGooRoom'
	if (room instanceof ThinPillarsGooRoom) return 'ThinPillarsGooRoom'
	if (room instanceof ThickPillarsGooRoom) return 'ThickPillarsGooRoom'
	if (room instanceof SewerBossEntranceRoom) return 'SewerBossEntranceRoom'
	if (room instanceof SewerBossExitRoom) return 'SewerBossExitRoom'
	if (room instanceof RatKingRoom) return 'RatKingRoom'
	return null
}

export const BOSS_ROOMS = {
	goo: GooBossRoom,
	diamond: DiamondGooRoom,
	walled: WalledGooRoom,
	thin: ThinPillarsGooRoom,
	thick: ThickPillarsGooRoom,
	entrance: SewerBossEntranceRoom,
	exit: SewerBossExitRoom,
	ratKing: RatKingRoom,
} as const
