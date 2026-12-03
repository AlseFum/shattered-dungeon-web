/**
 * Bags, heaps, pickup and item stacks — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { SHAKE_TOMB, type Mutable, type ItemState, type ItemId, type MapState, type ComponentState, type MobState, type HeroState, type ContentId, type Cell } from './contracts'
import { type ItemDefinition } from './content'
import { ITEM_IDS } from './content-ids'
import { requireRule, clone } from './validation'
import { bombFuseFor } from './engine-bombs'
import { TIMEKEEPERS_SANDBAG_TYPE_ID, AMULET_TYPE_ID, AMULET_PICKUP_MESSAGE_KEY, AMULET_CONFIRM_OPTIONS } from './engine-constants'
import { terrainFlags, TerrainFlag, Terrain } from './terrain'
import { itemLandingSurface } from './surfaces'
import { createSurvivalState, survivalComponents, SURVIVAL_CODEC_IDS } from './survival'
import { pointsInTalent } from './talents'
import { neighbours8 } from './grid'
import { trinketCarriedLevel, TRINKET_IDS, vialOfBloodDelayBurstHealing, vialOfBloodMaxHealPerTurn, vialOfBloodTotalHealMultiplier } from './trinkets'
import { rollWraithVariant } from './tormented-spirit'
import { cloakChargeCap, cloakInitialCharge } from './artifact-cloak'
import { LOST_BACKPACK_TYPE_ID } from './ankh'
import { journalDiscoveryEvent } from './journal-pages'
import { applyJournalPickup, emptyJournalState, journalStateFromSystems, writeJournalStateToSystems } from './journal-state'
import { detachQuickslotImpl, replaceQuickslotPlaceholdersImpl } from './engine-quickslot'
import { pickupPotImpl } from './honeypot'
import { missilePickupValid } from './upgraded-sets'

/**
   * Upstream `Item.collect` stack merge. The incoming item becomes the surviving
   * Web item (so command/event item ids remain valid); an existing stack in the
   * same container is absorbed and removed. Stack key follows upstream
   * `Item.isSimilar`: the content type, not the instance.
   *
   * The `Dungeon.quickslot.replacePlaceholder(this)` call at the end of
   * `Item.collect` lives here because every path that puts an item into the
   * hero's bag (pickup, purchase, craft, quest reward, developer give) merges
   * through this method first.
   */
export function stackIntoInventoryImpl(this: Engine, item: Mutable<ItemState>, containerId: ItemId | null): void {
    replaceQuickslotPlaceholdersImpl.call(this, item.id, item.typeId)
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (!definition?.stackable) return
    const keyDepth = (value: ItemState): number | null => {
      const component = value.components.find(part => part.typeId === 'content:key')
      return component && typeof component.data.depth === 'number' ? component.data.depth : null
    }
    const blandfruitPotion = (value: ItemState): string | null => {
      const component = value.components.find(part => part.typeId === 'content:blandfruit')
      return typeof component?.data.potion === 'string' ? component.data.potion : null
    }
    const existing = this.w.items.find(entry =>
      entry.id !== item.id
      && entry.typeId === item.typeId
      && entry.location.kind === 'inventory'
      && entry.location.ownerId === this.w.hero.id
      && entry.location.containerId === containerId
      // `Key.isSimilar` also requires the same key depth; keys are stackable.
      && (definition.key === undefined || keyDepth(entry) === keyDepth(item))
      // `Blandfruit.isSimilar` also requires the same potionAttrib.
      && (item.typeId !== ITEM_IDS.blandfruit || blandfruitPotion(entry) === blandfruitPotion(item)),
    ) as Mutable<ItemState> | undefined
    if (!existing) return
    item.quantity += existing.quantity
    item.identified = item.identified || existing.identified
    item.levelKnown = item.levelKnown || existing.levelKnown
    item.cursedKnown = item.cursedKnown || existing.cursedKnown
    item.cursed = item.cursed || existing.cursed
    // The port keeps the incoming stack id while `Item.merge` keeps the
    // existing object; move any quickslot reference to the surviving id.
    const slots = this.w.quickslots
    if (slots) {
      let changed = false
      const seen = new Set<string>()
      const next = slots.map(entry => {
        let value = entry === existing.id ? item.id : entry
        if (value !== entry) changed = true
        if (typeof value === 'string') {
          if (seen.has(value)) { changed = true; return null }
          seen.add(value)
        }
        return value
      })
      if (changed) (this.w as Mutable<typeof this.w>).quickslots = next
    }
    this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== existing.id)
    this.w.items = this.w.items.filter(entry => entry.id !== existing.id)
  }

