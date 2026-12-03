/**
 * Alchemy, brewing, trinket catalysts and materials — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type ComponentState, type ContentId, type ItemState, type ItemId } from './contracts'
import { BLANDFRUIT_SEED_POTIONS, CONTENT_CODEC_IDS, isBlandfruitPotionType, type ItemDefinition } from './content'
import { type TrinketId, TRINKET_CATALYST_RECIPE_COST, type CatalystOption, fillTrinketCatalystOptions, TRINKET_CATALYST_OPTION_COUNT, carriedTrinkets, trinketUpgradeEnergyCostFor, TRINKET_UPGRADE_RECIPE_ID } from './trinkets'
import { createItemGeneratorFactoryRegistry } from './item-generator-factories'
import { ItemGenerator } from './item-generator'
import { requireRule } from './validation'
import { Terrain } from './terrain'
import { alchemyRecipe, type AlchemyRecipe, arcaneResinQuantity, liquidMetalQuantity } from './alchemy'
import { isDartType, MAX_DURABILITY as DART_MAX_DURABILITY } from './darts'
import { ALCHEMY_RECIPE_REQUEST_PREFIX } from './engine-constants'
import { pointsInTalent, durableProjectileUses } from './talents'
import { ITEM_IDS } from './content-ids'
import { incrementLimitedDrop, limitedDropCount } from './wealth-loot'
import { randomMobLootUsingDefaults } from './mob-loot'

export function alchemyEnergyStateImpl(this: Engine, create = false): Mutable<ComponentState> | undefined {
    const existing = this.w.systems.find(component => component.typeId === 'engine:alchemy-energy') as Mutable<ComponentState> | undefined
    if (existing || !create) return existing
    const component = { typeId: 'engine:alchemy-energy', version: 1, data: { energy: 0 } } as unknown as Mutable<ComponentState>
    ;(this.w.systems as Mutable<ComponentState>[]).push(component)
    return component
  }

export function addAlchemyEnergyImpl(this: Engine, amount: number): void {
    const state = this.alchemyEnergyState(true)!
    state.data.energy = Number(state.data.energy ?? 0) + amount
  }

/**
   * `TrinketCatalyst` is used through the alchemy recipe, not an item action.
   * The Web `use` action with `brew` opens a four-option confirmation; the
   * catalyst stays in the pack until a choice is confirmed, exactly like
   * `Recipe.brew` re-adding it so quitting cannot lose the catalyst.
   */
export function catalystComponentImpl(this: Engine, item: ItemState): Mutable<ComponentState> | undefined {
    return item.components.find(component => component.typeId === CONTENT_CODEC_IDS.trinketCatalyst) as Mutable<ComponentState> | undefined
  }

/** `Generator.random(Generator.Category.TRINKET)` through the real factory. */
export function drawTrinketIdImpl(this: Engine): TrinketId {
    const hero = this.w.hero
    const registry = createItemGeneratorFactoryRegistry({
      createItem: this.dep.createItem,
      nextItemId: () => this.nextItemId(),
      location: { kind: 'inventory', ownerId: hero.id, containerId: null },
    })
    const generator = new ItemGenerator<ItemState>({
      rng: this.random,
      depth: this.map().depth,
      classFactories: registry.classFactories,
    })
    const drawn = generator.random('TRINKET')
    requireRule(!!drawn.item && drawn.streamExact, 'unimplemented', `Trinket factory is missing for ${drawn.requestedClass}`)
    const typeId = drawn.item!.typeId
    requireRule(typeId.startsWith('item:'), 'unimplemented', 'Trinket factory returned a non-item id')
    return typeId as TrinketId
  }

