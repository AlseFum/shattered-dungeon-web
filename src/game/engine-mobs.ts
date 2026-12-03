/**
 * Mob turn AI, swarm, eye/ripper/gnoll, amok/aggression — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { vaultBossTurnImpl } from './engine-vault'
import { beePreTurnImpl, dropPotImpl } from './honeypot'
import { piranhaLandCheckImpl } from './phantom-piranha'
import { type Mutable, type MobState, type MobAiState, type ComponentState, type ContentId, type CharState, type ItemState, type Cell, type ActorState, type MapState, SHAKE_GEOMANCER_DASH, SHAKE_GEOMANCER_ROCK } from './contracts'
import { isElementalMobType } from './elemental'
import type { ItemDefinition } from './content'
import { SWARM_SEEN_COMPONENT } from './engine'
import { crystalGuardianRecoveryTick } from './crystal-guardian'
import { detachPinCushionAtCell } from './engine-pin-cushion'
import { mobPathPassableImpl } from './engine-travel'
import { parseRoomSummaries } from './engine-explore'
import { thiefEscapeCell } from './respawn-cell'
import { spinnerWebCell, spinnerWebCells } from './spinner'
import { resistedBuffDuration } from './mob-resistances'
import { isPiranhaType } from './blob-immunity'
import { neighbours8, ballistica, BallisticaFlags, ballisticaSubPath, trueDistance, circle8, neighbours4, neighbours9, computeFov, distanceMap, UNREACHABLE, FOV_ROUNDING } from './grid'
import { growingChampionMultiplier, CHALLENGE_BITS, championEvasionAccuracyFactor, championExtraReach } from './challenges'
import { lockedFloorRemoveTime } from './survival'
import { terrainFlags, Terrain, TerrainFlag, discoverTerrain } from './terrain'
import { ascensionMobStatModifierFromWorld } from './engine-ascension'
import { DEGRADE_DURATION } from './degrade'
import { bruteRageSpend, bruteRageTick, isArmoredBruteType, isBruteType } from './brute-rage'
import { requireRule, clone } from './validation'
import { blastWaveOpenSpace } from './engine-geometry'
import { throwCharPlan } from './gladiator'
import { isShopkeeperType, isImpShopkeeperType, impShopkeeperGreetingCheck, shopkeeperState } from './engine-shop'
import { ROSE_GHOST_TYPE_ID } from './artifact-spellbook-rose'
import { POWER_BUFF_ID } from './cleric-allies'
import { WARD_MOB_ID, EARTH_GUARDIAN_MOB_ID, AGGRESSION_ACTOR_TYPE_ID, AGGRESSION_DURATION, AGGRESSION_COMPONENT_ID, SLEEP_IMMUNE_MOB_TYPE_IDS, CLAIRVOYANCE_DISTANCE } from './engine-constants'
import { DREAD_ACTOR_TYPE_ID, TERROR_ACTOR_TYPE_ID, TERROR_DURATION, readTerrorData, terrorComponent } from './exotic-scrolls'
import { silentStepsPreventsWake, pointsInTalent } from './talents'
import { NEGATIVE_MOB_BUFFS, leastStealthyHostile, type SleepingHostile } from './mob-sleep'
import { fleeStep } from './mob-flee'
import { type CombatProfile, rollMelee, gooAttackDecision } from './combat'
import { findGnollGuardSapper } from './content-mobs'
import { isStatueMob } from './armored-statue'
import { obfuscationStealthBoost, stealthInvestigatingDetectionChance, stealthSleepDetectionChance, stealthWanderDestination, stealthWanderDetectionChance } from './stealth-ai'
import { charGlyphLevelImpl, glyphProcChanceMultiplierImpl } from './engine-plants'

/**
 * `NPC.act` / `Sheep.act` / `SentryRoom.Sentry.act` / `VaultSentry.act` /
 * `VaultLaser.act` all call `Bestiary.setSeen(getClass())` when the actor is in
 * `Dungeon.level.heroFOV`. `Ward` and `WandOfLivingEarth.EarthGuardian` inherit
 * `NPC.act`, so their own turn also reveals them. `ImpShopkeeper` extends
 * `Shopkeeper` but is not a Bestiary class, so it is deliberately absent.
 */
const SIGHT_BESTIARY_MOB_IDS: ReadonlySet<string> = new Set([
  'mob:shopkeeper', 'mob:wandmaker', 'mob:blacksmith', 'mob:imp', 'mob:sad-ghost',
  'mob:sentry', 'mob:vault-sentry', 'mob:vault-laser', 'mob:ward', 'mob:rock-guardian',
  'mob:sheep', 'mob:rat-king', 'mob:lotus',
])

/** Emit one count-zero `setSeen` marker the first time a sighted NPC is in hero FOV. */
export function bestiarySeenOnSightImpl(this: Engine, mob: Mutable<MobState>): void {
  if (mob.bestiarySeen === true || !SIGHT_BESTIARY_MOB_IDS.has(mob.typeId)) return
  if (!this.map().heroFov[mob.pos]) return
  mob.bestiarySeen = true
  this.emit('buff', mob, this.w.hero, { action: 'bestiary-seen', typeId: mob.typeId, count: 0 }, mob.pos, mob.pos)
}

/** `Char.stealth()` for the hero: `Obfuscation.stealthBoost` with `glyphLevel`. */
export function heroStealthImpl(engine: Engine): number {
  const hero = engine.w.hero
  const level = charGlyphLevelImpl.call(engine, hero, 'obscurity', false)
  if (level === -1) return 0
  return obfuscationStealthBoost(level, glyphProcChanceMultiplierImpl.call(engine, hero))
}

/**
 * Shared stealth notice: sleeping/wandering switch to INVESTIGATING instead of
 * HUNTING, spend one tick, and reveal the mob through `CharAwareness` when the
 * hero cannot see it (`StealthGameplaySleeping.awaken` /
 * `StealthGameplayWandering.noticeEnemy`).
 */
function stealthNotice(engine: Engine, mob: Mutable<MobState>, hero: Mutable<CharState>): void {
  mob.ai = 'investigating'
  mob.enemySeen = true
  mob.alerted = false
  mob.investigatingTurns = 0
  mob.target = hero.pos
  engine.emit('buff', mob, hero, { action: 'notice' }, mob.pos, hero.pos)
  if (!engine.map().heroFov[mob.pos]) engine.affectCharAwareness(mob.id, 1)
  engine.spend(mob, 1)
}

export function mobTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    this.bestiarySeenOnSight(mob)
    if (mob.typeId === 'mob:prismatic-image') {
      // `PrismaticImage.act`: a dead image counts down its fade; healing before
      // the timer ends clears it and the image acts normally again.
      if (mob.prismaticDeathTimer !== undefined && mob.hp > 0) delete mob.prismaticDeathTimer
      else if (mob.prismaticDeathTimer !== undefined && mob.hp <= 0) {
        const left = mob.prismaticDeathTimer - 1
        if (left > 0) {
          mob.prismaticDeathTimer = left
          this.spend(mob, 1)
          this.emit('buff', mob, null, { action: 'prismatic-image-fade', turns: left }, mob.pos, mob.pos)
        } else {
          destroyPrismaticImageImpl.call(this, mob)
        }
        return
      }
    }
    if ((mob.levitationTurns ?? 0) > 0) {
      mob.levitationTurns = (mob.levitationTurns ?? 0) - 1
      if (mob.levitationTurns <= 0 && mob.levitationWasFlying === false) mob.flying = false
    }
    // `Invisibility` is a timed buff upstream; allied tramplers can receive it
    // through the Camouflage glyph, so mob turns must count it down too.
    if (mob.invisible > 0) mob.invisible--
    if (mob.typeId === 'mob:vault-ghoul' && (mob.ai === 'sleeping' || mob.ai === 'wandering')) {
      const ally = this.w.mobs.find(entry => entry.id !== mob.id && entry.active && entry.hp > 0 && entry.levelId === mob.levelId
        && entry.typeId === 'mob:vault-ghoul' && (entry.ai === 'investigating' || entry.ai === 'hunting') && this.distance(mob.pos, entry.pos) < 4)
      if (ally) {
        mob.ai = 'investigating'
        mob.target = ally.pos
        mob.enemyId = ally.enemyId
        mob.alerted = true
      }
    }
    if (mob.typeId === 'mob:crystal-spire') { this.crystalSpireTurn(mob); return }
    if (mob.typeId === 'mob:crystal-guardian' && mob.crystalGuardianRecovering) {
      // CrystalGuardian.act entirely overrides Mob.act: no FOV/AI/paralysis tick.
      // Upstream order: detach PinCushion, processSwarmIntel(false), throwItems(),
      // then heal by 5.
      detachPinCushionAtCell.call(this, mob, mob.pos, 'crystal-guardian-recovery-pin-cushion-drop')
      mob.components = mob.components.filter(c => c.typeId !== SWARM_SEEN_COMPONENT)
      this.throwCrystalActorItem(mob)
      const tick = crystalGuardianRecoveryTick({ hp: mob.hp, ht: mob.ht, recovering: true }, [])
      const oldHp = mob.hp
      mob.hp = tick.state.hp; mob.crystalGuardianRecovering = tick.state.recovering
      this.emit('heal', mob, mob, { action: 'crystal-guardian-recover', amount: mob.hp - oldHp, statusAmount: 5, endedRecovery: tick.endedRecovery }, mob.pos, mob.pos)
      this.spend(mob, 1)
      return
    }
    if (mob.typeId === 'mob:lotus') {
      // `Lotus.act`: NPC turn, then `if (--HP <= 0) destroy()`. Destroy skips
      // `die()`, so there is no XP, loot or death event.
      this.mobTurnWithSwarm(mob)
      if (!mob.active) return
      mob.hp -= 1
      if (mob.hp <= 0) {
        mob.hp = 0
        mob.active = false
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id)
        this.emit('buff', mob, null, { action: 'lotus-wither' }, mob.pos, mob.pos)
      }
      return
    }
    this.mobTurnWithSwarm(mob)
  }

/** `PrismaticImage.act` end of the five-tick fade: `destroy()` without `die()`. */
export function destroyPrismaticImageImpl(this: Engine, mob: Mutable<MobState>): void {
    mob.active = false
    delete mob.prismaticDeathTimer
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id)
    this.emit('buff', mob, null, { action: 'prismatic-image-destroy' }, mob.pos, mob.pos)
}

export function throwCrystalActorItemImpl(this: Engine, mob: Mutable<MobState>): void {
      const heap = this.map().heaps.find(h => h.cell === mob.pos && h.type === 'heap')
      if (heap?.itemIds.length) {
        const cells = neighbours8(this.map().width).map(n => mob.pos + n).filter(c => this.map().passable[c])
        if (cells.length) {
          const cell = cells[this.random.Int(cells.length)]!
          const id = heap.itemIds.shift()!
          const item = this.w.items.find(i => i.id === id)!
          item.location = { kind: 'heap', levelId: this.w.currentLevelId, cell }
          let destination = this.map().heaps.find(h => h.cell === cell)
          if (!destination) { destination = { cell, type: 'heap', seen: !!this.map().heroFov[cell], autoExplored: true, itemIds: [], components: [] }; this.map().heaps.push(destination) }
          destination.itemIds.unshift(id)
          this.map().heaps = this.map().heaps.filter(h => h.itemIds.length > 0)
          this.emit('item', mob, null, { action: 'guardian-throw-item', itemId: id }, mob.pos, cell)
        }
      }
  }

export function mobTurnWithSwarmImpl(this: Engine, mob: Mutable<MobState>): void {
    const stateBefore = mob.ai
    const paralysedBefore = mob.paralysed > 0
    if (this.isRipperDemonType(mob.typeId) && mob.ai === 'wandering') mob.ripperLeapPos = -1
    this.tickChampionMob(mob)
    this.mobTurnAction(mob)
    if (this.isRipperDemonType(mob.typeId)) {
      // RipperDemon.act checks paralysis AFTER super.act (including its decrement).
      if (mob.paralysed <= 0) mob.ripperLeapCooldown = (mob.ripperLeapCooldown ?? 0) - 1
      if (!(stateBefore === 'wandering' && mob.ai === 'hunting')) {
        const enemy = mob.enemyId === this.w.hero.id ? this.w.hero : this.w.mobs.find(actor => actor.id === mob.enemyId)
        mob.ripperLastEnemyPos = enemy?.pos ?? this.w.hero.pos
      }
    }
    if (mob.active && mob.hp > 0 && this.isYogFist(mob.typeId)) this.yogFistAfterTurn(mob)
    // `Mob.act`: the paralysed branch calls processSwarmIntel(false) before
    // spending its tick, so a stale fieldOfView must not trigger an alert.
    if (paralysedBefore) {
      mob.components = mob.components.filter(component => component.typeId !== SWARM_SEEN_COMPONENT)
      return
    }
    if (mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId) {
      this.processSwarmIntel(mob, stateBefore)
    }
  }

/**
   * `ChampionEnemy.Growing.act`: multiplier += 0.01f every 4 ticks. The port
   * ticks it at the start of each mob turn, so the float sequence is
   * 1.19, 1.20, ... exactly like `growingChampionMultiplier(acts)`.
   */
export function tickChampionMobImpl(this: Engine, mob: Mutable<MobState>): void {
    if (mob.championType !== 'growing') return
    const acts = (mob.championActs ?? 0) + 1
    mob.championActs = acts
    if (acts % 4 === 0) {
      mob.championMultiplier = Math.fround((mob.championMultiplier ?? growingChampionMultiplier(0)) + 0.01)
    }
  }

/**
   * `Mob.processSwarmIntel(enemyInFOV && state == curState)`: a HUNTING enemy
   * that can see the hero beckons nearby non-HUNTING enemies. `timeSeenAt`
   * starts at `now-1` (range 2) and grows by 2 per turn up to 12; losing sight
   * resets it immediately. The seen time is a per-mob component so it survives
   * save/load.
   */
export function processSwarmIntelImpl(this: Engine, mob: Mutable<MobState>, stateBefore: MobAiState): void {
    const hero = this.w.hero
    const enemyInFov = stateBefore === 'hunting' && mob.ai === 'hunting'
      && hero.active && hero.hp > 0 && hero.levelId === mob.levelId && hero.invisible <= 0
      && mob.fieldOfView[hero.pos] === true
    const alert = mob.alignment === 'enemy' && this.hasChallenge(CHALLENGE_BITS.SWARM_INTELLIGENCE)
      && enemyInFov && hero.alignment === 'ally'
    if (!alert) {
      if (mob.components.some(component => component.typeId === SWARM_SEEN_COMPONENT)) {
        mob.components = mob.components.filter(component => component.typeId !== SWARM_SEEN_COMPONENT)
      }
      return
    }
    const now = this.w.scheduler.now
    let component = mob.components.find(entry => entry.typeId === SWARM_SEEN_COMPONENT)
    if (!component || Number(component.data.seenAt) >= now) {
      const next: Mutable<ComponentState> = { typeId: SWARM_SEEN_COMPONENT, version: 1, data: { seenAt: now - 1 } }
      if (component) mob.components[mob.components.indexOf(component)] = next
      else mob.components.push(next)
      component = next
    }
    const range = Math.min(Math.max(2 * Math.trunc(Math.max(now - Number(component.data.seenAt), 0)), 0), 12)
    if (range <= 0) return
    for (const other of this.w.mobs) {
      if (!other.active || other.hp <= 0 || other.levelId !== this.w.currentLevelId) continue
      if (other.typeId === 'mob:crystal-guardian' && other.ai === 'sleeping') continue
      if (other.alignment !== 'enemy' || other.paralysed > 0 || other.ai === 'hunting') continue
      if (this.distance(mob.pos, other.pos) > range) continue
      const target = other as Mutable<MobState>
      target.alerted = true
      target.target = hero.pos
      if (target.ai !== 'fleeing') target.ai = 'wandering'
      this.emit('buff', other, hero, { action: 'swarm-alert', range, by: mob.typeId }, other.pos, hero.pos)
    }
    this.emit('buff', hero, mob, { action: 'swarm-intel', range }, hero.pos, mob.pos)
  }

export function isEyeTypeImpl(this: Engine, typeId: ContentId): boolean {
    return typeId === 'mob:eye' || typeId === 'mob:yog-eye'
  }

export function isRipperDemonTypeImpl(this: Engine, typeId: ContentId): boolean {
    return typeId === 'mob:ripper-demon' || typeId === 'mob:yog-ripper'
  }

export function eyePreTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    if (mob.eyeBeamCharged && mob.ai !== 'hunting') mob.eyeBeamCharged = false
    if ((mob.eyeBeamCooldown ?? 0) > 0) mob.eyeBeamCooldown = mob.eyeBeamCooldown! - 1
  }

/** Char.hit without melee's DR/damage draws; magic doubles the accuracy roll. */
export function eyeRipperHitImpl(this: Engine, attacker: Mutable<MobState>, defender: Mutable<CharState>, magic: boolean, accuracyMultiplier = 1): boolean {
    const attack = this.dep.combatProfile(attacker, this.w)
    const defense = this.dep.combatProfile(defender, this.w)
    if (defense.infiniteEvasion || defense.evasion >= 1_000_000) return false
    if (attack.infiniteAccuracy || attack.accuracy >= 1_000_000 || (attacker.invisible > 0 && attack.canSurpriseAttack !== false)) return true
    const factor = (actor: CharState, roll: number) => {
      if (this.hasBuff(actor, 'buff:bless')) roll = Math.fround(roll * 1.25)
      if (this.hasBuff(actor, 'buff:hex')) roll = Math.fround(roll * 0.8)
      if (this.hasBuff(actor, 'buff:daze')) roll = Math.fround(roll * 0.5)
      if (actor.kind === 'mob') {
        const mob = actor as MobState
        if (mob.championType) roll = Math.fround(roll * championEvasionAccuracyFactor(mob.championType, mob.championMultiplier))
      }
      return roll
    }
    const accuracy = Math.fround(factor(attacker, this.random.Float(attack.accuracy)) * (magic ? 2 : accuracyMultiplier))
    return accuracy >= factor(defender, this.random.Float(defense.evasion))
  }

