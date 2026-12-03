/*
 * Shattered Dungeon Web — Java-compatible gameplay random number generator.
 *
 * Derived from:
 *   SPD-classes/src/main/java/com/watabou/utils/Random.java
 *   https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/SPD-classes/src/main/java/com/watabou/utils/Random.java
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
 * The underlying 48-bit linear congruential generator is the algorithm of
 * java.util.Random (OpenJDK). The MX3 seed scrambler is by Jon Maiga
 * (jonkagstrom.com) and is released under CC0.
 *
 * TypeScript translation for Shattered Dungeon Web, 2026. This is a modified
 * translation, not the original source; see the pinned upstream source for the
 * source mapping and the notes below for known differences.
 *
 * This module is deterministic, DOM-free and never calls Math.random(). It
 * also never reads the wall clock or entropy APIs on its own: every base /
 * unseeded generator seed must be supplied by the caller through
 * `GameRandomOptions.seedSource`. That keeps headless replay reproducible and
 * keeps Web Crypto/time acquisition in an adapter. Gameplay code must use
 * this module instead of Math.random().
 */

import type { RandomState } from './contracts'

const LCG_MULTIPLIER = 0x5deece66dn;
const LCG_ADDEND = 0xbn;
const STATE_MASK = (1n << 48n) - 1n;
const LONG_MIN = -(1n << 63n);
const LONG_MAX = (1n << 63n) - 1n;
const INT_MIN = -2147483648;
const INT_MAX = 2147483647;
const FLOAT_UNIT_24 = 16777216; // 2^24, divisor used by java.util.Random.nextFloat
const DOUBLE_UNIT_53 = 9007199254740992; // 2^53, unit used by nextDouble
const MX3_MULTIPLIER = 0xbea225f9eb34556dn;

/** Stable schema id for standalone JavaRandom state. */
export const RANDOM_STATE_SCHEMA = 'shattered-dungeon-web/random' as const;
/** Current state contract version. Bump only with a documented migration. */
export const RANDOM_STATE_VERSION = '1' as const;
/** Compact JavaRandom state prefix: `java48:<version>:<state>:<draws>`. */
export const JAVA_RANDOM_STATE_PREFIX = 'java48' as const;

/** A Java `long` seed supplied exactly as a bigint or decimal string. */
export type RandomLong = bigint | number | string;

/**
 * JSON-safe generator state. Every field is a string so states can be stored
 * in a save envelope without bigint/number precision loss.
 */
export interface JavaRandomState {
	readonly schema: typeof RANDOM_STATE_SCHEMA;
	readonly version: typeof RANDOM_STATE_VERSION;
	readonly kind: 'java48';
	/** Unsigned 48-bit internal LCG state, decimal. */
	readonly state: string;
	/** Number of underlying next(bits) calls since seeding/restore, decimal. */
	readonly draws: string;
}

/**
 * Engine save contract from src/game/contracts.ts. The stack is stored
 * bottom/base first and top/current last, and every value is a JSON-safe
 * string. `draws` is diagnostic/audit data; it never influences a draw.
 */
export type GameRandomState = RandomState

/** Stable algorithm id used by src/game/contracts.ts RandomState. */
export const GAME_RANDOM_ALGORITHM = 'java-random-48-mx3-v1' as const;

export interface GameRandomOptions {
	/**
	 * Required for a new game: source of every unseeded seed (the initial/base
	 * generator, resetGenerators(), and pushGenerator() with no argument).
	 * Optional when restoring a saved stack via GameRandom.fromState, where it
	 * is retained only for future unseeded operations. The module never reads
	 * Web Crypto, Date or performance itself. For deterministic runs return the
	 * run seed; for adapter-level entropy, mix collected parts with
	 * `mixEntropySeed` outside the engine.
	 */
	readonly seedSource?: () => RandomLong;
	/**
	 * Mirrors `Game.reportException` for the non-poppable base generator.
	 * Upstream reports the exception and keeps the base generator; the default
	 * here records `lastError` and does not throw. Pass a reporter to surface
	 * the diagnostic in an engine log.
	 */
	readonly onError?: (error: Error) => void;
}

const RESTORE_TOKEN: unique symbol = Symbol('game-random-restore');
interface InternalGameRandomOptions extends GameRandomOptions {
	readonly [RESTORE_TOKEN]?: true;
}

