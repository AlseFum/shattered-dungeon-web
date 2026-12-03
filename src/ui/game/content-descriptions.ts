/*
 * Item/mob description projection for WndInfoItem, WndInfoMob and the Journal
 * catalog.
 *
 * The pinned zh bundles already contain every `name`/`desc` pair, so this
 * module resolves the definition's `descriptionKey` through the message
 * catalog instead of duplicating ~40 KB of Chinese text in the JS bundle.
 * Upstream `Item.desc()` composes a few descriptions dynamically; those cases
 * (Sandals of Nature growth stages, cursed artifact variants) are modelled
 * here. `WEB_DESCRIPTION_OVERRIDES` keeps the explicitly documented Web slice
 * warnings that have no upstream counterpart.
 *
 * Presentation only: no rules, no item state changes.
 */
import type { ComponentState, ItemState } from '../../game/contracts'
import { BESTIARY_CATALOG_ONLY_MOB_INFO } from '../../game/bestiary'
import { ITEM_DEFINITIONS_BY_ID, MOB_DEFINITIONS_BY_ID } from '../../game/content'
import { SUPPLEMENTAL_MOB_DEFINITIONS } from '../../game/supplemental-content'
import { ITEM_IDS, MOB_IDS } from '../../game/content-ids'
import {
  JOURNAL_DOCUMENT_IDS,
  isJournalPageItem,
  journalPageComponent,
} from '../../game/journal-pages'
import {
  SANDALS_LEVEL_CAP,
  SANDALS_SEED_CHARGE_REQS,
  isSandalsSeedKind,
} from '../../game/artifact-passives'
import { seedPreservation } from '../../game/plants'
import {
  hasMessage,
  hasPinnedMessage,
  messageHtml,
  messageMarkupToHtml,
  messageRawHtml,
  messageRawText,
  messageText,
} from './messages'

// `Thief.carries`: Bandit extends Thief, so both share this key.
const THIEF_CARRIES_KEY = 'actors.mobs.thief.carries'
const ITEM_FALLBACK = '该物品尚未接入上游描述文本。'
const MOB_FALLBACK = '该生物尚未接入固定上游说明。'
const UNKNOWN_FALLBACK = '该条目尚未接入上游描述文本。'

/**
 * Descriptions that intentionally *deviate* from the pinned text because the
 * Web slice is narrower. Keep these close to the feature that owns them; they
 * are the only hand-written item descriptions left.
 */
export const WEB_DESCRIPTION_OVERRIDES: Readonly<Record<string, string>> = Object.freeze({
  'item:chalice-of-blood': '缓慢恢复生命；当前是简化恢复切片，不消耗饥饿。',
  'item:dried-rose': '装备后召唤一个玫瑰幽灵协助战斗。当前是简化幽灵切片。',
  'item:horn-of-plenty': '装备后定期在脚下生成食物。当前是简化食物生成切片。',
  'item:ethereal-chains': '使用后把最近的敌人向英雄拉近。当前是简化拉近切片。',
  'item:master-thieves-armband': '提高金币收益；当前是简化金币加成切片，不包含偷窃机制。',
  'item:alchemists-toolkit': '装备后定期获得炼金能量。当前是简化能量生成切片。',
  'item:unstable-spellbook': '装备后定期产生一张随机卷轴。当前是简化卷轴生成切片。',
  'item:wand-of-living-earth': '大地法杖：用大地之力束缚目标。当前是定身切片，尚不召唤 Rock Guardian。',
  'item:wand-of-warding': '守护法杖：在目标周围生成短时电击结界。当前是结界切片，尚不生成持续守卫单位。',
  'item:wand-of-corruption': '腐化法杖：魅惑活物敌人；Boss/亡灵受到少量伤害。当前是魅惑切片，尚不转换成友方单位。',
  'item:scroll-of-mirror-image': '召唤两个友方镜像，攻击附近敌人。当前是简化镜像切片。',
  'item:ring-of-arcana': '增强武器附魔触发几率；当前接入寒冰附魔。',
})

