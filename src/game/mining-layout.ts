import { FigureEightBuilder } from './rooms/builders'
import { Room, currentGenerationRandom } from './rooms/room'
import { MineEntrance, MineSmallRoom, MiningLevelPainter, type MiningQuestType } from './rooms/mining'
import { MineLargeRoom } from './rooms/mining-large'
import { MineGiantRoom } from './rooms/mining-giant'
import { MineSecretRoom } from './rooms/mining-secret'

/** MiningLevel.initRooms, normal quests only; not registered in the floor dispatcher. */
export function initMiningRooms(quest: MiningQuestType): Room[] {
  const rooms: Room[] = [new MineEntrance(quest)]
  const giant = new MineGiantRoom(quest)
  giant.setSizeCat(); rooms.push(giant)
  for (let i = 0; i < 3; i++) {
    const large = new MineLargeRoom(quest)
    large.setSizeCat(); rooms.push(large)
  }
  const smallCount = currentGenerationRandom().NormalIntRange(6, 8)
  for (let i = 0; i < smallCount; i++) {
    const small = new MineSmallRoom(quest)
    small.setSizeCat(); rooms.push(small)
  }
  rooms.push(new MineSecretRoom(quest), new MineSecretRoom(quest))
  return rooms
}

export function miningBuilder(): FigureEightBuilder {
  return new FigureEightBuilder().setPathLength(Math.fround(0.8), [1]).setTunnelLength([1], [1])
}

/** Call at the same point as RegularLevel.painter(), not before builder RNG. */
export function miningPainter(): MiningLevelPainter {
  return new MiningLevelPainter().setGold(currentGenerationRandom().NormalIntRange(45, 47))
    .setWater(Math.fround(0.35), 6).setGrass(Math.fround(0.10), 3)
}
