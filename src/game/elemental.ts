/**
 * `Elemental.random()` selection.
 *
 * Upstream draws the RatSkull chaos chance first and returns immediately for a
 * chaos elemental; the fire/frost/shock roll is only drawn on the normal path.
 */
export interface ElementalRandom {
  Float(): number
}

export type ElementalKind = 'chaos' | 'fire' | 'frost' | 'shock'

export function rollElementalKind(random: ElementalRandom, chaosChance: number): ElementalKind {
  if (random.Float() < chaosChance) return 'chaos'
  const roll = random.Float()
  if (roll < 0.4) return 'fire'
  if (roll < 0.8) return 'frost'
  return 'shock'
}

/** Every concrete `Elemental` subclass that inherits the base ranged cooldown. */
export const ELEMENTAL_MOB_TYPE_IDS = [
  'mob:fire-elemental',
  'mob:frost-elemental',
  'mob:shock-elemental',
  'mob:chaos-elemental',
  'mob:newborn-fire-elemental',
  'mob:vault-fire-elemental',
  'mob:vault-frost-elemental',
  'mob:vault-shock-elemental',
] as const

export type ElementalMobTypeId = typeof ELEMENTAL_MOB_TYPE_IDS[number]

export function isElementalMobType(typeId: string): typeId is ElementalMobTypeId {
  return (ELEMENTAL_MOB_TYPE_IDS as readonly string[]).includes(typeId)
}
