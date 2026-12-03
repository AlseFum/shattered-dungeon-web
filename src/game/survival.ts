/*
 *   actors/buffs/Hunger.java, actors/buffs/Regeneration.java,
 *   actors/buffs/LockedFloor.java, actors/buffs/ShieldBuff.java,
 *   items/BrokenSeal.java (WarriorShield), items/food/Food.java.
 *
 * This module is a pure rule/state layer. It does not mutate engine state, does not
 * read a wall clock, and does not decide content IDs for actors or items. Callers must
 * pass the logical scheduler time (`now`) and the authoritative target (hp/ht/shielding).
 * Unsupported talents, artifacts, trinkets, bounties and challenges return an explicit
 * `unimplemented` error; they are never approximated.
 */
import { chaliceRegenerationDelay } from './artifact-passives'
import { saltCubeHealthRegenMultiplier, saltCubeHungerGainMultiplier } from './trinkets'
import type { ActorId, ComponentState, ContentId, GameError, JsonObject } from './contracts'

/** Upstream Hunger.HUNGRY (Hunger.java L40). */
export const HUNGER_HUNGRY = 300
/** Upstream Hunger.STARVING (Hunger.java L41). */
export const HUNGER_STARVING = 450
/** Upstream Regeneration.REGENERATION_DELAY (Regeneration.java L44). */
export const REGENERATION_DELAY = 10
/** Upstream LockedFloor normal initial `left` (LockedFloor.java L33). */
export const LOCKED_FLOOR_TURNS = 50
/** Upstream LockedFloor Stronger Bosses initial `left` (LockedFloor.java L33). */
export const LOCKED_FLOOR_TURNS_STRONGER_BOSSES = 20
/** Upstream LockedFloor.addTime cap (LockedFloor.java L48-L51). */
export const LOCKED_FLOOR_MAX_TURNS = 50
/** Upstream BrokenSeal.WarriorShield.COOLDOWN_START (BrokenSeal.java L261). */
export const WARRIOR_SHIELD_COOLDOWN = 150
/** Upstream ShieldBuff default BUFF priority (Buff.java L42; Actor.java L52). */
export const BUFF_PRIORITY = -30
/** Upstream Regeneration.actPriority = HERO_PRIO - 1 (Regeneration.java L39; Actor.java L49). */
export const REGENERATION_PRIORITY = -1

/**
 * Same-time actor priorities. Regeneration (-1) acts after the hero (0) but before
 * ordinary buffs (-30), matching Regeneration.java L37-L39. Hunger, LockedFloor and
 * WarriorShield inherit Buff's -30. The Web scheduler must persist its own actorOrder
 * tie traversal; Java HashSet iteration is not a parity claim.
 */
export const SURVIVAL_PRIORITIES = {
  regeneration: REGENERATION_PRIORITY,
  hunger: BUFF_PRIORITY,
  lockedFloor: BUFF_PRIORITY,
  warriorShield: BUFF_PRIORITY,
} as const

export const SURVIVAL_CODEC_VERSION = 1 as const
export const SURVIVAL_CODEC_IDS = {
  hunger: 'survival:hunger',
  regeneration: 'survival:regeneration',
  lockedFloor: 'survival:locked-floor',
  warriorShield: 'survival:warrior-shield',
} as const satisfies Record<string, ContentId>
export type SurvivalCodecId = (typeof SURVIVAL_CODEC_IDS)[keyof typeof SURVIVAL_CODEC_IDS]
export type SurvivalBuffKind = keyof typeof SURVIVAL_CODEC_IDS

/** Upstream Hunger fields `level` and `partialDamage`, both Java float (Hunger.java L42-L45). */
export interface HungerData {
  readonly level: number
  readonly partialDamage: number
}
/** Upstream Regeneration field `partialRegen`, Java float (Regeneration.java L42). */
export interface RegenerationData {
  readonly partialRegen: number
}
/** Upstream LockedFloor field `left`, Java float (LockedFloor.java L31). */
export interface LockedFloorData {
  readonly left: number
}
/**
 * Upstream BrokenSeal.WarriorShield non-shield fields (BrokenSeal.java L257-L259).
 * The shield amount itself is part of CharState.shielding in the Web contract; this
 * module deliberately keeps one authoritative copy there instead of duplicating it.
 */
export interface WarriorShieldData {
  readonly cooldown: number
  readonly turnsSinceEnemies: number
  readonly initialShield: number
}

/**
 * The four survival attachments owned by the hero. `warriorShield` is null when the
 * warrior has no seal/armor chain, `lockedFloor` is null on an unlocked floor.
 */
export interface SurvivalState {
  readonly targetId: ActorId
  readonly hunger: HungerData
  readonly regeneration: RegenerationData
  readonly warriorShield: WarriorShieldData | null
  readonly lockedFloor: LockedFloorData | null
}

/** Explicit target snapshot. Shielding is the aggregate CharState.shielding value. */
export interface SurvivalTarget {
  readonly hp: number
  readonly ht: number
  readonly shielding: number
}

export interface SurvivalEvent {
  readonly at: number
  readonly type:
    | 'hunger-hungry'
    | 'hunger-starving'
    | 'hunger-damage'
    | 'regeneration-heal'
    | 'locked-floor-expired'
    | 'locked-floor-detach'
    | 'locked-floor-time'
    | 'warrior-shield-activate'
    | 'warrior-shield-absorb'
    | 'warrior-shield-decay'
    | 'warrior-shield-detach'
    | 'damage'
    | 'food-eaten'
  readonly targetId: ActorId
  readonly data: JsonObject
}

export type SurvivalResult<T extends object> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly error: GameError }

export interface SurvivalTickResult {
  readonly state: SurvivalState
  readonly target: SurvivalTarget
  readonly events: readonly SurvivalEvent[]
  /** The component must be removed from its host. */
  readonly detach: boolean
  /** Target is dead; the buff diactivates but the component is retained. */
  readonly inactive: boolean
  /** The upstream buff spent a tick without changing rule state (e.g. locked floor). */
  readonly skipped: boolean
}

export interface SurvivalValidation {
  readonly ok: boolean
  readonly errors: readonly string[]
}

