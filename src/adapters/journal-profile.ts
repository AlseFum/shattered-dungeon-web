/*
 * Global Journal catalog discovery profile — the Web equivalent of
 * Catalog/Bestiary seen state. Only meta/presentation persistence; it never
 * influences gameplay rules. Unknown/corrupt data is ignored.
 */
import type { SlotStorageLike } from './game-slots'
import type { WorldState } from '../game/contracts'
import { journalProfilePageIds } from '../game/journal-pages'
import { canonicalBestiaryId } from '../game/bestiary'
import { journalStateFromSystems } from '../game/journal-state'

export const JOURNAL_PROFILE_KEY = 'shattered-dungeon-web:journal:v1'
export const JOURNAL_PROFILE_SCHEMA_VERSION = 6 as const

/** `Bestiary.countEncounter` saturates at `Integer.MAX_VALUE`. */
const BESTIARY_COUNT_MAX = 2_147_483_647

export interface JournalProfile {
  readonly schemaVersion: typeof JOURNAL_PROFILE_SCHEMA_VERSION
  readonly items: ReadonlySet<string>
  readonly mobs: ReadonlySet<string>
  /** Pages at least FOUND (`Document.isPageFound`); the Journal display reads this. */
  readonly pages: ReadonlySet<string>
  /**
   * Pages READ (`Document.isPageRead`); `badge:rodney` and the researcher
   * totals need FOUND vs READ apart, which the merged `pages` set cannot give.
   */
  readonly readPages: ReadonlySet<string>
  /** `Catalog.useCount`: per-type use totals across runs. */
  readonly uses: Readonly<Record<string, number>>
  /** `Bestiary.countEncounter`: per-entity totals across runs (mobs, traps, plants). */
  readonly encounters: Readonly<Record<string, number>>
}

function storageOrNull(): SlotStorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function strings(value: unknown): Set<string> {
  return new Set(Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0) : [])
}

export function emptyJournalProfile(): JournalProfile {
  return { schemaVersion: JOURNAL_PROFILE_SCHEMA_VERSION, items: new Set(), mobs: new Set(), pages: new Set(), readPages: new Set(), uses: {}, encounters: {} }
}

export function loadJournalProfile(storage: SlotStorageLike | null = storageOrNull()): JournalProfile {
  if (!storage) return emptyJournalProfile()
  try {
    const text = storage.getItem(JOURNAL_PROFILE_KEY)
    if (!text) return emptyJournalProfile()
    const raw = JSON.parse(text) as { schemaVersion?: unknown; items?: unknown; mobs?: unknown; pages?: unknown; readPages?: unknown; uses?: unknown; mobKills?: unknown; encounters?: unknown }
    // v1 stored only the three discovery sets; v2 added use counts, v3 the
    // per-mob kill totals (now generic Bestiary encounter totals), v5 the
    // canonical `Bestiary.classConversions` ids, and v6 the READ-page set.
    if (![1, 2, 3, 4, 5, JOURNAL_PROFILE_SCHEMA_VERSION].includes(Number(raw.schemaVersion))) return emptyJournalProfile()
    const uses: Record<string, number> = {}
    if (raw.uses && typeof raw.uses === 'object') {
      for (const [key, value] of Object.entries(raw.uses)) {
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) uses[key] = Math.trunc(value)
      }
    }
    // v4 renamed the bestiary counter map; older saves keep their mob counts.
    const encounterSource = raw.encounters ?? raw.mobKills
    const encounters: Record<string, number> = {}
    if (encounterSource && typeof encounterSource === 'object') {
      for (const [key, value] of Object.entries(encounterSource)) {
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
          const canonical = canonicalBestiaryId(key)
          encounters[canonical] = Math.min(BESTIARY_COUNT_MAX, (encounters[canonical] ?? 0) + Math.trunc(value))
        }
      }
    }
    const mobs = new Set([...strings(raw.mobs)].map(canonicalBestiaryId))
    return { schemaVersion: JOURNAL_PROFILE_SCHEMA_VERSION, items: strings(raw.items), mobs, pages: strings(raw.pages), readPages: strings(raw.readPages), uses, encounters }
  } catch {
    return emptyJournalProfile()
  }
}

