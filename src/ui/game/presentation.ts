import type { ItemState, LogEntry } from '../../game/contracts'
import { EXOTIC_SCROLL_BASE, type ItemAppearance } from '../../game/item-appearance'
import { ITEM_DEFINITIONS_BY_ID } from '../../game/content'
import { contentItemName } from './content-descriptions'
import {
  BLACKSMITH_FAVOR_MESSAGE_KEYS,
  HERO_NAME_MESSAGE_KEYS,
  ITEM_NAME_MESSAGE_KEYS,
  hasMessage,
  messageItemName,
  messageResult,
  messageText,
  reportMissingMessageKey,
  stripMessageMarkup,
  type MessageArg,
  type MessageArgs,
} from './messages'
export type ItemPresentationAction = 'equip' | 'drink' | 'read' | 'eat' | 'use' | 'unequip' | 'zap' | 'scry' | 'throw' | 'shoot'
export interface IconFrame { x: number; y: number; w: number; h: number }

export interface ItemPresentation { name: string; category: string; action?: ItemPresentationAction }

/** Established Web item labels kept for layout/e2e stability; zh keys win otherwise. */
const ITEM_NAME_OVERRIDES: Readonly<Record<string, string>> = Object.freeze({
  'item:worn-shortsword': '破旧短剑',
  'item:cloth-armor': '布甲',
  'item:potion-of-healing': '治疗药水',
  'item:scroll-of-identify': '鉴定卷轴',
  'item:scroll-of-upgrade': '升级卷轴',
  'item:scroll-of-rage': '盛怒卷轴',
  'item:scroll-of-retribution': '复仇卷轴',
  'item:food': '口粮',
  'item:waterskin': '水袋',
  'item:wand-of-magic-missile': '魔弹法杖',
  'item:cape-of-thorns': '荆棘斗篷',
  'item:talisman-of-foresight': '先见护符',
})

const CATEGORY_LABELS: Readonly<Record<string, string>> = Object.freeze({
  weapon: '武器', armor: '护甲', food: '食物', potion: '药水', scroll: '卷轴',
  bag: '容器', quest: '任务', key: '钥匙', wand: '法杖', artifact: '神器',
  trinket: '饰品', ring: '戒指', bomb: '炸弹', runestone: '符文石', spell: '法术',
  journal: '日志',
})

/** Pinned `ac_*` action labels; fallbacks are the labels the Web UI used before. */
const ACTION_MESSAGE_KEYS: Readonly<Record<ItemPresentationAction, string>> = Object.freeze({
  equip: 'items.equipableitem.ac_equip',
  unequip: 'items.equipableitem.ac_unequip',
  drink: 'items.potions.potion.ac_drink',
  read: 'items.scrolls.scroll.ac_read',
  eat: 'items.food.food.ac_eat',
  use: 'items.stones.inventorystone.ac_use',
  zap: 'items.wands.wand.ac_zap',
  scry: 'items.artifacts.talismanofforesight.ac_scry',
  throw: 'items.item.ac_throw',
  shoot: 'items.weapon.spiritbow.ac_shoot',
})

const ACTION_LABEL_FALLBACKS: Readonly<Record<ItemPresentationAction, string>> = Object.freeze({
  equip: '装备', unequip: '卸下', drink: '饮用', read: '阅读', eat: '食用',
  use: '使用', zap: '施放', scry: '侦察', throw: '投掷', shoot: '射箭',
})

export function actionLabel(action: ItemPresentationAction): string {
  const key = ACTION_MESSAGE_KEYS[action]
  return hasMessage(key) ? messageText(key) : ACTION_LABEL_FALLBACKS[action]
}

/** Getter object keeps existing `actionName[action]` template access reactive to load. */
export const actionName: Readonly<Record<ItemPresentationAction, string>> = Object.freeze({
  get equip() { return actionLabel('equip') },
  get unequip() { return actionLabel('unequip') },
  get drink() { return actionLabel('drink') },
  get read() { return actionLabel('read') },
  get eat() { return actionLabel('eat') },
  get use() { return actionLabel('use') },
  get zap() { return actionLabel('zap') },
  get scry() { return actionLabel('scry') },
  get throw() { return actionLabel('throw') },
  get shoot() { return actionLabel('shoot') },
})

