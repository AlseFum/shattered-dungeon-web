/*
 * Shattered Dungeon Web — `SacrificialFire` blob + `Marked` buff rules.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/blobs/SacrificialFire.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/special/SacrificeRoom.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/FlavourBuff.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/Weapon.java
 *     (`random()` level/effect roll, `Enchantment.randomCurse()`)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Challenges.java (`isItemBlocked`)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Gold.java (`random()`)
 *
 * This module is the pure rule/codec layer: no engine import, no DOM, no wall
 * clock. The engine wires it into the hazard tick (Marked + bonus spawn),
 * death (volume consumption/reward) and the `Marked` buff expiry.
 *
 * Save shape (inside `HazardState.sacrificialFire`, version 1):
 *   { version: 1, bonusSpawns, prize: { typeId, quantity, level, cursed,
 *     cursedKnown, enchantment?, affix? } }
 * `HazardState.intensity[i]` is upstream `Blob.cur[cell]` (the fire volume).
 *
 * Known deviations:
 *  - `Notes.Landmark.SACRIFICIAL_FIRE` is now recorded by the shared
 *    `notes.ts` FOV scan and removed when the last fire cell is consumed.
 *  - `SacrificialFire.actPriority`/emitters are presentation-only; the Web tick
 *    runs from `tickHazards` (one evolve per scheduler time).
 *  - Bonus spawns use `Level.spawnMob(4)` but the port's spawn helper has no
 *    per-level MobSpawner cache to rebuild; it builds a fresh rotation exactly
 *    like the existing ascension spawn path.
 */
import type {
  CharState,
  HazardSacrificeAffix,
  HazardSacrificePrize,
  HazardSacrificialFireState,
  HazardState,
  MapState,
  Mutable,
} from './contracts'
import { isItemBlocked } from './challenges'
import { GOLD_ITEM_ID } from './content-ids'
import { isStatueMob } from './armored-statue'
import { rollCurseAffix, rollEquipmentRandom, type EquipmentAffixRoll } from './item-generator-equipment'
import { neighbours9 } from './grid'
import { randomMobLootUsingDefaults } from './mob-loot'
import type { GenerationRandom } from './rooms/geometry'

export const SACRIFICIAL_FIRE_KIND = 'sacrificial-fire' as const
export const SACRIFICIAL_FIRE_STATE_VERSION = 1 as const
export const SACRIFICIAL_MARKED_BUFF_TYPE = 'buff:sacrificial-marked' as const
export const SACRIFICIAL_MARKED_COMPONENT_TYPE = 'engine:sacrificial-marked' as const
/** `SacrificialFire.Marked.DURATION = 2f`. */
export const SACRIFICIAL_MARKED_DURATION = 2
/** `SacrificialFire.bonusSpawns = 3`. */
export const SACRIFICIAL_FIRE_INITIAL_BONUS_SPAWNS = 3
/** `Blob.seed(..., 6 + Dungeon.depth * 4, ...)` in `SacrificeRoom.paint`. */
export function sacrificialFireSeedVolume(depth: number): number {
  return 6 + Math.trunc(depth) * 4
}

const MIMIC_TYPES: ReadonlySet<string> = new Set([
  'mob:mimic', 'mob:golden-mimic', 'mob:ebony-mimic', 'mob:crystal-mimic',
])
const PIRANHA_TYPES: ReadonlySet<string> = new Set(['mob:piranha', 'mob:phantom-piranha'])

const AFFIX_TIERS: readonly string[] = ['common', 'uncommon', 'rare', 'curse']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUint(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0
}

/* -------------------------------------------------------------------------- */
/* Prize roll (`SacrificeRoom.prize`)                                         */
/* -------------------------------------------------------------------------- */

function affixState(affix: EquipmentAffixRoll): HazardSacrificeAffix {
  return {
    affixId: affix.affixId,
    upstreamClass: affix.upstreamClass,
    tier: affix.tier,
    curse: affix.curse,
    runtimeId: affix.runtimeId,
  }
}

