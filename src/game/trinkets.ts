/*
 * Trinkets — pure rules/state layer for the pinned upstream trinket batch.
 *
 * Pinned source:
 *   items/trinkets/Trinket.java              (base class, PlaceHolder, UpgradeTrinket recipe)
 *   items/trinkets/TrinketCatalyst.java      (catalyst recipe, four options, reward flow)
 *   items/trinkets/RatSkull.java
 *   items/trinkets/ParchmentScrap.java
 *   items/trinkets/PetrifiedSeed.java
 *   items/trinkets/ExoticCrystals.java
 *   items/trinkets/MossyClump.java
 *   items/trinkets/DimensionalSundial.java
 *   items/trinkets/ThirteenLeafClover.java
 *   items/trinkets/TrapMechanism.java
 *   items/trinkets/MimicTooth.java
 *   items/trinkets/WondrousResin.java
 *   items/trinkets/EyeOfNewt.java
 *   items/trinkets/SaltCube.java
 *   items/trinkets/VialOfBlood.java
 *   items/trinkets/ShardOfOblivion.java
 *   items/trinkets/ChaoticCenser.java
 *   items/trinkets/FerretTuft.java
 *   items/trinkets/CrackedSpyglass.java
 *
 * The directory has 19 Java files. That is 17 concrete Trinket subclasses plus
 * TrinketCatalyst and Trinket.PlaceHolder, which is how TRINKET_ENTRIES reaches
 * 19 stable entries. TrinketCatalyst.RandomTrinket is dead code in this pinned
 * commit (nothing ever inserts it into rolledTrinkets); it is represented only
 * by the `'random'` catalyst option so a legacy save can still be restored.
 *
 * Scope:
 *   - Stable ids, upstream class order, Generator.Category.TRINKET metadata.
 *   - Every per-level formula and every global/level-generation hook the pinned
 *     classes read, with explicit inputs for the owning systems.
 *   - Save fields and the feeling queues that upstream stores on MossyClump /
 *     TrapMechanism, plus TrinketCatalyst.rolledTrinkets.
 *   - Explicit RNG-order helpers for the hooks where draw order matters.
 *
 * Deliberate Web inputs (not substitutions):
 *   - The engine may not read a wall clock. DimensionalSundial takes an
 *     explicit `hourOfDay` plus the transient `warned` flag instead of a
 *     Calendar. The upstream warning flag is static and is not saved.
 *   - Challenges are an explicit mask argument. No challenge state is added to
 *     WorldState by this module.
 *   - ChaoticCenser iterates Java HashMaps of Class/Integer keys, whose order
 *     is JVM-identity-dependent. Gas and candidate-cell order are explicit
 *     caller inputs; the formula, weights and RNG *counts* are preserved.
 *   - Generator category decks are owned by item-generator.ts. This module
 *     exposes the TRINKET deck/order and callback-based helpers; it does not
 *     create a second deck or register content.
 *
 * This module does not import Vue, the DOM, rendering, engine state, content
 * registries or wall-clock APIs. It never mutates a caller-owned world.
 */

import type { ContentId, ItemState } from './contracts'
import type { RandomLong } from './random'

export const TRINKETS_SCHEMA = 'shattered-dungeon-web/trinkets' as const
export const TRINKETS_VERSION = 1 as const

/** Trinkets are capped at +3 by Trinket.UpgradeTrinket.testIngredients. */
export const TRINKET_MAX_LEVEL = 3 as const
/** Trinket.trinketLevel() returns -1 when the trinket is absent. */
export const TRINKET_ABSENT_LEVEL = -1 as const
/** Trinket.energyVal(). */
export const TRINKET_ENERGY_VALUE = 5 as const

/* -------------------------------------------------------------------------- */
/* Stable ids, names and source manifest                                      */
/* -------------------------------------------------------------------------- */

export const TRINKET_IDS = {
  ratSkull: 'item:rat-skull',
  parchmentScrap: 'item:parchment-scrap',
  petrifiedSeed: 'item:petrified-seed',
  exoticCrystals: 'item:exotic-crystals',
  mossyClump: 'item:mossy-clump',
  dimensionalSundial: 'item:dimensional-sundial',
  thirteenLeafClover: 'item:thirteen-leaf-clover',
  trapMechanism: 'item:trap-mechanism',
  mimicTooth: 'item:mimic-tooth',
  wondrousResin: 'item:wondrous-resin',
  eyeOfNewt: 'item:eye-of-newt',
  saltCube: 'item:salt-cube',
  vialOfBlood: 'item:vial-of-blood',
  shardOfOblivion: 'item:shard-of-oblivion',
  chaoticCenser: 'item:chaotic-censer',
  ferretTuft: 'item:ferret-tuft',
  crackedSpyglass: 'item:cracked-spyglass',
} as const satisfies Record<string, ContentId>

export type TrinketId = (typeof TRINKET_IDS)[keyof typeof TRINKET_IDS]

export const TRINKET_CATALYST_ID = 'item:trinket-catalyst' as const
export const TRINKET_PLACEHOLDER_ID = 'item:trinket-placeholder' as const

export type TrinketEntryId = TrinketId | typeof TRINKET_CATALYST_ID | typeof TRINKET_PLACEHOLDER_ID
export type TrinketEntryKind = 'trinket' | 'catalyst' | 'placeholder'

export interface TrinketEntry {
  readonly id: TrinketEntryId
  readonly upstreamClass: string
  readonly name: string
  readonly nameKey: string
  readonly kind: TrinketEntryKind
  readonly sourceFile: string
}

/**
 * Upstream file/class manifest. The first 17 entries match
 * Generator.Category.TRINKET.classes order exactly; the last two are the
 * catalyst and the Trinket.PlaceHolder nested class.
 */
export const TRINKET_ENTRIES: readonly TrinketEntry[] = Object.freeze([
  Object.freeze({ id: TRINKET_IDS.ratSkull, upstreamClass: 'RatSkull', name: 'rat skull', nameKey: 'items.trinkets.ratskull.name', kind: 'trinket', sourceFile: 'items/trinkets/RatSkull.java' }),
  Object.freeze({ id: TRINKET_IDS.parchmentScrap, upstreamClass: 'ParchmentScrap', name: 'parchment scrap', nameKey: 'items.trinkets.parchmentscrap.name', kind: 'trinket', sourceFile: 'items/trinkets/ParchmentScrap.java' }),
  Object.freeze({ id: TRINKET_IDS.petrifiedSeed, upstreamClass: 'PetrifiedSeed', name: 'petrified seed', nameKey: 'items.trinkets.petrifiedseed.name', kind: 'trinket', sourceFile: 'items/trinkets/PetrifiedSeed.java' }),
  Object.freeze({ id: TRINKET_IDS.exoticCrystals, upstreamClass: 'ExoticCrystals', name: 'exotic crystals', nameKey: 'items.trinkets.exoticcrystals.name', kind: 'trinket', sourceFile: 'items/trinkets/ExoticCrystals.java' }),
  Object.freeze({ id: TRINKET_IDS.mossyClump, upstreamClass: 'MossyClump', name: 'mossy clump', nameKey: 'items.trinkets.mossyclump.name', kind: 'trinket', sourceFile: 'items/trinkets/MossyClump.java' }),
  Object.freeze({ id: TRINKET_IDS.dimensionalSundial, upstreamClass: 'DimensionalSundial', name: 'dimensional sundial', nameKey: 'items.trinkets.dimensionalsundial.name', kind: 'trinket', sourceFile: 'items/trinkets/DimensionalSundial.java' }),
  Object.freeze({ id: TRINKET_IDS.thirteenLeafClover, upstreamClass: 'ThirteenLeafClover', name: 'thirteen leaf clover', nameKey: 'items.trinkets.thirteenleafclover.name', kind: 'trinket', sourceFile: 'items/trinkets/ThirteenLeafClover.java' }),
  Object.freeze({ id: TRINKET_IDS.trapMechanism, upstreamClass: 'TrapMechanism', name: 'trap mechanism', nameKey: 'items.trinkets.trapmechanism.name', kind: 'trinket', sourceFile: 'items/trinkets/TrapMechanism.java' }),
  Object.freeze({ id: TRINKET_IDS.mimicTooth, upstreamClass: 'MimicTooth', name: 'mimic tooth', nameKey: 'items.trinkets.mimictooth.name', kind: 'trinket', sourceFile: 'items/trinkets/MimicTooth.java' }),
  Object.freeze({ id: TRINKET_IDS.wondrousResin, upstreamClass: 'WondrousResin', name: 'wondrous resin', nameKey: 'items.trinkets.wondrousresin.name', kind: 'trinket', sourceFile: 'items/trinkets/WondrousResin.java' }),
  Object.freeze({ id: TRINKET_IDS.eyeOfNewt, upstreamClass: 'EyeOfNewt', name: 'eye of newt', nameKey: 'items.trinkets.eyeofnewt.name', kind: 'trinket', sourceFile: 'items/trinkets/EyeOfNewt.java' }),
  Object.freeze({ id: TRINKET_IDS.saltCube, upstreamClass: 'SaltCube', name: 'salt cube', nameKey: 'items.trinkets.saltcube.name', kind: 'trinket', sourceFile: 'items/trinkets/SaltCube.java' }),
  Object.freeze({ id: TRINKET_IDS.vialOfBlood, upstreamClass: 'VialOfBlood', name: 'vial of blood', nameKey: 'items.trinkets.vialofblood.name', kind: 'trinket', sourceFile: 'items/trinkets/VialOfBlood.java' }),
  Object.freeze({ id: TRINKET_IDS.shardOfOblivion, upstreamClass: 'ShardOfOblivion', name: 'shard of oblivion', nameKey: 'items.trinkets.shardofoblivion.name', kind: 'trinket', sourceFile: 'items/trinkets/ShardOfOblivion.java' }),
  Object.freeze({ id: TRINKET_IDS.chaoticCenser, upstreamClass: 'ChaoticCenser', name: 'chaotic censer', nameKey: 'items.trinkets.chaoticcenser.name', kind: 'trinket', sourceFile: 'items/trinkets/ChaoticCenser.java' }),
  Object.freeze({ id: TRINKET_IDS.ferretTuft, upstreamClass: 'FerretTuft', name: 'ferret tuft', nameKey: 'items.trinkets.ferrettuft.name', kind: 'trinket', sourceFile: 'items/trinkets/FerretTuft.java' }),
  Object.freeze({ id: TRINKET_IDS.crackedSpyglass, upstreamClass: 'CrackedSpyglass', name: 'cracked spyglass', nameKey: 'items.trinkets.crackedspyglass.name', kind: 'trinket', sourceFile: 'items/trinkets/CrackedSpyglass.java' }),
  Object.freeze({ id: TRINKET_CATALYST_ID, upstreamClass: 'TrinketCatalyst', name: 'magical catalyst', nameKey: 'items.trinkets.trinketcatalyst.name', kind: 'catalyst', sourceFile: 'items/trinkets/TrinketCatalyst.java' }),
  Object.freeze({ id: TRINKET_PLACEHOLDER_ID, upstreamClass: 'Trinket.PlaceHolder', name: 'trinket', nameKey: 'items.trinkets.trinket$placeholder.name', kind: 'placeholder', sourceFile: 'items/trinkets/Trinket.java' }),
])

export const TRINKET_BY_ID: ReadonlyMap<TrinketEntryId, TrinketEntry> = new Map(
  TRINKET_ENTRIES.map(entry => [entry.id, entry] as const),
)

export function trinketEntry(id: TrinketEntryId): TrinketEntry {
  const entry = TRINKET_BY_ID.get(id)
  if (!entry) throw new RangeError(`unknown trinket entry id: ${String(id)}`)
  return entry
}

export function isTrinketId(id: string): id is TrinketId {
  return TRINKET_BY_ID.get(id as TrinketEntryId)?.kind === 'trinket'
}

/** Generator.Category.TRINKET.classes order (17 concrete trinkets). */
export const TRINKET_CLASS_ORDER: readonly string[] = Object.freeze(
  TRINKET_ENTRIES.filter(entry => entry.kind === 'trinket').map(entry => entry.upstreamClass),
)

/** Generator.Category.TRINKET.defaultProbs (17 ones). */
export const TRINKET_GENERATOR_DEFAULT_PROBS: readonly number[] = Object.freeze(
  TRINKET_CLASS_ORDER.map(() => 1),
)

/** Generator.Category.TRINKET(0, 0, Trinket.class): category deck weight. */
export const TRINKET_GENERATOR_CATEGORY_WEIGHTS = Object.freeze({ first: 0, second: 0 })

export const TRINKET_NAME_KEYS: Readonly<Record<TrinketId, string>> = Object.freeze(
  Object.fromEntries(
    TRINKET_ENTRIES.filter((entry): entry is TrinketEntry & { id: TrinketId } => entry.kind === 'trinket')
      .map(entry => [entry.id, entry.nameKey] as const),
  ) as Record<TrinketId, string>,
)

/** Name keys for all 19 entries (17 trinkets + catalyst + placeholder). */
export const TRINKET_ENTRY_NAME_KEYS: Readonly<Record<TrinketEntryId, string>> = Object.freeze(
  Object.fromEntries(TRINKET_ENTRIES.map(entry => [entry.id, entry.nameKey] as const)) as Record<TrinketEntryId, string>,
)

