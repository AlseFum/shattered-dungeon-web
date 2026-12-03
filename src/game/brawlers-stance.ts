/**
 * `RingOfForce.BrawlersStance` (Duelist): the ring's unarmed stance, stored as
 * a hero buff so the countdown and on/off state survive save/load.
 */
import type { ActorId, ActorState, ComponentState, JsonObject, LevelId, WorldState } from './contracts'
import { ITEM_IDS } from './content-ids'
import { hasMagicImmunity } from './magic-immunity'
import { monkUnarmedAbilityActive, monkUnarmedAbilityEmpowered } from './monk-unarmed-ability'

export const BRAWLERS_STANCE_ACTOR_TYPE_ID = 'buff:brawlers-stance' as const
export const BRAWLERS_STANCE_COMPONENT_TYPE_ID = 'engine:brawlers-stance' as const
export const BRAWLERS_STANCE_MIN_TURNS = 50

export interface BrawlersStanceState {
  readonly active: boolean
  readonly minTurnsLeft: number
}

/** Fresh `BrawlersStance`: `active = true`, `minTurnsLeft = 50`. */
export function initialBrawlersStance(): BrawlersStanceState {
  return { active: true, minTurnsLeft: BRAWLERS_STANCE_MIN_TURNS }
}

/** `BrawlersStance.reset()`: turn back on and restore the full countdown. */
export function resetBrawlersStance(): BrawlersStanceState {
  return { active: true, minTurnsLeft: BRAWLERS_STANCE_MIN_TURNS }
}

/** Ring ability while the stance is active: only clears `active`. */
export function deactivateBrawlersStance(state: BrawlersStanceState): BrawlersStanceState {
  return { active: false, minTurnsLeft: state.minTurnsLeft }
}

/**
 * `BrawlersStance.act()`: decrement, then detach only once the stance is
 * inactive and the countdown has run out. An active stance never detaches.
 */
export function tickBrawlersStance(state: BrawlersStanceState): { readonly state: BrawlersStanceState; readonly detach: boolean } {
  const minTurnsLeft = state.minTurnsLeft - 1
  return { state: { active: state.active, minTurnsLeft }, detach: !state.active && minTurnsLeft <= 0 }
}

/** Extra damage for a force-ring unarmed hit while the stance is active. */
export function brawlersStanceDamageBonus(tier: number, level: number): number {
  return Math.round(3 + tier + level * ((4 + 2 * tier) / 8))
}

export function readBrawlersStanceComponent(component: Pick<ComponentState, 'typeId' | 'version' | 'data'>): BrawlersStanceState | null {
  if (component.typeId !== BRAWLERS_STANCE_COMPONENT_TYPE_ID || component.version !== 1) return null
  const targetId = Number(component.data.targetId)
  const active = component.data.active
  const minTurnsLeft = Number(component.data.minTurnsLeft)
  if (!Number.isInteger(targetId) || targetId <= 0) return null
  if (active !== true && active !== false) return null
  if (!Number.isInteger(minTurnsLeft)) return null
  return { active, minTurnsLeft }
}

export function brawlersStanceState(actors: readonly ActorState[], targetId: ActorId): BrawlersStanceState | null {
  for (const actor of actors) {
    if (!actor.active || actor.typeId !== BRAWLERS_STANCE_ACTOR_TYPE_ID) continue
    const component = actor.components.find(part => part.typeId === BRAWLERS_STANCE_COMPONENT_TYPE_ID)
    if (!component || Number(component.data.targetId) !== targetId) continue
    return readBrawlersStanceComponent(component)
  }
  return null
}

export function brawlersStanceComponent(targetId: ActorId, state: BrawlersStanceState): ComponentState {
  const data: JsonObject = { targetId, active: state.active, minTurnsLeft: state.minTurnsLeft }
  return { typeId: BRAWLERS_STANCE_COMPONENT_TYPE_ID, version: 1, data }
}

export function createBrawlersStanceActor(id: ActorId, targetId: ActorId, levelId: LevelId | null, time: number, state: BrawlersStanceState = initialBrawlersStance()): ActorState {
  return {
    id,
    typeId: BRAWLERS_STANCE_ACTOR_TYPE_ID,
    kind: 'buff',
    levelId,
    time,
    priority: -30,
    active: true,
    components: [brawlersStanceComponent(targetId, state)],
  }
}

export function equippedRingOfForce(world: WorldState): boolean {
  const ringId = world.hero.equipment.ring
  if (!ringId) return false
  return world.items.some(item => item.id === ringId && item.typeId === ITEM_IDS.ringOfForce && item.location.kind === 'equipped' && item.location.slot === 'ring')
}

/** `RingOfForce.Force` buff presence: the ring must be equipped and magic must not be immune. */
export function hasForceBuff(world: WorldState): boolean {
  return equippedRingOfForce(world) && !hasMagicImmunity(world.actors, world.hero.id)
}

/** `RingOfForce.fightingUnarmed`: a stance lets an equipped weapon use the force roll. */
export function brawlersStanceFightsUnarmed(world: WorldState): boolean {
  if (monkUnarmedAbilityActive(world)) return true
  if (!world.hero.equipment.weapon) return true
  const stance = brawlersStanceState(world.actors, world.hero.id)
  return stance !== null && stance.active && hasForceBuff(world)
}

/** `RingOfForce.unarmedGetsWeaponAugment`. */
export function brawlersStanceGetsWeaponAugment(world: WorldState): boolean {
  if (monkUnarmedAbilityActive(world)) return false
  if (!world.hero.equipment.weapon) return false
  const stance = brawlersStanceState(world.actors, world.hero.id)
  return stance !== null && stance.active && hasForceBuff(world)
}

/** `RingOfForce.unarmedGetsWeaponEnchantment`: only an empowered Flurry keeps it. */
export function brawlersStanceGetsWeaponEnchantment(world: WorldState): boolean {
  if (!world.hero.equipment.weapon) return false
  if (monkUnarmedAbilityActive(world)) return monkUnarmedAbilityEmpowered(world)
  const stance = brawlersStanceState(world.actors, world.hero.id)
  return stance !== null && stance.active
}
