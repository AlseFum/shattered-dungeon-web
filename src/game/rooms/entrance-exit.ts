/*
 * Shattered Dungeon Web — Sewer entrance/exit room variants (depths 1–5).
 *
 * Derived from:
 *   levels/rooms/standard/entrance/{EntranceRoom,WaterBridgeEntranceRoom,
 *     RegionDecoPatchEntranceRoom,RingEntranceRoom,CircleBasinEntranceRoom}.java
 *   levels/rooms/standard/exit/{ExitRoom,WaterBridgeExitRoom,
 *     RegionDecoPatchExitRoom,RingExitRoom,CircleBasinExitRoom}.java
 * at the pinned upstream commit.
 *
 *
 * are ported. Early guide-page drops are placed by the three upstream call
 * sites (`EntranceRoom`, `WaterBridgeEntranceRoom`,
 * `RegionDecoPatchEntranceRoom`) on the separate pushed RNG stream.
 */

import { Terrain } from '../terrain'
import { Point, type GenerationRandom } from './geometry'
import {
	DOOR_TYPES,
	LevelContext,
	Room,
	StandardRoom,
	currentGenerationRandom,
} from './room'
import { paintFill, paintSet } from './painter'
import { WaterBridgeRoom, RegionDecoPatchRoom, RingRoom, CircleBasinRoom } from './standard-core'
import { CaveRoom, CavesFissureRoom, ChasmBridgeRoom, CircleWallRoom, RegionDecoBridgeRoom } from './standard-extra-a'
import { ChasmRoom, HallwayRoom, LibraryHallRoom, LibraryRingRoom, RitualRoom, RuinsRoom, StatuesRoom } from './standard-extra-b'
import { ITEM_IDS } from '../content-ids'
import { GUIDE_PAGE_NAMES, JOURNAL_DOCUMENT_IDS } from '../journal-pages'
import { found, read } from '../journal-state'

const NEIGHBOURS4 = (width: number): number[] => [-width, -1, +1, +width]
const NEIGHBOURS8 = (width: number): number[] => [
	-width - 1,
	-width,
	-width + 1,
	-1,
	+1,
	+width - 1,
	+width,
	+width + 1,
]

function transitionTypeForEntrance(level: LevelContext): 'surface' | 'regular-entrance' {
	return level.depth === 1 ? 'surface' : 'regular-entrance'
}

/**
 * `EntranceRoom.placeEarlyGuidePages`.
 *
 * Only `EntranceRoom`, `WaterBridgeEntranceRoom` and
 * `RegionDecoPatchEntranceRoom` call it upstream (depths 1-2 only roll those
 * two concrete rooms, so every 1/2 entrance drops one item).
 *
 * Upstream gates the drops on the process-global `Document` page state:
 * `!isPageRead(GUIDE_INTRO) || SPDSettings.intro()` on floor 1 and
 * `!isPageFound(GUIDE_SEARCHING)` on floor 2. This port passes the per-save
 * `engine:journal` state through `LevelContext.journal`; a missing state is a
 * fresh save and keeps the unmodified drops. `SPDSettings.intro()` replay is
 * not wired yet (recorded as a batch gap).
 */
export function placeEarlyGuidePages(level: LevelContext, room: Room): void {
	const random = currentGenerationRandom()
	const journal = level.journal
	const introRead = journal ? read(journal, JOURNAL_DOCUMENT_IDS.adventurersGuide, GUIDE_PAGE_NAMES.intro) : false
	const searchingFound = journal ? found(journal, JOURNAL_DOCUMENT_IDS.adventurersGuide, GUIDE_PAGE_NAMES.searching) : false
	// Upstream uses a separate generator so meta progression cannot perturb levelgen.
	random.pushGenerator()
	try {
		// The first guidebook drop on floor 1.
		if (level.depth === 1 && !introRead) {
			level.drop(ITEM_IDS.guidebook, earlyGuidePageCell(level, room), 1, 'EntranceRoom.placeEarlyGuidePages')
		}
		// The Searching guide page on floor 2.
		if (level.depth === 2 && !searchingFound) {
			level.drop(ITEM_IDS.guidePage, earlyGuidePageCell(level, room), 1, 'EntranceRoom.placeEarlyGuidePages', undefined, {
				journalPage: { document: JOURNAL_DOCUMENT_IDS.adventurersGuide, page: GUIDE_PAGE_NAMES.searching },
			})
		}
	} finally {
		random.popGenerator()
	}
}