export interface SurvivalCreationOptions {
  readonly targetId: ActorId
  readonly hunger?: Partial<HungerData>
  readonly regeneration?: Partial<RegenerationData>
  readonly warriorShield?: Partial<WarriorShieldData> | null
  readonly lockedFloor?: Partial<LockedFloorData> | null
  /** Stronger Bosses changes the initial LockedFloor left; the challenge is unsupported. */
  readonly strongerBosses?: boolean
}

export interface SurvivalTickBase {
  readonly target: SurvivalTarget
  /** Logical scheduler time of the buff's act; never wall-clock time. */
  readonly now: number
}

export interface HungerTickInput extends SurvivalTickBase {
  readonly levelLocked: boolean
  readonly intro?: boolean
  readonly wellFed?: boolean
  readonly challengeArena?: boolean
  /** Shadows changes hungerDelay by 1.5; buff not supported. */
  readonly shadows?: boolean
  /** Legacy unsupported flag; pass `saltCubeLevel` for the wired SaltCube path. */
  readonly saltCube?: boolean
  /** SaltCube.buffedLvl(): -1/absent means the trinket is not carried. */
  readonly saltCubeLevel?: number
}

export interface RegenerationTickInput extends SurvivalTickBase {
  readonly saltCube?: boolean
  /** SaltCube.buffedLvl(); -1/absent means not carried. */
  readonly saltCubeLevel?: number
  readonly chaoticCenser?: boolean
  /**
   * The equipped `ChaliceOfBlood.chaliceRegen` buff: item level, curse state and
   * the RingOfEnergy artifact charge multiplier (Regeneration.java L57-L78).
   * Absent/null means no chalice; MagicImmune suppresses the whole branch.
   */
  readonly chaliceOfBlood?: {
    readonly level: number
    readonly cursed: boolean
    readonly artifactChargeMultiplier?: number
  } | null
  readonly spiritFormChalice?: boolean
  readonly magicImmune?: boolean
}

export interface LockedFloorTickInput extends SurvivalTickBase {
  readonly levelLocked: boolean
}

export interface LockedFloorTimeInput extends SurvivalTickBase {
  readonly amount: number
}

export interface WarriorArmorContext {
  readonly tier: number
  readonly equipped: boolean
  readonly sealAffixed: boolean
  /** Talent.IRON_WILL points; only the explicit formula input, talent system unsupported. */
  readonly ironWillTalentPoints?: number
}

export interface WarriorShieldTickInput extends SurvivalTickBase {
  readonly armor: WarriorArmorContext | null
  readonly visibleEnemies: number
  readonly combo?: boolean
  /** Number of non-warrior shield buffs currently holding shield > 0. */
  readonly otherShieldSources?: number
  /** True while the HoldFast rest buff is active (requires a factor). */
  readonly holdFastActive?: boolean
  /** `HoldFast.buffDecayFactor`: 0.5/0.25/0 by talent point, else 1. */
  readonly holdFastDecayFactor?: number
}

export interface IncomingDamageInput extends SurvivalTickBase {
  readonly amount: number
  readonly source: 'hunger' | 'other'
  readonly armor: WarriorArmorContext | null
  /** Number of non-warrior shield buffs currently holding shield > 0. */
  readonly otherShieldSources?: number
  readonly provokedAngerTalent?: boolean
}

export interface DamageResult extends SurvivalTickResult {
  readonly absorbed: number
  readonly unabsorbed: number
  readonly activated: boolean
  readonly fatal: boolean
}

export interface EatInput extends SurvivalTickBase {
  /** Food.energy is a per-class Java float; Food base (ration) is Hunger.HUNGRY. */
  readonly energy?: number
  readonly noFoodChallenge?: boolean
  readonly cursedHorn?: boolean
  /** Any meal talent changes eating time and/or on-eaten effects; unsupported. */
  readonly mealTalents?: readonly string[]
}

export interface EatResult extends SurvivalTickResult {
  readonly actionTime: number
  readonly energy: number
}

const f32 = (value: number): number => Math.fround(value)
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isPositiveInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const isUInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const isF32 = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.fround(value) === value
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

function fail(code: GameError['code'], message: string, details: JsonObject = {}): { readonly ok: false; readonly error: GameError } {
  return { ok: false, error: { code, message, details } }
}

function unsupported(rule: string, source: string): { readonly ok: false; readonly error: GameError } {
  return fail('unimplemented', `${rule} is not implemented by the survival module`, { rule, source })
}

function stateFailure(state: SurvivalState): { readonly ok: false; readonly error: GameError } | null {
  const validation = validateSurvivalState(state)
  return validation.ok ? null : fail('invalid-save', validation.errors.join('; '), { rule: 'survival-state' })
}

function targetFailure(target: SurvivalTarget): { readonly ok: false; readonly error: GameError } | null {
  if (!isRecord(target)) return fail('invalid-target', 'Target must be an object', { rule: 'target' })
  if (!Number.isSafeInteger(target.hp) || target.hp < 0) return fail('invalid-target', 'Target hp must be a non-negative integer', { rule: 'target.hp' })
  if (!Number.isSafeInteger(target.ht) || target.ht <= 0) return fail('invalid-target', 'Target ht must be a positive integer', { rule: 'target.ht' })
  if (target.hp > target.ht) return fail('invalid-target', 'Target hp cannot exceed ht', { rule: 'target.hp' })
  if (!Number.isSafeInteger(target.shielding) || target.shielding < 0) return fail('invalid-target', 'Target shielding must be a non-negative integer', { rule: 'target.shielding' })
  return null
}

function nowFailure(now: number): { readonly ok: false; readonly error: GameError } | null {
  if (typeof now !== 'number' || !Number.isFinite(now) || now < 0) return fail('invalid-target', 'now must be a finite non-negative logical time', { rule: 'now' })
  return null
}

function readFlag(value: unknown, fallback = false): boolean | null {
  if (value === undefined) return fallback
  return typeof value === 'boolean' ? value : null
}

function readOptionalBoolean(value: unknown): boolean | null {
  if (value === undefined) return false
  return typeof value === 'boolean' ? value : null
}

interface ChaliceRegenParse {
  readonly ok: boolean
  readonly value: { readonly level: number; readonly cursed: boolean; readonly artifactChargeMultiplier: number } | null
}

/**
 * Parses `RegenerationTickInput.chaliceOfBlood`. Upstream reads the level and
 * curse state of the equipped `ChaliceOfBlood.chaliceRegen` buff
 * (Regeneration.java L60-L67); the Web caller passes that snapshot plus the
 * RingOfEnergy artifact charge multiplier.
 */
