import { challengeSample, CHALLENGE_COUNT, pitfallSample, sacrificialSample, shaftSample, SHAFT_EMISSIONS } from './decorative-particles'
/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of the event-driven particle bursts. Families:
 *
 * 1. BlastParticle — `Bomb.explode` (items/bombs/Bomb.java:151-155) calls
 *    `CellEmitter.center(cell).burst(BlastParticle.FACTORY, 30)` when
 *    `explodesDestructively()` and `Dungeon.level.heroFOV[cell]`. RegrowthBomb
 *    overrides `explodesDestructively()` to false, and the port carries that as
 *    `destructive: false`. BlastParticle (effects/particles/BlastParticle.java):
 *    PixelParticle.Shrinking, 0xEE7722, `lightMode()` (additive), size 8,
 *    `lifespan = Random.Float()` (0..1 s), `acc(0, +50)`,
 *    `speed.polar(-Random(PI), Random(32, 64))`,
 *    `am = left > 0.8 ? (1-left)*5 : 1`.
 *
 * 2. Speck ROCK — falling rock chips above a rockfall impact:
 *    `RockfallTrap.java:92` and `GnollRockfallTrap.java:78` start
 *    `Speck.factory(Speck.ROCK)` at `cell - width`, 10 particles at a 70 ms
 *    interval; `GnollGeomancer.java:417` and `CavesBossLevel.java:328` use the
 *    same 0.07 s / 10 recipe. Speck ROCK (effects/Speck.java:285-292, 477-478):
 *    `angle = Random.Float(360)`, `angularSpeed = ±Random.Float(360)`,
 *    `scale = Random.Float(1, 2)`, `speed(0, 64)`, lifespan 0.2 s, and the spawn
 *    point is raised by `speed.y * lifespan` (= 12.8 px) so the chip falls into
 *    the cell; `am = p < 0.2 ? p*5 : 1`. Neither trap checks heroFov, so the
 *    port does not gate these on visibility either.
 *
 * 3. ShrapnelBomb — `explode` (items/bombs/ShrapnelBomb.java:59-65) shadow-casts
 *    `explosionRange() = 8` and bursts `BlastParticle.FACTORY` ×5 on every
 *    `heroFOV` non-solid cell; the port's `terrain {action:'shrapnel'}` carries
 *    those cells.
 *
 * 4. SmokeParticle — the dust a destructive bomb leaves behind. `Bomb.java:171-174`
 *    bursts `SmokeParticle.FACTORY` ×4 on every heroFOV cell the blast reached
 *    (the port's `terrain {action:'explosion', cells}` already lists them).
 *    `SmokeParticle` (effects/particles/SmokeParticle.java:50-83): colour
 *    0x222222, `acc(0, -40)`, lifespan `Random.Float(0.6, 1)`, `speed` ±4/±8,
 *    `am = p > 0.8 ? 2 - 2p : p * 0.5` and `size(16 - p * 8)` — it grows from
 *    8 px to 16 px while rising, and is normal-blended.
 *
 * 5. FlameParticle — the fire puff of `BlazingTrap.activate` (levels/traps/
 *    BlazingTrap.java:56): `burst(FlameParticle.FACTORY, 5)` on every cell of the
 *    distance map, no heroFov gate. `FlameParticle` is a `PixelParticle.Shrinking`
 *    (effects/particles/FlameParticle.java:28-72): colour 0xEE7722, additive,
 *    lifespan 0.6 s, `acc(0, -80)`, `size = 4` shrinking to nothing and
 *    `am = p > 0.8 ? (1 - p) * 5 : 1`.
 *
 * 6. LeafParticle — the leaves a plant throws when it dies or is trampled
 *    (`Plant.activate`/`die` paths emit `terrain {action:'plant-leaves', cell, count}`).
 *    `LeafParticle` (effects/particles/LeafParticle.java:30-72) is a
 *    `PixelParticle.Shrinking`: lifespan 1.2 s, `acc(0, 25)` (drifting down),
 *    `speed(Random(-8, +8), -20)` (thrown up 20 px/s), `size = Random(2, 3)`,
 *    normal blend, and each particle samples a colour between 0x004400 and
 *    0x88CC44 (`ColorMath.random`).
 *
 * 7. Speck WOOL — the wool puff of a flock-trap spawn and of the rogue
 *    SmokeBomb. `FlockTrap.java:67` bursts `Speck.WOOL` ×4 at every cell a sheep
 *    lands on; `SmokeBomb.java:140` bursts ×10 at the hero's cell before the
 *    teleport. Speck WOOL (effects/Speck.java:278-283, 492-493): lifespan 0.5 s,
 *    `speed.set(0, -50)`, random angle/angular speed, and `scale.set(1 - p)`
 *    shrinking to nothing; no `am` case, so alpha stays 1. `factory(type)`
 *    defaults `lightMode()` to false.
 *
 * 8. Speck STEAM — `Heap.evaporateFX` (items/Heap.java:355-357) bursts
 *    `Speck.factory(Speck.STEAM)` ×5 where a burning heap's dewdrops evaporate.
 *    Speck STEAM (effects/Speck.java:318-323, 504-516): lifespan 1 s,
 *    `speed.y = -Random.Float(10, 15)`, and `am = sqrt((p < 0.5 ? p : 1 - p) *
 *    0.5)` with `scale.set(1 + p)` where `p = left/lifespan`; the sprite therefore
 *    starts at 2× and shrinks to 1×, with alpha peaking at 0.5 mid-life. Speck
 *    reuses the white `film.get(STEAM)` frame, normal blend.
 *
 * 9. Speck BONE — `Heap.open` on a `REMAINS` or `SKELETON` heap
 *    (`Heap.java:88-92`) starts `Speck.factory(Speck.BONE)` ×3 at 0.1 s
 *    intervals. Speck BONE (effects/Speck.java:262-268, 472-475): lifespan
 *    0.2 s, `speed.polar(Random.Float(2π), 24 / lifespan)` (120 px/s in a
 *    random direction), `acc(0, 128)`, and `am = p < 0.9 ? 1 : (1-p)*10`;
 *    rotation is not drawn, matching the other Speck families.
 *
 * 10. Speck HEART — charm/heart puffs. Affection (`Affection.java:51-52`)
 *    starts ×5 at 0.2 s on the charmed attacker; `WandOfTransfusion`
 *    (`WandOfTransfusion.java:133`) ×3 on a charmed target; `ScrollOfSirensSong`
 *    (`ScrollOfSirensSong.java:103`) bursts ×10 on the enthralled target.
 *    Speck HEART (effects/Speck.java:306-310, 495-497): lifespan 1 s,
 *    `speed(Random(-10,+10), -40)`, `angularSpeed = ±Random(45)`,
 *    `scale.set(1 - p)` and `am = 1 - p*p`; rotation is not drawn.
 *    `ScrollOfSirensSong` also starts ×5 on the hero and on every other charmed
 *    mob (`:93,98`); the port carries those cells as `others`.
 *
 * 11. PurpleParticle.BURST — `WandOfDisintegration.onZap` (`:116`) bursts
 *    `Random.IntRange(1,2)` purple particles on every beam-path cell, then again
 *    on each damaged char (`:127`). PurpleParticle
 *    (effects/particles/PurpleParticle.java:47-86): lifespan 0.5 s,
 *    `speed.polar(Random(2π), Random(16,32))`, additive (`lightMode`), alpha
 *    `p = left/lifespan`, size `1 → 5`, colour interpolates from 0xFF0044 at
 *    birth to 0x220066 at death.
 *
 * 12. SparkParticle — DM100's eye bolt (`DM100.java:103`, 3 on a hit),
 *    DM300's barrier recharge (`DM300.java:339`, STATIC ×20 at 50 ms),
 *    Pylon shock cells (`Pylon.java:119`, 3 per visible cell), and the
 *    electrified floors of the DM-300 arena (`CavesBossLevel.DIRECTED_SPARKS`,
 *    directed sparks that travel toward the nearest pylon). SparkParticle
 *    (effects/particles/SparkParticle.java:40-89): additive, size 5, lifespan
 *    `Random.Float(0.5, 1)` (STATIC `0.25..0.5`), `acc(0, +50)`,
 *    `speed.polar(-Random(PI), Random(20, 40))`, `size *= left/lifespan`.
 *    STATIC has no speed or acceleration and stays on the cell centre.
 *
 * CellEmitter.get(cell) sits at the cell centre (`DungeonTilemap.SIZE = 16`
 * world px per tile). All randomness comes from a hash of the event id plus the
 * particle index, so nothing here touches gameplay RNG and no engine state is
 * written.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

/** `CellEmitter.center(cell).burst(BlastParticle.FACTORY, 30)`. */
export const BLAST_COUNT = 30
/** `ShrapnelBomb.explode`: `blast(BlastParticle.FACTORY, 5)` per cell. */
export const SHRAPNEL_COUNT = 5
/** `Bomb.java:173` bursts 4 smoke particles on every affected heroFOV cell. */
export const SMOKE_COUNT = 4
export const SMOKE_MIN_LIFESPAN_MS = 600
export const SMOKE_MAX_LIFESPAN_MS = 1000
/** SmokeParticle `acc.set(0, -40)` (up) and its ±4 / ±8 initial speeds. */
export const SMOKE_ACC = 40
export const SMOKE_SPEED_X = 4
export const SMOKE_SPEED_Y = 8
/** `BlazingTrap.activate`: 5 FlameParticles per distance-mapped cell. */
export const FLAME_COUNT = 5
export const FLAME_LIFESPAN_MS = 600
/** FlameParticle `acc.set(0, -80)` and `size = 4`. */
export const FLAME_ACC = 80
export const FLAME_SIZE = 4
/** `LeafParticle`: fixed 1.2 s life, `acc(0, 25)`, speed (-8..8, -20), size 2..3. */
export const LEAF_LIFESPAN_MS = 1200
export const LEAF_ACC = 25
export const LEAF_SPEED_X = 8
export const LEAF_UP_SPEED = 20
/** BlastParticle's starting size in world px. */
export const BLAST_SIZE = 8
/** BlastParticle's gravity: `acc.set(0, +50)`. */
export const BLAST_GRAVITY = 50
/** Longest possible `Random.Float()` lifespan, in ms. */
export const BLAST_MAX_MS = 1000

/** `Speck.SIZE`. */
export const SPECK_SIZE = 7
/** `start(Speck.factory(Speck.ROCK), 0.07f, 10)` in RockfallTrap. */
export const ROCK_SPECK_COUNT = 10
/** `Hero.actMine`: two rock chips per wall, all at once. */
export const MINE_ROCK_COUNT = 2
export const ROCK_SPECK_INTERVAL_MS = 70
export const ROCK_SPECK_LIFESPAN_MS = 200
/** Speck ROCK `speed.set(0, 64)` in px/s. */
export const ROCK_FALL_SPEED = 64
/** `FlockTrap.java:67` bursts 4 WOOL per spawned sheep; `SmokeBomb.java:140` 10. */
export const WOOL_FLOCK_COUNT = 4
export const WOOL_SMOKE_COUNT = 10
/** `Thief.Fleeing.escaped` + every `Tengu` blink: 6 particles. */
export const WOOL_THIEF_COUNT = 6
/** Speck WOOL `speed.set(0, -50)`, lifespan 0.5 s. */
export const WOOL_RISE_SPEED = 50
export const WOOL_LIFESPAN_MS = 500
/** Speck HEALING: `speed.set(0, -20)`, `lifespan = 1f`, no acceleration. */
export const HEAL_LIFESPAN_MS = 1000
export const HEAL_RISE_SPEED = 20
/** `Heap.evaporateFX`: `burst(Speck.factory(Speck.STEAM), 5)`. */
export const STEAM_COUNT = 5
export const STEAM_LIFESPAN_MS = 1000
/** Speck STEAM `speed.y = -Random.Float(10, 15)`. */
export const STEAM_RISE_MIN = 10
export const STEAM_RISE_MAX = 15
/** `WandOfTransfusion`: `burst(HEALING, 2 + buffedLvl() / 2)`. */
/** `ShadowParticle.UP`: `lifespan = 1f`, size 6 shrinking linearly with `p = left/lifespan`. */
export const SHADOW_UP_LIFESPAN_MS = 1000
export function shadowUpAlpha(p: number): number {
  return p < 0.5 ? p * p * 4 : (1 - p) * 2
}

/** `Speck` LIGHT: no speed/acc, `lifespan = 1f`, `am = scale = p < 0.2 ? p*5 : (1-p)*1.25`. */
export const LIGHT_LIFESPAN_MS = 1000
export function lightRingAlpha(p: number): number {
  return p < 0.2 ? p * 5 : (1 - p) * 1.25
}

/** `Heap.open` starts `Speck.factory(Speck.BONE)` ×3 at 0.1 s intervals. */
export const BONE_COUNT = 3
export const BONE_INTERVAL_MS = 100
/** Speck BONE `lifespan = 0.2f`; speed is `24 / lifespan` = 120 px/s. */
export const BONE_LIFESPAN_MS = 200
export const BONE_SPEED = 120
/** Speck BONE `acc.set(0, 128)`. */
export const BONE_ACC = 128

/** `Speck` HEART: `lifespan = 1f`, `speed(Random(-10,+10), -40)`. */
export const HEART_LIFESPAN_MS = 1000
export const HEART_INTERVAL_MS = 200
export const HEART_SWAY = 10
export const HEART_RISE_SPEED = 40

/** `SparkParticle`: size 5, lifespan 0.5..1 s (STATIC 0.25..0.5 s). */
export const SPARK_SIZE = 5
export const SPARK_MIN_LIFESPAN_MS = 500
export const SPARK_MAX_LIFESPAN_MS = 1000
export const SPARK_STATIC_MIN_LIFESPAN_MS = 250
export const SPARK_STATIC_MAX_LIFESPAN_MS = 500
export const SPARK_SPEED_MIN = 20
export const SPARK_SPEED_MAX = 40
/** SparkParticle `acc.set(0, +50)`: sparks arc back down. */
export const SPARK_ACC = 50
/** `DM100.java:103`, `Pylon.java:119`. */
export const SPARK_COUNT = 3
/** `DM300.java:339`: 20 STATIC sparks at 0.05 s. */
export const BARRIER_SPARK_COUNT = 20
export const BARRIER_SPARK_INTERVAL_MS = 50
/** `FlashBangBomb.java:68`: 20 FACTORY sparks at the bomb cell. */
export const FLASHBANG_SPARK_COUNT = 20

/** `EarthParticle.FACTORY`: 8 particles at 0.05 s, size 0 -> 16 -> 0. */
export const EARTH_COUNT = 8
export const EARTH_INTERVAL_MS = 50
export const EARTH_LIFESPAN_MS = 500
export const EARTH_SIZE = 16
/** `MagicMissile.MagicParticle`: 0.5 s, size 1, speed +-10 px/s, 0x88CCFF. */
export const MAGIC_LIFESPAN_MS = 500
export const MAGIC_SPEED = 10
/** `ElmoParticle`: 0.6 s, size 4, rises under `acc.y=-80`, 0x22EE66. */
export const ELMO_LIFESPAN_MS = 600
export const ELMO_ACC = 80
export const ELMO_SIZE = 4
/** `ShadowParticle.CURSE`: 0.5 s, size 8, speed 16..32 px/s from the edge. */
export const CURSE_LIFESPAN_MS = 500
export const CURSE_SIZE = 8
/** `EarthParticle.FALLING`: 1 s, size 8, `acc.y=30`, `speed.y=-5`. */
export const DUST_COUNT = 10
export const DUST_INTERVAL_MS = 100
export const DUST_LIFESPAN_MS = 1000
export const DUST_SIZE = 8
/** `EarthParticle.FACTORY` samples `ColorMath.random(0x444444, 0x777766)`. */
const EARTH_RGB_MIN = [0x44, 0x44, 0x44] as const
const EARTH_RGB_MAX = [0x77, 0x77, 0x66] as const

/** `EnergyParticle.FACTORY`: 10 particles, 1 s, 24..32 px/s, size 5 -> 0. */
export const ENERGY_COUNT = 10
export const ENERGY_LIFESPAN_MS = 1000
export const ENERGY_SPEED_MIN = 24
export const ENERGY_SPEED_MAX = 32
export const ENERGY_SIZE = 5

/** `PurpleParticle.BURST`: lifespan 0.5 s, speed 16..32 px/s, size 1 -> 5. */
export const PURPLE_LIFESPAN_MS = 500
export const PURPLE_SPEED_MIN = 16
export const PURPLE_SPEED_MAX = 32
export const PURPLE_SIZE_MAX = 5

export function transfusionHealCount(level: number): number {
  return 2 + Math.floor(level / 2)
}
/** `DungeonTilemap.SIZE`. */
const TILE_WORLD_PX = 16

export type ParticleKind = 'blast' | 'rock' | 'wool' | 'smoke' | 'flame' | 'leaf' | 'heal' | 'light' | 'shadow' | 'steam' | 'bone' | 'heart' | 'purple' | 'spark' | 'earth' | 'energy' | 'dust' | 'magic' | 'elmo' | 'curse' | 'shaft' | 'challenge' | 'pitfall' | 'sacrificial'

export interface ParticleBurst {
  readonly kind: ParticleKind
  readonly id: string
  /** Cell the emitter is centred on. */
  readonly cell: number
  /** Map width, so the cell can be turned back into a centre point. */
  readonly width: number
  readonly seed: number
  readonly start: number
  readonly lifespanMs: number
  /** Particles in this burst; differs per family. */
  readonly count: number
  /** Spacing between particles for `start(interval, n)` emitters; `burst()` is 0. */
  readonly intervalMs?: number
  /** `SparkParticle.STATIC` keeps the cell centre and skips speed/acc. */
  readonly static?: boolean
  /** `PitfallParticle.FACTORY8` for DelayedPit instead of FACTORY4. */
  readonly large?: boolean
}

export interface Sample {
  /** Offset from the cell centre, in world px at source scale. */
  readonly dx: number
  readonly dy: number
  /** Drawn size in world px; 0 once the particle is dead. */
  readonly size: number
  readonly alpha: number
  /** `LeafParticle` samples its own colour; other families keep the burst's. */
  readonly tint?: string
  /** Rectangular families (ShaftParticle) override the square `size`. */
  readonly w?: number
  readonly h?: number
}

function seedOf(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return Math.abs(hash % 10000) / 10000
}

/** Deterministic [0,1) sample; stands in for one `Random.Float()` draw. */
export function hash(seed: number, index: number): number {
  let x = Math.imul(Math.round(seed * 10000) + index * 0x9e3779b1, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 0x100000000
}

// ---------------------------------------------------------------- BlastParticle

/** `Random.Float()` lifespan for one BlastParticle. */
export function blastLifespan(seed: number, index: number): number {
  return Math.max(0.001, Math.min(1, hash(seed, index * 3)))
}

/** One BlastParticle's state at `ageMs` after the burst. */
export function blastSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = blastLifespan(seed, index)
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const left = lifespan - t
  const angle = -hash(seed, index * 3 + 1) * Math.PI
  const speed = 32 + hash(seed, index * 3 + 2) * 32
  return {
    dx: Math.cos(angle) * speed * t,
    dy: Math.sin(angle) * speed * t + 0.5 * BLAST_GRAVITY * t * t,
    // PixelParticle.Shrinking: size * left / lifespan.
    size: BLAST_SIZE * (left / lifespan),
    // BlastParticle.update: fade in over the first 0.2 s, then hold.
    alpha: left > 0.8 ? Math.min(1, (1 - left) * 5) : 1,
  }
}

// ---------------------------------------------------------------- Speck ROCK

/**
 * One rock chip's state at `ageMs` after the emitter started. `index` selects
 * the drizzle slot, so particle `index` appears at `index * 70 ms`; upstream
 * `Emitter.start` draws a random delay inside one interval, which this replaces
 * with the deterministic slot.
 */
export function rockSample(seed: number, index: number, ageMs: number, intervalMs = ROCK_SPECK_INTERVAL_MS): Sample {
  const startedAt = index * intervalMs
  const age = ageMs - startedAt
  const lifespan = ROCK_SPECK_LIFESPAN_MS / 1000
  if (age < 0) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const t = Math.max(0, age / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = t / lifespan
  const scale = 1 + hash(seed, index * 2) // Random.Float(1, 2)
  // `this.y -= speed.y * lifespan`: spawn 12.8 px above the cell centre, then
  // fall at 64 px/s so the chip lands exactly at 200 ms.
  return {
    dx: 0,
    dy: -ROCK_FALL_SPEED * lifespan + ROCK_FALL_SPEED * t,
    size: SPECK_SIZE * scale,
    // Speck.update case ROCK: `am = p < 0.2f ? p * 5 : 1`.
    alpha: p < 0.2 ? Math.min(1, p * 5) : 1,
  }
}

/**
 * One Speck BONE chip at `ageMs`, after its 0.1 s emitter slot. Speck BONE
 * (`Speck.java:262-268`) launches at 120 px/s in a random direction and falls
 * with `acc(0, 128)`, fading out over the last 10% of its 0.2 s life.
 */
export function boneSample(seed: number, index: number, ageMs: number, intervalMs = BONE_INTERVAL_MS): Sample {
  const age = ageMs - index * intervalMs
  const lifespan = BONE_LIFESPAN_MS / 1000
  if (age < 0) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const t = Math.max(0, age / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = t / lifespan
  const angle = hash(seed, index * 2) * Math.PI * 2
  return {
    dx: Math.cos(angle) * BONE_SPEED * t,
    dy: Math.sin(angle) * BONE_SPEED * t + 0.5 * BONE_ACC * t * t,
    size: SPECK_SIZE,
    alpha: p < 0.9 ? 1 : (1 - p) * 10,
  }
}

/**
 * One Speck HEART at `ageMs`, after its emitter slot. Upstream gives the heart a
 * random horizontal speed in ±10 px/s and a constant 40 px/s rise, shrinking to
 * nothing over its 1 s life while `am = 1 - p*p` fades out quadratically.
 */
export function heartSample(seed: number, index: number, ageMs: number, intervalMs = HEART_INTERVAL_MS): Sample {
  const age = ageMs - index * intervalMs
  if (age < 0) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const t = Math.max(0, age / 1000)
  const lifespan = HEART_LIFESPAN_MS / 1000
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = t / lifespan
  const vx = (hash(seed, index * 2) - 0.5) * 2 * HEART_SWAY
  return {
    dx: vx * t,
    dy: -HEART_RISE_SPEED * t,
    size: SPECK_SIZE * (1 - p),
    alpha: 1 - p * p,
  }
}

/**
 * One PurpleParticle.BURST at `ageMs`. `p = left / lifespan` is 1 at birth, so
 * alpha falls linearly and size grows 1 -> 5 while the colour goes from
 * 0xFF0044 to 0x220066.
 */
export function purpleSample(seed: number, index: number, ageMs: number): Sample {
  const t = Math.max(0, ageMs / 1000)
  const lifespan = PURPLE_LIFESPAN_MS / 1000
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / lifespan
  const angle = hash(seed, index * 4) * Math.PI * 2
  const speed = PURPLE_SPEED_MIN + hash(seed, index * 4 + 1) * (PURPLE_SPEED_MAX - PURPLE_SPEED_MIN)
  return {
    dx: Math.cos(angle) * speed * t,
    dy: Math.sin(angle) * speed * t,
    size: PURPLE_SIZE_MAX - (PURPLE_SIZE_MAX - 1) * p,
    alpha: p,
    tint: `rgb(${Math.round(0x22 + (0xff - 0x22) * p)}, 0, ${Math.round(0x66 + (0x44 - 0x66) * p)})`,
  }
}

// -------------------------------------------------------------- SmokeParticle

/**
 * One smoke puff at `ageMs`. It rises under `acc(0, -40)`, grows from 8 px to
 * 16 px (`size(16 - p * 8)`, with `p = left / lifespan` counting down) and fades
 * in fast then out (`am = p > 0.8 ? 2 - 2p : p * 0.5`).
 */
export function smokeSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = (SMOKE_MIN_LIFESPAN_MS + hash(seed, index * 7) * (SMOKE_MAX_LIFESPAN_MS - SMOKE_MIN_LIFESPAN_MS)) / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / lifespan
  const vx = (hash(seed, index * 2) - 0.5) * 2 * SMOKE_SPEED_X
  const vy = (hash(seed, index * 2 + 1) - 0.5) * 2 * SMOKE_SPEED_Y
  return {
    dx: vx * t,
    // acc(0, -40) upward, in px/s^2.
    dy: (t > 0 ? vy * t - 0.5 * SMOKE_ACC * t * t : 0),
    size: 16 - p * 8,
    alpha: p > 0.8 ? Math.max(0, 2 - 2 * p) : p * 0.5,
  }
}

/**
 * The smoke blanket of a destructive blast: 4 particles on each affected cell
 * the hero can see (`Bomb.java:171-174`). `RegrowthBomb` never gets here because
 * its `explosion` event is not emitted as destructive.
 */
export function smokeBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain' || event.data.action !== 'explosion') return []
  if (event.levelId !== scene.id || !Array.isArray(event.data.cells)) return []
  const bursts: ParticleBurst[] = []
  for (const value of event.data.cells) {
    const cell = cellOf(value, scene.width, scene.height)
    if (cell === null || scene.tiles[cell]?.visibility !== 'visible') continue
    bursts.push({
      kind: 'smoke',
      id: `${event.id}:${cell}`,
      cell,
      width: scene.width,
      seed: seedOf(`${event.id}:${cell}`),
      start: 0,
      lifespanMs: SMOKE_MAX_LIFESPAN_MS,
      count: SMOKE_COUNT,
    })
  }
  return bursts
}

// -------------------------------------------------------------- FlameParticle

/**
 * One flame puff at `ageMs`: `PixelParticle.Shrinking` with `size = 4`, rising
 * under `acc(0, -80)` for 0.6 s, shrinking to nothing, and fading in over the
 * first 20% of its life (`am = p > 0.8 ? (1 - p) * 5 : 1`).
 */
export function flameSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = FLAME_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / lifespan
  return {
    dx: (hash(seed, index * 2) - 0.5) * 2,
    dy: t > 0 ? -0.5 * FLAME_ACC * t * t : 0,
    size: FLAME_SIZE * p,
    alpha: p > 0.8 ? (1 - p) * 5 : 1,
  }
}