function toJavaLong(value: RandomLong, label: string): bigint {
	let result: bigint;
	if (typeof value === 'bigint') {
		result = value;
	} else if (typeof value === 'number') {
		if (!Number.isInteger(value) || !Number.isSafeInteger(value)) {
			throw new RangeError(
				`${label} must be an integer within Number.MAX_SAFE_INTEGER when given as a number; use bigint or a decimal string for the full Java long range`,
			);
		}
		result = BigInt(value);
	} else if (typeof value === 'string') {
		const text = value.trim();
		if (!/^[+-]?[0-9]+$/.test(text)) {
			throw new TypeError(`${label} must be a decimal Java long string`);
		}
		result = BigInt(text);
	} else {
		throw new TypeError(`${label} must be a bigint, safe integer or decimal string`);
	}
	if (result < LONG_MIN || result > LONG_MAX) {
		throw new RangeError(`${label} is outside the Java signed 64-bit range`);
	}
	return result;
}

function assertJavaInt(value: number, label: string): number {
	if (!Number.isInteger(value) || value < INT_MIN || value > INT_MAX) {
		throw new RangeError(`${label} must be a Java int in [-2147483648, 2147483647]`);
	}
	return value;
}

function toFloat32(value: number, label: string): number {
	if (typeof value !== 'number') {
		throw new TypeError(`${label} must be a number representing a Java float`);
	}
	return Math.fround(value);
}

/** Java's `(int)` cast from a float: truncate toward zero, saturate, NaN -> 0. */
function javaFloatToInt(value: number): number {
	if (Number.isNaN(value)) return 0;
	if (value >= INT_MAX) return INT_MAX;
	if (value <= INT_MIN) return INT_MIN;
	return Math.trunc(value);
}

function assertBits(bits: number): number {
	if (!Number.isInteger(bits) || bits < 1 || bits > 32) {
		throw new RangeError('bits must be an integer in [1, 32]');
	}
	return bits;
}

function mix64(value: bigint): bigint {
	let z = BigInt.asUintN(64, value);
	z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n);
	z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94d049bb133111ebn);
	return BigInt.asIntN(64, z ^ (z >> 31n));
}

/**
 * Pure 64-bit mix for adapter-collected entropy. The core never calls
 * Web Crypto/Date/performance itself; an adapter can pass those observations
 * here and give the result to `GameRandomOptions.seedSource`. Identical parts
 * always produce the same Java long. Math.random() is never used.
 */
export function mixEntropySeed(parts: readonly RandomLong[]): bigint {
	let mixed = 0n;
	for (let i = 0; i < parts.length; i++) {
		const part = BigInt.asUintN(64, toJavaLong(parts[i]!, 'entropy part'));
		mixed = BigInt.asUintN(
			64,
			mixed + part * 0x9e3779b97f4a7c15n + BigInt(i + 1),
		);
		mixed = BigInt.asUintN(64, mix64(mixed));
	}
	return BigInt.asIntN(64, mix64(mixed));
}

/**
 * MX3 seed scrambler. Exactly the upstream arithmetic: every XOR and
 * multiply uses Java signed 64-bit overflow semantics, and the unsigned
 * right shifts operate on the 64-bit bit pattern.
 */
export function scrambleSeed(seed: RandomLong): bigint {
	let value = BigInt.asIntN(64, toJavaLong(seed, 'seed'));
	value = BigInt.asIntN(64, value ^ (BigInt.asUintN(64, value) >> 32n));
	value = BigInt.asIntN(64, value * MX3_MULTIPLIER);
	value = BigInt.asIntN(64, value ^ (BigInt.asUintN(64, value) >> 29n));
	value = BigInt.asIntN(64, value * MX3_MULTIPLIER);
	value = BigInt.asIntN(64, value ^ (BigInt.asUintN(64, value) >> 32n));
	value = BigInt.asIntN(64, value * MX3_MULTIPLIER);
	value = BigInt.asIntN(64, value ^ (BigInt.asUintN(64, value) >> 29n));
	return value;
}

function initialScramble(seed: bigint): bigint {
	return BigInt.asUintN(48, seed ^ LCG_MULTIPLIER);
}

function parseStateDecimal(text: string): bigint {
	if (!/^(0|[1-9][0-9]*)$/.test(text)) {
		throw new TypeError('state must be an unsigned decimal string');
	}
	const state = BigInt(text);
	if (state > STATE_MASK) {
		throw new RangeError('state is outside the unsigned 48-bit range');
	}
	return state;
}

