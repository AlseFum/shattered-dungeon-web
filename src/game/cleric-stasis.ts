/**
 * `Stasis` (Cleric tier-4 talent spell) ally storage.
 *
 * Upstream `Stasis.onCast` removes the powered ally from the acting world but
 * keeps the `Mob` instance on the hero's `StasisBuff`. The Web world keeps the
 * same dormant mob in `WorldState.mobs` with `active = false` and
 * `hero.stasisAllyId` as the equivalent of `StasisBuff.stasisAlly`; map,
 * scheduler and buff bookkeeping mirror `Actor.remove` / `GameScene.add`.
 *
 * Positive (`Buff.buffType.POSITIVE`) buffs survive, as do `revivePersists`
 * buffs. Every other buff is dropped, matching the upstream loop.
 */
import type { Engine } from './engine'
import type { ActorState, Cell, Mutable, MobState } from './contracts'
import { neighbours8 } from './grid'

export const STASIS_BUFF_TYPE_ID = 'buff:stasis'
export const STASIS_COMPONENT_ID = 'engine:stasis'

/** Upstream `Stasis.StasisBuff.icon()`: `BuffIndicator.MANY_POWER`. */
export const STASIS_ICON = 83

/** `30 + 30 * pointsInTalent(Talent.STASIS)`. */
export function stasisDuration(points: number): number {
  return 30 + 30 * points
}

/**
 * Generic positive buffs an ally can carry. The pinned `Buff.buffType.POSITIVE`
 * declarations are spread across many classes, so the engine stores this
 * allow-list instead of guessing polarity from a name. Unknown buffs are
 * dropped exactly like upstream NEUTRAL/NEGATIVE buffs.
 */
const POSITIVE_ALLY_BUFFS: ReadonlySet<string> = new Set([
  'buff:power-buff',
  'buff:barrier',
  'buff:life-link',
  'buff:life-link-spell',
  'buff:beaming-ray-boost',
  'buff:haste',
  'buff:healing',
  'buff:well-fed',
  'buff:foresight',
  'buff:artifact-recharge',
  'buff:magic-immune',
  'buff:adrenaline-surge',
  'buff:fire-imbue',
  'buff:frost-imbue',
  'buff:toxic-imbue',
  'buff:earthroot-armor',
  'buff:sungrass-health',
  'buff:challenge-arena',
])

/** `Buff.revivePersists` classes that can plausibly sit on an ally. */
const REVIVE_PERSISTS_BUFFS: ReadonlySet<string> = new Set([
  'buff:ally-buff',
  'buff:champion-enemy',
  'buff:ascension-challenge',
])

export function buffSurvivesStasis(typeId: string): boolean {
  return POSITIVE_ALLY_BUFFS.has(typeId) || REVIVE_PERSISTS_BUFFS.has(typeId)
}

/** `Stasis.getStasisAlly()`: the dormant mob held by the hero's buff. */
export function stasisAllyImpl(this: Engine): Mutable<MobState> | undefined {
  const id = this.w.hero.stasisAllyId
  if (id == null) return undefined
  return this.w.mobs.find(mob => mob.id === id && mob.hp > 0) as Mutable<MobState> | undefined
}

/** Buff actors currently attached to `target` (active or dormant). */
function attachedBuffActors(this: Engine, targetId: number): Mutable<ActorState>[] {
  return this.w.actors.filter(actor => actor.kind === 'buff'
    && actor.components[0]?.data.targetId === targetId) as Mutable<ActorState>[]
}

/**
 * `Stasis.onCast` ally branch: put `ally` into stasis, preserving only the
 * buffs upstream would keep. The caller has already validated the cast and
 * applied the tome charge effects.
 */
