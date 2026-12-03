/**
 * damageBase and staff/on-hit procs — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { SHAKE_ENTANGLE, WHITE_SCREEN_FLASH, type Mutable, type MobState, type ActorState, type CharState, type MapState, type HeroState, type ItemState, type ComponentState, type LevelId, type JsonObject, type ContentId } from './contracts'
import { RIPOSTE_TRACKER_PRIORITY, throwCharPlan, parryAfterDefenseVerb } from './gladiator'
import { detachPinCushionAtCell } from './engine-pin-cushion'
import { PRISON_TENGU_CELL, blastWaveOpenSpace, CITY_THRONE_CELL, PRISON_ARENA_HERO_CELL, PRISON_TENGU_CENTER, HALLS_BOSS_CELL, HALLS_EXIT_CELL, PRISON_SAFE_ITEM_CELL, CAVES_MAIN_ARENA, HALLS_FIST_CELL } from './engine-geometry'
import { CROSSBOW_ID } from './darts'
import { ballistica, BallisticaFlags, neighbours9, neighbours4, trueDistance, distanceMap, UNREACHABLE } from './grid'
import { gnollGuardIncomingDamage } from './content-mobs'
import { isShopkeeperType } from './engine-shop'
import { Terrain } from './terrain'
import { championDamageTaken, dwarfKingLockTimeForDamage, dwarfKingPhase1HpFloor, yogFistLockTimeForDamage, yogLockTimeForDamage } from './challenges'
import { CHALLENGE_ARENA_ACTOR_TYPE_ID, DREAD_ACTOR_TYPE_ID, TERROR_ACTOR_TYPE_ID, readDreadData, readTerrorData, DREAD_RECOVER_TURNS, dreadComponent, terrorComponent } from './exotic-scrolls'
import { absorbEarthrootArmor, type PlantChar } from './plants'
import { charGlyphLevelImpl, glyphProcChanceMultiplierImpl } from './engine-plants'
import { antiMagicDrRoll, isAntiMagicResistedSource } from './antimagic'
import { ascensionMobStatModifierFromWorld, readAscensionState } from './engine-ascension'
import { CLERIC_BUFFS, applyHolyWardBlock, auraOfProtectionCovers } from './cleric-spells'
import { pointsInTalent, endureDamageMultiplier, ironStomachDamage } from './talents'
import { paladinDamageReduction, berserkerRageMax } from './subclass'
import { armorTier, type ItemDefinition } from './content'
import { slimeCompressedDamage } from './mob-specials'
import { applyIncomingDamage, SURVIVAL_CODEC_IDS } from './survival'
import { requireRule, clone } from './validation'
import { isStatueMob } from './armored-statue'
import { MAGES_STAFF_ID, WAND_OF_MAGIC_MISSILE_ID, WAND_OF_TRANSFUSION_ID, WAND_OF_WARDING_ID, WAND_OF_LIVING_EARTH_ID, WARD_MOB_ID, MAGIC_DAMAGE_MOB_TYPE_IDS } from './engine-constants'
import { corruptionStaffOnHitImpl } from './corruption'
import { blastWaveStaffOnHitImpl, corrosionStaffOnHitImpl, fireblastStaffOnHitImpl, frostStaffOnHitImpl, lightningStaffOnHitImpl, prismaticStaffOnHitImpl, regrowthStaffOnHitImpl } from './wand-onhit'
import { crystalProc as crystalProcImpl, corruptDefender as corruptDefenderImpl, bloomingProc as bloomingProcImpl, vampiricProc as vampiricProcImpl, applyKineticAfterDamage as applyKineticAfterDamageImpl, kineticStoredBonus as kineticStoredBonusImpl } from './enchant-procs'
import { beginBruteRage, isBruteType } from './brute-rage'
import { pickupPotImpl } from './honeypot'

export function absorbRockArmorImpl(this: Engine, damage: number): number {
    const state = this.rockArmorState()
    if (!state || damage <= 0) return damage
    const block = damage - Math.trunc(damage / 2)
    if (state.armor <= block) {
      this.detachRockArmor()
      return damage - state.armor
    }
    this.writeRockArmor({ ...state, armor: state.armor - block })
    return damage - block
  }

export function activatePylonsImpl(this: Engine, dm: Mutable<MobState>): void {
    let candidates = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === dm.levelId && mob.typeId === 'mob:pylon' && !mob.pylonActive)
    if (candidates.length > 1) {
      const nearest = candidates.reduce((best, pylon) => this.distance(pylon.pos, this.w.hero.pos) < this.distance(best.pos, this.w.hero.pos) ? pylon : best)
      candidates = candidates.filter(pylon => pylon.id !== nearest.id)
    }
    const pylon = candidates[this.random.Int(candidates.length)]
    if (!pylon) return
    const activated = pylon as Mutable<MobState>
    activated.pylonActive = true
    activated.ai = 'hunting'
    activated.alignment = 'enemy'
    this.seedPylonEnergy(activated)
    this.emit('buff', pylon, this.w.hero, { action: 'pylon-activate', dm300Id: dm.id }, pylon.pos, dm.pos)
  }

export function attachRiposteTrackerImpl(this: Engine, enemyId: number): void {
    const hero = this.w.hero
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:riposte-tracker'
      && actor.components[0]?.data.targetId === hero.id)
    if (existing) { existing.components[0]!.data.enemyId = enemyId; return }
    const id = this.w.scheduler.nextActorId++
    const actor: Mutable<ActorState> = {
      id, typeId: 'buff:riposte-tracker', kind: 'buff', levelId: hero.levelId,
      time: this.w.scheduler.now, priority: RIPOSTE_TRACKER_PRIORITY, active: true,
      components: [{ typeId: 'engine:riposte-tracker', version: 1, data: { targetId: hero.id, enemyId } }],
    }
    this.w.actors.push(actor); hero.buffIds.push(id); this.w.scheduler.actorOrder.push(id)
    this.emit('buff', hero, this.w.mobs.find(mob => mob.id === enemyId) ?? null, { action: 'riposte-attach', enemyId }, hero.pos, hero.pos)
  }

export function barkskinLevelImpl(this: Engine, target: CharState): number {
    const buff = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:barkskin' && actor.components[0]?.data.targetId === target.id)
    return buff ? Math.max(0, Math.trunc(Number(buff.components[0]!.data.level ?? 0))) : 0
  }

export function beginTenguPauseImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    const tengu = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:tengu') as Mutable<MobState> | undefined
    if (!tengu) return
    this.clearPrisonEntities(PRISON_TENGU_CELL)
    tengu.tenguPhase = 1
    tengu.active = false
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== tengu.id)
    this.applyPrisonBossPhase('pause')
    this.setPrisonFightState('pause')
    map.locked = true
    this.ensureLockedFloor()
    this.refreshVision()
    this.emit('level', tengu, this.w.hero, { action: 'tengu-pause' }, this.w.hero.pos, this.w.hero.pos)
  }

export function collapseCrystalGuardianImpl(this: Engine, target: Mutable<CharState>): void {
    if (target.typeId !== 'mob:crystal-guardian' || target.hp > 0) return
    const mob = target as Mutable<MobState>
    mob.hp = 1
    // `CrystalGuardian.isAlive` detaches every buff but Doom/Cripple; the
    // PinCushion detach drop lands at `target.pos` before the buff strip.
    detachPinCushionAtCell.call(this, mob, mob.pos, 'crystal-guardian-collapse-pin-cushion-drop')
    for (const buff of [...this.w.actors]) if (mob.buffIds.includes(buff.id) && buff.typeId !== 'buff:doom' && buff.typeId !== 'buff:cripple') this.removeBuffActor(buff)
    mob.shielding = 0; mob.paralysed = 0; mob.rooted = false; mob.rootedTurns = 0; mob.invisible = 0
    if (!mob.crystalGuardianRecovering) {
      this.emit('buff', mob, null, { action: 'crystal-guardian-collapse' }, mob.pos, mob.pos)
      // `CrystalGuardian.isAlive`: the first collapse records the Bestiary.
      this.emit('buff', mob, null, { action: 'bestiary-seen', typeId: mob.typeId, count: 1 }, mob.pos, mob.pos)
    }
    mob.crystalGuardianRecovering = true
  }

export function crossbowChargedMeleeProcImpl(this: Engine, attacker: Mutable<CharState>, defender: Mutable<CharState>): void {
    const hero = this.w.hero
    if (attacker.id !== hero.id || hero.crossbowCharged !== true) return
    const weaponId = hero.equipment.weapon
    const weapon = weaponId ? this.w.items.find(entry => entry.id === weaponId) : undefined
    if (weapon?.typeId !== CROSSBOW_ID) return
    const map = this.map()
    const world = {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: this.levelAvoid(),
      hasChar: (candidate: number) => this.occupied(attacker.id).includes(candidate),
    }
    const toTarget = ballistica(attacker.pos, defender.pos, BallisticaFlags.STOP_TARGET, world)
    const last = toTarget.path[toTarget.path.length - 1] ?? defender.pos
    const trajectory = ballistica(toTarget.collisionPos, last, BallisticaFlags.PROJECTILE, world)
    const openSpace = blastWaveOpenSpace(map.width, map.height, map.solid)
    const properties = this.charProperties(defender)
    const plan = throwCharPlan({
      dist: trajectory.dist,
      occupiedAt: index => {
        const cell = trajectory.path[index]
        return cell !== undefined && cell !== defender.pos && this.charAtCell(cell) !== null
      },
      openSpaceAt: index => {
        const cell = trajectory.path[index]
        return cell !== undefined && openSpace[cell] === true
      },
    }, {
      power: 4,
      boss: properties.includes('BOSS'),
      rooted: defender.rooted,
      immovable: properties.includes('IMMOVABLE'),
      large: properties.includes('LARGE'),
    })
    this.clearCrossbowCharge('melee', defender)
    if (!plan.moved) return
    const destination = trajectory.path[plan.distance]
    if (destination === undefined) return
    this.resolveBlastPush({
      character: defender, from: defender.pos, destination, distance: plan.distance,
      collided: plan.collided, collideDmg: true, closeDoors: true,
    })
  }

export function damageBaseImpl(this: Engine, target: Mutable<CharState>, amount: number, source: CharState | null, physical = false, options: { readonly skipVulnerable?: boolean; readonly skipWandEmpower?: boolean; readonly skipLifelink?: boolean; readonly sourceBuff?: string } = {}): void {
    // `Hero.damage`: any damage interrupts rest except Hunger and
    // Viscosity.DeferedDamage. This happens before damage reduction/shields.
    if (target.kind === 'hero' && !(options.sourceBuff ?? '').includes('hunger') && options.sourceBuff !== 'glyph-viscosity') this.heroResting = false
    if (target.kind === 'hero' && options.sourceBuff?.startsWith('trap:') && this.w.mobs.some(mob => mob.active && mob.typeId === 'mob:tengu' && mob.levelId === this.w.currentLevelId)) {
      const stats = this.stats() as { bossChallengeFailed?: Record<string, boolean> }
      stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '10': true }
    }
    if (target.typeId === 'mob:dwarf-king') {
      const sourceBuff = options.sourceBuff ?? ''
      const wandOrSpell = sourceBuff.startsWith('wand:') || sourceBuff.startsWith('item:wand') || sourceBuff.startsWith('spell:')
      const weapon = this.w.items.find(item => item.id === this.w.hero.equipment.weapon)
      if (source?.kind === 'hero' && (weapon || wandOrSpell)) {
        const stats = this.stats() as { bossChallengeFailed?: Record<string, boolean> }
        stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '20': true }
      }
    }
    if (target.kind === 'mob') {
      ;(target as Mutable<MobState>).lastDamageByHero = source?.kind === 'hero' || options.sourceBuff?.startsWith('wand:') || options.sourceBuff?.startsWith('item:wand') || false
    }
    if ((target.typeId === 'mob:rot-heart' || target.typeId === 'mob:rot-lasher') && options.sourceBuff === 'blob:toxic-gas') return
    if (target.typeId === 'mob:great-crab' && source?.kind === 'hero' && (options.sourceBuff?.startsWith('wand:') || options.sourceBuff?.startsWith('item:wand') || options.sourceBuff?.startsWith('spell:'))) {
      const crab = target as Mutable<MobState>
      if (crab.enemySeen && crab.ai !== 'sleeping' && crab.paralysed === 0 && source.invisible === 0) {
        this.addQuestScore(0, -50)
        this.emit('buff', target, source, { action: 'great-crab-block' }, target.pos, source.pos)
        return
      }
    }
    if (target.typeId === 'mob:fetid-rat') this.addHazard('stench-gas', [target.pos], 99, [20])
    if (target.typeId === 'mob:rot-heart') {
      const map = this.map()
      const offsets = [-map.width - 1, -map.width, -map.width + 1, -1, 1, map.width - 1, map.width, map.width + 1]
      const openNearby = offsets.filter(offset => {
        const cell = target.pos + offset
        return cell >= 0 && cell < map.terrain.length && !map.solid[cell]
      }).length
      this.addHazard('toxic-gas', [target.pos], 99, [5 + 3 * openNearby])
    }
    if (target.typeId === 'mob:gnoll-geomancer' && this.gnollGeomancerInvulnerable(target as Mutable<MobState>, options.sourceBuff === 'item:pickaxe')) return
    if (target.typeId === 'mob:crystal-spire' && options.sourceBuff !== 'item:pickaxe') return
    if (target.typeId === 'mob:vault-laser') return
    if ((target as CharState).invulnerableUntil !== undefined && (target as CharState).invulnerableUntil! > this.w.scheduler.now) {
      this.emit('buff', target, source, { action: 'invulnerable' }, target.pos, source?.pos ?? target.pos)
      return
    }
    this.collapseCrystalGuardian(target)
    // Only explicit physical Char sources can be classified here. A caster is
    // not the effect class; sourceBuff and wand effects must never infer Char.
    if (target.typeId === 'mob:crystal-guardian' && (target as unknown as MobState).crystalGuardianRecovering
      && physical && source?.kind === 'mob' && source.typeId !== 'mob:crystal-spire' && !options.sourceBuff) return
    // Char.damage L830-L832: negative damage is ignored, never a heal.
    if (amount < 0) return
    // `Sheep.damage` is a no-op (magic sheep cannot be harmed).
    if (target.typeId === 'mob:sheep' || target.typeId === 'mob:sentry' || target.typeId === 'mob:lotus') return
    // Subclass damage transforms happen before Char.damage and its shields.
    if (target.typeId === 'mob:gnoll-guard') amount = gnollGuardIncomingDamage(amount, this.gnollGuardSapper(target as unknown as MobState) !== null)
    if (target.typeId === 'mob:demon-spawner') {
      if (amount >= 20) amount = 19 + Math.trunc(Math.trunc(Math.sqrt(8 * (amount - 19) + 1) - 1) / 2)
      const spawner = target as Mutable<MobState>
      spawner.demonSpawnerCooldown = Math.fround((spawner.demonSpawnerCooldown ?? 0) - amount)
    }
    if ((target.typeId === 'mob:eye' || target.typeId === 'mob:yog-eye') && (target as unknown as MobState).eyeBeamCharged) amount = Math.trunc(amount / 4)
    // `Shopkeeper.damage` never reduces HP: it warns once, then flees on the next harm.
    if (target.kind === 'mob' && isShopkeeperType(target.typeId)) {
      this.shopkeeperHarm(target as Mutable<MobState>)
      return
    }
    if (target.kind === 'mob' && target.typeId === 'mob:dm300' && (target as unknown as MobState).dm300Supercharged) {
      this.emit('buff', target, null, { action: 'dm300-invulnerable' }, target.pos, target.pos)
      return
    }
    if (target.kind === 'mob' && target.typeId === 'mob:pylon' && !(target as unknown as MobState).pylonActive) {
      this.emit('buff', target, null, { action: 'pylon-invulnerable' }, target.pos, target.pos)
      return
    }
    // `Tengu.damage` returns while Tengu is not in `Dungeon.level.mobs`
    // (start/pause states). `DM300` only exists after `seal()` upstream.
    if (target.kind === 'mob' && target.typeId === 'mob:tengu') {
      const state = this.prisonFightState()
      if (state !== 'fight_start' && state !== 'arena') {
        this.emit('buff', target, null, { action: 'tengu-invulnerable', state }, target.pos, target.pos)
        return
      }
    }
    if (target.kind === 'mob' && target.typeId === 'mob:dm300' && !this.map().locked) {
      this.emit('buff', target, null, { action: 'dm300-invulnerable', sealed: false }, target.pos, target.pos)
      return
    }
    // `YogDzewa.isInvulnerable`: phase 0 and any living fist block all damage.
    if (target.kind === 'mob' && target.typeId === 'mob:yog') {
      const yog = target as Mutable<MobState>
      if ((yog.yogPhase ?? 0) === 0 || this.findYogFist(yog.levelId) !== null) {
        this.emit('buff', yog, null, { action: 'yog-invulnerable', phase: yog.yogPhase ?? 0 }, yog.pos, yog.pos)
        return
      }
    }
    // `YogFist.isInvulnerable`: fists within 4 cells of Yog-Dzewa ignore damage.
    if (this.isYogFist(target.typeId) && this.yogFistNearYog(target as Mutable<MobState>)) {
      const fist = target as Mutable<MobState>
      if (!fist.yogFistInvulnWarned) {
        fist.yogFistInvulnWarned = true
        this.emit('log', fist, null, { action: 'yog-fist-invuln-warn' }, fist.pos, fist.pos)
      }
      this.emit('buff', fist, null, { action: 'yog-fist-invulnerable' }, fist.pos, this.yogCellFor(fist.levelId))
      return
    }
    // `DwarfKing.isInvulnerable`: phase 2 ignores everything except KingDamager,
    // which is applied by the minion-death helper rather than Char.damage.
    if (target.kind === 'mob' && target.typeId === 'mob:dwarf-king') {
      const king = target as Mutable<MobState>
      if (king.dwarfPhase === 2) {
        this.emit('buff', king, null, { action: 'dwarf-king-invulnerable', shielding: king.shielding }, king.pos, king.pos)
        return
      }
      if (king.dwarfPhase === 3 && amount > 0) {
        king.dwarfDeferred = (king.dwarfDeferred ?? 0) + amount
        this.emit('buff', king, null, { action: 'dwarf-king-deferred', deferred: king.dwarfDeferred }, king.pos, king.pos)
        return
      }
    }
    // `YogFist.SoiledFist.damage`: grass around the fist soaks damage first,
    // and Burning specifically deals no damage (it can still be applied).
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-soiled' && options.sourceBuff === 'buff:burning') return
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-soiled' && amount > 0) {
      const map = this.map()
      let grassCells = 0
      for (const offset of neighbours9(map.width)) {
        const terrain = map.terrain[target.pos + offset]
        if (terrain === Terrain.FURROWED_GRASS || terrain === Terrain.HIGH_GRASS) grassCells++
      }
      if (grassCells > 0) amount = Math.round(amount * (6 - grassCells) / 6)
    }
    // `YogFist.RustedFist.damage`: damage is deferred through Viscosity.
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-rusted' && amount > 0) {
      const fist = target as Mutable<MobState>
      fist.yogFistDeferred = (fist.yogFistDeferred ?? 0) + amount
      this.emit('buff', fist, null, { action: 'yog-fist-deferred', deferred: fist.yogFistDeferred }, fist.pos, fist.pos)
      return
    }
    // `YogFist.RottingFist.damage`: direct damage becomes Bleeding instead.
    // Bleeding's own tick bypasses the conversion, so the fist can die.
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-rotting' && amount > 0 && options.sourceBuff !== 'buff:bleeding') {
      const fist = target as Mutable<MobState>
      const bleeding = Math.round(amount * 0.6)
      const existing = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:bleeding' && actor.components[0]?.data.targetId === fist.id)
      if (existing) existing.components[0]!.data.left = Number(existing.components[0]!.data.left ?? 0) + bleeding
      else this.addBuff(fist, 'bleeding', bleeding)
      this.emit('buff', fist, null, { action: 'yog-fist-bleeding', amount: bleeding }, fist.pos, fist.pos)
      return
    }
    // `ChampionEnemy.AntiMagic` immunity set: magic damage is ignored.
    if (target.kind === 'mob' && (target as unknown as MobState).championType === 'antimagic' && this.isMagicDamageSource(source, options.sourceBuff)) {
      this.emit('buff', target, source, { action: 'champion-immune', champion: 'antimagic' }, target.pos, source?.pos ?? null)
      return
    }
    // `Char.damage`: after rounding, each champion buff applies
    // `dmg = ceil(dmg * damageTakenFactor())`. Ceil favours the player.
    if (target.kind === 'mob' && (target as unknown as MobState).championType && amount > 0) {
      amount = championDamageTaken(amount, [(target as unknown as MobState).championType!], (target as unknown as MobState).championMultiplier)
    }
    // `Char.attack` / `Hero.damage`: ChallengeArena reduces incoming hero
    // damage by 0.67 (float multiplication then Math.round).
    if (target.kind === 'hero' && amount > 0 && this.hasBuff(target, CHALLENGE_ARENA_ACTOR_TYPE_ID)) {
      amount = Math.round(Math.fround(amount * Math.fround(0.67)))
    }
    // `Char.damage`: AntiMagic's `drRoll` then ArcaneArmor, after rounding and
    // champion factors. Upstream calls `drRoll` whenever the source class is
    // resisted, even for a zero-damage hit, so the random draws stay in order.
    if (isAntiMagicResistedSource(options.sourceBuff)) {
      const level = charGlyphLevelImpl.call(this, target, 'antimagic', true)
      let absorbed = level === -1 ? 0 : antiMagicDrRoll(level, glyphProcChanceMultiplierImpl.call(this, target), this.random)
      const glyphBlocked = absorbed
      const afterGlyph = Math.max(0, amount - glyphBlocked)
      const arcaneArmor = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:arcane-armor' && actor.components[0]?.data.targetId === target.id)
      if (arcaneArmor) {
        const reduction = this.random.NormalIntRange(0, Math.max(0, Number(arcaneArmor.components[0]?.data.level ?? 0)))
        if (reduction > 0) this.emit('buff', target, source, { action: 'arcane-armor-absorb', blocked: reduction, damage: Math.max(0, afterGlyph - reduction) }, target.pos, source?.pos ?? target.pos)
        absorbed += reduction
      }
      amount = Math.max(0, amount - absorbed)
      if (glyphBlocked > 0) this.emit('buff', target, source, { action: 'glyph-antimagic', blocked: glyphBlocked, damage: afterGlyph }, target.pos, source?.pos ?? target.pos)
    }
    // `Char.damage`: Terror/Dread recover() shortens fear by five turns on hit.
    if (target.kind === 'mob' && amount > 0) this.recoverFear(target as Mutable<MobState>)
    // `Char.damage` also calls `Charm.recover(src)` before mitigation.
    if (target.kind === 'mob') this.recoverCharm(target as Mutable<MobState>, source)
    // `Char.defenseProc`: Earthroot.Armor absorbs physical damage first.
    if (physical && amount > 0) {
      const armor = this.w.actors.find(entry => entry.active && entry.typeId === 'buff:earthroot-armor' && entry.components[0]?.data.targetId === target.id)
      if (armor) {
        const absorbed = absorbEarthrootArmor(
          { pos: Number(armor.components[0]!.data.pos), level: Number(armor.components[0]!.data.level) },
          target.pos, amount, readAscensionState(this.w) !== null ? 26 : this.map().depth,
        )
        if (absorbed.blocked > 0) {
          this.emit('buff', target, source, { action: 'earthroot-absorb', blocked: absorbed.blocked, damage: absorbed.damage }, target.pos, source?.pos ?? target.pos)
        }
        amount = absorbed.damage
        if (absorbed.state === null) {
          armor.active = false
          target.buffIds = target.buffIds.filter(id => id !== armor.id)
          this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== armor.id)
        } else {
          armor.components[0]!.data.level = absorbed.state.level
          armor.components[0]!.data.pos = absorbed.state.pos
        }
      }
    }
    // `Hero.defenseProc` -> `WandOfLivingEarth.RockArmor.absorb`: half of the
    // incoming physical damage (rounded up) is blocked while armor lasts.
    // Upstream runs this inside defenseProc before DR; the port's damage
    // pipeline applies it after the rollMelee armor subtraction.
    if (physical && target.kind === 'hero' && amount > 0 && this.rockArmorState()) {
      const before = amount
      amount = this.absorbRockArmor(amount)
      if (amount !== before) this.emit('buff', target, source, { action: 'rock-armor-absorb', blocked: before - amount, armor: this.rockArmorState()?.armor ?? 0 }, target.pos, source?.pos ?? target.pos)
    }
    // `Armor.proc` / `Hero.defenseProc` HolyArmBuff branch: physical attacks only,
    // after the armor dr roll (already applied by `rollMelee`). `setShield`-style
    // clamping is equivalent to the upstream `Math.max(damage, 0)`.
    if (physical && target.kind === 'hero' && amount > 0 && this.hasBuff(target, CLERIC_BUFFS.HolyWard)) {
      const reduced = applyHolyWardBlock(amount, { subclass: this.w.hero.subclass, genericProcMultiplier: 1 })
      if (reduced !== amount) this.emit('buff', target, source, { action: 'holy-ward-block', blocked: amount - reduced, damage: reduced }, target.pos, source?.pos ?? target.pos)
      amount = reduced
    }
    if (target.kind === 'mob' && target.typeId === 'mob:pylon' && amount > 14) {
      amount = Math.floor(14 + (Math.sqrt(8 * (amount - 14) + 1) - 1) / 2)
    }
    if (this.wandZapContext && source?.kind === 'hero' && target.kind === 'mob' && (this.w.hero.inscribedPowerUses ?? 0) > 0) {
      amount += this.w.hero.inscribedPowerBonus ?? 0
      ;(this.w.hero as Mutable<HeroState>).inscribedPowerUses = (this.w.hero.inscribedPowerUses ?? 0) - 1
    }
    if (!options.skipWandEmpower && this.wandZapContext && source?.kind === 'hero' && target.kind === 'mob' && (this.w.hero.wandEmpowerUses ?? 0) > 0) {
      amount += this.w.hero.wandEmpowerBonus ?? 0
      ;(this.w.hero as Mutable<HeroState>).wandEmpowerUses = (this.w.hero.wandEmpowerUses ?? 0) - 1
      this.emit('buff', this.w.hero, target, { action: 'wand-empower', bonus: this.w.hero.wandEmpowerBonus ?? 0 }, this.w.hero.pos, target.pos)
    }
    if (target.kind === 'mob' && (target as unknown as MobState).afterImage && source?.kind === 'mob') {
      const retreat = pointsInTalent(this.w.hero.talents, 'feigned-retreat')
      if (retreat > 0) this.prolongBuff(this.w.hero, 'haste', 2 * retreat)
      const expose = pointsInTalent(this.w.hero.talents, 'expose-weakness')
      if (expose > 0) { this.addBuff(source as Mutable<CharState>, 'weakness', 2 * expose); this.addBuff(source as Mutable<CharState>, 'vulnerable', 2 * expose) }
      if (pointsInTalent(this.w.hero.talents, 'counter-ability') > 0) (this.w.hero as Mutable<HeroState>).counterAbilityUntil = this.w.scheduler.now + 3
    }
    if (target.kind === 'hero' && amount > 0 && ((target as unknown as HeroState).guardUntil ?? 0) > this.w.scheduler.now) {
      ;(target as Mutable<HeroState>).guardUntil = undefined
      this.emit('buff', target, source, { action: 'weapon-guard-block' }, target.pos, source?.pos ?? null)
      amount = 0
    }
    if (target.kind === 'hero' && amount > 0 && ((target as unknown as HeroState).endureUntil ?? 0) > this.w.scheduler.now) amount = Math.max(1, Math.round(amount * endureDamageMultiplier(pointsInTalent(this.w.hero.talents, 'shrug-it-off'))))
    if (target.kind === 'hero' && amount > 0 && ((target as unknown as HeroState).holdFastUntil ?? 0) > this.w.scheduler.now) amount = Math.max(1, amount - pointsInTalent(this.w.hero.talents, 'hold-fast'))
    if (target.kind === 'hero' && amount > 0 && !(options.sourceBuff ?? '').includes('hunger')) {
      // `Char.damage` -> `BrokenSeal.WarriorShield.activate()`: below half HP the
      // affixed seal grants 3 + 2*armorTier + Iron Will shield on a 150-tick cooldown.
      const armorId = this.w.hero.equipment.armor
      const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
      const sealed = armor?.components.some(component => component.typeId === 'content:seal-attachment') === true
      const hp = (target as unknown as HeroState).hp
      const ht = (target as unknown as HeroState).ht
      const survival = this.w.actors.find(actor => actor.components[0]?.typeId === SURVIVAL_CODEC_IDS.warriorShield)
      const cooldown = Number(survival?.components[0]?.data.cooldown ?? 0)
      if (sealed && cooldown <= 0 && (hp * 2 <= ht || (hp + target.shielding - amount) * 2 <= ht)) {
        const shield = 3 + 2 * armorTier(armor!) + pointsInTalent(this.w.hero.talents, 'iron-will')
        target.shielding += shield
        if (survival) {
          const data = survival.components[0]!.data as Record<string, unknown>
          data.initialShield = shield
          data.cooldown = 150
          data.turnsSinceEnemies = 0
        }
        this.emit('buff', target, source, { action: 'warrior-shield-activate', shielding: shield, cooldown: 150 }, target.pos, source?.pos ?? target.pos)
      }
    }
    if (target.kind === 'hero' && amount > 0) {
      // `Barkskin.currentLevel`: the strongest Barkskin instance applies. The
      // Warden talent stores its flat value in the hero and the potion in a
      // timed buff actor; take the max of both.
      const barkskin = Math.max((target as unknown as HeroState).barkskin ?? 0, this.barkskinLevel(target))
      if (barkskin > 0) amount = Math.max(1, amount - barkskin)
    }
    // Talent.WarriorFoodImmunity (Talent.java L598-L600, L679; Hero.java L1670-L1673).
    // Iron Stomach attaches the immunity buff for `hero.cooldown()` after the eat,
    // so the deadline is exclusive: at that time the buff acts (detaches) before the
    // hero's next action. It protects every damage source, not just Hunger.
    if (target.kind === 'hero' && amount > 0) {
      const deadline = (target as unknown as HeroState).foodImmunityUntil
      const points = pointsInTalent(this.w.hero.talents, 'iron-stomach')
      if (deadline !== undefined && this.w.scheduler.now < deadline && points > 0) {
        const reduced = ironStomachDamage(amount, points)
        this.emit('buff', target, source, { action: 'iron-stomach', absorbed: amount - reduced, points }, target.pos, source?.pos ?? null)
        amount = reduced
      }
    }
    if (target.kind === 'hero' && (target as unknown as HeroState).subclass === 'berserker' && pointsInTalent(this.w.hero.talents, 'deathless-fury') > 0 && ((target as unknown as HeroState).rage ?? 0) >= 100 && ((target as unknown as HeroState).deathlessFuryReadyLevel ?? 0) <= (target as unknown as HeroState).level && target.hp - amount <= 0) {
      amount = Math.max(0, target.hp - 1)
      ;(target as Mutable<HeroState>).rage = 0
      ;(target as Mutable<HeroState>).deathlessFuryReadyLevel = (target as unknown as HeroState).level + Math.max(1, 4 - pointsInTalent(this.w.hero.talents, 'deathless-fury'))
      const armorId = this.w.hero.equipment.armor
      const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
      const shield = Math.round((8 + 2 * (armor?.level ?? 0)) * 3)
      target.shielding += shield
      ;(target as Mutable<HeroState>).berserkUntil = this.w.scheduler.now + 10
      this.emit('buff', target, null, { action: 'deathless-fury', shielding: shield }, target.pos, target.pos)
    }
    // `Char.damage`: every LifeLink divides the hit by links+1 and passes the
    // same amount to each linked character. Dwarf King links are symmetric.
    if (!options.skipLifelink && amount > 0) amount = this.lifeLinkSplit(target as Mutable<CharState>, amount)
    // Aura of Protection runs after the LifeLink split and only for non-Char
    // damage sources (upstream order in `Char.damage`).
    const aura = this.w.hero.auraReduction ?? 0
    if (source === null && aura > 0 && (this.w.hero.auraUntil ?? 0) > this.w.scheduler.now && (target.kind === 'hero' || (target.kind === 'mob' && target.alignment === 'ally' && auraOfProtectionCovers(this.distance(target.pos, this.w.hero.pos), this.hasBuff(target, 'buff:life-link-spell'))))) amount = Math.max(1, Math.round(amount * (1 - aura)))
    // `Char.damage` PowerBuff block: the powered ally takes 25% less damage,
    // or 70% - 5%*LifeLink points while it also carries LifeLinkSpellBuff.
    if (amount > 0 && this.hasBuff(target, 'buff:power-buff')) {
      const multiplier = this.hasBuff(target, 'buff:life-link-spell')
        ? Math.fround(0.70 - Math.fround(0.05 * pointsInTalent(this.w.hero.talents, 'life-link')))
        : 0.75
      const reduced = Math.max(1, Math.round(Math.fround(amount * multiplier)))
      this.emit('buff', target, source, { action: 'power-buff-absorb', blocked: amount - reduced, damage: reduced }, target.pos, source?.pos ?? target.pos)
      amount = reduced
    }
    if (amount > 0 && source && this.w.actors.some(a => a.active && a.typeId === 'buff:weakness' && a.components[0]?.data.targetId === source.id)) amount = Math.round(amount * 2 / 3)
    if (!options.skipVulnerable && amount > 0 && this.w.actors.some(a => a.active && a.typeId === 'buff:vulnerable' && a.components[0]?.data.targetId === target.id)) amount = Math.round(amount * 4 / 3)
    if (target.kind === 'mob' && isStatueMob(target.typeId)) {
      // `Statue.damage`: PASSIVE -> HUNTING (ArmoredStatue inherits it).
      const mob = target as Mutable<MobState>
      if (mob.ai === 'passive') { mob.ai = 'hunting'; mob.alerted = true; mob.enemySeen = true; mob.target = this.w.hero.pos }
    }
    if (target.kind === 'mob' && (target.typeId === 'mob:mimic' || target.typeId === 'mob:golden-mimic' || target.typeId === 'mob:ebony-mimic' || target.typeId === 'mob:crystal-mimic') && target.alignment === 'neutral') this.revealMimic(target as Mutable<MobState>)
    if (target.kind === 'hero' && amount > 0 && pointsInTalent(this.w.hero.talents, 'provoked-anger') > 0) {
      ;(target as Mutable<HeroState>).provokedAnger = true
    }
    if (target.kind === 'hero' && amount > 0) {
      amount = paladinDamageReduction(target as unknown as HeroState, amount)
      const ring = this.w.items.find(entry => entry.id === this.w.hero.equipment.ring)
      const definition = ring ? this.dep.definitions.get(ring.typeId) as ItemDefinition | undefined : undefined
      if (ring && definition?.ring?.effect === 'tenacity' && !this.hasBuff(this.w.hero, 'buff:magic-immune')) amount = Math.max(1, Math.round(amount * Math.max(0.35, 1 - 0.15 * (1 + Math.max(0, ring.level) + this.spiritRingLevel('tenacity')))))
      const elementalSource = source?.typeId === 'mob:fire-elemental' || source?.typeId === 'mob:frost-elemental' || source?.typeId === 'mob:shock-elemental'
      if (ring && definition?.ring?.effect === 'elements' && elementalSource) amount = Math.max(1, Math.round(amount * Math.max(0.4, 1 - 0.15 * (1 + Math.max(0, ring.level) + this.spiritRingLevel('elements')))))
    }
    if (target.typeId === 'mob:slime' || target.typeId === 'mob:caustic-slime') amount = slimeCompressedDamage(amount, ascensionMobStatModifierFromWorld(this.w, target as Mutable<MobState>))
    let thorns = 0
    if (target.kind === 'hero' && source?.kind === 'mob' && amount > 0 && this.distance(target.pos, source.pos) <= 1) {
      const cape = this.equippedArtifact('thorns')
      if (cape) {
        const data = cape.data.data
        if (Number(data.cooldown) === 0) {
          data.charge = Number(data.charge) + amount * (0.5 + cape.item.level * 0.05)
          if (Number(data.charge) >= cape.stats.chargeCap) {
            data.charge = 0
            data.cooldown = 10 + cape.item.level
            this.emit('buff', target, null, { action: 'artifact-thorns', cooldown: data.cooldown })
          }
        }
        if (Number(data.cooldown) > 0) {
          const max = Math.max(0, Math.floor(amount))
          thorns = this.random.Int(0, max + 1)
          amount -= thorns
          this.gainArtifactExp(cape.item, cape.data, cape.stats, thorns, level => (level + 1) * 5)
        }
      }
    }
    if (target.kind === 'mob') {
      const mob = target as Mutable<MobState>
      if (mob.ai === 'sleeping') mob.ai = 'wandering'
      if (mob.ai !== 'hunting') mob.alerted = true
    }
    if (target.typeId === 'mob:goo') { this.map().locked = true; this.ensureLockedFloor() }
    if (target.kind === 'hero' && this.w.developer.invulnerable) amount = 0
    // Upstream `Hero.damage` does NOT dispel Invisibility: only attacking
    // (`Hero.attack`/`shoot`), explicit dispels, charge exhaustion and unequip/
    // drop end cloak stealth. Do not add a damage-based detach here.
    // Frost.description: the ice breaks as soon as the target takes damage.
    if (amount > 0) this.detachFrost(target)
    const previousHp = target.hp
    let absorbed = 0
    if (target.kind === 'hero') {
      const result = applyIncomingDamage(this.survival(), { target: { hp: target.hp, ht: target.ht, shielding: target.shielding }, now: this.w.scheduler.now, amount, source: 'other', armor: this.dep.warriorArmor?.(this.w) ?? null })
      requireRule(result.ok, result.ok ? 'invalid-save' : result.error.code, result.ok ? '' : result.error.message)
      this.commitSurvival(result); absorbed = result.absorbed; amount = result.unabsorbed
    } else {
      absorbed = Math.min(target.shielding, amount); target.shielding -= absorbed; amount -= absorbed
      if (target.typeId === 'mob:gnoll-geomancer') {
        const geo = target as Mutable<MobState>
        geo.gnollGeomancerRockArmor = Math.max(0, (geo.gnollGeomancerRockArmor ?? 0) - absorbed)
        // isAlive override: parent cannot die while entering a non-final bracket.
        const bracket = Math.trunc(geo.ht / 3), current = Math.min(2, Math.trunc(previousHp / bracket))
        target.hp = Math.max(0, target.hp - amount)
        if (current > 0 && target.hp <= 0) target.hp = (current - 1) * bracket + 1
      } else target.hp = Math.max(0, target.hp - amount)
      this.collapseCrystalGuardian(target)
    }
    if (target.kind === 'hero' && source?.kind === 'mob' && ((target as unknown as HeroState).endureUntil ?? 0) > this.w.scheduler.now) {
      const retribution = pointsInTalent(this.w.hero.talents, 'sustained-retribution')
      if (retribution > 0 && this.distance(target.pos, source.pos) <= 1) this.damage(source as Mutable<CharState>, 5 * retribution, this.w.hero)
    }
    if (target.kind === 'mob' && target.hp <= 0 && this.w.hero.challengeTargetId === String(target.id)) {
      const invigorating = pointsInTalent(this.w.hero.talents, 'invigorating-victory')
      if (invigorating > 0) {
        const heal = 5 * invigorating + Math.round((this.w.hero.challengeDamageTaken ?? 0) * [0.3, 0.5, 0.65, 0.75][Math.min(3, invigorating - 1)]!)
        this.w.hero.hp = Math.min(this.w.hero.ht, this.w.hero.hp + heal)
        if (heal > 0) this.emit('heal', this.w.hero, this.w.hero, { amount: heal, action: 'invigorating-victory' })
      }
      this.emit('buff', this.w.hero, target, { action: 'challenge-victory' }, this.w.hero.pos, target.pos)
      ;(this.w.hero as Mutable<HeroState>).challengeEndedAt = this.w.scheduler.now
      ;(this.w.hero as Mutable<HeroState>).challengeTargetId = undefined
      ;(this.w.hero as Mutable<HeroState>).challengeUntil = undefined
      ;(this.w.hero as Mutable<HeroState>).challengeDamageTaken = 0
    }
    if (target.kind === 'hero' && amount > 0 && (target as unknown as HeroState).challengeTargetId) (target as Mutable<HeroState>).challengeDamageTaken = ((target as unknown as HeroState).challengeDamageTaken ?? 0) + amount
    if (target.kind === 'hero' && amount > 0 && (target as unknown as HeroState).subclass === 'berserker' && ((target as unknown as HeroState).berserkUntil ?? 0) <= this.w.scheduler.now) {
      const max = berserkerRageMax(pointsInTalent(this.w.hero.talents, 'endless-rage'))
      ;(target as Mutable<HeroState>).rage = Math.min(max, ((target as unknown as HeroState).rage ?? 0) + amount * 25 / Math.max(1, target.ht))
      ;(target as Mutable<HeroState>).rageLossBuffer = 3
    }
    if (target.kind === 'mob' && target.hp <= 0 && this.w.hero.deathMarkTargetId === String(target.id)) {
      // `DeathMark.detach`: a marked target that dies gets `flash()` then
      // `bloodBurstA(center, HT*2)` immediately before `die()`. Display only.
      this.emit('buff', target, null, { action: 'death-mark-kill', damage: target.ht * 2 }, target.pos, target.pos)
      const fear = pointsInTalent(this.w.hero.talents, 'fear-the-reaper')
      if (fear > 0) {
        this.addBuff(target, 'cripple', 5)
        if (fear >= 2) this.addBuff(target, 'amok', 5)
        if (fear >= 3) for (const mob of this.w.mobs) if (mob.active && mob.hp > 0 && mob.id !== target.id && mob.levelId === this.w.currentLevelId && mob.alignment === 'enemy' && this.distance(mob.pos, target.pos) <= 3) this.addBuff(mob, 'cripple', 5)
      }
      // `DeathMark.detach`: Deathly Durability shields for `round(initialHP*0.125*points)`
      // and floats that amount after the mark's kill burst.
      const durability = pointsInTalent(this.w.hero.talents, 'deathly-durability')
      if (durability > 0) {
        const shield = Math.round((this.w.hero.deathMarkInitialHp ?? 0) * 0.125 * durability)
        this.w.hero.shielding += shield
        if (shield > 0) this.emit('buff', this.w.hero, null, { action: 'death-mark-shield', amount: shield, shielding: this.w.hero.shielding }, this.w.hero.pos, this.w.hero.pos)
      }
      ;(this.w.hero as Mutable<HeroState>).deathMarkTargetId = undefined
      ;(this.w.hero as Mutable<HeroState>).deathMarkInitialHp = undefined
    }
    if (target.kind === 'hero' && source?.kind === 'mob' && amount > 0 && this.distance(target.pos, source.pos) <= 1) {
      const armorId = this.w.hero.equipment.armor
      const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
      const bodyGlyph = target.kind === 'hero' && ((target as unknown as HeroState).bodyFormUntil ?? 0) > this.w.scheduler.now ? (target as unknown as HeroState).bodyFormGlyph : undefined
      const glyph = bodyGlyph ?? armor?.components.find(entry => entry.typeId === 'content:armor')?.data.glyph
      if (armor && glyph === 'thorns') this.damage(source as Mutable<CharState>, 2 + Math.max(0, armor.level), target)
      else if (armor && glyph === 'entanglement') {
        // `Entanglement.proc`: 1/4 * genericProcChanceMultiplier, then
        // Earthroot.Armor.level(round((5 + 2*level) * max(1, chance))).
        const chance = Math.fround(0.25 * Math.fround(glyphProcChanceMultiplierImpl.call(this, target)))
        if (this.random.Float() < chance) {
          const power = Math.max(1, chance)
          const armorLevel = Math.max(1, Math.round(Math.fround((5 + 2 * Math.max(0, armor.level)) * Math.fround(power))))
          this.plantEarthrootArmor(target as unknown as PlantChar, armorLevel)
          this.emit('buff', source, target, { action: 'glyph-entanglement', shake: SHAKE_ENTANGLE, earth: true }, source.pos, target.pos)
        }
      }
      else if (armor && glyph === 'stasis' && source.kind === 'mob' && this.random.Int(4) === 0) {
        const mob = source as Mutable<MobState>
        mob.rooted = true
        mob.rootedTurns = Math.max(mob.rootedTurns ?? 0, 3)
        this.emit('buff', source, target, { action: 'glyph-stasis' }, source.pos, target.pos)
      }
      else if (armor && glyph === 'repulsion' && source.kind === 'mob') {
        const dx = Math.sign(source.pos % this.map().width - target.pos % this.map().width)
        const dy = Math.sign(Math.floor(source.pos / this.map().width) - Math.floor(target.pos / this.map().width))
        const destination = source.pos + dx + dy * this.map().width
        if (destination >= 0 && destination < this.map().passable.length && this.map().passable[destination] && !this.occupied().includes(destination)) {
          this.move(source as Mutable<MobState>, destination)
          this.emit('buff', source, target, { action: 'glyph-repulsion' }, source.pos, target.pos)
        }
      }
    }
    if (target.typeId === 'mob:yog') this.yogPostDamage(target as Mutable<MobState>, previousHp)
    if (target.typeId === 'mob:dm300' && target.hp > 0) {
      const dm = target as Mutable<MobState>
      const total = 2
      const activated = dm.dm300Phase ?? 0
      // `DM300.damage`: HT/3 * (2 - pylonsActivated) on normal difficulty.
      const threshold = Math.floor(target.ht / 3) * (2 - activated)
      if (!dm.dm300Supercharged && activated < total && threshold > 0 && target.hp <= threshold) {
        target.hp = threshold
        dm.dm300Phase = activated + 1
        dm.dm300Supercharged = true
        dm.dm300Cooldown = this.random.NormalIntRange(5, 9)
        this.activatePylons(dm)
        this.spend(dm, 3)
        this.emit('buff', dm, this.w.hero, {
          action: dm.dm300Phase === 1 ? 'dm300-phase' : 'dm300-phase-2',
          invulnerable: true, pylonsActivated: dm.dm300Phase,
        }, dm.pos, this.w.hero.pos)
        this.emit('buff', dm, this.w.hero, { action: 'dm300-charging', pylons: dm.dm300Phase }, dm.pos, this.w.hero.pos)
      }
    }
    if (target.typeId === 'mob:dwarf-king') this.dwarfKingPostDamage(target as Mutable<MobState>, previousHp)
    // BrightFist/DarkFist half-HP teleport and death flash run after the hit.
    if (this.isYogFist(target.typeId)) this.yogFistPostDamage(target as Mutable<MobState>, previousHp)
    if (target.typeId === 'mob:tengu') {
      const tengu = target as Mutable<MobState>
      const state = this.prisonFightState()
      // `Tengu.damage`: int division, and a hit can never cross more than one
      // of the eight HP brackets.
      const bracket = Math.max(1, Math.floor(target.ht / 8))
      const currentBracket = Math.floor(previousHp / bracket)
      if (target.hp <= (currentBracket - 1) * bracket) target.hp = (currentBracket - 1) * bracket + 1
      const newBracket = Math.floor(target.hp / bracket)
      if (state === 'fight_start' && target.hp <= Math.floor(target.ht / 2)) {
        target.hp = Math.floor(target.ht / 2)
        tengu.tenguPhase = 1
        this.beginTenguPause()
        this.emit('buff', tengu, this.w.hero, { action: 'tengu-phase', arena: 'pause' }, tengu.pos, this.w.hero.pos)
      } else if (state === 'fight_start' && target.hp < previousHp && newBracket !== currentBracket) {
        this.tenguPhaseOneJump(tengu)
      } else if (state === 'arena' && target.hp === 0) {
        this.finishTenguFight()
        this.emit('buff', tengu, this.w.hero, { action: 'tengu-defeated' }, tengu.pos, this.w.hero.pos)
      } else if (state === 'arena' && target.hp < previousHp && newBracket !== currentBracket && (tengu.tenguJumps ?? 0) < 4) {
        this.tenguArenaJump(tengu)
      }
    }
    this.emit('damage', source, target, { amount, absorbed, thorns })
    if (target.hp === 0 && isBruteType(target.typeId) && beginBruteRage(target as Mutable<MobState>)) {
      const brute = target as Mutable<MobState>
      // `Brute.java:104-107` / `ArmoredBrute.java:60-63` float `HT/2` even
      // though the ShieldBuff itself is set to `HT/2 + 4` (+1 armored).
      this.emit('buff', brute, null, { action: 'brute-rage', amount: Math.trunc(brute.ht / 2), shielding: brute.shielding })
      this.spend(brute, 1)
    } else if (target.hp === 0 && target.shielding === 0) {
      if (target.kind === 'mob' && source?.kind === 'hero') {
        const haste = pointsInTalent(this.w.hero.talents, 'lethal-haste')
        if (haste > 0 && (this.w.hero.lethalHasteCooldown ?? 0) <= this.w.scheduler.now) {
          this.prolongBuff(this.w.hero, 'haste', 2 + 2 * haste)
          ;(this.w.hero as Mutable<HeroState>).lethalHasteCooldown = this.w.scheduler.now + 100
          this.emit('buff', this.w.hero, null, { action: 'lethal-haste', turns: 2 + 2 * haste }, this.w.hero.pos, target.pos)
        }
        const points = pointsInTalent(this.w.hero.talents, 'lethal-momentum')
        if (points > 0 && this.random.Float() < Math.fround(0.34 + 0.33 * Math.min(2, points))) {
          ;(this.w.hero as Mutable<HeroState>).lethalMomentum = true
          this.emit('buff', this.w.hero, null, { action: 'lethal-momentum' }, this.w.hero.pos, target.pos)
        }
      }
      this.die(target)
    }
    if (thorns > 0 && source && source.active) this.damage(source as Mutable<CharState>, thorns, target)
  }

export function detachFrostImpl(this: Engine, target: Mutable<CharState>): void {
    if (!this.hasBuff(target, 'buff:frost')) return
    this.removeBuffType(target, 'buff:frost')
    target.paralysed = Math.max(0, target.paralysed - 1)
    if (this.map().water[target.pos]) this.addBuff(target, 'chill', 5)
  }

export function dwarfKingPostDamageImpl(this: Engine, king: Mutable<MobState>, previousHp: number): void {
    const map = this.map()
    const dmgTaken = Math.max(0, previousHp - king.hp)
    if (king.dwarfPhase === 1) {
      // `DwarfKing.damage` phase 1: damage accelerates both cooldowns by 1/8.
      king.dwarfAbilityCooldown = (king.dwarfAbilityCooldown ?? 0) - dmgTaken / 8
      king.dwarfSummonCooldown = (king.dwarfSummonCooldown ?? 0) - dmgTaken / 8
    }
    if (dmgTaken > 0) this.addLockedFloorTime(dwarfKingLockTimeForDamage(dmgTaken, 0))
    if (king.dwarfPhase === 1 && map.locked && king.hp <= dwarfKingPhase1HpFloor(0)) {
      const floor = dwarfKingPhase1HpFloor(0)
      king.hp = floor
      king.dwarfPhase = 2
      king.dwarfSummonsMade = 0
      king.dwarfSummons = []
      king.shielding = Math.max(king.shielding, king.ht)
      king.dwarfBarrierPartial = 0
      // `Summoning.detach()`: every queued minion is cancelled.
      for (const subject of this.dwarfKingSubjects(king)) {
        subject.active = false
        subject.hp = 0
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== subject.id)
        this.w.mobs = this.w.mobs.filter(mob => mob.id !== subject.id)
        map.mobIds = map.mobIds.filter(id => id !== subject.id)
      }
      king.dwarfLifelinkIds = []
      king.dwarfLifelinkExpiries = []
      // `ScrollOfTeleportation.appear(this, CityBossLevel.throne)`.
      const throne = CITY_THRONE_CELL
      if (throne >= 0 && throne < map.terrain.length) {
        king.previousPos = king.pos
        king.pos = throne
        map.mobIds = map.mobIds.includes(king.id) ? map.mobIds : [...map.mobIds, king.id]
      }
      king.rooted = true
      king.ai = 'hunting'
      king.enemySeen = true
      king.alerted = true
      king.target = this.w.hero.pos
      this.emit('buff', king, this.w.hero, { action: 'dwarf-king-phase', shielding: king.shielding, phase: 2 }, king.pos, this.w.hero.pos)
      this.emit('log', king, this.w.hero, { action: 'dwarf-king-invulnerable', shielding: king.shielding }, king.pos, king.pos)
      return
    }
  }

export function finishTenguFightImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    const tengu = this.w.mobs.find(mob => mob.levelId === map.id && mob.typeId === 'mob:tengu') as Mutable<MobState> | undefined
    if (!tengu) return
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== map.id || mob.id === tengu.id) continue
      if (mob.alignment === 'ally' && !this.charProperties(mob).includes('IMMOVABLE')) continue
      mob.active = false
      mob.hp = 0
      ;(map as { mobIds: number[] }).mobIds = map.mobIds.filter(id => id !== mob.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id)
    }
    this.storePrisonItems(PRISON_TENGU_CELL)
    this.applyPrisonBossPhase('end')
    this.w.hero.pos = PRISON_ARENA_HERO_CELL
    this.w.hero.previousPos = PRISON_ARENA_HERO_CELL
    tengu.pos = PRISON_TENGU_CENTER
    tengu.previousPos = PRISON_TENGU_CENTER
    this.setPrisonFightState('won')
    this.dropStoredPrisonItems()
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== map.id || mob.alignment !== 'ally' || this.charProperties(mob).includes('IMMOVABLE')) continue
      mob.pos = this.randomTenguCellPos()
      mob.previousPos = mob.pos
    }
    this.refreshVision()
    this.emit('level', tengu, this.w.hero, { action: 'tengu-end', flash: WHITE_SCREEN_FLASH }, tengu.pos, this.w.hero.pos)
  }

export function gainArtifactExpImpl(this: Engine, item: Mutable<ItemState>, data: Mutable<ComponentState>, stats: NonNullable<ItemDefinition['artifact']>, amount: number, threshold: (level: number) => number): void {
    if (item.level >= stats.levelCap) return
    data.data.exp = Number(data.data.exp) + amount
    while (item.level < stats.levelCap && Number(data.data.exp) >= threshold(item.level)) {
      data.data.exp = Number(data.data.exp) - threshold(item.level)
      item.level++
      item.levelKnown = true
      // `CapeOfThorns.java:116`: `GLog.p(... "thorns.levelup")` next to the count.
      this.emit('item', this.w.hero, null, {
        action: 'artifact-level-up', itemId: item.id, level: item.level, typeId: item.typeId,
        messageKey: 'items.artifacts.capeofthorns$thorns.levelup',
      }, this.w.hero.pos, this.w.hero.pos)
    }
  }

export function gnollGeomancerInvulnerableImpl(this: Engine, mob: MobState, pickaxe = false): boolean {
    return !!this.gnollGeomancerSapper(mob) || ((mob.gnollGeomancerRockArmor ?? 0) > 0 && !pickaxe)
  }

export function lifeLinkSplitImpl(this: Engine, target: Mutable<CharState>, amount: number): number {
    if (amount <= 0) return amount
    // `LifeLink` buff links (Cleric Life Link spell). The partner's share is
    // reported with the LifeLink buff as its source, so it is not split again
    // and a hero death from it counts as friendly magic.
    const links = this.w.actors.filter(actor => actor.active && actor.components[0]?.typeId === 'engine:life-link'
      && target.buffIds.includes(actor.id) && Number(actor.components[0]?.data.object ?? -1) >= 0)
    if (links.length > 0) {
      const share = Math.ceil(amount / (links.length + 1))
      for (const link of links) {
        const partner = this.actorById(Number(link.components[0]!.data.object))
        if (!partner) continue
        this.damage(partner, share, null, false, { skipLifelink: true, sourceBuff: 'buff:life-link' })
        if (partner.kind === 'hero' && partner.hp <= 0) {
          this.emit('log', partner, null, { action: 'life-link-death', messageKey: 'actors.buffs.lifelink.ondeath' })
        }
      }
      this.emit('damage', target, null, { action: 'life-link', damage: share, links: links.length }, target.pos, target.pos)
      return share
    }
    if (target.kind !== 'mob') return amount
    const mob = target as Mutable<MobState>
    const linkDamage = (linked: Mutable<MobState>, share: number): void => {
      this.damage(linked, share, mob, false, { skipLifelink: true })
    }
    if (mob.typeId === 'mob:dwarf-king') {
      const ids = mob.dwarfLifelinkIds ?? []
      const linked = ids.map(id => this.w.mobs.find(entry => entry.id === id && entry.active && entry.hp > 0 && entry.levelId === mob.levelId)).filter((entry): entry is Mutable<MobState> => !!entry)
      if (linked.length === 0) return amount
      const share = Math.ceil(amount / (linked.length + 1))
      for (const subject of linked) linkDamage(subject, share)
      this.emit('damage', mob, linked[0]!, { action: 'dwarf-king-lifelink', damage: share, links: linked.length }, mob.pos, linked[0]!.pos)
      return share
    }
    if (mob.summonerId !== undefined && mob.summonerId !== null) {
      const king = this.w.mobs.find(entry => entry.id === mob.summonerId && entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.typeId === 'mob:dwarf-king') as Mutable<MobState> | undefined
      if (king && (king.dwarfLifelinkIds ?? []).includes(mob.id)) {
        const share = Math.ceil(amount / 2)
        linkDamage(king, share)
        this.emit('damage', mob, king, { action: 'dwarf-king-lifelink', damage: share }, mob.pos, king.pos)
        return share
      }
    }
    return amount
  }

export function mimicStealImpl(this: Engine, mimic: Mutable<MobState>): void {
    const candidates = this.w.hero.inventory.map(id => this.w.items.find(item => item.id === id)).filter((item): item is Mutable<ItemState> => {
      if (!item || item.location.kind !== 'inventory') return false
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      return !!definition && !definition.unique && item.level < 1
    })
    if (candidates.length === 0) return
    const item = candidates[this.random.Int(candidates.length)]!
    if (item.quantity > 1) {
      item.quantity--
      const split = clone(item) as Mutable<ItemState>
      split.id = `item:${this.saveData.payload.nextItemSequence++}`
      split.quantity = 1
      split.location = { kind: 'inventory', ownerId: mimic.id, containerId: null }
      this.w.items.push(split)
      mimic.carriedItemId = split.id
    } else {
      item.location = { kind: 'inventory', ownerId: mimic.id, containerId: null }
      this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
      mimic.carriedItemId = item.id
    }
    mimic.ai = 'fleeing'
    mimic.target = null
    this.emit('item', mimic, this.w.hero, { action: 'mimic-steal', itemId: mimic.carriedItemId, typeId: item.typeId }, mimic.pos, this.w.hero.pos)
  }

export function recoverFearImpl(this: Engine, mob: Mutable<MobState>): void {
    for (const typeId of [DREAD_ACTOR_TYPE_ID, TERROR_ACTOR_TYPE_ID] as const) {
      const actor = this.w.actors.find(entry => entry.active && entry.typeId === typeId && entry.components[0]?.data.targetId === mob.id) as Mutable<ActorState> | undefined
      if (!actor) continue
      const state = typeId === DREAD_ACTOR_TYPE_ID ? readDreadData(actor.components[0]!.data) : readTerrorData(actor.components[0]!.data)
      if (!state) continue
      const left = state.left - DREAD_RECOVER_TURNS
      if (left <= 0) {
        actor.active = false
        mob.buffIds = mob.buffIds.filter(id => id !== actor.id)
        this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== actor.id)
        this.w.actors = this.w.actors.filter(entry => entry.id !== actor.id)
        this.restoreFearState(mob)
      } else {
        actor.components[0] = (typeId === DREAD_ACTOR_TYPE_ID ? dreadComponent({ ...state, left }) : terrorComponent({ ...state, left })) as Mutable<ComponentState>
      }
    }
  }

export function resolveParryDefenseImpl(this: Engine, attacker: Mutable<CharState>, riposte: boolean): void {
    const tracker = this.parryTrackerActor()
    if (!tracker) return
    const decision = parryAfterDefenseVerb(this.comboState(), this.comboPoints())
    tracker.components[0]!.data.parried = true
    if (decision.parryTracker === null) this.removeBuffActor(tracker)
    this.emit('buff', this.w.hero, attacker, { action: 'parry', riposte }, this.w.hero.pos, attacker.pos)
  }

export function shockArcImpl(this: Engine, attacker: Mutable<CharState>, defender: Mutable<CharState>, damage: number): void {
    const map = this.map()
    const affected = new Set<number>([defender.id])
    const expand = (from: number, radius: number): void => {
      const distance = new Map<number, number>([[from, 0]])
      const queue = [from]
      while (queue.length > 0) {
        const current = queue.shift()!
        const reached = distance.get(current)!
        if (reached >= radius) continue
        for (const offset of neighbours4(map.width)) {
          const next = current + offset
          if (next < 0 || next >= map.terrain.length || distance.has(next) || map.solid[next]) continue
          distance.set(next, reached + 1)
          queue.push(next)
        }
      }
      const newly: Mutable<CharState>[] = []
      for (const target of [this.w.hero, ...this.w.mobs]) {
        if (!target.active || target.hp <= 0 || target.levelId !== this.w.currentLevelId) continue
        if (target.id === attacker.id || affected.has(target.id) || !distance.has(target.pos)) continue
        affected.add(target.id)
        newly.push(target as Mutable<CharState>)
      }
      for (const target of newly) expand(target.pos, map.water[target.pos] && !target.flying ? 2 : 1)
    }
    expand(defender.pos, 2)
    if (!map.water[defender.pos]) affected.delete(defender.id)
    const arcDamage = Math.round(damage * 0.4)
    if (arcDamage <= 0) return
    const targets = [this.w.hero, ...this.w.mobs].filter(target => affected.has(target.id)
      && target.active && target.hp > 0 && target.levelId === this.w.currentLevelId)
    for (const target of targets) {
      this.emit('attack', attacker, target, { hit: true, damage: arcDamage, ranged: true, arc: true, action: 'shock-arc' }, attacker.pos, target.pos)
      this.damage(target, arcDamage, attacker)
    }
    // `Elemental.ShockElemental.meleeProc` drives `Shocking.arc`, which sparks
    // every node and then plays one LIGHTNING while any participant is visible.
    const visible = [attacker, defender, ...targets].some(target => map.heroFov[target.pos] === true)
    this.emit('buff', attacker, defender, {
      action: 'shocking-arc', cells: [defender.pos, ...targets.map(target => target.pos)], visible,
    }, defender.pos, defender.pos)
  }

export function tenguArenaJumpImpl(this: Engine, tengu: Mutable<MobState>): void {
    const map = this.map()
    tengu.tenguJumps = (tengu.tenguJumps ?? 0) + 1
    const enemy = this.w.hero
    const occupied = new Set(this.occupied(tengu.id))
    const heaps = new Set(map.heaps.map(heap => heap.cell))
    let destination = tengu.pos
    for (let tries = 100; tries > 0; tries--) {
      const candidate = this.random.Int(map.terrain.length)
      if (map.solid[candidate]) continue
      if (this.distance(candidate, enemy.pos) < 5 || this.distance(candidate, enemy.pos) > 7) continue
      if (this.distance(candidate, this.w.hero.pos) < 5 || this.distance(candidate, this.w.hero.pos) > 7) continue
      if (this.distance(candidate, tengu.pos) < 5) continue
      if (occupied.has(candidate) || heaps.has(candidate)) continue
      destination = candidate
      break
    }
    if (destination !== tengu.pos) this.teleportMob(tengu, destination, 'tengu-jump')
    this.emit('buff', tengu, this.w.hero, { action: 'tengu-jump', arena: 'arena', jumps: tengu.tenguJumps }, tengu.pos, this.w.hero.pos)
  }

export function tenguPhaseOneJumpImpl(this: Engine, tengu: Mutable<MobState>): void {
    const map = this.map()
    this.cleanTenguCell()
    const enemy = this.w.hero
    const occupied = new Set(this.occupied(tengu.id))
    let destination = tengu.pos
    for (let tries = 100; tries > 0; tries--) {
      const candidate = this.randomTenguCellPos()
      if (trueDistance(map.width, candidate, enemy.pos) <= 3.5) continue
      if (trueDistance(map.width, candidate, this.w.hero.pos) <= 3.5) continue
      if (occupied.has(candidate)) continue
      destination = candidate
      break
    }
    if (destination !== tengu.pos) this.teleportMob(tengu, destination, 'tengu-jump')
    const half = tengu.ht / 2
    const fill = Math.max(0, Math.min(1, 0.9 - 0.5 * ((tengu.hp - half) / half)))
    this.placeTenguDartTraps(fill)
    this.emit('buff', tengu, this.w.hero, { action: 'tengu-jump', arena: 'fight_start', jumps: 0 }, tengu.pos, this.w.hero.pos)
  }

export function thiefStealImpl(this: Engine, thief: Mutable<MobState>): void {
    const candidates = this.w.hero.inventory.map(id => this.w.items.find(item => item.id === id)).filter((item): item is Mutable<ItemState> => {
      if (!item || item.location.kind !== 'inventory') return false
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      return !!definition && !definition.unique && item.level < 1
    })
    if (candidates.length === 0) return
    const item = candidates[this.random.Int(candidates.length)]!
    let carriedId = item.id
    if (item.quantity > 1) {
      item.quantity--
      const split = clone(item) as Mutable<ItemState>
      split.id = `item:${this.saveData.payload.nextItemSequence++}`
      split.quantity = 1
      split.location = { kind: 'inventory', ownerId: thief.id, containerId: null }
      this.w.items.push(split)
      carriedId = split.id
    } else {
      item.location = { kind: 'inventory', ownerId: thief.id, containerId: null }
      this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
    }
    // `Thief.steal`: a stolen ShatteredPot homes its bees on the thief.
    const carried = this.w.items.find(entry => entry.id === carriedId)
    if (carried?.typeId === 'item:shattered-pot') pickupPotImpl.call(this, carried as Mutable<ItemState>, thief.pos, thief.id)
    thief.carriedItemId = carriedId
    thief.ai = 'fleeing'
    thief.target = null
    thief.enemySeen = false
    this.emit('item', thief, this.w.hero, { action: 'thief-steal', itemId: carriedId, typeId: item.typeId }, thief.pos, this.w.hero.pos)
    if (thief.typeId === 'mob:bandit') {
      this.addBuff(this.w.hero, 'blindness', 10)
      this.addBuff(this.w.hero, 'poison', 6)
      this.addBuff(this.w.hero, 'cripple', 5)
    }
  }

export function wandStaffOnHitImpl(this: Engine, attacker: CharState, defender: CharState, damage: number, procMultiplier: number): void {
    if (attacker.kind !== 'hero' || (attacker as HeroState).subclass !== 'battlemage') return
    const staffId = this.w.hero.equipment.weapon
    const staff = staffId ? this.w.items.find(item => item.id === staffId) : undefined
    if (!staff || staff.typeId !== MAGES_STAFF_ID || staff.imbuedWand === undefined) return
    this.emit('item', attacker, defender, { action: 'wand-on-hit', typeId: staff.imbuedWand, damage }, attacker.pos, defender.pos)
    switch (staff.imbuedWand) {
      case WAND_OF_MAGIC_MISSILE_ID: this.magicMissileStaffOnHit(staff, procMultiplier); break
      case WAND_OF_TRANSFUSION_ID: this.transfusionStaffOnHit(staff, defender, procMultiplier); break
      case WAND_OF_WARDING_ID: this.wardingStaffOnHit(staff, procMultiplier); break
      case WAND_OF_LIVING_EARTH_ID: this.livingEarthStaffOnHit(staff, procMultiplier, damage); break
      case 'item:wand-of-corruption': corruptionStaffOnHitImpl.call(this, Math.max(0, staff.level), defender as Mutable<CharState>, procMultiplier); break
      case 'item:wand-of-corrosion': corrosionStaffOnHitImpl.call(this, Math.max(0, staff.level), defender as Mutable<CharState>, procMultiplier); break
      case 'item:wand-of-lightning': lightningStaffOnHitImpl.call(this, staff.level, attacker as Mutable<CharState>, procMultiplier); break
      case 'item:wand-of-prismatic-light': prismaticStaffOnHitImpl.call(this, staff.level, defender as Mutable<CharState>, procMultiplier); break
      case 'item:wand-of-fireblast': fireblastStaffOnHitImpl.call(this, staff.level, attacker as Mutable<CharState>, defender as Mutable<CharState>, procMultiplier); break
      case 'item:wand-of-blast-wave': blastWaveStaffOnHitImpl.call(this, staff.level, attacker as Mutable<CharState>, defender as Mutable<CharState>, procMultiplier); break
      case 'item:wand-of-frost': frostStaffOnHitImpl.call(this, defender as Mutable<CharState>, procMultiplier); break
      case 'item:wand-of-regrowth': regrowthStaffOnHitImpl.call(this, staff.level, attacker as Mutable<CharState>, defender as Mutable<CharState>, damage, procMultiplier); break
      // `WandOfDisintegration.onHit` is empty upstream; its reach comes from `reachFactor`.
      default: break
    }
  }

export function yogCellForImpl(this: Engine, levelId: LevelId | null): number {
    return this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === levelId && mob.typeId === 'mob:yog')?.pos ?? HALLS_BOSS_CELL
  }

export function yogFistNearYogImpl(this: Engine, fist: MobState): boolean {
    return this.map().typeId === 'level:halls-boss' && this.distance(fist.pos, HALLS_BOSS_CELL) <= 4
  }

export function yogFistPostDamageImpl(this: Engine, fist: Mutable<MobState>, previousHp: number): void {
    const dmgTaken = Math.max(0, previousHp - fist.hp)
    if (dmgTaken > 0) this.addLockedFloorTime(yogFistLockTimeForDamage(dmgTaken, 0))
    if (fist.typeId !== 'mob:yog-fist-bright' && fist.typeId !== 'mob:yog-fist-dark') return
    if (fist.hp <= 0 || fist.yogFistTeleported) return
    if (!(previousHp > fist.ht / 2 && fist.hp <= fist.ht / 2)) return
    fist.hp = fist.ht / 2
    fist.yogFistTeleported = true
    if (fist.typeId === 'mob:yog-fist-bright') this.addBuff(this.w.hero, 'blindness', 15)
    else {
      const light = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:light' && actor.components[0]?.data.targetId === this.w.hero.id)
      if (light) light.active = false
    }
    const map = this.map()
    const occupied = new Set(this.occupied(fist.id))
    let destination = -1
    for (let tries = 0; tries < 200; tries++) {
      const candidate = this.random.Int(map.terrain.length)
      if (map.heroFov[candidate] || map.solid[candidate] || occupied.has(candidate)) continue
      if (this.dep.nextStep(map, candidate, HALLS_EXIT_CELL, [...occupied]) === null) continue
      destination = candidate
      break
    }
    if (destination >= 0) {
      fist.previousPos = fist.pos
      fist.pos = destination
      this.emit('move', fist, null, { action: 'yog-fist-teleport', from: fist.previousPos, to: destination }, fist.previousPos, destination)
    }
    fist.ai = 'wandering'
    fist.alerted = false
    fist.enemySeen = false
    fist.target = null
    this.emit('buff', fist, this.w.hero, { action: 'yog-fist-teleport', typeId: fist.typeId }, fist.pos, this.w.hero.pos)
  }

export function yogPostDamageImpl(this: Engine, yog: Mutable<MobState>, previousHp: number): void {
    const phase = yog.yogPhase ?? 0
    if (phase === 0 || this.findYogFist(yog.levelId) !== null) return
    let hp = yog.hp
    if (phase < 4) hp = Math.max(hp, yog.ht - 300 * phase)
    else if (phase === 4) hp = Math.max(hp, 100)
    const dmgTaken = Math.max(0, previousHp - hp)
    yog.hp = hp
    if (dmgTaken > 0) {
      yog.yogAbilityCooldown = (yog.yogAbilityCooldown ?? 0) - dmgTaken / 10
      yog.yogSummonCooldown = (yog.yogSummonCooldown ?? 0) - dmgTaken / 10
      this.addLockedFloorTime(yogLockTimeForDamage(dmgTaken, 0))
    }
    if (phase < 4 && hp <= yog.ht - 300 * phase) {
      yog.yogPhase = phase + 1
      this.refreshVision()
      this.emit('log', yog, null, { action: 'yog-darkness', phase: yog.yogPhase }, yog.pos, yog.pos)
      const remaining = [...(yog.yogFistSummons ?? [])]
      const fistType = remaining.shift()
      yog.yogFistSummons = remaining
      if (fistType) this.yogAddFist(fistType)
      if ((yog.yogAbilityCooldown ?? 0) < 5) yog.yogAbilityCooldown = 5
      if ((yog.yogSummonCooldown ?? 0) < 5) yog.yogSummonCooldown = 5
      const actions = ['yog-phase', 'yog-phase-2', 'yog-phase-3', 'yog-phase-4']
      this.emit('buff', yog, this.w.hero, {
        action: actions[Math.min(3, yog.yogPhase - 2)] ?? 'yog-phase',
        phase: yog.yogPhase, invulnerable: true,
      }, yog.pos, this.w.hero.pos)
      this.emit('terrain', yog, null, { action: 'yog-fist-burst', cells: [HALLS_EXIT_CELL - 1, HALLS_EXIT_CELL, HALLS_EXIT_CELL + 1] }, yog.pos, HALLS_EXIT_CELL)
    }
  }

export function cleanTenguCellImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    for (let y = PRISON_TENGU_CELL.top + 1; y < PRISON_TENGU_CELL.bottom - 1; y++) {
      for (let x = PRISON_TENGU_CELL.left + 1; x < PRISON_TENGU_CELL.right - 1; x++) {
        this.setTerrain(x + y * map.width, Terrain.EMPTY)
      }
    }
    const component = (map.components as Mutable<ComponentState>[]).find(entry => entry.typeId === 'engine:traps')
    if (component && Array.isArray(component.data.traps)) {
      component.data.traps = (component.data.traps as Mutable<JsonObject>[]).filter(trap => {
        const cell = Number(trap.cell)
        const x = cell % map.width
        const y = Math.floor(cell / map.width)
        return !(x >= PRISON_TENGU_CELL.left + 1 && x < PRISON_TENGU_CELL.right - 1 && y >= PRISON_TENGU_CELL.top + 1 && y < PRISON_TENGU_CELL.bottom - 1)
      })
    }
  }

export function dropStoredPrisonItemsImpl(this: Engine): void {
    const map = this.map() as Mutable<MapState>
    const stored = map.heaps.find(heap => heap.cell === PRISON_SAFE_ITEM_CELL)
    if (!stored || stored.itemIds.length === 0) return
    const ids = [...stored.itemIds]
    ;(stored.itemIds as string[]).length = 0
    for (const id of ids) {
      let cell = this.randomTenguCellPos()
      for (let tries = 0; tries < 100 && (!map.passable[cell] || this.occupied().includes(cell)); tries++) cell = this.randomTenguCellPos()
      const item = this.w.items.find(entry => entry.id === id)
      if (item) (item as Mutable<ItemState>).location = { kind: 'heap', levelId: map.id, cell }
      let heap = map.heaps.find(entry => entry.cell === cell)
      if (!heap) { heap = { cell, type: 'heap', seen: false, autoExplored: true, itemIds: [], components: [] }; map.heaps.push(heap) }
      ;(heap.itemIds as string[]).push(id)
    }
    map.heaps = map.heaps.filter(heap => heap.itemIds.length > 0)
  }

export function livingEarthStaffOnHitImpl(this: Engine, staff: ItemState, procMultiplier: number, damage: number): void {
    const hero = this.w.hero
    const level = this.wandCastLevel(staff, staff.charges ?? 0)
    const armor = Math.round(Math.fround(Math.fround(damage * Math.fround(0.33)) * procMultiplier))
    const guardian = this.firstEarthGuardian()
    if (guardian) {
      this.setEarthGuardianInfo(guardian, level, armor)
      this.emit('buff', guardian, hero, { action: 'earth-guardian-attract', armor }, guardian.pos, hero.pos)
    } else {
      if (!this.rockArmorState()) this.writeRockArmor({ wandLevel: 0, armor: 0, powerOfManyTurns: 0 })
      this.addRockArmor(level, armor)
      this.emit('buff', hero, null, { action: 'earth-guardian-attract', armor }, hero.pos, hero.pos)
    }
  }

export function magicMissileStaffOnHitImpl(this: Engine, item: ItemState, procMultiplier: number): void {
    const hero = this.w.hero
    this.emit('item', hero, null, { action: 'spell-charge', typeId: item.imbuedWand ?? item.typeId }, hero.pos, hero.pos)
    for (const raw of this.w.items) {
      if (raw.id === item.id) continue
      if (raw.location.kind !== 'inventory' && raw.location.kind !== 'equipped') continue
      if (raw.location.ownerId !== hero.id) continue
      const definition = this.dep.definitions.get(raw.typeId) as ItemDefinition | undefined
      if (!definition?.wand) continue
      if (raw.typeId === MAGES_STAFF_ID && raw.imbuedWand === undefined) continue
      this.gainWandCharge(raw as Mutable<ItemState>, Math.fround(0.5 * procMultiplier))
    }
  }

export function placeTenguDartTrapsImpl(this: Engine, fill: number): void {
    const map = this.map() as Mutable<MapState>
    const tengu = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.typeId === 'mob:tengu')
    if (!tengu) return
    const left = PRISON_TENGU_CELL.left + 1
    const top = PRISON_TENGU_CELL.top + 1
    const within = (cell: number): boolean => {
      const x = cell % map.width
      const y = Math.floor(cell / map.width)
      return x >= left && x < PRISON_TENGU_CELL.right - 1 && y >= top && y < PRISON_TENGU_CELL.bottom - 1
    }
    if (!within(tengu.pos) || !within(this.w.hero.pos)) return
    const patchSize = 7
    const tenguPatch = (tengu.pos % map.width - left) + (Math.floor(tengu.pos / map.width) - top) * patchSize
    const heroPatch = (this.w.hero.pos % map.width - left) + (Math.floor(this.w.hero.pos / map.width) - top) * patchSize
    let patch: boolean[] = []
    let tries = 0
    do {
      tries++
      if (tries >= 100) { tries = 0; fill = Math.max(0, fill - 0.01) }
      patch = new Array<boolean>(patchSize * patchSize)
      for (let index = 0; index < patch.length; index++) patch[index] = this.random.Float() < fill
      const passable = patch.map(value => !value)
      const distances = distanceMap(patchSize, patchSize, tenguPatch, passable)
      const heroDistance = distances[heroPatch] ?? UNREACHABLE
      const lower = Math.ceil(7 * fill)
      const upper = Math.ceil(4 + 4 * fill)
      if (heroDistance >= lower && heroDistance <= upper) break
    } while (tries < 10000)
    const components = map.components as Mutable<ComponentState>[]
    let component = components.find(entry => entry.typeId === 'engine:traps')
    if (!component) {
      component = { typeId: 'engine:traps', version: 1, data: { traps: [] } } as unknown as Mutable<ComponentState>
      components.push(component)
    }
    if (!Array.isArray(component.data.traps)) component.data.traps = []
    const traps = component.data.traps as Mutable<JsonObject>[]
    const occupied = new Set([this.w.hero.pos, ...this.w.mobs.filter(mob => mob.active).map(mob => mob.pos)])
    let count = 0
    for (let index = 0; index < patch.length; index++) {
      if (!patch[index]) continue
      const x = index % patchSize + left
      const y = Math.floor(index / patchSize) + top
      const cell = x + y * map.width
      if (!map.passable[cell] || occupied.has(cell)) continue
      if ((map.hazards ?? []).some(hazard => (hazard.kind === 'storm-cloud' || hazard.kind === 'regrowth') && hazard.cells.includes(cell))) continue
      if ((map.plants ?? []).some(plant => plant.pos === cell)) continue
      this.setTerrain(cell, Terrain.SECRET_TRAP)
      traps.push({ typeId: 'trap:tengu-dart', cell, visible: false, active: true, disarmedByActivation: true })
      count++
    }
    this.emit('terrain', this.w.hero, null, { action: 'tengu-traps', count, fill: Math.fround(fill) }, this.w.hero.pos, tengu.pos)
  }

export function seedPylonEnergyImpl(this: Engine, pylon: MobState): void {
    const map = this.map()
    const cells: number[] = []
    for (let cell = (CAVES_MAIN_ARENA.top - 1) * map.width; cell < map.terrain.length; cell++) {
      if (map.terrain[cell] === Terrain.INACTIVE_TRAP || map.terrain[cell] === Terrain.WATER || map.terrain[cell] === Terrain.CUSTOM_DECO) cells.push(cell)
    }
    for (let cell = 0; cell < map.terrain.length; cell++) if (map.water[cell]) cells.push(cell)
    this.setPylonEnergy(cells, pylon.id)
    this.emit('buff', pylon, this.w.hero, { action: 'pylon-energy', cells: cells.length }, pylon.pos, this.w.hero.pos)
  }

export function transfusionStaffOnHitImpl(this: Engine, staff: ItemState, defender: CharState, procMultiplier: number): void {
    if (!this.hasBuff(defender, 'buff:charm')) return
    const charm = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:charm' && actor.components[0]?.data.targetId === defender.id)
    if (!charm || Number(charm.components[0]!.data.charmerId) !== this.w.hero.id) return
    const level = this.wandCastLevel(staff, staff.charges ?? 0)
    const shield = Math.round(Math.fround(2 * (5 + level) * procMultiplier))
    this.setTransfusionFreeCharge(staff as Mutable<ItemState>, true)
    this.applyBarrier(this.w.hero, shield)
    // `WandOfTransfusion`: `burst(Speck.factory(HEALING), 2 + buffedLvl()/2)` on the
    // char it heals; the renderer turns the count into white specks.
    this.emit('buff', this.w.hero, defender, {
      action: 'transfusion-charged', shielding: shield, itemId: staff.id, count: 2 + Math.floor(level / 2),
    }, this.w.hero.pos, defender.pos)
  }

export function wardingStaffOnHitImpl(this: Engine, staff: ItemState, procMultiplier: number): void {
    const level = Math.max(0, staff.level)
    const procChance = Math.fround(Math.fround((level + 1) / (level + 5)) * procMultiplier)
    if (this.random.Float() >= procChance) return
    const powerMulti = Math.max(1, procChance)
    for (const ward of this.w.mobs) {
      if (!ward.active || ward.hp <= 0 || ward.levelId !== this.w.currentLevelId || ward.typeId !== WARD_MOB_ID) continue
      this.wardHeal(ward, level, powerMulti)
    }
  }

export function yogAddFistImpl(this: Engine, typeId: ContentId): void {
    const map = this.map()
    const yog = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.typeId === 'mob:yog') as Mutable<MobState> | undefined
    if (!yog) return
    const charAt = (cell: number): Mutable<CharState> | undefined => this.w.hero.pos === cell && this.w.hero.active
      ? this.w.hero
      : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell)
    const target = HALLS_FIST_CELL
    const candidates = [target, target - 1, target + 1, target]
    let cell = target
    for (const candidate of candidates) {
      if (candidate < 0 || candidate >= map.passable.length || !map.passable[candidate]) continue
      const occupant = charAt(candidate)
      if (!occupant || occupant.typeId === 'mob:sheep') { cell = candidate; break }
    }
    const occupant = charAt(cell)
    if (occupant?.typeId === 'mob:sheep') this.die(occupant)
    if (charAt(cell) && charAt(cell)?.typeId !== 'mob:sheep') return
    const definition = this.dep.definitions.get(typeId)
    if (!definition || definition.status === 'unimplemented') return
    const fist = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, cell, this.random)) as Mutable<MobState>
    fist.ai = 'hunting'
    fist.alignment = 'enemy'
    fist.target = this.w.hero.pos
    fist.yogFistRangedCooldown = 0
    // `GameScene.add(fist, 4f)` -> `Actor.addDelayed`, rounded to a whole turn.
    fist.time = Math.ceil(this.w.scheduler.now + 4)
    this.w.mobs.push(fist)
    map.mobIds.push(fist.id)
    this.w.scheduler.actorOrder.push(fist.id)
    this.ascensionOnMobAdded(fist)
    this.emit('buff', yog, fist, { action: 'yog-summon-fist', typeId }, yog.pos, cell)
  }

export function crystalProcEngineImpl(this: Engine, defender: CharState, strikeDamage: number): void { crystalProcImpl(this as never, defender, strikeDamage) }

export function corruptDefenderEngineImpl(this: Engine, defender: Mutable<MobState>): Mutable<MobState> | null {
  return corruptDefenderImpl({
    random: this.random,
    w: this.w,
    definitions: this.dep.definitions as never,
    emit: (kind, actor, target, data, from, to) => this.emit(kind as never, actor as never, target as never, data as never, from, to),
    damage: (target, amount, source, physical, options) => this.damage(target, amount, source, physical, options),
    die: target => this.die(target),
    stats: () => this.stats(),
    enchantPowerMultiplier: () => 1,
    map: () => this.map(),
    charProperties: (target: CharState) => this.charProperties(target),
    hasBuff: (target, typeId) => this.hasBuff(target, typeId),
    addBuff: (target, kind, left) => this.addBuff(target, kind, left),
    scalingDepth: () => this.artifactScalingDepth(),
    plantAtCell: cell => this.plantAtCell(cell),
    setTerrain: (cell, terrain) => this.setTerrain(cell, terrain as never),
    refreshVision: () => this.refreshVision(),
    actionDelay: (actor, action, world) => this.dep.actionDelay(actor, action, world),
    createMob: (typeId, id, map, cell, random) => this.dep.createMob(typeId as never, id, map, cell, random as never),
    grantAllyLoot: (mob, wasEnemy) => this.grantAllyLoot(mob, wasEnemy),
  }, defender)
}

export function bloomingProcEngineImpl(this: Engine, attacker: CharState, defender: CharState): void { bloomingProcImpl(this as never, attacker, defender) }

export function vampiricProcEngineImpl(this: Engine, attacker: CharState, defender: CharState, damage: number, multiplier: number): void { vampiricProcImpl(this as never, attacker, defender, damage, multiplier) }

export function applyKineticAfterDamageEngineImpl(this: Engine, attacker: CharState, defender: CharState, bonusUsed: number, hpBefore: number, strikeDamage: number): void { applyKineticAfterDamageImpl(this as never, attacker, defender, bonusUsed, hpBefore, strikeDamage) }

export function kineticStoredBonusEngineImpl(this: Engine, attacker: CharState): number { return kineticStoredBonusImpl(this as never, attacker) }

export function isMagicDamageSourceImpl(this: Engine, source: CharState | null, effect?: string): boolean {
    if (source?.typeId === 'mob:crystal-wisp') return effect === 'effect:crystal-wisp-light-beam'
    if (!source) return false
    if (source.kind === 'hero') return this.wandZapContext
    return MAGIC_DAMAGE_MOB_TYPE_IDS.has(source.typeId)
  }
