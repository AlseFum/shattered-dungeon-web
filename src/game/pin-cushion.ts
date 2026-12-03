/**
 * `PinCushion` (actors/buffs/PinCushion.java) as a pure, versioned mob-state
 * snapshot.
 *
 * Derived from the pinned upstream commit:
 *   actors/buffs/PinCushion.java         stick/merge/grabOne/detach
 *   items/weapon/missiles/MissileWeapon.java
 *                                        sticky, rangedHit, merge, split
 *   items/weapon/missiles/darts/TippedDart.java
 *                                        rangedHit tip expiry, lostDarts
 *   items/Item.java                      merge/isSimilar/split
 *   actors/Char.java                     onRemove -> Buff.detach on death
 *   actors/mobs/quest/vault/VaultBossElemental.java
 *                                        PinCushionRemover.act candidates/drop
 *
 * Upstream keeps the stuck missiles inside a Buff; the Web port stores the same
 * list on `MobState.pinCushion` so it survives save validation and so a death
 * can drop the exact stacks back at the mob's cell.
 *
 * This module is pure: no DOM, no wall clock, no Math.random. It only encodes
 * the upstream list/merge arithmetic and the boss remover's candidate/drop
 * selection; the engine owns when a dart sticks and when the list is dropped.
 */

import { ITEM_IDS } from './content-ids'
import { MAX_DURABILITY, isTippedDartType } from './darts'
import { distanceMap, gridDistance } from './grid'
import type { ContentId, PinCushionItemSnapshot, PinCushionState } from './contracts'

/** Must match `PinCushionState['version']`; a bump needs a save migration. */
export const PIN_CUSHION_VERSION: PinCushionState['version'] = 1

/** Empty list; `stickMissile` never mutates it. */
export const EMPTY_PIN_CUSHION: PinCushionState = Object.freeze({ version: PIN_CUSHION_VERSION, items: Object.freeze([]) })

/** `new Dart()` equivalent used by `TippedDart.rangedHit` and `lostDarts`. */
export function plainDartSnapshot(quantity: number): PinCushionItemSnapshot {
  return { typeId: ITEM_IDS.dart, quantity, durability: MAX_DURABILITY, level: 0 }
}

/** Snapshot of a thrown missile that survived `decrementDurability`. */
export function stuckMissileSnapshot(
  typeId: ContentId,
  level: number,
  durability: number,
  quantity = 1,
): PinCushionItemSnapshot {
  return { typeId, level, durability, quantity }
}

/**
 * `MissileWeapon.isSimilar`: same concrete class (typeId), same `trueLevel`
 * and same `setID`. Every dart shares `setID = 0`, so for this slice the level
 * is the only extra identity check.
 */
export function isSimilarStuckMissile(a: PinCushionItemSnapshot, b: PinCushionItemSnapshot): boolean {
  return a.typeId === b.typeId && a.level === b.level
}

/**
 * `PinCushion.stick`'s inner merge (`projectile.merge(existing)`):
 *
 * - `Item.merge` adds both quantities;
 * - `MissileWeapon.merge` folds the two durabilities with a MAX_DURABILITY
 *   rollover: `durability = a + b - MAX`, and every time that is <= 0 one
 *   merged dart is consumed (`quantity -= 1`) and MAX is added back;
 * - `TippedDart.merge` records the darts lost that way in `lostDarts`; the tip
 *   is consumed, so `PinCushion.stick` immediately sticks them as plain darts.
 *   A plain Dart loses those units silently (upstream has no compensation).
 *
 * The returned entry keeps `projectile`'s identity fields, exactly like
 * `items.set(i, projectile)`.
 */
export function mergeStuckMissile(
  projectile: PinCushionItemSnapshot,
  existing: PinCushionItemSnapshot,
): { readonly merged: PinCushionItemSnapshot; readonly lostDarts: number } {
  const total = projectile.quantity + existing.quantity
  let quantity = total
  let durability = projectile.durability + existing.durability - MAX_DURABILITY
  while (durability <= 0 && quantity > 0) {
    quantity -= 1
    durability += MAX_DURABILITY
  }
  const lostDarts = isTippedDartType(projectile.typeId) ? Math.max(0, total - quantity) : 0
  return { merged: { ...projectile, quantity, durability }, lostDarts }
}

/**
 * `PinCushion.stick(projectile)`: merge into the first similar entry in place,
 * otherwise append. A tipped-dart merge that consumed tips recursively sticks
 * the compensating plain darts (they merge into the plain-dart entry).
 */
export function stickMissile(cushion: PinCushionState, projectile: PinCushionItemSnapshot): PinCushionState {
  const items = cushion.items
  for (let index = 0; index < items.length; index++) {
    const existing = items[index]!
    if (!isSimilarStuckMissile(projectile, existing)) continue
    const { merged, lostDarts } = mergeStuckMissile(projectile, existing)
    const next = items.slice()
    next[index] = merged
    const updated: PinCushionState = { version: PIN_CUSHION_VERSION, items: next }
    return lostDarts > 0 ? stickMissile(updated, plainDartSnapshot(lostDarts)) : updated
  }
  return { version: PIN_CUSHION_VERSION, items: [...items, projectile] }
}

