/*
 * `items/scrolls/exotic/*` rules and codecs at pinned commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 *
 * This module is the pure rules layer for the nine ported exotic scrolls that
 * did not exist before this batch: Challenge, Dread, Foresight, Metamorphosis,
 * MysticalEnergy, Passage, PrismaticImage, PsionicBlast and SirensSong. It has
 * no engine, DOM or time dependency: callers pass map/passable data and the
 * gameplay `GameRandom`, so the authoritative engine stays the only state
 * owner.
 *
 * Upstream classes covered here (methods cited next to each rule):
 *   items/scrolls/exotic/ScrollOfChallenge.java   ChallengeArena.setup/act
 *   items/scrolls/exotic/ScrollOfDread.java       ScrollOfDread.doRead + Dread
 *   items/scrolls/exotic/ScrollOfForesight.java   Foresight.DURATION/DISTANCE
 *   items/scrolls/exotic/ScrollOfMysticalEnergy.java
 *   items/scrolls/exotic/ScrollOfPassage.java     returnDepth formula
 *   items/scrolls/exotic/ScrollOfPrismaticImage.java + buffs/PrismaticGuard
 *   items/scrolls/exotic/ScrollOfPsionicBlast.java
 *   items/scrolls/exotic/ScrollOfSirensSong.java + Charm/Enthralled
 */
import type { ActorId, ComponentState, ContentId, JsonObject } from './contracts'

/* -------------------------------------------------------------------------- */
/* Buff ids and upstream durations                                            */
/* -------------------------------------------------------------------------- */

export const CHALLENGE_ARENA_ACTOR_TYPE_ID = 'buff:challenge-arena' as const satisfies ContentId
export const CHALLENGE_ARENA_COMPONENT_ID = 'engine:challenge-arena' as const satisfies ContentId
export const DREAD_ACTOR_TYPE_ID = 'buff:dread' as const satisfies ContentId
export const DREAD_COMPONENT_ID = 'engine:dread' as const satisfies ContentId
export const TERROR_ACTOR_TYPE_ID = 'buff:terror' as const satisfies ContentId
export const TERROR_COMPONENT_ID = 'engine:terror' as const satisfies ContentId
export const FORESIGHT_ACTOR_TYPE_ID = 'buff:foresight' as const satisfies ContentId
export const FORESIGHT_COMPONENT_ID = 'engine:foresight' as const satisfies ContentId
export const ARTIFACT_RECHARGE_ACTOR_TYPE_ID = 'buff:artifact-recharge' as const satisfies ContentId
export const ARTIFACT_RECHARGE_COMPONENT_ID = 'engine:artifact-recharge' as const satisfies ContentId
export const PRISMATIC_GUARD_ACTOR_TYPE_ID = 'buff:prismatic-guard' as const satisfies ContentId
export const PRISMATIC_GUARD_COMPONENT_ID = 'engine:prismatic-guard' as const satisfies ContentId

/** `ChallengeArena.DURATION = 100`. */
export const CHALLENGE_ARENA_DURATION = 100
/** `Dread.DURATION = 20`. */
export const DREAD_DURATION = 20
/** `Terror.DURATION = 20`. */
export const TERROR_DURATION = 20
/** `Foresight.DURATION = 400` and `Foresight.DISTANCE = 8`. */
export const FORESIGHT_DURATION = 400
export const FORESIGHT_DISTANCE = 8
/** `ArtifactRecharge.DURATION = 30`. */
export const ARTIFACT_RECHARGE_DURATION = 30
/** `Charm.DURATION = 10`. */
export const CHARM_DURATION = 10
/** `Dread.recover()` subtracts five turns. */
export const DREAD_RECOVER_TURNS = 5
/** `PrismaticGuard` only spawns when a visible enemy is strictly closer than 5. */
export const PRISMATIC_GUARD_RANGE = 5

/* -------------------------------------------------------------------------- */
/* Challenge arena                                                            */
/* -------------------------------------------------------------------------- */

/**
 * `ChallengeArena.setup`: boss arenas (depths 5/10/20) always use distance 1.
 * Otherwise the radius follows the number of cells visible from the hero's
 * position with a shadow-cast radius of 8: under 30 -> 1, 100 or more -> 3,
 * otherwise 2. Depths 5/10/20 is exactly upstream (there is no depth 15 case).
 */
