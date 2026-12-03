/*
 * `actors/buffs/MagicImmune.java`, `actors/buffs/FlavourBuff.java` and the
 * relevant parts of `actors/buffs/Buff.java` plus
 * `items/armor/glyphs/AntiMagic.java` at pinned commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 *
 * This module is the pure rules/codec layer for the 20-turn MagicImmune buff.
 * It deliberately does not create or mutate engine state, does not read a wall
 * clock, and does not expose a global "all magic is off" boolean. There are
 * three separate concepts, matching upstream:
 *   1. remaining buff turns (a FlavourBuff timer);
 *   2. the exact `AntiMagic.RESISTS` effect classes, which are immune;
 *   3. the six buff classes detached on attach and the explicit operation
 *      guards in Scroll/Spell/Wand/Artifact/etc.
 * A caller that only needs "is the timer active?" must use
 * `hasMagicImmunity`; it must still consult the typed effect/operation table
 * before suppressing a concrete effect. Poison, Burning, Bleeding, Chill,
 * Frost, Blindness, Cripple, Vertigo, Daze, Paralysis, physical attacks,
 * potions, food and ordinary bombs are deliberately absent.
 */
import type { ActorId, ComponentState, ContentId, JsonObject } from './contracts'

/** `MagicImmune.class` is `FlavourBuff`; `Buff` defaults to priority -30. */
export const MAGIC_IMMUNE_ACTOR_TYPE_ID = 'buff:magic-immune' as const satisfies ContentId
/** Versioned codec payload attached to the buff actor. */
export const MAGIC_IMMUNE_COMPONENT_ID = 'engine:magic-immune' as const satisfies ContentId
export const MAGIC_IMMUNE_CODEC_VERSION = 1 as const
/** `MagicImmune.DURATION = 20f`. */
export const MAGIC_IMMUNE_DURATION = 20
/** `Buff.actPriority = BUFF_PRIO` (-30). */
export const MAGIC_IMMUNE_PRIORITY = -30
/** Presentation fields from `MagicImmune.java`: POSITIVE, announced, COMBO icon. */
export const MAGIC_IMMUNE_BUFF_TYPE = 'POSITIVE' as const
export const MAGIC_IMMUNE_ANNOUNCED = true as const
export const MAGIC_IMMUNE_ICON = 'COMBO' as const
export const MAGIC_IMMUNE_ICON_TINT = 0x00ff00 as const

/** Persisted state. `left` is in buff turns, already multiplied by resistance. */
export interface MagicImmuneState {
  readonly targetId: ActorId
  readonly left: number
}

/** The subset of `ActorState` this pure layer needs. */
export interface MagicImmuneActorLike {
  readonly id: number
  readonly typeId: string
  readonly active: boolean
  readonly components: readonly Pick<ComponentState, 'typeId' | 'version' | 'data'>[]
}

/**
 * Exact `AntiMagic.RESISTS` contents (46 entries, pinned commit). `id` is a
 * stable local rule id; `upstreamClass` is the Java class simple/nested name.
 * Keep this list in upstream order: it is the complete immunity set, not just
 * the effects implemented by the current engine slice.
 */
