/**
 * Command dispatch, save/snapshot, map helpers, momentum and dev commands — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { ITEM_IDS } from './content-ids'
import { challengesMaskFromWorld, championMobsFromWorld, CHAMPION_STATE_COMPONENT, championStateComponent } from './engine'
import { isChallenged, CHAMPION_TYPES, rollForChampion, growingChampionMultiplier, CHAMPION_TYPE_DEFINITIONS } from './challenges'
import { type Mutable, type ComponentState, type MobState, type SaveEnvelope, type WorldState, type ReplayData, REPLAY_FORMAT, CONTRACT_VERSION, type EngineInput, type CommandResult, type GameCommand, type DomainEvent, type CharState, type JsonObject, type ActorState, type HeroState, type Cell, type MapState, type ItemState, type RunStatistics } from './contracts'
import { championMobKindFor } from './content-mobs'
import { clone, RuleError, canonical, requireRule, isRecord } from './validation'
import { errorResult } from './engine-save'
import { GameRandom } from './random'
import { berserkerRageDecay, weaponChargeCap, monkAttackCost, magesStaffReachBonus } from './subclass'
import { BRAWLERS_STANCE_ACTOR_TYPE_ID } from './brawlers-stance'
import { ARMOR_CHARGE_MAX, ARMOR_CHARGE_PER_TURN, ARMOR_ABILITY_COMMANDS } from './class-armor'
import { type ItemDefinition } from './content'
import { pointsInTalent, type TalentId, TALENT_DEFINITIONS, talentImplemented, canUpgradeTalent, upgradedTalents, searchRadius, searchIsCircular } from './talents'
import { DREAD_ACTOR_TYPE_ID, FORESIGHT_ACTOR_TYPE_ID, FORESIGHT_DISTANCE } from './exotic-scrolls'
import { spendTime } from './scheduler'
import { deferredTick } from './viscosity'
import { Terrain } from './terrain'
import { canHeroSelfTrample, heroSelfTrample, type PlantSeedKind } from './plants'
import { MOMENTUM_ACT_PRIORITY, momentumToComponent, type MomentumState, momentumFromComponent, momentumGainStack, momentumPostponeTime, momentumAct, readRogueTalentsFromRecord } from './rogue-subclass'
import { type EnchantProcContext, tickCrystalRepair as tickCrystalRepairImpl, tickConservedDamage as tickConservedDamageImpl } from './enchant-procs'
import { readScroll as readScrollImpl, shatterPotion as shatterPotionImpl } from './engine-items'
import { earthGuardianTurn as earthGuardianTurnImpl } from './engine-ai'
import { type AttackOptions } from './combat'
import { type ComboMoveId } from './gladiator'
import { type AttackOutcome } from './engine-constants'
import { attackImpl, damageImpl } from './engine-combat'
import { type BombContext, throwBomb, snuffBombFuse, type BombFuse, nextBombFuse, detonateDueBombs } from './engine-bombs'
import { shopBuyPrice, itemValue } from './item-value'
import { type ShopContext, sell, buyback, steal as stealFromShop, restockImpShop, shopkeeperHarm, isImpShopkeeperType } from './engine-shop'
import { addCustomNoteToSystems, editCustomNoteInSystems, removeCustomNoteFromSystems } from './notes'
import { emptyJournalState, journalStateFromSystems, markRead, writeJournalStateToSystems, JOURNAL_DOCUMENT_REGISTRY } from './journal-state'
import { isJournalDocument } from './journal-pages'

/** `Dungeon.challenges` for this run, read from the persisted codec. */
export function challengeMaskImpl(this: Engine): number { return challengesMaskFromWorld(this.w) }

/** `Dungeon.isChallenged(bit)`. */
export function hasChallengeImpl(this: Engine, bit: number): boolean { return isChallenged(this.challengeMask(), bit) }

export function championMobsToChampionImpl(this: Engine): number { return championMobsFromWorld(this.w) }

export function setChampionMobsToChampionImpl(this: Engine, value: number): void {
    const index = this.w.systems.findIndex(entry => entry.typeId === CHAMPION_STATE_COMPONENT)
    const component = championStateComponent(value) as Mutable<ComponentState>
    if (index >= 0) this.w.systems[index] = component
    else (this.w.systems as Mutable<ComponentState>[]).push(component)
  }

/**
   * `ChampionEnemy.rollForChampion` for an out-of-generation `Level.createMob`.
   * The always-drawn type roll comes from `drawMobFromRotation`; this applies
   * the counter/depth-gate/wake rules and persists the new counter.
   */
export function applyChampionRollImpl(this: Engine, mob: Mutable<MobState>, rolledType: string, scalingDepth: number): boolean {
    if (!(CHAMPION_TYPES as readonly string[]).includes(rolledType)) return false
    const type = rolledType as (typeof CHAMPION_TYPES)[number]
    const result = rollForChampion({
      mask: this.challengeMask(),
      mobsToChampion: this.championMobsToChampion(),
      scalingDepth,
      mobKind: championMobKindFor(mob.typeId),
      mobPassive: mob.ai === 'passive',
      typeRoll: Math.max(0, CHAMPION_TYPES.indexOf(type)),
    })
    this.setChampionMobsToChampion(result.mobsToChampion)
    if (!result.applied) return false
    mob.championType = result.rolledType
    mob.championMultiplier = growingChampionMultiplier(0)
    mob.championActs = 0
    if (result.stateChanged) mob.ai = 'wandering'
    this.emit('buff', mob, null, {
      action: 'champion', champion: result.rolledType,
      color: CHAMPION_TYPE_DEFINITIONS[result.rolledType].color,
      rays: CHAMPION_TYPE_DEFINITIONS[result.rolledType].rays,
    }, mob.pos, mob.pos)
    return true
  }

export function checkpointImpl(this: Engine): SaveEnvelope { return clone(this.saveData) }

export function resetInitialImpl(this: Engine): void { this.initial = this.checkpoint() }

export function snapshotImpl(this: Engine): WorldState { return clone(this.w) }

export function exportReplayImpl(this: Engine): ReplayData { return clone({ format: REPLAY_FORMAT, schemaVersion: CONTRACT_VERSION, initialSave: this.initial, entries: this.entries }) }

export function saveImpl(this: Engine) {
    if (!['awaiting-command', 'ended'].includes(this.w.phase.kind) && !(this.w.phase.kind === 'awaiting-selection' && this.w.phase.request.kind === 'confirmation' && this.w.phase.request.miningTransition)) return errorResult(new RuleError('unsafe-save', 'Save requires a stable command boundary'))
    return { ok: true as const, save: this.checkpoint() }
  }

export function nextItemIdImpl(this: Engine): string { return `item:${this.saveData.payload.nextItemSequence++}` }

export function recordImpl(this: Engine, input: EngineInput, result: CommandResult) {
    this.entries.push(clone({ sequence: this.entries.length + 1, input, ok: result.ok, errorCode: result.ok ? null : result.error.code, revision: this.w.revision, stateDigest: canonical(this.saveData.payload) }) as Mutable<ReplayData['entries'][number]>)
    return result
  }

export function acknowledgeImpl(this: Engine, token: string): CommandResult {
    // This version resolves all rule work synchronously and does not issue presentation tickets.
    const result: CommandResult = { ...errorResult(new RuleError('stale-token', 'No presentation ticket is pending')), state: this.snapshot() }
    return this.record({ kind: 'acknowledge', token }, result)
  }

