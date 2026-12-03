/**
 * `actors/buffs/Doom.java`: a permanent NEGATIVE marker applied by
 * `WandOfCorruption.corruptEnemy` when the enemy is immune to Corruption
 * (BOSS/MINIBOSS/STATIC). It has no `act()` and no timer; the port models it as
 * an actor so save/load and `Char.isImmune`-style checks see an attached buff.
 */
import type { ActorId, ComponentState } from './contracts'

export const DOOM_ACTOR_TYPE_ID = 'buff:doom' as const
export const DOOM_COMPONENT_ID = 'engine:doom' as const

export interface DoomState {
  readonly targetId: ActorId
}

export function doomComponent(state: DoomState): ComponentState {
  return { typeId: DOOM_COMPONENT_ID, version: 1, data: { targetId: state.targetId } }
}

export function readDoomState(data: Record<string, unknown>): DoomState | null {
  const targetId = data.targetId
  return Number.isSafeInteger(targetId) ? { targetId: targetId as ActorId } : null
}