/**
 * Per-run Statistics fact collection shared by the engine badge hook and the
 * Web statistics page.
 *
 * Pinned sources (commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0):
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Statistics.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/windows/WndRanking.java
 *     (StatsTab labels and fields)
 *
 * This module is pure data derivation. It never mutates the world and never
 * invents a value for a Statistics field the engine does not track. Missing
 * upstream fields are returned as explicit `gaps` so the statistics page cannot
 * present a partial number as the complete upstream score/record.
 */
import type {
  ArmorAbilityId,
  HeroClass,
  RunStatistics,
  SubclassId,
  WorldState,
} from './contracts'
import { readAscensionState } from './engine-ascension'
import { activeChallenges } from './challenges'
import { REMAINS_ITEM_BY_HERO_CLASS } from './bones'
import {
  BASE_POTION_TYPE_IDS,
  BASE_SCROLL_TYPE_IDS,
  expandExoticKnowledge,
} from './catalog-progress'
import { ITEM_DEFINITIONS_BY_ID, weaponEffectiveLevel, weaponStrengthRequirement } from './content'

/** Structural view of the item definitions needed for the item-level badge. */
export interface ItemFactsDefinition {
  readonly category?: string
  readonly artifact?: unknown
  readonly weapon?: { readonly tier: number; readonly weaponClass: string }
}

export type ItemFactsLookup = (typeId: string) => ItemFactsDefinition | undefined

/** `Badges.validateBossSlain` switches on the boss floor depth, not a kill count. */
export const SEWER_BOSS_DEPTH = 5
export const PRISON_BOSS_DEPTH = 10
export const CAVES_BOSS_DEPTH = 15
export const CITY_BOSS_DEPTH = 20

/** Boss mob type ids whose death unlocks a `BOSS_SLAIN_*` badge. */
export const BOSS_MOB_TYPE_IDS: readonly string[] = Object.freeze([
  'mob:goo',
  'mob:tengu',
  'mob:dm300',
  'mob:dwarf-king',
])

/**
 * Everything the implemented `Badges.validate*` subset reads. `stats` is the
 * persisted `Statistics` port; the remaining fields are authoritative
 * `WorldState` projections (hero progression, owned item levels, dead boss
 * records).
 */
export interface BadgeFacts {
  readonly heroClass: HeroClass
  readonly heroLevel: number
  readonly heroStrength: number
  readonly subclass: SubclassId | null
  readonly armorAbility: ArmorAbilityId | null
  readonly stats: RunStatistics
  /**
   * Highest known, non-artifact item level carried by the hero. Upstream calls
   * `Badges.validateItemLevelAquired` on obtain/upgrade/identify; the hook
   * derives the same maximum at each command boundary.
   */
  readonly highestItemLevel: number
  /**
   * Depths whose boss record is dead. Upstream reads `Dungeon.depth` inside the
   * boss `die()` methods; deriving the level depth keeps a developer-spawned
   * boss on the wrong floor from faking a boss badge.
   */
  readonly slainBossDepths: readonly number[]
  readonly challengeCount: number
  readonly amuletObtained: boolean
  readonly ascended: boolean
  /** `AscensionChallenge.qualifiedForPacifist()`: ascend without lowering stacks. */
  readonly pacifistAscension: boolean
  readonly piranhasKilled: number
  /** `Hero.belongings.getItem(RemainsItem.class) != null`. */
  readonly carriesRemains: boolean
  /** Credited while carrying remains at a boss death. */
  readonly bossRemainsBadgeEarned: boolean
  /** `Badges.validateGrimWeapon` fired (a Grim proc killed an enemy). */
  readonly grimWeaponKill: boolean
  readonly unlockMage: boolean
  readonly unlockRogue: boolean
  readonly unlockDuelist: boolean
  readonly unlockHuntress: boolean
  readonly unlockCleric: boolean
  /** `Statistics.qualifiedForRandomVictoryBadge`. */
  readonly randomVictory: boolean
  /** BuffIndicator-visible hero buff count, excluding internal logistics actors. */
  readonly heroBuffCount: number
  /**
   * `Potion.allKnown()` over the twelve regular classes (`Potion.java:411-412`);
   * exotic identification counts through `exoToReg`.
   */
  readonly allPotionsKnown: boolean
  /** `Scroll.allKnown()` (`Scroll.java:273`). */
  readonly allScrollsKnown: boolean
  /** `Dungeon.hero != null && Dungeon.hero.isAlive()` gate on the LOCAL catalog badge. */
  readonly heroAlive: boolean
}

