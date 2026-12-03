/*
 *
 * Sources are pinned to the upstream commit and cited per entry. This module is pure
 * data/factory code: no DOM, no wall clock, no gameplay RNG, no engine mutation.
 * Definition status "ported" only means the static source data and instance factory
 * are implemented. It is NOT an end-to-end behavior/parity claim.
 */
import type {
  ActorId, ActorState, Cell, ComponentState, ContentDefinition, ContentId, EquipmentSlot,
  GameError, HeroClass, HeroState, ItemId, ItemLocation, ItemState, JsonObject, LevelId, MapState,
  MobAiState, MobState,
} from './contracts'
import { weaponLevel } from './weapon-level'
import { SURVIVAL_CODEC_IDS, SURVIVAL_CODEC_VERSION } from './survival'
import { isSandalsSeedKind } from './artifact-passives'
import { ITEM_IDS, LEVEL_IDS, MOB_IDS, SRC, isVaultMobType } from './content-ids'
import { MOB_DEFINITIONS } from './content-mobs'
import { ITEM_DEFINITIONS } from './content-items'
import { isDartType, MAX_DURABILITY as MISSILE_MAX_DURABILITY } from './darts'
import { isElementalMobType } from './elemental'
import { armorDrRange as challengeArmorDrRange } from './challenges'
import {
  JOURNAL_PAGE_COMPONENT_ID,
  isJournalDocument,
  isJournalPageForItem,
  isJournalPageItem,
  type JournalPageRef,
} from './journal-pages'

export { ITEM_IDS, LEVEL_IDS, MOB_IDS, type ItemContentId, type LevelContentId, type MobContentId } from './content-ids'
export { MOB_DEFINITIONS } from './content-mobs'
export { ITEM_DEFINITIONS } from './content-items'



export const CONTENT_CODEC_VERSION = 1 as const
export const CONTENT_CODEC_IDS = {
  weapon: 'content:weapon',
  missile: 'content:missile',
  armor: 'content:armor',
  seal: 'content:seal',
  sealAttachment: 'content:seal-attachment',
  food: 'content:food',
  waterskin: 'content:waterskin',
  bag: 'content:bag',
  key: 'content:key',
  swarm: 'content:swarm',
  itemKnowledge: 'content:item-knowledge',
  wandCharger: 'content:wand-charger',
  /** `Ring.levelsToID`: one hero level of use identifies the ring type. */
  ring: 'content:ring',
  artifact: 'content:artifact',
  ankh: 'content:ankh',
  /** `CeremonialCandle.aflame`: persisted per candle (`Bundle` key AFLAME). */
  ceremonialCandle: 'content:ceremonial-candle',
  /** `SummonElemental.summonClass`: the imbued summon variant (Spell field). */
  summonElemental: 'content:summon-elemental',
  /**
   * `BeaconOfReturning.BeaconTracker` (v3.3 moved the destination from the item
   * to a hero Buff). The Web slice stores the same depth/cell on the hero.
   */
  beaconReturn: 'content:beacon-return',
  /** `ReclaimTrap.ReclaimedTrap` Buff: the stored trap class. */
  reclaimedTrap: 'content:reclaimed-trap',
  /** `Wand.curseInfusionBonus` for wands (weapons/armor keep it in their codec). */
  curseInfusion: 'content:curse-infusion',
  /**
   * `Blandfruit.potionAttrib`: the anonymous potion effect infused by cooking
   * with a seed. `null` is the raw fruit. Stored beside `content:food`.
   */
  blandfruit: 'content:blandfruit',
  /**
   * `MossyClump`/`TrapMechanism` `feels` + `shuffles` (upstream Item Bundle
   * fields). Only those two trinkets persist this component.
   */
  trinketFeelings: 'content:trinket-feelings',
  /**
   * `TrinketCatalyst.rolled_trinkets`: the four rolled options survive save and
   * load, exactly like the upstream item field.
   */
  trinketCatalyst: 'content:trinket-catalyst',
  /** `DocumentPage.page`: the `Document` enum + page name (upstream Bundle PAGE). */
  journalPage: JOURNAL_PAGE_COMPONENT_ID,
} as const satisfies Record<string, ContentId>
export type ContentCodecId = (typeof CONTENT_CODEC_IDS)[keyof typeof CONTENT_CODEC_IDS]

/**
 * `Potion.SeedToPotion.types`: the seed used to cook a Blandfruit and the potion
 * effect it imbues. `Blandfruit.cook(seed)` looks the potion class up here.
 */
export const BLANDFRUIT_SEED_POTIONS = Object.freeze({
  [ITEM_IDS.blindweedSeed]: ITEM_IDS.potionOfInvisibility,
  [ITEM_IDS.mageroyalSeed]: ITEM_IDS.potionOfPurity,
  [ITEM_IDS.earthrootSeed]: ITEM_IDS.potionOfParalyticGas,
  [ITEM_IDS.fadeleafSeed]: ITEM_IDS.potionOfMindVision,
  [ITEM_IDS.firebloomSeed]: ITEM_IDS.potionOfLiquidFlame,
  [ITEM_IDS.icecapSeed]: ITEM_IDS.potionOfFrost,
  [ITEM_IDS.rotberrySeed]: ITEM_IDS.potionOfStrength,
  [ITEM_IDS.sorrowmossSeed]: ITEM_IDS.potionOfToxicGas,
  [ITEM_IDS.starflowerSeed]: ITEM_IDS.potionOfExperience,
  [ITEM_IDS.stormvineSeed]: ITEM_IDS.potionOfLevitation,
  [ITEM_IDS.sungrassSeed]: ITEM_IDS.potionOfHealing,
  [ITEM_IDS.swiftthistleSeed]: ITEM_IDS.potionOfHaste,
} satisfies Record<string, ContentId>)

export const BLANDFRUIT_POTION_TYPE_IDS: readonly ContentId[] = Object.freeze([...new Set(Object.values(BLANDFRUIT_SEED_POTIONS))])

export function isBlandfruitPotionType(value: unknown): value is ContentId {
  return typeof value === 'string' && (BLANDFRUIT_POTION_TYPE_IDS as readonly string[]).includes(value)
}

export const HERO_ID: ContentId = 'hero:warrior'
/** Upstream HeroClass.WARRIOR automatically identifies these classes at creation. */
export const WARRIOR_AUTOMATICALLY_IDENTIFIED: readonly ContentId[] = [
  ITEM_IDS.potionOfHealing,
  ITEM_IDS.scrollOfIdentify,
]

/** Base hero classes currently selectable. Missing classes stay explicit in the UI. */
export const HERO_CLASSES: readonly HeroClass[] = ['warrior', 'duelist', 'rogue', 'mage', 'huntress', 'cleric']
export const HERO_CLASS_NAMES: Readonly<Record<HeroClass, string>> = {
  warrior: '战士', duelist: '决斗家', mage: '法师', rogue: '盗贼', huntress: '女猎人', cleric: '牧师',
}
export interface HeroClassKit {
  readonly weapon: ContentId
  readonly artifact?: ContentId
  readonly extras: readonly { readonly typeId: ContentId; readonly quantity: number }[]
  readonly known: readonly ContentId[]
}
export const HERO_CLASS_KITS: Readonly<Record<'warrior' | 'duelist' | 'rogue' | 'mage' | 'huntress' | 'cleric', HeroClassKit>> = {
  warrior: {
    weapon: ITEM_IDS.wornShortsword,
    extras: [{ typeId: ITEM_IDS.throwingStone, quantity: 3 }],
    known: [...WARRIOR_AUTOMATICALLY_IDENTIFIED],
  },
  duelist: {
    weapon: ITEM_IDS.rapier,
    extras: [{ typeId: ITEM_IDS.throwingSpike, quantity: 2 }, { typeId: ITEM_IDS.potionOfStrength, quantity: 1 }],
    known: [ITEM_IDS.rapier, ITEM_IDS.throwingSpike, ITEM_IDS.potionOfStrength, ITEM_IDS.scrollOfIdentify],
  },
  rogue: {
    weapon: ITEM_IDS.dagger,
    artifact: ITEM_IDS.cloakOfShadows,
    extras: [{ typeId: ITEM_IDS.throwingKnife, quantity: 3 }],
    known: [ITEM_IDS.dagger, ITEM_IDS.cloakOfShadows, ITEM_IDS.throwingKnife, ITEM_IDS.scrollOfIdentify],
  },
  mage: {
    weapon: ITEM_IDS.magesStaff,
    extras: [{ typeId: ITEM_IDS.scrollOfUpgrade, quantity: 1 }],
    known: [ITEM_IDS.magesStaff, ITEM_IDS.scrollOfUpgrade, ITEM_IDS.scrollOfIdentify],
  },
  huntress: {
    weapon: ITEM_IDS.gloves,
    extras: [{ typeId: ITEM_IDS.spiritBow, quantity: 1 }],
    known: [ITEM_IDS.gloves, ITEM_IDS.spiritBow, ITEM_IDS.scrollOfIdentify],
  },
  cleric: {
    weapon: ITEM_IDS.cudgel,
    artifact: ITEM_IDS.holyTome,
    extras: [],
    known: [ITEM_IDS.cudgel, ITEM_IDS.holyTome, ITEM_IDS.scrollOfIdentify],
  },
}

