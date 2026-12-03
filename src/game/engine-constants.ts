/**
 * Engine content ids, tuning tables and pure helpers — extracted from `engine.ts`.
 *
 * Data and pure helpers only; no Engine instance is involved.
 */
import { ITEM_IDS } from './content-ids'
import { type PlantSeedKind, PLANT_SEED_KINDS, PLANT_SEEDS } from './plants'
import { type ContentId, type ActorState, type MapState, type MobState, type ItemState, type Mutable, type ComponentState, type ActorId, type JsonObject } from './contracts'
import { JavaRandom } from './random'
import { Terrain } from './terrain'
import { type CombatAlignment } from './gladiator'
import { type ItemDefinition } from './content'
import { type WandmakerQuestSave } from './quest-wandmaker'
import { type BlacksmithQuestSave } from './quest-blacksmith'
import { type ImpQuestSave } from './generation'
import { type GhostQuestSave, GHOST_QUEST_SCHEMA, GHOST_QUEST_VERSION } from './quest-ghost'
import { type JournalDocumentId } from './journal-pages'
import { isRecord } from './validation'
import { installWealthExoticLookup } from './wealth-loot'
import { exoticConversionTarget } from './item-generator'

/** `items/remains/*`: `RemainsItem` subclasses share the AC_USE handler. */
export const REMAINS_ITEM_IDS: ReadonlySet<string> = new Set([
  ITEM_IDS.sealShard, ITEM_IDS.brokenStaff, ITEM_IDS.cloakScrap,
  ITEM_IDS.bowFragment, ITEM_IDS.brokenHilt, ITEM_IDS.tornPage,
])

export const PLANT_SEED_BY_TYPE_ID: ReadonlyMap<string, PlantSeedKind> = new Map(
  PLANT_SEED_KINDS.map(seed => [PLANT_SEEDS[seed].typeId, seed] as const),
)

/** The `Plant.Seed` deck state (`Generator.Category.SEED` seed/dropped/probs). */
export const PLANT_SEED_DECK_COMPONENT: ContentId = 'engine:plant-deck'

/** `Swiftthistle.TimeBubble` is a hero/mob component: it is driven by spent time, not a scheduler actor. */
export const PLANT_TIME_BUBBLE_COMPONENT: ContentId = 'engine:time-bubble'

export const PLANT_EARTHROOT_ARMOR_COMPONENT: ContentId = 'engine:earthroot-armor'

export const PLANT_SUNGRASS_HEALTH_COMPONENT: ContentId = 'engine:sungrass-health'

/**
 * `Corrosion` is a DOT buff (`actors/buffs/Corrosion.java`). Its component
 * stores the upstream fields: `damage` (float, starts at 1 and is raised by
 * `set`), `left` (float turns) and whether the source was WandOfCorrosion.
 */
export const CORROSION_BUFF: ContentId = 'buff:corrosion'

export const CORROSION_COMPONENT: ContentId = 'engine:corrosion'

/**
 * `WandOfRegrowth.totChrgUsed` / `chargesOverLimit` are saved on the wand
 * (`storeInBundle`). The port keeps them in a versioned component on the item.
 */
export const REGROWTH_CHARGES_COMPONENT: ContentId = 'engine:wand-regrowth-charges'

/** `Random.chances(float[])` evaluated on a standalone `JavaRandom` (category sub-stream). */
export function plantDeckChances(random: JavaRandom, weights: readonly number[]): number {
  let sum = 0
  for (const weight of weights) sum = Math.fround(sum + Math.max(0, Math.fround(weight)))
  if (sum <= 0) return -1
  let value = Math.fround(random.nextFloat() * sum)
  sum = 0
  for (let index = 0; index < weights.length; index++) {
    sum = Math.fround(sum + Math.max(0, Math.fround(weights[index]!)))
    if (value < sum) return index
  }
  return -1
}

/** Terrain codes `WandOfRegrowth.onZap` leaves in the cone's cell list. */
export const REGROWTH_TERRAIN: readonly number[] = Object.freeze([
  Terrain.EMPTY, Terrain.EMBERS, Terrain.EMPTY_DECO, Terrain.GRASS, Terrain.HIGH_GRASS, Terrain.FURROWED_GRASS,
])

/** `WandOfRegrowth.chargesPerCast`: gate(1, ceil(curCharges*0.3f), 3). */
export function regrowthChargesPerCast(charges: number): number {
  return Math.max(1, Math.min(3, Math.ceil(charges * Math.fround(0.3))))
}

