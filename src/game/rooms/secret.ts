/*
 * Shattered Dungeon Web — ported secret rooms (Maze, Laboratory, Library and
 * the batch modules named below) and the maze connection room.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/secret/SecretRoom.java
 *   .../secret/SecretMazeRoom.java, SecretLaboratoryRoom.java, SecretLibraryRoom.java
 *   .../rooms/connection/MazeConnectionRoom.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/features/Maze.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/painters/Painter.java
 *     (fill, fillEllipse, drawInside)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *     (randomWeapon/randomArmor defaults deck, floorSetTierProbs)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Dungeon.java (depth/5 tier)
 *
 *
 *
 * Scope: only secret rooms whose systems exist in this port are instantiated.
 *  - SecretMazeRoom uses the ported Maze generator and prize pipeline.
 *  - SecretLaboratoryRoom uses the ported ALCHEMY terrain/brew interaction and
 *    EnergyCrystal. The upstream `Alchemy` blob seeding is not ported (the brew
 *    command only needs an adjacent ALCHEMY tile), and exotic potions are not
 *    ported.
 *  - SecretLibraryRoom uses the ported scrolls; unimplemented scrolls and the
 *    ExoticScroll/ExoticCrystals branch are omitted.
 *  - SecretGardenRoom (plant Patch + Starflower/Seedpod/Dewcatcher) and
 *    SecretLarderRoom (Blandfruit + food pile) live in secret-garden.ts and use
 *    the ported plant/food systems. Their upstream Foliage light blob is not
 *    ported (lighting-only gap).
 *  - SecretHoardRoom/SecretArtilleryRoom/SecretRunestoneRoom/SecretSummoningRoom
 *    live in secret-bounty.ts; SecretWellRoom in secret-well.ts;
 *    SecretChestChasmRoom in secret-chasm.ts; SecretHoneypotRoom in
 *    secret-honeypot.ts. All reuse the ported trap, drop, Bee/Honeypot, gold,
 *    missile and well systems. `RatKingRoom` is not in this queue: it is part of
 *    SewerBossLevel and lives in sewer-boss.ts.
 */

import { ITEM_IDS, type ItemContentId } from '../content'
import { distanceMap, UNREACHABLE } from '../grid'
import { Terrain } from '../terrain'
import {
	ConnectionRoom,
	DOOR_TYPES,
	LevelContext,
	Room,
	SecretRoom,
	currentGenerationRandom,
	fillCells,
	fillRect,
} from './room'
import { paintFillEllipseRectInset } from './painter'
import { prizeDropOptions, randomUncursedPrize } from './special'
import { SecretGardenRoom, SecretLarderRoom } from './secret-garden'
import { SecretWellRoom } from './secret-well'
import { SecretChestChasmRoom } from './secret-chasm'
import { SecretHoneypotRoom } from './secret-honeypot'
import {
	SecretArtilleryRoom,
	SecretHoardRoom,
	SecretRunestoneRoom,
	SecretSummoningRoom,
} from './secret-bounty'
import { Point, type GenerationRandom } from './geometry'

const MazeCell = Object.freeze({ EMPTY: false, FILLED: true })
const allowDiagonals = false

type MazeGrid = boolean[][]

/** `Maze.generate(Room)`: border walls, door gaps, then `Maze.generate(boolean[][])`. */
export function generateRoomMaze(room: Room): MazeGrid {
	const maze: MazeGrid = []
	for (let x = 0; x < room.width(); x++) {
		maze.push(new Array<boolean>(room.height()).fill(MazeCell.EMPTY))
		for (let y = 0; y < room.height(); y++) {
			if (x === 0 || x === room.width() - 1 || y === 0 || y === room.height() - 1) {
				maze[x]![y] = MazeCell.FILLED
			}
		}
	}
	for (const door of room.connected.values()) {
		if (!door) continue
		const x = door.x - room.left
		const y = door.y - room.top
		if (x >= 0 && x < maze.length && y >= 0 && y < maze[0]!.length) maze[x]![y] = MazeCell.EMPTY
	}
	return generateMaze(maze)
}

