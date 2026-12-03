/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Display-only samples for the ambient and one-shot particle families that do
 * not belong to a damage burst:
 *
 *   ShaftParticle       effects/particles/ShaftParticle.java
 *   SnowParticle        effects/particles/SnowParticle.java
 *   SpectralWallParticle effects/particles/SpectralWallParticle.java
 *   WebParticle         effects/particles/WebParticle.java
 *   WindParticle        effects/particles/WindParticle.java
 *   FlowParticle        effects/particles/FlowParticle.java
 *   PitfallParticle     effects/particles/PitfallParticle.java
 *   ChallengeParticle   effects/particles/ChallengeParticle.java
 *   SacrificialParticle effects/particles/SacrificialParticle.java
 *
 * Every function is pure: `seed` and `index` replace the upstream Random
 * draws, and no gameplay state is read or written. Ambient samples are offsets
 * from the tile's top-left corner (the emitter rectangle is the tile); burst
 * samples are offsets from the cell centre, matching `particle-bursts.ts`.
 */
export interface DecorativeSample {
  /** Horizontal offset in world px. */
  readonly x: number
  /** Vertical offset in world px. */
  readonly y: number
  /** Drawn width in world px. */
  readonly w: number
  /** Drawn height in world px. */
  readonly h: number
  readonly alpha: number
  readonly color: string
  /** Rotation in radians; only `WebParticle` uses it. */
  readonly angle?: number
  readonly additive?: boolean
}

const EMPTY: DecorativeSample = { x: 0, y: 0, w: 0, h: 0, alpha: 0, color: '#ffffff' }

/** Stable [0,1) sample for display-only jitter. */
export function decorativeNoise(seed: number, index: number): number {
  let value = Math.imul((Math.round(seed * 10000) | 0) ^ index, 0x85ebca6b)
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35)
  value ^= value >>> 16
  return (value >>> 0) / 0x100000000
}

function mix(from: number, to: number, ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio))
  const channel = (shift: number) => {
    const a = (from >> shift) & 0xff
    const b = (to >> shift) & 0xff
    return Math.round(a + (b - a) * t)
  }
  return `#${((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, '0')}`
}

const SHAFT_LIFESPAN_MS = 1200
const SHAFT_INTERVAL_MS = 200
export const SHAFT_EMISSIONS = 3

/** `Sungrass.activate`: `CellEmitter.get(pos).start(ShaftParticle, 0.2f, 3)`. */
export function shaftSample(seed: number, index: number, ageMs: number): DecorativeSample {
  const start = index * SHAFT_INTERVAL_MS + decorativeNoise(seed, index * 11) * SHAFT_INTERVAL_MS
  const age = ageMs - start
  if (age < 0) return EMPTY
  // reset(): `offs = -Random.Float(lifespan); left = lifespan - offs`.
  // The negative offset makes `left` start above the lifespan, so the particle
  // is transparent until p drops below 1 and dies after at most two lifespans.
  const offs = -decorativeNoise(seed, index * 11 + 1) * (SHAFT_LIFESPAN_MS / 1000)
  const left = SHAFT_LIFESPAN_MS / 1000 - offs - age / 1000
  if (left <= 0) return EMPTY
  const p = left / (SHAFT_LIFESPAN_MS / 1000)
  if (p > 1) return { ...EMPTY, color: '#ffffff', additive: true }
  const t = age / 1000
  return {
    x: decorativeNoise(seed, index * 11 + 2) * 16,
    y: decorativeNoise(seed, index * 11 + 3) * 16 - 6 * t,
    w: (1 - p) * 4,
    h: 16 + (1 - p) * 16,
    alpha: p < 0.5 ? p : 1 - p,
    color: '#ffffff',
    additive: true,
  }
}

const CHALLENGE_LIFESPAN_MS = 600
export const CHALLENGE_COUNT = 10

/** `Wraith.spawnAt` TormentedSpirit: `burst(ChallengeParticle, 10)`. */
export function challengeSample(seed: number, index: number, ageMs: number): DecorativeSample {
  const lifespan = CHALLENGE_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const p = 1 - t / lifespan
  const vx = (decorativeNoise(seed, index * 3) * 2 - 1) * 8
  const vy = -16 - decorativeNoise(seed, index * 3 + 1) * 16
  return {
    x: decorativeNoise(seed, index * 3 + 2) * 16 + vx * t,
    y: decorativeNoise(seed, index * 3 + 3) * 16 + vy * t,
    w: 8 * p,
    h: 8 * p,
    alpha: 1 - p,
    color: '#ff0000',
  }
}

