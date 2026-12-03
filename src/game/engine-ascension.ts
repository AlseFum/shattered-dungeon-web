/*
 * AscensionChallenge — mutable engine adapter.
 *
 * `ascension.ts` is the pure upstream rule layer. This module is the only place
 * that turns its `AscensionEffect` values into authoritative WorldState changes.
 * It does not own DOM/canvas/UI state and never fakes an engine operation.
 *
 * ENGINE INTEGRATION CHECKLIST (small, deliberate)
 * ---------------------------------------------------------------------------
 * 1. Codec registration: install the content with `withAscensionCodecs(...)`,
 *    or add `ASCENSION_BUFF_CONTENT_IDS` to `contentIds` and
 *    `isAscensionComponent` to `validateComponent`. Without this a save that
 *    contains either buff actor is rejected as an unknown component.
 * 2. Start: HallsBossLevel.activateTransition (depth 25 entrance) calls
 *    `startAscension(ctx)`. It attaches `buff:ascension-challenge` and writes
 *    `Statistics.highestAscent = 25`.
 * 3. Floor switch: `Engine.changeFloor()` must have installed the new
 *    map/hero position AND rebuilt scheduler.actorOrder before calling
 *    `onAscensionLevelSwitch(ctx)` (current changeFloor does the rebuild before
 *    its enter event). Reset/spawn/shopkeeper callbacks are then required to
 *    keep w.mobs, map.mobIds and scheduler.actorOrder consistent. After the
 *    enter/scene step call `sayAscensionSwitch(ctx)`. `justAscended` is
 *    transient (WeakMap keyed by the live WorldState, never saved), matching
 *    Buff.restoreFromBundle.
 * 4. Tick: in `buffTurn`, route `buff:ascension-challenge` to
 *    `tickAscension(ctx)`. It spends exactly ASCENSION_TICK on the buff actor.
 *    `buff:ascension-buff-blocker` is created already diactivated
 *    (`time = Float.MAX_VALUE`), so it is never selected; no tick case needed.
 * 5. Kill: in `die()` after stats/aggro bookkeeping and before the XP block,
 *    call `processAscensionKill(ctx, mob.id)` and then use
 *    `ascensionKillExperienceFor(ctx, mob.id)` as the base XP. The effective
 *    max-level percentage/refresh flags are returned by the kill result and
 *    also forwarded through the optional context hooks.
 * 6. Stats: use `scaleAscensionMobOnFirstAdd` exactly once when a mob is first
 *    added; `ascensionMobStatModifier` for Char.attack/hit/damage and special
 *    procs; `ascensionMobSpeedModifier` for Mob.speed; `ascensionHeroSpeed`
 *    for Hero.speed; `ascensionMobCorruptResist` for WandOfCorruption.
 *    `ascensionPacifistQualified`/`ascensionThresholds` are read-only helpers.
 * 7. Ratmogrify: ally rats spawned by Ratforcements call
 *    `attachAscensionBuffBlocker(w, rat.id)` before they are added.
 *
 * CONTEXT CALLBACKS ARE REQUIRED, NOT NO-OPS
 * ---------------------------------------------------------------------------
 * The adapter verifies the cheap invariants it can see: a terrain callback
 * must actually write the terrain; a reset callback that keeps a mob must not
 * have removed it; a spawn callback that reports success must have created a
 * real mob on the current floor; the shopkeeper callback must remove the NPC.
 * `resetMob`/`spawnMob` are engine operations (Mob.reset, Level.spawnMob with
 * its real mob rotation/path distance); they are deliberately callbacks rather
 * than invented approximations. `setHealing` is also a callback because the
 * current engine healing tick is a simplification, not Healing.setHeal.
 *
 * CURRENT ENGINE STATE / REAL DEPENDENCIES (checked against this checkout)
 * ---------------------------------------------------------------------------
 * - engine.ts does not import ascension.ts yet; `registry()` only knows the
 *   builtin engine/survival codecs, so `withAscensionCodecs` is mandatory.
 * - Engine.setTerrain is private but already does the exact flag write; expose
 *   it through the context. This adapter removes `engine:traps` entries itself.
 * - engine-shop.ts has a private `shopkeeperFlee` with the real FOR_SALE heap
 *   clearing; expose/reuse it for `removeShopkeeper` (do not re-implement).
 * - There is no Level.spawnMob / Mob.reset equivalent in engine.ts. Porting
 *   Level.spawnMob needs createMobRotation/drawMobFromRotation, randomRespawnCell
 *   (30 tries, FOV/passable/occupant checks) and path distance >= 12. Mob.reset
 *   needs the per-subclass override table. These are real gaps; this module
 *   refuses to hide them behind a no-op.
 * - buffTurn's builtinCodecs() rejects the two ascension components. Add the
 *   challenge tick route; the blocker is created diactivated so it never acts.
 * - Healing.setHeal is NOT the current engine healing tick (that tick heals a
 *   percentage of `left`). Keep setHealing as a callback until the engine
 *   implements the max-combining left/percent/flat fields.
 * - Hero.earnExp's on-gain hooks are not ported; the kill result returns the
 *   effective percentage and calls the optional hook if the engine supplies it.
 */

