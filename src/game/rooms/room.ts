/*
 * Shattered Dungeon Web — level/room model used by the Sewer generators.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/Room.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/standard/StandardRoom.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/connection/ConnectionRoom.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/special/SpecialRoom.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/features/LevelTransition.java
 *   SPD-classes/src/main/java/com/watabou/utils/Graph.java
 * at the pinned upstream commit.
 *
 *
 * their right/bottom sides exactly like upstream. Rendering-only code is not
 * ported; terrain, connection, and painting semantics are.
 */

import type { Cell, ContentId, HazardState, MobAiState, MobLootCategory, MobState } from '../contracts'
import { plantTakesRoot, type ChampionType } from '../challenges'
import { PLANT_SEEDS, type PlantSeedKind } from '../plants'
import { Terrain, TerrainFlag, terrainFlags } from '../terrain'
import { Point, Rect, gate, type GenerationRandom } from './geometry'
import type { VaultMobSlot } from '../vault-mobs'
import type { VaultLootState } from '../vault-loot'
import type { GeneratedPlant } from '../generation'
import type { JournalPageRef } from '../journal-pages'
import type { JournalState } from '../journal-state'

/**
 * `Level.plant()` normalizes these terrains to GRASS before placing the plant.
 * Kept local to the painting context; generation.ts has the same list for its
 * PlantsRoom hook.
 */
const PLANT_PAINT_GRASS_TERRAIN: readonly number[] = Object.freeze([
	Terrain.HIGH_GRASS,
	Terrain.FURROWED_GRASS,
	Terrain.EMPTY,
	Terrain.EMBERS,
	Terrain.EMPTY_DECO,
])

export const DOOR_TYPES = Object.freeze({
	EMPTY: 0,
	TUNNEL: 1,
	WATER: 2,
	REGULAR: 3,
	UNLOCKED: 4,
	HIDDEN: 5,
	BARRICADE: 6,
	LOCKED: 7,
	CRYSTAL: 8,
	WALL: 9,
} as const)

export type DoorType = (typeof DOOR_TYPES)[keyof typeof DOOR_TYPES]

export class Door extends Point {
	type: DoorType = DOOR_TYPES.EMPTY
	private typeLocked = false

	constructor()
	constructor(p: Point)
	constructor(x: number, y: number)
	constructor(first?: Point | number, second?: number) {
		if (typeof first === 'object' && first !== null) {
			super(first.x, first.y)
		} else {
			super(first ?? 0, second ?? 0)
		}
	}

	lockTypeChanges(lock: boolean): void {
		this.typeLocked = lock
	}

	/** Exact upstream `Door.set`: only upgrades the type, unless locked. */
	setType(type: DoorType): void {
		if (!this.typeLocked && type > this.type) {
			this.type = type
		}
	}
}

export type LevelFeeling =
	| 'none'
	| 'chasm'
	| 'water'
	| 'grass'
	| 'dark'
	| 'large'
	| 'traps'
	| 'secrets'

export type TransitionType =
	| 'surface'
	| 'regular-entrance'
	| 'regular-exit'
	| 'branch-entrance'
	| 'branch-exit'

export interface GeneratedTransition {
	readonly type: TransitionType
	readonly cell: number
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
	readonly destDepth: number
	readonly destBranch: number
	readonly destType: TransitionType | null
}

export interface GeneratedMobSpawn {
	readonly typeId: ContentId
	readonly cell: number
	readonly source: string
	/**
	 * `ChampionEnemy.rollForChampion` outcome for this `Level.createMob` call.
	 * The roll is always consumed during generation; this field is only set
	 * when the challenge is on and the mob passed its depth gate.
	 */
	readonly champion?: { readonly type: ChampionType; readonly multiplier: number }
	/** Room-paint constructor overrides (VaultLevel rooms). */
	readonly ai?: MobAiState
	/** Room constructor override (`VaultMultipleEnemyTreasureRoom` sets maxLvl=0). */
	readonly maxLevel?: number
	readonly stealthWanderPositions?: readonly Cell[]
	readonly stealthWanderIdx?: number
	readonly vaultSentry?: {
		readonly scanDirs: readonly (readonly Cell[])[]
		readonly scanLength: number
		readonly scanWidth: number
		readonly afterScanCooldown: number
		readonly curCooldown: number
		readonly scansAfterCooldown?: number
		readonly giveWarning?: boolean
	}
	readonly vaultLaser?: {
		readonly dirs: readonly Cell[]
		readonly curCooldown: number
		readonly afterShotCooldown: number
		readonly shotsAfterCooldown?: number
		readonly giveWarning?: boolean
	}
	readonly vaultMirrorReward?: NonNullable<MobState['vaultMirrorReward']>
	readonly statueWeapon?: NonNullable<MobState['statueWeapon']>
	readonly statueArmor?: NonNullable<MobState['statueArmor']>
	readonly mimicItem?: NonNullable<MobState['mimicItem']>
	/**
	 * `SecretHoneypotRoom` places a Bee with `setPotInfo(potCell, null)`.
	 * `beePotPos` is the broken-pot cell; `beePotHolder` is -1 for no holder.
	 */
	readonly beePotPos?: number
	readonly beePotHolder?: number
	/** `Random.oneOf(WEAPON, ARMOR)` / `Random.oneOf(RING, ARTIFACT)` at construction. */
	readonly lootCategory?: MobLootCategory
}