/** `Items.journal.regionlorepage$<region>` message-suffix per lore document. */
const REGION_LORE_MESSAGE_SUFFIX: Readonly<Record<string, string>> = Object.freeze({
  [JOURNAL_DOCUMENT_IDS.sewersGuard]: 'sewers',
  [JOURNAL_DOCUMENT_IDS.prisonWarden]: 'prison',
  [JOURNAL_DOCUMENT_IDS.cavesExplorer]: 'caves',
  [JOURNAL_DOCUMENT_IDS.cityWarlock]: 'city',
  [JOURNAL_DOCUMENT_IDS.hallsKing]: 'halls',
})

/** Item fields the name/description projections read (list rows carry no instance). */
type ContentItemLike = { readonly level?: number; readonly components?: readonly ComponentState[] }

/** `Document.pageTitle(page)`: pinned `journal.document.<doc>.<page>.title`. */
function journalPageTitle(document: string, page: string): string {
  const key = `journal.document.${document}.${page.toLowerCase()}.title`
  return hasMessage(key) ? messageRawText(key) : page
}

/** Per-region `RegionLorePage` name/desc keys (`Item.desc()` uses the class). */
function regionLoreMessageKey(item: ContentItemLike | undefined, field: 'name' | 'desc'): string | null {
  const components = item?.components
  const suffix = components ? REGION_LORE_MESSAGE_SUFFIX[journalPageComponent({ components })?.document ?? ''] : undefined
  return suffix ? `items.journal.regionlorepage$${suffix}.${field}` : null
}

/** `Item.desc()` name variants (SandalsOfNature `name_<level>`). */
export function contentItemName(typeId: string, item?: ContentItemLike): string | null {
  const definition = ITEM_DEFINITIONS_BY_ID.get(typeId as never)
  if (!definition?.nameKey) return null
  if (typeId === ITEM_IDS.regionLorePage) {
    const key = regionLoreMessageKey(item, 'name')
    if (key && hasMessage(key)) return messageRawText(key)
  }
  if (typeId === ITEM_IDS.sandalsOfNature && item) {
    const level = Math.max(0, Math.min(SANDALS_LEVEL_CAP, Math.trunc(item.level ?? 0)))
    const key = `${definition.nameKey}_${level}`
    if (level > 0 && hasPinnedMessage(key)) return messageRawText(key)
  }
  if (!hasMessage(definition.nameKey)) return null
  return messageRawText(definition.nameKey)
}

function artifactData(item: ItemState | undefined): Record<string, unknown> {
  const component = item?.components.find(entry => entry.typeId === 'content:artifact')
  return (component?.data ?? {}) as Record<string, unknown>
}

/** Upstream `SandalsOfNature.name()`/`desc()` composition. */
function sandalsDescription(item: ItemState): string {
  const level = Math.max(0, Math.min(SANDALS_LEVEL_CAP, Math.trunc(item.level)))
  const parts = [messageRawText(`items.artifacts.sandalsofnature.desc_${level + 1}`)]
  if (item.location.kind === 'equipped') {
    parts.push(messageRawText(item.cursed
      ? 'items.artifacts.sandalsofnature.desc_cursed'
      : 'items.artifacts.sandalsofnature.desc_hint'))
  }
  const data = artifactData(item)
  const seed = data.curSeedEffect
  if (isSandalsSeedKind(seed)) {
    const plant = seed.replace(/-seed$/, '')
    const seedName = messageRawText(`plants.${plant}$seed.name`)
    const charge = SANDALS_SEED_CHARGE_REQS[seed]
    parts.push(messageText('items.artifacts.sandalsofnature.desc_ability', [seedName, charge]))
  }
  const seeds = Array.isArray(data.seeds) ? data.seeds.length : 0
  if (seeds > 0) parts.push(messageText('items.artifacts.sandalsofnature.desc_seeds', [seeds]))
  return parts.join('\n\n')
}

/**
 * Upstream `Item.desc()` chooses `_cursed`/`_worn` variants for a handful of
 * artifacts. Only use a variant when the pinned bundle really defines it.
 */
