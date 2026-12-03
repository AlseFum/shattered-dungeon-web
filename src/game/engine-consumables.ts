/**
 * Food, potions, elixirs and brews — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { HORN_OF_PLENTY_TYPE_ID, HORN_MESSAGE_KEYS } from './artifact-horn'
import { requireRule, RuleError } from './validation'
import { type ItemDefinition, isBlandfruitPotionType } from './content'
import { ITEM_IDS } from './content-ids'
import { randomMobLootUsingDefaults } from './mob-loot'
import { eatFood } from './survival'
import { CHALLENGE_BITS, potionOfShieldingApply } from './challenges'
import { foodEatingTime, FOOD_TIME_TO_EAT, pointsInTalent } from './talents'
import { spendTime } from './scheduler'
import { type ItemState, type Mutable, type HeroState, type CharState, type ActorState, type JsonObject, type ContentId, type Cell, type ComponentState, type ItemId } from './contracts'
import { cloakChargeCap, cloakNormalizeCharge } from './artifact-cloak'
import { experienceForLevel } from './combat'
import { equippedRingBuffedBonus } from './ring-bonus'
import { TRINKET_IDS, vialOfBloodPotionHealing, vialOfBloodWaterskinDropsNeeded } from './trinkets'
import { UNSTABLE_POTION_DECK, UNSTABLE_MUST_THROW, UNSTABLE_CAN_THROW } from './engine-constants'
import { ballistica, BallisticaFlags, trueDistance, neighbours4 } from './grid'
import { coneAoe } from './cone'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'

export function eatImpl(this: Engine, id: string): void {
    const item = this.owned(id)
    if (item.typeId === HORN_OF_PLENTY_TYPE_ID) {
      // The generic `eat` command maps to HornOfPlenty.AC_EAT. SNACK and STORE
      // use the `use` command's action field (see useItem).
      const horn = this.wornHorn()
      requireRule(!!horn && horn.item.id === item.id, 'invalid-target', 'Equip the horn of plenty first')
      requireRule(Math.trunc(Number(horn!.data.data.charge ?? 0)) > 0, 'invalid-target', 'The horn has no food in it')
      this.hornEat(horn!, false)
      return
    }
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    requireRule((definition?.food !== undefined || item.typeId === 'item:food') && item.location.kind === 'inventory', 'unimplemented', `Food effect ${item.typeId} is not implemented`)
    requireRule(item.components.some(c => c.typeId === 'content:food') || item.components.length === 0, 'unimplemented', 'Food codec is unsupported')
    // `Blandfruit.execute(AC_EAT)` with no potionAttrib only warns and returns:
    // no detach, no eating time, no talent trigger.
    const blandfruitPotion = item.typeId === ITEM_IDS.blandfruit ? this.blandfruitPotionType(item) : null
    if (item.typeId === ITEM_IDS.blandfruit && blandfruitPotion === null) {
      this.emit('log', this.w.hero, null, { action: 'blandfruit-raw', messageKey: 'items.food.blandfruit.raw' }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    const rawEnergy = definition?.food?.energy ?? 300
    // `Food.satisfy` (Food.java L114-L127): NO_FOOD divides the food value by 3
    // (inside survival.eatFood), then a cursed, equipped horn steals 33% of it.
    // MagicImmune would suppress the HornOfPlenty buff upstream; this port has
    // no MagicImmune buff model. With both active the 0.67 multiply happens
    // before the /3 divide (same float order as the original Web slice).
    const cursedHorn = this.wornHorn()?.item.cursed === true
    const foodEnergy = cursedHorn ? Math.fround(rawEnergy * Math.fround(0.67)) : rawEnergy
    if (cursedHorn) {
      this.emit('log', this.w.hero, null, { action: 'cursed-horn', messageKey: HORN_MESSAGE_KEYS.cursedHunger }, this.w.hero.pos, this.w.hero.pos)
    }
    const result = eatFood(this.survival(), { target: { hp: this.w.hero.hp, ht: this.w.hero.ht, shielding: this.w.hero.shielding }, now: this.w.scheduler.now, energy: foodEnergy, noFoodChallenge: this.hasChallenge(CHALLENGE_BITS.NO_FOOD) })
    requireRule(result.ok, result.ok ? 'invalid-save' : result.error.code, result.ok ? '' : result.error.message)
    // Food.eatingTime is item/talent state, not Hunger state: survival.eatFood models
    // satisfy() and reports the base 3 ticks. Re-time the same result here (including
    // the food-eaten payload) so both layers agree on Food.eatingTime.
    const actionTime = foodEatingTime(definition?.food?.eatingTime ?? FOOD_TIME_TO_EAT, this.w.hero.talents)
    const eaten = {
      ...result,
      actionTime,
      events: result.events.map(entry => entry.type === 'food-eaten' ? { ...entry, data: { ...entry.data, actionTime } } : entry),
    }
    this.consume(item, 'eat'); this.commitSurvival(eaten); this.stats().foodEaten++
    // `Food.execute(AC_EAT)` calls `hero.sprite.operate(hero.pos)` before the
    // eating-time spend; presentation only.
    this.emit('item', this.w.hero, null, { action: 'eat', animation: 'operate', itemId: item.id, typeId: item.typeId }, this.w.hero.pos, this.w.hero.pos)
    // `FrozenCarpaccio.satisfy` / `PhantomMeat.satisfy` / `SupplyRation.satisfy`
    // run inside satisfy(), after the base hunger reduction and before
    // `hero.spend(eatingTime())`.
    this.applyFoodSatisfyEffect(item.typeId)
    if (item.typeId === ITEM_IDS.berries) {
      const count = (this.w.hero.berrySeedCounter ?? 0) + 1
      if (count >= 2) {
        const draw = randomMobLootUsingDefaults(this.random, 'SEED', this.map().depth)
        this.spawnItem(draw.contentId as ContentId, this.w.hero.pos, 1)
        this.w.hero.berrySeedCounter = 0
        this.emit('item', this.w.hero, null, { action: 'berry-seed', typeId: draw.contentId }, this.w.hero.pos, this.w.hero.pos)
      } else {
        this.w.hero.berrySeedCounter = count
      }
    }
    // Food.java L87-L91 spends eatingTime() before Talent.onFoodEaten. Spending first
    // also keeps a meal talent's own haste (Invigorating Meal) from shortening its meal.
    const frozenAtEat = this.timeFreezeActive()
    this.spend(this.w.hero, eaten.actionTime)
    // `Food.execute` calls `hero.spend(eatingTime())` directly (Food.java L87), so
    // eating time is never scaled by speed(). Keep spend()'s bookkeeping but pin
    // the exact action time under Haste/Slow; WarriorFoodImmunity uses the result.
    // TimeFreeze already redirected the spend to `processTime` and must not get
    // an extra manual time jump.
    if (!frozenAtEat) this.w.hero.time = spendTime(this.w.scheduler.now, eaten.actionTime)
    // `Talent.onFoodEaten(hero, rawEnergy, foodSource)`; the ported talents do not
    // read foodVal, and the horn's own EAT path skips its own artifact recharge.
    this.applyOnFoodEaten(rawEnergy, false)
    // `Blandfruit.execute` applies the imbuement AFTER super.execute (which
    // includes the eating time spend and Talent.onFoodEaten).
    if (blandfruitPotion !== null) this.applyBlandfruitPotion(blandfruitPotion)
  }

/** `Blandfruit.potionAttrib`, or null for the raw fruit. */
export function blandfruitPotionTypeImpl(this: Engine, item: ItemState): string | null {
    const component = item.components.find(entry => entry.typeId === 'content:blandfruit')
    const potion = component?.data.potion
    return isBlandfruitPotionType(potion) ? potion : null
  }

