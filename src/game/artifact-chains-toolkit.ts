/*
 * Shattered Dungeon Web — rule models for EtherealChains, AlchemistsToolkit
 * and TalismanOfForesight.
 *
 * Derived from the pinned upstream commit
 * (57a4e06a4caf162446d1c28caa7983f0493fecf0):
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/artifacts/
 *     EtherealChains.java
 *     AlchemistsToolkit.java
 *     TalismanOfForesight.java
 *     Artifact.java (charge / partialCharge / levelCap / visiblyUpgraded)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/buffs/
 *     Regeneration.java (regenOn gate)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/rings/
 *     RingOfEnergy.java (artifactChargeMultiplier, applied by the caller)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/scenes/
 *     AlchemyScene.java (toolkit availableEnergy / consumeEnergy)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/hero/
 *     Hero.java (earnExp -> chainsRecharge.gainExp / kitEnergy.gainCharge)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/mechanics/
 *     Ballistica.java / ConeAOE.java (ported in ./grid.ts and ./cone.ts)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/
 *     Level.java (cleanWalls discoverable mask, distance semantics)
 *
 * This module is pure math/state: it never reads or mutates engine state,
 * allocates ids or draws RNG. Java `int`/`float` semantics are mirrored with
 * Math.trunc/Math.round/Math.fround because the upstream code is sensitive to
 * 32-bit float rounding (charge costs, recharge rates, cone angles).
 *
 * Explicit gaps (also listed in content-items.ts `unavailable`):
 *  - EtherealChains: MiningLevel's reachability exemption (the port has no
 *    MiningLevel), pull/sound/particle presentation, Catalog.countUses.
 *  - AlchemistsToolkit: the AlchemyScene recipe UI and its
 *    toolkit.consumeEnergy()/Dungeon.energy split. The Web "brew" command is
 *    the alchemy-pot interaction, which upstream enters through
 *    `AlchemyScene.clearToolkit()` (never the toolkit's energy), so BREW is
 *    modelled as the scene request (`assignToolkit`) and the energy helpers
 *    below stay presentation/verification state.
 *  - TalismanOfForesight: checked-cell flash / zap / scan sound,
 *    `Hero.interrupt()` on the uneasy warning, CharAwareness sources other
 *    than the talisman (Mob notice, Wand, DisplacingDart), and the LastLevel
 *    `cleanWalls` lower-area override (the discoverable mask is computed from
 *    the base `Level.cleanWalls` rule).
 */
import { ITEM_IDS } from './content-ids'
import { BallisticaFlags, ballistica, trueDistance, type BallisticaResult, type BallisticaWorld } from './grid'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'

const f32 = (value: number): number => Math.fround(value)

/* -------------------------------------------------------------------------- */
/* EtherealChains                                                             */
/* -------------------------------------------------------------------------- */

export const ETHEREAL_CHAINS_TYPE_ID = ITEM_IDS.etherealChains
/** `EtherealChains.levelCap` (EtherealChains.java L61). */
export const CHAINS_LEVEL_CAP = 5
/** `EtherealChains.AC_CAST` (EtherealChains.java L59). */
export const CHAINS_CAST_ACTION = 'cast'

export const CHAINS_MESSAGE_KEYS = {
  needToEquip: 'items.artifacts.artifact.need_to_equip',
  noCharge: 'items.artifacts.etherealchains.no_charge',
  cursed: 'items.artifacts.etherealchains.cursed',
  cantReach: 'items.artifacts.etherealchains.cant_reach',
  cantPull: 'items.artifacts.etherealchains.cant_pull',
  doesNothing: 'items.artifacts.etherealchains.does_nothing',
  rooted: 'items.artifacts.etherealchains.rooted',
  insideWall: 'items.artifacts.etherealchains.inside_wall',
  nothingToGrab: 'items.artifacts.etherealchains.nothing_to_grab',
  prompt: 'items.artifacts.etherealchains.prompt',
  levelUp: 'items.artifacts.etherealchains.levelup',
} as const

/**
 * `5 + level()*2`: the charge target the passive recharges toward and the soft
 * cap that halves `ArtifactRecharge` progress. It is not a hard charge cap;
 * `EtherealChains` leaves `chargeCap` at 0.
 */