/** Shared `do { IntRange x/y } while (entrance || REGION_DECO)` cell roll. */
function earlyGuidePageCell(level: LevelContext, room: Room): number {
	const random = currentGenerationRandom()
	let pos: number
	do {
		// upstream: can't be on bottom row of tiles
		pos = level.pointToCell(new Point(
			random.IntRange(room.left + 1, room.right - 1),
			random.IntRange(room.top + 1, room.bottom - 2),
		))
	} while (pos === level.entrance() || level.map[pos] === Terrain.REGION_DECO)
	return pos
}


// ---------------------------------------------------------------------------
// Generic EntranceRoom / ExitRoom bases (used by SewerBoss* and as fallbacks)
// ---------------------------------------------------------------------------

export class EntranceRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 5)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 5)
	}

	override isEntrance(): boolean {
		return true
	}

	override canMerge(level: LevelContext, other: Room, p: Point, mergeTerrain: number): boolean {
		return level.depth <= 2 ? false : super.canMerge(level, other, p, mergeTerrain)
	}

	override canPlaceTrap(p: Point): boolean {
		return activeDepth === 1 ? false : super.canPlaceTrap(p)
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)

		let entrance: number
		do {
			entrance = level.pointToCell(this.random(2))
		} while (level.findMob(entrance) !== undefined)
		paintSet(level, entrance, Terrain.ENTRANCE)
		level.addTransition(entrance, level.depth === 1 ? 'surface' : 'regular-entrance')
		placeEarlyGuidePages(level, this)
	}
}

export class ExitRoom extends StandardRoom {
	override minWidth(): number {
		return Math.max(super.minWidth(), 5)
	}

	override minHeight(): number {
		return Math.max(super.minHeight(), 5)
	}

	override isExit(): boolean {
		return true
	}

	paint(level: LevelContext): void {
		paintFill(level, this.left, this.top, this.width(), this.height(), Terrain.WALL)
		paintFill(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
		const exit = level.pointToCell(this.random(2))
		paintSet(level, exit, Terrain.EXIT)
		level.addTransition(exit, 'regular-exit')
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.pointToCell(p) !== level.exit()
	}
}

// ---------------------------------------------------------------------------
// WaterBridge
// ---------------------------------------------------------------------------

export class WaterBridgeEntranceRoom extends WaterBridgeRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override isEntrance(): boolean {
		return true
	}

	override canMerge(level: LevelContext, other: Room, p: Point, mergeTerrain: number): boolean {
		return level.depth <= 2 ? false : super.canMerge(level, other, p, mergeTerrain)
	}

	override canPlaceTrap(p: Point): boolean {
		return currentLevelDepth() === 1 ? false : super.canPlaceTrap(p)
	}

	override paint(level: LevelContext): void {
		super.paint(level)
		let entrance: number
		do {
			entrance = level.pointToCell(this.random(2))
		} while ((this.spaceRect !== null && this.spaceRect.inside(level.cellToPoint(entrance))) || level.findMob(entrance) !== undefined)

		for (const i of NEIGHBOURS8(level.width)) paintSet(level, entrance + i, Terrain.EMPTY)
		paintSet(level, entrance, Terrain.ENTRANCE)
		level.addTransition(entrance, transitionTypeForEntrance(level))
		placeEarlyGuidePages(level, this)
	}
}

export class WaterBridgeExitRoom extends WaterBridgeRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override isExit(): boolean {
		return true
	}

	override paint(level: LevelContext): void {
		super.paint(level)
		let exit: number
		do {
			exit = level.pointToCell(this.random(2))
		} while ((this.spaceRect !== null && this.spaceRect.inside(level.cellToPoint(exit))) || level.findMob(exit) !== undefined)

		for (const i of NEIGHBOURS8(level.width)) paintSet(level, exit + i, Terrain.EMPTY)
		paintSet(level, exit, Terrain.EXIT)
		level.addTransition(exit, 'regular-exit')
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.pointToCell(p) !== level.exit()
	}
}

// ---------------------------------------------------------------------------
// RegionDecoPatch
// ---------------------------------------------------------------------------

export class RegionDecoPatchEntranceRoom extends RegionDecoPatchRoom {
	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override isEntrance(): boolean {
		return true
	}

	override canMerge(level: LevelContext, other: Room, p: Point, mergeTerrain: number): boolean {
		return level.depth <= 2 ? false : super.canMerge(level, other, p, mergeTerrain)
	}