export function saveJournalProfile(profile: JournalProfile, storage: SlotStorageLike | null = storageOrNull()): boolean {
  if (!storage) return false
  try {
    storage.setItem(JOURNAL_PROFILE_KEY, JSON.stringify({
      schemaVersion: JOURNAL_PROFILE_SCHEMA_VERSION,
      items: [...profile.items].sort(),
      mobs: [...profile.mobs].sort(),
      pages: [...profile.pages].sort(),
      readPages: [...profile.readPages].sort(),
      uses: Object.fromEntries(Object.entries(profile.uses).sort(([a], [b]) => a.localeCompare(b))),
      encounters: Object.fromEntries(Object.entries(profile.encounters).sort(([a], [b]) => a.localeCompare(b))),
    }))
    return true
  } catch {
    return false
  }
}

/** Return a new profile with the ids marked; persist only when something changed. */
export function markDiscovered(profile: JournalProfile, kind: 'items' | 'mobs' | 'pages', ids: Iterable<string>, storage: SlotStorageLike | null = storageOrNull()): JournalProfile {
  const next = new Set(profile[kind])
  let changed = false
  for (const rawId of ids) {
    const id = kind === 'mobs' ? canonicalBestiaryId(rawId) : rawId
    if (!next.has(id)) { next.add(id); changed = true }
  }
  if (!changed) return profile
  const updated: JournalProfile = { ...profile, [kind]: next }
  saveJournalProfile(updated, storage)
  return updated
}

/** `Document.readPage`: add-only READ marking, mirroring `markDiscovered`. */
export function markJournalRead(profile: JournalProfile, pageIds: Iterable<string>, storage: SlotStorageLike | null = storageOrNull()): JournalProfile {
  const next = new Set(profile.readPages)
  let changed = false
  for (const id of pageIds) {
    if (!next.has(id)) { next.add(id); changed = true }
  }
  if (!changed) return profile
  const updated: JournalProfile = { ...profile, readPages: next }
  saveJournalProfile(updated, storage)
  return updated
}

/** `Catalog.countUse`/`countUses`: accumulate use totals without touching discovery. */
export function countItemUses(profile: JournalProfile, typeId: string, count = 1, storage: SlotStorageLike | null = storageOrNull()): JournalProfile {
  if (count <= 0) return profile
  const current = profile.uses[typeId] ?? 0
  const uses = { ...profile.uses, [typeId]: current + Math.trunc(count) }
  const updated: JournalProfile = { ...profile, uses }
  saveJournalProfile(updated, storage)
  return updated
}

/**
 * Attach-time page backfill. Upstream `Document` page state is install-wide
 * (`journal/Document.java`), while this port stores FOUND/READ per save in
 * `engine:journal`; the browser profile is the cross-run Journal display. On
 * attach (new game, loaded save, imported file) every page the save knows is
 * merged into the profile once, and READ pages additionally feed the profile's
 * READ set (`markJournalRead`). Both markers are add-only and return the same
 * profile when nothing is new, so they neither write repeatedly nor drop
 * pages from a previous run — the upstream Journal is global, so old runs'
 * discoveries legitimately stay.
 */
export function backfillJournalProfile(profile: JournalProfile, state: Pick<WorldState, 'systems'>, storage: SlotStorageLike | null = storageOrNull()): JournalProfile {
  const journal = journalStateFromSystems(state.systems)
  if (!journal || journal.pages.length === 0) return profile
  const found = markDiscovered(profile, 'pages', journalProfilePageIds(journal.pages), storage)
  return markJournalRead(found, journalProfilePageIds(journal.pages.filter(page => page.read)), storage)
}

/**
 * Revision-time READ sync. `Document.readPage` fires on every page read
 * upstream, so a page read mid-run reaches the profile without a full
 * backfill (`backfillJournalProfile` still covers attach-time state).
 */
export function syncJournalReadPages(profile: JournalProfile, state: Pick<WorldState, 'systems'>, storage: SlotStorageLike | null = storageOrNull()): JournalProfile {
  const journal = journalStateFromSystems(state.systems)
  if (!journal) return profile
  return markJournalRead(profile, journalProfilePageIds(journal.pages.filter(page => page.read)), storage)
}

/** `Bestiary.countEncounter`: accumulate per-entity totals without touching discovery. */
export function countEncounter(profile: JournalProfile, typeId: string, count = 1, storage: SlotStorageLike | null = storageOrNull()): JournalProfile {
  if (count <= 0) return profile
  const id = canonicalBestiaryId(typeId)
  const current = profile.encounters[id] ?? 0
  const encounters = { ...profile.encounters, [id]: Math.min(BESTIARY_COUNT_MAX, current + Math.trunc(count)) }
  const updated: JournalProfile = { ...profile, encounters }
  saveJournalProfile(updated, storage)
  return updated
}
