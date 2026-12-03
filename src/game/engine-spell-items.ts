/**
 * Spell items and talent metamorphosis — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type ItemState, type Cell, type ContentId, type ComponentState, type JsonObject, type HeroState, type MobState, type CharState, type Depth } from './contracts'
import { requireRule, RuleError, clone } from './validation'
import { SPELL_CAST_ACTION, SUMMON_ELEMENTAL_ID, SUMMON_ELEMENTAL_IMBUE_ACTION, ALCHEMIZE_ID, CURSE_INFUSION_ID, MAGICAL_INFUSION_ID, RECYCLE_ID, BEACON_OF_RETURNING_ID, UNSTABLE_SPELL_ID, WILD_ENERGY_ID, PHASE_SHIFT_ID, RECLAIM_TRAP_ID, TELEKINETIC_GRAB_ID, SPELL_VALUE_RATES, SPELL_MAGICAL_INFUSION_REQUEST_PREFIX, SPELL_ALCHEMIZE_REQUEST_PREFIX, type SummonClass, SUMMON_ELEMENTAL_COMPONENT, SUMMON_ELEMENTAL_MOB_IDS, SUMMON_CLASS_MOB, BEACON_RETURN_COMPONENT, SPELL_BEACON_REQUEST_PREFIX, UNSTABLE_COMBAT_SCROLLS, UNSTABLE_NON_COMBAT_SCROLLS, UNSTABLE_SCROLL_WEIGHTS, UNSTABLE_SCROLL_TYPES, PARALYSIS_DURATION, RECLAIMED_TRAP_COMPONENT } from './engine-constants'
import { hasMagicImmunity } from './magic-immunity'
import { type BallisticaResult, ballistica, BallisticaFlags, neighbours8 } from './grid'
import { type ItemDefinition, type MobDefinition } from './content'
import { itemValue } from './item-value'
import { EXOTIC_POTION_BASE, EXOTIC_SCROLL_BASE } from './item-appearance'
import { sandalsSeedKindForTypeId } from './artifact-passives'
import { Terrain } from './terrain'
import { readGenerationRooms } from './engine-explore'
import { roomRandomDestination } from './wander-destination'
import { type GeneratorCategory, GENERATOR_CATEGORIES } from './item-generator'
import { findLevelAt } from './level-address'
import { rollCursedZap, executeCursedEffect } from './cursed-wand'
import { ARTIFACT_RECHARGE_ACTOR_TYPE_ID, artifactRechargeComponent } from './exotic-scrolls'
import { CLASS_TALENT_TIERS } from './talent-data'
import { wandLevel, wandMaxCharges } from './wand-level'
import { isTippedDartType, tippedDartForSeed } from './darts'
import { randomMobLootUsingDefaults } from './mob-loot'

export function fireVolumeAtImpl(this: Engine, cell: number): number {
    const fire = this.map().hazards?.find(hazard => hazard.kind === 'fire')
    if (!fire) return 0
    const index = fire.cells.indexOf(cell)
    if (index < 0) return 0
    return fire.intensity?.[index] ?? 1
  }

export function identifyTypeImpl(this: Engine, item: Mutable<ItemState>): void {
    // `Scroll.anonymize()`: an anonymous spellbook scroll never affects ID status.
    if (this.anonymousScrollCast) return
    item.identified = true
    // A scroll's `ItemStatusHandler` entry is keyed by the base class. Knowing
    // any member of the rune family identifies the base rune and every exotic
    // that reuses it (`ExoticScroll.isKnown` checks `exoToReg`).
    this.markTypeKnown(item.typeId)
  }

const VAULT_BEACON_ID = 'item:vault-beacon'

/** `VaultBeacon.onCast`: teleport to the vault entrance and detach on success. */
function castVaultBeacon(engine: Engine, spell: Mutable<ItemState>): void {
    const hero = engine.w.hero
    const transition = engine.map().transitions.find(entry => entry.type === 'branch-entrance')
      ?? engine.map().transitions.find(entry => entry.kind === 'branch')
    const target = transition?.centerCell ?? transition?.cells[0]
    if (target === undefined) return
    const from = hero.pos
    if (!engine.spellTeleportToLocation(hero, target)) return
    engine.spend(hero, 1)
    engine.consume(spell, 'consume')
    engine.emit('item', hero, null, { action: 'vault-beacon', itemId: spell.id, cell: target }, from, target)
    engine.advance()
  }

export function useSpellImpl(this: Engine, item: Mutable<ItemState>, action: 'cast' | 'imbue' | undefined, cell?: number): void {
    const hero = this.w.hero
    requireRule(action === undefined || action === SPELL_CAST_ACTION
      || (item.typeId === SUMMON_ELEMENTAL_ID && action === SUMMON_ELEMENTAL_IMBUE_ACTION),
    'invalid-target', 'Unknown spell action')
    requireRule(item.location.kind === 'inventory', 'invalid-target', 'Spell must be carried')
    if (item.typeId === SUMMON_ELEMENTAL_ID && action === SUMMON_ELEMENTAL_IMBUE_ACTION) {
      // `SummonElemental.AC_IMBUE` runs after the Spell.execute CAST guard, so it
      // bypasses MagicImmune and spends no turn.
      this.openSpellSelection(item, this.summonImbueCandidates(), 'spell-imbue-select')
      return
    }
    if (hasMagicImmunity(this.w.actors, hero.id)) {
      // `Spell.execute`: MagicImmune suppresses CAST with no consumption/turn.
      this.emit('log', hero, null, {
        action: 'spell-no-magic', itemId: item.id, messageKey: 'items.spells.spell.no_magic',
      }, hero.pos, hero.pos)
      return
    }
    if (item.typeId === ALCHEMIZE_ID) {
      this.openSpellSelection(item, this.alchemizeCandidates(), 'spell-alchemize-select')
      return
    }
    if (item.typeId === CURSE_INFUSION_ID) {
      this.openSpellSelection(item, this.curseInfusionCandidates(), 'spell-curse-infusion-select')
      return
    }
    if (item.typeId === MAGICAL_INFUSION_ID) {
      this.openSpellSelection(item, this.magicalInfusionCandidates(), 'spell-magical-infusion-select')
      return
    }
    if (item.typeId === RECYCLE_ID) {
      this.openSpellSelection(item, this.recycleCandidates(), 'spell-recycle-select')
      return
    }
    if (item.typeId === SUMMON_ELEMENTAL_ID) { this.castSummonElemental(item); return }
    if (item.typeId === BEACON_OF_RETURNING_ID) { this.castBeaconOfReturning(item); return }
    if (item.typeId === VAULT_BEACON_ID) { castVaultBeacon(this, item); return }
    if (item.typeId === UNSTABLE_SPELL_ID) { this.castUnstableSpell(item); return }
    requireRule(cell !== undefined && this.validCell(cell),
      'invalid-target', 'This spell requires a target cell')
    if (item.typeId === WILD_ENERGY_ID) { this.castWildEnergy(item, cell!); return }
    const bolt = this.spellProjectile(cell!)
    if (item.typeId === PHASE_SHIFT_ID) { this.castPhaseShift(item, bolt.collisionPos); return }
    if (item.typeId === RECLAIM_TRAP_ID) { this.castReclaimTrap(item, bolt.collisionPos); return }
    if (item.typeId === TELEKINETIC_GRAB_ID) { this.castTelekineticGrab(item, bolt); return }
    throw new RuleError('unimplemented', `Spell ${item.typeId} is not implemented`)
  }

