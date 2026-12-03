/**
 * Pinned proc chances for the enchantments whose upstream code rolls a
 * level-dependent probability. Callers multiply by the proc-chance multiplier
 * (Ring of Arcana, catalysts) and clamp at 1.
 */
export function enchantBaseProcChance(enchantment: string, weaponLevel: number): number | null {
  const level = Math.max(0, Math.trunc(weaponLevel))
  switch (enchantment) {
    case 'burning': // Blazing
    case 'blooming':
      return Math.fround((level + 1) / (level + 3))
    case 'chilling':
    case 'eldritch':
      return Math.fround((level + 1) / (level + 4))
    case 'elastic':
      return Math.fround((level + 1) / (level + 5))
    case 'corrupting':
      return Math.fround((level + 5) / (level + 20))
    case 'vorpal':
      return Math.fround(1 / 4)
    case 'venomous':
    case 'shocking':
      return Math.fround(1 / 3)
    case 'blocking':
    case 'lucky':
      return Math.fround((level + 4) / (level + 40))
    default:
      return null
  }
}

/**
 * `base * multiplier` before the probability clamp. `Blazing` and `Shocking`
 * feed this unclamped value to `Math.max(1f, procChance)` for their power
 * multiplier, so an Arcana/catalyst multiplier above 1 must not be flattened.
 */
export function enchantRawProcChance(enchantment: string, weaponLevel: number, multiplier: number): number | null {
  const base = enchantBaseProcChance(enchantment, weaponLevel)
  if (base === null) return null
  return Math.fround(Math.fround(base) * Math.fround(multiplier))
}

/** `min(1, base * multiplier)`; null when the enchantment uses the shared gate. */
export function enchantProcChance(enchantment: string, weaponLevel: number, multiplier: number): number | null {
  const raw = enchantRawProcChance(enchantment, weaponLevel, multiplier)
  return raw === null ? null : Math.min(1, raw)
}

/** `Vampiric.proc`: `(0.05 + 0.25*missingPercent) * procChanceMultiplier`. */
export function vampiricHealChance(missingPercent: number, multiplier: number): number {
  const missing = Math.max(0, Math.min(1, missingPercent))
  return Math.fround(Math.fround(0.05 + 0.25 * missing) * Math.fround(multiplier))
}

/** `Grim.proc` -> Char.damage: `(0.5+0.05*level) * multiplier * ((HT-HP)/HT)^2`. */
export function grimFinalChance(weaponLevel: number, multiplier: number, missingPercent: number): number {
  const level = Math.max(0, Math.trunc(weaponLevel))
  const missing = Math.max(0, Math.min(1, missingPercent))
  return Math.fround(Math.fround(Math.fround(0.5 + 0.05 * level) * Math.fround(multiplier)) * (missing * missing))
}

/**
 * `Polarized.proc`: `Random.Float() < 1/2f * procChanceMultiplier(attacker)`
 * turns the strike into `round(1.5f * damage)`, otherwise it is zeroed. The
 * roll is passed in so the caller keeps the upstream draw order.
 */
export function polarizedStrike(damage: number, multiplier: number, roll: number): number {
  const chance = Math.fround(Math.fround(0.5) * Math.fround(multiplier))
  return roll < chance ? Math.round(Math.fround(1.5 * damage)) : 0
}

/**
 * `Friendly.proc`: a charmed attacker cannot hurt its charmer, then
 * `1/10f * procChanceMultiplier` charms both ways (the roll is drawn either way).
 */
export function friendlyStrike(damage: number, charmed: boolean, multiplier: number, roll: number) {
  const chance = Math.fround(Math.fround(0.1) * Math.fround(multiplier))
  return { damage: charmed ? 0 : damage, charm: roll < chance }
}

/**
 * `Weapon.proc`: the BodyForm enchantment (`BodyForm.BodyFormBuff.enchant()`)
 * procs alongside the weapon's own, but upstream nulls it out when both are the
 * same enchantment class.
 */
export function trinityEnchantment(weaponEnchant: string | undefined, bodyEnchant: string | undefined): string | undefined {
  return bodyEnchant !== undefined && bodyEnchant !== weaponEnchant ? bodyEnchant : undefined
}

/** `Weapon.Enchantment` curse gate: `1/<denominator>f * procChanceMultiplier`. */
export function curseStrikeChance(denominator: number, multiplier: number) {
  return Math.fround(Math.fround(1 / denominator) * Math.fround(multiplier))
}

/** Weapon curses with their own proc site; the generic enchant gate skips them. */
export const CURSE_ENCHANTMENTS = new Set(['polarized', 'friendly', 'pressurized', 'annoying', 'displacing', 'dazzling', 'wayward', 'wondrous', 'sacrificial', 'explosive'])
