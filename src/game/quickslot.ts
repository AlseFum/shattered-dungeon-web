/**
 * `QuickSlot.java` slot rules at the pinned commit.
 *
 * Upstream stores `Item` object references in a fixed six-element array:
 *
 * - `setSlot(slot, item)` first calls `clearItem(item)` so one item can only
 *   occupy one slot, then overwrites the target slot (dropping its old item);
 * - `clearSlot(slot)` clears one slot;
 * - `contains`/`getSlot` are identity lookups over the array;
 * - `isPlaceholder(slot)` is true when the slot's item has `quantity() == 0`,
 *   the "virtual" copy `Item.detach` leaves behind through
 *   `QuickSlot.convertToPlaceholder` when the last unit of a stackable item is
 *   used up. `replacePlaceholder(item)` swaps matching placeholders back to a
 *   real stack when the hero picks one up again.
 *
 * The Web save format cannot store object identity, so the same rules operate
 * on stable ids. A slot is one of:
 *
 * - `ItemId` — a hero-owned item (the same item never occupies two slots);
 * - `{ placeholder: ContentId }` — a quantity-0 placeholder for a used-up
 *   stackable item, identified by content type (two placeholders of the same
 *   type may coexist, exactly like two distinct upstream virtual items);
 * - `null` — empty.
 *
 * `QUICKSLOT_SAVE_VERSION` 2 documents that shape. v1 saves (six
 * `ItemId | null` strings) have no placeholder objects and decode unchanged.
 */
import type { ContentId, ItemId, QuickslotEntry, QuickslotPlaceholder } from './contracts'

/** `QuickSlot.SIZE`; the current max is 6 because of Toolbar UI constraints. */
export const QUICKSLOT_SIZE = 6
/** Shape version of the persisted `slots` array: v1 six ids/null, v2 adds placeholders. */
export const QUICKSLOT_SAVE_VERSION = 2

export type { QuickslotEntry, QuickslotPlaceholder }

export type QuickslotList = readonly (QuickslotEntry | null)[]

/** Six empty slots (`new Item[SIZE]`). */
export function emptyQuickslots(): (QuickslotEntry | null)[] {
  return Array.from({ length: QUICKSLOT_SIZE }, () => null)
}

/** `slot` is a valid 0..SIZE-1 index (upstream would throw out of bounds). */
export function isQuickslotIndex(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < QUICKSLOT_SIZE
}

/** `QuickSlot.isPlaceholder`: the entry is a quantity-0 virtual item, not a live stack. */
export function isQuickslotPlaceholder(value: unknown): value is QuickslotPlaceholder {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const placeholder = (value as { placeholder?: unknown }).placeholder
  return typeof placeholder === 'string' && placeholder.length > 0
}

/** `Item.virtual()` as a save-safe value: quantity 0, identified by content id. */
export function quickslotPlaceholder(typeId: ContentId): QuickslotPlaceholder {
  return { placeholder: typeId }
}

/** Real item id of a slot entry, or null for empty/placeholder slots. */
export function quickslotItemId(entry: QuickslotEntry | null | undefined): ItemId | null {
  return typeof entry === 'string' && entry.length > 0 ? entry : null
}

/** Content id of a placeholder slot, or null for empty/real-item slots. */
export function quickslotPlaceholderTypeId(entry: QuickslotEntry | null | undefined): ContentId | null {
  return isQuickslotPlaceholder(entry) ? entry.placeholder : null
}

function isSlotValue(value: unknown): value is QuickslotEntry | null {
  return value === null || (typeof value === 'string' && value.length > 0) || isQuickslotPlaceholder(value)
}

/**
 * Strict decode check used by `validateSave`; old saves omit the field entirely.
 * `isContentId` rejects placeholders for unregistered content; only real ids
 * are constrained to be unique (`setSlot`'s one-item-one-slot invariant).
 */
export function isValidQuickslots(value: unknown, isContentId?: (id: string) => boolean): value is QuickslotList {
  if (!Array.isArray(value) || value.length !== QUICKSLOT_SIZE) return false
  if (!value.every(isSlotValue)) return false
  for (const entry of value) {
    if (isQuickslotPlaceholder(entry) && isContentId !== undefined && !isContentId(entry.placeholder)) return false
  }
  const ids = value.filter((entry): entry is ItemId => typeof entry === 'string')
  return new Set(ids).size === ids.length
}

/**
 * Decode a persisted slot array. A missing field (saves before this slice) is
 * an empty quickslot, exactly like `Dungeon.quickslot.reset()` on load.
 * Malformed values are rejected by `validateSave` before this runs; the
 * fallback keeps direct callers total.
 */
export function readQuickslots(value: unknown): (QuickslotEntry | null)[] {
  if (!isValidQuickslots(value)) return emptyQuickslots()
  return value.map(entry => (isQuickslotPlaceholder(entry) ? quickslotPlaceholder(entry.placeholder) : entry))
}