export function chainsChargeTarget(level: number): number {
  return 5 + Math.trunc(level) * 2
}

export interface ChainsChargeState {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  readonly cursed: boolean
  readonly magicImmune: boolean
  readonly regenerationOn: boolean
  /** `RingOfEnergy.artifactChargeMultiplier(hero)`. */
  readonly chargeMultiplier: number
  /** `Random.Int(100) == 0` for the cursed branch; callers own the RNG. */
  readonly crippleRoll?: boolean
}

export interface ChainsChargeResult {
  readonly charge: number
  readonly partialCharge: number
}

export interface ChainsRechargeResult extends ChainsChargeResult {
  /** `Buff.prolong(target, Cripple.class, 10f)` from the cursed branch. */
  readonly cripple: boolean
}

/**
 * `EtherealChains.chainsRecharge.act` (EtherealChains.java L293-L318).
 *
 * Uncursed, non-MagicImmune chains gain `1 / (40 - 2*missingCharge)` per hero
 * turn (times the RingOfEnergy artifact multiplier) while below the soft cap;
 * a cursed pair instead rolls a 1% Cripple. Whichever branch runs, the partial
 * accumulator rolls over into whole charge afterwards.
 */
export function chainsRechargeTick(state: ChainsChargeState): ChainsRechargeResult {
  const target = chainsChargeTarget(state.level)
  let charge = Math.trunc(state.charge)
  let partial = f32(state.partialCharge)
  let cripple = false
  if (charge < target && !state.cursed && !state.magicImmune && state.regenerationOn) {
    let gain = f32(1 / f32(40 - f32((target - charge) * 2)))
    gain = f32(gain * f32(state.chargeMultiplier))
    partial = f32(partial + gain)
  } else if (state.cursed && state.crippleRoll === true) {
    cripple = true
  }
  while (partial >= 1) {
    partial = f32(partial - 1)
    charge++
  }
  return { charge, partialCharge: partial, cripple }
}

/**
 * `EtherealChains.charge(Hero, amount)` (EtherealChains.java L255-L266): the
 * ArtifactRecharge / SpiritForm path adds `0.5*amount` while below twice the
 * soft cap, with no upper clamp (charge may exceed the target).
 */
export function chainsChargeFromAmount(state: ChainsChargeState, amount: number): ChainsChargeResult {
  let charge = Math.trunc(state.charge)
  let partial = f32(state.partialCharge)
  if (state.cursed || state.magicImmune) return { charge, partialCharge: partial }
  const target = chainsChargeTarget(state.level)
  if (charge < target * 2) {
    partial = f32(partial + f32(f32(0.5) * f32(amount)))
    while (partial >= 1) {
      partial = f32(partial - 1)
      charge++
    }
  }
  return { charge, partialCharge: partial }
}

export interface ChainsExpInput {
  readonly level: number
  readonly exp: number
  readonly charge: number
  readonly partialCharge: number
  /** `Hero.earnExp` percent = exp / maxExp(). */
  readonly levelPortion: number
  readonly cursed: boolean
  readonly magicImmune: boolean
}

export interface ChainsExpResult extends ChainsChargeResult {
  readonly level: number
  readonly exp: number
  /** `exp > 100 + level*100` was met (the check is strictly greater). */
  readonly leveledUp: boolean
}

/**
 * `EtherealChains.chainsRecharge.gainExp` (EtherealChains.java L321-L340).
 *
 * Experience adds `round(levelPortion*100)`; charge progress is `levelPortion*6`
 * (no roll-over here; the next `act` rolls it) and is scaled down once the
 * charge is past the soft cap so levels do not trivially overcharge the pair.
 * The level-up check is strictly greater than `100 + level*100` and happens at
 * most once per gain, because the source uses `if`, not `while`.
 */