export function beginStasisImpl(this: Engine, ally: Mutable<MobState>, turns: number): void {
  const hero = this.w.hero
  const map = this.map()

  const preserved: Mutable<ActorState>[] = []
  for (const buff of attachedBuffActors.call(this, ally.id)) {
    if (buffSurvivesStasis(buff.typeId)) {
      preserved.push(buff)
      // Freeze the buff while its target is out of the actor list. The world
      // keeps every active actor in `scheduler.actorOrder`, so park it as
      // inactive; restore reactivates it and resets its timer
      // (`StasisBuff.act` -> `Actor.clearTime`).
      buff.active = false
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
    } else {
      buff.active = false
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
      this.w.actors = this.w.actors.filter(actor => actor.id !== buff.id)
      ally.buffIds = ally.buffIds.filter(id => id !== buff.id)
    }
  }

  ally.active = false
  ally.defendingPos = -1
  ally.movingToDefendPos = false
  ally.enemyId = null
  ally.time = this.w.scheduler.now
  map.mobIds = map.mobIds.filter(id => id !== ally.id)
  this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== ally.id)
  hero.stasisAllyId = ally.id

  this.attachClericBuff(hero, STASIS_BUFF_TYPE_ID, 'prolong', turns)
  const buffActor = this.w.actors.find(actor => actor.active && actor.typeId === STASIS_BUFF_TYPE_ID
    && actor.components[0]?.data.targetId === hero.id)
  if (buffActor) buffActor.components[0]!.data.stasisAllyId = ally.id
  // Keep the preserved buff ids on the mob for save round-tripping; they stay
  // in `actors` but out of the scheduler until the ally returns.
  for (const buff of preserved) {
    if (!ally.buffIds.includes(buff.id)) ally.buffIds.push(buff.id)
  }
  if (this.hasBuff(hero, 'buff:life-link')) {
    const link = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:life-link'
      && actor.components[0]?.data.targetId === hero.id)
    if (link && link.components[0]?.data.object === ally.id) this.removeBuffType(hero, 'buff:life-link')
  }
}

/** `GameScene.add` for a returning ally; `pos` is chosen by the caller. */
export function addRestoredStasisAllyImpl(this: Engine, ally: Mutable<MobState>, pos: Cell): void {
  const map = this.map()
  ally.pos = pos
  ally.active = true
  ally.time = this.w.scheduler.now
  if (!map.mobIds.includes(ally.id)) map.mobIds.push(ally.id)
  if (!this.w.scheduler.actorOrder.includes(ally.id)) this.w.scheduler.actorOrder.push(ally.id)

  for (const buff of attachedBuffActors.call(this, ally.id)) {
    // `Actor.clearTime()` sets the actor and all its buffs back to time 0.
    buff.active = true
    buff.time = this.w.scheduler.now
    if (!this.w.scheduler.actorOrder.includes(buff.id)) this.w.scheduler.actorOrder.push(buff.id)
  }

  if (this.hasBuff(ally, 'buff:life-link')) {
    const link = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:life-link'
      && actor.components[0]?.data.targetId === ally.id)
    if (link) {
      // `Buff.prolong(hero, LifeLink, cooldown).object = ally.id()`
      this.attachClericBuff(this.w.hero, 'buff:life-link', 'prolong', Number(link.components[0]?.data.left ?? 0), ally.id)
    }
  }
}

/** `StasisBuff.act`: choose a free neighbour of the hero and re-add the ally. */
export function restoreStasisAllyImpl(this: Engine): Mutable<MobState> | undefined {
  const hero = this.w.hero
  const ally = stasisAllyImpl.call(this)
  hero.stasisAllyId = null
  if (!ally || ally.hp <= 0) return undefined
  const map = this.map()
  const candidates: Cell[] = []
  for (const offset of neighbours8(map.width)) {
    const cell = hero.pos + offset
    if (!this.validCell(cell)) continue
    if (this.actorAt(cell)) continue
    if (map.passable[cell] || (this.charFlying(ally) && map.pit[cell])) candidates.push(cell)
  }
  // Upstream falls back to a random neighbour even if it is occupied or
  // impassable; only the normal path checks `Actor.findChar`/`passable`.
  const pos = candidates.length > 0
    ? candidates[this.random.Int(candidates.length)]!
    : hero.pos + (neighbours8(map.width)[this.random.Int(8)] ?? 0)
  addRestoredStasisAllyImpl.call(this, ally, pos)
  this.emit('move', ally, hero, { action: 'stasis-restore', teleport: true }, hero.pos, pos)
  return ally
}

/** `BeamingRay`'s stasis branch: teleport the dormant ally and detach the buff. */
export function beamingRestoreStasisAllyImpl(this: Engine, ally: Mutable<MobState>, pos: Cell): void {
  const hero = this.w.hero
  addRestoredStasisAllyImpl.call(this, ally, pos)
  hero.stasisAllyId = null
  this.removeBuffType(hero, STASIS_BUFF_TYPE_ID)
}

/** `StasisBuff.act()`: return the ally, then the FlavourBuff detaches. */
export function stasisBuffActImpl(this: Engine): void {
  restoreStasisAllyImpl.call(this)
  this.w.hero.stasisAllyId = null
}