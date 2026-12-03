/*
 * Pixel Dungeon
 * Copyright (C) 2012-2015 Oleg Dolya
 * Shattered Pixel Dungeon
 * Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web buff presentation, 2026.
 *
 * Pinned sources (57a4e06a4caf162446d1c28caa7983f0493fecf0):
 *   ui/BuffIndicator.java        icon indices, NONE=127, large film 16x16
 *   ui/BuffIcon.java             large atlas frame selection
 *   actors/buffs/Buff.java       default icon NONE, buffType default NEUTRAL,
 *                                iconTextDisplay default empty
 *   actors/buffs/FlavourBuff.java iconTextDisplay is (int) visualcooldown()
 *   actors/buffs/Hunger.java     HUNGRY=300, STARVING=450, dynamic icon/name
 *   actors/buffs/Bleeding.java   icon BLEEDING, NEGATIVE
 *   actors/buffs/Ooze.java       icon OOZE, NEGATIVE
 *   actors/buffs/Healing.java    icon HEALING, POSITIVE
 *   actors/buffs/Regeneration.java  no icon override -> NONE, hidden
 *   actors/buffs/LockedFloor.java   icon LOCKED_FLOOR
 *   actors/buffs/Amok.java       AMOK (9), NEGATIVE, FlavourBuff text
 *   actors/buffs/Daze.java       DAZE (70), NEGATIVE, FlavourBuff text
 *   actors/buffs/Degrade.java    DEGRADE (48), NEGATIVE, FlavourBuff text
 *   actors/buffs/Corrosion.java  POISON (3), NEGATIVE, text is (int) damage
 *   actors/buffs/Dread.java      TERROR (10), NEGATIVE, text is remaining turns
 *   actors/buffs/Terror.java     TERROR (10), NEGATIVE, FlavourBuff text
 *   actors/buffs/Foresight.java  FORESIGHT (32), POSITIVE, FlavourBuff text
 *   actors/buffs/ArtifactRecharge.java RECHARGING (34), POSITIVE, text (int) left+1
 *   actors/buffs/PrismaticGuard.java   ARMOR (20), POSITIVE, text (int) HP
 *   actors/buffs/MagicImmune.java      COMBO (17), POSITIVE, FlavourBuff text
 *   actors/buffs/AdrenalineSurge.java  UPGRADE (50), POSITIVE, text visualcooldown
 *   actors/buffs/Combo.java            COMBO (17), POSITIVE, text (int) comboTime
 *   actors/buffs/MagicalSleep.java     MAGIC_SLEEP (30), default NEUTRAL, no text
 *   actors/buffs/FireImbue.java        IMBUE (55), POSITIVE, text (int) left
 *   actors/buffs/FrostImbue.java       IMBUE (55), POSITIVE, FlavourBuff text
 *   actors/buffs/ToxicImbue.java       IMBUE (55) only while left > 0
 *   actors/buffs/AscensionChallenge.java AMULET (59), default NEUTRAL, no text
 *   actors/buffs/AscensionChallenge.AscensionBuffBlocker  no icon override -> NONE
 *   actors/buffs/Combo.ParryTracker / RiposteTracker      no icon override -> NONE
 *   actors/hero/spells/Smite.java SmiteTracker             no icon override -> NONE
 *   actors/hero/spells/GuidingLight.java WasIlluminatedTracker -> NONE
 *   actors/hero/spells/GuidingLight.java GuidingLightPriestCooldown
 *                                        ILLUMINATED (81), NEUTRAL, text left
 *   actors/hero/Talent.java SatiatedSpellsTracker -> SPELL_FOOD (75), NEUTRAL
 *   actors/hero/Talent.java SearingLightCooldown -> TIME (7), NEUTRAL, text left
 *   items/wands/WandOfMagicMissile.java MagicCharge -> UPGRADE (50), POSITIVE
 *   items/wands/WandOfLivingEarth.java  RockArmor   -> ARMOR (20), POSITIVE, armor text
 *   items/wands/WandOfLightning.java    LightningCharge -> IMBUE (55), POSITIVE
 *   items/stones/StoneOfAggression.java Aggression -> TARGETED (54), NEGATIVE
 *   items/scrolls/exotic/ScrollOfChallenge.java ChallengeArena
 *                                        ARMOR (20), POSITIVE, text left
 *   plants/Earthroot.java Armor          ARMOR (20), POSITIVE, text level
 *   plants/Sungrass.java Health          HERB_HEALING (19), POSITIVE, text level
 *   items/BrokenSeal.java        WarriorShield icon SEAL_SHIELD and condition
 * Names come from the upstream Chinese message files:
 *   assets/messages/actors/actors_zh.properties
 *   assets/messages/items/items_zh.properties
 *   assets/messages/plants/plants_zh.properties
 *
 * This module is presentation only. It never changes buff state, order or RNG.
 * It deliberately exposes only buffs whose upstream BuffIndicator icon is not
 * NONE; the Web state stores internal buffs (regeneration, parry/riposte and
 * other silent trackers) that never draw an icon. `Buff.desc()` text is
 * resolved by buff-description.ts from the pinned bundles.
 */
