/**
 * `VaultLevel.createMob` / `returnMob` mob deck at the pinned commit
 * (levels/VaultLevel.java):
 *
 *   T1Mobs = [VaultSkeleton, VaultDM100]
 *   T2Mobs = [VaultShaman, VaultDM200, VaultGhoul]
 *   T3Mobs = [VaultElemental, VaultGolem]
 *
 * A fresh deck is 2×T1 + one random T1 + T2 + 2×T3 + one random T3, then
 * `Random.shuffle`. `VaultElemental` is resolved with `random()` the moment it
 * is drawn (Float: <0.4 Fire, <0.8 Frost, else Shock). Rejected classes go
 * back to the front through `returnMob`, already resolved, so they do not
 * consume the elemental Float again.
 */
import { MOB_IDS } from './content-ids'
import type { ContentId } from './contracts'

/** `VaultElemental.class` placeholder in the upstream T3 array. */
export const VAULT_ELEMENTAL_SLOT = 'vault-elemental' as const
export type VaultMobSlot = ContentId | typeof VAULT_ELEMENTAL_SLOT

export const VAULT_T1_MOBS: readonly ContentId[] = Object.freeze([MOB_IDS.vaultSkeleton, MOB_IDS.vaultDM100])
export const VAULT_T2_MOBS: readonly ContentId[] = Object.freeze([MOB_IDS.vaultShaman, MOB_IDS.vaultDM200, MOB_IDS.vaultGhoul])
/** Upstream `T3Mobs = {VaultElemental.class, VaultGolem.class}` (elemental resolved on draw). */
export const VAULT_T3_SLOTS: readonly VaultMobSlot[] = Object.freeze([VAULT_ELEMENTAL_SLOT, MOB_IDS.vaultGolem])

export interface VaultDeckRandom {
  Int(bound: number): number
  Float(): number
  shuffle<T>(array: T[]): void
}

/** `VaultElemental.random()`: the vault's fire/frost/shock split. */
export function randomVaultElemental(random: Pick<VaultDeckRandom, 'Float'>): ContentId {
  const roll = random.Float()
  if (roll < 0.4) return MOB_IDS.vaultFireElemental
  if (roll < 0.8) return MOB_IDS.vaultFrostElemental
  return MOB_IDS.vaultShockElemental
}

/** `VaultLevel.createMob`: build and shuffle the 9-slot deck. */
export function createVaultMobDeck(random: VaultDeckRandom): VaultMobSlot[] {
  const deck: VaultMobSlot[] = [
    ...VAULT_T1_MOBS,
    VAULT_T1_MOBS[random.Int(VAULT_T1_MOBS.length)]!,
    ...VAULT_T2_MOBS,
    ...VAULT_T3_SLOTS,
    VAULT_T3_SLOTS[random.Int(VAULT_T3_SLOTS.length)]!,
  ]
  random.shuffle(deck)
  return deck
}

/**
 * Draw the head of the deck (upstream removes index 0). The caller owns the
 * returned deck; passing an empty deck rebuilds it first, like `createMob`.
 */
export function drawVaultMob(random: VaultDeckRandom, deck: readonly VaultMobSlot[]): { readonly typeId: ContentId; readonly deck: VaultMobSlot[] } {
  let slots: VaultMobSlot[] = deck.length > 0 ? [...deck] : createVaultMobDeck(random)
  const first = slots[0]!
  slots = slots.slice(1)
  // The abstract slot can survive a shuffle only as the literal placeholder.
  const typeId = first === VAULT_ELEMENTAL_SLOT ? randomVaultElemental(random) : first
  return { typeId, deck: slots }
}

/** `VaultLevel.returnMob`: rejected concrete classes go back to the front. */
export function returnVaultMob(deck: readonly VaultMobSlot[], typeId: ContentId): VaultMobSlot[] {
  return [typeId, ...deck]
}

/** The deck tier used by room treasure drops (elementals count as T3). */
export function vaultMobTier(typeId: ContentId): 1 | 2 | 3 {
  if (VAULT_T1_MOBS.includes(typeId)) return 1
  if (VAULT_T2_MOBS.includes(typeId)) return 2
  return 3
}
