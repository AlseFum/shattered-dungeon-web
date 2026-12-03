/*
 * Shattered Dungeon Web — geometry primitives used by the level generators.
 *
 * Derived from:
 *   SPD-classes/src/main/java/com/watabou/utils/Point.java
 *   SPD-classes/src/main/java/com/watabou/utils/PointF.java
 *   SPD-classes/src/main/java/com/watabou/utils/Rect.java
 *   SPD-classes/src/main/java/com/watabou/utils/GameMath.java
 * at the pinned upstream commit.
 *
 *
 * floats are simulated with Math.fround at every operation boundary that the
 * upstream source performs in `float` arithmetic; see the helper names.
 */

export interface GenerationRandom {
	Float(): number
	Float(max: number): number
	Float(min: number, max: number): number
	Int(): number
	Int(max: number): number
	Int(min: number, max: number): number
	IntRange(min: number, max: number): number
	NormalIntRange(min: number, max: number): number
	InvNormalIntRange(min: number, max: number): number
	Long(): bigint
	Long(max: bigint | number | string): bigint
	pushGenerator(): void
	pushGenerator(seed: bigint | number | string): void
	popGenerator(): boolean
	readonly stackSize: number
	chances(weights: readonly number[]): number
	shuffle<T>(list: T[]): void
	shuffleArray<T>(array: T[]): void
	shuffleInts(array: number[] | Int32Array): void
	element<T>(array: readonly T[], max?: number): T
	elementOf<T>(collection: Iterable<T>): T | null
	index(collection: readonly unknown[] | { readonly size: number }): number
}

/** Java `float` rounding. */
export const f32 = Math.fround

export function f32Add(a: number, b: number): number {
	return Math.fround(a + b)
}

export function f32Sub(a: number, b: number): number {
	return Math.fround(a - b)
}

export function f32Mul(a: number, b: number): number {
	return Math.fround(a * b)
}

export function f32Div(a: number, b: number): number {
	return Math.fround(a / b)
}

/** Java `(int)` cast from a float/double: truncate, saturate, NaN -> 0. */
export function javaInt(value: number): number {
	if (Number.isNaN(value)) return 0
	if (value >= 2147483647) return 2147483647
	if (value <= -2147483648) return -2147483648
	return Math.trunc(value)
}

/** Java `Math.round(float|double)`: floor(value + 0.5), special-cased by JS. */
export function javaRound(value: number): number {
	if (Number.isNaN(value)) return 0
	return Math.round(value)
}

export function gate(min: number, value: number, max: number): number {
	if (value < min) return min
	if (value > max) return max
	return value
}

export class Point {
	x: number
	y: number

	constructor()
	constructor(x: number, y: number)
	constructor(other: Point)
	constructor(first?: number | Point, second?: number) {
		if (typeof first === 'object' && first !== null) {
			this.x = first.x
			this.y = first.y
		} else {
			this.x = first ?? 0
			this.y = second ?? 0
		}
	}

	set(x: number, y: number): this {
		this.x = x
		this.y = y
		return this
	}

	setFrom(p: Point): this {
		this.x = p.x
		this.y = p.y
		return this
	}

	clone(): Point {
		return new Point(this.x, this.y)
	}

	offset(dx: number, dy: number): this {
		this.x += dx
		this.y += dy
		return this
	}

	offsetPoint(d: Point): this {
		this.x += d.x
		this.y += d.y
		return this
	}

	equals(p: Point): boolean {
		return p.x === this.x && p.y === this.y
	}

	length(): number {
		return Math.fround(Math.sqrt(this.x * this.x + this.y * this.y))
	}
}

/** Java `PointF`, with float fields. */
export class PointF {
	x: number
	y: number

	constructor()
	constructor(x: number, y: number)
	constructor(p: Point)
	constructor(p: PointF)
	constructor(first?: number | Point | PointF, second?: number) {
		if (typeof first === 'number' || first === undefined) {
			this.x = f32(first ?? 0)
			this.y = f32(second ?? 0)
		} else {
			this.x = f32(first.x)
			this.y = f32(first.y)
		}
	}

