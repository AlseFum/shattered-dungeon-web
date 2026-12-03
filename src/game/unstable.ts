/*
 * `Weapon.Enchantment` Unstable.
 *
 * Pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/weapon/enchantments/Unstable.java
 *
 * Upstream rolls one of fourteen enchantments and invokes that enchantment's
 * `proc` with the weapon damage. Kinetic is special: its stored conserved
 * damage is captured and detached before the roll and returned by `proc`
 * afterwards. The caller's own damage application is unchanged.
 */
import type { Engine } from './engine'
import type { CharState, MobState, Mutable } from './contracts'
import { BallisticaFlags, ballistica } from './grid'
import { enchantRawProcChance } from './enchant-chances'
import { blazingProc, bloomingProc, corruptionImmune, kineticStoredBonus, setConservedDamage, shockingProc } from './enchant-procs'
import type { WeaponDamageTrackers } from './weapon-trackers'
import { throwCharPlan } from './gladiator'
import { blastWaveOpenSpace } from './engine-geometry'

/** `Unstable.randomEnchants`, in upstream declaration order. */
const UNSTABLE_ENCHANTS = [
  'burning', // Blazing
  'blocking',
  'blooming',
  'chilling',
  'kinetic',
  'corrupting',
  'elastic',
  'grim',
  'lucky',
  'shocking',
  'vampiric',
  'venomous',
  'vorpal',
  'eldritch',
] as const

/** `Poison.extend(powerMulti * ((level / 2f) + 3))`, with the fresh-poison delay. */
function venomousPoison(engine: Engine, target: Mutable<CharState>, power: number, level: number): void {
  const amount = Math.round(Math.fround(Math.fround(power) * Math.fround(level / 2 + 3)))
  if (amount <= 0) return
  const existing = engine.w.actors.find(actor => actor.active && actor.typeId === 'buff:poison'
    && actor.components[0]?.data.targetId === target.id)
  if (existing) {
    const data = existing.components[0]!.data as Mutable<Record<string, unknown>>
    data.left = Number(data.left ?? 0) + amount
    return
  }
  engine.addBuff(target, 'poison', 0)
  const created = engine.w.actors.find(actor => actor.active && actor.typeId === 'buff:poison'
    && actor.components[0]?.data.targetId === target.id)
  if (!created) return
  created.components[0]!.data.left = amount
  created.time = engine.w.scheduler.now + 3
}

/** `Chill`: duration is capped at `6 * powerMulti`, adding at most `3 * powerMulti`. */
function chilling(engine: Engine, target: Mutable<CharState>, power: number): void {
  const max = Math.fround(6 * power)
  const existing = engine.w.actors.find(actor => actor.active && actor.typeId === 'buff:chill'
    && actor.components[0]?.data.targetId === target.id)
  const current = existing ? Number(existing.components[0]!.data.left ?? 0) : 0
  const add = Math.min(Math.fround(3 * power), max - current)
  if (add > 0) engine.upsertTimedBuff(target, 'buff:chill', 'engine:chill', add, {}, existing ? 'add' : 'set')
}

/** `WandOfBlastWave.throwChar` along the Elastic trajectory that extends past the target. */
function elasticThrow(engine: Engine, attacker: CharState, target: Mutable<CharState>, power: number, collideDmg: boolean): void {
  const world = engine.ballisticaWorld()
  const aim = ballistica(attacker.pos, target.pos, BallisticaFlags.STOP_TARGET, world)
  const end = aim.path[aim.path.length - 1]
  if (end === undefined) return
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
    power,
    boss: engine.charProperties(target).includes('BOSS'),
    rooted: target.rooted,
    immovable: engine.charProperties(target).includes('IMMOVABLE'),
    large: engine.charProperties(target).includes('LARGE'),
  })
  if (!plan.moved) return
  const destination = trajectory.path[plan.distance]
  if (destination === undefined) return
  engine.resolveBlastPush({
    character: target, from: target.pos, destination,
    distance: plan.distance, collided: plan.collided, collideDmg, closeDoors: true,
  })
}

/**
 * `Unstable.proc`: consume any conserved Kinetic damage, pick one random
 * enchantment, and run its proc. `damage` is the weapon's damage roll. The
 * caller applies the actual hit; Unstable itself returns only conserved damage.
 */