/**
 * `WandOfRegrowth.chargeLimit(heroLvl, wndLvl)`. The pinned source divides two
 * ints (`wndLvl/(50 - 5*wndLvl)`), so Java truncates the fraction even though
 * the neighbouring comment lists a float progression; the port keeps the
 * executed integer-division semantics.
 */
export function regrowthChargeLimit(heroLevel: number, wandLevel: number): number {
  if (wandLevel >= 10) return Number.POSITIVE_INFINITY
  return Math.round(20 + heroLevel * (2 + wandLevel) * (1 + Math.trunc(wandLevel / (50 - 5 * wandLevel))))
}

export const WAND_OF_MAGIC_MISSILE_ID: ContentId = 'item:wand-of-magic-missile'

export const WAND_OF_TRANSFUSION_ID: ContentId = 'item:wand-of-transfusion'

export const WAND_OF_WARDING_ID: ContentId = 'item:wand-of-warding'

export const WAND_OF_LIVING_EARTH_ID: ContentId = 'item:wand-of-living-earth'

export const MAGES_STAFF_ID: ContentId = 'item:mages-staff'

/** `WandOfMagicMissile.MagicCharge.DURATION`. */
export const MAGIC_CHARGE_DURATION = 4

export const MAGIC_CHARGE_BUFF: ContentId = 'buff:magic-charge'

export const MAGIC_CHARGE_COMPONENT: ContentId = 'engine:magic-charge'

/** `WandOfLivingEarth.RockArmor` (a permanent Buff with `wandLevel`/`armor`). */
export const ROCK_ARMOR_BUFF: ContentId = 'buff:rock-armor'

export const ROCK_ARMOR_COMPONENT: ContentId = 'engine:rock-armor'

/** `WandOfTransfusion.freeCharge`, saved on the wand (`storeInBundle`). */
export const TRANSFUSION_FREE_COMPONENT: ContentId = 'engine:wand-transfusion-free'

/** `WandOfWarding.Ward` save fields: tier / wandLevel / totalZaps. */
export const WARD_MOB_ID: ContentId = 'mob:ward'

export const WARD_COMPONENT: ContentId = 'engine:ward'

/** `WandOfLivingEarth.EarthGuardian` save fields: defenseSkill / wandLevel. */
export const EARTH_GUARDIAN_MOB_ID: ContentId = 'mob:rock-guardian'

export const EARTH_GUARDIAN_COMPONENT: ContentId = 'engine:earth-guardian'

/** `Mob.MOB_PRIO + 1`: EarthGuardian acts before other mobs. */
export const EARTH_GUARDIAN_PRIORITY = -19

export interface WardState {
  readonly tier: number
  readonly wandLevel: number
  readonly totalZaps: number
}

export interface EarthGuardianState {
  readonly wandLevel: number
  readonly defenseSkill: number
}

export interface GeneratedFloor { actors?: readonly ActorState[]; map: MapState; mobs: readonly MobState[]; items: readonly ItemState[]; entryCell: number; nextActorId: number; nextItemSequence: number; /** `Dungeon.mobsToChampion` after this floor's createMob calls. */ mobsToChampion?: number; /** Region-lore documents whose one-per-run `LimitedDrops` entry this floor set. Floor 1 has no world yet, so `createGame` folds these into the initial journal state. */ loreDropped?: readonly { readonly document: JournalDocumentId }[] }

/** Values `Combo.doAttack`/Fury need from one completed `Char.attack` call. */
export interface AttackOutcome {
  readonly hit: boolean
  readonly enemyAlive: boolean
  readonly wasAlly: boolean
  readonly enemyAlignment: CombatAlignment
  readonly heroAlignment: CombatAlignment
  readonly canAttack: boolean
  readonly paralysed: boolean
}

/**
 * The `Mace.heavyBlowAbility` family: Cudgel/HandAxe/Mace/BattleAxe/WarHammer
 * pass `damageMultiplier = 1`, a weapon-specific flat `damageBonus`, and
 * `Char.INFINITE_ACCURACY` as `accMulti`; the bonus is dropped when the target
 * is not surprised, and a surviving hit applies Daze (never Vertigo).
 * `heavyBlowAbility(hero, target, 1, dmgBoost, this)` is shared by all five
 * sources, so the base term is the only per-weapon number.
 */
export const HEAVY_BLOW_ABILITY_BONUS: Readonly<Record<string, number>> = {
  'item:cudgel': 3,
  'item:handaxe': 4,
  'item:mace': 5,
  'item:battleaxe': 5,
  'item:warhammer': 6,
}

