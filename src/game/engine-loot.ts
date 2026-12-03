/**
 * Death, mob loot and bones/badges — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { type Mutable, type CharState, type HeroState, type MobState, type ContentId, type MapState, type ItemState, type ComponentState, type WorldState, SHAKE_GEOMANCER_DASH } from './contracts'
import { randomMobLootUsingDefaults } from './mob-loot'
import { CHALLENGE_BITS } from './challenges'
import { ROSE_GHOST_TYPE_ID } from './artifact-spellbook-rose'
import { neighbours9, trueDistance, neighbours8 } from './grid'
import { HALLS_EXIT_CELL, CITY_THRONE_CELL } from './engine-geometry'
import { Terrain } from './terrain'
import { processAscensionKill, ascensionKillExperienceFor } from './engine-ascension'
import { experienceForLevel } from './combat'
import { requireRule } from './validation'
import { isElementalMobType } from './elemental'
import { type MobDefinition, type ItemDefinition, weaponEffectiveLevel } from './content'
import { GHOST_QUEST_ENEMY_COMPONENT } from './engine-constants'
import { applyLuckProc as applyLuckProcImpl, dropLuckProcLoot as dropLuckProcLootImpl, genWealthConsumableDrop, type WealthLootContext, type WealthEquipmentDrop, genWealthEquipmentDrop, randomSupportedWeaponEnchantment as randomSupportedWeaponEnchantmentImpl, dropSimpleMobLoot as dropSimpleMobLootImpl, mobLootDropBonus as mobLootDropBonusImpl, limitedDropCount, incrementLimitedDrop, dropGuaranteedArmorLoot as dropGuaranteedArmorLootImpl, dropGuaranteedGooBlobLoot as dropGuaranteedGooBlobLootImpl, dropGnollExileLoot as dropGnollExileLootImpl } from './wealth-loot'
import { Engine } from './engine'
import { GENERATOR_CATEGORIES } from './item-generator'
import { attachEquipmentAffix, rollEquipmentRandom, type EquipmentAffixRoll, type EquipmentFactoryFamily } from './item-generator-equipment'
import { TRINKET_IDS } from './trinkets'
import { ITEM_IDS } from './content-ids'
import { type BonesBelongings, type BonesItemLike, type BonesLootDescriptor, bonesLeaveRecord, REMAINS_ITEM_BY_HERO_CLASS } from './bones'
import { resolveBonesDescriptors } from './engine-save'
import { deathCauseBadge, earnedRunBadges, isTakingTheMickKill, type BadgeId as RunBadgeId, readRunBadges, runBadgeComponent, RUN_BADGES_COMPONENT } from './badge-triggers'
import { collectBadgeFacts } from './statistics'
import { vaultBossDeathImpl } from './engine-vault'
import { SACRIFICIAL_MARKED_BUFF_TYPE } from './sacrificial-fire'
import { ankhBlessed, chooseCarriedAnkh } from './ankh'
import { isStatueMob } from './armored-statue'
import { spawnPinCushionStack } from './engine-pin-cushion'
import { isBruteType } from './brute-rage'
import { arcanaMultiplier, ringBuffedBonus } from './arcana'
import { equippedRingBuffedBonus } from './ring-bonus'

export function dieImpl(this: Engine, target: Mutable<CharState>, options: { readonly suppressDrops?: boolean; readonly skipBestiary?: boolean; readonly cause?: 'chasm' } = {}): void {
    // `PrismaticImage.die`: a destroyed image stays paralysed for five ticks
    // (`deathTimer = 5`) before `destroy()`, so its actor is not removed here.
    if (target.kind === 'mob' && target.typeId === 'mob:prismatic-image'
      && (options.cause !== 'chasm')
      && (target as Mutable<MobState>).prismaticDeathTimer === undefined && target.hp <= 0) {
      ;(target as Mutable<MobState>).prismaticDeathTimer = 5
      target.active = true
      this.emit('buff', target, null, { action: 'prismatic-image-death-timer', turns: 5 }, target.pos, target.pos)
      return
    }
    // `Brute.die(Chasm.class)` sets `hasRaged = true`: a chasm kill never
    // triggers the rage shield.
    if (target.kind === 'mob' && options.cause === 'chasm' && isBruteType(target.typeId)) {
      ;(target as Mutable<MobState>).hasRaged = true
    }
    const deathFloor = this.w.levels.find(level => level.id === target.levelId)
    if (target.typeId === 'mob:demon-spawner' && (target as unknown as MobState).demonSpawnerSpawnRecorded) {
      this.stats().spawnersAlive = Math.max(0, Number(this.stats().spawnersAlive ?? 0) - 1)
      ;(target as Mutable<MobState>).demonSpawnerSpawnRecorded = false
      // `DemonSpawner.die` removes the landmark in the same `spawnRecorded` branch.
      if (deathFloor) this.unnoteLandmark('DEMON_SPAWNER', deathFloor.depth)
      this.emit('log', target, null, { action: 'demon-spawner-destroyed', messageKey: 'actors.mobs.demonspawner.on_death' })
    }
    // `Statue.destroy` removes STATUE while its `landmark()` is non-null.
    if (target.kind === 'mob' && deathFloor && isStatueMob(target.typeId)) this.unnoteLandmark('STATUE', deathFloor.depth)
    if (target.typeId === 'mob:eye' || target.typeId === 'mob:yog-eye' || target.typeId === 'mob:crystal-wisp' || isElementalMobType(target.typeId)) target.flying = false
    const sacrificialMarked = this.hasBuff(target, SACRIFICIAL_MARKED_BUFF_TYPE)
    // `Hero.die` opens `WndResurrect` before `super.die`, so an unblessed ankh
    // leaves the hero and their survival buffs attached while the choice is open.
    // Deactivating them here would make the post-damage survival read fail.
    const pendingAnkh = target.kind === 'hero' ? chooseCarriedAnkh(this.w.items, this.w.hero.id) : null
    const pendingUnblessedAnkh = pendingAnkh !== null && !ankhBlessed(pendingAnkh)
    if (!pendingUnblessedAnkh) {
      target.active = false
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== target.id && !target.buffIds.includes(id))
      for (const buff of this.w.actors.filter(a => target.buffIds.includes(a.id))) buff.active = false
    }
    // `LifeLink.detach`: when the linked character dies, the partner's link
    // whose `object` points at it detaches recursively. Timed expiry on a live
    // target leaves the partner alone.
    for (const link of this.w.actors) {
      if (!link.active || link.components[0]?.typeId !== 'engine:life-link') continue
      if (Number(link.components[0]?.data.object ?? -1) !== target.id) continue
      link.active = false
      const ownerId = Number(link.components[0]?.data.targetId ?? -1)
      const owner = ownerId === this.w.hero.id ? this.w.hero : this.w.mobs.find(mob => mob.id === ownerId)
      if (owner) owner.buffIds = owner.buffIds.filter(id => id !== link.id)
      this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== link.id)
    }
    // `Char.destroy`: any `SnipersMark` whose `object` is this char detaches, so
    // a dead target can no longer be hit by the special arrow.
    if (target.kind === 'mob' && this.w.hero.snipersMarkTargetId === target.id) {
      const hero = this.w.hero as Mutable<HeroState>
      hero.snipersMarkTargetId = undefined
      hero.snipersMarkBonus = undefined
      hero.snipersMarkUntil = undefined
      this.emit('buff', hero, target, { action: 'snipers-mark-lost' }, hero.pos, target.pos)
    }
    if (target.kind === 'mob' && target.typeId === ROSE_GHOST_TYPE_ID && (target as Mutable<MobState>).lifetime === undefined) this.onRoseGhostDeath(target as Mutable<MobState>)
    this.emit('death', target, null, {
      ...(target.kind === 'mob' ? { typeId: target.typeId } : {}),
      ...(options.skipBestiary === true ? { skipBestiary: true } : {}),
    }, target.pos, target.pos)
    if (target.kind === 'mob' && target.typeId === 'mob:vault-boss-elemental') vaultBossDeathImpl.call(this, target as Mutable<MobState>)
    // `ArmoredStatue.die` drops its armor (after `identify(false)`) before
    // `Statue.die` drops the weapon. A killed-by-Corruption statue keeps the
    // gear: `Corrupting.CorruptingTracker.detach` duplicates it silently.
    const corruptingTracker = target.kind === 'mob' && (target as unknown as MobState).corruptingTracker === true
    if (target.kind === 'mob' && !corruptingTracker && target.typeId === 'mob:armored-statue' && (target as unknown as MobState).statueArmor) {
      const armorSpec = (target as unknown as MobState).statueArmor!
      this.spawnItem(armorSpec.typeId, target.pos, 1, item => {
        item.level = armorSpec.level
        item.cursed = armorSpec.cursed
        // `Item.identify(false)`: levelKnown/cursedKnown become true.
        item.levelKnown = true
        item.cursedKnown = true
        const component = item.components.find(entry => entry.typeId === 'content:armor')
        if (component) (component.data as Mutable<Record<string, unknown>>).glyph = armorSpec.glyph ?? null
      })
    }
    if (target.kind === 'mob' && !corruptingTracker && isStatueMob(target.typeId) && (target as unknown as MobState).statueWeapon) {
      const spec = (target as unknown as MobState).statueWeapon!
      this.spawnItem(spec.typeId, target.pos, 1, item => {
        item.level = spec.level
        if (spec.enchantment) {
          const component = item.components.find(entry => entry.typeId === 'content:weapon')
          if (component) (component.data as Mutable<Record<string, unknown>>).enchantment = spec.enchantment
        }
      })
    }
    // `ChampionEnemy.Blazing.detach`: fire on every non-solid, non-water
    // neighbour, except when a flying mob dies over a pit.
    if (target.kind === 'mob' && (target as unknown as MobState).championType === 'blazing'
      && (target.flying || !this.map().pit[target.pos])) {
      const width = this.map().width
      const seeds: { cell: number; intensity: number }[] = []
      for (const offset of neighbours9(width)) {
        const cell = target.pos + offset
        if (cell < 0 || cell >= this.map().solid.length) continue
        if (this.map().solid[cell] || this.map().water[cell]) continue
        seeds.push({ cell, intensity: 2 })
      }
      if (seeds.length > 0) this.igniteFire(seeds)
    }
    if (target.typeId === 'mob:yog') {
      const weapon = this.w.items.find(item => item.id === this.w.hero.equipment.weapon)
      if (isTakingTheMickKill((target as unknown as MobState).lastDamageByHero === true, weapon?.typeId, weapon ? weaponEffectiveLevel(weapon) : 0)) {
        this.unlockRunBadges(['badge:taking-the-mick'])
      }
      // `YogDzewa.die`: the depth-25 challenge badge needs STRONGER_BOSSES and
      // **all four** Halls spawners alive.
      if (!this.hasChallenge(CHALLENGE_BITS.STRONGER_BOSSES) || (this.stats().spawnersAlive ?? 0) !== 4) {
        const stats = this.stats() as { bossChallengeFailed?: Record<string, boolean> }
        stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '25': true }
      }
      // `YogDzewa.die`: kill every minion, restore view distance, unseal the
      // arena and reveal the depth-26 transition. The ending itself is the
      // Amulet floor; the engine awards victory when the hero finishes it.
      for (const minion of this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === target.levelId && (this.isYogFist(entry.typeId) || entry.summonerId === target.id))) this.die(minion as Mutable<CharState>, { skipBestiary: true })
      this.unsealBossArena()
      this.refreshVision()
      this.emit('level', target, null, { action: 'boss-slain-unsealed' }, target.pos, HALLS_EXIT_CELL)
      this.emit('level', target, null, { action: 'yog-defeated' }, target.pos, HALLS_EXIT_CELL)
    }
    if (target.kind === 'hero') {
      // `Hero.die` iterates `belongings.getAllItems(Ankh.class)` and keeps the
      // first one, replacing it with any blessed ankh.
      const ankh = chooseCarriedAnkh(this.w.items, this.w.hero.id)
      if (ankh && ankhBlessed(ankh)) {
        this.w.items = this.w.items.filter(item => item.id !== ankh.id)
        this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== ankh.id)
        this.stats().ankhsUsed = (this.stats().ankhsUsed ?? 0) + 1
        for (const id of Object.values(this.w.hero.equipment)) if (id === ankh.id) this.w.hero.equipment.ring = null
        for (const buff of this.w.actors.filter(actor => actor.active && this.w.hero.buffIds.includes(actor.id))) {
          const typeId = buff.typeId
          if (typeId === 'buff:poison' || typeId === 'buff:bleeding' || typeId === 'buff:burning') buff.active = false
        }
        this.w.hero.buffIds = this.w.hero.buffIds.filter(id => !this.w.actors.some(actor => actor.id === id && !actor.active && ['buff:poison', 'buff:bleeding', 'buff:burning'].includes(actor.typeId)))
        this.w.hero.active = true
        this.w.hero.hp = Math.max(1, Math.ceil(this.w.hero.ht / 4))
        this.w.scheduler.actorOrder = [this.w.hero.id, ...this.w.scheduler.actorOrder.filter(id => id !== this.w.hero.id)]
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('item', this.w.hero, null, { action: 'ankh-revive', itemId: ankh.id, typeId: ankh.typeId, hp: this.w.hero.hp })
        return
      }
      if (ankh) {
        // Unblessed ankh: upstream creates `WndResurrect` and returns before
        // `super.die`, so the run is not ended while the dialog is open. The
        // hero stays at HP 0 until the player confirms.
        this.beginAnkhResurrect(ankh as Mutable<ItemState>)
        return
      }
      if (sacrificialMarked) this.triggerSacrificialFire(target as Mutable<CharState>)
      this.recordHeroDeathCause()
      this.recordBonesLeave()
      this.w.phase = { kind: 'ended', reason: 'hero-dead' }; return
    }
    const mob = target as Mutable<MobState>
    if (mob.typeId === 'mob:gnoll-geomancer') {
      for (const map of this.w.levels) { const quest = this.readBlacksmithQuestState(map); if (quest) this.writeBlacksmithQuestState(map, { ...quest, bossBeaten: true }) }
      for (let cell = 0; cell < this.map().terrain.length; cell++) if (this.map().terrain[cell] === Terrain.MINE_BOULDER && trueDistance(this.map().width, cell, mob.pos) <= 6) this.setTerrain(cell, Terrain.EMPTY_DECO)
      this.emit('level', mob, null, { action: 'gnoll-geomancer-defeated', questBossBeaten: true, shake: SHAKE_GEOMANCER_DASH })
    }
    if (mob.typeId === 'mob:gnoll-sapper') this.gnollSapperLosePartner(mob)
    if (mob.typeId === 'mob:pylon' && mob.pylonActive) {
      const remainingPylons = this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.typeId === 'mob:pylon').length
      mob.pylonActive = false
      const dm = this.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.typeId === 'mob:dm300') as Mutable<MobState> | undefined
      if (dm) {
        // `CavesBossLevel.eliminatePylon` calls loseSupercharge for every
        // pylon death; the last activated pylon ends the current phase.
        dm.dm300Supercharged = false
        dm.dm300Cooldown = 2
        const total = 2
        if ((dm.dm300Phase ?? 0) < total) this.emit('buff', dm, this.w.hero, { action: 'dm300-charge-lost' }, dm.pos, dm.pos)
        else this.emit('buff', dm, this.w.hero, { action: 'dm300-vulnerable' }, dm.pos, dm.pos)
      }
      // `eliminatePylon` clears PylonEnergy while more than two pylons remain
      // (normal difficulty); after the second phase the field stays live.
      if (remainingPylons > 2) this.clearPylonEnergy()
    }
    // `DwarfKing.KingDamager.detach`: a phase-2 subject strips HT/12 shield
    // from its king. In phase 3 the same damage is deferred like any other hit.
    if (mob.summonerId !== undefined && mob.summonerId !== null) {
      const king = this.w.mobs.find(entry => entry.id === mob.summonerId && entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.typeId === 'mob:dwarf-king') as Mutable<MobState> | undefined
      if (king) {
        if (mob.dwarfKingDamager) this.dwarfKingKingDamagerHit(king)
        if ((king.dwarfLifelinkIds ?? []).includes(mob.id)) king.dwarfLifelinkIds = (king.dwarfLifelinkIds ?? []).filter(id => id !== mob.id)
        if ((king.dwarfLifelinkExpiries ?? []).some(entry => entry.id === mob.id)) king.dwarfLifelinkExpiries = (king.dwarfLifelinkExpiries ?? []).filter(entry => entry.id !== mob.id)
      }
    }
    if (this.isYogFist(mob.typeId)) {
      if (mob.typeId === 'mob:yog-fist-bright') this.addBuff(this.w.hero, 'blindness', 30)
      if (mob.typeId === 'mob:yog-fist-dark') {
        const light = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:light' && actor.components[0]?.data.targetId === this.w.hero.id)
        if (light) light.active = false
      }
      const yog = this.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.typeId === 'mob:yog') as Mutable<MobState> | undefined
      if (yog) this.yogProcessFistDeath(yog)
    }
    if (mob.typeId === 'mob:tengu' || mob.typeId === 'mob:dm300' || mob.typeId === 'mob:dwarf-king') this.unsealBossArena()
    const stats = this.stats()
    // `Mob.destroy` counts only ENEMY deaths; allied/neutral actors (corrupted
    // allies, sheep, NPCs) never reach the kill statistics.
    const killedEnemy = mob.alignment === 'enemy'
    if (killedEnemy) stats.monstersSlain++
    if (killedEnemy) (stats as { qualifiedForNoKilling?: boolean }).qualifiedForNoKilling = false
    if (killedEnemy && (mob.hazardAssistUntil ?? -1) > this.w.scheduler.now) {
      stats.hazardAssistedKills = (stats.hazardAssistedKills ?? 0) + 1
    }
    if (killedEnemy && mob.typeId === 'mob:piranha') stats.piranhasKilled = (stats.piranhasKilled ?? 0) + 1
    if (killedEnemy && ['mob:goo', 'mob:tengu', 'mob:dm300', 'mob:dwarf-king', 'mob:yog'].includes(mob.typeId)) {
      stats.bossesSlain++
      // `Statistics.bossScores[...]`: each boss's `die()` adds its flat award.
      // Yog-Dzewa scales with the spawners left alive (harder fight, more score).
      const bossSlot = ({ 'mob:goo': 0, 'mob:tengu': 1, 'mob:dm300': 2, 'mob:dwarf-king': 3, 'mob:yog': 4 } as const)[mob.typeId as 'mob:goo' | 'mob:tengu' | 'mob:dm300' | 'mob:dwarf-king' | 'mob:yog']
      const flatAward = ({ 'mob:goo': 1_000, 'mob:tengu': 2_000, 'mob:dm300': 3_000, 'mob:dwarf-king': 4_000 } as const)[mob.typeId as 'mob:goo' | 'mob:tengu' | 'mob:dm300' | 'mob:dwarf-king']
      const award = mob.typeId === 'mob:yog' ? 5_000 + 1_250 * (stats.spawnersAlive ?? 0) : flatAward
      this.addBossScore(bossSlot, award)
      // `Badges.validateBossSlain` remains clause (armed by boss-floor remains).
      if ((stats.qualifiedForBossRemainsBadge ?? false) && this.heroCarriesRemains()) stats.bossRemainsBadgeEarned = true
    }
    if (mob.typeId === 'mob:necromancer' || mob.typeId === 'mob:spectral-necromancer') {
      for (const minion of this.w.mobs.filter(entry => entry.active && entry.summonerId === mob.id)) this.die(minion as Mutable<CharState>, { skipBestiary: true })
    }
    // `Mob.die` calls `rollToDropLoot()` for enemies before `super.die`;
    // special `die`-only extras (quest items, RotHeart's chain) run below.
    if (options.suppressDrops !== true) this.rollToDropLoot(mob)
    // `Elemental.NewbornFireElemental.die`: the quest Embers drop at its cell.
    if (mob.typeId === 'mob:newborn-fire-elemental' && options.suppressDrops !== true) {
      this.spawnItem('item:embers', mob.pos, 1)
      this.addQuestScore(1, 2000)
    }
    // `RotHeart.die` drops Rotberry.Seed; `RotHeart.destroy` (reached through
    // Char.die -> destroy or the Burning branch) kills every RotLasher.
    if (mob.typeId === 'mob:rot-heart') {
      if (options.suppressDrops !== true) { this.spawnItem('item:rotberry-seed', mob.pos, 1); this.addQuestScore(1, 2000) }
      for (const lasher of this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.typeId === 'mob:rot-lasher')) {
        // `Char.destroy` sets HP = 0 before removing the actor.
        lasher.hp = 0
        this.die(lasher as Mutable<CharState>, { skipBestiary: true })
      }
    }
    if (mob.typeId === 'mob:dwarf-king') {
      for (const minion of this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === mob.levelId && entry.summonerId === mob.id)) this.die(minion as Mutable<CharState>, { skipBestiary: true })
      // `DwarfKing.die`: items on the throne move one row down, then the crown
      // drops at the throne row (or at the king's cell if it left the throne).
      const map = this.map() as Mutable<MapState>
      const throne = CITY_THRONE_CELL
      const destination = throne + map.width
      const throneHeap = map.heaps.find(entry => entry.cell === throne)
      if (throneHeap && throneHeap.itemIds.length > 0) {
        let target = map.heaps.find(entry => entry.cell === destination)
        if (!target) {
          target = { cell: destination, type: 'heap', seen: false, itemIds: [], components: [] }
          map.heaps.push(target)
        }
        for (const id of throneHeap.itemIds) {
          ;(target.itemIds as string[]).push(id)
          const item = this.w.items.find(entry => entry.id === id)
          if (item) (item as Mutable<ItemState>).location = { kind: 'heap', levelId: map.id, cell: destination }
        }
        ;(throneHeap.itemIds as string[]).length = 0
        map.heaps = map.heaps.filter(entry => entry.itemIds.length > 0)
      }
      const crownCell = mob.pos === throne ? destination : mob.pos
      this.spawnItem('item:kings-crown', crownCell, 1)
      // `DwarfKing.die`: after the subjects die, the beacon upgrade and the
      // crown drop, the hero's Degrade debuff is detached.
      if (this.hasBuff(this.w.hero, 'buff:degrade')) this.removeBuffType(this.w.hero, 'buff:degrade')
    }
    if (mob.typeId === 'mob:tengu' && !this.w.hero.subclass) this.spawnItem('item:tengus-mask', mob.pos, 1)
    if (mob.typeId === 'mob:dm300') {
      // `DM300.die`: Random.chances({0,0,6,3,1}) = 60% 2, 30% 3, 10% 4
      // MetalShards, each on a random passable neighbour of the death cell.
      const roll = this.random.Float()
      const shards = roll < 0.6 ? 2 : roll < 0.9 ? 3 : 4
      const map = this.map()
      for (let index = 0; index < shards; index++) {
        let cell = mob.pos
        for (let tries = 0; tries < 100; tries++) {
          const candidate = mob.pos + neighbours8(map.width)[this.random.Int(8)]!
          if (map.passable[candidate]) { cell = candidate; break }
        }
        this.spawnItem('item:metal-shard', cell, 1)
      }
    }
    if (mob.typeId === 'mob:dm201' && this.w.hero.level <= mob.maxLevel + 2) this.spawnItem('item:metal-shard', mob.pos, 1)
    // Mob.destroy: AscensionChallenge.processEnemyKill runs before the XP grant.
    // Under the challenge a zero base EXP (hero above maxLvl) is replaced with
    // round(10 * spawningWeight()) until Hero.MAX_LEVEL.
    if (killedEnemy && this.w.hero.active && this.w.hero.hp > 0) processAscensionKill(this.ascensionContext(), mob.id)
    const grantedExperience = killedEnemy ? ascensionKillExperienceFor(this.ascensionContext(), mob.id) : 0
    if (grantedExperience > 0) {
      // `Hero.earnExp`: on-gain artifact hooks run before the level-up loop.
      this.chargeHornOnExperience(grantedExperience)
      this.gainItemIdentificationOnExp(grantedExperience / experienceForLevel(this.w.hero.level))
      this.w.hero.experience += grantedExperience
      while (this.w.hero.experience >= experienceForLevel(this.w.hero.level)) {
        requireRule(this.w.hero.level < 30, 'unimplemented', 'Level-cap Bless is not implemented')
        this.w.hero.experience -= experienceForLevel(this.w.hero.level); this.heroLevelUp()
        this.emit('log', this.w.hero, null, { action: 'level-up', level: this.w.hero.level })
      }
    }
    const skeletonSpecial = (this.dep.definitions.get(mob.typeId) as MobDefinition | undefined)?.special
    if (skeletonSpecial?.kind === 'skeleton-bone-explosion') {
      const width = this.map().width
      for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
        const cell = mob.pos + offset
        if (cell < 0 || cell >= this.map().passable.length) continue
        const target = this.w.hero.pos === cell && this.w.hero.active ? this.w.hero : this.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.pos === cell)
        if (!target) continue
        this.damage(target, this.random.IntRange(skeletonSpecial.minDamage, skeletonSpecial.maxDamage + 1), mob)
      }
    }
    if ((mob.typeId === 'mob:mimic' || mob.typeId === 'mob:golden-mimic' || mob.typeId === 'mob:ebony-mimic' || mob.typeId === 'mob:crystal-mimic')) {
      const carried = mob.mimicItem
      if (carried) {
        this.spawnItem(carried.typeId, mob.pos, carried.quantity, item => {
          if (carried.level !== undefined) item.level = carried.level
          if (carried.cursed !== undefined) item.cursed = carried.cursed
        })
      } else {
        const prizes = ['item:worn-shortsword', 'item:cloth-armor', 'item:potion-of-healing'] as const
        this.spawnItem(prizes[this.random.Int(prizes.length)]!, mob.pos, 1)
      }
    }
    if (mob.goo) {
      this.map().locked = false
      this.spawnItem('item:worn-key', mob.pos, 1)
      const count = this.random.chances([0, 0, 6, 3, 1])
      const width = this.map().width
      const offsets = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]
      requireRule(offsets.some(o => this.map().passable[mob.pos + o]), 'unimplemented', 'Goo drop has no passable neighbor')
      for (let i = 0; i < count; i++) {
        let cell: number
        do { cell = mob.pos + offsets[this.random.Int(8)]! } while (!this.map().passable[cell])
        this.spawnItem('item:goo-blob', cell, 1)
      }
      this.emit('level', mob, null, { action: 'boss-slain-unsealed' })
    }
    const ghostEnemy = mob.components.find(component => component.typeId === GHOST_QUEST_ENEMY_COMPONENT)
    if (ghostEnemy) this.processGhostQuestKill(mob, ghostEnemy)
    // `Char.onRemove` detaches every buff, which runs `PinCushion.detach` and
    // drops each stuck missile at `target.pos`. `Mob.die` calls
    // `rollToDropLoot` before `super.die`, so these land after the ordinary
    // loot. This is not gated by `suppressDrops`: a `destroy()` death still
    // detaches buffs upstream.
    const cushion = mob.pinCushion
    if (cushion && cushion.items.length > 0) {
      if (mob.levelId === this.w.currentLevelId) {
        for (const entry of cushion.items) spawnPinCushionStack(this, entry, mob.pos)
      }
      this.emit('item', mob, null, {
        action: 'pin-cushion-drop', cell: mob.pos, stacks: cushion.items.length,
        count: cushion.items.reduce((sum, entry) => sum + entry.quantity, 0),
      }, mob.pos, mob.pos)
      // `delete` keeps the save envelope free of present-but-undefined keys.
      delete (mob as Mutable<MobState>).pinCushion
    }
    // `SacrificialFire.Marked.detach` offers a dead target to the fire. Upstream
    // waits for the 2-turn mark to expire; the Web resolves it at death (after
    // the mob's own loot) so the consumed volume/reward is never lost.
    if (sacrificialMarked) this.triggerSacrificialFire(target as Mutable<CharState>)
  }

/**
 * `GnollTrickster.createLoot`: half a missile stack, level 0, curse enchant
 * removed while a normal enchant is kept, then `identify(false)`.
 */
