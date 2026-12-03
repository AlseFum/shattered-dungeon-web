/*
 * Shattered Dungeon Web — ported special rooms (Crypt, Library, Treasury, Pool).
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/special/CryptRoom.java
 *   .../special/LibraryRoom.java, TreasuryRoom.java, PoolRoom.java, SpecialRoom.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/painters/Painter.java (fill/drawInside)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Generator.java
 *     (randomArmor/randomWeapon/randomMissile, floorSetTierProbs, tier decks)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/armor/Armor.java,
 *     items/weapon/Weapon.java (`random()`: 75/20/5 level roll, pushed RNG effect roll)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/items/Gold.java (`random()` amount)
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/actors/mobs/Piranha.java (`random()`)
 *
 *
 *
 * Scope: only rooms whose systems exist in this port are instantiated.
 *  - StorageRoom uses the fire/terrain-destruction path for its barricade.
 *  - LaboratoryRoom has the alchemy pot, EnergyCrystal, prize and
 *    `Document.ALCHEMY_GUIDE` page drops; the full recipe book remains
 *    unimplemented.
 *  - ArmoryRoom uses ported bombs/weapons/armor/missiles and the depth key.
 *  - TrapsRoom uses the ported trap pool, chasm terrain (levitation item only;
 *    no voluntary chasm fall yet) and a chest/pedestal prize.
 *  - GardenRoom (locked high-grass garden with Sungrass/Blandfruit) lives in
 *    secret-garden.ts and uses the ported plant system. Its upstream Foliage
 *    light blob is not ported (lighting-only gap).
 *  - Every other upstream special room (Pit, Crystal*, Sacrifice, Sentry, Statue,
 *    Runestone/MagicWell/ToxicGas/MagicalFire/WeakFloor/Shop/DemonSpawner) stays
 *    unimplemented and is not silently replaced.
 */

import { ITEM_IDS, MOB_IDS, type ItemContentId } from '../content'
import { generateShopStock, type ShopStockItem } from '../shop'
import type { ContentId } from '../contracts'
import { Terrain } from '../terrain'
import { randomMobLootUsingDefaults } from '../mob-loot'
import { JOURNAL_DOCUMENT_IDS } from '../journal-pages'
import { found, journalPages } from '../journal-state'
import { randomWeaponEnchantment } from '../wealth-loot'
import { mimicToothMimicChanceMultiplier, ratSkullArmoredStatueChance, ratSkullExoticChanceMultiplier } from '../trinkets'
import { EQUIPMENT_AFFIX_TYPE_WEIGHTS, GLYPH_AFFIX_POOL, equipmentUpstreamClassFor, rollCurseAffix, rollEquipmentRandom, type EquipmentRandomRoll } from '../item-generator-equipment'
import { Point, type GenerationRandom } from './geometry'
import { shopInteriorPoints, shopSpiralPoints, type ShopPoint } from '../shop-placement'
import { GardenRoom } from './secret-garden'
import { SacrificeRoom } from './special-sacrifice'
import {
	DOOR_TYPES,
	LevelContext,
	Room,
	SpecialRoom,
	type GeneratedItemOptions,
	currentGenerationRandom,
	fillCells,
	fillRect,
} from './room'

/**
 * `Generator.floorSetTierProbs` (5 rows × tiers 1..5). Upstream gates the index
 * to 0..4 and calls `Random.chances`.
 */
const FLOOR_SET_TIER_PROBS: readonly (readonly number[])[] = Object.freeze([
	Object.freeze([0, 75, 20, 4, 1]),
	Object.freeze([0, 25, 50, 20, 5]),
	Object.freeze([0, 0, 40, 50, 10]),
	Object.freeze([0, 0, 20, 40, 40]),
	Object.freeze([0, 0, 0, 20, 80]),
])

/** `Generator.Category.ARMOR`: Cloth..Plate with weight 1 each (class armors excluded). */
const ARMOR_BY_TIER: readonly ItemContentId[] = Object.freeze([
	ITEM_IDS.clothArmor,
	ITEM_IDS.leatherArmor,
	ITEM_IDS.mailArmor,
	ITEM_IDS.scaleArmor,
	ITEM_IDS.plateArmor,
])

type WeightedItem = readonly [ItemContentId, number]

/**
 * `Generator.WEP_T1..WEP_T5` filtered to the weapons this special-room batch
 * exposes, keeping upstream deck weights. Zero-weight entries (MagesStaff in
 * T1, Pickaxe in T2) are excluded. Crossbow (T4) now has a real content item
 * and ordinary Generator factory, but is deliberately left out of this
 * hand-written room table so existing room loot streams do not move; the
 * omission is recorded in CONTENT-DARTS-CROSSBOW-245.
 */
const MELEE_WEAPONS_BY_TIER: readonly (readonly WeightedItem[])[] = Object.freeze([
	Object.freeze([
		[ITEM_IDS.wornShortsword, 2],
		[ITEM_IDS.dagger, 2],
		[ITEM_IDS.gloves, 2],
		[ITEM_IDS.rapier, 2],
		[ITEM_IDS.cudgel, 2],
	] as const),
	Object.freeze([
		[ITEM_IDS.shortsword, 2],
		[ITEM_IDS.handAxe, 2],
		[ITEM_IDS.spear, 2],
		[ITEM_IDS.quarterstaff, 2],
		[ITEM_IDS.dirk, 2],
		[ITEM_IDS.sickle, 2],
	] as const),
	Object.freeze([
		[ITEM_IDS.sword, 2],
		[ITEM_IDS.mace, 2],
		[ITEM_IDS.scimitar, 2],
		[ITEM_IDS.roundShield, 2],
		[ITEM_IDS.sai, 2],
		[ITEM_IDS.whip, 2],
	] as const),
	Object.freeze([
		[ITEM_IDS.longsword, 2],
		[ITEM_IDS.battleAxe, 2],
		[ITEM_IDS.flail, 2],
		[ITEM_IDS.runicBlade, 2],
		[ITEM_IDS.assassinsBlade, 2],
		[ITEM_IDS.katana, 2],
	] as const),
	Object.freeze([
		[ITEM_IDS.greatsword, 2],
		[ITEM_IDS.warHammer, 2],
		[ITEM_IDS.glaive, 2],
		[ITEM_IDS.greataxe, 2],
		[ITEM_IDS.greatshield, 2],
		[ITEM_IDS.gauntlet, 2],
		[ITEM_IDS.warScythe, 2],
	] as const),
])

/**
 * `Generator.MIS_T1..MIS_T5` filtered to ported missiles. Dart (MIS_T1) now
 * exists but has weight 0 in the upstream deck, and ForceCube has no content
 * definition, so neither can be selected here.
 */
const MISSILE_WEAPONS_BY_TIER: readonly (readonly WeightedItem[])[] = Object.freeze([
	Object.freeze([
		[ITEM_IDS.throwingStone, 3],
		[ITEM_IDS.throwingKnife, 3],
		[ITEM_IDS.throwingSpike, 3],
	] as const),
	Object.freeze([
		[ITEM_IDS.fishingSpear, 3],
		[ITEM_IDS.throwingClub, 3],
		[ITEM_IDS.shuriken, 3],
	] as const),
	Object.freeze([
		[ITEM_IDS.throwingSpear, 3],
		[ITEM_IDS.kunai, 3],
		[ITEM_IDS.bolas, 3],
	] as const),
	Object.freeze([
		[ITEM_IDS.javelin, 3],
		[ITEM_IDS.tomahawk, 3],
		[ITEM_IDS.heavyBoomerang, 3],
	] as const),
	Object.freeze([
		[ITEM_IDS.trident, 3],
		[ITEM_IDS.throwingHammer, 3],
	] as const),
])

/**
 * `Generator.SCROLL.probs` (default deck) filtered to ported scrolls. Upgrade has
 * deck weight 0 (quota-only) and the unimplemented scrolls are omitted; see the
 * task record for the exact list.
 */
const SCROLL_PRIZE_DECK: readonly WeightedItem[] = Object.freeze([
	[ITEM_IDS.scrollOfIdentify, 3],
	[ITEM_IDS.scrollOfRemoveCurse, 2],
	[ITEM_IDS.scrollOfRecharging, 2],
	[ITEM_IDS.scrollOfTeleportation, 1],
	[ITEM_IDS.scrollOfLullaby, 1],
	[ITEM_IDS.scrollOfMagicMapping, 1],
])

/** `Gold` is registered by supplemental-content (`SUPPLEMENTAL_ITEM_IDS.gold`). */
const GOLD_ITEM: ContentId = 'item:gold'

/**
 * `Generator.Category.POTION` filtered to ported potions (healing 3, liquid
 * flame 2, haste 1, invisibility 1, experience 1).
 */
const POTION_PRIZE_DECK: readonly WeightedItem[] = Object.freeze([
	[ITEM_IDS.potionOfHealing, 3],
	[ITEM_IDS.potionOfLiquidFlame, 2],
	[ITEM_IDS.potionOfHaste, 1],
	[ITEM_IDS.potionOfInvisibility, 1],
	[ITEM_IDS.potionOfExperience, 1],
])

/** A prize with the state upstream items carry after `item.random()`. */
export interface RoomPrize {
	readonly typeId: ItemContentId
	readonly level: number
	readonly cursed: boolean
	readonly cursedKnown?: boolean
	readonly enchantment?: string
	readonly glyph?: string
}

export function prizeDropOptions(prize: RoomPrize): GeneratedItemOptions {
	return {
		level: prize.level,
		cursed: prize.cursed,
		...(prize.cursedKnown === undefined ? {} : { cursedKnown: prize.cursedKnown }),
		...(prize.enchantment === undefined ? {} : { enchantment: prize.enchantment }),
		...(prize.glyph === undefined ? {} : { glyph: prize.glyph }),
	}
}

