/*
 * Locale descriptors shared by the UI catalog switcher, the settings store and
 * the upstream `.properties` loader. Kept dependency-free so adapters can
 * validate a stored locale without pulling in Vue or a catalog.
 */
export interface UiLocale {
  readonly code: string
  /** Autonym shown in the language picker. */
  readonly label: string
  /** Suffix of the pinned `assets/messages/<bundle>/<bundle>_<suffix>.properties`. */
  readonly messagesLocale: string
}

export const DEFAULT_UI_LOCALE = 'zh-CN'

export const SUPPORTED_UI_LOCALES: readonly UiLocale[] = Object.freeze([
  Object.freeze({ code: 'zh-CN', label: '简体中文', messagesLocale: 'zh' }),
  Object.freeze({ code: 'zh-Hant', label: '繁體中文', messagesLocale: 'zh-hant' }),
])

export function isSupportedUiLocale(locale: string): boolean {
  return SUPPORTED_UI_LOCALES.some(entry => entry.code === locale)
}

export function messagesLocaleFor(locale: string): string {
  return SUPPORTED_UI_LOCALES.find(entry => entry.code === locale)?.messagesLocale ?? 'zh'
}