export function dispatchImpl(this: Engine, command: GameCommand): CommandResult {
    const before = clone(this.saveData)
    this.events = []
    try {
      requireRule(isRecord(command) && typeof command.id === 'string' && command.id.length > 0 && Number.isSafeInteger(command.expectedRevision) && typeof command.type === 'string', 'invalid-command', 'Command requires id, expectedRevision and type')
      requireRule(!this.saveData.payload.acceptedCommandIds.includes(command.id), 'duplicate-command', 'Command id was already accepted')
      requireRule(command.expectedRevision === this.w.revision, 'stale-revision', 'Revision mismatch')
      requireRule(this.w.phase.kind !== 'ended', 'busy', 'Run has ended')
      this.commandId = command.id
      if (this.w.phase.kind === 'awaiting-selection') this.selection(command)
      else {
        requireRule(this.w.phase.kind === 'awaiting-command', 'busy', 'Engine is busy')
        this.command(command)
      }
      // `Item.detachAll` clears a real id once the last reference leaves the
      // hero; a `QuickSlot.convertToPlaceholder` entry written by `consume`
      // has no live item and is kept (dropped, sold or transformed items clear).
      this.pruneQuickslots()
      // Terminal badge-validation hook: every successful command boundary can
      // satisfy a `Badges.validate*` condition (gold pickup, kill, boss death,
      // depth change, item gain, amulet pickup). It only appends ids to the
      // persisted `engine:badges` LOCAL codec and never rolls a condition back.
      this.validateRunBadges()
      this.w.random = clone(this.random.exportState()) as Mutable<WorldState['random']>
      this.w.revision++
      this.saveData.payload.acceptedCommandIds.push(command.id)
      const result: CommandResult = { ok: true, state: this.snapshot(), events: clone(this.events) }
      return this.record({ kind: 'command', command }, result)
    } catch (error) {
      this.saveData = before
      this.random = GameRandom.fromState(before.payload.world.random, { seedSource: () => before.payload.world.seed })
      return this.record({ kind: 'command', command }, { ...errorResult(error), state: this.snapshot() })
    }
  }

export function mapImpl(this: Engine) { return this.w.levels.find(l => l.id === this.w.currentLevelId)! }

export function occupiedImpl(this: Engine, except?: number): number[] { return [this.w.hero, ...this.w.mobs].filter(a => a.active && a.hp > 0 && a.levelId === this.w.currentLevelId && a.id !== except).map(a => a.pos) }

export function validCellImpl(this: Engine, cell: unknown): cell is number { return Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < this.map().terrain.length }

export function distanceImpl(this: Engine, a: number, b: number): number { const width = this.map().width; return Math.max(Math.abs(a % width - b % width), Math.abs(Math.floor(a / width) - Math.floor(b / width))) }

export function emitImpl(this: Engine, type: DomainEvent['type'], actor: CharState | null, target: CharState | null, data: JsonObject = {}, from: number | null = null, to: number | null = null) {
    const id = `event:${this.saveData.payload.nextEventSequence++}`
    this.events.push({ id, commandId: this.commandId, revision: this.w.revision + 1, time: this.w.scheduler.now, type, actorId: actor?.id ?? null, targetId: target?.id ?? null, levelId: this.w.currentLevelId, from, to, data: clone(data) as Mutable<JsonObject> })
    this.w.log.push({ sequence: this.saveData.payload.nextLogSequence++, commandId: this.commandId, time: this.w.scheduler.now, level: type === 'developer' ? 'debug' : 'info', messageKey: `engine.${type}`, args: { ...data, actorId: actor?.id ?? null, targetId: target?.id ?? null } as Mutable<JsonObject> })
  }

/** Persisted `Level.feeling` from the generation component (null when absent). */
export function mapFeelingImpl(this: Engine): string | null {
    const component = this.map().components.find(entry => entry.typeId === 'level:sewer-generation')
    const feeling = component?.data.feeling
    return typeof feeling === 'string' ? feeling : null
  }

export function spendImpl(this: Engine, actor: Mutable<ActorState>, cost: number): void {
    requireRule(Number.isFinite(cost) && cost >= 0, 'unimplemented', 'Invalid action cost')
    // WildMagic's chained wand casts run inside the ability's single turn.
    if (this.suppressWandSpend) return
    if (actor.kind === 'hero') {
      const hero = actor as Mutable<HeroState>
      if (hero.subclass === 'berserker' && (hero.berserkUntil ?? 0) > this.w.scheduler.now && cost > 0 && hero.shielding > 0) {
        hero.shielding = Math.max(0, hero.shielding - Math.ceil(hero.shielding * 0.025))
        if (hero.shielding === 0) { (hero as Mutable<HeroState>).berserkUntil = undefined; (hero as Mutable<HeroState>).berserkRecoveringUntil = this.w.scheduler.now + 100 }
      }
      if (hero.subclass === 'berserker' && cost > 0) {
        if ((hero.rageLossBuffer ?? 0) > 0) (hero as Mutable<HeroState>).rageLossBuffer = (hero.rageLossBuffer ?? 0) - 1
        else if ((hero.rage ?? 0) > 0) { const rage = hero.rage ?? 0; hero.rage = Math.max(0, rage - berserkerRageDecay(rage, hero.hp, hero.ht) * cost) }
      }
      if (hero.armorAbility && cost > 0) hero.armorAbilityCharge = Math.min(ARMOR_CHARGE_MAX, (hero.armorAbilityCharge ?? 0) + ARMOR_CHARGE_PER_TURN * cost * this.armorChargeMultiplier())
      const weaponId = hero.equipment.weapon
      const weaponItem = weaponId ? this.w.items.find(entry => entry.id === weaponId) : undefined
      const weaponDef = weaponItem ? this.dep.definitions.get(weaponItem.typeId) as ItemDefinition | undefined : undefined
      if (hero.heroClass === 'duelist' && weaponDef?.weapon?.weaponClass === 'melee' && cost > 0) {
        const cap = weaponChargeCap(hero.level, hero.subclass === 'champion')
        let charge = hero.weaponCharges ?? 2
        let partial = hero.weaponPartialCharge ?? 0
        if (charge < cap) {
          // `MeleeWeapon.Charger.act`: BrawlersStance halves charge gain, on or off.
          const stancePenalty = this.w.actors.some(entry => entry.active && entry.typeId === BRAWLERS_STANCE_ACTOR_TYPE_ID) ? 0.5 : 1
          partial += (cost / (60 - 1.5 * (cap - charge))) * stancePenalty
        }
        const recharging = pointsInTalent(hero.talents, 'weapon-recharging')
        if (recharging > 0 && this.artifactIsRecharging()) partial += cost / (20 - 5 * recharging)
        while (partial >= 1 && charge < cap) { charge++; partial-- }
        if (charge >= cap) partial = 0
        ;(hero as Mutable<HeroState>).weaponCharges = charge; (hero as Mutable<HeroState>).weaponPartialCharge = partial
      }
    }
    if (actor.kind === 'hero' && (actor as Mutable<HeroState>).viscosityDeferred && (actor as Mutable<HeroState>).viscosityDeferred! > 0) {
      const hero = actor as Mutable<HeroState>
      const pool = hero.viscosityDeferred
      if (pool === undefined) return
      // `Viscosity.DeferedDamage.act`: `(int)(damage*0.1f)`, truncated, never rounded.
      const { tick, left } = deferredTick(pool)
      hero.viscosityDeferred = left
      // The tick is a normal `Char.damage` with a non-Char source, so shielding,
      // tenacity, Endure, thorns, the aura of protection and hero death all
      // apply; `deferred` is the pool left after the tick, which the renderer
      // maps to `FloatingText.DEFERRED`.
      this.damage(hero, tick, null, false, { sourceBuff: 'glyph-viscosity', deferred: left })
      // `DeferedDamage.act`: `Dungeon.fail(this)` then the ondeath log line.
      if (hero.hp <= 0 && this.lastHeroDamageCause === 'glyph-viscosity') {
        this.emit('log', hero, null, { action: 'glyph-viscosity-ondeath', messageKey: 'items.armor.glyphs.viscosity$defereddamage.ondeath' }, hero.pos, hero.pos)
      }
    }
    const slowed = (actor.kind === 'hero' || actor.kind === 'mob') && this.w.actors.some(a => a.active && (a.typeId === 'buff:cripple' || a.typeId === 'buff:chill' || a.typeId === 'buff:slow') && a.components[0]?.data.targetId === actor.id)
    const hasted = (actor.kind === 'hero' || actor.kind === 'mob') && this.hasBuff(actor, 'buff:haste')
    // `Char.speed()`: Stamina multiplies speed by 1.5, so it divides the action
    // cost. It stacks with the existing haste/cripple branches.
    const stamina = (actor.kind === 'hero' || actor.kind === 'mob') && this.hasBuff(actor, 'buff:stamina')
    const supercharged = actor.kind === 'mob' && actor.typeId === 'mob:dm300' && (actor as unknown as MobState).dm300Supercharged
    // `Dread` doubles `Char.speed()`, so it halves this action's time cost.
    const dreaded = actor.kind === 'mob' && this.hasBuff(actor, DREAD_ACTOR_TYPE_ID)
    let spent = supercharged ? cost * 0.5 : hasted && !slowed ? cost * 0.5 : slowed && !hasted ? cost * 2 : cost
    if (stamina) spent = spent / 1.5
    if (dreaded) spent = spent * 0.5
    // Guardian movement includes Char.speed explicitly; Cripple affects speed,
    // not recovery/attack spend. Slow/Chill remain `Char.spend` time-scale
    // effects (`if (Slow) ... else if (Chill) ...`), so they never stack.
    if (actor.typeId === 'mob:crystal-guardian') spent = this.hasBuff(actor as unknown as CharState, 'buff:chill') || this.hasBuff(actor as unknown as CharState, 'buff:slow') ? cost * 2 : cost
    // `Char.spend` applies timeScale and then delegates to `spendConstant`.
    this.spendConstant(actor, spent)
  }

