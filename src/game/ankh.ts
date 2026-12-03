/**
 * Ankh resurrection and the `LostInventory` slice.
 *
 * Upstream sources:
 *   items/Ankh.java                       bless flag, value()
 *   actors/hero/Hero.java                 die() ankh branch, resurrect()
 *   scenes/InterlevelScene.java           resurrect() respawn/pack rules
 *   items/LostBackpack.java               doPickUp recovery
 *   actors/buffs/LostInventory.java       belongings.lostInventory gate
 *   windows/WndResurrect.java             title/message/confirm + kept items
 *   actors/hero/Belongings.java           lostInventory()/weapon()/armor()/...
 *
 * This module is pure (no Engine/Vue/DOM): the carried-ankh choice, the
 * versioned `engine:lost-inventory` systems codec, and the equipment-plan rule.
 * Engine wiring lives in `engine-ankh.ts`.
 *
 * Deviation (explicit, requested by the port owner): `WndResurrect`'s two item
 * buttons are not reproduced. The current weapon and armor are always kept and
 * every other equipped slot is emptied into the backpack with its slot recorded
 * here, instead of gating every belongings accessor behind `lostInventory`.
 */
import type { ComponentState, EquipmentSlot, ItemId, ItemState } from './contracts'

export const ANKH_TYPE_ID = 'item:ankh' as const
export const ANKH_CONTENT_COMPONENT = 'content:ankh' as const
export const LOST_BACKPACK_TYPE_ID = 'item:lost-backpack' as const
/** Versioned systems codec for the equipment retired by an unblessed ankh. */
export const LOST_INVENTORY_COMPONENT_ID = 'engine:lost-inventory' as const

/** `WndResurrect.instance` marker: the dialog owns the pending request. */
export const RESURRECT_REQUEST_PREFIX = 'resurrect|' as const
export const RESURRECT_CONFIRM_OPTION = 'confirm' as const
/** `windows.wndresurrect.*` (assets/messages/windows/windows.properties). */
export const RESURRECT_TITLE_KEY = 'windows.wndresurrect.title'
export const RESURRECT_MESSAGE_KEY = 'windows.wndresurrect.message'
export const RESURRECT_CONFIRM_KEY = 'windows.wndresurrect.confirm'
/** `Hero.resurrect`: `Buff.affect(this, Invisibility.class, 3f)`. */
export const RESURRECT_INVISIBILITY_TURNS = 3

export const EQUIPMENT_SLOTS: readonly EquipmentSlot[] = Object.freeze([
  'weapon', 'second-weapon', 'armor', 'artifact', 'misc', 'ring',
])

/**
 * `WndResurrect` starts from `belongings.weapon()` and `belongings.armor()`;
 * this port keeps exactly those two slots instead of offering a selection.
 */
export const LOST_INVENTORY_KEPT_SLOTS: readonly EquipmentSlot[] = Object.freeze(['weapon', 'armor'])

export type LostInventorySlots = Readonly<Partial<Record<EquipmentSlot, ItemId>>>

export function isEquipmentSlot(value: string): value is EquipmentSlot {
  return (EQUIPMENT_SLOTS as readonly string[]).includes(value)
}

/** `Ankh.isBlessed()`. */
export function ankhBlessed(item: ItemState): boolean {
  return item.components.some(component => component.typeId === ANKH_CONTENT_COMPONENT && component.data.blessed === true)
}

/**
 * `Hero.die`'s ankh search over `belongings.getAllItems(Ankh.class)`:
 * the first carried ankh wins, but any blessed one replaces it.
 */
export function chooseCarriedAnkh(items: readonly ItemState[], heroId: number): ItemState | null {
  let chosen: ItemState | null = null
  for (const item of items) {
    if (item.typeId !== ANKH_TYPE_ID) continue
    if (item.location.kind !== 'inventory' && item.location.kind !== 'equipped') continue
    if (item.location.ownerId !== heroId) continue
    if (chosen === null || ankhBlessed(item)) chosen = item
  }
  return chosen
}

/**
 * Equipment that becomes unusable on resurrection. Upstream marks the two
 * `WndResurrect` items `keptThoughLostInvent = true`; the remaining slots stay
 * equipped but every accessor returns null. This port empties them instead and
 * records their item id so `LostBackpack.doPickUp` can restore the exact slots.
 */
export function planLostInventory(
  equipment: Readonly<Record<EquipmentSlot, ItemId | null>>,
  kept: readonly EquipmentSlot[] = LOST_INVENTORY_KEPT_SLOTS,
): LostInventorySlots {
  const slots: Partial<Record<EquipmentSlot, ItemId>> = {}
  for (const slot of EQUIPMENT_SLOTS) {
    if (kept.includes(slot)) continue
    const id = equipment[slot]
    if (id !== null && id !== undefined) slots[slot] = id
  }
  return slots
}

export interface LostInventoryData {
  readonly slots: LostInventorySlots
}

export function lostInventoryComponent(slots: LostInventorySlots): ComponentState {
  return { typeId: LOST_INVENTORY_COMPONENT_ID, version: 1, data: { slots: { ...slots } } }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads the persisted codec; `null` when absent or malformed. */
export function readLostInventoryComponent(components: readonly ComponentState[]): LostInventoryData | null {
  const component = components.find(entry => entry.typeId === LOST_INVENTORY_COMPONENT_ID)
  if (!component || component.version !== 1) return null
  const raw = component.data.slots
  if (!isPlainRecord(raw)) return null
  const slots: Partial<Record<EquipmentSlot, ItemId>> = {}
  for (const [slot, id] of Object.entries(raw)) {
    if (!isEquipmentSlot(slot) || typeof id !== 'string' || id.length === 0) return null
    slots[slot] = id
  }
  return { slots }
}

/** Codec shape validation, registered in `engine-save.builtinCodecs`. */
export function validateLostInventoryComponent(component: { typeId: string; version: number; data: Record<string, unknown> }): boolean {
  if (component.typeId !== LOST_INVENTORY_COMPONENT_ID || component.version !== 1) return false
  const raw = component.data.slots
  if (!isPlainRecord(raw)) return false
  return Object.entries(raw).every(([slot, id]) => isEquipmentSlot(slot) && typeof id === 'string' && id.length > 0)
}