export function chainsGainExp(input: ChainsExpInput): ChainsExpResult {
  let charge = Math.trunc(input.charge)
  let partial = f32(input.partialCharge)
  let level = Math.trunc(input.level)
  let exp = Math.trunc(input.exp)
  if (input.cursed || input.magicImmune || input.levelPortion === 0) {
    return { charge, partialCharge: partial, level, exp, leveledUp: false }
  }
  const portion = f32(input.levelPortion)
  exp += Math.round(f32(portion * 100))
  let chargePortion = portion
  const target = chainsChargeTarget(level)
  if (charge > target) {
    chargePortion = f32(chargePortion * f32(f32(target) / charge))
  }
  partial = f32(partial + f32(chargePortion * 6))
  let leveledUp = false
  if (exp > 100 + level * 100 && level < CHAINS_LEVEL_CAP) {
    exp -= 100 + level * 100
    level++
    leveledUp = true
  }
  return { charge, partialCharge: partial, level, exp, leveledUp }
}

/**
 * `EtherealChains.chainEnemy` best-position scan (EtherealChains.java
 * L180-L200): the earliest free cell on `subPath(1, dist)` that is not solid,
 * not occupied, and (for a LARGE target) has `openSpace`. The target's own
 * collision cell is occupied, so the scan normally starts at the cell next to
 * the hero. Returns null for the upstream `bestPos == -1` branch.
 */
export function chainsEnemyPullTarget(
  chain: Pick<BallisticaResult, 'path' | 'dist'>,
  solid: readonly boolean[],
  hasChar: (cell: number) => boolean,
  large: boolean,
  openSpace: (cell: number) => boolean,
): number | null {
  for (let index = 1; index <= chain.dist; index++) {
    const cell = chain.path[index]
    if (cell === undefined) continue
    if (!solid[cell] && !hasChar(cell) && (!large || openSpace(cell))) return cell
  }
  return null
}

/**
 * `EtherealChains.chainLocation` grab check: at least one of the eight
 * neighbours of the pull destination must be solid. Upstream indexes
 * `solid[collisionPos + i]` directly; Ballistica only returns interior cells,
 * so out-of-range neighbours cannot occur for real paths. They are treated as
 * "not solid" so a malformed path cannot throw.
 */
export function chainsHasGrabbableWall(
  cell: number,
  width: number,
  solid: readonly boolean[],
): boolean {
  for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
    const neighbour = cell + offset
    if (neighbour < 0 || neighbour >= solid.length) continue
    if (solid[neighbour]) return true
  }
  return false
}

/**
 * `EtherealChains.caster.onSelect` path gate (EtherealChains.java L130-L140):
 * chains cannot pull the hero to a cell it could not walk to, tested with a
 * `passable || avoid` distance map. The caller owns the BFS (grid.distanceMap)
 * and passes the hero's distance; this keeps the rule readable and testable.
 */
export function chainsTargetReachable(heroDistance: number): boolean {
  return heroDistance !== 0x7fffffff
}

/* -------------------------------------------------------------------------- */
/* AlchemistsToolkit                                                          */
/* -------------------------------------------------------------------------- */

export const ALCHEMISTS_TOOLKIT_TYPE_ID = ITEM_IDS.alchemistsToolkit
/** `AlchemistsToolkit.levelCap` (AlchemistsToolkit.java L51). */
export const TOOLKIT_LEVEL_CAP = 10
/** `AlchemistsToolkit.AC_BREW` / `AC_ENERGIZE` (AlchemistsToolkit.java L58-L59). */
export const TOOLKIT_BREW_ACTION = 'brew'
export const TOOLKIT_ENERGIZE_ACTION = 'energize'
/** `Dungeon.energy` per toolkit level (AlchemistsToolkit.java L92-L116). */
export const TOOLKIT_ENERGIZE_COST = 6
/** `AlchemistsToolkit.doEquip` starts the warm-up at 101 while warming (L204-L212). */
export const TOOLKIT_WARM_UP_ON_EQUIP = 101

export const TOOLKIT_MESSAGE_KEYS = {
  needToEquip: 'items.artifacts.artifact.need_to_equip',
  cursed: 'items.artifacts.alchemiststoolkit.cursed',
  notReady: 'items.artifacts.alchemiststoolkit.not_ready',
  needEnergy: 'items.artifacts.alchemiststoolkit.need_energy',
  energizeDesc: 'items.artifacts.alchemiststoolkit.energize_desc',
  energize1: 'items.artifacts.alchemiststoolkit.energize_1',
  energizeAll: 'items.artifacts.alchemiststoolkit.energize_all',
} as const

