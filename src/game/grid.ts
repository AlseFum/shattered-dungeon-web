/*
 * Shattered Dungeon Web — grid neighbours, distance maps, path steps, shadows
 * and the projectile line walk.
 *
 * Derived from the pinned upstream commit
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0:
 *   SPD-classes/src/main/java/com/watabou/utils/PathFinder.java
 *     https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/SPD-classes/src/main/java/com/watabou/utils/PathFinder.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/mechanics/ShadowCaster.java
 *     https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/mechanics/ShadowCaster.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/mechanics/Ballistica.java
 *     https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/mechanics/Ballistica.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Level.java
 *     distance/adjacent/trueDistance/insideMap only
 *     https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Level.java
 *
 * Pixel Dungeon
 * Copyright (C) 2012-2015 Oleg Dolya
 *
 * Shattered Pixel Dungeon
 * Copyright (C) 2014-2026 Evan Debenham
 *
 * This file is part of Shattered Dungeon Web and is free software: you can
 * redistribute it and/or modify it under the terms of the GNU General Public
 * License as published by the Free Software Foundation, either version 3 of
 * the License, or (at your option) any later version.
 *
 * This file is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for
 * more details.
 *
 * You should have received a copy of the GNU General Public License along
 * with this file. If not, see <https://www.gnu.org/licenses/>.
 *
 * TypeScript translation for Shattered Dungeon Web, 2026. This is a modified
 * translation, not the original source. It is intentionally contract-free:
 * width/height and plain boolean arrays are passed in, and no module from the
 * future entity/save contracts is imported. Source mappings and signatures are
 * noted per function below. The port is NOT claimed to be Java-equivalent on
 * degenerate maps; out-of-range scans are clipped deliberately.
 *
 * The module is deterministic and DOM-free. It never reads the wall clock,
 * Math.random or browser APIs.
 */

/**
 * Upstream `Integer.MAX_VALUE`, used by `PathFinder.distance` for cells the
 * BFS did not reach. Kept as `number`, not a typed-array sentinel, so callers
 * can compare directly with `UNREACHABLE`.
 */
export const UNREACHABLE = 0x7fffffff

/** Upstream `ShadowCaster.MAX_DISTANCE`. Larger FOV requests are clamped. */
export const MAX_FOV_DISTANCE = 20

// ---------------------------------------------------------------------------
// Grid coordinates and neighbour offsets
// ---------------------------------------------------------------------------

/** X coordinate of a row-major cell. The caller guarantees a valid cell. */
export function cellX(cell: number, width: number): number {
	return cell % width
}

/** Y coordinate of a row-major cell. The caller guarantees a valid cell. */
export function cellY(cell: number, width: number): number {
	return (cell - (cell % width)) / width
}

/** Row-major cell index for an in-bounds coordinate. */
export function cellOf(x: number, y: number, width: number): number {
	return x + y * width
}

/** True for `0 <= cell < width * height`; unlike `insideMap`, includes borders. */
export function insideBounds(cell: number, width: number, height: number): boolean {
	return Number.isInteger(cell) && cell >= 0 && cell < width * height
}

/**
 * Exact upstream `Level.insideMap`: the outermost row and column are NOT
 * "inside the map". Upstream levels make that border solid, which is why
 * Ballistica and several level routines stop one cell short of it.
 */
export function insideMap(cell: number, width: number, height: number): boolean {
	const length = width * height
	return !(
		cell < width ||
		cell >= length - width ||
		cell % width === 0 ||
		cell % width === width - 1
	)
}

/**
 * Upstream `Level.distance`: Chebyshev metric on the cell grid, ignoring
 * walls, entities and movement cost.
 */
export function gridDistance(width: number, a: number, b: number): number {
	const ax = cellX(a, width)
	const ay = cellY(a, width)
	const bx = cellX(b, width)
	const by = cellY(b, width)
	return Math.max(Math.abs(ax - bx), Math.abs(ay - by))
}

/** Upstream `Level.adjacent` — Chebyshev distance 1 (diagonals included). */
export function isAdjacent(width: number, a: number, b: number): boolean {
	return gridDistance(width, a, b) === 1
}

