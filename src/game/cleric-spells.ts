/*
 * Cleric spell rules: the pure, headless port of the six cleric spells in
 * `ClericSpell`, `GuidingLight`, `HolyWeapon`, `HolyWard`, `Radiance`,
 * `Smite`, plus the `SearingLight` talent passive and the `ShieldOfLight`
 * talent spell and its targeted damage reduction.
 *
 * Pinned upstream commit:
 *   57a4e06a4caf162446d1c28caa7983f0493fecf0
 *
 * Complete upstream classes read for this port:
 *   core/.../actors/hero/spells/ClericSpell.java
 *   core/.../actors/hero/spells/TargetedClericSpell.java
 *   core/.../actors/hero/spells/GuidingLight.java
 *   core/.../actors/hero/spells/HolyWeapon.java
 *   core/.../actors/hero/spells/HolyWard.java
 *   core/.../actors/hero/spells/Radiance.java
 *   core/.../actors/hero/spells/Smite.java
 *   core/.../actors/hero/spells/ShieldOfLight.java
 *   core/.../actors/hero/Talent.java
 *     (SEARING_LIGHT, SHIELD_OF_LIGHT, SATIATED_SPELLS, SearingLightCooldown,
 *      SatiatedSpellsTracker, Talent.onArtifactUsed)
 *   core/.../actors/Char.java            (attack/defenseProc illumination,
 *                                         ShieldOfLightTracker, Smite damage)
 *   core/.../actors/hero/Hero.java       (attackProc/defenseProc holy weapon,
 *                                         holy ward, SmiteTracker)
 *   core/.../items/weapon/Weapon.java    (holy weapon proc, enchant override,
 *                                         genericProcChanceMultiplier)
 *   core/.../items/armor/Armor.java      (holy ward blocking, glyph override)
 *   core/.../items/wands/Wand.java       (Priest illumination consumption,
 *                                         metamorphed SearingLight)
 *   core/.../items/artifacts/Artifact.java (same two hooks for artifacts)
 *   core/.../items/artifacts/HolyTome.java (spendCharge exp/level-up)
 *   core/.../actors/mobs/Mob.java        (illuminated defenseSkill)
 *   core/.../actors/mobs/Skeleton.java   (doubled HolyWard/Shield reductions,
 *                                         documented as an engine gap)
 *   core/.../actors/buffs/Buff.java, FlavourBuff.java, Barrier.java,
 *     Light.java, Paralysis.java, Invisibility.java
 *   core/.../mechanics/Ballistica.java (mapped through src/game/grid.ts)
 *   assets/messages/actors/actors_zh.properties (display names)
 *
 * This module exports ordered, declarative state effects that the engine
 * applies through `Engine.applyClericEffects`, plus the damage-pipeline hooks
 * the engine calls (`illuminatedPhysicalHit`, `shieldOfLightDamageReduction`,
 * `metamorphShieldOfLightReduction`, `applyHolyWardBlock`). See the module
 * comments per function for the exact upstream insertion points.
 *
 * Fidelity notes:
 * - No DOM, Vue, renderer, wall-clock or Math.random use. Every random draw
 *   goes through the caller's Java-compatible `GameRandom`.
 * - Upstream `Buff.affect(target, class, turns)` ADDS turns to an already
 *   active buff; `Buff.prolong(...)` raises the remaining turns to at least
 *   the requested value. The effect `mode` field encodes exactly that.
 * - `onlyIfAlive` effects must be applied only when the target is still alive
 *   at that point of the ordered effect list (upstream checks
 *   `Char.isAlive()` / `Char.isActive()` immediately after damage).
 * - Known out-of-scope callers are listed in the final report; none of them
 *   are approximated here.
 */

import type { HeroClass, SubclassId } from './contracts'
import { BallisticaFlags, ballistica } from './grid'
import type { BallisticaWorld } from './grid'
import type { GameRandom } from './random'
import { thirteenLeafCloverHeroDamageIntRange } from './trinkets'

// ---------------------------------------------------------------------------
// Stable ids and upstream constants
// ---------------------------------------------------------------------------

export const CLERIC_SPELL_IDS = [
  'guiding-light',
  'holy-weapon',
  'holy-ward',
  'radiance',
  'smite',
  'shield-of-light',
  'life-link',
  'beaming-ray',
  'stasis',
] as const

export type ClericSpellId = (typeof CLERIC_SPELL_IDS)[number]

/** Every cleric spell or talent spell that runs `ClericSpell.onSpellCast`. */
export type ClericSpellCastId = ClericSpellId | 'bless' | 'cleanse' | 'divine-sense' | 'hallowed-ground' | 'lay-on-hands' | 'mnemonic-prayer' | 'holy-lance' | 'aura-of-protection' | 'sunray' | 'holy-intuition' | 'wall-of-light' | 'searing-light' | 'ally-warp' | 'judgement' | 'divine-intervention' | 'flash'

/** `HeroIcon.SPELL_ACTION_OFFSET`: every cleric spell action icon is +32. */
export const SPELL_ACTION_OFFSET = 32

/** `BuffIndicator.NONE`. */
export const BUFF_ICON_NONE = 127

/** `GuidingLight.GuidingLightPriestCooldown`: 50 turns. */
export const GUIDING_LIGHT_PRIEST_COOLDOWN = 50

/** `DivineSense.DivineSenseTracker.DURATION`. */
export const DIVINE_SENSE_DURATION = 50

/** `HolyWeapon.HolyWepBuff.DURATION` / `HolyWard.HolyArmBuff.DURATION`. */
export const HOLY_BUFF_DURATION = 50

/** `HolyWeapon` / `HolyWard` Paladin extension is 10 turns per charge used. */
export const HOLY_BUFF_PALADIN_EXTENSION_PER_CHARGE = 10

/** 2 * DURATION cap used by `HolyWepBuff.extend` / `HolyArmBuff.extend`. */
export const HOLY_BUFF_MAX_DURATION = 100

/** `Talent.SearingLightCooldown`: 20 turns (`Buff.affect`, so it adds). */
export const SEARING_LIGHT_COOLDOWN = 20

/** `Talent.SearingLightCooldown.iconFadePercent` denominator. */
export const SEARING_LIGHT_COOLDOWN_FADE = 20

/** `ShieldOfLight.ShieldOfLightTracker.DURATION`. */
export const SHIELD_OF_LIGHT_DURATION = 5

/** ShieldOfLight is instant, so the tracker is prolonged 4 instead of 5. */
export const SHIELD_OF_LIGHT_INSTANT_DURATION = 4

/** LifeLink ally copy is prolonged 3 (one less again). */
export const SHIELD_OF_LIGHT_LIFELINK_DURATION = 3

/**
 * `LifeLinkSpell.castDuration`:
 * `Math.round(6.67f + 3.33f * pointsInTalent(Talent.LIFE_LINK))`.
 * One point is the minimum (the spell is gated on the talent).
 */
export function lifeLinkDuration(talentPointsValue: number): number {
  return Math.round(6.67 + 3.33 * talentPointsValue)
}

/** `LifeLinkSpell.LifeLinkSpellBuff` / `LifeLink` shared duration. */
export const LIFE_LINK_CHARGE = 2

/** `Radiance` paralysis: `Buff.affect(mob, Paralysis.class, 3f)`. */
export const RADIANCE_PARALYSIS_TURNS = 3

/** `Light.DISTANCE`. */
export const LIGHT_VIEW_DISTANCE = 6

/** `Radiance` Light duration with / without the Darkness challenge. */
export const RADIANCE_LIGHT_TURNS_DARKNESS = 20
export const RADIANCE_LIGHT_TURNS = 100

/** `GuidingLight` damage roll. */
export const GUIDING_LIGHT_MIN_DAMAGE = 2
export const GUIDING_LIGHT_MAX_DAMAGE = 8

/** Priest illumination consumption: `5 + hero.lvl` magic damage. */
export const ILLUMINATED_PRIEST_LEVEL_BONUS = 5

/** `HolyWeapon` extra magic damage: 2 (Cleric) / 6 (Paladin). */
export const HOLY_WEAPON_DAMAGE = 2
export const HOLY_WEAPON_DAMAGE_PALADIN = 6

/** `HolyWard` extra armor blocking: 1 (Cleric) / 3 (Paladin). */
export const HOLY_WARD_BLOCK = 1
export const HOLY_WARD_BLOCK_PALADIN = 3

/** `Smite`: +300% enchantment power while the tracker is attached. */
export const SMITE_ENCHANT_POWER_BONUS = 3

/** `Char.INFINITE_ACCURACY`: the accuracy multiplier Smite passes. */
export const INFINITE_ACCURACY = 1_000_000

/** `HolyTome.levelCap` and `HolyTome` max `chargeCap`. */
export const HOLY_TOME_LEVEL_CAP = 10
export const HOLY_TOME_CHARGE_CAP = 10

/** `Talent.SEARING_LIGHT` flat bonus: 1 + 2 * points (3 / 5). */
export const SEARING_LIGHT_BONUS_PER_POINT = 2
export const SEARING_LIGHT_BASE_BONUS = 1

/** `SatiatedSpellsTracker` barrier: 1 + 2 * points (3 / 5). */
export const SATIATED_SPELLS_BASE_SHIELD = 1
export const SATIATED_SPELLS_SHIELD_PER_POINT = 2