/** TargetedSpell collision: `Ballistica.PROJECTILE` stops at the first char/solid cell. */
export function spellProjectileImpl(this: Engine, cell: Cell): BallisticaResult {
    const map = this.map()
    const occupied = new Set(this.occupied())
    return ballistica(this.w.hero.pos, cell, BallisticaFlags.PROJECTILE, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid,
      avoid: this.levelAvoid(), hasChar: candidate => occupied.has(candidate),
    })
  }

export function carriedItemsImpl(this: Engine): Mutable<ItemState>[] {
    const hero = this.w.hero
    return this.w.items.filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === hero.id) as Mutable<ItemState>[]
  }

export function openSpellSelectionImpl(this: Engine, spell: Mutable<ItemState>, candidates: string[], action: string): void {
    const requestId = `spell:${this.w.hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'item', requestId, sourceItemId: spell.id, candidates, cancel: 'allowed',
    } }
    this.emit('item', this.w.hero, null, {
      action, itemId: spell.id, typeId: spell.typeId, requestId, candidates,
    }, this.w.hero.pos, this.w.hero.pos)
  }

export function heroComponentOfImpl(this: Engine, typeId: ContentId): Mutable<ComponentState> | undefined {
    return (this.w.hero.components as readonly ComponentState[]).find(component => component.typeId === typeId) as Mutable<ComponentState> | undefined
  }

export function setHeroComponentImpl(this: Engine, typeId: ContentId, data: JsonObject): void {
    const components = (this.w.hero as Mutable<HeroState>).components as Mutable<ComponentState>[]
    const existing = components.find(component => component.typeId === typeId)
    if (existing) existing.data = clone(data as Mutable<JsonObject>)
    else components.push({ typeId, version: 1, data: clone(data as Mutable<JsonObject>) } as Mutable<ComponentState>)
  }

export function clearHeroComponentImpl(this: Engine, typeId: ContentId): void {
    const hero = this.w.hero as Mutable<HeroState>
    hero.components = (hero.components as Mutable<ComponentState>[]).filter(component => component.typeId !== typeId)
  }

/** Alchemize's selector: `Shopkeeper.canSell || energyVal() > 0`, never itself. */
export function alchemizeCandidatesImpl(this: Engine): string[] {
    return this.carriedItems().filter(item => {
      // Upstream excludes every Alchemize instance, not only the cast stack.
      if (item.typeId === ALCHEMIZE_ID) return false
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      if (!definition) return false
      return this.shopCanSell(item, definition) || this.itemEnergyValue(item, definition) > 0
    }).map(item => item.id)
  }

export function alchemizeOptionsImpl(this: Engine, target: Mutable<ItemState>): string[] {
    const definition = this.dep.definitions.get(target.typeId) as ItemDefinition | undefined
    if (!definition) return []
    const options: string[] = []
    if (this.shopCanSell(target, definition)) {
      // `WndAlchemizeItem`: one button for a single unit or an upgradable
      // missile stack; otherwise sell-one/sell-all.
      const single = target.quantity === 1
        || (definition.weapon?.weaponClass === 'missile' && definition.upgradable)
      options.push(...(single ? ['sell'] : ['sell-one', 'sell-all']))
    }
    if (this.itemEnergyValue(target, definition) > 0) {
      options.push(...(target.quantity === 1 ? ['energize'] : ['energize-one', 'energize-all']))
    }
    return options
  }

/** `Shopkeeper.canSell` (upstream L209-L215). */
export function shopCanSellImpl(this: Engine, item: Mutable<ItemState>, definition: ItemDefinition): boolean {
    if (this.itemSaleValue(item, definition) <= 0) return false
    if (definition.unique && !definition.stackable) return false
    if (definition.armor?.sealSlot === true
      && item.components.some(component => component.typeId === 'content:seal-attachment')) return false
    if (item.location.kind === 'equipped' && item.cursed) return false
    return true
  }

/** `Item.value()` for carried/heaped items, including the spell overrides. */
export function itemSaleValueImpl(this: Engine, item: Mutable<ItemState>, definition: ItemDefinition): number {
    if (definition.category === 'spell') {
      const rate = SPELL_VALUE_RATES[item.typeId]
      return rate ? Math.trunc(rate.value * (item.quantity / rate.out)) : 0
    }
    return itemValue(item, definition)
  }

/**
   * `Item.energyVal()`: spell rates, then Scroll 6q / Potion 6q / Runestone 3q /
   * Seed 2q with the per-class overrides this port registers, exotic variants
   * adding 4/6 to their base class, plus MetalShard/GooBlob 3q.
   */
export function itemEnergyValueImpl(this: Engine, item: Mutable<ItemState>, definition: ItemDefinition): number {
    const quantity = item.quantity
    const typeId = item.typeId
    if (definition.category === 'spell') {
      const rate = SPELL_VALUE_RATES[typeId]
      return rate ? Math.trunc(rate.energy * (quantity / rate.out)) : 0
    }
    if (definition.category === 'potion') {
      const exoticBase = EXOTIC_POTION_BASE[typeId]
      const baseId = exoticBase ?? typeId
      const known = this.typeIsKnown(baseId)
      const base = (baseId === 'item:potion-of-strength' || baseId === 'item:potion-of-experience')
        ? (known ? 10 : 6)
        : 6
      return (exoticBase ? base + 4 : base) * quantity
    }
    if (definition.category === 'scroll') {
      const exoticBase = EXOTIC_SCROLL_BASE[typeId]
      const baseId = exoticBase ?? typeId
      const known = this.typeIsKnown(baseId)
      const base = (baseId === 'item:scroll-of-upgrade' || baseId === 'item:scroll-of-transmutation')
        ? (known ? 10 : 6)
        : 6
      return (exoticBase ? base + 6 : base) * quantity
    }
    if (definition.category === 'runestone') {
      const base = (typeId === 'item:stone-of-enchantment' || typeId === 'item:stone-of-augmentation') ? 5 : 3
      return base * quantity
    }
    if (sandalsSeedKindForTypeId(typeId) !== null) {
      const base = (typeId === 'item:starflower-seed' || typeId === 'item:rotberry-seed') ? 3 : 2
      return base * quantity
    }
    if (typeId === 'item:metal-shard' || typeId === 'item:goo-blob') return 3 * quantity
    return 0
  }

/** `CurseInfusion.usableOnItem`. */
export function curseInfusionUsableImpl(this: Engine, item: Mutable<ItemState>, definition: ItemDefinition): boolean {
    if (item.typeId === 'item:spirit-bow') return true
    if (!['weapon', 'armor', 'ring', 'wand'].includes(definition.category)) return false
    return definition.upgradable
  }

export function curseInfusionCandidatesImpl(this: Engine): string[] {
    return this.carriedItems().filter(item => {
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      return !!definition && this.curseInfusionUsable(item, definition)
    }).map(item => item.id)
  }

/** `MagicalInfusion.usableOnItem`: `item.isUpgradable()`. */
export function magicalInfusionUsableImpl(this: Engine, definition: ItemDefinition): boolean {
    return ['weapon', 'armor', 'ring', 'wand'].includes(definition.category) && definition.upgradable
  }

export function magicalInfusionCandidatesImpl(this: Engine): string[] {
    return this.carriedItems().filter(item => {
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      return !!definition && this.magicalInfusionUsable(definition)
    }).map(item => item.id)
  }

/** `Recycle.usableOnItem`: potions, scrolls, seeds, runestones and tipped darts. */
export function recycleUsableImpl(this: Engine, definition: ItemDefinition, typeId: string): boolean {
    if (definition.category === 'potion' || definition.category === 'scroll' || definition.category === 'runestone') return true
    return sandalsSeedKindForTypeId(typeId) !== null || isTippedDartType(typeId)
  }

export function recycleCandidatesImpl(this: Engine): string[] {
    return this.carriedItems().filter(item => {
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      return !!definition && this.recycleUsable(definition, item.typeId)
    }).map(item => item.id)
  }

/**
   * `Generator.randomUsingDefaults(cat)`: one `chances(defaultProbsTotal)` draw
   * (POTION/SCROLL) or `chances(defaultProbs)` draw (SEED/STONE), then the
   * class's zero-draw `random()`; Recycle rerolls while it rolled the same
   * class. `Challenges.isItemBlocked` only knows Dewdrop, which none of these
   * decks can produce.
   */
export function recycleReplacementImpl(this: Engine, item: Mutable<ItemState>, definition: ItemDefinition): ContentId {
    if (isTippedDartType(item.typeId)) {
      // `TippedDart.randomTipped(1)`: draw the SEED deck until a tipped seed.
      for (let attempt = 0; attempt < 1000; attempt++) {
        const seed = randomMobLootUsingDefaults(this.random, 'SEED', this.map().depth).contentId
        const dart = tippedDartForSeed(seed)
        if (!dart || dart === item.typeId) continue
        return dart
      }
      throw new RuleError('unimplemented', 'Recycle could not roll a different tipped dart')
    }
    const seed = sandalsSeedKindForTypeId(item.typeId)
    const category: GeneratorCategory | null = definition.category === 'potion' ? 'POTION'
      : definition.category === 'scroll' ? 'SCROLL'
        : seed !== null ? 'SEED'
          : definition.category === 'runestone' ? 'STONE'
            : null
    requireRule(category !== null, 'invalid-target', 'Recycle cannot affect this item')
    const info = GENERATOR_CATEGORIES[category!]
    const weights = category === 'POTION' || category === 'SCROLL' ? info.defaultProbsTotal : info.defaultProbs
    requireRule(!!weights && weights.length > 0, 'unimplemented', 'Recycle category deck is missing')
    for (let attempt = 0; attempt < 1000; attempt++) {
      const index = this.random.chances(weights!)
      const entry = info.classes[index]
      const typeId = entry?.contentId
      requireRule(!!typeId, 'unimplemented', `Recycle rolled a class without a content id: ${entry?.upstreamClass ?? '?'}`)
      if (typeId === item.typeId) continue
      return typeId!
    }
    throw new RuleError('unimplemented', 'Recycle could not roll a different item')
  }

export function spellItemSelectedImpl(this: Engine, spell: Mutable<ItemState>, target: Mutable<ItemState>): void {
    if (spell.typeId === CURSE_INFUSION_ID) { this.applyCurseInfusion(spell, target); return }
    if (spell.typeId === MAGICAL_INFUSION_ID) {
      const requestId = `spell:${this.w.hero.id}:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = { kind: 'awaiting-selection', request: {
        kind: 'confirmation', requestId,
        messageKey: `${SPELL_MAGICAL_INFUSION_REQUEST_PREFIX}|${spell.id}|${target.id}`,
        options: ['upgrade', 'back'], cancel: 'allowed',
      } }
      this.emit('item', this.w.hero, null, {
        action: 'spell-magical-infusion-window', itemId: spell.id, targetId: target.id, requestId,
        levelFrom: target.level, levelTo: target.level + 1,
      }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (spell.typeId === ALCHEMIZE_ID) {
      const options = this.alchemizeOptions(target)
      requireRule(options.length > 0, 'invalid-target', 'This item can be neither sold nor energized')
      const requestId = `spell:${this.w.hero.id}:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = { kind: 'awaiting-selection', request: {
        kind: 'confirmation', requestId,
        messageKey: `${SPELL_ALCHEMIZE_REQUEST_PREFIX}|${spell.id}|${target.id}`,
        options, cancel: 'allowed',
      } }
      this.emit('item', this.w.hero, null, {
        action: 'spell-alchemize-window', itemId: spell.id, targetId: target.id, requestId, options,
        sellValue: this.itemSaleValue(target, this.dep.definitions.get(target.typeId) as ItemDefinition),
        energy: this.itemEnergyValue(target, this.dep.definitions.get(target.typeId) as ItemDefinition),
      }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (spell.typeId === RECYCLE_ID) { this.applyRecycle(spell, target); return }
    if (spell.typeId === SUMMON_ELEMENTAL_ID) { this.imbueSummonElemental(spell, target); return }
    throw new RuleError('unimplemented', `Spell selector ${spell.typeId} is not implemented`)
  }

export function applyCurseInfusionImpl(this: Engine, spell: Mutable<ItemState>, target: Mutable<ItemState>): void {
    const definition = this.dep.definitions.get(target.typeId) as ItemDefinition | undefined
    requireRule(!!definition && this.curseInfusionUsable(target, definition!), 'invalid-target', 'Curse infusion cannot affect this item')
    target.cursed = true
    const weapon = target.components.find(component => component.typeId === 'content:weapon') as Mutable<ComponentState> | undefined
    const missile = target.components.find(component => component.typeId === 'content:missile') as Mutable<ComponentState> | undefined
    const armor = target.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
    if (weapon) {
      // Random curse enchantments are not modeled; the existing enchantment is
      // kept and only the curse-infusion flag/curse state change.
      weapon.data.curseInfusionBonus = true
    } else if (missile) {
      // `Weapon.curseInfusionBonus` also covers every MissileWeapon, including
      // SpiritBow and darts.
      missile.data.curseInfusionBonus = true
    } else if (armor) {
      armor.data.curseInfusionBonus = true
    } else if (definition!.category === 'wand') {
      this.setCurseInfusionBonus(target)
      // `Wand.updateLevel`: clamp current charges to the new effective maximum.
      ;(target as Mutable<ItemState>).charges = Math.min(target.charges ?? 0, this.wandMaxCharges(target, definition!))
    }
    this.consume(spell, 'consume')
    this.spend(this.w.hero, 1)
    this.w.hero.invisible = 0
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', this.w.hero, null, {
      action: 'curse-infusion', itemId: target.id, typeId: target.typeId, cursed: true,
    }, this.w.hero.pos, this.w.hero.pos)
    this.advance()
  }

/**
   * MagicalInfusion's `useAnimation()` + `upgradeItem()`. WndUpgrade only runs
   * this after its Upgrade button; the spell is consumed here.
   */
export function applyMagicalInfusionImpl(this: Engine, spell: Mutable<ItemState>, target: Mutable<ItemState>): void {
    const definition = this.dep.definitions.get(target.typeId) as ItemDefinition | undefined
    requireRule(!!definition && this.magicalInfusionUsable(definition!), 'invalid-target', 'Magical infusion cannot upgrade this item')
    this.consume(spell, 'consume')
    this.spend(this.w.hero, 1)
    this.w.hero.invisible = 0
    const wasCursed = target.cursed
    const wasCurseInfused = this.curseInfusionBonusOf(target)
    const weapon = target.components.find(component => component.typeId === 'content:weapon') as Mutable<ComponentState> | undefined
    const armor = target.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
    const enchantedWeapon = !!weapon && weapon.data.enchantment != null
    const glyphedArmor = !!armor && armor.data.glyph != null
    target.level += 1
    // `MagicalInfusion.upgradeItem`: detach Degrade after the upgrade.
    if (this.hasBuff(this.w.hero, 'buff:degrade')) this.removeBuffType(this.w.hero, 'buff:degrade')
    // `Weapon.upgrade(true)` / `Armor.upgrade(true)` keep the enchant/glyph but
    // clear the curse; every other branch restores `wasCursed` explicitly.
    target.cursed = enchantedWeapon || glyphedArmor ? false : wasCursed
    if (armor) {
      const seal = target.components.find(component => component.typeId === 'content:seal-attachment') as Mutable<ComponentState> | undefined
      if (seal && Number(seal.data.level) === 0) seal.data.level = 1
    }
    if (definition!.category === 'wand') {
      // `Wand.upgrade` consumes one Int(3) draw, then adds one charge.
      this.random.Int(3)
      ;(target as Mutable<ItemState>).charges = Math.min((target.charges ?? 0) + 1, this.wandMaxCharges(target, definition!))
      if (wasCurseInfused) this.setCurseInfusionBonus(target)
    }
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', this.w.hero, null, {
      action: 'magical-infusion', itemId: target.id, typeId: target.typeId, level: target.level, cursed: target.cursed,
    }, this.w.hero.pos, this.w.hero.pos)
    this.advance()
  }

/** `Recycle.onItemSelected`: replace one unit with a random same-category item. */
export function applyRecycleImpl(this: Engine, spell: Mutable<ItemState>, target: Mutable<ItemState>): void {
    const definition = this.dep.definitions.get(target.typeId) as ItemDefinition | undefined
    requireRule(!!definition && this.recycleUsable(definition!, target.typeId), 'invalid-target', 'Recycle cannot affect this item')
    const resultType = this.recycleReplacement(target, definition!)
    const fromTypeId = target.typeId
    this.detachOneCarried(target)
    const hero = this.w.hero
    const result = clone(this.dep.createItem(resultType, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, {
      identified: this.typeIsKnown(resultType),
    })) as Mutable<ItemState>
    const container = this.containerFor(result)
    if (container === undefined) {
      // `if (!result.collect()) Dungeon.level.drop(result, curUser.pos)`.
      const dropped = clone(this.dep.createItem(resultType, this.nextItemId(), { kind: 'heap', levelId: this.map().id, cell: hero.pos }, 1, {
        identified: this.typeIsKnown(resultType),
      })) as Mutable<ItemState>
      this.w.items.push(dropped)
      let heap = this.map().heaps.find(entry => entry.cell === hero.pos)
      if (!heap) {
        heap = { cell: hero.pos, type: 'heap', seen: true, autoExplored: true, itemIds: [], components: [] }
        this.map().heaps.push(heap)
      }
      heap.itemIds.unshift(dropped.id)
    } else {
      result.location = { kind: 'inventory', ownerId: hero.id, containerId: container ?? null }
      this.stackIntoInventory(result, container ?? null)
      this.w.items.push(result)
      hero.inventory.unshift(result.id)
    }
    this.consume(spell, 'consume')
    this.spend(hero, 1)
    hero.invisible = 0
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('log', hero, null, {
      action: 'recycle', messageKey: 'items.spells.recycle.recycled', fromTypeId, toTypeId: resultType,
    }, hero.pos, hero.pos)
    this.advance()
  }

/** `Alchemize.WndAlchemizeItem` sell/energize buttons (sale credits `Item.value()`). */
export function applyAlchemizeImpl(this: Engine, spell: Mutable<ItemState>, target: Mutable<ItemState>, option: string): void {
    const definition = this.dep.definitions.get(target.typeId) as ItemDefinition | undefined
    requireRule(!!definition, 'unimplemented', 'Alchemize target is not defined')
    requireRule(this.alchemizeOptions(target).includes(option), 'invalid-target', 'That conversion is not offered for this item')
    const hero = this.w.hero
    const sell = option === 'sell' || option === 'sell-one' || option === 'sell-all'
    // `sell`/`energize` are the single-button whole-stack variants.
    const one = option.endsWith('-one')
    const targetTypeId = target.typeId
    if (sell) {
      const value = one && target.quantity > 1
        ? this.itemSaleValue({ ...target, quantity: 1 }, definition!)
        : this.itemSaleValue(target, definition!)
      if (one && target.quantity > 1) this.detachOneCarried(target)
      else this.detachWholeCarried(target)
      this.w.gold += value
      this.stats().goldCollected += value
      this.emit('item', hero, null, {
        action: 'alchemize-sell', targetId: target.id, typeId: targetTypeId, value, wholeStack: !one,
      }, hero.pos, hero.pos)
    } else {
      const energy = one && target.quantity > 1
        ? this.itemEnergyValue({ ...target, quantity: 1 }, definition!)
        : this.itemEnergyValue(target, definition!)
      if (one && target.quantity > 1) this.detachOneCarried(target)
      else this.detachWholeCarried(target)
      this.addAlchemyEnergy(energy)
      this.emit('item', hero, null, {
        action: 'alchemize-energize', targetId: target.id, typeId: targetTypeId, energy, wholeStack: !one,
      }, hero.pos, hero.pos)
    }
    this.consume(spell, 'consume')
    this.spend(hero, 1)
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, { action: 'alchemize-use', itemId: spell.id, targetId: target.id, option }, hero.pos, hero.pos)
    this.advance()
    // `consumeAlchemize` reopens the selector while a unit remains.
    if (this.w.phase.kind === 'awaiting-command' && this.w.hero.hp > 0
      && this.w.items.some(entry => entry.id === spell.id && entry.typeId === ALCHEMIZE_ID)) {
      this.openSpellSelection(spell, this.alchemizeCandidates(), 'spell-alchemize-select')
    }
  }

export function summonImbueCandidatesImpl(this: Engine): string[] {
    const usable = new Set([
      'item:potion-of-liquid-flame', 'item:potion-of-frost', 'item:scroll-of-recharging', 'item:scroll-of-transmutation',
    ])
    return this.carriedItems().filter(item => item.identified && usable.has(item.typeId)).map(item => item.id)
  }

/** `SummonElemental.selector.onSelect`: consume the item, set `summonClass`. */
export function imbueSummonElementalImpl(this: Engine, spell: Mutable<ItemState>, target: Mutable<ItemState>): void {
    const classes: Readonly<Record<string, SummonClass>> = Object.freeze({
      'item:potion-of-liquid-flame': 'fire',
      'item:potion-of-frost': 'frost',
      'item:scroll-of-recharging': 'shock',
      'item:scroll-of-transmutation': 'chaos',
    })
    const summonClass = classes[target.typeId]
    requireRule(!!summonClass && target.identified, 'invalid-target', 'That item cannot imbue the summon elemental')
    const component = spell.components.find(entry => entry.typeId === SUMMON_ELEMENTAL_COMPONENT) as Mutable<ComponentState> | undefined
    requireRule(!!component, 'invalid-save', 'SummonElemental codec is missing')
    this.detachOneCarried(target)
    component!.data.summonClass = summonClass!
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', this.w.hero, null, {
      action: 'summon-elemental-imbue', itemId: spell.id, targetId: target.id, typeId: target.typeId, summonClass,
    }, this.w.hero.pos, this.w.hero.pos)
    // No spend and no advance: AC_IMBUE only plays the operate animation.
  }

export function summonClassOfImpl(this: Engine, spell: Mutable<ItemState>): SummonClass {
    const component = spell.components.find(entry => entry.typeId === SUMMON_ELEMENTAL_COMPONENT)
    const value = String(component?.data.summonClass ?? 'newborn')
    requireRule(value === 'newborn' || value === 'fire' || value === 'frost' || value === 'shock' || value === 'chaos',
      'invalid-save', 'SummonElemental codec is invalid')
    return value as SummonClass
  }

/**
   * `SummonElemental.onCast`:
   *  - no free neighbour -> `SpiritHawk.no_space`, no consume/turn;
   *  - an existing InvisAlly elemental is only teleported (spell kept);
   *  - otherwise a new ally is summoned at a random free neighbour.
   */
export function castSummonElementalImpl(this: Engine, spell: Mutable<ItemState>): void {
    const hero = this.w.hero
    const map = this.map()
    const spawnPoints: number[] = []
    for (const offset of neighbours8(map.width)) {
      const cell = hero.pos + offset
      if (cell < 0 || cell >= map.terrain.length) continue
      if (this.actorAt(cell) === null && map.passable[cell]) spawnPoints.push(cell)
    }
    if (spawnPoints.length === 0) {
      this.emit('log', hero, null, {
        action: 'summon-elemental-no-space', itemId: spell.id, messageKey: 'actors.hero.abilities.huntress.spirithawk.nospace',
      }, hero.pos, hero.pos)
      return
    }
    const existing = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId
      && mob.alignment === 'ally' && mob.summonedAlly === true
      && SUMMON_ELEMENTAL_MOB_IDS.includes(mob.typeId)) as Mutable<MobState> | undefined
    if (existing) {
      const destination = spawnPoints[this.random.Int(spawnPoints.length)]!
      this.move(existing, destination)
      existing.ai = 'hunting'
      this.spend(hero, 1)
      this.emit('buff', hero, existing, { action: 'summon-elemental-teleport', cell: destination }, hero.pos, destination)
      this.advance()
      return
    }
    const summonClass = this.summonClassOf(spell)
    const typeId = SUMMON_CLASS_MOB[summonClass]
    const definition = this.dep.definitions.get(typeId) as MobDefinition | undefined
    requireRule(!!definition, 'unimplemented', `Summoned mob ${typeId} is not defined`)
    const cell = spawnPoints[this.random.Int(spawnPoints.length)]!
    const elemental = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, cell, this.random)) as Mutable<MobState>
    // `Elemental.setSummonedALly`: HT = 15 * max(2, 1 + scalingDepth/5), then HP = HT.
    const regionScale = Math.max(2, 1 + Math.trunc(this.artifactScalingDepth() / 5))
    elemental.ht = 15 * regionScale
    elemental.hp = elemental.ht
    elemental.alignment = 'ally'
    elemental.summonerId = hero.id
    // `SummonElemental.InvisAlly` (AllyBuff): the elemental is friendly and uses
    // the allied AI, never the hero as an enemy.
    elemental.summonedAlly = true
    elemental.ai = 'wandering'
    elemental.time = this.w.scheduler.now
    this.w.mobs.push(elemental)
    this.map().mobIds.push(elemental.id)
    this.w.scheduler.actorOrder.push(elemental.id)
    hero.invisible = 0
    this.spend(hero, 1)
    this.detachOneCarried(spell)
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, {
      action: 'summon-elemental', itemId: spell.id, mobId: elemental.id, typeId, summonClass, cell,
    }, hero.pos, cell)
    this.advance()
  }

export function castBeaconOfReturningImpl(this: Engine, spell: Mutable<ItemState>): void {
    const tracker = this.heroComponentOf(BEACON_RETURN_COMPONENT)
    if (!tracker) { this.setReturnBeacon(); return }
    const requestId = `spell:${this.w.hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'confirmation', requestId,
      messageKey: `${SPELL_BEACON_REQUEST_PREFIX}|${spell.id}`,
      options: ['set', 'return'], cancel: 'allowed',
    } }
    this.emit('item', this.w.hero, null, {
      action: 'beacon-window', itemId: spell.id, depth: Number(tracker.data.depth), requestId,
    }, this.w.hero.pos, this.w.hero.pos)
  }

/** `BeaconOfReturning.setBeacon`: store depth/branch/cell on the hero, spend 1. */
export function setReturnBeaconImpl(this: Engine): void {
    this.setHeroComponent(BEACON_RETURN_COMPONENT, { depth: this.map().depth, branch: this.map().branch, pos: this.w.hero.pos })
    this.spend(this.w.hero, 1)
    this.emit('item', this.w.hero, null, {
      action: 'beacon-set', depth: this.map().depth, cell: this.w.hero.pos,
    }, this.w.hero.pos, this.w.hero.pos)
    this.advance()
  }

/** `BeaconOfReturning.returnBeacon`. */
export function returnWithBeaconImpl(this: Engine, spell: Mutable<ItemState>): void {
    const hero = this.w.hero
    const tracker = this.heroComponentOf(BEACON_RETURN_COMPONENT)
    requireRule(!!tracker, 'invalid-target', 'No beacon destination is stored')
    const depth = Number(tracker!.data.depth)
    const branch = Number(tracker!.data.branch ?? 0)
    const storedPos = Number(tracker!.data.pos)
    requireRule(Number.isSafeInteger(depth) && depth >= 1 && depth <= 26 && Number.isSafeInteger(storedPos),
      'invalid-save', 'Beacon destination is invalid')
    const map = this.map()
    if (depth === map.depth && branch === map.branch) {
      let target = storedPos
      const existing = this.actorAt(target)
      if (existing && existing.id !== hero.id) {
        const immovable = this.mobProperties(existing).includes('IMMOVABLE')
        const toPush: Mutable<CharState> = immovable ? hero : existing
        const occupied = new Set(this.occupied())
        const candidates: number[] = []
        for (const offset of neighbours8(map.width)) {
          const cell = target + offset
          if (cell < 0 || cell >= map.terrain.length || map.solid[cell] || occupied.has(cell)) continue
          candidates.push(cell)
        }
        this.shuffle(candidates)
        if (candidates.length === 0) {
          this.emit('log', hero, null, {
            action: 'beacon-no-tele', messageKey: 'items.scrolls.scrollofteleportation.no_tele',
          }, hero.pos, hero.pos)
          return
        }
        if (toPush === hero) target = candidates[0]!
        else this.move(toPush, candidates[0]!)
      }
      const from = hero.pos
      if (!this.spellTeleportToLocation(hero, target)) {
        this.emit('log', hero, null, {
          action: 'beacon-cant-reach', messageKey: 'items.scrolls.scrollofteleportation.cant_reach',
        }, hero.pos, hero.pos)
        return
      }
      hero.invisible = 0
      if (spell.quantity === 1) this.clearHeroComponent(BEACON_RETURN_COMPONENT)
      this.consume(spell, 'consume')
      this.spend(hero, 1)
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('item', hero, null, { action: 'beacon-return', depth, cell: target }, from, target)
      this.advance()
      return
    }
    if (!this.artifactInterfloorAllowed()) {
      this.emit('log', hero, null, {
        action: 'beacon-preventing', itemId: spell.id, messageKey: 'items.spells.beaconofreturning.preventing',
      }, hero.pos, hero.pos)
      return
    }
    if (branch === 1 && depth >= 11 && depth <= 19) {
      this.emit('log', hero, null, { action: 'beacon-no-tele', messageKey: 'items.scrolls.scrollofteleportation.no_tele' }, hero.pos, hero.pos)
      return
    }
    requireRule(branch === 0, 'unimplemented', 'Beacon destination branch is not implemented')
    const targetMap = findLevelAt(this.w.levels, { depth, branch })
    requireRule(!!targetMap, 'unimplemented', 'The beacon floor has not been generated')
    const free = this.w.mobs.every(mob => !(mob.active && mob.hp > 0 && mob.levelId === targetMap!.id && mob.pos === storedPos))
    const entry = free && targetMap!.passable[storedPos]
      ? storedPos
      : targetMap!.transitions.find(transition => transition.kind === 'entrance')?.cells[0] ?? storedPos
    this.changeFloor(depth as Depth, entry)
    hero.invisible = 0
    if (spell.quantity === 1) this.clearHeroComponent(BEACON_RETURN_COMPONENT)
    this.consume(spell, 'consume')
    this.spend(hero, 1)
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, {
      action: 'beacon-return', depth, cell: this.w.hero.pos, interfloor: true,
    }, hero.pos, this.w.hero.pos)
    this.advance()
  }