/**
 * `Item.name()` projection. The pinned name key wins; established short Web
 * labels and the definition's displayName are the explicit fallbacks. Unknown
 * ids never leak: they render as a generic noun.
 */
export function itemName(typeId: unknown, identified = true, item?: Pick<ItemState, 'components'>): string {
  if (typeof typeId !== 'string') return '物品'
  const definition = ITEM_DEFINITIONS_BY_ID.get(typeId as `${string}:${string}`)
  if (!definition) return '物品'
  if (!identified) return definition.category === 'potion' ? '未鉴定药水' : '未鉴定物品'
  return ITEM_NAME_OVERRIDES[typeId] ?? contentItemName(typeId, item) ?? definition.displayName ?? '物品'
}

/** `items.weapon.enchantments.<class>.name` / `items.armor.glyphs.<class>.name`. */
const ENCHANTMENT_NAMES: Readonly<Record<string, string>> = Object.freeze({
  burning: '烈焰', blocking: '招架', blooming: '繁茂', chilling: '寒霜', crystal: '魔晶',
  kinetic: '恒动', corrupting: '腐化', eldritch: '异质', elastic: '弹性', grim: '死神',
  lucky: '幸运', projecting: '索敌', shocking: '电击', unstable: '紊乱', vampiric: '血饮',
  venomous: '猛毒', vorpal: '锋锐',
})

const GLYPH_NAMES: Readonly<Record<string, string>> = Object.freeze({
  thorns: '荆棘', entanglement: '缠绕', stone: '磐岩', brimstone: '狱火', viscosity: '粘稠',
  sprint: '迅捷', repulsion: '反斥', flow: '流水', camouflage: '迷彩', potential: '潜能', affection: '眷恋', bulk: '臃肿', metabolism: '代谢', displacement: '定相', corrosion: '腐蚀', 'anti-entropy': '反熵', overgrowth: '蔓生', stench: '恶臭', multiplicity: '多重', antimagic: '敌法', guard: '电势', obscurity: '晦暗',
})

/** Enchanted weapons and glyph armor show the prefix in their title upstream. */
function enchantedName(item: ItemState, base: string): string {
  if (!item.identified) return base
  const weapon = item.components.find(component => component.typeId === 'content:weapon')
  const enchantment = weapon?.data.enchantment
  if (typeof enchantment === 'string' && ENCHANTMENT_NAMES[enchantment]) return ENCHANTMENT_NAMES[enchantment] + base
  const armor = item.components.find(component => component.typeId === 'content:armor')
  const glyph = armor?.data.glyph
  if (typeof glyph === 'string' && GLYPH_NAMES[glyph]) return GLYPH_NAMES[glyph] + base
  return base
}

/**
 * Unidentified potions/scrolls/rings use their run's colour/rune/gem name
 * (upstream `Potion.name`, `Scroll.name`, `Ring.name`). The appearance table is
 * presentation-only, so it is passed in rather than read from the engine.
 */
export function appearanceNameKey(typeId: string, appearance: ItemAppearance | null | undefined): string | null {
  if (!appearance) return null
  if (appearance.kind === 'potion') return `items.potions.potion.${appearance.color}`
  if (appearance.kind === 'ring') return `items.rings.ring.${appearance.gem}`
  const rune = appearance.rune.toLowerCase()
  return EXOTIC_SCROLL_BASE[typeId] !== undefined
    ? `items.scrolls.exotic.exoticscroll.${rune}`
    : `items.scrolls.scroll.${rune}`
}

function appearanceName(typeId: string, appearance: ItemAppearance | null | undefined): string | null {
  const key = appearanceNameKey(typeId, appearance)
  if (key === null || !hasMessage(key)) return null
  return stripMessageMarkup(messageText(key))
}

