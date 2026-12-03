/*
 * Shattered Dungeon Web — artifact passive rules for ChaliceOfBlood and
 * SandalsOfNature.
 *
 * Derived from the pinned upstream commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/artifacts/
 *     ChaliceOfBlood.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/artifacts/
 *     SandalsOfNature.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/artifacts/
 *     Artifact.java (charge/upgrade/levelCap/visiblyUpgraded)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/
 *     Regeneration.java (chaliceRegen delay)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/hero/
 *     Hero.java (drRoll, damage)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/plants/Plant.java
 *     (Plant.Seed)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/features/
 *     HighGrass.java (Naturalism.charge on trample)
 *
 * This module is pure math/state. It mirrors Java `int`/`float` semantics with
 * Math.trunc/Math.ceil/Math.floor and Math.fround: the pinned sources use
 * `int` level/HP values and `float` delay/charge accumulators, and the Web
 * engine must make the same rounding decisions. Nothing here reads or mutates
 * engine state, allocates ids or draws RNG; callers own those.
 *
 * Chalice of Blood is the only artifact that modifies `Regeneration`: a cursed
 * chalice multiplies the 10-turn regeneration delay by 1.5, an uncursed one
 * subtracts `1.33 + 0.667*level` and divides by the RingOfEnergy artifact
 * charge multiplier (ChaliceOfBlood.java L234-L236, Regeneration.java
 * L57-L78). It has no per-turn buff of its own.
 *
 * Explicit gaps (also listed in content-items.ts `unavailable`):
 *  - ChaliceOfBlood.charge() (ArtifactRecharge / SpiritForm up-front healing)
 *    needs the artifact-recharge buff lifecycle, which this port does not run
 *    for arbitrarily charged artifacts.
 *  - PRICK's Earthroot.Armor / WandOfLivingEarth.RockArmor absorption,
 *    HolyWard's PALADIN reduction and MagicImmune/TimeStasis gating.
 *  - Badges.validateDeathFromFriendlyMagic and Catalog.countUse side effects.
 *  - SandalsOfNature.charge(Hero, amount) (artifact/meal recharge) and
 *    SpiritForm artifact levels.
 *  - ROOT presentation: `Invisibility.dispel`, leaf particles, splash and the
 *    plant sounds are rendering concerns outside this rule module.
 *  - The seeds' own `PLANT` action belongs to their item definitions, not the
 *    sandals; the sandals only absorb them.
 */
import { ITEM_IDS } from './content-ids'
import { PLANT_SEEDS, type PlantSeedKind } from './plants'

const f32 = (value: number): number => Math.fround(value)

/* -------------------------------------------------------------------------- */
/* Chalice of Blood                                                           */
/* -------------------------------------------------------------------------- */

/** `ChaliceOfBlood` content id. */
export const CHALICE_OF_BLOOD_TYPE_ID = ITEM_IDS.chaliceOfBlood
/** `ChaliceOfBlood.levelCap` (ChaliceOfBlood.java L56). */
export const CHALICE_LEVEL_CAP = 10
/** `ChaliceOfBlood.AC_PRICK` (ChaliceOfBlood.java L59). */
export const CHALICE_PRICK_ACTION = 'prick'

/** Upstream `Messages.get` keys used by the ported chalice behavior. */
export const CHALICE_MESSAGE_KEYS = {
  prickWarn: 'items.artifacts.chaliceofblood.prick_warn',
  yes: 'items.artifacts.chaliceofblood.yes',
  no: 'items.artifacts.chaliceofblood.no',
  onPrick: 'items.artifacts.chaliceofblood.onprick',
  onDeath: 'items.artifacts.chaliceofblood.ondeath',
} as const

/**
 * `minPrickDmg()` (ChaliceOfBlood.java L119-L121):
 * `(int)Math.ceil(3 + 2.5f*(level*level))`.
 */
export function chalicePrickMinDamage(level: number): number {
  const squared = Math.trunc(level) * Math.trunc(level)
  return Math.ceil(f32(3 + f32(2.5 * squared)))
}

/**
 * `maxPrickDmg()` (ChaliceOfBlood.java L123-L125):
 * `(int)Math.floor(7 + 3.5f*(level*level))`.
 */
export function chalicePrickMaxDamage(level: number): number {
  const squared = Math.trunc(level) * Math.trunc(level)
  return Math.floor(f32(7 + f32(3.5 * squared)))
}

