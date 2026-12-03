/*
 * Shattered Dungeon Web — UnstableSpellbook and DriedRose artifact models.
 *
 * Derived from the pinned upstream commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/artifacts/
 *     UnstableSpellbook.java
 *     DriedRose.java (including its nested GhostHero and WndGhostHero)
 *     Artifact.java (charge/partialCharge/chargeCap/upgrade)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *     (Category.SCROLL classes/defaultProbs/defaultProbs2/defaultProbsTotal)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/scrolls/Scroll.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/npcs/Ghost.java
 *     (Ghost.Quest.completed)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/npcs/DirectableAlly.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/Wraith.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/rings/RingOfEnergy.java
 *
 * This module is pure math/state plus the generator-deck roll. It never reads or
 * mutates engine state, allocates ids or owns RNG: callers pass the engine's
 * `GameRandom` and perform every world mutation themselves. Java `int`/`float`
 * semantics are mirrored explicitly (`Math.trunc`, `Math.fround`) because the
 * upstream charge/heal accumulators are Java floats.
 *
 * Explicit gaps (mirrored in content-items.ts `unavailable`):
 *  - UnstableSpellbook's "empowered/exotic" WndOptions prompt. The stored-scroll
 *    deck (`scrolls`) is now modelled, so READ reports when upstream would
 *    prompt, but the Web port always performs the base (non-exotic) scroll read
 *    that upstream offers as the first window option.
 *  - `setupScrolls()` runs at first tick/use rather than in the constructor (the
 *    port's item factory is pure and must not draw RNG).
 *  - Catalog/Statistics/Badges bookkeeping, sound and particle effects.
 *  - Artifact.artifactProc (Priest GuidingLight, Searing Light, Sunray) on the
 *    spellbook's AOE scrolls.
 *  - DriedRose.Petal `Catalog.setSeen`/`Statistics.itemTypesDiscovered`
 *    bookkeeping: the drop, pickup, rose leveling, DEWDROP pickup sound and
 *    ghost HT/HP follow upstream (`DriedRose.Petal`, `DriedRose.upgrade`).
 *  - GhostHero enchantment/glyph procs, armor glyph effects, and the
 *    CorrosiveGas/Burning/ScrollOfRetribution/PsionicBlast/AllyBuff immunities.
 *  - Wraith.spawnAt's TormentedSpirit exotic roll and level-4 stat scaling
 *    (content-mobs.ts already records the base-only wraith stats as a gap).
 */
import { ITEM_IDS, MOB_IDS } from './content-ids'
import { GENERATOR_CATEGORIES } from './item-generator'
import {
  armorAugmentEvasion, armorDrRange, armorStrengthRequirement, itemDefinition,
  weaponDamage, weaponEffectiveLevel, weaponStrengthRequirement,
} from './content'
import type { ContentId, ItemState } from './contracts'

const f32 = (value: number): number => Math.fround(value)

/* -------------------------------------------------------------------------- */
/* Content ids and action names                                               */
/* -------------------------------------------------------------------------- */

export const UNSTABLE_SPELLBOOK_TYPE_ID = ITEM_IDS.unstableSpellbook
export const DRIED_ROSE_TYPE_ID = ITEM_IDS.driedRose
export const ROSE_GHOST_TYPE_ID = MOB_IDS.roseGhost

/** `UnstableSpellbook.AC_READ`. */
export const SPELLBOOK_READ_ACTION = 'read'
/** `UnstableSpellbook.AC_ADD`. */
export const SPELLBOOK_ADD_ACTION = 'add'
/** Request id prefix for the `AC_ADD` item selector. */
export const SPELLBOOK_ADD_REQUEST_PREFIX = 'spellbook-add:'
/** `DriedRose.AC_SUMMON` / `AC_DIRECT` / `AC_OUTFIT`. */
export const ROSE_SUMMON_ACTION = 'summon'
export const ROSE_DIRECT_ACTION = 'direct'
export const ROSE_OUTFIT_ACTION = 'outfit'

