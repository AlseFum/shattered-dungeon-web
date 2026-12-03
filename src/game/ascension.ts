/*
 * AscensionChallenge (the amulet's curse) — pure upstream behavior module.
 *
 * Pinned source:
 *   actors/buffs/AscensionChallenge.java            (the complete class)
 *   actors/buffs/Buff.java                          (priority, revivePersists, save envelope)
 *   actors/mobs/Mob.java                            (onAdd HT scaling, speed, destroy XP/kill hook,
 *                                                    reset/beckon, spawnMob caller)
 *   actors/Char.java                                (statModifier use in attack/hit/damage)
 *   actors/hero/Hero.java                           (modifyHeroSpeed, MAX_LEVEL, earnExp source rule)
 *   actors/hero/abilities/Ratmogrify.java           (TransmogRat.getOriginal, AscensionBuffBlocker)
 *   actors/buffs/Hunger.java, Healing.java          (boss-floor satisfaction/heal)
 *   actors/mobs/npcs/Shopkeeper.java                (flee/destroy/for-sale heaps)
 *   Dungeon.java, GameScene.java, HallsBossLevel.java, CityLevel.java,
 *   Statistics.java, Badges.java, items/Amulet.java, items/artifacts/DriedRose.java
 *
 * This module is pure data/rules. It never reads a wall clock, touches the DOM,
 * calls the engine, allocates actor IDs, or mutates world state. Engine work is
 * returned as explicit `AscensionEffect` values; save/load is exposed as a
 * versioned component codec plus validators.
 *
 * Important deviation from Java dynamic dispatch:
 *   Upstream uses `Class.isAssignableFrom` over a HashMap keyed by base mob
 *   classes. A pure Web module has no Java class objects, so the same family
 *   closure is enumerated by stable ContentId in ASCENSION_MOB_FAMILIES.
 *   A newly added subclass must be added to its family or it will not be
 *   boosted. `Ratmogrify.TransmogRat` is represented by `transmogOriginal`
 *   (undefined = not a transmog, null = getOriginal() returned null).
 *
 * Transient/null edge: `statModifier`/`corruptResist` on a transmog whose
 * `getOriginal()` is null would NPE upstream. These functions return the
 * unboosted value instead; `processEnemyKill` mirrors upstream's explicit
 * `if (enemy == null) return`.
 *
 * ENGINE INTEGRATION POINTS (all pinned call sites):
 *   start:        HallsBossLevel.activateTransition (depth 25 entrance) ->
 *                 beginAscension(); Buff.affect + highestAscent = 25.
 *   floor switch: Dungeon.switchLevel -> ascensionOnLevelSwitch();
 *                 apply its effects in order; then GameScene enter ->
 *                 ascensionSaySwitch() logs/ghost effects.
 *   hero:         Hero.speed -> ascensionModifyHeroSpeed();
 *                 Hero.earnExp(source == AscensionChallenge.class) adds no
 *                 hero.exp but still computes percent and runs on-gain hooks.
 *   mobs:         Mob.onAdd HP/HT scaling, Mob.speed -> enemySpeedModifier,
 *                 Mob.destroy -> processEnemyKill + killExperience, AllyBuff
 *                 .affectAndLoot -> processEnemyKill, Mob.reset/beckon and
 *                 Level.spawnMob for the floor effects.
 *   combat:       Char.attack DR, outgoing damage, accuracy/evasion;
 *                 Slime.damage, DM100/Eye/Shaman/Warlock bolts, Skeleton
 *                 explosion, Spinner poison duration, Brute/ArmoredBrute rage,
 *                 Stone glyph accuracy/evasion, WandOfCorruption resist.
 *   save/UI:      Statistics.highestAscent under "maxAscent"; Buff save keys;
 *                 BuffIndicator icon/tint/desc; Amulet action/desc guards;
 *                 NPC ascent dialogue/death and Thief/Imp quest guards.
 */

import type { ActorId, Cell, ComponentState, ContentId, GameError, JsonObject, MobAiState } from './contracts'
import { MOB_IDS } from './content-ids'
import { HUNGER_STARVING } from './survival'
import { Terrain } from './terrain'

/** Hero.MAX_LEVEL (Hero.java L205). */
export const HERO_MAX_LEVEL = 30
/**
 * Ascension starts at depth 25 with highestAscent = 25. A first ascent crosses
 * depths 24..1, of which 20/15/10/5 are boss floors (no +2 stacks). That gives
 * at most 20 * 2 = 40 stacks. This is a Web save-validation bound, not a
 * clamp in upstream code.
 */
export const ASCENSION_MAX_STACKS = 40
/** HallsBossLevel sets Statistics.highestAscent = 25 when the challenge begins. */
export const ASCENSION_START_HIGHEST_ASCENT = 25
/** Dungeon.bossLevel(int): 5, 10, 15, 20, 25. */
export const ASCENSION_BOSS_DEPTHS = [5, 10, 15, 20, 25] as const
/** AscensionChallenge.onLevelSwitch: `Statistics.highestAscent < 20` flee rule. */
export const ASCENSION_SHOPKEEPER_FLEE_BELOW = 20
/** AscensionChallenge.onLevelSwitch: Dungeon.level.spawnMob(12). */
export const ASCENSION_SPAWN_MOB_DISTANCE = 12
/** AscensionChallenge.onLevelSwitch: Buff.affect(hero, Healing.class).setHeal(hero.HT, 0, 20). */
export const ASCENSION_HEAL_FLAT_PER_TICK = 20
/** Actor.TICK / AscensionChallenge.act spends one tick. */
export const ASCENSION_TICK = 1
/** Buff.actPriority = BUFF_PRIO (-30). */
export const ASCENSION_ACT_PRIORITY = -30
/** AscensionChallenge { revivePersists = true; }. */
export const ASCENSION_REVIVE_PERSISTS = true
/** Restored from a fresh Buff instance; never stored (restoreFromBundle leaves false). */
export const ASCENSION_TRANSIENT_FIELDS = ['justAscended'] as const

