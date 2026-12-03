/**
 * Cloak and cleric spells — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { requireRule, RuleError, clone } from './validation'
import { cloakStealthActive, CLOAK_STEALTH_TURNS_KEY, cloakNormalizeCharge, cloakChargeCap, type CloakStealthReason, cloakDispelCharge } from './artifact-cloak'
import { isNegativeBuff, isPositiveBuff, MNEMONIC_EXCLUDED } from './buff-polarity'
import { pointsInTalent, effectiveStrength } from './talents'
import { WHITE_SCREEN_FLASH, type Mutable, type ItemState, type ComponentState, type HeroState, type Cell, type MobState, type CharState, type ActorState, type JsonObject, type ContentId } from './contracts'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'
import { shieldOfLightCast, CLERIC_BUFFS, DIVINE_SENSE_DURATION, heroDamageIntRange, type ClericHero, type ClericBuffState, type ClericSpellCastInput, type ClericSpellCastId, type ClericTarget, guidingLightCast, holyWeaponCast, holyWardCast, smiteCast, lifeLinkCast, lifeLinkDuration, radianceCast, spellChargeUse, clericCastFailure, spellCastCommonEffects, LIGHT_VIEW_DISTANCE, RADIANCE_LIGHT_TURNS, RADIANCE_LIGHT_TURNS_DARKNESS, type ClericEffect } from './cleric-spells'
import { levelViewDistance, isChallenged, CHALLENGE_BITS } from './challenges'
import { prolongLightImpl } from './light-buff'
import { ballistica, BallisticaFlags, trueDistance, neighbours8 } from './grid'
import { armorAbilityCost } from './class-armor'
import { beamingRestoreStasisAllyImpl, beginStasisImpl, restoreStasisAllyImpl, stasisAllyImpl, stasisDuration } from './cleric-stasis'
import { directAllyToCellImpl } from './cleric-allies'
import { HALLOWED_TERRAIN_VOLUME } from './hallowed-terrain'
import { weaponStrengthRequirement } from './content'
import { TRINKET_IDS } from './trinkets'

/**
   * `CloakOfShadows.execute(AC_STEALTH)`. The Web command is the aggregate UI
   * button, so it cancels the attached stealth or activates the best usable
   * cloak (worn artifact, else a carried one with Light Cloak). Activation
   * spends one turn and attaches `cloakStealth`; the next `tickArtifacts` (in
   * the same dispatch's `advance`) performs the buff's first act, exactly the
   * order upstream has when the buff actor acts at the current time.
   */
export function cloakStealthImpl(this: Engine): void {
    const hero = this.w.hero
    const cloaks = this.ownedCloaks()
    requireRule(cloaks.length > 0, 'invalid-target', 'Hero has no Cloak of Shadows')
    const active = cloaks.find(entry => cloakStealthActive(entry.data.data[CLOAK_STEALTH_TURNS_KEY]))
    if (active) {
      // `activeBuff.detach()`: cancelling takes no charge and spends no turn.
      this.finishCloakStealth(active.item, active.data, 'toggle')
      return
    }
    const light = pointsInTalent(hero.talents, 'light-cloak')
    const equipped = cloaks.find(entry => entry.item.location.kind === 'equipped' && entry.item.location.slot === 'artifact')
    const carried = cloaks
      .filter(entry => entry.item.location.kind === 'inventory')
      .sort((a, b) => Number(b.data.data.charge ?? 0) - Number(a.data.data.charge ?? 0))[0]
    const usable = (entry: { item: Mutable<ItemState>; data: Mutable<ComponentState> } | undefined): boolean =>
      !!entry && !entry.item.cursed && Number(entry.data.data.charge ?? 0) > 0
    const chosen = usable(equipped) ? equipped : light > 0 && usable(carried) ? carried : equipped ?? carried
    requireRule(!!chosen, 'invalid-target', 'Hero has no Cloak of Shadows')
    requireRule(chosen.item.location.kind === 'equipped' || light > 0, 'invalid-target', 'Cloak of Shadows must be equipped or the hero must have Light Cloak')
    requireRule(!chosen.item.cursed, 'invalid-target', 'A cursed cloak cannot be used')
    requireRule(!this.hasBuff(hero, 'buff:magic-immune'), 'invalid-target', 'Magic immunity blocks the cloak')
    // Upstream charge is an int clamped to the level-dependent cap. Normalize a
    // legacy save that stored a fractional/over-cap value through the old
    // generic meal-recharge path.
    const charge = cloakNormalizeCharge(chosen.item.level, chosen.data.data.charge)
    requireRule(charge >= 1, 'invalid-target', 'Cloak has no charge')
    chosen.data.data.charge = charge
    this.spend(hero, 1)
    chosen.data.data[CLOAK_STEALTH_TURNS_KEY] = 0
    ;(hero as Mutable<HeroState>).invisible = Math.max(hero.invisible, 1)
    this.onArtifactUsed()
    this.emit('buff', hero, null, {
      action: 'cloak-stealth', itemId: chosen.item.id, level: chosen.item.level,
      charge, chargeCap: cloakChargeCap(chosen.item.level), turnsToCost: 0,
    }, hero.pos, hero.pos)
  }

/** Owned cloak instances: worn in the artifact slot, or carried in the pack. */
export function ownedCloaksImpl(this: Engine): Array<{ item: Mutable<ItemState>; data: Mutable<ComponentState> }> {
    const hero = this.w.hero
    const result: Array<{ item: Mutable<ItemState>; data: Mutable<ComponentState> }> = []
    for (const item of this.w.items) {
      if (item.typeId !== 'item:cloak-of-shadows') continue
      const owned = item.location.kind === 'equipped'
        ? item.location.slot === 'artifact' && item.location.ownerId === hero.id
        : item.location.kind === 'inventory' && item.location.ownerId === hero.id
      if (!owned) continue
      const data = this.artifactComponent(item)
      if (data) result.push({ item: item as Mutable<ItemState>, data })
    }
    return result
  }

/**
   * End one cloak's `cloakStealth`. `attack`/`dispel` use
   * `cloakStealth.dispel()` (take a pending charge when `turnsToCost <= 0` and
   * clear all invisibility); detach-only reasons keep any remaining potion
   * duration. The engine's duration counter cannot distinguish sources, so a
   * value above 1 is left in place as the non-cloak invisibility.
   */
export function finishCloakStealthImpl(this: Engine, item: Mutable<ItemState>, data: Mutable<ComponentState>, reason: CloakStealthReason): void {
    const hero = this.w.hero
    const turns = data.data[CLOAK_STEALTH_TURNS_KEY]
    const charge = cloakNormalizeCharge(item.level, data.data.charge)
    data.data.charge = turns !== undefined && (reason === 'attack' || reason === 'dispel')
      ? cloakDispelCharge(charge, Number(turns))
      : charge
    delete data.data[CLOAK_STEALTH_TURNS_KEY]
    if (reason === 'attack' || reason === 'dispel') hero.invisible = 0
    else if (hero.invisible <= 1) hero.invisible = 0
    this.emit('buff', hero, null, {
      action: 'cloak-stealth-end', reason, itemId: item.id, charge: data.data.charge,
    }, hero.pos, hero.pos)
  }

/** `Invisibility.dispel()` for the attached cloak (attack/spell/ability paths). */
export function dispelCloakStealthImpl(this: Engine): void {
    const active = this.ownedCloaks().find(entry => cloakStealthActive(entry.data.data[CLOAK_STEALTH_TURNS_KEY]))
    if (active) this.finishCloakStealth(active.item, active.data, 'attack')
  }

/**
   * `CloakOfShadows.doUnequip`: moving the cloak to the pack keeps the
   * stealth only with Light Cloak; dropping it (`collect = false`) always ends
   * it. Other equipment slots are unaffected.
   */
export function handleCloakEquipmentChangeImpl(this: Engine, item: ItemState, collect: boolean): void {
    if (item.typeId !== 'item:cloak-of-shadows') return
    const data = this.artifactComponent(item) as Mutable<ComponentState> | undefined
    if (!data || !cloakStealthActive(data.data[CLOAK_STEALTH_TURNS_KEY])) return
    if (!collect || pointsInTalent(this.w.hero.talents, 'light-cloak') <= 0) {
      this.finishCloakStealth(item as Mutable<ItemState>, data, collect ? 'unequip' : 'drop')
    }
  }

/** Ally Warp slice: swap places with a nearby ally. */
export function allyWarpImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'ally-warp')
    requireRule(points > 0, 'unimplemented', 'Hero has no Ally Warp talent')
    const ally = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell && mob.alignment === 'ally')
    requireRule(!!ally && this.distance(hero.pos, ally.pos) <= 2 * points, 'invalid-target', 'Ally must be within range')
    const heroPos = hero.pos
    this.move(hero, ally.pos)
    this.move(ally, heroPos)
    this.spend(hero, 1)
    this.emit('move', hero, ally, { action: 'ally-warp' }, heroPos, ally.pos)
  }