function variantDescriptionKey(baseKey: string, item?: ItemState): string {
  if (item?.cursed && hasPinnedMessage(`${baseKey}_cursed`)) return `${baseKey}_cursed`
  if (item?.location.kind === 'equipped' && hasPinnedMessage(`${baseKey}_worn`)) return `${baseKey}_worn`
  return baseKey
}

/** Pinned description key for a content id (null when the definition has none). */
export function contentDescriptionKey(typeId: string, item?: ItemState): string | null {
  if (WEB_DESCRIPTION_OVERRIDES[typeId] !== undefined) return null
  if (typeId === ITEM_IDS.sandalsOfNature) return null
  // Catalog-only Bestiary rows have no content definition; their key comes
  // from the upstream catalogue's instantiated-row behaviour.
  const catalogOnly = BESTIARY_CATALOG_ONLY_MOB_INFO[typeId]
  if (catalogOnly) return catalogOnly.descriptionKey
  const itemDefinition = ITEM_DEFINITIONS_BY_ID.get(typeId as never)
  if (itemDefinition?.descriptionKey) return variantDescriptionKey(itemDefinition.descriptionKey, item)
  const mobDefinition = MOB_DEFINITIONS_BY_ID.get(typeId as never)
    ?? SUPPLEMENTAL_MOB_DEFINITIONS[typeId as keyof typeof SUPPLEMENTAL_MOB_DEFINITIONS]
  return mobDefinition?.descriptionKey ?? null
}

/** Plain text for item/mob/journal description panes. Never formats `%` args. */
/**
 * `GuidePage.desc()` / `AlchemyPage.desc()` / `RegionLorePage.desc()`: the base
 * DocumentPage text when the item instance is unavailable (catalog rows carry
 * only a type id), otherwise the page/region-specific pinned text.
 */
function journalPageDescription(typeId: string, item: ItemState | undefined): { key: string; args?: readonly string[] } {
  if (typeId === ITEM_IDS.regionLorePage) {
    const key = regionLoreMessageKey(item, 'desc')
    return key && hasMessage(key) ? { key } : { key: 'items.journal.documentpage.desc' }
  }
  const base = typeId === ITEM_IDS.guidePage ? 'items.journal.guidepage.desc' : 'items.journal.alchemypage.desc'
  const ref = item ? journalPageComponent(item) : null
  if (!ref) return { key: 'items.journal.documentpage.desc' }
  return { key: base, args: [journalPageTitle(ref.document, ref.page)] }
}

/**
 * `GnollExile.description()` appends `desc_passive` while PASSIVE and
 * `desc_aggro` otherwise. A Bestiary row instantiates a fresh (passive) mob, so
 * the passive variant is the correct default; only a live inspect passes state.
 */
const STATE_DESCRIPTION_KEYS: Readonly<Record<string, { readonly passive: string; readonly aggro: string }>> = {
  [MOB_IDS.gnollExile]: { passive: 'actors.mobs.gnollexile.desc_passive', aggro: 'actors.mobs.gnollexile.desc_aggro' },
}

function stateDescriptionTitle(typeId: string, passive: boolean): string | null {
  const variants = STATE_DESCRIPTION_KEYS[typeId]
  const key = passive ? variants?.passive : variants?.aggro
  return key && hasMessage(key) ? messageRawText(key) : null
}

/**
 * Live actor fields a description may need beyond the content definition.
 * `MobState` satisfies this shape; a Journal/Bestiary catalog row has no actor,
 * so those callers omit the argument entirely.
 */
export interface LiveMobDescriptionState {
  readonly typeId: string
  /** `Actor.chars().contains(this)`: destroyed actors are no longer described. */
  readonly active: boolean
  readonly hp: number
  /** `WandOfRegrowth.Lotus.wandLvl`, set by the spawn-time `setLevel`. */
  readonly lotusWandLevel?: number
}

/** `WandOfRegrowth.Lotus.wand_info` in the pinned items bundle. */
const LOTUS_WAND_INFO_KEY = 'items.wands.wandofregrowth$lotus.wand_info'