import type { ActorState, ContentId, JsonObject, WorldState } from '../../game/contracts'
import { hasMessage, messageRawText } from './messages'

/** BuffIndicator.NONE: upstream icon() contract for "draw nothing". */
export const BUFF_ICON_NONE = 127

export type BuffTone = 'positive' | 'negative' | 'neutral'

export interface BuffView {
  /** Buff instance key (actor id); unique per stack. */
  readonly id: string
  readonly typeId: ContentId
  readonly name: string
  readonly icon: number
  readonly tone: BuffTone
  /** Large-icon overlay text, e.g. WarriorShield shielding/cooldown. */
  readonly text?: string
}

export interface BuffStateContext {
  readonly hungerLevel: number | null
  readonly shielding: number
  readonly shieldCooldown: number | null
  /** First component payload of the buff actor, for iconTextDisplay fields. */
  readonly data?: JsonObject
}

const HUNGRY = 300
const STARVING = 450

export type HungerStatus = 'normal' | 'hungry' | 'starving' | 'unknown'

/** Read-only hunger projection for the status pane (registered survival codec). */
export function hungerStatus(state: WorldState): HungerStatus {
  const level = componentNumber(state, 'survival:hunger', 'level')
  if (level === null) return 'unknown'
  if (level >= STARVING) return 'starving'
  if (level >= HUNGRY) return 'hungry'
  return 'normal'
}

export function hungerLabel(state: WorldState): string {
  switch (hungerStatus(state)) {
    case 'normal': return '不饥饿'
    case 'hungry': return '饥饿'
    case 'starving': return '极度饥饿'
    default: return '状态未接入'
  }
}