/** `Daze.DURATION` (actors/buffs/Daze.java L28). */
export const DAZE_DURATION = 5

/** `StoneOfAggression.Aggression` is a FlavourBuff with DURATION 20. */
export const AGGRESSION_ACTOR_TYPE_ID = 'buff:aggression' as const satisfies ContentId

export const AGGRESSION_COMPONENT_ID = 'engine:aggression' as const satisfies ContentId

export const AGGRESSION_DURATION = 20

/** `StoneOfClairvoyance.DIST`. */
export const CLAIRVOYANCE_DISTANCE = 20

/**
 * `Runestone.onThrow`: these stones activate at the projectile's collision
 * cell. InventoryStone subclasses are excluded because they are thrown like a
 * normal item (their effect is the `USE` action).
 */
export const THROWN_RUNESTONE_TYPE_IDS: ReadonlySet<ContentId> = new Set<ContentId>([
  'item:stone-of-aggression',
  'item:stone-of-blast',
  'item:stone-of-blink',
  'item:stone-of-clairvoyance',
  'item:stone-of-deep-sleep',
  'item:stone-of-fear',
  'item:stone-of-flock',
  'item:stone-of-shock',
])

/** `MagicalSleep.attachTo`: `target.isImmune(Sleep.class)`. */
export const SLEEP_IMMUNE_MOB_TYPE_IDS: ReadonlySet<ContentId> = new Set<ContentId>([
  'mob:dm300',
  'mob:yog-fist',
  'mob:yog-fist-burning',
  'mob:yog-fist-soiled',
  'mob:yog-fist-rotting',
  'mob:yog-fist-rusted',
  'mob:yog-fist-bright',
  'mob:yog-fist-dark',
  'mob:ward',
])

/**
 * `UnstableBrew.potionChances` in the static-initializer order. Java iterates a
 * HashMap keyed by Class objects, whose identity order is not reproducible; the
 * Web port fixes this declaration order so the weighted deck and replay stay
 * deterministic. See the content definition's unavailable list.
 */
export const UNSTABLE_POTION_DECK: readonly { readonly typeId: ContentId; readonly weight: number }[] = Object.freeze([
  Object.freeze({ typeId: 'item:potion-of-healing' as ContentId, weight: 3 }),
  Object.freeze({ typeId: 'item:potion-of-mind-vision' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-frost' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-liquid-flame' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-toxic-gas' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-haste' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-invisibility' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-levitation' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-paralytic-gas' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-purity' as ContentId, weight: 2 }),
  Object.freeze({ typeId: 'item:potion-of-experience' as ContentId, weight: 1 }),
])

/** `Potion.mustThrowPots` relevant to UnstableBrew's deck. */
export const UNSTABLE_MUST_THROW: ReadonlySet<ContentId> = new Set<ContentId>([
  'item:potion-of-toxic-gas', 'item:potion-of-liquid-flame', 'item:potion-of-paralytic-gas', 'item:potion-of-frost',
])

/** `Potion.canThrowPots` relevant to UnstableBrew's deck. */
export const UNSTABLE_CAN_THROW: ReadonlySet<ContentId> = new Set<ContentId>([
  'item:potion-of-purity', 'item:potion-of-levitation',
])

/** `ElixirOfArcaneArmor`/`AntiMagic.RESISTS` magic-source mob ids. */
export const MAGIC_DAMAGE_MOB_TYPE_IDS: ReadonlySet<ContentId> = new Set<ContentId>([
  'mob:dm100', 'mob:shaman-red', 'mob:shaman-blue', 'mob:shaman-purple',
  'mob:crystal-wisp', 'mob:warlock', 'mob:eye', 'mob:yog-fist-bright', 'mob:yog-fist-dark',
])

/** `InventoryStone` selectors that continue through a confirmation window. */
/** `Armor.equip` seal-transfer WndOptions request id prefix. */
export const ARMOR_SEAL_TRANSFER_PREFIX = 'equip-seal'
/** `BrokenSeal.affixToArmor` conflicting-glyph WndOptions request id prefix. */
export const SEAL_GLYPH_CHOICE_PREFIX = 'seal-glyph'
export const AUGMENT_STONE_REQUEST_PREFIX = 'stone.augmentation'

export const INTUITION_STONE_REQUEST_PREFIX = 'stone.intuition'

/**
 * `ArcaneResin.Recipe` / `LiquidMetal.Recipe` are the only variable-input
 * recipes: choosing the recipe opens `WndBag`, and the selected item decides the
 * output quantity. The recipe id travels in the item request id so the pending
 * selection survives save/load without a new contract field.
 */
