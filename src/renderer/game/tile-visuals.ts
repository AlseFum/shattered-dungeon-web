/*
 * Pixel Dungeon
 * Copyright (C) 2012-2015 Oleg Dolya
 *
 * Shattered Pixel Dungeon
 * Copyright (C) 2014-2026 Evan Debenham
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <http://www.gnu.org/licenses/>.
 *
 * Modified TypeScript translation, 2026. Source at pinned revision
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0:
 * https://github.com/00-Evan/shattered-pixel-dungeon/tree/57a4e06a4caf162446d1c28caa7983f0493fecf0/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/tiles
 * DungeonTileSheet.java, DungeonTerrainTilemap.java,
 * DungeonWallsTilemap.java, RaisedTerrainTilemap.java.
 */
import { GameRandom } from '../../game/random'
import { Terrain as T } from '../../game/terrain'

// DungeonTileSheet.xy(x,y) = x-1 + 16*(y-1). These are sprite
// indices, not Terrain IDs. No flat inventory-preview sprites are used.
const direct: Readonly<Record<number, number>> = {
	[T.EMPTY]: 0, [T.GRASS]: 2, [T.EMPTY_WELL]: 19,
	[T.ENTRANCE]: 16, [T.EXIT]: 17, [T.EMBERS]: 3, [T.PEDESTAL]: 20,
	[T.EMPTY_SP]: 4, [T.ENTRANCE_SP]: 22, [T.SECRET_TRAP]: 0,
	[T.TRAP]: 0, [T.INACTIVE_TRAP]: 0, [T.CUSTOM_DECO]: 0,
	[T.CUSTOM_DECO_EMPTY]: 0, [T.CUSTOM_DECO_WTR]: 32,
	[T.EMPTY_DECO]: 1, [T.LOCKED_EXIT]: 61, [T.UNLOCKED_EXIT]: 60, [T.WELL]: 18,
}
const objects: Readonly<Record<number, number>> = {
	[T.STATUE]: 128, [T.STATUE_SP]: 129, [T.REGION_DECO]: 130,
	[T.REGION_DECO_ALT]: 131, [T.MINE_CRYSTAL]: 132, [T.MINE_BOULDER]: 132,
	[T.ALCHEMY]: 120, [T.BARRICADE]: 121, [T.HIGH_GRASS]: 122, [T.FURROWED_GRASS]: 123,
}
const doors: Readonly<Record<number, number>> = {
	[T.DOOR]: 112, [T.OPEN_DOOR]: 113, [T.LOCKED_DOOR]: 114,
	[T.HERO_LKD_DR]: 114, [T.CRYSTAL_DOOR]: 115,
}
const wallTiles = new Set<number>([
	T.WALL, T.WALL_DECO, T.SECRET_DOOR, T.LOCKED_EXIT, T.UNLOCKED_EXIT, T.BOOKSHELF, -1,
])
const waterTiles = new Set<number>([
	T.EMPTY, T.GRASS, T.EMPTY_WELL, T.ENTRANCE, T.EXIT, T.EMBERS,
	T.BARRICADE, T.HIGH_GRASS, T.FURROWED_GRASS, T.SECRET_TRAP,
	T.TRAP, T.INACTIVE_TRAP, T.EMPTY_DECO, T.CUSTOM_DECO, T.WELL,
	T.STATUE, T.REGION_DECO, T.ALCHEMY, T.CUSTOM_DECO_EMPTY,
	T.MINE_CRYSTAL, T.MINE_BOULDER, T.DOOR, T.OPEN_DOOR,
	T.LOCKED_DOOR, T.HERO_LKD_DR, T.CRYSTAL_DOOR,
])
const chasmFloor = new Set<number>([
	T.EMPTY, T.GRASS, T.EMBERS, T.EMPTY_WELL, T.HIGH_GRASS, T.FURROWED_GRASS,
	T.EMPTY_DECO, T.CUSTOM_DECO, T.WELL, T.STATUE, T.REGION_DECO,
	T.SECRET_TRAP, T.INACTIVE_TRAP, T.TRAP, T.BOOKSHELF, T.BARRICADE,
	T.PEDESTAL, T.CUSTOM_DECO_EMPTY, T.MINE_BOULDER, T.MINE_CRYSTAL,
])
const chasmWall = new Set<number>([
	T.WALL, T.DOOR, T.OPEN_DOOR, T.LOCKED_DOOR, T.HERO_LKD_DR, T.SECRET_DOOR, T.WALL_DECO,
])
const halfChanceAlts: Readonly<Record<number, number>> = {
	1: 7, 2: 8, 3: 9, 4: 10, 80: 96, 84: 100, 92: 108,
	122: 125, 123: 126, 234: 237, 235: 238,
}

export interface TileVisuals {
	readonly base: readonly number[]
	readonly raised: readonly number[]
	readonly walls: readonly number[]
	readonly vegetation: readonly number[]
}

/**
 * Pure branch-0, depth-1–5 projection with empty upstream skipCells sets.
 * base + raised partition DungeonTerrainTilemap(false); walls is
 * DungeonWallsTilemap(false). All three use the sewer 16x16 tile atlas.
 * vegetation uses RaisedTerrainTilemap's separate 16x16 film, at the
 * same cell (the adapter draws it after actors).
 * Frame 32 is omitted: the adapter must draw the water underlay first.
 * Custom tilemaps, fog/wall blocking and non-sewer region rules are outside
 * this API. Missing neighbours use NULL_TILE=-1 without wrapping rows.
 * Exactly size Int(100) draws use an independent MX3-scrambled layer seed.
 */
