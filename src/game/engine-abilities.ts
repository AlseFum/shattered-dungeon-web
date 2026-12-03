/**
 * Armor abilities, ascension/challenge spells — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { requireRule, clone } from './validation'
import { armorAbilityCost, ARMOR_CHARGE_MAX } from './class-armor'
import { pointsInTalent } from './talents'
import { SHAKE_HEROIC_LEAP, SHAKE_SHOCKWAVE, type Depth, type Mutable, type HeroState, type HeroClass, type Cell, type MobState, type CharState, type ItemState, type ActorId, type ComponentState, type MapState } from './contracts'
import { MOB_IDS } from './content-ids'
import { TRINKET_IDS } from './trinkets'
import { poweredAllyImpl, directAllyToCellImpl } from './cleric-allies'
import { neighbours9, ballistica, BallisticaFlags, trueDistance } from './grid'
import { coneAoe } from './cone'
import { Terrain, TerrainFlag, terrainFlags, discoverTerrain } from './terrain'
import { type ItemDefinition, armorDrRange, armorEffectiveLevel } from './content'
import { itemBuffedLevel } from './degrade'
import { elementalStrikeImpl as elementalStrikeAbilityImpl } from './elemental-strike'
import { heroDamageIntRange } from './cleric-spells'
import { PARALYSIS_DURATION } from './engine-constants'
import { CHALLENGE_BITS } from './challenges'
import { throwCharPlan } from './gladiator'
import { blastWaveOpenSpace } from './engine-geometry'

export function warpBeaconReturnImpl(this: Engine): void {
    const hero = this.w.hero
    const beacon = hero.warpBeacon
    requireRule(beacon !== undefined, 'invalid-target', 'No Warp Beacon to return to')
    const cost = armorAbilityCost(hero.armorAbility!, pointsInTalent(hero.talents, 'heroic-energy'))
    if (beacon!.levelId !== this.w.currentLevelId) {
      const longrange = pointsInTalent(hero.talents, 'longrange-warp')
      requireRule(longrange > 0, 'invalid-target', 'Longrange Warp talent required')
      const boostedCost = cost * (1.833 - 0.333 * longrange)
      requireRule((hero.armorAbilityCharge ?? 0) >= boostedCost, 'invalid-target', 'No Warp Beacon charge')
      this.changeFloor(Number(beacon!.levelId) as Depth, null)
      requireRule(this.map().passable[beacon!.cell] && !this.occupied(hero.id).includes(beacon!.cell), 'invalid-target', 'Beacon cell is blocked')
      this.move(hero, beacon!.cell)
      ;(hero as Mutable<HeroState>).invisible = 0
      ;(this.w.hero as Mutable<HeroState>).warpBeacon = undefined
      ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - boostedCost)
      this.spend(hero, 1)
      this.emit('move', hero, null, { action: 'warp-beacon-return' }, hero.previousPos, beacon!.cell)
      return
    }
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Warp Beacon charge')
    const telefrag = pointsInTalent(hero.talents, 'telefrag')
    const occupant = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === beacon!.cell && mob.alignment === 'enemy')
    if (occupant && telefrag > 0) {
      const selfDamage = Math.min(5 * telefrag, hero.hp + hero.shielding - 1)
      if (selfDamage > 0) this.damage(hero, selfDamage, null, false, { sourceBuff: 'ability:warp-beacon' })
      // `WarpBeacon.java:126` rolls through `Hero.heroDamageIntRange`, so the
      // ThirteenLeafClover chance Float is consumed even when the trinket is
      // absent.
      const amount = heroDamageIntRange(this.random, 10 * telefrag, 15 * telefrag, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))
      this.damage(occupant, amount, hero)
      // `WarpBeacon.java:128`: `existing.sprite.bloodBurstA(existing.sprite.center(), damage)`.
      this.emit('attack', hero, occupant, { hit: true, damage: amount, telefrag: true, burstFrom: occupant.pos }, hero.pos, occupant.pos)
    }
    const blocker = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === beacon!.cell)
    if (blocker) {
      const pushed = neighbours9(this.map().width).map(offset => beacon!.cell + offset).find(cell => this.map().passable[cell] && !this.occupied(hero.id).includes(cell))
      requireRule(pushed !== undefined, 'invalid-target', 'No space to push the occupant')
      this.move(blocker, pushed!)
    }
    requireRule(this.map().passable[beacon!.cell] && !this.occupied(hero.id).includes(beacon!.cell), 'invalid-target', 'Beacon cell is blocked')
    this.move(hero, beacon!.cell)
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(this.w.hero as Mutable<HeroState>).warpBeacon = undefined
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('move', hero, null, { action: 'warp-beacon-return' }, hero.previousPos, beacon!.cell)
  }

export function warpBeaconClearImpl(this: Engine): void {
    const hero = this.w.hero
    requireRule(hero.warpBeacon !== undefined, 'invalid-target', 'No Warp Beacon to clear')
    ;(hero as Mutable<HeroState>).warpBeacon = undefined
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'warp-beacon-clear' }, hero.pos, hero.pos)
  }

/** Endure slice: halve incoming damage for 12 turns. */
export function endureImpl(this: Engine): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'endure', 'unimplemented', 'Hero has no Endure ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Endure charge')
    ;(hero as Mutable<HeroState>).endureUntil = this.w.scheduler.now + 12
    this.addComboTime(3)
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 3)
    this.emit('buff', hero, null, { action: 'endure', turns: 12 }, hero.pos, hero.pos)
  }

/**
 * `PowerOfMany.activate`: a second use with an existing `LightAlly` is a free
 * direct command (no charge, no turn). Otherwise a powered ally, an empowered
 * PrismaticGuard/RockArmor, or a Stasis-held ally blocks the ability. With no
 * such ally, an empty visible tile summons a `LightAlly` (80 HP, random hero
 * class, defense `hero.lvl+4`), then applies `PowerBuff` (100) and a 25-point
 * `Barrier`. Upstream pays the armor charge computed BEFORE the summon, since
 * `chargeUse()` drops to 0 once a LightAlly exists.
 */
