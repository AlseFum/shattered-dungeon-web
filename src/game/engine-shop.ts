/*
 * Shopkeeper behaviour extracted from engine.ts: trade, buyback, theft,
 * harm/flee/cleanse and the ImpShopkeeper stock placement.
 *
 * Derived from the pinned upstream commit:
 *   actors/mobs/npcs/Shopkeeper.java
 *   actors/mobs/npcs/ImpShopkeeper.java
 *   levels/rooms/special/ShopRoom.java
 *   levels/rooms/standard/ImpShopRoom.java
 *   levels/CityBossLevel.java (unseal/spawnShop)
 *   windows/WndTradeItem.java
 *   actors/artifacts/MasterThievesArmband.java (Thievery.steal/stealChance)
 *
 */
import type { CharState, ComponentState, ContentId, HazardState, HeapState, HeroClass, ItemState, JsonObject, MapState, MobState, Mutable, WorldState } from './contracts'
import type { Engine, EngineDependencies } from './engine'

import { CITY_TOP_DOOR } from './engine-geometry'
import { CITY_IMP_SHOP_BOUNDS, CITY_IMP_SHOP_CENTER } from './boss-levels'
import { shopGrownBounds, shopInteriorPoints, shopSpiralPoints, shopUnconnectedEntrance, type ShopPoint } from './shop-placement'
import { Terrain } from './terrain'
import { ITEM_IDS, type ItemDefinition } from './content'
import { itemValue, shopSellPrice } from './item-value'
import type { GenerationRandom } from './rooms/geometry'
import { chooseShopBag, shopBagLimitedDropKey, SHOP_BAG_IDS, type ShopStockItem } from './shop'
import { shopkeeperDialogue } from './shop-dialogue'
import { randomMobLootUsingDefaults } from './mob-loot'
import { tippedDartForSeed } from './darts'
import { equipmentUpstreamClassFor, rollEquipmentRandom } from './item-generator-equipment'
import { rollArtifactRandom, rollRingOrWand } from './item-generator-factories'
import { clone, requireRule } from './validation'
import { removeLandmarkFromSystems } from './notes'

/** Both merchant subclasses share `Shopkeeper.interact`/`sell`/`flee`. */
const SHOPKEEPER_TYPE_IDS: ReadonlySet<string> = new Set(['mob:shopkeeper', 'mob:imp-shopkeeper'])
const IMP_SHOPKEEPER_TYPE_ID = 'mob:imp-shopkeeper'
export const IMP_SHOP_STOCK_COMPONENT_ID = 'engine:imp-shop-stock'

export function isShopkeeperType(typeId: string): boolean {
  return SHOPKEEPER_TYPE_IDS.has(typeId)
}

export function isImpShopkeeperType(typeId: string): boolean {
  return typeId === IMP_SHOPKEEPER_TYPE_ID
}

export interface ShopContext {
  readonly w: Mutable<WorldState>
  readonly dep: EngineDependencies
  /**
   * `Dungeon.depth` stream for theft rolls and `Random.Long`-seeded stock.
   * Optional only so the pure cleanse/harm unit fixture can omit it; the theft
   * and restock entry points require it at runtime.
   */
  readonly random?: GenerationRandom
  map(): Mutable<MapState>
  distance(a: number, b: number): number
  emit(type: 'item' | 'log', actor: CharState | null, target: CharState | null, data?: JsonObject, from?: number | null, to?: number | null): void
  owned(id: string): Mutable<ItemState>
  containerFor(item: ItemState): string | null | undefined
  nextItemId(): string
  /** `Item.doPickUp` stacking for the engine; optional for pure unit fixtures. */
  stackIntoInventory?(item: Mutable<ItemState>, containerId: string | null): void
}

/* ---------------------------------------------------------------------- *
 * Upstream Chinese message bundle (actors_zh.properties, pinned commit)
 * ---------------------------------------------------------------------- */

const SHOPKEEPER_WARN = '小心！我不会警告你第二次了。'
const SHOPKEEPER_THIEF = '小偷，小偷！'
const SHOPKEEPER_FLEE = '店主关店跑路了！'
const SHOPKEEPER_BUYBACK = '店主不情不愿地退还了你的物品。'
const IMP_SHOPKEEPER_THIEF = '我本以为我可以相信你！'
const IMP_SHOPKEEPER_BUYBACK = '小恶魔爽快地退还了你的物品。'
const IMP_SHOPKEEPER_GREETING = '你好，英雄！'
const IMP_SHOPKEEPER_GREETING_ASCENT = '英雄你都做了些什么？要做买卖就快点，我可不想在这里久留！'
const SHOPKEEPER_TALK_ASCENT = '无论你打算用那个护符做什么，我都不想掺和。买点东西，然后赶紧离开，咱俩都该闪人了！'

function merchantMessageKey(mob: MobState, key: string): string {
  return `${isImpShopkeeperType(mob.typeId) ? 'actors.mobs.npcs.impshopkeeper' : 'actors.mobs.npcs.shopkeeper'}.${key}`
}

function heroHasAscension(ctx: ShopContext): boolean {
  const hero = ctx.w.hero
  return ctx.w.actors.some(actor => actor.active
    && actor.typeId === 'buff:ascension-challenge'
    && hero.buffIds.includes(actor.id))
}