function dropGnollTricksterLoot(this: Engine, mob: Mutable<MobState>): void {
  const depth = mob.levelId ? this.w.levels.find(level => level.id === mob.levelId)?.depth ?? 1 : 1
  const draw = randomMobLootUsingDefaults(this.random, 'MISSILE', depth)
  const roll = rollEquipmentRandom(draw.upstreamClass, this.random, { parchmentScrapLevel: this.wealthLootContext().trinketLevel(TRINKET_IDS.parchmentScrap) })
  const affix = roll.affix?.curse ? null : roll.affix
  this.spawnItem(roll.contentId, mob.pos, Math.max(1, Math.ceil(roll.quantity / 2)), item => {
    item.level = 0
    item.cursed = false
    item.cursedKnown = false
    item.identified = false
    if (affix) item.components = [...attachEquipmentAffix(item, affix, roll.family).components] as typeof item.components
  })
}

/**
 * `Mob.rollToDropLoot` for ally conversions (`AllyBuff.affectAndLoot`).
 * Base/special `createLoot` first, then Ring of Wealth and Lucky, before the
 * `die`-only extras such as Imp tokens and quest drops. Callers run this while
 * the target still has enemy alignment, as `dropSimpleMobLoot` requires.
 */
export function rollToDropLootImpl(this: Engine, mob: Mutable<MobState>): void {
  if (mob.alignment !== 'enemy') return
  // Subclass overrides run before `Mob.rollToDropLoot`'s level gate:
  // `Thief.rollToDropLoot` drops the stolen item, and
  // `Golem`/`Monk.rollToDropLoot` run `Imp.Quest.oldProcess`.
  if (mob.carriedItemId) this.dropThiefItem(mob)
  this.dropImpQuestToken(mob, false)
  // The level gate and StolenTracker only guard `Mob.createLoot`; Ring of
  // Wealth/Lucky bonus drops below still run for high-level or stolen mobs.
  const directLoot = this.w.hero.level <= mob.maxLevel + 2 && mob.stolenItem !== true
  if (directLoot) {
    // `GnollTrickster.lootChance` is 1; the Float is still consumed before
    // `createLoot`, exactly as `Mob.rollToDropLoot` does.
    if (mob.typeId === 'mob:gnoll-trickster' && this.random.Float() < this.mobLootDropBonus()) {
      dropGnollTricksterLoot.call(this, mob)
    }
    this.dropSimpleMobLoot(mob, false)
    this.dropHallsMobLoot(mob, false)
  }
  const properties = (this.dep.definitions.get(mob.typeId) as { properties?: readonly string[] } | undefined)?.properties ?? []
  const rolls = properties.includes('BOSS') ? 15 : properties.includes('MINIBOSS') ? 5 : 1
  this.tryForBonusDrop(mob.pos, rolls)
  if (mob.luckProcLevel !== undefined) this.dropLuckProcLoot(mob, mob.luckProcLevel)

  // `HermitCrab`/`CausticSlime` append their guaranteed drop after the whole
  // base roll (Ring of Wealth and Lucky included), gated on the same level cap.
  if (this.w.hero.level > mob.maxLevel + 2) return
  if (mob.typeId === 'mob:hermit-crab') this.dropGuaranteedArmorLoot(mob)
  else if (mob.typeId === 'mob:caustic-slime') this.dropGuaranteedGooBlobLoot(mob)
  else if (mob.typeId === 'mob:gnoll-exile') this.dropGnollExileLoot(mob)
}