export function collectHeapItemImpl(this: Engine, heap: Mutable<MapState['heaps'][number]>, id: string, automatic: boolean): boolean {
    const item = this.w.items.find(entry => entry.id === id)
    requireRule(item && heap.itemIds[0] === id, 'invalid-target', 'Only the top item of the current heap can be picked up')
    // `Noisemaker.doPickUp`: an armed noisemaker refuses pickup; a lit but
    // untriggered fuse is still snuffed like any other bomb.
    const fuse = bombFuseFor(this.bombContext(), id)
    if (fuse?.special === 'noisemaker' && fuse.triggered) return false
    this.snuffBombFuse(id)
    // `LostBackpack.doPickUp` restores the lost slots before `GameScene.pickUp`
    // collects the item itself.
    if (item.typeId === LOST_BACKPACK_TYPE_ID) this.restoreLostInventory()
    if (item.typeId === TIMEKEEPERS_SANDBAG_TYPE_ID) return this.collectHourglassSandbag(heap, item)
    if (item.typeId === 'item:energy-crystal') {
      // `EnergyCrystal.doPickUp`: adds to Dungeon.energy instead of the bag.
      heap.itemIds.shift()
      if (heap.itemIds.length === 0) this.map().heaps = this.map().heaps.filter(entry => entry !== heap)
      this.w.items = this.w.items.filter(entry => entry.id !== id)
      this.addAlchemyEnergy(item.quantity)
      this.emit('item', this.w.hero, null, { action: 'energy', itemId: id, typeId: item.typeId, energy: item.quantity }, this.w.hero.pos, this.w.hero.pos)
      return true
    }
    if (item.typeId === 'item:double-bomb') {
      // `DoubleBomb.doPickUp`: turns into one Bomb stack of quantity 2.
      const bomb = this.dep.createItem('item:bomb', this.nextItemId(), { kind: 'inventory', ownerId: this.w.hero.id, containerId: null }, 2) as Mutable<ItemState>
      const container = this.containerFor(bomb)
      if (container === undefined) return false
      bomb.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container }
      this.stackIntoInventory(bomb, container)
      this.w.items.push(bomb)
      this.w.hero.inventory.push(bomb.id)
      heap.itemIds.shift()
      if (heap.itemIds.length === 0) this.map().heaps = this.map().heaps.filter(entry => entry !== heap)
      this.w.items = this.w.items.filter(entry => entry.id !== id)
      this.emit('item', this.w.hero, null, { action: 'pickup', itemId: bomb.id, typeId: bomb.typeId, automatic })
      return true
    }
    if (item.typeId !== 'item:gold') {
      // `MissileWeapon.doPickUp`: a lower-level member of an upgraded set turns
      // to dust instead of entering the backpack.
      if (!missilePickupValid(this.w, item)) {
        const cell = item.location.kind === 'heap' ? item.location.cell : this.w.hero.pos
        heap.itemIds.shift()
        if (heap.itemIds.length === 0) this.map().heaps = this.map().heaps.filter(entry => entry !== heap)
        this.w.items = this.w.items.filter(entry => entry.id !== id)
        this.emit('log', this.w.hero, null, {
          action: 'missile-set-dust', itemId: id, typeId: item.typeId,
          messageKey: 'items.weapon.missiles.missileweapon.dust',
        }, this.w.hero.pos, cell)
        return true
      }
      const container = this.containerFor(item)
      if (container === undefined) return false
      heap.itemIds.shift()
      if (heap.itemIds.length === 0) this.map().heaps = this.map().heaps.filter(entry => entry !== heap)
      item.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container }
      this.stackIntoInventory(item, container)
      this.w.hero.inventory.push(id)
      // `Bag.collect` grabs matching backpack items as soon as the bag is owned.
      this.grabBagItems(item)
    } else {
      heap.itemIds.shift()
      if (heap.itemIds.length === 0) this.map().heaps = this.map().heaps.filter(entry => entry !== heap)
      const wealthRing = this.w.items.find(entry => entry.id === this.w.hero.equipment.ring)
      const wealthDefinition = wealthRing ? this.dep.definitions.get(wealthRing.typeId) as ItemDefinition | undefined : undefined
      const wealthMultiplier = wealthRing && wealthDefinition?.ring?.effect === 'wealth' ? 1 + 0.1 * (1 + Math.max(0, wealthRing.level) + this.spiritRingLevel('wealth')) : 1
      const armbandId = this.w.hero.equipment.artifact
      const armband = armbandId ? this.w.items.find(entry => entry.id === armbandId) : undefined
      const armbandDefinition = armband ? this.dep.definitions.get(armband.typeId) as ItemDefinition | undefined : undefined
      const armbandMultiplier = armband && armbandDefinition?.artifact?.passive === 'armband' ? 1.2 : 1
      const gainedGold = Math.round(item.quantity * wealthMultiplier * armbandMultiplier)
      this.w.gold += gainedGold
      this.stats().goldCollected += gainedGold
      this.w.items = this.w.items.filter(entry => entry.id !== id)
    }
    this.emit('item', this.w.hero, null, { action: 'pickup', itemId: id, typeId: item.typeId, automatic })
    // `DocumentPage.doPickUp` / `Guidebook.doPickUp`: report page discovery to
    // the Journal profile. This is emitted only when the item actually enters
    // the inventory (not on give/drop/spawn paths).
    const journal = journalDiscoveryEvent(item)
    if (journal) {
      this.emit('item', this.w.hero, null, journal, this.w.hero.pos, this.w.hero.pos)
      // Per-save `journal/Document` page state (see journal-state.ts). Applied
      // once per successful pickup, after the item entered the inventory.
      writeJournalStateToSystems(this.w.systems, applyJournalPickup(journalStateFromSystems(this.w.systems) ?? emptyJournalState(), item))
    }
    return true
  }

/** Upstream auto-pickup: items on the destination cell are collected only when no hostile is visible. */
export function autoPickupImpl(this: Engine): void {
    if (this.visibleHostile()) return
    let heap = this.map().heaps.find(entry => entry.cell === this.w.hero.pos && entry.type === 'heap')
    while (heap && heap.itemIds.length > 0) {
      const id = heap.itemIds[0]!
      const item = this.w.items.find(entry => entry.id === id)
      if (!this.collectHeapItem(heap, id, true)) break
      // `CeremonialCandle.doPickUp`: a successful automatic pickup puts it out.
      if (item?.typeId === 'item:ceremonial-candle') this.setCeremonialCandleAflame(item, false)
      if (this.openFirstAmuletConfirmation(item)) break
      if (heap.itemIds.length === 0) { heap = undefined; break }
    }
  }