export const ALCHEMY_RECIPE_REQUEST_PREFIX = 'alchemy:'

/**
 * `WndEnergizeItem`: the AlchemyScene energy "+" button opens a `WndBag` over
 * every carried item with `energyVal() > 0`, then reopens it after each melt so
 * several items can be energized in one visit. The item id and mode travel in
 * the request id, so no new save field is needed.
 */
export const ENERGIZE_REQUEST_PREFIX = 'energize:'

export const ENERGIZE_CONFIRM_REQUEST_PREFIX = 'energize-confirm:'

/** `Spell.AC_CAST` / `SummonElemental.AC_IMBUE`. */
export const SPELL_CAST_ACTION = 'cast'

export const SUMMON_ELEMENTAL_IMBUE_ACTION = 'imbue'

export const SPELL_MAGICAL_INFUSION_REQUEST_PREFIX = 'spell.magical-infusion'

export const SPELL_ALCHEMIZE_REQUEST_PREFIX = 'spell.alchemize'

export const SPELL_BEACON_REQUEST_PREFIX = 'spell.beacon'

/**
 * Ids of the eleven concrete `items/spells/*` classes. `Alchemize/Beacon/
 * CurseInfusion/MagicalInfusion/PhaseShift/ReclaimTrap/Recycle/SummonElemental/
 * TelekineticGrab/UnstableSpell/WildEnergy`; the Spell, InventorySpell and
 * TargetedSpell bases are not items.
 */
export const SPELL_TYPE_IDS: ReadonlySet<string> = new Set([
  'item:alchemize', 'item:beacon-of-returning', 'item:curse-infusion', 'item:magical-infusion',
  'item:phase-shift', 'item:reclaim-trap', 'item:recycle', 'item:summon-elemental',
  'item:telekinetic-grab', 'item:unstable-spell', 'item:wild-energy',
])

export const ALCHEMIZE_ID = 'item:alchemize'

export const BEACON_OF_RETURNING_ID = 'item:beacon-of-returning'

export const CURSE_INFUSION_ID = 'item:curse-infusion'

export const MAGICAL_INFUSION_ID = 'item:magical-infusion'

export const PHASE_SHIFT_ID = 'item:phase-shift'

export const RECLAIM_TRAP_ID = 'item:reclaim-trap'

export const RECYCLE_ID = 'item:recycle'

export const SUMMON_ELEMENTAL_ID = 'item:summon-elemental'

export const TELEKINETIC_GRAB_ID = 'item:telekinetic-grab'

export const UNSTABLE_SPELL_ID = 'item:unstable-spell'

export const WILD_ENERGY_ID = 'item:wild-energy'

export const BEACON_RETURN_COMPONENT: ContentId = 'content:beacon-return'

export const RECLAIMED_TRAP_COMPONENT: ContentId = 'content:reclaimed-trap'

export const SUMMON_ELEMENTAL_COMPONENT: ContentId = 'content:summon-elemental'

/** `Spell.value()`/`energyVal()` rates: (int)(value * quantity / outQuantity). */
export const SPELL_VALUE_RATES: Readonly<Record<string, { readonly value: number; readonly energy: number; readonly out: number }>> = Object.freeze({
  [ALCHEMIZE_ID]: { value: 20, energy: 4, out: 8 },
  [BEACON_OF_RETURNING_ID]: { value: 60, energy: 12, out: 5 },
  [CURSE_INFUSION_ID]: { value: 60, energy: 12, out: 4 },
  [MAGICAL_INFUSION_ID]: { value: 60, energy: 12, out: 1 },
  [PHASE_SHIFT_ID]: { value: 60, energy: 12, out: 6 },
  [RECLAIM_TRAP_ID]: { value: 60, energy: 12, out: 5 },
  [RECYCLE_ID]: { value: 60, energy: 12, out: 12 },
  [SUMMON_ELEMENTAL_ID]: { value: 0, energy: 0, out: 1 },
  [TELEKINETIC_GRAB_ID]: { value: 50, energy: 10, out: 8 },
  [UNSTABLE_SPELL_ID]: { value: 40, energy: 8, out: 1 },
  [WILD_ENERGY_ID]: { value: 60, energy: 12, out: 5 },
})

export type SummonClass = 'newborn' | 'fire' | 'frost' | 'shock' | 'chaos'

