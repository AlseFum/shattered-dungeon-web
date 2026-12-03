/**
 * Buffs, survival tick and ascension state — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type TrinketId, trinketCarriedLevel, saltCubeHungerGainMultiplier, TRINKET_IDS, vialOfBloodHealingTick } from './trinkets'
import { tickVaultEnvironmentImpl, VAULT_ENV_COMPONENT_ID } from './vault-boss-env'
import { SHAKE_ROCKFALL, type Mutable, type CharState, type MobState, type ActorState, type ContentId, type JsonObject, type ItemState, type HeroState, type ActorId, type ComponentState } from './contracts'
import { type ItemDefinition, type MobDefinition } from './content'
import { ITEM_IDS } from './content-ids'
import { requireRule, clone } from './validation'
import { neighbours9, distanceMap, neighbours8 } from './grid'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { type AscensionContext, defaultAscensionSpawningWeight, type AscensionSpawnOutcome, scaleAscensionMobOnFirstAdd, ASCENSION_BUFF_TYPE_IDS, tickAscension, readAscensionState } from './engine-ascension'
import { shopkeeperFlee } from './engine-shop'
import { AMULET_TYPE_ID, AGGRESSION_COMPONENT_ID, SLEEP_IMMUNE_MOB_TYPE_IDS, MAGIC_CHARGE_COMPONENT, ROCK_ARMOR_COMPONENT, CORROSION_COMPONENT, PLANT_SUNGRASS_HEALTH_COMPONENT, PLANT_EARTHROOT_ARMOR_COMPONENT } from './engine-constants'
import { createMobRotation, drawMobFromRotation } from './generation'
import { normalizeLevelTransition } from './level-transitions'
import { pointsInTalent } from './talents'
import { isSurvivalComponent, lockedFloorAllowsRegeneration, type SurvivalState, readSurvivalState, type SurvivalTickResult, survivalComponents, SURVIVAL_CODEC_IDS, tickRegeneration, tickHunger, tickLockedFloor, tickWarriorShield } from './survival'
import { WELL_FED_COMPONENT_ID, WELL_FED_ACTOR_TYPE_ID, readWellFedData, tickWellFed, wellFedComponent, wellFedResetTurns } from './well-fed'
import { builtinCodecs } from './engine-save'
import { MAGIC_IMMUNE_COMPONENT_ID, readMagicImmuneComponent, readMagicImmunity, tickMagicImmunity, magicImmuneComponent, affectMagicImmunity, MAGIC_IMMUNE_ACTOR_TYPE_ID, magicImmuneDetachesBuff } from './magic-immunity'
import { CHALLENGE_ARENA_COMPONENT_ID, readChallengeArenaData, challengeArenaComponent, DREAD_COMPONENT_ID, readDreadData, dreadComponent, TERROR_COMPONENT_ID, readTerrorData, terrorComponent, FORESIGHT_COMPONENT_ID, readForesightData, foresightComponent, ARTIFACT_RECHARGE_COMPONENT_ID, readArtifactRechargeData, artifactRechargeAmount, artifactRechargeComponent, PRISMATIC_GUARD_COMPONENT_ID, readPrismaticGuardData, prismaticGuardMaxHp, prismaticGuardComponent, CHALLENGE_ARENA_ACTOR_TYPE_ID, challengeArenaRadius, challengeArenaPositions, CHALLENGE_ARENA_DURATION, TERROR_ACTOR_TYPE_ID, DREAD_ACTOR_TYPE_ID, DREAD_DURATION, TERROR_DURATION } from './exotic-scrolls'
import { comboAct, parryTrackerExpired, comboRiposte } from './gladiator'
import { tickSungrassHealth } from './plants'
import { charGlyphLevelImpl, glyphProcChanceMultiplierImpl } from './engine-plants'
import { brimstoneBarrierGain } from './glyph-effects'
import { CHALLENGE_BITS } from './challenges'
import { SACRIFICIAL_MARKED_COMPONENT_TYPE } from './sacrificial-fire'
import { resistedBuffDuration } from './mob-resistances'
import { DUST_SPAWNER_COMPONENT, dustGhostSpawnerTickImpl } from './corpse-dust'
import { NEGATIVE_MOB_BUFFS } from './mob-sleep'
import { isPiranhaType } from './blob-immunity'
import { stasisBuffActImpl } from './cleric-stasis'
import { charmRecover } from './charm-recover'
import { DOOM_ACTOR_TYPE_ID, DOOM_COMPONENT_ID, doomComponent } from './doom'
import { BRAWLERS_STANCE_COMPONENT_TYPE_ID, brawlersStanceComponent, readBrawlersStanceComponent, tickBrawlersStance } from './brawlers-stance'
import { MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID } from './monk-unarmed-ability'
import { PARALYSIS_RESIST_COMPONENT_ID, paralysisResistComponent, readParalysisResistComponent, tickParalysisResist } from './paralysis-resist'

/** `Trinket.trinketLevel` against the hero's carried belongings; -1 when absent. */
export function trinketLevelImpl(this: Engine, id: TrinketId): number {
    return trinketCarriedLevel(this.w.items, this.w.hero.id, id)
  }

export function hasBuffImpl(this: Engine, actor: { readonly id: number }, typeId: string): boolean {
    return this.w.actors.some(a => a.active && a.typeId === typeId && a.components[0]?.data.targetId === actor.id)
  }

export interface CharmOptions {
    /** `Charm.ignoreHeroAllies`: ally damage does not shorten the charm. */
    readonly ignoreHeroAllies?: boolean
    /** `Charm.ignoreNextHit`: the hit that applied the charm is ignored once. */
    readonly ignoreNextHit?: boolean
  }

export function addCharmImpl(this: Engine, target: Mutable<CharState>, charmer: Mutable<CharState>, left: number, options?: CharmOptions): void {
    if (target.typeId === 'mob:gnoll-geomancer' && (target as Mutable<MobState>).ai === 'sleeping') return
    if (target.typeId === 'mob:crystal-spire') return
    if (this.isCleansed(target)) return
    // AntiMagic champion immunity (AntiMagic.RESISTS contains Charm).
    if (target.kind === 'mob' && (target as unknown as MobState).championType === 'antimagic') return
    if (this.w.actors.some(a => a.active && a.typeId === 'buff:charm' && a.components[0]?.data.targetId === target.id)) return
    const id = this.w.scheduler.nextActorId++
    const duration = target.kind === 'mob' ? resistedBuffDuration(target.typeId, 'charm', left) : left
    const buff: Mutable<ActorState> = { id, typeId: 'buff:charm', kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority: -30, active: true, components: [{ typeId: 'engine:charm', version: 1, data: { targetId: target.id, charmerId: charmer.id, left: duration } }] }
    const data = buff.components[0]!.data as Mutable<JsonObject>
    if (options?.ignoreHeroAllies) data.ignoreHeroAllies = true
    if (options?.ignoreNextHit) data.ignoreNextHit = true
    this.w.actors.push(buff); target.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, charmer, { action: 'attach', typeId: buff.typeId })
  }

/**
 * `Charm.recover(src)`: being damaged shortens the charm by five turns unless
 * `ignoreHeroAllies`/`ignoreNextHit` cover the hit (`charm-recover.ts`).
 */
export function recoverCharmImpl(this: Engine, target: Mutable<CharState>, source: CharState | null): void {
    const buff = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:charm' && actor.components[0]?.data.targetId === target.id) as Mutable<ActorState> | undefined
    if (!buff) return
    const data = buff.components[0]!.data as Mutable<JsonObject>
    const result = charmRecover({
      left: Number(data.left),
      ignoreHeroAllies: data.ignoreHeroAllies === true,
      ignoreNextHit: data.ignoreNextHit === true,
      sourceIsHero: source !== null && source.id === this.w.hero.id,
      sourceIsAlly: source !== null && source.kind === 'mob' && (source as MobState).alignment === 'ally',
    })
    if (result.clearIgnoreNextHit) data.ignoreNextHit = false
    if (result.left === null) {
      buff.active = false
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
      this.w.actors = this.w.actors.filter(entry => entry.id !== buff.id)
      return
    }
    data.left = result.left
  }

export function isCleansedImpl(this: Engine, target: Mutable<CharState>): boolean {
    return (target.cleanseTurns ?? 0) > 0
  }

/** PotionOfCleansing.cleanse: detach every negative buff, then add Cleanse turns. */
export function cleanseActorImpl(this: Engine, target: Mutable<CharState>, duration = 5): void {
    this.detachNegativeBuffs(target)
    // `Roots.detach` clears the rooted flag; the Web port stores Roots on the
    // character rather than as a buff actor.
    target.rooted = false
    target.rootedTurns = 0
    target.paralysed = 0
    target.cleanseTurns = Math.max(target.cleanseTurns ?? 0, duration)
    if (target.kind === 'hero') {
      const hunger = this.w.systems.find(component => component.typeId === 'survival:hunger')
      if (hunger && typeof hunger.data.level === 'number') hunger.data.level = 0
      this.refreshVision()
    }
    this.emit('buff', target, null, { action: 'cleanse', turns: target.cleanseTurns })
  }

/** Upstream `Buff.prolong` -> `Actor.postpone`: max of remaining and requested duration. */
export function prolongBuffImpl(this: Engine, target: Mutable<CharState>, kind: 'haste', turns: number): void {
    const buff = this.w.actors.find(a => a.active && a.typeId === `buff:${kind}` && a.components[0]?.data.targetId === target.id)
    if (buff) { buff.components[0]!.data.left = Math.max(Number(buff.components[0]!.data.left ?? 0), turns); return }
    this.addBuff(target, kind, turns)
  }

/**
 * `Bleeding.source` (`Bleeding.java`): the buff remembers the class that
 * attached it. `act()` only reads it to tell a `Chasm` fall from a
 * `Sacrificial` proc, and the rest of the tick is identical, so the port stores
 * the tag on the attached component instead of keeping a parallel map.
 */
export function markBleedSourceImpl(this: Engine, target: Mutable<CharState>, source: 'chasm' | 'sacrificial' | 'vorpal', left: number): void {
    const buff = this.w.actors.find(a => a.active && a.typeId === 'buff:bleeding' && a.components[0]?.data.targetId === target.id)
    // `Bleeding.set` only replaces the source when the new level wins.
    if (buff && Number(buff.components[0]!.data.left) === left) buff.components[0]!.data.source = source
  }

/**
 * `Bleeding.set(level, source)`: always rolls `NormalFloat(level/2, level)`
 * first, then only raises an existing bleed. The source changes only when the
 * rolled level wins, matching upstream.
 */
export function setBleedingImpl(this: Engine, target: Mutable<CharState>, level: number, source: 'vorpal' | 'chasm' | 'sacrificial'): void {
  const rolled = this.random.NormalFloat(level / 2, level)
  this.addBuff(target, 'bleeding', rolled)
  const buff = this.w.actors.find(a => a.active && a.typeId === 'buff:bleeding' && a.components[0]?.data.targetId === target.id)
  if (buff && Number(buff.components[0]!.data.left) === rolled) buff.components[0]!.data.source = source
}