/** Exact upstream `Maze.generate(boolean[][])`; mutates and returns the grid. */
export function generateMaze(maze: MazeGrid): MazeGrid {
	const random = currentGenerationRandom()
	let fails = 0
	while (fails < 2500) {
		let x: number
		let y: number
		do {
			x = random.Int(maze.length)
			y = random.Int(maze[0]!.length)
		} while (!maze[x]![y])

		const mov = decideDirection(maze, x, y, random)
		if (mov === null) {
			fails++
		} else {
			fails = 0
			let moves = 0
			do {
				x += mov[0]!
				y += mov[1]!
				maze[x]![y] = MazeCell.FILLED
				moves++
			} while (random.Int(moves) === 0 && checkValidMove(maze, x, y, mov))
		}
	}
	return maze
}

function decideDirection(
	maze: MazeGrid,
	x: number,
	y: number,
	random: GenerationRandom,
): readonly [number, number] | null {
	// Upstream relies on `&&` short-circuiting: each Int() call happens in order,
	// and checkValidMove only runs when the roll succeeds.
	if (random.Int(4) === 0 && checkValidMove(maze, x, y, [0, -1])) return [0, -1]
	if (random.Int(3) === 0 && checkValidMove(maze, x, y, [1, 0])) return [1, 0]
	if (random.Int(2) === 0 && checkValidMove(maze, x, y, [0, 1])) return [0, 1]
	if (checkValidMove(maze, x, y, [-1, 0])) return [-1, 0]
	return null
}

function checkValidMove(
	maze: MazeGrid,
	x: number,
	y: number,
	mov: readonly [number, number],
): boolean {
	const sideX = 1 - Math.abs(mov[0])
	const sideY = 1 - Math.abs(mov[1])

	x += mov[0]
	y += mov[1]

	if (x <= 0 || x >= maze.length - 1 || y <= 0 || y >= maze[0]!.length - 1) {
		return false
	} else if (maze[x]![y] || maze[x + sideX]![y + sideY] || maze[x - sideX]![y - sideY]) {
		return false
	}

	x += mov[0]
	y += mov[1]

	if (x <= 0 || x >= maze.length - 1 || y <= 0 || y >= maze[0]!.length - 1) {
		return false
	} else if (maze[x]![y]) {
		return false
	} else if (!allowDiagonals && (maze[x + sideX]![y + sideY] || maze[x - sideX]![y - sideY])) {
		return false
	}

	return true
}

/** `MazeConnectionRoom`: a small hidden maze corridor in front of a secret room. */
export class MazeConnectionRoom extends ConnectionRoom {
	override maxConnections(direction: number): number {
		return direction === Room.ALL ? 2 : 4
	}

	override paint(level: LevelContext): void {
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		let maze = generateRoomMaze(this)
		// Small mazes retry until the center is filled, which reads as a maze.
		while (
			this.width() >= 5 &&
			this.height() >= 5 &&
			(this.width() <= 7 || this.height() <= 7) &&
			maze[Math.trunc(this.width() / 2)]![Math.trunc(this.height() / 2)] === MazeCell.EMPTY
		) {
			maze = generateRoomMaze(this)
		}

		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		for (let x = 0; x < maze.length; x++) {
			for (let y = 0; y < maze[0]!.length; y++) {
				if (maze[x]![y] === MazeCell.FILLED) {
					fillCells(level, x + this.left, y + this.top, 1, 1, Terrain.WALL)
				}
			}
		}

		for (const door of this.connected.values()) {
			door?.setType(DOOR_TYPES.HIDDEN)
		}
	}
}

/**
 * `SecretMazeRoom`: a large maze with a chest at the cell farthest from the
 * entrance. The prize is a weapon or armor one floor set ahead, never cursed,
 * with a 1-in-3 chance of one extra upgrade. Only weapon/armor glyphs, which
 * are not ported, are omitted from `Weapon/Armor.random()`.
 */
export class SecretMazeRoom extends SecretRoom {
	override minWidth(): number {
		return 14
	}

	override minHeight(): number {
		return 14
	}

	override maxWidth(): number {
		return 18
	}

