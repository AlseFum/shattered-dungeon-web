/**
 * Interactive selection requests — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { FORESIGHT_ACTOR_TYPE_ID, foresightCells, FORESIGHT_DISTANCE, PRISMATIC_GUARD_RANGE, PRISMATIC_GUARD_ACTOR_TYPE_ID, prismaticGuardComponent } from './exotic-scrolls'
import { type Mutable, type MapState, type JsonObject, type MobState, type GameCommand, type HeroState, type ItemState, type ComponentState, type ContentId, type ArmorAbilityId, type SubclassId, type EquipmentSlot, type ItemSelectionRequest, type ConfirmationSelectionRequest, type AffixSelectionRequest } from './contracts'
import { Terrain } from './terrain'
import { resolveVaultMirrorImpl, resolveVaultTokenDoorImpl } from './engine-quests'
import { escapeCrystalConfirmImpl, escapeCrystalKeepConfirmImpl, escapeCrystalKeepImpl } from './engine-escape-crystal'
import { resolveImpBranchEnterImpl } from './engine-imp-vault'
import { processAscensionKill, ascensionKillExperienceFor, startAscension } from './engine-ascension'
import { experienceForLevel } from './combat'
import { requireRule, clone } from './validation'
import { recordMissileUpgrade } from './upgraded-sets'
import { CLASS_TALENT_TIERS, SUBCLASS_TALENT_TIERS } from './talent-data'
import { pointsInTalent, type TalentId } from './talents'
import { POWER_BUFF_ID, powerBuffTurnsImpl } from './cleric-allies'
import { neighbours8 } from './grid'
import { type ItemDefinition } from './content'
import { SEAL_GLYPH_CHOICE_PREFIX, ARMOR_SEAL_TRANSFER_PREFIX, BLACKSMITH_REQUEST_PREFIX, ALCHEMY_RECIPE_REQUEST_PREFIX, DART_TIP_REQUEST_PREFIX, DART_CLEAN_REQUEST_PREFIX, SPELL_MAGICAL_INFUSION_REQUEST_PREFIX, MAGICAL_INFUSION_ID, SPELL_ALCHEMIZE_REQUEST_PREFIX, ALCHEMIZE_ID, SPELL_BEACON_REQUEST_PREFIX, BEACON_OF_RETURNING_ID, AUGMENT_STONE_REQUEST_PREFIX, INTUITION_STONE_REQUEST_PREFIX, HOURGLASS_MESSAGE_KEYS, GHOST_QUEST_REWARD_MESSAGE_KEY, GHOST_MOB_TYPE_ID, GHOST_QUEST_REWARD_OPTIONS, type GhostQuestRewardOption, WANDMAKER_REWARD_MESSAGE_KEY, WANDMAKER_MOB_TYPE_ID, isWandmakerRewardSlot, IMP_REWARD_MESSAGE_KEY, isImpRewardOption, AMULET_ASCENT_MESSAGE_KEY, AMULET_ASCENT_OPTIONS, type AmuletAscentOption, AMULET_PICKUP_MESSAGE_KEY, AMULET_END_MESSAGE_KEY, AMULET_CONFIRM_OPTIONS, type AmuletConfirmOption, SPELL_TYPE_IDS, ENERGIZE_REQUEST_PREFIX, ENERGIZE_CONFIRM_REQUEST_PREFIX } from './engine-constants'
import { isDartType, tippedDartForSeed, isTippedDartType } from './darts'
import { TOOLKIT_MESSAGE_KEYS, TOOLKIT_LEVEL_CAP, TOOLKIT_ENERGIZE_COST } from './artifact-chains-toolkit'
import { CHALICE_MESSAGE_KEYS, CHALICE_OF_BLOOD_TYPE_ID, SANDALS_OF_NATURE_TYPE_ID } from './artifact-passives'
import { type CatalystOption, resolveTrinketCatalystSelection } from './trinkets'
import { UNSTABLE_SPELLBOOK_TYPE_ID, DRIED_ROSE_TYPE_ID, SPELLBOOK_ADD_REQUEST_PREFIX } from './artifact-spellbook-rose'
import { ITEM_IDS, MOB_IDS } from './content-ids'
import { HORN_OF_PLENTY_TYPE_ID } from './artifact-horn'
import { resolveAnkhResurrectImpl } from './engine-ankh'
import { RESURRECT_REQUEST_PREFIX } from './ankh'
import { affixTiers, rollAffixTrio } from './affix-pools'

/**
   * `Hero.search` while Foresight is active: radius 8, circular, chance 1f for
   * every secret, and every scanned cell becomes `mapped`. Runs on attach and
   * after every hero step (`Hero.actMove` calls search(false)).
   */
export function foresightScanImpl(this: Engine): void {
    if (!this.hasBuff(this.w.hero, FORESIGHT_ACTOR_TYPE_ID)) return
    const map = this.map() as Mutable<MapState>
    const cells = foresightCells(map.width, map.height, this.w.hero.pos, FORESIGHT_DISTANCE)
    const scanned = new Set(cells)
    for (const cell of cells) {
      ;(map.mapped as boolean[])[cell] = true
      if (map.terrain[cell] === Terrain.SECRET_DOOR) this.revealSecretDoor(cell)
    }
    for (const heap of map.heaps) if (scanned.has(heap.cell)) (heap as Mutable<MapState['heaps'][number]>).seen = true
    const trapComponent = map.components.find(component => component.typeId === 'engine:traps')
    if (trapComponent && Array.isArray(trapComponent.data.traps)) {
      for (const trap of trapComponent.data.traps as Mutable<JsonObject>[]) {
        if (trap.active !== true || typeof trap.cell !== 'number' || !scanned.has(trap.cell) || trap.visible === true) continue
        trap.visible = true
        this.emit('log', this.w.hero, null, { action: 'trap-revealed', typeId: String(trap.typeId) }, this.w.hero.pos, trap.cell)
      }
    }
    this.emit('terrain', this.w.hero, null, { action: 'foresight-scan', cells: cells.length }, this.w.hero.pos, null)
  }

/**
   * `AllyBuff.affectAndLoot`: the conversion counts as a kill for statistics
   * and experience (and the ascension challenge) but the mob stays alive.
   * Loot is not rolled here: callers run `rollToDropLoot` while the mob still
   * has enemy alignment, matching `AllyBuff.affectAndLoot`'s own order.
   */
export function grantAllyLootImpl(this: Engine, mob: Mutable<MobState>, wasEnemy?: boolean): void {
    const mimic = ['mob:mimic', 'mob:golden-mimic', 'mob:ebony-mimic', 'mob:crystal-mimic'].includes(mob.typeId)
    // `AllyBuff.affectAndLoot` captures `wasEnemy` BEFORE the buff flips the
    // alignment, so callers that convert first must pass the old value.
    const counted = wasEnemy ?? (mob.alignment === 'enemy' || mimic)
    if (!counted) return
    const stats = this.stats()
    stats.monstersSlain++
    // `Mob.destroy`/`affectAndLoot` both clear the no-killing floor flag and
    // record the Bestiary encounter.
    ;(stats as { qualifiedForNoKilling?: boolean }).qualifiedForNoKilling = false
    this.emit('buff', mob, null, { action: 'bestiary-seen', typeId: mob.typeId, count: 1 }, mob.pos, mob.pos)
    if (mob.typeId === 'mob:piranha') stats.piranhasKilled = (stats.piranhasKilled ?? 0) + 1
    if (['mob:goo', 'mob:tengu', 'mob:dm300', 'mob:dwarf-king', 'mob:yog'].includes(mob.typeId)) {
      stats.bossesSlain++
      // `Badges.validateBossSlain` remains clause (armed by boss-floor remains).
      if ((stats.qualifiedForBossRemainsBadge ?? false) && this.heroCarriesRemains()) stats.bossRemainsBadgeEarned = true
    }
    if (this.w.hero.active && this.w.hero.hp > 0) processAscensionKill(this.ascensionContext(), mob.id)
    const granted = ascensionKillExperienceFor(this.ascensionContext(), mob.id)
    if (granted <= 0) return
    this.chargeHornOnExperience(granted)
    this.w.hero.experience += granted
    while (this.w.hero.experience >= experienceForLevel(this.w.hero.level)) {
      requireRule(this.w.hero.level < 30, 'unimplemented', 'Level-cap Bless is not implemented')
      this.w.hero.experience -= experienceForLevel(this.w.hero.level)
      this.heroLevelUp()
      this.emit('log', this.w.hero, null, { action: 'level-up', level: this.w.hero.level })
    }
  }

/**
 * `Talent.initClassTalents(cls)` tier 1-3, in table order. The replace window
 * can offer a foreign class talent, so the tier must be resolved across every
 * `HeroClass`, not just the hero's own class.
 */
export function metamorphTalentTierImpl(this: Engine, talent: string): 1 | 2 | 3 | null {
    for (const cls of ['warrior', 'mage', 'rogue', 'huntress', 'duelist', 'cleric'] as const) {
      const tiers = CLASS_TALENT_TIERS[cls]
      for (let index = 0; index < tiers.length; index++) {
        if ((tiers[index] as readonly string[]).includes(talent)) return (index + 1) as 1 | 2 | 3
      }
    }
    return null
  }

/**
   * `WndMetamorphReplace`: iterate `HeroClass.values()` in enum order
   * (WARRIOR, MAGE, ROGUE, HUNTRESS, DUELIST, CLERIC), skip the class whose tier
   * contains the replaced talent, remove talents already present at that tier,
   * then `Random.element` the remainder. One gameplay `Int` per offered class.
   */
export function metamorphReplaceCandidatesImpl(this: Engine, replacing: string, tier: 1 | 2 | 3): string[] {
    const hero = this.w.hero
    // `hero.talents.get(tier-1).keySet()`: `Talent.initClassTalents` fills all
    // native class slots (even 0-point ones), plus learned foreign replacements
    // and the subclass's tier-3 talents.
    const current = new Set<string>()
    for (const talent of CLASS_TALENT_TIERS[hero.heroClass][tier - 1] ?? []) current.add(talent)
    for (const [talent, points] of Object.entries(hero.talents ?? {})) if (points > 0) current.add(talent)
    const subclassTalents = hero.subclass ? SUBCLASS_TALENT_TIERS[hero.subclass]?.[tier - 1] ?? [] : []
    for (const talent of subclassTalents) current.add(talent)
    const options: string[] = []
    for (const cls of ['warrior', 'mage', 'rogue', 'huntress', 'duelist', 'cleric'] as const) {
      const tierTalents = [...(CLASS_TALENT_TIERS[cls][tier - 1] ?? [])]
      // Only the class that natively owns `replacing` is skipped. Foreign
      // replacements can be replaced by the hero's own class again.
      if (tierTalents.includes(replacing as TalentId)) continue
      const pool = tierTalents.filter(talent => !current.has(talent))
      if (pool.length > 0) options.push(pool[this.random.Int(pool.length)]!)
    }
    return options
  }