export const ANTI_MAGIC_RESISTS = Object.freeze([
  { id: 'magical-sleep', upstreamClass: 'MagicalSleep', kind: 'buff' },
  { id: 'charm', upstreamClass: 'Charm', kind: 'buff' },
  { id: 'weakness', upstreamClass: 'Weakness', kind: 'buff' },
  { id: 'vulnerable', upstreamClass: 'Vulnerable', kind: 'buff' },
  { id: 'hex', upstreamClass: 'Hex', kind: 'buff' },
  { id: 'degrade', upstreamClass: 'Degrade', kind: 'buff' },

  { id: 'disintegration-trap', upstreamClass: 'DisintegrationTrap', kind: 'trap' },
  { id: 'grim-trap', upstreamClass: 'GrimTrap', kind: 'trap' },

  { id: 'arcane-bomb', upstreamClass: 'ArcaneBomb', kind: 'bomb' },
  { id: 'holy-bomb-holy-damage', upstreamClass: 'HolyBomb.HolyDamage', kind: 'bomb' },
  { id: 'scroll-of-retribution', upstreamClass: 'ScrollOfRetribution', kind: 'scroll' },
  { id: 'scroll-of-psionic-blast', upstreamClass: 'ScrollOfPsionicBlast', kind: 'scroll' },
  { id: 'scroll-of-teleportation', upstreamClass: 'ScrollOfTeleportation', kind: 'scroll' },
  { id: 'holy-dart', upstreamClass: 'HolyDart', kind: 'dart' },

  { id: 'guiding-light', upstreamClass: 'GuidingLight', kind: 'cleric-spell' },
  { id: 'holy-weapon', upstreamClass: 'HolyWeapon', kind: 'cleric-spell' },
  { id: 'sunray', upstreamClass: 'Sunray', kind: 'cleric-spell' },
  { id: 'holy-lance', upstreamClass: 'HolyLance', kind: 'cleric-spell' },
  { id: 'smite', upstreamClass: 'Smite', kind: 'cleric-spell' },
  { id: 'judgement', upstreamClass: 'Judgement', kind: 'cleric-spell' },

  { id: 'elemental-blast', upstreamClass: 'ElementalBlast', kind: 'ability' },
  { id: 'cursed-wand', upstreamClass: 'CursedWand', kind: 'wand' },
  { id: 'wand-of-blast-wave', upstreamClass: 'WandOfBlastWave', kind: 'wand' },
  { id: 'wand-of-disintegration', upstreamClass: 'WandOfDisintegration', kind: 'wand' },
  { id: 'wand-of-fireblast', upstreamClass: 'WandOfFireblast', kind: 'wand' },
  { id: 'wand-of-frost', upstreamClass: 'WandOfFrost', kind: 'wand' },
  { id: 'wand-of-lightning', upstreamClass: 'WandOfLightning', kind: 'wand' },
  { id: 'wand-of-living-earth', upstreamClass: 'WandOfLivingEarth', kind: 'wand' },
  { id: 'wand-of-magic-missile', upstreamClass: 'WandOfMagicMissile', kind: 'wand' },
  { id: 'wand-of-prismatic-light', upstreamClass: 'WandOfPrismaticLight', kind: 'wand' },
  { id: 'wand-of-transfusion', upstreamClass: 'WandOfTransfusion', kind: 'wand' },
  { id: 'wand-of-warding-ward', upstreamClass: 'WandOfWarding.Ward', kind: 'wand' },

  { id: 'chalice-of-blood', upstreamClass: 'ChaliceOfBlood', kind: 'artifact' },

  { id: 'elemental-strike', upstreamClass: 'ElementalStrike', kind: 'ability' },
  { id: 'blazing', upstreamClass: 'Blazing', kind: 'enchantment' },
  { id: 'shocking', upstreamClass: 'Shocking', kind: 'enchantment' },
  { id: 'grim', upstreamClass: 'Grim', kind: 'enchantment' },
  { id: 'crystal', upstreamClass: 'Crystal', kind: 'enchantment' },
  { id: 'warp-beacon', upstreamClass: 'WarpBeacon', kind: 'ability' },

  { id: 'dm100-lightning-bolt', upstreamClass: 'DM100.LightningBolt', kind: 'mob' },
  { id: 'shaman-earthen-bolt', upstreamClass: 'Shaman.EarthenBolt', kind: 'mob' },
  { id: 'crystal-wisp-light-beam', upstreamClass: 'CrystalWisp.LightBeam', kind: 'mob' },
  { id: 'warlock-dark-bolt', upstreamClass: 'Warlock.DarkBolt', kind: 'mob' },
  { id: 'eye-death-gaze', upstreamClass: 'Eye.DeathGaze', kind: 'mob' },
  { id: 'yog-bright-fist-light-beam', upstreamClass: 'YogFist.BrightFist.LightBeam', kind: 'mob' },
  { id: 'yog-dark-fist-dark-bolt', upstreamClass: 'YogFist.DarkFist.DarkBolt', kind: 'mob' },
] as const)

export type AntiMagicResistEntry = (typeof ANTI_MAGIC_RESISTS)[number]
export type AntiMagicResistId = AntiMagicResistEntry['id']