const EMPTY_STATS: RunStatistics = Object.freeze({
  goldCollected: 0,
  monstersSlain: 0,
  itemsCrafted: 0,
  foodEaten: 0,
  bossesSlain: 0,
  deepestFloor: 1,
})

function ownedByHero(world: WorldState, item: WorldState['items'][number]): boolean {
  return (item.location.kind === 'inventory' || item.location.kind === 'equipped')
    && item.location.ownerId === world.hero.id
}

/** Highest `Item.level()` among carried items whose level is known and which are not artifacts. */
export function highestKnownItemLevel(world: WorldState, definitions: ItemFactsLookup): number {
  let highest = 0
  for (const item of world.items) {
    if (!ownedByHero(world, item) || !item.levelKnown) continue
    const definition = definitions(item.typeId)
    // `Badges.validateItemLevelAquired`: artifacts are excluded because they use
    // their own upgrade track.
    if (definition?.category === 'artifact' || definition?.artifact !== undefined) continue
    if (Number.isFinite(item.level) && item.level > highest) highest = item.level
  }
  return highest
}

/** Depths of dead boss records, from the level that owns each mob. */
export function slainBossDepths(world: WorldState): readonly number[] {
  const depths = new Map<string, number>()
  for (const level of world.levels) depths.set(level.id, level.depth)
  const result = new Set<number>()
  for (const mob of world.mobs) {
    if (!BOSS_MOB_TYPE_IDS.includes(mob.typeId)) continue
    // Floor switches mark off-floor mobs inactive; death is the hp/active pair
    // that `Char.die` leaves behind. Only a dead boss may satisfy the badge.
    if (mob.hp > 0) continue
    const depth = mob.levelId ? depths.get(mob.levelId) : undefined
    if (depth !== undefined) result.add(depth)
  }
  return [...result].sort((a, b) => a - b)
}

function duelistUnlockReady(world: WorldState, definitions: ItemFactsLookup): boolean {
  const weaponId = world.hero.equipment.weapon
  const weapon = weaponId ? world.items.find(item => item.id === weaponId) : undefined
  if (!weapon) return false
  const definition = definitions(weapon.typeId)
  const melee = definition?.weapon
  if (!melee || melee.weaponClass !== 'melee' || melee.tier < 2) return false
  const strength = Math.max(1, world.hero.strength)
  const level = weapon.identified ? Math.max(0, weaponEffectiveLevel(weapon)) : 0
  // Identified weapons use their current level; unidentified ones use base STR.
  const definitionEntry = ITEM_DEFINITIONS_BY_ID.get(weapon.typeId)
  const strengthReq = weapon.identified
    ? weaponStrengthRequirement(weapon.typeId, level)
    : (definitionEntry?.weapon?.strength ? definitionEntry.weapon.strength.base + Math.round(definitionEntry.weapon.strength.tierFactor) : Number.POSITIVE_INFINITY)
  return strengthReq <= strength
}

