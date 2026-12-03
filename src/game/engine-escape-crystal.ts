/**
 * `EscapeCrystal.execute(AC_USE)`: vault score, leave confirmation, keep-item
 * selector and the actual `leaveVault` transition.
 *
 * Score slice: statue=4000, else explore (visited/discoverable) up to 1000,
 * token-door opened=1250 or 100/token up to 1000, boss damage up to 750, then
 * round down to 50.
 *
 * Deviations while Imp v4 is absent: belongings are not stored/stripped on
 * vault entry, so leaving keeps the whole backpack instead of only the preserved
 * item; the return floor is the city's regular entrance, not a branch-exit
 * transition. Both are listed on the item definition.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import type { Mutable, GameCommand, ItemState, SelectionRequest, Depth } from './contracts'
import type { ItemDefinition } from './content'
import { readVaultFinal } from './vault-final'
import { completeImpVaultQuestImpl, restoreHeroBelongingsImpl } from './engine-imp-vault'
import { requireRule } from './validation'

const CRYSTAL_TYPE_ID = 'item:escape-crystal'

function carriedTokens(this: Engine): number {
  const hero = this.w.hero
  return this.w.items.filter(item => item.typeId === 'item:dwarf-token'
    && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
    && item.location.ownerId === hero.id).reduce((total, item) => total + item.quantity, 0)
}

function hasStatue(this: Engine): boolean {
  const hero = this.w.hero
  return this.w.items.some(item => item.typeId === 'item:imp-statue'
    && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === hero.id)
}

/** `EscapeCrystal` score block in source order. */
export function escapeCrystalScore(this: Engine): number {
  const map = this.map()
  if (hasStatue.call(this)) return 4000
  const discoverable = map.discoverable ?? map.passable.map((passable, cell) => passable && !map.solid[cell])
  const total = discoverable.reduce((sum: number, value: boolean) => sum + (value ? 1 : 0), 0)
  const visited = discoverable.reduce((sum: number, value: boolean, cell: number) => sum + (value && map.visited[cell] ? 1 : 0), 0)
  let score = total > 0 ? Math.floor(1000 * visited / total) : 0
  const doorOpened = !this.w.mobs.some(mob => mob.active && mob.levelId === map.id && mob.typeId === 'mob:vault-token-door')
  if (doorOpened) score += 1250
  else score += Math.min(1000, 100 * carriedTokens.call(this))
  const final = readVaultFinal(map)
  if (final?.data.lockTriggered) {
    const boss = this.w.mobs.find(mob => mob.active && mob.levelId === map.id && mob.typeId === 'mob:vault-boss-elemental')
    score += boss && boss.ht > 0 ? Math.floor(750 * boss.hp / boss.ht) : 750
  }
  return Math.floor(score / 50) * 50
}

function leaveTier(score: number): { readonly key: string; readonly option: boolean } {
  if (score < 50) return { key: 'leaving_start', option: false }
  if (score < 500) return { key: 'leaving_early', option: true }
  if (score <= 1000) return { key: 'leaving_partly_explored', option: true }
  if (score <= 2000) return { key: 'leaving_fully_explored', option: true }
  if (score < 4000) return { key: 'leaving_partial_victory', option: true }
  return { key: 'leaving_victory', option: true }
}

/** `WndBag.ItemSelector.itemSelectable` for the current score tier. */
function keepable(this: Engine, item: ItemState, score: number): boolean {
  if (item.typeId === CRYSTAL_TYPE_ID) return false
  const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
  if (!definition || definition.kind !== 'item') return false
  if (score <= 1000) {
    return !definition.unique && !definition.equipmentSlot && definition.category !== 'wand' && definition.category !== 'artifact'
  }
  const maxLevel = score > 2000 ? 1 : 0
  if (score < 4000) {
    if (item.typeId === 'item:mages-staff') return item.imbuedWand !== undefined && item.level <= maxLevel + 1
    if (definition.category === 'armor') return item.level <= maxLevel + 1
    return item.level <= maxLevel && !definition.unique
  }
  if (item.typeId === 'item:mages-staff') return item.imbuedWand !== undefined
  return !definition.unique
}