export function addBuffImpl(this: Engine, target: Mutable<CharState>, kind: 'healing' | 'ooze' | 'bleeding' | 'poison' | 'burning' | 'weakness' | 'vulnerable' | 'cripple' | 'blindness' | 'chill' | 'frost' | 'hex' | 'haste' | 'amok' | 'vertigo' | 'daze' | 'drowsy' | 'slow' | 'paralysis' | 'doom', left: number): void {
    if (target.typeId === 'mob:gnoll-geomancer' && (target as Mutable<MobState>).ai === 'sleeping') return
    // `Drowsy.attachTo`/`MagicalSleep.attachTo`: `Char.isImmune(Sleep.class)`.
    if (kind === 'drowsy' && target.kind === 'mob' && SLEEP_IMMUNE_MOB_TYPE_IDS.has(target.typeId)) return
    // `Sheep.add(Buff)` always returns false.
    if (target.typeId === 'mob:sheep' || target.typeId === 'mob:sentry' || target.typeId === 'mob:crystal-spire' || target.typeId === 'mob:lotus') return
    // `Pylon.add`: inactive pylons reject every buff/debuff.
    if (target.typeId === 'mob:pylon' && !(target as unknown as MobState).pylonActive) return
    // `VaultBossElemental.add`: opposing elemental buffs are consumed for 5-10.
    if (target.typeId === 'mob:vault-boss-elemental') {
      const form = (target as unknown as MobState).vaultBossForm
      if ((form === 'fire' && (kind === 'chill' || kind === 'frost')) || (form === 'frost' && kind === 'burning')) {
        this.damage(target, this.random.IntRange(5, 10), null, false, { sourceBuff: 'effect:vault-boss-form' })
        return
      }
    }
    // `Char.isImmune(Burning.class)` adds the class for any armor with the
    // Brimstone glyph (`Char.java:1388-1390`), and `Buff.attachTo` refuses the
    // attachment outright (`Buff.java:67-69`). `Burning.reignite` then grants
    // Barrier shield for a Brimstone wearer (`Burning.java:198-212`).
    if (kind === 'burning' && charGlyphLevelImpl.call(this, target, 'brimstone', false) >= 0) {
      const multiplier = glyphProcChanceMultiplierImpl.call(this, target)
      const { gain, cap } = brimstoneBarrierGain(multiplier, this.random.Float())
      if (cap > 0 && gain > 0) {
        this.applyBarrierActor(target)
        if (target.shielding < cap) this.incBarrierShield(target, Math.min(gain, cap - target.shielding))
      }
      return
    }
    // `Tengu.add`: while removed from the level only Doom could attach; the
    // port has no Doom buff, so all attachments are refused.
    if (target.typeId === 'mob:tengu' && this.map().typeId === 'level:prison-boss') {
      const state = this.prisonFightState()
      if (state !== 'fight_start' && state !== 'arena') return
    }
    const definition = this.dep.definitions.get(target.typeId) as { readonly properties?: readonly string[] } | undefined
    const properties = definition?.properties ?? []
    // `Elemental.add(Buff)` runs before `Char.add`, so a harmful element deals
    // NormalIntRange(HT/2, HT*3/5) and is refused even through Cleanse.
    if ((kind === 'chill' && properties.includes('FIRE'))
      || (kind === 'frost' && properties.includes('FIRE'))
      || (kind === 'burning' && properties.includes('FROST'))) {
      this.damage(target, this.random.NormalIntRange(Math.trunc(target.ht / 2), Math.trunc(target.ht * 3 / 5)), null)
      return
    }
    // PotionOfCleansing.Cleanse: negative buffs cannot attach while active.
    if (kind !== 'healing' && kind !== 'haste' && this.isCleansed(target)) return
    // `MagicalSight` immunity: Blindness cannot attach while the buff is up.
    if (kind === 'blindness' && this.hasBuff(target, 'buff:magical-sight')) return
    // ElixirOfDragonsBlood/IcyTouch/ToxicEssence `Buff.immunities`:
    // FireImbue blocks Burning, FrostImbue blocks Chill/Frost, ToxicImbue blocks Poison.
    if (kind === 'burning' && this.hasBuff(target, 'buff:fire-imbue')) return
    // `ChampionEnemy.Blazing` immunities.add(Burning.class).
    if (kind === 'burning' && target.kind === 'mob' && (target as unknown as MobState).championType === 'blazing') return
    // `ChampionEnemy.AntiMagic` adds AntiMagic.RESISTS; the integrated debuffs
    // from that set are Weakness/Vulnerable/Hex (Charm is handled below).
    if (target.kind === 'mob' && (target as unknown as MobState).championType === 'antimagic'
      && (kind === 'weakness' || kind === 'vulnerable' || kind === 'hex')) return
    if ((kind === 'chill' || kind === 'frost') && this.hasBuff(target, 'buff:frost-imbue')) return
    if (kind === 'poison' && this.hasBuff(target, 'buff:toxic-imbue')) return
    // Frost immunities: can't chill what's already frozen.
    if (kind === 'chill' && this.hasBuff(target, 'buff:frost')) return
    if (target.typeId === 'mob:crystal-wisp' && (kind === 'poison' || kind === 'bleeding')) return // Char.Property.INORGANIC
    // `PrismaticImage.immunities`: ToxicGas (modelled as Poison here) and Burning.
    if (target.typeId === 'mob:prismatic-image' && (kind === 'poison' || kind === 'burning')) return
    if (kind === 'burning' && properties.includes('FIRE')) return
    // `Piranha.immunities.add(Burning.class)`.
    if (kind === 'burning' && isPiranhaType(target.typeId)) return
    if (kind === 'chill' && properties.includes('FROST')) return
    // `Doom` is a permanent marker: `Buff.affect(enemy, Doom.class)` stores no
    // timer, so the shared FlavourBuff duration path below does not apply.
    if (kind === 'doom') { attachDoomImpl.call(this, target); return }
    // `Buff.affect`/`prolong`: `duration * target.resist(clazz)` (0.5 when resisted).
    if (target.kind === 'mob') left = resistedBuffDuration(target.typeId, kind, left)
    let buff = this.w.actors.find(a => a.active && a.typeId === `buff:${kind}` && a.components[0]?.data.targetId === target.id)
    if (buff) { buff.components[0]!.data.left = kind !== 'ooze' ? Math.max(Number(buff.components[0]!.data.left), left) : left; if (kind === 'ooze') buff.components[0]!.data.acted = false; return }
    const id = this.w.scheduler.nextActorId++
    buff = { id, typeId: `buff:${kind}`, kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority: kind === 'healing' ? -1 : -30, active: true, components: [{ typeId: `engine:${kind}`, version: 1, data: { targetId: target.id, left, ...(kind === 'ooze' ? { acted: false } : {}) } }] }
    this.w.actors.push(buff); target.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'attach', typeId: buff.typeId })
    // `Paralysis.attachTo`: one `target.paralysed++` per attached buff; the
    // matching `detach()` decrements it exactly once (tick, cleanse, death).
    if (kind === 'paralysis') target.paralysed += 1
    // `Statue.add`: a negative buff wakes a passive statue (ArmoredStatue inherits).
    if (target.kind === 'mob' && (target.typeId === 'mob:statue' || target.typeId === 'mob:armored-statue')
      && (target as Mutable<MobState>).ai === 'passive' && NEGATIVE_MOB_BUFFS.has(`buff:${kind}`)) {
      ;(target as Mutable<MobState>).ai = 'hunting'
      ;(target as Mutable<MobState>).alerted = true
    }
    if (target.kind === 'hero' && kind === 'blindness') this.refreshVision()
    if (kind === 'frost') {
      // Frost.attachTo: detach Burning/Chill, add one paralysis, and freeze one
      // non-unique potion or MysteryMeat in the hero's backpack.
      this.removeBuffType(target, 'buff:burning')
      this.removeBuffType(target, 'buff:chill')
      target.paralysed = Math.max(target.paralysed, 1)
      if (target.kind === 'hero') {
        const freezable = this.w.items.filter(item => {
          if (item.location.kind !== 'inventory' || item.location.ownerId !== target.id || item.location.containerId !== null) return false
          const def = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
          return (def?.category === 'potion' && def.unique === false) || item.typeId === 'item:mystery-meat'
        })
        if (freezable.length > 0) {
          const item = freezable[this.random.Int(freezable.length)]!
          this.w.items = this.w.items.filter(entry => entry.id !== item.id)
          this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== item.id)
          this.emit('item', target, null, { action: 'frost-shatter', itemId: item.id, typeId: item.typeId }, target.pos, target.pos)
          this.shatterPotion(target.pos, item.typeId)
        }
      }
    }
  }

/**
 * `MagicalSleep.attachTo` for the hero: no-op at full HP (upstream detaches
 * immediately), otherwise `paralysed++` and a persistent buff actor. `act`
 * heals one HP per turn and detaches at full HP; damage detaches it early.
 */
export function attachHeroMagicalSleepImpl(this: Engine, hero: Mutable<CharState>): void {
    if (hero.hp >= hero.ht) return
    if (this.hasBuff(hero, 'buff:magical-sleep')) return
    hero.paralysed += 1
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId: 'buff:magical-sleep', kind: 'buff', levelId: hero.levelId, time: this.w.scheduler.now,
      priority: -30, active: true,
      components: [{ typeId: 'engine:magical-sleep', version: 1, data: { targetId: hero.id } }],
    }
    this.w.actors.push(buff)
    hero.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', hero, null, { action: 'magical-sleep' }, hero.pos, hero.pos)
  }

/**
   * Attach (or prolong) one exotic-potion FlavourBuff. Upstream
   * `Buff.prolong`: an existing instance adds `turns`, otherwise a fresh actor
   * is created. `left` is stored as a float so spell/potion duration math
   * round-trips like the Java field.
   */
export function attachTimedBuffImpl(this: Engine, target: Mutable<CharState>, typeId: ContentId, componentTypeId: ContentId, turns: number, extra: Mutable<JsonObject> = {}): void {
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === typeId && actor.components[0]?.data.targetId === target.id)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      data.left = Number(data.left ?? 0) + turns
      for (const [key, value] of Object.entries(extra)) data[key] = value
      return
    }
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId, kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority: -30, active: true,
      components: [{ typeId: componentTypeId, version: 1, data: { targetId: target.id, left: turns, ...extra } as Mutable<JsonObject> }],
    }
    this.w.actors.push(buff)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'attach', typeId }, target.pos, target.pos)
  }

/**
   * Attach or update one timed buff with explicit `set`/`add`/`max` semantics.
   * `Buff.affect(...).set` replaces the timer (Fire/Toxic Imbue), `Buff.prolong`
   * adds to it (Frost Imbue), and `AquaHealing.set` only raises the pool.
   */
