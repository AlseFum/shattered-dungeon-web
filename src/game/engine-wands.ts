/**
 * Wand zaps, ward/earth guardian, wand procs — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { requireRule, RuleError, clone } from './validation'
import { type ItemDefinition } from './content'
import { pointsInTalent } from './talents'
import { resistedBuffDuration } from './mob-resistances'
import { itemIdSpeedFactor } from './item-identification'
import { SHAKE_LIGHTNING, type Mutable, type HeroState, type ItemState, type MapState, type ActorState, type JsonObject, type ComponentState, type MobState, type Cell, type CharState, type ContentId, type Depth } from './contracts'
import { ballistica, BallisticaFlags, neighbours9, type BallisticaResult, trueDistance, distanceMap, UNREACHABLE, neighbours8, isAdjacent } from './grid'
import { WAND_OF_FROST_ID, type WandFrostHeapItem, type WandFrostHeap, freezeHeap, type WandFrostTarget, type WandFrostZapContext, clearFireHazardCell, resolveWandOfFrostZap } from './wand-frost'
import { WAND_OF_MAGIC_MISSILE_ID, WAND_OF_TRANSFUSION_ID, WAND_OF_WARDING_ID, WAND_OF_LIVING_EARTH_ID, MAGIC_CHARGE_BUFF, MAGIC_CHARGE_DURATION, MAGIC_CHARGE_COMPONENT, MAGES_STAFF_ID, TRANSFUSION_FREE_COMPONENT, type WardState, WARD_COMPONENT, WARD_MOB_ID, ROCK_ARMOR_BUFF, ROCK_ARMOR_COMPONENT, type EarthGuardianState, EARTH_GUARDIAN_COMPONENT, EARTH_GUARDIAN_MOB_ID, EARTH_GUARDIAN_PRIORITY, regrowthChargesPerCast, regrowthChargeLimit, REGROWTH_TERRAIN, REGROWTH_CHARGES_COMPONENT, CORROSION_BUFF, CORROSION_COMPONENT } from './engine-constants'
import { CHARM_DURATION } from './exotic-scrolls'
import { terrainFlags, TerrainFlag, Terrain } from './terrain'
import { blastWaveOpenSpace } from './engine-geometry'
import { throwCharPlan } from './gladiator'
import { coneAoe } from './cone'
import { type PlantSeedKind, plantSeed } from './plants'
import { CHALLENGE_BITS, championGrantsLargeProperty } from './challenges'
import { randomMobLootUsingDefaults } from './mob-loot'
import { attachEquipmentAffix, rollEquipmentRandom, type EquipmentAffixRoll, type EquipmentFactoryFamily } from './item-generator-equipment'
import { rollRingOrWand, rollArtifactRandom } from './item-generator-factories'
import { drawCursedEffect, rollCursedZap, executeCursedEffect, type CursedWandHost, type CursedWandDeathCause, cursedConeCells } from './cursed-wand'
import { wondrousResinPositiveCurseChance, TRINKET_IDS, thirteenLeafCloverHeroDamageIntRange } from './trinkets'
import { isShopkeeperType } from './engine-shop'
import { detonateAt } from './engine-bombs'
import { lockedFloorAllowsRegeneration } from './survival'
import { wandChargeGain, wandChargeMultiplier } from './wand-recharge'
import { wandLevel, wandMaxCharges } from './wand-level'
import { itemBuffedLevel } from './degrade'
import { corruptionZapImpl } from './corruption'

/** `CursedWand.RandomTransmogrify`; shared by cursed zaps and ElementalStrike. */
export function transmogrifyCursedWandImpl(this: Engine, origin: Mutable<ItemState> | null, positiveOnly: boolean): boolean {
  const hero = this.w.hero
  // `CursedWand.RandomTransmogrify.valid`: positive-only is always valid;
  // the negative branch needs a carried origin. `ElementalStrike`'s
  // Wondrous branch has no origin item and still opens the choose window.
  if (origin === null && !positiveOnly) return false
  if (positiveOnly) {
    const candidates = this.metamorphChooseCandidates()
    if (candidates.length === 0) return false
    const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
    const request = origin === null
      ? { kind: 'talent' as const, requestId, stage: 'choose' as const, identifiedByUse: false, consumeSource: false, candidates, cancel: 'allowed' as const }
      : { kind: 'talent' as const, requestId, sourceItemId: origin.id, stage: 'choose' as const, identifiedByUse: false, consumeSource: false, candidates, cancel: 'allowed' as const }
    this.w.phase = { kind: 'awaiting-selection', request }
    this.emit('item', hero, null, { action: 'metamorph-choose', requestId, candidates }, hero.pos, hero.pos)
    return true
  }
  const item = origin as Mutable<ItemState>
  if (item.location.kind !== 'inventory' && item.location.kind !== 'equipped') return false
  const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
  if (item.location.kind === 'equipped') {
    // `RandomTransmogrify.effect`: cursed equipables are uncursed first so
    // `doUnequip(hero, false)` succeeds; this unequip is silent and free.
    if (definition?.equipmentSlot !== null && definition?.equipmentSlot !== undefined) {
      item.cursed = false
      this.handleCloakEquipmentChange(item, false)
      this.handleHourglassEquipmentChange(item)
      const slot = item.location.slot
      hero.equipment[slot] = null
      this.syncCrossbowCharge()
      if (slot === 'ring') this.reconcileRingStrength()
    }
  }
  hero.inventory = hero.inventory.filter(id => id !== item.id)
  this.w.items = this.w.items.filter(entry => entry.id !== item.id)
  const categories = ['WEAPON', 'ARMOR', 'RING', 'ARTIFACT'] as const
  type TransmogrifyRoll = { upstreamClass: string; contentId: ContentId; level: number; cursed: boolean; affix: EquipmentAffixRoll | null; family: EquipmentFactoryFamily | 'ring' | 'artifact' }
  let result: TransmogrifyRoll | null = null
  // `do { result = Generator.randomUsingDefaults(Random.oneOf(...)) }
  // while (result.cursed);` — the whole draw including `Item.random()`
  // is retried, not just the category choice.
  do {
    const category = categories[this.random.Int(categories.length)]!
    const draw = randomMobLootUsingDefaults(this.random, category, this.map().depth)
    const itemDefinition = this.dep.definitions.get(draw.contentId) as ItemDefinition | undefined
    if (itemDefinition?.weapon !== undefined || itemDefinition?.armor !== undefined) {
      const roll = rollEquipmentRandom(draw.upstreamClass, this.random, { parchmentScrapLevel: this.wealthLootContext().trinketLevel(TRINKET_IDS.parchmentScrap) })
      result = { upstreamClass: roll.upstreamClass, contentId: roll.contentId, level: roll.level, cursed: roll.cursed, affix: roll.affix, family: roll.family }
    } else if (itemDefinition?.category === 'ring') {
      const roll = rollRingOrWand(this.random)
      result = { upstreamClass: draw.upstreamClass, contentId: draw.contentId, level: roll.level, cursed: roll.cursed, affix: null, family: 'ring' }
    } else {
      const cursed = rollArtifactRandom(this.random)
      result = { upstreamClass: draw.upstreamClass, contentId: draw.contentId, level: 0, cursed, affix: null, family: 'artifact' }
    }
  } while (result.cursed)
  const rolled = result as TransmogrifyRoll
  this.spawnItem(rolled.contentId, hero.pos, 1, spawned => {
    spawned.level = rolled.level
    spawned.cursed = false
    spawned.cursedKnown = false
    if (rolled.affix !== null && rolled.family !== 'artifact' && rolled.family !== 'ring') {
      spawned.components = [...attachEquipmentAffix(spawned, rolled.affix, rolled.family).components] as typeof spawned.components
    }
    // `if (result.isUpgradable()) result.upgrade(); result.cursed =
    // result.cursedKnown = true;`
    const spawnedDefinition = this.dep.definitions.get(spawned.typeId) as ItemDefinition | undefined
    if (spawnedDefinition?.upgradable !== false) spawned.level += 1
    spawned.cursed = true
    spawned.cursedKnown = true
  })
  this.emit('log', hero, null, {
    action: 'random-transmogrify',
    messageKey: definition?.wand === undefined
      ? 'items.wands.cursedwand.transmogrify_other'
      : 'items.wands.cursedwand.transmogrify_wand',
  }, hero.pos, hero.pos)
  this.emit('item', hero, null, { action: 'random-transmogrify', itemId: item.id, typeId: item.typeId, result: rolled.contentId }, hero.pos, hero.pos)
  return true

}

export function zapImpl(this: Engine, id: string, cell: number, options: { readonly ignoreMagicImmune?: boolean } = {}): void {
    const hero = this.w.hero
    const item = this.w.items.find(entry => entry.id === id)
    requireRule(item && (item.location.kind === 'inventory' || item.location.kind === 'equipped'), 'invalid-target', 'Wand must be carried')
    const wandType = item.imbuedWand ?? item.typeId
    const definition = this.dep.definitions.get(wandType) as ItemDefinition | undefined
    requireRule(definition?.kind === 'item' && definition.wand !== undefined, 'invalid-target', 'Item is not a wand')
    // `Wand.tryToZap`: MagicImmune blocks use unless WildMagicTracker is up.
    // The port has no WildMagicTracker actor, so a MagicImmune hero cannot zap.
    requireRule(options.ignoreMagicImmune === true || !this.hasBuff(hero, 'buff:magic-immune'), 'invalid-target', 'Magic immunity prevents wand use')
    const charges = item.charges ?? 0
    requireRule(Number.isSafeInteger(charges) && charges > 0, 'invalid-target', 'Wand has no charges')
    const excess = pointsInTalent(hero.talents, 'excess-charge')
    if (excess > 0 && charges === definition.wand!.maxCharges) {
      const shield = Math.round(item.level * [0.67, 1.33, 2][Math.min(2, excess - 1)]!)
      if (shield > 0) { hero.shielding += shield; this.emit('buff', hero, null, { action: 'excess-charge', shielding: shield }, hero.pos, hero.pos) }
    }
    if (!item.identified && pointsInTalent(hero.talents, 'scholars-intuition') >= 2) { item.identified = true; this.emit('item', hero, null, { action: 'scholars-intuition', itemId: item.id, typeId: wandType }) }
    if (pointsInTalent(hero.talents, 'empowered-strike') > 0) (this.w.hero as Mutable<HeroState>).empoweredStrikeUses = 1
    if (cell === hero.pos) {
      const battery = pointsInTalent(hero.talents, 'shield-battery')
      requireRule(battery > 0, 'invalid-target', 'Target must be a different map cell')
      ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
      const shield = Math.round(hero.ht * (0.04 + 0.02 * battery))
      hero.shielding += shield
      this.emit('buff', hero, null, { action: 'shield-battery', shielding: shield, charges: charges - 1 }, hero.pos, hero.pos)
      this.spend(hero, 1)
      return
    }
    requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
    // WandOfDisintegration uses Ballistica.WONT_STOP: the beam ignores walls and
    // continues for `6 + 2*level` cells, so it targets explored cells without a
    // line-of-sight/FOV requirement. A cursed wand uses `collisionProperties()`
    // = MAGIC_BOLT instead, so it must never take the disintegration beam path.
    const throughWalls = !item.cursed && wandType === 'item:wand-of-disintegration'
    const map = this.map()
    if (throughWalls) {
      requireRule(!!map.heroFov[cell] || !!map.mapped[cell] || !!map.visited[cell], 'invalid-target', 'Target cell is not explored')
      this.zapDisintegration(item, cell, charges, definition.wand)
      return
    }
    requireRule(!!map.heroFov[cell], 'invalid-target', 'Target cell is not visible')
    requireRule(this.dep.lineOfSight(map, hero.pos, cell), 'invalid-target', 'Target cell is not in line of sight')
    const occupied = new Set(this.occupied())
    const bolt = ballistica(hero.pos, cell, BallisticaFlags.MAGIC_BOLT, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: c => occupied.has(c),
    })
    // Magic bolt collides on the first character or solid cell, not necessarily the clicked cell.
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === bolt.collisionPos)
    const wand = definition.wand
    // `Wand.zapper`: a cursed wand never runs its own onZap. It resolves one
    // CursedWand effect, then Wand.wandUsed consumes exactly one charge
    // (regardless of chargesPerCast) and one turn.
    if (item.cursed) {
      this.cursedWandZap(item, bolt.collisionPos, charges)
      return
    }
    if (wandType === 'item:wand-of-fireblast') {
      this.zapFireblast(item, cell, charges)
      return
    }
    if (wandType === WAND_OF_FROST_ID) {
      this.zapFrost(item, bolt, charges)
      return
    }
    if (wandType === 'item:wand-of-corrosion') {
      this.zapCorrosion(item, cell, charges)
      return
    }
    if (wandType === 'item:wand-of-prismatic-light') {
      const level = this.wandCastLevel(item, charges)
      ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
      const map = this.map() as Mutable<MapState>
      const reveal = new Set<number>()
      for (const cell of bolt.path) for (const offset of neighbours9(map.width)) {
        const candidate = cell + offset
        if (candidate >= 0 && candidate < map.mapped.length) reveal.add(candidate)
      }
      for (const cell of reveal) map.mapped[cell] = true
      const amount = this.random.Int(1 + level, 5 + 3 * level + 1)
      if (target) {
        const demonic = ['DEMONIC', 'UNDEAD'].some(property => (this.dep.definitions.get(target.typeId) as { properties?: readonly string[] } | undefined)?.properties?.includes(property))
        const damage = demonic ? Math.round(amount * 1.33) : amount
        this.emit('attack', hero, target, { hit: true, damage, wand: true, wandLevel: level, typeId: wandType, prismatic: true }, hero.pos, target.pos)
        this.damage(target, damage, hero, false, { sourceBuff: 'wand:prismatic-light' })
        if (target.hp > 0 && this.random.Int(5 + level) >= 3) this.addBuff(target, 'blindness', 2 + Math.floor(level / 3))
      } else {
        this.emit('terrain', hero, null, { action: 'prismatic-light', cell: bolt.collisionPos, mapped: reveal.size }, hero.pos, bolt.collisionPos)
      }
      this.spend(hero, 1)
      return
    }
    if (wandType === WAND_OF_MAGIC_MISSILE_ID) {
      this.zapMagicMissile(item, bolt, charges)
      return
    }
    if (wandType === WAND_OF_TRANSFUSION_ID) {
      this.zapTransfusion(item, bolt, charges)
      return
    }
    if (wandType === 'item:wand-of-lightning') {
      this.zapLightning(item, wand, cell, charges)
      return
    }
    if (wandType === 'item:wand-of-blast-wave') {
      this.zapBlastWave(item, wand, cell, charges)
      return
    }
    if (wandType === 'item:wand-of-regrowth') {
      this.zapRegrowth(item, cell, charges)
      return
    }
    if (wandType === 'item:wand-of-corruption') {
      const level = this.wandCastLevel(item, charges)
      ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
      if (target) {
        // `WandOfCorruption.onZap`: resistance from EXP/type, HP ratio and the
        // enemy's harmful buffs, then corrupt or weaken accordingly.
        corruptionZapImpl.call(this, target as Mutable<MobState>, level)
      } else {
        this.emit('terrain', hero, null, { action: 'corruption-zap', cell: bolt.collisionPos }, hero.pos, bolt.collisionPos)
      }
      this.spend(hero, 1)
      return
    }
    if (wandType === WAND_OF_WARDING_ID) {
      this.zapWarding(item, cell, charges)
      return
    }
    if (wandType === WAND_OF_LIVING_EARTH_ID) {
      this.zapLivingEarth(item, bolt, charges)
      return
    }
    const level = this.wandCastLevel(item, charges)
    const min = wand.damageMinBase + wand.damagePerLevel * level
    const max = wand.damageMaxBase + wand.damageMaxPerLevel * level
    const amount = this.random.Int(min, max + 1)
    ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
    if (target) {
      this.emit('attack', hero, target, { hit: true, damage: amount, wand: true, wandLevel: level, typeId: wandType, cell: bolt.collisionPos }, hero.pos, target.pos)
      this.damage(target, amount, hero)
      if (target.hp > 0 && hero.subclass === 'warlock' && this.random.Int(2) === 0) { ;(this.w.hero as Mutable<HeroState>).soulMarkTargetId = target.id; this.emit('buff', hero, target, { action: 'soul-mark' }, hero.pos, target.pos) }
      if (target.hp > 0 && wandType === 'item:wand-of-fireblast') this.addBuff(target, 'burning', 8)
    } else {
      this.emit('terrain', hero, null, { action: 'zap', cell: bolt.collisionPos }, hero.pos, bolt.collisionPos)
    }
    this.spend(hero, 1)
  }