/**
   * `UnstableSpell.onCast`: consume the spell, roll a scroll that matches the
   * visible-enemy state, anonymize it and run `doRead()` through the normal
   * scroll effect path. Selection-based scrolls (Identify/Transmutation) stay
   * pending on the transient scroll.
   */
export function castUnstableSpellImpl(this: Engine, spell: Mutable<ItemState>): void {
    const hero = this.w.hero
    const pool = this.visibleHostile() ? UNSTABLE_COMBAT_SCROLLS : UNSTABLE_NON_COMBAT_SCROLLS
    let typeId: string | undefined
    for (let attempt = 0; attempt < 10000; attempt++) {
      const index = this.random.chances(UNSTABLE_SCROLL_WEIGHTS)
      const candidate = UNSTABLE_SCROLL_TYPES[index]
      requireRule(!!candidate, 'unimplemented', 'UnstableSpell scroll roll failed')
      if (!pool.includes(candidate!)) continue
      typeId = candidate
      break
    }
    requireRule(!!typeId, 'unimplemented', 'UnstableSpell could not roll a relevant scroll')
    this.consume(spell, 'consume')
    const scroll = clone(this.dep.createItem(typeId as ContentId, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, {
      identified: true,
    })) as Mutable<ItemState>
    this.w.items.push(scroll)
    hero.inventory.unshift(scroll.id)
    this.unstableCastScrollId = scroll.id
    this.anonymousScrollCast = true
    try {
      this.readScroll(scroll.id)
    } finally {
      this.anonymousScrollCast = false
    }
    // Identify/Transmutation leave the transient scroll as the pending
    // selection source. Any other outcome must not leak it into the backpack
    // (a Scroll.execute guard rejected the read; upstream's direct `doRead()`
    // bypasses those guards).
    const pendingOnTemp = this.w.phase.kind === 'awaiting-selection'
      && this.w.phase.request.kind === 'item' && this.w.phase.request.sourceItemId === scroll.id
    if (pendingOnTemp) {
      this.unstableCastScrollId = scroll.id
    } else {
      if (this.w.items.some(entry => entry.id === scroll.id)) {
        this.w.items = this.w.items.filter(entry => entry.id !== scroll.id)
        this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== scroll.id)
        if (this.w.phase.kind === 'awaiting-command') this.advance()
      }
      this.unstableCastScrollId = null
    }
    this.emit('item', hero, null, { action: 'unstable-spell', itemId: spell.id, scrollTypeId: typeId }, hero.pos, hero.pos)
  }

