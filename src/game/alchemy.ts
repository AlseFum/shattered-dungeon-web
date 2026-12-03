/*
 * Ported alchemy recipe table: StewedMeat one/two/threeMeat, Bomb.EnhanceBomb
 * -> Firebomb, blandfruit cooking, and the remaining potion/scroll/exotic
 * recipes listed below. Recipes not present here have no Web implementation
 * and are therefore not shown in the alchemy window.
 *
 * `Potion.SeedToPotion` is not a table recipe: it matches any three seeds and
 * is handled by `brewSeedsImpl` in engine-alchemy.
 */
import { BLANDFRUIT_SEED_POTIONS, ITEM_IDS, type ItemContentId } from './content'

export interface AlchemyInput {
  readonly typeId: ItemContentId
  readonly quantity: number
}
export type AlchemyVariableIngredient = 'wand' | 'missile'

export interface AlchemyRecipe {
  readonly id: string
  readonly energyCost: number
  readonly inputs: readonly AlchemyInput[]
  readonly output: { readonly typeId: ItemContentId; readonly quantity: number }
  /**
   * `Blandfruit.CookFruit` result: `Blandfruit.cook(seed)` stores the matching
   * `Potion.SeedToPotion` class on the produced fruit. Only Blandfruit recipes
   * set this; `brew` applies it to the created item's `content:blandfruit`.
   */
  readonly outputPotion?: ItemContentId
  readonly sourcePaths: readonly string[]
  /**
   * `ArcaneResin.Recipe` / `LiquidMetal.Recipe`: one ingredient of a whole item
   * class, and the output quantity is computed from that ingredient. The brew
   * command opens an item selection instead of matching fixed `inputs`.
   */
  readonly variableIngredient?: AlchemyVariableIngredient
}

/**
 * `ArcaneResin.Recipe.resinQuantity`: `2*(trueLevel+1)` plus the Wand
 * Preservation talent when the hero is not the Mage. Callers pass the stored
 * wand level (upstream `w.level() - w.resinBonus`) and the talent bonus.
 */
export function arcaneResinQuantity(trueLevel: number, wandPreservationBonus: number): number {
  return 2 * (Math.max(0, trueLevel) + 1) + Math.max(0, wandPreservationBonus)
}

/**
 * `LiquidMetal.Recipe.metalQuantity`. `defaultQuantity` 3 uses `5*(tier+1)`;
 * every other set uses `3/defaultQuantity`. The upgrade factor is capped at
 * level 5 and the remaining set durability adds `0.25 + 0.0075*durability`.
 */
export function liquidMetalQuantity(options: {
  readonly tier: number
  readonly level: number
  readonly defaultQuantity: number
  readonly quantity: number
  readonly durabilityLeft: number
}): number {
  let quantityPerWeapon = options.defaultQuantity !== 3
    ? 3 / options.defaultQuantity
    : 5 * (options.tier + 1)
  quantityPerWeapon *= Math.pow(1.35, Math.min(5, Math.max(0, options.level)))
  const quantity = Math.max(0, options.quantity - 1) + 0.25 + 0.0075 * Math.max(0, options.durabilityLeft)
  return Math.round(quantity * quantityPerWeapon)
}

const one = (typeId: ItemContentId): readonly AlchemyInput[] => Object.freeze([Object.freeze({ typeId, quantity: 1 })])

/**
 * `Blandfruit.CookFruit`: one raw Blandfruit + one `Plant.Seed` of any type for
 * 2 energy. Upstream accepts the two ingredients in either order; the engine
 * matches inputs by type/quantity so order is irrelevant here too.
 */
function blandfruitRecipe(seed: ItemContentId, potion: ItemContentId): AlchemyRecipe {
  return Object.freeze({
    id: `blandfruit-${seed.replace(/^item:/, '').replace(/-seed$/, '')}`,
    energyCost: 2,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.blandfruit, quantity: 1 }),
      Object.freeze({ typeId: seed, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.blandfruit, quantity: 1 }),
    outputPotion: potion,
    sourcePaths: Object.freeze(['items/food/Blandfruit.java#CookFruit', 'items/potions/Potion.java#SeedToPotion']),
  })
}