export function collectBadgeFacts(world: WorldState, definitions: ItemFactsLookup): BadgeFacts {
  const stats = world.statistics ?? EMPTY_STATS
  // `Potion/Scroll.allKnown()` read the hero's identified classes; the port
  // keeps that in `content:item-knowledge` plus identified live instances.
  const knownTypes = runKnownTypeIds(world)
  return {
    heroClass: world.hero.heroClass,
    heroLevel: world.hero.level,
    heroStrength: world.hero.strength,
    subclass: world.hero.subclass ?? null,
    armorAbility: world.hero.armorAbility ?? null,
    stats,
    highestItemLevel: highestKnownItemLevel(world, definitions),
    slainBossDepths: slainBossDepths(world),
    challengeCount: activeChallenges(challengeMaskFromWorldSystems(world)),
    amuletObtained: stats.amuletObtained === true,
    ascended: stats.ascended === true,
    pacifistAscension: (() => { const ascension = readAscensionState(world); return ascension !== null && ascension.stacksLowered !== true })(),
    piranhasKilled: stats.piranhasKilled ?? 0,
    carriesRemains: Object.values(REMAINS_ITEM_BY_HERO_CLASS).some(typeId =>
      world.items.some(item => item.typeId === typeId && ownedByHero(world, item))),
    bossRemainsBadgeEarned: stats.bossRemainsBadgeEarned === true,
    grimWeaponKill: stats.grimWeaponKill === true,
    unlockMage: (stats.upgradesUsed ?? 0) >= 1,
    unlockRogue: (stats.sneakAttacks ?? 0) >= 10,
    unlockDuelist: duelistUnlockReady(world, definitions),
    unlockHuntress: (stats.thrownAttacks ?? 0) >= 10,
    unlockCleric: stats.unlockedCleric === true,
    randomVictory: stats.randomVictoryQualified === true && world.hero.subclass !== undefined && world.hero.armorAbility !== undefined,
    heroBuffCount: (() => {
      const hidden = new Set(['buff:hunger', 'buff:regeneration', 'buff:locked-floor', 'buff:combo', 'buff:parry-tracker', 'buff:riposte-tracker'])
      return new Set(world.actors
        .filter(actor => actor.active && world.hero.buffIds.includes(actor.id) && !hidden.has(actor.typeId))
        .map(actor => actor.typeId)).size
    })(),
    allPotionsKnown: BASE_POTION_TYPE_IDS.every(typeId => knownTypes.has(typeId)),
    allScrollsKnown: BASE_SCROLL_TYPE_IDS.every(typeId => knownTypes.has(typeId)),
    heroAlive: world.hero.hp > 0,
  }
}

/**
 * The hero's identified item classes this run: the `content:item-knowledge`
 * registry plus any identified live instance, with `exoToReg` applied so an
 * identified exotic potion/scroll counts for its regular class
 * (`ExoticPotion.isKnown`).
 */
function runKnownTypeIds(world: WorldState): ReadonlySet<string> {
  const known = new Set<string>()
  for (const component of world.systems) {
    if (component.typeId !== 'content:item-knowledge') continue
    const ids = component.data.knownTypeIds
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') known.add(id)
  }
  for (const item of world.items) if (item.identified) known.add(item.typeId)
  return expandExoticKnowledge(known)
}

/** Local copy of the challenge-mask lookup, kept here to avoid touching the engine helper. */
function challengeMaskFromWorldSystems(world: WorldState): number {
  for (const component of world.systems) {
    if (component.typeId !== 'engine:challenges') continue
    const mask = component.data.mask
    if (Number.isSafeInteger(mask) && Number(mask) >= 0) return Number(mask)
  }
  return 0
}

export interface RunStatsField {
  readonly key: string
  readonly label: string
  readonly value: string
}

export interface RunStatsGap {
  readonly code: string
  readonly label: string
  readonly reason: string
}

export interface RunStatisticsSummary {
  /** `WndRanking.StatsTab.title`: hero level and class. */
  readonly title: string
  readonly heroClass: HeroClass
  readonly heroLevel: number
  readonly heroStrength: number
  readonly depth: number
  readonly highestAscent: number
  readonly highestItemLevel: number
  readonly challengeCount: number
  readonly outcome: string
  readonly fields: readonly RunStatsField[]
  /** Upstream StatsTab data the Web engine cannot produce yet. */
  readonly gaps: readonly RunStatsGap[]
}

