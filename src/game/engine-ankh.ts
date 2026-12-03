/**
 * Engine wiring for the ankh resurrection batch.
 *
 * Upstream sources: actors/hero/Hero.java (`die` ankh branches, `resurrect`,
 * `live`), scenes/InterlevelScene.java (`resurrect`), items/LostBackpack.java,
 * actors/buffs/LostInventory.java, windows/WndResurrect.java.
 *
 * The pure rules/codec live in `ankh.ts`. `engine-loot.die` opens the dialog and
 * `engine-selection` resolves it; `engine-inventory.collectHeapItem` restores
 * the lost equipment when the LostBackpack is collected.
 */
import type { Engine } from './engine'
import {
  type ActorState,
  type ComponentState,
  type GameCommand,
  type HeroState,
  type ItemState,
  type MapState,
  type Mutable,
  type ConfirmationSelectionRequest,
  type WorldState,
} from './contracts'
import { requireRule } from './validation'
import { trueDistance } from './grid'
import { Terrain } from './terrain'
import { isSurvivalComponent } from './survival'
import { ASCENSION_BUFF_CONTENT_IDS } from './engine-ascension'
import {
  EQUIPMENT_SLOTS,
  LOST_BACKPACK_TYPE_ID,
  LOST_INVENTORY_COMPONENT_ID,
  RESURRECT_CONFIRM_KEY,
  RESURRECT_CONFIRM_OPTION,
  RESURRECT_INVISIBILITY_TURNS,
  RESURRECT_MESSAGE_KEY,
  RESURRECT_REQUEST_PREFIX,
  ankhBlessed,
  lostInventoryComponent,
  planLostInventory,
  readLostInventoryComponent,
} from './ankh'

/** Hero buff actors that survive `Hero.live()` (or that this slice keeps alive). */
function keepsThroughRevival(typeId: string, components: readonly ComponentState[]): boolean {
  // `Hero.live()` keeps every buff with `revivePersists = true`.
  if ((ASCENSION_BUFF_CONTENT_IDS as readonly string[]).includes(typeId)) return true
  // Hunger / Regeneration / WarriorShield / LockedFloor are re-attached by
  // `Hero.live()`; the Web port keeps them as survival codec actors.
  if (components.some(component => isSurvivalComponent(component))) return true
  // Deviation: `Barrier` owns hero.shielding. Detaching it here without the
  // ShieldBuff subtraction would leave a permanent shield, so it stays attached.
  return typeId === 'buff:barrier'
}

/**
 * `Hero.die` unblessed branch: `WndResurrect.instance` marks the pending dialog
 * before the window is created, so the run is not ended while the choice is open.
 */
export function beginAnkhResurrectImpl(this: Engine, ankh: Mutable<ItemState>): void {
  this.w.phase = {
    kind: 'awaiting-selection',
    request: {
      kind: 'confirmation',
      requestId: `${RESURRECT_REQUEST_PREFIX}${ankh.id}`,
      messageKey: RESURRECT_MESSAGE_KEY,
      promptMessageKey: RESURRECT_MESSAGE_KEY,
      options: [RESURRECT_CONFIRM_OPTION],
      messageKeys: [RESURRECT_CONFIRM_KEY],
      cancel: 'forbidden',
    },
  }
  this.emit('item', this.w.hero, null, {
    action: 'ankh-resurrect-prompt', itemId: ankh.id, typeId: ankh.typeId,
  }, this.w.hero.pos, this.w.hero.pos)
}

/** `WndResurrect.resurrect` -> `InterlevelScene.Mode.RESURRECT`. */
export function resolveAnkhResurrectImpl(this: Engine, c: GameCommand, request: ConfirmationSelectionRequest): void {
  // `WndResurrect.onBackPressed` is empty and no cancel button exists.
  requireRule(c.type === 'confirm' && c.option === RESURRECT_CONFIRM_OPTION,
    'invalid-target', 'The resurrection dialog cannot be dismissed')
  const ankhId = request.requestId.slice(RESURRECT_REQUEST_PREFIX.length)
  const ankh = this.w.items.find(item => item.id === ankhId)
  requireRule(!!ankh && ankh.typeId === 'item:ankh' && !ankhBlessed(ankh)
    && (ankh.location.kind === 'inventory' || ankh.location.kind === 'equipped')
    && ankh.location.ownerId === this.w.hero.id,
  'invalid-target', 'The ankh is no longer carried')
  resurrectWithAnkhImpl.call(this, ankh as Mutable<ItemState>)
}