	override canPlaceTrap(p: Point): boolean {
		return currentLevelDepth() === 1 ? false : super.canPlaceTrap(p)
	}

	override paint(level: LevelContext): void {
		super.paint(level)

		let entrance: number
		let tries = 30
		let valid: boolean
		do {
			entrance = level.pointToCell(this.random(2))
			if (tries-- > 0) {
				valid = level.map[entrance] !== Terrain.REGION_DECO && level.findMob(entrance) === undefined
			} else {
				valid = false
				for (const i of NEIGHBOURS4(level.width)) {
					if (level.map[entrance + i] !== Terrain.REGION_DECO) valid = true
				}
				valid = valid && level.findMob(entrance) === undefined
			}
		} while (!valid)

		paintSet(level, entrance, Terrain.ENTRANCE)
		for (const i of NEIGHBOURS8(level.width)) paintSet(level, entrance + i, Terrain.EMPTY)
		level.addTransition(entrance, transitionTypeForEntrance(level))
		placeEarlyGuidePages(level, this)
	}
}

export class RegionDecoPatchExitRoom extends RegionDecoPatchRoom {
	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override isExit(): boolean {
		return true
	}

	override paint(level: LevelContext): void {
		super.paint(level)

		let exit: number
		let tries = 30
		let valid: boolean
		do {
			exit = level.pointToCell(this.random(2))
			if (tries-- > 0) {
				valid = level.map[exit] !== Terrain.REGION_DECO && level.findMob(exit) === undefined
			} else {
				valid = false
				for (const i of NEIGHBOURS4(level.width)) {
					if (level.map[exit + i] !== Terrain.REGION_DECO) valid = true
				}
				valid = valid && level.findMob(exit) === undefined
			}
		} while (!valid)

		paintSet(level, exit, Terrain.EXIT)
		for (const i of NEIGHBOURS8(level.width)) paintSet(level, exit + i, Terrain.EMPTY)
		level.addTransition(exit, 'regular-exit')
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.pointToCell(p) !== level.exit()
	}
}

// ---------------------------------------------------------------------------
// Ring
// ---------------------------------------------------------------------------

export class RingEntranceRoom extends RingRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 1, 0]
	}

	override isEntrance(): boolean {
		return true
	}

	protected override centerDecoTiles(): number {
		return Terrain.EMPTY_SP
	}

	protected override placeCenterDetail(level: LevelContext, cell: number): void {
		paintSet(level, cell, Terrain.ENTRANCE_SP)
		level.addTransition(cell, 'regular-entrance')
	}
}

export class RingExitRoom extends RingRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 1, 0]
	}

	override isExit(): boolean {
		return true
	}

	protected override centerDecoTiles(): number {
		return Terrain.EMPTY_SP
	}

	protected override placeCenterDetail(level: LevelContext, cell: number): void {
		paintSet(level, cell, Terrain.EXIT)
		level.addTransition(cell, 'regular-exit')
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.pointToCell(p) !== level.exit()
	}
}

// ---------------------------------------------------------------------------
// CircleBasin
// ---------------------------------------------------------------------------

export class CircleBasinEntranceRoom extends CircleBasinRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 1, 0]
	}

	override isEntrance(): boolean {
		return true
	}

	override paint(level: LevelContext): void {
		super.paint(level)
		const entrance = level.pointToCell(this.center())
		paintSet(level, entrance, Terrain.ENTRANCE_SP)
		level.addTransition(entrance, 'regular-entrance')
	}
}

export class CircleBasinExitRoom extends CircleBasinRoom {
	override sizeCatProbs(): readonly number[] {
		return [0, 1, 0]
	}

	override isExit(): boolean {
		return true
	}

	override paint(level: LevelContext): void {
		super.paint(level)
		const exit = level.pointToCell(this.center())
		paintSet(level, exit, Terrain.EXIT)
		level.addTransition(exit, 'regular-exit')
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.pointToCell(p) !== level.exit()
	}
}


// Region entrance/exit rooms: thin wrappers over the corresponding standard
// room, with the upstream entrance/exit transition placement.
function placeEntrance(level: LevelContext, room: Room): void {
	let cell: number
	do {
		cell = level.pointToCell(room.random(2))
	} while (level.findMob(cell) !== undefined || level.map[cell] === Terrain.REGION_DECO)
	paintSet(level, cell, Terrain.ENTRANCE)
	level.addTransition(cell, transitionTypeForEntrance(level))
}