/**
 * `SacrificeRoom.prize(level)`, draw order preserved exactly:
 *  1. `Generator.randomWeapon((depth / 5) + 1)` class/tier roll.
 *  2. `Challenges.isItemBlocked(prize)` -> `new Gold().random()` and STOP
 *     (no `randomCurse` draw; weapons are never blocked in the pinned build).
 *  3. `Weapon.random()`: level roll + pushed effect roll (curse/enchant).
 *  4. `Weapon.Enchantment.randomCurse()` -> uniform `Int(10)` on the outer
 *     stream, always drawn before the free upgrade.
 *  5. If not cursed: `upgrade()`, then apply the curse unless the weapon
 *     already has a good enchantment.
 *  6. `cursed = cursedKnown = true`.
 *
 * Category selection uses the port's default-weight tables, like the other
 * ported special rooms; upstream's run-scoped `Generator.Category.WEAPON` deck
 * is not reconstructed for room paints. The `Weapon.random()` stream itself is
 * the real equipment factory, so level/curse/enchantment draws match.
 */
export function rollSacrificePrize(
  random: GenerationRandom,
  depth: number,
  challengesMask = 0,
  parchmentScrapLevel = -1,
): HazardSacrificePrize {
  const floorSet = Math.max(0, Math.min(4, Math.trunc(depth / 5) + 1))
  const weapon = randomMobLootUsingDefaults(random, 'WEAPON', depth, 0, floorSet)
  if (isItemBlocked(challengesMask, { typeId: weapon.contentId })) {
    return {
      typeId: GOLD_ITEM_ID,
      quantity: random.IntRange(30 + Math.trunc(depth) * 10, 60 + Math.trunc(depth) * 20),
      level: 0,
      cursed: false,
      cursedKnown: false,
    }
  }
  const roll = rollEquipmentRandom(weapon.upstreamClass, random, { parchmentScrapLevel })
  // `Weapon.Enchantment.randomCurse()` is always drawn, even when the weapon
  // already rolled cursed or good; parchment scrap must not shift levelgen.
  const curse = rollCurseAffix(random, 'enchantment')

  let level = roll.level
  let affix = roll.affix
  let cursed = roll.cursed
  if (!cursed) {
    // `prize.upgrade()`; a freshly generated weapon never loses its enchant at
    // level 0, so no extra RNG is consumed.
    level += 1
    if (!affix || affix.curse) affix = curse
    cursed = true
  }
  return {
    typeId: weapon.contentId,
    quantity: 1,
    level,
    cursed: true,
    cursedKnown: true,
    ...(affix && affix.runtimeId !== null ? { enchantment: affix.runtimeId } : {}),
    ...(affix ? { affix: affixState(affix) } : {}),
  }
}

export function createSacrificialFireState(
  prize: HazardSacrificePrize,
  bonusSpawns = SACRIFICIAL_FIRE_INITIAL_BONUS_SPAWNS,
): HazardSacrificialFireState {
  return { version: SACRIFICIAL_FIRE_STATE_VERSION, bonusSpawns, prize }
}

/* -------------------------------------------------------------------------- */
/* Experience + volume (`SacrificialFire.sacrifice`)                          */
/* -------------------------------------------------------------------------- */

export interface SacrificeTargetIdentity {
  readonly kind: CharState['kind']
  readonly typeId: string
  readonly experience?: number
}

/**
 * Upstream `SacrificialFire.sacrifice` EXP table before `IntRange(2, 3)`:
 * Statue/Mimic 1+depth; Piranha/Bee 1+depth/2; Wraith 1+depth/3; a child Swarm
 * (EXP 0) 1; otherwise 1+Mob.EXP when positive; Hero 1,000,000. `0` means the
 * offering is unworthy and consumes no RNG.
 */
