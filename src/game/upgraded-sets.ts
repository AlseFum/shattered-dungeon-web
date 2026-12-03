/**
 * `MissileWeapon.UpgradedSetTracker` (pinned upstream commit):
 *   - `MissileWeapon.upgrade()` records `levelThresholds[setID] = trueLevel()+1`,
 *     resets durability/extraThrownLeft and restores `defaultQuantity()`;
 *   - `doPickUp` dusts a same-set missile whose true level is below that
 *     threshold (`quantity(0)` after a sound + one turn).
 *
 * The Web port stores the thresholds in `engine:upgraded-sets` instead of a
 * hero Buff; it persists with the save.
 */
import type { Mutable, ComponentState, WorldState, ItemState } from './contracts'
import type { ItemDefinition } from './content'

export const UPGRADED_SETS_COMPONENT_ID = 'engine:upgraded-sets' as const

export interface UpgradedSetsState {
  readonly thresholds: Readonly<Record<string, number>>
}

export function upgradedSetsComponent(thresholds: Readonly<Record<string, number>>): ComponentState {
  return { typeId: UPGRADED_SETS_COMPONENT_ID, version: 1, data: { thresholds: { ...thresholds } } }
}

export function validateUpgradedSetsComponent(component: ComponentState): boolean {
  if (component.typeId !== UPGRADED_SETS_COMPONENT_ID || component.version !== 1) return false
  const thresholds = component.data.thresholds
  if (typeof thresholds !== 'object' || thresholds === null || Array.isArray(thresholds)) return false
  return Object.values(thresholds as Record<string, unknown>).every(value =>
    Number.isSafeInteger(value) && Number(value) >= 0)
}

export function readUpgradedSets(world: Pick<WorldState, 'systems'>): UpgradedSetsState {
  const component = world.systems.find(entry => entry.typeId === UPGRADED_SETS_COMPONENT_ID)
  if (!component || !validateUpgradedSetsComponent(component)) return { thresholds: {} }
  return { thresholds: { ...(component.data.thresholds as Record<string, number>) } }
}

export function writeUpgradedSets(world: Mutable<WorldState>, state: UpgradedSetsState): void {
  const systems = world.systems as ComponentState[]
  const index = systems.findIndex(entry => entry.typeId === UPGRADED_SETS_COMPONENT_ID)
  const component = upgradedSetsComponent(state.thresholds)
  if (index >= 0) systems[index] = component
  else systems.push(component)
}

export function missileSetId(item: Pick<ItemState, 'components'>): string | null {
  const component = item.components.find(entry => entry.typeId === 'content:missile')
  const setID = component?.data.setID
  return typeof setID === 'string' && /^\d+$/.test(setID) ? setID : null
}

export function recordMissileUpgrade(world: Mutable<WorldState>, item: Pick<ItemState, 'components' | 'level'>): void {
  const setID = missileSetId(item)
  if (setID === null) return
  const state = readUpgradedSets(world)
  writeUpgradedSets(world, { thresholds: { ...state.thresholds, [setID]: item.level + 1 } })
}

/** `UpgradedSetTracker.pickupValid`: false means the missile turns to dust. */
export function missilePickupValid(world: Pick<WorldState, 'systems'>, item: Pick<ItemState, 'components' | 'level'>): boolean {
  const setID = missileSetId(item)
  if (setID === null) return true
  const threshold = readUpgradedSets(world).thresholds[setID]
  return threshold === undefined || item.level >= threshold
}

/** `upgrade()` field resets for a missile weapon; returns the patched item. */
export function resetMissileAfterUpgrade(item: ItemState, definition: ItemDefinition): ItemState {
  if (definition.weapon?.weaponClass !== 'missile') return item
  const components = item.components.map(component => component.typeId === 'content:missile'
    ? { ...component, data: { ...component.data, durability: definition.weapon!.durability ?? 100, extraThrownLeft: false } }
    : component)
  return { ...item, quantity: definition.weapon.defaultQuantity ?? 1, components }
}
