import type { GenerationRandom } from './rooms/geometry'

/**
 * Port of the pure parts of `Bones.java` at the pinned commit. The cross-run
 * `bones.dat` file itself is owned by the adapter: this module only decides
 * which item a dying hero leaves, where it may appear, and how the recovered
 * item is normalised.
 */

/** The `Item` fields `Bones.pickItem`/`Bones.get` read. */
export interface BonesItemLike {
  readonly id: string
  readonly level: number
  /** `Item.bones`: only these may be left behind. */
  readonly bones: boolean
  readonly stackable: boolean
  readonly quantity: number
  readonly upgradable: boolean
  readonly missile: boolean
  readonly cursed?: boolean
  readonly cursedKnown?: boolean
  readonly levelKnown?: boolean
}

export interface BonesBelongings {
  readonly weapon: BonesItemLike | null
  readonly secondWeapon: BonesItemLike | null
  readonly armor: BonesItemLike | null
  readonly artifact: BonesItemLike | null
  readonly misc: BonesItemLike | null
  readonly ring: BonesItemLike | null
  /**
   * `Dungeon.quickslot` placeholders; quickslots are not ported, so this is
   * empty for real runs. Cases 5/6 then pick nothing and recurse, exactly like
   * an empty upstream quickslot.
   */
  readonly quickslot: readonly (BonesItemLike | null)[]
  /** `hero.belongings.backpack` in iteration order. */
  readonly backpack: readonly BonesItemLike[]
}

export interface BonesLeave {
  readonly depth: number
  readonly branch: number
  /** Null when the hero left nothing (daily/custom seed or a failed pick). */
  readonly item: BonesItemLike | null
  readonly heroClass: string
}

/** `Bones.leave`: `max(Dungeon.depth, Statistics.deepestFloor-5)`, same branch. */
export function bonesLeaveDepth(heroDepth: number, deepestFloor: number): number {
  return Math.max(heroDepth, deepestFloor - 5)
}

/** `Bones.lootAtCurLevel`: main path needs the exact depth, branch 1 the region. */
export function bonesLootAtLevel(save: { readonly depth: number; readonly branch: number }, depth: number, branch: number): boolean {
  if (save.branch !== branch) return false
  if (branch === 0) return save.depth === depth
  if (branch === 1) return Math.trunc(save.depth / 5) === Math.trunc(depth / 5)
  return false
}

function strongerWeapon(belongings: BonesBelongings): BonesItemLike | null {
  const { weapon, secondWeapon } = belongings
  if (secondWeapon === null) return weapon
  if (weapon === null) return secondWeapon
  return secondWeapon.quantity > weapon.quantity ? secondWeapon : weapon
}

/**
 * `Bones.pickItem`: one third chance to take a stackable backpack item, else a
 * random equipment slot; a null or `bones=false` pick repeats the whole draw.
 * Returns the raw pick plus the rolled stack size (only backpack stacks).
 */
export function pickBonesItem(random: GenerationRandom, belongings: BonesBelongings): { readonly item: BonesItemLike | null; readonly quantity: number } {
  for (;;) {
    if (random.Int(3) !== 0) {
      let item: BonesItemLike | null = null
      switch (random.Int(7)) {
        case 0: item = strongerWeapon(belongings); break
        case 1: item = belongings.armor; break
        case 2: item = belongings.artifact; break
        case 3: item = belongings.misc; break
        case 4: item = belongings.ring; break
        case 5:
        case 6: item = belongings.quickslot.length > 0 ? (belongings.quickslot[random.Int(belongings.quickslot.length)] ?? null) : null; break
      }
      if (item === null || !item.bones) continue
      return { item, quantity: item.quantity }
    }

    const items = belongings.backpack.filter(item => item.bones)
    // Fewer carried items → an increasingly high chance of leaving nothing.
    if (random.Int(3) < items.length) {
      const item = items[random.Int(items.length)]!
      if (item.stackable) {
        const rolled = random.NormalIntRange(1, Math.trunc((item.quantity + 1) / 2))
        return { item, quantity: Math.min(3, rolled) }
      }
      return { item, quantity: item.quantity }
    }
    return { item: null, quantity: 0 }
  }
}

export interface BonesRecoveredItem extends BonesItemLike {
  readonly level: number
  readonly levelKnown?: boolean
  readonly cursed?: boolean
  readonly cursedKnown?: boolean
}