export const SUMMON_CLASS_MOB: Readonly<Record<SummonClass, ContentId>> = Object.freeze({
  newborn: 'mob:newborn-fire-elemental',
  fire: 'mob:fire-elemental',
  frost: 'mob:frost-elemental',
  shock: 'mob:shock-elemental',
  chaos: 'mob:chaos-elemental',
})

export const SUMMON_ELEMENTAL_MOB_IDS: readonly string[] = Object.freeze([
  'mob:newborn-fire-elemental', 'mob:fire-elemental', 'mob:frost-elemental', 'mob:shock-elemental',
  'mob:chaos-elemental',
])

/** `UnstableSpell.scrollChances` in upstream declaration order (3/2/.../1). */
export const UNSTABLE_SCROLL_TYPES: readonly string[] = Object.freeze([
  'item:scroll-of-identify', 'item:scroll-of-remove-curse', 'item:scroll-of-magic-mapping',
  'item:scroll-of-mirror-image', 'item:scroll-of-recharging', 'item:scroll-of-lullaby',
  'item:scroll-of-retribution', 'item:scroll-of-rage', 'item:scroll-of-teleportation',
  'item:scroll-of-terror', 'item:scroll-of-transmutation',
])

export const UNSTABLE_SCROLL_WEIGHTS: readonly number[] = Object.freeze([3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1])

export const UNSTABLE_NON_COMBAT_SCROLLS: readonly string[] = Object.freeze([
  'item:scroll-of-identify', 'item:scroll-of-remove-curse', 'item:scroll-of-magic-mapping',
  'item:scroll-of-recharging', 'item:scroll-of-lullaby', 'item:scroll-of-teleportation',
  'item:scroll-of-transmutation',
])

export const UNSTABLE_COMBAT_SCROLLS: readonly string[] = Object.freeze([
  'item:scroll-of-mirror-image', 'item:scroll-of-recharging', 'item:scroll-of-lullaby',
  'item:scroll-of-retribution', 'item:scroll-of-rage', 'item:scroll-of-teleportation',
  'item:scroll-of-terror',
])

/** `Paralysis.DURATION`. */
export const PARALYSIS_DURATION = 10

/** `Dart.AC_TIP` / `TippedDart.AC_CLEAN` confirmation payloads. */
export const DART_TIP_REQUEST_PREFIX = 'dart.tip'

export const DART_CLEAN_REQUEST_PREFIX = 'dart.clean'

/** `items/artifacts/TimekeepersHourglass.java`; the sandbag is its nested item. */
export const TIMEKEEPERS_HOURGLASS_TYPE_ID: ContentId = 'item:timekeepers-hourglass'

export const TIMEKEEPERS_SANDBAG_TYPE_ID: ContentId = 'item:sand-bag'

/** `items/artifacts/LloydsBeacon.java`. */
export const LLOYDS_BEACON_TYPE_ID: ContentId = 'item:lloyds-beacon'

/** `items/artifacts/SkeletonKey.java`. */
export const SKELETON_KEY_TYPE_ID: ContentId = 'item:skeleton-key'

export const HOURGLASS_MESSAGE_KEYS = {
  activate: 'items.artifacts.timekeepershourglass.ac_activate',
  deactivate: 'items.artifacts.timekeepershourglass.deactivate',
  noCharge: 'items.artifacts.timekeepershourglass.no_charge',
  cursed: 'items.artifacts.timekeepershourglass.cursed',
  onStasis: 'items.artifacts.timekeepershourglass.onstasis',
  onFreeze: 'items.artifacts.timekeepershourglass.onfreeze',
  stasis: 'items.artifacts.timekeepershourglass.stasis',
  freeze: 'items.artifacts.timekeepershourglass.freeze',
  prompt: 'items.artifacts.timekeepershourglass.prompt',
  sandLevelUp: 'items.artifacts.timekeepershourglass$sandbag.levelup',
  sandMaxLevel: 'items.artifacts.timekeepershourglass$sandbag.maxlevel',
  sandNoHourglass: 'items.artifacts.timekeepershourglass$sandbag.no_hourglass',
} as const

export const BEACON_MESSAGE_KEYS = {
  noCharge: 'items.artifacts.lloydsbeacon.no_charge',
  teleFail: 'items.artifacts.lloydsbeacon.tele_fail',
  prompt: 'items.artifacts.lloydsbeacon.prompt',
  levelUp: 'items.artifacts.lloydsbeacon.levelup',
  preventing: 'items.artifacts.lloydsbeacon.preventing',
  creatures: 'items.artifacts.lloydsbeacon.creatures',
  returnSet: 'items.artifacts.lloydsbeacon.return',
  noTele: 'items.scrolls.scrollofteleportation.no_tele',
} as const