/**
 * `Char.spendConstant`: time-freeze and TimeBubble swallow the action's
 * constant entirely; otherwise the actor's clock advances by exactly `time`.
 * Overridden `Hero.spend` bookkeeping (talent trackers, armor charge, weapon
 * charges) belongs in `spendImpl` and must not run for a resting constant.
 */
export function spendConstantImpl(this: Engine, actor: Mutable<ActorState>, time: number): void {
    requireRule(Number.isFinite(time) && time >= 0, 'unimplemented', 'Invalid action cost')
    if (time <= 0) return
    // `Char.spendConstant` checks TimekeepersHourglass.timeFreeze before the
    // Swiftthistle TimeBubble; the frozen hero never advances scheduler time.
    if (actor.kind === 'hero' && this.timeFreezeActive()) {
      this.processHourglassTime(time)
      return
    }
    // `Char.spendConstant` drains Swiftthistle's TimeBubble before the actor's
    // time advances; exhausting it detaches and triggers the delayed presses.
    if (this.processTimeBubble(actor, time)) return
    actor.time = spendTime(actor.time, time)
    if (actor.kind === 'hero') tickInvisibilityTalentsImpl.call(this, actor as Mutable<HeroState>, time)
  }

/**
 * `Preparation` and `Talent.ProtectiveShadowsTracker` are buff actors upstream,
 * so they advance with any elapsed hero time (including `wait`/`rest`), not only
 * with action spends.
 */
function tickInvisibilityTalentsImpl(this: Engine, hero: Mutable<HeroState>, time: number): void {
    const turns = Math.max(1, Math.round(time))
    const invisible = (hero.invisible ?? 0) > 0
    if (hero.subclass === 'assassin') {
      // `Preparation.act`: `turnsInvis++` while invisible, detach (reset) otherwise.
      if (invisible) hero.preparation = Math.min(9, (hero.preparation ?? 0) + turns)
      else if ((hero.preparation ?? 0) > 0) hero.preparation = 0
    }
    const points = pointsInTalent(hero.talents, 'protective-shadows')
    if (points <= 0) return
    if (!invisible) { hero.shadowBarrierInc = 0.5; return }
    // `barrierInc` starts at 0.5 and gains `0.5*points` per tick; each full point
    // grants one barrier, capped at `1 + 2*points`.
    const cap = 1 + 2 * points
    let inc = (hero.shadowBarrierInc ?? 0.5) + 0.5 * points * turns
    let gained = 0
    while (inc >= 1 && (hero.shielding ?? 0) + gained < cap) { gained += 1; inc -= 1 }
    if (gained > 0) {
      hero.shielding = (hero.shielding ?? 0) + gained
      this.emit('buff', hero, null, { action: 'protective-shadows', shielding: hero.shielding ?? 0 }, hero.pos, hero.pos)
    }
    hero.shadowBarrierInc = inc
  }

/** `Hero.rest(fullRest)`: attach rest trackers, set the mode, then spend one constant turn. */
export function restHeroImpl(this: Engine, fullRest: boolean): void {
    const hero = this.w.hero
    if (pointsInTalent(hero.talents, 'patient-strike') > 0) (hero as Mutable<HeroState>).patientStrike = true
    if (pointsInTalent(hero.talents, 'hold-fast') > 0) (hero as Mutable<HeroState>).holdFastUntil = this.w.scheduler.now + 1
    this.heroResting = fullRest
    // `rest()` itself already spent one constant turn; the auto-repeat loop
    // continues from the next hero act.
    this.heroRestTurns = 1
    this.refreshVision()
    const map = this.map()
    this.heroRestVisibleIds = new Set(this.w.mobs
      .filter(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.alignment === 'enemy' && map.heroFov[mob.pos])
      .map(mob => mob.id))
    this.spendConstant(hero, 1)
  }

