/**
 * `Mob.Fleeing.getFurther` -> `Dungeon.flee` -> `PathFinder.getStepBack`.
 *
 * Pinned sources:
 *   actors/mobs/Mob.java L1474-L1524 (Fleeing, nowhereToRun)
 *   Dungeon.java L1034-L1093 (findPassable / flee)
 *   SPD-classes utils/PathFinder.java L132-L201 (getStepBack), L204-L380
 *     (buildDistanceMap / buildEscapeDistanceMap)
 *
 * Two-phase retreat:
 *   1. `buildEscapeDistanceMap` BFS from the threat records the threat distance
 *      of every reachable cell and sets the target distance to
 *      `distance(cur) + lookahead` (8, or 4 while terrified/dread).
 *   2. Terrified mobs cannot approach the threat: a second BFS marks cells with
 *      a smaller distance than `cur` impassable and reduces the target distance
 *      when that leaves nothing further away.
 *   3. Multi-source distance map from every cell at the target distance, then
 *      one strictly-descending step in `dir` order.
 *
 * Pure rules only; the engine supplies the passability maps, fear state and the
 * occupied-cell predicate (`Dungeon.flee`'s char loop).
 */

const MAX = 0x7fffffff

/** `PathFinder.dir`: order used for the final descending step. */
function dirOffsets(width: number): number[] {
	return [-1, +1, -width, +width, -width - 1, -width + 1, +width - 1, +width + 1]
}

/** `PathFinder.dirLR`: order used by every BFS neighbour loop. */
function dirLROffsets(width: number): number[] {
	return [-width - 1, -1, -width + 1, -width, +width, +1 - width, +1, +width + 1]
}

/** `for (int i = start; i < dirLR.length - end; i++)` with the left/right column wrap guard. */
function neighbourRange(step: number, width: number): { start: number; end: number } {
	const start = step % width === 0 ? 3 : 0
	const end = (step + 1) % width === 0 ? 3 : 0
	return { start, end }
}

/**
 * `PathFinder.buildEscapeDistanceMap`: BFS from the threat, returning the
 * distance array plus the highest recorded distance (the `destDist` cap when it
 * was reached).
 */
function escapeDistanceMap(cur: number, from: number, lookAhead: number, passable: readonly boolean[], width: number, size: number): { readonly distance: number[]; readonly maxDistance: number } {
	const distance = new Array<number>(size).fill(MAX)
	const dirLR = dirLROffsets(width)
	const queue: number[] = [from]
	let head = 0
	let destDist = MAX
	let dist = 0
	distance[from] = 0
	while (head < queue.length) {
		const step = queue[head++]!
		dist = distance[step]!
		if (dist > destDist) return { distance, maxDistance: destDist }
		if (step === cur) destDist = dist + lookAhead
		const nextDistance = dist + 1
		const { start, end } = neighbourRange(step, width)
		for (let i = start; i < dirLR.length - end; i++) {
			const n = step + dirLR[i]!
			if (n >= 0 && n < size && passable[n] && distance[n]! > nextDistance) {
				queue.push(n)
				distance[n] = nextDistance
			}
		}
	}
	return { distance, maxDistance: dist }
}

/** `PathFinder.buildDistanceMap(from, goals, passable)`; false when the source is a goal or unreachable. */
function buildDistanceMapFromGoals(cur: number, goals: readonly boolean[], passable: readonly boolean[], width: number, size: number): { readonly found: boolean; readonly distance: number[] } {
	const distance = new Array<number>(size).fill(MAX)
	if (goals[cur]) return { found: false, distance }
	const dirLR = dirLROffsets(width)
	const queue: number[] = []
	for (let cell = 0; cell < size; cell++) {
		if (goals[cell]) { queue.push(cell); distance[cell] = 0 }
	}
	let head = 0
	let found = false
	while (head < queue.length) {
		const step = queue[head++]!
		if (step === cur) { found = true; break }
		const nextDistance = distance[step]! + 1
		const { start, end } = neighbourRange(step, width)
		for (let i = start; i < dirLR.length - end; i++) {
			const n = step + dirLR[i]!
			if (n === cur || (n >= 0 && n < size && passable[n] && distance[n]! > nextDistance)) {
				queue.push(n)
				distance[n] = nextDistance
			}
		}
	}
	return { found, distance }
}