export function resolveMetamorphSelectionImpl(this: Engine, request: {
    readonly kind: 'talent'; readonly requestId: string; readonly sourceItemId?: string; readonly stage: 'choose' | 'replace'
    readonly identifiedByUse: boolean; readonly consumeSource?: boolean; readonly tier?: 1 | 2 | 3; readonly replacing?: string; readonly candidates: readonly string[]
  }, c: GameCommand): void {
    const req = request
    const hero = this.w.hero
    if (c.type === 'cancel') {
      const scroll = req.sourceItemId === undefined ? undefined : this.w.items.find(entry => entry.id === req.sourceItemId)
      // `WndMetamorphChoose.onBackPressed`: an unidentified scroll is already
      // detached, so closing warns that it will be consumed. Every replace
      // window warns (`WndMetamorphReplace.onBackPressed`), while an identified
      // scroll on the choose step just closes and stays in the backpack.
      if (scroll?.typeId === 'item:scroll-of-metamorphosis' && (req.stage === 'replace' || req.identifiedByUse)) {
        const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
        this.w.phase = {
          kind: 'awaiting-selection',
          request: {
            kind: 'confirmation', requestId,
            messageKey: 'items.scrolls.exotic.scrollofmetamorphosis.cancel_warn',
            options: ['yes', 'no'], cancel: 'forbidden', resume: { ...req, candidates: [...req.candidates] },
          },
        }
        return
      }
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('log', hero, null, { action: 'metamorph-cancel', ...(req.sourceItemId === undefined ? {} : { itemId: req.sourceItemId }) }, hero.pos, hero.pos)
      return
    }
    requireRule(c.type === 'select-item' && req.candidates.includes(c.itemId), 'invalid-target', 'Choose a listed talent')
    if (req.stage === 'choose') {
      const tier = this.metamorphTalentTier(c.itemId)
      requireRule(tier !== null, 'invalid-target', 'Talent has no class tier')
      const options = this.metamorphReplaceCandidates(c.itemId, tier!)
      requireRule(options.length > 0, 'unimplemented', 'No metamorph replacement options')
      const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
      if (req.consumeSource !== false && req.sourceItemId !== undefined && !req.identifiedByUse) {
        const source = this.w.items.find(entry => entry.id === req.sourceItemId)
        // `WndMetamorphReplace`: a still-carried calculated-identity scroll is
        // detached from the backpack as the replacement window opens.
        if (source?.typeId === 'item:scroll-of-metamorphosis' && source.location.kind === 'inventory') {
          this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== source.id)
          ;(source as Mutable<ItemState>).location = { kind: 'pending', requestId }
        }
      }
      this.w.phase = {
        kind: 'awaiting-selection',
        request: { kind: 'talent', requestId, ...(req.sourceItemId === undefined ? {} : { sourceItemId: req.sourceItemId }), stage: 'replace', identifiedByUse: req.identifiedByUse, consumeSource: req.consumeSource, tier: tier!, replacing: c.itemId, candidates: options, cancel: 'allowed' },
      }
      this.emit('item', hero, null, { action: 'metamorph-options', ...(req.sourceItemId === undefined ? {} : { itemId: req.sourceItemId }), tier: tier!, replacing: c.itemId, candidates: options }, hero.pos, hero.pos)
      return
    }
    requireRule(req.replacing !== undefined, 'invalid-save', 'Metamorph replacement has no source talent')
    const source = req.sourceItemId === undefined ? undefined : this.w.items.find(entry => entry.id === req.sourceItemId)
    if (req.consumeSource !== false) requireRule(!!source && (source.location.kind === 'pending' || (source.location.kind === 'inventory' && source.location.ownerId === hero.id)), 'invalid-target', 'Scroll must still be carried')
    const replacing = req.replacing!
    const points = pointsInTalent(hero.talents, replacing as TalentId)
    const talents = { ...(hero.talents ?? {}) }
    delete talents[replacing]
    if (points > 0) talents[c.itemId] = points
    ;(hero as Mutable<HeroState>).talents = talents
    const replacements = { ...(hero.metamorphedTalents ?? {}) }
    if (!Object.values(replacements).includes(replacing)) replacements[replacing] = c.itemId
    else if (replacements[c.itemId] === replacing) delete replacements[c.itemId]
    else for (const key of Object.keys(replacements)) if (replacements[key] === replacing) replacements[key] = c.itemId
    ;(hero as Mutable<HeroState>).metamorphedTalents = replacements
    if (req.consumeSource !== false) {
      this.consume(source as Mutable<ItemState>, 'read')
      this.spend(hero, 1)
      this.w.hero.invisible = 0
      this.identifyType(source as Mutable<ItemState>)
    }
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('buff', hero, null, { action: 'metamorph', replacing, talentId: c.itemId, points }, hero.pos, hero.pos)
    this.advance()
  }

/** `PrismaticGuard.act`: spawn next to the hero, closest to the visible enemy. */
export function spawnPrismaticImageImpl(this: Engine, currentHp: number, maxHp: number, powerOfManyTurns = 0): Mutable<MobState> | null {
    const hero = this.w.hero
    const map = this.map()
    const occupied = new Set(this.occupied())
    const enemy = this.closestVisibleEnemy(hero)
    if (!enemy) return null
    let best: number | null = null
    for (const offset of neighbours8(map.width)) {
      const cell = hero.pos + offset
      if (cell < 0 || cell >= map.passable.length || !map.passable[cell] || occupied.has(cell)) continue
      if (best === null || this.distance(cell, enemy.pos) < this.distance(best, enemy.pos)) best = cell
    }
    if (best === null) return null
    const image = clone(this.dep.createMob(MOB_IDS.prismaticImage, this.w.scheduler.nextActorId++, map, best, this.random)) as Mutable<MobState>
    image.alignment = 'ally'
    image.summonerId = hero.id
    image.prismaticImage = true
    image.ht = Math.max(1, Math.floor(maxHp))
    image.hp = Math.max(1, Math.min(image.ht, Math.floor(currentHp)))
    image.ai = 'hunting'; image.target = enemy.pos; image.enemySeen = true; image.alerted = true
    image.time = this.w.scheduler.now + 1
    this.w.mobs.push(image)
    map.mobIds.push(image.id)
    this.w.scheduler.actorOrder.push(image.id)
    if (powerOfManyTurns > 0) this.attachClericBuff(image, POWER_BUFF_ID, 'prolong', powerOfManyTurns)
    this.emit('buff', hero, image, { action: 'prismatic-image-spawn', hp: image.hp }, hero.pos, best)
    return image
  }

export function closestVisibleEnemyImpl(this: Engine, hero: Mutable<HeroState>): Mutable<MobState> | null {
    let closest: Mutable<MobState> | null = null
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId || mob.alignment === 'ally') continue
      if (!this.map().heroFov[mob.pos]) continue
      if (mob.ai === 'passive' || mob.ai === 'wandering' || mob.ai === 'sleeping') continue
      const distance = this.distance(hero.pos, mob.pos)
      if (distance >= PRISMATIC_GUARD_RANGE) continue
      if (!closest || distance < this.distance(hero.pos, closest.pos)) closest = mob as Mutable<MobState>
    }
    return closest
  }

/** `PrismaticImage.Wandering`: no enemy in FOV -> back into PrismaticGuard. */
export function reGuardPrismaticImageImpl(this: Engine, mob: Mutable<MobState>): void {
    const hero = this.w.hero
    const hp = Math.max(0, mob.hp)
    // `PrismaticGuard.set(PrismaticImage)`: the image's PowerBuff remaining
    // turns (cooldown) carry back into the buff, plus one.
    const powerBuff = powerBuffTurnsImpl.call(this, mob)
    const powerOfManyTurns = powerBuff > 0 ? powerBuff + 1 : 0
    const buff = this.ensureBuffActor(hero, PRISMATIC_GUARD_ACTOR_TYPE_ID, prismaticGuardComponent({ targetId: hero.id, hp }))
    buff.components[0] = prismaticGuardComponent({ targetId: hero.id, hp, powerOfManyTurns }) as Mutable<ComponentState>
    mob.active = false; mob.hp = 0
    // Port `die()`/`destroy()` convention: the actor stops being scheduled but
    // stays in `world.mobs`/`map.mobIds` (dead mobs are kept), so other mobs'
    // `enemyId` references and save validation stay consistent.
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== mob.id)
    this.emit('buff', hero, mob, { action: 'prismatic-image-return', hp }, hero.pos, mob.pos)
  }

export function prismaticImageTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    const enemies = this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId
      && entry.alignment === 'enemy' && this.distance(entry.pos, mob.pos) <= 8 && this.dep.lineOfSight(this.map(), mob.pos, entry.pos))
    const target = enemies.sort((a, b) => this.distance(a.pos, mob.pos) - this.distance(b.pos, mob.pos))[0]
    if (!target) { this.reGuardPrismaticImage(mob); return }
    if (this.distance(target.pos, mob.pos) <= 1) {
      this.attack(mob, target)
      this.spend(mob, this.dep.actionDelay(mob, 'attack', this.w))
      return
    }
    const step = this.dep.nextStep(this.map(), mob.pos, target.pos, this.occupied(mob.id))
    if (step !== null && this.map().passable[step] && !this.occupied(mob.id).includes(step)) {
      this.move(mob, step)
      this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
    } else this.spend(mob, 1)
  }

export function charmedByHeroImpl(this: Engine, mob: { readonly id: number }): boolean {
    return this.w.actors.some(actor => actor.active && actor.typeId === 'buff:charm'
      && actor.components[0]?.data.targetId === mob.id && Number(actor.components[0]?.data.charmerId) === this.w.hero.id)
  }