function parseDrawsDecimal(text: string): bigint {
	if (!/^(0|[1-9][0-9]*)$/.test(text)) {
		throw new TypeError('draws must be an unsigned decimal string');
	}
	return BigInt(text);
}

export interface JavaRandomSnapshot {
	readonly state48: bigint;
	readonly draws: bigint;
}

/** Parse and validate a JSON-safe JavaRandom state (object, JSON or compact form). */
export function parseJavaRandomState(input: JavaRandomState | string): JavaRandomSnapshot {
	if (typeof input === 'string') {
		const text = input.trim();
		if (text.startsWith('{')) {
			let parsed: unknown;
			try {
				parsed = JSON.parse(text);
			} catch {
				throw new TypeError('JavaRandom state is not valid JSON');
			}
			return parseJavaRandomState(parsed as JavaRandomState);
		}
		const match = new RegExp(
			`^${JAVA_RANDOM_STATE_PREFIX}:${RANDOM_STATE_VERSION}:(0|[1-9][0-9]*):(0|[1-9][0-9]*)$`,
		).exec(text);
		if (!match) {
			throw new TypeError('JavaRandom state string must look like java48:1:<state>:<draws>');
		}
		return { state48: parseStateDecimal(match[1]!), draws: parseDrawsDecimal(match[2]!) };
	}
	if (typeof input !== 'object' || input === null) {
		throw new TypeError('JavaRandom state must be an object or string');
	}
	if (
		input.schema !== RANDOM_STATE_SCHEMA ||
		input.version !== RANDOM_STATE_VERSION ||
		input.kind !== 'java48'
	) {
		throw new TypeError('Unsupported JavaRandom state schema/version/kind');
	}
	if (typeof input.state !== 'string' || typeof input.draws !== 'string') {
		throw new TypeError('JavaRandom state.state and state.draws must be strings');
	}
	return { state48: parseStateDecimal(input.state), draws: parseDrawsDecimal(input.draws) };
}

/**
 * Faithful wrapper around `java.util.Random`: 48-bit LCG, bounded nextInt
 * rejection sampling, nextLong, float32 nextFloat and nextDouble.
 *
 * The upstream unseeded `new java.util.Random()` is not available here: the
 * caller must supply a seed (the GameRandom stack supplies one from its
 * seedSource). This keeps the core free of wall-clock/Web Crypto reads.
 */
export class JavaRandom {
	private state48: bigint;
	private drawCount: bigint;

	constructor(seed: RandomLong) {
		this.state48 = initialScramble(toJavaLong(seed, 'seed'));
		this.drawCount = 0n;
	}

	/** Unsigned 48-bit internal state, decimal. */
	get seed48(): string {
		return this.state48.toString(10);
	}

	/** Underlying next(bits) call count, decimal. */
	get draws(): string {
		return this.drawCount.toString(10);
	}

	/** `Random.setSeed(long)`, including the initial scramble and draw reset. */
	setSeed(seed: RandomLong): void {
		this.state48 = initialScramble(toJavaLong(seed, 'seed'));
		this.drawCount = 0n;
	}

	/** Protected `next(int bits)` from java.util.Random, exposed for verification. */
	next(bits: number): number {
		const width = assertBits(bits);
		this.state48 = (this.state48 * LCG_MULTIPLIER + LCG_ADDEND) & STATE_MASK;
		this.drawCount++;
		return Number(BigInt.asIntN(32, this.state48 >> BigInt(48 - width)));
	}

	/** Uniform 32-bit signed int, or [0, bound) when a bound is supplied. */
	nextInt(bound?: number): number {
		if (bound === undefined) {
			return this.next(32);
		}
		const max = assertJavaInt(bound, 'bound');
		if (max <= 0) {
			throw new RangeError('bound must be positive');
		}
		if ((max & -max) === max) {
			// Power of two: (int)((bound * (long)next(31)) >> 31)
			return Number((BigInt(max) * BigInt(this.next(31))) >> 31n);
		}
		let bits: number;
		let value: number;
		do {
			bits = this.next(31);
			value = bits % max;
			// This is the non-overflowing equivalent of Java's
			// `bits - value + (max - 1) < 0` int-overflow check.
		} while (bits - value + (max - 1) >= 2147483648);
		return value;
	}

