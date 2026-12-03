/*
 * Shattered Dungeon Web — `SacrificeRoom` (upstream special room).
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/special/SacrificeRoom.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/painters/Painter.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/blobs/SacrificialFire.java
 *     (`Blob.seed(cell, 6 + depth * 4)`, `prize`)
 *
 * Paint order matches upstream exactly: WALL -> CHASM interior -> entrance
 * corridor (with the possible one-tile centre shift) -> four statues -> 3x3
 * EMBERS -> PEDESTAL -> `Blob.seed` (hazard) -> door EMPTY. The `prize()` roll
 * happens after the blob seed and consumes the same `Weapon.random()` /
 * `Enchantment.randomCurse()` draws as `special-sacrifice`'s helper.
 */
import { Terrain } from '../terrain'
import { DOOR_TYPES, LevelContext, SpecialRoom, currentGenerationRandom, fillCells, fillRect } from './room'
import { paintDrawInside, paintSetXY } from './painter'
import {
  createSacrificialFireState,
  rollSacrificePrize,
  sacrificialFireSeedVolume,
  SACRIFICIAL_FIRE_KIND,
} from '../sacrificial-fire'

export class SacrificeRoom extends SpecialRoom {
  override minWidth(): number { return 7 }
  override minHeight(): number { return 7 }

  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)

    const random = currentGenerationRandom()
    const c = this.center()
    const door = this.entrance()
    if (!door) return

    if (door.x === this.left || door.x === this.right) {
      if (door.y === c.y) c.y += random.Int(2) === 0 ? -1 : 1
      const p = paintDrawInside(level, this, door, Math.abs(door.x - c.x) - 2, Terrain.EMPTY_SP)
      for (; p.y !== c.y; p.y += p.y < c.y ? +1 : -1) {
        paintSetXY(level, p.x, p.y, Terrain.EMPTY_SP)
      }
    } else {
      if (door.x === c.x) c.x += random.Int(2) === 0 ? -1 : 1
      const p = paintDrawInside(level, this, door, Math.abs(door.y - c.y) - 2, Terrain.EMPTY_SP)
      for (; p.x !== c.x; p.x += p.x < c.x ? +1 : -1) {
        paintSetXY(level, p.x, p.y, Terrain.EMPTY_SP)
      }
    }

    // Four statues give some cover from ranged enemies (upstream order).
    const statue = { x: c.x, y: c.y }
    statue.x -= 2
    if (statue.x > this.left) paintSetXY(level, statue.x, statue.y, Terrain.STATUE)
    statue.x += 2; statue.y -= 2
    if (statue.y > this.top) paintSetXY(level, statue.x, statue.y, Terrain.STATUE)
    statue.y += 2; statue.x += 2
    if (statue.x < this.right) paintSetXY(level, statue.x, statue.y, Terrain.STATUE)
    statue.x -= 2; statue.y += 2
    if (statue.y < this.bottom) paintSetXY(level, statue.x, statue.y, Terrain.STATUE)

    fillCells(level, c.x - 1, c.y - 1, 3, 3, Terrain.EMBERS)
    const centerCell = level.pointToCell(c)
    level.map[centerCell] = Terrain.PEDESTAL

    // `Blob.seed(level.pointToCell(c), 6 + Dungeon.depth * 4, ...).setPrize(prize(level))`
    const prize = rollSacrificePrize(
      random,
      level.depth,
      level.challengesMask,
      level.trinketLevel('parchment-scrap'),
    )
    level.addHazard(
      SACRIFICIAL_FIRE_KIND,
      [centerCell],
      [sacrificialFireSeedVolume(level.depth)],
      9999,
      createSacrificialFireState(prize),
    )

    door.setType(DOOR_TYPES.EMPTY)
  }
}
