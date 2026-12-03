/**
 * City-side belongings storage used by the Imp v4 vault entry flow
 * (`EscapeCrystal.storeHeroBelongings` / `restoreHeroBelongings`).
 *
 * Stored as a map component on the City floor so save/restore preserves the
 * exact item states and equipment layout. The escaped crystal's `storedItems`
 * bundle upstream is equivalent for one vault trip at a time.
 */
import type { ComponentState, EquipmentSlot, ItemState, MapState } from './contracts'

export const VAULT_STORAGE_COMPONENT_ID = 'engine:imp-vault-storage'
export const VAULT_STORAGE_VERSION = 1

export interface VaultStorageData {
  readonly items: readonly ItemState[]
  readonly equipment: Readonly<Record<EquipmentSlot, string | null>>
  readonly gold: number
  readonly innerEnergy: number
  readonly temporaryItemIds: readonly string[]
}

export function readVaultStorage(map: MapState): { readonly component: ComponentState; readonly data: VaultStorageData } | null {
  const component = map.components.find(entry => entry.typeId === VAULT_STORAGE_COMPONENT_ID)
  if (!component) return null
  return { component, data: component.data as unknown as VaultStorageData }
}

export function validateVaultStorageComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
  if (component.typeId !== VAULT_STORAGE_COMPONENT_ID || component.version !== VAULT_STORAGE_VERSION) return false
  const d = component.data
  const item = (value: unknown): boolean => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const entry = value as Record<string, unknown>
    return typeof entry.id === 'string' && typeof entry.typeId === 'string'
      && Number.isSafeInteger(entry.quantity) && Number(entry.quantity) > 0
      && Number.isSafeInteger(entry.level)
      && !!entry.location && typeof entry.location === 'object'
  }
  const equipment = d.equipment as Record<string, unknown> | undefined
  return Array.isArray(d.items) && d.items.every(item)
    && !!equipment && Object.values(equipment).every(value => value === null || typeof value === 'string')
    && Number.isSafeInteger(d.gold) && Number(d.gold) >= 0
    && typeof d.innerEnergy === 'number' && Number.isFinite(d.innerEnergy) && d.innerEnergy >= 0
    && Array.isArray(d.temporaryItemIds) && d.temporaryItemIds.every(value => typeof value === 'string')
}