function clampTier(value: number): number {
	return Math.max(0, Math.min(FLOOR_SET_TIER_PROBS.length - 1, value))
}

function weightedPick(random: GenerationRandom, entries: readonly WeightedItem[]): ItemContentId {
	return entries[random.chances(entries.map(entry => entry[1]))]![0]
}

function pickByTier(random: GenerationRandom, tables: readonly (readonly WeightedItem[])[], floorSet: number): ItemContentId {
	const tier = random.chances(FLOOR_SET_TIER_PROBS[clampTier(floorSet)]!)
	return weightedPick(random, tables[tier]!)
}

/**
 * `Weapon.random()` / `Armor.random()` level roll plus the pushed-generator
 * effect roll. The whole roll is kept so special rooms can preserve the affix
 * the item factory actually drew and decide what its curse outcome means.
 */
function rollItemRandom(random: GenerationRandom, typeId: ItemContentId): EquipmentRandomRoll {
	return rollEquipmentRandom(equipmentUpstreamClassFor(typeId), random)
}

/**
 * Runtime affix fields for a prize. `keep` is false when the room upstream
 * clears a curse affix (`enchant(null)` / `inscribe(null)`); missiles have no
 * runtime affix component, so their affix remains metadata-only.
 */
function prizeAffixFields(roll: EquipmentRandomRoll, keep: boolean): Pick<RoomPrize, 'enchantment' | 'glyph'> {
	const affix = roll.affix
	if (!keep || affix === null || affix.runtimeId === null) return {}
	if (roll.family === 'armor') return { glyph: affix.runtimeId }
	if (roll.family === 'melee') return { enchantment: affix.runtimeId }
	return {}
}

/**
 * `Statue.random()`'s `Random.pushGenerator(Random.Long())` frame:
 * the outer `Long()` is drawn from the current generator, then createWeapon's
 * draws happen in the pushed frame and the frame is always popped.
 */
function withStatueWeaponFrame<T>(random: GenerationRandom, action: () => T): T {
	random.pushGenerator(random.Long())
	try {
		return action()
	} finally {
		random.popGenerator()
	}
}

/**
 * `Armor.Glyph.random()` restricted to the glyph ids this runtime can carry on
 * an item (common/uncommon/rare pools and their [50, 40, 10] type weights).
 * Upstream can also draw the unported Potential/Camouflage/Flow/Affection
 * classes; those are rerolled here, the same convention as the vault mirror
 * reward, so the dropped armor always carries glyph metadata. The glyph is
 * item metadata only: `ArmoredStatue.defenseProc`/`glyphLevel` are not run on
 * mobs in this port (content `unavailable` gap).
 */
function randomArmorGlyph(random: GenerationRandom): string {
	for (let attempt = 0; attempt < 10_000; attempt++) {
		const tier = random.chances(EQUIPMENT_AFFIX_TYPE_WEIGHTS)
		const pool = tier === 0 ? GLYPH_AFFIX_POOL.common : tier === 1 ? GLYPH_AFFIX_POOL.uncommon : GLYPH_AFFIX_POOL.rare
		const glyph = pool[random.Int(pool.length)]?.runtimeId
		if (glyph) return glyph
	}
	throw new Error('no supported armor glyph drawn')
}

/**
 * `ArmoredStatue.createWeapon`'s armor half: `Generator.randomArmor()` (floor-set
 * tier then `Armor.random()`'s level/effect roll), then `cursed = false` and
 * `inscribe(Armor.Glyph.random())`. The curse outcome of `Armor.random()` is
 * discarded exactly as upstream overwrites it with `cursed = false`.
 */
function createStatueArmor(random: GenerationRandom, depth: number): { typeId: ContentId; level: number; cursed: boolean; cursedKnown: boolean; glyph: string } {
	const drawn = randomMobLootUsingDefaults(random, 'ARMOR', depth)
	// `Armor.random()` runs inside Generator.randomArmor before the forced
	// inscribe; its conditional glyph draw must still be consumed.
	const roll = rollEquipmentRandom(drawn.upstreamClass, random)
	return { typeId: drawn.contentId, level: roll.level, cursed: false, cursedKnown: false, glyph: randomArmorGlyph(random) }
}

/**
 * `Generator.randomWeapon(floorSet, true)` / `randomArmor(floorSet)` reduced to
 * the ported item decks. The item is forced uncursed and `cursedKnown`, while a
 * good roll's affix is preserved; a curse affix is cleared like upstream
 * `enchant(null)` / `inscribe(null)`. Used by SecretMazeRoom, whose prize is
 * explicitly never cursed; the full `random()` stream is consumed in order.
 */
export function randomUncursedPrize(
	random: GenerationRandom,
	depth: number,
	kind: 'weapon' | 'armor',
): RoomPrize {
	const floorSet = Math.trunc(depth / 5) + 1
	const typeId = kind === 'weapon'
		? pickByTier(random, MELEE_WEAPONS_BY_TIER, floorSet)
		: pickByTier(
			random,
			ARMOR_BY_TIER.map(armor => [[armor, 1] as WeightedItem]),
			floorSet,
		)
	const roll = rollItemRandom(random, typeId)
	return {
		typeId,
		level: roll.level,
		cursed: false,
		cursedKnown: true,
		...prizeAffixFields(roll, !roll.cursed),
	}
}

/** Room-local free-cell search mirroring upstream `do { pos = random() } while (...)`. */
function randomRoomCell(
	room: SpecialRoom,
	level: LevelContext,
	accept: (cell: number) => boolean,
): number {
	for (let tries = 0; tries < 1000; tries++) {
		const cell = level.pointToCell(room.random())
		if (accept(cell)) return cell
	}
	for (let y = room.top + 1; y < room.bottom; y++) {
		for (let x = room.left + 1; x < room.right; x++) {
			const cell = x + y * level.width
			if (accept(cell)) return cell
		}
	}
	return -1
}

function isEmptyFloor(level: LevelContext, cell: number): boolean {
	if (cell < 0) return false
	if (level.map[cell] !== Terrain.EMPTY) return false
	if (level.itemCells.has(cell)) return false
	return level.findMob(cell) === undefined
}

/** `Copy of upstream CryptRoom.paint`. */
export class CryptRoom extends SpecialRoom {
	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const center = this.center()
		let cx = center.x
		let cy = center.y

		const entrance = this.entrance()
		entrance?.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:crypt-key', level.depth)

		if (!entrance) return
		if (entrance.x === this.left) {
			level.map[this.right - 1 + (this.top + 1) * level.width] = Terrain.STATUE
			level.map[this.right - 1 + (this.bottom - 1) * level.width] = Terrain.STATUE
			cx = this.right - 2
		} else if (entrance.x === this.right) {
			level.map[this.left + 1 + (this.top + 1) * level.width] = Terrain.STATUE
			level.map[this.left + 1 + (this.bottom - 1) * level.width] = Terrain.STATUE
			cx = this.left + 2
		} else if (entrance.y === this.top) {
			level.map[this.left + 1 + (this.bottom - 1) * level.width] = Terrain.STATUE
			level.map[this.right - 1 + (this.bottom - 1) * level.width] = Terrain.STATUE
			cy = this.bottom - 2
		} else if (entrance.y === this.bottom) {
			level.map[this.left + 1 + (this.top + 1) * level.width] = Terrain.STATUE
			level.map[this.right - 1 + (this.top + 1) * level.width] = Terrain.STATUE
			cy = this.top + 2
		}

		const prize = this.prize(level)
		level.drop(prize.typeId, cx + cy * level.width, 1, 'special-room:crypt', 'tomb', prizeDropOptions(prize))
	}
	/** CryptRoom.prize: armor one floor-set ahead, always cursed. */
	private prize(level: LevelContext): RoomPrize {
		const random = currentGenerationRandom()
		const armorTables = ARMOR_BY_TIER.map(typeId => [[typeId, 1] as WeightedItem])
		const armor = pickByTier(random, armorTables, Math.trunc(level.depth / 5) + 1)
		const roll = rollItemRandom(random, armor)
		// Upstream always draws a curse glyph (before the cursed check, so
		// parchment-scrap multipliers cannot move levelgen), upgrades an
		// uncursed armor, and only inscribes the new curse when that armor has
		// no good glyph. Already-cursed armor keeps the glyph it rolled.
		const curse = rollCurseAffix(random, 'glyph')
		const goodGlyph = roll.affix !== null && !roll.affix.curse ? roll.affix.runtimeId ?? undefined : undefined
		const glyph = roll.cursed ? roll.affix?.runtimeId ?? undefined : goodGlyph ?? curse.runtimeId ?? undefined
		return {
			typeId: armor,
			level: roll.cursed ? roll.level : roll.level + 1,
			cursed: true,
			cursedKnown: true,
			...(glyph === undefined ? {} : { glyph }),
		}
	}
}

/**
 * `Copy of upstream StorageRoom.paint`. The entrance is a BARRICADE, destroyed by
 * the Fire hazard (the room schedules a Potion of Liquid Flame like upstream);
 * the 1/2 Honeypot slot uses the ported Honeypot item.
 */