/**
 * Bundle keys written by AscensionChallenge.storeInBundle/restoreFromBundle.
 * The component data below uses these exact upstream names.
 */
export const ASCENSION_SAVE_KEYS = {
  stacks: 'enemy_stacks',
  damageInc: 'damage_inc',
  stacksLowered: 'stacks_lowered',
} as const
/** Statistics.storeInBundle writes highestAscent under the key "maxAscent". */
export const ASCENSION_STATISTICS_SAVE_KEY = 'maxAscent'

export const ASCENSION_CODEC_VERSION = 1 as const
/** Versioned component types; register both with ValidationRegistry.validateComponent. */
export const ASCENSION_CODEC_IDS = {
  challenge: 'ascension:challenge',
  buffBlocker: 'ascension:buff-blocker',
} as const satisfies Record<string, ContentId>
export type AscensionCodecId = (typeof ASCENSION_CODEC_IDS)[keyof typeof ASCENSION_CODEC_IDS]

/** Actor.typeIds for the two buffs (components are ASCENSION_CODEC_IDS). */
export const ASCENSION_BUFF_TYPE_IDS = {
  challenge: 'buff:ascension-challenge',
  buffBlocker: 'buff:ascension-buff-blocker',
} as const satisfies Record<string, ContentId>

/**
 * Message keys from actors.properties / actors_zh.properties. `tone` maps
 * GLog.p/n/h to positive/negative/highlight respectively.
 */
export const ASCENSION_MESSAGE_KEYS = {
  name: 'actors.buffs.ascensionchallenge.name',
  desc: 'actors.buffs.ascensionchallenge.desc',
  descClear: 'actors.buffs.ascensionchallenge.desc_clear',
  descBeckon: 'actors.buffs.ascensionchallenge.desc_beckon',
  descHaste: 'actors.buffs.ascensionchallenge.desc_haste',
  descSlow: 'actors.buffs.ascensionchallenge.desc_slow',
  descDamage: 'actors.buffs.ascensionchallenge.desc_damage',
  beckon: 'actors.buffs.ascensionchallenge.beckon',
  haste: 'actors.buffs.ascensionchallenge.haste',
  slow: 'actors.buffs.ascensionchallenge.slow',
  damage: 'actors.buffs.ascensionchallenge.damage',
  weakenInfo: 'actors.buffs.ascensionchallenge.weaken_info',
  weakenInfoNoKills: 'actors.buffs.ascensionchallenge.weaken_info_no_kills',
  weaken: 'actors.buffs.ascensionchallenge.weaken',
  break: 'actors.buffs.ascensionchallenge.break',
  almost: 'actors.buffs.ascensionchallenge.almost',
  onKill: 'actors.buffs.ascensionchallenge.on_kill',
} as const

export type AscensionLogTone = 'positive' | 'negative' | 'highlight'

export interface AscensionLog {
  readonly tone: AscensionLogTone
  readonly messageKey: string
}

/** Buff instance fields. `stacks`/`damageInc` are Java floats (Math.fround). */
export interface AscensionChallengeState {
  readonly stacks: number
  readonly damageInc: number
  readonly stacksLowered: boolean
  /** Runtime-only flag; set by onLevelSwitch, consumed by saySwitch, never saved. */
  readonly justAscended: boolean
}

/** Current floor plus Statistics.highestAscent. */
export interface AscensionRunState {
  readonly depth: number
  readonly highestAscent: number
  readonly challenge: AscensionChallengeState | null
}

/**
 * A character target for statModifier/corruptResist/processEnemyKill.
 * `alignment` is intentionally not consulted by statModifier (upstream does not
 * consult it there). `id` is only needed when an effect must name the actor.
 */
export interface AscensionMobRef {
  readonly typeId: ContentId
  readonly id?: ActorId
  readonly buffBlocker?: boolean
  /** Present only for Ratmogrify.TransmogRat. Null means getOriginal() == null. */
  readonly transmogOriginal?: AscensionMobRef | null
  readonly alignment?: 'ally' | 'neutral' | 'enemy'
  readonly ai?: MobAiState
  readonly distance?: number
  readonly experience?: number
}

export interface AscensionEnemyRef extends AscensionMobRef {
  readonly id: ActorId
  readonly alignment: 'ally' | 'neutral' | 'enemy'
  readonly distance: number
}

export interface AscensionLevelMob extends AscensionMobRef {
  readonly id: ActorId
  /** Shopkeeper.flee covers Shopkeeper and ImpShopkeeper. */
  readonly isShopkeeper?: boolean
}

export interface AscensionDeathEffects {
  /** Badges.validateDeathFromFriendlyMagic(). */
  readonly validateDeathFromFriendlyMagic: true
  readonly log: AscensionLog
  /** Dungeon.fail(Amulet.class). */
  readonly failRun: { readonly cause: 'Amulet' }
}

