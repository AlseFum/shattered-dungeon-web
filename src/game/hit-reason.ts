/**
 * `FloatingText.getHitReasonIcon` / `getMissReasonIcon`
 * (`FloatingText.java:313-520`): which modifier decided a melee outcome.
 *
 * Upstream reports a `text_icons.png` index; the engine only reports a stable
 * reason id and the renderer owns the index table. Upstream also "unwinds" the
 * modifiers from the two final rolls: it sorts the reasons by how far they moved
 * the odds, divides the roll they applied to, and returns the first reason that
 * flips the comparison. Our engine folds Bless/Hex/Daze/champion/FerretTuft
 * into the stats (same draw count, same distribution), so the engine passes the
 * modifiers it actually applied and this module runs the identical unwind.
 *
 * Only reasons whose upstream class we have ported are offered as candidates.
 * `combat-reason-sources.ts` builds weapon `accuracyFactor`, the armour
 * `testingNoArmDefSkill` ratio (`HIT_ARM`/`MISS_ARM`/`MISS_RUN`), rings /
 * SwordDance / DefensiveStance / PreciseAssault / LiquidAgil / hero-paralysis.
 * Remaining gaps: the missile `HIT_MOMEN` branch (the throw path emits no
 * `hitReason`), Wayward's `/5`, flail/crossbow infinite factors and the
 * non-duelist persistent precise-assault bonus.
 */
import { CHAR_INFINITE_ACCURACY } from './engine-constants'

/** `FloatingText.HIT_*`; renderer maps these to icon indices 36-47. */
export type HitReasonId =
  | 'weapon' | 'armor' | 'bless' | 'hex' | 'daze' | 'accuracy' | 'evasion'
  | 'liquid-agility' | 'sword-dance' | 'surprise' | 'precise-assault' | 'momentum'

/** `FloatingText.MISS_*`; renderer maps these to icon indices 72-82. */
export type MissReasonId =
  | 'weapon' | 'armor' | 'bless' | 'hex' | 'daze' | 'accuracy' | 'evasion'
  | 'liquid-agility' | 'defense' | 'tuft' | 'run'

export interface ReasonCandidate<Id extends string> {
  readonly reason: Id
  /** The factor the engine applied; `>1` boosts accuracy or evasion up. */
  readonly multiplier: number
}

export type HitReasonCandidate = ReasonCandidate<HitReasonId>
export type MissReasonCandidate = ReasonCandidate<MissReasonId>

export interface RollFacts {
  /** Final `acuRoll`; `CHAR_INFINITE_ACCURACY` when the hit short-circuited. */
  readonly accuracyRoll: number
  /** Final `defRoll`; `CHAR_INFINITE_ACCURACY` when evasion short-circuited. */
  readonly evasionRoll: number
}

export interface HitReasonFacts extends RollFacts {
  /** `defender.buff(GuidingLight.Illuminated.class) != null` */
  readonly illuminated: boolean
  /** `attacker.invisible > 0` */
  readonly attackerInvisible: boolean
  /** `defender instanceof Mob && ((Mob) defender).surprisedBy(attacker)` */
  readonly surprised: boolean
  /**
   * `defender instanceof Mob && defender.paralysed > 0`: an unconditional
   * `HIT_SUPR` before the sort loop. A paralysed hero instead halves its evasion
   * (`Hero.defenseSkill`), which we model, so it is a 0.5 candidate instead.
   */
  readonly defenderParalysed: boolean
  /** `accRoll == INFINITE_ACCURACY && attacker.buff(PreciseAssaultTracker)`, 3 points. */
  readonly preciseAssaultInfinite?: boolean
  /** `accRoll == INFINITE_ACCURACY && attacker.buff(LiquidAgilACCTracker)`, 2 points. */
  readonly liquidAgilityInfinite?: boolean
  /** `arm != null && arm.hasGlyph(Stone.class, defender)` */
  readonly stoneGlyphArmor: boolean
}