export function eyeHuntImpl(this: Engine, mob: Mutable<MobState>, visible: boolean): void {
    const hero = this.w.hero
    const map = this.map()
    const cooldown = mob.eyeBeamCooldown ?? 0
    const aim = ballistica(mob.pos, hero.pos, BallisticaFlags.STOP_SOLID, this.ballisticaWorld())
    const reachesHero = ballisticaSubPath(aim, 1, aim.dist).includes(hero.pos)
    if (cooldown === 0 && visible && !this.charmedByHero(mob) && (this.distance(mob.pos, hero.pos) <= 1 || reachesHero)) mob.eyeBeamTarget = hero.pos
    if (cooldown === 0 && (mob.eyeBeamCharged || (visible && reachesHero && !this.charmedByHero(mob)))) {
      const target = mob.eyeBeamTarget ?? -1
      if (target >= 0 && target !== mob.pos) {
        const beam = ballistica(mob.pos, target, BallisticaFlags.STOP_SOLID, this.ballisticaWorld())
        const cells = ballisticaSubPath(beam, 1, beam.dist)
        if (mob.eyeBeamCharged) {
          this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
          mob.eyeBeamCharged = false
          mob.eyeBeamCooldown = this.random.IntRange(4, 6)
          mob.invisible = 0
          this.emit('terrain', mob, null, { action: 'eye-death-gaze', target, cells: [...cells] }, mob.pos, target)
          for (const cell of cells) {
            if ((terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.FLAMABLE) !== 0) this.destroyTerrain(cell, 'fire-destroy')
            const victim = this.charAtCell(cell)
            if (!victim) continue
            const hit = this.eyeRipperHit(mob, victim, true)
            const modifier = ascensionMobStatModifierFromWorld(this.w, mob)
            const damage = hit ? Math.round(Math.fround(this.random.NormalIntRange(30, 50) * modifier)) : 0
            this.emit('attack', mob, victim, { hit, damage, ranged: true, beam: true, deathGaze: true }, mob.pos, cell)
            if (hit) this.damage(victim, damage, mob, false, { sourceBuff: 'effect:death-gaze' })
          }
          mob.eyeBeamTarget = -1
          this.refreshVision()
          return
        }
        if (cells.includes(hero.pos)) {
          mob.eyeBeamCharged = true
          mob.target = hero.pos
          const delay = 2 * this.dep.actionDelay(mob, 'attack', this.w)
          this.emit('buff', mob, hero, { action: 'eye-beam-charge', target, cells: [...cells], delay }, mob.pos, target)
          this.spend(mob, delay)
          return
        }
      }
    }
    if (visible && !this.charmedByHero(mob) && this.distance(mob.pos, hero.pos) <= 1) {
      mob.target = hero.pos
      this.attack(mob, hero)
      this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
      return
    }
    this.eyeRipperChase(mob, visible)
  }

export function eyeRipperChaseImpl(this: Engine, mob: Mutable<MobState>, visible: boolean): void {
    if (visible) mob.target = this.w.hero.pos
    const step = mob.rooted || mob.target === null ? null : this.crystalGuardianNextStep(mob, mob.target)
    if (step !== null && this.mobTravel(mob, step)) this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
    else {
      this.spend(mob, 1)
      if (!visible) { mob.ai = 'wandering'; mob.target = null }
    }
  }

export function ripperDemonHuntImpl(this: Engine, mob: Mutable<MobState>, visible: boolean): void {
    const hero = this.w.hero
    const map = this.map()
    if ((mob.ripperLeapPos ?? -1) !== -1) {
      mob.ripperLeapCooldown = this.random.NormalIntRange(2, 4)
      if (mob.rooted) { mob.ripperLeapPos = -1; return }
      const shot = ballistica(mob.pos, mob.ripperLeapPos!, BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID, this.ballisticaWorld())
      const leapPos = shot.collisionPos
      const victim = this.charAtCell(leapPos)
      let endPos = leapPos
      if (victim) {
        const occupied = new Set(this.occupied())
        const bounce = (passableOnly: boolean) => {
          let best = -1
          for (const offset of neighbours8(map.width)) {
            const cell = leapPos + offset
            if (cell < 0 || cell >= map.terrain.length || occupied.has(cell) || (passableOnly ? !map.passable[cell] : map.solid[cell])) continue
            if (best === -1 || trueDistance(map.width, mob.pos, cell) < trueDistance(map.width, mob.pos, best)) best = cell
          }
          return best
        }
        endPos = bounce(true)
        if (endPos === -1) endPos = bounce(false)
        if (endPos === -1) { mob.ripperLeapPos = -1; return }
      }
      const from = mob.pos
      if (victim && victim.alignment !== mob.alignment) {
        const hit = this.eyeRipperHit(mob, victim, false, 1_000_000)
        // RipperDemon.damageRoll itself is unscaled (unlike Char.attack).
        const bleeding = hit ? Math.fround(0.75 * this.random.NormalIntRange(15, 25)) : 0
        if (hit) this.addBuff(victim, 'bleeding', bleeding)
        this.emit('attack', mob, victim, { hit, damage: 0, leap: true, bleeding }, from, leapPos)
      }
      mob.ripperLeapPos = -1
      // The upstream jump callback sets pos/occupyCell without Char.move or
      // spend(); the following scheduled act supplies the next delay.
      mob.previousPos = from
      mob.pos = endPos
      this.emit('move', mob, null, { action: 'ripper-leap', leapPos }, from, endPos)
      this.pressCell(endPos, false)
      return
    }
    mob.enemySeen = visible
    if (visible && !this.charmedByHero(mob) && this.distance(mob.pos, hero.pos) <= 1) {
      mob.target = hero.pos
      this.attack(mob, hero)
      this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
      return
    }
    if (visible) mob.target = hero.pos
    if ((mob.ripperLeapCooldown ?? 0) <= 0 && visible && !mob.rooted && this.distance(mob.pos, hero.pos) >= 3) {
      let target = hero.pos
      const last = mob.ripperLastEnemyPos ?? -1
      if (last !== hero.pos) {
        const offsets = circle8(map.width)
        let closest = 0
        for (let index = 1; index < offsets.length; index++) {
          if (trueDistance(map.width, last, hero.pos + offsets[index]!) < trueDistance(map.width, last, hero.pos + offsets[closest]!)) closest = index
        }
        target = hero.pos + offsets[(closest + 4) % 8]!
      }
      let shot = ballistica(mob.pos, target, BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID, this.ballisticaWorld())
      if (shot.collisionPos !== target && target !== hero.pos) {
        target = hero.pos
        shot = ballistica(mob.pos, target, BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID, this.ballisticaWorld())
      }
      if (shot.collisionPos === target) {
        mob.ripperLeapPos = target
        const attackDelay = this.dep.actionDelay(mob, 'attack', this.w)
        const delay = Math.max(attackDelay, Math.min(3 * attackDelay, Math.ceil(hero.time - this.w.scheduler.now)))
        this.emit('buff', mob, hero, { action: 'ripper-leap-warning', target, delay }, mob.pos, target)
        this.spend(mob, delay)
        return
      }
    }
    this.eyeRipperChase(mob, visible)
  }

export function gnollGeomancerSapperImpl(this: Engine, mob: MobState): Mutable<MobState> | undefined {
    return this.w.mobs.find(m => m.id === mob.gnollGeomancerSapperId && m.typeId === 'mob:gnoll-sapper' && m.hp > 0)
  }

export function interactGnollGeomancerImpl(this: Engine, mob: Mutable<MobState>): void {
    const hero = this.w.hero
    const pick = this.w.items.find(i => i.typeId === 'item:pickaxe' && (i.location.kind === 'inventory' || i.location.kind === 'equipped') && i.location.ownerId === hero.id)
    if (!pick) return
    const augment = pick.components.find(c => c.typeId === 'content:weapon')?.data.augment
    const factor = augment === 'speed' ? Math.fround(0.7) : augment === 'damage' ? Math.fround(1.5) : 1
    let dmg = Math.round(Math.fround(this.random.NormalIntRange(2 + pick.level, 15 + 3 * pick.level) * factor))
    let sleeping = mob.ai === 'sleeping'
    if (sleeping) dmg = Math.min(dmg, 15)
    dmg = Math.min(dmg, mob.gnollGeomancerRockArmor ?? 0)
    this.damage(mob, dmg, null, false, { sourceBuff: 'item:pickaxe' })
    mob.gnollGeomancerHits = (mob.gnollGeomancerHits ?? 0) + 1
    if (mob.gnollGeomancerHits === 3) {
      sleeping = false; this.spend(mob, 1); this.gnollGeomancerDash(mob)
      mob.ai = 'hunting'; mob.enemyId = hero.id
      for (const ally of this.w.mobs.filter(m => m.active && m.levelId === mob.levelId)) {
        if (ally.typeId === 'mob:gnoll-guard' || ally.typeId === 'mob:gnoll-sapper') {
          ally.ai = 'hunting'; ally.enemyId = hero.id
          if (ally.typeId === 'mob:gnoll-guard' && !this.gnollGuardSapper(ally)) ally.target = mob.pos
        }
      }
    }
    if (sleeping) { mob.ai = 'sleeping'; mob.alerted = false }
    hero.invisible = 0
    if (this.timeFreezeActive()) this.detachHourglassActive('attack')
    this.dispelCloakStealth()
    this.spend(hero, augment === 'speed' ? Math.fround(2 / 3) : augment === 'damage' ? Math.fround(5 / 3) : 1)
    this.emit('attack', hero, mob, { action: 'gnoll-geomancer-pickaxe', damage: dmg, hits: mob.gnollGeomancerHits }, hero.pos, mob.pos)
  }

export function gnollGeomancerDashImpl(this: Engine, mob: Mutable<MobState>): void {
    const map = this.map()
    // Java new int[3] defaults to zero; the first act normally initializes it.
    const spawns = mob.gnollGeomancerSapperSpawns
    requireRule(spawns !== undefined, 'unimplemented', 'Geomancer dash requires first-act sapper spawn capture')
    let closest = -1, alive = false
    const sapperAt = (pos: number) => this.w.mobs.find(m => m.active && m.levelId === mob.levelId && m.typeId === 'mob:gnoll-sapper' && (m.gnollSapperSpawnPos ?? m.pos) === pos)
    for (const pos of spawns) {
      if (pos === -1) continue
      const living = !!sapperAt(pos)
      if (closest === -1 || (living && !alive && this.distance(mob.pos, pos) <= 16) || trueDistance(map.width, mob.pos, pos) < trueDistance(map.width, mob.pos, closest)) { closest = pos; alive = living }
    }
    if (closest === -1) return
    let path = ballistica(mob.pos, closest, BallisticaFlags.STOP_TARGET, this.ballisticaWorld())
    let dash = path.dist > 12 ? path.path[12]! : closest
    if (this.charAtCell(dash) || this.trapTypeAt(dash) !== null) {
      const candidates = neighbours8(map.width).map(o => dash + o).filter(c => !this.charAtCell(c) && this.trapTypeAt(c) === null)
      if (candidates.length) dash = candidates[this.random.Int(candidates.length)]!
    }
    mob.gnollGeomancerSapperSpawns = spawns.map(p => p === closest ? -1 : p)
    path = ballistica(mob.pos, dash, BallisticaFlags.STOP_TARGET, this.ballisticaWorld())
    const cells = [...ballisticaSubPath(path, 0, path.dist)]
    const inside = (c: number) => c >= map.width && c < map.terrain.length - map.width && c % map.width !== 0 && c % map.width !== map.width - 1
    const spread = (current: number[]) => {
      const next: number[] = []
      for (const c of current) for (const o of neighbours4(map.width)) if (inside(c + o) && !next.includes(c + o) && !current.includes(c + o)) next.push(c + o)
      return next
    }
    for (let i = 0; i < 3; i++) cells.push(...spread(cells))
    const exterior = spread(cells), entrance = map.terrain.indexOf(Terrain.ENTRANCE)
    // Read flags from the pre-carve map as upstream defers buildFlagMaps.
    const solid = [...map.solid]
    for (const cell of cells) {
      if (map.terrain[cell] === Terrain.WALL_DECO) { this.dropBlacksmithItem(clone(this.dep.createItem('item:dark-gold', this.nextItemId(), { kind: 'heap', levelId: map.id, cell }, 1)) as Mutable<ItemState>, cell); this.setTerrain(cell, Terrain.EMPTY_DECO) }
      else if (solid[cell]) this.setTerrain(cell, this.random.Int(3) === 0 ? Terrain.MINE_BOULDER : Terrain.EMPTY_DECO)
      else if (map.terrain[cell] === Terrain.HIGH_GRASS || map.terrain[cell] === Terrain.FURROWED_GRASS) this.setTerrain(cell, Terrain.GRASS)
    }
    for (const cell of exterior) if (!solid[cell] && map.terrain[cell] !== Terrain.EMPTY_SP && !(entrance >= 0 && this.distance(cell, entrance) <= 1) && this.trapTypeAt(cell) === null && !this.charAtCell(cell) && !this.plantAtCell(cell)) this.setTerrain(cell, Terrain.MINE_BOULDER)
    if (solid[dash]) this.setTerrain(dash, Terrain.EMPTY_DECO)
    const old = mob.pos; mob.pos = dash; this.spend(mob, 1); mob.gnollGeomancerAbilityCooldown = 1
    this.emit('move', mob, null, { action: 'gnoll-geomancer-dash', cells, shake: SHAKE_GEOMANCER_DASH }, old, dash)
    if (alive) {
      const sapper = sapperAt(closest)
      if (sapper) {
        const guard = this.w.mobs.find(m => m.id === sapper.gnollSapperPartnerId)
        this.gnollSapperLosePartner(sapper); sapper.gnollSapperPartnerId = mob.id; mob.gnollGeomancerSapperId = sapper.id
        if (this.distance(sapper.pos, dash) > 3) {
          const candidates = neighbours8(map.width).map(o => dash + o).filter(c => !map.solid[c] && this.trapTypeAt(c) === null && !this.plantAtCell(c) && !this.charAtCell(c))
          if (candidates.length) {
            const cell = candidates.splice(this.random.Int(candidates.length), 1)[0]!
            sapper.pos = cell; sapper.previousPos = -1; sapper.gnollSapperSpawnPos = cell; this.pressCell(cell, false)
            if (guard?.typeId === 'mob:gnoll-guard' && candidates.length) { guard.pos = candidates[this.random.Int(candidates.length)]!; guard.previousPos = -1; this.pressCell(guard.pos, false) }
          }
        }
      }
    }
    this.refreshVision()
  }

/** `Mob.Sleeping.awaken(enemyInFOV)`; returns false when the mob stays asleep. */
function awakenSleepingMob(engine: Engine, mob: Mutable<MobState>, enemyInFov: boolean): boolean {
  if (enemyInFov) {
    // `CrystalGuardian.Sleeping.awaken`: do not wake for an unreachable enemy.
    if (mob.typeId === 'mob:crystal-guardian') {
      const distances = distanceMap(engine.map().width, engine.map().height, engine.w.hero.pos, engine.map().passable)
      if (distances[mob.pos] === UNREACHABLE) return false
    }
    mob.enemySeen = true
    mob.ai = 'hunting'
    mob.target = engine.w.hero.pos
    if (mob.goo) { engine.map().locked = true; engine.ensureLockedFloor() }
  } else {
    mob.ai = 'wandering'
    // Upstream calls `Dungeon.level.randomDestination(this)`, which for a
    // `RegularLevel` is the room-based override. The port keeps the base
    // `Level.randomDestination` draw (same passable-cell rejection loop); the
    // room-based wander destination is an existing global deviation.
    mob.target = engine.randomDestination(mob as unknown as Mutable<CharState>)
  }
  engine.emit('buff', mob, engine.w.hero, { action: 'notice' }, mob.pos, engine.w.hero.pos)
  engine.spend(mob, 1)
  return true
}

/**
 * `Mob.Sleeping.act` for mobs without the vault stealth AI. Negative buffs wake
 * the mob without a detection roll; otherwise the least stealthy visible
 * hostile is chosen and exactly one `Random.Float()` is drawn.
 */
