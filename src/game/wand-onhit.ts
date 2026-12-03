/**
 * `MagesStaff.proc` -> `Wand.onHit` effects that do not need their own module.
 * Each formula mirrors the upstream wand's `onHit`; `procChanceMultiplier`
 * (Empowered Strike) reaches these as `procMultiplier`.
 */
import type { Engine } from './engine'
import type { CharState, Mutable } from './contracts'
import { Terrain } from './terrain'
import type { PlantChar } from './plants'
import { neighbours9 } from './grid'
import { fireVolumeAt, clearFireCell } from './engine-fire'
import { TRINKET_IDS, thirteenLeafCloverHeroDamageIntRange } from './trinkets'

/** `WandOfLightning.LightningCharge.DURATION`. */
export const LIGHTNING_CHARGE_DURATION = 10

/** `WandOfLightning.onHit`: `(level+1)/(level+4)` to grant the caster a charge. */
export function lightningStaffOnHitImpl(this: Engine, level: number, attacker: Mutable<CharState>, procMultiplier: number): void {
  const lvl = Math.max(0, level)
  const chance = ((lvl + 1) / (lvl + 4)) * procMultiplier
  if (this.random.Float() >= chance) return
  // `FlavourBuff.prolong` keeps the longer remaining duration.
  this.upsertTimedBuff(attacker, 'buff:lightning-charge', 'engine:lightning-charge', Math.round(Math.max(1, chance) * LIGHTNING_CHARGE_DURATION), {}, 'max')
  this.emit('buff', attacker, null, { action: 'staff-lightning-charge' }, attacker.pos, attacker.pos)
}

/** `Ooze.DURATION`. */
export const CORROSION_OOZE_DURATION = 20

/**
 * `WandOfCorrosion.onHit`: `(level+1)/(level+3)` scaled by the staff proc
 * multiplier, then Ooze for `DURATION * max(1, chance)` and 5 corrosion specks.
 */
export function corrosionStaffOnHitImpl(this: Engine, level: number, defender: Mutable<CharState>, procMultiplier: number): void {
  const lvl = Math.max(0, level)
  const chance = ((lvl + 1) / (lvl + 3)) * procMultiplier
  if (this.random.Float() >= chance) return
  const powerMulti = Math.max(1, chance)
  this.addBuff(defender, 'ooze', Math.round(CORROSION_OOZE_DURATION * powerMulti))
  this.emit('buff', defender, null, { action: 'corrosion-splash', count: 5 }, defender.pos, defender.pos)
}

/** `WandOfPrismaticLight.onHit`: always cripples for `round((1+level)*multi)` turns. */
export function prismaticStaffOnHitImpl(this: Engine, level: number, defender: Mutable<CharState>, procMultiplier: number): void {
  this.addBuff(defender, 'cripple', Math.max(1, Math.round((1 + Math.max(0, level)) * procMultiplier)))
}

/** `WandOfRegrowth.onHit`: `round(damage*(level+2)/(level+6)/2)`, scaled by the proc multiplier. */
export function regrowthStaffHealing(damage: number, level: number, procMultiplier: number): number {
  const lvl = Math.max(0, level)
  const healing = Math.round((damage * (lvl + 2)) / (lvl + 6) / 2)
  return Math.round(healing * procMultiplier)
}

/** `WandOfRegrowth.onHit`: herbal healing when the attacker or defender stands in grass. */
export function regrowthStaffOnHitImpl(this: Engine, level: number, attacker: Mutable<CharState>, defender: Mutable<CharState>, damage: number, procMultiplier: number): void {
  const terrain = this.map().terrain
  const inGrass = (cell: number): boolean => {
    const tile = terrain[cell]
    return tile === Terrain.GRASS || tile === Terrain.HIGH_GRASS || tile === Terrain.FURROWED_GRASS
  }
  if (!inGrass(attacker.pos) && !inGrass(defender.pos)) return
  this.plantSungrassHealth(attacker as unknown as PlantChar, regrowthStaffHealing(damage, level, procMultiplier))
}

/** `Hero.heroDamageIntRange`: clover check first, then NormalIntRange. */
function heroDamageIntRange(this: Engine, min: number, max: number): number {
  return thirteenLeafCloverHeroDamageIntRange(this.random, min, max, this.trinketLevel(TRINKET_IDS.thirteenLeafClover))
}

/**
 * `WandOfFireblast.onHit` proc chance before the staff multiplier: +0.25 per
 * burning char and +0.05 per burning tile in the target's 3x3, capped at 1.
 */