import type {
  ActorId,
  ActorState,
  ComponentState,
  ContentId,
  JsonObject,
  MapState,
  MobState,
  Mutable,
  RunStatistics,
  WorldState,
} from './contracts'
import type { GameRandom } from './random'
import { spendTime } from './scheduler'
import { HUNGER_STARVING, SURVIVAL_CODEC_IDS } from './survival'
import { TerrainFlag, terrainFlags } from './terrain'
import { RuleError, requireRule } from './validation'
import * as rules from './ascension'

export {
  ASCENSION_BUFF_TYPE_IDS,
  ASCENSION_CODEC_IDS,
  ASCENSION_CODEC_VERSION,
  ASCENSION_SAVE_KEYS,
  ASCENSION_STATISTICS_SAVE_KEY,
  isAscensionComponent,
  validateAscensionRunState,
  validateAscensionState,
} from './ascension'

/** Actor typeIds that must be present in ValidationRegistry.contentIds. */
export const ASCENSION_BUFF_CONTENT_IDS: readonly ContentId[] = Object.freeze([
  rules.ASCENSION_BUFF_TYPE_IDS.challenge,
  rules.ASCENSION_BUFF_TYPE_IDS.buffBlocker,
])

/**
 * AscensionBuffBlocker's Buff.act() calls `diactivate()` -> `time =
 * Float.MAX_VALUE`, so it never acts again. Keep that exact value; it is a
 * Java float and passes the Web save float check.
 */
export const ASCENSION_DIACTIVATED_TIME = 3.4028234663852886e38

/** `DriedRose.GhostHero` is the only ascend-dialogue actor. */
export const ASCENSION_GHOST_HERO_TYPE_ID: ContentId = 'mob:rose-ghost'

/**
 * `AscensionChallenge.onLevelSwitch` below ascent 20 runs
 * `Shopkeeper.flee()` for every `m instanceof Shopkeeper`. `ImpShopkeeper`
 * extends `Shopkeeper` and inherits `flee()` unchanged, so the ported
 * `mob:imp-shopkeeper` belongs here as well.
 */
export const ASCENSION_SHOPKEEPER_TYPE_IDS: ReadonlySet<ContentId> = new Set(['mob:shopkeeper', 'mob:imp-shopkeeper'])

/**
 * Mob.spawningWeight() values that exist in the pinned port. All other ported
 * mobs inherit Mob.spawningWeight() == 1. Callers may override through the
 * context callback (e.g. for a newly ported override).
 */
export const ASCENSION_SPAWNING_WEIGHTS: Readonly<Record<string, number>> = Object.freeze({
  'mob:ghoul': 0.5,
  'mob:statue': 0,
  'mob:armored-statue': 0,
  'mob:necro-skeleton': 0,
  'mob:piranha': 0,
  'mob:mimic': 0,
  'mob:golden-mimic': 0,
  'mob:ebony-mimic': 0,
  'mob:crystal-mimic': 0,
  'mob:wraith': 0,
})

export function defaultAscensionSpawningWeight(mob: MobState): number {
  return ASCENSION_SPAWNING_WEIGHTS[mob.typeId] ?? 1
}

export interface AscensionCodecRegistry {
  readonly contentIds: ReadonlySet<string>
  readonly validateComponent: (component: ComponentState) => boolean
}

/**
 * Registration helper for `installBootstrapContent(withAscensionCodecs(...))`
 * or any other ValidationRegistry provider. The engine still owns when the
 * registry is installed; this function only adds the two codecs and actor ids.
 */
export function withAscensionCodecs<T extends AscensionCodecRegistry>(base: T): T {
  const contentIds = new Set<string>([...base.contentIds, ...ASCENSION_BUFF_CONTENT_IDS])
  return {
    ...base,
    contentIds,
    validateComponent: (component: ComponentState) => rules.isAscensionComponent(component) || base.validateComponent(component),
  } as T
}

export type AscensionDamageSource = 'ascension-challenge' | 'hunger'

/** A real damage application: shields, ankh revival and death stay engine-owned. */
export interface AscensionDamageOutcome {
  readonly killed: boolean
}

/** A real Level.spawnMob attempt. `spawned:false` is a legal upstream failure. */
export interface AscensionSpawnOutcome {
  readonly spawned: boolean
  readonly mobId: ActorId | null
}

export interface AscensionHealingInput {
  readonly targetId: ActorId
  readonly amount: number
  readonly percentPerTick: number
  readonly flatPerTick: number
  readonly applyVialEffect: boolean
  readonly combine: 'max'
}