export interface GeneratedItemSpawn {
	readonly typeId: ContentId
	readonly cell: number
	readonly quantity: number
	readonly source: string
	/** Container drawn/opened at this cell; absent means a plain heap. */
	readonly heapType?: string
	/** Key depth for `items/keys/*`; the upstream `Key.depth` field. */
	readonly depth?: number
	/** Upstream `Item.level`, e.g. a Crypt armor prize rolled by `Armor.random()`. */
	readonly level?: number
	/** Upstream `Item.cursed`. */
	readonly cursed?: boolean
	readonly identified?: boolean
	readonly levelKnown?: boolean
	readonly cursedKnown?: boolean
	readonly charges?: number
	readonly enchantment?: string
	readonly glyph?: string
	/** `Heap.setHauntedIfCursed`. */
	readonly haunted?: boolean
	/** `DocumentPage.page(page)`: guide/alchemy/region-lore page carried by this spawn. */
	readonly journalPage?: JournalPageRef
}

/** Extra item state produced by a room paint. */
export interface GeneratedItemOptions {
	readonly depth?: number
	readonly level?: number
	readonly cursed?: boolean
	readonly identified?: boolean
	readonly levelKnown?: boolean
	readonly cursedKnown?: boolean
	readonly charges?: number
	readonly enchantment?: string
	readonly glyph?: string
	readonly haunted?: boolean
	readonly journalPage?: JournalPageRef
}

/** An item scheduled by a room paint and placed later, like upstream `Level.addItemToSpawn`. */
export interface PendingItemSpawn {
	readonly typeId: ContentId
	readonly quantity: number
	readonly depth?: number
	readonly source: string
	/** Extra item state, e.g. Vault rolled level/affix. */
	readonly options?: GeneratedItemOptions
}

export interface GeneratedTrap {
	readonly typeId: ContentId
	readonly cell: number
	readonly visible: boolean
	readonly active: boolean
	readonly avoidsClosedSpaces: boolean
	/** Trap.disarmedByActivation; omitted = true. */
	readonly disarmedByActivation?: boolean
	readonly source: string
}
export interface GeneratedHazardSpawn {
	readonly kind: HazardState['kind']
	readonly cells: readonly number[]
	readonly intensity: readonly number[]
	readonly turns: number
	readonly vaultFlameCooldowns?: readonly number[]
	readonly vaultFlameAfter?: readonly number[]
	readonly vaultFlameTriggers?: readonly number[]
	/** `SacrificialFire` blob state (`bonus_spawns` + paint-time prize). */
	readonly sacrificialFire?: HazardState['sacrificialFire']
}


export interface CustomTileSpec {
	readonly kind: string
	readonly left: number
	readonly top: number
	readonly width: number
	readonly height: number
	readonly data?: Readonly<Record<string, number | string | boolean>>
}

/**
 * Mutable painting context. One instance is used for one level-generation
 * attempt; `map` is replaced by `setSize` exactly as upstream `Level.setSize`
 * replaces its array. This is deliberately not a WorldState.
 */
