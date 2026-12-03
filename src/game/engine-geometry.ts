/**
 * Boss-floor layout constants and blast geometry — extracted from `engine.ts`.
 *
 * Data and pure helpers only; no Engine instance is involved.
 */
import { type Cell } from './contracts'

/**
 * `PrisonBossLevel` map rectangles (`Rect` is exclusive on right/bottom). The
 * engine rewrites the generated start map into the pause/arena/end layouts.
 */
export const PRISON_WIDTH = 32

export const PRISON_TENGU_CELL = Object.freeze({ left: 6, top: 23, right: 15, bottom: 32 })

export const PRISON_TENGU_CENTER = 10 + 27 * PRISON_WIDTH

export const PRISON_ARENA_HERO_CELL = 10 + 25 * PRISON_WIDTH

export const PRISON_INITIAL_KEY_CELL = 7 + 10 * PRISON_WIDTH

/** `pauseSafeArea` (9,2,12,12); items displaced by a map rewrite wait here. */
export const PRISON_SAFE_ITEM_CELL = 10 + 8 * PRISON_WIDTH

/** `CavesBossLevel.mainArena`, `gate` and `diggableArea`. */
export const CAVES_WIDTH = 33

export const CAVES_MAIN_ARENA = Object.freeze({ left: 5, top: 14, right: 28, bottom: 37 })

export const CAVES_GATE = Object.freeze({ left: 14, top: 13, right: 19, bottom: 14 })

export const CAVES_DIGGABLE = Object.freeze({ left: 2, top: 11, right: 31, bottom: 40 })

export const CAVES_ENTRANCE_CELL = 16 + 25 * CAVES_WIDTH

export const CAVES_PYLON_CELLS: readonly Cell[] = Object.freeze([
  4 + 13 * CAVES_WIDTH,
  28 + 13 * CAVES_WIDTH,
  4 + 37 * CAVES_WIDTH,
  28 + 37 * CAVES_WIDTH,
])

/** `CityBossLevel`: 15x48, arena `Rect(1,25,14,38)`, `Rect` right/bottom exclusive. */
export const CITY_WIDTH = 15

export const CITY_BOTTOM_DOOR = 7 + 37 * CITY_WIDTH

export const CITY_TOP_DOOR = 7 + 25 * CITY_WIDTH

export const CITY_THRONE_CELL = 7 + 31 * CITY_WIDTH

export const CITY_PEDESTAL_CELLS: readonly Cell[] = Object.freeze([
  4 + 28 * CITY_WIDTH,
  10 + 28 * CITY_WIDTH,
  10 + 34 * CITY_WIDTH,
  4 + 34 * CITY_WIDTH,
])

/** `HallsBossLevel`: 32x32; exit centered at (16,9), Yog at exit + 3 rows. */
export const HALLS_WIDTH = 32

export const HALLS_EXIT_CELL = 16 + 9 * HALLS_WIDTH

export const HALLS_BOSS_CELL = HALLS_EXIT_CELL + 3 * HALLS_WIDTH

export const HALLS_FIST_CELL = HALLS_EXIT_CELL + HALLS_WIDTH

export type PrisonFightState = 'start' | 'fight_start' | 'pause' | 'arena' | 'won'

export function blastWaveOpenSpace(width: number, height: number, solid: readonly boolean[]): boolean[] {
  const open = new Array<boolean>(width * height).fill(false)
  const isSolid = (cell: number): boolean => {
    if (cell < 0 || cell >= open.length) return true
    const x = cell % width
    const y = Math.floor(cell / width)
    if (x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1) return true
    return solid[cell] === true
  }
  const circle8 = [-width - 1, -width, -width + 1, +1, width + 1, width, width - 1, -1]
  for (let cell = 0; cell < open.length; cell++) {
    if (isSolid(cell)) continue
    for (let index = 1; index < circle8.length; index += 2) {
      // Upstream assigns false on a solid corner but keeps scanning; only an
      // open corner sets true and breaks.
      if (isSolid(cell + circle8[index]!)) continue
      if (!isSolid(cell + circle8[(index + 1) % 8]!) && !isSolid(cell + circle8[(index + 2) % 8]!)) {
        open[cell] = true
        break
      }
    }
  }
  return open
}