/** Java `(int)` cast for a numeric component field, or undefined when absent. */
function buffNumber(data: JsonObject | undefined, key: string): number | null {
  const value = data?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Upstream `iconTextDisplay()` output for a stored component field. */
function buffText(data: JsonObject | undefined, key: string, add = 0): { readonly text?: string } {
  const value = buffNumber(data, key)
  if (value === null) return {}
  return { text: String(Math.trunc(value) + add) }
}

/**
 * Per-buff visual rule. `icon` may depend on attachment state (Hunger, Toxic
 * Imbue), so the context is explicit rather than sampled from globals.
 */
function buffBaseView(typeId: ContentId, context: BuffStateContext): BuffView | null {
  switch (typeId) {
    case 'buff:hunger': {
      const level = context.hungerLevel
      if (level === null || level < HUNGRY) return null
      return level < STARVING
        ? { id: typeId, typeId, name: '饥饿', icon: 5, tone: 'neutral' }
        : { id: typeId, typeId, name: '极度饥饿', icon: 6, tone: 'neutral' }
    }
    case 'buff:bleeding':
      return { id: typeId, typeId, name: '流血', icon: 26, tone: 'negative' }
    case 'buff:ooze':
      return { id: typeId, typeId, name: '腐蚀淤泥', icon: 8, tone: 'negative' }
    case 'buff:poison':
      return { id: typeId, typeId, name: '中毒', icon: 3, tone: 'negative' }
    case 'buff:burning':
      return { id: typeId, typeId, name: '燃烧', icon: 2, tone: 'negative' }
    case 'buff:weakness':
      return { id: typeId, typeId, name: '虚弱', icon: 14, tone: 'negative' }
    case 'buff:vulnerable':
      return { id: typeId, typeId, name: '脆弱', icon: 46, tone: 'negative' }
    case 'buff:cripple':
      return { id: typeId, typeId, name: '残废', icon: 23, tone: 'negative' }
    case 'buff:blindness':
      return { id: typeId, typeId, name: '致盲', icon: 16, tone: 'negative' }
    case 'buff:chill':
      return { id: typeId, typeId, name: '冰冻', icon: 15, tone: 'negative' }
    case 'buff:slow':
      return { id: typeId, typeId, name: '迟缓', icon: 7, tone: 'negative', ...buffText(context.data, 'left') }
    case 'buff:paralysis':
      return { id: typeId, typeId, name: '麻痹', icon: 4, tone: 'negative', ...buffText(context.data, 'left') }
    case 'buff:doom':
      return { id: typeId, typeId, name: '定命', icon: 36, tone: 'negative' }
    case 'buff:brawlers-stance':
      // `RingOfForce.BrawlersStance.icon()`: DUEL_BRAWL while active, NONE off.
      return context.data?.active === true
        ? { id: typeId, typeId, name: '拳击架势', icon: 65, tone: 'positive' }
        : null
    case 'buff:frost':
      return { id: typeId, typeId, name: '冻结', icon: 15, tone: 'negative' }
    case 'buff:charm':
      return { id: typeId, typeId, name: '魅惑', icon: 21, tone: 'negative' }
    case 'buff:hex':
      return { id: typeId, typeId, name: '妖术', icon: 47, tone: 'negative' }
    case 'buff:haste':
      return { id: typeId, typeId, name: '急速', icon: 41, tone: 'positive' }
    case 'buff:vertigo':
      return { id: typeId, typeId, name: '眩晕', icon: 33, tone: 'negative' }
    case 'buff:healing':
      return { id: typeId, typeId, name: '治疗', icon: 44, tone: 'positive' }
    case 'buff:well-fed':
      // `WellFed.icon()` = BuffIndicator.WELL_FED (43); iconTextDisplay = left.
      return { id: typeId, typeId, name: '饱腹', icon: 43, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:locked-floor':
      return { id: typeId, typeId, name: '背水一战', icon: 35, tone: 'neutral' }
    case 'buff:warrior-shield': {
      // BrokenSeal.WarriorShield.icon(): coolingDown() || shielding() > 0 || cooldown < 0.
      const cooldown = context.shieldCooldown
      const coolingDown = cooldown !== null && cooldown > 0
      const negativeCooldown = cooldown !== null && cooldown < 0
      if (context.shielding <= 0 && !coolingDown && !negativeCooldown) return null
      const text = context.shielding > 0
        ? String(context.shielding)
        : cooldown !== null && cooldown !== 0 ? String(cooldown) : undefined
      return { id: typeId, typeId, name: '战士护盾', icon: 84, tone: 'positive', ...(text === undefined ? {} : { text }) }
    }

    // ---------------------------------------------------------------------
    // Negative timed buffs (all FlavourBuff text = remaining turns)
    // ---------------------------------------------------------------------
    case 'buff:amok':
      // Amok: BuffIndicator.AMOK (9), NEGATIVE.
      return { id: typeId, typeId, name: '狂乱', icon: 9, tone: 'negative', ...buffText(context.data, 'left') }
    case 'buff:daze':
      // Daze: BuffIndicator.DAZE (70), NEGATIVE.
      return { id: typeId, typeId, name: '恍惚', icon: 70, tone: 'negative', ...buffText(context.data, 'left') }
    case 'buff:degrade':
      // Degrade: BuffIndicator.DEGRADE (48), NEGATIVE.
      return { id: typeId, typeId, name: '降级', icon: 48, tone: 'negative', ...buffText(context.data, 'left') }
    case 'buff:corrosion':
      // Corrosion: POISON (3), NEGATIVE; iconTextDisplay is (int) damage.
      return { id: typeId, typeId, name: '酸蚀', icon: 3, tone: 'negative', ...buffText(context.data, 'damage') }
    case 'buff:dread':
      // Dread: TERROR (10), NEGATIVE; iconTextDisplay is remaining turns.
      return { id: typeId, typeId, name: '魂飞魄散', icon: 10, tone: 'negative', ...buffText(context.data, 'left') }
    case 'buff:terror':
      // Terror: TERROR (10), NEGATIVE, FlavourBuff text.
      return { id: typeId, typeId, name: '恐惧', icon: 10, tone: 'negative', ...buffText(context.data, 'left') }
    case 'buff:aggression':
      // StoneOfAggression.Aggression: TARGETED (54), NEGATIVE.
      return { id: typeId, typeId, name: '众矢之的', icon: 54, tone: 'negative', ...buffText(context.data, 'left') }

    // ---------------------------------------------------------------------
    // Positive timed buffs and trackers
    // ---------------------------------------------------------------------
    case 'buff:foresight':
      // Foresight: FORESIGHT (32), POSITIVE.
      return { id: typeId, typeId, name: '危险预知', icon: 32, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:artifact-recharge':
      // ArtifactRecharge: RECHARGING (34), POSITIVE; iconTextDisplay is (int) left+1.
      return { id: typeId, typeId, name: '神器充能', icon: 34, tone: 'positive', ...buffText(context.data, 'left', 1) }
    case 'buff:prismatic-guard':
      // PrismaticGuard: ARMOR (20), POSITIVE; iconTextDisplay is (int) HP.
      return { id: typeId, typeId, name: '虹光守卫', icon: 20, tone: 'positive', ...buffText(context.data, 'hp') }
    case 'buff:magic-immune':
      // MagicImmune: COMBO (17), POSITIVE.
      return { id: typeId, typeId, name: '魔法免疫', icon: 17, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:magic-charge':
      // WandOfMagicMissile.MagicCharge: UPGRADE (50), POSITIVE.
      return { id: typeId, typeId, name: '魔力强化', icon: 50, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:rock-armor':
      // WandOfLivingEarth.RockArmor: ARMOR (20), POSITIVE; text is armor.
      return { id: typeId, typeId, name: '灵壤护甲', icon: 20, tone: 'positive', ...buffText(context.data, 'armor') }
    case 'buff:adrenaline-surge':
      // AdrenalineSurge: UPGRADE (50), POSITIVE; text is visualcooldown.
      return { id: typeId, typeId, name: '力量激发', icon: 50, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:combo':
      // Combo: COMBO (17), POSITIVE; iconTextDisplay is (int) comboTime.
      return { id: typeId, typeId, name: '连击', icon: 17, tone: 'positive', ...buffText(context.data, 'comboTime') }
    case 'buff:earthroot-armor':
      // Earthroot.Armor: ARMOR (20), POSITIVE; text is stored level.
      return { id: typeId, typeId, name: '植被护甲', icon: 20, tone: 'positive', ...buffText(context.data, 'level') }
    case 'buff:sungrass-health':
      // Sungrass.Health: HERB_HEALING (19), POSITIVE; text is stored level.
      return { id: typeId, typeId, name: '草药疗养', icon: 19, tone: 'positive', ...buffText(context.data, 'level') }
    case 'buff:fire-imbue':
      // FireImbue: IMBUE (55), POSITIVE; text is remaining turns.
      return { id: typeId, typeId, name: '烈焰之力', icon: 55, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:frost-imbue':
      // FrostImbue: IMBUE (55), POSITIVE, FlavourBuff text.
      return { id: typeId, typeId, name: '寒霜之力', icon: 55, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:toxic-imbue': {
      // ToxicImbue.icon(): IMBUE (55) while left > 0, otherwise NONE.
      const left = buffNumber(context.data, 'left')
      if (left !== null && left <= 0) return null
      return { id: typeId, typeId, name: '毒素之力', icon: 55, tone: 'positive', ...buffText(context.data, 'left') }
    }
    case 'buff:challenge-arena':
      // ScrollOfChallenge.ChallengeArena: ARMOR (20), POSITIVE; text is left.
      return { id: typeId, typeId, name: '决斗区域', icon: 20, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:lightning-charge':
      // WandOfLightning.LightningCharge: IMBUE (55), POSITIVE.
      return { id: typeId, typeId, name: '起电', icon: 55, tone: 'positive', ...buffText(context.data, 'left') }

    // ---------------------------------------------------------------------
    // Neutral trackers and remaining visible buffs
    // ---------------------------------------------------------------------
    case 'buff:drowsy':
      // Drowsy: DROWSY (29), NEUTRAL, FlavourBuff text (turns until sleep).
      return { id: typeId, typeId, name: '催眠', icon: 29, tone: 'neutral', ...buffText(context.data, 'left') }
    case 'buff:magical-sleep':
      // MagicalSleep: MAGIC_SLEEP (30), default NEUTRAL, no iconTextDisplay.
      return { id: typeId, typeId, name: '魔法睡眠', icon: 30, tone: 'neutral' }
    case 'buff:searing-light-cooldown':
      // Talent.SearingLightCooldown: TIME (7), NEUTRAL, FlavourBuff text.
      return { id: typeId, typeId, name: '炽热之光', icon: 7, tone: 'neutral', ...buffText(context.data, 'left') }
    case 'buff:guiding-light-priest-cooldown':
    case 'buff:guiding-light-cooldown':
      // GuidingLight.GuidingLightPriestCooldown: ILLUMINATED (81), NEUTRAL.
      // `buff:guiding-light-cooldown` is the engine's compatibility alias.
      return { id: typeId, typeId, name: '神导之光', icon: 81, tone: 'neutral', ...buffText(context.data, 'left') }
    case 'buff:satiated-spells-tracker':
      // Talent.SatiatedSpellsTracker: SPELL_FOOD (75), default NEUTRAL.
      return { id: typeId, typeId, name: '施法护盾', icon: 75, tone: 'neutral' }
    case 'buff:ascension-challenge':
      // AscensionChallenge: AMULET (59), default NEUTRAL, no iconTextDisplay.
      return { id: typeId, typeId, name: '护符诡咒', icon: 59, tone: 'neutral' }
    case 'buff:regeneration':
      // Regeneration does not override Buff.icon(); upstream never draws it.
      return null
    case 'buff:divine-inspiration':
      // DivineInspirationTracker does not override Buff.icon(): NONE, hidden.
      return null
    case 'buff:parry-tracker':
    case 'buff:riposte-tracker':
      // Combo.ParryTracker / RiposteTracker inherit Buff.icon() == NONE.
      return null
    case 'buff:smite-tracker':
      // Smite.SmiteTracker inherits Buff.icon() == NONE.
      return null
    case 'buff:was-illuminated':
      // GuidingLight.WasIlluminatedTracker inherits Buff.icon() == NONE.
      return null
    case 'buff:ascension-buff-blocker':
      // AscensionChallenge.AscensionBuffBlocker inherits Buff.icon() == NONE.
      return null
    case 'buff:illuminated':
      // GuidingLight.Illuminated: BuffIndicator.ILLUMINATED (81), NEGATIVE.
      return { id: typeId, typeId, name: '光耀', icon: 81, tone: 'negative' }
    case 'buff:holy-weapon':
      // HolyWeapon.HolyWepBuff: BuffIndicator.HOLY_WEAPON (73), POSITIVE.
      return { id: typeId, typeId, name: '神圣武器', icon: 73, tone: 'positive' }
    case 'buff:holy-ward':
      // HolyWard.HolyArmBuff: BuffIndicator.HOLY_ARMOR (74), POSITIVE.
      return { id: typeId, typeId, name: '神圣护甲', icon: 74, tone: 'positive' }
    case 'buff:shield-of-light':
      // ShieldOfLight.ShieldOfLightTracker: BuffIndicator.LIGHT_SHIELD (76), POSITIVE.
      return { id: typeId, typeId, name: '神圣护盾', icon: 76, tone: 'positive' }
    case 'buff:life-link':
      // LifeLink: HERB_HEALING (19), POSITIVE; upstream tints the icon magenta.
      return { id: typeId, typeId, name: '生命联结', icon: 19, tone: 'positive' }
    case 'buff:life-link-spell':
      // LifeLinkSpell.LifeLinkSpellBuff: HOLY_ARMOR (74), POSITIVE.
      return { id: typeId, typeId, name: '血色羁绊', icon: 74, tone: 'positive' }
    case 'buff:power-buff':
      // PowerOfMany.PowerBuff: MANY_POWER (83), POSITIVE.
      return { id: typeId, typeId, name: '万物一心', icon: 83, tone: 'positive' }
    case 'buff:beaming-ray-boost':
      // BeamingRay.BeamingRayBoost: HOLY_WEAPON (73), POSITIVE.
      return { id: typeId, typeId, name: '光灵召唤', icon: 73, tone: 'positive' }
    case 'buff:stamina':
      // Stamina extends FlavourBuff: BuffIndicator.HASTE (41), POSITIVE.
      return { id: typeId, typeId, name: '耐力', icon: 41, tone: 'positive' }
    case 'buff:magical-sight':
      // MagicalSight: BuffIndicator.MIND_VISION (0), POSITIVE.
      return { id: typeId, typeId, name: '魔法视觉', icon: 0, tone: 'positive' }
    case 'buff:barkskin':
      // Barkskin: BuffIndicator.BARKSKIN (24), POSITIVE.
      return { id: typeId, typeId, name: '树肤护甲', icon: 24, tone: 'positive' }
    case 'buff:barrier':
      // Barrier: BuffIndicator.ARMOR (20), POSITIVE, icon text is shielding().
      return { id: typeId, typeId, name: '护盾', icon: 20, tone: 'positive', ...(context.shielding > 0 ? { text: String(context.shielding) } : {}) }
    case 'buff:aqua-healing':
      // ElixirOfAquaticRejuvenation.AquaHealing: HEALING (44), POSITIVE.
      return { id: typeId, typeId, name: '水灵治疗', icon: 44, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:arcane-armor':
      // ArcaneArmor: ARMOR (20), POSITIVE; text is the remaining level.
      return { id: typeId, typeId, name: '抗魔护甲', icon: 20, tone: 'positive', ...buffText(context.data, 'level') }
    case 'buff:feather-fall':
      // ElixirOfFeatherFall.FeatherBuff: LEVITATION (1), POSITIVE.
      return { id: typeId, typeId, name: '羽落', icon: 1, tone: 'positive', ...buffText(context.data, 'left') }
    case 'buff:ht-boost':
      // ElixirOfMight.HTBoost: HEALING (44), POSITIVE; text is remaining levels.
      return { id: typeId, typeId, name: '生命强化', icon: 44, tone: 'positive', ...buffText(context.data, 'left') }
    default:
      return { id: typeId, typeId, name: '未知状态', icon: -1, tone: 'neutral' }
  }
}

/**
 * Buff -> pinned messages base key. The zh bundles keep buff copy under
 * `actors.buffs.<class>`, with a few buffs owned by items/plants/spells/talents
 * (exactly like the upstream `Messages.get(this, ...)` class name).
 */
const BUFF_MESSAGE_BASE: Readonly<Record<string, string>> = Object.freeze({
  'buff:adrenaline': 'actors.buffs.adrenaline',
  'buff:adrenaline-surge': 'actors.buffs.adrenalinesurge',
  'buff:aggression': 'items.stones.stoneofaggression$aggression',
  'buff:amok': 'actors.buffs.amok',
  'buff:aqua-healing': 'items.potions.elixirs.elixirofaquaticrejuvenation$aquahealing',
  'buff:arcane-armor': 'actors.buffs.arcanearmor',
  'buff:artifact-recharge': 'actors.buffs.artifactrecharge',
  'buff:ascension-challenge': 'actors.buffs.ascensionchallenge',
  'buff:barkskin': 'actors.buffs.barkskin',
  'buff:barrier': 'actors.buffs.barrier',
  'buff:bleeding': 'actors.buffs.bleeding',
  'buff:blindness': 'actors.buffs.blindness',
  'buff:blob-immunity': 'actors.buffs.blobimmunity',
  'buff:burning': 'actors.buffs.burning',
  'buff:challenge-arena': 'items.scrolls.exotic.scrollofchallenge$challengearena',
  'buff:charm': 'actors.buffs.charm',
  'buff:chill': 'actors.buffs.chill',
  'buff:cleanse': 'items.potions.exotic.potionofcleansing$cleanse',
  'buff:combo': 'actors.buffs.combo',
  'buff:corrosion': 'actors.buffs.corrosion',
  'buff:cripple': 'actors.buffs.cripple',
  'buff:daze': 'actors.buffs.daze',
  'buff:degrade': 'actors.buffs.degrade',
  'buff:dread': 'actors.buffs.dread',
  'buff:earthroot-armor': 'plants.earthroot$armor',
  'buff:feather-fall': 'items.potions.elixirs.elixiroffeatherfall$featherbuff',
  'buff:fire-imbue': 'actors.buffs.fireimbue',
  'buff:foresight': 'actors.buffs.foresight',
  'buff:frost': 'actors.buffs.frost',
  'buff:frost-imbue': 'actors.buffs.frostimbue',
  'buff:guiding-light-cooldown': 'actors.hero.spells.guidinglight$guidinglightpriestcooldown',
  'buff:guiding-light-priest-cooldown': 'actors.hero.spells.guidinglight$guidinglightpriestcooldown',
  'buff:haste': 'actors.buffs.haste',
  'buff:healing': 'actors.buffs.healing',
  'buff:hex': 'actors.buffs.hex',
  'buff:holy-ward': 'actors.hero.spells.holyward$holyarmbuff',
  'buff:holy-weapon': 'actors.hero.spells.holyweapon$holywepbuff',
  'buff:ht-boost': 'items.potions.elixirs.elixirofmight$htboost',
  'buff:illuminated': 'actors.hero.spells.guidinglight$illuminated',
  'buff:invisibility': 'actors.buffs.invisibility',
  'buff:levitation': 'actors.buffs.levitation',
  'buff:life-link': 'actors.buffs.lifelink',
  'buff:life-link-spell': 'actors.hero.spells.lifelinkspell$lifelinkspellbuff',
  'buff:power-buff': 'actors.hero.abilities.cleric.powerofmany$powerbuff',
  'buff:beaming-ray-boost': 'actors.hero.spells.beamingray$beamingrayboost',
  'buff:lightning-charge': 'items.wands.wandoflightning$lightningcharge',
  'buff:locked-floor': 'actors.buffs.lockedfloor',
  'buff:magical-sight': 'actors.buffs.magicalsight',
  'buff:drowsy': 'actors.buffs.drowsy',
  'buff:magical-sleep': 'actors.buffs.magicalsleep',
  'buff:magic-charge': 'items.wands.wandofmagicmissile$magiccharge',
  'buff:magic-immune': 'actors.buffs.magicimmune',
  'buff:mind-vision': 'actors.buffs.mindvision',
  'buff:momentum': 'actors.buffs.momentum',
  'buff:ooze': 'actors.buffs.ooze',
  'buff:poison': 'actors.buffs.poison',
  'buff:prismatic-guard': 'actors.buffs.prismaticguard',
  'buff:rock-armor': 'items.wands.wandoflivingearth$rockarmor',
  'buff:satiated-spells-tracker': 'actors.hero.talent$satiatedspellstracker',
  'buff:searing-light-cooldown': 'actors.hero.talent$searinglightcooldown',
  'buff:shield-of-light': 'actors.hero.spells.shieldoflight$shieldoflighttracker',
  'buff:stamina': 'actors.buffs.stamina',
  'buff:sungrass-health': 'plants.sungrass$health',
  'buff:terror': 'actors.buffs.terror',
  'buff:toxic-imbue': 'actors.buffs.toxicimbue',
  'buff:vertigo': 'actors.buffs.vertigo',
  'buff:vulnerable': 'actors.buffs.vulnerable',
  'buff:warrior-shield': 'items.brokenseal$warriorshield',
  'buff:physical-empower': 'actors.buffs.physicalempower',
  'buff:well-fed': 'actors.buffs.wellfed',
  'buff:weakness': 'actors.buffs.weakness',
})

/** Pinned `actors.buffs.*` style base key for a Web buff type id. */
export function buffMessageBase(typeId: string): string | undefined {
  return BUFF_MESSAGE_BASE[typeId]
}

function buffMessageText(base: string, suffix: string, fallback: string): string {
  const key = `${base}.${suffix}`
  return hasMessage(key) ? messageRawText(key) : fallback
}

/** `Buff.name()` from the pinned bundle, falling back to the view's built-in copy. */
function buffDisplayName(typeId: ContentId, context: BuffStateContext, fallback: string): string {
  if (typeId === 'buff:hunger') {
    const starving = (context.hungerLevel ?? 0) >= STARVING
    return buffMessageText('actors.buffs.hunger', starving ? 'starving' : 'hungry', fallback)
  }
  const base = BUFF_MESSAGE_BASE[typeId]
  if (!base) return fallback
  return buffMessageText(base, 'name', fallback)
}

/**
 * `BuffIndicator`-visible projection with the pinned `Buff.name()`.
 * Icons, tone and attachment-dependent visibility stay in `buffBaseView`.
 */
export function buffView(typeId: ContentId, context: BuffStateContext): BuffView | null {
  const view = buffBaseView(typeId, context)
  if (!view) return null
  return { ...view, name: buffDisplayName(typeId, context, view.name) }
}

/**
 * Momentum.icon()/name()/iconTextDisplay(): icon 51 while stacks or cooldown
 * remain, hidden at zero. Text is the running turns, recovery cooldown, or
 * current stack count.
 */
export function momentumBuffView(actor: ActorState): BuffView | null {
  const data = actor.components[0]?.data
  const stacks = Number(data?.stacks ?? 0)
  const freerunTurns = Number(data?.freerunTurns ?? 0)
  const freerunCooldown = Number(data?.freerunCooldown ?? 0)
  if (stacks <= 0 && freerunCooldown <= 0) return null
  const nameKey = freerunTurns > 0 ? 'running' : freerunCooldown > 0 ? 'resting' : 'momentum'
  const fallbackName = freerunTurns > 0 ? '逸动' : freerunCooldown > 0 ? '恢复' : '动量积蓄'
  const text = freerunTurns > 0 ? String(freerunTurns) : freerunCooldown > 0 ? String(freerunCooldown) : String(stacks)
  return {
    id: actor.typeId,
    typeId: actor.typeId,
    name: buffMessageText('actors.buffs.momentum', nameKey, fallbackName),
    icon: 51,
    tone: 'positive',
    text,
  }
}

function componentNumber(state: WorldState, typeId: ContentId, key: string): number | null {
  const candidates = [
    ...(state.hero.components ?? []),
    ...(state.actors.flatMap(actor => actor.components) ?? []),
  ]
  const component = candidates.find(part => part.typeId === typeId)
  const value = component?.data[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** Resolve one actor's visible buffs in authoritative buffIds order; no sorting. */
export function projectActorBuffViews(state: WorldState, target: { readonly id: number; readonly buffIds: readonly number[]; readonly shielding: number }): readonly BuffView[] {
  const actorById = new Map(state.actors.map(actor => [actor.id, actor] as const))
  const hungerLevel = componentNumber(state, 'survival:hunger', 'level')
  const shieldCooldown = componentNumber(state, 'survival:warrior-shield', 'cooldown')
  const views: BuffView[] = []
  for (const id of target.buffIds) {
    const actor = actorById.get(id)
    if (!actor) continue
    const context: BuffStateContext = {
      hungerLevel,
      shielding: target.shielding,
      shieldCooldown,
      data: actor.components[0]?.data,
    }
    const view = actor.typeId === 'buff:momentum' ? momentumBuffView(actor) : buffView(actor.typeId, context)
    if (view) views.push({ ...view, id: String(id) })
  }
  return views
}

/** Hero BuffIndicator projection, including HeroState-backed potion counters. */
export function projectBuffViews(state: WorldState): readonly BuffView[] {
  const views: BuffView[] = [...projectActorBuffViews(state, state.hero)]
  // Potion counters live on HeroState instead of buff actors; upstream still
  // draws their BuffIndicator icons and remaining durations.
  const counters: Array<[number | undefined, ContentId, string, number, BuffTone]> = [
    [state.hero.mindVision, 'buff:mind-vision' as ContentId, '灵视', 0, 'positive'],
    [state.hero.levitating, 'buff:levitation' as ContentId, '飘浮', 1, 'positive'],
    [state.hero.invisible, 'buff:invisibility' as ContentId, '隐形', 12, 'positive'],
    [state.hero.purityTurns, 'buff:blob-immunity' as ContentId, '净化屏障', 25, 'positive'],
    [state.hero.cleanseTurns, 'buff:cleanse' as ContentId, '净化保护', 25, 'positive'],
    // BuffIndicator.UPGRADE (50); iconTextDisplay is the remaining hit count.
    [state.hero.physicalEmpowerLeft, 'buff:physical-empower' as ContentId, '体能增幅', 50, 'positive'],
  ]
  for (const [turns, typeId, name, icon, tone] of counters) {
    if (!turns || turns <= 0) continue
    const base = BUFF_MESSAGE_BASE[typeId]
    views.push({
      id: `counter:${typeId}`,
      typeId,
      name: base === undefined ? name : buffMessageText(base, 'name', name),
      icon,
      tone,
      text: String(turns),
    })
  }
  return views
}