/**
   * `FrozenCarpaccio.satisfy`: `Random.Int(5)`; 0 invisibility (refresh to 20),
   * 1 Barkskin HT/4 interval 1, 2 healing-potion cure, 3 heal HT/4, 4 nothing.
   */
export function frozenCarpaccioEffectImpl(this: Engine): void {
    const hero = this.w.hero
    switch (this.random.Int(5)) {
      case 0:
        hero.invisible = Math.max(hero.invisible, 20)
        this.emit('buff', hero, null, { action: 'invisibility', turns: hero.invisible }, hero.pos, hero.pos)
        break
      case 1:
        this.applyBarkskin(hero, Math.trunc(hero.ht / 4), 1)
        break
      case 2:
        this.cureActor(hero)
        break
      case 3: {
        const healed = Math.min(hero.ht - hero.hp, Math.trunc(hero.ht / 4))
        if (healed > 0) { hero.hp += healed; this.emit('heal', hero, hero, { action: 'frozen-carpaccio', amount: healed }, hero.pos, hero.pos) }
        break
      }
      default:
        break
    }
  }

/** `PhantomMeat.satisfy`: Barkskin, invisibility, heal and cure all at once. */
export function phantomMeatEffectImpl(this: Engine): void {
    const hero = this.w.hero
    this.applyBarkskin(hero, Math.trunc(hero.ht / 4), 1)
    hero.invisible = Math.max(hero.invisible, 20)
    this.emit('buff', hero, null, { action: 'invisibility', turns: hero.invisible }, hero.pos, hero.pos)
    const healed = Math.min(hero.ht - hero.hp, Math.trunc(hero.ht / 4))
    if (healed > 0) { hero.hp += healed; this.emit('heal', hero, hero, { action: 'phantom-meat', amount: healed }, hero.pos, hero.pos) }
    this.cureActor(hero)
  }

/**
   * `SupplyRation.satisfy`: heal 5, then `CloakOfShadows.directCharge(1)` for a
   * carried (or worn) cloak. `ScrollOfRecharging.charge` is a particle burst
   * only upstream, so it has no gameplay effect to apply.
   */
export function supplyRationEffectImpl(this: Engine): void {
    const hero = this.w.hero
    const healed = Math.min(hero.ht - hero.hp, 5)
    if (healed > 0) { hero.hp += healed; this.emit('heal', hero, hero, { action: 'supply-ration', amount: healed }, hero.pos, hero.pos) }
    const cloak = this.w.items.find(item => item.typeId === ITEM_IDS.cloakOfShadows
      && ((item.location.kind === 'inventory' && item.location.ownerId === hero.id)
        || (item.location.kind === 'equipped' && item.location.ownerId === hero.id))) as Mutable<ItemState> | undefined
    if (!cloak) return
    const data = this.artifactComponent(cloak)
    if (!data) return
    const cap = cloakChargeCap(cloak.level)
    data.data.charge = Math.min(cap, cloakNormalizeCharge(cloak.level, data.data.charge) + 1)
    this.emit('buff', hero, null, { action: 'supply-ration-cloak', itemId: cloak.id, charge: data.data.charge, chargeCap: cap }, hero.pos, hero.pos)
  }

export function applyFoodSatisfyEffectImpl(this: Engine, typeId: string): void {
    if (typeId === ITEM_IDS.frozenCarpaccio) this.frozenCarpaccioEffect()
    else if (typeId === ITEM_IDS.phantomMeat) this.phantomMeatEffect()
    else if (typeId === ITEM_IDS.supplyRation) this.supplyRationEffect()
    // `MeatPie.satisfy`: super.satisfy then `Buff.affect(hero, WellFed).reset()`.
    else if (typeId === ITEM_IDS.meatPie) this.attachWellFed()
  }

/**
   * `Blandfruit.execute`: `potionAttrib.apply(hero)` after the meal. The
   * anonymous potion's `apply` is the same as drinking it: direct buffs/cures
   * for the drinkable potions, `shatter(hero.pos)` for the throw-only ones.
   */
export function applyBlandfruitPotionImpl(this: Engine, potion: string): void {
    const hero = this.w.hero
    this.emit('log', hero, null, { action: 'blandfruit-effect', potion }, hero.pos, hero.pos)
    if (potion === ITEM_IDS.potionOfHealing) {
      this.potionOfHealingEffect(hero)
      return
    }
    if (potion === ITEM_IDS.potionOfStrength) {
      hero.strength++
      this.emit('buff', hero, null, { action: 'strength', strength: hero.strength }, hero.pos, hero.pos)
      return
    }
    if (potion === ITEM_IDS.potionOfInvisibility) {
      hero.invisible += 20
      this.emit('buff', hero, null, { action: 'invisibility', turns: hero.invisible, source: 'item:potion-of-invisibility' }, hero.pos, hero.pos)
      return
    }
    if (potion === ITEM_IDS.potionOfHaste) {
      this.prolongBuff(hero, 'haste', 20)
      return
    }
    if (potion === ITEM_IDS.potionOfMindVision) {
      hero.mindVision = (hero.mindVision ?? 0) + 20
      this.emit('buff', hero, null, { action: 'mind-vision', turns: hero.mindVision }, hero.pos, hero.pos)
      return
    }
    if (potion === ITEM_IDS.potionOfLevitation) {
      hero.levitating = (hero.levitating ?? 0) + 20
      this.emit('buff', hero, null, { action: 'levitation', turns: hero.levitating }, hero.pos, hero.pos)
      return
    }
    if (potion === ITEM_IDS.potionOfPurity) {
      hero.purityTurns = (hero.purityTurns ?? 0) + 20
      this.emit('buff', hero, null, { action: 'purity', turns: 20 }, hero.pos, hero.pos)
      return
    }
    if (potion === ITEM_IDS.potionOfExperience) {
      this.chargeHornOnExperience(experienceForLevel(hero.level))
      hero.experience += experienceForLevel(hero.level)
      while (hero.experience >= experienceForLevel(hero.level)) {
        if (hero.level >= 30) { hero.experience = 0; this.emit('log', hero, null, { action: 'level-cap' }); break }
        hero.experience -= experienceForLevel(hero.level)
        this.heroLevelUp()
        this.emit('log', hero, null, { action: 'level-up', level: hero.level })
      }
      return
    }
    // Liquid Flame / Toxic Gas / Paralytic Gas / Frost: `Potion.apply` shatters
    // the anonymous potion at the hero's cell.
    this.shatterPotion(hero.pos, potion)
  }