function readChaliceRegenInput(value: unknown): ChaliceRegenParse {
  if (value === undefined || value === null) return { ok: true, value: null }
  if (typeof value !== 'object' || Array.isArray(value)) return { ok: false, value: null }
  const record = value as Record<string, unknown>
  const level = record.level
  const cursed = record.cursed
  const multiplier = record.artifactChargeMultiplier === undefined ? 1 : record.artifactChargeMultiplier
  if (!isUInt(level) || level > 10) return { ok: false, value: null }
  if (!isBoolean(cursed)) return { ok: false, value: null }
  if (typeof multiplier !== 'number' || !Number.isFinite(multiplier) || multiplier <= 0) return { ok: false, value: null }
  return { ok: true, value: { level, cursed, artifactChargeMultiplier: multiplier } }
}

function readRequiredBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function event(at: number, type: SurvivalEvent['type'], targetId: ActorId, data: JsonObject = {}): SurvivalEvent {
  return { at, type, targetId, data }
}

interface MutableTarget { hp: number; ht: number; shielding: number }
function copyTarget(target: SurvivalTarget): MutableTarget {
  return { hp: target.hp, ht: target.ht, shielding: target.shielding }
}

function tickResult(
  state: SurvivalState,
  target: SurvivalTarget,
  events: readonly SurvivalEvent[],
  extra: Partial<Pick<SurvivalTickResult, 'detach' | 'inactive' | 'skipped'>> = {},
): SurvivalTickResult {
  return {
    state,
    target,
    events,
    detach: extra.detach ?? false,
    inactive: extra.inactive ?? false,
    skipped: extra.skipped ?? false,
  }
}

/** Schema-only validator for ValidationRegistry.validateComponent. */
export function isSurvivalComponent(component: ComponentState): boolean {
  if (!isRecord(component) || component.version !== SURVIVAL_CODEC_VERSION) return false
  if (!isRecord(component.data)) return false
  const data = component.data
  if (!isPositiveInt(data.targetId)) return false
  switch (component.typeId) {
    case SURVIVAL_CODEC_IDS.hunger:
      return isF32(data.level) && data.level >= 0 && data.level <= HUNGER_STARVING
        && isF32(data.partialDamage) && data.partialDamage >= 0 && data.partialDamage <= 1
    case SURVIVAL_CODEC_IDS.regeneration:
      return isF32(data.partialRegen) && data.partialRegen >= 0 && data.partialRegen < 1
    case SURVIVAL_CODEC_IDS.lockedFloor:
      return isF32(data.left)
    case SURVIVAL_CODEC_IDS.warriorShield: {
      const cooldown = data.cooldown
      return typeof cooldown === 'number' && Number.isSafeInteger(cooldown)
        && cooldown >= -WARRIOR_SHIELD_COOLDOWN && cooldown <= WARRIOR_SHIELD_COOLDOWN
        && isF32(data.turnsSinceEnemies) && data.turnsSinceEnemies >= 0
        && isUInt(data.initialShield)
    }
    default:
      return false
  }
}

function isSurvivalTypeId(typeId: string): typeId is SurvivalCodecId {
  return (Object.values(SURVIVAL_CODEC_IDS) as readonly string[]).includes(typeId)
}

export function validateSurvivalState(state: SurvivalState): SurvivalValidation {
  const errors: string[] = []
  if (!isRecord(state)) return { ok: false, errors: ['state must be an object'] }
  if (!isPositiveInt(state.targetId)) errors.push('targetId must be a positive safe integer')

  const hunger = state.hunger
  if (!isRecord(hunger)) {
    errors.push('hunger must be an object')
  } else {
    if (!isF32(hunger.level) || hunger.level < 0 || hunger.level > HUNGER_STARVING) errors.push('hunger.level must be a float in [0,450]')
    if (!isF32(hunger.partialDamage) || hunger.partialDamage < 0 || hunger.partialDamage > 1) errors.push('hunger.partialDamage must be a float in [0,1]')
  }

  const regeneration = state.regeneration
  if (!isRecord(regeneration)) {
    errors.push('regeneration must be an object')
  } else if (!isF32(regeneration.partialRegen) || regeneration.partialRegen < 0 || regeneration.partialRegen >= 1) {
    errors.push('regeneration.partialRegen must be a float in [0,1)')
  }

  if (state.warriorShield !== null) {
    const shield = state.warriorShield
    if (!isRecord(shield)) {
      errors.push('warriorShield must be an object or null')
    } else {
      if (!Number.isSafeInteger(shield.cooldown) || shield.cooldown < -WARRIOR_SHIELD_COOLDOWN || shield.cooldown > WARRIOR_SHIELD_COOLDOWN) {
        errors.push(`warriorShield.cooldown must be an integer in [-${WARRIOR_SHIELD_COOLDOWN},${WARRIOR_SHIELD_COOLDOWN}]`)
      }
      if (!isF32(shield.turnsSinceEnemies) || shield.turnsSinceEnemies < 0) errors.push('warriorShield.turnsSinceEnemies must be a non-negative float')
      if (!isUInt(shield.initialShield)) errors.push('warriorShield.initialShield must be a non-negative integer')
    }
  }

  if (state.lockedFloor !== null && !isRecord(state.lockedFloor)) errors.push('lockedFloor must be an object or null')
  if (isRecord(state.lockedFloor) && !isF32(state.lockedFloor.left)) errors.push('lockedFloor.left must be a float')

  return { ok: errors.length === 0, errors }
}