	/** Uniform Java long in [-2^63, 2^63). */
	nextLong(): bigint {
		const high = BigInt(this.next(32));
		const low = BigInt(this.next(32));
		return BigInt.asIntN(64, (high << 32n) + low);
	}

	/** Uniform float32 in [0, 1) with java.util.Random's 24-bit granularity. */
	nextFloat(): number {
		return Math.fround(this.next(24) / FLOAT_UNIT_24);
	}

	/** Uniform double in [0, 1) with java.util.Random's 53-bit granularity. */
	nextDouble(): number {
		const high = BigInt(this.next(26)) << 27n;
		const low = BigInt(this.next(27));
		return Number(high + low) / DOUBLE_UNIT_53;
	}

	nextBoolean(): boolean {
		return this.next(1) !== 0;
	}

	/** JSON-safe snapshot. The 48-bit state is a decimal string. */
	exportState(): JavaRandomState {
		return Object.freeze({
			schema: RANDOM_STATE_SCHEMA,
			version: RANDOM_STATE_VERSION,
			kind: 'java48' as const,
			state: this.seed48,
			draws: this.draws,
		});
	}

	/** Compact string form: `java48:1:<state>:<draws>`. */
	serializeState(): string {
		return `${JAVA_RANDOM_STATE_PREFIX}:${RANDOM_STATE_VERSION}:${this.seed48}:${this.draws}`;
	}

	/** Replace the internal state after fully validating it; invalid input leaves it unchanged. */
	importState(state: JavaRandomState | string): this {
		const parsed = parseJavaRandomState(state);
		this.state48 = parsed.state48;
		this.drawCount = parsed.draws;
		return this;
	}

	/** Construct a generator directly from a saved state without reading entropy. */
	static fromState(state: JavaRandomState | string): JavaRandom {
		const parsed = parseJavaRandomState(state);
		const random = new JavaRandom(0n);
		random.state48 = parsed.state48;
		random.drawCount = parsed.draws;
		return random;
	}
}

interface ParsedGeneratorState {
	readonly seed48: string;
	readonly draws: string;
}

/** Validate a shared RandomState snapshot before mutating a live generator stack. */
function parseGameRandomState(input: GameRandomState | string): readonly ParsedGeneratorState[] {
	let value: unknown = input;
	if (typeof input === 'string') {
		try {
			value = JSON.parse(input);
		} catch {
			throw new TypeError('GameRandom state is not valid JSON');
		}
	}
	if (typeof value !== 'object' || value === null) {
		throw new TypeError('GameRandom state must be an object or JSON object string');
	}
	const candidate = value as Partial<GameRandomState>;
	if (candidate.algorithm !== GAME_RANDOM_ALGORITHM) {
		throw new TypeError('Unsupported GameRandom algorithm');
	}
	if (!Array.isArray(candidate.stack) || candidate.stack.length === 0) {
		throw new TypeError('GameRandom state must contain at least the base generator');
	}
	const parsed: ParsedGeneratorState[] = [];
	for (const entry of candidate.stack as readonly unknown[]) {
		if (typeof entry !== 'object' || entry === null) {
			throw new TypeError('Every GameRandom stack entry must be an object');
		}
		const generator = entry as Partial<ParsedGeneratorState>;
		if (typeof generator.seed48 !== 'string' || typeof generator.draws !== 'string') {
			throw new TypeError('Every GameRandom stack entry needs string seed48 and draws');
		}
		// Validate now so importState is transactional.
		parseStateDecimal(generator.seed48);
		parseDrawsDecimal(generator.draws);
		parsed.push({ seed48: generator.seed48, draws: generator.draws });
	}
	return parsed;
}

/**
 * Upstream `com.watabou.utils.Random` including its generator stack.
 *
 * Naming intentionally follows the Java API (`Float`, `Int`, `IntRange`) so
 * ports can be compared side-by-side with the pinned source. Methods that are
 * synchronized upstream need no lock here: JavaScript executes one thread.
 */
export class GameRandom {
	private generators: JavaRandom[];
	private readonly seedSource: (() => RandomLong) | null;
	private readonly onError: (error: Error) => void;
	private lastErrorValue: Error | null = null;

	constructor(options: GameRandomOptions = {}) {
		const restoring = (options as InternalGameRandomOptions)[RESTORE_TOKEN] === true;
		this.seedSource = options.seedSource ?? null;
		if (!restoring && this.seedSource === null) {
			throw new RangeError(
				'GameRandom requires an explicit seedSource; the core does not read wall clock or Web Crypto',
			);
		}
		this.onError = options.onError ?? (() => {});
		this.generators = [];
		if (!restoring) {
			this.resetGenerators();
		}
	}

