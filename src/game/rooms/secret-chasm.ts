/*
 * Shattered Dungeon Web — ported `SecretChestChasmRoom`.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/secret/SecretChestChasmRoom.java
 *
 * Four locked chests sit on single floor tiles inside an 8x8..9x9 chasm, with
 * up to four depth golden keys and one Potion of Levitation scheduled as a
 * spawn. The room's fixed 8..9 size is upstream: reaching every chest requires
 * two levitation effects.
 *
 * The chest prizes use `Generator.randomUsingDefaults()`: one category
 * `chances` draw over the default category weights, then that category's
 * default deck (GOLD consumes `chances({Gold:1})` + `Gold.random()`). The
 * port has no run-scoped deck at paint time, which is accurate here because
 * this upstream call never uses a deck. `Item.random()` (level/curse) is not
 * replayed, the same paint-time limitation as `randomMobLootUsingDefaults`.
 */
import { ITEM_IDS } from '../content'
import { Terrain } from '../terrain'
import { randomAnyUsingDefaults } from '../mob-loot'
import {
	DOOR_TYPES,
	SecretRoom,
	currentGenerationRandom,
	fillCells,
	fillRect,
	type LevelContext,
} from './room'
import { Point } from './geometry'
import { paintSetPoint } from './painter'

export class SecretChestChasmRoom extends SecretRoom {
	override minWidth(): number {
		return 8
	}

	override maxWidth(): number {
		return 9
	}

	override minHeight(): number {
		return 8
	}

	override maxHeight(): number {
		return 9
	}

	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)

		let chests = 0
		const chest = (p: Point): void => {
			paintSetPoint(level, p, Terrain.EMPTY_SP)
			const prize = randomAnyUsingDefaults(random, level.depth)
			level.drop(prize.contentId, level.pointToCell(p), prize.quantity ?? 1, 'secret-room:chest-chasm', 'locked-chest')
			chests++
		}

		chest(new Point(this.left + 3, this.top + 3))
		chest(new Point(this.right - 3, this.top + 3))
		chest(new Point(this.right - 3, this.bottom - 3))
		chest(new Point(this.left + 3, this.bottom - 3))

		const key = (p: Point): void => {
			paintSetPoint(level, p, Terrain.EMPTY_SP)
			if (chests > 0) {
				level.drop(ITEM_IDS.goldenKey, level.pointToCell(p), 1, 'secret-room:chest-chasm-key', undefined, { depth: level.depth })
				chests--
			}
		}

		key(new Point(this.left + 1, this.top + 1))
		key(new Point(this.right - 1, this.top + 1))
		key(new Point(this.right - 1, this.bottom - 1))
		key(new Point(this.left + 1, this.bottom - 1))

		level.addItemToSpawn(ITEM_IDS.potionOfLevitation, 1, 'secret-room:chest-chasm-levitation')

		this.entrance()?.setType(DOOR_TYPES.HIDDEN)
	}
}
