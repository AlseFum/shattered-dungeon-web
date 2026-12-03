import type { ItemState, Mutable } from './contracts'

export interface SpawnedItemAffix {
	readonly enchantment?: string
	readonly glyph?: string
}

/**
 * `createItem` has no affix option. Room generators carry the rolled runtime
 * affix id on the spawn instead, matching how Vault materialization applies
 * `Weapon.enchant()` / `Armor.inscribe()` metadata.
 */
export function applySpawnedItemAffix(item: ItemState, affix: SpawnedItemAffix): void {
	if (affix.enchantment !== undefined) {
		const component = item.components.find(entry => entry.typeId === 'content:weapon')
		if (component) (component.data as Mutable<Record<string, unknown>>).enchantment = affix.enchantment
	}
	if (affix.glyph !== undefined) {
		const component = item.components.find(entry => entry.typeId === 'content:armor')
		if (component) (component.data as Mutable<Record<string, unknown>>).glyph = affix.glyph
	}
}
