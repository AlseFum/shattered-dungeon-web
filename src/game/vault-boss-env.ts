/**
 * `VaultBossElemental` environment attacks: fire wall, frost vortex and
 * lightning chase. Upstream keeps these as moving Buff actors; this port uses
 * a `buff:vault-env` actor with one `engine:vault-env` component so the turn
 * scheduler, save codec and HUD buff list stay uniform.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type ActorState, type Mutable, type MobState } from './contracts'
import { neighbours8, neighbours9, ballistica, BallisticaFlags, ballisticaSubPath, trueDistance } from './grid'
import { readVaultFinal } from './vault-final'
import { consumeVaultHazardFreebieImpl } from './engine-imp-vault'

export const VAULT_ENV_COMPONENT_ID = 'engine:vault-env'
export const VAULT_ENV_ACTOR_TYPE_ID = 'buff:vault-env'

export interface VaultEnvData {
  readonly targetId: number
  readonly kind: 'fire-wall' | 'frost-vortex' | 'lightning'
  readonly cells: readonly number[]
  readonly direction: number
  readonly left: number
  readonly center: number
  readonly distance: number
}

function createActor(this: Engine, boss: MobState, data: VaultEnvData): Mutable<ActorState> {
  const id = this.w.scheduler.nextActorId++
  const actor = {
    id, typeId: VAULT_ENV_ACTOR_TYPE_ID, kind: 'buff', levelId: boss.levelId,
    time: this.w.scheduler.now, priority: -30, active: true,
    components: [{ typeId: VAULT_ENV_COMPONENT_ID, version: 1, data: { ...data } }],
  } as unknown as Mutable<ActorState>
  this.w.actors.push(actor)
  this.w.scheduler.actorOrder.push(id)
  this.emit('buff', boss, this.w.hero, { action: 'vault-env', kind: data.kind }, boss.pos, null)
  return actor
}

/** `setupFireWall`: wall side/skip selection and inward-moving line. */
function fireWallCells(this: Engine, boss: MobState): VaultEnvData {
  const map = this.map()
  const final = readVaultFinal(map)
  const center = final?.data.bossCell ?? boss.pos
  const cx = center % map.width, cy = Math.trunc(center / map.width)
  const hero = this.w.hero
  const hx = hero.pos % map.width, hy = Math.trunc(hero.pos / map.width)
  const width = map.width
  const wallDistances = [hx - (cx - 6), hy - (cy - 6), (cx + 6) - hx, (cy + 6) - hy]
  const sorted = [...wallDistances]
  this.random.shuffle(sorted)
  sorted.sort((a, b) => a - b)
  let wallFrom = 0
  let minSkip = 1, maxSkip = 3
  if (boss.hp > boss.ht / 2) {
    for (let attempt = 0; attempt < 100; attempt++) {
      wallFrom = this.random.Int(4)
      if (wallDistances[wallFrom]! >= sorted[1]!) break
    }
  } else {
    minSkip = 4; maxSkip = 6
    if (sorted[0] === sorted[1] && sorted[2] === sorted[3]) wallFrom = this.random.Int(4)
    else {
      for (let attempt = 0; attempt < 100; attempt++) {
        wallFrom = this.random.Int(4)
        if (wallDistances[wallFrom] !== sorted[0] && wallDistances[wallFrom] !== sorted[3]) break
      }
    }
  }
  let direction = 0
  let fixed = 0
  let horizontal = false
  if (wallFrom === 1 || wallFrom === 3) {
    fixed = wallFrom === 1 ? cy - 6 : cy + 6
    direction = wallFrom === 1 ? width : -width
    horizontal = true
  } else {
    fixed = wallFrom === 0 ? cx - 6 : cx + 6
    direction = wallFrom === 0 ? 1 : -1
  }
  let skip = 0
  for (let attempt = 0; attempt < 100; attempt++) {
    skip = horizontal ? this.random.IntRange(cx - 5, cx + 5) : this.random.IntRange(cy - 5, cy + 5)
    const heroAxis = horizontal ? hx : hy
    const delta = Math.abs(skip - heroAxis)
    if (delta <= maxSkip && delta >= minSkip) break
  }
  const cells: number[] = []
  if (horizontal) {
    for (let x = cx - 5; x <= cx + 5; x++) if (x !== skip && fixed >= 0 && fixed < map.height) cells.push(x + fixed * width)
  } else {
    for (let y = cy - 5; y <= cy + 5; y++) if (y !== skip && fixed >= 0 && fixed < map.width) cells.push(fixed + y * width)
  }
  return { targetId: boss.id, kind: 'fire-wall', cells, direction, left: 11, center, distance: 0 }
}

/** `setupFrostVortex`: diagonal arms around the hero, shrinking inward. */
function frostVortexCells(this: Engine, boss: MobState): VaultEnvData {
  const map = this.map()
  const center = this.w.hero.pos
  const cx = center % map.width, cy = Math.trunc(center / map.width)
  const cells: number[] = []
  for (let d = 1; d <= 4; d++) {
    for (const [dx, dy] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const cell = (cx + dx * d) + (cy + dy * d) * map.width
      if (cell >= 0 && cell < map.terrain.length && !map.solid[cell]) cells.push(cell)
    }
  }
  return { targetId: boss.id, kind: 'frost-vortex', cells, direction: 0, left: 4, center, distance: 4 }
}