/** Structured content error. Engine adapters may map this to GameError.toJSON(). */
export class ContentError extends Error {
  readonly code: GameError['code']
  readonly details: JsonObject
  constructor(code: GameError['code'], message: string, details: JsonObject = {}) {
    super(message)
    this.name = 'ContentError'
    this.code = code
    this.details = details
  }
  toJSON(): GameError {
    return { code: this.code, message: this.message, details: this.details }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isPositiveInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const isUInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

function assertRule(test: unknown, code: GameError['code'], message: string, details: JsonObject = {}): asserts test {
  if (!test) throw new ContentError(code, message, details)
}

export type MobLootRule = {
  readonly kind: 'class' | 'category' | 'item'
  readonly target: string
  readonly chance: number
  readonly implemented: boolean
  /** Fixed drop quantity; absent means 1. */
  readonly quantity?: number
  readonly note?: string
}

export type MobSpecialRule =
  | {
      readonly kind: 'goo'
      readonly strongerBossesHp: number
      readonly enragedHpNumerator: 2
      readonly normal: { readonly defenseSkill: number; readonly attackSkill: number; readonly damageMin: number; readonly damageMax: number }
      readonly enraged: { readonly defenseSkill: number; readonly attackSkill: number; readonly damageMin: number; readonly damageMax: number }
      readonly pumped: {
        readonly accuracyMultiplier: number
        readonly damageMultiplier: number
        readonly normalDamageMin: number
        readonly normalDamageMax: number
        readonly enragedDamageMin: number
        readonly enragedDamageMax: number
        readonly range: number
        readonly windupTurns: number
        readonly initialPumpedUp: number
      }
      readonly healing: {
        readonly waterOnly: true
        readonly normalIncrement: number
        readonly strongerBossesMaxIncrement: number
        readonly resetWhenNotHealing: true
      }
      readonly deathDrops: {
        readonly keyTypeId: ContentId
        readonly keyDepth: number
        readonly blobTypeId: ContentId
        readonly blobWeights: readonly number[]
        readonly blobCounts: readonly number[]
      }
    }
  | {
      readonly kind: 'swarm-split'
      readonly splitDelay: number
      readonly minHpSurplus: number
      readonly neighbors: 'orthogonal'
      readonly cloneGenerationIncrement: number
      readonly cloneExperience: number
      readonly initialGeneration: number
      readonly lootChanceFormula: string
      readonly lootLimit: 'SWARM_HP'
    }
  | {
      readonly kind: 'slime-damage-compression'
      readonly threshold: number
      readonly formula: string
      readonly rounding: 'toward-zero'
      readonly lootChanceFormula: string
      readonly lootCategory: 'WEP_T2'
      readonly lootLevel: number
      readonly lootLimit: 'SLIME_WEP'
    }
  | {
      readonly kind: 'guardian-depth'
      readonly hpBase: number
      readonly hpPerDepth: number
      readonly defenseBase: number
      readonly defensePerDepth: number
      readonly attackBase: number
      readonly attackPerDepth: number
      readonly damageMinBase: number
      readonly damageMaxBase: number
      readonly damageMaxPerDepth: number
      readonly armorPerDepth: number
    }
  | {
      readonly kind: 'piranha-depth'
      readonly hpBase: number
      readonly hpPerDepth: number
      readonly defenseBase: number
      readonly defensePerDepth: number
      readonly attackSkillBase: number
      readonly attackSkillPerDepth: number
      readonly damageMinBase: number
      readonly damageMaxBase: number
      readonly damageMaxPerDepth: number
      readonly armorPerDepth: number
    }
  | {
      readonly kind: 'mimic-depth'
      readonly hpBase: number
      readonly hpPerLevel: number
      readonly defenseBase: number
      readonly attackBase: number
      readonly damageMinBase: number
      readonly damageMaxBase: number
      readonly damageMaxPerLevel: number
      readonly drPerTwoLevels: number
      readonly levelFactor?: number
    }
  | {
      /** `Wraith.adjustStats(Dungeon.scalingDepth())`: stats follow floor depth. */
      readonly kind: 'wraith-depth'
    }
  | {
      readonly kind: 'skeleton-bone-explosion'
      readonly minDamage: number
      readonly maxDamage: number
      readonly neighbors: 'king-move'
      readonly drMultiplier: number
    }
  | {
      readonly kind: 'dm100-zap'
      readonly damageMin: number
      readonly damageMax: number
      readonly timeToZap: number
    }
  | {
      readonly kind: 'succubus-blink'
      readonly cooldown: number
    }
  | {
      readonly kind: 'tengu-boss'
    }
  | {
      readonly kind: 'dm300-gas'
      readonly cooldown: number
    }
  | {
      readonly kind: 'dwarf-king-summons'
      readonly minionTypeId: ContentId
      readonly count: number
    }
  | {
      readonly kind: 'yog-summons'
      readonly minionTypeId: ContentId
      readonly count: number
    }
  | {
      readonly kind: 'scorpio-bolt'
      readonly damageMin: number
      readonly damageMax: number
    }
  | {
      readonly kind: 'eye-beam'
      readonly damageMin: number
      readonly damageMax: number
      readonly cooldown: number
    }
  | {
      readonly kind: 'golem-teleport'
      readonly cooldown: number
    }
  | {
      readonly kind: 'monk-focus'
      readonly cooldownMin: number
      readonly cooldownMax: number
    }
  | {
      readonly kind: 'warlock-bolt'
      readonly damageMin: number
      readonly damageMax: number
    }
  | {
      readonly kind: 'ghoul-split'
      readonly minionTypeId: ContentId
    }
  | {
      readonly kind: 'spinner-web'
      readonly cooldown: number
    }
  | {
      readonly kind: 'dm200-gas'
      readonly cooldown: number
    }
  | {
      readonly kind: 'shaman-bolt'
      readonly damageMin: number
      readonly damageMax: number
      readonly variant: 'red' | 'blue' | 'purple'
    }
  | {
      readonly kind: 'bat-heal'
      readonly threshold: number
    }
  | {
      readonly kind: 'necromancer-summon'
      readonly range: number
      readonly minionTypeId: ContentId
    }
  | {
      readonly kind: 'rat-ratmogrify'
      readonly implemented: false
      readonly note: string
    }

export interface MobDefinition extends ContentDefinition {
  readonly kind: 'mob'
  readonly nameKey: string
  readonly descriptionKey: string
  readonly displayName: string
  readonly hp: number
  readonly ht: number
  readonly defenseSkill: number
  readonly attackSkill: number
  readonly damageMin: number
  readonly damageMax: number
  /** Extra Char.drRoll() roll AFTER the always-present NormalIntRange(0,0). */
  readonly armorRollMin: number
  readonly armorRollMax: number
  /** Additional `NormalIntRange` draws appended after `armorRollMin/Max`. */
  readonly extraArmorRolls?: readonly { readonly min: number; readonly max: number }[]
  readonly speed: number
  readonly flying: boolean
  readonly experience: number
  readonly maxLevel: number
  readonly initialAi: MobAiState
  /** `Actor.actPriority` when it differs from the default `MOB_PRIO` (-20). */
  readonly actPriority?: number
  readonly loot: MobLootRule | null
  readonly properties?: readonly string[]
  readonly special?: MobSpecialRule
  /** Optional attackDelay multiplier (Monk 0.5). */
  readonly attackDelayFactor?: number
  readonly unavailable: readonly string[]
}

export type HeroDefinition = ContentDefinition & {
  readonly kind: 'hero'
  readonly heroClass: HeroClass
  readonly displayName: string
  readonly hp: number
  readonly ht: number
  readonly strength: number
  readonly level: number
  readonly experience: number
  readonly attackSkill: number
  readonly defenseSkill: number
  readonly inventoryOrder: readonly ContentId[]
  readonly equipment: { readonly weapon: ContentId; readonly armor: ContentId }
  readonly knownTypeIds: readonly ContentId[]
}

export type ItemAction = 'equip' | 'unequip' | 'eat' | 'drink' | 'read' | 'use' | 'throw' | 'shoot' | 'affix' | 'info' | 'open' | 'pickup' | 'unlock' | 'zap' | 'scry' | 'prick' | 'feed' | 'root' | 'summon' | 'direct' | 'outfit' | 'cast' | 'brew' | 'energize' | 'activate' | 'insert' | 'set' | 'return' | 'tip' | 'clean' | 'imbue' | 'shatter' | 'add' | 'ability'
export type ItemCategory = 'weapon' | 'armor' | 'food' | 'potion' | 'scroll' | 'spell' | 'bag' | 'quest' | 'key' | 'wand' | 'artifact' | 'ring' | 'bomb' | 'runestone' | 'trinket' | 'remains' | 'journal'

export interface WeaponStats {
  readonly weaponClass: 'melee' | 'missile'
  readonly tier: number
  readonly accuracyFactor: number
  readonly delayFactor: number
  readonly reach: number
  /** Extra defense while this melee weapon is equipped. */
  readonly defenseFactor?: number
  readonly damage: {
    readonly minBase: number
    readonly minPerLevel: number
    readonly maxBase: number
    readonly maxPerLevel: number
  }
  readonly strength: { readonly base: number; readonly tierFactor: number; readonly missilePenalty: number }
  readonly usesToID: number
  readonly availableUsesToID: number
  readonly baseChargeUse: number
  readonly stackable: boolean
  readonly bones: boolean
  readonly defaultQuantity?: number
  readonly baseUses?: number
  readonly durability?: number
  readonly sticky?: boolean
  /** Dagger/Dirk/Assassin's Blade: minimum damage as a fraction of the roll range on surprise. */
  readonly surpriseFloor?: number
  /** Flail cannot make surprise attacks. */
  readonly noSurprise?: boolean
}

export interface ArmorStats {
  readonly tier: number
  readonly strength: { readonly base: number; readonly tierFactor: number }
  readonly drMinAt0: number
  readonly drMaxAt0: number
  readonly usesToID: number
  readonly availableUsesToID: number
  readonly sealSlot: boolean
  readonly glyph: null | 'thorns' | 'entanglement' | 'stone' | 'brimstone' | 'viscosity' | 'sprint' | 'repulsion' | 'antimagic' | 'guard' | 'obscurity' | 'stasis' | 'flow' | 'camouflage' | 'potential' | 'affection' | 'bulk' | 'metabolism' | 'displacement' | 'corrosion' | 'anti-entropy' | 'overgrowth' | 'stench' | 'multiplicity'
}

export interface FoodStats {
  readonly energy: number
  readonly eatingTime: number
  readonly noFoodDivisor: number
  readonly valuePerQuantity: number
}

export interface PotionStats {
  readonly effect: 'healing' | 'strength' | 'invisibility' | 'haste' | 'experience' | 'liquid-flame' | 'frost' | 'toxic-gas' | 'purity' | 'mind-vision' | 'levitation' | 'paralytic-gas' | 'cleansing' | 'shielding' | 'corrosive-gas' | 'divine-inspiration' | 'dragons-breath' | 'earthen-armor' | 'magical-sight' | 'mastery' | 'shrouding-fog' | 'snap-freeze' | 'stamina' | 'storm-clouds'
  readonly timeToDrink: number
  readonly talentFactor: number
  readonly unique: boolean
  readonly implementation: 'engine:healing-only' | 'engine:invisibility-counter' | 'engine:haste-counter' | 'engine:experience' | 'engine:fire-seed' | 'engine:frost-shatter' | 'engine:toxic-gas' | 'engine:purity-shatter' | 'engine:mind-vision' | 'engine:levitation' | 'engine:paralytic-gas' | 'engine:strength' | 'engine:cleansing' | 'engine:shielding' | 'engine:corrosive-gas' | 'engine:divine-inspiration' | 'engine:dragons-breath' | 'engine:earthen-armor' | 'engine:magical-sight' | 'engine:mastery' | 'engine:shrouding-fog' | 'engine:snap-freeze' | 'engine:stamina' | 'engine:storm-clouds' | 'unimplemented'
  readonly effectDescription: string
}

/**
 * `items/potions/brews/*` metadata. Brews are `Potion` subclasses that keep the
 * potion category/value rules but remove AC_DRINK (except UnstableBrew).
 */
export interface BrewStats {
  readonly effect: 'aqua' | 'blizzard' | 'caustic' | 'infernal' | 'shocking' | 'unstable'
  /** `Potion.talentChance`; AquaBrew sets 1/OUT_QUANTITY. */
  readonly talentChance: number
  /** UnstableBrew re-adds AC_DRINK and its upstream default action is AC_CHOOSE. */
  readonly canDrink: boolean
  readonly implementation: 'engine:aqua-brew' | 'engine:blizzard-brew' | 'engine:caustic-brew' | 'engine:infernal-brew' | 'engine:shocking-brew' | 'engine:unstable-brew'
  readonly effectDescription: string
}

/** `items/potions/elixirs/*` metadata. Elixirs are always known and drinkable. */
export interface ElixirStats {
  readonly effect: 'aquatic-rejuvenation' | 'arcane-armor' | 'dragons-blood' | 'feather-fall' | 'honeyed-healing' | 'icy-touch' | 'might' | 'toxic-essence'
  readonly talentFactor: number
  readonly unique: boolean
  /** `Potion.canThrowPots` contains only ElixirOfHoneyedHealing among elixirs. */
  readonly canThrow: boolean
  readonly implementation: 'engine:aquatic-rejuvenation' | 'engine:arcane-armor' | 'engine:dragons-blood' | 'engine:feather-fall' | 'engine:honeyed-healing' | 'engine:icy-touch' | 'engine:might' | 'engine:toxic-essence'
  readonly effectDescription: string
}

export interface ScrollStats {
  readonly effect: 'identify' | 'upgrade' | 'teleport' | 'magic-mapping' | 'recharging' | 'lullaby' | 'remove-curse' | 'terror' | 'rage' | 'retribution' | 'transmute' | 'divination'
    | 'enchantment' | 'antimagic' | 'challenge' | 'dread' | 'foresight' | 'metamorphosis' | 'mystical-energy' | 'passage' | 'prismatic-image' | 'psionic-blast' | 'sirens-song'
  readonly timeToRead: number
  readonly talentFactor: number
  readonly implementation: 'engine:identify-selection' | 'engine:upgrade' | 'engine:upgrade-selection-only' | 'engine:teleport' | 'engine:magic-mapping' | 'engine:recharging' | 'engine:lullaby' | 'engine:remove-curse' | 'engine:terror' | 'engine:rage' | 'engine:retribution' | 'engine:transmute' | 'engine:divination'
    | 'engine:enchantment' | 'engine:antimagic' | 'engine:challenge-arena' | 'engine:dread' | 'engine:foresight' | 'engine:metamorphosis' | 'engine:artifact-recharge' | 'engine:passage' | 'engine:prismatic-guard' | 'engine:psionic-blast' | 'engine:sirens-song'
  readonly targetPredicate: '!identified' | 'upgradable' | 'transmutable' | 'any' | 'visible-enemy' | 'talents'
}

export interface RingStats {
  readonly effect: 'might' | 'accuracy' | 'evasion' | 'haste' | 'force' | 'energy' | 'furor' | 'tenacity' | 'elements' | 'sharpshooting' | 'wealth' | 'arcana'
  readonly implementation: 'engine:ring-might' | 'engine:ring-stat'
}

export interface WandStats {
  readonly maxCharges: number
  readonly initialCharges: number
  readonly damageMinBase: number
  readonly damagePerLevel: number
  readonly damageMaxBase: number
  readonly damageMaxPerLevel: number
}

export interface ArtifactStats {
  readonly levelCap: number
  readonly chargeCap: number
  readonly initialCharge: number
  readonly passive: 'thorns' | 'foresight' | 'cloak' | 'tome' | 'chalice' | 'rose' | 'horn' | 'chains' | 'armband' | 'sandals' | 'toolkit' | 'spellbook' | 'hourglass' | 'beacon' | 'key'
  readonly active: 'scry' | 'cast' | 'brew' | 'energize' | null
}

/**
 * Specialist container filter, mirroring the `instanceof` checks in each
 * `items/bags/*` subclass:
 *  - `allowedCategories` matches ported `ItemCategory` values (`scroll`,
 *    `potion`, `wand`, `bomb`, ... plus the reserved `plant-seed` category).
 *  - `allowedTypeIds` lists concrete upstream classes whose ported item uses a
 *    different category (GooBlob/MetalShard are `quest`, Stylus is `quest`,
 *    Waterskin is `quest`).
 *  - `allowedWeaponClasses` covers `MissileWeapon` in MagicalHolster.
 * A Bag item is never accepted; nested containers are not allowed (every
 * upstream subclass's `canHold` rejects `Bag`).
 */
export interface BagStats {
  readonly capacity: number
  readonly allowedCategories: readonly string[]
  readonly allowedTypeIds?: readonly string[]
  readonly allowedWeaponClasses?: readonly ('melee' | 'missile')[]
}

export interface WaterskinStats {
  readonly maxVolume: number
  readonly timeToDrink: number
  readonly healPercentPerDrop: number
  readonly implementation: 'unimplemented' | 'engine:waterskin'
}

export interface SealStats {
  readonly maxShieldBase: number
  readonly maxShieldPerArmorTier: number
  readonly upgradableOnlyAtLevelZero: boolean
  readonly implementation: 'attachment-only'
}

export interface BombStats {
  /** `Bomb.Fuse`: `Actor.addDelayed(fuse.ignite, 2)` after a lit throw. */
  readonly fuseTurns: number
  /** `Bomb.explosionRange()`; DoubleBomb overrides to 2 (not ported). */
  readonly range: number
  /** Firebomb's post-explosion Fire range. */
  readonly fireRange?: number
  /** FrostBomb's post-explosion Chill range. */
  readonly frostRange?: number
  /** ShrapnelBomb's post-explosion 8-range LOS shrapnel. */
  readonly shrapnel?: boolean
  /** ShrapnelBomb.explodesDestructively() = false. */
  readonly destructive?: boolean
  /** Post-blast variant (Arcane/FlashBang/Holy). */
  readonly variant?: 'arcane' | 'flashbang' | 'holy'
  /**
   * Additional fuse/explosion behavior:
   *  - `noisemaker`: `Noisemaker.NoisemakerFuse` arms on the first trigger, then
   *    alerts/beckons every 6 ticks and explodes when a character enters the cell.
   *  - `regrowth`: `RegrowthBomb`: no destructive blast; heals allies, seeds a
   *    volume-10 Regrowth blob and plants seeds in range 3.
   *  - `smoke`: `SmokeBomb`: adds a 1000-volume (40/cell) SmokeScreen blob in range 2.
   *  - `woolly`: `WoollyBomb`: spawns lifespan-200 (20 on boss floors) sheep in range 4.
   */
  readonly special?: 'noisemaker' | 'regrowth' | 'smoke' | 'woolly'
  readonly damageMinBase: number
  readonly damagePerDepth: number
  readonly damageMaxBase: number
  readonly damageMaxPerDepth: number
  readonly implementation: 'engine:bomb-fuse'
}

export interface KeyStats {
  readonly defaultDepth: number
  readonly timeToUnlock: number
  readonly implementation: 'pickup-only' | 'engine:lock'
}

export interface QuestStats {
  readonly energyValue: number
  readonly implementation: 'storage-only'
}

export interface ItemDefinition extends ContentDefinition {
  readonly kind: 'item'
  readonly nameKey: string
  readonly descriptionKey: string
  readonly displayName: string
  readonly category: ItemCategory
  readonly stackable: boolean
  readonly unique: boolean
  readonly bones: boolean
  readonly upgradable: boolean
  readonly identifiedByDefault: boolean
  readonly levelKnownByDefault: boolean
  readonly cursedKnownByDefault: boolean
  readonly defaultAction: ItemAction | null
  readonly equipmentSlot: EquipmentSlot | null
  readonly value: { readonly base: number; readonly perQuantity: boolean; readonly formula?: string }
  readonly actions: readonly ItemAction[]
  /**
   * Upstream `Item.actions()` returns an empty list: both base AC_DROP and
   * AC_THROW are suppressed (`CorpseDust`). Enforced by `item-actions.ts`.
   */
  readonly suppressBaseActions?: boolean
  readonly implementedActions: readonly ItemAction[]
  readonly unavailable: readonly string[]
  readonly weapon?: WeaponStats
  readonly armor?: ArmorStats
  readonly food?: FoodStats
  readonly potion?: PotionStats
  readonly brew?: BrewStats
  readonly elixir?: ElixirStats
  readonly scroll?: ScrollStats
  readonly bag?: BagStats
  readonly waterskin?: WaterskinStats
  readonly seal?: SealStats
  readonly key?: KeyStats
  readonly bomb?: BombStats
  readonly quest?: QuestStats
  readonly wand?: WandStats
  readonly ring?: RingStats
  readonly ankh?: { readonly implementation: 'engine:ankh' }
  readonly artifact?: ArtifactStats
}

export interface CreateItemOptions {
  readonly level?: number
  readonly levelKnown?: boolean
  readonly cursed?: boolean
  readonly cursedKnown?: boolean
  readonly identified?: boolean
  readonly setID?: string
  readonly depth?: number
  readonly volume?: number
  readonly seal?: { readonly level: number } | null
  readonly charges?: number
  /** `DocumentPage.page(page)`; required for the three journal page items. */
  readonly journalPage?: JournalPageRef
}

export interface HeroCreation {
  readonly hero: HeroState
  readonly items: readonly ItemState[]
  readonly actors: readonly ActorState[]
  readonly systems: readonly ComponentState[]
  readonly nextActorId: number
  readonly nextItemSequence: number
}


/**
 * Upstream values are copied from each class initializer. `armorRollMin/Max` is the
 * ADDITIONAL Char.drRoll() roll only (the always-present NormalIntRange(0,0) is not
 * counted). A max of 0 means the subclass has no extra roll and therefore consumes
 * only the two base draws.
 */

export const HERO_DEFINITION: HeroDefinition = {
  id: HERO_ID, kind: 'hero', status: 'ported',
  sourcePaths: [
    `${SRC}/actors/hero/HeroClass.java`,
    `${SRC}/actors/hero/Hero.java`,
    `${SRC}/items/weapon/melee/WornShortsword.java`,
    `${SRC}/items/armor/ClothArmor.java`,
    `${SRC}/items/BrokenSeal.java`,
    `${SRC}/items/food/Food.java`,
    `${SRC}/items/weapon/missiles/ThrowingStone.java`,
    `${SRC}/items/Waterskin.java`,
    `${SRC}/items/bags/VelvetPouch.java`,
    `${SRC}/items/potions/PotionOfHealing.java`,
    `${SRC}/items/scrolls/ScrollOfIdentify.java`,
  ],
  validation: [],
  heroClass: 'warrior', displayName: '战士',
  hp: 20, ht: 20, strength: 10, level: 1, experience: 0,
  attackSkill: 10, defenseSkill: 5,
  inventoryOrder: [ITEM_IDS.throwingStone, ITEM_IDS.food, ITEM_IDS.waterskin, ITEM_IDS.velvetPouch],
  equipment: { weapon: ITEM_IDS.wornShortsword, armor: ITEM_IDS.clothArmor },
  knownTypeIds: WARRIOR_AUTOMATICALLY_IDENTIFIED,
}


/**
 * Item definitions contain constructor/class data only. `implementedActions` is the
 * subset currently backed by content factories or an existing engine code path; it is
 * not an end-to-end validation claim. Everything else is listed in `unavailable` so
 * callers cannot silently treat an unsupported action as a successful no-op.
 * `suppressBaseActions` is the one engine-enforced veto: it marks the items whose
 * upstream `actions()` drops the base AC_DROP/AC_THROW entries entirely.
 */

const MOB_BY_ID = MOB_DEFINITIONS as Readonly<Record<string, MobDefinition>>
const ITEM_BY_ID = ITEM_DEFINITIONS as Readonly<Record<string, ItemDefinition>>

export function mobDefinition(typeId: ContentId): MobDefinition {
  const definition = MOB_BY_ID[typeId]
  assertRule(definition, 'unimplemented', `Mob content ${typeId} is not defined`, { typeId })
  return definition
}

export function itemDefinition(typeId: ContentId): ItemDefinition {
  const definition = ITEM_BY_ID[typeId]
  assertRule(definition, 'unimplemented', `Item content ${typeId} is not defined`, { typeId })
  return definition
}

/** KindOfWeapon.min/max at a level: base + level coefficient. */
export function weaponDamage(typeId: ContentId, level: number): { min: number; max: number } {
  const definition = itemDefinition(typeId)
  assertRule(definition.weapon, 'invalid-command', `${typeId} is not a weapon`, { typeId })
  assertRule(Number.isSafeInteger(level) && level >= 0, 'invalid-command', 'Weapon level must be a non-negative integer', { level })
  const { damage } = definition.weapon
  return {
    min: damage.minBase + level * damage.minPerLevel,
    max: damage.maxBase + level * damage.maxPerLevel,
  }
}

/**
 * Weapon.STRReq: (8 + round(tier*2)) - (int)(sqrt(8*level+1)-1)/2.
 * MissileWeapon subtracts 1. `MeleeWeapon.STRReq` subtracts another 2 once a
 * Potion of Mastery marked the instance (`masteryPotionBonus`); passing an
 * `ItemState` reads that persisted component, while a `ContentId` is the
 * un-attuned constructor value.
 */
export function weaponStrengthRequirement(source: ContentId | ItemState, level?: number): number {
  let typeId: ContentId
  let effectiveLevel: number
  let masteryPotionBonus = false
  if (typeof source === 'string') {
    typeId = source
    assertRule(level !== undefined && Number.isSafeInteger(level) && level >= 0, 'invalid-command', 'Weapon level must be a non-negative integer', { level: level ?? null })
    effectiveLevel = level as number
  } else {
    typeId = source.typeId
    effectiveLevel = weaponEffectiveLevel(source)
    masteryPotionBonus = source.components.find(component => component.typeId === CONTENT_CODEC_IDS.weapon)?.data.masteryPotionBonus === true
  }
  const definition = itemDefinition(typeId)
  assertRule(definition.weapon, 'invalid-command', `${typeId} is not a weapon`, { typeId })
  const { base, tierFactor, missilePenalty } = definition.weapon.strength
  const progression = Math.trunc(Math.trunc(Math.sqrt(8 * effectiveLevel + 1) - 1) / 2)
  return base + Math.round(tierFactor) - progression - missilePenalty - (masteryPotionBonus ? 2 : 0)
}

export type ArmorAugment = 'none' | 'defense' | 'evasion'

function armorComponent(item: ItemState): Record<string, unknown> | undefined {
  return item.components.find(component => component.typeId === CONTENT_CODEC_IDS.armor)?.data
}

/**
 * `Armor.tier` is instance state. `ClassArmor.upgrade` copies the source
 * armor's tier into the class-armor component, so the definition's constructor
 * tier (5) must not be used for a crowned armor.
 */
export function armorTier(item: ItemState): number {
  const tier = Number(armorComponent(item)?.tier)
  if (Number.isSafeInteger(tier) && tier > 0) return tier
  const definition = itemDefinition(item.typeId)
  assertRule(definition.armor, 'invalid-command', `${item.typeId} is not armor`, { typeId: item.typeId })
  return definition.armor.tier
}

function weaponComponent(item: ItemState): Record<string, unknown> | undefined {
  return item.components.find(component => component.typeId === CONTENT_CODEC_IDS.weapon)?.data
}

function missileComponent(item: ItemState): Record<string, unknown> | undefined {
  return item.components.find(component => component.typeId === CONTENT_CODEC_IDS.missile)?.data
}

/**
 * `Weapon.level()`: the persistent level, including the curse-infusion bonus
 * (`level += 1 + level/6`, Java integer division). `buffedLvl()` only differs
 * under Degrade, which is not modelled, so this is also the buffed level.
 * MissileWeapon inherits the same level method, so thrown weapons read the
 * persisted missile component flag.
 */
export function weaponEffectiveLevel(item: ItemState): number {
  const curseInfusionBonus = weaponComponent(item)?.curseInfusionBonus === true
    || missileComponent(item)?.curseInfusionBonus === true
  return weaponLevel(item.level, curseInfusionBonus)
}

/**
 * `Armor.level()`: the persistent level, including the curse-infusion bonus
 * (`level += 1 + level/6`, Java integer division). Temporary Degrade is not
 * modelled.
 */
export function armorEffectiveLevel(item: ItemState): number {
  const level = item.level
  return armorComponent(item)?.curseInfusionBonus === true ? level + 1 + Math.trunc(level / 6) : level
}

/** `Armor.augment`; unknown or absent values behave as `Augment.NONE`. */
export function armorAugment(item: ItemState): ArmorAugment {
  const augment = armorComponent(item)?.augment
  return augment === 'defense' || augment === 'evasion' ? augment : 'none'
}

/** `Armor.Augment.evasionFactor(level)` for an instance (`buffedLvl` has no Degrade here). */
export function armorAugmentEvasion(item: ItemState, level = armorEffectiveLevel(item)): number {
  return armorAugment(item) === 'evasion' ? Math.round((2 + level) * 2) : 0
}

function armorDrAtTier(tier: number, level: number, augment: ArmorAugment, mask = 0): { min: number; max: number } {
  // One shared formula with the pure challenge rules (`challenges.ts`), so the
  // NO_ARMOR profile cannot drift between content, engine and UI.
  return challengeArmorDrRange({ tier, level, augment }, mask)
}

/**
 * Armor.DRMin/DRMax. Passing a `ContentId` uses the definition's constructor
 * tier and `Augment.NONE`; passing an `ItemState` reads the persisted instance
 * tier, curse-infusion level and augment, which is what a crowned class armor
 * must use. `mask` is `Dungeon.challenges`; under `Challenges.NO_ARMOR` the
 * range becomes 0 .. 1 + tier + lvl + augment.defenseFactor(lvl) (Armor.java
 * L376-L403).
 */
export function armorDrRange(source: ContentId | ItemState, level?: number, mask = 0): { min: number; max: number } {
  if (typeof source === 'string') {
    const definition = itemDefinition(source)
    assertRule(definition.armor, 'invalid-command', `${source} is not armor`, { typeId: source })
    assertRule(level !== undefined && Number.isSafeInteger(level) && level >= 0, 'invalid-command', 'Armor level must be a non-negative integer', { level: level ?? null })
    return armorDrAtTier(definition.armor.tier, level as number, 'none', mask)
  }
  const definition = itemDefinition(source.typeId)
  assertRule(definition.armor, 'invalid-command', `${source.typeId} is not armor`, { typeId: source.typeId })
  const effectiveLevel = level ?? armorEffectiveLevel(source)
  assertRule(Number.isSafeInteger(effectiveLevel), 'invalid-command', 'Armor level must be a safe integer', { level: effectiveLevel })
  return armorDrAtTier(armorTier(source), effectiveLevel, armorAugment(source), mask)
}

function armorStrengthAtTier(tier: number, level: number, strength: { readonly base: number; readonly tierFactor: number }, masteryPotionBonus: boolean): number {
  // Armor.STRReq(tier, lvl): lvl = max(0, lvl); masteryPotionBonus subtracts 2.
  const lvl = Math.max(0, level)
  const progression = Math.trunc(Math.trunc(Math.sqrt(8 * lvl + 1) - 1) / 2)
  return strength.base + Math.round(tier * strength.tierFactor) - progression - (masteryPotionBonus ? 2 : 0)
}

/**
 * Armor.STRReq. A `ContentId` uses the definition's constructor tier; an
 * `ItemState` uses the persisted instance tier, curse-infusion level and
 * mastery-potion bonus.
 */
export function armorStrengthRequirement(source: ContentId | ItemState, level?: number): number {
  if (typeof source === 'string') {
    const definition = itemDefinition(source)
    assertRule(definition.armor, 'invalid-command', `${source} is not armor`, { typeId: source })
    assertRule(level !== undefined && Number.isSafeInteger(level) && level >= 0, 'invalid-command', 'Armor level must be a non-negative integer', { level: level ?? null })
    return armorStrengthAtTier(definition.armor.tier, level as number, definition.armor.strength, false)
  }
  const definition = itemDefinition(source.typeId)
  assertRule(definition.armor, 'invalid-command', `${source.typeId} is not armor`, { typeId: source.typeId })
  return armorStrengthAtTier(armorTier(source), armorEffectiveLevel(source), definition.armor.strength, armorComponent(source)?.masteryPotionBonus === true)
}

export function itemEquipmentSlot(typeId: ContentId): EquipmentSlot | null {
  return itemDefinition(typeId).equipmentSlot
}

/** BrokenSeal.WarriorShield.maxShield: 3 + 2*armor.tier + Talent.IRON_WILL points. */
export function warriorSealMaxShield(armorTier: number, ironWillTalentPoints = 0): number {
  assertRule(Number.isSafeInteger(armorTier) && armorTier >= 0, 'invalid-command', 'Armor tier must be a non-negative integer', { armorTier })
  assertRule(Number.isSafeInteger(ironWillTalentPoints) && ironWillTalentPoints >= 0, 'invalid-command', 'Iron Will points must be a non-negative integer', { ironWillTalentPoints })
  return 3 + 2 * armorTier + ironWillTalentPoints
}

/**
 * Upstream MissileWeapon.set_id is SecureRandom.nextLong(), which is not reproducible
 * from the run seed. The Web factory derives a stable unsigned 64-bit decimal string
 * from the explicit item id instead. This is a recorded determinism difference, not a
 * claim of Java parity; callers that split/restore a stack must reuse options.setID.
 */
export function deterministicSetID(id: ItemId): string {
  let hash = 0xcbf29ce484222325n
  const prime = 0x100000001b3n
  const mask = (1n << 64n) - 1n
  for (let i = 0; i < id.length; i++) {
    hash ^= BigInt(id.charCodeAt(i))
    hash = (hash * prime) & mask
  }
  return hash.toString(10)
}

function contentComponent(typeId: ContentCodecId, data: JsonObject): ComponentState {
  return { typeId, version: CONTENT_CODEC_VERSION, data }
}

function isNullishString(value: unknown): value is string | null {
  return value === null || isNonEmptyString(value)
}

function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString) && new Set(value).size === value.length
}