/** Upstream `Level.trueDistance`, same result and float32 cast semantics. */
export function trueDistance(width: number, a: number, b: number): number {
	const ax = cellX(a, width)
	const ay = cellY(a, width)
	const bx = cellX(b, width)
	const by = cellY(b, width)
	// Java Math.sqrt is IEEE-754 correctly rounded like JS Math.sqrt; the
	// upstream result is a float (32-bit), so apply Math.fround.
	return Math.fround(Math.sqrt(Math.abs(ax - bx) ** 2 + Math.abs(ay - by) ** 2))
}

/**
 * Upstream `PathFinder.NEIGHBOURS4` for this width, in array-access order:
 * `[-w, -1, +1, +w]`.
 */
export function neighbours4(width: number): readonly number[] {
	return [-width, -1, +1, +width]
}

/**
 * Upstream `PathFinder.NEIGHBOURS8` for this width, in array-access order:
 * `[-w-1, -w, -w+1, -1, +1, +w-1, +w, +w+1]`.
 */
export function neighbours8(width: number): readonly number[] {
	return [-width - 1, -width, -width + 1, -1, +1, width - 1, width, width + 1]
}

/**
 * Upstream `PathFinder.NEIGHBOURS9` for this width, in array-access order.
 * The zero entry (the cell itself) sits at index 4.
 */
export function neighbours9(width: number): readonly number[] {
	return [-width - 1, -width, -width + 1, -1, 0, +1, width - 1, width, width + 1]
}

/**
 * Upstream `PathFinder.CIRCLE4`: clockwise order `[-w, +1, +w, -1]`, which is
 * used by logic that needs a rotation rather than array-access order.
 */
export function circle4(width: number): readonly number[] {
	return [-width, +1, +width, -1]
}

/**
 * Upstream `PathFinder.CIRCLE8`: clockwise order
 * `[-w-1, -w, -w+1, +1, +w+1, +w, +w-1, -1]`.
 */
export function circle8(width: number): readonly number[] {
	return [-width - 1, -width, -width + 1, +1, width + 1, width, width - 1, -1]
}

// Delta tables in the same order as neighbours4/neighbours8. Index-based
// offset additions are unsafe at row wraps (cell 0 + (w-1)), so the safe
// neighbour helper validates coordinates instead.
const DELTA4: readonly (readonly [number, number])[] = [
	[0, -1],
	[-1, 0],
	[+1, 0],
	[0, +1],
]

const DELTA8: readonly (readonly [number, number])[] = [
	[-1, -1],
	[0, -1],
	[+1, -1],
	[-1, 0],
	[+1, 0],
	[-1, +1],
	[0, +1],
	[+1, +1],
]

/**
 * Safe neighbour cells of `cell` in `neighbours4`/`neighbours8` order.
 * Out-of-grid offsets are dropped. This is a project helper, not an upstream
 * method; upstream call sites often index raw offsets and rely on solid level
 * borders for safety.
 */
export function neighbourCells(
	cell: number,
	width: number,
	height: number,
	diagonals = true,
): number[] {
	const x = cellX(cell, width)
	const y = cellY(cell, width)
	const deltas = diagonals ? DELTA8 : DELTA4
	const result: number[] = []
	for (const [dx, dy] of deltas) {
		const nx = x + dx
		const ny = y + dy
		if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
		result.push(nx + ny * width)
	}
	return result
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

function assertGrid(
	width: number,
	height: number,
	arrays: readonly (readonly boolean[])[],
): number {
	if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
		throw new RangeError(`grid must have positive integer dimensions, got ${width}x${height}`)
	}
	const size = width * height
	for (let i = 0; i < arrays.length; i++) {
		const array = arrays[i]!
		if (array.length !== size) {
			throw new RangeError(`grid array ${i} has length ${array.length}, expected ${size}`)
		}
	}
	return size
}

function assertCell(cell: number, width: number, height: number, label: string): void {
	if (!Number.isInteger(cell) || cell < 0 || cell >= width * height) {
		throw new RangeError(`${label} ${cell} is outside the ${width}x${height} grid`)
	}
}