export function catalystUseImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    const map = this.map()
    const nearPot = [hero.pos - 1, hero.pos + 1, hero.pos - map.width, hero.pos + map.width]
      .some(cell => cell >= 0 && cell < map.terrain.length && map.terrain[cell] === Terrain.ALCHEMY)
    requireRule(nearPot, 'invalid-target', 'Stand next to an alchemy pot')
    const energy = this.alchemyEnergyState(true)!
    requireRule(Number(energy.data.energy) >= TRINKET_CATALYST_RECIPE_COST, 'invalid-target', 'Not enough alchemy energy')
    const component = this.catalystComponent(item)
    requireRule(!!component, 'invalid-save', 'Trinket catalyst state is missing')
    const stored = Array.isArray(component!.data.rolledTrinkets) ? component!.data.rolledTrinkets as CatalystOption[] : []
    const rolled = stored.length > 0
      ? stored
      : [...fillTrinketCatalystOptions({ rolledTrinkets: [] }, () => this.drawTrinketId()).rolledTrinkets]
    component!.data.rolledTrinkets = [...rolled]
    energy.data.energy = Number(energy.data.energy) - TRINKET_CATALYST_RECIPE_COST
    const requestId = `trinket-catalyst:${hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: {
        kind: 'confirmation', requestId, messageKey: `trinket.catalyst:${item.id}`,
        options: [...rolled], cancel: 'allowed',
      },
    }
    this.emit('item', hero, null, {
      action: 'trinket-catalyst-options', itemId: item.id, typeId: item.typeId,
      options: [...rolled], energy: Number(energy.data.energy), optionCount: TRINKET_CATALYST_OPTION_COUNT,
    }, hero.pos, hero.pos)
  }

/**
 * `CurseInfusion.Recipe.brew`, `ReclaimTrap.Recipe.brew` and
 * `WildEnergy.Recipe.brew` call `Catalog.countUse(MetalShard.class)` before
 * `super.brew` consumes the ingredient, so the catalog files one shard use per
 * brew even though the shard itself is consumed as a plain ingredient.
 */
const METAL_SHARD_BREW_RECIPE_IDS: ReadonlySet<string> = new Set(['curse-infusion', 'reclaim-trap', 'wild-energy'])

/** `Trinket.UpgradeTrinket.brew`: one carried trinket below +3, recipe cost. */
export function upgradeTrinketImpl(this: Engine): void {
    const map = this.map()
    const hero = this.w.hero
    const nearPot = [hero.pos - 1, hero.pos + 1, hero.pos - map.width, hero.pos + map.width]
      .some(cell => cell >= 0 && cell < map.terrain.length && map.terrain[cell] === Terrain.ALCHEMY)
    requireRule(nearPot, 'invalid-target', 'Stand next to an alchemy pot')
    const candidates = carriedTrinkets(this.w.items, hero.id).filter(item => item.level < 3)
    requireRule(candidates.length > 0, 'invalid-target', 'No carried trinket below +3')
    const source = candidates[0]!
    const trinket = this.w.items.find(item => item.id === source.id) as Mutable<ItemState>
    const state = this.alchemyEnergyState(true)!
    const cost = trinketUpgradeEnergyCostFor(source.typeId, trinket.level)
    requireRule(Number(state.data.energy) >= cost, 'invalid-target', 'Not enough alchemy energy')
    state.data.energy = Number(state.data.energy) - cost
    trinket.level++
    trinket.levelKnown = true
    this.stats().itemsCrafted++
    this.emit('item', hero, null, {
      action: 'trinket-upgrade', itemId: trinket.id, typeId: trinket.typeId,
      level: trinket.level, energy: Number(state.data.energy), cost,
    }, hero.pos, hero.pos)
  }

/** `The.Alchemy` pot interaction: brew a known recipe while adjacent to ALCHEMY. */
export function brewImpl(this: Engine, recipeId: string): void {
    if (recipeId === TRINKET_UPGRADE_RECIPE_ID) {
      this.upgradeTrinket()
      return
    }
    const recipe = alchemyRecipe(recipeId)
    requireRule(!!recipe, 'invalid-command', 'Unknown alchemy recipe')
    const map = this.map()
    const hero = this.w.hero
    const nearPot = [hero.pos - 1, hero.pos + 1, hero.pos - map.width, hero.pos + map.width]
      .some(cell => cell >= 0 && cell < map.terrain.length && map.terrain[cell] === Terrain.ALCHEMY)
    requireRule(nearPot, 'invalid-target', 'Stand next to an alchemy pot')
    const state = this.alchemyEnergyState(true)!
    requireRule(Number(state.data.energy) >= recipe!.energyCost, 'invalid-target', 'Not enough alchemy energy')
    if (recipe!.variableIngredient !== undefined) {
      // `ArcaneResin.Recipe` / `LiquidMetal.Recipe`: WndAlchemy closes, WndBag
      // opens over the class-valid ingredients, and the brew resolves on select.
      this.openVariableBrewSelection(recipe!)
      return
    }
    const owned = this.w.items.filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === hero.id)
    for (const input of recipe!.inputs) {
      const available = owned.filter(item => item.typeId === input.typeId).reduce((sum, item) => sum + item.quantity, 0)
      requireRule(available >= input.quantity, 'invalid-target', 'Missing recipe ingredients')
    }
    const output = this.dep.createItem(recipe!.output.typeId, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, recipe!.output.quantity) as Mutable<ItemState>
    // `Blandfruit.CookFruit`: `new Blandfruit().cook((Seed) ingredients.get(1))`.
    if (recipe!.outputPotion !== undefined) {
      const component = output.components.find(entry => entry.typeId === 'content:blandfruit') as Mutable<ComponentState> | undefined
      requireRule(!!component && isBlandfruitPotionType(recipe!.outputPotion), 'invalid-target', 'Recipe potion cannot be imbued')
      component!.data.potion = recipe!.outputPotion
    }
    const container = this.containerFor(output)
    requireRule(container !== undefined, 'invalid-target', 'No bag has room for the brewed item')
    output.location = { kind: 'inventory', ownerId: hero.id, containerId: container }
    state.data.energy = Number(state.data.energy) - recipe!.energyCost
    this.stats().itemsCrafted++
    for (const input of recipe!.inputs) {
      let remaining = input.quantity
      for (const ingredient of owned.filter(item => item.typeId === input.typeId)) {
        if (remaining <= 0) break
        const used = Math.min(remaining, ingredient.quantity)
        remaining -= used
        if (ingredient.quantity > used) ingredient.quantity -= used
        else {
          if (ingredient.location.kind === 'equipped') hero.equipment[ingredient.location.slot] = null
          hero.inventory = hero.inventory.filter(id => id !== ingredient.id)
          this.w.items = this.w.items.filter(item => item.id !== ingredient.id)
        }
      }
    }
    if (METAL_SHARD_BREW_RECIPE_IDS.has(recipe!.id)) {
      this.emit('item', hero, null, { action: 'catalog-use', typeId: ITEM_IDS.metalShard, uses: 1 }, hero.pos, hero.pos)
    }
    this.stackIntoInventory(output, container)
    this.w.items.push(output)
    hero.inventory.push(output.id)
    this.refreshVision()
    this.emit('item', hero, null, { action: 'brew', recipeId: recipe!.id, itemId: output.id, typeId: output.typeId, energy: state.data.energy }, hero.pos, hero.pos)
  }

/**
 * `Potion.SeedToPotion`: three seeds of any of the twelve mapped plants brew a
 * potion. Mixed seeds usually yield one of the chosen types, with a 1/4 (two
 * types) or 1/2 (three types) chance of a random POTION instead. A single seed
 * type is always identified. `PotionOfHealing` rerolls against the run's
 * `LimitedDrops.COOKING_HP` counter and increments it when produced.
 */
export function brewSeedsImpl(this: Engine, seedTypeIds: readonly string[]): void {
    requireRule(seedTypeIds.length === 3, 'invalid-target', 'Seed brewing needs exactly three seeds')
    const map = this.map()
    const hero = this.w.hero
    const nearPot = [hero.pos - 1, hero.pos + 1, hero.pos - map.width, hero.pos + map.width]
      .some(cell => cell >= 0 && cell < map.terrain.length && map.terrain[cell] === Terrain.ALCHEMY)
    requireRule(nearPot, 'invalid-target', 'Stand next to an alchemy pot')
    for (const typeId of seedTypeIds) {
      requireRule(Object.prototype.hasOwnProperty.call(BLANDFRUIT_SEED_POTIONS, typeId), 'invalid-target', 'Unknown seed type')
    }
    const owned = this.w.items.filter(item =>
      (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === hero.id && item.quantity > 0)
    const available = new Map<string, number>()
    for (const item of owned) available.set(item.typeId, (available.get(item.typeId) ?? 0) + item.quantity)
    const needed = new Map<string, number>()
    for (const typeId of seedTypeIds) needed.set(typeId, (needed.get(typeId) ?? 0) + 1)
    for (const [typeId, count] of needed) {
      requireRule((available.get(typeId) ?? 0) >= count, 'invalid-target', 'Missing seed ingredients')
    }
    type SeedTypeId = keyof typeof BLANDFRUIT_SEED_POTIONS
    const seedTypes = seedTypeIds as readonly SeedTypeId[]
    const seeds = [...new Set(seedTypes)]
    let outputType: ContentId
    if ((seeds.length === 2 && this.random.Int(4) === 0) || (seeds.length === 3 && this.random.Int(2) === 0)) {
      outputType = randomMobLootUsingDefaults(this.random, 'POTION', map.depth).contentId
    } else {
      outputType = BLANDFRUIT_SEED_POTIONS[seedTypes[this.random.Int(3)]!]!
    }
    let guard = 0
    while (outputType === ITEM_IDS.potionOfHealing
      && this.random.Int(10) < limitedDropCount(this.wealthLootContext(), 'cookingHp')) {
      requireRule(++guard <= 100, 'unimplemented', 'Seed brewing healing reroll did not settle')
      outputType = randomMobLootUsingDefaults(this.random, 'POTION', map.depth).contentId
    }
    const healing = outputType === ITEM_IDS.potionOfHealing
    const output = this.dep.createItem(outputType, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1) as Mutable<ItemState>
    if (seeds.length === 1) this.identifyType(output)
    const container = this.containerFor(output)
    requireRule(container !== undefined, 'invalid-target', 'No bag has room for the brewed item')
    output.location = { kind: 'inventory', ownerId: hero.id, containerId: container }
    for (const typeId of seedTypeIds) {
      const ingredient = owned.find(item => item.typeId === typeId && item.quantity > 0)!
      if (ingredient.quantity > 1) {
        ingredient.quantity -= 1
      } else {
        if (ingredient.location.kind === 'equipped') hero.equipment[ingredient.location.slot] = null
        hero.inventory = hero.inventory.filter(id => id !== ingredient.id)
        this.w.items = this.w.items.filter(item => item.id !== ingredient.id)
      }
    }
    if (healing) incrementLimitedDrop(this.wealthLootContext(), 'cookingHp')
    this.stats().itemsCrafted++
    this.stackIntoInventory(output, container)
    this.w.items.push(output)
    hero.inventory.push(output.id)
    this.refreshVision()
    this.emit('item', hero, null, {
      action: 'brew-seeds', itemId: output.id, typeId: output.typeId,
      seedTypeIds: [...seedTypeIds], identified: output.identified,
    }, hero.pos, hero.pos)
  }

/** Carried items usable by a variable-input alchemy recipe. */
export function variableBrewCandidatesImpl(this: Engine, recipe: AlchemyRecipe): Mutable<ItemState>[] {
    const hero = this.w.hero
    const carried = this.w.items.filter(item =>
      (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === hero.id && item.quantity > 0) as Mutable<ItemState>[]
    // `ArcaneResin.Recipe.testIngredients`: exactly one Wand whose curse status
    // is known and which is not cursed.
    if (recipe.variableIngredient === 'wand') {
      return carried.filter(item => {
        const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
        return definition?.category === 'wand' && item.cursedKnown && !item.cursed
      })
    }
    // `LiquidMetal.Recipe.testIngredients`: one MissileWeapon, Darts excluded,
    // same curse-status rule.
    return carried.filter(item => {
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      return definition?.weapon?.weaponClass === 'missile' && !isDartType(item.typeId) && item.cursedKnown && !item.cursed
    })
  }

export function openVariableBrewSelectionImpl(this: Engine, recipe: AlchemyRecipe): void {
    const hero = this.w.hero
    const candidates = this.variableBrewCandidates(recipe).map(item => item.id)
    const requestId = `${ALCHEMY_RECIPE_REQUEST_PREFIX}${recipe.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: { kind: 'item', requestId, sourceItemId: candidates[0] ?? '', candidates, cancel: 'allowed' },
    }
    this.emit('item', hero, null, {
      action: 'alchemy-select', recipeId: recipe.id, candidates, energy: Number(this.alchemyEnergyState(true)!.data.energy),
    }, hero.pos, hero.pos)
  }

