/**
 * `VaultLevel.build/initRooms/builder/painter` at the pinned commit.
 *
 * Source order (VaultLevel.build): add 4×createEquipment(0), one Dart,
 * 5×createConsumabe(0) and 3×Generator.randomUsingDefaults(FOOD) to
 * `itemsToSpawn`, then RegularLevel.build runs initRooms/builder/paint.
 *
 * Roster: VaultEntranceRoom, nine weighted pattern rooms (accumulated
 * sizeFactor < 9; long rooms count 2), VaultTokensRoom,
 * VaultSimpleEnemyTreasureRoom, seven VaultTreasureRooms from the shuffled
 * T1/T2/T3 interleave and VaultFinalRoom. Builder is `GridBuilder`; the painter
 * is CityPainter with hiddenDoorChance 0, water 0.15/12, grass 0.30/3, no traps.
 *
 * Scope: layout + paint only. Actor/MapState assembly, the final-room boss
 * trigger, level identity and branch transitions are separate batches.
 */
import { GameRandom, type GameRandomState } from './random'
import { LevelContext, currentGenerationRandom, withGenerationRandom, type Room } from './rooms/room'
import { GridBuilder } from './rooms/grid-builder'
import { CityPainter, LevelGenerationError } from './rooms/painter'
import { createVaultConsumable, createVaultEquipment, createVaultLootState } from './vault-loot'
import { createVaultPatternRoom, createVaultSpecialRoom, createVaultTreasureRoom, setupVaultRoomChances, type VaultRoom } from './rooms/vault'
import { vaultTreasureOrder } from './vault-room-plan'
import { randomMobLootUsingDefaults } from './mob-loot'
import { ITEM_IDS } from './content-ids'
import type { HeroClass } from './contracts'

export interface VaultLayoutOptions {
  readonly heroClass?: HeroClass
  readonly challengesMask?: number
  /** `Imp.Quest.rewardOptions` for the final-room pedestals. */
  readonly rewardOptions?: LevelContext['impRewardOptions']
  /** Safety deviation: RegularLevel.build retries forever upstream. Default 200. */
  readonly maxBuildAttempts?: number
  /** Safety deviation: Level.create retries failed paint/build forever. Default 50. */
  readonly maxPaintAttempts?: number
}

export interface VaultLayout {
  readonly scope: 'layout+paint'
  readonly level: LevelContext
  /** Painter order after shift/shuffle, not the initial roster order. */
  readonly rooms: readonly Room[]
  readonly randomState: GameRandomState
  readonly buildAttempts: number
  readonly paintAttempts: number
}

class VaultPainter extends CityPainter {
  protected override hiddenDoorChance(_level: LevelContext): number {
    return 0
  }
}

function vaultPainter(): VaultPainter {
  return new VaultPainter().setWater(Math.fround(0.15), 12).setGrass(Math.fround(0.30), 3).setTraps(0, [], [])
}

/** `VaultLevel.initRooms`: instantiate the full 20-room roster in source order. */
export function initVaultRooms(): Room[] {
  setupVaultRoomChances()
  const rooms: Room[] = [createVaultSpecialRoom('entrance')]
  let size = 0
  while (size < 9) {
    const room: VaultRoom = createVaultPatternRoom()
    size += room.sizeFactor()
    rooms.push(room)
  }
  rooms.push(createVaultSpecialRoom('tokens'), createVaultSpecialRoom('simple-enemy-treasure'))
  for (const kind of vaultTreasureOrder(currentGenerationRandom()).slice(0, 7)) rooms.push(createVaultTreasureRoom(kind))
  rooms.push(createVaultSpecialRoom('final'))
  return rooms
}

function attemptLimit(value: number | undefined, fallback: number, name: string): number {
  const limit = value ?? fallback
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError(`${name} must be a positive safe integer`)
  return limit
}

export function generateVaultLayout(depth: number, layerSeed: string, options: VaultLayoutOptions = {}): VaultLayout {
  if (!Number.isInteger(depth) || depth < 16 || depth > 19) throw new RangeError('vault depth must be 16–19')
  const maxBuildAttempts = attemptLimit(options.maxBuildAttempts, 200, 'maxBuildAttempts')
  const maxPaintAttempts = attemptLimit(options.maxPaintAttempts, 50, 'maxPaintAttempts')
  const random = new GameRandom({ seedSource: () => 0n })
  random.pushGenerator(layerSeed)
  return withGenerationRandom(random, () => {
    let buildAttempts = 0
    for (let paintAttempt = 1; paintAttempt <= maxPaintAttempts; paintAttempt++) {
      const level = new LevelContext(depth, 'none')
      level.heroClass = options.heroClass ?? 'warrior'
      level.challengesMask = options.challengesMask ?? 0
      level.vaultLoot = createVaultLootState()
      level.impRewardOptions = options.rewardOptions

      // `VaultLevel.build`: itemsToSpawn before RegularLevel.build.
      for (let i = 0; i < 4; i++) {
        const item = createVaultEquipment(level.vaultLoot, 0, random)
        level.addItemToSpawn(item.typeId, 1, 'vault-build', depth, {
          level: item.level,
          cursed: item.cursed,
          identified: item.identified,
          levelKnown: item.levelKnown,
          cursedKnown: item.cursedKnown,
          ...(item.charges === null ? {} : { charges: item.charges }),
          ...(item.enchantment === undefined ? {} : { enchantment: item.enchantment }),
          ...(item.glyphId === undefined ? {} : { glyph: item.glyphId }),
        })
      }
      level.addItemToSpawn(ITEM_IDS.dart, 1, 'vault-build', depth)
      for (let i = 0; i < 5; i++) {
        const item = createVaultConsumable(level.vaultLoot, 0, random)
        level.addItemToSpawn(item.typeId, 1, 'vault-build', depth)
      }
      for (let i = 0; i < 3; i++) {
        level.addItemToSpawn(randomMobLootUsingDefaults(random, 'FOOD', depth).contentId, 1, 'vault-build', depth)
      }

      const rooms = initVaultRooms()
      random.shuffle(rooms)
      const builder = new GridBuilder()
      let built: Room[] | null = null
      for (let attempt = 0; attempt < maxBuildAttempts; attempt++) {
        for (const room of rooms) {
          room.neigbours.length = 0
          room.connected.clear()
        }
        buildAttempts++
        built = builder.build([...rooms])
        if (built) break
      }
      if (!built) throw new LevelGenerationError('vault builder retry limit exhausted', String(maxBuildAttempts))
      if (!vaultPainter().paint(level, built)) continue
      level.rooms.push(...built)
      return {
        scope: 'layout+paint', level, rooms: built,
        randomState: random.exportState(), buildAttempts, paintAttempts: paintAttempt,
      }
    }
    throw new LevelGenerationError('vault paint retry limit exhausted', String(maxPaintAttempts))
  })
}