/** Wall of Light slice: temporary perpendicular wall. */
export function wallOfLightImpl(this: Engine, cell: Cell): void {

    const hero = this.w.hero
    requireRule(!this.hasBuff(hero, 'buff:magic-immune'), 'invalid-target', 'Magic immunity blocks the Holy Tome')
    const points = pointsInTalent(hero.talents, 'wall-of-light')
    requireRule(points > 0, 'unimplemented', 'Hero has no Wall of Light talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 3, 'invalid-target', 'Holy Tome needs 3 charge')
    requireRule(this.validCell(cell) && this.map().heroFov[cell] && cell !== hero.pos, 'invalid-target', 'Wall target must be a visible map cell')
    const width = this.map().width
    const hx = hero.pos % width, hy = Math.floor(hero.pos / width)
    const tx = cell % width, ty = Math.floor(cell / width)
    const horizontal = Math.abs(tx - hx) >= Math.abs(ty - hy)
    const size = 2 * points + 1
    const cells: number[] = [], original: number[] = []
    for (let offset = -Math.floor(size / 2); offset <= Math.floor(size / 2); offset++) {
      const x = horizontal ? tx : tx + offset
      const y = horizontal ? ty + offset : ty
      if (x < 0 || y < 0 || x >= width || y >= Math.floor(this.map().terrain.length / width)) continue
      const target = x + y * width
      if (!this.map().passable[target]) continue
      cells.push(target); original.push(this.map().terrain[target]!)
    }
    requireRule(cells.length > 0, 'invalid-target', 'No passable cells for the wall')
    data!.data.charge = Number(data!.data.charge) - 3
    cells.forEach(cell => this.setTerrain(cell, Terrain.WALL))
    ;(this.w.hero as Mutable<HeroState>).lightWall = { cells, original, until: this.w.scheduler.now + 20 }
    this.spend(hero, 1)
    this.emit('terrain', hero, null, { action: 'wall-of-light', count: cells.length }, hero.pos, cell)
  }

/**
 * `HallowedGround.onTargetSelected`: path-distance radius from the target
 * through non-solid cells. Allies inside are healed (overflow/hero -> barrier,
 * capped at 30 total shielding); grounded enemies are rooted and illuminated.
 * A LifeLink ally is pulled into the affected list when exactly one of the pair
 * is inside the area.
 */
export function hallowedGroundImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'hallowed-ground')
    requireRule(points > 0, 'unimplemented', 'Hero has no Hallowed Ground talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 2, 'invalid-target', 'Holy Tome needs 2 charge')
    requireRule(this.validCell(cell) && this.map().heroFov[cell] && !this.map().solid[cell], 'invalid-target', 'Target must be visible and not solid')
    const radius = points
    const width = this.map().width
    const cells: number[] = []
    const seen = new Set<number>([cell])
    const queue: Array<{ cell: number; depth: number }> = [{ cell, depth: 0 }]
    while (queue.length > 0) {
      const current = queue.shift()!
      cells.push(current.cell)
      if (current.depth >= radius) continue
      for (const next of [current.cell - 1, current.cell + 1, current.cell - width, current.cell + width]) {
        if (next < 0 || next >= this.map().terrain.length || seen.has(next) || this.map().solid[next]) continue
        seen.add(next)
        queue.push({ cell: next, depth: current.depth + 1 })
      }
    }
    const affected = new Map<number, Mutable<CharState>>()
    for (const c of cells) {
      if (this.map().terrain[c] === Terrain.EMPTY || this.map().terrain[c] === Terrain.EMBERS || this.map().terrain[c] === Terrain.EMPTY_DECO) this.setTerrain(c, Terrain.GRASS)
      const ch = this.actorAt(c)
      if (ch && ch.hp > 0) affected.set(ch.id, ch)
    }
    // `HallowedGround.java`: `Blob.seed(cell, 20, HallowedTerrain.class)`; the
    // blob then evolves once per turn (`engine-fire.ts` tickHazards).
    this.addHazard('hallowed-terrain', cells, HALLOWED_TERRAIN_VOLUME, cells.map(() => HALLOWED_TERRAIN_VOLUME))
    const link = this.lifeLinkSpellAlly()
    if (link) {
      if (affected.has(hero.id) && !affected.has(link.id)) affected.set(link.id, link)
      else if (!affected.has(hero.id) && affected.has(link.id)) affected.set(hero.id, hero)
    }
    for (const ch of affected.values()) {
      if (ch.alignment === 'ally') {
        if (ch === hero || ch.hp === ch.ht) {
          // `HallowedGround.java:142-144`: `min(15, 30 - shielding)` then the
          // computed grant floats as `SHIELDING`, even when it is zero.
          const barrier = Math.max(0, Math.min(15, 30 - ch.shielding))
          if (barrier > 0) this.incBarrierShield(ch, barrier)
          this.emit('buff', ch, null, { action: 'hallowed-ground-shield', amount: barrier, shielding: ch.shielding }, ch.pos, ch.pos)
        } else {
          const barrier = Math.max(15 - (ch.ht - ch.hp), 0)
          const healed = 15 - barrier
          ch.hp += healed
          // `HallowedGround.java:147-152`: the healed part floats as `HEALING`
          // and the overflow, if any, as `SHIELDING`.
          if (healed > 0) this.emit('heal', ch, ch, { amount: healed, action: 'hallowed-ground-heal' }, ch.pos, ch.pos)
          if (barrier > 0) {
            this.incBarrierShield(ch, barrier)
            this.emit('buff', ch, null, { action: 'hallowed-ground-shield', amount: barrier, shielding: ch.shielding }, ch.pos, ch.pos)
          }
        }
      } else if (!this.charFlying(ch)) {
        this.attachClericBuff(ch, CLERIC_BUFFS.Illuminated, 'affect')
        ;(ch as Mutable<MobState>).rooted = true
        ;(ch as Mutable<MobState>).rootedTurns = Math.max((ch as Mutable<MobState>).rootedTurns ?? 0, 2)
      }
    }
    this.spend(hero, 1)
    this.castClericSpellCommon('hallowed-ground', 2, link?.id ?? null)
    this.emit('buff', hero, null, { action: 'hallowed-ground', radius }, hero.pos, cell)
  }

/**
 * `BlessSpell.onTargetSelected`: any visible character can be blessed. The hero
 * branch prolongs `Bless` and gains a barrier; every other branch prolongs the
 * longer mob `Bless` and heals (overflow becomes barrier, capped at 3x heal).
 * A LifeLink ally mirrors the effect in the opposite direction.
 */
export function blessImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'bless')
    requireRule(points > 0, 'unimplemented', 'Hero has no Bless talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 1, 'invalid-target', 'Holy Tome needs at least 1 charge')
    const target = cell === hero.pos
      ? hero
      : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell)
    requireRule(!!target && !!this.map().heroFov[cell], 'invalid-target', 'Target must be the hero or a visible character')
    const link = this.lifeLinkSpellAlly()
    const now = this.w.scheduler.now
    const grantBarrier = (ch: Mutable<CharState>, amount: number): void => {
      this.applyBarrier(ch, amount)
      // `BlessSpell.java:104` / `:121`: the computed grant floats as `SHIELDING`.
      this.emit('buff', ch, null, { action: 'bless-shield', amount, shielding: ch.shielding }, ch.pos, ch.pos)
    }
    const affect = (ch: Mutable<CharState>): void => {
      if (ch === hero) {
        const until = Math.max(hero.blessUntil ?? 0, now + 2 + 4 * points)
        ;(hero as Mutable<HeroState>).blessUntil = until
        this.attachClericBuff(hero, 'buff:bless', 'prolong', until - now)
        grantBarrier(hero, 5 + 5 * points)
      } else {
        this.attachClericBuff(ch, 'buff:bless', 'prolong', 5 + 5 * points)
        const totalHeal = 5 + 5 * points
        const missing = ch.ht - ch.hp
        if (missing < totalHeal) {
          const barrier = Math.max(totalHeal - missing, 0)
          if (ch.hp !== ch.ht) {
            // `BlessSpell.java:114-116`: only the restored part floats, as `HEALING`.
            const healed = ch.ht - ch.hp
            ch.hp = ch.ht
            this.emit('heal', ch, ch, { amount: healed, action: 'bless-heal' }, ch.pos, ch.pos)
          }
          if (barrier > 0) grantBarrier(ch, barrier)
        } else {
          ch.hp += totalHeal
          // `BlessSpell.java:124`: the full heal floats as `HEALING`.
          this.emit('heal', ch, ch, { amount: totalHeal, action: 'bless-heal' }, ch.pos, ch.pos)
        }
      }
      if (ch.alignment !== 'ally' && hero.subclass === 'priest') {
        this.attachClericBuff(ch, CLERIC_BUFFS.Illuminated, 'affect')
      }
    }
    affect(target)
    this.spend(hero, 1)
    if (link) {
      if (target === hero) affect(link)
      else if (link.id === target.id) affect(hero)
    }
    this.castClericSpellCommon('bless', 1, link?.id ?? null)
    this.emit('buff', hero, target, { action: 'bless', turns: target === hero ? 2 + 4 * points : 5 + 5 * points }, hero.pos, target.pos)
  }

/** Mnemonic Prayer slice: extend positive ally buffs or negative enemy buffs. */
export function mnemonicPrayerImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'mnemonic-prayer')
    requireRule(points > 0, 'unimplemented', 'Hero has no Mnemonic Prayer talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 1, 'invalid-target', 'Holy Tome needs at least 1 charge')
    const target = cell === hero.pos ? hero : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell)
    requireRule(!!target && (target === hero || !!this.map().heroFov[cell]), 'invalid-target', 'Target must be the hero or a visible character')
    const extension = 2 + points

    const affect = (ch: Mutable<CharState>, ally: boolean): void => {
      for (const id of [...ch.buffIds]) {
        const buff = this.w.actors.find(actor => actor.id === id && actor.active)
        if (!buff) continue
        const buffData = buff.components[0]?.data as Mutable<Record<string, unknown>> | undefined
        if (!buffData || buffData.mnemonicExtended === true) continue
        if (ally) {
          if (!isPositiveBuff(buff.typeId) || MNEMONIC_EXCLUDED.has(buff.typeId)) continue
        } else if (!isNegativeBuff(buff.typeId)) {
          continue
        }
        if (buff.typeId === 'buff:healing') {
          // `Healing.increaseHeal(int)`: the whole extension becomes healing.
          buffData.left = Number(buffData.left ?? 0) + extension
        } else if (buff.typeId === 'buff:sungrass-health') {
          // `Sungrass.Health.boost(int)` adds flat healing.
          buffData.level = Number(buffData.level ?? 0) + extension
        } else if (buffData.left !== undefined) {
          // `FlavourBuff` and every bespoke timed buff use `Buff.affect/extend`,
          // which adds to the remaining duration.
          buffData.left = Number(buffData.left) + extension
        }
        buffData.mnemonicExtended = true
      }
      const action = ally ? 'mnemonic-prayer-charge' : 'mnemonic-prayer-debuff'
      this.emit('buff', hero, ch, { action, cell: ch.pos, turns: extension, positive: ally, visible: ch === hero || !!this.map().heroFov[ch.pos] }, hero.pos, ch.pos)
    }

    const lifeLink = this.lifeLinkSpellAlly()
    if (target.alignment === 'ally') {
      affect(target as Mutable<CharState>, true)
      // `MnemonicPrayer.onCast`: hero -> LifeLink ally and ally -> hero.
      if (lifeLink && target.id === hero.id) affect(lifeLink as Mutable<CharState>, true)
      else if (lifeLink && target.id === lifeLink.id) affect(hero as Mutable<CharState>, true)
    } else {
      affect(target as Mutable<CharState>, false)
      this.attachClericBuff(target as Mutable<CharState>, CLERIC_BUFFS.Illuminated, 'affect')
    }

    this.spend(hero, 0)
    this.castClericSpellCommon('mnemonic-prayer', 1)
    this.emit('buff', hero, target, { action: 'mnemonic-prayer', turns: extension }, hero.pos, target.pos)
  }

