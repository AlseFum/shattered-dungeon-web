/**
 * Gladiator combo/parry combat state — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type ActorState, type JsonObject, type CharState, type HeroState, type MobState, type ComponentState } from './contracts'
import { type ComboState, comboFromSave, type ComboTalents, readComboTalents, comboToSave, COMBO_ACT_PRIORITY, type ComboHitResult, comboLogMessage, type CombatAlignment, shouldBuildCombo, createComboState, comboOnHit, PARRY_TRACKER_DURATION, PARRY_TRACKER_PRIORITY, comboAddTime, type ComboMoveId, beginComboMove, comboTargetVerdict, comboAttackParameters, comboAfterAttack, lethalDefensePrimaryTrigger, clobberKnockback, throwCharPlan, type CrushAoeTarget, crushAoeHits, lethalDefenseAoeTrigger, applyLethalDefense } from './gladiator'
import { pointsInTalent } from './talents'
import { spendTime } from './scheduler'
import { thirteenLeafCloverHeroDamageIntRange } from './trinkets'
import { consumePhysicalEmpower, setPhysicalEmpower } from './physical-empower'
import { gooProfile } from './combat'
import { requireRule, RuleError } from './validation'
import { ballistica, BallisticaFlags, distanceMap } from './grid'
import { type AttackOutcome } from './engine-constants'
import { SURVIVAL_CODEC_IDS } from './survival'

/**
   * `Shocking.arc(attacker, defender, 2, ...)`: melee Shock Elemental arcs to
   * every other character reachable within 2 non-solid cells of the defender
   * and deals 40% of the hit damage (water range expansion is approximated by
   * the same radius for all).
   */
export function isMimicTargetImpl(this: Engine, target: { readonly typeId: string }): boolean {
    return target.typeId === 'mob:mimic' || target.typeId === 'mob:golden-mimic'
      || target.typeId === 'mob:ebony-mimic' || target.typeId === 'mob:crystal-mimic'
  }

export function comboActorImpl(this: Engine): Mutable<ActorState> | undefined {
    return this.w.actors.find(actor => actor.active && actor.typeId === 'buff:combo'
      && actor.components[0]?.data.targetId === this.w.hero.id)
  }

export function comboStateImpl(this: Engine): ComboState | null {
    const actor = this.comboActor()
    if (!actor) return null
    try { return comboFromSave(actor.components[0]!.data) } catch { return null }
  }

/** `Hero.pointsInTalent` for CLEAVE / ENHANCED_COMBO / LETHAL_DEFENSE. */
export function comboPointsImpl(this: Engine): ComboTalents {
    const talents = this.w.hero.talents
    return readComboTalents({
      cleave: pointsInTalent(talents, 'cleave'),
      enhancedCombo: pointsInTalent(talents, 'enhanced-combo'),
      lethalDefense: pointsInTalent(talents, 'lethal-defense'),
    })
  }

export function removeBuffActorImpl(this: Engine, actor: Mutable<ActorState>): void {
    actor.active = false
    const targetId = Number(actor.components[0]?.data.targetId)
    const target = [this.w.hero, ...this.w.mobs].find(entry => entry.id === targetId)
    if (target) target.buffIds = target.buffIds.filter(id => id !== actor.id)
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== actor.id)
    this.w.actors = this.w.actors.filter(entry => entry.id !== actor.id)
  }

/** Persist exactly Combo.storeInBundle's five fields behind the actor codec. */
export function writeComboImpl(this: Engine, state: ComboState | null): void {
    const hero = this.w.hero
    const existing = this.comboActor()
    if (state === null) {
      if (existing) this.removeBuffActor(existing)
      return
    }
    const data = { targetId: hero.id, ...comboToSave(state) } as Mutable<JsonObject>
    if (existing) {
      existing.components[0] = { typeId: 'engine:combo', version: 1, data }
      return
    }
    const id = this.w.scheduler.nextActorId++
    const actor: Mutable<ActorState> = {
      id, typeId: 'buff:combo', kind: 'buff', levelId: hero.levelId,
      time: this.w.scheduler.now, priority: COMBO_ACT_PRIORITY, active: true,
      components: [{ typeId: 'engine:combo', version: 1, data }],
    }
    this.w.actors.push(actor); hero.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
    this.emit('buff', hero, hero, { action: 'combo-attach', count: state.count }, hero.pos, hero.pos)
  }