/**
 * `Shopkeeper.chatText()`: Ascension first, then the exact depth buckets.
 * Depth 20 is the CityBossLevel ImpShop (halls); 21 is the LastShopLevel
 * fallback (`case 6: default`), not halls. `shop-dialogue.ts` owns the copied
 * prison/caves/city/halls strings; only the bucket selection lives here.
 */
export function shopkeeperTalkText(depth: number, heroClass: HeroClass, ascension: boolean): string {
  if (ascension) return SHOPKEEPER_TALK_ASCENT
  if (depth === 20) return shopkeeperDialogue(21, heroClass)
  if (depth >= 21) return shopkeeperDialogue(6, heroClass)
  return shopkeeperDialogue(depth, heroClass)
}

/** `ImpShopkeeper.act` first-sight yell. */
export function impShopkeeperGreeting(ascension: boolean): string {
  return ascension ? IMP_SHOPKEEPER_GREETING_ASCENT : IMP_SHOPKEEPER_GREETING
}

/* ---------------------------------------------------------------------- *
 * Selling and buyback
 * ---------------------------------------------------------------------- */

function hasSeal(item: ItemState): boolean {
  return item.components.some(component => component.typeId === 'content:seal-attachment')
}

export function sell(ctx: ShopContext, itemId: string, quantity?: number): void {
  const hero = ctx.w.hero
  const shopkeeper = adjacentShopkeeper(ctx)
  requireRule(!!shopkeeper, 'invalid-target', 'Stand next to the shopkeeper to sell')
  const item = ctx.owned(itemId)
  const definition = ctx.dep.definitions.get(item.typeId) as ItemDefinition | undefined
  requireRule(!!definition, 'unimplemented', 'Item is not defined')
  requireRule(quantity === undefined || (Number.isInteger(quantity) && quantity === 1), 'invalid-target', 'Only one unit or the whole stack can be sold')
  // `Shopkeeper.canSell`: run every guard before mutating the inventory.
  requireRule(itemValue(item, definition!) > 0, 'invalid-target', 'This item has no value')
  requireRule(!(definition!.unique && !definition!.stackable), 'invalid-target', 'Unique equipment cannot be sold')
  requireRule(!hasSeal(item), 'invalid-target', 'Armor with an affixed seal cannot be sold')
  if (item.location.kind === 'equipped') requireRule(!item.cursed, 'invalid-target', 'Cursed equipment cannot be sold')
  requireRule(!(quantity === 1 && item.location.kind === 'equipped'), 'invalid-target', 'Unequip the stack before selling one unit')
  // `WndTradeItem.sellOne`: detach one unit (quantity 1), credit its value, keep the rest.
  let sold = item
  if (quantity === 1 && item.quantity > 1) {
    sold = clone(item) as Mutable<ItemState>
    sold.id = ctx.nextItemId()
    sold.quantity = 1
    item.quantity -= 1
    ctx.w.items.push(sold)
  } else {
    if (item.location.kind === 'equipped') ctx.w.hero.equipment[item.location.slot] = null
    ctx.w.hero.inventory = ctx.w.hero.inventory.filter(id => id !== item.id)
  }
  const value = shopSellPrice(itemValue(sold, definition!))
  requireRule(value > 0, 'invalid-target', 'This item has no value')
  // `Shopkeeper.buybackItems` keeps the last three sold items on the NPC.
  const state = shopkeeperState(shopkeeper!, true)!
  const buyback = Array.isArray(state.data.buybackItemIds) ? [...state.data.buybackItemIds as string[]] : []
  sold.location = { kind: 'inventory', ownerId: shopkeeper!.id, containerId: null }
  buyback.push(sold.id)
  while (buyback.length > 3) {
    const evicted = buyback.shift()!
    ctx.w.items = ctx.w.items.filter(entry => entry.id !== evicted)
  }
  state.data.buybackItemIds = buyback
  ctx.w.gold += value
  // `new Gold(value).doPickUp(hero)` increments Statistics.goldCollected.
  if (ctx.w.statistics) ctx.w.statistics.goldCollected += value
  ctx.emit('item', hero, null, { action: 'sell', itemId: sold.id, typeId: sold.typeId, value, wholeStack: sold === item }, shopkeeper!.pos, hero.pos)
}

/**
 * Buying back an item the shopkeeper holds: `Shopkeeper.interact()` buyback
 * options cost `item.value()` and require adjacency. `Shopkeeper.buyback`
 * subtracts the returned value from `Statistics.goldCollected`.
 */
