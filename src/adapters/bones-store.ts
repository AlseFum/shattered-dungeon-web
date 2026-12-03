import type { BonesIncoming } from '../game/bones'
import type { WorldState } from '../game/contracts'

/**
 * Browser-side persistence for `Bones.dat`. The engine is DOM-free: it stores
 * the incoming record on `world.bones` and the `Bones.leave()` snapshot on
 * `world.bonesLeave`; this adapter moves the snapshot between runs. Upstream
 * keeps one global remains file, so there is no slot/depth dimension here.
 */
export const BONES_STORAGE_KEY = 'sdw.bones.v1'

export interface BonesStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Strict restore: a malformed or stale record is dropped, never partly used. */
export function parseBonesRecord(raw: string | null): BonesIncoming | null {
  if (raw === null) return null
  let value: unknown
  try { value = JSON.parse(raw) } catch { return null }
  if (!isRecord(value)) return null
  if (!Number.isSafeInteger(value.depth) || Number(value.depth) < 0 || Number(value.depth) > 26) return null
  if (value.branch !== 0 && value.branch !== 1) return null
  if (typeof value.heroClass !== 'string' || value.heroClass.length === 0) return null
  if (value.item !== null) {
    const item = value.item
    if (!isRecord(item) || typeof item.typeId !== 'string' || !item.typeId.includes(':')) return null
    if (!Number.isSafeInteger(item.quantity) || Number(item.quantity) < 1 || !Number.isSafeInteger(item.level) || Number(item.level) < 0) return null
    if (!['cursed', 'cursedKnown', 'levelKnown'].every(key => item[key] === undefined || typeof item[key] === 'boolean')) return null
  }
  return {
    depth: Number(value.depth), branch: value.branch as 0 | 1, heroClass: value.heroClass,
    item: value.item === null ? null : {
      typeId: String((value.item as Record<string, unknown>).typeId),
      quantity: Number((value.item as Record<string, unknown>).quantity),
      level: Number((value.item as Record<string, unknown>).level),
      ...((value.item as Record<string, unknown>).cursed === undefined ? {} : { cursed: Boolean((value.item as Record<string, unknown>).cursed) }),
      ...((value.item as Record<string, unknown>).cursedKnown === undefined ? {} : { cursedKnown: Boolean((value.item as Record<string, unknown>).cursedKnown) }),
      ...((value.item as Record<string, unknown>).levelKnown === undefined ? {} : { levelKnown: Boolean((value.item as Record<string, unknown>).levelKnown) }),
    },
  }
}

export function loadBones(storage: BonesStorage | null | undefined): BonesIncoming | null {
  if (!storage) return null
  try { return parseBonesRecord(storage.getItem(BONES_STORAGE_KEY)) } catch { return null }
}

export function storeBones(storage: BonesStorage | null | undefined, record: BonesIncoming): void {
  if (!storage) return
  try { storage.setItem(BONES_STORAGE_KEY, JSON.stringify(record)) } catch { /* storage full or blocked: remains stay undelivered */ }
}

/** Persist a dead run's `Bones.leave()` snapshot once. */
export function persistBonesLeave(storage: BonesStorage | null | undefined, state: WorldState): void {
  if (!state.bonesLeave) return
  const previous = loadBones(storage)
  if (previous && JSON.stringify(previous) === JSON.stringify(state.bonesLeave)) return
  storeBones(storage, state.bonesLeave)
}

/** `SPDSettings` equivalent guard: localStorage may be unavailable in tests. */
export function browserBonesStorage(): BonesStorage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
