/**
 * Quick slot commands (`Dungeon.quickslot`, `QuickSlotButton`, `Toolbar`).
 *
 * `quick-slot` mirrors `QuickSlot.setSlot`/`clearSlot` using stable item ids.
 * `use-quickslot` mirrors a `QuickSlotButton` click: it runs the item's
 * `defaultAction()` through the same engine paths the inventory panel uses and
 * never spends an extra turn. Items whose default action needs a cell report
 * the structured `targeting-required` error; the caller (UI) owns the target.
 */
import type { Engine } from './engine'
import { type ContentId, type ItemId, type ItemState, type Mutable, type WorldState } from './contracts'
import { type ItemDefinition } from './content'
import { requireRule, RuleError } from './validation'
import {
  ALCHEMIZE_ID,
  BEACON_OF_RETURNING_ID,
  CURSE_INFUSION_ID,
  MAGICAL_INFUSION_ID,
  RECYCLE_ID,
  SUMMON_ELEMENTAL_ID,
  UNSTABLE_SPELL_ID,
} from './engine-constants'
import {
  assignQuickslot,
  clearQuickslot,
  detachQuickslotEntry,
  isQuickslotIndex,
  isQuickslotPlaceholder,
  replacePlaceholderQuickslots,
  type QuickslotList,
} from './quickslot'

/** Actions whose upstream execution always opens a `CellSelector`. */
export type QuickslotTargetAction = 'zap' | 'throw' | 'shoot' | 'scry' | 'drink' | 'cast' | 'insert'
/** Actions `use-quickslot` can execute directly (no cell needed). */
export type QuickslotExecuteAction = 'drink' | 'eat' | 'read' | 'equip' | 'unequip' | 'use' | 'cast'
export type QuickslotPlan =
  | { readonly kind: 'execute'; readonly action: QuickslotExecuteAction }
  | { readonly kind: 'target'; readonly action: QuickslotTargetAction }
  | { readonly kind: 'unsupported'; readonly reason: 'no-action' | 'info' | 'open' | 'action' }

/** `Spell.AC_CAST` spells that open a selection instead of asking for a cell. */
const NO_TARGET_SPELLS: ReadonlySet<string> = new Set([
  ALCHEMIZE_ID,
  BEACON_OF_RETURNING_ID,
  CURSE_INFUSION_ID,
  MAGICAL_INFUSION_ID,
  RECYCLE_ID,
  SUMMON_ELEMENTAL_ID,
  UNSTABLE_SPELL_ID,
  // VaultBeacon.onCast teleports to the floor's branch entrance.
  'item:vault-beacon',
])
/** `PotionOfDragonsBreath.AC_DRINK` asks for a breath direction. */
const DRAGONS_BREATH_ID = 'item:potion-of-dragons-breath'

/**
 * `Item.defaultAction()` -> the command path that executes it. The mapping is
 * shared with the Web item panel: an equipped equipable item uses UNEQUIP.
 */
export function quickslotPlanFor(definition: ItemDefinition, item: Pick<ItemState, 'typeId' | 'location'>): QuickslotPlan {
  const action = definition.defaultAction ?? (definition.equipmentSlot ? 'equip' : null)
  if (action === null) return { kind: 'unsupported', reason: 'no-action' }
  switch (action) {
    case 'drink':
      // `PotionOfDragonsBreath.execute(AC_DRINK)` sets `usesTargeting`.
      return item.typeId === DRAGONS_BREATH_ID
        ? { kind: 'target', action: 'drink' }
        : { kind: 'execute', action: 'drink' }
    case 'eat': return { kind: 'execute', action: 'eat' }
    case 'read': return { kind: 'execute', action: 'read' }
    case 'equip':
      return { kind: 'execute', action: item.location.kind === 'equipped' ? 'unequip' : 'equip' }
    case 'zap': return { kind: 'target', action: 'zap' }
    case 'throw': return { kind: 'target', action: 'throw' }
    case 'shoot': return { kind: 'target', action: 'shoot' }
    case 'scry': return { kind: 'target', action: 'scry' }
    case 'insert': return { kind: 'target', action: 'insert' }
    case 'cast':
      // EtherealChains CAST is a cell pick; no-target spells open a selection.
      return NO_TARGET_SPELLS.has(item.typeId)
        ? { kind: 'execute', action: 'cast' }
        : { kind: 'target', action: 'cast' }
    // `use`/`brew`/`activate` all run `useItem` with the definition's default
    // (selection windows such as a runestone or the toolkit's brew window).
    case 'use':
    case 'brew':
    case 'activate': return { kind: 'execute', action: 'use' }
    case 'info': return { kind: 'unsupported', reason: 'info' }
    case 'open': return { kind: 'unsupported', reason: 'open' }
    default: return { kind: 'unsupported', reason: 'action' }
  }
}

/** Current six-slot array; old saves project as six empty slots. */
export function quickslotsImpl(this: Engine): QuickslotList {
  return this.w.quickslots ?? []
}

function writeQuickslots(this: Engine, slots: QuickslotList): void {
  ;(this.w as Mutable<WorldState>).quickslots = [...slots]
}

/**
 * `quick-slot` command. With `itemId` it is `QuickSlot.setSlot` (owned item
 * only, clears the item's other slot and the target slot's old reference);
 * without it, `QuickSlot.clearSlot`. No turn is spent either way.
 */
