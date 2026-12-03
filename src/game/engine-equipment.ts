/**
 * Equip/unequip, weapon abilities, subclass actions — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { SHAKE_ROOTED, type ItemState, type Mutable, type HeroState, type Cell, type CharState, type MobState, type ItemId, type MapState, type ArmorAbilityId, type SubclassId, type HeroClass, type ComponentState, type ContentId, type UseItemAction, type ActorState } from './contracts'
import { escapeCrystalUseImpl } from './engine-escape-crystal'
import { shatterHoneypotImpl, dropPotImpl } from './honeypot'
import { type ItemDefinition, weaponStrengthRequirement, weaponDamage, weaponEffectiveLevel } from './content'
import { requireRule, clone } from './validation'
import { ALCHEMISTS_TOOLKIT_TYPE_ID, TOOLKIT_WARM_UP_ON_EQUIP, CHAINS_MESSAGE_KEYS, chainsTargetReachable, chainsEnemyPullTarget, chainsHasGrabbableWall, TOOLKIT_MESSAGE_KEYS, TOOLKIT_BREW_ACTION, toolkitStatusPercent, toolkitAvailableEnergy, TOOLKIT_ENERGIZE_COST, toolkitEnergizeMaxLevels, toolkitEnergizeOptions, ETHEREAL_CHAINS_TYPE_ID, CHAINS_CAST_ACTION, TOOLKIT_ENERGIZE_ACTION, TALISMAN_OF_FORESIGHT_TYPE_ID, TALISMAN_SCRY_ACTION } from './artifact-chains-toolkit'
import { monkEmpoweredOf } from './monk-energy'
import { MONK_UNARMED_ABILITY_ACTOR_TYPE_ID, MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID } from './monk-unarmed-ability'
import { itemAllowsBaseActions } from './item-actions'
import { pointsInTalent, effectiveStrength } from './talents'
import { momentumActivate } from './rogue-subclass'
import { weaponChargeCap, twinUpgradeLevel } from './subclass'
import { HEAVY_BLOW_ABILITY_BONUS, CHAR_INFINITE_ACCURACY, DAZE_DURATION, AMULET_TYPE_ID, REMAINS_ITEM_IDS, TIMEKEEPERS_HOURGLASS_TYPE_ID, LLOYDS_BEACON_TYPE_ID, SKELETON_KEY_TYPE_ID, SPELL_TYPE_IDS, AMULET_END_MESSAGE_KEY, AMULET_CONFIRM_OPTIONS, ARMOR_SEAL_TRANSFER_PREFIX, SEAL_GLYPH_CHOICE_PREFIX } from './engine-constants'
import { mobSurprisedBy } from './mob-specials'
import { readAscensionState } from './engine-ascension'
import { isClassArmor, classArmorType, applyClassArmorUpgrade, ARMOR_CHARGE_START, classArmorAbilities } from './class-armor'
import { CHALICE_LEVEL_CAP, chalicePrickMinDamage, chalicePrickMaxDamage, chalicePrickDeathChance, CHALICE_MESSAGE_KEYS, sandalsSeedKindForTypeId, sandalsCanUseSeed, sandalsFeedSeed, SANDALS_MESSAGE_KEYS, sandalsRootChargeRequirement, CHALICE_OF_BLOOD_TYPE_ID, CHALICE_PRICK_ACTION, SANDALS_OF_NATURE_TYPE_ID, SANDALS_FEED_ACTION, SANDALS_ROOT_ACTION } from './artifact-passives'
import { activatePlant, plantForSeed } from './plants'
import { CLERIC_BUFFS } from './cleric-spells'
import { terrainFlags, TerrainFlag } from './terrain'
import { itemLandingSurface } from './surfaces'
import { distanceMap, UNREACHABLE, ballistica, BallisticaFlags, type BallisticaResult } from './grid'
import { blastWaveOpenSpace } from './engine-geometry'
import { throwCharPlan } from './gladiator'
import { type HornAction, HORN_OF_PLENTY_TYPE_ID } from './artifact-horn'
import { ITEM_IDS } from './content-ids'
import { isDartType } from './darts'
import { UNSTABLE_SPELLBOOK_TYPE_ID, DRIED_ROSE_TYPE_ID } from './artifact-spellbook-rose'
import { hasMagicImmunity } from './magic-immunity'
import { BRAWLERS_STANCE_ACTOR_TYPE_ID, brawlersStanceComponent, brawlersStanceState, createBrawlersStanceActor, deactivateBrawlersStance, initialBrawlersStance, resetBrawlersStance } from './brawlers-stance'
import { equippedRingBonus } from './ring-bonus'
import { EXOTIC_POTION_BASE, EXOTIC_SCROLL_BASE, POTION_APPEARANCE_CLASSES, SCROLL_APPEARANCE_CLASSES, RING_APPEARANCE_CLASSES } from './item-appearance'

export function reconcileRingStrengthImpl(this: Engine): void {
    const hero = this.w.hero as Mutable<HeroState>
    const ringId = hero.equipment.ring
    const ring = ringId ? this.w.items.find(entry => entry.id === ringId) : undefined
    const raw = ring ? this.ringStrengthBonus(ring) : 0
    const desired = ring && !hasMagicImmunity(this.w.actors, hero.id) ? raw : 0
    const applied = hero.ringStrengthBonus ?? 0
    if (desired !== applied) {
      hero.strength = Math.max(1, hero.strength - applied + desired)
      hero.ringStrengthBonus = desired
    } else if (hero.ringStrengthBonus === undefined) hero.ringStrengthBonus = applied
  }

export function ringStrengthBonusImpl(this: Engine, item: ItemState): number {
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    return definition?.ring?.effect === 'might' ? equippedRingBonus(this.w, 'might') : 0
  }

/** `Armor.detachSeal` + `affixSeal` without the intermediate BrokenSeal item. */
export function transferArmorSealImpl(this: Engine, oldArmor: Mutable<ItemState>, newArmor: Mutable<ItemState>): void {
    const attachment = oldArmor.components.find(component => component.typeId === 'content:seal-attachment') as Mutable<ComponentState> | undefined
    requireRule(!!attachment, 'invalid-target', 'Old armor has no seal')
    const oldData = oldArmor.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
    const newData = newArmor.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
    const oldGlyph = oldData?.data.glyph
    ;(oldArmor.components as Mutable<ComponentState>[]).splice(oldArmor.components.indexOf(attachment), 1)
    ;(newArmor.components as Mutable<ComponentState>[]).push(attachment)
    if (Number(attachment.data.level ?? 0) > 0) (newArmor as Mutable<ItemState>).level += 1
    if (typeof oldGlyph === 'string') {
      if (newData) newData.data.glyph = oldGlyph
      if (oldData) oldData.data.glyph = null
    }
    this.emit('item', this.w.hero, null, { action: 'seal-transfer-equip', oldArmorId: oldArmor.id, newArmorId: newArmor.id, level: newArmor.level, glyph: newData?.data.glyph ?? null }, this.w.hero.pos, this.w.hero.pos)
  }

export function equipImpl(this: Engine, id: string, options: { readonly skipSealTransfer?: boolean } = {}): void {
    const item = this.owned(id); const slot = this.dep.equipmentSlot(item)
    requireRule(slot && item.location.kind === 'inventory', 'invalid-target', 'Item cannot be equipped')
    const previousId = this.w.hero.equipment[slot]
    if (previousId) {
      const previous = this.owned(previousId)
      requireRule(!previous.cursed, 'invalid-target', 'Cursed equipment cannot be removed')
      // `Armor.equip`: a removed armor's affixed seal offers a transfer prompt.
      if (slot === 'armor' && !options.skipSealTransfer) {
        const oldAttachment = previous.components.find(component => component.typeId === 'content:seal-attachment')
        const newArmor = item.components.find(component => component.typeId === 'content:armor')
        const newAttachment = item.components.find(component => component.typeId === 'content:seal-attachment')
        const oldArmorData = previous.components.find(component => component.typeId === 'content:armor')
        const canTransfer = !!oldAttachment && !!newArmor && !newAttachment && item.cursedKnown && !item.cursed
          && (oldArmorData?.data.glyph == null || newArmor?.data.glyph == null)
        if (canTransfer) {
          const requestId = `${ARMOR_SEAL_TRANSFER_PREFIX}|${previous.id}|${item.id}`
          this.w.phase = { kind: 'awaiting-selection', request: {
            kind: 'confirmation', requestId, options: ['yes', 'no'], cancel: 'allowed',
            messageKey: 'items.armor.armor.seal_transfer',
            messageKeys: ['items.armor.armor.seal_transfer_yes', 'items.armor.armor.seal_transfer_no'],
          } }
          this.emit('item', this.w.hero, null, { action: 'seal-transfer-prompt', requestId, oldArmorId: previous.id, newArmorId: item.id }, this.w.hero.pos, this.w.hero.pos)
          return
        }
      }
      // `CloakOfShadows.doUnequip(hero, collect = true)` runs when a new
      // artifact replaces the cloak in the artifact slot.
      this.handleCloakEquipmentChange(previous, true)
      this.handleHourglassEquipmentChange(previous)
      previous.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: null }; this.w.hero.inventory.push(previous.id)
    }
    this.w.hero.inventory = this.w.hero.inventory.filter(v => v !== id); this.w.hero.equipment[slot] = id
    item.location = { kind: 'equipped', ownerId: this.w.hero.id, slot }; item.cursedKnown = true
    // `AlchemistsToolkit.doEquip` (L204-L212): every equip restarts the warm-up
    // at 101, which `kitEnergy.act` then turns into 100 and cools down.
    if (item.typeId === ALCHEMISTS_TOOLKIT_TYPE_ID) {
      const artifact = this.artifactComponent(item)
      if (artifact) artifact.data.warmUpDelay = TOOLKIT_WARM_UP_ON_EQUIP
    }
    if ((slot === 'weapon' || slot === 'armor') && !item.identified && pointsInTalent(this.w.hero.talents, 'veterans-intuition') >= 2) { item.identified = true; this.emit('item', this.w.hero, null, { action: 'veterans-intuition', itemId: item.id, typeId: item.typeId }) }
    if (slot === 'weapon' && !item.identified && pointsInTalent(this.w.hero.talents, 'adventurers-intuition') >= 2) { item.identified = true; this.emit('item', this.w.hero, null, { action: 'adventurers-intuition', itemId: item.id, typeId: item.typeId }) }
    if (slot === 'ring' && !item.identified && pointsInTalent(this.w.hero.talents, 'thiefs-intuition') >= 2) { item.identified = true; this.emit('item', this.w.hero, null, { action: 'thiefs-intuition', itemId: item.id, typeId: item.typeId }) }
    this.applyTwinUpgrades(this.w.hero)
    const weaponDefinition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (this.w.hero.heroClass === 'duelist' && weaponDefinition?.weapon?.weaponClass === 'melee' && this.w.hero.weaponCharges === undefined) { (this.w.hero as Mutable<HeroState>).weaponCharges = 2; (this.w.hero as Mutable<HeroState>).weaponPartialCharge = 0 }
    let equipCost = this.dep.actionDelay(this.w.hero, 'equip', this.w) + (previousId ? 1 : 0)
    const swift = pointsInTalent(this.w.hero.talents, 'swift-equip')
    if (swift > 0 && (this.w.hero.swiftEquipCooldown ?? 0) <= this.w.scheduler.now) {
      equipCost = 0
      ;(this.w.hero as Mutable<HeroState>).swiftEquipCooldown = this.w.scheduler.now + 20
      this.emit('buff', this.w.hero, null, { action: 'swift-equip' }, this.w.hero.pos, this.w.hero.pos)
    }
    this.syncCrossbowCharge()
    if (slot === 'ring') this.reconcileRingStrength()
    this.spend(this.w.hero, equipCost); this.emit('item', this.w.hero, null, { action: 'equip', itemId: id, slot })
  }

export function imbueWandImpl(this: Engine, wandId: string): void {
    const hero = this.w.hero
    const staffId = hero.equipment.weapon
    const staff = staffId ? this.w.items.find(entry => entry.id === staffId) : undefined
    requireRule(!!staff && staff.typeId === 'item:mages-staff', 'invalid-target', 'MagesStaff must be equipped')
    const wand = this.w.items.find(entry => entry.id === wandId)
    const wandDefinition = wand ? this.dep.definitions.get(wand.typeId) as ItemDefinition | undefined : undefined
    requireRule(!!wand && wand.location.kind === 'inventory' && wandDefinition?.wand !== undefined, 'invalid-target', 'A carried wand is required')
    requireRule(wand!.id !== staff!.id, 'invalid-target', 'Cannot imbue a staff with itself')
    const oldWand = staff!.imbuedWand
    const preservation = pointsInTalent(hero.talents, 'wand-preservation')
    if (oldWand && preservation > 0) {
      const recover = preservation >= 2 ? hero.wandPreservationLevel !== hero.level : hero.wandPreservationLevel === undefined
      if (recover) {
        const id = `item:${this.saveData.payload.nextItemSequence++}`
        const recovered = clone(this.dep.createItem(oldWand, id, { kind: 'inventory', ownerId: hero.id, containerId: null }, 1)) as Mutable<ItemState>
        recovered.level = 0
        const container = this.containerFor(recovered)
        requireRule(container !== undefined, 'unimplemented', 'No bag has room for the recovered wand')
        recovered.location = { kind: 'inventory', ownerId: hero.id, containerId: container }
        this.w.items.push(recovered); hero.inventory.push(recovered.id)
        ;(hero as Mutable<HeroState>).wandPreservationLevel = hero.level
        this.emit('item', hero, null, { action: 'wand-preservation', itemId: recovered.id, typeId: oldWand })
      }
    }
    hero.inventory = hero.inventory.filter(entry => entry !== wand!.id)
    this.w.items = this.w.items.filter(entry => entry.id !== wand!.id)
    ;(staff as Mutable<ItemState>).imbuedWand = wand!.typeId
    ;(staff as Mutable<ItemState>).level = Math.max(staff!.level, wand!.level)
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'imbue-wand', itemId: staff!.id, typeId: wand!.typeId })
  }