export interface ResetHeroLockedDoorEffect {
  readonly type: 'reset-hero-locked-door'
  readonly cell: Cell
  readonly fromTerrain: number
  readonly toTerrain: number
  readonly via: 'Level.set'
  readonly removeTrap: true
  readonly updateCellFlags: true
}
export interface ResetMobEffect {
  readonly type: 'reset-mob'
  readonly mobId: ActorId
  /** Upstream only removes the mob from Dungeon.level.mobs; Mob.destroy is not called. */
  readonly removeFromLevelMobsWhenResetFalse: true
  readonly destroyWhenResetFalse: false
}
export interface SpawnMobEffect {
  readonly type: 'spawn-mob'
  readonly count: 1
  readonly distanceLimit: number
  readonly source: 'Level.spawnMob'
}
export interface SatisfyHungerEffect {
  readonly type: 'satisfy-hunger'
  readonly targetId: ActorId
  readonly energy: number
  readonly source: 'Hunger.satisfy'
}
export interface SetHealingEffect {
  readonly type: 'set-healing'
  readonly targetId: ActorId
  readonly amount: number
  readonly percentPerTick: 0
  readonly flatPerTick: number
  readonly applyVialEffect: false
  /** Healing.setHeal keeps the max of amount/percent/flat across sources. */
  readonly combine: 'max'
}
export interface FleeShopkeeperEffect {
  readonly type: 'flee-shopkeeper'
  readonly mobId: ActorId
  readonly destroy: true
  readonly removeLandmark: true
  /** Shopkeeper.destroy destroys size-1 FOR_SALE heaps and pops one item otherwise. */
  readonly clearForSaleHeaps: true
  readonly killSprite: true
  readonly logKey: string
}
export interface BeckonEffect {
  readonly type: 'beckon'
  readonly mobId: ActorId
  readonly cell: Cell
  readonly notice: true
  readonly stateIfNotHuntingOrFleeing: 'wandering'
}
export interface DamageEffect {
  readonly type: 'damage'
  readonly targetId: ActorId
  readonly amount: number
  readonly source: 'ascension-challenge'
}
export interface GhostHeroSayAppearedEffect {
  readonly type: 'ghost-hero-say-appeared'
  readonly actorIds: readonly ActorId[]
}
export type AscensionEffect =
  | ResetHeroLockedDoorEffect
  | ResetMobEffect
  | SpawnMobEffect
  | SatisfyHungerEffect
  | SetHealingEffect
  | FleeShopkeeperEffect
  | BeckonEffect
  | DamageEffect
  | GhostHeroSayAppearedEffect

export type AscensionResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: GameError }

export interface AscensionValidation {
  readonly ok: boolean
  readonly errors: readonly string[]
}

/* ------------------------------------------------------------------------- */
/* Modifier family table                                                    */
/* ------------------------------------------------------------------------- */

export interface AscensionMobFamilyDefinition {
  /** Java float literal from AscensionChallenge's static modifiers map. */
  readonly modifier: number
  /** Complete upstream subclass closure, expressed as stable ContentIds. */
  readonly memberTypeIds: readonly ContentId[]
}

export interface AscensionMobFamily extends AscensionMobFamilyDefinition {
  readonly family: string
  readonly modifier: number
}

/**
 * Family keys are the upstream base classes. Values are Java float literals
 * (converted with Math.fround at lookup time). Variants are the actual
 * subclasses in the pinned checkout, including rare variants and boss/quest
 * subclasses that inherit the same modifier through isAssignableFrom.
 */
export const ASCENSION_MOB_FAMILIES = {
  rat: {
    modifier: 10,
    memberTypeIds: [MOB_IDS.rat, MOB_IDS.albino],
  },
  snake: {
    modifier: 9,
    memberTypeIds: [MOB_IDS.snake],
  },
  gnoll: {
    modifier: 9,
    memberTypeIds: [MOB_IDS.gnoll, MOB_IDS.gnollExile],
  },
  swarm: {
    modifier: 8.5,
    memberTypeIds: [MOB_IDS.swarm],
  },
  crab: {
    modifier: 8,
    memberTypeIds: [MOB_IDS.crab, MOB_IDS.hermitCrab],
  },
  slime: {
    modifier: 8,
    memberTypeIds: [MOB_IDS.slime, MOB_IDS.causticSlime],
  },
  skeleton: {
    modifier: 5,
    memberTypeIds: [MOB_IDS.skeleton, MOB_IDS.necroSkeleton],
  },
  thief: {
    modifier: 5,
    memberTypeIds: [MOB_IDS.thief, MOB_IDS.bandit],
  },
  dm100: {
    modifier: 4.5,
    memberTypeIds: [MOB_IDS.dm100],
  },
  guard: {
    modifier: 4,
    memberTypeIds: [MOB_IDS.guard],
  },
  necromancer: {
    modifier: 4,
    memberTypeIds: [MOB_IDS.necromancer, MOB_IDS.spectralNecromancer],
  },
  bat: {
    modifier: 2.5,
    memberTypeIds: [MOB_IDS.bat],
  },
  brute: {
    modifier: 2.25,
    memberTypeIds: [MOB_IDS.brute, MOB_IDS.armoredBrute],
  },
  shaman: {
    modifier: 2.25,
    // 'mob:shaman' is the intermediate rotation id resolved to an inner class.
    memberTypeIds: ['mob:shaman' as ContentId, MOB_IDS.shamanRed, MOB_IDS.shamanBlue, MOB_IDS.shamanPurple],
  },
  spinner: {
    modifier: 2,
    memberTypeIds: [MOB_IDS.spinner],
  },
  dm200: {
    modifier: 2,
    memberTypeIds: [MOB_IDS.dm200, MOB_IDS.dm201],
  },
  ghoul: {
    modifier: 1.67,
    memberTypeIds: [MOB_IDS.ghoul],
  },
  elemental: {
    modifier: 1.67,
    // 'mob:elemental' is the intermediate rotation id resolved to an inner class.
    memberTypeIds: [
      'mob:elemental' as ContentId,
      MOB_IDS.fireElemental,
      MOB_IDS.frostElemental,
      MOB_IDS.shockElemental,
    ],
  },
  warlock: {
    modifier: 1.5,
    memberTypeIds: [MOB_IDS.warlock],
  },
  monk: {
    modifier: 1.5,
    memberTypeIds: [MOB_IDS.monk, MOB_IDS.senior],
  },
  golem: {
    modifier: 1.33,
    memberTypeIds: [MOB_IDS.golem],
  },
  // Not yet registered in content-ids, but the upstream class is a mapped base.
  ripperDemon: {
    modifier: 1.2,
    memberTypeIds: ['mob:ripper-demon' as ContentId],
  },
  succubus: {
    modifier: 1.2,
    memberTypeIds: [MOB_IDS.succubus],
  },
  eye: {
    modifier: 1.1,
    memberTypeIds: [MOB_IDS.eye],
  },
  scorpio: {
    modifier: 1.1,
    memberTypeIds: [MOB_IDS.scorpio, MOB_IDS.acidic],
  },
} as const satisfies Record<string, AscensionMobFamilyDefinition>

