/**
 * `Mob` stealth-gameplay AI (dwarven vault) at the pinned commit.
 *
 * Source: actors/mobs/Mob.java
 *   - `activateSteathGameplayBehaviour` swaps INVESTIGATING/WANDERING/SLEEPING
 *     for StealthGameplayInvestigating / StealthGameplayWandering /
 *     StealthGameplaySleeping;
 *   - `setupStealthGameplayWanderPositions`;
 *   - `StealthGameplaySleeping.detectionChance` (1/(distance+stealth)^2, 0 below 10%);
 *   - `StealthGameplayWandering.detectionChance` (movement-cone rules);
 *   - `StealthGameplayInvestigating.detectionChance` (wandering chance, -0.33 on
 *     the first investigating turn) and its inherited patrol wandering.
 *
 * Pure rules only: the engine owns state transitions, spending and events.
 */
import type { Cell } from './contracts'

/** `Obfuscation.stealthBoost` (`Obfuscation.java:45-53`), Java float math. */
export function obfuscationStealthBoost(level: number, procChanceMultiplier = 1): number {
  if (!Number.isInteger(level) || level < 0) return 0
  const base = Math.fround(1 + Math.fround(level / 3))
  return Math.fround(base * Math.fround(procChanceMultiplier))
}

/** `StealthGameplaySleeping.detectionChance`: 1/(distance+stealth)^2, 0 below 10%. */
export function stealthSleepDetectionChance(distance: number, stealth: number): number {
  const chance = 1 / Math.pow(distance + stealth, 2)
  return chance < 0.1 ? 0 : chance
}

/** `PointF.angle(a, b) / PointF.G2R` in degrees. */
function angle(from: Cell, to: Cell, width: number): number {
  const dx = (to % width) - (from % width)
  const dy = Math.floor(to / width) - Math.floor(from / width)
  return (Math.atan2(dy, dx) * 180) / Math.PI
}

/** `Dungeon.level.adjacent(a, b)` (Chebyshev distance <= 1). */
function adjacent(a: Cell, b: Cell, width: number): boolean {
  return Math.abs((a % width) - (b % width)) <= 1 && Math.abs(Math.floor(a / width) - Math.floor(b / width)) <= 1
}

export interface StealthWanderChanceInput {
  readonly distance: number
  readonly stealth: number
  readonly width: number
  readonly previousPos: Cell
  readonly pos: Cell
  readonly enemyPos: Cell
}

/**
 * `StealthGameplayWandering.detectionChance`: after an actual move the classic
 * 1/(distance+stealth) applies; while looking around, a 75-degree forward cone
 * gets 1/(distance+stealth) and a 37.5-degree near cone within 6 tiles gets the
 * classic wandering 1/(distance/2+stealth); everything else uses the cubic falloff
 * with a 10% floor.
 */
export function stealthWanderDetectionChance(input: StealthWanderChanceInput): number {
  const { distance, stealth, width, previousPos, pos, enemyPos } = input
  if (!adjacent(pos, previousPos, width)) return 1 / (distance + stealth)
  const movementDir = angle(previousPos, pos, width)
  const enemyDir = angle(pos, enemyPos, width)
  const delta = Math.abs(enemyDir - movementDir)
  if (delta <= 37.5 && distance <= 6) return 1 / (distance / 2 + stealth)
  if (delta <= 75) return 1 / (distance + stealth)
  const chance = 1 / Math.pow(distance + stealth, 3)
  return chance < 0.1 ? 0 : chance
}

/** `StealthGameplayInvestigating.detectionChance`: wandering chance, easier to lose on turn 1. */
export function stealthInvestigatingDetectionChance(distance: number, stealth: number, investigatingTurns: number): number {
  const chance = 1 / (distance / 2 + stealth)
  if (investigatingTurns === 1 && chance <= 1) return chance - 0.33
  return chance
}

export interface StealthWanderDestination {
  readonly target: Cell
  readonly index: number
  /** Upstream resets `previousPos = pos` when a single-point patrol looks around. */
  readonly lookingAround: boolean
}

/**
 * `StealthGameplayWandering.randomDestination`: walk the pre-set patrol in order,
 * wrapping at the end; with no patrol (or a one-cell patrol) stay in place.
 */
export function stealthWanderDestination(
  positions: readonly Cell[] | undefined,
  index: number,
  pos: Cell,
): StealthWanderDestination {
  const patrol = positions && positions.length > 0 ? positions : [pos]
  let nextIndex = Number.isInteger(index) && index >= 0 && index < patrol.length ? index : 0
  if (patrol[nextIndex] === pos) {
    if (patrol.length > 1) {
      nextIndex = (nextIndex + 1) % patrol.length
    } else {
      return { target: pos, index: nextIndex, lookingAround: true }
    }
  }
  return { target: patrol[nextIndex]!, index: nextIndex, lookingAround: false }
}