/** Holy Lance slice: high single-target damage with cooldown. */
export function holyLanceImpl(this: Engine, cell: Cell): void {

    const hero = this.w.hero
    requireRule(!this.hasBuff(hero, 'buff:magic-immune'), 'invalid-target', 'Magic immunity blocks the Holy Tome')
    const points = pointsInTalent(hero.talents, 'holy-lance')
    requireRule(points > 0, 'unimplemented', 'Hero has no Holy Lance talent')
    requireRule((hero.holyLanceReadyAt ?? 0) <= this.w.scheduler.now, 'invalid-target', 'Holy Lance is cooling down')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 4, 'invalid-target', 'Holy Tome needs 4 charge')
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell && mob.alignment === 'enemy')
    requireRule(!!target && !!this.map().heroFov[cell], 'invalid-target', 'No visible enemy')
    const min = 30 + 15 * (points - 1), max = 55 + 28 * (points - 1)
    const properties = (this.dep.definitions.get(target.typeId) as { properties?: readonly string[] } | undefined)?.properties ?? []
    const amount = properties.includes('DEMONIC') || properties.includes('UNDEAD') ? max : heroDamageIntRange(this.random, min, max, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))
    this.damage(target, amount, hero, false, { sourceBuff: 'spell:cleric' })
    ;(this.w.hero as Mutable<HeroState>).holyLanceReadyAt = this.w.scheduler.now + 30
    this.spend(hero, 1)
    this.castClericSpellCommon('holy-lance', 4)
    this.emit('attack', hero, target, { hit: true, damage: amount, holyLance: true }, hero.pos, target.pos)
  }

/** Aura of Protection slice: temporary self/ally damage reduction. */
export function auraOfProtectionImpl(this: Engine): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'aura-of-protection')
    requireRule(points > 0, 'unimplemented', 'Hero has no Aura of Protection talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 2, 'invalid-target', 'Holy Tome needs 2 charge')
    ;(hero as Mutable<HeroState>).auraUntil = this.w.scheduler.now + 20
    ;(hero as Mutable<HeroState>).auraReduction = 0.2 + 0.1 * (points - 1)
    this.spend(hero, 1)
    this.castClericSpellCommon('aura-of-protection', 2)
    this.emit('buff', hero, null, { action: 'aura-of-protection', reduction: hero.auraReduction ?? 0 }, hero.pos, hero.pos)
  }

/** Lay on Hands slice: heal an ally or shield the paladin. */
/**
 * `LayOnHands.onTargetSelected`: heals any character within Chebyshev distance
 * 1 (including the hero and enemies). Missing health overflows into barrier,
 * capped at 3x the total heal. The hero barrier branch uses the same cap.
 */
export function layOnHandsImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'lay-on-hands')
    requireRule(points > 0, 'unimplemented', 'Hero has no Lay on Hands talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 1, 'invalid-target', 'Holy Tome needs at least 1 charge')
    requireRule(this.validCell(cell) && this.distance(hero.pos, cell) <= 1, 'invalid-target', 'Target must be adjacent')
    const target = cell === hero.pos
      ? hero
      : this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell)
    requireRule(!!target, 'invalid-target', 'No target')
    const link = this.lifeLinkSpellAlly()
    const totalHeal = 10 + 5 * points
    const shield = (ch: Mutable<CharState>, amount: number): void => {
      if (amount > 0) this.incBarrierShield(ch, amount)
      // `LayOnHands.java:116,130`: the computed grant floats as `SHIELDING`.
      this.emit('buff', ch, null, { action: 'lay-on-hands-shield', amount, shielding: ch.shielding }, ch.pos, ch.pos)
    }
    const affect = (ch: Mutable<CharState>): void => {
      if (ch === hero) {
        shield(ch, Math.max(0, Math.min(totalHeal, 3 * totalHeal - ch.shielding)))
        return
      }
      const missing = ch.ht - ch.hp
      if (missing < totalHeal) {
        const overflow = totalHeal - missing
        if (ch.hp !== ch.ht) {
          ch.hp = ch.ht
          // `LayOnHands.java:122`: only the restored part floats as `HEALING`.
          this.emit('heal', ch, ch, { amount: missing, action: 'lay-on-hands-heal' }, ch.pos, ch.pos)
        }
        shield(ch, Math.max(0, Math.min(overflow, 3 * totalHeal - ch.shielding)))
      } else {
        ch.hp += totalHeal
        this.emit('heal', ch, ch, { amount: totalHeal, action: 'lay-on-hands-heal' }, ch.pos, ch.pos)
      }
    }
    affect(target)
    this.spend(hero, 1)
    if (link) {
      if (target === hero) affect(link)
      else if (link.id === target.id) affect(hero)
    }
    this.castClericSpellCommon('lay-on-hands', 1, link?.id ?? null)
  }

/** Holy Intuition slice: reveal curse knowledge of one carried unidentified item. */
export function holyIntuitionImpl(this: Engine): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'holy-intuition')
    requireRule(points > 0, 'unimplemented', 'Hero has no Holy Intuition talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    const cost = points >= 2 ? 2 : 3
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= cost, 'invalid-target', 'Holy Tome needs more charge')
    const item = this.w.items.find(entry => entry.location.kind === 'inventory' && entry.location.ownerId === hero.id && !entry.identified)
    requireRule(!!item, 'invalid-target', 'No unidentified item carried')
    data!.data.charge = Number(data!.data.charge) - cost
    item.cursedKnown = true
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'holy-intuition', itemId: item.id, typeId: item.typeId, cursedKnown: true }, hero.pos, hero.pos)
  }

/**
 * `Cleanse.onCast`: removes every NEGATIVE buff from the hero, all visible
 * allies and the LifeLink ally (even outside FOV), then grants barrier 10 x
 * points. From rank 2 the targets also gain Cleansing immunity for
 * `2 * (points - 1)` turns. Instant: spends one turn, no `next`.
 */
export function cleanseImpl(this: Engine): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'cleanse')
    requireRule(points > 0, 'unimplemented', 'Hero has no Cleanse talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 2, 'invalid-target', 'Holy Tome needs 2 charge')
    const affected: Mutable<CharState>[] = [hero]
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId || mob.alignment !== 'ally') continue
      if (this.map().heroFov[mob.pos]) affected.push(mob)
    }
    const link = this.lifeLinkSpellAlly()
    if (link && !affected.includes(link)) affected.push(link)
    const immunity = 2 * (points - 1)
    for (const ch of affected) {
      // `Cleanse.onCast` detaches every NEGATIVE buff; Roots/Paralysis are
      // character fields in the Web port, so clear them alongside the actors.
      this.detachNegativeBuffs(ch)
      if (ch.rooted) { ch.rooted = false; ch.rootedTurns = 0 }
      ch.paralysed = 0
      if (immunity > 0) (ch as Mutable<CharState>).cleanseTurns = Math.max(ch.cleanseTurns ?? 0, immunity)
      this.applyBarrier(ch, 10 * points)
      this.emit('buff', ch, null, { action: 'cleanse', shielding: 10 * points }, ch.pos, ch.pos)
    }
    this.spend(hero, 1)
    this.castClericSpellCommon('cleanse', 2, link?.id ?? null)
  }

/** Sunray slice: spend one Holy Tome charge to damage/blind an enemy. */
export function sunrayImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'sunray')
    requireRule(points > 0, 'unimplemented', 'Hero has no Sunray talent')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= 1, 'invalid-target', 'Holy Tome needs at least 1 charge')
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell && mob.alignment === 'enemy')
    requireRule(!!target && !!this.map().heroFov[cell], 'invalid-target', 'No visible enemy')
    const max = 8 + 4 * (points - 1)
    const properties = (this.dep.definitions.get(target.typeId) as { properties?: readonly string[] } | undefined)?.properties ?? []
    const amount = properties.includes('DEMONIC') || properties.includes('UNDEAD') ? max : heroDamageIntRange(this.random, 4 + 2 * (points - 1), max, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))
    this.damage(target, amount, hero, false, { sourceBuff: 'spell:cleric' })
    if (target.hp > 0) this.addBuff(target, 'blindness', 4 + 2 * (points - 1))
    this.spend(hero, 1)
    this.castClericSpellCommon('sunray', 1)
    this.emit('attack', hero, target, { hit: true, damage: amount, sunray: true }, hero.pos, target.pos)
  }