export class StorageRoom extends SpecialRoom {
	paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)

		let honeyPot = random.Int(2) === 0
		const n = random.IntRange(3, 4)
		for (let i = 0; i < n; i++) {
			const cell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.EMPTY_SP && !level.itemCells.has(candidate))
			if (cell < 0) break
			if (honeyPot) {
				honeyPot = false
				level.drop(ITEM_IDS.honeypot, cell, 1, 'special-room:storage-honeypot')
				continue
			}
			this.dropPrize(level, cell, random)
		}

		this.entrance()?.setType(DOOR_TYPES.BARRICADE)
		level.addItemToSpawn(ITEM_IDS.potionOfLiquidFlame, 1, 'special-room:storage-flame')
	}

	/** StorageRoom.prize: prize item if registered, else a random category roll. */
	private dropPrize(level: LevelContext, cell: number, random: GenerationRandom): void {
		// `if (Random.Int(3) != 0) findPrizeItem()`: no registered prize items exist
		// in this port, so the branch always falls through to the category roll.
		random.Int(3)
		switch (random.Int(4)) {
			case 0:
				level.drop(weightedPick(random, POTION_PRIZE_DECK), cell, 1, 'special-room:storage')
				break
			case 1:
				level.drop(weightedPick(random, SCROLL_PRIZE_DECK), cell, 1, 'special-room:storage')
				break
			case 2:
				level.drop(ITEM_IDS.food, cell, 1, 'special-room:storage')
				break
			default: {
				const quantity = random.IntRange(30 + level.depth * 10, 60 + level.depth * 20)
				level.drop(GOLD_ITEM, cell, quantity, 'special-room:storage')
			}
		}
	}
}

/** `Copy of upstream LibraryRoom.paint`. */
export class LibraryRoom extends SpecialRoom {
	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)

		const entrance = this.entrance()
		entrance?.setType(DOOR_TYPES.LOCKED)

		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, 1, Terrain.BOOKSHELF)
		if (entrance) this.drawInside(level, entrance, 1, Terrain.EMPTY_SP)

		const random = currentGenerationRandom()
		const n = random.NormalIntRange(1, 3)
		for (let i = 0; i < n; i++) {
			const cell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.EMPTY_SP && !level.itemCells.has(candidate))
			if (cell < 0) continue
			if (i === 0) {
				level.drop(random.Int(2) === 0 ? ITEM_IDS.scrollOfIdentify : ITEM_IDS.scrollOfRemoveCurse, cell, 1, 'special-room:library')
			} else {
				level.drop(randomMobLootUsingDefaults(random, 'SCROLL', level.depth).contentId, cell, 1, 'special-room:library')
			}
		}

		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:library-key', level.depth)
	}

	/** Upstream `Painter.drawInside(level, room, from, n, value)`. */
	private drawInside(level: LevelContext, from: Point, n: number, value: number): void {
		let dx = 0
		let dy = 0
		if (from.x === this.left) dx = 1
		else if (from.x === this.right) dx = -1
		else if (from.y === this.top) dy = 1
		else if (from.y === this.bottom) dy = -1
		const p = new Point(from.x + dx, from.y + dy)
		for (let i = 0; i < n; i++) {
			const cell = level.pointToCell(p)
			if (cell >= 0 && cell < level.map.length) level.map[cell] = value
			p.x += dx
			p.y += dy
		}
	}
}

/** `Copy of upstream LaboratoryRoom.paint` (alchemy pot, energy crystals, prize, locked door). */
export class LaboratoryRoom extends SpecialRoom {
	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)
		this.entrance()?.setType(DOOR_TYPES.LOCKED)

		const random = currentGenerationRandom()
		// Upstream places the pot in a far corner from the entrance.
		const corners = [
			new Point(this.left + 1, this.top + 1),
			new Point(this.right - 1, this.top + 1),
			new Point(this.left + 1, this.bottom - 1),
			new Point(this.right - 1, this.bottom - 1),
		]
		const pot = corners[random.Int(corners.length)]!
		level.map[level.pointToCell(pot)] = Terrain.ALCHEMY

		const crystalCell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.EMPTY_SP && !level.itemCells.has(candidate))
		if (crystalCell >= 0) level.drop(ITEM_IDS.energyCrystal, crystalCell, 5, 'special-room:laboratory')

		const n = random.NormalIntRange(1, 2)
		for (let i = 0; i < n; i++) {
			const cell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.EMPTY_SP && !level.itemCells.has(candidate))
			if (cell < 0) continue
			level.drop(i === 0 ? ITEM_IDS.potionOfStrength : weightedPick(random, POTION_PRIZE_DECK), cell, 1, 'special-room:laboratory')
		}

		// Document.ALCHEMY_GUIDE drops. A save without journal state is treated
		// as "no page found yet" (the upstream fresh-save default).
		const alchemyGuide = JOURNAL_DOCUMENT_IDS.alchemyGuide
		const missingPages = journalPages(alchemyGuide).filter(
			page => !(level.journal !== undefined && found(level.journal, alchemyGuide, page)),
		)
		// Dungeon.depth is 1-based; sewers are chapter 1, prison chapter 2, ...
		const chapter = 1 + Math.floor(level.depth / 5)
		// 5 pages in sewers, 10 in prison+.
		const chapterTarget = missingPages.length <= 5 ? 2 : 1
		if (missingPages.length > 0 && chapter >= chapterTarget) {
			// One additional page for each chapter ahead of the target chapter.
			const pagesToDrop = Math.min(missingPages.length, (chapter - chapterTarget) + 1)
			for (let i = 0; i < pagesToDrop; i++) {
				const page = missingPages[i]!
				const cell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.EMPTY_SP && !level.itemCells.has(candidate))
				if (cell < 0) continue
				level.drop(ITEM_IDS.alchPage, cell, 1, 'special-room:laboratory-page', undefined, {
					journalPage: { document: alchemyGuide, page },
				})
			}
		}

		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:laboratory-key', level.depth)
	}
}

/** `Copy of upstream TreasuryRoom.paint`. */
export class TreasuryRoom extends SpecialRoom {
	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const center = this.center()
		level.map[level.pointToCell(center)] = Terrain.STATUE

		const random = currentGenerationRandom()
		const heapType = random.Int(2) === 0 ? 'chest' : 'heap'
		const n = random.IntRange(2, 3)
		for (let i = 0; i < n; i++) {
			const gold = random.IntRange(30 + level.depth * 10, 60 + level.depth * 20)
			const cell = randomRoomCell(this, level, candidate => isEmptyFloor(level, candidate))
			if (cell < 0) continue
			const mimicChance = Math.fround(Math.fround(1 / 5) * mimicToothMimicChanceMultiplier(level.trinketLevel('mimic-tooth')))
			const mimic = heapType === 'chest' && level.depth > 1 && random.Float() < mimicChance
			if (mimic) {
				level.addMob('mob:mimic' as ContentId, cell, 'special-room:treasury-mimic', undefined, {
					mimicItem: { typeId: GOLD_ITEM, quantity: gold },
				})
			} else {
				level.drop(GOLD_ITEM, cell, gold, 'special-room:treasury', heapType)
			}
		}

		if (heapType === 'heap') {
			for (let i = 0; i < 6; i++) {
				const amount = random.IntRange(5, 12)
				const cell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.EMPTY && !level.itemCells.has(candidate))
				if (cell < 0) continue
				level.drop(GOLD_ITEM, cell, amount, 'special-room:treasury-pile')
			}
		}

		this.entrance()?.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:treasury-key', level.depth)
	}
}

/** `Copy of upstream PoolRoom.paint` (the PhantomPiranha 1/50 variant is unimplemented). */
export class PoolRoom extends SpecialRoom {
	override minWidth(): number {
		return 6
	}

	override minHeight(): number {
		return 6
	}

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.WATER)

		const entrance = this.entrance()
		entrance?.setType(DOOR_TYPES.REGULAR)
		if (!entrance) return

		let x = -1
		let y = -1
		if (entrance.x === this.left) {
			x = this.right - 1
			y = this.top + Math.trunc(this.height() / 2)
			fillCells(level, this.left + 1, this.top + 1, 1, this.height() - 2, Terrain.EMPTY_SP)
		} else if (entrance.x === this.right) {
			x = this.left + 1
			y = this.top + Math.trunc(this.height() / 2)
			fillCells(level, this.right - 1, this.top + 1, 1, this.height() - 2, Terrain.EMPTY_SP)
		} else if (entrance.y === this.top) {
			x = this.left + Math.trunc(this.width() / 2)
			y = this.bottom - 1
			fillCells(level, this.left + 1, this.top + 1, this.width() - 2, 1, Terrain.EMPTY_SP)
		} else if (entrance.y === this.bottom) {
			x = this.left + Math.trunc(this.width() / 2)
			y = this.top + 1
			fillCells(level, this.left + 1, this.bottom - 1, this.width() - 2, 1, Terrain.EMPTY_SP)
		}

		if (x < 0 || y < 0) return
		const random = currentGenerationRandom()
		const prize = this.prize(level, random)
		const pos = x + y * level.width
		level.drop(prize.typeId, pos, 1, 'special-room:pool', 'chest', prizeDropOptions(prize))
		level.map[pos] = Terrain.PEDESTAL

		level.addItemToSpawn(ITEM_IDS.potionOfInvisibility, 1, 'special-room:pool-potion')

		for (let i = 0; i < 3; i++) {
			// `Piranha.random()`: Float < 1/50 (RatSkull multiplier not wired).
			const phantom = random.Float() < 1 / 50
			const cell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.WATER && level.findMob(candidate) === undefined)
			if (cell >= 0) level.addMob((phantom ? 'mob:phantom-piranha' : 'mob:piranha') as ContentId, cell, 'special-room:pool')
		}
	}

	/** PoolRoom.prize: weapon/missile/armor one floor-set ahead, never cursed. */
	private prize(level: LevelContext, random: GenerationRandom): RoomPrize {
		// Upstream first checks `findPrizeItem()` (registered quest prizes). None of
		// those items exist in this port, so the 1/3 branch finds nothing.
		if (random.Int(3) === 0) {
			// no registered prize item; fall through to the random equipment roll
		}
		let typeId: ItemContentId
		switch (random.Int(5)) {
			case 2:
				typeId = pickByTier(random, MISSILE_WEAPONS_BY_TIER, Math.trunc(level.depth / 5) + 1)
				break
			case 3:
			case 4:
				typeId = pickByTier(random, ARMOR_BY_TIER.map(typeId => [[typeId, 1] as WeightedItem]), Math.trunc(level.depth / 5) + 1)
				break
			default:
				typeId = pickByTier(random, MELEE_WEAPONS_BY_TIER, Math.trunc(level.depth / 5) + 1)
		}
		const roll = rollItemRandom(random, typeId)
		let finalLevel = roll.level
		if (random.Int(3) === 0) finalLevel++
		return {
			typeId,
			level: finalLevel,
			cursed: false,
			cursedKnown: true,
			...prizeAffixFields(roll, !roll.cursed),
		}
	}
}