const f32 = (value: number): number => Math.fround(value)

const FAMILY_BY_ID = new Map<ContentId, AscensionMobFamily>()
for (const [family, definition] of Object.entries(ASCENSION_MOB_FAMILIES)) {
  for (const typeId of definition.memberTypeIds) {
    FAMILY_BY_ID.set(typeId, { ...definition, family, modifier: f32(definition.modifier) })
  }
}

/** Read-only flattened ContentId -> family lookup with Java-float modifiers. */
export const ASCENSION_MOB_FAMILY_BY_ID: ReadonlyMap<ContentId, AscensionMobFamily> = FAMILY_BY_ID

export function ascensionMobFamily(typeId: ContentId): AscensionMobFamily | null {
  return ASCENSION_MOB_FAMILY_BY_ID.get(typeId) ?? null
}

/** Returns the Java-float stat modifier, or 1 for an unlisted ContentId. */
export function ascensionMobModifier(typeId: ContentId): number {
  return ASCENSION_MOB_FAMILY_BY_ID.get(typeId)?.modifier ?? 1
}

/* ------------------------------------------------------------------------- */
/* Small value helpers                                                      */
/* ------------------------------------------------------------------------- */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isUInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const isPositiveInt = (value: unknown): value is number => isUInt(value) && value > 0
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'
const isF32 = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.fround(value) === value

function fail(code: GameError['code'], message: string, details: JsonObject = {}): { readonly ok: false; readonly error: GameError } {
  return { ok: false, error: { code, message, details } }
}

function invalid(message: string, rule: string): { readonly ok: false; readonly error: GameError } {
  return fail('invalid-save', message, { rule })
}

/** Hero.maxExp(lvl) = 5 + lvl * 5. */
export function heroMaxExp(level: number): number {
  return 5 + level * 5
}

/** Dungeon.bossLevel(int): depths 5, 10, 15, 20, 25. */
export function isBossLevel(depth: number): boolean {
  return (ASCENSION_BOSS_DEPTHS as readonly number[]).includes(depth)
}

export function createAscensionChallenge(overrides: Partial<AscensionChallengeState> = {}): AscensionChallengeState {
  return { stacks: 0, damageInc: 0, stacksLowered: false, justAscended: false, ...overrides }
}

/**
 * HallsBossLevel.activateTransition: `Buff.affect(hero, AscensionChallenge.class)`
 * then `Statistics.highestAscent = 25`. Caller still performs the transition.
 */
export function beginAscension(): { readonly challenge: AscensionChallengeState; readonly highestAscent: number } {
  return { challenge: createAscensionChallenge(), highestAscent: ASCENSION_START_HIGHEST_ASCENT }
}

/** One level of TransmogRat.getOriginal(); null means the original is gone. */
function resolveMob(mob: AscensionMobRef): AscensionMobRef | null {
  return mob.transmogOriginal === undefined ? mob : mob.transmogOriginal
}

/* ------------------------------------------------------------------------- */
/* Stat / corrupt-resist modifiers                                          */
/* ------------------------------------------------------------------------- */

/**
 * AscensionChallenge.statModifier(Char).
 * - inactive challenge -> 1
 * - TransmogRat proxies its original and then checks that original's blocker
 * - AscensionBuffBlocker -> 1 (the wrapper's own blocker is ignored, as upstream
 *   reassigns `ch` before checking)
 * - otherwise the family's Java float, or 1 for an unlisted ContentId
 */
export function ascensionStatModifier(active: boolean, mob: AscensionMobRef): number {
  if (!active) return 1
  const resolved = resolveMob(mob)
  if (resolved === null || resolved.buffBlocker) return 1
  return ascensionMobFamily(resolved.typeId)?.modifier ?? 1
}

/**
 * AscensionChallenge.AscensionCorruptResist(Mob).
 * RipperDemon -> 10, Ghoul -> 7, other boosted families -> max(13, EXP).
 * Blocker / inactive / non-family -> the mob's EXP (or the original's EXP for a
 * transmog). A null transmog original falls back to the outer EXP instead of
 * throwing the upstream NPE.
 */
export function ascensionCorruptResist(active: boolean, mob: AscensionMobRef): number {
  const outerExp = mob.experience ?? 0
  if (!active) return outerExp
  const resolved = resolveMob(mob)
  if (resolved === null) return outerExp
  const exp = resolved.experience ?? outerExp
  if (resolved.buffBlocker) return exp
  const family = ascensionMobFamily(resolved.typeId)
  if (family === null) return exp
  if (family.family === 'ripperDemon') return 10
  if (family.family === 'ghoul') return 7
  return Math.max(13, exp)
}

/* ------------------------------------------------------------------------- */
/* Stack-threshold behavior                                                */
/* ------------------------------------------------------------------------- */

export interface AscensionStackEffects {
  readonly beckon: boolean
  readonly enemyHaste: boolean
  readonly heroSlow: boolean
  readonly damage: boolean
}

/** Thresholds from beckonEnemies (2), enemySpeedModifier (4), modifyHeroSpeed (6), act (8). */
export function ascensionStackEffects(stacks: number): AscensionStackEffects {
  const stacksF = f32(stacks)
  return {
    beckon: stacksF >= 2,
    enemyHaste: stacksF >= 4,
    heroSlow: stacksF >= 6,
    damage: stacksF >= 8,
  }
}