export function setTerrainImpl(this: Engine, cell: number, terrain: number): void {
    const map = this.map(); const flags = terrainFlags(terrain)
    map.terrain[cell] = terrain; map.passable[cell] = !!(flags & TerrainFlag.PASSABLE); map.solid[cell] = !!(flags & TerrainFlag.SOLID); map.water[cell] = !!(flags & TerrainFlag.LIQUID); map.pit[cell] = !!(flags & TerrainFlag.PIT)
  }

export function ensureLockedFloorImpl(this: Engine): void {
    if (!this.map().locked || this.w.actors.some(a => a.active && a.typeId === 'buff:locked-floor')) return
    const state = this.survival()
    const created = createSurvivalState({ targetId: this.w.hero.id, hunger: state.hunger, regeneration: state.regeneration, warriorShield: state.warriorShield, lockedFloor: {} })
    requireRule(created.ok, 'unimplemented', 'LockedFloor could not be initialized')
    const component = survivalComponents(created.state).find(c => c.typeId === SURVIVAL_CODEC_IDS.lockedFloor)!
    const id = this.w.scheduler.nextActorId++
    this.w.actors.push({ id, typeId: 'buff:locked-floor', kind: 'buff', levelId: this.w.currentLevelId, time: this.w.scheduler.now, priority: -30, active: true, components: [clone(component) as Mutable<ComponentState>] })
    this.w.hero.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
  }

export function ownedImpl(this: Engine, id: string): Mutable<ItemState> {
    const item = this.w.items.find(i => i.id === id)
    requireRule(item && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === this.w.hero.id, 'invalid-target', 'Item is not owned by hero')
    return item
  }

export function bagDefinitionImpl(this: Engine, item: ItemState): NonNullable<ItemDefinition['bag']> | null {
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    return definition?.kind === 'item' ? definition.bag ?? null : null
  }

/**
   * The `instanceof` filter of each `items/bags/*` subclass. Item categories are
   * not enough: GooBlob/MetalShard/Stylus/Waterskin are `quest` items that a
   * specific bag accepts by concrete upstream class, and MagicalHolster accepts
   * `MissileWeapon` separately from melee weapons. `Bag` items are rejected by
   * every subclass override, so containers never nest.
   */
export function bagAcceptsItemImpl(this: Engine, bagDef: NonNullable<ItemDefinition['bag']>, itemDef: ItemDefinition): boolean {
    if (itemDef.kind !== 'item' || itemDef.bag) return false
    if (bagDef.allowedTypeIds?.includes(itemDef.id)) return true
    if (itemDef.weapon && bagDef.allowedWeaponClasses?.includes(itemDef.weapon.weaponClass)) return true
    return bagDef.allowedCategories.includes(itemDef.category)
  }

/** Carried items whose location puts them directly in `containerId`. */
export function containerItemsImpl(this: Engine, containerId: string | null): Mutable<ItemState>[] {
    const hero = this.w.hero
    return hero.inventory
      .map(id => this.w.items.find(entry => entry.id === id))
      .filter((entry): entry is Mutable<ItemState> => !!entry
        && entry.location.kind === 'inventory' && entry.location.ownerId === hero.id
        && entry.location.containerId === containerId)
  }

/** `Bag.canHold` capacity half: an existing instance/stack, or a free slot. */
export function containerCanHoldImpl(this: Engine, containerId: string | null, capacity: number, item: ItemState, itemDef: ItemDefinition): boolean {
    const contents = this.containerItems(containerId)
    if (contents.some(entry => entry.id === item.id)) return true
    if (contents.length < capacity) return true
    return itemDef.stackable && contents.some(entry => entry.typeId === item.typeId)
  }

export function bagCanHoldImpl(this: Engine, bag: ItemState, item: ItemState): boolean {
    const bagDef = this.bagDefinition(bag)
    const itemDef = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (!bagDef || !itemDef || !this.bagAcceptsItem(bagDef, itemDef)) return false
    return this.containerCanHold(bag.id, bagDef.capacity, item, itemDef)
  }

/**
   * `Belongings.Backpack.capacity()`: 20 plus one slot per carried bag, minus
   * one while the Champion's `secondWep` occupies its own inventory slot. Bags
   * are included in `containerItems(null)`, so each bag consumes exactly the one
   * slot its own `capacity()` adds; the net non-bag limit stays 20 (minus the
   * second weapon).
   */
export function backpackCapacityImpl(this: Engine): number {
    const bags = this.containerItems(null).filter(entry => this.bagDefinition(entry) !== null).length
    return 20 + bags - (this.w.hero.equipment['second-weapon'] ? 1 : 0)
  }

/**
   * Upstream `Item.collect`: specialist bags are tried in backpack order, then
   * the backpack itself. A Bag is always accepted by `Bag.canHold`
   * (`item instanceof Bag`), so collecting one never overflows the backpack.
   */
export function containerForImpl(this: Engine, item: ItemState): string | null | undefined {
    const hero = this.w.hero
    if (!this.bagDefinition(item)) {
      for (const id of hero.inventory) {
        const bag = this.w.items.find(entry => entry.id === id)
        if (!bag || bag.id === item.id || bag.location.kind !== 'inventory' || this.bagDefinition(bag) === null) continue
        if (this.bagCanHold(bag, item)) return bag.id
      }
    }
    const itemDef = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (!itemDef || this.bagDefinition(item)) return null
    return this.containerCanHold(null, this.backpackCapacity(), item, itemDef) ? null : undefined
  }