/**
 * The PRICK confirmation's death chance (ChaliceOfBlood.java L79-L99).
 *
 * `totalHeroHP` is `hero.HP + hero.shielding()`. A result is fatal when it is
 * `>= totalHeroHP`, so the raw chance is `(max - (hp - 1)) / (max - min + 1)`.
 * The triangular curve below starts at 50% for `hp == max+1`, reaches 100% at
 * `hp == min`, and is exactly 0 when no result can kill the hero.
 */
export function chalicePrickDeathChance(totalHeroHp: number, level: number): number {
  const minDmg = chalicePrickMinDamage(level)
  const maxDmg = chalicePrickMaxDamage(level)
  const total = Math.trunc(totalHeroHp)
  if (total > maxDmg) return 0
  let deathChance = f32((maxDmg - (total - 1)) / (maxDmg - minDmg + 1))
  if (deathChance < 0.5) {
    deathChance = f32(Math.pow(f32(2 * deathChance), 2) / 2)
  } else if (deathChance < 1) {
    deathChance = f32(1 - deathChance)
    deathChance = f32(Math.pow(f32(2 * deathChance), 2) / 2)
    deathChance = f32(1 - deathChance)
  } else {
    deathChance = 1
  }
  return deathChance
}

/**
 * `Regeneration.act` chalice branch (Regeneration.java L69-L78): the base
 * 10-turn delay becomes 15 when cursed, otherwise
 * `(10 - (1.33 + 0.667*level)) / artifactChargeMultiplier`.
 * `RingOfEnergy.artifactChargeMultiplier` is the caller's float multiplier.
 */
export function chaliceRegenerationDelay(
  level: number,
  cursed: boolean,
  artifactChargeMultiplier = 1,
): number {
  let delay = f32(10)
  if (cursed) {
    delay = f32(delay * f32(1.5))
  } else {
    delay = f32(delay - f32(f32(1.33) + f32(Math.trunc(level) * f32(0.667))))
    delay = f32(delay / f32(artifactChargeMultiplier))
  }
  return delay
}

/**
 * `ChaliceOfBlood.upgrade()`/`restoreFromBundle` sprite tier
 * (ChaliceOfBlood.java L170-L184): +0..2 chalice, +3..6 chalice2, +7..10
 * chalice3. Upstream checks the pre-upgrade level, which yields these bands.
 */
export function chaliceImageLevel(level: number): 1 | 2 | 3 {
  if (level >= 7) return 3
  if (level >= 3) return 2
  return 1
}

/* -------------------------------------------------------------------------- */
/* Sandals of Nature                                                          */
/* -------------------------------------------------------------------------- */

/** `SandalsOfNature` content id. */
export const SANDALS_OF_NATURE_TYPE_ID = ITEM_IDS.sandalsOfNature
/** `SandalsOfNature.levelCap` (SandalsOfNature.java L75). */
export const SANDALS_LEVEL_CAP = 3
/** `SandalsOfNature.chargeCap` (SandalsOfNature.java L78). */
export const SANDALS_CHARGE_CAP = 100
/** `SandalsOfNature.AC_FEED` / `AC_ROOT` (SandalsOfNature.java L83-L84). */
export const SANDALS_FEED_ACTION = 'feed'
export const SANDALS_ROOT_ACTION = 'root'

/** Upstream `Messages.get` keys used by the ported sandals behavior. */
export const SANDALS_MESSAGE_KEYS = {
  noEffect: 'items.artifacts.sandalsofnature.no_effect',
  lowCharge: 'items.artifacts.sandalsofnature.low_charge',
  needToEquip: 'items.artifacts.artifact.need_to_equip',
  prompt: 'items.artifacts.sandalsofnature.prompt',
  promptTarget: 'items.artifacts.sandalsofnature.prompt_target',
  levelUp: 'items.artifacts.sandalsofnature.levelup',
  absorbSeed: 'items.artifacts.sandalsofnature.absorb_seed',
  outOfRange: 'items.artifacts.sandalsofnature.out_of_range',
} as const

/**
 * `SandalsOfNature.seedColors` key order (SandalsOfNature.java L89-L103). The
 * map's own order is a Java HashMap detail; this order is the upstream
 * insertion order and is only used for deterministic presentation.
 */