// ---------------------------------------------------------------------------
// Buff ids / presentation metadata
// ---------------------------------------------------------------------------

export const CLERIC_BUFFS = {
  Illuminated: 'buff:illuminated',
  WasIlluminated: 'buff:was-illuminated',
  GuidingLightPriestCooldown: 'buff:guiding-light-priest-cooldown',
  HolyWeapon: 'buff:holy-weapon',
  HolyWard: 'buff:holy-ward',
  ShieldOfLight: 'buff:shield-of-light',
  SearingLightCooldown: 'buff:searing-light-cooldown',
  SmiteTracker: 'buff:smite-tracker',
  SatiatedSpellsTracker: 'buff:satiated-spells-tracker',
  LifeLink: 'buff:life-link',
  LifeLinkSpellBuff: 'buff:life-link-spell',
  BeamingRayBoost: 'buff:beaming-ray-boost',
  Stasis: 'buff:stasis',
  DivineSenseTracker: 'buff:divine-sense',
} as const

export type ClericBuffId = (typeof CLERIC_BUFFS)[keyof typeof CLERIC_BUFFS]

export interface ClericBuffInfo {
  readonly typeId: ClericBuffId
  readonly nameKey: string | null
  readonly displayName: string | null
  /** `BuffIndicator` icon index; `BUFF_ICON_NONE` means the default (no icon). */
  readonly icon: number
  readonly tone: 'positive' | 'negative' | 'neutral'
  readonly upstream: string
}

/**
 * Presentation data for the buffs this batch introduces. Icons/names are read
 * from the pinned `BuffIndicator.java` and the zh message files; wiring them
 * into `src/ui/game/buff-presentation.ts` is an engine/UI integration point.
 */
export const CLERIC_BUFF_INFO: Readonly<Record<ClericBuffId, ClericBuffInfo>> = Object.freeze({
  [CLERIC_BUFFS.Illuminated]: {
    typeId: CLERIC_BUFFS.Illuminated,
    nameKey: 'actors.hero.spells.guidinglight$illuminated.name',
    displayName: '光耀',
    icon: 81, // BuffIndicator.ILLUMINATED
    tone: 'negative',
    upstream: 'actors/hero/spells/GuidingLight.java: Illuminated',
  },
  [CLERIC_BUFFS.WasIlluminated]: {
    typeId: CLERIC_BUFFS.WasIlluminated,
    nameKey: null,
    displayName: null,
    icon: BUFF_ICON_NONE,
    tone: 'neutral',
    upstream: 'actors/hero/spells/GuidingLight.java: WasIlluminatedTracker',
  },
  [CLERIC_BUFFS.GuidingLightPriestCooldown]: {
    typeId: CLERIC_BUFFS.GuidingLightPriestCooldown,
    nameKey: 'actors.hero.spells.guidinglight$guidinglightpriestcooldown.name',
    displayName: '神导之光',
    icon: 81, // BuffIndicator.ILLUMINATED, tinted to 0.5 brightness
    tone: 'neutral',
    upstream: 'actors/hero/spells/GuidingLight.java: GuidingLightPriestCooldown',
  },
  [CLERIC_BUFFS.HolyWeapon]: {
    typeId: CLERIC_BUFFS.HolyWeapon,
    nameKey: 'actors.hero.spells.holyweapon$holywepbuff.name',
    displayName: '神圣武器',
    icon: 73, // BuffIndicator.HOLY_WEAPON
    tone: 'positive',
    upstream: 'actors/hero/spells/HolyWeapon.java: HolyWepBuff',
  },
  [CLERIC_BUFFS.HolyWard]: {
    typeId: CLERIC_BUFFS.HolyWard,
    nameKey: 'actors.hero.spells.holyward$holyarmbuff.name',
    displayName: '神圣护甲',
    icon: 74, // BuffIndicator.HOLY_ARMOR
    tone: 'positive',
    upstream: 'actors/hero/spells/HolyWard.java: HolyArmBuff',
  },
  [CLERIC_BUFFS.ShieldOfLight]: {
    typeId: CLERIC_BUFFS.ShieldOfLight,
    nameKey: 'actors.hero.spells.shieldoflight$shieldoflighttracker.name',
    displayName: '神圣护盾',
    icon: 76, // BuffIndicator.LIGHT_SHIELD
    tone: 'positive',
    upstream: 'actors/hero/spells/ShieldOfLight.java: ShieldOfLightTracker',
  },
  [CLERIC_BUFFS.SearingLightCooldown]: {
    typeId: CLERIC_BUFFS.SearingLightCooldown,
    nameKey: null,
    displayName: null,
    icon: 7, // BuffIndicator.TIME, hardlight(0, 0, 1)
    tone: 'neutral',
    upstream: 'actors/hero/Talent.java: SearingLightCooldown',
  },
  [CLERIC_BUFFS.SmiteTracker]: {
    typeId: CLERIC_BUFFS.SmiteTracker,
    nameKey: null,
    displayName: null,
    icon: BUFF_ICON_NONE,
    tone: 'neutral',
    upstream: 'actors/hero/spells/Smite.java: SmiteTracker',
  },
  [CLERIC_BUFFS.SatiatedSpellsTracker]: {
    typeId: CLERIC_BUFFS.SatiatedSpellsTracker,
    nameKey: null,
    displayName: null,
    icon: 75, // BuffIndicator.SPELL_FOOD
    tone: 'neutral',
    upstream: 'actors/hero/Talent.java: SatiatedSpellsTracker',
  },
  [CLERIC_BUFFS.LifeLink]: {
    typeId: CLERIC_BUFFS.LifeLink,
    nameKey: 'actors.buffs.lifelink.name',
    displayName: '生命联结',
    icon: 19, // BuffIndicator.HERB_HEALING, hardlight(1, 0, 1)
    tone: 'positive',
    upstream: 'actors/buffs/LifeLink.java',
  },
  [CLERIC_BUFFS.LifeLinkSpellBuff]: {
    typeId: CLERIC_BUFFS.LifeLinkSpellBuff,
    nameKey: 'actors.hero.spells.lifelinkspell$lifelinkspellbuff.name',
    displayName: '血色羁绊',
    icon: 74, // BuffIndicator.HOLY_ARMOR
    tone: 'positive',
    upstream: 'actors/hero/spells/LifeLinkSpell.java: LifeLinkSpellBuff',
  },
  [CLERIC_BUFFS.BeamingRayBoost]: {
    typeId: CLERIC_BUFFS.BeamingRayBoost,
    nameKey: 'actors.hero.spells.beamingray$beamingrayboost.name',
    displayName: '光灵召唤',
    icon: 73, // BuffIndicator.HOLY_WEAPON
    tone: 'positive',
    upstream: 'actors/hero/spells/BeamingRay.java: BeamingRayBoost',
  },
  [CLERIC_BUFFS.Stasis]: {
    typeId: CLERIC_BUFFS.Stasis,
    nameKey: 'actors.hero.spells.stasis$stasisbuff.name',
    displayName: '静滞',
    icon: 83, // BuffIndicator.MANY_POWER
    tone: 'positive',
    upstream: 'actors/hero/spells/Stasis.java: StasisBuff',
  },
  [CLERIC_BUFFS.DivineSenseTracker]: {
    typeId: CLERIC_BUFFS.DivineSenseTracker,
    nameKey: 'actors.hero.spells.divinesense$divinesensetracker.name',
    displayName: '神圣感知',
    icon: 77, // BuffIndicator.HOLY_SIGHT
    tone: 'positive',
    upstream: 'actors/hero/spells/DivineSense.java: DivineSenseTracker',
  },
})

// ---------------------------------------------------------------------------
// Spell metadata
// ---------------------------------------------------------------------------

export interface ClericSpellInfo {
  readonly nameKey: string
  readonly displayName: string
  /** `HeroIcon` index (`ui/HeroIcon.java`). */
  readonly icon: number
  /** `HeroIcon` index + SPELL_ACTION_OFFSET, used by `TomeRecharge`. */
  readonly actionIcon: number
  /** `-1`/none for non-targeted spells; otherwise a Ballistica flag set. */
  readonly targeting: 'none' | 'magic-bolt' | 'stop-target'
  readonly targetingFlags: number
  /** `chargeUse`, or `'variable'` for GuidingLight's Priest free cast. */
  readonly charge: number | 'variable'
  readonly actionTime: 'instant' | 'turn' | 'attack-delay'
  readonly upstream: string
}