/**
 * `MonkEnergy.DragonKick`'s `WandOfBlastWave.throwChar(enemy, trajectory, 6,
 * true, false, hero)`. The trajectory starts at the enemy and runs along the
 * hero->enemy ray past them. Returns the untrimmed trajectory distance, which
 * upstream uses for the extra `Paralysis` duration (not the distance actually
 * travelled).
 */
function dragonKickThrow(engine: Engine, target: Mutable<CharState>): number {
  const hero = engine.w.hero
  const world = engine.ballisticaWorld()
  const aim = ballistica(hero.pos, target.pos, BallisticaFlags.STOP_TARGET, world)
  const end = aim.path[aim.path.length - 1]!
  const trajectory = ballistica(aim.collisionPos, end, BallisticaFlags.PROJECTILE, world)
  const map = engine.map()
  const openSpace = blastWaveOpenSpace(map.width, map.height, map.solid)
  const plan = throwCharPlan({
    dist: trajectory.dist,
    occupiedAt: index => {
      const cell = trajectory.path[index]
      return cell !== undefined && cell !== target.pos && engine.charAtCell(cell) !== null
    },
    openSpaceAt: index => {
      const cell = trajectory.path[index]
      return cell !== undefined && openSpace[cell] === true
    },
  }, {
    power: 6,
    boss: engine.charProperties(target).includes('BOSS'),
    rooted: target.rooted,
    immovable: engine.charProperties(target).includes('IMMOVABLE'),
    large: engine.charProperties(target).includes('LARGE'),
  })
  if (plan.moved) {
    const destination = trajectory.path[plan.distance]
    if (destination !== undefined) {
      engine.resolveBlastPush({
        character: target, from: target.pos, destination,
        distance: plan.distance, collided: plan.collided, collideDmg: true, closeDoors: true,
      })
    }
  }
  return trajectory.dist
}

/** `Buff.affect(enemy, Paralysis.class, Math.min(6, trajectory.dist))`. */
function addDragonKickParalysis(engine: Engine, target: Mutable<CharState>, distance: number): void {
  if (distance <= 0 || !engine.charAlive(target)) return
  const extra = Math.max(0, Math.round(Math.min(6, distance)))
  // `throwChar` has already applied its collision `prolong(1 + dist/2)` as a
  // maximum against the current duration. `Buff.affect` then spends (adds) the
  // extra duration on top, so an existing paralysis is extended rather than
  // replaced.
  target.paralysed += extra
  engine.emit('buff', target, null, { action: 'paralysis', turns: target.paralysed }, target.pos, target.pos)
}

export function monkAbilityImpl(this: Engine, ability: 'flurry' | 'focus' | 'dash' | 'dragon-kick' | 'meditate', cell?: Cell): void {
    const hero = this.w.hero
    requireRule(hero.subclass === 'monk', 'unimplemented', 'Only the Monk can use monk abilities')
    const cost = { flurry: 1, focus: 2, dash: 3, 'dragon-kick': 4, meditate: 5 }[ability]
    requireRule((hero.innerEnergy ?? 0) >= cost, 'invalid-target', 'Not enough inner energy')
    const empowered = monkEmpoweredOf(hero)
    const spend = (amount: number) => { ;(hero as Mutable<HeroState>).innerEnergy = Math.max(0, (hero.innerEnergy ?? 0) - amount) }
    if (ability === 'focus') {
      requireRule((hero.monkFocusUntil ?? 0) <= this.w.scheduler.now, 'invalid-target', 'Focus is already active')
      ;(hero as Mutable<HeroState>).monkFocusUntil = this.w.scheduler.now + 10
      spend(cost); this.spend(hero, 1)
      this.emit('buff', hero, null, { action: 'monk-focus' }, hero.pos, hero.pos)
      return
    }
    if (ability === 'meditate') {
      this.cleanseActor(hero)
      spend(cost)
      if (empowered) { const heal = Math.round((hero.ht - hero.hp) / 5); if (heal > 0) { hero.hp = Math.min(hero.ht, hero.hp + heal); this.emit('heal', hero, hero, { amount: heal, action: 'monk-meditate' }) } }
      this.spend(hero, 5)
      this.emit('buff', hero, null, { action: 'monk-meditate', empowered }, hero.pos, hero.pos)
      return
    }
    requireRule(cell !== undefined && this.validCell(cell), 'invalid-target', 'Monk ability needs a target cell')
    if (ability === 'dash') {
      requireRule(!hero.rooted, 'invalid-target', 'Hero is rooted')
      const range = empowered ? 8 : 4
      requireRule(this.distance(hero.pos, cell!) <= range && this.map().passable[cell!] && !this.occupied(hero.id).includes(cell!), 'invalid-target', 'Invalid dash target')
      this.move(hero, cell!)
      spend(cost); this.spend(hero, 1)
      this.emit('move', hero, null, { action: 'monk-dash' }, hero.previousPos, cell!)
      return
    }
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.alignment === 'enemy' && mob.levelId === this.w.currentLevelId && mob.pos === cell)
    requireRule(!!target && !!this.map().heroFov[cell!], 'invalid-target', 'No visible enemy')
    if (ability === 'flurry') {
      requireRule((hero.monkFlurryCooldownUntil ?? 0) <= this.w.scheduler.now, 'invalid-target', 'Flurry is on cooldown')
      requireRule(this.distance(hero.pos, target!.pos) <= 1, 'invalid-target', 'Flurry target must be adjacent')
      // `MonkEnergy.Flurry`: attach before the first strike so both attacks use
      // the STR-only unarmed roll; an empowered flurry keeps the enchantment.
      this.upsertTimedBuff(hero, MONK_UNARMED_ABILITY_ACTOR_TYPE_ID, MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID, 1, { empowered })
      try {
        this.attack(hero, target as Mutable<CharState>, 1.5, 1000)
        if (target!.hp > 0) this.attack(hero, target as Mutable<CharState>, 1.5, 1000)
      } finally {
        this.removeBuffType(hero, MONK_UNARMED_ABILITY_ACTOR_TYPE_ID)
      }
      ;(hero as Mutable<HeroState>).monkFlurryCooldownUntil = this.w.scheduler.now + 1
      spend(cost); this.spend(hero, 1)
      this.emit('attack', hero, target, { hit: true, weaponAbility: 'monk-flurry' }, hero.pos, target!.pos)
      return
    }
    requireRule(this.distance(hero.pos, target!.pos) <= 1, 'invalid-target', 'Dragon kick target must be adjacent')
    // Dragon Kick never attaches `FlurryEmpowerTracker`, so even an empowered
    // kick uses the plain unarmed roll and loses the weapon enchantment.
    this.upsertTimedBuff(hero, MONK_UNARMED_ABILITY_ACTOR_TYPE_ID, MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID, 1, { empowered: false })
    const oldPos = target!.pos
    try {
      this.attack(hero, target as Mutable<CharState>, empowered ? 9 : 6, 1000)
    } finally {
      this.removeBuffType(hero, MONK_UNARMED_ABILITY_ACTOR_TYPE_ID)
    }
    if (oldPos === target!.pos) {
      const throwDistance = dragonKickThrow(this, target as Mutable<CharState>)
      addDragonKickParalysis(this, target as Mutable<CharState>, throwDistance)
    }
    spend(cost); this.spend(hero, 1)
    this.emit('attack', hero, target, { hit: true, weaponAbility: 'monk-dragon-kick', empowered }, hero.pos, target!.pos)
    if (empowered) {
      // `MonkEnergy.DragonKick`: every other adjacent enemy is thrown too. The
      // upstream paralysis guard checks the primary target's `isActive()`, not
      // the splashed character's, so keep that quirk.
      const targetAlive = this.charAlive(target as Mutable<CharState>)
      for (const mob of this.w.mobs) {
        if (mob.id === target!.id || !mob.active || mob.hp <= 0 || mob.alignment !== 'enemy' || mob.levelId !== this.w.currentLevelId) continue
        if (this.distance(hero.pos, mob.pos) > 1) continue
        const throwDistance = dragonKickThrow(this, mob as Mutable<CharState>)
        if (targetAlive) addDragonKickParalysis(this, mob as Mutable<CharState>, throwDistance)
      }
    }
  }

export function freerunImpl(this: Engine): void {
    const hero = this.w.hero
    requireRule(hero.subclass === 'freerunner', 'unimplemented', 'Only the Freerunner can start running')
    const buff = this.momentumActor(hero)
    requireRule(!!buff, 'invalid-target', 'No momentum')
    const state = this.readMomentum(buff!)
    requireRule(state.stacks > 0, 'invalid-target', 'No momentum')
    const result = momentumActivate(state)
    this.writeMomentum(buff!, result.state)
    // Momentum.doAction does not spend a turn; only the counters change.
    this.emit('buff', hero, null, { action: 'freerun', turns: result.state.freerunTurns, cooldown: result.state.freerunCooldown, burst: result.burstSpeckCount }, hero.pos, hero.pos)
  }

export function berserkImpl(this: Engine): void {
    const hero = this.w.hero
    requireRule(hero.subclass === 'berserker', 'unimplemented', 'Only the Berserker can berserk')
    requireRule((hero.rage ?? 0) >= 100, 'invalid-target', 'Rage must be at least 100')
    requireRule((hero.berserkUntil ?? 0) <= this.w.scheduler.now, 'invalid-target', 'Already berserking')
    requireRule((hero.berserkRecoveringUntil ?? 0) <= this.w.scheduler.now, 'invalid-target', 'Berserk is recovering')
    const armorId = hero.equipment.armor
    const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
    const base = 8 + 2 * (armor?.level ?? 0)
    const multiplier = 1 + 2 * Math.pow(1 - hero.hp / hero.ht, 3) * Math.max(1, (hero.rage ?? 100) / 100)
    const shield = Math.round(base * multiplier)
    hero.shielding += shield
    ;(hero as Mutable<HeroState>).rage = 0
    ;(hero as Mutable<HeroState>).rageLossBuffer = 0
    ;(hero as Mutable<HeroState>).berserkUntil = this.w.scheduler.now + 10
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'berserk', shielding: shield }, hero.pos, hero.pos)
  }

export function sealTransferImpl(this: Engine): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'runic-transference')
    requireRule(points > 0, 'unimplemented', 'Hero has no Runic Transference talent')
    const seal = this.w.items.find(entry => entry.typeId === 'item:broken-seal' && entry.location.kind === 'inventory' && entry.location.ownerId === hero.id)
    const sealData = seal?.components.find(component => component.typeId === 'content:seal')
    const armorId = hero.equipment.armor
    const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
    const armorData = armor?.components.find(component => component.typeId === 'content:armor')
    requireRule(!!seal && !!sealData && !!armor && !!armorData, 'invalid-target', 'Broken Seal and armor are required')
    const sealGlyph = sealData!.data.glyph
    const armorGlyph = armorData!.data.glyph
    if (armorGlyph && !sealGlyph) sealData!.data.glyph = armorGlyph
    else if (sealGlyph && !armorGlyph) { armorData!.data.glyph = sealGlyph; sealData!.data.glyph = null }
    else requireRule(false, 'invalid-target', 'No glyph can be transferred')
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'seal-transfer', glyph: sealData!.data.glyph ?? armorData!.data.glyph ?? null })
  }

/**
 * `Armor.execute(AC_DETACH)`: remove the affixed `BrokenSeal` into the bag.
 * The glyph follows the seal only with Runic Transference (the port has no
 * glyph-rarity table, so any point counts as transferable); otherwise the
 * armor keeps the glyph. A +1 seal degrades the armor on detach.
 */
export function sealDetachImpl(this: Engine): void {
    const hero = this.w.hero
    const armorId = hero.equipment.armor
    const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
    const attachment = armor?.components.find(component => component.typeId === 'content:seal-attachment') as Mutable<ComponentState> | undefined
    requireRule(!!armor && !!attachment, 'invalid-target', 'No affixed Broken Seal')
    const armorData = armor!.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
    requireRule(!!armorData, 'invalid-target', 'Affixed armor is missing its armor data')
    const canTransfer = pointsInTalent(hero.talents, 'runic-transference') > 0 && typeof armorData!.data.glyph === 'string'
    const glyph = canTransfer ? armorData!.data.glyph as string : null
    if (canTransfer) armorData!.data.glyph = null
    ;(armor as Mutable<ItemState>).components = armor!.components.filter(component => component !== attachment) as Mutable<ItemState>['components']
    const sealLevel = Math.max(0, Number(attachment!.data.level ?? 0))
    if (sealLevel > 0 && armor!.level > 0) (armor as Mutable<ItemState>).level -= 1
    const id = this.nextItemId()
    const seal = this.dep.createItem('item:broken-seal' as ContentId, id, { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, { level: sealLevel }) as Mutable<ItemState>
    const sealComponent = seal.components.find(component => component.typeId === 'content:seal')
    if (sealComponent) sealComponent.data.glyph = glyph
    const container = this.containerFor(seal)
    if (container !== undefined) {
      seal.location = { kind: 'inventory', ownerId: hero.id, containerId: container ?? null }
      this.w.items.push(seal); hero.inventory.push(seal.id)
    } else {
      seal.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: hero.pos }
      this.w.items.push(seal)
    }
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'seal-detach', armorId: armor!.id, sealId: seal.id, glyph, level: sealLevel }, hero.pos, hero.pos)
  }