export const TRINKET_NAMES: Readonly<Record<TrinketId, string>> = Object.freeze(
  Object.fromEntries(
    TRINKET_ENTRIES.filter((entry): entry is TrinketEntry & { id: TrinketId } => entry.kind === 'trinket')
      .map(entry => [entry.id, entry.name] as const),
  ) as Record<TrinketId, string>,
)

/* -------------------------------------------------------------------------- */
/* Shared math / random interfaces                                            */
/* -------------------------------------------------------------------------- */

function f32(value: number): number {
  return Math.fround(value)
}

/** -1 = absent, 0..3 = Trinket.buffedLvl() at the recipe cap. */
export function assertTrinketLevel(level: number): void {
  if (!Number.isSafeInteger(level) || level < TRINKET_ABSENT_LEVEL || level > TRINKET_MAX_LEVEL) {
    throw new RangeError(`trinket level must be -1 or an integer in 0..${TRINKET_MAX_LEVEL}, got ${String(level)}`)
  }
}

function assertPresentLevel(level: number, label = 'trinket level'): void {
  if (!Number.isSafeInteger(level) || level < 0 || level > TRINKET_MAX_LEVEL) {
    throw new RangeError(`${label} must be an integer in 0..${TRINKET_MAX_LEVEL}, got ${String(level)}`)
  }
}

function assertInteger(value: number, label: string, minimum = 0): void {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`${label} must be an integer >= ${minimum}, got ${String(value)}`)
  }
}

/**
 * Structural surface used by the trinket helpers. GameRandom satisfies it.
 * The methods mirror the watabou Random calls the pinned classes make.
 */
export interface TrinketRandom {
  Float(): number
  Int(max: number): number
  IntRange(min: number, max: number): number
  NormalIntRange(min: number, max: number): number
  chances(weights: readonly number[]): number
  shuffle<T>(list: T[]): void
  Long(): bigint
  pushGenerator(seed: RandomLong): void
  popGenerator(): boolean
}

/**
 * The two draws `Hero.heroDamageIntRange` makes. Narrower than
 * {@link TrinketRandom} so wand-only RNG surfaces can call the same helper.
 */
export interface HeroDamageRandom {
  Float(): number
  NormalIntRange(min: number, max: number): number
}

/**
 * Upstream pattern `Random.pushGenerator(Random.Long()); ...; Random.popGenerator()`
 * used by Weapon/Armor/MissileWeapon.random(), MimicTooth ebony mimics and
 * CrackedSpyglass extra loot. `action` runs while the new generator is current.
 */
export function runInPushedLongGenerator<T>(rng: TrinketRandom, action: () => T): T {
  const seed = rng.Long()
  rng.pushGenerator(seed)
  try {
    return action()
  } finally {
    rng.popGenerator()
  }
}

/* -------------------------------------------------------------------------- */
/* Challenge mask (explicit input only)                                       */
/* -------------------------------------------------------------------------- */

export const CHALLENGE_BITS = Object.freeze({
  NO_FOOD: 1,
  NO_ARMOR: 2,
  NO_HEALING: 4,
  NO_HERBALISM: 8,
  SWARM_INTELLIGENCE: 16,
  DARKNESS: 32,
  NO_SCROLLS: 64,
  CHAMPION_ENEMIES: 128,
  STRONGER_BOSSES: 256,
} as const)

export type ChallengeMask = number

export function isChallenged(mask: ChallengeMask, bit: number): boolean {
  if (!Number.isSafeInteger(mask) || mask < 0) throw new RangeError('challenges mask must be a non-negative integer')
  return (mask & bit) !== 0
}

/* -------------------------------------------------------------------------- */
/* Base Trinket / upgrade recipe / energize                                   */
/* -------------------------------------------------------------------------- */

export function trinketIsUpgradable(level: number): boolean {
  assertPresentLevel(level)
  return level < TRINKET_MAX_LEVEL
}

/** Trinket base class flags. levelKnown/cursedKnown are forced true on restore. */
export const TRINKET_BASE_TRAITS = Object.freeze({
  unique: true,
  levelKnown: true,
  upgradable: false,
  maxLevel: TRINKET_MAX_LEVEL,
  energyValue: TRINKET_ENERGY_VALUE,
  infoAppendsStatsDesc: true,
})

/** Trinket.upgradeEnergyCost(): standard 6 -> 6(+2) -> 8 -> 10. */
export function trinketUpgradeEnergyCost(level: number): number {
  assertPresentLevel(level)
  return 6 + 2 * level
}

/** MossyClump / ParchmentScrap / WondrousResin: 10 -> 15 -> 20. */
export function highCostTrinketUpgradeEnergyCost(level: number): number {
  assertPresentLevel(level)
  return 10 + 5 * level
}

export const HIGH_UPGRADE_COST_TRINKET_IDS: readonly TrinketId[] = Object.freeze([
  TRINKET_IDS.mossyClump,
  TRINKET_IDS.parchmentScrap,
  TRINKET_IDS.wondrousResin,
])

export function trinketUpgradeEnergyCostFor(id: TrinketId, level: number): number {
  return HIGH_UPGRADE_COST_TRINKET_IDS.includes(id)
    ? highCostTrinketUpgradeEnergyCost(level)
    : trinketUpgradeEnergyCost(level)
}

/** Trinket.UpgradeTrinket recipe metadata. */
export const TRINKET_UPGRADE_RECIPE = Object.freeze({
  ingredientCount: 1,
  requiresTrinket: true,
  maxLevelExclusive: TRINKET_MAX_LEVEL,
  catalogCountUseOnBrew: true,
})

/**
 * Trinket.UpgradeTrinket.testIngredients + brew: one trinket below +3,
 * cost = its upgradeEnergyCost(), result is a duplicate upgraded by one.
 */
export function trinketUpgradeResult(
  id: TrinketId,
  level: number,
): { readonly id: TrinketId; readonly level: number; readonly cost: number } | null {
  assertPresentLevel(level)
  if (level >= TRINKET_MAX_LEVEL) return null
  return Object.freeze({ id, level: level + 1, cost: trinketUpgradeEnergyCostFor(id, level) })
}

/* -------------------------------------------------------------------------- */
/* TrinketCatalyst                                                           */
/* -------------------------------------------------------------------------- */

export const TRINKET_CATALYST_RECIPE_COST = 6
export const TRINKET_CATALYST_OPTION_COUNT = 4
/** TrinketCatalyst.doPickUp: flash GUIDE_ALCHEMY if not read. */
export const TRINKET_CATALYST_GUIDE_PAGE = 'alchemy'

/** TrinketCatalyst base flags (not a Trinket subclass). */
export const TRINKET_CATALYST_TRAITS = Object.freeze({
  unique: true,
  identified: true,
  upgradable: false,
  recipeCost: TRINKET_CATALYST_RECIPE_COST,
  optionCount: TRINKET_CATALYST_OPTION_COUNT,
})

/**
 * Dungeon.trinketCataNeeded: one catalyst on floors 1-4, only while the
 * LimitedDrops.TRINKET_CATA quota is unused. The Int draw is conditional.
 */
export function trinketCatalystNeeded(depth: number, dropped: boolean, rng: TrinketRandom): boolean {
  assertInteger(depth, 'depth', 1)
  if (depth >= 5 || dropped) return false
  return rng.Int(4 - depth) === 0
}

/**
 * TrinketCatalyst.rolledTrinkets can contain a RandomTrinket instance in a
 * legacy save even though this pinned commit never inserts one. `'random'` is
 * that serialized state; selecting it performs one more TRINKET Generator draw.
 */
export type CatalystOption = TrinketId | 'random'

export interface TrinketCatalystState {
  readonly rolledTrinkets: readonly CatalystOption[]
}

export function emptyTrinketCatalystState(): TrinketCatalystState {
  return Object.freeze({ rolledTrinkets: Object.freeze([]) })
}

export function trinketCatalystHasRolledTrinkets(state: TrinketCatalystState): boolean {
  return state.rolledTrinkets.length > 0
}

/**
 * WndTrinket: `while (rolledTrinkets.size() < 4) rolledTrinkets.add(
 * Generator.random(Generator.Category.TRINKET))`. `draw` owns the deck draw
 * and every RNG call it makes; this function consumes none of its own.
 */
export function fillTrinketCatalystOptions(
  state: TrinketCatalystState,
  draw: () => TrinketId,
): TrinketCatalystState {
  const rolled = [...state.rolledTrinkets]
  let guard = 0
  while (rolled.length < TRINKET_CATALYST_OPTION_COUNT) {
    rolled.push(draw())
    if (++guard > TRINKET_CATALYST_OPTION_COUNT * 4) {
      throw new Error('trinket catalyst draw did not advance the rolled option list')
    }
  }
  return Object.freeze({ rolledTrinkets: Object.freeze(rolled) })
}

/**
 * RewardWindow confirm path. `RandomTrinket` is replaced by one more
 * Generator.random(TRINKET) draw; any other option is used as-is.
 *
 * Side effects owned by the caller: detach the catalyst from the hero, count
 * the catalyst use, identify the result, craft/item pickup, itemsCrafted++.
 */
export function resolveTrinketCatalystSelection(
  state: TrinketCatalystState,
  index: number,
  drawRandomTrinket: () => TrinketId,
): { readonly trinket: TrinketId; readonly randomRolled: boolean } {
  assertInteger(index, 'catalyst option index')
  const option = state.rolledTrinkets[index]
  if (option === undefined) throw new RangeError(`catalyst option index ${index} is not rolled`)
  if (option === 'random') {
    return Object.freeze({ trinket: drawRandomTrinket(), randomRolled: true })
  }
  return Object.freeze({ trinket: option, randomRolled: false })
}

/**
 * Trinket.PlaceHolder: used only by TrinketCatalyst.Recipe.sampleOutput.
 * isSimilar(item) is true for every Trinket; it has no level/effect.
 */
export const TRINKET_PLACEHOLDER = Object.freeze({
  id: TRINKET_PLACEHOLDER_ID,
  upgradeEnergyCost: 0,
  isSimilarToAnyTrinket: true,
  info: '',
  statsDesc: '',
})

/**
 * TrinketCatalyst.RandomTrinket is unreachable in the pinned commit (nothing
 * ever adds one to rolledTrinkets). It exists so legacy `rolled_trinkets`
 * collections containing that class can be represented as `'random'`.
 */
export const TRINKET_CATALYST_RANDOM_OPTION = 'random' as const

/* -------------------------------------------------------------------------- */
/* Save state                                                                */
/* -------------------------------------------------------------------------- */

export interface LevelFeelingQueue {
  /** True -> the first feeling (MossyClump GRASS, TrapMechanism TRAPS). */
  readonly feels: readonly boolean[]
  readonly shuffles: number
}

export function emptyLevelFeelingQueue(): LevelFeelingQueue {
  return Object.freeze({ feels: Object.freeze([]), shuffles: 0 })
}

function assertLevelFeelingQueue(queue: LevelFeelingQueue, label: string): void {
  if (!Array.isArray(queue.feels) || !queue.feels.every(value => typeof value === 'boolean')) {
    throw new RangeError(`${label}.feels must be an array of booleans`)
  }
  assertInteger(queue.shuffles, `${label}.shuffles`)
}

export interface TrinketItemSaveState {
  readonly id: TrinketId
  /** Item.level(); trinkets are generated at 0 and the recipe caps at 3. */
  readonly level: number
  /** Trinket.restoreFromBundle forces levelKnown/cursedKnown true. */
  readonly levelKnown: true
  readonly cursedKnown: true
  /** Only MossyClump and TrapMechanism store these two fields. */
  readonly feelingQueue?: LevelFeelingQueue
}

export interface TrinketCatalystSaveState {
  readonly rolledTrinkets: readonly CatalystOption[]
}

/** Versioned JSON-safe save envelope for the one equipped trinket + catalyst. */
export interface TrinketSaveState {
  readonly schema: typeof TRINKETS_SCHEMA
  readonly version: typeof TRINKETS_VERSION
  readonly trinket: TrinketItemSaveState | null
  readonly catalyst: TrinketCatalystSaveState | null
}

export function createTrinketSaveState(
  trinket: TrinketItemSaveState | null = null,
  catalyst: TrinketCatalystSaveState | null = null,
): TrinketSaveState {
  if (trinket) {
    if (!isTrinketId(trinket.id)) throw new RangeError(`not a trinket id: ${trinket.id}`)
    assertPresentLevel(trinket.level)
    if (trinket.feelingQueue) assertLevelFeelingQueue(trinket.feelingQueue, 'trinket.feelingQueue')
  }
  if (catalyst) {
    for (const option of catalyst.rolledTrinkets) {
      if (option !== TRINKET_CATALYST_RANDOM_OPTION && !isTrinketId(option)) {
        throw new RangeError(`unknown catalyst option: ${String(option)}`)
      }
    }
  }
  return Object.freeze({ schema: TRINKETS_SCHEMA, version: TRINKETS_VERSION, trinket, catalyst })
}

export function createTrinketItemSaveState(
  id: TrinketId,
  level: number,
  feelingQueue: LevelFeelingQueue = emptyLevelFeelingQueue(),
): TrinketItemSaveState {
  assertPresentLevel(level)
  const storesQueue = id === TRINKET_IDS.mossyClump || id === TRINKET_IDS.trapMechanism
  return Object.freeze({
    id,
    level,
    levelKnown: true as const,
    cursedKnown: true as const,
    ...(storesQueue ? { feelingQueue } : {}),
  })
}

