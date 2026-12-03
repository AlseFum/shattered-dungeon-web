/*
 * Self-contained item mechanics that are not wired into the engine yet.
 *
 * This module is deliberately pure: no DOM, no wall clock, no Math.random.
 * Every random decision goes through an injected RNG, and every world fact
 * (grid, actors, candidate item pool) is passed in explicitly. The engine can
 * later call these functions from its item-use / bomb-resolution paths.
 *
 * Upstream sources (pinned 57a4e06a4caf162446d1c28caa7983f0493fecf0):
 *   items/scrolls/ScrollOfTransmutation.java
 *   items/scrolls/InventoryScroll.java
 *   items/scrolls/Scroll.java
 *   items/bombs/Bomb.java
 *   items/bombs/ArcaneBomb.java
 *   items/bombs/FlashBangBomb.java
 *   items/bombs/HolyBomb.java
 *   actors/buffs/Paralysis.java
 *   actors/Char.java (Property.UNDEAD / Property.DEMONIC)
 */

/* ------------------------------------------------------------------ *
 * Scroll of Transmutation
 * ------------------------------------------------------------------ */

/**
 * Item categories relevant to `ScrollOfTransmutation.changeItem`.
 *
 * `brew`/`elixir` are separate from `potion` on purpose: upstream
 * `usableOnItem` allows regular and exotic potions but never brews/elixirs.
 * `armor` exists only so callers can pass every carried item through
 * `isTransmutationTarget`; armor is never a legal target upstream.
 */
export type TransmutationKind =
	| 'melee'
	| 'missile'
	| 'dart'
	| 'staff'
	| 'potion'
	| 'exotic-potion'
	| 'brew'
	| 'elixir'
	| 'scroll'
	| 'exotic-scroll'
	| 'ring'
	| 'wand'
	| 'seed'
	| 'stone'
	| 'artifact'
	| 'trinket'
	| 'armor'
	| 'other'

/** Minimal item shape needed by the transmutation rules. */
export interface TransmutationItem {
	readonly typeId: string
	readonly kind: TransmutationKind
	/** Melee/missile tier (1-5). Transmutation keeps the source tier. */
	readonly tier?: number
	readonly quantity?: number
	/** `Item.trueLevel()`: negative levels are preserved by degrade(). */
	readonly level?: number
	readonly levelKnown?: boolean
	readonly cursed?: boolean
	readonly cursedKnown?: boolean
	/** Artifact uniqueness; unique artifacts cannot be transmuted. */
	readonly unique?: boolean
	/** `Artifact.visiblyUpgraded()` (0-10). */
	readonly visiblyUpgraded?: number
	/** Artifact-specific `levelCap` used by `transferUpgrade`. */
	readonly levelCap?: number
	readonly enchantment?: string | null
	readonly curseInfusionBonus?: number
	readonly masteryPotionBonus?: boolean
	readonly augment?: string | null
	readonly enchantHardened?: boolean
	/** Remaining missile durability (`MissileWeapon.damage(100-left)` on swap). */
	readonly durabilityLeft?: number
	readonly curCharges?: number
	readonly curChargeKnown?: boolean
	readonly resinBonus?: number
	/** TippedDart: only tipped darts are valid missile targets upstream. */
	readonly tipped?: boolean
	/** MagesStaff: current imbued wand type, if any. */
	readonly wandClass?: string
}

/** Regular <-> exotic pair table (`ExoticPotion.regToExo` / `ExoticScroll.regToExo`). */
export interface ExoticPair {
	readonly regular: string
	readonly exotic: string
}

/** Caller-supplied item catalogue; mirrors the engine's content definitions. */
export interface TransmutationWorld {
	/** Every transmutable result item the caller can create. */
	readonly candidates: readonly TransmutationItem[]
	readonly potionPairs?: readonly ExoticPair[]
	readonly scrollPairs?: readonly ExoticPair[]
	/** Upstream `Challenges.isItemBlocked` for randomly generated results. */
	readonly blocked?: (item: TransmutationItem) => boolean
}

/** The scroll being read and its stack state at selection time. */
export interface TransmutationSource {
	readonly typeId: string
	readonly quantity: number
	/**
	 * `InventoryScroll.identifiedByUse`: when the scroll was identified by this
	 * use it has already been detached, so a same-type scroll is selectable.
	 */
	readonly identifiedByUse?: boolean
}

export interface TransmutationTargetOptions {
	/** `Pickaxe` is not selectable while on a MiningLevel. */
	readonly miningLevel?: boolean
}