/**
 * `PathFinder.getStepBack(cur, from, lookahead, passable, canApproachFromPos)`.
 * `passable` may be mutated by the terror branch (a copy belongs to the caller).
 */
export function getStepBack(
	cur: number,
	from: number,
	lookahead: number,
	passable: boolean[],
	canApproachFromPos: boolean,
	width: number,
	size: number,
): number {
	const escapeMap = escapeDistanceMap(cur, from, lookahead, passable, width, size)
	const escapeDistance = escapeMap.distance
	let d = escapeMap.maxDistance
	if (d === 0) return -1
	if (!canApproachFromPos) {
		// Terrified/dread mobs cannot walk toward the threat.
		const queued = new Array<boolean>(size).fill(false)
		const queue: number[] = [cur]
		queued[cur] = true
		let head = 0
		let newD = escapeDistance[cur]!
		const dirLR = dirLROffsets(width)
		while (head < queue.length) {
			const step = queue[head++]!
			if (escapeDistance[step]! > newD) newD = escapeDistance[step]!
			const { start, end } = neighbourRange(step, width)
			for (let i = start; i < dirLR.length - end; i++) {
				const n = step + dirLR[i]!
				if (n >= 0 && n < size && passable[n]) {
					if (escapeDistance[n]! < escapeDistance[cur]!) passable[n] = false
					else if (escapeDistance[n]! >= escapeDistance[step]! && !queued[n]) { queue.push(n); queued[n] = true }
				}
			}
		}
		d = Math.min(newD, d)
	}
	const goals = new Array<boolean>(size).fill(false)
	for (let cell = 0; cell < size; cell++) goals[cell] = escapeDistance[cell] === d
	const built = buildDistanceMapFromGoals(cur, goals, passable, width, size)
	if (!built.found) return -1
	const distance = built.distance
	const dir = dirOffsets(width)
	let minD = distance[cur]!
	let mins = cur
	for (const offset of dir) {
		const n = cur + offset
		if (n < 0 || n >= size) continue
		const thisD = distance[n]!
		if (thisD < minD) { minD = thisD; mins = n }
	}
	return mins
}

/** `Dungeon.findPassable(ch, pass, vis, false, true)` for the flee path. */
export function fleePassable(options: {
	readonly passable: readonly boolean[]
	readonly avoid: readonly boolean[]
	readonly openSpace: readonly boolean[] | null
	readonly flying: boolean
	readonly amok: boolean
}): boolean[] {
	const pass = options.passable.map((value, cell) => (options.flying || options.amok) ? value || options.avoid[cell] === true : value)
	if (options.openSpace) {
		for (let cell = 0; cell < pass.length; cell++) pass[cell] = pass[cell]! && options.openSpace[cell] === true
	}
	return pass
}

/**
 * `Dungeon.flee(ch, from, passable, fov, true)`. `from` is the threat cell.
 * Returns -1 when there is no retreat step.
 */
export function fleeStep(options: {
	readonly width: number
	readonly height: number
	readonly cur: number
	readonly from: number
	readonly passable: readonly boolean[]
	readonly avoid: readonly boolean[]
	readonly openSpace: readonly boolean[] | null
	readonly flying: boolean
	readonly amok: boolean
	readonly feared: boolean
	readonly occupied: (cell: number) => boolean
}): number {
	const size = options.width * options.height
	if (options.from < 0 || options.from >= size) return -1
	const passable = fleePassable(options)
	passable[options.cur] = true
	const lookahead = options.feared ? 4 : 8
	const canApproachFromPos = !options.feared
	let step = getStepBack(options.cur, options.from, lookahead, passable, canApproachFromPos, options.width, size)
	// `chars = true`: only treat the chosen retreat step as impassable.
	while (step !== -1 && options.occupied(step)) {
		passable[step] = false
		step = getStepBack(options.cur, options.from, lookahead, passable, canApproachFromPos, options.width, size)
	}
	return step
}
