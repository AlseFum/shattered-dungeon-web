/**
 * `items/weapon/Weapon.Augment` factors for thrown weapons at the pinned
 * upstream commit:
 *   SPEED  (damage 0.7, delay 2/3)
 *   DAMAGE (damage 1.5, delay 5/3)
 *   NONE   (1, 1)
 *
 * `MissileWeapon.damageRoll` rounds `augment.damageFactor(super.damageRoll)`,
 * and `durabilityPerUse` divides the use count by `augment.delayFactor(1f)`.
 */
import type { ItemState } from './contracts'

export type WeaponAugment = 'none' | 'speed' | 'damage'

export function weaponAugmentOf(item: Pick<ItemState, 'components'>): WeaponAugment {
  // Melee weapons store augment on content:weapon; missiles store it on
  // content:missile. Older missile saves omit the field (= NONE).
  const augment = item.components.find(component => component.typeId === 'content:weapon' || component.typeId === 'content:missile')?.data.augment
  return augment === 'speed' || augment === 'damage' ? augment : 'none'
}

export function missileDamageFactor(augment: WeaponAugment): number {
  return augment === 'damage' ? 1.5 : augment === 'speed' ? 0.7 : 1
}

/** `1 / augment.delayFactor(1f)`: more uses when speed-augmented. */
export function missileDurabilityMultiplier(augment: WeaponAugment): number {
  return augment === 'speed' ? 1.5 : augment === 'damage' ? 0.6 : 1
}