/** `UnstableSpellbook.levelCap` / `DriedRose.levelCap`. */
export const ARTIFACT_LEVEL_CAP = 10
/** `UnstableSpellbook` level-10 cap: (int)(10*0.6f)+2. */
export const SPELLBOOK_CHARGE_CAP_MAX = 8
/** `DriedRose.chargeCap = 100`. */
export const ROSE_CHARGE_CAP = 100

/* -------------------------------------------------------------------------- */
/* Upstream message keys                                                      */
/* -------------------------------------------------------------------------- */

export const SPELLBOOK_MESSAGE_KEYS = {
  noCharge: 'items.artifacts.unstablespellbook.no_charge',
  cursed: 'items.artifacts.unstablespellbook.cursed',
  blinded: 'items.artifacts.unstablespellbook.blinded',
  needToEquip: 'items.artifacts.artifact.need_to_equip',
  prompt: 'items.artifacts.unstablespellbook.prompt',
  infuseScroll: 'items.artifacts.unstablespellbook.infuse_scroll',
  unableScroll: 'items.artifacts.unstablespellbook.unable_scroll',
  unknownScroll: 'items.artifacts.unstablespellbook.unknown_scroll',
} as const

export const ROSE_MESSAGE_KEYS = {
  spawned: 'items.artifacts.driedrose.spawned',
  noCharge: 'items.artifacts.driedrose.no_charge',
  cursed: 'items.artifacts.driedrose.cursed',
  noSpace: 'items.artifacts.driedrose.no_space',
  charged: 'items.artifacts.driedrose.charged',
  needToEquip: 'items.artifacts.artifact.need_to_equip',
} as const

/** `DriedRose.Petal` message keys (nested class -> `$` in the resource path). */
export const ROSE_PETAL_MESSAGE_KEYS = {
  name: 'items.artifacts.driedrose$petal.name',
  description: 'items.artifacts.driedrose$petal.desc',
  noRose: 'items.artifacts.driedrose$petal.no_rose',
  noRoom: 'items.artifacts.driedrose$petal.no_room',
  maxLevel: 'items.artifacts.driedrose$petal.maxlevel',
  levelUp: 'items.artifacts.driedrose$petal.levelup',
} as const

/** `WndGhostHero` warning keys (nested class -> `$` in the resource path). */
export const ROSE_OUTFIT_MESSAGE_KEYS = {
  cantUnique: 'items.artifacts.driedrose$wndghosthero.cant_unique',
  cantCursed: 'items.artifacts.driedrose$wndghosthero.cant_cursed',
  cantStrengthUnknown: 'items.artifacts.driedrose$wndghosthero.cant_strength_unknown',
  cantStrength: 'items.artifacts.driedrose$wndghosthero.cant_strength',
} as const

/** `GhostHero` yell keys, without the numeric suffix. */
export const ROSE_GHOST_MESSAGE_KEYS = {
  hello: 'items.artifacts.driedrose$ghosthero.hello',
  directedPosition: 'items.artifacts.driedrose$ghosthero.directed_position',
  directedFollow: 'items.artifacts.driedrose$ghosthero.directed_follow',
  directedAttack: 'items.artifacts.driedrose$ghosthero.directed_attack',
  defeatedByBoss: 'items.artifacts.driedrose$ghosthero.defeated_by_boss',
  defeatedByEnemy: 'items.artifacts.driedrose$ghosthero.defeated_by_enemy',
  dialogueSewers: 'items.artifacts.driedrose$ghosthero.dialogue_sewers',
  dialoguePrison: 'items.artifacts.driedrose$ghosthero.dialogue_prison',
  dialogueCaves: 'items.artifacts.driedrose$ghosthero.dialogue_caves',
  dialogueCity: 'items.artifacts.driedrose$ghosthero.dialogue_city',
  dialogueHalls: 'items.artifacts.driedrose$ghosthero.dialogue_halls',
  dialogueAscension: 'items.artifacts.driedrose$ghosthero.dialogue_ascension',
  seenGoo: 'items.artifacts.driedrose$ghosthero.seen_goo',
  seenTengu: 'items.artifacts.driedrose$ghosthero.seen_tengu',
  seenDm300: 'items.artifacts.driedrose$ghosthero.seen_dm300',
  seenKing: 'items.artifacts.driedrose$ghosthero.seen_king',
  seenYog: 'items.artifacts.driedrose$ghosthero.seen_yog',
} as const