/**
 * Fire puffs of the two fire traps, 5 per cell:
 * - `BlazingTrap.activate` bursts every cell its distance map reached;
 * - `BurningTrap.activate` bursts every non-solid neighbour of the trap cell.
 * Neither checks `heroFov`, so neither does this.
 */
export function flameBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain') return []
  if (event.levelId !== scene.id) return []
  // `Firebloom.activate` singles out one FOV cell with an explicit count.
  if (event.data.action === 'plant-flames') {
    const cell = cellOf(event.data.cell, scene.width, scene.height)
    const count = typeof event.data.count === 'number' ? event.data.count : FLAME_COUNT
    if (cell === null) return []
    return [{
      kind: 'flame', id: `${event.id}:${cell}`, cell, width: scene.width,
      seed: seedOf(`${event.id}:${cell}`), start: 0, lifespanMs: FLAME_LIFESPAN_MS, count,
    }]
  }
  if (event.data.action !== 'blazing-trap' && event.data.action !== 'burning-trap') return []
  if (!Array.isArray(event.data.cells)) return []
  const bursts: ParticleBurst[] = []
  for (const value of event.data.cells) {
    const cell = cellOf(value, scene.width, scene.height)
    if (cell === null) continue
    bursts.push({
      kind: 'flame',
      id: `${event.id}:${cell}`,
      cell,
      width: scene.width,
      seed: seedOf(`${event.id}:${cell}`),
      start: 0,
      lifespanMs: FLAME_LIFESPAN_MS,
      count: FLAME_COUNT,
    })
  }
  return bursts
}