export interface ToolkitWarmUpInput {
  readonly warmUpDelay: number
  readonly level: number
  readonly cursed: boolean
  readonly magicImmune: boolean
  /** `Hero.upgradeTalent`-style instant max-level artifact (upstream `level() == 10`). */
}

/**
 * `AlchemistsToolkit.kitEnergy.act` warm-up branch (AlchemistsToolkit.java
 * L224-L246). A freshly equipped toolkit stores 101; the first act only turns
 * that into 100, then each act subtracts `100 / (int)pow(10-level, 2)`. Level
 * 10 skips the warm-up entirely, and a cursed or MagicImmune kit never cools
 * down (the delay freezes at its current value).
 */
export function toolkitWarmUpTick(input: ToolkitWarmUpInput): number {
  let delay = f32(input.warmUpDelay)
  if (delay <= 0) return delay
  if (Math.trunc(input.level) === TOOLKIT_LEVEL_CAP) {
    delay = 0
  } else if (delay === TOOLKIT_WARM_UP_ON_EQUIP) {
    delay = 100
  } else if (!input.cursed && !input.magicImmune) {
    const turnsToWarmUp = Math.trunc(Math.pow(10 - Math.trunc(input.level), 2))
    delay = f32(delay - f32(100 / turnsToWarmUp))
  }
  return delay
}

/** Number of hero turns a toolkit needs to warm up, `(int)pow(10-level, 2)`. */
export function toolkitTurnsToWarmUp(level: number): number {
  if (Math.trunc(level) >= TOOLKIT_LEVEL_CAP) return 0
  return Math.trunc(Math.pow(10 - Math.trunc(level), 2))
}

/** `AlchemistsToolkit.status`: percent remaining while warming, else null. */
export function toolkitStatusPercent(warmUpDelay: number, cursed: boolean): number | null {
  if (warmUpDelay <= 0 || cursed) return null
  return Math.max(0, 100 - Math.trunc(warmUpDelay))
}

export interface ToolkitChargeState {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  readonly cursed: boolean
  readonly magicImmune: boolean
  /** `RingOfEnergy.artifactChargeMultiplier(hero)`. */
  readonly chargeMultiplier: number
}

/**
 * `AlchemistsToolkit.kitEnergy.gainCharge` (AlchemistsToolkit.java L249-L266):
 * each hero level adds `(2 + level()) * levelPortion`, times the RingOfEnergy
 * multiplier, rolled into whole energy units. There is no cap: the kit's
 * `chargeCap` is 0 and `charge` is an energy reservoir.
 */
export function toolkitGainCharge(state: ToolkitChargeState, levelPortion: number): ChainsChargeResult {
  let charge = Math.trunc(state.charge)
  let partial = f32(state.partialCharge)
  if (state.cursed || state.magicImmune) return { charge, partialCharge: partial }
  let gain = f32(f32(2 + Math.trunc(state.level)) * f32(levelPortion))
  gain = f32(gain * f32(state.chargeMultiplier))
  partial = f32(partial + gain)
  while (partial >= 1) {
    charge++
    partial = f32(partial - 1)
  }
  return { charge, partialCharge: partial }
}

/**
 * `AlchemistsToolkit.charge(Hero, amount)` (AlchemistsToolkit.java L144-L153):
 * `0.25*amount` partial energy per recharge turn. Note this override has no
 * cursed guard (ArtifactRecharge itself skips cursed ArtifactBuffs).
 */
export function toolkitChargeFromAmount(state: ToolkitChargeState, amount: number): ChainsChargeResult {
  let charge = Math.trunc(state.charge)
  let partial = f32(state.partialCharge)
  if (state.magicImmune) return { charge, partialCharge: partial }
  partial = f32(partial + f32(f32(0.25) * f32(amount)))
  while (partial >= 1) {
    charge++
    partial = f32(partial - 1)
  }
  return { charge, partialCharge: partial }
}

/**
 * `AlchemistsToolkit.execute(AC_ENERGIZE)` level budget (L103):
 * `min(levelCap - level(), Dungeon.energy/6)` with Java integer division.
 */
export function toolkitEnergizeMaxLevels(level: number, energy: number): number {
  return Math.max(0, Math.min(TOOLKIT_LEVEL_CAP - Math.trunc(level), Math.trunc(energy / TOOLKIT_ENERGIZE_COST)))
}