/**
 * `Wand.buffedLvl()` base: `super.buffedLvl()` reads `Wand.level()`, which adds
 * the curse-infusion term and the arcane-resin bonus. Upstream clears a stale
 * curse-infusion flag the first time an uncursed wand's level is read; that
 * also lowers maxCharges and clamps the current charge via `updateLevel()`.
 */
export function wandBaseLevelImpl(this: Engine, item: ItemState): number {
    const mutable = item as Mutable<ItemState>
    let curse = this.curseInfusionBonusOf(mutable)
    if (curse && !mutable.cursed) {
      for (const component of mutable.components) {
        if (component.typeId === 'content:curse-infusion') (component as Mutable<ComponentState>).data.bonus = false
      }
      curse = false
      const definition = this.dep.definitions.get(mutable.typeId) as ItemDefinition | undefined
      const level = wandLevel(mutable.level, this.wandResinBonusOf(mutable), false)
      const max = wandMaxCharges(definition?.wand?.initialCharges ?? 0, level)
      mutable.charges = Math.min(mutable.charges ?? 0, max)
    }
    // `Wand.buffedLvl` -> `Item.buffedLvl`: while the hero has Degrade and the
    // wand is carried, the cast level is reduced. `maxCharges` still uses
    // `Wand.level()` in `wandMaxChargesImpl`, exactly like `updateLevel()`.
    return itemBuffedLevel(this.w, mutable, wandLevel(mutable.level, this.wandResinBonusOf(mutable), curse))
  }

/**
   * `Wand.buffedLvl()` for the four wands in this batch: base level, Mage
   * Desperate Power while the wand holds exactly one charge, then
   * `WandOfMagicMissile.MagicCharge` if it is stronger. The charge/degradation/
   * WildMagic modifiers remain unported.
   */
export function wandCastLevelImpl(this: Engine, item: ItemState, charges: number): number {
    let level = this.wandBaseLevel(item)
    // Deviation: upstream gates Desperate Power and MagicCharge on `charger !=
    // null` (the Mage's staff). The Web casts wands directly from the pack, so
    // every cast wand plays the staff role here; see the MagicCharge notes.
    const desperate = pointsInTalent(this.w.hero.talents, 'desperate-power')
    if (charges === 1 && desperate > 0) level += desperate
    const magicCharge = this.magicChargeLevel()
    return magicCharge > level ? magicCharge : level
  }

export function magicChargeActorImpl(this: Engine): Mutable<ActorState> | undefined {
    return this.w.actors.find(actor => actor.active && actor.typeId === MAGIC_CHARGE_BUFF
      && actor.components[0]?.data.targetId === this.w.hero.id)
  }

export function magicChargeLevelImpl(this: Engine): number {
    const actor = this.magicChargeActor()
    return actor ? Math.max(0, Math.trunc(Number(actor.components[0]!.data.level ?? 0))) : 0
  }

/**
   * `WandOfMagicMissile.MagicCharge.setup` on a `Buff.prolong(..., 4f)`:
   * the existing timer is extended by the full duration, and the stored level
   * only rises. Returns whether this cast actually set `wandJustApplied`.
   */
export function applyMagicChargeImpl(this: Engine, level: number): boolean {
    const hero = this.w.hero
    const existing = this.magicChargeActor()
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      const current = Math.trunc(Number(data.level ?? 0))
      data.left = Number(data.left ?? 0) + MAGIC_CHARGE_DURATION
      const raised = current < level
      if (raised) data.level = level
      this.emit('buff', hero, null, { action: 'magic-charge', level: Math.max(current, level), left: Number(data.left), raised }, hero.pos, hero.pos)
      return raised
    }
    const id = this.w.scheduler.nextActorId++
    this.w.actors.push({
      id, typeId: MAGIC_CHARGE_BUFF, kind: 'buff', levelId: hero.levelId, time: this.w.scheduler.now, priority: -30, active: true,
      components: [{ typeId: MAGIC_CHARGE_COMPONENT, version: 1, data: { targetId: hero.id, left: MAGIC_CHARGE_DURATION, level } }],
    })
    hero.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', hero, null, { action: 'magic-charge', level, left: MAGIC_CHARGE_DURATION, raised: true }, hero.pos, hero.pos)
    return true
  }

/**
   * `Wand.wandUsed`'s MagicCharge block. The charge was already decremented,
   * so `buffedLvl()` is recomputed from the remaining charge count. A buff this
   * same cast applied is never cleared.
   */
export function consumeMagicChargeImpl(this: Engine, item: ItemState, remainingCharges: number, justApplied: boolean): void {
    if (justApplied) return
    const actor = this.magicChargeActor()
    if (!actor) return
    const buffLevel = Math.trunc(Number(actor.components[0]!.data.level ?? 0))
    const level = this.wandCastLevel(item, remainingCharges)
    if (buffLevel !== level || !(level > this.wandBaseLevel(item))) return
    actor.active = false
    const hero = this.w.hero
    hero.buffIds = hero.buffIds.filter(id => id !== actor.id)
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== actor.id)
    this.w.actors = this.w.actors.filter(entry => entry.id !== actor.id)
    this.emit('buff', hero, null, { action: 'magic-charge-detach' }, hero.pos, hero.pos)
  }

/** `wandUsed()` tail shared by this batch: one charge, MagicCharge, one turn. */
export function finishWandCastImpl(this: Engine, item: Mutable<ItemState>, charges: number, justAppliedMagicCharge: boolean): void {
    ;(item as Mutable<ItemState>).charges = charges - 1
    this.consumeMagicCharge(item, charges - 1, justAppliedMagicCharge)
    // `Wand.wandUsed` identification: one use decrements both meters; Scholars
    // Intuition +2 identifies on the first use.
    if (!item.levelKnown) {
      const component = item.components.find(entry => entry.typeId === 'content:wand-charger')
      if (component) {
        const available = Number(component.data.availableUsesToID ?? 0)
        if (available > 0) {
          const uses = Math.min(available, itemIdSpeedFactor(this.w.hero.talents, 'wand'))
          component.data.availableUsesToID = available - uses
          const left = Number(component.data.usesLeftToID ?? 10) - uses
          component.data.usesLeftToID = left
          if (left <= 0 || pointsInTalent(this.w.hero.talents, 'scholars-intuition') >= 2) {
            ;(item as Mutable<ItemState>).identified = true
            ;(item as Mutable<ItemState>).levelKnown = true
            ;(item as Mutable<ItemState>).cursedKnown = true
            this.emit('item', this.w.hero, null, { action: 'identify-by-use', itemId: item.id, typeId: item.typeId, kind: 'wand' }, this.w.hero.pos, this.w.hero.pos)
          }
        }
      }
    }
    this.spend(this.w.hero, 1)
  }

/**
   * `WandOfMagicMissile.onZap`: wandProc, `DamageWand.damageRoll`, then
   * `MagicCharge` when another carried wand is weaker (or the buff already
   * exists).
   */
export function zapMagicMissileImpl(this: Engine, item: Mutable<ItemState>, bolt: BallisticaResult, charges: number): void {
    const hero = this.w.hero
    const typeId = item.imbuedWand ?? item.typeId
    const definition = this.dep.definitions.get(typeId) as ItemDefinition | undefined
    const wand = definition?.wand
    if (!wand) throw new RuleError('unimplemented', 'Wand definition is missing')
    const level = this.wandCastLevel(item, charges)
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === bolt.collisionPos)
    if (!target) {
      this.pressCell(bolt.collisionPos)
      this.emit('terrain', hero, null, { action: 'magic-missile-miss', cell: bolt.collisionPos }, hero.pos, bolt.collisionPos)
      this.finishWandCast(item, charges, false)
      return
    }
    this.wandProcFor(target, item, 1)
    const amount = this.wandDamageRoll(wand, level)
    this.emit('attack', hero, target, { hit: true, damage: amount, wand: true, wandLevel: level, typeId, magicMissile: true, cell: bolt.collisionPos }, hero.pos, target.pos)
    this.damage(target, amount, hero, false, { sourceBuff: 'wand:magic-missile' })
    let justApplied = false
    if (this.magicChargeActor() || this.hasOtherLowerWand(item, level)) {
      justApplied = this.applyMagicCharge(this.wandCastLevel(item, charges))
    }
    this.finishWandCast(item, charges, justApplied)
  }

/** True when another carried wand has a lower `buffedLvl()` than this cast. */
export function hasOtherLowerWandImpl(this: Engine, item: ItemState, level: number): boolean {
    for (const raw of this.w.items) {
      if (raw.id === item.id) continue
      if (raw.location.kind !== 'inventory' && raw.location.kind !== 'equipped') continue
      if (raw.location.ownerId !== this.w.hero.id) continue
      const definition = this.dep.definitions.get(raw.typeId) as ItemDefinition | undefined
      if (!definition?.wand) continue
      if (raw.typeId === MAGES_STAFF_ID && raw.imbuedWand === undefined) continue
      if (this.wandCastLevel(raw as Mutable<ItemState>, raw.charges ?? 0) < level) return true
    }
    return false
  }

/** `Wand.Charger.gainCharge`: float partial charge, promote whole points, clamp at max. */
export function gainWandChargeImpl(this: Engine, item: Mutable<ItemState>, charge: number): void {
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const wand = definition?.wand
    if (!wand) return
    const max = this.wandMaxCharges(item, definition!)
    if ((item.charges ?? 0) >= max) return
    let partial = Math.fround(Number(item.components.find(component => component.typeId === 'content:wand-charger')?.data.partial ?? 0) + charge)
    let charges = item.charges ?? 0
    while (partial >= 1 && charges < max) { charges++; partial = Math.fround(partial - 1) }
    if (charges >= max) { charges = max; partial = 0 }
    item.charges = charges
    const charger = item.components.find(component => component.typeId === 'content:wand-charger') as Mutable<ComponentState> | undefined
    if (charger) charger.data.partial = partial
    this.emit('item', this.w.hero, null, { action: 'wand-gain-charge', itemId: item.id, charges, partial }, this.w.hero.pos, this.w.hero.pos)
  }

/**
   * `WandOfTransfusion.onZap`: ally/charmed targets are healed (then shielded)
   * at the cost of 5% max HP; other enemies get a self-shield and are charmed,
   * while undead take `damageRoll()`. A staff proc's free charge skips the
   * self-damage once.
   */
export function zapTransfusionImpl(this: Engine, item: Mutable<ItemState>, bolt: BallisticaResult, charges: number): void {
    const hero = this.w.hero
    const typeId = item.imbuedWand ?? item.typeId
    const definition = this.dep.definitions.get(typeId) as ItemDefinition | undefined
    const wand = definition?.wand
    if (!wand) throw new RuleError('unimplemented', 'Wand definition is missing')
    const level = this.wandCastLevel(item, charges)
    this.emit('terrain', hero, null, { action: 'transfusion-bolt', cell: bolt.collisionPos, dist: bolt.dist }, hero.pos, bolt.collisionPos)
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === bolt.collisionPos)
    if (target) {
      this.wandProcFor(target, item, 1)
      const properties = (this.dep.definitions.get(target.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
      if (target.alignment === 'ally' || this.hasBuff(target, 'buff:charm')) {
        const selfDamage = Math.round(hero.ht * Math.fround(0.05))
        let healing = selfDamage + 3 * level
        let shielding = (target.hp + healing) - target.ht
        if (shielding > 0) {
          healing -= shielding
          this.applyBarrier(target, shielding)
          this.emit('buff', target, hero, { action: 'transfusion-shield', shielding }, hero.pos, target.pos)
        } else {
          shielding = 0
        }
        target.hp += healing
        this.emit('heal', hero, target, { action: 'transfusion-heal', amount: healing, shielding, selfDamage }, hero.pos, target.pos)
        if (this.transfusionFreeCharge(item)) {
          this.setTransfusionFreeCharge(item, false)
          this.emit('item', hero, null, { action: 'transfusion-free-charge-used', itemId: item.id }, hero.pos, target.pos)
        } else {
          this.damage(hero, selfDamage, null, false, { sourceBuff: 'wand:transfusion' })
        }
      } else if (target.alignment === 'enemy' || this.isMimicTarget(target)) {
        const shielding = 5 + level
        this.applyBarrier(hero, shielding)
        this.emit('buff', hero, target, { action: 'transfusion-self-shield', shielding }, hero.pos, target.pos)
        if (!properties.includes('UNDEAD')) {
          // `WandOfTransfusion.onZap`: ally damage must not shorten the charm.
          this.addCharm(target, hero, Math.trunc(CHARM_DURATION / 2), { ignoreHeroAllies: true })
          this.emit('buff', hero, target, { action: 'transfusion-charm', duration: Math.trunc(CHARM_DURATION / 2) }, hero.pos, target.pos)
        } else {
          const amount = this.wandDamageRoll(wand, level)
          this.emit('attack', hero, target, { hit: true, damage: amount, wand: true, wandLevel: level, typeId, transfusion: true }, hero.pos, target.pos)
          this.damage(target, amount, hero, false, { sourceBuff: 'wand:transfusion' })
        }
      }
    }
    this.finishWandCast(item, charges, false)
  }

export function transfusionFreeChargeImpl(this: Engine, item: ItemState): boolean {
    return item.components.find(component => component.typeId === TRANSFUSION_FREE_COMPONENT)?.data.free === true
  }

export function setTransfusionFreeChargeImpl(this: Engine, item: Mutable<ItemState>, free: boolean): void {
    const components = item.components as Mutable<ComponentState>[]
    const existing = components.find(component => component.typeId === TRANSFUSION_FREE_COMPONENT)
    if (existing) existing.data.free = free
    else components.push({ typeId: TRANSFUSION_FREE_COMPONENT, version: 1, data: { free } })
  }

export function wardStateImpl(this: Engine, ward: MobState): WardState {
    const data = ward.components.find(component => component.typeId === WARD_COMPONENT)?.data
    if (!data) return { tier: 1, wandLevel: 1, totalZaps: 0 }
    return {
      tier: Math.max(1, Math.min(6, Math.trunc(Number(data.tier ?? 1)))),
      wandLevel: Math.trunc(Number(data.wandLevel ?? 1)),
      totalZaps: Math.max(0, Math.trunc(Number(data.totalZaps ?? 0))),
    }
  }

export function writeWardStateImpl(this: Engine, ward: Mutable<MobState>, state: WardState): void {
    const components = ward.components as Mutable<ComponentState>[]
    const data = { tier: state.tier, wandLevel: state.wandLevel, totalZaps: state.totalZaps }
    const existing = components.find(component => component.typeId === WARD_COMPONENT)
    if (existing) existing.data = data
    else components.push({ typeId: WARD_COMPONENT, version: 1, data })
  }

export function wardEnergyImpl(this: Engine): number {
    return this.w.mobs
      .filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.typeId === WARD_MOB_ID)
      .reduce((sum, ward) => sum + this.wardState(ward).tier, 0)
  }

export function maxWardEnergyImpl(this: Engine): number {
    let max = 0
    for (const raw of this.w.items) {
      if (raw.location.kind !== 'inventory' && raw.location.kind !== 'equipped') continue
      if (raw.location.ownerId !== this.w.hero.id) continue
      const typeId = raw.imbuedWand ?? raw.typeId
      if (typeId !== WAND_OF_WARDING_ID) continue
      max += 2 + raw.level
    }
    return max
  }

