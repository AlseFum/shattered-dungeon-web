import { GameRandom, type GameRandomState } from './random'
import { initMiningRooms, miningBuilder, miningPainter } from './mining-layout'
import { LevelContext, Room, withGenerationRandom } from './rooms/room'
import type { MiningQuestType } from './rooms/mining'
import { MineLargeRoom, type MiningLargeEncounter } from './rooms/mining-large'
import { MineGiantRoom, type MiningGiantEncounter } from './rooms/mining-giant'
import { LevelGenerationError } from './rooms/painter'

export interface MiningLayoutOptions {
  /** Safety deviation: RegularLevel.build retries forever upstream. Default 200. */
  readonly maxBuildAttempts?: number
  /** Safety deviation: Level.create retries failed paint/build forever. Default 50. */
  readonly maxPaintAttempts?: number
}

export interface MiningLayout {
  readonly scope: 'layout+paint'
  readonly level: LevelContext
  /** Painter order, including its decoration/gold shuffles; not initial roster order. */
  readonly rooms: readonly Room[]
  readonly largeEncounters: readonly MiningLargeEncounter[]
  readonly giantEncounter: MiningGiantEncounter
  /** After build and decoration RNG pop; outer layer stream stays on top for continuation. */
  readonly randomState: GameRandomState
  readonly buildAttempts: number
  readonly paintAttempts: number
}

function attemptLimit(value: number | undefined, fallback: number, name: string): number {
  const limit = value ?? fallback
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError(`${name} must be a positive safe integer`)
  return limit
}

/**
 * Pinned MiningLevel.build -> RegularLevel.build -> RegularPainter.paint slice.
 * `layerSeed` is an explicit Java long, already selected by the caller; no run
 * seed/branch dispatcher is involved. Starts at build(), with feeling NONE.
 *
 * Source order: builder, initRooms, shuffle ONCE; clear initial-room neighbours
 * and connections before each shallow-clone builder retry (same builder and room
 * objects); construct painter only after builder success. The existing painter
 * owns padding=3, shift, setSize, shuffle, placeDoors/room.paint, paintDoors, then
 * nested Long-seeded water/grass/decorate/gold RNG. Append MiningLevel's borders
 * only after paint success. False paint restarts build with fresh rooms/builder,
 * retaining the advanced RNG, like Level.create's outer retry.
 *
 * This does NOT run Level.create: no TargetedCell reset, item scheduling/feeling
 * RNG, buildFlagMaps, cleanWalls, createMobs, createItems, Bones, or random loot.
 * In pinned Level.create the pre-build food/feeling block is branch==0 only,
 * hence skipped by a real branch-1 mine. Room-painted mobs/items/traps and their
 * constructor metadata are retained, but no actors/MapState are assembled.
 * Bounded retry exhaustion throws instead of upstream's unbounded loops; the
 * existing MiningLevelPainter also throws for an impossible gold quota.
 */
export function generateMiningLayout(
  depth: number,
  quest: MiningQuestType,
  layerSeed: string,
  options: MiningLayoutOptions = {},
): MiningLayout {
  if (!Number.isInteger(depth) || depth < 11 || depth > 14) throw new RangeError('mining depth must be 11–14')
  if (quest !== 'crystal' && quest !== 'gnoll') throw new RangeError('unsupported mining quest')
  const maxBuildAttempts = attemptLimit(options.maxBuildAttempts, 200, 'maxBuildAttempts')
  const maxPaintAttempts = attemptLimit(options.maxPaintAttempts, 50, 'maxPaintAttempts')
  const random = new GameRandom({ seedSource: () => 0n })
  random.pushGenerator(layerSeed)
  return withGenerationRandom(random, () => {
    let buildAttempts = 0
    for (let paintAttempt = 1; paintAttempt <= maxPaintAttempts; paintAttempt++) {
      const level = new LevelContext(depth, 'none')
      const builder = miningBuilder()
      const initialRooms = initMiningRooms(quest)
      random.shuffle(initialRooms)
      let rooms: Room[] | null = null
      for (let attempt = 0; attempt < maxBuildAttempts; attempt++) {
        for (const room of initialRooms) {
          room.neigbours.length = 0
          room.connected.clear()
        }
        buildAttempts++
        rooms = builder.build([...initialRooms])
        if (rooms) break
      }
      if (!rooms) throw new LevelGenerationError('mining builder retry limit exhausted', String(maxBuildAttempts))
      if (!miningPainter().paint(level, rooms)) continue
      level.customTiles.push({ kind: 'mine-border-top-darken', left: 0, top: 0, width: level.width, height: 1 })
      level.customWalls.push({ kind: 'mine-border-walls-darken', left: 0, top: 0, width: level.width, height: level.height })
      level.rooms.push(...rooms)
      const largeEncounters = rooms.filter((room): room is MineLargeRoom => room instanceof MineLargeRoom)
        .map(room => room.encounter)
      const giantEncounter = rooms.find((room): room is MineGiantRoom => room instanceof MineGiantRoom)?.encounter
      if (!giantEncounter || largeEncounters.length !== 3 || largeEncounters.some(encounter => !encounter)) {
        throw new LevelGenerationError('mining paint omitted encounter metadata', quest)
      }
      return {
        scope: 'layout+paint', level, rooms,
        largeEncounters: largeEncounters as MiningLargeEncounter[], giantEncounter,
        randomState: random.exportState(), buildAttempts, paintAttempts: paintAttempt,
      }
    }
    throw new LevelGenerationError('mining paint retry limit exhausted', String(maxPaintAttempts))
  })
}