export function quickSlotCommandImpl(this: Engine, slot: number, itemId?: ItemId): void {
  requireRule(isQuickslotIndex(slot), 'invalid-command', 'Quick slot must be 0..5')
  const slots = this.quickslots()
  if (itemId === undefined) {
    writeQuickslots.call(this, clearQuickslot(slots, slot))
    this.emit('item', this.w.hero, null, { action: 'quick-slot-clear', slot }, this.w.hero.pos, this.w.hero.pos)
    return
  }
  requireRule(typeof itemId === 'string' && itemId.length > 0, 'invalid-command', 'itemId must be a non-empty item id')
  // `Dungeon.hero.belongings.contains(item)` gates `QuickSlotButton.set`.
  const item = this.owned(itemId)
  const next = assignQuickslot(slots, slot, itemId)
  requireRule(next !== null, 'invalid-command', 'Quick slot must be 0..5')
  writeQuickslots.call(this, next)
  this.emit('item', this.w.hero, null, {
    action: 'quick-slot', slot, itemId, typeId: item.typeId,
  }, this.w.hero.pos, this.w.hero.pos)
}

/**
 * `use-quickslot` command. Returns true when the routed action owns its own
 * `advance()` (the `use`/`read` command shapes), so the dispatcher must not run
 * the trailing advance. Everything else behaves like the corresponding item
 * command and lets the dispatcher advance once.
 */
export function useQuickslotCommandImpl(this: Engine, slot: number): boolean {
  requireRule(isQuickslotIndex(slot), 'invalid-command', 'Quick slot must be 0..5')
  const entry = this.quickslots()[slot]
  // `QuickSlotButton.enableSlot` disables a quantity-0 placeholder; a command
  // that reaches it anyway gets the same structured refusal as an empty slot.
  if (isQuickslotPlaceholder(entry)) {
    throw new RuleError('invalid-target', 'The quick slot item has been used up', {
      slot, typeId: entry.placeholder, placeholder: true,
    })
  }
  requireRule(typeof entry === 'string' && entry.length > 0, 'invalid-target', 'Quick slot is empty')
  const item = this.owned(entry as ItemId)
  const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
  requireRule(!!definition && definition.kind === 'item', 'unimplemented', `Item ${item.typeId} is not registered`)
  const plan = quickslotPlanFor(definition!, item)
  if (plan.kind === 'target') {
    throw new RuleError('targeting-required', 'This item needs a target cell', {
      slot, itemId: item.id, action: plan.action,
    })
  }
  requireRule(plan.kind === 'execute', 'unimplemented', `Quick slot cannot execute the ${plan.kind === 'unsupported' ? plan.reason : 'unknown'} default action of ${item.typeId}`)
  switch (plan.action) {
    case 'drink': this.drink(item.id); return false
    case 'eat': this.eat(item.id); return false
    case 'read': this.readScroll(item.id); return true
    case 'equip': this.equip(item.id); return false
    case 'unequip': this.unequip(item.id); return false
    case 'cast': this.useItem(item.id, 'cast'); return true
    case 'use': this.useItem(item.id); return true
  }
}

/**
 * Drop references to items the hero no longer owns (dropped, sold,
 * transformed). Upstream clears the slot in `Item.detachAll` and keeps a
 * quantity-0 placeholder created by `convertToPlaceholder`; this keeps
 * placeholder entries in place and only prunes stale real ids. Duplicate ids
 * collapse to their first slot, preserving the `setSlot`/`clearItem` invariant
 * for hand-written saves.
 */
export function pruneQuickslotsImpl(this: Engine): void {
  const slots = this.w.quickslots
  if (!slots || slots.length === 0) return
  const hero = this.w.hero
  const owned = new Set(this.w.items
    .filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === hero.id)
    .map(item => item.id))
  const seen = new Set<ItemId>()
  let changed = false
  const next: (typeof slots[number])[] = slots.map(entry => {
    if (isQuickslotPlaceholder(entry)) return entry
    if (entry === null || !owned.has(entry) || seen.has(entry)) {
      changed = true
      return null
    }
    seen.add(entry)
    return entry
  })
  if (changed) writeQuickslots.call(this, next)
}

/**
 * `Item.detach` tail: the last unit of a stackable item converts its slot to a
 * placeholder (`QuickSlot.convertToPlaceholder`) instead of clearing it; every
 * other removal still clears (`Item.detachAll` -> `QuickSlot.clearItem`).
 */
export function detachQuickslotImpl(this: Engine, itemId: ItemId, typeId: ContentId, stackable: boolean): void {
  const slots = this.w.quickslots
  if (!slots) return
  const next = detachQuickslotEntry(slots, itemId, typeId, stackable)
  if (next !== null) writeQuickslots.call(this, next)
}

/** `Dungeon.quickslot.replacePlaceholder(this)` after `Item.collect` adds a stack. */
export function replaceQuickslotPlaceholdersImpl(this: Engine, itemId: ItemId, typeId: ContentId): void {
  const slots = this.w.quickslots
  if (!slots) return
  const next = replacePlaceholderQuickslots(slots, typeId, itemId)
  if (next !== null) writeQuickslots.call(this, next)
}