/** SirensSong Enthralled / hero Charm: attack the hero's enemies, follow at range. */
export function alliedMobTurnImpl(this: Engine, mob: Mutable<MobState>): void {
    const enemies = this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId
      && entry.id !== mob.id && entry.alignment !== 'ally' && this.distance(entry.pos, mob.pos) <= 8 && this.dep.lineOfSight(this.map(), mob.pos, entry.pos))
    const target = enemies.sort((a, b) => this.distance(a.pos, mob.pos) - this.distance(b.pos, mob.pos))[0]
    if (target) {
      if (this.distance(target.pos, mob.pos) <= 1) this.attack(mob, target)
      else {
        const step = this.dep.nextStep(this.map(), mob.pos, target.pos, this.occupied(mob.id))
        if (step !== null && this.map().passable[step] && !this.occupied(mob.id).includes(step)) this.move(mob, step)
      }
      this.spend(mob, this.dep.actionDelay(mob, target && this.distance(target.pos, mob.pos) <= 1 ? 'attack' : 'move', this.w))
      return
    }
    if (this.distance(mob.pos, this.w.hero.pos) > 5) {
      const step = this.dep.nextStep(this.map(), mob.pos, this.w.hero.pos, this.occupied(mob.id))
      if (step !== null && this.map().passable[step] && !this.occupied(mob.id).includes(step)) {
        this.move(mob, step)
        this.spend(mob, this.dep.actionDelay(mob, 'move', this.w))
        return
      }
    }
    this.spend(mob, 1)
  }

export function candidatesImpl(this: Engine, scrollType: ContentId): string[] {
    return this.w.items.filter(item => {
      if (item.location.kind !== 'inventory' && item.location.kind !== 'equipped') return false
      if (item.location.ownerId !== this.w.hero.id) return false
      if (scrollType === 'item:scroll-of-identify') return !item.identified
      if (scrollType === 'item:scroll-of-upgrade') return !!this.dep.isUpgradable?.(item)
      if (scrollType === 'item:scroll-of-transmutation') return this.isTransmutable(item)
      // `StoneOfDetectMagic.usableOnItem`: EquipableItem or Wand, and not fully known.
      if (scrollType === 'item:stone-of-detect-magic') {
        const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
        const equipable = !!definition?.weapon || !!definition?.armor || !!definition?.ring
          || !!definition?.artifact || !!definition?.wand
        return equipable && (!item.identified || !item.cursedKnown)
      }
      // `ScrollOfEnchantment.enchantable`: upgradable weapons/armor, plus the
      // SpiritBow explicitly (`SpiritBow.isUpgradable` is false upstream).
      if (scrollType === 'item:scroll-of-enchantment' || scrollType === 'item:stone-of-augmentation') {
        const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
        return !!definition && (definition.upgradable || item.typeId === 'item:spirit-bow')
          && (definition.weapon !== undefined || definition.armor !== undefined)
      }
      // `StoneOfIntuition.usableOnItem`: unknown ring/potion/scroll.
      if (scrollType === 'item:stone-of-intuition') {
        const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
        if (!definition || !['ring', 'potion', 'scroll'].includes(definition.category)) return false
        return !this.intuitionTypeKnown(item.typeId)
      }
      return false
    }).map(item => item.id)
  }

export function isTransmutableImpl(this: Engine, item: ItemState): boolean {
    if (item.typeId === 'item:scroll-of-transmutation') return false
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (!definition || !['weapon', 'potion', 'scroll', 'wand', 'artifact'].includes(definition.category)) return false
    if (definition.category === 'artifact' && definition.unique) return false
    return true
  }

export function transmuteTargetImpl(this: Engine, source: ItemState): ItemDefinition | null {
    const sourceDefinition = this.dep.definitions.get(source.typeId) as ItemDefinition | undefined
    if (!sourceDefinition) return null
    const pool = [...this.dep.definitions.values()]
      .filter((entry): entry is ItemDefinition => entry.kind === 'item')
      .filter(entry => entry.status !== 'unimplemented'
        && entry.category === sourceDefinition.category
        && entry.id !== source.typeId
        && !entry.unique
        && (sourceDefinition.weapon === undefined || (entry.weapon !== undefined
          && entry.weapon.weaponClass === sourceDefinition.weapon.weaponClass
          && entry.weapon.tier === sourceDefinition.weapon.tier)))
    if (pool.length === 0) return null
    return pool[this.random.Int(pool.length)] ?? null
  }

