/**
 * Imp v4 vault entry/exit wiring: City `BRANCH_EXIT` confirmation, belongings
 * storage, cloth-armor + EscapeCrystal grant, and the return restore.
 *
 * Upstream stores the bundle on the EscapeCrystal (`storedItems`); this port
 * stores it in an `engine:imp-vault-storage` map component on the City floor.
 * The vault quest state itself stays in `quest:imp` so dialogue/completion can
 * evolve independently.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type EquipmentSlot, type GameCommand, type ItemState, type MapState, type ConfirmationSelectionRequest, type Depth } from './contracts'
import { readVaultStorage, VAULT_STORAGE_COMPONENT_ID, VAULT_STORAGE_VERSION } from './vault-storage'
import { requireRule, clone } from './validation'
import { IMP_MOB_TYPE_ID } from './engine-constants'

const CLOTH_ARMOR_ID = 'item:cloth-armor'
const ESCAPE_CRYSTAL_ID = 'item:escape-crystal'
export const IMP_ENTER_PREFIX = 'imp-enter|'

function cityQuestMap(this: Engine, depth: number): MapState | undefined {
  return this.w.levels.find(level => level.branch === 0 && level.depth === depth)
}

/** `CityLevel.activateTransition(BRANCH_EXIT)`: confirmation window. */
export function impBranchEnterImpl(this: Engine, transitionId: string): void {
  const map = this.map()
  const transition = map.transitions.find(entry => entry.id === transitionId && entry.type === 'branch-exit')
  requireRule(!!transition && transition.cells.includes(this.w.hero.pos), 'invalid-target', 'No vault portal at hero position')
  const quest = this.readImpQuestState(map)
  requireRule(!!quest && quest.given && !quest.completed, 'invalid-target', 'The Imp has not given the vault quest')
  requireRule(!!this.dep.generateVaultLevel, 'unimplemented', 'Vault branch generation is not registered')
  const requestId = `${IMP_ENTER_PREFIX}${transitionId}:${this.saveData.payload.nextRequestSequence++}`
  this.w.phase = { kind: 'awaiting-selection', request: {
    kind: 'confirmation', requestId, messageKey: 'actors.mobs.npcs.imp.enter_text',
    promptMessageKey: 'actors.mobs.npcs.imp.enter_text',
    options: ['enter', 'cancel'], cancel: 'allowed',
    messageKeys: ['actors.mobs.npcs.imp.enter_yes', 'actors.mobs.npcs.imp.enter_no'],
  } }
  this.emit('log', null, this.w.hero, { action: 'imp-vault-enter-prompt', messageKey: 'actors.mobs.npcs.imp.enter_text' }, this.w.hero.pos, null)
}

/** Confirm entry: store belongings, grant cloth armor + crystal, switch to branch 1. */
export function resolveImpBranchEnterImpl(this: Engine, command: GameCommand, request: ConfirmationSelectionRequest): void {
  const transitionId = request.requestId.slice(IMP_ENTER_PREFIX.length).split(':').slice(0, -1).join(':')
  if (command.type === 'cancel' || (command.type === 'confirm' && command.option === 'cancel')) {
    this.w.phase = { kind: 'awaiting-command' }
    return
  }
  requireRule(command.type === 'confirm' && command.option === 'enter', 'invalid-target', 'Choose enter or cancel')
  const map = this.map()
  const transition = map.transitions.find(entry => entry.id === transitionId && entry.type === 'branch-exit')
  requireRule(!!transition && transition.cells.includes(this.w.hero.pos), 'invalid-target', 'Hero left the vault portal')
  const quest = this.readImpQuestState(map)
  requireRule(!!quest && quest.given && !quest.completed, 'invalid-target', 'The vault quest is not active')
  requireRule(!readVaultStorage(map), 'invalid-save', 'Belongings are already stored on this floor')

  const hero = this.w.hero as Mutable<typeof this.w.hero>
  const ids = new Set<string>([...hero.inventory, ...Object.values(hero.equipment).filter((id): id is string => !!id)])
  const items = this.w.items.filter(item => ids.has(item.id)).map(item => clone(item) as ItemState)
  const equipment = { ...hero.equipment } as Record<EquipmentSlot, string | null>
  const storage = {
    typeId: VAULT_STORAGE_COMPONENT_ID, version: VAULT_STORAGE_VERSION,
    data: { items, equipment, gold: this.w.gold, innerEnergy: hero.innerEnergy ?? 0, temporaryItemIds: [] as string[] },
  }
  ;(map as Mutable<MapState>).components.push(storage as any)
  this.w.items = this.w.items.filter(item => !ids.has(item.id))
  hero.inventory = []
  for (const slot of Object.keys(hero.equipment) as EquipmentSlot[]) hero.equipment[slot] = null
  this.w.gold = 0
  hero.innerEnergy = 0
  hero.hp = hero.ht
  this.w.phase = { kind: 'awaiting-command' }

  const before = new Set(this.w.items.map(item => item.id))
  this.giveItem(CLOTH_ARMOR_ID as never)
  const armor = this.w.items.find(item => !before.has(item.id) && item.typeId === CLOTH_ARMOR_ID)
  const armorId = armor?.id
  const crystalBefore = new Set(this.w.items.map(item => item.id))
  this.giveItem(ESCAPE_CRYSTAL_ID as never)
  const crystal = this.w.items.find(item => !crystalBefore.has(item.id) && item.typeId === ESCAPE_CRYSTAL_ID)
  if (armorId) this.equip(armorId)
  storage.data.temporaryItemIds = [armorId, crystal?.id].filter((id): id is string => !!id)
  this.emit('level', this.w.hero, null, { action: 'imp-vault-enter', depth: map.depth }, this.w.hero.pos, null)
  this.changeFloor(map.depth as Depth, null, 1)
}

