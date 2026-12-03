/**
 * Dwarven vault room paints at the pinned commit
 * (levels/rooms/quest/vault/*.java): VaultRoom, VaultLongRoom and the eight
 * pattern rooms that only need the ported sentry/mob/loot systems.
 *
 * Every VaultRoom is a rigid 11×11 room (VaultLongRoom is 21×11 or 11×21 and
 * sizeFactor 2). `VaultRoom.createRoom` draws from the upstream weighted deck
 * [2,2,2,2,2,1,1,1,1,1]; the picked entry is decremented and a fully consumed
 * deck is reset. Room constructors consume RNG exactly like upstream
 * (`StandardRoom.setSizeCat` chances call; long rooms' orientation Int(2)).
 *
 * Not ported here: VaultEntranceRoom, VaultTokensRoom,
 * VaultSimpleEnemyTreasureRoom, VaultFinalRoom, the treasure rooms, VaultLaser
 * and VaultFlameTrap. `VaultLasersRoom` and `VaultAlternatingFireRoom` are
 * therefore listed as unsupported kinds until their actors/traps land.
 */
import type { ContentId } from '../contracts'
import { Terrain } from '../terrain'
import { DOOR_TYPES, Door, LevelContext, SpecialRoom, StandardRoom, currentGenerationRandom, fillCells, fillRect, type Room } from './room'
import { Point, Rect } from './geometry'
import { neighbours8 } from '../grid'
import { Painter } from './painter'
import { ITEM_IDS, MOB_IDS } from '../content-ids'
import { drawVaultMob, returnVaultMob, vaultMobTier, VAULT_T1_MOBS, VAULT_T2_MOBS } from '../vault-mobs'
import { createVaultConsumable, createVaultEquipment, createVaultLootState, findVaultT2SolveItem, findVaultT3SolveItem, type VaultLootState } from '../vault-loot'

import type { MobState } from '../contracts'
import { VAULT_PATTERN_ROOM_CHANCES, VAULT_PATTERN_ROOM_KINDS, type VaultPatternRoomKind, type VaultRoomKind, type VaultTreasureRoomKind } from '../vault-room-plan'
import { CHALLENGE_BITS } from '../challenges'
import { randomWeaponEnchantment } from '../wealth-loot'
import { GLYPH_AFFIX_POOL } from '../item-generator-equipment'
import type { HeroClass } from '../contracts'

/** `VaultRoom.rooms`: the ten pattern classes in chances-index order. */
const VAULT_PATTERN_ROOM_FACTORIES: Readonly<Record<VaultPatternRoomKind, () => VaultRoom>> = {
  ring: () => new VaultRingRoom(),
  cross: () => new VaultCrossRoom(),
  quadrants: () => new VaultQuadrantsRoom(),
  rings: () => new VaultRingsRoom(),
  'enemy-center': () => new VaultEnemyCenterRoom(),
  hallway: () => new VaultHallwayRoom(),
  'long-rings': () => new VaultLongRingsRoom(),
  circle: () => new VaultCircleRoom(),
  // Their VaultLaser/flame-trap actors are not ported yet; keeping the deck
  // entries means the RNG/selection stream stays upstream-shaped.
  'alternating-fire': () => new VaultAlternatingFireRoom(),
  lasers: () => new VaultLasersRoom(),
}

/** `VaultLevel.initRooms` non-pattern rooms. */
export function createVaultSpecialRoom(kind: VaultRoomKind): Room {
  switch (kind) {
    case 'entrance': return new VaultEntranceRoom()
    case 'simple-enemy-treasure': return new VaultSimpleEnemyTreasureRoom()
    case 'tokens': return new VaultTokensRoom()
    case 'final': return new VaultFinalRoom()
    default: throw new Error(`Vault room kind ${kind} is not ported`)
  }
}

export type VaultRoomCapability = 'paint' | 'unsupported-actor'

/** Rooms whose decisive feature (laser/flame trap) is not ported yet. */
export const VAULT_UNSUPPORTED_ROOM_KINDS: ReadonlySet<VaultPatternRoomKind> = new Set()

let vaultRoomChances: number[] = []

export function setupVaultRoomChances(): void {
  vaultRoomChances = [...VAULT_PATTERN_ROOM_CHANCES]
}

/** `VaultRoom.createRoom()`: weighted pick with decrement/reset, then construct. */
export function createVaultPatternRoom(random = currentGenerationRandom()): VaultRoom {
  if (vaultRoomChances.length === 0) setupVaultRoomChances()
  let index = random.chances(vaultRoomChances)
  if (index === -1) {
    setupVaultRoomChances()
    index = random.chances(vaultRoomChances)
  }
  const kind = VAULT_PATTERN_ROOM_KINDS[index]!
  vaultRoomChances[index] = vaultRoomChances[index]! - 1
  return VAULT_PATTERN_ROOM_FACTORIES[kind]()
}

export function vaultRoomKind(room: VaultRoom): VaultPatternRoomKind | null {
  if (room instanceof VaultEntranceRoom) return null
  if (room instanceof VaultSimpleEnemyTreasureRoom) return null
  if (room instanceof VaultRingRoom) return 'ring'
  if (room instanceof VaultCrossRoom) return 'cross'
  if (room instanceof VaultQuadrantsRoom) return 'quadrants'
  if (room instanceof VaultRingsRoom) return 'rings'
  if (room instanceof VaultEnemyCenterRoom) return 'enemy-center'
  if (room instanceof VaultHallwayRoom) return 'hallway'
  if (room instanceof VaultLongRingsRoom) return 'long-rings'
  if (room instanceof VaultCircleRoom) return 'circle'
  if (room instanceof VaultAlternatingFireRoom) return 'alternating-fire'
  if (room instanceof VaultLasersRoom) return 'lasers'
  return null
}

export abstract class VaultRoom extends StandardRoom {
  override sizeCatProbs(): readonly number[] {
    return [0, 1, 0]
  }

  override minWidth(): number { return 11 }
  override maxWidth(): number { return 11 }
  override minHeight(): number { return 11 }
  override maxHeight(): number { return 11 }
  override canMerge(): boolean { return false }
  override sizeFactor(): number { return 1 }
}

/** `VaultLongRoom`: one random axis at construction, 21×11 or 11×21, sizeFactor 2. */
export abstract class VaultLongRoom extends VaultRoom {
  private readonly horizontal = currentGenerationRandom().Int(2) === 0

  protected wide(): boolean {
    if (this.width() === this.height()) return this.horizontal
    return this.width() > this.height()
  }

  override minWidth(): number { return this.wide() ? 21 : 11 }
  override maxWidth(): number { return this.minWidth() }
  override minHeight(): number { return this.wide() ? 11 : 21 }
  override maxHeight(): number { return this.minHeight() }
  override sizeFactor(): number { return 2 }
}

// ---------------------------------------------------------------------------
// shared vault helpers
// ---------------------------------------------------------------------------

const pointDistance = (a: Point, b: Point): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

function vaultRandom(): ReturnType<typeof currentGenerationRandom> {
  return currentGenerationRandom()
}

function lootState(level: LevelContext): VaultLootState {
  if (!level.vaultLoot) level.vaultLoot = createVaultLootState()
  return level.vaultLoot
}

/** `VaultLevel.createMob`, rejecting classes that cannot spawn in this room. */
function drawRoomMob(level: LevelContext, accept: (typeId: ContentId) => boolean): ContentId {
  const random = vaultRandom()
  const rejected: ContentId[] = []
  for (let attempt = 0; attempt < 1000; attempt++) {
    const draw = drawVaultMob(random, level.vaultMobDeck ?? [])
    level.vaultMobDeck = draw.deck
    if (accept(draw.typeId)) {
      // `returnMob` prepends in `toReturn` order, i.e. the last rejection ends up first.
      for (const typeId of rejected) level.vaultMobDeck = returnVaultMob(level.vaultMobDeck, typeId)
      return draw.typeId
    }
    rejected.push(draw.typeId)
  }
  throw new Error('vault room rejected too many mob draws')
}

const LARGE_VAULT_MOBS: ReadonlySet<ContentId> = new Set([MOB_IDS.vaultDM200, MOB_IDS.vaultGhoul, MOB_IDS.vaultGolem])

function nextToEntrance(room: VaultRoom): boolean {
  for (const other of room.connected.keys()) if (other.isEntrance()) return true
  return false
}

/** `VaultRoom.random(1)` cell that is not a wall. */
function randomFloorCell(room: VaultRoom, level: LevelContext): number {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const cell = level.pointToCell(room.random(1))
    if (level.map[cell] !== Terrain.WALL) return cell
  }
  throw new Error('vault room has no random floor cell')
}

function spawnWandering(level: LevelContext, typeId: ContentId, cell: number, patrol?: readonly number[], patrolIndex?: number): void {
  level.addMob(typeId, cell, 'vault-room', undefined, {
    ai: 'wandering',
    ...(patrol ? { stealthWanderPositions: patrol } : {}),
    ...(patrolIndex !== undefined ? { stealthWanderIdx: patrolIndex } : {}),
  })
}

function regularDoors(room: VaultRoom): void {
  for (const door of room.connected.values()) if (door) door.setType(DOOR_TYPES.REGULAR)
}

function dropChest(level: LevelContext, cell: number, tier: number): void {
  const loot = createVaultEquipment(lootState(level), tier, vaultRandom())
  level.drop(loot.typeId, cell, 1, 'vault-room', 'chest', {
    level: loot.level,
    cursed: loot.cursed,
    identified: loot.identified,
    levelKnown: loot.levelKnown,
    cursedKnown: loot.cursedKnown,
    ...(loot.charges === null ? {} : { charges: loot.charges }),
    ...(loot.enchantment === undefined ? {} : { enchantment: loot.enchantment }),
    ...(loot.glyphId === undefined ? {} : { glyph: loot.glyphId }),
  })
}

// ---------------------------------------------------------------------------
// VaultRingRoom
// ---------------------------------------------------------------------------