export const SKELETON_MESSAGE_KEYS = {
  cursed: 'items.artifacts.skeletonkey.cursed',
  prompt: 'items.artifacts.skeletonkey.prompt',
  invalidTarget: 'items.artifacts.skeletonkey.invalid_target',
  lockNoSpace: 'items.artifacts.skeletonkey.lock_no_space',
  ironCharges: 'items.artifacts.skeletonkey.iron_charges',
  goldCharges: 'items.artifacts.skeletonkey.gold_charges',
  lockCharges: 'items.artifacts.skeletonkey.lock_charges',
  wallCharges: 'items.artifacts.skeletonkey.wall_charges',
  crystalCharges: 'items.artifacts.skeletonkey.crystal_charges',
  wontOpen: 'items.artifacts.skeletonkey.wont_open',
  levelUp: 'items.artifacts.skeletonkey.levelup',
  wallUnimplemented: 'engine.skeleton-key-wall-unimplemented',
} as const

export type HourglassActive = 'stasis' | 'freeze'

export interface EquippedHourglass {
  readonly item: Mutable<ItemState>
  readonly data: Mutable<ComponentState>
  readonly stats: NonNullable<ItemDefinition['artifact']>
  readonly active: HourglassActive | null
}

/**
 * `Char.INFINITE_ACCURACY` as passed to `Char.attack`'s `accMulti`. It is a
 * roll multiplier (`acuRoll *= accMulti`), NOT the `INFINITE_ACCURACY` stat
 * short-circuit, so both hit rolls are still drawn.
 */
export const CHAR_INFINITE_ACCURACY = 1_000_000

/**
 * `Mimic` subclasses (`Mimic`/`GoldenMimic`/`EbonyMimic`/`CrystalMimic`).
 * `TalismanOfForesight.scry` treats a NEUTRAL mimic as an enemy
 * (`ch instanceof Mimic`) while other neutral NPCs are skipped.
 */
export const MIMIC_TYPE_IDS: readonly ContentId[] = ['mob:mimic', 'mob:golden-mimic', 'mob:ebony-mimic', 'mob:crystal-mimic']

/** `Amulet` / `AmuletScene` confirmation, sent through the existing selection protocol. */
export const AMULET_TYPE_ID: ContentId = 'item:amulet'

/** `Amulet.doPickUp` first pickup shows `AmuletScene` with its full text. */
export const AMULET_PICKUP_MESSAGE_KEY = 'scenes.amuletscene.text'

/** `Amulet.execute(AC_END)` shows the same scene with `noText = true`. */
export const AMULET_END_MESSAGE_KEY = 'items.amulet.ac_end'

/** `AmuletScene` button order: `btnExit` then `btnStay`. */
export const AMULET_CONFIRM_OPTIONS = ['end', 'stay'] as const

export type AmuletConfirmOption = (typeof AMULET_CONFIRM_OPTIONS)[number]

/**
 * `HallsBossLevel.activateTransition`: ascending from depth 25 while carrying
 * the Amulet and not already cursed shows WndOptions(ascent_title, ascent_desc,
 * ascent_yes, ascent_no). Confirming calls `Buff.affect(AscensionChallenge)`,
 * sets `Statistics.highestAscent = 25`, then performs the transition.
 */
export const AMULET_ASCENT_MESSAGE_KEY = 'items.amulet.ascent_title'

export const AMULET_ASCENT_OPTIONS = ['yes', 'no'] as const

export type AmuletAscentOption = (typeof AMULET_ASCENT_OPTIONS)[number]

/** `actors/mobs/npcs/Wandmaker.java`; generation writes it on Prison depths 7-9. */
export const WANDMAKER_MOB_TYPE_ID: ContentId = 'mob:wandmaker'

/**
 * `WndWandmaker` reward window, exposed through the existing confirmation
 * request. The two reward buttons are `wand1`/`wand2`; Cancel only closes.
 */
export const WANDMAKER_REWARD_MESSAGE_KEY = 'windows.wndwandmaker.select_reward'

export const WANDMAKER_REWARD_OPTIONS = ['wand1', 'wand2'] as const

export type WandmakerRewardSlot = (typeof WANDMAKER_REWARD_OPTIONS)[number]

/**
 * The generated `quest:wandmaker` map component. Unlike `Ghost.Quest`, the
 * upstream Wandmaker quest lives in static fields; the Web port persists it on
 * the level so it survives save/load and floor transitions.
 */