/** `Random.Int(max)` only; transmutation performs no float rolls. */
export interface TransmutationRng {
	Int(maxExclusive: number): number
}

export interface TransmutationSwap {
	/** The new item; its quantity/level/curse state follows upstream copying. */
	readonly item: TransmutationItem
	/**
	 * Units removed from the source stack. Missile weapons (except darts) use
	 * `detachAll`, so the whole stack is transformed; everything else detaches
	 * one unit and leaves the rest of the stack in place.
	 */
	readonly consumedQuantity: number
}

/**
 * `ScrollOfTransmutation.usableOnItem`.
 *
 * The scroll's own-row exception is `item != this || quantity() > 1 ||
 * identifiedByUse`; since this model has no object identity for the pending
 * scroll, the caller passes the scroll type id and its stack state.
 */
export function isTransmutationTarget(
	item: TransmutationItem,
	source: TransmutationSource,
	options: TransmutationTargetOptions = {},
): boolean {
	switch (item.kind) {
		case 'melee':
			return !(item.typeId === 'pickaxe' && options.miningLevel === true)
		case 'missile':
			return true
		case 'dart':
			return item.tipped === true
		case 'staff':
			return true
		case 'potion':
		case 'exotic-potion':
			return true
		case 'scroll':
		case 'exotic-scroll':
			return item.typeId !== source.typeId || source.quantity > 1 || source.identifiedByUse === true
		case 'artifact':
			return item.unique !== true
		case 'ring':
		case 'wand':
		case 'seed':
		case 'stone':
		case 'trinket':
			return true
		case 'brew':
		case 'elixir':
		case 'armor':
		case 'other':
			return false
	}
}

function pick<T>(pool: readonly T[], rng: TransmutationRng): T | null {
	if (pool.length === 0) return null
	const index = rng.Int(pool.length)
	if (!Number.isInteger(index) || index < 0 || index >= pool.length) {
		throw new RangeError(`TransmutationRng.Int(${pool.length}) returned ${index}`)
	}
	return pool[index] ?? null
}

function randomCandidates(
	world: TransmutationWorld,
	kind: TransmutationKind,
	source: TransmutationItem,
): TransmutationItem[] {
	return world.candidates.filter(candidate =>
		candidate.kind === kind
		&& candidate.typeId !== source.typeId
		&& (world.blocked?.(candidate) !== true),
	)
}

function copyWeaponState(candidate: TransmutationItem, source: TransmutationItem): TransmutationItem {
	return {
		...candidate,
		quantity: source.quantity ?? 1,
		level: source.level ?? 0,
		levelKnown: source.levelKnown ?? false,
		cursed: source.cursed ?? false,
		cursedKnown: source.cursedKnown ?? false,
		enchantment: source.enchantment ?? null,
		curseInfusionBonus: source.curseInfusionBonus ?? 0,
		masteryPotionBonus: source.masteryPotionBonus ?? false,
		augment: source.augment ?? null,
		enchantHardened: source.enchantHardened ?? false,
		// `changeWeapon` carries missile durability through `damage(100-left)`.
		...(candidate.kind === 'missile' ? { durabilityLeft: source.durabilityLeft ?? 100 } : {}),
	}
}

function copyCurseState(candidate: TransmutationItem, source: TransmutationItem): TransmutationItem {
	return {
		...candidate,
		quantity: 1,
		level: source.level ?? 0,
		levelKnown: source.levelKnown ?? false,
		cursed: source.cursed ?? false,
		cursedKnown: source.cursedKnown ?? false,
	}
}

function pairedResult(
	item: TransmutationItem,
	world: TransmutationWorld,
	pairs: readonly ExoticPair[] | undefined,
): TransmutationItem | null {
	if (!pairs) return null
	const pair = item.kind === 'potion' || item.kind === 'scroll'
		? pairs.find(entry => entry.regular === item.typeId)
		: pairs.find(entry => entry.exotic === item.typeId)
	if (!pair) return null
	const targetId = item.kind === 'potion' || item.kind === 'scroll' ? pair.exotic : pair.regular
	const targetKind: TransmutationKind = item.kind === 'potion'
		? 'exotic-potion'
		: item.kind === 'exotic-potion'
			? 'potion'
			: item.kind === 'scroll'
				? 'exotic-scroll'
				: 'scroll'
	const candidate = world.candidates.find(entry => entry.typeId === targetId && entry.kind === targetKind)
	return candidate ? { ...candidate, quantity: 1 } : null
}