export function dropGuaranteedArmorLootEngineImpl(this: Engine, mob: Mutable<MobState>): void {
  dropGuaranteedArmorLootImpl(this.wealthLootContext(), mob)
}

export function dropGuaranteedGooBlobLootEngineImpl(this: Engine, mob: Mutable<MobState>): void {
  dropGuaranteedGooBlobLootImpl(this.wealthLootContext(), mob)
}

export function dropGnollExileLootEngineImpl(this: Engine, mob: Mutable<MobState>): void {
  dropGnollExileLootImpl(this.wealthLootContext(), mob)
}

/** `Lucky.proc`: mark the defender so its death drops a consumable. */
export function applyLuckProcEngineImpl(this: Engine, defender: CharState, weaponLevel: number, catalyst: number): void {
    applyLuckProcImpl(this.wealthLootContext(), defender, weaponLevel, catalyst)
  }

export function dropLuckProcLootEngineImpl(this: Engine, mob: Mutable<MobState>, level: number): void {
    dropLuckProcLootImpl(this.wealthLootContext(), mob, level)
  }

/** `RingOfWealth.genConsumableDrop`; generation lives in wealth-loot.ts. */
export function genConsumableDropImpl(this: Engine, level: number, origin: number): { typeId: ContentId; quantity: number } | null {
    return genWealthConsumableDrop(this.wealthLootContext(), level, origin)
  }