function resurrectWithAnkhImpl(this: Engine, ankh: Mutable<ItemState>): void {
  const hero = this.w.hero as Mutable<HeroState>
  const level = this.map() as Mutable<MapState>
  // `InterlevelScene.resurrect` starts with `Dungeon.level.locked`: it preserves
  // the level heaps, generates a fresh `Dungeon.newLevel()` and drops the
  // LostBackpack on a random cell. Regenerating a visited floor in place is not
  // ported, so the locked branch is an explicit gap instead of an invented flow.
  requireRule(!level.locked, 'unimplemented',
    'Locked-floor ankh resurrection (Dungeon.newLevel) is not implemented')
  // `WndResurrect.resurrect`: Statistics.ankhsUsed++ and Catalog.countUse(Ankh)
  // have no Web model (recorded in the ankh content definition).
  this.w.items = this.w.items.filter(item => item.id !== ankh.id)
  hero.inventory = hero.inventory.filter(id => id !== ankh.id)
  this.stats().ankhsUsed = (this.stats().ankhsUsed ?? 0) + 1
  for (const slot of EQUIPMENT_SLOTS) if (hero.equipment[slot] === ankh.id) hero.equipment[slot] = null

  const deathPos = hero.pos
  // Non-locked branch: `BArray.setFalse` on heroFov/visited/mapped.
  level.heroFov.fill(false)
  level.visited.fill(false)
  level.mapped.fill(false)
  // `randomRespawnCell` counts every `Actor.findChar` occupant. The dead hero is
  // still in the actor list upstream, so exclude the previous candidate cell.
  let previous = deathPos
  let tries = 0
  let pos = -1
  for (;;) {
    pos = this.randomRespawnCell(hero, previous)
    tries++
    // Safety deviation: upstream's trap check is unbounded, so a floor whose
    // only passable cells are trapped would spin forever.
    requireRule(tries <= 5000, 'unimplemented', 'Level.randomRespawnCell retry loop did not settle')
    requireRule(pos !== -1, 'unimplemented',
      'Level.randomRespawnCell found no cell; InterlevelScene.resurrect has no fallback outside locked floors')
    const trap = this.trapEntries().some(entry => Number(entry.cell) === pos)
    const plant = (level.plants ?? []).some(entry => entry.pos === pos)
    if (!trap && !(plant && tries < 500)
      && trueDistance(level.width, deathPos, pos) > 30 - Math.trunc(tries / 10)) break
    previous = pos
  }
  // "directly trample grass".
  if (level.terrain[pos] === Terrain.HIGH_GRASS || level.terrain[pos] === Terrain.FURROWED_GRASS) this.setTerrain(pos, Terrain.GRASS)
  hero.pos = pos
  hero.previousPos = pos

  // `Hero.resurrect`: HP = HT, `live()`, LostInventory, Invisibility(3).
  hero.hp = hero.ht
  hero.active = true
  const detachedIds: number[] = []
  const detachedTypes: string[] = []
  for (const buff of this.w.actors) {
    if (!hero.buffIds.includes(buff.id)) continue
    if (keepsThroughRevival(buff.typeId, buff.components)) {
      const mutable = buff as Mutable<ActorState>
      mutable.active = true
      mutable.levelId = level.id
      continue
    }
    // `Hero.live()` detaches every non-revivePersists buff.
    detachedIds.push(buff.id)
    detachedTypes.push(buff.typeId)
  }
  if (detachedIds.length > 0) {
    const removed = new Set(detachedIds)
    ;(this.w as Mutable<WorldState>).actors = this.w.actors.filter(actor => !removed.has(actor.id))
    hero.buffIds = hero.buffIds.filter(id => !removed.has(id))
    this.emit('buff', hero, null, { action: 'ankh-resurrect-cleanse', typeIds: detachedTypes }, hero.pos, hero.pos)
  }
  // `Buff.affect(hero, Invisibility.class, 3f)`. The Web port stores one
  // `hero.invisible` counter; an existing counter is reused unchanged instead
  // of `FlavourBuff.spend(3)` consuming three of its turns.
  if (hero.invisible <= 0) hero.invisible = RESURRECT_INVISIBILITY_TURNS

  // LostInventory slice: empty every equipped slot except the kept weapon and
  // armor, recording the item id so the LostBackpack can restore the slot.
  const lost = planLostInventory(hero.equipment)
  for (const slot of EQUIPMENT_SLOTS) {
    const id = lost[slot]
    if (id === undefined) continue
    const item = this.w.items.find(entry => entry.id === id)
    requireRule(!!item, 'invalid-save', `Equipped item ${id} is missing`)
    ;(item as Mutable<ItemState>).location = { kind: 'inventory', ownerId: hero.id, containerId: null }
    hero.inventory.push(item.id)
    hero.equipment[slot] = null
  }
  const lostSlots = Object.keys(lost)
  if (lostSlots.length > 0) {
    ;(this.w as Mutable<WorldState>).systems = [
      ...this.w.systems.filter(component => component.typeId !== LOST_INVENTORY_COMPONENT_ID),
      lostInventoryComponent(lost) as Mutable<ComponentState>,
    ]
  }

  // `Dungeon.switchLevel` rebuilds the actor order for the level; the hero is
  // re-inserted first, then the surviving actors.
  this.w.scheduler.actorOrder = [
    hero.id,
    ...this.w.mobs.filter(mob => mob.active && mob.levelId === level.id).map(mob => mob.id),
    ...this.w.actors.filter(actor => actor.active && actor.levelId === level.id).map(actor => actor.id),
  ]
  // The actor that was acting when the hero died may be one of the detached
  // hero buffs; a dangling scheduler pointer would fail save validation.
  if (this.w.scheduler.currentActorId !== null && !this.w.scheduler.actorOrder.includes(this.w.scheduler.currentActorId)) {
    this.w.scheduler.currentActorId = null
  }
  this.w.phase = { kind: 'awaiting-command' }

  // `level.drop(new LostBackpack(), invPos)` + `Notes.add(LOST_PACK)` in
  // `InterlevelScene.resurrect`.
  this.spawnItem(LOST_BACKPACK_TYPE_ID, deathPos, 1)
  this.noteLandmark('LOST_PACK')
  // `Dungeon.switchLevel` -> `GameScene.switchLevel` -> `Dungeon.observe()`.
  this.refreshVision()
  this.emit('item', hero, null, {
    action: 'ankh-resurrect', itemId: ankh.id, typeId: ankh.typeId, hp: hero.hp,
    cell: pos, deathCell: deathPos, lostSlots,
  }, deathPos, pos)
}