/**
 * AscensionChallenge.enemySpeedModifier(Mob).
 * Only enemy alignment, only at 4+ stacks, and only when the mob is neither
 * HUNTING nor FLEEING. Sleeping/wandering/investigating/passive all qualify.
 * AscensionBuffBlocker does NOT affect this (upstream does not check it).
 */
export function ascensionEnemySpeedModifier(challenge: AscensionChallengeState | null, mob: AscensionMobRef): number {
  if (challenge === null) return 1
  if (mob.alignment !== 'enemy') return 1
  if (f32(challenge.stacks) < 4) return 1
  if (mob.ai === undefined || mob.ai === 'hunting' || mob.ai === 'fleeing') return 1
  return 2
}

/**
 * AscensionChallenge.modifyHeroSpeed(float): at 6+ stacks, half speed capped
 * at 1 (so any existing speed boost is negated). Java float arithmetic.
 */
export function ascensionModifyHeroSpeed(challenge: AscensionChallengeState | null, speed: number): number {
  if (challenge === null || f32(challenge.stacks) < 6) return speed
  return f32(Math.min(f32(speed / 2), 1))
}

/**
 * AscensionChallenge.beckonEnemies: at 2+ stacks every ENEMY farther than 8
 * cells is beckoned to the hero's cell. The engine then calls
 * Mob.beckon(cell): notice(), sets WANDERING unless HUNTING/FLEEING, target=cell.
 */
export function ascensionBeckonEnemies(
  challenge: AscensionChallengeState | null,
  heroPos: Cell,
  enemies: readonly AscensionEnemyRef[],
): readonly AscensionEffect[] {
  if (challenge === null || f32(challenge.stacks) < 2) return []
  const effects: AscensionEffect[] = []
  for (const enemy of enemies) {
    if (enemy.alignment !== 'enemy' || enemy.distance <= 8) continue
    effects.push({
      type: 'beckon',
      mobId: enemy.id,
      cell: heroPos,
      notice: true,
      stateIfNotHuntingOrFleeing: 'wandering',
    })
  }
  return effects
}

/* ------------------------------------------------------------------------- */
/* Enemy kills                                                             */
/* ------------------------------------------------------------------------- */

export interface AscensionKillResult {
  readonly challenge: AscensionChallengeState | null
  /** True if the kill passed challenge/transmog/blocker/family checks. */
  readonly counted: boolean
  /** Loose float stacks removed after the max(0) clamp (0, 0.5, or 1). */
  readonly stacksLost: number
  /** Effective XP passed to Hero.earnExp(..., AscensionChallenge.class). */
  readonly effectiveXp: number
  /** effectiveXp / Hero.maxExp(30), the on-exp-gain percentage, or 0. */
  readonly onGainExpPercent: number
  readonly logs: readonly AscensionLog[]
  /** Upstream calls BuffIndicator.refreshHero() after every counted kill. */
  readonly refreshBuffIndicator: boolean
}

const untouchedKill = (challenge: AscensionChallengeState | null): AscensionKillResult => ({
  challenge,
  counted: false,
  stacksLost: 0,
  effectiveXp: 0,
  onGainExpPercent: 0,
  logs: [],
  refreshBuffIndicator: false,
})

/**
 * AscensionChallenge.processEnemyKill(Char).
 * Ghoul/RipperDemon kills remove 0.5 stack, all other boosted families remove
 * 1. The first counted kill always marks stacksLowered and logs "weaken";
 * afterwards "weaken" is logged only below 8 stacks when the integer half
 * changes. At Hero.MAX_LEVEL the cleared stacks grant 10 effective XP each
 * (5 for a 0.5 kill) through Hero.earnExp(source=AscensionChallenge.class),
 * which does not change hero.exp but does run on-gain effects.
 */
export function ascensionProcessEnemyKill(
  challenge: AscensionChallengeState | null,
  enemy: AscensionMobRef,
  heroLevel: number,
): AscensionKillResult {
  if (challenge === null) return untouchedKill(null)

  const resolved = resolveMob(enemy)
  if (resolved === null) return untouchedKill(challenge)
  if (resolved.buffBlocker) return untouchedKill(challenge)
  const family = ascensionMobFamily(resolved.typeId)
  if (family === null) return untouchedKill(challenge)

  const oldStacks = challenge.stacks
  const cost = family.family === 'ghoul' || family.family === 'ripperDemon' ? 0.5 : 1
  const stacks = f32(Math.max(0, f32(oldStacks - cost)))
  const stackDelta = f32(oldStacks - stacks)
  const logs: AscensionLog[] = []

  let stacksLowered = challenge.stacksLowered
  if (!stacksLowered) {
    stacksLowered = true
    logs.push({ tone: 'positive', messageKey: ASCENSION_MESSAGE_KEYS.weaken })
  } else if (stacks < 8 && Math.trunc(f32(stacks / 2)) !== Math.trunc(f32(oldStacks / 2))) {
    logs.push({ tone: 'positive', messageKey: ASCENSION_MESSAGE_KEYS.weaken })
  }

  const effectiveXp = oldStacks > stacks && heroLevel === HERO_MAX_LEVEL
    ? Math.round(f32(10 * stackDelta))
    : 0
  const onGainExpPercent = effectiveXp > 0
    ? f32(effectiveXp / heroMaxExp(HERO_MAX_LEVEL))
    : 0

  return {
    challenge: { ...challenge, stacks, stacksLowered },
    counted: true,
    stacksLost: stackDelta,
    effectiveXp,
    onGainExpPercent,
    logs,
    refreshBuffIndicator: true,
  }
}