export function projectTileVisuals(
	terrain: readonly number[], width: number, height: number, layerSeed: string, region = 0,
): TileVisuals {
	if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 0 || height < 0
		|| !Number.isSafeInteger(width * height) || terrain.length !== width * height) {
		throw new RangeError('terrain length must equal non-negative integer width * height')
	}
	const size = terrain.length
	const random = new GameRandom({ seedSource: () => 0n })
	random.pushGenerator(layerSeed)
	const variance = Array.from({ length: size }, () => random.Int(100))
	random.popGenerator()
	const alt = (frame: number, pos: number): number => {
		const roll = variance[pos]!
		if (frame === 0) return roll < 5 ? 12 : roll < 52.5 ? 6 : 0
		return roll < 50 ? (halfChanceAlts[frame] ?? frame) : frame
	}
	const base = new Array<number>(size).fill(-1)
	const raised = new Array<number>(size).fill(-1)
	const walls = new Array<number>(size).fill(-1)
	const vegetation = new Array<number>(size).fill(-1)
	const at = (x: number, y: number): number =>
		x < 0 || x >= width || y < 0 || y >= height ? -1 : (terrain[y * width + x] ?? -1)

	for (let pos = 0; pos < size; pos++) {
		const x = pos % width, y = Math.floor(pos / width)
		const tile = terrain[pos]!
		const top = at(x, y - 1), right = at(x + 1, y), below = at(x, y + 1), left = at(x - 1, y)
		const rightBelow = at(x + 1, y + 1), leftBelow = at(x - 1, y + 1)
		const wall = wallTiles.has(tile)
		const belowWall = wallTiles.has(below)
		const directFrame = direct[tile]
		if (directFrame !== undefined) {
			base[pos] = directFrame === 32 ? -1 : alt(directFrame, pos)
		} else if (tile === T.WATER) {
			const mask = (waterTiles.has(top) ? 1 : 0) + (waterTiles.has(right) ? 2 : 0)
				+ (waterTiles.has(below) ? 4 : 0) + (waterTiles.has(left) ? 8 : 0)
			base[pos] = mask === 0 ? -1 : 32 + mask
		} else if (tile === T.CHASM) {
			// Preserve the pinned strict > (including pos===width), not >=.
			const above = pos > width ? top : -1
			base[pos] = chasmFloor.has(above) ? 25
				: above === T.EMPTY_SP || above === T.STATUE_SP || above === T.REGION_DECO_ALT ? 26
				: chasmWall.has(above) ? 27 : above === T.WATER ? 28 : 24
		} else if (doors[tile] !== undefined) {
			// Upstream passes the ABOVE cell to getRaisedDoorTile(tile, below).
			raised[pos] = wallTiles.has(top) ? 116 : doors[tile]!
		} else if (wall) {
			if (!belowWall) {
				let frame = doors[below] !== undefined ? 88
					: tile === T.WALL || tile === T.SECRET_DOOR ? 80
					: tile === T.WALL_DECO ? 84 : tile === T.BOOKSHELF ? 92 : -1
				if (frame !== -1) frame = alt(frame, pos) + (!wallTiles.has(right) ? 1 : 0) + (!wallTiles.has(left) ? 2 : 0)
				raised[pos] = frame
			}
		} else if (objects[tile] !== undefined) {
			raised[pos] = alt(objects[tile]!, pos)
		}

		if (tile === T.HIGH_GRASS || tile === T.FURROWED_GRASS) {
			vegetation[pos] = region * 4 + (tile === T.FURROWED_GRASS ? 1 : 0) + (variance[pos]! < 50 ? 2 : 0)
		}

		// Preserve the early returns in DungeonWallsTilemap, before overhangs.
		if (wall) {
			if (belowWall) {
				walls[pos] = (tile === T.BOOKSHELF || below === T.BOOKSHELF ? 176 : 144)
					+ (!wallTiles.has(right) ? 1 : 0) + (!wallTiles.has(rightBelow) ? 2 : 0)
					+ (!wallTiles.has(leftBelow) ? 4 : 0) + (!wallTiles.has(left) ? 8 : 0)
				continue
			}
			if (doors[below] !== undefined) {
				walls[pos] = below === T.OPEN_DOOR ? -1 : below === T.DOOR ? 227 : below === T.CRYSTAL_DOOR ? 229 : 228
				continue
			}
		}
		if (tile === T.LOCKED_EXIT || tile === T.UNLOCKED_EXIT) {
			walls[pos] = 230
		} else if (y + 1 < height && belowWall) {
			const frame = tile === T.OPEN_DOOR ? 208 : tile === T.DOOR ? 212
				: tile === T.LOCKED_DOOR || tile === T.HERO_LKD_DR ? 216
				: tile === T.CRYSTAL_DOOR ? 220 : below === T.BOOKSHELF ? 200 : 192
			walls[pos] = frame + (!wallTiles.has(rightBelow) ? 1 : 0) + (!wallTiles.has(leftBelow) ? 2 : 0)
		} else if (x > 0 && x < width - 1 && y > 0 && y < height - 1 && doors[below] !== undefined) {
			walls[pos] = below === T.OPEN_DOOR ? 225 : below === T.CRYSTAL_DOOR ? 226 : 224
		} else if (y + 1 < height && objects[below] !== undefined) {
			walls[pos] = alt(objects[below]! + 112, pos + width)
		}
	}
	return { base, raised, walls, vegetation }
}
