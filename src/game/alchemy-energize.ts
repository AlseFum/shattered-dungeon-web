/**
 * `WndEnergizeItem` — the AlchemyScene energy "+" button.
 *
 * Upstream: clicking the icon next to the alchemy energy counter calls
 * `WndEnergizeItem.openItemSelector()`, a `WndBag` filtered by
 * `item.energyVal() > 0`. Picking an item either melts it outright (single,
 * non-trinket), warns first (`Trinket`), or offers one/all for a stack; every
 * branch then reopens the selector so a whole pack can be melted in one visit.
 * `energize()` in the alchemy scene adds `Dungeon.energy`, spends no time and
 * identifies the destroyed item (`AlchemyScene.showIdentify`), so none of these
 * paths call `spend`/`advance`.
 */
import type { Engine } from './engine'
import { type GameCommand, type Mutable, type ItemState, type ItemId, type SelectionRequest } from './contracts'
import type { ItemDefinition } from './content'
import { requireRule } from './validation'
import { Terrain } from './terrain'
import { ENERGIZE_CONFIRM_REQUEST_PREFIX, ENERGIZE_REQUEST_PREFIX } from './engine-constants'

export const ENERGIZE_PROMPT_KEY = 'windows.wndenergizeitem.prompt'

export const ENERGIZE_TRINKET_WARN_KEY = 'windows.wndenergizeitem.trinket_warn'

function itemDefinitionOf(engine: Engine, item: ItemState): ItemDefinition | undefined {
  return engine.dep.definitions.get(item.typeId) as ItemDefinition | undefined
}

/** `item.energyVal()` for the whole stack. */
export function energizeValueImpl(this: Engine, item: Mutable<ItemState>): number {
  const definition = itemDefinitionOf(this, item)
  return definition ? this.itemEnergyValue(item, definition) : 0
}

/**
 * `energizeOne()` detaches a single unit and reads `energyVal()` off it, while
 * the button label divides `energyAll / quantity()` (integer division). Both
 * are modelled: the label uses this value, the melt uses `energizeValue`.
 */
export function energizeUnitValueImpl(this: Engine, item: ItemState): number {
  const definition = itemDefinitionOf(this, item)
  if (!definition) return 0
  return this.itemEnergyValue({ ...item, quantity: 1 } as Mutable<ItemState>, definition)
}

/** `WndEnergizeItem.itemSelectable`: every carried/equipped item with energy. */
export function energizeCandidatesImpl(this: Engine): ItemId[] {
  return this.carriedItems()
    .filter(item => energizeValueImpl.call(this, item) > 0)
    .map(item => item.id)
}

/** `AlchemyScene`'s energy "+" button; requires the same pot adjacency as brewing. */
export function openEnergizeSelectorImpl(this: Engine): void {
  const map = this.map()
  const hero = this.w.hero
  const nearPot = [hero.pos - 1, hero.pos + 1, hero.pos - map.width, hero.pos + map.width]
    .some(cell => cell >= 0 && cell < map.terrain.length && map.terrain[cell] === Terrain.ALCHEMY)
  requireRule(nearPot, 'invalid-target', 'Stand next to an alchemy pot')
  this.openEnergizeSelection()
}

/** Reopens the selector: upstream does this after *every* resolved choice. */
export function openEnergizeSelectionImpl(this: Engine): void {
  const requestId = `${ENERGIZE_REQUEST_PREFIX}${this.saveData.payload.nextRequestSequence++}`
  const candidates = energizeCandidatesImpl.call(this)
  this.w.phase = {
    kind: 'awaiting-selection',
    request: { kind: 'item', requestId, sourceItemId: '', candidates, cancel: 'allowed' },
  }
  this.emit('item', this.w.hero, null, {
    action: 'alchemy-energize-select', requestId, candidates,
  }, this.w.hero.pos, this.w.hero.pos)
}

/**
 * `WndEnergizeItem.energizeAll`: an equipped item is detached without spending
 * time first; `doUnequip(hero, false)` failing (cursed) leaves the item alone
 * and melts nothing.
 */
function detachForEnergize(engine: Engine, item: Mutable<ItemState>): boolean {
  if (item.location.kind !== 'equipped') return true
  if (item.cursed) return false
  const slot = item.location.slot
  engine.handleCloakEquipmentChange(item, false)
  engine.handleHourglassEquipmentChange(item)
  engine.w.hero.equipment[slot] = null
  item.location = { kind: 'inventory', ownerId: engine.w.hero.id, containerId: null }
  engine.w.hero.inventory.push(item.id)
  engine.syncCrossbowCharge()
  if (slot === 'ring') engine.reconcileRingStrength()
  return true
}