/** `VaultRingRoom`: inner wall ring, one enemy on a 4-corner patrol. */
export class VaultRingRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
    fillCells(level, this.left + 4, this.top + 4, this.width() - 8, this.height() - 8, Terrain.WALL)
    regularDoors(this)

    const nextToEntry = nextToEntrance(this)
    const typeId = drawRoomMob(level, id => !nextToEntry || id === MOB_IDS.vaultSkeleton || id === MOB_IDS.vaultDM100)
    const random = vaultRandom()
    const corners = random.Int(2) === 0
      ? [new Point(this.left + 2, this.top + 2), new Point(this.right - 2, this.top + 2), new Point(this.right - 2, this.bottom - 2), new Point(this.left + 2, this.bottom - 2)]
      : [new Point(this.left + 2, this.bottom - 2), new Point(this.right - 2, this.bottom - 2), new Point(this.right - 2, this.top + 2), new Point(this.left + 2, this.top + 2)]
    const patrol = corners.map(point => level.pointToCell(point))
    const index = random.Int(4)
    spawnWandering(level, typeId, patrol[index]!, patrol, index)
  }
}

// ---------------------------------------------------------------------------
// VaultCrossRoom
// ---------------------------------------------------------------------------

/** `VaultCrossRoom`: cross corridor, center pedestal and a scanning sentry. */
export class VaultCrossRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    // `Painter.fill(this, 4, 1, 4, 1)`: vertical bar at center±1, y inset 1.
    fillCells(level, this.left + 4, this.top + 1, this.width() - 8, this.height() - 2, Terrain.EMPTY)
    // `Painter.fill(this, 1, 4, 1, 4)`: horizontal bar at center±1, x inset 1.
    fillCells(level, this.left + 1, this.top + 4, this.width() - 2, this.height() - 8, Terrain.EMPTY)
    const center = this.center()
    level.map[level.pointToCell(center)] = Terrain.PEDESTAL
    regularDoors(this)
    const cell = level.pointToCell(center)
    level.addMob(MOB_IDS.vaultSentry, cell, 'vault-room', undefined, {
      vaultSentry: {
        scanDirs: [[cell - 1], [cell - level.width], [cell + 1], [cell + level.width]],
        scanLength: 4, scanWidth: 90, afterScanCooldown: 3, curCooldown: 1,
      },
    })
  }

  override canConnectPoint(p: Point): boolean {
    const center = this.center()
    return (Math.abs(center.x - p.x) <= 1 || Math.abs(center.y - p.y) <= 1) && super.canConnectPoint(p)
  }
}

// ---------------------------------------------------------------------------
// VaultQuadrantsRoom
// ---------------------------------------------------------------------------

/** `VaultQuadrantsRoom`: four statue arms, one enemy and a tier chest. */
export class VaultQuadrantsRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
    const center = this.center()
    Painter.drawInside(level, this, new Point(this.left, center.y), 3, Terrain.WALL)
    Painter.drawInside(level, this, new Point(this.right, center.y), 3, Terrain.WALL)
    Painter.drawInside(level, this, new Point(center.x, this.top), 3, Terrain.WALL)
    Painter.drawInside(level, this, new Point(center.x, this.bottom), 3, Terrain.WALL)
    level.map[level.pointToCell(center)] = Terrain.STATUE
    regularDoors(this)

    const positions = [
      new Point(this.left + 2, this.top + 2), new Point(this.right - 2, this.top + 2),
      new Point(this.right - 2, this.bottom - 2), new Point(this.left + 2, this.bottom - 2),
    ].filter(point => [...this.connected.values()].every(door => door === null || pointDistance(point, door) > 3))
    if (positions.length === 0) return
    const nextToEntry = nextToEntrance(this)
    const typeId = drawRoomMob(level, id => !nextToEntry || id === MOB_IDS.vaultSkeleton || id === MOB_IDS.vaultDM100)
    const corner = positions[vaultRandom().Int(positions.length)]!
    const cell = level.pointToCell(corner)
    spawnWandering(level, typeId, cell)
    let treasureCell = cell
    treasureCell += corner.x < center.x ? -1 : 1
    treasureCell += corner.y < center.y ? -level.width : level.width
    dropChest(level, treasureCell, vaultMobTier(typeId))
  }
}

// ---------------------------------------------------------------------------
// VaultRingsRoom
// ---------------------------------------------------------------------------

/** `VaultRingsRoom`: four inner blocks, one non-LARGE enemy on a 9-point patrol. */
export class VaultRingsRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
    for (const [x, y] of [[this.left + 2, this.top + 2], [this.right - 4, this.top + 2], [this.left + 2, this.bottom - 4], [this.right - 4, this.bottom - 4]] as const) {
      fillCells(level, x, y, 3, 3, Terrain.WALL)
    }
    regularDoors(this)

    const nextToEntry = nextToEntrance(this)
    const typeId = drawRoomMob(level, id => !LARGE_VAULT_MOBS.has(id) && (!nextToEntry || id === MOB_IDS.vaultSkeleton || id === MOB_IDS.vaultDM100))
    const patrol: number[] = []
    for (const y of [this.top + 1, this.top + 5, this.top + 9]) {
      for (const x of [this.left + 1, this.left + 5, this.left + 9]) patrol.push(level.pointToCell(new Point(x, y)))
    }
    // Source order: pick the spawn cell first, then shuffle the patrol points.
    const cell = randomFloorCell(this, level)
    const random = vaultRandom()
    random.shuffle(patrol)
    spawnWandering(level, typeId, cell, patrol, 0)
  }
}

// ---------------------------------------------------------------------------
// VaultEnemyCenterRoom
// ---------------------------------------------------------------------------

/** `VaultEnemyCenterRoom`: center chamber reached by four cross corridors. */
export class VaultEnemyCenterRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
    fillCells(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.WALL)
    fillCells(level, this.left + 3, this.top + 3, this.width() - 6, this.height() - 6, Terrain.EMPTY)
    Painter.drawLine(level, new Point(this.left + 1, this.top + 3), new Point(this.right - 1, this.top + 3), Terrain.EMPTY)
    Painter.drawLine(level, new Point(this.left + 1, this.bottom - 3), new Point(this.right - 1, this.bottom - 3), Terrain.EMPTY)
    Painter.drawLine(level, new Point(this.left + 3, this.top + 1), new Point(this.left + 3, this.bottom - 1), Terrain.EMPTY)
    Painter.drawLine(level, new Point(this.right - 3, this.top + 1), new Point(this.right - 3, this.bottom - 1), Terrain.EMPTY)
    regularDoors(this)

    const nextToEntry = nextToEntrance(this)
    const typeId = drawRoomMob(level, id => !nextToEntry || id === MOB_IDS.vaultSkeleton || id === MOB_IDS.vaultDM100)
    const center = this.center()
    const random = vaultRandom()
    const patrol = random.Int(2) === 0
      ? [new Point(center.x - 1, center.y - 1), new Point(center.x + 1, center.y - 1), new Point(center.x + 1, center.y + 1), new Point(center.x - 1, center.y + 1)]
      : [new Point(center.x - 1, center.y - 1), new Point(center.x - 1, center.y + 1), new Point(center.x + 1, center.y + 1), new Point(center.x + 1, center.y - 1)]
    const cells = patrol.map(point => level.pointToCell(point))
    const index = random.Int(4)
    spawnWandering(level, typeId, cells[index]!, cells, index)
    dropChest(level, level.pointToCell(center), vaultMobTier(typeId))
  }

  override canPlaceItem(p: Point, level: LevelContext): boolean {
    const center = this.center()
    if (Math.abs(center.x - p.x) <= 2) return false
    if (Math.abs(center.y - p.y) <= 2) return false
    return super.canPlaceItem(p, level)
  }
}

// ---------------------------------------------------------------------------
// VaultLongRingsRoom
// ---------------------------------------------------------------------------

/** `VaultLongRingsRoom`: wall ring with an inner chamber, two enemies on 20-point patrols. */
export class VaultLongRingsRoom extends VaultLongRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
    fillCells(level, this.left + 4, this.top + 4, this.width() - 8, this.height() - 8, Terrain.WALL)
    if (this.wide()) fillCells(level, this.left + 8, this.top + 4, this.width() - 16, this.height() - 8, Terrain.EMPTY)
    else fillCells(level, this.left + 4, this.top + 8, this.width() - 8, this.height() - 16, Terrain.EMPTY)
    level.map[level.pointToCell(this.center())] = level.map[level.pointToCell(this.center())] ?? Terrain.EMPTY
    regularDoors(this)

    for (let n = 0; n < 2; n++) {
      const typeId = drawRoomMob(level, () => true)
      const patrol: number[] = []
      let previous = -1
      for (let i = 0; i < 20; i++) {
        const cell = randomWander(this, level, previous)
        patrol.push(cell)
        previous = cell
      }
      spawnWandering(level, typeId, patrol[0]!, patrol, 0)
    }
  }

  override canConnect(other: VaultRoom): boolean {
    return super.canConnect(other) && !other.isEntrance()
  }
}

function randomWander(room: VaultRoom, level: LevelContext, previous: number): number {
  for (let attempt = 0; attempt < 1000; attempt++) {
    const cell = level.pointToCell(room.random(1))
    const terrain = level.map[cell]
    if (terrain === Terrain.WALL || terrain === Terrain.WALL_DECO) continue
    if (previous >= 0 && level.distance(cell, previous) < 6) continue
    return cell
  }
  throw new Error('vault room has no wander cell')
}

// ---------------------------------------------------------------------------
// VaultHallwayRoom
// ---------------------------------------------------------------------------

