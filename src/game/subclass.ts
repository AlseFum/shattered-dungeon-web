/*
 * Subclass passive slice. Only Berserker's low-HP melee bonus is implemented;
 * the remaining subclasses still need their upstream talents/abilities.
 */
import type { HeroState, ItemState } from './contracts'
import { pointsInTalent } from './talents'

export const BERSERKER_LOW_HP_MULTIPLIER = 1.25
export function berserkerRageDecay(rage: number, hp: number, ht: number): number {
  const p = Math.min(1, Math.max(0, rage / 100))
  const gate = Math.max(0.1, p)
  return gate * 0.05 * Math.pow(Math.max(0, hp) / Math.max(1, ht), 2) * 100
}

export function berserkerRageMax(points: number): number {
  return [100, 116, 133, 150, 166][Math.max(0, Math.min(4, points))]!
}
export function monksBreakthrough(energy: number, cap: number, points: number): boolean {
  if (points <= 0 || cap <= 0) return false
  return energy / cap >= 1.2 - 0.2 * Math.min(3, points)
}

export function twinUpgradeLevel(tier: number, level: number, otherTier: number, otherLevel: number, points: number): number {
  if (points <= 0 || otherLevel <= level) return level
  return tier + (3 - points) <= otherTier ? otherLevel : level
}

export function enragedCatalystMultiplier(points: number, rage: number): number {
  return 1 + 0.15 * Math.max(0, Math.min(3, points)) * Math.min(1, Math.max(0, rage) / 100)
}

export function berserkerRageDamageMultiplier(rage: number): number {
  return 1 + Math.min(0.5, Math.max(0, rage) / 200)
}

/** Web slice of Berserker rage: +25% melee damage at or below half HP. */
export function berserkerMeleeDamage(hero: Pick<HeroState, 'subclass' | 'hp' | 'ht'>, damage: number): number {
  if (hero.subclass !== 'berserker' || damage <= 0) return damage
  if (hero.hp > Math.floor(hero.ht / 2)) return damage
  return Math.max(1, Math.round(damage * BERSERKER_LOW_HP_MULTIPLIER))
}

export function assassinPreparationMultiplier(preparation: number): number {
  return 1 + 0.05 * Math.max(0, Math.min(9, preparation))
}

export const ASSASSIN_SURPRISE_MULTIPLIER = 1.3
export const WARLOCK_KILL_HEAL = 3

/** Web slice of Assassin's surprise bonus. */
export function assassinSurpriseDamage(hero: Pick<HeroState, 'subclass' | 'talents'>, damage: number, surprised: boolean): number {
  if (hero.subclass !== 'assassin' || !surprised || damage <= 0) return damage
  const points = pointsInTalent(hero.talents, 'enhanced-lethality')
  return Math.max(1, Math.round(damage * (ASSASSIN_SURPRISE_MULTIPLIER + 0.1 * points)))
}

/** Web slice of Warlock's soul-mark heal on a kill. */
export function warlockKillHeal(hero: Pick<HeroState, 'subclass'>, killed: boolean): number {
  return hero.subclass === 'warlock' && killed ? WARLOCK_KILL_HEAL : 0
}

export function weaponChargeCap(level: number, champion: boolean): number {
  return champion ? Math.min(10, 4 + Math.floor((level - 1) / 3)) : Math.min(8, 2 + Math.floor((level - 1) / 3))
}

export const SNIPER_RANGED_MULTIPLIER = 1.25

/** Web slice of Sniper's bow damage bonus. */
export function sniperRangedDamage(hero: Pick<HeroState, 'subclass'>, damage: number, isBow: boolean): number {
  if (hero.subclass !== 'sniper' || !isBow || damage <= 0) return damage
  return Math.max(1, Math.round(damage * SNIPER_RANGED_MULTIPLIER))
}

/**
 * `Char.java:1031-1037`: a sniper's missile hit on a non-adjacent target gets
 * `FloatingText.PHYS_DMG_NO_BLOCK` instead of the armoured icon.
 */
export function sniperNoBlockDamage(hero: Pick<HeroState, 'subclass'>, adjacent: boolean): boolean {
  return hero.subclass === 'sniper' && !adjacent
}

/** Web slice of Battlemage's melee wand recharge. */
export function battlemageWandCharge(current: number, max: number): number {
  return Math.max(0, Math.min(Math.max(0, max), current + 1))
}

/**
 * `MagesStaff.reachFactor`: a Battlemage holding a disintegration-imbued staff
 * reaches one cell further; `Wand.procChanceMultiplier` (Empowered Strike)
 * rounds the bonus up while its tracker is active.
 */
export function magesStaffReachBonus(
  hero: Pick<HeroState, 'subclass' | 'empoweredStrikeUses' | 'talents'>,
  staff: Pick<ItemState, 'typeId' | 'imbuedWand'> | undefined,
): number {
  if (hero.subclass !== 'battlemage' || staff?.typeId !== 'item:mages-staff' || staff.imbuedWand !== 'item:wand-of-disintegration') return 0
  const multiplier = (hero.empoweredStrikeUses ?? 0) > 0 ? 1 + pointsInTalent(hero.talents, 'empowered-strike') / 2 : 1
  return Math.round(multiplier)
}

/** Web slice of Champion's melee accuracy. */
export function championAccuracy(hero: Pick<HeroState, 'subclass'>, accuracy: number): number {
  if (hero.subclass !== 'champion' || accuracy <= 0) return accuracy
  return Math.max(1, Math.round(accuracy * 1.1))
}

/** Web slice of Paladin's incoming damage reduction. */
export function paladinDamageReduction(hero: Pick<HeroState, 'subclass'>, damage: number): number {
  if (hero.subclass !== 'paladin' || damage <= 0) return damage
  return Math.max(1, Math.round(damage * 0.9))
}

/** Web slice of Warden evasion. */
export function wardenEvasion(hero: Pick<HeroState, 'subclass'>, evasion: number): number {
  if (hero.subclass !== 'warden' || evasion <= 0) return evasion
  return Math.max(1, Math.round(evasion * 1.1))
}

/** Web slice of Monk unarmed/weaponless attack speed. */
export function monkAttackCost(hero: Pick<HeroState, 'subclass'>, cost: number): number {
  if (hero.subclass !== 'monk' || cost <= 0) return cost
  return Math.max(0.1, cost * 0.8)
}

/** Web slice of Priest's kill healing. */
export function priestKillHeal(hero: Pick<HeroState, 'subclass'>, killed: boolean): number {
  return hero.subclass === 'priest' && killed ? 2 : 0
}