/**
 * `DriedRose.weapon`/`armor`: an item object owned by the rose rather than by
 * the hero. Only the fields the codec/engine actually read are validated; the
 * nested item is not part of the world item graph, so it is not re-validated as
 * an `ItemState` location.
 */
function isHeldArtifactItem(value: unknown): boolean {
  if (!isRecord(value) || !isNonEmptyString(value.typeId)) return false
  const definition = ITEM_BY_ID[value.typeId]
  if (!definition || (definition.weapon?.weaponClass !== 'melee' && definition.armor === undefined)) return false
  return isNonEmptyString(value.id) && isPositiveInt(value.quantity)
    && Number.isInteger(value.level) && ['levelKnown', 'cursed', 'cursedKnown', 'identified'].every(key => typeof value[key] === 'boolean')
    && isRecord(value.location) && Array.isArray(value.components)
}

/**
 * `UnstableSpellbook.scrolls` entry: a scroll content id that the SCROLL deck
 * can actually draw (`Generator.Category.SCROLL.classes`).
 */
function isStoredScrollTypeId(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const definition = ITEM_BY_ID[value]
  return definition !== undefined && definition.category === 'scroll'
}

/** Strict v1 codec validator. Unknown typeIds return false. */
export function validateContentComponent(component: ComponentState): boolean {
  if (!isRecord(component) || component.version !== CONTENT_CODEC_VERSION || !isRecord(component.data)) return false
  const d = component.data
  switch (component.typeId) {
    case CONTENT_CODEC_IDS.weapon:
      return isPositiveInt(d.tier) && isFiniteNumber(d.usesLeftToID) && d.usesLeftToID >= 0 &&
        isFiniteNumber(d.availableUsesToID) && d.availableUsesToID >= 0 &&
        (d.augment === 'none' || d.augment === 'speed' || d.augment === 'damage') && (d.enchantment === null || d.enchantment === undefined || ['chilling', 'venomous', 'shocking', 'burning', 'blooming', 'vorpal', 'eldritch', 'projecting', 'kinetic', 'corrupting', 'crystal', 'vampiric', 'elastic', 'grim', 'precise', 'lucky', 'blocking', 'unstable', 'antimagic', 'polarized', 'friendly', 'pressurized', 'annoying', 'displacing', 'dazzling', 'wayward', 'wondrous', 'sacrificial', 'explosive'].includes(String(d.enchantment))) &&
        isBoolean(d.enchantHardened) && isBoolean(d.curseInfusionBonus) && isBoolean(d.masteryPotionBonus)
    case CONTENT_CODEC_IDS.missile:
      return isFiniteNumber(d.durability) && d.durability >= 0 && typeof d.setID === 'string' && /^\d+$/.test(d.setID) &&
        isBoolean(d.extraThrownLeft) && isBoolean(d.spawned) &&
        (d.curseInfusionBonus === undefined || isBoolean(d.curseInfusionBonus)) &&
        (d.augment === undefined || d.augment === 'none' || d.augment === 'speed' || d.augment === 'damage')
    case CONTENT_CODEC_IDS.armor:
      return isPositiveInt(d.tier) && isFiniteNumber(d.usesLeftToID) && d.usesLeftToID >= 0 &&
        isFiniteNumber(d.availableUsesToID) && d.availableUsesToID >= 0 &&
        (d.augment === 'none' || d.augment === 'defense' || d.augment === 'evasion') &&
        (d.glyph === null || d.glyph === undefined || ['thorns', 'entanglement', 'stone', 'brimstone', 'viscosity', 'sprint', 'repulsion', 'antimagic', 'guard', 'obscurity', 'stasis', 'flow', 'camouflage', 'potential', 'affection', 'bulk', 'metabolism', 'displacement', 'corrosion', 'anti-entropy', 'overgrowth', 'stench', 'multiplicity'].includes(String(d.glyph))) && isBoolean(d.glyphHardened) &&
        isBoolean(d.curseInfusionBonus) && isBoolean(d.masteryPotionBonus)
    case CONTENT_CODEC_IDS.sealAttachment:
      return d.itemTypeId === ITEM_IDS.brokenSeal && isUInt(d.level) && isBoolean(d.levelKnown) &&
        isBoolean(d.cursedKnown) && isNullishString(d.glyph)
    case CONTENT_CODEC_IDS.seal:
      return isNullishString(d.glyph)
    case CONTENT_CODEC_IDS.food:
      return isFiniteNumber(d.energy) && d.energy >= 0 && isFiniteNumber(d.eatingTime) && d.eatingTime > 0
    case CONTENT_CODEC_IDS.blandfruit:
      // `Blandfruit.potionAttrib`: null for the raw fruit, otherwise the
      // SeedToPotion effect. Cooking is the only writer.
      return d.potion === null || isBlandfruitPotionType(d.potion)
    case CONTENT_CODEC_IDS.trinketFeelings:
      // `MossyClump`/`TrapMechanism` Bundle fields `feels` (boolean list) and
      // `shuffles` (int). An empty list is the pre-refill state.
      return Array.isArray(d.feels) && d.feels.every(isBoolean) && isUInt(d.shuffles)
    case CONTENT_CODEC_IDS.trinketCatalyst:
      // `TrinketCatalyst.rolled_trinkets`: concrete Trinket instances only.
      // `RandomTrinket` is unreachable in the pinned commit and is represented
      // by the literal 'random' for legacy restore.
      return Array.isArray(d.rolledTrinkets) && d.rolledTrinkets.every(option =>
        option === 'random' || (typeof option === 'string' && option !== ITEM_IDS.trinketCatalyst && ITEM_BY_ID[option]?.category === 'trinket'))
    case CONTENT_CODEC_IDS.waterskin:
      return d.maxVolume === 20 && isUInt(d.volume) && d.volume <= 20
    case CONTENT_CODEC_IDS.bag:
      // The content definition is authoritative for routing; the persisted copy
      // is a structural snapshot so an old save can be inspected after a content
      // update. Capacity is validated as a positive integer because each
      // upstream Bag subclass may override `capacity()` (all ported ones use 19).
      return isPositiveInt(d.capacity) && isStringList(d.allowedCategories) &&
        (d.allowedTypeIds === undefined || isStringList(d.allowedTypeIds)) &&
        (d.allowedWeaponClasses === undefined || (isStringList(d.allowedWeaponClasses) && d.allowedWeaponClasses.every(value => value === 'melee' || value === 'missile')))
    case CONTENT_CODEC_IDS.key:
      return isUInt(d.depth)
    case CONTENT_CODEC_IDS.ring:
      return isFiniteNumber(d.levelsToID)
    case CONTENT_CODEC_IDS.wandCharger:
      // `Wand.resinBonus`: optional so pre-resin saves keep loading; writers
      // (ArcaneResin/ScrollOfTransmutation) always store it. The ID meters are
      // optional for saves written before identification-by-use.
      return isFiniteNumber(d.partial) && d.partial >= 0 && d.partial < 1 &&
        (d.usesLeftToID === undefined || isFiniteNumber(d.usesLeftToID)) &&
        (d.availableUsesToID === undefined || isFiniteNumber(d.availableUsesToID)) &&
        (d.resinBonus === undefined || isUInt(d.resinBonus))
    case CONTENT_CODEC_IDS.ankh:
      return typeof d.blessed === 'boolean'
    case CONTENT_CODEC_IDS.ceremonialCandle:
      return typeof d.aflame === 'boolean'
    case CONTENT_CODEC_IDS.artifact:
      // `SandalsOfNature` additionally persists `seeds`/`curSeedEffect`
      // (SandalsOfNature.java L245-L269). Other artifacts leave both absent.
      // `DriedRose` persists `talkedTo`/`firstSummon`/`ghostID` and the ghost's
      // held weapon/armor. Upstream stores those two as item objects inside the
      // rose (`bundle.put(WEAPON, weapon)`), so the Web codec does the same: the
      // nested ItemState leaves `w.items` while the ghost holds it.
      // `partialCharge <= 1` (not `< 1`): DriedRose.roseRecharge increments a
      // Java float by 1/5 each turn with `while (partialCharge > 1)`, so the
      // accumulator can land on exactly 1.0 and stay there for a turn.
      // EtherealChains.chainsRecharge.gainExp adds up to 6 partial charge
      // without rolling over, and TalismanOfForesight.scry can leave a negative
      // remainder ("charge debt"), so the accumulator is only required to be a
      // finite float. `warmUpDelay` is AlchemistsToolkit.kitEnergy's float and
      // `warn` is TalismanOfForesight's persisted `checkAwareness` flag.
      return isFiniteNumber(d.charge) && d.charge >= 0 && isFiniteNumber(d.partialCharge) && isFiniteNumber(d.exp) && d.exp >= 0 && isUInt(d.cooldown)
        && (d.warmUpDelay === undefined || (isFiniteNumber(d.warmUpDelay) && d.warmUpDelay >= 0))
        && (d.warn === undefined || typeof d.warn === 'boolean')
        && (d.seeds === undefined || (Array.isArray(d.seeds) && d.seeds.every(isSandalsSeedKind) && new Set(d.seeds).size === d.seeds.length))
        && (d.curSeedEffect === undefined || d.curSeedEffect === null || isSandalsSeedKind(d.curSeedEffect))
        && (d.ghostId === undefined || (Number.isSafeInteger(d.ghostId) && Number(d.ghostId) >= -1))
        && (d.talkedTo === undefined || typeof d.talkedTo === 'boolean')
        && (d.firstSummon === undefined || typeof d.firstSummon === 'boolean')
        // `DriedRose` persists `petals` (droppedPetals); absent on older saves.
        && (d.droppedPetals === undefined || isUInt(d.droppedPetals))
        && (d.weapon === undefined || d.weapon === null || isHeldArtifactItem(d.weapon))
        && (d.armor === undefined || d.armor === null || isHeldArtifactItem(d.armor))
        // `TimekeepersHourglass` persists `sandBags` and its active TimeStasis/
        // TimeFreeze ArtifactBuff (the freeze press list and float turnsToCost).
        && (d.sandBags === undefined || isUInt(d.sandBags))
        && (d.hourglassBuff === undefined || d.hourglassBuff === null || d.hourglassBuff === 'stasis' || d.hourglassBuff === 'freeze')
        && (d.hourglassStasisTurns === undefined || (isFiniteNumber(d.hourglassStasisTurns) && d.hourglassStasisTurns >= 0))
        && (d.hourglassTurnsToCost === undefined || isFiniteNumber(d.hourglassTurnsToCost))
        && (d.hourglassPresses === undefined || (Array.isArray(d.hourglassPresses) && d.hourglassPresses.every(isUInt) && new Set(d.hourglassPresses).size === d.hourglassPresses.length))
        // `LloydsBeacon` persists `returnDepth` (-1 until SET) and `returnPos`.
        && (d.returnDepth === undefined || (Number.isSafeInteger(d.returnDepth) && Number(d.returnDepth) >= -1 && Number(d.returnDepth) <= 26))
        && (d.returnPos === undefined || isUInt(d.returnPos))
        // `UnstableSpellbook` persists its stored-scroll deck (`scrolls`). The
        // deck is drawn lazily, so a fresh book has no field yet.
        && (d.scrolls === undefined || (Array.isArray(d.scrolls) && d.scrolls.every(isStoredScrollTypeId)))
    case CONTENT_CODEC_IDS.swarm:
      return isUInt(d.generation)
    case CONTENT_CODEC_IDS.summonElemental:
      return ['newborn', 'fire', 'frost', 'shock', 'chaos'].includes(String(d.summonClass))
    case CONTENT_CODEC_IDS.beaconReturn:
      return isUInt(d.depth) && d.depth >= 1 && d.depth <= 26 && (d.branch === undefined || isUInt(d.branch)) && isUInt(d.pos)
    case CONTENT_CODEC_IDS.reclaimedTrap:
      return typeof d.trap === 'string' && /^trap:[a-z-]+$/.test(d.trap)
    case CONTENT_CODEC_IDS.curseInfusion:
      return d.bonus === true
    case CONTENT_CODEC_IDS.itemKnowledge: {
      if (!Array.isArray(d.knownTypeIds) || d.knownTypeIds.length === 0) return false
      const ids = d.knownTypeIds
      return ids.every(isNonEmptyString) && new Set(ids).size === ids.length
    }
    case CONTENT_CODEC_IDS.journalPage:
      // `DocumentPage.page` (String) plus the port's region-document selector.
      return isJournalDocument(d.document) && isNonEmptyString(d.page) && d.page.length <= 64
    default:
      return false
  }
}