const ANTI_MAGIC_RESIST_IDS: ReadonlySet<string> = new Set(ANTI_MAGIC_RESISTS.map(entry => entry.id))

export function isAntiMagicResistId(value: unknown): value is AntiMagicResistId {
  return typeof value === 'string' && ANTI_MAGIC_RESIST_IDS.has(value)
}

export function antiMagicResist(id: string): AntiMagicResistEntry | undefined {
  return ANTI_MAGIC_RESISTS.find(entry => entry.id === id)
}

/**
 * Explicit non-magic rule ids. These must never be suppressed merely because
 * the timer is active. They mirror `Char.isImmune`/`Buff.attachTo`: a source
 * only becomes immune when its exact class is in `AntiMagic.RESISTS`.
 */
export const NON_MAGIC_EFFECT_IDS = Object.freeze([
  'physical', 'poison', 'ooze', 'bleeding', 'burning', 'chill', 'frost',
  'cripple', 'blindness', 'vertigo', 'daze', 'amok', 'paralysis', 'hunger',
  'fire', 'electricity', 'toxic-gas', 'web',
] as const)
export type NonMagicEffectId = (typeof NON_MAGIC_EFFECT_IDS)[number]

/** Only the exact `AntiMagic.RESISTS` ids are immunized; unknown ids are not. */
export function magicImmunityBlocksEffect(effect: string): boolean {
  return isAntiMagicResistId(effect)
}

/**
 * The six *buff* members of `AntiMagic.RESISTS`. `MagicImmune.attachTo` loops
 * the target's current buffs and detaches these. Upstream uses
 * `b.getClass().isAssignableFrom(immunity)`; for the exact classes represented
 * here that is the same as set membership (and does not detach Charm's
 * subclasses, for example). Do not add Poison/Burning/Bleeding/etc.
 */
export const MAGIC_IMMUNE_DETACHED_BUFF_IDS = Object.freeze([
  'buff:magical-sleep',
  'buff:charm',
  'buff:weakness',
  'buff:vulnerable',
  'buff:hex',
  'buff:degrade',
] as const)
export type MagicImmuneDetachedBuffId = (typeof MAGIC_IMMUNE_DETACHED_BUFF_IDS)[number]

const DETACHED_BUFF_IDS: ReadonlySet<string> = new Set(MAGIC_IMMUNE_DETACHED_BUFF_IDS)
const DETACHED_UPSTREAM_CLASSES: ReadonlySet<string> = new Set([
  'MagicalSleep', 'Charm', 'Weakness', 'Vulnerable', 'Hex', 'Degrade',
])

export function magicImmuneDetachesBuff(typeId: string): boolean {
  return DETACHED_BUFF_IDS.has(typeId)
}

/** Java-class form for callers that only have an upstream buff class name. */
export function magicImmuneDetachesUpstreamBuffClass(className: string): boolean {
  return DETACHED_UPSTREAM_CLASSES.has(className)
}

/* -------------------------------------------------------------------------- */
/* Versioned codec                                                            */
/* -------------------------------------------------------------------------- */

export function readMagicImmuneData(data: JsonObject): MagicImmuneState | null {
  const targetId = data.targetId
  const left = data.left
  if (!Number.isSafeInteger(targetId) || Number(targetId) <= 0) return null
  if (typeof left !== 'number' || !Number.isFinite(left) || left <= 0) return null
  return { targetId: Number(targetId), left }
}

export function magicImmuneComponent(state: MagicImmuneState): ComponentState {
  return {
    typeId: MAGIC_IMMUNE_COMPONENT_ID,
    version: MAGIC_IMMUNE_CODEC_VERSION,
    data: { targetId: state.targetId, left: state.left },
  }
}

export function readMagicImmuneComponent(component: Pick<ComponentState, 'typeId' | 'version' | 'data'>): MagicImmuneState | null {
  if (component.typeId !== MAGIC_IMMUNE_COMPONENT_ID || component.version !== MAGIC_IMMUNE_CODEC_VERSION) return null
  return readMagicImmuneData(component.data)
}

