/*
 * Shattered Dungeon Web — exact standard-room registry for Sewer/SewerBoss.
 *
 * Derived from:
 *   levels/rooms/standard/StandardRoom.java (class list and per-depth chances)
 * at the pinned upstream commit.
 *
 * copied verbatim, including the duplicate RegionDecoPatchRoom entry at index
 * 21. Item/mob contents of several rooms remain outside this slice; terrain
 * painting is implemented for every class listed here.
 */

import type { GenerationRandom } from './geometry'
import { StandardRoom } from './room'
import {
	SewerPipeRoom,
	RingRoom,
	WaterBridgeRoom,
	RegionDecoPatchRoom,
	CircleBasinRoom,
} from './standard-core'
import {
	RegionDecoLineRoom,
	SegmentedRoom,
	PillarsRoom,
	ChasmBridgeRoom,
	CellBlockRoom,
	CaveRoom,
	CavesFissureRoom,
	CirclePitRoom,
	CircleWallRoom,
	RegionDecoBridgeRoom,
} from './standard-extra-a'
import {
	HallwayRoom,
	LibraryHallRoom,
	LibraryRingRoom,
	StatuesRoom,
	SegmentedLibraryRoom,
	RuinsRoom,
	ChasmRoom,
	SkullsRoom,
	RitualRoom,
	PlantsRoom,
	AquariumRoom,
	PlatformRoom,
	BurnedRoom,
	FissureRoom,
	GrassyGraveRoom,
	StripedRoom,
	StudyRoom,
	SuspiciousChestRoom,
	MinefieldRoom,
} from './standard-extra-b'

/** Fixed upstream class order from `StandardRoom.rooms`. */
export const STANDARD_ROOM_CLASSES = [
	SewerPipeRoom,
	RingRoom,
	WaterBridgeRoom,
	RegionDecoPatchRoom,
	CircleBasinRoom,

	RegionDecoLineRoom,
	SegmentedRoom,
	PillarsRoom,
	ChasmBridgeRoom,
	CellBlockRoom,

	CaveRoom,
	RegionDecoBridgeRoom,
	CavesFissureRoom,
	CirclePitRoom,
	CircleWallRoom,

	HallwayRoom,
	LibraryHallRoom,
	LibraryRingRoom,
	StatuesRoom,
	SegmentedLibraryRoom,

	RuinsRoom,
	RegionDecoPatchRoom,
	ChasmRoom,
	SkullsRoom,
	RitualRoom,

	PlantsRoom,
	AquariumRoom,
	PlatformRoom,
	BurnedRoom,
	FissureRoom,
	GrassyGraveRoom,
	StripedRoom,
	StudyRoom,
	SuspiciousChestRoom,
	MinefieldRoom,
] as const

/** Stable string literals parallel to STANDARD_ROOM_CLASSES (survive minification). */
export const STANDARD_ROOM_TYPE_NAMES = [
	'SewerPipeRoom',
	'RingRoom',
	'WaterBridgeRoom',
	'RegionDecoPatchRoom',
	'CircleBasinRoom',

	'RegionDecoLineRoom',
	'SegmentedRoom',
	'PillarsRoom',
	'ChasmBridgeRoom',
	'CellBlockRoom',

	'CaveRoom',
	'RegionDecoBridgeRoom',
	'CavesFissureRoom',
	'CirclePitRoom',
	'CircleWallRoom',

	'HallwayRoom',
	'LibraryHallRoom',
	'LibraryRingRoom',
	'StatuesRoom',
	'SegmentedLibraryRoom',

	'RuinsRoom',
	'RegionDecoPatchRoom',
	'ChasmRoom',
	'SkullsRoom',
	'RitualRoom',

	'PlantsRoom',
	'AquariumRoom',
	'PlatformRoom',
	'BurnedRoom',
	'FissureRoom',
	'GrassyGraveRoom',
	'StripedRoom',
	'StudyRoom',
	'SuspiciousChestRoom',
	'MinefieldRoom',
] as const

const DEPTH_1 = [
	16, 8, 8, 4, 4,
	...new Array<number>(20).fill(0),
	1, 0, 1, 0, 1, 0, 1, 1, 0, 0,
]

const DEPTH_2 = [
	16, 8, 8, 4, 4,
	...new Array<number>(20).fill(0),
	1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
]

const DEPTH_3 = DEPTH_2
const DEPTH_4 = DEPTH_2

const DEPTH_6 = [
	0, 0, 0, 0, 0,
	10, 10, 10, 5, 5,
	...new Array<number>(15).fill(0),
	1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
]

const DEPTH_21 = [
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	10, 10, 10, 5, 5,
	1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
]

const DEPTH_16 = [
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	10, 10, 10, 5, 5,
	...new Array<number>(5).fill(0),
	1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
]

const DEPTH_11 = [
	0, 0, 0, 0, 0,
	0, 0, 0, 0, 0,
	16, 8, 8, 4, 4,
	...new Array<number>(10).fill(0),
	1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
]

const DEPTH_5 = [
	16, 8, 8, 4, 0,
	...new Array<number>(30).fill(0),
]

export const STANDARD_ROOM_CHANCES: Readonly<Record<number, readonly number[]>> = Object.freeze({
	1: DEPTH_1,
	2: DEPTH_2,
	3: DEPTH_3,
	4: DEPTH_4,
	5: DEPTH_5,
	6: DEPTH_6,
	7: DEPTH_6,
	8: DEPTH_6,
	9: DEPTH_6,
	10: DEPTH_6,
	11: DEPTH_11,
	12: DEPTH_11,
	13: DEPTH_11,
	14: DEPTH_11,
	15: DEPTH_11,
	16: DEPTH_16,
	17: DEPTH_16,
	18: DEPTH_16,
	19: DEPTH_16,
	21: DEPTH_21,
	22: DEPTH_21,
	23: DEPTH_21,
	24: DEPTH_21,
})

/** Stable room type string for a standard room, independent of minification. */
export function standardRoomTypeName(room: StandardRoom): string | null {
	const index = STANDARD_ROOM_CLASSES.findIndex(Ctor => room instanceof Ctor)
	return index >= 0 ? STANDARD_ROOM_TYPE_NAMES[index]! : null
}

/** Exact `StandardRoom.createRoom()` selection for the supported depths. */
export function createStandardRoom(random: GenerationRandom, depth: number): StandardRoom {
	const chances = STANDARD_ROOM_CHANCES[depth]
	if (!chances) throw new Error(`no standard-room table for depth ${depth}`)
	if (chances.length !== STANDARD_ROOM_CLASSES.length) {
		throw new Error(`standard-room table length mismatch at depth ${depth}`)
	}
	const index = random.chances(chances)
	const Ctor = STANDARD_ROOM_CLASSES[index]
	if (!Ctor) throw new Error(`invalid standard-room index ${index}`)
	return new Ctor()
}