const CONTENT_CODEC_ID_SET: ReadonlySet<string> = new Set(Object.values(CONTENT_CODEC_IDS))

export function isContentComponent(component: ComponentState): boolean {
  return isRecord(component) && CONTENT_CODEC_ID_SET.has(component.typeId) && validateContentComponent(component)
}

function buildItemComponents(typeId: ContentId, id: ItemId, options: CreateItemOptions): ComponentState[] {
  const definition = itemDefinition(typeId)
  if (isJournalPageItem(typeId)) {
    // createItem has already asserted that the page matches the item subclass.
    const page = options.journalPage!
    return [contentComponent(CONTENT_CODEC_IDS.journalPage, { document: page.document, page: page.page })]
  }
  if (typeId === ITEM_IDS.magesStaff) {
    return [
      contentComponent(CONTENT_CODEC_IDS.weapon, {
        tier: definition.weapon!.tier, usesLeftToID: definition.weapon!.usesToID, availableUsesToID: definition.weapon!.availableUsesToID,
        augment: 'none', enchantment: null, enchantHardened: false, curseInfusionBonus: false, masteryPotionBonus: false,
      }),
      contentComponent(CONTENT_CODEC_IDS.wandCharger, { partial: 0, resinBonus: 0, usesLeftToID: 10, availableUsesToID: 5 }),
    ]
  }
  if (definition.weapon?.weaponClass === 'melee') {
    return [contentComponent(CONTENT_CODEC_IDS.weapon, {
      tier: definition.weapon.tier, usesLeftToID: definition.weapon.usesToID, availableUsesToID: definition.weapon.availableUsesToID,
      augment: 'none', enchantment: null, enchantHardened: false, curseInfusionBonus: false, masteryPotionBonus: false,
    })]
  }
  if (definition.weapon?.weaponClass === 'missile') {
    // `Dart.setID = 0L`: every dart shares one set, and the upgraded-set
    // tracker never applies to them. Tipped darts inherit the same field.
    const setID = isDartType(typeId) ? '0' : (options.setID ?? deterministicSetID(id))
    assertRule(/^\d+$/.test(setID), 'invalid-command', 'setID must be a decimal long string', { setID })
    return [contentComponent(CONTENT_CODEC_IDS.missile, {
      durability: definition.weapon.durability ?? MISSILE_MAX_DURABILITY, setID, extraThrownLeft: false, spawned: false,
      augment: 'none', curseInfusionBonus: false,
    })]
  }
  switch (typeId) {
    case ITEM_IDS.dewdrop:
    case ITEM_IDS.driedRosePetal:
    case ITEM_IDS.corpseDust:
    case ITEM_IDS.embers:
    case ITEM_IDS.darkGold:
    case ITEM_IDS.dwarfToken:
    case ITEM_IDS.impStatue:
    case ITEM_IDS.escapeCrystal:
    case ITEM_IDS.honeypot:
    case ITEM_IDS.shatteredPot:
    case ITEM_IDS.lostBackpack:
      return []
    case ITEM_IDS.stoneOfEnchantment:
    case ITEM_IDS.stoneOfBlink:
    case ITEM_IDS.stoneOfAggression:
    case ITEM_IDS.stoneOfAugmentation:
    case ITEM_IDS.stoneOfBlast:
    case ITEM_IDS.stoneOfClairvoyance:
    case ITEM_IDS.stoneOfDeepSleep:
    case ITEM_IDS.stoneOfDetectMagic:
    case ITEM_IDS.stoneOfFear:
    case ITEM_IDS.stoneOfFlock:
    case ITEM_IDS.stoneOfIntuition:
    case ITEM_IDS.stoneOfShock:
    case ITEM_IDS.stylus:
      return []
    case ITEM_IDS.ankh:
      return [contentComponent(CONTENT_CODEC_IDS.ankh, { blessed: false })]
    case ITEM_IDS.ceremonialCandle:
      // `CeremonialCandle.aflame` starts false and is reset by doDrop/onThrow/doPickUp.
      return [contentComponent(CONTENT_CODEC_IDS.ceremonialCandle, { aflame: false })]
    case ITEM_IDS.mossyClump:
    case ITEM_IDS.trapMechanism:
      // `MossyClump`/`TrapMechanism` initialise `feels` empty and `shuffles` 0;
      // the first generated-floor feeling refills the list from seed+1.
      return [contentComponent(CONTENT_CODEC_IDS.trinketFeelings, { feels: [], shuffles: 0 })]
    case ITEM_IDS.trinketCatalyst:
      // `TrinketCatalyst.rolledTrinkets` starts empty; WndTrinket fills it.
      return [contentComponent(CONTENT_CODEC_IDS.trinketCatalyst, { rolledTrinkets: [] })]
    case ITEM_IDS.ratSkull:
    case ITEM_IDS.parchmentScrap:
    case ITEM_IDS.petrifiedSeed:
    case ITEM_IDS.exoticCrystals:
    case ITEM_IDS.dimensionalSundial:
    case ITEM_IDS.thirteenLeafClover:
    case ITEM_IDS.mimicTooth:
    case ITEM_IDS.wondrousResin:
    case ITEM_IDS.eyeOfNewt:
    case ITEM_IDS.saltCube:
    case ITEM_IDS.vialOfBlood:
    case ITEM_IDS.shardOfOblivion:
    case ITEM_IDS.chaoticCenser:
    case ITEM_IDS.ferretTuft:
    case ITEM_IDS.crackedSpyglass:
      // `Trinket` stores only Item-level data; these classes have no own fields.
      return []
    case ITEM_IDS.sandBag:
      // `TimekeepersHourglass.sandBag` has no persisted state; its `doPickUp`
      // upgrades the carried hourglass and the bag itself is never collected.
      return []
    case ITEM_IDS.ringOfMight:
    case ITEM_IDS.ringOfAccuracy:
    case ITEM_IDS.ringOfEvasion:
    case ITEM_IDS.ringOfHaste:
    case ITEM_IDS.ringOfForce:
    case ITEM_IDS.ringOfEnergy:
    case ITEM_IDS.ringOfFuror:
    case ITEM_IDS.ringOfTenacity:
    case ITEM_IDS.ringOfElements:
    case ITEM_IDS.ringOfSharpshooting:
    case ITEM_IDS.ringOfWealth:
    case ITEM_IDS.ringOfArcana:
      return [contentComponent(CONTENT_CODEC_IDS.ring, { levelsToID: 1 })]
    case ITEM_IDS.holyTome: {
      // `HolyTome.java` initializer: `charge = chargeCap = min(level()+3, 10)`.
      // The definition's chargeCap is the level-10 maximum; the effective cap is
      // level-dependent, so the created item is seeded from its actual level.
      const chargeCap = Math.min((options.level ?? 0) + 3, 10)
      return [contentComponent(CONTENT_CODEC_IDS.artifact, { charge: chargeCap, partialCharge: 0, exp: 0, cooldown: 0 })]
    }
    case ITEM_IDS.timekeepersHourglass: {
      // `TimekeepersHourglass` init: `charge = chargeCap = 5 + level()`.
      const level = Math.max(0, options.level ?? 0)
      return [contentComponent(CONTENT_CODEC_IDS.artifact, {
        charge: 5 + level, partialCharge: 0, exp: 0, cooldown: 0, sandBags: 0,
      })]
    }
    case ITEM_IDS.lloydsBeacon: {
      // `LloydsBeacon` init: `charge = 0`, `chargeCap = 3 + level()`, no SET yet.
      return [contentComponent(CONTENT_CODEC_IDS.artifact, {
        charge: 0, partialCharge: 0, exp: 0, cooldown: 0, returnDepth: -1, returnPos: 0,
      })]
    }
    case ITEM_IDS.skeletonKey: {
      // `SkeletonKey` init: `charge = chargeCap = 3 + level()/2` (int division).
      const level = Math.max(0, options.level ?? 0)
      const charge = 3 + Math.trunc(level / 2)
      return [contentComponent(CONTENT_CODEC_IDS.artifact, {
        charge, partialCharge: 0, exp: 0, cooldown: 0,
      })]
    }
    case ITEM_IDS.capeOfThorns:
    case ITEM_IDS.talismanOfForesight:
    case ITEM_IDS.cloakOfShadows:
    case ITEM_IDS.chaliceOfBlood:
    case ITEM_IDS.hornOfPlenty:
    case ITEM_IDS.etherealChains:
    case ITEM_IDS.masterThievesArmband:
    case ITEM_IDS.alchemistsToolkit:
    case ITEM_IDS.unstableSpellbook:
      return [contentComponent(CONTENT_CODEC_IDS.artifact, { charge: itemDefinition(typeId).artifact!.initialCharge, partialCharge: 0, exp: 0, cooldown: 0 })]
    case ITEM_IDS.driedRose:
      // `DriedRose` field initializers: `charge = chargeCap = 100` and
      // `droppedPetals = 0`. Read sites default a missing field to 0 so saves
      // written before petals existed load unchanged.
      return [contentComponent(CONTENT_CODEC_IDS.artifact, {
        charge: itemDefinition(typeId).artifact!.initialCharge, partialCharge: 0, exp: 0, cooldown: 0,
        droppedPetals: 0,
      })]
    case ITEM_IDS.sandalsOfNature:
      // `SandalsOfNature.java` field initializers: `charge = 0`,
      // `seeds = new ArrayList<>()`, `curSeedEffect = null`.
      return [contentComponent(CONTENT_CODEC_IDS.artifact, {
        charge: itemDefinition(typeId).artifact!.initialCharge, partialCharge: 0, exp: 0, cooldown: 0,
        seeds: [], curSeedEffect: null,
      })]
    case ITEM_IDS.wandOfMagicMissile:
    case ITEM_IDS.wandOfFireblast:
    case ITEM_IDS.wandOfFrost:
    case ITEM_IDS.wandOfLightning:
    case ITEM_IDS.wandOfDisintegration:
    case ITEM_IDS.wandOfCorrosion:
    case ITEM_IDS.wandOfPrismaticLight:
    case ITEM_IDS.wandOfTransfusion:
    case ITEM_IDS.wandOfBlastWave:
    case ITEM_IDS.wandOfRegrowth:
    case ITEM_IDS.wandOfCorruption:
    case ITEM_IDS.wandOfWarding:
    case ITEM_IDS.wandOfLivingEarth:
      return [contentComponent(CONTENT_CODEC_IDS.wandCharger, { partial: 0, resinBonus: 0, usesLeftToID: 10, availableUsesToID: 5 })]
    case ITEM_IDS.wornShortsword: {
      const weapon = itemDefinition(typeId).weapon!
      return [contentComponent(CONTENT_CODEC_IDS.weapon, {
        tier: weapon.tier, usesLeftToID: weapon.usesToID, availableUsesToID: weapon.availableUsesToID,
        augment: 'none', enchantment: null, enchantHardened: false, curseInfusionBonus: false, masteryPotionBonus: false,
      })]
    }
    case ITEM_IDS.throwingStone: {
      const weapon = itemDefinition(typeId).weapon!
      const setID = options.setID ?? deterministicSetID(id)
      assertRule(/^\d+$/.test(setID), 'invalid-command', 'setID must be a decimal long string', { setID })
      return [contentComponent(CONTENT_CODEC_IDS.missile, {
        durability: weapon.durability ?? 100, setID, extraThrownLeft: false, spawned: false,
      })]
    }
    case ITEM_IDS.clothArmor:
    case ITEM_IDS.leatherArmor:
    case ITEM_IDS.mailArmor:
    case ITEM_IDS.scaleArmor:
    case ITEM_IDS.plateArmor:
    case ITEM_IDS.warriorArmor:
    case ITEM_IDS.mageArmor:
    case ITEM_IDS.rogueArmor:
    case ITEM_IDS.huntressArmor:
    case ITEM_IDS.duelistArmor:
    case ITEM_IDS.clericArmor: {
      const armor = itemDefinition(typeId).armor!
      const components: ComponentState[] = [contentComponent(CONTENT_CODEC_IDS.armor, {
        tier: armor.tier, usesLeftToID: armor.usesToID, availableUsesToID: armor.availableUsesToID,
        augment: 'none', glyph: null, glyphHardened: false, curseInfusionBonus: false, masteryPotionBonus: false,
      })]
      if (options.seal !== undefined && options.seal !== null) {
        assertRule(isUInt(options.seal.level), 'invalid-command', 'Seal level must be a non-negative integer')
        components.push(contentComponent(CONTENT_CODEC_IDS.sealAttachment, {
          itemTypeId: ITEM_IDS.brokenSeal, level: options.seal.level, levelKnown: true, cursedKnown: true, glyph: null,
        }))
      }
      return components
    }
    case ITEM_IDS.brokenSeal:
      return [contentComponent(CONTENT_CODEC_IDS.seal, { glyph: null })]
    case ITEM_IDS.food:
    case ITEM_IDS.berries:
    case ITEM_IDS.mysteryMeat:
    case ITEM_IDS.chargrilledMeat:
    case ITEM_IDS.stewedMeat:
    case ITEM_IDS.pasty:
    case ITEM_IDS.meatPie:
    case ITEM_IDS.blandChunks:
    case ITEM_IDS.frozenCarpaccio:
    case ITEM_IDS.phantomMeat:
    case ITEM_IDS.smallRation:
    case ITEM_IDS.supplyRation: {
      const food = itemDefinition(typeId).food!
      return [contentComponent(CONTENT_CODEC_IDS.food, { energy: food.energy, eatingTime: food.eatingTime })]
    }
    case ITEM_IDS.blandfruit: {
      const food = itemDefinition(typeId).food!
      return [
        contentComponent(CONTENT_CODEC_IDS.food, { energy: food.energy, eatingTime: food.eatingTime }),
        // `Blandfruit.potionAttrib` starts null; `cook(seed)` fills it.
        contentComponent(CONTENT_CODEC_IDS.blandfruit, { potion: null }),
      ]
    }
    case ITEM_IDS.waterskin: {
      const waterskin = itemDefinition(typeId).waterskin!
      const volume = options.volume ?? 0
      assertRule(isUInt(volume) && volume <= waterskin.maxVolume, 'invalid-command', 'Waterskin volume is out of range', { volume })
      return [contentComponent(CONTENT_CODEC_IDS.waterskin, { volume, maxVolume: waterskin.maxVolume })]
    }
    case ITEM_IDS.velvetPouch:
    case ITEM_IDS.scrollHolder:
    case ITEM_IDS.potionBandolier:
    case ITEM_IDS.magicalHolster: {
      const bag = itemDefinition(typeId).bag!
      return [contentComponent(CONTENT_CODEC_IDS.bag, {
        capacity: bag.capacity,
        allowedCategories: [...bag.allowedCategories],
        ...(bag.allowedTypeIds === undefined ? {} : { allowedTypeIds: [...bag.allowedTypeIds] }),
        ...(bag.allowedWeaponClasses === undefined ? {} : { allowedWeaponClasses: [...bag.allowedWeaponClasses] }),
      })]
    }
    case ITEM_IDS.wornKey:
    case ITEM_IDS.ironKey:
    case ITEM_IDS.goldenKey:
    case ITEM_IDS.crystalKey: {
      const key = itemDefinition(typeId).key!
      const depth = options.depth ?? key.defaultDepth
      assertRule(isUInt(depth), 'invalid-command', 'Key depth must be a non-negative integer', { depth })
      return [contentComponent(CONTENT_CODEC_IDS.key, { depth })]
    }
    case ITEM_IDS.summonElemental:
      // `SummonElemental.summonClass` starts at AllyNewBornElemental.
      return [contentComponent(CONTENT_CODEC_IDS.summonElemental, { summonClass: 'newborn' })]
    case ITEM_IDS.alchemize:
    case ITEM_IDS.vaultBeacon:
    case ITEM_IDS.beaconOfReturning:
    case ITEM_IDS.curseInfusion:
    case ITEM_IDS.magicalInfusion:
    case ITEM_IDS.phaseShift:
    case ITEM_IDS.reclaimTrap:
    case ITEM_IDS.recycle:
    case ITEM_IDS.telekineticGrab:
    case ITEM_IDS.unstableSpell:
    case ITEM_IDS.wildEnergy:
      return []
    case ITEM_IDS.potionOfHealing:
    case ITEM_IDS.potionOfInvisibility:
    case ITEM_IDS.potionOfHaste:
    case ITEM_IDS.potionOfLiquidFlame:
    case ITEM_IDS.potionOfFrost:
    case ITEM_IDS.potionOfToxicGas:
    case ITEM_IDS.potionOfPurity:
    case ITEM_IDS.potionOfCleansing:
    case ITEM_IDS.potionOfShielding:
    case ITEM_IDS.potionOfCorrosiveGas:
    case ITEM_IDS.potionOfDivineInspiration:
    case ITEM_IDS.potionOfDragonsBreath:
    case ITEM_IDS.potionOfEarthenArmor:
    case ITEM_IDS.potionOfMagicalSight:
    case ITEM_IDS.potionOfMastery:
    case ITEM_IDS.potionOfShroudingFog:
    case ITEM_IDS.potionOfSnapFreeze:
    case ITEM_IDS.potionOfStamina:
    case ITEM_IDS.potionOfStormClouds:
    case ITEM_IDS.potionOfMindVision:
    case ITEM_IDS.potionOfLevitation:
    case ITEM_IDS.potionOfParalyticGas:
    case ITEM_IDS.potionOfExperience:
    case ITEM_IDS.aquaBrew:
    case ITEM_IDS.blizzardBrew:
    case ITEM_IDS.causticBrew:
    case ITEM_IDS.infernalBrew:
    case ITEM_IDS.shockingBrew:
    case ITEM_IDS.unstableBrew:
    case ITEM_IDS.elixirOfAquaticRejuvenation:
    case ITEM_IDS.elixirOfArcaneArmor:
    case ITEM_IDS.elixirOfDragonsBlood:
    case ITEM_IDS.elixirOfFeatherFall:
    case ITEM_IDS.elixirOfHoneyedHealing:
    case ITEM_IDS.elixirOfIcyTouch:
    case ITEM_IDS.elixirOfMight:
    case ITEM_IDS.elixirOfToxicEssence:
    case ITEM_IDS.scrollOfTeleportation:
    case ITEM_IDS.scrollOfMagicMapping:
    case ITEM_IDS.scrollOfRecharging:
    case ITEM_IDS.scrollOfLullaby:
    case ITEM_IDS.scrollOfTerror:
    case ITEM_IDS.scrollOfMirrorImage:
    case ITEM_IDS.scrollOfEnchantment:
    case ITEM_IDS.scrollOfAntimagic:
    case ITEM_IDS.scrollOfDivination:
    case ITEM_IDS.scrollOfRemoveCurse:
    case ITEM_IDS.scrollOfRage:
    case ITEM_IDS.scrollOfRetribution:
    case ITEM_IDS.scrollOfTransmutation:
    case ITEM_IDS.scrollOfChallenge:
    case ITEM_IDS.scrollOfDread:
    case ITEM_IDS.scrollOfForesight:
    case ITEM_IDS.scrollOfMetamorphosis:
    case ITEM_IDS.scrollOfMysticalEnergy:
    case ITEM_IDS.scrollOfPassage:
    case ITEM_IDS.scrollOfPrismaticImage:
    case ITEM_IDS.scrollOfPsionicBlast:
    case ITEM_IDS.scrollOfSirensSong:
    case ITEM_IDS.scrollOfIdentify:
    case ITEM_IDS.scrollOfUpgrade:
    case ITEM_IDS.potionOfStrength:
    case ITEM_IDS.gooBlob:
    case ITEM_IDS.kingsCrown:
    case ITEM_IDS.metalShard:
    case ITEM_IDS.tengusMask:
    // `ArcaneResin`/`LiquidMetal` add no persisted fields beyond Item data.
    case ITEM_IDS.arcaneResin:
    case ITEM_IDS.liquidMetal:
    case ITEM_IDS.bomb:
    case ITEM_IDS.doubleBomb:
    case ITEM_IDS.firebomb:
    case ITEM_IDS.frostbomb:
    case ITEM_IDS.arcaneBomb:
    case ITEM_IDS.flashbangBomb:
    case ITEM_IDS.holyBomb:
    case ITEM_IDS.noisemakerBomb:
    case ITEM_IDS.regrowthBomb:
    case ITEM_IDS.smokeBomb:
    case ITEM_IDS.woollyBomb:
    case ITEM_IDS.shrapnelBomb:
    case ITEM_IDS.energyCrystal:
    case ITEM_IDS.amulet:
    case ITEM_IDS.torch:
    // `Guidebook extends Item` and persists no own fields.
    case ITEM_IDS.guidebook:
    // `RemainsItem` subclasses add no persisted fields beyond Item data.
    case ITEM_IDS.sealShard:
    case ITEM_IDS.brokenStaff:
    case ITEM_IDS.cloakScrap:
    case ITEM_IDS.bowFragment:
    case ITEM_IDS.brokenHilt:
    case ITEM_IDS.tornPage:
    // `Plant.Seed` items carry no persisted component of their own; the plant
    // identity is the item's content id (`plants.ts` owns the seed deck).
    case ITEM_IDS.rotberrySeed:
    case ITEM_IDS.sungrassSeed:
    case ITEM_IDS.fadeleafSeed:
    case ITEM_IDS.icecapSeed:
    case ITEM_IDS.firebloomSeed:
    case ITEM_IDS.sorrowmossSeed:
    case ITEM_IDS.swiftthistleSeed:
    case ITEM_IDS.blindweedSeed:
    case ITEM_IDS.stormvineSeed:
    case ITEM_IDS.earthrootSeed:
    case ITEM_IDS.mageroyalSeed:
    case ITEM_IDS.starflowerSeed:
      return []
    default:
      throw new ContentError('unimplemented', `No component builder for ${typeId}`, { typeId })
  }
}

