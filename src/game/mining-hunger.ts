import { HUNGER_HUNGRY, HUNGER_STARVING } from './survival'

/** Hunger.affectHunger(-3), independent of the ordinary scheduled Hunger.act. */
export interface MiningHungerInput {
  readonly level: number
  readonly partialDamage: number
  readonly ht: number
  /** WellFed.left; negative energy shortens this buff instead of changing hunger. */
  readonly wellFedLeft?: number
}
export interface MiningHungerResult {
  readonly level: number
  readonly partialDamage: number
  readonly damage: number
  readonly warning: 'hungry' | 'starving' | null
  readonly wellFedLeft?: number
}
export function miningWallHunger(input: MiningHungerInput): MiningHungerResult {
  if (![input.level, input.partialDamage, input.ht].every(Number.isFinite)
    || input.level < 0 || input.level > HUNGER_STARVING || input.partialDamage < 0 || input.ht <= 0
    || (input.wellFedLeft !== undefined && !Number.isFinite(input.wellFedLeft))) {
    throw new RangeError('Invalid mining hunger state')
  }
  if (input.wellFedLeft !== undefined) {
    return { level: input.level, partialDamage: input.partialDamage, damage: 0, warning: null,
      wellFedLeft: Math.fround(input.wellFedLeft - 3) }
  }
  let level = Math.fround(input.level + 3)
  let partialDamage = input.partialDamage
  let damage = 0
  if (level > HUNGER_STARVING) {
    const excess = Math.fround(level - HUNGER_STARVING)
    level = HUNGER_STARVING
    partialDamage = Math.fround(partialDamage + Math.fround(excess * Math.fround(input.ht / 1000)))
    if (partialDamage > 1) {
      damage = Math.trunc(partialDamage)
      partialDamage = Math.fround(partialDamage - damage)
    }
  }
  let warning: MiningHungerResult['warning'] = null
  if (input.level < HUNGER_HUNGRY && level >= HUNGER_HUNGRY) warning = 'hungry'
  else if (input.level < HUNGER_STARVING && level >= HUNGER_STARVING) {
    warning = 'starving'
    damage++
  }
  return { level, partialDamage, damage, warning }
}