export function emitComboHitImpl(this: Engine, target: Mutable<CharState>, result: ComboHitResult): void {
    const hero = this.w.hero
    this.emit('buff', hero, target, {
      action: 'combo', count: result.state.count, comboTime: result.state.comboTime,
      highestMove: result.highestMove, announce: result.announceCombo,
      validateMasteryCombo: result.validateMasteryCombo,
      killWindow: result.comboWindowExtendedByKill,
      message: comboLogMessage(result.state.count),
    }, hero.pos, target.pos)
  }

/**
   * `Hero.onAttackComplete` / `Hero.shoot`: only a successful Gladiator melee
   * or thrown hit on an enemy (or a still-NEUTRAL Mimic) accumulates combo.
   * A miss does nothing at all; it never clears the existing count.
   */
export function recordComboHitImpl(this: Engine, target: Mutable<CharState>, attackKind: 'melee' | 'thrown', targetAlignment: CombatAlignment, targetIsMimic: boolean): void {
    const hero = this.w.hero
    if (!shouldBuildCombo({ hit: true, subclass: hero.subclass, attackKind, targetAlignment, targetIsMimic })) return
    const state = this.comboState() ?? createComboState()
    const result = comboOnHit(state, { enemyAlive: target.active && target.hp > 0 }, this.comboPoints())
    this.writeCombo(result.state)
    const stats = this.stats() as { maxCombo?: number }
    stats.maxCombo = Math.max(stats.maxCombo ?? 0, result.state.count)
    this.emitComboHit(target, result)
  }

export function parryTrackerActorImpl(this: Engine): Mutable<ActorState> | undefined {
    return this.w.actors.find(actor => actor.active && actor.typeId === 'buff:parry-tracker'
      && actor.components[0]?.data.targetId === this.w.hero.id)
  }

/** `Combo.useMove(PARRY)`: one-tick ParryTracker at `HERO_PRIO + 1`. */
export function attachParryTrackerImpl(this: Engine): void {
    if (this.parryTrackerActor()) return
    const hero = this.w.hero
    const id = this.w.scheduler.nextActorId++
    const actor: Mutable<ActorState> = {
      id, typeId: 'buff:parry-tracker', kind: 'buff', levelId: hero.levelId,
      time: spendTime(this.w.scheduler.now, PARRY_TRACKER_DURATION),
      priority: PARRY_TRACKER_PRIORITY, active: true,
      components: [{ typeId: 'engine:parry-tracker', version: 1, data: { targetId: hero.id, parried: false } }],
    }
    this.w.actors.push(actor); hero.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
    this.emit('buff', hero, hero, { action: 'parry-attach' }, hero.pos, hero.pos)
  }

/** `Buff.affect(Hero, RiposteTracker)`: one attack at `VFX_PRIO`. */
export function isCharmedByImpl(this: Engine, targetId: number, charmerId: number): boolean {
    return this.w.actors.some(actor => actor.active && actor.typeId === 'buff:charm'
      && actor.components[0]?.data.targetId === targetId && actor.components[0]?.data.charmerId === charmerId)
  }

/** `Hero.canAttack`: adjacent, or inside the equipped weapon's reach/LOS. */
export function heroCanAttackImpl(this: Engine, enemy: Mutable<CharState> | null | undefined): boolean {
    const hero = this.w.hero
    if (!enemy || !enemy.active || enemy.hp <= 0 || enemy.id === hero.id || enemy.pos === hero.pos) return false
    if (![this.w.hero as CharState, ...this.w.mobs].some(actor => actor.id === enemy.id && actor.active && actor.hp > 0)) return false
    const distance = this.distance(hero.pos, enemy.pos)
    if (distance <= 1) return true
    const reach = this.weaponStats()?.reach ?? 1
    return distance <= reach && this.dep.lineOfSight(this.map(), hero.pos, enemy.pos)
  }