/**
 * `ScrollOfTransmutation.changeItem` plus the quantity/state handling from
 * `InventoryScroll.onItemSelected`.
 *
 * Returns `null` when the item is not a legal target or the caller supplied no
 * usable result (for example a regular potion with no `potionPairs` entry).
 *
 * Random selection is uniform over the eligible alternatives. Upstream uses
 * rejection sampling (`do { random } while (same class)`); filtering the
 * source class first is distribution-equivalent and avoids an unbounded loop,
 * but it consumes fewer RNG draws when the pool contains the source class.
 */
export function transmuteItem(
	item: TransmutationItem,
	world: TransmutationWorld,
	rng: TransmutationRng,
	source: TransmutationSource,
	options: TransmutationTargetOptions = {},
): TransmutationSwap | null {
	if (!isTransmutationTarget(item, source, options)) return null

	switch (item.kind) {
		case 'melee':
		case 'missile': {
			const candidates = randomCandidates(world, item.kind, item)
				.filter(candidate => candidate.tier === item.tier)
			const chosen = pick(candidates, rng)
			if (!chosen) return null
			return {
				item: copyWeaponState(chosen, item),
				consumedQuantity: item.kind === 'missile' ? item.quantity ?? 1 : 1,
			}
		}

		case 'dart': {
			const chosen = pick(randomCandidates(world, 'dart', item).filter(candidate => candidate.tipped === true), rng)
			if (!chosen) return null
			return { item: { ...chosen, quantity: 1 }, consumedQuantity: 1 }
		}

		case 'staff': {
			// `changeStaff` keeps the staff and imbues a fresh, unidentified +0 wand.
			if (!item.wandClass) return null
			const wands = world.candidates.filter(candidate =>
				candidate.kind === 'wand'
				&& candidate.typeId !== item.wandClass
				&& world.blocked?.(candidate) !== true,
			)
			const chosen = pick(wands, rng)
			if (!chosen) return null
			return { item: { ...item, wandClass: chosen.typeId, quantity: 1 }, consumedQuantity: 1 }
		}

		case 'potion':
		case 'exotic-potion': {
			const chosen = pairedResult(item, world, world.potionPairs)
			return chosen ? { item: chosen, consumedQuantity: 1 } : null
		}

		case 'scroll':
		case 'exotic-scroll': {
			const chosen = pairedResult(item, world, world.scrollPairs)
			return chosen ? { item: chosen, consumedQuantity: 1 } : null
		}

		case 'ring': {
			const chosen = pick(randomCandidates(world, 'ring', item), rng)
			if (!chosen) return null
			return { item: copyCurseState(chosen, item), consumedQuantity: 1 }
		}

		case 'wand': {
			const chosen = pick(randomCandidates(world, 'wand', item), rng)
			if (!chosen) return null
			return {
				item: {
					...chosen,
					// `changeWand` calls `upgrade(level)`; negative levels therefore
					// stay at 0 (unlike weapons/rings, which call `degrade`).
					level: Math.max(0, item.level ?? 0),
					levelKnown: item.levelKnown ?? false,
					curChargeKnown: item.curChargeKnown ?? false,
					cursedKnown: item.cursedKnown ?? false,
					cursed: item.cursed ?? false,
					curseInfusionBonus: item.curseInfusionBonus ?? 0,
					resinBonus: item.resinBonus ?? 0,
					curCharges: item.curCharges ?? 0,
					quantity: 1,
				},
				consumedQuantity: 1,
			}
		}

		case 'artifact': {
			// `Generator.randomArtifact` is a deck of non-unique artifacts; unique
			// artifacts (Cloak of Shadows, Holy Tome, ...) have zero probability.
			const chosen = pick(randomCandidates(world, 'artifact', item)
				.filter(candidate => candidate.unique !== true), rng)
			if (chosen) {
				const levelCap = chosen.levelCap ?? item.levelCap ?? 10
				const transferred = Math.round(((item.visiblyUpgraded ?? 0) * levelCap) / 10)
				return {
					item: {
						...chosen,
						level: transferred,
						levelKnown: item.levelKnown ?? false,
						cursed: item.cursed ?? false,
						cursedKnown: item.cursedKnown ?? false,
						quantity: 1,
					},
					consumedQuantity: 1,
				}
			}
			// No artifact is left: upstream falls back to a random ring, giving
			// it up to +2 for a fully-visible artifact.
			const ring = pick(world.candidates.filter(candidate =>
				candidate.kind === 'ring' && world.blocked?.(candidate) !== true,
			), rng)
			if (!ring) return null
			const visible = item.visiblyUpgraded ?? 0
			const level = visible === 10 ? 2 : visible >= 5 ? 1 : 0
			return {
				item: {
					...ring,
					level,
					levelKnown: item.levelKnown ?? false,
					cursed: item.cursed ?? false,
					cursedKnown: item.cursedKnown ?? false,
					quantity: 1,
				},
				consumedQuantity: 1,
			}
		}

		case 'trinket': {
			const chosen = pick(randomCandidates(world, 'trinket', item), rng)
			if (!chosen) return null
			return { item: copyCurseState(chosen, item), consumedQuantity: 1 }
		}

		case 'seed':
		case 'stone': {
			const chosen = pick(randomCandidates(world, item.kind, item), rng)
			return chosen ? { item: { ...chosen, quantity: 1 }, consumedQuantity: 1 } : null
		}

		case 'brew':
		case 'elixir':
		case 'armor':
		case 'other':
			return null
	}
}