/** `VaultHallwayRoom`: long corridor with a center patrol enemy and door corridors. */
export class VaultHallwayRoom extends VaultLongRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    if (this.wide()) {
      fillCells(level, this.left + 1, this.top + 4, this.width() - 2, 3, Terrain.EMPTY)
      fillCells(level, this.left + 6, this.top + 1, 1, this.height() - 2, Terrain.EMPTY)
      fillCells(level, this.right - 7, this.top + 1, 1, this.height() - 2, Terrain.EMPTY)
    } else {
      fillCells(level, this.left + 4, this.top + 1, 3, this.height() - 2, Terrain.EMPTY)
      fillCells(level, this.left + 1, this.top + 6, this.width() - 2, 1, Terrain.EMPTY)
      fillCells(level, this.left + 1, this.bottom - 7, this.width() - 2, 1, Terrain.EMPTY)
    }
    const center = this.center()
    regularDoors(this)

    const nextToEntry = nextToEntrance(this)
    const typeId = drawRoomMob(level, id => !nextToEntry || id === MOB_IDS.vaultSkeleton || id === MOB_IDS.vaultDM100)
    const random = vaultRandom()
    const patrol = this.wide()
      ? [level.pointToCell(new Point(this.left + 2, center.y)), level.pointToCell(new Point(this.right - 2, center.y))]
      : [level.pointToCell(new Point(center.x, this.top + 2)), level.pointToCell(new Point(center.x, this.bottom - 2))]
    spawnWandering(level, typeId, level.pointToCell(center), patrol, random.Int(2))

    for (const door of this.connected.values()) {
      if (!door) continue
      door.setType(DOOR_TYPES.REGULAR)
      if (this.wide()) {
        if (door.x === this.left) Painter.drawLine(level, new Point(door.x + 1, door.y), new Point(this.left + 1, center.y), Terrain.EMPTY)
        else if (door.x === this.right) Painter.drawLine(level, new Point(door.x - 1, door.y), new Point(this.right - 1, center.y), Terrain.EMPTY)
        else if (door.x <= this.left + 3 || door.x >= this.right - 3) Painter.drawInside(level, this, door, 5, Terrain.EMPTY)
        else {
          const closestX = door.x < center.x || (door.x === center.x && random.Int(2) === 0) ? this.left + 6 : this.right - 7
          if (door.y === this.top) Painter.drawLine(level, new Point(door.x, door.y + 1), new Point(closestX, door.y + 1), Terrain.EMPTY)
          else Painter.drawLine(level, new Point(door.x, door.y - 1), new Point(closestX, door.y - 1), Terrain.EMPTY)
        }
      } else {
        if (door.y === this.top) Painter.drawLine(level, new Point(door.x, door.y + 1), new Point(center.x, this.top + 1), Terrain.EMPTY)
        else if (door.y === this.bottom) Painter.drawLine(level, new Point(door.x, door.y - 1), new Point(center.x, this.bottom - 1), Terrain.EMPTY)
        else if (door.y <= this.top + 3 || door.y >= this.bottom - 3) Painter.drawInside(level, this, door, 5, Terrain.EMPTY)
        else {
          const closestY = door.y < center.y || (door.y === center.y && random.Int(2) === 0) ? this.top + 6 : this.bottom - 7
          if (door.x === this.left) Painter.drawLine(level, new Point(door.x + 1, door.y), new Point(door.x + 1, closestY), Terrain.EMPTY)
          else Painter.drawLine(level, new Point(door.x - 1, door.y), new Point(door.x - 1, closestY), Terrain.EMPTY)
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// VaultCircleRoom
// ---------------------------------------------------------------------------

/** `VaultCircleRoom`: ring corridor around a sentry with one of two scan patterns. */
export class VaultCircleRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY)
    fillCells(level, this.left + 4, this.top + 1, this.width() - 8, this.height() - 2, Terrain.EMPTY)
    fillCells(level, this.left + 1, this.top + 4, this.width() - 2, this.height() - 8, Terrain.EMPTY)
    const center = this.center()
    const cell = level.pointToCell(center)
    level.map[cell] = Terrain.PEDESTAL
    regularDoors(this)
    for (const door of this.connected.values()) if (door) Painter.drawInside(level, this, door, 4, Terrain.EMPTY)

    const width = level.width
    const random = vaultRandom()
    let scanWidth: number
    let scanDirs: number[][]
    switch (random.Int(3)) {
      case 0:
        scanWidth = 90
        scanDirs = [[cell - 1], [cell - 1 - width], [cell - width], [cell + 1 - width], [cell + 1], [cell + 1 + width], [cell + width], [cell + width - 1]]
        break
      default:
        scanWidth = 45
        scanDirs = [
          [cell - 2, cell + 2], [cell - 2 - width, cell + 2 + width], [cell - 2 - 2 * width, cell + 2 + 2 * width],
          [cell - 1 - 2 * width, cell + 1 + 2 * width], [cell - 2 * width, cell + 2 * width],
          [cell + 1 - 2 * width, cell - 1 + 2 * width], [cell + 2 - 2 * width, cell - 2 + 2 * width],
          [cell + 2 - width, cell - 2 + width],
        ]
        break
    }
    level.addMob(MOB_IDS.vaultSentry, cell, 'vault-room', undefined, {
      vaultSentry: { scanDirs, scanLength: 4.49, scanWidth, afterScanCooldown: 2, curCooldown: 1 },
    })
  }

  override canPlaceCharacter(_p: Point, _level: LevelContext): boolean {
    return false
  }
}

// ---------------------------------------------------------------------------
// VaultSimpleEnemyTreasureRoom
// ---------------------------------------------------------------------------

/** `VaultSimpleEnemyTreasureRoom`: 2x2 inner chamber, one T2+ enemy and a tier chest. */
export class VaultSimpleEnemyTreasureRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
    const random = vaultRandom()
    let enemyPos: number
    let treasurePos: number
    switch (random.Int(4)) {
      case 0:
        fillCells(level, this.left + 2, this.top + 2, 6, 6, Terrain.WALL)
        fillCells(level, this.left + 3, this.top + 3, 4, 4, Terrain.EMPTY_SP)
        fillCells(level, this.left + 4, this.top + 7, 2, 1, Terrain.EMPTY_SP)
        fillCells(level, this.left + 7, this.top + 4, 1, 2, Terrain.EMPTY_SP)
        enemyPos = level.pointToCell(new Point(this.left + 4, this.top + 4))
        treasurePos = level.pointToCell(new Point(this.left + 3, this.top + 3))
        break
      case 1:
        fillCells(level, this.left + 3, this.top + 2, 6, 6, Terrain.WALL)
        fillCells(level, this.left + 4, this.top + 3, 4, 4, Terrain.EMPTY_SP)
        fillCells(level, this.left + 5, this.top + 7, 2, 1, Terrain.EMPTY_SP)
        fillCells(level, this.left + 3, this.top + 4, 1, 2, Terrain.EMPTY_SP)
        enemyPos = level.pointToCell(new Point(this.right - 4, this.top + 4))
        treasurePos = level.pointToCell(new Point(this.right - 3, this.top + 3))
        break
      case 2:
        fillCells(level, this.left + 3, this.top + 3, 6, 6, Terrain.WALL)
        fillCells(level, this.left + 4, this.top + 4, 4, 4, Terrain.EMPTY_SP)
        fillCells(level, this.left + 5, this.top + 3, 2, 1, Terrain.EMPTY_SP)
        fillCells(level, this.left + 3, this.top + 5, 1, 2, Terrain.EMPTY_SP)
        enemyPos = level.pointToCell(new Point(this.right - 4, this.bottom - 4))
        treasurePos = level.pointToCell(new Point(this.right - 3, this.bottom - 3))
        break
      default:
        fillCells(level, this.left + 2, this.top + 3, 6, 6, Terrain.WALL)
        fillCells(level, this.left + 3, this.top + 4, 4, 4, Terrain.EMPTY_SP)
        fillCells(level, this.left + 4, this.top + 3, 2, 1, Terrain.EMPTY_SP)
        fillCells(level, this.left + 7, this.top + 5, 1, 2, Terrain.EMPTY_SP)
        enemyPos = level.pointToCell(new Point(this.left + 4, this.bottom - 4))
        treasurePos = level.pointToCell(new Point(this.left + 3, this.bottom - 3))
        break
    }
    // no T1 mobs, only T2+
    const typeId = drawRoomMob(level, id => !VAULT_T1_MOBS.includes(id))
    dropChest(level, treasurePos, vaultMobTier(typeId) === 1 ? 2 : vaultMobTier(typeId))
    regularDoors(this)
    level.addMob(typeId, enemyPos, 'vault-room')
  }

  override canPlaceItem(p: Point, level: LevelContext): boolean {
    const center = this.center()
    if (Math.abs(center.x - p.x) <= 2) return false
    if (Math.abs(center.y - p.y) <= 2) return false
    return super.canPlaceItem(p, level)
  }
}

// ---------------------------------------------------------------------------
// VaultEntranceRoom
// ---------------------------------------------------------------------------

/** `VaultEntranceRoom`: 3x3 quest entrance, two vault beacons and a branch transition. */
export class VaultEntranceRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY)
    const center = this.center()
    for (const [x, y] of [[center.x - 3, center.y - 3], [center.x + 3, center.y - 3], [center.x - 3, center.y + 3], [center.x + 3, center.y + 3]] as const) {
      level.map[level.pointToCell(new Point(x, y))] = Terrain.WALL
    }
    for (const door of this.connected.values()) {
      if (!door) continue
      door.setType(DOOR_TYPES.REGULAR)
      Painter.drawInside(level, this, door, 3, Terrain.EMPTY)
    }
    for (const [x, y] of [[center.x - 2, center.y - 2], [center.x + 2, center.y - 2], [center.x - 2, center.y + 2], [center.x + 2, center.y + 2]] as const) {
      level.map[level.pointToCell(new Point(x, y))] = Terrain.REGION_DECO
    }
    fillCells(level, this.left + 2, this.top + 4, 7, 3, Terrain.CUSTOM_DECO_EMPTY)
    fillCells(level, this.left + 4, this.top + 2, 3, 7, Terrain.CUSTOM_DECO_EMPTY)
    level.customTiles.push({ kind: 'vault-carpet', left: this.left + 2, top: this.top + 4, width: 7, height: 3 })
    level.customTiles.push({ kind: 'vault-carpet', left: this.left + 4, top: this.top + 2, width: 3, height: 7 })
    level.customTiles.push({ kind: 'vault-quest-entrance', left: center.x - 1, top: center.y - 1, width: 3, height: 3 })
    level.customTerrain.push({ kind: 'vault-wall-banners', left: this.left + 2, top: this.top + 1, width: 7, height: 3 })

    const candidates = [
      new Point(this.left + 2, center.y), new Point(this.right - 2, center.y),
      new Point(center.x, this.top + 2), new Point(center.x, this.bottom - 2),
    ]
    let furthest = candidates[0]!
    let furthestDistance = -1
    for (const candidate of candidates) {
      let distance = 0
      for (const door of this.connected.values()) if (door) distance += Math.hypot(candidate.x - door.x, candidate.y - door.y)
      if (distance > furthestDistance) { furthest = candidate; furthestDistance = distance }
    }
    const offset = furthest.x === center.x ? 1 : level.width
    const random = vaultRandom()
    const dark = (level.challengesMask & CHALLENGE_BITS.DARKNESS) !== 0
    const cell = level.pointToCell(furthest)
    const beacon = (target: number): void => { level.drop(ITEM_IDS.vaultBeacon, target, 1, 'vault-room') }
    const torch = (target: number): void => { if (dark) level.drop(ITEM_IDS.torch, target, 1, 'vault-room') }
    switch (random.Int(3)) {
      case 0:
        torch(cell)
        beacon(cell - offset)
        beacon(cell + offset)
        break
      case 1:
        beacon(cell - offset)
        torch(cell)
        beacon(cell + offset)
        break
      default:
        beacon(cell - offset)
        beacon(cell)
        torch(cell + offset)
        break
    }
    const entrance = level.pointToCell(center)
    level.addTransition(entrance, 'branch-entrance')
  }

  override isEntrance(): boolean { return true }

  override canConnectPoint(p: Point): boolean {
    return (p.x > this.left + 1 && p.x < this.right - 1) || (p.y > this.top + 1 && p.y < this.bottom - 1)
  }
}