export function comboDecayFactorImpl(this: Engine): number {
    const hero = this.w.hero
    if ((hero.holdFastUntil ?? 0) <= this.w.scheduler.now) return 1
    const points = pointsInTalent(hero.talents, 'hold-fast')
    return points === 1 ? 0.5 : points === 2 ? 0.25 : points === 3 ? 0 : 1
  }

export function addComboTimeImpl(this: Engine, time: number): void {
    const state = this.comboState()
    if (state) this.writeCombo(comboAddTime(state, time))
  }

/** `Hero.drRoll`: Barkskin roll, armor roll, weapon roll, in that order. */
export function heroDrRollImpl(this: Engine): number {
    let dr = this.random.NormalIntRange(0, 0)
    const profile = this.dep.combatProfile(this.w.hero, this.w)
    for (const roll of profile.armorRolls) {
      dr += Math.max(0, this.random.NormalIntRange(roll.min, roll.max) - (roll.penalty ?? 0))
    }
    return dr
  }

/** `Hero.damageRoll` for CRUSH AOE, including heroDamageIntRange's Clover draw. */
export function heroDamageRollImpl(this: Engine): number {
    const profile = this.dep.combatProfile(this.w.hero, this.w)
    const clover = profile.cloverLevel !== undefined && profile.cloverLevel >= 0 ? profile.cloverLevel : -1
    let rolled: number
    if (profile.heroDamage && clover >= 0) {
      rolled = thirteenLeafCloverHeroDamageIntRange(this.random, profile.damageMin, profile.damageMax, clover)
    } else {
      if (profile.heroDamage) this.random.Float()
      rolled = this.random.NormalIntRange(profile.damageMin, profile.damageMax)
    }
    const excess = profile.excessStrength ?? 0
    if (excess > 0) {
      if (profile.heroDamage && clover >= 0) {
        rolled += thirteenLeafCloverHeroDamageIntRange(this.random, 0, excess, clover)
      } else {
        if (profile.heroDamage) this.random.Float()
        rolled += this.random.NormalIntRange(0, excess)
      }
    }
    // `Hero.damageRoll`: PhysicalEmpower adds its boost and spends one hit.
    rolled += this.consumePhysicalEmpowerHit()
    return rolled
  }

/** `PhysicalEmpower` consumption inside `Hero.damageRoll`. */
export function consumePhysicalEmpowerHitImpl(this: Engine): number {
    const hero = this.w.hero
    const boost = hero.physicalEmpowerBoost ?? 0
    const left = hero.physicalEmpowerLeft ?? 0
    if (boost <= 0 || left <= 0) return 0
    const consumed = consumePhysicalEmpower({ targetId: hero.id, dmgBoost: boost, left })
    if (consumed.detach) {
      delete (hero as Mutable<HeroState>).physicalEmpowerBoost
      delete (hero as Mutable<HeroState>).physicalEmpowerLeft
    } else (hero as Mutable<HeroState>).physicalEmpowerLeft = consumed.left
    return consumed.damage
  }

/** `Buff.affect(hero, PhysicalEmpower.class).set(dmg, hits)`. */
export function attachPhysicalEmpowerImpl(this: Engine, dmg: number, hits: number): void {
    const hero = this.w.hero
    const current = (hero.physicalEmpowerBoost ?? 0) > 0 && (hero.physicalEmpowerLeft ?? 0) > 0
      ? { targetId: hero.id, dmgBoost: hero.physicalEmpowerBoost!, left: hero.physicalEmpowerLeft! }
      : null
    const next = setPhysicalEmpower(current, hero.id, dmg, hits)
    ;(hero as Mutable<HeroState>).physicalEmpowerBoost = next.dmgBoost
    ;(hero as Mutable<HeroState>).physicalEmpowerLeft = next.left
    this.emit('buff', hero, null, { action: 'physical-empower', dmgBoost: next.dmgBoost, hits: next.left }, hero.pos, hero.pos)
  }