/**
   * `WandOfWarding.onZap`, after `tryToZap`'s ward-energy gate. The bolt uses
   * `STOP_TARGET` (in-FOV targets) so a ward can be placed behind a character.
   */
export function zapWardingImpl(this: Engine, item: Mutable<ItemState>, cell: Cell, charges: number): void {
    const hero = this.w.hero
    const map = this.map()
    const level = this.wandCastLevel(item, charges)
    const occupied = new Set(this.occupied())
    const bolt = ballistica(hero.pos, cell, BallisticaFlags.STOP_TARGET, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: candidate => occupied.has(candidate),
    })
    const wardAt = (target: Cell): Mutable<MobState> | undefined => this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === target)
    const energy = this.wardEnergy()
    const maxEnergy = this.maxWardEnergy()
    const wardAvailable = energy < maxEnergy
    // `WandOfWarding.tryToZap`: no charge is spent when the cap is reached.
    const aimed = wardAt(bolt.collisionPos)
    if (aimed && aimed.typeId === WARD_MOB_ID) {
      if (!wardAvailable && this.wardState(aimed).tier <= 3) throw new RuleError('invalid-target', 'No more ward energy: this ward cannot be upgraded')
    } else if (energy + 1 > maxEnergy) {
      throw new RuleError('invalid-target', 'No more ward energy')
    }

    let target = bolt.collisionPos
    let ch = wardAt(target)
    if (ch && ch.typeId !== WARD_MOB_ID) {
      if (bolt.dist > 1) target = bolt.path[bolt.dist - 1]!
      ch = wardAt(target)
      if (ch && ch.typeId !== WARD_MOB_ID) {
        this.pressCell(bolt.collisionPos)
        this.emit('terrain', hero, null, { action: 'warding-bad-location', cell: bolt.collisionPos }, hero.pos, bolt.collisionPos)
        this.finishWandCast(item, charges, false)
        return
      }
    }

    if (ch) {
      if (ch.typeId === WARD_MOB_ID) {
        if (wardAvailable) this.wardUpgrade(ch, level)
        else this.wardHeal(ch, level, 1)
      } else {
        this.pressCell(target)
        this.emit('terrain', hero, null, { action: 'warding-bad-location', cell: target }, hero.pos, target)
      }
    } else if (!map.passable[target]) {
      this.pressCell(target)
      this.emit('terrain', hero, null, { action: 'warding-bad-location', cell: target }, hero.pos, target)
    } else {
      this.spawnWard(target, level)
      this.pressCell(target)
    }
    this.finishWandCast(item, charges, false)
  }

export function spawnWardImpl(this: Engine, cell: Cell, wandLevel: number): void {
    const hero = this.w.hero
    const ward = clone(this.dep.createMob(WARD_MOB_ID, this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
    ward.alignment = 'ally'
    ward.summonerId = hero.id
    ward.hp = 1
    ward.ht = 1
    ward.ai = 'wandering'
    ward.target = null
    ward.enemyId = null
    ward.enemySeen = false
    ward.alerted = false
    this.writeWardState(ward, { tier: 1, wandLevel, totalZaps: 0 })
    // `GameScene.add(ward, 1f)`: added mobs wait until the next whole turn.
    ward.time = Math.ceil(this.w.scheduler.now + 1)
    this.w.mobs.push(ward); this.map().mobIds.push(ward.id); this.w.scheduler.actorOrder.push(ward.id)
    this.ascensionOnMobAdded(ward)
    this.emit('buff', hero, ward, { action: 'ward-spawn', tier: 1, wandLevel, hp: 1, ht: 1 }, hero.pos, cell)
  }

/**
   * `Ward.upgrade(wandLevel)`: HP/HT changes by the tier being upgraded FROM,
   * then tier and `viewDistance` rise by one (max 6). Tier 6 only heals.
   */
export function wardUpgradeImpl(this: Engine, ward: Mutable<MobState>, wandLevel: number): void {
    const state = this.wardState(ward)
    const next: { tier: number; wandLevel: number; totalZaps: number } = { ...state }
    if (next.wandLevel < wandLevel) next.wandLevel = wandLevel
    switch (next.tier) {
      case 3: ward.ht = 35; ward.hp = 15 + (5 - next.totalZaps) * 4; break
      case 4: ward.ht = 54; ward.hp += 19; break
      case 5: ward.ht = 84; ward.hp += 30; break
      case 6: this.wardHeal(ward, wandLevel, 1); break
      default: break
    }
    // `Actor.chars().contains(this) && tier >= 3`: `wardUpgrade` runs only on
    // the live ward actor. This deliberately fires from tier 3 upward, before
    // the tier increment; `Bestiary.setSeen` is idempotent.
    if (next.tier >= 3) {
      this.emit('buff', ward, null, { action: 'bestiary-seen', typeId: 'mob:ward-sentry', count: 0 }, ward.pos, ward.pos)
    }
    if (next.tier < 6) next.tier += 1
    this.writeWardState(ward, next)
    this.emit('buff', ward, null, { action: 'ward-upgrade', tier: next.tier, ht: ward.ht, hp: ward.hp }, ward.pos, ward.pos)
  }

/**
   * `Ward.wandHeal(wandLevel, healFactor)`: tiers 2-3 heal `totalZaps`, tiers
   * 4-6 heal HP. Only tier 3 consumes randomness (`IntRange(1,2)`).
   */
export function wardHealImpl(this: Engine, ward: Mutable<MobState>, wandLevel: number, healFactor: number): void {
    const state = this.wardState(ward)
    const next: { tier: number; wandLevel: number; totalZaps: number } = { ...state }
    if (next.wandLevel < wandLevel) next.wandLevel = wandLevel
    let heal: number
    switch (next.tier) {
      case 2: heal = Math.round(1 * healFactor); break
      case 3: heal = Math.round(this.random.IntRange(1, 2) * healFactor); break
      case 4: heal = Math.round(9 * healFactor); break
      case 5: heal = Math.round(12 * healFactor); break
      case 6: heal = Math.round(16 * healFactor); break
      default: return
    }
    if (next.tier <= 3) next.totalZaps = Math.max(0, next.totalZaps - heal)
    else ward.hp = Math.min(ward.ht, ward.hp + heal)
    this.writeWardState(ward, next)
    this.emit('heal', ward, null, { action: 'ward-heal', amount: heal, tier: next.tier, hp: ward.hp, ht: ward.ht }, ward.pos, ward.pos)
  }

/** `WandOfLivingEarth.RockArmor` actor on the hero, if present. */
export function rockArmorActorImpl(this: Engine): Mutable<ActorState> | undefined {
    return this.w.actors.find(actor => actor.active && actor.typeId === ROCK_ARMOR_BUFF
      && actor.components[0]?.data.targetId === this.w.hero.id)
  }

export function rockArmorStateImpl(this: Engine): { wandLevel: number; armor: number; powerOfManyTurns: number } | null {
    const actor = this.rockArmorActor()
    if (!actor) return null
    const data = actor.components[0]!.data
    return {
      wandLevel: Math.max(0, Math.trunc(Number(data.wandLevel ?? 0))),
      armor: Math.max(0, Math.trunc(Number(data.armor ?? 0))),
      powerOfManyTurns: Number(data.powerOfManyTurns ?? 0),
    }
  }

export function writeRockArmorImpl(this: Engine, state: { wandLevel: number; armor: number; powerOfManyTurns: number }): void {
    const actor = this.rockArmorActor()
    const data = { targetId: this.w.hero.id, wandLevel: state.wandLevel, armor: state.armor, powerOfManyTurns: state.powerOfManyTurns }
    if (actor) actor.components[0]!.data = data
    else {
      const id = this.w.scheduler.nextActorId++
      this.w.actors.push({
        id, typeId: ROCK_ARMOR_BUFF, kind: 'buff', levelId: this.w.hero.levelId, time: this.w.scheduler.now, priority: -30, active: true,
        components: [{ typeId: ROCK_ARMOR_COMPONENT, version: 1, data }],
      })
      this.w.hero.buffIds.push(id)
      this.w.scheduler.actorOrder.push(id)
    }
    this.emit('buff', this.w.hero, null, { action: 'rock-armor', armor: state.armor, wandLevel: state.wandLevel }, this.w.hero.pos, this.w.hero.pos)
  }

/** `RockArmor.addArmor`: level is a max, armor adds and caps at 2 * armorToGuardian. */
export function addRockArmorImpl(this: Engine, wandLevel: number, toAdd: number): { wandLevel: number; armor: number } {
    const current = this.rockArmorState() ?? { wandLevel: 0, armor: 0, powerOfManyTurns: 0 }
    const level = Math.max(current.wandLevel, wandLevel)
    const cap = 2 * (8 + level * 4)
    const armor = Math.min(current.armor + toAdd, cap)
    this.writeRockArmor({ ...current, wandLevel: level, armor })
    return { wandLevel: level, armor }
  }

export function armorToGuardianImpl(this: Engine, wandLevel: number): number {
    return 8 + wandLevel * 4
  }

export function detachRockArmorImpl(this: Engine): void {
    const actor = this.rockArmorActor()
    if (!actor) return
    actor.active = false
    this.w.hero.buffIds = this.w.hero.buffIds.filter(id => id !== actor.id)
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== actor.id)
    this.w.actors = this.w.actors.filter(entry => entry.id !== actor.id)
    this.emit('buff', this.w.hero, null, { action: 'rock-armor-detach' }, this.w.hero.pos, this.w.hero.pos)
  }

/** `RockArmor.absorb(damage)`: blocks ceil(damage/2) while armor lasts. */
export function earthGuardianStateImpl(this: Engine, guardian: MobState): EarthGuardianState {
    const data = guardian.components.find(component => component.typeId === EARTH_GUARDIAN_COMPONENT)?.data
    return {
      wandLevel: Math.trunc(Number(data?.wandLevel ?? -1)),
      defenseSkill: Math.max(0, Math.trunc(Number(data?.defenseSkill ?? 0))),
    }
  }

export function writeEarthGuardianStateImpl(this: Engine, guardian: Mutable<MobState>, state: EarthGuardianState): void {
    const components = guardian.components as Mutable<ComponentState>[]
    const data = { wandLevel: state.wandLevel, defenseSkill: state.defenseSkill }
    const existing = components.find(component => component.typeId === EARTH_GUARDIAN_COMPONENT)
    if (existing) existing.data = data
    else components.push({ typeId: EARTH_GUARDIAN_COMPONENT, version: 1, data })
  }

/** `EarthGuardian.setInfo(hero, wandLevel, healthToAdd)`. */
export function setEarthGuardianInfoImpl(this: Engine, guardian: Mutable<MobState>, wandLevel: number, healthToAdd: number): void {
    const state = this.earthGuardianState(guardian)
    const next = { ...state }
    if (wandLevel > next.wandLevel) {
      next.wandLevel = wandLevel
      guardian.ht = 16 + 8 * wandLevel
    }
    guardian.hp = Math.min(guardian.ht, guardian.hp + healthToAdd)
    next.defenseSkill = Math.trunc((this.w.hero.level + 4) / 2)
    this.writeEarthGuardianState(guardian, next)
    this.emit('heal', guardian, this.w.hero, { action: 'earth-guardian-set-info', amount: healthToAdd, hp: guardian.hp, ht: guardian.ht }, guardian.pos, this.w.hero.pos)
  }

export function spawnEarthGuardianImpl(this: Engine, cell: Cell, wandLevel: number, healthToAdd: number, powerOfManyTurns = 0): Mutable<MobState> {
    const hero = this.w.hero
    const guardian = clone(this.dep.createMob(EARTH_GUARDIAN_MOB_ID, this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
    guardian.alignment = 'ally'
    guardian.summonerId = hero.id
    guardian.ai = 'hunting'
    guardian.priority = EARTH_GUARDIAN_PRIORITY
    guardian.hp = 0
    guardian.ht = 0
    this.writeEarthGuardianState(guardian, { wandLevel: -1, defenseSkill: 0 })
    this.setEarthGuardianInfo(guardian, wandLevel, healthToAdd)
    // `GameScene.add(guardian, 1f)`: added mobs wait until the next whole turn.
    guardian.time = Math.ceil(this.w.scheduler.now + 1)
    this.w.mobs.push(guardian); this.map().mobIds.push(guardian.id); this.w.scheduler.actorOrder.push(guardian.id)
    if (powerOfManyTurns > 0) this.attachClericBuff(guardian, 'buff:power-buff', 'prolong', powerOfManyTurns)
    this.ascensionOnMobAdded(guardian)
    this.emit('buff', hero, guardian, { action: 'earth-guardian-spawn', wandLevel, hp: guardian.hp, ht: guardian.ht, cell }, hero.pos, cell)
    return guardian
  }

export function firstEarthGuardianImpl(this: Engine): Mutable<MobState> | undefined {
    return this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.typeId === EARTH_GUARDIAN_MOB_ID) as Mutable<MobState> | undefined
  }

export function guardianAggroImpl(this: Engine, guardian: Mutable<MobState>, target: CharState): void {
    if (target.kind !== 'mob') return
    const mob = target as Mutable<MobState>
    if (mob.typeId === 'mob:gnoll-trickster' && mob.fieldOfView.length === this.map().terrain.length && !mob.fieldOfView[guardian.pos]) return
    mob.enemyId = guardian.id
    mob.enemySeen = true
    mob.target = guardian.pos
    if (mob.ai !== 'passive') mob.ai = 'hunting'
    this.emit('buff', mob, guardian, { action: 'notice' }, mob.pos, guardian.pos)
  }

/**
   * `WandOfLivingEarth.onZap`: damage the collision character and route the
   * rolled damage into RockArmor or the existing guardian; a charged RockArmor
   * becomes a guardian when shot at a location or enemy.
   */
export function zapLivingEarthImpl(this: Engine, item: Mutable<ItemState>, bolt: BallisticaResult, charges: number): void {
    const hero = this.w.hero
    const map = this.map()
    const typeId = item.imbuedWand ?? item.typeId
    const definition = this.dep.definitions.get(typeId) as ItemDefinition | undefined
    const wand = definition?.wand
    if (!wand) throw new RuleError('unimplemented', 'Wand definition is missing')
    const level = this.wandCastLevel(item, charges)
    const damage = this.wandDamageRoll(wand, level)
    let armorToAdd = damage
    let guardian = this.firstEarthGuardian()
    const ch = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === bolt.collisionPos)
    let rockArmor = this.rockArmorState()
    if ((!guardian || ch !== guardian) && (!ch || ch.alignment === 'ally' || (ch.alignment === 'neutral' && !this.isMimicTarget(ch)))) {
      armorToAdd = 0
    } else {
      if (!rockArmor && !guardian) {
        this.writeRockArmor({ wandLevel: 0, armor: 0, powerOfManyTurns: 0 })
        rockArmor = this.rockArmorState()
      }
      if (rockArmor) {
        this.addRockArmor(level, armorToAdd)
        rockArmor = this.rockArmorState()
      }
    }

    if (guardian && guardian === ch) {
      this.setEarthGuardianInfo(guardian, level, armorToAdd)
      this.wandProcFor(guardian, item, 1)
      this.emit('buff', guardian, hero, { action: 'earth-guardian-attract', armor: armorToAdd }, guardian.pos, hero.pos)
    } else if (!guardian && rockArmor && rockArmor.armor >= this.armorToGuardian(rockArmor.wandLevel)) {
      const armor = rockArmor.armor
      if (ch) {
        this.wandProcFor(ch, item, 1)
        this.emit('attack', hero, ch, { hit: true, damage, wand: true, wandLevel: level, typeId, livingEarth: true }, hero.pos, ch.pos)
        this.damage(ch, damage, hero, false, { sourceBuff: 'wand:living-earth' })
        let closest = -1
        for (const offset of neighbours9(map.width)) {
          const cell = bolt.collisionPos + offset
          if (cell < 0 || cell >= map.passable.length) continue
          if (!map.passable[cell] || this.occupied().includes(cell)) continue
          if (closest === -1 || trueDistance(map.width, cell, hero.pos) < trueDistance(map.width, closest, hero.pos)) closest = cell
        }
        if (closest === -1) {
          this.finishWandCast(item, charges, false)
          return
        }
        guardian = this.spawnEarthGuardian(closest, level, armor, rockArmor?.powerOfManyTurns ?? 0)
        if (ch.alignment === 'enemy' || this.hasBuff(ch, 'buff:amok')) this.guardianAggro(guardian, ch)
      } else {
        guardian = this.spawnEarthGuardian(bolt.collisionPos, level, armor, rockArmor?.powerOfManyTurns ?? 0)
      }
      this.detachRockArmor()
      this.emit('buff', guardian, hero, { action: 'earth-guardian-attract', armor }, guardian.pos, hero.pos)
    } else if (ch) {
      this.wandProcFor(ch, item, 1)
      this.emit('attack', hero, ch, { hit: true, damage, wand: true, wandLevel: level, typeId, livingEarth: true }, hero.pos, ch.pos)
      this.damage(ch, damage, hero, false, { sourceBuff: 'wand:living-earth' })
      if (guardian) {
        this.setEarthGuardianInfo(guardian, level, armorToAdd)
        if (ch.alignment === 'enemy' || this.hasBuff(ch, 'buff:amok')) this.guardianAggro(guardian, ch)
      }
    } else {
      this.pressCell(bolt.collisionPos)
      this.emit('terrain', hero, null, { action: 'living-earth-zap', cell: bolt.collisionPos }, hero.pos, bolt.collisionPos)
    }
    this.finishWandCast(item, charges, false)
  }

/** `Ward`'s ally target selection: hostile mobs in its own FOV, not PASSIVE. */
export function wardEnemyImpl(this: Engine, ward: Mutable<MobState>, viewDistance: number): Mutable<MobState> | null {
    const fov = this.smokeBlockedFov(ward.pos, viewDistance)
    ward.fieldOfView = [...fov]
    const candidates = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId
      && mob.alignment === 'enemy' && mob.invisible <= 0 && fov[mob.pos] && mob.ai !== 'passive')
    if (candidates.length === 0) return null
    const attackable = (mob: Mutable<MobState>): boolean => this.magicBoltHits(ward.pos, mob.pos)
    let best: Mutable<MobState> | null = null
    let bestDistance = Number.POSITIVE_INFINITY
    for (const mob of candidates) {
      const distance = this.distance(ward.pos, mob.pos)
      if (!best) { best = mob; bestDistance = distance; continue }
      if (attackable(best) && !attackable(mob)) continue
      if ((attackable(mob) && !attackable(best)) || distance < bestDistance) { best = mob; bestDistance = distance }
    }
    return best
  }

