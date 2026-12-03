/** `VaultFinalRoom` persistent trigger state and room paint metadata. */
import type { ComponentState, MapState } from './contracts'
import type { LevelContext } from './rooms/room'

export const VAULT_FINAL_COMPONENT_ID = 'engine:vault-final'

export interface VaultFinalData {
  readonly entryDoor: number
  readonly lockedDoor: number
  readonly bossCell: number
  readonly warnState: number
  readonly lockTriggered: boolean
}

export function vaultFinalComponent(level: LevelContext): ComponentState | null {
  const final = level.vaultFinal
  if (!final) return null
  return {
    typeId: VAULT_FINAL_COMPONENT_ID, version: 1,
    data: { entryDoor: final.entryDoor, lockedDoor: final.lockedDoor, bossCell: final.bossCell, warnState: 0, lockTriggered: false },
  }
}

export function readVaultFinal(map: MapState): { readonly component: ComponentState; readonly data: VaultFinalData } | null {
  const component = map.components.find(entry => entry.typeId === VAULT_FINAL_COMPONENT_ID)
  if (!component) return null
  const data = component.data as unknown as VaultFinalData
  return { component, data }
}

export function validateVaultFinalComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
  if (component.typeId !== VAULT_FINAL_COMPONENT_ID || component.version !== 1) return false
  const d = component.data
  const cell = (value: unknown): boolean => Number.isSafeInteger(value) && Number(value) >= 0
  return cell(d.entryDoor) && cell(d.lockedDoor) && cell(d.bossCell)
    && Number.isSafeInteger(d.warnState) && Number(d.warnState) >= 0 && Number(d.warnState) <= 2
    && typeof d.lockTriggered === 'boolean'
}
