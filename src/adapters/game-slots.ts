/*
 * Web persistence for in-progress games — the local equivalent of
 * GamesInProgress (six slots, metadata preview) on top of localStorage.
 *
 * Upstream stores a game folder per slot and derives an Info preview from the
 * save bundle. The Web port stores one versioned record per slot and derives
 * the same preview fields from SaveEnvelope.payload.world. Legacy single-slot
 * keys (`shattered-web:save:normal|developer`) are migrated on first access.
 *
 * Presentation/meta persistence only: slot metadata never influences rules.
 */
import type { HeroClass, SaveEnvelope, WorldState } from '../game/contracts'
import { activeChallenges, challengeMaskFromSystems } from '../game/challenges'

export const MAX_GAME_SLOTS = 6
export const GAME_SLOT_KEY_PREFIX = 'shattered-web:game-slot:'
export const SLOT_SORT_KEY = 'shattered-dungeon-web:slot-sort'
export const LEGACY_SAVE_KEYS = ['shattered-web:save:normal', 'shattered-web:save:developer'] as const
/** Bumped when the slot record gained `playTimeMs`; v1 records stay readable. */
export const GAME_SLOT_RECORD_VERSION = 2 as const
/** Default display value for records saved before playtime tracking existed. */
export const DEFAULT_SLOT_PLAY_TIME_MS = 0

export interface SlotStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface GameSlotInfo {
  readonly slot: number
  readonly heroClass: HeroClass
  readonly level: number
  readonly depth: number
  readonly maxDepth: number
  readonly gold: number
  readonly hp: number
  readonly ht: number
  readonly strength: number
  readonly experience: number
  readonly seed: string
  readonly customSeed: string | null
  /** `GamesInProgress.Info.daily`: `Dungeon.daily` for this slot. */
  readonly daily: boolean
  /** `Dungeon.dailyReplay` for this slot (only meaningful with `daily`). */
  readonly dailyReplay: boolean
  /**
   * `GamesInProgress.Info.challenges`: the persisted `Dungeon.challenges` mask.
   * Use `activeChallenges()` for the number shown in the slot summary.
   */
  readonly challenges: number
  /** Presentation-only active play time accumulated for this run. */
  readonly playTimeMs: number
  readonly developer: boolean
  readonly lastPlayed: number
  readonly runId: string
}

export interface GameSlotRecord {
  readonly version: typeof GAME_SLOT_RECORD_VERSION
  readonly slot: number
  readonly savedAt: number
  readonly customSeed: string | null
  readonly playTimeMs: number
  readonly envelope: SaveEnvelope
}

export type SlotSort = 'level' | 'recent'

function defaultStorage(): SlotStorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return localStorage
  } catch {
    return null
  }
}

function slotKey(slot: number): string {
  return `${GAME_SLOT_KEY_PREFIX}${slot}`
}

function isEnvelope(value: unknown): value is SaveEnvelope {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as { payload?: { world?: unknown }; runId?: unknown }
  return typeof candidate.runId === 'string'
    && typeof candidate.payload === 'object' && candidate.payload !== null
    && typeof candidate.payload.world === 'object' && candidate.payload.world !== null
}