function sleepingMobTurn(engine: Engine, mob: Mutable<MobState>, allowAwaken = true): void {
  const hero = engine.w.hero
  const visible = !!mob.fieldOfView[hero.pos] && hero.invisible === 0
  // `Piranha.Sleeping.act`: the fish only treats the enemy as in FOV when a
  // water path (up to viewDistance 8) reaches it.
  let enemyInFov = visible
  if (visible && isPiranhaType(mob.typeId)) {
    const map = engine.map()
    const reachable = distanceMap(map.width, map.height, hero.pos, map.water)[mob.pos]
    enemyInFov = reachable !== undefined && reachable !== UNREACHABLE && reachable <= 8
  }
  const negative = mob.buffIds.some(id => {
    const buff = engine.w.actors.find(actor => actor.id === id && actor.active)
    return buff !== undefined && NEGATIVE_MOB_BUFFS.has(buff.typeId)
  })
  if (negative && allowAwaken && awakenSleepingMob(engine, mob, enemyInFov)) return
  if (negative) { engine.spend(mob, 1); return }
  // `(enemy != null && enemy.invisible > 0)` also enters the candidate loop.
  if (enemyInFov || hero.invisible > 0) {
    const hostiles: SleepingHostile[] = [{
      id: hero.id, cell: hero.pos, alignment: hero.alignment, invisible: hero.invisible,
      flying: hero.flying, stealth: heroStealthImpl(engine), silentStepsPoints: pointsInTalent(hero.talents, 'silent-steps'),
    }]
    for (const ally of engine.w.mobs) {
      if (!ally.active || ally.hp <= 0 || ally.levelId !== mob.levelId || ally.alignment !== 'ally') continue
      hostiles.push({ id: ally.id, cell: ally.pos, alignment: ally.alignment, invisible: ally.invisible, flying: ally.flying, stealth: 0, silentStepsPoints: 0 })
    }
    const candidate = leastStealthyHostile(hostiles, {
      width: engine.map().width, from: mob.pos, fieldOfView: mob.fieldOfView, alignment: mob.alignment,
    })
    if (candidate !== null) {
      const roll = engine.random.Float()
      if (roll < candidate.chance) {
        // `GnollGeomancer.Sleeping.awaken` is a no-op, but the parent still
        // consumes the detection Float draw for RNG parity.
        if (allowAwaken && awakenSleepingMob(engine, mob, enemyInFov)) return
        // CrystalGuardian stays asleep when the seen enemy is unreachable.
        engine.spend(mob, 1)
        return
      }
    }
  }
  mob.enemySeen = false
  engine.spend(mob, 1)
}


/**
 * `Mob.chooseEnemy` for the generic melee AI, restricted to the cases the port
 * can act on generically: visible ALLY mobs plus the hero. Boss/unique mobs keep
 * their hero-only special branches (see the ally-target early return in
 * `mobTurn`); this helper only decides which character a generic hunter chases.
 *
 * Distance uses `Dungeon.findPassable`'s cell rules (flying/Amok AVOID, LARGE
 * open space) without the character block; upstream marks only *visible*
 * characters impassable, which is exactly the ally/hero visibility test here.
 * A surviving current enemy is kept unless the mob is WANDERING, matching
 * `chooseEnemy`'s `newEnemy` conditions.
 */
function chooseEnemyTargetImpl(
  this: Engine,
  mob: Mutable<MobState>,
  hero: Mutable<CharState>,
  forceReselect = false,
): { readonly enemy: Mutable<CharState>; readonly visible: boolean } {
  const fov = mob.fieldOfView
  const isVisible = (char: CharState) => !!fov[char.pos] && char.invisible === 0
  const allies = this.w.mobs
    .filter(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.alignment === 'ally' && isVisible(entry))
    .sort((left, right) => left.id - right.id)
  const current = mob.enemyId === hero.id ? hero : this.w.mobs.find(entry => entry.id === mob.enemyId && entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId) ?? null
  if (!forceReselect && mob.ai !== 'wandering' && current) return { enemy: current as Mutable<CharState>, visible: isVisible(current) }
  const heroVisible = isVisible(hero)
  const candidates: Mutable<CharState>[] = [...allies as Mutable<CharState>[], ...(heroVisible ? [hero] : [])]
  if (candidates.length === 0) return { enemy: current as Mutable<CharState> ?? hero, visible: isVisible(current ?? hero) }
  const map = this.map()
  const passable = mobPathPassableImpl.call(this, mob)
  const distances = distanceMap(map.width, map.height, mob.pos, passable)
  const width = map.width
  const offsets = neighbours8(width)
  const cellDistance = (cell: Cell): number => {
    const x = cell % width
    const y = Math.floor(cell / width)
    let best = Number.POSITIVE_INFINITY
    for (const offset of offsets) {
      const candidate = (x + (offset % width)) + (y + Math.floor(offset / width)) * width
      if (candidate < 0 || candidate >= distances.length) continue
      const value = distances[candidate]!
      if (value !== UNREACHABLE && value < best) best = value
    }
    return best
  }
  const reach = Math.max(1, mob.championType ? championExtraReach(mob.championType) : 0)
  const canAttack = (char: CharState): boolean => this.distance(mob.pos, char.pos) <= reach
  let closest: Mutable<CharState> | null = null
  let closestDistance = Number.POSITIVE_INFINITY
  for (const curr of candidates) {
    const currDistance = cellDistance(curr.pos)
    if (closest === null) {
      closest = curr
      closestDistance = currDistance
    } else if (canAttack(closest) && !canAttack(curr)) {
      continue
    } else if ((canAttack(curr) && !canAttack(closest)) || currDistance < closestDistance) {
      closest = curr
      closestDistance = currDistance
    } else if ((curr.id === hero.id && currDistance === closestDistance) || (canAttack(curr) && canAttack(closest))) {
      closest = curr
      closestDistance = currDistance
    }
  }
  return { enemy: closest ?? hero, visible: isVisible(closest ?? hero) }
}

/**
 * Generic melee chase/attack against an allied character. Special hero-only
 * branches (boss abilities, ranged zaps) are skipped while the chosen enemy is
 * an ally; the mob only closes distance and swings.
 */
function allyTargetHuntImpl(this: Engine, mob: Mutable<MobState>, target: Mutable<CharState>, targetVisible: boolean): void {
  if (targetVisible) mob.target = target.pos
  if (targetVisible && this.distance(mob.pos, target.pos) <= 1) {
    this.attack(mob, target)
    this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
    return
  }
  const step = mob.target === null ? null : this.crystalGuardianNextStep(mob, mob.target)
  if (step !== null && this.mobTravel(mob, step)) {
    this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
    return
  }
  this.spend(mob, 1)
  if (!targetVisible) { mob.ai = 'wandering'; mob.target = null }
}

/**
 * `DirectableAlly` turns shared by LightAlly, ShadowAlly and HawkAlly.
 * WANDERING moves toward the ordered defend cell (or the hero) at `1/speed`;
 * HUNTING attacks or follows the designated enemy. `attacksAutomatically`
 * false keeps the ally from switching to HUNTING on its own (HawkAlly).
 */
export function directableAllyTurnImpl(this: Engine, mob: Mutable<MobState>, attacksAutomatically = true, onSpend?: (cost: number) => void): void {
  const hero = this.w.hero
  const spend = (cost: number): void => { onSpend?.(cost); this.spend(mob, cost) }
  /**
   * `Mob.chooseEnemy()` for an intelligent ally (`Mob.java` L442-L508): a live
   * current enemy is kept even out of sight, otherwise the closest visible
   * hostile is chosen. Passive, sleeping and wandering mobs are never
   * candidates for an intelligent ally, and the path distance is measured to
   * their neighbouring cells because a visible character's own cell is
   * impassable (`Dungeon.findPassable`). `isInvulnerable()` has no port
   * equivalent for these mobs, so it is not filtered here.
   */
  const chooseEnemy = (current: Mutable<MobState> | undefined): Mutable<MobState> | undefined => {
    if (current) return current
    const candidates = this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId
      && entry.alignment === 'enemy' && entry.invisible <= 0 && mob.fieldOfView[entry.pos] === true
      && entry.ai !== 'passive' && entry.ai !== 'sleeping' && entry.ai !== 'wandering') as Mutable<MobState>[]
    if (candidates.length === 0) return undefined
    const map = this.map()
    const distances = distanceMap(map.width, map.height, mob.pos, mobPathPassableImpl.call(this, mob))
    const offsets = neighbours8(map.width)
    const cellDistance = (cell: Cell): number => {
      const x = cell % map.width
      const y = Math.floor(cell / map.width)
      let best = Number.POSITIVE_INFINITY
      for (const offset of offsets) {
        const candidate = (x + (offset % map.width)) + (y + Math.floor(offset / map.width)) * map.width
        if (candidate < 0 || candidate >= distances.length) continue
        const value = distances[candidate]!
        if (value !== UNREACHABLE && value < best) best = value
      }
      return best
    }
    const reach = Math.max(1, mob.championType ? championExtraReach(mob.championType) : 0)
    const canAttack = (entry: MobState): boolean => this.distance(mob.pos, entry.pos) <= reach
    let closest: Mutable<MobState> | undefined
    let closestDistance = Number.POSITIVE_INFINITY
    for (const candidate of candidates) {
      const candidateDistance = cellDistance(candidate.pos)
      if (closest === undefined) {
        closest = candidate
        closestDistance = candidateDistance
      } else if (canAttack(closest) && !canAttack(candidate)) {
        continue
      } else if ((canAttack(candidate) && !canAttack(closest)) || candidateDistance < closestDistance) {
        closest = candidate
        closestDistance = candidateDistance
      }
    }
    return closest
  }
  const moveToward = (destination: number): boolean => {
    mob.target = destination
    const step = this.crystalGuardianNextStep(mob, destination)
    if (step !== null && this.mobTravel(mob, step)) {
      spend(this.dep.actionDelay(mob, 'move', this.w))
      return true
    }
    return false
  }
  /**
   * `Mob.Hunting.act`, reached after `Mob.act` has chosen `enemy`. `enemyInFov`
   * is upstream's `enemyInFOV` argument: `handleUnreachableTarget` reuses the
   * value from the outer call when it retries with a different enemy.
   */
  const hunt = (enemy: Mutable<MobState> | undefined, enemyInFov: boolean, recursing: boolean): void => {
    // `DirectableAlly.Hunting`: back off to the defend cell once it is visible
    // and the enemy is no longer adjacent. Upstream returns before `super.act`,
    // so `enemySeen` and the action cost are left untouched on this path.
    const defending = mob.defendingPos ?? -1
    if (enemyInFov && enemy && defending !== -1 && this.map().heroFov[defending] && this.distance(mob.pos, enemy.pos) > 1) {
      mob.target = defending
      mob.ai = 'wandering'
      return
    }
    // `Mob.Hunting.act` starts with `enemySeen = enemyInFOV`.
    mob.enemySeen = enemyInFov
    if (enemyInFov && enemy) {
      mob.target = enemy.pos
      if (this.distance(mob.pos, enemy.pos) <= 1) {
        this.attack(mob, enemy)
        spend(this.dep.actionDelay(mob, 'attack', this.w))
        return
      }
    } else if (enemy === undefined) {
      // `Mob.Hunting.act`: with no enemy left, lose it and fall back to
      // WANDERING with a fresh random destination drawn before the spend.
      mob.target = this.randomDestination(mob)
      mob.ai = 'wandering'
      spend(1)
      return
    }
    if (mob.target !== null && moveToward(mob.target)) return
    // `Mob.handleUnreachableTarget`: reselect once and retry when that picks a
    // different enemy; otherwise spend a tick and give up an out-of-sight chase
    // (the random destination is drawn after the spend here).
    if (!recursing) {
      const reselected = chooseEnemy(undefined)
      if (reselected !== undefined && reselected !== enemy) {
        mob.enemyId = reselected.id
        hunt(reselected, enemyInFov, true)
        return
      }
      mob.enemyId = reselected?.id ?? null
    }
    spend(1)
    if (!enemyInFov) {
      mob.target = this.randomDestination(mob)
      mob.ai = 'wandering'
    }
  }
  if (mob.ai === 'hunting') {
    const previous = mob.enemyId !== null
      ? this.w.mobs.find(entry => entry.id === mob.enemyId && entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId) as Mutable<MobState> | undefined
      : undefined
    // `Mob.act` runs `enemy = chooseEnemy()` before the state's turn; a dead or
    // removed enemy is replaced, a living one is kept even out of sight.
    const enemy = chooseEnemy(previous)
    mob.enemyId = enemy?.id ?? null
    hunt(enemy, enemy !== undefined && enemy.invisible <= 0 && mob.fieldOfView[enemy.pos] === true, false)
    return
  }
  // `DirectableAlly.Wandering`: while walking to a newly ordered defend cell
  // the ally ignores enemies, even attackable ones.
  if (mob.movingToDefendPos) {
    // `Wandering.continueWandering()` clears `enemySeen` on every turn that
    // does not notice an enemy, including walks to a newly ordered cell.
    mob.enemySeen = false
    const destination = mob.defendingPos ?? mob.pos
    if (moveToward(destination)) {
      if (mob.pos === destination) mob.movingToDefendPos = false
      return
    }
    mob.defendingPos = mob.pos
    mob.movingToDefendPos = false
    spend(1)
    return
  }
  const enemy = attacksAutomatically ? chooseEnemy(undefined) : undefined
  const defending = mob.defendingPos ?? -1
  if (enemy && (defending === -1 || !this.map().heroFov[defending] || this.distance(mob.pos, enemy.pos) <= 1)) {
    mob.enemySeen = true
    mob.alerted = true
    mob.ai = 'hunting'
    mob.enemyId = enemy.id
    mob.target = enemy.pos
    this.emit('buff', mob, enemy, { action: 'notice' }, mob.pos, enemy.pos)
    // `DirectableAlly.Wandering.act` flips to HUNTING without spending; the
    // hunting branch then acts immediately on the same tick.
    return
  }
  mob.enemySeen = false
  const destination = defending !== -1 ? defending : hero.pos
  if (moveToward(destination)) {
    if (mob.pos === defending) mob.movingToDefendPos = false
    return
  }
  if (mob.movingToDefendPos) {
    mob.defendingPos = mob.pos
    mob.movingToDefendPos = false
  }
  spend(1)
}

/** `PowerOfMany.LightAlly.act`: dies as soon as its `PowerBuff` is gone. */
export function lightAllyTurnImpl(this: Engine, mob: Mutable<MobState>): void {
  if (!this.hasBuff(mob, POWER_BUFF_ID)) { this.die(mob); return }
  // `Char.act`, reached through `Mob.act`, refreshes the ally's field of view
  // (viewDistance 8) before the AI state acts.
  mob.fieldOfView = [...this.smokeBlockedFov(mob.pos)]
  directableAllyTurnImpl.call(this, mob)
}

/** `ShadowClone.ShadowAlly.act`: an ordinary automatic `DirectableAlly`. */
export function shadowAllyTurnImpl(this: Engine, mob: Mutable<MobState>): void {
  mob.fieldOfView = [...this.smokeBlockedFov(mob.pos)]
  directableAllyTurnImpl.call(this, mob)
}

/**
 * `SpiritHawk.HawkAlly.act`: refresh view distance, spend scheduler time from
 * the fixed 100-unit lifetime, and only attack when directed. It dies when the
 * lifetime is exhausted at the start of a later turn, matching upstream.
 */
export function hawkAllyTurnImpl(this: Engine, mob: Mutable<MobState>): void {
  if ((mob.hawkTimeRemaining ?? 100) <= 0) { this.die(mob); return }
  const hero = this.w.hero
  const view = 6 + pointsInTalent(hero.talents, 'eagle-eye')
  mob.hawkView = view
  const map = this.map()
  mob.fieldOfView = [...computeFov(map.width, map.height, mob.pos % map.width, Math.floor(mob.pos / map.width), map.solid, view)]
  if (this.hasBuff(mob, 'buff:blindness')) mob.fieldOfView = mob.fieldOfView.map((_, cell) => this.distance(mob.pos, cell) <= 1)
  // `HawkAlly.spend` subtracts the pre-`Char.spend` cost, so Slow/Chill/Speed
  // do not change the lifetime drain; only the base action delay does.
  let spent = 0
  directableAllyTurnImpl.call(this, mob, false, cost => { spent += cost })
  mob.hawkTimeRemaining = (mob.hawkTimeRemaining ?? 100) - spent
}

