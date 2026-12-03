/**
 * Run-scoped badge validators and explicit non-implementation gaps.
 *
 * Pinned source (commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0):
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Badges.java
 *     (validateMonstersSlain/GoldCollected/LevelReached/StrengthAttained/
 *      FoodEaten/ItemsCrafted/ItemLevelAquired/HazardAssists/PiranhasKilled/BossSlain/
 *      Victory/Champion/HappyEnd/Mastery/Ratmogrify and their call sites)
 *
 * Only conditions the authoritative engine can actually observe are
 * implemented. Every other badge keeps an explicit reason in `BADGE_GAPS`;
 * this module never approximates a missing upstream condition with a value that
 * merely looks plausible (for example a partial Rankings score or a kill count
 * standing in for `Statistics.completedWithNoKilling`).
 *
 * The per-run LOCAL set mirrors `Badges.local`: it lives in the engine save as
 * the `engine:badges` systems codec. Global persistence stays in the browser
 * adapter (`badges.dat` equivalent); this module only decides what was earned.
 */
import type { ComponentState, WorldState } from './contracts'
export type { BadgeId } from './badges'
import {
  BADGE_BY_ID,
  addReplacedBadges,
  sortBadgeIds,
  type BadgeId,
  type BadgeProfile,
} from './badges'
import {
  CAVES_BOSS_DEPTH,
  CITY_BOSS_DEPTH,
  PRISON_BOSS_DEPTH,
  SEWER_BOSS_DEPTH,
  type BadgeFacts,
} from './statistics'

/** `Badges.validateDeathFrom*` by the `Dungeon.fail` cause this engine records. */
const DEATH_CAUSE_BADGES: Readonly<Record<string, BadgeId>> = Object.freeze({
  'buff:hunger': 'badge:death-from-hunger',
  chasm: 'badge:death-from-falling',
  'buff:burning': 'badge:death-from-fire',
  'buff:life-link': 'badge:death-from-friendly-magic',
  // `Viscosity.DeferedDamage.onDeath`.
  'glyph-viscosity': 'badge:death-from-friendly-magic',
  // `ChaliceOfBlood.prick`: the prick damage source is the artifact itself, so
  // the hero's own artifact kills count as friendly magic.
  'item:chalice-of-blood': 'badge:death-from-friendly-magic',
  // `WandOfTransfusion.damageHero`, `WandOfLightning` self-zap and
  // `WandOfBlastWave.Knockback` collisions: the damage source is the hero's own
  // wand. Upstream validates on `cause instanceof Wand` only once the hero dies.
  'wand:transfusion': 'badge:death-from-friendly-magic',
  'wand:lightning': 'badge:death-from-friendly-magic',
  'wand:blast-wave': 'badge:death-from-friendly-magic',
  // `WandOfWarding.Ward.zap` (WandOfWarding.java:387): the hero's own sentry
  // killing the hero validates the same badge.
  'wand:warding': 'badge:death-from-friendly-magic',
  'buff:poison': 'badge:death-from-poison',
  'blob:toxic-gas': 'badge:death-from-gas',
  'trap:grim': 'badge:death-from-grim-trap',
  'trap:disintegration': 'badge:death-from-grim-trap',
  // `Corrosion.onDeath`: only corrosion applied by the corrosion wand counts as
  // friendly magic; gas-sourced corrosion has no friendly-magic badge.
  'buff:corrosion-wand': 'badge:death-from-friendly-magic',
  // `AscensionChallenge.onDeath`.
  'effect:ascension-challenge': 'badge:death-from-friendly-magic',
  // `Char.attack`: the Hero's own summons (EarthGuardian/MirrorImage/
  // PrismaticImage) killing the hero count as friendly magic.
  'mob:rock-guardian': 'badge:death-from-friendly-magic',
  'mob:mirror-image': 'badge:death-from-friendly-magic',
  'mob:prismatic-image': 'badge:death-from-friendly-magic',
  'effect:vault-sentry': 'badge:death-from-enemy-magic',
  'effect:vault-laser': 'badge:death-from-enemy-magic',
  'effect:vault-boss-fire': 'badge:death-from-enemy-magic',
  'effect:vault-boss-frost': 'badge:death-from-enemy-magic',
  'effect:vault-boss-shock': 'badge:death-from-enemy-magic',
  // Magic-only sources: Yog-Dzewa's death rays and the SentryRoom sentry zap.
  'mob:yog': 'badge:death-from-enemy-magic',
  'mob:sentry': 'badge:death-from-enemy-magic',
  // Explicit magic-attack markers (DeathGaze/LightningBolt-style sources), used
  // by melee-capable casters (Eye, DM100) whose mob id alone cannot distinguish
  // the attack that killed the hero.
  'effect:enemy-magic': 'badge:death-from-enemy-magic',
  'effect:death-gaze': 'badge:death-from-enemy-magic',
  'effect:gnoll-boulder': 'badge:death-from-enemy-magic',
  'effect:dm100-lightning-bolt': 'badge:death-from-enemy-magic',
  'effect:shaman-earthen-bolt': 'badge:death-from-enemy-magic',
  'effect:warlock-dark-bolt': 'badge:death-from-enemy-magic',
  'effect:yog-light-beam': 'badge:death-from-enemy-magic',
  'effect:yog-dark-bolt': 'badge:death-from-enemy-magic',
})