// --------------------------------------------------------------- LeafParticle

/**
 * One leaf at `ageMs`: thrown up at 20 px/s, drifting back down under
 * `acc(0, 25)`, shrinking from `Random(2, 3)` px to nothing over 1.2 s.
 * `ColorMath.random(0x004400, 0x88CC44)` is reproduced from the same hash stream.
 */
export function leafSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = LEAF_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / lifespan
  const startSize = 2 + hash(seed, index * 11)
  const green = hash(seed, index * 13)
  return {
    dx: (hash(seed, index * 2) - 0.5) * 2 * LEAF_SPEED_X * t,
    dy: t > 0 ? -LEAF_UP_SPEED * t + 0.5 * LEAF_ACC * t * t : 0,
    size: startSize * p,
    alpha: 1,
    tint: `rgb(${Math.round(green * 0x88)}, ${Math.round(0x44 + green * (0xcc - 0x44))}, ${Math.round(green * 0x44)})`,
  }
}

/**
 * `Hero.actMine` on a `WALL`: `CellEmitter.get(dst).burst(Speck.factory(ROCK), 2)`
 * plus `PixelScene.shake(0.5, 0.5)` — the burst rides the existing `mined-wall`
 * event, which only the WALL branch emits (WALL_DECO shakes without particles).
 */
export function minedWallBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain' || event.data.action !== 'mined-wall') return []
  if (event.levelId !== scene.id) return []
  const cell = cellOf(event.data.cell, scene.width, scene.height)
  if (cell === null) return []
  return [{
    kind: 'rock', id: `${event.id}:${cell}`, cell, width: scene.width,
    seed: seedOf(`${event.id}:${cell}`), start: 0,
    lifespanMs: ROCK_SPECK_LIFESPAN_MS, count: MINE_ROCK_COUNT, intervalMs: 0,
  }]
}