export function buyback(ctx: ShopContext, itemId: string): void {
  const hero = ctx.w.hero
  const shopkeeper = adjacentShopkeeper(ctx)
  requireRule(!!shopkeeper, 'invalid-target', 'Stand next to the shopkeeper to buy back')
  const state = shopkeeperState(shopkeeper!)
  const buyback = state && Array.isArray(state.data.buybackItemIds) ? state.data.buybackItemIds as string[] : []
  requireRule(buyback.includes(itemId), 'invalid-target', 'This item is not in the buyback list')
  const item = ctx.w.items.find(entry => entry.id === itemId && entry.location.kind === 'inventory' && entry.location.ownerId === shopkeeper!.id)
  requireRule(!!item, 'invalid-target', 'Buyback item is missing')
  const definition = ctx.dep.definitions.get(item!.typeId) as ItemDefinition | undefined
  requireRule(!!definition, 'unimplemented', 'Item is not defined')
  const price = itemValue(item!, definition!)
  requireRule(ctx.w.gold >= price, 'invalid-target', 'Not enough gold')
  const container = ctx.containerFor(item!)
  ctx.w.gold -= price
  if (ctx.w.statistics) ctx.w.statistics.goldCollected -= price
  if (container !== undefined) {
    item!.location = { kind: 'inventory', ownerId: hero.id, containerId: container ?? null }
    ctx.stackIntoInventory?.(item!, container ?? null)
    hero.inventory.push(item!.id)
  } else {
    // `Shopkeeper.interact` buyback: a failed `doPickUp` drops at hero.pos.
    dropAt(ctx, item!, hero.pos)
  }
  state!.data.buybackItemIds = buyback.filter(id => id !== itemId)
  ctx.emit('item', hero, null, {
    action: 'buyback', itemId: item!.id, typeId: item!.typeId, price,
    messageKey: merchantMessageKey(shopkeeper!, 'buyback'),
    text: isImpShopkeeperType(shopkeeper!.typeId) ? IMP_SHOPKEEPER_BUYBACK : SHOPKEEPER_BUYBACK,
  }, shopkeeper!.pos, hero.pos)
}

/* ---------------------------------------------------------------------- *
 * Theft (WndTradeItem steal button + MasterThievesArmband.Thievery)
 * ---------------------------------------------------------------------- */

interface EquippedArmband {
  readonly item: Mutable<ItemState>
  readonly data: Mutable<ComponentState>
}

function equippedArmband(ctx: ShopContext): EquippedArmband | null {
  const id = ctx.w.hero.equipment.artifact
  const item = id ? ctx.w.items.find(entry => entry.id === id) : undefined
  if (!item) return null
  const definition = ctx.dep.definitions.get(item.typeId) as ItemDefinition | undefined
  if (definition?.artifact?.passive !== 'armband') return null
  const data = item.components.find(component => component.typeId === 'content:artifact')
  return data ? { item, data: data as Mutable<ComponentState> } : null
}

/** `Thievery.chargesToUse`: `10 + level/2f` per charge, capped by held charge. */
export interface StealOffer {
  /** `MasterThievesArmband.Thievery.stealChance`, capped at 1. */
  readonly chance: number
  /** `Thievery.chargesToUse(item)`. */
  readonly chargesToUse: number
}

/**
 * The steal button's availability: `WndTradeItem` only shows it while the
 * armband is uncursed and has charges to spare for this item's value.
 */
export function stealOffer(value: number, armbandLevel: number, armbandCharge: number, cursed: boolean): StealOffer | null {
  if (value <= 0 || cursed) return null
  const charge = Math.trunc(Math.max(0, armbandCharge))
  if (charge <= 0) return null
  const { used, valUsing } = armbandChargesToUse(value, armbandLevel, charge)
  if (used <= 0) return null
  return { chance: Math.min(1, valUsing / value), chargesToUse: used }
}

function armbandChargesToUse(value: number, level: number, charge: number): { used: number; valUsing: number } {
  const perCharge = 10 + level / 2
  let valUsing = 0
  let used = 0
  while (valUsing < value && used < charge) {
    valUsing += perCharge
    used++
  }
  return { used, valUsing }
}

function shopkeepersOnLevel(ctx: ShopContext): Mutable<MobState>[] {
  return ctx.w.mobs.filter(mob => mob.active && mob.hp > 0
    && isShopkeeperType(mob.typeId)
    && mob.levelId === ctx.w.currentLevelId) as Mutable<MobState>[]
}

function adjacentShopkeeper(ctx: ShopContext): Mutable<MobState> | undefined {
  const hero = ctx.w.hero
  return shopkeepersOnLevel(ctx).find(mob => ctx.distance(hero.pos, mob.pos) <= 1)
}

function firstShopkeeper(ctx: ShopContext): Mutable<MobState> | undefined {
  return shopkeepersOnLevel(ctx)[0]
}

/** `Dungeon.level.drop(item, cell)`: merge into an existing heap at that cell. */
function dropAt(ctx: ShopContext, item: Mutable<ItemState>, cell: number): void {
  item.location = { kind: 'heap', levelId: ctx.w.currentLevelId, cell }
  const heap = ctx.map().heaps.find(entry => entry.cell === cell)
  if (heap) (heap as Mutable<MapState['heaps'][number]>).itemIds.push(item.id)
  else ctx.map().heaps.push({ cell, type: 'heap', seen: true, itemIds: [item.id], components: [] })
}

/**
 * `WndTradeItem` steal button: the hero stands on the single FOR_SALE heap.
 * `Thievery.steal` consumes the charge cost and rolls the chance; a failed
 * sub-1 roll yells `thief` on the shopkeeper and calls `Shopkeeper.flee()`
 * (which destroys the stock). The buy window steals without spending a turn.
 */