/** Magic attack markers that validate `Badges.validateDeathFromEnemyMagic` on death. */
export const ENEMY_MAGIC_DEATH_SOURCES: ReadonlySet<string> = new Set([
  'effect:enemy-magic', 'effect:death-gaze', 'effect:gnoll-boulder',
  'effect:dm100-lightning-bolt', 'effect:shaman-earthen-bolt', 'effect:warlock-dark-bolt',
  'effect:yog-light-beam', 'effect:yog-dark-bolt',
])

export function isEnemyMagicDeathSource(cause: string | null | undefined): boolean {
  return cause != null && ENEMY_MAGIC_DEATH_SOURCES.has(cause)
}

/** Death badge for a recorded failure cause, if the engine classifies it. */
/** `Badges.validateTakingTheMick`: Yog's final blow from a level-20+ Pickaxe. */
export function isTakingTheMickKill(lastDamageByHero: boolean, weaponType: string | undefined, weaponLevel: number): boolean {
  return lastDamageByHero && weaponType === 'item:pickaxe' && weaponLevel >= 20
}

export function deathCauseBadge(cause: string | null): BadgeId | null {
  if (cause === null) return null
  return DEATH_CAUSE_BADGES[cause] ?? null
}

export const DEATH_FROM_BADGES = [
  'badge:death-from-fire', 'badge:death-from-poison', 'badge:death-from-gas',
  'badge:death-from-hunger', 'badge:death-from-falling', 'badge:death-from-enemy-magic',
  'badge:death-from-friendly-magic', 'badge:death-from-sacrifice', 'badge:death-from-grim-trap',
] as const satisfies readonly BadgeId[]

const GOLD = [250, 1000, 2500, 7500, 15000] as const
const MONSTERS = [10, 50, 100, 250, 500] as const
const FOOD = [10, 20, 30, 40, 50] as const
const CRAFTED = [3, 8, 15, 24, 35] as const
const LEVELS = [6, 12, 18, 24, 30] as const
const STRENGTH = [12, 14, 16, 18, 20] as const
const ITEM_LEVEL = [3, 6, 9, 12, 15] as const
/** `Badges.validateHighScore` thresholds, in reach order. */
const HIGH_SCORE = [5_000, 25_000, 100_000, 250_000, 1_000_000] as const

export const HERO_CLASSES = ['warrior', 'mage', 'rogue', 'huntress', 'duelist', 'cleric'] as const
export const SUBCLASSES = [
  'berserker', 'gladiator', 'battlemage', 'warlock',
  'assassin', 'freerunner', 'sniper', 'warden',
  'champion', 'monk', 'priest', 'paladin',
] as const

/** `Badges.validateBossSlain` badge per boss-floor depth. */
const BOSS_DEPTH_BADGES: Readonly<Record<number, BadgeId>> = Object.freeze({
  [SEWER_BOSS_DEPTH]: 'badge:boss-slain-1',
  [PRISON_BOSS_DEPTH]: 'badge:boss-slain-2',
  [CAVES_BOSS_DEPTH]: 'badge:boss-slain-3',
  [CITY_BOSS_DEPTH]: 'badge:boss-slain-4',
})