/** WildEnergy: CursedWand.cursedZap effect first, then the charge effect (0 turns). */
export function castWildEnergyImpl(this: Engine, spell: Mutable<ItemState>, cell: Cell): void {
    const hero = this.w.hero
    const bolt = this.spellProjectile(cell)
    const host = this.cursedWandHost(spell, bolt.collisionPos, false)
    const roll = rollCursedZap(host)
    const target = this.actorAt(bolt.collisionPos)
    this.emit('terrain', hero, target, {
      action: 'cursed-zap', effect: roll.effect, category: roll.category,
      positiveOnly: roll.positiveOnly, spell: true,
    }, hero.pos, bolt.collisionPos)
    const outcome = executeCursedEffect(host, roll.effect, roll.positiveOnly)
    if (outcome.status !== 'implemented') {
      this.emit('log', hero, null, {
        action: 'cursed-wand-unimplemented', effect: outcome.effect, category: outcome.category,
        status: outcome.status, reason: outcome.reason ?? '',
      })
    }
    // `ScrollOfRecharging.charge` is presentation only; then:
    this.chargeWands(1)
    this.chargeEquippedArtifact(4)
    this.addRechargingTurns(8)
    this.extendArtifactRecharge(8)
    this.consume(spell, 'consume')
    hero.invisible = 0
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, {
      action: 'wild-energy', itemId: spell.id, cursedEffect: roll.effect,
      artifacts: this.w.hero.equipment.artifact ?? null,
    }, hero.pos, hero.pos)
    this.advance()
  }