function copyLocation(location: ItemLocation): ItemLocation {
  switch (location.kind) {
    case 'inventory': return { kind: 'inventory', ownerId: location.ownerId, containerId: location.containerId }
    case 'equipped': return { kind: 'equipped', ownerId: location.ownerId, slot: location.slot }
    case 'heap': return { kind: 'heap', levelId: location.levelId, cell: location.cell }
    case 'pending': return { kind: 'pending', requestId: location.requestId }
    default: throw new ContentError('invalid-command', 'Unknown item location kind')
  }
}

function validateLocation(location: ItemLocation, definition: ItemDefinition): void {
  assertRule(isRecord(location), 'invalid-command', 'Item location must be an object')
  const loc = location as unknown as Record<string, unknown>
  switch (loc.kind) {
    case 'inventory':
      assertRule(isPositiveInt(loc.ownerId) && (loc.containerId === null || isNonEmptyString(loc.containerId)), 'invalid-command', 'Invalid inventory location')
      return
    case 'equipped':
      assertRule(isPositiveInt(loc.ownerId) && isNonEmptyString(loc.slot), 'invalid-command', 'Invalid equipped location')
      assertRule(definition.equipmentSlot !== null && loc.slot === definition.equipmentSlot, 'invalid-command', `${definition.id} cannot be equipped in ${String(loc.slot)}`)
      return
    case 'heap':
      assertRule(isNonEmptyString(loc.levelId) && isUInt(loc.cell), 'invalid-command', 'Invalid heap location')
      return
    case 'pending':
      assertRule(isNonEmptyString(loc.requestId), 'invalid-command', 'Invalid pending location')
      return
    default:
      throw new ContentError('invalid-command', 'Unknown item location kind', { kind: String(loc.kind) })
  }
}