// ---------------------------------------------------------------------------
// Mirror reward + VaultTokensRoom
// ---------------------------------------------------------------------------

type VaultMirrorReward = NonNullable<MobState['vaultMirrorReward']>

/** `Armor.Glyph.random()` restricted to the ported runtime glyphs. */
function randomSupportedGlyph(random: { chances(weights: readonly number[]): number; Int(bound: number): number }): string {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const tier = random.chances([50, 40, 10])
    const pool = tier === 0 ? GLYPH_AFFIX_POOL.common : tier === 1 ? GLYPH_AFFIX_POOL.uncommon : GLYPH_AFFIX_POOL.rare
    const affix = pool[random.Int(pool.length)]!
    if (affix.runtimeId) return affix.runtimeId
  }
  throw new Error('no supported armor glyph drawn')
}

/** `Weapon.Enchantment.random()` restricted to the ported runtime enchantments. */
function randomSupportedEnchant(random: { chances(weights: readonly number[]): number; Int(bound: number): number }): string {
  const ctx = { random, emit: () => {} }
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const enchant = randomWeaponEnchantment(ctx as never, true)
    if (enchant) return enchant
  }
  throw new Error('no supported weapon enchantment drawn')
}

/**
 * `VaultMirror.createReward(heroClass)` inside `Random.pushGenerator(Random.Long())`.
 * The reward itself is materialized by the engine on interact; the descriptor
 * carries the level/charges/affix exactly like upstream's item fields.
 */
function createVaultMirrorReward(random: ReturnType<typeof currentGenerationRandom>, heroClass: HeroClass): VaultMirrorReward {
  const generator = random as unknown as { Long(): bigint; pushGenerator(seed: bigint): void; popGenerator(): boolean }
  generator.pushGenerator(generator.Long())
  try {
    switch (heroClass) {
      case 'warrior': return { typeId: 'item:broken-seal', level: 1, glyph: randomSupportedGlyph(random) }
      case 'mage': return { typeId: 'item:mages-staff', level: 3, enchantment: randomSupportedEnchant(random) }
      case 'rogue': return { typeId: 'item:cloak-of-shadows', level: 8, charges: 8 }
      case 'huntress': return { typeId: 'item:spirit-bow', level: 0, enchantment: randomSupportedEnchant(random) }
      case 'duelist': return { typeId: 'item:greatsword', level: 3, enchantment: randomSupportedEnchant(random) }
      case 'cleric': return { typeId: 'item:holy-tome', level: 8, charges: 8 }
    }
  } finally {
    generator.popGenerator()
  }
}

/** `VaultTokensRoom`: diamond hall, token door, class-reward mirror and one T2+ patrol. */
export class VaultTokensRoom extends VaultLongRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    const center = this.center()
    const width = level.width
    if (this.wide()) {
      let leftDoor = 0
      let rightDoor = 0
      for (const door of this.connected.values()) {
        if (!door) continue
        if (door.x < center.x) {
          leftDoor = 1
          fillCells(level, this.left + 1, this.top + 1, Math.trunc((this.width() - 2) / 2), this.height() - 2, Terrain.EMPTY)
        } else {
          rightDoor = 1
          fillCells(level, center.x + 1, this.top + 1, Math.trunc((this.width() - 2) / 2), this.height() - 2, Terrain.EMPTY)
        }
      }
      Painter.fillDiamond(level, this.left + 3, this.top + 1, 9, 9, Terrain.WALL)
      Painter.fillDiamond(level, this.left + 9, this.top + 1, 9, 9, Terrain.WALL)
      Painter.fillDiamond(level, this.left + 5, this.top + 1, 9, 9, Terrain.EMPTY_SP)
      Painter.fillDiamond(level, this.left + 7, this.top + 1, 9, 9, Terrain.EMPTY_SP)
      fillCells(level, this.left + 4 - leftDoor, center.y, 13 + leftDoor + rightDoor, 1, Terrain.EMPTY)
      fillCells(level, this.left + 4, center.y, 13, 1, Terrain.EMPTY_SP)
    } else {
      let topDoor = 0
      let bottomDoor = 0
      for (const door of this.connected.values()) {
        if (!door) continue
        if (door.y < center.y) {
          topDoor = 1
          fillCells(level, this.left + 1, this.top + 1, this.width() - 2, Math.trunc((this.height() - 2) / 2), Terrain.EMPTY)
        } else {
          bottomDoor = 1
          fillCells(level, this.left + 1, center.y + 1, this.width() - 2, Math.trunc((this.height() - 2) / 2), Terrain.EMPTY)
        }
      }
      Painter.fillDiamond(level, this.left + 1, this.top + 3, 9, 9, Terrain.WALL)
      Painter.fillDiamond(level, this.left + 1, this.top + 9, 9, 9, Terrain.WALL)
      Painter.fillDiamond(level, this.left + 1, this.top + 5, 9, 9, Terrain.EMPTY_SP)
      Painter.fillDiamond(level, this.left + 1, this.top + 7, 9, 9, Terrain.EMPTY_SP)
      fillCells(level, center.x, this.top + 4 - topDoor, 1, 13 + topDoor + bottomDoor, Terrain.EMPTY)
      fillCells(level, center.x, this.top + 4, 1, 13, Terrain.EMPTY_SP)
    }
    Painter.fillDiamond(level, center.x - 3, center.y - 3, 7, 7, Terrain.WALL)
    fillCells(level, center.x - 1, center.y - 1, 3, 3, Terrain.EMPTY_SP)
    fillCells(level, center.x - 2, center.y, 5, 1, Terrain.EMPTY_SP)
    fillCells(level, center.x, center.y - 1, 1, 5, Terrain.EMPTY_SP)
    level.map[level.pointToCell(new Point(center.x - 1, center.y - 1))] = Terrain.REGION_DECO_ALT
    level.map[level.pointToCell(new Point(center.x + 1, center.y - 1))] = Terrain.REGION_DECO_ALT
    level.customTiles.push({ kind: 'vault-mirror-carpet', left: center.x - 1, top: center.y - 1, width: 3, height: 3 })

    const doorCell = center.x + (center.y + 3) * width
    level.map[doorCell] = Terrain.LOCKED_DOOR
    level.addMob(MOB_IDS.vaultTokenDoor, doorCell, 'vault-room')
    level.customTiles.push({ kind: 'vault-token-door-floor', left: center.x, top: center.y + 3, width: 1, height: 1 })
    const mirrorCell = center.x + (center.y - 1) * width
    level.addMob(MOB_IDS.vaultMirror, mirrorCell, 'vault-room', undefined, {
      vaultMirrorReward: createVaultMirrorReward(vaultRandom(), level.heroClass),
    })

    const random = vaultRandom()
    if (random.Int(2) === 0) {
      dropChest(level, center.x - 2 + center.y * width, 3)
      const consumable = drawConsumable(level, 3)
      level.drop(consumable, center.x + 2 + center.y * width, 1, 'vault-room')
    } else {
      dropChest(level, center.x + 2 + center.y * width, 3)
      const consumable = drawConsumable(level, 3)
      level.drop(consumable, center.x - 2 + center.y * width, 1, 'vault-room')
    }

    const typeId = drawRoomMob(level, id => !LARGE_VAULT_MOBS.has(id))
    const patrol = random.Int(2) === 0
      ? [level.pointToCell(new Point(center.x - 4, center.y)), level.pointToCell(new Point(center.x, center.y - 4)), level.pointToCell(new Point(center.x + 4, center.y)), level.pointToCell(new Point(center.x, center.y + 4))]
      : [level.pointToCell(new Point(center.x - 4, center.y)), level.pointToCell(new Point(center.x, center.y - 4)), level.pointToCell(new Point(center.x + 4, center.y)), level.pointToCell(new Point(center.x, center.y + 4))]
    const index = random.Int(4)
    spawnWandering(level, typeId, patrol[index]!, patrol, index)
  }

  override canConnectPoint(p: Point): boolean {
    if (!super.canConnectPoint(p)) return false
    return this.wide() ? p.x < this.left + 5 || p.x > this.right - 5 : p.y < this.top + 5 || p.y > this.bottom - 5
  }

  override canConnect(other: VaultRoom): boolean {
    if (other.isEntrance()) return false
    for (const first of other.connected.keys()) {
      if (first.isEntrance()) return false
      for (const second of first.connected.keys()) if (second.isEntrance()) return false
    }
    return super.canConnect(other)
  }

  override canPlaceItem(p: Point, level: LevelContext): boolean {
    return super.canPlaceItem(p, level) && level.map[level.pointToCell(p)] !== Terrain.EMPTY_SP
  }

  override canPlaceCharacter(p: Point, level: LevelContext): boolean {
    return super.canPlaceCharacter(p, level) && level.map[level.pointToCell(p)] !== Terrain.EMPTY_SP
  }
}

// ---------------------------------------------------------------------------
// VaultTreasureRoom family (the four without laser/flame actors)
// ---------------------------------------------------------------------------

/** `VaultTreasureRoom`: one connection, cached entrance, no random items/chars. */
export abstract class VaultTreasureRoom extends VaultRoom {
  private entranceDoor: Door | null | undefined

