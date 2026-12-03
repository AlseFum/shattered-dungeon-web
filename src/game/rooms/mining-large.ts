// Pinned: levels/rooms/quest/MineLargeRoom.java (pinned upstream commit).
// Normal CRYSTAL/GNOLL pure generation only. Deliberately not registered;
// Dormant FUNGI is outside this normal-quest generation slice.
import { Terrain } from '../terrain'
import { circle8, neighbours4, neighbours8 } from '../grid'
import { Point } from './geometry'
import { CaveRoom } from './standard-extra-a'
import { paintFillEllipseRectInset } from './painter'
import {
  DOOR_TYPES, LevelContext, SecretRoom, currentGenerationRandom,
  type GeneratedMobSpawn,
} from './room'
import type { MiningQuestType } from './mining'

/**
 * Generation-only link data: GeneratedMobSpawn has no partner/cooldown schema.
 * A future branch adapter must create both actors, inject the saved cooldown
 * without drawing again, then link their allocated IDs in both directions.
 * This descriptor is not yet consumed by bootstrap or persisted in a map.
 */
export type MiningLargeEncounter =
  | { readonly kind: 'crystal'; readonly guardian: GeneratedMobSpawn; readonly spriteVariant: 'blue' | 'green' | 'red' }
  | {
    readonly kind: 'gnoll'
    readonly sapper: GeneratedMobSpawn
    readonly guard: GeneratedMobSpawn
    readonly spawnPos: number
    readonly abilityCooldown: number
  }

/** Java Point.distance, including float arithmetic before sqrt. */
function pointDistance(a: Point, b: Point): number {
  const dx = Math.fround(a.x - b.x)
  const dy = Math.fround(a.y - b.y)
  return Math.fround(Math.sqrt(Math.fround(Math.fround(dx * dx) + Math.fround(dy * dy))))
}

/** Equivalent to the upstream recursive DFS, including its initially unmarked root. */
function internalCells(level: LevelContext, root: number): number[] {
  const offsets = neighbours4(level.width)
  const cells: number[] = []
  const found = new Set<number>()
  const stack = [{ cell: root, next: 0 }]
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]!
    if (frame.next === offsets.length) { stack.pop(); continue }
    const cell = frame.cell + offsets[frame.next++]!
    if (!found.has(cell) && level.map[cell] !== Terrain.MINE_CRYSTAL) {
      found.add(cell)
      cells.push(cell)
      stack.push({ cell, next: 0 })
    }
  }
  return cells
}

/** Complete normal MineLargeRoom paint; generated data is not a playable floor. */
export class MineLargeRoom extends CaveRoom {
  encounter: MiningLargeEncounter | undefined

  constructor(readonly questType: MiningQuestType) { super() }

  override sizeCatProbs(): readonly number[] { return [0, 1, 0] }
  override minWidth(): number { return 11 }
  override minHeight(): number { return 11 }
  protected override fill(): number { return Math.fround(0.55) }
  override mobSpawnWeight(): number { return 1 }

  override paint(level: LevelContext): void {
    this.encounter = undefined
    super.paint(level)
    if (this.questType === 'crystal') this.paintCrystal(level)
    else this.paintGnoll(level)
  }

  private paintCrystal(level: LevelContext): void {
    paintFillEllipseRectInset(level, this, 3, Terrain.MINE_CRYSTAL)
    paintFillEllipseRectInset(level, this, 4, Terrain.EMPTY)
    const p = this.random(5)
    const cells = internalCells(level, level.pointToCell(p))
    const inside = new Set(cells)
    for (const cell of cells) {
      for (const offset of circle8(level.width)) {
        if (!inside.has(cell + offset) && level.map[cell + offset] !== Terrain.MINE_CRYSTAL) {
          level.map[cell] = Terrain.MINE_CRYSTAL
          break
        }
      }
    }
    for (let i = 0; i < Math.trunc(this.width() * this.height() / 4); i++) {
      const cell = level.pointToCell(this.random(1))
      if (level.map[cell] !== Terrain.WALL) level.map[cell] = Terrain.MINE_CRYSTAL
    }
    const cell = level.pointToCell(p)
    // CrystalGuardian remains unregistered: this is inert generation metadata.
    const spriteVariant = (['blue', 'green', 'red'] as const)[currentGenerationRandom().Int(3)]!
    const guardian = level.addMob('mob:crystal-guardian', cell, 'MineLargeRoom')
    this.encounter = { kind: 'crystal', guardian, spriteVariant }
    level.map[cell] = Terrain.EMPTY
  }

  private paintGnoll(level: LevelContext): void {
    paintFillEllipseRectInset(level, this, 3, Terrain.EMPTY)
    const random = currentGenerationRandom()
    for (const [neighbour, door] of this.connected) {
      if (door && !(neighbour instanceof SecretRoom) && door.type === DOOR_TYPES.REGULAR) {
        // Door.set(EMPTY) cannot downgrade REGULAR, even on the zero roll.
        door.setType(random.Int(10) === 0 ? DOOR_TYPES.EMPTY : DOOR_TYPES.WALL)
        door.lockTypeChanges(true)
      }
    }
    const doors = [...this.connected.values()].filter(door => door?.type === DOOR_TYPES.WALL)
    const sapperPos = level.pointToCell(this.random(5))
    // new GnollSapper() draws here, BEFORE guardPos/barricades/traps/obstacles.
    const abilityCooldown = random.NormalIntRange(4, 6)
    const sapper = level.addMob('mob:gnoll-sapper', sapperPos, 'MineLargeRoom')
    const offsets = neighbours8(level.width)
    let guardPos: number
    do { guardPos = sapperPos + offsets[random.Int(8)]! } while (level.map[guardPos] !== Terrain.EMPTY)
    const guard = level.addMob('mob:gnoll-guard', guardPos, 'MineLargeRoom')
    this.encounter = { kind: 'gnoll', sapper, guard, spawnPos: sapperPos, abilityCooldown }

    const barricades = random.Int(2) === 0 ? 2 : 1
    for (let i = 0; i < barricades; i++) {
      const cell = sapperPos + offsets[random.Int(8)]!
      if (level.map[cell] === Terrain.EMPTY && cell !== guardPos) level.map[cell] = Terrain.BARRICADE
      else i--
    }
    const traps = this.square() > 150 ? 3 : 2
    for (let i = 0; i < traps; i++) {
      let cell: number
      do { cell = level.pointToCell(this.random(2)) }
      while (level.map[cell] !== Terrain.EMPTY || cell === sapperPos || cell === guardPos)
      level.map[cell] = Terrain.TRAP
      level.setTrap({
        typeId: 'trap:gnoll-rockfall', cell, visible: true, active: true,
        avoidsClosedSpaces: true, source: 'MineLargeRoom',
      })
    }
    for (const p of this.getPoints()) {
      const cell = level.pointToCell(p)
      if (level.map[cell] === Terrain.EMPTY && cell !== sapperPos && cell !== guardPos) {
        let dist = 1000
        for (const door of doors) if (door) dist = Math.min(dist, pointDistance(p, door))
        dist = Math.max(1, Math.min(Math.fround(dist - Math.fround(0.5)), 4))
        const value = random.Float(Math.fround(Math.pow(dist, 2)))
        if (value <= Math.fround(0.75) || dist <= 1) level.map[cell] = Terrain.MINE_BOULDER
        else if (value <= 5 && dist <= 3) level.map[cell] = Terrain.EMPTY_DECO
      }
    }
  }
}