export const CLERIC_SPELLS: Readonly<Record<ClericSpellId, ClericSpellInfo>> = Object.freeze({
  'guiding-light': {
    nameKey: 'actors.hero.spells.guidinglight.name',
    displayName: '神导之光',
    icon: 40,
    actionIcon: 40 + SPELL_ACTION_OFFSET,
    targeting: 'magic-bolt',
    targetingFlags: BallisticaFlags.MAGIC_BOLT,
    charge: 'variable',
    actionTime: 'turn',
    upstream: 'actors/hero/spells/GuidingLight.java',
  },
  'holy-weapon': {
    nameKey: 'actors.hero.spells.holyweapon.name',
    displayName: '神圣武器',
    icon: 41,
    actionIcon: 41 + SPELL_ACTION_OFFSET,
    targeting: 'none',
    targetingFlags: -1,
    charge: 2,
    actionTime: 'instant',
    upstream: 'actors/hero/spells/HolyWeapon.java',
  },
  'holy-ward': {
    nameKey: 'actors.hero.spells.holyward.name',
    displayName: '神圣护甲',
    icon: 42,
    actionIcon: 42 + SPELL_ACTION_OFFSET,
    targeting: 'none',
    targetingFlags: -1,
    charge: 1,
    actionTime: 'instant',
    upstream: 'actors/hero/spells/HolyWard.java',
  },
  radiance: {
    nameKey: 'actors.hero.spells.radiance.name',
    displayName: '破晓辐光',
    icon: 50,
    actionIcon: 50 + SPELL_ACTION_OFFSET,
    targeting: 'none',
    targetingFlags: -1,
    charge: 2,
    actionTime: 'turn',
    upstream: 'actors/hero/spells/Radiance.java',
  },
  smite: {
    nameKey: 'actors.hero.spells.smite.name',
    displayName: '至圣斩击',
    icon: 54,
    actionIcon: 54 + SPELL_ACTION_OFFSET,
    targeting: 'stop-target',
    targetingFlags: BallisticaFlags.STOP_TARGET,
    charge: 2,
    actionTime: 'attack-delay',
    upstream: 'actors/hero/spells/Smite.java',
  },
  'shield-of-light': {
    nameKey: 'actors.hero.spells.shieldoflight.name',
    displayName: '神圣护盾',
    icon: 44,
    actionIcon: 44 + SPELL_ACTION_OFFSET,
    targeting: 'stop-target',
    targetingFlags: BallisticaFlags.STOP_TARGET,
    charge: 1,
    actionTime: 'instant',
    upstream: 'actors/hero/spells/ShieldOfLight.java',
  },
  'life-link': {
    nameKey: 'actors.hero.spells.lifelinkspell.name',
    displayName: '血色羁绊',
    icon: 65, // HeroIcon.LIFE_LINK
    actionIcon: 65 + SPELL_ACTION_OFFSET,
    targeting: 'none',
    targetingFlags: -1,
    charge: LIFE_LINK_CHARGE,
    actionTime: 'turn',
    upstream: 'actors/hero/spells/LifeLinkSpell.java',
  },
  'beaming-ray': {
    nameKey: 'actors.hero.spells.beamingray.name',
    displayName: '光灵召唤',
    icon: 64, // HeroIcon.BEAMING_RAY
    actionIcon: 64 + SPELL_ACTION_OFFSET,
    targeting: 'stop-target',
    targetingFlags: BallisticaFlags.STOP_TARGET,
    charge: 1,
    actionTime: 'turn',
    upstream: 'actors/hero/spells/BeamingRay.java',
  },
  stasis: {
    nameKey: 'actors.hero.spells.stasis.name',
    displayName: '静滞',
    icon: 83, // HeroIcon.STASIS
    actionIcon: 83 + SPELL_ACTION_OFFSET,
    targeting: 'none',
    targetingFlags: -1,
    charge: 2,
    actionTime: 'turn',
    upstream: 'actors/hero/spells/Stasis.java',
  },
})

/**
 * `ClericSpell.getSpellList` entries for the nine ported spells, in upstream
 * order. Tier 2 has no ported spell; tier 4 lists Beaming Ray before Life
 * Link before Stasis, each only when its talent is learned. The remaining
 * upstream entries (Holy Intuition, Recall Inscription, Sunray, Divine Sense,
 * Bless, Cleanse, Holy Lance, Hallowed Ground, Mnemonic Prayer, Lay on Hands,
 * Aura of Protection, Wall of Light, Divine Intervention, Judgement, Flash,
 * Body/Mind/Spirit Form) are not returned by this tier list; several are
 * wired through their own talent commands instead.
 */
export function clericSpellsForTier(
  hero: Pick<ClericHero, 'subclass' | 'talents'>,
  tier: 1 | 2 | 3 | 4,
): readonly ClericSpellId[] {
  if (tier === 1) {
    const spells: ClericSpellId[] = ['guiding-light', 'holy-weapon', 'holy-ward']
    if (talentPoints(hero.talents, 'shield-of-light') > 0) spells.push('shield-of-light')
    return spells
  }
  if (tier === 3) {
    if (hero.subclass === 'priest') return ['radiance']
    if (hero.subclass === 'paladin') return ['smite']
  }
  if (tier === 4) {
    const spells: ClericSpellId[] = []
    if (talentPoints(hero.talents, 'beaming-ray') > 0) spells.push('beaming-ray')
    if (talentPoints(hero.talents, 'life-link') > 0) spells.push('life-link')
    if (talentPoints(hero.talents, 'stasis') > 0) spells.push('stasis')
    return spells
  }
  return []
}

// ---------------------------------------------------------------------------
// Shared input types
// ---------------------------------------------------------------------------

export type TalentPoints = Readonly<Record<string, number>>

export function talentPoints(talents: TalentPoints | undefined, id: string): number {
  const points = talents?.[id]
  return typeof points === 'number' && Number.isSafeInteger(points) && points > 0 ? points : 0
}

export interface ClericHero {
  readonly id: number
  readonly pos: number
  readonly heroClass: HeroClass
  readonly subclass?: SubclassId
  /** `Hero.lvl`. */
  readonly level: number
  readonly strength: number
  readonly talents?: TalentPoints
}

export interface ClericActorRef {
  readonly id: number
}

export interface ClericTarget extends ClericActorRef {
  readonly pos: number
  readonly alignment: 'ally' | 'neutral' | 'enemy'
  /** `Char.Property` names, matched case-insensitively (e.g. UNDEAD). */
  readonly properties?: readonly string[]
  readonly illuminated?: boolean
}

/** Hero-side buff snapshot used by the cleric rules. */
export interface ClericBuffState {
  /**
   * Remaining turns of `HolyWepBuff`. `undefined` means the buff is absent;
   * any number (including 0, a buff that has expired but not acted yet) means
   * it is attached, because upstream tests `hero.buff(...) != null`.
   */
  readonly holyWeaponTurns?: number
  /** Remaining turns of `HolyArmBuff`; undefined = absent (see above). */
  readonly holyWardTurns?: number
  /** Remaining turns of `GuidingLightPriestCooldown`; undefined = absent. */
  readonly guidingLightCooldownTurns?: number
  /** Remaining turns of `Talent.SearingLightCooldown`; undefined = absent. */
  readonly searingLightCooldownTurns?: number
  /** Remaining turns of `ShieldOfLightTracker` on the hero; undefined = absent. */
  readonly shieldOfLightTurns?: number
  /** `ShieldOfLightTracker.object`: the enemy id the shield was cast on. */
  readonly shieldOfLightTargetId?: number
  readonly smiteTracker?: boolean
  readonly satiatedSpellsTracker?: boolean
  readonly ascendedForm?: boolean
  /** Remaining turns of `Stasis.StasisBuff` on the hero; undefined = absent. */
  readonly stasisBuffTurns?: number
}

/** `TomeChargeState` mirrors the persisted HolyTome artifact fields. */
export interface TomeChargeState {
  readonly charge: number
  readonly partialCharge: number
  readonly level: number
  readonly chargeCap: number
  readonly exp: number
}

/** `HolyTome.canCast` / cast-entry prerequisites. */
export interface TomeReadiness {
  readonly equipped: boolean
  readonly inInventory: boolean
  readonly lightReading: boolean
  readonly cursed: boolean
  readonly magicImmune: boolean
}

export interface ClericSpellCastInput {
  readonly hero: ClericHero
  readonly buffs?: ClericBuffState
  readonly tome: TomeChargeState
  readonly readiness: TomeReadiness
  /**
   * `PowerOfMany.getPoweredAlly()` id. `LifeLinkSpell` links the hero to this
   * ally; `ShieldOfLight` mirrors its tracker only while the ally also carries
   * `LifeLinkSpell.LifeLinkSpellBuff`.
   */
  readonly lifeLinkAllyId?: number | null
  /** `Stasis.getStasisAlly()` id while the ally is dormant. */
  readonly stasisAllyId?: number | null
  /** `hero.buff(AscendedForm.AscendBuff) != null`. */
  readonly ascendedForm?: boolean
  /** ThirteenLeafClover trinket level; -1 (default) = absent. */
  readonly cloverLevel?: number
}

// ---------------------------------------------------------------------------
// Ordered state effects
// ---------------------------------------------------------------------------

export type ClericDamageSource = 'guiding-light' | 'holy-weapon' | 'smite'

/** `Buff.affect(target, clazz)` semantics without a duration. */
export type BuffAttachMode =
  /** Attach only if absent; no timer (`Buff.affect` without duration). */
  | 'affect'
  /** `Buff.affect(..., turns)`: a present buff's remaining turns INCREASE. */
  | 'affect-add'
  /** `Buff.prolong(...)`: attach if absent, else max(current, turns). */
  | 'prolong'