export function commandImpl(this: Engine, c: GameCommand): void {
    if (c.type.startsWith('dev:')) { this.developer(c); return }
    const hero = this.w.hero
    // `MagicalSleep`: `Hero.act` never becomes ready while asleep, so only
    // waiting (which lets the auto-rest advance time) is accepted.
    if (this.hasBuff(hero, 'buff:magical-sleep')) requireRule(c.type === 'wait', 'invalid-target', 'Hero is asleep')
    // `Hero.act`: any selected action clears the transient resting mode.
    if (c.type !== 'wait' && c.type !== 'rest') this.heroResting = false
    // Upstream armor abilities are actions on the equipped ClassArmor item
    // (`ClassArmor.execute(AC_ABILITY)`): unequipping the armor detaches its
    // Charger and makes the ability unreachable. Single dispatch guard here
    // instead of touching each ability implementation.
    if (ARMOR_ABILITY_COMMANDS.has(c.type)) {
      requireRule(this.equippedClassArmor() !== undefined, 'invalid-target', 'Wear class armor to use its armor ability')
    }
    switch (c.type) {
      case 'wait': this.restHero(false); this.emit('log', hero, null, { action: 'wait' }); break
      case 'rest': this.restHero(true); break
      case 'search': this.search(); break
      case 'move': {
        if (this.validCell(c.cell) && this.map().terrain[c.cell] === Terrain.LOCKED_EXIT && this.distance(hero.pos, c.cell) === 1) {
          requireRule(!this.map().locked, 'invalid-target', 'Floor is sealed')
          const key = this.w.items.find(i => i.typeId === 'item:worn-key' && i.location.kind === 'inventory' && i.components.some(part => part.typeId === 'content:key' && part.data.depth === this.map().depth))
          requireRule(key, 'invalid-target', 'A Worn Key for this depth is required')
          this.consume(key); this.setTerrain(c.cell, Terrain.UNLOCKED_EXIT); this.spend(hero, 1)
          this.emit('terrain', hero, null, { action: 'unlock-exit' }, hero.pos, c.cell)
          break
        }
        // Upstream `Hero.actUnlock`/`onOperateComplete`: moving into a locked
        // door spends `Key.TIME_TO_UNLOCK` and consumes an IronKey of this depth.
        const doorTerrain = this.map().terrain[c.cell]
        if (this.validCell(c.cell) && (doorTerrain === Terrain.LOCKED_DOOR || doorTerrain === Terrain.CRYSTAL_DOOR) && this.distance(hero.pos, c.cell) === 1) {
          const keyType = doorTerrain === Terrain.CRYSTAL_DOOR ? 'item:crystal-key' : 'item:iron-key'
          const key = this.depthKey(keyType)
          requireRule(!!key, 'invalid-target', doorTerrain === Terrain.CRYSTAL_DOOR ? 'A Crystal Key for this depth is required' : 'An Iron Key for this depth is required')
          this.consume(key, 'consume')
          this.setTerrain(c.cell, Terrain.DOOR)
          this.spend(hero, 1)
          this.emit('terrain', hero, null, { action: 'unlock-door', cell: c.cell }, hero.pos, c.cell)
          break
        }
        // `Hero.actMove` pit branch: adjacent chasms are handled before the
        // ordinary passability test. A flying hero crosses them freely; a
        // grounded hero, or one whose Levitation is about to expire, gets the
        // `Chasm.heroJump` confirmation instead of moving.
        if (this.validCell(c.cell) && this.map().pit[c.cell] && !this.map().solid[c.cell]
          && this.distance(hero.pos, c.cell) === 1 && !this.occupied(hero.id).includes(c.cell)) {
          const flying = hero.flying || (hero.levitating ?? 0) > 0
          if (!flying || this.heroLevitatesWithinDelay()) { this.openChasmJump(c.cell); break }
          this.heroTravel(c.cell, this.dep.actionDelay(hero, 'move', this.w)); break
        }
        // `Hero.handle` -> `HeroAction.Mine`: carrying a pickaxe is sufficient
        // on the actual MiningLevel; quest completion does not gate digging.
        if (this.validCell(c.cell) && this.map().typeId === 'level:mining' && this.map().branch === 1
          && this.carriedPickaxe() && ([Terrain.WALL, Terrain.WALL_DECO, Terrain.MINE_CRYSTAL, Terrain.MINE_BOULDER] as readonly number[]).includes(this.map().terrain[c.cell]!)) {
          if (this.distance(hero.pos, c.cell) === 1) { this.mineMiningTerrain(c.cell); break }
          // `Hero.actMine` non-adjacent branch: `getCloser(dst)` walks one step
          // toward the wall and keeps the mine action queued (one step per command
          // in this engine), then mines once adjacent.
          requireRule(!hero.rooted && hero.paralysed === 0, 'invalid-target', 'Hero cannot move')
          const occupied = this.occupied(hero.id)
          const step = this.dep.nextStep(this.map(), hero.pos, c.cell, occupied)
          requireRule(step !== null && step !== c.cell && this.distance(hero.pos, step) === 1
            && this.map().passable[step] && !occupied.includes(step), 'invalid-target', 'Cannot approach the mineable wall')
          this.heroTravel(step, this.dep.actionDelay(hero, 'move', this.w))
          break
        }
        // Preserve the accepted ordinary Caves gold-vein quest slice.

        if (this.validCell(c.cell) && this.distance(hero.pos, c.cell) === 1
          && this.map().terrain[c.cell] === Terrain.WALL_DECO
          && this.blacksmithMiningAllowed()) {
          this.mineBlacksmithVein(c.cell)
          break
        }
        // `Hero.actMove` in-place branch: only a destination equal to the hero's
        // own cell, and only when `canSelfTrample()` passes (ready + not rooted
        // or flying + high/furrowed grass that the Huntress cannot furrow, or a
        // plant underfoot). `Level.pressCell(pos)` then spends 1/speed.
        if (this.validCell(c.cell) && c.cell === hero.pos) {
          requireRule(!hero.rooted && hero.paralysed === 0, 'invalid-target', 'Hero cannot move')
          requireRule(canHeroSelfTrample(this.plantContext()), 'invalid-target', 'Nothing to trample here')
          const trample = heroSelfTrample(this.plantContext(), c.cell)
          requireRule(trample !== null, 'invalid-target', 'Nothing to trample here')
          break
        }
        // A flying/levitating hero paths over chasms (`Level.avoid` plus
        // `Dungeon.findPassable`), so both the destination and the step may be
        // AVOID-only pit cells.
        const heroFlying = hero.flying || (hero.levitating ?? 0) > 0
        const cellPassable = this.map().passable[c.cell] || (heroFlying && this.levelAvoid()[c.cell] === true)
        requireRule(this.validCell(c.cell) && c.cell !== hero.pos && cellPassable && !this.occupied(hero.id).includes(c.cell), 'invalid-target', 'Destination must be free and passable')
        requireRule(!hero.rooted && hero.paralysed === 0, 'invalid-target', 'Hero cannot move')
        const step = this.dep.nextStep(this.map(), hero.pos, c.cell, this.occupied(hero.id), heroFlying)
        const stepPassable = step !== null && (this.map().passable[step] || (heroFlying && this.levelAvoid()[step] === true))
        requireRule(step !== null && this.distance(hero.pos, step) === 1 && stepPassable && !this.occupied(hero.id).includes(step), 'invalid-target', 'No reachable step')
        this.heroTravel(step, this.dep.actionDelay(hero, 'move', this.w)); break
      }
      case 'attack': {
        const mob = this.w.mobs.find(m => m.id === c.targetId && m.active && m.hp > 0 && m.levelId === this.w.currentLevelId)
        requireRule(mob && this.map().heroFov[mob.pos], 'invalid-target', 'Enemy is not visible on this floor')
        requireRule(!this.w.actors.some(a => a.active && a.typeId === 'buff:charm' && a.components[0]?.data.targetId === hero.id && a.components[0]?.data.charmerId === mob.id), 'invalid-target', 'Charmed by this enemy')
        if (mob.typeId === 'mob:gnoll-geomancer' && (mob.gnollGeomancerRockArmor ?? 0) > 0) {
          requireRule(this.distance(hero.pos, mob.pos) <= 1, 'invalid-target', 'Approach Geomancer to mine RockArmor')
          this.interactGnollGeomancer(mob); break
        }
        if (mob.typeId === 'mob:crystal-spire') {
          if (this.distance(hero.pos, mob.pos) <= 1) this.interactCrystalSpire(mob)
          else {
            const step = this.dep.nextStep(this.map(), hero.pos, mob.pos, this.occupied(hero.id).filter(p => p !== mob.pos))
            requireRule(step !== null && step !== mob.pos && !this.occupied(hero.id).includes(step), 'invalid-target', 'Cannot approach spire')
            this.heroTravel(step, this.dep.actionDelay(hero, 'move', this.w))
          }
          break
        }
        const weapon = this.weaponStats()
        // `Weapon.reachFactor`: Projecting adds round(enchantPowerMultiplier);
        // `MagesStaff.reachFactor` adds its wand proc multiplier for a
        // Battlemage with a disintegration staff.
        const staff = hero.equipment.weapon ? this.w.items.find(entry => entry.id === hero.equipment.weapon) : undefined
        const reach = (weapon?.reach ?? 1) + this.projectingReachBonus() + magesStaffReachBonus(hero, staff)
        const inReach = this.distance(hero.pos, mob.pos) <= reach && (reach === 1 || this.dep.lineOfSight(this.map(), hero.pos, mob.pos))
        if (!inReach) {
          const step = this.dep.nextStep(this.map(), hero.pos, mob.pos, this.occupied(hero.id).filter(p => p !== mob.pos))
          requireRule(step !== null && step !== mob.pos && !this.occupied(hero.id).includes(step), 'invalid-target', 'Cannot approach enemy')
          this.heroTravel(step, this.dep.actionDelay(hero, 'move', this.w))
        } else {
          this.attack(hero, mob)
          const lethal = hero.lethalMomentum === true
          if (lethal) (hero as Mutable<HeroState>).lethalMomentum = false
          this.spend(hero, lethal ? 0 : monkAttackCost(hero, this.dep.actionDelay(hero, 'attack', this.w)))
        }
        break
      }
      case 'combo-move': this.comboMoveCommand(c.move, c.targetId); break
      case 'open': this.openChest(c.cell); break
      case 'buy': c.steal === true ? this.steal(c.cell) : this.buy(c.cell); break
      case 'sell': this.sell(c.itemId, c.quantity); break
      case 'buyback': this.buyback(c.itemId); break
      case 'brew': this.brew(c.recipeId); break
      case 'brew-seeds': this.brewSeeds(c.seedTypeIds); break
      case 'energize': this.openEnergizeSelector(); break
      case 'talk': if (this.talk()) return; break
      case 'ratmogrify': this.ratmogrify(c.targetId); break
      case 'shockwave': this.shockwave(c.cell); break
      case 'wild-magic': this.wildMagic(c.cell); break
      case 'shadow-clone': this.shadowClone(c.cell); break
      case 'natures-power': this.naturesPower(); break
      case 'snipers-mark': this.snipersMark(); break
      case 'elemental-strike': this.elementalStrike(c.cell); break
      case 'trinity': this.trinity(c.form, c.cell); break
      case 'body-form': this.storeForm('body'); break
      case 'mind-form': this.storeForm('mind'); break
      case 'spirit-form': this.storeForm('spirit'); break
      case 'heroic-leap': this.heroicLeap(c.cell); break
      case 'elemental-blast': this.elementalBlast(c.cell); break
      case 'smoke-bomb': this.smokeBomb(c.cell); break
      case 'spectral-blades': this.spectralBlades(c.cell); break
      case 'feint': this.feint(c.cell); break
      case 'power-of-many': this.powerOfMany(c.cell); break
      case 'endure': this.endure(); break
      case 'warp-beacon': this.warpBeacon(c.cell); break
      case 'warp-beacon-clear': this.warpBeaconClear(); break
      case 'death-mark': this.deathMark(c.cell); break
      case 'spirit-hawk': this.spiritHawk(c.cell); break
      case 'challenge': this.challenge(c.cell); break
      case 'ascended-form': this.ascendedForm(); break
      case 'judgement': this.judgement(); break
      case 'divine-intervention': this.divineIntervention(); break
      case 'flash': this.flash(c.cell); break
      case 'guiding-light': this.guidingLight(c.cell); break
      case 'holy-weapon': this.holyWeapon(); break
      case 'holy-ward': this.holyWard(); break
      case 'smite': this.smite(c.cell); break
      case 'radiance': this.radiance(); break
      case 'life-link': this.lifeLink(); break
      case 'beaming-ray': this.beamingRay(c.cell); break
      case 'stasis': this.stasis(); break
      case 'searing-light': this.searingLight(); break
      case 'shield-of-light': this.shieldOfLight(c.cell); break
      case 'sunray': this.sunray(c.cell); break
      case 'cleanse': this.cleanse(); break
      case 'divine-sense': this.divineSense(); break
      case 'holy-intuition': this.holyIntuition(); break
      case 'lay-on-hands': this.layOnHands(c.cell); break
      case 'aura-of-protection': this.auraOfProtection(); break
      case 'holy-lance': this.holyLance(c.cell); break
      case 'mnemonic-prayer': this.mnemonicPrayer(c.cell); break
      case 'bless': this.bless(c.cell); break
      case 'hallowed-ground': this.hallowedGround(c.cell); break
      case 'wall-of-light': this.wallOfLight(c.cell); break
      case 'ally-warp': this.allyWarp(c.cell); break
      case 'cloak-stealth': this.cloakStealth(); break
      case 'talent': this.chooseTalent(c.talentId); break
      case 'pickup': this.pickup(c.itemId); break
      case 'equip': this.equip(c.itemId); break
      case 'equip-secondary': this.equipSecondary(c.itemId); break
      case 'swap-weapons': this.swapWeapons(); break
      case 'weapon-ability': this.weaponAbility(c.cell); break
      case 'imbue-wand': this.imbueWand(c.wandId); break
      case 'seal-transfer': this.sealTransfer(); break
      case 'seal-detach': this.sealDetach(); break
      case 'seal-affix': this.sealAffix(); break
      case 'class-armor-transfer': this.classArmorTransfer(); break
      case 'berserk': this.berserk(); break
      case 'freerun': this.freerun(); break
      case 'monk-ability': this.monkAbility(c.ability, c.cell); break
      case 'unequip': this.unequip(c.itemId); break
      case 'drop': this.dropItem(c.itemId); break
      case 'quick-slot': this.quickSlot(c.slot, c.itemId); break
      // `CustomNoteButton` journal edits happen outside the turn scheduler.
      case 'note-add': {
        const item = c.itemId === undefined ? undefined : this.w.items.find(entry => entry.id === c.itemId)
        if (c.itemId !== undefined) requireRule(item !== undefined, 'invalid-target', 'Unknown item')
        if (c.itemId !== undefined && c.itemTypeId !== undefined) requireRule(item!.typeId === c.itemTypeId, 'invalid-target', 'Item type does not match the item')
        const itemTypeId = c.itemId === undefined ? c.itemTypeId : item!.typeId
        if (itemTypeId !== undefined) requireRule(this.dep.definitions.get(itemTypeId)?.kind === 'item', 'invalid-target', 'Unknown item type')
        const result = addCustomNoteToSystems(this.w.systems, {
          title: c.title, body: c.body,
          ...(c.depth !== undefined ? { depth: c.depth } : {}),
          ...(itemTypeId !== undefined ? { itemTypeId } : {}),
          ...(c.itemId !== undefined ? { itemId: c.itemId } : {}),
        })
        if (!result.ok) throw new RuleError('invalid-target', result.message)
        return
      }
      case 'note-edit': {
        const result = editCustomNoteInSystems(this.w.systems, c.noteId, c.title, c.body)
        if (!result.ok) throw new RuleError('invalid-target', result.message)
        return
      }
      case 'note-remove': {
        const result = removeCustomNoteFromSystems(this.w.systems, c.noteId)
        if (!result.ok) throw new RuleError('invalid-target', result.message)
        return
      }
      case 'journal-read': {
        requireRule(isJournalDocument(c.document), 'invalid-target', 'Unknown journal document')
        const journalDocument = JOURNAL_DOCUMENT_REGISTRY.find(entry => entry.document === c.document)
        requireRule(!!journalDocument && journalDocument.pages.includes(c.page), 'invalid-target', 'Unknown journal page')
        const current = journalStateFromSystems(this.w.systems) ?? emptyJournalState()
        writeJournalStateToSystems(this.w.systems, markRead(current, c.document, c.page))
        return
      }
      // `use`-shaped actions own their own `advance()`; skip the trailing one.
      case 'use-quickslot': if (this.useQuickslot(c.slot)) return; break
      case 'eat': this.eat(c.itemId); break
      case 'use': this.useItem(c.itemId, c.action, c.cell); return
      case 'drink': this.drink(c.itemId, c.cell); break
      case 'read': this.readScroll(c.itemId, c.cell); return
      case 'zap': {
        const wand = this.w.items.find(item => item.id === c.itemId)
        const arcane = pointsInTalent(hero.talents, 'arcane-vision')
        const arcaneTarget = arcane > 0 ? this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.pos === c.cell && mob.levelId === this.w.currentLevelId) : undefined
        this.wandZapContext = true
        try { this.zap(c.itemId, c.cell) } finally { this.wandZapContext = false }
        if (pointsInTalent(hero.talents, 'lingering-magic') > 0) (hero as Mutable<HeroState>).lingeringMagic = true
        if (arcane > 0 && arcaneTarget) {
          ;(hero as Mutable<HeroState>).arcaneVisionTargetId = arcaneTarget.id
          ;(hero as Mutable<HeroState>).arcaneVisionUntil = this.w.scheduler.now + 5 + 5 * arcane
          this.emit('buff', hero, arcaneTarget, { action: 'arcane-vision', turns: 5 + 5 * arcane }, hero.pos, arcaneTarget.pos)
        }
        if (wand && (wand.charges ?? 0) === 0) {
          const barrier = pointsInTalent(hero.talents, 'backup-barrier')
          if (barrier > 0) { const shield = 1 + 2 * barrier; hero.shielding += shield; this.emit('buff', hero, null, { action: 'backup-barrier', shielding: shield }, hero.pos, hero.pos) }
        }
        break
      }
      case 'throw': this.throwItem(c.itemId, c.cell); break
      case 'shoot': this.throwItem(c.itemId, c.cell, true); break
      case 'scry': this.scry(c.itemId, c.cell); break
      case 'descend': this.descend(c.transitionId); break
      case 'ascend': this.ascend(c.transitionId); break
      case 'select-item': case 'confirm': case 'cancel': throw new RuleError('stale-request', 'No selection pending')
      default: throw new RuleError('invalid-command', 'Unknown command type')
    }
    if (['heroic-leap','endure','elemental-blast','warp-beacon','smoke-bomb','death-mark','spectral-blades','spirit-hawk','feint','challenge','power-of-many','ascended-form'].includes(c.type)) {
      if (hero.subclass === 'monk') (hero as Mutable<HeroState>).monkAbilityAt = this.w.scheduler.now
      if (pointsInTalent(hero.talents, 'precise-assault') > 0) (hero as Mutable<HeroState>).preciseAssaultUses = 1
    }
    if (this.w.phase.kind !== 'awaiting-selection') this.advance()
  }

