import type { ComponentState } from './contracts'

/**
 * Port of `actors/buffs/PhysicalEmpower.java` at the pinned commit. The buff is
 * a hero attachment with a flat melee damage bonus for a number of hits; it is
 * consumed inside `Hero.damageRoll` and outlives no other state.
 */
export const PHYSICAL_EMPOWER_ACTOR_TYPE_ID = 'buff:physical-empower'
export const PHYSICAL_EMPOWER_COMPONENT_ID = 'engine:physical-empower'

export interface PhysicalEmpowerData {
  readonly targetId: number
  /** `PhysicalEmpower.dmgBoost`. */
  readonly dmgBoost: number
  /** `PhysicalEmpower.left`: number of melee hits still empowered. */
  readonly left: number
}

export function physicalEmpowerComponent(data: PhysicalEmpowerData): ComponentState {
  return { typeId: PHYSICAL_EMPOWER_COMPONENT_ID, version: 1, data: { targetId: data.targetId, dmgBoost: data.dmgBoost, left: data.left } }
}

export function readPhysicalEmpower(component: ComponentState): PhysicalEmpowerData | null {
  if (component.typeId !== PHYSICAL_EMPOWER_COMPONENT_ID || component.version !== 1) return null
  const { targetId, dmgBoost, left } = component.data
  if (!Number.isSafeInteger(targetId) || Number(targetId) < 1) return null
  if (!Number.isSafeInteger(dmgBoost) || Number(dmgBoost) < 0) return null
  if (!Number.isSafeInteger(left) || Number(left) < 0) return null
  return { targetId: Number(targetId), dmgBoost: Number(dmgBoost), left: Number(left) }
}

/**
 * `PhysicalEmpower.set(dmg, hits)`: only a strictly stronger total (dmg*hits)
 * replaces the current boost; equal totals keep the existing entry.
 */
export function setPhysicalEmpower(current: PhysicalEmpowerData | null, targetId: number, dmg: number, hits: number): PhysicalEmpowerData {
  if (!Number.isSafeInteger(dmg) || dmg < 0 || !Number.isSafeInteger(hits) || hits < 0) throw new RangeError('PhysicalEmpower needs non-negative integers')
  if (current && current.dmgBoost * current.left >= dmg * hits) return current
  return { targetId, dmgBoost: dmg, left: hits }
}

/** `Hero.damageRoll` consumption: add the boost, spend one hit, detach at zero. */
export function consumePhysicalEmpower(data: PhysicalEmpowerData): { readonly damage: number; readonly left: number; readonly detach: boolean } {
  const left = data.left - 1
  return { damage: data.dmgBoost, left, detach: left <= 0 }
}
