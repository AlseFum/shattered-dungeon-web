/**
 * Web persistence for the settings the browser port actually implements from
 * the pinned `SPDSettings` (commit 57a4e06a…):
 *
 * - audio: `KEY_MUSIC`, `KEY_MUSIC_VOL`, `KEY_SOUND_FX`, `KEY_SFX_VOL`
 *   (SPDSettings.java L367-L410). Volumes are the upstream 0..10 slider values;
 *   the audio adapter receives `(value / 10)^2` like `Music.volume(value*value/100f)`.
 * - display: `KEY_GRID` (SPDSettings.java L96-L103) plus the Web presentation
 *   toggle for animation vs. static rendering (the browser equivalent of the
 *   upstream motion preference; the Java game always animates).
 *
 * This module is presentation infrastructure only: it never imports the engine,
 * never touches the gameplay RNG or world state, and lives outside `src/game`.
 *
 * Storage contract (`shattered-dungeon-web:settings:v1`):
 * {
 *   "version": 1,
 *   "musicEnabled": boolean,
 *   "musicVolume": integer 0..10,
 *   "soundEnabled": boolean,
 *   "soundVolume": integer 0..10,
 *   "motionMode": "auto" | "off",
 *   "grid": boolean,
 *   "lastDaily": integer >= 0,
 *   "locale": "zh-CN" | "zh-Hant"
 * }
 *
 * Corrupt JSON, an unknown version or invalid individual fields fall back to
 * the defaults below instead of throwing. Invalid fields are repaired one by
 * one so a single bad slider does not discard every valid preference.
 */

import { DEFAULT_UI_LOCALE, isSupportedUiLocale } from '../ui/game/i18n/locales'

export const SETTINGS_STORAGE_KEY = 'shattered-dungeon-web:settings:v1'
export const SETTINGS_VERSION = 1 as const

export type MotionMode = 'auto' | 'off'

export interface WebGameSettings {
  readonly musicEnabled: boolean
  /** `SPDSettings.musicVol`: integer 0..10. */
  readonly musicVolume: number
  readonly soundEnabled: boolean
  /** `SPDSettings.SFXVol`: integer 0..10. */
  readonly soundVolume: number
  readonly motionMode: MotionMode
  /** Web `visual_grid` projection: boolean instead of upstream -1..2. */
  readonly grid: boolean
  /** `SPDSettings.lastDaily()`: UTC midnight of the latest daily start, 0 when never. */
  readonly lastDaily: number
  /** UI catalog code; the matching message bundles are loaded by `GameApp`. */
  readonly locale: string
}

export interface SettingsStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface SettingsLoadResult {
  readonly settings: WebGameSettings
  /** True when at least one stored field was invalid and was replaced. */
  readonly repaired: boolean
  /** Human-readable explanation for a repair or unavailable storage. */
  readonly error: string | null
}

export type SettingsSaveResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export const DEFAULT_GAME_SETTINGS: WebGameSettings = Object.freeze({
  musicEnabled: true,
  musicVolume: 10,
  soundEnabled: true,
  soundVolume: 10,
  motionMode: 'auto',
  grid: false,
  lastDaily: 0,
  locale: DEFAULT_UI_LOCALE,
})

/** `SPDSettings.musicVol`/`SFXVol` bounds. */
export const SETTINGS_VOLUME_MIN = 0
export const SETTINGS_VOLUME_MAX = 10

function defaultStorage(): SettingsStorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

/** Upstream `value*value/100f` for the 0..10 sliders; non-finite input is 0. */
export function volumeGain(volume: number): number {
  if (!Number.isFinite(volume)) return 0
  const clamped = Math.max(SETTINGS_VOLUME_MIN, Math.min(SETTINGS_VOLUME_MAX, volume))
  return (clamped / 10) ** 2
}

