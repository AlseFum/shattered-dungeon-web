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
import { zhCN, type UiKey } from './zh-CN'

export type { UiKey }
export type UiParams = Readonly<Record<string, string | number>>

type UiCatalog = Partial<Record<UiKey, string>>

export interface UiLocale {
  readonly code: string
  readonly label: string
}

const UI_CATALOGS: Readonly<Record<string, UiCatalog>> = {
  'zh-CN': zhCN,
}

export const DEFAULT_UI_LOCALE = 'zh-CN'

export const SUPPORTED_UI_LOCALES: readonly UiLocale[] = Object.freeze([
  Object.freeze({ code: 'zh-CN', label: '简体中文' }),
])

let activeLocale = DEFAULT_UI_LOCALE

export function getUiLocale(): string {
  return activeLocale
}

export function setUiLocale(locale: string): boolean {
  if (!Object.hasOwn(UI_CATALOGS, locale)) return false
  activeLocale = locale
  return true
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
  const template = UI_CATALOGS[activeLocale]?.[key] ?? zhCN[key]
  return interpolate(template, params)
}