/* -------------------------------------------------------------------------- */
/* Unstable Spellbook                                                         */
/* -------------------------------------------------------------------------- */

/** `(int)(level()*0.6f)+2`; used for both the initial charge and the cap. */
export function spellbookChargeCap(level: number): number {
  return Math.trunc(f32(Math.trunc(level) * f32(0.6))) + 2
}

/** A random source with the two `Random` calls this module needs. */
export interface SpellbookRandom {
  chances(weights: readonly number[]): number
  Int(max: number): number
}

export interface SpellbookScrollRoll {
  readonly upstreamClass: string
  readonly contentId: ContentId
}

/** `Generator.Category.SCROLL.classes` order, for save/debug comparisons. */
export const SPELLBOOK_SCROLL_CLASSES: readonly string[] = Object.freeze(
  (GENERATOR_CATEGORIES.SCROLL.classes ?? []).map(entry => entry.upstreamClass),
)

/** `ScrollOfIdentify`/`RemoveCurse`/`MagicMapping`: rolled at half frequency. */
const HALF_FREQUENCY_SCROLLS: ReadonlySet<string> = new Set([
  'ScrollOfIdentify', 'ScrollOfRemoveCurse', 'ScrollOfMagicMapping',
])
/** `setupScrolls()` removes transmutation from the stored deck. */
export const SPELLBOOK_EXCLUDED_SCROLL = 'ScrollOfTransmutation'

/**
 * `UnstableSpellbook.doReadEffect`:
 *
 *   do { scroll = Generator.randomUsingDefaults(Category.SCROLL); }
 *   while (scroll == null
 *       || ((identify || removeCurse || magicMapping) && Random.Int(2) == 0)
 *       || scroll instanceof ScrollOfTransmutation);
 *
 * `randomUsingDefaults(SCROLL)` draws exactly one `Random.chances(defaultProbsTotal)`
 * and instantiates that class (`Scroll.random()` returns `this`, so it adds no
 * draws). The loop's `Int(2)` is drawn only for the three half-frequency scrolls.
 * ScrollOfUpgrade has weight 0 in the total deck and can never be rolled.
 */
export function spellbookRollScroll(random: SpellbookRandom): SpellbookScrollRoll {
  const category = GENERATOR_CATEGORIES.SCROLL
  const probs = category.defaultProbsTotal
  if (probs === null) throw new Error('Generator SCROLL category has no defaultProbsTotal')
  for (let attempt = 0; attempt < 1000; attempt++) {
    const index = random.chances(probs)
    if (index < 0) throw new Error('Generator SCROLL total deck is empty')
    const entry = category.classes[index]
    if (!entry) throw new Error(`Generator SCROLL total deck returned index ${index}`)
    // `scroll == null`: a class with no registered content id cannot be cast.
    if (entry.contentId === null) continue
    if (HALF_FREQUENCY_SCROLLS.has(entry.upstreamClass) && random.Int(2) === 0) continue
    if (entry.upstreamClass === SPELLBOOK_EXCLUDED_SCROLL) continue
    return Object.freeze({ upstreamClass: entry.upstreamClass, contentId: entry.contentId })
  }
  throw new Error('Generator SCROLL deck produced no castable scroll')
}

/**
 * `setupScrolls()`: draw scroll classes without replacement from
 * `defaultProbsTotal` (zeroing each drawn weight) until `Random.chances`
 * returns -1, then drop transmutation. The deck is stored as content ids so
 * `onSelect` can compare `item.typeId` against an entry.
 */
export function spellbookSetupScrolls(random: SpellbookRandom): ContentId[] {
  const category = GENERATOR_CATEGORIES.SCROLL
  const probs = category.defaultProbsTotal
  if (probs === null) throw new Error('Generator SCROLL category has no defaultProbsTotal')
  const weights = probs.slice()
  const deck: ContentId[] = []
  for (let index = random.chances(weights); index !== -1; index = random.chances(weights)) {
    const entry = category.classes[index]
    if (!entry) throw new Error(`Generator SCROLL total deck returned index ${index}`)
    weights[index] = 0
    if (entry.upstreamClass === SPELLBOOK_EXCLUDED_SCROLL) continue
    if (entry.contentId === null) throw new Error(`Generator SCROLL class ${entry.upstreamClass} has no content id`)
    deck.push(entry.contentId)
  }
  return deck
}