export function createSurvivalState(options: SurvivalCreationOptions): SurvivalResult<{ state: SurvivalState }> {
  if (!isRecord(options)) return fail('invalid-target', 'Creation options must be an object', { rule: 'survival.create' })
  if (!isPositiveInt(options.targetId)) return fail('invalid-target', 'targetId must be a positive safe integer', { rule: 'survival.create.targetId' })
  const strongerBosses = readFlag(options.strongerBosses)
  if (strongerBosses === null) return fail('invalid-target', 'strongerBosses must be a boolean', { rule: 'survival.create.strongerBosses' })

  const hunger = options.hunger ?? {}
  const regeneration = options.regeneration ?? {}
  let warriorShield: WarriorShieldData | null
  if (options.warriorShield === null) {
    warriorShield = null
  } else {
    const shield = options.warriorShield ?? {}
    warriorShield = {
      cooldown: shield.cooldown ?? 0,
      turnsSinceEnemies: shield.turnsSinceEnemies ?? 0,
      initialShield: shield.initialShield ?? 0,
    }
  }

  let lockedFloor: LockedFloorData | null = null
  if (options.lockedFloor !== undefined && options.lockedFloor !== null) {
    // LockedFloor.java L33: the field initializer is 20 under STRONGER_BOSSES,
    // 50 otherwise. The caller may still override the initial value.
    lockedFloor = { left: options.lockedFloor.left ?? (strongerBosses ? LOCKED_FLOOR_TURNS_STRONGER_BOSSES : LOCKED_FLOOR_TURNS) }
  }

  const state: SurvivalState = {
    targetId: options.targetId,
    hunger: {
      level: f32(hunger.level ?? 0),
      partialDamage: f32(hunger.partialDamage ?? 0),
    },
    regeneration: { partialRegen: f32(regeneration.partialRegen ?? 0) },
    warriorShield,
    lockedFloor,
  }
  const failure = stateFailure(state)
  return failure ?? { ok: true, state }
}

/** Attach-order-compatible serialization: Regeneration, Hunger, WarriorShield, LockedFloor. */
export function survivalComponents(state: SurvivalState): readonly ComponentState[] {
  const components: ComponentState[] = [
    {
      typeId: SURVIVAL_CODEC_IDS.regeneration,
      version: SURVIVAL_CODEC_VERSION,
      data: { targetId: state.targetId, partialRegen: state.regeneration.partialRegen },
    },
    {
      typeId: SURVIVAL_CODEC_IDS.hunger,
      version: SURVIVAL_CODEC_VERSION,
      data: {
        targetId: state.targetId,
        level: state.hunger.level,
        partialDamage: state.hunger.partialDamage,
      },
    },
  ]
  if (state.warriorShield) {
    components.push({
      typeId: SURVIVAL_CODEC_IDS.warriorShield,
      version: SURVIVAL_CODEC_VERSION,
      data: {
        targetId: state.targetId,
        cooldown: state.warriorShield.cooldown,
        turnsSinceEnemies: state.warriorShield.turnsSinceEnemies,
        initialShield: state.warriorShield.initialShield,
      },
    })
  }
  if (state.lockedFloor) {
    components.push({
      typeId: SURVIVAL_CODEC_IDS.lockedFloor,
      version: SURVIVAL_CODEC_VERSION,
      data: { targetId: state.targetId, left: state.lockedFloor.left },
    })
  }
  return components
}

/** Decode survival components from any host actor; unrelated components are ignored. */
export function readSurvivalState(targetId: ActorId, components: readonly ComponentState[]): SurvivalResult<{ state: SurvivalState }> {
  if (!isPositiveInt(targetId)) return fail('invalid-target', 'targetId must be a positive safe integer', { rule: 'survival.read.targetId' })
  if (!Array.isArray(components)) return fail('invalid-save', 'components must be an array', { rule: 'survival.read.components' })

  let hunger: HungerData | null = null
  let regeneration: RegenerationData | null = null
  let warriorShield: WarriorShieldData | null = null
  let lockedFloor: LockedFloorData | null = null
  const seen = new Set<string>()

  for (const raw of components) {
    if (!isRecord(raw)) continue
    const typeId = raw.typeId
    if (typeof typeId !== 'string' || !typeId.startsWith('survival:')) continue
    if (!isSurvivalTypeId(typeId)) {
      return fail('invalid-save', `Unknown survival codec ${typeId}`, { rule: 'survival.read.typeId', typeId })
    }
    const component = raw as unknown as ComponentState
    if (!isSurvivalComponent(component)) {
      return fail('invalid-save', `Invalid survival codec ${typeId}`, { rule: 'survival.read.codec', typeId })
    }
    if (seen.has(typeId)) {
      return fail('invalid-save', `Duplicate survival codec ${typeId}`, { rule: 'survival.read.duplicate', typeId })
    }
    seen.add(typeId)
    const data = component.data
    if (data.targetId !== targetId) {
      return fail('invalid-save', `Survival codec ${typeId} targets ${String(data.targetId)}, not ${targetId}`, {
        rule: 'survival.read.targetId',
        typeId,
      })
    }
    switch (typeId) {
      case SURVIVAL_CODEC_IDS.hunger:
        hunger = {
          level: data.level as number,
          partialDamage: data.partialDamage as number,
        }
        break
      case SURVIVAL_CODEC_IDS.regeneration:
        regeneration = { partialRegen: data.partialRegen as number }
        break
      case SURVIVAL_CODEC_IDS.warriorShield:
        warriorShield = {
          cooldown: data.cooldown as number,
          turnsSinceEnemies: data.turnsSinceEnemies as number,
          initialShield: data.initialShield as number,
        }
        break
      case SURVIVAL_CODEC_IDS.lockedFloor:
        lockedFloor = { left: data.left as number }
        break
    }
  }

  if (!hunger) return fail('invalid-save', 'Missing survival:hunger', { rule: 'survival.read.hunger' })
  if (!regeneration) return fail('invalid-save', 'Missing survival:regeneration', { rule: 'survival.read.regeneration' })
  const state: SurvivalState = { targetId, hunger, regeneration, warriorShield, lockedFloor }
  const failure = stateFailure(state)
  return failure ?? { ok: true, state }
}

export function hungerIsStarving(state: SurvivalState): boolean {
  return state.hunger.level >= HUNGER_STARVING
}

/** Regeneration.regenOn: a present LockedFloor with left < 1 disables regeneration. */
export function lockedFloorAllowsRegeneration(state: SurvivalState): boolean {
  return state.lockedFloor === null || state.lockedFloor.left >= 1
}

/**
 * Hunger.act (Hunger.java L63-L123).
 * Skip is evaluated before unsupported modifiers, matching upstream short-circuit.
 */