/** `PhaseShift.affectTarget`: teleport + hunt reset + paralysis (BOSS/MINIBOSS immune). */
export function castPhaseShiftImpl(this: Engine, spell: Mutable<ItemState>, collision: Cell): void {
    const hero = this.w.hero
    const ch = this.actorAt(collision)
    if (ch) {
      if (this.teleportChar(ch, 'phase-shift')) {
        if (ch.kind === 'mob') {
          const mob = ch as Mutable<MobState>
          // `PhaseShift`: HUNTING -> WANDERING, then `Mob.beckon` keeps
          // WANDERING for any non-HUNTING/FLEEING state and points at the cell.
          if (mob.ai === 'hunting') mob.ai = 'wandering'
          if (mob.ai !== 'fleeing') mob.ai = 'wandering'
          mob.target = this.randomDestination(ch)
        }
        const properties = this.mobProperties(ch)
        if (!properties.includes('BOSS') && !properties.includes('MINIBOSS')) {
          ch.paralysed = Math.max(ch.paralysed, PARALYSIS_DURATION)
          this.emit('buff', ch, hero, { action: 'phase-shift-paralysis', turns: PARALYSIS_DURATION }, ch.pos, ch.pos)
        }
      }
    } else {
      this.emit('log', hero, null, {
        action: 'phase-shift-no-target', itemId: spell.id, messageKey: 'items.spells.phaseshift.no_target',
      }, hero.pos, collision)
    }
    this.consume(spell, 'consume')
    hero.invisible = 0
    this.spend(hero, 1)
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, { action: 'phase-shift', itemId: spell.id, cell: collision }, hero.pos, collision)
    this.advance()
  }