interface NormalizedSettings {
  readonly settings: WebGameSettings
  readonly repaired: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeBoolean(value: unknown, fallback: boolean): { value: boolean; repaired: boolean } {
  return typeof value === 'boolean'
    ? { value, repaired: false }
    : { value: fallback, repaired: true }
}

function normalizeVolume(value: unknown, fallback: number): { value: number; repaired: boolean } {
  if (typeof value !== 'number' || !Number.isFinite(value)) return { value: fallback, repaired: true }
  const clamped = Math.max(SETTINGS_VOLUME_MIN, Math.min(SETTINGS_VOLUME_MAX, Math.round(value)))
  return { value: clamped, repaired: clamped !== value }
}

function normalizeLastDaily(value: unknown, fallback: number): { value: number; repaired: boolean } {
  if (typeof value !== 'number' || !Number.isFinite(value)) return { value: fallback, repaired: true }
  const clamped = Math.max(0, Math.floor(value))
  return { value: clamped, repaired: clamped !== value }
}

function normalizeMotion(value: unknown, fallback: MotionMode): { value: MotionMode; repaired: boolean } {
  return value === 'auto' || value === 'off' ? { value, repaired: false } : { value: fallback, repaired: true }
}

/** A missing locale predates this field; keep it quiet. Unknown values repair. */
function normalizeLocale(value: unknown, fallback: string): { value: string; repaired: boolean } {
  if (value === undefined) return { value: fallback, repaired: false }
  if (typeof value === 'string' && isSupportedUiLocale(value)) return { value, repaired: false }
  return { value: fallback, repaired: true }
}

/**
 * Validates an arbitrary decoded value against the versioned contract.
 * Unknown extra keys are ignored, matching a tolerant settings reader.
 */
export function normalizeGameSettings(value: unknown): NormalizedSettings {
  if (!isRecord(value) || value.version !== SETTINGS_VERSION) {
    return { settings: DEFAULT_GAME_SETTINGS, repaired: true }
  }
  let repaired = false
  const musicEnabled = normalizeBoolean(value.musicEnabled, DEFAULT_GAME_SETTINGS.musicEnabled)
  const musicVolume = normalizeVolume(value.musicVolume, DEFAULT_GAME_SETTINGS.musicVolume)
  const soundEnabled = normalizeBoolean(value.soundEnabled, DEFAULT_GAME_SETTINGS.soundEnabled)
  const soundVolume = normalizeVolume(value.soundVolume, DEFAULT_GAME_SETTINGS.soundVolume)
  const motionMode = normalizeMotion(value.motionMode, DEFAULT_GAME_SETTINGS.motionMode)
  const grid = normalizeBoolean(value.grid, DEFAULT_GAME_SETTINGS.grid)
  const lastDaily = normalizeLastDaily(value.lastDaily, DEFAULT_GAME_SETTINGS.lastDaily)
  const locale = normalizeLocale(value.locale, DEFAULT_GAME_SETTINGS.locale)
  repaired = musicEnabled.repaired || musicVolume.repaired || soundEnabled.repaired
    || soundVolume.repaired || motionMode.repaired || grid.repaired || lastDaily.repaired
    || locale.repaired
  return {
    repaired,
    settings: {
      musicEnabled: musicEnabled.value,
      musicVolume: musicVolume.value,
      soundEnabled: soundEnabled.value,
      soundVolume: soundVolume.value,
      motionMode: motionMode.value,
      grid: grid.value,
      lastDaily: lastDaily.value,
      locale: locale.value,
    },
  }
}

/**
 * Reads the local settings. Never throws: unavailable storage, corrupt JSON and
 * invalid fields all produce a usable fallback plus an explanation.
 */
export function loadGameSettings(storage: SettingsStorageLike | null = defaultStorage()): SettingsLoadResult {
  if (!storage) {
    return {
      settings: DEFAULT_GAME_SETTINGS,
      repaired: false,
      error: '当前环境不提供本地存储，游戏设置仅在本次会话生效。',
    }
  }
  let text: string | null
  try {
    text = storage.getItem(SETTINGS_STORAGE_KEY)
  } catch {
    return {
      settings: DEFAULT_GAME_SETTINGS,
      repaired: false,
      error: '无法读取本地设置，已使用默认值。',
    }
  }
  if (text === null) return { settings: DEFAULT_GAME_SETTINGS, repaired: false, error: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {
      settings: DEFAULT_GAME_SETTINGS,
      repaired: true,
      error: '本地游戏设置已损坏，已恢复默认值。',
    }
  }
  const normalized = normalizeGameSettings(parsed)
  if (!normalized.repaired) return { settings: normalized.settings, repaired: false, error: null }
  return {
    settings: normalized.settings,
    repaired: true,
    error: '本地游戏设置包含无效内容，已逐项回退到默认值。',
  }
}

/**
 * Writes the canonical, validated record. Returns an error instead of throwing
 * so a full or private-mode storage cannot break the settings UI.
 */
export function saveGameSettings(
  settings: WebGameSettings,
  storage: SettingsStorageLike | null = defaultStorage(),
): SettingsSaveResult {
  if (!storage) return { ok: false, error: '当前环境不提供本地存储，无法保存设置。' }
  const canonical = normalizeGameSettings({ version: SETTINGS_VERSION, ...settings }).settings
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: SETTINGS_VERSION, ...canonical }))
    return { ok: true }
  } catch {
    return { ok: false, error: '无法写入本地设置（浏览器存储可能已满或被禁用）。' }
  }
}
