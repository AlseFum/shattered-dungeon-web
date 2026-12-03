/**
 * `Paralysis.processDamage` and its nested `ParalysisResist` buff.
 *
 * Upstream attaches `ParalysisResist` the first time a paralysed character
 * takes damage, accumulates that damage, and rolls it against the target's
 * current HP. Once Paralysis ends, the accumulated pool decays by one tenth
 * (rounded up) per turn and disappears at zero.
 *
 * Keeping this in its own module avoids growing `engine.ts` and lets the RNG
 * order be tested without an engine probe.
 */
import type { ActorState, ComponentState, LevelId, Mutable } from './contracts'

export const PARALYSIS_RESIST_ACTOR_TYPE_ID = 'buff:paralysis-resist'
export const PARALYSIS_RESIST_COMPONENT_ID = 'engine:paralysis-resist'

export interface ParalysisResistState {
  readonly targetId: number
  readonly damage: number
}

/** `Random.NormalIntRange(0, resist.damage) >= Random.NormalIntRange(0, target.HP)`. */
export function paralysisResistAfterDamage(
  currentDamage: number,
  damage: number,
  hp: number,
  normalIntRange: (min: number, max: number) => number,
): { readonly damage: number; readonly detach: boolean } {
  const total = Math.max(0, Math.trunc(currentDamage)) + Math.max(0, Math.trunc(damage))
  const detach = normalIntRange(0, total) >= normalIntRange(0, Math.max(0, Math.trunc(hp)))
  return { damage: total, detach }
}

/** `ParalysisResist.act`: only decay while Paralysis is absent. */
export function tickParalysisResist(damage: number): { readonly damage: number; readonly detach: boolean } {
  const next = Math.max(0, Math.trunc(damage)) - Math.ceil(Math.max(0, Math.trunc(damage)) / 10)
  return { damage: next, detach: next <= 0 }
}

export function paralysisResistComponent(targetId: number, damage: number): ComponentState {
  return { typeId: PARALYSIS_RESIST_COMPONENT_ID, version: 1, data: { targetId, damage: Math.max(0, Math.trunc(damage)) } }
}

export function readParalysisResistComponent(data: Record<string, unknown>): ParalysisResistState | null {
  if (!Number.isSafeInteger(data.targetId) || !Number.isSafeInteger(data.damage) || Number(data.damage) < 0) return null
  return { targetId: Number(data.targetId), damage: Number(data.damage) }
}

export function createParalysisResistActor(
  id: number,
  targetId: number,
  levelId: LevelId | null,
  now: number,
  damage: number,
): Mutable<ActorState> {
  return {
    id,
    typeId: PARALYSIS_RESIST_ACTOR_TYPE_ID,
    kind: 'buff',
    levelId,
    time: now,
    priority: -30,
    active: true,
    components: [paralysisResistComponent(targetId, damage) as Mutable<ComponentState>],
  }
}