/**
 * Mob.destroy's ascension XP replacement: during ascent an enemy that would
 * grant 0 XP instead grants Math.round(10 * spawningWeight()) while hero.lvl is
 * below 30. This is real XP (not the effective-only XP above), and the caller
 * still applies Hero.earnExp(exp, enemyClass).
 *
 * spawningWeight() is a Java float; its values are not yet in content-mobs.ts
 * (Ghoul is 0.5, everything else 1 in this pinned checkout), so the caller must
 * pass it explicitly.
 */
export interface AscensionKillExperienceInput {
  readonly challengeActive: boolean
  readonly heroLevel: number
  /** Mob.EXP. */
  readonly enemyExperience: number
  /** Mob.maxLvl (not Hero.MAX_LEVEL). */
  readonly enemyMaxLevel: number
  /** Mob.spawningWeight(). */
  readonly spawningWeight: number
}

export function ascensionKillExperience(input: AscensionKillExperienceInput): number {
  const base = input.heroLevel <= input.enemyMaxLevel ? input.enemyExperience : 0
  if (input.challengeActive
      && base === 0
      && input.enemyMaxLevel > 0
      && input.enemyExperience > 0
      && input.heroLevel < HERO_MAX_LEVEL) {
    return Math.round(f32(10 * f32(input.spawningWeight)))
  }
  return base
}

/** AscensionChallenge.qualifiedForPacifist: challenge present and no counted kill. */
export function ascensionQualifiedForPacifist(challenge: AscensionChallengeState | null): boolean {
  return challenge !== null && !challenge.stacksLowered
}

/* ------------------------------------------------------------------------- */
/* Per-tick damage                                                         */
/* ------------------------------------------------------------------------- */

export interface AscensionTickInput {
  readonly challenge: AscensionChallengeState
  readonly depth: number
  readonly heroPos: Cell
  readonly target: { readonly id: ActorId; readonly isHero: boolean }
  readonly enemies: readonly AscensionEnemyRef[]
}

export interface AscensionTickResult {
  readonly challenge: AscensionChallengeState
  /** Beckon effects first, then the damage instruction, matching act() order. */
  readonly effects: readonly AscensionEffect[]
  /** Integer damage actually returned by (int)damageInc, 0 if not triggered. */
  readonly damage: number
  /**
   * If the hero dies from this damage the caller must apply all three effects.
   * Null when no damage was dealt or the buff's target is not the hero.
   */
  readonly deathEffects: AscensionDeathEffects | null
  readonly spentTime: number
}

/**
 * AscensionChallenge.act().
 *
 * At 8+ stacks on a non-boss floor:
 *   damageInc += (stacks - 4) / 4f;          // Java float
 *   if (damageInc >= 1) { target.damage((int)damageInc, this); damageInc -= (int)damageInc; }
 * Otherwise damageInc = 0. The cast truncates toward zero, so 1.9 deals 1 and
 * leaves 0.9. The target's shield/life-link/death processing stays in the
 * engine; this module returns the damage instruction and the exact lethal
 * side effects for the caller to apply if the hero dies.
 */
export function ascensionTick(input: AscensionTickInput): AscensionTickResult {
  const effects = [...ascensionBeckonEnemies(input.challenge, input.heroPos, input.enemies)]
  let damageInc = input.challenge.damageInc
  let damage = 0
  let deathEffects: AscensionDeathEffects | null = null

  if (input.challenge.stacks >= 8 && !isBossLevel(input.depth)) {
    damageInc = f32(damageInc + f32(f32(input.challenge.stacks - 4) / 4))
    if (damageInc >= 1) {
      damage = Math.trunc(damageInc)
      damageInc = f32(damageInc - damage)
      effects.push({
        type: 'damage',
        targetId: input.target.id,
        amount: damage,
        source: 'ascension-challenge',
      })
      if (input.target.isHero) {
        deathEffects = {
          validateDeathFromFriendlyMagic: true,
          log: { tone: 'negative', messageKey: ASCENSION_MESSAGE_KEYS.onKill },
          failRun: { cause: 'Amulet' },
        }
      }
    }
  } else {
    damageInc = 0
  }

  return {
    challenge: { ...input.challenge, damageInc },
    effects,
    damage,
    deathEffects,
    spentTime: ASCENSION_TICK,
  }
}

/* ------------------------------------------------------------------------- */
/* Floor transitions                                                       */
/* ------------------------------------------------------------------------- */

export interface AscensionLevelSwitchInput {
  readonly depth: number
  /** Current level map terrain row-major, used for HERO_LKD_DR cells. */
  readonly terrain: readonly number[]
  /** Dungeon.level.mobs in upstream iteration order. */
  readonly mobs: readonly AscensionLevelMob[]
  readonly hero: { readonly id: ActorId; readonly ht: number }
}

export interface AscensionLevelSwitchState {
  readonly challenge: AscensionChallengeState
  readonly highestAscent: number
}

export interface AscensionLevelSwitchResult {
  readonly challenge: AscensionChallengeState
  readonly highestAscent: number
  /** True only when depth < highestAscent (the first ascent through this floor). */
  readonly firstAscent: boolean
  readonly effects: readonly AscensionEffect[]
}

/**
 * AscensionChallenge.onLevelSwitch(), called from Dungeon.switchLevel after the
 * new level and hero position are installed.
 *
 * First ascent (depth < highestAscent):
 *   highestAscent = depth; justAscended = true
 *   boss floor: Hunger.satisfy(STARVING), Healing.setHeal(hero.HT, 0, 20)
 *   other floor: stacks += 2, all HERO_LKD_DR -> DOOR via Level.set,
 *                each mob.reset() (remove when false), spawnMob(12)
 * Then, for every ascent state below highestAscent 20, each shopkeeper flees.
 *
 * Effects are ordered exactly as upstream: doors, reset-mob per mob,
 * spawn-mob, then flee-shopkeeper per shopkeeper. State fields are returned
 * separately; the caller must persist them.
 */