/**
 * `Copy of upstream ShopRoom.paint` for the ported stock. The shop is placed by
 * `RegularLevel.initRooms()` on `Dungeon.shopOnLevel()` depths, not by the
 * run-scoped special queue. The entrance door is a regular door; the shopkeeper
 * stands at the room centre and each stock item sits on a FOR_SALE heap.
 */
export class ShopRoom extends SpecialRoom {
	private stock: ShopStockItem[] | null = null

	constructor(private readonly shopDepth: number, private readonly shopBag: ContentId | null = null, private readonly shopSandBags = 0) {
		super()
	}

	override minWidth(): number {
		return Math.max(7, Math.trunc(Math.sqrt(this.spacesNeeded()) + 3))
	}

	override minHeight(): number {
		return Math.max(7, Math.trunc(Math.sqrt(this.spacesNeeded()) + 3))
	}

	/** `ShopRoom.spacesNeeded()`: stock + 4 sandbag slots + the shopkeeper. */
	private spacesNeeded(): number {
		return this.items().length + 4 + 1
	}

	private items(): ShopStockItem[] {
		if (this.stock === null) this.stock = generateShopStock(this.shopDepth, currentGenerationRandom(), this.shopBag, this.shopSandBags)
		return this.stock
	}

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)

		const center = this.center()
		level.addMob('mob:shopkeeper' as ContentId, level.pointToCell(center), 'shop-room:shopkeeper')

		this.placeItems(level)
		for (const door of this.connected.values()) door?.setType(DOOR_TYPES.REGULAR)
	}

	/** Upstream clockwise placement, starting inside the entrance. */
	private placeItems(level: LevelContext): void {
		const entrance = this.entrance()
		if (!entrance) return
		const items = [...this.items()]
		const place = (item: ShopStockItem, point: ShopPoint): void => {
			const cell = level.pointToCell(new Point(point.x, point.y))
			level.drop(item.typeId, cell, item.quantity, 'shop:stock', 'for_sale', {
				level: item.level, cursed: item.cursed,
				...(item.identified === undefined ? {} : { identified: item.identified }),
				...(item.cursedKnown === undefined ? {} : { cursedKnown: item.cursedKnown }),
			})
		}

		let index = 0
		for (const point of shopSpiralPoints(this, entrance)) {
			if (index >= items.length) break
			place(items[index++]!, point)
		}

		// `ShopRoom.placeItems` fallback: fill anything left on a free spot.
		if (index < items.length) {
			for (const point of shopInteriorPoints(this)) {
				if (index >= items.length) break
				if (level.map[point.x + point.y * level.width] !== Terrain.EMPTY_SP) continue
				if (level.itemCells.has(point.x + point.y * level.width)) continue
				place(items[index++]!, point)
			}
		}
	}
}

/**
 * `ArmoryRoom.paint`: locked room with decorative statues, 2-3 prizes from four
 * equipment categories (each category at most once), a depth Iron Key, and the
 * upstream category `random()` level/curse rolls. The TrinketCatalyst slot is
 * not ported and is skipped without substitution.
 */
export class ArmoryRoom extends SpecialRoom {
	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)

		const entrance = this.entrance()
		if (!entrance) return
		const random = currentGenerationRandom()
		let sx = -1
		let sy = -1
		if (entrance.x === this.left) {
			sx = this.right - 1
			sy = random.Int(2) === 0 ? this.top + 1 : this.bottom - 1
		} else if (entrance.x === this.right) {
			sx = this.left + 1
			sy = random.Int(2) === 0 ? this.top + 1 : this.bottom - 1
		} else if (entrance.y === this.top) {
			sx = random.Int(2) === 0 ? this.left + 1 : this.right - 1
			sy = this.bottom - 1
		} else if (entrance.y === this.bottom) {
			sx = random.Int(2) === 0 ? this.left + 1 : this.right - 1
			sy = this.top + 1
		}
		if (sx >= 0 && sy >= 0) level.map[sx + sy * level.width] = Terrain.STATUE

		const floorSet = Math.trunc(level.depth / 5) + 1
		const categories = [1, 1, 1, 1]
		const count = random.IntRange(2, 3)
		for (let i = 0; i < count; i++) {
			const index = random.chances(categories)
			categories[index] = 0
			let prize: RoomPrize
			if (index === 0) {
				prize = { typeId: random.Int(4) === 0 ? ITEM_IDS.doubleBomb : ITEM_IDS.bomb, level: 0, cursed: false }
			} else {
				const typeId = index === 1
					? pickByTier(random, MELEE_WEAPONS_BY_TIER, floorSet)
					: index === 2
						? pickByTier(random, ARMOR_BY_TIER.map(armor => [[armor, 1] as WeightedItem]), floorSet)
						: pickByTier(random, MISSILE_WEAPONS_BY_TIER, floorSet)
				const roll = rollItemRandom(random, typeId)
				prize = {
					typeId,
					level: roll.level,
					cursed: roll.cursed,
					...prizeAffixFields(roll, true),
				}
			}
			const cell = randomRoomCell(this, level, candidate => isEmptyFloor(level, candidate))
			if (cell >= 0) level.drop(prize.typeId, cell, 1, 'special-room:armory', undefined, prizeDropOptions(prize))
		}

		entrance.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:armory-key', level.depth)
	}
}

/**
 * `TrapsRoom.paint`: the room interior is either a field of identical revealed
 * traps or a chasm, with a safe lane from the entrance. A chest/pedestal prize
 * and a Potion of Levitation are placed behind the field. The 1/4 no-trap roll
 * becomes the chasm variant; the safe lane and trap list follow upstream.
 */
/**
 * `MagicalFireRoom.paint`: a permanent line of fire separates the entrance from
 * the treasure area. The Web uses the ported Fire hazard with a very high
 * intensity/turn budget in place of upstream `EternalFire`; it still burns
 * characters/heaps and is extinguished by Freezing/Purity. The unported
 * Honeypot slot is omitted; prizes are drawn from ported uncursed decks.
 */
/**
 * `ToxicGasRoom.paint`: a 7x7 statue chamber filled with ToxicGas. The Web seeds
 * the gas volume at room paint and uses the ported ToxicTrap for the upstream
 * revealed ToxicVent; the initial ToxicGasSeed volume (12) is merged into the
 * ambient hazard. Gold skeleton/chest prizes and a Purity potion are kept;
 * TrinketCatalyst is not registered, so its chest slot falls back to gold.
 */
export class ToxicGasRoom extends SpecialRoom {
	override minWidth(): number { return 7 }
	override minHeight(): number { return 7 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		const center = this.center()
		level.map[level.pointToCell(center)] = Terrain.STATUE
		const random = currentGenerationRandom()
		const gasCells: number[] = []
		for (let y = this.top + 1; y < this.bottom; y++) {
			for (let x = this.left + 1; x < this.right; x++) {
				const cell = x + y * level.width
				if (level.map[cell] === Terrain.EMPTY) gasCells.push(cell)
			}
		}
		if (gasCells.length > 0) level.addHazard('toxic-gas', gasCells, gasCells.map(() => 30), 9999)

		const trapCount = Math.min(this.width() - 2, this.height() - 2)
		for (let index = 0; index < trapCount; index++) {
			const cell = randomRoomCell(this, level, candidate =>
				level.map[candidate] === Terrain.EMPTY && !level.traps.some(trap => trap.cell === candidate))
			if (cell < 0) break
			level.setTrap({ typeId: 'trap:toxic', cell, visible: true, active: false, avoidsClosedSpaces: false, source: 'levels/traps/ToxicVent.java' })
			level.map[cell] = Terrain.INACTIVE_TRAP
			// ToxicVent's initial ToxicGasSeed(12) is folded into the ambient cloud.
			level.addHazard('toxic-gas', [cell], [12], 9999)
		}

		const entry = this.entrance()
		entry?.setType(DOOR_TYPES.REGULAR)
		const goldPositions: number[] = []
		for (let index = 0; index < 8; index++) {
			const cell = randomRoomCell(this, level, candidate =>
				level.map[candidate] === Terrain.EMPTY && !goldPositions.includes(candidate))
			if (cell >= 0) goldPositions.push(cell)
		}
		const entryCell = entry ? level.pointToCell(entry) : 0
		let furthest = -1
		for (const cell of goldPositions) {
			if (furthest < 0 || level.distance(entryCell, cell) > level.distance(entryCell, furthest)) furthest = cell
		}
		if (furthest >= 0) {
			goldPositions.splice(goldPositions.indexOf(furthest), 1)
			const amount = random.IntRange(30 + level.depth * 10, 60 + level.depth * 20) * 2
			level.drop(GOLD_ITEM, furthest, amount, 'special-room:toxic-gas', 'skeleton')
		}
		for (let index = 0; index < 2 && goldPositions.length > 0; index++) {
			const cell = goldPositions.shift()!
			const amount = random.IntRange(30 + level.depth * 10, 60 + level.depth * 20)
			level.drop(GOLD_ITEM, cell, amount, 'special-room:toxic-gas', 'chest')
		}
		level.addItemToSpawn(ITEM_IDS.potionOfPurity, 1, 'special-room:toxic-gas-purity')
	}
}

