/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of `MissileSprite` (`sprites/MissileSprite.java`): the travelling icon
 * for an object thrown through `Item.cast`, and for the darts fired by the dart
 * traps. Presentation only — it reads engine events, never resolves gameplay.
 *
 * Upstream geometry, exactly:
 * - both endpoints are `DungeonTilemap.raisedTileCenterToWorld(pos)`, i.e.
 *   `((col + 0.5) * 16, (row + 0.1) * 16)`. There is no parabolic arc: the icon
 *   travels a straight line at a constant 0.1-tile perspective raise. The
 *   `arc` in this module's name is that constant raise, not an invented hop.
 * - `SPEED = 240` world px/s, and `PosTweener` runs for `distance / speed`
 *   seconds with linear interpolation.
 * - `angle = 135 - degrees(atan2(dx, dy))`; when `dx < 0` the item also gets
 *   `angle += 90`, `angularSpeed = -angularSpeed` and `flipHorizontal = true`.
 *   `GnollGeomancer.Boulder` overrides `angle = 0` and `flipHorizontal = false`.
 * - `angularSpeed` is 720°/s unless the item is in `ANGULAR_SPEEDS`
 *   (thrown knives/darts/spears/kunai/javelin/trident: 0, boulder: 90,
 *   heavy boomerang/bolas: 1440, shuriken: 2160).
 *
 * Engine events that carry a MissileSprite in the port:
 * - `item {action:'throw'|'light-throw'|'honeypot-throw'|'shatter', typeId}`
 *   from `engine-throw.ts` / `engine-consumables.ts` (`Item.cast`),
 * - `damage {action:'trap-dart', typeId}` from `engine-traps.ts`
 *   (`WornDartTrap` / `PoisonDartTrap`),
 * - `terrain {action:'gnoll-rock-throw'}` from `engine-mobs.ts`
 *   (`GnollGeomancer.doRockThrowAttack`). Its icon key is upstream's
 *   `ItemSpriteSheet.GEO_BOULDER`, which `item-icons.ts` does not expose yet,
 *   so the stage skips it until that frame is added.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

/** Noosa world pixels per tile (`DungeonTilemap.SIZE`). */
export const TILE_SIZE = 16
/** `MissileSprite.SPEED`, world px per second. */
export const MISSILE_SPEED = 240
/** `MissileSprite.DEFAULT_ANGULAR_SPEED`, degrees per second. */
export const MISSILE_ANGULAR_SPEED = 720
/** `DungeonTilemap.raisedTileCenterToWorld`: `(row + 0.1) * SIZE`. */
export const MISSILE_RAISE_TILES = 0.1

/** The atlas frame of a thrown item, i.e. the port's `ItemIcon`. */
export interface MissileIcon {
  readonly url: string
  readonly sx: number
  readonly sy: number
  readonly sw: number
  readonly sh: number
}

/** What one event asks the presentation layer to fly across the map. */
export interface MissileSpawn {
  readonly id: string
  readonly from: number
  readonly to: number
  /** Item type id resolved to an atlas frame by the caller. */
  readonly iconKey: string
  /** `ANGULAR_SPEEDS` entry, or 720. Negated on leftward flights. */
  readonly angularSpeed: number
  /** `GnollGeomancer.Boulder` only: fixed 0° and no horizontal flip. */
  readonly angle?: number
}

export interface MissileFlight {
  readonly dxTiles: number
  readonly dyTiles: number
  /** Straight-line distance in world px. */
  readonly distance: number
  /** Initial rotation in degrees, after the leftward `+90` adjustment. */
  readonly angle: number
  /** Degrees per second; negative when the item flies leftward. */
  readonly angularSpeed: number
  readonly flip: boolean
  /** `PosTweener` lifetime: `distance / speed`. */
  readonly flightMs: number
  /** `flightMs` plus the (always zero) vertical-arc tail. */
  readonly durationMs: number
}

/** `ANGULAR_SPEEDS` keyed by the port's item type ids. */
const MISSILE_ANGULAR_SPEEDS: Readonly<Record<string, number>> = Object.freeze({
  'item:dart': 0,
  'item:throwing-knife': 0,
  'item:throwing-spike': 0,
  'item:fishing-spear': 0,
  'item:throwing-spear': 0,
  'item:kunai': 0,
  'item:javelin': 0,
  'item:trident': 0,
  'trap:worn-dart': 0,
  'trap:poison-dart': 0,
  'item:geo-boulder': 90,
  'item:heavy-boomerang': 1440,
  'item:bolas': 1440,
  'item:shuriken': 2160,
})