/**
 * The `WndOptions` of AC_ENERGIZE (AlchemistsToolkit.java L94-L101): one button
 * for a single level, or two when several levels can be bought at once.
 */
export function toolkitEnergizeOptions(maxLevels: number): readonly string[] {
  return maxLevels > 1 ? ['energize-1', 'energize-all'] : ['energize-1']
}

/** `AlchemistsToolkit.availableEnergy()` (L155-L157). */
export function toolkitAvailableEnergy(charge: number): number {
  return Math.trunc(charge)
}

export interface ToolkitConsumeResult {
  /** Remaining kit energy (`charge = max(0, charge - amount)`). */
  readonly charge: number
  /** Energy the kit could not cover; the caller subtracts it from `Dungeon.energy`. */
  readonly remaining: number
}

/**
 * `AlchemistsToolkit.consumeEnergy(amount)` (L159-L164): the kit pays first,
 * the returned remainder is drawn from `Dungeon.energy`. `Talent.onArtifactUsed`
 * is a caller side effect.
 */
export function toolkitConsumeEnergy(charge: number, amount: number): ToolkitConsumeResult {
  const result = Math.trunc(amount) - Math.trunc(charge)
  return { charge: Math.max(0, Math.trunc(charge) - Math.trunc(amount)), remaining: Math.max(0, result) }
}

/* -------------------------------------------------------------------------- */
/* TalismanOfForesight                                                        */
/* -------------------------------------------------------------------------- */

export const TALISMAN_OF_FORESIGHT_TYPE_ID = ITEM_IDS.talismanOfForesight
/** `TalismanOfForesight.levelCap` (TalismanOfForesight.java L65). */
export const TALISMAN_LEVEL_CAP = 10
/** `TalismanOfForesight.chargeCap` (L69). */
export const TALISMAN_CHARGE_CAP = 100
/** `TalismanOfForesight.AC_SCRY` minimum charge (L90-L98). */
export const TALISMAN_MIN_SCRY_CHARGE = 5
export const TALISMAN_SCRY_ACTION = 'scry'

export const TALISMAN_MESSAGE_KEYS = {
  needToEquip: 'items.artifacts.artifact.need_to_equip',
  lowCharge: 'items.artifacts.talismanofforesight.low_charge',
  fullCharge: 'items.artifacts.talismanofforesight.full_charge',
  levelUp: 'items.artifacts.talismanofforesight.levelup',
  uneasy: 'items.artifacts.talismanofforesight.uneasy',
  prompt: 'items.artifacts.talismanofforesight.prompt',
} as const

/** `TalismanOfForesight.maxDist` (L136-L138). */
export function talismanMaxDist(level: number, charge: number): number {
  return f32(Math.min(f32(5 + 2 * Math.trunc(level)), f32(f32(charge - 3) / f32(1.08))))
}

/**
 * `round(200 * 0.92^dist)` (TalismanOfForesight.java L177). Java casts
 * `Math.pow(0.92, dist)` to float before the multiply, and rounds the float.
 */
export function talismanConeAngle(distance: number): number {
  const powered = f32(Math.pow(0.92, distance))
  return Math.floor(f32(f32(f32(200) * powered) + f32(0.5)))
}

/** `(dist*1.08f)%1f`, the partial-charge remainder upstream subtracts. */
function talismanCostRemainder(distance: number): number {
  return f32(f32(distance * f32(1.08)) % 1)
}

/**
 * `TalismanOfForesight.scry` charge accounting (L216-L229).
 *
 * `charge` is a Java int and `charge -= 3 + dist*1.08f` truncates toward zero,
 * which can leave the charge at 0 with a negative partial accumulator (a scry
 * "debt" that later recharge has to pay off). The negative-charge while loop
 * then raises an insufficient charge back to 0 while draining partial charge.
 */
export function talismanScryCharge(
  charge: number,
  partialCharge: number,
  distance: number,
): ChainsChargeResult {
  const distCost = f32(distance * f32(1.08))
  const cost = f32(3 + distCost)
  // `Math.trunc` yields -0 for a negative fraction while the Java int cast
  // yields 0; add 0 so the stored/serialized value is a plain +0.
  let nextCharge = Math.trunc(charge - cost) + 0
  let partial = f32(partialCharge - talismanCostRemainder(distance))
  if (partial < 0 && nextCharge > 0) {
    partial = f32(partial + 1)
    nextCharge--
  }
  while (nextCharge < 0) {
    nextCharge++
    partial = f32(partial - 1)
  }
  return { charge: nextCharge, partialCharge: partial }
}