export function powerOfManyImpl(this: Engine, cell?: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'power-of-many', 'unimplemented', 'Hero has no Power of Many ability')
    const existing = poweredAllyImpl.call(this)
    if (existing?.typeId === MOB_IDS.lightAlly) {
      if (cell !== undefined && this.validCell(cell)) directAllyToCellImpl.call(this, existing, cell)
      return
    }
    const prismatic = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:prismatic-guard'
      && actor.components[0]?.data.targetId === hero.id)
    const rockArmor = this.rockArmorState()
    const allyExists = existing !== undefined
      || Number(prismatic?.components[0]?.data.powerOfManyTurns ?? 0) > 0
      || (rockArmor?.powerOfManyTurns ?? 0) > 0
      || (this.w.hero.stasisAllyId !== undefined && this.w.hero.stasisAllyId !== null)
    if (allyExists) {
      this.emit('buff', hero, existing ?? null, { action: 'notice', messageKey: 'actors.hero.abilities.cleric.powerofmany.ally_exists' }, hero.pos, existing?.pos ?? hero.pos)
      return
    }
    if (cell === undefined || !this.validCell(cell)) return
    if (!this.map().heroFov[cell]) {
      this.emit('buff', hero, null, { action: 'notice', messageKey: 'actors.hero.abilities.cleric.powerofmany.no_vision' }, hero.pos, hero.pos)
      return
    }
    // Computed before the summon, matching the upstream comment.
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Power of Many charge')
    const occupant = this.actorAt(cell)
    let ally: Mutable<MobState>
    if (occupant) {
      if (occupant.alignment !== 'ally' || occupant.id === hero.id || occupant.kind !== 'mob') {
        this.emit('buff', hero, null, { action: 'notice', messageKey: 'actors.hero.abilities.cleric.powerofmany.only_allies' }, hero.pos, cell)
        return
      }
      ally = occupant as Mutable<MobState>
    } else {
      if (!this.map().passable[cell] || this.map().pit[cell]) {
        this.emit('buff', hero, null, { action: 'notice', messageKey: 'actors.hero.spells.clericspell.invalid_target' }, hero.pos, cell)
        return
      }
      const definition = this.dep.definitions.get(MOB_IDS.lightAlly)
      requireRule(!!definition && definition.status !== 'unimplemented', 'unimplemented', 'Light Ally is not implemented')
      ally = clone(this.dep.createMob(MOB_IDS.lightAlly, this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
      const classes: readonly HeroClass[] = ['warrior', 'mage', 'rogue', 'huntress', 'duelist']
      ally.alignment = 'ally'
      ally.summonerId = hero.id
      ally.ai = 'wandering'
      ally.lightAllyClass = classes[this.random.Int(5)]!
      ally.lightAllyDefenseSkill = hero.level + 4
      this.w.mobs.push(ally)
      this.map().mobIds.push(ally.id)
      this.w.scheduler.actorOrder.push(ally.id)
      this.ascensionOnMobAdded(ally)
    }
    this.upsertTimedBuff(ally, 'buff:power-buff', 'engine:power-buff', 100, {}, 'max')
    this.applyBarrier(ally, 25)
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    ;(this.w.hero as Mutable<HeroState>).poweredAllyId = ally.id
    ;(this.w.hero as Mutable<HeroState>).invisible = 0
    this.spend(hero, 1)
    this.emit('buff', hero, ally, { action: 'power-of-many', shielding: 25 }, hero.pos, ally.pos)
  }

/** Feint slice: sidestep to an adjacent free cell. */
export function feintImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'feint', 'unimplemented', 'Hero has no Feint ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Feint charge')
    requireRule(!hero.rooted, 'invalid-target', 'Hero is rooted')
    requireRule(this.validCell(cell) && this.distance(hero.pos, cell) === 1 && this.map().passable[cell] && !this.occupied(hero.id).includes(cell), 'invalid-target', 'Feint target must be an adjacent free cell')
    const from = hero.pos
    this.move(hero, cell)
    const image = clone(this.dep.createMob('mob:mirror-image', this.w.scheduler.nextActorId++, this.map(), from, this.random)) as Mutable<MobState>
    image.alignment = 'ally'; image.summonerId = hero.id; image.afterImage = true; image.lifetime = 3
    image.ht = 1; image.hp = 1
    this.w.mobs.push(image); this.map().mobIds.push(image.id); this.w.scheduler.actorOrder.push(image.id)
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('move', hero, null, { action: 'feint' }, from, cell)
  }

/** Spectral Blades slice: hit the first visible enemy along a ray. */
export function spectralBladesImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'spectral-blades', 'unimplemented', 'Hero has no Spectral Blades ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Spectral Blades charge')
    requireRule(this.validCell(cell) && this.map().heroFov[cell], 'invalid-target', 'Target must be visible')
    const map = this.map()
    const ray = ballistica(hero.pos, cell, BallisticaFlags.WONT_STOP, { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit })
    const projecting = pointsInTalent(hero.talents, 'projecting-blades')
    const findTarget = (path: readonly number[], excluded: ReadonlySet<number>): Mutable<MobState> | undefined => {
      let walls = 2 * projecting
      for (const pos of path) {
        const mob = this.w.mobs.find(entry => entry.active && entry.hp > 0 && entry.levelId === this.w.currentLevelId && entry.pos === pos && entry.alignment === 'enemy')
        if (mob && mob.pos !== hero.pos && !excluded.has(mob.id) && map.heroFov[mob.pos]) return mob as Mutable<MobState>
        if (map.solid[pos]) { walls--; if (walls < 0) return undefined }
      }
      return undefined
    }
    const target = findTarget(ray.path, new Set())
    requireRule(!!target, 'invalid-target', 'No visible enemy along the ray')
    const seen = new Set<number>([target!.id])
    const fan = pointsInTalent(hero.talents, 'fan-of-blades')
    const extras: Mutable<MobState>[] = []
    if (fan > 0) {
      const cone = coneAoe(hero.pos, cell, 8, 30 * fan, BallisticaFlags.WONT_STOP, { width: map.width, height: map.height, passable: map.passable, solid: map.solid, hasChar: c => this.occupied().includes(c) })
      for (const fanRay of cone.rays) {
        const mob = findTarget(fanRay.path, seen)
        if (mob) { seen.add(mob.id); extras.push(mob) }
        if (extras.length >= fan) break
      }
    }
    this.attack(hero, target as Mutable<CharState>, 1, 1 + 0.25 * projecting)
    for (const mob of extras) this.attack(hero, mob as Mutable<CharState>, 0.5)
    const spirit = pointsInTalent(hero.talents, 'spirit-blades')
    if (spirit > 0 && this.random.Int(10) < 3 * spirit) { this.damage(target as Mutable<CharState>, 5 + spirit, hero); this.emit('buff', hero, target, { action: 'spirit-blades' }, hero.pos, target!.pos) }
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('buff', hero, target, { action: 'spectral-blades' }, hero.pos, target.pos)
  }

