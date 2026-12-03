/*
 * Shattered Dungeon Web — ported `SecretHoneypotRoom`.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/secret/SecretHoneypotRoom.java
 *
 * A ShatteredPot and a full-health Bee sit halfway between the room centre and
 * the entrance; the room also drops a Honeypot and `new Bomb().random()`
 * (one `Int(4)`, 0 -> DoubleBomb). The bee's pot home uses the existing
 * `beePotPos`/`beePotHolder` mob state (`Honeypot.shatter` creates it the same
 * way), and `Bee.spawn(level)`'s HT/defense scaling is applied by bootstrap
 * when it materialises this spawn.
 */
import { ITEM_IDS, MOB_IDS } from '../content'
import { Terrain } from '../terrain'
import { LevelGenerationError } from './painter'
import {
	DOOR_TYPES,
	SecretRoom,
	currentGenerationRandom,
	fillCells,
	fillRect,
	type LevelContext,
} from './room'

const SOURCE = 'levels/rooms/secret/SecretHoneypotRoom.java'

export class SecretHoneypotRoom extends SecretRoom {
	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const entrance = this.entrance()
		if (!entrance) throw new LevelGenerationError('secret honeypot room painted without an entrance', SOURCE)

		const brokenPot = this.center()
		// `brokenPotPos.x = (brokenPotPos.x + entrance().x) / 2;` (Java int division).
		brokenPot.x = Math.trunc((brokenPot.x + entrance.x) / 2)
		brokenPot.y = Math.trunc((brokenPot.y + entrance.y) / 2)
		const cell = level.pointToCell(brokenPot)

		level.drop(ITEM_IDS.shatteredPot, cell, 1, SOURCE)
		// `bee.spawn(Dungeon.depth); bee.HP = bee.HT; bee.pos = ...; bee.setPotInfo(cell, null)`.
		level.addMob(MOB_IDS.bee, cell, SOURCE, undefined, { beePotPos: cell, beePotHolder: -1 })

		this.placeItem(level, ITEM_IDS.honeypot)
		// `new Bomb().random()`: `Int(4) == 0 ? DoubleBomb : Bomb`.
		this.placeItem(level, random.Int(4) === 0 ? ITEM_IDS.doubleBomb : ITEM_IDS.bomb)

		entrance.setType(DOOR_TYPES.HIDDEN)
	}

	/** `placeItem`: draw a room cell until its heap slot is free. */
	private placeItem(level: LevelContext, typeId: (typeof ITEM_IDS)[keyof typeof ITEM_IDS]): void {
		let pos: number
		do {
			pos = level.pointToCell(this.random())
		} while (level.itemCells.has(pos))
		level.drop(typeId, pos, 1, SOURCE)
	}
}