/** `WndTalent`/`Hero.upgradeTalent`: spend one class/subclass talent point. */
export function chooseTalentImpl(this: Engine, talentId: string): void {
    const hero = this.w.hero
    const talent = talentId as TalentId
    requireRule(!!TALENT_DEFINITIONS[talent], 'invalid-target', 'Unknown talent')
    requireRule(talentImplemented(talent), 'unimplemented', 'Talent effects are not ported yet')
    requireRule(canUpgradeTalent(hero.level, hero.heroClass, hero.subclass, hero.armorAbility, hero.talents, talent, this.divineInspirationTiers()), 'invalid-target', 'No talent point available')
    const points = pointsInTalent(hero.talents, talent) + 1
    ;(hero as Mutable<typeof hero>).talents = upgradedTalents(hero.talents, talent)
    if (talent === 'unencumbered-spirit' && pointsInTalent(hero.talents, talent) === 3) { this.giveItem('item:cloth-armor'); this.giveItem('item:gloves') }
    // Talent FOV changes are recomputed immediately (`WndTalent` redraws fog).
    if (talent === 'heightened-senses' || talent === 'divine-sense' || talent === 'farsight') this.refreshVision()
    this.emit('buff', hero, null, { action: 'talent', talentId: talent, points }, hero.pos, hero.pos)
  }

