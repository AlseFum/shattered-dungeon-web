/*
 * Read-only WndInfoItem-style stat lines for the item detail panel.
 * Uses the same ported formulas as the engine/content helpers; never mutates.
 */
import type { ItemState } from '../../game/contracts'
import { ITEM_DEFINITIONS_MAP, armorDrRange, weaponDamage, weaponStrengthRequirement, type ItemDefinition } from '../../game/content'

export interface ItemStatLine { readonly label: string; readonly value: string }

/** `Artifact.status()`: `charge/cap`, raw charge when cap is zero, or null. */
export function artifactStatusText(item: ItemState): string | null {
  const definition = ITEM_DEFINITIONS_MAP.get(item.typeId) as ItemDefinition | undefined
  const artifact = definition?.artifact
  if (!artifact) return null
  const component = item.components.find(entry => entry.typeId === 'content:artifact')
  if (!component) return null
  const charge = Math.max(0, Math.trunc(Number(component.data.charge ?? 0)))
  const level = Math.max(0, item.level)
  const cap = item.typeId === 'item:skeleton-key' ? 3 + Math.trunc(level / 2)
    : item.typeId === 'item:holy-tome' ? Math.min(level + 3, 10)
    : item.typeId === 'item:master-thieves-armband' ? 5 + Math.trunc(level / 2)
    : artifact.chargeCap
  if (cap > 0) return `${charge}/${cap}`
  return charge !== 0 ? String(charge) : null
}

export function itemStatLines(item: ItemState): ItemStatLine[] {
  const definition = ITEM_DEFINITIONS_MAP.get(item.typeId) as ItemDefinition | undefined
  if (!definition) return []
  const level = item.levelKnown ? Math.max(0, item.level) : 0
  const lines: ItemStatLine[] = []
  const artifactStatus = artifactStatusText(item)
  if (artifactStatus !== null) lines.push({ label: '充能', value: artifactStatus })
  if (definition.weapon) {
    const damage = weaponDamage(item.typeId, level)
    lines.push({ label: '伤害', value: `${damage.min}–${damage.max}` })
    lines.push({ label: '力量需求', value: String(weaponStrengthRequirement(item.typeId, level) - (item.components.find(component => component.typeId === 'content:weapon')?.data.masteryPotionBonus === true ? 2 : 0)) })
    if (definition.weapon.reach > 1) lines.push({ label: '攻击距离', value: String(definition.weapon.reach) })
  }
  if (definition.armor) {
    const dr = armorDrRange(item.typeId, level)
    lines.push({ label: '护甲', value: `${dr.min}–${dr.max}` })
    lines.push({ label: '力量需求', value: String(definition.armor.strength.base + Math.round(definition.armor.strength.tierFactor)) })
  }
  if (definition.wand) {
    lines.push({ label: '充能', value: `${item.charges ?? 0}/${definition.wand.maxCharges}` })
    lines.push({ label: '伤害', value: `${definition.wand.damageMinBase}–${definition.wand.damageMaxBase}` })
  }
  if (definition.food) lines.push({ label: '饱食度', value: String(definition.food.energy) })
  if (definition.potion) lines.push({ label: '效果', value: definition.potion.effectDescription })
  return lines
}