function keepCandidates(this: Engine, score: number): string[] {
  const hero = this.w.hero
  return hero.inventory.filter(id => {
    const item = this.w.items.find(entry => entry.id === id)
    return !!item && keepable.call(this, item, score)
  })
}

/** `EscapeCrystal.execute(AC_USE)`. */
export function escapeCrystalUseImpl(this: Engine, item: Mutable<ItemState>): void {
  requireRule(item.typeId === CRYSTAL_TYPE_ID && item.location.kind === 'inventory' && item.location.ownerId === this.w.hero.id, 'invalid-target', 'The escape crystal must be carried')
  const map = this.map()
  if (map.typeId !== 'level:vault') {
    this.emit('log', this.w.hero, null, { action: 'escape-crystal-error', messageKey: 'items.quest.escapecrystal.error_start' })
    return
  }
  const score = escapeCrystalScore.call(this)
  const tier = leaveTier(score)
  const requestId = `escape-crystal:${item.id}:${score}:${this.saveData.payload.nextEventSequence}`
  if (!tier.option) {
    this.emit('log', this.w.hero, null, { action: 'escape-crystal-leave-start', messageKey: `items.quest.escapecrystal.${tier.key}` })
    return
  }
  this.emit('log', this.w.hero, null, { action: 'escape-crystal-leave', score, messageKey: `items.quest.escapecrystal.${tier.key}` })
  this.w.phase = { kind: 'awaiting-selection', request: {
    kind: 'confirmation', requestId, messageKey: `escape-crystal|${item.id}|${score}`,
    promptMessageKey: `items.quest.escapecrystal.${tier.key}`,
    options: ['leave', 'stay'], cancel: 'allowed',
    messageKeys: ['items.quest.escapecrystal.leaving_yes', 'items.quest.escapecrystal.leaving_no'],
  } }
}

/** Resolve `escape-crystal|` leave/stay. */
export function escapeCrystalConfirmImpl(this: Engine, command: GameCommand, request: { readonly messageKey: string }): void {
  const [, itemId, scoreText] = request.messageKey.split('|')
  const score = Number(scoreText)
  const crystal = this.w.items.find(item => item.id === itemId && item.typeId === CRYSTAL_TYPE_ID && item.location.kind === 'inventory')
  requireRule(!!crystal, 'invalid-target', 'The escape crystal is no longer carried')
  if (command.type === 'cancel' || (command.type === 'confirm' && command.option === 'stay')) {
    this.w.phase = { kind: 'awaiting-command' }
    return
  }
  requireRule(command.type === 'confirm' && command.option === 'leave', 'invalid-target', 'Choose leave or stay')
  if (score >= 500) {
    const candidates = keepCandidates.call(this, score)
    if (candidates.length > 0) {
      const selection: SelectionRequest = {
        kind: 'item', requestId: `escape-crystal-keep|${itemId}|${score}`,
        sourceItemId: itemId!, candidates, cancel: 'allowed',
      }
      this.w.phase = { kind: 'awaiting-selection', request: selection as never }
      return
    }
  }
  leaveVault.call(this, null, score)
}

