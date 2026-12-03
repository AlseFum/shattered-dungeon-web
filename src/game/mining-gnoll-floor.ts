import { createMob } from './content'
import { assembleMiningPairs, miningEncountersComponent } from './mining-encounters'
import { createDormantMiningRespawner } from './mining-floor-respawner'
import { assembleMiningGeomancer } from './mining-geomancer-handoff'
import { assembleMiningHeaps } from './mining-heaps'
import { createMiningMapShell } from './mining-map'
import type { PreparedMiningFloor } from './mining-preparation'

/** Fresh normal GNOLL packet only; installing this dormant bundle does not open entry or generation. */
export function assembleGnollMiningFloor(packet: PreparedMiningFloor, input: {
  readonly levelId: string
  readonly nextActorId: number
  readonly nextItemSequence: number
}) {
  if (packet.quest !== 'gnoll' || packet.giantEncounter.kind !== 'gnoll' || packet.largeEncounters.length !== 3 || packet.largeEncounters.some(encounter => encounter.kind !== 'gnoll')) throw new Error('Invalid gnoll mining encounter roster')
  if (!Number.isSafeInteger(input.nextActorId) || input.nextActorId < 1 || !Number.isSafeInteger(input.nextActorId + packet.mobs.length + 1)) throw new RangeError('Invalid mining actor ID range')
  const shell = createMiningMapShell(packet, input.levelId)
  const cells = new Set<number>()
  for (const spawn of packet.mobs) {
    if (!Number.isSafeInteger(spawn.cell) || spawn.cell < 0 || spawn.cell >= packet.terrain.length || cells.has(spawn.cell)) throw new Error('Invalid or duplicate mining spawn cell')
    cells.add(spawn.cell)
    if (!['mob:gnoll-sapper', 'mob:gnoll-guard', 'mob:gnoll-geomancer'].includes(spawn.typeId)) throw new Error('Unsupported gnoll mining actor')
  }
  // Validate a bijection between all generated actors and encounter/ordinary metadata.
  // Ordinary guards must not silently consume a pair guard's descriptor.
  const described = new Set<number>()
  const describeSpawn = (spawn: { readonly cell: number; readonly typeId: string }, expected: string) => {
    if (spawn.typeId !== expected || described.has(spawn.cell) || packet.mobs.filter(mob => mob.cell === spawn.cell && mob.typeId === expected).length !== 1) throw new Error('Mismatched gnoll mining constructor metadata')
    described.add(spawn.cell)
  }
  for (const encounter of packet.largeEncounters) {
    if (encounter.kind !== 'gnoll') throw new Error('Invalid gnoll mining large encounter')
    describeSpawn(encounter.sapper, 'mob:gnoll-sapper')
    describeSpawn(encounter.guard, 'mob:gnoll-guard')
    if (encounter.spawnPos !== encounter.sapper.cell) throw new Error('Mismatched mining sapper spawn position')
  }
  describeSpawn(packet.giantEncounter.geomancer, 'mob:gnoll-geomancer')
  for (const spawn of packet.ordinarySpawns) describeSpawn(spawn, 'mob:gnoll-guard')
  if (described.size !== packet.mobs.length) throw new Error('Missing gnoll mining constructor metadata')

  // MineLargeRoom constructs sapper then guard; packet order also preserves the
  // giant and population order. Factories receive no RNG: all draws are in packet.
  let mobs = packet.mobs.map((spawn, index) => createMob(spawn.typeId, input.nextActorId + index, shell, spawn.cell))
  mobs = [...assembleMiningPairs(miningEncountersComponent(packet.largeEncounters), packet.terrain.length, shell.id, mobs)]
  mobs = [...assembleMiningGeomancer(packet.giantEncounter, packet.terrain.length, shell.id, mobs)]
  const loot = assembleMiningHeaps(packet, shell, input.nextItemSequence)
  const respawner = createDormantMiningRespawner(packet, shell.id, input.nextActorId + mobs.length)
  return {
    scope: 'assembled-gnoll-mine' as const,
    map: { ...shell, mobIds: mobs.map(mob => mob.id), heaps: loot.heaps },
    mobs: mobs.map(mob => ({ ...mob, active: false })), actors: [respawner], items: loot.items,
    nextActorId: respawner.id + 1, nextItemSequence: loot.nextItemSequence,
    randomState: structuredClone(packet.randomState),
  }
}