/**
 * `BrokenSeal.AC_AFFIX` + `Armor.affixSeal`: attach the carried seal to the
 * equipped armor. A +1 seal bumps the armor level; a seal glyph inscribes the
 * armor. The upstream "choose which glyph wins" window is not modelled, so two
 * different non-null glyphs are refused instead.
 */
export function sealAffixImpl(this: Engine): void {
    const hero = this.w.hero
    const seal = this.w.items.find(entry => entry.typeId === 'item:broken-seal'
      && entry.location.kind === 'inventory' && entry.location.ownerId === hero.id) as Mutable<ItemState> | undefined
    requireRule(!!seal, 'invalid-target', 'A Broken Seal must be carried')
    const armorId = hero.equipment.armor
    const armor = armorId ? this.w.items.find(entry => entry.id === armorId) as Mutable<ItemState> | undefined : undefined
    const armorData = armor?.components.find(component => component.typeId === 'content:armor') as Mutable<ComponentState> | undefined
    requireRule(!!armor && !!armorData, 'invalid-target', 'Equip an armor to affix the seal')
    requireRule(!armor!.components.some(component => component.typeId === 'content:seal-attachment'), 'invalid-target', 'The armor already has a seal')
    requireRule(armor!.cursedKnown, 'invalid-target', 'The armor must be identified first')
    const sealGlyph = seal!.components.find(component => component.typeId === 'content:seal')?.data.glyph
    const armorGlyph = armorData!.data.glyph
    if (typeof sealGlyph === 'string' && typeof armorGlyph === 'string' && sealGlyph !== armorGlyph) {
      const requestId = `${SEAL_GLYPH_CHOICE_PREFIX}|${armor!.id}|${seal!.id}`
      this.w.phase = { kind: 'awaiting-selection', request: {
        kind: 'confirmation', requestId, options: ['armor', 'seal'], cancel: 'allowed',
        messageKey: 'items.brokenseal.choose_title',
      } }
      this.emit('item', hero, null, { action: 'seal-glyph-choice', requestId, armorGlyph, sealGlyph }, hero.pos, hero.pos)
      return
    }
    ;(armor!.components as Mutable<ComponentState>[]).push({
      typeId: 'content:seal-attachment', version: 1,
      data: { itemTypeId: 'item:broken-seal', level: Math.max(0, seal!.level), levelKnown: true, cursedKnown: true, glyph: typeof sealGlyph === 'string' ? sealGlyph : null },
    })
    if (seal!.level > 0) (armor as Mutable<ItemState>).level += 1
    if (typeof sealGlyph === 'string') armorData!.data.glyph = sealGlyph
    hero.inventory = hero.inventory.filter(entry => entry !== seal!.id)
    this.w.items = this.w.items.filter(entry => entry.id !== seal!.id)
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'seal-affix', armorId: armor!.id, level: armor!.level, glyph: armorData!.data.glyph ?? null }, hero.pos, hero.pos)
  }

export function spiritRingLevelImpl(this: Engine, effect: string): number {
    const hero = this.w.hero
    if ((hero.spiritFormUntil ?? 0) <= this.w.scheduler.now || !hero.spiritFormItemId) return 0
    const item = this.w.items.find(entry => entry.id === hero.spiritFormItemId)
    const definition = item ? this.dep.definitions.get(item.typeId) as ItemDefinition | undefined : undefined
    return definition?.ring?.effect === effect ? pointsInTalent(hero.talents, 'spirit-form') : 0
  }

/** `RingOfEnergy.artifactChargeMultiplier`: Energy ring then Light Cloak (non-Rogue). */
export function artifactChargeMultiplierImpl(this: Engine): number {
    let bonus = Math.fround(this.armorChargeMultiplier())
    const lightCloak = pointsInTalent(this.w.hero.talents, 'light-cloak')
    if (this.w.hero.heroClass !== 'rogue' && lightCloak > 0) {
      bonus = Math.fround(bonus * Math.fround(1 + Math.fround(Math.fround(0.2 * lightCloak) / 3)))
    }
    return bonus
  }

export function armorChargeMultiplierImpl(this: Engine): number {
    if (hasMagicImmunity(this.w.actors, this.w.hero.id)) return 1
    const ringId = this.w.hero.equipment.ring
    const ring = ringId ? this.w.items.find(entry => entry.id === ringId) : undefined
    const definition = ring ? this.dep.definitions.get(ring.typeId) as ItemDefinition | undefined : undefined
    return definition?.ring?.effect === 'energy' ? Math.pow(1.175, 1 + Math.max(0, ring!.level ?? 0) + this.spiritRingLevel('energy')) : 1
  }

export function artifactIsRechargingImpl(this: Engine): boolean {
    const artifactId = this.w.hero.equipment.artifact
    const artifact = artifactId ? this.w.items.find(entry => entry.id === artifactId) : undefined
    const stats = artifact ? (this.dep.definitions.get(artifact.typeId) as ItemDefinition | undefined)?.artifact : undefined
    const data = artifact ? this.artifactComponent(artifact) : undefined
    if (artifact && stats && data) return Number(data.data.charge ?? 0) < this.artifactChargeCap(stats, artifact.level)
    const wand = this.w.items.find(entry => entry.typeId.startsWith('item:wand-') && entry.location.kind === 'inventory' && entry.location.ownerId === this.w.hero.id)
    const wandDefinition = wand ? (this.dep.definitions.get(wand.typeId) as ItemDefinition | undefined)?.wand : undefined
    return !!wand && !!wandDefinition && (wand.charges ?? 0) < wandDefinition.maxCharges
  }

export function gainWeaponChargeImpl(this: Engine, hero: Mutable<HeroState>, amount: number): void {
    const cap = weaponChargeCap(hero.level, hero.subclass === 'champion')
    let charge = hero.weaponCharges ?? 2
    let partial = hero.weaponPartialCharge ?? 0
    partial += amount
    while (partial >= 1 && charge < cap) { charge++; partial-- }
    if (charge >= cap) partial = 0
    hero.weaponCharges = charge; hero.weaponPartialCharge = partial
  }

/**
 * `Weapon.Augment` factors: `SPEED(0.7f)`, `DAMAGE(1.5f)`, `NONE(1.0f)`. The
 * ability formulas scale both the weapon damage roll and the flat ability
 * boost through `Augment.damageFactor`.
 */
function abilityDamageFactor(weapon: Mutable<ItemState>): number {
  const augment = weapon.components.find(component => component.typeId === 'content:weapon')?.data.augment
  return augment === 'damage' ? 1.5 : augment === 'speed' ? 0.7 : 1
}

/** `Weapon.augment.damageFactor` for ability formulas that start from weaponDamage. */
function abilityWeaponDamage(this: Engine, weapon: Mutable<ItemState>): { readonly min: number; readonly max: number } {
  const base = weaponDamage(weapon.typeId, weaponEffectiveLevel(weapon))
  const factor = abilityDamageFactor(weapon)
  return factor === 1 ? base : { min: Math.round(base.min * factor), max: Math.round(base.max * factor) }
}