export function selectionImpl(this: Engine, c: GameCommand): void {
    const phase = this.w.phase
    requireRule(phase.kind === 'awaiting-selection', 'busy', 'No selection')
    requireRule(['select-item', 'confirm', 'cancel'].includes(c.type), 'busy', 'Selection must be resolved first')
    requireRule('requestId' in c && c.requestId === phase.request.requestId, 'stale-request', 'Selection id mismatch')
    const request = phase.request
    if (request.requestId.startsWith(RESURRECT_REQUEST_PREFIX) && request.kind === 'confirmation') {
      resolveAnkhResurrectImpl.call(this, c, request); return
    }
    if (request.requestId.startsWith(BLACKSMITH_REQUEST_PREFIX)) { this.resolveBlacksmithSelection(c, request); return }
    if (request.requestId.startsWith(ALCHEMY_RECIPE_REQUEST_PREFIX)) { this.resolveVariableBrewSelection(c, request); return }
    if (request.requestId.startsWith(ENERGIZE_REQUEST_PREFIX) || request.requestId.startsWith(ENERGIZE_CONFIRM_REQUEST_PREFIX)) {
      this.resolveEnergizeSelection(c, request); return
    }
    // UnstableSpell's transient scroll opening a target window: cancelling the
    // anonymous scroll spends Scroll.TIME_TO_READ (upstream `spendAndNext` on
    // the anonymous branch) and discards the transient item.
    if (c.type === 'cancel' && request.kind === 'item' && this.unstableCastScrollId !== null
      && request.sourceItemId === this.unstableCastScrollId) {
      const temp = this.w.items.find(entry => entry.id === this.unstableCastScrollId)
      if (temp) {
        this.w.items = this.w.items.filter(entry => entry.id !== temp.id)
        this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== temp.id)
      }
      this.unstableCastScrollId = null
      this.spend(this.w.hero, 1)
      this.w.hero.invisible = 0
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('item', this.w.hero, null, { action: 'unstable-spell-cancel' }, this.w.hero.pos, this.w.hero.pos)
      this.advance()
      return
    }
    if (request.kind === 'talent') { this.resolveMetamorphSelection(request, c); return }
    if (request.kind === 'crown') {
      // `RatKing.interact` -> WndOptions(crown_yes/crown_info/crown_no).
      // Cancelling is `crown_no`: the crown and armor stay untouched.
      if (c.type === 'cancel') {
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('log', this.w.hero, null, { action: 'crown-declined', itemId: request.itemId, messageKey: 'actors.mobs.npcs.ratking.crown_fine' }, this.w.hero.pos, this.w.hero.pos)
        return
      }
      requireRule(c.type === 'confirm' && c.option === 'exchange' && request.options.includes('exchange'), 'invalid-target', 'Choose exchange or cancel')
      const crown = this.w.items.find(entry => entry.id === request.itemId)
      requireRule(!!crown && crown.typeId === 'item:kings-crown' && crown.location.kind === 'inventory' && crown.location.ownerId === this.w.hero.id, 'invalid-target', 'King\'s Crown must be carried')
      const armor = this.equippedArmor()
      requireRule(!!armor, 'invalid-target', 'Wear armor before exchanging the crown')
      // `RatKing.interact` only ever grants `new Ratmogrify()`; class abilities
      // come from using the crown directly.
      this.upgradeCrownArmor(crown as Mutable<ItemState>, armor!, 'ratmogrify')
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('log', this.w.hero, null, { action: 'crown-exchange', messageKey: 'actors.mobs.npcs.ratking.crown_thankyou' }, this.w.hero.pos, this.w.hero.pos)
      this.advance()
      return
    }
    if (request.kind === 'talent-tier') {
      const source = this.w.items.find(entry => entry.id === request.itemId)
      requireRule(!!source && source.typeId === 'item:potion-of-divine-inspiration'
        && source.location.kind === 'inventory' && source.location.ownerId === this.w.hero.id,
        'invalid-target', 'Divine Inspiration potion is no longer carried')
      if (c.type === 'cancel') {
        // Identified potions may close WndOptions without spending the turn;
        // the unidentified warning path is not modelled (see content notes).
        this.w.phase = { kind: 'awaiting-command' }
        return
      }
      const tier = c.type === 'confirm' ? Number(c.option) : NaN
      requireRule(c.type === 'confirm' && request.options.includes(tier as 1 | 2 | 3 | 4),
        'invalid-target', 'Choose a listed talent tier')
      // `Buff.affect(curUser, DivineInspirationTracker.class).setBoosted(tier)`.
      this.boostDivineTier(tier as 1 | 2 | 3 | 4)
      this.consume(source as Mutable<ItemState>, 'drink')
      this.spend(this.w.hero, 1)
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('log', this.w.hero, null, {
        action: 'divine-inspiration-bonus', tier,
        messageKey: 'items.potions.exotic.potionofdivineinspiration.bonus',
      }, this.w.hero.pos, this.w.hero.pos)
      this.advance()
      return
    }
    if (request.kind === 'trinity-form') {
      if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
      requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a form candidate')
      this.applyStoredForm(request.form, c.itemId)
      this.w.phase = { kind: 'awaiting-command' }
      this.advance()
      return
    }
    if (request.kind === 'warp-beacon') {
      requireRule(c.type === 'confirm' && request.options.includes(c.option as 'teleport' | 'clear' | 'cancel'), 'invalid-target', 'Choose a listed Warp Beacon option')
      if (c.option === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; this.advance(); return }
      if (c.option === 'clear') { ;(this.w.hero as Mutable<HeroState>).warpBeacon = undefined; this.w.phase = { kind: 'awaiting-command' }; this.emit('buff', this.w.hero, null, { action: 'warp-beacon-clear' }, this.w.hero.pos, this.w.hero.pos); this.advance(); return }
      this.warpBeaconReturn()
      this.w.phase = { kind: 'awaiting-command' }
      this.advance()
      return
    }
    if (request.kind === 'armor-ability') {
      requireRule(c.type === 'confirm' && request.options.includes(c.option as ArmorAbilityId), 'invalid-target', 'Choose a listed armor ability')
      const ability = c.option as ArmorAbilityId
      if (c.random !== true) (this.stats() as { randomVictoryQualified?: boolean }).randomVictoryQualified = false
      // `WndChooseAbility` can also be opened from a ClassArmor with no chosen
      // ability; that window passes a null crown and does not transform armor.
      // This port only opens it from a carried crown (`KingsCrown.execute`).
      const crown = this.ownedKingsCrown()
      requireRule(!!crown, 'unimplemented', 'Choosing an armor ability from armor is not implemented')
      const armor = this.equippedArmor()
      requireRule(!!armor, 'invalid-target', 'Wear armor before choosing an armor ability')
      this.upgradeCrownArmor(crown as Mutable<ItemState>, armor!, ability)
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('item', this.w.hero, null, { action: 'armor-ability', armorAbility: ability })
      this.advance()
      return
    }
    if (request.kind === 'subclass') {
      requireRule(c.type === 'confirm' && request.options.includes(c.option as SubclassId), 'invalid-target', 'Choose a listed subclass')
      const hero = this.w.hero as Mutable<HeroState>
      hero.subclass = c.option as SubclassId
      if (c.random !== true) (this.stats() as { randomVictoryQualified?: boolean }).randomVictoryQualified = false
      const item = this.w.items.find(entry => entry.id === request.itemId)
      if (item) {
        (item as Mutable<ItemState>).quantity--
        if (item.quantity <= 0) this.w.items = this.w.items.filter(entry => entry.id !== item.id)
        this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
      }
      this.w.phase = { kind: 'awaiting-command' }
      this.emit('item', this.w.hero, null, { action: 'subclass', subclass: c.option })
      this.advance()
      return
    }
    if (request.kind === 'affix') { resolveAffixSelectionImpl.call(this, c, request); return }
    if (request.kind === 'confirmation') {
      if (request.itemResume) { resolveEnchantBagCancelImpl.call(this, c, request); return }
      if (request.affixResume) { resolveAffixCancelImpl.call(this, c, request); return }
      if (request.messageKey === 'items.scrolls.exotic.scrollofmetamorphosis.cancel_warn' && request.resume?.kind === 'talent') {
        const resume = request.resume
        if (c.type === 'cancel' || (c.type === 'confirm' && c.option === 'no')) {
          this.w.phase = { kind: 'awaiting-selection', request: { ...resume, candidates: [...resume.candidates], cancel: 'allowed' } }
          return
        }
        requireRule(c.type === 'confirm' && c.option === 'yes', 'invalid-target', 'Choose yes or no')
        const source = resume.sourceItemId === undefined ? undefined : this.w.items.find(entry => entry.id === resume.sourceItemId)
        if (source) {
          this.consume(source as Mutable<ItemState>, 'read')
          this.spend(this.w.hero, 1)
        }
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('log', this.w.hero, null, { action: 'metamorph-cancel', ...(source ? { itemId: source.id } : {}) }, this.w.hero.pos, this.w.hero.pos)
        this.advance()
        return
      }
      if (request.requestId.startsWith(`${SEAL_GLYPH_CHOICE_PREFIX}|`)) {
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'confirm' && (c.option === 'armor' || c.option === 'seal'), 'invalid-target', 'Choose the armor or the seal glyph')
        const [, armorId, sealId] = request.requestId.split('|')
        const armor = this.w.items.find(item => item.id === armorId)
        const seal = this.w.items.find(item => item.id === sealId)
        requireRule(!!armor && !!seal, 'invalid-target', 'Seal or armor is missing')
        const armorData = armor!.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
        const sealData = seal!.components.find(component => component.typeId === 'content:seal') as Mutable<ComponentState> | undefined
        requireRule(!!armorData && !!sealData, 'invalid-save', 'Seal or armor data is missing')
        if (c.option === 'armor') sealData!.data.glyph = armorData!.data.glyph as string | null
        else armorData!.data.glyph = sealData!.data.glyph as string | null
        this.w.phase = { kind: 'awaiting-command' }
        this.sealAffix()
        return
      }
      if (request.requestId.startsWith(`${ARMOR_SEAL_TRANSFER_PREFIX}|`)) {
        requireRule(c.type === 'cancel' || (c.type === 'confirm' && (c.option === 'yes' || c.option === 'no')), 'invalid-target', 'Choose whether to transfer the seal')
        const [, oldId, newId] = request.requestId.split('|')
        const oldArmor = this.w.items.find(item => item.id === oldId)
        const newArmor = this.w.items.find(item => item.id === newId)
        requireRule(!!oldArmor && !!newArmor, 'invalid-target', 'Seal transfer armor is missing')
        if (c.type === 'confirm' && c.option === 'yes') this.transferArmorSeal(oldArmor as Mutable<ItemState>, newArmor as Mutable<ItemState>)
        this.w.phase = { kind: 'awaiting-command' }
        this.equip(newId!, { skipSealTransfer: true })
        return
      }
      if (request.chasmJump) { this.resolveChasmJump(c, request); return }
      if (request.miningTransition) { this.resolveMiningTransition(c, request); return }
      if (request.requestId.startsWith('imp-enter|')) { resolveImpBranchEnterImpl.call(this, c, request); return }
      if (request.messageKey.startsWith('escape-crystal-keep-confirm|')) { escapeCrystalKeepConfirmImpl.call(this, c, request); return }
      if (request.messageKey.startsWith('escape-crystal|')) { escapeCrystalConfirmImpl.call(this, c, request); return }
      if (request.messageKey.startsWith('vault-token-door|')) { resolveVaultTokenDoorImpl.call(this, c, request); return }
      if (request.messageKey.startsWith('vault-mirror|')) { resolveVaultMirrorImpl.call(this, c, request); return }
      if (request.messageKey.startsWith(`${DART_TIP_REQUEST_PREFIX}|`)) {
        // `Dart.itemSelector.onSelect` -> WndOptions(tip_all/tip_two/tip_one).
        const [, dartId, seedId] = request.messageKey.split('|')
        const dart = this.w.items.find(entry => entry.id === dartId)
        const seed = this.w.items.find(entry => entry.id === seedId)
        requireRule(!!dart && isDartType(dart.typeId) && dart.location.kind === 'inventory'
          && dart.location.ownerId === this.w.hero.id && dart.quantity > 0,
          'invalid-target', 'The darts are no longer carried')
        requireRule(!!seed && tippedDartForSeed(seed.typeId) !== null && seed.location.kind === 'inventory'
          && seed.location.ownerId === this.w.hero.id && seed.quantity > 0,
          'invalid-target', 'The seed is no longer carried')
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'confirm' && (c.option === 'all' || c.option === 'two' || c.option === 'one'), 'invalid-target', 'Choose a listed tipping option')
        requireRule(request.options.includes(c.option), 'invalid-target', 'Choose a listed tipping option')
        this.applyDartTip(dart as Mutable<ItemState>, seed as Mutable<ItemState>, c.option)
        this.spend(this.w.hero, 1)
        this.w.phase = { kind: 'awaiting-command' }
        return
      }
      if (request.messageKey.startsWith(`${DART_CLEAN_REQUEST_PREFIX}|`)) {
        // `TippedDart.execute(AC_CLEAN)` -> WndOptions(clean_all/clean_one).
        const [, dartId] = request.messageKey.split('|')
        const dart = this.w.items.find(entry => entry.id === dartId)
        requireRule(!!dart && isTippedDartType(dart.typeId) && dart.location.kind === 'inventory'
          && dart.location.ownerId === this.w.hero.id && dart.quantity > 0,
          'invalid-target', 'The tipped darts are no longer carried')
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'confirm' && (c.option === 'all' || c.option === 'one'), 'invalid-target', 'Choose a listed cleaning option')
        requireRule(request.options.includes(c.option), 'invalid-target', 'Choose a listed cleaning option')
        this.applyDartClean(dart as Mutable<ItemState>, c.option)
        this.spend(this.w.hero, 1)
        this.w.phase = { kind: 'awaiting-command' }
        return
      }
      if (request.messageKey.startsWith(`${SPELL_MAGICAL_INFUSION_REQUEST_PREFIX}|`)) {
        // MagicalInfusion -> WndUpgrade. BACK reopens the item selector; the
        // spell is only consumed by the upgrade button.
        const [, spellId, targetId] = request.messageKey.split('|')
        const spell = this.w.items.find(entry => entry.id === spellId)
        requireRule(!!spell && spell.typeId === MAGICAL_INFUSION_ID
          && spell.location.kind === 'inventory' && spell.location.ownerId === this.w.hero.id,
          'invalid-target', 'Magical infusion is no longer carried')
        if (c.type === 'cancel' || (c.type === 'confirm' && c.option === 'back')) {
          this.openSpellSelection(spell as Mutable<ItemState>, this.magicalInfusionCandidates(), 'spell-magical-infusion-select')
          return
        }
        requireRule(c.type === 'confirm' && c.option === 'upgrade' && request.options.includes('upgrade'), 'invalid-target', 'Choose upgrade or back')
        this.applyMagicalInfusion(spell as Mutable<ItemState>, this.owned(targetId!) as Mutable<ItemState>)
        return
      }
      if (request.messageKey.startsWith(`${SPELL_ALCHEMIZE_REQUEST_PREFIX}|`)) {
        // Alchemize -> WndAlchemizeItem sell/energize buttons.
        const [, spellId, targetId] = request.messageKey.split('|')
        const spell = this.w.items.find(entry => entry.id === spellId)
        requireRule(!!spell && spell.typeId === ALCHEMIZE_ID
          && spell.location.kind === 'inventory' && spell.location.ownerId === this.w.hero.id,
          'invalid-target', 'Alchemize is no longer carried')
        if (c.type === 'cancel') {
          this.openSpellSelection(spell as Mutable<ItemState>, this.alchemizeCandidates(), 'spell-alchemize-select')
          return
        }
        requireRule(c.type === 'confirm' && request.options.includes(c.option), 'invalid-target', 'Choose a listed Alchemize conversion')
        this.applyAlchemize(spell as Mutable<ItemState>, this.owned(targetId!) as Mutable<ItemState>, c.option)
        return
      }
      if (request.messageKey.startsWith(`${SPELL_BEACON_REQUEST_PREFIX}|`)) {
        // BeaconOfReturning's WndOptions(SET, RETURN); back closes the window.
        const spell = this.w.items.find(entry => entry.id === request.messageKey.split('|')[1])
        requireRule(!!spell && spell.typeId === BEACON_OF_RETURNING_ID
          && spell.location.kind === 'inventory' && spell.location.ownerId === this.w.hero.id,
          'invalid-target', 'Beacon of returning is no longer carried')
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'confirm' && (c.option === 'set' || c.option === 'return'), 'invalid-target', 'Choose set or return')
        if (c.option === 'set') this.setReturnBeacon()
        else this.returnWithBeacon(spell as Mutable<ItemState>)
        return
      }
      if (request.messageKey.startsWith(`${AUGMENT_STONE_REQUEST_PREFIX}|`)) {
        // `StoneOfAugmentation.WndAugment`: current augment is omitted; NONE
        // removes an existing augment. Cancel/back reopens the item selector.
        const [, sourceId, targetId] = request.messageKey.split('|')
        const source = this.w.items.find(entry => entry.id === sourceId)
        requireRule(!!source && source.typeId === 'item:stone-of-augmentation'
          && source.location.kind === 'inventory' && source.location.ownerId === this.w.hero.id,
          'invalid-target', 'Stone of augmentation is no longer carried')
        if (c.type === 'cancel') {
          this.w.phase = { kind: 'awaiting-selection', request: {
            kind: 'item', requestId: request.requestId, sourceItemId: sourceId!, candidates: this.candidates(source!.typeId), cancel: 'allowed',
          } }
          return
        }
        requireRule(c.type === 'confirm' && request.options.includes(c.option), 'invalid-target', 'Choose a listed augment')
        const target = this.owned(targetId!) as Mutable<ItemState>
        const weaponComponent = target.components.find(component => component.typeId === 'content:weapon') as Mutable<ComponentState> | undefined
        const missileComponent = target.components.find(component => component.typeId === 'content:missile') as Mutable<ComponentState> | undefined
        const armorComponent = target.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
        requireRule(!!weaponComponent || !!missileComponent || !!armorComponent, 'invalid-target', 'Item cannot be augmented')
        const valid = weaponComponent || missileComponent ? ['speed', 'damage', 'none'] : ['defense', 'evasion', 'none']
        requireRule(valid.includes(c.option), 'invalid-target', 'Invalid augment for this item')
        ;(weaponComponent ?? missileComponent ?? armorComponent)!.data.augment = c.option
        this.consume(source as Mutable<ItemState>, 'consume')
        this.maybeRefundRunestone(source!.typeId)
        this.spend(this.w.hero, 1)
        this.w.hero.invisible = 0
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('item', this.w.hero, null, {
          action: 'stone-augmentation', itemId: source!.id, targetId: target.id, typeId: source!.typeId, augment: c.option,
        }, this.w.hero.pos, this.w.hero.pos)
        this.advance()
        return
      }
      if (request.messageKey.startsWith(`${INTUITION_STONE_REQUEST_PREFIX}|`)) {
        // `StoneOfIntuition.WndGuess`: the second guess consumes the stone; the
        // first only attaches IntuitionUseTracker (no consumption).
        const [, sourceId, targetId] = request.messageKey.split('|')
        const source = this.w.items.find(entry => entry.id === sourceId)
        requireRule(!!source && source.typeId === 'item:stone-of-intuition'
          && source.location.kind === 'inventory' && source.location.ownerId === this.w.hero.id,
          'invalid-target', 'Stone of intuition is no longer carried')
        if (c.type === 'cancel') {
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        requireRule(c.type === 'confirm' && request.options.includes(c.option), 'invalid-target', 'Choose a listed guess')
        const target = this.owned(targetId!) as Mutable<ItemState>
        requireRule(!target.identified, 'invalid-target', 'Item is already identified')
        const correct = c.option === target.typeId
        if (correct) {
          this.identifyType(target)
          this.emit('log', this.w.hero, null, {
            action: 'stone-intuition-correct', itemId: target.id,
            messageKey: 'items.stones.stoneofintuition$wndguess.correct',
          }, this.w.hero.pos, this.w.hero.pos)
        } else {
          this.emit('log', this.w.hero, null, {
            action: 'stone-intuition-incorrect', itemId: target.id,
            messageKey: 'items.stones.stoneofintuition$wndguess.incorrect',
          }, this.w.hero.pos, this.w.hero.pos)
        }
        const hero = this.w.hero as Mutable<HeroState>
        const hadTracker = hero.intuitionUseTracker === true
        if (!hadTracker) {
          hero.intuitionUseTracker = true
          // `StoneOfIntuition` counts one use per guess. The breaking guess is
          // already counted by its `consume` event, so only the first guess
          // adds a count here.
          this.emit('item', this.w.hero, null, {
            action: 'catalog-use', itemId: source!.id, typeId: source!.typeId, uses: 1,
          }, this.w.hero.pos, this.w.hero.pos)
        } else {
          hero.intuitionUseTracker = undefined
          this.consume(source as Mutable<ItemState>, 'consume')
          this.maybeRefundRunestone(source!.typeId)
          this.emit('log', this.w.hero, null, {
            action: 'stone-intuition-break', messageKey: 'items.stones.stoneofintuition$wndguess.break',
          }, this.w.hero.pos, this.w.hero.pos)
        }
        this.spend(this.w.hero, 1)
        this.w.hero.invisible = 0
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('item', this.w.hero, null, {
          action: 'stone-intuition', itemId: source!.id, targetId: target.id, typeId: source!.typeId,
          guess: c.option, correct, consumed: hadTracker,
        }, this.w.hero.pos, this.w.hero.pos)
        this.advance()
        return
      }
      if (request.messageKey === HOURGLASS_MESSAGE_KEYS.prompt) {
        // `TimekeepersHourglass` WndOptions has no cancel button; a defensive
        // cancel closes the window without changing any state.
        if (c.type === 'cancel') {
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        requireRule(c.type === 'confirm' && (c.option === 'stasis' || c.option === 'freeze'), 'invalid-target', 'Choose stasis or freeze')
        this.resolveHourglassChoice(c.option)
        return
      }
      if (request.messageKey.startsWith(`${TOOLKIT_MESSAGE_KEYS.energizeDesc}:`)) {
        // `AlchemistsToolkit` WndOptions.onSelect: option 0 upgrades one level,
        // option 1 spends `6*maxLevels` for every affordable level. No turn is
        // spent; only `Dungeon.energy` and the item level change.
        const toolkit = this.wornArtifactByPassive('toolkit')
        requireRule(!!toolkit && !toolkit.item.cursed, 'invalid-target', 'The toolkit is no longer equipped')
        if (c.type === 'cancel') {
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        requireRule(c.type === 'confirm' && request.options.includes(c.option), 'invalid-target', 'Choose a listed toolkit option')
        const maxLevels = Number(request.messageKey.slice(TOOLKIT_MESSAGE_KEYS.energizeDesc.length + 1))
        const levels = c.option === 'energize-all' ? maxLevels : 1
        requireRule(Number.isSafeInteger(levels) && levels > 0 && toolkit!.item.level + levels <= TOOLKIT_LEVEL_CAP, 'invalid-target', 'Invalid toolkit energize amount')
        const energyState = this.alchemyEnergyState(false)
        const energy = Number(energyState?.data.energy ?? 0)
        requireRule(!!energyState && energy >= TOOLKIT_ENERGIZE_COST * levels, 'invalid-target', 'Not enough alchemy energy')
        energyState!.data.energy = energy - TOOLKIT_ENERGIZE_COST * levels
        toolkit!.item.level += levels
        toolkit!.item.levelKnown = true
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('item', this.w.hero, null, {
          action: 'alchemists-toolkit-energize', itemId: toolkit!.item.id, typeId: toolkit!.item.typeId,
          levels, uses: levels, level: toolkit!.item.level, energy: energyState!.data.energy,
        }, this.w.hero.pos, this.w.hero.pos)
        return
      }
      if (request.messageKey.startsWith(`${CHALICE_MESSAGE_KEYS.prickWarn}:`)) {
        // `WndOptions.onSelect`: yes -> prick, no/back -> nothing changes.
        const chalice = this.w.items.find(entry => entry.typeId === CHALICE_OF_BLOOD_TYPE_ID
          && entry.location.kind === 'equipped' && entry.location.slot === 'artifact'
          && entry.location.ownerId === this.w.hero.id)
        requireRule(!!chalice, 'invalid-target', 'The chalice is no longer equipped')
        if (c.type === 'cancel' || (c.type === 'confirm' && c.option === 'cancel')) {
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        requireRule(c.type === 'confirm' && c.option === 'prick' && request.options.includes('prick'), 'invalid-target', 'Choose prick or cancel')
        const data = this.artifactComponent(chalice!)
        requireRule(!!data, 'invalid-save', 'Chalice artifact state is missing')
        this.w.phase = { kind: 'awaiting-command' }
        this.applyChalicePrick(chalice as Mutable<ItemState>, data!)
        return
      }
      if (request.messageKey === GHOST_QUEST_REWARD_MESSAGE_KEY) {
        const ghost = this.w.mobs.find(mob => mob.active && mob.hp > 0
          && mob.typeId === GHOST_MOB_TYPE_ID && mob.levelId === this.w.currentLevelId
          && this.ghostQuestComponent(mob) !== undefined) as Mutable<MobState> | undefined
        requireRule(!!ghost, 'invalid-target', 'No Sad Ghost is offering a reward')
        if (c.type === 'cancel') {
          // Cancel closes the window only; the quest and both rewards stay.
          this.w.phase = { kind: 'awaiting-command' }
          this.emit('log', ghost!, this.w.hero, { action: 'ghost-reward-declined', npcTypeId: ghost!.typeId }, ghost!.pos, this.w.hero.pos)
          return
        }
        requireRule(c.type === 'confirm', 'invalid-target', 'Resolve the Sad Ghost reward window')
        requireRule(request.options.includes(c.option) && GHOST_QUEST_REWARD_OPTIONS.includes(c.option as GhostQuestRewardOption), 'invalid-target', 'Choose a listed Sad Ghost reward')
        this.claimGhostQuestReward(c.option as GhostQuestRewardOption)
        return
      }
      if (request.messageKey === WANDMAKER_REWARD_MESSAGE_KEY) {
        const wandmaker = this.w.mobs.find(mob => mob.active && mob.hp > 0
          && mob.typeId === WANDMAKER_MOB_TYPE_ID && mob.levelId === this.w.currentLevelId
          && this.wandmakerQuestComponent(this.map()) !== undefined) as Mutable<MobState> | undefined
        requireRule(!!wandmaker, 'invalid-target', 'No Wandmaker is offering a reward')
        if (c.type === 'cancel') {
          // `WndWandmaker.RewardWindow` cancel closes the window only.
          this.w.phase = { kind: 'awaiting-command' }
          this.emit('log', wandmaker!, this.w.hero, { action: 'wandmaker-reward-declined', npcTypeId: wandmaker!.typeId }, wandmaker!.pos, this.w.hero.pos)
          return
        }
        requireRule(c.type === 'confirm', 'invalid-target', 'Resolve the Wandmaker reward window')
        requireRule(request.options.includes(c.option) && isWandmakerRewardSlot(c.option), 'invalid-target', 'Choose a listed Wandmaker reward')
        this.claimWandmakerQuestReward(c.option)
        return
      }
      if (request.messageKey === IMP_REWARD_MESSAGE_KEY) {
        const imp = this.impNpc()
        requireRule(!!imp, 'invalid-target', 'No Imp is offering a reward')
        if (c.type === 'cancel' || (c.type === 'confirm' && c.option === 'cancel')) {
          // `WndImpOld` has no cancel button; closing the window keeps the tokens.
          this.w.phase = { kind: 'awaiting-command' }
          this.emit('log', imp!, this.w.hero, { action: 'imp-reward-declined', npcTypeId: imp!.typeId }, imp!.pos, this.w.hero.pos)
          return
        }
        requireRule(c.type === 'confirm', 'invalid-target', 'Resolve the Imp reward window')
        requireRule(request.options.includes(c.option) && isImpRewardOption(c.option), 'invalid-target', 'Choose the Imp reward or cancel')
        this.claimImpQuestReward()
        return
      }
      if (request.messageKey === AMULET_ASCENT_MESSAGE_KEY) {
        requireRule(c.type === 'confirm', 'invalid-target', 'Choose an ascent option')
        requireRule(AMULET_ASCENT_OPTIONS.includes(c.option as AmuletAscentOption), 'invalid-target', 'Choose yes or no')
        if (c.option === 'no') {
          this.w.phase = { kind: 'awaiting-command' }
          this.emit('log', this.w.hero, null, { action: 'ascension-declined' }, this.w.hero.pos, this.w.hero.pos)
          return
        }
        this.w.phase = { kind: 'awaiting-command' }
        // HallsBossLevel.activateTransition onSelect(0): Buff.affect then
        // Statistics.highestAscent = 25, then the regular ascend transition.
        const state = startAscension(this.ascensionContext())
        this.emit('buff', this.w.hero, null, { action: 'ascension-start', highestAscent: 25, stacks: state.stacks }, this.w.hero.pos, this.w.hero.pos)
        const transition = this.map().transitions.find(entry => entry.kind === 'entrance'
          && entry.cells.includes(this.w.hero.pos) && entry.destinationDepth === 24)
        requireRule(transition, 'invalid-target', 'Ascension upstairs is missing')
        this.ascend(transition!.id)
        this.advance()
        return
      }
      if (request.messageKey === AMULET_PICKUP_MESSAGE_KEY || request.messageKey === AMULET_END_MESSAGE_KEY) {
        // `AmuletScene.btnExit` -> `Dungeon.win(Amulet.class)`; `btnStay` ->
        // `onBackPressed` -> `InterlevelScene.Mode.CONTINUE`. The ascent path
        // (depth 25 upstairs / depth 1 surface) is handled above and in ascend().
        requireRule(c.type === 'confirm', 'invalid-target', 'Choose an amulet ending option')
        requireRule(AMULET_CONFIRM_OPTIONS.includes(c.option as AmuletConfirmOption), 'invalid-target', 'Choose end or stay')
        if (c.option === 'stay') {
          this.w.phase = { kind: 'awaiting-command' }
          this.emit('item', this.w.hero, null, { action: 'amulet-stay' }, this.w.hero.pos, this.w.hero.pos)
          return
        }
        this.stats().gameWon = true
        // `Dungeon.win` starts with `updateLevelExplored()`.
        this.recordLevelExplored()
        this.w.phase = { kind: 'ended', reason: 'victory' }
        this.emit('item', this.w.hero, null, { action: 'amulet-end' }, this.w.hero.pos, this.w.hero.pos)
        return
      }
      if (request.messageKey.startsWith('trinket.catalyst:')) {
        // `WndTrinket.RewardWindow.btnConfirm`: detach the catalyst, resolve a
        // legacy `RandomTrinket` option with one more TRINKET draw, identify the
        // result and give it to the hero. Cancelling keeps the catalyst.
        const catalystId = request.messageKey.slice('trinket.catalyst:'.length)
        const catalyst = this.w.items.find(entry => entry.id === catalystId
          && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped')
          && entry.location.ownerId === this.w.hero.id)
        requireRule(!!catalyst, 'invalid-target', 'The catalyst is no longer carried')
        if (c.type === 'cancel') {
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        requireRule(c.type === 'confirm' && request.options.includes(c.option), 'invalid-target', 'Choose a rolled trinket')
        const component = this.catalystComponent(catalyst!)
        requireRule(!!component, 'invalid-save', 'Trinket catalyst state is missing')
        const rolled = Array.isArray(component!.data.rolledTrinkets)
          ? component!.data.rolledTrinkets as CatalystOption[]
          : []
        const index = rolled.indexOf(c.option as CatalystOption)
        requireRule(index >= 0, 'invalid-target', 'That trinket was not rolled for this catalyst')
        const resolved = resolveTrinketCatalystSelection({ rolledTrinkets: rolled }, index, () => this.drawTrinketId())
        const created = this.dep.createItem(resolved.trinket, this.nextItemId(), {
          kind: 'inventory', ownerId: this.w.hero.id, containerId: null,
        }, 1, { identified: true }) as Mutable<ItemState>
        const container = this.containerFor(created)
        requireRule(container !== undefined, 'invalid-target', 'No bag has room for the trinket')
        created.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container }
        this.w.items = this.w.items.filter(entry => entry.id !== catalyst!.id)
        this.w.hero.inventory = this.w.hero.inventory.filter(entry => entry !== catalyst!.id)
        for (const slot of Object.keys(this.w.hero.equipment) as EquipmentSlot[]) {
          if (this.w.hero.equipment[slot] === catalyst!.id) (this.w.hero as Mutable<HeroState>).equipment[slot] = null
        }
        this.stackIntoInventory(created, container)
        this.w.items.push(created)
        this.w.hero.inventory.push(created.id)
        this.stats().itemsCrafted++
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('item', this.w.hero, null, {
          action: 'trinket-catalyst', itemId: created.id, typeId: created.typeId,
          trinketId: resolved.trinket, level: created.level, randomRolled: resolved.randomRolled,
        }, this.w.hero.pos, this.w.hero.pos)
        this.advance()
        return
      }
      requireRule(c.type === 'confirm' && request.options.includes(c.option), 'invalid-target', 'Choose a listed confirmation option')
      const source = this.w.items.find(i => i.location.kind === 'pending' && i.location.requestId === request.requestId)
      if (c.option === 'upgrade' || c.option === 'back') {
        requireRule(source && source.typeId === 'item:scroll-of-upgrade', 'invalid-target', 'Upgrade confirmation requires pending scroll')
        const selectedId = request.messageKey.slice('scroll.upgrade:'.length)
        requireRule(request.messageKey.startsWith('scroll.upgrade:'), 'invalid-target', 'Invalid upgrade request')
        if (c.option === 'back') { this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId: request.requestId, sourceItemId: source.id, candidates: this.candidates(source.typeId), cancel: 'confirm-consumption' } }; return }
        const selected = this.owned(selectedId)
        requireRule(this.dep.upgradeItem && this.dep.isUpgradable?.(selected), 'unimplemented', 'Item upgrade rules are unavailable')
        this.spend(this.w.hero, 1); this.w.hero.invisible = 0; this.random.Float()
        const upgraded = this.dep.upgradeItem(selected, this.random)
        requireRule(upgraded.id === selected.id && upgraded.typeId === selected.typeId && upgraded.location.kind === selected.location.kind, 'unimplemented', 'Upgrade provider changed item identity/location')
        recordMissileUpgrade(this.w, upgraded)
        this.w.items[this.w.items.indexOf(selected)] = clone(upgraded) as Mutable<ItemState>
        // `ScrollOfUpgrade.upgradeItem`: `Degrade.detach(hero, Degrade.class)`
        // immediately after the successful upgrade.
        if (this.hasBuff(this.w.hero, 'buff:degrade')) this.removeBuffType(this.w.hero, 'buff:degrade')
        this.stats().upgradesUsed = (this.stats().upgradesUsed ?? 0) + 1
        this.w.items = this.w.items.filter(i => i.id !== source.id)
        // `WndOptions`/`WndBag` hide before the callback; close the selection
        // so `advance` can reach the hero branch that restores the command phase.
        this.w.phase = { kind: 'awaiting-command' }
        this.emit('item', this.w.hero, null, { action: 'upgrade', itemId: selectedId }); this.advance(); return
      }
      requireRule(source, 'unimplemented', 'Missing pending scroll')
      if (c.option === 'continue') { this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId: request.requestId, sourceItemId: source.id, candidates: this.candidates(source.typeId), cancel: 'confirm-consumption' } }; return }
      this.w.items = this.w.items.filter(i => i.id !== source.id)
      this.w.phase = { kind: 'awaiting-command' }
      this.spend(this.w.hero, 1); this.advance(); return
    }
    // `DriedRose.AC_OUTFIT` and the spellbook's anonymous ScrollOfIdentify cast
    // both reuse the generic item selection protocol.
    if (request.kind === 'item') {
      if (request.requestId.startsWith('class-armor-transfer|')) {
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Choose a carried armor')
        const [, classArmorId] = request.requestId.split('|')
        this.applyClassArmorTransfer(classArmorId!, c.itemId)
        return
      }
      if (request.requestId.startsWith('escape-crystal-keep|')) { escapeCrystalKeepImpl.call(this, c, request); return }
      if (request.requestId.startsWith(ENCHANT_SCROLL_REQUEST_PREFIX)) { resolveEnchantTargetImpl.call(this, c, request); return }
      if (request.requestId.startsWith(SPELLBOOK_ADD_REQUEST_PREFIX)) {
        // `UnstableSpellbook.itemSelector`: cancelling closes WndBag and spends
        // nothing; a successful infusion spends two turns and levels the book.
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a stored scroll')
        const book = this.w.items.find(entry => entry.id === request.sourceItemId)
        requireRule(!!book, 'invalid-target', 'The spellbook is gone')
        const infused = this.spellbookAddScroll(book as Mutable<ItemState>, this.owned(c.itemId) as Mutable<ItemState>)
        this.w.phase = { kind: 'awaiting-command' }
        if (infused) this.advance()
        return
      }
      const artifactSource = this.w.items.find(entry => entry.id === request.sourceItemId)
      if (artifactSource && isDartType(artifactSource.typeId)) {
        // `Dart.itemSelector`: only a carried Plant.Seed is selectable.
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a carried seed')
        const seed = this.owned(c.itemId) as Mutable<ItemState>
        requireRule(seed.location.kind === 'inventory' && seed.location.ownerId === this.w.hero.id && seed.quantity > 0
          && tippedDartForSeed(seed.typeId) !== null, 'invalid-target', 'Selected item is not a usable seed')
        this.dartTipOptions(artifactSource as Mutable<ItemState>, seed)
        return
      }
      if (artifactSource && SPELL_TYPE_IDS.has(artifactSource.typeId)) {
        // InventorySpell/SummonElemental IMBUE/Alchemize selector. Cancel closes
        // the window without consuming the spell or spending a turn.
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a selection candidate')
        this.spellItemSelected(artifactSource as Mutable<ItemState>, this.owned(c.itemId) as Mutable<ItemState>)
        return
      }
      if (artifactSource?.typeId === 'item:potion-of-mastery') {
        if (c.type === 'cancel') {
          // `WndBag.ItemSelector` cancel: the identified potion stays in the
          // backpack and no turn is spent. (Upstream's unidentified-warning
          // path is not modelled; see the content definition's `unavailable`.)
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a mastery candidate')
        const selected = this.owned(c.itemId) as Mutable<ItemState>
        this.applyMastery(selected)
        this.consume(artifactSource as Mutable<ItemState>, 'drink')
        this.spend(this.w.hero, 1)
        this.w.phase = { kind: 'awaiting-command' }
        this.advance()
        return
      }
      if (artifactSource?.typeId === UNSTABLE_SPELLBOOK_TYPE_ID) {
        if (c.type === 'cancel') {
          // The read animation already spent the turn and the charge; a
          // cancelled target window only skips the identification.
          this.w.phase = { kind: 'awaiting-command' }
          this.advance()
          return
        }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a selection candidate')
        const target = this.owned(c.itemId) as Mutable<ItemState>
        if (target.typeId.startsWith('item:potion-') || target.typeId.startsWith('item:scroll-')) this.identifyType(target)
        target.identified = true
        target.levelKnown = true
        target.cursedKnown = true
        this.w.hero.invisible = 0
        this.random.Float()
        this.emit('item', this.w.hero, null, { action: 'identify', itemId: target.id, typeId: target.typeId, spellbook: true })
        this.w.phase = { kind: 'awaiting-command' }
        this.advance()
        return
      }
      if (artifactSource?.typeId === DRIED_ROSE_TYPE_ID) {
        const data = this.artifactComponent(artifactSource)
        requireRule(!!data, 'invalid-save', 'Rose artifact state is missing')
        this.w.phase = { kind: 'awaiting-command' }
        if (c.type === 'select-item' && request.candidates.includes(c.itemId)) {
          this.roseAssignOutfit(artifactSource as Mutable<ItemState>, data!, this.owned(c.itemId) as Mutable<ItemState>)
        } else {
          requireRule(c.type === 'cancel', 'invalid-target', 'Item is not a selection candidate')
        }
        return
      }
      if (artifactSource?.typeId === ITEM_IDS.arcaneResin || artifactSource?.typeId === ITEM_IDS.liquidMetal) {
        if (c.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a valid target for this material')
        const selected = this.owned(c.itemId) as Mutable<ItemState>
        if (artifactSource!.typeId === ITEM_IDS.arcaneResin) this.applyArcaneResin(artifactSource as Mutable<ItemState>, selected)
        else this.applyLiquidMetal(artifactSource as Mutable<ItemState>, selected)
        return
      }
      if (artifactSource && (artifactSource.typeId === 'item:stone-of-augmentation'
        || artifactSource.typeId === 'item:stone-of-detect-magic' || artifactSource.typeId === 'item:stone-of-intuition')) {
        const source = artifactSource as Mutable<ItemState>
        if (c.type === 'cancel') {
          // `WndBag.ItemSelector` cancel: the stone and turn are untouched.
          this.w.phase = { kind: 'awaiting-command' }
          return
        }
        requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a selection candidate')
        const selected = this.owned(c.itemId) as Mutable<ItemState>
        if (source.typeId === 'item:stone-of-detect-magic') {
          this.detectMagicOnItem(selected)
          this.consume(source, 'consume')
          this.maybeRefundRunestone(source.typeId)
          this.spend(this.w.hero, 1)
          this.w.hero.invisible = 0
          this.w.phase = { kind: 'awaiting-command' }
          this.emit('item', this.w.hero, null, {
            action: 'stone-detect-magic', itemId: source.id, targetId: selected.id, typeId: source.typeId,
          }, this.w.hero.pos, this.w.hero.pos)
          this.advance()
          return
        }
        if (source.typeId === 'item:stone-of-augmentation') {
          const options = this.augmentStoneOptions(selected)
          requireRule(options.length > 0, 'unimplemented', 'No augment option for this item')
          const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
          this.w.phase = { kind: 'awaiting-selection', request: {
            kind: 'confirmation', requestId, options,
            messageKey: `${AUGMENT_STONE_REQUEST_PREFIX}|${source.id}|${selected.id}`, cancel: 'allowed',
          } }
          this.emit('item', this.w.hero, null, {
            action: 'stone-augmentation-select', itemId: source.id, targetId: selected.id, options,
          }, this.w.hero.pos, this.w.hero.pos)
          return
        }
        const options = this.intuitionGuessOptions(selected)
        requireRule(options.length > 0, 'unimplemented', 'No guess options for this item')
        const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
        this.w.phase = { kind: 'awaiting-selection', request: {
          kind: 'confirmation', requestId, options,
          messageKey: `${INTUITION_STONE_REQUEST_PREFIX}|${source.id}|${selected.id}`, cancel: 'allowed',
        } }
        this.emit('item', this.w.hero, null, {
          action: 'stone-intuition-guess', itemId: source.id, targetId: selected.id, options,
        }, this.w.hero.pos, this.w.hero.pos)
        return
      }
    }
    if (c.type === 'cancel') {
      if (request.cancel === 'confirm-consumption') this.w.phase = { kind: 'awaiting-selection', request: { kind: 'confirmation', requestId: request.requestId, messageKey: 'scroll.confirm-consumption', options: ['consume', 'continue'], cancel: 'forbidden' } }
      else this.w.phase = { kind: 'awaiting-command' }
      return
    }
    requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a selection candidate')
    const selected = this.owned(c.itemId)
    const source = this.w.items.find(i => i.id === request.sourceItemId)!
    if (source.typeId === SANDALS_OF_NATURE_TYPE_ID) {
      const sandals = this.w.hero.equipment.artifact === source.id
        ? this.w.items.find(entry => entry.id === source.id)
        : undefined
      requireRule(!!sandals && sandals.location.kind === 'equipped' && sandals.location.slot === 'artifact', 'invalid-target', 'Equip the sandals first')
      const data = this.artifactComponent(sandals!)
      requireRule(!!data, 'invalid-save', 'Sandals artifact state is missing')
      this.sandalsAbsorbSeed(sandals as Mutable<ItemState>, data!, selected as Mutable<ItemState>)
      this.w.phase = { kind: 'awaiting-command' }
      this.advance()
      return
    }
    if (source.typeId === HORN_OF_PLENTY_TYPE_ID) {
      const horn = this.wornHorn()
      requireRule(!!horn && horn.item.id === source.id, 'invalid-target', 'Equip the horn of plenty first')
      requireRule(!horn!.item.cursed, 'invalid-target', 'A cursed horn cannot store food')
      this.hornStoreFood(horn!, selected as Mutable<ItemState>)
      this.w.phase = { kind: 'awaiting-command' }
      this.advance()
      return
    }
    if (source.typeId === 'item:scroll-of-transmutation') {
      const targetDefinition = this.transmuteTarget(selected)
      requireRule(!!targetDefinition, 'unimplemented', 'No transmutation target for this item')
      const splitStack = selected.quantity > 1
      const transformed = this.dep.createItem(targetDefinition!.id, splitStack ? this.nextItemId() : selected.id, selected.location, splitStack ? 1 : selected.quantity) as Mutable<ItemState>
      transformed.level = selected.level
      transformed.levelKnown = selected.levelKnown
      transformed.identified = selected.identified
      transformed.cursed = selected.cursed
      transformed.cursedKnown = selected.cursedKnown
      if (targetDefinition!.wand && selected.charges !== undefined) {
        const max = targetDefinition!.wand.initialCharges + Math.max(0, selected.level)
        transformed.charges = Math.min(selected.charges, max)
      }
      if (splitStack) {
        ;(selected as Mutable<ItemState>).quantity--
        this.w.items.push(transformed)
      } else {
        this.w.items[this.w.items.indexOf(selected)] = transformed
      }
      if (source.location.kind === 'pending') this.w.items = this.w.items.filter(entry => entry.id !== source.id)
      else this.consume(source, 'read')
      this.spend(this.w.hero, 1); this.w.hero.invisible = 0
      this.emit('item', this.w.hero, null, { action: 'transmute', itemId: transformed.id, fromTypeId: selected.typeId, toTypeId: transformed.typeId })
      this.w.phase = { kind: 'awaiting-command' }
      this.advance()
      return
    }
    if (source.typeId === 'item:scroll-of-upgrade') {
      if (source.location.kind === 'inventory') {
        this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== source.id)
        source.location = { kind: 'pending', requestId: request.requestId }
      }
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'confirmation', requestId: request.requestId, messageKey: `scroll.upgrade:${selected.id}`, options: ['upgrade', 'back'], cancel: 'forbidden' } }
      return
    }
    if (selected.typeId.startsWith('item:potion-') || selected.typeId.startsWith('item:scroll-')) this.identifyType(selected)
    selected.identified = true; selected.levelKnown = true; selected.cursedKnown = true
    if (source.location.kind === 'pending') this.w.items = this.w.items.filter(i => i.id !== source.id)
    else this.consume(source)
    // `WndBag` hides the selector before running `onItemSelected`
    // (`ScrollOfIdentify`), so the selection must be closed before
    // `spendAndNext`; otherwise `advance` keeps the stale request and every
    // later command is rejected with "Selection must be resolved first".
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', this.w.hero, null, { action: 'identify', itemId: selected.id }); this.spend(this.w.hero, 1); this.w.hero.invisible = 0; this.random.Float(); this.advance()
  }