export const PITFALL_LIFESPAN_MS = 1000
/** `PitfallTrap.activate`: FACTORY4 ×8 per neighbouring cell. */
export const PITFALL_SMALL_COUNT = 8
/** `PitfallTrap.DelayedPit.act`: FACTORY8 ×12 per target cell. */
export const PITFALL_LARGE_COUNT = 12

/** `PitfallParticle`: static, black, shrinking 4 px (small) or 8 px (large). */
export function pitfallSample(seed: number, index: number, ageMs: number, large = false): DecorativeSample {
  const lifespan = PITFALL_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const p = 1 - t / lifespan
  const size = large ? 8 : 4
  return {
    x: decorativeNoise(seed, index * 2) * 16 - 8,
    y: decorativeNoise(seed, index * 2 + 1) * 16 - 8,
    w: size * p,
    h: size * p,
    alpha: 1,
    color: '#000000',
  }
}

export const WEB_LIFESPAN_MS = 2000
export const WEB_INTERVAL_MS = 250
export const WEB_STRANDS = 3

/** `WebParticle.reset`: three strands per emission, random angle, scale.y 12+p*6. */
export function webSample(seed: number, index: number, ageMs: number): DecorativeSample {
  const lifespan = WEB_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const p = 1 - t / lifespan
  return {
    x: decorativeNoise(seed, index * 2 + 1) * 16,
    y: decorativeNoise(seed, index * 2 + 2) * 16,
    w: 1,
    h: 12 + p * 6,
    alpha: p < 0.5 ? p : 1 - p,
    color: '#cccccc',
    angle: decorativeNoise(seed, index * 2) * Math.PI * 2,
  }
}

export const SNOW_LIFESPAN_MS = 1200
export const SNOW_INTERVAL_MS = 50

/** `SnowParticle`: 1 px flake, spawned above the tile, falling 5–8 px/s. */
export function snowSample(seed: number, index: number, ageMs: number): DecorativeSample {
  const lifespan = SNOW_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const p = 1 - t / lifespan
  const speed = 5 + decorativeNoise(seed, index * 3) * 3
  const x = decorativeNoise(seed, index * 3 + 1) * 16
  const baseY = decorativeNoise(seed, index * 3 + 2) * 16
  return {
    x,
    y: baseY - speed * lifespan + speed * t,
    w: 1,
    h: 1,
    alpha: Math.min(1, (p < 0.5 ? p : 1 - p) * 1.5),
    color: '#ffffff',
  }
}

export const SPECTRAL_LIFESPAN_MS = 3000
export const SPECTRAL_INTERVAL_MS = 50

/** `1 + (depth-1)/5`, gated to 1..5 (Java integer division). */
export function spectralWallType(depth: number): number {
  return Math.max(1, Math.min(5, 1 + Math.trunc((depth - 1) / 5)))
}

/**
 * One `SpectralWallParticle`. `cell` and `width` are needed because the reset
 * snaps to absolute world coordinates, not to the tile origin.
 */
export function spectralWallSample(
  depth: number,
  seed: number,
  index: number,
  ageMs: number,
  cell: number,
  width: number,
): DecorativeSample {
  const type = spectralWallType(depth)
  // `case 2` keeps 3/5 of emissions; `case 5` keeps 2/5.
  const keep = type === 2 ? 0.6 : type === 5 ? 0.4 : 1
  if (decorativeNoise(seed, index * 9) >= keep) return EMPTY
  const lifespan = SPECTRAL_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const p = 1 - t / lifespan
  const left = (cell % width) * 16
  const top = Math.floor(cell / width) * 16
  let x = left + decorativeNoise(seed, index * 9 + 1) * 16
  let y = top + decorativeNoise(seed, index * 9 + 2) * 16
  let xScale = 1
  let yScale = 1
  let color = '#ffffff'
  switch (type) {
    case 1:
      x = Math.round(x / 7) * 7
      y = Math.round(y / 4) * 4 - 6
      x += Math.round(y % 8) / 4 - 1
      color = mix(0xd4d4d4, 0xababab, decorativeNoise(seed, index * 9 + 3))
      xScale = 6
      yScale = 3
      break
    case 2:
      x = Math.round(x / 7) * 7
      y = Math.round(y / 6) * 6 - 6
      x += Math.round(y % 8) / 4 - 1
      color = mix(0xc4be9c, 0x9c927d, decorativeNoise(seed, index * 9 + 3))
      xScale = 6
      yScale = 5
      break
    case 3: {
      y -= 6
      let colorScale = (x % 16) / 16 + (y % 16) / 16
      if (colorScale > 1) colorScale = 2 - colorScale
      color = mix(0xb7b0a5, 0x6a6662, colorScale)
      xScale = 5
      yScale = 5
      break
    }
    case 4:
      x = Math.round(x / 5) * 5
      y = Math.round(y / 5) * 5 - 6
      x += Math.round(y % 16) / 5 - 2
      color = mix(0xd0bca3, 0xa38d81, decorativeNoise(seed, index * 9 + 3))
      xScale = 4
      yScale = 4
      break
    default:
      x = Math.round(x / 4) * 4
      y = Math.round((y + 8) / 16) * 16 - 14
      color = mix(0xa2947d, 0x594847, decorativeNoise(seed, index * 9 + 3))
      xScale = 4
      yScale = 20
      break
  }
  return { x: x - left, y: y - top, w: p * xScale, h: p * yScale, alpha: 0.6, color }
}