/** Resolve a `alchemy:<recipeId>:<seq>` item selection (cancel or select). */
export function resolveVariableBrewSelectionImpl(this: Engine, c: { readonly type: string; readonly itemId?: ItemId }, request: { readonly requestId: string }): void {
    const recipeId = request.requestId.slice(ALCHEMY_RECIPE_REQUEST_PREFIX.length).split(':')[0]!
    const recipe = alchemyRecipe(recipeId)
    requireRule(!!recipe && recipe.variableIngredient !== undefined, 'invalid-command', 'Unknown variable alchemy recipe')
    if (c.type === 'cancel') {
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('item', this.w.hero, null, { action: 'alchemy-cancel', recipeId: recipe!.id }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    const hero = this.w.hero
    const ingredient = c.itemId ? this.w.items.find(entry => entry.id === c.itemId) : undefined
    requireRule(!!ingredient && this.variableBrewCandidates(recipe!).some(entry => entry.id === ingredient!.id),
      'invalid-target', 'The selected item is not a valid ingredient for this recipe')
    const state = this.alchemyEnergyState(true)!
    requireRule(Number(state.data.energy) >= recipe!.energyCost, 'invalid-target', 'Not enough alchemy energy')
    const item = ingredient as Mutable<ItemState>
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    requireRule(!!definition, 'unimplemented', 'Ingredient definition is missing')
    let quantity: number
    if (recipe!.variableIngredient === 'wand') {
      // `ArcaneResin.Recipe.resinQuantity`: `w.level() - w.resinBonus`, i.e.
      // the stored level plus any curse-infusion bonus.
      const curseLevel = this.curseInfusionBonusOf(item) ? 1 + Math.trunc(Math.max(0, item.level) / 6) : 0
      const preservation = hero.heroClass !== 'mage' ? pointsInTalent(hero.talents, 'wand-preservation') : 0
      quantity = arcaneResinQuantity(item.level + curseLevel, preservation)
    } else {
      const weapon = definition!.weapon!
      const missile = item.components.find(component => component.typeId === 'content:missile')
      quantity = liquidMetalQuantity({
        tier: weapon.tier,
        level: item.level,
        defaultQuantity: weapon.defaultQuantity ?? 3,
        quantity: item.quantity,
        durabilityLeft: Math.max(0, Number(missile?.data.durability ?? weapon.durability ?? DART_MAX_DURABILITY)),
      })
    }
    requireRule(Number.isSafeInteger(quantity) && quantity > 0, 'invalid-target', 'Recipe output quantity is not positive')
    const output = this.dep.createItem(recipe!.output.typeId, this.nextItemId(), {
      kind: 'inventory', ownerId: hero.id, containerId: null,
    }, quantity) as Mutable<ItemState>
    // `Recipe.brew` sets the ingredient to quantity 0 before AlchemyScene
    // collects the output, so the freed slot counts as room.
    this.detachWholeCarried(item)
    const container = this.containerFor(output)
    requireRule(container !== undefined, 'invalid-target', 'No bag has room for the brewed item')
    output.location = { kind: 'inventory', ownerId: hero.id, containerId: container }
    state.data.energy = Number(state.data.energy) - recipe!.energyCost
    this.stats().itemsCrafted++
    this.stackIntoInventory(output, container)
    this.w.items.push(output)
    hero.inventory.push(output.id)
    this.w.phase = { kind: 'awaiting-command' }
    this.refreshVision()
    this.emit('item', hero, null, {
      action: 'brew', recipeId: recipe!.id, itemId: output.id, typeId: output.typeId,
      quantity, energy: state.data.energy, ingredientTypeId: item.typeId,
    }, hero.pos, hero.pos)
    this.advance()
  }

/** `ArcaneResin`/`LiquidMetal` APPLY: WndBag over the valid target class. */
export function openMaterialApplySelectionImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    const carried = this.w.items.filter(entry =>
      (entry.location.kind === 'inventory' || entry.location.kind === 'equipped')
      && entry.location.ownerId === hero.id && entry.quantity > 0)
    let candidates: ItemId[]
    if (item.typeId === ITEM_IDS.arcaneResin) {
      // `ArcaneResin.itemSelector.itemSelectable`: `Wand && isIdentified()`.
      candidates = carried.filter(entry => {
        const definition = this.dep.definitions.get(entry.typeId) as ItemDefinition | undefined
        return definition?.category === 'wand' && entry.identified
      }).map(entry => entry.id)
    } else {
      // `LiquidMetal.itemSelector.itemSelectable`: MissileWeapon, Dart excluded.
      candidates = carried.filter(entry => {
        const definition = this.dep.definitions.get(entry.typeId) as ItemDefinition | undefined
        return definition?.weapon?.weaponClass === 'missile' && !isDartType(entry.typeId)
      }).map(entry => entry.id)
    }
    const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: { kind: 'item', requestId, sourceItemId: item.id, candidates, cancel: 'allowed' },
    }
    this.emit('item', hero, null, {
      action: item.typeId === ITEM_IDS.arcaneResin ? 'arcane-resin-select' : 'liquid-metal-select',
      itemId: item.id, typeId: item.typeId, candidates,
    }, hero.pos, hero.pos)
  }