export function wealthLootContextImpl(this: Engine): WealthLootContext {
    return {
      random: this.random,
      w: this.w,
      definitions: this.dep.definitions as unknown as ReadonlyMap<string, { category?: string; status?: string; ring?: { readonly effect?: string } }>,
      map: () => this.map(),
      spawnItem: (typeId, cell, quantity, mutate) => this.spawnItem(typeId, cell, quantity, mutate),
      emit: (kind, actor, target, data, from, to) => { this.emit(kind as never, actor as never, target as never, data as never, from, to) },
      trinketLevel: id => this.trinketLevel(id as Parameters<Engine["trinketLevel"]>[0]),
      spiritRingLevel: effect => this.spiritRingLevel(effect),
    }
  }

/** `Ring.getBuffedBonus(hero, Wealth.class)`, including cursed/enhanced/SpiritForm. */
export function wealthBonusImpl(this: Engine): number {
    return equippedRingBuffedBonus(this.w, 'wealth')
  }

/** Second-ring cap from RingOfWealth.tryForBonusDrop's equipBonus loop. */
export function wealthEquipBonusImpl(this: Engine): number {
    let bonus = 0
    for (const item of this.w.items) {
      if (item.location.kind !== 'equipped' || item.location.ownerId !== this.w.hero.id) continue
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      if (definition?.ring?.effect !== 'wealth') continue
      const level = Math.max(0, item.level)
      if (level > bonus) bonus = level + Math.min(bonus, 2)
      else bonus += Math.min(level, 2)
    }
    return bonus
  }