export type ClericEffect =
  /**
   * `target.damage(amount, <upstream spell instance>)`. The source is a
   * non-Char damage source in upstream (`GuidingLight.INSTANCE`,
   * `HolyWeapon.INSTANCE`, `Smite.INSTANCE`); the engine must not rewrite it
   * to the hero. Radiance's illuminated damage and the Priest's illumination
   * consumption both use `GuidingLight.INSTANCE`.
   */
  | {
      readonly kind: 'damage'
      readonly targetId: number
      readonly amount: number
      readonly source: ClericDamageSource
    }
  | {
      readonly kind: 'attach-buff'
      readonly targetId: number
      readonly buff: ClericBuffId
      readonly mode: BuffAttachMode
      readonly turns?: number
      /**
       * `ShieldOfLightTracker.object`: enemy id the tracker points at. Upstream
       * assigns it after the prolong, so an existing tracker is retargeted even
       * when its remaining turns are already higher.
       */
      readonly targetObjectId?: number
      /** Apply only if the target is alive at this point in the effect list. */
      readonly onlyIfAlive?: true
    }
  | { readonly kind: 'detach-buff'; readonly targetId: number; readonly buff: ClericBuffId }
  /** Final remaining turns after a capped `extend`, see extendHolyBuffTurns. */
  | { readonly kind: 'set-buff-turns'; readonly targetId: number; readonly buff: ClericBuffId; readonly turns: number }
  /**
   * `Buff.affect(hero, Barrier.class).setShield(amount)`:
   * 'at-least' only raises the shield (`ShieldBuff.setShield`), 'add' is
   * `AscendBuff.incShield` (`ShieldBuff.incShield`).
   */
  | { readonly kind: 'barrier'; readonly targetId: number; readonly amount: number; readonly mode: 'at-least' | 'add' }
  /**
   * `Buff.affect(target, Paralysis.class, turns)`: attach increments the
   * `paralysed` counter once; a present Paralysis only gains `turns`.
   */
  | { readonly kind: 'paralysis'; readonly targetId: number; readonly turns: number; readonly onlyIfAlive?: true }
  /**
   * `Buff.prolong(hero, Light.class, turns)`. On attach Light sets
   * `hero.viewDistance = max(level.viewDistance, LIGHT_VIEW_DISTANCE)` and
   * calls `Dungeon.observe()`; the engine must refresh the hero FOV before
   * resolving Radiance's mob loop when this effect is present.
   */
  | { readonly kind: 'light'; readonly targetId: number; readonly turns: number; readonly viewDistance: number }
  /** `Invisibility.dispel(hero)` (also clears cloak/time-freeze/prep/tracker). */
  | { readonly kind: 'dispel'; readonly actorId: number }
  /** `HolyTome.spendCharge(chargesSpent)` result. */
  | {
      readonly kind: 'tome-charge'
      readonly spell: ClericSpellCastId
      readonly chargesSpent: number
      readonly before: TomeChargeState
      readonly after: TomeChargeState
      readonly leveledUp: boolean
      readonly expGained: number
    }
  /** `Talent.onArtifactUsed(hero)` hook (Enhanced Rings, Divine Sense, etc.). */
  | { readonly kind: 'artifact-used'; readonly heroId: number }
  /** `AscendBuff.spellCasts++` + `incShield((int)(10 * chargeUse))`. */
  | { readonly kind: 'ascended-form-spell'; readonly heroId: number; readonly spellCasts: 1; readonly shieldAdd: number }
  | { readonly kind: 'spend-time'; readonly actorId: number; readonly amount: number }
  /** `Hero.next()` / `spendAndNext` actor hand-off. */
  | { readonly kind: 'actor-next'; readonly actorId: number }
  /** `Dungeon.level.pressCell(cell)` when GuidingLight hits no character. */
  | { readonly kind: 'press-cell'; readonly cell: number }
  /**
   * `QuickSlotButton.target(char)`. Emitted only when that method would accept
   * the char (non-ally, no OBJECT property); otherwise the previous remembered
   * target is left untouched.
   */
  | { readonly kind: 'remember-target'; readonly actorId: number }
  /**
   * The engine must resolve one `hero.attack(enemy, 1, 0, accMult)` here.
   * While this effect is pending, `SmiteTracker` is attached, so the engine's
   * weapon proc must call `smiteBonusDamage()` after enchant/holy procs and
   * before the main damage is applied.
   */
  | {
      readonly kind: 'melee-attack'
      readonly attackerId: number
      readonly targetId: number
      readonly damageMultiplier: 1
      readonly damageBonus: 0
      readonly accuracyMultiplier: number
    }

export type ClericCastFailure =
  | 'tome-unavailable'
  | 'tome-cursed'
  | 'magic-immune'
  | 'insufficient-charge'
  | 'wrong-subclass'
  | 'missing-talent'
  | 'no-target'
  | 'self-target'
  | 'invalid-enemy'
  /** `LifeLinkSpell`: no powered ally (or Stasis ally) to link to. */
  | 'no-ally'

export interface SmiteAttackPlan {
  readonly targetId: number
  readonly damageMultiplier: 1
  readonly damageBonus: 0
  readonly accuracyMultiplier: number
  readonly attackDelay: number
}

export interface ClericCastResult {
  readonly ok: boolean
  readonly reason: ClericCastFailure | null
  readonly chargeUse: number
  readonly effects: readonly ClericEffect[]
  /** Non-null only for Smite. */
  readonly attack: SmiteAttackPlan | null
}

function failureResult(reason: ClericCastFailure, chargeUse: number, effects: readonly ClericEffect[] = []): ClericCastResult {
  return { ok: false, reason, chargeUse, effects, attack: null }
}

// ---------------------------------------------------------------------------
// Targeting / casting gates
// ---------------------------------------------------------------------------

export function spellChargeUse(
  spell: ClericSpellId,
  hero: Pick<ClericHero, 'subclass'>,
  buffs?: ClericBuffState,
): number {
  if (spell === 'stasis') return buffs?.stasisBuffTurns === undefined ? 2 : 0
  const info = CLERIC_SPELLS[spell]
  if (info.charge !== 'variable') return info.charge
  // GuidingLight.chargeUse: the Priest's first cast every 50 turns is free.
  const cooldown = buffs?.guidingLightCooldownTurns
  return hero.subclass === 'priest' && cooldown === undefined ? 0 : 1
}

/** `ClericSpell.canCast` overrides from the six ported classes. */
export function spellCanCast(spell: ClericSpellCastId, hero: Pick<ClericHero, 'subclass' | 'talents'>): boolean {
  switch (spell) {
    case 'divine-sense':
      return talentPoints(hero.talents, 'divine-sense') > 0
    case 'radiance':
      return hero.subclass === 'priest'
    case 'smite':
      return hero.subclass === 'paladin'
    case 'shield-of-light':
      return talentPoints(hero.talents, 'shield-of-light') > 0
    case 'life-link':
      return talentPoints(hero.talents, 'life-link') > 0
    case 'beaming-ray':
      return talentPoints(hero.talents, 'beaming-ray') > 0
    case 'stasis':
      return talentPoints(hero.talents, 'stasis') > 0
    default:
      return true
  }
}

function tomeUsable(readiness: TomeReadiness): boolean {
  return readiness.equipped || (readiness.lightReading && readiness.inInventory)
}

/** Exact `HolyTome.canCast(hero, spell)` (it does NOT check cursed). */
export function tomeCanCast(
  readiness: TomeReadiness,
  spell: ClericSpellId,
  hero: Pick<ClericHero, 'subclass' | 'talents'>,
  buffs: ClericBuffState | undefined,
  charge: number,
): boolean {
  return tomeUsable(readiness)
    && !readiness.magicImmune
    && charge >= spellChargeUse(spell, hero, buffs)
    && spellCanCast(spell, hero)
}

/**
 * Full cast-entry gate. `HolyTome.execute` / `TomeRecharge.doAction` reject a
 * cursed tome before the spell window/quick action is reached, so this reports
 * `'tome-cursed'` in addition to `HolyTome.canCast`.
 */
export function clericCastFailure(
  input: Pick<ClericSpellCastInput, 'hero' | 'buffs' | 'readiness' | 'tome'> & { readonly lifeLinkAllyId?: number | null; readonly stasisAllyId?: number | null },
  spell: ClericSpellCastId,
  chargeUse: number,
): ClericCastFailure | null {
  if (input.readiness.magicImmune) return 'magic-immune'
  if (!tomeUsable(input.readiness)) return 'tome-unavailable'
  if (input.readiness.cursed) return 'tome-cursed'
  if (input.tome.charge < chargeUse) return 'insufficient-charge'
  if (!spellCanCast(spell, input.hero)) {
    return spell === 'shield-of-light' || spell === 'life-link' || spell === 'beaming-ray' || spell === 'stasis' || spell === 'divine-sense' ? 'missing-talent' : 'wrong-subclass'
  }
  if ((spell === 'life-link' || spell === 'beaming-ray') && input.lifeLinkAllyId == null) return 'no-ally'
  if (spell === 'stasis' && input.lifeLinkAllyId == null && input.stasisAllyId == null) return 'no-ally'
  return null
}

/** `HolyTome.targetingPos` + `TargetedClericSpell.targetingFlags`. */
export function spellTargetingPos(spell: ClericSpellId, from: number, to: number, world: BallisticaWorld): number | null {
  const info = CLERIC_SPELLS[spell]
  if (info.targetingFlags < 0) return null
  return ballistica(from, to, info.targetingFlags, world).collisionPos
}

// ---------------------------------------------------------------------------
// HolyTome charge spending
// ---------------------------------------------------------------------------

export interface TomeSpendResult {
  readonly before: TomeChargeState
  readonly after: TomeChargeState
  readonly leveledUp: boolean
  readonly expGained: number
}