export function gnollGeomancerTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    // `GnollGeomancer.Sleeping.awaken` is a no-op: sight never wakes it.
    if (mob.ai === 'sleeping') { sleepingMobTurn(this, mob, false); return }
    if (mob.ai === 'passive') { this.spend(mob, 1); return }
    const enemy = this.w.hero, map = this.map()
    if (!mob.fieldOfView[enemy.pos] || enemy.invisible > 0) { this.spend(mob, 1); return }
    mob.enemySeen = true
    requireRule(mob.gnollGeomancerAbilityCooldown !== undefined, 'unimplemented', 'Geomancer requires constructor cooldown')
    const sapper = this.gnollGeomancerSapper(mob)
    if ((this.distance(mob.pos, enemy.pos) > 2 || sapper) && (mob.gnollGeomancerRockArmor ?? 0) > 0 && enemy.paralysed === 0) mob.gnollGeomancerAbilityCooldown--
    if (sapper) { sapper.enemyId = enemy.id; sapper.ai = 'hunting' }
    if (mob.gnollGeomancerAbilityCooldown-- > 0) { this.spend(mob, 1); return }
    const bracket = Math.min(2, Math.trunc(mob.hp / Math.trunc(mob.ht / 3)))
    const reserved = new Set(this.w.mobs.filter(m => m.active && m.levelId === mob.levelId).flatMap(m => [m.gnollSapperThrowingRockFromPos ?? -1, ...(m.gnollGeomancerThrowingRocksFromPos ?? [])]))
    const aim = () => {
      let rock = -1
      for (let cell = 0; cell < map.terrain.length; cell++) if (mob.fieldOfView[cell] && map.terrain[cell] === Terrain.MINE_BOULDER && !reserved.has(cell) && ballistica(cell, enemy.pos, BallisticaFlags.PROJECTILE, this.ballisticaWorld()).collisionPos === enemy.pos && (rock === -1 || trueDistance(map.width, cell, enemy.pos) < trueDistance(map.width, rock, enemy.pos))) rock = cell
      return rock
    }
    let rock = aim()
    const barricade = neighbours8(map.width).some(o => map.terrain[enemy.pos + o] === Terrain.BARRICADE || map.terrain[enemy.pos + o] === Terrain.ENTRANCE)
    const delay = Math.max(1, Math.min(3, Math.ceil(enemy.time - this.w.scheduler.now)))
    if (rock !== -1 && (barricade || mob.gnollGeomancerLastAbilityWasRockfall || this.random.Int(2) === 0)) {
      mob.gnollGeomancerLastAbilityWasRockfall = false
      mob.gnollGeomancerThrowingRocksFromPos = [-1, -1, -1]; mob.gnollGeomancerThrowingRockToPos = enemy.pos
      for (let i = 0; i < 3 - bracket && rock !== -1; i++) {
        mob.gnollGeomancerThrowingRocksFromPos[i] = rock; reserved.add(rock)
        const warn = ballistica(rock, enemy.pos, BallisticaFlags.STOP_SOLID, this.ballisticaWorld())
        this.emit('buff', mob, enemy, { action: 'gnoll-rock-throw-warning', cells: ballisticaSubPath(warn, 0, warn.dist), delay, from: rock, to: enemy.pos }, rock, enemy.pos)
        rock = aim()
      }
    } else {
      let safe: number
      do { safe = enemy.pos + neighbours8(map.width)[this.random.Int(8)]! } while (safe === mob.pos || (map.solid[safe] && this.random.Int(5) !== 0) || (this.trapTypeAt(safe) !== null && this.random.Int(5) !== 0))
      const cells: number[] = [], range = 6 - 2 * bracket
      for (let y = -range; y <= range; y++) for (let x = -range; x <= range; x++) {
        const cell = enemy.pos + y * map.width + x
        if (cell < map.width || cell >= map.terrain.length - map.width || cell % map.width === 0 || cell % map.width === map.width - 1) continue
        if (neighbours9(map.width).some(o => map.terrain[cell + o] === Terrain.BARRICADE || map.terrain[cell + o] === Terrain.ENTRANCE)) continue
        const ch = this.charAtCell(cell)
        if (!map.solid[cell] && cell !== safe && ch?.typeId !== 'mob:gnoll-geomancer' && ch?.typeId !== 'mob:gnoll-sapper' && this.random.Int(1 + Math.trunc(this.distance(enemy.pos, cell) / 2)) === 0) cells.push(cell)
      }
      const id = this.w.scheduler.nextActorId++
      this.w.actors.push({ id, typeId: 'buff:gnoll-rockfall', kind: 'buff', levelId: mob.levelId, time: this.w.scheduler.now + delay, priority: -30, active: true, components: [{ typeId: 'engine:gnoll-rockfall', version: 1, data: { targetId: mob.id, cells } }] })
      mob.buffIds.push(id); this.w.scheduler.actorOrder.push(id); mob.gnollGeomancerLastAbilityWasRockfall = true
      this.emit('buff', mob, enemy, { action: 'gnoll-rockfall-warning', cells, delay }, mob.pos, enemy.pos)
    }
    this.emit('buff', mob, enemy, { action: 'interrupt' })
    mob.gnollGeomancerAbilityCooldown = this.random.NormalIntRange(3, 5); this.spend(mob, delay)
  }

/** GnollSapper.linkPartner/losePartner: never infer links from proximity. */
export function gnollSapperLosePartnerImpl(this: Engine, sapper: Mutable<MobState>): void {
    const partner = this.w.mobs.find(actor => actor.id === sapper.gnollSapperPartnerId && actor.active)
    if (partner?.typeId === 'mob:gnoll-geomancer') partner.gnollGeomancerSapperId = null
    if (partner?.typeId === 'mob:gnoll-guard') {
      partner.gnollGuardSapperId = null
      this.emit('buff', sapper, partner, { action: 'gnoll-guard-lose-armor' })
    }
    sapper.gnollSapperPartnerId = null
  }

export function gnollSapperHuntImpl(this: Engine, mob: Mutable<MobState>, enemy: Mutable<CharState>, visible: boolean): void {
    const map = this.map()
    if (!visible) {
      if (mob.target !== null && this.distance(mob.gnollSapperSpawnPos ?? mob.pos, mob.target) > 3) mob.target = mob.pos
      this.eyeRipperChase(mob, false)
      if (mob.ai === 'wandering') mob.target = mob.gnollSapperSpawnPos ?? mob.pos
      return
    }
    mob.enemySeen = true
    let partner = this.w.mobs.find(actor => actor.id === mob.gnollSapperPartnerId && actor.active)
    if (partner && partner.alignment !== mob.alignment) { this.gnollSapperLosePartner(mob); partner = undefined }
    if (partner && this.distance(mob.pos, enemy.pos) <= 3) {
      if (partner.ai === 'sleeping') this.emit('buff', partner, enemy, { action: 'notice' })
      if (enemy.id !== partner.id) { partner.target = enemy.pos; partner.enemyId = enemy.id; if (partner.ai !== 'passive') partner.ai = 'hunting' }
    }
    const cooldown = mob.gnollSapperAbilityCooldown ?? 0
    mob.gnollSapperAbilityCooldown = cooldown - 1
    if (cooldown <= 0) {
      const reserved = new Set(this.w.mobs.filter(actor => actor.active && actor.levelId === mob.levelId).flatMap(actor => [actor.gnollSapperThrowingRockFromPos ?? -1, ...(actor.gnollGeomancerThrowingRocksFromPos ?? [])]))
      let rock = -1
      for (let cell = 0; cell < map.terrain.length; cell++) {
        if (!mob.fieldOfView[cell] || map.terrain[cell] !== Terrain.MINE_BOULDER || reserved.has(cell)) continue
        if (ballistica(cell, enemy.pos, BallisticaFlags.PROJECTILE, this.ballisticaWorld()).collisionPos !== enemy.pos) continue
        if (rock === -1 || trueDistance(map.width, cell, enemy.pos) < trueDistance(map.width, rock, enemy.pos)) rock = cell
      }
      const delay = Math.max(1, Math.min(3, Math.ceil(enemy.time - this.w.scheduler.now)))
      const barricade = neighbours8(map.width).some(offset => map.terrain[enemy.pos + offset] === Terrain.BARRICADE || map.terrain[enemy.pos + offset] === Terrain.ENTRANCE)
      if (rock !== -1 && (barricade || mob.gnollSapperLastAbilityWasRockfall || this.random.Int(2) === 0)) {
        mob.gnollSapperLastAbilityWasRockfall = false
        mob.gnollSapperThrowingRockFromPos = rock
        mob.gnollSapperThrowingRockToPos = enemy.pos
        const warn = ballistica(rock, enemy.pos, BallisticaFlags.STOP_SOLID, this.ballisticaWorld())
        this.emit('buff', mob, enemy, { action: 'gnoll-rock-throw-warning', cells: ballisticaSubPath(warn, 0, warn.dist), delay, from: rock, to: enemy.pos }, rock, enemy.pos)
      } else {
        let safe: number
        do { safe = enemy.pos + neighbours8(map.width)[this.random.Int(8)]! }
        while (safe === mob.pos || (map.solid[safe] && this.random.Int(5) !== 0) || (this.trapTypeAt(safe) !== null && this.random.Int(5) !== 0))
        const cells: number[] = []
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
          const cell = enemy.pos + y * map.width + x
          if (!this.validCell(cell) || cell < map.width || cell >= map.terrain.length - map.width || cell % map.width === 0 || cell % map.width === map.width - 1) continue
          if (neighbours9(map.width).some(offset => map.terrain[cell + offset] === Terrain.BARRICADE || map.terrain[cell + offset] === Terrain.ENTRANCE)) continue
          if (!map.solid[cell] && cell !== safe && this.charAtCell(cell)?.typeId !== 'mob:gnoll-geomancer' && this.random.Int(1 + Math.trunc(this.distance(enemy.pos, cell) / 2)) === 0) cells.push(cell)
        }
        const id = this.w.scheduler.nextActorId++
        this.w.actors.push({ id, typeId: 'buff:gnoll-rockfall', kind: 'buff', levelId: mob.levelId, time: this.w.scheduler.now + delay, priority: -30, active: true, components: [{ typeId: 'engine:gnoll-rockfall', version: 1, data: { targetId: mob.id, cells } }] })
        mob.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
        mob.gnollSapperLastAbilityWasRockfall = true
        this.emit('buff', mob, enemy, { action: 'gnoll-rockfall-warning', cells, delay }, mob.pos, enemy.pos)
      }
      this.emit('buff', mob, this.w.hero, { action: 'interrupt' })
      mob.gnollSapperAbilityCooldown = this.random.NormalIntRange(4, 6)
      this.spend(mob, delay)
      return
    }
    if (this.distance(mob.pos, enemy.pos) <= 1 && !this.charmedByHero(mob)) { mob.target = enemy.pos; this.attack(mob, enemy); this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w)) }
    else this.spend(mob, 1)
  }

export function gnollSapperThrowImpl(this: Engine, mob: Mutable<MobState>, knocked = new Set<number>(), spend = true): void {
    const from = mob.gnollSapperThrowingRockFromPos!
    const to = mob.gnollSapperThrowingRockToPos!
    mob.gnollSapperThrowingRockFromPos = mob.gnollSapperThrowingRockToPos = -1
    if (this.map().terrain[from] === Terrain.MINE_BOULDER) {
      this.setTerrain(from, Terrain.EMPTY)
      const path = ballistica(from, to, BallisticaFlags.MAGIC_BOLT, this.ballisticaWorld())
      const victim = this.charAtCell(path.collisionPos)
      this.emit('terrain', mob, victim, { action: 'gnoll-rock-throw', from, to, collision: path.collisionPos, shake: victim?.kind === 'hero' ? SHAKE_GEOMANCER_DASH : SHAKE_GEOMANCER_ROCK }, from, path.collisionPos)
      if (victim && victim.typeId !== 'mob:gnoll-geomancer') {
        this.damage(victim, this.random.NormalIntRange(6, 12), null, false, { sourceBuff: 'effect:gnoll-boulder' })
        // `GnollGeomancer.doRockThrowAttack`: a hero hit costs 100 quest points.
        if (victim.kind === 'hero') this.addQuestScore(2, -100)
        if (victim.hp > 0) victim.paralysed = Math.max(victim.paralysed, victim.typeId === 'mob:gnoll-guard' ? 10 : 3)
        const next = path.path[path.dist + 1]
        if (next !== undefined && !knocked.has(victim.id)) {
          knocked.add(victim.id)
          const trajectory = ballistica(victim.pos, next, BallisticaFlags.MAGIC_BOLT, this.ballisticaWorld())
          const properties = this.charProperties(victim)
          const open = properties.includes('LARGE') ? blastWaveOpenSpace(this.map().width, this.map().height, this.map().solid) : null
          const plan = throwCharPlan({ dist: trajectory.dist, occupiedAt: i => this.charAtCell(trajectory.path[i]!) !== null, openSpaceAt: i => open?.[trajectory.path[i]!] === true }, { power: 1, boss: properties.includes('BOSS'), rooted: victim.rooted, immovable: properties.includes('IMMOVABLE'), large: properties.includes('LARGE') })
          if (plan.moved) this.resolveBlastPush({ character: victim, from: victim.pos, destination: trajectory.path[plan.distance]!, distance: plan.distance, collided: plan.collided, collideDmg: false, closeDoors: false })
        }
      } else if (!victim) this.pressCell(path.collisionPos, true)
      this.refreshVision()
    }
    if (spend) this.spend(mob, 1)
  }


/**
 * `Spinner.Hunting`/`Spinner.Fleeing` web shooting: aims at the cell the enemy
 * is moving into and seeds Web on that cell plus its two circle-8 neighbours.
 * Returns true when a web was shot this turn.
 */
function spinnerTryShootWebImpl(this: Engine, mob: Mutable<MobState>, hero: Mutable<CharState>, visible: boolean, fleeing: boolean): boolean {
  if (!visible || (mob.webCooldown ?? 0) > 0) return false
  const last = mob.spinnerLastEnemyPos ?? -1
  if (last === -1) return false
  const map = this.map()
  const facts = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, pit: map.pit }
  const cell = spinnerWebCell(facts, mob.pos, hero.pos, last, this.distance(mob.pos, hero.pos) <= 1, fleeing)
  if (cell < 0) return false
  const cells = spinnerWebCells(facts, hero.pos, cell)
  this.addHazard('web', cells, 20)
  mob.webCooldown = 10
  mob.spinnerLastEnemyPos = hero.pos
  this.emit('terrain', mob, hero, { action: 'spinner-web', cells }, mob.pos, hero.pos)
  this.spend(mob, 1)
  return true
}