function earnedTiers(prefix: string, value: number, thresholds: readonly number[]): BadgeId[] {
  const result: BadgeId[] = []
  thresholds.forEach((threshold, index) => {
    if (value >= threshold) result.push(`badge:${prefix}-${index + 1}`)
  })
  return result
}

/**
 * Run-scoped `Badges.validate*` subset the engine can prove from its own state:
 * statistics thresholds, hero level/strength, carried item level, dead boss
 * records, the amulet/victory state and the hero class/subclass needed for the
 * hidden tracking badges.
 */
/**
 * `Badges.validateHighScore`: only call this with the complete
 * `Rankings.calculateScore()` total. The caller is responsible for checking
 * that every score-affecting fact is authoritative; a partial score would
 * otherwise award a tier the upstream run never earned.
 */
export function earnedHighScoreBadges(totalScore: number): readonly BadgeId[] {
  return earnedTiers('high-score', totalScore, HIGH_SCORE)
}

export function earnedRunBadges(facts: BadgeFacts): readonly BadgeId[] {
  const stats = facts.stats
  const result: BadgeId[] = [
    ...earnedTiers('monsters-slain', Number(stats.monstersSlain) || 0, MONSTERS),
    ...earnedTiers('gold-collected', Number(stats.goldCollected) || 0, GOLD),
    ...earnedTiers('food-eaten', Number(stats.foodEaten) || 0, FOOD),
    ...earnedTiers('items-crafted', Number(stats.itemsCrafted) || 0, CRAFTED),
    ...earnedTiers('level-reached', facts.heroLevel, LEVELS),
    ...earnedTiers('strength-attained', facts.heroStrength, STRENGTH),
    ...earnedTiers('item-level', facts.highestItemLevel, ITEM_LEVEL),
  ]

  for (const depth of facts.slainBossDepths) {
    const badge = BOSS_DEPTH_BADGES[depth]
    if (badge) result.push(badge)
  }
  if (facts.slainBossDepths.includes(SEWER_BOSS_DEPTH)) {
    result.push(`badge:boss-slain-1-${facts.heroClass}`)
  }
  result.push(...bossChallengesEarned(facts))
  if (facts.slainBossDepths.includes(CAVES_BOSS_DEPTH) && facts.subclass) {
    result.push(`badge:boss-slain-3-${facts.subclass}`)
  }

  // `Badges.validateVictory` runs when AmuletScene is shown (first pickup), not
  // only when the player confirms the ending.
  if (facts.amuletObtained) {
    result.push('badge:victory', `badge:victory-${facts.heroClass}`)
    if (facts.randomVictory) result.push('badge:victory-random')
    const champion = championBadgeId(facts.challengeCount)
    if (champion) result.push(champion)
  }
  if (facts.ascended) result.push('badge:happy-end')
  if (facts.ascended && facts.pacifistAscension) result.push('badge:pacifist-ascent')
  if (facts.amuletObtained && stats.completedWithNoKilling === true) result.push('badge:no-monsters-slain')
  const boughtBags = stats.boughtBags ?? []
  for (const typeId of boughtBags) {
    const badge = BAG_BADGES[typeId]
    if (badge) result.push(badge)
  }
  if (Object.keys(BAG_BADGES).every(typeId => boughtBags.includes(typeId))) result.push('badge:all-bags-bought')

  // `Badges.validateMastery` runs from Tengu's Mask, which is also the only
  // source of `Hero.subClass`; `validateRatmogrify` runs from the Rat King crown.
  if (facts.subclass) result.push(`badge:mastery-${facts.heroClass}`)
  if (facts.armorAbility === 'ratmogrify') result.push('badge:found-ratmogrify')

  // `Badges.validateHazardAssists`: the engine currently records assists from
  // gnoll rockfall only; other upstream hazard sources still need wiring.
  if ((stats.hazardAssistedKills ?? 0) >= 10) result.push('badge:enemy-hazards')
  // `Badges.validateBossSlain` remains clause and `validateHappyEnd` remains clause.
  if (facts.bossRemainsBadgeEarned) result.push('badge:boss-slain-remains')
  if (facts.ascended && facts.carriesRemains) result.push('badge:happy-end-remains')
  if (facts.piranhasKilled >= 6) result.push('badge:piranhas')
  if (facts.grimWeaponKill) result.push('badge:grim-weapon')
  if ((stats.maxCombo ?? 0) >= 10) result.push('badge:mastery-combo')
  if (facts.unlockMage) result.push('badge:unlock-mage')
  if (facts.unlockRogue) result.push('badge:unlock-rogue')
  if (facts.unlockDuelist) result.push('badge:unlock-duelist')
  if (facts.unlockHuntress) result.push('badge:unlock-huntress')
  if (facts.unlockCleric) result.push('badge:unlock-cleric')
  if (facts.heroBuffCount >= 10) result.push('badge:many-buffs')
  // `Badges.validateCatalogBadges` LOCAL block (Badges.java:695-700): all
  // regular potions and scrolls identified this run while the hero is alive.
  // The `!local.contains` half of the upstream condition is the idempotent
  // merge in unlockRunBadges.
  if (facts.heroAlive && facts.allPotionsKnown && facts.allScrollsKnown) {
    result.push('badge:catalog-potions-scrolls')
  }
  return sortBadgeIds([...new Set(result)])
}