export interface TalismanExpResult {
  readonly level: number
  readonly exp: number
  readonly leveledUp: boolean
}

/**
 * `TalismanOfForesight.scry` experience (L212-L218): `exp >= 100 + 50*level`
 * upgrades once (the source uses `if`), capped at level 10.
 */
export function talismanScryExp(level: number, exp: number, earnedExp: number): TalismanExpResult {
  let nextLevel = Math.trunc(level)
  let nextExp = Math.trunc(exp) + Math.trunc(earnedExp)
  let leveledUp = false
  if (nextExp >= 100 + 50 * nextLevel && nextLevel < TALISMAN_LEVEL_CAP) {
    nextExp -= 100 + 50 * nextLevel
    nextLevel++
    leveledUp = true
  }
  return { level: nextLevel, exp: nextExp, leveledUp }
}

/** `5 + 2*level()` CharAwareness / HeapAwareness duration (L194, L205). */
export function talismanAwarenessDuration(level: number): number {
  return 5 + 2 * Math.trunc(level)
}

/** Experience for a secret found by a scry (L197-L211). */
export function talismanSecretExp(oldTerrain: number): number {
  if (oldTerrain === Terrain.SECRET_TRAP) return 10
  if (oldTerrain === Terrain.SECRET_DOOR) return 100
  return 0
}

export interface TalismanChargeTickInput {
  readonly level: number
  readonly charge: number
  readonly partialCharge: number
  readonly cursed: boolean
  readonly magicImmune: boolean
  readonly regenerationOn: boolean
  /** `RingOfEnergy.artifactChargeMultiplier(hero)`. */
  readonly chargeMultiplier: number
}

export interface TalismanChargeTickResult extends ChainsChargeResult {
  /** The `full_charge` positive log fires when the cap is reached this tick. */
  readonly full: boolean
}

/**
 * `TalismanOfForesight.Foresight.act` charge branch (L264-L291): `0.05 + 0.005*level`
 * per hero turn (0.05 at +0 up to 0.10 at +10), times the RingOfEnergy
 * multiplier, only while below the 100 cap, uncursed, not MagicImmune and
 * Regeneration is on. On reaching the cap the partial accumulator is cleared
 * and the full-charge message fires.
 */
export function talismanChargeTick(input: TalismanChargeTickInput): TalismanChargeTickResult {
  let charge = Math.trunc(input.charge)
  let partial = f32(input.partialCharge)
  let full = false
  if (charge < TALISMAN_CHARGE_CAP && !input.cursed && !input.magicImmune && input.regenerationOn) {
    const base = f32(f32(0.05) + f32(Math.trunc(input.level) * f32(0.005)))
    partial = f32(partial + f32(base * f32(input.chargeMultiplier)))
    while (partial >= 1) {
      partial = f32(partial - 1)
      charge++
      if (charge >= TALISMAN_CHARGE_CAP) {
        partial = 0
        full = true
      }
    }
  }
  return { charge, partialCharge: partial, full }
}

/**
 * `TalismanOfForesight.charge(Hero, amount)` (L102-L117): `2*amount` partial
 * charge, clamped at 100 with the partial accumulator cleared and the
 * full-charge message emitted once.
 */
export function talismanChargeFromAmount(
  input: TalismanChargeTickInput,
  amount: number,
): TalismanChargeTickResult {
  let charge = Math.trunc(input.charge)
  let partial = f32(input.partialCharge)
  if (input.cursed || input.magicImmune) return { charge, partialCharge: partial, full: false }
  let full = false
  if (charge < TALISMAN_CHARGE_CAP) {
    partial = f32(partial + f32(f32(2) * f32(amount)))
    while (partial >= 1) {
      charge++
      partial = f32(partial - 1)
    }
    if (charge >= TALISMAN_CHARGE_CAP) {
      charge = TALISMAN_CHARGE_CAP
      partial = 0
      full = true
    }
  }
  return { charge, partialCharge: partial, full }
}