const GLYPH_MESSAGE_IDS: Readonly<Record<string, string>> = Object.freeze({
  sprint: 'swiftness', obscurity: 'obfuscation', 'anti-entropy': 'antientropy',
})
/** Port id `burning` is upstream `Blazing`; the message bundle only has `blazing`. */
const ENCHANTMENT_MESSAGE_IDS: Readonly<Record<string, string>> = Object.freeze({ burning: 'blazing' })
const GLYPH_CURSES: ReadonlySet<string> = new Set(['anti-entropy', 'corrosion', 'displacement', 'metabolism', 'multiplicity', 'stench', 'overgrowth', 'bulk'])

/** `Enchantment.name()` / `Glyph.name()` for the `WndEnchantSelect` options. */
export function affixName(affix: 'enchantment' | 'glyph', id: string): string {
  const messageId = affix === 'enchantment' ? ENCHANTMENT_MESSAGE_IDS[id] ?? id : GLYPH_MESSAGE_IDS[id] ?? id
  const key = affix === 'enchantment'
    ? `items.weapon.enchantments.${messageId}.name`
    : `items.armor.glyphs.${messageId}.name`
  // The bundled `…​.name` strings are item-name templates ("blazing %s",
  // "电势%s"); the affix picker lists the affix itself, not a composed name.
  if (hasMessage(key)) return stripMessageMarkup(messageText(key)).replace(/%s/g, '').trim()
  return (affix === 'enchantment' ? ENCHANTMENT_NAMES[id] : GLYPH_NAMES[id]) ?? id
}

/** `Enchantment.desc()` / `Glyph.desc()` shown by the option's info page. */
export function affixDescription(affix: 'enchantment' | 'glyph', id: string): string {
  const messageId = affix === 'enchantment' ? ENCHANTMENT_MESSAGE_IDS[id] ?? id : GLYPH_MESSAGE_IDS[id] ?? id
  const key = affix === 'enchantment'
    ? `items.weapon.enchantments.${messageId}.desc`
    : `items.armor.glyphs.${messageId}.desc`
  return hasMessage(key) ? stripMessageMarkup(messageText(key)) : ''
}

/** Message key for an identified weapon enchantment or armor glyph/curse. */
export function itemAffixDescriptionKey(item: ItemState): string | null {
  if (!item.identified) return null
  const weapon = item.components.find(component => component.typeId === 'content:weapon')
  const enchantment = weapon?.data.enchantment
  if (typeof enchantment === 'string' && enchantment.length > 0) return `items.weapon.enchantments.${ENCHANTMENT_MESSAGE_IDS[enchantment] ?? enchantment}.desc`
  const glyph = item.components.find(component => component.typeId === 'content:armor')?.data.glyph
  if (typeof glyph !== 'string' || glyph.length === 0) return null
  const id = GLYPH_MESSAGE_IDS[glyph] ?? glyph
  if (item.cursed && GLYPH_CURSES.has(glyph)) return `items.armor.curses.${id}.desc`
  return `items.armor.glyphs.${id}.desc`
}

export function itemPresentation(item: ItemState, appearance?: ItemAppearance | null): ItemPresentation {
  const definition = ITEM_DEFINITIONS_BY_ID.get(item.typeId)
  if (!definition) return { name: '未鉴定的物品', category: '物品' }
  const category = CATEGORY_LABELS[definition.category] ?? '物品'
  const raw = definition.defaultAction ?? (definition.equipmentSlot ? 'equip' : undefined)
  const supported = raw && (Object.keys(ACTION_MESSAGE_KEYS) as string[]).includes(raw)
    ? raw as ItemPresentationAction
    : undefined
  let action = supported
  // Talisman: equip first, then scry (`Artifact.actions` + `defaultAction()`).
  if (action === 'scry' && item.location.kind !== 'equipped') action = 'equip'
  if (action === 'equip' && item.location.kind === 'equipped') action = 'unequip'
  const hiddenName = item.identified ? null : appearanceName(item.typeId, appearance)
  return { name: hiddenName ?? enchantedName(item, itemName(item.typeId, item.identified, item)), category, ...(action ? { action } : {}) }
}