/**
 * `Badges.validateChampion`: 1/3/6 active challenges, highest matching badge.
 * The thresholds live in `challenges.ts`; this wrapper only maps the badge id.
 */
export function championBadgeId(activeChallengeCount: number): BadgeId | null {
  if (activeChallengeCount >= 6) return 'badge:champion-3'
  if (activeChallengeCount >= 3) return 'badge:champion-2'
  if (activeChallengeCount >= 1) return 'badge:champion-1'
  return null
}

/** `Badges.validateGamesPlayed` totals, backed by real ranking records. */
export function gamesPlayedBadges(total: number, won: number): readonly BadgeId[] {
  return [10, 25, 50, 200, 1000].flatMap((threshold, index) =>
    total >= threshold || won >= [1, 3, 5, 10, 25][index]!
      ? [`badge:games-played-${index + 1}`]
      : [],
  )
}

/**
 * `Badges.validateBossSlain` / `validateVictory` class-completion badges. These
 * are GLOBAL: they read the persisted global profile and can be evaluated after
 * every run-badge merge.
 */
export function earnedCompletionBadges(profile: BadgeProfile): readonly BadgeId[] {
  const result: BadgeId[] = []
  if (HERO_CLASSES.every(heroClass => profile.unlocked.has(`badge:boss-slain-1-${heroClass}`))) {
    result.push('badge:boss-slain-1-all-classes')
  }
  if (HERO_CLASSES.every(heroClass => profile.unlocked.has(`badge:victory-${heroClass}`))) {
    result.push('badge:victory-all-classes')
  }
  if (SUBCLASSES.every(subclass => profile.unlocked.has(`badge:boss-slain-3-${subclass}`))) {
    result.push('badge:boss-slain-3-all-subclasses')
  }
  // `Badges.validateDeathFromAll`: every individual death badge on the profile.
  if (DEATH_FROM_BADGES.every(id => profile.unlocked.has(id))) result.push('badge:death-from-all')
  return result
}

/* -------------------------------------------------------------------------- */
// Per-run LOCAL badge codec (engine save)
/* -------------------------------------------------------------------------- */

export const RUN_BADGES_COMPONENT = 'engine:badges' as const
export const RUN_BADGES_VERSION = 1 as const

/** Read the persisted per-run LOCAL set, ignoring unknown ids from older saves. */
export function readRunBadges(world: Pick<WorldState, 'systems'>): readonly BadgeId[] {
  const component = world.systems.find(entry => entry.typeId === RUN_BADGES_COMPONENT)
  if (!component || component.version !== RUN_BADGES_VERSION) return []
  const local = component.data.local
  if (!Array.isArray(local)) return []
  return addReplacedBadges(local.filter((id): id is BadgeId => typeof id === 'string' && BADGE_BY_ID.has(id)))
}

/** Build the stable `engine:badges` component for a set of earned LOCAL ids. */
export function runBadgeComponent(ids: readonly BadgeId[]): ComponentState {
  return {
    typeId: RUN_BADGES_COMPONENT,
    version: RUN_BADGES_VERSION,
    data: { local: addReplacedBadges(ids) },
  }
}

/** Save-codec validator used by the bootstrap registry. */
export function validateRunBadgeComponent(component: ComponentState): boolean {
  if (component.typeId !== RUN_BADGES_COMPONENT || component.version !== RUN_BADGES_VERSION) return false
  const local = component.data.local
  return Array.isArray(local)
    && local.every(id => typeof id === 'string' && BADGE_BY_ID.has(id))
    && new Set(local).size === local.length
}