export function steal(ctx: ShopContext, cell: number): void {
  const hero = ctx.w.hero
  requireRule(thisIsHeroCell(ctx, cell), 'invalid-target', 'Stand on the shop item to steal it')
  const heap = ctx.map().heaps.find(entry => entry.cell === cell && entry.type === 'for_sale')
  requireRule(!!heap && heap.itemIds.length === 1, 'invalid-target', 'No single shop item at this cell')
  const item = ctx.w.items.find(entry => entry.id === heap!.itemIds[0])
  requireRule(!!item, 'invalid-target', 'Shop item is missing')
  const definition = ctx.dep.definitions.get(item!.typeId) as ItemDefinition | undefined
  requireRule(!!definition, 'unimplemented', 'Shop item is not defined')
  const value = itemValue(item!, definition!)
  requireRule(value > 0, 'invalid-target', 'This item cannot be stolen')

  const armband = equippedArmband(ctx)
  requireRule(!!armband, 'invalid-target', 'Equip the Master Thieves Armband to steal')
  requireRule(!armband!.item.cursed, 'invalid-target', 'A cursed Master Thieves Armband cannot steal')
  const charge = Math.trunc(Number(armband!.data.data.charge ?? 0))
  requireRule(charge > 0, 'invalid-target', 'The Master Thieves Armband has no charge')
  const level = armband!.item.level
  const offer = stealOffer(value, level, charge, false)
  requireRule(!!offer, 'invalid-target', 'The Master Thieves Armband has no charge')
  requireRule(!!ctx.random, 'unimplemented', 'Theft requires the engine random stream')
  const used = offer!.chargesToUse
  const chance = offer!.chance
  const roll = ctx.random!.Float()

  if (roll > chance) {
    // `WndTradeItem`: mob.yell(thief); ((Shopkeeper)mob).flee(); hide the window.
    const shopkeeper = firstShopkeeper(ctx)
    if (shopkeeper) {
      ctx.emit('log', shopkeeper, hero, {
        action: 'shopkeeper-thief', npcTypeId: shopkeeper.typeId,
        messageKey: merchantMessageKey(shopkeeper, 'thief'),
        text: isImpShopkeeperType(shopkeeper.typeId) ? IMP_SHOPKEEPER_THIEF : SHOPKEEPER_THIEF,
      }, shopkeeper.pos, hero.pos)
      shopkeeperFlee(ctx, shopkeeper)
    }
    ctx.emit('item', hero, null, {
      action: 'steal-failed', itemId: item!.id, typeId: item!.typeId,
      chargesToUse: used, chance, roll,
    }, hero.pos, cell)
    return
  }

  // `Thievery.steal`: charge -= chargesUsed; exp += 4 * chargesUsed; level-ups.
  armband!.data.data.charge = charge - used
  let experience = Number(armband!.data.data.exp ?? 0) + 4 * used
  const armbandDefinition = ctx.dep.definitions.get(armband!.item.typeId) as ItemDefinition | undefined
  const levelCap = armbandDefinition?.artifact?.levelCap ?? 10
  let itemLevel = armband!.item.level
  while (experience >= 10 + Math.round(3.33 * itemLevel) && itemLevel < levelCap) {
    experience -= 10 + Math.round(3.33 * itemLevel)
    itemLevel++
    ;(armband!.item as Mutable<ItemState>).level = itemLevel
    ctx.emit('item', hero, null, {
      action: 'artifact-level-up', itemId: armband!.item.id, typeId: armband!.item.typeId, level: itemLevel,
      messageKey: 'items.artifacts.masterthievesarmband.level_up',
    }, hero.pos, hero.pos)
  }
  armband!.data.data.exp = experience
  // `Buff.affect(ch, StolenTracker.class).setItemStolen(true)` on success.
  const stolenFrom = firstShopkeeper(ctx)
  if (stolenFrom) (stolenFrom as Mutable<MobState>).stolenItem = true

  // `heap.pickUp()` then `item.doPickUp(hero)`, else drop at the heap cell.
  ;(heap as Mutable<MapState['heaps'][number]>).itemIds = []
  ;(ctx.map() as Mutable<MapState>).heaps = ctx.map().heaps.filter(entry => entry !== heap)
  const container = ctx.containerFor(item!)
  if (container !== undefined) {
    item!.location = { kind: 'inventory', ownerId: hero.id, containerId: container ?? null }
    ctx.stackIntoInventory?.(item!, container ?? null)
    hero.inventory.push(item!.id)
  } else {
    dropAt(ctx, item!, cell)
  }
  ctx.emit('item', hero, null, {
    action: 'steal', itemId: item!.id, typeId: item!.typeId,
    chargesUsed: used, chance, roll, level: itemLevel,
  }, hero.pos, cell)
}

function thisIsHeroCell(ctx: ShopContext, cell: number): boolean {
  return Number.isInteger(cell) && cell >= 0 && cell < ctx.map().terrain.length && ctx.w.hero.pos === cell
}

/* ---------------------------------------------------------------------- *
 * Harm, flee and the warning cleanse
 * ---------------------------------------------------------------------- */

export function shopkeeperState(mob: MobState, create = false): Mutable<ComponentState> | undefined {
  const existing = mob.components.find(component => component.typeId === 'engine:shopkeeper') as Mutable<ComponentState> | undefined
  if (existing || !create) return existing
  const component = {
    typeId: 'engine:shopkeeper', version: 1,
    data: { buybackItemIds: [], turnsSinceHarmed: -1, restocked: false, seenBefore: false },
  } as unknown as Mutable<ComponentState>
  ;((mob as unknown as { components: Mutable<ComponentState>[] }).components).push(component)
  return component
}