/**
 * `WeakFloorRoom.paint`: a chasm room with a fan of safe floor strips from the
 * entrance and a hidden well on the far side. The upstream `WellID` blob is a
 * landmark-only overlay; this port stores the well as a `weak-floor` custom
 * tile (rendered with `environment/custom_tiles/weak_floor.png`). No well
 * interaction is ported, so the tile is presentation/landmark evidence only.
 */
/**
 * `StatueRoom.paint`: a locked side chamber with a line of decorative STATUE
 * terrain opposite the door and one passive `Statue` mob at the centre.
 *
 * `Statue.random()` first rolls the ArmoredStatue alternate chance
 * (1/10 * RatSkull.exoticChanceMultiplier(), halved above 0.1) and then creates
 * the weapon — and the armored variant's armor — inside
 * `Random.pushGenerator(Random.Long())`. This port keeps that frame and order.
 * Deviations, documented deliberately: the weapon uses the existing
 * `randomUsingDefaults` weight table (not the WEAPON generator deck) with level
 * 0 + one supported enchantment roll, and the armor glyph is rerolled until a
 * runtime-supported glyph is drawn. Attack damage/accuracy read the weapon;
 * delay/reach are ported, enchantment procs are not. On death the weapon (and
 * the armored variant's armor, with level/glyph) is dropped.
 */
/**
 * `PitRoom.paint`: a crystal-locked chamber with an empty well on the far side.
 * The centre skeleton holds one RING/ARTIFACT/equipment category prize, 1-2
 * potion/scroll/food/gold prizes and a Crystal key; cursed drops are haunted.
 */
/**
 * `CrystalVaultRoom.paint` (7x7 slice): a fixed vault with a locked entrance,
 * two opposite pedestal prizes from the shuffled WAND/RING/ARTIFACT classes,
 * a Crystal key and an Iron key. The prizes use `crystal-chest` heaps (opening
 * consumes a depth crystal key); the CrystalMimic variant still lacks disguise
 * and steal behaviour.
 */
/**
 * `CrystalChoiceRoom.paint` (9x9 slice): a locked entry chamber with two
 * crystal-door rooms. The upper room holds 3-4 potion/scroll rewards; the lower
 * room holds one WAND/RING/ARTIFACT chest. Crystal keys and Iron keys are
 * scheduled; the layout is rotated to the actual door side.
 */
/**
 * `CrystalPathRoom.paint` (9x9 slice): a central corridor with three crystal-
 * door rooms above and three below. The far rooms hold PEDESTAL prizes; the
 * nearer four hold potion/scroll rewards. Upstream's linear six-room path and
 * CrystalMimic are not modelled; this slice keeps the crystal-door choice and
 * the ported reward decks, plus Crystal/Iron keys.
 */
/**
 * `MagicWellRoom.paint`: a locked well chamber. The well kind is stored as a
 * `well-health`/`well-awareness` custom tile; `Engine.applyWell` consumes it
 * when an item is thrown into the WELL terrain. Upstream WellWater blobs,
 * landmarks and ExoticCrystals effects are not modelled.
 */
/**
 * `SentryRoom.paint` (7x7 slice): a room-wide EMPTY_SP floor with a safe strip
 * from the entrance, a stationary Sentry at the far side, a chest on a
 * PEDESTAL, statue cover and a scheduled Potion of Haste. The upstream
 * charge-delay animation, Bestiary hook and room-bounded EMPTY_SP check are
 * simplified; the ported Sentry zaps on a deterministic 3-turn cadence.
 */
/**
 * `RunestoneRoom.paint` (6x6+ slice): a chasm ring with an EMPTY inner floor,
 * a safe path from the locked entrance, and 2-3 Stone of Blink drops. Only the
 * Blink runestone is implemented; other upstream runestones are not registered.
 */
export class RunestoneRoom extends SpecialRoom {
	override minWidth(): number { return 6 }
	override minHeight(): number { return 6 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)
		fillCells(level, this.left + 2, this.top + 2, this.width() - 4, this.height() - 4, Terrain.EMPTY)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:runestone-key', level.depth)
		const random = currentGenerationRandom()
		let path: { x: number; y: number }[]
		if (entrance.x === this.left) path = [{ x: this.left + 1, y: entrance.y }, { x: this.left + 2, y: entrance.y }]
		else if (entrance.x === this.right) path = [{ x: this.right - 1, y: entrance.y }, { x: this.right - 2, y: entrance.y }]
		else if (entrance.y === this.top) path = [{ x: entrance.x, y: this.top + 1 }, { x: entrance.x, y: this.top + 2 }]
		else path = [{ x: entrance.x, y: this.bottom - 1 }, { x: entrance.x, y: this.bottom - 2 }]
		for (const p of path) level.map[p.x + p.y * level.width] = Terrain.EMPTY_SP
		const count = random.IntRange(2, 3)
		for (let index = 0; index < count; index++) {
			const cell = randomRoomCell(this, level, candidate => level.map[candidate] === Terrain.EMPTY && !level.itemCells.has(candidate))
			if (cell >= 0) level.drop(ITEM_IDS.stoneOfBlink, cell, 1, 'special-room:runestone')
		}
	}
}

export class SentryRoom extends SpecialRoom {
	override minWidth(): number { return 7 }
	override maxWidth(): number { return 7 }
	override minHeight(): number { return 7 }
	override maxHeight(): number { return 7 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY_SP)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.REGULAR)
		const center = this.center()
		let sentryX = this.right - 1, sentryY = center.y
		let treasureX = this.left + 1, treasureY = center.y
		if (entrance.x === this.left) {
			for (let y = this.top + 1; y < this.bottom; y++) level.map[this.left + 1 + y * level.width] = Terrain.EMPTY
		} else if (entrance.x === this.right) {
			for (let y = this.top + 1; y < this.bottom; y++) level.map[this.right - 1 + y * level.width] = Terrain.EMPTY
		} else if (entrance.y === this.top) {
			for (let x = this.left + 1; x < this.right; x++) level.map[x + (this.top + 1) * level.width] = Terrain.EMPTY
		} else {
			for (let x = this.left + 1; x < this.right; x++) level.map[x + (this.bottom - 1) * level.width] = Terrain.EMPTY
		}
		if (entrance.x === this.left) { sentryX = this.right - 1; treasureX = this.left + 1 }
		else if (entrance.x === this.right) { sentryX = this.left + 1; treasureX = this.right - 1 }
		else if (entrance.y === this.top) { sentryX = center.x; sentryY = this.bottom - 1; treasureX = center.x; treasureY = this.top + 1 }
		else { sentryX = center.x; sentryY = this.top + 1; treasureX = center.x; treasureY = this.bottom - 1 }
		for (let x = this.left + 3; x < this.right; x++) if (x !== sentryX) level.map[x + center.y * level.width] = Terrain.STATUE
		const sentryCell = sentryX + sentryY * level.width
		level.map[sentryCell] = Terrain.PEDESTAL
		level.addMob('mob:sentry', sentryCell, 'special-room:sentry')
		const treasureCell = treasureX + treasureY * level.width
		level.map[treasureCell] = Terrain.PEDESTAL
		const random = currentGenerationRandom()
		const prize = randomUncursedPrize(random, level.depth, random.Int(2) === 0 ? 'weapon' : 'armor')
		level.drop(prize.typeId, treasureCell, 1, 'special-room:sentry-prize', 'chest', prizeDropOptions(prize))
		level.addItemToSpawn(ITEM_IDS.potionOfHaste, 1, 'special-room:sentry-haste')
	}
}

export class MagicWellRoom extends SpecialRoom {
	override minWidth(): number { return 6 }
	override maxWidth(): number { return 9 }
	override minHeight(): number { return 6 }
	override maxHeight(): number { return 9 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:magic-well-key', level.depth)
		const center = this.center()
		const kind = currentGenerationRandom().Int(2) === 0 ? 'well-health' : 'well-awareness'
		level.map[level.pointToCell(center)] = Terrain.WELL
		level.customTiles.push({ kind, left: center.x, top: center.y, width: 1, height: 1 })
	}
}

export class CrystalPathRoom extends SpecialRoom {
	override minWidth(): number { return 9 }
	override maxWidth(): number { return 9 }
	override minHeight(): number { return 9 }
	override maxHeight(): number { return 9 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.LOCKED)
		const place = (x: number, y: number, terrain: number): number => {
			let gx: number, gy: number
			if (entrance.x === this.left) { gx = this.left + x; gy = this.top + y }
			else if (entrance.x === this.right) { gx = this.left + 8 - x; gy = this.top + y }
			else if (entrance.y === this.top) { gx = this.left + 8 - y; gy = this.top + x }
			else { gx = this.left + y; gy = this.top + 8 - x }
			const cell = gx + gy * level.width
			level.map[cell] = terrain
			return cell
		}
		for (let x = 1; x <= 7; x++) place(x, 4, Terrain.EMPTY)
		const upperRooms: number[][] = []
		const lowerRooms: number[][] = []
		for (const startX of [1, 3, 5]) {
			const upper: number[] = []
			const lower: number[] = []
			for (let y = 1; y <= 2; y++) for (let x = startX; x <= startX + 1; x++) upper.push(place(x, y, Terrain.EMPTY_SP))
			for (let y = 6; y <= 7; y++) for (let x = startX; x <= startX + 1; x++) lower.push(place(x, y, Terrain.EMPTY_SP))
			upper.push(place(startX, 3, Terrain.CRYSTAL_DOOR))
			lower.push(place(startX, 5, Terrain.CRYSTAL_DOOR))
			upperRooms.push(upper)
			lowerRooms.push(lower)
		}
		const random = currentGenerationRandom()
		const rewardRooms = [upperRooms[0]!, upperRooms[1]!, lowerRooms[0]!, lowerRooms[1]!]
		for (const room of rewardRooms) {
			const cells = room.filter(cell => level.map[cell] === Terrain.EMPTY_SP)
			const cell = cells[random.Int(cells.length)]!
			level.drop(weightedPick(random, random.Int(2) === 0 ? POTION_PRIZE_DECK : SCROLL_PRIZE_DECK), cell, 1, 'special-room:crystal-path', undefined, { cursed: false })
		}
		const first = randomUncursedPrize(random, level.depth, random.Int(2) === 0 ? 'weapon' : 'armor')
		const second = randomUncursedPrize(random, level.depth, random.Int(2) === 0 ? 'weapon' : 'armor')
		place(5, 1, Terrain.PEDESTAL); place(5, 7, Terrain.PEDESTAL)
		level.drop(first.typeId, place(5, 1, Terrain.PEDESTAL), 1, 'special-room:crystal-path-prize', 'chest', prizeDropOptions(first))
		level.drop(second.typeId, place(5, 7, Terrain.PEDESTAL), 1, 'special-room:crystal-path-prize', 'chest', prizeDropOptions(second))
		level.addItemToSpawn(ITEM_IDS.crystalKey, 1, 'special-room:crystal-path-key', level.depth)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:crystal-path-iron', level.depth)
	}
}

