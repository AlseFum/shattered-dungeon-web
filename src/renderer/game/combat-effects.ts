/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of the blood-hit feedback:
 * - Char.attack: on a landed hit `enemy.sprite.bloodBurstA(sprite.center(), effectiveDamage)`
 *   followed by `enemy.sprite.flash()`.
 * - WornDartTrap/PoisonDartTrap: after the dart's damage, the same
 *   `bloodBurstA(center(), dmg)` + `flash()`; `bloodBurstA` is guarded by
 *   `sprite.visible` and `PointF.angle(from, c)` with `from == c` is 0.
 * - CharSprite.bloodBurstA: `n = (int)min(9*sqrt(damage/HT), 9)`,
 *   `Splash.at(center, angle(attacker→defender), PI/2, blood(), n)`; `blood()` is
 *   0xFFBB0000 unless the defender's sprite overrides it (see blood-color.ts).
 * - Splash.SplashFactory: PixelParticle.Shrinking, size 4 shrinking to 0,
 *   life Random(0.5, 1.0), speed polar(dir ± cone/2, Random(40, 80)), acc (0, +100).
 * - CharSprite.flash: additive white (ra=ga=ba=1) held for FLASH_INTERVAL = 0.05s,
 *   then resetColor() — a hard white silhouette that pops off.
 * - Poison.attachTo: `CellEmitter.center(target.pos).burst(PoisonParticle.SPLASH, 5)`;
 *   each speck lives 0.6s, acc (0, +30), speed polar(Random(0, PI), Random(10, 20)),
 *   size `4 - am*3` and color lerped 0x00FF00 -> 0x8844FF by `am = left/lifespan`,
 *   with `am` also driving the alpha.
 * - Elemental (`FireElemental`/`FrostElemental`) melee procs and ranged zaps:
 *   `if (enemy.sprite.visible) Splash.at(enemy.sprite.center(), sprite.blood(), 5)`
 *   — five specks in the elemental's own blood colour. The three-argument
 *   `Splash.at` leaves SplashFactory.dir/cone at 0, so the spray heads right.
 * - DeathMark.detach: on the death of a marked target, `flash()` +
 *   `bloodBurstA(center, HT*2)` (always the 9-speck cap) before `die()`.
 *
 * Everything here is display-only. Particle offsets use a hash of the event id
 * and emission index, never gameplay RNG, and no engine state is written.
 */
import type { DomainEvent } from '../../game/contracts'
import { bloodColor, bloodCss, DEFAULT_BLOOD } from './blood-color'
import type { GameSceneVM } from './scene'

export const BLOOD_COLOR = bloodCss(DEFAULT_BLOOD)
/** CharSprite.FLASH_INTERVAL = 0.05f, in ms. */
export const FLASH_MS = 50
/** Longest SplashFactory lifespan: Random.Float(0.5f, 1.0f). */
const SPLASH_MAX_MS = 1000
/** PoisonParticle lifespan = 0.6f, and `Poison.attachTo` bursts 5 of them. */
export const POISON_LIFESPAN_MS = 600
export const POISON_SPLASH_COUNT = 5
/** `Splash.at(p, color, 5)` from `Elemental.meleeProc`/`rangedProc`. */
export const ELEMENTAL_SPLASH_COUNT = 5
const SOURCE_PX_PER_TILE = 16

/**
 * `PointF.angle(from, to)` for a burst: 0 when the two coincide, which is what
 * `bloodBurstA(sprite.center(), damage)` call sites rely on.
 */
export function burstDirection(from: number, to: number, width: number): number {
  if (from === to) return 0
  return Math.atan2(Math.floor(to / width) - Math.floor(from / width), (to % width) - (from % width))
}

/** CharSprite.bloodBurstA: `(int)Math.min(9 * Math.sqrt(damage / HT), 9)`. */
export function burstCount(damage: number, maxHp: number): number {
  if (!(damage > 0) || !(maxHp > 0)) return 0
  return Math.floor(Math.min(9 * Math.sqrt(damage / maxHp), 9))
}

function seedOf(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return Math.abs(hash % 10000) / 10000
}

function hash(seed: number, index: number): number {
  const value = Math.sin(seed * 127.1 + index * 311.7) * 43758.5453
  return value - Math.floor(value)
}

type SplashKind = 'poison' | 'corrosion'

interface ParticleSplash {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly seed: number
  readonly count: number
  readonly kind: SplashKind
  readonly start: number
}