export function tickHunger(state: SurvivalState, input: HungerTickInput): SurvivalResult<SurvivalTickResult> {
  const invalidState = stateFailure(state)
  if (invalidState) return invalidState
  const invalidTarget = targetFailure(input.target)
  if (invalidTarget) return invalidTarget
  const invalidNow = nowFailure(input.now)
  if (invalidNow) return invalidNow

  const levelLocked = readRequiredBoolean(input.levelLocked)
  const intro = readFlag(input.intro)
  const wellFed = readFlag(input.wellFed)
  const challengeArena = readFlag(input.challengeArena)
  const shadows = readOptionalBoolean(input.shadows)
  const saltCube = readOptionalBoolean(input.saltCube)
  const saltCubeLevel = input.saltCubeLevel
  if (levelLocked === null) return fail('invalid-target', 'levelLocked must be a boolean', { rule: 'hunger.levelLocked' })
  if (intro === null || wellFed === null || challengeArena === null) return fail('invalid-target', 'Hunger skip flags must be booleans', { rule: 'hunger.skip' })
  if (shadows === null || saltCube === null) return fail('invalid-target', 'Hunger dependency flags must be booleans', { rule: 'hunger.dependencies' })
  if (saltCubeLevel !== undefined && (!Number.isSafeInteger(saltCubeLevel) || saltCubeLevel < -1)) {
    return fail('invalid-target', 'saltCubeLevel must be -1 or a non-negative integer', { rule: 'hunger.saltCube' })
  }

  const target = copyTarget(input.target)
  if (levelLocked || wellFed || intro || challengeArena) {
    return { ok: true, ...tickResult(state, target, [], { skipped: true }) }
  }
  if (shadows) return unsupported('Shadows hungerDelay multiplier', 'Hunger.java L90-L93')
  if (saltCube && saltCubeLevel === undefined) return unsupported('SaltCube hungerGainMultiplier', 'Hunger.java L93; SaltCube.java')

  if (target.hp <= 0) {
    return { ok: true, ...tickResult(state, target, [], { inactive: true }) }
  }

  const events: SurvivalEvent[] = []
  const level = f32(state.hunger.level)
  if (level >= HUNGER_STARVING) {
    const increment = f32(target.ht / 1000)
    let partialDamage = f32(f32(state.hunger.partialDamage) + increment)
    let damage = 0
    if (partialDamage > 1) {
      damage = Math.trunc(partialDamage)
      partialDamage = f32(partialDamage - damage)
    }
    if (damage > 0) {
      target.hp = Math.max(0, target.hp - damage)
      events.push(event(input.now, 'hunger-damage', state.targetId, { amount: damage, fatal: target.hp === 0 }))
    }
    const nextState: SurvivalState = {
      ...state,
      hunger: { level, partialDamage },
    }
    return { ok: true, ...tickResult(nextState, target, events) }
  }

  // Hunger.act: hungerDelay = 1 / SaltCube.hungerGainMultiplier(); level
  // increases by 1/hungerDelay, i.e. by the gain multiplier itself.
  const hungerGain = saltCubeLevel !== undefined && saltCubeLevel >= 0 ? saltCubeHungerGainMultiplier(saltCubeLevel) : 1
  let newLevel = f32(level + hungerGain)
  if (newLevel >= HUNGER_STARVING) {
    newLevel = HUNGER_STARVING
    target.hp = Math.max(0, target.hp - 1)
    events.push(event(input.now, 'hunger-starving', state.targetId, { level: newLevel }))
    events.push(event(input.now, 'hunger-damage', state.targetId, { amount: 1, fatal: target.hp === 0 }))
  } else if (newLevel >= HUNGER_HUNGRY && level < HUNGER_HUNGRY) {
    events.push(event(input.now, 'hunger-hungry', state.targetId, { level: newLevel }))
  }

  const nextState: SurvivalState = { ...state, hunger: { level: newLevel, partialDamage: state.hunger.partialDamage } }
  return { ok: true, ...tickResult(nextState, target, events) }
}

/**
 * Regeneration.act (Regeneration.java L47-L106).
 *
 * The Chalice of Blood branch is supported: an equipped chalice replaces the
 * flat 10-turn delay with `15` when cursed, or
 * `(10 - (1.33 + 0.667*level)) / artifactChargeMultiplier` when not
 * (Regeneration.java L69-L78). Spirit Form, Chaotic Censer and SaltCube remain
 * unimplemented. LockedFloor itself is supported because it gates regen via
 * regenOn().
 */
export function tickRegeneration(state: SurvivalState, input: RegenerationTickInput): SurvivalResult<SurvivalTickResult> {
  const invalidState = stateFailure(state)
  if (invalidState) return invalidState
  const invalidTarget = targetFailure(input.target)
  if (invalidTarget) return invalidTarget
  const invalidNow = nowFailure(input.now)
  if (invalidNow) return invalidNow

  const chaoticCenser = readOptionalBoolean(input.chaoticCenser)
  const spiritFormChalice = readOptionalBoolean(input.spiritFormChalice)
  const magicImmune = readOptionalBoolean(input.magicImmune)
  const saltCube = readOptionalBoolean(input.saltCube)
  const saltCubeLevel = input.saltCubeLevel
  if (chaoticCenser === null || spiritFormChalice === null || magicImmune === null || saltCube === null) {
    return fail('invalid-target', 'Regeneration dependency flags must be booleans', { rule: 'regeneration.dependencies' })
  }
  if (saltCubeLevel !== undefined && (!Number.isSafeInteger(saltCubeLevel) || saltCubeLevel < -1)) {
    return fail('invalid-target', 'saltCubeLevel must be -1 or a non-negative integer', { rule: 'regeneration.saltCube' })
  }
  const chaliceInput = readChaliceRegenInput(input.chaliceOfBlood)
  if (!chaliceInput.ok) {
    return fail('invalid-target', 'chaliceOfBlood must carry a level 0..10, a boolean cursed flag and a positive charge multiplier', { rule: 'regeneration.chalice' })
  }

  const target = copyTarget(input.target)
  if (target.hp <= 0) {
    return { ok: true, ...tickResult(state, target, [], { inactive: true }) }
  }
  if (chaoticCenser) return unsupported('ChaoticCenser gas tracker attachment', 'Regeneration.java L53-L56; ChaoticCenser.java')
  if (!magicImmune && spiritFormChalice) return unsupported('SpiritForm Chalice of Blood regeneration', 'Regeneration.java L65-L67; SpiritForm.java')
  if (saltCube && saltCubeLevel === undefined && state.lockedFloor === null) {
    return unsupported('SaltCube healthRegenMultiplier', 'Regeneration.java L80-L83; SaltCube.java')
  }

  const canRegenerate = lockedFloorAllowsRegeneration(state) && target.hp < target.ht && !hungerIsStarving(state)
  if (!canRegenerate) {
    return { ok: true, ...tickResult(state, target, [], { skipped: true }) }
  }

  // Regeneration.java L69-L78: the chalice predicate is evaluated before the
  // regen condition, but it only changes the delay; MagicImmune disables it.
  const chalice = magicImmune ? null : chaliceInput.value
  let delay = chalice === null
    ? REGENERATION_DELAY
    : chaliceRegenerationDelay(chalice.level, chalice.cursed, chalice.artifactChargeMultiplier)
  // Regeneration.java L80-L83: SaltCube divides the delay only while the
  // LockedFloor buff is absent ("salt cube is turned off while regen is disabled").
  if (saltCubeLevel !== undefined && saltCubeLevel >= 0 && state.lockedFloor === null) {
    delay = f32(delay / saltCubeHealthRegenMultiplier(saltCubeLevel))
  }
  let partialRegen = f32(f32(state.regeneration.partialRegen) + f32(1 / delay))
  const events: SurvivalEvent[] = []
  if (partialRegen >= 1) {
    const rolled = Math.trunc(partialRegen)
    partialRegen = f32(partialRegen - rolled)
    const previousHp = target.hp
    target.hp = Math.min(target.ht, target.hp + rolled)
    const healed = target.hp - previousHp
    events.push(event(input.now, 'regeneration-heal', state.targetId, {
      amount: healed,
      rolled,
      atCap: target.hp >= target.ht,
    }))
  }

  const nextState: SurvivalState = { ...state, regeneration: { partialRegen } }
  return { ok: true, ...tickResult(nextState, target, events) }
}