/** `Char.drRoll` for a CRUSH AOE target. */
export function drRollForImpl(this: Engine, target: Mutable<CharState>): number {
    let dr = this.random.NormalIntRange(0, 0)
    const profile = target.typeId === 'mob:goo'
      ? gooProfile(target as unknown as MobState)
      : this.dep.combatProfile(target, this.w)
    for (const roll of profile.armorRolls) {
      dr += Math.max(0, this.random.NormalIntRange(roll.min, roll.max) - (roll.penalty ?? 0))
    }
    return dr
  }

/**
   * `Combo.useMove` + the shared CellSelector listener. PARRY acts immediately;
   * every other move validates the target here and then runs `doAttack`.
   */
export function comboMoveCommandImpl(this: Engine, move: ComboMoveId, targetId?: number): void {
    const hero = this.w.hero
    const moves: readonly ComboMoveId[] = ['clobber', 'slam', 'parry', 'crush', 'fury']
    requireRule(moves.includes(move), 'invalid-command', 'Unknown combo move')
    requireRule(hero.subclass === 'gladiator', 'invalid-target', 'Only a Gladiator can use combo moves')
    const state = this.comboState()
    requireRule(state !== null, 'invalid-target', 'No active combo')
    const start = beginComboMove(state, move)
    if (start.kind === 'unavailable') {
      throw new RuleError('invalid-target', start.reason === 'already-used'
        ? 'This combo move was already used during the current combo'
        : 'The combo count does not meet this move\'s requirement')
    }
    if (start.kind === 'parry') {
      this.writeCombo(start.state)
      hero.invisible = 0 // Invisibility.dispel()
      this.attachParryTracker()
      this.spend(hero, start.spend)
      this.emit('buff', hero, null, { action: 'combo-parry', parryUsed: true, comboTime: start.state.comboTime }, hero.pos, hero.pos)
      return
    }
    requireRule(Number.isSafeInteger(targetId), 'invalid-target', 'A combo target is required')
    const enemy = this.w.mobs.find(mob => mob.id === targetId && mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId)
    requireRule(enemy && this.map().heroFov[enemy.pos], 'invalid-target', 'Combo target is not a visible enemy')
    const map = this.map()
    const view = {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: (cell: number) => this.occupied().includes(cell),
    }
    const shot = ballistica(hero.pos, enemy.pos, BallisticaFlags.PROJECTILE, view)
    const leapPos = shot.dist > 0 ? shot.path[shot.dist - 1]! : hero.pos
    const verdict = comboTargetVerdict(state, {
      targetPresent: true, targetIsSelf: enemy.id === hero.id,
      inFov: !!map.heroFov[enemy.pos],
      charmedByEnemy: this.isCharmedBy(hero.id, enemy.id),
      canAttack: this.heroCanAttack(enemy),
      distance: this.distance(hero.pos, enemy.pos),
      projectileReachesTarget: shot.collisionPos === enemy.pos,
      leapCellPassable: map.passable[leapPos] === true,
      leapCellAvoid: map.pit[leapPos] === true,
      heroFlying: hero.flying || (hero.levitating ?? 0) > 0,
      rooted: hero.rooted,
    }, this.comboPoints())
    if (verdict.kind === 'invalid') throw new RuleError('invalid-target', `Combo target rejected: ${verdict.reason}`)
    if (verdict.kind === 'leap') {
      const from = hero.pos
      this.move(hero, leapPos)
      this.refreshVision()
      this.emit('move', hero, enemy, { action: 'combo-leap', move, distance: verdict.range }, from, leapPos)
    }
    this.executeComboAttack(enemy, move, state)
  }

export function performComboAttackImpl(this: Engine, enemy: Mutable<MobState>, move: ComboMoveId, state: ComboState): AttackOutcome {
    const params = move === 'slam'
      ? comboAttackParameters(state, 'slam', { slamDrRoll: this.heroDrRoll() })
      : comboAttackParameters(state, move)
    return this.attack(this.w.hero, enemy, {
      damageMultiplier: params.damageMultiplier,
      damageBonus: params.damageBonus,
      infiniteAccuracy: params.infiniteAccuracy,
    }, undefined, move)
  }

