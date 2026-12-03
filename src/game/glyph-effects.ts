/**
 * Flow glyph speed: `Flow.speedBoost` returns `(2 + 0.5*level)` while the
 * wearer stands in water, otherwise 1.
 */
export function flowSpeedMultiplier(armorLevel: number): number {
  return 2 + 0.5 * Math.max(0, armorLevel)
}

/** `Glyph.genericProcChanceMultiplier`: Arcana plus Aura of Protection. */
export function genericProcChanceMultiplier(arcanaMultiplier: number, auraCovers: boolean, auraTalentPoints: number): number {
  const aura = auraCovers ? 0.25 + 0.25 * Math.max(0, auraTalentPoints) : 0
  return Math.fround(Math.fround(arcanaMultiplier) + Math.fround(aura))
}

/**
 * `Camouflage.activate`: invisibility for
 * `round((3 + level/2f) * genericProcChanceMultiplier)` turns.
 */
export function camouflageDuration(armorLevel: number, procChanceMultiplier = 1): number {
  const base = Math.fround(3 + Math.fround(armorLevel / 2))
  return Math.round(Math.fround(base * Math.fround(procChanceMultiplier)))
}

/**
 * `Stone.proc`: the defender's normal evasion is copied with `testing=true`,
 * scaled by the generic proc multiplier, then converted back into a hit chance
 * and applied to the damage. `Stone` itself has already forced the real hit
 * roll to land (`Armor.evasionFactor` returns 0 without testing).
 */
export function stoneGlyphDamage(damage: number, accuracy: number, evasion: number, procChanceMultiplier = 1): number {
  const attack = Math.fround(accuracy)
  const defense = Math.fround(Math.fround(evasion) * Math.fround(procChanceMultiplier))
  if (!Number.isFinite(attack) || !Number.isFinite(defense) || defense <= 0) return damage
  const hitChance = defense >= attack
    ? Math.fround(Math.fround(attack / defense) / 2)
    : Math.fround(1 - Math.fround(Math.fround(defense / attack) / 2))
  const gated = Math.min(1, Math.max(0.25, Math.fround(Math.fround(1 + Math.fround(3 * hitChance)) / 4)))
  const scaled = Math.fround(damage * gated)
  return Number.isFinite(scaled) ? Math.max(0, Math.ceil(scaled)) : damage
}

/**
 * `Burning.reignite` on a Burning-immune Brimstone wearer
 * (`Burning.java:198-212`): `shieldChance = 2*(mult-1)`, gain is its integer
 * part plus the fractional roll, and the cap is `round(shieldChance*4)`. The
 * roll is always drawn while the glyph is present, even when the chance has no
 * fractional part, to preserve upstream RNG order.
 */
export function brimstoneBarrierGain(multiplier: number, roll: number): { readonly gain: number; readonly cap: number } {
  const chance = Math.fround(2 * Math.fround(Math.max(1, multiplier) - 1))
  const cap = Math.max(0, Math.round(Math.fround(chance * 4)))
  let gain = Math.max(0, Math.trunc(chance))
  if (roll < Math.fround(chance % 1)) gain += 1
  return { gain, cap }
}

/** `Potential.proc`: `(level+1)/(level+6)` chance, and a floor-1 charge multiplier. */
export function potentialProcChance(armorLevel: number): number {
  const level = Math.max(0, armorLevel)
  return (level + 1) / (level + 6)
}

/** `Affection.proc`: `(level+3)/(level+20)` chance to charm the attacker. */
export function affectionProcChance(armorLevel: number): number {
  const level = Math.max(0, armorLevel)
  return (level + 3) / (level + 20)
}

export function affectionDuration(armorLevel: number): number {
  return Math.round(10 * Math.max(1, affectionProcChance(armorLevel)))
}

/** `Metabolism.proc`: fixed 1/6 chance; heals min(STARVING/100, missing HP). */
export const METABOLISM_PROC_CHANCE = 1 / 6
export function metabolismHealing(hp: number, ht: number): number {
  return Math.min(4, Math.max(0, ht - hp))
}

/** `Displacement.proc`: fixed 1/20 chance; teleporting also negates the hit. */
export const DISPLACEMENT_PROC_CHANCE = 1 / 20

/** `Corrosion.proc`: fixed 1/10 chance to ooze every character in the 3x3 area. */
export const CORROSION_PROC_CHANCE = 1 / 10
export const CORROSION_OOZE_TURNS = 10

/** `AntiEntropy.proc`: fixed 1/8 chance; freezes the 8 neighbours and burns a dry hero. */
export const ANTI_ENTROPY_PROC_CHANCE = 1 / 8
export const ANTI_ENTROPY_BURN_TURNS = 4

/** `Overgrowth.proc`: fixed 1/20 chance to instantly activate a random seed. */
export const OVERGROWTH_PROC_CHANCE = 1 / 20

/** `Stench.proc`: fixed 1/8 chance to seed a 250-volume ToxicGas blob. */
export const STENCH_PROC_CHANCE = 1 / 8
export const STENCH_GAS_VOLUME = 250

/** `Multiplicity.proc`: fixed 1/20 chance to spawn a duplicate. */
export const MULTIPLICITY_PROC_CHANCE = 1 / 20