// ---------------------------------------------------------------------------
// PathFinder distance maps and path steps
// ---------------------------------------------------------------------------

// Same order as PathFinder.dirLR (BFS expansion order and tie source).
const DIR_LR: readonly (readonly [number, number])[] = [
	[-1, -1],
	[-1, 0],
	[-1, +1],
	[0, -1],
	[0, +1],
	[+1, -1],
	[+1, 0],
	[+1, +1],
]

// Same order as PathFinder.dir (descend loop / step selection order).
const DIR: readonly (readonly [number, number])[] = [
	[-1, 0],
	[+1, 0],
	[0, -1],
	[0, +1],
	[-1, -1],
	[+1, -1],
	[-1, +1],
	[+1, +1],
]

interface DistanceMapResult {
	readonly distance: Int32Array
	readonly found: boolean
}

/**
 * 8-neighbour, unit-cost BFS in upstream `PathFinder.buildDistanceMap` order.
 *
 * The queue and distance array are fresh per call; upstream stores them in
 * static fields (`PathFinder.distance`, `queue`, `goals`, `queued`). The
 * returned array is therefore safe to retain and cannot leak between maps.
 *
 * `stopAt` mirrors the special `n == from` branch: the stop cell may be
 * entered even when impassable, and when its seed/queue entry is dequeued the
 * BFS stops. `limit` mirrors the three-argument overload: expansion of a cell
 * whose neighbour distance would exceed the limit stops the BFS.
 */
function bfs(
	width: number,
	height: number,
	seeds: readonly number[],
	stopAt: number | null,
	passable: readonly boolean[],
	limit: number,
): DistanceMapResult {
	const size = width * height
	const distance = new Int32Array(size)
	distance.fill(UNREACHABLE)

	const queue: number[] = []
	for (const seed of seeds) {
		queue.push(seed)
		distance[seed] = 0
	}

	let head = 0
	let found = false
	while (head < queue.length) {
		const step = queue[head++]!
		if (step === stopAt) {
			found = true
			break
		}
		const nextDistance = distance[step]! + 1
		if (nextDistance > limit) break

		const x = step % width
		const y = (step - x) / width
		for (const [dx, dy] of DIR_LR) {
			const nx = x + dx
			const ny = y + dy
			if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
			const n = nx + ny * width
			// Upstream's `n == from` bypasses the passable test for the goal.
			if (n === stopAt || (passable[n] === true && distance[n]! > nextDistance)) {
				queue.push(n)
				distance[n] = nextDistance
			}
		}
	}

	return { distance, found }
}

/**
 * Exact equivalent of `PathFinder.buildDistanceMap(to, passable)` and its
 * `limit` overload.
 *
 * - 8-neighbour movement, every step costs 1 (Chebyshev distances).
 * - The target is seeded at distance 0 even if it is impassable.
 * - Diagonal movement ignores blocked orthogonal corners, as upstream does.
 * - Unreachable cells stay `UNREACHABLE`.
 * - `limit` follows the upstream early return: cells are assigned distances up
 *   to and including `limit`; the BFS stops as soon as a dequeued cell would
 *   expand to `limit + 1`. Default `Infinity` means no limit.
 */
export function distanceMap(
	width: number,
	height: number,
	target: number,
	passable: readonly boolean[],
	limit: number = Number.POSITIVE_INFINITY,
): Int32Array {
	assertGrid(width, height, [passable])
	assertCell(target, width, height, 'target')
	return bfs(width, height, [target], null, passable, limit).distance
}

/**
 * Upstream `PathFinder.find`: full path from `from` (exclusive) to `to`
 * (inclusive), or `null` when `from === to` or no path exists.
 *
 * Tie-breaking is intentionally the upstream one: the BFS visits neighbours in
 * `dirLR` order and the descent scans `dir` order, keeping the first neighbour
 * with the strictly smallest distance. Returned paths are therefore stable and
 * may prefer diagonals, exactly like the Java code.
 */