export const SANDALS_SEED_KINDS = Object.freeze([
  'rotberry-seed',
  'firebloom-seed',
  'swiftthistle-seed',
  'sungrass-seed',
  'icecap-seed',
  'stormvine-seed',
  'sorrowmoss-seed',
  'mageroyal-seed',
  'earthroot-seed',
  'starflower-seed',
  'fadeleaf-seed',
  'blindweed-seed',
] as const satisfies readonly PlantSeedKind[])

/** The twelve `Plant.Seed` subclasses the sandals can absorb. */
export type SandalsSeedKind = (typeof SANDALS_SEED_KINDS)[number]

/** `SandalsOfNature.seedColors` (SandalsOfNature.java L91-L102). */
export const SANDALS_SEED_COLORS: Readonly<Record<SandalsSeedKind, number>> = Object.freeze({
  'rotberry-seed': 0xcc0022,
  'firebloom-seed': 0xff7f00,
  'swiftthistle-seed': 0xccbb00,
  'sungrass-seed': 0x2ee62e,
  'icecap-seed': 0x66b3ff,
  'stormvine-seed': 0x195d80,
  'sorrowmoss-seed': 0xa15ce5,
  'mageroyal-seed': 0xff4cd2,
  'earthroot-seed': 0x67583d,
  'starflower-seed': 0x404040,
  'fadeleaf-seed': 0x919999,
  'blindweed-seed': 0xd9d9d9,
})

/** `SandalsOfNature.seedChargeReqs` (SandalsOfNature.java L106-L119). */
export const SANDALS_SEED_CHARGE_REQS: Readonly<Record<SandalsSeedKind, number>> = Object.freeze({
  'rotberry-seed': 8,
  'firebloom-seed': 20,
  'swiftthistle-seed': 20,
  'sungrass-seed': 80,
  'icecap-seed': 20,
  'stormvine-seed': 20,
  'sorrowmoss-seed': 20,
  'mageroyal-seed': 12,
  'earthroot-seed': 40,
  'starflower-seed': 40,
  'fadeleaf-seed': 12,
  'blindweed-seed': 12,
})

/** `Plant.Seed` type id -> seed kind, mirroring `Plant.Seed`'s concrete class. */
export const SANDALS_SEED_BY_TYPE_ID: ReadonlyMap<string, SandalsSeedKind> = new Map(
  SANDALS_SEED_KINDS.map(kind => [PLANT_SEEDS[kind].typeId, kind] as const),
)

/** True only for the twelve `Plant.Seed` subclasses the sandals can absorb. */
export function isSandalsSeedKind(value: unknown): value is SandalsSeedKind {
  return typeof value === 'string' && (SANDALS_SEED_KINDS as readonly string[]).includes(value)
}

/** `item instanceof Plant.Seed` -> sandals seed kind, or null. */
export function sandalsSeedKindForTypeId(typeId: string): SandalsSeedKind | null {
  return SANDALS_SEED_BY_TYPE_ID.get(typeId) ?? null
}

/**
 * Persisted `SandalsOfNature` state (fields `seeds`, `curSeedEffect`, `charge`,
 * `partialCharge`, plus the inherited item level).
 */
export interface SandalsState {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  readonly seeds: readonly SandalsSeedKind[]
  readonly curSeedEffect: SandalsSeedKind | null
}

/** `3 + level()*3` seed-growth requirement (SandalsOfNature.java L317). */
export function sandalsSeedThreshold(level: number): number {
  return 3 + Math.trunc(level) * 3
}

/**
 * `canUseSeed(item)` (SandalsOfNature.java L233-L237): the item must be a
 * Plant.Seed, must not already be in the current growth list, and at level 3
 * it must differ from the current effect.
 */
export function sandalsCanUseSeed(state: SandalsState, seed: SandalsSeedKind): boolean {
  if (state.seeds.includes(seed)) return false
  return Math.trunc(state.level) < SANDALS_LEVEL_CAP || state.curSeedEffect !== seed
}

export interface SandalsFeedResult {
  readonly seeds: readonly SandalsSeedKind[]
  readonly curSeedEffect: SandalsSeedKind
  /** `seeds.size() >= 3 + level*3` was met: the list cleared and the item upgraded. */
  readonly leveledUp: boolean
  /** The item level after the feed (never above `SANDALS_LEVEL_CAP`). */
  readonly level: number
}