/**
   * `Talent.onFoodEaten` (Talent.java L587-L...) for the talents ported in
   * talents.ts. Runs after `hero.spend(eatingTime())`. `sourceIsHorn` mirrors
   * `ArtifactRecharge.ignoreHornOfPlenty`: eating from the horn must not recharge
   * the horn itself (mystical/enlightening meal).
   */
export function applyOnFoodEatenImpl(this: Engine, _foodVal: number, sourceIsHorn: boolean): void {
    const energizing = pointsInTalent(this.w.hero.talents, 'energizing-meal')
    if (energizing > 0) { this.addRechargingTurns(2 + 3 * energizing); this.emit('buff', this.w.hero, null, { action: 'energizing-meal', turns: 2 + 3 * energizing }, this.w.hero.pos, this.w.hero.pos) }
    const satiated = pointsInTalent(this.w.hero.talents, 'satiated-spells')
    if (satiated > 0) (this.w.hero as Mutable<HeroState>).satiatedShield = 1 + 2 * satiated
    const enlightening = pointsInTalent(this.w.hero.talents, 'enlightening-meal')
    if (enlightening > 0) {
      this.addRechargingTurns(1 + enlightening)
      if (!sourceIsHorn) {
        const artifactId = this.w.hero.equipment.artifact
        const artifact = artifactId ? this.w.items.find(entry => entry.id === artifactId) : undefined
        const definition = artifact ? this.dep.definitions.get(artifact.typeId) as ItemDefinition | undefined : undefined
        const data = artifact ? this.artifactComponent(artifact) : undefined
        if (artifact && data && definition?.artifact) {
          this.artifactRechargeFromMeal(artifact as Mutable<ItemState>, data, definition.artifact, 1 + enlightening)
        }
      }
      this.emit('buff', this.w.hero, null, { action: 'enlightening-meal', turns: 1 + enlightening }, this.w.hero.pos, this.w.hero.pos)
    }
    const mystical = pointsInTalent(this.w.hero.talents, 'mystical-meal')
    if (mystical > 0 && !sourceIsHorn) {
      const artifactId = this.w.hero.equipment.artifact
      const artifact = artifactId ? this.w.items.find(entry => entry.id === artifactId) : undefined
      const definition = artifact ? this.dep.definitions.get(artifact.typeId) as ItemDefinition | undefined : undefined
      const data = artifact ? this.artifactComponent(artifact) : undefined
      if (artifact && data && definition?.artifact) {
        this.artifactRechargeFromMeal(artifact as Mutable<ItemState>, data, definition.artifact, 1 + 2 * mystical)
        this.emit('buff', this.w.hero, null, { action: 'mystical-meal', charge: Number(data.data.charge ?? 0) }, this.w.hero.pos, this.w.hero.pos)
      }
    }
    const empowering = pointsInTalent(this.w.hero.talents, 'empowering-meal')
    if (empowering > 0) { (this.w.hero as Mutable<HeroState>).wandEmpowerUses = 3; (this.w.hero as Mutable<HeroState>).wandEmpowerBonus = 1 + empowering }
    const focusedMeal = pointsInTalent(this.w.hero.talents, 'focused-meal')
    if (focusedMeal > 0) (this.w.hero as Mutable<HeroState>).physicalEmpowerUses = 1
    const strengthening = pointsInTalent(this.w.hero.talents, 'strengthening-meal')
    if (strengthening > 0) (this.w.hero as Mutable<HeroState>).physicalEmpowerUses = 1 + strengthening
    const invigorating = pointsInTalent(this.w.hero.talents, 'invigorating-meal')
    if (invigorating > 0) {
      this.prolongBuff(this.w.hero, 'haste', 0.67 + invigorating)
      this.emit('buff', this.w.hero, null, { action: 'invigorating-meal' }, this.w.hero.pos, this.w.hero.pos)
    }
    const heartyMeal = pointsInTalent(this.w.hero.talents, 'hearty-meal')
    if (heartyMeal > 0 && this.w.hero.hp / this.w.hero.ht < 0.334) {
      const healing = Math.min(this.w.hero.ht - this.w.hero.hp, 2 + 2 * heartyMeal)
      this.w.hero.hp += healing
      if (healing > 0) this.emit('heal', this.w.hero, this.w.hero, { amount: healing, action: 'hearty-meal' })
    }
    // `Talent.onFoodEaten` runs after `hero.spend(eatingTime())` and only attaches
    // WarriorFoodImmunity when `hero.cooldown() > 0` (Talent.java L598-L600), so
    // Berry's zero-turn meal grants no window. The deadline is the hero's next
    // ready time (Hero.java L87, L1670).
    if (pointsInTalent(this.w.hero.talents, 'iron-stomach') > 0 && this.w.hero.time > this.w.scheduler.now) {
      (this.w.hero as Mutable<HeroState>).foodImmunityUntil = this.w.hero.time
    }
  }

/**
   * `PotionOfHealing.cure` + `heal`: shared by the potion, Honeyed Healing,
   * RegrowthBomb, Blandfruit and UnstableBrew. `NO_HEALING` replaces the heal
   * with `pharmacophobiaProc` ONLY for the hero (`ch == Dungeon.hero`); other
   * characters still heal normally. `cure` runs first, so the poison survives.
   */