/** `Ward` is an immovable ally turret; it notices then zaps through a magic bolt. */
export function wardTurnImpl(this: Engine, ward: Mutable<MobState>): void {
    const state = this.wardState(ward)
    const viewDistance = 3 + state.tier
    // `Mob.act`: `alerted` only means "just alerted" for the current action.
    const justAlerted = ward.alerted
    ward.alerted = false
    const enemy = this.wardEnemy(ward, viewDistance)
    if (ward.ai === 'wandering') {
      const detection = enemy ? Math.fround(1 / Math.fround(this.distance(ward.pos, enemy.pos) / 2)) : 0
      if (enemy && (justAlerted || this.random.Float() < detection)) {
        ward.ai = 'hunting'
        ward.enemyId = enemy.id
        ward.enemySeen = true
        ward.alerted = true
        ward.target = enemy.pos
        this.emit('buff', ward, enemy, { action: 'notice' }, ward.pos, enemy.pos)
      } else {
        ward.enemySeen = false
        this.spend(ward, 1)
        return
      }
    }
    if (ward.ai !== 'hunting') { this.spend(ward, 1); return }
    const current = ward.enemyId !== null ? this.w.mobs.find(mob => mob.id === ward.enemyId && mob.active && mob.hp > 0) : undefined
    const inFov = !!current && !!ward.fieldOfView[current.pos] && current.invisible <= 0 && this.distance(ward.pos, current.pos) <= viewDistance
    ward.enemySeen = inFov
    if (current && inFov) {
      ward.target = current.pos
      if (this.magicBoltHits(ward.pos, current.pos)) {
        this.wardZap(ward, current, state)
        this.spend(ward, 1)
        return
      }
    }
    if (!current || !inFov) {
      ward.ai = 'wandering'
      ward.enemyId = null
      ward.target = null
    }
    this.spend(ward, 1)
  }

/** `Ward.zap()`: always hits, then tier-based self-damage or death. */
export function wardZapImpl(this: Engine, ward: Mutable<MobState>, enemy: Mutable<MobState>, state: WardState): void {
    const damage = thirteenLeafCloverHeroDamageIntRange(
      this.random,
      2 + state.wandLevel,
      8 + 4 * state.wandLevel,
      this.trinketLevel(TRINKET_IDS.thirteenLeafClover),
    )
    this.emit('attack', ward, enemy, { hit: true, damage, ranged: true, zap: true, ward: true, tier: state.tier }, ward.pos, enemy.pos)
    this.damage(enemy, damage, ward, false, { sourceBuff: 'wand:warding' })
    if (enemy.active && enemy.hp > 0) this.wandProcLevel(enemy, state.wandLevel, 1)
    const next = { ...state, totalZaps: state.totalZaps + 1 }
    if (next.tier <= 3) {
      this.writeWardState(ward, next)
      if (next.totalZaps >= 2 * next.tier - 1) this.die(ward)
    } else {
      this.writeWardState(ward, next)
      this.damage(ward, next.tier === 4 ? 5 : next.tier === 5 ? 6 : 7, ward)
    }
  }

/**
   * `DamageWand.damageRoll` for the two wands owned here.
   *
   * `Hero.heroDamageIntRange` consumes the ThirteenLeafClover chance Float
   * first, then either the altered roll or `Random.NormalIntRange`. `WandEmpower.dmgBoost` is added to the roll and
   * consumed before any per-target Lightning/BlastWave multiplier.
   */
export function wandDamageRollImpl(this: Engine, wand: NonNullable<ItemDefinition['wand']>, level: number): number {
    let damage = thirteenLeafCloverHeroDamageIntRange(
      this.random,
      wand.damageMinBase + wand.damagePerLevel * level,
      wand.damageMaxBase + wand.damageMaxPerLevel * level,
      this.trinketLevel(TRINKET_IDS.thirteenLeafClover),
    )
    const uses = this.w.hero.wandEmpowerUses ?? 0
    if (uses > 0) {
      const bonus = this.w.hero.wandEmpowerBonus ?? 0
      damage += bonus
      ;(this.w.hero as Mutable<HeroState>).wandEmpowerUses = uses - 1
      if (uses - 1 <= 0) delete (this.w.hero as Mutable<HeroState>).wandEmpowerBonus
      this.emit('buff', this.w.hero, null, { action: 'wand-empower', bonus, left: uses - 1 }, this.w.hero.pos, this.w.hero.pos)
    }
    return damage
  }

/** `Char.isAlive()` for the ported actor model. */
export function charAliveImpl(this: Engine, actor: CharState): boolean {
    return actor.active && actor.hp > 0
  }

/** `Char.flying`, including the port's separate Levitation timer on the hero. */
export function charFlyingImpl(this: Engine, actor: CharState): boolean {
    if (actor.flying) return true
    return actor.kind === 'hero' && ((actor as HeroState).levitating ?? 0) > 0
  }

/** `Level.avoid`: every Terrain with the AVOID flag (chasm, trap, well). */
export function levelAvoidImpl(this: Engine): boolean[] {
    return this.map().terrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.AVOID) !== 0)
  }

/**
   * `WandOfLightning.fx` + `onZap`.
   *
   * The lightning `arc` recursion walks `PathFinder.buildDistanceMap` through
   * non-solid cells with radius 1, or 2 from water, plus 1 while the caster has
   * `LightningCharge`. Only the hero is exempt beyond distance 1. Damage is
   * `damageRoll * (0.4 + 0.6/targets)`, forced to full while the collision cell
   * is water, and the caster takes half of its own roll.
   */
export function zapLightningImpl(this: Engine, item: Mutable<ItemState>, wand: NonNullable<ItemDefinition['wand']>, cell: Cell, charges: number): void {
    const hero = this.w.hero
    const map = this.map()
    const level = this.wandCastLevel(item, charges)
    const occupied = new Set(this.occupied())
    // `Wand.collisionProperties` for a non-cursed lightning wand is MAGIC_BOLT.
    const bolt = ballistica(hero.pos, cell, BallisticaFlags.MAGIC_BOLT, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: this.levelAvoid(),
      hasChar: candidate => occupied.has(candidate),
    })
    const collision = bolt.collisionPos
    const affected: Mutable<CharState>[] = []
    const arcs: { readonly from: number; readonly to: number }[] = []
    const heroCharged = this.hasBuff(hero, 'buff:lightning-charge')
    const center = this.charAtCell(collision)
    if (center) {
      affected.push(center)
      arcs.push({ from: hero.pos, to: center.pos })
      this.lightningArc(center, affected, arcs, heroCharged)
    } else {
      arcs.push({ from: hero.pos, to: collision })
    }

    // `for (Char ch : affected.toArray(...))` removals: allies off the collision
    // cell and any LightningCharge holder never take lightning damage.
    const kept = affected.filter(target => {
      if (target.id !== hero.id && target.alignment === hero.alignment && target.pos !== collision) return false
      if (this.hasBuff(target, 'buff:lightning-charge')) return false
      return true
    })

    const multiplier = map.water[collision]
      ? 1
      : Math.fround(0.4 + Math.fround(0.6 / Math.max(1, kept.length)))
    const targets: number[] = []
    for (const target of kept) {
      this.wandProcFor(target, item, 1)
      const roll = this.wandDamageRoll(wand, level)
      const self = target.id === hero.id
      const amount = self && this.charAlive(target)
        ? Math.round(Math.fround(roll * Math.fround(multiplier * 0.5)))
        : Math.round(Math.fround(roll * multiplier))
      this.emit('attack', hero, target, {
        hit: true, damage: amount, wand: true, wandLevel: level, typeId: item.typeId,
        lightning: true, self, multiplier, cell: collision,
      }, hero.pos, target.pos)
      this.damage(target, amount, hero, false, { skipWandEmpower: true, sourceBuff: 'wand:lightning' })
      targets.push(target.id)
    }

    ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
    this.emit('terrain', hero, null, {
      action: 'lightning-zap', cell: collision, targets, arcs, multiplier,
      // `WandOfLightning`: `if (ch == Dungeon.hero) PixelScene.shake(2, 0.3f)`
      // inside the per-target loop, so the hero being hit shakes once.
      ...(kept.some(target => target.id === hero.id) ? { shake: SHAKE_LIGHTNING } : {}),
    }, hero.pos, collision)
    this.spend(hero, 1)
  }

/**
   * `WandOfLightning.arc(ch)`: distance 1, 2 when `ch` stands in water, +1
   * while the caster has LightningCharge; non-solid cells only. Every character
   * except the hero beyond distance 1 is added once and arcs recursively.
   */
export function lightningArcImpl(this: Engine, origin: Mutable<CharState>, affected: Mutable<CharState>[], arcs: { readonly from: number; readonly to: number }[], heroCharged: boolean): void {
    const map = this.map()
    let radius = map.water[origin.pos] ? 2 : 1
    if (heroCharged) radius++
    const passable = map.solid.map(solid => !solid)
    const distances = distanceMap(map.width, map.height, origin.pos, passable, radius)
    const hitThisArc: Mutable<CharState>[] = []
    // Upstream iterates `PathFinder.distance` in map-cell order.
    for (let cell = 0; cell < distances.length; cell++) {
      const distance = distances[cell]!
      if (distance === UNREACHABLE) continue
      const target = this.charAtCell(cell)
      if (!target) continue
      if (target.id === this.w.hero.id && distance > 1) continue
      if (!affected.some(entry => entry.id === target.id)) hitThisArc.push(target)
    }
    affected.push(...hitThisArc)
    for (const hit of hitThisArc) {
      arcs.push({ from: origin.pos, to: hit.pos })
      this.lightningArc(hit, affected, arcs, heroCharged)
    }
  }

/**
   * `WandOfBlastWave.onZap` + `throwChar`.
   *
   * Order is exact: BlastWave FX (visual), hard press of all NEIGHBOURS9 except
   * Tengu dart traps, damage/wandProc of the NEIGHBOURS8 ring (allies excluded)
   * and the centre (always damaged), then the queued `Pushing` moves. Each move
   * is planned from the pre-push positions, cancels if the destination became
   * occupied, deals `NormalIntRange(dist, 2*dist)` on a wall/char collision and
   * paralyses. `closeDoors` is false for this wand, but the destination press
   * still opens doors; pits kill mobs and drop the hero.
   */
export function zapBlastWaveImpl(this: Engine, item: Mutable<ItemState>, wand: NonNullable<ItemDefinition['wand']>, cell: Cell, charges: number): void {
    const hero = this.w.hero
    const map = this.map()
    const level = this.wandCastLevel(item, charges)
    const occupied = () => new Set(this.occupied())
    const world = () => ({
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: this.levelAvoid(),
      hasChar: (candidate: number) => occupied().has(candidate),
    })
    // `WandOfBlastWave.collisionProperties = projectile`: the centre is the
    // aimed cell unless a character or solid terrain is hit first.
    const projectile = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, world())
    const center = projectile.collisionPos
    // `WandOfBlastWave.onZap` (`:74`) plays BLAST before the blast presses the
    // 3x3 and throws characters; the sample is unconditional (no FOV check).
    this.emit('terrain', hero, null, { action: 'blast-wave-zap', cell: center }, hero.pos, center)

    // Press the whole 3x3 first. `Dungeon.level.traps.get(c)` is checked even
    // for a disarmed TenguDartTrap, so the type check ignores `active`.
    for (const offset of neighbours9(map.width)) {
      const target = center + offset
      if (!this.validCell(target)) continue
      if (this.trapTypeAt(target) === 'trap:tengu-dart') continue
      this.pressCell(target, true)
    }
    // A pressed PitfallTrap can drop the hero immediately in this port. Do not
    // apply old-floor throw geometry after the floor has changed.
    if (this.w.currentLevelId !== map.id) {
      ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
      this.spend(hero, 1)
      return
    }

    // `openSpace` is derived from the post-press solid flags, matching
    // Level.updateOpenSpace before any Pushing resolves.
    const openSpace = blastWaveOpenSpace(map.width, map.height, map.solid)
    const pending: {
      readonly character: Mutable<CharState>
      readonly from: number
      readonly destination: number
      readonly distance: number
      readonly collided: boolean
      readonly collideDmg: boolean
      readonly closeDoors: boolean
      readonly deathCause?: string
    }[] = []
    const queueThrow = (character: Mutable<CharState>, trajectory: { readonly dist: number; readonly path: readonly number[] }, power: number, closeDoors: boolean): void => {
      const properties = this.charProperties(character)
      const plan = throwCharPlan({
        dist: trajectory.dist,
        occupiedAt: index => {
          const target = trajectory.path[index]
          return target !== undefined && target !== character.pos && this.charAtCell(target) !== null
        },
        openSpaceAt: index => {
          const target = trajectory.path[index]
          return target !== undefined && openSpace[target] === true
        },
      }, {
        power,
        boss: properties.includes('BOSS'),
        rooted: character.rooted,
        immovable: properties.includes('IMMOVABLE'),
        large: properties.includes('LARGE'),
      })
      if (!plan.moved) return
      const destination = trajectory.path[plan.distance]
      if (destination === undefined) return
      pending.push({
        character, from: character.pos, destination, distance: plan.distance,
        collided: plan.collided, collideDmg: true, closeDoors,
        // `WandOfBlastWave` is the damage source of its own knockback, so a
        // collision death is the hero's own magic.
        deathCause: 'wand:blast-wave',
      })
    }

    // `PathFinder.NEIGHBOURS8`: allies are proc'd but not damaged; the ring is
    // always thrown when its condition holds.
    for (const offset of neighbours8(map.width)) {
      const target = center + offset
      if (!this.validCell(target)) continue
      const ch = this.charAtCell(target)
      if (!ch) continue
      this.wandProcFor(ch, item, 1)
      if (ch.alignment !== 'ally') {
        const amount = this.wandDamageRoll(wand, level)
        this.emit('attack', hero, ch, {
          hit: true, damage: amount, wand: true, wandLevel: level, typeId: item.typeId, blast: true, cell: center,
        }, hero.pos, ch.pos)
        this.damage(ch, amount, hero, false, { skipWandEmpower: true, sourceBuff: 'wand:blast-wave' })
      }
      if ((this.charAlive(ch) || this.charFlying(ch) || !map.pit[ch.pos]) && ch.pos === target) {
        const trajectory = ballistica(ch.pos, ch.pos + offset, BallisticaFlags.MAGIC_BOLT, world())
        queueThrow(ch, trajectory, Math.round(Math.fround(1.5 + Math.fround(level / 2))), false)
      }
    }

    // Centre character: wandProc + unconditional damage (allies included), then
    // the forward throw uses the ray direction after the collision cell.
    const centerChar = this.charAtCell(center)
    if (centerChar) {
      this.wandProcFor(centerChar, item, 1)
      const amount = this.wandDamageRoll(wand, level)
      this.emit('attack', hero, centerChar, {
        hit: true, damage: amount, wand: true, wandLevel: level, typeId: item.typeId, blast: true, cell: center,
      }, hero.pos, centerChar.pos)
      this.damage(centerChar, amount, hero, false, { skipWandEmpower: true, sourceBuff: 'wand:blast-wave' })
      const next = projectile.path[projectile.dist + 1]
      if ((this.charAlive(centerChar) || this.charFlying(centerChar) || !map.pit[centerChar.pos])
        && next !== undefined && centerChar.pos === center) {
        const trajectory = ballistica(centerChar.pos, next, BallisticaFlags.MAGIC_BOLT, world())
        queueThrow(centerChar, trajectory, level + 3, false)
      }
    }

    for (const push of pending) {
      if (this.w.currentLevelId !== map.id) break
      this.resolveBlastPush(push)
    }

    ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
    this.emit('terrain', hero, null, {
      action: 'blast-wave', cell: center, ring: [...neighbours8(map.width).map(offset => center + offset)],
    }, hero.pos, center)
    this.spend(hero, 1)
  }

