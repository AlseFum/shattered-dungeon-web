/**
 * `Catalog.countUse` for the Web journal profile.
 *
 * Upstream item classes call `Catalog.countUse(...)` directly (73 sites in the
 * pinned checkout) and the authoritative world keeps no per-item use counter, so
 * the browser adapter instead counts "used" item events for its cross-run
 * Journal profile (adapters/journal-profile.ts `countItemUses`). Keeping the
 * mapping here, as a pure function over events, lets it be unit-tested and lets
 * engine events stay the single source of truth.
 *
 * The action set covers the ports that emit a use event today:
 *   - consumables (`consume`/`eat`/`drink`/`read`), thrown items, torch light,
 *     remains, and the Ankh revive/resurrect paths;
 *   - `ChaliceOfBlood.prick`'s survival branch (ChaliceOfBlood.java:166) — the
 *     fatal branch skips `Catalog.countUse` upstream and emits no such event;
 *   - `artifact-level-up` for every artifact: all sixteen `upgrade()` call
 *     sites in `.upstream/.../items/artifacts/` are immediately followed by a
 *     `Catalog.countUse` there (CapeOfThorns.java:116, CloakOfShadows.java:345,
 *     DriedRose.java:516, HolyTome.java:175, UnstableSpellbook.java:406,
 *     TalismanOfForesight.java:218, MasterThievesArmband.java:190/312,
 *     SkeletonKey.java:125, HornOfPlenty.java:241);
 *   - `sandals-levelup` (SandalsOfNature.java:320) and the toolkit energize
 *     (AlchemistsToolkit.java:119/126) — both are `countUses(n)` there, so the
 *     events carry the upstream multiplicity in `uses`;
 *   - `catalog-use`: sites whose presentation event belongs to another item
 *     (the hourglass sand bag upgrades the hourglass, not the bag, and a
 *     Waterskin drink counts the dew it spends), plus `StoneOfIntuition`'s
 *     first guess — its second (breaking) guess is already counted by that
 *     guess's `consume` event;
 *   - `magical-infusion`: `MagicalInfusion.useAnimation` counts the spell (its
 *     `consume` event) and `upgradeItem` counts the upgraded target
 *     (`MagicalInfusion.java:111`), which is the event's `typeId`;
 *   - `trinket-catalyst`: `Trinket.Catalyst.brew` counts the trinket it creates
 *     (`Trinket.java:127`), which is the event's `typeId`.
 *
 * Two upstream classes are never counted by an item event of their own:
 * `Waterskin` only counts dew (`Waterskin.java:119`), so its `drink` event is
 * skipped here, while `EnergyCrystal` and gold have no `countUse` at all.
 *
 * `uses` must be a positive safe integer; anything else counts as one use so a
 * malformed event can never inflate the profile. Documented deviation:
 * engine-side run statistics never observe these counts
 * (`Statistics.itemUsed` has its own event-based approximation in
 * statistics.ts).
 */

export interface CatalogUseEventLike {
	readonly type: string
	readonly data: Record<string, unknown>
}

export const CATALOG_USE_ACTIONS: ReadonlySet<string> = new Set([
	'consume',
	'eat',
	'drink',
	'read',
	'throw',
	'torch-light',
	'remains-used',
	'ankh-resurrect',
	'ankh-revive',
	'chalice-prick',
	'artifact-level-up',
	'sandals-levelup',
	'alchemists-toolkit-energize',
	'catalog-use',
	'magical-infusion',
	'trinket-catalyst',
])

/** `Waterskin.execute(AC_DRINK)` counts the dew it drinks, never the skin. */
const NON_USE_DRINK_TYPES: ReadonlySet<string> = new Set(['item:waterskin'])

/** Upstream `countUses(n)` sites carry the multiplicity here. */
function useCount(data: Record<string, unknown>): number {
	const uses = data.uses
	if (typeof uses !== 'number' || !Number.isSafeInteger(uses) || uses < 1) return 1
	return uses
}

/** Item type id → `Catalog.countUse` call count, in event order. */
export function catalogUseCounts(events: readonly CatalogUseEventLike[]): ReadonlyMap<string, number> {
	const counts = new Map<string, number>()
	for (const event of events) {
		if (event.type !== 'item' || typeof event.data.typeId !== 'string') continue
		if (!CATALOG_USE_ACTIONS.has(String(event.data.action))) continue
		const typeId = event.data.typeId
		if (event.data.action === 'drink' && NON_USE_DRINK_TYPES.has(typeId)) continue
		counts.set(typeId, (counts.get(typeId) ?? 0) + useCount(event.data))
	}
	return counts
}
