/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of the projectile effects this layer owns:
 * - effects/MagicMissile.java: SPEED = 200 world-px/s. The default missile is
 *   a 4px emitter pouring WhiteParticle every 0.01s. All cone types use a 10px
 *   emitter and 0.03s cadence (`FORCE_CONE` uses 0.02s).
 * - MagicMissile's inner EarthParticle: 0.5s lifespan, 4px brown square,
 *   speed ±10 and gravity +40.
 * - White/Frost/Flame/Corrosion/Leaf/Slow/Shadow/Rainbow/Earth/Ward/Purple/
 *   Spark/Blood particles, one per ElementalBlast wand family.
 * - HolyLance.HolyLanceVFX: SparkParticle at 0.025s, 5px white additive
 *   sparks (0.5–1s, speed 20–40, gravity +50), `Splash.at(target, white, 10)`.
 * - WandOfMagicMissile: target `sprite.burst(0xFFFFFFFF, lvl/2+2)`.
 *
 * Everything here is display-only. Particle offsets use a hash of the event id
 * and emission index, never gameplay RNG, and no engine state is written.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

type ConeKind =
  | 'cone-magic' | 'cone-frost' | 'cone-fire' | 'cone-corrosion'
  | 'cone-foliage' | 'cone-force' | 'cone-shadow' | 'cone-rainbow'
  | 'cone-earth' | 'cone-ward' | 'cone-purple' | 'cone-spark' | 'cone-blood'

type SpellKind = 'magic' | 'earth' | 'holy' | ConeKind

/** `ElementalBlast.effectTypes`: wand class -> MagicMissile cone constant. */
const CONE_EFFECTS: Readonly<Record<string, ConeKind>> = {
  'item:wand-of-magic-missile': 'cone-magic',
  'item:wand-of-lightning': 'cone-spark',
  'item:wand-of-disintegration': 'cone-purple',
  'item:wand-of-fireblast': 'cone-fire',
  'item:wand-of-corrosion': 'cone-corrosion',
  'item:wand-of-blast-wave': 'cone-force',
  'item:wand-of-living-earth': 'cone-earth',
  'item:wand-of-frost': 'cone-frost',
  'item:wand-of-prismatic-light': 'cone-rainbow',
  'item:wand-of-warding': 'cone-ward',
  'item:wand-of-transfusion': 'cone-blood',
  'item:wand-of-corruption': 'cone-shadow',
  'item:wand-of-regrowth': 'cone-foliage',
}

const CONE_ADDITIVE = new Set<ConeKind>([
  'cone-magic', 'cone-frost', 'cone-fire', 'cone-force', 'cone-rainbow',
  'cone-ward', 'cone-spark',
])

export interface SpellBolt {
  readonly id: string
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
  readonly start: number
  readonly duration: number
  readonly wall: boolean
  readonly seed: number
  readonly level: number
  readonly kind: SpellKind
}

/** Longest splash lifespan (SplashFactory: Random.Float(0.5f, 1f)). */
const SPLASH_MS = 1000
const EMIT_INTERVAL_MS = 10
const PARTICLE_LIFESPAN_MS = 400
const SOURCE_PX_PER_TILE = 16
const MISSILE_SPEED_PX = 200
const EARTH_LIFESPAN_MS = 500
const CONE_EMIT_INTERVAL_MS = 33
const FORCE_CONE_EMIT_INTERVAL_MS = 20
/** Longest cone particle: LeafParticle's 1.2s, plus one emission interval. */
const CONE_PARTICLE_MS = 1250

function seedOf(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return Math.abs(hash % 10000) / 10000
}

