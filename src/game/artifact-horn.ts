/*
 * items/artifacts/HornOfPlenty.java, items/artifacts/Artifact.java,
 * items/food/Food.java, actors/buffs/Hunger.java, actors/hero/Talent.java
 * (onFoodEaten / onArtifactUsed / ArtifactRecharge).
 *
 * HornOfPlenty is experience-driven, not turn-driven:
 *
 *   Hero.earnExp (Hero.java L2014-L2022)
 *     -> HornOfPlenty.hornRecharge.gainCharge(percent)
 *        percent = exp / maxExp(); the horn gains
 *        STARVING * percent * (0.25 + 0.125 * hornLevel) charge energy,
 *        one charge being STARVING/5 = 90 energy, with `partialCharge` rolling over.
 *
 *   HornOfPlenty.charge(Hero, amount) (artifact recharge, trinity spirit form)
 *     -> partialCharge += 0.25 * amount, same 1-charge rollover.
 *
 * This module is pure math/state: Java `int`/`float` semantics are mirrored with
 * Math.trunc and Math.fround so the engine and headless adapters share one rule
 * source. The engine owns events, item mutation and RNG (there is no RNG here).
 *
 * Not ported, and therefore still explicit gaps (see content-items.ts):
 * - MagicImmune: upstream disables actions/charging and the cursed satiety penalty
 *   while the hero is magic immune.
 * - Blandfruit (raw) rejection: Blandfruit is not registered in this port.
 * - PhantomMeat: its `instanceof` feed bonus cannot apply because the item is not
 *   registered.
 * - Catalog/Statistics/Badges side effects (Catalog.countUse, validateFoodEaten).
 *
 * `Challenges.NO_FOOD` IS ported: pass `challengesMask` to `hornChargesToEat`; the
 * satiety per charge comes from `challenges.ts` (90 -> 30).
 */
import { ITEM_IDS } from './content-ids'
import { hornSatietyPerCharge } from './challenges'
import { HUNGER_HUNGRY, HUNGER_STARVING } from './survival'

/** Stable content id for `HornOfPlenty`. */
export const HORN_OF_PLENTY_TYPE_ID = ITEM_IDS.hornOfPlenty

/** `HornOfPlenty.levelCap` (HornOfPlenty.java L61). */
export const HORN_LEVEL_CAP = 10
/** Highest possible `chargeCap` (level 10). Useful as the static content definition cap. */
export const HORN_MAX_CHARGE_CAP = hornChargeCap(HORN_LEVEL_CAP)

/**
 * `chargeCap = 5 + level()/2` (HornOfPlenty.java L65, L214-L225). Java integer
 * division truncates, so level 1-3 => 5, 4-5 => 7, 10 => 10.
 */
export function hornChargeCap(level: number): number {
  return 5 + Math.trunc(Math.max(0, level) / 2)
}

/**
 * `(int)(Hunger.STARVING/5f)` = 90 satiety per charge
 * (HornOfPlenty.java L103-L106, L128-L131, L287).
 */
export const HORN_SATIETY_PER_CHARGE = Math.trunc(HUNGER_STARVING / 5)

/**
 * `HornOfPlenty.gainFoodValue` bonuses (HornOfPlenty.java L227-L252).
 * Pasties and phantom meat add Hunger.HUNGRY/2, meat pies add Hunger.HUNGRY.
 */
export const HORN_FOOD_ENERGY_BONUS: Readonly<Record<string, number>> = {
  [ITEM_IDS.pasty]: Math.trunc(HUNGER_HUNGRY / 2),
  [ITEM_IDS.phantomMeat]: Math.trunc(HUNGER_HUNGRY / 2),
  [ITEM_IDS.meatPie]: Math.trunc(HUNGER_HUNGRY),
}

