/*
 * Duelist `ElementalStrike` armor ability.
 *
 * Pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/hero/abilities/duelist/ElementalStrike.java
 *
 * The full upstream `activate` sequence is preserved:
 *   preAttackEffect -> primary `hero.attack` -> perCellEffect -> perCharEffect
 *   -> `Invisibility.dispel` -> `spendAndNext(attackDelay())`.
 *
 * Blob-based fire/freezing/electricity seeding is represented with the port's
 * per-cell hazard intensities (same `8 * powerMulti` volume), and the Blooming
 * furrow counter is stored on `HeroState` so it survives structured-clone saves.
 */

import type { Engine } from './engine'
import { requireRule } from './validation'
import { armorAbilityCost } from './class-armor'
import { pointsInTalent } from './talents'
import { type Cell, type CharState, type HeroState, type JsonObject, type MobState, type Mutable } from './contracts'
import { BallisticaFlags, ballistica } from './grid'
import { coneAoe } from './cone'
import { Terrain } from './terrain'
import { heroDamageIntRange } from './cleric-spells'
import { TRINKET_IDS } from './trinkets'
import { weaponEffectiveLevel } from './content'
import { setConservedDamage } from './enchant-procs'
import { throwCharPlan } from './gladiator'
import { blastWaveOpenSpace } from './engine-geometry'
import { cursedWandHostImpl, prolongRootsImpl } from './engine-wands'
import { corruptInPlaceImpl } from './corruption'
import { detonateAt } from './engine-bombs'
import { setCellToWater } from './engine-fire'
import { drawCursedEffect, executeCursedEffect } from './cursed-wand'
import { unstableProc } from './unstable'

const UPSTREAM_ELEMENTAL_STRIKE = 'ability:elemental-strike'
const FURROW_LIMIT = 40

function countVisibleEnemies(engine: Engine): number {
  return engine.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === engine.w.currentLevelId
    && mob.alignment === 'enemy' && engine.map().heroFov[mob.pos]).length
}

function countTargetsHit(engine: Engine, cells: readonly number[]): number {
  return engine.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === engine.w.currentLevelId
    && mob.alignment === 'enemy' && cells.includes(mob.pos)).length
}

function charAt(engine: Engine, cell: Cell): CharState | null {
  const hero = engine.w.hero
  if (hero.pos === cell) return hero
  return engine.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === engine.w.currentLevelId && mob.pos === cell) ?? null
}

function hasImmovable(engine: Engine, char: CharState | null): boolean {
  return char !== null && engine.charProperties(char).includes('IMMOVABLE')
}

function plantAt(engine: Engine, cell: Cell): boolean {
  return (engine.map().plants ?? []).some(plant => plant.pos === cell)
}

/** `Property.BOSS`/`MINIBOSS`/`STATIC` immunities include `AllyBuff` (Corruption). */
function corruptionImmune(engine: Engine, target: CharState): boolean {
  const properties = engine.charProperties(target)
  return properties.includes('BOSS') || properties.includes('MINIBOSS') || properties.includes('STATIC')
}

/**
 * `Venomous`: a new Poison is attached, delayed by 3 turns, then extended by
 * `10 * powerMulti`; an existing Poison is only extended. `addBuff` uses max
 * semantics, so the extension is applied directly to the live buff actor.
 */
function venomousPoison(engine: Engine, target: Mutable<CharState>, power: number): void {
  const bonus = Math.round(10 * power)
  if (engine.hasBuff(target, 'buff:poison')) {
    engine.upsertTimedBuff(target, 'buff:poison', 'engine:poison', bonus, {}, 'add')
    return
  }
  engine.addBuff(target, 'poison', 0)
  const poison = engine.w.actors.find(actor => actor.active && actor.typeId === 'buff:poison'
    && actor.components[0]?.data.targetId === target.id)
  if (!poison) return
  const data = poison.components[0]!.data as Mutable<JsonObject>
  data.left = bonus
  poison.time = engine.w.scheduler.now + 3
}

/** Upstream `Random.shuffle`: `i = 0..n-2`, `j = Int(i, n)`. */
function shuffleUpstream(engine: Engine, values: number[]): void {
  for (let i = 0; i < values.length - 1; i++) {
    const j = engine.random.Int(i, values.length)
    if (j === i) continue
    const swap = values[i]!
    values[i] = values[j]!
    values[j] = swap
  }
}

/** `Bleeding.set`: rolls `NormalFloat(level/2, level)` and only raises. */
function setBleeding(engine: Engine, target: Mutable<CharState>, level: number): void {
  const rolled = Math.round(engine.random.NormalFloat(level / 2, level))
  engine.addBuff(target, 'bleeding', rolled)
}