/** Light Reading allows casting from a carried, unequipped Holy Tome. */
export function holyTomeImpl(this: Engine): Mutable<ItemState> | undefined {
    const equippedId = this.w.hero.equipment.artifact
    const equipped = equippedId ? this.w.items.find(entry => entry.id === equippedId) : undefined
    if (equipped?.typeId === 'item:holy-tome') return equipped
    if (pointsInTalent(this.w.hero.talents, 'light-reading') > 0) {
      return this.w.items.find(entry => entry.typeId === 'item:holy-tome' && entry.location.kind === 'inventory' && entry.location.ownerId === this.w.hero.id)
    }
    return equipped
  }

/**
   * `PowerOfMany.getPoweredAlly()`: the live ally currently carrying the
   * Power of Many marker. The marker actor, not the cached id, is authoritative:
   * upstream scans for `PowerBuff`, so an expired marker leaves no powered ally.
   */
export function poweredLifeLinkAllyImpl(this: Engine): Mutable<MobState> | undefined {
    const id = this.w.hero.poweredAllyId
    if (id == null) return undefined
    return this.w.mobs.find(mob => mob.id === id && mob.active && mob.hp > 0 && mob.alignment === 'ally' && this.hasBuff(mob, 'buff:power-buff'))
  }

/**
   * The ally that cleric spells mirror onto. Upstream requires BOTH
   * `PowerOfMany.PowerBuff` (the powered ally) and
   * `LifeLinkSpell.LifeLinkSpellBuff`; a merely powered ally is not enough.
   */
export function lifeLinkSpellAllyImpl(this: Engine): Mutable<MobState> | undefined {
    const ally = this.poweredLifeLinkAlly()
    return ally && this.hasBuff(ally, CLERIC_BUFFS.LifeLinkSpellBuff) ? ally : undefined
  }

/** `ClericSpell.onSpellCast`: shared dispel, shield, charge, artifact and subclass effects. */
export function castClericSpellCommonImpl(this: Engine, spell: ClericSpellCastId, chargeUse: number, allyId?: number | null): void {
    const lifeLinkAllyId = allyId === undefined ? this.lifeLinkSpellAlly()?.id ?? null : allyId
    this.applyClericEffects(spellCastCommonEffects({ ...this.clericCastInput(), lifeLinkAllyId }, spell, chargeUse))
  }

/**
   * `LifeLinkSpell.onCast` (Cleric T4 talent spell, 2 Holy Tome charges,
   * spends one turn). Links the hero to the powered ally: both carry `LifeLink`
   * pointing at each other and the ally carries `LifeLinkSpellBuff`. The Stasis
   * fallback is unreachable until Stasis itself is implemented.
   */
export function lifeLinkImpl(this: Engine): void {
    this.requireCleric()
    const hero = this.w.hero
    const powered = this.poweredLifeLinkAlly()
    const dormant = powered ? undefined : stasisAllyImpl.call(this)
    const ally = powered ?? dormant
    const cast = lifeLinkCast({
      ...this.clericCastInput(),
      lifeLinkAllyId: ally?.id ?? null,
      stasisAllyId: dormant?.id ?? null,
    })
    if (!cast.ok) throw this.clericCastError(cast.reason)
    this.applyClericEffects(cast.effects)
    if (dormant) {
      // Upstream links the dormant Stasis ally too and clears the fresh timers
      // so they do not act while it is out of the world.
      const duration = lifeLinkDuration(pointsInTalent(hero.talents, 'life-link'))
      this.attachClericBuff(dormant, CLERIC_BUFFS.LifeLink, 'prolong', duration, hero.id)
      this.attachClericBuff(dormant, CLERIC_BUFFS.LifeLinkSpellBuff, 'prolong', duration)
      for (const buff of this.w.actors) {
        if (buff.kind !== 'buff' || buff.components[0]?.data.targetId !== dormant.id) continue
        if (buff.typeId === CLERIC_BUFFS.LifeLink || buff.typeId === CLERIC_BUFFS.LifeLinkSpellBuff) buff.time = this.w.scheduler.now
      }
    }
    this.emit('buff', hero, ally ?? null, {
      action: 'life-link',
      charge: cast.chargeUse,
      allyId: ally?.id ?? null,
      turns: this.clericBuffTurns(CLERIC_BUFFS.LifeLink) ?? 0,
    }, hero.pos, ally?.pos ?? hero.pos)
  }

/**
   * `BeamingRay.onTargetSelected` (Cleric T4 talent, 1 Holy Tome charge, one
   * turn). Teleports the Power-of-Many ally to the selected cell, or to the
   * nearest legal adjacent cell when the selected cell is solid/out of FOV/
   * occupied. The destination must be within `4 * points` tiles of the ally
   * (halved for IMMOVABLE allies). The ally then gets `BeamingRayBoost` for 10
   * turns pointing at the nearest enemy within 4 tiles of the destination.
   *
   * Upstream's enemy scan keeps the FARTHER target: it replaces the current
   * choice while `trueDistance(chosen, ally) < trueDistance(candidate, ally)`,
   * so the last scanned candidate farther from the ally wins. That quirk is
   * replicated because target selection is gameplay-visible.
   *
   * `ScrollOfTeleportation.appear` is a bare `Char.move` plus visuals, so the
   * engine updates `pos` directly instead of calling the trap-pressing `move`.
   */
export function beamingRayImpl(this: Engine, cell: Cell): void {
    this.requireCleric()
    requireRule(this.validCell(cell), 'invalid-target', 'Invalid spell target')
    const hero = this.w.hero
    const map = this.map()
    const powered = this.poweredLifeLinkAlly()
    const dormant = powered ? undefined : stasisAllyImpl.call(this)
    const ally = powered ?? dormant
    const input = {
      ...this.clericCastInput(),
      lifeLinkAllyId: ally?.id ?? null,
      stasisAllyId: dormant?.id ?? null,
    }
    const chargeUse = spellChargeUse('beaming-ray', input.hero, input.buffs)
    const failure = clericCastFailure(input, 'beaming-ray', chargeUse)
    if (failure) throw this.clericCastError(failure)
    requireRule(!!ally, 'invalid-target', 'Beaming Ray requires a powered ally')
    // With no powered ally upstream temporarily measures distances from the
    // hero, then swaps in the Stasis ally for the actual teleport.
    const reference = powered ?? hero
    const points = pointsInTalent(hero.talents, 'beaming-ray')
    const width = map.width
    let telePos = cell
    const occupied = (index: number): boolean => this.actorAt(index) !== null
    if (map.solid[telePos] || !map.heroFov[telePos] || occupied(telePos)) {
      telePos = -1
      const offsets = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]
      for (const offset of offsets) {
        const candidate = cell + offset
        if (!this.validCell(candidate)) continue
        if (occupied(candidate) || !map.heroFov[candidate]) continue
        if (!map.passable[candidate] && !(this.charFlying(ally!) && map.pit[candidate])) continue
        if (telePos === -1 || trueDistance(width, telePos, reference.pos) > trueDistance(width, candidate, reference.pos)) {
          telePos = candidate
        }
      }
    }
    requireRule(telePos >= 0, 'invalid-target', 'There is no space for your ally to appear')
    const range = this.charProperties(ally!).includes('IMMOVABLE') ? Math.trunc((4 * points) / 2) : 4 * points
    requireRule(this.distance(ally!.pos, telePos) <= range, 'invalid-target', 'That position is out of range')

    const from = ally!.pos
    const live = ally as Mutable<MobState>
    live.previousPos = from
    if (dormant) beamingRestoreStasisAllyImpl.call(this, live, telePos)
    else {
      live.pos = telePos
      this.emit('move', live, hero, { action: 'beaming-ray', teleport: true }, from, telePos)
    }

    let chTarget: Mutable<MobState> | undefined
    // Upstream checks the CLICKED cell for an exact enemy, not the resolved
    // teleport cell: clicking an enemy makes the ally appear beside it while
    // the enemy itself is still marked. Only this exact enemy is illuminated.
    const exact = this.actorAt(cell)
    const exactTarget = exact && exact.kind === 'mob' && exact.alignment === 'enemy' && exact.hp > 0 && exact.active
      ? exact as Mutable<MobState>
      : undefined
    if (exactTarget) {
      chTarget = exactTarget
    } else {
      for (const mob of this.w.mobs) {
        if (!mob.active || mob.hp <= 0 || mob.alignment !== 'enemy' || mob.levelId !== this.w.currentLevelId) continue
        if (this.distance(mob.pos, telePos) > 4) continue
        if (!chTarget) { chTarget = mob; continue }
        // Upstream bug/order quirk: replace when the current choice is CLOSER.
        if (trueDistance(width, chTarget.pos, live.pos) < trueDistance(width, mob.pos, live.pos)) chTarget = mob
      }
    }
    if (chTarget) {
      live.target = chTarget.pos
      live.enemyId = chTarget.id
      live.enemySeen = true
      live.alerted = true
    }

    const effects: ClericEffect[] = [{
      kind: 'attach-buff', targetId: live.id, buff: CLERIC_BUFFS.BeamingRayBoost,
      mode: 'prolong', turns: 10, targetObjectId: chTarget?.id,
    }]
    if (exactTarget && hero.subclass === 'priest') {
      effects.push({ kind: 'attach-buff', targetId: exactTarget.id, buff: CLERIC_BUFFS.Illuminated, mode: 'affect' })
    }
    effects.push({ kind: 'spend-time', actorId: hero.id, amount: 1 })
    effects.push({ kind: 'actor-next', actorId: hero.id })
    effects.push(...spellCastCommonEffects(input, 'beaming-ray', chargeUse))
    this.applyClericEffects(effects)
    this.emit('buff', hero, live, {
      action: 'beaming-ray', charge: chargeUse, allyId: live.id,
      targetObject: chTarget?.id ?? 0, cell: telePos, range,
    }, hero.pos, telePos)
  }