/** `Shopkeeper.processHarm`: warn once, flee on the next harm. */
export function shopkeeperHarm(ctx: ShopContext, mob: Mutable<MobState>): void {
  if (!ctx.map().heroFov[mob.pos]) return
  const state = shopkeeperState(mob, true)!
  const turns = Number(state.data.turnsSinceHarmed)
  if (turns === -1) {
    state.data.turnsSinceHarmed = 0
    ctx.emit('log', mob, ctx.w.hero, {
      action: 'shopkeeper-warn', npcTypeId: mob.typeId,
      messageKey: 'actors.mobs.npcs.shopkeeper.warn', text: SHOPKEEPER_WARN,
    }, mob.pos, ctx.w.hero.pos)
    // `Shopkeeper.processHarm` schedules a VFX-priority actor that clears every
    // harmful blob within path distance 4 of the shop. Hazards are our blob
    // equivalent; use Chebyshev range and skip solid cells.
    const map = ctx.map()
    const hazards = map.hazards
    if (hazards && hazards.length > 0) {
      const cleared: number[] = []
      const kept: Mutable<HazardState>[] = []
      for (const hazard of hazards) {
        const cells: number[] = []
        const intensity: number[] = []
        hazard.cells.forEach((cell, index) => {
          if (ctx.distance(cell, mob.pos) <= 4 && !map.solid[cell]) cleared.push(cell)
          else {
            cells.push(cell)
            if (hazard.intensity) intensity.push(hazard.intensity[index]!)
          }
        })
        if (cells.length > 0) kept.push({ ...hazard, cells, ...(hazard.intensity ? { intensity } : {}) })
      }
      if (cleared.length > 0) {
        map.hazards = kept
        ctx.emit('log', mob, ctx.w.hero, { action: 'shopkeeper-cleanse', cells: cleared }, mob.pos, mob.pos)
      }
    }
  } else if (turns >= 1) {
    shopkeeperFlee(ctx, mob)
  }
}

/**
 * `Shopkeeper.flee`: destroy FOR_SALE stock and remove the NPC.
 * Exported for `AscensionChallenge.onLevelSwitch` (Shopkeeper.flee below depth 20).
 */
export function shopkeeperFlee(ctx: ShopContext, mob: Mutable<MobState>): void {
  const map = ctx.map() as Mutable<MapState>
  const removedItems: string[] = []
  const heaps = map.heaps as Mutable<MapState['heaps'][number]>[]
  for (const heap of heaps) {
    if (heap.type !== 'for_sale') continue
    if (heap.itemIds.length <= 1) {
      removedItems.push(...heap.itemIds)
      heap.itemIds = []
    } else {
      const removed = heap.itemIds[heap.itemIds.length - 1]!
      removedItems.push(removed)
      heap.itemIds = heap.itemIds.slice(0, -1)
      ;(heap as Mutable<MapState['heaps'][number]>).type = 'heap'
    }
  }
  map.heaps = map.heaps.filter(heap => (heap as Mutable<MapState['heaps'][number]>).itemIds.length > 0)
  const state = shopkeeperState(mob)
  if (state && Array.isArray(state.data.buybackItemIds)) removedItems.push(...state.data.buybackItemIds as string[])
  ctx.w.items = ctx.w.items.filter(item => !removedItems.includes(item.id))
  ;(mob as Mutable<MobState>).active = false
  ctx.w.mobs = ctx.w.mobs.filter(entry => entry.id !== mob.id)
  map.mobIds = map.mobIds.filter(id => id !== mob.id)
  ctx.w.scheduler.actorOrder = ctx.w.scheduler.actorOrder.filter(id => id !== mob.id)
  // `Shopkeeper.flee` -> `Notes.remove(SHOP)`.
  removeLandmarkFromSystems(ctx.w.systems, 'SHOP', map.depth)
  ctx.emit('log', mob, ctx.w.hero, {
    action: 'shopkeeper-flee', npcTypeId: mob.typeId,
    messageKey: 'actors.mobs.npcs.shopkeeper.flee', text: SHOPKEEPER_FLEE,
  }, mob.pos, mob.pos)
}

/* ---------------------------------------------------------------------- *
 * ImpShopRoom stock (ShopRoom.generateItems depth 20/21, ported subset)
 * ---------------------------------------------------------------------- */

const IMP_MELEE_TIER: readonly ContentId[] = Object.freeze([
  ITEM_IDS.longsword, ITEM_IDS.battleAxe, ITEM_IDS.flail,
  ITEM_IDS.runicBlade, ITEM_IDS.assassinsBlade, ITEM_IDS.katana,
])
const IMP_MISSILE_TIER: readonly ContentId[] = Object.freeze([
  ITEM_IDS.javelin, ITEM_IDS.tomahawk, ITEM_IDS.heavyBoomerang,
])

/** `ImpShopRoom` inherits `ShopRoom.generateItems`: chapter equipment `identify(false)`. */
const IMP_EQUIPMENT_IDENTIFIED: Pick<ShopStockItem, 'identified'> = Object.freeze({ identified: true })

/** `Generator.Category.POTION.defaultProbs` filtered to ported potions. */
const IMP_POTION_DECK: readonly (readonly [ContentId, number])[] = Object.freeze([
  [ITEM_IDS.potionOfHealing, 3],
  [ITEM_IDS.potionOfLiquidFlame, 2],
  [ITEM_IDS.potionOfFrost, 1],
  [ITEM_IDS.potionOfToxicGas, 1],
  [ITEM_IDS.potionOfPurity, 1],
  [ITEM_IDS.potionOfMindVision, 1],
  [ITEM_IDS.potionOfLevitation, 1],
  [ITEM_IDS.potionOfParalyticGas, 1],
  [ITEM_IDS.potionOfHaste, 1],
  [ITEM_IDS.potionOfInvisibility, 1],
  [ITEM_IDS.potionOfExperience, 1],
] as const)