function itemLabel(typeId: unknown, identified = true): string {
  return itemName(typeId, identified)
}

export interface LogContext {
  /** Upstream `Messages.titleCase(hero.name())`, used by quest dialogue `%s`. */
  readonly heroName?: string
}

const DEFAULT_HERO_NAME = '英雄'

/**
 * Named engine log args -> positional upstream format args. Only keys with a
 * placeholder need an entry; keys without `%` ignore the returned array.
 */
function messageArgs(key: string, a: Record<string, unknown>, context?: LogContext): readonly MessageArg[] {
  if (HERO_NAME_MESSAGE_KEYS.has(key)) return [context?.heroName ?? DEFAULT_HERO_NAME]
  if (BLACKSMITH_FAVOR_MESSAGE_KEYS.has(key)) return [Number(a.favor ?? a.cost ?? 0)]
  if (ITEM_NAME_MESSAGE_KEYS.has(key)) return [messageItemName(a.toTypeId)]
  if (key === 'items.quest.darkgold.you_now_have') return [Number(a.total ?? 0)]
  // `CursedWand` ondeath names the origin item: "你死于自己的%s。"
  if (key === 'items.wands.cursedwand.ondeath') return [messageItemName(a.originTypeId)]
  // `scenes.gamescene.descend` = "你降入了地牢的第%d层。"
  if (key === 'scenes.gamescene.descend') return [Number(a.depth ?? 1)]
  return []
}

/**
 * Format an upstream message key emitted in `LogEntry.args.messageKey`.
 * Missing bundles fall back to the engine's already-localized `text` payload
 * when present; otherwise the key is shown and recorded.
 */
function catalogLogText(key: string, a: Record<string, unknown>, context?: LogContext): string {
  const result = messageResult(key, messageArgs(key, a, context))
  if (result.status === 'ok' || result.status === 'fallback') return stripMessageMarkup(result.text)
  if (typeof a.text === 'string' && a.text.length > 0) return stripMessageMarkup(a.text)
  // Missing: the contract is that the key itself is visible.
  if (result.status === 'missing') return key
  // Formatting error: mirror Messages.format, which returns the raw string.
  return stripMessageMarkup(result.text)
}

/** Format a pinned key, or keep the explicit Web fallback when it is absent. */
function messageOr(key: string, args: MessageArgs, fallback: string): string {
  const result = messageResult(key, args)
  return result.status === 'ok' || result.status === 'fallback' ? stripMessageMarkup(result.text) : fallback
}