export class CrystalChoiceRoom extends SpecialRoom {
	override minWidth(): number { return 9 }
	override maxWidth(): number { return 9 }
	override minHeight(): number { return 9 }
	override maxHeight(): number { return 9 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.LOCKED)
		const place = (x: number, y: number, terrain: number): number => {
			let gx: number, gy: number
			if (entrance.x === this.left) { gx = this.left + x; gy = this.top + y }
			else if (entrance.x === this.right) { gx = this.left + 8 - x; gy = this.top + y }
			else if (entrance.y === this.top) { gx = this.left + 8 - y; gy = this.top + x }
			else { gx = this.left + y; gy = this.top + 8 - x }
			const cell = gx + gy * level.width
			level.map[cell] = terrain
			return cell
		}
		for (let y = 1; y <= 7; y++) for (let x = 1; x <= 3; x++) place(x, y, Terrain.EMPTY)
		for (let y = 1; y <= 3; y++) for (let x = 5; x <= 7; x++) place(x, y, Terrain.EMPTY)
		for (let y = 5; y <= 7; y++) for (let x = 5; x <= 7; x++) place(x, y, Terrain.EMPTY)
		place(4, 2, Terrain.CRYSTAL_DOOR)
		place(4, 6, Terrain.CRYSTAL_DOOR)

		const random = currentGenerationRandom()
		const upper: number[] = []
		for (let y = 1; y <= 3; y++) for (let x = 5; x <= 7; x++) upper.push(place(x, y, Terrain.EMPTY))
		const lower: number[] = []
		for (let y = 5; y <= 7; y++) for (let x = 5; x <= 7; x++) lower.push(place(x, y, Terrain.EMPTY))
		const rewardCount = random.NormalIntRange(3, 4)
		for (let index = 0; index < rewardCount; index++) {
			const cell = upper[random.Int(upper.length)]!
			level.drop(weightedPick(random, random.Int(2) === 0 ? POTION_PRIZE_DECK : SCROLL_PRIZE_DECK), cell, 1, 'special-room:crystal-choice', undefined, { cursed: false })
		}
		const hiddenCategory = (['WAND', 'RING', 'ARTIFACT'] as const)[random.Int(3)]!
		const hidden = randomMobLootUsingDefaults(random, hiddenCategory, level.depth).contentId
		level.drop(hidden, lower[random.Int(lower.length)]!, 1, 'special-room:crystal-choice-chest', 'chest')
		level.addItemToSpawn(ITEM_IDS.crystalKey, 1, 'special-room:crystal-choice-crystal-key', level.depth)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:crystal-choice-iron-key', level.depth)
	}
}

export class CrystalVaultRoom extends SpecialRoom {
	override minWidth(): number { return 7 }
	override maxWidth(): number { return 7 }
	override minHeight(): number { return 7 }
	override maxHeight(): number { return 7 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, 5, 5, Terrain.EMPTY_SP)
		fillCells(level, this.left + 2, this.top + 2, 3, 3, Terrain.EMPTY)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.LOCKED)
		const random = currentGenerationRandom()
		const center = this.center()
		const centerCell = level.pointToCell(center)
		const doorCell = level.pointToCell(entrance)
		const prizes = (['WAND', 'RING', 'ARTIFACT'] as const).slice()
		random.shuffle(prizes)
		const firstPrize = randomMobLootUsingDefaults(random, prizes[0]!, level.depth).contentId
		const secondPrize = randomMobLootUsingDefaults(random, prizes[1]!, level.depth).contentId
		const offsets = [-level.width - 1, -level.width, -level.width + 1, -1, 1, level.width - 1, level.width, level.width + 1]
		let first = -1, second = -1
		for (let attempt = 0; attempt < 100; attempt++) {
			const index = random.Int(8)
			first = centerCell + offsets[index]!
			second = centerCell + offsets[(index + 4) % 8]!
			if (level.distance(first, doorCell) > 1 && level.distance(second, doorCell) > 1) break
		}
		level.drop(firstPrize, first, 1, 'special-room:crystal-vault', 'crystal-chest')
		let altChance = Math.fround(Math.fround(1 / 10) * ratSkullExoticChanceMultiplier(level.trinketLevel('rat-skull')))
		if (altChance > 0.1) altChance = Math.fround((altChance + 0.1) / 2)
		altChance = Math.fround(altChance * mimicToothMimicChanceMultiplier(level.trinketLevel('mimic-tooth')))
		if (random.Float() < altChance) {
			level.addMob('mob:crystal-mimic' as ContentId, second, 'special-room:crystal-vault-mimic', undefined, {
				mimicItem: { typeId: secondPrize, quantity: 1 },
			})
		} else {
			level.drop(secondPrize, second, 1, 'special-room:crystal-vault', 'crystal-chest')
		}
		level.map[first] = Terrain.PEDESTAL
		level.map[second] = Terrain.PEDESTAL
		level.addItemToSpawn(ITEM_IDS.crystalKey, 1, 'special-room:crystal-vault-key', level.depth)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:crystal-vault-iron', level.depth)
	}
}

export class PitRoom extends SpecialRoom {
	override minWidth(): number { return 6 }
	override maxWidth(): number { return 9 }
	override minHeight(): number { return 6 }
	override maxHeight(): number { return 9 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.CRYSTAL)
		const random = currentGenerationRandom()
		let well: Point
		if (entrance.x === this.left) well = new Point(this.right - 1, random.Int(2) === 0 ? this.top + 1 : this.bottom - 1)
		else if (entrance.x === this.right) well = new Point(this.left + 1, random.Int(2) === 0 ? this.top + 1 : this.bottom - 1)
		else if (entrance.y === this.top) well = new Point(random.Int(2) === 0 ? this.left + 1 : this.right - 1, this.bottom - 1)
		else well = new Point(random.Int(2) === 0 ? this.left + 1 : this.right - 1, this.top + 1)
		level.map[level.pointToCell(well)] = Terrain.EMPTY_WELL
		const remains = level.pointToCell(this.center())
		let mainType: ContentId
		const mainRoll = random.Int(3)
		if (mainRoll === 0) mainType = randomMobLootUsingDefaults(random, 'RING', level.depth).contentId
		else if (mainRoll === 1) mainType = randomMobLootUsingDefaults(random, 'ARTIFACT', level.depth).contentId
		else {
			const category = (['WEAPON', 'WEAPON', 'MISSILE', 'ARMOR', 'ARMOR'] as const)[random.Int(5)]!
			mainType = randomMobLootUsingDefaults(random, category, level.depth).contentId
		}
		level.drop(mainType, remains, 1, 'special-room:pit', 'skeleton', { haunted: true })
		const secondary = random.IntRange(1, 2)
		for (let index = 0; index < secondary; index++) {
			const roll = random.Int(4)
			if (roll === 3) {
				level.drop(GOLD_ITEM, remains, random.IntRange(10 + level.depth * 5, 30 + level.depth * 10), 'special-room:pit', 'skeleton')
			} else {
				const category = (['POTION', 'SCROLL', 'FOOD'] as const)[roll]!
				level.drop(randomMobLootUsingDefaults(random, category, level.depth).contentId, remains, 1, 'special-room:pit', 'skeleton', { haunted: true })
			}
		}
		level.drop(ITEM_IDS.crystalKey, remains, 1, 'special-room:pit-key', 'skeleton', { depth: level.depth })
	}
}