  entrance(): Door | null {
    if (this.entranceDoor === undefined) {
      const first = this.connected.values().next()
      this.entranceDoor = first.done ? null : (first.value ?? null)
    }
    return this.entranceDoor
  }

  override maxConnections(): number { return 1 }
  override canPlaceItem(): boolean { return false }
  override canPlaceCharacter(): boolean { return false }
}

const clamp = (min: number, value: number, max: number): number => Math.max(min, Math.min(value, max))

/** Random `NEIGHBOURS8`/`NEIGHBOURS4` cell that avoids walls (and one extra cell). */
function randomNeighbour(level: LevelContext, cell: number, diagonals: boolean, avoid?: number): number {
  const offsets = diagonals ? neighbours8(level.width) : [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([x, y]) => x! + y! * level.width)
  const random = vaultRandom()
  for (let attempt = 0; attempt < 1000; attempt++) {
    const target = cell + offsets[random.Int(offsets.length)]!
    if (level.map[target] === Terrain.WALL) continue
    if (avoid !== undefined && target === avoid) continue
    return target
  }
  throw new Error('vault treasure room has no free neighbour')
}

function drawConsumable(level: LevelContext, tier: number): ContentId {
  return createVaultConsumable(lootState(level), tier, vaultRandom()).typeId
}

/** `VaultSingleEnemyTreasureRoom`: ellipse room, one T2 enemy and two T2 drops. */
export class VaultSingleEnemyTreasureRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    Painter.fillEllipseRectInset(level, this, 3, Terrain.EMPTY)
    const entrance = this.entrance()
    if (!entrance) return
    Painter.drawInside(level, this, entrance, 3, Terrain.EMPTY)

    const random = vaultRandom()
    const typeId = VAULT_T2_MOBS[random.Int(VAULT_T2_MOBS.length)]!
    const center = level.pointToCell(this.center())
    level.addMob(typeId, center, 'vault-room')

    let treasurePos: number
    if (entrance.x === this.left) { treasurePos = center + 2; }
    else if (entrance.y === this.top) { treasurePos = center + 2 * level.width; }
    else if (entrance.x === this.right) { treasurePos = center - 2; }
    else { treasurePos = center - 2 * level.width; }
    dropChest(level, treasurePos, 2)
    // Source order: create the consumable, then draw its neighbour cell.
    const consumable = drawConsumable(level, 2)
    level.drop(consumable, randomNeighbour(level, treasurePos, false, center), 1, 'vault-room')
    entrance.setType(DOOR_TYPES.REGULAR)
  }

  override canPlaceGrass(): boolean { return false }

  override canConnectPoint(p: Point): boolean {
    const center = this.center()
    return (Math.abs(center.x - p.x) <= 2 || Math.abs(center.y - p.y) <= 2) && super.canConnectPoint(p)
  }
}

/** `VaultMultipleEnemyTreasureRoom`: three token-less ghouls around a T3 chest. */
export class VaultMultipleEnemyTreasureRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    const entrance = this.entrance()
    if (!entrance) return
    entrance.setType(DOOR_TYPES.REGULAR)
    const center = this.center()
    let treasurePos: number
    const ghoul = (cell: number): void => { level.addMob(MOB_IDS.vaultGhoul, cell, 'vault-room', undefined, { maxLevel: 0 }) }
    if (entrance.x === this.left || entrance.x === this.right) {
      const areaTop = clamp(this.top + 1, entrance.y - 2, this.bottom - 5)
      fillCells(level, this.left + 1, areaTop + 1, 9, 3, Terrain.EMPTY_SP)
      fillCells(level, this.left + 4, areaTop, 3, 5, Terrain.EMPTY_SP)
      ghoul(center.x + areaTop * level.width)
      ghoul(center.x + (areaTop + 4) * level.width)
      if (entrance.x === this.left) {
        ghoul(center.x + 1 + (areaTop + 2) * level.width)
        treasurePos = center.x + 3 + (areaTop + 2) * level.width
      } else {
        ghoul(center.x - 1 + (areaTop + 2) * level.width)
        treasurePos = center.x - 3 + (areaTop + 2) * level.width
      }
    } else {
      const areaLeft = clamp(this.left + 1, entrance.x - 2, this.right - 5)
      fillCells(level, areaLeft + 1, this.top + 1, 3, 9, Terrain.EMPTY_SP)
      fillCells(level, areaLeft, this.top + 4, 5, 3, Terrain.EMPTY_SP)
      ghoul(areaLeft + center.y * level.width)
      ghoul(areaLeft + 4 + center.y * level.width)
      if (entrance.y === this.top) {
        ghoul(areaLeft + 2 + (center.y + 1) * level.width)
        treasurePos = areaLeft + 2 + (center.y + 3) * level.width
      } else {
        ghoul(areaLeft + 2 + (center.y - 1) * level.width)
        treasurePos = areaLeft + 2 + (center.y - 3) * level.width
      }
    }
    level.map[treasurePos] = Terrain.PEDESTAL
    dropChest(level, treasurePos, 3)
    const consumable = drawConsumable(level, 3)
    level.drop(consumable, randomNeighbour(level, treasurePos, true), 1, 'vault-room')
  }

  override canConnectPoint(p: Point): boolean {
    const center = this.center()
    return (Math.abs(center.x - p.x) <= 3 || Math.abs(center.y - p.y) <= 3) && super.canConnectPoint(p)
  }
}

/** `VaultBookcaseTreasureRoom`: bookshelf block, equipment + solve/consumable + token. */
export class VaultBookcaseTreasureRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    const entrance = this.entrance()
    if (!entrance) return
    entrance.setType(DOOR_TYPES.REGULAR)
    let firstItem: number
    let secondItem: number
    if (entrance.x === this.left || entrance.x === this.right) {
      const bookTop = clamp(this.top + 1, entrance.y - 2, this.bottom - 5)
      fillCells(level, this.left + 1, bookTop, 9, 5, Terrain.BOOKSHELF)
      fillCells(level, this.left + 2, bookTop + 1, 3, 3, Terrain.EMPTY_SP)
      fillCells(level, this.left + 6, bookTop + 1, 3, 3, Terrain.EMPTY_SP)
      if (entrance.x === this.left) {
        firstItem = (this.left + 3) + level.width * (bookTop + 2)
        secondItem = (this.right - 3) + level.width * (bookTop + 2)
      } else {
        firstItem = (this.right - 3) + level.width * (bookTop + 2)
        secondItem = (this.left + 3) + level.width * (bookTop + 2)
      }
    } else {
      const bookLeft = clamp(this.left + 1, entrance.x - 2, this.right - 5)
      fillCells(level, bookLeft, this.top + 1, 5, 9, Terrain.BOOKSHELF)
      fillCells(level, bookLeft + 1, this.top + 2, 3, 3, Terrain.EMPTY_SP)
      fillCells(level, bookLeft + 1, this.top + 6, 3, 3, Terrain.EMPTY_SP)
      if (entrance.y === this.top) {
        firstItem = (bookLeft + 2) + level.width * (this.top + 3)
        secondItem = (bookLeft + 2) + level.width * (this.bottom - 3)
      } else {
        firstItem = (bookLeft + 2) + level.width * (this.bottom - 3)
        secondItem = (bookLeft + 2) + level.width * (this.top + 3)
      }
    }
    level.map[firstItem] = Terrain.PEDESTAL
    level.map[secondItem] = Terrain.PEDESTAL
    // `Level.findPrizeItem()`: no quest prize items are registered in the port.
    dropChest(level, secondItem, 2)
    const solve = findVaultT3SolveItem(vaultRandom())
    if (!solve) {
      const consumable = drawConsumable(level, 2)
      level.drop(consumable, secondItem + neighbours8(level.width)[vaultRandom().Int(8)]!, 1, 'vault-room')
    } else {
      level.drop(solve.typeId, secondItem + neighbours8(level.width)[vaultRandom().Int(8)]!, 1, 'vault-room')
    }
    level.drop(ITEM_IDS.dwarfToken, secondItem + neighbours8(level.width)[vaultRandom().Int(8)]!, 1, 'vault-room')
    level.addItemToSpawn(ITEM_IDS.potionOfLiquidFlame, 1, 'vault-room')
    Painter.drawInside(level, this, entrance, 2, Terrain.EMPTY_SP)
  }
}

/** `VaultManyScansRoom`: eight scanning sentries around a central T3 cache. */
export class VaultManyScansRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)
    const width = level.width
    const center = this.center()
    const corners = [
      this.left + 1 + width * (this.top + 1), center.x + width * (this.top + 1), this.right - 1 + width * (this.top + 1),
      this.left + 1 + width * center.y, this.right - 1 + width * center.y,
      this.left + 1 + width * (this.bottom - 1), center.x + width * (this.bottom - 1), this.right - 1 + width * (this.bottom - 1),
    ]
    const entrance = this.entrance()
    if (!entrance) return
    entrance.setType(DOOR_TYPES.REGULAR)
    const entranceCell = level.pointToCell(entrance)
    const centerCell = level.pointToCell(center)
    for (const cell of corners) {
      if (Math.hypot((cell % width) - (entranceCell % width), Math.floor(cell / width) - Math.floor(entranceCell / width)) < 2) continue
      level.addMob(MOB_IDS.vaultSentry, cell, 'vault-room', undefined, {
        vaultSentry: { scanDirs: [[centerCell]], scanLength: 7, scanWidth: 70, afterScanCooldown: 1, curCooldown: 1 },
      })
    }
    level.map[centerCell] = Terrain.PEDESTAL
    dropChest(level, centerCell, 3)
    const consumable = drawConsumable(level, 3)
    level.drop(consumable, centerCell + neighbours8(width)[vaultRandom().Int(8)]!, 1, 'vault-room')
    level.drop(ITEM_IDS.dwarfToken, centerCell + neighbours8(width)[vaultRandom().Int(8)]!, 1, 'vault-room')
    level.addItemToSpawn(ITEM_IDS.potionOfInvisibility, 1, 'vault-room')
  }
}