export function challengeArenaRadius(depth: number, visibleCells: number): 1 | 2 | 3 {
  if (depth === 5 || depth === 10 || depth === 20) return 1
  if (visibleCells < 30) return 1
  if (visibleCells >= 100) return 3
  return 2
}

/**
 * `PathFinder.buildDistanceMap(pos, BArray.or(passable, avoid), dist)` limited
 * to `dist`, then every reachable cell is added to `arenaPositions`.
 *
 * `Level.avoid` marks terrain that monsters path around but may still stand on;
 * the Web `MapState` has no AVOID cache, and every AVOID terrain in the ported
 * content is also `passable`, so `passable` is the exact reachable set here.
 * PathFinder's limited map walks the eight neighbours, not the four.
 */
export function challengeArenaPositions(
  passable: readonly boolean[],
  width: number,
  center: number,
  radius: number,
): number[] {
  if (!Number.isSafeInteger(center) || center < 0 || center >= passable.length) return []
  if (!Number.isSafeInteger(radius) || radius < 0) return []
  const height = Math.ceil(passable.length / width)
  const distance = new Map<number, number>([[center, 0]])
  const queue: number[] = [center]
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head]!
    const level = distance.get(cell)!
    if (level >= radius) continue
    const x = cell % width
    const y = Math.floor(cell / width)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const next = nx + ny * width
        if (!passable[next] || distance.has(next)) continue
        distance.set(next, level + 1)
        queue.push(next)
      }
    }
  }
  return [...distance.keys()].sort((a, b) => a - b)
}

export interface ChallengeArenaState {
  readonly targetId: ActorId
  readonly left: number
  readonly positions: readonly number[]
}

export function readChallengeArenaData(data: JsonObject): ChallengeArenaState | null {
  const targetId = data.targetId
  const left = data.left
  const positions = data.positions
  if (!Number.isSafeInteger(targetId) || Number(targetId) <= 0) return null
  if (!Number.isSafeInteger(left) || Number(left) <= 0) return null
  if (!Array.isArray(positions) || positions.length === 0) return null
  if (!positions.every(cell => Number.isSafeInteger(cell) && Number(cell) >= 0)) return null
  return { targetId: Number(targetId), left: Number(left), positions: positions.map(Number) }
}

export function challengeArenaComponent(state: ChallengeArenaState): ComponentState {
  return {
    typeId: CHALLENGE_ARENA_COMPONENT_ID,
    version: 1,
    data: { targetId: state.targetId, left: state.left, positions: [...state.positions] },
  }
}

/* -------------------------------------------------------------------------- */
/* Dread and Terror                                                           */
/* -------------------------------------------------------------------------- */

/**
 * `Char.Property.BOSS`, `MINIBOSS` and `STATIC` all list `Dread.class` in their
 * immunities. The ported mob definitions carry the same property strings.
 */
export function dreadImmune(properties: readonly string[]): boolean {
  return properties.includes('BOSS') || properties.includes('MINIBOSS') || properties.includes('STATIC')
}

/** `AllyBuff` is listed by the same three properties (SirensSong Enthralled). */
export function allyBuffImmune(properties: readonly string[]): boolean {
  return dreadImmune(properties)
}

export interface DreadState {
  readonly targetId: ActorId
  readonly left: number
  /** `Dread.object`: the hero id that caused the fear. */
  readonly object: number
}

export function readDreadData(data: JsonObject): DreadState | null {
  const targetId = data.targetId
  const left = data.left
  const object = data.object
  if (!Number.isSafeInteger(targetId) || Number(targetId) <= 0) return null
  if (!Number.isSafeInteger(left) || Number(left) <= 0) return null
  if (!Number.isSafeInteger(object) || Number(object) < 0) return null
  return { targetId: Number(targetId), left: Number(left), object: Number(object) }
}

export function dreadComponent(state: DreadState): ComponentState {
  return { typeId: DREAD_COMPONENT_ID, version: 1, data: { targetId: state.targetId, left: state.left, object: state.object } }
}

export interface TerrorState {
  readonly targetId: ActorId
  readonly left: number
  readonly object: number
}