/** `Item.cast` is used by every consumable throw, bomb throw and honeypot throw. */
const THROWN_ITEM_ACTIONS: ReadonlySet<string> = new Set(['throw', 'light-throw', 'honeypot-throw', 'shatter'])
/** `Honeypot.throw` emits `honeypot-throw` without a `typeId`; the item is fixed upstream. */
const FIXED_ACTION_ICONS: Readonly<Record<string, string>> = Object.freeze({ 'honeypot-throw': 'item:honeypot' })
/** `WornDartTrap` uses `new Dart()`, `PoisonDartTrap` uses `new PoisonDart()`. */
const DART_ICONS: Readonly<Record<string, string>> = Object.freeze({
  'trap:worn-dart': 'item:dart',
  'trap:poison-dart': 'item:poison-dart',
})

export function missileAngularSpeed(typeId: string): number {
  return MISSILE_ANGULAR_SPEEDS[typeId] ?? MISSILE_ANGULAR_SPEED
}

/** `DungeonTilemap.raisedTileCenterToWorld`, in world px. */
export function raisedTileCenter(cell: number, width: number): { readonly x: number; readonly y: number } {
  return {
    x: (cell % width + 0.5) * TILE_SIZE,
    y: (Math.floor(cell / width) + MISSILE_RAISE_TILES) * TILE_SIZE,
  }
}

/** Angle/speed/duration of one flight, using upstream's MissileSprite maths. */
export function missileFlight(
  from: number,
  to: number,
  width: number,
  options: { readonly angularSpeed?: number; readonly speed?: number; readonly angle?: number; readonly arcMs?: number } = {},
): MissileFlight {
  const start = raisedTileCenter(from, width)
  const end = raisedTileCenter(to, width)
  const dx = end.x - start.x
  const dy = end.y - start.y
  const distance = Math.hypot(dx, dy)
  const baseAngularSpeed = options.angularSpeed ?? MISSILE_ANGULAR_SPEED
  const speed = options.speed ?? MISSILE_SPEED
  const leftward = dx < 0
  // Upstream negates the spin on leftward flights before the boulder override,
  // so a boulder thrown leftward also spins backwards.
  const angularSpeed = leftward ? -baseAngularSpeed : baseAngularSpeed
  const angle = options.angle ?? 135 - (Math.atan2(dx, dy) / Math.PI) * 180 + (leftward ? 90 : 0)
  const flightMs = speed > 0 ? (distance / speed) * 1000 : 0
  return {
    dxTiles: dx / TILE_SIZE,
    dyTiles: dy / TILE_SIZE,
    distance,
    angle,
    angularSpeed,
    flip: options.angle === undefined && leftward,
    flightMs,
    durationMs: flightMs + Math.max(0, options.arcMs ?? 0),
  }
}

/** Linear `PosTweener` position in world px. `progress` is clamped to 0…1. */
export function missilePosition(
  from: number,
  to: number,
  width: number,
  progress: number,
): { readonly x: number; readonly y: number } {
  const start = raisedTileCenter(from, width)
  const end = raisedTileCenter(to, width)
  const t = Math.min(1, Math.max(0, progress))
  return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }
}

function validCell(cell: number | null, scene: GameSceneVM): cell is number {
  return cell !== null && Number.isSafeInteger(cell) && cell >= 0 && cell < scene.width * scene.height
}

/** Every missile one event asks the presentation layer to spawn. */
export function collectMissiles(event: DomainEvent, scene: GameSceneVM): MissileSpawn[] {
  if (event.levelId !== scene.id) return []
  const { from, to } = event
  // `Item.cast` always has two distinct endpoints; same-cell shatter events are
  // the in-place splash (`shatterPotion`) and must not fly anywhere.
  if (!validCell(from, scene) || !validCell(to, scene) || from === to) return []
  const data = event.data
  if (event.type === 'item' && typeof data.action === 'string' && THROWN_ITEM_ACTIONS.has(data.action)) {
    const typeId = typeof data.typeId === 'string' ? data.typeId : FIXED_ACTION_ICONS[data.action]
    if (typeof typeId !== 'string' || typeId.length === 0) return []
    return [{ id: event.id, from, to, iconKey: typeId, angularSpeed: missileAngularSpeed(typeId) }]
  }
  if (event.type === 'damage' && data.action === 'trap-dart') {
    const iconKey = typeof data.typeId === 'string' ? DART_ICONS[data.typeId] : undefined
    if (!iconKey) return []
    return [{ id: event.id, from, to, iconKey, angularSpeed: 0 }]
  }
  if (event.type === 'terrain' && data.action === 'gnoll-rock-throw') {
    return [{ id: event.id, from, to, iconKey: 'item:geo-boulder', angularSpeed: 90, angle: 0 }]
  }
  return []
}

