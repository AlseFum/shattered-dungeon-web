import { createMiningMapShell } from './mining-map'
import { assembleCrystalMineActors } from './mining-actors'
import { assembleMiningHeaps } from './mining-heaps'
import type { PreparedMiningFloor } from './mining-preparation'
import { createDormantMiningRespawner } from './mining-floor-respawner'

/**
 * Assemble dormant normal crystal mine data. Caller installs the returned
 * actors/items/map and merges ID counters; changeFloor activates and schedules
 * the floor on entry. Do not schedule these inactive mobs. This does not transition
 * the hero, register generation or implement quest return. The dormant respawner
 * starts its initial 150 tick delay on first entry (Level.addRespawner), not while
 * this bundle is on an inactive floor. Constructors consume no additional RNG.
 */
export function assembleCrystalMiningFloor(packet: PreparedMiningFloor, input: {
  readonly levelId: string
  readonly nextActorId: number
  readonly nextItemSequence: number
}) {
  const shell = createMiningMapShell(packet, input.levelId)
  const actors = assembleCrystalMineActors(packet, shell, input.nextActorId)
  const loot = assembleMiningHeaps(packet, shell, input.nextItemSequence)
  const respawner = createDormantMiningRespawner(packet, shell.id, actors.nextActorId)
  return {
    scope: 'assembled-crystal-mine' as const,
    map: { ...shell, mobIds: actors.mobs.map(mob => mob.id), heaps: loot.heaps },
    mobs: actors.mobs.map(mob => ({ ...mob, active: false })), actors: [respawner], items: loot.items,
    nextActorId: actors.nextActorId + 1, nextItemSequence: loot.nextItemSequence,
    randomState: structuredClone(packet.randomState),
  }
}