/**
   * `Bag.grabItems(container)`: when a specialist bag is collected, matching
   * items already in the backpack move into it. Upstream also refreshes the
   * quickslot; slots are id-based here, so only the merge can change one (a
   * moved stack may fill a placeholder of the same type via
   * `stackIntoInventory`).
   */
export function grabBagItemsImpl(this: Engine, bag: Mutable<ItemState>): void {
    const bagDef = this.bagDefinition(bag)
    if (!bagDef) return
    const hero = this.w.hero
    for (const id of [...hero.inventory]) {
      if (id === bag.id) continue
      const item = this.w.items.find(entry => entry.id === id)
      if (!item || item.location.kind !== 'inventory' || item.location.ownerId !== hero.id || item.location.containerId !== null) continue
      const itemDef = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      if (!itemDef || !this.bagAcceptsItem(bagDef, itemDef)) continue
      if (!this.containerCanHold(bag.id, bagDef.capacity, item, itemDef)) continue
      ;(item as Mutable<ItemState>).location = { kind: 'inventory', ownerId: hero.id, containerId: bag.id }
      this.stackIntoInventory(item as Mutable<ItemState>, bag.id)
    }
  }

/**
   * `Item.detachAll` calls `container.grabItems()` after freeing a slot, so the
   * bag refills from the backpack. Only the bag the item came from is refilled.
   */
export function refillBagImpl(this: Engine, containerId: string | null): void {
    if (containerId === null) return
    const bag = this.w.items.find(entry => entry.id === containerId)
    if (!bag || bag.location.kind !== 'inventory' || bag.location.ownerId !== this.w.hero.id) return
    this.grabBagItems(bag as Mutable<ItemState>)
  }

/** Huntress Liquid Nature: potions grow/entangle a 3x3 patch around the hero. */
export function liquidNatureImpl(this: Engine): void {
    const points = pointsInTalent(this.w.hero.talents, 'liquid-nature')
    if (points <= 0) return
    const map = this.map() as Mutable<MapState>
    const width = map.width
    const cells: number[] = []
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = this.w.hero.pos % width + dx
      const y = Math.floor(this.w.hero.pos / width) + dy
      if (x < 0 || y < 0 || x >= width || y >= Math.floor(map.terrain.length / width)) continue
      cells.push(x + y * width)
    }
    this.shuffle(cells)
    for (const cell of cells) {
      const mob = this.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.pos === cell && entry.alignment === 'enemy')
      if (mob) { (mob as Mutable<MobState>).rooted = true; (mob as Mutable<MobState>).rootedTurns = Math.max((mob as Mutable<MobState>).rootedTurns ?? 0, points) }
      const terrain = map.terrain[cell]
      if (terrain === Terrain.EMPTY || terrain === Terrain.EMBERS || terrain === Terrain.EMPTY_DECO) this.setTerrain(cell, Terrain.GRASS)
    }
    const total = Math.min(cells.length, 2 + 2 * points)
    for (const cell of cells.slice(0, total)) {
      const terrain = map.terrain[cell]
      if ((terrain === Terrain.EMPTY || terrain === Terrain.EMPTY_DECO || terrain === Terrain.EMBERS || terrain === Terrain.GRASS || terrain === Terrain.FURROWED_GRASS)) this.setTerrain(cell, Terrain.HIGH_GRASS)
    }
    this.refreshVision()
    this.emit('buff', this.w.hero, null, { action: 'liquid-nature', cells: total }, this.w.hero.pos, this.w.hero.pos)
  }

export function shuffleImpl<T>(this: Engine, values: T[]): void {
    for (let i = values.length - 1; i > 0; i--) {
      const j = this.random.Int(i + 1)
      const tmp = values[i]!; values[i] = values[j]!; values[j] = tmp
    }
  }

export function consumeImpl(this: Engine, item: Mutable<ItemState>, action: 'consume' | 'eat' | 'drink' | 'read' | 'throw' = 'consume'): void {
    // `Item.detach`-ed scrolls (ItemSelector pending / WndMetamorphReplace's
    // curItem) are no longer in the pack but are still live items awaiting the
    // selection outcome.
    const pending = item.location.kind === 'pending'
    requireRule(pending || item.location.kind === 'inventory', 'invalid-target', 'Consumable must be in inventory')
    const identified = item.identified
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (--item.quantity === 0) {
      // `Item.detach`: the last unit of a stackable item leaves a quantity-0
      // placeholder in its quick slot (`QuickSlot.convertToPlaceholder`) before
      // `detachAll` removes it; non-stackable items just clear the slot.
      if (!pending) detachQuickslotImpl.call(this, item.id, item.typeId, definition?.stackable === true)
      // `Item.detachAll`: consuming the last unit frees a bag slot, which then
      // refills from the backpack (`Bag.grabItems`).
      const containerId = item.location.kind === 'inventory' ? item.location.containerId : null
      this.w.items = this.w.items.filter(i => i.id !== item.id)
      if (!pending) {
        this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
        this.refillBag(containerId)
      }
    }
    this.emit('item', this.w.hero, null, { action, itemId: item.id, typeId: item.typeId, identified })
    if (action === 'drink' && definition?.category === 'potion') {
      const points = pointsInTalent(this.w.hero.talents, 'liquid-willpower')
      if (points > 0) {
        const shield = Math.round(this.w.hero.ht * (0.030 + 0.035 * points))
        this.w.hero.shielding += shield
        this.emit('buff', this.w.hero, null, { action: 'liquid-willpower', shielding: shield }, this.w.hero.pos, this.w.hero.pos)
      }
      this.liquidNature()
      const agility = pointsInTalent(this.w.hero.talents, 'liquid-agility')
      if (agility > 0) {
        (this.w.hero as Mutable<HeroState>).liquidAgilityUntil = this.w.scheduler.now + 5;
        (this.w.hero as Mutable<HeroState>).liquidAccuracyUses = 1
        this.emit('buff', this.w.hero, null, { action: 'liquid-agility', turns: 5 }, this.w.hero.pos, this.w.hero.pos)
      }
    }
    if (action === 'read' && definition?.category === 'scroll' && !this.anonymousScrollCast) {
      const stealth = pointsInTalent(this.w.hero.talents, 'inscribed-stealth')
      const inscribed = pointsInTalent(this.w.hero.talents, 'inscribed-power')
      if (inscribed > 0) { (this.w.hero as Mutable<HeroState>).inscribedPowerUses = 1 + inscribed; (this.w.hero as Mutable<HeroState>).inscribedPowerBonus = 2 }
      if (stealth > 0) {
        this.w.hero.invisible += 3 + 2 * stealth
        this.emit('buff', this.w.hero, null, { action: 'inscribed-stealth', turns: this.w.hero.invisible }, this.w.hero.pos, this.w.hero.pos)
      }
    }
  }