/** `Wand.curseInfusionBonus` level term; resin is tracked separately. */
export function wandResinBonusOfImpl(this: Engine, item: ItemState): number {
    const component = item.components.find(entry => entry.typeId === CONTENT_CODEC_IDS.wandCharger)
    const value = Number(component?.data.resinBonus ?? 0)
    return Number.isSafeInteger(value) && value > 0 ? value : 0
  }

export function setWandResinBonusImpl(this: Engine, item: Mutable<ItemState>, bonus: number): void {
    let component = item.components.find(entry => entry.typeId === CONTENT_CODEC_IDS.wandCharger) as Mutable<ComponentState> | undefined
    if (!component) {
      component = { typeId: CONTENT_CODEC_IDS.wandCharger, version: 1, data: { partial: 0 } } as Mutable<ComponentState>
      ;(item.components as Mutable<ComponentState>[]).push(component)
    }
    component.data.resinBonus = Math.max(0, bonus)
  }

/**
   * `ArcaneResin.itemSelector.onSelect`: level >= 3 warns, too little resin
   * warns, otherwise `resinToUse = w.level()+1` resin is consumed, then
   * `w.resinBonus++`, `w.curCharges++` and `w.updateLevel()` clamp the charge.
   */
export function applyArcaneResinImpl(this: Engine, source: Mutable<ItemState>, wand: Mutable<ItemState>): void {
    const hero = this.w.hero
    const definition = this.dep.definitions.get(wand.typeId) as ItemDefinition | undefined
    requireRule(!!definition && definition.category === 'wand' && wand.identified, 'invalid-target', 'Arcane resin needs an identified wand')
    const effectiveLevel = this.wandBaseLevel(wand)
    this.w.phase = { kind: 'awaiting-command' }
    if (effectiveLevel >= 3) {
      this.emit('log', hero, null, { action: 'arcane-resin-level', itemId: wand.id, messageKey: 'items.arcaneresin.level_too_high' }, hero.pos, hero.pos)
      return
    }
    const resinToUse = effectiveLevel + 1
    if (source.quantity < resinToUse) {
      this.emit('log', hero, null, { action: 'arcane-resin-short', itemId: source.id, messageKey: 'items.arcaneresin.not_enough' }, hero.pos, hero.pos)
      return
    }
    this.consumeMaterial(source, resinToUse)
    this.setWandResinBonus(wand, this.wandResinBonusOf(wand) + 1)
    // `w.curCharges++; w.updateLevel()` (maxCharges includes resinBonus now).
    wand.charges = Math.min((wand.charges ?? this.wandMaxCharges(wand, definition!)) + 1, this.wandMaxCharges(wand, definition!))
    this.spend(hero, 1)
    this.emit('item', hero, null, {
      action: 'arcane-resin', itemId: source.id, typeId: source.typeId, targetId: wand.id,
      resinToUse, resinBonus: this.wandResinBonusOf(wand), charges: wand.charges,
    }, hero.pos, hero.pos)
    this.advance()
  }