/**
 * `HolyTome.spendCharge(chargesSpent)`.
 *
 * The exp maths reproduces the Java float/double evaluation order:
 * `Math.round((chargesSpent * 10f) * Math.pow(1.1f|0.75f, lvlDiff))`, where the
 * powers use the widened `float` literals. `partialCharge` is a Java `float`;
 * the engine should persist the float32 value returned here rather than
 * re-deriving it with doubles.
 */
export function spendTomeCharge(tome: TomeChargeState, chargesSpent: number, heroLevel: number): TomeSpendResult {
  const before = { ...tome }
  const f = Math.fround

  let partialCharge = f(tome.partialCharge - chargesSpent)
  let charge = tome.charge
  while (partialCharge < 0) {
    charge -= 1
    partialCharge = f(partialCharge + 1)
  }

  let level = tome.level
  let chargeCap = tome.chargeCap
  let exp = tome.exp

  let lvlDiffFromTarget = heroLevel - (1 + level * 2)
  if (level >= 7) lvlDiffFromTarget -= level - 6
  const scale = lvlDiffFromTarget >= 0
    ? Math.pow(f(1.1), lvlDiffFromTarget)
    : Math.pow(f(0.75), -lvlDiffFromTarget)
  const expGained = Math.round(f(chargesSpent * 10) * scale)
  exp += expGained

  let leveledUp = false
  if (exp >= (level + 1) * 50 && level < HOLY_TOME_LEVEL_CAP) {
    level += 1
    chargeCap = Math.min(chargeCap + 1, HOLY_TOME_CHARGE_CAP)
    leveledUp = true
    exp -= level * 50
    // Upstream calls Catalog.countUse(HolyTome.class) and logs the level-up
    // message; the engine emits one countable `artifact-level-up` event.
  }

  return {
    before,
    after: { charge, partialCharge, level, chargeCap, exp },
    leveledUp,
    expGained,
  }
}

// ---------------------------------------------------------------------------
// ClericSpell.onSpellCast (shared cast effects)
// ---------------------------------------------------------------------------

/**
 * `ClericSpell.onSpellCast(tome, hero)`, in upstream order:
 *   Invisibility.dispel()
 *   Satiated Spells barrier / LifeLink ally barrier / tracker detach
 *   tome.spendCharge(chargeUse)
 *   Talent.onArtifactUsed(hero)
 *   Paladin HolyWeapon/HolyWard extension by 10 * chargeUse
 *   Ascended Form spellCasts + shield
 */
export function spellCastCommonEffects(
  input: ClericSpellCastInput,
  spell: ClericSpellCastId,
  chargeUse: number,
): readonly ClericEffect[] {
  const hero = input.hero
  const buffs = input.buffs
  const effects: ClericEffect[] = [{ kind: 'dispel', actorId: hero.id }]

  const satiated = talentPoints(hero.talents, 'satiated-spells')
  if (satiated > 0 && buffs?.satiatedSpellsTracker === true) {
    const amount = SATIATED_SPELLS_BASE_SHIELD + SATIATED_SPELLS_SHIELD_PER_POINT * satiated
    effects.push({ kind: 'barrier', targetId: hero.id, amount, mode: 'at-least' })
    if (input.lifeLinkAllyId != null) {
      effects.push({ kind: 'barrier', targetId: input.lifeLinkAllyId, amount, mode: 'at-least' })
    }
    effects.push({ kind: 'detach-buff', targetId: hero.id, buff: CLERIC_BUFFS.SatiatedSpellsTracker })
  }

  const spend = spendTomeCharge(input.tome, chargeUse, hero.level)
  effects.push({
    kind: 'tome-charge',
    spell,
    chargesSpent: chargeUse,
    before: spend.before,
    after: spend.after,
    leveledUp: spend.leveledUp,
    expGained: spend.expGained,
  })

  effects.push({ kind: 'artifact-used', heroId: hero.id })

  if (hero.subclass === 'paladin') {
    const extension = HOLY_BUFF_PALADIN_EXTENSION_PER_CHARGE * chargeUse
    const weaponTurns = buffs?.holyWeaponTurns
    if (spell !== 'holy-weapon' && weaponTurns !== undefined) {
      effects.push({
        kind: 'set-buff-turns',
        targetId: hero.id,
        buff: CLERIC_BUFFS.HolyWeapon,
        turns: extendHolyBuffTurns(weaponTurns, extension),
      })
    }
    const wardTurns = buffs?.holyWardTurns
    if (spell !== 'holy-ward' && wardTurns !== undefined) {
      effects.push({
        kind: 'set-buff-turns',
        targetId: hero.id,
        buff: CLERIC_BUFFS.HolyWard,
        turns: extendHolyBuffTurns(wardTurns, extension),
      })
    }
  }

  if (input.ascendedForm === true) {
    effects.push({
      kind: 'ascended-form-spell',
      heroId: hero.id,
      spellCasts: 1,
      shieldAdd: Math.trunc(10 * chargeUse),
    })
  }

  return effects
}

/**
 * `HolyWepBuff.extend` / `HolyArmBuff.extend`: `spend(extension)` when the
 * result stays within 2 * DURATION, otherwise `postpone(2 * DURATION)`, which
 * only raises the remaining time to the cap (it never lowers it).
 */
export function extendHolyBuffTurns(currentTurns: number, extension: number): number {
  if (currentTurns + extension <= HOLY_BUFF_MAX_DURATION) return currentTurns + extension
  return Math.max(currentTurns, HOLY_BUFF_MAX_DURATION)
}

// ---------------------------------------------------------------------------
// GuidingLight
// ---------------------------------------------------------------------------

export interface GuidingLightCastInput extends ClericSpellCastInput {
  readonly targetCell: number
  readonly world: BallisticaWorld
  /** `Actor.findChar(cell)` equivalent (alignment/properties included). */
  readonly actorAt: (cell: number) => ClericTarget | null
}

/**
 * `GuidingLight.onTargetSelected`. The projectile itself is instant in the
 * headless rule state: damage, illumination, cell press, 1 turn spent, then
 * `ClericSpell.onSpellCast`, then the Priest 50-turn cooldown. The cooldown is
 * applied AFTER the charge spend (that is why the free cast is the cast whose
 * cooldown was absent when chargeUse was read).
 */
export function guidingLightCast(input: GuidingLightCastInput, random: GameRandom): ClericCastResult {
  const chargeUse = spellChargeUse('guiding-light', input.hero, input.buffs)
  const failure = clericCastFailure(input, 'guiding-light', chargeUse)
  if (failure) return failureResult(failure, chargeUse)

  const aim = ballistica(
    input.hero.pos,
    input.targetCell,
    CLERIC_SPELLS['guiding-light'].targetingFlags,
    input.world,
  )
  const collision = input.actorAt(aim.collisionPos)
  if (collision !== null && collision.id === input.hero.id) {
    // Wand.self_target: no time, no charge.
    return failureResult('self-target', chargeUse)
  }

  const rawTarget = input.actorAt(input.targetCell)
  const remembered = collision ?? rawTarget
  const effects: ClericEffect[] = []
  // QuickSlotButton.target ignores allies and OBJECT-property chars; it does
  // not clear an existing target when the argument is null.
  if (remembered !== null && remembered.alignment !== 'ally' && !hasProperty(remembered.properties, 'OBJECT')) {
    effects.push({ kind: 'remember-target', actorId: remembered.id })
  }

  if (collision !== null) {
    const amount = heroDamageIntRange(random, GUIDING_LIGHT_MIN_DAMAGE, GUIDING_LIGHT_MAX_DAMAGE, input.cloverLevel ?? -1)
    effects.push({ kind: 'damage', targetId: collision.id, amount, source: 'guiding-light' })
    // Both trackers are only applied if the target survived the bolt.
    effects.push({
      kind: 'attach-buff',
      targetId: collision.id,
      buff: CLERIC_BUFFS.Illuminated,
      mode: 'affect',
      onlyIfAlive: true,
    })
    effects.push({
      kind: 'attach-buff',
      targetId: collision.id,
      buff: CLERIC_BUFFS.WasIlluminated,
      mode: 'affect',
      onlyIfAlive: true,
    })
  } else {
    effects.push({ kind: 'press-cell', cell: aim.collisionPos })
  }

  effects.push({ kind: 'spend-time', actorId: input.hero.id, amount: 1 })
  effects.push({ kind: 'actor-next', actorId: input.hero.id })
  effects.push(...spellCastCommonEffects(input, 'guiding-light', chargeUse))

  const cooldown = input.buffs?.guidingLightCooldownTurns
  if (input.hero.subclass === 'priest' && cooldown === undefined) {
    effects.push({
      kind: 'attach-buff',
      targetId: input.hero.id,
      buff: CLERIC_BUFFS.GuidingLightPriestCooldown,
      mode: 'prolong',
      turns: GUIDING_LIGHT_PRIEST_COOLDOWN,
    })
  }

  return { ok: true, reason: null, chargeUse, effects, attack: null }
}

// ---------------------------------------------------------------------------
// LifeLinkSpell (Power of Many tier-4 spell)
// ---------------------------------------------------------------------------

/**
 * `LifeLinkSpell.onCast`: requires the LIFE_LINK talent and a powered ally.
 * Both the hero and the ally get `LifeLink` (each pointing their `object` at
 * the other's id), and the ally gets `LifeLinkSpellBuff` with the same
 * duration. The hero then spends one turn (`spendAndNext(TICK)`), followed by
 * the shared `onSpellCast` charge/artifact effects.
 *
 * The upstream Stasis fallback (`Stasis.getStasisAlly()`) is not reachable in
 * this port because the Stasis spell/ally is not implemented yet.
 */