interface ActiveMissile {
  readonly id: string
  readonly from: number
  readonly to: number
  readonly icon: MissileIcon
  readonly flight: MissileFlight
  readonly start: number
}

/**
 * Active missiles, keyed off the engine event stream. `update` is idempotent
 * for a given event list: events are remembered by id, so the stage may call it
 * on every frame with the accumulated batch.
 */
export class MissileEffects {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private missiles: ActiveMissile[] = []

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.missiles = []
  }

  update(
    scene: GameSceneVM | null,
    events: readonly DomainEvent[],
    now: number,
    enabled: boolean,
    iconFor: (key: string) => MissileIcon | null,
  ): void {
    if (!enabled) {
      // Reduced motion resolves missiles instantly: remember the batch so
      // re-enabling motion does not replay old throws.
      this.reset()
      this.sceneId = scene?.id ?? null
      for (const event of events) this.seen.add(event.id)
      return
    }
    if (!scene) { this.reset(); return }
    if (this.sceneId === null) {
      // First update of a mounted stage: adopt the level and play its batch.
      this.sceneId = scene.id
    } else if (this.sceneId !== scene.id) {
      // Entering another level: drop the old missiles and treat the batch as
      // history, so a level change never replays a throw from the old level.
      this.reset()
      this.sceneId = scene.id
      for (const event of events) this.seen.add(event.id)
      return
    }
    this.prune(now)
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      for (const spawn of collectMissiles(event, scene)) {
        const icon = iconFor(spawn.iconKey)
        // No atlas frame for this item: draw nothing rather than invent art.
        if (!icon) continue
        this.missiles.push({
          id: spawn.id,
          from: spawn.from,
          to: spawn.to,
          icon,
          flight: missileFlight(spawn.from, spawn.to, scene.width, {
            angularSpeed: spawn.angularSpeed,
            ...(spawn.angle === undefined ? {} : { angle: spawn.angle }),
          }),
          start: now,
        })
      }
    }
  }

  private prune(now: number): void {
    this.missiles = this.missiles.filter(missile => now - missile.start < missile.flight.durationMs)
  }

  active(now: number): boolean {
    this.prune(now)
    return this.missiles.length > 0
  }

  count(now: number): number {
    this.prune(now)
    return this.missiles.length
  }

  draw(
    ctx: CanvasRenderingContext2D, scene: GameSceneVM, ox: number, oy: number,
    size: number, scale: number, now: number, imageFor: (icon: MissileIcon) => HTMLImageElement | undefined,
  ): void {
    for (const missile of this.missiles) {
      const elapsed = now - missile.start
      if (elapsed < 0 || elapsed >= missile.flight.durationMs) continue
      const image = imageFor(missile.icon)
      if (!image) continue
      const progress = missile.flight.flightMs > 0 ? Math.min(1, elapsed / missile.flight.flightMs) : 1
      const position = missilePosition(missile.from, missile.to, scene.width, progress)
      const { icon, flight } = missile
      // World px are 16 per tile; the icon keeps its natural 1:1 pixel size.
      const tile = size / TILE_SIZE
      const w = icon.sw * scale, h = icon.sh * scale
      ctx.save()
      ctx.translate(Math.round(ox + position.x * tile), Math.round(oy + position.y * tile))
      ctx.rotate(((flight.angle + flight.angularSpeed * (elapsed / 1000)) * Math.PI) / 180)
      // Image.flipHorizontal mirrors the texture inside the centred sprite rect.
      if (flight.flip) ctx.scale(-1, 1)
      ctx.drawImage(image, icon.sx, icon.sy, icon.sw, icon.sh, -w / 2, -h / 2, w, h)
      ctx.restore()
    }
  }
}