/** `ScrollOfEnchantment` bag-selector request ids (see `engine-items.ts`). */
export const ENCHANT_SCROLL_REQUEST_PREFIX = 'enchant-scroll|'

/**
 * `ScrollOfEnchantment.itemSelector.onSelect`. A known scroll is detached only
 * now; an unidentified-by-use scroll was already detached at read time, so
 * closing the bag warns before throwing it away.
 */
export function resolveEnchantTargetImpl(this: Engine, c: GameCommand, request: ItemSelectionRequest): void {
  const source = request.sourceItemId === undefined ? undefined : this.w.items.find(entry => entry.id === request.sourceItemId)
  requireRule(!!source && source.typeId === 'item:scroll-of-enchantment', 'invalid-save', 'Scroll of enchantment is missing')
  if (c.type === 'cancel') {
    if (source!.location.kind !== 'pending') { this.w.phase = { kind: 'awaiting-command' }; return }
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'confirmation', requestId: `request:${this.saveData.payload.nextRequestSequence++}`,
      messageKey: 'items.scrolls.exotic.scrollofenchantment.cancel_warn',
      promptMessageKey: 'items.scrolls.exotic.scrollofenchantment.cancel_warn',
      messageKeys: ['items.scrolls.exotic.scrollofenchantment.cancel_warn_yes', 'items.scrolls.exotic.scrollofenchantment.cancel_warn_no'],
      options: ['consume', 'continue'], cancel: 'forbidden',
      itemResume: { kind: 'item', requestId: request.requestId, sourceItemId: request.sourceItemId, candidates: [...request.candidates], cancel: 'allowed' },
    } }
    return
  }
  requireRule(c.type === 'select-item' && request.candidates.includes(c.itemId), 'invalid-target', 'Choose an enchantable weapon or armor')
  if (source!.location.kind === 'inventory') {
    this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== source!.id)
    source!.location = { kind: 'pending', requestId: request.requestId }
  }
  beginAffixSelectionImpl.call(this, c.itemId, source!.id)
}

