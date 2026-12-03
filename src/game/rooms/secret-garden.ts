/*
 * Shattered Dungeon Web — plant-themed rooms (Garden, Secret Garden, Secret
 * Larder).
 *
 * Derived from the pinned upstream commit:
 *   levels/rooms/special/GardenRoom.java
 *   levels/rooms/secret/SecretGardenRoom.java
 *   levels/rooms/secret/SecretLarderRoom.java
 *   levels/rooms/secret/SecretRoom.java (base class)
 *   levels/Level.java (plant(), drop(), addItemToSpawn())
 *   levels/Patch.java (Patch.generate)
 *   levels/painters/Painter.java (fill)
 *   plants/{Sungrass,BlandfruitBush,Starflower}.java
 *   items/wands/WandOfRegrowth.java (Seedpod.Seed, Dewcatcher.Seed)
 *   items/food/{Pasty,ChargrilledMeat}.java, actors/buffs/Hunger.java
 *
 * Plant placement goes through `LevelContext.plant`, which mirrors upstream
 * `Level.plant()` at generation time (terrain normalized to GRASS, then the
 * NO_HERBALISM gate). The entries are merged into the existing GeneratedPlant
 * output by generation.ts, so they share the plants→MapState.plants save path
 * instead of introducing a second plant format.
 *
 * Known presentation-only gap: upstream seeds a `Foliage` light blob over both
 * gardens (`level.blobs.put(Foliage.class, light)`). The Web port has no Foliage
 * blob/lighting state, so GardenRoom/SecretGardenRoom do not fabricate one;
 * level lighting inside these rooms therefore differs from upstream. This is a
 * rendering/lighting gap, not a terrain or plant-count deviation.
 */

import { ITEM_IDS, type ItemContentId } from '../content'
import { HUNGER_HUNGRY, HUNGER_STARVING } from '../survival'
import { Terrain } from '../terrain'
import { generatePatch } from './patch'
import {
	DOOR_TYPES,
	LevelContext,
	SecretRoom,
	SpecialRoom,
	currentGenerationRandom,
	fillCells,
	fillRect,
} from './room'

/**
 * `GardenRoom.paint`: a walled, locked high-grass garden with a depth Iron Key
 * and one or two plants. `Random.Int(3)` chooses the single plant (`0` Sungrass,
 * `1` Blandfruit bush, `2` = no plant unless the following `Random.Int(5)`
 * rolls 0, which plants both).
 */
export class GardenRoom extends SpecialRoom {
	override paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.HIGH_GRASS)
		fillCells(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.GRASS)

		this.entrance()?.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:garden-key', level.depth)

		const random = currentGenerationRandom()
		const bushes = random.Int(3)
		if (bushes === 0) {
			level.plant('sungrass-seed', this.plantPos(level))
		} else if (bushes === 1) {
			level.plant('blandfruit-bush-seed', this.plantPos(level))
		} else if (random.Int(5) === 0) {
			level.plant('sungrass-seed', this.plantPos(level))
			level.plant('blandfruit-bush-seed', this.plantPos(level))
		}
		// No Foliage blob: see the file header; no light state is invented.
	}

	/** `GardenRoom.plantPos`: draw a room cell until no plant occupies it. */
	private plantPos(level: LevelContext): number {
		let pos: number
		do {
			pos = level.pointToCell(this.random())
		} while (level.plants.some(plant => plant.pos === pos))
		return pos
	}
}

/**
 * `SecretGardenRoom.paint`: a hidden grass garden with a Patch of high grass,
 * always a Starflower/Seedpod/Dewcatcher and a fourth Seedpod-or-Dewcatcher.
 */
export class SecretGardenRoom extends SecretRoom {
	override paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.GRASS)

		const grass = generatePatch(
			currentGenerationRandom(),
			this.width() - 2,
			this.height() - 2,
			0.5,
			0,
			true,
		)
		for (let i = this.top + 1; i < this.bottom; i++) {
			for (let j = this.left + 1; j < this.right; j++) {
				if (grass[this.xyToPatchCoords(j, i)]) {
					level.map[i * level.width + j] = Terrain.HIGH_GRASS
				}
			}
		}

		this.entrance()?.setType(DOOR_TYPES.HIDDEN)

		level.plant('starflower-seed', this.plantPos(level))
		level.plant('seedpod-seed', this.plantPos(level))
		level.plant('dewcatcher-seed', this.plantPos(level))

		const random = currentGenerationRandom()
		level.plant(random.Int(2) === 0 ? 'seedpod-seed' : 'dewcatcher-seed', this.plantPos(level))
		// No Foliage blob: see the file header; no light state is invented.
	}

	/** `SecretGardenRoom.plantPos`: draw a room cell until no plant occupies it. */
	private plantPos(level: LevelContext): number {
		let pos: number
		do {
			pos = level.pointToCell(this.random())
		} while (level.plants.some(plant => plant.pos === pos))
		return pos
	}

	/** `SecretGardenRoom.xyToPatchCoords`. */
	private xyToPatchCoords(x: number, y: number): number {
		return (x - this.left - 1) + ((y - this.top - 1) * (this.width() - 2))
	}
}

/**
 * `SecretLarderRoom.paint`: a hidden pantry with a 3x3 water basin around one
 * Blandfruit bush at the centre and a food pile sized by
 * `(Hunger.STARVING - Hunger.HUNGRY) * (1 + depth / 5)`. Each 450 points is a
 * Pasty; the remaining 150-point units are Chargrilled Meat.
 */
export class SecretLarderRoom extends SecretRoom {
	override minWidth(): number {
		return 6
	}

	override minHeight(): number {
		return 6
	}

	override paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)

		const c = this.center()
		fillCells(level, c.x - 1, c.y - 1, 3, 3, Terrain.WATER)
		level.map[level.pointToCell(c)] = Terrain.GRASS
		level.plant('blandfruit-bush-seed', level.pointToCell(c))

		let extraFood = (HUNGER_STARVING - HUNGER_HUNGRY) * (1 + Math.trunc(level.depth / 5))
		while (extraFood > 0) {
			let typeId: ItemContentId
			if (extraFood >= HUNGER_STARVING) {
				typeId = ITEM_IDS.pasty
				extraFood -= HUNGER_STARVING
			} else {
				typeId = ITEM_IDS.chargrilledMeat
				extraFood -= (HUNGER_STARVING - HUNGER_HUNGRY)
			}
			let foodPos: number
			do {
				foodPos = level.pointToCell(this.random())
			} while (level.map[foodPos] !== Terrain.EMPTY_SP || level.itemCells.has(foodPos))
			level.drop(typeId, foodPos, 1, 'secret-room:larder')
		}

		this.entrance()?.setType(DOOR_TYPES.HIDDEN)
	}
}