export function potionOfHealingEffectImpl(this: Engine, target: Mutable<CharState>): void {
    if (!target.active || target.hp <= 0) return
    const cureTypes = ['buff:poison', 'buff:cripple', 'buff:weakness', 'buff:vulnerable', 'buff:bleeding', 'buff:blindness', 'buff:vertigo', 'buff:drowsy', 'buff:slow']
    for (const buff of this.w.actors.filter(actor => actor.active && cureTypes.includes(actor.typeId) && target.buffIds.includes(actor.id))) {
      buff.active = false
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
    }
    // `PotionOfHealing.heal(Char)`: `if (ch == Dungeon.hero && NO_HEALING)
    // pharmacophobiaProc(Dungeon.hero)`, else the Healing buff. The VialOfBlood
    // multiplier/cap is applied inside `Healing.setHeal`.
    const vialLevel = this.trinketLevel(TRINKET_IDS.vialOfBlood)
    const healing = vialOfBloodPotionHealing({
      level: vialLevel,
      heroMaxHp: target.ht,
      heroLevel: this.w.hero.level,
      challengesMask: target.id === this.w.hero.id ? this.challengeMask() : 0,
    })
    if (healing.mode === 'pharmacophobia') {
      // `Buff.affect(hero, Poison.class).set(4 + hero.lvl/2)`.
      this.addBuff(target, 'poison', healing.poisonAmount)
      return
    }
    this.setHealing(target.id, healing.amount, healing.percentPerTick, 0, vialLevel >= 0 ? vialLevel : -1)
  }

/** `Hunger.satisfy(150)` without walking the food-log/talent path. */
export function satisfyHungerImpl(this: Engine, amount: number): void {
    const hero = this.w.hero
    const state = this.survival()
    const level = Math.max(0, Math.fround(state.hunger.level - amount))
    this.commitSurvival({
      state: { ...state, hunger: { ...state.hunger, level } },
      target: { hp: hero.hp, ht: hero.ht, shielding: hero.shielding },
      events: [], detach: false, inactive: false, skipped: false,
    })
  }

/** `Hero.earnExp` level-up loop used by UnstableBrew's Experience roll. */
export function heroEarnExperienceImpl(this: Engine, amount: number): void {
    const hero = this.w.hero
    this.chargeHornOnExperience(amount)
    hero.experience += amount
    while (hero.experience >= experienceForLevel(hero.level)) {
      if (hero.level >= 30) {
        hero.experience = 0
        this.emit('log', hero, null, { action: 'level-cap' })
        break
      }
      hero.experience -= experienceForLevel(hero.level)
      this.heroLevelUp()
      this.emit('log', hero, null, { action: 'level-up', level: hero.level })
    }
  }

/**
 * `Hero.updateHT`: rebuild `20 + 5*(lvl-1)` under `RingOfMight.HTMultiplier`,
 * then add the active `ElixirOfMight.HTBoost`. Java evaluates the multiplier as
 * a float, so both `pow` and the product round through `Math.fround`.
 */
export function heroHTValueImpl(level: number, boost: number, mightBonus: number): number {
  const base = 20 + 5 * (Math.trunc(level) - 1)
  const multiplier = Math.fround(Math.pow(1.035, mightBonus))
  return Math.round(Math.fround(multiplier * base)) + boost
}

/**
   * `Hero.earnExp`'s `lvl++` block: `HTBoost.onLevelUp()` then `updateHT(true)`.
   * `updateHT` rebuilds the whole value, and only a positive net gain heals HP.
   */
export function heroLevelUpImpl(this: Engine): void {
  const hero = this.w.hero
  hero.level++
  this.levelUpHTBoost()
  // `updateHT(true)` already adds the positive net gain and caps current HP.
  this.recomputeHeroHT(true)
}

/** `ElixirOfMight.HTBoost.boost()` for a remaining-level count. */
export function htBoostAmountImpl(this: Engine, left: number, level: number): number {
    const bonus = Math.round(4 + Math.fround((15 + 5 * level) / 20))
    return Math.round((left * bonus) / 5)
  }

export function htBoostBuffImpl(this: Engine): Mutable<ActorState> | undefined {
    return this.w.actors.find(actor => actor.active && actor.typeId === 'buff:ht-boost' && actor.components[0]?.data.targetId === this.w.hero.id)
  }

/**
 * `HTBoost.onLevelUp()`: decrement the remaining levels, update the component,
 * and detach at zero. `Hero.updateHT(true)` runs afterwards in `heroLevelUp`.
 */
export function levelUpHTBoostImpl(this: Engine): void {
    const hero = this.w.hero
    const buff = this.htBoostBuff()
    if (!buff) return
    const data = buff.components[0]!.data as Mutable<JsonObject>
    const left = Number(data.left ?? 0) - 1
    let next = 0
    if (left > 0) {
      next = this.htBoostAmount(left, hero.level)
      data.left = left
      data.boost = next
    } else {
      buff.active = false
      hero.buffIds = hero.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
      this.w.actors = this.w.actors.filter(actor => actor.id !== buff.id)
    }
    this.emit('buff', hero, null, { action: 'ht-boost-levelup', left: Math.max(0, left), boost: next }, hero.pos, hero.pos)
  }

/** `ElixirOfMight.apply`: reset HTBoost to 5 levels and update HT immediately. */
export function applyHTBoostImpl(this: Engine): void {
    const hero = this.w.hero
    const existing = this.htBoostBuff()
    const next = this.htBoostAmount(5, hero.level)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      data.left = 5
      data.boost = next
    } else {
      const id = this.w.scheduler.nextActorId++
      const buff: Mutable<ActorState> = {
        id, typeId: 'buff:ht-boost', kind: 'buff', levelId: hero.levelId, time: this.w.scheduler.now, priority: -30, active: true,
        components: [{ typeId: 'engine:ht-boost', version: 1, data: { targetId: hero.id, left: 5, boost: next } }],
      }
      this.w.actors.push(buff)
      hero.buffIds.push(id)
      this.w.scheduler.actorOrder.push(id)
    }
    this.recomputeHeroHT(true)
    this.emit('buff', hero, null, { action: 'ht-boost', left: 5, boost: next }, hero.pos, hero.pos)
  }

/**
 * `Hero.updateHT(boostHP)`: the unique source of the hero's max HP. `boostHP`
 * only ever adds the positive delta; current HP is always capped afterwards.
 */
export function recomputeHeroHTImpl(this: Engine, boostHP = false): void {
  const hero = this.w.hero as Mutable<HeroState>
  const before = hero.ht
  const buff = this.htBoostBuff()
  const boost = buff ? Number(buff.components[0]?.data.boost ?? 0) : 0
  hero.ht = Math.max(1, heroHTValueImpl(hero.level, boost, equippedRingBuffedBonus(this.w, 'might')))
  if (boostHP) hero.hp += Math.max(hero.ht - before, 0)
  hero.hp = Math.min(hero.hp, hero.ht)
}