export interface AscensionContext {
  readonly w: Mutable<WorldState>
  readonly random: GameRandom
  /** Engine Char.damage; must apply real HP/shield/ankh/death rules. */
  damage(targetId: ActorId, amount: number, source: AscensionDamageSource): AscensionDamageOutcome
  /**
   * Engine Mob.reset(). Must mirror every ported Mob subclass override (base
   * Mob returns false; e.g. Shopkeeper/Statue/Mimic/Piranha/Wraith differ).
   * Returns true to keep the mob, false so this adapter removes it from the
   * level without running Mob.destroy().
   */
  resetMob(mobId: ActorId): boolean
  /**
   * Engine Level.spawnMob(distanceLimit). Real dependencies: createMob()'s
   * cached/created mob rotation, randomRespawnCell (30 tries, not hero FOV,
   * passable, unoccupied), and PathFinder distance >= distanceLimit. Returns
   * spawned:false when upstream would fail; never a synthetic mob.
   */
  spawnMob(distanceLimit: number): AscensionSpawnOutcome
  /**
   * Engine Shopkeeper.flee/destroy: clear FOR_SALE heaps, remove the landmark
   * and sprite, drop the NPC (and Web buyback items) from the level. The
   * adapter logs `actors.mobs.shopkeeper.flee` after this returns.
   */
  removeShopkeeper(mobId: ActorId): void
  /**
   * Engine Level.set: write terrain and update passable/solid/water/pit for
   * the current map. The adapter removes the Level.set trap itself.
   */
  setTerrain(cell: number, terrain: number): void
  /**
   * Engine Healing.setHeal(amount, percentPerTick, flatPerTick, applyVialEffect):
   * combine with max(), not a second overlapping buff. This is a callback
   * because the current Web healing tick is a simplification, not Healing.act.
   */
  setHealing(input: AscensionHealingInput): void
  /** GLog.p/n/h equivalent; the engine owns log levels/event plumbing. */
  log(tone: rules.AscensionLogTone, messageKey: string, args?: JsonObject): void
  /** Badges.validateDeathFromFriendlyMagic(). */
  validateDeathFromFriendlyMagic(): void
  /** Dungeon.fail(Amulet.class). */
  failRun(cause: 'Amulet'): void
  /** DriedRose.GhostHero.sayAppeared() for one actor. */
  ghostHeroSayAppeared(actorId: ActorId): void
  /** Mob.spawningWeight(); use defaultAscensionSpawningWeight when unported overrides are absent. */
  spawningWeight(mob: MobState): number
  /** Hero.earnExp(percent, AscensionChallenge.class) on-gain hooks; no hero.exp change. */
  applyEffectiveExperience?(percent: number): void
  /** BuffIndicator.refreshHero(). */
  refreshBuffIndicator?(): void
}

export interface AscensionAttachment {
  readonly actor: Mutable<ActorState>
  readonly targetId: ActorId
  readonly state: rules.AscensionChallengeState
}

export interface AscensionEffectOutcome {
  readonly type: rules.AscensionEffect['type']
  readonly skipped?: true
  readonly resetKept?: boolean
  readonly damage?: AscensionDamageOutcome
  readonly spawn?: AscensionSpawnOutcome
}

/** `justAscended` is runtime-only, exactly like the Java field. */
const JUST_ASCENDED = new WeakMap<Mutable<WorldState>, boolean>()

function currentMap(w: Mutable<WorldState>): Mutable<MapState> {
  const map = w.levels.find(level => level.id === w.currentLevelId)
  requireRule(map, 'invalid-save', 'Ascension has no current level')
  return map as Mutable<MapState>
}

function requireStatistics(w: Mutable<WorldState>): Mutable<RunStatistics> {
  requireRule(w.statistics, 'invalid-save', 'Ascension requires Statistics.highestAscent')
  return w.statistics as Mutable<RunStatistics>
}

function findMob(w: Mutable<WorldState>, mobId: ActorId): Mutable<MobState> | undefined {
  return w.mobs.find(mob => mob.id === mobId) as Mutable<MobState> | undefined
}

function requireMob(w: Mutable<WorldState>, mobId: ActorId): Mutable<MobState> {
  const mob = findMob(w, mobId)
  requireRule(mob, 'invalid-target', `Actor ${mobId} is not a mob in this world`)
  return mob
}

function distanceToHero(w: Mutable<WorldState>, mob: MobState): number {
  if (mob.levelId !== w.currentLevelId) return 0
  const width = currentMap(w).width
  const hero = w.hero.pos
  return Math.max(
    Math.abs((mob.pos % width) - (hero % width)),
    Math.abs(Math.floor(mob.pos / width) - Math.floor(hero / width)),
  )
}

/** Active, well-formed challenge attachment, or null. Malformed saves throw. */
export function ascensionAttachment(w: Mutable<WorldState>): AscensionAttachment | null {
  const activeComponents = w.actors.filter(actor => actor.active).flatMap(actor => actor.components)
  const read = rules.readAscensionChallenge(w.hero.id, activeComponents)
  if (!read.ok) throw new RuleError(read.error.code, read.error.message)
  if (read.value === null) return null
  const actor = w.actors.find(entry =>
    entry.active
    && entry.typeId === rules.ASCENSION_BUFF_TYPE_IDS.challenge
    && entry.components.some(component => component.typeId === rules.ASCENSION_CODEC_IDS.challenge),
  )
  requireRule(actor, 'invalid-save', 'AscensionChallenge component is not attached to an actor')
  const component = actor.components.find(entry => entry.typeId === rules.ASCENSION_CODEC_IDS.challenge)
  requireRule(component, 'invalid-save', 'AscensionChallenge component is missing')
  const targetId = Number(component.data.targetId)
  requireRule(Number.isSafeInteger(targetId) && targetId > 0, 'invalid-save', 'AscensionChallenge targetId is invalid')
  return { actor, targetId, state: read.value }
}

