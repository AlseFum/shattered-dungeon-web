/**
 * `RegularLevel.levelExplorePercent` + `Dungeon.updateLevelExplored`.
 *
 * Pinned sources:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/RegularLevel.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Level.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Dungeon.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/Statistics.java
 *
 * A floor counts as not explored when it still holds an unreached room:
 * an undiscovered/container heap, an unopened eternal fire, a live
 * level-generated statue or mimic, a barricade/locked/secret door, or an unused
 * crystal key for a crystal-key special room. Upstream reduces the score by
 * 50%/30%/20% for the first/second/third missed room.
 *
 * Explicit deviations from the pinned source (both are data the port does not
 * model):
 *   - `Heap.autoExplored` is carried on the port heap state; runtime drops set
 *     it, level-generation heaps do not (same as upstream `GameScene.add`).
 *   - The unused-crystal-key check reads `Notes.KeyRecord` in upstream. The port
 *     approximates the record with an *unspent crystal key for this depth* in
 *     the hero's inventory: picking up a key and later using it is exact, while
 *     dropping a picked-up key would (upstream) keep the record and here stops
 *     counting it.
 *
 * This module is pure: it has no DOM, storage, Vue, timer or engine imports.
 */

export interface ExploreRoom {
	readonly type: string
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

export interface ExploreHeap {
	readonly cell: number
	readonly seen: boolean
	readonly type: string
	/** The heap holds at least one `Key` item (`i instanceof Key`). */
	readonly containsKey: boolean
	/** `Heap.autoExplored`: heaps created after level generation are ignored. */
	readonly autoExplored?: boolean
}

export interface ExploreHazard {
	readonly kind: string
	readonly cells: readonly number[]
	readonly turns: number
	readonly intensity: readonly number[] | undefined
}

export interface ExploreMob {
	readonly cell: number
	readonly typeId: string
	readonly alignment: 'ally' | 'neutral' | 'enemy'
	/** Level-generated `Statue` / `ArmoredStatue` (`Statue.levelGenStatue`). */
	readonly levelGenStatue: boolean
}

export interface ExploreScoreFacts {
	readonly width: number
	readonly rooms: readonly ExploreRoom[]
	readonly heaps: readonly ExploreHeap[]
	readonly hazards: readonly ExploreHazard[]
	readonly mobs: readonly ExploreMob[]
	/** Cells whose terrain is BARRICADE, LOCKED_DOOR or SECRET_DOOR. */
	readonly doorCells: readonly number[]
	/** `Notes.getRecords(KeyRecord)` contains an unused CrystalKey for this depth. */
	readonly unusedCrystalKey: boolean
}

/** Heap types that still count as explored once seen (`Heap.Type.HEAP`/`FOR_SALE`/`CRYSTAL_CHEST`). */
const EXPLORED_HEAP_TYPES: ReadonlySet<string> = new Set(['heap', 'for_sale', 'crystal_chest'])

/** Room types (`SpecialRoom.CRYSTAL_KEY_SPECIALS`) that hold crystal keys. */
const CRYSTAL_KEY_ROOM_SUFFIXES: readonly string[] = [':pit', ':crystal-vault', ':crystal-choice', ':crystal-path']

const MIMIC_TYPE_IDS: ReadonlySet<string> = new Set([
	'mob:mimic',
	'mob:golden-mimic',
	'mob:ebony-mimic',
	'mob:crystal-mimic',
])

export function exploreRoomAt(rooms: readonly ExploreRoom[], width: number, cell: number): number {
	const x = cell % width
	const y = Math.floor(cell / width)
	for (let index = 0; index < rooms.length; index++) {
		const room = rooms[index]!
		// `Room.inside`: strict interior, borders excluded.
		if (x > room.left && x < room.right && y > room.top && y < room.bottom) return index
	}
	return -1
}

function isLevelGenStatue(mob: ExploreMob): boolean {
	return mob.levelGenStatue && (mob.typeId === 'mob:statue' || mob.typeId === 'mob:armored-statue')
}

/**
 * `MagicalFireRoom.EternalFire` is a separate blob upstream. The port paints it
 * as a `fire` hazard (9999 intensity, decaying) inside the room, so any fire
 * cell inside a `SpecialRoom:magical-fire` counts as the unopened eternal fire.
 */
function magicalFireRoom(facts: ExploreScoreFacts, hazard: ExploreHazard): number {
	if (hazard.kind !== 'fire') return -1
	return hazard.cells
		.map(cell => exploreRoomAt(facts.rooms, facts.width, cell))
		.find(index => index >= 0 && facts.rooms[index]!.type.endsWith(':magical-fire')) ?? -1
}

/**
 * `RegularLevel.levelExplorePercent`: 1 / 0.5 / 0.2 / 0 for zero / one / two /
 * three-or-more missed rooms.
 */
export function levelExplorePercent(facts: ExploreScoreFacts): number {
	const missed = new Set<number>()
	const miss = (index: number) => {
		if (index >= 0) missed.add(index)
	}
	const roomAt = (cell: number) => exploreRoomAt(facts.rooms, facts.width, cell)

	for (const heap of facts.heaps) {
		if (heap.autoExplored === true) continue
		if (!heap.seen || !EXPLORED_HEAP_TYPES.has(heap.type)) miss(roomAt(heap.cell))
		else if (heap.containsKey) miss(roomAt(heap.cell))
	}

	for (const hazard of facts.hazards) {
		if (hazard.kind === 'sacrificial-fire' && hazard.cells.length > 0) miss(roomAt(hazard.cells[0]!))
		else miss(magicalFireRoom(facts, hazard))
	}

	for (const mob of facts.mobs) {
		if (mob.alignment === 'ally') continue
		if (isLevelGenStatue(mob)) {
			// `room(StatueRoom.class)`: the first statue room on the floor.
			miss(facts.rooms.findIndex(room => room.type.endsWith(':statue')))
		} else if (MIMIC_TYPE_IDS.has(mob.typeId)) {
			miss(roomAt(mob.cell))
		}
	}

	const neighbours4 = [-1, 1, -facts.width, facts.width]
	for (const cell of facts.doorCells) {
		let candidate = -1
		for (const offset of neighbours4) {
			// Out-of-map neighbours map to negative/overflowing points that no room
			// bounds contain, exactly like upstream `room(i+j)`.
			const room = roomAt(cell + offset)
			// Upstream keeps a candidate once it is already missed; otherwise the
			// last adjacent room wins.
			if (room >= 0 && (candidate < 0 || !missed.has(candidate))) candidate = room
		}
		miss(candidate)
	}

	if (facts.unusedCrystalKey) {
		for (let index = 0; index < facts.rooms.length; index++) {
			if (CRYSTAL_KEY_ROOM_SUFFIXES.some(suffix => facts.rooms[index]!.type.endsWith(suffix))) missed.add(index)
		}
	}

	switch (missed.size) {
		case 0: return 1
		case 1: return 0.5
		case 2: return 0.2
		default: return 0
	}
}