	set(x: number, y: number): this {
		this.x = f32(x)
		this.y = f32(y)
		return this
	}

	setFrom(p: PointF): this {
		this.x = p.x
		this.y = p.y
		return this
	}

	clone(): PointF {
		return new PointF(this.x, this.y)
	}

	offset(dx: number, dy: number): this {
		this.x = f32(this.x + dx)
		this.y = f32(this.y + dy)
		return this
	}

	floor(): Point {
		return new Point(Math.trunc(this.x), Math.trunc(this.y))
	}
}

export class Rect {
	left: number
	top: number
	right: number
	bottom: number

	constructor()
	constructor(left: number, top: number, right: number, bottom: number)
	constructor(other: Rect)
	constructor(first?: number | Rect, top?: number, right?: number, bottom?: number) {
		if (typeof first === 'object' && first !== null) {
			this.left = first.left
			this.top = first.top
			this.right = first.right
			this.bottom = first.bottom
		} else {
			this.left = first ?? 0
			this.top = top ?? 0
			this.right = right ?? 0
			this.bottom = bottom ?? 0
		}
	}

	width(): number {
		return this.right - this.left
	}

	height(): number {
		return this.bottom - this.top
	}

	square(): number {
		return this.width() * this.height()
	}

	set(left: number, top: number, right: number, bottom: number): this {
		this.left = left
		this.top = top
		this.right = right
		this.bottom = bottom
		return this
	}

	setFrom(rect: Rect): this {
		return this.set(rect.left, rect.top, rect.right, rect.bottom)
	}

	setPos(x: number, y: number): this {
		return this.set(x, y, x + (this.right - this.left), y + (this.bottom - this.top))
	}

	shift(x: number, y: number): this {
		return this.set(this.left + x, this.top + y, this.right + x, this.bottom + y)
	}

	resize(w: number, h: number): this {
		return this.set(this.left, this.top, this.left + w, this.top + h)
	}

	isEmpty(): boolean {
		return this.right <= this.left || this.bottom <= this.top
	}

	setEmpty(): this {
		this.left = 0
		this.right = 0
		this.top = 0
		this.bottom = 0
		return this
	}

	intersect(other: Rect): Rect {
		return new Rect(
			Math.max(this.left, other.left),
			Math.max(this.top, other.top),
			Math.min(this.right, other.right),
			Math.min(this.bottom, other.bottom),
		)
	}

	union(other: Rect): Rect {
		return new Rect(
			Math.min(this.left, other.left),
			Math.min(this.top, other.top),
			Math.max(this.right, other.right),
			Math.max(this.bottom, other.bottom),
		)
	}

	inside(p: Point): boolean {
		return p.x >= this.left && p.x < this.right && p.y >= this.top && p.y < this.bottom
	}

	/**
	 * Upstream `Rect.center()` consumes `Random.Int(2)` on even dimensions.
	 * Room overrides this with its own inclusive-parity rule.
	 */
	center(random?: GenerationRandom): Point {
		return new Point(
			Math.trunc((this.left + this.right) / 2) +
				((this.right - this.left) % 2 === 0 && random ? random.Int(2) : 0),
			Math.trunc((this.top + this.bottom) / 2) +
				((this.bottom - this.top) % 2 === 0 && random ? random.Int(2) : 0),
		)
	}

	/** Inclusive right/bottom point list, exactly `Rect.getPoints`. */
	getPoints(): Point[] {
		const points: Point[] = []
		for (let i = this.left; i <= this.right; i++) {
			for (let j = this.top; j <= this.bottom; j++) {
				points.push(new Point(i, j))
			}
		}
		return points
	}

	shrink(d = 1): Rect {
		return new Rect(this.left + d, this.top + d, this.right - d, this.bottom - d)
	}
}

/** Java `Collections.shuffle(List, Random)` is implemented by GameRandom.shuffle. */
export function shuffleList<T>(random: GenerationRandom, list: T[]): void {
	random.shuffle(list)
}