export function ascensionOnLevelSwitch(
  state: AscensionLevelSwitchState,
  input: AscensionLevelSwitchInput,
): AscensionLevelSwitchResult {
  let challenge = state.challenge
  let highestAscent = state.highestAscent
  const effects: AscensionEffect[] = []
  let firstAscent = false

  if (input.depth < highestAscent) {
    firstAscent = true
    highestAscent = input.depth
    challenge = { ...challenge, justAscended: true }

    if (isBossLevel(input.depth)) {
      effects.push({
        type: 'satisfy-hunger',
        targetId: input.hero.id,
        energy: HUNGER_STARVING,
        source: 'Hunger.satisfy',
      })
      effects.push({
        type: 'set-healing',
        targetId: input.hero.id,
        amount: input.hero.ht,
        percentPerTick: 0,
        flatPerTick: ASCENSION_HEAL_FLAT_PER_TICK,
        applyVialEffect: false,
        combine: 'max',
      })
    } else {
      challenge = { ...challenge, stacks: f32(challenge.stacks + 2) }

      for (let cell = 0; cell < input.terrain.length; cell++) {
        if (input.terrain[cell] !== Terrain.HERO_LKD_DR) continue
        effects.push({
          type: 'reset-hero-locked-door',
          cell,
          fromTerrain: Terrain.HERO_LKD_DR,
          toTerrain: Terrain.DOOR,
          via: 'Level.set',
          removeTrap: true,
          updateCellFlags: true,
        })
      }

      for (const mob of input.mobs) {
        effects.push({
          type: 'reset-mob',
          mobId: mob.id,
          removeFromLevelMobsWhenResetFalse: true,
          destroyWhenResetFalse: false,
        })
      }

      effects.push({
        type: 'spawn-mob',
        count: 1,
        distanceLimit: ASCENSION_SPAWN_MOB_DISTANCE,
        source: 'Level.spawnMob',
      })
    }
  }

  if (highestAscent < ASCENSION_SHOPKEEPER_FLEE_BELOW) {
    for (const mob of input.mobs) {
      if (mob.typeId !== MOB_IDS.shopkeeper && mob.isShopkeeper !== true) continue
      effects.push({
        type: 'flee-shopkeeper',
        mobId: mob.id,
        destroy: true,
        removeLandmark: true,
        clearForSaleHeaps: true,
        killSprite: true,
        logKey: 'actors.mobs.shopkeeper.flee',
      })
    }
  }

  return { challenge, highestAscent, firstAscent, effects }
}

export interface AscensionSaySwitchInput {
  readonly depth: number
  /** All DriedRose.GhostHero actor ids; used only on a first boss ascent. */
  readonly ghostHeroIds?: readonly ActorId[]
}

export interface AscensionSaySwitchResult {
  readonly challenge: AscensionChallengeState
  readonly logs: readonly AscensionLog[]
  readonly effects: readonly AscensionEffect[]
}

/**
 * AscensionChallenge.saySwitch(), called by GameScene after a floor switch.
 * Consumes justAscended.
 *
 * Boss floor + justAscended: positive "break", then every GhostHero says its
 * ascension line. Non-boss floors log the highest active threshold (almost at
 * depth 1 wins over all thresholds), then the weaken hint. justAscended is
 * always cleared, matching upstream's final assignment.
 */
export function ascensionSaySwitch(
  challenge: AscensionChallengeState,
  input: AscensionSaySwitchInput,
): AscensionSaySwitchResult {
  const logs: AscensionLog[] = []
  const effects: AscensionEffect[] = []

  if (isBossLevel(input.depth)) {
    if (challenge.justAscended) {
      logs.push({ tone: 'positive', messageKey: ASCENSION_MESSAGE_KEYS.break })
      if (input.ghostHeroIds !== undefined && input.ghostHeroIds.length > 0) {
        effects.push({ type: 'ghost-hero-say-appeared', actorIds: [...input.ghostHeroIds] })
      }
    }
  } else {
    if (input.depth === 1) {
      logs.push({ tone: 'negative', messageKey: ASCENSION_MESSAGE_KEYS.almost })
    } else if (challenge.stacks >= 8) {
      logs.push({ tone: 'negative', messageKey: ASCENSION_MESSAGE_KEYS.damage })
    } else if (challenge.stacks >= 6) {
      logs.push({ tone: 'negative', messageKey: ASCENSION_MESSAGE_KEYS.slow })
    } else if (challenge.stacks >= 4) {
      logs.push({ tone: 'negative', messageKey: ASCENSION_MESSAGE_KEYS.haste })
    } else if (challenge.stacks >= 2) {
      logs.push({ tone: 'negative', messageKey: ASCENSION_MESSAGE_KEYS.beckon })
    }

    if (challenge.stacks > 4 && !challenge.stacksLowered) {
      logs.push({ tone: 'highlight', messageKey: ASCENSION_MESSAGE_KEYS.weakenInfoNoKills })
    } else if (challenge.stacks > 8) {
      logs.push({ tone: 'highlight', messageKey: ASCENSION_MESSAGE_KEYS.weakenInfo })
    }
  }

  return { challenge: { ...challenge, justAscended: false }, logs, effects }
}

/* ------------------------------------------------------------------------- */
/* Versioned save codec and validation                                     */
/* ------------------------------------------------------------------------- */

export interface AscensionChallengeData extends JsonObject {
  /** Web actor link; not an upstream field. */
  readonly targetId: number
  /** AscensionChallenge.STACKS */
  readonly enemy_stacks: number
  /** AscensionChallenge.DAMAGE */
  readonly damage_inc: number
  /** AscensionChallenge.STACKS_LOWERED */
  readonly stacks_lowered: boolean
}

export interface AscensionBuffBlockerData extends JsonObject {
  readonly targetId: number
}