/** Smoke Bomb slice: teleport up to 6 cells and blind adjacent enemies. */
export function smokeBombImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'smoke-bomb', 'unimplemented', 'Hero has no Smoke Bomb ability')
    const shadowStepPoints = hero.invisible > 0 ? pointsInTalent(hero.talents, 'shadow-step') : 0
    const shadowStep = shadowStepPoints > 0
    // `SmokeBomb.chargeUse`: while invisible, SHADOW_STEP multiplies the cost by
    // 0.84 per point (16/30/41/50%).
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy')) * Math.pow(0.84, shadowStepPoints)
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Smoke Bomb charge')
    requireRule(this.validCell(cell) && this.map().heroFov[cell] && this.map().passable[cell], 'invalid-target', 'Target must be a visible passable cell')
    requireRule(!this.occupied(hero.id).includes(cell), 'invalid-target', 'Target cell is occupied')
    requireRule(this.distance(hero.pos, cell) <= 6, 'invalid-target', 'Target is out of range')
    const from = hero.pos
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (this.w.hero.armorAbilityCharge ?? 0) - cost)
    if (!shadowStep) {
      for (const mob of this.w.mobs) {
        if (mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.alignment === 'enemy' && this.distance(mob.pos, from) <= 1) {
          this.addBuff(mob, 'blindness', 5)
          // `SmokeBomb.activate`: blinded hunters lose their target.
          if (mob.ai === 'hunting') (mob as Mutable<MobState>).ai = 'wandering'
          this.emit('buff', mob, hero, { action: 'smoke-bomb', turns: 5 }, mob.pos, from)
        }
      }
      const replacement = pointsInTalent(hero.talents, 'body-replacement')
      if (replacement > 0) {
        // `BODY_REPLACEMENT` kills any previous logs and leaves one at the
        // hero's pre-teleport cell with 20*points HP and DR points..3*points.
        for (const old of this.w.mobs.filter(mob => mob.active && mob.summonerId === hero.id && mob.typeId === 'mob:ninja-log')) this.die(old, { skipBestiary: true })
        const log = clone(this.dep.createMob('mob:ninja-log', this.w.scheduler.nextActorId++, this.map(), from, this.random)) as Mutable<MobState>
        log.alignment = 'ally'; log.summonerId = hero.id; log.ninjaLogPoints = replacement
        log.ht = 20 * replacement; log.hp = log.ht
        this.w.mobs.push(log); this.map().mobIds.push(log.id); this.w.scheduler.actorOrder.push(log.id)
      }
      const hasty = pointsInTalent(hero.talents, 'hasty-retreat')
      if (hasty > 0) {
        const duration = 0.67 + hasty
        this.prolongBuff(hero, 'haste', duration)
        ;(hero as Mutable<HeroState>).invisible = Math.max(hero.invisible, Math.ceil(duration))
      }
    }
    // `ScrollOfTeleportation.appear` runs after the blind/log/haste effects.
    this.move(hero, cell)
    this.spend(hero, 1)
    this.emit('move', hero, null, { action: 'smoke-bomb' }, from, cell)
  }

/** `ElementalBlast.damageFactors`, keyed by the staff's imbued wand. */
const ELEMENTAL_BLAST_FACTORS: Readonly<Record<string, number>> = {
  'item:wand-of-magic-missile': 0.5,
  'item:wand-of-lightning': 1,
  'item:wand-of-disintegration': 1,
  'item:wand-of-fireblast': 1,
  'item:wand-of-corrosion': 0,
  'item:wand-of-blast-wave': 0.67,
  'item:wand-of-living-earth': 0.5,
  'item:wand-of-frost': 1,
  'item:wand-of-prismatic-light': 0.67,
  'item:wand-of-warding': 0,
  'item:wand-of-transfusion': 0,
  'item:wand-of-corruption': 0,
  'item:wand-of-regrowth': 0,
}