/** Restore stored belongings on the City floor, keeping `preserveId`. */
export function restoreHeroBelongingsImpl(this: Engine, depth: number, preserveId: string | null): void {
  const city = cityQuestMap.call(this, depth)
  if (!city) return
  const storage = readVaultStorage(city)
  if (!storage) return
  const data = storage.data
  const temporary = new Set(data.temporaryItemIds)
  if (temporary.size > 0) {
    this.w.items = this.w.items.filter(item => !temporary.has(item.id))
    ;(this.w.hero as Mutable<typeof this.w.hero>).inventory = this.w.hero.inventory.filter(id => !temporary.has(id))
    for (const slot of Object.keys(this.w.hero.equipment) as EquipmentSlot[]) {
      const id = this.w.hero.equipment[slot]
      if (id && temporary.has(id)) (this.w.hero as Mutable<typeof this.w.hero>).equipment[slot] = null
    }
  }
  for (const item of data.items) {
    if (this.w.items.some(existing => existing.id === item.id)) continue
    this.w.items.push(clone(item) as any)
  }
  const inventory = data.items.filter(item => item.location.kind === 'inventory').map(item => item.id)
  if (preserveId) inventory.unshift(preserveId)
  ;(this.w.hero as Mutable<typeof this.w.hero>).inventory = inventory
  ;(this.w.hero as Mutable<typeof this.w.hero>).equipment = { ...data.equipment }
  this.w.gold = data.gold
  this.w.hero.innerEnergy = data.innerEnergy
  ;(city as Mutable<MapState>).components = city.components.filter(component => component.typeId !== VAULT_STORAGE_COMPONENT_ID) as any
}

/** `Imp.Quest.complete(score)` on the City quest component. */
export function completeImpVaultQuestImpl(this: Engine, depth: number, score: number): void {
  const city = cityQuestMap.call(this, depth)
  if (!city) return
  const quest = this.readImpQuestState(city)
  if (!quest) return
  this.writeImpQuestState(city, { ...quest, completed: true, score, reward: null })
  this.addQuestScore(3, score)
}

/** The Imp NPC is expected on the City quest floor; exposed for dialogue tests. */
export function impVaultQuestNpcImpl(this: Engine): string {
  return IMP_MOB_TYPE_ID
}


/** `Imp.Quest.hazardFreebies`: the first two hazard hits do not penalize score. */
export function consumeVaultHazardFreebieImpl(this: Engine): boolean {
  const map = this.map()
  if (map.typeId !== 'level:vault') return false
  const city = this.w.levels.find(level => level.branch === 0 && level.depth === map.depth)
  if (!city) return false
  const quest = this.readImpQuestState(city)
  if (!quest) return false
  const freebies = quest.hazardFreebies ?? 0
  if (freebies <= 0) return false
  this.writeImpQuestState(city, { ...quest, hazardFreebies: freebies - 1 })
  return true
}
