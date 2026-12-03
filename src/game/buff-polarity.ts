/**
 * `Buff.buffType` for the buff classes the Web port can attach.
 *
 * Upstream declares polarity per class and `MnemonicPrayer` is the only rule
 * that consumes it generically: allies extend POSITIVE buffs, enemies extend
 * NEGATIVE buffs, and everything else is left alone. The port stores the same
 * allow-lists instead of inferring polarity from an id. A buff missing from
 * both lists is NEUTRAL, exactly like an unannotated upstream `FlavourBuff`.
 */

/** Upstream `buffType.POSITIVE` classes that exist in the port. */
const POSITIVE: ReadonlySet<string> = new Set([
  'buff:adrenaline',
  'buff:adrenaline-surge',
  'buff:aqua-healing',
  'buff:arcane-armor',
  'buff:artifact-recharge',
  'buff:barkskin',
  'buff:barrier',
  'buff:bless',
  'buff:challenge-arena',
  'buff:combo',
  'buff:conserved-damage',
  'buff:divine-inspiration',
  'buff:divine-sense',
  'buff:earthroot-armor',
  'buff:feather-fall',
  'buff:fire-imbue',
  'buff:foresight',
  'buff:frost-imbue',
  'buff:haste',
  'buff:healing',
  'buff:holy-ward',
  'buff:holy-weapon',
  'buff:ht-boost',
  'buff:invisibility',
  'buff:life-link',
  'buff:life-link-spell',
  'buff:light',
  'buff:magic-charge',
  'buff:magic-immune',
  'buff:momentum',
  'buff:physical-empower',
  'buff:prismatic-guard',
  'buff:rock-armor',
  'buff:shield-of-light',
  'buff:stamina',
  'buff:sungrass-health',
  'buff:toxic-imbue',
  'buff:well-fed',
])

/** Upstream `buffType.NEGATIVE` classes that exist in the port. */
const NEGATIVE: ReadonlySet<string> = new Set([
  'buff:aggression',
  'buff:amok',
  'buff:bleeding',
  'buff:blindness',
  'buff:burning',
  'buff:charm',
  'buff:chill',
  'buff:corrosion',
  'buff:cripple',
  'buff:daze',
  'buff:degrade',
  'buff:doom',
  'buff:dread',
  'buff:frost',
  'buff:hex',
  'buff:illuminated',
  'buff:ooze',
  'buff:paralysis',
  'buff:poison',
  'buff:roots',
  'buff:slow',
  'buff:terror',
  'buff:vertigo',
  'buff:vulnerable',
  'buff:weakness',
])

/**
 * `MnemonicPrayer.affectChar` exclusions: armor abilities, T4 form buffs and
 * the spell's own link markers. Their ids differ slightly in the port.
 */
export const MNEMONIC_EXCLUDED: ReadonlySet<string> = new Set([
  'buff:power-buff',
  'buff:beaming-ray-boost',
  'buff:life-link',
  'buff:life-link-spell',
])

export function isPositiveBuff(typeId: string): boolean {
  return POSITIVE.has(typeId)
}

export function isNegativeBuff(typeId: string): boolean {
  return NEGATIVE.has(typeId)
}