export function serializeTrinketSaveState(state: TrinketSaveState): string {
  return JSON.stringify(state)
}

/** Strict restore; rejects fields/ids/levels this module cannot represent. */
export function restoreTrinketSaveState(json: string): TrinketSaveState {
  const raw: unknown = JSON.parse(json)
  if (typeof raw !== 'object' || raw === null) throw new RangeError('trinket save must be an object')
  const record = raw as Record<string, unknown>
  if (record.schema !== TRINKETS_SCHEMA || record.version !== TRINKETS_VERSION) {
    throw new RangeError('unsupported trinket save schema/version')
  }
  const rawTrinket = record.trinket
  let trinket: TrinketItemSaveState | null = null
  if (rawTrinket !== null && rawTrinket !== undefined) {
    if (typeof rawTrinket !== 'object') throw new RangeError('trinket save trinket must be an object or null')
    const item = rawTrinket as Record<string, unknown>
    const id = item.id
    if (typeof id !== 'string' || !isTrinketId(id)) throw new RangeError('trinket save has an unknown trinket id')
    const level = item.level
    if (typeof level !== 'number') throw new RangeError('trinket save level must be a number')
    assertPresentLevel(level)
    let queue: LevelFeelingQueue | undefined
    const rawQueue = item.feelingQueue
    if (rawQueue !== undefined) {
      if (typeof rawQueue !== 'object' || rawQueue === null) throw new RangeError('trinket feelingQueue must be an object')
      const q = rawQueue as Record<string, unknown>
      if (!Array.isArray(q.feels) || !q.feels.every(value => typeof value === 'boolean')) {
        throw new RangeError('trinket feelingQueue.feels must be boolean[]')
      }
      if (typeof q.shuffles !== 'number') throw new RangeError('trinket feelingQueue.shuffles must be a number')
      queue = Object.freeze({ feels: Object.freeze([...q.feels]), shuffles: q.shuffles })
      assertLevelFeelingQueue(queue, 'trinket.feelingQueue')
    }
    trinket = Object.freeze({
      id,
      level,
      levelKnown: true as const,
      cursedKnown: true as const,
      ...(queue ? { feelingQueue: queue } : {}),
    })
  }
  const rawCatalyst = record.catalyst
  let catalyst: TrinketCatalystSaveState | null = null
  if (rawCatalyst !== null && rawCatalyst !== undefined) {
    if (typeof rawCatalyst !== 'object') throw new RangeError('trinket save catalyst must be an object or null')
    const c = rawCatalyst as Record<string, unknown>
    if (!Array.isArray(c.rolledTrinkets)) throw new RangeError('catalyst.rolledTrinkets must be an array')
    const rolled = c.rolledTrinkets.map((option): CatalystOption => {
      if (option === TRINKET_CATALYST_RANDOM_OPTION) return TRINKET_CATALYST_RANDOM_OPTION
      if (typeof option === 'string' && isTrinketId(option)) return option
      throw new RangeError(`unknown catalyst option: ${String(option)}`)
    })
    catalyst = Object.freeze({ rolledTrinkets: Object.freeze(rolled) })
  }
  return createTrinketSaveState(trinket, catalyst)
}

/**
 * Upstream Bundle keys owned by each trinket class. Empty arrays are faithful:
 * a trinket with no fields stores only Item's own data. Catalyst keys are
 * separate because it is not a Trinket subclass.
 */
export const TRINKET_SAVE_FIELDS: Readonly<Record<TrinketId, readonly string[]>> = Object.freeze({
  [TRINKET_IDS.ratSkull]: Object.freeze([]),
  [TRINKET_IDS.parchmentScrap]: Object.freeze([]),
  [TRINKET_IDS.petrifiedSeed]: Object.freeze([]),
  [TRINKET_IDS.exoticCrystals]: Object.freeze([]),
  [TRINKET_IDS.mossyClump]: Object.freeze(['feels', 'shuffles']),
  [TRINKET_IDS.dimensionalSundial]: Object.freeze([]),
  [TRINKET_IDS.thirteenLeafClover]: Object.freeze([]),
  [TRINKET_IDS.trapMechanism]: Object.freeze(['feels', 'shuffles']),
  [TRINKET_IDS.mimicTooth]: Object.freeze([]),
  [TRINKET_IDS.wondrousResin]: Object.freeze([]),
  [TRINKET_IDS.eyeOfNewt]: Object.freeze([]),
  [TRINKET_IDS.saltCube]: Object.freeze([]),
  [TRINKET_IDS.vialOfBlood]: Object.freeze([]),
  [TRINKET_IDS.shardOfOblivion]: Object.freeze([]),
  [TRINKET_IDS.chaoticCenser]: Object.freeze([]),
  [TRINKET_IDS.ferretTuft]: Object.freeze([]),
  [TRINKET_IDS.crackedSpyglass]: Object.freeze([]),
})

export const TRINKET_CATALYST_SAVE_FIELDS: readonly string[] = Object.freeze(['rolled_trinkets'])

/** Buff-owned Bundle keys that carry trinket state across save/load. */
export const TRINKET_BUFF_SAVE_FIELDS = Object.freeze({
  censerGasTracker: Object.freeze(['left']),
  censerGasSpewer: Object.freeze(['cell', 'depth', 'branch', 'gas_type', 'gas_quantity']),
  shardWandUseTracker: Object.freeze(['cooldown']),
  shardThrownUseTracker: Object.freeze(['cooldown']),
})

/* -------------------------------------------------------------------------- */
/* RatSkull                                                                  */
/* -------------------------------------------------------------------------- */

/** RatSkull.exoticChanceMultiplier: absent 1; otherwise 2 + level. */
export function ratSkullExoticChanceMultiplier(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 1 : 2 + level
}

/**
 * RatSkull multiplier applied to an exotic-mob alternate chance.
 * `halfEffective` preserves the special CrystalVaultRoom/Statue rule:
 * `if (altChance > base) altChance = (altChance + base) / 2`.
 */
export function ratSkullScaledChance(baseChance: number, level: number, halfEffective = false): number {
  if (!Number.isFinite(baseChance) || baseChance < 0) throw new RangeError('baseChance must be finite and >= 0')
  const multiplier = ratSkullExoticChanceMultiplier(level)
  let chance = f32(baseChance * multiplier)
  if (halfEffective && chance > baseChance) chance = f32((chance + baseChance) / 2)
  return chance
}

/** Statue.random: 1/10 base, RatSkull at half effectiveness. */
export function ratSkullArmoredStatueChance(level: number): number {
  return ratSkullScaledChance(f32(1 / 10), level, true)
}

/** MobSpawner.swapMobAlts / Piranha.random / Elemental.random: 1/50 base. */
export function ratSkullMobSpawnAltChance(level: number): number {
  return ratSkullScaledChance(f32(1 / 50), level)
}

/** Wraith.random: 1/100 base. */
export function ratSkullWraithAltChance(level: number): number {
  return ratSkullScaledChance(f32(1 / 100), level)
}

/* -------------------------------------------------------------------------- */
/* ParchmentScrap                                                            */
/* -------------------------------------------------------------------------- */

/** ParchmentScrap.enchantChanceMultiplier(level): 2/4/7/10, default 1. */
export function parchmentScrapEnchantChanceMultiplier(level: number): number {
  assertTrinketLevel(level)
  switch (level) {
    case 0: return 2
    case 1: return 4
    case 2: return 7
    case 3: return 10
    default: return 1
  }
}

/** ParchmentScrap.curseChanceMultiplier(level): 1.5/2/1/0, default 1. */
export function parchmentScrapCurseChanceMultiplier(level: number): number {
  assertTrinketLevel(level)
  switch (level) {
    case 0: return 1.5
    case 1: return 2
    case 2: return 1
    case 3: return 0
    default: return 1
  }
}

/**
 * Ghost.Quest reward roll: `enchantRoll > 0.2f * enchantChanceMultiplier()`
 * keeps the pre-generated enchantment. The comparison is `>` (not `>=`).
 */
export function parchmentScrapGhostEnchantChance(level: number): number {
  return f32(f32(0.2) * parchmentScrapEnchantChanceMultiplier(level))
}

/**
 * Blacksmith.Quest reward roll: `enchantRoll > 0.3f * enchantChanceMultiplier()`.
 */
export function parchmentScrapBlacksmithEnchantChance(level: number): number {
  return f32(f32(0.3) * parchmentScrapEnchantChanceMultiplier(level))
}

export type EquipmentAffixSite = 'weapon' | 'armor' | 'missile'

export interface ParchmentScrapAffixThresholds {
  /** effectRoll < curseThreshold -> random curse. */
  readonly curse: number
  /** effectRoll >= enchantThreshold -> enchantment/glyph. */
  readonly enchant: number
}

/**
 * Weapon/Armor/MissileWeapon.random thresholds. Weapon/missile use 0.1 base
 * enchant; armor uses 0.15. All use a 0.3 curse base. GameMath is not a
 * generic percentage: the two multipliers differ and curse wins ties/order.
 */
export function parchmentScrapAffixThresholds(
  site: EquipmentAffixSite,
  level: number,
): ParchmentScrapAffixThresholds {
  const enchantBase = site === 'armor' ? f32(0.15) : f32(0.1)
  return Object.freeze({
    curse: f32(f32(0.3) * parchmentScrapCurseChanceMultiplier(level)),
    enchant: f32(1 - f32(enchantBase * parchmentScrapEnchantChanceMultiplier(level))),
  })
}

export interface ParchmentScrapAffixInput<T> {
  readonly rng: TrinketRandom
  readonly level: number
  readonly site: EquipmentAffixSite
  readonly chooseCurse: () => T
  readonly chooseEnchant: () => T
}

/**
 * Exact Weapon/Armor/MissileWeapon.random order: consume one outer Long, push
 * that seed, draw Float(), and keep the pushed generator current while the
 * curse/enchantment selector draws its own affix. Pops afterwards.
 */
export function parchmentScrapAffixRoll<T>(
  input: ParchmentScrapAffixInput<T>,
): { readonly effect: 'cursed' | 'enchanted' | 'none'; readonly value: T | null; readonly roll: number } {
  const thresholds = parchmentScrapAffixThresholds(input.site, input.level)
  return runInPushedLongGenerator(input.rng, () => {
    const roll = input.rng.Float()
    if (roll < thresholds.curse) {
      return Object.freeze({ effect: 'cursed' as const, value: input.chooseCurse(), roll })
    }
    if (roll >= thresholds.enchant) {
      return Object.freeze({ effect: 'enchanted' as const, value: input.chooseEnchant(), roll })
    }
    return Object.freeze({ effect: 'none' as const, value: null, roll })
  })
}

/* -------------------------------------------------------------------------- */
/* PetrifiedSeed                                                             */
/* -------------------------------------------------------------------------- */

/** PetrifiedSeed.grassLootMultiplier: level<=0 -> 1; else 1 + 0.25*level/3. */
export function petrifiedSeedGrassLootMultiplier(level: number): number {
  assertTrinketLevel(level)
  if (level <= 0) return 1
  return f32(1 + f32(f32(0.25) * level) / 3)
}

/** PetrifiedSeed.stoneInsteadOfSeedChance: 25/46/65/80%, default 0. */
export function petrifiedSeedStoneInsteadOfSeedChance(level: number): number {
  assertTrinketLevel(level)
  switch (level) {
    case 0: return f32(0.25)
    case 1: return f32(0.46)
    case 2: return f32(0.65)
    case 3: return f32(0.8)
    default: return 0
  }
}

export interface PetrifiedSeedGrassLootInput {
  readonly rng: TrinketRandom
  readonly level: number
  /** HighGrass naturalismLevel; -1 means the whole seed/dew block is skipped. */
  readonly naturalismLevel: number
  readonly vaultLevel: boolean
  /** Dungeon.level.feeling == GRASS halves the dew chance (not the seed chance). */
  readonly grassFeeling: boolean
  /** Challenges.NO_HERBALISM; Level.drop rejects the Dewdrop after it is created. */
  readonly noHerbalism: boolean
  readonly dropSeed: () => void
  readonly dropStone: () => void
  readonly dropDewdrop: () => void
}

export interface PetrifiedSeedGrassLootResult {
  readonly seedLootChance: number
  readonly lootedItem: boolean
  readonly stone: boolean
  readonly seed: boolean
  readonly dewChance: number
  readonly dew: boolean
  readonly dewBlockedByChallenge: boolean
}

/**
 * HighGrass.trample order:
 *   1. seed lootChance = 1/(25 - naturalism*4) * grassLootMultiplier,
 *      /3 on VaultLevel; Float() check.
 *   2. on hit, Float() < stoneInsteadOfSeedChance -> STONE(using defaults)
 *      else SEED(category deck).
 *   3. dew lootChance = 1/(6 - naturalism/2), /2 on a GRASS feeling;
 *      Float() check, then Dewdrop (blocked by NO_HERBALISM after creation).
 */