	override maxHeight(): number {
		return 18
	}

	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const maze = generateRoomMaze(this)
		const width = this.width()
		const height = this.height()
		const passable = new Array<boolean>(width * height).fill(false)
		for (let x = 0; x < width; x++) {
			for (let y = 0; y < height; y++) {
				if (maze[x]![y] === MazeCell.FILLED) {
					fillCells(level, x + this.left, y + this.top, 1, 1, Terrain.WALL)
				}
				passable[x + width * y] = maze[x]![y] === MazeCell.EMPTY
			}
		}

		const entrance = this.entrance()
		const entrancePos = entrance ? entrance.x - this.left + width * (entrance.y - this.top) : 0
		const distances = distanceMap(width, height, entrancePos, passable)

		let bestDist = 0
		let best = 0
		for (let i = 0; i < distances.length; i++) {
			if (distances[i] !== UNREACHABLE && distances[i]! > bestDist) {
				bestDist = distances[i]!
				best = i
			}
		}

		const prize = random.Int(2) === 0
			? randomUncursedPrize(random, level.depth, 'weapon')
			: randomUncursedPrize(random, level.depth, 'armor')
		// `if (Random.Int(3) == 0) prize.upgrade();`
		const prizeLevel = prize.level + (random.Int(3) === 0 ? 1 : 0)

		const cell = best % width + this.left + (Math.trunc(best / width) + this.top) * level.width
		level.drop(prize.typeId, cell, 1, 'secret-room:maze', 'chest', { ...prizeDropOptions(prize), level: prizeLevel })

		entrance?.setType(DOOR_TYPES.HIDDEN)
	}
}

/** `SecretLaboratoryRoom`: an alchemy pot plus crystals and ported potions. */
export class SecretLaboratoryRoom extends SecretRoom {
	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)

		this.entrance()?.setType(DOOR_TYPES.HIDDEN)

		const pot = this.center()
		level.map[level.pointToCell(pot)] = Terrain.ALCHEMY
		// Upstream also seeds an `Alchemy` blob here. This port's `brew` command
		// only requires an adjacent ALCHEMY tile, so no blob state is invented.

		for (let i = 0; i < 2; i++) {
			const pos = this.randomFreeCell(level, cell => level.map[cell] === Terrain.EMPTY_SP)
			if (pos < 0) continue
			level.drop(ITEM_IDS.energyCrystal, pos, random.IntRange(3, 5), 'secret-room:laboratory')
		}

		const n = random.IntRange(2, 3)
		const chances = this.potionChances()
		for (let i = 0; i < n; i++) {
			const pos = this.randomFreeCell(level, cell => level.map[cell] === Terrain.EMPTY_SP)
			if (pos < 0) continue

			const index = random.chances(chances.map(entry => entry[1]))
			if (index < 0) continue
			const [typeId] = chances[index]!
			chances[index] = [typeId, 0]
			// ExoticPotion/ExoticCrystals are not ported; upstream would roll the
			// exotic chance only for a mapped potion. No roll is consumed.
			level.drop(typeId, pos, 1, 'secret-room:laboratory')
		}
	}

	/**
	 * `SecretLaboratoryRoom.potionChances` filtered to ported potions. Upstream
	 * iterates a HashMap, whose order is unspecified; this port keeps the
	 * declaration order so generation is deterministic.
	 */
	private potionChances(): [ItemContentId, number][] {
		return [
			[ITEM_IDS.potionOfHealing, 1],
			[ITEM_IDS.potionOfLiquidFlame, 3],
			[ITEM_IDS.potionOfHaste, 4],
			[ITEM_IDS.potionOfInvisibility, 4],
			[ITEM_IDS.potionOfExperience, 6],
		]
	}

	private randomFreeCell(
		level: LevelContext,
		accept: (cell: number) => boolean,
	): number {
		for (let tries = 0; tries < 1000; tries++) {
			const cell = level.pointToCell(this.random())
			if (accept(cell) && !level.itemCells.has(cell)) return cell
		}
		for (let y = this.top + 1; y < this.bottom; y++) {
			for (let x = this.left + 1; x < this.right; x++) {
				const cell = x + y * level.width
				if (accept(cell) && !level.itemCells.has(cell)) return cell
			}
		}
		return -1
	}
}

