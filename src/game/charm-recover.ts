/**
 * `Charm.recover` — `actors/buffs/Charm.java:70-81`.
 *
 * `Char.damage` calls `Charm.recover(src)` after the prologue and before the
 * damage is mitigated, so even a fully absorbed hit shortens the charm. The
 * charm tracks two opt-outs:
 *
 * - `ignoreHeroAllies` (WandOfTransfusion / ElementalBlast): damage from the
 *   hero's allies (not the hero) does not shorten the charm.
 * - `ignoreNextHit` (Succubus / Friendly curse): the hit that applied the charm
 *   is ignored once, then the flag clears.
 *
 * Otherwise `spend(-5f)`: five turns are removed, and the charm is detached as
 * soon as no turns are left (the port detaches immediately where upstream waits
 * for the buff's next tick; same convention as `recoverFearImpl`).
 */

export interface CharmRecoverInput {
  /** Remaining turns on the charm actor. */
  readonly left: number
  readonly ignoreHeroAllies: boolean
  readonly ignoreNextHit: boolean
  /** The damage source is the hero itself. */
  readonly sourceIsHero: boolean
  /** The damage source is a char with `Alignment.ALLY` (not the hero). */
  readonly sourceIsAlly: boolean
}

export interface CharmRecoverResult {
  /** Remaining turns after the hit; `null` detaches the charm. */
  readonly left: number | null
  /** `ignoreNextHit` consumed by this hit. */
  readonly clearIgnoreNextHit: boolean
}

export const CHARM_RECOVER_TURNS = 5

export function charmRecover(input: CharmRecoverInput): CharmRecoverResult {
  if (input.ignoreHeroAllies && !input.sourceIsHero && input.sourceIsAlly) {
    return { left: input.left, clearIgnoreNextHit: false }
  }
  if (input.ignoreNextHit) {
    return { left: input.left, clearIgnoreNextHit: true }
  }
  const left = input.left - CHARM_RECOVER_TURNS
  return { left: left > 0 ? left : null, clearIgnoreNextHit: false }
}