export function upsertTimedBuffImpl(this: Engine, target: Mutable<CharState>, typeId: ContentId, componentTypeId: ContentId, left: number, extra: Mutable<JsonObject> = {}, mode: 'set' | 'add' | 'max' = 'set'): Mutable<ActorState> {
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === typeId && actor.components[0]?.data.targetId === target.id)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      const current = Number(data.left ?? 0)
      data.left = mode === 'add' ? current + left : mode === 'max' ? Math.max(current, left) : left
      for (const [key, value] of Object.entries(extra)) data[key] = value
      return existing
    }
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId, kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority: -30, active: true,
      components: [{ typeId: componentTypeId, version: 1, data: { targetId: target.id, left, ...extra } as Mutable<JsonObject> }],
    }
    this.w.actors.push(buff)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'attach', typeId }, target.pos, target.pos)
    return buff
  }

/** `PotionOfShielding`: `Barrier.setShield` only raises the current shield. */
export function applyBarrierImpl(this: Engine, target: Mutable<CharState>, shield: number): void {
    target.shielding = Math.max(target.shielding, shield)
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:barrier' && actor.components[0]?.data.targetId === target.id)
    if (!existing) {
      const id = this.w.scheduler.nextActorId++
      this.w.actors.push({
        id, typeId: 'buff:barrier', kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority: -30, active: true,
        components: [{ typeId: 'engine:barrier', version: 1, data: { targetId: target.id, partialLostShield: 0 } }],
      })
      target.buffIds.push(id)
      this.w.scheduler.actorOrder.push(id)
    }
    this.emit('buff', target, null, { action: 'barrier', shielding: target.shielding }, target.pos, target.pos)
  }

/** `Barrier.incShield`: adds to the current shield and clears partial loss. */
export function incBarrierShieldImpl(this: Engine, target: Mutable<CharState>, amount: number): void {
    target.shielding += amount
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:barrier' && actor.components[0]?.data.targetId === target.id)
    if (existing) existing.components[0]!.data.partialLostShield = 0
    else this.applyBarrierActor(target)
    this.emit('buff', target, null, { action: 'barrier-inc', shielding: target.shielding }, target.pos, target.pos)
  }

export function applyBarrierActorImpl(this: Engine, target: Mutable<CharState>): void {
    if (this.w.actors.some(actor => actor.active && actor.typeId === 'buff:barrier' && actor.components[0]?.data.targetId === target.id)) return
    const id = this.w.scheduler.nextActorId++
    this.w.actors.push({
      id, typeId: 'buff:barrier', kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority: -30, active: true,
      components: [{ typeId: 'engine:barrier', version: 1, data: { targetId: target.id, partialLostShield: 0 } }],
    })
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
  }

/**
   * `RemainsItem.execute(AC_USE)`: one class-specific effect, one tick, detach.
   * BowFragment/BrokenStaff/TornPage/SealShard are complete; CloakScrap needs
   * per-artifact `ArtifactBuff.charge` and BrokenHilt needs PhysicalEmpower.
   */
export function useRemainsItemImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    const typeId = item.typeId
    if (typeId === ITEM_IDS.tornPage) {
      const heal = Math.round(hero.ht / 10)
      hero.hp = Math.min(hero.ht, hero.hp + heal)
      this.emit('heal', hero, hero, { amount: heal, action: 'remains-torn-page' })
    } else if (typeId === ITEM_IDS.brokenStaff) {
      // `hero.belongings.charge(1f)`; ScrollOfRecharging.charge is particles only.
      this.chargeWands(1)
      this.emit('item', hero, null, { action: 'remains-broken-staff' })
    } else if (typeId === ITEM_IDS.sealShard) {
      // `SealShard.doEffect`: `incShield(round(HT/5))`, then float the grant.
      const shield = Math.round(hero.ht / 5)
      this.incBarrierShield(hero, shield)
      this.emit('buff', hero, null, { action: 'remains-seal-shard', amount: shield, shielding: hero.shielding }, hero.pos, hero.pos)
    } else if (typeId === ITEM_IDS.bowFragment) {
      this.bowFragmentGrass(hero)
    } else if (typeId === ITEM_IDS.brokenHilt) {
      // `BrokenHilt.doEffect`: PhysicalEmpower.set(max(2, hero.lvl/3), 2).
      this.attachPhysicalEmpower(Math.max(2, Math.trunc(hero.level / 3)), 2)
    } else if (typeId === ITEM_IDS.cloakScrap) {
      // `CloakScrap.doEffect`: ArtifactRecharge.chargeArtifacts(hero, 4f).
      this.chargeEquippedArtifact(4)
    } else {
      requireRule(false, 'unimplemented', `Remains effect for ${typeId} is not implemented`)
    }
    this.consume(item, 'consume')
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'remains-used', typeId })
  }

/** `BowFragment.doEffect`: grass in the 9 cells, then high grass in 5 of them. */
export function bowFragmentGrassImpl(this: Engine, hero: Mutable<HeroState>): void {
    const map = this.map()
    const offsets = [...neighbours9(map.width)]
    this.random.shuffle(offsets)
    const cells = offsets.map(offset => hero.pos + offset).filter(cell => this.validCell(cell))
    for (const cell of cells) {
      if (([Terrain.EMPTY, Terrain.EMBERS, Terrain.EMPTY_DECO] as readonly number[]).includes(map.terrain[cell]!)) this.setTerrain(cell, Terrain.GRASS)
    }
    for (const cell of cells.slice(Math.max(0, cells.length - 5))) {
      const terrain = map.terrain[cell]
      if (([Terrain.EMPTY, Terrain.EMPTY_DECO, Terrain.EMBERS, Terrain.GRASS, Terrain.FURROWED_GRASS] as readonly number[]).includes(terrain!)
        && this.plantAtCell(cell) === null) this.setTerrain(cell, Terrain.HIGH_GRASS)
    }
    this.refreshVision()
  }

/**
   * `Barkskin.conditionallyAppend(ch, level, interval)`: same-interval instances
   * reset to the stronger level and a full interval; a higher-interval instance
   * is appended separately. The Web port keeps one potion tracker (interval 50)
   * and reads its level as flat armor in `damage`.
   */
export function applyBarkskinImpl(this: Engine, target: Mutable<HeroState>, level: number, interval: number): void {
    const value = Math.max(0, Math.trunc(level))
    if (value <= 0) return
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:barkskin' && actor.components[0]?.data.targetId === target.id)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      if (Number(data.level ?? 0) <= value) {
        data.level = value
        data.interval = interval
        data.left = interval
      }
    } else {
      const id = this.w.scheduler.nextActorId++
      this.w.actors.push({
        id, typeId: 'buff:barkskin', kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now, priority: -30, active: true,
        components: [{ typeId: 'engine:barkskin', version: 1, data: { targetId: target.id, level: value, interval, left: interval } }],
      })
      target.buffIds.push(id)
      this.w.scheduler.actorOrder.push(id)
    }
    this.emit('buff', target, null, { action: 'barkskin', armor: value, interval }, target.pos, target.pos)
  }

/** `MagicalSight.DISTANCE`: 12-cell mind vision through walls. */
export function magicalSightActiveImpl(this: Engine, target: CharState): boolean {
    return this.hasBuff(target, 'buff:magical-sight')
  }

/** DivineInspirationTracker.isBoosted tiers (1-4). */
export function divineInspirationTiersImpl(this: Engine): readonly (1 | 2 | 3 | 4)[] {
    const buff = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:divine-inspiration' && actor.components[0]?.data.targetId === this.w.hero.id)
    const tiers = buff?.components[0]?.data.tiers
    return Array.isArray(tiers)
      ? tiers.filter((tier): tier is 1 | 2 | 3 | 4 => Number.isSafeInteger(tier) && Number(tier) >= 1 && Number(tier) <= 4)
      : []
  }

/** `PotionOfDivineInspiration.DivineInspirationTracker.setBoosted`. */
export function boostDivineTierImpl(this: Engine, tier: 1 | 2 | 3 | 4): void {
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:divine-inspiration' && actor.components[0]?.data.targetId === this.w.hero.id)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      const tiers = Array.isArray(data.tiers) ? data.tiers as Mutable<number[]> : []
      if (!tiers.includes(tier)) tiers.push(tier)
      data.tiers = tiers
    } else {
      const id = this.w.scheduler.nextActorId++
      this.w.actors.push({
        id, typeId: 'buff:divine-inspiration', kind: 'buff', levelId: this.w.hero.levelId, time: this.w.scheduler.now, priority: -30, active: true,
        components: [{ typeId: 'engine:divine-inspiration', version: 1, data: { targetId: this.w.hero.id, tiers: [tier] } }],
      })
      this.w.hero.buffIds.push(id)
      this.w.scheduler.actorOrder.push(id)
    }
    this.emit('buff', this.w.hero, null, { action: 'divine-inspiration', tier, tiers: [...this.divineInspirationTiers()] }, this.w.hero.pos, this.w.hero.pos)
  }

/**
 * `Buff.detach()` for every NEGATIVE buff on a character. `LostInventory` is
 * not a buff actor in the Web slice, so nothing needs excluding here. Shared
 * by `PotionOfCleansing.cleanse` and the non-Cleric `Talent.CLEANSE`.
 */
export function detachNegativeBuffsImpl(this: Engine, target: Mutable<CharState>): boolean {
    let removed = false
    for (const buff of this.w.actors.filter(actor => actor.active && NEGATIVE_MOB_BUFFS.has(actor.typeId) && target.buffIds.includes(actor.id))) {
      const c = buff.components[0]
      buff.active = false
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
      this.w.actors = this.w.actors.filter(actor => actor.id !== buff.id)
      if (c?.typeId === 'engine:aggression') this.resetAggressionAggro(target)
      if (c?.typeId === 'engine:amok' && target.kind === 'mob') {
        const mob = target as Mutable<MobState>
        mob.enemyId = null
        mob.target = null
        mob.enemySeen = false
      }
      if (c?.typeId === 'engine:frost') {
        target.paralysed = Math.max(0, target.paralysed - 1)
        if (this.map().water[target.pos]) addBuffImpl.call(this, target, 'chill', 5)
      }
      // `Paralysis.detach`: the buff owns one count of the shared counter.
      if (c?.typeId === 'engine:paralysis') target.paralysed = Math.max(0, target.paralysed - 1)
      if (c?.typeId === 'engine:blindness' && target.kind === 'hero') this.refreshVision()
      removed = true
    }
    return removed
  }

/** Detach every buff actor of one type from a character. */
export function removeBuffTypeImpl(this: Engine, target: Mutable<CharState>, typeId: string): void {
    for (const buff of this.w.actors.filter(actor => actor.active && actor.typeId === typeId && target.buffIds.includes(actor.id))) {
      buff.active = false
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
      // This path detaches without a tick, so `Paralysis.detach` still has to
      // release its one count of the shared counter.
      if (buff.components[0]?.typeId === 'engine:paralysis') target.paralysed = Math.max(0, target.paralysed - 1)
    }
  }