function heal(engine: Engine, target: Mutable<CharState>, amount: number): void {
  const value = Math.min(Math.max(0, amount), target.ht - target.hp)
  if (value <= 0) return
  target.hp += value
  engine.emit('heal', target, target, { amount: value, action: 'elemental-strike' })
}

function damageEnemy(engine: Engine, target: Mutable<CharState>, amount: number, buff: string): void {
  if (amount > 0) engine.damage(target, amount, engine.w.hero, false, { sourceBuff: buff })
}

/** `WandOfBlastWave.throwChar` through the port's authoritative push resolve. */
function throwOut(engine: Engine, target: Mutable<CharState>, power: number): void {
  const map = engine.map()
  const aim = ballistica(engine.w.hero.pos, target.pos, BallisticaFlags.WONT_STOP, engine.ballisticaWorld())
  const trajectory = ballistica(target.pos, aim.collisionPos, BallisticaFlags.MAGIC_BOLT, engine.ballisticaWorld())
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
    power,
    boss: engine.charProperties(target).includes('BOSS'),
    rooted: target.rooted,
    immovable: hasImmovable(engine, target),
    large: engine.charProperties(target).includes('LARGE'),
  })
  if (!plan.moved) return
  const destination = trajectory.path[plan.distance]
  if (destination === undefined) return
  engine.resolveBlastPush({
    character: target, from: target.pos, destination,
    distance: plan.distance, collided: plan.collided, collideDmg: true, closeDoors: true,
  })
}