/** `Generator.Category.SCROLL.defaultProbs` filtered to ported scrolls. */
const IMP_SCROLL_DECK: readonly (readonly [ContentId, number])[] = Object.freeze([
  [ITEM_IDS.scrollOfIdentify, 3],
  [ITEM_IDS.scrollOfRemoveCurse, 2],
  [ITEM_IDS.scrollOfTerror, 1],
  [ITEM_IDS.scrollOfRage, 1],
  [ITEM_IDS.scrollOfRetribution, 1],
  [ITEM_IDS.scrollOfRecharging, 2],
  [ITEM_IDS.scrollOfTeleportation, 1],
  [ITEM_IDS.scrollOfLullaby, 1],
  [ITEM_IDS.scrollOfMagicMapping, 1],
  [ITEM_IDS.scrollOfTransmutation, 1],
] as const)

function weightedPick(random: GenerationRandom, deck: readonly (readonly [ContentId, number])[]): ContentId {
  return deck[random.chances(deck.map(entry => entry[1]))]![0]
}

/**
 * `ShopRoom.generateItems()` for the City depths (20/21) used by
 * ImpShopRoom: the chapter-4 equipment, plate armor + three torches, the
 * potion/scroll set, SmallRation x2, a bomb, ankh, augmentation, hero sandbags
 * and the rare slot. Tier equipment and the rare slot replay the selected
 * class's `random()` stream (the shop forces level 0 / clears the affix
 * afterwards). The rare slot picks from the ported default-probability
 * wand/ring/artifact pools instead of `Generator.Category` decks.
 *
 * Upstream adds sandbags before the rare slot and shuffles the complete list
 * with a separate `Random.Long()` generator; this port does the same. The
 * caller computes `sandBags` from the hero's hourglass exactly as
 * `ShopRoom.generateItems()` does.
 */
export function generateImpShopStock(depth: number, random: GenerationRandom, shopBag: ContentId | null = null, sandBags = 0): ShopStockItem[] {
  requireRule(depth === 20 || depth === 21, 'unimplemented', 'ImpShopRoom stock exists on City depths 20/21')
  const stock: ShopStockItem[] = []
  const add = (typeId: ContentId, quantity = 1, flags: Pick<ShopStockItem, 'identified' | 'cursedKnown'> = {}): void => {
    stock.push({ typeId: typeId as ShopStockItem['typeId'], quantity, level: 0, cursed: false, ...flags })
  }
  // `case 20: case 21`: PlateArmor + Torch x3; chapter-4 weapon/missile.
  add(ITEM_IDS.plateArmor, 1, IMP_EQUIPMENT_IDENTIFIED)
  add(ITEM_IDS.torch)
  add(ITEM_IDS.torch)
  add(ITEM_IDS.torch)
  const melee = IMP_MELEE_TIER[random.Int(IMP_MELEE_TIER.length)]!
  rollEquipmentRandom(equipmentUpstreamClassFor(melee), random)
  add(melee, 1, IMP_EQUIPMENT_IDENTIFIED)
  const missile = IMP_MISSILE_TIER[random.Int(IMP_MISSILE_TIER.length)]!
  rollEquipmentRandom(equipmentUpstreamClassFor(missile), random)
  add(missile, 1, IMP_EQUIPMENT_IDENTIFIED)
  // TippedDart.randomTipped(2): reroll the SEED deck until a tipped seed.
  for (let attempt = 0; attempt < 1000; attempt++) {
    const seed = randomMobLootUsingDefaults(random, 'SEED', depth).contentId
    const dart = tippedDartForSeed(seed)
    if (!dart) continue
    add(dart, 2)
    break
  }
  add(ITEM_IDS.alchemize, random.IntRange(2, 3))
  if (shopBag) add(shopBag)
  add(ITEM_IDS.potionOfHealing)
  add(weightedPick(random, IMP_POTION_DECK))
  add(weightedPick(random, IMP_POTION_DECK))
  add(ITEM_IDS.scrollOfIdentify)
  add(ITEM_IDS.scrollOfRemoveCurse)
  add(ITEM_IDS.scrollOfMagicMapping)
  for (let i = 0; i < 2; i++) {
    add(random.Int(2) === 0 ? weightedPick(random, IMP_POTION_DECK) : weightedPick(random, IMP_SCROLL_DECK))
  }
  add(ITEM_IDS.smallRation)
  add(ITEM_IDS.smallRation)
  // `Random.Int(4)`: 0=Bomb, 1/2=DoubleBomb; 3=Honeypot.
  const bombRoll = random.Int(4)
  if (bombRoll === 0) add(ITEM_IDS.bomb)
  else if (bombRoll < 3) add(ITEM_IDS.doubleBomb)
  else add(ITEM_IDS.honeypot)
  add(ITEM_IDS.ankh)
  add(ITEM_IDS.stoneOfAugmentation)
  // `TimekeepersHourglass.sandBag`: present only for an identified, uncursed
  // hourglass; the caller provides the 20/25/50/80% missing-bag count.
  for (let index = 0; index < sandBags; index++) add(ITEM_IDS.sandBag)
  // `Random.Int(10)`: wand / ring / artifact / Stylus.
  const rareRoll = random.Int(10)
  if (rareRoll < 3) {
    const category = rareRoll === 0 ? 'WAND' : rareRoll === 1 ? 'RING' : 'ARTIFACT'
    const rare = randomMobLootUsingDefaults(random, category, depth).contentId
    if (category === 'ARTIFACT') rollArtifactRandom(random)
    else rollRingOrWand(random)
    // `rare.cursed = false; rare.cursedKnown = true`.
    add(rare, 1, { cursedKnown: true })
  } else add(ITEM_IDS.stylus)
  const seed = random.Long()
  random.pushGenerator(seed)
  try { random.shuffleArray(stock) } finally { random.popGenerator() }
  return stock
}