/** `VaultCircleScanTreasureRoom`: ring corridor, 16-direction center sentry, treasure nook. */
export class VaultCircleScanTreasureRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY)
    fillCells(level, this.left + 4, this.top + 1, this.width() - 8, this.height() - 2, Terrain.EMPTY)
    fillCells(level, this.left + 1, this.top + 4, this.width() - 2, this.height() - 8, Terrain.EMPTY)
    const entrance = this.entrance()
    if (!entrance) return
    entrance.setType(DOOR_TYPES.REGULAR)
    Painter.drawInside(level, this, entrance, 3, Terrain.EMPTY)
    const center = this.center()
    level.map[level.pointToCell(center)] = Terrain.PEDESTAL

    let clockwise = true
    let treasure: Rect
    const set = (x: number, y: number, terrain: number): void => { level.map[level.pointToCell(new Point(x, y))] = terrain }
    if (entrance.x === this.left) {
      set(center.x + 2, center.y, Terrain.WALL)
      set(center.x + 1, center.y, Terrain.STATUE)
      set(center.x - 1, center.y, Terrain.STATUE)
      treasure = new Rect(this.left + 1, center.y - 1, center.x - 2, center.y + 1)
      fillCells(level, treasure.left, treasure.top, treasure.width() + 1, treasure.height() + 1, Terrain.WALL)
      treasure.right--
      if (entrance.y < center.y) { clockwise = false; treasure.top++ } else treasure.bottom--
    } else if (entrance.y === this.top) {
      set(center.x, center.y + 2, Terrain.WALL)
      set(center.x, center.y + 1, Terrain.STATUE)
      set(center.x, center.y - 1, Terrain.STATUE)
      treasure = new Rect(center.x - 1, this.top + 1, center.x + 1, this.top + 3)
      fillCells(level, treasure.left, treasure.top, treasure.width() + 1, treasure.height() + 1, Terrain.WALL)
      treasure.bottom--
      if (entrance.x < center.x) treasure.left++; else { clockwise = false; treasure.right-- }
    } else if (entrance.x === this.right) {
      set(center.x - 2, center.y, Terrain.WALL)
      set(center.x - 1, center.y, Terrain.STATUE)
      set(center.x + 1, center.y, Terrain.STATUE)
      treasure = new Rect(this.right - 3, center.y - 1, this.right - 1, center.y + 1)
      fillCells(level, treasure.left, treasure.top, treasure.width() + 1, treasure.height() + 1, Terrain.WALL)
      treasure.left++
      if (entrance.y < center.y) treasure.top++; else { clockwise = false; treasure.bottom-- }
    } else {
      set(center.x, center.y - 2, Terrain.WALL)
      set(center.x, center.y - 1, Terrain.STATUE)
      set(center.x, center.y + 1, Terrain.STATUE)
      treasure = new Rect(center.x - 1, this.bottom - 3, center.x + 1, this.bottom - 1)
      fillCells(level, treasure.left, treasure.top, treasure.width() + 1, treasure.height() + 1, Terrain.WALL)
      treasure.top++
      if (entrance.x < center.x) { clockwise = false; treasure.left++ } else treasure.right--
    }
    fillCells(level, treasure.left, treasure.top, treasure.width() + 1, treasure.height() + 1, Terrain.EMPTY_SP)

    const width = level.width
    const cell = level.pointToCell(center)
    let scanDirs: number[][] = [
      [cell - 2], [cell - 2 - width], [cell - 2 - 2 * width], [cell - 1 - 2 * width],
      [cell - 2 * width], [cell + 1 - 2 * width], [cell + 2 - 2 * width], [cell + 2 - width],
      [cell + 2], [cell + 2 + width], [cell + 2 + 2 * width], [cell + 1 + 2 * width],
      [cell + 2 * width], [cell - 1 + 2 * width], [cell - 2 + 2 * width], [cell - 2 + width],
    ]
    if (!clockwise) scanDirs = [...scanDirs].reverse()
    level.addMob(MOB_IDS.vaultSentry, cell, 'vault-room', undefined, {
      vaultSentry: { scanDirs, scanLength: 4.49, scanWidth: 45, afterScanCooldown: 1, curCooldown: 1 },
    })

    const random = vaultRandom()
    const points = treasure.getPoints()
    const treasurePos = level.pointToCell(points[random.Int(points.length)]!)
    dropChest(level, treasurePos, 1)
    const solve = findVaultT2SolveItem(vaultRandom())
    const consumable = solve ? solve.typeId : drawConsumable(level, 1)
    let consumablePos: number
    do { consumablePos = level.pointToCell(points[random.Int(points.length)]!) } while (level.itemCells.has(consumablePos))
    level.drop(consumable, consumablePos, 1, 'vault-room')
    let tokenPos: number
    do { tokenPos = level.pointToCell(points[random.Int(points.length)]!) } while (level.itemCells.has(tokenPos))
    level.drop(ITEM_IDS.dwarfToken, tokenPos, 1, 'vault-room')
  }

  override canPlaceGrass(): boolean { return false }

  override canConnectPoint(p: Point): boolean {
    const center = this.center()
    return Math.abs(center.x - p.x) > 1 && Math.abs(center.y - p.y) > 1 && super.canConnectPoint(p)
  }
}

/** Shared `VaultLaserTreasureRoom`/`VaultHardLaserTreasureRoom` paint. */
function paintLaserTreasure(room: VaultTreasureRoom, level: LevelContext, hard: boolean): void {
  fillRect(level, room, Terrain.WALL)
  const entrance = room.entrance()
  if (!entrance) return
  entrance.setType(DOOR_TYPES.REGULAR)
  let itemPlace: Rect
  const width = level.width
  const spawnLaser = (pos: number, dirs: readonly number[], curCooldown: number, afterShotCooldown: number, shotsAfterCooldown: number): void => {
    level.map[pos] = Terrain.PEDESTAL
    level.addMob(MOB_IDS.vaultLaser, pos, 'vault-room', undefined, {
      vaultLaser: { dirs, curCooldown, afterShotCooldown, shotsAfterCooldown, giveWarning: false },
    })
  }
  if (entrance.x === room.left || entrance.x === room.right) {
    const areaTop = clamp(room.top + (hard ? 1 : 2), entrance.y - 2, room.bottom - (hard ? 5 : 6))
    fillCells(level, room.left + 1, areaTop, 9, 5, hard ? Terrain.EMPTY_SP : Terrain.EMPTY)
    // Hard lasers sit on the inner edge; normal lasers sit one row outside the arena.
    const firstRow = hard ? areaTop : areaTop - 1
    const firstTarget = hard ? areaTop + 1 : areaTop
    const secondRow = hard ? areaTop + 4 : areaTop + 5
    const secondTarget = hard ? areaTop + 3 : areaTop + 4
    if (entrance.x === room.left) {
      itemPlace = new Rect(room.right - 1, areaTop, room.right - 1, areaTop + 4)
      for (let x = room.right - 2; x > room.left + 1; x--) {
        spawnLaser(x + width * firstRow, [x + width * firstTarget], room.right - x, hard ? 2 : 3, hard ? 6 : 1)
        spawnLaser(x + width * secondRow, [x + width * secondTarget], MAX_LASER_COOLDOWN, MAX_LASER_COOLDOWN, hard ? 0 : 1)
      }
    } else {
      itemPlace = new Rect(room.left + 1, areaTop, room.left + 1, areaTop + 4)
      for (let x = room.left + 2; x < room.right - 1; x++) {
        spawnLaser(x + width * firstRow, [x + width * firstTarget], x - room.left, hard ? 2 : 3, hard ? 6 : 1)
        spawnLaser(x + width * secondRow, [x + width * secondTarget], MAX_LASER_COOLDOWN, MAX_LASER_COOLDOWN, hard ? 0 : 1)
      }
    }
  } else {
    const areaLeft = clamp(room.left + (hard ? 1 : 2), entrance.x - 2, room.right - (hard ? 5 : 6))
    fillCells(level, areaLeft, room.top + 1, 5, 9, hard ? Terrain.EMPTY_SP : Terrain.EMPTY)
    const firstCol = hard ? areaLeft : areaLeft - 1
    const firstTargetCol = hard ? areaLeft + 1 : areaLeft
    const secondCol = hard ? areaLeft + 4 : areaLeft + 5
    const secondTargetCol = hard ? areaLeft + 3 : areaLeft + 4
    if (entrance.y === room.top) {
      itemPlace = new Rect(areaLeft, room.bottom - 1, areaLeft + 4, room.bottom - 1)
      for (let y = room.bottom - 2; y > room.top + 1; y--) {
        spawnLaser(firstCol + width * y, [firstTargetCol + width * y], room.bottom - y, hard ? 2 : 3, hard ? 6 : 1)
        spawnLaser(secondCol + width * y, [secondTargetCol + width * y], MAX_LASER_COOLDOWN, MAX_LASER_COOLDOWN, hard ? 0 : 1)
      }
    } else {
      itemPlace = new Rect(areaLeft, room.top + 1, areaLeft + 4, room.top + 1)
      for (let y = room.top + 2; y < room.bottom - 1; y++) {
        spawnLaser(firstCol + width * y, [firstTargetCol + width * y], y - room.top, hard ? 2 : 3, hard ? 6 : 1)
        spawnLaser(secondCol + width * y, [secondTargetCol + width * y], MAX_LASER_COOLDOWN, MAX_LASER_COOLDOWN, hard ? 0 : 1)
      }
    }
  }
  if (!hard) Painter.drawInside(level, room, entrance, 1, Terrain.EMPTY)
  fillCells(level, itemPlace.left, itemPlace.top, itemPlace.width() + 1, itemPlace.height() + 1, Terrain.EMPTY_SP)

  const random = vaultRandom()
  const points = itemPlace.getPoints()
  let treasurePos = level.pointToCell(points[random.Int(points.length)]!)
  dropChest(level, treasurePos, hard ? 3 : 1)
  const solve = hard ? null : findVaultT2SolveItem(vaultRandom())
  const consumable = solve ? solve.typeId : drawConsumable(level, hard ? 3 : 1)
  do { treasurePos = level.pointToCell(points[random.Int(points.length)]!) } while (level.itemCells.has(treasurePos))
  level.drop(consumable, treasurePos, 1, 'vault-room')
  do { treasurePos = level.pointToCell(points[random.Int(points.length)]!) } while (level.itemCells.has(treasurePos))
  level.drop(ITEM_IDS.dwarfToken, treasurePos, 1, 'vault-room')
  if (hard) level.addItemToSpawn(ITEM_IDS.stoneOfBlink, 1, 'vault-room')
}