function readChallengeData(component: ComponentState): AscensionChallengeData | null {
  if (component.typeId !== ASCENSION_CODEC_IDS.challenge) return null
  if (component.version !== ASCENSION_CODEC_VERSION || !isRecord(component.data)) return null
  const data = component.data
  if (!isPositiveInt(data.targetId)) return null
  if (!isF32(data.enemy_stacks) || data.enemy_stacks < 0 || data.enemy_stacks > ASCENSION_MAX_STACKS) return null
  if (!isF32(data.damage_inc) || data.damage_inc < 0 || data.damage_inc >= 1) return null
  if (!isBoolean(data.stacks_lowered)) return null
  return {
    targetId: data.targetId,
    enemy_stacks: data.enemy_stacks,
    damage_inc: data.damage_inc,
    stacks_lowered: data.stacks_lowered,
  }
}

/** Schema-only validator for ValidationRegistry.validateComponent. */
export function isAscensionComponent(component: ComponentState): boolean {
  if (component.typeId === ASCENSION_CODEC_IDS.challenge) return readChallengeData(component) !== null
  if (component.typeId === ASCENSION_CODEC_IDS.buffBlocker) {
    return component.version === ASCENSION_CODEC_VERSION
      && isRecord(component.data)
      && isPositiveInt(component.data.targetId)
  }
  return false
}

/** ComponentState carrying upstream save keys; justAscended is intentionally absent. */
export function ascensionComponents(targetId: ActorId, challenge: AscensionChallengeState): readonly ComponentState[] {
  return [{
    typeId: ASCENSION_CODEC_IDS.challenge,
    version: ASCENSION_CODEC_VERSION,
    data: {
      targetId,
      [ASCENSION_SAVE_KEYS.stacks]: challenge.stacks,
      [ASCENSION_SAVE_KEYS.damageInc]: challenge.damageInc,
      [ASCENSION_SAVE_KEYS.stacksLowered]: challenge.stacksLowered,
    },
  }]
}

/** Empty AscensionBuffBlocker attachment (upstream has no fields beyond Buff). */
export function ascensionBuffBlockerComponent(targetId: ActorId): ComponentState {
  return {
    typeId: ASCENSION_CODEC_IDS.buffBlocker,
    version: ASCENSION_CODEC_VERSION,
    data: { targetId },
  }
}

export function hasAscensionBuffBlocker(targetId: ActorId, components: readonly ComponentState[]): boolean {
  return components.some(component =>
    component.typeId === ASCENSION_CODEC_IDS.buffBlocker
    && component.version === ASCENSION_CODEC_VERSION
    && isRecord(component.data)
    && component.data.targetId === targetId)
}

/**
 * Reads the optional challenge component for one target. No component returns
 * null. Duplicate, malformed, wrong-version or wrong-target components are
 * invalid-save errors. Unrelated components are ignored.
 */
export function readAscensionChallenge(
  targetId: ActorId,
  components: readonly ComponentState[],
): AscensionResult<AscensionChallengeState | null> {
  if (!isPositiveInt(targetId)) return invalid('targetId must be a positive safe integer', 'targetId')
  const matches = components.filter(component => component.typeId === ASCENSION_CODEC_IDS.challenge)
  if (matches.length === 0) return { ok: true, value: null }
  if (matches.length > 1) return invalid('duplicate ascension challenge components', 'duplicate')
  const component = matches[0]
  if (component === undefined) return invalid('missing ascension challenge component', 'missing')
  const data = readChallengeData(component)
  if (data === null) return invalid('malformed ascension challenge component', 'component')
  if (data.targetId !== targetId) return invalid('ascension challenge target mismatch', 'targetId')
  return {
    ok: true,
    value: {
      stacks: data.enemy_stacks,
      damageInc: data.damage_inc,
      stacksLowered: data.stacks_lowered,
      justAscended: false,
    },
  }
}

export function validateAscensionState(state: AscensionChallengeState): AscensionValidation {
  const errors: string[] = []
  if (!isRecord(state)) return { ok: false, errors: ['state must be an object'] }
  if (!isF32(state.stacks) || state.stacks < 0 || state.stacks > ASCENSION_MAX_STACKS) {
    errors.push(`stacks must be a Java float in [0, ${ASCENSION_MAX_STACKS}]`)
  }
  if (!isF32(state.damageInc) || state.damageInc < 0 || state.damageInc >= 1) {
    errors.push('damageInc must be a Java float in [0, 1)')
  }
  if (typeof state.stacksLowered !== 'boolean') errors.push('stacksLowered must be a boolean')
  if (typeof state.justAscended !== 'boolean') errors.push('justAscended must be a boolean')
  return { ok: errors.length === 0, errors }
}

/**
 * Cross-checks the buff with Statistics.highestAscent. While the challenge is
 * active highestAscent has been initialised to 25 and can only decrease as the
 * hero first ascends. The hero may descend again afterwards, so the invariant
 * is depth >= highestAscent, not equality.
 */
export function validateAscensionRunState(state: AscensionRunState): AscensionValidation {
  const errors: string[] = []
  if (!isRecord(state)) return { ok: false, errors: ['run state must be an object'] }
  if (!isUInt(state.depth) || state.depth < 1 || state.depth > 25) {
    errors.push('depth must be an integer in [1, 25]')
  }
  if (!isUInt(state.highestAscent) || state.highestAscent > ASCENSION_START_HIGHEST_ASCENT) {
    errors.push('highestAscent must be an integer in [0, 25]')
  }
  if (state.challenge !== null) {
    errors.push(...validateAscensionState(state.challenge).errors)
    if (state.highestAscent < 1) errors.push('an active challenge requires highestAscent >= 1')
    if (isUInt(state.depth) && isUInt(state.highestAscent) && state.depth < state.highestAscent) {
      errors.push('depth cannot be below highestAscent while ascending')
    }
  }
  return { ok: errors.length === 0, errors }
}
