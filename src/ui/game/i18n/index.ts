/*
 * Web UI localization.
 *
 * The catalog is intentionally separate from `messages.ts`: upstream game
 * content is fetched from the pinned Java `.properties` bundles, while this
 * small synchronous catalog covers chrome owned by the Web client. Keeping it
 * synchronous means toolbar labels and modal titles render correctly even
 * before (or without) the async bundle fetch.
 *
 * To add a language, create `<locale>.ts` with the same keys, register it in
 * `UI_CATALOGS`, and call `setUiLocale()` before mounting the app.
 */
import { ref } from 'vue'
import { zhCN, type UiKey } from './zh-CN'
import { zhHant } from './zh-Hant'
import { DEFAULT_UI_LOCALE, isSupportedUiLocale } from './locales'
import type { HeroClass } from '../../../game/contracts'

export type { UiKey }
export type { UiLocale } from './locales'
export { DEFAULT_UI_LOCALE, SUPPORTED_UI_LOCALES, messagesLocaleFor } from './locales'
export type UiParams = Readonly<Record<string, string | number>>

type UiCatalog = Partial<Record<UiKey, string>>

const UI_CATALOGS: Readonly<Record<string, UiCatalog>> = {
  [DEFAULT_UI_LOCALE]: zhCN,
  'zh-Hant': zhHant,
}

/** Reactive so every template/`computed` that called `t()` refreshes on switch. */
export const activeUiLocale = ref(DEFAULT_UI_LOCALE)

export function getUiLocale(): string {
  return activeUiLocale.value
}

export function setUiLocale(locale: string): boolean {
  if (!isSupportedUiLocale(locale) || !Object.hasOwn(UI_CATALOGS, locale)) return false
  activeUiLocale.value = locale
  return true
}

const HERO_CLASS_KEYS = {
  warrior: 'heroName.warrior',
  mage: 'heroName.mage',
  rogue: 'heroName.rogue',
  huntress: 'heroName.huntress',
  duelist: 'heroName.duelist',
  cleric: 'heroName.cleric',
} as const satisfies Record<HeroClass, UiKey>

/** Class name from the active catalog; use instead of the static content map. */
export function heroClassName(heroClass: HeroClass): string {
  return t(HERO_CLASS_KEYS[heroClass])
}

function interpolate(template: string, params?: UiParams): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

/**
 * Look up a Web UI string. Missing translations fall back to Simplified
 * Chinese, so a partially translated locale never renders a raw key.
 */
export function t(key: UiKey, params?: UiParams): string {
  const template = UI_CATALOGS[activeUiLocale.value]?.[key] ?? zhCN[key]
  return interpolate(template, params)
}