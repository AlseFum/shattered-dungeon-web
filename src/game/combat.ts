/*
 * Only unmodified basic melee: callers must reject unsupported buffs/procs.
 */
import type { MobState } from './contracts'
import type { GameRandom } from './random'
import { CHAR_INFINITE_ACCURACY } from './engine-constants'
import { thirteenLeafCloverHeroDamageIntRange } from './trinkets'

export interface CombatProfile {
  accuracy: number
  evasion: number
  damageMin: number
  damageMax: number
  /** Ordered dr rolls AFTER the always-present Char/Barkskin roll. */
  armorRolls: readonly { min: number; max: number; penalty?: number }[]
  excessStrength?: number
  /**
   * Hero.heroDamageIntRange. The Clover check Float is drawn even when the
   * trinket is absent; `cloverLevel` selects the alterDamageRoll branch.
   */
  heroDamage?: boolean
  /** ThirteenLeafClover.buffedLvl(); absent/-1 keeps the plain NormalIntRange. */
  cloverLevel?: number
  canSurpriseAttack?: boolean
  infiniteAccuracy?: boolean
  infiniteEvasion?: boolean
  /**
   * `Weapon.accuracyFactor`: the base weapon `ACC` divided by `1.5^encumbrance`
   * (Wayward's `/5` is not ported). Only used for the `HIT_WEP`/`MISS_WEP`
   * floating-text reason; 1 or absent adds no candidate.
   */
  weaponAccuracyFactor?: number
  /**
   * `FloatingText`'s armour ratio: `defenseSkill` divided by the same value with
   * `Armor.testingNoArmDefSkill` set (no STR penalty, no Momentum bonus, no
   * augment evasion). `<1` is `HIT_ARM`, `>1` is `MISS_ARM`/`MISS_RUN`.
   */
  armorEvasionRatio?: number
}
export interface MeleeResult {
  hit: boolean
  /** Post-armor damage, clamped to zero (never negative). */
  damage: number
  armor: number
  /** Raw damage roll before Char.attack's dmgMulti/dmgBonus. */
  rolledDamage: number
  /**
   * Math.round(float32(float32(rolledDamage*dmgMulti) + dmgBonus)), i.e. the
   * value defenseProc sees before DR. Char.attack keeps `dmg` as a Java float
   * until this round (Char.java L418-L483).
   */
  preArmorDamage: number
  /**
   * Final `acuRoll`, i.e. the value `Char.hit` compares. `CHAR_INFINITE_ACCURACY`
   * when the hit was decided by infinite accuracy; the accuracy stat when
   * infinite evasion won instead (both short-circuit before any draw).
   */
  accuracyRoll: number
  /** Final `defRoll`; `CHAR_INFINITE_ACCURACY` for infinite evasion. */
  evasionRoll: number
}

/**
 * Per-attack ability parameters, mirroring the four arguments of
 * `Char.attack(Char enemy, float dmgMulti, float dmgBonus, float accMulti)`
 * plus the true-infinite accuracy/evasion short-circuits in `Char.hit`.
 *
 * Upstream order (Char.java L372-L512): hit -> enemy.drRoll() -> damageRoll()
 * -> `dmg*dmgMulti + dmgBonus` -> defenseProc -> `max(..., 0) - dr`.
 * Therefore damageMultiplier/damageBonus are applied to the raw damage roll
 * BEFORE armor is subtracted. Unlike the old engine helper, a zero multiplier
 * preserves zero damage instead of clamping the result up to 1.
 *
 * All of those parameters and the intermediate `acuRoll`/`dmg` values are
 * Java floats upstream. rollMelee applies Math.fround at each Java float step;
 * evaluating the same expressions in double can flip a hit comparison
 * (Char.java L646-L678) or move a Math.round across a .5 boundary
 * (Char.java L418-L483).
 */
export interface AttackOptions {
  /** Char.attack `dmgMulti`; applied to the damage roll before defenseProc/DR. */
  readonly damageMultiplier?: number
  /** Char.attack `dmgBonus`; added after the multiplier, still before defenseProc/DR. */
  readonly damageBonus?: number
  /** Char.hit `accMulti`; multiplies the accuracy roll (the hit RNG is still drawn). */
  readonly accuracyMultiplier?: number
  /** Char.hit `defRoll` multipliers (Bless, non-Cleric Bless talent); the evasion RNG is still drawn. */
  readonly evasionMultiplier?: number
  /** True infinite accuracy (e.g. Char.INFINITE_ACCURACY as a stat): skip both hit draws. */
  readonly infiniteAccuracy?: boolean
  /** True infinite evasion beats infinite accuracy and skips every hit draw. */
  readonly infiniteEvasion?: boolean
  /** `RunicSlashTracker.boost`: additive enchant proc-chance multiplier. */
  readonly enchantChanceBonus?: number
  /**
   * Runs after `Char.hit` succeeds and before the armor/damage draws. Warlock's
   * `Random.Int(2)` for Degrade sits between the hit and `enemy.damage`; this
   * keeps that upstream draw order without duplicating the hit roll.
   */
  readonly afterHit?: () => void
}