/** The post-`Pushing` half of `WandOfBlastWave.throwChar` for one queued push. */
export function resolveBlastPushImpl(this: Engine, push: {
    readonly character: Mutable<CharState>
    readonly from: number
    readonly destination: number
    readonly distance: number
    readonly collided: boolean
    readonly collideDmg: boolean
    readonly closeDoors: boolean
    readonly deathCause?: string
  }): void {
    const { character, destination } = push
    const map = this.map()
    // Pushing callback guard: abort if anything moved either endpoint first.
    if (character.pos !== push.from) return
    if (destination !== character.pos && this.charAtCell(destination) !== null) return
    const from = character.pos
    character.previousPos = from
    character.pos = destination
    this.emit('move', character, null, { action: 'blast-knockback', distance: push.distance, collided: push.collided }, from, destination)
    if (push.collided && push.collideDmg && this.charAlive(character)) {
      const amount = this.random.NormalIntRange(push.distance, 2 * push.distance)
      this.emit('damage', null, character, { action: 'knockback-collision', damage: amount, distance: push.distance }, from, destination)
      // `WandOfBlastWave.Knockback` is in `Char.NO_ARMOR_PHYSICAL_SOURCES`, so the
      // real damage event carries the armour-piercing fact for its icon.
      this.damage(character, amount, null, false, {
        noBlock: true,
        ...(push.deathCause === undefined ? {} : { sourceBuff: push.deathCause }),
      })
      const properties = this.charProperties(character)
      if (this.charAlive(character) && !properties.includes('STATIC')) {
        // Upstream `Paralysis.prolong(1 + finalDist/2f)`. The port stores one
        // remaining-turn counter instead of a FlavourBuff cooldown.
        const turns = Math.max(1, Math.round(1 + push.distance / 2))
        character.paralysed = Math.max(character.paralysed, turns)
        this.emit('buff', character, null, { action: 'paralysis', turns: character.paralysed }, character.pos, character.pos)
      }
    }
    if (push.closeDoors && map.terrain[from] === Terrain.OPEN_DOOR
      && !this.occupied().includes(from) && !map.heaps.some(heap => heap.cell === from)) {
      this.setTerrain(from, Terrain.DOOR)
    }
    this.occupyPushedChar(character)
    if (character.kind === 'hero') this.refreshVision()
  }

/**
   * `Level.occupyCell` for a character relocated by `Pushing`: web clear, pit
   * fall (mob death / hero fall), then the cell press. Flying characters only
   * trigger a door.
   */
export function occupyPushedCharImpl(this: Engine, character: Mutable<CharState>): void {
    const map = this.map()
    if (this.charFlying(character)) {
      if (map.terrain[character.pos] === Terrain.DOOR) this.enterDoor(character.pos)
      return
    }
    this.clearWeb(character.pos)
    if (map.pit[character.pos]) {
      if (character.kind === 'hero') {
        if (this.charAlive(character)) {
          this.emit('log', null, character, { action: 'knockback-pit', cell: character.pos }, character.pos, character.pos)
          this.heroLandAfterFall(character.pos)
        }
      } else if (this.charAlive(character)) {
        this.emit('log', null, character, { action: 'knockback-pit', cell: character.pos }, character.pos, character.pos)
        this.die(character, { cause: 'chasm' })
      }
      return
    }
    this.pressCell(character.pos, character.kind === 'hero' || (character.kind === 'mob' && character.typeId === 'mob:sheep'))
  }

/** `Dungeon.level.traps.get(cell)` type id, including disarmed traps. */
export function trapTypeAtImpl(this: Engine, cell: Cell): string | null {
    const component = (this.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
    const traps = component && Array.isArray(component.data.traps) ? component.data.traps as readonly JsonObject[] : []
    const trap = traps.find(entry => Number(entry.cell) === cell)
    return trap ? String(trap.typeId) : null
  }

/**
   * `WandOfCorrosion.onZap`:
   *  1. `Blob.seed(collisionPos, 50 + 10*buffedLvl, CorrosiveGas)` then
   *     `setStrength(2 + buffedLvl, WandOfCorrosion.class)` and `GameScene.add`;
   *  2. `wandProc(ch, chargesPerCast())` for every one of the 9 neighbours;
   *  3. `Level.pressCell(collisionPos)` when nothing stands there.
   *
   * The bolt uses `collisionProperties = STOP_TARGET | STOP_SOLID` (not
   * MAGIC_BOLT): it passes through characters and collides on the aimed cell or
   * the first solid cell. `Wand.wandUsed` then spends exactly one charge.
   */
export function zapCorrosionImpl(this: Engine, item: Mutable<ItemState>, target: Cell, charges: number): void {
    const hero = this.w.hero
    const map = this.map()
    const level = this.wandCastLevel(item, charges)
    const occupied = new Set(this.occupied())
    const bolt = ballistica(hero.pos, target, BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: cell => occupied.has(cell),
    })
    const cell = bolt.collisionPos
    const volume = 50 + 10 * level
    const strength = 2 + level
    // CorrosiveGas has no turn budget: the blob survives until its volume
    // decays to zero. `turns` is inert for volume gases (see engine-fire).
    this.addHazard('corrosive-gas', [cell], 99, [volume], strength, 'wand:corrosion')
    const hit: number[] = []
    // `PathFinder.NEIGHBOURS9` includes the collision cell itself (offset 0).
    for (const offset of neighbours9(map.width)) {
      const ch = this.charAtCell(cell + offset)
      if (!ch) continue
      this.wandProcFor(ch, item, 1)
      hit.push(ch.id)
    }
    const occupant = this.charAtCell(cell)
    if (occupant === null) this.pressCell(cell)
    ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
    this.emit('terrain', hero, occupant, {
      action: 'corrosion-zap', cell, volume, strength, targets: hit,
    }, hero.pos, cell)
    this.spend(hero, 1)
  }

/**
 * `WandOfRegrowth.Lotus.setLevel(buffedLvl())`: a neutral, immovable, static
 * NPC whose HP is also its lifetime. It rejects damage and buffs and is
 * destroyed without `die()` when its turn drains the last HP.
 */
export function spawnLotusImpl(this: Engine, cell: Cell, wandLevel: number): Mutable<MobState> {
  const lotus = clone(this.dep.createMob('mob:lotus', this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
  const hp = 25 + 3 * wandLevel
  lotus.alignment = 'neutral'
  lotus.lotusWandLevel = wandLevel
  lotus.hp = hp
  lotus.ht = hp
  lotus.ai = 'passive'
  lotus.target = null
  lotus.enemyId = null
  lotus.enemySeen = false
  lotus.alerted = false
  // `GameScene.add(lotus, 1f)`: added mobs wait until the next whole turn.
  lotus.time = Math.ceil(this.w.scheduler.now + 1)
  this.w.mobs.push(lotus)
  this.map().mobIds.push(lotus.id)
  this.w.scheduler.actorOrder.push(lotus.id)
  this.ascensionOnMobAdded(lotus)
  this.emit('buff', lotus, null, { action: 'lotus-spawn', wandLevel, hp, ht: hp }, cell, cell)
  return lotus
}

/**
   * `WandOfRegrowth.onZap`, driven by the `fx()` cone:
   *
   *  - the targeting shot is `Ballistica.WONT_STOP`, while the cone itself is
   *    `new ConeAOE(bolt, 2 + 2*chargesPerCast(), 20 + 10*chargesPerCast(),
   *    STOP_SOLID | STOP_TARGET)`;
   *  - cone cells are filtered to plantable terrain, no IMMOVABLE character and
   *    no existing plant; surviving cells become GRASS (unless already
   *    HIGH/FURROWED), and any character there gets `wandProc` + 4*charges
   *    turns of Roots;
   *  - `Random.shuffle(cells)` then the center-line grass, Seedpod/Dewcatcher,
   *    random `Generator.Category.SEED` plant, remaining grass and the
   *    totChrgUsed/chargesOverLimit accounting follow in source order.
   *
   * `chargesPerCast()` is 30% of the current charges, rounded up, clamped to
   * 1..3 (cursed wands never reach this method).
   */
export function zapRegrowthImpl(this: Engine, item: Mutable<ItemState>, target: Cell, charges: number): void {
    const hero = this.w.hero
    const map = this.map() as Mutable<MapState>
    const level = this.wandCastLevel(item, charges)
    const cpc = regrowthChargesPerCast(charges)
    const accounting = this.readRegrowthCharges(item)
    const limit = regrowthChargeLimit(hero.level, item.level)
    // `(chargesOverLimit+1)/5f`: computed before any RNG draw.
    const furrowedChance = accounting.total >= limit ? (accounting.over + 1) / 5 : 0
    let grassToPlace = Math.round((3.67 + level / 3) * cpc)
    const occupied = new Set(this.occupied())
    // Target selection uses WONT_STOP; only the cone's rays collide.
    const shot = ballistica(hero.pos, target, BallisticaFlags.WONT_STOP, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: cell => occupied.has(cell),
    })
    const cone = coneAoe(hero.pos, target, 2 + 2 * cpc, 20 + 10 * cpc,
      BallisticaFlags.STOP_SOLID | BallisticaFlags.STOP_TARGET, {
        width: map.width, height: map.height, passable: map.passable, solid: map.solid,
        hasChar: cell => occupied.has(cell),
      })
    const cells = [...cone.cells]

    // `.addAll(ray.subPath(1, ray.dist))` preserves ray insertion order. Java
    // HashSet iteration order is not reproduced (the project-wide convention);
    // the shuffle below still uses the gameplay RNG in source order.
    for (let index = 0; index < cells.length;) {
      const cell = cells[index]!
      const terrain = map.terrain[cell] ?? Terrain.WALL
      if (!REGROWTH_TERRAIN.includes(terrain)) { cells.splice(index, 1); continue }
      const ch = this.charAtCell(cell)
      if (ch && this.charProperties(ch).includes('IMMOVABLE')) { cells.splice(index, 1); continue }
      if (this.plantAtCell(cell) !== null) { cells.splice(index, 1); continue }
      if (terrain !== Terrain.HIGH_GRASS && terrain !== Terrain.FURROWED_GRASS) this.setTerrain(cell, Terrain.GRASS)
      if (ch) {
        this.wandProcFor(ch, item, cpc)
        this.prolongRoots(ch, 4 * cpc)
      }
      index++
    }

    this.shuffle(cells)

    // `chargesPerCast() >= 3` also places a Lotus at the target if the cone
    // still contains it and it is empty; otherwise the last empty cell on the
    // (WONT_STOP) bolt path wins. The chosen cell is removed before the grass.
    if (cpc >= 3) {
      let lotusCell = -1
      if (cells.includes(target) && this.charAtCell(target) === null) lotusCell = target
      else {
        for (let i = shot.path.length - 1; i >= 0; i--) {
          const cell = shot.path[i]!
          if (cells.includes(cell) && this.charAtCell(cell) === null) { lotusCell = cell; break }
        }
      }
      if (lotusCell >= 0) {
        cells.splice(cells.indexOf(lotusCell), 1)
        spawnLotusImpl.call(this, lotusCell, level)
      }
    }

    let placed = 0
    let furrowed = 0
    const setRegrowthGrass = (cell: Cell): void => {
      if (this.random.Float() > furrowedChance) {
        this.setTerrain(cell, Terrain.HIGH_GRASS)
        this.emit('terrain', hero, null, { action: 'regrowth-grass', cell, terrain: Terrain.HIGH_GRASS }, hero.pos, cell)
      } else {
        this.setTerrain(cell, Terrain.FURROWED_GRASS)
        furrowed++
        this.emit('terrain', hero, null, { action: 'regrowth-grass', cell, terrain: Terrain.FURROWED_GRASS }, hero.pos, cell)
      }
      placed++
    }

    // Grass along the center of the cone (`bolt.path`, the WONT_STOP shot).
    for (const cell of shot.path) {
      if (grassToPlace <= 0 || !cells.includes(cell)) continue
      setRegrowthGrass(cell)
      grassToPlace--
      // `ArrayList.remove(Object)` then `add`: move the cell to the back.
      const index = cells.indexOf(cell)
      cells.splice(index, 1)
      cells.push(cell)
    }

    if (cells.length > 0 && this.random.Float() > furrowedChance && this.random.Int(6) < cpc) {
      // `cells.remove(0)` happens before the plant-type roll upstream.
      const cell = cells.shift()!
      const seed: PlantSeedKind = this.random.Int(2) === 0 ? 'seedpod-seed' : 'dewcatcher-seed'
      this.plantRegrowthSeed(seed, cell)
    }
    if (cells.length > 0 && this.random.Float() > furrowedChance && this.random.Int(3) < cpc) {
      const cell = cells.shift()!
      this.plantRegrowthSeed(this.drawPlantSeedDeck(), cell)
    }

    for (const cell of cells) {
      if (grassToPlace <= 0 || shot.path.includes(cell)) break
      if (map.terrain[cell] === Terrain.HIGH_GRASS) continue
      setRegrowthGrass(cell)
      grassToPlace--
    }

    // `totChrgUsed` / `chargesOverLimit` accounting.
    let total = accounting.total
    let over = accounting.over
    if (total < limit) {
      over = 0
      total += cpc
      if (total > limit) {
        over = total - limit
        total = limit
      }
    } else {
      over += cpc
    }
    this.writeRegrowthCharges(item, total, over)

    ;(item as Mutable<ItemState>).charges = charges - cpc
    this.emit('terrain', hero, null, {
      action: 'regrowth-zap', cell: shot.collisionPos, chargesPerCast: cpc,
      grassPlaced: placed, furrowedPlaced: furrowed, furrowedChance,
      totalChargeUsed: total, chargesOverLimit: over,
    }, hero.pos, shot.collisionPos)
    this.spend(hero, 1)
  }

/** `WandOfRegrowth.storeInBundle` payload, kept on the wand item. */
export function readRegrowthChargesImpl(this: Engine, item: ItemState): { total: number; over: number } {
    const component = item.components.find(entry => entry.typeId === REGROWTH_CHARGES_COMPONENT)
    if (!component) return { total: 0, over: 0 }
    return {
      total: Number.isSafeInteger(component.data.total) ? Number(component.data.total) : 0,
      over: Number.isSafeInteger(component.data.over) ? Number(component.data.over) : 0,
    }
  }

export function writeRegrowthChargesImpl(this: Engine, item: Mutable<ItemState>, total: number, over: number): void {
    const index = item.components.findIndex(entry => entry.typeId === REGROWTH_CHARGES_COMPONENT)
    const data: Mutable<JsonObject> = { total, over }
    if (index >= 0) item.components[index] = { typeId: REGROWTH_CHARGES_COMPONENT, version: 1, data }
    else item.components.push({ typeId: REGROWTH_CHARGES_COMPONENT, version: 1, data })
  }

/** `Level.plant(seed, cell)` for the wand's Seedpod/Dewcatcher/SEED drops. */
export function plantRegrowthSeedImpl(this: Engine, seed: PlantSeedKind, cell: Cell): void {
    const placement = plantSeed(this.plantContext(), seed, cell)
    this.emit('terrain', this.w.hero, null, {
      action: 'regrowth-plant', seed, cell,
      planted: placement.plant !== null || placement.triggeredByLotus,
    }, this.w.hero.pos, cell)
  }

/**
   * `Buff.prolong(ch, Roots.class, turns)`: `Roots.attachTo` fails on a flying
   * character, and an attached Roots extends by `turns`.
   */
export function prolongRootsImpl(this: Engine, target: Mutable<CharState>, turns: number): void {
    if (target.flying) return
    // `Buff.prolong`: DM300 resists Roots (duration × 0.5).
    if (target.kind === 'mob') turns = resistedBuffDuration(target.typeId, 'roots', turns)
    const rootedTurns = (target.rootedTurns ?? 0) + turns
    target.rooted = true
    target.rootedTurns = rootedTurns
    this.emit('buff', target, null, { action: 'roots', turns: rootedTurns }, target.pos, target.pos)
  }

/**
   * `Buff.affect(ch, Corrosion.class).set(duration, damage)`. `Corrosion` is a
   * negative DOT buff: a fresh instance starts at damage 1, `set` only raises
   * damage, and `left` is the max of the old and new duration.
   *
   * `isImmune(CorrosiveGas.class)` is covered by the ACIDIC property and by
   * `BlobImmunity`. `Char.add` refuses a NEGATIVE buff while
   * `PotionOfCleansing.Cleanse` is active, which the port models with
   * `cleanseTurns`.
   */
export function applyCorrosionImpl(this: Engine, target: Mutable<CharState>, duration: number, damage: number, source: string | null = null): void {
    if (target.hp <= 0) return
    // `Sheep.add(Buff)` / `Sentry.add(Buff)` always return false.
    if (target.typeId === 'mob:sheep' || target.typeId === 'mob:sentry' || target.typeId === 'mob:crystal-spire') return
    // `PrismaticImage.immunities` includes CorrosiveGas.
    if (target.typeId === 'mob:prismatic-image') return
    if (this.charProperties(target).includes('ACIDIC')) return
    if (this.isCleansed(target)) return
    if (target.kind === 'hero' && ((target as Mutable<HeroState>).purityTurns ?? 0) > 0) return
    const value = Math.max(1, damage)
    const existing = this.w.actors.find(actor =>
      actor.active && actor.typeId === CORROSION_BUFF && actor.components[0]?.data.targetId === target.id,
    ) as Mutable<ActorState> | undefined
    if (existing) {
      const data = existing.components[0]!.data
      data.left = Math.max(Number(data.left ?? 0), duration)
      data.damage = Math.max(Number(data.damage ?? 1), value)
      this.emit('buff', target, null, { action: 'corrosion', damage: Number(data.damage), left: Number(data.left), refresh: true }, target.pos, target.pos)
      return
    }
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId: CORROSION_BUFF, kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now,
      priority: -30, active: true,
      components: [{
        typeId: CORROSION_COMPONENT, version: 1,
        data: { targetId: target.id, left: duration, damage: value, source },
      }],
    }
    this.w.actors.push(buff)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'corrosion', damage: value, left: duration, refresh: false }, target.pos, target.pos)
  }