/** Roll the three `WndEnchantSelect`/`WndGlyphSelect` options for a target. */
export function beginAffixSelectionImpl(this: Engine, targetId: string, sourceItemId: string): void {
  const target = this.w.items.find(entry => entry.id === targetId)
  requireRule(!!target && (target.location.kind === 'inventory' || target.location.kind === 'equipped'),
    'invalid-target', 'Enchant target is gone')
  const weapon = target!.components.find(component => component.typeId === 'content:weapon')
  const armor = target!.components.find(component => component.typeId === 'content:armor')
  requireRule(!!weapon !== !!armor, 'invalid-target', 'Target must be a weapon or armor')
  const affix = weapon ? 'enchantment' as const : 'glyph' as const
  const current = weapon ? weapon.data.enchantment : armor!.data.glyph
  requireRule(typeof current !== 'string' || current.length === 0, 'invalid-target', 'Item already has an affix')
  const options = rollAffixTrio(this.random, affixTiers(affix), typeof current === 'string' ? current : null)
  requireRule(options.length === 3, 'unimplemented', 'Affix pool is exhausted')
  this.w.phase = { kind: 'awaiting-selection', request: {
    kind: 'affix', requestId: `affix|${this.saveData.payload.nextRequestSequence++}`,
    itemId: targetId, affix, options, cancel: 'allowed', sourceItemId,
  } }
  this.emit('item', this.w.hero, null, {
    action: affix === 'enchantment' ? 'enchant-select' : 'glyph-select',
    itemId: targetId, options: [...options],
  })
}

