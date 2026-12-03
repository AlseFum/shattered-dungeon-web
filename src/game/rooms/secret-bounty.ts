/*
 * Shattered Dungeon Web — treasure/trap secret rooms.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/secret/SecretRoom.java
 *   .../secret/SecretHoardRoom.java
 *   .../secret/SecretArtilleryRoom.java
 *   .../secret/SecretRunestoneRoom.java
 *   .../secret/SecretSummoningRoom.java
 *   .../levels/Level.java (setTrap, addItemToSpawn, drop)
 *   .../items/Generator.java (randomMissile(true), randomUsingDefaults(STONE),
 *     random())
 *   .../items/Gold.java (random())
 *   .../items/Heap.java (setHauntedIfCursed)
 *   .../levels/traps/{Rockfall,Disintegration,PoisonDart,Summoning}Trap.java
 *   .../items/trinkets/TrapMechanism.java (revealHiddenTrapChance)
 *
 * All four rooms reuse the existing LevelContext/painter/trap/drop systems.
 * The only deliberate deviation is the summoning room's skeleton item: it is
 * drawn through `randomAnyUsingDefaults` (combined default category weights)
 * because the run-scoped Generator deck is created after room painting
 * (bootstrap.ts); see `drawSkeletonLoot` below.
 */

import { GOLD_ITEM_ID, ITEM_IDS } from '../content-ids'
import type { ContentId } from '../contracts'
import { randomAnyUsingDefaults, randomMobLootUsingDefaults } from '../mob-loot'
import { TRINKET_IDS, trapMechanismRevealHiddenTrapChance } from '../trinkets'
import { Terrain } from '../terrain'
import { Point, f32Add, f32Div, f32Mul, f32Sub, javaRound, type GenerationRandom } from './geometry'
import { LevelGenerationError, TRAP_TYPES, paintDrawLine, type TrapDefinition } from './painter'
import {
	DOOR_TYPES,
	LevelContext,
	Room,
	SecretRoom,
	currentGenerationRandom,
	fillCells,
	fillRect,
} from './room'

const SOURCE = 'levels/rooms/secret'

/** Widened so the optional `disarmedByActivation` flag is readable. */
const SUMMONING_TRAP: TrapDefinition = TRAP_TYPES.SUMMONING

function placeRevealedTrap(level: LevelContext, cell: number, trap: TrapDefinition): void {
	level.setTrap({
		typeId: trap.typeId,
		cell,
		visible: true,
		active: true,
		avoidsClosedSpaces: trap.avoidsClosedSpaces,
		...(trap.disarmedByActivation === false ? { disarmedByActivation: false } : {}),
		source: trap.source,
	})
	level.map[cell] = Terrain.TRAP
}

interface SkeletonLoot {
	readonly typeId: ContentId
	readonly quantity: number
}

/**
 * `Generator.random()` for `SecretSummoningRoom`'s center skeleton.
 *
 * Upstream draws the run-scoped category deck, then the category deck, then
 * runs the item's own `random()`. Room painting happens before
 * `bootstrap.ts` restores/creates the run `ItemGenerator`, so this uses
 * `randomAnyUsingDefaults` (combined default category weights + GOLD's
 * `chances({1})`/`Gold.random()`), which keeps the category/item draw shape
 * without inventing deck state.
 *
 * Deviation: deck rotation/seed sub-streams and the item's own `random()`
 * (upgrade level/curse) are not replayed, same as the other paint-time
 * `randomMobLootUsingDefaults` call sites. `heapType: 'skeleton'` is kept;
 * `haunted` is re-derived by bootstrap from the materialised item's curse.
 */
function drawSkeletonLoot(random: GenerationRandom, depth: number): SkeletonLoot {
	const draw = randomAnyUsingDefaults(random, depth)
	return { typeId: draw.contentId, quantity: draw.quantity ?? 1 }
}

/**
 * `SecretHoardRoom`: the interior is halved into gold stacks, then every room
 * point rolls `Int(2)` for a visible rockfall/disintegration/poison-dart trap.
 */
export class SecretHoardRoom extends SecretRoom {
	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const trap = random.Int(2) === 0
			? TRAP_TYPES.ROCKFALL
			: level.depth >= 10
				? TRAP_TYPES.DISINTEGRATION
				: TRAP_TYPES.POISON_DART