export interface WandmakerQuestComponentData {
  readonly quest: WandmakerQuestSave
}

export function isWandmakerRewardSlot(value: unknown): value is WandmakerRewardSlot {
  return value === 'wand1' || value === 'wand2'
}

/** `actors/mobs/npcs/Blacksmith.java`; BlacksmithRoom places it on Caves 12-14. */
export const BLACKSMITH_MOB_TYPE_ID: ContentId = 'mob:blacksmith'

export const BLACKSMITH_PICKAXE_TYPE_ID: ContentId = 'item:pickaxe'

export const BLACKSMITH_DARK_GOLD_TYPE_ID: ContentId = 'item:dark-gold'

/** Every blacksmith selection request id starts with this prefix. */
export const BLACKSMITH_REQUEST_PREFIX = 'blacksmith:'

export const BLACKSMITH_DELIVERY_MESSAGE_KEY = 'blacksmith:delivery'

export const BLACKSMITH_MENU_MESSAGE_KEY = 'blacksmith:menu'

/** `WndBlacksmith` button order. */
export const BLACKSMITH_MENU_OPTIONS = ['pickaxe', 'reforge', 'harden', 'upgrade', 'smith', 'cashout'] as const

export type BlacksmithMenuOption = (typeof BLACKSMITH_MENU_OPTIONS)[number]

export const BLACKSMITH_DELIVERY_OPTIONS = ['done', 'not-yet'] as const

/** `WndBlacksmith`/`WndReforge`/`WndSmith` item selectors use `sourceItemId` only as a marker. */
export const BLACKSMITH_ITEM_SOURCE = 'blacksmith'

export interface BlacksmithQuestComponentData {
  readonly quest: BlacksmithQuestSave
}

export function isBlacksmithMenuOption(value: unknown): value is BlacksmithMenuOption {
  return typeof value === 'string' && (BLACKSMITH_MENU_OPTIONS as readonly string[]).includes(value)
}

/** `actors/mobs/npcs/Imp.java`; AmbitiousImpRoom places it on City 17-19. */
export const IMP_MOB_TYPE_ID: ContentId = 'mob:imp'

export const DWARF_TOKEN_TYPE_ID: ContentId = 'item:dwarf-token'

/** `windows/WndImpOld.java`: one reward button plus the window close action. */
export const IMP_REWARD_MESSAGE_KEY = 'windows.wndimpold.message'

export const IMP_REWARD_OPTIONS = ['reward', 'cancel'] as const

export type ImpRewardOption = (typeof IMP_REWARD_OPTIONS)[number]

export const IMP_QUEST_REQUEST_PREFIX = 'imp:'

/** Pinned legacy `Imp.interact` dialogue keys and Chinese renderings. */
export const IMP_DIALOGUE = Object.freeze({
  oldIntroKey: 'actors.mobs.npcs.imp.old_intro',
  oldIntro: '你是冒险者吗？我最喜欢冒险者了！需要杀什么东西的时候，找他们准没错，对吧？当然，得给报酬 ;)',
  oldMonks1Key: 'actors.mobs.npcs.imp.old_monks_1',
  oldMonks1: '我这儿要杀的是_武僧_。你看，我打算在这附近做点小生意，可那群疯子自己什么都不买，还会把别的客人吓跑。所以麻烦你帮我杀……就杀_五只_吧，报酬少不了你的。',
  oldGolems1Key: 'actors.mobs.npcs.imp.old_golems_1',
  oldGolems1: '我这儿要杀的是_石魔像_。你看，我打算在这附近做点小生意，可那些蠢石头会砸了我的买卖！跟一群会走路的烂花岗岩讲道理？见鬼去吧！所以麻烦你帮我杀……就杀_四只_吧，报酬少不了你的。',
  oldMonks2Key: 'actors.mobs.npcs.imp.old_monks_2',
  oldMonks2: '哦，你还活着啊！我就知道你的功夫更胜一筹 ;) 别忘了捡那些代币。',
  oldGolems2Key: 'actors.mobs.npcs.imp.old_golems_2',
  oldGolems2: '石魔像狩猎进行得怎么样了？别忘了捡那些代币。',
  cyaKey: 'actors.mobs.npcs.imp.cya',
  cya: '回头见，%s！',
  rewardMessageKey: IMP_REWARD_MESSAGE_KEY,
  rewardMessage: '哦太好了！你就是我的英雄！\n关于报酬，我现在身上没带现金，不过我有更好的东西给你。这是我的传家宝戒指：我爷爷从一位死掉的圣骑士手指上摘下来的。',
  rewardLabelKey: 'windows.wndimpold.reward',
  rewardLabel: '拿走戒指',
})