export function petrifiedSeedGrassLoot(input: PetrifiedSeedGrassLootInput): PetrifiedSeedGrassLootResult {
  const naturalism = input.naturalismLevel
  if (!Number.isSafeInteger(naturalism) || naturalism < -1) throw new RangeError('naturalismLevel must be an integer >= -1')
  if (naturalism < 0) {
    return Object.freeze({
      seedLootChance: 0,
      lootedItem: false,
      stone: false,
      seed: false,
      dewChance: 0,
      dew: false,
      dewBlockedByChallenge: false,
    })
  }

  let seedLootChance = f32(1 / f32(25 - naturalism * 4))
  seedLootChance = f32(seedLootChance * petrifiedSeedGrassLootMultiplier(input.level))
  if (input.vaultLevel) seedLootChance = f32(seedLootChance / 3)

  const lootedItem = input.rng.Float() < seedLootChance
  let stone = false
  let seed = false
  if (lootedItem) {
    stone = input.rng.Float() < petrifiedSeedStoneInsteadOfSeedChance(input.level)
    if (stone) input.dropStone()
    else {
      seed = true
      input.dropSeed()
    }
  }

  let dewChance = f32(1 / f32(6 - naturalism / 2))
  if (input.grassFeeling) dewChance = f32(dewChance / 2)
  const dew = input.rng.Float() < dewChance
  const dewBlockedByChallenge = dew && input.noHerbalism
  if (dew && !dewBlockedByChallenge) input.dropDewdrop()

  return Object.freeze({
    seedLootChance,
    lootedItem,
    stone,
    seed,
    dewChance,
    dew,
    dewBlockedByChallenge,
  })
}

/* -------------------------------------------------------------------------- */
/* ExoticCrystals                                                            */
/* -------------------------------------------------------------------------- */

/** ExoticCrystals.consumableExoticChance: absent 0; otherwise 0.2 + 0.2*level. */
export function exoticCrystalsConsumableChance(level: number): number {
  assertTrinketLevel(level)
  if (level === TRINKET_ABSENT_LEVEL) return 0
  return f32(0.2 + f32(0.2) * level)
}

/**
 * Generator.random/randomUsingDefaults, Mob.createLoot and room rewards draw
 * this Float only when the chosen class is in ExoticPotion/ExoticScroll maps.
 * It is drawn even when the trinket is absent (chance 0).
 */
export function exoticCrystalsConversionRoll(rng: TrinketRandom, level: number): boolean {
  return rng.Float() < exoticCrystalsConsumableChance(level)
}

export function exoticCrystalsChoose<T>(
  input: { readonly rng: TrinketRandom; readonly level: number; readonly regular: () => T; readonly exotic: () => T },
): T {
  return exoticCrystalsConversionRoll(input.rng, input.level) ? input.exotic() : input.regular()
}

/* -------------------------------------------------------------------------- */
/* MossyClump / TrapMechanism feeling queues                                 */
/* -------------------------------------------------------------------------- */

export const MOSSY_CLUMP_FEELING_COUNT = 6
export const TRAP_MECHANISM_FEELING_COUNT = 6

/** 2 grass / 4 water, before the repeated in-place shuffles. */
const MOSSY_CLUMP_BASE_FEELS = Object.freeze([true, true, false, false, false, false])
/** 3 traps / 3 chasm, before the repeated in-place shuffles. */
const TRAP_MECHANISM_BASE_FEELS = Object.freeze([true, true, true, false, false, false])

/** MossyClump.overrideNormalLevelChance: absent 0; otherwise 0.25 + 0.25*level. */
export function mossyClumpOverrideNormalLevelChance(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(0.25 + f32(0.25) * level)
}

/** TrapMechanism.overrideNormalLevelChance: same 25/50/75/100%. */
export function trapMechanismOverrideNormalLevelChance(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(0.25 + f32(0.25) * level)
}

/** TrapMechanism.revealHiddenTrapChance: absent 0; otherwise 0.1 + 0.1*level. */
export function trapMechanismRevealHiddenTrapChance(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(0.1 + f32(0.1) * level)
}

/**
 * Dungeon.seed + 1 as a Java long. Upstream passes this value to
 * Random.pushGenerator without consuming a Long from the current generator.
 */
export function seedPlusOne(seed: RandomLong): bigint {
  let value: bigint
  if (typeof seed === 'bigint') {
    value = seed
  } else if (typeof seed === 'number') {
    if (!Number.isSafeInteger(seed)) throw new RangeError('seed number must be a safe integer')
    value = BigInt(seed)
  } else {
    const text = seed.trim()
    if (!/^[+-]?[0-9]+$/.test(text)) throw new RangeError('seed string must be a decimal long')
    value = BigInt(text)
  }
  return BigInt.asIntN(64, value + 1n)
}

function nextForcedFeeling(
  rng: TrinketRandom,
  queue: LevelFeelingQueue,
  seed: RandomLong,
  baseFeels: readonly boolean[],
): { readonly first: boolean; readonly queue: LevelFeelingQueue } {
  assertLevelFeelingQueue(queue, 'level feeling queue')
  let feels = [...queue.feels]
  let shuffles = queue.shuffles
  if (feels.length === 0) {
    feels = [...baseFeels]
    // MossyClump/TrapMechanism.getNextFeeling: push(Dungeon.seed+1), add the
    // base list, shuffle (shuffles+1) times, increment shuffles, pop.
    rng.pushGenerator(seedPlusOne(seed))
    try {
      for (let i = 0; i <= shuffles; i++) rng.shuffle(feels)
    } finally {
      rng.popGenerator()
    }
    shuffles += 1
  }
  const first = feels.shift()
  if (first === undefined) throw new Error('forced feeling queue was empty after refill')
  return Object.freeze({ first, queue: Object.freeze({ feels: Object.freeze(feels), shuffles }) })
}

/** MossyClump.getNextFeeling (the equipped clump is required). */
export function nextMossyClumpFeeling(
  rng: TrinketRandom,
  queue: LevelFeelingQueue,
  seed: RandomLong,
): { readonly feeling: 'grass' | 'water'; readonly queue: LevelFeelingQueue } {
  const next = nextForcedFeeling(rng, queue, seed, MOSSY_CLUMP_BASE_FEELS)
  return Object.freeze({ feeling: next.first ? 'grass' as const : 'water' as const, queue: next.queue })
}

/** TrapMechanism.getNextFeeling (the equipped mechanism is required). */
export function nextTrapMechanismFeeling(
  rng: TrinketRandom,
  queue: LevelFeelingQueue,
  seed: RandomLong,
): { readonly feeling: 'traps' | 'chasm'; readonly queue: LevelFeelingQueue } {
  const next = nextForcedFeeling(rng, queue, seed, TRAP_MECHANISM_BASE_FEELS)
  return Object.freeze({ feeling: next.first ? 'traps' as const : 'chasm' as const, queue: next.queue })
}

export type LevelFeeling = 'none' | 'grass' | 'water' | 'traps' | 'chasm'

export interface TrinketFeelingSource {
  readonly level: number
  readonly queue: LevelFeelingQueue
}

export interface TrinketLevelFeelingInput {
  readonly rng: TrinketRandom
  /** Dungeon.seed; only read when a queue has to be refilled. */
  readonly seed: RandomLong
  readonly mossyClump: TrinketFeelingSource | null
  readonly trapMechanism: TrinketFeelingSource | null
}

export interface TrinketLevelFeelingResult {
  readonly feeling: LevelFeeling
  readonly mossyClump: TrinketFeelingSource | null
  readonly trapMechanism: TrinketFeelingSource | null
  readonly mossyRoll: number
  readonly trapRoll: number
}

/**
 * Level.create() default feeling branch (after Random.Int(14) lands 7..13):
 * both Floats are always drawn, then the first matching override consumes its
 * queue. Upstream precedence is MossyClump before TrapMechanism.
 */
export function rollTrinketLevelFeeling(input: TrinketLevelFeelingInput): TrinketLevelFeelingResult {
  const rng = input.rng
  if (input.mossyClump) {
    assertTrinketLevel(input.mossyClump.level)
    assertLevelFeelingQueue(input.mossyClump.queue, 'mossyClump.queue')
  }
  if (input.trapMechanism) {
    assertTrinketLevel(input.trapMechanism.level)
    assertLevelFeelingQueue(input.trapMechanism.queue, 'trapMechanism.queue')
  }
  const mossyChance = input.mossyClump ? mossyClumpOverrideNormalLevelChance(input.mossyClump.level) : 0
  const trapChance = input.trapMechanism ? trapMechanismOverrideNormalLevelChance(input.trapMechanism.level) : 0

  const mossyRoll = rng.Float()
  const trapRoll = rng.Float()

  let feeling: LevelFeeling = 'none'
  let mossyClump = input.mossyClump
  let trapMechanism = input.trapMechanism

  if (input.mossyClump && mossyRoll < mossyChance) {
    const next = nextMossyClumpFeeling(rng, input.mossyClump.queue, input.seed)
    feeling = next.feeling
    mossyClump = Object.freeze({ level: input.mossyClump.level, queue: next.queue })
  } else if (input.trapMechanism && trapRoll < trapChance) {
    const next = nextTrapMechanismFeeling(rng, input.trapMechanism.queue, input.seed)
    feeling = next.feeling
    trapMechanism = Object.freeze({ level: input.trapMechanism.level, queue: next.queue })
  }

  return Object.freeze({ feeling, mossyClump, trapMechanism, mossyRoll, trapRoll })
}

export interface TrapRevealPlanInput {
  readonly level: number
  /** Base nTraps before the TRAPS-feeling 5x multiplier. */
  readonly baseTrapCount: number
  readonly trapsFeeling: boolean
}

/**
 * RegularPainter.placeTraps / BurnedRoom / SecretSummoningRoom reveal loop:
 * revealInc += chance; `i >= nTraps || revealInc >= 1` reveals and decrements.
 * The extra traps from a TRAPS feeling are all visible (i >= nTraps).
 */
export function trapMechanismRevealPlan(input: TrapRevealPlanInput): readonly boolean[] {
  assertInteger(input.baseTrapCount, 'baseTrapCount')
  const chance = trapMechanismRevealHiddenTrapChance(input.level)
  const total = input.trapsFeeling ? 5 * input.baseTrapCount : input.baseTrapCount
  const plan: boolean[] = []
  let revealInc = 0
  for (let i = 0; i < total; i++) {
    revealInc = f32(revealInc + chance)
    if (i >= input.baseTrapCount || revealInc >= 1) {
      plan.push(true)
      revealInc = f32(revealInc - 1)
    } else {
      plan.push(false)
    }
  }
  return Object.freeze(plan)
}

/* -------------------------------------------------------------------------- */
/* DimensionalSundial                                                        */
/* -------------------------------------------------------------------------- */

export const DIMENSIONAL_SUNDIAL_WARNING_KEY = 'items.trinkets.dimensionalsundial.warning'

/** Calendar.HOUR_OF_DAY >= 20 || <= 7. Daytime is 8..19. */
export function dimensionalSundialIsNight(hourOfDay: number): boolean {
  assertInteger(hourOfDay, 'hourOfDay')
  if (hourOfDay > 23) throw new RangeError('hourOfDay must be in 0..23')
  return hourOfDay >= 20 || hourOfDay <= 7
}

export function dimensionalSundialEnemySpawnMultiplierDaytime(level: number): number {
  assertTrinketLevel(level)
  if (level === TRINKET_ABSENT_LEVEL) return 1
  return f32(0.95 - f32(0.05) * level)
}

export function dimensionalSundialEnemySpawnMultiplierNighttime(level: number): number {
  assertTrinketLevel(level)
  if (level === TRINKET_ABSENT_LEVEL) return 1
  return f32(1.25 + f32(0.25) * level)
}

export interface DimensionalSundialTimeInput {
  readonly level: number
  /** Explicit wall-clock hour (0..23) supplied by the adapter. */
  readonly hourOfDay: number
  /** Transient static `sundialWarned`; never saved upstream. */
  readonly warned: boolean
}

export interface DimensionalSundialTimeResult {
  readonly multiplier: number
  readonly warned: boolean
  readonly warning: boolean
}

/**
 * DimensionalSundial.spawnMultiplierAtCurrentTime without reading a clock.
 * The warning fires once, on the first nighttime read while equipped.
 */
export function dimensionalSundialSpawnMultiplierAtHour(
  input: DimensionalSundialTimeInput,
): DimensionalSundialTimeResult {
  assertTrinketLevel(input.level)
  if (input.level === TRINKET_ABSENT_LEVEL) {
    return Object.freeze({ multiplier: 1, warned: input.warned, warning: false })
  }
  if (dimensionalSundialIsNight(input.hourOfDay)) {
    return Object.freeze({
      multiplier: dimensionalSundialEnemySpawnMultiplierNighttime(input.level),
      warned: true,
      warning: !input.warned,
    })
  }
  return Object.freeze({
    multiplier: dimensionalSundialEnemySpawnMultiplierDaytime(input.level),
    warned: input.warned,
    warning: false,
  })
}

/** Level.respawnCooldown(): base cooldown / sundial multiplier. */
export function dimensionalSundialRespawnCooldown(baseCooldown: number, multiplier: number): number {
  if (!Number.isFinite(baseCooldown) || baseCooldown < 0) throw new RangeError('baseCooldown must be finite and >= 0')
  if (!Number.isFinite(multiplier) || multiplier <= 0) throw new RangeError('multiplier must be finite and > 0')
  return baseCooldown / multiplier
}

/* -------------------------------------------------------------------------- */
/* ThirteenLeafClover                                                        */
/* -------------------------------------------------------------------------- */