export function weaponAbilityImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.heroClass === 'duelist', 'unimplemented', 'Only the Duelist can use weapon abilities')
    const weaponId = hero.equipment.weapon
    const weapon = weaponId ? this.w.items.find(entry => entry.id === weaponId) : undefined
    const definition = weapon ? this.dep.definitions.get(weapon.typeId) as ItemDefinition | undefined : undefined
    requireRule(!!weapon && !!definition?.weapon, 'invalid-target', 'No melee weapon equipped')
    const abilityType = weapon!.typeId
    requireRule(abilityType === 'item:dagger' || abilityType === 'item:dirk' || abilityType === 'item:assassins-blade'
      || abilityType === 'item:shortsword' || abilityType === 'item:worn-shortsword' || abilityType === 'item:sword'
      || abilityType === 'item:cudgel' || abilityType === 'item:handaxe' || abilityType === 'item:mace'
      || abilityType === 'item:battleaxe' || abilityType === 'item:warhammer' || abilityType === 'item:rapier'
      || abilityType === 'item:katana' || abilityType === 'item:round-shield' || abilityType === 'item:greatshield'
      || abilityType === 'item:spear' || abilityType === 'item:glaive' || abilityType === 'item:gloves'
      || abilityType === 'item:sai' || abilityType === 'item:gauntlet' || abilityType === 'item:longsword'
      || abilityType === 'item:greatsword' || abilityType === 'item:quarterstaff' || abilityType === 'item:scimitar'
      || abilityType === 'item:whip' || abilityType === 'item:flail' || abilityType === 'item:sickle'
      || abilityType === 'item:war-scythe' || abilityType === 'item:greataxe' || abilityType === 'item:crossbow'
      || abilityType === 'item:runic-blade', 'unimplemented', 'This weapon ability is not implemented')
    const effectiveWeaponLevel = weaponEffectiveLevel(weapon!)
    const heavyBlowBase = HEAVY_BLOW_ABILITY_BONUS[abilityType]
    let heavyBlowTarget: Mutable<MobState> | undefined
    if (heavyBlowBase !== undefined) {
      // `MeleeWeapon.execute` checks STRReq before targeting; a failed check
      // must not spend a charge or an action. Validate the target before the
      // shared charge/talent bookkeeping so an invalid target is also free.
      const requirement = weaponStrengthRequirement(weapon!)
      requireRule(effectiveStrength(hero) >= requirement, 'invalid-target', `Heavy blow requires ${requirement} strength`)
      heavyBlowTarget = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell && mob.alignment === 'enemy')
      // `Mace.heavyBlowAbility`: no target, charmed by it, or outside hero FOV.
      requireRule(!!heavyBlowTarget && !!this.map().heroFov[heavyBlowTarget.pos] && !this.isCharmedBy(hero.id, heavyBlowTarget.id), 'invalid-target', 'Heavy blow target must be a visible enemy')
      // `Hero.canAttack`: adjacent always, otherwise weapon reach + line of sight.
      requireRule(this.heroCanAttack(heavyBlowTarget!), 'invalid-target', 'Heavy blow target is out of reach')
    }
    // `Crossbow.duelistAbility`: charging while already charged is refused before
    // any charge is spent.
    if (abilityType === 'item:crossbow') requireRule(hero.crossbowCharged !== true, 'invalid-target', 'Charged shot is already active')
    const freeCleave = (abilityType === 'item:shortsword' || abilityType === 'item:worn-shortsword' || abilityType === 'item:sword' || abilityType === 'item:longsword' || abilityType === 'item:greatsword') && (hero.cleaveFreeUntil ?? 0) > this.w.scheduler.now
    requireRule((hero.weaponCharges ?? 0) >= (freeCleave ? 0 : 1), 'invalid-target', 'No weapon charge')
    requireRule(!hero.rooted, 'invalid-target', 'Hero is rooted')
    const varied = pointsInTalent(hero.talents, 'varied-charge')
    if (varied > 0 && hero.lastWeaponAbility && hero.lastWeaponAbility !== abilityType) this.gainWeaponCharge(hero, [0.17, 0.33, 0.5][Math.min(2, varied - 1)]!)
    const counter = pointsInTalent(hero.talents, 'counter-ability')
    if (counter > 0 && (hero.counterAbilityUntil ?? 0) > this.w.scheduler.now) {
      this.gainWeaponCharge(hero, [0.38, 0.77, 1.13, 1.5][Math.min(3, counter - 1)]!)
      ;(hero as Mutable<HeroState>).counterAbilityUntil = undefined
      this.emit('buff', hero, null, { action: 'counter-ability', charge: hero.weaponCharges ?? 0 }, hero.pos, cell)
    }
    ;(hero as Mutable<HeroState>).lastWeaponAbility = abilityType
    ;(hero as Mutable<HeroState>).lastWeaponAbilityAt = this.w.scheduler.now
    if (abilityType === 'item:dagger' || abilityType === 'item:dirk' || abilityType === 'item:assassins-blade') {
      requireRule(this.validCell(cell) && this.map().heroFov[cell] && this.map().passable[cell] && !this.occupied(hero.id).includes(cell), 'invalid-target', 'Dagger ability target must be a free visible cell')
      const sneakRange = abilityType === 'item:assassins-blade' ? 3 : abilityType === 'item:dirk' ? 4 : 5
      requireRule(this.distance(hero.pos, cell) <= sneakRange, 'invalid-target', 'Dagger ability target is too far')
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      const from = hero.pos
      this.move(hero, cell)
      ;(hero as Mutable<HeroState>).invisible = Math.max(hero.invisible, 2 + effectiveWeaponLevel)
      this.spend(hero, 1)
      this.emit('move', hero, null, { action: 'weapon-ability', ability: 'dagger-sneak' }, from, cell)
      return
    }
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell && mob.alignment === 'enemy')
    if (abilityType === 'item:crossbow') {
      // `Crossbow.duelistAbility`: Buff.affect(ChargedShot), operate, hero.next().
      // The ability itself spends no time (hero.next does not advance the clock).
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      ;(hero as Mutable<HeroState>).crossbowCharged = true
      this.spend(hero, 0)
      this.emit('buff', hero, null, { action: 'charged-shot', crossbowLevel: Math.max(0, effectiveWeaponLevel) }, hero.pos, hero.pos)
      return
    }
    if (abilityType === 'item:greataxe') {
      requireRule(hero.hp / hero.ht < 0.5, 'invalid-target', 'Greataxe execute requires below half HP')
      requireRule(!!target && !!this.map().heroFov[cell] && this.distance(hero.pos, cell) <= (definition!.weapon.reach ?? 1), 'invalid-target', 'Greataxe target must be in reach')
      const damage = abilityWeaponDamage.call(this, weapon!)
      const boost = 15 + 2 * effectiveWeaponLevel
      const amount = this.random.Int(damage.min + boost, damage.max + boost + 1)
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      this.damage(target!, amount, hero)
      this.emit('attack', hero, target, { hit: true, damage: amount, weaponAbility: 'execute' }, hero.pos, target!.pos)
      this.spend(hero, 1)
      return
    }
    if (abilityType === 'item:sai' || abilityType === 'item:gauntlet') {
      requireRule(!!target && !!this.map().heroFov[cell] && this.distance(hero.pos, cell) <= 1, 'invalid-target', 'Sai target must be adjacent')
      const damage = abilityWeaponDamage.call(this, weapon!)
      const boost = abilityType === 'item:gauntlet' ? 5 + effectiveWeaponLevel : 4 + effectiveWeaponLevel
      const amount = this.random.Int(damage.min + boost, damage.max + boost + 1)
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      this.damage(target!, amount, hero)
      this.emit('attack', hero, target, { hit: true, damage: amount, weaponAbility: 'combo-strike' }, hero.pos, target!.pos)
      this.spend(hero, 1)
      return
    }
    if (abilityType === 'item:sickle' || abilityType === 'item:war-scythe') {
      requireRule(!!target && !!this.map().heroFov[cell] && this.distance(hero.pos, cell) <= 1, 'invalid-target', 'Sickle target must be adjacent')
      const bleed = Math.round(30 + 4.5 * effectiveWeaponLevel)
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      this.addBuff(target!, 'bleeding', bleed)
      this.emit('attack', hero, target, { hit: true, damage: 0, weaponAbility: 'harvest', bleeding: bleed }, hero.pos, target!.pos)
      this.spend(hero, 1)
      return
    }
    if (abilityType === 'item:flail') {
      const spins = (hero.flailSpinUntil ?? 0) > this.w.scheduler.now ? (hero.flailSpins ?? 0) : 0
      requireRule(spins < 3, 'invalid-target', 'Flail spin limit reached')
      if (spins === 0) (hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      ;(hero as Mutable<HeroState>).flailSpins = spins + 1
      ;(hero as Mutable<HeroState>).flailSpinUntil = this.w.scheduler.now + 3
      this.spend(hero, 0)
      this.emit('buff', hero, null, { action: 'weapon-flail-spin', spins: spins + 1 }, hero.pos, hero.pos)
      return
    }
    if (abilityType === 'item:whip') {
      const reach = definition!.weapon.reach ?? 3
      const targets = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.alignment === 'enemy' && this.map().heroFov[mob.pos] && this.distance(hero.pos, mob.pos) <= reach)
      requireRule(targets.length > 0, 'invalid-target', 'No enemy in whip reach')
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      for (const mob of targets) this.attack(hero, mob as Mutable<CharState>, 1, 1000)
      this.spend(hero, 1)
      this.emit('attack', hero, null, { hit: true, weaponAbility: 'whip-sweep', targets: targets.length }, hero.pos, null)
      return
    }
    if (abilityType === 'item:quarterstaff' || abilityType === 'item:scimitar') {
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      ;(hero as Mutable<HeroState>).defensiveStanceUntil = this.w.scheduler.now + 3 + effectiveWeaponLevel
      this.spend(hero, 0)
      this.emit('buff', hero, null, { action: 'weapon-defensive-stance', turns: 3 + effectiveWeaponLevel }, hero.pos, hero.pos)
      return
    }
    if (abilityType === 'item:spear' || abilityType === 'item:glaive') {
      requireRule(!!target && !!this.map().heroFov[cell] && this.distance(hero.pos, cell) >= 2 && this.distance(hero.pos, cell) <= (definition!.weapon.reach ?? 2), 'invalid-target', 'Spear target must be non-adjacent and in reach')
      const damage = abilityWeaponDamage.call(this, weapon!)
      const boost = abilityType === 'item:glaive' ? 12 + Math.round(2.5 * effectiveWeaponLevel) : 9 + Math.round(2 * effectiveWeaponLevel)
      const amount = this.random.Int(damage.min + boost, damage.max + boost + 1)
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      this.damage(target!, amount, hero)
      this.emit('attack', hero, target, { hit: true, damage: amount, weaponAbility: 'spike' }, hero.pos, target!.pos)
      this.spend(hero, 1)
      return
    }
    if (abilityType === 'item:gloves') {
      requireRule(!!target && !!this.map().heroFov[cell] && this.distance(hero.pos, cell) <= 1, 'invalid-target', 'Gloves target must be adjacent')
      const damage = abilityWeaponDamage.call(this, weapon!)
      const boost = 3 + effectiveWeaponLevel
      const amount = this.random.Int(damage.min + boost, damage.max + boost + 1)
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      this.damage(target!, amount, hero)
      this.emit('attack', hero, target, { hit: true, damage: amount, weaponAbility: 'combo-strike' }, hero.pos, target!.pos)
      this.spend(hero, 1)
      return
    }
    if (abilityType === 'item:round-shield' || abilityType === 'item:greatshield') {
      const turns = (abilityType === 'item:greatshield' ? 3 : 5) + effectiveWeaponLevel
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      ;(hero as Mutable<HeroState>).guardUntil = this.w.scheduler.now + turns
      ;(hero as Mutable<HeroState>).invisible = 0
      this.spend(hero, 1)
      this.emit('buff', hero, null, { action: 'weapon-guard', turns }, hero.pos, hero.pos)
      return
    }
    if (heavyBlowBase !== undefined) {
      const enemy = heavyBlowTarget!
      // `Mace.heavyBlowAbility`: the bonus is dropped unless `Mob.surprisedBy`
      // holds at the moment of the attack. The same predicate (no `noSurprise`
      // on any of these five weapons) is evaluated by `attack` for its event.
      const surprised = mobSurprisedBy(
        { ...enemy, levelLength: this.map().terrain.length },
        { isHero: true, pos: hero.pos, invisible: hero.invisible, canSurpriseAttack: this.dep.combatProfile(hero, this.w).canSurpriseAttack ?? true },
      )
      const damageBonus = surprised ? heavyBlowBase + Math.round(1.5 * effectiveWeaponLevel) : 0
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      // Char.attack(enemy, dmgMulti=1, dmgBonus, accMulti=INFINITE_ACCURACY):
      // the real attack pipeline draws both hit rolls, applies DR/defenseProc
      // and only then deals damage; accMulti is a roll multiplier, not the
      // infinite-accuracy stat short-circuit.
      const outcome = this.attack(hero, enemy, { damageMultiplier: 1, damageBonus, accuracyMultiplier: CHAR_INFINITE_ACCURACY })
      if (outcome.hit && outcome.enemyAlive) this.addBuff(enemy, 'daze', DAZE_DURATION)
      this.spend(hero, 1)
      return
    }
    if (abilityType === 'item:runic-blade') {
      requireRule(!!target && !!this.map().heroFov[cell] && this.distance(hero.pos, cell) <= (definition!.weapon.reach ?? 1), 'invalid-target', 'Runic blade target must be in reach')
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      const boost = 3 + 0.5 * effectiveWeaponLevel
      this.attack(hero, target!, { infiniteAccuracy: true, enchantChanceBonus: boost })
      this.spend(hero, 1)
      this.emit('buff', hero, null, { action: 'weapon-runic-slash', boost }, hero.pos, target!.pos)
      return
    }
    if (abilityType === 'item:rapier' || abilityType === 'item:katana') {
      requireRule(!!target && !!this.map().heroFov[cell], 'invalid-target', 'Rapier target must be a visible enemy')
      requireRule(this.distance(hero.pos, cell) >= 2 && this.distance(hero.pos, cell) <= (definition!.weapon.reach ?? 1) + 1, 'invalid-target', 'Rapier target must be one cell beyond reach')
      const adjacent = this.cellsWithin(target!.pos, 1).find(candidate => candidate !== hero.pos && this.map().passable[candidate] && !this.occupied(hero.id).includes(candidate) && this.distance(candidate, target!.pos) === 1)
      requireRule(adjacent !== undefined, 'invalid-target', 'No space to lunge')
      this.move(hero, adjacent!)
      const damage = abilityWeaponDamage.call(this, weapon!)
      const boost = abilityType === 'item:katana' ? 8 + Math.round(2 * effectiveWeaponLevel) : 5 + Math.round(1.5 * effectiveWeaponLevel)
      const amount = this.random.Int(damage.min + boost, damage.max + boost + 1)
      ;(hero as Mutable<HeroState>).weaponCharges = (hero.weaponCharges ?? 0) - 1
      this.damage(target!, amount, hero)
      this.emit('attack', hero, target, { hit: true, damage: amount, weaponAbility: 'lunge' }, hero.pos, target!.pos)
      this.spend(hero, 1)
      return
    }
    requireRule(!!target && !!this.map().heroFov[cell] && this.distance(hero.pos, cell) <= (definition!.weapon.reach ?? 1), 'invalid-target', 'Cleave target must be in reach')
    const damage = abilityWeaponDamage.call(this, weapon!)
    // `Sword.duelistAbility` and its subclasses scale the flat boost through
    // `augment.damageFactor(5 + buffedLvl())` with a per-weapon base for the
    // whole cleave family (WornShortsword 3 ... Greatsword 7).
    const boostBase = abilityType === 'item:greatsword' ? 7 + effectiveWeaponLevel
      : abilityType === 'item:longsword' ? 6 + effectiveWeaponLevel
        : abilityType === 'item:sword' ? 5 + effectiveWeaponLevel
          : abilityType === 'item:worn-shortsword' ? 3 + effectiveWeaponLevel
            : 4 + effectiveWeaponLevel
    const boost = Math.round(boostBase * abilityDamageFactor(weapon!))
    const amount = this.random.Int(damage.min + boost, damage.max + boost + 1)
    // `Sword.baseChargeUse` returns 0 while `CleaveTracker` is up.
    ;(hero as Mutable<HeroState>).weaponCharges = freeCleave ? (hero.weaponCharges ?? 0) : (hero.weaponCharges ?? 0) - 1
    this.damage(target!, amount, hero)
    this.emit('attack', hero, target, { hit: true, damage: amount, weaponAbility: 'cleave' }, hero.pos, target!.pos)
    // `Invisibility.dispel()` runs right after the attack in `cleaveAbility`.
    ;(hero as Mutable<HeroState>).invisible = 0
    if (target!.hp <= 0) {
      // `hero.next()`: a killing cleave costs no time. The `CleaveTracker`
      // window is toggled, not refreshed: a kill grants a 4 turn window, a
      // second kill while one is up detaches it (one charge per chain).
      this.spend(hero, 0)
      ;(hero as Mutable<HeroState>).cleaveFreeUntil = (hero.cleaveFreeUntil ?? 0) > this.w.scheduler.now ? undefined : this.w.scheduler.now + 4
    } else {
      // `hero.spendAndNext(hero.attackDelay())` then `CleaveTracker` detach.
      this.spend(hero, this.dep.actionDelay(hero, 'attack', this.w))
      ;(hero as Mutable<HeroState>).cleaveFreeUntil = undefined
    }
  }

export function equipSecondaryImpl(this: Engine, id: string): void {
    const hero = this.w.hero
    requireRule(hero.subclass === 'champion', 'unimplemented', 'Only the Champion can equip a secondary weapon')
    const item = this.owned(id)
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    requireRule(definition?.weapon !== undefined && item.location.kind === 'inventory', 'invalid-target', 'Only a carried weapon can go in the secondary slot')
    const previousId = hero.equipment['second-weapon']
    if (previousId) {
      const previous = this.owned(previousId)
      requireRule(!previous.cursed, 'invalid-target', 'Cursed equipment cannot be removed')
      previous.location = { kind: 'inventory', ownerId: hero.id, containerId: null }; hero.inventory.push(previous.id)
    }
    hero.inventory = hero.inventory.filter(entry => entry !== id)
    ;(hero as Mutable<HeroState>).equipment['second-weapon'] = id
    item.location = { kind: 'equipped', ownerId: hero.id, slot: 'second-weapon' }
    this.syncCrossbowCharge()
    this.applyTwinUpgrades(hero)
    this.spend(hero, this.dep.actionDelay(hero, 'equip', this.w))
    this.emit('item', hero, null, { action: 'equip-secondary', itemId: id })
  }

export function swapWeaponsImpl(this: Engine): void {
    const hero = this.w.hero
    requireRule(hero.subclass === 'champion', 'unimplemented', 'Only the Champion can swap weapons')
    const mainId = hero.equipment.weapon, secondId = hero.equipment['second-weapon']
    requireRule(!!mainId || !!secondId, 'invalid-target', 'No weapons to swap')
    ;(hero as Mutable<HeroState>).equipment.weapon = secondId
    ;(hero as Mutable<HeroState>).equipment['second-weapon'] = mainId
    const main = mainId ? this.w.items.find(entry => entry.id === mainId) : undefined
    const second = secondId ? this.w.items.find(entry => entry.id === secondId) : undefined
    if (main) main.location = { kind: 'equipped', ownerId: hero.id, slot: 'second-weapon' }
    if (second) second.location = { kind: 'equipped', ownerId: hero.id, slot: 'weapon' }
    this.syncCrossbowCharge()
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'swap-weapons' })
  }