/**
 * `Level.cleanWalls` discoverable mask (Level.java L943-L962): a cell is
 * discoverable when any of its nine neighbours (including itself) is not a
 * plain/decorated wall. Upstream does not bounds-check the row wrap; the cell
 * range check below is the same one it uses.
 */
export function discoverableMask(
  terrain: readonly number[],
  width: number,
): boolean[] {
  const length = terrain.length
  const mask = new Array<boolean>(length).fill(false)
  for (let cell = 0; cell < length; cell++) {
    let discoverable = false
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const neighbour = cell + dx + dy * width
        if (neighbour < 0 || neighbour >= length) continue
        const tile = terrain[neighbour]
        if (tile !== Terrain.WALL && tile !== Terrain.WALL_DECO) {
          discoverable = true
          break
        }
      }
      if (discoverable) break
    }
    mask[cell] = discoverable
  }
  return mask
}

/**
 * `TalismanOfForesight.Foresight.checkAwareness` (L294-L356): search the 7x7
 * area around the hero for a secret, searchable trap inside the hero's field of
 * view. `Dungeon.level.secret` is the Terrain.SECRET flag and SECRET_DOOR is
 * excluded; `canBeSearched` is false only for TenguDartTrap upstream.
 */
export function talismanSensesSearchableTrap(
  heroPos: number,
  width: number,
  height: number,
  heroFov: readonly boolean[],
  terrain: readonly number[],
  trapCanBeSearched: (cell: number) => boolean,
): boolean {
  const cx = heroPos % width
  const cy = Math.floor(heroPos / width)
  const distance = 3
  const ax = Math.max(0, cx - distance)
  const bx = Math.min(width - 1, cx + distance)
  const ay = Math.max(0, cy - distance)
  const by = Math.min(height - 1, cy + distance)
  for (let y = ay; y <= by; y++) {
    for (let x = ax; x <= bx; x++) {
      const cell = x + y * width
      const tile = terrain[cell]
      if (tile === undefined) continue
      if (!heroFov[cell]) continue
      if ((terrainFlags(tile) & TerrainFlag.SECRET) === 0) continue
      if (tile === Terrain.SECRET_DOOR) continue
      if (trapCanBeSearched(cell)) return true
    }
  }
  return false
}

/** `Trap.canBeSearched`: every ported trap except `TenguDartTrap` (L31-L34). */
export function trapCanBeSearched(typeId: string): boolean {
  return typeId !== 'trap:tengu-dart'
}

/**
 * The scry target adjustment (TalismanOfForesight.java L144-L176): a target
 * adjacent to the hero is reflected one more cell away, then a target beyond
 * `maxDist` (from true distance 3 upward) is pulled back along its Ballistica
 * to the furthest path cell that is still within `maxDist`.
 *
 * Ballistica walks the upstream line; the caller owns `trueDistance` (grid.ts)
 * and the map view.
 */
export interface TalismanTargetAdjustment {
  readonly target: number
  readonly distance: number
}

export function talismanAdjustScryTarget(
  heroPos: number,
  requested: number,
  width: number,
  height: number,
  charge: number,
  level: number,
  world: BallisticaWorld,
): TalismanTargetAdjustment {
  const maxDist = talismanMaxDist(level, charge)
  let target = requested
  // Upstream has no bounds check here; a reflection off the map edge cannot
  // produce a usable Ballistica endpoint, so keep the requested cell instead.
  if (Math.max(Math.abs((target % width) - (heroPos % width)), Math.abs(Math.floor(target / width) - Math.floor(heroPos / width))) === 1) {
    const reflected = target + (target - heroPos)
    if (reflected >= 0 && reflected < width * height) target = reflected
  }
  let distance = trueDistance(width, heroPos, target)
  if (distance >= 3 && distance > maxDist) {
    const trajectory = ballistica(heroPos, target, BallisticaFlags.STOP_TARGET, world)
    for (let index = 0; index < trajectory.path.length; index++) {
      const step = trajectory.path[index]!
      // Upstream keeps scanning after a cell exceeds maxDist; only cells within
      // the limit replace the target.
      if (trueDistance(width, heroPos, step) <= maxDist) target = step
    }
    distance = trueDistance(width, heroPos, target)
  }
  return { target, distance }
}