export function elementalStrikeImpl(this: Engine, cell: Cell): void {
  const hero = this.w.hero
  requireRule(hero.armorAbility === 'elemental-strike', 'unimplemented', 'Hero has no Elemental Strike ability')
  const cost = armorAbilityCost(hero.armorAbility, pointsInTalent(hero.talents, 'heroic-energy'))
  requireRule((hero.armorAbilityCharge ?? 0) >= cost, 'invalid-target', 'No Elemental Strike charge')
  requireRule(this.validCell(cell) && this.map().heroFov[cell] && cell !== hero.pos, 'invalid-target', 'Target must be a visible other cell')
  // Upstream consumes the armor charge before any effect resolves.
  ;(hero as Mutable<HeroState>).armorAbilityCharge = Math.max(0, (hero.armorAbilityCharge ?? 0) - cost)

  const map = this.map()
  const reach = pointsInTalent(hero.talents, 'elemental-reach')
  const force = pointsInTalent(hero.talents, 'striking-force')
  const directed = pointsInTalent(hero.talents, 'directed-power')
  const aim = ballistica(hero.pos, cell, BallisticaFlags.WONT_STOP, this.ballisticaWorld())
  const dist = Math.min(aim.dist, 4 + reach)
  const cone = coneAoe(hero.pos, cell, dist, 65 + 10 * reach,
    BallisticaFlags.STOP_SOLID | BallisticaFlags.STOP_TARGET,
    { width: map.width, height: map.height, passable: map.passable, solid: map.solid, hasChar: c => this.occupied().includes(c) })

  const weaponId = hero.equipment.weapon
  const weapon = weaponId ? this.w.items.find(entry => entry.id === weaponId) : undefined
  const enchant = weapon?.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment
  const enchantId = typeof enchant === 'string' ? enchant : null
  const power = 1 + 0.3 * force
  const targetsHit = countTargetsHit(this, cone.cells)
  const directedPower = 0.3 * targetsHit * directed

  let primary = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell) as Mutable<MobState> | undefined
  if (primary && (this.isCharmedBy(hero.id, primary.id) || primary.alignment === hero.alignment || !this.heroCanAttack(primary))) primary = undefined
  const oldEnemyPos = primary?.pos

  // preAttackEffect
  const storedKineticDamage = enchantId === 'kinetic' ? this.kineticStoredBonus(hero) : 0
  if (enchantId === 'blocking' && targetsHit > 0) {
    const shield = Math.round(6 * targetsHit * power)
    this.applyBarrier(hero, shield)
    // `ElementalStrike.java:272` shows the computed grant with `SHIELDING`, even
    // when `Barrier.setShield` kept a larger pool (it only raises).
    this.emit('buff', hero, null, { action: 'elemental-strike-blocking', amount: shield, shielding: hero.shielding }, hero.pos, hero.pos)
  }
  if (enchantId === 'vampiric' && targetsHit > 0) heal(this, hero, Math.round(2.5 * targetsHit * power))
  if (enchantId === 'sacrificial') setBleeding(this, hero, 10 * power)

  if (primary) this.attack(hero, primary, { enchantChanceBonus: directedPower, accuracyMultiplier: 1000 })

  // perCellEffect
  if (enchantId === 'burning' || enchantId === 'blazing') {
    const volume = Math.round(8 * power)
    this.igniteFire(cone.cells.map(current => ({ cell: current, intensity: volume })), true)
  } else if (enchantId === 'chilling') {
    const volume = Math.round(8 * power)
    this.addHazard('freezing', cone.cells, 99, cone.cells.map(() => volume))
  } else if (enchantId === 'shocking') {
    const volume = Math.round(8 * power)
    this.addHazard('electricity', cone.cells, 99, cone.cells.map(() => volume))
  } else if (enchantId === 'blooming') {
    const grassCells = [...cone.cells]
    shuffleUpstream(this, grassCells)
    let grassToPlace = Math.round(8 * power)
    const furrows = (hero as Mutable<HeroState>).elementalStrikeFurrowCount ?? 0
    const grass = furrows >= FURROW_LIMIT ? Terrain.FURROWED_GRASS : Terrain.HIGH_GRASS
    if (furrows < FURROW_LIMIT) {
      // Upstream re-counts enemy targets inside `perCellEffect`, after the
      // primary attack has resolved.
      const visible = countVisibleEnemies(this)
      const hitAfterAttack = countTargetsHit(this, cone.cells)
      ;(hero as Mutable<HeroState>).elementalStrikeFurrowCount = furrows + ((visible === 0 && hitAfterAttack === 0) ? 4 : 1)
    }
    for (const current of grassCells) {
      const terrain = map.terrain[current]
      if (terrain !== Terrain.EMPTY && terrain !== Terrain.EMBERS && terrain !== Terrain.EMPTY_DECO && terrain !== Terrain.GRASS) continue
      const char = charAt(this, current)
      if (grassToPlace > 0 && !hasImmovable(this, char) && !plantAt(this, current)) {
        this.setTerrain(current, grass)
        grassToPlace--
      } else {
        this.setTerrain(current, Terrain.GRASS)
      }
    }
    this.refreshVision()
  } else if (enchantId === 'pressurized') {
    for (const current of cone.cells) {
      if (this.random.Float() < power / 2) {
        // `Splash.at` runs before `Level.setCellToWater`, so the visual event
        // is emitted even when that cell cannot become water.
        setCellToWater(this.fireContext(), current)
        this.emit('terrain', hero, null, { action: 'splash', cell: current }, hero.pos, current)
      }
    }
  }

  // perCharEffect
  const affected = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId
    && mob.alignment !== 'ally' && cone.cells.includes(mob.pos) && mob.id !== hero.id) as Mutable<MobState>[]
  if (enchantId === 'elastic' || enchantId === 'pressurized') {
    // Upstream sorts by `distance(hero,a) - distance(hero,b)`: closest first.
    affected.sort((a, b) => this.distance(hero.pos, a.pos) - this.distance(hero.pos, b.pos))
  }
  if (enchantId === 'explosive' && affected.length > 0 && this.random.Float() < 0.5 * power) {
    const exploding = affected[this.random.Int(affected.length)]
    if (exploding) detonateAt(this.bombContext(), exploding.pos, 1)
  }
  const movedPrimary = primary !== undefined && oldEnemyPos !== undefined && primary.pos !== oldEnemyPos
  // `Wondrous`: the WondrousResin chance is one roll before the per-target loop.
  let wondrousPositiveOnly: boolean | null = null
  if (enchantId === 'wondrous') {
    const host = cursedWandHostImpl.call(this, null, hero.pos, false)
    wondrousPositiveOnly = this.random.Float() < (host.positiveCurseChance ?? 0)
  }

  for (const target of affected) {
    if (!target.active || target.hp <= 0) continue
    const isPrimary = primary !== undefined && target.id === primary.id
    if (isPrimary && movedPrimary && (enchantId === 'elastic' || enchantId === 'pressurized')) continue
    if (enchantId === 'kinetic') {
      if (!isPrimary && storedKineticDamage > 0) {
        damageEnemy(this, target, Math.round(storedKineticDamage * 0.4 * power), 'enchant:kinetic')
      }
    } else if (enchantId === 'venomous') {
      if (!isPrimary) venomousPoison(this, target, power)
    } else if (enchantId === 'blooming') {
      prolongRootsImpl.call(this, target, Math.round(6 * power))
    } else if (enchantId === 'eldritch') {
      this.affectTerror(target, power * 10)
    } else if (enchantId === 'lucky') {
      if (target.alignment === 'enemy' && this.random.Float() < 0.125 * power && !target.elementalStrikeLucky) {
        target.elementalStrikeLucky = true
        this.dropLuckProcLoot(target, -5)
        this.emit('item', target, hero, { action: 'lucky-loot' }, target.pos, target.pos)
      }
    } else if (enchantId === 'projecting') {
      if (!isPrimary) damageEnemy(this, target, Math.round(this.heroDamageRoll() * 0.3 * power), 'enchant:projecting')
    } else if (enchantId === 'unstable') {
      if (!isPrimary) {
        unstableProc(this, hero, target, this.heroDamageRoll(), this.enchantPowerMultiplier() + directedPower,
          weapon ? weaponEffectiveLevel(weapon) : 0, this.weaponStats()?.weaponClass !== 'missile')
      }
    } else if (enchantId === 'vorpal') {
      if (!isPrimary) setBleeding(this, target, 10 * power)
    } else if (enchantId === 'corrupting') {
      if (!isPrimary && !target.corrupted && !corruptionImmune(this, target)) {
        const hpMissing = 1 - target.hp / target.ht
        if (this.random.Float() < (0.05 + 0.2 * hpMissing) * power) corruptInPlaceImpl.call(this, target)
      }
    } else if (enchantId === 'crystal') {
      if (!isPrimary) {
        damageEnemy(this, target, Math.round(power * heroDamageIntRange(this.random, 10, 20, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))), 'enchant:crystal')
        const data = weapon?.components.find(entry => entry.typeId === 'content:weapon')?.data
        if (data) {
          const durability = Math.min(100, Math.max(0, Number(data.crystalDurability ?? 100)) + Math.round(4 * power))
          data.crystalDurability = durability
          data.crystalVisual = Math.min(100, Math.max(Number(data.crystalVisual ?? durability), durability - 10))
          if (durability === 100) data.crystalVisual = 100
        }
      }
    } else if (enchantId === 'grim') {
      if (!isPrimary) {
        const hpMissing = 1 - target.hp / target.ht
        if (this.random.Float() < (0.06 + 0.24 * hpMissing) * power) damageEnemy(this, target, target.hp, 'enchant:grim')
      }
    } else if (enchantId === 'sacrificial') {
      setBleeding(this, target, 12 * power)
    } else if (enchantId === 'annoying') {
      if (this.random.Float() < 0.2 * power) this.addBuff(target, 'amok', 6)
    } else if (enchantId === 'displacing') {
      if (this.random.Float() < 0.5 * power && this.teleportChar(target) && target.ai === 'hunting') {
        target.ai = 'wandering'
      }
    } else if (enchantId === 'dazzling') {
      if (this.random.Float() < 0.5 * power) this.addBuff(target, 'blindness', 6)
    } else if (enchantId === 'explosive') {
      // handled once for the whole cone above
    } else if (enchantId === 'wayward') {
      if (this.random.Float() < 0.5 * power) this.addBuff(target, 'hex', 6)
    } else if (enchantId === 'polarized') {
      if (this.random.Float() < 0.5 * power) damageEnemy(this, target, heroDamageIntRange(this.random, 24, 36, this.trinketLevel(TRINKET_IDS.thirteenLeafClover)), UPSTREAM_ELEMENTAL_STRIKE)
    } else if (enchantId === 'friendly') {
      if (this.random.Float() < 0.5 * power) this.addCharm(target, hero, 6)
    } else if (enchantId === 'wondrous') {
      if (this.random.Float() < power / 2) {
        const positiveOnly = wondrousPositiveOnly ?? false
        const aim = ballistica(hero.pos, target.pos, BallisticaFlags.STOP_TARGET, this.ballisticaWorld())
        const host = cursedWandHostImpl.call(this, null, aim.collisionPos, false)
        const roll = drawCursedEffect(host, positiveOnly)
        executeCursedEffect(host, roll.effect, positiveOnly)
      }
    } else if (enchantId === 'elastic') {
      throwOut(this, target, Math.round(5 * power))
    } else if (enchantId === 'pressurized') {
      throwOut(this, target, Math.round(2 * power))
    } else if (enchantId === null) {
      damageEnemy(this, target, Math.round(power * heroDamageIntRange(this.random, 6, 12, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))), UPSTREAM_ELEMENTAL_STRIKE)
    }
  }

  if (enchantId === 'kinetic' && storedKineticDamage > 0 && primary === undefined) setConservedDamage(this.enchantProcContext(), 0)

  ;(hero as Mutable<HeroState>).invisible = 0
  this.spend(hero, this.dep.actionDelay(hero, 'attack', this.w))
  this.emit('buff', hero, primary ?? null, { action: 'elemental-strike', enchant: enchantId ?? 'none', targets: targetsHit }, hero.pos, cell)
}