/** Read-only convenience for snapshots/tests. */
export function readAscensionState(w: WorldState): rules.AscensionChallengeState | null {
  return ascensionAttachment(w as Mutable<WorldState>)?.state ?? null
}

/**
 * World-only projections for providers that cannot build a full
 * `AscensionContext` (bootstrap's combatProfile/actionDelay). They read the
 * authoritative save state and never mutate it.
 */
export function ascensionMobStatModifierFromWorld(w: WorldState, mob: MobState): number {
  if (readAscensionState(w) === null) return 1
  return rules.ascensionStatModifier(true, ascensionMobRef(w as Mutable<WorldState>, mob))
}

/** Mob.speed multiplier, applied to the 1/speed movement delay. */
export function ascensionMobSpeedModifierFromWorld(w: WorldState, mob: MobState): number {
  return rules.ascensionEnemySpeedModifier(readAscensionState(w), ascensionMobRef(w as Mutable<WorldState>, mob))
}

/** Hero.speed modifier (stacks >= 6 halves speed and caps it at 1). */
export function ascensionHeroSpeedFromWorld(w: WorldState, speed: number): number {
  return rules.ascensionModifyHeroSpeed(readAscensionState(w), speed)
}

/**
 * Hero movement delay from Hero.speed(): `spend(1 / speed())`. Applying the
 * ascension multiplier to a pre-ascension delay is exact because
 * `1 / min(speed/2, 1) = max(2 / speed, 1)`:
 * at 6+ stacks the delay is doubled, then capped at a minimum of one turn
 * (`speed <= 1` negates every speed boost instead of slowing further).
 */
export function ascensionHeroMoveDelayFromWorld(w: WorldState, delay: number): number {
  const challenge = readAscensionState(w)
  if (challenge === null || Math.fround(challenge.stacks) < 6) return delay
  return Math.fround(Math.max(Math.fround(delay * 2), 1))
}

export function writeAscensionChallenge(attachment: AscensionAttachment, state: rules.AscensionChallengeState): void {
  const validation = rules.validateAscensionState(state)
  if (!validation.ok) throw new RuleError('invalid-save', validation.errors.join('; '))
  const replacement = rules.ascensionComponents(attachment.targetId, state)[0]
  requireRule(replacement, 'invalid-save', 'AscensionChallenge component could not be encoded')
  attachment.actor.components = [
    ...attachment.actor.components.filter(component => component.typeId !== rules.ASCENSION_CODEC_IDS.challenge),
    replacement,
  ] as Mutable<ComponentState>[]
}

/** Replace the persisted challenge fields; the actor must already exist. */
export function setAscensionChallengeState(w: Mutable<WorldState>, state: rules.AscensionChallengeState): void {
  const attachment = ascensionAttachment(w)
  requireRule(attachment, 'invalid-save', 'No active AscensionChallenge')
  writeAscensionChallenge(attachment, state)
}

function createChallenge(w: Mutable<WorldState>): AscensionAttachment {
  const state = rules.createAscensionChallenge()
  const id = w.scheduler.nextActorId++
  const actor: Mutable<ActorState> = {
    id,
    typeId: rules.ASCENSION_BUFF_TYPE_IDS.challenge,
    kind: 'buff',
    levelId: w.hero.levelId,
    time: w.scheduler.now,
    priority: rules.ASCENSION_ACT_PRIORITY,
    active: true,
    components: [...rules.ascensionComponents(w.hero.id, state)] as Mutable<ComponentState>[],
  }
  w.actors.push(actor)
  w.hero.buffIds.push(id)
  w.scheduler.actorOrder.push(id)
  return { actor, targetId: w.hero.id, state }
}

/**
 * HallsBossLevel.activateTransition: `Buff.affect(hero, AscensionChallenge)`
 * then `Statistics.highestAscent = 25`. An existing challenge is not reset,
 * matching Buff.affect's "return existing instance" behavior.
 */
export function startAscension(ctx: AscensionContext): rules.AscensionChallengeState {
  const stats = requireStatistics(ctx.w)
  const attachment = ascensionAttachment(ctx.w) ?? createChallenge(ctx.w)
  stats.highestAscent = rules.ASCENSION_START_HIGHEST_ASCENT
  JUST_ASCENDED.delete(ctx.w)
  return attachment.state
}

/**
 * Read the mob fields used by the pure rules. TransmogRat has no stored
 * original stats in MobState; its original EXP is the copied EXP and the
 * blocker is copied onto the same actor id by Ratmogrify.ratmogrify().
 */