		// `int totalGold = ((width()-2)*(height()-2))/2;` (Java int division).
		const totalGold = Math.trunc(((this.width() - 2) * (this.height() - 2)) / 2)
		// `float goldRatio = 8 / (float)totalGold;`
		const goldRatio = f32Div(8, totalGold)
		for (let i = 0; i < totalGold; i++) {
			let goldPos: number
			do {
				goldPos = level.pointToCell(this.random())
			} while (level.itemCells.has(goldPos))

			// `new Gold().random()` then `Math.round(quantity * goldRatio)`.
			const quantity = random.IntRange(30 + level.depth * 10, 60 + level.depth * 20)
			level.drop(
				GOLD_ITEM_ID,
				goldPos,
				javaRound(f32Mul(quantity, goldRatio)),
				`${SOURCE}/SecretHoardRoom.java (Gold.random + quantity rounding)`,
			)
		}

		for (const p of this.getPoints()) {
			// Upstream short-circuits, but consumes one Int(2) per room point.
			if (random.Int(2) !== 0) continue
			const cell = level.pointToCell(p)
			if (level.map[cell] !== Terrain.EMPTY) continue
			placeRevealedTrap(level, cell, trap)
		}

		this.entrance()?.setType(DOOR_TYPES.HIDDEN)
	}

	override canPlaceTrap(_p: Point): boolean {
		return false
	}
}

/** `SecretArtilleryRoom`: statue center, double bomb first, then two missiles. */
export class SecretArtilleryRoom extends SecretRoom {
	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)

		const center = this.center()
		level.map[level.pointToCell(center)] = Terrain.STATUE_SP

		for (let i = 0; i < 3; i++) {
			let itemPos: number
			do {
				itemPos = level.pointToCell(this.random())
			} while (level.map[itemPos] !== Terrain.EMPTY_SP || level.itemCells.has(itemPos))

			if (i === 0) {
				level.drop(ITEM_IDS.doubleBomb, itemPos, 1, `${SOURCE}/SecretArtilleryRoom.java`)
			} else {
				level.drop(
					randomMobLootUsingDefaults(random, 'MISSILE', level.depth).contentId,
					itemPos,
					1,
					`${SOURCE}/SecretArtilleryRoom.java (Generator.randomMissile(true))`,
				)
			}
		}

		this.entrance()?.setType(DOOR_TYPES.HIDDEN)
	}
}

/**
 * `SecretRunestoneRoom`: a bookshelf wall splits the room, the entrance half is
 * plain floor and the far half is a special floor. Two default-deck runestones
 * land on plain floor; the guaranteed enchantment stone lands on special floor.
 */
export class SecretRunestoneRoom extends SecretRoom {
	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const entrance = this.entrance()
		if (!entrance) {
			throw new LevelGenerationError(
				'secret runestone room painted without an entrance',
				'SecretRunestoneRoom',
			)
		}
		const center = this.center()

		if (entrance.x === this.left || entrance.x === this.right) {
			paintDrawLine(
				level,
				new Point(center.x, this.top + 1),
				new Point(center.x, this.bottom - 1),
				Terrain.BOOKSHELF,
			)
			if (entrance.x === this.left) {
				fillCells(
					level,
					center.x + 1,
					this.top + 1,
					this.right - center.x - 1,
					this.height() - 2,
					Terrain.EMPTY_SP,
				)
			} else {
				fillCells(
					level,
					this.left + 1,
					this.top + 1,
					center.x - this.left - 1,
					this.height() - 2,
					Terrain.EMPTY_SP,
				)
			}
		} else {
			paintDrawLine(
				level,
				new Point(this.left + 1, center.y),
				new Point(this.right - 1, center.y),
				Terrain.BOOKSHELF,
			)
			if (entrance.y === this.top) {
				fillCells(
					level,
					this.left + 1,
					center.y + 1,
					this.width() - 2,
					this.bottom - center.y - 1,
					Terrain.EMPTY_SP,
				)
			} else {
				fillCells(
					level,
					this.left + 1,
					this.top + 1,
					this.width() - 2,
					center.y - this.top - 1,
					Terrain.EMPTY_SP,
				)
			}
		}

		level.addItemToSpawn(ITEM_IDS.potionOfLiquidFlame, 1, `${SOURCE}/SecretRunestoneRoom.java`)

		let dropPos: number

		// First runestone: plain floor only.
		do {
			dropPos = level.pointToCell(this.random())
		} while (level.map[dropPos] !== Terrain.EMPTY)
		level.drop(
			randomMobLootUsingDefaults(random, 'STONE', level.depth).contentId,
			dropPos,
			1,
			`${SOURCE}/SecretRunestoneRoom.java (Generator.randomUsingDefaults(STONE))`,
		)

		// Second runestone: plain floor and no heap there yet.
		do {
			dropPos = level.pointToCell(this.random())
		} while (level.map[dropPos] !== Terrain.EMPTY || level.itemCells.has(dropPos))
		level.drop(
			randomMobLootUsingDefaults(random, 'STONE', level.depth).contentId,
			dropPos,
			1,
			`${SOURCE}/SecretRunestoneRoom.java (Generator.randomUsingDefaults(STONE))`,
		)