/**
 * LockedFloor.act (LockedFloor.java L35-L45).
 * A tick always decrements `left` when left >= 1, even on the tick that detaches because
 * the level became unlocked. Regen is off once left < 1, not merely when boxed.
 */
export function tickLockedFloor(state: SurvivalState, input: LockedFloorTickInput): SurvivalResult<SurvivalTickResult> {
  const invalidState = stateFailure(state)
  if (invalidState) return invalidState
  const invalidTarget = targetFailure(input.target)
  if (invalidTarget) return invalidTarget
  const invalidNow = nowFailure(input.now)
  if (invalidNow) return invalidNow
  const levelLocked = readRequiredBoolean(input.levelLocked)
  if (levelLocked === null) return fail('invalid-target', 'levelLocked must be a boolean', { rule: 'lockedFloor.levelLocked' })
  if (state.lockedFloor === null) return fail('invalid-save', 'No locked-floor component', { rule: 'lockedFloor.component' })

  const target = copyTarget(input.target)
  const previous = state.lockedFloor.left
  let left = previous
  if (left >= 1) left = f32(left - 1)
  const detach = !levelLocked
  const events: SurvivalEvent[] = []
  if (detach) {
    events.push(event(input.now, 'locked-floor-detach', state.targetId, { left }))
  } else if (previous >= 1 && left < 1) {
    events.push(event(input.now, 'locked-floor-expired', state.targetId, { left }))
  }
  const nextState: SurvivalState = { ...state, lockedFloor: { left } }
  return { ok: true, ...tickResult(nextState, target, events, { detach }) }
}

/** LockedFloor.addTime (LockedFloor.java L47-L51): add, then cap at 50; no lower floor. */
export function lockedFloorAddTime(state: SurvivalState, input: LockedFloorTimeInput): SurvivalResult<SurvivalTickResult> {
  return lockedFloorChangeTime(state, input, 1)
}

/** LockedFloor.removeTime (LockedFloor.java L53-L55): subtract without a floor. */
export function lockedFloorRemoveTime(state: SurvivalState, input: LockedFloorTimeInput): SurvivalResult<SurvivalTickResult> {
  return lockedFloorChangeTime(state, input, -1)
}

function lockedFloorChangeTime(state: SurvivalState, input: LockedFloorTimeInput, sign: 1 | -1): SurvivalResult<SurvivalTickResult> {
  const invalidState = stateFailure(state)
  if (invalidState) return invalidState
  const invalidTarget = targetFailure(input.target)
  if (invalidTarget) return invalidTarget
  const invalidNow = nowFailure(input.now)
  if (invalidNow) return invalidNow
  if (typeof input.amount !== 'number' || !Number.isFinite(input.amount)) return fail('invalid-target', 'amount must be a finite number', { rule: 'lockedFloor.amount' })
  if (state.lockedFloor === null) return fail('invalid-save', 'No locked-floor component', { rule: 'lockedFloor.component' })

  const delta = f32(input.amount)
  let left = f32(f32(state.lockedFloor.left) + f32(sign * delta))
  if (sign === 1) left = Math.min(left, LOCKED_FLOOR_MAX_TURNS)
  const nextState: SurvivalState = { ...state, lockedFloor: { left } }
  return {
    ok: true,
    ...tickResult(nextState, copyTarget(input.target), [
      event(input.now, 'locked-floor-time', state.targetId, { amount: sign * delta, left }),
    ]),
  }
}

/**
 * BrokenSeal.maxShield (BrokenSeal.java L95-L98): 3 + 2*armor.tier + IRON_WILL points.
 * Iron Will acquisition/tracking belongs to the talent system and is rejected here.
 */
export function warriorSealMaxShield(armor: WarriorArmorContext | null): SurvivalResult<{ maxShield: number }> {
  if (armor === null) return { ok: true, maxShield: 0 }
  if (!isRecord(armor)) return fail('invalid-target', 'armor must be an object or null', { rule: 'shield.armor' })
  if (!Number.isSafeInteger(armor.tier) || armor.tier < 1) return fail('invalid-target', 'armor.tier must be a positive integer', { rule: 'shield.armor.tier' })
  if (!isBoolean(armor.equipped) || !isBoolean(armor.sealAffixed)) return fail('invalid-target', 'armor equipped/sealAffixed must be booleans', { rule: 'shield.armor.flags' })
  if (armor.ironWillTalentPoints !== undefined) {
    if (!Number.isSafeInteger(armor.ironWillTalentPoints) || armor.ironWillTalentPoints < 0) {
      return fail('invalid-target', 'ironWillTalentPoints must be a non-negative integer', { rule: 'shield.armor.ironWill' })
    }
  }
  if (!armor.equipped || !armor.sealAffixed) return { ok: true, maxShield: 0 }
  return { ok: true, maxShield: 3 + 2 * armor.tier + (armor.ironWillTalentPoints ?? 0) }
}