/** `SecretLibraryRoom`: a bookshelf ring around an elliptical reading floor. */
export class SecretLibraryRoom extends SecretRoom {
	override minWidth(): number {
		return Math.max(7, super.minWidth())
	}

	override minHeight(): number {
		return Math.max(7, super.minHeight())
	}

	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.BOOKSHELF)

		paintFillEllipseRectInset(level, this, 2, Terrain.EMPTY_SP)

		const entrance = this.entrance()
		if (entrance) {
			const n = entrance.x === this.left || entrance.x === this.right
				? Math.trunc((this.width() - 3) / 2)
				: Math.trunc((this.height() - 3) / 2)
			this.drawInside(level, entrance, n, Terrain.EMPTY_SP)
		}
		entrance?.setType(DOOR_TYPES.HIDDEN)

		const chances = this.scrollChances()
		const n = random.IntRange(2, 3)
		for (let i = 0; i < n; i++) {
			const pos = this.randomFreeCell(level)
			if (pos < 0) continue

			const index = random.chances(chances.map(entry => entry[1]))
			if (index < 0) continue
			const [typeId] = chances[index]!
			chances[index] = [typeId, 0]
			// ExoticScroll.regToExo is not ported, so the exotic chance roll is
			// not consumed (upstream only rolls inside that branch).
			level.drop(typeId, pos, 1, 'secret-room:library')
		}
	}

	/**
	 * `SecretLibraryRoom.scrollChances` filtered to ported scrolls, keeping the
	 * upstream weights. Scrolls that are not ported (MirrorImage 3, Rage 4,
	 * Retribution 4, Terror 4, Transmutation 6) are omitted entirely rather than
	 * replaced by another scroll.
	 */
	private scrollChances(): [ItemContentId, number][] {
		return [
			[ITEM_IDS.scrollOfIdentify, 1],
			[ITEM_IDS.scrollOfRemoveCurse, 2],
			[ITEM_IDS.scrollOfRecharging, 3],
			[ITEM_IDS.scrollOfTeleportation, 3],
			[ITEM_IDS.scrollOfLullaby, 4],
			[ITEM_IDS.scrollOfMagicMapping, 4],
		]
	}

	private randomFreeCell(level: LevelContext): number {
		for (let tries = 0; tries < 1000; tries++) {
			const cell = level.pointToCell(this.random())
			if (level.map[cell] === Terrain.EMPTY_SP && !level.itemCells.has(cell)) return cell
		}
		for (let y = this.top + 1; y < this.bottom; y++) {
			for (let x = this.left + 1; x < this.right; x++) {
				const cell = x + y * level.width
				if (level.map[cell] === Terrain.EMPTY_SP && !level.itemCells.has(cell)) return cell
			}
		}
		return -1
	}

	/** Upstream `Painter.drawInside(level, room, from, n, value)`. */
	private drawInside(level: LevelContext, from: Point, n: number, value: number): void {
		let dx = 0
		let dy = 0
		if (from.x === this.left) dx = 1
		else if (from.x === this.right) dx = -1
		else if (from.y === this.top) dy = 1
		else if (from.y === this.bottom) dy = -1
		const p = new Point(from.x + dx, from.y + dy)
		for (let i = 0; i < n; i++) {
			const cell = level.pointToCell(p)
			if (cell >= 0 && cell < level.map.length) level.map[cell] = value
			p.x += dx
			p.y += dy
		}
	}
}

export type PortedSecretRoom =
	| SecretMazeRoom
	| SecretLaboratoryRoom
	| SecretLibraryRoom
	| SecretGardenRoom
	| SecretLarderRoom
	| SecretWellRoom
	| SecretRunestoneRoom
	| SecretArtilleryRoom
	| SecretChestChasmRoom
	| SecretHoneypotRoom
	| SecretHoardRoom
	| SecretSummoningRoom
export type PortedSecretRoomKind =
	| 'garden'
	| 'laboratory'
	| 'library'
	| 'larder'
	| 'well'
	| 'runestone'
	| 'artillery'
	| 'chest-chasm'
	| 'honeypot'
	| 'hoard'
	| 'maze'
	| 'summoning'

