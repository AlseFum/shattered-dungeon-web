// Pinned: MineGiantRoom.java, CaveRoom.java, CrystalSpire.java and GnollGeomancer.java.
// Normal CRYSTAL/GNOLL pure generation only; no room or boss registration.
// FUNGI is dormant upstream (natural quests choose only these two branches),
// and its giant-room behavior remains unimplemented, not a user override.
import { Terrain } from '../terrain'
import { Point, Rect } from './geometry'
import { CaveRoom } from './standard-extra-a'
import { paintFillEllipseRectInset, paintFillRectInset } from './painter'
import {
  DOOR_TYPES, LevelContext, SecretRoom, currentGenerationRandom,
  type GeneratedMobSpawn,
} from './room'
import type { MiningQuestType } from './mining'

/**
 * Inert generation metadata, separate from the generic mob spawn contract.
 * A future adapter must retain constructor results without drawing again.
 * This is not an engine actor, persisted map component, or playable encounter.
 */
export type MiningGiantEncounter =
  | {
    readonly kind: 'crystal'
    readonly spire: GeneratedMobSpawn
    readonly spriteVariant: 'blue' | 'green' | 'red'
  }
  | {
    readonly kind: 'gnoll'
    readonly geomancer: GeneratedMobSpawn
    readonly abilityCooldown: number
    readonly rockArmor: { readonly shield: 50 }
  }

/** Java Point.distance: float products/sum before sqrt, then float result. */
function pointDistance(a: Point, b: Point): number {
  const dx = Math.fround(a.x - b.x)
  const dy = Math.fround(a.y - b.y)
  return Math.fround(Math.sqrt(Math.fround(Math.fround(dx * dx) + Math.fround(dy * dy))))
}

/** Complete ordinary two-branch MineGiantRoom paint; deliberately unregistered. */
export class MineGiantRoom extends CaveRoom {
  encounter: MiningGiantEncounter | undefined

  constructor(readonly questType: MiningQuestType) { super() }

  override sizeCatProbs(): readonly number[] { return [0, 0, 1] }
  protected override fill(): number { return Math.fround(0.70) }
  override mobSpawnWeight(): number { return 1 }

  override paint(level: LevelContext): void {
    this.encounter = undefined
    super.paint(level)
    paintFillEllipseRectInset(level, this, 3, Terrain.EMPTY)
    if (this.questType === 'crystal') this.paintCrystal(level)
    else this.paintGnoll(level)
  }

  private paintCrystal(level: LevelContext): void {
    for (let i = 0; i < Math.trunc(this.width() * this.height() / 2); i++) {
      const cell = level.pointToCell(this.random(1))
      if (level.map[cell] !== Terrain.WALL) level.map[cell] = Terrain.MINE_CRYSTAL
    }
    const center = this.center()
    // CrystalSpire() draws its sprite AFTER center() and all crystal attempts.
    const spriteVariant = (['blue', 'green', 'red'] as const)[currentGenerationRandom().Int(3)]!
    const cell = level.pointToCell(center)
    const spire = level.addMob('mob:crystal-spire', cell, 'MineGiantRoom')
    this.encounter = { kind: 'crystal', spire, spriteVariant }
    level.map[cell] = Terrain.EMPTY
  }

  private paintGnoll(level: LevelContext): void {
    const random = currentGenerationRandom()
    for (const [neighbour, door] of this.connected) {
      if (door && !(neighbour instanceof SecretRoom) && door.type === DOOR_TYPES.REGULAR) {
        // Pinned Door.set only upgrades: zero leaves REGULAR, then locks it.
        door.setType(random.Int(10) === 0 ? DOOR_TYPES.EMPTY : DOOR_TYPES.WALL)
        door.lockTypeChanges(true)
      }
    }
    const doors = [...this.connected.values()].filter(door => door?.type === DOOR_TYPES.WALL)
    for (const point of this.getPoints()) {
      const cell = level.pointToCell(point)
      if (level.map[cell] === Terrain.EMPTY) {
        let dist = 1000
        for (const door of doors) if (door) dist = Math.min(dist, pointDistance(point, door))
        dist = Math.max(1, Math.min(Math.fround(dist - Math.fround(0.5)), Math.fround(3.1)))
        // Java casts the double Math.pow result to float BEFORE Random.Float.
        const value = random.Float(Math.fround(Math.pow(dist, 2)))
        if (value <= Math.fround(0.75) || dist <= 1) level.map[cell] = Terrain.MINE_BOULDER
        else if (value <= 5 && dist <= 3) level.map[cell] = Terrain.EMPTY_DECO
      }
    }
    const center = this.center()
    const centerArea = new Rect(center.x - 2, center.y - 2, center.x + 3, center.y + 3)
    paintFillEllipseRectInset(level, centerArea, 0, Terrain.MINE_BOULDER)
    paintFillRectInset(level, centerArea, 2, Terrain.EMPTY_DECO)
    // GnollGeomancer's field initializer draws NormalIntRange(3, 5).
    // Mob/Char/Actor initialization adds no RNG draws; RockArmor adds none.
    const abilityCooldown = random.NormalIntRange(3, 5)
    const geomancer = level.addMob('mob:gnoll-geomancer', level.pointToCell(center), 'MineGiantRoom')
    this.encounter = { kind: 'gnoll', geomancer, abilityCooldown, rockArmor: { shield: 50 } }
  }
}