/**
 * Creates one concrete ItemState. `id` and `location` are explicit; no ID, RNG or
 * wall-clock value is derived. `options` covers only fields that are not in ItemState
 * but are required by concrete upstream constructors/save data.
 */
export function createItem(
  typeId: ContentId,
  id: ItemId,
  location: ItemLocation,
  quantity: number,
  options: CreateItemOptions = {},
): ItemState {
  const definition = itemDefinition(typeId)
  assertRule(definition.status !== 'unimplemented', 'unimplemented', `Item ${typeId} is not implemented`, { typeId })
  assertRule(isNonEmptyString(id), 'invalid-command', 'Item id must be a non-empty string')
  assertRule(isPositiveInt(quantity), 'invalid-command', 'Item quantity must be a positive integer', { quantity })
  assertRule(definition.stackable || quantity === 1, 'invalid-command', `${typeId} is not stackable; quantity must be 1`, { quantity })
  validateLocation(location, definition)

  const level = options.level ?? 0
  assertRule(Number.isSafeInteger(level), 'invalid-command', 'Item level must be a safe integer', { level })
  const identified = options.identified ?? definition.identifiedByDefault
  const levelKnown = options.levelKnown ?? (options.identified === true ? true : definition.levelKnownByDefault)
  const cursedKnown = options.cursedKnown ?? (options.identified === true ? true : definition.cursedKnownByDefault)
  const cursed = options.cursed ?? false
  assertRule(isBoolean(identified) && isBoolean(levelKnown) && isBoolean(cursedKnown) && isBoolean(cursed), 'invalid-command', 'Item flags must be booleans')

  if (options.depth !== undefined) assertRule(definition.key !== undefined, 'invalid-command', `depth is not valid for ${typeId}`)
  if (options.setID !== undefined) assertRule(definition.weapon?.weaponClass === 'missile', 'invalid-command', `setID is not valid for ${typeId}`)
  if (options.volume !== undefined) assertRule(definition.waterskin !== undefined, 'invalid-command', `volume is not valid for ${typeId}`)
  if (options.seal !== undefined && options.seal !== null) assertRule(definition.armor?.sealSlot === true, 'invalid-command', `seal is not valid for ${typeId}`)
  if (isJournalPageItem(typeId)) {
    // `DocumentPage.page(page)`: a page item is meaningless without its page.
    const journalPage = options.journalPage
    assertRule(journalPage !== undefined, 'invalid-command', `${typeId} requires a journal page`)
    assertRule(isJournalPageForItem(typeId, journalPage), 'invalid-command', `Invalid journal page for ${typeId}`, {
      document: journalPage.document,
      page: journalPage.page,
    })
  } else {
    assertRule(options.journalPage === undefined, 'invalid-command', `journalPage is not valid for ${typeId}`)
  }

  const charges = definition.wand ? (options.charges ?? definition.wand.initialCharges) : undefined
  if (charges !== undefined) assertRule(isUInt(charges) && charges <= Math.min(definition.wand!.initialCharges + level, 10), 'invalid-command', 'Invalid wand charges', { charges })
  return {
    id, typeId: definition.id, quantity, level, levelKnown, cursed, cursedKnown, identified,
    ...(charges === undefined ? {} : { charges }),
    location: copyLocation(location),
    components: buildItemComponents(typeId, id, options),
  }
}