/** Upstream `Messages.get` keys used by the ported horn behavior. */
export const HORN_MESSAGE_KEYS = {
  needToEquip: 'items.artifacts.artifact.need_to_equip',
  noFood: 'items.artifacts.hornofplenty.no_food',
  full: 'items.artifacts.hornofplenty.full',
  eat: 'items.artifacts.hornofplenty.eat',
  prompt: 'items.artifacts.hornofplenty.prompt',
  reject: 'items.artifacts.hornofplenty.reject',
  maxLevel: 'items.artifacts.hornofplenty.maxlevel',
  levelUp: 'items.artifacts.hornofplenty.levelup',
  feed: 'items.artifacts.hornofplenty.feed',
  cursedHunger: 'actors.buffs.hunger.cursedhorn',
} as const

/** Upstream `HornOfPlenty.AC_*` (HornOfPlenty.java L72-L74). */
export type HornAction = 'snack' | 'eat' | 'store'

/** `HornOfPlenty` sprite frame from the current charge (HornOfPlenty.java L161-L164, L187-L190, L295-L298). */
export function hornSpriteFrame(charge: number): 1 | 2 | 3 | 4 {
  if (charge >= 8) return 4
  if (charge >= 5) return 3
  if (charge >= 2) return 2
  return 1
}

export interface HornChargesInput {
  /** `Hunger.level` (not rounded). */
  readonly hungerLevel: number
  /** Current integer charge. */
  readonly charge: number
  /** `AC_SNACK` always uses exactly one charge. */
  readonly snack: boolean
  /** `Dungeon.challenges`; NO_FOOD divides the per-charge satiety by 3. */
  readonly challengesMask?: number
}

/**
 * `HornOfPlenty.execute` EAT/SNACK charge selection (HornOfPlenty.java L101-L118):
 * consume as much food as it takes to be full, to a minimum of one charge, and at
 * most the current charge. `hunger.hunger()` is `(int)Math.ceil(level)`.
 * `satietyPerCharge = (int)(Hunger.STARVING/5f)`, then `/= 3` under NO_FOOD.
 */
export function hornChargesToEat(input: HornChargesInput): number {
  const charge = Math.trunc(input.charge)
  if (charge <= 0) return 0
  if (input.snack) return 1
  const hunger = Math.ceil(input.hungerLevel)
  const byHunger = Math.max(1, Math.trunc(hunger / hornSatietyPerCharge(input.challengesMask ?? 0)))
  return Math.min(charge, byHunger)
}

export interface HornExpChargeInput {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  /** `Hero.earnExp` percent = exp / maxExp(). Potion of Experience passes 1. */
  readonly expPercent: number
  /** `RingOfEnergy.artifactChargeMultiplier(hero)` (includes Light Cloak). */
  readonly chargeMultiplier?: number
}

export interface HornExpChargeResult {
  readonly charge: number
  readonly partialCharge: number
  readonly gained: number
  readonly full: boolean
}

/**
 * `HornOfPlenty.hornRecharge.gainCharge` (HornOfPlenty.java L275-L310).
 * The caller has already rejected cursed horns and MagicImmune targets.
 */
export function hornGainExpCharge(input: HornExpChargeInput): HornExpChargeResult {
  const cap = hornChargeCap(input.level)
  let charge = Math.trunc(input.charge)
  let partialCharge = f32(input.partialCharge)
  if (charge >= cap) {
    return { charge, partialCharge: 0, gained: 0, full: false }
  }

  // Java float evaluation order:
  //   chargeGain = STARVING * levelPortion * (0.25f + (0.125f*level()));
  //   chargeGain *= multiplier;
  //   chargeGain /= STARVING/5;
  const levelPortion = f32(input.expPercent)
  let chargeGain = f32(f32(HUNGER_STARVING * levelPortion) * f32(0.25 + f32(0.125 * input.level)))
  chargeGain = f32(chargeGain * f32(input.chargeMultiplier ?? 1))
  chargeGain = f32(chargeGain / (HUNGER_STARVING / 5))
  partialCharge = f32(partialCharge + chargeGain)

  let gained = 0
  let full = false
  while (partialCharge >= 1) {
    charge++
    partialCharge = f32(partialCharge - 1)
    gained++
    if (charge === cap) {
      partialCharge = 0
      full = true
    }
  }
  return { charge, partialCharge, gained, full }
}