/**
 * Upstream tie-break for equal strengths: `Collections.sort` is stable, so the
 * `HashMap<Integer, Float>` iteration order decides. The hit keys 36-47 occupy
 * distinct buckets of the default 16-bucket table (12 entries never resize),
 * so they iterate ascending. The miss keys 72-82 wrap: bucket `key & 15`, i.e.
 * 80/81/82 come first (buckets 0-2) and then 72-79.
 */
const HIT_RANK: Readonly<Record<HitReasonId, number>> = {
  weapon: 36, armor: 37, bless: 38, hex: 39, daze: 40, accuracy: 41,
  evasion: 42, 'liquid-agility': 43, 'sword-dance': 44, surprise: 45,
  'precise-assault': 46, momentum: 47,
}

const MISS_RANK: Readonly<Record<MissReasonId, number>> = {
  defense: 0, tuft: 1, run: 2, weapon: 3, armor: 4, bless: 5, hex: 6,
  daze: 7, accuracy: 8, evasion: 9, 'liquid-agility': 10,
}

/** `Collections.sort` on `max(m, 1/m)` descending, stable, tie-broken by rank. */
function sortByStrength<Id extends string>(candidates: readonly ReasonCandidate<Id>[], rank: Readonly<Record<string, number>>): ReasonCandidate<Id>[] {
  const strength = (value: number): number => (value >= 1 ? value : 1 / value)
  return [...candidates].sort((a, b) => {
    const diff = strength(b.multiplier) - strength(a.multiplier)
    if (diff !== 0) return diff
    return (rank[a.reason] ?? 0) - (rank[b.reason] ?? 0)
  })
}

/** `FloatingText.getHitReasonIcon`; undefined is upstream's `-1` (no icon). */
export function hitReasonFor(facts: HitReasonFacts, candidates: readonly ReasonCandidate<HitReasonId>[] = []): HitReasonId | undefined {
  const zeroEvasion = facts.evasionRoll === 0
  // Guaranteed interactions, in upstream order.
  if (zeroEvasion && facts.illuminated) return 'bless'
  if (facts.accuracyRoll === CHAR_INFINITE_ACCURACY && facts.attackerInvisible) return 'surprise'
  if (zeroEvasion && facts.surprised) return 'surprise'
  if (facts.accuracyRoll === CHAR_INFINITE_ACCURACY && facts.preciseAssaultInfinite) return 'precise-assault'
  if (facts.accuracyRoll === CHAR_INFINITE_ACCURACY && facts.liquidAgilityInfinite) return 'liquid-agility'
  // `defRoll == 0 && arm.hasGlyph(Stone)` is the last guaranteed check upstream.
  if (zeroEvasion && facts.stoneGlyphArmor) return 'armor'
  // `defender.paralysed > 0` returns HIT_SUPR for mobs before the sort loop.
  if (facts.defenderParalysed) return 'surprise'

  let accuracy = facts.accuracyRoll
  let evasion = facts.evasionRoll
  for (const candidate of sortByStrength(candidates, HIT_RANK)) {
    if (candidate.multiplier >= 1) accuracy /= candidate.multiplier
    else evasion /= candidate.multiplier
    if (accuracy < evasion) return candidate.reason
  }
  return undefined
}

export interface MissReasonFacts extends RollFacts {
  /** `defRoll == INFINITE_EVASION && defender.buff(LiquidAgilEVATracker)`, 2 points. */
  readonly liquidAgilityInfinite?: boolean
}

/** `FloatingText.getMissReasonIcon`; undefined is upstream's `-1` (no icon). */
export function missReasonFor(facts: MissReasonFacts, candidates: readonly ReasonCandidate<MissReasonId>[] = []): MissReasonId | undefined {
  if (facts.evasionRoll === CHAR_INFINITE_ACCURACY && facts.liquidAgilityInfinite) return 'liquid-agility'
  let accuracy = facts.accuracyRoll
  let evasion = facts.evasionRoll
  for (const candidate of sortByStrength(candidates, MISS_RANK)) {
    if (candidate.multiplier >= 1) evasion /= candidate.multiplier
    else accuracy /= candidate.multiplier
    if (evasion < accuracy) return candidate.reason
  }
  return undefined
}