/**
 * `LostBackpack.doPickUp`: detach LostInventory and re-equip the recorded
 * slots. In this slice the lost items sit in the backpack, so an item that was
 * re-equipped, sold or dropped again is left where it is.
 */
export function restoreLostInventoryImpl(this: Engine): void {
  // `LostBackpack.doPickUp` removes the landmark unconditionally.
  this.unnoteLandmark('LOST_PACK')
  const lost = readLostInventoryComponent(this.w.systems)
  if (lost === null) return
  const hero = this.w.hero as Mutable<HeroState>
  const restored: string[] = []
  for (const slot of EQUIPMENT_SLOTS) {
    const id = lost.slots[slot]
    if (id === undefined) continue
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.location.kind !== 'inventory' || item.location.ownerId !== hero.id) continue
    if (hero.equipment[slot] !== null) continue
    ;(item as Mutable<ItemState>).location = { kind: 'equipped', ownerId: hero.id, slot }
    hero.equipment[slot] = item.id
    hero.inventory = hero.inventory.filter(entry => entry !== item.id)
    restored.push(slot)
    this.emit('item', hero, null, { action: 'lost-inventory-restored', itemId: item.id, slot }, hero.pos, hero.pos)
  }
  ;(this.w as Mutable<WorldState>).systems = this.w.systems.filter(component => component.typeId !== LOST_INVENTORY_COMPONENT_ID)
  // `RingOfMight.doEquip` calls `Hero.updateHT(false)` after the recovered ring
  // is equipped; Strength is derived from the ring, so reconcile it too.
  this.reconcileRingStrength()
  this.recomputeHeroHT()
  // `Item.updateQuickslot` remains absent; the NOTE removal above matches
  // `Notes.remove(LOST_PACK)`.
  this.emit('item', hero, null, { action: 'lost-inventory-recovered', slots: restored }, hero.pos, hero.pos)
}
