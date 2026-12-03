// Pinned sources: levels/rooms/quest/MineSmallRoom.java and
// levels/painters/MiningLevelPainter.java (pinned upstream commit).
// These are isolated generation behaviors, not a playable MiningLevel.
import { Terrain } from '../terrain'
import { neighbours8, neighbours9 } from '../grid'
import { Point } from './geometry'
import { CaveRoom } from './standard-extra-a'
import {
  DOOR_TYPES, LevelContext, Room, SecretRoom, buildRoomDistanceMap, currentGenerationRandom,
} from './room'
import { CavesPainter, LevelGenerationError } from './painter'
import { MineSecretRoom } from './mining-secret'

/** Complete dormant MineSmallRoom FUNGI branch; compatibility export, not registered. */
export class FungiMineSmallRoom extends CaveRoom {
  override minWidth(): number { return Math.max(6, super.minWidth()) }
  override minHeight(): number { return Math.max(6, super.minHeight()) }
  override sizeCatProbs(): readonly number[] { return [1, 0, 0] }
  protected override fill(): number { return Math.fround(0.40) }
}

export type MiningQuestType = 'crystal' | 'gnoll'

/** Java Point.distance: both products, their sum, and the sqrt result are floats. */
function miningPointDistance(a: Point, b: Point): number {
  const dx = Math.fround(a.x - b.x)
  const dy = Math.fround(a.y - b.y)
  return Math.fround(Math.sqrt(Math.fround(Math.fround(dx * dx) + Math.fround(dy * dy))))
}

/** Shared source algorithm; entrance uses the distinct distance/deco thresholds. */
function paintGnollObstacles(level: LevelContext, room: Room, entrance?: number): void {
  const random = currentGenerationRandom()
  for (const [neighbour, door] of room.connected) {
    if (door && !(neighbour instanceof SecretRoom) && door.type === DOOR_TYPES.REGULAR) {
      // Door.set only upgrades types: the EMPTY roll leaves REGULAR, then locks it.
      door.setType(random.Int(10) === 0 ? DOOR_TYPES.EMPTY : DOOR_TYPES.WALL)
      door.lockTypeChanges(true)
    }
  }
  const doors = [...room.connected.values()].filter(door => door?.type === DOOR_TYPES.WALL)
  for (const point of room.getPoints()) {
    const cell = level.pointToCell(point)
    if ((entrance === undefined || level.distance(cell, entrance) > 1) && level.map[cell] === Terrain.EMPTY) {
      let dist = 1000
      for (const door of doors) if (door) dist = Math.min(dist, miningPointDistance(point, door))
      if (entrance !== undefined) dist = Math.fround(dist - Math.fround(0.5))
      dist = Math.max(1, Math.min(dist, 5))
      const value = random.Float(Math.fround(Math.pow(dist, 2)))
      if (value <= Math.fround(0.75) || dist <= 1) level.map[cell] = Terrain.MINE_BOULDER
      else if (value <= 5 && dist <= (entrance === undefined ? 2 : 3)) level.map[cell] = Terrain.EMPTY_DECO
    }
  }
}

/** Complete normal MineSmallRoom pure generation; deliberately not registered. */
export class MineSmallRoom extends FungiMineSmallRoom {
  constructor(readonly questType: MiningQuestType) { super() }

  override paint(level: LevelContext): void {
    super.paint(level)
    if (this.questType === 'crystal') {
      for (let i = 0; i < Math.floor(this.width() * this.height() / 3); i++) {
        const cell = level.pointToCell(this.random(1))
        if (level.map[cell] !== Terrain.WALL) level.map[cell] = Terrain.MINE_CRYSTAL
      }
    } else {
      paintGnollObstacles(level, this)
    }
  }
}

/** Complete MineEntrance terrain and metadata generation; deliberately not registered. */
export class MineEntrance extends CaveRoom {
  constructor(readonly questType: MiningQuestType) { super() }