/**
 * BrokenSeal.WarriorShield.act (BrokenSeal.java L317-L345).
 * Cooldown recovery uses Regeneration.regenOn(), i.e. LockedFloor left >= 1. Shield decay
 * after five turns without visible enemies is supported only for the base HoldFast factor 1.
 */
export function tickWarriorShield(state: SurvivalState, input: WarriorShieldTickInput): SurvivalResult<SurvivalTickResult> {
  const invalidState = stateFailure(state)
  if (invalidState) return invalidState
  const invalidTarget = targetFailure(input.target)
  if (invalidTarget) return invalidTarget
  const invalidNow = nowFailure(input.now)
  if (invalidNow) return invalidNow
  if (!Number.isSafeInteger(input.visibleEnemies) || input.visibleEnemies < 0) {
    return fail('invalid-target', 'visibleEnemies must be a non-negative integer', { rule: 'shield.visibleEnemies' })
  }
  const combo = readOptionalBoolean(input.combo)
  const holdFastActive = readOptionalBoolean(input.holdFastActive)
  if (combo === null || holdFastActive === null) {
    return fail('invalid-target', 'combo/holdFastActive must be booleans', { rule: 'shield.dependencies' })
  }
  const otherShieldSources = input.otherShieldSources ?? 0
  if (!Number.isSafeInteger(otherShieldSources) || otherShieldSources < 0) {
    return fail('invalid-target', 'otherShieldSources must be a non-negative integer', { rule: 'shield.otherShields' })
  }
  if (otherShieldSources > 0) return unsupported('Non-warrior ShieldBuff priority/absorption', 'ShieldBuff.java L109-L137')
  const holdFastDecayFactor = input.holdFastDecayFactor ?? 1
  if (!isF32(holdFastDecayFactor) || holdFastDecayFactor < 0 || holdFastDecayFactor > 1) {
    return fail('invalid-target', 'holdFastDecayFactor must be a float in [0,1]', { rule: 'shield.holdFast' })
  }
  if (state.warriorShield === null) return fail('invalid-save', 'No warrior-shield component', { rule: 'shield.component' })

  const maxShieldResult = warriorSealMaxShield(input.armor)
  if (!maxShieldResult.ok) return maxShieldResult
  const maxShield = maxShieldResult.maxShield
  const shield = state.warriorShield
  const target = copyTarget(input.target)
  const events: SurvivalEvent[] = []

  let cooldown = shield.cooldown
  if (cooldown > 0 && lockedFloorAllowsRegeneration(state)) cooldown--

  let turnsSinceEnemies = shield.turnsSinceEnemies
  let initialShield = shield.initialShield
  if (target.shielding > 0) {
    if (input.visibleEnemies === 0 && !combo) {
      if (initialShield <= 0) return fail('invalid-save', 'initialShield must be positive while shielding > 0', { rule: 'shield.initialShield' })
      turnsSinceEnemies = f32(turnsSinceEnemies + holdFastDecayFactor)
      if (turnsSinceEnemies >= 5) {
        if (cooldown > 0) {
          const percentLeft = f32(target.shielding / initialShield)
          cooldown = Math.max(0, Math.trunc(f32(cooldown - f32(WARRIOR_SHIELD_COOLDOWN * f32(percentLeft / 2)))))
        }
        const decayed = target.shielding
        target.shielding = 0
        turnsSinceEnemies = 0
        events.push(event(input.now, 'warrior-shield-decay', state.targetId, { amount: decayed, cooldown }))
      }
    } else {
      turnsSinceEnemies = 0
    }
  }

  if (target.shielding <= 0 && maxShield <= 0 && cooldown === 0) {
    events.push(event(input.now, 'warrior-shield-detach', state.targetId, {}))
  }
  const detach = target.shielding <= 0 && maxShield <= 0 && cooldown === 0
  const nextState: SurvivalState = {
    ...state,
    warriorShield: { cooldown, turnsSinceEnemies, initialShield },
  }
  return { ok: true, ...tickResult(nextState, target, events, { detach }) }
}

/**
 * Char.damage shield interaction (Char.java L957-L989; ShieldBuff.java L102-L137).
 * - Hunger-sourced damage bypasses every shield and never activates the seal.
 * - Activation is checked before absorption, using HP + current shielding - damage.
 * - WarriorShield has shieldUsePriority 2 and detachesAtZero false.
 * - Multiple shield buffs require priority resolution that this slice does not support.
 */