		// Enchantment stone: special floor only.
		do {
			dropPos = level.pointToCell(this.random())
		} while (level.map[dropPos] !== Terrain.EMPTY_SP)
		level.drop(ITEM_IDS.stoneOfEnchantment, dropPos, 1, `${SOURCE}/SecretRunestoneRoom.java`)

		entrance.setType(DOOR_TYPES.HIDDEN)
	}

	override canPlaceWater(_p: Point): boolean {
		return false
	}

	override canPlaceGrass(_p: Point): boolean {
		return false
	}

	override canPlaceCharacter(p: Point, level: LevelContext): boolean {
		return super.canPlaceCharacter(p, level) && level.map[level.pointToCell(p)] !== Terrain.EMPTY_SP
	}
}

/**
 * `SecretSummoningRoom`: the entire interior is summoning traps around a
 * haunted skeleton. `RevealInc` advances once per SECRET_TRAP cell (not per
 * trap count), and `TrapMechanism` can reveal one every few cells.
 */
export class SecretSummoningRoom extends SecretRoom {
	override maxWidth(): number {
		return 8
	}

	override maxHeight(): number {
		return 8
	}

	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(
			level,
			this.left + 1,
			this.top + 1,
			this.width() - 2,
			this.height() - 2,
			Terrain.SECRET_TRAP,
		)

		const center = this.center()
		const loot = drawSkeletonLoot(random, level.depth)
		// `drop(...).setHauntedIfCursed().type = Heap.Type.SKELETON`. bootstrap.ts
		// re-derives `heap.haunted` from the materialised item's `cursed` flag.
		level.drop(
			loot.typeId,
			level.pointToCell(center),
			loot.quantity,
			`${SOURCE}/SecretSummoningRoom.java (Generator.random)`,
			'skeleton',
			{ haunted: true },
		)

		const revealedChance = trapMechanismRevealHiddenTrapChance(
			level.trinketLevel(TRINKET_IDS.trapMechanism),
		)
		let revealInc = 0
		for (const p of this.getPoints()) {
			const cell = level.pointToCell(p)
			if (level.map[cell] !== Terrain.SECRET_TRAP) continue

			revealInc = f32Add(revealInc, revealedChance)
			const visible = revealInc >= 1
			if (visible) revealInc = f32Sub(revealInc, 1)

			level.setTrap({
				typeId: SUMMONING_TRAP.typeId,
				cell,
				visible,
				active: true,
				avoidsClosedSpaces: SUMMONING_TRAP.avoidsClosedSpaces,
				...(SUMMONING_TRAP.disarmedByActivation === false
					? { disarmedByActivation: false }
					: {}),
				source: SUMMONING_TRAP.source,
			})
			if (visible) level.map[cell] = Terrain.TRAP
		}

		this.entrance()?.setType(DOOR_TYPES.HIDDEN)
	}
}

export type BountySecretRoomKind = 'runestone' | 'artillery' | 'hoard' | 'summoning'
export type PortedBountySecretRoom =
	| SecretRunestoneRoom
	| SecretArtilleryRoom
	| SecretHoardRoom
	| SecretSummoningRoom

/**
 * The four rooms in upstream `SecretRoom.ALL_SECRETS` relative order. `secret.ts`
 * should splice these into `PORTED_SECRET_ROOM_KINDS` (and the
 * `PortedSecretRoomKind` union / factories) at the matching position.
 */
export const SECRET_BOUNTY_ROOM_KINDS: readonly BountySecretRoomKind[] = Object.freeze([
	'runestone',
	'artillery',
	'hoard',
	'summoning',
])

export function createSecretBountyRoom(kind: BountySecretRoomKind): PortedBountySecretRoom {
	switch (kind) {
		case 'runestone': return new SecretRunestoneRoom()
		case 'artillery': return new SecretArtilleryRoom()
		case 'hoard': return new SecretHoardRoom()
		case 'summoning': return new SecretSummoningRoom()
	}
}

export function secretBountyRoomKind(room: Room): BountySecretRoomKind {
	if (room instanceof SecretRunestoneRoom) return 'runestone'
	if (room instanceof SecretArtilleryRoom) return 'artillery'
	if (room instanceof SecretHoardRoom) return 'hoard'
	if (room instanceof SecretSummoningRoom) return 'summoning'
	throw new Error('unknown ported bounty secret room')
}

export function isBountySecretRoom(room: Room): room is PortedBountySecretRoom {
	return room instanceof SecretRunestoneRoom
		|| room instanceof SecretArtilleryRoom
		|| room instanceof SecretHoardRoom
		|| room instanceof SecretSummoningRoom
}