export function wealthTrackerImpl(this: Engine, create = false): Mutable<ComponentState> | undefined {
    const existing = this.w.systems.find(entry => entry.typeId === 'engine:wealth-tracker') as Mutable<ComponentState> | undefined
    if (existing || !create) return existing
    const created = { typeId: 'engine:wealth-tracker', version: 1, data: {} } as unknown as Mutable<ComponentState>
    ;(this.w as Mutable<WorldState>).systems = [...this.w.systems, created]
    return created
  }

/** RingOfWealth.tryForBonusDrop: counters then consumable/equipment drops. */
export function tryForBonusDropImpl(this: Engine, pos: number, rolls: number): void {
    const bonus = this.wealthBonus()
    if (bonus <= 0) return
    const state = this.wealthTracker(true)!
    const data = state.data as Mutable<Record<string, unknown>>
    if (typeof data.triesToDrop !== 'number' || typeof data.dropsToEquip !== 'number') {
      data.triesToDrop = this.random.NormalIntRange(0, 20)
      data.dropsToEquip = this.random.NormalIntRange(5, 10)
    }
    let tries = Math.trunc(Number(data.triesToDrop))
    let dropsToEquip = Math.trunc(Number(data.dropsToEquip))
    tries -= rolls
    const drops: { typeId: ContentId; quantity: number; minLevel: number; level?: number; cursed?: boolean; affix?: EquipmentAffixRoll | null; family?: EquipmentFactoryFamily }[] = []
    while (tries <= 0) {
      if (dropsToEquip <= 0) {
        const equipLevel = this.wealthEquipBonus() - 1
        const drop = this.genEquipmentDrop(equipLevel, pos)
        if (drop) drops.push({ ...drop, quantity: 1, minLevel: Math.trunc((equipLevel + 1) / 2) })
        dropsToEquip += this.random.NormalIntRange(5, 10)
      } else {
        const drop = this.genConsumableDrop(bonus - 1, pos)
        if (drop) drops.push({ ...drop, minLevel: 0 })
        dropsToEquip -= 1
      }
      tries += this.random.NormalIntRange(0, 20)
    }
    data.triesToDrop = tries
    data.dropsToEquip = dropsToEquip
    for (const drop of drops) {
      this.spawnItem(drop.typeId, pos, drop.quantity, item => {
        const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
        const upgradable = definition?.category === 'weapon' || definition?.category === 'armor'
          || definition?.category === 'ring' || definition?.category === 'wand' || definition?.category === 'artifact'
        if (drop.level !== undefined) (item as Mutable<ItemState>).level = drop.level
        if (upgradable && drop.minLevel > 0) (item as Mutable<ItemState>).level = Math.max(item.level, drop.minLevel)
        if (drop.cursed !== undefined) {
          item.cursed = drop.cursed
          item.cursedKnown = true
        }
        if (drop.affix && drop.family) {
          item.components = [...attachEquipmentAffix(item, drop.affix, drop.family).components] as typeof item.components
        }
      })
    }
    if (drops.length > 0) this.emit('item', null, null, { action: 'wealth-bonus-drop', count: drops.length }, null, pos)
  }