export function mobTurnActionImpl(this: Engine, mob: Mutable<MobState>): void {
    // `BruteRage.act` / `ArmoredRage.act`: a raged Brute keeps taking turns
    // while its shield drains. Healing it above 0 HP detaches the buff and
    // clears the remaining shield.
    if (isBruteType(mob.typeId) && mob.hasRaged && mob.shielding > 0) {
      const armored = isArmoredBruteType(mob.typeId)
      const tick = bruteRageTick({ hp: mob.hp, shielding: mob.shielding, armored })
      mob.shielding = tick.shielding
      if (tick.detached) {
        this.emit('buff', mob, null, { action: 'brute-rage-end' }, mob.pos, mob.pos)
        this.spend(mob, 1)
      } else if (tick.died) {
        this.emit('buff', mob, null, { action: 'brute-rage-depleted' }, mob.pos, mob.pos)
        this.die(mob)
      } else {
        this.emit('buff', mob, null, { action: 'brute-rage-tick', shielding: mob.shielding }, mob.pos, mob.pos)
        this.spend(mob, bruteRageSpend(armored))
      }
      return
    }
    if (mob.typeId === 'mob:gnoll-geomancer') {
      if (!mob.gnollGeomancerSapperSpawns) {
        mob.gnollGeomancerSapperSpawns = [0, 0, 0]
        this.w.mobs.filter(m => m.active && m.levelId === mob.levelId && m.typeId === 'mob:gnoll-sapper').slice(0, 3).forEach((m, i) => { mob.gnollGeomancerSapperSpawns![i] = m.gnollSapperSpawnPos ?? m.pos })
      }
      if (mob.gnollGeomancerThrowingRocksFromPos) {
        const knocked = new Set<number>()
        for (const from of mob.gnollGeomancerThrowingRocksFromPos) if (from !== -1 && this.map().terrain[from] === Terrain.MINE_BOULDER) {
          mob.gnollSapperThrowingRockFromPos = from; mob.gnollSapperThrowingRockToPos = mob.gnollGeomancerThrowingRockToPos!
          this.gnollSapperThrow(mob, knocked, false)
        }
        delete mob.gnollSapperThrowingRockFromPos; delete mob.gnollSapperThrowingRockToPos
        delete mob.gnollGeomancerThrowingRocksFromPos; mob.gnollGeomancerThrowingRockToPos = -1
        this.spend(mob, 1); return
      }
    }
    // Sapper.act consumes a queued throw before Mob.act, including paralysis/FOV.
    if (mob.typeId === 'mob:gnoll-sapper' && (mob.gnollSapperThrowingRockFromPos ?? -1) !== -1) { this.gnollSapperThrow(mob); return }
    if (mob.typeId === 'mob:gnoll-sapper' && mob.gnollSapperAbilityCooldown === undefined) mob.gnollSapperAbilityCooldown = this.random.NormalIntRange(4, 6)
    if (mob.cleanseTurns && mob.cleanseTurns > 0) mob.cleanseTurns--
    // `Sheep.act`: the summoned sheep expires when its scheduled action time
    // arrives; it leaves no corpse, loot or experience.
    if (mob.typeId === 'mob:sheep') {
      this.despawnMob(mob)
      return
    }
    // `PowerOfMany.LightAlly.act`: the ally dies before anything else on its
    // turn once `PowerBuff` is gone (including while paralysed). Otherwise it
    // is a `DirectableAlly`: WANDERING chases a defend cell / the hero, and
    // switches to HUNTING as soon as a visible enemy can be attacked.
    if (mob.typeId === 'mob:light-ally') { lightAllyTurnImpl.call(this, mob); return }
    if (mob.typeId === 'mob:shadow-ally') { shadowAllyTurnImpl.call(this, mob); return }
    if (mob.typeId === 'mob:hawk-ally') { hawkAllyTurnImpl.call(this, mob); return }
    // City/Halls boss combat is fully scripted before the generic Mob AI.
    // It runs before the paralysis branch because upstream's Summoning buffs
    // keep ticking and DK phase-2 waves do not check `paralysed`.
    if (this.bossPreTurn(mob)) return
    // `DemonSpawner.act` runs before `Mob.act` (spawn cooldown and summoning
    // continue even while the spawner is paralysed; its super.act only spends
    // a tick).
    if (mob.typeId === 'mob:demon-spawner') { this.demonSpawnerTurn(mob); return }
    // `VaultSentry.act` runs before `Mob.act` (immovable passive NPC).
    if (mob.typeId === 'mob:vault-sentry') { this.vaultSentryTurn(mob); return }
    if (mob.typeId === 'mob:vault-laser') { this.vaultLaserTurn(mob); return }
    if (mob.typeId === 'mob:vault-boss-elemental' && vaultBossTurnImpl.call(this, mob)) return
    if (mob.typeId === 'mob:bee') beePreTurnImpl.call(this, mob)
    if ((mob.typeId === 'mob:piranha' || mob.typeId === 'mob:phantom-piranha') && piranhaLandCheckImpl.call(this, mob)) return
    if (mob.typeId === 'mob:imp') {
      const quest = this.readImpQuestState(this.map())
      if (quest?.completed && quest.score > 2000 && !this.map().heroFov[mob.pos]) { this.removeImpNpc(mob); return }
      if (quest && !quest.given && this.map().visited[mob.pos] && this.map().heroFov[mob.pos] && mob.impSeenBefore !== true) {
        mob.impSeenBefore = true
        this.emit('log', mob, this.w.hero, { action: 'imp-hey', messageKey: 'actors.mobs.npcs.imp.hey' }, mob.pos, this.w.hero.pos)
      }
    }
    // `Eye.act` (cooldown tick + charged-beam reset) also runs before
    // `Mob.act`, so it happens even on a paralysed turn.
    if (this.isEyeType(mob.typeId)) this.eyePreTurn(mob)
    // `RotLasher.act` heals before the base `Mob.act` runs, so this happens even
    // while the lasher is paralysed and never when an enemy is adjacent.
    if (mob.typeId === 'mob:rot-lasher') {
      const hero = this.w.hero
      const adjacent = hero.active && hero.hp > 0 && hero.levelId === mob.levelId
        && hero.invisible === 0 && this.distance(mob.pos, hero.pos) <= 1
      if (mob.hp < mob.ht && !adjacent) {
        const healed = Math.min(5, mob.ht - mob.hp)
        mob.hp += healed
        this.emit('heal', mob, mob, { action: 'rot-lasher-heal', amount: healed }, mob.pos, mob.pos)
      }
    }
    // `Elemental.act`: the ranged cooldown ticks while HUNTING before the
    // base `Mob.act`, so it also ticks on a paralysed turn. Newborn elementals
    // inherit this wrapper and then override `act` itself.
    if (isElementalMobType(mob.typeId) && mob.ai === 'hunting') {
      mob.elementalCooldown = (mob.elementalCooldown ?? 0) - 1
    }
    if (mob.paralysed > 0) {
      // `Mob.act` only skips the turn; `Paralysis.detach` owns the decrement.
      // Raw-counter sources (frost, gas, traps) still tick down per turn.
      if (!this.hasBuff(mob, 'buff:paralysis')) mob.paralysed--
      this.emit('buff', mob, null, { action: 'paralysis-tick', left: mob.paralysed }, mob.pos, mob.pos)
      this.spend(mob, 1)
      return
    }
    // `Shopkeeper extends NPC`: immovable and passive; it only spends a tick.
    // `ImpShopkeeper.act` first checks its once-per-life greeting, then defers
    // to `Shopkeeper.act` (turn counter + `sprite.turnTo` direction).
    if (isShopkeeperType(mob.typeId)) {
      if (isImpShopkeeperType(mob.typeId)) impShopkeeperGreetingCheck(this.shopContext(), mob)
      const state = shopkeeperState(mob)
      if (state && Number(state.data.turnsSinceHarmed) >= 0) state.data.turnsSinceHarmed = Number(state.data.turnsSinceHarmed) + 1
      this.spend(mob, 1)
      return
    }
    // `RotLasher`: IMMOVABLE with `state = WANDERING = new Waiting()` and
    // `viewDistance = 1`. It heals 5 at the start of each action while no enemy
    // is adjacent, only notices an adjacent hero, and spends one tick on the
    // notice turn (`Waiting.noticeEnemy` calls spend(TICK) before HUNTING).
    if (mob.typeId === 'mob:rot-lasher') {
      const hero = this.w.hero
      const heroAlive = hero.active && hero.hp > 0 && hero.levelId === mob.levelId
      const adjacent = heroAlive && hero.invisible === 0 && this.distance(mob.pos, hero.pos) <= 1
      if (mob.ai === 'hunting') {
        mob.enemySeen = adjacent
        if (adjacent) {
          mob.target = hero.pos
          this.attack(mob, hero)
          this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
          return
        }
        this.spend(mob, 1)
        return
      }
      if (adjacent) {
        mob.ai = 'hunting'
        mob.enemySeen = true
        mob.alerted = true
        mob.target = hero.pos
        this.emit('buff', mob, hero, { action: 'notice' }, mob.pos, hero.pos)
        this.spend(mob, 1)
        return
      }
      mob.enemySeen = false
      this.spend(mob, 1)
      return
    }
    // `DriedRose.GhostHero` is an ally actor, not one of the generic summon
    // templates below. Trinity's spirit-form rose ghost keeps its lifetime and
    // therefore stays on the generic ally path.
    if (mob.typeId === ROSE_GHOST_TYPE_ID && mob.lifetime === undefined) {
      this.roseGhostTurn(mob)
      return
    }
    // Summoned allies with their own upstream AI states run before the generic
    // status checks: nothing here depends on `rooted`.
    if (mob.typeId === WARD_MOB_ID && mob.alignment === 'ally') { this.wardTurn(mob); return }
    if (mob.typeId === EARTH_GUARDIAN_MOB_ID && mob.alignment === 'ally') { this.earthGuardianTurn(mob); return }
    // `Roots` is a `FlavourBuff`: its own `act` runs the 5-turn cooldown and
    // `detach` clears `rooted`. Only `getCloser`/`getFurther` (and Char.swap)
    // refuse to move a rooted char, so the AI state machine below still runs
    // and a rooted mob keeps attacking, casting, or noticing enemies.
    if (mob.rooted) {
      const left = (mob.rootedTurns ?? 1) - 1
      mob.rootedTurns = left
      if (left <= 0) mob.rooted = false
    }
    // Plant buffs can land on mobs (`Plant.activate(Char)`); they are passive
    // timers, so the mob AI needs no extra branch beyond the existing statuses.
    // `frost-delay` and `bwave-on-hit-tracker` are port-internal proc markers:
    // they tick or clear themselves and upstream's AI never inspects them.
    const supportedMobStatuses = new Set(['buff:poison', 'buff:burning', 'buff:weakness', 'buff:vulnerable', 'buff:cripple', 'buff:blindness', 'buff:chill', 'buff:frost', 'buff:vertigo', 'buff:daze', 'buff:drowsy', 'buff:hex', 'buff:charm', 'buff:ooze', 'buff:bleeding', 'buff:amok', 'buff:illuminated', 'buff:earthroot-armor', 'buff:sungrass-health', 'buff:healing', 'buff:fire-imbue', 'buff:frost-imbue', 'buff:toxic-imbue', 'buff:adrenaline-surge', 'buff:corrosion', 'buff:dread', 'buff:terror', 'buff:aggression', 'buff:barrier', 'buff:adrenaline', 'buff:bless', 'buff:gnoll-rockfall', 'buff:sacrificial-marked', 'buff:life-link', 'buff:life-link-spell', 'buff:power-buff', 'buff:beaming-ray-boost', 'buff:frost-delay', 'buff:bwave-on-hit-tracker', 'buff:slow', 'buff:paralysis', 'buff:doom', 'buff:paralysis-resist'])
    const unsupported = mob.buffIds.map(id => this.w.actors.find(a => a.id === id)?.typeId).filter(typeId => !typeId || !supportedMobStatuses.has(typeId))
    requireRule(unsupported.length === 0, 'unimplemented', `Mob status AI is not ported: ${unsupported.join(', ')}`)
    // PrismaticGuard's summoned ally (upstream PrismaticImage) and SirensSong's
    // Enthralled/Charm allies use their own target selection: they never choose
    // the hero as an enemy.
    if (mob.prismaticImage === true) { this.prismaticImageTurn(mob); return }
    if (mob.corrupted) {
      // Corruption.act: HT/100 damage per turn with a float partial accumulator.
      const partial = Math.fround((mob.corruptionPartial ?? 0) + Math.fround(mob.ht / 100))
      const damage = Math.trunc(partial)
      mob.corruptionPartial = Math.fround(partial - damage)
      if (damage > 0) this.damage(mob, damage, null)
      if (!mob.active || mob.hp <= 0) return
    }
    if (mob.enthralled === true || mob.summonedAlly === true || this.charmedByHero(mob)) { this.alliedMobTurn(mob); return }
    if (mob.typeId === 'mob:piranha' && !mob.flying && !this.map().water[mob.pos]) { this.die(mob); return }
    mob.fieldOfView = [...this.smokeBlockedFov(mob.pos)]
    if (mob.typeId === 'mob:gnoll-geomancer') {
      const map = this.map()
      mob.fieldOfView = [...computeFov(map.width, map.height, mob.pos % map.width, Math.floor(mob.pos / map.width), map.solid, 12)]
      this.gnollGeomancerTurn(mob); return
    }
    if (mob.typeId === 'mob:crystal-wisp' && this.hasBuff(mob, 'buff:blindness')) {
      // Level.updateFieldOfView: blind characters retain adjacent sense only.
      mob.fieldOfView = mob.fieldOfView.map((_, cell) => this.distance(mob.pos, cell) <= 1)
    }
    const hero = this.w.hero
    const visible = !!mob.fieldOfView[hero.pos] && hero.invisible === 0
    if (mob.typeId === 'mob:sentry') {
      if (visible && this.map().terrain[hero.pos] === Terrain.EMPTY_SP && Math.floor(this.w.scheduler.now) % 3 === 0) {
        const damage = this.random.NormalIntRange(2 + Math.floor(this.map().depth / 2), 4 + this.map().depth)
        this.emit('attack', mob, hero, { hit: true, damage, ranged: true, zap: true, sentry: true }, mob.pos, hero.pos)
        this.damage(hero, damage, mob, false, { sourceBuff: 'effect:enemy-magic' })
      }
      this.spend(mob, 1)
      return
    }
    if (mob.goo) {
      if (mob.ai !== 'hunting') mob.goo.pumpedUp = 0
      if (!mob.flying && this.map().water[mob.pos] && mob.hp < mob.ht) {
        ;(this.stats() as { bossChallengeQualified?: boolean; bossChallengeFailed?: Record<string, boolean> }).bossChallengeQualified = false
        ;(this.stats() as { bossChallengeFailed?: Record<string, boolean> }).bossChallengeFailed = { ...((this.stats() as { bossChallengeFailed?: Record<string, boolean> }).bossChallengeFailed ?? {}), '5': true }
        const old = mob.hp
        mob.hp = Math.min(mob.ht, mob.hp + mob.goo.healInc)
        this.emit('heal', mob, mob, { amount: mob.hp - old })
        const stronger = this.hasChallenge(CHALLENGE_BITS.STRONGER_BOSSES)
        const locked = lockedFloorRemoveTime(this.survival(), {
          target: { hp: this.w.hero.hp, ht: this.w.hero.ht, shielding: this.w.hero.shielding },
          now: this.w.scheduler.now,
          amount: stronger ? mob.goo.healInc : mob.goo.healInc * 1.5,
        })
        if (locked.ok) this.commitSurvival(locked)
        if (stronger && mob.goo.healInc < 3) mob.goo.healInc++
      } else mob.goo.healInc = 1
      if (mob.ai !== 'sleeping') { this.map().locked = true; this.ensureLockedFloor() }
    }
    // `Spinner.act`: the web cooldown only ticks while HUNTING or FLEEING.
    if (mob.typeId === 'mob:spinner' && (mob.ai === 'hunting' || mob.ai === 'fleeing')) mob.webCooldown = (mob.webCooldown ?? 0) - 1
    // `Mob.chooseEnemy` for the generic hunter: the current enemy is kept unless
    // the mob is wandering, otherwise the visible ally/hero with the lowest
    // `findPassable` distance wins (attackable first, hero on ties).
    let enemy: Mutable<CharState> = hero
    let enemyVisible = visible
    if (mob.ai === 'hunting') {
      // `Mob.Hunting.handleRecentAttackers`: a visible recent attacker that can
      // be attacked, or is closer than the current enemy, becomes the target.
      const recent = mob.recentAttackerIds ?? []
      if (recent.length > 0) {
        const current = mob.enemyId === hero.id
          ? hero
          : this.w.mobs.find(entry => entry.id === mob.enemyId && entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId)
        let currentDistance = current ? this.distance(mob.pos, current.pos) : Number.POSITIVE_INFINITY
        for (const id of recent) {
          const candidate = id === hero.id
            ? hero
            : this.w.mobs.find(entry => entry.id === id && entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId)
          if (!candidate || candidate.alignment === mob.alignment || candidate.invisible > 0) continue
          if (!mob.fieldOfView[candidate.pos]) continue
          if (candidate.id === hero.id && this.charmedByHero(mob)) continue
          const distance = this.distance(mob.pos, candidate.pos)
          if (distance <= 1 || current === null || distance < currentDistance) {
            mob.enemyId = candidate.id
            mob.target = candidate.pos
            mob.enemySeen = true
            mob.alerted = true
            currentDistance = distance
          }
        }
        mob.recentAttackerIds = []
      }
      const selected = chooseEnemyTargetImpl.call(this, mob, hero)
      enemy = selected.enemy
      enemyVisible = selected.visible
    }
    mob.enemyId = enemy.id
    // `Mob.chooseEnemy` (Mob.java L377-L390): a hostile, awake mob prefers a
    // visible character carrying Aggression, even another enemy, before its
    // normal target choice. Dread/Terror keep priority (chooseEnemy checks them
    // first); scripted/sleeping/passive AI is excluded like upstream.
    if (mob.alignment === 'enemy' && mob.ai !== 'passive' && mob.ai !== 'sleeping' && mob.ai !== 'fleeing'
      && !this.hasBuff(mob, DREAD_ACTOR_TYPE_ID) && !this.hasBuff(mob, TERROR_ACTOR_TYPE_ID)) {
      const aggressor = this.aggressionTarget(mob)
      if (aggressor) {
        mob.ai = 'hunting'
        mob.enemySeen = true
        this.amokTurn(mob, aggressor)
        return
      }
    }
    // `Amok` (Scroll of Rage): choose another visible enemy mob first, then the
    // hero. Scripted boss AI keeps its own target selection in this slice.
    if (!mob.goo && this.hasBuff(mob, 'buff:amok')) {
      const amokTarget = this.amokTarget(mob)
      if (amokTarget && amokTarget.id !== hero.id) { this.amokTurn(mob, amokTarget); return }
    }
    if (mob.typeId === 'mob:rat' && mob.ratmogrifyTurns !== undefined && mob.ratmogrifyOriginalTypeId) {
      mob.ratmogrifyTurns--
      if (mob.ratmogrifyTurns <= 0) {
        const original = clone(this.dep.createMob(mob.ratmogrifyOriginalTypeId, mob.id, this.map(), mob.pos, this.random)) as Mutable<MobState>
        original.hp = mob.hp; original.ht = mob.ht; original.ai = mob.ai; original.target = mob.target; original.enemySeen = mob.enemySeen; original.alerted = mob.alerted; original.buffIds = mob.buffIds
        const index = this.w.mobs.findIndex(entry => entry.id === mob.id)
        if (index >= 0) this.w.mobs[index] = original
        this.emit('buff', original, this.w.hero, { action: 'ratmogrify-restore', typeId: original.typeId }, original.pos, original.pos)
        // `Ratmogrify` records the restored original in the Bestiary.
        this.emit('buff', original, this.w.hero, { action: 'bestiary-seen', typeId: original.typeId, count: 1 }, original.pos, original.pos)
        this.spend(original, 1)
        return
      }
    }
    if (mob.typeId === 'mob:pylon') {
      if (mob.pylonActive) {
        const offsets = circle8(this.map().width)
        const rotation = (mob.pylonRotation ?? 0) % 8
        const targetCells = [mob.pos + offsets[rotation]!, mob.pos + offsets[(rotation + 4) % 8]!]
        const shockCells = [...new Set(targetCells)].filter(cell => cell >= 0 && cell < this.map().passable.length)
        // `Pylon.act`: one LIGHTNING sound and three sparks per shock cell (even
        // empty ones) when the pylon or any shock cell is in the hero's view.
        const shockVisible = this.map().heroFov[mob.pos] === true || shockCells.some(cell => this.map().heroFov[cell] === true)
        this.emit('buff', mob, null, { action: 'pylon-shock', cells: shockCells, visible: shockVisible }, mob.pos, this.w.hero.pos)
        for (const cell of shockCells) {
          const target = this.w.hero.pos === cell ? this.w.hero : this.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.pos === cell)
          if (!target || target.id === mob.id) continue
          const shock = this.random.NormalIntRange(10, 20)
          this.emit('attack', mob, target, { hit: true, damage: shock, ranged: true, electric: true, pylon: true, cell }, mob.pos, target.pos)
          // `Pylon.shockChar`: the hero losing HP to a pylon shock both fails the
          // DM-300 challenge badge and costs 100 boss score.
          if (target.id === this.w.hero.id) {
            const stats = this.stats() as { bossChallengeQualified?: boolean; bossChallengeFailed?: Record<string, boolean> }
            stats.bossChallengeQualified = false
            stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '15': true }
            this.addBossScore(2, -100)
          }
          this.damage(target, shock, mob)
        }
        mob.pylonRotation = (rotation + 1) % 8
      }
      this.spend(mob, 1)
      return
    }
    // `GnollExile.Passive` wanders instead of idling: dispatch before the
    // generic PASSIVE branch (Mob.act clears `alerted` before state.act).
    if (mob.typeId === 'mob:gnoll-exile' && mob.ai === 'passive') { this.gnollExileTurn(mob, hero, visible); return }
    if (mob.ai === 'passive') {
      if ((mob.typeId === 'mob:mimic' || mob.typeId === 'mob:golden-mimic' || mob.typeId === 'mob:ebony-mimic' || mob.typeId === 'mob:crystal-mimic') && mob.alignment === 'neutral' && visible && this.distance(mob.pos, hero.pos) <= 1) { this.revealMimic(mob); this.spend(mob, 1) }
      else this.spend(mob, 1)
      return
    }
    if (mob.ai === 'sleeping') {
      if (mob.stealthGameplay === true) {
        mob.enemySeen = false
        // `StealthGameplaySleeping`: 1/(distance+stealth)^2, 0 below 10%.
        const silent = silentStepsPreventsWake(pointsInTalent(hero.talents, 'silent-steps'), this.distance(mob.pos, hero.pos))
        if (visible && !silent && this.random.Float() < stealthSleepDetectionChance(this.distance(mob.pos, hero.pos), heroStealthImpl(this))) {
          stealthNotice(this, mob, hero)
          return
        }
        this.spend(mob, 1); return
      }
      sleepingMobTurn(this, mob)
      return
    }
    if (mob.ai === 'wandering') {
      if (mob.stealthGameplay === true) {
        // `StealthGameplayWandering`: cone-based detection, then patrol walking.
        const chance = visible
          ? stealthWanderDetectionChance({
            distance: this.distance(mob.pos, hero.pos), stealth: heroStealthImpl(this), width: this.map().width,
            previousPos: mob.previousPos, pos: mob.pos, enemyPos: hero.pos,
          })
          : 0
        if (visible && (mob.alerted || this.random.Float() < chance)) {
          stealthNotice(this, mob, hero)
          return
        }
        mob.enemySeen = false
        const stealthStep = mob.target === null ? null : this.crystalGuardianNextStep(mob, mob.target)
        if (stealthStep !== null && this.mobTravel(mob, stealthStep)) {
          this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
          return
        }
        const destination = stealthWanderDestination(mob.stealthWanderPositions, mob.stealthWanderIdx ?? 0, mob.pos)
        mob.stealthWanderIdx = destination.index
        mob.target = destination.target
        if (destination.lookingAround) mob.previousPos = mob.pos
        this.spend(mob, 1)
        return
      }
      // `Mob.Wandering`: `enemyInFOV` comes from `chooseEnemy`, so a visible
      // allied character can be the one noticed when the hero is out of sight.
      let noticed: Mutable<CharState> | null = visible ? hero : null
      if (noticed === null) {
        const ally = this.w.mobs
          .filter(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId
            && entry.alignment === 'ally' && entry.invisible === 0 && mob.fieldOfView[entry.pos])
          .sort((left, right) => left.id - right.id)[0]
        if (ally) noticed = ally as Mutable<CharState>
      }
      if (noticed !== null && (mob.alerted || this.random.Float() < Math.fround(1 / Math.fround(this.distance(mob.pos, noticed.pos) / 2)))) {
        // `GnollExile.Wandering.noticeEnemy` warns unconditionally (no heroFOV
        // gate, unlike the PASSIVE variant).
        if (mob.typeId === 'mob:gnoll-exile') this.emit('log', mob, noticed, { action: 'gnoll-exile-seen-aggro', messageKey: 'actors.mobs.gnollexile.seen_aggro' }, mob.pos, noticed.pos)
        mob.ai = 'hunting'; mob.enemySeen = true; mob.enemyId = noticed.id; mob.target = noticed.pos; mob.alerted = true
        this.emit('buff', mob, noticed, { action: 'notice' }, mob.pos, noticed.pos)
        // `Thief.Wandering.act`: a thief that notices the hero while carrying
        // loot runs instead of hunting.
        if (mob.carriedItemId !== undefined && (mob.typeId === 'mob:thief' || mob.typeId === 'mob:bandit')) mob.ai = 'fleeing'
        if (mob.goo) { this.map().locked = true; this.ensureLockedFloor() }
        return
      }
      mob.enemySeen = false
      let step = mob.target === null ? null : this.crystalGuardianNextStep(mob, mob.target)
    if (mob.typeId === 'mob:great-crab') {
      const moving = (mob.greatCrabMoving ?? 0) + 1
      if (moving >= 3) { mob.greatCrabMoving = 0; step = null }
      else mob.greatCrabMoving = moving
    }
      if (step !== null && this.mobTravel(mob, step)) this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
      else {
        const sapper = mob.typeId === 'mob:gnoll-guard' ? this.gnollGuardSapper(mob) : null
        if (sapper) mob.target = sapper.pos
        else if (mob.typeId === 'mob:gnoll-sapper') mob.target = mob.gnollSapperSpawnPos ?? mob.pos
        else if (mob.typeId === 'mob:fetid-rat' || mob.typeId === 'mob:gnoll-trickster' || mob.typeId === 'mob:great-crab') {
          // `FetidRat`/`GnollTrickster`/`GreatCrab.Wandering.randomDestination`:
          // two `super.randomDestination()` draws, keep the one with the lower
          // PathFinder distance to the hero (ties keep the first).
          const first = this.randomDestination(mob)
          const second = this.randomDestination(mob)
          const distances = distanceMap(this.map().width, this.map().height, hero.pos, this.map().passable)
          const firstDistance = first >= 0 ? distances[first]! : UNREACHABLE
          const secondDistance = second >= 0 ? distances[second]! : UNREACHABLE
          mob.target = secondDistance < firstDistance ? second : first
          if (mob.target < 0) mob.target = null
        } else {
          mob.target = this.randomDestination(mob)
        }
        this.spend(mob, 1)
      }
      return
    }
    if (mob.ai === 'investigating') {
      // `StealthGameplayInvestigating` (Investigating extends the base Wandering):
      // track the enemy while visible, give up at last-known-position, otherwise
      // walk there with the wandering detection chance.
      mob.enemySeen = visible
      if (visible) {
        mob.target = hero.pos
        mob.investigatingTurns = (mob.investigatingTurns ?? 0) + 1
      } else {
        mob.investigatingTurns = 0
        if (mob.target === null || this.distance(mob.pos, mob.target) <= 1) {
          mob.ai = 'wandering'
          mob.target = null
          this.spend(mob, 1)
          return
        }
      }
      if (visible) {
        const chance = stealthInvestigatingDetectionChance(this.distance(mob.pos, hero.pos), heroStealthImpl(this), mob.investigatingTurns)
        if (mob.alerted || this.random.Float() < chance) {
          mob.ai = 'hunting'
          mob.enemySeen = true
          mob.alerted = true
          mob.target = hero.pos
          this.emit('buff', mob, hero, { action: 'notice' }, mob.pos, hero.pos)
          if (mob.goo) { this.map().locked = true; this.ensureLockedFloor() }
          return
        }
      }
      const investigateStep = mob.target === null ? null : this.crystalGuardianNextStep(mob, mob.target)
      if (investigateStep !== null && this.mobTravel(mob, investigateStep)) {
        this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
        return
      }
      this.spend(mob, 1)
      return
    }
    if (mob.ai === 'fleeing') {
      mob.enemySeen = visible
      const feared = this.hasBuff(mob, DREAD_ACTOR_TYPE_ID) || this.hasBuff(mob, TERROR_ACTOR_TYPE_ID)
      // `Spinner.Fleeing.act`: re-engage when the hero is visible, not poisoned,
      // and the spinner is not feared; otherwise keep webbing while fleeing.
      if (mob.typeId === 'mob:spinner' && visible && !feared && !this.hasBuff(hero, 'buff:poison')) {
        mob.ai = 'hunting'
        this.spend(mob, 1)
        return
      }
      if (mob.typeId === 'mob:spinner' && spinnerTryShootWebImpl.call(this, mob, hero, visible, true)) return
      // `Mob.Fleeing.act`: escape roll when there is no enemy or it is out of FOV.
      const target = mob.target ?? hero.pos
      const escapedRoll = mob.enemyId === null
        || (!visible && 1 + this.random.Int(Math.max(1, this.distance(mob.pos, target))) >= 6)
      if (escapedRoll) {
        // `Fleeing.escaped()`: Thief teleports away with the item (or just starts
        // wandering), CrystalMimic is destroyed once far enough away.
        if (mob.carriedItemId) {
          const farEnough = !this.map().heroFov[mob.pos] && this.distance(mob.pos, hero.pos) >= 6
          if (mob.typeId === 'mob:crystal-mimic') {
            if (farEnough) { mimicEscapesImpl.call(this, mob); return }
            mob.ai = 'wandering'; mob.target = null; this.spend(mob, 1); return
          }
          if (farEnough) { this.thiefEscape(mob); return }
          mob.ai = 'wandering'; mob.target = null; this.spend(mob, 1); return
        }
        // Base `escaped()` does nothing and keeps FLEEING.
      } else if (visible) {
        mob.target = hero.pos
      }
      const map = this.map()
      const step = fleeStep({
        width: map.width,
        height: map.height,
        cur: mob.pos,
        from: mob.target ?? hero.pos,
        passable: map.passable,
        avoid: this.levelAvoid(),
        openSpace: this.charProperties(mob).includes('LARGE') ? blastWaveOpenSpace(map.width, map.height, map.solid) : null,
        flying: mob.flying,
        amok: this.hasBuff(mob, 'buff:amok'),
        feared,
        occupied: cell => this.charAtCell(cell) !== null,
      })
      if (step !== -1 && this.mobTravel(mob, step)) {
        this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
        return
      }
      this.spend(mob, 1)
      // `Fleeing.nowhereToRun`: terror/dread stay fleeing, others turn and fight
      // (or wander when they cannot see the enemy).
      if (!feared) {
        if (mob.enemySeen) mob.ai = 'hunting'
        else { mob.ai = 'wandering'; mob.target = null }
        // `CrystalMimic.Fleeing.nowhereToRun`: crystal mimics are fast and get
        // the tick back when they turn to fight (`spend(-TICK)` upstream; the
        // engine's spend rejects negative costs, so undo the tick directly).
        if (mob.typeId === 'mob:crystal-mimic' && mob.ai === 'hunting') (mob as Mutable<MobState>).time = Math.fround(mob.time - 1)
      }
      return
    }
    requireRule(mob.ai === 'hunting', 'unimplemented', `AI ${mob.ai} is not yet ported`)
    mob.enemySeen = enemyVisible
    // A chosen allied character skips the hero-only special branches below and
    // uses plain melee chase/attack.
    if (enemy.id !== hero.id) { allyTargetHuntImpl.call(this, mob, enemy, enemyVisible); return }
    // `RipperDemon.Hunting` (leap) and `Eye.Hunting` (charge/DeathGaze) replace
    // the generic hunting body entirely.
    if (mob.typeId === 'mob:crystal-wisp' && visible && this.distance(mob.pos, hero.pos) > 1 && this.magicBoltHits(mob.pos, hero.pos)) { this.crystalWispZap(mob, hero); return }
    if (mob.typeId === 'mob:gnoll-sapper') { this.gnollSapperHunt(mob, hero, visible); return }
    if (this.isRipperDemonType(mob.typeId)) { this.ripperDemonHunt(mob, visible); return }
    if (this.isEyeType(mob.typeId)) { this.eyeHunt(mob, visible); return }
    if (['mob:shaman-red', 'mob:shaman-blue', 'mob:shaman-purple'].includes(mob.typeId) && visible && this.distance(mob.pos, hero.pos) > 1 && this.magicBoltHits(mob.pos, hero.pos)) {
      this.shamanZap(mob, hero)
      this.spend(mob, 1)
      return
    }
    if (mob.typeId === 'mob:ghoul' && !mob.ghoulPartnerId && mob.summonerId === undefined) {
      const occupied = new Set(this.occupied())
      const width = this.map().width
      for (const offset of [-width, -1, 1, width]) {
        const cell = mob.pos + offset
        if (cell < 0 || cell >= this.map().passable.length || !this.map().passable[cell] || occupied.has(cell)) continue
        const definition = this.dep.definitions.get('mob:ghoul')
        if (!definition || definition.status === 'unimplemented') break
        const child = clone(this.dep.createMob('mob:ghoul', this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
        child.ghoulPartnerId = mob.id
        mob.ghoulPartnerId = child.id
        this.w.mobs.push(child)
        this.map().mobIds.push(child.id)
        this.w.scheduler.actorOrder.push(child.id)
        this.ascensionOnMobAdded(child)
        this.emit('buff', mob, child, { action: 'ghoul-split' }, mob.pos, cell)
        break
      }
    }
    if ((mob.typeId === 'mob:warlock' || mob.typeId === 'mob:dk-warlock') && visible && this.distance(mob.pos, hero.pos) > 1 && this.magicBoltHits(mob.pos, hero.pos)) {
      // `DwarfKing.DKWarlock.zap`: the zap is aimed at the hero, and the 400
      // point penalty is applied before the bolt resolves (hit or miss).
      if (mob.typeId === 'mob:dk-warlock') this.addBossScore(3, -400)
      const modifier = ascensionMobStatModifierFromWorld(this.w, mob)
      const attackProfile: CombatProfile = {
        ...this.dep.combatProfile(mob, this.w),
        damageMin: Math.round(12 * modifier), damageMax: Math.round(18 * modifier), armorRolls: [],
      }
      const defense = this.dep.combatProfile(hero, this.w)
      const result = rollMelee(this.random, attackProfile, defense, {
        // `Warlock.zap` draws `Random.Int(2)` after a successful hit and before
        // the damage roll; `afterHit` keeps that exact order.
        afterHit: () => {
          if (this.random.Int(2) !== 0) return
          this.upsertTimedBuff(hero, 'buff:degrade', 'engine:degrade', DEGRADE_DURATION, {}, 'add')
          this.emit('buff', hero, mob, { action: 'degrade' }, hero.pos, mob.pos)
        },
      })
      this.emit('attack', mob, hero, { hit: result.hit, damage: result.damage, ranged: true, zap: true }, mob.pos, hero.pos)
      if (result.hit) this.damage(hero, result.damage, mob, false, { sourceBuff: 'effect:warlock-dark-bolt' })
      this.spend(mob, 1)
      return
    }
    if (mob.typeId === 'mob:mirror-image' || (mob.typeId === ROSE_GHOST_TYPE_ID && mob.lifetime !== undefined)) {
      if (mob.lifetime !== undefined) {
        mob.lifetime = mob.lifetime - 1
        if (mob.lifetime <= 0) { this.die(mob); return }
      }
      // `BeamingRayBoost.object` makes the directable ally prefer that enemy
      // (`DirectableAlly.targetChar`); a designated enemy suppresses the
      // follow-the-hero wandering branch because targetChar sets HUNTING.
      const boost = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:beaming-ray-boost' && actor.components[0]?.data.targetId === mob.id)
      const designatedId = Number(boost?.components[0]?.data.object ?? 0)
      const designated = designatedId > 0
        ? this.w.mobs.find(entry => entry.id === designatedId && entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.alignment === 'enemy')
        : undefined
      const followDistance = mob.typeId === 'mob:mirror-image' ? 2 : mob.typeId === ROSE_GHOST_TYPE_ID ? 3 : 0
      if (followDistance > 0 && !designated && this.distance(mob.pos, this.w.hero.pos) > followDistance) {
        const step = this.dep.nextStep(this.map(), mob.pos, this.w.hero.pos, this.occupied(mob.id))
        if (step !== null && this.map().passable[step] && !this.occupied(mob.id).includes(step)) this.move(mob, step)
        this.spend(mob, 1)
        return
      }
      const enemies = this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.alignment === 'enemy' && this.distance(entry.pos, mob.pos) <= 5)
      const target = designated ?? enemies.sort((a, b) => this.distance(a.pos, mob.pos) - this.distance(b.pos, mob.pos))[0]
      if (target) {
        if (this.distance(target.pos, mob.pos) <= 1) this.attack(mob, target)
        else {
          const amount = this.random.Int(4, 9)
          this.emit('attack', mob, target, { hit: true, damage: amount, ranged: true, ward: true }, mob.pos, target.pos)
          this.damage(target, amount, mob)
        }
      }
      this.spend(mob, 1)
      return
    }
    if (mob.typeId === 'mob:dm300' && mob.dm300Supercharged) {
      // `DM300.getCloser` falls back to tunnelling when the supercharged boss
      // cannot path to its target. Digging replaces the surrounding walls with
      // EMPTY_DECO and moves one cell closer.
      if (this.distance(mob.pos, hero.pos) > 1) {
        const step = this.dep.nextStep(this.map(), mob.pos, hero.pos, this.occupied(mob.id))
        if (step === null && this.dm300Dig(mob)) return
      }
    } else if (mob.typeId === 'mob:dm300' && visible && this.map().locked) {
      if (mob.dm300Cooldown === undefined) mob.dm300Cooldown = this.random.NormalIntRange(5, 9)
      mob.dm300Cooldown = mob.dm300Cooldown - 1
      if (mob.dm300Cooldown <= 0) {
        const canGas = this.magicBoltHits(mob.pos, hero.pos) && !this.charProperties(hero).includes('INORGANIC')
        const canRocks = true
        let useGas: boolean
        if (mob.dm300LastAbility === undefined) useGas = this.random.Int(2) === 0
        else if (mob.dm300LastAbility === 'gas') useGas = this.random.Int(4) === 0
        else useGas = this.random.Int(4) !== 0
        if (useGas && canGas) {
          this.dm300VentGas(mob, hero)
          mob.dm300LastAbility = 'gas'
        } else if (canRocks) {
          this.dm300DropRocks(mob)
          mob.dm300LastAbility = 'rocks'
        } else {
          return
        }
        mob.dm300Cooldown = this.random.NormalIntRange(5, 9)
        this.spend(mob, 1)
        return
      }
    }
    if (mob.typeId === 'mob:tengu' && visible && mob.hp <= mob.ht / 2
      && this.prisonFightState() === 'arena' && this.distance(mob.pos, hero.pos) > 1) {
      if (this.tenguTryAbility(mob)) return
    }
    if (mob.typeId === 'mob:tengu' && visible && this.distance(mob.pos, hero.pos) > 1 && this.magicBoltHits(mob.pos, hero.pos)) {
      const attackProfile: CombatProfile = { ...this.dep.combatProfile(mob, this.w), damageMin: 6, damageMax: 12, armorRolls: [] }
      const defense = this.dep.combatProfile(hero, this.w)
      const result = rollMelee(this.random, attackProfile, defense)
      this.emit('attack', mob, hero, { hit: result.hit, damage: result.damage, ranged: true, bolt: true, tengu: true }, mob.pos, hero.pos)
      if (result.hit) this.damage(hero, result.damage, mob)
      this.spend(mob, 1)
      return
    }
    if (mob.typeId === 'mob:succubus' && visible) {
      mob.blinkCooldown = (mob.blinkCooldown ?? 0) - 1
      if (this.distance(mob.pos, hero.pos) > 2 && mob.blinkCooldown <= 0 && this.blinkAdjacent(mob)) {
        mob.blinkCooldown = 5
        this.spend(mob, 1)
        return
      }
    }
    if (mob.typeId === 'mob:newborn-fire-elemental') {
      const map = this.map()
      if (mob.newbornTargetingPos !== undefined && mob.newbornTargetingPos !== null) {
        const center = mob.newbornTargetingPos
        const offsets = [-map.width - 1, -map.width, -map.width + 1, -1, 0, 1, map.width - 1, map.width, map.width + 1]
        for (const offset of offsets) {
          const cell = center + offset
          if (cell < 0 || cell >= map.terrain.length || map.solid[cell]) continue
          this.igniteFire([{ cell, intensity: map.water[cell] ? 2 : 8 }])
          const victim = this.charAtCell(cell)
          if (victim && victim.id !== mob.id) {
            this.addBuff(victim, 'burning', 8)
            if (victim.kind === 'hero') this.addQuestScore(1, -200)
          }
        }
        mob.newbornTargetingPos = null
        mob.elementalCooldown = this.random.NormalIntRange(3, 5)
        this.emit('attack', mob, hero, { hit: true, damage: 0, ranged: true, zap: true, fireball: true }, mob.pos, center)
        this.spend(mob, 1)
        return
      }
      const cooldown = mob.elementalCooldown ?? 0
      if (visible && cooldown < 0 && this.distance(mob.pos, hero.pos) > 1 && this.magicBoltHits(mob.pos, hero.pos)) {
        const candidates: number[] = []
        for (const offset of neighbours8(map.width)) {
          const cell = hero.pos + offset
          if (cell === mob.pos || !this.validCell(cell) || map.solid[cell]) continue
          if (this.magicBoltHits(mob.pos, cell)) candidates.push(cell)
        }
        if (candidates.length > 0) {
          mob.newbornTargetingPos = candidates[this.random.Int(candidates.length)]!
          const attackDelay = this.dep.actionDelay(mob, 'attack', this.w)
          const delay = Math.max(attackDelay, Math.min(3 * attackDelay, Math.ceil(hero.time - this.w.scheduler.now)))
          this.emit('buff', mob, hero, { action: 'newborn-fireball-charge', cell: mob.newbornTargetingPos, delay }, mob.pos, mob.newbornTargetingPos)
          this.spend(mob, delay)
          return
        }
        mob.elementalCooldown = 1
      }
    }
    if (isElementalMobType(mob.typeId) && mob.typeId !== 'mob:newborn-fire-elemental' && visible) {
      if (this.distance(mob.pos, hero.pos) > 1 && (mob.elementalCooldown ?? 0) < 0 && this.magicBoltHits(mob.pos, hero.pos)) {
        const map = this.map()
        // `Elemental.zap`: spend, dispel invisibility, then `rangedProc`.
        // `hit(this, enemy, true)` still rolls accuracy/evasion; a miss only
        // shows the defense verb but the cooldown is reset regardless.
        mob.invisible = 0
        const hit = this.eyeRipperHit(mob, hero, true)
        const elemental = mob.typeId === 'mob:fire-elemental' || mob.typeId === 'mob:vault-fire-elemental' ? 'burning'
          : mob.typeId === 'mob:frost-elemental' || mob.typeId === 'mob:vault-frost-elemental' ? 'frost'
          : mob.typeId === 'mob:shock-elemental' || mob.typeId === 'mob:vault-shock-elemental' ? 'blindness' : 'curse'
        this.emit('attack', mob, hero, { hit, damage: 0, ranged: true, zap: true, elemental }, mob.pos, hero.pos)
        if (hit) {
          if (elemental === 'burning') {
            if (!map.water[hero.pos]) this.addBuff(hero, 'burning', 4)
          } else if (elemental === 'frost') {
            this.freezeCell(hero.pos)
          } else if (elemental === 'blindness') {
            this.addBuff(hero, 'blindness', 5)
          } else {
            this.mobCursedWandProc(mob, hero.pos, true)
          }
        }
        mob.elementalCooldown = this.random.NormalIntRange(3, 5)
        this.spend(mob, 1)
        return
      }
    }
    if ((mob.typeId === 'mob:scorpio' || mob.typeId === 'mob:acidic') && visible && this.distance(mob.pos, hero.pos) > 1 && this.magicBoltHits(mob.pos, hero.pos)) {
      const attackProfile: CombatProfile = { ...this.dep.combatProfile(mob, this.w), damageMin: 30, damageMax: 40, armorRolls: [] }
      const defense = this.dep.combatProfile(hero, this.w)
      const result = rollMelee(this.random, attackProfile, defense)
      this.emit('attack', mob, hero, { hit: result.hit, damage: result.damage, ranged: true, bolt: true }, mob.pos, hero.pos)
      if (result.hit) {
        this.damage(hero, result.damage, mob)
        if (mob.typeId === 'mob:acidic') this.addBuff(hero, 'ooze', 20)
        if (this.random.Int(2) === 0) this.addBuff(hero, 'cripple', 10)
      }
      this.spend(mob, 1)
      return
    }
    // Scorpio/Acidic `getCloser()` when hunting is `getFurther()`: they only
    // attack with a projectile from range and retreat when adjacent or when
    // the bolt is blocked.
    if ((mob.typeId === 'mob:scorpio' || mob.typeId === 'mob:yog-scorpio' || mob.typeId === 'mob:acidic') && visible) {
      const step = this.retreatStep(mob)
      if (step !== null) this.move(mob, step)
      this.spend(mob, step !== null ? this.dep.actionDelay(mob, 'move', this.w) : 1)
      return
    }
    if (mob.typeId === 'mob:monk' || mob.typeId === 'mob:senior' || mob.typeId === 'mob:dk-monk') {
      mob.focusCooldown = (mob.focusCooldown ?? 0) - 1
      if (!mob.focused && mob.ai === 'hunting' && mob.focusCooldown <= 0) {
        mob.focused = true
        this.emit('buff', mob, hero, { action: 'monk-focus' }, mob.pos, hero.pos)
      }
    }
    if ((mob.typeId === 'mob:golem' || mob.typeId === 'mob:dk-golem' || mob.typeId === 'mob:vault-golem') && visible) {
      mob.enemyTeleCooldown = (mob.enemyTeleCooldown ?? 0) - 1
      if (this.distance(mob.pos, hero.pos) > 1 && mob.enemyTeleCooldown <= 0) {
        this.golemTeleport(mob)
        mob.enemyTeleCooldown = 20
        this.spend(mob, 1)
        return
      }
    }
    if (mob.typeId === 'mob:spinner') {
      if (spinnerTryShootWebImpl.call(this, mob, hero, visible, false)) return
      mob.spinnerLastEnemyPos = hero.pos
    }
    if (mob.typeId === 'mob:dm200' || mob.typeId === 'mob:dm201') {
      mob.ventCooldown = (mob.ventCooldown ?? 0) - 1
      if (visible && this.distance(mob.pos, hero.pos) > 1 && mob.ventCooldown <= 0) {
        this.dm200Gas(mob, hero)
        mob.ventCooldown = 30
        this.spend(mob, 1)
        return
      }
    }
    if (mob.typeId === 'mob:necromancer' || mob.typeId === 'mob:spectral-necromancer') {
      if (visible && this.distance(mob.pos, hero.pos) <= 4 && !this.w.mobs.some(entry => entry.active && entry.summonerId === mob.id)) this.necromancerSummon(mob)
      this.spend(mob, 1)
      return
    }
    if (mob.typeId === 'mob:guard' && !mob.chainsUsed && visible && this.distance(mob.pos, hero.pos) > 1 && this.guardChain(mob, hero)) {
      mob.chainsUsed = true
      this.spend(mob, 1)
      return
    }
    if (mob.typeId === 'mob:dm100' && visible && this.distance(mob.pos, hero.pos) > 1 && this.magicBoltHits(mob.pos, hero.pos)) {
      this.dm100Zap(mob, hero)
      this.spend(mob, 1)
      return
    }
    // `ChampionEnemy.Projecting/Giant.canAttackWithExtraReach`: 4/2 cells when
    // an unobstructed LOS path reaches the target; every other mob stays at 1.
    const championReach = mob.championType ? championExtraReach(mob.championType) : 0
    const statueWeapon = isStatueMob(mob.typeId) ? mob.statueWeapon : undefined
    const statueReach = statueWeapon
      ? (this.dep.definitions.get(statueWeapon.typeId) as ItemDefinition | undefined)?.weapon?.reach ?? 1
      : 1
    const range = Math.max(
      statueReach,
      mob.goo && mob.goo.pumpedUp > 0 ? 2 : 1,
      championReach,
    )
    const gooPumpedProjectile = (() => {
      if (!mob.goo || mob.goo.pumpedUp <= 0 || this.distance(mob.pos, hero.pos) > 2) return null
      const map = this.map()
      const occupied = new Set(this.occupied())
      const flags = BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID | BallisticaFlags.IGNORE_SOFT_SOLID
      const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit, hasChar: (cell: number) => occupied.has(cell) }
      return ballistica(mob.pos, hero.pos, flags, world).collisionPos === hero.pos
        && ballistica(hero.pos, mob.pos, flags, world).collisionPos === mob.pos
    })()
    const tricksterRanged = mob.typeId === 'mob:gnoll-trickster' && this.distance(mob.pos, hero.pos) > 1
      && this.magicBoltHits(mob.pos, hero.pos)
    const fallbackAttack = gooPumpedProjectile ?? (this.distance(mob.pos, hero.pos) <= range && (range === 1 || (this.dep.lineOfSight(this.map(), mob.pos, hero.pos) && this.dep.lineOfSight(this.map(), hero.pos, mob.pos))))
    const canAttack = visible && (mob.typeId === 'mob:gnoll-guard'
      ? this.gnollGuardCanAttack(mob, hero)
      : mob.typeId === 'mob:gnoll-exile'
        ? this.gnollExileCanAttack(mob, hero)
        : tricksterRanged || fallbackAttack)
    if (canAttack) {
      if (mob.typeId === 'mob:dm300' && mob.dm300Supercharged) {
        const stats = this.stats() as { bossChallengeFailed?: Record<string, boolean> }
        stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '15': true }
      }
      mob.target = hero.pos
      if (mob.goo) {
        const decision = gooAttackDecision(mob, this.random)
        mob.goo.pumpedUp = decision.pumpedUp
        if (!decision.attack) { this.emit('attack', mob, hero, { stage: 'windup', pumpedUp: decision.pumpedUp }); this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w)); return }
        // `Goo.damageRoll` and `Goo.attack` each penalise a pumped attack once:
        // a hit clears `pumpedUp` in `damageRoll`, a miss in `attack`. Resolving
        // the attack here means exactly one -100 either way.
        if (mob.goo.pumpedUp > 0) { const stats = this.stats() as { bossChallengeQualified?: boolean; bossChallengeFailed?: Record<string, boolean> }; stats.bossChallengeQualified = false; stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '5': true }; this.addBossScore(0, -100) }
      }
      this.attack(mob, hero); this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w)); return
    }
    // DM-201 is IMMOVABLE: it can melee an adjacent hero but never walks.
    if (mob.typeId === 'mob:dm201') { this.spend(mob, 1); return }
    if (visible) mob.target = hero.pos
    const step = mob.target === null ? null : this.crystalGuardianNextStep(mob, mob.target)
    if (mob.goo) mob.goo.pumpedUp = 0
    if (step !== null && this.mobTravel(mob, step)) { this.spend(mob, this.dep.actionDelay(mob, 'move', this.w)); return }
    // `Mob.Hunting.handleUnreachableTarget`: re-choose once; if the choice
    // differs, retry the attack/step in this same turn (upstream recurses
    // through `act` once). Otherwise wait and drop to WANDERING when the
    // enemy is out of sight.
    const reconsidered = chooseEnemyTargetImpl.call(this, mob, hero, true)
    if (reconsidered.enemy.id !== mob.enemyId) {
      mob.enemyId = reconsidered.enemy.id
      mob.target = reconsidered.enemy.pos
      mob.enemySeen = reconsidered.visible
      if (reconsidered.visible && this.distance(mob.pos, reconsidered.enemy.pos) <= 1) {
        this.attack(mob, reconsidered.enemy)
        this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
        return
      }
      const retryStep = this.crystalGuardianNextStep(mob, reconsidered.enemy.pos)
      if (retryStep !== null && this.mobTravel(mob, retryStep)) {
        this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
        return
      }
    }
    this.spend(mob, 1)
    if (!enemyVisible) { mob.ai = 'wandering'; mob.target = null }
  }