export function momentumActorImpl(this: Engine, target: { readonly id: number }): Mutable<ActorState> | undefined {
    return this.w.actors.find(actor => actor.active && actor.typeId === 'buff:momentum' && actor.components[0]?.data.targetId === target.id)
  }

/** Buff.affect(target, Momentum.class): attach once, never reset saved counters. */
export function attachMomentumImpl(this: Engine, target: Mutable<CharState>): Mutable<ActorState> {
    const existing = this.momentumActor(target)
    if (existing) return existing
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId: 'buff:momentum', kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now,
      priority: MOMENTUM_ACT_PRIORITY, active: true,
      components: [{ typeId: 'engine:momentum', version: 1, data: momentumToComponent(target.id, {
        stacks: 0, freerunTurns: 0, freerunCooldown: 0, movedLastTurn: true,
      }) }],
    }
    this.w.actors.push(buff)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    // `private boolean movedLastTurn = true;` is not in the save bundle.
    this.momentumMovedLastTurn.set(id, true)
    this.emit('buff', target, null, { action: 'attach', typeId: buff.typeId }, target.pos, target.pos)
    return buff
  }

export function readMomentumImpl(this: Engine, buff: ActorState): MomentumState {
    return momentumFromComponent(buff.components[0]!.data, this.momentumMovedLastTurn.get(buff.id) ?? false)
  }

export function writeMomentumImpl(this: Engine, buff: Mutable<ActorState>, state: MomentumState): void {
    const targetId = Number(buff.components[0]!.data.targetId)
    buff.components[0]!.data = momentumToComponent(targetId, state)
    this.momentumMovedLastTurn.set(buff.id, state.movedLastTurn)
  }

/**
   * Hero.move -> `Buff.affect(this, Momentum.class).gainStack()`.
   * Only a triggered gainStack postpones the buff; the caller spends movement
   * time after this point, exactly like Hero.move.
   */
export function gainMomentumStackImpl(this: Engine, target: Mutable<CharState>): void {
    const buff = this.attachMomentum(target)
    const result = momentumGainStack(this.readMomentum(buff))
    this.writeMomentum(buff, result.state)
    if (!result.triggered) return
    const moveDelay = Number(this.dep.actionDelay(target, 'move', this.w))
    const speed = moveDelay > 0 && Number.isFinite(moveDelay) ? Math.fround(1 / Math.fround(moveDelay)) : 1
    buff.time = momentumPostponeTime(buff.time, this.w.scheduler.now, target.time - this.w.scheduler.now, speed)
  }

/** One Momentum.act tick: priority HERO_PRIO+1 and an integer Actor.TICK. */
export function momentumTurnImpl(this: Engine, buff: Mutable<ActorState>, target: Mutable<CharState>): void {
    const state = this.readMomentum(buff)
    const result = momentumAct(state, { invisible: target.invisible, talents: readRogueTalentsFromRecord((target as Mutable<HeroState>).talents) })
    this.writeMomentum(buff, result.state)
    if (result.speedyStealthTriggered) this.emit('buff', target, null, { action: 'momentum-speedy-stealth', stacks: result.state.stacks }, target.pos, target.pos)
    if (result.decayed) this.emit('buff', target, null, { action: 'momentum-decay', stacks: result.state.stacks }, target.pos, target.pos)
    this.spend(buff, result.spent)
  }

/** CrystalRepair.act: +0.2 durability per hero turn to forged crystal weapons. */
export function enchantProcContextImpl(this: Engine): EnchantProcContext {
    return {
      random: this.random,
      w: this.w,
      definitions: this.dep.definitions as unknown as ReadonlyMap<string, { readonly properties?: readonly string[] }>,
      emit: (kind, actor, target, data, from, to) => { this.emit(kind as never, actor as never, target as never, data as never, from, to) },
      damage: (target, amount, source, physical, options) => this.damage(target, amount, source, physical, options),
      die: target => this.die(target),
      stats: () => this.stats(),
      enchantPowerMultiplier: () => this.enchantPowerMultiplier(),
      map: () => this.map(),
      charProperties: target => this.charProperties(target),
      hasBuff: (target, typeId) => this.hasBuff(target, typeId),
      addBuff: (target, kind, left) => this.addBuff(target, kind, left),
      scalingDepth: () => this.artifactScalingDepth(),
      plantAtCell: cell => this.plantAtCell(cell),
      setTerrain: (cell, terrain) => this.setTerrain(cell, terrain),
      refreshVision: () => this.refreshVision(),
      actionDelay: (actor, action, world) => this.dep.actionDelay(actor, action, world),
      createMob: (typeId, id, map, cell, random) => this.dep.createMob(typeId as never, id, map, cell, random as never),
      grantAllyLoot: mob => this.grantAllyLoot(mob),
    }
  }

export function readScrollEngineImpl(this: Engine, id: string, cell?: number): void {
    readScrollImpl(this as never, id, cell)
  }

/** Crystal.proc / CrystalRepair (enchant-procs.ts). */
export function tickCrystalRepairEngineImpl(this: Engine): void {
    tickCrystalRepairImpl(this.enchantProcContext())
  }

/** Blooming grass planting (enchant-procs.ts). */
export function shatterPotionEngineImpl(this: Engine, cell: number, typeId: string): void {
    shatterPotionImpl(this as never, cell, typeId)
  }

export function earthGuardianTurnEngineImpl(this: Engine, guardian: Mutable<MobState>): void {
    earthGuardianTurnImpl(this as never, guardian)
  }

/** Vampiric.proc: heal 50% of damage when the missing-HP chance rolls. */
export function tickConservedDamageEngineImpl(this: Engine): void {
    tickConservedDamageImpl(this.enchantProcContext())
  }

export function attackEngineImpl(this: Engine, attacker: Mutable<CharState>, defender: Mutable<CharState>, optionsOrMultiplier: AttackOptions | number = {}, legacyAccuracyMultiplier = 1, comboMove?: ComboMoveId): AttackOutcome {
    return attackImpl(this as never, attacker, defender, optionsOrMultiplier, legacyAccuracyMultiplier, comboMove)
  }

export function damageEngineImpl(this: Engine, target: Mutable<CharState>, amount: number, source: CharState | null, physical = false, options: { readonly skipVulnerable?: boolean; readonly skipWandEmpower?: boolean; readonly skipLifelink?: boolean; readonly sourceBuff?: string; readonly deferred?: number } = {}): void {
    damageImpl(this as never, target, amount, source, physical, options)
  }

export function revealSecretDoorImpl(this: Engine, cell: Cell): void {
    const map = this.map() as Mutable<MapState>
    if (map.terrain[cell] !== Terrain.SECRET_DOOR) return
    ;(map.terrain as number[])[cell] = Terrain.DOOR
    ;(map.passable as boolean[])[cell] = true
    ;(map.solid as boolean[])[cell] = false
    ;(map.water as boolean[])[cell] = false
    ;(map.pit as boolean[])[cell] = false
    this.emit('terrain', this.w.hero, null, { action: 'secret-door', cell }, this.w.hero.pos, cell)
  }