export function ascensionMobRef(w: Mutable<WorldState>, mob: MobState): rules.AscensionMobRef {
  const buffBlocker = hasAscensionBuffBlocker(w, mob.id)
  const base: rules.AscensionMobRef = {
    typeId: mob.typeId,
    id: mob.id,
    buffBlocker,
    alignment: mob.alignment,
    ai: mob.ai,
    distance: distanceToHero(w, mob),
    experience: mob.experience,
  }
  if (!mob.ratmogrifyOriginalTypeId) return base
  return {
    ...base,
    transmogOriginal: {
      typeId: mob.ratmogrifyOriginalTypeId,
      id: mob.id,
      buffBlocker,
      experience: mob.experience,
    },
  }
}

export function hasAscensionBuffBlocker(w: WorldState, mobId: ActorId): boolean {
  return rules.hasAscensionBuffBlocker(
    mobId,
    w.actors.filter(actor => actor.active).flatMap(actor => actor.components),
  )
}

/**
 * Ratmogrify.Ratforcements: the new ally rat gets AscensionBuffBlocker before
 * it is added. The marker is created diactivated so it is never ticked.
 */
export function attachAscensionBuffBlocker(w: Mutable<WorldState>, mobId: ActorId): Mutable<ActorState> {
  const mob = requireMob(w, mobId)
  const existing = w.actors.find(actor =>
    actor.active
    && actor.typeId === rules.ASCENSION_BUFF_TYPE_IDS.buffBlocker
    && actor.components.some(component =>
      component.typeId === rules.ASCENSION_CODEC_IDS.buffBlocker && Number(component.data.targetId) === mobId),
  )
  if (existing) return existing
  const id = w.scheduler.nextActorId++
  const actor: Mutable<ActorState> = {
    id,
    typeId: rules.ASCENSION_BUFF_TYPE_IDS.buffBlocker,
    kind: 'buff',
    levelId: mob.levelId,
    time: ASCENSION_DIACTIVATED_TIME,
    priority: rules.ASCENSION_ACT_PRIORITY,
    active: true,
    components: [rules.ascensionBuffBlockerComponent(mobId)] as Mutable<ComponentState>[],
  }
  w.actors.push(actor)
  mob.buffIds.push(id)
  w.scheduler.actorOrder.push(id)
  return actor
}

/** AscensionChallenge.statModifier for a real mob. */
export function ascensionMobStatModifier(ctx: AscensionContext, mob: MobState): number {
  return rules.ascensionStatModifier(ascensionAttachment(ctx.w) !== null, ascensionMobRef(ctx.w, mob))
}

/** Mob.onAdd first-add HP/HT scaling. Call exactly once per mob. */
export function scaleAscensionMobOnFirstAdd(ctx: AscensionContext, mob: Mutable<MobState>, firstAdded = true): void {
  if (!firstAdded || ascensionAttachment(ctx.w) === null) return
  const modifier = rules.ascensionStatModifier(true, ascensionMobRef(ctx.w, mob))
  if (modifier === 1) return
  requireRule(mob.ht > 0, 'invalid-save', 'Mob HT must be positive before ascension scaling')
  const percent = mob.hp / mob.ht
  mob.ht = Math.round(mob.ht * modifier)
  mob.hp = Math.round(mob.ht * percent)
}

/** Mob.speed multiplier; only enemy, non-hunting/non-fleeing mobs at 4+ stacks. */
export function ascensionMobSpeedModifier(ctx: AscensionContext, mob: MobState): number {
  return rules.ascensionEnemySpeedModifier(ascensionAttachment(ctx.w)?.state ?? null, ascensionMobRef(ctx.w, mob))
}

/** Hero.speed modifier; at 6+ stacks returns min(speed/2, 1). */
export function ascensionHeroSpeed(ctx: AscensionContext, speed: number): number {
  return rules.ascensionModifyHeroSpeed(ascensionAttachment(ctx.w)?.state ?? null, speed)
}

/** WandOfCorruption.AscensionCorruptResist for a real mob. */
export function ascensionMobCorruptResist(ctx: AscensionContext, mob: MobState): number {
  return rules.ascensionCorruptResist(ascensionAttachment(ctx.w) !== null, ascensionMobRef(ctx.w, mob))
}

export function ascensionPacifistQualified(ctx: AscensionContext): boolean {
  return rules.ascensionQualifiedForPacifist(ascensionAttachment(ctx.w)?.state ?? null)
}

export function ascensionThresholds(ctx: AscensionContext): rules.AscensionStackEffects {
  return rules.ascensionStackEffects(ascensionAttachment(ctx.w)?.state.stacks ?? 0)
}

export function ascensionKillExperienceFor(ctx: AscensionContext, mobId: ActorId): number {
  const mob = requireMob(ctx.w, mobId)
  return rules.ascensionKillExperience({
    challengeActive: ascensionAttachment(ctx.w) !== null,
    heroLevel: ctx.w.hero.level,
    enemyExperience: mob.experience,
    enemyMaxLevel: mob.maxLevel,
    spawningWeight: ctx.spawningWeight(mob),
  })
}