/* ------------------------------------------------------------------ *
 * Bomb variants: ArcaneBomb / FlashBangBomb / HolyBomb
 * ------------------------------------------------------------------ */

export type BombVariantId = 'arcane' | 'flashbang' | 'holy'

export interface BombVariantProfile {
	readonly id: BombVariantId
	/** `Bomb.explosionRange()` override. */
	readonly range: number
	/** `Bomb.explodesDestructively()`; false makes upstream `Bomb.explode` a no-op. */
	readonly destructive: boolean
	/** Whether the normal `4+depth .. 12+3*depth` blast damage runs. */
	readonly baseExplosion: boolean
	readonly sourcePath: string
}

export const BOMB_VARIANTS: Readonly<Record<BombVariantId, BombVariantProfile>> = Object.freeze({
	arcane: Object.freeze({
		id: 'arcane',
		range: 2,
		destructive: false,
		baseExplosion: false,
		sourcePath: 'items/bombs/ArcaneBomb.java#explode',
	}),
	flashbang: Object.freeze({
		id: 'flashbang',
		range: 2,
		destructive: true,
		baseExplosion: true,
		sourcePath: 'items/bombs/FlashBangBomb.java#explode',
	}),
	holy: Object.freeze({
		id: 'holy',
		range: 2,
		destructive: true,
		baseExplosion: true,
		sourcePath: 'items/bombs/HolyBomb.java#explode',
	}),
} satisfies Record<BombVariantId, BombVariantProfile>)

export interface BombVariantGrid {
	readonly width: number
	readonly height: number
	/** `Level.solid`; solid cells block `PathFinder.buildDistanceMap`. */
	readonly solid: readonly boolean[]
	/** `Terrain.flamable`; only the base blast can path through these. */
	readonly flamable?: readonly boolean[]
}

export interface BombVariantActor {
	readonly id: string
	readonly cell: number
	/** `Char.Property.UNDEAD` / `Char.Property.DEMONIC` for HolyBomb. */
	readonly undead?: boolean
	readonly demonic?: boolean
	/** Dead actors are no longer returned by `Actor.findChar`. */
	readonly hp?: number
}

export interface BombVariantContext {
	/** Blast origin cell. */
	readonly cell: number
	/** `Dungeon.scalingDepth()` (the caller handles AscensionChallenge = 26). */
	readonly depth: number
	readonly grid: BombVariantGrid
	readonly actors: readonly BombVariantActor[]
}

export interface BombBaseBlast {
	readonly range: number
	readonly cells: readonly number[]
	/** One `Random.NormalIntRange` roll shared by every target; DR is applied by the caller. */
	readonly damage: number
}

export type BombVariantEffect =
	| {
		readonly kind: 'damage'
		readonly targetId: string
		/** Post-blast damage, applied without DR (`Char.damage`). */
		readonly amount: number
		readonly ignoresArmor: true
	}
	| {
		readonly kind: 'paralysis'
		readonly targetId: string
		readonly turns: number
	}

export interface BombVariantResolution {
	readonly profile: BombVariantProfile
	/** `null` for ArcaneBomb, whose `Bomb.explode` body is skipped. */
	readonly base: BombBaseBlast | null
	/** Cells reached by the variant's own non-solid distance map (particles/blobs). */
	readonly effectCells: readonly number[]
	/** Ordered damage/status instructions; apply base damage before these. */
	readonly effects: readonly BombVariantEffect[]
}

/** `Random.NormalIntRange` only; the base/variant damage rolls are integers. */
export interface BombVariantRng {
	NormalIntRange(minInclusive: number, maxInclusive: number): number
}

/** `Paralysis.DURATION`. */
const PARALYSIS_TURNS = 10

