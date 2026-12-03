/*
 * Shattered Dungeon Web — exact upstream Terrain ids and flag semantics.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Terrain.java
 *   https://github.com/00-Evan/shattered-pixel-dungeon/blob/57a4e06a4caf162446d1c28caa7983f0493fecf0/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/Terrain.java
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
 * translation, not the original source. Terrain integers are the pinned
 * upstream values and must never be renumbered; MapState.terrain stores these
 * values verbatim.
 */

/** Exact pinned upstream `Terrain` integer codes. */
export const Terrain = Object.freeze({
	CHASM: 0,
	EMPTY: 1,
	GRASS: 2,
	EMPTY_WELL: 3,
	WALL: 4,
	DOOR: 5,
	OPEN_DOOR: 6,
	ENTRANCE: 7,
	ENTRANCE_SP: 37,
	EXIT: 8,
	EMBERS: 9,
	LOCKED_DOOR: 10,
	HERO_LKD_DR: 38,
	CRYSTAL_DOOR: 31,
	PEDESTAL: 11,
	WALL_DECO: 12,
	BARRICADE: 13,
	EMPTY_SP: 14,
	HIGH_GRASS: 15,
	FURROWED_GRASS: 30,
	SECRET_DOOR: 16,
	SECRET_TRAP: 17,
	TRAP: 18,
	INACTIVE_TRAP: 19,
	EMPTY_DECO: 20,
	LOCKED_EXIT: 21,
	UNLOCKED_EXIT: 22,
	WELL: 24,
	BOOKSHELF: 27,
	ALCHEMY: 28,
	CUSTOM_DECO_EMPTY: 32,
	CUSTOM_DECO: 23,
	CUSTOM_DECO_WTR: 39,
	STATUE: 25,
	STATUE_SP: 26,
	REGION_DECO: 33,
	REGION_DECO_ALT: 34,
	MINE_CRYSTAL: 35,
	MINE_BOULDER: 36,
	WATER: 29,
} as const)

export type TerrainCode = (typeof Terrain)[keyof typeof Terrain]

/** Exact pinned upstream `Terrain` flag bits. */
export const TerrainFlag = Object.freeze({
	PASSABLE: 0x01,
	LOS_BLOCKING: 0x02,
	FLAMABLE: 0x04,
	SECRET: 0x08,
	SOLID: 0x10,
	AVOID: 0x20,
	LIQUID: 0x40,
	PIT: 0x80,
} as const)

const F = TerrainFlag

/**
 * Exact upstream `Terrain.flags[256]` table. Entries left at zero are exactly
 * the upstream entries left at zero; do not infer flags for unknown codes.
 */