export class LevelContext {
	map: number[] = []
	width = 0
	height = 0
	readonly depth: number
	feeling: LevelFeeling
	readonly transitions: GeneratedTransition[] = []
	readonly mobs: GeneratedMobSpawn[] = []
	readonly items: GeneratedItemSpawn[] = []
	/** Items scheduled during paint; generation places them after mob creation. */
	readonly itemsToSpawn: PendingItemSpawn[] = []
	readonly itemCells = new Map<number, GeneratedItemSpawn[]>()
	/**
	 * `Level.plants` entries created by room paints. generation.ts merges these
	 * into the existing `plants` output after painting (same `GeneratedPlant`
	 * record the PlantsRoom hook uses; this is not a second save format).
	 */
	readonly plants: GeneratedPlant[] = []
	readonly traps: GeneratedTrap[] = []
	readonly hazards: GeneratedHazardSpawn[] = []
	readonly customTiles: CustomTileSpec[] = []
	readonly customWalls: CustomTileSpec[] = []
	readonly customTerrain: CustomTileSpec[] = []
	readonly rooms: Room[] = []
	/** Run/meta-dependent conditions that upstream reads while painting doors. */
	tutorialIntro = false
	guideSearchingFound = true
	/**
	 * Per-save `journal/Document` page state used by `EntranceRoom`'s early
	 * guide-page drops. `undefined` means a fresh save (both drops happen).
	 */
	journal?: JournalState
	/**
	 * Trinket levels upstream reads through `Dungeon.hero.belongings` while
	 * painting rooms (MimicTooth, TrapMechanism). -1 means absent.
	 */
	readonly trinketLevels: Readonly<Record<string, number>> = {}
	/** `VaultLevel.createMob/returnMob` deck (`null` outside a vault). */
	vaultMobDeck: VaultMobSlot[] | null = null
	/** `VaultLevel` equipment/consumable decks (`null` outside a vault). */
	vaultLoot: VaultLootState | null = null
	/** Hero class for vault paint-time reward generation (VaultMirror). */
	heroClass: 'warrior' | 'mage' | 'rogue' | 'huntress' | 'duelist' | 'cleric' = 'warrior'
	/** `Imp.Quest.rewardOptions`: VaultFinalRoom pedestal descriptors. */
	impRewardOptions?: readonly {
		readonly typeId: ContentId
		readonly level: number
		readonly cursed: boolean
		readonly identified: boolean
		readonly levelKnown?: boolean
		readonly charges?: number
		readonly enchantment?: string
		readonly glyph?: string
	}[]
	/** `VaultFinalRoom` runtime door positions, converted to a map component. */
	vaultFinal?: { readonly entryDoor: Cell; readonly lockedDoor: Cell; readonly bossCell: Cell }
	/** `Dungeon.challenges` for paint-time challenge checks (DARKNESS torch drops). */
	challengesMask = 0

	constructor(depth: number, feeling: LevelFeeling, trinketLevels: Readonly<Record<string, number>> = {}) {
		this.depth = depth
		this.feeling = feeling
		this.trinketLevels = trinketLevels
	}

	/** `Trinket.trinketLevel()` for paint-time hooks; -1 when absent. */
	trinketLevel(id: string): number {
		const level = this.trinketLevels[id]
		return typeof level === 'number' && Number.isInteger(level) ? level : -1
	}

	length(): number {
		return this.width * this.height
	}

	setSize(width: number, height: number): void {
		this.width = width
		this.height = height
		const size = width * height
		this.map = new Array<number>(size).fill(this.feeling === 'chasm' ? Terrain.CHASM : Terrain.WALL)
	}

	pointToCell(p: Point): number {
		return p.x + p.y * this.width
	}

	cellToPoint(cell: number): Point {
		return new Point(cell % this.width, Math.floor(cell / this.width))
	}

	distance(a: number, b: number): number {
		const ax = a % this.width
		const ay = Math.floor(a / this.width)
		const bx = b % this.width
		const by = Math.floor(b / this.width)
		return Math.max(Math.abs(ax - bx), Math.abs(ay - by))
	}

	insideMap(cell: number): boolean {
		return !(
			cell < this.width ||
			cell >= this.length() - this.width ||
			cell % this.width === 0 ||
			cell % this.width === this.width - 1
		)
	}

	tunnelTile(): number {
		return this.feeling === 'chasm' ? Terrain.EMPTY_SP : Terrain.EMPTY
	}

	findMob(cell: number): GeneratedMobSpawn | undefined {
		return this.mobs.find(mob => mob.cell === cell)
	}