/**
 * Creates one mob at an explicit map cell. It does not roll loot, champions, rare
 * variants or FOV, and does not allocate an actor id. The caller owns scheduler time
 * and id allocation.
 */
export function createMob(typeId: ContentId, id: ActorId, map: MapState, cell: Cell, random?: { NormalIntRange(min: number, max: number): number; Int?(bound: number): number }, generated?: { readonly crystalSpireVariant?: 'blue' | 'green' | 'red'; readonly gnollGeomancerAbilityCooldown?: number; readonly gnollGeomancerRockArmor?: number }): MobState {
  const definition = mobDefinition(typeId)
  assertRule(definition.status !== 'unimplemented', 'unimplemented', `Mob ${typeId} is not implemented`, { typeId })
  assertRule(isPositiveInt(id), 'invalid-command', 'Mob id must be a positive integer', { id })
  assertRule(isRecord(map) && isNonEmptyString(map.id), 'invalid-command', 'Map must have a non-empty id')
  assertRule(Number.isSafeInteger(map.width) && map.width > 0 && Number.isSafeInteger(map.height) && map.height > 0, 'invalid-command', 'Map dimensions must be positive integers')
  assertRule(Array.isArray(map.terrain) && map.terrain.length === map.width * map.height, 'invalid-command', 'Map terrain length must equal width*height')
  assertRule(isUInt(cell) && cell < map.terrain.length, 'invalid-target', 'Mob cell is outside the map', { cell })

  if (generated?.gnollGeomancerAbilityCooldown !== undefined) assertRule(Number.isSafeInteger(generated.gnollGeomancerAbilityCooldown) && generated.gnollGeomancerAbilityCooldown >= 3 && generated.gnollGeomancerAbilityCooldown <= 5, 'invalid-command', 'Invalid generated GnollGeomancer cooldown')
  if (generated?.gnollGeomancerRockArmor !== undefined) assertRule(generated.gnollGeomancerRockArmor === 50, 'invalid-command', 'Generated GnollGeomancer requires initial RockArmor 50')
  const components: ComponentState[] = []
  if (typeId === MOB_IDS.swarm) {
    components.push(contentComponent(CONTENT_CODEC_IDS.swarm, { generation: 0 }))
  }

  const piranha = definition.special?.kind === 'piranha-depth' ? definition.special : null
  const guardian = definition.special?.kind === 'guardian-depth' ? definition.special : null
  const mimic = definition.special?.kind === 'mimic-depth' ? definition.special : null
  const mimicLevel = mimic ? (mimic.levelFactor ? Math.round(map.depth * mimic.levelFactor) : map.depth) : 0
  const hp = piranha ? piranha.hpBase + map.depth * piranha.hpPerDepth
    : guardian ? guardian.hpBase + map.depth * guardian.hpPerDepth
    : mimic ? mimic.hpBase + mimicLevel * mimic.hpPerLevel : definition.hp
  return {
    id, typeId: definition.id, kind: 'mob', levelId: map.id, time: 0, priority: definition.actPriority ?? (typeId === MOB_IDS.gnollSapper || typeId === MOB_IDS.gnollGeomancer || typeId === MOB_IDS.crystalSpire ? -21 : -20), active: true,
    pos: cell, previousPos: cell, hp, ht: hp, shielding: 0,
    alignment: mimic || typeId === MOB_IDS.sheep || typeId === MOB_IDS.crystalSpire || typeId === MOB_IDS.vaultSentry ? 'neutral' : 'enemy', buffIds: [], fieldOfView: Array(map.terrain.length).fill(false),
    flying: definition.flying, rooted: false, paralysed: 0, invisible: 0,
    ai: definition.initialAi, target: null, enemyId: null, enemySeen: false, alerted: false,
    maxLevel: definition.maxLevel, experience: definition.experience,
    goo: typeId === MOB_IDS.goo ? { pumpedUp: 0, healInc: 1 } : null,
    ...(typeId === MOB_IDS.crystalSpire ? { crystalSpireHits: 0, crystalSpireCooldown: 0, crystalSpireTargetedCells: [], ...(generated?.crystalSpireVariant ? { crystalSpireVariant: generated.crystalSpireVariant } : random?.Int ? { crystalSpireVariant: (['blue', 'green', 'red'] as const)[random.Int(3)]! } : {}) } : {}),
    ...(typeId === MOB_IDS.crystalWisp ? { ...(random?.Int ? { crystalWispVariant: (['blue', 'green', 'red'] as const)[random.Int(3)]! } : {}) } : {}),
    ...(typeId === MOB_IDS.crystalGuardian ? { crystalGuardianRecovering: false, ...(random?.Int ? { crystalGuardianVariant: (['blue', 'green', 'red'] as const)[random.Int(3)]! } : {}) } : {}),
    ...(typeId === MOB_IDS.gnollGeomancer ? { shielding: generated?.gnollGeomancerRockArmor ?? 50, gnollGeomancerRockArmor: generated?.gnollGeomancerRockArmor ?? 50, gnollGeomancerHits: 0, gnollGeomancerSapperId: null, gnollGeomancerLastAbilityWasRockfall: false, gnollGeomancerThrowingRockToPos: -1, ...(generated?.gnollGeomancerAbilityCooldown !== undefined ? { gnollGeomancerAbilityCooldown: generated.gnollGeomancerAbilityCooldown } : random ? { gnollGeomancerAbilityCooldown: random.NormalIntRange(3, 5) } : {}) } : {}),
    ...(typeId === MOB_IDS.gnollGuard ? { gnollGuardSapperId: null } : {}),
    ...(isElementalMobType(typeId) ? { elementalCooldown: random ? random.NormalIntRange(3, 5) : 0 } : {}),
    ...(isVaultMobType(typeId) ? { stealthGameplay: true } : {}),
    ...(typeId === MOB_IDS.gnollSapper ? { ...(random ? { gnollSapperAbilityCooldown: random.NormalIntRange(4, 6) } : {}), gnollSapperSpawnPos: cell, gnollSapperPartnerId: null, gnollSapperLastAbilityWasRockfall: false, gnollSapperThrowingRockFromPos: -1, gnollSapperThrowingRockToPos: -1 } : {}),
    components,
  }
}