export const WIND_INTERVAL_MS = 2500

/**
 * `WindParticle`: random lifespan 1–2 s, size 0–3, speed `polar(angle, 5)`
 * scaled by size, spawned half a lifetime upstream of the emitter. The static
 * upstream angle is seeded here per emission, with the ±0.1 rad drift.
 */
export function windSample(seed: number, index: number, ageMs: number): DecorativeSample {
  const lifespan = 1 + decorativeNoise(seed, index * 5) * 1
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const size = decorativeNoise(seed, index * 5 + 1) * 3
  const angle = 0.6 + (decorativeNoise(seed, index * 5 + 2) * 2 - 1) * 0.1
  const vx = Math.cos(angle) * 5 * size
  const vy = Math.sin(angle) * 5 * size
  const p = 1 - t / lifespan
  return {
    x: decorativeNoise(seed, index * 5 + 3) * 16 - vx * lifespan / 2 + vx * t,
    y: decorativeNoise(seed, index * 5 + 4) * 16 - vy * lifespan / 2 + vy * t,
    w: size,
    h: size,
    alpha: Math.min(1, (p < 0.5 ? p : 1 - p) * size * 0.2),
    color: '#ffffff',
  }
}

export const FLOW_LIFESPAN_MS = 600
export const FLOW_INTERVAL_MS = 50

/** `FlowParticle`: emitted at the tile's bottom edge, accelerating 32 px/s². */
export function flowSample(seed: number, index: number, ageMs: number): DecorativeSample {
  const lifespan = FLOW_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const p = 1 - t / lifespan
  return {
    x: decorativeNoise(seed, index * 2) * 16,
    y: 15 + 0.5 * 32 * t * t,
    w: (1 - p) * 4,
    h: (1 - p) * 4,
    alpha: Math.min(1, (p < 0.5 ? p : 1 - p) * 0.6),
    color: '#ffffff',
    angle: decorativeNoise(seed, index * 2 + 1) * Math.PI * 2,
  }
}

export const SACRIFICIAL_LIFESPAN_MS = 600

/**
 * `SacrificialFire.evolve`: one emitter over the whole blob.
 * `interval = 0.01 + (volume / (6 + depth*4)) * 0.09` seconds.
 */
export function sacrificialIntervalMs(volume: number, depth: number): number {
  const max = 6 + depth * 4
  return Math.max(10, Math.min(100, (0.01 + (volume / Math.max(1, max)) * 0.09) * 1000))
}

/** `SacrificialParticle`: blue 4 px shrinking mote, y−4, accelerating upward at 100 px/s². */
export function sacrificialSample(seed: number, index: number, ageMs: number): DecorativeSample {
  const lifespan = SACRIFICIAL_LIFESPAN_MS / 1000
  const t = Math.max(0, ageMs / 1000)
  if (t >= lifespan) return EMPTY
  const p = 1 - t / lifespan
  return {
    x: decorativeNoise(seed, index * 2) * 16,
    y: decorativeNoise(seed, index * 2 + 1) * 16 - 4 - 0.5 * 100 * t * t,
    w: 4 * p,
    h: 4 * p,
    alpha: Math.min(1, p > 0.75 ? (1 - p) * 4 : 1),
    color: '#4488ee',
    additive: true,
  }
}
