/*
 * HeroSelectScene presentation data.
 *
 * Class order follows HeroClass.values(): WARRIOR, MAGE, ROGUE, HUNTRESS,
 * DUELIST, CLERIC. Short descriptions are the pinned Chinese
 * actors.hero.heroclass.<class>_desc_short strings (underscores mark the
 * upstream RenderedTextBlock emphasis). Kits mirror the starter kits already
 * implemented by src/game/content.ts.
 */
import type { HeroClass } from '../../game/contracts'
import { CHALLENGE_DEFINITIONS, CHALLENGE_NAME_IDS, type ChallengeNameId } from '../../game/challenges'
import { parseDungeonSeed } from '../../game/seed-code'
import { hasMessage, messageRawText, messageText } from './messages'
import { heroClassName, t, type UiKey } from './i18n'

export const HERO_SELECT_ORDER: readonly HeroClass[] = ['warrior', 'mage', 'rogue', 'huntress', 'duelist', 'cleric']

export interface HeroSelectInfo {
  readonly name: string
  readonly shortDesc: string
  readonly kit: string
}

const HERO_SELECT_FALLBACK: Readonly<Record<HeroClass, HeroSelectInfo>> = {
  warrior: {
    name: '战士',
    shortDesc: '战士用他的_破损纹章_生成护盾以额外减免伤害。纹章可以在护甲之间转移，并且可以_携带一级升级_。',
    kit: '破旧短剑 · 投石 ×3 · 布甲（战士印记）',
  },
  mage: {
    name: '法师',
    shortDesc: '法师是一位奥术专家，开局持有一根强于法杖的_魔杖_。魔杖可以灌注法师找到的_任何法杖_。',
    kit: '法师魔杖（魔弹） · 升级卷轴',
  },
  rogue: {
    name: '盗贼',
    shortDesc: '盗贼能借助他的_暗影斗篷_来躲避和偷袭敌人。他还可以从更远的距离_探测秘密与陷阱_。',
    kit: '匕首 · 暗影斗篷 · 飞刀 ×3',
  },
  huntress: {
    name: '女猎手',
    shortDesc: '女猎手精通投掷武器，并且具有一把能无限射击的_灵能弓_。女猎手可以穿过高草丛而_不将其践踏成草地_。',
    kit: '镶钉手套 · 灵弓',
  },
  duelist: {
    name: '决斗家',
    shortDesc: '决斗家是一名武器大师，她能够用武器使出_独特的武技_。使出的武技_依不同武器而异_。',
    kit: '刺剑 · 飞刺 ×2 · 力量药水',
  },
  cleric: {
    name: '牧师',
    shortDesc: '牧师是一名使用其独特的_神圣法典_引导神圣魔法的神圣施法者。其能通过天赋_学习并升级法术_。',
    kit: '权杖 · 圣典',
  },
}

/** Resolve at call time so the hero-select scene follows a locale switch. */
export function heroSelectInfo(heroClass: HeroClass, label?: string): HeroSelectInfo {
  const fallback = HERO_SELECT_FALLBACK[heroClass]
  const descriptionKey = `actors.hero.heroclass.${heroClass}_desc_short`
  return {
    name: label ?? heroClassName(heroClass),
    shortDesc: hasMessage(descriptionKey) ? messageRawText(descriptionKey) : fallback.shortDesc,
    kit: t(`heroSelect.kit.${heroClass}` as UiKey),
  }
}

export function heroSplashPath(heroClass: HeroClass): string {
  return `assets/splashes/${heroClass}.jpg`
}

/**
 * WndChallenges checkbox labels in `Challenges.NAME_IDS` order
 * (assets/messages/misc/misc.properties challenges.* names).
 */
export const CHALLENGE_SELECT_NAMES: Readonly<Record<ChallengeNameId, string>> = {
  champion_enemies: '敌意冠军',
  stronger_bosses: '更强的Boss',
  no_food: '节食',
  no_armor: '以信为甲',
  no_healing: '恐药症',
  no_herbalism: '贫瘠之地',
  swarm_intelligence: '虫群智慧',
  darkness: '深入黑暗',
  no_scrolls: '禁忌符文',
}

/**
 * Runtime effects wired in the current phase. The other four challenge bits are
 * pure-rule only, so the hero-select window disables them instead of applying a
 * score multiplier for a rule with no effect.
 */
export const IMPLEMENTED_CHALLENGE_IDS: ReadonlySet<ChallengeNameId> = new Set<ChallengeNameId>([
  'no_food', 'no_armor', 'no_healing', 'no_scrolls',
])

/** Hero-select rows in upstream `WndChallenges` order. */
export const CHALLENGE_SELECT_ROWS = CHALLENGE_NAME_IDS.map(nameId => {
  const definition = CHALLENGE_DEFINITIONS.find(entry => entry.nameId === nameId)!
  return Object.freeze({
    nameId,
    bit: definition.bit,
    implemented: IMPLEMENTED_CHALLENGE_IDS.has(nameId),
  })
})

/** Upstream `challenges.<name>` text, with the Web fallback before load. */
export function challengeSelectName(nameId: ChallengeNameId): string {
  const key = `challenges.${nameId}`
  return hasMessage(key) ? messageText(key) : CHALLENGE_SELECT_NAMES[nameId]
}

/** New-game seed when no custom seed is set. Java long decimal, browser CSPRNG. */
export function randomDungeonSeed(): string {
  const words = new Uint32Array(2)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(words)
  } else {
    words[0] = Math.floor(Math.random() * 0x100000000)
    words[1] = Math.floor(Math.random() * 0x100000000)
  }
  const raw = (BigInt(words[0]!) << 32n) | BigInt(words[1]!)
  return BigInt.asIntN(64, raw).toString(10)
}

/** Custom seed validation: signed decimal or upstream @@@-@@@-@@@ code. */
export function normalizeDungeonSeed(input: string): string | null {
  return parseDungeonSeed(input)
}
/** Render upstream `_emphasis_` markers without trusting arbitrary HTML. */
export function emphasisHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
  return escaped.replace(/_([^_]+)_/g, '<em>$1</em>')
}