/**
 * `SandalsOfNature.itemSelector.onSelect` (SandalsOfNature.java L307-L330).
 *
 * Below level 3 the seed is prepended to `seeds`; at level 3 the list is left
 * alone and only the current effect changes. The growth requirement uses the
 * pre-feed level, so 3/6/9 seeds take the sandals to +1/+2/+3. Reaching the
 * threshold clears the list and upgrades once (level cap 3).
 */
export function sandalsFeedSeed(state: SandalsState, seed: SandalsSeedKind): SandalsFeedResult {
  const level = Math.trunc(state.level)
  const growth = level < SANDALS_LEVEL_CAP ? [seed, ...state.seeds] : [...state.seeds]
  const absorbed = level < SANDALS_LEVEL_CAP && growth.length >= sandalsSeedThreshold(level)
  const nextLevel = absorbed ? Math.min(SANDALS_LEVEL_CAP, level + 1) : level
  return {
    seeds: absorbed ? [] : growth,
    curSeedEffect: seed,
    leveledUp: absorbed,
    level: nextLevel,
  }
}

/**
 * `SandalsOfNature.Naturalism.charge()` grass gain
 * (SandalsOfNature.java L272-L286): `(3f + 2*level())/6f` charge per trampled
 * high-grass cell times `RingOfEnergy.artifactChargeMultiplier`. 0.5 at +0 and
 * 1.5 at +3.
 */
export function sandalsGrassChargeGain(level: number, artifactChargeMultiplier = 1): number {
  const gain = f32(f32(3 + 2 * Math.trunc(level)) / 6)
  return f32(gain * f32(artifactChargeMultiplier))
}

export interface SandalsChargeResult {
  readonly charge: number
  readonly partialCharge: number
}

/**
 * `Naturalism.charge()` accumulator: add the (clamped-to-non-negative) gain,
 * roll whole charge over, then clamp the charge to `chargeCap`. The leftover
 * `partialCharge` is kept, exactly like upstream.
 */
export function sandalsGrassCharge(state: SandalsState, gain: number): SandalsChargeResult {
  if (state.charge >= SANDALS_CHARGE_CAP) return { charge: state.charge, partialCharge: state.partialCharge }
  let partialCharge = f32(f32(state.partialCharge) + Math.max(0, f32(gain)))
  let charge = Math.trunc(state.charge)
  while (partialCharge >= 1) {
    charge++
    partialCharge = f32(partialCharge - 1)
  }
  charge = Math.min(charge, SANDALS_CHARGE_CAP)
  return { charge, partialCharge }
}

/**
 * `SandalsOfNature.charge(Hero, amount)` (SandalsOfNature.java L166-L180):
 * `partialCharge += 2*amount`, roll whole charge, and once the cap is reached
 * clamp and reset the partial accumulator (unlike the grass path).
 */
export function sandalsArtifactCharge(state: SandalsState, amount: number): SandalsChargeResult {
  if (state.charge >= SANDALS_CHARGE_CAP) return { charge: state.charge, partialCharge: state.partialCharge }
  let partialCharge = f32(f32(state.partialCharge) + f32(2 * f32(amount)))
  let charge = Math.trunc(state.charge)
  while (partialCharge >= 1) {
    charge++
    partialCharge = f32(partialCharge - 1)
  }
  if (charge >= SANDALS_CHARGE_CAP) {
    charge = SANDALS_CHARGE_CAP
    partialCharge = 0
  }
  return { charge, partialCharge }
}

/** Charge `AC_ROOT` consumes for the current effect, or null without one. */
export function sandalsRootChargeRequirement(state: SandalsState): number | null {
  if (state.curSeedEffect === null) return null
  return SANDALS_SEED_CHARGE_REQS[state.curSeedEffect]
}

/** `AC_ROOT` is offered when equipped, uncursed, with enough charge. */
export function sandalsRootReady(state: SandalsState): boolean {
  const requirement = sandalsRootChargeRequirement(state)
  return requirement !== null && Math.trunc(state.charge) >= requirement
}

/**
 * `SandalsOfNature.upgrade()` sprite tier (SandalsOfNature.java L224-L231):
 * +0 sandals, +1 shoes, +2 boots, +3 greaves.
 */
export function sandalsImageLevel(level: number): 'sandals' | 'shoes' | 'boots' | 'greaves' {
  if (level >= 3) return 'greaves'
  if (level === 2) return 'boots'
  if (level === 1) return 'shoes'
  return 'sandals'
}