/**
   * `new TippedDart().collect() / new Dart().collect()`: create the item and put
   * it in the first container that can hold it, otherwise drop it at the hero.
   */
export function giveCreatedItemToHeroImpl(this: Engine, typeId: ContentId, quantity: number): Mutable<ItemState> {
    const hero = this.w.hero
    const item = clone(this.dep.createItem(typeId, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, quantity)) as Mutable<ItemState>
    const container = this.containerFor(item)
    if (container === undefined) {
      item.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: hero.pos }
      this.w.items.push(item)
      this.placeHeapItem(item, hero.pos)
      return item
    }
    item.location = { kind: 'inventory', ownerId: hero.id, containerId: container }
    this.stackIntoInventory(item, container)
    this.w.items.push(item)
    hero.inventory.push(item.id)
    return item
  }

export function wellAtImpl(this: Engine, cell: Cell): 'health' | 'awareness' | null {
    const generation = this.map().components.find(component => component.typeId === 'level:sewer-generation')
    const tiles = generation && Array.isArray(generation.data.customTiles) ? generation.data.customTiles as readonly Record<string, unknown>[] : []
    const tile = tiles.find(entry => entry.left === cell % this.map().width && entry.top === Math.floor(cell / this.map().width) && (entry.kind === 'well-health' || entry.kind === 'well-awareness'))
    return tile ? tile.kind === 'well-health' ? 'health' : 'awareness' : null
  }

export function applyWellImpl(this: Engine, cell: Cell, kind: 'health' | 'awareness', item: Mutable<ItemState>): boolean {
    if (kind === 'health') {
      const waterskin = item.components.find(component => component.typeId === 'content:waterskin')
      const ankh = item.components.find(component => component.typeId === 'content:ankh')
      if (waterskin) waterskin.data.volume = Number(waterskin.data.maxVolume ?? 20)
      else if (ankh) ankh.data.blessed = true
      else if (item.cursed) { (item as Mutable<ItemState>).cursed = false; (item as Mutable<ItemState>).cursedKnown = true }
      else return false
    } else {
      if (item.identified) return false
      this.identifyType(item)
    }
    this.setTerrain(cell, Terrain.EMPTY_WELL)
    const generation = this.map().components.find(component => component.typeId === 'level:sewer-generation')
    if (generation && Array.isArray(generation.data.customTiles)) {
      ;(generation.data as unknown as { customTiles: readonly Record<string, unknown>[] }).customTiles =
        (generation.data.customTiles as readonly Record<string, unknown>[]).filter(entry => !(entry.kind === 'well-health' || entry.kind === 'well-awareness') || entry.left !== cell % this.map().width || entry.top !== Math.floor(cell / this.map().width))
    }
    // `WellWater.affectCell`: the consumed well loses its landmark. This port
    // consumes the single-cell well in one use, so the upstream "all remaining
    // water is unvisited" branch collapses to an unconditional removal.
    this.unnoteLandmark(kind === 'health' ? 'WELL_OF_HEALTH' : 'WELL_OF_AWARENESS')
    this.emit('terrain', this.w.hero, null, { action: `well-${kind}`, cell, typeId: item.typeId }, this.w.hero.pos, cell)
    return true
  }