	drop(
		typeId: ContentId,
		cell: number,
		quantity: number,
		source: string,
		heapType?: string,
		extra?: GeneratedItemOptions,
	): GeneratedItemSpawn {
		const item: GeneratedItemSpawn = {
			typeId, cell, quantity, source,
			...(heapType ? { heapType } : {}),
			...(extra?.depth !== undefined ? { depth: extra.depth } : {}),
			...(extra?.level !== undefined ? { level: extra.level } : {}),
			...(extra?.cursed !== undefined ? { cursed: extra.cursed } : {}),
			...(extra?.identified !== undefined ? { identified: extra.identified } : {}),
			...(extra?.levelKnown !== undefined ? { levelKnown: extra.levelKnown } : {}),
			...(extra?.cursedKnown !== undefined ? { cursedKnown: extra.cursedKnown } : {}),
			...(extra?.charges !== undefined ? { charges: extra.charges } : {}),
			...(extra?.enchantment !== undefined ? { enchantment: extra.enchantment } : {}),
			...(extra?.glyph !== undefined ? { glyph: extra.glyph } : {}),
			...(extra?.haunted !== undefined ? { haunted: extra.haunted } : {}),
			...(extra?.journalPage !== undefined ? { journalPage: extra.journalPage } : {}),
		}
		this.items.push(item)
		const existing = this.itemCells.get(cell)
		if (existing) existing.push(item)
		else this.itemCells.set(cell, [item])
		return item
	}

	/** Upstream `Level.addItemToSpawn`: the item is placed later by `createItems`. */
	addItemToSpawn(typeId: ContentId, quantity: number, source: string, depth?: number, options?: GeneratedItemOptions): PendingItemSpawn {
		const item: PendingItemSpawn = {
			typeId, quantity, source,
			...(depth !== undefined ? { depth } : {}),
			...(options !== undefined ? { options } : {}),
		}
		this.itemsToSpawn.push(item)
		return item
	}

	/**
	 * `Level.plant(seed, pos)` during level generation. A level being painted
	 * has no hero, traps or Lotus, so only the terrain normalization and the
	 * NO_HERBALISM gate remain. Terrain is normalized *before* the challenge
	 * check because upstream keeps that ordering for levelgen RNG/terrain.
	 * `PLANT_SEEDS[seed].plant` is the `seed.couch()` plant class.
	 */
	plant(seed: PlantSeedKind, cell: number): void {
		if (cell < 0 || cell >= this.map.length) return
		if (PLANT_PAINT_GRASS_TERRAIN.includes(this.map[cell]!)) this.map[cell] = Terrain.GRASS
		if (!plantTakesRoot(this.challengesMask)) return
		this.plants.push({ kind: PLANT_SEEDS[seed].plant, pos: cell })
	}

	setTrap(trap: GeneratedTrap): void {
		const index = this.traps.findIndex(existing => existing.cell === trap.cell)
		if (index >= 0) this.traps.splice(index, 1)
		this.traps.push(trap)
	}

	addHazard(
		kind: HazardState['kind'],
		cells: readonly number[],
		intensity: readonly number[],
		turns: number,
		sacrificialFire?: HazardState['sacrificialFire'],
	): void {
		this.hazards.push({
			kind, cells: [...cells], intensity: [...intensity], turns,
			...(sacrificialFire ? { sacrificialFire } : {}),
		})
	}

	/** `VaultLevel.VaultFlameTrap.setupTrap`: one vent cell with its own timers. */
	addVaultFlameTrap(cell: number, initialCooldown: number, afterTriggerCooldown: number, triggers: number): void {
		const existing = this.hazards.find(hazard => hazard.kind === 'vault-flame')
		if (existing) {
			(existing.cells as number[]).push(cell)
			;(existing.intensity as number[]).push(0)
			;(existing.vaultFlameCooldowns as number[]).push(initialCooldown)
			;(existing.vaultFlameAfter as number[]).push(afterTriggerCooldown)
			;(existing.vaultFlameTriggers as number[]).push(triggers)
			return
		}
		this.hazards.push({
			kind: 'vault-flame', cells: [cell], intensity: [0], turns: Number.MAX_SAFE_INTEGER,
			vaultFlameCooldowns: [initialCooldown], vaultFlameAfter: [afterTriggerCooldown], vaultFlameTriggers: [triggers],
		})
	}

