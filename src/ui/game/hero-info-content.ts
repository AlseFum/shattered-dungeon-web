/*
 * WndHeroInfo content tables from the pinned upstream HeroClass / HeroSubClass
 * / ArmorAbility definitions and actors_zh.properties. Text is resolved at
 * runtime through the message catalog so the window always reads the same
 * bundle as the rest of the port.
 */
import type { ArmorAbilityId, HeroClass, SubclassId } from '../../game/contracts'
import { ARMOR_ABILITY_COST, ARMOR_ABILITIES_BY_HERO_CLASS } from '../../game/class-armor'
import { interfaceIcon, type WindowIconSpec } from './window-icons'

export interface HeroInfoClassContent {
  readonly titleKey: string
  readonly descKey: string
  readonly tabIcon: WindowIconSpec
  readonly paragraphIcons: readonly WindowIconSpec[]
}

const item = (typeId: string): WindowIconSpec => ({ kind: 'item', typeId })

export const HERO_INFO_CLASSES: Readonly<Record<HeroClass, HeroInfoClassContent>> = Object.freeze({
  warrior: Object.freeze({
    titleKey: 'actors.hero.heroclass.warrior',
    descKey: 'actors.hero.heroclass.warrior_desc',
    tabIcon: item('item:broken-seal'),
    paragraphIcons: Object.freeze([item('item:broken-seal'), item('item:worn-shortsword'), item('item:scroll-of-identify')]),
  }),
  mage: Object.freeze({
    titleKey: 'actors.hero.heroclass.mage',
    descKey: 'actors.hero.heroclass.mage_desc',
    tabIcon: item('item:mages-staff'),
    paragraphIcons: Object.freeze([item('item:mages-staff'), item('item:wand-of-magic-missile'), item('item:scroll-of-identify')]),
  }),
  rogue: Object.freeze({
    titleKey: 'actors.hero.heroclass.rogue',
    descKey: 'actors.hero.heroclass.rogue_desc',
    tabIcon: item('item:cloak-of-shadows'),
    paragraphIcons: Object.freeze([item('item:cloak-of-shadows'), interfaceIcon('stairs'), item('item:dagger'), item('item:scroll-of-identify')]),
  }),
  huntress: Object.freeze({
    titleKey: 'actors.hero.heroclass.huntress',
    descKey: 'actors.hero.heroclass.huntress_desc',
    tabIcon: item('item:spirit-bow'),
    paragraphIcons: Object.freeze([item('item:spirit-bow'), interfaceIcon('grass'), item('item:gloves'), item('item:scroll-of-identify')]),
  }),
  duelist: Object.freeze({
    titleKey: 'actors.hero.heroclass.duelist',
    descKey: 'actors.hero.heroclass.duelist_desc',
    tabIcon: item('item:rapier'),
    paragraphIcons: Object.freeze([item('item:rapier'), item('item:warhammer'), item('item:throwing-spike'), item('item:scroll-of-identify')]),
  }),
  cleric: Object.freeze({
    titleKey: 'actors.hero.heroclass.cleric',
    descKey: 'actors.hero.heroclass.cleric_desc',
    tabIcon: item('item:holy-tome'),
    paragraphIcons: Object.freeze([item('item:holy-tome'), interfaceIcon('talent'), item('item:cudgel'), item('item:scroll-of-identify')]),
  }),
})

export const HERO_SUBCLASSES: Readonly<Record<HeroClass, readonly SubclassId[]>> = Object.freeze({
  warrior: Object.freeze(['berserker', 'gladiator'] as const),
  mage: Object.freeze(['battlemage', 'warlock'] as const),
  rogue: Object.freeze(['assassin', 'freerunner'] as const),
  huntress: Object.freeze(['sniper', 'warden'] as const),
  duelist: Object.freeze(['champion', 'monk'] as const),
  cleric: Object.freeze(['priest', 'paladin'] as const),
})

export interface ArmorAbilityInfo {
  readonly id: ArmorAbilityId
  readonly heroClass: HeroClass
  /** actors.hero.abilities.<class>.<slug>.* */
  readonly slug: string
  readonly fallbackName: string
}

const ability = (heroClass: HeroClass, id: ArmorAbilityId, slug: string, fallbackName: string): ArmorAbilityInfo =>
  Object.freeze({ id, heroClass, slug, fallbackName })

export const ARMOR_ABILITY_INFO: Readonly<Record<ArmorAbilityId, ArmorAbilityInfo>> = Object.freeze({
  'heroic-leap': ability('warrior', 'heroic-leap', 'heroicleap', '英勇之跃'),
  shockwave: ability('warrior', 'shockwave', 'shockwave', '震波'),
  endure: ability('warrior', 'endure', 'endure', '坚忍'),
  'elemental-blast': ability('mage', 'elemental-blast', 'elementalblast', '元素风暴'),
  'wild-magic': ability('mage', 'wild-magic', 'wildmagic', '狂野魔法'),
  'warp-beacon': ability('mage', 'warp-beacon', 'warpbeacon', '传送信标'),
  'smoke-bomb': ability('rogue', 'smoke-bomb', 'smokebomb', '烟雾弹'),
  'death-mark': ability('rogue', 'death-mark', 'deathmark', '死亡标记'),
  'shadow-clone': ability('rogue', 'shadow-clone', 'shadowclone', '暗影分身'),
  'spectral-blades': ability('huntress', 'spectral-blades', 'spectralblades', '幽灵之刃'),
  'natures-power': ability('huntress', 'natures-power', 'naturespower', '自然之力'),
  'spirit-hawk': ability('huntress', 'spirit-hawk', 'spirithawk', '灵鹰'),
  challenge: ability('duelist', 'challenge', 'challenge', '挑战'),
  'elemental-strike': ability('duelist', 'elemental-strike', 'elementalstrike', '元素打击'),
  feint: ability('duelist', 'feint', 'feint', '虚招'),
  'ascended-form': ability('cleric', 'ascended-form', 'ascendedform', '升华形态'),
  trinity: ability('cleric', 'trinity', 'trinity', '三位一体'),
  'power-of-many': ability('cleric', 'power-of-many', 'powerofmany', '众志成城'),
  // Ratmogrify is a special Rat King reward, not one of the six class lists.
  ratmogrify: ability('cleric', 'ratmogrify', 'ratmogrify', '鼠化术'),
})

export function classArmorAbilities(heroClass: HeroClass): readonly ArmorAbilityId[] {
  return ARMOR_ABILITIES_BY_HERO_CLASS[heroClass] ?? []
}

export function armorAbilityCost(id: ArmorAbilityId): number {
  return ARMOR_ABILITY_COST[id] ?? 35
}

/** `_emphasis_` markers to safe HTML, with the upstream `_-_` bullet kept. */
export function heroInfoHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/^_-_/gm, '•')
  return escaped.replace(/_([^_]+)_/g, '<em>$1</em>')
}

export function classParagraphs(text: string): readonly string[] {
  return text.split('\n\n')
}