/** Mob `properties` (Char.Property) from the content definition. */
export function charPropertiesImpl(this: Engine, target: CharState): readonly string[] {
    const properties = (this.dep.definitions.get(target.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
    // `Char.properties()`: `ChampionEnemy.Giant` adds Char.Property.LARGE.
    const champion = target.kind === 'mob' ? (target as unknown as MobState).championType : undefined
    if (champion && championGrantsLargeProperty(champion) && !properties.includes('LARGE')) {
      return [...properties, 'LARGE']
    }
    return properties
  }

/**
   * `Heap.freeze()` for the plain heap at `cell`, using `wand-frost.ts`
   * `freezeHeap` for the item rules: MysteryMeat cooks into FrozenCarpaccio,
   * non-unique potions shatter, live bomb fuses are removed, and an emptied
   * heap is destroyed.
   */
export function freezeHeapAtImpl(this: Engine, cell: number): boolean {
    const heap = this.map().heaps.find(entry => entry.cell === cell)
    if (!heap || heap.type !== 'heap') return false
    const items: WandFrostHeapItem[] = []
    for (const id of heap.itemIds) {
      const entry = this.w.items.find(candidate => candidate.id === id)
      if (!entry) continue
      const definition = this.dep.definitions.get(entry.typeId) as ItemDefinition | undefined
      if (!definition) continue
      items.push({
        id: entry.id, typeId: entry.typeId, category: definition.category,
        unique: definition.unique, quantity: entry.quantity,
        fuseLit: this.bombFuseFor(entry.id) !== null,
      })
    }
    const target: WandFrostHeap = { cell: heap.cell, type: heap.type, items }
    const frozen = freezeHeap({
      replaceHeapItem: (frozenHeap, item, replacement) => {
        const live = this.map().heaps.find(entry => entry.cell === frozenHeap.cell)
        if (!live) return
        const index = live.itemIds.indexOf(item.id)
        if (index < 0) return
        const created = this.dep.createItem(
          replacement.typeId as ContentId,
          `item:${this.saveData.payload.nextItemSequence++}`,
          { kind: 'heap', levelId: this.map().id, cell: frozenHeap.cell },
          replacement.quantity,
        )
        ;(created as Mutable<ItemState>).location = { kind: 'heap', levelId: this.map().id, cell: frozenHeap.cell }
        this.w.items.push(created as Mutable<ItemState>)
        ;(live.itemIds as string[])[index] = created.id
        this.w.items = this.w.items.filter(entry => entry.id !== item.id)
        this.emit('item', this.w.hero, null, { action: 'heap-freeze-cook', from: item.typeId, to: replacement.typeId, cell: frozenHeap.cell }, this.w.hero.pos, frozenHeap.cell)
      },
      removeHeapItem: (frozenHeap, item) => {
        const live = this.map().heaps.find(entry => entry.cell === frozenHeap.cell)
        if (!live) return
        ;(live.itemIds as string[]) = live.itemIds.filter(id => id !== item.id)
        this.w.items = this.w.items.filter(entry => entry.id !== item.id)
      },
      shatterPotion: (cell, item) => this.shatterPotion(cell, item.typeId),
      freezeBombFuse: item => this.freezeBombFuse(item.id),
      heapIsEmpty: frozenHeap => (this.map().heaps.find(entry => entry.cell === frozenHeap.cell)?.itemIds.length ?? 0) === 0,
      destroyHeap: frozenHeap => {
        ;(this.map() as Mutable<MapState>).heaps = this.map().heaps.filter(entry => entry.cell !== frozenHeap.cell)
      },
      refreshHeap: frozenHeap => this.emit('item', this.w.hero, null, { action: 'heap-freeze', cell: frozenHeap.cell }, this.w.hero.pos, frozenHeap.cell),
    }, target)
    return frozen
  }

/** `engine:bomb-fuses` entry for an item, if its fuse is lit. */
export function bombFuseForImpl(this: Engine, itemId: string): { readonly itemId: string } | null {
    const component = this.w.systems.find(entry => entry.typeId === 'engine:bomb-fuses')
    const fuses = component && Array.isArray(component.data.fuses) ? component.data.fuses as { readonly itemId: string }[] : []
    return fuses.find(fuse => fuse.itemId === itemId) ?? null
  }

/** `Bomb.Fuse.freeze()`: remove the live fuse, return whether one existed. */
export function freezeBombFuseImpl(this: Engine, itemId: string): boolean {
    const component = this.w.systems.find(entry => entry.typeId === 'engine:bomb-fuses')
    if (!component || !Array.isArray(component.data.fuses)) return false
    const fuses = component.data.fuses as { itemId: string; special?: string; triggered?: boolean }[]
    const index = fuses.findIndex(fuse => fuse.itemId === itemId)
    if (index < 0) return false
    // `Noisemaker.NoisemakerFuse.freeze`: once triggered the fuse cannot be snuffed.
    const fuse = fuses[index]!
    if (fuse.special === 'noisemaker' && fuse.triggered === true) return false
    fuses.splice(index, 1)
    return true
  }

export function zapFrostImpl(this: Engine, item: Mutable<ItemState>, bolt: { readonly collisionPos: number; readonly path: readonly number[]; readonly dist: number }, charges: number): void {
    const hero = this.w.hero
    const map = this.map() as Mutable<MapState>
    const level = this.wandCastLevel(item, charges)

    const actorFor = (target: WandFrostTarget): Mutable<CharState> | null => {
      const actor = target.id === hero.id ? hero : this.w.mobs.find(mob => mob.id === target.id)
      return actor && actor.active && actor.hp > 0 && actor.levelId === this.w.currentLevelId ? actor : null
    }

    // `EternalFire.clear(path[dist+1])`: the Web has no separate blob class, so
    // identify the MagicalFire hazard by its ported turn budget (> normal fire's
    // 200) and clear the next path cell only for those cells. The collision cell
    // is handled by Fire.clear before this callback runs.
    const eternalFireCells = new Set<number>()
    for (const hazard of map.hazards ?? []) {
      if (hazard.kind !== 'fire' || hazard.turns < 1000) continue
      for (const cell of hazard.cells) eternalFireCells.add(cell)
    }

    // `Heap.freeze()` is the first step of `WandOfFrost.onZap`.
    this.freezeHeapAt(bolt.collisionPos)

    const context: WandFrostZapContext = {
      rng: this.random,
      map,
      // `Heap.freeze` already ran before this context was built (module order).
      heapAt: () => null,
      replaceHeapItem: () => {},
      removeHeapItem: () => {},
      shatterPotion: () => {},
      freezeBombFuse: () => false,
      heapIsEmpty: () => true,
      destroyHeap: () => {},
      refreshHeap: () => {},
      clearEternalFire: cell => eternalFireCells.has(cell) && clearFireHazardCell(map, cell),
      findCharacter: cell => {
        const actor = this.actorAt(cell)
        return actor ? { id: actor.id, cell: actor.pos } : null
      },
      hasFrost: target => this.hasBuff(target, 'buff:frost'),
      chillRemaining: target => {
        const buff = this.w.actors.find(entry => entry.active && entry.typeId === 'buff:chill'
          && entry.components[0]?.data.targetId === target.id)
        return buff ? Number(buff.components[0]!.data.left ?? 0) : null
      },
      readWandEmpower: () => {
        const uses = this.w.hero.wandEmpowerUses ?? 0
        if (uses <= 0) return null
        const bonus = this.w.hero.wandEmpowerBonus ?? 0
        this.emit('buff', hero, null, { action: 'wand-empower', bonus }, hero.pos, hero.pos)
        return { bonus, left: uses }
      },
      readCloverLevel: () => this.trinketLevel(TRINKET_IDS.thirteenLeafClover),
      writeWandEmpower: value => {
        if (value === null) {
          delete (this.w.hero as Mutable<HeroState>).wandEmpowerUses
          delete (this.w.hero as Mutable<HeroState>).wandEmpowerBonus
        } else {
          ;(this.w.hero as Mutable<HeroState>).wandEmpowerUses = value.left
          ;(this.w.hero as Mutable<HeroState>).wandEmpowerBonus = value.bonus
        }
      },
      // `Wand.wandProc` (Arcane Vision/Warlock/Priest; Searing Light/Sunray are
      // logged as unported by the existing helper).
      wandProc: (target, _charges) => {
        const actor = actorFor(target)
        if (actor) this.cursedWandProc(actor, item)
      },
      damage: (target, amount) => {
        const actor = actorFor(target)
        if (!actor) return
        const properties = (this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
        const dealt = properties.includes('FROST') ? Math.round(amount * 0.5) : amount
        this.emit('attack', hero, actor, {
          hit: true, damage: dealt, wand: true, wandLevel: level, typeId: WAND_OF_FROST_ID, cell: bolt.collisionPos,
        }, hero.pos, actor.pos)
        // The module already consumed WandEmpower inside `damageRoll`.
        this.damage(actor, dealt, hero, false, { skipWandEmpower: true, sourceBuff: 'wand:frost' })
      },
      isAlive: target => actorFor(target) !== null,
      affectChill: (target, turns) => {
        const actor = actorFor(target)
        if (actor) this.affectWandChill(actor, turns)
      },
      pressCell: cell => this.pressCell(cell),
    }

    const result = resolveWandOfFrostZap(context, bolt, level)
    ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
    this.spend(hero, 1)
    if (!result.hadTarget) {
      this.emit('terrain', hero, null, { action: 'zap', cell: bolt.collisionPos }, hero.pos, bolt.collisionPos)
    }
  }

/**
   * `Buff.affect(target, Chill.class, turns)`: an existing Chill is extended by
   * the duration instead of being maxed, while a fresh Chill detaches Burning
   * first (`Chill.attachTo`). Fire/Frost property immunity and Elemental
   * harmful-buff absorption stay in `addBuff`.
   */
export function affectWandChillImpl(this: Engine, target: Mutable<CharState>, turns: number): void {
    const existing = this.w.actors.find(entry => entry.active && entry.typeId === 'buff:chill'
      && entry.components[0]?.data.targetId === target.id)
    if (existing) {
      existing.components[0]!.data.left = Number(existing.components[0]!.data.left ?? 0) + turns
      return
    }
    this.removeBuffType(target, 'buff:burning')
    this.addBuff(target, 'chill', turns)
  }

/**
   * `Wand.zapper` cursed branch. Selection/FX/effect live in cursed-wand.ts;
   * this method only owns the authoritative adapters and Wand.wandUsed:
   * one charge (not chargesPerCast) and TIME_TO_ZAP = 1. Unavailable effects
   * are recorded in the log and deliberately left as no-ops.
   */
export function cursedWandZapImpl(this: Engine, item: Mutable<ItemState>, collision: Cell, charges: number): void {
    const hero = this.w.hero
    if (!item.cursedKnown) this.emit('log', hero, null, { action: 'wand-curse-discovered', itemId: item.id, typeId: item.typeId })
    const host = this.cursedWandHost(item, collision)
    const roll = rollCursedZap(host)
    const target = this.actorAt(collision)
    // CursedEffect.FX happens before effect(); renderers use the effect id.
    this.emit('terrain', hero, target, {
      action: 'cursed-zap',
      effect: roll.effect,
      category: roll.category,
      positiveOnly: roll.positiveOnly,
    }, hero.pos, collision)
    const outcome = executeCursedEffect(host, roll.effect, roll.positiveOnly)
    if (outcome.status !== 'implemented') {
      this.emit('log', hero, null, {
        action: 'cursed-wand-unimplemented',
        effect: outcome.effect,
        category: outcome.category,
        status: outcome.status,
        reason: outcome.reason ?? '',
      })
    }
    item.cursedKnown = true
    ;(item as Mutable<ItemState>).charges = Math.max(0, charges - 1)
    this.spend(hero, 1)
  }

/**
 * `ChaosElemental`'s curse attack. Its ranged zap is `CursedWand.cursedZap`
 * (selection includes the hero-only WondrousResin Float, which a mob never
 * draws) and its melee proc is `randomValidEffect(..., false).effect(...)`.
 * Neither path has a wand item, a charge, or a turn cost of its own.
 */
export function mobCursedWandProcImpl(this: Engine, user: Mutable<CharState>, collision: Cell, fromZap: boolean): void {
    const host = this.cursedWandHostFor(user, null, collision)
    const roll = fromZap ? rollCursedZap(host) : drawCursedEffect(host, false)
    const target = this.actorAt(collision)
    this.emit('terrain', user, target, {
      action: 'cursed-zap',
      effect: roll.effect,
      category: roll.category,
      positiveOnly: roll.positiveOnly,
      source: 'mob',
    }, user.pos, collision)
    const outcome = executeCursedEffect(host, roll.effect, roll.positiveOnly)
    if (outcome.status !== 'implemented') {
      this.emit('log', user, null, {
        action: 'cursed-wand-unimplemented',
        effect: outcome.effect,
        category: outcome.category,
        status: outcome.status,
        reason: outcome.reason ?? '',
      })
    }
  }

/**
 * `WondrousResin` extra curse effect after a normal wand zap. Upstream forces
 * `forcePositive = true`, so only positive-only effects are eligible. No charge
 * is spent and no turn is added; the normal cast already paid both.
 */
export function cursedWandExtraEffectImpl(this: Engine, item: Mutable<ItemState>, collision: Cell): void {
    const hero = this.w.hero
    const host = this.cursedWandHost(item, collision)
    const roll = drawCursedEffect(host, true)
    const target = this.actorAt(collision)
    this.emit('terrain', hero, target, {
      action: 'cursed-zap',
      effect: roll.effect,
      category: roll.category,
      positiveOnly: true,
      wondrousExtra: true,
    }, hero.pos, collision)
    const outcome = executeCursedEffect(host, roll.effect, true)
    if (outcome.status !== 'implemented') {
      this.emit('log', hero, null, {
        action: 'cursed-wand-unimplemented',
        effect: outcome.effect,
        category: outcome.category,
        status: outcome.status,
        reason: outcome.reason ?? '',
      })
    }
  }

/**
 * `CursedWand` ondeath ranking cause for an item origin: upstream passes the
 * item to `Dungeon.fail`, so the ranking row names the wand. Wand type ids map
 * onto the existing `wand:<segment>` ranking tags; other items keep their id.
 */
function cursedWandOriginTag(origin: Mutable<ItemState>): string {
  const prefix = 'item:wand-of-'
  return origin.typeId.startsWith(prefix) ? `wand:${origin.typeId.slice(prefix.length)}` : origin.typeId
}

/** Explicit adapters for every CursedWandHost callback; no silent fallbacks. */
export function cursedWandHostImpl(this: Engine, item: Mutable<ItemState> | null, collision: Cell, originIsWand = true, user: Mutable<CharState> = this.w.hero): CursedWandHost {
    const hero = this.w.hero
    return {
      random: this.random,
      user,
      userIsHero: user.kind === 'hero',
      positiveCurseChance: wondrousResinPositiveCurseChance(this.trinketLevel(TRINKET_IDS.wondrousResin)),
      origin: item,
      originIsWand,
      originCarried: item !== null && (item.location.kind === 'inventory' || item.location.kind === 'equipped'),
      sourcePos: user.pos,
      collisionPos: collision,
      depth: this.map().depth,
      branch: this.map().branch,
      // `Dungeon.isChallenged(Challenges.NO_HERBALISM)` has no runtime
      // counterpart in this port, so the challenge gate is always false.
      noHerbalismChallenge: false,
      map: () => this.map(),
      hero: () => this.w.hero,
      actorAt: cell => this.actorAt(cell),
      properties: target => (this.dep.definitions.get(target.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? [],
      isNpcNeutral: target => target.kind === 'mob' && target.alignment === 'neutral'
        && (isShopkeeperType(target.typeId) || target.typeId === 'mob:sheep'),
      hasTrap: cell => {
        const component = (this.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
        const traps = component && Array.isArray(component.data.traps) ? component.data.traps as readonly JsonObject[] : []
        return traps.some(trap => Number(trap.cell) === cell)
      },
      cellsWithin: (origin, radius) => this.cellsWithin(origin, radius),
      fieldOfView: (origin, radius) => this.dep.fieldOfView(this.map(), origin, radius),
      coneCells: (source, collisionCell, maxDist, degrees) => cursedConeCells(
        this.map(), source, collisionCell, maxDist, degrees, cell => this.occupied().includes(cell),
      ),
      addBuff: (target, kind, left) => this.addBuff(target, kind, left),
      addHazard: (kind, cells, turns, intensity) => this.addHazard(kind, cells, turns, intensity),
      // Upstream `HealthTransfer` fails the healed character and the bolt
      // effects fail the user; the friendly branch (hero + item origin) fails
      // the origin item and prints the ondeath line naming it.
      deathCause: (culprit): CursedWandDeathCause => user.kind === 'hero' && item !== null
        ? { tag: cursedWandOriginTag(item), friendlyMagic: true }
        : { tag: culprit.kind === 'mob' ? culprit.typeId : 'effect:cursed-wand', friendlyMagic: false },
      damage: (target, amount, source, cause) => {
        if (cause === undefined || target.kind !== 'hero') {
          this.damage(target, amount, source)
          return
        }
        this.damage(target, amount, source, false, {
          sourceBuff: cause.tag,
          magicDeath: cause.friendlyMagic ? 'friendly' : 'enemy',
        })
        if (cause.friendlyMagic && target.hp <= 0) {
          this.emit('log', target, null, {
            action: 'cursed-wand-ondeath',
            messageKey: 'items.wands.cursedwand.ondeath',
            originTypeId: item!.typeId,
          }, target.pos, target.pos)
        }
      },
      heal: (target, amount) => {
        const healed = Math.max(0, Math.min(amount, target.ht - target.hp))
        target.hp += healed
        if (healed > 0) this.emit('heal', target, target, { action: 'cursed-wand-heal', amount: healed }, target.pos, target.pos)
      },
      ignite: seeds => this.igniteFire(seeds),
      pressCell: cell => this.pressCell(cell),
      teleport: actor => this.teleportChar(actor),
      explode: (cell, range) => detonateAt(this.bombContext(), cell, range),
      geyser: cell => this.geyserTrap(cell),
      flock: cell => this.flockTrap(cell),
      summonMobs: cell => this.summoningTrap(cell),
      spawnMirrorImages: (cell, count) => this.spawnCursedMirrorImages(cell, count),
      polymorphToSheep: target => {
        if (target.kind !== 'mob' || target.id === this.w.hero.id) return false
        const mob = target as Mutable<MobState>
        if (this.charProperties(mob).includes('BOSS') || this.charProperties(mob).includes('MINIBOSS')) return false
        mob.active = false
        mob.hp = 0
        this.w.mobs = this.w.mobs.filter(entry => entry.id !== mob.id)
        this.map().mobIds = this.map().mobIds.filter(id => id !== mob.id)
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id)
        this.spawnSheep(mob.pos, 10)
        this.emit('buff', mob, this.w.hero, { action: 'cursed-wand-sheep-polymorph', cell: mob.pos }, mob.pos, mob.pos)
        return true
      },
      randomDestination: () => this.randomDestination(user),
      sinkHole: ignoreAllies => this.scheduleSinkHole(ignoreAllies),
      superNova: (collision, harmsAllies) => this.scheduleSuperNova(collision, harmsAllies),
      gravityChaos: positiveOnly => this.scheduleGravityChaos(positiveOnly),
      heroDisguise: turns => {
        const hero = this.w.hero
        const classes = ['warrior', 'mage', 'rogue', 'huntress', 'duelist', 'cleric'] as const
        const options = classes.filter(heroClass => heroClass !== hero.heroClass)
        const heroClass = options[this.random.Int(options.length)]!
        ;(hero as Mutable<HeroState>).disguise = { heroClass, turns: Math.trunc(turns) }
        this.emit('buff', hero, null, { action: 'hero-disguise', heroClass, turns: Math.trunc(turns) }, hero.pos, hero.pos)
      },
      transmogrify: (origin, positiveOnly) => transmogrifyCursedWandImpl.call(this, origin, positiveOnly),
      spawnGoldenMimic: (collision, positiveOnly) => {
        const map = this.map()
        const occupied = new Set(this.occupied())
        let spawnCell = collision
        if (this.actorAt(collision)) {
          const candidates: number[] = []
          const width = map.width
          for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
            const cell = collision + offset
            if (cell >= 0 && cell < map.terrain.length && map.passable[cell] && !occupied.has(cell)) candidates.push(cell)
          }
          if (candidates.length === 0) return false
          spawnCell = candidates[this.random.Int(candidates.length)]!
        }
        const mob = this.dep.createMob('mob:golden-mimic' as ContentId, this.w.scheduler.nextActorId++, map, spawnCell, this.random) as Mutable<MobState>
        mob.active = true
        mob.alignment = positiveOnly ? 'ally' : 'enemy'
        mob.ai = 'hunting'
        if (positiveOnly) mob.enthralled = true
        else {
          const categories = ['WEAPON', 'ARMOR', 'RING', 'WAND'] as const
          const category = categories[this.random.Int(categories.length)]!
          const draw = randomMobLootUsingDefaults(this.random, category, map.depth)
          ;(mob as Mutable<MobState>).mimicItem = { typeId: draw.contentId as ContentId, quantity: 1, level: 1 }
        }
        this.w.mobs.push(mob)
        map.mobIds.push(mob.id)
        this.w.scheduler.actorOrder.push(mob.id)
        this.emit('terrain', this.w.hero, mob, { action: 'spawn-golden-mimic', cell: spawnCell, positiveOnly }, this.w.hero.pos, spawnCell)
        return true
      },
      randomWandZap: collision => {
        try {
          const draw = randomMobLootUsingDefaults(this.random, 'WAND', this.map().depth)
          const item = this.dep.createItem(draw.contentId as ContentId, this.nextItemId(), { kind: 'inventory', ownerId: this.w.hero.id, containerId: null }, 1, { depth: this.map().depth })
          const definition = this.dep.definitions.get(draw.contentId) as ItemDefinition | undefined
          ;(item as Mutable<ItemState>).charges = definition?.wand?.maxCharges ?? 1
          ;(this.w as unknown as { items: ItemState[] }).items = [...this.w.items, item]
          const previousSpend = this.suppressWandSpend
          const previousExtra = this.wondrousExtraActive
          this.suppressWandSpend = true
          this.wondrousExtraActive = true
          try { this.zap(item.id, collision) } finally {
            this.suppressWandSpend = previousSpend
            this.wondrousExtraActive = previousExtra
            ;(this.w as unknown as { items: ItemState[] }).items = this.w.items.filter(entry => entry.id !== item.id)
          }
          return true
        } catch {
          return false
        }
      },
      timeStasis: turns => {
        const hero = this.w.hero
        hero.paralysed = Math.max(hero.paralysed, Math.trunc(turns))
        hero.invisible = Math.max(hero.invisible, 1)
        this.emit('buff', hero, null, { action: 'time-stasis', turns: Math.trunc(turns) }, hero.pos, hero.pos)
      },
      levitate: (target, turns) => {
        if (target.kind === 'hero') (target as Mutable<HeroState>).levitating = ((target as Mutable<HeroState>).levitating ?? 0) + turns
        else {
          const mob = target as Mutable<MobState>
          if (!mob.flying) { mob.flying = true; (mob as Mutable<MobState>).levitationWasFlying = false }
          ;(mob as Mutable<MobState>).levitationTurns = ((mob as Mutable<MobState>).levitationTurns ?? 0) + turns
        }
        this.emit('buff', target, this.w.hero, { action: 'levitation', turns }, target.pos, target.pos)
      },
      interFloorTeleport: () => {
        const map = this.map()
        const depth = map.depth
        if (map.branch !== 0 || depth <= 1 || depth > 25 || [5, 10, 15, 20, 25].includes(depth)) return false
        const start = Math.max(1, depth - 10)
        const weights: number[] = []
        for (let d = start; d < depth; d++) weights.push(d - start + 1)
        const total = weights.reduce((sum, weight) => sum + weight, 0)
        let roll = this.random.Int(total)
        let chosen = depth - 1
        for (let index = 0; index < weights.length; index++) {
          roll -= weights[index]!
          if (roll < 0) { chosen = start + index; break }
        }
        try { this.changeFloor(chosen as Depth, null); return true } catch { return false }
      },
      massInvulnerability: turns => {
        const until = this.w.scheduler.now + turns
        for (const actor of [this.w.hero, ...this.w.mobs]) {
          if (actor.kind !== 'hero' && (!actor.active || actor.hp <= 0)) continue
          ;(actor as Mutable<CharState>).invulnerableUntil = Math.max((actor as Mutable<CharState>).invulnerableUntil ?? 0, until)
          if (actor.kind === 'hero') (actor as Mutable<HeroState>).blessUntil = Math.max((actor as Mutable<HeroState>).blessUntil ?? 0, until)
        }
        this.emit('buff', this.w.hero, null, { action: 'mass-invulnerability', turns }, this.w.hero.pos, this.w.hero.pos)
      },
      plantRandomSeed: cell => {
        const map = this.map()
        if (map.terrain[cell] === Terrain.ALCHEMY || map.pit[cell] || this.plantTrapAt(cell) !== null || this.hasChallenge(CHALLENGE_BITS.NO_HERBALISM)) return false
        this.plantSeed(this.drawPlantSeedDeck(), cell)
        return true
      },
      beckonAll: cell => this.beckonAll(cell),
      curseEquipment: () => this.curseHeroEquipment(),
      wandProc: target => { if (item !== null) this.cursedWandProc(target, item) },
      rechargeHero: turns => this.addRechargingTurns(turns),
      emit: (data, from, to) => this.emit('terrain', hero, null, data, from ?? null, to ?? null),
    }
  }

/**
   * `Wand.wandProc` subset available in this port: Arcane Vision, Warlock
   * SoulMark, and Priest illuminated damage. Searing Light/Sunray are recorded
   * as unported instead of silently skipped. `chargesUsed` feeds the Warlock
   * chance (`0.92^(wandLevel*chargesUsed + 1)`), which is 1 for cursed wands.
   */
export function wandProcForImpl(this: Engine, target: Mutable<CharState>, item: Mutable<ItemState>, chargesUsed: number): void {
    this.wandProcLevel(target, Math.max(0, item.level), chargesUsed)
  }

/**
   * `Wand.wandProc(Char target, int wandLevel, int chargesUsed)`: the explicit
   * level form is needed by `WandOfWarding.Ward.zap`, which has its own
   * `wandLevel` field rather than an item.
   */
export function wandProcLevelImpl(this: Engine, target: Mutable<CharState>, level: number, chargesUsed: number): void {
    const hero = this.w.hero
    if (target.kind === 'hero') return
    const arcane = pointsInTalent(hero.talents, 'arcane-vision')
    if (arcane > 0) {
      ;(hero as Mutable<HeroState>).arcaneVisionTargetId = target.id
      ;(hero as Mutable<HeroState>).arcaneVisionUntil = this.w.scheduler.now + 5 + 5 * arcane
      this.emit('buff', hero, target, { action: 'arcane-vision', turns: 5 + 5 * arcane }, hero.pos, target.pos)
    }
    if (hero.subclass === 'warlock') {
      const chance = Math.pow(0.92, level * chargesUsed + 1) - 0.07
      if (this.random.Float() > chance) {
        ;(hero as Mutable<HeroState>).soulMarkTargetId = target.id
        this.emit('buff', hero, target, { action: 'soul-mark' }, hero.pos, target.pos)
      }
    }
    if (hero.subclass === 'priest' && this.hasBuff(target, 'buff:illuminated')) {
      this.removeBuffType(target, 'buff:illuminated')
      this.damage(target, hero.level + 5, hero)
    }
    if (target.alignment !== 'ally' && hero.heroClass !== 'cleric') {
      const searing = pointsInTalent(hero.talents, 'searing-light')
      const sunray = pointsInTalent(hero.talents, 'sunray')
      if (searing > 0 || sunray > 0) {
        this.emit('log', hero, target, {
          action: 'wand-proc-unimplemented',
          talents: [...(searing > 0 ? ['searing-light'] : []), ...(sunray > 0 ? ['sunray'] : [])],
        }, hero.pos, target.pos)
      }
    }
  }

/** `Wand.wandProc` for the cursed-wand effects, which spend one charge. */
export function cursedWandProcImpl(this: Engine, target: Mutable<CharState>, item: Mutable<ItemState>): void {
    this.wandProcFor(target, item, 1)
  }

/** `ScrollOfMirrorImage.spawnImages`: 3x3 free passable cells, one draw each. */
export function spawnCursedMirrorImagesImpl(this: Engine, cell: Cell, count: number): void {
    const map = this.map()
    const occupied = new Set(this.occupied())
    const candidates: Cell[] = []
    for (const offset of neighbours9(map.width)) {
      const candidate = cell + offset
      if (candidate < 0 || candidate >= map.terrain.length) continue
      if (!map.passable[candidate] || occupied.has(candidate)) continue
      candidates.push(candidate)
    }
    let spawned = 0
    while (count > 0 && candidates.length > 0) {
      const index = this.random.Int(candidates.length)
      const spawn = candidates.splice(index, 1)[0]!
      const image = clone(this.dep.createMob('mob:mirror-image', this.w.scheduler.nextActorId++, map, spawn, this.random)) as Mutable<MobState>
      image.alignment = 'ally'
      image.summonerId = this.w.hero.id
      image.lifetime = 25
      image.ht = Math.max(1, Math.round(this.w.hero.ht / 2))
      image.hp = image.ht
      this.w.mobs.push(image)
      map.mobIds.push(image.id)
      this.w.scheduler.actorOrder.push(image.id)
      spawned++
      count--
    }
    this.emit('log', this.w.hero, null, { action: 'cursed-wand-mirror-images', count: spawned }, this.w.hero.pos, cell)
  }

/** `Trap.beckon`-style alarm used by CursedWand.Alarm. */
export function beckonAllImpl(this: Engine, cell: Cell): void {
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId) continue
      if (mob.typeId === 'mob:crystal-guardian' && mob.ai === 'sleeping') continue
      mob.alerted = true
      mob.target = cell
      if (mob.ai === 'sleeping' || mob.ai === 'wandering') mob.ai = 'wandering'
      this.emit('buff', mob, this.w.hero, { action: 'alarm', cell }, mob.pos, cell)
    }
  }

/**
   * `CursingTrap.curse(Hero)`: weapon (not MagesStaff) and armor only, preferring
   * items without an enchantment/glyph, shuffled by the gameplay RNG. Random
   * curse enchantments/glyphs are not ported, so only the cursed flags change.
   */
export function curseHeroEquipmentImpl(this: Engine): void {
    const hero = this.w.hero
    const priority: Mutable<ItemState>[] = []
    const canCurse: Mutable<ItemState>[] = []
    for (const slot of ['weapon', 'armor'] as const) {
      const id = hero.equipment[slot]
      const item = id ? this.w.items.find(entry => entry.id === id) as Mutable<ItemState> | undefined : undefined
      if (!item) continue
      if (slot === 'weapon') {
        if (item.typeId === 'item:mage-staff') continue
        const enchantment = item.components.find(component => component.typeId === 'content:weapon')?.data.enchantment
        ;(enchantment ? canCurse : priority).push(item)
      } else {
        const glyph = item.components.find(component => component.typeId === 'content:armor')?.data.glyph
        ;(glyph ? canCurse : priority).push(item)
      }
    }
    let chosen: Mutable<ItemState> | undefined
    if (priority.length > 0) {
      this.random.shuffle(priority)
      chosen = priority[0]
    } else if (canCurse.length > 0) {
      this.random.shuffle(canCurse)
      chosen = canCurse[0]
    }
    if (!chosen) {
      this.emit('log', hero, null, { action: 'cursed-wand-curse-none' }, hero.pos, hero.pos)
      return
    }
    chosen.cursed = true
    chosen.cursedKnown = true
    this.emit('item', hero, null, { action: 'cursed-wand-curse', itemId: chosen.id, typeId: chosen.typeId }, hero.pos, hero.pos)
  }

/**
   * `WandOfDisintegration.onZap`: a WONT_STOP beam of `6 + 2*level` cells that
   * hits every character and destroys every empty/flamable cell along its path.
   * Each character hit before the beam ends adds damage level from passed
   * terrain (`terrainPassed` starts at 2; integer division by 3).
   */
export function zapDisintegrationImpl(this: Engine, item: Mutable<ItemState>, cell: Cell, charges: number, wand: NonNullable<ItemDefinition['wand']>): void {
    const hero = this.w.hero
    const map = this.map()
    const wandType = item.imbuedWand ?? item.typeId
    const level = this.wandCastLevel(item, charges)
    const beam = ballistica(hero.pos, cell, BallisticaFlags.WONT_STOP, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: c => this.occupied().includes(c),
    })
    const maxDistance = Math.min(level * 2 + 6, beam.dist)
    const path = beam.path.slice(1, maxDistance + 1)
    const characters: Mutable<CharState>[] = []
    const destroyed: Cell[] = []
    let terrainPassed = 2
    let terrainBonus = 0
    for (const beamCell of path) {
      const character = [hero, ...this.w.mobs].find(actor => actor.active && actor.hp > 0 && actor.levelId === this.w.currentLevelId && actor.pos === beamCell)
      if (character) {
        // Undiscovered passive NPCs are not harmed by the beam.
        const hiddenPassive = character.kind === 'mob' && (character as Mutable<MobState>).ai === 'passive' && !map.mapped[beamCell] && !map.visited[beamCell]
        if (!hiddenPassive) characters.push(character)
        terrainBonus += Math.trunc(terrainPassed / 3)
        terrainPassed %= 3
      }
      if (map.solid[beamCell]) terrainPassed++
      const terrain = map.terrain[beamCell] ?? Terrain.WALL
      if (terrain === Terrain.EMPTY || terrain === Terrain.EMPTY_DECO || (terrainFlags(terrain) & TerrainFlag.FLAMABLE) !== 0) {
        this.destroyTerrain(beamCell, 'disintegration-destroy')
        destroyed.push(beamCell)
      }
    }
    if (characters.length > 0) {
      const damageLevel = level + (characters.length - 1) + terrainBonus
      const min = wand.damageMinBase + wand.damagePerLevel * damageLevel
      const max = wand.damageMaxBase + wand.damageMaxPerLevel * damageLevel
      for (const target of characters) {
        const amount = this.random.Int(min, max + 1)
        this.emit('attack', hero, target, {
          hit: true, damage: amount, wand: true, beam: true, wandLevel: level, damageLevel,
          typeId: wandType, cell: beam.collisionPos,
        }, hero.pos, target.pos)
        // `WandOfDisintegration`: the damage source class is the wand itself.
        this.damage(target, amount, hero, false, { sourceBuff: 'wand:disintegration' })
      }
    }
    ;(item as Mutable<ItemState>).charges = charges - 1
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - 1, false)
    this.emit('terrain', hero, null, { action: 'disintegration', cell: beam.collisionPos, cells: path, destroyed }, hero.pos, beam.collisionPos)
    if (destroyed.length > 0) this.refreshVision()
    this.spend(hero, 1)
  }