export function applyTwinUpgradesImpl(this: Engine, hero: Mutable<HeroState>): void {
    const points = pointsInTalent(hero.talents, 'twin-upgrades')
    if (points <= 0) return
    const mainId = hero.equipment.weapon, secondId = hero.equipment['second-weapon']
    const main = mainId ? this.w.items.find(entry => entry.id === mainId) : undefined
    const second = secondId ? this.w.items.find(entry => entry.id === secondId) : undefined
    const mainDef = main ? this.dep.definitions.get(main.typeId) as ItemDefinition | undefined : undefined
    const secondDef = second ? this.dep.definitions.get(second.typeId) as ItemDefinition | undefined : undefined
    if (!main || !second || !mainDef?.weapon || !secondDef?.weapon) return
    const mainLevel = main.level, secondLevel = second.level
    const nextMain = twinUpgradeLevel(mainDef.weapon.tier, mainLevel, secondDef.weapon.tier, secondLevel, points)
    const nextSecond = twinUpgradeLevel(secondDef.weapon.tier, secondLevel, mainDef.weapon.tier, mainLevel, points)
    if (nextMain !== mainLevel) { main.level = nextMain; this.emit('item', hero, null, { action: 'twin-upgrades', itemId: main.id, level: nextMain }) }
    if (nextSecond !== secondLevel) { second.level = nextSecond; this.emit('item', hero, null, { action: 'twin-upgrades', itemId: second.id, level: nextSecond }) }
  }

/** Upstream `Item.doDrop`: whole backpack stack to the hero's cell, one turn. */
export function dropItemImpl(this: Engine, itemId: ItemId): void {
    const hero = this.w.hero
    const item = this.w.items.find(entry => entry.id === itemId)
    requireRule(item, 'invalid-target', 'Item does not exist')
    // `CorpseDust.actions` is empty, so upstream never offers DROP for it and
    // `Hero.drop` cannot be reached from the bag window.
    requireRule(itemAllowsBaseActions(this.dep.definitions.get(item!.typeId) as ItemDefinition | undefined), 'invalid-target', 'This item cannot be dropped')
    // `Amulet.actions` returns an empty list while AscensionChallenge is active,
    // so DROP is unavailable during the ascent.
    requireRule(!(item!.typeId === AMULET_TYPE_ID && readAscensionState(this.w) !== null), 'invalid-target', 'The Amulet cannot be dropped while ascending')
    requireRule(item.location.kind === 'inventory' && item.location.ownerId === hero.id, 'invalid-target', 'Only carried items can be dropped')
    // `Item.doDrop` -> `doUnequip(hero, collect = false)`: dropping the cloak
    // always detaches its stealth, even with Light Cloak.
    this.handleCloakEquipmentChange(item, false)
    // `Item.detachAll`: the dropped item leaves the backpack list. A nested item
    // also leaves its bag, which then refills from the backpack (`grabItems`).
    const containerId = item.location.containerId
    const map = this.map() as Mutable<MapState>
    const mutable = item as Mutable<ItemState>
    mutable.location = { kind: 'heap', levelId: this.w.currentLevelId, cell: hero.pos }
    let heap = map.heaps.find(entry => entry.cell === hero.pos && entry.type === 'heap')
    if (!heap) {
      heap = { cell: hero.pos, type: 'heap', seen: true, itemIds: [], components: [] }
      map.heaps = [...map.heaps, heap]
    }
    ;(heap as Mutable<MapState['heaps'][number]>).itemIds = [...heap.itemIds, item.id]
    this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
    this.refillBag(containerId)
    // `ShatteredPot.doDrop`: the dropped pot re-anchors its bees on the floor.
    if (item.typeId === 'item:shattered-pot') dropPotImpl.call(this, mutable, hero.id, hero.pos)
    // `ItemSprite.drop` (`ItemSprite.java:340-356`): the heap the item joined is
    // the one that plays the landing sample, and only while it is seen.
    this.emit('item', hero, null, { action: 'drop', itemId: item.id, typeId: item.typeId, visible: heap.seen, surface: itemLandingSurface(map, hero.pos) }, hero.pos, hero.pos)
    this.emit('log', hero, null, { action: 'drop', itemId: item.id })
    // `CeremonialCandle.doDrop`: reset aflame, then look for the ritual pattern.
    if (item.typeId === 'item:ceremonial-candle') {
      this.setCeremonialCandleAflame(item, false)
      this.checkCeremonialCandles()
    }
    this.spend(hero, 1)
  }

export function unequipImpl(this: Engine, id: string): void {
    const item = this.owned(id)
    requireRule(item.location.kind === 'equipped' && this.w.hero.equipment[item.location.slot] === id, 'invalid-target', 'Item is not equipped')
    requireRule(!item.cursed, 'invalid-target', 'Cursed equipment cannot be removed')
    // `CloakOfShadows.doUnequip(hero, collect = true)`: Light Cloak keeps the
    // stealth attached; without it the buff detaches.
    this.handleCloakEquipmentChange(item, true)
    this.handleHourglassEquipmentChange(item)
    const slot = item.location.slot
    this.w.hero.equipment[slot] = null
    item.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: null }
    this.w.hero.inventory.push(id)
    this.syncCrossbowCharge()
    if (slot === 'ring') this.reconcileRingStrength()
    // `RingOfForce.doUnequip`: losing the ring clears the stance's active flag
    // but keeps its countdown, so the weapon-charge penalty can linger.
    if (item.typeId === ITEM_IDS.ringOfForce) {
      const state = brawlersStanceState(this.w.actors, this.w.hero.id)
      if (state?.active) {
        setBrawlersStanceImpl.call(this, deactivateBrawlersStance(state))
        this.emit('buff', this.w.hero, null, { action: 'brawlers-stance-deactivate' }, this.w.hero.pos, this.w.hero.pos)
      }
    }
    this.spend(this.w.hero, this.dep.actionDelay(this.w.hero, 'equip', this.w))
    this.emit('item', this.w.hero, null, { action: 'unequip', itemId: id, slot })
  }

/** `Hero.belongings.armor`: the worn armor item, never a backpack copy. */
export function equippedArmorImpl(this: Engine): Mutable<ItemState> | undefined {
    const id = this.w.hero.equipment.armor
    const item = id ? this.w.items.find(entry => entry.id === id) : undefined
    if (!item || item.location.kind !== 'equipped' || item.location.slot !== 'armor') return undefined
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    return definition?.armor !== undefined ? item as Mutable<ItemState> : undefined
  }

export function equippedClassArmorImpl(this: Engine): Mutable<ItemState> | undefined {
    const armor = this.equippedArmor()
    return armor && isClassArmor(armor.typeId) ? armor : undefined
  }

export function ownedKingsCrownImpl(this: Engine): Mutable<ItemState> | undefined {
    return this.w.items.find(item => item.typeId === 'item:kings-crown'
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === this.w.hero.id) as Mutable<ItemState> | undefined
  }

/**
   * `KingsCrown.upgradeArmor` + `ClassArmor.upgrade`: consume the crown, replace
   * the worn armor with the hero class's ClassArmor in place (same Web item id
   * and equipment slot), then set `hero.armorAbility` and reset charge to 50.
   * `Talent.initArmorTalents` has no stored state in this port; tier-4 talents
   * are derived from `hero.armorAbility` by talents.ts.
   */
export function upgradeCrownArmorImpl(this: Engine, crown: Mutable<ItemState>, armor: Mutable<ItemState>, ability: ArmorAbilityId): void {
    const hero = this.w.hero
    requireRule(crown.typeId === 'item:kings-crown' && crown.location.kind === 'inventory' && crown.location.ownerId === hero.id, 'invalid-target', 'King\'s Crown must be carried')
    requireRule(armor.id === hero.equipment.armor && armor.location.kind === 'equipped' && armor.location.slot === 'armor', 'invalid-target', 'Armor must be worn')
    const fromTypeId = armor.typeId
    const upgraded = this.dep.createItem(classArmorType(hero.heroClass), armor.id, armor.location, 1, {
      level: armor.level,
      identified: armor.identified,
      cursed: armor.cursed,
    }) as Mutable<ItemState>
    applyClassArmorUpgrade(upgraded, armor)
    const index = this.w.items.findIndex(entry => entry.id === armor.id)
    requireRule(index >= 0, 'invalid-target', 'Worn armor is missing')
    this.w.items[index] = upgraded
    this.consume(crown, 'consume')
    // Upstream spends the turn before assigning the new ability, so the new
    // ability's charge starts at exactly 50 instead of 50.2 from `spend`.
    this.spend(hero, 1)
    ;(hero as Mutable<HeroState>).armorAbility = ability
    ;(hero as Mutable<HeroState>).armorAbilityCharge = ARMOR_CHARGE_START
    this.emit('item', hero, null, {
      action: ability === 'ratmogrify' ? 'crown-ratgraded' : 'crown-upgraded',
      ability,
      itemId: upgraded.id,
      fromTypeId,
      toTypeId: upgraded.typeId,
      tier: Number(upgraded.components.find(component => component.typeId === 'content:armor')?.data.tier ?? 0),
      level: upgraded.level,
      charge: ARMOR_CHARGE_START,
    }, hero.pos, hero.pos)
  }

/**
 * `ClassArmor.execute(AC_TRANSFER)`: copy another carried armor's
 * tier/level/augment/glyph/seal onto the equipped class armor, consuming that
 * armor. The first WndOptions step is represented by the item-selection request
 * opened here; the resolver applies the transfer.
 */
export function classArmorTransferImpl(this: Engine): void {
    const hero = this.w.hero
    const armorId = hero.equipment.armor
    const classArmor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
    requireRule(!!classArmor && isClassArmor(classArmor.typeId), 'unimplemented', 'No equipped class armor')
    const candidates = this.w.items.filter(entry => entry.location.kind === 'inventory' && entry.location.ownerId === hero.id
      && entry.id !== classArmor!.id && !isClassArmor(entry.typeId)
      && entry.components.some(component => component.typeId === 'content:armor')).map(entry => entry.id)
    requireRule(candidates.length > 0, 'invalid-target', 'No carried armor to transfer onto')
    const requestId = `class-armor-transfer|${classArmor!.id}|${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'item', requestId, sourceItemId: classArmor!.id, candidates, cancel: 'allowed',
    } }
    this.emit('item', hero, null, { action: 'class-armor-transfer-select', itemId: classArmor!.id, requestId, candidates: [...candidates] }, hero.pos, hero.pos)
  }

/** Resolver for the `class-armor-transfer` item selection. */
export function applyClassArmorTransferImpl(this: Engine, classArmorId: string, targetId: string): void {
    const hero = this.w.hero
    const classArmor = this.w.items.find(entry => entry.id === classArmorId)
    const target = this.w.items.find(entry => entry.id === targetId)
    requireRule(!!classArmor && classArmor.typeId !== undefined && isClassArmor(classArmor.typeId), 'invalid-target', 'Class armor is missing')
    requireRule(!!target && target.location.kind === 'inventory' && target.location.ownerId === hero.id, 'invalid-target', 'Target armor must be carried')
    requireRule(target!.components.some(component => component.typeId === 'content:armor'), 'invalid-target', 'Target is not armor')
    requireRule(!isClassArmor(target!.typeId), 'invalid-target', 'Cannot transfer onto class armor')
    applyClassArmorUpgrade(classArmor as Mutable<ItemState>, target!)
    hero.inventory = hero.inventory.filter(entry => entry !== target!.id)
    this.w.items = this.w.items.filter(entry => entry.id !== target!.id)
    this.spend(hero, 1)
    this.w.phase = { kind: 'awaiting-command' }
    this.emit('item', hero, null, { action: 'class-armor-transfer', itemId: classArmor!.id, consumedId: target!.id, level: classArmor!.level }, hero.pos, hero.pos)
  }

export function subclassOptionsImpl(this: Engine): SubclassId[] {
    const options: Record<HeroClass, SubclassId[]> = {
      warrior: ['berserker', 'gladiator'],
      mage: ['battlemage', 'warlock'],
      rogue: ['assassin', 'freerunner'],
      huntress: ['sniper', 'warden'],
      duelist: ['champion', 'monk'],
      cleric: ['priest', 'paladin'],
    }
    return options[this.w.hero.heroClass]
  }

/**
   * `ChaliceOfBlood.execute(hero, AC_PRICK)` (ChaliceOfBlood.java L59-L117):
   * equipping gates the action, then a WndOptions warning shows the damage
   * range and the exact death chance. The Web window is a `confirmation`
   * selection request; the message key carries the three numbers.
   */
export function chalicePrickWarnImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    requireRule(item.location.kind === 'equipped' && item.location.slot === 'artifact' && hero.equipment.artifact === item.id, 'invalid-target', 'Equip the chalice first')
    requireRule(!item.cursed, 'invalid-target', 'A cursed chalice cannot be pricked')
    requireRule(item.level < CHALICE_LEVEL_CAP, 'invalid-target', 'The chalice is already at maximum level')
    const minDmg = chalicePrickMinDamage(item.level)
    const maxDmg = chalicePrickMaxDamage(item.level)
    const deathChance = chalicePrickDeathChance(hero.hp + hero.shielding, item.level)
    // `Messages.decimalFormat("#.##", 100*deathChance)`: two decimals, trailing zeros dropped.
    const percent = String(Math.round(100 * deathChance * 100) / 100)
    const requestId = `artifact:chalice:${hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: {
        kind: 'confirmation', requestId,
        messageKey: `${CHALICE_MESSAGE_KEYS.prickWarn}:${minDmg}:${maxDmg}:${percent}`,
        options: ['prick', 'cancel'], cancel: 'allowed',
      },
    }
    this.emit('item', hero, null, {
      action: 'chalice-prick-warn', itemId: item.id, minDmg, maxDmg, deathChance,
    }, hero.pos, hero.pos)
  }

/**
   * `ChaliceOfBlood.prick(hero)` (ChaliceOfBlood.java L127-L168): a triangular
   * `Random.NormalIntRange(min,max)` wound reduced by `Hero.drRoll()` (Earthroot
   * armor, RockArmor and HolyWard absorption are not ported), minimum 1. The
   * hero spends the turn first, takes the damage, and only survives into the
   * `upgrade()` + `Catalog.countUse` branch. Death runs `Dungeon.fail`.
   */