/**
   * Real callbacks for `engine-ascension`; no callback is a silent no-op.
   * `Mob.reset`, `Level.spawnMob`, `Shopkeeper.flee`, `Level.set` and
   * `Healing.setHeal` use the same world mutations as their other callers.
   */
export function ascensionContextImpl(this: Engine): AscensionContext {
    return {
      w: this.w,
      random: this.random,
      damage: (targetId, amount, source) => {
        const target = targetId === this.w.hero.id
          ? this.w.hero
          : this.w.mobs.find(mob => mob.id === targetId && mob.active && mob.hp > 0)
        requireRule(target, 'invalid-target', `Ascension damage target ${targetId} is missing`)
        // `AscensionChallenge.onDeath` validates death-from-friendly-magic.
        this.damage(target!, amount, null, false, {
          sourceBuff: source === 'ascension-challenge' ? 'effect:ascension-challenge' : 'buff:hunger',
        })
        return { killed: !target!.active || target!.hp <= 0 }
      },
      resetMob: mobId => this.resetAscensionMob(mobId),
      spawnMob: distanceLimit => this.spawnAscensionMob(distanceLimit),
      removeShopkeeper: mobId => {
        const mob = this.w.mobs.find(entry => entry.id === mobId)
        requireRule(mob && mob.active && mob.hp > 0, 'invalid-target', 'Shopkeeper to flee is missing')
        shopkeeperFlee(this.shopContext(), mob as Mutable<MobState>)
      },
      setTerrain: (cell, terrain) => this.setTerrain(cell, terrain),
      // `AscensionChallenge` calls the 3-arg `Healing.setHeal`, which never
      // applies the Vial of Blood effect (`applyVialEffect` is always false).
      setHealing: input => this.setHealing(input.targetId, input.amount, input.percentPerTick, input.flatPerTick, input.applyVialEffect ? this.trinketLevel(TRINKET_IDS.vialOfBlood) : -1),
      log: (tone, messageKey, args) => this.emit('log', this.w.hero, null, { action: 'ascension', tone, messageKey, ...(args ?? {}) }),
      // Badges.validateDeathFromFriendlyMagic is a global badge side effect;
      // badges are not ported (see PLAYABLE_STATUS). Dungeon.fail's run result
      // is applied below.
      validateDeathFromFriendlyMagic: () => { /* badge not ported */ },
      failRun: () => { this.stats().gameWon = false },
      ghostHeroSayAppeared: actorId => {
        const ghost = this.w.mobs.find(mob => mob.id === actorId && mob.active)
        if (ghost) this.emit('buff', ghost, this.w.hero, { action: 'ghost-hero-say-appeared' }, ghost.pos, this.w.hero.pos)
      },
      spawningWeight: mob => mob.typeId === 'mob:crystal-guardian' || mob.typeId === 'mob:crystal-spire' ? 0 : defaultAscensionSpawningWeight(mob),
    }
  }

/** Hero.belongings.getItem(Amulet.class): carried or worn, not a floor heap. */
export function heroCarriesAmuletImpl(this: Engine): boolean {
    return this.w.items.some(item => item.typeId === AMULET_TYPE_ID
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === this.w.hero.id)
  }

/**
   * `Mob.reset()` in the pinned checkout, for the mobs live in this port.
   * Base `Mob.reset()` returns false: the level removes the mob WITHOUT
   * `Mob.destroy`, so no XP, loot or death effects. Only these subclasses
   * override it:
   *   Mimic/GoldenMimic/EbonyMimic/CrystalMimic -> WANDERING unless PASSIVE, true
   *   Wraith                                   -> WANDERING, true
   *   Piranha, Statue (and GuardianTrap.Guardian), Shopkeeper (both the regular
   *   and Imp variants), RatKing -> true
   * Every other ported mob inherits the base false. A newly ported subclass
   * with a reset() override must be added here.
   */
export function resetAscensionMobImpl(this: Engine, mobId: ActorId): boolean {
    const mob = this.w.mobs.find(entry => entry.id === mobId)
    requireRule(mob && mob.active && mob.hp > 0, 'invalid-target', 'Mob to reset is missing')
    switch (mob!.typeId) {
      case 'mob:mimic':
      case 'mob:golden-mimic':
      case 'mob:ebony-mimic':
      case 'mob:crystal-mimic':
        if (mob!.ai !== 'passive') mob!.ai = 'wandering'
        return true
      case 'mob:wraith':
        mob!.ai = 'wandering'
        return true
      case 'mob:crystal-spire':
      case 'mob:crystal-guardian':
      case 'mob:piranha':
      case 'mob:statue':
      case 'mob:armored-statue':
      case 'mob:guardian':
      case 'mob:shopkeeper':
      case 'mob:imp-shopkeeper':
      case 'mob:rat-king':
        return true
      default:
        return false
    }
  }

/**
   * `Level.spawnMob(int disLimit)`, the first-ascent floor population rule.
   * `createMob()` builds a fresh MobSpawner rotation (the per-level cache is
   * empty after generation), then the mob becomes WANDERING unless PASSIVE.
   * Placement uses `randomRespawnCell` (up to 30 `Random.Int(length)` draws:
   * not hero FOV, passable, not occupied) inside up to 30 tries until the
   * `PathFinder` distance from the hero is at least `disLimit`. A failed
   * placement is a legal `false` and adds no mob; the created id is still
   * consumed, as upstream's Actor constructor does.
   */
export function spawnAscensionMobImpl(this: Engine, distanceLimit: number): AscensionSpawnOutcome {
    return spawnLevelMob.call(this, distanceLimit, 'ascension-spawn')
  }

/**
   * `Level.spawnMob(4)` for `SacrificialFire.bonusSpawns`. Same placement and
   * RNG draws as the ascension path, but no ascension-spawn event (the fire
   * still gets `Mob.onAdd` scaling if the amulet is held).
   */
export function spawnSacrificialMobImpl(this: Engine, distanceLimit: number): boolean {
    return spawnLevelMob.call(this, distanceLimit, null).spawned
  }

function spawnLevelMob(this: Engine, distanceLimit: number, emitAction: string | null): AscensionSpawnOutcome {
    const map = this.map()
    const rotation = createMobRotation(this.random, map.depth)
    const drawn = drawMobFromRotation(this.random, map.depth, rotation)
    const typeId = drawn.typeId
    const definition = this.dep.definitions.get(typeId) as MobDefinition | undefined
    requireRule(definition?.kind === 'mob' && definition.status !== 'unimplemented', 'unimplemented', `Level.spawnMob drew unimplemented mob ${typeId}`)
    const id = this.w.scheduler.nextActorId
    const mob = clone(this.dep.createMob(typeId, id, map, 0, this.random)) as Mutable<MobState>
    if (drawn.lootCategory) mob.lootCategory = drawn.lootCategory
    this.applyChampionRoll(mob, drawn.championType, this.artifactScalingDepth())
    // The id is consumed even when placement fails (Mob constructor).
    this.w.scheduler.nextActorId++
    if (mob.ai !== 'passive') mob.ai = 'wandering'
    const pathPassable = map.passable.map((passable, cell) => passable || (terrainFlags(map.terrain[cell]!) & TerrainFlag.AVOID) !== 0)
    const distance = distanceMap(map.width, map.height, this.w.hero.pos, pathPassable)
    const occupied = new Set(this.occupied())
    const randomRespawnCell = (): number => {
      let count = 0
      for (;;) {
        if (++count > 30) return -1
        const cell = this.random.Int(map.terrain.length)
        if (map.heroFov[cell] || !map.passable[cell] || occupied.has(cell)) continue
        return cell
      }
    }
    let tries = 30
    let pos = -1
    do {
      pos = randomRespawnCell()
      tries--
    } while ((pos === -1 || distance[pos]! < distanceLimit) && tries > 0)
    if (this.w.hero.active && this.w.hero.hp > 0 && pos !== -1 && distance[pos]! >= distanceLimit) {
      mob.pos = pos
      mob.previousPos = pos
      // GameScene.add(mob) -> Actor.addDelayed uses ceil(now) for a new mob.
      mob.time = Math.ceil(this.w.scheduler.now)
      this.w.mobs.push(mob)
      this.map().mobIds.push(mob.id)
      this.w.scheduler.actorOrder.push(mob.id)
      this.ascensionOnMobAdded(mob)
      if (emitAction !== null) {
        this.emit('buff', this.w.hero, mob, { action: emitAction, typeId: mob.typeId, cell: pos }, this.w.hero.pos, pos)
      }
      return { spawned: true, mobId: mob.id }
    }
    return { spawned: false, mobId: null }
  }

/** `Mob.onAdd` first-add HT scaling for a mob that is being added now. */
export function ascensionOnMobAddedImpl(this: Engine, mob: Mutable<MobState>): void {
    scaleAscensionMobOnFirstAdd(this.ascensionContext(), mob, true)
  }

/**
   * `Healing.setHeal(amount, percentPerTick, flatPerTick, applyVialEffect)`.
   * Multiple sources do not overlap; they keep the max of every property.
   * Older saves carry only `left`; they read as percent 0.25 / flat 0, which
   * is the original 25%-of-left tick, so old heals are unchanged.
   */
export function setHealingImpl(this: Engine, targetId: ActorId, amount: number, percentPerTick: number, flatPerTick: number, vialLevel = -1): void {
    const target = targetId === this.w.hero.id
      ? this.w.hero
      : this.w.mobs.find(mob => mob.id === targetId)
    requireRule(target && target.active && target.hp > 0, 'invalid-target', 'Healing target is missing')
    requireRule(Number.isSafeInteger(amount) && amount > 0 && Number.isFinite(percentPerTick) && percentPerTick >= 0 && Number.isSafeInteger(flatPerTick) && flatPerTick >= 0, 'invalid-target', 'Invalid Healing.setHeal arguments')
    requireRule(Number.isSafeInteger(vialLevel) && vialLevel >= -1 && vialLevel <= 3, 'invalid-target', 'Invalid VialOfBlood level')
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:healing' && actor.components[0]?.data.targetId === targetId)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      const oldPercent = typeof data.percent === 'number' ? Number(data.percent) : 0.25
      const oldFlat = typeof data.flat === 'number' ? Number(data.flat) : 0
      data.left = Math.max(Number(data.left), amount)
      data.percent = Math.fround(Math.max(oldPercent, percentPerTick))
      data.flat = Math.max(oldFlat, flatPerTick)
      // Healing.setHeal always writes bloodVialLimitingLevel, even when a later
      // source does not use the vial (it resets to -1).
      data.vialLevel = vialLevel
      return
    }
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId: 'buff:healing', kind: 'buff', levelId: target!.levelId, time: this.w.scheduler.now, priority: -1, active: true,
      components: [{ typeId: 'engine:healing', version: 1, data: { targetId, left: amount, percent: Math.fround(percentPerTick), flat: flatPerTick, vialLevel } }],
    }
    this.w.actors.push(buff)
    target!.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target!, null, { action: 'healing-set', left: amount, percent: Math.fround(percentPerTick), flat: flatPerTick, vialLevel })
  }

