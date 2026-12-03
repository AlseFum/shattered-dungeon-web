// @ts-nocheck
/**
 * `EarthGuardian` ally AI extracted from engine.ts.
 *
 * `ctx` is the owning Engine instance passed as an untyped facade; the body is a
 * mechanical move so the Engine class keeps shrinking.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { MobState, Mutable } from './contracts'
import { powerBuffTurnsImpl } from './cleric-allies'
import { as, type } from './wealth-loot'

export function earthGuardianTurn(ctx: any, guardian: Mutable<MobState>): void {
    const map = ctx.map()
    const fov = ctx.smokeBlockedFov(guardian.pos)
    guardian.fieldOfView = [...fov]
    const visibleEnemies = (): Mutable<MobState>[] => ctx.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === ctx.w.currentLevelId
      && mob.alignment === 'enemy' && mob.invisible <= 0 && fov[mob.pos] && mob.ai !== 'passive'
      && mob.ai !== 'sleeping' && mob.ai !== 'wandering')
    const nearest = (list: Mutable<MobState>[]): Mutable<MobState> | undefined => list.sort((a, b) => ctx.distance(a.pos, guardian.pos) - ctx.distance(b.pos, guardian.pos))[0]

    if (guardian.ai === 'hunting') {
      // `Mob.chooseEnemy`: keep a live enemy while hunting, otherwise pick one.
      let enemy = guardian.enemyId !== null
        ? ctx.w.mobs.find(mob => mob.id === guardian.enemyId && mob.active && mob.hp > 0)
        : undefined
      if (!enemy) enemy = nearest(visibleEnemies())
      guardian.enemyId = enemy ? enemy.id : null
      const inFov = !!enemy && !!fov[enemy.pos] && enemy.invisible <= 0
      guardian.enemySeen = inFov
      guardian.alerted = false
      if (enemy && inFov) {
        guardian.target = enemy.pos
        if (ctx.distance(guardian.pos, enemy.pos) <= 1) {
          ctx.attack(guardian, enemy)
          ctx.spend(guardian, ctx.dep.actionDelay(guardian, 'attack', ctx.w))
          return
        }
        if (!guardian.rooted) {
          const occupied = ctx.occupied(guardian.id)
          const step = ctx.dep.nextStep(map, guardian.pos, enemy.pos, occupied)
          if (step !== null && map.passable[step] && !occupied.includes(step)) {
            ctx.move(guardian, step)
            ctx.spend(guardian, ctx.dep.actionDelay(guardian, 'move', ctx.w))
            return
          }
        }
        ctx.spend(guardian, 1)
        return
      }
      if (enemy) {
        // Enemy remembered but not visible: keep moving to the last known cell.
        if (guardian.target !== null && !guardian.rooted) {
          const occupied = ctx.occupied(guardian.id)
          const step = ctx.dep.nextStep(map, guardian.pos, guardian.target, occupied)
          if (step !== null && map.passable[step] && !occupied.includes(step)) {
            ctx.move(guardian, step)
            ctx.spend(guardian, ctx.dep.actionDelay(guardian, 'move', ctx.w))
            return
          }
        }
        // `handleUnreachableTarget`: re-choose, then drop to WANDERING.
        guardian.ai = 'wandering'
        guardian.enemyId = null
        guardian.target = null
        ctx.spend(guardian, 1)
        return
      }
      // No enemy at all: Hunting falls back to WANDERING and spends the turn.
      guardian.ai = 'wandering'
      guardian.target = null
      ctx.spend(guardian, 1)
      return
    }

    // WANDERING: notice a visible enemy with the standard detection chance,
    // otherwise the custom Wandering collapses into RockArmor.
    const justAlerted = guardian.alerted
    guardian.alerted = false
    const enemy = nearest(visibleEnemies())
    if (!enemy) {
      const state = ctx.earthGuardianState(guardian)
      const wandLevel = Math.max(0, state.wandLevel)
      if (!ctx.rockArmorState()) ctx.writeRockArmor({ wandLevel: 0, armor: 0, powerOfManyTurns: 0 })
      const powerTurns = powerBuffTurnsImpl.call(ctx, guardian)
      ctx.addRockArmor(wandLevel, guardian.hp)
      if (powerTurns > 0) {
        const rock = ctx.rockArmorState()
        if (rock) ctx.writeRockArmor({ ...rock, powerOfManyTurns: powerTurns + 1 })
      }
      ctx.emit('buff', ctx.w.hero, guardian, { action: 'earth-guardian-return', hp: guardian.hp, wandLevel }, ctx.w.hero.pos, guardian.pos)
      guardian.hp = 0
      guardian.active = false
      ctx.w.scheduler.actorOrder = ctx.w.scheduler.actorOrder.filter(id => id !== guardian.id && !guardian.buffIds.includes(id))
      for (const buff of ctx.w.actors.filter(actor => guardian.buffIds.includes(actor.id))) buff.active = false
      guardian.buffIds = []
      // `Char.destroy` removes the actor from play but the port keeps dead mobs
      // in the level's mob list (identical to `die`); map.mobIds keeps the id.
      ctx.emit('death', guardian, null, { action: 'earth-guardian-return' }, guardian.pos, guardian.pos)
      return
    }
    const detection = Math.fround(1 / Math.fround(ctx.distance(guardian.pos, enemy.pos) / 2))
    if (justAlerted || ctx.random.Float() < detection) {
      guardian.ai = 'hunting'
      guardian.enemyId = enemy.id
      guardian.enemySeen = true
      guardian.target = enemy.pos
      guardian.alerted = true
      ctx.emit('buff', guardian, enemy, { action: 'notice' }, guardian.pos, enemy.pos)
      // `noticeEnemy` does not spend; act again immediately as Hunting.
      if (ctx.distance(guardian.pos, enemy.pos) <= 1) {
        ctx.attack(guardian, enemy)
        ctx.spend(guardian, ctx.dep.actionDelay(guardian, 'attack', ctx.w))
        return
      }
      if (!guardian.rooted) {
        const occupied = ctx.occupied(guardian.id)
        const step = ctx.dep.nextStep(map, guardian.pos, enemy.pos, occupied)
        if (step !== null && map.passable[step] && !occupied.includes(step)) {
          ctx.move(guardian, step)
          ctx.spend(guardian, ctx.dep.actionDelay(guardian, 'move', ctx.w))
          return
        }
      }
    }
    ctx.spend(guardian, 1)
  }