/** Elemental Blast: a 360-degree cone of the staff's imbued wand element. */
export function elementalBlastImpl(this: Engine, _cell?: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'elemental-blast', 'unimplemented', 'Hero has no Elemental Blast ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Elemental Blast charge')
    const map = this.map()
    // `ElementalBlast.activate` uses `belongings.getItem(MagesStaff.class)`, so
    // the staff counts whether it is equipped or only carried.
    const staff = this.w.items.find(entry => entry.typeId === 'item:mages-staff'
      && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped'))
    const wandType = staff ? staff.imbuedWand ?? 'item:wand-of-magic-missile' : null
    // `ElementalBlast.activate`: without the staff upstream only logs `no_staff`
    // and returns before spending the charge.
    if (wandType === null) {
      this.emit('log', hero, null, { action: 'elemental-blast-no-staff' }, hero.pos, hero.pos)
      return
    }
    const effectMulti = 1 + 0.25 * pointsInTalent(hero.talents, 'elemental-power')
    const aoeSize = 4 + pointsInTalent(hero.talents, 'blast-radius')
    const barrierPoints = pointsInTalent(hero.talents, 'reactive-barrier')
    // `ElementalBlast.activate`: aim at whichever cardinal axis the hero is
    // closest to, in the cheaper direction, then build a full-circle cone.
    const width = map.width
    const height = map.height
    const hx = hero.pos % width
    const hy = Math.floor(hero.pos / width)
    const aimCell = Math.max(hx, width - hx) >= Math.max(hy, height - hy)
      ? (hx > width / 2 ? hero.pos - 1 : hero.pos + 1)
      : (hy > height / 2 ? hero.pos - width : hero.pos + width)
    const aim = ballistica(hero.pos, aimCell, BallisticaFlags.WONT_STOP, this.ballisticaWorld())
    let projectileProps = BallisticaFlags.STOP_SOLID | BallisticaFlags.STOP_TARGET
    if (wandType === 'item:wand-of-disintegration' || wandType === 'item:wand-of-warding') projectileProps = BallisticaFlags.STOP_TARGET
    else if (wandType === 'item:wand-of-fireblast') projectileProps |= BallisticaFlags.IGNORE_SOFT_SOLID
    const cone = coneAoe(hero.pos, aim.collisionPos, aoeSize, 360, projectileProps,
      { width, height, passable: map.passable, solid: map.solid, hasChar: c => this.occupied().includes(c) })
    // `ElementalBlast.activate` recycles one `MagicMissile` per outer ray plus
    // one extra at `aim.path[min(aoeSize/2, path.size-1)]`. Every imbued wand
    // has its own cone particle family in `MagicMissile`.
    const center = aim.path[Math.min(aoeSize >> 1, aim.path.length - 1)] ?? aim.collisionPos
    this.emit('terrain', hero, null, {
      action: 'elemental-blast-cone',
      effect: wandType,
      origin: hero.pos,
      cells: [...cone.outerRays.map(ray => ray.collisionPos), center],
    }, hero.pos, center)
    const damageFactor = ELEMENTAL_BLAST_FACTORS[wandType] ?? 0.5
    const clover = this.trinketLevel(TRINKET_IDS.thirteenLeafClover)
    const undead = (mobTypeId: string) => ((this.dep.definitions.get(mobTypeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []).includes('UNDEAD')
    /** `Fire.clear(cell)` / `Freezing.clear(cell)`: drop one cell from a blob. */
    const clearHazardCell = (kind: 'fire' | 'freezing', cell: number): void => {
      const hazards = (map as Mutable<MapState>).hazards
      if (!hazards) return
      const remaining = hazards.flatMap(hazard => {
        const index = hazard.kind === kind ? hazard.cells.indexOf(cell) : -1
        if (index < 0) return [hazard]
        const cells = hazard.cells.filter((_, cellIndex) => cellIndex !== index)
        if (cells.length === 0) return []
        const intensity = hazard.intensity ? hazard.intensity.filter((_, cellIndex) => cellIndex !== index) : undefined
        return [{ ...hazard, cells, intensity }]
      })
      ;(map as Mutable<MapState>).hazards = remaining
    }
    const revealSecret = (cell: number): void => {
      const terrain = map.terrain[cell] as number
      if ((terrainFlags(terrain) & TerrainFlag.SECRET) === 0) return
      if (terrain === Terrain.SECRET_DOOR) {
        this.revealSecretDoor(cell)
        return
      }
      this.setTerrain(cell, discoverTerrain(terrain))
      const trap = (map.components ?? []).find(component => component.typeId === 'engine:traps' && component.data.cells !== undefined && (component.data.cells as readonly number[]).includes(cell))
      if (trap) {
        const hidden = trap.data.hidden as number[] | undefined
        if (hidden && hidden.includes(cell)) trap.data.hidden = hidden.filter(entry => entry !== cell)
      }
      if (map.heroFov[cell]) this.emit('terrain', hero, null, { action: 'secret-revealed', cell }, hero.pos, cell)
    }
    let charsHit = 0
    for (const cell of cone.cells) {
      // ### Cell effects ###
      if (wandType === 'item:wand-of-lightning') {
        if (map.water[cell]) this.addHazard('electricity', [cell], 99, [4])
      } else if (wandType === 'item:wand-of-fireblast') {
        if (map.terrain[cell] === Terrain.DOOR) this.setTerrain(cell, Terrain.OPEN_DOOR)
        clearHazardCell('freezing', cell)
        if ((terrainFlags(map.terrain[cell] as number) & TerrainFlag.FLAMABLE) !== 0) this.igniteFire([{ cell, intensity: 4 }])
      } else if (wandType === 'item:wand-of-frost') {
        clearHazardCell('fire', cell)
      } else if (wandType === 'item:wand-of-prismatic-light') {
        for (const offset of neighbours9(width)) {
          const neighbour = cell + offset
          if (!this.validCell(neighbour)) continue
          if (map.discoverable?.[neighbour] === true) (map as Mutable<MapState>).mapped[neighbour] = true
          revealSecret(neighbour)
        }
      } else if (wandType === 'item:wand-of-regrowth') {
        // Upstream draws this float for every cone cell, before the terrain
        // check, so the RNG stream must stay identical.
        const grows = this.random.Float() < 0.33 * effectMulti
        const terrain = map.terrain[cell]
        const soil = terrain === Terrain.EMPTY || terrain === Terrain.EMPTY_DECO || terrain === Terrain.EMBERS || terrain === Terrain.GRASS || terrain === Terrain.FURROWED_GRASS
        if (grows && soil && !(map.plants ?? []).some(plant => plant.pos === cell)) this.setTerrain(cell, Terrain.HIGH_GRASS)
      }

      // ### Damage ###
      const mob = this.w.mobs.find(candidate => candidate.active && candidate.hp > 0 && candidate.levelId === this.w.currentLevelId && candidate.pos === cell) as Mutable<MobState> | undefined
      const damage = Math.round(heroDamageIntRange(this.random, 15, 25, clover) * effectMulti * damageFactor)
      if (mob && damage > 0 && mob.alignment !== 'ally') {
        this.damage(mob, damage, hero, false, { sourceBuff: 'ability:elemental-blast' })
        charsHit++
        this.emit('attack', hero, mob, { hit: true, damage, wand: true, elementalBlast: true, effect: wandType }, hero.pos, mob.pos)
      }
      if (!mob || mob.hp <= 0) continue

      // ### Other char effects ###
      if (wandType === 'item:wand-of-lightning') {
        if (mob.alignment !== 'ally') mob.paralysed = Math.max(mob.paralysed, Math.round(effectMulti * PARALYSIS_DURATION / 2))
      } else if (wandType === 'item:wand-of-fireblast') {
        if (mob.alignment !== 'ally') this.addBuff(mob, 'burning', 8)
      } else if (wandType === 'item:wand-of-corrosion') {
        if (mob.alignment !== 'ally') {
          this.applyCorrosion(mob, 4, Math.round(6 * effectMulti))
          charsHit++
        }
      } else if (wandType === 'item:wand-of-blast-wave') {
        if (mob.alignment !== 'ally') {
          const toward = ballistica(hero.pos, mob.pos, BallisticaFlags.WONT_STOP, this.ballisticaWorld())
          const knockback = Math.trunc((aoeSize + 1 - Math.trunc(trueDistance(width, hero.pos, mob.pos))) * effectMulti)
          const trajectory = ballistica(mob.pos, toward.collisionPos, BallisticaFlags.MAGIC_BOLT, this.ballisticaWorld())
          const openSpace = blastWaveOpenSpace(width, height, map.solid)
          const plan = throwCharPlan({
            dist: trajectory.dist,
            occupiedAt: index => {
              const current = trajectory.path[index]
              return current !== undefined && current !== mob.pos && this.charAtCell(current) !== null
            },
            openSpaceAt: index => {
              const current = trajectory.path[index]
              return current !== undefined && openSpace[current] === true
            },
          }, {
            power: knockback,
            boss: this.charProperties(mob).includes('BOSS'),
            rooted: mob.rooted,
            immovable: this.charProperties(mob).includes('IMMOVABLE'),
            large: this.charProperties(mob).includes('LARGE'),
          })
          const destination = plan.moved ? trajectory.path[plan.distance] : undefined
          if (destination !== undefined) {
            this.resolveBlastPush({ character: mob, from: mob.pos, destination, distance: plan.distance, collided: plan.collided, collideDmg: true, closeDoors: true })
          }
        }
      } else if (wandType === 'item:wand-of-frost') {
        if (mob.alignment !== 'ally') this.addBuff(mob, 'frost', Math.round(effectMulti * 10))
      } else if (wandType === 'item:wand-of-prismatic-light') {
        if (mob.alignment !== 'ally') {
          this.addBuff(mob, 'blindness', Math.round(effectMulti * 10 / 2))
          charsHit++
        }
      } else if (wandType === 'item:wand-of-warding') {
        if (mob.typeId === MOB_IDS.ward) {
          this.wardHeal(mob, 0, effectMulti)
          charsHit++
        }
      } else if (wandType === 'item:wand-of-transfusion') {
        if (mob.alignment === 'ally' || this.hasBuff(mob, 'buff:charm')) {
          const total = Math.round(10 * effectMulti)
          const shielding = Math.max(0, mob.hp + total - mob.ht)
          const healing = total - shielding
          if (shielding > 0) this.applyBarrier(mob, shielding)
          mob.hp += healing
          if (healing > 0) this.emit('heal', mob, mob, { action: 'transfusion-blast-heal', amount: healing }, mob.pos, mob.pos)
          if (shielding > 0) this.emit('buff', mob, null, { action: 'transfusion-blast-shield', amount: shielding, shielding: mob.shielding }, mob.pos, mob.pos)
        } else if (!undead(mob.typeId)) {
          this.addCharm(mob, hero as Mutable<CharState>, Math.round(effectMulti * 5), { ignoreHeroAllies: true })
        } else {
          const undeadDamage = Math.round(heroDamageIntRange(this.random, 15, 25, clover) * effectMulti)
          if (undeadDamage > 0) {
            this.damage(mob, undeadDamage, hero, false, { sourceBuff: 'ability:elemental-blast' })
            this.emit('attack', hero, mob, { hit: true, damage: undeadDamage, wand: true, elementalBlast: true, effect: wandType }, hero.pos, mob.pos)
          }
        }
        charsHit++
      } else if (wandType === 'item:wand-of-corruption') {
        if (mob.alignment !== 'ally') {
          this.addBuff(mob, 'amok', Math.round(effectMulti * 5))
          charsHit++
        }
      } else if (wandType === 'item:wand-of-regrowth') {
        if (mob.alignment !== 'ally') {
          const turns = Math.round(effectMulti * 5)
          if ((mob.rootedTurns ?? 0) < turns) this.prolongRoots(mob, turns - (mob.rootedTurns ?? 0))
          charsHit++
        }
      }
    }

    // ### Self effects ###
    if (wandType === 'item:wand-of-magic-missile') {
      this.addRechargingTurns(Math.round(effectMulti * 15))
    } else if (wandType === 'item:wand-of-living-earth' && charsHit > 0) {
      const guardian = this.firstEarthGuardian()
      if (guardian) this.setEarthGuardianInfo(guardian, 0, Math.round(effectMulti * charsHit * 5))
    } else if (wandType === 'item:wand-of-frost') {
      this.removeBuffType(hero, 'buff:burning')
    } else if (wandType === 'item:wand-of-prismatic-light') {
      this.prolongLight(Math.round(effectMulti * (this.hasChallenge(CHALLENGE_BITS.DARKNESS) ? 10 : 50)))
    }
    // `ElementalBlast.java:419-424`: cap the hit count, then grant Barrier.
    charsHit = Math.min(4 + barrierPoints, charsHit)
    if (charsHit > 0 && barrierPoints > 0) {
      const shielding = Math.round(charsHit * 2.5 * barrierPoints)
      this.applyBarrier(hero, shielding)
      this.emit('buff', hero, null, { action: 'reactive-barrier', amount: shielding, shielding: hero.shielding }, hero.pos, hero.pos)
    }
    // `ElementalBlast.java:432-434`: reveal the hero before spending the charge.
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'elemental-blast', effect: wandType, cell: aim.collisionPos }, hero.pos, aim.collisionPos)
}