/** `setupLightningChase`: two moving bolts aimed at the hero's cell. */
function lightningCells(this: Engine, boss: MobState): VaultEnvData {
  const map = this.map()
  const center = this.w.hero.pos
  const cells: number[] = []
  const width = map.width
  for (const start of [boss.pos - 5, boss.pos + 5 * width, boss.pos + 5, boss.pos - 5 * width]) {
    if (start < 0 || start >= map.terrain.length) continue
    const beam = ballistica(start, center, BallisticaFlags.STOP_SOLID, { width, height: map.height, passable: map.passable, solid: map.solid })
    for (const cell of ballisticaSubPath(beam, 0, beam.dist)) cells.push(cell)
  }
  return { targetId: boss.id, kind: 'lightning', cells, direction: 0, left: 3, center, distance: 0 }
}

export function setupVaultEnvironmentImpl(this: Engine, boss: Mutable<MobState>): string {
  const form = boss.vaultBossForm ?? 'fire'
  const data = form === 'fire' ? fireWallCells.call(this, boss) : form === 'frost' ? frostVortexCells.call(this, boss) : lightningCells.call(this, boss)
  createActor.call(this, boss, data)
  return data.kind
}

function heroScore(this: Engine, victim: { id: number }): void {
  if (victim.id === this.w.hero.id && !consumeVaultHazardFreebieImpl.call(this)) this.addQuestScore(3, -100)
}

/** Per-turn environment tick. Returns true when the actor should detach. */
export function tickVaultEnvironmentImpl(this: Engine, actor: Mutable<ActorState>): boolean {
  const component = actor.components[0]
  if (!component) return true
  const data = component.data as unknown as VaultEnvData
  const boss = this.w.mobs.find(mob => mob.id === data.targetId && mob.active && mob.hp > 0)
  if (!boss) return true
  const map = this.map()
  const victims = [this.w.hero, ...this.w.mobs].filter(char => char.active && char.hp > 0 && char.id !== boss.id)
  if (data.kind === 'fire-wall') {
    for (const cell of data.cells) {
      for (const offset of [0, data.direction]) {
        const target = cell + offset
        if (target < 0 || target >= map.terrain.length || map.solid[target]) continue
        for (const victim of victims) {
          if (victim.pos !== target) continue
          this.addBuff(victim, 'burning', 5)
          heroScore.call(this, victim)
        }
      }
    }
    const nextCells = data.cells.map(cell => cell + data.direction)
    const left = data.left - 1
    ;(component as Mutable<typeof component>).data = { ...(component.data as any), cells: nextCells, left }
    this.emit('buff', boss, null, { action: 'vault-env-fire-wall', cells: nextCells }, boss.pos, null)
    return left <= 0
  }
  if (data.kind === 'frost-vortex') {
    const distance = data.distance
    for (const cell of data.cells) {
      if (trueDistance(cell, data.center, map.width) !== distance) continue
      for (const victim of victims) {
        if (victim.pos !== cell) continue
        this.addBuff(victim, 'frost', 5)
        heroScore.call(this, victim)
      }
    }
    ;(component as Mutable<typeof component>).data = { ...(component.data as any), distance: distance - 1, left: data.left - 1 }
    this.emit('buff', boss, null, { action: 'vault-env-frost-vortex', distance }, boss.pos, null)
    return distance <= 0
  }
  const target = data.center + neighbours8(map.width)[this.random.Int(8)]!
  for (const cell of new Set(data.cells)) {
    for (const victim of victims) {
      if (victim.pos !== cell) continue
      this.damage(victim, this.random.NormalIntRange(20, 30), boss, false, { sourceBuff: 'effect:vault-boss-shock' })
      victim.paralysed = Math.max(victim.paralysed, 1)
      heroScore.call(this, victim)
    }
  }
  const left = data.left - 1
  const cells: number[] = []
  const beam = ballistica(boss.pos, target, BallisticaFlags.STOP_SOLID, { width: map.width, height: map.height, passable: map.passable, solid: map.solid })
  for (const cell of ballisticaSubPath(beam, 0, beam.dist)) cells.push(cell)
  for (const cell of neighbours9(map.width).map(offset => target + offset)) if (cell >= 0 && cell < map.terrain.length) cells.push(cell)
  ;(component as Mutable<typeof component>).data = { ...(component.data as any), cells, left, center: target }
  this.emit('buff', boss, null, { action: 'vault-env-lightning', cells }, boss.pos, null)
  return left <= 0
}


export function validateVaultEnvComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
  if (component.typeId !== VAULT_ENV_COMPONENT_ID || component.version !== 1) return false
  const d = component.data
  return Number.isSafeInteger(d.targetId) && ['fire-wall', 'frost-vortex', 'lightning'].includes(String(d.kind))
    && Array.isArray(d.cells) && d.cells.every(cell => Number.isSafeInteger(cell) && Number(cell) >= 0)
    && Number.isSafeInteger(d.direction) && Number.isSafeInteger(d.left) && Number.isSafeInteger(d.center)
    && Number.isSafeInteger(d.distance)
}