	private requireSeedSource(): () => RandomLong {
		if (this.seedSource === null) {
			throw new RangeError(
				'unseeded generator requires an explicit seedSource; this restored stack has none',
			);
		}
		return this.seedSource;
	}

	/**
	 * `Random.resetGenerators()`: discard the stack and install one base seeded
	 * from the caller's seedSource. Upstream's unseeded constructor is modelled
	 * by the seedSource, not by an internal entropy read.
	 */
	resetGenerators(): void {
		this.generators = [new JavaRandom(this.requireSeedSource()())];
		this.lastErrorValue = null;
	}

	/** `Random.pushGenerator()`: seedSource-provided generator on top. */
	pushGenerator(): void;
	/** `Random.pushGenerator(long)`: MX3-scrambled seeded generator on top. */
	pushGenerator(seed: RandomLong): void;
	pushGenerator(seed?: RandomLong): void {
		const generator =
			seed === undefined
				? new JavaRandom(this.requireSeedSource()())
				: new JavaRandom(scrambleSeed(seed));
		this.generators.unshift(generator);
	}

	/**
	 * `Random.popGenerator()`: returns true when a generator was popped.
	 * The base generator is never popped; the error is recorded/reported and
	 * false is returned, matching upstream's report-and-keep behaviour.
	 */
	popGenerator(): boolean {
		if (this.generators.length === 1) {
			const error = new Error('tried to pop the last random number generator!');
			this.lastErrorValue = error;
			this.onError(error);
			return false;
		}
		this.generators.shift();
		return true;
	}

	get stackSize(): number {
		return this.generators.length;
	}

	/** Most recent non-poppable-base diagnostic, if any. */
	get lastError(): Error | null {
		return this.lastErrorValue;
	}

	/** Raw generator access for adapters/diagnostics. Index 0 is the current one. */
	generator(useGeneratorStack = true): JavaRandom {
		return useGeneratorStack
			? this.generators[0]!
			: this.generators[this.generators.length - 1]!;
	}

	/** `Random.Float()` / `Random.Float(boolean)`. */
	Float(): number;
	Float(useGeneratorStack: boolean): number;
	/** `Random.Float(float max)` = Float() * max, with float32 rounding. */
	Float(max: number): number;
	/** `Random.Float(float min, float max)` = min + Float(max - min). */
	Float(min: number, max: number): number;
	Float(first?: boolean | number, second?: number): number {
		if (first === undefined) {
			return this.generators[0]!.nextFloat();
		}
		if (typeof first === 'boolean') {
			return this.generator(first).nextFloat();
		}
		const minOrMax = toFloat32(first, 'max');
		if (second === undefined) {
			return Math.fround(this.generators[0]!.nextFloat() * minOrMax);
		}
		const min = minOrMax;
		const range = Math.fround(toFloat32(second, 'max') - min);
		return Math.fround(min + Math.fround(this.generators[0]!.nextFloat() * range));
	}

	/** Triangular float distribution in [min, max), not a Gaussian. */
	NormalFloat(min: number, max: number): number {
		const low = toFloat32(min, 'min');
		const high = toFloat32(max, 'max');
		const range = Math.fround(high - low);
		const first = this.Float(range);
		const second = this.Float(range);
		return Math.fround(low + Math.fround(Math.fround(first + second) / 2));
	}

	/** `Random.Int()` / `Random.Int(boolean)`. */
	Int(): number;
	Int(useGeneratorStack: boolean): number;
	/** `Random.Int(int max)`, uniformly in [0, max); max <= 0 returns 0 without consuming. */
	Int(max: number): number;
	/** `Random.Int(int max, boolean useGeneratorStack)`. */
	Int(max: number, useGeneratorStack: boolean): number;
	/** `Random.Int(int min, int max)`, upper bound exclusive. */
	Int(min: number, max: number): number;
	Int(first?: boolean | number, second?: boolean | number): number {
		if (first === undefined) {
			return this.generators[0]!.nextInt();
		}
		if (typeof first === 'boolean') {
			return this.generator(first).nextInt();
		}
		const lowerOrMax = assertJavaInt(first, 'max');
		if (second === undefined) {
			return this.intBounded(lowerOrMax, true);
		}
		if (typeof second === 'boolean') {
			return this.intBounded(lowerOrMax, second);
		}
		const upper = assertJavaInt(second, 'max');
		return (lowerOrMax + this.intBounded((upper - lowerOrMax) | 0, true)) | 0;
	}