/** RingOfWealth.genEquipmentDrop; generation lives in wealth-loot.ts. */
export function genEquipmentDropImpl(this: Engine, level: number, origin: number): WealthEquipmentDrop | null {
    return genWealthEquipmentDrop(this.wealthLootContext(), level, origin)
  }

/** Enchantment.random for scroll/stone paths (wealth-loot.ts). */
export function randomSupportedWeaponEnchantmentEngineImpl(this: Engine): string {
    return randomSupportedWeaponEnchantmentImpl(this.wealthLootContext())
  }

/** `RingOfArcana.enchantPowerMultiplier` / `Ring.getBuffedBonus`. */
export function enchantPowerMultiplierImpl(this: Engine): number {
    const ringId = this.w.hero.equipment.ring
    const ring = ringId ? this.w.items.find(item => item.id === ringId) : undefined
    const definition = ring ? this.dep.definitions.get(ring.typeId) as ItemDefinition | undefined : undefined
    if (this.hasBuff(this.w.hero, 'buff:magic-immune')) return 1
    const enhanced = (this.w.hero.enhancedRingsUntil ?? 0) > this.w.scheduler.now
    let bonus = ring && definition?.ring?.effect === 'arcana' ? ringBuffedBonus(ring.level, ring.cursed, enhanced) : 0
    // `getBuffedBonus` falls back to the active Spirit Form ring when the
    // equipped ring contributes no buffed levels; it can be the only source.
    if (bonus === 0) {
      const spiritId = this.w.hero.spiritFormItemId
      const spirit = spiritId ? this.w.items.find(item => item.id === spiritId) : undefined
      const spiritDefinition = spirit ? this.dep.definitions.get(spirit.typeId) as ItemDefinition | undefined : undefined
      if ((this.w.hero.spiritFormUntil ?? 0) > this.w.scheduler.now && spiritDefinition?.ring?.effect === 'arcana') {
        bonus = this.spiritRingLevel('arcana') + 1
      }
    }
    return arcanaMultiplier(bonus)
  }

