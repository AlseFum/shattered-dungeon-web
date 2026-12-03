import { distanceMap, neighbours9, UNREACHABLE } from './grid'
import { Terrain } from './terrain'

/**
 * Pinned levels/traps/GnollRockfallTrap.java activate (pinned upstream commit).
 * Engine trigger integration uses activateGnollRockfall for live cell order.
 * HazardAssistTracker for 50 ticks and death/reclaimed-trap badges remain gaps.
 * No ordinary MiningLevel generation source is registered yet.
 * This plan assumes no death callback changes a later cell's occupant; if the
 * adapter supports such callbacks, evaluate activation sequentially instead.
 */
export interface GnollRockfallContext {
  readonly width: number
  readonly height: number
  readonly terrain: readonly number[]
  readonly solid: readonly boolean[]
  readonly trapCell: number
  readonly miningLevel: boolean
  readonly random: { NormalIntRange(min: number, max: number): number; Int(max: number): number }
  /** Null means genuinely empty; dead characters still suppress boulder rolls. */
  characterAt(cell: number): { readonly id: number; readonly alive: boolean; readonly geomancer: boolean; readonly guard: boolean; readonly mob: boolean } | null
  hasTrap(cell: number): boolean
  hasPlant(cell: number): boolean
}
export interface GnollRockfallPlan {
  readonly cells: readonly number[]
  readonly hits: readonly { readonly cell: number; readonly targetId: number; readonly damage: number; readonly paralysis: 3 | 10; readonly hazardAssist: boolean }[]
  readonly boulders: readonly number[]
}
export function planGnollRockfall(context: GnollRockfallContext): GnollRockfallPlan {
  const c = context
  if (c.terrain.length !== c.width * c.height) throw new RangeError('Invalid rockfall terrain')
  const distance = distanceMap(c.width, c.height, c.trapCell, c.solid.map(value => !value), 2)
  const cells: number[] = []
  const hits: GnollRockfallPlan['hits'][number][] = []
  const boulders: number[] = []
  for (let cell = 0; cell < distance.length; cell++) {
    if (distance[cell] === UNREACHABLE) continue
    if (c.miningLevel && neighbours9(c.width).some(offset => c.terrain[cell + offset] === Terrain.BARRICADE)) continue
    cells.push(cell)
  }
  for (const cell of cells) {
    const target = c.characterAt(cell)
    if (target && target.alive && !target.geomancer) {
      hits.push({ cell, targetId: target.id, damage: Math.max(0, c.random.NormalIntRange(6, 12)), paralysis: target.guard ? 10 : 3, hazardAssist: target.mob })
    } else if (target === null && c.miningLevel && !c.hasTrap(cell) && !c.hasPlant(cell) && c.random.Int(2) === 0) {
      boulders.push(cell)
    }
  }
  return { cells, hits, boulders }
}

/** Live activation: commits each cell before inspecting the next occupant. */
export function activateGnollRockfall(
  context: GnollRockfallContext,
  hit: (effect: GnollRockfallPlan['hits'][number]) => void,
  boulder: (cell: number) => void,
): readonly number[] {
  const distance = distanceMap(context.width, context.height, context.trapCell, context.solid.map(value => !value), 2)
  const cells = Array.from(distance, (value, cell) => value !== UNREACHABLE ? cell : -1)
    .filter(cell => cell >= 0 && (!context.miningLevel || !neighbours9(context.width).some(offset => context.terrain[cell + offset] === Terrain.BARRICADE)))
  for (const cell of cells) {
    const target = context.characterAt(cell)
    if (target?.alive && !target.geomancer) {
      hit({ cell, targetId: target.id, damage: Math.max(0, context.random.NormalIntRange(6, 12)), paralysis: target.guard ? 10 : 3, hazardAssist: target.mob })
    } else if (target === null && context.miningLevel && !context.hasTrap(cell) && !context.hasPlant(cell) && context.random.Int(2) === 0) boulder(cell)
  }
  return cells
}