interface Burst {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly dir: number
  readonly cone: number
  readonly seed: number
  readonly count: number
  readonly color: number
  readonly start: number
}

/**
 * Deterministic stand-in for `Random.Float(dir - cone/2, dir + cone/2)`: one
 * splash particle's heading. `bloodBurstA` passes PI/2; the elemental
 * `Splash.at(p, color, n)` overload leaves cone at 0.
 */
export function splashAngle(seed: number, index: number, dir: number, cone = Math.PI / 2): number {
  return dir - cone / 2 + hash(seed, index * 2) * cone
}

/** Deterministic stand-in for `Random.Float(40, 80)` px/s. */
export function splashSpeed(seed: number, index: number): number {
  return 40 + hash(seed, index * 2 + 1) * 40
}

/** Deterministic stand-in for `Random.Float(0.5, 1.0)` seconds. */
export function splashLife(seed: number, index: number): number {
  return 0.5 + hash(seed, 900 + index) * 0.5
}

/** Deterministic stand-in for `speed.polar(Random.Float(0, PI), ...)`: heading. */
export function poisonAngle(seed: number, index: number): number {
  return hash(seed, 400 + index * 2) * Math.PI
}

/** Deterministic stand-in for `Random.Float(10, 20)` px/s. */
export function poisonSpeed(seed: number, index: number): number {
  return 10 + hash(seed, 401 + index * 2) * 10
}

/**
 * `PoisonParticle`/`CorrosionParticle` colour at `am = left/lifespan`: poison
 * `0x00FF00 -> 0x8844FF`, corrosion `0xFF8800 -> 0xAAAAAA`.
 */
export function splashColor(kind: SplashKind, am: number): readonly [number, number, number] {
  return kind === 'poison'
    ? [0x88 * am, 0xff + (0x44 - 0xff) * am, 0xff * am]
    : [0xff + (0xaa - 0xff) * am, 0x88 + (0xaa - 0x88) * am, 0xaa * am]
}