/** Projecting reach bonus: round(enchantPowerMultiplier) when enchanted. */
export function projectingReachBonusImpl(this: Engine): number {
    const weaponId = this.w.hero.equipment.weapon
    const weapon = weaponId ? this.w.items.find(item => item.id === weaponId) : undefined
    const enchantment = weapon?.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment
    return enchantment === 'projecting' ? Math.round(this.enchantPowerMultiplier()) : 0
  }

/** Mob.lootChance rolls; generation lives in wealth-loot.ts. */
export function dropSimpleMobLootEngineImpl(this: Engine, mob: Mutable<MobState>, suppress: boolean): void {
    dropSimpleMobLootImpl(this.wealthLootContext(), mob, suppress)
  }

/** Mob.lootChance drop bonus (wealth ring + shard), computed in wealth-loot.ts. */
export function mobLootDropBonusEngineImpl(this: Engine): number {
    return mobLootDropBonusImpl(this.wealthLootContext())
  }

/** Halls subclass createLoot overrides; category defaults do not consume decks.
 * `Generator.randomUsingDefaults(POTION/SCROLL)` uses the combined default deck
 * and performs no exotic-conversion Float draw. */
function drawDefaultCategory(engine: Engine, category: 'POTION' | 'SCROLL'): ContentId {
  const info = GENERATOR_CATEGORIES[category]
  return info.classes[engine.random.chances(info.defaultProbsTotal!)]!.contentId!
}

export function dropHallsMobLootImpl(this: Engine, mob: MobState, suppress: boolean): void {
    if (suppress || mob.alignment !== 'enemy' || this.w.hero.level > mob.maxLevel + 2) return
    if (mob.typeId === 'mob:demon-spawner') {
      if (this.random.Float() < 1) this.spawnItem('item:potion-of-healing', mob.pos, 1)
    } else if (mob.typeId === 'mob:scorpio' || mob.typeId === 'mob:yog-scorpio') {
      if (this.random.Float() >= Math.fround(Math.fround(0.5) * this.mobLootDropBonus())) return
      const classes = GENERATOR_CATEGORIES.POTION.classes
      let typeId: ContentId
      do { typeId = classes[this.random.Int(classes.length)]!.contentId! }
      while (typeId === ITEM_IDS.potionOfHealing || typeId === ITEM_IDS.potionOfStrength)
      this.spawnItem(typeId, mob.pos, 1)
    } else if (mob.typeId === 'mob:warlock' || mob.typeId === 'mob:dk-warlock') {
      // `Warlock.createLoot`: 0.5 chance, then 1/6 for a healing potion that
      // tapers off over 8 drops; otherwise a POTION rerolled to exclude healing.
      if (this.random.Float() >= Math.fround(Math.fround(0.5) * this.mobLootDropBonus())) return
      const ctx = this.wealthLootContext()
      if (this.random.Int(3) === 0 && this.random.Int(8) > limitedDropCount(ctx, 'warlocks')) {
        incrementLimitedDrop(ctx, 'warlocks')
        this.spawnItem(ITEM_IDS.potionOfHealing, mob.pos, 1)
        return
      }
      let typeId: ContentId
      do { typeId = drawDefaultCategory(this, 'POTION') } while (typeId === ITEM_IDS.potionOfHealing)
      this.spawnItem(typeId, mob.pos, 1)
    } else if (mob.typeId === 'mob:succubus') {
      // `Succubus.createLoot`: 0.33 chance, SCROLL rerolled while identify/upgrade.
      if (this.random.Float() >= Math.fround(Math.fround(0.33) * this.mobLootDropBonus())) return
      // `Succubus.createLoot` uses `Random.oneOf(Scroll.classes)` + `newInstance`,
      // not the weighted default deck and not `Scroll.random()`.
      const classes = GENERATOR_CATEGORIES.SCROLL.classes
      let typeId: ContentId
      do { typeId = classes[this.random.Int(classes.length)]!.contentId! }
      while (typeId === ITEM_IDS.scrollOfIdentify || typeId === ITEM_IDS.scrollOfUpgrade)
      this.spawnItem(typeId, mob.pos, 1)
    } else if (mob.typeId === 'mob:eye' || mob.typeId === 'mob:yog-eye') {
      if (this.random.Float() >= 1) return
      const roll = this.random.Int(4)
      if (roll < 2) {
        const map = this.map()
        const offsets = neighbours8(map.width)
        if (offsets.some(offset => map.passable[mob.pos + offset] || map.solid[mob.pos + offset] === false)) {
          let cell: number
          do { cell = mob.pos + offsets[this.random.Int(8)]! }
          while (map.solid[cell] && !map.passable[cell])
          this.dropPlantItem({ kind: 'dewdrop' }, cell)
        }
        this.dropPlantItem({ kind: 'dewdrop' }, mob.pos)
      } else {
        const info = GENERATOR_CATEGORIES[roll === 2 ? 'SEED' : 'STONE']
        const entry = info.classes[this.random.chances(info.defaultProbs!)]!
        this.spawnItem(entry.contentId!, mob.pos, 1)
      }
    }
  }