/** `ReclaimTrap.affectTarget`: store a visible armed trap, then release it. */
export function castReclaimTrapImpl(this: Engine, spell: Mutable<ItemState>, collision: Cell): void {
    const hero = this.w.hero
    const stored = this.heroComponentOf(RECLAIMED_TRAP_COMPONENT)
    if (!stored) {
      const trap = this.trapEntries().find(entry => Number(entry.cell) === collision)
      if (trap && trap.active === true && trap.visible === true) {
        const typeId = String(trap.typeId)
        this.disarmTrap(collision)
        this.setHeroComponent(RECLAIMED_TRAP_COMPONENT, { trap: typeId })
        // `ReclaimTrap.affectTarget`: storing a visible active trap calls
        // `Bestiary.setSeen(t.getClass())` (without an encounter count).
        this.emit('buff', hero, null, { action: 'bestiary-seen', typeId, count: 0 }, hero.pos, collision)
        this.emit('item', hero, null, { action: 'reclaim-trap-store', itemId: spell.id, typeId, cell: collision }, hero.pos, collision)
      } else {
        this.emit('log', hero, null, {
          action: 'reclaim-trap-no-trap', itemId: spell.id, messageKey: 'items.spells.reclaimtrap.no_trap',
        }, hero.pos, collision)
      }
      hero.invisible = 0
      // `spell is not consumed` on the storing cast, but it still spends TICK.
      this.spend(hero, 1)
      this.w.phase = { kind: 'awaiting-command' }
      this.advance()
      return
    }
    const typeId = String(stored.data.trap)
    this.clearHeroComponent(RECLAIMED_TRAP_COMPONENT)
    // `Reflection.newInstance(storedTrap)` is never added to `Level.traps`;
    // `reclaimed = true` only changes scalingDepth, which is the floor depth in
    // this port. Activate once at the collision cell.
    // `ReclaimTrap` calls `t.activate()` directly, so `Trap.trigger`'s `TRAP`
    // sound never plays for a reclaimed trap.
    this.activateTrapEffect(collision, typeId, {} as JsonObject, false)
    // Reclaimed traps validate `Badges.validateDeathFromFriendlyMagic` when the
    // release kills the hero.
    if (this.w.hero.hp <= 0) this.unlockRunBadges(['badge:death-from-friendly-magic'])
    this.consume(spell, 'consume')
    hero.invisible = 0
    this.spend(hero, 1)
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, { action: 'reclaim-trap-release', itemId: spell.id, typeId, cell: collision }, hero.pos, collision)
    this.advance()
  }

