/*
 * Bestiary taxonomy and entity conversions, mirroring
 * `journal/Bestiary.java` at the pinned upstream commit.
 *
 * Upstream registers every entity class in a static, ordered category. Some
 * internal variants (boss minions, vault variants, Necromancer skeletons and
 * the two quest trap subclasses) are converted back to their base class before
 * seen/encounter state is recorded. The Web port has distinct content ids for
 * those variants, so this module owns the equivalent canonicalization.
 *
 * Every upstream category row is present, including `Thief` and the four
 * promoted `MobSpawner.RARE_ALTS` variants (Albino, GnollExile, HermitCrab,
 * CausticSlime) and all plant/ally classes. `WardSentry` is catalogue-only:
 * upstream instantiates it for the journal grid without adding it to
 * `Actor.chars`. `DustWraith` is the port's marked `mob:wraith`, so it needs no
 * separate conversion entry.
 *
 * Presentation-neutral: `src/game` must not depend on the UI.
 */
import type { ContentId } from './contracts'

export type BestiaryCategoryId =
  | 'regional' | 'bosses' | 'universal' | 'rare' | 'quest'
  | 'neutral' | 'ally' | 'trap' | 'plant'

export type BestiaryEntityKind = 'mob' | 'trap' | 'plant'

export interface BestiaryCategory {
  readonly id: BestiaryCategoryId
  readonly label: string
  readonly kind: BestiaryEntityKind
  /** Content ids in upstream declaration order. */
  readonly entityIds: readonly ContentId[]
}

/**
 * `Bestiary.values()` order. Trap and plant categories are kept after the mob
 * categories, matching the enum declaration.
 */
export const BESTIARY_CATEGORIES: readonly BestiaryCategory[] = Object.freeze([
  {
    id: 'regional',
    label: '区域敌人',
    kind: 'mob',
    entityIds: [
      'mob:rat', 'mob:snake', 'mob:gnoll', 'mob:swarm', 'mob:crab', 'mob:slime',
      'mob:skeleton', 'mob:thief', 'mob:dm100', 'mob:guard', 'mob:necromancer',
      'mob:bat',
      'mob:brute', 'mob:shaman-red', 'mob:shaman-blue', 'mob:shaman-purple',
      'mob:spinner', 'mob:dm200', 'mob:ghoul', 'mob:fire-elemental',
      'mob:frost-elemental', 'mob:shock-elemental', 'mob:warlock', 'mob:monk',
      'mob:golem', 'mob:ripper-demon', 'mob:demon-spawner', 'mob:succubus',
      'mob:eye', 'mob:scorpio',
    ],
  },
  {
    id: 'bosses',
    label: '区域首领',
    kind: 'mob',
    entityIds: [
      'mob:goo', 'mob:tengu', 'mob:pylon', 'mob:dm300', 'mob:dwarf-king',
      'mob:larva', 'mob:yog-fist-burning', 'mob:yog-fist-soiled',
      'mob:yog-fist-rotting', 'mob:yog-fist-rusted', 'mob:yog-fist-bright',
      'mob:yog-fist-dark', 'mob:yog',
    ],
  },
  {
    id: 'universal',
    label: '通用敌人',
    kind: 'mob',
    entityIds: [
      'mob:wraith', 'mob:piranha', 'mob:mimic', 'mob:golden-mimic',
      'mob:ebony-mimic', 'mob:statue', 'mob:guardian', 'mob:sentry',
    ],
  },
  {
    id: 'rare',
    label: '稀有敌人',
    kind: 'mob',
    entityIds: [
      'mob:albino', 'mob:gnoll-exile', 'mob:hermit-crab', 'mob:caustic-slime',
      'mob:bandit', 'mob:spectral-necromancer', 'mob:armored-brute',
      'mob:dm201', 'mob:chaos-elemental', 'mob:senior', 'mob:acidic',
      'mob:tormented-spirit', 'mob:phantom-piranha', 'mob:crystal-mimic',
      'mob:armored-statue',
    ],
  },
  {
    id: 'quest',
    label: '任务敌人与首领',
    kind: 'mob',
    entityIds: [
      'mob:fetid-rat', 'mob:gnoll-trickster', 'mob:great-crab',
      'mob:newborn-fire-elemental', 'mob:rot-lasher', 'mob:rot-heart',
      'mob:crystal-wisp', 'mob:crystal-guardian', 'mob:crystal-spire',
      'mob:gnoll-guard', 'mob:gnoll-sapper', 'mob:gnoll-geomancer',
      'mob:vault-skeleton', 'mob:vault-dm100', 'mob:vault-shaman',
      'mob:vault-dm200', 'mob:vault-sentry', 'mob:vault-laser',
      'mob:vault-boss-elemental',
    ],
  },
  {
    id: 'neutral',
    label: '中立角色',
    kind: 'mob',
    entityIds: [
      'mob:sad-ghost', 'mob:rat-king', 'mob:shopkeeper', 'mob:wandmaker', 'mob:blacksmith',
      'mob:imp', 'mob:sheep', 'mob:bee',
    ],
  },
  {
    id: 'ally',
    label: '盟友',
    kind: 'mob',
    entityIds: [
      'mob:mirror-image', 'mob:prismatic-image', 'mob:rose-ghost',
      'mob:ward', 'mob:ward-sentry', 'mob:rock-guardian',
      'mob:shadow-ally', 'mob:ninja-log', 'mob:hawk-ally', 'mob:light-ally',
    ],
  },
  {
    id: 'trap',
    label: '陷阱',
    kind: 'trap',
    entityIds: [
      'trap:worn-dart', 'trap:poison-dart', 'trap:disintegration',
      'trap:gateway', 'trap:chilling', 'trap:burning', 'trap:shocking',
      'trap:alarm', 'trap:gripping', 'trap:teleportation', 'trap:ooze',
      'trap:frost', 'trap:blazing', 'trap:storm', 'trap:guardian',
      'trap:flashing', 'trap:warping', 'trap:confusion', 'trap:toxic',
      'trap:corrosion', 'trap:flock', 'trap:summoning', 'trap:weakening',
      'trap:cursing', 'trap:geyser', 'trap:explosive', 'trap:rockfall',
      'trap:pitfall', 'trap:distortion', 'trap:disarming', 'trap:grim',
    ],
  },
  {
    id: 'plant',
    label: '植物',
    kind: 'plant',
    entityIds: [
      'plant:rotberry', 'plant:sungrass', 'plant:fadeleaf', 'plant:icecap',
      'plant:firebloom', 'plant:sorrowmoss', 'plant:swiftthistle',
      'plant:blindweed', 'plant:stormvine', 'plant:earthroot',
      'plant:mageroyal', 'plant:starflower', 'plant:blandfruit-bush',
      'plant:dewcatcher', 'plant:seedpod', 'mob:lotus',
    ],
  },
])