const BLANDFRUIT_RECIPES: readonly AlchemyRecipe[] = Object.freeze(
  (Object.entries(BLANDFRUIT_SEED_POTIONS) as [ItemContentId, ItemContentId][])
    .map(([seed, potion]) => blandfruitRecipe(seed, potion)),
)

/**
 * `ExoticPotion.PotionToExotic`: exactly one base potion and 4 alchemy energy
 * produce its exotic counterpart. The mapping follows `regToExo` in
 * `items/potions/exotic/ExoticPotion.java`.
 */
function exoticPotionRecipe(
  id: string,
  input: ItemContentId,
  output: ItemContentId,
): AlchemyRecipe {
  return Object.freeze({
    id,
    energyCost: 4,
    inputs: one(input),
    output: Object.freeze({ typeId: output, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/exotic/ExoticPotion.java#PotionToExotic']),
  })
}

/**
 * `ExoticScroll.ScrollToExotic`: one base scroll -> its exotic pair for 6 energy.
 * Upstream identifies an unknown source scroll before brewing; the generic brew
 * path does not model that side effect (documented in the batch notes).
 */
function exoticScrollRecipe(
  id: string,
  input: ItemContentId,
  output: ItemContentId,
): AlchemyRecipe {
  return Object.freeze({
    id,
    energyCost: 6,
    inputs: one(input),
    output: Object.freeze({ typeId: output, quantity: 1 }),
    sourcePaths: Object.freeze(['items/scrolls/exotic/ExoticScroll.java#ScrollToExotic']),
  })
}

/**
 * `Scroll.ScrollToStone`: exactly one base scroll brews its paired runestone
 * for 0 energy. Upstream also identifies an unknown scroll before brewing when
 * the alchemy scene is not open; this generic brew path leaves that side effect
 * to the caller (same convention as ScrollToExotic in this slice).
 */
function scrollToStoneRecipe(
  id: string,
  input: ItemContentId,
  output: ItemContentId,
): AlchemyRecipe {
  return Object.freeze({
    id,
    energyCost: 0,
    inputs: one(input),
    output: Object.freeze({ typeId: output, quantity: 1 }),
    sourcePaths: Object.freeze(['items/scrolls/Scroll.java#ScrollToStone']),
  })
}

export const ALCHEMY_RECIPES: readonly AlchemyRecipe[] = Object.freeze([
  Object.freeze({
    id: 'stewed-meat',
    energyCost: 1,
    inputs: one(ITEM_IDS.mysteryMeat),
    output: Object.freeze({ typeId: ITEM_IDS.stewedMeat, quantity: 1 }),
    sourcePaths: Object.freeze(['items/food/StewedMeat.java#oneMeat']),
  }),
  Object.freeze({
    id: 'stewed-meat-2',
    energyCost: 2,
    inputs: Object.freeze([Object.freeze({ typeId: ITEM_IDS.mysteryMeat, quantity: 2 })]),
    output: Object.freeze({ typeId: ITEM_IDS.stewedMeat, quantity: 2 }),
    sourcePaths: Object.freeze(['items/food/StewedMeat.java#twoMeat']),
  }),
  Object.freeze({
    id: 'stewed-meat-3',
    energyCost: 2,
    inputs: Object.freeze([Object.freeze({ typeId: ITEM_IDS.mysteryMeat, quantity: 3 })]),
    output: Object.freeze({ typeId: ITEM_IDS.stewedMeat, quantity: 3 }),
    sourcePaths: Object.freeze(['items/food/StewedMeat.java#threeMeat']),
  }),
  Object.freeze({
    id: 'frostbomb',
    energyCost: 0,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.potionOfFrost, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.frostbomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/FrostBomb.java']),
  }),
  Object.freeze({
    id: 'meat-pie',
    energyCost: 6,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.pasty, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.food, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.mysteryMeat, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.meatPie, quantity: 1 }),
    sourcePaths: Object.freeze(['items/food/MeatPie.java#Recipe']),
  }),
  Object.freeze({
    id: 'shrapnel-bomb',
    energyCost: 6,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.metalShard, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.shrapnelBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#Recipe']),
  }),
  Object.freeze({
    id: 'firebomb',
    energyCost: 1,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.potionOfLiquidFlame, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.firebomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/Firebomb.java']),
  }),
  Object.freeze({
    id: 'noisemaker-bomb',
    energyCost: 1,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.scrollOfRage, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.noisemakerBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/Noisemaker.java']),
  }),
  Object.freeze({
    id: 'woolly-bomb',
    energyCost: 0,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.scrollOfMirrorImage, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.woollyBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/WoollyBomb.java']),
  }),
  Object.freeze({
    id: 'smoke-bomb',
    energyCost: 2,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.potionOfInvisibility, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.smokeBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/SmokeBomb.java']),
  }),
  Object.freeze({
    id: 'flashbang-bomb',
    energyCost: 2,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.scrollOfRecharging, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.flashbangBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/FlashBangBomb.java']),
  }),
  Object.freeze({
    id: 'holy-bomb',
    energyCost: 3,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.scrollOfRemoveCurse, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.holyBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/HolyBomb.java']),
  }),
  Object.freeze({
    id: 'arcane-bomb',
    energyCost: 6,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.gooBlob, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.arcaneBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/ArcaneBomb.java']),
  }),
  Object.freeze({
    id: 'regrowth-bomb',
    energyCost: 3,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.bomb, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.potionOfHealing, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.regrowthBomb, quantity: 1 }),
    sourcePaths: Object.freeze(['items/bombs/Bomb.java#EnhanceBomb', 'items/bombs/RegrowthBomb.java']),
  }),
  ...BLANDFRUIT_RECIPES,
  exoticPotionRecipe('exotic-potion-of-mastery', ITEM_IDS.potionOfStrength, ITEM_IDS.potionOfMastery),
  exoticPotionRecipe('exotic-potion-of-shielding', ITEM_IDS.potionOfHealing, ITEM_IDS.potionOfShielding),
  exoticPotionRecipe('exotic-potion-of-magical-sight', ITEM_IDS.potionOfMindVision, ITEM_IDS.potionOfMagicalSight),
  exoticPotionRecipe('exotic-potion-of-snap-freeze', ITEM_IDS.potionOfFrost, ITEM_IDS.potionOfSnapFreeze),
  exoticPotionRecipe('exotic-potion-of-dragons-breath', ITEM_IDS.potionOfLiquidFlame, ITEM_IDS.potionOfDragonsBreath),
  exoticPotionRecipe('exotic-potion-of-corrosive-gas', ITEM_IDS.potionOfToxicGas, ITEM_IDS.potionOfCorrosiveGas),
  exoticPotionRecipe('exotic-potion-of-stamina', ITEM_IDS.potionOfHaste, ITEM_IDS.potionOfStamina),
  exoticPotionRecipe('exotic-potion-of-shrouding-fog', ITEM_IDS.potionOfInvisibility, ITEM_IDS.potionOfShroudingFog),
  exoticPotionRecipe('exotic-potion-of-storm-clouds', ITEM_IDS.potionOfLevitation, ITEM_IDS.potionOfStormClouds),
  exoticPotionRecipe('exotic-potion-of-earthen-armor', ITEM_IDS.potionOfParalyticGas, ITEM_IDS.potionOfEarthenArmor),
  exoticPotionRecipe('exotic-potion-of-cleansing', ITEM_IDS.potionOfPurity, ITEM_IDS.potionOfCleansing),
  exoticPotionRecipe('exotic-potion-of-divine-inspiration', ITEM_IDS.potionOfExperience, ITEM_IDS.potionOfDivineInspiration),
  exoticScrollRecipe('exotic-scroll-of-enchantment', ITEM_IDS.scrollOfUpgrade, ITEM_IDS.scrollOfEnchantment),
  exoticScrollRecipe('exotic-scroll-of-divination', ITEM_IDS.scrollOfIdentify, ITEM_IDS.scrollOfDivination),
  exoticScrollRecipe('exotic-scroll-of-antimagic', ITEM_IDS.scrollOfRemoveCurse, ITEM_IDS.scrollOfAntimagic),
  exoticScrollRecipe('exotic-scroll-of-prismatic-image', ITEM_IDS.scrollOfMirrorImage, ITEM_IDS.scrollOfPrismaticImage),
  exoticScrollRecipe('exotic-scroll-of-mystical-energy', ITEM_IDS.scrollOfRecharging, ITEM_IDS.scrollOfMysticalEnergy),
  exoticScrollRecipe('exotic-scroll-of-passage', ITEM_IDS.scrollOfTeleportation, ITEM_IDS.scrollOfPassage),
  exoticScrollRecipe('exotic-scroll-of-sirens-song', ITEM_IDS.scrollOfLullaby, ITEM_IDS.scrollOfSirensSong),
  exoticScrollRecipe('exotic-scroll-of-foresight', ITEM_IDS.scrollOfMagicMapping, ITEM_IDS.scrollOfForesight),
  exoticScrollRecipe('exotic-scroll-of-challenge', ITEM_IDS.scrollOfRage, ITEM_IDS.scrollOfChallenge),
  exoticScrollRecipe('exotic-scroll-of-psionic-blast', ITEM_IDS.scrollOfRetribution, ITEM_IDS.scrollOfPsionicBlast),
  exoticScrollRecipe('exotic-scroll-of-dread', ITEM_IDS.scrollOfTerror, ITEM_IDS.scrollOfDread),
  exoticScrollRecipe('exotic-scroll-of-metamorphosis', ITEM_IDS.scrollOfTransmutation, ITEM_IDS.scrollOfMetamorphosis),
  Object.freeze({
    id: 'aqua-brew',
    energyCost: 8,
    inputs: one(ITEM_IDS.potionOfStormClouds),
    output: Object.freeze({ typeId: ITEM_IDS.aquaBrew, quantity: 8 }),
    sourcePaths: Object.freeze(['items/potions/brews/AquaBrew.java#Recipe']),
  }),
  Object.freeze({
    id: 'blizzard-brew',
    energyCost: 8,
    inputs: one(ITEM_IDS.potionOfFrost),
    output: Object.freeze({ typeId: ITEM_IDS.blizzardBrew, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/brews/BlizzardBrew.java#Recipe']),
  }),
  Object.freeze({
    id: 'caustic-brew',
    energyCost: 1,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.potionOfToxicGas, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.gooBlob, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.causticBrew, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/brews/CausticBrew.java#Recipe']),
  }),
  Object.freeze({
    id: 'infernal-brew',
    energyCost: 12,
    inputs: one(ITEM_IDS.potionOfLiquidFlame),
    output: Object.freeze({ typeId: ITEM_IDS.infernalBrew, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/brews/InfernalBrew.java#Recipe']),
  }),
  Object.freeze({
    id: 'shocking-brew',
    energyCost: 10,
    inputs: one(ITEM_IDS.potionOfParalyticGas),
    output: Object.freeze({ typeId: ITEM_IDS.shockingBrew, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/brews/ShockingBrew.java#Recipe']),
  }),
  Object.freeze({
    id: 'elixir-of-aquatic-rejuvenation',
    energyCost: 6,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.potionOfHealing, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.gooBlob, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.elixirOfAquaticRejuvenation, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/elixirs/ElixirOfAquaticRejuvenation.java#Recipe']),
  }),
  Object.freeze({
    id: 'elixir-of-arcane-armor',
    energyCost: 8,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.potionOfEarthenArmor, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.gooBlob, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.elixirOfArcaneArmor, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/elixirs/ElixirOfArcaneArmor.java#Recipe']),
  }),
  Object.freeze({
    id: 'elixir-of-dragons-blood',
    energyCost: 10,
    inputs: one(ITEM_IDS.potionOfDragonsBreath),
    output: Object.freeze({ typeId: ITEM_IDS.elixirOfDragonsBlood, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/elixirs/ElixirOfDragonsBlood.java#Recipe']),
  }),
  Object.freeze({
    id: 'elixir-of-feather-fall',
    energyCost: 10,
    inputs: one(ITEM_IDS.potionOfLevitation),
    output: Object.freeze({ typeId: ITEM_IDS.elixirOfFeatherFall, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/elixirs/ElixirOfFeatherFall.java#Recipe']),
  }),
  Object.freeze({
    id: 'elixir-of-icy-touch',
    energyCost: 6,
    inputs: one(ITEM_IDS.potionOfSnapFreeze),
    output: Object.freeze({ typeId: ITEM_IDS.elixirOfIcyTouch, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/elixirs/ElixirOfIcyTouch.java#Recipe']),
  }),
  Object.freeze({
    id: 'elixir-of-might',
    energyCost: 16,
    inputs: one(ITEM_IDS.potionOfStrength),
    output: Object.freeze({ typeId: ITEM_IDS.elixirOfMight, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/elixirs/ElixirOfMight.java#Recipe']),
  }),
  Object.freeze({
    id: 'elixir-of-toxic-essence',
    energyCost: 8,
    inputs: one(ITEM_IDS.potionOfCorrosiveGas),
    output: Object.freeze({ typeId: ITEM_IDS.elixirOfToxicEssence, quantity: 1 }),
    sourcePaths: Object.freeze(['items/potions/elixirs/ElixirOfToxicEssence.java#Recipe']),
  }),
  scrollToStoneRecipe('stone-of-intuition', ITEM_IDS.scrollOfIdentify, ITEM_IDS.stoneOfIntuition),
  scrollToStoneRecipe('stone-of-deep-sleep', ITEM_IDS.scrollOfLullaby, ITEM_IDS.stoneOfDeepSleep),
  scrollToStoneRecipe('stone-of-clairvoyance', ITEM_IDS.scrollOfMagicMapping, ITEM_IDS.stoneOfClairvoyance),
  scrollToStoneRecipe('stone-of-flock', ITEM_IDS.scrollOfMirrorImage, ITEM_IDS.stoneOfFlock),
  scrollToStoneRecipe('stone-of-blast', ITEM_IDS.scrollOfRetribution, ITEM_IDS.stoneOfBlast),
  scrollToStoneRecipe('stone-of-aggression', ITEM_IDS.scrollOfRage, ITEM_IDS.stoneOfAggression),
  scrollToStoneRecipe('stone-of-shock', ITEM_IDS.scrollOfRecharging, ITEM_IDS.stoneOfShock),
  scrollToStoneRecipe('stone-of-detect-magic', ITEM_IDS.scrollOfRemoveCurse, ITEM_IDS.stoneOfDetectMagic),
  scrollToStoneRecipe('stone-of-blink', ITEM_IDS.scrollOfTeleportation, ITEM_IDS.stoneOfBlink),
  scrollToStoneRecipe('stone-of-fear', ITEM_IDS.scrollOfTerror, ITEM_IDS.stoneOfFear),
  scrollToStoneRecipe('stone-of-augmentation', ITEM_IDS.scrollOfTransmutation, ITEM_IDS.stoneOfAugmentation),
  scrollToStoneRecipe('stone-of-enchantment', ITEM_IDS.scrollOfUpgrade, ITEM_IDS.stoneOfEnchantment),
  // `ArcaneResin.Recipe` / `LiquidMetal.Recipe`: one uncursed (or
  // curse-status-known) item of the whole class. `inputs` stays empty because
  // the ingredient and the output quantity are chosen at brew time.
  Object.freeze({
    id: 'arcane-resin',
    energyCost: 5,
    inputs: Object.freeze([]),
    output: Object.freeze({ typeId: ITEM_IDS.arcaneResin, quantity: 1 }),
    variableIngredient: 'wand',
    sourcePaths: Object.freeze(['items/ArcaneResin.java#Recipe']),
  }),
  Object.freeze({
    id: 'liquid-metal',
    energyCost: 3,
    inputs: Object.freeze([]),
    output: Object.freeze({ typeId: ITEM_IDS.liquidMetal, quantity: 1 }),
    variableIngredient: 'missile',
    sourcePaths: Object.freeze(['items/LiquidMetal.java#Recipe']),
  }),
  // `items/spells/*.Recipe` with fixed inputs. Alchemize (any Seed + any
  // Runestone) and UnstableSpell (any regular/exotic Scroll + any Runestone)
  // need category inputs, which this fixed-input recipe codec cannot express;
  // TelekineticGrab needs LiquidMetal (not ported). Those three stay gaps.
  Object.freeze({
    id: 'beacon-of-returning',
    energyCost: 12,
    inputs: one(ITEM_IDS.scrollOfPassage),
    output: Object.freeze({ typeId: ITEM_IDS.beaconOfReturning, quantity: 5 }),
    sourcePaths: Object.freeze(['items/spells/BeaconOfReturning.java#Recipe']),
  }),
  Object.freeze({
    id: 'curse-infusion',
    energyCost: 6,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.scrollOfRemoveCurse, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.metalShard, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.curseInfusion, quantity: 4 }),
    sourcePaths: Object.freeze(['items/spells/CurseInfusion.java#Recipe']),
  }),
  Object.freeze({
    id: 'magical-infusion',
    energyCost: 12,
    inputs: one(ITEM_IDS.scrollOfUpgrade),
    output: Object.freeze({ typeId: ITEM_IDS.magicalInfusion, quantity: 1 }),
    sourcePaths: Object.freeze(['items/spells/MagicalInfusion.java#Recipe']),
  }),
  Object.freeze({
    id: 'phase-shift',
    energyCost: 10,
    inputs: one(ITEM_IDS.scrollOfTeleportation),
    output: Object.freeze({ typeId: ITEM_IDS.phaseShift, quantity: 6 }),
    sourcePaths: Object.freeze(['items/spells/PhaseShift.java#Recipe']),
  }),
  Object.freeze({
    id: 'reclaim-trap',
    energyCost: 8,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.scrollOfMagicMapping, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.metalShard, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.reclaimTrap, quantity: 5 }),
    sourcePaths: Object.freeze(['items/spells/ReclaimTrap.java#Recipe']),
  }),
  Object.freeze({
    id: 'recycle',
    energyCost: 12,
    inputs: one(ITEM_IDS.scrollOfTransmutation),
    output: Object.freeze({ typeId: ITEM_IDS.recycle, quantity: 12 }),
    sourcePaths: Object.freeze(['items/spells/Recycle.java#Recipe']),
  }),
  Object.freeze({
    id: 'summon-elemental',
    energyCost: 10,
    inputs: one(ITEM_IDS.embers),
    output: Object.freeze({ typeId: ITEM_IDS.summonElemental, quantity: 6 }),
    sourcePaths: Object.freeze(['items/spells/SummonElemental.java#Recipe']),
  }),
  Object.freeze({
    id: 'wild-energy',
    energyCost: 4,
    inputs: Object.freeze([
      Object.freeze({ typeId: ITEM_IDS.scrollOfRecharging, quantity: 1 }),
      Object.freeze({ typeId: ITEM_IDS.metalShard, quantity: 1 }),
    ]),
    output: Object.freeze({ typeId: ITEM_IDS.wildEnergy, quantity: 5 }),
    sourcePaths: Object.freeze(['items/spells/WildEnergy.java#Recipe']),
  }),
])

export function alchemyRecipe(id: string): AlchemyRecipe | undefined {
  return ALCHEMY_RECIPES.find(recipe => recipe.id === id)
}