  override sizeCatProbs(): readonly number[] { return [1, 0, 0] }
  override minWidth(): number { return Math.max(super.minWidth(), 7) }
  override minHeight(): number { return Math.max(super.minHeight(), 7) }
  override isEntrance(): boolean { return true }

  override paint(level: LevelContext): void {
    super.paint(level)
    let entrance: number
    let valid: boolean
    do {
      entrance = level.pointToCell(this.random(3))
      valid = neighbours9(level.width).some(offset => level.map[entrance + offset] !== Terrain.WALL)
      if (this.height() === 7 && this.width() === 7) valid = true
    } while (level.findMob(entrance) !== undefined || !valid)
    level.map[entrance] = Terrain.ENTRANCE_SP
    for (const offset of neighbours8(level.width)) level.map[entrance + offset] = Terrain.EMPTY_SP

    const point = level.cellToPoint(entrance)
    // CustomTileSpec's existing primitive metadata preserves QuestExit.create,
    // name/desc/image's center-only behavior.
    // Rendering/inspection consumption belongs to the future branch adapter.
    level.customTiles.push({
      kind: 'mine-quest-exit', left: point.x - 1, top: point.y - 1, width: 3, height: 3,
      data: {
        texture: 'environment/custom_tiles/caves_quest.png', textureWidth: 64, tileSize: 16,
        textureX: 0, textureY: 1, centerX: 1, centerY: 1, imageCenterOnly: true,
        nameKey: 'levels.rooms.quest.mineentrance$questexit.name',
        descKey: 'levels.rooms.quest.mineentrance$questexit.desc',
      },
    })
    level.addTransition(entrance, 'branch-entrance')

    if (this.questType === 'crystal') {
      for (let i = 0; i < Math.floor(this.width() * this.height() / 2); i++) {
        const cell = level.pointToCell(this.random(1))
        if (level.distance(cell, entrance) > 1 && level.map[cell] !== Terrain.WALL) {
          level.map[cell] = Terrain.MINE_CRYSTAL
        }
      }
    } else {
      paintGnollObstacles(level, this, entrance)
    }
  }
}

/** RegularPainter.mergeRooms is protected; a future painter adapter supplies its bound method. */
export type MiningRoomMerger = (
  level: LevelContext, room: Room, neighbour: Room, start: Point, terrain: number,
) => boolean

/** Complete MiningLevelPainter.paintDoors, including visiting a shared door twice. */
export function paintMiningDoors(level: LevelContext, rooms: Room[], mergeRooms: MiningRoomMerger): void {
  const merges = new Map<Room, Room>()
  const random = currentGenerationRandom()
  for (const room of rooms) {
    for (const neighbour of room.connected.keys()) {
      const door = room.connected.get(neighbour)
      if (!door) throw new LevelGenerationError('missing door after placement', 'paintMiningDoors')
      const cell = level.pointToCell(door)
      if (door.type === DOOR_TYPES.WALL || door.type === DOOR_TYPES.HIDDEN) {
        level.map[cell] = Terrain.WALL
      } else if (random.Float() < Math.fround(0.90)) {
        door.type = DOOR_TYPES.HIDDEN
        buildRoomDistanceMap(rooms, room)
        if (neighbour.distance === 0x7fffffff) {
          level.map[cell] = Terrain.EMPTY
          door.type = DOOR_TYPES.EMPTY
        } else {
          level.map[cell] = Terrain.WALL
        }
      } else {
        level.map[cell] = Terrain.EMPTY
        door.type = DOOR_TYPES.EMPTY
      }
      if (level.map[cell] === Terrain.EMPTY) {
        if (merges.get(room) === neighbour || merges.get(neighbour) === room) continue
        if (mergeRooms(level, room, neighbour, door, Terrain.EMPTY)) {
          merges.set(room, neighbour)
          merges.set(neighbour, room)
        }
      }
    }
  }
}