export function searchImpl(this: Engine): void {
    const map = this.map()
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'wide-search')
    // `Hero.search`: Foresight forces radius 8 and circular scanning; its
    // success chance against every secret is 1f.
    const foresight = this.hasBuff(hero, FORESIGHT_ACTOR_TYPE_ID)
    const radius = foresight ? FORESIGHT_DISTANCE : searchRadius(hero.heroClass, points)
    const circular = foresight ? true : searchIsCircular(points)
    const width = map.width
    const inRange = (cell: number) => {
      const dx = Math.abs(cell % width - hero.pos % width)
      const dy = Math.abs(Math.floor(cell / width) - Math.floor(hero.pos / width))
      return circular ? dx * dx + dy * dy <= radius * radius : Math.max(dx, dy) <= radius
    }
    for (let cell = 0; cell < map.terrain.length; cell++) {
      if (!inRange(cell)) continue
      if (foresight) (map as Mutable<MapState>).mapped[cell] = true
      this.revealSecretDoor(cell)
    }
    for (const heap of map.heaps) if (inRange(heap.cell)) (heap as Mutable<MapState['heaps'][number]>).seen = true
    const trapComponent = (map.components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
    if (trapComponent && Array.isArray(trapComponent.data.traps)) {
      for (const trap of trapComponent.data.traps as Mutable<JsonObject>[]) {
        if (trap.active === true && typeof trap.cell === 'number' && inRange(trap.cell) && trap.visible !== true) {
          trap.visible = true
          this.emit('log', this.w.hero, null, { action: 'trap-revealed', typeId: String(trap.typeId) }, this.w.hero.pos, trap.cell)
        }
      }
    }
    this.emit('log', this.w.hero, null, { action: 'search' })
    this.spend(this.w.hero, 1)
  }

/**
   * `Bomb.onThrow` + `Fuse`: a lit bomb lands as a heap item and explodes after
   * `bomb.fuseTurns` time units. Picking it up snuffs the fuse (`doPickUp`).
   */
export function bombContextImpl(this: Engine): BombContext { return this as unknown as BombContext }

export function throwBombImpl(this: Engine, item: Mutable<ItemState>, cell: Cell, bomb: NonNullable<ItemDefinition['bomb']>): void {
    throwBomb(this.bombContext(), item, cell, bomb)
  }

export function snuffBombFuseImpl(this: Engine, itemId: string): void {
    snuffBombFuse(this.bombContext(), itemId)
  }

export function nextBombFuseImpl(this: Engine): BombFuse | null {
    return nextBombFuse(this.bombContext())
  }

export function detonateDueBombsImpl(this: Engine): void {
    detonateDueBombs(this.bombContext())
  }

/**
   * `RegrowthBomb` heal hook: `PotionOfHealing.heal` (80% HT + 14, 25%/tick).
   * The NO_HEALING challenge is not runtime state in this port.
   */
export function healTargetImpl(this: Engine, target: Mutable<CharState>): void {
    this.potionOfHealingEffect(target)
  }

/** `RegrowthBomb` cure hook: `PotionOfHealing.cure`. */
export function cureTargetImpl(this: Engine, target: Mutable<CharState>): void {
    this.cureActor(target)
  }

/** `RegrowthBomb`'s `Dungeon.level.plant(seed, pos)`. */
export function plantSeedImpl(this: Engine, seed: PlantSeedKind, cell: Cell): void {
    this.plantRegrowthSeed(seed, cell)
  }

/**
   * `Mob.beckon(cell)` for the Noisemaker alert: `notice()` then WANDERING
   * unless already HUNTING/FLEEING. NPC.beckon is a no-op, so passive NPCs are
   * skipped.
   */
export function beckonMobsImpl(this: Engine, cell: Cell): void {
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId) continue
      if (mob.ai === 'passive') {
        // `GnollExile.beckon`: a passive exile never leaves PASSIVE, it only
        // accepts the walk target while its seen-notification cooldown is down
        // (the cooldown is shared with the seen_passive message).
        if (mob.typeId === 'mob:gnoll-exile' && (mob.seenNotifyCooldown ?? 0) <= 0) (mob as Mutable<MobState>).target = cell
        continue
      }
      if (mob.typeId === 'mob:crystal-guardian' && mob.ai === 'sleeping') continue
      const target = mob as Mutable<MobState>
      target.alerted = true
      target.enemySeen = true
      if (target.ai !== 'hunting' && target.ai !== 'fleeing') target.ai = 'wandering'
      target.target = cell
      this.emit('buff', mob, this.w.hero, { action: 'noisemaker-alert', cell }, mob.pos, cell)
    }
  }

/**
   * `WoollyBomb`: `Sheep.initialize(lifespan)` then `GameScene.add(sheep)`.
   * `GameScene.add` rounds the initial time up (`spendToWhole`), so the stored
   * expiry is `ceil(now + lifespan + Random.Float(-2, 2))`. `lifespan` is
   * also kept on the mob: upstream stores it, and >=20 makes interact dispel.
   */
export function spawnSheepImpl(this: Engine, cell: Cell, lifespan: number): number {
    const map = this.map()
    const mob = clone(this.dep.createMob('mob:sheep', this.w.scheduler.nextActorId++, map, cell, this.random)) as Mutable<MobState>
    mob.ai = 'passive'
    mob.sheepLifespan = lifespan
    mob.time = Math.ceil(this.w.scheduler.now + lifespan + this.random.Float(-2, 2))
    this.w.mobs.push(mob)
    ;(map as Mutable<MapState>).mobIds.push(mob.id)
    this.w.scheduler.actorOrder.push(mob.id)
    return mob.id
  }

export function statsImpl(this: Engine): Mutable<RunStatistics> {
    if (!this.w.statistics) (this.w as Mutable<WorldState>).statistics = { goldCollected: 0, monstersSlain: 0, itemsCrafted: 0, foodEaten: 0, bossesSlain: 0, deepestFloor: 1, piranhasKilled: 0, qualifiedForNoKilling: true }
    return this.w.statistics as Mutable<RunStatistics>
  }

/**
   * `Statistics.questScores[slot] += delta`. Upstream keeps five int slots and
   * lets quest penalties drive a slot negative; only positive slots contribute to
   * the final score. Slot 2 is the Blacksmith quest, slot 0 Ghost, slot 3 Imp.
   */
export function addQuestScoreImpl(this: Engine, slot: 0 | 1 | 2 | 3 | 4, delta: number): void {
    requireRule(Number.isSafeInteger(delta), 'invalid-target', 'Quest score delta must be an integer')
    const stats = this.stats()
    const scores = [...(stats.questScores ?? [0, 0, 0, 0, 0])]
    scores[slot] = Math.max(-2147483648, Math.min(2147483647, scores[slot]! + delta))
    stats.questScores = scores
  }

/**
   * `Statistics.bossScores[slot] += delta`. Five int slots (0 Goo, 1 Tengu,
   * 2 DM-300, 3 Dwarf King, 4 Yog-Dzewa). Upstream bosses add a flat award in
   * `die()` and several boss hazards subtract while the hero is hit; only
   * positive slots contribute to the final score.
   */
export function addBossScoreImpl(this: Engine, slot: 0 | 1 | 2 | 3 | 4, delta: number): void {
    requireRule(Number.isSafeInteger(delta), 'invalid-target', 'Boss score delta must be an integer')
    const stats = this.stats()
    const scores = [...(stats.bossScores ?? [0, 0, 0, 0, 0])]
    scores[slot] = Math.max(-2147483648, Math.min(2147483647, scores[slot]! + delta))
    stats.bossScores = scores
  }

/**
   * `WndTradeItem.buy`: the hero must stand on a single FOR_SALE heap and pay
   * `Shopkeeper.sellPrice` (= value * 5 * (depth/5 + 1)).
   */
