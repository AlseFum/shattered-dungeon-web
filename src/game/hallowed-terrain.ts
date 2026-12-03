/*
 * `HallowedGround.HallowedTerrain` — the 20-turn terrain blob seeded by the
 * Cleric's Hallowed Ground spell. Upstream it is a `Blob` whose `evolve` runs
 * once per turn: Fire burns it away, empty terrain becomes grass, grass turns
 * tall (or furrowed) by chance, allies inside are healed/shielded for 1 and
 * grounded enemies are crippled for 1.
 *
 * Pure rules only; the engine passes a context and keeps the hazard entry.
 */
import type { CharState, HazardState, JsonObject, MapState, Mutable, WorldState } from './contracts'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { pointsInTalent } from './talents'

/** Per-seed volume: `Blob.seed(cell, 20, HallowedTerrain.class)`. */
export const HALLOWED_TERRAIN_VOLUME = 20
/** `HallowedGround.java:184`: grass stops turning tall after 100 tracker ticks. */
export const HALLOWED_FURROW_LIMIT = 100

export interface HallowedTerrainContext {
  readonly w: Mutable<WorldState>
  map(): Mutable<MapState>
  /** `Random.Int` consumed per growing grass cell. */
  randomInt(max: number): number
  setTerrain(cell: number, terrain: number): void
  actorAt(cell: number): Mutable<CharState> | null
  /** `Char.flying` (Levitation/Flying buffs included). */
  charFlying(target: CharState): boolean
  /** `Regeneration.regenOn()`. */
  regenerationOn(): boolean
  /** `LifeLinkSpell` partner of the hero, if the buff is active. */
  lifeLinkAlly(): Mutable<CharState> | undefined
  addBuff(target: Mutable<CharState>, kind: 'cripple', left: number): void
  incBarrierShield(target: Mutable<CharState>, amount: number): void
  emit(type: 'heal' | 'buff' | 'terrain', actor: CharState | null, target: CharState | null, data?: JsonObject, from?: number | null, to?: number | null): void
}

function hasRoots(ch: CharState): boolean {
  return ch.rooted && (ch.rootedTurns ?? 0) > 0
}

function planted(map: MapState, cell: number): boolean {
  return (map.plants ?? []).some(plant => plant.pos === cell)
}

/** `Fire.cur[cell] > 0` for every live fire cell on the level. */
function fireVolume(map: MapState): Map<number, number> {
  const volume = new Map<number, number>()
  for (const hazard of map.hazards ?? []) {
    if (hazard.kind !== 'fire') continue
    hazard.cells.forEach((cell, index) => {
      const value = hazard.intensity?.[index] ?? 0
      if (value > 0) volume.set(cell, Math.max(volume.get(cell) ?? 0, value))
    })
  }
  return volume
}

/** `HallowedTerrain.affectChar`: allies heal/shield 1, grounded enemies cripple 1. */
function affectChar(ctx: HallowedTerrainContext, ch: Mutable<CharState>): void {
  if (ch.alignment === 'ally') {
    if (ch.kind === 'hero' || ch.hp === ch.ht) {
      ctx.incBarrierShield(ch, 1)
    } else {
      ch.hp += 1
      ctx.emit('heal', ch, ch, { action: 'hallowed-ground-tick', amount: 1 }, ch.pos, ch.pos)
    }
  } else if (!ctx.charFlying(ch) && !hasRoots(ch)) {
    ctx.addBuff(ch, 'cripple', 1)
  }
}

/**
 * One `HallowedTerrain.evolve` for a whole hazard entry. Returns the surviving
 * cells (volume decremented by one) or null when fire consumed the blob or no
 * volume was left.
 */
export function evolveHallowedTerrain(ctx: HallowedTerrainContext, hazard: HazardState): Mutable<HazardState> | null {
  const map = ctx.map()
  const hero = ctx.w.hero
  const chance = 10 + 10 * pointsInTalent(hero.talents, 'hallowed-ground')
  const fire = fireVolume(map)
  const cells = hazard.cells
  const intensity = hazard.intensity ?? cells.map(() => 0)
  const affected = new Map<number, Mutable<CharState>>()
  const nextCells: number[] = []
  const nextIntensity: number[] = []
  for (let index = 0; index < cells.length; index++) {
    const cell = cells[index]!
    const volume = intensity[index] ?? 0
    if (volume <= 0) continue
    // `HallowedTerrain.java:188-192`: fire clears the cell outright.
    if ((fire.get(cell) ?? 0) > 0) continue
    const terrain = map.terrain[cell] ?? Terrain.WALL
    if (terrain === Terrain.GRASS && !planted(map, cell)) {
      // `Random.Int(chance) == 0` upgrades grass; a furrowed cell past the
      // tracker limit stays furrowed instead of growing tall again.
      if (ctx.randomInt(chance) === 0) {
        const furrowed = !ctx.regenerationOn() || (hero.hallowedFurrow ?? 0) > HALLOWED_FURROW_LIMIT
        const next = furrowed ? Terrain.FURROWED_GRASS : Terrain.HIGH_GRASS
        if ((terrainFlags(next) & TerrainFlag.PASSABLE) !== 0) ctx.setTerrain(cell, next)
        ctx.emit('terrain', hero, null, { action: 'hallowed-growth', cell, terrain: next }, hero.pos, cell)
      }
    } else if (terrain === Terrain.EMPTY || terrain === Terrain.EMBERS || terrain === Terrain.EMPTY_DECO) {
      ctx.setTerrain(cell, Terrain.GRASS)
      ctx.emit('terrain', hero, null, { action: 'hallowed-grass', cell, terrain: Terrain.GRASS }, hero.pos, cell)
    }
    const ch = ctx.actorAt(cell)
    if (ch && ch.hp > 0) affected.set(ch.id, ch)
    if (volume - 1 > 0) { nextCells.push(cell); nextIntensity.push(volume - 1) }
  }
  if (nextCells.length === 0) return null
  // `Buff.count(hero, HallowedFurrowTracker.class, 1)` while the blob persists.
  hero.hallowedFurrow = (hero.hallowedFurrow ?? 0) + 1
  const link = ctx.lifeLinkAlly()
  if (link) {
    if (affected.has(hero.id) && !affected.has(link.id)) affected.set(link.id, link)
    else if (!affected.has(hero.id) && affected.has(link.id)) affected.set(hero.id, hero)
  }
  for (const ch of affected.values()) affectChar(ctx, ch)
  return { ...hazard, cells: nextCells, intensity: nextIntensity } as Mutable<HazardState>
}