/**
 * `upgrade()` / `resetForTrinity()` deck size: `levelCap-1-level()` using the
 * pre-upgrade level. Level 0 keeps 9 scrolls, level 9 keeps none.
 */
export function spellbookDeckLimit(level: number): number {
  return Math.max(0, ARTIFACT_LEVEL_CAP - 1 - Math.trunc(level))
}

/**
 * `while (scrolls.size() > levelCap-1-level()) scrolls.remove(0)` — the trim
 * drops from the front, so the highest-priority tail of the deck survives.
 */
export function spellbookTrimDeck(deck: readonly ContentId[], level: number): ContentId[] {
  const limit = spellbookDeckLimit(level)
  return deck.length > limit ? deck.slice(deck.length - limit) : deck.slice()
}

/** `itemSelector.itemSelectable`: carried, identified and somewhere in the deck. */
export function spellbookScrollSelectable(deck: readonly ContentId[], item: { readonly typeId: ContentId; readonly identified: boolean }): boolean {
  return item.identified && deck.includes(item.typeId)
}

/**
 * `itemSelector.onSelect`: only the first two deck entries (`i <= 1`) can be
 * infused; a scroll further down the deck, or one that was never added, gives
 * `unable_scroll` and spends nothing.
 */
export type SpellbookAddVerdict = 'ok' | 'unable' | 'unknown'

export function spellbookAddSlot(deck: readonly ContentId[], typeId: ContentId): number {
  return deck.slice(0, 2).indexOf(typeId)
}

export function spellbookAddVerdict(deck: readonly ContentId[], item: { readonly typeId: ContentId; readonly identified: boolean }): SpellbookAddVerdict {
  if (!item.identified) return 'unknown'
  if (deck.indexOf(item.typeId) < 0) return 'unable'
  return spellbookAddSlot(deck, item.typeId) >= 0 ? 'ok' : 'unable'
}

/**
 * `bookRecharge.act`: gain = 1 / (120 - (chargeCap - charge)*5) * multiplier.
 * Returns the float gain; the caller owns the partialCharge accumulator.
 */
export function spellbookRechargeGain(charge: number, chargeCap: number, chargeMultiplier: number): number {
  const denominator = f32(120 - Math.trunc((chargeCap - charge) * 5))
  return f32(f32(1 / denominator) * f32(chargeMultiplier))
}

/**
 * `UnstableSpellbook.charge(Hero, amount)` (ArtifactRecharge / SpiritForm).
 * `partialCharge += 0.1f*amount` then one charge per whole unit, capped.
 */
export function spellbookChargeFromAmount(charge: number, partialCharge: number, chargeCap: number, amount: number): { charge: number; partialCharge: number } {
  let nextCharge = Math.trunc(charge)
  let partial = f32(partialCharge + f32(f32(0.1) * f32(amount)))
  while (partial >= 1 && nextCharge < chargeCap) {
    partial = f32(partial - 1)
    nextCharge++
  }
  if (nextCharge >= chargeCap) partial = 0
  return { charge: nextCharge, partialCharge: partial }
}

/* -------------------------------------------------------------------------- */
/* Dried Rose                                                                 */
/* -------------------------------------------------------------------------- */

/** `DriedRose.ghostStrength() = 13 + level()/2` (Java integer division). */
export function roseGhostStrength(level: number): number {
  return 13 + Math.trunc(Math.trunc(level) / 2)
}

/** `GhostHero.updateRose(): HT = 40 + 10*rose.level()`. */
export function roseGhostMaxHp(level: number): number {
  return 40 + 10 * Math.trunc(level)
}

/* ---------------------------------- petals ---------------------------------- */

/** `Quest.Quest` codec subset that `Ghost.Quest.completed()` reads. */
export interface RoseQuestRecord {
  readonly spawned?: unknown
  readonly processed?: unknown
  readonly weapon?: unknown
  readonly armor?: unknown
}