/** MiningLevel overrides cooldown with 3*50, including amulet/dark/sundial. */
export function miningRespawnerTurnImpl(this: Engine, actor: Mutable<ActorState>): void {
    const map = this.map()
    const component = actor.components.find(c => c.typeId === 'engine:mining-respawner')
    requireRule(actor.typeId === 'actor:mining-respawner' && component && map.typeId === 'level:mining' && map.branch === 1 && actor.levelId === map.id && component.data.ownerLevelId === map.id, 'unimplemented', 'Unsupported respawner owner')
    requireRule(this.challengeMask() === 0, 'unimplemented', 'Mining respawner supports normal runs only')
    // Normal mine roster: Wisp/Guard count 1; Guardian/Sapper MINIBOSS and
    // Spire spawningWeight=0. Do not turn static encounter actors into capacity.
    const enemies = this.w.mobs.filter(m => m.levelId === map.id && m.hp > 0 && m.alignment === 'enemy')
    requireRule(enemies.every(m => ['mob:crystal-wisp', 'mob:gnoll-guard', 'mob:crystal-guardian', 'mob:crystal-spire', 'mob:gnoll-sapper', 'mob:gnoll-geomancer'].includes(m.typeId)), 'unimplemented', 'Mining spawningWeight is only ported for the normal mining roster')
    const count = enemies.filter(m => !this.charProperties(m).includes('MINIBOSS') && !['mob:crystal-guardian', 'mob:crystal-spire', 'mob:gnoll-sapper', 'mob:gnoll-geomancer'].includes(m.typeId)).length
    const limit = 2 + map.depth % 5 + this.random.Int(3)
    if (count >= limit) { this.spend(actor, 150); return }
    const path = distanceMap(map.width, map.height, this.w.hero.pos, map.passable.map((p, cell) => p || (terrainFlags(map.terrain[cell]!) & TerrainFlag.AVOID) !== 0))
    // Constructor (Wisp Int(3)) precedes every placement draw, even on failure.
    const mob = clone(this.dep.createMob(component.data.quest === 'crystal' ? 'mob:crystal-wisp' : 'mob:gnoll-guard', this.w.scheduler.nextActorId++, map, 0, this.random)) as Mutable<MobState>
    if (mob.ai !== 'passive') mob.ai = 'wandering'
    const rooms = component.data.rooms as { type: string; left: number; top: number; right: number; bottom: number }[]
    const occupied = new Set(this.occupied())
    const exit = map.transitions.find(t => t.type === 'regular-exit') ?? map.transitions.find(t => t.type === 'branch-entrance')
    const exitCell = exit ? normalizeLevelTransition(exit, map.branch).centerCell : 0
    const randomCell = () => {
      for (let attempt = 0; attempt < 30; attempt++) {
        this.random.shuffle(rooms)
        const room = rooms.find(r => ['MineEntrance', 'MineSmallRoom', 'MineLargeRoom', 'MineGiantRoom'].includes(r.type))
        if (!room || room.type === 'MineEntrance') continue
        const x = this.random.IntRange(room.left + 1, room.right - 1)
        const y = this.random.IntRange(room.top + 1, room.bottom - 1)
        const cell = x + y * map.width
        if (!map.heroFov[cell] && !occupied.has(cell) && map.passable[cell] && !map.solid[cell] && x > room.left && x < room.right && y > room.top && y < room.bottom && cell !== exitCell) return cell
      }
      return -1
    }
    let pos = -1
    for (let attempt = 0; attempt < 30; attempt++) {
      pos = randomCell()
      if (pos !== -1 && path[pos]! >= 12) break
    }
    if (this.w.hero.hp > 0 && pos !== -1 && path[pos]! >= 12) {
      mob.pos = mob.previousPos = pos
      mob.time = Math.ceil(this.w.scheduler.now)
      this.w.mobs.push(mob); map.mobIds.push(mob.id); this.w.scheduler.actorOrder.push(mob.id)
      this.emit('level', null, mob, { action: 'mining-respawn', respawnerId: actor.id, typeId: mob.typeId }, null, pos)
      this.spend(actor, 150)
    } else this.spend(actor, 1)
  }