export function sacrificeBaseExperience(target: SacrificeTargetIdentity, depth: number): number {
  const d = Math.trunc(depth)
  if (target.kind === 'hero') return 1_000_000
  if (target.kind !== 'mob') return 0
  const experience = target.experience ?? 0
  if (isStatueMob(target.typeId) || MIMIC_TYPES.has(target.typeId)) return 1 + d
  if (PIRANHA_TYPES.has(target.typeId) || target.typeId === 'mob:bee') return 1 + Math.trunc(d / 2)
  if (target.typeId === 'mob:wraith') return 1 + Math.trunc(d / 3)
  if (target.typeId === 'mob:swarm' && experience === 0) return 1
  if (experience > 0) return 1 + experience
  return 0
}

/** `exp *= Random.IntRange(2, 3)` (inclusive). */
export function rollSacrificeExperience(random: { IntRange(min: number, max: number): number }, base: number): number {
  if (base <= 0) return 0
  return base * random.IntRange(2, 3)
}

export interface SacrificeVolumeOutcome {
  /** False for an unworthy offering (no state change, no bonus spawn). */
  readonly worthy: boolean
  /** True when `clear(firePos)` ran and the reward/heap branch is reached. */
  readonly reward: boolean
  readonly cellVolume: number
  readonly totalVolume: number
  readonly bonusSpawns: number
}

/**
 * `cur[firePos] - exp` + `clear(firePos)` semantics. `totalVolume` is
 * `Blob.volume` (sum of all fire cells).
 */
export function applySacrificeVolume(input: {
  readonly cellVolume: number
  readonly totalVolume: number
  readonly exp: number
  readonly bonusSpawns: number
}): SacrificeVolumeOutcome {
  const { cellVolume, totalVolume, exp, bonusSpawns } = input
  if (exp <= 0) {
    return { worthy: false, reward: false, cellVolume, totalVolume, bonusSpawns }
  }
  const volumeLeft = cellVolume - exp
  if (volumeLeft > 0) {
    return {
      worthy: true,
      reward: false,
      cellVolume: volumeLeft,
      totalVolume: totalVolume - exp,
      bonusSpawns: bonusSpawns + 1,
    }
  }
  return {
    worthy: true,
    reward: true,
    cellVolume: 0,
    totalVolume: totalVolume - cellVolume,
    bonusSpawns,
  }
}

/* -------------------------------------------------------------------------- */
/* Hazard tick: Marked + bonus spawns                                         */
/* -------------------------------------------------------------------------- */

export interface SacrificialFireTickContext {
  readonly width: number
  readonly cellCount: number
  readonly visited: readonly boolean[]
  readonly heroFov: readonly boolean[]
  charAt(cell: number): Mutable<CharState> | null
  /** Returns true when this call newly marked the target (`ch.buff(Marked) == null`). */
  mark(target: Mutable<CharState>): boolean
  /** `CellEmitter.get(cell).burst(SacrificialParticle.FACTORY, count)`. */
  burst(cells: readonly number[], count: number): void
  /** `Level.mobCount()`: enemy spawning weight, MINIBOSS excluded. */
  mobCount(): number
  /** `Level.spawnMob(disLimit)`; a legal false must not consume `bonusSpawns`. */
  spawnMob(distanceLimit: number): boolean
}

/**
 * `SacrificialFire.evolve` (minus particle/emitter work): every living char in
 * `NEIGHBOURS9` of a positive cell gets `Buff.prolong(Marked, 2)`; a visited
 * positive cell may spawn one mob while `mobCount() == 0` and bonus spawns
 * remain. Returns true when the hazard was handled.
 */