export function unstableProc(engine: Engine, attacker: CharState, defender: Mutable<CharState>, damage: number, multiplier: number, weaponLevel: number, collideDmg = true): { damageBonus: number; kineticSelected: boolean; trackers: WeaponDamageTrackers } {
  const ctx = engine.enchantProcContext()
  // `Kinetic.ConservedDamage` is detached before the random proc. Upstream
  // returns it as extra damage. Capture it before detaching the buff, exactly
  // like `Unstable.proc`.
  const conserved = kineticStoredBonus(ctx, attacker)
  setConservedDamage(ctx, 0)
  const trackers: WeaponDamageTrackers = {}
  let kineticSelected = false

  const enchantment = UNSTABLE_ENCHANTS[engine.random.Int(UNSTABLE_ENCHANTS.length)]!
  const level = Math.max(0, Math.trunc(weaponLevel))
  const raw = enchantRawProcChance(enchantment, level, multiplier)
  const chance = raw === null ? null : Math.min(1, raw)
  const power = Math.max(1, raw ?? 0)

  if (enchantment === 'burning') {
    if (chance !== null && engine.random.Float() < chance) blazingProc(ctx, defender, raw!)
  } else if (enchantment === 'blocking') {
    if (chance !== null && engine.random.Float() < chance) {
      engine.applyBarrier(attacker as Mutable<CharState>, Math.round(power * (2 + Math.trunc(weaponLevel))))
    }
  } else if (enchantment === 'blooming') {
    if (chance !== null && engine.random.Float() < chance) bloomingProc(ctx, attacker, defender)
  } else if (enchantment === 'chilling') {
    if (chance !== null && engine.random.Float() < chance) chilling(engine, defender, power)
  } else if (enchantment === 'corrupting') {
    if (chance !== null && engine.random.Float() < chance
      && attacker.alignment === 'ally' && defender.kind === 'mob'
      && defender.active && defender.hp > 0) {
      const mob = defender as unknown as Mutable<MobState>
      if (!corruptionImmune(ctx, defender) && !mob.corrupted) {
        mob.corruptingTracker = true
        mob.corruptingPowerMulti = power
      }
    }
  } else if (enchantment === 'elastic') {
    if (chance !== null && engine.random.Float() < chance) elasticThrow(engine, attacker, defender, Math.round(2 * power), collideDmg)
  } else if (enchantment === 'lucky') {
    if (chance !== null) {
      if (engine.random.Float() < chance) {
        if (defender.kind === 'mob') (defender as Mutable<MobState>).luckProcLevel = -10 + Math.round(5 * power)
      } else if (defender.kind === 'mob') {
        delete (defender as Mutable<MobState>).luckProcLevel
      }
    }
  } else if (enchantment === 'shocking') {
    if (chance !== null && engine.random.Float() < chance) shockingProc(ctx, attacker, defender, damage, raw!)
  } else if (enchantment === 'vampiric') {
    engine.vampiricProc(attacker, defender, damage, multiplier)
  } else if (enchantment === 'venomous') {
    if (chance !== null && engine.random.Float() < chance) venomousPoison(engine, defender, power, level)
  } else if (enchantment === 'eldritch') {
    if (chance !== null && engine.random.Float() < chance) {
      const map = engine.map()
      for (const ch of [engine.w.hero, ...engine.w.mobs] as Mutable<CharState>[]) {
        if (!ch.active || ch.hp <= 0 || ch.id === attacker.id || ch.id === defender.id) continue
        if (ch.alignment === attacker.alignment) continue
        const fov = ch.kind === 'hero' ? map.heroFov : engine.dep.fieldOfView(map, ch.pos, 8)
        if (!fov[attacker.pos] && !fov[defender.pos]) continue
        // Upstream uses a flat 5 here; only the Terrified mobs scale with power.
        if (ch.kind === 'hero') engine.addBuff(defender, 'vertigo', 5)
        else {
          const mob = ch as Mutable<MobState>
          engine.affectTerror(mob, 5 * power)
          engine.emit('buff', mob, attacker, { action: 'terror' }, mob.pos, attacker.pos)
        }
      }
    }
  } else if (enchantment === 'kinetic') {
    // `Kinetic.proc` sees no ConservedDamage (Unstable already detached it) and
    // attaches a zero tracker; Unstable returns the captured bonus itself.
    kineticSelected = true
  } else if (enchantment === 'grim') {
    // `Grim.proc`: BOSS immunity only; the post-hit execute lives in
    // `Char.damage`. `weapon.hasEnchant(Grim)` is false for an Unstable weapon,
    // so no badge is awarded.
    if (!ctx.charProperties(defender).includes('BOSS')) {
      trackers.grimMaxChance = (0.5 + 0.05 * level) * multiplier
      trackers.grimBadge = false
    }
  } else if (enchantment === 'vorpal') {
    if (!ctx.charProperties(defender).includes('INORGANIC')
      && engine.random.Float() < Math.min(1, raw ?? 0)) {
      trackers.vorpalPower = power
    }
  }
  return { damageBonus: conserved, kineticSelected, trackers }
}
