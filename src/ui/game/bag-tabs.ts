/*
 * `WndBag` bag-tab projection (WndBag.java + InventoryPane.BagButton).
 *
 * Tab order is `Belongings.getBags()`: the backpack first (tab id `null`), then
 * every carried `Bag` in belongings iteration order.
 *
 * The tab a bag window opens on follows `WndBag.getBag(selector)`:
 *   - `preferredBag() == Belongings.Backpack` -> backpack
 *   - `preferredBag() != null`                -> that bag when it is still
 *                                                carried, otherwise backpack
 *   - `preferredBag() == null`                -> `lastBag` while it is still
 *                                                carried, otherwise backpack
 * `lastBag` is the static `WndBag.lastBag` field, updated by every bag window
 * that opens; the caller owns it and passes it in as `lastBagId`.
 *
 * `preferredBag()` overrides that still reach a ported selection window are
 * copied in PREFERRED_BAG_BY_REQUEST (Dart -> VelvetPouch, WndBlacksmith's
 * three selectors -> Backpack). Selectors without an override fall back to
 * `lastBag`, exactly like upstream (`UnstableSpellbook`, cleric inventory
 * spells, the toolkit energize selector).
 */
import type { ItemState, WorldState } from '../../game/contracts'
import { ITEM_DEFINITIONS_BY_ID, type ItemDefinition } from '../../game/content'
import { ITEM_IDS } from '../../game/content-ids'

/** Tab id of the backpack (`Belongings.Backpack`), which has no Bag item. */
export const BACKPACK_TAB: string | null = null

export interface BagTabView {
  readonly id: string | null
  readonly label: string
  readonly bagTypeId: string | null
  /** Placed items in this container, bags excluded (`WndBag.placeItems`). */
  readonly count: number
}

function definitionOf(item: ItemState): ItemDefinition | undefined {
  return ITEM_DEFINITIONS_BY_ID.get(item.typeId)
}

/** `Item instanceof Bag`. */
export function isBag(item: ItemState): boolean {
  return !!definitionOf(item)?.bag
}

/** `hero.inventory` order: the belongings array `Belongings.getBags()` walks. */
function carriedBy(state: WorldState): ItemState[] {
  const byId = new Map(state.items.map(item => [item.id, item]))
  return state.hero.inventory.flatMap(id => {
    const item = byId.get(id)
    return item && item.location.kind === 'inventory' && item.location.ownerId === state.hero.id ? [item] : []
  })
}

/**
 * `Belongings.getBags()` as window tabs: backpack plus every carried Bag.
 * Bags themselves are never counted as placed items, matching `placeItems`.
 */
export function bagTabsFor(state: WorldState): BagTabView[] {
  const carried = carriedBy(state)
  const countIn = (containerId: string | null) => carried.filter(item => item.location.kind === 'inventory' && item.location.containerId === containerId && !isBag(item)).length
  const tabs: BagTabView[] = [{ id: BACKPACK_TAB, label: '背包', bagTypeId: null, count: countIn(BACKPACK_TAB) }]
  for (const bag of carried) {
    if (!isBag(bag)) continue
    const definition = definitionOf(bag)
    tabs.push({ id: bag.id, label: definition?.displayName ?? '容器', bagTypeId: bag.typeId, count: countIn(bag.id) })
  }
  return tabs
}

/**
 * `ItemSelector.preferredBag()` for the selection windows this port shows.
 * Returns a bag type id, `'backpack'` for `Belongings.Backpack`, or `null`
 * when the selector declares no preference (then `lastBag` wins).
 */
export function preferredBagForRequest(request: { readonly requestId: string }): string | null {
  // Dart.itemSelector -> VelvetPouch (plant seeds live in the pouch).
  if (request.requestId.startsWith('dart-tip:')) return ITEM_IDS.velvetPouch
  // WndReforge / WndSmith / the smith's third selector -> Backpack.
  // `blacksmith:` is BLACKSMITH_REQUEST_PREFIX; the smith's selectors are the
  // only reachable windows that ask for a specific bag.
  if (request.requestId.startsWith('blacksmith:')) return 'backpack'
  return null
}

/**
 * `WndBag.getBag(selector)` tab resolution. `lastBagId` is only consulted when
 * `preferred` is null; a stale id falls back to the backpack.
 */
export function resolveBagTab(tabs: readonly BagTabView[], preferred: string | null, lastBagId: string | null): string | null {
  if (preferred === 'backpack') return BACKPACK_TAB
  if (preferred !== null) {
    return tabs.find(tab => tab.bagTypeId === preferred)?.id ?? BACKPACK_TAB
  }
  return tabs.some(tab => tab.id === lastBagId) ? lastBagId : BACKPACK_TAB
}