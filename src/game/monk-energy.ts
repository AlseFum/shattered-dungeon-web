/**
 * `MonkEnergy` — the pure numbers the Monk's inner-energy UI and abilities share.
 *
 * `energyCap()` and `abilitiesEmpowered()` live in the buff upstream; they are
 * plain functions of level and talent points, so they are kept here instead of
 * being duplicated between the engine and the presentation layer.
 */
import type { HeroState } from './contracts'
import { pointsInTalent } from './talents'

/** `MonkEnergy.energyCap()`: 10 at low level, rising by one every two levels. */
export function monkEnergyCapOf(level: number): number {
  return Math.max(10, 5 + Math.floor(level / 2))
}

/**
 * `MonkEnergy.abilitiesEmpowered()`: inner energy at 120%/100%/80% of the cap
 * with 0/1/2/3 points of Monastic Vigor. A Monk with no Vigor can never reach
 * 120%, so the talent-0 branch needs no special case.
 */
export function monkEmpoweredOf(hero: Pick<HeroState, 'level' | 'talents' | 'innerEnergy'>): boolean {
  const vigor = pointsInTalent(hero.talents, 'monastic-vigor')
  return (hero.innerEnergy ?? 0) / monkEnergyCapOf(hero.level) >= 1.2 - 0.2 * vigor
}