/** Resolve `escape-crystal-keep|`: item chosen, ask for confirmation. */
export function escapeCrystalKeepImpl(this: Engine, command: GameCommand, request: SelectionRequest): void {
  const [, itemId, scoreText] = request.requestId.split('|')
  const score = Number(scoreText)
  if (command.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
  requireRule(command.type === 'select-item' && request.kind === 'item' && request.candidates.includes(command.itemId), 'invalid-target', 'Item is not an escape-crystal candidate')
  const chosen = this.w.items.find(item => item.id === command.itemId)
  requireRule(!!chosen, 'invalid-target', 'The chosen item is gone')
  this.w.phase = { kind: 'awaiting-selection', request: {
    kind: 'confirmation', requestId: `escape-crystal-keep-confirm|${itemId}|${command.itemId}|${score}`,
    messageKey: `escape-crystal-keep-confirm|${itemId}|${command.itemId}|${score}`,
    promptMessageKey: 'items.quest.escapecrystal.leaving_item',
    options: ['keep', 'stay'], cancel: 'allowed',
    messageKeys: ['items.quest.escapecrystal.leaving_yes', 'items.quest.escapecrystal.leaving_no'],
  } }
  this.emit('log', this.w.hero, null, { action: 'escape-crystal-keep-prompt', messageKey: 'items.quest.escapecrystal.leaving_item' })
}

/** Resolve the keep confirmation and leave with `preserve`. */
export function escapeCrystalKeepConfirmImpl(this: Engine, command: GameCommand, request: { readonly messageKey: string }): void {
  const [, itemId, chosenId, scoreText] = request.messageKey.split('|')
  const score = Number(scoreText)
  if (command.type === 'cancel' || (command.type === 'confirm' && command.option === 'stay')) {
    this.w.phase = { kind: 'awaiting-command' }
    return
  }
  requireRule(command.type === 'confirm' && command.option === 'keep', 'invalid-target', 'Choose keep or stay')
  const chosen = this.w.items.find(item => item.id === chosenId)
  requireRule(!!chosen, 'invalid-target', 'The chosen item is gone')
  void itemId
  const prepared = preparePreserve.call(this, chosenId!)
  leaveVault.call(this, prepared, score)
}

/** `EscapeCrystal.leaveVault`: heal, drop the crystal, ascend to branch 0. */
function leaveVault(this: Engine, preserveId: string | null, score: number): void {
  const map = this.map()
  const hero = this.w.hero
  hero.hp = hero.ht
  const crystal = this.w.items.find(item => item.typeId === CRYSTAL_TYPE_ID && item.location.kind === 'inventory' && item.location.ownerId === hero.id)
  if (crystal) {
    this.w.items = this.w.items.filter(item => item.id !== crystal.id)
    hero.inventory = hero.inventory.filter(id => id !== crystal.id)
  }
  this.w.phase = { kind: 'awaiting-command' }
  this.emit('level', hero, null, { action: 'escape-crystal-leave', score, preserveId }, hero.pos, null)
  restoreHeroBelongingsImpl.call(this, map.depth, preserveId)
  completeImpVaultQuestImpl.call(this, map.depth, score)
  const city = this.w.levels.find(level => level.branch === 0 && level.depth === map.depth)
  const destinationType = city?.transitions.some(transition => transition.type === 'branch-exit') ? 'branch-exit' as const : null
  this.changeFloor(map.depth as Depth, null, 0, destinationType)
}


/** `EscapeCrystal.leaveVault` preserve transforms: staff -> wand, seal detach, qty 1. */
function preparePreserve(this: Engine, itemId: string): string {
  const item = this.w.items.find(entry => entry.id === itemId)
  if (!item) return itemId
  const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
  if (item.typeId === 'item:mages-staff' && item.imbuedWand) {
    const wandType = item.imbuedWand
    const level = Math.max(0, item.level - 1)
    this.w.items = this.w.items.filter(entry => entry.id !== itemId)
    this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== itemId)
    const created = this.dep.createItem(wandType, this.nextItemId(), {
      kind: 'inventory', ownerId: this.w.hero.id, containerId: null,
    }, 1, { level, identified: false }) as Mutable<ItemState>
    item.levelKnown = true
    this.w.items.push(created as never)
    return created.id
  }
  if (definition?.category === 'armor') {
    const attachment = item.components.find(component => component.typeId === 'content:seal-attachment')
    if (attachment) {
      const glyph = (attachment.data as Record<string, unknown>).glyph
      const armorComponent = item.components.find(component => component.typeId === 'content:armor')
      if (armorComponent && armorComponent.data.glyph == null && typeof glyph === 'string') {
        ;(armorComponent.data as Mutable<Record<string, unknown>>).glyph = glyph
      }
      ;(item as Mutable<ItemState>).components = item.components.filter(component => component !== attachment) as never
      ;(item as Mutable<ItemState>).level = Math.max(0, item.level - 1)
    }
  }
  if (!definition?.equipmentSlot && item.quantity > 1) (item as Mutable<ItemState>).quantity = 1
  return itemId
}
