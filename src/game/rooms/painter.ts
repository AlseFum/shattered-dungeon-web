/*
 * Shattered Dungeon Web — upstream Painter/RegularPainter/SewerPainter port.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/painters/Painter.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/painters/RegularPainter.java
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/painters/SewerPainter.java
 * at the pinned upstream commit.
 *
 *
 * door placement, water/grass/trap generation and sewer decoration are ported.
 * Trap activation behavior is not part of map generation; only trap placement,
 * visibility and map terrain are represented here.
 */

import type { ContentId } from '../contracts'
import { Terrain, TerrainFlag, terrainFlags } from '../terrain'
import { trapMechanismRevealHiddenTrapChance } from '../trinkets'
import {
	Point,
	Rect,
	f32,
	f32Add,
	f32Div,
	javaRound,
} from './geometry'
import {
	ConnectionRoom,
	Door,
	DOOR_TYPES,
	Room,
	SpecialRoom,
	StandardRoom,
	SizeCategory,
	buildRoomDistanceMap,
	currentGenerationRandom,
	fillCells,
	LevelContext,
} from './room'
import { generatePatch } from './patch'

// ---------------------------------------------------------------------------
// Painter static helpers (exact upstream semantics)
// ---------------------------------------------------------------------------

export function paintSet(level: LevelContext, cell: number, value: number): void {
	level.map[cell] = value
}

export function paintSetPoint(level: LevelContext, p: Point, value: number): void {
	level.map[p.x + p.y * level.width] = value
}

export function paintSetXY(level: LevelContext, x: number, y: number, value: number): void {
	level.map[x + y * level.width] = value
}

export function paintFill(
	level: LevelContext,
	x: number,
	y: number,
	w: number,
	h: number,
	value: number,
): void {
	fillCells(level, x, y, w, h, value)
}

export function paintFillRect(level: LevelContext, rect: Rect, value: number): void {
	paintFill(level, rect.left, rect.top, rect.width(), rect.height(), value)
}

export function paintFillRectInset(level: LevelContext, rect: Rect, m: number, value: number): void {
	paintFill(level, rect.left + m, rect.top + m, rect.width() - m * 2, rect.height() - m * 2, value)
}

export function paintFillRectSides(
	level: LevelContext,
	rect: Rect,
	l: number,
	t: number,
	r: number,
	b: number,
	value: number,
): void {
	paintFill(
		level,
		rect.left + l,
		rect.top + t,
		rect.width() - (l + r),
		rect.height() - (t + b),
		value,
	)
}

/** Exact upstream `Painter.drawLine`. */
export function paintDrawLine(level: LevelContext, from: Point, to: Point, value: number): void {
	let x = f32(from.x)
	let y = f32(from.y)
	let dx = f32(to.x - from.x)
	let dy = f32(to.y - from.y)

	const movingByX = Math.abs(dx) >= Math.abs(dy)
	if (movingByX) {
		dy = f32Div(dy, Math.abs(dx))
		dx = f32Div(dx, Math.abs(dx))
	} else {
		dx = f32Div(dx, Math.abs(dy))
		dy = f32Div(dy, Math.abs(dy))
	}

	paintSetXY(level, javaRound(x), javaRound(y), value)
	while ((movingByX && to.x !== x) || (!movingByX && to.y !== y)) {
		x = f32Add(x, dx)
		y = f32Add(y, dy)
		paintSetXY(level, javaRound(x), javaRound(y), value)
	}
}

/** Exact upstream `Painter.fillEllipse(level, x, y, w, h, value)`. */
export function paintFillEllipse(
	level: LevelContext,
	x: number,
	y: number,
	w: number,
	h: number,
	value: number,
): void {
	const radH = f32(h / 2)
	const radW = f32(w / 2)

	for (let i = 0; i < h; i++) {
		const rowY = f32(f32(-radH + 0.5) + i)
		const rowWDouble = 2.0 * Math.sqrt(radW * radW * (1.0 - (rowY * rowY) / (radH * radH)))
		let rowW: number
		if (w % 2 === 0) {
			rowW = Math.round(rowWDouble / 2.0) * 2.0
		} else {
			rowW = Math.floor(rowWDouble / 2.0) * 2.0
			rowW++
		}
		const cell = x + Math.trunc((w - Math.trunc(rowW)) / 2) + (y + i) * level.width
		const count = Math.trunc(rowW)
		for (let j = 0; j < count; j++) {
			const target = cell + j
			if (target >= 0 && target < level.map.length) level.map[target] = value
		}
	}
}

