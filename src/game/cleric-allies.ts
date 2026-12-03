/**
 * Shared Cleric ally lookups: `PowerOfMany.getPoweredAlly` and the Stasis-held
 * ally. Kept out of the engine facade so ability, spell and buff modules can
 * agree on the same definition without a module cycle.
 */
import type { Engine } from './engine'
import type { Cell, Mutable, MobState } from './contracts'

export const POWER_BUFF_ID = 'buff:power-buff'

/** `PowerOfMany.getPoweredAlly`: the active char carrying `PowerBuff`. */
/** `target.buff(PowerBuff.class).cooldown()`; 0 when unpowered. */
export function powerBuffTurnsImpl(this: Engine, actor: { readonly id: number }): number {
  const buff = this.w.actors.find(entry => entry.active && entry.typeId === POWER_BUFF_ID
    && entry.components[0]?.data.targetId === actor.id)
  return buff ? Math.max(0, Number(buff.components[0]!.data.left)) : 0
}

export function poweredAllyImpl(this: Engine): Mutable<MobState> | undefined {
  const id = this.w.hero.poweredAllyId
  const direct = id === undefined
    ? undefined
    : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.id === id && this.hasBuff(mob, POWER_BUFF_ID))
  if (direct) return direct as Mutable<MobState>
  // A transfer (PrismaticImage/guardian) can move the buff without updating
  // the hero mirror; scan like upstream's `Actor.chars()`.
  return this.w.mobs.find(mob => mob.active && mob.hp > 0 && this.hasBuff(mob, POWER_BUFF_ID)) as Mutable<MobState> | undefined
}

/**
 * `DirectableAlly.directTocell`: out-of-FOV cells and non-hero/non-enemy
 * actors are treated as a defend order; the hero means follow, an enemy means
 * hunt. No charge or turn is spent (the armor ability returns immediately).
 */
export function directAllyToCellImpl(this: Engine, ally: Mutable<MobState>, cell: Cell): void {
  const actor = this.map().heroFov[cell] ? this.actorAt(cell) : undefined
  if (!this.map().heroFov[cell] || !actor || (actor.id !== this.w.hero.id && actor.alignment !== 'enemy')) {
    ally.defendingPos = cell
    ally.movingToDefendPos = true
    ally.enemyId = null
    if (ally.ai !== 'passive') ally.ai = 'wandering'
    return
  }
  if (actor.id === this.w.hero.id) {
    ally.defendingPos = -1
    ally.movingToDefendPos = false
    ally.enemyId = null
    if (ally.ai !== 'passive') ally.ai = 'wandering'
    return
  }
  if (actor.kind === 'mob' && actor.alignment === 'enemy') {
    ally.defendingPos = -1
    ally.movingToDefendPos = false
    ally.enemyId = actor.id
    ally.target = actor.pos
    if (ally.ai !== 'passive') ally.ai = 'hunting'
  }
}