/**
   * `Mob.chooseEnemy` while `Amok` is active: prefer the nearest visible enemy
   * mob, then the hero, then no target. Upstream also considers ally mobs; this
   * port currently has no ally characters.
   */
export function amokTargetImpl(this: Engine, mob: Mutable<MobState>): Mutable<CharState> | null {
    const width = this.map().width
    const visible = (actor: CharState) => actor.active && actor.hp > 0 && actor.levelId === this.w.currentLevelId
      && actor.invisible === 0 && !!mob.fieldOfView[actor.pos]
    let best: Mutable<MobState> | null = null
    let bestDistance = Infinity
    for (const other of this.w.mobs) {
      if (other.id === mob.id || other.alignment !== 'enemy' || !visible(other)) continue
      const dx = other.pos % width - mob.pos % width
      const dy = Math.floor(other.pos / width) - Math.floor(mob.pos / width)
      const distance = dx * dx + dy * dy
      if (distance < bestDistance || (distance === bestDistance && best !== null && other.id < best.id)) {
        best = other
        bestDistance = distance
      }
    }
    if (best) return best
    return visible(this.w.hero) ? this.w.hero : null
  }

/** `GnollGuard.hasSapper`: a stale id or a living actor of another type grants no armor. */
export function gnollGuardSapperImpl(this: Engine, guard: MobState): MobState | null {
    return findGnollGuardSapper(guard.gnollGuardSapperId, this.w.mobs)
  }