export function buffTurnImpl(this: Engine, buff: Mutable<ActorState>): void {
    const c = buff.components[0]
    if (c && isSurvivalComponent(c)) { this.survivalTurn(buff); return }
    // `WellFed.act`: heal every 18 remaining turns and detach below zero.
    if (c?.typeId === WELL_FED_COMPONENT_ID && buff.typeId === WELL_FED_ACTOR_TYPE_ID) {
      const hero = this.w.hero
      const data = readWellFedData(c as { typeId: string; version: number; data: Record<string, unknown> })
      const reset = (): void => {
        buff.active = false
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
        hero.buffIds = hero.buffIds.filter(id => id !== buff.id)
        this.w.actors = this.w.actors.filter(actor => actor.id !== buff.id)
      }
      if (!data || data.targetId !== hero.id || hero.hp <= 0) { reset(); return }
      const result = tickWellFed(data, { hp: hero.hp, ht: hero.ht })
      if (result.detach) { reset(); return }
      if (result.heal > 0) {
        hero.hp = Math.min(hero.ht, hero.hp + result.heal)
        this.emit('heal', hero, hero, { amount: result.heal, action: 'well-fed' })
      }
      buff.components[0] = wellFedComponent({ targetId: hero.id, left: result.left }) as Mutable<ComponentState>
      // `spend(TICK / SaltCube.hungerGainMultiplier())`; the multiplier is 1 when absent.
      this.spend(buff, Math.fround(1 / saltCubeHungerGainMultiplier(this.trinketLevel(TRINKET_IDS.saltCube))))
      return
    }
    if (buff.typeId === ASCENSION_BUFF_TYPE_IDS.challenge) {
      // AscensionChallenge.act(): beckon + 8-stack damage, then spend TICK.
      const result = tickAscension(this.ascensionContext())
      requireRule(result, 'invalid-save', 'AscensionChallenge actor is not attached to the hero')
      return
    }
    if (c?.typeId === DUST_SPAWNER_COMPONENT) {
      dustGhostSpawnerTickImpl.call(this, buff)
      return
    }
    if (c?.typeId === VAULT_ENV_COMPONENT_ID) {
      const done = tickVaultEnvironmentImpl.call(this, buff)
      if (done) {
        buff.active = false
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
        this.w.actors = this.w.actors.filter(actor => actor.id !== buff.id)
      } else this.spend(buff, 1)
      return
    }
    requireRule(c && builtinCodecs(c), 'unimplemented', `Actor ${buff.typeId} has no implemented tick`)
    const target = [this.w.hero, ...this.w.mobs].find(a => a.id === c.data.targetId)!
    const detach = () => {
      buff.active = false
      this.momentumMovedLastTurn.delete(buff.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
      target.buffIds = target.buffIds.filter(id => id !== buff.id)
      // `Paralysis.detach()`: release this buff's one count of the counter.
      if (c.typeId === 'engine:paralysis' && target) target.paralysed = Math.max(0, target.paralysed - 1)
      // Expired buffs must leave the actor list: their stored counters can be 0,
      // and keeping them makes a later save fail component validation.
      this.w.actors = this.w.actors.filter(actor => actor.id !== buff.id)
      // `DivineSenseTracker.detach`: Dungeon.observe + GameScene.updateFog.
      if (c.typeId === 'engine:divine-sense') this.refreshVision()
    }
    // `SacrificialFire.Marked` is a FlavourBuff: it expires after 2 turns and
    // `detach()` offers a dead target to the fire. The engine already resolves
    // the offering at death (see dieImpl), so this is the defensive expiry path.
    if (c.typeId === SACRIFICIAL_MARKED_COMPONENT_TYPE) {
      if (!target) {
        buff.active = false
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id)
        this.w.actors = this.w.actors.filter(actor => actor.id !== buff.id)
        return
      }
      const left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (left <= 0) {
        const dead = target.hp <= 0
        detach()
        if (dead) this.triggerSacrificialFire(target as Mutable<CharState>)
      } else c.data.left = left
      return
    }
    if (!target || target.hp <= 0) { detach(); return }
    // `BrawlersStance.act`: an active stance never expires; once turned off it
    // counts down and detaches at zero.
    if (c.typeId === BRAWLERS_STANCE_COMPONENT_TYPE_ID) {
      const state = readBrawlersStanceComponent(c)
      if (!state || target.kind !== 'hero') { detach(); return }
      const result = tickBrawlersStance(state)
      this.spend(buff, 1)
      if (result.detach) detach()
      else buff.components[0] = brawlersStanceComponent(target.id, result.state) as Mutable<ComponentState>
      return
    }
    if (c.typeId === 'engine:gnoll-rockfall') {
      const map = this.map()
      const entrance = map.terrain.indexOf(Terrain.ENTRANCE)
      for (const cell of c.data.cells as number[]) {
        const victim = this.charAtCell(cell)
        if (victim) {
          this.damage(victim, this.random.NormalIntRange(6, 12), null, false, { sourceBuff: 'effect:gnoll-rockfall' })
          // `GnollGeomancer.GnollRockFall.affectChar`: a hero hit costs 100 points.
          if (victim.kind === 'hero') this.addQuestScore(2, -100)
          if (victim.hp > 0) victim.paralysed = Math.max(victim.paralysed, victim.typeId === 'mob:gnoll-guard' ? 10 : 3)
        } else if (map.terrain[cell] !== Terrain.EMPTY_SP && (entrance < 0 || this.distance(cell, entrance) > 1) && this.random.Int(3) === 0) this.setTerrain(cell, Terrain.MINE_BOULDER)
      }
      // `DelayedRockFall.act`: the shake plays unconditionally on the fall tick.
      this.emit('terrain', target, null, { action: 'gnoll-rockfall', cells: [...(c.data.cells as number[])], shake: SHAKE_ROCKFALL })
      detach(); this.refreshVision(); return
    }
    // `MagicImmune` is a FlavourBuff: 20 turns, detached on expiry.
    if (c.typeId === MAGIC_IMMUNE_COMPONENT_ID) {
      const state = readMagicImmuneComponent(c) ?? readMagicImmunity(this.w.actors, target.id)
      if (!state) { detach(); return }
      const result = tickMagicImmunity(state)
      this.spend(buff, 1)
      if (result.detached) detach()
      else buff.components[0] = magicImmuneComponent(result.state!) as Mutable<ComponentState>
      return
    }
    // ChallengeArena.act: detach when the hero leaves the arena, tick to zero.
    if (c.typeId === CHALLENGE_ARENA_COMPONENT_ID) {
      const state = readChallengeArenaData(c.data)
      if (!state) { detach(); return }
      if (!state.positions.includes(target.pos)) {
        detach()
        this.emit('buff', target, null, { action: 'challenge-arena-exit' }, target.pos, target.pos)
        return
      }
      const left = state.left - 1
      this.spend(buff, 1)
      if (left <= 0) detach()
      else buff.components[0] = challengeArenaComponent({ ...state, left }) as Mutable<ComponentState>
      return
    }
    // Dread.act: destroy a mob that is out of hero FOV and at least 6 away,
    // otherwise tick down; `recover()` shortens the timer on damage.
    if (c.typeId === DREAD_COMPONENT_ID) {
      if (target.kind !== 'mob') { detach(); return }
      const state = readDreadData(c.data)
      if (!state) { detach(); return }
      const mob = target as Mutable<MobState>
      if (!this.map().heroFov[mob.pos] && this.distance(mob.pos, this.w.hero.pos) >= 6) {
        // Char.destroy: no death event, drops or Statistics kill; EXP is halved.
        mob.experience = Math.floor(mob.experience / 2)
        mob.hp = 0
        mob.active = false
        for (const entry of this.w.actors.filter(actor => mob.buffIds.includes(actor.id))) entry.active = false
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id && !mob.buffIds.includes(id))
        this.emit('death', mob, null, { action: 'dread-destroy' }, mob.pos, mob.pos)
        return
      }
      const left = state.left - 1
      this.spend(buff, 1)
      if (left <= 0) {
        detach()
        this.restoreFearState(mob)
      } else buff.components[0] = dreadComponent({ ...state, left }) as Mutable<ComponentState>
      return
    }
    // Aggression is a FlavourBuff: one turn per tick, detach at 0.
    if (c.typeId === AGGRESSION_COMPONENT_ID) {
      if (!Number.isSafeInteger(c.data.targetId) || !(Number(c.data.left) > 0)) { detach(); return }
      const left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (left <= 0) {
        detach()
        this.resetAggressionAggro(target)
        this.emit('buff', target, null, { action: 'aggression-expired' }, target.pos, target.pos)
      } else c.data.left = left
      return
    }
    // Terror is a FlavourBuff too (Dread's fallback for Property-immune mobs).
    if (c.typeId === TERROR_COMPONENT_ID) {
      if (target.kind !== 'mob') { detach(); return }
      const state = readTerrorData(c.data)
      if (!state) { detach(); return }
      const left = state.left - 1
      this.spend(buff, 1)
      if (left <= 0) {
        detach()
        this.restoreFearState(target as Mutable<MobState>)
      } else buff.components[0] = terrorComponent({ ...state, left }) as Mutable<ComponentState>
      return
    }
    if (c.typeId === FORESIGHT_COMPONENT_ID) {
      const state = readForesightData(c.data)
      if (!state) { detach(); return }
      const left = state.left - 1
      this.spend(buff, 1)
      if (left <= 0) detach()
      else buff.components[0] = foresightComponent({ ...state, left }) as Mutable<ComponentState>
      return
    }
    // ArtifactRecharge.act: charge every equipped artifact by min(1, left).
    if (c.typeId === ARTIFACT_RECHARGE_COMPONENT_ID) {
      const state = readArtifactRechargeData(c.data)
      if (!state) { detach(); return }
      this.chargeEquippedArtifact(artifactRechargeAmount(state.left))
      const left = state.left - 1
      this.spend(buff, 1)
      if (left <= 0) detach()
      else buff.components[0] = artifactRechargeComponent({ ...state, left }) as Mutable<ComponentState>
      return
    }
    // PrismaticGuard.act: spawn a guardian next to the hero when a visible
    // enemy is closer than 5, otherwise regenerate 0.1 HP per turn.
    if (c.typeId === PRISMATIC_GUARD_COMPONENT_ID) {
      const state = readPrismaticGuardData(c.data)
      if (!state) { detach(); return }
      const max = prismaticGuardMaxHp(this.w.hero.level)
      if (this.closestVisibleEnemy(this.w.hero)) {
        const image = this.spawnPrismaticImage(state.hp, max, state.powerOfManyTurns ?? 0)
        if (image) { detach(); return }
      }
      let hp = state.hp
      if (hp < max && lockedFloorAllowsRegeneration(this.survival())) hp = Math.min(max, Math.fround(hp + Math.fround(0.1)))
      const powerOfManyTurns = Math.max(0, (state.powerOfManyTurns ?? 0) - 1)
      buff.components[0] = prismaticGuardComponent({ targetId: state.targetId, hp, powerOfManyTurns }) as Mutable<ComponentState>
      this.spend(buff, 1)
      return
    }
    if (c.typeId === 'engine:momentum') {
      if (target.kind !== 'hero') { detach(); return }
      this.momentumTurn(buff, target)
      return
    }
    // Combo.java L127-134: decay by HoldFast's factor, spend TICK, detach at 0.
    if (c.typeId === 'engine:combo') {
      if (target.kind !== 'hero') { detach(); return }
      const state = this.comboState()
      if (!state) { detach(); return }
      const act = comboAct(state, this.comboDecayFactor())
      this.spend(buff, act.spent)
      if (act.detached) {
        detach()
        this.emit('buff', target, null, { action: 'combo-detach' }, target.pos, target.pos)
      } else {
        this.writeCombo(act.state)
      }
      return
    }
    // Combo.ParryTracker.detach: drop Combo when the window expires unparried.
    if (c.typeId === 'engine:parry-tracker') {
      const expired = parryTrackerExpired(this.comboState(), { parried: c.data.parried === true })
      if (expired.comboDropped) this.writeCombo(null)
      detach()
      this.emit('buff', target, null, { action: 'parry-expired', comboDropped: expired.comboDropped }, target.pos, target.pos)
      return
    }
    // Combo.RiposteTracker.act: only riposte while Combo still exists.
    if (c.typeId === 'engine:riposte-tracker') {
      const state = this.comboState()
      const enemy = this.w.mobs.find(mob => mob.id === Number(c.data.enemyId) && mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId)
      if (state && enemy && comboRiposte(state)) this.executeComboAttack(enemy, 'parry', state)
      detach()
      return
    }
    // `GuidingLight.Illuminated` is an untimed marker consumed by the next landed
    // physical attack (`Char.attack`), not a duration buff.
    if (c.typeId === 'engine:illuminated') {
      this.spend(buff, 1)
      return
    }
    // `Doom` is a permanent `Buff` with no `act()`: it only keeps its actor
    // clock advancing and never detaches on its own.
    if (c.typeId === DOOM_COMPONENT_ID) {
      this.spend(buff, 1)
      return
    }
    // `Light` is a FlavourBuff: DURATION 250 turns, then detach restores
    // `hero.viewDistance = Dungeon.level.viewDistance`.
    if (c.typeId === 'engine:light') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) {
        detach()
        this.refreshVision()
      }
      return
    }
    // `PowerOfMany.PowerBuff.act`: spend a turn without expiring while the
    // ally carries LifeLinkSpellBuff or BeamingRayBoost.
    if (c.typeId === 'engine:power-buff') {
      this.spend(buff, 1)
      if (this.hasBuff(target, 'buff:life-link-spell') || this.hasBuff(target, 'buff:beaming-ray-boost')) return
      c.data.left = Number(c.data.left) - 1
      if (Number(c.data.left) <= 0) detach()
      return
    }
    // `Stasis.StasisBuff` is a timed FlavourBuff whose `act` restores the
    // dormant ally and then detaches immediately (`super.act()`).
    if (c.typeId === 'engine:stasis') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) {
        stasisBuffActImpl.call(this)
        detach()
      }
      return
    }
    // `HolyWepBuff`, `HolyArmBuff`, `ShieldOfLightTracker` and
    // `GuidingLightPriestCooldown` are timed FlavourBuffs: decrement every
    // actor turn and detach at 0 (upstream `FlavourBuff.act`).
    if (c.typeId === 'engine:holy-weapon' || c.typeId === 'engine:holy-ward' || c.typeId === 'engine:guiding-light-cooldown' || c.typeId === 'engine:shield-of-light' || c.typeId === 'engine:life-link' || c.typeId === 'engine:life-link-spell' || c.typeId === 'engine:beaming-ray-boost') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) detach()
      return
    }
    // `WandOfMagicMissile.MagicCharge` is a FlavourBuff: 4 turns, detaching
    // when it acts at 0. `Wand.buffedLvl` reads its stored level directly.
    if (c.typeId === MAGIC_CHARGE_COMPONENT) {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) detach()
      return
    }
    // `WandOfLivingEarth.RockArmor.act`: only the PowerOfMany timer and TICK.
    if (c.typeId === ROCK_ARMOR_COMPONENT) {
      const power = Number(c.data.powerOfManyTurns ?? 0)
      if (power > 0) c.data.powerOfManyTurns = Math.max(0, power - 1)
      this.spend(buff, 1)
      return
    }
    // Exotic potion FlavourBuffs (Stamina, MagicalSight) and the Barkskin
    // interval timer: decrement once per actor turn and detach at 0.
    if (c.typeId === 'engine:stamina' || c.typeId === 'engine:magical-sight' || c.typeId === 'engine:barkskin') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) {
        detach()
        if (c.typeId === 'engine:magical-sight' && target.kind === 'hero') this.refreshVision()
      }
      return
    }
    // `ElixirOfAquaticRejuvenation.AquaHealing.act`: while in water and below
    // max HP, heal gate(1, HT/50, left), spend that much pool, and detach at 0.
    if (c.typeId === 'engine:aqua-healing') {
      let left = Number(c.data.left)
      if (!this.charFlying(target) && this.map().water[target.pos] && target.hp < target.ht) {
        let healAmt = Math.min(Math.max(Math.fround(target.ht / 50), 1), left)
        healAmt = Math.min(healAmt, target.ht - target.hp)
        const rolled = this.random.Float() < (healAmt % 1) ? Math.ceil(healAmt) : Math.floor(healAmt)
        const healed = Math.max(0, Math.trunc(rolled))
        if (healed > 0) {
          target.hp = Math.min(target.ht, target.hp + healed)
          left -= healed
          c.data.left = left
          this.emit('heal', target, target, { action: 'aqua-healing', amount: healed }, target.pos, target.pos)
          if (target.hp >= target.ht) target.hp = target.ht
        }
      }
      if (left <= 0) { detach(); return }
      this.spend(buff, 1)
      return
    }
    // `ArcaneArmor.act`: spend the 80-turn interval, lose one level, detach at 0.
    if (c.typeId === 'engine:arcane-armor') {
      const interval = Math.max(1, Math.trunc(Number(c.data.interval ?? 80)))
      const level = Number(c.data.level) - 1
      this.spend(buff, interval)
      if (level <= 0) detach()
      else c.data.level = level
      return
    }
    // `ElixirOfFeatherFall.FeatherBuff` is a 50-turn FlavourBuff; the fall hook
    // in `heroLandAfterFall` spends 10 from the same counter.
    if (c.typeId === 'engine:feather-fall') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) detach()
      return
    }
    // `ElixirOfMight.HTBoost` is a plain Buff whose only tick is `spend(TICK)`;
    // its left/boost are changed by `applyHTBoost`/`levelUpHTBoost`.
    if (c.typeId === 'engine:ht-boost') {
      this.spend(buff, 1)
      return
    }
    // `Barrier.act`: partialLostShield += min(1, shielding/20); at >=1 absorb one
    // shield point, then detach when the character has no shield left.
    if (c.typeId === 'engine:barrier') {
      const shield = target.shielding
      if (shield <= 0) { detach(); return }
      let partial = Number(c.data.partialLostShield ?? 0) + Math.min(1, shield / 20)
      if (partial >= 1) {
        target.shielding = Math.max(0, shield - 1)
        partial -= 1
      }
      c.data.partialLostShield = partial
      this.spend(buff, 1)
      if (target.shielding <= 0) detach()
      return
    }
    // `DivineInspirationTracker` is a permanent Buff: it only spends a tick.
    if (c.typeId === 'engine:divine-inspiration') {
      this.spend(buff, 1)
      return
    }
    if (c.typeId === 'engine:chill') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    if (c.typeId === 'engine:vertigo') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    // `Daze` is a FlavourBuff: only its timer matters, then it detaches. The
    // accuracy/evasion effect is read directly by `Char.hit` (see `attack`).
    if (c.typeId === 'engine:daze') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    // `Drowsy.act`: every tick re-affects `MagicalSleep` before spending, so
    // the target falls asleep on its next turn; the hero then auto-rests and
    // heals through the MagicalSleep buff actor.
    if (c.typeId === 'engine:drowsy') {
      c.data.left = Number(c.data.left) - 1
      if (target.kind === 'mob' && (target as Mutable<MobState>).ai !== 'sleeping') this.attachMagicalSleep(target as Mutable<MobState>)
      if (target.kind === 'hero') attachHeroMagicalSleepImpl.call(this, target)
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    // `MagicalSleep`: mobs detach once their AI state leaves SLEEPING; the hero
    // restores one HP per turn and wakes up at full health.
    if (c.typeId === 'engine:magical-sleep') {

      if (target.kind === 'mob' && (target as Mutable<MobState>).ai !== 'sleeping') { detach(); return }
      if (target.kind === 'hero') {
        if (target.hp >= target.ht) {
          this.heroResting = false
          detach()
          target.paralysed = Math.max(0, target.paralysed - 1)
          return
        }
        target.hp = Math.min(target.ht, target.hp + 1)
        this.heroResting = true
        this.emit('heal', target, target, { action: 'magical-sleep', amount: 1 }, target.pos, target.pos)
        this.spend(buff, 1)
        if (target.hp >= target.ht) {
          this.heroResting = false
          detach()
          target.paralysed = Math.max(0, target.paralysed - 1)
          this.emit('buff', target, null, { action: 'magical-sleep-wakeup' }, target.pos, target.pos)
        }
      }
      return
    }
    if (c.typeId === 'engine:charm') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    if (c.typeId === 'engine:amok') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) {
        detach()
        // `Amok.detach` clears the enemy-to-enemy aggro it created; the next
        // normal mob turn re-selects the hero/wandering target.
        if (target.kind === 'mob') {
          const mob = target as Mutable<MobState>
          mob.enemyId = null
          mob.target = null
          mob.enemySeen = false
        }
      }
      return
    }
    if (c.typeId === 'engine:blindness') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) { detach(); if (target.kind === 'hero') this.refreshVision() }
      return
    }
    if (c.typeId === 'engine:haste') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    if (c.typeId === 'engine:hex') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    if (c.typeId === 'engine:cripple') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    if (c.typeId === 'engine:weakness' || c.typeId === 'engine:vulnerable') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    if (c.typeId === 'engine:poison') {
      const left = Number(c.data.left)
      if (left > 0) { this.damage(target, 1, null, false, { sourceBuff: 'buff:poison' }); this.spend(buff, 1) }
      c.data.left = left - 1
      if (c.data.left <= 0) detach()
      return
    }
    // `Corrosion.act`: damage with the current float damage (truncated by the
    // int parameter), grow by 1 until `scalingDepth/2 + 2`, then by 0.5, spend
    // one tick and detach at 0. It is a Hero.Doom, but the death message/badge
    // side effects are not modeled.
    if (c.typeId === CORROSION_COMPONENT) {
      if (target.hp <= 0) { detach(); return }
      const damage = Number(c.data.damage)
      // `Corrosion.onDeath` only grants friendly-magic credit when the source is
      // the corrosion wand itself (gas from other sources keeps the plain cause).
      const sourceBuff = c.data.source === 'wand:corrosion' ? 'buff:corrosion-wand' : 'buff:corrosion'
      this.damage(target, Math.trunc(damage), null, false, { sourceBuff })
      const cap = Math.floor((readAscensionState(this.w) !== null ? 26 : this.map().depth) / 2) + 2
      c.data.damage = damage < cap ? damage + 1 : damage + 0.5
      this.spend(buff, 1)
      c.data.left = Number(c.data.left) - 1
      if (Number(c.data.left) <= 0) detach()
      return
    }
    if (c.typeId === 'engine:burning') {
      if (this.map().water[target.pos] && !target.flying) { detach(); return }
      // `RotHeart.damage`/`RotLasher.damage`: a Burning source calls
      // `destroy(); sprite.die();` instead of `super.damage`. The heart's seed
      // burns away, and RotHeart.destroy still kills every RotLasher.
      if (target.kind === 'mob' && (target.typeId === 'mob:rot-heart' || target.typeId === 'mob:rot-lasher')) {
        this.emit('buff', target, null, { action: 'burning-destroy', typeId: target.typeId }, target.pos, target.pos)
        // `destroy()` sets HP = 0, so this death never runs `rollToDropLoot`.
        ;(target as Mutable<MobState>).hp = 0
        this.die(target as Mutable<MobState>, { suppressDrops: true })
        return
      }
      this.damage(target, this.random.Int(1, 4), null, false, { sourceBuff: 'buff:burning' })
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) detach()
      return
    }
    if (c.typeId === 'engine:bleeding') {
      const amount = Math.round(Number(c.data.left))
      if (amount > 0) {
        // `Bleeding.act`: the stored source only decides the death badge for
        // the hero; the ranking cause stays the buff's own tag.
        const source = typeof c.data.source === 'string' ? c.data.source : null
        const magicDeath = source === 'chasm' ? 'falling' as const : source === 'sacrificial' ? 'friendly' as const : undefined
        this.damage(target, amount, null, false, { sourceBuff: 'buff:bleeding', ...(magicDeath ? { magicDeath } : {}) })
        this.spend(buff, 1)
      }
      c.data.left = this.random.NormalFloat(Math.fround(Number(c.data.left) / 2), Number(c.data.left))
      if (Math.round(Number(c.data.left)) <= 0) detach()
      return
    }
    if (c.typeId === 'engine:frost') {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (c.data.left <= 0) {
        detach()
        target.paralysed = Math.max(0, target.paralysed - 1)
        if (this.map().water[target.pos]) this.addBuff(target, 'chill', 5)
      }
      return
    }
    // `Sungrass.Health.act`: heal while standing still, detach when it moves or
    // the stored hit points are used up.
    if (c.typeId === PLANT_SUNGRASS_HEALTH_COMPONENT) {
      const state = { pos: Number(c.data.pos), partialHeal: Number(c.data.partialHeal), level: Number(c.data.level) }
      const result = tickSungrassHealth(state, target.pos, target.hp, target.ht)
      target.hp = result.hp
      if (result.healed > 0) this.emit('heal', target, target, { action: 'sungrass-heal', amount: result.healed }, target.pos, target.pos)
      if (result.state === null) detach()
      else {
        c.data.pos = result.state.pos
        c.data.partialHeal = result.state.partialHeal
        c.data.level = result.state.level
      }
      this.spend(buff, 1)
      return
    }
    // `Earthroot.Armor.act`: STEP = 1, detaches as soon as the target moves.
    if (c.typeId === PLANT_EARTHROOT_ARMOR_COMPONENT) {
      if (target.pos !== Number(c.data.pos)) { detach(); return }
      this.spend(buff, 1)
      return
    }
    // `FireImbue.act`: burn GRASS underfoot to EMBERS, then tick down.
    if (c.typeId === 'engine:fire-imbue') {
      if (this.map().terrain[target.pos] === Terrain.GRASS) {
        this.setTerrain(target.pos, Terrain.EMBERS)
        this.emit('terrain', target, null, { action: 'fire-imbue-grass', cell: target.pos }, target.pos, target.pos)
      }
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) detach()
      return
    }
    // `ToxicImbue.act`: while left > 0 seed 54 ToxicGas around the carrier
    // (solid neighbours fold into the centre), then detach after a 5-turn grace.
    if (c.typeId === 'engine:toxic-imbue') {
      const left = Number(c.data.left)
      if (left > 0) {
        const map = this.map()
        let centerVolume = 6
        const cells: number[] = []
        const volumes: number[] = []
        for (const offset of neighbours8(map.width)) {
          const cell = target.pos + offset
          if (!this.validCell(cell)) { centerVolume += 6; continue }
          if (map.solid[cell]) { centerVolume += 6; continue }
          cells.push(cell)
          volumes.push(6)
        }
        cells.push(target.pos)
        volumes.push(centerVolume)
        this.addHazard('toxic-gas', cells, 99, volumes)
        this.emit('buff', target, null, { action: 'toxic-imbue', volume: centerVolume }, target.pos, target.pos)
      }
      c.data.left = left - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= -5) detach()
      return
    }
    // `WandOfFrost.onHit`'s VFX_PRIO FlavourBuff: the freeze lands on the
    // defender's next turn, after the staff hit that applied it.
    if (c.typeId === 'engine:frost-delay') {
      this.addBuff(target as Mutable<CharState>, 'frost', Number(c.data.frostTurns ?? 10))
      this.emit('buff', target, null, { action: 'frost-delay' }, target.pos, target.pos)
      detach()
      return
    }
    // `ParalysisResist.act`: while Paralysis is attached the pool is frozen;
    // afterwards it loses ceil(damage/10) each turn and detaches at zero.
    if (c.typeId === PARALYSIS_RESIST_COMPONENT_ID) {
      const state = readParalysisResistComponent(c.data)
      if (!state) { detach(); return }
      if (!this.hasBuff(target, 'buff:paralysis')) {
        const result = tickParalysisResist(state.damage)
        if (result.detach) { detach(); return }
        buff.components[0] = paralysisResistComponent(state.targetId, result.damage) as Mutable<ComponentState>
      }
      this.spend(buff, 1)
      return
    }
    // `FlavourBuff.act` for FrostImbue, AdrenalineSurge, the dart
    // Adrenaline/Bless timers, Slow and Paralysis.
    if (c.typeId === 'engine:slow' || c.typeId === 'engine:paralysis' || c.typeId === 'engine:frost-imbue' || c.typeId === 'engine:adrenaline-surge' || c.typeId === 'engine:adrenaline' || c.typeId === 'engine:bless' || c.typeId === 'engine:divine-sense' || c.typeId === 'engine:lightning-charge' || c.typeId === 'engine:bwave-on-hit-tracker' || c.typeId === 'engine:degrade' || c.typeId === MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID) {
      c.data.left = Number(c.data.left) - 1
      this.spend(buff, 1)
      if (Number(c.data.left) <= 0) detach()
      return
    }
    if (c.typeId === 'engine:healing') {
      // Healing.act: heal = gate(1, round(left*percent) + flat, left), then the
      // VialOfBlood per-turn cap when bloodVialLimitingLevel is not -1.
      const left = Number(c.data.left)
      const percent = typeof c.data.percent === 'number' ? Number(c.data.percent) : 0.25
      const flat = typeof c.data.flat === 'number' ? Number(c.data.flat) : 0
      const limitingLevel = typeof c.data.vialLevel === 'number' ? Number(c.data.vialLevel) : -1
      const amount = vialOfBloodHealingTick({
        limitingLevel,
        remaining: left,
        percentPerTick: percent,
        flatPerTick: flat,
        heroMaxHp: this.w.hero.ht,
      })
      if (target.hp < target.ht) {
        const old = target.hp
        target.hp = Math.min(target.ht, target.hp + amount)
        if (target.hp > old) this.emit('heal', target, target, { amount: target.hp - old })
        if (target.kind === 'hero' && target.hp >= target.ht) this.heroResting = false
      }
      c.data.left = left - amount
    } else {
      if (c.data.acted && this.map().water[target.pos] && !target.flying) { detach(); return }
      c.data.acted = true
      if (this.map().depth === 5 || Number(c.data.left) % 2 === 0) this.damage(target, 1, null)
      c.data.left = Number(c.data.left) - 1
      if (this.map().water[target.pos] && !target.flying) { detach(); return }
    }
    this.spend(buff, 1)
    if (Number(c.data.left) <= 0) {
      if (target.kind === 'hero') this.heroResting = false
      detach()
    }
  }