/**
 * `Ghost.Quest.completed() = processed() && weapon == null && armor == null`,
 * with `processed() = spawned && processed`. Upstream persists both held items
 * as `null` once they are handed out, so a missing field is not completion.
 */
export function roseQuestRecordCompleted(quest: RoseQuestRecord | null | undefined): boolean {
  return !!quest && quest.spawned === true && quest.processed === true && quest.weapon === null && quest.armor === null
}

/**
 * `RegularLevel.createItems` petal gate: the hero must carry the rose, the rose
 * must be identified and uncursed, and `Ghost.Quest.completed()` must be true.
 */
export function roseDropsPetals(input: {
  readonly hasRose: boolean
  readonly identified: boolean
  readonly cursed: boolean
  readonly questCompleted: boolean
}): boolean {
  return input.hasRose && input.identified && !input.cursed && input.questCompleted
}

/**
 * `int petalsNeeded = (int)Math.ceil((float)((depth/2) - rose.droppedPetals)/3)`.
 * `depth/2` and the subtraction are Java ints, the division and ceil are float.
 */
export function rosePetalsNeeded(depth: number, droppedPetals: number): number {
  const halves = Math.trunc(Math.trunc(depth) / 2)
  return Math.ceil(f32(f32(halves - Math.trunc(droppedPetals)) / 3))
}

/** `if (rose.droppedPetals < 11)` inside the createItems drop loop. */
export const ROSE_PETAL_DROP_LIMIT = 11

/**
 * Petals actually placed on this floor: `petalsNeeded` iterations, each skipped
 * once the rose has already dropped `ROSE_PETAL_DROP_LIMIT` petals.
 */
export function rosePetalDropCount(depth: number, droppedPetals: number): number {
  let dropped = Math.trunc(droppedPetals)
  const needed = rosePetalsNeeded(depth, dropped)
  let placed = 0
  for (let i = 1; i <= needed && dropped < ROSE_PETAL_DROP_LIMIT; i++) {
    placed++
    dropped++
  }
  return placed
}

/** `Petal.doPickUp` outcome: refuse, level the rose, or report no room. */
export type RosePetalVerdict = 'no_rose' | 'no_room' | 'level_up'

export function rosePetalVerdict(input: {
  readonly hasRose: boolean
  readonly level: number
  readonly levelCap: number
}): RosePetalVerdict {
  if (!input.hasRose) return 'no_rose'
  return Math.trunc(input.level) >= Math.trunc(input.levelCap) ? 'no_room' : 'level_up'
}

/**
 * `DriedRose.upgrade()` bookkeeping before `super.upgrade()`:
 * `droppedPetals = Math.max(level(), droppedPetals)`.
 */
export function roseDroppedPetalsOnUpgrade(level: number, droppedPetals: number): number {
  return Math.max(Math.trunc(level), Math.trunc(droppedPetals))
}

/** `ghost.HP = Math.min(ghost.HP+8, ghost.HT)` with the pre-upgrade HT. */
export function roseGhostHpOnUpgrade(ghostHp: number, ghostHt: number): number {
  return Math.min(Math.trunc(ghostHp) + 8, Math.trunc(ghostHt))
}

/** `Rose.roseRecharge.act` charge branch: `partialCharge += 1/5f * multiplier`. */
export function roseRechargeGain(chargeMultiplier: number): number {
  return f32(f32(1 / 5) * f32(chargeMultiplier))
}

/** `Rose.RoseRecharge.act` heal branch: `partialCharge += (ghost.HT / 500f) * multiplier`. */
export function roseHealGain(ghostHt: number, chargeMultiplier: number): number {
  return f32(f32(ghostHt / 500) * f32(chargeMultiplier))
}

export interface RoseRechargeTickInput {
  readonly charge: number
  readonly partialCharge: number
  /** True when the rose's active (cursed/immune/regeneration) gates allow charging. */
  readonly canCharge: boolean
  readonly chargeMultiplier: number
}