	addMob(
		typeId: ContentId,
		cell: number,
		source: string,
		champion?: GeneratedMobSpawn['champion'],
		options?: Pick<GeneratedMobSpawn, 'ai' | 'maxLevel' | 'stealthWanderPositions' | 'stealthWanderIdx' | 'vaultSentry' | 'vaultLaser' | 'vaultMirrorReward' | 'statueWeapon' | 'statueArmor' | 'mimicItem' | 'beePotPos' | 'beePotHolder' | 'lootCategory'>,
	): GeneratedMobSpawn {
		const mob: GeneratedMobSpawn = {
			typeId, cell, source,
			...(champion ? { champion } : {}),
			...(options?.ai ? { ai: options.ai } : {}),
			...(options?.maxLevel !== undefined ? { maxLevel: options.maxLevel } : {}),
			...(options?.stealthWanderPositions ? { stealthWanderPositions: [...options.stealthWanderPositions] } : {}),
			...(options?.stealthWanderIdx !== undefined ? { stealthWanderIdx: options.stealthWanderIdx } : {}),
			...(options?.vaultSentry ? { vaultSentry: options.vaultSentry } : {}),
			...(options?.vaultLaser ? { vaultLaser: options.vaultLaser } : {}),
			...(options?.vaultMirrorReward ? { vaultMirrorReward: options.vaultMirrorReward } : {}),
			...(options?.statueWeapon ? { statueWeapon: options.statueWeapon } : {}),
			...(options?.statueArmor ? { statueArmor: options.statueArmor } : {}),
			...(options?.mimicItem ? { mimicItem: options.mimicItem } : {}),
			...(options?.beePotPos !== undefined ? { beePotPos: options.beePotPos } : {}),
			...(options?.beePotHolder !== undefined ? { beePotHolder: options.beePotHolder } : {}),
			...(options?.lootCategory ? { lootCategory: options.lootCategory } : {}),
		}
		this.mobs.push(mob)
		return mob
	}

	addTransition(cell: number, type: TransitionType): GeneratedTransition {
		const p = this.cellToPoint(cell)
		let destDepth: number
		let destType: TransitionType | null
		switch (type) {
			case 'regular-entrance':
				destDepth = this.depth - 1
				destType = 'regular-exit'
				break
			case 'regular-exit':
				destDepth = this.depth + 1
				destType = 'regular-entrance'
				break
			case 'surface':
				destDepth = 0
				destType = null
				break
			case 'branch-entrance':
				destDepth = this.depth
				destType = 'branch-exit'
				break
			case 'branch-exit':
				destDepth = this.depth
				destType = 'branch-entrance'
				break
		}
		const transition: GeneratedTransition = {
			type,
			cell,
			left: p.x,
			top: p.y,
			right: p.x,
			bottom: p.y,
			destDepth,
			destBranch: 0,
			destType,
		}
		this.transitions.push(transition)
		return transition
	}

	entrance(): number {
		for (const transition of this.transitions) {
			if (
				transition.type === 'regular-entrance' ||
				transition.type === 'branch-entrance' ||
				transition.type === 'surface'
			) {
				return transition.cell
			}
		}
		return 0
	}

	exit(): number {
		for (const transition of this.transitions) {
			if (transition.type === 'regular-exit') return transition.cell
		}
		return 0
	}
}

/**
 * Java uses a process-global `Random` stack during level generation. The Web
 * port keeps that shape explicit: generation scopes install one RNG, and all
 * room constructors/size rolls/paint calls draw from it. This is not a public
 * API and never reads wall-clock entropy.
 */
let activeGenerationRandom: GenerationRandom | null = null

export function withGenerationRandom<T>(random: GenerationRandom, action: () => T): T {
	if (activeGenerationRandom) throw new Error('nested generation RNG scopes are not supported')
	activeGenerationRandom = random
	try {
		return action()
	} finally {
		activeGenerationRandom = null
	}
}

export function currentGenerationRandom(): GenerationRandom {
	if (!activeGenerationRandom) throw new Error('no active generation RNG scope')
	return activeGenerationRandom
}

export abstract class Room extends Rect {
	neigbours: Room[] = []
	connected = new Map<Room, Door | null>()
	distance = 0
	price = 1

	constructor()
	constructor(other: Rect)
	constructor(other?: Rect) {
		super(other ?? new Rect())
	}

	// **** Spatial logic ****

	minWidth(): number {
		return -1
	}

	maxWidth(): number {
		return -1
	}

	minHeight(): number {
		return -1
	}

	maxHeight(): number {
		return -1
	}

	setSize(): boolean {
		return this.setSizeRange(this.minWidth(), this.maxWidth(), this.minHeight(), this.maxHeight())
	}

	forceSize(w: number, h: number): boolean {
		return this.setSizeRange(w, w, h, h)
	}