export function paintFillEllipseRect(level: LevelContext, rect: Rect, value: number): void {
	paintFillEllipse(level, rect.left, rect.top, rect.width(), rect.height(), value)
}

export function paintFillEllipseRectInset(
	level: LevelContext,
	rect: Rect,
	m: number,
	value: number,
): void {
	paintFillEllipse(
		level,
		rect.left + m,
		rect.top + m,
		rect.width() - m * 2,
		rect.height() - m * 2,
		value,
	)
}

/** Exact upstream `Painter.fillDiamond`. */
export function paintFillDiamond(
	level: LevelContext,
	x: number,
	y: number,
	w: number,
	h: number,
	value: number,
): void {
	let diamondWidth = w - (h - 2 - (h % 2))
	diamondWidth = Math.max(diamondWidth, w % 2 === 0 ? 2 : 3)

	for (let i = 0; i <= h; i++) {
		paintFill(level, x + Math.trunc((w - diamondWidth) / 2), y + i, diamondWidth, h - 2 * i, value)
		diamondWidth += 2
		if (diamondWidth > w) break
	}
}

export function paintFillDiamondRect(level: LevelContext, rect: Rect, value: number): void {
	paintFillDiamond(level, rect.left, rect.top, rect.width(), rect.height(), value)
}

/** Exact upstream `Painter.drawInside`. */
export function paintDrawInside(
	level: LevelContext,
	room: Room,
	from: Point,
	n: number,
	value: number,
): Point {
	const step = new Point()
	if (from.x === room.left) {
		step.set(+1, 0)
	} else if (from.x === room.right) {
		step.set(-1, 0)
	} else if (from.y === room.top) {
		step.set(0, +1)
	} else if (from.y === room.bottom) {
		step.set(0, -1)
	}
	const p = new Point(from.x + step.x, from.y + step.y)
	for (let i = 0; i < n; i++) {
		if (value !== -1) paintSetPoint(level, p, value)
		p.x += step.x
		p.y += step.y
	}
	return p
}

/** Kept as an object for side-by-side comparison with upstream `Painter`. */
export const Painter = Object.freeze({
	set: paintSet,
	setPoint: paintSetPoint,
	setXY: paintSetXY,
	fill: paintFill,
	fillRect: paintFillRect,
	fillRectInset: paintFillRectInset,
	fillRectSides: paintFillRectSides,
	drawLine: paintDrawLine,
	fillEllipse: paintFillEllipse,
	fillEllipseRect: paintFillEllipseRect,
	fillEllipseRectInset: paintFillEllipseRectInset,
	fillDiamond: paintFillDiamond,
	fillDiamondRect: paintFillDiamondRect,
	drawInside: paintDrawInside,
})

// ---------------------------------------------------------------------------
// Trap metadata needed by RegularPainter.paintTraps
// ---------------------------------------------------------------------------

export interface TrapDefinition {
	readonly typeId: ContentId
	readonly source: string
	readonly avoidsClosedSpaces: boolean
	readonly canBeHidden: boolean
	/** Trap.disarmedByActivation; omitted = true. */
	readonly disarmedByActivation?: boolean
}

