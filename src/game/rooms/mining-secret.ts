import { Terrain } from '../terrain'
import { DOOR_TYPES, LevelContext, SecretRoom, currentGenerationRandom, fillRect, fillCells } from './room'

/** MineSecretRoom.java. Not registered until the MiningLevel branch is assembled. */
export class MineSecretRoom extends SecretRoom {
  constructor(readonly questType: 'crystal' | 'gnoll') { super() }
  override maxWidth(): number { return 7 }
  override maxHeight(): number { return 7 }

  override paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    this.entrance()?.setType(DOOR_TYPES.HIDDEN)
    const random = currentGenerationRandom()
    if (this.questType === 'gnoll') {
      fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)
      const amount = random.NormalIntRange(4, 5)
      level.drop('item:dark-gold', level.pointToCell(this.center()), amount, 'levels/rooms/quest/MineSecretRoom.java', 'chest')
      return
    }
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.MINE_CRYSTAL)
    const amount = random.NormalIntRange(4, 5)
    for (let i = 0; i < amount; i++) {
      let cell: number
      do { cell = level.pointToCell(this.random(1)) }
      while (level.map[cell] === Terrain.WALL_DECO)
      // Pinned upstream intentionally rolls AGAIN for the write. Repeats can
      // leave fewer distinct veins than amount; do not "fix" the draw sequence.
      level.map[level.pointToCell(this.random(1))] = Terrain.WALL_DECO
    }
  }
}