/**
 * Reading a scroll consumes exactly one item from its stack. The enchant flow
 * detaches the whole stack (a known scroll was still in the bag), so putting a
 * leftover stack back into the bag must decrement rather than delete it.
 */
function consumeEnchantSource(engine: Engine, sourceId: string | undefined): void {
  if (sourceId === undefined) return
  const source = engine.w.items.find(entry => entry.id === sourceId)
  if (!source) return
  if (source.quantity > 1) {
    source.quantity -= 1
    source.location = { kind: 'inventory', ownerId: engine.w.hero.id, containerId: null }
    if (!engine.w.hero.inventory.includes(source.id)) engine.w.hero.inventory.push(source.id)
    return
  }
  engine.w.items = engine.w.items.filter(entry => entry.id !== sourceId)
  engine.w.hero.inventory = engine.w.hero.inventory.filter(id => id !== sourceId)
}

/** `WndEnchantSelect` option click: `wep.enchant(...)` / `arm.inscribe(...)`. */
export function resolveAffixSelectionImpl(this: Engine, c: GameCommand, request: AffixSelectionRequest): void {
  if (c.type === 'cancel') {
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'confirmation', requestId: `request:${this.saveData.payload.nextRequestSequence++}`,
      messageKey: 'items.scrolls.exotic.scrollofenchantment.cancel_warn',
      promptMessageKey: 'items.scrolls.exotic.scrollofenchantment.cancel_warn',
      messageKeys: ['items.scrolls.exotic.scrollofenchantment.cancel_warn_yes', 'items.scrolls.exotic.scrollofenchantment.cancel_warn_no'],
      options: ['consume', 'continue'], cancel: 'forbidden',
      affixResume: { itemId: request.itemId, affix: request.affix, options: [...request.options], sourceItemId: request.sourceItemId },
    } }
    return
  }
  requireRule(c.type === 'confirm' && request.options.includes(c.option), 'invalid-target', 'Choose a listed affix')
  const target = this.w.items.find(entry => entry.id === request.itemId)
  requireRule(!!target, 'invalid-target', 'Enchant target is gone')
  const component = target!.components.find(entry =>
    entry.typeId === (request.affix === 'enchantment' ? 'content:weapon' : 'content:armor'))
  requireRule(!!component, 'invalid-save', 'Enchant target lost its data')
  const field = request.affix === 'enchantment' ? 'enchantment' : 'glyph'
  requireRule(!component!.data[field], 'invalid-target', 'Target already has an affix')
  ;(component as Mutable<ComponentState>).data[field] = c.option
  consumeEnchantSource(this, request.sourceItemId)
  this.w.phase = { kind: 'awaiting-command' }
  const messageKey = request.affix === 'enchantment'
    ? 'items.stones.stoneofenchantment.weapon' : 'items.stones.stoneofenchantment.armor'
  this.emit('log', this.w.hero, null, {
    action: request.affix === 'enchantment' ? 'enchant' : 'inscribe',
    messageKey, itemId: request.itemId, affix: c.option,
  }, this.w.hero.pos, this.w.hero.pos)
  this.emit('item', this.w.hero, null, {
    action: request.affix === 'enchantment' ? 'enchant' : 'inscribe',
    itemId: request.itemId, animation: 'read',
    ...(request.affix === 'enchantment' ? { enchantment: c.option } : { glyph: c.option }),
  })
  this.spend(this.w.hero, 1)
  this.w.hero.invisible = 0
  this.advance()
}

