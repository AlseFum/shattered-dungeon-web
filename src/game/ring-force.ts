/**
 * `RingOfForce` unarmed damage profile. Upstream replaces the hero's unarmed
 * roll entirely while the Force ring buff is active; a cursed ring is forced to
 * tier 1.
 */
export function ringForceTier(strength: number): number {
  let tier = Math.max(1, (strength - 8) / 2)
  if (tier > 5) tier = 5 + (tier - 5) / 2
  return tier
}

export function ringForceMin(level: number, tier: number): number {
  const effectiveTier = level <= 0 ? 1 : tier
  return Math.max(0, Math.round(effectiveTier + level))
}

export function ringForceMax(level: number, tier: number): number {
  const effectiveTier = level <= 0 ? 1 : tier
  return Math.max(0, Math.round(5 * (effectiveTier + 1) + level * (effectiveTier + 1)))
}

export function ringForceDamageRange(strength: number, level: number): { readonly min: number; readonly max: number } {
  const tier = ringForceTier(strength)
  return { min: ringForceMin(level, tier), max: ringForceMax(level, tier) }
}