/** `ArcaneArmor.set(5 + lvl/2, 80)`, including its interval comparison. */
export function applyArcaneArmorImpl(this: Engine, target: Mutable<CharState>): void {
    const value = 5 + Math.trunc(this.w.hero.level / 2)
    const interval = 80
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:arcane-armor' && actor.components[0]?.data.targetId === target.id)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      const oldLevel = Number(data.level ?? 0)
      const oldInterval = Number(data.interval ?? 1)
      if (Math.sqrt(oldInterval) * oldLevel < Math.sqrt(interval) * value) {
        data.level = value
        data.interval = interval
        // `spend(time - cooldown() - 1)` on the already-attached actor.
        existing.time = this.w.scheduler.now + interval - 1
      }
      this.emit('buff', target, null, { action: 'arcane-armor', level: Number(data.level), interval: Number(data.interval) }, target.pos, target.pos)
      return
    }
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId: 'buff:arcane-armor', kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now + interval - 1, priority: -30, active: true,
      components: [{ typeId: 'engine:arcane-armor', version: 1, data: { targetId: target.id, level: value, interval } }],
    }
    this.w.actors.push(buff)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'arcane-armor', level: value, interval }, target.pos, target.pos)
  }

/** UnstableBrew.potionChances weighted roll, with its two reroll filters. */
export function rollUnstablePotionImpl(this: Engine, mode: 'drink' | 'shatter'): ContentId {
    // `UnstableBrew.apply` zeroes the Healing weight only for a drink under
    // NO_HEALING, then restores it; `shatter` never edits the deck.
    const noHealingDrink = mode === 'drink' && this.hasChallenge(CHALLENGE_BITS.NO_HEALING)
    const weights = UNSTABLE_POTION_DECK.map(entry =>
      noHealingDrink && entry.typeId === 'item:potion-of-healing' ? 0 : entry.weight)
    for (let attempt = 0; attempt < 100; attempt++) {
      const index = this.random.chances(weights)
      if (index < 0) break
      const typeId = UNSTABLE_POTION_DECK[index]!.typeId
      if (mode === 'drink') {
        if (!UNSTABLE_MUST_THROW.has(typeId)) return typeId
      } else if (UNSTABLE_MUST_THROW.has(typeId) || UNSTABLE_CAN_THROW.has(typeId)) {
        return typeId
      }
    }
    // All positive weights guarantee a usable result; this is unreachable.
    throw new RuleError('unimplemented', 'UnstableBrew deck produced no usable potion')
  }

/** `Potion.apply(hero)` for the anonymous UnstableBrew roll (no item is created). */
export function applyUnstablePotionToHeroImpl(this: Engine, typeId: ContentId): void {
    const hero = this.w.hero
    switch (typeId) {
      case 'item:potion-of-healing':
        this.potionOfHealingEffect(hero)
        return
      case 'item:potion-of-mind-vision':
        hero.mindVision = (hero.mindVision ?? 0) + 20
        this.emit('buff', hero, null, { action: 'mind-vision', turns: hero.mindVision }, hero.pos, hero.pos)
        return
      case 'item:potion-of-haste':
        this.prolongBuff(hero, 'haste', 20)
        return
      case 'item:potion-of-invisibility':
        hero.invisible = Math.max(0, hero.invisible) + 20
        this.emit('buff', hero, null, { action: 'invisibility', turns: hero.invisible, source: 'item:potion-of-invisibility' }, hero.pos, hero.pos)
        return
      case 'item:potion-of-levitation':
        hero.levitating = (hero.levitating ?? 0) + 20
        this.emit('buff', hero, null, { action: 'levitation', turns: hero.levitating }, hero.pos, hero.pos)
        return
      case 'item:potion-of-purity':
        hero.purityTurns = (hero.purityTurns ?? 0) + 20
        this.emit('buff', hero, null, { action: 'purity', turns: 20 }, hero.pos, hero.pos)
        return
      case 'item:potion-of-experience':
        this.heroEarnExperience(experienceForLevel(hero.level))
        return
      default:
        throw new RuleError('unimplemented', `UnstableBrew rolled unsupported potion ${typeId}`)
    }
  }

export function drinkBrewImpl(this: Engine, item: Mutable<ItemState>, stats: NonNullable<ItemDefinition['brew']>): void {
    if (!stats.canDrink) throw new RuleError('invalid-target', 'This brew can only be thrown')
    // `Potion.drink`: detach, spend one turn, then `apply`.
    this.consume(item, 'drink')
    this.spend(this.w.hero, 1)
    const chosen = this.rollUnstablePotion('drink')
    this.applyUnstablePotionToHero(chosen)
    this.emit('item', this.w.hero, null, { action: 'unstable-brew', mode: 'drink', typeId: chosen }, this.w.hero.pos, this.w.hero.pos)
  }

export function drinkElixirImpl(this: Engine, item: Mutable<ItemState>, stats: NonNullable<ItemDefinition['elixir']>): void {
    const hero = this.w.hero
    this.consume(item, 'drink')
    this.spend(hero, 1)
    switch (stats.effect) {
      case 'aquatic-rejuvenation': {
        this.upsertTimedBuff(hero, 'buff:aqua-healing', 'engine:aqua-healing', Math.round(hero.ht * 1.5), {}, 'max')
        this.emit('buff', hero, null, { action: 'aqua-healing', left: Math.round(hero.ht * 1.5) }, hero.pos, hero.pos)
        return
      }
      case 'arcane-armor':
        this.applyArcaneArmor(hero)
        return
      case 'dragons-blood':
        this.removeBuffType(hero, 'buff:burning')
        this.upsertTimedBuff(hero, 'buff:fire-imbue', 'engine:fire-imbue', 50)
        this.emit('buff', hero, null, { action: 'fire-imbue', turns: 50 }, hero.pos, hero.pos)
        return
      case 'feather-fall':
        this.upsertTimedBuff(hero, 'buff:feather-fall', 'engine:feather-fall', 50, {}, 'add')
        this.emit('log', hero, null, { action: 'feather-fall', messageKey: 'items.potions.elixirs.elixiroffeatherfall.light' }, hero.pos, hero.pos)
        return
      case 'honeyed-healing':
        this.potionOfHealingEffect(hero)
        this.satisfyHunger(150)
        this.applyOnFoodEaten(150, false)
        return
      case 'icy-touch':
        this.removeBuffType(hero, 'buff:frost')
        this.removeBuffType(hero, 'buff:chill')
        this.upsertTimedBuff(hero, 'buff:frost-imbue', 'engine:frost-imbue', 50, {}, 'add')
        this.emit('buff', hero, null, { action: 'frost-imbue', turns: 50 }, hero.pos, hero.pos)
        return
      case 'might':
        hero.strength++
        this.applyHTBoost()
        this.emit('buff', hero, null, { action: 'strength', strength: hero.strength }, hero.pos, hero.pos)
        return
      case 'toxic-essence':
        this.removeBuffType(hero, 'buff:poison')
        this.upsertTimedBuff(hero, 'buff:toxic-imbue', 'engine:toxic-imbue', 50)
        this.emit('buff', hero, null, { action: 'toxic-imbue', turns: 50 }, hero.pos, hero.pos)
        this.emit('buff', hero, null, { action: 'poison-splash', count: 10 }, hero.pos, hero.pos)
        return
    }
  }