/**
 * Creates the Warrior/WornShortsword/ClothArmor/Food/ThrowingStone/VelvetPouch/Waterskin
 * starter state exactly as HeroClass.initHero/initWarrior constructs it, except:
 *  - FOV is left empty because this signature has no MapState (engine must refresh it);
 *  - BrokenSeal is stored as an armor component, never as an inventory item;
 *  - the WarriorShield buff is returned as an actor for engine scheduling;
 *  - no PotionOfHealing/ScrollOfIdentify/ScrollOfRage instance is created.
 */
export function createHero(
  levelId: LevelId,
  cell: Cell,
  nextActorId: number,
  nextItemSequence: number,
  heroClass: HeroClass = 'warrior',
): HeroCreation {
  assertRule(isNonEmptyString(levelId), 'invalid-command', 'levelId must be a non-empty string')
  assertRule(isUInt(cell), 'invalid-command', 'Hero cell must be a non-negative integer', { cell })
  assertRule(isPositiveInt(nextActorId), 'invalid-command', 'nextActorId must be a positive integer', { nextActorId })
  assertRule(isPositiveInt(nextItemSequence), 'invalid-command', 'nextItemSequence must be a positive integer', { nextItemSequence })
  assertRule(['warrior', 'duelist', 'rogue', 'mage', 'huntress', 'cleric'].includes(heroClass), 'unimplemented', `Hero class ${heroClass} is not implemented yet`)

  let itemSequence = nextItemSequence
  const nextItemId = (): ItemId => `item:${itemSequence++}`
  const inventory = (ownerId: ActorId): ItemLocation => ({ kind: 'inventory', ownerId, containerId: null })
  const equipped = (ownerId: ActorId, slot: EquipmentSlot): ItemLocation => ({ kind: 'equipped', ownerId, slot })
  const kit = HERO_CLASS_KITS[heroClass]

  const armor = createItem(ITEM_IDS.clothArmor, nextItemId(), equipped(1, 'armor'), 1, {
    identified: true, levelKnown: true, cursedKnown: true,
    ...(heroClass === 'warrior' ? { seal: { level: 0 } } : {}),
  })
  const food = createItem(ITEM_IDS.food, nextItemId(), inventory(1), 1)
  const pouch = createItem(ITEM_IDS.velvetPouch, nextItemId(), inventory(1), 1)
  const waterskin = createItem(ITEM_IDS.waterskin, nextItemId(), inventory(1), 1, { volume: 0 })
  const weapon = createItem(kit.weapon, nextItemId(), equipped(1, 'weapon'), 1, {
    identified: true, levelKnown: true, cursedKnown: true,
  })
  const extras = kit.extras.map(extra => createItem(extra.typeId, nextItemId(), inventory(1), extra.quantity, {
    identified: true, levelKnown: true, cursedKnown: true,
  }))
  const artifact = kit.artifact ? createItem(kit.artifact, nextItemId(), equipped(1, 'artifact'), 1, { identified: true, levelKnown: true, cursedKnown: true }) : null

  const shieldId = nextActorId
  const shield: ActorState = {
    id: shieldId, typeId: 'buff:warrior-shield', kind: 'buff', levelId, time: 0, priority: -30, active: true,
    components: [{
      typeId: SURVIVAL_CODEC_IDS.warriorShield, version: SURVIVAL_CODEC_VERSION,
      data: { targetId: 1, cooldown: 0, turnsSinceEnemies: 0, initialShield: 0 },
    }],
  }
  const knowledge: ComponentState = contentComponent(CONTENT_CODEC_IDS.itemKnowledge, {
    knownTypeIds: [...new Set([...kit.known, ITEM_IDS.scrollOfIdentify])],
  })

  const hero: HeroState = {
    id: 1, typeId: HERO_ID, kind: 'hero', levelId, time: 0, priority: 0, active: true,
    pos: cell, previousPos: cell, hp: 20, ht: 20, shielding: 0, alignment: 'ally',
    buffIds: heroClass === 'warrior' ? [shieldId] : [], fieldOfView: [], flying: false, rooted: false, paralysed: 0, invisible: 0,
    heroClass, level: 1, experience: 0, strength: 10, ready: true,
    inventory: [...extras.map(item => item.id), food.id, waterskin.id, pouch.id],
    equipment: { weapon: weapon.id, 'second-weapon': null, armor: armor.id, artifact: artifact?.id ?? null, misc: null, ring: null },
    components: [],
  }

  return {
    hero,
    items: [armor, food, pouch, waterskin, weapon, ...extras, ...(artifact ? [artifact] : [])],
    actors: heroClass === 'warrior' ? [shield] : [],
    systems: [knowledge],
    nextActorId: nextActorId + (heroClass === 'warrior' ? 1 : 0),
    nextItemSequence: itemSequence,
  }
}

/**
 * Static registration for the depth-26 `LastLevel` (Amulet floor). Generation
 * data lives in `last-level.ts`/`generation.ts`; the item action behavior is
 * deliberately not claimed here.
 */
export const LAST_LEVEL_DEFINITION: ContentDefinition = {
  id: LEVEL_IDS.last,
  kind: 'level',
  status: 'ported',
  sourcePaths: [
    `${SRC}/levels/LastLevel.java`,
    `${SRC}/levels/Level.java`,
    `${SRC}/levels/features/LevelTransition.java`,
    `${SRC}/levels/painters/Painter.java`,
    `${SRC}/items/Amulet.java`,
  ],
  validation: [],
}

export const CONTENT_DEFINITIONS: ReadonlyMap<string, ContentDefinition> = new Map<string, ContentDefinition>([
  [HERO_DEFINITION.id, HERO_DEFINITION],
  ...Object.values(MOB_DEFINITIONS).map(definition => [definition.id, definition] as const),
  ...Object.values(ITEM_DEFINITIONS).map(definition => [definition.id, definition] as const),
  [LAST_LEVEL_DEFINITION.id, LAST_LEVEL_DEFINITION],
])

export const CONTENT_IDS: ReadonlySet<string> = new Set(CONTENT_DEFINITIONS.keys())

/** Map aliases for consumers that prefer ReadonlyMap over the record export. */
export const MOB_DEFINITIONS_BY_ID: ReadonlyMap<ContentId, MobDefinition> =
  new Map(Object.values(MOB_DEFINITIONS).map(definition => [definition.id, definition] as const))
export const ITEM_DEFINITIONS_BY_ID: ReadonlyMap<ContentId, ItemDefinition> =
  new Map(Object.values(ITEM_DEFINITIONS).map(definition => [definition.id, definition] as const))
export const MOB_DEFINITIONS_MAP = MOB_DEFINITIONS_BY_ID
export const ITEM_DEFINITIONS_MAP = ITEM_DEFINITIONS_BY_ID

/**
 * Honest remaining blockers for the normal initial chain. Do not clear these just to
 * make createGame return a world. They include content-side gaps and integration steps
 * that the engine/content provider must complete.
 */
export const CONTENT_CREATION_BLOCKERS: readonly string[] = [
  'Warrior automatic knowledge of ScrollOfRage is not registered: WARRIOR_AUTOMATICALLY_IDENTIFIED lists only PotionOfHealing and ScrollOfIdentify, while HeroClass.initWarrior also identifies ScrollOfRage',
  'Missile parent-stack rules are not modelled: a thrown instance does not share identification progress with its parent stack (MissileWeapon.parent, Belongings.observe/setIDReady), and setID is derived from the item id instead of SecureRandom so runs stay deterministic',
  'Most Mob.createLoot overrides are not modelled: mob-loot.ts covers the generic Generator.randomUsingDefaults roll and only mob:goo declares deathDrops',
]