/** ThirteenLeafClover.MAX_CHANCE. */
export const THIRTEEN_LEAF_CLOVER_MAX_CHANCE = f32(0.6)

/** ThirteenLeafClover.alterHeroDamageChance: absent 0; otherwise 0.25 + 0.25*level. */
export function thirteenLeafCloverAlterHeroDamageChance(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(0.25 + f32(0.25) * level)
}

/**
 * ThirteenLeafClover.statsDesc: round(60% * chance) max and round(40% * chance)
 * min damage. These are display percentages, not a separate roll.
 */
export function thirteenLeafCloverDamagePercentages(level: number): { readonly max: number; readonly min: number } {
  const chance = thirteenLeafCloverAlterHeroDamageChance(level)
  return Object.freeze({
    max: Math.round(THIRTEEN_LEAF_CLOVER_MAX_CHANCE * 100 * chance),
    min: Math.round((1 - THIRTEEN_LEAF_CLOVER_MAX_CHANCE) * 100 * chance),
  })
}

/** ThirteenLeafClover.alterDamageRoll: one Float, 60% max / 40% min. */
export function thirteenLeafCloverAlterDamageRoll(rng: HeroDamageRandom, min: number, max: number): number {
  assertInteger(min, 'min')
  assertInteger(max, 'max')
  if (max < min) throw new RangeError('max must be >= min')
  return rng.Float() < THIRTEEN_LEAF_CLOVER_MAX_CHANCE ? max : min
}

/**
 * Hero.heroDamageIntRange: always draws the trinket-check Float; on a hit the
 * alterDamageRoll Float is the second draw, otherwise NormalIntRange draws its
 * own two Floats.
 */
export function thirteenLeafCloverHeroDamageIntRange(
  rng: HeroDamageRandom,
  min: number,
  max: number,
  level: number,
): number {
  assertInteger(min, 'min')
  assertInteger(max, 'max')
  if (max < min) throw new RangeError('max must be >= min')
  if (rng.Float() < thirteenLeafCloverAlterHeroDamageChance(level)) {
    return thirteenLeafCloverAlterDamageRoll(rng, min, max)
  }
  return rng.NormalIntRange(min, max)
}

/* -------------------------------------------------------------------------- */
/* MimicTooth                                                                */
/* -------------------------------------------------------------------------- */

/** MimicTooth.mimicChanceMultiplier: absent 1; otherwise 1.5 + 0.5*level. */
export function mimicToothMimicChanceMultiplier(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 1 : f32(1.5 + f32(0.5) * level)
}

/** MimicTooth.stealthyMimics: present at any level, including 0. */
export function mimicToothStealthyMimics(level: number): boolean {
  assertTrinketLevel(level)
  return level !== TRINKET_ABSENT_LEVEL
}

/** MimicTooth.ebonyMimicChance: absent 0; otherwise 0.125 + 0.125*level. */
export function mimicToothEbonyMimicChance(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(0.125 + f32(0.125) * level)
}

/** Generic `base * mimicChanceMultiplier` for room painters. */
export function mimicToothScaledChance(baseChance: number, level: number): number {
  if (!Number.isFinite(baseChance) || baseChance < 0) throw new RangeError('baseChance must be finite and >= 0')
  return f32(baseChance * mimicToothMimicChanceMultiplier(level))
}

/**
 * RegularLevel.createItems chest branch: `(mult - 1) / 4`. The Float is drawn
 * even when this is 0 (no trinket); the caller must preserve that draw.
 */
export function mimicToothRegularChestMimicChance(level: number): number {
  return f32((mimicToothMimicChanceMultiplier(level) - 1) / 4)
}

/** RegularLevel locked/upgradable chest: `1/10 * mult`. */
export function mimicToothLockedChestMimicChance(level: number): number {
  return f32(f32(1 / 10) * mimicToothMimicChanceMultiplier(level))
}

export type MimicRoomSite = 'suspicious' | 'treasury'

/** SuspiciousChestRoom 1/3, TreasuryRoom 1/5, both scaled by MimicTooth. */
export function mimicToothRoomMimicChance(site: MimicRoomSite, level: number): number {
  return site === 'suspicious'
    ? f32(f32(1 / 3) * mimicToothMimicChanceMultiplier(level))
    : f32(f32(1 / 5) * mimicToothMimicChanceMultiplier(level))
}

/**
 * CrystalVaultRoom composite: RatSkull at half effectiveness on the 1/10 base,
 * then full MimicTooth multiplier.
 */
export function crystalVaultAlternateChance(ratSkullLevel: number, mimicToothLevel: number): number {
  const ratChance = ratSkullScaledChance(f32(1 / 10), ratSkullLevel, true)
  return f32(ratChance * mimicToothMimicChanceMultiplier(mimicToothLevel))
}

/** Mimic.generatePrize: stealthy mimics add one extra Generator.randomUsingDefaults item. */
export function mimicToothExtraRewardItem(level: number): boolean {
  return mimicToothStealthyMimics(level)
}

/* -------------------------------------------------------------------------- */
/* WondrousResin                                                             */
/* -------------------------------------------------------------------------- */

/**
 * WondrousResin.positiveCurseEffectChance. `forcePositive` is the transient
 * static set while a bonus curse effect is being created; it wins even when
 * the trinket is absent.
 */
export function wondrousResinPositiveCurseChance(level: number, forcePositive = false): number {
  assertTrinketLevel(level)
  if (forcePositive) return 1
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(0.25 + f32(0.25) * level)
}

/** WondrousResin.extraCurseEffectChance: absent 0; otherwise 0.125 + 0.125*level. */
export function wondrousResinExtraCurseChance(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(0.125 + f32(0.125) * level)
}

/**
 * CursedWand.cursedZap / Wondrous proc: one Float for positiveOnly. The
 * `user == Dungeon.hero` guard is evaluated first, so a non-hero zap draws no
 * Float at all.
 */
export function wondrousResinPositiveOnlyRoll(
  rng: TrinketRandom,
  level: number,
  forcePositive = false,
  isHero = true,
): boolean {
  if (!isHero) return false
  return rng.Float() < wondrousResinPositiveCurseChance(level, forcePositive)
}

/** WildMagic / Wand bonus cursed zap: one Float for the extra zap chance. */
export function wondrousResinExtraCurseZapRoll(rng: TrinketRandom, level: number): boolean {
  return rng.Float() < wondrousResinExtraCurseChance(level)
}

/* -------------------------------------------------------------------------- */
/* EyeOfNewt                                                                 */
/* -------------------------------------------------------------------------- */

/** EyeOfNewt.visionRangeMultiplier: absent 1; otherwise 0.875 - 0.125*level. */
export function eyeOfNewtVisionRangeMultiplier(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 1 : f32(0.875 - f32(0.125) * level)
}

/** EyeOfNewt.mindVisionRange: absent 0; otherwise 2 + level. */
export function eyeOfNewtMindVisionRange(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : 2 + level
}

/** Level.viewDistance base: DARKNESS makes it 2, otherwise 8. */
export function levelBaseViewDistance(darknessChallenge: boolean): number {
  return darknessChallenge ? 2 : 8
}

/** ShadowCaster receives Math.round(base * visionRangeMultiplier). */
export function eyeOfNewtViewDistance(baseViewDistance: number, level: number): number {
  if (!Number.isFinite(baseViewDistance) || baseViewDistance < 0) {
    throw new RangeError('baseViewDistance must be finite and >= 0')
  }
  return Math.round(f32(baseViewDistance * eyeOfNewtVisionRangeMultiplier(level)))
}

export function eyeOfNewtLevelViewDistance(input: {
  readonly level: number
  readonly darknessChallenge: boolean
  readonly baseViewDistance?: number
}): number {
  return eyeOfNewtViewDistance(input.baseViewDistance ?? levelBaseViewDistance(input.darknessChallenge), input.level)
}

/* -------------------------------------------------------------------------- */
/* SaltCube                                                                  */
/* -------------------------------------------------------------------------- */

/** SaltCube.hungerGainMultiplier: absent 1; otherwise 1 / (1 + 0.25*(level+1)). */
export function saltCubeHungerGainMultiplier(level: number): number {
  assertTrinketLevel(level)
  if (level === TRINKET_ABSENT_LEVEL) return 1
  return f32(1 / f32(1 + f32(0.25) * (level + 1)))
}

/** SaltCube.healthRegenMultiplier: 0.84/0.73/0.66/0.60, absent 1. */
export function saltCubeHealthRegenMultiplier(level: number): number {
  assertTrinketLevel(level)
  switch (level) {
    case 0: return f32(0.84)
    case 1: return f32(0.73)
    case 2: return f32(0.66)
    case 3: return f32(0.6)
    default: return 1
  }
}

/** Hunger.act: hungerDelay = 1 (*1.5 Shadows) / hungerGainMultiplier. */
export function saltCubeHungerDelay(level: number, shadows: boolean): number {
  const base = shadows ? f32(1.5) : 1
  return f32(base / saltCubeHungerGainMultiplier(level))
}

/**
 * Regeneration: delay /= healthRegenMultiplier only when LockedFloor is not
 * present. (SaltCube deliberately turns itself off during locked boss floors.)
 */
export function saltCubeRegenerationDelay(
  level: number,
  baseDelay: number,
  lockedFloor: boolean,
): number {
  if (!Number.isFinite(baseDelay) || baseDelay <= 0) throw new RangeError('baseDelay must be finite and > 0')
  return lockedFloor ? baseDelay : f32(baseDelay / saltCubeHealthRegenMultiplier(level))
}

/**
 * WellFed: act spends TICK / hungerGainMultiplier while left-- once per act.
 * NO_FOOD divides the initial 450 by 3 first (150).
 */
export function saltCubeWellFedDurationTurns(
  level: number,
  baseTurns = 450,
  noFoodChallenge = false,
): number {
  if (!Number.isSafeInteger(baseTurns) || baseTurns < 0) throw new RangeError('baseTurns must be a non-negative integer')
  const left = noFoodChallenge ? Math.trunc(baseTurns / 3) : baseTurns
  return f32(left / saltCubeHungerGainMultiplier(level))
}

/* -------------------------------------------------------------------------- */
/* VialOfBlood                                                               */
/* -------------------------------------------------------------------------- */

/** VialOfBlood.delayBurstHealing. */
export function vialOfBloodDelayBurstHealing(level: number): boolean {
  assertTrinketLevel(level)
  return level !== TRINKET_ABSENT_LEVEL
}

/** VialOfBlood.totalHealMultiplier: absent 1; otherwise 1 + 0.125*(level+1). */
export function vialOfBloodTotalHealMultiplier(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 1 : f32(1 + f32(0.125) * (level + 1))
}

/**
 * VialOfBlood.maxHealPerTurn(level, hero.HT). Absent -> full HT (no cap).
 * 0: 4+15%, 1: 3+10%, 2: 2+7%, 3: 1+5% of max HP.
 */
export function vialOfBloodMaxHealPerTurn(level: number, heroMaxHp: number): number {
  assertTrinketLevel(level)
  if (!Number.isSafeInteger(heroMaxHp) || heroMaxHp <= 0) throw new RangeError('heroMaxHp must be a positive integer')
  if (level === TRINKET_ABSENT_LEVEL) return heroMaxHp
  switch (level) {
    case 0: return 4 + Math.round(f32(0.15) * heroMaxHp)
    case 1: return 3 + Math.round(f32(0.10) * heroMaxHp)
    case 2: return 2 + Math.round(f32(0.07) * heroMaxHp)
    case 3: default: return 1 + Math.round(f32(0.05) * heroMaxHp)
  }
}

export type VialOfBloodPotionHealingResult =
  | { readonly mode: 'pharmacophobia'; readonly poisonAmount: number; readonly vialApplied: false }
  | {
    readonly mode: 'healing'
    readonly amount: number
    readonly percentPerTick: number
    readonly limitingLevel: number
    readonly maxHealPerTurn: number | null
    readonly vialApplied: boolean
  }

export interface VialOfBloodPotionHealingInput {
  readonly level: number
  readonly heroMaxHp: number
  readonly heroLevel: number
  readonly challengesMask: ChallengeMask
}

/**
 * PotionOfHealing.heal order. NO_HEALING replaces the heal entirely with
 * pharmacophobia poison (4 + hero.lvl/2), so the vial never applies.
 * Otherwise `(int)(0.8f*HT + 14)` becomes the Healing amount, then the vial
 * multiplies and caps each tick.
 */
export function vialOfBloodPotionHealing(
  input: VialOfBloodPotionHealingInput,
): VialOfBloodPotionHealingResult {
  assertTrinketLevel(input.level)
  assertInteger(input.heroMaxHp, 'heroMaxHp', 1)
  assertInteger(input.heroLevel, 'heroLevel')
  if (isChallenged(input.challengesMask, CHALLENGE_BITS.NO_HEALING)) {
    return Object.freeze({
      mode: 'pharmacophobia' as const,
      poisonAmount: 4 + Math.trunc(input.heroLevel / 2),
      vialApplied: false as const,
    })
  }
  const baseAmount = Math.trunc(f32(f32(0.8) * input.heroMaxHp + 14))
  const vial = vialOfBloodDelayBurstHealing(input.level)
  const amount = vial ? Math.round(f32(baseAmount * vialOfBloodTotalHealMultiplier(input.level))) : baseAmount
  return Object.freeze({
    mode: 'healing' as const,
    amount,
    percentPerTick: f32(0.25),
    limitingLevel: vial ? input.level : TRINKET_ABSENT_LEVEL,
    maxHealPerTurn: vial ? vialOfBloodMaxHealPerTurn(input.level, input.heroMaxHp) : null,
    vialApplied: vial,
  })
}