/** Total dart count, used by the read-only inspection projection. */
export function pinCushionStuckCount(cushion: PinCushionState | undefined): number {
  if (!cushion) return 0
  return cushion.items.reduce((sum, entry) => sum + entry.quantity, 0)
}

// ---------------------------------------------------------------------------
// `VaultBossElemental.PinCushionRemover`
// ---------------------------------------------------------------------------

/**
 * Read-only level slice `PinCushionRemover.act` needs: `Level.passable` for the
 * `PathFinder.buildDistanceMap` and every cell that has a heap object
 * (`Dungeon.level.heaps.get(cell) != null`, any heap type).
 */
export interface PinCushionDropField {
  readonly width: number
  readonly height: number
  readonly passable: readonly boolean[]
  readonly heapCells: readonly number[]
}

/**
 * `VaultBossElemental.PinCushionRemover.act` candidate ring, in cell order.
 *
 * - `PathFinder.buildDistanceMap(target.pos, level.passable, 2)`: keep the
 *   cells whose passable path length is exactly 2.
 * - Drop cells whose Chebyshev distance to the hero is <= 1, then record the
 *   closest/furthest of the rest.
 * - "prevent overlap if hero is close": when those two are within 1 of each
 *   other, widen both by one, so the surviving band is never empty.
 * - Keep only cells strictly between the (possibly widened) bounds, and note
 *   which of the survivors already hold a heap.
 * - `preferGrouping` (a pincushion added while in fire form, or a form change
 *   that leaves fire form) replaces the whole list with those existing-heap
 *   cells whenever there is at least one.
 */
export function vaultBossRemoverCandidates(
  bossCell: number,
  heroCell: number,
  field: PinCushionDropField,
  preferGrouping: boolean,
): readonly number[] {
  const distance = distanceMap(field.width, field.height, bossCell, field.passable, 2)
  const candidates: number[] = []
  let furthestDist = 1
  let closestDist = 100
  for (let cell = 0; cell < field.width * field.height; cell++) {
    if (distance[cell] !== 2) continue
    const dist = gridDistance(field.width, cell, heroCell)
    if (dist <= 1) continue
    if (dist < closestDist) closestDist = dist
    if (dist > furthestDist) furthestDist = dist
    candidates.push(cell)
  }
  if (Math.abs(furthestDist - closestDist) <= 1) {
    furthestDist += 1
    closestDist -= 1
  }
  const heaps = new Set(field.heapCells)
  const kept: number[] = []
  const existingStacks: number[] = []
  for (const cell of candidates) {
    const dist = gridDistance(field.width, cell, heroCell)
    if (dist <= closestDist || dist >= furthestDist) continue
    kept.push(cell)
    if (heaps.has(cell)) existingStacks.push(cell)
  }
  return preferGrouping && existingStacks.length > 0 ? existingStacks : kept
}

/** Minimal `Random.element(Collection)` surface the remover's drop loop needs. */
export interface PinCushionElementRandom {
  elementOf<T>(collection: Iterable<T>): T | null
}

export interface PinCushionPlannedDrop {
  readonly stack: PinCushionItemSnapshot
  /** `Random.element(candidates)`; `null` only when the candidate list is empty. */
  readonly cell: number | null
}

/**
 * `PinCushionRemover.act`'s `while (target.buff(PinCushion) != null)` loop:
 * `grabOne()` always removes `items[0]` as one whole stack, and every stack
 * picks its own destination with `Random.element(candidates)`.
 *
 * Draw order is therefore one `Int(size)` per stack, in list order; an empty
 * candidate list draws nothing and yields `cell: null` (upstream would unbox a
 * null Integer into `Level.drop`, which the engine resolves to the mob cell).
 */
export function vaultBossRemoverDropPlan(
  cushion: PinCushionState,
  candidates: readonly number[],
  random: PinCushionElementRandom,
): readonly PinCushionPlannedDrop[] {
  const drops: PinCushionPlannedDrop[] = []
  for (const stack of cushion.items) drops.push({ stack, cell: random.elementOf(candidates) })
  return drops
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/**
 * Save codec for `MobState.pinCushion`. `stickMissile` guarantees one entry per
 * (typeId, level) pair, strictly positive quantities and a durability inside
 * (0, MAX_DURABILITY]; a save that breaks those invariants is rejected here.
 */
export function validatePinCushionState(
  value: unknown,
  isContentId: (id: string) => boolean,
): value is PinCushionState {
  if (!isRecord(value) || value.version !== PIN_CUSHION_VERSION || !Array.isArray(value.items)) return false
  const seen = new Set<string>()
  for (const item of value.items) {
    if (!isRecord(item) || typeof item.typeId !== 'string' || !isContentId(item.typeId)) return false
    if (!positive(item.quantity)) return false
    if (!finite(item.durability) || item.durability <= 0 || item.durability > MAX_DURABILITY) return false
    if (!Number.isSafeInteger(item.level) || (item.level as number) < 0) return false
    const key = `${item.typeId}:${item.level}`
    if (seen.has(key)) return false
    seen.add(key)
  }
  return true
}
