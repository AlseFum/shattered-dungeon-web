import { generateMiningLayout, type MiningLayoutOptions } from './mining-generation'
import { populateMiningLayout, type MiningPopulationOptions } from './mining-population'
import { createMiningItems, type MiningItemsOptions } from './mining-items'
import type { MiningQuestType } from './rooms/mining'

/**
 * Normal MiningLevel generation stages, without engine/branch registration.
 * Returns a finite, JSON-compatible packet; Room/LevelContext instances and their
 * cyclic neighbour graph never escape. Actor IDs, real heaps, respawner, map
 * codec and entry/return confirmation remain the consuming adapter's job.
 * Outer layer RNG stays active, ready for the caller's Level.create epilogue.
 */
export function prepareMiningFloor(input: {
  readonly depth: number
  readonly quest: MiningQuestType
  readonly layerSeed: string
  readonly bones: MiningItemsOptions['bones']
  readonly layoutOptions?: MiningLayoutOptions
  readonly populationOptions?: MiningPopulationOptions
}) {
  const layout = generateMiningLayout(input.depth, input.quest, input.layerSeed, input.layoutOptions)
  const population = populateMiningLayout(layout, input.populationOptions)
  const items = createMiningItems(layout, population, { bones: input.bones })
  const rooms = items.rooms
  // Detach nested metadata from the temporary generation objects.
  const packet = {
    schema: 'mining-preparation', version: 1,
    scope: 'normal-generation-data',
    depth: input.depth, branch: 1, quest: input.quest, layerSeed: input.layerSeed,
    width: layout.level.width, height: layout.level.height,
    terrain: items.map, flags: items.flags,
    entrance: layout.level.entrance(), transitions: layout.level.transitions,
    rooms: rooms.map(room => ({
      type: room.constructor.name, left: room.left, top: room.top, right: room.right, bottom: room.bottom,
      connections: [...room.connected].map(([neighbour, door]) => ({
        room: rooms.indexOf(neighbour),
        door: door ? { x: door.x, y: door.y, type: door.type } : null,
      })),
    })),
    mobs: population.mobs, ordinarySpawns: population.ordinarySpawns,
    largeEncounters: layout.largeEncounters, giantEncounter: layout.giantEncounter,
    items: items.items, traps: layout.level.traps,
    customTiles: layout.level.customTiles, customWalls: layout.level.customWalls,
    customTerrain: layout.level.customTerrain,
    randomState: items.randomState,
    attempts: { build: layout.buildAttempts, paint: layout.paintAttempts, populationRoomVisits: population.roomVisits },
  }
  return structuredClone(packet)
}

export type PreparedMiningFloor = ReturnType<typeof prepareMiningFloor>