/** Remove a mob that Mob.reset() rejected, without running Mob.destroy(). */
function removeMobForReset(w: Mutable<WorldState>, mob: Mutable<MobState>): void {
  const map = w.levels.find(level => level.id === mob.levelId)
  const buffIds = new Set(mob.buffIds)
  mob.active = false
  mob.hp = 0
  w.mobs = w.mobs.filter(entry => entry.id !== mob.id)
  if (map) (map as Mutable<MapState>).mobIds = map.mobIds.filter(id => id !== mob.id)
  w.scheduler.actorOrder = w.scheduler.actorOrder.filter(id => id !== mob.id && !buffIds.has(id))
  w.actors = w.actors.filter(actor => !buffIds.has(actor.id))
  mob.buffIds = []
  if (w.scheduler.currentActorId === mob.id) w.scheduler.currentActorId = null
}

/** Level.set's trap removal; the terrain callback owns the flag maps. */
function removeTrapAt(map: Mutable<MapState>, cell: number): void {
  const component = map.components.find(entry => entry.typeId === 'engine:traps')
  if (!component || !Array.isArray(component.data.traps)) return
  const traps = component.data.traps as Mutable<JsonObject>[]
  const index = traps.findIndex(trap => Number(trap.cell) === cell)
  if (index >= 0) traps.splice(index, 1)
}

/**
 * Hunger.satisfy(energy): subtract, clamp to [0, STARVING], and reproduce the
 * excess-partial-damage branch for completeness. Ascension only uses 450.
 */
function satisfyHunger(ctx: AscensionContext, targetId: ActorId, energy: number): void {
  requireRule(targetId === ctx.w.hero.id, 'invalid-save', 'Ascension hunger satisfaction targets the hero')
  const actor = ctx.w.actors.find(entry =>
    entry.active && entry.components.some(component => component.typeId === SURVIVAL_CODEC_IDS.hunger))
  requireRule(actor, 'invalid-save', 'Missing survival:hunger actor')
  const component = actor.components.find(entry => entry.typeId === SURVIVAL_CODEC_IDS.hunger)
  requireRule(component, 'invalid-save', 'Missing survival:hunger component')
  const data = component.data as Mutable<JsonObject>
  const oldLevel = Number(data.level)
  let level = Math.fround(oldLevel - energy)
  let partialDamage = Number(data.partialDamage ?? 0)
  if (level < 0) {
    level = 0
  } else if (level > HUNGER_STARVING) {
    const excess = Math.fround(level - HUNGER_STARVING)
    level = HUNGER_STARVING
    partialDamage = Math.fround(partialDamage + Math.fround(excess * (ctx.w.hero.ht / 1000)))
    if (partialDamage > 1) {
      const damage = Math.trunc(partialDamage)
      partialDamage = Math.fround(partialDamage - damage)
      ctx.damage(targetId, damage, 'hunger')
    }
  }
  data.level = level
  data.partialDamage = partialDamage
}

function applyResetHeroLockedDoor(ctx: AscensionContext, effect: rules.ResetHeroLockedDoorEffect): AscensionEffectOutcome {
  const map = currentMap(ctx.w)
  if (map.terrain[effect.cell] !== effect.fromTerrain) return { type: effect.type, skipped: true }
  ctx.setTerrain(effect.cell, effect.toTerrain)
  const flags = terrainFlags(effect.toTerrain)
  requireRule(
    map.terrain[effect.cell] === effect.toTerrain
      && map.passable[effect.cell] === ((flags & TerrainFlag.PASSABLE) !== 0)
      && map.solid[effect.cell] === ((flags & TerrainFlag.SOLID) !== 0)
      && map.water[effect.cell] === ((flags & TerrainFlag.LIQUID) !== 0)
      && map.pit[effect.cell] === ((flags & TerrainFlag.PIT) !== 0),
    'unimplemented',
    'setTerrain callback did not write terrain and flags',
  )
  if (effect.removeTrap) removeTrapAt(map, effect.cell)
  return { type: effect.type }
}

function applyResetMob(ctx: AscensionContext, effect: rules.ResetMobEffect): AscensionEffectOutcome {
  const mob = findMob(ctx.w, effect.mobId)
  if (!mob || !mob.active || mob.hp <= 0) return { type: effect.type, skipped: true }
  const kept = ctx.resetMob(mob.id)
  if (kept) {
    const map = currentMap(ctx.w)
    requireRule(findMob(ctx.w, effect.mobId)?.active === true, 'unimplemented', 'resetMob returned true but removed the mob')
    requireRule(map.mobIds.includes(mob.id) && ctx.w.scheduler.actorOrder.includes(mob.id), 'unimplemented', 'resetMob returned true but broke the level/scheduler links')
  } else {
    removeMobForReset(ctx.w, mob)
  }
  return { type: effect.type, resetKept: kept }
}

