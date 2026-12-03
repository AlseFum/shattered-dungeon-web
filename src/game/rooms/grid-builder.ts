import { Point, Rect } from './geometry'
import { Room, currentGenerationRandom } from './room'
import { Builder } from './builders'

/**
 * Port of `levels/builders/GridBuilder.java` at the pinned commit: rigid
 * `ROOM_SIZE` cells on a sparse grid, entrance on the perimeter, deterministic
 * pull-to-center placement and a ~55% extra connection chance per adjacency.
 * Upstream's `x >= maxHeight` bound check is preserved (sic).
 */
export class GridBuilder extends Builder {
	static ROOM_SIZE = 11
	protected extraConnectionChance = 0.55

	build(rooms: Room[]): Room[] | null {
		const rand = currentGenerationRandom()
		const ROOM_SIZE = GridBuilder.ROOM_SIZE
		for (const r of rooms) r.setEmpty()

		const entrance = rooms.find(r => r.isEntrance())
		const exit = rooms.find(r => r.isExit())
		if (!entrance) throw new Error('GridBuilder requires an entrance room')
		if (!entrance.forceSize(ROOM_SIZE, ROOM_SIZE)) throw new Error('rigid room sizes for now!')
		entrance.setPos(0, 0)

		const multis: Room[] = []
		const singles: Room[] = []
		for (const r of rooms) {
			if (r.maxConnections(Room.ALL) === 1) singles.push(r)
			else multis.push(r)
		}

		let maxWidth = 0
		let maxHeight = 0
		while (maxWidth * maxHeight < rooms.length * 1.25) {
			if (maxWidth < maxHeight || (maxWidth === maxHeight && rand.Int(2) === 0)) maxWidth++
			else maxHeight++
		}

		const toPlace: Room[] = []
		if (multis.length > 0) toPlace.push(multis.shift()!)
		if (multis.length > 0) toPlace.push(multis.shift()!)
		while (multis.length > 0 || singles.length > 0) {
			if (multis.length > 0) toPlace.push(multis.shift()!)
			if (multis.length > 0) toPlace.push(multis.shift()!)
			if (multis.length > 0) toPlace.push(multis.shift()!)
			if (singles.length > 0) toPlace.push(singles.shift()!)
		}

		const entranceIndex = toPlace.indexOf(entrance)
		if (entranceIndex >= 0) toPlace.splice(entranceIndex, 1)

		let entryX: number
		let entryY: number
		switch (rand.Int(4)) {
			case 0: default:
				entryX = 0
				entryY = rand.Int(0, maxHeight)
				break
			case 1:
				entryX = rand.Int(0, maxWidth)
				entryY = 0
				break
			case 2:
				entryX = maxWidth - 1
				entryY = rand.Int(0, maxHeight)
				break
			case 3:
				entryX = rand.Int(0, maxWidth)
				entryY = maxHeight - 1
				break
		}
		entrance.setPos(entryX * (ROOM_SIZE - 1), entryY * (ROOM_SIZE - 1))
		const placed: Room[] = [entrance]

		if (exit) {
			const i = toPlace.indexOf(exit)
			if (i >= 0) toPlace.splice(i, 1)
			toPlace.push(exit)
		}

		const aimCenter = { x: maxWidth / 2, y: maxHeight / 2 }
		const gridCells = new Map<number, Room>()
		const getIdx = (x: number, y: number) => (x + 100) + 1000 * (y + 100)
		gridCells.set(getIdx(entryX, entryY), entrance)
		let roomPlacementFailures = 0

		while (toPlace.length > 0) {
			const r = toPlace.shift()!
			let cellWidth = 1
			let cellHeight = 1
			if (!r.forceSize(ROOM_SIZE, ROOM_SIZE)) {
				if (!r.forceSize(2 * ROOM_SIZE - 1, 2 * ROOM_SIZE - 1)) {
					if (!r.forceSize(ROOM_SIZE, 2 * ROOM_SIZE - 1)) {
						if (!r.forceSize(2 * ROOM_SIZE - 1, ROOM_SIZE)) throw new Error('rigid room sizes for now!')
						cellWidth = 2
						cellHeight = 1
					} else {
						cellWidth = 1
						cellHeight = 2
					}
				} else {
					cellWidth = cellHeight = 2
				}
			}

			let tries = 0
			do {
				r.neigbours.length = 0
				tries++
				if (tries > 100) {
					toPlace.splice(Math.min(2, toPlace.length), 0, r)
					roomPlacementFailures++
					if (roomPlacementFailures > 100) return null
					break
				}

				let n: Room
				let nIdx: number
				if (placed.length < 3) {
					n = entrance
					nIdx = getIdx(entryX, entryY)
				} else {
					const keys = [...gridCells.keys()]
					nIdx = keys[rand.Int(keys.length)]!
					n = gridCells.get(nIdx)!
				}
				let rIdx = nIdx
				const xDiff = aimCenter.x - ((rIdx % 1000) - 100)
				const yDiff = aimCenter.y - (Math.floor(rIdx / 1000) - 100)
				const dist = Math.sqrt(xDiff * xDiff + yDiff * yDiff)
				if (rand.Float(12) < 8 + dist || placed.length === 1) {
					if (Math.abs(xDiff) >= Math.abs(yDiff)) {
						if (xDiff > 0) rIdx += 1
						else rIdx -= 1
					} else if (yDiff > 0) rIdx += 1000
					else rIdx -= 1000
				} else {
					switch (rand.Int(4)) {
						case 0: rIdx += 1; break
						case 1: rIdx -= 1000; break
						case 2: rIdx -= 1; break
						default: rIdx += 1000; break
					}
				}

				let x = (rIdx % 1000) - 100
				let y = Math.floor(rIdx / 1000) - 100
				let valid: boolean
				if (x < 0 || x >= maxHeight || y < 0 || y >= maxHeight) {
					// Sic: upstream checks both axes against maxHeight.
					valid = false
				} else if (gridCells.has(rIdx)) {
					valid = false
				} else if (cellWidth > 1 || cellHeight > 1) {
					const space = this.findFreeGridSpace(new Point(x, y), gridCells, cellWidth, cellHeight)
					if (cellWidth * cellHeight <= 2) {
						space.left = Math.max(0, space.left)
						space.top = Math.max(0, space.top)
						space.right = Math.min(maxWidth - 1, space.right)
						space.bottom = Math.min(maxHeight - 1, space.bottom)
					}
					const excessWidth = (space.width() + 1) - cellWidth
					const excessHeight = (space.height() + 1) - cellHeight
					valid = excessWidth >= 0 && excessHeight >= 0
					if (valid) {
						x = space.left + rand.Int(excessWidth + 1)
						y = space.top + rand.Int(excessHeight + 1)
						rIdx = getIdx(x, y)
					}
				} else valid = true

				if (valid) {
					r.setPos(x * (ROOM_SIZE - 1), y * (ROOM_SIZE - 1))
					for (const other of placed) {
						if (other.constructor !== r.constructor) continue
						const i = r.intersect(other)
						if (i.width() > 0 || i.height() > 0) { valid = false; break }
					}
				}

				if (valid && r.connect(n)) {
					placed.push(r)
					for (let i = 0; i < cellWidth; i++) for (let j = 0; j < cellHeight; j++) gridCells.set(rIdx + i + j * 1000, r)
				}
			} while (!placed.includes(r))
		}

		Builder.findNeighbours(rooms)
		for (const r of rooms) {
			for (const n of [...r.neigbours]) {
				if (!n.connected.has(r) && rand.Float() < this.extraConnectionChance) r.connect(n)
			}
		}
		return rooms
	}