/**
   * `ShieldOfLight.onTargetSelected` (Cleric T1 talent, 1 Holy Tome charge,
   * instant). The tracker is attached to the HERO and stores the selected
   * enemy id in `object`; the enemy itself gets nothing (except the Priest
   * illumination). Only damage from that enemy is reduced, inside
   * `Char.defenseProc` (see `attack`). Upstream rejects a null target, an ALLY
   * alignment target, an out-of-FOV target and the hero's own cell (the hero is
   * ALLY), all with `GLog.w(Messages.get(this, "no_target"))` and no time or
   * charge spent; the same holds when the talent/tome/charge gates fail.
   *
   * Recasting re-points `object` at the new enemy even when `Buff.prolong` keeps
   * a longer remaining duration.
   *
   * LifeLink: upstream also mirrors the tracker to
   * `PowerOfMany.getPoweredAlly()` when that ally carries
   * `LifeLinkSpell.LifeLinkSpellBuff` (3 turns).
   */
/**
   * `Stasis.onCast` (Cleric tier-4 talent, 2 charges, or free while the ally is
   * already in stasis). With a live powered ally it removes the ally from the
   * world and starts `StasisBuff`; the next cast while that buff is up calls
   * `StasisBuff.act()` (restore beside the hero) and spends no charge/turn.
   */
export function stasisImpl(this: Engine): void {
    this.requireCleric()
    const hero = this.w.hero
    const dormant = stasisAllyImpl.call(this)
    const activeAlly = dormant ? undefined : this.poweredLifeLinkAlly()
    const input = {
      ...this.clericCastInput(),
      lifeLinkAllyId: activeAlly?.id ?? null,
      stasisAllyId: dormant?.id ?? null,
    }
    const chargeUse = spellChargeUse('stasis', input.hero, input.buffs)
    const failure = clericCastFailure(input, 'stasis', chargeUse)
    if (failure) throw this.clericCastError(failure)

    if (dormant) {
      // Free recast: `onSpellCast` still runs, then `StasisBuff.act()` restores
      // the ally. `super.act()` detaches the FlavourBuff, and no turn is spent.
      this.applyClericEffects(spellCastCommonEffects(input, 'stasis', 0))
      const restored = restoreStasisAllyImpl.call(this)
      this.removeBuffType(hero, CLERIC_BUFFS.Stasis)
      hero.stasisAllyId = null
      this.emit('buff', hero, restored ?? null, {
        action: 'stasis-restore', charge: 0, allyId: restored?.id ?? dormant.id,
      }, hero.pos, restored?.pos ?? hero.pos)
      return
    }

    requireRule(!!activeAlly, 'invalid-target', 'Stasis requires a powered ally')
    const duration = stasisDuration(pointsInTalent(hero.talents, 'stasis'))
    this.applyClericEffects(spellCastCommonEffects(input, 'stasis', chargeUse))
    beginStasisImpl.call(this, activeAlly!, duration)
    this.applyClericEffects([
      { kind: 'spend-time', actorId: hero.id, amount: 1 },
      { kind: 'actor-next', actorId: hero.id },
    ])
    this.emit('buff', hero, activeAlly!, {
      action: 'stasis', charge: chargeUse, allyId: activeAlly!.id, turns: duration,
    }, hero.pos, activeAlly!.pos)
  }

export function shieldOfLightImpl(this: Engine, cell: Cell): void {
    this.requireCleric()
    requireRule(this.validCell(cell), 'invalid-target', 'Invalid spell target')
    const hero = this.w.hero
    const target = this.actorAt(cell)
    const ally = this.lifeLinkSpellAlly()
    const cast = shieldOfLightCast({
      ...this.clericCastInput(),
      target: target ? this.clericTarget(target) : null,
      visible: this.map().heroFov[cell] === true,
      lifeLinkAllyId: ally?.id ?? null,
    })
    if (!cast.ok) throw this.clericCastError(cast.reason)
    this.applyClericEffects(cast.effects)
    const tracker = this.clericBuffOf(hero, CLERIC_BUFFS.ShieldOfLight)
    this.emit('buff', hero, target, {
      action: 'shield-of-light',
      charge: cast.chargeUse,
      targetObject: Number(tracker?.components[0]?.data.object ?? 0),
      turns: Number(tracker?.components[0]?.data.left ?? 0),
    }, hero.pos, cell)
  }

/**
   * Compatibility entry only. `Talent.SEARING_LIGHT` is a passive bonus on
   * physical attacks against illuminated enemies; the old active searing-light
   * slice was not an upstream spell and must not be treated as one.
   */
export function searingLightImpl(this: Engine): void {
    throw new RuleError('unimplemented', 'Searing Light is a passive talent; it has no active Holy Tome spell')
  }

export function requireClericImpl(this: Engine): void {
    requireRule(this.w.hero.heroClass === 'cleric', 'invalid-target', 'Cleric spells require the Cleric class')
  }

export function clericHeroImpl(this: Engine): ClericHero {
    const hero = this.w.hero
    return {
      id: hero.id, pos: hero.pos, heroClass: hero.heroClass, subclass: hero.subclass,
      level: hero.level, strength: effectiveStrength(hero), talents: hero.talents,
    }
  }

export function actorByIdImpl(this: Engine, id: number): Mutable<CharState> | undefined {
    if (this.w.hero.id === id) return this.w.hero
    return this.w.mobs.find(mob => mob.id === id && mob.active && mob.hp > 0)
  }

/** The active buff actor of `typeId` attached to `target` (upstream `target.buff(...)`). */
export function clericBuffOfImpl(this: Engine, target: { readonly id: number }, typeId: string): Mutable<ActorState> | undefined {
    return this.w.actors.find(entry => entry.active && entry.typeId === typeId && entry.components[0]?.data.targetId === target.id)
  }

export function clericBuffTurnsImpl(this: Engine, typeId: string): number | undefined {
    const actor = this.clericBuffOf(this.w.hero, typeId)
    return actor ? Number(actor.components[0]!.data.left ?? 0) : undefined
  }

export function clericBuffStateImpl(this: Engine): ClericBuffState {
    const hero = this.w.hero
    return {
      holyWeaponTurns: this.clericBuffTurns(CLERIC_BUFFS.HolyWeapon),
      holyWardTurns: this.clericBuffTurns(CLERIC_BUFFS.HolyWard),
      guidingLightCooldownTurns: this.clericBuffTurns(CLERIC_BUFFS.GuidingLightPriestCooldown),
      searingLightCooldownTurns: this.clericBuffTurns(CLERIC_BUFFS.SearingLightCooldown),
      // Satiated Spells is stored on the hero until the next spell cast consumes it.
      satiatedSpellsTracker: (hero.satiatedShield ?? 0) > 0,
      ascendedForm: (hero.ascendedUntil ?? 0) > this.w.scheduler.now,
      stasisBuffTurns: this.clericBuffTurns(CLERIC_BUFFS.Stasis),
    }
  }

/** Only a Holy Tome may cast these spells (Light Reading allows carrying it). */
export function clericTomeImpl(this: Engine): Mutable<ItemState> | undefined {
    const tome = this.holyTome()
    return tome?.typeId === 'item:holy-tome' ? tome : undefined
  }

export function clericCastInputImpl(this: Engine): ClericSpellCastInput {
    const hero = this.w.hero
    const tome = this.clericTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    const level = tome?.level ?? 0
    return {
      hero: this.clericHero(),
      buffs: this.clericBuffState(),
      tome: {
        charge: Number(data?.data.charge ?? 0),
        partialCharge: Number(data?.data.partialCharge ?? 0),
        level,
        chargeCap: Math.min(level + 3, 10),
        exp: Number(data?.data.exp ?? 0),
      },
      readiness: {
        equipped: !!tome && tome.location.kind === 'equipped' && tome.location.slot === 'artifact',
        inInventory: !!tome && (tome.location.kind === 'inventory' || tome.location.kind === 'equipped') && tome.location.ownerId === hero.id,
        lightReading: pointsInTalent(hero.talents, 'light-reading') > 0,
        cursed: tome?.cursed ?? false,
        magicImmune: this.hasBuff(hero, 'buff:magic-immune'),
      },
      ascendedForm: (hero.ascendedUntil ?? 0) > this.w.scheduler.now,
      stasisAllyId: hero.stasisAllyId ?? null,
      cloverLevel: this.trinketLevel(TRINKET_IDS.thirteenLeafClover),
    }
  }

export function clericTargetImpl(this: Engine, actor: Mutable<CharState>): ClericTarget {
    const definition = this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined
    return {
      id: actor.id,
      pos: actor.pos,
      alignment: actor.kind === 'hero' ? 'ally' : actor.alignment,
      properties: definition?.properties ?? [],
      illuminated: this.hasBuff(actor, CLERIC_BUFFS.Illuminated),
    }
  }

export function clericCastErrorImpl(this: Engine, reason: string | null): RuleError {
    const message = reason === 'magic-immune' ? 'Magic immunity blocks cleric spells'
      : reason === 'tome-unavailable' ? 'The Holy Tome must be equipped (or read with Light Reading)'
        : reason === 'tome-cursed' ? 'The Holy Tome is cursed'
          : reason === 'insufficient-charge' ? 'Not enough Holy Tome charge'
            : reason === 'wrong-subclass' ? 'The cleric subclass cannot cast this spell'
              : reason === 'missing-talent' ? 'A cleric talent is required for this spell'
                : reason === 'self-target' ? 'Cannot target yourself'
                  : reason === 'no-target' ? 'No valid target'
                  : reason === 'no-ally' ? 'Life Link requires a powered ally'
                    : 'Invalid spell target'
    return new RuleError('invalid-target', message)
  }