function placeExit(level: LevelContext, room: Room): void {
	let cell: number
	do {
		cell = level.pointToCell(room.random(2))
	} while (level.findMob(cell) !== undefined || level.map[cell] === Terrain.ENTRANCE)
	paintSet(level, cell, Terrain.EXIT)
	level.addTransition(cell, 'regular-exit')
}

class CaveEntranceRoom extends CaveRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class CavesFissureEntranceRoom extends CavesFissureRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class RegionDecoBridgeEntranceRoom extends RegionDecoBridgeRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class ChasmBridgeEntranceRoom extends ChasmBridgeRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class CircleWallEntranceRoom extends CircleWallRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class HallwayEntranceRoom extends HallwayRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class StatuesEntranceRoom extends StatuesRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class LibraryHallEntranceRoom extends LibraryHallRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class LibraryRingEntranceRoom extends LibraryRingRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class ChasmEntranceRoom extends ChasmRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class RitualEntranceRoom extends RitualRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class RuinsEntranceRoom extends RuinsRoom {
	override isEntrance(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeEntrance(level, this) }
}
class CaveExitRoom extends CaveRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class CavesFissureExitRoom extends CavesFissureRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class RegionDecoBridgeExitRoom extends RegionDecoBridgeRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class ChasmBridgeExitRoom extends ChasmBridgeRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class CircleWallExitRoom extends CircleWallRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class HallwayExitRoom extends HallwayRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class StatuesExitRoom extends StatuesRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class LibraryHallExitRoom extends LibraryHallRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class LibraryRingExitRoom extends LibraryRingRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class ChasmExitRoom extends ChasmRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class RitualExitRoom extends RitualRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}
class RuinsExitRoom extends RuinsRoom {
	override isExit(): boolean { return true }
	override paint(level: LevelContext): void { super.paint(level); placeExit(level, this) }
}

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

export const ENTRANCE_ROOMS = [
	WaterBridgeEntranceRoom,
	RegionDecoPatchEntranceRoom,
	RingEntranceRoom,
	CircleBasinEntranceRoom,
	WaterBridgeEntranceRoom,
	ChasmBridgeEntranceRoom,
	WaterBridgeEntranceRoom,
	RegionDecoPatchEntranceRoom,
	CaveEntranceRoom,
	RegionDecoBridgeEntranceRoom,
	CavesFissureEntranceRoom,
	CircleWallEntranceRoom,
	HallwayEntranceRoom,
	StatuesEntranceRoom,
	LibraryHallEntranceRoom,
	LibraryRingEntranceRoom,
	RegionDecoPatchEntranceRoom,
	RuinsEntranceRoom,
	ChasmEntranceRoom,
	RitualEntranceRoom,
] as const

export const EXIT_ROOMS = [
	WaterBridgeExitRoom,
	RegionDecoPatchExitRoom,
	RingExitRoom,
	CircleBasinExitRoom,
	WaterBridgeExitRoom,
	ChasmBridgeExitRoom,
	WaterBridgeExitRoom,
	RegionDecoPatchExitRoom,
	CaveExitRoom,
	RegionDecoBridgeExitRoom,
	CavesFissureExitRoom,
	CircleWallExitRoom,
	HallwayExitRoom,
	StatuesExitRoom,
	LibraryHallExitRoom,
	LibraryRingExitRoom,
	RegionDecoPatchExitRoom,
	RuinsExitRoom,
	ChasmExitRoom,
	RitualExitRoom,
] as const

export const ENTRANCE_ROOM_TYPE_NAMES = [
	'WaterBridgeEntranceRoom', 'RegionDecoPatchEntranceRoom', 'RingEntranceRoom', 'CircleBasinEntranceRoom',
	'RegionDecoLineEntranceRoom', 'ChasmBridgeEntranceRoom', 'PillarsEntranceRoom', 'CellBlockEntranceRoom',
	'CaveEntranceRoom', 'RegionDecoBridgeEntranceRoom', 'CavesFissureEntranceRoom', 'CircleWallEntranceRoom',
	'HallwayEntranceRoom', 'StatuesEntranceRoom', 'LibraryHallEntranceRoom', 'LibraryRingEntranceRoom',
	'RegionDecoPatchEntranceRoom', 'RuinsEntranceRoom', 'ChasmEntranceRoom', 'RitualEntranceRoom',
] as const