export function tickSacrificialFire(
  ctx: SacrificialFireTickContext,
  hazard: Mutable<HazardState>,
): boolean {
  if (hazard.kind !== SACRIFICIAL_FIRE_KIND || !hazard.sacrificialFire) return false
  const state = hazard.sacrificialFire
  let bonusSpawns = state.bonusSpawns
  const intensity = hazard.intensity ?? []
  for (let index = 0; index < hazard.cells.length; index++) {
    if ((intensity[index] ?? 0) <= 0) continue
    const cell = hazard.cells[index]!
    for (const offset of neighbours9(ctx.width)) {
      const neighbour = cell + offset
      if (neighbour < 0 || neighbour >= ctx.cellCount) continue
      const char = ctx.charAt(neighbour)
      if (char) {
        const newlyMarked = ctx.mark(char)
        // `SacrificialFire.evolve`: burst 5 motes only when Marked was absent
        // and the character is in the hero's field of view.
        if (newlyMarked && (ctx.heroFov[char.pos] ?? false)) ctx.burst([char.pos], 5)
      }
    }
    // Upstream checks `off[cell] > 0` and `visited[cell]` before the spawn.
    if (ctx.visited[cell] && ctx.mobCount() === 0 && bonusSpawns > 0) {
      if (ctx.spawnMob(4)) bonusSpawns--
    }
  }
  if (bonusSpawns !== state.bonusSpawns) {
    hazard.sacrificialFire = { ...state, bonusSpawns }
  }
  return true
}

/** `Marked.detach`: only a dead target is offered to the fire. */
export function shouldSacrificeOnMarkedDetach(targetHp: number): boolean {
  return targetHp <= 0
}

/* -------------------------------------------------------------------------- */
/* Sacrifice action                                                           */
/* -------------------------------------------------------------------------- */

export interface SacrificeContext {
  readonly map: Mutable<MapState>
  readonly depth: number
  readonly random: { IntRange(min: number, max: number): number }
  log(messageKey: string): void
  /** `CellEmitter.get(cell).burst(SacrificialParticle.FACTORY, count)`. */
  burst(cells: readonly number[], count: number): void
  dropPrize(prize: HazardSacrificePrize, cell: number): void
  unlockDeathFromSacrifice(): void
  /** `Notes.remove(Landmark.SACRIFICIAL_FIRE)` once the last fire cell is gone. */
  removeLandmark(): void
}

function sacrificeHazard(map: SacrificeContext['map'], levelId: string): Mutable<HazardState> | undefined {
  return (map.hazards as Mutable<HazardState>[] | undefined)?.find(hazard =>
    hazard.kind === SACRIFICIAL_FIRE_KIND && hazard.levelId === levelId,
  )
}

/**
 * `SacrificialFire.sacrifice(Char)`. Returns false when no sacrificial fire
 * exists on this map; true when the attempt was evaluated (including
 * unworthy offerings).
 */