/** Leaves a plant throws on its own cell (count comes from the plant event). */
export function leafBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain' || event.data.action !== 'plant-leaves') return []
  if (event.levelId !== scene.id) return []
  const cell = cellOf(event.data.cell, scene.width, scene.height)
  if (cell === null) return []
  const count = typeof event.data.count === 'number' ? event.data.count : 4
  return [{
    kind: 'leaf', id: `${event.id}:${cell}`, cell, width: scene.width,
    seed: seedOf(`${event.id}:${cell}`), start: 0, lifespanMs: LEAF_LIFESPAN_MS, count,
  }]
}

// ---------------------------------------------------------------- Speck WOOL

/**
 * One wool chip at `ageMs`: rises 50 px/s for 0.5 s while shrinking from
 * `Speck.SIZE` to zero. Upstream rotates the sprite instead of spreading the
 * four chips, so the port gives them a deterministic ±2.5 px horizontal offset
 * to read as a puff (documented deviation: no rotation).
 */
export function woolSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = WOOL_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = t / lifespan
  return {
    dx: (hash(seed, index * 2) - 0.5) * 5,
    dy: t > 0 ? -WOOL_RISE_SPEED * t : 0,
    // Speck.update case WOOL: `scale.set(1 - p)`.
    size: SPECK_SIZE * (1 - p),
    alpha: 1,
  }
}

/**
 * WOOL puffs that ride existing port events. Upstream sites and counts:
 * `FlockTrap.java:67` 4 per sheep, `SmokeBomb.java:140` 10,
 * `Thief.Fleeing.escaped` 6 behind heroFOV, `Challenge.duel` 6,
 * `StoneOfFlock.java:64,68` 4 per sheep plus 4 at the target,
 * `WoollyBomb.java:70` 4 per sheep, `CursedWand.java:717` 4,
 * `Ratmogrify.java:163,245` 4, `Tengu.jump` 6 at both ends behind heroFOV,
 * `PrisonBossLevel.java:455,503` 6 at Tengu's appearance, and the death puffs
 * of DM100 (5), DM200 (8), DM201 (8) and the Imp (15).
 */
export function woolBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id) return []
  const data = event.data
  const action = data.action
  const bursts: ParticleBurst[] = []
  const add = (value: unknown, count: number, suffix: string, requireVisible = false): void => {
    const cell = cellOf(value, scene.width, scene.height)
    if (cell === null) return
    if (requireVisible && scene.tiles[cell]?.visibility !== 'visible') return
    const id = suffix ? `${event.id}:${suffix}` : event.id
    bursts.push({
      kind: 'wool', id, cell, width: scene.width, seed: seedOf(id),
      start: 0, lifespanMs: WOOL_LIFESPAN_MS, count,
    })
  }
  const spawnedCells = (): unknown[] => {
    if (Array.isArray(data.cells)) return data.cells
    if (!Array.isArray(data.mobIds)) return []
    return data.mobIds.map(id => scene.actors.find(actor => actor.id === Number(id))?.cell)
  }
  if (event.type === 'buff' && action === 'flock-trap') add(event.to, WOOL_FLOCK_COUNT, '')
  else if (event.type === 'terrain' && action === 'smoke-bomb') add(data.cell, WOOL_SMOKE_COUNT, '')
  else if (event.type === 'move' && action === 'thief-escape-teleport') add(data.to, WOOL_THIEF_COUNT, '', true)
  else if (event.type === 'terrain' && action === 'challenge-blink') add(data.cell, WOOL_THIEF_COUNT, '')
  else if (event.type === 'buff' && action === 'stone-flock') {
    add(data.cell, WOOL_STONE_TARGET_COUNT, 'target')
    for (const [index, cell] of spawnedCells().entries()) add(cell, WOOL_STONE_COUNT, `sheep:${index}`)
  } else if (event.type === 'buff' && action === 'woolly-bomb') {
    for (const [index, cell] of spawnedCells().entries()) add(cell, WOOL_WOOLLY_COUNT, `sheep:${index}`)
  } else if (event.type === 'buff' && action === 'cursed-wand-sheep-polymorph') add(data.cell, WOOL_POLYMORPH_COUNT, '')
  else if (event.type === 'buff' && (action === 'ratmogrify' || action === 'ratmogrify-restore')) add(event.from, WOOL_RATMORGRIFY_COUNT, '')
  else if (event.type === 'move' && action === 'weapon-ability' && data.ability === 'dagger-sneak') {
    // `Dagger.duelistAbility`: 6 WOOL on the destination after the blink.
    add(event.to, WOOL_DAGGER_COUNT, '')
  } else if (event.type === 'move' && action === 'tengu-jump') {
    // `Tengu.jump()`: 6 WOOL at the old and the new cell, each gated on heroFOV.
    add(data.from ?? event.from, WOOL_TENGU_COUNT, 'from', true)
    add(data.to ?? event.to, WOOL_TENGU_COUNT, 'to', true)
  } else if (event.type === 'level' && (action === 'tengu-fight-start' || action === 'tengu-arena')) {
    // `PrisonBossLevel.progress()`: 6 WOOL on Tengu when it takes the stage.
    add(event.from, WOOL_TENGU_COUNT, '')
  } else if (event.type === 'death') {
    const count = typeof data.typeId === 'string' ? DEATH_WOOL[data.typeId] : undefined
    if (count !== undefined) add(event.from, count, '', true)
  }
  return bursts
}

/** `DM100Sprite:107`, `DM200Sprite:93`, `DM201Sprite:70`, `ImpSprite:55`. */
const DEATH_WOOL: Record<string, number> = {
  'mob:dm100': 5, 'mob:vault-dm100': 5,
  'mob:dm200': 8, 'mob:vault-dm200': 8,
  'mob:dm201': 8, 'mob:vault-dm201': 8,
  'mob:imp': 15,
}
const WOOL_STONE_COUNT = 4
const WOOL_STONE_TARGET_COUNT = 4
const WOOL_WOOLLY_COUNT = 4
const WOOL_POLYMORPH_COUNT = 4
const WOOL_RATMORGRIFY_COUNT = 4
const WOOL_TENGU_COUNT = 6
const WOOL_DAGGER_COUNT = 6

// ---------------------------------------------------------------- SparkParticle

/** One SparkParticle's `Random.Float(0.5, 1)` (STATIC `0.25..0.5`) lifespan. */
export function sparkLifespan(seed: number, index: number, isStatic = false): number {
  const min = isStatic ? SPARK_STATIC_MIN_LIFESPAN_MS : SPARK_MIN_LIFESPAN_MS
  const max = isStatic ? SPARK_STATIC_MAX_LIFESPAN_MS : SPARK_MAX_LIFESPAN_MS
  return (min + (max - min) * hash(seed, index * 4)) / 1000
}

/**
 * One spark at `ageMs`. Upstream SparkParticle follows
 * `acc(0, +50)` and `speed.polar(-Random(PI), Random(20,40))`; STATIC sparks
 * have no speed or acceleration and just shrink at the emitter centre.
 */
export function sparkSample(
  seed: number, index: number, ageMs: number, isStatic = false, intervalMs = 0,
): Sample {
  const t = ageMs - index * intervalMs
  if (t < 0) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const lifespan = sparkLifespan(seed, index, isStatic)
  const elapsed = t / 1000
  if (elapsed >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const left = lifespan - elapsed
  const size = SPARK_SIZE * (left / lifespan)
  if (isStatic) return { dx: 0, dy: 0, size, alpha: 1 }
  const speed = SPARK_SPEED_MIN + (SPARK_SPEED_MAX - SPARK_SPEED_MIN) * hash(seed, index * 4 + 1)
  const angle = -Math.PI * hash(seed, index * 4 + 2)
  return {
    dx: Math.cos(angle) * speed * elapsed,
    dy: Math.sin(angle) * speed * elapsed + 0.5 * SPARK_ACC * elapsed * elapsed,
    size,
    alpha: 1,
  }
}

/**
 * DM100's eye bolt, DM300's barrier recharge, and Pylon shock cells. The
 * engine emits `attack {zap}` for the bolt (source actor id resolves the
 * sprite), `buff {action:'dm300-barrier', visible}` for the recharge, and
 * `buff {action:'pylon-shock', cells}` for every shock cell so empty cells get
 * their three sparks too.
 */
export function sparkBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id) return []
  const data = event.data
  const bursts: ParticleBurst[] = []
  const add = (value: unknown, count: number, suffix: string, isStatic = false, intervalMs = 0, requireVisible = false): void => {
    const cell = cellOf(value, scene.width, scene.height)
    if (cell === null) return
    if (requireVisible && scene.tiles[cell]?.visibility !== 'visible') return
    const id = suffix ? `${event.id}:${suffix}` : event.id
    const lifespanMs = intervalMs > 0
      ? (count - 1) * intervalMs + (isStatic ? SPARK_STATIC_MAX_LIFESPAN_MS : SPARK_MAX_LIFESPAN_MS)
      : isStatic ? SPARK_STATIC_MAX_LIFESPAN_MS : SPARK_MAX_LIFESPAN_MS
    bursts.push({ kind: 'spark', id, cell, width: scene.width, seed: seedOf(id), start: 0, lifespanMs, count, ...(isStatic ? { static: true } : {}), ...(intervalMs > 0 ? { intervalMs } : {}) })
  }
  if (event.type === 'attack' && data.zap === true && data.hit === true) {
    const source = (scene.actors ?? []).find(actor => actor.id === event.actorId)
    if (source?.typeId === 'mob:dm100' || source?.typeId === 'mob:vault-dm100') {
      // `DM100.doAttack`: only a hit on a visible char sparks its sprite.
      add(event.to, SPARK_COUNT, '', false, 0, true)
    }
  } else if (event.type === 'damage' && data.action === 'vault-sentry-zap' && data.targetVisible === true) {
    // `VaultSentry.act`: `e.burst(SparkParticle.FACTORY, 3)` at the victim.
    add(event.to, SPARK_COUNT, '')
  } else if (event.type === 'buff' && data.action === 'dm300-barrier' && data.visible === true) {
    // `DM300.move`: `sprite.emitter().start(SparkParticle.STATIC, 0.05f, 20)`.
    add(event.from, BARRIER_SPARK_COUNT, '', true, BARRIER_SPARK_INTERVAL_MS)
  } else if (event.type === 'buff' && data.action === 'pylon-shock' && Array.isArray(data.cells)) {
    // `Pylon.act`: if the pylon or any shock cell is visible, spark every cell.
    if (data.visible !== true) return []
    for (const [index, cell] of data.cells.entries()) add(cell, SPARK_COUNT, String(index))
  } else if (event.type === 'buff' && data.action === 'shocking-arc' && Array.isArray(data.cells)) {
    // `Shocking.arc`: 3 sparks on every node of the chain.
    for (const [index, cell] of data.cells.entries()) add(cell, SPARK_COUNT, String(index), false, 0, true)
  } else if (event.type === 'terrain' && data.action === 'flashbang') {
    // `FlashBangBomb.explode`: `CellEmitter.center(cell).burst(FACTORY, 20)`.
    add(data.cell, FLASHBANG_SPARK_COUNT, 'flashbang')
  } else if (event.type === 'terrain' && data.action === 'stone-shock' && data.phase === 'effect') {
    // `StoneOfShock.activate`: `CellEmitter.center(cell).burst(FACTORY, 3)`.
    add(data.cell, SPARK_COUNT, 'stone')
  }
  return bursts
}