export interface HornAmountChargeInput {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  /** `ArtifactRecharge` turns: each tick calls `charge(target, min(1, left))`. */
  readonly amount: number
}

/**
 * `HornOfPlenty.charge(Hero, amount)` (HornOfPlenty.java L174-L195), used by the
 * `ArtifactRecharge` buff that Mystical/Enlightening Meal attach when the hero
 * eats normal food. Each artifact-recharge tick adds 0.25 charge progress.
 * The caller has already rejected cursed horns and MagicImmune targets.
 */
export function hornGainCharge(input: HornAmountChargeInput): HornExpChargeResult {
  const cap = hornChargeCap(input.level)
  let charge = Math.min(cap, Math.trunc(input.charge))
  let partialCharge = f32(input.partialCharge)
  if (charge >= cap) {
    return { charge, partialCharge: 0, gained: 0, full: false }
  }
  partialCharge = f32(partialCharge + f32(0.25 * f32(input.amount)))
  let gained = 0
  let full = false
  while (partialCharge >= 1) {
    partialCharge = f32(partialCharge - 1)
    charge++
    gained++
    if (charge === cap) {
      partialCharge = 0
      full = true
    }
  }
  return { charge, partialCharge, gained, full }
}

export interface HornStoredState {
  readonly level: number
  /** `storedFoodEnergy` (HornOfPlenty.java L70, persisted as "stored"). */
  readonly storedFoodEnergy: number
}

export interface HornFeedFoodInput {
  readonly state: HornStoredState
  readonly foodTypeId: string
  /** `Food.energy` as defined by the item (the horn adds its instanceof bonus). */
  readonly energy: number
}

export type HornFeedOutcome = 'none' | 'feed' | 'level-up' | 'max-level'

export interface HornFeedResult {
  readonly level: number
  readonly storedFoodEnergy: number
  readonly upgrades: number
  readonly outcome: HornFeedOutcome
}

/**
 * `HornOfPlenty.gainFoodValue` (HornOfPlenty.java L227-L252).
 * `storedFoodEnergy` is a Java `int`; `storedFoodEnergy += food.energy` truncates
 * before the bonus is added. At level 10 the method returns immediately (no log),
 * and reaching level 10 resets the store to 0 with the `maxlevel` message.
 */
export function hornFeedFood(input: HornFeedFoodInput): HornFeedResult {
  const level = Math.trunc(input.state.level)
  if (level >= HORN_LEVEL_CAP) {
    return { level, storedFoodEnergy: Math.trunc(input.state.storedFoodEnergy), upgrades: 0, outcome: 'none' }
  }
  let storedFoodEnergy = Math.trunc(input.state.storedFoodEnergy + input.energy)
  storedFoodEnergy += HORN_FOOD_ENERGY_BONUS[input.foodTypeId] ?? 0
  if (storedFoodEnergy < HUNGER_HUNGRY) {
    return { level, storedFoodEnergy, upgrades: 0, outcome: 'feed' }
  }
  const upgrades = Math.min(Math.trunc(storedFoodEnergy / Math.trunc(HUNGER_HUNGRY)), HORN_LEVEL_CAP - level)
  const nextLevel = level + upgrades
  storedFoodEnergy -= upgrades * Math.trunc(HUNGER_HUNGRY)
  if (nextLevel === HORN_LEVEL_CAP) {
    return { level: nextLevel, storedFoodEnergy: 0, upgrades, outcome: 'max-level' }
  }
  return { level: nextLevel, storedFoodEnergy, upgrades, outcome: 'level-up' }
}

function f32(value: number): number {
  return Math.fround(value)
}