export function findPath(
	width: number,
	height: number,
	from: number,
	to: number,
	passable: readonly boolean[],
): number[] | null {
	assertGrid(width, height, [passable])
	assertCell(from, width, height, 'from')
	assertCell(to, width, height, 'to')
	if (from === to) return null

	const { distance, found } = bfs(width, height, [to], from, passable, Number.POSITIVE_INFINITY)
	if (!found) return null

	const path: number[] = []
	let s = from
	do {
		let minD = distance[s]!
		let mins = s
		const x = s % width
		const y = (s - x) / width
		for (const [dx, dy] of DIR) {
			const nx = x + dx
			const ny = y + dy
			// Upstream reads these unchecked. Guarding row wraps only changes
			// maps whose border is not solid; upstream reads these unchecked.
			if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
			const n = nx + ny * width
			const thisD = distance[n]!
			if (thisD < minD) {
				minD = thisD
				mins = n
			}
		}
		// Unreachable once the BFS found a path; a guard against looping
		// forever if a future change breaks that invariant.
		if (mins === s) return null
		s = mins
		path.push(s)
	} while (s !== to)

	return path
}

/**
 * Upstream `PathFinder.getStep`: the single descending step from `from`
 * toward `to`, or `-1` when `from === to` / no path exists.
 *
 * As upstream, when a path exists but no neighbour is strictly closer the
 * function returns `from` itself (not `-1`).
 */
export function findStep(
	width: number,
	height: number,
	from: number,
	to: number,
	passable: readonly boolean[],
): number {
	assertGrid(width, height, [passable])
	assertCell(from, width, height, 'from')
	assertCell(to, width, height, 'to')
	if (from === to) return -1

	const { distance, found } = bfs(width, height, [to], from, passable, Number.POSITIVE_INFINITY)
	if (!found) return -1

	let minD = distance[from]!
	let best = from
	const x = from % width
	const y = (from - x) / width
	for (const [dx, dy] of DIR) {
		const nx = x + dx
		const ny = y + dy
		if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
		const n = nx + ny * width
		const thisD = distance[n]!
		if (thisD < minD) {
			minD = thisD
			best = n
		}
	}
	return best
}

interface EscapeDistanceResult {
	readonly distance: Int32Array
	/** Upstream `buildEscapeDistanceMap` return value. */
	readonly bestDistance: number
}

/**
 * Upstream `buildEscapeDistanceMap(cur, from, lookAhead, passable)`.
 * Returns the escape-distance array (distance 0 at `from`) and the highest
 * distance found, capped at `distance(from, cur) + lookAhead` when that cap is
 * reached during expansion.
 */
function buildEscapeDistanceMap(
	width: number,
	height: number,
	cur: number,
	from: number,
	lookAhead: number,
	passable: readonly boolean[],
): EscapeDistanceResult {
	const size = width * height
	const distance = new Int32Array(size)
	distance.fill(UNREACHABLE)

	const queue: number[] = [from]
	distance[from] = 0
	let head = 0
	let dist = 0
	let destDist = UNREACHABLE

	while (head < queue.length) {
		const step = queue[head++]!
		dist = distance[step]!
		if (dist > destDist) return { distance, bestDistance: destDist }
		if (step === cur) destDist = dist + lookAhead

		const nextDistance = dist + 1
		const x = step % width
		const y = (step - x) / width
		for (const [dx, dy] of DIR_LR) {
			const nx = x + dx
			const ny = y + dy
			if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
			const n = nx + ny * width
			if (passable[n] === true && distance[n]! > nextDistance) {
				queue.push(n)
				distance[n] = nextDistance
			}
		}
	}

	// Upstream returns the last dequeued distance when the queue empties
	// before the look-ahead cap is reached (which is the common case).
	return { distance, bestDistance: dist }
}

