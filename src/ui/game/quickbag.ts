/*
 * WndQuickBag item projection (WndQuickBag.java).
 *
 * Filters the hero's belongings exactly like the pinned window:
 *   - only items with a defaultAction (i.defaultAction() != null); equippables
 *     fill in AC_EQUIP/AC_UNEQUIP from their equipment slot, as
 *     `EquipableItem.defaultAction()` does
 *   - never bags
 *   - unequipped artifacts are skipped unless the matching "light" talent is
 *     owned (CloakOfShadows + LIGHT_CLOAK, HolyTome + LIGHT_READING)
 * Sorts equipped items first, then by Generator.Category ordering.
 *
 * `Bag.AC_OPEN` opens `new WndQuickBag(this)`, whose loop walks `bag` itself
 * instead of the whole belongings list, so a container id restricts the
 * listing to that bag's own items. An empty bag shows no window at all
 * (`!items.isEmpty()`), which the caller enforces before opening.
 *
 * The Web item panel has a finite supported action vocabulary; items whose
 * defaultAction cannot be dispatched by this UI are excluded so the quick bag
 * never shows a dead button. This gap is documented in the window note.
 */
import type { ItemState, WorldState } from '../../game/contracts'
import { ITEM_DEFINITIONS_BY_ID, type ItemDefinition, type ItemCategory } from '../../game/content'
import { pointsInTalent } from '../../game/talents'
import { ITEM_IDS } from '../../game/content-ids'
import { itemPresentation } from './presentation'

/** Generator.Category ordering used by WndQuickBag.quickBagComparator. */
const CATEGORY_ORDER: Readonly<Record<string, number>> = Object.freeze({
  trinket: 0,
  artifact: 0,
  food: 0,
  weapon: 2,
  armor: 2,
  missile: 1,
  wand: 1,
  ring: 1,
  seed: 1,
  stone: 1,
  runestone: 1,
  bomb: 1,
  potion: 8,
  scroll: 8,
  spell: 8,
  bag: 99,
})

const SUPPORTED_ACTIONS = new Set(['drink', 'read', 'eat', 'use', 'zap', 'scry', 'throw', 'shoot', 'equip', 'unequip'])

function itemCategory(definition: ItemDefinition): ItemCategory {
  return definition.category
}

function isEquipped(item: ItemState): boolean {
  return item.location.kind === 'equipped'
}

function isHeldByHero(state: WorldState, item: ItemState): boolean {
  return (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === state.hero.id
}

function artifactAllowed(state: WorldState, item: ItemState, definition: ItemDefinition): boolean {
  if (definition.category !== 'artifact') return true
  if (isEquipped(item)) return true
  if (item.typeId === ITEM_IDS.cloakOfShadows) return pointsInTalent(state.hero.talents, 'light-cloak') > 0
  if (item.typeId === ITEM_IDS.holyTome) return pointsInTalent(state.hero.talents, 'light-reading') > 0
  return false
}

/**
 * Items WndQuickBag is allowed to show, in upstream visual order.
 * `containerId === undefined` walks the whole belongings list
 * (`new WndQuickBag(null)`); a string or `null` restricts it to that container,
 * which is `new WndQuickBag(bag)` from `Bag.AC_OPEN` (`null` = backpack).
 */
export function quickBagItems(state: WorldState | null | undefined, containerId?: string | null): readonly ItemState[] {
  if (!state) return []
  const inContainer = (item: ItemState) => containerId === undefined
    || (item.location.kind === 'inventory' && item.location.containerId === containerId)
  const candidates = state.items.filter(item => isHeldByHero(state, item) && inContainer(item)).flatMap(item => {
    const definition = ITEM_DEFINITIONS_BY_ID.get(item.typeId)
    if (!definition) return []
    if (definition.category === 'bag') return []
    if (!artifactAllowed(state, item, definition)) return []
    // `i.defaultAction() != null`: equippables resolve to equip/unequip.
    const action = itemPresentation(item).action
    if (!action || !SUPPORTED_ACTIONS.has(action)) return []
    return [{ item, definition, index: state.items.indexOf(item) }]
  })
  return candidates
    .sort((a, b) => {
      const equippedA = isEquipped(a.item) ? 0 : 1
      const equippedB = isEquipped(b.item) ? 0 : 1
      if (equippedA !== equippedB) return equippedA - equippedB
      const orderA = CATEGORY_ORDER[itemCategory(a.definition)] ?? 50
      const orderB = CATEGORY_ORDER[itemCategory(b.definition)] ?? 50
      if (orderA !== orderB) return orderA - orderB
      return a.index - b.index
    })
    .map(entry => entry.item)
}

/** Human-readable gap note shown under the quick bag grid. */
export const QUICK_BAG_NOTE = '长按或右键物品查看详情；Shift+Enter 也可打开详情。快捷栏只显示 Web 已接入默认操作的物品；容器、未装备神器与未接入操作不会显示。'
