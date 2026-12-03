/*
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * `DM300Sprite.link` pours `SparkParticle.STATIC` from its own emitter at
 * 0.05s while supercharged. Static sparks keep the emitter-local position,
 * live 0.25–0.5s and use the base 5px particle size. This module only samples
 * display positions from a hash, so presentation never consumes gameplay RNG.
 */
export const SUPERCHARGE_INTERVAL_MS = 50
export const SUPERCHARGE_MIN_MS = 250
export const SUPERCHARGE_MAX_MS = 500
const SUPERCHARGE_COUNT = Math.ceil(SUPERCHARGE_MAX_MS / SUPERCHARGE_INTERVAL_MS)

export interface SuperchargeSpark {
	readonly dx: number
	readonly dy: number
	readonly size: number
	readonly alpha: number
}

function hash(seed: number, index: number): number {
	const value = Math.sin(seed * 127.1 + index * 311.7) * 43758.5453
	return value - Math.floor(value)
}

/** One deterministic sample per 0.05s emitter slot that is still alive. */
export function superchargeSparks(seed: number, now: number): SuperchargeSpark[] {
	const slot = Math.floor(now / SUPERCHARGE_INTERVAL_MS)
	const sparks: SuperchargeSpark[] = []
	for (let i = slot - SUPERCHARGE_COUNT + 1; i <= slot; i++) {
		const born = i * SUPERCHARGE_INTERVAL_MS
		const life = SUPERCHARGE_MIN_MS + hash(seed, i * 5 + 1) * (SUPERCHARGE_MAX_MS - SUPERCHARGE_MIN_MS)
		const age = now - born
		if (age < 0 || age >= life) continue
		// The 25x22 DM300 sprite's `centerEmitter` is its middle, not its feet.
		sparks.push({
			dx: (hash(seed, i * 5 + 2) - 0.5) * 18,
			dy: (hash(seed, i * 5 + 3) - 0.5) * 14,
			size: 2 + hash(seed, i * 5 + 4) * 3,
			alpha: 1 - age / life,
		})
	}
	return sparks
}