export const TRAP_TYPES = Object.freeze({
	WORN_DART: {
		typeId: 'trap:worn-dart',
		source: 'levels/traps/WornDartTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: true,
	},
	CHILLING: {
		typeId: 'trap:chilling',
		source: 'levels/traps/ChillingTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	SHOCKING: {
		typeId: 'trap:shocking',
		source: 'levels/traps/ShockingTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	TOXIC: {
		typeId: 'trap:toxic',
		source: 'levels/traps/ToxicTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	ALARM: {
		typeId: 'trap:alarm',
		source: 'levels/traps/AlarmTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	OOZE: {
		typeId: 'trap:ooze',
		source: 'levels/traps/OozeTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	CONFUSION: {
		typeId: 'trap:confusion',
		source: 'levels/traps/ConfusionTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	FLOCK: {
		typeId: 'trap:flock',
		source: 'levels/traps/FlockTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	SUMMONING: {
		typeId: 'trap:summoning',
		source: 'levels/traps/SummoningTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	TELEPORTATION: {
		typeId: 'trap:teleportation',
		source: 'levels/traps/TeleportationTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	GATEWAY: {
		typeId: 'trap:gateway',
		source: 'levels/traps/GatewayTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: true,
		disarmedByActivation: false,
	},
	BURNING: {
		typeId: 'trap:burning',
		source: 'levels/traps/BurningTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	EXPLOSIVE: {
		typeId: 'trap:explosive',
		source: 'levels/traps/ExplosiveTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	POISON_DART: {
		typeId: 'trap:poison-dart',
		source: 'levels/traps/PoisonDartTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: false,
	},
	GRIPPING: {
		typeId: 'trap:gripping',
		source: 'levels/traps/GrippingTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: true,
		disarmedByActivation: false,
	},
	FROST: {
		typeId: 'trap:frost',
		source: 'levels/traps/FrostTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	STORM: {
		typeId: 'trap:storm',
		source: 'levels/traps/StormTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	WEAKENING: {
		typeId: 'trap:weakening',
		source: 'levels/traps/WeakeningTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	FLASHING: {
		typeId: 'trap:flashing',
		source: 'levels/traps/FlashingTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: true,
		disarmedByActivation: false,
	},
	BLAZING: {
		typeId: 'trap:blazing',
		source: 'levels/traps/BlazingTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	DISINTEGRATION: {
		typeId: 'trap:disintegration',
		source: 'levels/traps/DisintegrationTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: false,
	},
	ROCKFALL: {
		typeId: 'trap:rockfall',
		source: 'levels/traps/RockfallTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: false,
	},
	CORROSION: {
		typeId: 'trap:corrosion',
		source: 'levels/traps/CorrosionTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	WARPING: {
		typeId: 'trap:warping',
		source: 'levels/traps/WarpingTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	DISARMING: {
		typeId: 'trap:disarming',
		source: 'levels/traps/DisarmingTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	GEYSER: {
		typeId: 'trap:geyser',
		source: 'levels/traps/GeyserTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	CURSING: {
		typeId: 'trap:cursing',
		source: 'levels/traps/CursingTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	GRIM: {
		typeId: 'trap:grim',
		source: 'levels/traps/GrimTrap.java',
		avoidsClosedSpaces: true,
		canBeHidden: false,
	},
	DISTORTION: {
		typeId: 'trap:distortion',
		source: 'levels/traps/DistortionTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	PITFALL: {
		typeId: 'trap:pitfall',
		source: 'levels/traps/PitfallTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
	GUARDIAN: {
		typeId: 'trap:guardian',
		source: 'levels/traps/GuardianTrap.java',
		avoidsClosedSpaces: false,
		canBeHidden: true,
	},
} satisfies Record<string, TrapDefinition>)

/** @deprecated Name retained for special rooms; use TRAP_TYPES. */
export const SEWER_TRAPS = TRAP_TYPES

export class LevelGenerationError extends Error {
	readonly detail: string

	constructor(message: string, detail = '') {
		super(message)
		this.name = 'LevelGenerationError'
		this.detail = detail
	}
}

// ---------------------------------------------------------------------------
// RegularPainter
// ---------------------------------------------------------------------------

export abstract class RegularPainter {
	private waterFill = 0
	private waterSmoothness = 0
	private grassFill = 0
	private grassSmoothness = 0
	private nTraps = 0
	private trapClasses: readonly TrapDefinition[] = []
	private trapChances: readonly number[] = []
	/** `TrapMechanism.trinketLevel()`; -1 when absent. */
	private trapMechanismLevel = -1

	setWater(fill: number, smoothness: number): this {
		this.waterFill = fill
		this.waterSmoothness = smoothness
		return this
	}

	setGrass(fill: number, smoothness: number): this {
		this.grassFill = fill
		this.grassSmoothness = smoothness
		return this
	}

	/** `TrapMechanism.revealHiddenTrapChance()` input. */
	setTrapMechanism(level: number): this {
		this.trapMechanismLevel = level
		return this
	}

	setTraps(num: number, classes: readonly TrapDefinition[], chances: readonly number[]): this {
		this.nTraps = num
		this.trapClasses = classes
		this.trapChances = chances
		return this
	}

	protected padding(level: LevelContext): number {
		return level.feeling === 'chasm' ? 2 : 1
	}

	paint(level: LevelContext, roomsInput: Room[] | null): boolean {
		let rooms: Room[]
		if (roomsInput) {
			rooms = roomsInput
			const padding = this.padding(level)

			let leftMost = Number.MAX_SAFE_INTEGER
			let topMost = Number.MAX_SAFE_INTEGER
			for (const r of rooms) {
				if (r.left < leftMost) leftMost = r.left
				if (r.top < topMost) topMost = r.top
			}
			leftMost -= padding
			topMost -= padding

			let rightMost = 0
			let bottomMost = 0
			for (const r of rooms) {
				r.shift(-leftMost, -topMost)
				if (r.right > rightMost) rightMost = r.right
				if (r.bottom > bottomMost) bottomMost = r.bottom
			}

			rightMost += padding
			bottomMost += padding
			level.setSize(rightMost + 1, bottomMost + 1)
		} else {
			if (level.length() === 0) return false
			rooms = []
		}

		const random = currentGenerationRandom()
		random.shuffle(rooms)

		for (const r of [...rooms]) {
			if (r.connected.size === 0) {
				if (r instanceof SpecialRoom) return false
				throw new LevelGenerationError(
					'painting a room with no connections',
					r.constructor.name,
				)
			}
			this.placeDoors(r)
			r.paint(level)
		}

		this.paintDoors(level, rooms)

		// Use a separate RNG so extra painting variance does not affect the
		// rest of level generation (upstream comment: e.g. mossy clump).
		random.pushGenerator(random.Long())
		try {
			if (this.waterFill > 0) this.paintWater(level, rooms)
			if (this.grassFill > 0) this.paintGrass(level, rooms)
			if (this.nTraps > 0) this.paintTraps(level, rooms)
			this.decorate(level, rooms)
		} finally {
			random.popGenerator()
		}

		return true
	}

	protected abstract decorate(level: LevelContext, rooms: Room[]): void

	private placeDoors(r: Room): void {
		for (const [n, existing] of r.connected) {
			let door = existing
			if (door === null) {
				const i = r.intersect(n)
				const doorSpots: Point[] = []
				for (const p of i.getPoints()) {
					if (r.canConnectPoint(p) && n.canConnectPoint(p)) doorSpots.push(p)
				}
				if (doorSpots.length === 0) {
					throw new LevelGenerationError(
						'could not place a door',
						`${r.constructor.name} <-> ${n.constructor.name}`,
					)
				}
				const chosen = currentGenerationRandom().element(doorSpots)
				door = new Door(chosen)
				r.connected.set(n, door)
				n.connected.set(r, door)
			}
		}
	}

	protected hiddenDoorChance(level: LevelContext): number {
		let chance = 0
		if (level.depth > 1) {
			chance = Math.min(f32(1), f32(level.depth / 20))
		}
		if (level.feeling === 'secrets') {
			chance = f32Div(f32Add(0.5, chance), 2)
		}
		return chance
	}

	protected paintDoors(level: LevelContext, rooms: Room[]): void {
		const random = currentGenerationRandom()
		const hiddenDoorChance = this.hiddenDoorChance(level)
		const roomMerges = new Map<Room, Room>()

		for (const r of rooms) {
			for (const n of r.connected.keys()) {
				if (roomMerges.get(r) === n || roomMerges.get(n) === r) {
					continue
				} else if (
					!roomMerges.has(r) &&
					!roomMerges.has(n) &&
					this.mergeRooms(level, r, n, r.connected.get(n) ?? null, Terrain.EMPTY)
				) {
					if (r instanceof StandardRoom && r.sizeCat === SizeCategory.NORMAL) roomMerges.set(r, n)
					if (n instanceof StandardRoom && n.sizeCat === SizeCategory.NORMAL) roomMerges.set(n, r)
					continue
				}

				const d = r.connected.get(n)
				if (!d) {
					throw new LevelGenerationError('missing door after placement', 'paintDoors')
				}
				const door = d.x + d.y * level.width

				if (d.type === DOOR_TYPES.REGULAR) {
					if (random.Float() < hiddenDoorChance) {
						d.type = DOOR_TYPES.HIDDEN
						if (level.feeling !== 'secrets') {
							buildRoomDistanceMap(rooms, r)
							if (n.distance === 0x7fffffff) d.type = DOOR_TYPES.UNLOCKED
						} else {
							let roomsInGraph = 0
							buildRoomDistanceMap(rooms, r)
							for (const rDest of rooms) {
								if (rDest.distance !== 0x7fffffff && !this.isConnectionRoom(rDest)) roomsInGraph++
							}
							if (roomsInGraph < 2) {
								d.type = DOOR_TYPES.UNLOCKED
							} else {
								roomsInGraph = 0
								buildRoomDistanceMap(rooms, n)
								for (const nDest of rooms) {
									if (nDest.distance !== 0x7fffffff && !this.isConnectionRoom(nDest)) roomsInGraph++
								}
								if (roomsInGraph < 2) d.type = DOOR_TYPES.UNLOCKED
							}
						}
						buildRoomDistanceMap(rooms, r)
						if (level.feeling !== 'secrets' && n.distance === 0x7fffffff) {
							d.type = DOOR_TYPES.UNLOCKED
						}
					} else {
						d.type = DOOR_TYPES.UNLOCKED
					}
				}

				// Upstream hides unlocked entrance doors for the floor-1 tutorial
				// and floor-2 guide-page state. Web generation defaults to
				// intro=false and guide page found=true; see generation docs.
				if (d.type === DOOR_TYPES.UNLOCKED && (r.isEntrance() || n.isEntrance())) {
					if (level.tutorialIntro && level.depth === 1) d.type = DOOR_TYPES.HIDDEN
					else if (level.depth === 2 && !level.guideSearchingFound) d.type = DOOR_TYPES.HIDDEN
				}

				switch (d.type) {
					case DOOR_TYPES.EMPTY:
						level.map[door] = Terrain.EMPTY
						break
					case DOOR_TYPES.TUNNEL:
						level.map[door] = level.tunnelTile()
						break
					case DOOR_TYPES.WATER:
						level.map[door] = Terrain.WATER
						break
					case DOOR_TYPES.UNLOCKED:
						level.map[door] = Terrain.DOOR
						break
					case DOOR_TYPES.HIDDEN:
						level.map[door] = Terrain.SECRET_DOOR
						break
					case DOOR_TYPES.BARRICADE:
						level.map[door] = Terrain.BARRICADE
						break
					case DOOR_TYPES.LOCKED:
						level.map[door] = Terrain.LOCKED_DOOR
						break
					case DOOR_TYPES.CRYSTAL:
						level.map[door] = Terrain.CRYSTAL_DOOR
						break
					case DOOR_TYPES.WALL:
						level.map[door] = Terrain.WALL
						break
				}
			}
		}
	}

	private isConnectionRoom(room: Room): boolean {
		return room instanceof ConnectionRoom
	}

	protected mergeRooms(
		level: LevelContext,
		r: Room,
		n: Room,
		start: Point | null,
		mergeTerrain: number,
	): boolean {
		const intersect = r.intersect(n)
		if (intersect.left === intersect.right) {
			const merge = new Rect()
			merge.left = merge.right = intersect.left
			merge.top = merge.bottom = start !== null ? start.y : intersect.center().y
			const p = new Point(merge.left, merge.top)
			while (
				merge.top > intersect.top &&
				n.canMerge(level, r, p, mergeTerrain) &&
				r.canMerge(level, n, p, mergeTerrain)
			) {
				merge.top--
				p.y--
			}
			p.y = merge.bottom
			while (
				merge.bottom < intersect.bottom &&
				n.canMerge(level, r, p, mergeTerrain) &&
				r.canMerge(level, n, p, mergeTerrain)
			) {
				merge.bottom++
				p.y++
			}
			if (merge.height() >= 3) {
				r.merge(level, n, new Rect(merge.left, merge.top + 1, merge.left + 1, merge.bottom), mergeTerrain)
				return true
			}
			return false
		} else if (intersect.top === intersect.bottom) {
			const merge = new Rect()
			merge.left = merge.right = start !== null ? start.x : intersect.center().x
			merge.top = merge.bottom = intersect.top
			const p = new Point(merge.left, merge.top)
			while (
				merge.left > intersect.left &&
				n.canMerge(level, r, p, mergeTerrain) &&
				r.canMerge(level, n, p, mergeTerrain)
			) {
				merge.left--
				p.x--
			}
			p.x = merge.right
			while (
				merge.right < intersect.right &&
				n.canMerge(level, r, p, mergeTerrain) &&
				r.canMerge(level, n, p, mergeTerrain)
			) {
				merge.right++
				p.x++
			}
			if (merge.width() >= 3) {
				r.merge(
					level,
					n,
					new Rect(merge.left + 1, merge.top, merge.right, merge.top + 1),
					mergeTerrain,
				)
				return true
			}
			return false
		}
		return false
	}

	protected paintWater(level: LevelContext, rooms: Room[]): void {
		const lake = generatePatch(
			currentGenerationRandom(),
			level.width,
			level.height,
			this.waterFill,
			this.waterSmoothness,
			true,
		)
		if (rooms.length > 0) {
			for (const r of rooms) {
				for (const p of r.waterPlaceablePoints()) {
					const i = level.pointToCell(p)
					if (lake[i] && level.map[i] === Terrain.EMPTY) level.map[i] = Terrain.WATER
				}
			}
		} else {
			for (let i = 0; i < level.length(); i++) {
				if (lake[i] && level.map[i] === Terrain.EMPTY) level.map[i] = Terrain.WATER
			}
		}
	}

	protected paintGrass(level: LevelContext, rooms: Room[]): void {
		const grass = generatePatch(
			currentGenerationRandom(),
			level.width,
			level.height,
			this.grassFill,
			this.grassSmoothness,
			true,
		)
		const grassCells: number[] = []
		if (rooms.length > 0) {
			for (const r of rooms) {
				for (const p of r.grassPlaceablePoints()) {
					const i = level.pointToCell(p)
					if (grass[i] && level.map[i] === Terrain.EMPTY) grassCells.push(i)
				}
			}
		} else {
			for (let i = 0; i < level.length(); i++) {
				if (grass[i] && level.map[i] === Terrain.EMPTY) grassCells.push(i)
			}
		}

		const width = level.width
		const neighbours8 = [-width - 1, -width, -width + 1, -1, +1, +width - 1, +width, +width + 1]
		for (const i of grassCells) {
			if (level.itemCells.has(i) || level.findMob(i)) {
				level.map[i] = Terrain.GRASS
				continue
			}
			let count = 1
			for (const n of neighbours8) {
				if (grass[i + n]) count++
			}
			level.map[i] = currentGenerationRandom().Float() < f32Div(count, 12) ? Terrain.HIGH_GRASS : Terrain.GRASS
		}
	}

	protected paintTraps(level: LevelContext, rooms: Room[]): void {
		const random = currentGenerationRandom()
		const validCells: number[] = []
		if (rooms.length > 0) {
			for (const r of rooms) {
				for (const p of r.trapPlaceablePoints()) {
					const i = level.pointToCell(p)
					if (level.map[i] === Terrain.EMPTY) validCells.push(i)
				}
			}
		} else {
			for (let i = 0; i < level.length(); i++) {
				if (level.map[i] === Terrain.EMPTY) validCells.push(i)
			}
		}

		this.nTraps = Math.min(this.nTraps, Math.trunc(validCells.length / 5))

		const validOpenSpace: number[] = []
		const circle4 = [-level.width, +1, +level.width, -1]
		for (const i of validCells) {
			const left = i + circle4[3]!
			const right = i + circle4[1]!
			const up = i + circle4[0]!
			const down = i + circle4[2]!
			const passable = (cell: number): boolean =>
				((terrainFlags(level.map[cell] ?? Terrain.WALL) & TerrainFlag.PASSABLE) !== 0)
			if ((passable(left) || passable(right)) && (passable(up) || passable(down))) {
				validOpenSpace.push(i)
			}
		}

		this.nTraps = Math.min(this.nTraps, Math.trunc(validCells.length / 5))

		const revealedChance = trapMechanismRevealHiddenTrapChance(this.trapMechanismLevel)
		let revealInc = 0

		const trapCount = level.feeling === 'traps' ? 5 * this.nTraps : this.nTraps
		for (let i = 0; i < trapCount; i++) {
			const trapIndex = random.chances(this.trapChances)
			const trap = this.trapClasses[trapIndex]
			if (!trap) throw new LevelGenerationError('invalid trap selection', String(trapIndex))

			let trapPos: number
			if (trap.avoidsClosedSpaces && validOpenSpace.length > 0) {
				trapPos = random.element(validOpenSpace)
			} else {
				trapPos = random.element(validCells)
			}
			removeByValue(validCells, trapPos)
			removeByValue(validOpenSpace, trapPos)
			for (const offset of circle4) removeByValue(validOpenSpace, trapPos + offset)

			revealInc += revealedChance
			let visible = i >= this.nTraps || revealInc >= 1
			if (!visible && !trap.canBeHidden) visible = true
			if (visible) revealInc--

			level.map[trapPos] = visible ? Terrain.TRAP : Terrain.SECRET_TRAP
			level.setTrap({
				typeId: trap.typeId,
				cell: trapPos,
				visible,
				active: true,
				avoidsClosedSpaces: trap.avoidsClosedSpaces,
				...(trap.disarmedByActivation === false ? { disarmedByActivation: false } : {}),
				source: trap.source,
			})
		}
	}
}

function removeByValue(values: number[], value: number): void {
	const index = values.indexOf(value)
	if (index >= 0) values.splice(index, 1)
}

// ---------------------------------------------------------------------------
// SewerPainter
// ---------------------------------------------------------------------------

export class SewerPainter extends RegularPainter {
	protected decorate(level: LevelContext, _rooms: Room[]): void {
		const map = level.map
		const w = level.width
		const l = level.length()
		const random = currentGenerationRandom()

		for (let i = 0; i < w; i++) {
			if (map[i] === Terrain.WALL && map[i + w] === Terrain.WATER && random.Int(4) === 0) {
				map[i] = Terrain.WALL_DECO
			}
		}

		for (let i = w; i < l - w; i++) {
			if (
				map[i] === Terrain.WALL &&
				map[i - w] === Terrain.WALL &&
				map[i + w] === Terrain.WATER &&
				random.Int(2) === 0
			) {
				map[i] = Terrain.WALL_DECO
			}
		}

		for (let i = w + 1; i < l - w - 1; i++) {
			if (map[i] === Terrain.EMPTY) {
				const count =
					(map[i + 1] === Terrain.WALL ? 1 : 0) +
					(map[i - 1] === Terrain.WALL ? 1 : 0) +
					(map[i + w] === Terrain.WALL ? 1 : 0) +
					(map[i - w] === Terrain.WALL ? 1 : 0)
				if (random.Int(16) < count * count) {
					map[i] = Terrain.EMPTY_DECO
				}
			}
		}
	}
}

/**
 * PrisonPainter: empty-tile wall-corner decoration and wall deco. The chasm
 * decoration pass (Fissure/ChasmBridge special chances) is not ported yet.
 */
export class PrisonPainter extends RegularPainter {
	protected override decorate(level: LevelContext, _rooms: Room[]): void {
		const map = level.map
		const w = level.width
		const l = level.length()
		const random = currentGenerationRandom()

		for (let i = w + 1; i < l - w - 1; i++) {
			if (map[i] !== Terrain.EMPTY) continue
			let c = f32(0.05)
			if (map[i + 1] === Terrain.WALL && map[i + w] === Terrain.WALL) c = f32Add(c, 0.2)
			if (map[i - 1] === Terrain.WALL && map[i + w] === Terrain.WALL) c = f32Add(c, 0.2)
			if (map[i + 1] === Terrain.WALL && map[i - w] === Terrain.WALL) c = f32Add(c, 0.2)
			if (map[i - 1] === Terrain.WALL && map[i - w] === Terrain.WALL) c = f32Add(c, 0.2)
			if (random.Float() < c) map[i] = Terrain.EMPTY_DECO
		}

		for (let i = 0; i < w; i++) {
			if (map[i] === Terrain.WALL && (map[i + w] === Terrain.EMPTY || map[i + w] === Terrain.EMPTY_SP) && random.Int(6) === 0) {
				map[i] = Terrain.WALL_DECO
			}
		}
		for (let i = w; i < l - w; i++) {
			if (map[i] === Terrain.WALL && map[i - w] === Terrain.WALL && (map[i + w] === Terrain.EMPTY || map[i + w] === Terrain.EMPTY_SP) && random.Int(3) === 0) {
				map[i] = Terrain.WALL_DECO
			}
		}
	}
}

/** CavesPainter: room merges, corner filling, empty-tile deco and wall deco. */
export class CavesPainter extends RegularPainter {
	protected override decorate(level: LevelContext, rooms: Room[]): void {
		const map = level.map
		const w = level.width
		const l = level.length()
		const random = currentGenerationRandom()

		for (const room of rooms) {
			for (const neighbour of room.neigbours) {
				if (room.connected.has(neighbour)) continue
				this.mergeRooms(level, room, neighbour, null, random.Int(3) === 0 ? Terrain.REGION_DECO : Terrain.CHASM)
			}
		}

		for (const room of rooms) {
			if (!(room instanceof StandardRoom)) continue
			if (room.width() <= 4 || room.height() <= 4) continue
			const size = room.square()
			const connectedDoor = (cell: number): boolean => {
				const point = level.cellToPoint(cell)
				for (const door of room.connected.values()) {
					if (door && door.x === point.x && door.y === point.y) return true
				}
				return false
			}
			const fill = (corner: number, wallA: number, wallB: number, trapA: number, trapB: number): void => {
				if ((terrainFlags(map[corner] ?? Terrain.WALL) & TerrainFlag.SOLID) !== 0) return
				if (map[wallA] !== Terrain.WALL || connectedDoor(wallA)) return
				if (map[wallB] !== Terrain.WALL || connectedDoor(wallB)) return
				if (map[trapA] === Terrain.TRAP || map[trapB] === Terrain.TRAP) return
				map[corner] = Terrain.WALL
				for (let index = level.traps.length - 1; index >= 0; index--) {
					if (level.traps[index]?.cell === corner) level.traps.splice(index, 1)
				}
			}
			if (random.Int(size) > 8) {
				const corner = room.left + 1 + (room.top + 1) * w
				fill(corner, corner - 1, corner - w, corner + 1, corner + w)
			}
			if (random.Int(size) > 8) {
				const corner = room.right - 1 + (room.top + 1) * w
				fill(corner, corner + 1, corner - w, corner - 1, corner + w)
			}
			if (random.Int(size) > 8) {
				const corner = room.left + 1 + (room.bottom - 1) * w
				fill(corner, corner - 1, corner + w, corner + 1, corner - w)
			}
			if (random.Int(size) > 8) {
				const corner = room.right - 1 + (room.bottom - 1) * w
				fill(corner, corner + 1, corner + w, corner - 1, corner - w)
			}
		}

		for (let i = w + 1; i < l - w; i++) {
			if (map[i] !== Terrain.EMPTY) continue
			let n = 0
			if (map[i + 1] === Terrain.WALL) n++
			if (map[i - 1] === Terrain.WALL) n++
			if (map[i + w] === Terrain.WALL) n++
			if (map[i - w] === Terrain.WALL) n++
			if (random.Int(6) <= n) map[i] = Terrain.EMPTY_DECO
		}
		this.generateGold(level, rooms)
	}

	/** `CavesPainter.generateGold`: virtual hook used by MiningLevelPainter. */
	protected generateGold(level: LevelContext, _rooms: Room[]): void {
		const map = level.map
		const w = level.width
		const random = currentGenerationRandom()
		for (let i = 0; i < level.length() - w; i++) {
			if (map[i] === Terrain.WALL && (terrainFlags(map[i + w] ?? Terrain.WALL) & TerrainFlag.PASSABLE) !== 0 && random.Int(4) === 0) map[i] = Terrain.WALL_DECO
		}
	}
}

/** `DungeonTileSheet.wallStitcheable` tile set. */
function wallStitcheable(tile: number | undefined): boolean {
	return tile === Terrain.WALL
		|| tile === Terrain.WALL_DECO
		|| tile === Terrain.SECRET_DOOR
		|| tile === Terrain.LOCKED_EXIT
		|| tile === Terrain.UNLOCKED_EXIT
		|| tile === Terrain.BOOKSHELF
		|| tile === -1
}

/** CityPainter: sparse empty/wall decoration. City-specific stitches are substituted. */
export class CityPainter extends RegularPainter {
	protected override decorate(level: LevelContext, _rooms: Room[]): void {
		const map = level.map
		const w = level.width
		const l = level.length()
		const random = currentGenerationRandom()
		for (let i = 0; i < l - w; i++) {
			if (map[i] === Terrain.EMPTY && random.Int(10) === 0) map[i] = Terrain.EMPTY_DECO
			else if (map[i] === Terrain.WALL && !wallStitcheable(map[i + w]) && random.Int(Math.max(1, 21 - level.depth)) === 0) map[i] = Terrain.WALL_DECO
		}
	}
}

/** HallsPainter: region-deco alt flip, neighbour merges, and sparse deco. */
export class HallsPainter extends RegularPainter {
	protected override decorate(level: LevelContext, rooms: Room[]): void {
		const map = level.map
		const w = level.width
		const l = level.length()
		const random = currentGenerationRandom()
		for (let i = w + 1; i < l - w - 1; i++) {
			if (map[i] === Terrain.EMPTY) {
				let count = 0
				for (const offset of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) if ((terrainFlags(map[i + offset] ?? Terrain.WALL) & TerrainFlag.PASSABLE) !== 0) count++
				if (random.Int(80) < count) map[i] = Terrain.EMPTY_DECO
			} else if (map[i] === Terrain.WALL && map[i - 1] !== Terrain.WALL_DECO && map[i - w] !== Terrain.WALL_DECO && random.Int(20) === 0) {
				map[i] = Terrain.WALL_DECO
			} else if (map[i] === Terrain.REGION_DECO && random.Int(2) === 0) {
				map[i] = Terrain.REGION_DECO_ALT
			}
		}
		for (const room of rooms) {
			for (const neighbour of room.neigbours) {
				if (room.connected.has(neighbour)) continue
				this.mergeRooms(level, room, neighbour, null, random.Int(3) === 0 ? Terrain.REGION_DECO : Terrain.CHASM)
			}
		}
	}
}