/**
 * `roseRecharge.act` non-ghost branch. Upstream's `while (partialCharge > 1)`
 * is strict, so a partial of exactly 1.0 survives to the next turn.
 */
export function roseRechargeTick(input: RoseRechargeTickInput): { charge: number; partialCharge: number; full: boolean } {
  let charge = Math.trunc(input.charge)
  let partial = input.partialCharge
  let full = false
  if (input.canCharge && charge < ROSE_CHARGE_CAP) {
    partial = f32(partial + roseRechargeGain(input.chargeMultiplier))
    while (partial > 1) {
      partial = f32(partial - 1)
      charge++
      if (charge >= ROSE_CHARGE_CAP) {
        charge = ROSE_CHARGE_CAP
        partial = 0
        full = true
        break
      }
    }
  }
  return { charge, partialCharge: partial, full }
}

export interface RoseHealTickInput {
  readonly ghostHp: number
  readonly ghostHt: number
  readonly partialCharge: number
  /** True when the rose heals the ghost (`!cursed && !MagicImmune && Regeneration.regenOn()`). */
  readonly canHeal: boolean
  readonly chargeMultiplier: number
}

/**
 * `roseRecharge.act` ghost-heals branch: the ghost heals HT/500 per turn and
 * the rose never gains charge while the ghost lives.
 */
export function roseHealTick(input: RoseHealTickInput): { ghostHp: number; partialCharge: number } {
  let hp = Math.trunc(input.ghostHp)
  let partial = input.partialCharge
  if (input.canHeal && hp < input.ghostHt) {
    partial = f32(partial + roseHealGain(input.ghostHt, input.chargeMultiplier))
    while (partial > 1) {
      partial = f32(partial - 1)
      hp++
      if (hp >= input.ghostHt) {
        hp = input.ghostHt
        partial = 0
        break
      }
    }
  } else {
    partial = 0
  }
  return { ghostHp: hp, partialCharge: partial }
}

/**
 * `DriedRose.charge(Hero, amount)` while the ghost is alive:
 * `heal = Math.round((1 + level/3f)*amount)`, clamped to HT.
 */
export function roseHealFromAmount(level: number, amount: number): number {
  return Math.round(f32(f32(1 + f32(Math.trunc(level) / 3)) * f32(amount)))
}

/** `DriedRose.charge(Hero, amount)` while the ghost is gone: 4*amount partial charge. */
export function roseChargeFromAmount(charge: number, partialCharge: number, amount: number): { charge: number; partialCharge: number } {
  let nextCharge = Math.trunc(charge)
  let partial = f32(partialCharge + f32(4 * f32(amount)))
  while (partial >= 1 && nextCharge < ROSE_CHARGE_CAP) {
    partial = f32(partial - 1)
    nextCharge++
  }
  if (nextCharge >= ROSE_CHARGE_CAP) partial = 0
  return { charge: nextCharge, partialCharge: partial }
}

/** `DriedRose.actions` SUMMON gate: equipped, full charge, uncursed, no ghost, no MagicImmune. */
export function roseCanSummon(input: {
  readonly questCompleted: boolean
  readonly equipped: boolean
  readonly charge: number
  readonly cursed: boolean
  readonly magicImmune: boolean
  readonly ghostAlive: boolean
}): boolean {
  return input.questCompleted && input.equipped && !input.cursed && !input.magicImmune
    && Math.trunc(input.charge) === ROSE_CHARGE_CAP && !input.ghostAlive
}

/** `DriedRose.actions` OUTFIT gate: identified, uncursed, not in a VaultLevel. */
export function roseCanOutfit(input: { readonly identified: boolean; readonly cursed: boolean; readonly vaultLevel: boolean }): boolean {
  return input.identified && !input.cursed && !input.vaultLevel
}

/* ------------------------------ Ghost combat ------------------------------ */

export interface RoseGhostCombatInput {
  readonly heroLevel: number
  readonly roseLevel: number
  readonly weapon: ItemState | null
  readonly armor: ItemState | null
}