/** `GuidingLight.onTargetSelected`: magic-bolt damage + illumination + 1 turn. */
export function guidingLightImpl(this: Engine, cell: Cell): void {
    this.requireCleric()
    requireRule(this.validCell(cell), 'invalid-target', 'Invalid spell target')
    // `Wand.self_target`: selecting the hero's own cell cancels without time or charge.
    requireRule(cell !== this.w.hero.pos, 'invalid-target', 'Cannot target yourself')
    const hero = this.w.hero
    const map = this.map()
    const world = {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: (index: number) => this.actorAt(index) !== null,
    }
    const aim = ballistica(hero.pos, cell, BallisticaFlags.MAGIC_BOLT, world)
    const target = this.actorAt(aim.collisionPos)
    const cast = guidingLightCast({
      ...this.clericCastInput(),
      targetCell: cell,
      world,
      actorAt: (index: number) => {
        const actor = this.actorAt(index)
        return actor ? this.clericTarget(actor) : null
      },
    }, this.random)
    if (!cast.ok) throw this.clericCastError(cast.reason)
    this.applyClericEffects(cast.effects)
    this.emit('buff', hero, target, { action: 'guiding-light', charge: cast.chargeUse, damaged: target !== null }, hero.pos, aim.collisionPos)
  }

/** `HolyWeapon.onCast`: `Buff.affect(hero, HolyWepBuff, 50)` with no time spent. */
export function holyWeaponImpl(this: Engine): void {
    this.requireCleric()
    const cast = holyWeaponCast(this.clericCastInput())
    if (!cast.ok) throw this.clericCastError(cast.reason)
    this.applyClericEffects(cast.effects)
    this.emit('buff', this.w.hero, null, { action: 'holy-weapon', charge: cast.chargeUse, turns: this.clericBuffTurns(CLERIC_BUFFS.HolyWeapon) ?? 0 }, this.w.hero.pos, this.w.hero.pos)
  }

/**
 * `DivineSense.onCast`: talent-gated Cleric spell. The tracker is a 50-turn
 * FlavourBuff (no time spent); `Dungeon.observe()` is the vision refresh, and a
 * powered LifeLink ally with LifeLinkSpellBuff receives its own tracker.
 */
export function divineSenseImpl(this: Engine): void {
    this.requireCleric()
    const failure = clericCastFailure(this.clericCastInput(), 'divine-sense', 2)
    if (failure) throw this.clericCastError(failure)
    const hero = this.w.hero
    this.attachClericBuff(hero, CLERIC_BUFFS.DivineSenseTracker, 'prolong', DIVINE_SENSE_DURATION)
    this.refreshVision()
    this.emit('buff', hero, null, { action: 'divine-sense', turns: DIVINE_SENSE_DURATION, vision: true }, hero.pos, hero.pos)
    const ally = this.poweredLifeLinkAlly()
    if (ally && this.hasBuff(ally, CLERIC_BUFFS.LifeLinkSpellBuff)) {
      this.attachClericBuff(ally, CLERIC_BUFFS.DivineSenseTracker, 'prolong', DIVINE_SENSE_DURATION)
      this.emit('buff', ally, null, { action: 'divine-sense', turns: DIVINE_SENSE_DURATION, vision: true, ally: true }, ally.pos, ally.pos)
    }
    this.castClericSpellCommon('divine-sense', 2, ally?.id ?? null)
  }

/**
 * `Smite.onTargetSelected` (Paladin): attach the tracker, strike through the
 * normal melee path so `Weapon.proc` can add `smiteBonusDamage`, then detach.
 * The engine resolves the effects in order, so the attack happens while the
 * tracker is attached.
 */
export function smiteImpl(this: Engine, cell: Cell): void {
    this.requireCleric()
    requireRule(this.validCell(cell), 'invalid-target', 'Invalid spell target')
    const hero = this.w.hero
    const target = this.actorAt(cell)
    const weaponId = hero.equipment.weapon
    const weaponItem = weaponId === undefined ? undefined : this.w.items.find(item => item.id === weaponId)
    const weaponDefinition = weaponItem === undefined ? undefined : this.dep.definitions.get(weaponItem.typeId) as { readonly weapon?: unknown } | undefined
    const cast = smiteCast({
      ...this.clericCastInput(),
      target: target === null ? null : this.clericTarget(target),
      // `Dungeon.level.heroFOV[target]`; the tracker validation happens upstream
      // before the attack, so an unseen target only costs the failed cast.
      visible: target !== null && this.map().heroFov[target.pos] === true,
      charmedByTarget: target !== null && this.isCharmedBy(hero.id, target.id),
      canAttack: target !== null && this.heroCanAttack(target),
      attackingWeapon: weaponItem === undefined || weaponDefinition === undefined
        ? null
        : { isWeapon: weaponDefinition.weapon !== undefined, strengthRequirement: weaponStrengthRequirement(weaponItem) },
      attackDelay: this.dep.actionDelay(hero, 'attack', this.w),
    })
    if (!cast.ok) {
      // Upstream attaches the tracker before validating and detaches it again,
      // so the failed cast still consumes the buff actor id.
      if (cast.effects.length > 0) this.applyClericEffects(cast.effects)
      throw this.clericCastError(cast.reason)
    }
    this.applyClericEffects(cast.effects)
    this.emit('buff', hero, target, { action: 'smite', charge: cast.chargeUse, targetId: target?.id ?? null }, hero.pos, target?.pos ?? hero.pos)
}

/**
 * `Radiance.onCast` (Priest): prolong `Light` first, then the mob loop reads the
 * refreshed FOV (`Light.attachTo` runs `Dungeon.observe()`). The cast gate runs
 * before the Light so a failed cast leaves the hero unchanged.
 */
export function radianceImpl(this: Engine): void {
    this.requireCleric()
    const input = this.clericCastInput()
    const failure = clericCastFailure(input, 'radiance', spellChargeUse('radiance', input.hero, input.buffs))
    if (failure) throw this.clericCastError(failure)
    const map = this.map()
    const mask = this.challengeMask()
    let levelRadius = levelViewDistance(mask)
    // `Level.create` DARK feeling: viewDistance = round(5*viewDistance/8f).
    if (this.mapFeeling() === 'dark') levelRadius = Math.max(1, Math.round(5 * levelRadius / 8))
    const darkness = isChallenged(mask, CHALLENGE_BITS.DARKNESS)
    if (levelRadius < LIGHT_VIEW_DISTANCE) prolongLightImpl.call(this, darkness ? RADIANCE_LIGHT_TURNS_DARKNESS : RADIANCE_LIGHT_TURNS)
    const cast = radianceCast({
      ...input,
      levelViewDistance: levelRadius,
      darknessChallenge: darkness,
      heroFov: map.heroFov,
      mobs: this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === map.id).map(mob => this.clericTarget(mob)),
    })
    if (!cast.ok) throw this.clericCastError(cast.reason)
    this.applyClericEffects(cast.effects)
    this.emit('buff', this.w.hero, null, { action: 'radiance', charge: cast.chargeUse, light: levelRadius < LIGHT_VIEW_DISTANCE, flash: WHITE_SCREEN_FLASH }, this.w.hero.pos, this.w.hero.pos)
  }

/** `HolyWard.onCast`: `Buff.affect(hero, HolyArmBuff, 50)` with no time spent. */
export function holyWardImpl(this: Engine): void {

    requireRule(!this.hasBuff(this.w.hero, 'buff:magic-immune'), 'invalid-target', 'Magic immunity blocks the Holy Tome')
    this.requireCleric()
    const cast = holyWardCast(this.clericCastInput())
    if (!cast.ok) throw this.clericCastError(cast.reason)
    this.applyClericEffects(cast.effects)
    this.emit('buff', this.w.hero, null, { action: 'holy-ward', charge: cast.chargeUse, turns: this.clericBuffTurns(CLERIC_BUFFS.HolyWard) ?? 0 }, this.w.hero.pos, this.w.hero.pos)
  }