export function openChestImpl(this: Engine, cell: Cell): void {
    requireRule(this.validCell(cell) && this.distance(this.w.hero.pos, cell) <= 1, 'invalid-target', 'Chest must be adjacent')
    const heap = this.map().heaps.find(entry => entry.cell === cell)
    requireRule(
      heap !== undefined && ['chest', 'locked-chest', 'crystal-chest', 'tomb', 'skeleton', 'remains'].includes(heap.type),
      'invalid-target',
      'No openable container at that cell',
    )
    const container = heap.type
    if (container === 'locked-chest') {
      // `Hero.onOperateComplete`: `Notes.remove(new GoldenKey(Dungeon.depth))`.
      const key = this.depthKey('item:golden-key')
      requireRule(!!key, 'invalid-target', 'A Golden Key for this depth is required')
      this.consume(key, 'consume')
    }
    if (container === 'crystal-chest') {
      // `Hero.onOperateComplete`: `Notes.remove(new CrystalKey(Dungeon.depth))`.
      const key = this.depthKey('item:crystal-key')
      requireRule(!!key, 'invalid-target', 'A Crystal Key for this depth is required')
      this.consume(key, 'consume')
    }
    // `Heap.open` haunted branch: try `Wraith.spawnAt(pos)`, otherwise the hero
    // takes HP/2 (which can kill and fail the run with a Wraith cause).
    if ((container === 'remains' || container === 'skeleton') && heap.haunted) {
      if (!this.spawnHauntedWraith(cell)) {
        const damage = Math.trunc(this.w.hero.hp / 2)
        this.damage(this.w.hero, damage, null, false, { sourceBuff: 'effect:wraith-curse' })
        if (this.w.hero.hp <= 0 && this.w.phase.kind !== 'awaiting-selection') { this.recordHeroDeathCause(); this.recordBonesLeave(); this.w.phase = { kind: 'ended', reason: 'hero-dead' } }
        this.emit('log', this.w.hero, null, { action: 'wraith-curse', amount: damage }, this.w.hero.pos, cell)
      }
      this.emit('buff', this.w.hero, null, { action: 'cursed-remains' }, this.w.hero.pos, cell)
    }
    ;(heap as Mutable<MapState['heaps'][number]>).type = 'heap'
    ;(heap as Mutable<MapState['heaps'][number]>).seen = true
    // `Heap.open`: RingOfWealth.tryForBonusDrop(hero, 1) drops into this heap.
    this.tryForBonusDrop(cell, 1)
    // `Hero.actPickUp` (`:1221`): opening a tomb also shakes the screen.
    this.emit('open', this.w.hero, null, { cell, container, ...(container === 'tomb' ? { shake: SHAKE_TOMB } : {}) }, this.w.hero.pos, cell)
    this.spend(this.w.hero, 1)
  }

/**
   * `Wraith.spawnAt(pos)`: the heap cell if free, else a random free adjacent
   * cell, then the untyped 1/100 Tormented Spirit alt roll.
   */
export function spawnHauntedWraithImpl(this: Engine, cell: number): boolean {
    const map = this.map()
    const occupied = new Set(this.occupied())
    let pos = cell
    if (map.solid[cell] || occupied.has(cell)) {
      const candidates = neighbours8(map.width)
        .map(offset => cell + offset)
        .filter(candidate => this.validCell(candidate) && !map.solid[candidate] && !occupied.has(candidate))
      if (candidates.length === 0) return false
      pos = candidates[this.random.Int(candidates.length)]!
    }
    const typeId = rollWraithVariant(this.random, trinketCarriedLevel(this.w.items, this.w.hero.id, TRINKET_IDS.ratSkull))
    const wraith = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, pos, this.random)) as Mutable<MobState>
    wraith.ai = 'hunting'; wraith.target = this.w.hero.pos; wraith.enemyId = this.w.hero.id; wraith.enemySeen = true
    // `GameScene.add(w, SPAWN_DELAY = 2f)`.
    wraith.time = Math.ceil(this.w.scheduler.now + 2)
    this.w.mobs.push(wraith); map.mobIds.push(wraith.id); this.w.scheduler.actorOrder.push(wraith.id)
    this.emit('buff', this.w.hero, wraith, { action: 'haunted-remains-wraith' }, cell, pos)
    return true
  }

/** Upstream `Key.depth` matching: `Notes.remove(new <Key>(Dungeon.depth))`. */
export function depthKeyImpl(this: Engine, typeId: string): Mutable<ItemState> | undefined {
    return this.w.items.find(item =>
      item.typeId === typeId
      && item.location.kind === 'inventory' && item.location.ownerId === this.w.hero.id
      && item.components.some(part => part.typeId === 'content:key' && part.data.depth === this.map().depth),
    )
  }

/**
 * `Dewdrop.consumeDew(quantity, hero, force)`: 5% HT per drop heals the hero,
 * Shielding Dew turns the overflow of a stack into barrier (20% HT per talent
 * point, minus the shield already up) and a hero at full health refuses the
 * dew unless `force` is set (the entrance/exit terrain rule, or a Waterskin
 * drink). Returns false when the dew stayed in the heap.
 */
export function consumeDewImpl(this: Engine, quantity: number, force: boolean): boolean {
    const hero = this.w.hero
    const effect = Math.round(hero.ht * 0.05 * quantity)
    const vialLevel = this.trinketLevel(TRINKET_IDS.vialOfBlood)
    const delayed = vialLevel >= 0 && vialOfBloodDelayBurstHealing(vialLevel)
    let heal = Math.min(hero.ht - hero.hp, effect)
    let shield = 0
    const dew = pointsInTalent(hero.talents, 'shielding-dew')
    if (dew > 0) {
      // With the Vial of Blood delaying the burst, only the healing that fits
      // under max HP is allocated; the rest becomes shielding (unboosted).
      if (quantity > 1 && heal < effect && delayed) heal = Math.round(heal / vialOfBloodTotalHealMultiplier(vialLevel))
      shield = effect - heal
      const maxShield = Math.round(hero.ht * 0.2 * dew)
      shield = Math.min(shield, maxShield - (hero.shielding ?? 0))
    }
    if (heal <= 0 && shield <= 0) {
      if (!force) {
        this.emit('log', hero, null, { action: 'dew-full', messageKey: 'items.dewdrop.already_full' }, hero.pos, hero.pos)
        return false
      }
    } else {
      if (heal > 0 && quantity > 1 && delayed) {
        // `Healing.setHeal(heal, 0, maxHealPerTurn(), true)` scales by the
        // vial multiplier again before the per-turn cap applies.
        const amount = Math.round(heal * vialOfBloodTotalHealMultiplier(vialLevel))
        this.setHealing(hero.id, amount, 0, vialOfBloodMaxHealPerTurn(vialLevel, hero.ht), vialLevel)
      } else if (heal > 0) {
        hero.hp += heal
        this.emit('heal', hero, hero, { amount: heal, action: 'dewdrop-heal' })
      }
      if (shield > 0) {
        hero.shielding = (hero.shielding ?? 0) + shield
        this.emit('buff', hero, null, { action: 'shielding-dew', amount: shield, shielding: shield }, hero.pos, hero.pos)
      }
    }
    return true
  }