export function applyChalicePrickImpl(this: Engine, item: Mutable<ItemState>, data: Mutable<ComponentState>): void {
    const hero = this.w.hero
    const minDmg = chalicePrickMinDamage(item.level)
    const maxDmg = chalicePrickMaxDamage(item.level)
    let damage = this.random.NormalIntRange(minDmg, maxDmg)
    damage -= this.heroDrRoll()
    this.spend(hero, 1)
    if (damage <= 0) damage = 1
    this.emit('log', hero, null, { action: 'chalice-prick-log', itemId: item.id, messageKey: CHALICE_MESSAGE_KEYS.onPrick }, hero.pos, hero.pos)
    this.damage(hero, damage, null, false, { sourceBuff: 'item:chalice-of-blood' })
    if (hero.hp <= 0) {
      this.emit('log', hero, null, { action: 'chalice-prick-death', itemId: item.id, messageKey: CHALICE_MESSAGE_KEYS.onDeath }, hero.pos, hero.pos)
    } else {
      // `Artifact.upgrade()`: +1 level, no separate charge/exp bookkeeping.
      item.level = Math.min(CHALICE_LEVEL_CAP, item.level + 1)
      item.levelKnown = true
      // The event carries `typeId` so the Journal profile can map it to
      // `Catalog.countUse` like every other used item (`ChaliceOfBlood.java:166`).
      this.emit('item', hero, null, { action: 'chalice-prick', itemId: item.id, typeId: item.typeId, damage, level: item.level }, hero.pos, hero.pos)
      void data
    }
    this.advance()
  }

/**
   * `SandalsOfNature.execute(hero, AC_FEED)` (SandalsOfNature.java L145-L148):
   * `GameScene.selectItem(itemSelector)` over the absorbable `Plant.Seed`s.
   * Upstream opens WndBag even with no matching seed; the Web selection stays
   * cancelable (and save stays unsafe until it closes), so an empty candidate
   * list behaves like an empty bag instead of an unreachable state.
   */
export function sandalsFeedImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    requireRule(item.location.kind === 'equipped' && item.location.slot === 'artifact' && hero.equipment.artifact === item.id, 'invalid-target', 'Equip the sandals first')
    requireRule(!item.cursed, 'invalid-target', 'Cursed sandals cannot be fed')
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Sandals artifact state is missing')
    const state = this.sandalsState(item, data!)
    const candidates = this.w.items.filter(entry => {
      if (entry.location.kind !== 'inventory' && entry.location.kind !== 'equipped') return false
      if (entry.location.ownerId !== hero.id) return false
      const kind = sandalsSeedKindForTypeId(entry.typeId)
      return kind !== null && sandalsCanUseSeed(state, kind)
    }).map(entry => entry.id)
    const requestId = `artifact:sandals-feed:${hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: item.id, candidates, cancel: 'allowed' } }
    this.emit('item', hero, null, { action: 'sandals-feed-select', itemId: item.id, requestId, candidates: [...candidates] }, hero.pos, hero.pos)
  }

/**
   * `SandalsOfNature.itemSelector.onSelect` (SandalsOfNature.java L307-L330):
   * absorb one seed, grow the sandals (`upgrade()` at `3 + level*3` seeds) and
   * spend a turn. `curSeedEffect` is the seed class, which fixes the ROOT cost.
   */
export function sandalsAbsorbSeedImpl(this: Engine, sandals: Mutable<ItemState>, data: Mutable<ComponentState>, seedItem: Mutable<ItemState>): void {
    const kind = sandalsSeedKindForTypeId(seedItem.typeId)
    requireRule(kind !== null, 'invalid-target', 'Only plant seeds can be fed to the sandals')
    const state = this.sandalsState(sandals, data)
    requireRule(sandalsCanUseSeed(state, kind!), 'invalid-target', 'The sandals cannot absorb that seed')
    this.spend(this.w.hero, 1)
    const result = sandalsFeedSeed(state, kind!)
    sandals.level = result.level
    sandals.levelKnown = true
    data.data.seeds = [...result.seeds]
    data.data.curSeedEffect = result.curSeedEffect
    this.consume(seedItem)
    this.emit('item', this.w.hero, null, {
      action: result.leveledUp ? 'sandals-levelup' : 'sandals-absorb-seed',
      itemId: sandals.id, typeId: sandals.typeId, seed: result.curSeedEffect, level: sandals.level, seeds: [...result.seeds],
      // `SandalsOfNature.java:320`: 4 uses at +3, 3 below.
      ...(result.leveledUp ? { uses: sandals.level === 3 ? 4 : 3 } : {}),
    }, this.w.hero.pos, this.w.hero.pos)
    this.emit('log', this.w.hero, null, {
      action: result.leveledUp ? 'sandals-levelup-log' : 'sandals-absorb-seed-log',
      itemId: sandals.id,
      messageKey: result.leveledUp ? SANDALS_MESSAGE_KEYS.levelUp : SANDALS_MESSAGE_KEYS.absorbSeed,
    }, this.w.hero.pos, this.w.hero.pos)
  }

/**
   * `SandalsOfNature.cellSelector.onSelect` (SandalsOfNature.java L333-L372):
   * the target must be in FOV and within 3 tiles. Upstream creates the plant
   * with `Plant.Seed.couch(cell, null)` (which does not place it on the level)
   * and immediately runs `plant.activate(Actor.findChar(cell))`, then procs the
   * artifact on an occupant, pays the seed's charge cost and spends the turn.
   */
export function sandalsRootImpl(this: Engine, item: Mutable<ItemState>, cell?: number): void {
    const hero = this.w.hero
    requireRule(item.location.kind === 'equipped' && item.location.slot === 'artifact' && hero.equipment.artifact === item.id, 'invalid-target', 'Equip the sandals first')
    requireRule(!item.cursed, 'invalid-target', 'Cursed sandals cannot root')
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Sandals artifact state is missing')
    const state = this.sandalsState(item, data!)
    const effect = state.curSeedEffect
    requireRule(effect !== null, 'invalid-target', 'The sandals have no seed effect yet')
    const cost = sandalsRootChargeRequirement(state)
    requireRule(cost !== null && state.charge >= cost, 'invalid-target', 'The sandals need more charge for that root')
    const targetCell = cell
    requireRule(targetCell !== undefined && Number.isSafeInteger(targetCell) && this.validCell(targetCell), 'invalid-target', 'Invalid root target cell')
    requireRule(!!this.map().heroFov[targetCell!] && this.distance(hero.pos, targetCell!) <= 3, 'invalid-target', 'Root target is out of range')
    // `Plant.Seed.couch(cell, null)` plays only the plant sound; the Web
    // presentation layer maps the emitted event.
    const target = this.charAtCell(targetCell!)
    activatePlant(this.plantContext(), { kind: plantForSeed(effect!).kind, pos: targetCell! }, target ? this.plantChar(target) : null)
    if (target) this.artifactProc(target)
    data!.data.charge = state.charge - cost!
    data!.data.partialCharge = state.partialCharge
    this.onArtifactUsed()
    this.emit('item', hero, null, {
      action: 'sandals-root', itemId: item.id, cell: targetCell!, seed: effect!, charge: data!.data.charge,
    }, hero.pos, targetCell!)
    this.spend(hero, 1)
    this.advance()
  }

/**
   * `Artifact.artifactProc` (Artifact.java L167-L195). The Priest illuminated
   * detonation is ported; the Searing Light/Sunray talent branches need their
   * buffs/talent procs and are logged as unported, matching `cursedWandProc`.
   */
export function artifactProcImpl(this: Engine, target: Mutable<CharState>): void {
    const hero = this.w.hero
    if (hero.subclass === 'priest' && this.hasBuff(target, CLERIC_BUFFS.Illuminated)) {
      this.removeBuffType(target, CLERIC_BUFFS.Illuminated)
      this.damage(target, 5 + hero.level, null)
    }
    if (target.alignment !== 'ally' && hero.heroClass !== 'cleric') {
      const searing = pointsInTalent(hero.talents, 'searing-light')
      const sunray = pointsInTalent(hero.talents, 'sunray')
      if (searing > 0 || sunray > 0) {
        this.emit('log', hero, target, {
          action: 'artifact-proc-unimplemented',
          talents: [...(searing > 0 ? ['searing-light'] : []), ...(sunray > 0 ? ['sunray'] : [])],
        }, hero.pos, target.pos)
      }
    }
  }

/**
   * `EtherealChains.execute(AC_CAST)` + `caster.onSelect` + `chainEnemy` /
   * `chainLocation` (EtherealChains.java L73-L324).
   *
   * The Web command sends the CellSelector cell directly. Upstream only acts on
   * a visited/mapped target, rejects targets the hero cannot path to (passable
   * or avoid cells), then follows the STOP_TARGET ballistica: a char standing on
   * the collision cell is pulled, otherwise the hero is pulled to the collision
   * cell. Charge cost is `Level.distance` (Chebyshev) from the char's original
   * cell to the pull destination, and every failure branch spends no turn.
   */
export function chainsCastImpl(this: Engine, item: Mutable<ItemState>, cell?: number): void {
    const hero = this.w.hero
    const map = this.map()
    // `execute` returns before the action gate while MagicImmune.
    if (this.hasBuff(hero, 'buff:magic-immune')) return
    const equipped = item.location.kind === 'equipped' && item.location.slot === 'artifact' && hero.equipment.artifact === item.id
    if (!equipped) {
      this.emit('log', hero, null, { action: 'chains-need-equip', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.needToEquip }, hero.pos, hero.pos)
      return
    }
    const data = this.artifactComponent(item)
    requireRule(data, 'invalid-save', 'Chains artifact state is missing')
    const charge = Math.trunc(Number(data!.data.charge ?? 0))
    if (charge < 1) {
      this.emit('log', hero, null, { action: 'chains-no-charge', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.noCharge }, hero.pos, hero.pos)
      return
    }
    if (item.cursed) {
      this.emit('log', hero, null, { action: 'chains-cursed', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.cursed }, hero.pos, hero.pos)
      return
    }
    requireRule(cell !== undefined && this.validCell(cell), 'invalid-target', 'CAST requires a target cell')
    // `if (target != null && (Dungeon.level.visited[target] || mapped[target]))`
    requireRule(map.visited[cell!] || map.mapped[cell!], 'invalid-target', 'Chains can only target a visited or mapped cell')
    const avoid = map.terrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.AVOID) !== 0)
    const passableOrAvoid = map.passable.map((passable, index) => passable || avoid[index] === true)
    const distances = distanceMap(map.width, map.height, cell!, passableOrAvoid)
    if (!chainsTargetReachable(distances[hero.pos] ?? UNREACHABLE)) {
      this.emit('log', hero, null, { action: 'chains-cant-reach', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.cantReach }, hero.pos, cell!)
      return
    }
    const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid }
    const chain = ballistica(hero.pos, cell!, BallisticaFlags.STOP_TARGET, world)
    const collision = this.charAtCell(chain.collisionPos)
    if (collision) this.chainEnemy(chain, item, data!, collision)
    else this.chainLocation(chain, item, data!)
  }

/** `EtherealChains.chainEnemy` (L177-L250). */
export function chainEnemyImpl(this: Engine, chain: BallisticaResult, item: Mutable<ItemState>, data: Mutable<ComponentState>, enemy: Mutable<CharState>): void {
    const hero = this.w.hero
    const map = this.map()
    const properties = this.charProperties(enemy)
    if (properties.includes('IMMOVABLE')) {
      this.emit('log', hero, null, { action: 'chains-cant-pull', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.cantPull }, hero.pos, enemy.pos)
      return
    }
    const openSpace = blastWaveOpenSpace(map.width, map.height, map.solid)
    const pulledPos = chainsEnemyPullTarget(
      chain, map.solid, cell => this.charAtCell(cell) !== null,
      properties.includes('LARGE'), cell => openSpace[cell] === true,
    )
    if (pulledPos === null) {
      this.emit('log', hero, null, { action: 'chains-does-nothing', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.doesNothing }, hero.pos, enemy.pos)
      return
    }
    const chargeUse = this.distance(enemy.pos, pulledPos)
    const charge = Math.trunc(Number(data.data.charge ?? 0))
    if (chargeUse > charge) {
      this.emit('log', hero, null, { action: 'chains-no-charge', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.noCharge, chargeUse }, hero.pos, enemy.pos)
      return
    }
    const from = enemy.pos
    enemy.previousPos = from
    enemy.pos = pulledPos
    this.emit('move', enemy, hero, { action: 'ethereal-chains-pull', itemId: item.id, chargeUse }, from, pulledPos)
    data.data.charge = charge - chargeUse
    // `Invisibility.dispel(hero)` + `Talent.onArtifactUsed(hero)`.
    this.w.hero.invisible = 0
    this.onArtifactUsed()
    // `Pushing` callback: `Dungeon.level.occupyCell(enemy)`.
    this.occupyPushedChar(enemy)
    this.refreshVision()
    this.spend(hero, 1)
    // `artifactProc(enemy, visiblyUpgraded(), chargeUse)` runs after spendAndNext.
    this.artifactProc(enemy)
    this.emit('item', hero, enemy, { action: 'ethereal-chains', itemId: item.id, charge: data.data.charge, chargeUse }, hero.pos, enemy.pos)
  }

/** `EtherealChains.chainLocation` (L252-L324). */
export function chainLocationImpl(this: Engine, chain: BallisticaResult, item: Mutable<ItemState>, data: Mutable<ComponentState>): void {
    const hero = this.w.hero
    const map = this.map()
    const newHeroPos = chain.collisionPos
    if (hero.rooted) {
      // `EtherealChains.chainLocation`: a rooted hero cannot be pulled and the
      // refusal shakes (1, 1).
      this.emit('log', hero, null, { action: 'chains-rooted', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.rooted, shake: SHAKE_ROOTED }, hero.pos, newHeroPos)
      return
    }
    const avoid = map.terrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.AVOID) !== 0)
    if (map.solid[newHeroPos] || !(map.passable[newHeroPos] || avoid[newHeroPos] === true)) {
      this.emit('log', hero, null, { action: 'chains-inside-wall', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.insideWall }, hero.pos, newHeroPos)
      return
    }
    if (!chainsHasGrabbableWall(newHeroPos, map.width, map.solid)) {
      this.emit('log', hero, null, { action: 'chains-nothing-to-grab', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.nothingToGrab }, hero.pos, newHeroPos)
      return
    }
    const chargeUse = this.distance(hero.pos, newHeroPos)
    const charge = Math.trunc(Number(data.data.charge ?? 0))
    if (chargeUse > charge) {
      this.emit('log', hero, null, { action: 'chains-no-charge', itemId: item.id, messageKey: CHAINS_MESSAGE_KEYS.noCharge, chargeUse }, hero.pos, newHeroPos)
      return
    }
    const from = hero.pos
    hero.previousPos = from
    hero.pos = newHeroPos
    this.emit('move', hero, null, { action: 'ethereal-chains-pull', itemId: item.id, chargeUse }, from, newHeroPos)
    data.data.charge = charge - chargeUse
    this.w.hero.invisible = 0
    this.onArtifactUsed()
    this.occupyPushedChar(hero)
    this.refreshVision()
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'ethereal-chains', itemId: item.id, charge: data.data.charge, chargeUse }, from, newHeroPos)
  }

/**
   * `AlchemistsToolkit.execute(AC_BREW / AC_ENERGIZE)` (AlchemistsToolkit.java
   * L63-L140). BREW only requests the alchemy scene (`AlchemyScene.assignToolkit`
   * + scene switch, no turn); ENERGIZE opens the upstream WndOptions 1/all
   * choice, resolved by the `confirmation` selection branch.
   */
export function toolkitUseImpl(this: Engine, item: Mutable<ItemState>, action?: 'brew' | 'energize'): void {
    const hero = this.w.hero
    if (this.hasBuff(hero, 'buff:magic-immune')) return
    const equipped = item.location.kind === 'equipped' && item.location.slot === 'artifact' && hero.equipment.artifact === item.id
    const data = this.artifactComponent(item)
    requireRule(data, 'invalid-save', 'Toolkit artifact state is missing')
    if (!equipped) {
      this.emit('log', hero, null, { action: 'toolkit-need-equip', itemId: item.id, messageKey: TOOLKIT_MESSAGE_KEYS.needToEquip }, hero.pos, hero.pos)
      return
    }
    if (item.cursed) {
      this.emit('log', hero, null, { action: 'toolkit-cursed', itemId: item.id, messageKey: TOOLKIT_MESSAGE_KEYS.cursed }, hero.pos, hero.pos)
      return
    }
    const chosen = action ?? TOOLKIT_BREW_ACTION
    const warmUpDelay = Number(data!.data.warmUpDelay ?? 0)
    if (chosen === TOOLKIT_BREW_ACTION) {
      if (warmUpDelay > 0) {
        this.emit('log', hero, null, { action: 'toolkit-not-ready', itemId: item.id, messageKey: TOOLKIT_MESSAGE_KEYS.notReady, statusPercent: toolkitStatusPercent(warmUpDelay, false) }, hero.pos, hero.pos)
        return
      }
      // `AlchemyScene.assignToolkit(this)` then `Game.switchScene`; scene state
      // is presentation, so the engine records the request and the kit's
      // available energy for the host.
      this.emit('item', hero, null, {
        action: 'alchemists-toolkit-brew', itemId: item.id, level: item.level,
        availableEnergy: toolkitAvailableEnergy(Number(data!.data.charge ?? 0)),
      }, hero.pos, hero.pos)
      return
    }
    const energy = Number(this.alchemyEnergyState(false)?.data.energy ?? 0)
    if (energy < TOOLKIT_ENERGIZE_COST) {
      this.emit('log', hero, null, { action: 'toolkit-need-energy', itemId: item.id, messageKey: TOOLKIT_MESSAGE_KEYS.needEnergy, energy }, hero.pos, hero.pos)
      return
    }
    const maxLevels = toolkitEnergizeMaxLevels(item.level, energy)
    requireRule(maxLevels > 0, 'invalid-target', 'The toolkit is already at maximum level')
    const options = toolkitEnergizeOptions(maxLevels)
    const requestId = `toolkit-energize:${hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: {
        kind: 'confirmation', requestId,
        messageKey: `${TOOLKIT_MESSAGE_KEYS.energizeDesc}:${maxLevels}`,
        options: [...options], cancel: 'allowed',
      },
    }
    this.emit('item', hero, null, {
      action: 'alchemists-toolkit-energize-window', itemId: item.id, energy, maxLevels, options,
    }, hero.pos, hero.pos)
  }