export interface ImpQuestComponentData {
  readonly quest: ImpQuestSave
}

export function isImpRewardOption(value: unknown): value is ImpRewardOption {
  return value === 'reward' || value === 'cancel'
}

/** `actors/mobs/npcs/Ghost.java`. */
export const GHOST_MOB_TYPE_ID: ContentId = 'mob:sad-ghost'

/** `Ghost.Quest` bundle stored on the Ghost mob itself (upstream is static). */
export const GHOST_QUEST_COMPONENT: ContentId = 'quest:sad-ghost'

/** Ownership marker `Ghost.interact` puts on the spawned FetidRat/Trickster/Crab. */
export const GHOST_QUEST_ENEMY_COMPONENT: ContentId = 'quest:ghost-enemy'

/** `WndSadGhost` reward window, exposed through the confirmation request. */
export const GHOST_QUEST_REWARD_MESSAGE_KEY = 'windows.wndsadghost.select_reward'

export const GHOST_QUEST_REWARD_OPTIONS = ['weapon', 'armor'] as const

export type GhostQuestRewardOption = (typeof GHOST_QUEST_REWARD_OPTIONS)[number]

/** Engine-side wrapper around `Ghost.Quest.storeInBundle`'s payload. */
export interface GhostQuestComponentState {
  readonly quest: GhostQuestSave
  readonly ghostId: ActorId
  readonly bossId: ActorId | null
  /** Statistics.questScores[0] slice; rankings stay unimplemented. */
  readonly score: number
}

export function isGhostQuestItemLike(value: unknown): boolean {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.typeId === 'string'
    && Number.isSafeInteger(value.quantity)
    && Number.isSafeInteger(value.level)
    && typeof value.levelKnown === 'boolean'
    && typeof value.cursed === 'boolean'
    && typeof value.cursedKnown === 'boolean'
    && typeof value.identified === 'boolean'
    && isRecord(value.location)
    && Array.isArray(value.components)
}

export function isGhostQuestAffixLike(value: unknown): boolean {
  return isRecord(value) && typeof value.upstreamClass === 'string' && typeof value.kind === 'string'
}

/** Validates the versioned `quest:sad-ghost` payload; unknown saves must fail. */
export function isGhostQuestComponentData(data: JsonObject): boolean {
  if (!Number.isSafeInteger(data.ghostId) || Number(data.ghostId) <= 0) return false
  if (data.bossId !== null && (!Number.isSafeInteger(Number(data.bossId)) || Number(data.bossId) <= 0)) return false
  if (!Number.isSafeInteger(Number(data.score))) return false
  const quest = data.quest
  if (!isRecord(quest)) return false
  const record = quest as Record<string, unknown>
  if (record.schema !== GHOST_QUEST_SCHEMA || record.version !== GHOST_QUEST_VERSION) return false
  if (typeof record.spawned !== 'boolean') return false
  if (!record.spawned) return true
  if (record.type !== 1 && record.type !== 2 && record.type !== 3) return false
  if (typeof record.given !== 'boolean' || typeof record.processed !== 'boolean') return false
  if (!Number.isSafeInteger(record.depth) || Number(record.depth) < 2 || Number(record.depth) > 4) return false
  if (record.processed === true && record.given !== true) return false
  for (const key of ['weapon', 'armor'] as const) {
    if (record[key] !== null && record[key] !== undefined && !isGhostQuestItemLike(record[key])) return false
  }
  for (const key of ['enchant', 'glyph'] as const) {
    if (record[key] !== null && record[key] !== undefined && !isGhostQuestAffixLike(record[key])) return false
  }
  return true
}

installWealthExoticLookup(exoticConversionTarget)

/** `Artifact.ArtifactBuff.charge` integer/partial rollover shared by this batch. */
export function addArtifactCharge(charge: number, partialCharge: number, cap: number, amount: number): { charge: number; partialCharge: number } {
  let nextCharge = Math.trunc(charge)
  let nextPartial = Math.fround(Math.fround(partialCharge) + Math.fround(amount))
  while (nextPartial >= 1) {
    nextCharge++
    nextPartial = Math.fround(nextPartial - 1)
  }
  if (cap > 0 && nextCharge >= cap) {
    nextCharge = cap
    nextPartial = 0
  }
  return { charge: nextCharge, partialCharge: nextPartial }
}