export function rollMelee(random: GameRandom, attack: CombatProfile, defense: CombatProfile, options: AttackOptions = {}): MeleeResult {
  // Char.hit: infinite evasion beats infinite accuracy. Both short-circuit
  // BEFORE Random.Float(acuStat)/Random.Float(defStat), so neither draw occurs.
  const infiniteEvasion = defense.infiniteEvasion === true || options.infiniteEvasion === true
  const infiniteAccuracy = attack.infiniteAccuracy === true || options.infiniteAccuracy === true
  let hit: boolean
  // `Char.hit` hands its `acuStat`/`defStat` to FloatingText when it
  // short-circuits; only the drawn branch produces real rolls.
  let accuracyRoll: number
  let evasionRoll: number
  if (infiniteEvasion) {
    hit = false
    accuracyRoll = attack.accuracy
    evasionRoll = CHAR_INFINITE_ACCURACY
  } else if (infiniteAccuracy) {
    hit = true
    accuracyRoll = CHAR_INFINITE_ACCURACY
    evasionRoll = defense.evasion
  } else {
    // Char.hit multiplies the accuracy ROLL by accMulti, not the accuracy stat.
    // `acuRoll *= accMulti` (Char.java L660) is a Java float step: the
    // multiplier is a float parameter and the product is rounded to float32.
    // Random.Float already returns a Java float, so only the product needs it.
    const accuracyMultiplier = Math.fround(options.accuracyMultiplier ?? 1)
    const evasionMultiplier = Math.fround(options.evasionMultiplier ?? 1)
    accuracyRoll = Math.fround(random.Float(attack.accuracy) * accuracyMultiplier)
    evasionRoll = Math.fround(random.Float(defense.evasion) * evasionMultiplier)
    hit = accuracyRoll >= evasionRoll
  }
  if (!hit) return { hit, damage: 0, armor: 0, rolledDamage: 0, preArmorDamage: 0, accuracyRoll, evasionRoll }
  options.afterHit?.()
  // Char.drRoll calls NormalIntRange(0,0) even without Barkskin: two draws.
  let armor = random.NormalIntRange(0, 0)
  for (const roll of defense.armorRolls) armor += Math.max(0, random.NormalIntRange(roll.min, roll.max) - (roll.penalty ?? 0))
  let rolledDamage: number
  if (attack.heroDamage) {
    if (attack.cloverLevel !== undefined && attack.cloverLevel >= 0) {
      // heroDamageIntRange: one check Float, then either alterDamageRoll
      // (60% max / 40% min) or NormalIntRange.
      rolledDamage = thirteenLeafCloverHeroDamageIntRange(random, attack.damageMin, attack.damageMax, attack.cloverLevel)
    } else {
      random.Float()
      rolledDamage = random.NormalIntRange(attack.damageMin, attack.damageMax)
    }
  } else {
    rolledDamage = random.NormalIntRange(attack.damageMin, attack.damageMax)
  }
  if ((attack.excessStrength ?? 0) > 0) {
    if (attack.heroDamage && attack.cloverLevel !== undefined && attack.cloverLevel >= 0) {
      rolledDamage += thirteenLeafCloverHeroDamageIntRange(random, 0, attack.excessStrength!, attack.cloverLevel)
    } else {
      if (attack.heroDamage) random.Float()
      rolledDamage += random.NormalIntRange(0, attack.excessStrength!)
    }
  }
  // Upstream uses Java floats: `float dmg = damageRoll(); dmg = dmg*dmgMulti;
  // dmg += dmgBonus;` then Math.round(dmg) is passed into defenseProc
  // (Char.java L418-L483). Both parameters are float arguments and both
  // operations round to float32. The flat bonus is NOT multiplied by dmgMulti
  // and armor is NOT part of the multiplication.
  const damageMultiplier = Math.fround(options.damageMultiplier ?? 1)
  const scaledDamage = Math.fround(rolledDamage * damageMultiplier)
  const preArmorDamage = Math.round(Math.fround(scaledDamage + Math.fround(options.damageBonus ?? 0)))
  return { hit, damage: Math.max(0, preArmorDamage - armor), armor, rolledDamage, preArmorDamage, accuracyRoll, evasionRoll }
}

export function gooProfile(goo: MobState): CombatProfile {
  const enraged = goo.hp * 2 <= goo.ht
  const pumped = (goo.goo?.pumpedUp ?? 0) > 0
  return { accuracy: (enraged ? 15 : 10) * (pumped ? 2 : 1), evasion: enraged ? 12 : 8,
    damageMin: pumped ? 3 : 1, damageMax: (enraged ? 12 : 8) * (pumped ? 3 : 1), armorRolls: [{ min: 0, max: 2 }] }
}

/** Goo.doAttack. A wind-up spends an ordinary attack delay on EACH of two steps. */
export function gooAttackDecision(goo: MobState, random: GameRandom): { attack: boolean; pumpedUp: number } {
  const pumped = goo.goo?.pumpedUp ?? 0
  if (pumped === 1) return { attack: false, pumpedUp: 2 }
  if (pumped >= 2 || random.Int(goo.hp * 2 <= goo.ht ? 2 : 5) > 0) return { attack: true, pumpedUp: pumped }
  return { attack: false, pumpedUp: 1 }
}

export function experienceForLevel(level: number): number { return 5 + level * 5 }