function finiteNonNegative(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

/** `Dungeon.challenges` from the persisted systems codec; corrupt/missing = 0. */
function challengeMask(world: WorldState): number {
  return Array.isArray(world.systems) ? challengeMaskFromSystems(world.systems) ?? 0 : 0
}

function previewRecord(slot: number, record: GameSlotRecord): GameSlotInfo | null {
  try {
    const world = record.envelope.payload.world as WorldState
    if (!world || !Array.isArray(world.levels) || !world.hero) return null
    const level = world.levels.find(entry => entry && entry.id === world.currentLevelId) ?? world.levels[0]
    if (!level) return null
    if (typeof world.hero.heroClass !== 'string' || typeof world.hero.level !== 'number' || !Number.isFinite(world.hero.level)) return null
    if (typeof level.depth !== 'number' || !Number.isFinite(level.depth)) return null
    const depths = world.levels
      .map(entry => entry?.depth)
      .filter((depth): depth is number => typeof depth === 'number' && Number.isFinite(depth))
    return {
      slot,
      heroClass: world.hero.heroClass,
      level: world.hero.level,
      depth: level.depth,
      maxDepth: depths.length ? Math.max(...depths) : level.depth,
      gold: finiteNonNegative(world.gold),
      hp: finiteNonNegative(world.hero.hp),
      ht: finiteNonNegative(world.hero.ht),
      strength: finiteNonNegative(world.hero.strength),
      experience: finiteNonNegative(world.hero.experience),
      seed: typeof world.seed === 'string' ? world.seed : '',
      customSeed: record.customSeed,
      daily: world.daily === true,
      dailyReplay: world.dailyReplay === true,
      challenges: challengeMask(world),
      playTimeMs: finiteNonNegative(record.playTimeMs, DEFAULT_SLOT_PLAY_TIME_MS),
      developer: world.developer?.enabled === true,
      lastPlayed: record.savedAt,
      runId: record.envelope.runId,
    }
  } catch {
    // A structurally valid JSON record with corrupt world fields is ignored.
    return null
  }
}

/** Migrate the old normal/developer single-slot saves into slots 1/2. */
export function migrateLegacyGameSlots(storage: SlotStorageLike | null = defaultStorage()): void {
  if (!storage) return
  const clearLegacy = (): void => {
    for (const key of LEGACY_SAVE_KEYS) storage.removeItem(key)
  }
  try {
    // Existing slot records win; migration only runs for pre-slot saves. The
    // legacy keys are deleted either way so deleting every slot later cannot
    // resurrect a migrated save.
    for (let slot = 1; slot <= MAX_GAME_SLOTS; slot++) {
      if (storage.getItem(slotKey(slot)) !== null) { clearLegacy(); return }
    }
    const legacy: { slot: number; text: string }[] = []
    for (let index = 0; index < LEGACY_SAVE_KEYS.length; index++) {
      const text = storage.getItem(LEGACY_SAVE_KEYS[index]!)
      if (text) legacy.push({ slot: index + 1, text })
    }
    for (const entry of legacy) {
      try {
        const parsed = JSON.parse(entry.text) as SaveEnvelope
        if (!isEnvelope(parsed)) continue
        const record: GameSlotRecord = {
          version: GAME_SLOT_RECORD_VERSION, slot: entry.slot, savedAt: Date.now(),
          customSeed: null, playTimeMs: DEFAULT_SLOT_PLAY_TIME_MS, envelope: parsed,
        }
        storage.setItem(slotKey(entry.slot), JSON.stringify(record))
      } catch {
        // A corrupt legacy save is ignored rather than blocking the title flow.
      }
    }
    clearLegacy()
  } catch {
    // Storage unavailable; the caller sees no slots.
  }
}

export function readGameSlot(slot: number, storage: SlotStorageLike | null = defaultStorage()): GameSlotRecord | null {
  if (!storage || !Number.isInteger(slot) || slot < 1 || slot > MAX_GAME_SLOTS) return null
  migrateLegacyGameSlots(storage)
  try {
    const text = storage.getItem(slotKey(slot))
    if (!text) return null
    const raw = JSON.parse(text) as {
      version?: unknown
      slot?: unknown
      savedAt?: unknown
      customSeed?: unknown
      playTimeMs?: unknown
      envelope?: unknown
    }
    const savedAt = raw.savedAt
    const knownVersion = raw.version === 1 || raw.version === GAME_SLOT_RECORD_VERSION
    if (!knownVersion || raw.slot !== slot || typeof savedAt !== 'number' || !Number.isFinite(savedAt) || savedAt < 0 || !isEnvelope(raw.envelope)) return null
    return {
      version: GAME_SLOT_RECORD_VERSION,
      slot,
      savedAt,
      customSeed: typeof raw.customSeed === 'string' ? raw.customSeed : null,
      playTimeMs: finiteNonNegative(raw.playTimeMs, DEFAULT_SLOT_PLAY_TIME_MS),
      envelope: raw.envelope,
    }
  } catch {
    return null
  }
}

export function writeGameSlot(
  slot: number,
  envelope: SaveEnvelope,
  options: { customSeed?: string | null; savedAt?: number; playTimeMs?: number } = {},
  storage: SlotStorageLike | null = defaultStorage(),
): GameSlotInfo | null {
  if (!storage || !Number.isInteger(slot) || slot < 1 || slot > MAX_GAME_SLOTS) return null
  if (!isEnvelope(envelope)) return null
  const savedAt = typeof options.savedAt === 'number' && Number.isFinite(options.savedAt) && options.savedAt >= 0
    ? options.savedAt
    : Date.now()
  const record: GameSlotRecord = {
    version: GAME_SLOT_RECORD_VERSION,
    slot,
    savedAt,
    customSeed: options.customSeed ?? null,
    playTimeMs: finiteNonNegative(options.playTimeMs, DEFAULT_SLOT_PLAY_TIME_MS),
    envelope,
  }
  try {
    storage.setItem(slotKey(slot), JSON.stringify(record))
    return previewRecord(slot, record)
  } catch {
    return null
  }
}

export function deleteGameSlot(slot: number, storage: SlotStorageLike | null = defaultStorage()): boolean {
  if (!storage) return false
  try {
    storage.removeItem(slotKey(slot))
    return true
  } catch {
    return false
  }
}

export function listGameSlots(sort: SlotSort = 'level', storage: SlotStorageLike | null = defaultStorage()): GameSlotInfo[] {
  if (!storage) return []
  migrateLegacyGameSlots(storage)
  const result: GameSlotInfo[] = []
  for (let slot = 1; slot <= MAX_GAME_SLOTS; slot++) {
    const record = readGameSlot(slot, storage)
    if (!record) continue
    const info = previewRecord(slot, record)
    if (info) result.push(info)
  }
  result.sort((a, b) => {
    if (sort === 'level') {
      if (a.level !== b.level) return b.level - a.level
      return b.lastPlayed - a.lastPlayed
    }
    return b.lastPlayed - a.lastPlayed
  })
  return result
}

export function firstEmptyGameSlot(storage: SlotStorageLike | null = defaultStorage()): number {
  if (!storage) return 1
  migrateLegacyGameSlots(storage)
  for (let slot = 1; slot <= MAX_GAME_SLOTS; slot++) {
    if (readGameSlot(slot, storage) === null) return slot
  }
  return -1
}

/** Relative "last played" text, matching StartScene's thresholds. */
export function lastPlayedText(lastPlayed: number, now = Date.now()): string {
  const diff = Math.max(0, now - lastPlayed)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  const month = 30 * day
  if (diff > 99 * month) return ''
  if (diff < minute) return '存档于1分钟前'
  if (diff < 2 * hour) return `存档于${Math.floor(diff / minute)}分钟前`
  if (diff < 2 * day) return `存档于${Math.floor(diff / hour)}小时前`
  if (diff < 2 * month) return `存档于${Math.floor(diff / day)}天前`
  return `存档于${Math.floor(diff / month)}月前`
}

/**
 * Stable clock-style duration for the slot summary: `M:SS` below an hour and
 * `H:MM:SS` above. Invalid/negative values render as `0:00` instead of NaN.
 */
export function formatPlayTime(playTimeMs: number): string {
  const seconds = Math.floor(finiteNonNegative(playTimeMs) / 1000)
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`
}

/** `Challenges.activeChallenges` for a stored slot mask. */
export function slotChallengeCount(info: Pick<GameSlotInfo, 'challenges'>): number {
  return activeChallenges(info.challenges)
}

/** Persisted StartScene sort preference (`SPDSettings.gamesInProgressSort`). */
export function loadSlotSort(storage: SlotStorageLike | null = defaultStorage()): SlotSort {
  if (!storage) return 'level'
  try {
    const value = storage.getItem(SLOT_SORT_KEY)
    return value === 'recent' ? 'recent' : 'level'
  } catch {
    return 'level'
  }
}

export function saveSlotSort(sort: SlotSort, storage: SlotStorageLike | null = defaultStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(SLOT_SORT_KEY, sort)
    return true
  } catch {
    return false
  }
}