export function survivalImpl(this: Engine): SurvivalState {
    const result = readSurvivalState(this.w.hero.id, this.w.actors.filter(a => a.active && a.components.some(c => isSurvivalComponent(c))).flatMap(a => a.components))
    requireRule(result.ok, 'invalid-save', 'Missing or invalid hero survival codecs')
    return result.state
  }

/** The hero's active `WellFed` actor, if any. */
export function wellFedActorImpl(this: Engine): Mutable<ActorState> | undefined {
    return this.w.actors.find(actor => actor.active && actor.typeId === WELL_FED_ACTOR_TYPE_ID
      && actor.components[0]?.data.targetId === this.w.hero.id) as Mutable<ActorState> | undefined
  }

export function hasWellFedImpl(this: Engine): boolean { return this.wellFedActor() !== undefined }

/** `Buff.affect(hero, WellFed.class).reset()`, called by `MeatPie.satisfy`. */
export function attachWellFedImpl(this: Engine): void {
    const left = wellFedResetTurns(this.hasChallenge(CHALLENGE_BITS.NO_FOOD))
    const buff = this.ensureBuffActor(this.w.hero, WELL_FED_ACTOR_TYPE_ID, wellFedComponent({ targetId: this.w.hero.id, left }) as ComponentState)
    buff.components[0] = wellFedComponent({ targetId: this.w.hero.id, left }) as Mutable<ComponentState>
    buff.time = this.w.scheduler.now
    this.emit('buff', this.w.hero, null, { action: 'well-fed', left }, this.w.hero.pos, this.w.hero.pos)
  }