/**
   * `Brew.shatter` for the five non-Aqua brews and `Elixir.shatter` for every
   * elixir except the Honeyed healing branch that `shatterPotion` owns.
   */
export function throwBrewImpl(this: Engine, item: Mutable<ItemState>, cell: Cell): void {
    const hero = this.w.hero
    const map = this.map()
    requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
    requireRule(!!map.heroFov[cell], 'invalid-target', 'Target cell is not visible')
    const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit, hasChar: (candidate: number) => this.occupied(hero.id).includes(candidate) }
    const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, world)
    const landing = shot.collisionPos
    if (item.typeId === 'item:aqua-brew') {
      // `AquaBrew.shatter`: GeyserTrap at the collision, with the centre knock
      // direction taken from the trajectory past the landing cell when present.
      const aim = ballistica(hero.pos, landing, BallisticaFlags.STOP_TARGET, world)
      const centerDirection = aim.path[aim.dist + 1]
      this.consume(item, 'throw')
      this.geyserTrap(landing, centerDirection)
    } else {
      this.consume(item, 'throw')
      // `Brew extends Potion`: every brew except AquaBrew presses the landing
      // cell before shattering (`Potion.onThrow`).
      this.pressCell(landing, true)
      this.shatterPotion(landing, item.typeId)
    }
    this.emit('item', hero, null, { action: 'shatter', itemId: item.id, typeId: item.typeId, cell: landing }, hero.pos, landing)
    this.spend(hero, 1)
  }

export function throwElixirImpl(this: Engine, item: Mutable<ItemState>, cell: Cell): void {
    const hero = this.w.hero
    const map = this.map()
    requireRule(this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Target must be a different map cell')
    requireRule(!!map.heroFov[cell], 'invalid-target', 'Target cell is not visible')
    const shot = ballistica(hero.pos, cell, BallisticaFlags.PROJECTILE, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: c => this.occupied(hero.id).includes(c),
    })
    const landing = shot.collisionPos
    this.consume(item, 'throw')
    this.pressCell(landing, true)
    this.shatterPotion(landing, item.typeId)
    this.emit('item', hero, null, { action: 'shatter', itemId: item.id, typeId: item.typeId, cell: landing }, hero.pos, landing)
    this.spend(hero, 1)
  }