/**
   * `LiquidMetal.itemSelector.onSelect`: either replaces a missing weapon when
   * the set is otherwise full, or repairs the current durability. The amount of
   * metal used is the upstream float formula; `damage(100)` + `repair(x-1)` is
   * equivalent to a clamped repair.
   */
export function applyLiquidMetalImpl(this: Engine, source: Mutable<ItemState>, missile: Mutable<ItemState>): void {
    const hero = this.w.hero
    const definition = this.dep.definitions.get(missile.typeId) as ItemDefinition | undefined
    requireRule(!!definition?.weapon && definition.weapon.weaponClass === 'missile' && !isDartType(missile.typeId), 'invalid-target', 'Liquid metal needs a non-dart missile weapon')
    const weapon = definition!.weapon!
    const component = missile.components.find(entry => entry.typeId === 'content:missile') as Mutable<ComponentState> | undefined
    this.w.phase = { kind: 'awaiting-command' }
    requireRule(!!component, 'invalid-save', 'Missile durability component is missing')
    const durabilityLeft = Math.max(0, Number(component!.data.durability ?? weapon.durability ?? DART_MAX_DURABILITY))
    const level = Math.max(0, missile.level)
    const maxToUse = Math.fround(5 * (weapon.tier + 1) * Math.fround(Math.pow(1.35, level)))
    const durabilityPerMetal = 100 / maxToUse
    const durabilityPerUse = 100 / Math.max(1, durableProjectileUses((weapon.baseUses ?? 1) * Math.pow(1.5, level), pointsInTalent(hero.talents, 'durable-projectiles')))
    const percentDurabilityLost = 0.999 - durabilityLeft / 100
    const toUse = Math.ceil(maxToUse * percentDurabilityLost)
    const atFullUses = Math.ceil(durabilityLeft / durabilityPerUse) >= Math.ceil(DART_MAX_DURABILITY / durabilityPerUse)
    const defaultQuantity = weapon.defaultQuantity ?? 3
    let used = 0
    if (toUse === 0 || atFullUses) {
      if (missile.quantity < defaultQuantity) {
        if (source.quantity * durabilityPerMetal >= durabilityPerUse) {
          missile.quantity += 1
          if (Math.ceil(maxToUse) < source.quantity) {
            // Upstream only adds the missing weapon in this branch; durability
            // is left untouched (it was already at full uses).
            used = Math.ceil(maxToUse)
          } else {
            used = source.quantity
            // `m.damage(100f)` floors durability at 1, then `repair(q*dpm - 1)`.
            component!.data.durability = Math.min(DART_MAX_DURABILITY, Math.max(1, durabilityLeft - 100) + source.quantity * durabilityPerMetal - 1)
          }
        } else {
          this.emit('log', hero, null, { action: 'liquid-metal-fixed', itemId: missile.id, messageKey: 'items.liquidmetal.already_fixed' }, hero.pos, hero.pos)
          return
        }
      } else {
        this.emit('log', hero, null, { action: 'liquid-metal-fixed', itemId: missile.id, messageKey: 'items.liquidmetal.already_fixed' }, hero.pos, hero.pos)
        return
      }
    } else if (toUse < source.quantity) {
      used = toUse
      component!.data.durability = Math.min(DART_MAX_DURABILITY, durabilityLeft + maxToUse * durabilityPerMetal)
    } else {
      used = source.quantity
      component!.data.durability = Math.min(DART_MAX_DURABILITY, durabilityLeft + source.quantity * durabilityPerMetal)
    }
    if (used > 0) this.consumeMaterial(source, used)
    this.spend(hero, 1)
    this.emit('item', hero, null, {
      action: 'liquid-metal', itemId: source.id, typeId: source.typeId, targetId: missile.id,
      used, durability: Number(component!.data.durability), quantity: missile.quantity,
    }, hero.pos, hero.pos)
    this.advance()
  }

/** Consume `quantity` units of a material stack, removing it at zero. */
export function consumeMaterialImpl(this: Engine, item: Mutable<ItemState>, quantity: number): void {
    const used = Math.min(Math.max(0, quantity), item.quantity)
    item.quantity -= used
    if (item.quantity <= 0) this.detachWholeCarried(item)
    this.emit('item', this.w.hero, null, { action: 'consume', itemId: item.id, typeId: item.typeId, quantity: used }, this.w.hero.pos, this.w.hero.pos)
  }