/** Replace the hero's stance state (the actor already exists). */
export function setBrawlersStanceImpl(this: Engine, state: ReturnType<typeof initialBrawlersStance>): void {
    const hero = this.w.hero
    const actor = this.w.actors.find(entry => entry.active && entry.typeId === BRAWLERS_STANCE_ACTOR_TYPE_ID && Number(entry.components[0]?.data.targetId) === hero.id)
    if (!actor) return
    ;(actor as Mutable<ActorState>).components = [brawlersStanceComponent(hero.id, state) as Mutable<ComponentState>]
  }

/** `RingOfForce.execute(hero, AC_ABILITY)`: toggle/reset the Duelist stance. */
export function ringOfForceAbilityImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    if (item.location.kind !== 'equipped' || item.location.slot !== 'ring' || hero.equipment.ring !== item.id) {
      this.emit('log', hero, null, { action: 'ring-of-force-need-equip', itemId: item.id, messageKey: 'items.weapon.melee.meleeweapon.ability_need_equip' }, hero.pos, hero.pos)
      return
    }
    // `RingOfForce.actions`: ABILITY is only offered to a Duelist, so an
    // equipped ring on another class must not create a stance through a stale
    // command.
    if (hero.heroClass !== 'duelist') {
      this.emit('log', hero, null, { action: 'ring-of-force-need-duelist', itemId: item.id }, hero.pos, hero.pos)
      return
    }
    const state = brawlersStanceState(this.w.actors, hero.id)
    if (!state) {
      const id = this.w.scheduler.nextActorId++
      const actor = createBrawlersStanceActor(id, hero.id, hero.levelId, this.w.scheduler.now, initialBrawlersStance())
      this.w.actors.push(actor as Mutable<ActorState>)
      hero.buffIds.push(id)
      this.w.scheduler.actorOrder.push(id)
      this.emit('buff', hero, null, { action: 'attach', typeId: BRAWLERS_STANCE_ACTOR_TYPE_ID }, hero.pos, hero.pos)
      return
    }
    if (state.active) {
      setBrawlersStanceImpl.call(this, deactivateBrawlersStance(state))
      this.emit('buff', hero, null, { action: 'brawlers-stance-deactivate', active: false, minTurnsLeft: state.minTurnsLeft }, hero.pos, hero.pos)
    } else {
      const next = resetBrawlersStance()
      setBrawlersStanceImpl.call(this, next)
      this.emit('buff', hero, null, { action: 'brawlers-stance-reset', active: true, minTurnsLeft: next.minTurnsLeft }, hero.pos, hero.pos)
    }
  }