/* -------------------------------------------------------------------------- */
// Explicit gaps
/* -------------------------------------------------------------------------- */

const BAG_BADGES: Readonly<Record<string, BadgeId>> = Object.freeze({
  'item:velvet-pouch': 'badge:bag-bought-velvet-pouch',
  'item:scroll-holder': 'badge:bag-bought-scroll-holder',
  'item:potion-bandolier': 'badge:bag-bought-potion-bandolier',
  'item:magical-holster': 'badge:bag-bought-magical-holster',
})

const IMPLEMENTED = new Set<BadgeId>([
  ...earnedTiers('monsters-slain', 500, MONSTERS),
  ...earnedTiers('gold-collected', 15000, GOLD),
  ...earnedTiers('food-eaten', 50, FOOD),
  ...earnedTiers('items-crafted', 35, CRAFTED),
  ...earnedTiers('level-reached', 30, LEVELS),
  ...earnedTiers('strength-attained', 20, STRENGTH),
  ...earnedTiers('item-level', 15, ITEM_LEVEL),
  'badge:boss-slain-1', 'badge:boss-slain-2', 'badge:boss-slain-3', 'badge:boss-slain-4',
  'badge:enemy-hazards', 'badge:piranhas', 'badge:victory', 'badge:happy-end',
  'badge:boss-slain-remains', 'badge:happy-end-remains', 'badge:no-monsters-slain', 'badge:pacifist-ascent', 'badge:taking-the-mick',
  'badge:grim-weapon', 'badge:unlock-mage', 'badge:unlock-rogue', 'badge:unlock-duelist', 'badge:unlock-huntress', 'badge:unlock-cleric', 'badge:mastery-combo', 'badge:many-buffs',
  'badge:researcher-1', 'badge:researcher-2', 'badge:researcher-3', 'badge:researcher-4', 'badge:researcher-5', 'badge:catalog-one-equipment', 'badge:catalog-potions-scrolls', 'badge:all-rare-enemies', 'badge:rodney', 'badge:victory-random',
  'badge:boss-challenge-1', 'badge:boss-challenge-2', 'badge:boss-challenge-3', 'badge:boss-challenge-4', 'badge:boss-challenge-5',
  'badge:bag-bought-velvet-pouch', 'badge:bag-bought-scroll-holder', 'badge:bag-bought-potion-bandolier', 'badge:bag-bought-magical-holster', 'badge:all-bags-bought',
  'badge:death-from-fire', 'badge:death-from-poison', 'badge:death-from-gas',
  'badge:death-from-hunger', 'badge:death-from-falling', 'badge:death-from-grim-trap',
  'badge:death-from-enemy-magic',
  'badge:death-from-friendly-magic', 'badge:death-from-sacrifice', 'badge:death-from-all',
  'badge:champion-1', 'badge:champion-2', 'badge:champion-3',
  ...HERO_CLASSES.map(heroClass => `badge:boss-slain-1-${heroClass}` as BadgeId),
  ...HERO_CLASSES.map(heroClass => `badge:victory-${heroClass}` as BadgeId),
  ...HERO_CLASSES.map(heroClass => `badge:mastery-${heroClass}` as BadgeId),
  ...SUBCLASSES.map(subclass => `badge:boss-slain-3-${subclass}` as BadgeId),
  'badge:found-ratmogrify',
  'badge:high-score-1', 'badge:high-score-2', 'badge:high-score-3', 'badge:high-score-4', 'badge:high-score-5',
  'badge:games-played-1', 'badge:games-played-2', 'badge:games-played-3', 'badge:games-played-4', 'badge:games-played-5',
  'badge:boss-slain-1-all-classes', 'badge:victory-all-classes', 'badge:boss-slain-3-all-subclasses',
])

const BOSS_CHALLENGE_DEPTHS: Readonly<Record<number, BadgeId>> = Object.freeze({
  [SEWER_BOSS_DEPTH]: 'badge:boss-challenge-1',
  [PRISON_BOSS_DEPTH]: 'badge:boss-challenge-2',
  [CAVES_BOSS_DEPTH]: 'badge:boss-challenge-3',
  [CITY_BOSS_DEPTH]: 'badge:boss-challenge-4',
  25: 'badge:boss-challenge-5',
})