/** GnollGuard's spear cannot curve around terrain or another character. */
export function gnollGuardCanAttackImpl(this: Engine, guard: MobState, target: CharState): boolean {
    if (this.distance(guard.pos, target.pos) > 2) return false
    const world = this.ballisticaWorld()
    return ballistica(guard.pos, target.pos, BallisticaFlags.PROJECTILE, world).collisionPos === target.pos
      && ballistica(target.pos, guard.pos, BallisticaFlags.PROJECTILE, world).collisionPos === guard.pos
  }

/**
 * `GnollExile.Passive`/`Wandering` (`GnollExile.java` L146-L204 plus
 * `Mob.Wandering` L1310-L1355). Upstream clears `alerted` at the top of
 * `Mob.act` before dispatching the state; the port keeps the flag, so it is
 * read and cleared here. A NEGATIVE buff promotes the exile to WANDERING for
 * free (`Passive.act` returns true without spending). While passive it must not
 * draw the generic detection `Float()`; only `randomDestination` rolls RNG.
 */
export function gnollExileTurnImpl(this: Engine, mob: Mutable<MobState>, hero: Mutable<CharState>, visible: boolean): void {
    const justAlerted = mob.alerted
    mob.alerted = false
    const debuffed = mob.buffIds.some(id => {
      const buff = this.w.actors.find(actor => actor.id === id && actor.active)
      return buff !== undefined && NEGATIVE_MOB_BUFFS.has(buff.typeId)
    })
    if (debuffed) { mob.ai = 'wandering'; return }
    const seen = mob.fieldOfView[hero.pos] && this.map().heroFov[mob.pos]
    if (seen) {
      if ((mob.seenNotifyCooldown ?? 0) <= 0) this.emit('log', mob, hero, { action: 'gnoll-exile-seen-passive', messageKey: 'actors.mobs.gnollexile.seen_passive' }, mob.pos, hero.pos)
      mob.seenNotifyCooldown = 30
    } else {
      mob.seenNotifyCooldown = (mob.seenNotifyCooldown ?? 0) - 1
    }
    if (visible && justAlerted) {
      if (this.map().heroFov[mob.pos]) this.emit('log', mob, hero, { action: 'gnoll-exile-seen-aggro', messageKey: 'actors.mobs.gnollexile.seen_aggro' }, mob.pos, hero.pos)
      // `Mob.Wandering.noticeEnemy`: no tick cost, HUNTING starts next act.
      mob.enemySeen = true
      mob.enemyId = hero.id
      mob.ai = 'hunting'
      mob.target = hero.pos
      mob.alerted = true
      this.emit('buff', mob, hero, { action: 'notice' }, mob.pos, hero.pos)
      return
    }
    // `Mob.Wandering.continueWandering`.
    mob.enemySeen = false
    const step = mob.target === null ? null : this.crystalGuardianNextStep(mob, mob.target)
    if (step !== null && this.mobTravel(mob, step)) { this.spend(mob, this.dep.actionDelay(mob, 'move', this.w)); return }
    mob.target = this.randomDestination(mob)
    this.spend(mob, 1)
}