/**
 * `TelekineticGrab.affectTarget`: a character carrying a `PinCushion` is emptied
 * stack-by-stack into the hero's bags (upstream `grabOne` + `doPickUp`); a full
 * bag stops the loop and leaves the remaining stacks on the character. Otherwise
 * the collision heap is collected.
 */
export function castTelekineticGrabImpl(this: Engine, spell: Mutable<ItemState>, bolt: BallisticaResult): void {
    const hero = this.w.hero
    const collision = bolt.collisionPos
    let pickupTime = 0
    const target = this.charAtCell(collision)
    const pinned = target && target.kind === 'mob' ? (target as Mutable<MobState>).pinCushion : undefined
    if (target && pinned && pinned.items.length > 0) {
      const mob = target as Mutable<MobState>
      const cushion = pinned as { items: { typeId: ContentId; quantity: number; durability: number; level: number }[] }
      while (cushion.items.length > 0) {
        const entry = cushion.items[0]!
        const item = this.dep.createItem(entry.typeId, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, entry.quantity) as Mutable<ItemState>
        item.level = entry.level
        const missile = item.components.find(component => component.typeId === 'content:missile')
        if (missile) (missile.data as Record<string, unknown>).durability = entry.durability
        const container = this.containerFor(item)
        if (container === undefined) {
          // `doPickUp` failed: drop this stack at the character and stop.
          this.spawnItem(entry.typeId, mob.pos, entry.quantity, spawned => {
            spawned.level = entry.level
            const spawnedMissile = spawned.components.find(component => component.typeId === 'content:missile')
            if (spawnedMissile) (spawnedMissile.data as Record<string, unknown>).durability = entry.durability
          })
          cushion.items.shift()
          this.emit('log', hero, null, {
            action: 'telekinetic-grab-cant', itemId: spell.id, messageKey: 'items.spells.telekineticgrab.cant_grab',
          }, hero.pos, collision)
          break
        }
        item.location = { kind: 'inventory', ownerId: hero.id, containerId: container ?? null }
        this.stackIntoInventory(item, container ?? null)
        this.w.items.push(item)
        hero.inventory.push(item.id)
        pickupTime += this.pickupDelayOf(item.id)
        cushion.items.shift()
      }
      if (cushion.items.length === 0) delete (mob as { pinCushion?: unknown }).pinCushion
      // `casting the spell takes at most 1 turn`.
      if (pickupTime > 1) pickupTime = 1
    } else {
      const heap = this.map().heaps.find(entry => entry.cell === collision)
      if (heap) {
        if (heap.type !== 'heap') {
          this.emit('log', hero, null, {
            action: 'telekinetic-grab-cant', itemId: spell.id, messageKey: 'items.spells.telekineticgrab.cant_grab',
          }, hero.pos, collision)
          pickupTime = 1
        } else {
          while (heap.itemIds.length > 0) {
            const top = heap.itemIds[0]!
            if (this.collectHeapItem(heap, top, false)) pickupTime += this.pickupDelayOf(top)
            else {
              this.emit('log', hero, null, {
                action: 'telekinetic-grab-cant', itemId: spell.id, messageKey: 'items.spells.telekineticgrab.cant_grab',
              }, hero.pos, collision)
              break
            }
          }
          // `casting the spell takes at most 1 turn`.
          if (pickupTime > 1) pickupTime = 1
        }
      } else {
        this.emit('log', hero, null, {
          action: 'telekinetic-grab-no-target', itemId: spell.id, messageKey: 'items.spells.telekineticgrab.no_target',
        }, hero.pos, collision)
        pickupTime = 1
      }
    }
    this.consume(spell, 'consume')
    hero.invisible = 0
    this.spend(hero, pickupTime)
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, { action: 'telekinetic-grab', itemId: spell.id, cell: collision, pickupTime }, hero.pos, collision)
    this.advance()
  }