function bossChallengeFailed(facts: BadgeFacts, depth: number): boolean {
  if (facts.stats.bossChallengeFailed?.[String(depth)] === true) return true
  return depth === SEWER_BOSS_DEPTH && facts.stats.bossChallengeQualified === false
}

function bossChallengesEarned(facts: BadgeFacts): BadgeId[] {
  const earned: BadgeId[] = []
  for (const depth of facts.slainBossDepths) {
    const badge = BOSS_CHALLENGE_DEPTHS[depth]
    if (!badge) continue
    if (!bossChallengeFailed(facts, depth)) earned.push(badge)
  }
  return earned
}

function gapReason(id: BadgeId): string {
  const badge = BADGE_BY_ID.get(id)
  if (id === 'badge:boss-challenge-1') return 'Boss 挑战：击败 Goo 时使用了蓄力攻击或水中治疗，挑战失败。'
  if (id === 'badge:boss-challenge-2') return 'Boss 挑战：Tengu 战斗中受到陷阱伤害，挑战失败。'
  if (id === 'badge:boss-challenge-3') return 'Boss 挑战：DM300 过载攻击命中英雄，挑战失败。'
  if (id === 'badge:boss-challenge-4') return 'Boss 挑战：使用武器/法杖/攻击法术直接伤害 Dwarf King，挑战失败。'
  if (id === 'badge:boss-challenge-5') return 'Boss 挑战：未开启 STRONGER_BOSSES 或恶魔血巢未全存活。'
  if (id.startsWith('badge:boss-challenge-')) {
    return 'Boss 挑战条件未满足。'
  }
  if (badge?.type === 'journal') {
    return '图鉴/日志发现状态仍是适配器 JournalProfile，不是引擎权威状态。'
  }
  switch (id) {
    case 'badge:unlock-cleric':
      return '完全净化诅咒装备的条件未记录。'
    case 'badge:mastery-combo':
      return '连击计数器未接入徽章校验（本批不接触 combo）。'
    case 'badge:many-buffs':
      return 'BuffIndicator 图标计数未移植；hero.buffIds 混有内部生存 buff，不能作为等价条件。'
    case 'badge:victory-random':
      return '随机职业/天赋/护甲能力的开局标记未记录。'
    case 'badge:pacifist-ascent':
      return 'AscensionChallenge.qualifiedForPacifist 未记录。'
    case 'badge:taking-the-mick':
      return '最终一击的武器类型与等级归因未记录。'
    case 'badge:death-from-all':
      return '依赖九种死因徽章；死因未接入，因此该汇总徽章不可达。'
    default:
      return '该徽章的上游条件尚未由本引擎记录。'
  }
}

/** Every badge the current batch cannot unlock, with the concrete reason. */
export const BADGE_GAPS: ReadonlyMap<BadgeId, string> = new Map(
  [...BADGE_BY_ID.keys()]
    .filter(id => !IMPLEMENTED.has(id))
    .map(id => [id, gapReason(id)] as const),
)

export function badgeGap(id: BadgeId): string | null {
  return BADGE_GAPS.get(id) ?? null
}

export function isBadgeImplemented(id: BadgeId): boolean {
  return IMPLEMENTED.has(id)
}

export interface BadgeCoverage {
  readonly implemented: number
  readonly total: number
  readonly visibleImplemented: number
  readonly visibleTotal: number
  readonly visibleGaps: readonly { readonly id: BadgeId; readonly title: string; readonly reason: string }[]
}

/** Coverage counts and visible gaps for the badge/statistics pages and tests. */
export function badgeCoverage(): BadgeCoverage {
  const all = [...BADGE_BY_ID.values()]
  const visible = all.filter(badge => badge.type !== 'hidden' && badge.image !== null)
  return {
    implemented: IMPLEMENTED.size,
    total: all.length,
    visibleImplemented: visible.filter(badge => IMPLEMENTED.has(badge.id)).length,
    visibleTotal: visible.length,
    visibleGaps: visible
      .filter(badge => !IMPLEMENTED.has(badge.id))
      .map(badge => ({ id: badge.id, title: badge.title ?? badge.id, reason: BADGE_GAPS.get(badge.id) ?? '未实现' })),
  }
}