export function drinkImpl(this: Engine, id: string, cell?: Cell): void {
    const item = this.owned(id)
    if (item.typeId === 'item:waterskin') {
      const component = item.components.find(entry => entry.typeId === 'content:waterskin')
      const volume = Number(component?.data.volume ?? 0)
      const maxVolume = Number(component?.data.maxVolume ?? 20)
      requireRule(volume > 0, 'invalid-target', 'Waterskin is empty')
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      const timeToDrink = definition?.waterskin?.timeToDrink ?? 1
      const hero = this.w.hero
      const missing = Math.max(0, hero.ht - hero.hp) / hero.ht
      // Waterskin.AC_DRINK: 20 drops for a full heal, scaled back by the vial
      // multiplier when more than one drop is needed, plus extra drops for the
      // Shielding Dew barrier, then gated to 1..volume.
      const vialLevel = this.trinketLevel(TRINKET_IDS.vialOfBlood)
      const dew = pointsInTalent(hero.talents, 'shielding-dew')
      const dropsInfo = vialOfBloodWaterskinDropsNeeded({
        level: vialLevel,
        missingHealthPercent: missing,
        ...(dew > 0 ? { shield: { talentPoints: dew, currentShield: hero.shielding ?? 0, heroMaxHp: hero.ht } } : {}),
      })
      const drops = Math.max(1, Math.min(volume, Math.ceil(dropsInfo.dropsNeeded - 0.01)))
      const beforeHp = hero.hp
      // `Dewdrop.consumeDew(dropsToConsume, hero, true)`: the forced drink always
      // succeeds, so the volume is spent even at full health.
      const drunk = this.consumeDew(drops, true)
      ;(component as Mutable<ComponentState>).data.volume = Math.max(0, Math.min(maxVolume, volume - drops))
      this.spend(hero, timeToDrink)
      this.emit('item', hero, null, { action: 'drink', animation: 'operate', itemId: item.id, typeId: item.typeId, identified: true })
      // `Catalog.countUses(Dewdrop.class, dropsToConsume)` inside the successful
      // branch: the skin itself is never counted (`Waterskin.java:119`).
      if (drunk) this.emit('item', hero, null, { action: 'catalog-use', itemId: item.id, typeId: ITEM_IDS.dewdrop, uses: drops }, hero.pos, hero.pos)
      if (hero.hp > beforeHp) this.emit('heal', hero, hero, { amount: hero.hp - beforeHp })
      return
    }
    const earlyDefinition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (earlyDefinition?.brew) {
      this.drinkBrew(item, earlyDefinition.brew)
      return
    }
    if (earlyDefinition?.elixir) {
      this.drinkElixir(item, earlyDefinition.elixir)
      return
    }
    if (item.typeId === 'item:potion-of-strength') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.w.hero.strength++; this.random.Float(); return
    }
    if (item.typeId === 'item:potion-of-experience') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      // PotionOfExperience.apply -> Hero.earnExp(hero.maxExp(), ...): percent = 1.
      this.chargeHornOnExperience(experienceForLevel(this.w.hero.level))
      this.w.hero.experience += experienceForLevel(this.w.hero.level)
      while (this.w.hero.experience >= experienceForLevel(this.w.hero.level)) {
        if (this.w.hero.level >= 30) {
          // Upstream grants Bless at MAX_LEVEL; Bless is not ported.
          this.w.hero.experience = 0
          this.emit('log', this.w.hero, null, { action: 'level-cap' })
          break
        }
        this.w.hero.experience -= experienceForLevel(this.w.hero.level); this.heroLevelUp()
        this.emit('log', this.w.hero, null, { action: 'level-up', level: this.w.hero.level })
      }
      return
    }
    if (item.typeId === 'item:potion-of-levitation') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.w.hero.levitating = (this.w.hero.levitating ?? 0) + 20
      this.emit('buff', this.w.hero, null, { action: 'levitation', turns: this.w.hero.levitating })
      return
    }
    if (item.typeId === 'item:potion-of-cleansing') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.cleanseActor(this.w.hero)
      if (unknown) this.emit('log', this.w.hero, null, { action: 'cleansing' })
      return
    }
    if (item.typeId === 'item:potion-of-purity') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.w.hero.purityTurns = (this.w.hero.purityTurns ?? 0) + 20
      this.emit('buff', this.w.hero, null, { action: 'purity', turns: 20 })
      return
    }
    if (item.typeId === 'item:potion-of-mind-vision') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.w.hero.mindVision = (this.w.hero.mindVision ?? 0) + 20
      this.emit('buff', this.w.hero, null, { action: 'mind-vision', turns: this.w.hero.mindVision })
      return
    }
    if (item.typeId === 'item:potion-of-haste') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.prolongBuff(this.w.hero, 'haste', 20)
      return
    }
    if (item.typeId === 'item:potion-of-invisibility') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      // Invisibility.DURATION = 20 (upstream Buff.prolong stacks).
      this.w.hero.invisible = Math.max(0, this.w.hero.invisible) + 20
      this.emit('buff', this.w.hero, null, { action: 'invisibility', turns: this.w.hero.invisible, source: 'item:potion-of-invisibility' })
      return
    }
    // mustThrowPots: upstream still permits a confirmed drink; `apply()` falls
    // back to shattering the potion at the hero's cell.
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const effect = definition?.potion?.effect
    if (effect === 'shielding') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      // `PotionOfShielding.apply`: NO_HEALING replaces the hero's barrier with
      // `pharmacophobiaProc`; other characters never take that branch.
      const applied = potionOfShieldingApply({
        isHero: true,
        maxHp: this.w.hero.ht,
        heroLevel: this.w.hero.level,
      }, this.challengeMask())
      if (applied.mode === 'pharmacophobia') {
        this.addBuff(this.w.hero, 'poison', applied.poison)
        return
      }
      // `Barrier.setShield` only raises; the potion floats the formula amount,
      // not the possibly-capped barrier.
      this.applyBarrier(this.w.hero, applied.amount)
      this.emit('buff', this.w.hero, null, { action: 'potion-shielding', amount: applied.amount, shielding: this.w.hero.shielding }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (effect === 'earthen-armor') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.applyBarkskin(this.w.hero, 2 + Math.trunc(this.w.hero.level / 3), 50)
      return
    }
    if (effect === 'magical-sight') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      // `MagicalSight.attachTo`: detach Blindness, then grant the 12-tile sense.
      this.removeBuffType(this.w.hero, 'buff:blindness')
      this.attachTimedBuff(this.w.hero, 'buff:magical-sight', 'engine:magical-sight', 50)
      this.refreshVision()
      this.emit('buff', this.w.hero, null, { action: 'magical-sight', turns: 50, range: 12 }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (effect === 'stamina') {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.attachTimedBuff(this.w.hero, 'buff:stamina', 'engine:stamina', 100)
      this.emit('buff', this.w.hero, null, { action: 'stamina', turns: 100 }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (effect === 'mastery') {
      // `PotionOfMastery.drink`: WndBag item selector; no turn or potion is
      // spent until an eligible weapon/armor is chosen.
      const unknown = !item.identified
      this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      const candidates = this.masteryCandidates()
      const requestId = `mastery:${this.w.hero.id}:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: item.id, candidates: [...candidates], cancel: 'allowed' } }
      this.emit('item', this.w.hero, null, { action: 'mastery-select', itemId: item.id, requestId, candidates }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (effect === 'divine-inspiration') {
      // `PotionOfDivineInspiration.drink`: WndOptions with the four talent
      // tiers. Identified on use; the potion is consumed after a tier is picked.
      const unknown = !item.identified
      this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      const boosted = this.divineInspirationTiers()
      const options = ([1, 2, 3, 4] as const).filter(tier => !boosted.includes(tier))
      if (options.length === 0) {
        this.consume(item, 'drink')
        this.spend(this.w.hero, 1)
        this.emit('log', this.w.hero, null, { action: 'divine-no-more-points', messageKey: 'items.potions.exotic.potionofdivineinspiration.no_more_points' })
        return
      }
      const requestId = `divine:${this.w.hero.id}:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'talent-tier', requestId, itemId: item.id, options: [...options], boosted: [...boosted], cancel: 'allowed' } }
      this.emit('item', this.w.hero, null, { action: 'divine-tier-select', itemId: item.id, requestId, options }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (effect === 'dragons-breath') {
      requireRule(cell !== undefined && this.validCell(cell) && this.map().heroFov[cell] === true,
        'invalid-target', 'Dragon\'s Breath requires a visible target cell')
      const unknown = !item.identified
      this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.consume(item, 'drink')
      this.spend(this.w.hero, 1)
      this.dragonsBreath(cell!)
      return
    }
    if (['frost', 'toxic-gas', 'paralytic-gas', 'liquid-flame', 'corrosive-gas', 'snap-freeze', 'shrouding-fog', 'storm-clouds'].includes(effect ?? '')) {
      const unknown = !item.identified
      this.consume(item, 'drink'); this.spend(this.w.hero, 1)
      // `Potion.apply` shatters at the hero's cell; overridden shatter methods
      // identify because the hero's own cell is in FOV.
      this.shatterPotion(this.w.hero.pos, item.typeId)
      this.identifyType(item)
      if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      this.emit('item', this.w.hero, null, { action: 'shatter', itemId: item.id, typeId: item.typeId, identified: true, cell: this.w.hero.pos }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    requireRule(item.typeId === 'item:potion-of-healing', 'unimplemented', `Potion effect ${item.typeId} is not implemented`)
    requireRule(this.w.hero.buffIds.every(id => ['buff:healing', 'buff:bleeding', 'buff:ooze', 'buff:poison', 'buff:burning', 'buff:weakness', 'buff:vulnerable', 'buff:cripple', 'buff:blindness', 'buff:drowsy', 'buff:slow', 'buff:chill', 'buff:charm', 'buff:hex', 'buff:haste', 'buff:vertigo', 'buff:daze', 'buff:hunger', 'buff:regeneration', 'buff:warrior-shield', 'buff:locked-floor', 'buff:ascension-challenge', 'buff:ascension-buff-blocker'].includes(this.w.actors.find(a => a.id === id)?.typeId ?? '')), 'unimplemented', 'Healing cure requires unsupported buff codec')
    const unknown = !item.identified
    this.consume(item, 'drink'); this.spend(this.w.hero, 1); this.identifyType(item)
    if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
    const cureTypes = ['buff:poison', 'buff:cripple', 'buff:weakness', 'buff:vulnerable', 'buff:bleeding', 'buff:blindness', 'buff:vertigo', 'buff:drowsy', 'buff:slow']
    for (const buff of this.w.actors.filter(a => a.active && cureTypes.includes(a.typeId) && this.w.hero.buffIds.includes(a.id))) {
      buff.active = false; this.w.hero.buffIds = this.w.hero.buffIds.filter(id => id !== buff.id); this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
    }
    this.potionOfHealingEffect(this.w.hero)
    this.random.Float()
  }

/**
   * `PotionOfMastery.itemSelector`: carried (not equipped) melee weapons and
   * armor that do not already have `masteryPotionBonus`. SpiritBow is a
   * MissileWeapon and owns no `content:weapon` component, so it is excluded.
   */
export function masteryCandidatesImpl(this: Engine): readonly ItemId[] {
    return this.w.hero.inventory.filter(id => {
      const item = this.w.items.find(entry => entry.id === id)
      if (!item || item.location.kind !== 'inventory' || item.location.ownerId !== this.w.hero.id || item.location.containerId !== null) return false
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      if (!definition) return false
      if (definition.weapon?.weaponClass === 'melee') {
        const component = item.components.find(entry => entry.typeId === 'content:weapon')
        return component?.data.masteryPotionBonus !== true
      }
      if (definition.armor) {
        const component = item.components.find(entry => entry.typeId === 'content:armor')
        return component?.data.masteryPotionBonus !== true
      }
      return false
    })
  }

/** `PotionOfMastery`: set the persisted `masteryPotionBonus` on the chosen item. */
export function applyMasteryImpl(this: Engine, item: Mutable<ItemState>): void {
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const componentType = definition?.weapon?.weaponClass === 'melee'
      ? 'content:weapon'
      : definition?.armor ? 'content:armor' : null
    requireRule(componentType !== null, 'invalid-target', 'Mastery target must be a weapon or armor')
    const component = item.components.find(entry => entry.typeId === componentType)
    requireRule(!!component && component.data.masteryPotionBonus !== true, 'invalid-target', 'Item already mastered')
    ;(component as Mutable<ComponentState>).data.masteryPotionBonus = true
    this.emit('item', this.w.hero, null, { action: 'mastery', itemId: item.id, typeId: item.typeId, strengthReduction: 2 }, this.w.hero.pos, this.w.hero.pos)
  }

/** `PotionOfDragonsBreath`: a 6-tile, 60-degree cone of Fire. */
export function dragonsBreathImpl(this: Engine, cell: number): void {
    const hero = this.w.hero
    const map = this.map()
    const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, hasChar: (candidate: number) => this.occupied(hero.id).includes(candidate) }
    const bolt = ballistica(hero.pos, cell, BallisticaFlags.WONT_STOP, world)
    const cone = coneAoe(hero.pos, bolt.collisionPos, 6, 60,
      BallisticaFlags.STOP_SOLID | BallisticaFlags.STOP_TARGET | BallisticaFlags.IGNORE_SOFT_SOLID, world)
    const seeds: { cell: number; intensity: number }[] = []
    const adjacentCells: number[] = []
    for (const coneCell of cone.cells) {
      if (coneCell === hero.pos || coneCell < 0 || coneCell >= map.terrain.length) continue
      if (map.terrain[coneCell] === Terrain.DOOR) {
        this.setTerrain(coneCell, Terrain.OPEN_DOOR)
        this.emit('terrain', hero, null, { action: 'dragons-breath-door', cell: coneCell }, hero.pos, coneCell)
      }
      const flammable = (terrainFlags(map.terrain[coneCell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0
      if (trueDistance(coneCell, hero.pos, map.width) === 1 && !flammable) adjacentCells.push(coneCell)
      else seeds.push({ cell: coneCell, intensity: 5 })
      const target = this.actorAt(coneCell)
      if (target) {
        const mutable = target as Mutable<CharState>
        this.addBuff(mutable, 'burning', 8)
        this.prolongNamedBuff(mutable, 'cripple', 5)
      }
    }
    // Ignite cells that share a side with an adjacent cell, are flammable, and
    // are further from the source; this keeps short casts from missing
    // barricades/bookshelves.
    for (const adjacent of adjacentCells) {
      for (const offset of neighbours4(map.width)) {
        const neighbour = adjacent + offset
        if (neighbour < 0 || neighbour >= map.terrain.length) continue
        if (trueDistance(neighbour, hero.pos, map.width) <= trueDistance(adjacent, hero.pos, map.width)) continue
        if ((terrainFlags(map.terrain[neighbour] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) === 0) continue
        if (this.fireVolumeAt(neighbour) > 0) continue
        seeds.push({ cell: neighbour, intensity: 5 })
      }
    }
    if (seeds.length > 0) this.igniteFire(seeds)
    this.emit('item', hero, null, { action: 'dragons-breath', cell, coneCells: cone.cells.length, seeds: seeds.length }, hero.pos, cell)
  }

export function startScrollReadImpl(this: Engine, item: Mutable<ItemState>): boolean {
    const unknown = !item.identified
    // `Scroll.readAnimation`: `((HeroSprite)curUser.sprite).read()` runs before
    // the read spend; presentation only.
    this.emit('item', this.w.hero, null, { action: 'scroll-read', animation: 'read', itemId: item.id, typeId: item.typeId }, this.w.hero.pos, this.w.hero.pos)
    this.consume(item, 'read')
    this.spend(this.w.hero, 1)
    // `Scroll.readAnimation`: Invisibility.dispel().
    this.w.hero.invisible = 0
    return unknown
  }

export function finishScrollReadImpl(this: Engine, item: Mutable<ItemState>, unknown: boolean): void {
    this.identifyType(item)
    if (unknown) this.emit('item', this.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
  }