/**
 * `Bones.get` normalisation for the recovered item: upgradable non-missiles
 * become cursed+known, upgradable items cap at +3 and lose `levelKnown` (except
 * missiles), then `Item.reset()` runs. Artifact uniqueness (re-roll +0 cursed or
 * convert to Gold) is resolved by the caller before this runs.
 */
export function normalizeBonesItem(item: BonesRecoveredItem): BonesRecoveredItem {
  let next: BonesRecoveredItem = item
  if (next.upgradable && !next.missile) next = { ...next, cursed: true, cursedKnown: true }
  if (next.upgradable) {
    const level = next.level > 3 ? 3 : next.level
    next = { ...next, level, levelKnown: next.missile }
  }
  return next
}

/** `RemainsItem.get(HeroClass)`: one remains item per hero class. */
export const REMAINS_ITEM_BY_HERO_CLASS = Object.freeze({
  warrior: 'item:seal-shard',
  mage: 'item:broken-staff',
  rogue: 'item:cloak-scrap',
  huntress: 'item:bow-fragment',
  duelist: 'item:broken-hilt',
  cleric: 'item:torn-page',
} as const)

export type BonesHeroClass = keyof typeof REMAINS_ITEM_BY_HERO_CLASS

export function remainsItemForHeroClass(heroClass: string): string {
  const item = (REMAINS_ITEM_BY_HERO_CLASS as Record<string, string | undefined>)[heroClass]
  return item ?? REMAINS_ITEM_BY_HERO_CLASS.warrior
}

/** Bones.dat record shape (`depth`, `branch`, one stored item, `hero_class`). */
export interface BonesStoredItem {
  readonly typeId: string
  readonly quantity: number
  readonly level: number
  readonly cursed?: boolean
  readonly cursedKnown?: boolean
  readonly levelKnown?: boolean
}

export interface BonesIncoming {
  readonly depth: number
  readonly branch: number
  readonly heroClass: string
  readonly item: BonesStoredItem | null
}

/** A prior-run loot descriptor handed to the level's `createItems` stream. */
export interface BonesLootDescriptor {
  readonly typeId: string
  readonly quantity: number
  readonly level?: number
  readonly cursed?: boolean
  readonly cursedKnown?: boolean
  readonly levelKnown?: boolean
}

/**
 * `Bones.get` result for this floor: the hero-class remains item followed by the
 * stored item. Item curse/level normalization happens where content definitions
 * are available (engine), not here. Returns null when no bones match.
 */
export function resolveBonesLoot(record: BonesIncoming, depth: number, branch: number): readonly BonesLootDescriptor[] | null {
  if (!bonesLootAtLevel(record, depth, branch)) return null
  const items: BonesLootDescriptor[] = [{ typeId: remainsItemForHeroClass(record.heroClass), quantity: 1 }]
  if (record.item !== null) {
    items.push({
      typeId: record.item.typeId, quantity: record.item.quantity, level: record.item.level,
      ...(record.item.cursed === undefined ? {} : { cursed: record.item.cursed }),
      ...(record.item.cursedKnown === undefined ? {} : { cursedKnown: record.item.cursedKnown }),
      ...(record.item.levelKnown === undefined ? {} : { levelKnown: record.item.levelKnown }),
    })
  }
  return items
}

/** `Bones.leave`: pick the item and return the record-shaped snapshot. */
export function bonesLeaveRecord(random: GenerationRandom, input: {
  readonly heroDepth: number
  readonly deepestFloor: number
  readonly branch: number
  readonly heroClass: string
  readonly belongings: BonesBelongings
}): BonesIncoming {
  const picked = pickBonesItem(random, input.belongings)
  return {
    depth: bonesLeaveDepth(input.heroDepth, input.deepestFloor),
    branch: input.branch,
    heroClass: input.heroClass,
    item: picked.item === null ? null : {
      typeId: picked.item.id, quantity: picked.quantity, level: picked.item.level,
      ...(picked.item.cursed === undefined ? {} : { cursed: picked.item.cursed }),
      ...(picked.item.cursedKnown === undefined ? {} : { cursedKnown: picked.item.cursedKnown }),
      ...(picked.item.levelKnown === undefined ? {} : { levelKnown: picked.item.levelKnown }),
    },
  }
}