/** Heroic Leap: jump along a projectile line and land on the first free cell. */
export function shockwaveImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'shockwave', 'unimplemented', 'Hero has no Shockwave ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Shockwave charge')
    requireRule(this.validCell(cell) && this.map().heroFov[cell] && cell !== hero.pos, 'invalid-target', 'Target must be a visible other cell')
    const map = this.map()
    const aim = ballistica(hero.pos, cell, BallisticaFlags.WONT_STOP, { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit })
    const expanding = pointsInTalent(hero.talents, 'expanding-wave')
    const shock = pointsInTalent(hero.talents, 'shock-force')
    const striking = pointsInTalent(hero.talents, 'striking-wave')
    const dist = Math.min(aim.dist, 5 + expanding)
    const cone = coneAoe(hero.pos, cell, dist, 60 + 15 * expanding, BallisticaFlags.STOP_SOLID | BallisticaFlags.STOP_TARGET, { width: map.width, height: map.height, passable: map.passable, solid: map.solid, hasChar: c => this.occupied().includes(c) })
    const scaling = Math.max(0, hero.strength - 10)
    let hits = 0
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId || mob.alignment === 'ally' || !cone.cells.includes(mob.pos)) continue
      hits++
      let amount = heroDamageIntRange(this.random, 5 + scaling, 10 + 2 * scaling, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))
      amount = Math.round(amount * (1 + 0.2 * shock))
      const proc = striking > 0 && this.random.Int(10) < 3 * striking
      this.damage(mob, amount, hero)
      if (mob.hp > 0) {
        if (shock > 0 && this.random.Int(4) < shock) mob.paralysed = Math.max(mob.paralysed, 5)
        else this.addBuff(mob, 'cripple', 5)
      }
      this.emit('attack', hero, mob, { hit: true, damage: amount, shockwave: true, strikingWave: proc }, hero.pos, mob.pos)
    }
    ;(hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    ;(hero as Mutable<HeroState>).invisible = 0
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'shockwave', hits, dist, degrees: 60 + 15 * expanding, shake: SHAKE_SHOCKWAVE }, hero.pos, cell)
  }