/** Canonical encode: always six entries, unknown shapes become empty slots. */
export function encodeQuickslots(slots: QuickslotList | undefined): (QuickslotEntry | null)[] {
  const encoded = emptyQuickslots()
  if (!slots) return encoded
  for (let slot = 0; slot < QUICKSLOT_SIZE; slot++) {
    const entry = slots[slot]
    if (typeof entry === 'string' && entry.length > 0) encoded[slot] = entry
    else if (isQuickslotPlaceholder(entry)) encoded[slot] = quickslotPlaceholder(entry.placeholder)
    else encoded[slot] = null
  }
  return encoded
}

/** `getSlot(item)`: index of the item, or -1. Placeholders are not item identity. */
export function quickslotSlotOf(slots: QuickslotList, itemId: ItemId): number {
  for (let slot = 0; slot < QUICKSLOT_SIZE; slot++) if (slots[slot] === itemId) return slot
  return -1
}

/** `contains(item)`. */
export function quickslotContains(slots: QuickslotList, itemId: ItemId): boolean {
  return quickslotSlotOf(slots, itemId) !== -1
}

/**
 * First empty slot, or -1 when all six are taken (`QuickSlotButton.set`
 * fallback is UI-owned). A placeholder is not null, so it is not free.
 */
export function nextFreeQuickslot(slots: QuickslotList): number {
  for (let slot = 0; slot < QUICKSLOT_SIZE; slot++) if (slots[slot] === null || slots[slot] === undefined) return slot
  return -1
}

/** `clearSlot(slot)`. Returns a new array; an invalid slot is a no-op. */
export function clearQuickslot(slots: QuickslotList, slot: number): (QuickslotEntry | null)[] {
  const next = readQuickslots(slots)
  if (isQuickslotIndex(slot)) next[slot] = null
  return next
}

/** `clearItem(item)`: remove the item from whatever slot holds it. */
export function clearQuickslotItem(slots: QuickslotList, itemId: ItemId): (QuickslotEntry | null)[] {
  const next = readQuickslots(slots)
  const slot = quickslotSlotOf(next, itemId)
  if (slot !== -1) next[slot] = null
  return next
}

/**
 * `setSlot(slot, item)` for an `ItemId`: clear the item's other slot first,
 * then overwrite the target slot (a placeholder there is simply replaced).
 * Returns null for an invalid slot or entry so the engine can emit its
 * structured `invalid-command` error.
 */
export function assignQuickslot(slots: QuickslotList, slot: number, itemId: ItemId): (QuickslotEntry | null)[] | null {
  if (!isQuickslotIndex(slot) || typeof itemId !== 'string' || itemId.length === 0) return null
  const next = clearQuickslotItem(slots, itemId)
  next[slot] = itemId
  return next
}

/**
 * `QuickSlot.convertToPlaceholder(item)`: every slot holding `itemId` becomes a
 * quantity-0 placeholder of the consumed stack's type.
 */
export function convertQuickslotToPlaceholder(slots: QuickslotList, itemId: ItemId, typeId: ContentId): (QuickslotEntry | null)[] {
  const next = readQuickslots(slots)
  for (let slot = 0; slot < QUICKSLOT_SIZE; slot++) {
    if (next[slot] === itemId) next[slot] = quickslotPlaceholder(typeId)
  }
  return next
}

/**
 * `Item.detach`: the last unit of a stackable item converts its slot to a
 * placeholder; every other removal (`Item.detachAll`, non-stackable items)
 * clears the slot through `clearItem`. Returns null when the item is not in a
 * slot, so the engine can skip the write.
 */
export function detachQuickslotEntry(
  slots: QuickslotList,
  itemId: ItemId,
  typeId: ContentId,
  stackable: boolean,
): (QuickslotEntry | null)[] | null {
  if (quickslotSlotOf(slots, itemId) === -1) return null
  return stackable ? convertQuickslotToPlaceholder(slots, itemId, typeId) : clearQuickslotItem(slots, itemId)
}

/**
 * `QuickSlot.replacePlaceholder(item)`: in slot order, every matching
 * placeholder is `setSlot`-ed to the real item. Because `setSlot` clears the
 * item's other slot first, the last matching placeholder keeps the item and
 * earlier ones become null, exactly like upstream. Returns null when nothing
 * matched.
 */
export function replacePlaceholderQuickslots(
  slots: QuickslotList,
  typeId: ContentId,
  itemId: ItemId,
): (QuickslotEntry | null)[] | null {
  let next: (QuickslotEntry | null)[] | null = null
  for (let slot = 0; slot < QUICKSLOT_SIZE; slot++) {
    const entry = (next ?? slots)[slot]
    if (!isQuickslotPlaceholder(entry) || entry.placeholder !== typeId) continue
    next = assignQuickslot(next ?? slots, slot, itemId) ?? next
  }
  return next
}