/**
 * `Math.round(Lotus.seedPreservation()*100)`. Upstream computes
 * `min(1f, 0.40f + 0.04f*wandLvl)` as a float and multiplies by 100 as a float,
 * which `seedPreservation` + `Math.fround` reproduce; Java
 * `Math.round(float)` equals JS `Math.round` for these non-negative values.
 */
export function lotusSeedPreservationPercent(wandLevel: number): number {
  return Math.round(Math.fround(seedPreservation(wandLevel) * 100))
}

/**
 * `Lotus.description()`'s dynamic tail. Upstream appends it only while the
 * lotus is still registered in `Actor.chars()`; a catalog-only row has no
 * actor, so the Journal/Bestiary keeps the static description.
 */
export function lotusDescriptionSuffix(mob: LiveMobDescriptionState | undefined, html = false): string {
  if (!mob || mob.typeId !== MOB_IDS.lotus || !mob.active || mob.hp <= 0) return ''
  const wandLevel = mob.lotusWandLevel ?? 0
  const preservation = lotusSeedPreservationPercent(wandLevel)
  const args = [wandLevel, preservation, preservation] as const
  return `\n\n${html ? messageHtml(LOTUS_WAND_INFO_KEY, args) : messageText(LOTUS_WAND_INFO_KEY, args)}`
}

export function contentDescription(
  typeId: string,
  item?: ItemState,
  passive = true,
  carriedName?: string,
  liveMob?: LiveMobDescriptionState,
): string {
  const override = WEB_DESCRIPTION_OVERRIDES[typeId]
  if (override !== undefined) return override
  if (typeId === ITEM_IDS.sandalsOfNature && item) return sandalsDescription(item)
  if (isJournalPageItem(typeId)) {
    const page = journalPageDescription(typeId, item)
    return hasMessage(page.key) ? messageText(page.key, page.args) : ITEM_FALLBACK
  }
  const key = contentDescriptionKey(typeId, item)
  if (!key) return ITEM_DEFINITIONS_BY_ID.has(typeId as never) ? ITEM_FALLBACK : UNKNOWN_FALLBACK
  if (!hasMessage(key)) {
    return MOB_DEFINITIONS_BY_ID.has(typeId as never) ? MOB_FALLBACK : ITEM_FALLBACK
  }
  const state = stateDescriptionTitle(typeId, passive)
  const base = state ? `${messageRawText(key)}\n\n${state}` : messageRawText(key)
  // `Thief.description()`: append the stolen item's name while carrying it.
  const carried = carriedName ? messageText(THIEF_CARRIES_KEY, [carriedName]) : ''
  return `${base}${carried}${lotusDescriptionSuffix(liveMob)}`
}

/** Same as {@link contentDescription}, with `_emphasis_` rendered as escaped `<em>`. */
export function contentDescriptionHtml(
  typeId: string,
  item?: ItemState,
  passive = true,
  carriedName?: string,
  liveMob?: LiveMobDescriptionState,
): string {
  const override = WEB_DESCRIPTION_OVERRIDES[typeId]
  if (override !== undefined) return messageMarkupToHtml(override)
  if (typeId === ITEM_IDS.sandalsOfNature && item) return messageMarkupToHtml(sandalsDescription(item))
  if (isJournalPageItem(typeId)) {
    const page = journalPageDescription(typeId, item)
    return hasMessage(page.key) ? messageHtml(page.key, page.args) : messageMarkupToHtml(ITEM_FALLBACK)
  }
  const key = contentDescriptionKey(typeId, item)
  if (!key || !hasMessage(key)) return messageMarkupToHtml(contentDescription(typeId, item, passive, carriedName, liveMob))
  const state = stateDescriptionTitle(typeId, passive)
  const base = state ? `${messageRawHtml(key)}\n\n${messageMarkupToHtml(state)}` : messageRawHtml(key)
  const carried = carriedName ? messageHtml(THIEF_CARRIES_KEY, [carriedName]) : ''
  return `${base}${carried}${lotusDescriptionSuffix(liveMob, true)}`
}
