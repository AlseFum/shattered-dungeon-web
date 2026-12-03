/**
 * `RingOfElements.resist`: elemental/magic DOT and elemental-mob damage is
 * multiplied by 0.825^buffedBonus. The port classifies effects by the engine's
 * sourceBuff / mob ids instead of Java classes.
 */
const ELEMENTAL_SOURCE_MARKERS = Object.freeze([
  'burning', 'fire', 'flame', 'poison', 'toxic', 'corrosion', 'ooze',
  'frost', 'chill', 'lightning', 'electric', 'shock',
])

const ELEMENTAL_MOB_IDS = Object.freeze([
  'mob:fire-elemental', 'mob:frost-elemental', 'mob:shock-elemental',
  'mob:dm300', 'mob:pylon', 'mob:yog-fist-burning', 'mob:yog-fist-soiled',
])

export function isElementalDamageSource(sourceBuff: string | undefined, sourceTypeId: string | undefined): boolean {
  if (sourceTypeId !== undefined && ELEMENTAL_MOB_IDS.includes(sourceTypeId)) return true
  if (!sourceBuff) return false
  const lower = sourceBuff.toLowerCase()
  return ELEMENTAL_SOURCE_MARKERS.some(marker => lower.includes(marker))
}

/** `RingOfElements.resist`: `0.825^buffedBonus`; 0 levels still gives one point. */
export function ringElementsMultiplier(buffedBonus: number): number {
  return Math.pow(0.825, Math.max(1, buffedBonus))
}