/** `Item.pickupDelay()` for the ported item subset (heavy throwing weapons are instant). */
export function pickupDelayOfImpl(this: Engine, id: string): number {
    const item = this.w.items.find(entry => entry.id === id)
    if (!item) return 1
    return item.typeId === 'item:throwing-club' || item.typeId === 'item:throwing-hammer' ? 0 : 1
  }

/**
 * `Level.randomDestination(ch)`. Regular floors (`RegularLevel`, including
 * `SewerBossLevel`, `MiningLevel` and `VaultLevel`) use the room-based override
 * (`engine:sewer-generation` rooms); boss maps that extend `Level` keep the
 * base uniformly-random passable cell. The port's mining/vault maps do not
 * persist RegularLevel rooms, so they fall back to the base draw (documented
 * deviation).
 */
export function randomDestinationImpl(this: Engine, actor: Mutable<CharState>): number {
    const map = this.map()
    const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
    if (generation) {
      const rooms = readGenerationRooms(generation)
      if (rooms.length > 0) {
        const large = this.charProperties(actor).includes('LARGE')
        const facts = {
          width: map.width,
          height: map.height,
          terrain: map.terrain,
          passable: map.passable,
          solid: map.solid,
          water: map.water,
          plantCells: new Set((map.plants ?? []).map(plant => plant.pos)),
          toxicGasCells: new Set((map.hazards ?? []).filter(hazard => hazard.kind === 'toxic-gas').flatMap(hazard => hazard.cells)),
          eternalFireCells: new Set((map.hazards ?? []).filter(hazard => hazard.kind === 'fire').flatMap(hazard => hazard.cells)),
          exitCell: map.transitions.find(transition => transition.kind === 'exit')?.centerCell ?? map.transitions.find(transition => transition.kind === 'exit')?.cells[0] ?? -1,
          emptySp: Terrain.EMPTY_SP,
        }
        const cell = roomRandomDestination(rooms, facts, this.random, large)
        if (cell >= 0) return cell
      }
    }
    // `Level.randomDestination` base: `Random.Int(length())` until passable.
    for (let attempt = 0; attempt < 10000; attempt++) {
      const cell = this.random.Int(map.terrain.length)
      if (map.passable[cell]) return cell
    }
    const fallback = map.passable.findIndex(passable => passable)
    requireRule(fallback >= 0, 'unimplemented', 'No passable destination cell')
    return fallback
  }

/** `ScrollOfTeleportation.teleportToLocation` (regular unlocked level). */
export function spellTeleportToLocationImpl(this: Engine, actor: Mutable<CharState>, pos: Cell): boolean {
    const map = this.map()
    if (pos < 0 || pos >= map.terrain.length) return false
    const avoid = this.levelAvoid()
    if (!map.passable[pos] && !avoid[pos]) return false
    const occupant = this.actorAt(pos)
    if (occupant && occupant.id !== actor.id) return false
    this.move(actor, pos)
    if (actor.kind === 'hero') this.refreshVision()
    return true
  }

/** `Buff.affect(hero, ArtifactRecharge).extend(amount)` with ignoreHornOfPlenty = false. */
export function extendArtifactRechargeImpl(this: Engine, amount: number): void {
    const current = this.artifactRechargeState()
    const left = Math.fround((current?.left ?? 0) + amount)
    const buff = this.ensureBuffActor(
      this.w.hero, ARTIFACT_RECHARGE_ACTOR_TYPE_ID,
      artifactRechargeComponent({ targetId: this.w.hero.id, left, ignoreHornOfPlenty: false }),
    )
    buff.components[0] = artifactRechargeComponent({ targetId: this.w.hero.id, left, ignoreHornOfPlenty: false }) as Mutable<ComponentState>
    this.emit('buff', this.w.hero, null, { action: 'artifact-recharge', turns: left }, this.w.hero.pos, this.w.hero.pos)
  }

export function curseInfusionBonusOfImpl(this: Engine, item: Mutable<ItemState>): boolean {
    const weapon = item.components.find(component => component.typeId === 'content:weapon')
    const missile = item.components.find(component => component.typeId === 'content:missile')
    const armor = item.components.find(component => component.typeId === 'content:armor')
    return weapon?.data.curseInfusionBonus === true || missile?.data.curseInfusionBonus === true
      || armor?.data.curseInfusionBonus === true
      || item.components.some(component => component.typeId === 'content:curse-infusion')
  }

export function setCurseInfusionBonusImpl(this: Engine, item: Mutable<ItemState>): void {
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const weapon = item.components.find(component => component.typeId === 'content:weapon') as Mutable<ComponentState> | undefined
    const missile = item.components.find(component => component.typeId === 'content:missile') as Mutable<ComponentState> | undefined
    const armor = item.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
    if (definition?.category === 'wand') {
      if (!item.components.some(component => component.typeId === 'content:curse-infusion')) {
        ;(item.components as Mutable<ComponentState>[]).push({ typeId: 'content:curse-infusion', version: 1, data: { bonus: true } } as Mutable<ComponentState>)
      }
      return
    }
    if (weapon) { weapon.data.curseInfusionBonus = true; return }
    if (missile) { missile.data.curseInfusionBonus = true; return }
    if (armor) { armor.data.curseInfusionBonus = true; return }
    ;(item.components as Mutable<ComponentState>[]).push({ typeId: 'content:curse-infusion', version: 1, data: { bonus: true } } as Mutable<ComponentState>)
  }

/** `Wand.maxCharges`, with `curseInfusionBonus` and `resinBonus` in `Wand.level()`. */
export function wandMaxChargesImpl(this: Engine, item: Mutable<ItemState>, definition: ItemDefinition): number {
    const level = wandLevel(item.level, this.wandResinBonusOf(item), this.curseInfusionBonusOf(item))
    return wandMaxCharges(definition.wand?.initialCharges ?? 0, level)
  }

export function metamorphChooseCandidatesImpl(this: Engine): string[] {
    // `Talent.initClassTalents(heroClass, talents, hero.metamorphedTalents)`:
    // prior replacements are substituted into the hero's native tier lists.
    const replacements = this.w.hero.metamorphedTalents ?? {}
    return CLASS_TALENT_TIERS[this.w.hero.heroClass].flat().map(talent => replacements[talent] ?? talent)
  }
