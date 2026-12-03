import type { ArmorAbilityId, ComponentState, ContentId, HeroClass, ItemId, ItemState, Mutable } from './contracts'
import { ITEM_IDS } from './content-ids'

// Kept as literals so this module stays dependency-free like content-ids.ts.
// They mirror CONTENT_CODEC_IDS.armor / .sealAttachment.
const ARMOR_CODEC: ContentId = 'content:armor'
const SEAL_ATTACHMENT_CODEC: ContentId = 'content:seal-attachment'

export const ARMOR_CHARGE_MAX = 100
export const ARMOR_CHARGE_START = 50
export const ARMOR_CHARGE_PER_TURN = 0.2

/** Upstream ArmorAbility.baseChargeUse values for the implemented abilities. */
export const ARMOR_ABILITY_COST: Readonly<Record<ArmorAbilityId, number>> = Object.freeze({
  ratmogrify: 35,
  'heroic-leap': 35,
  shockwave: 35,
  'wild-magic': 25,
  'shadow-clone': 35,
  'natures-power': 35,
  'elemental-strike': 25,
  trinity: 25,
  endure: 50,
  'elemental-blast': 35,
  'warp-beacon': 35,
  'smoke-bomb': 50,
  'death-mark': 25,
  'spectral-blades': 25,
  'spirit-hawk': 35,
  feint: 35,
  challenge: 50,
  'power-of-many': 35,
  'ascended-form': 50,
})

export function heroicEnergyMultiplier(points: number): number {
  return [1, 0.88, 0.77, 0.68, 0.6][Math.min(4, Math.max(0, points))] ?? 1
}

export function armorAbilityCost(ability: ArmorAbilityId | undefined, heroicEnergyPoints = 0): number {
  const base = ability ? ARMOR_ABILITY_COST[ability] ?? 35 : 35
  return base * heroicEnergyMultiplier(heroicEnergyPoints)
}

/**
 * `ClassArmor.upgrade` picks the subclass by `owner.heroClass`, so the crown
 * always produces the hero's own class armor even when the source armor tier
 * differs.
 */
export const CLASS_ARMOR_BY_HERO_CLASS: Readonly<Record<HeroClass, ContentId>> = Object.freeze({
  warrior: ITEM_IDS.warriorArmor,
  duelist: ITEM_IDS.duelistArmor,
  mage: ITEM_IDS.mageArmor,
  rogue: ITEM_IDS.rogueArmor,
  huntress: ITEM_IDS.huntressArmor,
  cleric: ITEM_IDS.clericArmor,
})

/** `HeroClass.armorAbilities()` order from the pinned upstream commit. */
export const ARMOR_ABILITIES_BY_HERO_CLASS: Readonly<Record<HeroClass, readonly ArmorAbilityId[]>> = Object.freeze({
  warrior: Object.freeze(['heroic-leap', 'shockwave', 'endure'] as const),
  mage: Object.freeze(['elemental-blast', 'wild-magic', 'warp-beacon'] as const),
  rogue: Object.freeze(['smoke-bomb', 'death-mark', 'shadow-clone'] as const),
  huntress: Object.freeze(['spectral-blades', 'natures-power', 'spirit-hawk'] as const),
  duelist: Object.freeze(['challenge', 'elemental-strike', 'feint'] as const),
  cleric: Object.freeze(['ascended-form', 'trinity', 'power-of-many'] as const),
})

const CLASS_ARMOR_TYPES: ReadonlySet<ItemId> = new Set(Object.values(CLASS_ARMOR_BY_HERO_CLASS))

/** The six `ClassArmor` subclasses; ordinary tier 1-5 armor is not included. */
export function isClassArmor(typeId: ContentId): boolean {
  return CLASS_ARMOR_TYPES.has(typeId)
}

export function classArmorType(heroClass: HeroClass): ContentId {
  return CLASS_ARMOR_BY_HERO_CLASS[heroClass]
}

export function classArmorAbilities(heroClass: HeroClass): readonly ArmorAbilityId[] {
  return ARMOR_ABILITIES_BY_HERO_CLASS[heroClass]
}

/**
 * Command-level armor-ability entries. Upstream armor abilities are only
 * reachable through the equipped `ClassArmor` item, so the engine can use this
 * list for a single "is the class armor worn?" guard before dispatch. Subclass
 * spells/talents (searing-light, body-form, ...) are intentionally not here.
 */
