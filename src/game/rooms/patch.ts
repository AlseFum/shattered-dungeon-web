/*
 * Shattered Dungeon Web — upstream Patch and local distance-map helpers.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Patch.java
 *   SPD-classes/src/main/java/com/watabou/utils/PathFinder.java (buildDistanceMap)
 * at the pinned upstream commit.
 *
 *
 * arithmetic mirror the pinned source. The distance helper is a local
 * reachability equivalent of PathFinder's 8-neighbour BFS; it is used only
 * for the same level-generation connectivity checks as upstream.
 */

import { f32Add, f32Mul, f32Sub, type GenerationRandom } from './geometry'

/** Exact upstream `Patch.generate`. */
export function generatePatch(
	random: GenerationRandom,
	w: number,
	h: number,
	fillInput: number,
	clustering: number,
	forceFillRate: boolean,
): boolean[] {
	const length = w * h

	let cur: boolean[] = new Array<boolean>(length).fill(false)
	let off: boolean[] = new Array<boolean>(length).fill(false)

	let fill = fillInput
	let fillDiff = -Math.round(Math.fround(length * fill))

	if (forceFillRate && clustering > 0) {
		fill = f32Add(fill, f32Mul(f32Sub(0.5, fill), 0.5))
	}

	for (let i = 0; i < length; i++) {
		off[i] = random.Float() < fill
		if (off[i]) fillDiff++
	}

	for (let pass = 0; pass < clustering; pass++) {
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const pos = x + y * w
				let count = 0
				let neighbours = 0

				if (y > 0) {
					if (x > 0) {
						if (off[pos - w - 1]) count++
						neighbours++
					}
					if (off[pos - w]) count++
					neighbours++
					if (x < w - 1) {
						if (off[pos - w + 1]) count++
						neighbours++
					}
				}

				if (x > 0) {
					if (off[pos - 1]) count++
					neighbours++
				}
				if (off[pos]) count++
				neighbours++
				if (x < w - 1) {
					if (off[pos + 1]) count++
					neighbours++
				}

				if (y < h - 1) {
					if (x > 0) {
						if (off[pos + w - 1]) count++
						neighbours++
					}
					if (off[pos + w]) count++
					neighbours++
					if (x < w - 1) {
						if (off[pos + w + 1]) count++
						neighbours++
					}
				}

				cur[pos] = 2 * count >= neighbours
				if (cur[pos] !== off[pos]) fillDiff += cur[pos] ? 1 : -1
			}
		}

		const tmp = cur
		cur = off
		off = tmp
	}

	if (forceFillRate && Math.min(w, h) > 2) {
		const neighbours = [-w - 1, -w, -w + 1, -1, 0, +1, +w - 1, +w, +w + 1]
		const growing = fillDiff < 0

		while (fillDiff !== 0) {
			let cell = 0
			let tries = 0

			do {
				cell = random.Int(1, w - 1) + random.Int(1, h - 1) * w
				tries++
			} while (off[cell] !== growing && tries * 10 < length)

			for (const i of neighbours) {
				if (fillDiff !== 0 && off[cell + i] !== growing) {
					off[cell + i] = growing
					fillDiff += growing ? 1 : -1
				}
			}
		}
	}

	return off
}

/** `BArray.not(array, null)` for the patch passability array. */
export function notArray(values: readonly boolean[]): boolean[] {
	const result = new Array<boolean>(values.length)
	for (let i = 0; i < values.length; i++) result[i] = !values[i]
	return result
}

export const UNREACHABLE = 0xffffffff

/**
 * Reachability BFS equivalent to `PathFinder.buildDistanceMap(start, passable)`.
 * The returned distance array has `0` at start and `0xffffffff` for cells
 * that cannot be reached. Like PathFinder, diagonal moves are allowed and the
 * start cell is always distance 0 even if marked impassable.
 */
export function buildDistanceMap(
	width: number,
	height: number,
	start: number,
	passable: readonly boolean[],
): Uint32Array {
	const size = width * height
	const distance = new Uint32Array(size)
	distance.fill(UNREACHABLE)
	if (start < 0 || start >= size) return distance
	const queue = new Int32Array(size)
	let head = 0
	let tail = 0
	queue[tail++] = start
	distance[start] = 0

	while (head < tail) {
		const step = queue[head++]!
		const nextDistance = distance[step]! + 1
		const x = step % width
		const y = (step - x) / width
		for (let dy = -1; dy <= 1; dy++) {
			for (let dx = -1; dx <= 1; dx++) {
				if (dx === 0 && dy === 0) continue
				const nx = x + dx
				const ny = y + dy
				if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
				const n = nx + ny * width
				if (!passable[n]) continue
				if (distance[n]! <= nextDistance) continue
				distance[n] = nextDistance
				queue[tail++] = n
			}
		}
	}

	return distance
}