/** Execute the ordered effect list returned by `cleric-spells.ts`. */
export function applyClericEffectsImpl(this: Engine, effects: readonly ClericEffect[]): void {
    for (const effect of effects) {
      switch (effect.kind) {
        case 'damage': {
          const target = this.actorById(effect.targetId)
          // `ClericSpell` damage sources are non-Char instances upstream; the
          // marker lets the Dwarf King challenge detect damaging spells.
          if (target) this.damage(target, effect.amount, null, false, { sourceBuff: 'spell:cleric' })
          break
        }
        case 'attach-buff': {
          const target = this.actorById(effect.targetId)
          if (!target || (effect.onlyIfAlive === true && target.hp <= 0)) break
          // WasIlluminatedTracker has no rule consumer in the pinned commit; it must
          // not become an unexpiring persisted marker.
          if (effect.buff === CLERIC_BUFFS.WasIlluminated) break
          this.attachClericBuff(target, effect.buff, effect.mode, effect.turns, effect.targetObjectId)
          break
        }
        case 'detach-buff': {
          const target = this.actorById(effect.targetId)
          if (!target) break
          this.removeBuffType(target, effect.buff)
          if (effect.buff === CLERIC_BUFFS.SatiatedSpellsTracker && target.kind === 'hero') (target as Mutable<HeroState>).satiatedShield = undefined
          break
        }
        case 'set-buff-turns': {
          const target = this.actorById(effect.targetId)
          const buff = target ? this.w.actors.find(actor => actor.active && actor.typeId === effect.buff && actor.components[0]?.data.targetId === target.id) : undefined
          if (buff && target) {
            (buff.components[0]!.data as Mutable<JsonObject>).left = effect.turns
            this.emit('buff', target, null, { action: 'refresh', typeId: effect.buff, turns: effect.turns }, target.pos, target.pos)
          }
          break
        }
        case 'barrier': {
          const target = this.actorById(effect.targetId)
          if (!target) break
          target.shielding = effect.mode === 'add' ? target.shielding + effect.amount : Math.max(target.shielding, effect.amount)
          this.emit('buff', target, null, { action: 'barrier', shielding: target.shielding }, target.pos, target.pos)
          break
        }
        case 'paralysis': {
          const target = this.actorById(effect.targetId)
          if (!target || (effect.onlyIfAlive === true && target.hp <= 0)) break
          target.paralysed = Math.max(target.paralysed, effect.turns)
          this.emit('buff', target, null, { action: 'paralysis', turns: target.paralysed }, target.pos, target.pos)
          break
        }
        case 'light': {
          // `radianceImpl` prolongs `Light` before the FOV snapshot the cast
          // reads, so attaching here would add the duration twice. The event is
          // still emitted at its upstream position in the effect order.
          this.emit('buff', this.w.hero, null, { action: 'light', turns: effect.turns }, this.w.hero.pos, this.w.hero.pos)
          break
        }
        case 'dispel': {
          const actor = this.actorById(effect.actorId)
          if (actor) {
            actor.invisible = 0
            this.removeBuffType(actor, 'buff:invisibility')
          }
          break
        }
        case 'tome-charge': {
          const tome = this.clericTome()
          const data = tome ? this.artifactComponent(tome) : undefined
          requireRule(!!tome && !!data, 'invalid-save', 'Holy Tome is missing during charge spend')
          data!.data.charge = effect.after.charge
          data!.data.partialCharge = effect.after.partialCharge
          data!.data.exp = effect.after.exp
          if (tome!.level !== effect.after.level) {
            tome!.level = effect.after.level
            tome!.levelKnown = true
            // `HolyTome.spendCharge`: `Catalog.countUse` + `GLog.p(levelup)`.
            this.emit('item', this.w.hero, null, {
              action: 'artifact-level-up', itemId: tome!.id, typeId: tome!.typeId,
              level: effect.after.level, messageKey: 'items.artifacts.holytome.levelup',
            }, this.w.hero.pos, this.w.hero.pos)
          }
          this.emit('item', this.w.hero, null, {
            action: 'holy-tome-charge', itemId: tome!.id, charge: effect.after.charge,
            partialCharge: effect.after.partialCharge, level: effect.after.level, leveledUp: effect.leveledUp,
          }, this.w.hero.pos, this.w.hero.pos)
          break
        }
        case 'artifact-used': {
          // `Talent.onArtifactUsed`: Enhanced Rings (the only Cleric-applicable one).
          const enhanced = pointsInTalent(this.w.hero.talents, 'enhanced-rings')
          if (enhanced > 0) (this.w.hero as Mutable<HeroState>).enhancedRingsUntil = this.w.scheduler.now + 3 * enhanced
          break
        }
        case 'ascended-form-spell': {
          const hero = this.actorById(effect.heroId)
          if (hero) {
            hero.shielding += effect.shieldAdd
            const ascended = hero as unknown as Mutable<HeroState>
            ascended.ascendSpellCasts = (ascended.ascendSpellCasts ?? 0) + effect.spellCasts
            this.emit('buff', hero, null, { action: 'ascended-form-spell', shielding: effect.shieldAdd }, hero.pos, hero.pos)
          }
          break
        }
        case 'spend-time': {
          const actor = this.actorById(effect.actorId)
          if (actor) this.spend(actor, effect.amount)
          break
        }
        case 'actor-next': break
        case 'press-cell': this.triggerTrap(effect.cell); break
        case 'remember-target': break
        case 'melee-attack': {
          const attacker = this.actorById(effect.attackerId)
          const target = this.actorById(effect.targetId)
          if (attacker && target) this.attack(attacker, target, effect.damageMultiplier, effect.accuracyMultiplier)
          break
        }
        default: break
      }
    }
  }

export function clericBuffCodecImpl(this: Engine, buff: string): ContentId | null {
    switch (buff) {
      case CLERIC_BUFFS.Illuminated: return 'engine:illuminated'
      case CLERIC_BUFFS.HolyWeapon: return 'engine:holy-weapon'
      case CLERIC_BUFFS.HolyWard: return 'engine:holy-ward'
      case CLERIC_BUFFS.GuidingLightPriestCooldown: return 'engine:guiding-light-cooldown'
      case CLERIC_BUFFS.ShieldOfLight: return 'engine:shield-of-light'
      case CLERIC_BUFFS.LifeLink: return 'engine:life-link'
      case CLERIC_BUFFS.LifeLinkSpellBuff: return 'engine:life-link-spell'
      case CLERIC_BUFFS.BeamingRayBoost: return 'engine:beaming-ray-boost'
      case CLERIC_BUFFS.Stasis: return 'engine:stasis'
      case CLERIC_BUFFS.DivineSenseTracker: return 'engine:divine-sense'
      case 'buff:bless': return 'engine:bless'
      default: return null
    }
  }

/**
   * Attach/prolong a cleric buff.
   *
   * `targetObjectId` is `ShieldOfLightTracker.object`: upstream writes it after
   * `Buff.prolong(...)`, so it must be (re)assigned on an existing tracker too,
   * even when `prolong` keeps the longer remaining duration (`'affect'` also
   * returns early upstream, after the caller's field assignment).
   */
export function attachClericBuffImpl(this: Engine, target: Mutable<CharState>, buff: string, mode: 'affect' | 'affect-add' | 'prolong', turns?: number, targetObjectId?: number): void {
    if (target.typeId === 'mob:gnoll-geomancer' && (target as Mutable<MobState>).ai === 'sleeping') return
    if (target.typeId === 'mob:crystal-spire') return
    const existing = this.w.actors.find(actor => actor.active && actor.typeId === buff && actor.components[0]?.data.targetId === target.id)
    if (existing) {
      const data = existing.components[0]!.data as Mutable<JsonObject>
      if (targetObjectId !== undefined) data.object = targetObjectId
      if (mode === 'affect') {
        if (targetObjectId !== undefined) this.emit('buff', target, null, { action: 'refresh', typeId: buff, targetObject: targetObjectId }, target.pos, target.pos)
        return
      }
      const current = Number(data.left ?? 0)
      const next = mode === 'affect-add' ? current + (turns ?? 0) : Math.max(current, turns ?? 0)
      data.left = next
      this.emit('buff', target, null, { action: 'refresh', typeId: buff, turns: next, ...(targetObjectId === undefined ? {} : { targetObject: targetObjectId }) }, target.pos, target.pos)
      return
    }
    const codec = this.clericBuffCodec(buff)
    if (codec === null) return
    const id = this.w.scheduler.nextActorId++
    const data: Mutable<JsonObject> = { targetId: target.id }
    if (turns !== undefined) data.left = turns
    if (targetObjectId !== undefined) data.object = targetObjectId
    const actor: Mutable<ActorState> = {
      id, typeId: buff as ContentId, kind: 'buff', levelId: target.levelId, time: this.w.scheduler.now,
      priority: -30, active: true, components: [{ typeId: codec, version: 1, data }],
    }
    this.w.actors.push(actor)
    target.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', target, null, { action: 'attach', typeId: buff, ...(turns === undefined ? {} : { turns }), ...(targetObjectId === undefined ? {} : { targetObject: targetObjectId }) }, target.pos, target.pos)
  }

/**
 * `AscendedForm.activate`: attaches a fresh `AscendBuff` (30 shield, 10 turns,
 * zeroed spell/flash counters), flashes, spends the armor charge and one turn,
 * and dispels `Invisibility`. The three ascended spells are separate commands;
 * activation itself never damages or blinds anything.
 */
export function ascendedFormImpl(this: Engine): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'ascended-form', 'unimplemented', 'Hero has no Ascended Form ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Ascended Form charge')
    const mutable = hero as Mutable<HeroState>
    mutable.ascendedUntil = this.w.scheduler.now + 10
    mutable.ascendSpellCasts = 0
    mutable.ascendFlashCasts = 0
    mutable.ascendInterventionCast = false
    // Ports use one global shield pool, so the fresh 30-point `AscendBuff`
    // adds to other shield sources instead of overwriting them.
    hero.shielding += 30
    mutable.armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    hero.invisible = 0
    this.removeBuffType(hero, 'buff:invisibility')
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'ascended-form', turns: 10, shielding: hero.shielding, flash: WHITE_SCREEN_FLASH }, hero.pos, hero.pos)
  }

/** Shared gates for the three `AscendBuff`-only Cleric spells. */
function requireAscendedSpell(this: Engine, talent: Parameters<typeof pointsInTalent>[1], chargeUse: number, label: string): void {
    const hero = this.w.hero
    requireRule(pointsInTalent(hero.talents, talent) > 0, 'unimplemented', `Hero has no ${label} talent`)
    requireRule((hero.ascendedUntil ?? 0) > this.w.scheduler.now, 'invalid-target', 'Only usable during Ascended Form')
    requireRule(!this.hasBuff(hero, 'buff:magic-immune'), 'invalid-target', 'Magic immunity blocks the Holy Tome')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && tome.typeId === 'item:holy-tome' && !!data && Number(data.data.charge ?? 0) >= chargeUse, 'invalid-target', `Holy Tome needs ${chargeUse} charge`)
  }

/**
 * `Judgement.onCast`: every non-ally character in the hero's field of view takes
 * a fresh `heroDamageIntRange(base, 2*base)` roll, where
 * `base = 5 + 5*points + round((5 + 5*points) * spellCasts / 3)`.
 * Priest additionally applies `Illuminated`. The spell resets `spellCasts` and
 * spends one turn after the damage.
 */
export function judgementImpl(this: Engine): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'judgement')
    requireAscendedSpell.call(this, 'judgement', 3, 'Judgement')
    const base = 5 + 5 * points
    const damageBase = base + Math.round(base * (hero.ascendSpellCasts ?? 0) / 3)
    const fov = this.map().heroFov
    const victims = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId
      && mob.alignment === 'enemy' && fov[mob.pos])
    const hits: number[] = []
    for (const mob of victims) {
      if (!mob.active || mob.hp <= 0) continue
      const amount = heroDamageIntRange(this.random, damageBase, 2 * damageBase, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))
      this.damage(mob, amount, hero, false, { sourceBuff: 'spell:cleric' })
      if (hero.subclass === 'priest') this.attachClericBuff(mob, CLERIC_BUFFS.Illuminated, 'affect')
      hits.push(mob.id)
    }
    this.spend(hero, 1)
    this.castClericSpellCommon('judgement', 3)
    // `Judgement.onCast` zeroes the counter *after* `onSpellCast` increments it.
    ;(hero as Mutable<HeroState>).ascendSpellCasts = 0
    this.emit('buff', hero, null, { action: 'judgement', damageBase, targets: hits, flash: WHITE_SCREEN_FLASH }, hero.pos, hero.pos)
  }