/** Snapshot of the hero's belongings in the shape `Bones.pickItem` reads. */
export function bonesBelongingsImpl(this: Engine): BonesBelongings {
    const asItem = (state: ItemState | undefined): BonesItemLike | null => {
      if (!state) return null
      const definition = this.dep.definitions.get(state.typeId) as ItemDefinition | undefined
      if (!definition || definition.kind !== 'item') return null
      return {
        id: state.typeId, level: state.level, bones: definition.bones === true,
        stackable: definition.stackable, quantity: state.quantity,
        upgradable: definition.upgradable, missile: definition.weapon?.weaponClass === 'missile',
        cursed: state.cursed, cursedKnown: state.cursedKnown, levelKnown: state.levelKnown,
      }
    }
    const equipped = (slot: 'weapon' | 'second-weapon' | 'armor' | 'artifact' | 'misc' | 'ring') => {
      const id = this.w.hero.equipment[slot]
      return asItem(id ? this.w.items.find(item => item.id === id) : undefined)
    }
    return {
      weapon: equipped('weapon'), secondWeapon: equipped('second-weapon'), armor: equipped('armor'),
      artifact: equipped('artifact'), misc: equipped('misc'), ring: equipped('ring'),
      // `Dungeon.quickslot` is not ported: an empty slot list recurses like an empty quickslot.
      quickslot: [],
      backpack: this.w.hero.inventory
        .map(id => this.w.items.find(item => item.id === id))
        .map(item => item === undefined ? null : asItem(item))
        .filter((item): item is BonesItemLike => item !== null),
    }
  }

/**
   * `Bones.get` for this floor: the stored record resolves once, then is cleared
   * (upstream overwrites bones.dat with an empty record). Item normalization is
   * applied here because content definitions own `upgradable`/missile identity.
   */
export function pendingBonesImpl(this: Engine, depth: number, branch: number): readonly BonesLootDescriptor[] | null {
    const record = this.w.bones
    if (!record) return null
    const resolved = resolveBonesDescriptors(this.dep, record, depth, branch)
    if (!resolved) return null
    ;(this.w as Mutable<WorldState>).bones = undefined
    return resolved
  }

/** `Dungeon.fail(cause)`: freeze the death cause for the ranking row. */
export function recordHeroDeathCauseImpl(this: Engine): void {
    // `Dungeon.fail` starts with `updateLevelExplored()` before submitting the
    // ranking row, so the floor the hero died on is always scored.
    this.recordLevelExplored()
    if (this.w.deathCause !== undefined) return
    if (this.lastHeroDamageCause !== null) (this.w as Mutable<WorldState>).deathCause = this.lastHeroDamageCause
    // `Badges.validateDeathFrom*` runs from the source's onDeath hook. The
    // friendly/enemy split is a separate flag because CursedWand fails an item
    // (or an unmapped mob) rather than naming a badge-bearing source.
    // `Bleeding.act` additionally validates the falling badge for a Chasm
    // source; that path keeps the ranking cause on the buff itself.
    const badge = this.lastHeroDamageMagic === 'friendly' ? 'badge:death-from-friendly-magic'
      : this.lastHeroDamageMagic === 'enemy' ? 'badge:death-from-enemy-magic'
      : this.lastHeroDamageMagic === 'falling' ? 'badge:death-from-falling'
      : deathCauseBadge(this.lastHeroDamageCause)
    if (badge) this.unlockRunBadges([badge])
  }

/** `Bones.leave()` from `Hero.die`: record the snapshot for the next run. */
export function recordBonesLeaveImpl(this: Engine): void {
    if (this.w.bonesLeave) return
    // `Bones.leave`: daily runs do not write a record at all.
    if (this.w.daily === true) return
    const record = bonesLeaveRecord(this.random, {
      heroDepth: this.map().depth,
      deepestFloor: this.stats().deepestFloor,
      branch: this.map().branch,
      heroClass: this.w.hero.heroClass,
      belongings: this.bonesBelongings(),
    })
    // Seeded runs never leave items (anti seed-transport).
    ;(this.w as Mutable<WorldState>).bonesLeave = (this.w.customSeedText ?? '').length > 0 ? { ...record, item: null } : record
    this.emit('level', this.w.hero, null, { action: 'bones-leave', depth: record.depth }, this.w.hero.pos, null)
  }

/** `Dungeon.hero.belongings.getItem(RemainsItem.class) != null`. */
export function heroCarriesRemainsImpl(this: Engine): boolean {
    const remains = new Set<string>(Object.values(REMAINS_ITEM_BY_HERO_CLASS))
    return this.w.items.some(item => remains.has(item.typeId)
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === this.w.hero.id)
  }

export function validateRunBadgesImpl(this: Engine): void {
    this.unlockRunBadges(earnedRunBadges(collectBadgeFacts(
      this.w,
      typeId => this.dep.definitions.get(typeId) as ItemDefinition | undefined,
    )))
  }

/** Merge ids into the run-local `Badges.local` set. */
export function unlockRunBadgesImpl(this: Engine, ids: readonly RunBadgeId[]): void {
    const current = readRunBadges(this.w)
    const merged = new Set(current)
    let changed = false
    for (const id of ids) {
      if (merged.has(id)) continue
      merged.add(id)
      changed = true
    }
    if (!changed) return
    // `Badges.displayBadge` -> `BadgeBanner.setup` plays BADGE once per newly
    // displayed badge. The banner itself is presentation; the engine only
    // announces the authoritative unlock.
    const hero = this.w.hero
    this.emit('buff', hero, hero, { action: 'badge-unlocked' }, hero.pos, hero.pos)
    const component = runBadgeComponent([...merged]) as Mutable<ComponentState>
    const index = this.w.systems.findIndex(entry => entry.typeId === RUN_BADGES_COMPONENT)
    if (index >= 0) (this.w.systems as Mutable<ComponentState>[])[index] = component
    else (this.w.systems as Mutable<ComponentState>[]).push(component)
  }
