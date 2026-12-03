/**
 * `Char.damage` weapon-enchantment trackers.
 *
 * Upstream `Grim.GrimTracker` and `Vorpal.VorpalTracker` attach to the attacker
 * and are consumed by the next `Char.damage` call, after every damage modifier
 * has run. The port has no per-attack buff actor for these, so the attacker's
 * proc chain carries the pending values into the damage call instead.
 */
export interface WeaponDamageTrackers {
  /** `Vorpal.VorpalTracker.powerMulti`; unset when Vorpal did not proc. */
  vorpalPower?: number
  /** `Grim.GrimTracker.maxChance`; unset when Grim did not proc. */
  grimMaxChance?: number
  /** `Grim.GrimTracker.qualifiesForBadge` (hero weapon was actually Grim). */
  grimBadge?: boolean
}