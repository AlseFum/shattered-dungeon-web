/*
 * `WandOfCorruption` resistance, debuff ladder and conversion helpers.
 *
 * Upstream `items/wands/WandOfCorruption.java`: the zap compares a
 * `3 + buffedLvl/3` corrupting power against an enemy resistance derived from
 * its EXP (or type-specific rules), its current HP ratio and the harmful buffs
 * it already carries. Below the threshold the wand applies one debuff from a
 * weighted minor/major table; above it the enemy is converted into a corrupted
 * ally via `AllyBuff.affectAndLoot(..., Corruption.class)`.
 *
 * `AscensionChallenge.AscensionCorruptResist` only differs while an ascent
 * challenge buff is active; this port has no such buff during a normal run, so
 * the default `m.EXP` branch is the only reachable one.
 */
import { MOB_IDS } from './content-ids'
import type { CharState, MobState, Mutable } from './contracts'
import type { Engine } from './engine'

/** `WandOfCorruption.MINOR_DEBUFF_WEAKEN` / `MAJOR_DEBUFF_WEAKEN`. */
const MINOR_WEAKEN = 1 / 4
const MAJOR_WEAKEN = 1 / 2

/** `WandOfCorruption.MINOR_DEBUFFS`; weight 0 means "counts for resistance only". */
export const CORRUPTION_MINOR_DEBUFFS = Object.freeze([
  Object.freeze({ kind: 'weakness' as const, weight: 2, implemented: true }),
  Object.freeze({ kind: 'vulnerable' as const, weight: 2, implemented: true }),
  Object.freeze({ kind: 'cripple' as const, weight: 1, implemented: true }),
  Object.freeze({ kind: 'blindness' as const, weight: 1, implemented: true }),
  Object.freeze({ kind: 'terror' as const, weight: 1, implemented: true }),
  Object.freeze({ kind: 'chill' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'ooze' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'roots' as const, weight: 0, implemented: false }),
  Object.freeze({ kind: 'vertigo' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'drowsy' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'bleeding' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'burning' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'poison' as const, weight: 0, implemented: true }),
])

/** `WandOfCorruption.MAJOR_DEBUFFS` (roots and magical-sleep remain unported). */
export const CORRUPTION_MAJOR_DEBUFFS = Object.freeze([
  Object.freeze({ kind: 'amok' as const, weight: 3, implemented: true }),
  Object.freeze({ kind: 'slow' as const, weight: 2, implemented: true }),
  Object.freeze({ kind: 'hex' as const, weight: 2, implemented: true }),
  Object.freeze({ kind: 'paralysis' as const, weight: 1, implemented: true }),
  Object.freeze({ kind: 'daze' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'dread' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'charm' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'magical-sleep' as const, weight: 0, implemented: false }),
  Object.freeze({ kind: 'soul-mark' as const, weight: 0, implemented: false }),
  Object.freeze({ kind: 'corrosion' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'frost' as const, weight: 0, implemented: true }),
  Object.freeze({ kind: 'doom' as const, weight: 0, implemented: true }),
])

export type CorruptionDebuffKind =
  | typeof CORRUPTION_MINOR_DEBUFFS[number]['kind']
  | typeof CORRUPTION_MAJOR_DEBUFFS[number]['kind']

/** `WandOfCorruption`: `3 + buffedLvl()/3f`. */
export function corruptionPower(level: number): number {
  return 3 + Math.max(0, level) / 3
}

export interface CorruptionResistOptions {
  readonly typeId: string
  readonly depth: number
  /** `Dungeon.scalingDepth()`; only used by the wraith rule. */
  readonly scalingDepth: number
  readonly hp: number
  readonly ht: number
  /** `Mob.EXP`, the default `AscensionCorruptResist` result. */
  readonly experience: number
  /** `buff:...` type ids currently attached to the enemy. */
  readonly buffTypeIds: readonly string[]
}

const STATUE_OR_MIMIC: readonly string[] = [MOB_IDS.mimic, MOB_IDS.statue, 'mob:armored-statue', 'mob:golden-statue']
const PIRANHA_OR_BEE: readonly string[] = [MOB_IDS.piranha, MOB_IDS.bee]

/**
 * `WandOfCorruption.onZap` resistance: type-specific base, then the HP-ratio
 * multiplier `1 + 4*(HP/HT)^2`, then one weakening step per harmful buff.
 */