/**
   * `Combo.doAttack`: one combo attack, its on-hit switch, the post-attack
   * state transition and Lethal Defense. Combo moves never take the normal
   * Hero.onAttackComplete increment (the marker suppresses it in `attack`).
   */
export function executeComboAttackImpl(this: Engine, enemy: Mutable<MobState>, move: ComboMoveId, state: ComboState): void {
    const hero = this.w.hero
    const outcome = this.performComboAttack(enemy, move, state)
    const post = comboAfterAttack(state, move, outcome, { talents: this.comboPoints() })
    if (post.comboHit) this.emitComboHit(enemy, post.comboHit)
    // The on-hit switch runs before the post-attack switch upstream.
    if (move === 'clobber') this.clobberOnHit(enemy, state, outcome)
    if (move === 'crush') this.crushAoe(state, enemy)
    this.writeCombo(post.state)
    const finalOutcome = move === 'clobber'
      ? { ...outcome, enemyAlive: enemy.active && enemy.hp > 0 }
      : outcome
    if (lethalDefensePrimaryTrigger(finalOutcome)) this.applyComboLethalDefense()
    if (post.spend === 'attack-delay') this.spend(hero, this.dep.actionDelay(hero, 'attack', this.w))
    if (move === 'fury' && post.repeatAttack) this.furyFollowups(enemy, state, post.furyHitsLeft)
  }

/**
   * CLOBBER's on-hit block (Combo.java L372-393). The knockback distance reads
   * the PRE-hit count; `hit(enemy)` and its post state were already applied by
   * `comboAfterAttack`, so this only resolves the throw and Vertigo.
   */