/**
 * Upstream `SecretRoom.ALL_SECRETS` restricted to the ported room types. The
 * queue/selection mechanism is upstream; the content set is the ported subset.
 */
export const PORTED_SECRET_ROOM_KINDS: readonly PortedSecretRoomKind[] = Object.freeze([
	'garden',
	'laboratory',
	'library',
	'larder',
	'well',
	'runestone',
	'artillery',
	'chest-chasm',
	'honeypot',
	'hoard',
	'maze',
	'summoning',
])

/**
 * `SecretRoom.initForRun()`: `Random.shuffle(runSecrets)`. Called after the
 * region budgets are rolled, matching upstream's RNG order.
 */
export function initializeSecretRoomQueue(random: GenerationRandom): PortedSecretRoomKind[] {
	const queue = [...PORTED_SECRET_ROOM_KINDS]
	random.shuffle(queue)
	return queue
}

/**
 * `SecretRoom.createRoom()`: 60% front of the queue, 30% next, 10% one after,
 * index clamped to the queue, then the chosen type rotates to the back.
 */
export function chooseSecretRoomKind(
	random: GenerationRandom,
	queue: readonly PortedSecretRoomKind[],
): { kind: PortedSecretRoomKind; nextQueue: PortedSecretRoomKind[] } {
	if (queue.length === 0) throw new Error('secret room queue is empty')
	let index = random.chances([6, 3, 1])
	while (index >= queue.length) index--
	const kind = queue[index]!
	const nextQueue = queue.filter(entry => entry !== kind)
	nextQueue.push(kind)
	return { kind, nextQueue }
}

export function createSecretRoom(kind: PortedSecretRoomKind): PortedSecretRoom {
	switch (kind) {
		case 'maze': return new SecretMazeRoom()
		case 'laboratory': return new SecretLaboratoryRoom()
		case 'library': return new SecretLibraryRoom()
		case 'garden': return new SecretGardenRoom()
		case 'larder': return new SecretLarderRoom()
		case 'well': return new SecretWellRoom()
		case 'runestone': return new SecretRunestoneRoom()
		case 'artillery': return new SecretArtilleryRoom()
		case 'chest-chasm': return new SecretChestChasmRoom()
		case 'honeypot': return new SecretHoneypotRoom()
		case 'hoard': return new SecretHoardRoom()
		case 'summoning': return new SecretSummoningRoom()
	}
}

export function secretRoomKind(room: Room): PortedSecretRoomKind {
	if (room instanceof SecretMazeRoom) return 'maze'
	if (room instanceof SecretLaboratoryRoom) return 'laboratory'
	if (room instanceof SecretLibraryRoom) return 'library'
	if (room instanceof SecretGardenRoom) return 'garden'
	if (room instanceof SecretLarderRoom) return 'larder'
	if (room instanceof SecretWellRoom) return 'well'
	if (room instanceof SecretRunestoneRoom) return 'runestone'
	if (room instanceof SecretArtilleryRoom) return 'artillery'
	if (room instanceof SecretChestChasmRoom) return 'chest-chasm'
	if (room instanceof SecretHoneypotRoom) return 'honeypot'
	if (room instanceof SecretHoardRoom) return 'hoard'
	if (room instanceof SecretSummoningRoom) return 'summoning'
	throw new Error('unknown ported secret room')
}

export function isPortedSecretRoom(room: Room): room is PortedSecretRoom {
	return room instanceof SecretMazeRoom
		|| room instanceof SecretLaboratoryRoom
		|| room instanceof SecretLibraryRoom
		|| room instanceof SecretGardenRoom
		|| room instanceof SecretLarderRoom
		|| room instanceof SecretWellRoom
		|| room instanceof SecretRunestoneRoom
		|| room instanceof SecretArtilleryRoom
		|| room instanceof SecretChestChasmRoom
		|| room instanceof SecretHoneypotRoom
		|| room instanceof SecretHoardRoom
		|| room instanceof SecretSummoningRoom
}