/**
 * `GnollExile.canAttack` (L74-L96): adjacent always; within 2 cells only when
 * the upstream `PathFinder.buildDistanceMap(enemy.pos, passable, 2)` reaches
 * the exile through non-solid tiles. `passable[ch.pos] = ch == this` marks
 * every other character's tile as blocked. `super.canAttack` is adjacency.
 * `occupied()` is level-scoped, while upstream `Actor.chars()` is global: a
 * character on another level no longer blocks the map (accepted deviation).
 */
export function gnollExileCanAttackImpl(this: Engine, mob: MobState, target: CharState): boolean {
    if (this.distance(mob.pos, target.pos) <= 1) return true
    if (this.distance(mob.pos, target.pos) > 2) return false
    const map = this.map()
    const passable = map.solid.map(solid => !solid)
    for (const cell of this.occupied(mob.id)) passable[cell] = false
    passable[mob.pos] = true
    return distanceMap(map.width, map.height, target.pos, passable, 2)[mob.pos]! <= 2
}

/** One `Amok` action: attack within the mob's reach, otherwise approach. */
export function amokTurnImpl(this: Engine, mob: Mutable<MobState>, target: Mutable<CharState>): void {
    mob.enemyId = target.id
    mob.enemySeen = true
    if (mob.typeId === 'mob:crystal-wisp' && this.distance(mob.pos, target.pos) > 1 && this.magicBoltHits(mob.pos, target.pos)) { this.crystalWispZap(mob, target); return }
    if (mob.typeId === 'mob:gnoll-sapper') { this.gnollSapperHunt(mob, target, true); return }
    mob.target = target.pos
    if (mob.typeId === 'mob:gnoll-guard' ? this.gnollGuardCanAttack(mob, target) : this.distance(mob.pos, target.pos) <= 1) {
      this.attack(mob, target)
      this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
      return
    }
    const occupied = this.occupied(mob.id)
    const step = this.dep.nextStep(this.map(), mob.pos, target.pos, occupied)
    if (step !== null && !occupied.includes(step)) {
      this.move(mob, step)
      this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
      return
    }
    this.spend(mob, 1)
  }

/**
   * `Mob.chooseEnemy` aggression branch: the current enemy is kept when it is
   * marked, otherwise the first visible marked character in actor order.
   */
export function aggressionTargetImpl(this: Engine, mob: Mutable<MobState>): Mutable<CharState> | null {
    const chars: Mutable<CharState>[] = [this.w.hero, ...this.w.mobs]
    const current = mob.enemyId !== null ? chars.find(entry => entry.id === mob.enemyId) : undefined
    if (current && current.id !== mob.id && current.active && current.hp > 0 && current.levelId === mob.levelId
      && mob.fieldOfView[current.pos] && this.hasBuff(current, AGGRESSION_ACTOR_TYPE_ID)) {
      return current
    }
    for (const ch of chars) {
      if (ch.id === mob.id || !ch.active || ch.hp <= 0 || ch.levelId !== mob.levelId) continue
      if (mob.fieldOfView[ch.pos] && this.hasBuff(ch, AGGRESSION_ACTOR_TYPE_ID)) return ch
    }
    return null
  }

/** `Buff.prolong(ch, Aggression.class, 20f)`; Sheep/Sentry `add()` returns false. */
export function attachAggressionImpl(this: Engine, target: Mutable<CharState>): void {
    if (target.typeId === 'mob:sheep' || target.typeId === 'mob:sentry' || this.isCleansed(target)) return
    // `Shopkeeper.add`: negative buffs trigger processHarm then refuse to attach.
    if (isShopkeeperType(target.typeId)) { this.shopkeeperHarm(target as Mutable<MobState>); return }
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === AGGRESSION_ACTOR_TYPE_ID
      && actor.components[0]?.data.targetId === target.id)
    if (existing) {
      // `Buff.postpone(20)`: a fresh instance refreshes to 20 turns from now.
      existing.components[0]!.data.left = AGGRESSION_DURATION
      this.emit('buff', target, null, { action: 'aggression-refresh', turns: existing.components[0]!.data.left }, target.pos, target.pos)
      return
    }
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId: AGGRESSION_ACTOR_TYPE_ID, kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now,
      priority: -30, active: true,
      components: [{ typeId: AGGRESSION_COMPONENT_ID, version: 1, data: { targetId: target.id, left: AGGRESSION_DURATION } }],
    }
    this.w.actors.push(buff)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'aggression', turns: AGGRESSION_DURATION }, target.pos, target.pos)
  }

/**
   * `Aggression.detach`: enemy-to-enemy aggro involving the marked character is
   * cleared (the marked mob itself keeps no stale target).
   */
export function resetAggressionAggroImpl(this: Engine, target: Mutable<CharState>): void {
    if (target.kind !== 'mob' || target.hp <= 0) return
    const targetMob = target as Mutable<MobState>
    const targetEnemy = targetMob.enemyId !== null ? this.w.mobs.find(mob => mob.id === targetMob.enemyId) : undefined
    for (const mob of this.w.mobs) {
      if (mob.id === target.id || !mob.active) continue
      if (mob.enemyId !== target.id && targetEnemy?.id !== mob.id) continue
      mob.enemyId = null
      if (mob.ai === 'hunting') { mob.ai = 'wandering'; mob.target = null }
    }
  }

/** `Char.damage`-independent MagicalSleep attachment: `state = SLEEPING`, `paralysed++`. */
export function attachMagicalSleepImpl(this: Engine, mob: Mutable<MobState>): void {
    if (mob.typeId === 'mob:sheep' || mob.typeId === 'mob:sentry' || isShopkeeperType(mob.typeId)) return
    if (SLEEP_IMMUNE_MOB_TYPE_IDS.has(mob.typeId)) return
    if (mob.alignment === 'ally' && mob.hp === mob.ht) return
    mob.ai = 'sleeping'
    mob.target = null
    mob.enemySeen = false
    mob.alerted = false
    mob.paralysed += 1
    this.emit('buff', mob, this.w.hero, { action: 'magical-sleep' }, mob.pos, this.w.hero.pos)
  }

/** `Buff.affect(ch, Terror.class, 20f).object = curUser.id()`, without prolonging. */
export function affectTerrorImpl(this: Engine, mob: Mutable<MobState>, turns = TERROR_DURATION): void {
    turns = resistedBuffDuration(mob.typeId, 'terror', turns)
    if (mob.typeId === 'mob:sheep' || mob.typeId === 'mob:sentry' || this.isCleansed(mob)) return
    if (isShopkeeperType(mob.typeId)) { this.shopkeeperHarm(mob); return }
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === TERROR_ACTOR_TYPE_ID
      && actor.components[0]?.data.targetId === mob.id)
    if (existing) {
      const state = readTerrorData(existing.components[0]!.data)
      if (!state) return
      existing.components[0] = terrorComponent({ ...state, left: Math.max(state.left, turns), object: this.w.hero.id }) as Mutable<ComponentState>
    } else {
      const buff = this.ensureBuffActor(mob, TERROR_ACTOR_TYPE_ID, terrorComponent({
        targetId: mob.id, left: TERROR_DURATION, object: this.w.hero.id,
      }))
      buff.components[0] = terrorComponent({ targetId: mob.id, left: turns, object: this.w.hero.id }) as Mutable<ComponentState>
    }
    mob.ai = 'fleeing'
    mob.target = null
    mob.enemySeen = true
    mob.alerted = true
  }

/** `StoneOfClairvoyance.activate`: radius-20 diamond from `ShadowCaster.rounding`. */
export function stoneOfClairvoyanceImpl(this: Engine, cell: Cell): void {
    const map = this.map() as Mutable<MapState>
    const width = map.width
    const cx = cell % width
    const cy = Math.floor(cell / width)
    const rounding = FOV_ROUNDING[CLAIRVOYANCE_DISTANCE]!
    let mapped = 0
    let secrets = 0
    for (let y = Math.max(0, cy - CLAIRVOYANCE_DISTANCE); y <= Math.min(map.height - 1, cy + CLAIRVOYANCE_DISTANCE); y++) {
      const dy = Math.abs(cy - y)
      let left: number
      if (rounding[dy]! < dy) left = cx - rounding[dy]!
      else {
        left = CLAIRVOYANCE_DISTANCE
        while (rounding[left]! < rounding[dy]!) left--
        left = cx - left
      }
      let right = Math.min(width - 1, cx + cx - left)
      left = Math.max(0, left)
      for (let curr = left + y * width; curr <= right + y * width; curr++) {
        ;(map.mapped as boolean[])[curr] = true
        mapped++
        const terrain = map.terrain[curr] ?? Terrain.WALL
        if ((terrainFlags(terrain) & TerrainFlag.SECRET) !== 0) {
          const inFov = !!map.heroFov[curr]
          this.setTerrain(curr, discoverTerrain(terrain))
          secrets++
          if (inFov) this.emit('terrain', this.w.hero, null, { action: 'secret-revealed', cell: curr }, this.w.hero.pos, curr)
        }
      }
    }
    this.emit('terrain', this.w.hero, null, { action: 'clairvoyance', cell, cells: mapped, secrets }, this.w.hero.pos, cell)
  }

/** `StoneOfFlock.activate`: PathFinder distance 2, Sheep lifespan 8±2. */
export function stoneOfFlockImpl(this: Engine, cell: Cell): void {
    const map = this.map()
    const width = map.width
    const distances = new Map<number, number>([[cell, 0]])
    const queue: number[] = [cell]
    while (queue.length > 0) {
      const current = queue.shift()!
      const distance = distances.get(current)!
      if (distance >= 2) continue
      for (const offset of neighbours4(width)) {
        const next = current + offset
        if (next < 0 || next >= map.terrain.length || distances.has(next) || map.solid[next]) continue
        distances.set(next, distance + 1)
        queue.push(next)
      }
    }
    const occupied = new Set(this.occupied())
    const spawned: number[] = []
    const spawnedCells: number[] = []
    for (const spawn of [...distances.keys()].sort((a, b) => a - b)) {
      if (occupied.has(spawn) || map.pit[spawn]) continue
      const mob = clone(this.dep.createMob('mob:sheep', this.w.scheduler.nextActorId++, map, spawn, this.random)) as Mutable<MobState>
      mob.ai = 'passive'
      mob.sheepLifespan = 8
      mob.time = Math.fround(this.w.scheduler.now + 8 + this.random.Float(-2, 2))
      this.w.mobs.push(mob)
      map.mobIds.push(mob.id)
      this.w.scheduler.actorOrder.push(mob.id)
      occupied.add(spawn)
      spawned.push(mob.id)
      spawnedCells.push(spawn)
    }
    this.emit('buff', this.w.hero, null, { action: 'stone-flock', cell, mobIds: spawned, cells: spawnedCells }, cell, cell)
  }

/** `StoneOfShock.activate`: distance-2 paralysis and one wand charge per hit. */
export function stoneOfShockImpl(this: Engine, cell: Cell): void {
    // `StoneOfShock.activate` plays LIGHTNING before it builds the distance map;
    // the second LIGHTNING follows the arcs only when at least one char was hit.
    this.emit('terrain', this.w.hero, null, { action: 'stone-shock', phase: 'cast', cell, targets: [] }, cell, cell)
    const map = this.map()
    const width = map.width
    const distances = new Map<number, number>([[cell, 0]])
    const queue: number[] = [cell]
    while (queue.length > 0) {
      const current = queue.shift()!
      const distance = distances.get(current)!
      if (distance >= 2) continue
      for (const offset of neighbours4(width)) {
        const next = current + offset
        if (next < 0 || next >= map.terrain.length || distances.has(next) || map.solid[next]) continue
        distances.set(next, distance + 1)
        queue.push(next)
      }
    }
    let hits = 0
    const targets: number[] = []
    for (const current of distances.keys()) {
      const target = this.actorAt(current)
      if (target) targets.push(target.pos)
      if (!target) continue
      // NEGATIVE buff attach against a Shopkeeper calls processHarm and is
      // refused; Sheep/Sentry `add()` refuses every buff but still count as a hit.
      if (isShopkeeperType(target.typeId)) {
        this.shopkeeperHarm(target as Mutable<MobState>)
        hits++
        continue
      }
      if (target.typeId === 'mob:sheep' || target.typeId === 'mob:sentry') { hits++; continue }
      target.paralysed = Math.max(target.paralysed, 1)
      this.emit('buff', target, null, { action: 'shock-paralysis', turns: target.paralysed }, target.pos, cell)
      hits++
    }
    if (hits > 0) this.chargeWands(1 + hits)
    this.emit('terrain', this.w.hero, null, { action: 'stone-shock', phase: 'effect', cell, hits, targets }, cell, cell)
  }

export function revealMimicImpl(this: Engine, mob: Mutable<MobState>): void {
    if (mob.alignment !== 'neutral') return
    mob.alignment = 'enemy'
    mob.ai = 'hunting'
    mob.target = this.w.hero.pos
    mob.enemySeen = true
    mob.alerted = true
    this.emit('buff', mob, this.w.hero, { action: 'mimic-reveal', typeId: mob.typeId }, mob.pos, this.w.hero.pos)
  }

/**
 * `CrystalMimic.Fleeing.escaped()`: the mimic is destroyed once it is out of
 * sight and at least 6 cells away. `Mob.destroy` removes the actor without a
 * kill, XP or loot; its carried items vanish with it.
 */
export function mimicEscapesImpl(this: Engine, mimic: Mutable<MobState>): void {
    const id = mimic.carriedItemId
    if (id) {
      const item = this.w.items.find(entry => entry.id === id)
      if (item) this.emit('item', mimic, null, { action: 'mimic-escape', typeId: item.typeId, itemId: id }, mimic.pos, null)
      this.w.items = this.w.items.filter(entry => entry.id !== id)
    }
    mimic.carriedItemId = null
    this.despawnMob(mimic)
  }

export function thiefEscapeImpl(this: Engine, thief: Mutable<MobState>): void {
    // `Thief.Fleeing.escaped()`: teleport to a room respawn cell outside the
    // hero's FOV and at least ~10 cells away before dropping the stolen item.
    const map = this.map()
    const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
    if (generation) {
      const rooms = parseRoomSummaries(generation.data.rooms).map(room => ({ ...room }))
      if (rooms.length > 0) {
        const large = this.charProperties(thief).includes('LARGE')
        const facts = {
          width: map.width,
          height: map.height,
          terrain: map.terrain,
          passable: map.passable,
          solid: map.solid,
          water: map.water,
          heroFov: map.heroFov,
          plantCells: new Set((map.plants ?? []).map(plant => plant.pos)),
          toxicGasCells: new Set((map.hazards ?? []).filter(hazard => hazard.kind === 'toxic-gas').flatMap(hazard => hazard.cells)),
          eternalFireCells: new Set((map.hazards ?? []).filter(hazard => hazard.kind === 'fire').flatMap(hazard => hazard.cells)),
          exitCell: map.transitions.find(transition => transition.kind === 'exit')?.centerCell ?? map.transitions.find(transition => transition.kind === 'exit')?.cells[0] ?? -1,
          emptySp: Terrain.EMPTY_SP,
          openSpace: large ? blastWaveOpenSpace(map.width, map.height, map.solid) : null,
        }
        const cell = thiefEscapeCell(rooms, facts, this.random, candidate => this.charAtCell(candidate) !== null, large, thief.pos, (a, b) => this.distance(a, b))
        if (cell >= 0) {
          const from = thief.pos
          thief.previousPos = from
          thief.pos = cell
          this.emit('move', thief, null, { action: 'thief-escape-teleport', from, to: cell }, from, cell)
        }
      }
    }
    const id = thief.carriedItemId
    if (id) {
      const item = this.w.items.find(entry => entry.id === id)
      if (item) this.emit('item', thief, null, { action: thief.typeId === 'mob:crystal-mimic' ? 'mimic-escape' : 'thief-escape', typeId: item.typeId, itemId: id }, thief.pos, null)
      this.w.items = this.w.items.filter(entry => entry.id !== id)
    }
    thief.carriedItemId = null
    thief.ai = 'wandering'
    thief.target = null
    this.spend(thief, 1)
  }

export function dropThiefItemImpl(this: Engine, thief: Mutable<MobState>): void {
    const id = thief.carriedItemId
    if (!id) return
    const item = this.w.items.find(entry => entry.id === id)
    if (item) {
      ;(item as Mutable<ItemState>).location = { kind: 'heap', levelId: this.w.currentLevelId, cell: thief.pos }
      let heap = this.map().heaps.find(entry => entry.cell === thief.pos)
      if (!heap) { heap = { cell: thief.pos, type: 'heap', seen: !!this.map().heroFov[thief.pos], autoExplored: true, itemIds: [], components: [] }; this.map().heaps.push(heap) }
      ;(heap.itemIds as string[]).unshift(id)
      // `Thief.rollToDropLoot`: the dropped ShatteredPot re-anchors its bees.
      if (item.typeId === 'item:shattered-pot') dropPotImpl.call(this, item as Mutable<ItemState>, thief.id, thief.pos)
      this.emit('item', thief, null, { action: thief.typeId === 'mob:crystal-mimic' ? 'mimic-drop' : 'thief-drop', itemId: id, typeId: item.typeId }, thief.pos, thief.pos)
    }
    thief.carriedItemId = null
  }