/**
 * 4-neighbour `PathFinder.buildDistanceMap` over `passable`, bounded by
 * `maxDistance`. The origin is always included, matching upstream.
 */
function distanceMap(
	origin: number,
	grid: BombVariantGrid,
	passable: (cell: number) => boolean,
	maxDistance: number,
): number[] {
	const total = grid.width * grid.height
	if (origin < 0 || origin >= total || maxDistance < 0) return []
	const distances = new Int32Array(total).fill(-1)
	distances[origin] = 0
	const cells = [origin]
	let frontier = [origin]
	for (let step = 0; step < maxDistance; step++) {
		const next: number[] = []
		for (const cell of frontier) {
			const x = cell % grid.width
			const y = Math.floor(cell / grid.width)
			const neighbours = [
				x > 0 ? cell - 1 : -1,
				x + 1 < grid.width ? cell + 1 : -1,
				y > 0 ? cell - grid.width : -1,
				y + 1 < grid.height ? cell + grid.width : -1,
			]
			for (const neighbour of neighbours) {
				if (neighbour < 0 || neighbour >= total) continue
				if (distances[neighbour] !== -1) continue
				if (!passable(neighbour)) continue
				distances[neighbour] = step + 1
				cells.push(neighbour)
				next.push(neighbour)
			}
		}
		frontier = next
	}
	return cells
}

function isBasePassable(grid: BombVariantGrid, cell: number): boolean {
	return grid.solid[cell] !== true || grid.flamable?.[cell] === true
}

function isEffectPassable(grid: BombVariantGrid, cell: number): boolean {
	return grid.solid[cell] !== true
}

function liveActors(ctx: BombVariantContext, cells: readonly number[]): BombVariantActor[] {
	const reachable = new Set(cells)
	return ctx.actors
		.filter(actor => (actor.hp ?? 1) > 0 && reachable.has(actor.cell))
		.slice()
		.sort((a, b) => a.cell - b.cell)
}

/**
 * Resolves the variant-specific part of an explosion.
 *
 * The caller still owns the shared `Bomb.explode` terrain/item/chain-reaction
 * work and the actual `Char.damage`/buff application:
 * - `base` is the normal blast (one damage roll, range, reachable cells). It is
 *   `null` for Arcane, matching `explodesDestructively() == false`.
 * - `effects` are per-target post-blast rolls in ascending cell order, which is
 *   the order upstream iterates `PathFinder.distance`.
 * - FlashBang paralysis should only be applied if the target is still alive
 *   after the base and post damage, exactly like `if (ch.isAlive())`.
 */
export function resolveBombVariant(
	id: BombVariantId,
	ctx: BombVariantContext,
	rng: BombVariantRng,
): BombVariantResolution {
	const profile = BOMB_VARIANTS[id]
	const min = 4 + ctx.depth
	const max = 12 + 3 * ctx.depth
	const effectCells = distanceMap(ctx.cell, ctx.grid, cell => isEffectPassable(ctx.grid, cell), profile.range)
	const targets = liveActors(ctx, effectCells)

	let base: BombBaseBlast | null = null
	if (profile.baseExplosion) {
		const cells = distanceMap(ctx.cell, ctx.grid, cell => isBasePassable(ctx.grid, cell), profile.range)
		base = { range: profile.range, cells, damage: rng.NormalIntRange(min, max) }
	}

	const effects: BombVariantEffect[] = []
	switch (id) {
		case 'arcane':
			// Pierces armor and uses the same normal range, but in a 5x5
			// non-solid radius; it does not run the normal blast at all.
			for (const target of targets) {
				effects.push({
					kind: 'damage',
					targetId: target.id,
					amount: rng.NormalIntRange(min, max),
					ignoresArmor: true,
				})
			}
			break

		case 'flashbang':
			// Additional 25%-of-a-normal-roll damage; no DR subtraction.
			for (const target of targets) {
				effects.push({
					kind: 'damage',
					targetId: target.id,
					amount: Math.round(rng.NormalIntRange(min, max) / 4),
					ignoresArmor: true,
				})
				effects.push({ kind: 'paralysis', targetId: target.id, turns: PARALYSIS_TURNS })
			}
			break

		case 'holy':
			// +50% extra damage, but only against UNDEAD/DEMONIC characters.
			for (const target of targets) {
				if (target.undead !== true && target.demonic !== true) continue
				effects.push({
					kind: 'damage',
					targetId: target.id,
					amount: Math.round(rng.NormalIntRange(min, max) * 0.5),
					ignoresArmor: true,
				})
			}
			break
	}

	return { profile, base, effectCells, effects }
}
