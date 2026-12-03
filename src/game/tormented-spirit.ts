/*
 * TormentedSpirit / Wraith.spawnAt / ScrollOfRemoveCurse.cleanse.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/TormentedSpirit.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/Wraith.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/scrolls/ScrollOfRemoveCurse.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *
 * Pure rules helpers: the wraith alternate roll, the per-scalingDepth Tormented
 * Spirit stats and the cleanse prize. The engine only wires these into the
 * two spawn paths and the scroll-use branch.
 */
import type { Cell, ItemState, MobState } from './contracts'
import type { GeneratorRandom } from './item-generator'
import type { EquipmentAffixKind, EquipmentGeneratorFactoryDependencies } from './item-generator-equipment'
import {
  attachEquipmentAffix,
  rollEquipmentRandom,
  rollNormalAffix,
} from './item-generator-equipment'
import { neighbours8 } from './grid'
import { randomMobLootUsingDefaults } from './mob-loot'
import { ratSkullWraithAltChance } from './trinkets'

export const TORMENTED_SPIRIT_TYPE_ID = 'mob:tormented-spirit' as const
export const WRAITH_TYPE_ID = 'mob:wraith' as const

/** `Wraith.damageRoll`/`attackSkill` after `adjustStats(scalingDepth)`. */
export interface TormentedSpiritCombat {
  readonly attackSkill: number
  readonly defenseSkill: number
  readonly damageMin: number
  readonly damageMax: number
}

/**
 * `Wraith.adjustStats(level)`:
 *   defenseSkill = (10 + round(1.5f*level)) * 5
 *   damageRoll   = NormalIntRange(1 + round(1.5f*level)/2, 2 + round(1.5f*level))
 * Java `/2` is integer division, so the minimum uses truncation.
 */
export function tormentedSpiritCombat(level: number): TormentedSpiritCombat {
  if (!Number.isSafeInteger(level) || level < 0) {
    throw new RangeError('Tormented Spirit level must be a non-negative safe integer')
  }
  const scaled = Math.round(1.5 * level)
  const attackSkill = 10 + scaled
  return Object.freeze({
    attackSkill,
    defenseSkill: attackSkill * 5,
    damageMin: 1 + Math.trunc(scaled / 2),
    damageMax: 2 + scaled,
  })
}

/**
 * `Wraith.spawnAt`'s untyped branch: one `Random.Float()` then
 * `Float() < 1/100f * RatSkull.exoticChanceMultiplier()`.
 */
export function rollWraithVariant(
  random: Pick<GeneratorRandom, 'Float'>,
  ratSkullLevel: number,
): typeof TORMENTED_SPIRIT_TYPE_ID | typeof WRAITH_TYPE_ID {
  return random.Float() < ratSkullWraithAltChance(ratSkullLevel)
    ? TORMENTED_SPIRIT_TYPE_ID
    : WRAITH_TYPE_ID
}

/**
 * `ScrollOfRemoveCurse.doRead`: iterate `PathFinder.NEIGHBOURS8`, keep the last
 * matching `Actor.findChar` (upstream reassigns `spirit` without breaking).
 */
export function adjacentTormentedSpirit<T extends Pick<MobState, 'id' | 'typeId' | 'pos' | 'active' | 'hp' | 'levelId'>>(
  mobs: readonly T[],
  heroPos: Cell,
  width: number,
  length: number,
  levelId: string,
): T | null {
  let spirit: T | null = null
  for (const offset of neighbours8(width)) {
    const cell = heroPos + offset
    if (cell < 0 || cell >= length) continue
    const char = mobs.find(mob =>
      mob.active && mob.hp > 0 && mob.levelId === levelId && mob.pos === cell && mob.typeId === TORMENTED_SPIRIT_TYPE_ID,
    )
    if (char) spirit = char
  }
  return spirit
}

export interface CleansePrizeRoll {
  readonly item: ItemState
  /** True when `prize.level() == 0 && Random.Int(2) == 0` upgraded the prize. */
  readonly upgraded: boolean
}

/**
 * `TormentedSpirit.cleanse` prize generation, in upstream order:
 *   Int(2) weapon/armor
 *   Generator.randomWeapon(true) / randomArmor()      (level + random affix draws)
 *   Weapon.enchant() / Armor.inscribe()               (forced normal affix draw)
 *   prize.cursed = false; prize.cursedKnown = true
 *   if prize.level() == 0 && Int(2) == 0: upgrade()
 *
 * The random `random()` affix is discarded by the forced enchant/inscribe just
 * like upstream, but its draws still happen and its class is excluded from the
 * forced pick. `upgrade()` at level 0 draws no further RNG for a forced normal
 * affix (no curse-enchant removal roll, and generated armor has no seal).
 */
export type CleansePrizeDependencies = EquipmentGeneratorFactoryDependencies

export function rollCleansePrize(
  random: GeneratorRandom,
  depth: number,
  dependencies: CleansePrizeDependencies,
): CleansePrizeRoll {
  const useWeapon = random.Int(2) === 0
  const kind: EquipmentAffixKind = useWeapon ? 'enchantment' : 'glyph'
  const family = useWeapon ? 'melee' : 'armor'
  const drawn = randomMobLootUsingDefaults(random, useWeapon ? 'WEAPON' : 'ARMOR', depth, 0)
  const parchmentScrapLevel = typeof dependencies.parchmentScrapLevel === 'function'
    ? dependencies.parchmentScrapLevel()
    : dependencies.parchmentScrapLevel ?? -1
  const roll = rollEquipmentRandom(drawn.upstreamClass, random, { parchmentScrapLevel })
  const forced = rollNormalAffix(random, kind, roll.affix?.upstreamClass)
  const location = typeof dependencies.location === 'function' ? dependencies.location() : dependencies.location
  const base = dependencies.createItem(roll.contentId, dependencies.nextItemId(), location, roll.quantity, {
    level: roll.level,
    cursed: roll.cursed,
  })
  let item = attachEquipmentAffix(base, forced, family)
  item = { ...item, cursed: false, cursedKnown: true }
  const upgraded = item.level === 0 && random.Int(2) === 0
  if (upgraded) item = { ...item, level: item.level + 1 }
  return Object.freeze({ item, upgraded })
}