export const TERRAIN_FLAGS: readonly number[] = (() => {
	const flags = new Array<number>(256).fill(0)
	flags[Terrain.CHASM] = F.AVOID | F.PIT
	flags[Terrain.EMPTY] = F.PASSABLE
	flags[Terrain.GRASS] = F.PASSABLE | F.FLAMABLE
	flags[Terrain.EMPTY_WELL] = F.PASSABLE
	flags[Terrain.WATER] = F.PASSABLE | F.LIQUID
	flags[Terrain.WALL] = F.LOS_BLOCKING | F.SOLID
	flags[Terrain.DOOR] = F.PASSABLE | F.LOS_BLOCKING | F.FLAMABLE | F.SOLID
	flags[Terrain.OPEN_DOOR] = F.PASSABLE | F.FLAMABLE
	flags[Terrain.ENTRANCE] = F.PASSABLE
	flags[Terrain.ENTRANCE_SP] = flags[Terrain.ENTRANCE]!
	flags[Terrain.EXIT] = F.PASSABLE
	flags[Terrain.EMBERS] = F.PASSABLE
	flags[Terrain.LOCKED_DOOR] = F.LOS_BLOCKING | F.SOLID
	flags[Terrain.HERO_LKD_DR] = flags[Terrain.LOCKED_DOOR]!
	flags[Terrain.CRYSTAL_DOOR] = F.SOLID
	flags[Terrain.PEDESTAL] = F.PASSABLE
	flags[Terrain.WALL_DECO] = flags[Terrain.WALL]!
	flags[Terrain.BARRICADE] = F.FLAMABLE | F.SOLID | F.LOS_BLOCKING
	flags[Terrain.EMPTY_SP] = flags[Terrain.EMPTY]!
	flags[Terrain.HIGH_GRASS] = F.PASSABLE | F.LOS_BLOCKING | F.FLAMABLE
	flags[Terrain.FURROWED_GRASS] = flags[Terrain.HIGH_GRASS]!
	flags[Terrain.SECRET_DOOR] = flags[Terrain.WALL]! | F.SECRET
	flags[Terrain.SECRET_TRAP] = flags[Terrain.EMPTY]! | F.SECRET
	flags[Terrain.TRAP] = F.AVOID
	flags[Terrain.INACTIVE_TRAP] = flags[Terrain.EMPTY]!
	flags[Terrain.EMPTY_DECO] = flags[Terrain.EMPTY]!
	flags[Terrain.LOCKED_EXIT] = F.SOLID
	flags[Terrain.UNLOCKED_EXIT] = F.PASSABLE
	flags[Terrain.WELL] = F.AVOID
	flags[Terrain.BOOKSHELF] = flags[Terrain.BARRICADE]!
	flags[Terrain.ALCHEMY] = F.SOLID
	flags[Terrain.CUSTOM_DECO_EMPTY] = flags[Terrain.EMPTY]!
	flags[Terrain.CUSTOM_DECO] = F.SOLID
	flags[Terrain.CUSTOM_DECO_WTR] = F.SOLID
	flags[Terrain.STATUE] = F.SOLID
	flags[Terrain.STATUE_SP] = flags[Terrain.STATUE]!
	flags[Terrain.REGION_DECO] = flags[Terrain.STATUE]!
	flags[Terrain.REGION_DECO_ALT] = flags[Terrain.STATUE_SP]!
	flags[Terrain.MINE_CRYSTAL] = F.SOLID
	flags[Terrain.MINE_BOULDER] = F.SOLID
	return flags
})()

/** Exact upstream `Terrain.discover(int)`. */
export function discoverTerrain(terrain: number): number {
	switch (terrain) {
		case Terrain.SECRET_DOOR:
			return Terrain.DOOR
		case Terrain.SECRET_TRAP:
			return Terrain.TRAP
		default:
			return terrain
	}
}

/** Raw upstream flags for a terrain code (0 for unused/unknown codes). */
export function terrainFlags(terrain: number): number {
	return TERRAIN_FLAGS[terrain] ?? 0
}

export function hasTerrainFlag(terrain: number, flag: number): boolean {
	return (terrainFlags(terrain) & flag) !== 0
}

export function isPassableTerrain(terrain: number): boolean {
	return hasTerrainFlag(terrain, TerrainFlag.PASSABLE)
}

export function isSolidTerrain(terrain: number): boolean {
	return hasTerrainFlag(terrain, TerrainFlag.SOLID)
}

export function isWaterTerrain(terrain: number): boolean {
	return terrain === Terrain.WATER
}

export function isPitTerrain(terrain: number): boolean {
	return hasTerrainFlag(terrain, TerrainFlag.PIT)
}

/**
 * `Level.updateCellFlags` adds FLAMABLE for sewer region decorations even
 * though the static Terrain flag table does not. This helper returns the
 * effective flags for a SewerLevel/SewerBossLevel cell.
 */
export function sewerCellFlags(terrain: number): number {
	let flags = terrainFlags(terrain)
	if (terrain === Terrain.REGION_DECO || terrain === Terrain.REGION_DECO_ALT) {
		flags |= TerrainFlag.FLAMABLE
	}
	return flags
}

/** Debug/test names; not used by rules. */
export const TERRAIN_NAMES: Readonly<Record<number, string>> = Object.freeze(
	Object.fromEntries(Object.entries(Terrain).map(([name, value]) => [value, name])),
)
