import { HUNGER_STARVING } from './survival'

/**
 * `actors/buffs/WellFed.java`. Only `MeatPie.satisfy` attaches it upstream;
 * `Hunger.act` pauses hunger while it is attached and negative hunger energy
 * (`Hunger.affectHunger(-3)` from mining a wall) drains this buff instead.
 */
export const WELL_FED_ACTOR_TYPE_ID = 'buff:well-fed'
export const WELL_FED_COMPONENT_ID = 'engine:well-fed'

export interface WellFedData {
  readonly targetId: number
  /** `WellFed.left`: integer turns; `reset()` starts at Hunger.STARVING. */
  readonly left: number
}

/** `WellFed.reset()`: `Hunger.STARVING`, divided by three under the NO_FOOD challenge. */
export function wellFedResetTurns(noFoodChallenge = false): number {
  return noFoodChallenge ? Math.trunc(HUNGER_STARVING / 3) : HUNGER_STARVING
}

export function wellFedComponent(data: WellFedData): { readonly typeId: string; readonly version: 1; readonly data: { readonly targetId: number; readonly left: number } } {
  return { typeId: WELL_FED_COMPONENT_ID, version: 1, data: { targetId: data.targetId, left: data.left } }
}

/** Strict save restore: `left` may be negative only transiently between drain and tick. */
export function readWellFedData(component: { typeId: string; version: number; data: Record<string, unknown> }): WellFedData | null {
  if (component.typeId !== WELL_FED_COMPONENT_ID || component.version !== 1) return null
  const { targetId, left } = component.data
  if (!Number.isSafeInteger(targetId) || Number(targetId) < 1) return null
  if (!Number.isSafeInteger(left)) return null
  return { targetId: Number(targetId), left: Number(left) }
}

/** `Hunger.affectHunger(energy)` with negative energy and WellFed attached. */
export function drainWellFed(data: WellFedData, energy: number): WellFedData {
  if (!Number.isSafeInteger(energy) || energy >= 0) throw new RangeError('WellFed drains only negative integer energy')
  return { targetId: data.targetId, left: data.left + energy }
}

/**
 * `WellFed.act`: decrement, detach below zero, otherwise heal 1 HP whenever the
 * new `left` is a multiple of 18 (including 0, matching upstream's order).
 */
export function tickWellFed(data: WellFedData, hero: { readonly hp: number; readonly ht: number }): {
  readonly left: number
  readonly heal: number
  readonly detach: boolean
} {
  const left = data.left - 1
  if (left < 0) return { left, heal: 0, detach: true }
  return { left, heal: left % 18 === 0 && hero.hp < hero.ht ? 1 : 0, detach: false }
}