export function commitSurvivalImpl(this: Engine, result: SurvivalTickResult): void {
    const components = survivalComponents(result.state)
    for (const component of components) {
      const actor = this.w.actors.find(a => a.active && a.components[0]?.typeId === component.typeId)
      requireRule(actor, 'invalid-save', `Missing ${component.typeId} actor`)
      actor.components[0] = clone(component) as Mutable<ComponentState>
    }
    this.w.hero.hp = result.target.hp
    this.w.hero.shielding = result.target.shielding
    for (const event of result.events) {
      if (event.type === 'hunger-damage' && this.w.hero.hp > 0) this.lastHeroDamageCause = 'buff:hunger'
      // `Regeneration.act` clears `resting` when a heal reaches full HP.
      if (event.type === 'regeneration-heal' && event.data.atCap === true) this.heroResting = false
      this.emit(event.type === 'regeneration-heal' ? 'heal' : event.type.includes('damage') ? 'damage' : 'buff', this.w.hero, this.w.hero, { action: event.type, ...event.data })
    }
    if (this.w.hero.hp === 0 && this.w.hero.active) this.die(this.w.hero)
  }

export function survivalTurnImpl(this: Engine, buff: Mutable<ActorState>): void {
    const state = this.survival()
    const input = { target: { hp: this.w.hero.hp, ht: this.w.hero.ht, shielding: this.w.hero.shielding }, now: this.w.scheduler.now }
    const type = buff.components[0]!.typeId
    // PotionOfShielding's Barrier is a separate ShieldBuff. The ported
    // warrior-shield survival codec only understands the BrokenSeal shield and
    // rejects a positive shielding value with initialShield 0. While a Barrier
    // owns the shield, skip that tick; Barrier.act performs the real decay.
    if (type === SURVIVAL_CODEC_IDS.warriorShield && this.hasBuff(this.w.hero, 'buff:barrier')) {
      this.spend(buff, 1)
      return
    }
    const result = type === SURVIVAL_CODEC_IDS.regeneration
      ? tickRegeneration(state, { ...input, saltCubeLevel: this.trinketLevel(TRINKET_IDS.saltCube), chaliceOfBlood: this.chaliceRegenInput() })
      : type === SURVIVAL_CODEC_IDS.hunger
        ? tickHunger(state, { ...input, levelLocked: this.map().locked, wellFed: this.hasWellFed(), saltCubeLevel: this.trinketLevel(TRINKET_IDS.saltCube), challengeArena: this.hasBuff(this.w.hero, CHALLENGE_ARENA_ACTOR_TYPE_ID) })
        : type === SURVIVAL_CODEC_IDS.lockedFloor ? tickLockedFloor(state, { ...input, levelLocked: this.map().locked })
          : tickWarriorShield(state, { ...input, armor: this.dep.warriorArmor?.(this.w) ?? null, visibleEnemies: this.w.mobs.filter(m => m.active && m.hp > 0 && this.map().heroFov[m.pos]).length, combo: this.hasBuff(this.w.hero, 'buff:combo'),
      holdFastActive: (this.w.hero.holdFastUntil ?? 0) > this.w.scheduler.now,
      holdFastDecayFactor: (this.w.hero.holdFastUntil ?? 0) > this.w.scheduler.now ? [0.5, 0.25, 0][Math.min(2, pointsInTalent(this.w.hero.talents, 'hold-fast') - 1)] ?? 1 : 1 })
    requireRule(result.ok, result.ok ? 'invalid-save' : result.error.code, result.ok ? '' : result.error.message)
    this.commitSurvival(result)
    this.spend(buff, 1)
    if (result.detach || result.inactive) { buff.active = false; this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== buff.id); this.w.hero.buffIds = this.w.hero.buffIds.filter(id => id !== buff.id) }
  }

export function attachChallengeArenaImpl(this: Engine): void {
    const hero = this.w.hero
    const map = this.map()
    const visible = this.dep.fieldOfView(map, hero.pos, 8).filter(Boolean).length
    const radius = challengeArenaRadius(map.depth, visible)
    const positions = new Set<number>(challengeArenaPositions(map.passable, map.width, hero.pos, radius))
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === CHALLENGE_ARENA_ACTOR_TYPE_ID && actor.components[0]?.data.targetId === hero.id)
    const previous = existing && readChallengeArenaData(existing.components[0]!.data)
    if (previous) for (const cell of previous.positions) positions.add(cell)
    const state = { targetId: hero.id, left: CHALLENGE_ARENA_DURATION, positions: [...positions].sort((a, b) => a - b) }
    const buff = this.ensureBuffActor(hero, CHALLENGE_ARENA_ACTOR_TYPE_ID, challengeArenaComponent(state))
    buff.components[0] = challengeArenaComponent(state) as Mutable<ComponentState>
    this.emit('buff', hero, null, { action: 'challenge-arena', radius, cells: state.positions.length }, hero.pos, hero.pos)
  }

export function attachDreadImpl(this: Engine, mob: Mutable<MobState>): boolean {
    this.removeBuffType(mob, TERROR_ACTOR_TYPE_ID)
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === DREAD_ACTOR_TYPE_ID && actor.components[0]?.data.targetId === mob.id)
    const current = existing && readDreadData(existing.components[0]!.data)
    const state = { targetId: mob.id, left: current?.left ?? DREAD_DURATION, object: this.w.hero.id }
    const buff = this.ensureBuffActor(mob, DREAD_ACTOR_TYPE_ID, dreadComponent(state))
    buff.components[0] = dreadComponent(state) as Mutable<ComponentState>
    // `Mob.add(Dread)`: state = FLEEING.
    mob.ai = 'fleeing'; mob.target = null; mob.enemySeen = true; mob.alerted = true
    return true
  }

export function attachTerrorImpl(this: Engine, mob: Mutable<MobState>): boolean {
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === TERROR_ACTOR_TYPE_ID && actor.components[0]?.data.targetId === mob.id)
    const current = existing && readTerrorData(existing.components[0]!.data)
    const state = { targetId: mob.id, left: (current?.left ?? 0) + TERROR_DURATION, object: this.w.hero.id }
    const buff = this.ensureBuffActor(mob, TERROR_ACTOR_TYPE_ID, terrorComponent(state))
    buff.components[0] = terrorComponent(state) as Mutable<ComponentState>
    mob.ai = 'fleeing'; mob.target = null; mob.enemySeen = true; mob.alerted = true
    return true
  }

/**
 * `Buff.affect(enemy, Doom.class)` in `WandOfCorruption.corruptEnemy`: a
 * permanent marker with no timer that blocks every later conversion attempt.
 * `Char.add` refuses a duplicate class, so an already doomed enemy keeps its
 * single actor.
 */
export function attachDoomImpl(this: Engine, target: Mutable<CharState>): void {
    this.ensureBuffActor(target, DOOM_ACTOR_TYPE_ID, doomComponent({ targetId: target.id }))
  }

export function attachMagicImmunityImpl(this: Engine): void {
    const hero = this.w.hero
    const current = readMagicImmunity(this.w.actors, hero.id)
    const state = affectMagicImmunity(hero.id, current)
    const buff = this.ensureBuffActor(hero, MAGIC_IMMUNE_ACTOR_TYPE_ID, magicImmuneComponent(state))
    buff.components[0] = magicImmuneComponent(state) as Mutable<ComponentState>
    for (const entry of [...this.w.actors]) {
      if (!entry.active || !hero.buffIds.includes(entry.id) || !magicImmuneDetachesBuff(entry.typeId)) continue
      this.removeBuffType(hero, entry.typeId)
    }
    this.emit('buff', hero, null, { action: 'magic-immune', turns: state.left }, hero.pos, hero.pos)
  }
