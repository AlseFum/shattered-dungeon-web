/**
 * `Mob.Sleeping` (base AI state) at the pinned commit.
 *
 * Sources: actors/mobs/Mob.java
 *   - `Sleeping.act` (L1219-L1285): negative buffs wake the mob; otherwise the
 *     least stealthy hostile in FOV is chosen and exactly one `Random.Float()`
 *     is drawn;
 *   - `Sleeping.detectionChance = 1 / (distance + enemy.stealth())`;
 *   - Silent Steps (distance >= 4 - points) and flying hostiles at distance >= 2
 *     are excluded by setting the chance to positive infinity;
 *   - `Sleeping.awaken(enemyInFOV)`: HUNTING when the enemy is in FOV, otherwise
 *     WANDERING with a fresh `randomDestination` draw; always spends
 *     `TIME_TO_WAKE_UP` (= 1).
 *
 * Pure rules only. The engine builds the hostile list, owns the state changes,
 * spending and events.
 */
import type { Cell } from './contracts'

/**
 * `Buff.buffType.NEGATIVE` for buff actors that can be attached to a mob.
 * `Drowsy`, `Recharging`, `Dread`-style positive statuses and the port's
 * synthetic `buff:gnoll-rockfall` timer are neutral/positive and do not wake a
 * sleeper. `FlavourBuff` defaults (e.g. `SacrificialFire.Marked`) are NEUTRAL.
 */
export const NEGATIVE_MOB_BUFFS: ReadonlySet<string> = new Set([
  'buff:amok',
  'buff:bleeding',
  'buff:blindness',
  'buff:burning',
  'buff:charm',
  'buff:chill',
  'buff:corrosion',
  'buff:cripple',
  'buff:daze',
  'buff:dread',
  'buff:frost', 'buff:slow', 'buff:paralysis', 'buff:doom',
  'buff:hex',
  'buff:illuminated',
  'buff:ooze',
  'buff:poison',
  'buff:terror',
  'buff:vertigo',
  'buff:vulnerable',
  'buff:weakness',
  'buff:aggression',
])

export interface SleepingHostile {
  readonly id: number
  readonly cell: Cell
  readonly alignment: 'ally' | 'neutral' | 'enemy'
  readonly invisible: number
  readonly flying: boolean
  readonly stealth: number
  /** Hero `Silent Steps` talent points; 0 for every other character. */
  readonly silentStepsPoints: number
}

export interface SleepingHostileOptions {
  readonly width: number
  readonly from: Cell
  readonly fieldOfView: readonly boolean[]
  readonly alignment: SleepingHostile['alignment']
}

export function chebyshevDistance(width: number, a: Cell, b: Cell): number {
  return Math.max(Math.abs((a % width) - (b % width)), Math.abs(Math.floor(a / width) - Math.floor(b / width)))
}

/** `Sleeping.detectionChance`: 1 / (distance + enemy.stealth()). */
export function sleepingDetectionChance(distance: number, stealth: number): number {
  const denominator = distance + stealth
  return denominator > 0 ? 1 / denominator : 1
}

/**
 * `Mob.Sleeping` target selection: the visible, non-invisible hostile with the
 * lowest detection chance (`bestChance < highestChance`, i.e. the *least
 * detectable* hostile despite the upstream comment's wording). Silent Steps and
 * flying exclusions push a candidate to positive infinity, and such a candidate
 * is never selected because the comparison is strict.
 * Returns null when no hostile qualifies, in which case upstream draws no RNG.
 */
export function leastStealthyHostile(
  hostiles: readonly SleepingHostile[],
  options: SleepingHostileOptions,
): { readonly id: number; readonly cell: Cell; readonly chance: number } | null {
  let best: { id: number; cell: Cell; chance: number } | null = null
  let bestChance = Number.POSITIVE_INFINITY
  for (const hostile of hostiles) {
    if (!options.fieldOfView[hostile.cell]) continue
    if (hostile.invisible > 0) continue
    if (hostile.alignment === options.alignment || hostile.alignment === 'neutral') continue
    const distance = chebyshevDistance(options.width, options.from, hostile.cell)
    let chance = sleepingDetectionChance(distance, hostile.stealth)
    // Silent Steps rogue talent: the hero (or a shadow clone) is undetectable
    // from `4 - points` cells away.
    if (hostile.silentStepsPoints > 0 && distance >= 4 - hostile.silentStepsPoints) chance = Number.POSITIVE_INFINITY
    // Flying characters are naturally stealthy.
    if (hostile.flying && distance >= 2) chance = Number.POSITIVE_INFINITY
    // Strict `<`: a candidate whose chance stays at positive infinity is never
    // selected (upstream `bestChance < highestChance`), so no Float is drawn.
    if (chance < bestChance) { bestChance = chance; best = { id: hostile.id, cell: hostile.cell, chance } }
  }
  return best
}
