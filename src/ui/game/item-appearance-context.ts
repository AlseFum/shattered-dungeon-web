import { computed, inject, provide, type ComputedRef } from 'vue'
import {
  appearanceForType,
  appearancesForRun,
  type ItemAppearance,
  type RunItemAppearances,
} from '../../game/item-appearance'

const ITEM_APPEARANCES_KEY: unique symbol = Symbol('shattered-dungeon:item-appearances')

/**
 * Provide the current run's item appearance table to item icons. GameApp owns
 * the authoritative seed/runId; nested windows (inventory, shop, journal) all
 * read the same table so a potion keeps one colour everywhere.
 */
export function provideItemAppearances(
  seed: () => string | number | null | undefined,
  runId: () => string | null | undefined,
): ComputedRef<RunItemAppearances | null> {
  const table = computed(() => {
    const seedValue = seed()
    const runIdValue = runId()
    return seedValue === null || seedValue === undefined || !runIdValue
      ? null
      : appearancesForRun(seedValue, runIdValue)
  })
  provide(ITEM_APPEARANCES_KEY, table)
  return table
}

/** The whole run appearance table, for components that present several items. */
export function useItemAppearances(): ComputedRef<RunItemAppearances | null> {
  return inject<ComputedRef<RunItemAppearances | null> | null>(ITEM_APPEARANCES_KEY, null)
    ?? computed(() => null)
}

/** Resolve an appearance for one type in the provided run table, if any. */
export function useItemAppearance(
  typeId: () => string | null | undefined,
): ComputedRef<ItemAppearance | null> {
  const table = inject<ComputedRef<RunItemAppearances | null> | null>(ITEM_APPEARANCES_KEY, null)
  return computed(() => appearanceForType(table?.value ?? null, typeId()))
}