export type VialOfBloodWellWaterResult =
  | { readonly mode: 'instant'; readonly amount: number; readonly vialApplied: false }
  | {
    readonly mode: 'delayed'
    readonly amount: number
    readonly maxHealPerTurn: number
    readonly limitingLevel: number
    readonly vialApplied: true
  }

/** WaterOfHealth.affectHero: full HT, or delayed healing with the vial. */
export function vialOfBloodWellWater(input: {
  readonly level: number
  readonly heroMaxHp: number
}): VialOfBloodWellWaterResult {
  assertTrinketLevel(input.level)
  assertInteger(input.heroMaxHp, 'heroMaxHp', 1)
  if (!vialOfBloodDelayBurstHealing(input.level)) {
    return Object.freeze({ mode: 'instant' as const, amount: input.heroMaxHp, vialApplied: false as const })
  }
  return Object.freeze({
    mode: 'delayed' as const,
    amount: Math.round(f32(input.heroMaxHp * vialOfBloodTotalHealMultiplier(input.level))),
    maxHealPerTurn: vialOfBloodMaxHealPerTurn(input.level, input.heroMaxHp),
    limitingLevel: input.level,
    vialApplied: true as const,
  })
}

/**
 * Healing.healingThisTick with the vial cap. Upstream gate(1, round(left *
 * percent) + flat, left), then caps at maxHealPerTurn when the Healing buff's
 * `bloodVialLimitingLevel` is not -1. That field is set by setHeal(...,
 * applyVialEffect): a Healing buff created without the vial effect has no cap.
 */
export function vialOfBloodHealingTick(input: {
  /** Healing.bloodVialLimitingLevel: -1 means no vial cap. */
  readonly limitingLevel: number
  readonly remaining: number
  readonly percentPerTick: number
  readonly flatPerTick: number
  readonly heroMaxHp: number
}): number {
  assertTrinketLevel(input.limitingLevel)
  assertInteger(input.remaining, 'remaining')
  if (!Number.isFinite(input.percentPerTick) || !Number.isFinite(input.flatPerTick)) {
    throw new RangeError('healing percentages must be finite')
  }
  if (input.remaining <= 0) return 0
  const raw = Math.round(f32(input.remaining * input.percentPerTick)) + input.flatPerTick
  let heal = Math.min(Math.max(1, raw), input.remaining)
  if (input.limitingLevel !== TRINKET_ABSENT_LEVEL) {
    heal = Math.min(heal, vialOfBloodMaxHealPerTurn(input.limitingLevel, input.heroMaxHp))
  }
  return heal
}

/**
 * Waterskin.AC_DRINK: dropsNeeded = missingHealthPercent / 0.05; only when
 * >1.01 and the vial is present is it divided by the totalHealMultiplier.
 * Shielding Dew adds the missing barrier fraction back as extra drops.
 */
export function vialOfBloodWaterskinDropsNeeded(input: {
  readonly level: number
  readonly missingHealthPercent: number
  /** Barrier state for `Talent.SHIELDING_DEW`; omit when the talent is absent. */
  readonly shield?: { readonly talentPoints: number; readonly currentShield: number; readonly heroMaxHp: number }
}): { readonly dropsNeeded: number; readonly dropsToConsume: number } {
  if (!Number.isFinite(input.missingHealthPercent) || input.missingHealthPercent < 0) {
    throw new RangeError('missingHealthPercent must be finite and >= 0')
  }
  assertTrinketLevel(input.level)
  let dropsNeeded = f32(input.missingHealthPercent / f32(0.05))
  if (dropsNeeded > f32(1.01) && vialOfBloodDelayBurstHealing(input.level)) {
    dropsNeeded = f32(dropsNeeded / vialOfBloodTotalHealMultiplier(input.level))
  }
  if (input.shield && input.shield.talentPoints > 0) {
    const maxShield = Math.round(f32(input.shield.heroMaxHp * f32(0.2) * input.shield.talentPoints))
    if (maxShield > 0) {
      const missingShieldPercent = f32(f32(1 - f32(input.shield.currentShield / maxShield)) * f32(f32(0.2) * input.shield.talentPoints))
      if (missingShieldPercent > 0) dropsNeeded = f32(dropsNeeded + f32(missingShieldPercent / f32(0.05)))
    }
  }
  // `(int)Math.ceil(x - 0.01f)` in WaterOfHealth-free code: the int cast turns
  // the -0 of a tiny negative into a plain 0.
  return Object.freeze({ dropsNeeded, dropsToConsume: Math.ceil(dropsNeeded - f32(0.01)) + 0 })
}

/* -------------------------------------------------------------------------- */
/* ShardOfOblivion                                                           */
/* -------------------------------------------------------------------------- */

export const SHARD_OF_OBLIVION_TRACKER_DURATION = 50

export interface ShardUnidentifiedEquipment {
  readonly weapon: boolean
  readonly secondWep: boolean
  readonly armor: boolean
  readonly ring: boolean
  readonly misc: boolean
  /** Buff ShardOfOblivion.WandUseTracker active. */
  readonly wandUseTracker: boolean
  /** Buff ShardOfOblivion.ThrownUseTracker active. */
  readonly thrownUseTracker: boolean
}

/** Number of worn/used unidentified equipment slots counted by the shard. */
export function shardOfOblivionUnidentifiedCount(worn: ShardUnidentifiedEquipment): number {
  let count = 0
  if (worn.weapon) count++
  if (worn.secondWep) count++
  if (worn.armor) count++
  if (worn.ring) count++
  if (worn.misc) count++
  if (worn.wandUseTracker) count++
  if (worn.thrownUseTracker) count++
  return count
}

/**
 * ShardOfOblivion.lootChanceMultiplier: absent 1; otherwise 1 + 0.2 * min(count,
 * level+1). This is a drop-chance multiplier added to Mob.lootChance's
 * dropBonus, not a replacement for RingOfWealth/BountyHunter.
 */
export function shardOfOblivionLootChanceMultiplier(input: {
  readonly level: number
  readonly worn: ShardUnidentifiedEquipment
}): number {
  assertTrinketLevel(input.level)
  if (input.level === TRINKET_ABSENT_LEVEL) return 1
  const counted = Math.min(shardOfOblivionUnidentifiedCount(input.worn), input.level + 1)
  return f32(1 + f32(0.2) * counted)
}

/** ShardOfOblivion.passiveIDDisabled: present at any level, including 0. */
export function shardOfOblivionPassiveIdDisabled(level: number): boolean {
  assertTrinketLevel(level)
  return level !== TRINKET_ABSENT_LEVEL
}

export interface ShardManualIdentifyInput {
  readonly kind: 'weapon' | 'armor' | 'ring' | 'wand' | 'other'
  readonly equipped: boolean
  readonly readyToIdentify: boolean
  readonly adventurersIntuitionPoints?: number
  readonly veteransIntuitionPoints?: number
  readonly thiefsIntuitionPoints?: number
}

/**
 * ShardOfOblivion.identifySelector: a ready weapon/armor/ring can be
 * identified, and the matching 2-point intuition talent makes an equipped
 * item ready. Wands only need readyToIdentify.
 */
export function shardOfOblivionCanIdentify(input: ShardManualIdentifyInput): boolean {
  switch (input.kind) {
    case 'weapon':
      return input.readyToIdentify || (input.equipped && (input.adventurersIntuitionPoints ?? 0) === 2)
    case 'armor':
      return input.readyToIdentify || (input.equipped && (input.veteransIntuitionPoints ?? 0) === 2)
    case 'ring':
      return input.readyToIdentify || (input.equipped && (input.thiefsIntuitionPoints ?? 0) === 2)
    case 'wand':
      return input.readyToIdentify
    case 'other':
    default:
      return false
  }
}

/* -------------------------------------------------------------------------- */
/* ChaoticCenser                                                             */
/* -------------------------------------------------------------------------- */

export const CENSER_TRACKER_INITIAL_LEFT = 2147483647
export const CENSER_GAS_SPEWER_SAVE_FIELDS: readonly string[] = Object.freeze([
  'cell',
  'depth',
  'branch',
  'gas_type',
  'gas_quantity',
])

export interface CenserGasSpewerState {
  readonly cell: number
  readonly depth: number
  readonly branch: number
  readonly gas: CenserGas
  readonly quantity: number
}

/**
 * GasSpewer.act only seeds the blob when the hero is still on the same depth
 * and branch; otherwise it detaches without a blob. The cooldown/VFX/blob seed
 * itself is owned by the gas system.
 */
export function chaoticCenserGasSpewerShouldSeed(
  state: CenserGasSpewerState,
  depth: number,
  branch: number,
): boolean {
  return state.depth === depth && state.branch === branch
}

export type CenserGas =
  | 'toxic'
  | 'confusion'
  | 'stench'
  | 'storm-cloud'
  | 'smoke-screen'
  | 'regrowth'
  | 'inferno'
  | 'blizzard'
  | 'corrosive'

export type CenserGasCategory = 'common' | 'uncommon' | 'rare'

export interface CenserGasDefinition {
  readonly gas: CenserGas
  readonly upstreamClass: string
  readonly quantity: number
}

/**
 * Insertion order is the Web default. Upstream stores these in HashMap<Class,
 * Float>, whose iteration order is JVM-identity-dependent; callers that need a
 * specific observed order can pass it to selectChaoticCenserGas.
 */
export const CHAOTIC_CENSER_GASES: Readonly<Record<CenserGasCategory, readonly CenserGasDefinition[]>> = Object.freeze({
  common: Object.freeze([
    Object.freeze({ gas: 'toxic' as const, upstreamClass: 'ToxicGas', quantity: 300 }),
    Object.freeze({ gas: 'confusion' as const, upstreamClass: 'ConfusionGas', quantity: 300 }),
    Object.freeze({ gas: 'stench' as const, upstreamClass: 'StenchGas', quantity: 200 }),
  ]),
  uncommon: Object.freeze([
    Object.freeze({ gas: 'storm-cloud' as const, upstreamClass: 'StormCloud', quantity: 300 }),
    Object.freeze({ gas: 'smoke-screen' as const, upstreamClass: 'SmokeScreen', quantity: 300 }),
    Object.freeze({ gas: 'regrowth' as const, upstreamClass: 'Regrowth', quantity: 200 }),
  ]),
  rare: Object.freeze([
    Object.freeze({ gas: 'inferno' as const, upstreamClass: 'Inferno', quantity: 300 }),
    Object.freeze({ gas: 'blizzard' as const, upstreamClass: 'Blizzard', quantity: 300 }),
    Object.freeze({ gas: 'corrosive' as const, upstreamClass: 'CorrosiveGas', quantity: 200 }),
  ]),
})

/** GAS_CAT_CHANCES[0..3] = {80,10,10}, {67,13,20}, {54,16,30}, {40,20,40}. */
export const CHAOTIC_CENSER_GAS_CATEGORY_CHANCES: readonly (readonly number[])[] = Object.freeze([
  Object.freeze([80, 10, 10]),
  Object.freeze([67, 13, 20]),
  Object.freeze([54, 16, 30]),
  Object.freeze([40, 20, 40]),
])

/** ChaoticCenser.averageTurnsUntilGas: absent -1; otherwise 300 / (level+1). */
export function chaoticCenserAverageTurnsUntilGas(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? -1 : 300 / (level + 1)
}

const GAS_CATEGORY_ORDER: readonly CenserGasCategory[] = Object.freeze(['common', 'uncommon', 'rare'])

function gasDefinition(category: CenserGasCategory, gas: CenserGas): CenserGasDefinition {
  const found = CHAOTIC_CENSER_GASES[category].find(entry => entry.gas === gas)
  if (!found) throw new RangeError(`gas ${gas} is not in the ${category} censer group`)
  return found
}

export interface SelectCenserGasInput {
  readonly rng: TrinketRandom
  readonly level: number
  /** Regeneration.regenOn(); false adds the Regrowth avoidance redraw. */
  readonly regenOn: boolean
  /** Optional explicit HashMap iteration order per category. */
  readonly order?: Partial<Record<CenserGasCategory, readonly CenserGas[]>>
}

export interface SelectedCenserGas {
  readonly gas: CenserGas
  readonly quantity: number
  readonly category: CenserGasCategory
}

/**
 * ChaoticCenser.produceGas gas selection:
 *   1. Random.chances(GAS_CAT_CHANCES[level]).
 *   2. do Random.element(keys) while (!regenOn && gas == Regrowth).
 * Returns null before drawing when the trinket is absent/out of range.
 */
