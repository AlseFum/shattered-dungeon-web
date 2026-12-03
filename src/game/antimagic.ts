/**
 * Armor glyph of AntiMagic (`items/armor/glyphs/AntiMagic.java`).
 *
 * `AntiMagic.proc` is a no-op. The whole glyph lives in `Char.damage`: after
 * rounding and champion damage factors, a damage source whose upstream class is
 * in `AntiMagic.RESISTS` loses `drRoll(owner, level)` points. `ArcaneArmor`
 * then subtracts `NormalIntRange(0, level)`, and the result is clamped to zero.
 *
 * Upstream keys the check on `src.getClass()`, so the local engine records a
 * source class with `sourceBuff` ids. Warlock melee (`Warlock.class`) is not
 * resisted while `Warlock.DarkBolt` is, which is why the tags distinguish the
 * nested attack classes instead of matching the caster mob.
 */

/** Damage sources whose upstream class is listed in `AntiMagic.RESISTS`. */
export const ANTIMAGIC_RESIST_SOURCE_BUFFS: ReadonlySet<string> = new Set([
  // Enemy magic attacks.
  'effect:crystal-wisp-light-beam',
  'effect:death-gaze',
  'effect:dm100-lightning-bolt',
  'effect:shaman-earthen-bolt',
  'effect:warlock-dark-bolt',
  'effect:yog-light-beam',
  'effect:yog-dark-bolt',
  // Traps.
  'trap:disintegration',
  'trap:grim',
  // Bombs and scrolls.
  'item:arcane-bomb',
  'item:holy-bomb',
  'item:scroll-of-retribution',
  'item:scroll-of-psionic-blast',
  // Wands whose upstream zaps damage with the wand class itself as the source.
  'wand:blast-wave',
  'wand:fireblast',
  'wand:frost',
  'wand:lightning',
  'wand:living-earth',
  'wand:magic-missile',
  'wand:prismatic-light',
  'wand:warding',
  // Cleric spells (`ClericSpell` subclasses) and the Paladin's Elemental Blast.
  'ability:elemental-blast',
  'ability:elemental-strike',
  'spell:cleric',
  // Self-damage from artifacts, armor abilities and wands.
  'ability:warp-beacon',
  'item:chalice-of-blood',
  'wand:transfusion',
  // Weapon enchantment procs whose direct ability damage uses the enchantment
  // class as the upstream damage source. Grim's normal attack bonus is folded
  // into the original attack, but Elemental Strike applies Grim as its own
  // `ch.damage(..., Grim.class)` source and is resisted here.
  'enchant:blazing',
  'enchant:crystal',
  'enchant:shocking',
  'enchant:grim',
])

/** `AntiMagic.RESISTS.contains(src.getClass())` for a recorded source class. */
export function isAntiMagicResistedSource(sourceBuff: string | null | undefined): boolean {
  return sourceBuff != null && ANTIMAGIC_RESIST_SOURCE_BUFFS.has(sourceBuff)
}

export interface NormalIntRangeRandom {
  NormalIntRange(min: number, max: number): number
}

/**
 * `AntiMagic.drRoll(Char owner, int level)`:
 *
 * `Random.NormalIntRange(
 *    Math.round(level * genericProcChanceMultiplier(owner)),
 *    Math.round((3 + (level * 1.5f)) * genericProcChanceMultiplier(owner)))`
 *
 * Upstream computes the bounds in Java float, so the products are rounded
 * through `Math.fround` before `Math.round`. `level == -1` (no glyph) is zero.
 */
export function antiMagicDrRoll(level: number, procChanceMultiplier: number, random: NormalIntRangeRandom): number {
  if (level < 0 || procChanceMultiplier <= 0) return 0
  const multiplier = Math.fround(procChanceMultiplier)
  const min = Math.round(Math.fround(level * multiplier))
  const max = Math.round(Math.fround(Math.fround(3 + Math.fround(level * 1.5)) * multiplier))
  return random.NormalIntRange(min, Math.max(min, max))
}