const MAX_LASER_COOLDOWN = 2147483647

export class VaultLaserTreasureRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void { paintLaserTreasure(this, level, false) }
}

export class VaultHardLaserTreasureRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void { paintLaserTreasure(this, level, true) }
}

/** `VaultLevel.VaultFlameTrap.setupTrap`: decorative trap + hazard timers. */
function setupVaultFlameTrap(level: LevelContext, cell: number, initialCooldown: number, afterTriggerCooldown: number, triggers: number): void {
  level.map[cell] = Terrain.INACTIVE_TRAP
  level.addVaultFlameTrap(cell, initialCooldown, afterTriggerCooldown, triggers)
}

/** `VaultFlamePathRoom`: three flame lanes sweeping around a center treasure strip. */
export class VaultFlamePathRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    const entrance = this.entrance()
    if (!entrance) return
    entrance.setType(DOOR_TYPES.REGULAR)
    const center = this.center()
    const leftSide = new Rect(this.left + 1, this.top + 1, this.left + 3, this.bottom - 1)
    const topSide = new Rect(this.left + 1, this.top + 1, this.right - 1, this.top + 3)
    const rightSide = new Rect(this.right - 3, this.top + 1, this.right - 1, this.bottom - 1)
    const bottomSide = new Rect(this.left + 1, this.bottom - 3, this.right - 1, this.bottom - 1)
    let treasure: Rect
    if (entrance.x === this.left) {
      if (entrance.y < center.y) {
        this.fillGroup(level, bottomSide, 'right')
        this.fillGroup(level, rightSide, 'up')
        this.fillGroup(level, topSide, 'left')
        level.map[(this.left + 1) + level.width * (this.top + 6)] = Terrain.EMPTY_SP
      } else {
        this.fillGroup(level, topSide, 'right')
        this.fillGroup(level, rightSide, 'down')
        this.fillGroup(level, bottomSide, 'left')
        level.map[(this.left + 1) + level.width * (this.top + 4)] = Terrain.EMPTY_SP
      }
      treasure = new Rect(this.left + 1, this.top + 5, this.left + 5, this.top + 5)
    } else if (entrance.y === this.top) {
      if (entrance.x < center.x) {
        this.fillGroup(level, rightSide, 'down')
        this.fillGroup(level, bottomSide, 'left')
        this.fillGroup(level, leftSide, 'up')
        level.map[(this.left + 6) + level.width * (this.top + 1)] = Terrain.EMPTY_SP
      } else {
        this.fillGroup(level, leftSide, 'down')
        this.fillGroup(level, bottomSide, 'right')
        this.fillGroup(level, rightSide, 'up')
        level.map[(this.left + 4) + level.width * (this.top + 1)] = Terrain.EMPTY_SP
      }
      treasure = new Rect(this.left + 5, this.top + 1, this.left + 5, this.top + 5)
    } else if (entrance.x === this.right) {
      if (entrance.y < center.y) {
        this.fillGroup(level, bottomSide, 'left')
        this.fillGroup(level, leftSide, 'up')
        this.fillGroup(level, topSide, 'right')
        level.map[(this.right - 1) + level.width * (this.top + 6)] = Terrain.EMPTY_SP
      } else {
        this.fillGroup(level, topSide, 'left')
        this.fillGroup(level, leftSide, 'down')
        this.fillGroup(level, bottomSide, 'right')
        level.map[(this.right - 1) + level.width * (this.top + 4)] = Terrain.EMPTY_SP
      }
      treasure = new Rect(this.right - 5, this.top + 5, this.right - 1, this.top + 5)
    } else {
      if (entrance.x < center.x) {
        this.fillGroup(level, rightSide, 'up')
        this.fillGroup(level, topSide, 'left')
        this.fillGroup(level, leftSide, 'down')
        level.map[(this.left + 6) + level.width * (this.bottom - 1)] = Terrain.EMPTY_SP
      } else {
        this.fillGroup(level, leftSide, 'up')
        this.fillGroup(level, topSide, 'right')
        this.fillGroup(level, rightSide, 'down')
        level.map[(this.left + 4) + level.width * (this.bottom - 1)] = Terrain.EMPTY_SP
      }
      treasure = new Rect(this.left + 5, this.bottom - 5, this.left + 5, this.bottom - 1)
    }
    fillCells(level, treasure.left, treasure.top, treasure.width() + 1, treasure.height() + 1, Terrain.EMPTY_SP)
    const random = vaultRandom()
    const points = treasure.getPoints()
    let treasurePos = level.pointToCell(points[random.Int(points.length)]!)
    dropChest(level, treasurePos, 1)
    const solve = findVaultT2SolveItem(vaultRandom())
    const consumable = solve ? solve.typeId : drawConsumable(level, 1)
    do { treasurePos = level.pointToCell(points[random.Int(points.length)]!) } while (level.itemCells.has(treasurePos))
    level.drop(consumable, treasurePos, 1, 'vault-room')
    do { treasurePos = level.pointToCell(points[random.Int(points.length)]!) } while (level.itemCells.has(treasurePos))
    level.drop(ITEM_IDS.dwarfToken, treasurePos, 1, 'vault-room')
  }

  /** `fillGroup`: one row/column of vents with the same Int(5) offset. */
  private fillGroup(level: LevelContext, space: Rect, dir: 'left' | 'up' | 'right' | 'down'): void {
    const random = vaultRandom()
    const priorOffsets = new Set<number>()
    const horizontal = dir === 'left' || dir === 'right'
    const groups = horizontal ? space.bottom - space.top + 1 : space.right - space.left + 1
    for (let group = 0; group < groups; group++) {
      let offset: number
      do { offset = random.Int(5) } while (priorOffsets.has(offset))
      priorOffsets.add(offset)
      let delay = 0
      const line = horizontal ? space.top + group : space.left + group
      const count = horizontal ? space.right - space.left + 1 : space.bottom - space.top + 1
      for (let step = 0; step < count; step++) {
        const along = dir === 'left' || dir === 'up' ? count - 1 - step : step
        const cell = horizontal ? (space.left + along) + level.width * line : line + level.width * (space.top + along)
        setupVaultFlameTrap(level, cell, delay + offset, 5, 2)
        delay++
      }
    }
  }

  override canConnectPoint(p: Point): boolean {
    const center = this.center()
    return Math.abs(center.x - p.x) > 1 && Math.abs(center.y - p.y) > 1 && super.canConnectPoint(p)
  }
}

/** `VaultFlamesTreasureRoom`: ellipse arena covered in self-rearming flame vents. */
export class VaultFlamesTreasureRoom extends VaultTreasureRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    Painter.fillEllipseRectInset(level, this, 2, Terrain.EMPTY)
    const center = this.center()
    const centerCell = level.pointToCell(center)
    const width = level.width
    const positions = [centerCell - 3 * width, centerCell + 3, centerCell + 3 * width, centerCell - 3, centerCell - 3 * width, centerCell + 3]
    const entrance = this.entrance()
    if (!entrance) return
    const index = entrance.x === this.left ? 1 : entrance.y === this.top ? 2 : entrance.x === this.right ? 3 : 4
    for (const offset of [-1, 0, 1]) level.map[positions[index + offset]!] = Terrain.PEDESTAL
    dropChest(level, positions[index]!, 2)
    for (let x = this.left + 2; x <= this.right - 2; x++) {
      for (let y = this.top + 2; y <= this.bottom - 2; y++) {
        const cell = x + width * y
        if (level.map[cell] === Terrain.EMPTY) setupVaultFlameTrap(level, cell, 1, 1, 1)
      }
    }
    Painter.drawInside(level, this, entrance, Math.abs(center.x - entrance.x) <= 1 || Math.abs(center.y - entrance.y) <= 1 ? 1 : 2, Terrain.EMPTY)
    const solve = findVaultT3SolveItem(vaultRandom())
    const consumable = solve ? solve.typeId : drawConsumable(level, 2)
    const random = vaultRandom()
    if (random.Int(2) === 0) {
      level.drop(consumable, positions[index - 1]!, 1, 'vault-room')
      level.drop(ITEM_IDS.dwarfToken, positions[index + 1]!, 1, 'vault-room')
    } else {
      level.drop(ITEM_IDS.dwarfToken, positions[index - 1]!, 1, 'vault-room')
      level.drop(consumable, positions[index + 1]!, 1, 'vault-room')
    }
    level.addItemToSpawn(ITEM_IDS.potionOfPurity, 1, 'vault-room')
    entrance.setType(DOOR_TYPES.REGULAR)
  }

  override canPlaceGrass(): boolean { return false }

  override canConnectPoint(p: Point): boolean {
    const center = this.center()
    return (Math.abs(center.x - p.x) <= 2 || Math.abs(center.y - p.y) <= 2) && super.canConnectPoint(p)
  }
}

export function createVaultTreasureRoom(kind: VaultTreasureRoomKind): VaultTreasureRoom {
  switch (kind) {
    case 'single-enemy-treasure': return new VaultSingleEnemyTreasureRoom()
    case 'multiple-enemy-treasure': return new VaultMultipleEnemyTreasureRoom()
    case 'bookcase-treasure': return new VaultBookcaseTreasureRoom()
    case 'many-scans': return new VaultManyScansRoom()
    case 'circle-scan': return new VaultCircleScanTreasureRoom()
    case 'laser-treasure': return new VaultLaserTreasureRoom()
    case 'hard-laser-treasure': return new VaultHardLaserTreasureRoom()
    case 'flame-path': return new VaultFlamePathRoom()
    case 'flames-treasure': return new VaultFlamesTreasureRoom()
    default: throw new Error(`Vault treasure room ${kind} is not ported`)
  }
}

// ---------------------------------------------------------------------------
// VaultFinalRoom
// ---------------------------------------------------------------------------

/**
 * `VaultFinalRoom`: 21×21 boss arena with a carpeted entry, seven pedestals
 * (center one holds the ImpStatue) and the locked boss door. The boss trigger,
 * reward-option drops and arena sealing are separate engine batches; the paint
 * still records the exact structural contract.
 */
