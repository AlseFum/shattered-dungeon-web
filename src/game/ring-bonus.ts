/**
 * `Ring.getBuffedBonus(hero, RingBuff)` and the two ring combat multipliers.
 *
 * `RingBuff.buffedLvl()` is `Ring.soloBuffedBonus`: `level + 1`, or
 * `min(0, level - 2)` while cursed, plus the temporary "enhanced rings" step.
 * Only when that total is zero does upstream fall back to the active
 * SpiritForm ring's `soloBuffedBonus`.
 */
import { pointsInTalent } from './talents'
import { ringBuffedBonus } from './arcana'
import type { WorldState } from './contracts'
import { hasMagicImmunity } from './magic-immunity'
import { itemBuffedLevel } from './degrade'
import { ITEM_DEFINITIONS_BY_ID } from './content'

/** `Ring.soloBuffedBonus` of the active SpiritForm ring, or 0. */
export function spiritRingLevel(world: WorldState, effect: string): number {
  if ((world.hero.spiritFormUntil ?? 0) <= world.scheduler.now || !world.hero.spiritFormItemId) return 0
  const item = world.items.find(entry => entry.id === world.hero.spiritFormItemId)
  const definition = item ? ITEM_DEFINITIONS_BY_ID.get(item.typeId) : undefined
  return definition?.ring?.effect === effect ? pointsInTalent(world.hero.talents, 'spirit-form') : 0
}

/** `Ring.soloBonus`: `level + 1`, or `min(0, level - 2)` while cursed. */
export function ringSoloBonus(itemLevel: number, cursed: boolean): number {
  const level = Math.trunc(itemLevel)
  return cursed ? Math.min(0, level - 2) : level + 1
}

/** `Ring.getBonus` for the equipped ring (or the SpiritForm ring). */
export function equippedRingBonus(world: WorldState, effect: string): number {
  if (hasMagicImmunity(world.actors, world.hero.id)) return 0
  const ring = world.items.find(item => item.id === world.hero.equipment.ring)
  const definition = ring && ITEM_DEFINITIONS_BY_ID.get(ring.typeId)
  let bonus = 0
  if (ring && definition?.ring?.effect === effect) {
    bonus = ringSoloBonus(ring.level, ring.cursed)
  }
  if (bonus === 0 && (world.hero.spiritFormUntil ?? 0) > world.scheduler.now && world.hero.spiritFormItemId) {
    const item = world.items.find(entry => entry.id === world.hero.spiritFormItemId)
    const spiritDefinition = item ? ITEM_DEFINITIONS_BY_ID.get(item.typeId) : undefined
    if (spiritDefinition?.ring?.effect === effect) bonus = pointsInTalent(world.hero.talents, 'spirit-form') + 1
  }
  return bonus
}

/** `Ring.getBuffedBonus` for the equipped ring (or the SpiritForm ring). */
export function equippedRingBuffedBonus(world: WorldState, effect: string): number {
  if (hasMagicImmunity(world.actors, world.hero.id)) return 0
  const ring = world.items.find(item => item.id === world.hero.equipment.ring)
  const definition = ring && ITEM_DEFINITIONS_BY_ID.get(ring.typeId)
  let bonus = 0
  if (ring && definition?.ring?.effect === effect) {
    bonus = ringBuffedBonus(itemBuffedLevel(world, ring, ring.level), ring.cursed, (world.hero.enhancedRingsUntil ?? 0) > world.scheduler.now)
  }
  if (bonus === 0 && (world.hero.spiritFormUntil ?? 0) > world.scheduler.now && world.hero.spiritFormItemId) {
    const item = world.items.find(entry => entry.id === world.hero.spiritFormItemId)
    const spiritDefinition = item ? ITEM_DEFINITIONS_BY_ID.get(item.typeId) : undefined
    if (spiritDefinition?.ring?.effect === effect) bonus = pointsInTalent(world.hero.talents, 'spirit-form') + 1
  }
  return bonus
}

/** `RingOfAccuracy.accuracyMultiplier`: `1.3^getBuffedBonus`. */
export function ringAccuracyMultiplier(buffedBonus: number): number {
  return Math.pow(1.3, buffedBonus)
}

/** `RingOfEvasion.evasionMultiplier`: `1.125^getBuffedBonus`. */
export function ringEvasionMultiplier(buffedBonus: number): number {
  return Math.pow(1.125, buffedBonus)
}