export function corruptionResist(options: CorruptionResistOptions): number {
  const { typeId, depth, scalingDepth, experience } = options
  let resist: number
  if (STATUE_OR_MIMIC.includes(typeId)) resist = 1 + depth
  else if (PIRANHA_OR_BEE.includes(typeId)) resist = 1 + depth / 2
  // Wraiths sit at full HP, so upstream divides their resist by 5.
  else if (typeId === MOB_IDS.wraith) resist = (1 + scalingDepth / 4) / 5
  else resist = 1 + experience

  const ratio = options.ht > 0 ? options.hp / options.ht : 0
  resist *= 1 + 4 * ratio * ratio

  for (const buffTypeId of options.buffTypeIds) {
    const kind = buffTypeId.replace(/^buff:/, '')
    if (CORRUPTION_MAJOR_DEBUFFS.some(entry => entry.kind === kind)) resist *= 1 - MAJOR_WEAKEN
    else if (CORRUPTION_MINOR_DEBUFFS.some(entry => entry.kind === kind)) resist *= 1 - MINOR_WEAKEN
    // `buff.type == NEGATIVE` catch-all: every other harmful buff the port can
    // attach counts as minor unless it is listed above.
    else if (HARMFUL_EXTRA_BUFFS.has(kind)) resist *= 1 - MINOR_WEAKEN
  }
  return resist
}

/** Harmful buffs outside both tables; upstream weakens these as any NEGATIVE buff. */
const HARMFUL_EXTRA_BUFFS: ReadonlySet<string> = new Set([
  'frost', 'corrosion', 'acid', 'holy', 'weakness', 'vulnerable', 'cripple',
  'blindness', 'terror', 'hex', 'amok', 'sungrass-health', 'sacrificial-marked',
])

/**
 * `WandOfCorruption.debuffEnemy`: `Random.chances` over the table after zeroing
 * entries already present and entries the port cannot attach. Returns null when
 * nothing can be applied, which the caller escalates (minor -> major -> corrupt).
 */
export function pickCorruptionDebuff(
  category: 'minor' | 'major',
  presentTypeIds: readonly string[],
  random: { Float(): number },
  applyable: ReadonlySet<string>,
): string | null {
  const table = category === 'minor' ? CORRUPTION_MINOR_DEBUFFS : CORRUPTION_MAJOR_DEBUFFS
  const entries = table.map(entry => {
    const present = presentTypeIds.includes(`buff:${entry.kind}`)
    const usable = entry.weight > 0 && entry.implemented && applyable.has(entry.kind) && !present
    return { kind: entry.kind, weight: usable ? entry.weight : 0 }
  })
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0)
  if (total <= 0) return null
  let roll = random.Float() * total
  for (const entry of entries) {
    roll -= entry.weight
    if (roll < 0) return entry.kind
  }
  return entries.find(entry => entry.weight > 0)?.kind ?? null
}

/** `Corruption.corruptionHeal`: full HP, negative buffs removed except SoulMark. */
export function corruptionHealImpl(this: Engine, target: Mutable<MobState>): void {
  target.hp = target.ht
  this.detachNegativeBuffs(target)
}

/**
 * `AllyBuff.affectAndLoot((Mob) ch, hero, Corruption.class)` for a live enemy.
 * `corruptDefender` clones a dead mob, so in-place conversion keeps the original
 * actor (and its position) instead of leaving a duplicate behind.
 */
export function corruptInPlaceImpl(this: Engine, target: Mutable<MobState>): void {
  const wasEnemy = target.alignment === 'enemy'
  corruptionHealImpl.call(this, target)
  // `AllyBuff.affectAndLoot` rolls loot while the mob is still an enemy.
  if (wasEnemy) this.rollToDropLoot(target)
  target.alignment = 'ally'
  target.enthralled = true
  target.corrupted = true
  target.summonerId = this.w.hero.id
  target.ai = 'hunting'
  target.target = null
  target.enemySeen = true
  target.alerted = true
  target.time = this.w.scheduler.now
  this.grantAllyLoot(target, wasEnemy)
  this.emit('buff', target, this.w.hero, { action: 'corrupted' }, target.pos, this.w.hero.pos)
}

/** `Char.isImmune(Corruption.class)`: BOSS, MINIBOSS and STATIC enemies. */
export function corruptionImmuneToProperties(properties: readonly string[]): boolean {
  return properties.includes('BOSS') || properties.includes('MINIBOSS') || properties.includes('STATIC')
}

/** `WandOfCorruption.debuffEnemy`'s `6 + buffedLvl()*3` duration. */
export function corruptionDebuffDuration(level: number): number {
  return 6 + Math.max(0, level) * 3
}