export class StatueRoom extends SpecialRoom {
	override minWidth(): number { return 7 }
	override minHeight(): number { return 7 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.LOCKED)
		level.addItemToSpawn(ITEM_IDS.ironKey, 1, 'special-room:statue-key', level.depth)
		const center = this.center()
		let cx = center.x, cy = center.y
		if (entrance.x === this.left) {
			for (let y = this.top + 1; y < this.bottom; y++) level.map[this.right - 1 + y * level.width] = Terrain.STATUE
			cx = this.right - 2
		} else if (entrance.x === this.right) {
			for (let y = this.top + 1; y < this.bottom; y++) level.map[this.left + 1 + y * level.width] = Terrain.STATUE
			cx = this.left + 2
		} else if (entrance.y === this.top) {
			for (let x = this.left + 1; x < this.right; x++) level.map[x + (this.bottom - 1) * level.width] = Terrain.STATUE
			cy = this.bottom - 2
		} else {
			for (let x = this.left + 1; x < this.right; x++) level.map[x + (this.top + 1) * level.width] = Terrain.STATUE
			cy = this.top + 2
		}
		const random = currentGenerationRandom()
		// `Statue.random()`: the ArmoredStatue alternate chance is 1/10 scaled by
		// RatSkull.exoticChanceMultiplier() at half effectiveness.
		const armored = random.Float() < ratSkullArmoredStatueChance(level.trinketLevel('rat-skull'))
		// `Statue.random()` calls createWeapon inside its own `Random.Long()` frame
		// so weapon/armor RNG cannot leak into the rest of the floor.
		const created = withStatueWeaponFrame(random, () => {
			const weapon = randomMobLootUsingDefaults(random, 'WEAPON', level.depth)
			// `Weapon.random()` is still called by createWeapon before the forced
			// enchant; consume its level/effect/affix stream but drop the result.
			rollEquipmentRandom(weapon.upstreamClass, random)
			const enchant = randomWeaponEnchantment({ random, emit: () => {} } as never, true)
			const armor = armored ? createStatueArmor(random, level.depth) : undefined
			return { weapon, enchant, armor }
		})
		level.addMob(armored ? 'mob:armored-statue' : 'mob:statue', cx + cy * level.width, 'special-room:statue', undefined, {
			statueWeapon: {
				typeId: created.weapon.contentId,
				level: 0,
				...(created.enchant ? { enchantment: created.enchant } : {}),
			},
			...(created.armor ? { statueArmor: created.armor } : {}),
		})
	}
}

export class WeakFloorRoom extends SpecialRoom {
	override minWidth(): number { return 6 }
	override maxWidth(): number { return 9 }
	override minHeight(): number { return 6 }
	override maxHeight(): number { return 9 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.CHASM)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.REGULAR)
		const random = currentGenerationRandom()
		let well: Point
		if (entrance.x === this.left) {
			for (let y = this.top + 1; y < this.bottom; y++) {
				const length = random.IntRange(1, this.width() - 4)
				for (let x = this.left + 1; x <= this.left + length; x++) level.map[x + y * level.width] = Terrain.EMPTY_SP
			}
			well = new Point(this.right - 1, random.Int(2) === 0 ? this.top + 2 : this.bottom - 1)
		} else if (entrance.x === this.right) {
			for (let y = this.top + 1; y < this.bottom; y++) {
				const length = random.IntRange(1, this.width() - 4)
				for (let x = this.right - length; x < this.right; x++) level.map[x + y * level.width] = Terrain.EMPTY_SP
			}
			well = new Point(this.left + 1, random.Int(2) === 0 ? this.top + 2 : this.bottom - 1)
		} else if (entrance.y === this.top) {
			for (let x = this.left + 1; x < this.right; x++) {
				const length = random.IntRange(1, this.height() - 4)
				for (let y = this.top + 1; y <= this.top + length; y++) level.map[x + y * level.width] = Terrain.EMPTY_SP
			}
			well = new Point(random.Int(2) === 0 ? this.left + 1 : this.right - 1, this.bottom - 1)
		} else {
			for (let x = this.left + 1; x < this.right; x++) {
				const length = random.IntRange(1, this.height() - 4)
				for (let y = this.bottom - length; y < this.bottom; y++) level.map[x + y * level.width] = Terrain.EMPTY_SP
			}
			well = new Point(random.Int(2) === 0 ? this.left + 1 : this.right - 1, this.top + 2)
		}
		const wellCell = level.pointToCell(well)
		level.map[wellCell] = Terrain.CHASM
		level.customTiles.push({ kind: 'weak-floor', left: well.x, top: well.y, width: 1, height: 1 })
	}
}

export class MagicalFireRoom extends SpecialRoom {
	override minWidth(): number { return 7 }
	override minHeight(): number { return 7 }

	paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.REGULAR)
		const center = this.center()
		const fireCells: number[] = []
		let behindLeft = this.left + 1, behindRight = this.right - 1
		let behindTop = this.top + 1, behindBottom = this.bottom - 1
		if (entrance.x === this.left || entrance.x === this.right) {
			const fireX = center.x
			for (let y = this.top + 1; y < this.bottom; y++) {
				const cell = fireX + y * level.width
				level.map[cell] = Terrain.EMPTY_SP
				fireCells.push(cell)
			}
			if (entrance.x === this.left) behindLeft = fireX + 1
			else behindRight = fireX - 1
		} else {
			const fireY = center.y
			for (let x = this.left + 1; x < this.right; x++) {
				const cell = x + fireY * level.width
				level.map[cell] = Terrain.EMPTY_SP
				fireCells.push(cell)
			}
			if (entrance.y === this.top) behindTop = fireY + 1
			else behindBottom = fireY - 1
		}
		for (let y = behindTop; y <= behindBottom; y++) {
			for (let x = behindLeft; x <= behindRight; x++) {
				if (level.map[x + y * level.width] === Terrain.EMPTY) level.map[x + y * level.width] = Terrain.EMPTY_SP
			}
		}
		if (fireCells.length > 0) level.addHazard('fire', fireCells, fireCells.map(() => 9999), 9999)

		const random = currentGenerationRandom()
		const fire = new Set(fireCells)
		const count = random.IntRange(3, 4)
		for (let index = 0; index < count; index++) {
			const cell = randomRoomCell(this, level, candidate =>
				level.map[candidate] === Terrain.EMPTY_SP && !fire.has(candidate) && !level.itemCells.has(candidate) && level.findMob(candidate) === undefined)
			if (cell < 0) continue
			let prize: RoomPrize
			if (random.Int(3) !== 0) {
				prize = randomUncursedPrize(random, level.depth, random.Int(2) === 0 ? 'weapon' : 'armor')
			} else {
				const deck = random.Int(2) === 0 ? POTION_PRIZE_DECK : SCROLL_PRIZE_DECK
				prize = { typeId: weightedPick(random, deck), level: 0, cursed: false }
			}
			level.drop(prize.typeId, cell, 1, 'special-room:magical-fire', undefined, prizeDropOptions(prize))
		}
		level.addItemToSpawn(ITEM_IDS.potionOfFrost, 1, 'special-room:magical-fire-frost')
	}
}

export class TrapsRoom extends SpecialRoom {
	override minWidth(): number { return 6 }
	override maxWidth(): number { return 8 }
	override minHeight(): number { return 6 }
	override maxHeight(): number { return 8 }

	paint(level: LevelContext): void {
		const random = currentGenerationRandom()
		const tables: readonly (readonly [ContentId, string])[][] = [
			[['trap:gripping', 'levels/traps/GrippingTrap.java'], ['trap:teleportation', 'levels/traps/TeleportationTrap.java'], ['trap:flock', 'levels/traps/FlockTrap.java']],
			[['trap:poison-dart', 'levels/traps/PoisonDartTrap.java'], ['trap:gripping', 'levels/traps/GrippingTrap.java'], ['trap:explosive', 'levels/traps/ExplosiveTrap.java']],
			[['trap:poison-dart', 'levels/traps/PoisonDartTrap.java'], ['trap:flashing', 'levels/traps/FlashingTrap.java'], ['trap:explosive', 'levels/traps/ExplosiveTrap.java']],
			[['trap:warping', 'levels/traps/WarpingTrap.java'], ['trap:flashing', 'levels/traps/FlashingTrap.java'], ['trap:disintegration', 'levels/traps/DisintegrationTrap.java']],
			[['trap:grim', 'levels/traps/GrimTrap.java']],
		]
		const chosen = random.Int(4) === 0 ? null : random.element(tables[Math.min(4, Math.trunc(level.depth / 5))]!)
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, chosen ? Terrain.TRAP : Terrain.CHASM)

		const entrance = this.entrance()
		if (!entrance) return
		entrance.setType(DOOR_TYPES.REGULAR)
		const lastRow = chosen ? Terrain.EMPTY : Terrain.CHASM
		let x = -1
		let y = -1
		if (entrance.x === this.left) {
			x = this.right - 1
			y = this.top + Math.trunc(this.height() / 2)
			fillCells(level, x, this.top + 1, 1, this.height() - 2, lastRow)
		} else if (entrance.x === this.right) {
			x = this.left + 1
			y = this.top + Math.trunc(this.height() / 2)
			fillCells(level, x, this.top + 1, 1, this.height() - 2, lastRow)
		} else if (entrance.y === this.top) {
			x = this.left + Math.trunc(this.width() / 2)
			y = this.bottom - 1
			fillCells(level, this.left + 1, y, this.width() - 2, 1, lastRow)
		} else if (entrance.y === this.bottom) {
			x = this.left + Math.trunc(this.width() / 2)
			y = this.top + 1
			fillCells(level, this.left + 1, y, this.width() - 2, 1, lastRow)
		}

		if (chosen) {
			for (let py = this.top + 1; py < this.bottom; py++) {
				for (let px = this.left + 1; px < this.right; px++) {
					const cell = px + py * level.width
					if (level.map[cell] !== Terrain.TRAP) continue
					level.setTrap({ typeId: chosen[0], cell, visible: true, active: true, avoidsClosedSpaces: false, source: chosen[1] })
				}
			}
		}

		if (x < 0 || y < 0) return
		const pos = x + y * level.width
		const prize = this.prize(level, random)
		if (random.Int(3) === 0) {
			if (lastRow === Terrain.CHASM) level.map[pos] = Terrain.EMPTY
		} else {
			level.map[pos] = Terrain.PEDESTAL
		}
		level.drop(prize.typeId, pos, 1, 'special-room:traps', 'chest', prizeDropOptions(prize))
		level.addItemToSpawn(ITEM_IDS.potionOfLevitation, 1, 'special-room:traps-levitation')
	}

	/** TrapsRoom.prize: one floor set higher, never cursed, 1/3 extra upgrade. */
	private prize(level: LevelContext, random: GenerationRandom): RoomPrize {
		const floorSet = Math.trunc(level.depth / 5) + 1
		let typeId: ItemContentId
		if (random.Int(2) === 0) {
			typeId = pickByTier(random, MELEE_WEAPONS_BY_TIER, floorSet)
		} else {
			typeId = pickByTier(random, ARMOR_BY_TIER.map(armor => [[armor, 1] as WeightedItem]), floorSet)
		}
		const roll = rollItemRandom(random, typeId)
		let levelValue = roll.level
		if (random.Int(3) === 0) levelValue++
		return {
			typeId,
			level: levelValue,
			cursed: false,
			cursedKnown: true,
			...prizeAffixFields(roll, !roll.cursed),
		}
	}
}