export class CombatEffects {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private previous: GameSceneVM | null = null
  private bursts: Burst[] = []
  private splashes: ParticleSplash[] = []
  private flashes = new Map<number, number>()

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.previous = null
    this.bursts = []
    this.splashes = []
    this.flashes.clear()
  }

  update(scene: GameSceneVM | null, events: readonly DomainEvent[], now: number, enabled: boolean): void {
    if (!enabled) {
      this.reset()
      this.sceneId = scene?.id ?? null
      this.previous = scene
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
      this.previous = scene
      for (const event of events) this.seen.add(event.id)
      return
    }
    const current = new Map(scene.actors.map(actor => [actor.id, actor]))
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      if (event.levelId !== scene.id) continue
      // `Poison.attachTo` bursts five specks above the victim.
      if (event.type === 'buff' && event.data.action === 'attach' && event.data.typeId === 'buff:poison') {
        const actorId = event.actorId
        if (actorId === null) continue
        const actor = current.get(actorId) ?? this.previous?.actors.find(entry => entry.id === actorId)
        if (!actor || scene.tiles[actor.cell]?.visibility !== 'visible') continue
        this.splashes.push({
          id: event.id,
          x: actor.cell % scene.width + 0.5,
          y: Math.floor(actor.cell / scene.width) + 0.5,
          seed: seedOf(event.id),
          count: POISON_SPLASH_COUNT,
          kind: 'poison',
          start: now,
        })
        continue
      }
      // `Venomous`/`ElixirOfToxicEssence`/`Sorrowmoss` burst extra poison, and
      // `WandOfCorrosion.onHit` bursts corrosion, after the buff itself lands.
      const splashKind: SplashKind | null = event.type === 'buff' && event.data.action === 'poison-splash' ? 'poison'
        : event.type === 'buff' && event.data.action === 'corrosion-splash' ? 'corrosion' : null
      if (splashKind !== null) {
        const cell = event.to
        if (cell === null || scene.tiles[cell]?.visibility !== 'visible') continue
        this.splashes.push({
          id: event.id,
          x: cell % scene.width + 0.5,
          y: Math.floor(cell / scene.width) + 0.5,
          seed: seedOf(event.id),
          count: Math.max(1, Math.round(Number(event.data.count ?? POISON_SPLASH_COUNT))),
          kind: splashKind,
          start: now,
        })
        continue
      }
      // `DeathMark.detach`/`detachOnDeath`: when the marked target dies the whole
      // sprite flashes and `bloodBurstA(target.sprite.center(), target.HT*2)` spits
      // nine specks along dir 0 in the target's own blood colour. The engine emits
      // this marker from the kill branch, so the target may already be gone from
      // the current scene — fall back to the previous snapshot for head/colour.
      if (event.type === 'buff' && event.data.action === 'death-mark-kill') {
        const victimId = event.targetId
        const cell = event.to
        if (victimId !== null && cell !== null && scene.tiles[cell]?.visibility === 'visible') {
          const victim = current.get(victimId) ?? this.previous?.actors.find(entry => entry.id === victimId)
          const count = burstCount(Number(event.data.damage ?? 0), victim?.ht ?? 0)
          if (count > 0) {
            this.bursts.push({
              id: event.id,
              x: cell % scene.width + 0.5,
              y: Math.floor(cell / scene.width) + 0.5,
              dir: 0,
              cone: 0,
              seed: seedOf(event.id),
              count,
              color: bloodColor(victim?.sprite ?? ''),
              start: now,
            })
          }
          this.flashes.set(victimId, now)
        }
        continue
      }
      // `Elemental.rangedProc`: the zap's splash uses the elemental's own blood
      // colour at the victim's cell, independent of the (zero) zap damage.
      const zapSplash = event.type === 'attack' && event.data.hit === true && event.data.zap === true
        && (event.data.elemental === 'burning' || event.data.elemental === 'frost')
      // `Elemental.meleeProc`: emitted by the engine right after the burning /
      // freezing proc lands, with the elemental as actor and the victim as target.
      const procSplash = event.type === 'buff' && event.data.action === 'elemental-splash'
      if (zapSplash || procSplash) {
        const attacker = event.actorId === null ? undefined
          : current.get(event.actorId) ?? this.previous?.actors.find(entry => entry.id === event.actorId)
        const cell = event.to
        if (cell !== null && scene.tiles[cell]?.visibility === 'visible') {
          this.bursts.push({
            id: event.id,
            x: cell % scene.width + 0.5,
            y: Math.floor(cell / scene.width) + 0.5,
            dir: 0,
            cone: 0,
            seed: seedOf(event.id),
            count: ELEMENTAL_SPLASH_COUNT,
            color: bloodColor(attacker?.sprite ?? ''),
            start: now,
          })
        }
        if (procSplash) continue
      }
      // `WandOfDisintegration.java:128`, `WandOfLightning.java:89,118`,
      // `Eye.java:199` and `YogDzewa.java:231` call `sprite.flash()` without
      // `bloodBurstA`; these beam hits therefore flash but never spill blood.
      const beamFlash = event.type === 'attack' && event.data.hit === true
        && (event.data.beam === true || event.data.lightning === true)
        && (event.data.wand === true || event.data.deathGaze === true || event.data.deathRay === true)
      if (beamFlash) {
        if (event.targetId !== null && event.to !== null && scene.tiles[event.to]?.visibility === 'visible') this.flashes.set(event.targetId, now)
        continue
      }
      // `WandOfLightning.onHit` (`:118`) also flashes the caster when the
      // LightningCharge proc lands; the event carries the caster as actor.
      if (event.type === 'buff' && event.data.action === 'staff-lightning-charge') {
        if (event.actorId !== null && event.to !== null && scene.tiles[event.to]?.visibility === 'visible') this.flashes.set(event.actorId, now)
        continue
      }
      // `VaultSentry.act` flashes a visible victim after the spark burst; the
      // bolt itself carries no blood.
      if (event.type === 'damage' && event.data.action === 'vault-sentry-zap') {
        if (event.data.targetVisible === true && event.targetId !== null && event.to !== null && scene.tiles[event.to]?.visibility === 'visible') {
          this.flashes.set(event.targetId, now)
        }
        continue
      }
      // `WornDartTrap`/`PoisonDartTrap` follow `damage()` with the same
      // `bloodBurstA` + `flash` the melee path uses; they pass the victim's
      // own center as `from`, so `PointF.angle(from, c)` is always 0.
      const trapDart = event.type === 'damage' && event.data.action === 'trap-dart'
      if (!trapDart && (event.type !== 'attack' || event.data.hit !== true || event.data.wand === true)) continue
      // `burstFrom` is a display-only origin for the few upstream call sites that
      // pass something other than the attacker for `bloodBurstA(from, damage)`
      // (Combo CRUSH sprays away from the primary target, telefrag from the victim).
      const from = typeof event.data.burstFrom === 'number' ? event.data.burstFrom : event.from
      const to = event.to, targetId = event.targetId
      if (to === null || from === null || targetId === null) continue
      if (scene.tiles[to]?.visibility !== 'visible') continue
      this.flashes.set(targetId, now)
      const defender = current.get(targetId) ?? this.previous?.actors.find(actor => actor.id === targetId)
      const count = burstCount(Number(event.data.damage ?? 0), defender?.ht ?? 0)
      if (count <= 0) continue
      const tx = to % scene.width + 0.5, ty = Math.floor(to / scene.width) + 0.5
      this.bursts.push({
        id: event.id,
        x: tx,
        y: ty,
        dir: trapDart ? 0 : burstDirection(from, to, scene.width),
        cone: Math.PI / 2,
        seed: seedOf(event.id),
        count,
        color: bloodColor(defender?.sprite ?? ''),
        start: now,
      })
    }
    this.previous = scene
    this.prune(now)
  }

  /** 1 while the upstream additive-white flash holds, else 0. */
  flashed(id: number, now: number): number {
    const start = this.flashes.get(id)
    if (start === undefined) return 0
    if (now - start >= FLASH_MS) {
      this.flashes.delete(id)
      return 0
    }
    return 1
  }

  private prune(now: number): void {
    this.bursts = this.bursts.filter(burst => now - burst.start < SPLASH_MAX_MS)
    this.splashes = this.splashes.filter(splash => now - splash.start < POISON_LIFESPAN_MS)
  }

  active(now: number): boolean {
    this.prune(now)
    if (this.bursts.length > 0 || this.splashes.length > 0) return true
    for (const [id, start] of this.flashes) {
      if (now - start < FLASH_MS) return true
      this.flashes.delete(id)
    }
    return false
  }

  draw(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number, scale: number, now: number): void {
    for (const burst of this.bursts) {
      const age = (now - burst.start) / 1000
      if (age < 0) continue
      for (let i = 0; i < burst.count; i++) {
        const life = splashLife(burst.seed, i)
        if (age >= life) continue
        const speed = splashSpeed(burst.seed, i)
        const angle = splashAngle(burst.seed, i, burst.dir, burst.cone)
        // PixelParticle.Shrinking with acc (0, +100), positions in world px.
        const px = burst.x * size + ox + Math.cos(angle) * (speed / SOURCE_PX_PER_TILE) * age * size
        const py = burst.y * size + oy + Math.sin(angle) * (speed / SOURCE_PX_PER_TILE) * age * size
          + 0.5 * (100 / SOURCE_PX_PER_TILE) * age * age * size
        const side = Math.max(1, 4 * (1 - age / life) * scale)
        ctx.save()
        ctx.fillStyle = bloodCss(burst.color)
        ctx.fillRect(Math.round(px - side / 2), Math.round(py - side / 2), Math.round(side), Math.round(side))
        ctx.restore()
      }
    }
    for (const splash of this.splashes) {
      const age = (now - splash.start) / 1000
      if (age < 0) continue
      for (let i = 0; i < splash.count; i++) {
        const lifespan = POISON_LIFESPAN_MS / 1000
        const am = 1 - age / lifespan
        if (am <= 0) continue
        const angle = poisonAngle(splash.seed, i)
        const speed = poisonSpeed(splash.seed, i)
        const px = splash.x * size + ox + Math.cos(angle) * (speed / SOURCE_PX_PER_TILE) * age * size
        const py = splash.y * size + oy + Math.sin(angle) * (speed / SOURCE_PX_PER_TILE) * age * size
          + 0.5 * (30 / SOURCE_PX_PER_TILE) * age * age * size
        // PixelParticle: size 4 -> 1 as am drops, alpha am. Poison interpolates
        // 0x00FF00 -> 0x8844FF and corrosion 0xFF8800 -> 0xAAAAAA by am.
        const side = Math.max(1, (4 - am * 3) * scale)
        const [red, green, blue] = splashColor(splash.kind, am)
        ctx.save()
        ctx.globalAlpha = am
        ctx.fillStyle = `rgb(${Math.round(red)}, ${Math.round(green)}, ${Math.round(blue)})`
        ctx.fillRect(Math.round(px - side / 2), Math.round(py - side / 2), Math.round(side), Math.round(side))
        ctx.restore()
      }
    }
  }
}