/**
 * Harmful buff type ids the wand may roll. `doom` stays out: it has weight 0 and
 * upstream only applies it through `corruptEnemy`'s immunity fallback.
 */
export const CORRUPTION_APPLYABLE: ReadonlySet<string> = new Set([
  'weakness', 'vulnerable', 'cripple', 'blindness', 'terror', 'amok', 'hex', 'slow', 'paralysis',
])

/** `WandOfCorruption.debuffEnemy`, including its minor -> major escalation. */
export function applyCorruptionDebuffImpl(
  this: Engine,
  target: Mutable<MobState>,
  level: number,
  category: 'minor' | 'major',
): boolean {
  const present = this.w.actors.filter(actor => target.buffIds.includes(actor.id)).map(actor => actor.typeId)
  const kind = pickCorruptionDebuff(category, present, { Float: () => this.random.Float() }, CORRUPTION_APPLYABLE)
  if (kind === null) return false
  const left = corruptionDebuffDuration(level)
  if (kind === 'terror') this.attachTerror(target)
  else this.addBuff(target, kind as 'weakness' | 'vulnerable' | 'cripple' | 'blindness' | 'amok' | 'hex' | 'slow' | 'paralysis', left)
  this.emit('buff', this.w.hero, target, { action: 'corruption-debuff', debuff: kind, duration: left }, this.w.hero.pos, target.pos)
  return true
}

/**
 * Full `WandOfCorruption.onZap` resolution for one enemy: compare corrupting
 * power against resistance, then corrupt, weaken or escalate the debuff tier.
 */
export function corruptionZapImpl(this: Engine, target: Mutable<MobState>, level: number): void {
  const definition = this.dep.definitions.get(target.typeId) as
    | { readonly properties?: readonly string[]; readonly experience?: number }
    | undefined
  const properties = definition?.properties ?? []
  const depth = this.map().depth
  const buffTypeIds = this.w.actors.filter(actor => target.buffIds.includes(actor.id)).map(actor => actor.typeId)
  const resist = corruptionResist({
    typeId: target.typeId,
    depth,
    // `Dungeon.scalingDepth()` equals `Dungeon.depth` outside the ascent.
    scalingDepth: depth,
    hp: target.hp,
    ht: target.ht,
    experience: definition?.experience ?? 0,
    buffTypeIds,
  })
  const immune = corruptionImmuneToProperties(properties)
  // `cannot re-corrupt or doom an enemy, so give them a major debuff instead`
  const doomed = this.hasBuff(target, 'buff:doom')
  const power = target.corrupted || doomed ? resist - 0.001 : corruptionPower(level)
  const hit = (): void => {
    // `corruptEnemy`: already corrupted or doomed enemies only log and return.
    // The port has no `already_corrupted` string key, so this stays silent.
    if (target.corrupted || doomed) return
    if (immune) {
      // `corruptEnemy`'s immunity fallback: `Buff.affect(enemy, Doom.class)`.
      this.attachDoom(target)
      return
    }
    corruptInPlaceImpl.call(this, target)
  }
  if (power > resist) {
    hit()
    return
  }
  const debuffChance = power / resist
  const category = this.random.Float() < debuffChance ? 'major' : 'minor'
  if (applyCorruptionDebuffImpl.call(this, target, level, category)) return
  // `if no debuff can be applied (all are present), then go up one tier`
  if (category === 'minor' && applyCorruptionDebuffImpl.call(this, target, level, 'major')) return
  hit()
}
/**
 * `WandOfCorruption.onHit` (Battlemage staff proc): `(level+1)/(level+6)` scaled
 * by Empowered Strike, with `powerMulti = max(1, chance)` stretching the Amok.
 */
export function corruptionStaffAmok(level: number, procMultiplier: number): { readonly chance: number; readonly duration: number } {
  const chance = Math.max(0, (Math.max(0, level) + 1) / (Math.max(0, level) + 6)) * procMultiplier
  return { chance, duration: Math.round((4 + Math.max(0, level) * 2) * Math.max(1, chance)) }
}

/** `MagesStaff.proc` -> `WandOfCorruption.onHit`: prolong Amok on the defender. */
export function corruptionStaffOnHitImpl(this: Engine, level: number, defender: Mutable<CharState>, procMultiplier: number): void {
  const proc = corruptionStaffAmok(level, procMultiplier)
  if (this.random.Float() >= proc.chance) return
  this.addBuff(defender, 'amok', proc.duration)
  this.emit('buff', this.w.hero, defender, { action: 'staff-amok', duration: proc.duration }, this.w.hero.pos, defender.pos)
}
