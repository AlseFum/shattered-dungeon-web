/**
 * Engine side of `RegularLevel.levelExplorePercent` / `Dungeon.updateLevelExplored`.
 *
 * Pinned sources:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/RegularLevel.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Dungeon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Statistics.java
 *
 * `Dungeon.updateLevelExplored()` only records the *current* floor, and only for
 * `branch == 0`, a `RegularLevel`, and a non-boss depth. The port records at the
 * same upstream moments plus the floor switch it does not model as a save:
 *   - on run failure (`recordHeroDeathCause`, upstream `Dungeon.fail`),
 *   - on a win (`Amulet` ending / surface), upstream `Dungeon.win`,
 *   - just before `changeFloor` installs another floor (upstream saves the floor
 *     when the game saves; the port has no independent save hook).
 *
 * The pure miss-room rules live in `explore-score.ts`.
 */
import type { Engine } from './engine'
import { Terrain } from './terrain'
import { levelExplorePercent, type ExploreHeap, type ExploreHazard, type ExploreMob, type ExploreRoom, type ExploreScoreFacts } from './explore-score'

const BOSS_DEPTHS: ReadonlySet<number> = new Set([5, 10, 15, 20, 25])

/** Parse persisted generation room summaries (also used by respawn-cell rules). */
export function parseRoomSummaries(raw: unknown): ExploreRoom[] {
	if (!Array.isArray(raw)) return []
	const rooms: ExploreRoom[] = []
	for (const entry of raw as readonly unknown[]) {
		if (!entry || typeof entry !== 'object') continue
		const room = entry as Record<string, unknown>
		if (typeof room.type !== 'string') continue
		if (![room.left, room.top, room.right, room.bottom].every(value => Number.isInteger(value))) continue
		rooms.push({
			type: room.type,
			...(typeof room.kind === 'string' ? { kind: room.kind } : {}),
			...(typeof room.entrance === 'boolean' ? { entrance: room.entrance } : {}),
			left: room.left as number,
			top: room.top as number,
			right: room.right as number,
			bottom: room.bottom as number,
		})
	}
	return rooms
}

/** Room summaries from the persisted `level:sewer-generation` component. */
export function readGenerationRooms(generation: { readonly data: Record<string, unknown> }): ExploreRoom[] {
	return parseRoomSummaries(generation.data.rooms)
}

/** Facts for `levelExplorePercent`, or `null` when upstream would not score this floor. */
export function floorExploreFactsImpl(this: Engine): ExploreScoreFacts | null {
	const map = this.map()
	if (map.branch !== 0 || BOSS_DEPTHS.has(map.depth)) return null
	const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
	if (!generation) return null
	const rooms = readGenerationRooms(generation)
	if (rooms.length === 0) return null
	const itemsById = new Map(this.w.items.map(item => [item.id, item] as const))
	const heaps: ExploreHeap[] = map.heaps.map(heap => ({
		cell: heap.cell,
		seen: heap.seen,
		type: heap.type,
		autoExplored: heap.autoExplored,
		// `Heap` key check: any carried `Key` subclass has a `content:key` part.
		containsKey: heap.itemIds.some(id => itemsById.get(id)?.components.some(part => part.typeId === 'content:key') === true),
	}))
	const hazards: ExploreHazard[] = (map.hazards ?? []).map(hazard => ({
		kind: hazard.kind,
		cells: hazard.cells,
		turns: hazard.turns,
		intensity: hazard.intensity,
	}))
	const mobs: ExploreMob[] = this.w.mobs
		.filter(mob => mob.levelId === map.id && mob.active && mob.hp > 0)
		.map(mob => ({
			cell: mob.pos,
			typeId: mob.typeId,
			alignment: mob.alignment,
			// `Statue.levelGenStatue`: the port has no separate flag; only the
			// StatueRoom mobs use these type ids.
			levelGenStatue: mob.typeId === 'mob:statue' || mob.typeId === 'mob:armored-statue',
		}))
	const doorCells: number[] = []
	for (let cell = 0; cell < map.terrain.length; cell++) {
		const terrain = map.terrain[cell]
		if (terrain === Terrain.BARRICADE || terrain === Terrain.LOCKED_DOOR || terrain === Terrain.SECRET_DOOR) doorCells.push(cell)
	}
	return {
		width: map.width,
		rooms,
		heaps,
		hazards,
		mobs,
		doorCells,
		// See `explore-score.ts`: approximated by an unspent crystal key for this
		// depth instead of a `Notes.KeyRecord`.
		unusedCrystalKey: this.depthKey('item:crystal-key') !== undefined,
	}
}

/** `RegularLevel.levelExplorePercent`, or `null` for floors upstream does not score. */
export function levelExplorePercentImpl(this: Engine): number | null {
	const facts = this.floorExploreFacts()
	return facts === null ? null : levelExplorePercent(facts)
}

/** `Dungeon.updateLevelExplored`: `Statistics.floorsExplored.put(depth, percent)`. */
export function recordLevelExploredImpl(this: Engine): void {
	const percent = this.levelExplorePercent()
	if (percent === null) return
	const stats = this.stats()
	const depth = this.map().depth
	stats.floorsExplored = { ...(stats.floorsExplored ?? {}), [String(depth)]: percent }
}