/**
 * Upstream `PathFinder.getStepBack` — one step in a direction that increases
 * distance from `from`, or `-1` when no such step exists.
 *
 * `lookAhead` is the preferred escape distance measured from `from`; the real
 * target distance is capped by the farthest reachable cell. With
 * `canApproachFromPos = false`, cells closer to `from` than `cur` are treated
 * as impassable while choosing the retreat direction, so the step cannot move
 * back toward the threat.
 *
 * Unlike upstream, the caller's `passable` array is never mutated: the
 * approach-exclusion branch works on an internal copy. Upstream writes
 * `passable[n] = false` into the array it receives (usually the shared
 * `Dungeon.passable` scratch array). The returned step is unchanged.
 */
export function findStepBack(
	width: number,
	height: number,
	cur: number,
	from: number,
	lookAhead: number,
	passable: readonly boolean[],
	canApproachFromPos: boolean,
): number {
	assertGrid(width, height, [passable])
	assertCell(cur, width, height, 'cur')
	assertCell(from, width, height, 'from')
	if (!Number.isInteger(lookAhead)) throw new RangeError(`lookAhead must be an integer, got ${lookAhead}`)

	const escape = buildEscapeDistanceMap(width, height, cur, from, lookAhead, passable)
	let d = escape.bestDistance
	if (d === 0) return -1

	let work: readonly boolean[] = passable
	if (!canApproachFromPos) {
		const workCopy = passable.slice()
		work = workCopy

		let newD = escape.distance[cur]!
		const queued = new Array<boolean>(width * height).fill(false)
		const queue: number[] = [cur]
		queued[cur] = true
		let head = 0

		while (head < queue.length) {
			const step = queue[head++]!
			if (escape.distance[step]! > newD) newD = escape.distance[step]!

			const x = step % width
			const y = (step - x) / width
			for (const [dx, dy] of DIR_LR) {
				const nx = x + dx
				const ny = y + dy
				if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
				const n = nx + ny * width
				if (workCopy[n] !== true) continue
				if (escape.distance[n]! < escape.distance[cur]!) {
					// Upstream mutates its passable array here.
					workCopy[n] = false
				} else if (escape.distance[n]! >= escape.distance[step]! && !queued[n]) {
					queue.push(n)
					queued[n] = true
				}
			}
		}

		d = Math.min(newD, d)
	}

	const goals = new Array<boolean>(width * height).fill(false)
	const seeds: number[] = []
	for (let i = 0; i < goals.length; i++) {
		if (escape.distance[i]! === d) {
			goals[i] = true
			seeds.push(i)
		}
	}
	// Upstream's multi-goal buildDistanceMap returns false when `from` is one
	// of the goals, even before running a BFS.
	if (goals[cur] === true) return -1

	const { distance, found } = bfs(width, height, seeds, cur, work, Number.POSITIVE_INFINITY)
	if (!found) return -1

	let minD = distance[cur]!
	let mins = cur
	const x = cur % width
	const y = (cur - x) / width
	for (const [dx, dy] of DIR) {
		const nx = x + dx
		const ny = y + dy
		if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
		const n = nx + ny * width
		const thisD = distance[n]!
		if (thisD < minD) {
			minD = thisD
			mins = n
		}
	}
	return mins
}

// ---------------------------------------------------------------------------
// ShadowCaster field of view
// ---------------------------------------------------------------------------

/**
 * Upstream `ShadowCaster.rounding`, indexed `[distance][row]`. Row 0 is 0,
 * matching Java's zero-initialised inner arrays. The table is independent of
 * map size and computed once.
 */
export const FOV_ROUNDING: readonly (readonly number[])[] = (() => {
	const table: number[][] = [[]]
	for (let i = 1; i <= MAX_FOV_DISTANCE; i++) {
		const row = new Array<number>(i + 1).fill(0)
		for (let j = 1; j <= i; j++) {
			// Test the middle of a cell, hence i + 0.5.
			row[j] = Math.min(j, Math.round(i * Math.cos(Math.asin(j / (i + 0.5)))))
		}
		table[i] = row
	}
	return table
})()

