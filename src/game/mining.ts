import { insideBounds, insideMap, isAdjacent, neighbours8, neighbours9 } from './grid'
import { Terrain, type TerrainCode } from './terrain'

/** Hero.actMine, pinned Hero.java 1312–1427. No movement or level-entry policy. */
export interface MiningActionInput {
  readonly width: number
  readonly height: number
  readonly terrain: readonly number[]
  readonly heroCell: number
  readonly targetCell: number
}

export interface MiningTerrainChange {
  readonly cell: number
  readonly from: TerrainCode
  readonly to: typeof Terrain.EMPTY | typeof Terrain.EMPTY_DECO
}

/** Presentation may sequence these phases; authoritative rules never wait for FX. */
export type MiningEffect =
  | { readonly phase: 'target'; readonly kind: 'gold' | 'wall' | 'crystal' | 'boulder'; readonly cell: number }
  | { readonly phase: 'adjacent-crystals'; readonly kind: 'crystals'; readonly cells: readonly number[] }

export interface MiningActionPlan {
  /** Target first, then initial NEIGHBOURS8 crystals in upstream order. */
  readonly terrainChanges: readonly MiningTerrainChange[]
  /** Apply Hunger.affectHunger(-extraHunger) before spending actionTime. */
  readonly extraHunger: 0 | 3
  /** Net action cost, including gold pickup: never add a second pickup tick. */
  readonly actionTime: 1
  /** One DarkGold for WALL_DECO. Attempt pickup; on failure use goldDropCell. */
  readonly goldQuantity: 0 | 1
  readonly goldDropCell: number | null
  /** Mark true, not visited/mapped: upstream target NEIGHBOURS9 only. */
  readonly discoverableCells: readonly number[]
  /** Exactly one ring around the original target, never recursive. */
  readonly adjacentCrystalsBroken: readonly number[]
  readonly effects: readonly MiningEffect[]
}

/**
 * Plan an adjacent mining action without mutating the supplied map or inventory.
 *
 * The caller owns pickaxe/MiningLevel eligibility, pathing, inventory pickup,
 * hunger, terrain application and observation. Invalid/border/nonadjacent targets
 * return null and spend nothing. This does not make a MiningLevel reachable.
 *
 * Gold's doPickUp normally spends TICK upstream, immediately cancelled with
 * spend(-TICK). actionTime is therefore always the final net TICK whether gold
 * is collected or dropped at the hero's feet. An adapter using a time-spending
 * pickup must cancel that pickup time before applying actionTime.
 */
export function planMiningAction(input: MiningActionInput): MiningActionPlan | null {
  const { width, height, terrain, heroCell, targetCell } = input
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 3 || height < 3
      || !Number.isSafeInteger(width * height) || terrain.length !== width * height
      || !insideBounds(heroCell, width, height) || !insideBounds(targetCell, width, height)
      || !insideMap(targetCell, width, height) || !isAdjacent(width, heroCell, targetCell)) return null

  const target = terrain[targetCell]
  let kind: 'gold' | 'wall' | 'crystal' | 'boulder'
  let replacement: typeof Terrain.EMPTY | typeof Terrain.EMPTY_DECO
  switch (target) {
    case Terrain.WALL_DECO: kind = 'gold'; replacement = Terrain.EMPTY_DECO; break
    case Terrain.WALL: kind = 'wall'; replacement = Terrain.EMPTY_DECO; break
    case Terrain.MINE_CRYSTAL: kind = 'crystal'; replacement = Terrain.EMPTY; break
    case Terrain.MINE_BOULDER: kind = 'boulder'; replacement = Terrain.EMPTY_DECO; break
    default: return null
  }

  // Snapshot before any change. Gold explicitly suppresses adjacent breakage.
  const adjacentCrystalsBroken = kind === 'gold' ? [] : neighbours8(width)
    .map(offset => targetCell + offset)
    .filter(cell => terrain[cell] === Terrain.MINE_CRYSTAL)
  const terrainChanges: MiningTerrainChange[] = [{ cell: targetCell, from: target, to: replacement }]
  for (const cell of adjacentCrystalsBroken) {
    terrainChanges.push({ cell, from: Terrain.MINE_CRYSTAL, to: Terrain.EMPTY })
  }
  const effects: MiningEffect[] = [{ phase: 'target', kind, cell: targetCell }]
  if (adjacentCrystalsBroken.length > 0) {
    effects.push({ phase: 'adjacent-crystals', kind: 'crystals', cells: [...adjacentCrystalsBroken] })
  }

  return {
    terrainChanges,
    extraHunger: kind === 'wall' ? 3 : 0,
    actionTime: 1,
    goldQuantity: kind === 'gold' ? 1 : 0,
    goldDropCell: kind === 'gold' ? heroCell : null,
    discoverableCells: neighbours9(width).map(offset => targetCell + offset),
    adjacentCrystalsBroken,
    effects,
  }
}