export function clobberOnHitImpl(this: Engine, enemy: Mutable<MobState>, stateBeforeHit: ComboState, outcome: AttackOutcome): void {
    if (!outcome.hit) return
    const hero = this.w.hero
    const map = this.map()
    const view = {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: (cell: number) => this.occupied().includes(cell),
    }
    const first = ballistica(hero.pos, enemy.pos, BallisticaFlags.STOP_TARGET, view)
    const trajectory = ballistica(first.collisionPos, first.path[first.path.length - 1]!, BallisticaFlags.PROJECTILE, view)
    const knockback = clobberKnockback(stateBeforeHit, {
      enemyAlive: outcome.enemyAlive,
      enemyFlying: enemy.flying,
      trajectory: { dist: trajectory.dist, pitAt: (index: number) => map.pit[trajectory.path[index]!] === true },
    }, this.comboPoints())
    if (knockback.vertigoTurns > 0) this.addBuff(enemy, 'vertigo', knockback.vertigoTurns)
    const properties = (this.dep.definitions.get(enemy.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
    const plan = throwCharPlan({
      dist: trajectory.dist,
      occupiedAt: (index: number) => this.occupied(enemy.id).includes(trajectory.path[index]!),
      openSpaceAt: (index: number) => {
        const cell = trajectory.path[index]
        return cell !== undefined && map.passable[cell] === true && map.solid[cell] === false && map.pit[cell] !== true
      },
    }, {
      power: knockback.distance,
      boss: properties.includes('BOSS'),
      rooted: enemy.rooted,
      immovable: properties.includes('IMMOVABLE'),
      large: properties.includes('LARGE'),
    })
    if (!plan.moved) return
    const from = enemy.pos
    const destination = trajectory.path[plan.distance]!
    this.move(enemy, destination)
    this.emit('move', enemy, hero, {
      action: 'clobber-knockback', move: 'clobber', distance: plan.distance,
      empowered: knockback.empowered, collided: plan.collided,
    }, from, destination)
    if (!enemy.flying && map.pit[destination]) {
      this.emit('buff', enemy, hero, { action: 'clobber-pit', move: 'clobber' }, destination, destination)
      this.die(enemy, { cause: 'chasm' })
    }
  }

/**
   * CRUSH's AOE (Combo.java L397-421). `Actor.chars()` order is the world's
   * deterministic `mobs` order; distance is PathFinder from the HERO with a
   * limit of 3 and `not(level.solid)` as the passable mask.
   */
export function crushAoeImpl(this: Engine, state: ComboState, primary: Mutable<MobState>): void {
    const hero = this.w.hero
    const map = this.map()
    const passable = map.solid.map(solid => !solid)
    const distances = distanceMap(map.width, map.height, hero.pos, passable, 3)
    const targets: CrushAoeTarget[] = this.w.mobs
      .filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId)
      .map(mob => {
        const value = distances[mob.pos]!
        return {
          id: String(mob.id),
          alignment: mob.alignment,
          distanceFromHero: value >= 0x7fffffff ? Infinity : value,
          vulnerable: this.hasBuff(mob, 'buff:vulnerable'),
          isDwarfKing: mob.typeId === 'mob:dwarf-king',
        }
      })
    const hits = crushAoeHits(state, String(primary.id), targets, {
      heroDamageRoll: () => this.heroDamageRoll(),
      targetDrRoll: (targetId: string) => {
        const target = this.w.mobs.find(mob => String(mob.id) === targetId)
        return target ? this.drRollFor(target) : 0
      },
    })
    for (const hit of hits) {
      const target = this.w.mobs.find(mob => String(mob.id) === hit.targetId)
      if (!target) continue
      this.emit('attack', hero, target, {
        hit: true, damage: hit.damage, crushAoe: true, comboMove: 'crush', attribution: hit.attribution,
        // `Combo.java:413`: `ch.sprite.bloodBurstA(target.sprite.center(), aoeHit)`
        // sprays away from the PRIMARY target, not from the hero.
        burstFrom: primary.pos,
      }, hero.pos, target.pos)
      this.damage(target, hit.damage, hit.attribution === 'combo-buff' ? null : hero, false, { skipVulnerable: true })
      if (lethalDefenseAoeTrigger(!(target.active && target.hp > 0))) this.applyComboLethalDefense()
    }
  }

/** FURY's recursive hits (`furyHitsLeft`), one full 0.6x attack each. */
export function furyFollowupsImpl(this: Engine, enemy: Mutable<MobState>, state: ComboState, hitsLeft: number): void {
    let remaining = hitsLeft
    let guard = 0
    while (remaining > 0 && guard++ < 100) {
      const outcome = this.performComboAttack(enemy, 'fury', state)
      const post = comboAfterAttack(null, 'fury', outcome, { furyHitsLeft: remaining })
      if (lethalDefensePrimaryTrigger(outcome)) this.applyComboLethalDefense()
      remaining = post.furyHitsLeft
      if (!post.repeatAttack) break
    }
  }

/** `BrokenSeal.WarriorShield.reduceCooldown(points/3f)`. */
export function applyComboLethalDefenseImpl(this: Engine): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'lethal-defense')
    if (points <= 0) return
    const actor = this.w.actors.find(entry => entry.active && entry.typeId === 'buff:warrior-shield')
    const current = actor ? Number(actor.components[0]!.data.cooldown ?? 0) : null
    const next = applyLethalDefense(current, { lethalDefense: points })
    if (next === null) return
    if (actor) {
      actor.components[0]!.data.cooldown = next
    } else {
      const id = this.w.scheduler.nextActorId++
      const component = {
        typeId: SURVIVAL_CODEC_IDS.warriorShield, version: 1,
        data: { targetId: hero.id, cooldown: next, turnsSinceEnemies: 0, initialShield: 0 },
      }
      this.w.actors.push({
        id, typeId: 'buff:warrior-shield', kind: 'buff', levelId: hero.levelId,
        time: this.w.scheduler.now, priority: -30, active: true,
        components: [component as unknown as Mutable<ComponentState>],
      })
      hero.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
      this.emit('buff', hero, hero, { action: 'warrior-shield-attach' }, hero.pos, hero.pos)
    }
    this.emit('buff', hero, null, { action: 'lethal-defense', cooldown: next, points }, hero.pos, hero.pos)
  }