/** True when a description still contains an unfilled `%s`/`%d` conversion. */
function hasUnfilledFormat(text: string): boolean {
  return /%(?:\d+\$)?[-#+ 0,(<]*\d*(?:\.\d+)?[a-zA-Z]/.test(text)
}

/**
 * Lead copy for a `confirmation` selection request. Returns `null` when the
 * key has no zh bundle entry (custom engine request keys keep their existing
 * presentation copy) or needs args the request does not carry.
 */
export function confirmationLeadText(messageKey: string): string | null {
  if (!hasMessage(messageKey)) return null
  const result = messageResult(messageKey)
  if (result.status === 'fallback') return stripMessageMarkup(result.text)
  if (result.status !== 'ok') return null
  const text = stripMessageMarkup(result.text)
  // A confirmation request never carries format args; showing `%d` would leak
  // an engine key detail. Fall back to the caller's built-in copy instead.
  return hasUnfilledFormat(text) ? null : text
}

export function logText(entry: LogEntry, context?: LogContext) {
  const a = entry.args
  const explicitKey = typeof a.messageKey === 'string' ? a.messageKey : null
  if (explicitKey) return catalogLogText(explicitKey, a, context)
  const actor = a.actorId === 1 ? '你' : '生物'
  const target = a.targetId === 1 ? '你' : '目标'
  if (entry.messageKey === 'engine.attack') return a.stage === 'windup' ? `Goo 正在蓄力（${a.pumpedUp}）！` : a.hit === false ? `${actor}的攻击落空了。` : a.surprised === true ? `你伏击了${target}！` : `${actor}击中了${target}。`
  if (entry.messageKey === 'engine.damage') return `${target}受到 ${a.amount ?? 0} 点伤害${Number(a.absorbed) > 0 ? `，护盾吸收 ${a.absorbed} 点` : ''}。`
  if (entry.messageKey === 'engine.heal') return `${target}恢复了 ${a.amount ?? 0} 点生命。`
  if (entry.messageKey === 'engine.open') return '你打开了箱子。'
  if (entry.messageKey === 'engine.death') return a.actorId === 1 ? '你倒下了。' : '敌人被击败了。'
  if (entry.messageKey === 'engine.log' && a.action === 'search') return '你搜索了周围。'
  if (entry.messageKey === 'engine.log' && a.action === 'wait') return '你稍作等待。'
  if (entry.messageKey === 'engine.log' && a.action === 'level-up') return messageOr('actors.hero.hero.level_up', [], `你升到了 ${a.level} 级！`)
  if (entry.messageKey === 'engine.log' && a.action === 'swarm-split') return '蝇群分裂了！'
  if (entry.messageKey === 'engine.log' && a.action === 'rage') return messageOr('items.scrolls.scrollofrage.roar', [], '卷轴产生的激怒咆哮在地牢中回荡！')
  if (entry.messageKey === 'engine.log' && a.action === 'retribution') return messageOr('items.scrolls.scrollofretribution.blast', [], '强大的魔力从卷轴中爆发！')
  if (entry.messageKey === 'engine.log' && a.action === 'shopkeeper-talk' && typeof a.text === 'string') return a.text
  if (entry.messageKey === 'engine.log' && a.action === 'trap') {
    return a.typeId === 'trap:chilling' ? '寒冰陷阱释放出刺骨的寒气！' : a.typeId === 'trap:toxic' ? '毒气陷阱喷出毒雾！' : a.typeId === 'trap:ooze' ? '软泥陷阱溅出腐蚀性软泥！' : a.typeId === 'trap:teleportation' ? '传送陷阱将你抛向别处！' : a.typeId === 'trap:alarm' ? '警报声响起，附近的怪物被惊动了！' : '你触发了一个陷阱！'
  }
  if (entry.messageKey === 'engine.level') return a.action === 'boss-slain-unsealed' ? '首领已被击败，楼层封锁解除。' : a.action === 'slice-complete' ? '下水道实验切片已完成。' : a.action === 'victory' ? '你带着 Yendor 护符结束了远征。' : messageOr('scenes.gamescene.descend', [Number(a.depth ?? 1)], `你进入了第 ${a.depth ?? '?'} 层。`)
  if (entry.messageKey === 'engine.item') {
    if (a.action === 'eat') return `你吃掉了${itemLabel(a.typeId)}。`
    if (a.action === 'drink') return `你喝下了${itemLabel(a.typeId, a.identified !== false)}。`
    if (a.action === 'identify') return `你认出了这是${itemLabel(a.typeId, true)}。`
    if (a.action === 'throw') return `你投出了${itemLabel(a.typeId, true)}。`
    if (a.action === 'boomerang-catch') return `你接住了返回的${itemLabel(a.typeId, true)}。`
    if (a.action === 'boomerang-return') return `${itemLabel(a.typeId, true)}飞回了投掷位置。`
    if (a.action === 'shoot') return `你射出了${itemLabel(a.typeId, true)}。`
    if (a.action === 'thief-steal') return `窃贼偷走了你的${itemLabel(a.typeId, true)}！`
    if (a.action === 'thief-escape') return `窃贼带着${itemLabel(a.typeId, true)}逃走了。`
    if (a.action === 'thief-drop') return `窃贼掉落了${itemLabel(a.typeId, true)}。`
    if (a.action === 'mimic-steal') return `宝箱怪吞下了你的${itemLabel(a.typeId, true)}！`
    if (a.action === 'mimic-escape') return `宝箱怪带着${itemLabel(a.typeId, true)}逃走了。`
    if (a.action === 'mimic-drop') return `宝箱怪吐出了${itemLabel(a.typeId, true)}。`
    if (a.action === 'transmute') return `${itemLabel(a.fromTypeId, true)}在卷轴的作用下变成了${itemLabel(a.toTypeId, true)}。`
    return ({ pickup: '你拾起了物品。', give: '获得物品（开发）。', equip: '装备已穿戴。', unequip: '装备已卸下。', consume: '你使用了物品。', upgrade: '物品已升级。', 'read-select': '请选择卷轴的作用目标。', drop: '有物品落在地上。' } as Record<string,string>)[String(a.action)] ?? '物品状态发生变化。'
  }
  if (entry.messageKey === 'engine.buff' && a.action === 'food-eaten') return '饥饿感减轻了。'
  if (entry.messageKey === 'engine.buff' && a.action === 'mimic-reveal') return messageOr('actors.mobs.mimic.reveal', [], '宝箱怪现形了！')
  if (entry.messageKey === 'engine.buff' && a.action === 'necromancer-summon') return '死灵法师召唤了一具骷髅！'
  if (entry.messageKey === 'engine.buff' && a.action === 'brute-rage') return '蛮兵狂怒了！'
  if (entry.messageKey === 'engine.buff' && a.action === 'hunger-hungry') return messageOr('actors.buffs.hunger.onhungry', [], '你饿了。')
  if (entry.messageKey === 'engine.buff' && a.action === 'hunger-starving') return messageOr('actors.buffs.hunger.onstarving', [], '你正在挨饿！')
  // Static synthetic keys live in `MESSAGE_FALLBACKS` (messages.ts), so the
  // fallback list has exactly one home.
  const fallback = messageResult(entry.messageKey)
  if (fallback.status === 'fallback') return stripMessageMarkup(fallback.text)
  // No catalog entry and no synthetic presentation entry: never invent text.
  reportMissingMessageKey(entry.messageKey)
  return entry.messageKey
}
export const differences = [
  '已接入魔弹法杖的充能/施放/目标选择、白色像素飞弹、命中溅射与 zap 音效；神器、戒指、饰品、炸弹、符文石与法术类别均已接入基础规则（戒指加成、饰品等级、连锁爆炸、卷轴与法杖法术各有独立模块），部分单品的跨装备/跨天赋联动仍是缺口；背包已按容器分页。',
  '已接入相邻移动插值、多种精灵的待机/行走/攻击/死亡帧、朝向与生命变化飘字，可在设置关闭并跟随系统减少动态效果偏好；展示仍自动确认屏障，尚未还原完整攻击结算时序、特殊变体与粒子。音频已接入移动、受击、死亡、金币、开箱、充能、法杖 zap 等 60 余种音效与逐武器命中音色，音高与部分界面音效未复刻。规则与无头适配器使用相同命令/确认流程。',
  '下水道已接入固定种子地形变体、水岸、墙体和门的邻接拼接及升起层；尚未还原自定义特殊层贴图、完整墙体遮挡、动态水纹与完整迷雾；内部墙已按左右半格遮暗。',
  '点击按格子命中；四方向键盘输入，无持续行走或捏合缩放。',
  '普通层的 21 种特殊房与 12 种秘密房已移植（含队列、6/3/1 选择与区域预算），但只在实验入口生成，严格 createGame 不生成；完整物品池与部分怪物能力仍是缺口；普通层不保证与原版同种子相同。',
  '陷阱、搜索秘密门、水袋、天赋、背包路由与附魔均已接入；OutfitKit 护甲袋仍未移植，投掷的粘性回收与特殊弹道未完成。',
  '已接入饥饿、恢复与战士印记护盾；部分消息和物品说明仍不完整。实验版数据不代表完整原版规则验收。',
  '当前使用浏览器 localStorage 保存 Web 存档，不兼容原版 Java 存档。',
]