export function lifeLinkCast(input: ClericSpellCastInput): ClericCastResult {
  const chargeUse = spellChargeUse('life-link', input.hero, input.buffs)
  const failure = clericCastFailure(input, 'life-link', chargeUse)
  if (failure) return failureResult(failure, chargeUse)
  const allyId = input.lifeLinkAllyId!
  const duration = lifeLinkDuration(talentPoints(input.hero.talents, 'life-link'))
  const effects: ClericEffect[] = [
    {
      kind: 'attach-buff',
      targetId: input.hero.id,
      buff: CLERIC_BUFFS.LifeLink,
      mode: 'prolong',
      turns: duration,
      targetObjectId: allyId,
    },
    {
      kind: 'attach-buff',
      targetId: allyId,
      buff: CLERIC_BUFFS.LifeLink,
      mode: 'prolong',
      turns: duration,
      targetObjectId: input.hero.id,
    },
    {
      kind: 'attach-buff',
      targetId: allyId,
      buff: CLERIC_BUFFS.LifeLinkSpellBuff,
      mode: 'prolong',
      turns: duration,
    },
    { kind: 'spend-time', actorId: input.hero.id, amount: 1 },
    { kind: 'actor-next', actorId: input.hero.id },
    ...spellCastCommonEffects(input, 'life-link', chargeUse),
  ]
  return { ok: true, reason: null, chargeUse, effects, attack: null }
}

// ---------------------------------------------------------------------------
// HolyWeapon
// ---------------------------------------------------------------------------

/**
 * `HolyWeapon.onCast`: `Buff.affect(hero, HolyWepBuff.class, 50f)` and no time
 * spent, then the common cast effects. Recasting while active ADDS 50 turns
 * (`Buff.affect` with a duration), it does not reset the timer.
 */
export function holyWeaponCast(input: ClericSpellCastInput): ClericCastResult {
  const chargeUse = spellChargeUse('holy-weapon', input.hero, input.buffs)
  const failure = clericCastFailure(input, 'holy-weapon', chargeUse)
  if (failure) return failureResult(failure, chargeUse)
  const effects: ClericEffect[] = [
    {
      kind: 'attach-buff',
      targetId: input.hero.id,
      buff: CLERIC_BUFFS.HolyWeapon,
      mode: 'affect-add',
      turns: HOLY_BUFF_DURATION,
    },
    ...spellCastCommonEffects(input, 'holy-weapon', chargeUse),
  ]
  return { ok: true, reason: null, chargeUse, effects, attack: null }
}

/**
 * Extra magic damage dealt by `Weapon.proc` / `Hero.attackProc` while
 * HolyWepBuff is active: `round((PALADIN ? 6 : 2) * genericProcMultiplier)`.
 * The multiplier must already include the SmiteTracker +3 when the current
 * attack is a Smite (see genericProcChanceMultiplier). Upstream applies this
 * as a separate `defender.damage(amount, HolyWeapon.INSTANCE)` inside the
 * weapon/unarmed proc, i.e. before the main melee damage is applied.
 */
export function holyWeaponProcAmount(subclass: SubclassId | undefined, genericProcMultiplier: number): number {
  const base = subclass === 'paladin' ? HOLY_WEAPON_DAMAGE_PALADIN : HOLY_WEAPON_DAMAGE
  // Java multiplies an int by a float and calls Math.round(float), so round the
  // float32 product.
  return Math.round(Math.fround(base * genericProcMultiplier))
}

/**
 * `Weapon.Enchantment.genericProcChanceMultiplier` SmiteTracker component.
 * `base` is the value contributed by the other sources (Ring of Arcana,
 * Berserk, Runic Blade, Elemental Strike, Spirit Blades, Striking Wave),
 * which live outside this batch; Smite adds exactly +3.
 */
export function genericProcChanceMultiplier(base: number, smiteTracker: boolean): number {
  return smiteTracker ? base + SMITE_ENCHANT_POWER_BONUS : base
}

/**
 * `Weapon.hasEnchant` / `Armor.hasGlyph` override: a non-Paladin's good
 * enchantment/glyph is suppressed while Holy Weapon/Ward is active. Call only
 * when a non-cursed enchant/glyph is actually present; cursed ones are not
 * suppressed and Paladins keep theirs.
 */
export function holyWeaponSuppressesGoodEnchant(input: {
  readonly active: boolean
  readonly subclass: SubclassId | undefined
  readonly curse: boolean
}): boolean {
  return input.active && !input.curse && input.subclass !== 'paladin'
}

export function holyWardSuppressesGoodGlyph(input: {
  readonly active: boolean
  readonly subclass: SubclassId | undefined
  readonly curse: boolean
}): boolean {
  return input.active && !input.curse && input.subclass !== 'paladin'
}

/**
 * `Weapon.name` / `Armor.name` holy override:
 * equipped && !curse && active && (subclass != PALADIN || no enchant/glyph).
 */
export function holyWeaponReplacesName(input: {
  readonly active: boolean
  readonly subclass: SubclassId | undefined
  readonly curse: boolean
  readonly hasAnyEnchant: boolean
}): boolean {
  if (!input.active || input.curse) return false
  return input.subclass !== 'paladin' || !input.hasAnyEnchant
}

export function holyWardReplacesName(input: {
  readonly active: boolean
  readonly subclass: SubclassId | undefined
  readonly curse: boolean
  readonly hasAnyGlyph: boolean
}): boolean {
  if (!input.active || input.curse) return false
  return input.subclass !== 'paladin' || !input.hasAnyGlyph
}

// ---------------------------------------------------------------------------
// HolyWard
// ---------------------------------------------------------------------------

/**
 * `HolyWard.onCast`: `Buff.affect(hero, HolyArmBuff.class, 50f)`, no time
 * spent. The 50 turns also add when recast while active.
 */
export function holyWardCast(input: ClericSpellCastInput): ClericCastResult {
  const chargeUse = spellChargeUse('holy-ward', input.hero, input.buffs)
  const failure = clericCastFailure(input, 'holy-ward', chargeUse)
  if (failure) return failureResult(failure, chargeUse)
  const effects: ClericEffect[] = [
    {
      kind: 'attach-buff',
      targetId: input.hero.id,
      buff: CLERIC_BUFFS.HolyWard,
      mode: 'affect-add',
      turns: HOLY_BUFF_DURATION,
    },
    ...spellCastCommonEffects(input, 'holy-ward', chargeUse),
  ]
  return { ok: true, reason: null, chargeUse, effects, attack: null }
}

/**
 * Extra blocking from HolyArmBuff:
 * `round((PALADIN ? 3 : 1) * Glyph.genericProcChanceMultiplier)`.
 * Armor.proc applies this with the defender's multiplier; Hero.defenseProc's
 * no-armor branch applies it with the attacker's multiplier (upstream uses
 * `enemy` there). Both are the hero in the normal path.
 */
export function holyWardBlockAmount(subclass: SubclassId | undefined, genericProcMultiplier: number): number {
  const blocking = subclass === 'paladin' ? HOLY_WARD_BLOCK_PALADIN : HOLY_WARD_BLOCK
  // Math.round(float): round the float32 product like upstream.
  return Math.round(Math.fround(blocking * genericProcMultiplier))
}

/**
 * Apply the HolyWard flat reduction. Armor.proc clamps to 0; the no-armor path
 * is clamped by Char.attack's `max(effectiveDamage - dr, 0)`, so clamping here
 * produces the same final damage.
 */
export function applyHolyWardBlock(
  damage: number,
  input: { readonly subclass: SubclassId | undefined; readonly genericProcMultiplier: number },
): number {
  if (damage <= 0) return damage
  return Math.max(0, damage - holyWardBlockAmount(input.subclass, input.genericProcMultiplier))
}

// ---------------------------------------------------------------------------
// Radiance
// ---------------------------------------------------------------------------

export interface RadianceCastInput extends ClericSpellCastInput {
  /** `Dungeon.level.viewDistance` (the level's value, not hero.viewDistance). */
  readonly levelViewDistance: number
  /** `Dungeon.isChallenged(Challenges.DARKNESS)`. */
  readonly darknessChallenge: boolean
  /**
   * `Dungeon.level.heroFOV`. When the Light effect is added, the engine must
   * apply it and refresh the hero FOV first, then pass the refreshed array.
   */
  readonly heroFov: readonly boolean[]
  /** `Dungeon.level.mobs.toArray(new Mob[0])` snapshot, in engine order. */
  readonly mobs: readonly ClericTarget[]
}

/**
 * `Radiance.onCast` (Priest only, 2 charges, 1 turn).
 *
 * Order that matters: the dark-floor Light is applied first, and Light.attachTo
 * calls Dungeon.observe() before the mob loop reads heroFOV. The effect list
 * puts `light` first; the caller passes the post-refresh FOV.
 *
 * For an already illuminated mob Radiance deals `hero.lvl + 5` (source
 * GuidingLight.INSTANCE) WITHOUT detaching Illuminated; for a non-illuminated
 * mob it applies Illuminated + WasIlluminatedTracker. A surviving mob is then
 * paralysed for 3 turns (`onlyIfAlive`).
 */