export function pickupImpl(this: Engine, id: string): void {
    const heap = this.map().heaps.find(h => h.cell === this.w.hero.pos)
    requireRule(heap && (heap.type === 'heap' || heap.type === 'chest') && heap.itemIds[0] === id, 'invalid-target', 'Only the top item of the current heap can be picked up')
    const item = this.w.items.find(entry => entry.id === id)
    const fuse = bombFuseFor(this.bombContext(), id)
    requireRule(!(fuse?.special === 'noisemaker' && fuse.triggered), 'invalid-target', 'An armed noisemaker cannot be picked up')
    if (item?.typeId === TIMEKEEPERS_SANDBAG_TYPE_ID) {
      if (this.collectHourglassSandbag(heap, item)) this.spend(this.w.hero, 1)
      return
    }
    if (item?.typeId === 'item:dewdrop') {
      // `Dewdrop.doPickUp`: an unfilled Waterskin collects the drop; otherwise
      // `consumeDew(1, hero, force)` — force is the entrance/exit terrain rule.
      const hero = this.w.hero
      const waterskin = this.w.items.find(entry => entry.typeId === 'item:waterskin')
      const skin = waterskin?.components.find(component => component.typeId === 'content:waterskin')
      const maxVolume = Number(skin?.data.maxVolume ?? 20)
      const volume = Number(skin?.data.volume ?? 0)
      if (skin && volume < maxVolume) {
        ;(skin as Mutable<ComponentState>).data.volume = Math.min(maxVolume, volume + item.quantity)
      } else {
        // `Dewdrop.doPickUp` forces the drop on entrance/exit terrain so the
        // level transition cannot be blocked by a full-health hero.
        const terrain = this.map().terrain[hero.pos] ?? 0
        const forced = terrain === Terrain.ENTRANCE || terrain === Terrain.ENTRANCE_SP || terrain === Terrain.EXIT || terrain === Terrain.UNLOCKED_EXIT
        if (!this.consumeDew(item.quantity, forced)) return
        // `Dewdrop.doPickUp` counts one use in this branch only; the Waterskin's
        // `collectDew` above is not a use.
        this.emit('item', this.w.hero, null, { action: 'catalog-use', itemId: id, typeId: item.typeId, uses: 1 }, this.w.hero.pos, this.w.hero.pos)
      }
      ;(heap as Mutable<MapState['heaps'][number]>).itemIds = heap.itemIds.filter(entry => entry !== id)
      this.w.items = this.w.items.filter(entry => entry.id !== id)
      this.emit('item', this.w.hero, null, { action: 'dew-collect', itemId: id, typeId: item.typeId, quantity: item.quantity }, this.w.hero.pos, this.w.hero.pos)
      // `Dewdrop.doPickUp` ends with `spendAndNext(pickupDelay())`.
      this.spend(hero, this.pickupDelayOf(id))
      return
    }
    if (item?.typeId === ITEM_IDS.driedRosePetal) {
      // `DriedRose.Petal.doPickUp`: no carried rose means a warning and
      // `return false`, so the petal stays on the heap and no turn passes. At
      // `levelCap` the petal is consumed for nothing. Every consuming branch
      // ends with `spendAndNext(pickupDelay())`.
      const verdict = this.collectRosePetal(item)
      if (verdict === 'no_rose') return
      ;(heap as Mutable<MapState['heaps'][number]>).itemIds = heap.itemIds.filter(entry => entry !== id)
      this.w.items = this.w.items.filter(entry => entry.id !== id)
      // `upgraded` is the renderer's DEWDROP gate: `DriedRose.java:522` only plays
      // the sample in the branch that actually upgraded the rose.
      this.emit('item', this.w.hero, null, { action: 'rose-petal', itemId: id, typeId: item.typeId, upgraded: verdict === 'level_up' }, this.w.hero.pos, this.w.hero.pos)
      this.spend(this.w.hero, this.pickupDelayOf(id))
      return
    }
    requireRule(this.collectHeapItem(heap, id, false), 'unimplemented', 'No bag has room for this item')
    // `ShatteredPot.doPickUp`: the carried pot reclaims its bees.
    if (item?.typeId === 'item:shattered-pot') pickupPotImpl.call(this, item as Mutable<ItemState>, this.w.hero.pos, this.w.hero.id)
    // `CeremonialCandle.doPickUp`: a successful pickup puts the candle out.
    if (item?.typeId === 'item:ceremonial-candle') this.setCeremonialCandleAflame(item, false)
    // `Amulet.doPickUp`: the first pickup sets `Statistics.amuletObtained`,
    // refunds the pickup cooldown (`hero.spend(-hero.cooldown())`) and shows
    // `AmuletScene` with `noText = false`. The port has no fractional cooldown,
    // so the first Amulet pickup spends no turn and opens the same
    // end/stay confirmation through the selection protocol.
    if (this.openFirstAmuletConfirmation(item)) return
    this.spend(this.w.hero, 1)
  }