	setSizeWithLimit(w: number, h: number): boolean {
		if (w < this.minWidth() || h < this.minHeight()) {
			return false
		}
		this.setSize()
		if (this.width() > w || this.height() > h) {
			this.resize(Math.min(this.width(), w) - 1, Math.min(this.height(), h) - 1)
		}
		return true
	}

	protected setSizeRange(minW: number, maxW: number, minH: number, maxH: number): boolean {
		if (
			minW < this.minWidth() ||
			maxW > this.maxWidth() ||
			minH < this.minHeight() ||
			maxH > this.maxHeight() ||
			minW > maxW ||
			minH > maxH
		) {
			return false
		}
		this.resize(
			this.randomNormalIntRange(minW, maxW) - 1,
			this.randomNormalIntRange(minH, maxH) - 1,
		)
		return true
	}

	/** Upstream calls the static `Random.NormalIntRange`. */
	protected requireRandom(): GenerationRandom {
		return currentGenerationRandom()
	}

	private randomNormalIntRange(min: number, max: number): number {
		return this.requireRandom().NormalIntRange(min, max)
	}

	/** Room rectangles are inclusive to their right and bottom sides. */
	override width(): number {
		return super.width() + 1
	}

	override height(): number {
		return super.height() + 1
	}

	pointInside(from: Point, n: number): Point {
		const step = new Point(from)
		if (from.x === this.left) {
			step.offset(+n, 0)
		} else if (from.x === this.right) {
			step.offset(-n, 0)
		} else if (from.y === this.top) {
			step.offset(0, +n)
		} else if (from.y === this.bottom) {
			step.offset(0, -n)
		}
		return step
	}

	random(): Point
	random(m: number): Point
	random(m = 1): Point {
		const random = this.requireRandom()
		return new Point(
			random.IntRange(this.left + m, this.right - m),
			random.IntRange(this.top + m, this.bottom - m),
		)
	}

	/** A point is only considered inside if it is within the 1 tile perimeter. */
	override inside(p: Point): boolean {
		return p.x > this.left && p.y > this.top && p.x < this.right && p.y < this.bottom
	}

	override center(_random?: GenerationRandom): Point {
		const random = this.requireRandom()
		return new Point(
			Math.trunc((this.left + this.right) / 2) + ((this.right - this.left) % 2 === 1 ? random.Int(2) : 0),
			Math.trunc((this.top + this.bottom) / 2) + ((this.bottom - this.top) % 2 === 1 ? random.Int(2) : 0),
		)
	}

	// **** Connection logic ****

	static readonly ALL = 0
	static readonly LEFT = 1
	static readonly TOP = 2
	static readonly RIGHT = 3
	static readonly BOTTOM = 4

	minConnections(direction: number): number {
		return direction === Room.ALL ? 1 : 0
	}

	curConnections(direction: number): number {
		if (direction === Room.ALL) return this.connected.size
		let total = 0
		for (const room of this.connected.keys()) {
			const i = this.intersect(room)
			if (direction === Room.LEFT && i.width() === 0 && i.left === this.left) total++
			else if (direction === Room.TOP && i.height() === 0 && i.top === this.top) total++
			else if (direction === Room.RIGHT && i.width() === 0 && i.right === this.right) total++
			else if (direction === Room.BOTTOM && i.height() === 0 && i.bottom === this.bottom) total++
		}
		return total
	}

	remConnections(direction: number): number {
		if (this.curConnections(Room.ALL) >= this.maxConnections(Room.ALL)) return 0
		return this.maxConnections(direction) - this.curConnections(direction)
	}

	maxConnections(direction: number): number {
		return direction === Room.ALL ? 16 : 4
	}

	canConnectPoint(p: Point): boolean {
		return (p.x === this.left || p.x === this.right) !== (p.y === this.top || p.y === this.bottom)
	}

	canConnectDirection(direction: number): boolean {
		return this.remConnections(direction) > 0
	}

	canConnect(room: Room): boolean {
		if ((this.isExit() && room.isEntrance()) || (this.isEntrance() && room.isExit())) {
			return false
		}

		const i = this.intersect(room)
		let foundPoint = false
		for (const p of i.getPoints()) {
			if (this.canConnectPoint(p) && room.canConnectPoint(p)) {
				foundPoint = true
				break
			}
		}
		if (!foundPoint) return false

		if (i.width() === 0 && i.left === this.left) {
			return this.canConnectDirection(Room.LEFT) && room.canConnectDirection(Room.RIGHT)
		} else if (i.height() === 0 && i.top === this.top) {
			return this.canConnectDirection(Room.TOP) && room.canConnectDirection(Room.BOTTOM)
		} else if (i.width() === 0 && i.right === this.right) {
			return this.canConnectDirection(Room.RIGHT) && room.canConnectDirection(Room.LEFT)
		} else if (i.height() === 0 && i.bottom === this.bottom) {
			return this.canConnectDirection(Room.BOTTOM) && room.canConnectDirection(Room.TOP)
		}
		return false
	}

