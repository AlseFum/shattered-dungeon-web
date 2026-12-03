/*
 * Semantic ground surfaces, shared by the two places upstream picks a landing
 * sample from the terrain a character or item ends up on:
 *
 * - `Hero.move` (`Hero.java:2334-2352`) for footsteps, including TRAMPLE when
 *   the hero walks out of high grass it was standing in before the move;
 * - `ItemSprite.drop` (`ItemSprite.java:340-356`) for heaps that land in view.
 *
 * Both are pure terrain lookups: no RNG, no state mutation, and no renderer
 * dependency, so the same classification can be unit tested in Node.
 */
import type { MapState } from './contracts'
import { Terrain } from './terrain'

export type FootstepSurface = 'water' | 'sturdy' | 'grass' | 'trample' | 'step'
export type ItemLandingSurface = 'water' | 'sturdy' | 'grass' | 'step'

type SurfaceLevel = Pick<MapState, 'terrain' | 'water'>

/** `Hero.move` grass branch; `HighGrass.trample` turns HIGH_GRASS into GRASS. */
const GRASS_SURFACES: ReadonlySet<number> = new Set([Terrain.GRASS, Terrain.EMBERS, Terrain.FURROWED_GRASS])

/**
 * `Hero.move` (`Hero.java:2334-2352`): water first, then the sturdy floor
 * (`EMPTY_SP`), then GRASS/EMBERS/FURROWED_GRASS as TRAMPLE when the hero was
 * standing in HIGH_GRASS before the move and walked off it. HIGH_GRASS itself
 * lands as STEP, since the press already trampled it to GRASS.
 */
export function heroFootstepSurface(level: SurfaceLevel, cell: number, wasHighGrass: boolean): FootstepSurface {
  if (level.water[cell]) return 'water'
  const terrain = level.terrain[cell]
  if (terrain === Terrain.EMPTY_SP) return 'sturdy'
  if (GRASS_SURFACES.has(terrain as number)) return wasHighGrass ? 'trample' : 'grass'
  return 'step'
}

/**
 * `ItemSprite.drop` (`ItemSprite.java:340-356`): the same water/sturdy/grass
 * split, but a HIGH_GRASS heap lands as STEP (there is no trample sample for
 * items) and the fallback is STEP too.
 */
export function itemLandingSurface(level: SurfaceLevel, cell: number): ItemLandingSurface {
  if (level.water[cell]) return 'water'
  const terrain = level.terrain[cell]
  if (terrain === Terrain.EMPTY_SP) return 'sturdy'
  if (GRASS_SURFACES.has(terrain as number)) return 'grass'
  return 'step'
}