export function storeFormImpl(this: Engine, form: 'body' | 'mind' | 'spirit'): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'trinity', 'unimplemented', 'Hero has no Trinity ability')
    const talent = form === 'body' ? 'body-form' : form === 'mind' ? 'mind-form' : 'spirit-form'
    requireRule(pointsInTalent(hero.talents, talent) > 0, 'unimplemented', 'Form talent is required')
    const cost = form === 'body' ? 2 : form === 'mind' ? 3 : 4
    const tome = this.holyTome()
    const tomeData = tome ? this.artifactComponent(tome) : undefined
    requireRule(!!tome && !!tomeData && Number(tomeData.data.charge ?? 0) >= cost, 'invalid-target', 'Holy Tome needs charge')
    const candidates = form === 'body'
      ? this.w.items.filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped') && ((this.dep.definitions.get(item.typeId) as ItemDefinition | undefined)?.weapon !== undefined && typeof item.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment === 'string') || ((this.dep.definitions.get(item.typeId) as ItemDefinition | undefined)?.armor !== undefined && typeof item.components.find(entry => entry.typeId === 'content:armor')?.data.glyph === 'string'))
      : form === 'mind'
        ? this.w.items.filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped') && ((this.dep.definitions.get(item.imbuedWand ?? item.typeId) as ItemDefinition | undefined)?.wand !== undefined || (this.dep.definitions.get(item.typeId) as ItemDefinition | undefined)?.weapon?.weaponClass === 'missile'))
        : this.w.items.filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped') && ((this.dep.definitions.get(item.typeId) as ItemDefinition | undefined)?.ring !== undefined || (this.dep.definitions.get(item.typeId) as ItemDefinition | undefined)?.artifact !== undefined))
    requireRule(candidates.length > 0, 'invalid-target', 'No item available for this form')
    const requestId = `trinity-form:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'trinity-form', requestId, form, candidates: candidates.map(item => item.id), cancel: 'allowed' } }
    this.emit('item', hero, null, { action: 'trinity-form-select', form }, hero.pos, hero.pos)
  }

export function applyStoredFormImpl(this: Engine, form: 'body' | 'mind' | 'spirit', itemId: string): void {
    const hero = this.w.hero
    const item = this.w.items.find(entry => entry.id === itemId)
    requireRule(!!item && (item.location.kind === 'inventory' || item.location.kind === 'equipped'), 'invalid-target', 'Form item must be carried')
    const tome = this.holyTome()
    const data = tome ? this.artifactComponent(tome) : undefined
    const cost = form === 'body' ? 2 : form === 'mind' ? 3 : 4
    requireRule(!!tome && !!data && Number(data.data.charge ?? 0) >= cost, 'invalid-target', 'Holy Tome needs charge')
    if (form === 'body') {
      const enchant = item!.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment
      const glyph = item!.components.find(entry => entry.typeId === 'content:armor')?.data.glyph
      if (typeof enchant === 'string' && enchant.length > 0) {
        ;(hero as Mutable<HeroState>).trinityBody = `enchant:${enchant}`
      } else {
        requireRule(typeof glyph === 'string' && glyph.length > 0, 'invalid-target', 'No weapon enchantment or armor glyph to store')
        ;(hero as Mutable<HeroState>).trinityBody = `glyph:${glyph}`
      }
    } else if (form === 'mind') {
      ;(hero as Mutable<HeroState>).trinityMind = item!.id
    } else {
      ;(hero as Mutable<HeroState>).trinitySpirit = item!.id
    }
    data!.data.charge = Number(data!.data.charge) - cost
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: `${form}-form`, itemId: item!.id }, hero.pos, hero.pos)
  }

export function trinityImpl(this: Engine, form: 'body' | 'mind' | 'spirit', cell?: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'trinity', 'unimplemented', 'Hero has no Trinity ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Trinity charge')
    if (form === 'body') {
      const stored = hero.trinityBody
      requireRule(typeof stored === 'string' && (stored.startsWith('enchant:') || stored.startsWith('glyph:')), 'invalid-target', 'No body form stored')
      const points = pointsInTalent(hero.talents, 'body-form')
      ;(hero as Mutable<HeroState>).bodyFormEnchant = stored!.startsWith('enchant:') ? stored!.slice('enchant:'.length) : undefined
      ;(hero as Mutable<HeroState>).bodyFormGlyph = stored!.startsWith('glyph:') ? stored!.slice('glyph:'.length) : undefined
      ;(hero as Mutable<HeroState>).bodyFormUntil = this.w.scheduler.now + Math.round(13.33 + 6.67 * points)
      this.spend(hero, 1)
      this.emit('buff', hero, null, { action: 'trinity-body', effect: stored, turns: Math.round(13.33 + 6.67 * points) }, hero.pos, hero.pos)
    } else if (form === 'mind') {
      requireRule(cell !== undefined && this.validCell(cell) && cell !== hero.pos, 'invalid-target', 'Mind form needs a target cell')
      const stored = hero.trinityMind ? this.w.items.find(item => item.id === hero.trinityMind) : undefined
      requireRule(!!stored, 'invalid-target', 'No stored mind form item')
      const definition = this.dep.definitions.get(stored!.typeId) as ItemDefinition | undefined
      const points = pointsInTalent(hero.talents, 'mind-form')
      if (definition?.wand !== undefined) {
        const temp = clone(this.dep.createItem(stored!.typeId, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, { level: 2 + points, identified: true })) as Mutable<ItemState>
        temp.charges = definition.wand.maxCharges
        this.w.items.push(temp); (hero as Mutable<HeroState>).inventory = [...hero.inventory, temp.id]
        try { this.zap(temp.id, cell!) } finally {
          this.w.items = this.w.items.filter(entry => entry.id !== temp.id)
          ;(hero as Mutable<HeroState>).inventory = hero.inventory.filter(id => id !== temp.id)
        }
      } else if (definition?.weapon?.weaponClass === 'missile') {
        const temp = clone(this.dep.createItem(stored!.typeId, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, { level: 2 + points, identified: true })) as Mutable<ItemState>
        this.w.items.push(temp); (hero as Mutable<HeroState>).inventory = [...hero.inventory, temp.id]
        try { this.throwItem(temp.id, cell!) } finally {
          this.w.items = this.w.items.filter(entry => entry.id !== temp.id)
          ;(hero as Mutable<HeroState>).inventory = hero.inventory.filter(id => id !== temp.id)
        }
      } else {
        requireRule(false, 'invalid-target', 'Stored item is neither a wand nor a missile weapon')
      }
      this.spend(hero, 1)
      this.emit('buff', hero, null, { action: 'trinity-mind', itemId: stored!.id, bonus: 2 + points }, hero.pos, cell!)
    } else {
      const points = pointsInTalent(hero.talents, 'spirit-form')
      const stored = hero.trinitySpirit
      const item = stored ? this.w.items.find(entry => entry.id === stored) : undefined
      const artifact = item && this.dep.definitions.get(item.typeId)?.kind === 'item' && (this.dep.definitions.get(item.typeId) as ItemDefinition).artifact ? item : undefined
      requireRule(!!item, 'invalid-target', 'No spirit form stored')
      ;(hero as Mutable<HeroState>).spiritFormRingEffect = (this.dep.definitions.get(item!.typeId) as ItemDefinition | undefined)?.ring?.effect
      ;(hero as Mutable<HeroState>).spiritFormUntil = this.w.scheduler.now + 20
      ;(hero as Mutable<HeroState>).spiritFormItemId = item!.id
      if (artifact) {
        const definition = this.dep.definitions.get(artifact.typeId) as ItemDefinition | undefined
        const data = this.artifactComponent(artifact)
        requireRule(!!definition?.artifact && !!data, 'invalid-target', 'No artifact to empower')
        const passive = definition!.artifact!.passive
        const artifactLevel = 2 + 2 * points
        if (passive === 'rose') {
          const occupied = new Set(this.occupied())
          const cell = this.cellsWithin(hero.pos, 2).find(candidate => candidate !== hero.pos && this.map().passable[candidate] && !occupied.has(candidate))
          if (cell !== undefined) {
            const ghost = clone(this.dep.createMob('mob:rose-ghost', this.w.scheduler.nextActorId++, this.map(), cell, this.random)) as Mutable<MobState>
            ghost.alignment = 'ally'; ghost.summonerId = hero.id; ghost.lifetime = 100
            ghost.ht = 20 + 8 * artifactLevel; ghost.hp = ghost.ht
            this.w.mobs.push(ghost); this.map().mobIds.push(ghost.id); this.w.scheduler.actorOrder.push(ghost.id)
            this.emit('buff', hero, ghost, { action: 'trinity-spirit-rose', hp: ghost.hp }, hero.pos, ghost.pos)
          }
        } else if (passive === 'foresight') {
          ;(hero as Mutable<HeroState>).mindVision = Math.max(hero.mindVision ?? 0, 20)
          this.emit('buff', hero, null, { action: 'trinity-spirit-foresight', turns: 20 }, hero.pos, hero.pos)
        } else if (passive === 'spellbook') {
          const scrolls = ['item:scroll-of-identify', 'item:scroll-of-magic-mapping', 'item:scroll-of-teleportation', 'item:scroll-of-terror'] as const
          this.giveItem(scrolls[this.random.Int(scrolls.length)]!)
          this.emit('buff', hero, null, { action: 'trinity-spirit-spellbook', level: artifactLevel }, hero.pos, hero.pos)
        } else if (passive === 'chalice') {
          const heal = Math.round(hero.ht * 0.2)
          hero.hp = Math.min(hero.ht, hero.hp + heal)
          this.emit('heal', hero, hero, { amount: heal, action: 'trinity-spirit-chalice' })
        } else if (passive === 'horn') {
          this.hornEat({ item: artifact, data }, false, 1)
          this.emit('buff', hero, null, { action: 'trinity-spirit-horn' }, hero.pos, hero.pos)
        } else if (passive === 'chains' || passive === 'armband') {
          const target = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.alignment === 'enemy' && mob.levelId === this.w.currentLevelId && this.distance(mob.pos, hero.pos) <= 5).sort((a, b) => this.distance(a.pos, hero.pos) - this.distance(b.pos, hero.pos))[0]
          if (target) {
            const adjacent = this.cellsWithin(hero.pos, 1).find(candidate => candidate !== hero.pos && this.map().passable[candidate] && !this.occupied().includes(candidate))
            if (adjacent !== undefined) this.move(target, adjacent)
            target.paralysed = Math.max(target.paralysed, 1)
            this.emit('buff', hero, target, { action: 'trinity-spirit-pull' }, hero.pos, target.pos)
          }
        } else if (passive === 'sandals') {
          for (const c of this.cellsWithin(hero.pos, 2)) if (this.map().terrain[c] === Terrain.EMPTY) this.setTerrain(c, Terrain.HIGH_GRASS)
          this.emit('buff', hero, null, { action: 'trinity-spirit-sandals' }, hero.pos, hero.pos)
        } else {
          const gain = Math.round(definition!.artifact!.chargeCap * (0.1 + 0.05 * points))
          data!.data.charge = Math.min(definition!.artifact!.chargeCap, Number(data!.data.charge ?? 0) + gain)
          this.emit('buff', hero, null, { action: 'trinity-spirit', charge: data!.data.charge }, hero.pos, hero.pos)
        }
      } else if (item && (this.dep.definitions.get(item.typeId) as ItemDefinition).ring) {
        hero.armorAbilityCharge = Math.min(ARMOR_CHARGE_MAX, (hero.armorAbilityCharge ?? 0) + 25 + 5 * points)
        this.emit('buff', hero, null, { action: 'trinity-spirit', charge: hero.armorAbilityCharge }, hero.pos, hero.pos)
      } else {
        requireRule(false, 'invalid-target', 'No ring or artifact for spirit form')
      }
      this.spend(hero, 1)
    }
    ;(hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    ;(hero as Mutable<HeroState>).invisible = 0
    this.emit('buff', hero, null, { action: 'trinity', form }, hero.pos, cell ?? hero.pos)
  }

export function elementalStrikeImpl(this: Engine, cell: Cell): void {
    return elementalStrikeAbilityImpl.call(this, cell)
  }

export function naturesPowerImpl(this: Engine): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'natures-power', 'unimplemented', 'Hero has no Nature\'s Power ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Nature\'s Power charge')
    ;(hero as Mutable<HeroState>).naturesPowerUntil = this.w.scheduler.now + 8
    ;(hero as Mutable<HeroState>).naturesPowerExtensions = 2
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'natures-power', turns: 8 }, hero.pos, hero.pos)
  }

export function shadowCloneImpl(this: Engine, cell?: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'shadow-clone', 'unimplemented', 'Hero has no Shadow Clone ability')
    const existing = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.summonerId === hero.id && mob.shadowClone === true)
    if (existing) {
      // `ShadowClone.activate`: an existing ally is directed for free; without
      // a target the ability simply returns without spending a turn.
      if (cell !== undefined && this.validCell(cell)) {
        directAllyToCellImpl.call(this, existing as Mutable<MobState>, cell)
        this.emit('move', hero, existing, { action: 'shadow-clone-direct' }, hero.pos, cell)
      }
      return
    }
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Shadow Clone charge')
    const occupied = new Set(this.occupied())
    const target = cell ?? this.cellsWithin(hero.pos, 2).find(candidate => candidate !== hero.pos && this.map().passable[candidate] && !occupied.has(candidate))
    requireRule(target !== undefined && this.map().passable[target] && !occupied.has(target), 'invalid-target', 'No space for the clone')
    const perfect = pointsInTalent(hero.talents, 'perfect-copy')
    const blade = pointsInTalent(hero.talents, 'shadow-blade')
    const armor = pointsInTalent(hero.talents, 'cloned-armor')
    const image = clone(this.dep.createMob('mob:shadow-ally', this.w.scheduler.nextActorId++, this.map(), target!, this.random)) as Mutable<MobState>
    image.alignment = 'ally'; image.summonerId = hero.id; image.shadowClone = true; image.shadowBladeBonus = 2 * blade
    image.shadowDefenseSkill = hero.level + 4
    image.ht = 80 + Math.round(0.1 * perfect * (15 + 5 * hero.level)); image.hp = image.ht
    if (armor > 0) {
      const armorId = hero.equipment.armor
      const armorItem = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
      // `ShadowClone` clones the hero's armor DR; NO_ARMOR changes the profile.
      const dr = armorItem ? armorDrRange(armorItem, itemBuffedLevel(this.w, armorItem, armorEffectiveLevel(armorItem)), this.challengeMask()) : { min: 0, max: 0 }
      image.shielding = Math.round((dr.min + dr.max) / 2 * 0.12 * armor)
    }
    this.w.mobs.push(image); this.map().mobIds.push(image.id); this.w.scheduler.actorOrder.push(image.id)
    ;(hero as Mutable<HeroState>).invisible = 0
    ;(hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.spend(hero, 1)
    this.emit('buff', hero, image, { action: 'shadow-clone', hp: image.hp }, hero.pos, image.pos)
  }

function wildWandCharger(wand: ItemState): Mutable<ComponentState> | undefined {
  return wand.components.find(component => component.typeId === 'content:wand-charger') as Mutable<ComponentState> | undefined
}

function wildWandTotal(wand: ItemState): number {
  const total = (wand.charges ?? 0) + Number(wildWandCharger(wand)?.data.partial ?? 0)
  return Number.isFinite(total) ? total : (wand.charges ?? 0)
}

export function wildMagicImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'wild-magic', 'unimplemented', 'Hero has no Wild Magic ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Wild Magic charge')
    requireRule(this.validCell(cell) && this.map().heroFov[cell] && cell !== hero.pos, 'invalid-target', 'Target must be a visible other cell')
    const conserved = pointsInTalent(hero.talents, 'conserved-magic')
    const chargeUsePerShot = Math.fround(0.5 * Math.fround(Math.pow(0.67, conserved)))
    const carriedWands = this.w.items.filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && (this.dep.definitions.get(item.imbuedWand ?? item.typeId) as ItemDefinition | undefined)?.wand !== undefined)
    const eligible = carriedWands.filter(wand => (wand.charges ?? 0) >= 1 || Number(wildWandCharger(wand)?.data.partial ?? 0) >= chargeUsePerShot)
    if (eligible.length === 0) {
      this.emit('log', hero, null, { action: 'wild-magic-no-wands', messageKey: 'actors.hero.abilities.mage.wildmagic.no_wands' }, hero.pos, hero.pos)
      return
    }
    const fire = pointsInTalent(hero.talents, 'fire-everything')
    const wild = pointsInTalent(hero.talents, 'wild-power')
    const max = 4 + fire
    const shuffle = (list: ItemState[]): void => {
      for (let i = list.length - 1; i > 0; i--) { const j = this.random.Int(i + 1); [list[i], list[j]] = [list[j]!, list[i]!] }
    }
    let wands = eligible.slice()
    shuffle(wands)
    if (wands.length < max) {
      const seconds = wands.filter(wand => wildWandTotal(wand) >= 2 * chargeUsePerShot)
      const thirds = wands.filter(wand => {
        if (wildWandTotal(wand) < 3 * chargeUsePerShot) return false
        return this.random.Int(4) < fire
      })
      shuffle(seconds)
      while (seconds.length > 0 && wands.length < max) wands.push(seconds.shift()!)
      shuffle(thirds)
      while (thirds.length > 0 && wands.length < max) wands.push(thirds.shift()!)
    } else {
      wands = wands.slice(0, max)
    }
    shuffle(wands)
    let shots = 0
    for (const wand of wands.slice(0, max)) {
      const originalLevel = wand.level
      const originalCharges = wand.charges ?? 0
      const charger = wildWandCharger(wand)
      const partialBefore = Number(charger?.data.partial ?? 0)
      // `Wand.buffedLvl` while WildMagicTracker is active, including its Int(2) draw.
      const bonus = (4 + wild + (this.random.Int(2) === 0 ? 1 : 0)) >> 1
      const maxBonusLevel = 3 + wild
      if (wand.level < maxBonusLevel) wand.level = Math.min(wand.level + bonus, maxBonusLevel)
      if ((wand.charges ?? 0) < 1) (wand as Mutable<ItemState>).charges = 1
      this.suppressWandSpend = true
      try { this.zap(wand.id, cell, { ignoreMagicImmune: true }) } finally {
        this.suppressWandSpend = false
        wand.level = originalLevel
        ;(wand as Mutable<ItemState>).charges = originalCharges
      }
      // `WildMagic.afterZap`: half a charge, promoting a negative partial into a full charge.
      let partial = Math.fround(partialBefore - chargeUsePerShot)
      let charges = originalCharges
      if (partial < 0) { partial = Math.fround(partial + 1); charges = Math.max(0, charges - 1) }
      ;(wand as Mutable<ItemState>).charges = charges
      if (charger) charger.data.partial = partial
      shots++
    }
    ;(hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    ;(hero as Mutable<HeroState>).invisible = 0
    this.spend(hero, 1)
    this.emit('buff', hero, null, { action: 'wild-magic', shots, maxWands: max }, hero.pos, cell)
  }

export function heroicLeapImpl(this: Engine, cell: Cell): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'heroic-leap', 'unimplemented', 'Hero has no Heroic Leap ability')
    const doubleJump = pointsInTalent(hero.talents, 'double-jump')
    const doubleJumpActive = doubleJump > 0 && hero.doubleJumpReady === true && (hero.doubleJumpUntil ?? 0) > this.w.scheduler.now
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy')) * (doubleJumpActive ? Math.pow(0.84, doubleJump) : 1)
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Heroic Leap charge')
    requireRule(!hero.rooted, 'invalid-target', 'Hero is rooted')
    requireRule(this.validCell(cell) && cell !== hero.pos && !!this.map().heroFov[cell], 'invalid-target', 'Target must be a visible map cell')
    const map = this.map()
    const route = ballistica(hero.pos, cell, BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID, {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
      hasChar: candidate => this.occupied(hero.id).includes(candidate),
    })
    let landing = route.collisionPos
    for (let index = route.path.length - 1; index >= 0 && (!map.passable[landing] || this.occupied(hero.id).includes(landing)); index--) landing = route.path[index]!
    requireRule(map.passable[landing] && !this.occupied(hero.id).includes(landing), 'invalid-target', 'No free landing cell')
    this.move(hero, landing)
    ;(hero as Mutable<HeroState>).invisible = 0
    const bodySlam = pointsInTalent(hero.talents, 'body-slam')
    const impactWave = pointsInTalent(hero.talents, 'impact-wave')
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId || mob.alignment !== 'enemy' || this.distance(mob.pos, landing) > 1) continue
      if (bodySlam > 0) {
        const armorId = this.w.hero.equipment.armor
        const armorItem = armorId ? this.w.items.find(entry => entry.id === armorId) : undefined
        // `Hero.drRoll()` inside the Body Slam formula; NO_ARMOR changes it.
        const dr = armorItem ? armorDrRange(armorItem, itemBuffedLevel(this.w, armorItem, armorEffectiveLevel(armorItem)), this.challengeMask()) : { min: 0, max: 0 }
        const amount = heroDamageIntRange(this.random, bodySlam, 4 * bodySlam, this.trinketLevel(TRINKET_IDS.thirteenLeafClover)) + Math.round(this.random.Int(dr.min, dr.max + 1) * 0.25 * bodySlam)
        this.emit('attack', hero, mob, { hit: true, damage: amount, bodySlam: true }, hero.pos, mob.pos)
        this.damage(mob, amount, hero)
      }
      if (impactWave > 0 && mob.hp > 0) {
        const dx = Math.sign(mob.pos % this.map().width - hero.pos % this.map().width)
        const dy = Math.sign(Math.floor(mob.pos / this.map().width) - Math.floor(hero.pos / this.map().width))
        let destination = mob.pos
        for (let step = 0; step < 1 + impactWave; step++) {
          const next = destination + dx + dy * this.map().width
          if (next < 0 || next >= this.map().passable.length || !this.map().passable[next] || this.occupied().includes(next)) break
          destination = next
        }
        if (destination !== mob.pos) this.move(mob, destination)
        if (this.random.Int(4) < impactWave) this.addBuff(mob, 'vulnerable', 5)
        this.emit('buff', hero, mob, { action: 'impact-wave' }, hero.pos, mob.pos)
      }
    }
    if (doubleJump > 0 && !doubleJumpActive) { ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost); ;(this.w.hero as Mutable<HeroState>).doubleJumpReady = true; ;(this.w.hero as Mutable<HeroState>).doubleJumpUntil = this.w.scheduler.now + 3 }
    else { ;(this.w.hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost); ;(this.w.hero as Mutable<HeroState>).doubleJumpReady = false }
    this.spend(hero, 1)
    this.emit('move', hero, null, { action: 'heroic-leap', ability: 'heroic-leap', shake: SHAKE_HEROIC_LEAP }, hero.previousPos, landing)
  }

export function ratmogrifyImpl(this: Engine, targetId: ActorId): void {
    const hero = this.w.hero
    requireRule(hero.armorAbility === 'ratmogrify', 'unimplemented', 'Hero has no Ratmogrify ability')
    const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
    requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Ratmogrify charge')
    const index = this.w.mobs.findIndex(mob => mob.id === targetId && mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId)
    requireRule(index >= 0, 'invalid-target', 'Target mob is not active')
    const target = this.w.mobs[index] as Mutable<MobState>
    requireRule(!!this.map().heroFov[target.pos], 'invalid-target', 'Target is not visible')
    requireRule(!['mob:goo', 'mob:tengu', 'mob:dm300', 'mob:dwarf-king', 'mob:yog', 'mob:rat'].includes(target.typeId) && !this.isYogFist(target.typeId), 'invalid-target', 'Target cannot be ratmogrified')
    const rat = clone(this.dep.createMob('mob:rat', target.id, this.map(), target.pos, this.random)) as Mutable<MobState>
    rat.hp = target.hp; rat.ht = target.ht; rat.ai = target.ai; rat.target = target.target; rat.enemySeen = target.enemySeen; rat.alerted = target.alerted; rat.buffIds = target.buffIds; rat.ratmogrifyTurns = 6; rat.ratmogrifyOriginalTypeId = target.typeId
    this.w.mobs[index] = rat
    ;(hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)
    this.emit('buff', rat, hero, { action: 'ratmogrify', originalTypeId: target.typeId, charge: 0 }, rat.pos, hero.pos)
    this.spend(hero, 1)
  }