export function selectChaoticCenserGas(input: SelectCenserGasInput): SelectedCenserGas | null {
  assertTrinketLevel(input.level)
  if (input.level === TRINKET_ABSENT_LEVEL) return null
  const categoryIndex = input.rng.chances(CHAOTIC_CENSER_GAS_CATEGORY_CHANCES[input.level]!)
  const category = GAS_CATEGORY_ORDER[categoryIndex]
  if (!category) return null
  const order = input.order?.[category]
  const definitions = order
    ? order.map(gas => gasDefinition(category, gas))
    : CHAOTIC_CENSER_GASES[category]
  if (definitions.length === 0) throw new RangeError(`censer ${category} gas group is empty`)
  let chosen: CenserGasDefinition | undefined
  let guard = 0
  do {
    chosen = definitions[input.rng.Int(definitions.length)]
    if (++guard > 10_000) throw new Error('censer Regrowth avoidance did not terminate')
  } while (!input.regenOn && chosen?.gas === 'regrowth')
  if (!chosen) throw new Error('censer gas selection failed')
  return Object.freeze({ gas: chosen.gas, quantity: chosen.quantity, category })
}

export interface CenserTargetGeometry {
  readonly width: number
  readonly solid: readonly boolean[]
  readonly heroPos: number
  readonly targetPos: number
  /** Already filtered by heroFOV and PathFinder distance 2..6. */
  readonly candidateCells: readonly number[]
}

function levelChebyshevDistance(width: number, a: number, b: number): number {
  const ax = a % width
  const ay = Math.trunc(a / width)
  const bx = b % width
  const by = Math.trunc(b / width)
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by))
}

function levelTrueDistance(width: number, a: number, b: number): number {
  const ax = a % width
  const ay = Math.trunc(a / width)
  const bx = b % width
  const by = Math.trunc(b / width)
  return Math.sqrt(Math.abs(ax - bx) ** 2 + Math.abs(ay - by) ** 2)
}

function assertCenserGeometry(input: CenserTargetGeometry): void {
  assertInteger(input.width, 'width', 1)
  if (!Array.isArray(input.solid) || input.solid.length === 0) throw new RangeError('solid must be a non-empty boolean[]')
  assertInteger(input.heroPos, 'heroPos')
  assertInteger(input.targetPos, 'targetPos')
  if (input.heroPos >= input.solid.length || input.targetPos >= input.solid.length) {
    throw new RangeError('heroPos/targetPos must be inside solid')
  }
  if (!Array.isArray(input.candidateCells)) throw new RangeError('candidateCells must be an array')
}

/**
 * ChaoticCenser.produceGas target weighting. `candidateCells` is already the
 * upstream heroFOV + PathFinder distance 2..6 set. The target is nudged toward
 * the hero when trueDistance >= 4, then cells closest to the target get weight
 * 8, within one tile weight 1, everything else 0.
 */
export function chaoticCenserTargetWeights(
  input: CenserTargetGeometry,
): readonly { readonly cell: number; readonly weight: number }[] {
  assertCenserGeometry(input)
  let target = input.targetPos
  if (levelTrueDistance(input.width, input.targetPos, input.heroPos) >= 4) {
    const width = input.width
    const neighbours = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]
    for (const offset of neighbours) {
      // Upstream checks solid[targetpos+i] but compares trueDistance(target.pos+i).
      while (target + offset >= 0
        && target + offset < input.solid.length
        && input.targetPos + offset >= 0
        && input.targetPos + offset < input.solid.length
        && !input.solid[target + offset]
        && levelTrueDistance(input.width, input.targetPos + offset, input.heroPos) < levelTrueDistance(input.width, target, input.heroPos)) {
        target = input.targetPos + offset
      }
    }
  }
  const seen = new Set<number>()
  const candidates: number[] = []
  for (const cell of input.candidateCells) {
    if (!Number.isSafeInteger(cell) || cell < 0 || cell >= input.solid.length) {
      throw new RangeError(`candidate cell out of range: ${String(cell)}`)
    }
    if (!seen.has(cell)) {
      seen.add(cell)
      candidates.push(cell)
    }
  }
  if (candidates.length === 0) return Object.freeze([])
  let closest = Number.POSITIVE_INFINITY
  for (const cell of candidates) {
    closest = Math.min(closest, levelChebyshevDistance(input.width, cell, target))
  }
  return Object.freeze(candidates.map(cell => {
    const distance = levelChebyshevDistance(input.width, cell, target)
    const weight = distance === closest ? 8 : distance - closest <= 1 ? 1 : 0
    return Object.freeze({ cell, weight })
  }))
}

/** Random.chances over the weighted candidate map. Empty candidates draw nothing. */
export function chaoticCenserTargetCell(rng: TrinketRandom, input: CenserTargetGeometry): number | null {
  const weights = chaoticCenserTargetWeights(input)
  if (weights.length === 0) return null
  const index = rng.chances(weights.map(entry => entry.weight))
  return index < 0 ? null : weights[index]!.cell
}

export interface ChaoticCenserProduceGasInput {
  readonly rng: TrinketRandom
  readonly level: number
  readonly regenOn: boolean
  readonly order?: Partial<Record<CenserGasCategory, readonly CenserGas[]>>
  readonly target: CenserTargetGeometry
}

export interface ChaoticCenserProduceGasResult {
  readonly gas: CenserGas
  readonly quantity: number
  readonly category: CenserGasCategory
  readonly cell: number | null
  readonly spawned: boolean
}

/**
 * ChaoticCenser.produceGas with the level/target supplied by the caller.
 * Gas selection draws first; target selection only draws when candidates exist.
 */
export function chaoticCenserProduceGas(
  input: ChaoticCenserProduceGasInput,
): ChaoticCenserProduceGasResult | null {
  const gas = selectChaoticCenserGas({ rng: input.rng, level: input.level, regenOn: input.regenOn, order: input.order })
  if (!gas) return null
  const cell = chaoticCenserTargetCell(input.rng, input.target)
  return Object.freeze({
    gas: gas.gas,
    quantity: gas.quantity,
    category: gas.category,
    cell,
    spawned: cell !== null,
  })
}

export interface CenserTrackerTickInput {
  readonly rng: TrinketRandom
  readonly level: number
  readonly left: number
  /** TargetHealthIndicator target passes the enemy/active/non-passive checks. */
  readonly targetValid: boolean
  /** Runs produceGas; must use the same rng and return whether gas spawned. */
  readonly produceGas: () => boolean
}

export interface CenserTrackerTickResult {
  readonly left: number
  readonly delay: number
  readonly gasProduced: boolean
}

/**
 * ChaoticCenser.CenserGasTracker.act:
 *   - absent: spend NormalIntRange(1,5), left unchanged.
 *   - left > avg*1.2: left = IntRange(floor(avg*.833), floor(avg*1.2)).
 *   - left <= 0 + valid target: produceGas(); on success left += IntRange(floor(avg*.9), floor(avg*1.1)).
 *   - delay = NormalIntRange(1,3); left = (int)max(left-delay, -avg/3f).
 * The buff's dead `safeAreaDelay = 100` field is not used by upstream.
 */
export function chaoticCenserTrackerTick(input: CenserTrackerTickInput): CenserTrackerTickResult {
  assertTrinketLevel(input.level)
  if (!Number.isSafeInteger(input.left)) throw new RangeError('left must be an integer')
  const avgTurns = chaoticCenserAverageTurnsUntilGas(input.level)
  if (avgTurns === -1) {
    return Object.freeze({ left: input.left, delay: input.rng.NormalIntRange(1, 5), gasProduced: false })
  }
  let left = input.left
  if (left > f32(avgTurns * f32(1.2))) {
    left = input.rng.IntRange(Math.trunc(f32(avgTurns * f32(0.833))), Math.trunc(f32(avgTurns * f32(1.2))))
  }
  let gasProduced = false
  if (left <= 0 && input.targetValid && input.produceGas()) {
    gasProduced = true
    left += input.rng.IntRange(Math.trunc(f32(avgTurns * f32(0.9))), Math.trunc(f32(avgTurns * f32(1.1))))
  }
  const delay = input.rng.NormalIntRange(1, 3)
  left = Math.trunc(Math.max(left - delay, -avgTurns / 3))
  return Object.freeze({ left, delay, gasProduced })
}

/* -------------------------------------------------------------------------- */
/* FerretTuft                                                                */
/* -------------------------------------------------------------------------- */

/** FerretTuft.evasionMultiplier: absent 1; otherwise 1 + 0.125*(level+1). */
export function ferretTuftEvasionMultiplier(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 1 : f32(1 + f32(0.125) * (level + 1))
}

/** Char.attack defRoll *= FerretTuft.evasionMultiplier() for every character. */
export function ferretTuftDefenseRoll(defRoll: number, level: number): number {
  if (!Number.isFinite(defRoll)) throw new RangeError('defRoll must be finite')
  return f32(defRoll * ferretTuftEvasionMultiplier(level))
}

/* -------------------------------------------------------------------------- */
/* CrackedSpyglass                                                           */
/* -------------------------------------------------------------------------- */

/** CrackedSpyglass.extraLootChance: absent 0; otherwise 0.375*(level+1). */
export function crackedSpyglassExtraLootChance(level: number): number {
  assertTrinketLevel(level)
  return level === TRINKET_ABSENT_LEVEL ? 0 : f32(f32(0.375) * (level + 1))
}

export interface CrackedSpyglassExtraLootInput<T> {
  readonly rng: TrinketRandom
  readonly level: number
  /** Must call Generator.randomUsingDefaults() on the same rng. */
  readonly generateItem: () => T
}

export interface CrackedSpyglassExtraLootResult<T> {
  readonly chance: number
  readonly count: number
  readonly items: readonly T[]
  /** Upstream sets `Heap.hidden = true` for every extra item. */
  readonly hidden: true
}

/**
 * RegularLevel.createItems extra-spyglass block:
 *   push(Random.Long()); items = (int)(Float() + extraLootChance());
 *   repeat items { hidden drop = Generator.randomUsingDefaults(); } pop().
 * The pushed generator must also produce the items, hence the callback runs
 * before the pop.
 */
export function crackedSpyglassExtraLoot<T>(
  input: CrackedSpyglassExtraLootInput<T>,
): CrackedSpyglassExtraLootResult<T> {
  const chance = crackedSpyglassExtraLootChance(input.level)
  return runInPushedLongGenerator(input.rng, () => {
    const count = Math.trunc(f32(input.rng.Float() + chance))
    const items: T[] = []
    for (let i = 0; i < count; i++) items.push(input.generateItem())
    return Object.freeze({ chance, count, items: Object.freeze(items), hidden: true as const })
  })
}

/* -------------------------------------------------------------------------- */
/* Runtime lookup helpers (passive carried semantics)                        */
/* -------------------------------------------------------------------------- */

/**
 * Upstream `Trinket.trinketLevel` calls
 * `Dungeon.hero.belongings.getItem(trinketType)`; `Belongings` iterates the
 * backpack (and the worn slots) and returns the first matching class. Trinkets
 * are not EquipableItem and have no slot, so carrying one anywhere in the
 * inventory activates it and dropping it deactivates it.
 *
 * `level` is `buffedLvl()`: a cursed trinket is one level lower. Trinkets never
 * generate cursed upstream, but a developer-spawned cursed instance must still
 * follow Item.buffedLvl.
 */
export function trinketCarriedLevel(items: readonly ItemState[], ownerId: number, id: TrinketId): number {
  const item = items.find(entry =>
    entry.typeId === id
    && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped')
    && entry.location.ownerId === ownerId,
  )
  if (!item) return TRINKET_ABSENT_LEVEL
  return item.cursed ? item.level - 1 : item.level
}

/** Every carried trinket instance owned by `ownerId`, in inventory order. */
export function carriedTrinkets(
  items: readonly ItemState[],
  ownerId: number,
): readonly (ItemState & { readonly typeId: TrinketId })[] {
  return items.filter((entry): entry is ItemState & { readonly typeId: TrinketId } =>
    isTrinketId(entry.typeId)
    && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped')
    && entry.location.ownerId === ownerId,
  )
}

/** `Trinket.UpgradeTrinket` is an Alchemy recipe, not an item action. */
export const TRINKET_UPGRADE_RECIPE_ID = 'trinket-upgrade'

/* -------------------------------------------------------------------------- */
/* Integration manifest and explicit gaps                                    */
/* -------------------------------------------------------------------------- */

export type TrinketIntegrationStatus = 'formula-ready' | 'engine-not-wired' | 'gap'

export interface TrinketIntegrationPoint {
  readonly id: string
  readonly engine: string
  readonly upstream: string
  readonly api: string
  readonly status: TrinketIntegrationStatus
}

/**
 * Engine/Generator touch points for this batch. `formula-ready` means the pure
 * rule exists here and has an explicit input surface; `engine-not-wired` means
 * the owning engine module must still call it. No entry is registered content.
 */