	/** `Random.IntRange(min, max)`, both bounds inclusive. */
	IntRange(min: number, max: number): number {
		const low = assertJavaInt(min, 'min');
		const high = assertJavaInt(max, 'max');
		return (low + this.intBounded((high - low + 1) | 0, true)) | 0;
	}

	/** `Random.NormalIntRange(min, max)`, both bounds inclusive, triangular. */
	NormalIntRange(min: number, max: number): number {
		const low = assertJavaInt(min, 'min');
		const high = assertJavaInt(max, 'max');
		const range = (high - low + 1) | 0;
		const first = this.generators[0]!.nextFloat();
		const second = this.generators[0]!.nextFloat();
		const sum = Math.fround(first + second);
		const scaled = Math.fround(Math.fround(sum * Math.fround(range)) / 2);
		return (low + javaFloatToInt(scaled)) | 0;
	}

	/** `Random.InvNormalIntRange(min, max)`, both bounds inclusive, inverse triangular. */
	InvNormalIntRange(min: number, max: number): number {
		const low = assertJavaInt(min, 'min');
		const high = assertJavaInt(max, 'max');
		const range = (high - low + 1) | 0;
		const roll1 = this.generators[0]!.nextFloat();
		const roll2 = this.generators[0]!.nextFloat();
		const distance1 = Math.abs(Math.fround(roll1 - 0.5));
		const distance2 = Math.abs(Math.fround(roll2 - 0.5));
		const chosen = distance1 >= distance2 ? roll1 : roll2;
		return (low + javaFloatToInt(Math.fround(chosen * Math.fround(range)))) | 0;
	}

	/** `Random.Long()` / `Random.Long(boolean)`. */
	Long(): bigint;
	Long(useGeneratorStack: boolean): bigint;
	/** `Random.Long(long max)` retains upstream's approximate modulo behaviour. */
	Long(max: RandomLong): bigint;
	Long(first?: boolean | RandomLong): bigint {
		if (first === undefined) {
			return this.generators[0]!.nextLong();
		}
		if (typeof first === 'boolean') {
			return this.generator(first).nextLong();
		}
		const max = toJavaLong(first, 'max');
		let result = this.generators[0]!.nextLong();
		if (result < 0n) {
			result += LONG_MAX;
		}
		if (max === 0n) {
			throw new RangeError('max must not be zero');
		}
		return result % max;
	}

	/**
	 * `Random.chances(float[])`: negative weights count as zero, a total <= 0
	 * returns -1 without consuming a random number, and the normal path
	 * consumes exactly one Float(sum). All accumulation is float32.
	 */
	chances(weights: readonly number[]): number {
		if (!Array.isArray(weights)) {
			throw new TypeError('chances weights must be an array');
		}
		const length = weights.length;
		let sum = 0;
		for (let i = 0; i < length; i++) {
			sum = Math.fround(sum + Math.max(0, Math.fround(weights[i]!)));
		}
		if (sum <= 0) {
			return -1;
		}
		let value = this.Float(sum);
		sum = 0;
		for (let i = 0; i < length; i++) {
			sum = Math.fround(sum + Math.max(0, Math.fround(weights[i]!)));
			if (value < sum) {
				return i;
			}
		}
		return -1;
	}

	/** `Random.index(Collection)`: uniform index in [0, size). */
	index(collection: readonly unknown[] | { readonly size: number }): number {
		const size = Array.isArray(collection)
			? collection.length
			: (collection as { readonly size: number }).size;
		return this.intBounded(assertJavaInt(size, 'collection size'), true);
	}

	/** `Random.oneOf(T...)`. */
	oneOf<T>(...items: T[]): T {
		if (items.length === 0) {
			throw new RangeError('oneOf requires at least one item');
		}
		return items[this.Int(items.length)]!;
	}