function hash(seed: number, index: number): number {
  const value = Math.sin(seed * 127.1 + index * 311.7) * 43758.5453
  return value - Math.floor(value)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function rgba(r: number, g: number, b: number, a: number): string {
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${Math.max(0, Math.min(1, a))})`
}

/** `MagicMissile.EarthParticle.reset`: 1/10 gold, else brown, one scalar t. */
function earthColor(seed: number, index: number): string {
  const t = hash(seed, index * 7 + 5)
  if (hash(seed, index * 7 + 3) < 0.1) {
    return rgba(lerp(0xff, 0x80, t), lerp(0xf2, 0x77, t), lerp(0x66, 0x1a, t), 1)
  }
  return rgba(lerp(0x80, 0x33, t), lerp(0x55, 0x25, t), 0, 1)
}

function isCone(kind: SpellKind): kind is ConeKind {
  return kind.startsWith('cone-')
}

function lifetimeOf(kind: SpellKind): number {
  if (isCone(kind)) return CONE_PARTICLE_MS
  if (kind === 'earth') return EARTH_LIFESPAN_MS
  return SPLASH_MS
}

interface ConeParticle {
  /** Offset from the emitter's centre, in world pixels. */
  readonly dx: number
  readonly dy: number
  readonly size: number
  readonly red: number
  readonly green: number
  readonly blue: number
  readonly alpha: number
}

/**
 * One cone particle at `age` seconds after emission. Mirrors each upstream
 * particle's `update()`; `p` is `left / lifespan`.
 */
function coneParticle(kind: ConeKind, seed: number, i: number, age: number): ConeParticle {
  const r = (k: number) => hash(seed, i * 37 + k)
  switch (kind) {
    case 'cone-magic': {
      const p = 1 - age / 0.4
      return { dx: 0, dy: 0, size: 3 * p, red: 255, green: 255, blue: 255, alpha: 0.5 }
    }
    case 'cone-frost': {
      const p = 1 - age / 0.5
      return {
        dx: (r(1) * 2 - 1) * 10 * age, dy: (r(2) * 2 - 1) * 10 * age,
        size: 4 - p * 3, red: 0x88, green: 0xcc, blue: 0xff, alpha: p,
      }
    }
    case 'cone-fire': {
      const p = 1 - age / 0.6
      return {
        dx: 0, dy: 0.5 * -80 * age * age, size: 4 * p,
        red: 0xee, green: 0x77, blue: 0x22, alpha: p > 0.8 ? (1 - p) * 5 : 1,
      }
    }
    case 'cone-corrosion': {
      const p = 1 - age / 0.6
      const angle = -r(9) * Math.PI
      const speed = r(10) * 6
      return {
        dx: Math.cos(angle) * speed * age,
        dy: Math.sin(angle) * speed * age + 0.5 * 30 * age * age,
        size: 4 - p * 3, red: lerp(0xaa, 0xff, p), green: lerp(0xaa, 0x88, p), blue: lerp(0xaa, 0, p), alpha: p,
      }
    }
    case 'cone-foliage': {
      const p = 1 - age / 1.2
      return {
        dx: (r(1) * 2 - 1) * 8 * age,
        dy: -20 * age + 0.5 * 25 * age * age,
        size: (2 + r(2)) * p,
        red: lerp(0x00, 0x88, r(3)), green: lerp(0x44, 0xcc, r(3)), blue: lerp(0x00, 0x44, r(3)),
        alpha: 1,
      }
    }
    case 'cone-force': {
      const p = 1 - age / 0.6
      // SlowParticle accelerates toward the moving emitter. A sine arc keeps
      // the random initial speed but returns particles to the emitter by death.
      const wave = Math.sin(Math.PI * age / 0.6) * 0.6 / Math.PI
      return {
        dx: (r(1) * 2 - 1) * 20 * wave,
        dy: (r(2) * 2 - 1) * 20 * wave,
        size: 2, red: 0x66, green: 0x44, blue: 0x22, alpha: p,
      }
    }
    case 'cone-shadow': {
      const p = 1 - age / 0.5
      return {
        dx: (r(1) * 2 - 1) * 5 * age,
        dy: (r(2) * 2 - 1) * 5 * age,
        size: 6 * p, red: lerp(0, 0x44, p), green: 0, blue: lerp(0, 0x44, p),
        alpha: p < 0.5 ? p * p * 4 : (1 - p) * 2,
      }
    }
    case 'cone-rainbow': {
      const p = 1 - age / 0.5
      const angle = r(1) * Math.PI * 2
      const speed = 16 + r(2) * 16
      const color = Math.floor(r(3) * 0x1000000)
      return {
        dx: Math.cos(angle) * speed * age,
        dy: Math.sin(angle) * speed * age,
        size: 5 - p * 4, red: (color >> 16) & 0xff, green: (color >> 8) & 0xff, blue: color & 0xff, alpha: p,
      }
    }
    case 'cone-earth': {
      const p = 1 - age / 0.5
      const t = r(4)
      const bright = r(3) < 0.1
      return {
        dx: (r(1) * 2 - 1) * 10 * age,
        dy: (r(2) * 2 - 1) * 10 * age + 0.5 * 40 * age * age,
        size: 4 * p,
        red: bright ? lerp(0xff, 0x80, t) : lerp(0x80, 0x33, t),
        green: bright ? lerp(0xf2, 0x77, t) : lerp(0x55, 0x25, t),
        blue: bright ? lerp(0x66, 0x1a, t) : 0,
        alpha: 1,
      }
    }
    case 'cone-ward': {
      const p = 1 - age / 0.6
      return { dx: 0, dy: 0, size: 8 * p, red: 0x88, green: 0x22, blue: 0xff, alpha: 1 - p }
    }
    case 'cone-purple': {
      const p = 1 - age / 0.5
      return {
        dx: (r(1) * 2 - 1) * 5 * age,
        dy: (r(2) * 2 - 1) * 5 * age,
        size: 5 - p * 4, red: lerp(0x22, 0xff, p), green: 0, blue: lerp(0x66, 0x44, p), alpha: p,
      }
    }
    case 'cone-spark': {
      const life = 0.5 + r(9) * 0.5
      const p = 1 - age / life
      const angle = -r(1) * Math.PI
      const speed = 20 + r(2) * 20
      return {
        dx: Math.cos(angle) * speed * age,
        dy: Math.sin(angle) * speed * age + 0.5 * 50 * age * age,
        size: 5 * p, red: 255, green: 255, blue: 255, alpha: 1,
      }
    }
    case 'cone-blood': {
      const p = 1 - age / 0.8
      return {
        dx: 0, dy: 0.5 * 40 * age * age, size: 4 * p,
        red: 0xcc, green: 0, blue: 0, alpha: p > 0.6 ? (1 - p) * 2.5 : 1,
      }
    }
  }
}

export class SpellEffects {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private bolts: SpellBolt[] = []

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.bolts = []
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
    this.prune(now)
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      if (event.levelId !== scene.id || event.from === null || event.to === null) continue
      const action = event.data.action
      if (event.type === 'attack' && event.data.wand === true) {
        const earth = event.data.typeId === 'item:wand-of-living-earth'
        this.add(scene, event, now, false, earth ? 'earth' : 'magic')
      } else if (event.type === 'attack' && event.data.holyLance === true) {
        this.add(scene, event, now, false, 'holy')
      } else if (event.type === 'terrain' && action === 'zap') {
        this.add(scene, event, now, true, 'magic')
      } else if (event.type === 'terrain' && action === 'magic-missile-miss') {
        this.add(scene, event, now, true, 'magic')
      } else if (event.type === 'terrain' && action === 'living-earth-zap') {
        this.add(scene, event, now, true, 'earth')
      } else if (event.type === 'terrain' && action === 'elemental-blast-cone') {
        const origin = Number(event.data.origin ?? event.from)
        const cells = Array.isArray(event.data.cells) ? event.data.cells : []
        const kind = CONE_EFFECTS[String(event.data.effect)] ?? 'cone-magic'
        for (const [index, cell] of cells.entries()) {
          if (typeof cell !== 'number') continue
          this.add(scene, event, now, true, kind, origin, cell, `:cone:${index}`)
        }
      }
    }
  }

  private add(
    scene: GameSceneVM,
    event: DomainEvent,
    now: number,
    wall: boolean,
    kind: SpellKind,
    fromCell?: number,
    toCell?: number,
    suffix = '',
  ): void {
    const from = fromCell ?? (event.from as number)
    const to = toCell ?? (event.to as number)
    const fx = from % scene.width, fy = Math.floor(from / scene.width)
    const tx = to % scene.width, ty = Math.floor(to / scene.width)
    const distance = Math.hypot(tx - fx, ty - fy)
    this.bolts.push({
      id: event.id + suffix,
      fromX: fx + 0.5,
      fromY: fy + 0.5,
      toX: tx + 0.5,
      toY: ty + 0.5,
      start: now,
      // MagicMissile.SPEED = 200 world px/s; one tile is 16 world px.
      duration: Math.max(50, distance * SOURCE_PX_PER_TILE / MISSILE_SPEED_PX * 1000),
      wall,
      seed: seedOf(event.id + suffix),
      level: Math.max(0, Number(event.data.wandLevel ?? 0) || 0),
      kind,
    })
  }

  private prune(now: number): void {
    this.bolts = this.bolts.filter(bolt => now - bolt.start < bolt.duration + lifetimeOf(bolt.kind))
  }

  active(now: number): boolean {
    this.prune(now)
    return this.bolts.length > 0
  }

  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number, scale: number, now: number): void {
    for (const bolt of this.bolts) {
      const elapsed = now - bolt.start
      const progress = elapsed / bolt.duration
      if (isCone(bolt.kind)) {
        this.drawCone(ctx, bolt, ox, oy, size, scale, elapsed)
      } else if (bolt.kind === 'earth') {
        this.drawEarth(ctx, bolt, ox, oy, size, scale, elapsed)
      } else if (bolt.kind === 'holy') {
        this.drawHoly(ctx, bolt, ox, oy, size, scale, elapsed)
      } else {
        this.drawMagic(ctx, bolt, ox, oy, size, scale, elapsed)
      }
      // MagicMissile's impact burst is only for charged wand hits. Earth and
      // HolyLance have their own callbacks (`WandOfLivingEarth.fx` has no
      // burst; `HolyLance` always calls `Splash.at`).
      if (bolt.kind === 'magic' && !bolt.wall && progress >= 1) {
        const age = elapsed - bolt.duration
        if (age >= 0 && age < SPLASH_MS) this.drawSplash(ctx, bolt, ox, oy, size, scale, age, Math.max(2, Math.floor(bolt.level / 2) + 2))
      } else if (bolt.kind === 'holy' && progress >= 1) {
        const age = elapsed - bolt.duration
        if (age >= 0 && age < SPLASH_MS) this.drawSplash(ctx, bolt, ox, oy, size, scale, age, 10)
      }
    }
  }

  private drawCone(ctx: CanvasRenderingContext2D, bolt: SpellBolt, ox: number, oy: number, size: number, scale: number, elapsed: number): void {
    const kind = bolt.kind as ConeKind
    const interval = kind === 'cone-force' ? FORCE_CONE_EMIT_INTERVAL_MS : CONE_EMIT_INTERVAL_MS
    const emitted = Math.min(Math.floor(elapsed / interval), Math.ceil(bolt.duration / interval))
    ctx.save()
    if (CONE_ADDITIVE.has(kind)) ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i <= emitted; i++) {
      const born = i * interval
      const age = (elapsed - born) / 1000
      if (age < 0) continue
      const at = Math.min(1, born / bolt.duration)
      // Emitter is 10x10 world px, so local spawn offset is within ±5px.
      const jitterX = (hash(bolt.seed, i * 31 + 1) - 0.5) * 10
      const jitterY = (hash(bolt.seed, i * 31 + 2) - 0.5) * 10
      const sample = coneParticle(kind, bolt.seed, i, age)
      if (sample.size <= 0 || sample.alpha <= 0) continue
      const x = ox + (bolt.fromX + (bolt.toX - bolt.fromX) * at) * size
        + (jitterX + sample.dx) / SOURCE_PX_PER_TILE * size
      const y = oy + (bolt.fromY + (bolt.toY - bolt.fromY) * at) * size
        + (jitterY + sample.dy) / SOURCE_PX_PER_TILE * size
      const side = Math.max(1, sample.size * scale)
      ctx.fillStyle = rgba(sample.red, sample.green, sample.blue, sample.alpha)
      ctx.fillRect(Math.round(x - side / 2), Math.round(y - side / 2), Math.round(side), Math.round(side))
    }
    ctx.restore()
  }

  private drawMagic(ctx: CanvasRenderingContext2D, bolt: SpellBolt, ox: number, oy: number, size: number, scale: number, elapsed: number): void {
    // WhiteParticle stream: one white 3px square every 10ms, 0.4s life.
    const emitted = Math.min(Math.floor(elapsed / EMIT_INTERVAL_MS), Math.ceil(bolt.duration / EMIT_INTERVAL_MS))
    for (let i = 0; i <= emitted; i++) {
      const born = i * EMIT_INTERVAL_MS
      const age = elapsed - born
      if (age < 0 || age >= PARTICLE_LIFESPAN_MS) continue
      const at = Math.min(1, born / bolt.duration)
      const jitterX = (hash(bolt.seed, i * 2) - 0.5) * 4 / SOURCE_PX_PER_TILE
      const jitterY = (hash(bolt.seed, i * 2 + 1) - 0.5) * 4 / SOURCE_PX_PER_TILE
      const x = ox + (bolt.fromX + (bolt.toX - bolt.fromX) * at + jitterX) * size
      const y = oy + (bolt.fromY + (bolt.toY - bolt.fromY) * at + jitterY) * size
      const side = Math.max(1, 3 * (1 - age / PARTICLE_LIFESPAN_MS) * scale)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = 'rgba(255,255,255,0.5)'
      ctx.fillRect(Math.round(x - side / 2), Math.round(y - side / 2), Math.round(side), Math.round(side))
      ctx.restore()
    }
  }

  private drawEarth(ctx: CanvasRenderingContext2D, bolt: SpellBolt, ox: number, oy: number, size: number, scale: number, elapsed: number): void {
    const emitted = Math.min(Math.floor(elapsed / EMIT_INTERVAL_MS), Math.ceil(bolt.duration / EMIT_INTERVAL_MS))
    for (let i = 0; i <= emitted; i++) {
      const born = i * EMIT_INTERVAL_MS
      const ageMs = elapsed - born
      if (ageMs < 0 || ageMs >= EARTH_LIFESPAN_MS) continue
      const age = ageMs / 1000
      const at = Math.min(1, born / bolt.duration)
      const jitterX = (hash(bolt.seed, i * 2) - 0.5) * 4
      const jitterY = (hash(bolt.seed, i * 2 + 1) - 0.5) * 4
      const dx = (hash(bolt.seed, i * 37 + 1) * 2 - 1) * 10 * age
      const dy = (hash(bolt.seed, i * 37 + 2) * 2 - 1) * 10 * age + 0.5 * 40 * age * age
      const x = ox + (bolt.fromX + (bolt.toX - bolt.fromX) * at) * size + (jitterX + dx) / SOURCE_PX_PER_TILE * size
      const y = oy + (bolt.fromY + (bolt.toY - bolt.fromY) * at) * size + (jitterY + dy) / SOURCE_PX_PER_TILE * size
      const side = Math.max(1, 4 * (1 - ageMs / EARTH_LIFESPAN_MS) * scale)
      ctx.fillStyle = earthColor(bolt.seed, i)
      ctx.fillRect(Math.round(x - side / 2), Math.round(y - side / 2), Math.round(side), Math.round(side))
    }
  }

  private drawHoly(ctx: CanvasRenderingContext2D, bolt: SpellBolt, ox: number, oy: number, size: number, scale: number, elapsed: number): void {
    // SparkParticle.FACTORY at `pour(..., 0.025f)`.
    const interval = 25
    const emitted = Math.min(Math.floor(elapsed / interval), Math.ceil(bolt.duration / interval))
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i <= emitted; i++) {
      const born = i * interval
      const age = (elapsed - born) / 1000
      const life = 0.5 + hash(bolt.seed, 100 + i) * 0.5
      if (age < 0 || age >= life) continue
      const at = Math.min(1, born / bolt.duration)
      const angle = -Math.PI * hash(bolt.seed, 200 + i)
      const speed = 20 + hash(bolt.seed, 300 + i) * 20
      const x = ox + (bolt.fromX + (bolt.toX - bolt.fromX) * at) * size + (Math.cos(angle) * speed / SOURCE_PX_PER_TILE) * age * size
      const y = oy + (bolt.fromY + (bolt.toY - bolt.fromY) * at) * size + (Math.sin(angle) * speed / SOURCE_PX_PER_TILE) * age * size + 0.5 * (50 / SOURCE_PX_PER_TILE) * age * age * size
      const side = Math.max(1, 5 * (1 - age / life) * scale)
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.fillRect(Math.round(x - side / 2), Math.round(y - side / 2), Math.round(side), Math.round(side))
    }
    ctx.restore()
  }

  private drawSplash(ctx: CanvasRenderingContext2D, bolt: SpellBolt, ox: number, oy: number, size: number, scale: number, ageMs: number, count: number): void {
    const age = ageMs / 1000
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < count; i++) {
      const life = 0.5 + hash(bolt.seed, 100 + i) * 0.5
      if (age >= life) continue
      // SplashFactory's cone points upward (angle -PI/2 ± PI/2).
      const angle = -Math.PI / 2 + (hash(bolt.seed, 200 + i) - 0.5) * Math.PI
      const speed = 40 + hash(bolt.seed, 300 + i) * 40
      const x = bolt.toX * size + ox + Math.cos(angle) * (speed / SOURCE_PX_PER_TILE) * age * size
      const y = bolt.toY * size + oy + Math.sin(angle) * (speed / SOURCE_PX_PER_TILE) * age * size + 0.5 * (100 / SOURCE_PX_PER_TILE) * age * age * size
      const side = Math.max(1, 4 * (1 - age / life) * scale)
      ctx.fillStyle = 'rgba(255,255,255,0.5)'
      ctx.fillRect(Math.round(x - side / 2), Math.round(y - side / 2), Math.round(side), Math.round(side))
    }
    ctx.restore()
  }
}