function applySpawnMob(ctx: AscensionContext, effect: rules.SpawnMobEffect): AscensionEffectOutcome {
  let last: AscensionSpawnOutcome = { spawned: false, mobId: null }
  for (let index = 0; index < effect.count; index++) {
    last = ctx.spawnMob(effect.distanceLimit)
    if (!last.spawned) continue
    requireRule(last.mobId !== null, 'unimplemented', 'spawnMob reported success without a mob id')
    const mob = findMob(ctx.w, last.mobId!)
    const map = currentMap(ctx.w)
    requireRule(
      !!mob && mob.active && mob.hp > 0 && mob.levelId === map.id
        && map.mobIds.includes(mob.id) && ctx.w.scheduler.actorOrder.includes(mob.id),
      'unimplemented',
      'spawnMob reported success but no real mob was added to the floor/scheduler',
    )
  }
  return { type: effect.type, spawn: last }
}

function applySetHealing(ctx: AscensionContext, effect: rules.SetHealingEffect): AscensionEffectOutcome {
  requireRule(effect.targetId === ctx.w.hero.id, 'invalid-save', 'Ascension healing targets the hero')
  ctx.setHealing({
    targetId: effect.targetId,
    amount: effect.amount,
    percentPerTick: effect.percentPerTick,
    flatPerTick: effect.flatPerTick,
    applyVialEffect: effect.applyVialEffect,
    combine: effect.combine,
  })
  return { type: effect.type }
}

function applyFleeShopkeeper(ctx: AscensionContext, effect: rules.FleeShopkeeperEffect): AscensionEffectOutcome {
  const mob = findMob(ctx.w, effect.mobId)
  if (!mob || !mob.active || mob.hp <= 0) return { type: effect.type, skipped: true }
  ctx.removeShopkeeper(mob.id)
  const map = currentMap(ctx.w)
  requireRule(
    !ctx.w.mobs.some(entry => entry.id === effect.mobId)
      && !(map as Mutable<MapState>).mobIds.includes(effect.mobId)
      && !ctx.w.scheduler.actorOrder.includes(effect.mobId),
    'unimplemented',
    'removeShopkeeper callback did not remove the shopkeeper from the level',
  )
  ctx.log('negative', effect.logKey)
  return { type: effect.type }
}

function applyBeckon(ctx: AscensionContext, effect: rules.BeckonEffect): AscensionEffectOutcome {
  const mob = findMob(ctx.w, effect.mobId)
  if (!mob || !mob.active || mob.hp <= 0) return { type: effect.type, skipped: true }
  // Mob.notice() only flashes the sprite; no AI state is written there.
  mob.target = effect.cell
  if (mob.ai !== 'hunting' && mob.ai !== 'fleeing') mob.ai = effect.stateIfNotHuntingOrFleeing
  return { type: effect.type }
}

function applyDamage(ctx: AscensionContext, effect: rules.DamageEffect): AscensionEffectOutcome {
  const targetExists = effect.targetId === ctx.w.hero.id || ctx.w.mobs.some(mob => mob.id === effect.targetId)
  requireRule(targetExists, 'invalid-save', `Ascension damage target ${effect.targetId} is missing`)
  const outcome = ctx.damage(effect.targetId, effect.amount, effect.source)
  return { type: effect.type, damage: outcome }
}

function applyGhostHero(ctx: AscensionContext, effect: rules.GhostHeroSayAppearedEffect): AscensionEffectOutcome {
  for (const actorId of effect.actorIds) ctx.ghostHeroSayAppeared(actorId)
  return { type: effect.type }
}

/** Exhaustive AscensionEffect -> WorldState application. */
export function applyAscensionEffect(ctx: AscensionContext, effect: rules.AscensionEffect): AscensionEffectOutcome {
  switch (effect.type) {
    case 'reset-hero-locked-door': return applyResetHeroLockedDoor(ctx, effect)
    case 'reset-mob': return applyResetMob(ctx, effect)
    case 'spawn-mob': return applySpawnMob(ctx, effect)
    case 'satisfy-hunger':
      satisfyHunger(ctx, effect.targetId, effect.energy)
      return { type: effect.type }
    case 'set-healing': return applySetHealing(ctx, effect)
    case 'flee-shopkeeper': return applyFleeShopkeeper(ctx, effect)
    case 'beckon': return applyBeckon(ctx, effect)
    case 'damage': return applyDamage(ctx, effect)
    case 'ghost-hero-say-appeared': return applyGhostHero(ctx, effect)
    default: return assertNever(effect)
  }
}

function assertNever(value: never): never {
  throw new RuleError('unimplemented', `Unhandled AscensionEffect: ${JSON.stringify(value)}`)
}

/**
 * AscensionChallenge.onLevelSwitch(), after the new level and hero position are
 * installed. Effects are applied strictly in pure-rule order.
 */
