/*
 * Shattered Dungeon Web — ported `SecretWellRoom`.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/secret/SecretWellRoom.java
 *
 * The upstream class seeds a `WellWater` blob on the well cell to mark which
 * water type it holds. This port already identifies wells through
 * `MapState.components` custom tiles (`well-health` / `well-awareness`), the
 * same channel `MagicWellRoom` uses, and the `applyWell` engine path consumes
 * those tiles. The room therefore records the chosen water type as a custom
 * tile instead of inventing a blob state.
 */
import { Terrain } from '../terrain'
import {
	DOOR_TYPES,
	SecretRoom,
	currentGenerationRandom,
	fillCells,
	fillRect,
	type LevelContext,
} from './room'
import { Point } from './geometry'
import { paintDrawLine, paintSetPoint } from './painter'

export class SecretWellRoom extends SecretRoom {
	/** `canConnect`: refuses connections next to corners. */
	override canConnectPoint(p: Point): boolean {
		return super.canConnectPoint(p)
			&& ((p.x > this.left + 1 && p.x < this.right - 1) || (p.y > this.top + 1 && p.y < this.bottom - 1))
	}

	override paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)

		const door = this.entrance()
		if (!door) return

		let well: Point
		if (door.x === this.left) {
			well = new Point(this.right - 2, door.y)
		} else if (door.x === this.right) {
			well = new Point(this.left + 2, door.y)
		} else if (door.y === this.top) {
			well = new Point(door.x, this.bottom - 2)
		} else {
			well = new Point(door.x, this.top + 2)
		}

		fillCells(level, well.x - 1, well.y - 1, 3, 3, Terrain.CHASM)
		paintDrawLine(level, door, well, Terrain.EMPTY)
		paintSetPoint(level, well, Terrain.WELL)

		// `Random.element(WATERS)` where WATERS is
		// {WaterOfAwareness, WaterOfHealth}; the draw is inside the room paint.
		const kind = random.element(['well-awareness', 'well-health'] as const)
		level.customTiles.push({ kind, left: well.x, top: well.y, width: 1, height: 1 })

		door.setType(DOOR_TYPES.HIDDEN)
	}
}