/** First active, well-formed MagicImmune component attached to `targetId`. */
export function readMagicImmunity(actors: readonly MagicImmuneActorLike[], targetId: ActorId): MagicImmuneState | null {
  for (const actor of actors) {
    if (!actor.active || actor.typeId !== MAGIC_IMMUNE_ACTOR_TYPE_ID) continue
    for (const component of actor.components) {
      const state = readMagicImmuneComponent(component)
      if (state && state.targetId === targetId) return state
    }
  }
  return null
}

export function hasMagicImmunity(actors: readonly MagicImmuneActorLike[], targetId: ActorId): boolean {
  return readMagicImmunity(actors, targetId) !== null
}

/* -------------------------------------------------------------------------- */
/* Timer semantics: Buff.affect + Actor.spend, FlavourBuff.act                 */
/* -------------------------------------------------------------------------- */

/**
 * `Buff.affect(target, MagicImmune.class, duration)` calls
 * `buff.spend(duration * target.resist(MagicImmune.class))`. The base game has
 * no resistance to MagicImmune itself, so a scroll always grants 20 turns;
 * the parameter exists for callers that can prove a resistance multiplier.
 * Java float multiplication is preserved with `Math.fround`.
 */
export function magicImmuneTurns(duration: number = MAGIC_IMMUNE_DURATION, resistFactor = 1): number {
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError('MagicImmune duration must be finite and positive')
  if (!Number.isFinite(resistFactor) || resistFactor <= 0) throw new RangeError('MagicImmune resistFactor must be finite and positive')
  return Math.fround(duration * resistFactor)
}

export function createMagicImmunity(targetId: ActorId, duration: number = MAGIC_IMMUNE_DURATION, resistFactor = 1): MagicImmuneState {
  if (!Number.isSafeInteger(targetId) || targetId <= 0) throw new RangeError('MagicImmune targetId must be a positive safe integer')
  return { targetId, left: magicImmuneTurns(duration, resistFactor) }
}

/**
 * `Buff.affect` on an already active MagicImmune returns the same instance and
 * then `spend`s the new duration. Re-reading ScrollOfAntiMagic therefore ADDS
 * 20 turns; it is not a refresh and not `Buff.prolong`'s max rule.
 */
export function extendMagicImmunity(state: MagicImmuneState, duration: number = MAGIC_IMMUNE_DURATION, resistFactor = 1): MagicImmuneState {
  if (!Number.isFinite(state.left) || state.left <= 0) throw new RangeError('MagicImmune state must have positive left')
  return { targetId: state.targetId, left: Math.fround(state.left + magicImmuneTurns(duration, resistFactor)) }
}

export function affectMagicImmunity(targetId: ActorId, current: MagicImmuneState | null, duration: number = MAGIC_IMMUNE_DURATION, resistFactor = 1): MagicImmuneState {
  return current ? extendMagicImmunity(current, duration, resistFactor) : createMagicImmunity(targetId, duration, resistFactor)
}

export interface MagicImmuneTick {
  readonly state: MagicImmuneState | null
  readonly detached: boolean
}

/**
 * One FlavourBuff act: the buff detaches when its timer reaches zero. The
 * engine stores turns in `left` and calls this once per buff actor turn.
 */
export function tickMagicImmunity(state: MagicImmuneState): MagicImmuneTick {
  const left = state.left - 1
  return left > 0 ? { state: { targetId: state.targetId, left }, detached: false } : { state: null, detached: true }
}

/* -------------------------------------------------------------------------- */
/* Explicit operation guards                                                  */
/* -------------------------------------------------------------------------- */

/**
 * `block`: reject before any cost, consume or identify (upstream GLog warning).
 * `suppress`: the action may still happen, but its magical part is skipped.
 * `allow`: deliberately unaffected; these entries exist so a future caller
 * cannot turn MagicImmune into a blanket "no actions" flag.
 */