/** `WndConfirmCancel` "no": reopen the same three options. */
export function resolveAffixCancelImpl(this: Engine, c: GameCommand, request: ConfirmationSelectionRequest): void {
  const resume = request.affixResume!
  if (c.type === 'cancel' || (c.type === 'confirm' && c.option === 'continue')) {
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'affix', requestId: `affix|${this.saveData.payload.nextRequestSequence++}`,
      itemId: resume.itemId, affix: resume.affix, options: [...resume.options],
      cancel: 'allowed', sourceItemId: resume.sourceItemId,
    } }
    return
  }
  requireRule(c.type === 'confirm' && c.option === 'consume', 'invalid-target', 'Choose consume or continue')
  consumeEnchantSource(this, resume.sourceItemId)
  this.w.phase = { kind: 'awaiting-command' }
  this.spend(this.w.hero, 1)
  this.w.hero.invisible = 0
  this.emit('log', this.w.hero, null, {
    action: 'enchant-cancel', ...(resume.sourceItemId === undefined ? {} : { itemId: resume.sourceItemId }),
  }, this.w.hero.pos, this.w.hero.pos)
  this.advance()
}

/** `WndConfirmCancel` "yes" after closing the bag: the detached scroll is lost. */
export function resolveEnchantBagCancelImpl(this: Engine, c: GameCommand, request: ConfirmationSelectionRequest): void {
  const resume = request.itemResume!
  if (c.type === 'cancel' || (c.type === 'confirm' && c.option === 'continue')) {
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId: resume.requestId, sourceItemId: resume.sourceItemId, candidates: [...resume.candidates], cancel: 'allowed' } }
    return
  }
  requireRule(c.type === 'confirm' && c.option === 'consume', 'invalid-target', 'Choose consume or continue')
  consumeEnchantSource(this, resume.sourceItemId)
  this.w.phase = { kind: 'awaiting-command' }
  this.spend(this.w.hero, 1)
  this.w.hero.invisible = 0
  this.emit('log', this.w.hero, null, {
    action: 'enchant-cancel', ...(resume.sourceItemId === undefined ? {} : { itemId: resume.sourceItemId }),
  }, this.w.hero.pos, this.w.hero.pos)
  this.advance()
}