/**
   * `WandOfFireblast.onZap` + `fx`: a 30+20*cpc degree cone of
   * 3+2*cpc true distance, igniting `1+cpc` fire on cone cells and on flamable
   * neighbours that are closer to the collision cell. Consumes
   * `ceil(30% of current charges)` clamped to 1..3 like `chargesPerCast()`.
   */
export function zapFireblastImpl(this: Engine, item: Mutable<ItemState>, cell: Cell, charges: number): void {
    const hero = this.w.hero
    const map = this.map()
    const width = map.width
    // `WandOfFireblast.damageRoll` uses `buffedLvl()`: MagicCharge level and
    // Desperate Power are part of the damage endpoints, not the raw item level.
    const level = this.wandCastLevel(item, charges)
    const cpc = Math.max(1, Math.min(3, Math.ceil(charges * 0.3)))
    const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit }
    // WandOfFireblast.collisionProperties = WONT_STOP: the cone is aimed at the
    // clicked cell, not at the first blocker.
    const aim = ballistica(hero.pos, cell, 0, world)
    const collision = aim.collisionPos
    const cone = coneAoe(
      hero.pos,
      collision,
      3 + 2 * cpc,
      30 + 20 * cpc,
      BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID | BallisticaFlags.IGNORE_SOFT_SOLID,
      { ...world, hasChar: candidate => this.occupied().includes(candidate) },
    )

    const adjacentCells: number[] = []
    const affected: Mutable<CharState>[] = []
    const seen = new Set<number>()
    const fireCells = new Set((map.hazards ?? []).filter(hazard => hazard.kind === 'fire').flatMap(hazard => hazard.cells))
    const seeds: { cell: number; intensity: number }[] = []
    for (const coneCell of cone.cells) {
      if (coneCell === hero.pos) continue
      if (map.terrain[coneCell] === Terrain.DOOR) this.setTerrain(coneCell, Terrain.OPEN_DOOR)
      const flamable = (terrainFlags(map.terrain[coneCell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0
      if (isAdjacent(width, hero.pos, coneCell) && !(flamable || map.solid[coneCell])) {
        adjacentCells.push(coneCell)
      } else if (!fireCells.has(coneCell)) {
        seeds.push({ cell: coneCell, intensity: 1 + cpc })
        fireCells.add(coneCell)
      }
      for (const actor of [hero, ...this.w.mobs]) {
        if (!actor.active || actor.hp <= 0 || actor.levelId !== this.w.currentLevelId || actor.pos !== coneCell) continue
        if (seen.has(actor.id)) continue
        seen.add(actor.id)
        affected.push(actor)
      }
    }
    if (cone.cells.length === 0) adjacentCells.push(hero.pos)
    const offsets = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]
    for (const adjacent of adjacentCells) {
      const adjacentDistance = trueDistance(width, adjacent, collision)
      for (const offset of offsets) {
        const candidate = adjacent + offset
        if (candidate < 0 || candidate >= map.terrain.length) continue
        if (!(trueDistance(width, candidate, collision) < adjacentDistance)) continue
        if ((terrainFlags(map.terrain[candidate] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) === 0) continue
        if (fireCells.has(candidate)) continue
        seeds.push({ cell: candidate, intensity: 1 + cpc })
        fireCells.add(candidate)
      }
    }
    if (seeds.length > 0) this.igniteFire(seeds)

    const min = (1 + level) * cpc
    const max = cpc === 1 ? 2 + 2 * level : cpc === 2 ? 2 * (4 + 2 * level) : 3 * (6 + 2 * level)
    for (const target of affected) {
      const amount = this.random.Int(min, max + 1)
      this.emit('attack', hero, target, {
        hit: true, damage: amount, wand: true, cone: true, charges: cpc, wandLevel: level, typeId: item.typeId,
      }, hero.pos, target.pos)
      this.damage(target, amount, hero, false, { sourceBuff: 'wand:fireblast' })
      if (target.hp <= 0) continue
      this.addBuff(target, 'burning', 8)
      if (cpc === 2) this.addBuff(target, 'cripple', 4)
      if (cpc === 3) {
        target.paralysed = Math.max(target.paralysed, 4)
        this.emit('buff', target, hero, { action: 'paralysis', turns: 4 }, target.pos, hero.pos)
      }
    }
    ;(item as Mutable<ItemState>).charges = charges - cpc
    // `Wand.wandUsed`: MagicCharge detaches unless this cast applied it.
    this.consumeMagicCharge(item, charges - cpc, false)
    this.emit('terrain', hero, null, { action: 'fireblast', cell: collision, charges: cpc, cells: [...cone.cells] }, hero.pos, collision)
    this.spend(hero, 1)
  }

/**
   * `Wand.WandCharger.act` (Wand.java L803-L878): base progress
   * `1/(10 + 40*0.875^missing)` multiplied by `RingOfEnergy`, plus
   * `0.25 * Recharging.remainder()` per active Recharging buff. Magic immunity
   * suppresses the whole recharge; a locked floor only suppresses the base
   * rate (`Regeneration.regenOn`). Fractional progress is per wand and resets
   * when the wand reaches its cap.
   */
export function rechargeWandsImpl(this: Engine): void {
    const systems = this.w.systems as Mutable<ComponentState>[]
    const buff = systems.find(component => component.typeId === 'engine:recharging')
    const rechargingTurns = buff ? Math.max(0, Number(buff.data.turns ?? 0)) : 0
    if (this.hasBuff(this.w.hero, 'buff:magic-immune')) {
      if (buff) buff.data.turns = Math.max(0, rechargingTurns - 1)
      if (buff && Number(buff.data.turns ?? 0) <= 0) this.w.systems = this.w.systems.filter(component => component !== buff)
      return
    }
    const regenerationOn = lockedFloorAllowsRegeneration(this.survival())
    const energyRing = this.w.items.find(entry => entry.id === this.w.hero.equipment.ring)
    const energyDefinition = energyRing ? this.dep.definitions.get(energyRing.typeId) as ItemDefinition | undefined : undefined
    const energyMultiplier = energyRing && energyDefinition?.ring?.effect === 'energy'
      ? wandChargeMultiplier(1 + Math.max(0, energyRing.level) + this.spiritRingLevel('energy'), this.w.hero.heroClass, pointsInTalent(this.w.hero.talents, 'light-reading'))
      : 1
    for (const raw of this.w.items) {
      if (raw.location.kind !== 'inventory' && raw.location.kind !== 'equipped') continue
      const definition = this.dep.definitions.get(raw.typeId) as ItemDefinition | undefined
      const wand = definition?.kind === 'item' ? definition.wand : undefined
      if (!wand) continue
      const item = raw as Mutable<ItemState>
      const max = this.wandMaxCharges(item, definition!)
      const charger = item.components.find(component => component.typeId === 'content:wand-charger') as Mutable<ComponentState> | undefined
      if ((item.charges ?? 0) >= max) {
        if (charger) charger.data.partial = 0
        continue
      }
      const missing = max - (item.charges ?? 0)
      const partial = (Number(charger?.data.partial) || 0) + wandChargeGain({ missingCharges: missing, regenerationOn, energyMultiplier, rechargingTurns })
      const gained = Math.floor(partial)
      if (charger) charger.data.partial = partial - gained
      item.charges = Math.min(max, (item.charges ?? 0) + gained)
      if ((item.charges ?? 0) >= max && charger) charger.data.partial = 0
    }
    if (buff) buff.data.turns = Math.max(0, rechargingTurns - 1)
    if (buff && Number(buff.data.turns ?? 0) <= 0) this.w.systems = this.w.systems.filter(component => component !== buff)
  }