export function fireblastProcChance(this: Engine, defender: Mutable<CharState>): number {
  const map = this.map()
  let chance = 0
  for (const offset of neighbours9(map.width)) {
    const cell = defender.pos + offset
    const char = [this.w.hero, ...this.w.mobs].find(entry => entry.active && entry.hp > 0 && entry.pos === cell)
    if (char) { if (this.hasBuff(char, 'buff:burning')) chance += 0.25 }
    else if (fireVolumeAt(map, cell) > 0) chance += 0.05
  }
  return Math.min(1, chance)
}

/**
 * `WandOfFireblast.onHit`: on a proc, clear fire and Burning in the 3x3, then
 * zap ENEMY chars for a 2-charge fireblast roll.
 */
export function fireblastStaffOnHitImpl(this: Engine, level: number, attacker: Mutable<CharState>, defender: Mutable<CharState>, procMultiplier: number): void {
  const chance = fireblastProcChance.call(this, defender) * procMultiplier
  if (this.random.Float() >= chance) return
  const powerMulti = Math.max(1, chance)
  const map = this.map()
  for (const offset of neighbours9(map.width)) {
    const cell = defender.pos + offset
    if (fireVolumeAt(map, cell) > 0) {
      this.destroyTerrain(cell, 'fire-destroy')
      clearFireCell(this.fireContext(), cell)
    }
    const char = [this.w.hero, ...this.w.mobs].find(entry => entry.active && entry.hp > 0 && entry.pos === cell)
    if (!char) continue
    this.removeBuffType(char, 'buff:burning')
    if (char.alignment === 'enemy') {
      this.damage(char, Math.round(powerMulti * heroDamageIntRange.call(this, 2 + 2 * Math.max(0, level), 8 + 4 * Math.max(0, level))), attacker, false, { sourceBuff: 'item:wand-of-fireblast' })
    }
  }
  this.emit('buff', defender, attacker, {
    action: 'staff-fireblast',
    // `if (fire != null)`: the smoke blanket only exists when a Fire blob does.
    fire: (map.hazards ?? []).some(hazard => hazard.kind === 'fire'),
  }, defender.pos, defender.pos)
}

/** `WandOfFrost.onHit` proc chance before the staff multiplier: 1/9 per Chill turn above 1. */
export function frostProcChance(chillLeft: number): number {
  return Math.max(0, Math.floor(chillLeft) - 1) / 9
}

/**
 * `WandOfFrost.onHit`: a Chill'd defender may be frozen; the freeze is delayed
 * through an actor (`VFX_PRIO`) so the staff hit's own damage cannot break it.
 */
export function frostStaffOnHitImpl(this: Engine, defender: Mutable<CharState>, procMultiplier: number): void {
  const chill = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:chill' && actor.components[0]?.data.targetId === defender.id)
  if (!chill) return
  const chance = frostProcChance(Number(chill.components[0]?.data.left ?? 0)) * procMultiplier
  if (this.random.Float() >= chance) return
  const powerMulti = Math.max(1, chance)
  this.attachTimedBuff(defender, 'buff:frost-delay', 'engine:frost-delay', 1, { frostTurns: Math.max(10, Math.round(10 * powerMulti)) })
}

/**
 * `WandOfBlastWave.onHit`: consume Paralysis for a strong hit, then grant the
 * 3-turn tracker so paralytic gas cannot chain it.
 */
export function blastWaveStaffOnHitImpl(this: Engine, level: number, attacker: Mutable<CharState>, defender: Mutable<CharState>, procMultiplier: number): void {
  if (defender.paralysed <= 0) return
  if (this.hasBuff(defender, 'buff:bwave-on-hit-tracker')) return
  // `Paralysis.detach()` removes the whole buff instance; the port stores the
  // remaining turns in `paralysed`, so the proc ends the paralysis outright.
  defender.paralysed = 0
  this.damage(defender, Math.round(procMultiplier * heroDamageIntRange.call(this, 8 + 2 * Math.max(0, level), 12 + 3 * Math.max(0, level))), attacker)
  // `BlastWave.blast(defender.pos)` (default radius 3) and BLAST fire before
  // the tracker is prolonged.
  this.emit('terrain', attacker, defender, { action: 'blast-wave-proc', cell: defender.pos, radius: 3 }, attacker.pos, defender.pos)
  this.upsertTimedBuff(defender, 'buff:bwave-on-hit-tracker', 'engine:bwave-on-hit-tracker', 3, {}, 'set')
}