export function buyImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(this.validCell(cell) && hero.pos === cell, 'invalid-target', 'Stand on a shop item to buy it')
    const heap = this.map().heaps.find(entry => entry.cell === cell && entry.type === 'for_sale')
    requireRule(!!heap && heap.itemIds.length === 1, 'invalid-target', 'No single shop item at this cell')
    const item = this.w.items.find(entry => entry.id === heap!.itemIds[0])
    requireRule(!!item, 'invalid-target', 'Shop item is missing')
    const definition = this.dep.definitions.get(item!.typeId) as ItemDefinition | undefined
    requireRule(!!definition, 'unimplemented', 'Shop item is not defined')
    const price = shopBuyPrice(itemValue(item!, definition!), this.map().depth)
    requireRule(this.w.gold >= price, 'invalid-target', 'Not enough gold')
    const container = this.containerFor(item!)
    this.w.gold -= price
    ;(heap as Mutable<MapState['heaps'][number]>).itemIds = []
    ;(this.map() as Mutable<MapState>).heaps = this.map().heaps.filter(entry => entry !== heap)
    if (container !== undefined) {
      item!.location = { kind: 'inventory', ownerId: hero.id, containerId: container ?? null }
      this.stackIntoInventory(item!, container ?? null)
      hero.inventory.push(item!.id)
      if (definition!.bag) this.grabBagItems(item!)
    } else {
      // `WndTradeItem.buy`: a failed `doPickUp` drops the bought item back at
      // the heap cell instead of refusing the purchase.
      item!.location = { kind: 'heap', levelId: this.w.currentLevelId, cell }
      const existing = this.map().heaps.find(entry => entry.cell === cell)
      if (existing) (existing as Mutable<MapState['heaps'][number]>).itemIds.push(item!.id)
      else (this.map() as Mutable<MapState>).heaps.push({ cell, type: 'heap', seen: true, autoExplored: true, itemIds: [item!.id], components: [] })
    }
    const bagIds: readonly string[] = [ITEM_IDS.velvetPouch, ITEM_IDS.scrollHolder, ITEM_IDS.potionBandolier, ITEM_IDS.magicalHolster]
    if (bagIds.includes(item!.typeId)) {
      const stats = this.stats() as { boughtBags?: readonly string[] }
      stats.boughtBags = [...new Set([...(stats.boughtBags ?? []), item!.typeId])]
    }
    this.emit('item', hero, null, { action: 'buy', itemId: item!.id, typeId: item!.typeId, price, cell, dropped: container === undefined }, hero.pos, cell)
    // `WndTradeItem.buy` never calls `hero.spend`: purchases are free actions.
  }

/**
   * `WndTradeItem.sell`: selling requires standing next to the Shopkeeper and
   * credits `item.value()` (upstream selling spends no time). Unique
   * non-stackable items and cursed equipped gear cannot be sold.
   */
export function shopContextImpl(this: Engine): ShopContext { return this as unknown as ShopContext }

export function sellImpl(this: Engine, itemId: string, quantity?: number): void {
    sell(this.shopContext(), itemId, quantity)
  }

export function buybackImpl(this: Engine, itemId: string): void {
    buyback(this.shopContext(), itemId)
  }

/** `WndTradeItem` steal button (`MasterThievesArmband.Thievery.steal`). */
export function stealImpl(this: Engine, cell: Cell): void {
    stealFromShop(this.shopContext(), cell)
  }

/** `ImpShopRoom.spawnShop()` stock half, exposed through dev:spawn-mob. */
export function restockImpl(this: Engine, mob: Mutable<MobState>): number {
    return restockImpShop(this.shopContext(), mob)
  }

export function shopkeeperHarmImpl(this: Engine, mob: Mutable<MobState>): void {
    shopkeeperHarm(this.shopContext(), mob)
  }

export function developerImpl(this: Engine, c: GameCommand): void {
    requireRule(this.w.developer.enabled, 'developer-disabled', 'Developer commands disabled for this run')
    switch (c.type) {
      case 'dev:full-vision': case 'dev:invulnerable': requireRule(typeof c.enabled === 'boolean', 'invalid-command', 'enabled must be boolean'); if (c.type === 'dev:full-vision') this.w.developer.fullVision = c.enabled; else this.w.developer.invulnerable = c.enabled; break
      case 'dev:heal': this.w.hero.hp = this.w.hero.ht; break
      case 'dev:goto-depth': requireRule(Number.isInteger(c.depth) && c.depth >= 1 && c.depth <= 26, 'invalid-target', 'Depth out of range'); requireRule(c.branch === undefined || c.branch === 0 || c.branch === 1, 'invalid-target', 'Branch out of range'); this.changeFloor(c.depth, null, c.branch ?? 0); break
      case 'dev:set-inner-energy': requireRule(Number.isFinite(c.value) && c.value >= 0, 'invalid-target', 'Energy out of range'); (this.w.hero as Mutable<HeroState>).innerEnergy = c.value; break
      case 'dev:set-armor-charge': requireRule(Number.isFinite(c.value) && c.value >= 0 && c.value <= ARMOR_CHARGE_MAX, 'invalid-target', 'Charge out of range'); (this.w.hero as Mutable<HeroState>).armorAbilityCharge = c.value; break
      case 'dev:set-hp': { const mob = this.w.mobs.find(entry => entry.id === c.mobId); requireRule(!!mob && mob.active, 'invalid-target', 'Mob not found'); requireRule(Number.isInteger(c.hp) && c.hp > 0 && c.hp <= mob.ht, 'invalid-target', 'HP out of range'); mob.hp = c.hp; break }
      case 'dev:root-mob': {
        const mob = this.w.mobs.find(entry => entry.id === c.mobId)
        requireRule(!!mob && mob.active, 'invalid-target', 'Mob not found')
        requireRule(c.turns === undefined || (Number.isInteger(c.turns) && c.turns > 0), 'invalid-target', 'Turns must be positive')
        mob.rooted = true
        mob.rootedTurns = c.turns ?? 9999
        mob.target = null
        mob.enemySeen = false
        break
      }
      case 'dev:fill-waterskin': { const skin = this.w.items.find(item => item.typeId === 'item:waterskin')?.components.find(component => component.typeId === 'content:waterskin'); requireRule(!!skin, 'invalid-target', 'No waterskin'); skin.data.volume = Number(skin.data.maxVolume ?? 20); break }
      case 'dev:damage-hero': requireRule(Number.isInteger(c.amount) && c.amount > 0, 'invalid-target', 'Damage must be positive'); this.damage(this.w.hero, c.amount, null); break
      case 'dev:teleport': requireRule(Number.isInteger(c.depth) && c.depth >= 1 && c.depth <= 26, 'invalid-target', 'Depth out of range'); this.changeFloor(c.depth, c.cell); break
      case 'dev:spawn-mob': {
        requireRule(this.validCell(c.cell) && this.map().passable[c.cell] && !this.occupied().includes(c.cell), 'invalid-target', 'Spawn cell is blocked')
        const d = this.dep.definitions.get(c.typeId); requireRule(d && d.kind === 'mob' && d.status !== 'unimplemented', 'unimplemented', 'Mob is not ported')
        const mob = clone(this.dep.createMob(c.typeId, this.w.scheduler.nextActorId++, this.map(), c.cell, this.random)) as Mutable<MobState>
        if (c.champion !== undefined) {
          requireRule((CHAMPION_TYPES as readonly string[]).includes(c.champion), 'invalid-command', 'Unknown champion type')
          mob.championType = c.champion
          mob.championMultiplier = growingChampionMultiplier(0)
          mob.championActs = 0
          if (mob.ai !== 'passive') mob.ai = 'wandering'
          this.emit('buff', mob, null, { action: 'champion', champion: c.champion, color: CHAMPION_TYPE_DEFINITIONS[c.champion].color, rays: CHAMPION_TYPE_DEFINITIONS[c.champion].rays }, mob.pos, mob.pos)
        }
        mob.time = this.w.scheduler.now; this.w.mobs.push(mob); this.map().mobIds.push(mob.id); this.w.scheduler.actorOrder.push(mob.id); this.ascensionOnMobAdded(mob)
        if (c.restock === true) {
          requireRule(isImpShopkeeperType(c.typeId), 'invalid-command', 'restock is only valid for the ImpShopkeeper')
          this.restock(mob)
        }
        break
      }
      case 'dev:spawn-item': requireRule(this.validCell(c.cell) && this.map().passable[c.cell] && Number.isSafeInteger(c.quantity) && c.quantity > 0 && c.quantity <= 999, 'invalid-target', 'Invalid item spawn'); this.spawnItem(c.typeId, c.cell, c.quantity); break
      case 'dev:give-item': this.giveItem(c.typeId, c.quantity, c.level, c.charges, c.cursed === true, c.depth); break
      default: throw new RuleError('invalid-command', 'Unknown developer command')
    }
    this.refreshVision()
    this.ensureLockedFloor()
    this.w.developer.tainted = true; this.emit('developer', this.w.hero, null, { action: c.type })
  }