/**
 * `DivineIntervention.operate`: once per Ascended Form, every other ally gains a
 * `100 + 50*points` shield and the hero's `AscendBuff` is extended by
 * `2 + points`. `onSpellCast` runs before `setShield`, so the hero's final
 * shield is exactly the set amount (the per-charge +50 is overwritten).
 */
export function divineInterventionImpl(this: Engine): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'divine-intervention')
    requireAscendedSpell.call(this, 'divine-intervention', 5, 'Divine Intervention')
    requireRule(!hero.ascendInterventionCast, 'invalid-target', 'Divine Intervention was already used this Ascended Form')
    const shield = 100 + 50 * points
    const allies = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId
      && mob.alignment === 'ally' && mob.id !== hero.id)
    for (const ally of allies) (ally as Mutable<CharState>).shielding = Math.max(ally.shielding, shield)
    this.spend(hero, 1)
    this.castClericSpellCommon('divine-intervention', 5)
    hero.shielding = shield
    ;(hero as Mutable<HeroState>).ascendInterventionCast = true
    ;(hero as Mutable<HeroState>).ascendedUntil = Math.max(hero.ascendedUntil ?? this.w.scheduler.now, this.w.scheduler.now) + 2 + points
    this.emit('buff', hero, null, { action: 'divine-intervention', shielding: shield, allies: allies.map(ally => ally.id), turns: 2 + points }, hero.pos, hero.pos)
  }

/**
 * `Flash`: teleports the hero to an empty, mapped and visited cell within
 * `2 + points` tiles. The charge is `2 + flashCasts`, so repeated casts in one
 * Ascended Form cost more; a refused teleport spends nothing.
 */
export function flashImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    const points = pointsInTalent(hero.talents, 'flash')
    const chargeUse = 2 + (hero.ascendFlashCasts ?? 0)
    requireAscendedSpell.call(this, 'flash', chargeUse, 'Flash')
    const map = this.map()
    requireRule(this.validCell(cell) && (map.visited[cell] || map.mapped[cell]), 'invalid-target', 'Target cell is not explored')
    requireRule(!map.solid[cell], 'invalid-target', 'Target cell is solid')
    requireRule(this.distance(hero.pos, cell) <= 2 + points, 'invalid-target', 'Target cell is too far')
    requireRule(cell !== hero.pos, 'invalid-target', 'Hero is already there')
    const from = hero.pos
    requireRule(this.spellTeleportToLocation(hero, cell), 'invalid-target', 'Cannot teleport there')
    ;(hero as Mutable<HeroState>).ascendFlashCasts = (hero.ascendFlashCasts ?? 0) + 1
    this.spend(hero, 1)
    this.castClericSpellCommon('flash', chargeUse)
    this.emit('move', hero, null, { action: 'ascended-flash' }, from, cell)
  }

/** Challenge slice: mark a visible enemy with weakness. */
export function challengeImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'challenge', 'unimplemented', 'Hero has no Challenge ability')
    const elimination = pointsInTalent(hero.talents, 'elimination-match')
    const recent = (hero.challengeEndedAt ?? -99) > this.w.scheduler.now - 3
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy')) * (elimination > 0 && recent ? [0.84, 0.7, 0.6, 0.5][Math.min(3, elimination - 1)]! : 1)
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Challenge charge')
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell && mob.alignment === 'enemy')
    requireRule(!!target && !!this.map().heroFov[cell], 'invalid-target', 'No visible enemy to challenge')
    const close = pointsInTalent(hero.talents, 'close-the-gap')
    if (close > 0 && !hero.rooted) {
      let best = hero.pos
      for (const candidate of this.cellsWithin(hero.pos, 1 + close)) {
        if (candidate === hero.pos || candidate === target.pos || !this.map().passable[candidate] || this.occupied(hero.id).includes(candidate)) continue
        if (this.distance(candidate, target.pos) < this.distance(best, target.pos)) best = candidate
      }
      if (best !== hero.pos) {
        this.move(hero, best)
        // `Challenge.duel`: `CellEmitter.get(hero.pos).burst(Speck.WOOL, 6)` after
        // `sprite.place` — only when Close the Gap actually blinked the hero.
        this.emit('terrain', hero, null, { action: 'challenge-blink', cell: best }, hero.pos, best)
      }
    }
    for (const mob of this.w.mobs) if (mob.active && mob.hp > 0 && mob.id !== target.id && mob.levelId === this.w.currentLevelId && mob.alignment === 'enemy') mob.paralysed = Math.max(mob.paralysed, 5)
    target.alerted = true; target.enemySeen = true; target.target = hero.pos
    ;(hero as Mutable<HeroState>).challengeTargetId = String(target.id)
    ;(hero as Mutable<HeroState>).challengeDamageTaken = 0
    ;(hero as Mutable<HeroState>).challengeUntil = this.w.scheduler.now + 5
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('buff', hero, target, { action: 'challenge' }, hero.pos, target.pos)
  }

/** Spirit Hawk: summon one short-lived allied hawk, or direct the existing one for free. */
export function spiritHawkImpl(this: Engine, target?: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'spirit-hawk', 'unimplemented', 'Hero has no Spirit Hawk ability')
    const existing = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.typeId === 'mob:hawk-ally')
    if (existing) {
      // `SpiritHawk.chargeUse` is 0 while a hawk exists and `directTocell` is
      // applied directly, without spending the hero's turn.
      if (target !== undefined && this.validCell(target)) {
        directAllyToCellImpl.call(this, existing as Mutable<MobState>, target)
        this.emit('move', hero, existing, { action: 'spirit-hawk-direct' }, hero.pos, target)
      }
      return
    }
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Spirit Hawk charge')
    // `SpiritHawk.activate`: a random free adjacent cell that is passable or
    // avoid-only, not a search radius around the hero.
    const occupied = new Set(this.occupied())
    const spawnPoints = neighbours8(this.map().width)
      .map(offset => hero.pos + offset)
      .filter(cell => this.validCell(cell) && !occupied.has(cell)
        && (this.map().passable[cell] === true || (terrainFlags(this.map().terrain[cell]!) & TerrainFlag.AVOID) !== 0))
    requireRule(spawnPoints.length > 0, 'invalid-target', 'No space for the hawk')
    const cell = this.random.element(spawnPoints)
    const hawk = clone(this.dep.createMob('mob:hawk-ally', this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
    hawk.alignment = 'ally'; hawk.summonerId = hero.id
    hawk.hawkTimeRemaining = 100
    hawk.hawkView = Math.min(6 + pointsInTalent(hero.talents, 'eagle-eye'), 8)
    hawk.ht = 10; hawk.hp = hawk.ht
    this.w.mobs.push(hawk); this.map().mobIds.push(hawk.id); this.w.scheduler.actorOrder.push(hawk.id)
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('buff', hero, hawk, { action: 'spirit-hawk' }, hero.pos, hawk.pos)
  }

/** Death Mark slice: mark a visible enemy with vulnerability/weakness. */
export function deathMarkImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'death-mark', 'unimplemented', 'Hero has no Death Mark ability')
    const doubleMark = pointsInTalent(hero.talents, 'double-mark')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy')) * (doubleMark > 0 && hero.deathMarkReady === true ? Math.pow(0.707, doubleMark) : 1)
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Death Mark charge')
    const target = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell && mob.alignment === 'enemy')
    requireRule(!!target && !!this.map().heroFov[cell], 'invalid-target', 'No visible enemy to mark')
    this.addBuff(target, 'vulnerable', 5)
    this.addBuff(target, 'weakness', 5)
    ;(this.w.hero as Mutable<HeroState>).deathMarkTargetId = String(target.id)
    ;(this.w.hero as Mutable<HeroState>).deathMarkInitialHp = target.hp
    if (doubleMark > 0 && hero.deathMarkReady !== true) { ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost); ;(this.w.hero as Mutable<HeroState>).deathMarkReady = true }
    else { ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost); ;(this.w.hero as Mutable<HeroState>).deathMarkReady = false }
    this.spend(hero, 1)
    this.emit('buff', hero, target, { action: 'death-mark' }, hero.pos, target.pos)
  }

/** Warp Beacon: place a beacon, then open the upstream teleport/clear/cancel window on reuse. */
export function warpBeaconImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'warp-beacon', 'unimplemented', 'Hero has no Warp Beacon ability')
    if (hero.warpBeacon) {
      const requestId = `warp-beacon:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'warp-beacon', requestId, options: ['teleport', 'clear', 'cancel'], cancel: 'allowed' } }
      this.emit('item', hero, null, { action: 'warp-beacon-options', levelId: hero.warpBeacon.levelId }, hero.pos, hero.warpBeacon.cell)
      return
    }
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Warp Beacon charge')
    const remote = pointsInTalent(hero.talents, 'remote-beacon')
    requireRule(this.validCell(cell) && (remote > 0 ? this.map().visited[cell] && this.distance(hero.pos, cell) <= 4 * remote : this.map().heroFov[cell]) && this.map().passable[cell] && !this.occupied(hero.id).includes(cell), 'invalid-target', 'Beacon must be a free explored cell')
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(this.w.hero as Mutable<HeroState>).warpBeacon = { levelId: this.w.currentLevelId, cell }
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'warp-beacon', cell }, hero.pos, cell)
  }