/**
 * `ImpShopRoom.spawnShop()` stock half: roll `ShopRoom.generateItems()` and
 * place it. Called by `ensureCityImpShopImpl()` once the Dwarf King is dead and
 * the Imp quest has earned its shop, or by the developer
 * `dev:spawn-mob ... restock` backdoor.
 */
export function restockImpShop(ctx: ShopContext, mob: Mutable<MobState>): number {
  requireRule(isImpShopkeeperType(mob.typeId), 'invalid-target', 'Restock requires an ImpShopkeeper')
  const state = shopkeeperState(mob, true)!
  requireRule(state.data.restocked !== true, 'invalid-target', 'The Imp shop is already stocked')
  requireRule(!!ctx.random, 'unimplemented', 'Restocking requires the engine random stream')
  const map = ctx.map()
  const limited = ctx.w.systems.find(component => component.typeId === 'engine:limited-drops') as Mutable<ComponentState> | undefined
  const dropped = SHOP_BAG_IDS.filter(id => Number(limited?.data[shopBagLimitedDropKey(id)] ?? 0) > 0)
  const heroItems = ctx.w.hero.inventory.map(id => ctx.w.items.find(item => item.id === id)).filter(Boolean) as ItemState[]
  const shopBag = chooseShopBag({ items: heroItems, definitions: ctx.dep.definitions, droppedBagIds: dropped })
  if (shopBag) {
    const component = limited ?? { typeId: 'engine:limited-drops', version: 1, data: { skeletons: 0, guards: 0, slimes: 0, swarms: 0, bats: 0, necromancers: 0 } } as Mutable<ComponentState>
    ;(component.data as Record<string, unknown>)[shopBagLimitedDropKey(shopBag)] = 1
    if (!limited) (ctx.w as Mutable<WorldState>).systems = [...ctx.w.systems, component] as any
  }
  const hourglass = ctx.w.items.find(item => item.typeId === ITEM_IDS.timekeepersHourglass
    && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
    && item.location.ownerId === ctx.w.hero.id)
  const hourglassData = hourglass?.components.find(component => component.typeId === 'content:artifact')?.data
  let sandBags = 0
  if (hourglass && hourglassData && hourglass.identified && !hourglass.cursed) {
    const owned = Number(hourglassData.sandBags ?? 0)
    sandBags = Math.ceil((5 - owned) * 0.8)
    hourglassData.sandBags = owned + sandBags
  }
  const stock = generateImpShopStock(map.depth, ctx.random!, shopBag, sandBags)
  return placeImpShopStock(ctx, mob, stock)
}

/**
 * Placement half shared by fresh rolls and a pre-rolled CityBoss stock
 * component. Mirrors `CityBossLevel.spawnShop()` + `ImpShopRoom.placeItems()`:
 * the room grows a row at a time until its 7 floor columns fit the stock, heaps
 * already lying inside the room are moved just below it (one `Random.Int(5)` per
 * item), and the stock then fills the `ShopRoom.placeItems` spiral.
 */
export function placeImpShopStock(ctx: ShopContext, mob: Mutable<MobState>, stock: readonly ShopStockItem[]): number {
  const state = shopkeeperState(mob, true)!
  requireRule(state.data.restocked !== true, 'invalid-target', 'The Imp shop is already stocked')
  const map = ctx.map()
  const width = map.width
  const bounds = shopGrownBounds(CITY_IMP_SHOP_BOUNDS, stock.length + 5)
  const insideShop = (cell: number): boolean => {
    const x = cell % width
    const y = Math.trunc(cell / width)
    return x > bounds.left && x < bounds.right && y > bounds.top && y < bounds.bottom
  }

  // `ImpShopRoom.placeItems`: pull the room's existing heaps out first so the
  // spiral sees their cells as free, then drop them below the room afterwards.
  const moved: Mutable<ItemState>[] = []
  for (const heap of map.heaps) {
    if (!insideShop(heap.cell)) continue
    for (const id of heap.itemIds) {
      const item = ctx.w.items.find(entry => entry.id === id)
      if (item) moved.push(item as Mutable<ItemState>)
    }
  }
  if (moved.length > 0) (map as Mutable<MapState>).heaps = map.heaps.filter(heap => !insideShop(heap.cell))

  const occupied = new Set<number>([
    ctx.w.hero.pos,
    ...ctx.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === map.id).map(entry => entry.pos),
    ...map.heaps.map(heap => heap.cell),
  ])
  const candidates: ShopPoint[] = [
    ...shopSpiralPoints(bounds, shopUnconnectedEntrance(bounds)),
    ...shopInteriorPoints(bounds),
  ]
  const free = candidates.filter(point => {
    const cell = point.x + point.y * width
    return !occupied.has(cell) && map.passable[cell] === true && map.solid[cell] !== true
  })
  requireRule(free.length >= stock.length, 'unimplemented', 'The Imp shop has no room for its stock')

  stock.forEach((entry, index) => {
    const point = free[index]!
    const cell = point.x + point.y * width
    const id = ctx.nextItemId()
    const item = clone(ctx.dep.createItem(entry.typeId as ContentId, id, {
      kind: 'heap', levelId: map.id, cell,
    }, entry.quantity, {
      level: entry.level, cursed: entry.cursed,
      ...(entry.identified === undefined ? {} : { identified: entry.identified }),
      ...(entry.cursedKnown === undefined ? {} : { cursedKnown: entry.cursedKnown }),
    })) as Mutable<ItemState>
    ctx.w.items.push(item)
    ;(map as Mutable<MapState>).heaps.push({ cell, type: 'for_sale', seen: false, itemIds: [id], components: [] })
  })

  if (moved.length > 0) {
    requireRule(!!ctx.random, 'unimplemented', 'Moving the Imp shop heaps requires the engine random stream')
    const random = ctx.random!
    const anchor = (bounds.left + 2) + (bounds.bottom + 2) * width
    for (const item of moved) {
      const cell = anchor + random.Int(5)
      item.location = { kind: 'heap', levelId: map.id, cell }
      const heap = map.heaps.find(entry => entry.cell === cell)
      if (heap) (heap as Mutable<HeapState>).itemIds.push(item.id)
      else (map as Mutable<MapState>).heaps.push({ cell, type: 'heap', seen: false, itemIds: [item.id], components: [] })
    }
  }

  state.data.restocked = true
  ctx.emit('log', mob, ctx.w.hero, {
    action: 'shop-restock', npcTypeId: mob.typeId, count: stock.length, depth: map.depth,
  }, mob.pos, mob.pos)
  return stock.length
}

