/**
 * `MonkEnergy.MonkAbility.UnarmedAbilityTracker`: while a Monk ability attack
 * is resolving, the hero uses the plain STR-based unarmed roll instead of the
 * equipped weapon or Ring of Force. The tracker also disables the
 * precise-assault / liquid-agility accuracy bonuses, zeroes the defender's
 * damage reduction and makes floating damage use the no-block icon.
 *
 * `FlurryEmpowerTracker` is folded into the same actor: only an empowered
 * Flurry keeps the weapon enchantment on its two strikes.
 */
import type { ActorId, ActorState, ComponentState, JsonObject, LevelId, WorldState } from './contracts'

export const MONK_UNARMED_ABILITY_ACTOR_TYPE_ID = 'buff:monk-unarmed-ability' as const
export const MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID = 'engine:monk-unarmed-ability' as const

export interface MonkUnarmedAbilityState {
  readonly empowered: boolean
}

export function readMonkUnarmedAbilityComponent(component: Pick<ComponentState, 'typeId' | 'version' | 'data'>): MonkUnarmedAbilityState | null {
  if (component.typeId !== MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID || component.version !== 1) return null
  const targetId = component.data.targetId
  if (typeof targetId !== 'number' || !Number.isInteger(targetId) || targetId <= 0) return null
  if (component.data.empowered !== true && component.data.empowered !== false) return null
  return { empowered: component.data.empowered }
}

export function monkUnarmedAbilityState(actors: readonly ActorState[], targetId: ActorId): MonkUnarmedAbilityState | null {
  for (const actor of actors) {
    if (!actor.active || actor.typeId !== MONK_UNARMED_ABILITY_ACTOR_TYPE_ID) continue
    const component = actor.components.find(part => part.typeId === MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID)
    if (!component || Number(component.data.targetId) !== targetId) continue
    return readMonkUnarmedAbilityComponent(component)
  }
  return null
}

/** Active tracker on the hero. */
export function monkUnarmedAbilityActive(world: WorldState): boolean {
  return monkUnarmedAbilityState(world.actors, world.hero.id) !== null
}

/** `FlurryEmpowerTracker` folded into the active tracker. */
export function monkUnarmedAbilityEmpowered(world: WorldState): boolean {
  return monkUnarmedAbilityState(world.actors, world.hero.id)?.empowered === true
}

export function monkUnarmedAbilityComponent(targetId: ActorId, state: MonkUnarmedAbilityState): ComponentState {
  const data: JsonObject = { targetId, empowered: state.empowered }
  return { typeId: MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID, version: 1, data }
}

export function createMonkUnarmedAbilityActor(id: ActorId, targetId: ActorId, levelId: LevelId | null, time: number, state: MonkUnarmedAbilityState): ActorState {
  return {
    id,
    typeId: MONK_UNARMED_ABILITY_ACTOR_TYPE_ID,
    kind: 'buff',
    levelId,
    time,
    priority: -30,
    active: true,
    components: [monkUnarmedAbilityComponent(targetId, state)],
  }
}