/**
 * Upstream `WardSentry` is an empty `Ward` subclass used only so the Bestiary
 * can give sentry-tier wards their own catalogue row. It is never spawned as a
 * separate runtime actor, so the Web port records it as a catalog-only id
 * instead of inventing a second `MOB_DEFINITIONS_MAP` row.
 */
export const BESTIARY_CATALOG_ONLY_MOB_IDS: readonly ContentId[] = Object.freeze([
  'mob:ward-sentry',
])

/**
 * `WndJournal.addGridEntities` instantiates `WardSentry`, calls `upgrade(3)`
 * four times, then reads its tier-5 name. The instance is not in `Actor.chars`,
 * so `description()` uses the generic sentry text.
 */
export const BESTIARY_CATALOG_ONLY_MOB_INFO: Readonly<Record<string, {
  readonly nameKey: string
  readonly descriptionKey: string
}>> = Object.freeze({
  'mob:ward-sentry': {
    nameKey: 'items.wands.wandofwarding$ward.name_5',
    descriptionKey: 'items.wands.wandofwarding$ward.desc_generic_sentry',
  },
})

/**
 * `Bestiary.classConversions`: internal classes that record against a base
 * entity. The map is one-way; canonical ids map to themselves.
 */
export const BESTIARY_CLASS_CONVERSIONS: Readonly<Record<string, ContentId>> = Object.freeze({
  'mob:necro-skeleton': 'mob:skeleton',
  'mob:vault-ghoul': 'mob:ghoul',
  'mob:dk-ghoul': 'mob:ghoul',
  'mob:vault-golem': 'mob:golem',
  'mob:dk-golem': 'mob:golem',
  'mob:dk-warlock': 'mob:warlock',
  'mob:dk-monk': 'mob:monk',
  'mob:yog-ripper': 'mob:ripper-demon',
  'mob:yog-eye': 'mob:eye',
  'mob:yog-scorpio': 'mob:scorpio',
  'mob:vault-fire-elemental': 'mob:fire-elemental',
  'mob:vault-frost-elemental': 'mob:frost-elemental',
  'mob:vault-shock-elemental': 'mob:shock-elemental',
  'trap:tengu-dart': 'trap:poison-dart',
  'trap:gnoll-rockfall': 'trap:rockfall',
})

/** Apply `Bestiary.classConversions` to a content id. */
export function canonicalBestiaryId(id: string): ContentId {
  return (BESTIARY_CLASS_CONVERSIONS[id] ?? id) as ContentId
}

const CATEGORY_BY_ID = new Map<string, BestiaryCategory>()
for (const category of BESTIARY_CATEGORIES) {
  for (const id of category.entityIds) CATEGORY_BY_ID.set(id, category)
}

/** Category for a canonical entity id, or `null` when the entity is not catalogued. */
export function bestiaryCategoryFor(id: string): BestiaryCategory | null {
  return CATEGORY_BY_ID.get(canonicalBestiaryId(id)) ?? null
}

/** All canonical ids in upstream category/declaration order. */
export function bestiaryEntityIds(): readonly ContentId[] {
  return BESTIARY_CATEGORIES.flatMap(category => category.entityIds)
}

/**
 * Every id that can reach the Bestiary through the engine but is not itself a
 * catalogue row, mapped to its canonical row. Exposed for validation/tests.
 */
export function bestiaryVariantIds(): readonly ContentId[] {
  return Object.keys(BESTIARY_CLASS_CONVERSIONS) as ContentId[]
}

/** Kind encoded by a canonical entity id, or `null` for an unknown prefix. */
export function bestiaryEntityKind(id: string): BestiaryEntityKind | null {
  const canonical = canonicalBestiaryId(id)
  if (canonical.startsWith('mob:')) return 'mob'
  if (canonical.startsWith('trap:')) return 'trap'
  if (canonical.startsWith('plant:')) return 'plant'
  return null
}