export interface RoseGhostCombat {
  readonly strength: number
  /** `GhostHero.attackSkill`: trunc((hero.lvl+9) * weapon.accuracyFactor). */
  readonly accuracy: number
  readonly damageMin: number
  readonly damageMax: number
  /** `excessStr = rose.ghostStrength()-weapon.STRReq()` when positive. */
  readonly excessStrength: number
  /** `GhostHero.attackDelay`: 1 * weapon.delayFactor in this port. */
  readonly attackDelay: number
  readonly reach: number
  /** `super.defenseSkill`: hero.lvl+4; GhostHero multiplies by armor evasionFactor. */
  readonly evasion: number
  /** `Armor.Augment.evasionFactor` bonus, added by GhostHero only when defense != 0. */
  readonly evasionAugment: number
  /** `GhostHero.drRoll`: armor DR roll, then the weapon defenseFactor roll. */
  readonly armorRolls: readonly { readonly min: number; readonly max: number }[]
}

interface MeleeWeaponStats {
  readonly accuracyFactor: number
  readonly delayFactor: number
  readonly reach: number
  readonly defenseFactor?: number
}

/** A melee weapon definition, or null for an unarmed/non-melee item. */
function meleeWeapon(item: ItemState | null): MeleeWeaponStats | null {
  if (!item) return null
  const definition = itemDefinition(item.typeId)
  return definition.weapon?.weaponClass === 'melee' ? definition.weapon : null
}

/**
 * The stats `GhostHero` derives from the rose (and its optional equipment).
 * Enchantment/glyph procs are not applied: content-items.ts records them as gaps.
 */
export function roseGhostCombat(input: RoseGhostCombatInput): RoseGhostCombat {
  const strength = roseGhostStrength(input.roseLevel)
  const weapon = meleeWeapon(input.weapon)
  const accuracy = Math.trunc(f32((Math.trunc(input.heroLevel) + 9) * f32(weapon?.accuracyFactor ?? 1)))
  let damageMin = 1
  let damageMax = Math.max(1, strength - 8)
  let excessStrength = 0
  if (input.weapon && weapon) {
    const damage = weaponDamage(input.weapon.typeId, weaponEffectiveLevel(input.weapon))
    damageMin = damage.min
    damageMax = damage.max
    excessStrength = Math.max(0, strength - weaponStrengthRequirement(input.weapon))
  }
  const armorRolls: { min: number; max: number }[] = []
  const evasion = Math.trunc(input.heroLevel) + 4
  let evasionAugment = 0
  if (input.armor && itemDefinition(input.armor.typeId).armor) {
    evasionAugment = armorAugmentEvasion(input.armor)
    const dr = armorDrRange(input.armor)
    armorRolls.push({ min: dr.min, max: dr.max })
  }
  if (weapon) armorRolls.push({ min: 0, max: Math.max(0, weapon.defenseFactor ?? 0) })
  return Object.freeze({
    strength,
    accuracy,
    damageMin,
    damageMax,
    excessStrength,
    attackDelay: f32(weapon?.delayFactor ?? 1),
    reach: Math.max(1, weapon?.reach ?? 1),
    evasion,
    evasionAugment,
    armorRolls: Object.freeze(armorRolls),
  })
}

/** `GhostHero.speed()`: 2x while returning to the hero (state WANDERING, no defend pos, distance > 1). */
export function roseGhostSpeedMultiplier(state: { readonly wandering: boolean; readonly defendingPos: number; readonly distanceToHero: number }): number {
  return state.wandering && state.defendingPos === -1 && state.distanceToHero > 1 ? 2 : 1
}

/* ---------------------------- Ghost dialogue ------------------------------ */

/** `Dungeon.depth` -> dialogue group used by `GhostHero.sayAppeared`. */
export function roseGhostDepthGroup(depth: number): 'sewers' | 'prison' | 'caves' | 'city' | 'halls' {
  switch (Math.trunc((depth - 1) / 5)) {
    case 0: return 'sewers'
    case 1: return 'prison'
    case 2: return 'caves'
    case 3: return 'city'
    default: return 'halls'
  }
}

/** `GhostHero.sayBoss` key group: same 5-depth band, goo..yog. */
export function roseGhostBossGroup(depth: number): 'goo' | 'tengu' | 'dm300' | 'king' | 'yog' {
  switch (Math.trunc((depth - 1) / 5)) {
    case 0: return 'goo'
    case 1: return 'tengu'
    case 2: return 'dm300'
    case 3: return 'king'
    default: return 'yog'
  }
}