/**
 * `DemonSpawnerRoom`: a 5x5..10x10 walled chamber whose only contents are its
 * centre DemonSpawner and a force-unlocked entrance door. The Halls level adds
 * it directly after `super.initRooms()` (`HallsLevel.java`), so it is not part
 * of the run-scoped `SpecialRoom.runSpecials` queue and consumes no queue RNG.
 * Upstream paints a `CustomFloor` overlay for the room floor; that is a visual
 * only and not part of this generation slice.
 */
export class DemonSpawnerRoom extends SpecialRoom {
	override paint(level: LevelContext): void {
		fillRect(level, this, Terrain.WALL)
		fillCells(level, this.left + 1, this.top + 1, this.width() - 2, this.height() - 2, Terrain.EMPTY)
		this.entrance()?.setType(DOOR_TYPES.UNLOCKED)
		const c = this.center()
		level.addMob(MOB_IDS.demonSpawner, c.x + c.y * level.width, 'levels/rooms/special/DemonSpawnerRoom.java')
	}

	/** `DemonSpawnerRoom.connect`: never connect to the exit room. */
	override connect(room: Room): boolean {
		if (room.isExit()) return false
		return super.connect(room)
	}

	override canPlaceTrap(_p: Point): boolean {
		return false
	}

	override canPlaceWater(_p: Point): boolean {
		return false
	}

	override canPlaceGrass(_p: Point): boolean {
		return false
	}
}

export type PortedSpecialRoom = CryptRoom | LibraryRoom | TreasuryRoom | PoolRoom | StorageRoom | LaboratoryRoom | ArmoryRoom | TrapsRoom | MagicalFireRoom | ToxicGasRoom | WeakFloorRoom | StatueRoom | PitRoom | CrystalVaultRoom | CrystalChoiceRoom | CrystalPathRoom | MagicWellRoom | SentryRoom | RunestoneRoom | GardenRoom | DemonSpawnerRoom | SacrificeRoom
export type PortedSpecialRoomKind = 'crypt' | 'library' | 'treasury' | 'pool' | 'storage' | 'laboratory' | 'armory' | 'traps' | 'magical-fire' | 'toxic-gas' | 'weak-floor' | 'statue' | 'pit' | 'crystal-vault' | 'crystal-choice' | 'crystal-path' | 'magic-well' | 'sentry' | 'runestone' | 'garden' | 'demon-spawner' | 'sacrifice'

/** Upstream `SpecialRoom.runSpecials`, restricted to the ported room types. */
export const PORTED_SPECIAL_ROOM_KINDS: readonly PortedSpecialRoomKind[] = Object.freeze([
	'crypt',
	'library',
	'treasury',
	'pool',
	'storage',
	'laboratory',
	'armory',
	'traps',
	'magical-fire',
	'toxic-gas',
	'weak-floor',
	'statue',
	'pit',
	'crystal-vault',
	'crystal-choice',
	'crystal-path',
	'magic-well',
	'sentry',
	'runestone',
	'garden',
	'sacrifice',
])

/**
 * `SpecialRoom.initForRun()`: `Random.shuffle(runSpecials)`. The upstream queue
 * interleaves EQUIP_SPECIALS and CONSUMABLE_SPECIALS; because this port only
 * registers the ported special rooms, the queue contains exactly those types.
 * The mechanism (shuffle once per run, then 6/3/1 selection with rotation) is
 * upstream; the content set is the ported subset.
 */
export function initializeSpecialRoomQueue(random: GenerationRandom): PortedSpecialRoomKind[] {
	const queue = [...PORTED_SPECIAL_ROOM_KINDS]
	random.shuffle(queue)
	return queue
}

/**
 * Upstream `SpecialRoom.createRoom()`: 60% front of the queue, 30% next, 10% the
 * one after that, then `useType()` removes the chosen type from the floor queue
 * and rotates it to the back of the run queue.
 */
export function chooseSpecialRoomKind(
	random: GenerationRandom,
	queue: readonly PortedSpecialRoomKind[],
): { kind: PortedSpecialRoomKind; nextQueue: PortedSpecialRoomKind[] } {
	if (queue.length === 0) throw new Error('special room queue is empty')
	const floorQueue = [...queue]
	let index = random.chances([6, 3, 1])
	while (index >= floorQueue.length) index--
	const kind = floorQueue[index]!
	const nextQueue = floorQueue.filter(entry => entry !== kind)
	nextQueue.push(kind)
	return { kind, nextQueue }
}

export function createSpecialRoom(kind: PortedSpecialRoomKind): PortedSpecialRoom {
	switch (kind) {
		case 'crypt': return new CryptRoom()
		case 'library': return new LibraryRoom()
		case 'treasury': return new TreasuryRoom()
		case 'pool': return new PoolRoom()
		case 'storage': return new StorageRoom()
		case 'laboratory': return new LaboratoryRoom()
		case 'armory': return new ArmoryRoom()
		case 'traps': return new TrapsRoom()
		case 'magical-fire': return new MagicalFireRoom()
		case 'toxic-gas': return new ToxicGasRoom()
		case 'weak-floor': return new WeakFloorRoom()
		case 'statue': return new StatueRoom()
		case 'pit': return new PitRoom()
		case 'crystal-vault': return new CrystalVaultRoom()
		case 'crystal-choice': return new CrystalChoiceRoom()
		case 'crystal-path': return new CrystalPathRoom()
		case 'magic-well': return new MagicWellRoom()
		case 'sentry': return new SentryRoom()
		case 'runestone': return new RunestoneRoom()
		case 'garden': return new GardenRoom()
		case 'sacrifice': return new SacrificeRoom()
		// HallsLevel appends this room directly; it is never in the queue.
		case 'demon-spawner': throw new Error('DemonSpawnerRoom is not part of the special-room queue')
	}
}

export function specialRoomKind(room: SpecialRoom): PortedSpecialRoomKind {
	if (room instanceof CryptRoom) return 'crypt'
	if (room instanceof LibraryRoom) return 'library'
	if (room instanceof TreasuryRoom) return 'treasury'
	if (room instanceof PoolRoom) return 'pool'
	if (room instanceof StorageRoom) return 'storage'
	if (room instanceof LaboratoryRoom) return 'laboratory'
	if (room instanceof ArmoryRoom) return 'armory'
	if (room instanceof TrapsRoom) return 'traps'
	if (room instanceof MagicalFireRoom) return 'magical-fire'
	if (room instanceof ToxicGasRoom) return 'toxic-gas'
	if (room instanceof WeakFloorRoom) return 'weak-floor'
	if (room instanceof StatueRoom) return 'statue'
	if (room instanceof PitRoom) return 'pit'
	if (room instanceof CrystalVaultRoom) return 'crystal-vault'
	if (room instanceof CrystalChoiceRoom) return 'crystal-choice'
	if (room instanceof CrystalPathRoom) return 'crystal-path'
	if (room instanceof MagicWellRoom) return 'magic-well'
	if (room instanceof SentryRoom) return 'sentry'
	if (room instanceof RunestoneRoom) return 'runestone'
	if (room instanceof GardenRoom) return 'garden'
	if (room instanceof SacrificeRoom) return 'sacrifice'
	if (room instanceof DemonSpawnerRoom) return 'demon-spawner'
	throw new Error('unknown ported special room')
}

export function isPortedSpecialRoom(room: Room): room is PortedSpecialRoom {
	return room instanceof CryptRoom || room instanceof LibraryRoom || room instanceof TreasuryRoom || room instanceof PoolRoom || room instanceof StorageRoom || room instanceof LaboratoryRoom || room instanceof ArmoryRoom || room instanceof TrapsRoom || room instanceof MagicalFireRoom || room instanceof ToxicGasRoom || room instanceof WeakFloorRoom || room instanceof StatueRoom || room instanceof PitRoom || room instanceof CrystalVaultRoom || room instanceof CrystalChoiceRoom || room instanceof CrystalPathRoom || room instanceof MagicWellRoom || room instanceof SentryRoom || room instanceof RunestoneRoom || room instanceof GardenRoom || room instanceof DemonSpawnerRoom || room instanceof SacrificeRoom
}

export function isShopRoom(room: Room): room is ShopRoom {
	return room instanceof ShopRoom
}

/** Select multiple floor-local special rooms; only the chosen kinds rotate to the run queue. */
export function chooseSpecialRoomKinds(
	random: GenerationRandom,
	queue: readonly PortedSpecialRoomKind[],
	count: number,
): { kinds: PortedSpecialRoomKind[]; nextQueue: PortedSpecialRoomKind[] } {
	const floorQueue = [...queue]
	const kinds: PortedSpecialRoomKind[] = []
	for (let index = 0; index < count && floorQueue.length > 0; index++) {
		let pick = random.chances([6, 3, 1])
		while (pick >= floorQueue.length) pick--
		const kind = floorQueue[pick]!
		kinds.push(kind)
		floorQueue.splice(pick, 1)
	}
	const chosen = new Set(kinds)
	return { kinds, nextQueue: [...queue.filter(kind => !chosen.has(kind)), ...kinds] }
}
