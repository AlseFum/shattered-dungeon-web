/**
 * Armor glyph Viscosity (`items/armor/glyphs/Viscosity.java`).
 *
 * `Char.attack` defers part of a melee hit after `defenseProc` and
 * `max(dmg - dr, 0)`, and before `Vulnerable` and `attackProc` (Char.java
 * L488-L496), so the deferred pool is never re-scaled by those steps. The
 * `DeferedDamage` buff then pays the pool back at `max(1, (int)(damage*0.1f))`
 * per turn through a normal `Char.damage` (shielding, tenacity, Endure, thorns
 * and hero death all apply), detaching once the pool empties.
 *
 * `deferDamage` skips the glyph entirely while the Warrior's Iron Stomach
 * immunity buff (`Talent.WarriorFoodImmunity`) is up.
 */

export interface ViscosityDeferInput {
  readonly damage: number
  readonly armorLevel: number
  readonly procMultiplier: number
  readonly ironStomach: boolean
}

export interface ViscosityDeferResult {
  /** Damage applied immediately. */
  readonly dealt: number
  /** Damage moved into the `DeferedDamage` pool. */
  readonly deferred: number
}

export interface ViscosityTick {
  /** Damage this turn, always at least 1 while the pool is non-empty. */
  readonly tick: number
  /** Pool remaining after this tick. */
  readonly left: number
}

/**
 * `(lvl+1)/(lvl+6) * genericProcChanceMultiplier`, in Java float math.
 * The generic multiplier is Ring of Arcana's `1.175^buffedBonus` plus the
 * Aura of Protection bonus (`Armor.java` L821-L833).
 */
export function viscosityDeferPercent(armorLevel: number, procMultiplier: number): number {
  const level = Number.isFinite(armorLevel) ? Math.max(0, Math.trunc(armorLevel)) : 0
  const base = Math.fround(Math.fround(level + 1) / (level + 6))
  return Math.fround(base * Math.fround(procMultiplier))
}

/**
 * `ViscosityTracker.deferDamage`: split `damage` into the part dealt now and
 * the part added to the pool. A multiplier above 1 divides the hit instead of
 * scaling the pool (`dmg = Math.round(dmg / percent); amount = dmg`).
 */
export function applyViscosityDeferral(input: ViscosityDeferInput): ViscosityDeferResult {
  const damage = Number.isFinite(input.damage) ? Math.trunc(input.damage) : 0
  if (damage <= 0 || input.ironStomach) return { dealt: damage, deferred: 0 }
  const percent = viscosityDeferPercent(input.armorLevel, input.procMultiplier)
  if (!Number.isFinite(percent) || percent <= 0) return { dealt: damage, deferred: 0 }
  if (percent > 1) {
    const deferred = Math.round(Math.fround(damage / percent))
    return { dealt: 0, deferred }
  }
  const deferred = Math.ceil(Math.fround(damage * percent))
  return { dealt: damage - deferred, deferred }
}

/** `DeferedDamage.act`: `Math.max(1, (int)(damage*0.1f))`, truncated. */
export function deferredTick(pool: number): ViscosityTick {
  const total = Number.isFinite(pool) ? Math.max(0, Math.trunc(pool)) : 0
  if (total <= 0) return { tick: 0, left: 0 }
  const tick = Math.max(1, Math.trunc(Math.fround(total * 0.1)))
  return { tick, left: total - tick }
}