const HERO_CLASS_NAMES: Readonly<Record<HeroClass, string>> = Object.freeze({
  warrior: '战士',
  duelist: '决斗者',
  rogue: '盗贼',
  huntress: '女猎手',
  mage: '法师',
  cleric: '牧师',
})

const SUMMARY_GAPS: readonly RunStatsGap[] = Object.freeze([
  Object.freeze({ code: 'death-cause', label: '死因', reason: '引擎记录最后一次英雄受伤来源，但并非每个死亡路径都能给出上游 Dungeon.fail 的具体类，死因徽章仍有缺口。' }),
  Object.freeze({ code: 'catalog', label: '图鉴', reason: '图鉴发现状态仍是适配器档案，不是引擎权威 Statistics。' }),
])

/**
 * Project the real Statistics port into the fields the Web statistics page can
 * show. `outcome` distinguishes an amulet pickup from a completed win instead
 * of treating `phase.kind === 'ended'` as victory.
 */
export function runStatisticsSummary(world: WorldState, definitions: ItemFactsLookup): RunStatisticsSummary {
  const stats = world.statistics ?? EMPTY_STATS
  const depth = Number(stats.deepestFloor) || 0
  const highestAscent = Number(stats.highestAscent) || 0
  const challengeCount = activeChallenges(challengeMaskFromWorldSystems(world))
  const highestItemLevel = highestKnownItemLevel(world, definitions)
  const fields: RunStatsField[] = [
    // `Statistics.duration` is `Actor.fixTime`'s accumulated whole action time.
    // The port's scheduler never rebases `now`, so `floor(now)` is the same
    // whole-turn total (only the sub-turn carryover differs from a save-cadence
    // rebase, which the port does not use as a save point).
    { key: 'duration', label: '游戏时长', value: `${Math.floor(world.scheduler.now)} 回合` },
    { key: 'depth', label: '最高层数', value: String(depth) },
    ...(highestAscent > 0 ? [{ key: 'ascent', label: '最远返程', value: String(highestAscent) }] : []),
    { key: 'str', label: '力量', value: String(world.hero.strength) },
    { key: 'enemies', label: '怪物击杀数', value: String(Number(stats.monstersSlain) || 0) },
    { key: 'gold', label: '金币收集数', value: String(Number(stats.goldCollected) || 0) },
    { key: 'food', label: '食物消耗量', value: String(Number(stats.foodEaten) || 0) },
    ...(stats.ankhsUsed === undefined ? [] : [{ key: 'ankhs', label: '复活次数', value: String(Number(stats.ankhsUsed) || 0) }]),
    { key: 'alchemy', label: '制造完成', value: String(Number(stats.itemsCrafted) || 0) },
    { key: 'bosses', label: 'Boss 击杀数', value: String(Number(stats.bossesSlain) || 0) },
    { key: 'item-level', label: '最高物品等级', value: String(highestItemLevel) },
    { key: 'challenges', label: '挑战', value: String(challengeCount) },
  ]
  let outcome = '冒险中'
  if (stats.ascended === true) outcome = '已带着 Yendor 护符返回地表'
  else if (stats.gameWon === true) outcome = '胜利：已结束远征'
  else if (stats.amuletObtained === true) outcome = '已取得 Yendor 护符'
  else if (world.phase.kind === 'ended') outcome = world.phase.reason === 'hero-dead' ? '倒下' : '本版切片已完成'
  return {
    title: `${world.hero.level}级${HERO_CLASS_NAMES[world.hero.heroClass]}`,
    heroClass: world.hero.heroClass,
    heroLevel: world.hero.level,
    heroStrength: world.hero.strength,
    depth,
    highestAscent,
    highestItemLevel,
    challengeCount,
    outcome,
    fields,
    gaps: SUMMARY_GAPS,
  }
}