	/** `GridBuilder.findFreeGridSpace`: grow one side at a time around `start`. */
	findFreeGridSpace(start: Point, collision: Map<number, Room>, maxWidth: number, maxHeight: number): Rect {
		const space = new Rect(start.x, start.y, start.x, start.y)
		const idx = (x: number, y: number) => (x + 100) + 1000 * (y + 100)
		let expanded = true
		while (expanded) {
			expanded = false
			if (space.left > start.x - (maxWidth - 1)) {
				let ok = true
				for (let y = space.top; y <= space.bottom; y++) if (collision.has(idx(space.left - 1, y))) { ok = false; break }
				if (ok) { space.left--; expanded = true }
			}
			if (space.top > start.y - (maxHeight - 1)) {
				let ok = true
				for (let x = space.left; x <= space.right; x++) if (collision.has(idx(x, space.top - 1))) { ok = false; break }
				if (ok) { space.top--; expanded = true }
			}
			if (space.right < start.x + (maxWidth - 1)) {
				let ok = true
				for (let y = space.top; y <= space.bottom; y++) if (collision.has(idx(space.right + 1, y))) { ok = false; break }
				if (ok) { space.right++; expanded = true }
			}
			if (space.bottom < start.y + (maxHeight - 1)) {
				let ok = true
				for (let x = space.left; x <= space.right; x++) if (collision.has(idx(x, space.bottom + 1))) { ok = false; break }
				if (ok) { space.bottom++; expanded = true }
			}
		}
		return space
	}
}