export function radianceCast(input: RadianceCastInput): ClericCastResult {
  const chargeUse = spellChargeUse('radiance', input.hero, input.buffs)
  const failure = clericCastFailure(input, 'radiance', chargeUse)
  if (failure) return failureResult(failure, chargeUse)

  const effects: ClericEffect[] = []
  if (input.levelViewDistance < LIGHT_VIEW_DISTANCE) {
    effects.push({
      kind: 'light',
      targetId: input.hero.id,
      turns: input.darknessChallenge ? RADIANCE_LIGHT_TURNS_DARKNESS : RADIANCE_LIGHT_TURNS,
      viewDistance: LIGHT_VIEW_DISTANCE,
    })
  }

  for (const mob of input.mobs) {
    if (mob.alignment === 'ally' || input.heroFov[mob.pos] !== true) continue
    if (mob.illuminated === true) {
      effects.push({
        kind: 'damage',
        targetId: mob.id,
        amount: input.hero.level + ILLUMINATED_PRIEST_LEVEL_BONUS,
        source: 'guiding-light',
      })
    } else {
      effects.push({ kind: 'attach-buff', targetId: mob.id, buff: CLERIC_BUFFS.Illuminated, mode: 'affect' })
      effects.push({ kind: 'attach-buff', targetId: mob.id, buff: CLERIC_BUFFS.WasIlluminated, mode: 'affect' })
    }
    effects.push({ kind: 'paralysis', targetId: mob.id, turns: RADIANCE_PARALYSIS_TURNS, onlyIfAlive: true })
  }

  effects.push({ kind: 'spend-time', actorId: input.hero.id, amount: 1 })
  effects.push(...spellCastCommonEffects(input, 'radiance', chargeUse))
  return { ok: true, reason: null, chargeUse, effects, attack: null }
}

// ---------------------------------------------------------------------------
// Smite
// ---------------------------------------------------------------------------

export interface SmiteCastInput extends ClericSpellCastInput {
  readonly target: ClericTarget | null
  /** `Dungeon.level.heroFOV[target]`. */
  readonly visible: boolean
  /** `hero.isCharmedBy(enemy)`. */
  readonly charmedByTarget: boolean
  /** `hero.canAttack(enemy)` (adjacent, weapon reach, or Ascended Form). */
  readonly canAttack: boolean
  /**
   * `hero.belongings.attackingWeapon()`: null when unarmed, otherwise
   * `{ isWeapon, strengthRequirement }`. A non-Weapon ability weapon sets
   * isWeapon false.
   */
  readonly attackingWeapon: { readonly isWeapon: boolean; readonly strengthRequirement: number } | null
  /** `Hero.attackDelay()` from the engine (weapon delay/speed and talents). */
  readonly attackDelay: number
}

/** `Smite.bonusDmg` bounds: min = 5 + lvl/2 (int division), max = 10 + lvl. */
export function smiteDamageRange(level: number): { readonly min: number; readonly max: number } {
  return { min: 5 + Math.floor(level / 2), max: 10 + level }
}

/**
 * `Smite.bonusDmg`. Undead/demonic defenders always take the maximum with no
 * RNG draw; everything else goes through `Hero.heroDamageIntRange` (the
 * always-present Thirteen Leaf Clover check + a NormalIntRange). The caller
 * applies the result as a separate `defender.damage(amount, Smite.INSTANCE)`
 * from `Weapon.proc` / `Hero.attackProc`, only while the defender is alive.
 */
export function smiteBonusDamage(random: GameRandom, level: number, defenderProperties: readonly string[] | undefined, cloverLevel = -1): number {
  const range = smiteDamageRange(level)
  if (hasProperty(defenderProperties, 'UNDEAD') || hasProperty(defenderProperties, 'DEMONIC')) return range.max
  return heroDamageIntRange(random, range.min, range.max, cloverLevel)
}

function hasProperty(properties: readonly string[] | undefined, property: string): boolean {
  if (properties === undefined) return false
  return properties.some(value => value.toUpperCase() === property)
}

/**
 * `Smite.onTargetSelected` (Paladin only, 2 charges, STOP_TARGET).
 *
 * The SmiteTracker is attached BEFORE the charm/FOV/canAttack validation
 * ("we apply here because of projecting") and detached again on failure, so an
 * invalid cast still performs an attach+detach pair (upstream consumes an
 * actor id for the fresh buff). On success the engine resolves the
 * `melee-attack` effect while the tracker is attached; `Weapon.proc` /
 * `Hero.attackProc` must then call `smiteBonusDamage()` if the defender is
 * still alive, and the tracker is detached after the attack.
 */
export function smiteCast(input: SmiteCastInput): ClericCastResult {
  const chargeUse = spellChargeUse('smite', input.hero, input.buffs)
  const failure = clericCastFailure(input, 'smite', chargeUse)
  if (failure) return failureResult(failure, chargeUse)

  if (input.target === null || input.target.id === input.hero.id) {
    return failureResult('no-target', chargeUse)
  }

  const effects: ClericEffect[] = [
    { kind: 'attach-buff', targetId: input.hero.id, buff: CLERIC_BUFFS.SmiteTracker, mode: 'affect' },
  ]

  if (input.charmedByTarget || !input.visible || !input.canAttack) {
    effects.push({ kind: 'detach-buff', targetId: input.hero.id, buff: CLERIC_BUFFS.SmiteTracker })
    return failureResult('invalid-enemy', chargeUse, effects)
  }

  const accuracyMultiplier = smiteAccuracyMultiplier(input.attackingWeapon, input.hero.strength)
  effects.push({
    kind: 'melee-attack',
    attackerId: input.hero.id,
    targetId: input.target.id,
    damageMultiplier: 1,
    damageBonus: 0,
    accuracyMultiplier,
  })
  effects.push({ kind: 'detach-buff', targetId: input.hero.id, buff: CLERIC_BUFFS.SmiteTracker })
  // Invisibility.dispel() before the time spend; onSpellCast dispels again.
  effects.push({ kind: 'dispel', actorId: input.hero.id })
  effects.push({ kind: 'spend-time', actorId: input.hero.id, amount: input.attackDelay })
  effects.push({ kind: 'actor-next', actorId: input.hero.id })
  effects.push(...spellCastCommonEffects(input, 'smite', chargeUse))

  return {
    ok: true,
    reason: null,
    chargeUse,
    effects,
    attack: {
      targetId: input.target.id,
      damageMultiplier: 1,
      damageBonus: 0,
      accuracyMultiplier,
      attackDelay: input.attackDelay,
    },
  }
}

/**
 * Smite's accuracy multiplier: `INFINITE_ACCURACY` when the attacking weapon is
 * not a Weapon (unarmed / ability weapon) or its STR requirement is met,
 * otherwise 1. This is a MULTIPLIER on the accuracy roll, not a skipped roll:
 * `Char.hit` still draws both `Random.Float(acuStat)` and
 * `Random.Float(defStat)`.
 */
export function smiteAccuracyMultiplier(
  weapon: { readonly isWeapon: boolean; readonly strengthRequirement: number } | null,
  strength: number,
): number {
  if (weapon === null || !weapon.isWeapon || weapon.strengthRequirement <= strength) return INFINITE_ACCURACY
  return 1
}

// ---------------------------------------------------------------------------
// ShieldOfLight (talent spell, targeted damage reduction)
// ---------------------------------------------------------------------------

export interface ShieldOfLightCastInput extends ClericSpellCastInput {
  readonly target: ClericTarget | null
  /** `Dungeon.level.heroFOV[target]`. */
  readonly visible: boolean
}

/**
 * `ShieldOfLight.onTargetSelected` (Talent SHIELD_OF_LIGHT required, 1 charge,
 * instant). The tracker lives on the CASTER and stores the enemy id; it does
 * not shield the target. An ally target, a non-visible target or a null target
 * is rejected. A Priest also illuminates the selected enemy. A LifeLink ally
 * gets its own tracker for 3 turns pointing at the same enemy.
 *
 * Upstream copies the tracker to `PowerOfMany.getPoweredAlly()` only when that
 * ally carries `LifeLinkSpell.LifeLinkSpellBuff`; callers pass the resolved
 * LifeLink ally id as `lifeLinkAllyId`.
 */
export function shieldOfLightCast(input: ShieldOfLightCastInput): ClericCastResult {
  const chargeUse = spellChargeUse('shield-of-light', input.hero, input.buffs)
  const failure = clericCastFailure(input, 'shield-of-light', chargeUse)
  if (failure) return failureResult(failure, chargeUse)

  const target = input.target
  if (target === null || target.alignment === 'ally' || !input.visible) {
    return failureResult('no-target', chargeUse)
  }

  const effects: ClericEffect[] = []
  // QuickSlotButton.target(ch) before the tracker; it skips OBJECT chars.
  if (!hasProperty(target.properties, 'OBJECT')) effects.push({ kind: 'remember-target', actorId: target.id })
  effects.push({
    kind: 'attach-buff',
    targetId: input.hero.id,
    buff: CLERIC_BUFFS.ShieldOfLight,
    mode: 'prolong',
    turns: SHIELD_OF_LIGHT_INSTANT_DURATION,
    targetObjectId: target.id,
  })
  if (input.hero.subclass === 'priest') {
    effects.push({ kind: 'attach-buff', targetId: target.id, buff: CLERIC_BUFFS.Illuminated, mode: 'affect' })
  }
  if (input.lifeLinkAllyId != null) {
    effects.push({
      kind: 'attach-buff',
      targetId: input.lifeLinkAllyId,
      buff: CLERIC_BUFFS.ShieldOfLight,
      mode: 'prolong',
      turns: SHIELD_OF_LIGHT_LIFELINK_DURATION,
      targetObjectId: target.id,
    })
  }
  effects.push(...spellCastCommonEffects(input, 'shield-of-light', chargeUse))
  return { ok: true, reason: null, chargeUse, effects, attack: null }
}