	canMerge(_level: LevelContext, _other: Room, _p: Point, _mergeTerrain: number): boolean {
		return false
	}

	merge(level: LevelContext, _other: Room, mergeRect: Rect, mergeTerrain: number): void {
		fillRect(level, mergeRect, mergeTerrain)
	}

	addNeigbour(other: Room): boolean {
		if (this.neigbours.includes(other)) return true
		const i = this.intersect(other)
		if ((i.width() === 0 && i.height() >= 2) || (i.height() === 0 && i.width() >= 2)) {
			this.neigbours.push(other)
			other.neigbours.push(this)
			return true
		}
		return false
	}

	connect(room: Room): boolean {
		if (
			(this.neigbours.includes(room) || this.addNeigbour(room)) &&
			!this.connected.has(room) &&
			this.canConnect(room)
		) {
			this.connected.set(room, null)
			room.connected.set(this, null)
			return true
		}
		return false
	}

	clearConnections(): void {
		for (const room of this.neigbours) {
			const index = room.neigbours.indexOf(this)
			if (index >= 0) room.neigbours.splice(index, 1)
		}
		this.neigbours.length = 0
		for (const room of this.connected.keys()) {
			room.connected.delete(this)
		}
		this.connected.clear()
	}

	isEntrance(): boolean {
		return false
	}

	isExit(): boolean {
		return false
	}

	// **** Painter logic ****

	abstract paint(level: LevelContext): void

	canPlaceWater(_p: Point): boolean {
		return true
	}

	waterPlaceablePoints(): Point[] {
		return this.placeablePoints(p => this.canPlaceWater(p))
	}

	canPlaceGrass(_p: Point): boolean {
		return true
	}

	grassPlaceablePoints(): Point[] {
		return this.placeablePoints(p => this.canPlaceGrass(p))
	}

	canPlaceTrap(_p: Point): boolean {
		return true
	}

	trapPlaceablePoints(): Point[] {
		return this.placeablePoints(p => this.canPlaceTrap(p))
	}

	canPlaceItem(p: Point, _level: LevelContext): boolean {
		return this.inside(p)
	}

	canPlaceCharacter(p: Point, _level: LevelContext): boolean {
		return this.inside(p)
	}

	placeablePoints(predicate: (p: Point) => boolean): Point[] {
		const points: Point[] = []
		for (let i = this.left; i <= this.right; i++) {
			for (let j = this.top; j <= this.bottom; j++) {
				const p = new Point(i, j)
				if (predicate(p)) points.push(p)
			}
		}
		return points
	}

	edges(): Room[] {
		const edges: Room[] = []
		for (const [room, door] of this.connected) {
			if (!door) continue
			if (
				door.type === DOOR_TYPES.EMPTY ||
				door.type === DOOR_TYPES.TUNNEL ||
				door.type === DOOR_TYPES.UNLOCKED ||
				door.type === DOOR_TYPES.REGULAR
			) {
				edges.push(room)
			}
		}
		return edges
	}
}

export enum SizeCategory {
	NORMAL = 'normal',
	LARGE = 'large',
	GIANT = 'giant',
}

export const SIZE_CATEGORY_DATA: Readonly<
	Record<SizeCategory, { readonly minDim: number; readonly maxDim: number; readonly roomValue: number }>
> = Object.freeze({
	[SizeCategory.NORMAL]: { minDim: 4, maxDim: 10, roomValue: 1 },
	[SizeCategory.LARGE]: { minDim: 10, maxDim: 14, roomValue: 2 },
	[SizeCategory.GIANT]: { minDim: 14, maxDim: 18, roomValue: 3 },
})

export abstract class StandardRoom extends Room {
	sizeCat: SizeCategory = SizeCategory.NORMAL

	constructor() {
		super()
		// Upstream instance initializer `{ setSizeCat(); }`.
		this.setSizeCat()
	}

	sizeCatProbs(): readonly number[] {
		return [1, 0, 0]
	}