export function useItemImpl(this: Engine, id: string, action?: UseItemAction, cell?: number): void {
    const item = this.owned(id)
    if (REMAINS_ITEM_IDS.has(item.typeId)) {
      // `RemainsItem.execute(AC_USE)`: effect, one tick, then detach.
      requireRule(action === undefined || (action as string) === 'use', 'invalid-target', 'Remains only offer USE')
      this.useRemainsItem(item as Mutable<ItemState>)
      return
    }
    if (item.typeId === ITEM_IDS.honeypot) {
      requireRule(action === 'shatter', 'invalid-target', 'The honeypot only offers SHATTER')
      shatterHoneypotImpl.call(this, item as Mutable<ItemState>)
      return
    }
    if (item.typeId === ITEM_IDS.escapeCrystal) {
      requireRule(action === undefined, 'invalid-target', 'The escape crystal only offers USE')
      escapeCrystalUseImpl.call(this, item as Mutable<ItemState>)
      return
    }
    if (item.typeId === ITEM_IDS.ringOfForce) {
      // `RingOfForce.AC_ABILITY` (Duelist): the action list only offers it
      // while equipped; executing never spends a turn by itself.
      requireRule(action === 'ability', 'invalid-target', 'The ring of force only offers its ABILITY action')
      ringOfForceAbilityImpl.call(this, item as Mutable<ItemState>)
      return
    }
    if (item.typeId === ITEM_IDS.torch) {
      requireRule(action === undefined, 'invalid-target', 'The torch only offers LIGHT')
      this.lightTorch(item as Mutable<ItemState>)
      return
    }
    if (item.typeId === ITEM_IDS.trinketCatalyst) {
      // `TrinketCatalyst` has no Item action upstream; it is used by the
      // TrinketCatalyst.Recipe in AlchemyScene. `use` without an action runs
      // the default (open the four-option window).
      requireRule(action === undefined || action === 'brew', 'invalid-target', 'The catalyst only offers BREW')
      this.catalystUse(item)
      return
    }
    if (item.typeId === ITEM_IDS.arcaneResin || item.typeId === ITEM_IDS.liquidMetal) {
      // `ArcaneResin.AC_APPLY` / `LiquidMetal.AC_APPLY`: the default action opens
      // WndBag over wands / non-dart missile weapons. Cancel spends nothing.
      requireRule(action === undefined, 'invalid-target', 'This material only offers APPLY')
      this.openMaterialApplySelection(item as Mutable<ItemState>)
      return
    }
    if (isDartType(item.typeId)) {
      // `Dart.actions` is THROW + TIP; `TippedDart.actions` replaces TIP with CLEAN.
      requireRule(action === undefined || action === 'tip' || action === 'clean', 'invalid-target', 'Darts only offer THROW, TIP and CLEAN')
      if (action === 'tip') { this.dartTipStart(item as Mutable<ItemState>); return }
      if (action === 'clean') { this.dartCleanStart(item as Mutable<ItemState>); return }
      requireRule(false, 'invalid-target', 'Throw darts with the throw command')
    }
    if (item.typeId === TIMEKEEPERS_HOURGLASS_TYPE_ID) {
      requireRule(action === undefined || action === 'activate', 'invalid-target', 'The hourglass only offers ACTIVATE')
      this.hourglassUse(item as Mutable<ItemState>, action as 'activate' | undefined)
      return
    }
    if (item.typeId === LLOYDS_BEACON_TYPE_ID) {
      requireRule(action === undefined || action === 'zap' || action === 'set' || action === 'return', 'invalid-target', 'The beacon only offers ZAP, SET and RETURN')
      this.beaconUse(item as Mutable<ItemState>, action as 'zap' | 'set' | 'return' | undefined, cell)
      return
    }
    if (item.typeId === SKELETON_KEY_TYPE_ID) {
      requireRule(action === undefined || action === 'insert', 'invalid-target', 'The skeleton key only offers INSERT')
      this.skeletonKeyUse(item as Mutable<ItemState>, action as 'insert' | undefined, cell)
      return
    }
    if (item.typeId === UNSTABLE_SPELLBOOK_TYPE_ID) {
      this.useUnstableSpellbook(item, action as 'read' | 'add' | undefined)
      return
    }
    if (item.typeId === DRIED_ROSE_TYPE_ID) {
      this.useDriedRose(item, action as 'summon' | 'direct' | 'outfit' | undefined, cell)
      return
    }
    if (item.typeId === CHALICE_OF_BLOOD_TYPE_ID) {
      requireRule(action === undefined || action === CHALICE_PRICK_ACTION, 'invalid-target', 'The chalice only offers PRICK')
      if (action === CHALICE_PRICK_ACTION) this.chalicePrickWarn(item as Mutable<ItemState>)
      else requireRule(false, 'unimplemented', 'The chalice has no default action')
      return
    }
    if (item.typeId === SANDALS_OF_NATURE_TYPE_ID) {
      requireRule(action === SANDALS_FEED_ACTION || action === SANDALS_ROOT_ACTION, 'invalid-target', 'The sandals only offer FEED and ROOT')
      if (action === SANDALS_FEED_ACTION) this.sandalsFeed(item as Mutable<ItemState>)
      else this.sandalsRoot(item as Mutable<ItemState>, cell)
      return
    }
    if (item.typeId === HORN_OF_PLENTY_TYPE_ID) {
      // `Item.execute(hero, action)`: no action means `defaultAction` (AC_SNACK).
      this.hornUse(item as Mutable<ItemState>, action as HornAction | undefined)
      return
    }
    if (item.typeId === ETHEREAL_CHAINS_TYPE_ID) {
      // `EtherealChains.AC_CAST`. A bare `use` runs `defaultAction` (CAST).
      requireRule(action === undefined || action === CHAINS_CAST_ACTION, 'invalid-target', 'The chains only offer CAST')
      this.chainsCast(item as Mutable<ItemState>, cell)
      return
    }
    if (item.typeId === ALCHEMISTS_TOOLKIT_TYPE_ID) {
      // `AlchemistsToolkit.AC_BREW` / `AC_ENERGIZE`; defaultAction is BREW.
      requireRule(action === undefined || action === TOOLKIT_BREW_ACTION || action === TOOLKIT_ENERGIZE_ACTION, 'invalid-target', 'The toolkit only offers BREW and ENERGIZE')
      this.toolkitUse(item as Mutable<ItemState>, action as 'brew' | 'energize' | undefined)
      return
    }
    if (item.typeId === TALISMAN_OF_FORESIGHT_TYPE_ID) {
      // `TalismanOfForesight.AC_SCRY`; defaultAction is SCRY.
      requireRule(action === undefined || action === TALISMAN_SCRY_ACTION, 'invalid-target', 'The talisman only offers SCRY')
      requireRule(cell !== undefined, 'invalid-target', 'SCRY requires a target cell')
      this.scry(item.id, cell)
      return
    }
    if (SPELL_TYPE_IDS.has(item.typeId)) {
      // `items/spells/*`: Spell.AC_CAST and SummonElemental.AC_IMBUE. The
      // spell branch does its own MagicImmune/consumption/turn handling.
      this.useSpell(item as Mutable<ItemState>, action as 'cast' | 'imbue' | undefined, cell)
      return
    }
    requireRule(action === undefined, 'unimplemented', 'Item action overrides are only implemented for the horn of plenty')
    if (item.typeId === 'item:kings-crown') {
      // `KingsCrown.execute(AC_WEAR)`: with no worn armor only `GLog.w(naked)`
      // happens; no turn is spent and the crown stays in the inventory.
      requireRule(item.location.kind === 'inventory', 'invalid-target', 'Crown must be carried')
      const armor = this.equippedArmor()
      if (!armor) {
        this.emit('log', this.w.hero, null, { action: 'crown-naked', itemId: item.id, messageKey: 'items.kingscrown.naked' }, this.w.hero.pos, this.w.hero.pos)
        return
      }
      // `WndChooseAbility(crown, armor, hero)`: exactly the three abilities of
      // `hero.heroClass.armorAbilities()`, in class order. Cancelling the window
      // keeps both the crown and the armor unchanged.
      const options = [...classArmorAbilities(this.w.hero.heroClass)]
      const requestId = `armor-ability:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'armor-ability', requestId, options, cancel: 'forbidden' } }
      this.emit('item', this.w.hero, null, { action: 'crown-choose', itemId: item.id, options }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (item.typeId === 'item:stylus') {
      const armorId = this.w.hero.equipment.armor
      const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
      const component = armor?.components.find(entry => entry.typeId === 'content:armor')
      requireRule(!!armor && !!component, 'invalid-target', 'Equip armor first')
      requireRule(!component!.data.glyph, 'invalid-target', 'Armor already has a glyph')
      const glyphs = ['thorns', 'entanglement', 'stone', 'brimstone', 'viscosity', 'sprint', 'repulsion', 'antimagic', 'guard', 'obscurity', 'stasis'] as const
      const glyph = glyphs[this.random.Int(glyphs.length)]!
      ;(component as Mutable<ComponentState>).data.glyph = glyph
      this.consume(item, 'consume')
      this.spend(this.w.hero, 1)
      this.emit('item', this.w.hero, null, { action: 'inscribe', itemId: armor!.id, glyph })
      this.advance()
      return
    }
    if (item.typeId === 'item:stone-of-enchantment') {
      // `InventoryStone.execute` never runs while MagicImmune is active.
      if (hasMagicImmunity(this.w.actors, this.w.hero.id)) return
      const weaponId = this.w.hero.equipment.weapon
      const weapon = weaponId ? this.w.items.find(entry => entry.id === weaponId) : undefined
      const weaponComponent = weapon?.components.find(entry => entry.typeId === 'content:weapon')
      if (weapon && weaponComponent) {
        requireRule(!weaponComponent.data.enchantment, 'invalid-target', 'Weapon already has an enchantment')
        const enchantment = this.randomSupportedWeaponEnchantment()
        ;(weaponComponent as Mutable<ComponentState>).data.enchantment = enchantment
        this.consume(item, 'consume')
        this.maybeRefundRunestone(item.typeId)
        this.spend(this.w.hero, 1)
        this.w.hero.invisible = 0
        this.emit('item', this.w.hero, null, { action: 'enchant', itemId: weapon.id, enchantment })
        this.advance()
        return
      }
      // Armor branch of `StoneOfEnchantment.onItemSelected`: `Armor.inscribe()`.
      const armorId = this.w.hero.equipment.armor
      const armor = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
      const armorComponent = armor?.components.find(entry => entry.typeId === 'content:armor')
      requireRule(!!armor && !!armorComponent, 'invalid-target', 'Equip a weapon or armor first')
      requireRule(!armorComponent!.data.glyph, 'invalid-target', 'Armor already has a glyph')
      const glyphs = ['thorns', 'entanglement', 'stone', 'brimstone', 'viscosity', 'sprint', 'repulsion', 'antimagic', 'guard', 'obscurity', 'stasis'] as const
      const glyph = glyphs[this.random.Int(glyphs.length)]!
      ;(armorComponent as Mutable<ComponentState>).data.glyph = glyph
      this.consume(item, 'consume')
      this.maybeRefundRunestone(item.typeId)
      this.spend(this.w.hero, 1)
      this.w.hero.invisible = 0
      this.emit('item', this.w.hero, null, { action: 'inscribe', itemId: armor!.id, glyph })
      this.advance()
      return
    }
    if (item.typeId === 'item:stone-of-augmentation' || item.typeId === 'item:stone-of-detect-magic' || item.typeId === 'item:stone-of-intuition') {
      // `InventoryStone.execute`: MagicImmune suppresses the USE action before
      // the target window opens (no turn, no consumption).
      if (hasMagicImmunity(this.w.actors, this.w.hero.id)) return
      const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = { kind: 'awaiting-selection', request: {
        kind: 'item', requestId, sourceItemId: item.id, candidates: this.candidates(item.typeId), cancel: 'allowed',
      } }
      this.emit('item', this.w.hero, null, { action: 'runestone-select', itemId: item.id, typeId: item.typeId, requestId }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (item.typeId === 'item:ethereal-chains') {
      const equipped = this.w.hero.equipment.artifact === item.id
      requireRule(equipped, 'invalid-target', 'Equip the chains first')
      const target = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.alignment === 'enemy' && this.distance(mob.pos, this.w.hero.pos) <= 5).sort((a, b) => this.distance(a.pos, this.w.hero.pos) - this.distance(b.pos, this.w.hero.pos))[0]
      requireRule(!!target, 'invalid-target', 'No enemy within range')
      for (let step = 0; step < 2; step++) {
        const width = this.map().width
        const dx = Math.sign(this.w.hero.pos % width - target!.pos % width)
        const dy = Math.sign(Math.floor(this.w.hero.pos / width) - Math.floor(target!.pos / width))
        const move = target!.pos + (Math.abs(this.w.hero.pos % width - target!.pos % width) >= Math.abs(Math.floor(this.w.hero.pos / width) - Math.floor(target!.pos / width)) ? dx : dy * width)
        if (move === this.w.hero.pos || move < 0 || move >= this.map().passable.length || !this.map().passable[move] || this.occupied(target!.id).includes(move)) break
        this.move(target!, move)
      }
      this.spend(this.w.hero, 1)
      this.emit('buff', this.w.hero, target!, { action: 'ethereal-chains', to: target!.pos }, this.w.hero.pos, target!.pos)
      this.advance()
      return
    }
    if (item.typeId === 'item:ankh') {
      const waterskin = this.w.items.find(entry => entry.typeId === 'item:waterskin' && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped') && entry.location.ownerId === this.w.hero.id)
      const skin = waterskin?.components.find(component => component.typeId === 'content:waterskin')
      requireRule(!!skin && Number(skin.data.volume) >= Number(skin.data.maxVolume), 'invalid-target', 'Waterskin must be full')
      ;(skin as Mutable<ComponentState>).data.volume = 0
      const ankh = item.components.find(component => component.typeId === 'content:ankh')
      requireRule(!!ankh, 'unimplemented', 'Ankh codec is missing')
      ;(ankh as Mutable<ComponentState>).data.blessed = true
      this.spend(this.w.hero, 1)
      this.emit('item', this.w.hero, null, { action: 'bless', itemId: item.id, typeId: item.typeId })
      this.advance()
      return
    }
    if (item.typeId === AMULET_TYPE_ID) {
      // `Amulet.actions` clears every action (END and DROP) while the hero has
      // AscensionChallenge, so only AC_END is reachable outside the ascent.
      requireRule(readAscensionState(this.w) === null, 'invalid-target', 'The Amulet has no actions while ascending')
      requireRule(item.location.kind === 'inventory' || item.location.kind === 'equipped', 'invalid-target', 'Amulet must be carried')
      // `Amulet.showAmuletScene(false)` -> `AmuletScene.noText = true`; the two
      // buttons are still `btnExit`/`btnStay`. No turn is spent.
      const requestId = `amulet:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'confirmation', requestId, messageKey: AMULET_END_MESSAGE_KEY, options: [...AMULET_CONFIRM_OPTIONS], cancel: 'forbidden' } }
      this.emit('item', this.w.hero, null, { action: 'amulet-use', itemId: item.id, typeId: item.typeId }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    requireRule(item.typeId === 'item:tengus-mask', 'unimplemented', 'Using this item is not implemented')
    requireRule(!this.w.hero.subclass, 'invalid-target', 'Hero already has a subclass')
    const requestId = `subclass:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'subclass', requestId, itemId: item.id, options: this.subclassOptions(), cancel: 'forbidden' } }
  }

export function addRechargingTurnsImpl(this: Engine, turns: number): void {
    const systems = this.w.systems as Mutable<ComponentState>[]
    let buff = systems.find(component => component.typeId === 'engine:recharging') as Mutable<ComponentState> | undefined
    if (!buff) { buff = { typeId: 'engine:recharging', version: 1, data: { turns: 0 } } as unknown as Mutable<ComponentState>; systems.push(buff) }
    buff.data.turns = Number(buff.data.turns ?? 0) + turns
  }

export function maybeRefundRunestoneImpl(this: Engine, typeId: ContentId): void {
    const points = pointsInTalent(this.w.hero.talents, 'recall-inscription')
    if (points <= 0 || this.w.hero.heroClass === 'cleric') return
    if (this.random.Int(20) < 1 + points) {
      this.giveItem(typeId)
      this.emit('item', this.w.hero, null, { action: 'recall-inscription', typeId }, this.w.hero.pos, this.w.hero.pos)
    }
  }

/** `WndAugment`: every augment but the current one, including NONE. */
export function augmentStoneOptionsImpl(this: Engine, item: ItemState): string[] {
    const weapon = item.components.find(component => component.typeId === 'content:weapon' || component.typeId === 'content:missile')
    const armor = item.components.find(component => component.typeId === 'content:armor')
    const current = String((weapon ?? armor)?.data.augment ?? 'none')
    const all = weapon ? ['speed', 'damage', 'none'] : ['defense', 'evasion', 'none']
    return all.filter(option => option !== current)
  }

/** `Potion.isKnown`/`Scroll.isKnown`/`Ring.isKnown`, including exotic base sharing. */
export function intuitionTypeKnownImpl(this: Engine, typeId: string): boolean {
    if (this.typeIsKnown(typeId)) return true
    const base = EXOTIC_POTION_BASE[typeId] ?? EXOTIC_SCROLL_BASE[typeId]
    return base !== undefined && this.typeIsKnown(base)
  }

/**
   * `WndGuess`: unknown classes in the selected item's Generator category.
   * Exotic items guess among the exotic variants of the unknown base classes.
   */
export function intuitionGuessOptionsImpl(this: Engine, item: ItemState): string[] {
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (!definition) return []
    if (definition.category === 'potion') {
      const unknown = POTION_APPEARANCE_CLASSES.filter(typeId => !this.intuitionTypeKnown(typeId))
      if (EXOTIC_POTION_BASE[item.typeId] !== undefined) {
        return unknown.map(base => Object.keys(EXOTIC_POTION_BASE).find(exotic => EXOTIC_POTION_BASE[exotic] === base))
          .filter((typeId): typeId is string => typeId !== undefined)
      }
      return [...unknown]
    }
    if (definition.category === 'scroll') {
      const unknown = SCROLL_APPEARANCE_CLASSES.filter(typeId => !this.intuitionTypeKnown(typeId))
      if (EXOTIC_SCROLL_BASE[item.typeId] !== undefined) {
        return unknown.map(base => Object.keys(EXOTIC_SCROLL_BASE).find(exotic => EXOTIC_SCROLL_BASE[exotic] === base))
          .filter((typeId): typeId is string => typeId !== undefined)
      }
      return [...unknown]
    }
    if (definition.category === 'ring') return RING_APPEARANCE_CLASSES.filter(typeId => !this.intuitionTypeKnown(typeId))
    return []
  }

/** `StoneOfDetectMagic.onItemSelected`: cursedKnown plus the four GLog tones. */
export function detectMagicOnItemImpl(this: Engine, item: Mutable<ItemState>): void {
    item.cursedKnown = true
    const weapon = item.components.find(component => component.typeId === 'content:weapon')
    const armor = item.components.find(component => component.typeId === 'content:armor')
    // Cursed enchantment/glyph classes are not in the modeled enchantment pools;
    // `item.cursed` is the complete negative-magic source available here.
    const negativeMagic = item.cursed === true
    const positiveMagic = item.level > 0
      || typeof weapon?.data.enchantment === 'string'
      || typeof armor?.data.glyph === 'string'
    const messageKey = positiveMagic && negativeMagic
      ? 'items.stones.stoneofdetectmagic.detected_both'
      : positiveMagic
        ? 'items.stones.stoneofdetectmagic.detected_good'
        : negativeMagic
          ? 'items.stones.stoneofdetectmagic.detected_bad'
          : 'items.stones.stoneofdetectmagic.detected_none'
    this.emit('log', this.w.hero, null, {
      action: 'stone-detect-magic', itemId: item.id, typeId: item.typeId,
      positiveMagic, negativeMagic, messageKey,
    }, this.w.hero.pos, this.w.hero.pos)
  }