// ---------------------------------------------------------------------------
// SearingLight (talent passive) and illumination consumption
// ---------------------------------------------------------------------------

export function searingLightBonus(talents: TalentPoints | undefined): number {
  const points = talentPoints(talents, 'searing-light')
  return points > 0 ? SEARING_LIGHT_BASE_BONUS + SEARING_LIGHT_BONUS_PER_POINT * points : 0
}

export interface IlluminatedPhysicalHitInput {
  readonly attacker: ClericActorRef
  readonly hero: ClericHero
  readonly defender: ClericTarget
  readonly damage: number
}

export interface DamageResult {
  readonly damage: number
  readonly effects: readonly ClericEffect[]
}

/**
 * `Char.attack`'s Illuminated block, called on a landed physical attack after
 * `damageRoll * dmgMulti + dmgBonus`:
 *   detach Illuminated
 *   if attacker is the hero and has SEARING_LIGHT: damage += 1 + 2*points
 *   if attacker is not the hero and the hero is a Priest:
 *       enemy.damage(5 + hero.lvl, GuidingLight.INSTANCE)
 * The flat bonus is applied before armor/defenseProc, exactly like upstream.
 */
export function illuminatedPhysicalHit(input: IlluminatedPhysicalHitInput): DamageResult {
  if (input.defender.illuminated !== true) return { damage: input.damage, effects: [] }
  const effects: ClericEffect[] = [
    { kind: 'detach-buff', targetId: input.defender.id, buff: CLERIC_BUFFS.Illuminated },
  ]
  let damage = input.damage
  if (input.attacker.id === input.hero.id) {
    damage += searingLightBonus(input.hero.talents)
  } else if (input.hero.subclass === 'priest') {
    effects.push({
      kind: 'damage',
      targetId: input.defender.id,
      amount: ILLUMINATED_PRIEST_LEVEL_BONUS + input.hero.level,
      source: 'guiding-light',
    })
  }
  return { damage, effects }
}

export interface ItemUseIlluminationInput {
  readonly hero: ClericHero
  readonly target: ClericTarget
  readonly buffs?: ClericBuffState
}

/**
 * The illumination half of `Wand.wandProc` and `Artifact.artifactProc`:
 *   Priest: consume Illuminated for 5 + hero.lvl damage.
 *   Non-Cleric hero with SEARING_LIGHT and no cooldown: illuminate the target
 *   (any non-ally) and start the 20-turn SearingLightCooldown.
 * The caller runs these after its own wand/artifact effects, before Sunray's
 * blindness roll (Sunray is not part of this batch).
 */
export function itemUseIlluminationEffects(input: ItemUseIlluminationInput): readonly ClericEffect[] {
  const effects: ClericEffect[] = []
  if (input.hero.subclass === 'priest' && input.target.illuminated === true) {
    effects.push({ kind: 'detach-buff', targetId: input.target.id, buff: CLERIC_BUFFS.Illuminated })
    effects.push({
      kind: 'damage',
      targetId: input.target.id,
      amount: ILLUMINATED_PRIEST_LEVEL_BONUS + input.hero.level,
      source: 'guiding-light',
    })
  }

  const points = talentPoints(input.hero.talents, 'searing-light')
  const cooldown = input.buffs?.searingLightCooldownTurns
  if (input.target.alignment !== 'ally'
    && input.hero.heroClass !== 'cleric'
    && points > 0
    && cooldown === undefined) {
    effects.push({ kind: 'attach-buff', targetId: input.target.id, buff: CLERIC_BUFFS.Illuminated, mode: 'affect' })
    effects.push({
      kind: 'attach-buff',
      targetId: input.hero.id,
      buff: CLERIC_BUFFS.SearingLightCooldown,
      mode: 'affect-add',
      turns: SEARING_LIGHT_COOLDOWN,
    })
  }

  return effects
}

// ---------------------------------------------------------------------------
// Illuminated defense skill (Mob.defenseSkill)
// ---------------------------------------------------------------------------

export interface IlluminatedDefenseSkillInput {
  readonly defenderIlluminated: boolean
  readonly heroClass: HeroClass
  readonly attackerIsHero: boolean
  readonly attackingWeaponIsWeapon: boolean
  readonly weaponStrengthRequirement: number
  readonly attackerStrength: number
}

/**
 * `Mob.defenseSkill` illuminated branch: while the dungeon hero is a Cleric, an
 * illuminated defender returns defenseSkill 0. The hero only benefits with a
 * non-Weapon attack or a weapon whose STR requirement is met; other attackers
 * always benefit. `Char.hit` then consumes both roll draws even though
 * `Random.Float(0)` cannot miss; an engine must not skip the RNG.
 */
export function illuminatedDefenseSkill(input: IlluminatedDefenseSkillInput): 0 | null {
  if (!input.defenderIlluminated || input.heroClass !== 'cleric') return null
  if (!input.attackerIsHero) return 0
  if (!input.attackingWeaponIsWeapon || input.weaponStrengthRequirement <= input.attackerStrength) return 0
  return null
}

// ---------------------------------------------------------------------------
// ShieldOfLight damage reduction
// ---------------------------------------------------------------------------

export function shieldOfLightReductionRange(points: number): { readonly min: number; readonly max: number } {
  const min = 1 + points
  return { min, max: 2 * min }
}

/** `Random.NormalIntRange(1 + points, 2 * (1 + points))`. */
export function rollShieldOfLightReduction(random: GameRandom, points: number): number {
  const range = shieldOfLightReductionRange(points)
  return random.NormalIntRange(range.min, range.max)
}

export interface ShieldOfLightReductionInput {
  readonly points: number
  /** Remaining turns; undefined means no tracker is attached. */
  readonly trackerTurns?: number
  readonly trackerTargetId: number | null
  readonly attackerId: number
}

/**
 * `Char.defenseProc` ShieldOfLightTracker branch: only the enemy stored in
 * `object` is reduced, by `NormalIntRange(1 + points, 2*(1+points))`, clamped
 * at 0. Called after armor/glyph/HolyWard and Earthroot absorption. `points`
 * is always `Dungeon.hero.pointsInTalent(SHIELD_OF_LIGHT)`, even when the
 * defender carrying the tracker is a LifeLink ally.
 *
 * The roll itself has no damage guard upstream: a matching tracker draws the
 * NormalIntRange even when the post-armor damage is already 0 (`Math.max` then
 * keeps it at 0). Skipping that draw would shift the RNG stream, so the guard
 * below only checks the tracker's presence and target.
 */
export function shieldOfLightDamageReduction(
  random: GameRandom,
  damage: number,
  input: ShieldOfLightReductionInput,
): number {
  if (input.trackerTurns === undefined || input.trackerTargetId !== input.attackerId) return damage
  return Math.max(0, damage - rollShieldOfLightReduction(random, input.points))
}

export interface MetamorphShieldOfLightInput {
  readonly heroIsDefender: boolean
  readonly heroClass: HeroClass
  readonly points: number
  /** `TargetHealthIndicator.instance.target().id`, or null when none. */
  readonly targetedEnemyId: number | null
  readonly attackerId: number
}

/**
 * The "gained by a different hero" Shield of Light meta talent
 * (`Char.defenseProc` else-if): only the hero, only a non-Cleric, only when the
 * health indicator points at the attacker. `Random.Int(6) < 1 + points` reduces
 * the damage by exactly 1, with no clamp (a negative result makes Char.damage
 * a no-op upstream).
 */
export function metamorphShieldOfLightReduction(random: GameRandom, damage: number, input: MetamorphShieldOfLightInput): number {
  if (!input.heroIsDefender
    || input.heroClass === 'cleric'
    || input.points <= 0
    || input.targetedEnemyId === null
    || input.targetedEnemyId !== input.attackerId) {
    return damage
  }
  return random.Int(6) < 1 + input.points ? damage - 1 : damage
}

// ---------------------------------------------------------------------------
// Hero.heroDamageIntRange
// ---------------------------------------------------------------------------

/**
 * `Hero.heroDamageIntRange(min, max)`: the ThirteenLeafClover chance Float is
 * always consumed, then either the altered roll or `Random.NormalIntRange`.
 * `cloverLevel` defaults to -1 (trinket absent), which keeps the chance at 0
 * while still drawing the check Float.
 */
export function heroDamageIntRange(random: GameRandom, min: number, max: number, cloverLevel = -1): number {
  return thirteenLeafCloverHeroDamageIntRange(random, min, max, cloverLevel)
}

/**
 * `Char.damage` Aura of Protection beneficiary test: the hero's allies within
 * 2 tiles, or any ally carrying `LifeLinkSpell.LifeLinkSpellBuff` regardless of
 * distance. The same predicate gates the Armor glyph proc multiplier upstream.
 */
export function auraOfProtectionCovers(distance: number, hasLifeLinkSpellBuff: boolean): boolean {
  return distance <= 2 || hasLifeLinkSpellBuff
}