/** `ImpShopkeeper.act` first-sight greeting; returns true when it fired. */
export function impShopkeeperGreetingCheck(ctx: ShopContext, mob: Mutable<MobState>): boolean {
  if (!isImpShopkeeperType(mob.typeId)) return false
  const state = shopkeeperState(mob, true)!
  if (state.data.seenBefore === true) return false
  if (!ctx.map().heroFov[mob.pos]) return false
  state.data.seenBefore = true
  const ascension = heroHasAscension(ctx)
  ctx.emit('log', mob, ctx.w.hero, {
    action: 'imp-shopkeeper-greeting', npcTypeId: mob.typeId,
    messageKey: `${merchantMessageKey(mob, ascension ? 'greetings_ascent' : 'greetings')}`,
    text: impShopkeeperGreeting(ascension),
  }, mob.pos, ctx.w.hero.pos)
  return true
}


/**
 * `CityBossLevel.unseal`/`onLevelLoad`: after the Dwarf King dies and the v4
 * Imp quest earned its shop (`completed && score > 2000`), spawn the
 * ImpShopkeeper once and stock the shop room.
 */
export function ensureCityImpShopImpl(this: Engine): void {
  const map = this.map()
  if (map.typeId !== 'level:city-boss') return
  if (map.terrain[CITY_TOP_DOOR] === Terrain.LOCKED_DOOR) return
  const quest = this.findImpQuestAcrossLevels()
  if (!quest || !quest.quest.completed || !(quest.quest.oldQuest || quest.quest.score > 2000)) return
  if (this.w.mobs.some(mob => mob.levelId === map.id && mob.typeId === 'mob:imp-shopkeeper')) return
  const id = this.w.scheduler.nextActorId++
  const keeper = this.dep.createMob('mob:imp-shopkeeper', id, map, CITY_IMP_SHOP_CENTER) as Mutable<MobState>
  keeper.pos = CITY_IMP_SHOP_CENTER
  keeper.active = true
  keeper.time = this.w.scheduler.now
  ;(this.w.mobs as Mutable<MobState>[]).push(keeper)
  ;(map as Mutable<MapState>).mobIds = [...map.mobIds, id]
  this.w.scheduler.actorOrder.push(id)
  const stored = map.components.find(component => component.typeId === 'engine:imp-shop-stock')
  const stock = stored && Array.isArray(stored.data.stock) ? stored.data.stock as unknown as ShopStockItem[] : null
  if (stock && stock.length > 0) placeImpShopStock(this.shopContext(), keeper, stock)
  else this.restock(keeper)
  if (stored) (map as Mutable<MapState>).components = map.components.filter(component => component !== stored) as any
  this.emit('level', keeper, this.w.hero, { action: 'imp-shop-spawned', depth: map.depth }, keeper.pos, null)
}


/** Save codec for the CityBoss pre-rolled ImpShopRoom stock. */
export function validateImpShopStockComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
  if (component.typeId !== IMP_SHOP_STOCK_COMPONENT_ID || component.version !== 1) return false
  const stock = component.data.stock
  return Array.isArray(stock) && stock.length > 0 && stock.every(entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false
    const item = entry as Record<string, unknown>
    // `identified`/`cursedKnown` are omitted when the entry keeps the content
    // default, so both the old always-boolean saves and the new sparse shape load.
    return typeof item.typeId === 'string' && Number.isSafeInteger(item.quantity) && Number(item.quantity) > 0
      && Number.isSafeInteger(item.level) && typeof item.cursed === 'boolean'
      && (item.identified === undefined || typeof item.identified === 'boolean')
      && (item.cursedKnown === undefined || typeof item.cursedKnown === 'boolean')
  })
}
