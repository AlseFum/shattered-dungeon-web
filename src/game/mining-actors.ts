import { createMob } from './content'
import type { MapState, MobState } from './contracts'
import type { PreparedMiningFloor } from './mining-preparation'
import { miningEncountersComponent } from './mining-encounters'
import { assembleMiningGuardians } from './mining-crystal-handoff'
import { assembleMiningSpire, miningSpireComponent } from './mining-spire-handoff'

/**
 * Fresh crystal-floor actors only. Caller owns MapState registration, actor
 * scheduling and ID allocation across floors. Constructors receive no RNG:
 * every color was already consumed during paint/population. This is not a
 * restore operation, and does not enable the branch dispatcher.
 */
export function assembleCrystalMineActors(packet: PreparedMiningFloor, map: MapState, firstActorId: number): { readonly mobs: readonly MobState[]; readonly nextActorId: number } {
  if (packet.quest !== 'crystal' || packet.giantEncounter.kind !== 'crystal' || packet.largeEncounters.some(encounter => encounter.kind !== 'crystal')) throw new Error('Only crystal mining actors are implemented; GnollGeomancer is unavailable')
  if (!Number.isSafeInteger(firstActorId) || firstActorId < 1 || !Number.isSafeInteger(firstActorId + packet.mobs.length)) throw new RangeError('Invalid mining actor ID range')
  if (map.depth !== packet.depth || map.width !== packet.width || map.height !== packet.height || map.terrain.length !== packet.terrain.length || map.terrain.some((terrain, cell) => terrain !== packet.terrain[cell])) throw new Error('Mining actor map does not match preparation')
  if ((map.branch !== 0 && !(map.branch === 1 && map.typeId === 'level:mining')) || map.width * map.height !== packet.terrain.length) throw new Error('Mining actor map contract is not supported')
  for (const key of ['passable', 'solid', 'water', 'pit'] as const) {
    if (map[key].length !== packet.terrain.length || packet.flags[key].length !== packet.terrain.length || map[key].some((value, cell) => value !== packet.flags[key][cell])) throw new Error(`Mining actor map ${key} flags do not match preparation`)
  }
  const variants = new Set(['blue', 'green', 'red'])
  const wispSpawns = packet.mobs.filter(spawn => spawn.typeId === 'mob:crystal-wisp')
  if (packet.ordinarySpawns.length !== wispSpawns.length || packet.ordinarySpawns.some(spawn => spawn.typeId !== 'mob:crystal-wisp' || !variants.has(spawn.spriteVariant) || wispSpawns.filter(wisp => wisp.cell === spawn.cell).length !== 1)) throw new Error('Invalid mining wisp constructor metadata')
  if (packet.largeEncounters.length !== 3 || packet.mobs.filter(spawn => spawn.typeId === 'mob:crystal-guardian').length !== 3 || packet.mobs.filter(spawn => spawn.typeId === 'mob:crystal-spire').length !== 1) throw new Error('Invalid mining encounter roster')
  const cells = new Set<number>()
  let mobs: readonly MobState[] = packet.mobs.map((spawn, index) => {
    if (!Number.isSafeInteger(spawn.cell) || spawn.cell < 0 || spawn.cell >= packet.terrain.length || cells.has(spawn.cell)) throw new Error('Invalid or duplicate mining spawn cell')
    cells.add(spawn.cell)
    if (!['mob:crystal-guardian', 'mob:crystal-spire', 'mob:crystal-wisp'].includes(spawn.typeId)) throw new Error('Unsupported crystal mining actor')
    const mob = createMob(spawn.typeId, firstActorId + index, map, spawn.cell)
    if (spawn.typeId !== 'mob:crystal-wisp') return mob
    const ordinary = packet.ordinarySpawns.filter(entry => entry.cell === spawn.cell && entry.typeId === spawn.typeId)
    if (ordinary.length !== 1 || ordinary[0]!.typeId !== 'mob:crystal-wisp') throw new Error('Missing mining wisp constructor metadata')
    return { ...mob, crystalWispVariant: ordinary[0]!.spriteVariant }
  })
  mobs = assembleMiningGuardians(miningEncountersComponent(packet.largeEncounters), packet.terrain.length, map.id, mobs)
  mobs = assembleMiningSpire(miningSpireComponent(packet.giantEncounter), packet.terrain.length, map.id, mobs)
  // Require exactly the generated encounter roster, not silently uncolored extras.
  if (mobs.some(mob => mob.typeId === 'mob:crystal-guardian' && mob.crystalGuardianVariant === undefined || mob.typeId === 'mob:crystal-spire' && mob.crystalSpireVariant === undefined)) throw new Error('Missing mining encounter constructor metadata')
  return { mobs, nextActorId: firstActorId + mobs.length }
}