export function onAscensionLevelSwitch(ctx: AscensionContext): rules.AscensionLevelSwitchResult | null {
  const attachment = ascensionAttachment(ctx.w)
  if (!attachment) return null
  const stats = requireStatistics(ctx.w)
  const map = currentMap(ctx.w)
  const mobs: rules.AscensionLevelMob[] = ctx.w.mobs
    .filter(mob => mob.levelId === map.id && mob.active && mob.hp > 0)
    .map(mob => ({
      ...ascensionMobRef(ctx.w, mob),
      id: mob.id,
      isShopkeeper: ASCENSION_SHOPKEEPER_TYPE_IDS.has(mob.typeId),
    }))
  const result = rules.ascensionOnLevelSwitch(
    { challenge: attachment.state, highestAscent: Number(stats.highestAscent ?? 0) },
    {
      depth: map.depth,
      terrain: map.terrain,
      mobs,
      hero: { id: ctx.w.hero.id, ht: ctx.w.hero.ht },
    },
  )
  // Upstream writes depth/justAscended/stacks before the effect bodies; do the
  // same so callbacks observe the same world state.
  writeAscensionChallenge(attachment, result.challenge)
  stats.highestAscent = result.highestAscent
  if (result.challenge.justAscended) JUST_ASCENDED.set(ctx.w, true)
  for (const effect of result.effects) applyAscensionEffect(ctx, effect)
  return result
}

/** AscensionChallenge.saySwitch(), after GameScene enter / level transition UI. */
export function sayAscensionSwitch(ctx: AscensionContext): rules.AscensionSaySwitchResult | null {
  const attachment = ascensionAttachment(ctx.w)
  if (!attachment) return null
  const map = currentMap(ctx.w)
  const ghostHeroIds = ctx.w.mobs
    .filter(mob => mob.active && mob.hp > 0 && mob.typeId === ASCENSION_GHOST_HERO_TYPE_ID)
    .map(mob => mob.id)
  const state = { ...attachment.state, justAscended: JUST_ASCENDED.get(ctx.w) === true }
  const result = rules.ascensionSaySwitch(state, { depth: map.depth, ghostHeroIds })
  for (const log of result.logs) ctx.log(log.tone, log.messageKey)
  for (const effect of result.effects) applyAscensionEffect(ctx, effect)
  writeAscensionChallenge(attachment, result.challenge)
  JUST_ASCENDED.delete(ctx.w)
  return result
}

/**
 * AscensionChallenge.act(): beckon first, then the 8+ stack damage. The buff
 * spends ASCENSION_TICK after damage/death effects, matching upstream.
 */
export function tickAscension(ctx: AscensionContext): rules.AscensionTickResult | null {
  const attachment = ascensionAttachment(ctx.w)
  if (!attachment) return null
  const map = currentMap(ctx.w)
  const target = attachment.targetId === ctx.w.hero.id
    ? ctx.w.hero
    : findMob(ctx.w, attachment.targetId)
  requireRule(target, 'invalid-save', 'AscensionChallenge target is missing')
  const enemies: rules.AscensionEnemyRef[] = ctx.w.mobs
    .filter(mob => mob.levelId === map.id && mob.active && mob.hp > 0)
    .map(mob => ({
      ...ascensionMobRef(ctx.w, mob),
      id: mob.id,
      alignment: mob.alignment,
      distance: distanceToHero(ctx.w, mob),
    }))
  const result = rules.ascensionTick({
    challenge: attachment.state,
    depth: map.depth,
    heroPos: ctx.w.hero.pos,
    target: { id: attachment.targetId, isHero: attachment.targetId === ctx.w.hero.id },
    enemies,
  })
  let killed = false
  for (const effect of result.effects) {
    const outcome = applyAscensionEffect(ctx, effect)
    if (outcome.damage?.killed) killed = true
  }
  writeAscensionChallenge(attachment, result.challenge)
  attachment.actor.time = spendTime(attachment.actor.time, result.spentTime)
  if (killed && result.deathEffects && attachment.targetId === ctx.w.hero.id) {
    ctx.validateDeathFromFriendlyMagic()
    ctx.log(result.deathEffects.log.tone, result.deathEffects.log.messageKey)
    ctx.failRun(result.deathEffects.failRun.cause)
  }
  return result
}

/**
 * AscensionChallenge.processEnemyKill(). Call from Mob.destroy after the kill
 * statistics and before XP. It updates the persisted stack fields, logs, and
 * forwards the max-level effective-XP percentage and indicator refresh.
 */
export function processAscensionKill(ctx: AscensionContext, mobId: ActorId): rules.AscensionKillResult | null {
  const attachment = ascensionAttachment(ctx.w)
  if (!attachment) return null
  const mob = requireMob(ctx.w, mobId)
  const result = rules.ascensionProcessEnemyKill(attachment.state, ascensionMobRef(ctx.w, mob), ctx.w.hero.level)
  if (result.challenge) writeAscensionChallenge(attachment, result.challenge)
  for (const log of result.logs) ctx.log(log.tone, log.messageKey)
  if (result.effectiveXp > 0) ctx.applyEffectiveExperience?.(result.onGainExpPercent)
  if (result.refreshBuffIndicator) ctx.refreshBuffIndicator?.()
  return result
}