function applyEnergize(engine: Engine, item: Mutable<ItemState>, mode: 'one' | 'all'): void {
  const hero = engine.w.hero
  if (!detachForEnergize(engine, item)) {
    engine.openEnergizeSelection()
    return
  }
  const energy = mode === 'all' ? energizeValueImpl.call(engine, item) : energizeUnitValueImpl.call(engine, item)
  const units = mode === 'all' ? item.quantity : 1
  const typeId = item.typeId
  const itemId = item.id
  // `AlchemyScene.showIdentify`: the window shown after melting names the item,
  // which only matters for identification knowledge once the item is gone.
  if (!item.identified) engine.identifyType(item)
  for (let index = 0; index < units; index++) engine.consume(item, 'consume')
  if (energy > 0) engine.addAlchemyEnergy(energy)
  engine.emit('item', hero, null, {
    action: 'alchemy-energize', itemId, typeId, energy, units, mode,
  }, hero.pos, hero.pos)
  engine.openEnergizeSelection()
}

/** `WndEnergizeItem`'s per-selection windows (`RedButton`, trinket warn, one/all). */
export function resolveEnergizeSelectionImpl(this: Engine, c: GameCommand, request: SelectionRequest): void {
  const requestId = request.requestId
  if (requestId.startsWith(ENERGIZE_CONFIRM_REQUEST_PREFIX)) {
    // The payload is `mode:itemId:sequence`; item ids contain `:` themselves.
    const payload = requestId.slice(ENERGIZE_CONFIRM_REQUEST_PREFIX.length).split(':')
    const mode = payload[0]
    const itemId = payload.slice(1, -1).join(':')
    const item = this.w.items.find(entry => entry.id === itemId) as Mutable<ItemState> | undefined
    if (c.type === 'cancel') { this.openEnergizeSelection(); return }
    requireRule(c.type === 'confirm', 'invalid-command', 'Confirm the energize choice')
    requireRule(!!item, 'invalid-target', 'Item is no longer carried')
    if (mode === 'trinket') {
      requireRule(c.option === 'energize' || c.option === 'cancel', 'invalid-target', 'Choose whether to melt the trinket')
      if (c.option === 'cancel') { this.openEnergizeSelection(); return }
      applyEnergize(this, item!, 'all')
      return
    }
    requireRule(mode === 'one-all', 'invalid-target', 'Unknown energize choice')
    requireRule(c.option === 'energize-one' || c.option === 'energize-all', 'invalid-target', 'Choose one or all')
    applyEnergize(this, item!, c.option === 'energize-all' ? 'all' : 'one')
    return
  }
  if (c.type === 'cancel') {
    this.w.phase = { kind: 'awaiting-command' }
    return
  }
  requireRule(c.type === 'select-item', 'invalid-command', 'Choose an item to melt')
  const candidates = this.w.phase.kind === 'awaiting-selection' && this.w.phase.request.kind === 'item'
    ? this.w.phase.request.candidates : []
  requireRule(!!c.itemId && candidates.includes(c.itemId), 'invalid-target', 'Item cannot be energized')
  const item = this.w.items.find(entry => entry.id === c.itemId) as Mutable<ItemState> | undefined
  requireRule(!!item, 'invalid-target', 'Item is no longer carried')
  const definition = itemDefinitionOf(this, item!)
  // `WndEnergizeItem` only warns for a `Trinket`, and only when a single
  // trinket is selected (a stack is impossible: trinkets do not stack).
  if (definition?.category === 'trinket' && item!.quantity === 1) {
    openEnergizeConfirmation(this, item!, 'trinket')
    return
  }
  if (item!.quantity > 1) {
    openEnergizeConfirmation(this, item!, 'one-all')
    return
  }
  applyEnergize(this, item!, 'all')
}

function openEnergizeConfirmation(engine: Engine, item: Mutable<ItemState>, mode: 'trinket' | 'one-all'): void {
  const energy = energizeValueImpl.call(engine, item)
  const unitEnergy = energizeUnitValueImpl.call(engine, item)
  const requestId = `${ENERGIZE_CONFIRM_REQUEST_PREFIX}${mode}:${item.id}:${engine.saveData.payload.nextRequestSequence++}`
  const options = mode === 'trinket' ? ['energize', 'cancel'] : ['energize-one', 'energize-all']
  const messageKeys = mode === 'trinket'
    ? ['windows.wndenergizeitem.trinket_yes', 'windows.wndenergizeitem.trinket_no']
    : ['windows.wndenergizeitem.energize_1', 'windows.wndenergizeitem.energize_all']
  engine.w.phase = { kind: 'awaiting-selection', request: {
    kind: 'confirmation', requestId,
    messageKey: mode === 'trinket' ? ENERGIZE_TRINKET_WARN_KEY : 'windows.wndenergizeitem.prompt',
    options, cancel: 'allowed', messageKeys, energize: { energy, unitEnergy },
  } }
  engine.emit('item', engine.w.hero, null, {
    action: 'alchemy-energize-window', itemId: item.id, typeId: item.typeId,
    requestId, options, mode, energy, unitEnergy,
  }, engine.w.hero.pos, engine.w.hero.pos)
}