/**
 * Complete MiningLevelPainter.generateGold; real MineSecretRoom identity and
 * optional caller-designated compatibility rooms are excluded.
 * Returns the mutated goldToAdd field (which upstream can overshoot to -1).
 * This is the gold phase, not a replacement for CavesPainter.decorate: its
 * ordinary gold pass must never be run before this one.
 */
export function generateMiningGold(
  level: LevelContext,
  rooms: Room[],
  goldToAdd: number,
  mineSecretRooms: ReadonlySet<Room>,
): number {
  for (const tile of level.map) if (tile === Terrain.WALL_DECO) goldToAdd--
  for (const heap of level.itemCells.values()) {
    for (const item of heap) if (item.typeId === 'item:dark-gold') goldToAdd -= item.quantity
  }
  const random = currentGenerationRandom()
  const offsets = [-level.width, -1, 1, level.width]
  do {
    random.shuffle(rooms)
    const before = goldToAdd
    for (const room of rooms) {
      if (mineSecretRooms.has(room) || room instanceof MineSecretRoom) continue
      const candidates: number[] = []
      for (const point of room.getPoints()) {
        const cell = level.pointToCell(point)
        if (level.insideMap(cell) && goldToAdd > 0 && level.map[cell] === Terrain.WALL) {
          for (const offset of offsets) {
            if (level.insideMap(cell + offset) && level.map[cell + offset] !== Terrain.WALL
              && room.inside(level.cellToPoint(cell + offset))) {
              candidates.push(cell)
              break
            }
          }
        }
      }
      if (goldToAdd > 0 && candidates.length > 0) {
        const pos = random.element(candidates)
        level.map[pos] = Terrain.WALL_DECO
        goldToAdd--
        if (goldToAdd > 0) {
          let offset = offsets[random.Int(4)]!
          if (level.insideMap(pos + offset) && level.map[pos + offset] === Terrain.WALL) {
            level.map[pos + offset] = Terrain.WALL_DECO
            goldToAdd--
          }
          // Upstream intentionally has no second goldToAdd > 0 test here.
          if (random.Int(2) === 0) {
            offset = offsets[random.Int(4)]!
            if (level.insideMap(pos + offset) && level.map[pos + offset] === Terrain.WALL) {
              level.map[pos + offset] = Terrain.WALL_DECO
              goldToAdd--
            }
          }
        }
      }
    }
    // Upstream loops forever on an impossible quota. Fail explicitly only when
    // no tile changed: another pass cannot create new candidates in that state.
    if (goldToAdd > 0 && goldToAdd === before) {
      throw new LevelGenerationError('mining gold quota has no candidate walls', String(goldToAdd))
    }
  } while (goldToAdd > 0)
  return goldToAdd
}

/**
 * Complete painter behavior; not registered for floor generation. The optional
 * injected set preserves compatibility with callers supplying designated secrets.
 */
export class MiningLevelPainter extends CavesPainter {
  private goldToAdd = 0

  constructor(private readonly mineSecretRooms: ReadonlySet<Room> = new Set()) { super() }

  setGold(amount: number): this { this.goldToAdd = amount; return this }

  protected override padding(_level: LevelContext): number { return 3 }

  protected override paintDoors(level: LevelContext, rooms: Room[]): void {
    paintMiningDoors(level, rooms, (l, r, n, start, terrain) => this.mergeRooms(l, r, n, start, terrain))
  }

  protected override generateGold(level: LevelContext, rooms: Room[]): void {
    this.goldToAdd = generateMiningGold(level, rooms, this.goldToAdd, this.mineSecretRooms)
  }

  protected override decorate(level: LevelContext, rooms: Room[]): void {
    super.decorate(level, rooms)
    removeMiningChasms(level)
  }
}

/** Final MiningLevelPainter.decorate pass, after cave decoration and gold. */
export function removeMiningChasms(level: LevelContext): void {
  for (let cell = 0; cell < level.length(); cell++) {
    if (level.map[cell] === Terrain.CHASM) level.map[cell] = Terrain.EMPTY
  }
}
