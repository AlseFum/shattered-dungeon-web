import type { ActorState } from './contracts'
import type { PreparedMiningFloor } from './mining-preparation'

/** Starts Level.addRespawner's initial delay only when changeFloor enters. */
export function createDormantMiningRespawner(packet: PreparedMiningFloor, levelId: string, id: number): ActorState {
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(id + 1)) throw new RangeError('Invalid mining respawner actor ID')
  return {
    id, typeId: 'actor:mining-respawner', kind: 'respawner',
    levelId, time: 0, priority: -30, active: false,
    components: [{ typeId: 'engine:mining-respawner', version: 1, data: {
      ownerLevelId: levelId, quest: packet.quest, initialized: false,
      rooms: packet.rooms.map(({ type, left, top, right, bottom }) => ({ type, left, top, right, bottom })),
    } }],
  }
}