export function readTerrorData(data: JsonObject): TerrorState | null {
  const targetId = data.targetId
  const left = data.left
  const object = data.object
  if (!Number.isSafeInteger(targetId) || Number(targetId) <= 0) return null
  if (!Number.isSafeInteger(left) || Number(left) <= 0) return null
  if (!Number.isSafeInteger(object) || Number(object) < 0) return null
  return { targetId: Number(targetId), left: Number(left), object: Number(object) }
}

export function terrorComponent(state: TerrorState): ComponentState {
  return { typeId: TERROR_COMPONENT_ID, version: 1, data: { targetId: state.targetId, left: state.left, object: state.object } }
}

/* -------------------------------------------------------------------------- */
/* Foresight                                                                  */
/* -------------------------------------------------------------------------- */

export interface ForesightState {
  readonly targetId: ActorId
  readonly left: number
}

export function readForesightData(data: JsonObject): ForesightState | null {
  const targetId = data.targetId
  const left = data.left
  if (!Number.isSafeInteger(targetId) || Number(targetId) <= 0) return null
  if (!Number.isSafeInteger(left) || Number(left) <= 0) return null
  return { targetId: Number(targetId), left: Number(left) }
}

export function foresightComponent(state: ForesightState): ComponentState {
  return { typeId: FORESIGHT_COMPONENT_ID, version: 1, data: { targetId: state.targetId, left: state.left } }
}

/**
 * `Hero.search` with Foresight uses `Foresight.DISTANCE`, `circular = true`,
 * and `chance = 1f` for every secret. `ShadowCaster.rounding[8]` is the
 * Euclidean circle used by the upstream loop; the same `dx*dx + dy*dy <= r*r`
 * ordering is used here (row-major cell order).
 */
export function foresightCells(width: number, height: number, pos: number, radius: number = FORESIGHT_DISTANCE): number[] {
  if (!Number.isSafeInteger(radius) || radius < 0) return []
  const cells: number[] = []
  const cx = pos % width
  const cy = Math.floor(pos / width)
  for (let y = Math.max(0, cy - radius); y <= Math.min(height - 1, cy + radius); y++) {
    const dy = Math.abs(cy - y)
    for (let x = Math.max(0, cx - radius); x <= Math.min(width - 1, cx + radius); x++) {
      const dx = Math.abs(cx - x)
      if (dx * dx + dy * dy <= radius * radius) cells.push(x + y * width)
    }
  }
  return cells
}

/* -------------------------------------------------------------------------- */
/* Artifact recharge                                                          */
/* -------------------------------------------------------------------------- */

export interface ArtifactRechargeState {
  readonly targetId: ActorId
  readonly left: number
  readonly ignoreHornOfPlenty: boolean
}

export function readArtifactRechargeData(data: JsonObject): ArtifactRechargeState | null {
  const targetId = data.targetId
  const left = data.left
  const ignoreHornOfPlenty = data.ignoreHornOfPlenty
  if (!Number.isSafeInteger(targetId) || Number(targetId) <= 0) return null
  if (typeof left !== 'number' || !Number.isFinite(left) || left <= 0) return null
  if (typeof ignoreHornOfPlenty !== 'boolean') return null
  return { targetId: Number(targetId), left, ignoreHornOfPlenty }
}

export function artifactRechargeComponent(state: ArtifactRechargeState): ComponentState {
  return {
    typeId: ARTIFACT_RECHARGE_COMPONENT_ID,
    version: 1,
    data: { targetId: state.targetId, left: state.left, ignoreHornOfPlenty: state.ignoreHornOfPlenty },
  }
}

/** `ArtifactRecharge.act`: `float chargeAmount = Math.min(1, left)`. */
export function artifactRechargeAmount(left: number): number {
  return Math.min(1, left)
}

/* -------------------------------------------------------------------------- */
/* Prismatic guard                                                            */
/* -------------------------------------------------------------------------- */

export interface PrismaticGuardState {
  readonly targetId: ActorId
  /** `PrismaticGuard.HP`, a float in upstream. */
  readonly hp: number
  /** `PrismaticGuard.powerOfManyTurns`, kept across image spawn/return. */
  readonly powerOfManyTurns?: number
}

export function readPrismaticGuardData(data: JsonObject): PrismaticGuardState | null {
  const targetId = data.targetId
  const hp = data.hp
  if (!Number.isSafeInteger(targetId) || Number(targetId) <= 0) return null
  if (typeof hp !== 'number' || !Number.isFinite(hp) || hp < 0) return null
  return { targetId: Number(targetId), hp, powerOfManyTurns: Math.max(0, Number(data.powerOfManyTurns ?? 0)) }
}