/**
 * Exact port of `ShadowCaster.castShadow`, returning the same boolean array it
 * fills.
 *
 * - `losBlocking` is `Level.losBlocking` (Terrain.LOS_BLOCKING), NOT
 *   `Level.passable`: closed doors and high grass are passable but block sight.
 * - `distance` is the viewer's view distance in cells; values above
 *   `MAX_FOV_DISTANCE` clamp to 20, and the distance-2 corner filling is kept.
 * - When `fieldOfView` is supplied it is cleared first (`BArray.setFalse`) and
 *   then filled, exactly like upstream; the same array is returned.
 * - The source cell is always visible.
 *
 * Upstream relies on solid level borders to keep scan coordinates in range and
 * catches any exception by clearing the whole FOV. This port instead clips
 * out-of-grid scan coordinates; that differs only for viewers at/next to the
 * map border or on unbordered maps.
 */
export function computeFov(
	width: number,
	height: number,
	sourceX: number,
	sourceY: number,
	losBlocking: readonly boolean[],
	distance: number,
	fieldOfView?: boolean[],
): boolean[] {
	const size = assertGrid(width, height, [losBlocking])
	if (!Number.isInteger(sourceX) || !Number.isInteger(sourceY) ||
		sourceX < 0 || sourceX >= width || sourceY < 0 || sourceY >= height) {
		throw new RangeError(`source (${sourceX},${sourceY}) is outside the ${width}x${height} grid`)
	}
	if (!Number.isInteger(distance)) {
		throw new TypeError(`fov distance must be an integer, got ${distance}`)
	}
	if (fieldOfView !== undefined && fieldOfView.length !== size) {
		throw new RangeError(`fieldOfView has length ${fieldOfView.length}, expected ${size}`)
	}

	let maxDistance = distance
	if (maxDistance >= MAX_FOV_DISTANCE) maxDistance = MAX_FOV_DISTANCE
	if (maxDistance < 0) maxDistance = 0

	const fov = fieldOfView ?? new Array<boolean>(size).fill(false)
	fov.fill(false)

	// Upstream sets the source before scanning; it is visible even if opaque.
	fov[sourceY * width + sourceX] = true

	let roundingAtDist = FOV_ROUNDING[maxDistance]!
	if (maxDistance === 2) {
		// At vision distance 2 upstream fills the corners of vision.
		roundingAtDist = roundingAtDist.slice()
		;(roundingAtDist as number[])[2] = 2
	}

	function scanOctant(
		row: number,
		lSlope: number,
		rSlope: number,
		mX: number,
		mY: number,
		mXY: boolean,
	): void {
		let inBlocking = false

		for (; row <= maxDistance; row++) {
			// Negative space to traverse: this scan is done.
			if (rSlope < lSlope) return

			let start: number
			if (lSlope === 0) start = 0
			else start = Math.floor((row - 0.5) * lSlope + 0.499)

			let end: number
			if (rSlope === 1) end = roundingAtDist[row]!
			else end = Math.min(roundingAtDist[row]!, Math.ceil((row + 0.5) * rSlope - 0.499))

			// Coordinates as upstream computes them via mX/mY/mXY:
			//   !mXY: x = sourceX + mX*(start+col), y = sourceY + mY*row
			//   mXY:  x = sourceX + mY*row,        y = sourceY + mX*(start+col)
			// The fixed coordinate is checked once; the moving one per column.
			const fixed = mXY ? sourceX + mY * row : sourceY + mY * row
			if (mXY) {
				if (fixed < 0 || fixed >= width) return
			} else if (fixed < 0 || fixed >= height) {
				return
			}
			const base = mXY ? sourceY + mX * start : sourceX + mX * start
			const movingLimit = mXY ? height : width

			for (let col = start; col <= end; col++) {
				// Upstream's slope-end correction for the cell just past a
				// blocking cell.
				if (col === end && inBlocking &&
					Math.ceil((row - 0.5) * rSlope - 0.499) !== end) {
					break
				}

				const moving = base + mX * col
				if (moving < 0 || moving >= movingLimit) {
					// Clip instead of throwing. Skip cells before entering the
					// grid, stop once the scan leaves it.
					if (mX > 0) {
						if (moving >= movingLimit) break
						continue
					}
					if (moving < 0) break
					continue
				}
				const cx = mXY ? fixed : moving
				const cy = mXY ? moving : fixed
				const cell = cy * width + cx

				fov[cell] = true

				if (losBlocking[cell] === true) {
					if (!inBlocking) {
						inBlocking = true
						if (col !== start) {
							scanOctant(
								row + 1,
								lSlope,
								(col - 0.5) / (row + 0.5),
								mX,
								mY,
								mXY,
							)
						}
					}
				} else if (inBlocking) {
					inBlocking = false
					lSlope = (col - 0.5) / (row - 0.5)
				}
			}

			// A row that ends in a blocking cell ends this octant scan.
			if (inBlocking) return
		}
	}

	// Same eight octants and same order as ShadowCaster.castShadow.
	scanOctant(1, 0.0, 1.0, +1, -1, false)
	scanOctant(1, 0.0, 1.0, -1, +1, true)
	scanOctant(1, 0.0, 1.0, +1, +1, true)
	scanOctant(1, 0.0, 1.0, +1, +1, false)
	scanOctant(1, 0.0, 1.0, -1, +1, false)
	scanOctant(1, 0.0, 1.0, +1, -1, true)
	scanOctant(1, 0.0, 1.0, -1, -1, true)
	scanOctant(1, 0.0, 1.0, -1, -1, false)

	return fov
}