export function applyIncomingDamage(state: SurvivalState, input: IncomingDamageInput): SurvivalResult<DamageResult> {
  const invalidState = stateFailure(state)
  if (invalidState) return invalidState
  const invalidTarget = targetFailure(input.target)
  if (invalidTarget) return invalidTarget
  const invalidNow = nowFailure(input.now)
  if (invalidNow) return invalidNow
  if (!Number.isSafeInteger(input.amount) || input.amount < 0) return fail('invalid-target', 'Damage amount must be a non-negative integer', { rule: 'damage.amount' })
  if (input.source !== 'hunger' && input.source !== 'other') return fail('invalid-target', 'Damage source must be hunger or other', { rule: 'damage.source' })
  const otherShieldSources = input.otherShieldSources ?? 0
  if (!Number.isSafeInteger(otherShieldSources) || otherShieldSources < 0) {
    return fail('invalid-target', 'otherShieldSources must be a non-negative integer', { rule: 'damage.otherShields' })
  }
  const provokedAnger = readOptionalBoolean(input.provokedAngerTalent)
  if (provokedAnger === null) return fail('invalid-target', 'provokedAngerTalent must be a boolean', { rule: 'damage.provokedAnger' })

  const target = copyTarget(input.target)
  // Char.damage returns immediately when the target is already dead (Char.java L832).
  if (target.hp <= 0) {
    return {
      ok: true,
      ...tickResult(state, target, [], { inactive: true }),
      absorbed: 0,
      unabsorbed: 0,
      activated: false,
      fatal: true,
    }
  }
  const events: SurvivalEvent[] = []
  let absorbed = 0
  let activated = false
  let cooldown = state.warriorShield?.cooldown ?? 0
  let turnsSinceEnemies = state.warriorShield?.turnsSinceEnemies ?? 0
  let initialShield = state.warriorShield?.initialShield ?? 0

  if (input.source === 'other' && input.amount > 0) {
    if (otherShieldSources > 0) return unsupported('Non-warrior ShieldBuff priority/absorption', 'ShieldBuff.java L109-L137')
    if (provokedAnger) return unsupported('Talent.PROVOKED_ANGER shield-break trigger', 'ShieldBuff.java L124-L128; Talent.java L99')

    const seal = state.warriorShield
    if (seal !== null) {
      const hp = target.hp
      const halfHt = Math.trunc(target.ht / 2)
      const wouldReachHalf = hp <= halfHt || hp + target.shielding - input.amount <= halfHt
      if (wouldReachHalf && seal.cooldown <= 0) {
        const maxShieldResult = warriorSealMaxShield(input.armor)
        if (!maxShieldResult.ok) return maxShieldResult
        const maxShield = maxShieldResult.maxShield
        target.shielding += maxShield
        cooldown = Math.max(0, seal.cooldown + WARRIOR_SHIELD_COOLDOWN)
        turnsSinceEnemies = 0
        initialShield = maxShield
        activated = true
        events.push(event(input.now, 'warrior-shield-activate', state.targetId, { amount: maxShield, cooldown }))
      }
    }

    if (target.shielding >= input.amount) {
      absorbed = input.amount
      target.shielding -= input.amount
    } else {
      absorbed = target.shielding
      target.shielding = 0
    }
    if (absorbed > 0) events.push(event(input.now, 'warrior-shield-absorb', state.targetId, { amount: absorbed }))
  }

  const unabsorbed = input.source === 'hunger' ? input.amount : input.amount - absorbed
  target.hp = Math.max(0, target.hp - unabsorbed)
  events.push(event(input.now, input.source === 'hunger' ? 'hunger-damage' : 'damage', state.targetId, {
    amount: unabsorbed,
    absorbed,
    fatal: target.hp === 0,
  }))

  const nextState: SurvivalState = state.warriorShield === null
    ? state
    : { ...state, warriorShield: { cooldown, turnsSinceEnemies, initialShield } }
  return {
    ok: true,
    ...tickResult(nextState, target, events),
    absorbed,
    unabsorbed,
    activated,
    fatal: target.hp === 0,
  }
}

/**
 * Food.execute + Food.satisfy (Food.java L69-L126) for subclasses that do NOT override
 * satisfy()/eatingTime(): base ration is energy 300, eating time 3.0, no meal talent.
 * `noFoodChallenge` applies the upstream `foodVal /= 3f` (Food.java L114-L118);
 * a cursed Horn still has to be applied by the caller because this module keeps
 * the cursed-horn branch unimplemented. Callers must reject
 * Pasty/MysteryMeat/Berry/etc. until those overrides are ported. The caller owns
 * item detach, Catalog/Statistics/Badges and action spending.
 */
export function eatFood(state: SurvivalState, input: EatInput): SurvivalResult<EatResult> {
  const invalidState = stateFailure(state)
  if (invalidState) return invalidState
  const invalidTarget = targetFailure(input.target)
  if (invalidTarget) return invalidTarget
  const invalidNow = nowFailure(input.now)
  if (invalidNow) return invalidNow

  const noFoodChallenge = readOptionalBoolean(input.noFoodChallenge)
  const cursedHorn = readOptionalBoolean(input.cursedHorn)
  if (noFoodChallenge === null || cursedHorn === null) {
    return fail('invalid-target', 'noFoodChallenge/cursedHorn must be booleans', { rule: 'food.dependencies' })
  }
  if (cursedHorn) return unsupported('Cursed HornOfPlenty food value', 'Food.java L120-L124; HornOfPlenty.java')
  if (input.mealTalents !== undefined) {
    if (!Array.isArray(input.mealTalents)) return fail('invalid-target', 'mealTalents must be an array', { rule: 'food.mealTalents' })
    if (input.mealTalents.length > 0) return unsupported('Meal talent eating time/effects', 'Food.java L101-L112; Talent.java L587-L612')
  }
  const energyInput = input.energy ?? HUNGER_HUNGRY
  if (typeof energyInput !== 'number' || !Number.isFinite(energyInput) || energyInput < 0) {
    return fail('invalid-target', 'Food energy must be a finite non-negative number', { rule: 'food.energy' })
  }
  // Food.satisfy: `float foodVal = energy; if (NO_FOOD) foodVal /= 3f;`
  const baseEnergy = f32(energyInput)
  const energy = noFoodChallenge ? f32(baseEnergy / 3) : baseEnergy
  const target = copyTarget(input.target)
  const events: SurvivalEvent[] = []

  const oldLevel = f32(state.hunger.level)
  let level = f32(oldLevel - energy)
  let partialDamage = f32(state.hunger.partialDamage)

  if (level < 0) {
    level = 0
  } else if (level > HUNGER_STARVING) {
    const excess = f32(level - HUNGER_STARVING)
    level = HUNGER_STARVING
    partialDamage = f32(partialDamage + f32(excess * f32(target.ht / 1000)))
    if (partialDamage > 1) {
      const damage = Math.trunc(partialDamage)
      partialDamage = f32(partialDamage - damage)
      target.hp = Math.max(0, target.hp - damage)
      events.push(event(input.now, 'hunger-damage', state.targetId, { amount: damage, fatal: target.hp === 0 }))
    }
  }

  if (oldLevel < HUNGER_HUNGRY && level >= HUNGER_HUNGRY) {
    events.push(event(input.now, 'hunger-hungry', state.targetId, { level }))
  } else if (oldLevel < HUNGER_STARVING && level >= HUNGER_STARVING) {
    target.hp = Math.max(0, target.hp - 1)
    events.push(event(input.now, 'hunger-starving', state.targetId, { level }))
    events.push(event(input.now, 'hunger-damage', state.targetId, { amount: 1, fatal: target.hp === 0 }))
  }

  const nextState: SurvivalState = { ...state, hunger: { level, partialDamage } }
  const actionTime = 3
  events.push(event(input.now, 'food-eaten', state.targetId, { energy, actionTime }))
  return { ok: true, ...tickResult(nextState, target, events), actionTime, energy }
}