export const EXIT_ROOM_TYPE_NAMES = [
	'WaterBridgeExitRoom', 'RegionDecoPatchExitRoom', 'RingExitRoom', 'CircleBasinExitRoom',
	'RegionDecoLineExitRoom', 'ChasmBridgeExitRoom', 'PillarsExitRoom', 'CellBlockExitRoom',
	'CaveExitRoom', 'RegionDecoBridgeExitRoom', 'CavesFissureExitRoom', 'CircleWallExitRoom',
	'HallwayExitRoom', 'StatuesExitRoom', 'LibraryHallExitRoom', 'LibraryRingExitRoom',
	'RegionDecoPatchExitRoom', 'RuinsExitRoom', 'ChasmExitRoom', 'RitualExitRoom',
] as const

export function entranceExitRoomTypeName(room: Room): string | null {
	let index = ENTRANCE_ROOMS.findIndex(Ctor => room instanceof Ctor)
	if (index >= 0) return ENTRANCE_ROOM_TYPE_NAMES[index]!
	index = EXIT_ROOMS.findIndex(Ctor => room instanceof Ctor)
	if (index >= 0) return EXIT_ROOM_TYPE_NAMES[index]!
	if (room instanceof EntranceRoom) return 'EntranceRoom'
	if (room instanceof ExitRoom) return 'ExitRoom'
	return null
}

const entranceChances = (start: number, early = false): readonly number[] =>
	Array.from({ length: 20 }, (_, index) => early && index >= 2 ? 0 : index === start ? 4 : index === start + 1 ? 3 : index === start + 2 ? 2 : index === start + 3 ? 1 : 0)

const exitChances = (start: number, early = false): readonly number[] =>
	Array.from({ length: 20 }, (_, index) => early && index >= 2 ? 0 : index === start ? 4 : index === start + 1 ? 3 : index === start + 2 ? 2 : index === start + 3 ? 1 : 0)

export const ENTRANCE_CHANCES: Readonly<Record<number, readonly number[]>> = Object.freeze({
	1: entranceChances(0, true),
	2: entranceChances(0, true),
	3: entranceChances(0), 4: entranceChances(0), 5: entranceChances(0),
	6: entranceChances(4), 7: entranceChances(4), 8: entranceChances(4), 9: entranceChances(4), 10: entranceChances(4),
	11: entranceChances(8), 12: entranceChances(8), 13: entranceChances(8), 14: entranceChances(8), 15: entranceChances(8),
	16: entranceChances(12), 17: entranceChances(12), 18: entranceChances(12), 19: entranceChances(12), 20: entranceChances(12),
	21: entranceChances(16), 22: entranceChances(16), 23: entranceChances(16), 24: entranceChances(16),
})

export const EXIT_CHANCES: Readonly<Record<number, readonly number[]>> = Object.freeze({
	1: exitChances(0, true),
	2: exitChances(0), 3: exitChances(0), 4: exitChances(0), 5: exitChances(0),
	6: exitChances(4), 7: exitChances(4), 8: exitChances(4), 9: exitChances(4), 10: exitChances(4),
	11: exitChances(8), 12: exitChances(8), 13: exitChances(8), 14: exitChances(8), 15: exitChances(8),
	16: exitChances(12), 17: exitChances(12), 18: exitChances(12), 19: exitChances(12), 20: exitChances(12),
	21: exitChances(16), 22: exitChances(16), 23: exitChances(16), 24: exitChances(16),
})

export function createEntranceRoom(random: GenerationRandom, depth: number): StandardRoom {
	const chances = ENTRANCE_CHANCES[depth]
	if (!chances) throw new Error(`no entrance-room table for depth ${depth}`)
	const index = random.chances(chances)
	const Ctor = ENTRANCE_ROOMS[index]
	if (!Ctor) throw new Error(`invalid entrance-room index ${index}`)
	return new Ctor()
}

export function createExitRoom(random: GenerationRandom, depth: number): StandardRoom {
	const chances = EXIT_CHANCES[depth]
	if (!chances) throw new Error(`no exit-room table for depth ${depth}`)
	const index = random.chances(chances)
	const Ctor = EXIT_ROOMS[index]
	if (!Ctor) throw new Error(`invalid exit-room index ${index}`)
	return new Ctor()
}

// `canPlaceTrap` has no Level argument upstream (it reads Dungeon.depth).
// Generation installs the active depth here for the duration of the paint.
let activeDepth = 0
export function setActiveGenerationDepth(depth: number): void {
	activeDepth = depth
}
export function currentLevelDepth(): number {
	return activeDepth
}