// ---------------------------------------------------------------------------
// Ballistica projectile line walk
// ---------------------------------------------------------------------------

/**
 * Upstream `Ballistica` collision flags. Values must never be renumbered;
 * `PROJECTILE` and `MAGIC_BOLT` are OR-combinations of the base flags.
 */
export const BallisticaFlags = Object.freeze({
	STOP_TARGET: 1 << 0,
	STOP_CHARS: 1 << 1,
	STOP_SOLID: 1 << 2,
	IGNORE_SOFT_SOLID: 1 << 3,
	PROJECTILE: (1 << 0) | (1 << 1) | (1 << 2),
	MAGIC_BOLT: (1 << 1) | (1 << 2),
	WONT_STOP: 0,
} as const)

/** Minimal level view needed by the Ballistica port. No contracts import. */
export interface BallisticaWorld {
	readonly width: number
	readonly height: number
	/** `Level.passable`. */
	readonly passable: readonly boolean[]
	/** `Level.solid` (includes closed doors). */
	readonly solid: readonly boolean[]
	/** `Level.avoid` (chasms, traps); missing means all false. */
	readonly avoid?: readonly boolean[]
	/** `Actor.findChar(cell) != null`. Missing means no characters. */
	readonly hasChar?: (cell: number) => boolean
	/**
	 * `Level.insideMap` equivalent. Defaults to the upstream border-excluding
	 * rule. Pass `() => true` for a borderless grid (still bounds-guarded).
	 */
	readonly insideMap?: (cell: number) => boolean
}

/** Upstream `Ballistica` public fields after construction. */
export interface BallisticaResult {
	/** Full line, including cells after the collision cell. */
	readonly path: readonly number[]
	readonly sourcePos: number
	/** Never null after construction: falls back to the last path cell. */
	readonly collisionPos: number
	readonly collisionProperties: number
	/** `path.indexOf(collisionPos)`. */
	readonly dist: number
}

/**
 * Exact port of `new Ballistica(from, to, params)` for a supplied level view.
 *
 * Upstream reads `Dungeon.level.{width,passable,solid,avoid}` and
 * `Actor.findChar`; those inputs are explicit here so the module stays pure.
 * The walk is the upstream Bresenham-with-error variant:
 *
 * - `err = dA / 2` uses Java integer division.
 * - Solid-but-passable terrain (closed door) is a hard stop for
 *   `STOP_SOLID` unless `IGNORE_SOFT_SOLID` is also set.
 * - Non-passable, non-avoid terrain stops the projectile at the PREVIOUS cell
 *   (so effects resolve on the near side of a wall), while the returned path
 *   still contains the wall and everything after it.
 * - `STOP_CHARS` and `STOP_TARGET` collide on the occupied/target cell itself.
 * - The loop stops when `insideMap(cell)` is false; the default upstream rule
 *   excludes the outermost row/column, so a target on the border is never
 *   appended and the collision falls back to the last interior cell.
 */