/**
 * `sayAppeared`: only the first floor of a 5-depth band rolls 1..3, otherwise
 * 1..6; AscensionChallenge uses its own 1..6 set. The caller performs the
 * `IntRange` draw, this maps the result to the resource key.
 */
export function roseGhostAppearedKey(input: { readonly depth: number; readonly ascension: boolean; readonly variant: number }): string {
  if (input.ascension) return `${ROSE_GHOST_MESSAGE_KEYS.dialogueAscension}_${input.variant}`
  const group = roseGhostDepthGroup(input.depth)
  const key = group === 'sewers' ? ROSE_GHOST_MESSAGE_KEYS.dialogueSewers
    : group === 'prison' ? ROSE_GHOST_MESSAGE_KEYS.dialoguePrison
      : group === 'caves' ? ROSE_GHOST_MESSAGE_KEYS.dialogueCaves
        : group === 'city' ? ROSE_GHOST_MESSAGE_KEYS.dialogueCity
          : ROSE_GHOST_MESSAGE_KEYS.dialogueHalls
  return `${key}_${input.variant}`
}

/** `sayBoss` key for the current depth band. */
export function roseGhostBossKey(input: { readonly depth: number; readonly variant: number }): string {
  const group = roseGhostBossGroup(input.depth)
  const key = group === 'goo' ? ROSE_GHOST_MESSAGE_KEYS.seenGoo
    : group === 'tengu' ? ROSE_GHOST_MESSAGE_KEYS.seenTengu
      : group === 'dm300' ? ROSE_GHOST_MESSAGE_KEYS.seenDm300
        : group === 'king' ? ROSE_GHOST_MESSAGE_KEYS.seenKing
          : ROSE_GHOST_MESSAGE_KEYS.seenYog
  return `${key}_${input.variant}`
}

/* ------------------------------ Outfit checks ----------------------------- */

/** Outcome of `WndGhostHero.onSelect`: either a real assignment or a warning log. */
export type RoseOutfitVerdict =
  | { readonly ok: true; readonly slot: 'weapon' | 'armor' }
  | { readonly ok: false; readonly messageKey: string }

/**
 * `WndGhostHero.btnWeapon/btnArmor.onSelect` checks, in upstream order:
 * unique -> cursed/unknown curse -> unknown level strength -> known strength.
 * `checkSeal()` is the ported `content:seal-attachment` component.
 */
export function roseOutfitVerdict(input: {
  readonly item: ItemState
  readonly ghostStrength: number
  readonly hasSeal: boolean
}): RoseOutfitVerdict {
  const { item } = input
  const weapon = meleeWeapon(item)
  const armor = itemDefinition(item.typeId).armor
  if (!weapon && !armor) return { ok: false, messageKey: ROSE_OUTFIT_MESSAGE_KEYS.cantUnique }
  if (itemDefinition(item.typeId).unique || (armor !== undefined && input.hasSeal)) return { ok: false, messageKey: ROSE_OUTFIT_MESSAGE_KEYS.cantUnique }
  if (item.cursed || !item.cursedKnown) return { ok: false, messageKey: ROSE_OUTFIT_MESSAGE_KEYS.cantCursed }
  const requirementAtZero = weapon
    ? weaponStrengthRequirement(item.typeId, 0)
    // `((Armor)item).STRReq(0)` for a level-unknown armor.
    : armorStrengthRequirement(item.typeId, 0)
  if (!item.levelKnown && requirementAtZero > input.ghostStrength) {
    return { ok: false, messageKey: ROSE_OUTFIT_MESSAGE_KEYS.cantStrengthUnknown }
  }
  const requirement = weapon
    ? weaponStrengthRequirement(item)
    : armorStrengthRequirement(item)
  if (requirement > input.ghostStrength) return { ok: false, messageKey: ROSE_OUTFIT_MESSAGE_KEYS.cantStrength }
  return { ok: true, slot: weapon ? 'weapon' : 'armor' }
}
