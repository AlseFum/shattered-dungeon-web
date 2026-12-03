/**
 * `Light` FlavourBuff — the hero's `max(6, Level.viewDistance)` vision buff.
 *
 * Extracted from `engine.ts` (`lightTorch`) so Torch and `Radiance` share it:
 * upstream `Light.attachTo` calls `Dungeon.observe()`, so every duration change
 * refreshes the hero FOV. `affect` sets the remaining duration, `prolong` adds
 * to it.
 */
import type { Engine } from './engine'
import { type Mutable, type ActorState, type ComponentState } from './contracts'

export const LIGHT_BUFF_TYPE = 'buff:light'

export function lightBuffImpl(this: Engine, targetId: number): Mutable<ActorState> | undefined {
  return this.w.actors.find(actor => actor.active && actor.typeId === LIGHT_BUFF_TYPE && actor.components[0]?.data.targetId === targetId)
}

function attachLight(engine: Engine, targetId: number, turns: number): void {
  const id = engine.w.scheduler.nextActorId++
  const target = engine.actorById(targetId)
  const actor: Mutable<ActorState> = {
    id, typeId: LIGHT_BUFF_TYPE, kind: 'buff',
    levelId: target?.levelId ?? engine.w.hero.levelId,
    time: engine.w.scheduler.now, priority: -30, active: true,
    components: [{ typeId: 'engine:light', version: 1, data: { targetId, left: turns } }],
  }
  engine.w.actors.push(actor)
  if (target) target.buffIds.push(id)
  engine.w.scheduler.actorOrder.push(id)
}

function lightTurns(actor: Mutable<ActorState>): number {
  return Number(actor.components[0]?.data.left ?? 0)
}

function setLightTurns(actor: Mutable<ActorState>, turns: number): void {
  const component = actor.components[0] as Mutable<ComponentState>
  ;(component.data as Mutable<{ left: number }>).left = turns
}

/** `Buff.affect(char, Light.class, turns)`: sets the remaining duration. */
export function affectLightImpl(this: Engine, turns: number, targetId = this.w.hero.id): void {
  const existing = lightBuffImpl.call(this, targetId)
  if (existing) setLightTurns(existing, turns)
  else attachLight(this, targetId, turns)
  this.refreshVision()
}

/** `Buff.prolong(char, Light.class, turns)`: adds to the remaining duration. */
export function prolongLightImpl(this: Engine, turns: number, targetId = this.w.hero.id): void {
  const existing = lightBuffImpl.call(this, targetId)
  if (existing) setLightTurns(existing, lightTurns(existing) + turns)
  else attachLight(this, targetId, turns)
  this.refreshVision()
}