export const MAGIC_IMMUNE_OPERATIONS = Object.freeze({
  'read-scroll': 'block',
  'cast-spell': 'block',
  'use-inventory-stone': 'block',
  'zap-wand': 'block',
  'wand-shield-battery': 'block',
  'trinity-body': 'block',
  'trinity-mind-wand': 'block',
  'trinity-spirit': 'block',

  'activate-runestone': 'suppress',
  'wand-recharge': 'suppress',
  'weapon-enchant-proc': 'suppress',
  'armor-glyph-proc': 'suppress',
  'weapon-has-enchant': 'suppress',
  'armor-has-glyph': 'suppress',
  'ring-bonus': 'suppress',
  'regeneration-chalice': 'suppress',
  'golem-teleport': 'suppress',
  'skeleton-shield-of-light': 'suppress',

  // Wand.tryToZap bypasses MagicImmune while WildMagic.WildMagicTracker exists.
  'wild-magic-zap': 'allow',
  'melee-attack': 'allow',
  'drink-potion': 'allow',
  'eat-food': 'allow',
  'throw-item': 'allow',
  'throw-bomb': 'allow',
} as const)

export type MagicImmuneOperation = keyof typeof MAGIC_IMMUNE_OPERATIONS
export type MagicImmuneOperationVerdict = 'allow' | 'block' | 'suppress'

export function magicImmuneOperationVerdict(active: boolean, operation: MagicImmuneOperation): MagicImmuneOperationVerdict {
  return active ? MAGIC_IMMUNE_OPERATIONS[operation] : 'allow'
}

/**
 * `EquipableItem.doUnequip`: MagicImmune is the only thing that lets a cursed
 * equipped item be removed. This is a positive bypass, not a suppression.
 */
export function cursedUnequipAllowed(active: boolean): boolean {
  return active
}

/* -------------------------------------------------------------------------- */
/* Artifact policy                                                            */
/* -------------------------------------------------------------------------- */

export type ArtifactAspect = 'active' | 'charge' | 'passive'
export type ArtifactMagicVerdict = 'allow' | 'block'

export interface ArtifactMagicPolicy {
  readonly active: ArtifactMagicVerdict
  readonly charge: ArtifactMagicVerdict
  readonly passive: ArtifactMagicVerdict
}

/**
 * Per-artifact, per-aspect policy. These are NOT a blanket artifact rule:
 * CapeOfThorns and Lloyd's Beacon have no MagicImmune guards upstream and must
 * remain usable/chargeable. Unknown artifact ids default to `allow` for the
 * same reason. All 15 concrete upstream artifacts are listed, including the three the
 * current local content slice has not authored yet.
 */
export const MAGIC_IMMUNE_ARTIFACT_POLICIES = Object.freeze({
  'item:cape-of-thorns': { active: 'allow', charge: 'allow', passive: 'allow' },
  'item:chalice-of-blood': { active: 'block', charge: 'block', passive: 'block' },
  'item:cloak-of-shadows': { active: 'block', charge: 'block', passive: 'block' },
  'item:dried-rose': { active: 'block', charge: 'block', passive: 'block' },
  'item:ethereal-chains': { active: 'block', charge: 'block', passive: 'block' },
  'item:holy-tome': { active: 'block', charge: 'block', passive: 'block' },
  'item:horn-of-plenty': { active: 'block', charge: 'block', passive: 'block' },
  'item:lloyds-beacon': { active: 'allow', charge: 'allow', passive: 'allow' },
  'item:master-thieves-armband': { active: 'block', charge: 'block', passive: 'block' },
  'item:sandals-of-nature': { active: 'block', charge: 'block', passive: 'block' },
  'item:skeleton-key': { active: 'block', charge: 'block', passive: 'block' },
  'item:timekeepers-hourglass': { active: 'block', charge: 'block', passive: 'block' },
  'item:alchemists-toolkit': { active: 'block', charge: 'block', passive: 'block' },
  'item:unstable-spellbook': { active: 'block', charge: 'block', passive: 'block' },
  'item:talisman-of-foresight': { active: 'block', charge: 'block', passive: 'block' },
} as const satisfies Readonly<Record<string, ArtifactMagicPolicy>>)

export function magicImmuneArtifactPolicy(typeId: string, aspect: ArtifactAspect): ArtifactMagicVerdict {
  const policies: Readonly<Record<string, ArtifactMagicPolicy | undefined>> = MAGIC_IMMUNE_ARTIFACT_POLICIES
  return policies[typeId]?.[aspect] ?? 'allow'
}

export function magicImmuneArtifactVerdict(active: boolean, typeId: string, aspect: ArtifactAspect): ArtifactMagicVerdict {
  return active ? magicImmuneArtifactPolicy(typeId, aspect) : 'allow'
}