export const TRINKET_INTEGRATION_POINTS: readonly TrinketIntegrationPoint[] = Object.freeze([
  Object.freeze({
    id: 'generator-category',
    engine: 'src/game/item-generator.ts',
    upstream: 'items/Generator.java Category.TRINKET / defaultProbs / random(TRINKET)',
    api: 'TRINKET_CLASS_ORDER, TRINKET_GENERATOR_DEFAULT_PROBS, TRINKET_GENERATOR_CATEGORY_WEIGHTS, fillTrinketCatalystOptions',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'generator-catalyst-quota',
    engine: 'src/game/loot-generation.ts + Level.create/RegularLevel.createItems',
    upstream: 'Dungeon.trinketCataNeeded, Level.create itemsToSpawn, RegularLevel locked chest + GoldenKey',
    api: 'trinketCatalystNeeded, TRINKET_CATALYST_RECIPE_COST, TRINKET_CATALYST_OPTION_COUNT, TRINKET_CATALYST_GUIDE_PAGE',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'generator-exotic',
    engine: 'src/game/item-generator.ts (exoticCrystalsLevel) + Mob.createLoot + room rewards',
    upstream: 'Generator.random/randomUsingDefaults, Mob.createLoot, CrystalPathRoom, SecretLibrary/Laboratory',
    api: 'exoticCrystalsConsumableChance, exoticCrystalsConversionRoll, exoticCrystalsChoose',
    status: 'formula-ready',
  }),

  Object.freeze({
    id: 'quest-parchment',
    engine: 'Ghost quest / Blacksmith quest reward generation',
    upstream: 'Ghost.Quest, Blacksmith.Quest',
    api: 'parchmentScrapEnchantChanceMultiplier, parchmentScrapGhostEnchantChance, parchmentScrapBlacksmithEnchantChance',
    status: 'engine-not-wired',
  }),  Object.freeze({
    id: 'generator-parchment',
    engine: 'src/game/item-generator-equipment.ts equipment factory',
    upstream: 'Weapon.random, Armor.random, MissileWeapon.random',
    api: 'parchmentScrapAffixThresholds, parchmentScrapAffixRoll',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'loot-mimic',
    engine: 'loot-generation + generation room painters + mob spawn',
    upstream: 'RegularLevel.createItems/traps, SuspiciousChestRoom, TreasuryRoom, CrystalVaultRoom, Mimic.generatePrize',
    api: 'mimicToothMimicChanceMultiplier, mimicToothRegularChestMimicChance, mimicToothLockedChestMimicChance, mimicToothRoomMimicChance, crystalVaultAlternateChance, mimicToothEbonyMimicChance, mimicToothExtraRewardItem',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'loot-rat-skull',
    engine: 'mob-spawner / mob-specials',
    upstream: 'MobSpawner.swapMobAlts, Piranha/Elemental/Wraith/Statue.random, CrystalVaultRoom',
    api: 'ratSkullMobSpawnAltChance, ratSkullWraithAltChance, ratSkullArmoredStatueChance, ratSkullScaledChance, crystalVaultAlternateChance',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'loot-petrified-seed',
    engine: 'src/game/terrain.ts / HighGrass trample',
    upstream: 'levels/features/HighGrass.java',
    api: 'petrifiedSeedGrassLootMultiplier, petrifiedSeedStoneInsteadOfSeedChance, petrifiedSeedGrassLoot',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'loot-spyglass',
    engine: 'loot-generation extra items',
    upstream: 'RegularLevel.createItems extra spyglass loot',
    api: 'crackedSpyglassExtraLootChance, crackedSpyglassExtraLoot',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'loot-shard',
    engine: 'src/game/combat.ts / mob loot',
    upstream: 'Mob.lootChance + ShardOfOblivion.lootChanceMultiplier',
    api: 'shardOfOblivionLootChanceMultiplier, shardOfOblivionUnidentifiedCount, shardOfOblivionPassiveIdDisabled, shardOfOblivionCanIdentify',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'generation-feeling',
    engine: 'src/game/generation.ts level feeling',
    upstream: 'Level.create default feeling branch, MossyClump/TrapMechanism.getNextFeeling',
    api: 'mossyClumpOverrideNormalLevelChance, trapMechanismOverrideNormalLevelChance, rollTrinketLevelFeeling, nextMossyClumpFeeling, nextTrapMechanismFeeling',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'generation-traps',
    engine: 'room painters / trap placement',
    upstream: 'RegularPainter.placeTraps, BurnedRoom, SecretSummoningRoom',
    api: 'trapMechanismRevealHiddenTrapChance, trapMechanismRevealPlan',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'respawn-sundial',
    engine: 'scheduler / Level.respawnCooldown',
    upstream: 'Level.respawnCooldown, DimensionalSundial.spawnMultiplierAtCurrentTime',
    api: 'dimensionalSundialSpawnMultiplierAtHour, dimensionalSundialRespawnCooldown',
    status: 'engine-not-wired',
  }),
  Object.freeze({
    id: 'combat-clover',
    engine: 'combat.ts hero damage, CRUSH AOE, engine-wands zap damage, wand-frost, cleric-spells Guiding Light/Smite',
    upstream: 'Hero.heroDamageIntRange, ThirteenLeafClover.alterDamageRoll',
    api: 'thirteenLeafCloverHeroDamageIntRange',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'combat-ferret',
    engine: 'src/game/combat.ts hit/evasion',
    upstream: 'Char.attack, Stone glyph evasion',
    api: 'ferretTuftEvasionMultiplier, ferretTuftDefenseRoll',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'survival-salt',
    engine: 'src/game/survival.ts Hunger/Regeneration, WellFed',
    upstream: 'Hunger.act, Regeneration.act, WellFed.act',
    api: 'saltCubeHungerGainMultiplier, saltCubeHealthRegenMultiplier, saltCubeHungerDelay, saltCubeRegenerationDelay, saltCubeWellFedDurationTurns',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'survival-vial',
    engine: 'src/game/survival.ts Healing + consumables',
    upstream: 'Healing.setHeal/healingThisTick, PotionOfHealing, Waterskin, Dewdrop, WaterOfHealth',
    api: 'vialOfBloodPotionHealing, vialOfBloodWellWater, vialOfBloodHealingTick, vialOfBloodWaterskinDropsNeeded',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'magic-wondrous',
    engine: 'wand/curse effect resolution',
    upstream: 'CursedWand.cursedZap, Wand, WildMagic, MindForm, ElementalStrike, Wondrous curse',
    api: 'wondrousResinPositiveCurseChance, wondrousResinExtraCurseChance, wondrousResinPositiveOnlyRoll, wondrousResinExtraCurseZapRoll',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'vision-eye',
    engine: 'field-of-view / mind vision',
    upstream: 'Level.fieldOfView, Level.mindVision',
    api: 'eyeOfNewtVisionRangeMultiplier, eyeOfNewtMindVisionRange, eyeOfNewtViewDistance, levelBaseViewDistance',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'censer-gas',
    engine: 'gas blobs / cursed effects / targeting',
    upstream: 'ChaoticCenser.produceGas, CenserGasTracker, GasSpewer',
    api: 'selectChaoticCenserGas, chaoticCenserTargetWeights, chaoticCenserTargetCell, chaoticCenserProduceGas, chaoticCenserTrackerTick',
    status: 'formula-ready',
  }),
  Object.freeze({
    id: 'save-state',
    engine: 'engine save/restore',
    upstream: 'Trinket.store/restore, MossyClump/TrapMechanism feels+shuffles, TrinketCatalyst.rolled_trinkets',
    api: 'TrinketSaveState, createTrinketSaveState, serializeTrinketSaveState, restoreTrinketSaveState, TRINKET_SAVE_FIELDS',
    status: 'formula-ready',
  }),
])

export interface TrinketPortGap {
  readonly area: string
  readonly upstream: string
  readonly missing: string
}

/**
 * Behavior not delivered by the current batch. These are real gaps, not
 * percentages: the formula may be present while the owning system (UI, gas
 * blobs, mob spawning, challenges) is absent. Registration and passive carry
 * are implemented now; do not infer the remaining gaps from this list.
 */
export const TRINKET_PORT_GAPS: readonly TrinketPortGap[] = Object.freeze([
  Object.freeze({
    area: 'level-feeling',
    upstream: 'Level.create feeling branch',
    missing: 'generation.ts does not roll the pre-build feeling (Int(14) + two Floats); MossyClump/TrapMechanism override queues and their saved feels/shuffles cannot be consumed by a generated floor.',
  }),
  Object.freeze({
    area: 'trap-visibility',
    upstream: 'RegularPainter / BurnedRoom / SecretSummoningRoom',
    missing: 'Room painters do not call trapMechanismRevealPlan; secret-trap levels and the TRAPS-feeling 5x visible extras are not wired.',
  }),
  Object.freeze({
    area: 'rat-skull-mobs',
    upstream: 'MobSpawner.swapMobAlts, Piranha/Elemental/Wraith/Statue.random, CrystalVaultRoom',
    missing: 'Unpromoted rare/exotic variants are replaced by their base mob in bootstrap: armored-brute, senior, acidic, bandit, spectral-necromancer and wraith. albino, hermit-crab, caustic-slime and gnoll-exile now spawn as themselves. The multiplier has no visible spawn consumer.',
  }),
  Object.freeze({
    area: 'spyglass-extra-loot',
    upstream: 'RegularLevel.createItems extra spyglass loot',
    missing: 'The pushed-Long extra hidden loot block is not wired in loot-generation; only the formula/helper exists.',
  }),
  Object.freeze({
    area: 'sundial-clock',
    upstream: 'DimensionalSundial.spawnMultiplierAtCurrentTime / Level.respawnCooldown',
    missing: 'The engine never reads a wall clock; no adapter supplies hourOfDay. Level.respawnCooldown/MobSpawner respawner is not ported either.',
  }),
  Object.freeze({
    area: 'shard-buffs',
    upstream: 'ShardOfOblivion.WandUseTracker / ThrownUseTracker / Belongings.observe',
    missing: 'No 50-turn buffs, readyToIdentify state, passive-ID blocking or manual identify selector; generic Mob.lootChance drops are not ported, so the loot multiplier has no consumer.',
  }),
  Object.freeze({
    area: 'vial-healing-blobs',
    upstream: 'WaterOfHealth, Dewdrop pickup/shield split, Barrier',
    missing: 'PotionOfHealing, the Healing buff cap, Waterskin, Dewdrop pickup and the SHIELDING_DEW split are wired; WaterOfHealth blobs (no blob system) and the NO_HEALING challenge branch are not.',
  }),
  Object.freeze({
    area: 'wondrous-effects',
    upstream: 'CursedWand.randomValidEffect and every positive/neutral/negative effect',
    missing: 'The effect deck and classification are not ported; the existing zap/curse path is explicitly outside this batch.',
  }),
  Object.freeze({
    area: 'catalyst-ui',
    upstream: 'TrinketCatalyst.WndTrinket / RewardWindow / AlchemyScene',
    missing: 'The headless `use` action opens a four-option confirmation; the four-icon window, RewardWindow presentation, RandomTrinket pouch art, AlchemyScene craftItem handoff and energize warning are not implemented.',
  }),
  Object.freeze({
    area: 'catalyst-guide',
    upstream: 'TrinketCatalyst.doPickUp / Document GUIDE_ALCHEMY',
    missing: 'The pick-up guide flash, Catalog.countUse and journal/ranking presentation are not wired.',
  }),
  Object.freeze({
    area: 'catalyst-generator-deck',
    upstream: 'Generator.random(Generator.Category.TRINKET) using the run deck',
    missing: 'Each catalyst use builds a fresh TRINKET deck on the main RNG so the four choices are real Generator draws; the run-wide Generator seed/dropped state is not shared with floor loot. Content/level results match, RNG stream position does not.',
  }),
  Object.freeze({
    area: 'alchemy-upgrade-ui',
    upstream: 'Trinket.UpgradeTrinket recipe / AlchemyScene',
    missing: 'A headless `brew` id `trinket-upgrade` upgrades the first carried trinket below +3 at the upstream energy cost; the alchemy recipe list/window and per-ingredient selection are not exposed in the UI.',
  }),
  Object.freeze({
    area: 'challenge-state',
    upstream: 'Challenges.java + Dungeon.challenges',
    missing: 'No challenge state is added to WorldState. Callers pass challengesMask explicitly; NO_HEALING potion, NO_HERBALISM Dewdrop, DARKNESS FOV and NO_FOOD WellFed branches are unreachable in a real run.',
  }),
  Object.freeze({
    area: 'censer-hashmap-order',
    upstream: 'ChaoticCenser COMMON/UNCOMMON/RARE HashMap + candidate HashMap',
    missing: 'Java HashMap iteration order is JVM-identity-dependent. Gas and candidate-cell order are caller inputs; draw counts/formulas match, exact key order does not.',
  }),
  Object.freeze({
    area: 'censer-blobs',
    upstream: 'Gas blobs, GasSpewer Buff, MagicMissile/Speck, TargetHealthIndicator, PathFinder',
    missing: 'No blob seeding, target indicator, cooldown buff, VFX/sound, PathFinder BFS or safe-area targeting. produceGas takes pre-filtered candidates and an external target-valid flag.',
  }),
  Object.freeze({
    area: 'placeholder',
    upstream: 'Trinket.PlaceHolder',
    missing: 'Represented as recipe sample metadata only; no item instance, image, Catalog or UI behavior.',
  }),
  Object.freeze({
    area: 'random-trinket',
    upstream: 'TrinketCatalyst.RandomTrinket',
    missing: 'Unreachable in the pinned commit; modeled only as the serialized `random` catalyst option. Its pouch description/image is not implemented.',
  }),
  Object.freeze({
    area: 'censer-dead-field',
    upstream: 'CenserGasTracker.safeAreaDelay = 100',
    missing: 'The field is never read by upstream; it is intentionally omitted rather than guessed into a safe-area rule.',
  }),
  Object.freeze({
    area: 'censer-corrosive-strength',
    upstream: 'ChaoticCenser.GasSpewer.act CorrosiveGas.setStrength(2 + scalingDepth/5)',
    missing: 'The corrosive gas strength scaling is a blob-side effect owned by the unported gas system; only the chosen gas and its quantity are returned.',
  }),
])