/**
   * First `Amulet.doPickUp` only. Later pickups and `Amulet.execute(AC_END)`
   * use the no-text `AmuletScene` branch handled by `useItem`.
   */
export function openFirstAmuletConfirmationImpl(this: Engine, item: ItemState | undefined): boolean {
    if (item?.typeId !== AMULET_TYPE_ID || this.stats().amuletObtained) return false
    this.stats().amuletObtained = true
    const requestId = `amulet:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'confirmation', requestId, messageKey: AMULET_PICKUP_MESSAGE_KEY, options: [...AMULET_CONFIRM_OPTIONS], cancel: 'forbidden' } }
    this.emit('item', this.w.hero, null, { action: 'amulet-pickup', itemId: item.id, typeId: item.typeId }, this.w.hero.pos, this.w.hero.pos)
    return true
  }

export function spawnItemImpl(this: Engine, typeId: ContentId, cell: number, quantity: number, mutate?: (item: Mutable<ItemState>) => void): void {
    const definition = this.dep.definitions.get(typeId)
    requireRule(definition && definition.status !== 'unimplemented', 'unimplemented', `Item ${typeId} is not implemented`)
    const id = `item:${this.saveData.payload.nextItemSequence++}`
    const item = this.dep.createItem(typeId, id, { kind: 'heap', levelId: this.w.currentLevelId, cell }, quantity)
    if (mutate) mutate(item as Mutable<ItemState>)
    this.w.items.push(clone(item) as Mutable<ItemState>)
    let heap = this.map().heaps.find(h => h.cell === cell)
    if (!heap) { heap = { cell, type: 'heap', seen: !!this.map().heroFov[cell], autoExplored: true, itemIds: [], components: [] }; this.map().heaps.push(heap) }
    heap.itemIds.unshift(id)
    // `Level.drop` sets `heap.seen = heroFOV[cell]` on a new heap; `ItemSprite.drop`
    // only samples the landing sound while the heap is seen (`ItemSprite.java:340`).
    this.emit('item', null, null, { action: 'drop', itemId: id, typeId, quantity, visible: heap.seen, surface: itemLandingSurface(this.map(), cell) }, null, cell)
  }

/**
   * Developer-only direct delivery. Unlike dev:spawn-item this does not create
   * a heap and does not require a pickup, so item debugging is one command and
   * stays identical in the CLI and GUI adapters.
   */
export function giveItemImpl(this: Engine, typeId: ContentId, quantity = 1, level = 0, charges?: number, cursed = false, depth?: number): void {
    const definition = this.dep.definitions.get(typeId) as ItemDefinition | undefined
    requireRule(definition?.kind === 'item' && definition.status !== 'unimplemented', 'unimplemented', `Item ${typeId} is not implemented`)
    requireRule(Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 999, 'invalid-command', 'Invalid item quantity')
    requireRule(definition.stackable || quantity === 1, 'invalid-command', `${typeId} is not stackable`)
    requireRule(Number.isSafeInteger(level) && level >= -3 && level <= 10, 'invalid-command', 'Item level out of range')
    requireRule(depth === undefined || definition.key !== undefined, 'invalid-command', `depth is not valid for ${typeId}`)
    requireRule(depth === undefined || (Number.isSafeInteger(depth) && depth >= 0), 'invalid-command', 'Key depth must be a non-negative integer')
    const id = `item:${this.saveData.payload.nextItemSequence++}`
    const item = clone(this.dep.createItem(typeId, id, { kind: 'inventory', ownerId: this.w.hero.id, containerId: null }, quantity, depth === undefined ? {} : { depth })) as Mutable<ItemState>
    item.level = level
    if (cursed) { item.cursed = true; item.cursedKnown = true }
    if (definition.wand) {
      const max = Math.min(definition.wand.initialCharges + Math.max(0, level), 10)
      const current = charges ?? max
      item.charges = Math.max(0, Math.min(max, Number.isSafeInteger(current) ? current : max))
    } else if (definition.artifact) {
      const artifact = item.components.find(component => component.typeId === 'content:artifact')
      if (artifact) {
        // `CloakOfShadows` seeds `charge = chargeCap = min(level()+3, 10)`, so a
        // developer/leveled copy must use the level-dependent cap, not the
        // static level-10 maximum.
        const cloak = typeId === 'item:cloak-of-shadows'
        const cap = cloak ? cloakChargeCap(level) : this.artifactChargeCap(definition.artifact, level)
        const initial = cloak ? cloakInitialCharge(level) : this.artifactInitialCharge(definition.artifact, level)
        const current = charges ?? initial
        const value = Math.max(0, Number.isSafeInteger(current) ? current : 0)
        // `Artifact.chargeCap == 0` means "no cap" (EtherealChains soft-caps at
        // 5+2*level, AlchemistsToolkit stores uncapped energy), so only clamp a
        // real cap. Without this the chains' initial 5 would be clamped to 0.
        artifact.data.charge = cap > 0 ? Math.min(cap, value) : value
        artifact.data.partialCharge = 0
      }
    } else {
      requireRule(charges === undefined, 'invalid-command', 'Charges are only valid for wands or artifacts')
    }
    const container = this.containerFor(item)
    requireRule(container !== undefined, 'unimplemented', 'No bag has room for this item')
    item.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container }
    this.stackIntoInventory(item, container)
    this.w.items.push(item)
    this.w.hero.inventory.unshift(id)
    if (definition.bag) this.grabBagItems(item)
    this.emit('item', this.w.hero, null, { action: 'give', itemId: id, typeId, quantity, level }, null, this.w.hero.pos)
  }