export function ballistica(
	from: number,
	to: number,
	params: number,
	world: BallisticaWorld,
): BallisticaResult {
	const { width, height, passable, solid } = world
	const size = assertGrid(width, height, [passable, solid])
	if (world.avoid !== undefined) assertGrid(width, height, [world.avoid])
	assertCell(from, width, height, 'from')
	assertCell(to, width, height, 'to')

	const stopTarget = (params & BallisticaFlags.STOP_TARGET) > 0
	const stopChars = (params & BallisticaFlags.STOP_CHARS) > 0
	const stopTerrain = (params & BallisticaFlags.STOP_SOLID) > 0
	const ignoreSoftSolid = (params & BallisticaFlags.IGNORE_SOFT_SOLID) > 0
	const hasChar = world.hasChar ?? (() => false)
	const inMap = world.insideMap ?? ((cell: number) => insideMap(cell, width, height))
	const isAvoid = (cell: number): boolean => world.avoid?.[cell] === true

	const x0 = from % width
	const x1 = to % width
	const y0 = (from - x0) / width
	const y1 = (to - x1) / width

	let dx = x1 - x0
	let dy = y1 - y0

	const stepX = dx > 0 ? +1 : -1
	const stepY = dy > 0 ? +1 : -1

	dx = Math.abs(dx)
	dy = Math.abs(dy)

	let stepA: number
	let stepB: number
	let dA: number
	let dB: number

	if (dx > dy) {
		stepA = stepX
		stepB = stepY * width
		dA = dx
		dB = dy
	} else {
		stepA = stepY * width
		stepB = stepX
		dA = dy
		dB = dx
	}

	const path: number[] = []
	let cell = from
	let err = Math.floor(dA / 2) // Java int division; dA >= 0
	let collisionPos: number | null = null

	const collide = (at: number): void => {
		if (collisionPos === null) collisionPos = at
	}

	// Upstream loops on insideMap alone. The bounds guard is added so a
	// caller-supplied insideMap cannot walk off the array; it changes nothing
	// for the default Level.insideMap semantics.
	while (cell >= 0 && cell < size && inMap(cell)) {
		// Non-passable, non-avoid terrain with no character: collide with the
		// previous cell. Upstream uses this to stop short of walls but not of
		// closed doors.
		if (collisionPos === null && stopTerrain && cell !== from &&
			passable[cell] !== true && !isAvoid(cell) && !hasChar(cell)) {
			collide(path[path.length - 1]!)
		}

		path.push(cell)

		if (collisionPos === null && stopTerrain && cell !== from && solid[cell] === true) {
			if (!(ignoreSoftSolid && (passable[cell] === true || isAvoid(cell)))) {
				collide(cell)
			}
		}
		if (collisionPos === null && cell !== from && stopChars && hasChar(cell)) {
			collide(cell)
		}
		if (collisionPos === null && cell === to && stopTarget) {
			collide(cell)
		}

		cell += stepA

		err += dB
		if (err >= dA) {
			err = err - dA
			cell = cell + stepB
		}
	}

	let resolvedCollision: number
	if (collisionPos !== null) {
		resolvedCollision = collisionPos
	} else if (path.length > 0) {
		resolvedCollision = path[path.length - 1]!
	} else {
		path.push(from)
		resolvedCollision = from
	}

	return {
		path,
		sourcePos: from,
		collisionPos: resolvedCollision,
		collisionProperties: params,
		dist: path.indexOf(resolvedCollision),
	}
}

/**
 * Upstream `Ballistica.subPath(start, end)`: inclusive segment of the full
 * path. Like upstream, an out-of-range request returns `[]` instead of
 * throwing.
 */
export function ballisticaSubPath(
	result: BallisticaResult,
	start: number,
	end: number,
): number[] {
	const last = result.path.length - 1
	const clampedEnd = Math.min(end, last)
	if (start < 0 || start > result.path.length || clampedEnd + 1 < start) return []
	return result.path.slice(start, clampedEnd + 1)
}