export function sacrificeCharacter(
  ctx: SacrificeContext,
  target: Mutable<CharState>,
): boolean {
  const hazards = ctx.map.hazards as Mutable<HazardState>[] | undefined
  if (!hazards) return false
  const hazard = sacrificeHazard(ctx.map, ctx.map.id)
  if (!hazard || !hazard.sacrificialFire) return false
  const values = hazard.intensity ?? []
  const totalVolume = values.reduce((sum, value) => sum + value, 0)
  if (totalVolume <= 0) return false

  const width = ctx.map.width
  const cellCount = ctx.map.terrain.length
  let fireCell = -1
  let fireIndex = -1
  for (const offset of neighbours9(width)) {
    const cell = target.pos + offset
    if (cell < 0 || cell >= cellCount) continue
    const index = hazard.cells.indexOf(cell)
    if (index < 0) continue
    if ((values[index] ?? 0) <= 0) continue
    fireCell = cell
    fireIndex = index
    break
  }
  if (fireCell < 0 || fireIndex < 0) return false

  const base = sacrificeBaseExperience(
    { kind: target.kind, typeId: target.typeId, experience: (target as { readonly experience?: number }).experience },
    ctx.depth,
  )
  if (target.kind === 'hero') ctx.unlockDeathFromSacrifice()
  if (base <= 0) {
    ctx.log('actors.blobs.sacrificialfire.unworthy')
    return true
  }
  // `exp *= Random.IntRange(2, 3)` only runs inside the `ch instanceof Mob`
  // branch; a Hero offering is always 1,000,000.
  const exp = target.kind === 'mob' ? rollSacrificeExperience(ctx.random, base) : base
  const outcome = applySacrificeVolume({
    cellVolume: values[fireIndex] ?? 0,
    totalVolume,
    exp,
    bonusSpawns: hazard.sacrificialFire.bonusSpawns,
  })
  if (!outcome.worthy) {
    ctx.log('actors.blobs.sacrificialfire.unworthy')
    return true
  }
  const cells = [...hazard.cells]
  const intensity = [...values]
  if (!outcome.reward) {
    intensity[fireIndex] = outcome.cellVolume
    hazard.cells = cells
    hazard.intensity = intensity
    hazard.sacrificialFire = { ...hazard.sacrificialFire, bonusSpawns: outcome.bonusSpawns }
    ctx.burst([fireCell], 20)
    ctx.log('actors.blobs.sacrificialfire.worthy')
    return true
  }

  cells.splice(fireIndex, 1)
  intensity.splice(fireIndex, 1)
  const burstCells: number[] = []
  for (const offset of neighbours9(width)) {
    const cell = fireCell + offset
    if (cell >= 0 && cell < cellCount) burstCells.push(cell)
  }
  ctx.burst(burstCells, 20)
  if (cells.length === 0) {
    ctx.map.hazards = hazards.filter(entry => entry !== hazard)
    // `SacrificialFire.sacrifice`: `if (volume <= 0) Notes.remove(landmark())`.
    ctx.removeLandmark()
  } else {
    hazard.cells = cells
    hazard.intensity = intensity
  }
  ctx.log('actors.blobs.sacrificialfire.reward')
  ctx.dropPrize(hazard.sacrificialFire.prize, fireCell)
  return true
}

/* -------------------------------------------------------------------------- */
/* Codec validation                                                           */
/* -------------------------------------------------------------------------- */

export function validateSacrificeAffix(value: unknown): value is HazardSacrificeAffix {
  if (!isRecord(value)) return false
  return typeof value.affixId === 'string' && value.affixId.length > 0
    && typeof value.upstreamClass === 'string' && value.upstreamClass.length > 0
    && typeof value.tier === 'string' && AFFIX_TIERS.includes(value.tier)
    && typeof value.curse === 'boolean'
    && (value.runtimeId === null || (typeof value.runtimeId === 'string' && value.runtimeId.length > 0))
}

export function validateSacrificePrize(value: unknown): value is HazardSacrificePrize {
  if (!isRecord(value)) return false
  if (typeof value.typeId !== 'string' || value.typeId.length === 0) return false
  if (!Number.isSafeInteger(value.quantity) || (value.quantity as number) <= 0) return false
  if (!Number.isSafeInteger(value.level) || (value.level as number) < 0) return false
  if (typeof value.cursed !== 'boolean' || typeof value.cursedKnown !== 'boolean') return false
  if (value.enchantment !== undefined && (typeof value.enchantment !== 'string' || value.enchantment.length === 0)) return false
  if (value.affix !== undefined && !validateSacrificeAffix(value.affix)) return false
  return true
}

export function validateSacrificialFireState(value: unknown): value is HazardSacrificialFireState {
  if (!isRecord(value)) return false
  return value.version === SACRIFICIAL_FIRE_STATE_VERSION
    && isUint(value.bonusSpawns)
    && validateSacrificePrize(value.prize)
}

export function validateSacrificialMarkedComponent(value: {
  readonly typeId: string
  readonly version: number
  readonly data: Record<string, unknown>
}): boolean {
  if (value.typeId !== SACRIFICIAL_MARKED_COMPONENT_TYPE || value.version !== 1) return false
  const { targetId, left } = value.data
  return Number.isSafeInteger(targetId) && (targetId as number) > 0
    && typeof left === 'number' && Number.isFinite(left) && left > 0
}