export class VaultFinalRoom extends SpecialRoom {
  entryDoor = new Point()
  lockedDoor = new Point()

  override minWidth(): number { return 21 }
  override maxWidth(): number { return 21 }
  override minHeight(): number { return 21 }
  override maxHeight(): number { return 21 }
  override isExit(): boolean { return true }
  override canPlaceGrass(): boolean { return false }
  override canPlaceWater(): boolean { return false }
  override canPlaceItem(): boolean { return false }

  override canConnectPoint(p: Point): boolean {
    const center = this.center()
    return Math.abs(p.x - center.x) <= 5 || Math.abs(p.y - center.y) <= 5
  }

  override canConnect(other: Room): boolean {
    if (other.isEntrance()) return false
    for (const first of other.connected.keys()) {
      if (first.isEntrance()) return false
      for (const second of first.connected.keys()) {
        if (second.isEntrance()) return false
        for (const third of second.connected.keys()) if (third.isEntrance()) return false
      }
    }
    return super.canConnect(other)
  }

  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    Painter.fillEllipseRectInset(level, this, 5, Terrain.EMPTY_SP)
    const center = this.center()
    level.customTiles.push({ kind: 'vault-final-marker', left: center.x - 4, top: center.y - 4, width: 9, height: 9 })
    const entrance = this.entrance()
    if (!entrance) return
    entrance.setType(DOOR_TYPES.REGULAR)
    let entry: Rect
    let treasure: Rect
    if (entrance.x === this.left) {
      entry = new Rect(this.left + 1, this.top + 5, this.left + 3, this.bottom - 5)
      this.entryDoor = new Point(this.left + 4, center.y)
      treasure = new Rect(this.right - 3, this.top + 3, this.right - 1, this.bottom - 3)
      this.lockedDoor = new Point(this.right - 4, center.y)
    } else if (entrance.x === this.right) {
      treasure = new Rect(this.left + 1, this.top + 3, this.left + 3, this.bottom - 3)
      this.lockedDoor = new Point(this.left + 4, center.y)
      entry = new Rect(this.right - 3, this.top + 5, this.right - 1, this.bottom - 5)
      this.entryDoor = new Point(this.right - 4, center.y)
    } else if (entrance.y === this.top) {
      entry = new Rect(this.left + 5, this.top + 1, this.right - 5, this.top + 3)
      this.entryDoor = new Point(center.x, this.top + 4)
      treasure = new Rect(this.left + 3, this.bottom - 3, this.right - 3, this.bottom - 1)
      this.lockedDoor = new Point(center.x, this.bottom - 4)
    } else {
      treasure = new Rect(this.left + 3, this.top + 1, this.right - 3, this.top + 3)
      this.lockedDoor = new Point(center.x, this.top + 4)
      entry = new Rect(this.left + 5, this.bottom - 3, this.right - 5, this.bottom - 1)
      this.entryDoor = new Point(center.x, this.bottom - 4)
    }
    level.map[level.pointToCell(this.entryDoor)] = Terrain.DOOR
    level.map[level.pointToCell(this.lockedDoor)] = Terrain.LOCKED_DOOR
    level.vaultFinal = {
      entryDoor: level.pointToCell(this.entryDoor),
      lockedDoor: level.pointToCell(this.lockedDoor),
      bossCell: level.pointToCell(center),
    }
    fillCells(level, entry.left, entry.top, entry.width() + 1, entry.height() + 1, Terrain.CUSTOM_DECO_EMPTY)
    level.customTiles.push({ kind: 'vault-final-carpet', left: entry.left, top: entry.top, width: entry.width() + 1, height: entry.height() + 1 })

    const treasureSpots: number[] = []
    if (entry.width() > entry.height()) {
      for (const x of [entry.left + 1, entry.left + 3, entry.left + 7, entry.left + 9]) {
        level.map[level.pointToCell(new Point(x, entry.top + 1))] = Terrain.REGION_DECO
      }
      for (const x of [treasure.left + 1, treasure.left + 3, treasure.left + 5, treasure.left + 7, treasure.left + 9, treasure.left + 11, treasure.left + 13]) {
        treasureSpots.push(level.pointToCell(new Point(x, treasure.top + 1)))
      }
    } else {
      for (const y of [entry.top + 1, entry.top + 3, entry.top + 7, entry.top + 9]) {
        level.map[level.pointToCell(new Point(entry.left + 1, y))] = Terrain.REGION_DECO
      }
      for (const y of [treasure.top + 1, treasure.top + 3, treasure.top + 5, treasure.top + 7, treasure.top + 9, treasure.top + 11, treasure.top + 13]) {
        treasureSpots.push(level.pointToCell(new Point(treasure.left + 1, y)))
      }
    }
    fillCells(level, treasure.left, treasure.top, treasure.width() + 1, treasure.height() + 1, Terrain.EMPTY_SP)
    for (const cell of treasureSpots) level.map[cell] = Terrain.PEDESTAL
    // Always place the ImpStatue on the center pedestal (index 3).
    level.drop(ITEM_IDS.impStatue, treasureSpots[3]!, 1, 'vault-room')
    const random = vaultRandom()
    const remaining = treasureSpots.filter((_, index) => index !== 3)
    random.shuffle(remaining)
    for (const option of level.impRewardOptions ?? []) {
      const cell = remaining.shift()
      if (cell === undefined) break
      level.drop(option.typeId, cell, 1, 'vault-room', undefined, {
        level: option.level, cursed: option.cursed, identified: option.identified,
        ...(option.levelKnown === undefined ? {} : { levelKnown: option.levelKnown }),
        ...(option.charges === undefined ? {} : { charges: option.charges }),
        ...(option.enchantment === undefined ? {} : { enchantment: option.enchantment }),
        ...(option.glyph === undefined ? {} : { glyph: option.glyph }),
      })
    }
    level.customTiles.push({ kind: 'vault-final-treasure', left: treasure.left, top: treasure.top - 1, width: treasure.width() + 1, height: treasure.height() + 2 })
    level.customTiles.push({ kind: 'vault-final-door', left: this.entryDoor.x, top: this.entryDoor.y, width: 1, height: 1 })
    level.customTiles.push({ kind: 'vault-final-door', left: this.lockedDoor.x, top: this.lockedDoor.y, width: 1, height: 1 })
    level.customWalls.push({ kind: 'vault-final-door-overhang', left: this.entryDoor.x, top: this.entryDoor.y - 1, width: 1, height: 1 })
    level.customWalls.push({ kind: 'vault-final-door-overhang', left: this.lockedDoor.x, top: this.lockedDoor.y - 1, width: 1, height: 1 })
  }
}

// ---------------------------------------------------------------------------
// unsupported pattern rooms (need VaultLaser / VaultFlameTrap)
// ---------------------------------------------------------------------------// ---------------------------------------------------------------------------
// unsupported pattern rooms (need VaultLaser / VaultFlameTrap)
// ---------------------------------------------------------------------------

/** `VaultAlternatingFireRoom`: checkerboard of self-rearming flame vents. */
export class VaultAlternatingFireRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
    regularDoors(this)
    const center = this.center()
    const centerCell = level.pointToCell(center)
    level.map[centerCell] = Terrain.PEDESTAL
    dropChest(level, centerCell, 0)
    let alternate = false
    for (let x = this.left + 2; x <= this.right - 2; x++) {
      for (let y = this.top + 2; y <= this.bottom - 2; y++) {
        const cell = x + y * level.width
        if (level.map[cell] !== Terrain.PEDESTAL) setupVaultFlameTrap(level, cell, alternate ? 1 : 0, 2, 1)
        alternate = !alternate
      }
    }
  }

  override canPlaceItem(p: Point, level: LevelContext): boolean {
    return (super.canPlaceItem(p, level) && p.x === this.left + 1) || p.y === this.top + 1 || p.x === this.right - 1 || p.y === this.bottom - 1
  }

  override canPlaceCharacter(): boolean { return false }
}

/** `VaultLasersRoom`: perimeter lasers aimed across the room, random cooldowns. */
export class VaultLasersRoom extends VaultRoom {
  paint(level: LevelContext): void {
    fillRect(level, this, Terrain.WALL)
    fillCells(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY)
    for (const door of this.connected.values()) {
      if (!door) continue
      Painter.drawInside(level, this, door, 2, Terrain.EMPTY)
      door.setType(DOOR_TYPES.REGULAR)
    }
    const random = vaultRandom()
    const width = level.width
    for (let x = this.left + 2; x <= this.right - 2; x++) {
      if (level.map[x + (this.top + 1) * width] !== Terrain.WALL || level.map[x + (this.bottom - 1) * width] !== Terrain.WALL) continue
      if (random.Int(2) === 0) {
        const cell = x + width * (this.top + 1)
        level.map[cell] = Terrain.PEDESTAL
        addVaultLaser(level, cell, [cell + width], random)
      } else {
        const cell = x + width * (this.bottom - 1)
        level.map[cell] = Terrain.PEDESTAL
        addVaultLaser(level, cell, [cell - width], random)
      }
    }
    for (let y = this.top + 2; y <= this.bottom - 2; y++) {
      if (level.map[this.left + 1 + y * width] !== Terrain.WALL || level.map[this.right - 1 + y * width] !== Terrain.WALL) continue
      if (random.Int(2) === 0) {
        const cell = this.left + 1 + y * width
        level.map[cell] = Terrain.PEDESTAL
        addVaultLaser(level, cell, [cell + 1], random)
      } else {
        const cell = this.right - 1 + y * width
        level.map[cell] = Terrain.PEDESTAL
        addVaultLaser(level, cell, [cell - 1], random)
      }
    }
  }

  override canPlaceCharacter(): boolean { return false }
}

/** Shared laser spawn for VaultLasersRoom with `IntRange` draws in source order. */
function addVaultLaser(level: LevelContext, cell: number, dirs: readonly number[], random: { IntRange(min: number, max: number): number }): void {
  const afterShotCooldown = random.IntRange(7, 9)
  const curCooldown = random.IntRange(1, afterShotCooldown)
  level.addMob(MOB_IDS.vaultLaser, cell, 'vault-room', undefined, {
    vaultLaser: { dirs, curCooldown, afterShotCooldown, shotsAfterCooldown: 1, giveWarning: true },
  })
}