export const ARMOR_ABILITY_COMMANDS: ReadonlySet<string> = new Set([
  'ratmogrify', 'heroic-leap', 'shockwave', 'wild-magic', 'shadow-clone',
  'natures-power', 'elemental-strike', 'trinity', 'elemental-blast', 'smoke-bomb',
  'spectral-blades', 'feint', 'power-of-many', 'endure', 'warp-beacon',
  'warp-beacon-clear', 'death-mark', 'spirit-hawk', 'challenge', 'ascended-form',
])

/**
 * `ClassArmor.upgrade(owner, armor)` state transfer. Upstream creates a fresh
 * ClassArmor, then copies trueLevel/tier/augment/glyph/seal/glyphHardened/
 * cursed/curseInfusionBonus/masteryPotionBonus and the identification state.
 * `usesLeftToID` and `availableUsesToID` are deliberately not copied; the new
 * ClassArmor keeps the Armor constructor defaults.
 */
export interface ClassArmorUpgrade {
  readonly level: number
  readonly tier: number
  readonly augment: string
  readonly glyph: string | null
  readonly glyphHardened: boolean
  readonly curseInfusionBonus: boolean
  readonly masteryPotionBonus: boolean
  readonly seal: ComponentState | null
  readonly cursed: boolean
  readonly identified: boolean
  readonly levelKnown: boolean
  readonly cursedKnown: boolean
}

export function readClassArmorUpgrade(source: ItemState): ClassArmorUpgrade {
  const armor = source.components.find(component => component.typeId === ARMOR_CODEC)
  const seal = source.components.find(component => component.typeId === SEAL_ATTACHMENT_CODEC)
  // `ClassArmor.upgrade` calls `identify()` only when the source knows both its
  // level and curse; otherwise it keeps the source's levelKnown and forces
  // cursedKnown. `identified` is the Web type-identity flag (the counterpart of
  // `Item.isIdentified()` is levelKnown/cursedKnown), so it is carried over
  // unchanged instead of being coupled to level/curse knowledge.
  return {
    level: source.level,
    tier: Number(armor?.data.tier ?? 1),
    augment: typeof armor?.data.augment === 'string' ? armor.data.augment : 'none',
    glyph: typeof armor?.data.glyph === 'string' ? armor.data.glyph : null,
    glyphHardened: armor?.data.glyphHardened === true,
    curseInfusionBonus: armor?.data.curseInfusionBonus === true,
    masteryPotionBonus: armor?.data.masteryPotionBonus === true,
    seal: seal === undefined ? null : { typeId: seal.typeId, version: seal.version, data: { ...seal.data } },
    cursed: source.cursed,
    identified: source.identified,
    levelKnown: source.levelKnown,
    cursedKnown: true,
  }
}

/**
 * Applies `readClassArmorUpgrade` to a freshly created ClassArmor ItemState.
 * Item identity (the Web item id) is deliberately owned by the caller; the
 * engine reuses the source id so equipment and container references stay valid.
 */
export function applyClassArmorUpgrade(target: Mutable<ItemState>, source: ItemState): void {
  const upgrade = readClassArmorUpgrade(source)
  const components = target.components as Mutable<ComponentState>[]
  const armor = components.find(component => component.typeId === ARMOR_CODEC)
  if (armor !== undefined) {
    armor.data.tier = upgrade.tier
    armor.data.augment = upgrade.augment
    armor.data.glyph = upgrade.glyph
    armor.data.glyphHardened = upgrade.glyphHardened
    armor.data.curseInfusionBonus = upgrade.curseInfusionBonus
    armor.data.masteryPotionBonus = upgrade.masteryPotionBonus
  }
  const sealIndex = components.findIndex(component => component.typeId === SEAL_ATTACHMENT_CODEC)
  if (sealIndex >= 0) components.splice(sealIndex, 1)
  if (upgrade.seal !== null) components.push({ typeId: upgrade.seal.typeId, version: upgrade.seal.version, data: { ...upgrade.seal.data } } as Mutable<ComponentState>)
  target.level = upgrade.level
  target.cursed = upgrade.cursed
  target.identified = upgrade.identified
  target.levelKnown = upgrade.levelKnown
  target.cursedKnown = upgrade.cursedKnown
}