	setSizeCat(): boolean
	setSizeCat(maxRoomValue: number): boolean
	setSizeCat(minOrdinal: number, maxOrdinal: number): boolean
	setSizeCat(first?: number, second?: number): boolean {
		let minOrdinal = 0
		let maxOrdinal = 2
		if (second !== undefined) {
			minOrdinal = first ?? 0
			maxOrdinal = second
		} else if (first !== undefined) {
			maxOrdinal = first - 1
		}
		const probs = [...this.sizeCatProbs()]
		const categories = [SizeCategory.NORMAL, SizeCategory.LARGE, SizeCategory.GIANT]
		if (probs.length !== categories.length) return false
		for (let i = 0; i < minOrdinal; i++) probs[i] = 0
		for (let i = maxOrdinal + 1; i < categories.length; i++) probs[i] = 0
		const ordinal = this.requireRandom().chances(probs)
		if (ordinal !== -1) {
			this.sizeCat = categories[ordinal]!
			return true
		}
		return false
	}

	override minWidth(): number {
		return SIZE_CATEGORY_DATA[this.sizeCat].minDim
	}

	override maxWidth(): number {
		return SIZE_CATEGORY_DATA[this.sizeCat].maxDim
	}

	override minHeight(): number {
		return SIZE_CATEGORY_DATA[this.sizeCat].minDim
	}

	override maxHeight(): number {
		return SIZE_CATEGORY_DATA[this.sizeCat].maxDim
	}

	sizeFactor(): number {
		return SIZE_CATEGORY_DATA[this.sizeCat].roomValue
	}

	mobSpawnWeight(): number {
		if (this.isEntrance()) return 1
		return this.sizeFactor()
	}

	connectionWeight(): number {
		return this.sizeFactor() * this.sizeFactor()
	}

	override canMerge(level: LevelContext, _other: Room, p: Point, _mergeTerrain: number): boolean {
		const cell = level.pointToCell(this.pointInside(p, 1))
		return (terrainFlags(level.map[cell] ?? Terrain.WALL) & TerrainFlag.SOLID) === 0
	}

}

export abstract class ConnectionRoom extends Room {
	override minWidth(): number {
		return 3
	}

	override maxWidth(): number {
		return 10
	}

	override minHeight(): number {
		return 3
	}

	override maxHeight(): number {
		return 10
	}

	override minConnections(direction: number): number {
		return direction === Room.ALL ? 2 : 0
	}
}

export abstract class SpecialRoom extends Room {
	override minWidth(): number {
		return 5
	}

	override maxWidth(): number {
		return 10
	}

	override minHeight(): number {
		return 5
	}

	override maxHeight(): number {
		return 10
	}

	override maxConnections(_direction: number): number {
		return 1
	}

	private entranceDoor: Door | null = null

	entrance(): Door | null {
		if (this.entranceDoor === null) {
			const first = this.connected.values().next()
			if (first.done) return null
			this.entranceDoor = first.value
		}
		return this.entranceDoor
	}
}

export abstract class SecretRoom extends SpecialRoom {
	/** Secret rooms are discovered via a hidden door; placement semantics live upstream. */
}

/** `Painter.fill(level, rect, value)` with upstream inclusive rect semantics. */
export function fillRect(level: LevelContext, rect: Rect, value: number): void {
	fillCells(level, rect.left, rect.top, rect.width(), rect.height(), value)
}

export function fillCells(
	level: LevelContext,
	x: number,
	y: number,
	w: number,
	h: number,
	value: number,
): void {
	const width = level.width
	let pos = y * width + x
	for (let i = y; i < y + h; i++, pos += width) {
		for (let j = 0; j < w; j++) {
			const cell = pos + j
			if (cell >= 0 && cell < level.map.length) level.map[cell] = value
		}
	}
}

/** Upstream `Graph.buildDistanceMap(nodes, focus)`. */
export function buildRoomDistanceMap(rooms: readonly Room[], focus: Room): void {
	for (const room of rooms) room.distance = 0x7fffffff
	focus.distance = 0
	const queue: Room[] = [focus]
	let head = 0
	while (head < queue.length) {
		const node = queue[head++]!
		const distance = node.distance
		const price = node.price
		for (const edge of node.edges()) {
			if (edge.distance > distance + price) {
				edge.distance = distance + price
				queue.push(edge)
			}
		}
	}
}

/** `GameMath.gate` for room coordinates. */
export function gatePoint(minLeft: number, value: number, maxRight: number): number {
	return gate(minLeft, value, maxRight)
}