export function prismaticGuardComponent(state: PrismaticGuardState): ComponentState {
  return { typeId: PRISMATIC_GUARD_COMPONENT_ID, version: 1, data: { targetId: state.targetId, hp: state.hp, powerOfManyTurns: state.powerOfManyTurns ?? 0 } }
}

/** `PrismaticGuard.maxHP(hero) = 10 + floor(hero.lvl * 2.5f)`. */
export function prismaticGuardMaxHp(heroLevel: number): number {
  return 10 + Math.floor(Math.fround(heroLevel * 2.5))
}

/* -------------------------------------------------------------------------- */
/* Psionic blast                                                              */
/* -------------------------------------------------------------------------- */

/**
 * `mob.damage(Math.round(mob.HT/2f + mob.HP/2f), this)`: a full-health target
 * always takes exactly HT and dies, while damaged targets take less.
 */
export function psionicMobDamage(ht: number, hp: number): number {
  return Math.round(Math.fround(ht / 2) + Math.fround(hp / 2))
}

/**
 * `Math.max(0, Math.round(curUser.HT*(0.5f * (float)Math.pow(0.9, targets.size()))))`.
 * Each visible enemy reduces the self-damage by ten percent multiplicatively.
 */
export function psionicHeroDamage(ht: number, targets: number): number {
  return Math.max(0, Math.round(Math.fround(ht * Math.fround(0.5 * Math.pow(0.9, targets)))))
}

/* -------------------------------------------------------------------------- */
/* Scroll of Passage                                                          */
/* -------------------------------------------------------------------------- */

/**
 * `InterlevelScene.returnDepth = Math.max(1, depth - 1 - (depth-2)%5)` with
 * Java's truncating remainder (so depth 1 gives 1 and depth 6 gives 1).
 */
export function passageReturnDepth(depth: number): number {
  if (!Number.isSafeInteger(depth) || depth < 1) return 1
  return Math.max(1, depth - 1 - ((depth - 2) % 5))
}

/* -------------------------------------------------------------------------- */
/* Scroll of Divination                                                       */
/* -------------------------------------------------------------------------- */

export interface DivinationRandom {
  chances(weights: readonly number[]): number
  Int(maxExclusive: number): number
}

export interface DivinationPools {
  readonly potions: readonly string[]
  readonly scrolls: readonly string[]
  readonly rings: readonly string[]
}

/**
 * `ScrollOfDivination.doRead`: up to four distinct unknown item *classes*.
 * Each pick chooses potion/scroll/ring with weights 3/3/3, decrements that
 * class weight, and removes the identified class from its pool. Empty classes
 * are retried with weight 0; if every remaining weight is zero (only possible
 * when a class still has entries) upstream resets the weights and retries.
 */
export function divinationPicks(random: DivinationRandom, pools: DivinationPools, maxPicks = 4): string[] {
  const potions = [...pools.potions]
  const scrolls = [...pools.scrolls]
  const rings = [...pools.rings]
  let total = potions.length + scrolls.length + rings.length
  const baseProbs = [3, 3, 3]
  const probs = [...baseProbs]
  const picked: string[] = []
  let left = maxPicks
  while (left > 0 && total > 0) {
    let category = random.chances(probs)
    if (category < 0) {
      for (let index = 0; index < probs.length; index++) probs[index] = baseProbs[index]!
      category = random.chances(probs)
      if (category < 0) break
    }
    if (category === 0) {
      if (potions.length === 0) { probs[0] = 0; continue }
      probs[0] = probs[0]! - 1
      const index = random.Int(potions.length)
      picked.push(potions[index]!)
      potions.splice(index, 1)
    } else if (category === 1) {
      if (scrolls.length === 0) { probs[1] = 0; continue }
      probs[1] = probs[1]! - 1
      const index = random.Int(scrolls.length)
      picked.push(scrolls[index]!)
      scrolls.splice(index, 1)
    } else {
      if (rings.length === 0) { probs[2] = 0; continue }
      probs[2] = probs[2]! - 1
      const index = random.Int(rings.length)
      picked.push(rings[index]!)
      rings.splice(index, 1)
    }
    left--
    total--
  }
  return picked
}