// ---------------------------------------------------------------- EarthParticle

/** `ColorMath.random(0x444444, 0x777766)`: one grey-green tint per particle. */
export function earthTint(seed: number, index: number): string {
  const channels = EARTH_RGB_MIN.map((min, channel) => {
    const max = EARTH_RGB_MAX[channel]!
    return Math.min(max, min + Math.floor(hash(seed, index * 5 + channel + 1) * (max - min + 1)))
  })
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`
}

/**
 * One `EarthParticle.FACTORY` at `ageMs`. The factory sets `acc.y = 0`,
 * `speed.y = 0` and `angularSpeed = 0`, so the particle stays on the cell's
 * bottom emitter point; `update()` sizes it `(p < 0.5 ? p : 1 - p) * 16`.
 * `CellEmitter.bottom` sits half a tile below the centre.
 */
export function earthSample(seed: number, index: number, ageMs: number, intervalMs = EARTH_INTERVAL_MS): Sample {
  const t = ageMs - index * intervalMs
  if (t < 0 || t >= EARTH_LIFESPAN_MS) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = t / EARTH_LIFESPAN_MS
  return { dx: 0, dy: TILE_WORLD_PX / 2, size: (p < 0.5 ? p : 1 - p) * EARTH_SIZE, alpha: 1, tint: earthTint(seed, index) }
}

/**
 * `DelayedRockFall.fx(true)` pours `EarthParticle.FALLING` from a bottom
 * emitter that is raised 20% of a tile and only 40% as tall. Each particle
 * falls under `acc.y = 30`, so `dy` is the emitter offset plus `-5t + 15t^2`.
 */
export function dustSample(seed: number, index: number, ageMs: number, intervalMs = DUST_INTERVAL_MS): Sample {
  const t = ageMs - index * intervalMs
  if (t < 0 || t >= DUST_LIFESPAN_MS) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const seconds = t / 1000
  const spawn = (-0.2 + 0.4 * hash(seed, index * 3 + 2)) * TILE_WORLD_PX
  const p = t / DUST_LIFESPAN_MS
  return {
    dx: 0,
    dy: spawn - 5 * seconds + 15 * seconds * seconds,
    size: (p < 0.5 ? p : 1 - p) * DUST_SIZE,
    alpha: 1,
    tint: earthTint(seed, index),
  }
}

/**
 * `VaultBossElemental.setElementalForm` (`VaultBossElemental.java:165-192`) bursts
 * 50 form particles at the sprite and plays BURNING/SHATTER/LIGHTNING at volume 2.
 */
export function vaultBossFormBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id) return []
  const action = event.data.action
  if (action !== 'vault-boss-form' && action !== 'vault-boss-summoned') return []
  const form = String(event.data.form ?? '').toUpperCase()
  const kind: ParticleKind | null = form === 'FIRE' ? 'flame' : form === 'FROST' ? 'magic' : form === 'SHOCK' ? 'spark' : null
  const cell = cellOf(event.to, scene.width, scene.height)
  if (kind === null || cell === null) return []
  return [{
    kind, id: `${event.id}:${kind}:${cell}`, cell, width: scene.width,
    seed: seedOf(`${event.id}:${cell}`), start: 0,
    lifespanMs: kind === 'flame' ? FLAME_LIFESPAN_MS : kind === 'magic' ? MAGIC_LIFESPAN_MS : SPARK_STATIC_MAX_LIFESPAN_MS,
    count: 50,
  }]
}

/**
 * `DwarfKing.Summoning` pours one family for the whole delay and then bursts 10
 * of it on resolve (`DwarfKing.java` summoning actor): spark STATIC for a golem,
 * shadow UP for a warlock, elmo for a monk, rattle/bone otherwise.
 */
export function dwarfKingSummonBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'buff' || event.levelId !== scene.id) return []
  const action = event.data.action
  if (action !== 'dwarf-king-summon' && action !== 'dwarf-king-summoning') return []
  const typeId = String(event.data.typeId ?? '')
  const kind: ParticleKind = typeId === 'mob:dk-golem' ? 'spark'
    : typeId === 'mob:dk-warlock' ? 'shadow'
      : typeId === 'mob:dk-monk' ? 'elmo' : 'bone'
  const cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null) return []
  const resolving = action === 'dwarf-king-summon'
  const count = resolving ? 10 : Math.max(4, Math.min(20, Math.trunc(Number(event.data.delay) || 1) * 10))
  const intervalMs = kind === 'spark' ? 50 : 100
  const life = kind === 'spark' ? SPARK_STATIC_MAX_LIFESPAN_MS
    : kind === 'shadow' ? SHADOW_UP_LIFESPAN_MS
      : kind === 'elmo' ? ELMO_LIFESPAN_MS : BONE_LIFESPAN_MS
  return [{
    kind, id: `${event.id}:${kind}:${cell}`, cell, width: scene.width,
    seed: seedOf(`${event.id}:${cell}`), start: 0, static: kind === 'spark',
    lifespanMs: (count - 1) * intervalMs + life, count, intervalMs,
  }]
}

/** `DM300.dropRocks` targets every `rockCells` entry during its delay. */
export function dustBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'buff' || event.data.action !== 'dm300-rocks-targeted' || event.levelId !== scene.id) return []
  if (!Array.isArray(event.data.cells)) return []
  const bursts: ParticleBurst[] = []
  for (const value of event.data.cells) {
    const cell = cellOf(value, scene.width, scene.height)
    if (cell === null) continue
    const id = `${event.id}:dust:${cell}`
    bursts.push({
      kind: 'dust', id, cell, width: scene.width, seed: seedOf(id), start: 0,
      lifespanMs: (DUST_COUNT - 1) * DUST_INTERVAL_MS + DUST_LIFESPAN_MS,
      count: DUST_COUNT, intervalMs: DUST_INTERVAL_MS,
    })
  }
  return bursts
}

/** `Earthroot.activate` and `Entanglement.proc`: 8 particles at 0.05 s. */
export function earthBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id || event.data.earth !== true) return []
  let cell: number | null = null
  if (event.type === 'terrain' && event.data.action === 'plant-trigger' && event.data.kind === 'earthroot') cell = cellOf(event.data.cell, scene.width, scene.height)
  else if (event.type === 'buff' && event.data.action === 'glyph-entanglement') cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null) return []
  const id = `${event.id}:earth`
  return [{
    kind: 'earth', id, cell, width: scene.width, seed: seedOf(id), start: 0,
    lifespanMs: (EARTH_COUNT - 1) * EARTH_INTERVAL_MS + EARTH_LIFESPAN_MS,
    count: EARTH_COUNT, intervalMs: EARTH_INTERVAL_MS,
  }]
}

// ---------------------------------------------------------------- EnergyParticle

/**
 * One `EnergyParticle` at `ageMs`. Upstream starts it one full second behind its
 * current position (`x - speed.x*1s`) and lets it travel to the centre over its
 * 1 s lifespan; `am = p<0.5 ? p*p*4 : (1-p)*2`, `size = Random(5*left/lifespan)`.
 */
export function energySample(seed: number, index: number, ageMs: number): Sample {
  if (ageMs >= ENERGY_LIFESPAN_MS) return { dx: 0, dy: 0, size: 0, alpha: 0, tint: '#ffffaa' }
  const p = Math.max(0, ageMs) / ENERGY_LIFESPAN_MS
  const speed = ENERGY_SPEED_MIN + (ENERGY_SPEED_MAX - ENERGY_SPEED_MIN) * hash(seed, index * 4)
  const angle = Math.PI * 2 * hash(seed, index * 4 + 1)
  const elapsed = p
  const left = 1 - p
  return {
    dx: Math.cos(angle) * speed * (elapsed - 1),
    dy: Math.sin(angle) * speed * (elapsed - 1),
    size: ENERGY_SIZE * left * hash(seed, index * 4 + 2),
    alpha: p < 0.5 ? p * p * 4 : (1 - p) * 2,
    tint: '#ffffaa',
  }
}

/** `StoneOfShock.activate`: 10 energy particles at the hero when any char was hit. */
export function energyBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id) return []
  if (event.type !== 'terrain' || event.data.action !== 'stone-shock' || event.data.phase !== 'effect') return []
  if (typeof event.data.hits !== 'number' || event.data.hits <= 0) return []
  const cell = cellOf(scene.heroCell, scene.width, scene.height)
  if (cell === null) return []
  const id = `${event.id}:energy`
  return [{ kind: 'energy', id, cell, width: scene.width, seed: seedOf(id), start: 0, lifespanMs: ENERGY_LIFESPAN_MS, count: ENERGY_COUNT }]
}

// ---------------------------------------------------------------- projection

/** `Bomb.explode`'s 30-particle burst, gated exactly like upstream. */
export function blastBurst(event: DomainEvent, scene: GameSceneVM): ParticleBurst | null {
  if (event.type !== 'terrain' || event.data.action !== 'explosion') return null
  if (event.levelId !== scene.id) return null
  if (event.data.destructive === false) return null
  const cell = Number(event.data.cell)
  if (!Number.isSafeInteger(cell) || cell < 0 || cell >= scene.width * scene.height) return null
  if (scene.tiles[cell]?.visibility !== 'visible') return null
  return { kind: 'blast', id: event.id, cell, width: scene.width, seed: seedOf(event.id), start: 0, lifespanMs: BLAST_MAX_MS, count: BLAST_COUNT }
}

/**
 * ShrapnelBomb's per-cell blast fans: the engine already resolved the shadow
 * cast and heroFov/solid filters, so every listed cell becomes a 5-particle
 * blast burst using the same BlastParticle kinematics.
 */
export function shrapnelBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain' || event.data.action !== 'shrapnel') return []
  if (event.levelId !== scene.id || !Array.isArray(event.data.cells)) return []
  const bursts: ParticleBurst[] = []
  for (const value of event.data.cells) {
    const cell = cellOf(value, scene.width, scene.height)
    if (cell === null) continue
    bursts.push({
      kind: 'blast',
      id: `${event.id}:${cell}`,
      cell,
      width: scene.width,
      seed: seedOf(`${event.id}:${cell}`),
      start: 0,
      lifespanMs: BLAST_MAX_MS,
      count: SHRAPNEL_COUNT,
    })
  }
  return bursts
}

function cellOf(value: unknown, width: number, height: number): number | null {
  const cell = Number(value)
  if (!Number.isSafeInteger(cell) || cell < 0 || cell >= width * height) return null
  return cell
}

/**
 * Rock chips above the rockfall cells. `RockfallTrap` bursts once at
 * `cell - width`; the gnoll variant carries every affected cell in `cells` and
 * `GnollGeomancer` bursts above each of them. Upstream never gates these on
 * heroFov, so neither does the port.
 */
export function rockfallBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain') return []
  if (event.levelId !== scene.id) return []
  const action = event.data.action
  if (action !== 'rockfall' && action !== 'gnoll-rockfall' && action !== 'dm300-rockfall') return []
  const height = scene.height
  // The trap variants burst one row above their cell; DM300's `DelayedRockFall`
  // chips are emitted at the target cells themselves.
  const raw = action === 'rockfall'
    ? [Number(event.data.cell) - scene.width]
    : action === 'dm300-rockfall'
      ? Array.isArray(event.data.cells) ? event.data.cells.map(Number) : []
      : Array.isArray(event.data.cells)
        ? event.data.cells.map(cell => Number(cell) - scene.width)
        : []
  const bursts: ParticleBurst[] = []
  for (const value of raw) {
    const cell = cellOf(value, scene.width, height)
    if (cell === null) continue
    bursts.push({
      kind: 'rock',
      id: `${event.id}:${cell}`,
      cell,
      width: scene.width,
      seed: seedOf(`${event.id}:${cell}`),
      start: 0,
      lifespanMs: ROCK_SPECK_INTERVAL_MS * (ROCK_SPECK_COUNT - 1) + ROCK_SPECK_LIFESPAN_MS,
      count: ROCK_SPECK_COUNT,
    })
  }
  return bursts
}

// ---------------------------------------------------------------- Speck HEALING

/**
 * `Speck` type HEALING is the zero-th type, so `resetColor()` leaves the frame
 * white and only `update` rewrites it: `speed.set(0, -20)`, `lifespan = 1f`, and
 * `am = p < 0.5 ? 1 : 2 - 2p`. `PixelParticle`/`hardlight` live in the noosa jar,
 * so source-over white is the documented approximation.
 */
export function healSample(_seed: number, _index: number, ageMs: number): Sample {
  const lifespan = HEAL_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = t / lifespan
  return {
    dx: 0,
    dy: -HEAL_RISE_SPEED * t,
    size: SPECK_SIZE,
    alpha: p < 0.5 ? 1 : 2 - 2 * p,
  }
}

/**
 * `WandOfTransfusion.zap` bursts `2 + lvl/2` HEALING specks on the char it
 * heals (`ch.target`); the port's `transfusion-charged` event already carries
 * that target in `to` and the count in `data.count`.
 */
export function healBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'buff' || event.data.action !== 'transfusion-charged') return []
  if (event.levelId !== scene.id) return []
  const cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null) return []
  const count = Math.trunc(Number(event.data.count))
  if (!Number.isFinite(count) || count <= 0) return []
  return [{
    kind: 'heal', id: `${event.id}:${cell}`, cell, width: scene.width,
    seed: seedOf(`${event.id}:${cell}`), start: 0,
    lifespanMs: HEAL_LIFESPAN_MS, count, intervalMs: 0,
  }]
}

// ---------------------------------------------------------------- Speck LIGHT

/**
 * LIGHT is type 2: `angle = Random(360)` + `angularSpeed = 90` (upstream spins
 * the glint; the port does not rotate, documented deviation) and the ring
 * alpha/scale curve `p < 0.2 ? p * 5 : (1 - p) * 1.25`.
 */
export function lightSample(_seed: number, _index: number, ageMs: number): Sample {
  const t = Math.max(0, ageMs / 1000)
  if (t >= LIGHT_LIFESPAN_MS / 1000) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const value = lightRingAlpha(t)
  return { dx: 0, dy: 0, size: SPECK_SIZE * value, alpha: value }
}

/**
 * Cell bursts of LIGHT: `Blindweed.activate` (`burst(LIGHT, 4)`) and
 * `Fadeleaf.activate` (`start(LIGHT, 0.2f, 3)`), both `heroFov`-gated by the
 * plant module; `TeleportationTrap` drops 4 at the trap cell for every heap it
 * flings away (`teleport-trap-heap`, `from` is that cell).
 */
export function lightBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id) return []
  let raw: unknown
  let count = 0
  let gap = 0
  if (event.type === 'terrain' && event.data.action === 'plant-lights') {
    raw = event.data.cell
    count = Math.trunc(Number(event.data.count))
    gap = Math.trunc(Number(event.data.gap)) || 0
  } else if (event.type === 'item' && event.data.action === 'teleport-trap-heap') {
    raw = event.from
    count = 4
  } else return []
  const cell = cellOf(raw, scene.width, scene.height)
  if (cell === null || !Number.isFinite(count) || count <= 0) return []
  return [{
    kind: 'light', id: `${event.id}:${cell}`, cell, width: scene.width,
    seed: seedOf(`${event.id}:${cell}`), start: 0,
    lifespanMs: LIGHT_LIFESPAN_MS + gap * (count - 1), count, intervalMs: gap,
  }]
}

/**
 * `PowerOfMany.LightAllySprite.die`: `emitter().start(ShaftParticle.FACTORY,
 * 0.3f, 4)` followed by `emitter().start(Speck.factory(Speck.LIGHT), 0.2f, 3)`.
 * The death event carries `typeId`, so the burst still resolves after the ally
 * has left the scene actor list.
 */
export function lightAllyDeathBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'death' || event.levelId !== scene.id || event.data.typeId !== 'mob:light-ally') return []
  const cell = cellOf(event.to ?? event.from, scene.width, scene.height)
  if (cell === null || scene.tiles[cell]?.visibility !== 'visible') return []
  const seed = seedOf(`${event.id}:${cell}:light-ally`)
  return [
    {
      kind: 'shaft', id: `${event.id}:${cell}:shaft`, cell, width: scene.width, seed,
      start: 0, lifespanMs: 3400, count: 4, intervalMs: 300,
    },
    {
      kind: 'light', id: `${event.id}:${cell}:light`, cell, width: scene.width, seed: seed + 1,
      start: 0, lifespanMs: LIGHT_LIFESPAN_MS + 200 * 2, count: 3, intervalMs: 200,
    },
  ]
}

// ---------------------------------------------------- ShadowParticle (UP)

/**
 * `ShadowParticle.resetUp`: `speed(Random(-8,8), Random(-32,-48))`, `size = 6`,
 * `lifespan = 1f`; `update` colors black→`0x440044` by `p = left/lifespan` and
 * fades with `am = p < 0.5 ? p*p*4 : (1-p)*2`. Noosa also shrinks the sprite
 * with `p` (PixelParticle.Shrinking), reproduced by scaling the size.
 */
export function shadowUpSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = SHADOW_UP_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / lifespan
  const vx = (hash(seed, index * 17) - 0.5) * 16
  const vy = -(32 + hash(seed, index * 19) * 16)
  return {
    dx: vx * t,
    dy: vy * t,
    size: 6 * p,
    alpha: shadowUpAlpha(p),
    tint: `rgb(${Math.round(0x44 * p)}, 0, ${Math.round(0x44 * p)})`,
  }
}

/** `WeakeningTrap`/`CursingTrap` (5) and `GrimTrap` (10), all heroFov-gated. */
export function shadowBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain' || event.data.action !== 'shadow-burst' || event.levelId !== scene.id) return []
  const cell = cellOf(event.data.cell, scene.width, scene.height)
  const count = Math.trunc(Number(event.data.count))
  if (cell === null || !Number.isFinite(count) || count <= 0) return []
  return [{
    kind: 'shadow', id: `${event.id}:${cell}`, cell, width: scene.width,
    seed: seedOf(`${event.id}:${cell}`), start: 0,
    lifespanMs: SHADOW_UP_LIFESPAN_MS, count,
  }]
}

// ---------------------------------------------------------------- Speck STEAM

/**
 * `Speck` STEAM rises without acceleration at 10..15 px/s. `p = left/lifespan`
 * counts down, so `scale.set(1 + p)` shrinks 2× → 1× and
 * `am = sqrt((p < 0.5 ? p : 1 - p) * 0.5)` fades in and out around a 0.5 peak.
 * Upstream spins the sprite; the port instead gives each puff a deterministic
 * ±2 px horizontal offset so five identical frames still read as a puff (the
 * same documented deviation as WOOL).
 */
export function steamSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = STEAM_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / lifespan
  const rise = STEAM_RISE_MIN + hash(seed, index * 2) * (STEAM_RISE_MAX - STEAM_RISE_MIN)
  return {
    dx: (hash(seed, index * 2 + 1) - 0.5) * 4,
    dy: -rise * t,
    size: SPECK_SIZE * (1 + p),
    alpha: Math.sqrt((p < 0.5 ? p : 1 - p) * 0.5),
  }
}

/** `Heap.evaporateFX` ×5 at the heap's cell; `Heap.burn` already gates heroFov. */
export function steamBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'item' || event.data.action !== 'evaporate' || event.levelId !== scene.id) return []
  const cell = cellOf(event.data.cell, scene.width, scene.height)
  if (cell === null) return []
  return [{
    kind: 'steam', id: event.id, cell, width: scene.width,
    seed: seedOf(event.id), start: 0,
    lifespanMs: STEAM_LIFESPAN_MS, count: STEAM_COUNT,
  }]
}

/**
 * `Heap.open` on a `REMAINS`/`SKELETON` heap starts three Speck BONE chips at
 * the opened cell (`Heap.java:88-92`). Tomb opens get their own shake and no
 * chips; every other container is silent.
 */
export function boneBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'open' || event.levelId !== scene.id) return []
  const container = event.data.container
  if (container !== 'remains' && container !== 'skeleton') return []
  const cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null) return []
  return [{
    kind: 'bone', id: event.id, cell, width: scene.width,
    seed: seedOf(event.id), start: 0,
    lifespanMs: BONE_INTERVAL_MS * (BONE_COUNT - 1) + BONE_LIFESPAN_MS, count: BONE_COUNT,
    intervalMs: BONE_INTERVAL_MS,
  }]
}

/**
 * Speck HEART consumers already present in the event stream: Affection starts
 * five hearts on the charmed attacker (`Affection.java:51-52`), Transfusion
 * three on its charmed target (`WandOfTransfusion.java:133`), and Sirens Song
 * bursts ten on the mob it enthralls (`ScrollOfSirensSong.java:103`).
 */
export function heartBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id) return []
  const action = event.data.action
  const make = (cell: number, count: number, id: string): ParticleBurst => ({
    kind: 'heart', id, cell, width: scene.width,
    seed: seedOf(id), start: 0,
    lifespanMs: HEART_INTERVAL_MS * (count - 1) + HEART_LIFESPAN_MS, count,
    intervalMs: HEART_INTERVAL_MS,
  })
  // `ScrollOfSirensSong.java:93,98`: five hearts on the hero, then five on each
  // other charmed mob. The log event already carries those cells; the target's
  // ten hearts arrive separately as `enthralled`.
  if (event.type === 'log' && action === 'sirens-song') {
    const cells: number[] = []
    const hero = cellOf(event.from, scene.width, scene.height)
    if (hero !== null) cells.push(hero)
    if (Array.isArray(event.data.others)) {
      for (const raw of event.data.others) {
        const cell = cellOf(raw, scene.width, scene.height)
        if (cell !== null) cells.push(cell)
      }
    }
    return cells.map((cell, index) => make(cell, 5, index === 0 ? `${event.id}:hero` : `${event.id}:other:${cell}`))
  }
  if (event.type !== 'buff') return []
  let raw: unknown
  let count: number
  if (action === 'glyph-affection') {
    raw = event.from
    count = 5
  } else if (action === 'transfusion-charm') {
    raw = event.to
    count = 3
  } else if (action === 'enthralled') {
    raw = event.from
    count = 10
  } else {
    return []
  }
  const cell = cellOf(raw, scene.width, scene.height)
  if (cell === null) return []
  return [make(cell, count, event.id)]
}

/**
 * `WandOfDisintegration.onZap` bursts one or two PurpleParticles on every beam
 * path cell (`:116`) and again on each char it damages (`:127`). The port's
 * `terrain {action:'disintegration'}` carries the path and each per-target
 * `attack` carries `beam:true` plus the wand type, so no extra engine state is
 * needed to place either burst.
 */
export function purpleBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.levelId !== scene.id) return []
  const make = (cell: number, seed: number, id: string): ParticleBurst => ({
    kind: 'purple', id, cell, width: scene.width,
    seed, start: 0, lifespanMs: PURPLE_LIFESPAN_MS,
    count: hash(seed, 997) < 0.5 ? 1 : 2,
  })
  // `WandOfDisintegration.java:116`: every cell the beam crossed gets one or two
  // purple particles, including cells where its target stands. The port's final
  // terrain event already carries that exact path.
  if (event.type === 'terrain' && event.data.action === 'disintegration' && Array.isArray(event.data.cells)) {
    return event.data.cells.flatMap((raw, index) => {
      const cell = cellOf(raw, scene.width, scene.height)
      if (cell === null) return []
      const id = `${event.id}:path:${index}`
      return [make(cell, seedOf(id), id)]
    })
  }
  if (event.type !== 'attack') return []
  const cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null) return []
  // `Eye.deathGaze` (`Eye.java:199`) and Yog's death ray (`YogDzewa.java:231`)
  // burst `PurpleParticle.BURST` on the victim too, but only when its cell is in
  // view; the beam itself is still drawn through walls by `DeathRayEffects`.
  const gaze = event.data.deathGaze === true || (event.data.yog === true && event.data.deathRay === true)
  if (gaze) {
    if (event.data.hit !== true || scene.tiles[cell]?.visibility !== 'visible') return []
    return [make(cell, seedOf(event.id), event.id)]
  }
  // `WandOfDisintegration.java:127`: a damaged char gets its own burst on the
  // defender cell. `attack` carries `beam:true` only for this wand, so no other
  // wand duplicates it.
  if (event.data.beam !== true || event.data.typeId !== 'item:wand-of-disintegration') return []
  return [make(cell, seedOf(event.id), event.id)]
}

/**
 * `WandOfFireblast.onHit` (`WandOfFireblast.java:186-190`) bursts
 * `BlastParticle.FACTORY` ×30 on the defender, then `SmokeParticle.FACTORY` ×4
 * on all nine cells around it as the proc clears the fire.
 */
export function staffFireblastBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'buff' || event.data.action !== 'staff-fireblast' || event.levelId !== scene.id) return []
  const cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null) return []
  const bursts: ParticleBurst[] = [{
    kind: 'blast', id: `${event.id}:blast`, cell, width: scene.width,
    seed: seedOf(`${event.id}:blast`), start: 0,
    lifespanMs: BLAST_MAX_MS, count: BLAST_COUNT,
  }]
  // `if (fire != null)`: no Fire blob means no smoke blanket, only the burst.
  if (event.data.fire !== true) return bursts
  const x = cell % scene.width
  const y = Math.floor(cell / scene.width)
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= scene.width || ny >= scene.height) continue
      const neighbour = nx + ny * scene.width
      bursts.push({
        kind: 'smoke', id: `${event.id}:smoke:${neighbour}`, cell: neighbour, width: scene.width,
        seed: seedOf(`${event.id}:smoke:${neighbour}`), start: 0,
        lifespanMs: SMOKE_MAX_LIFESPAN_MS, count: SMOKE_COUNT,
      })
    }
  }
  return bursts
}

// ------------------------------------------------- Shaft / Challenge / Pitfall

/**
 * `Sungrass.activate`: only on a hero-FOV cell, `CellEmitter.get(pos).start(
 * ShaftParticle.FACTORY, 0.2f, 3)`. The three shafts are staggered 200 ms apart
 * and each lives 1.2 s; the random negative offset can stretch one to 2.8 s.
 */
export function shaftBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain' || event.data.action !== 'plant-shaft' || event.levelId !== scene.id) return []
  const cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null || scene.tiles[cell]?.visibility !== 'visible') return []
  const count = Math.max(1, Math.min(SHAFT_EMISSIONS, Math.trunc(Number(event.data.count ?? SHAFT_EMISSIONS))))
  return [{
    kind: 'shaft', id: event.id, cell, width: scene.width, seed: seedOf(event.id),
    start: 0, lifespanMs: 3000, count, intervalMs: 200,
  }]
}

/**
 * `Wraith.spawnAt` with an untyped class rolls a 1/100 Tormented Spirit and
 * `burst(ChallengeParticle.FACTORY, 10)` on its cell. The port emits the spawn
 * event with `to` at the chosen cell; only the Tormented variant has the burst.
 */
export function challengeBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'buff' || event.levelId !== scene.id) return []
  if (event.data.action !== 'haunted-remains-wraith') return []
  const cell = cellOf(event.to, scene.width, scene.height)
  if (cell === null) return []
  const tormented = (scene.actors ?? []).some(actor => actor.cell === cell && actor.typeId === 'mob:tormented-spirit')
  if (!tormented) return []
  return [{
    kind: 'challenge', id: event.id, cell, width: scene.width, seed: seedOf(event.id),
    start: 0, lifespanMs: 600, count: CHALLENGE_COUNT,
  }]
}

/**
 * `SacrificialFire.evolve` / `sacrifice`: `CellEmitter.get(cell).burst(
 * SacrificialParticle.FACTORY, 5|20)`. The event carries every affected cell;
 * one burst is created per visible cell.
 */
export function sacrificialBursts(event: DomainEvent, scene: GameSceneVM): ParticleBurst[] {
  if (event.type !== 'terrain' || event.levelId !== scene.id) return []
  if (event.data.action !== 'sacrificial-burst') return []
  const raw = Array.isArray(event.data.cells) ? event.data.cells : []
  const requested = Number(event.data.count)
  const count = Number.isFinite(requested) ? Math.max(1, Math.min(20, Math.trunc(requested))) : 5
  const bursts: ParticleBurst[] = []
  for (const value of raw) {
    const cell = cellOf(value, scene.width, scene.height)
    if (cell === null || scene.tiles[cell]?.visibility !== 'visible') continue
    bursts.push({
      kind: 'sacrificial', id: `${event.id}:sacrificial:${cell}`, cell, width: scene.width,
      seed: seedOf(`${event.id}:sacrificial:${cell}`), start: 0, lifespanMs: 600, count,
    })
  }
  return bursts
}

/**
 * `PitfallTrap.activate` emits FACTORY4 on each valid neighbouring cell, but the
 * hero falls immediately afterwards and `GameScene` resets every emitter. The
 * port's `pitfall-fall` event is emitted after `changeFloor`, so this burst is
 * intentionally empty; the level transition is the faithful visual.
 */
export function pitfallBursts(_event: DomainEvent, _scene: GameSceneVM): ParticleBurst[] {
  return []
}

// ------------------------------------------------ MagicParticle / Elmo / CURSE

/** `MagicParticle.reset`: constant 1 px, 0x88CCFF, lifespan 0.5 s, speed +-10. */
export function magicSample(seed: number, index: number, ageMs: number): Sample {
  const t = Math.max(0, ageMs / 1000)
  if (t >= MAGIC_LIFESPAN_MS / 1000) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  return {
    dx: (hash(seed, index * 13) - 0.5) * 2 * MAGIC_SPEED * t,
    dy: (hash(seed, index * 13 + 1) - 0.5) * 2 * MAGIC_SPEED * t,
    size: 1, alpha: 1, tint: '#88ccff',
  }
}

/** `ElmoParticle`: size 4 shrinking, `acc.y=-80`, alpha fades in above p=0.8. */
export function elmoSample(_seed: number, _index: number, ageMs: number): Sample {
  const t = Math.max(0, ageMs / 1000)
  if (t >= ELMO_LIFESPAN_MS / 1000) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / (ELMO_LIFESPAN_MS / 1000)
  return {
    dx: 0, dy: -0.5 * ELMO_ACC * t * t,
    size: ELMO_SIZE * p, alpha: p > 0.8 ? (1 - p) * 5 : 1, tint: '#22ee66',
  }
}

/** `ShadowParticle.CURSE`: size 8 -> 0, speed 16..32 outward, spawn one life back. */
export function curseSample(seed: number, index: number, ageMs: number): Sample {
  const lifespan = CURSE_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return { dx: 0, dy: 0, size: 0, alpha: 0 }
  const p = 1 - t / lifespan
  const angle = hash(seed, index * 23) * Math.PI * 2
  const speed = 16 + hash(seed, index * 23 + 1) * 16
  return {
    dx: Math.cos(angle) * speed * (t - lifespan),
    dy: Math.sin(angle) * speed * (t - lifespan),
    size: CURSE_SIZE * p,
    alpha: p < 0.5 ? p * p * 4 : (1 - p) * 2,
    tint: `rgb(${Math.round(0x44 * p)}, 0, ${Math.round(0x44 * p)})`,
  }
}

// ---------------------------------------------------------------- effect host

export function burstSample(burst: ParticleBurst, index: number, ageMs: number): Sample {
  if (burst.kind === 'blast') return blastSample(burst.seed, index, ageMs)
  if (burst.kind === 'rock') return rockSample(burst.seed, index, ageMs, burst.intervalMs)
  if (burst.kind === 'smoke') return smokeSample(burst.seed, index, ageMs)
  if (burst.kind === 'flame') return flameSample(burst.seed, index, ageMs)
  if (burst.kind === 'leaf') return leafSample(burst.seed, index, ageMs)
  if (burst.kind === 'heal') return healSample(burst.seed, index, ageMs)
  if (burst.kind === 'light') return lightSample(burst.seed, index, ageMs)
  if (burst.kind === 'shadow') return shadowUpSample(burst.seed, index, ageMs)
  if (burst.kind === 'steam') return steamSample(burst.seed, index, ageMs)
  if (burst.kind === 'bone') return boneSample(burst.seed, index, ageMs, burst.intervalMs)
  if (burst.kind === 'heart') return heartSample(burst.seed, index, ageMs, burst.intervalMs)
  if (burst.kind === 'purple') return purpleSample(burst.seed, index, ageMs)
  if (burst.kind === 'spark') return sparkSample(burst.seed, index, ageMs, burst.static === true, burst.intervalMs ?? 0)
  if (burst.kind === 'earth') return earthSample(burst.seed, index, ageMs, burst.intervalMs ?? EARTH_INTERVAL_MS)
  if (burst.kind === 'energy') return energySample(burst.seed, index, ageMs)
  if (burst.kind === 'dust') return dustSample(burst.seed, index, ageMs, burst.intervalMs ?? DUST_INTERVAL_MS)
  if (burst.kind === 'magic') return magicSample(burst.seed, index, ageMs)
  if (burst.kind === 'elmo') return elmoSample(burst.seed, index, ageMs)
  if (burst.kind === 'curse') return curseSample(burst.seed, index, ageMs)
  if (burst.kind === 'shaft') {
    const sample = shaftSample(burst.seed, index, ageMs)
    return { dx: sample.x - 8, dy: sample.y - 8, size: Math.max(sample.w, sample.h), w: sample.w, h: sample.h, alpha: sample.alpha, tint: sample.color }
  }
  if (burst.kind === 'challenge') {
    const sample = challengeSample(burst.seed, index, ageMs)
    return { dx: sample.x - 8, dy: sample.y - 8, size: Math.max(sample.w, sample.h), alpha: sample.alpha, tint: sample.color }
  }
  if (burst.kind === 'sacrificial') {
    const sample = sacrificialSample(burst.seed, index, ageMs)
    return { dx: sample.x - 8, dy: sample.y - 8, size: Math.max(sample.w, sample.h), w: sample.w, h: sample.h, alpha: sample.alpha, tint: sample.color }
  }
  if (burst.kind === 'pitfall') {
    const sample = pitfallSample(burst.seed, index, ageMs, burst.large === true)
    return { dx: sample.x, dy: sample.y, size: Math.max(sample.w, sample.h), alpha: sample.alpha, tint: sample.color }
  }
  return woolSample(burst.seed, index, ageMs)
}

export function burstCount(burst: ParticleBurst): number {
  return burst.count
}

export class ParticleBursts {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private bursts: ParticleBurst[] = []

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.bursts = []
  }

  update(scene: GameSceneVM | null, events: readonly DomainEvent[], now: number, enabled: boolean): void {
    if (!enabled) {
      this.reset()
      this.sceneId = scene?.id ?? null
      for (const event of events) this.seen.add(event.id)
      return
    }
    if (!scene) {
      this.reset()
      return
    }
    if (this.sceneId !== scene.id) {
      this.reset()
      this.sceneId = scene.id
      for (const event of events) this.seen.add(event.id)
      return
    }
    this.bursts = this.bursts.filter(burst => now - burst.start < burst.lifespanMs)
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      const blast = blastBurst(event, scene)
      if (blast) this.bursts.push({ ...blast, start: now })
      for (const burst of rockfallBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of woolBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of shrapnelBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of smokeBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of flameBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of leafBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of minedWallBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of healBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of lightBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of lightAllyDeathBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of shadowBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of steamBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of boneBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of heartBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of purpleBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of staffFireblastBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of sparkBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of earthBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of energyBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of dustBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of vaultBossFormBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of dwarfKingSummonBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of shaftBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of challengeBursts(event, scene)) this.bursts.push({ ...burst, start: now })
      for (const burst of sacrificialBursts(event, scene)) this.bursts.push({ ...burst, start: now })
    }
  }

  active(now: number): boolean {
    return this.bursts.some(burst => now - burst.start < burst.lifespanMs)
  }

  count(): number {
    return this.bursts.length
  }

  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number, scale: number, now: number): void {
    for (const burst of this.bursts) {
      const age = now - burst.start
      if (age < 0 || age >= burst.lifespanMs) continue
      // CellEmitter.get/center(cell): centre of the tile, in screen space.
      const px = ox + (burst.cell % burst.width + 0.5) * size
      const py = oy + (Math.floor(burst.cell / burst.width) + 0.5) * size
      const unit = size / TILE_WORLD_PX
      const count = burstCount(burst)
      ctx.save()
      // BlastParticle.FACTORY reports `lightMode()`; Speck's factory defaults it
      // to false, so rock chips composite normally.
      ctx.globalCompositeOperation = burst.kind === 'blast' || burst.kind === 'flame' || burst.kind === 'purple' || burst.kind === 'spark' || burst.kind === 'energy' || burst.kind === 'magic' || burst.kind === 'elmo' || burst.kind === 'shaft' || burst.kind === 'sacrificial' ? 'lighter' : 'source-over'
      // BlastParticle's colour is 0xEE7722; Speck frames are drawn un-tinted, so
      // rock chips read as stone grey and wool as off-white.
      const baseColor = burst.kind === 'blast' || burst.kind === 'flame'
        ? '#ee7722'
        : burst.kind === 'pitfall' ? '#000000' : burst.kind === 'challenge' ? '#ff0000' : burst.kind === 'sacrificial' ? '#4488ee'
        : burst.kind === 'rock' ? '#a89a86' : burst.kind === 'smoke' ? '#222222' : burst.kind === 'leaf' ? '#4a8a2a'
          : burst.kind === 'heart' ? '#ff5a7a' : burst.kind === 'purple' ? '#ff0044'
            : burst.kind === 'heal' || burst.kind === 'light' || burst.kind === 'steam' || burst.kind === 'spark' || burst.kind === 'earth' || burst.kind === 'energy' || burst.kind === 'dust' || burst.kind === 'magic' || burst.kind === 'elmo' ? '#ffffff' : '#e6e0d6'
      ctx.fillStyle = baseColor
      for (let index = 0; index < count; index++) {
        const sample = burstSample(burst, index, age)
        if (sample.size <= 0 || sample.alpha <= 0) continue
        // LeafParticle samples its own `ColorMath.random(0x004400, 0x88CC44)`.
        if (sample.tint !== undefined) ctx.fillStyle = sample.tint
        const w = Math.max(1, (sample.w ?? sample.size) * scale)
        const h = Math.max(1, (sample.h ?? sample.size) * scale)
        ctx.globalAlpha = sample.alpha
        ctx.fillRect(
          Math.round(px + sample.dx * unit - w / 2),
          Math.round(py + sample.dy * unit - h / 2),
          Math.round(w),
          Math.round(h),
        )
      }
      ctx.restore()
    }
  }
}