	/** `Random.element(T[])`; `max` keeps upstream's "consider first max entries" form. */
	element<T>(array: readonly T[], max?: number): T;
	/** `Random.element(Collection)`: null for an empty collection. */
	element<T>(collection: Iterable<T>): T | null;
	element<T>(input: readonly T[] | Iterable<T>, max?: number): T | null {
		if (Array.isArray(input)) {
			const array = input as readonly T[];
			const bound = max === undefined ? array.length : assertJavaInt(max, 'max');
			if (array.length === 0) {
				throw new RangeError('element requires a non-empty array');
			}
			if (bound < 0 || bound > array.length) {
				throw new RangeError('max must be within the array length');
			}
			return array[this.Int(bound)]!;
		}
		return this.elementOf(input as Iterable<T>);
	}

	/** `Random.element(Collection)` under an unambiguous name. */
	elementOf<T>(collection: Iterable<T>): T | null {
		const values = Array.from(collection);
		return values.length > 0 ? values[this.Int(values.length)]! : null;
	}

	/**
	 * `Random.shuffle(List)` with ArrayList/Collections.shuffle(RandomAccess)
	 * call order: i = size down to 2, draw nextInt(i), swap i-1 with it.
	 */
	shuffle<T>(list: T[]): void {
		for (let i = list.length; i > 1; i--) {
			const j = this.generators[0]!.nextInt(i);
			if (j !== i - 1) {
				const temp = list[i - 1]!;
				list[i - 1] = list[j]!;
				list[j] = temp;
			}
		}
	}

	/** `Random.shuffle(T[])`: ascending i, Int(i, length) draw order. */
	shuffleArray<T>(array: T[]): void {
		for (let i = 0; i < array.length - 1; i++) {
			const j = this.Int(i, array.length);
			if (j !== i) {
				const temp = array[i]!;
				array[i] = array[j]!;
				array[j] = temp;
			}
		}
	}

	/** `Random.shuffle(int[])`: same draw order as shuffleArray. */
	shuffleInts(array: number[] | Int32Array): void {
		for (let i = 0; i < array.length - 1; i++) {
			const j = this.Int(i, array.length);
			if (j !== i) {
				const temp = array[i]!;
				array[i] = array[j]!;
				array[j] = temp;
			}
		}
	}

	/** `Random.shuffle(U[], V[])`: keeps two parallel arrays in lockstep. */
	shufflePairs<U, V>(first: U[], second: V[]): void {
		if (first.length !== second.length) {
			throw new RangeError('shufflePairs requires equal-length arrays');
		}
		for (let i = 0; i < first.length - 1; i++) {
			const j = this.Int(i, first.length);
			if (j !== i) {
				const firstTemp = first[i]!;
				first[i] = first[j]!;
				first[j] = firstTemp;
				const secondTemp = second[i]!;
				second[i] = second[j]!;
				second[j] = secondTemp;
			}
		}
	}

	/**
	 * JSON-safe snapshot matching src/game/contracts.ts RandomState:
	 * bottom/base first, top/current last, all leaf values strings.
	 */
	exportState(): GameRandomState {
		const stack = this.generators
			.slice()
			.reverse()
			.map(generator =>
				Object.freeze({ seed48: generator.seed48, draws: generator.draws }),
			);
		return Object.freeze({
			algorithm: GAME_RANDOM_ALGORITHM,
			stack: Object.freeze(stack),
		});
	}

	exportStateJson(): string {
		return JSON.stringify(this.exportState());
	}

	/**
	 * Transactional restore from the shared contract shape. `seed48` is the
	 * internal 48-bit state and is restored directly; MX3 is never re-applied.
	 */
	importState(state: GameRandomState | string): void {
		const parsed = parseGameRandomState(state);
		const restoredBottomFirst = parsed.map(generator =>
			JavaRandom.fromState({
				schema: RANDOM_STATE_SCHEMA,
				version: RANDOM_STATE_VERSION,
				kind: 'java48',
				state: generator.seed48,
				draws: generator.draws,
			}),
		);
		this.generators = restoredBottomFirst.reverse();
		this.lastErrorValue = null;
	}

	/**
	 * Restore a complete generator stack without invoking seedSource, so a
	 * restore never reads a clock/entropy source. A supplied seedSource is
	 * retained only for future unseeded push/reset operations.
	 */
	static fromState(state: GameRandomState | string, options: GameRandomOptions = {}): GameRandom {
		const random = new GameRandom({ ...options, [RESTORE_TOKEN]: true } as InternalGameRandomOptions);
		random.importState(state);
		return random;
	}

	private intBounded(max: number, useGeneratorStack: boolean): number {
		if (max <= 0) {
			return 0;
		}
		return this.generator(useGeneratorStack).nextInt(max);
	}
}
