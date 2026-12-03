/*
 * Shattered Dungeon Web — upstream builder port for Sewer/SewerBoss levels.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/builders/Builder.java
 *   .../RegularBuilder.java, LoopBuilder.java, FigureEightBuilder.java,
 *   .../LineBuilder.java, BranchesBuilder.java
 * at the pinned upstream commit.
 *
 *
 * adjacency/placement semantics as upstream. GridBuilder is not used by any
 * level in the 1–5 slice and is intentionally not ported here.
 */

import {
	Point,
	PointF,
	Rect,
	f32,
	f32Add,
	f32Div,
	f32Mul,
	f32Sub,
	javaRound,
} from './geometry'
import {
	ConnectionRoom,
	Room,
	SecretRoom,
	StandardRoom,
	currentGenerationRandom,
} from './room'

const A = 180 / Math.PI

export function angleBetweenPoints(from: PointF, to: PointF): number {
	const m = (to.y - from.y) / (to.x - from.x)
	let angle = f32(A * (Math.atan(m) + Math.PI / 2.0))
	if (from.x > to.x) angle = f32(angle - 180)
	return angle
}

export function angleBetweenRooms(from: Room, to: Room): number {
	const fromCenter = new PointF(f32Div(from.left + from.right, 2), f32Div(from.top + from.bottom, 2))
	const toCenter = new PointF(f32Div(to.left + to.right, 2), f32Div(to.top + to.bottom, 2))
	return angleBetweenPoints(fromCenter, toCenter)
}

export abstract class Builder {
	/** Installed by the level generator; upstream calls `ConnectionRoom.createRoom()`. */
	connectionRoomFactory: (() => ConnectionRoom) | null = null
	mazeConnectionRoomFactory: (() => ConnectionRoom) | null = null

	abstract build(rooms: Room[]): Room[] | null

	protected static findNeighbours(rooms: Room[]): void {
		for (let i = 0; i < rooms.length - 1; i++) {
			for (let j = i + 1; j < rooms.length; j++) {
				rooms[i]!.addNeigbour(rooms[j]!)
			}
		}
	}

	protected static findFreeSpace(start: Point, collision: Room[], maxSize: number): Rect {
		const space = new Rect(start.x - maxSize, start.y - maxSize, start.x + maxSize, start.y + maxSize)
		const colliding = [...collision]
		do {
			for (let i = colliding.length - 1; i >= 0; i--) {
				const room = colliding[i]!
				if (
					room.isEmpty() ||
					Math.max(space.left, room.left) >= Math.min(space.right, room.right) ||
					Math.max(space.top, room.top) >= Math.min(space.bottom, room.bottom)
				) {
					colliding.splice(i, 1)
				}
			}

			let closestRoom: Room | null = null
			let closestDiff = 2147483647
			let inside: boolean
			const curDiff = new Point()
			for (const curRoom of colliding) {
				curDiff.x = 0
				curDiff.y = 0
				inside = true

				if (start.x <= curRoom.left) {
					inside = false
					curDiff.x = curRoom.left - start.x
				} else if (start.x >= curRoom.right) {
					inside = false
					curDiff.x = start.x - curRoom.right
				}

				if (start.y <= curRoom.top) {
					inside = false
					curDiff.y = curRoom.top - start.y
				} else if (start.y >= curRoom.bottom) {
					inside = false
					curDiff.y = start.y - curRoom.bottom
				}

				if (inside) {
					space.set(start.x, start.y, start.x, start.y)
					return space
				}

				if (curDiff.length() < closestDiff) {
					closestDiff = curDiff.length()
					closestRoom = curRoom
				}
			}

			let wDiff: number
			let hDiff: number
			if (closestRoom) {
				wDiff = 2147483647
				if (closestRoom.left >= start.x) {
					wDiff = (space.right - closestRoom.left) * (space.height() + 1)
				} else if (closestRoom.right <= start.x) {
					wDiff = (closestRoom.right - space.left) * (space.height() + 1)
				}

				hDiff = 2147483647
				if (closestRoom.top >= start.y) {
					hDiff = (space.bottom - closestRoom.top) * (space.width() + 1)
				} else if (closestRoom.bottom <= start.y) {
					hDiff = (closestRoom.bottom - space.top) * (space.width() + 1)
				}

				if (wDiff < hDiff || (wDiff === hDiff && currentGenerationRandom().Int(2) === 0)) {
					if (closestRoom.left >= start.x && closestRoom.left < space.right) space.right = closestRoom.left
					if (closestRoom.right <= start.x && closestRoom.right > space.left) space.left = closestRoom.right
				} else {
					if (closestRoom.top >= start.y && closestRoom.top < space.bottom) space.bottom = closestRoom.top
					if (closestRoom.bottom <= start.y && closestRoom.bottom > space.top) space.top = closestRoom.bottom
				}
				colliding.splice(colliding.indexOf(closestRoom), 1)
			} else {
				colliding.length = 0
			}
		} while (colliding.length > 0)
		return space
	}

	/**
	 * Exact upstream `placeRoom`. Returns the angle between the placed room and
	 * its predecessor, or -1 on failure.
	 */
	protected static placeRoom(collision: Room[], prev: Room, next: Room, angleInput: number): number {
		let angle = f32(angleInput % 360)
		if (angle < 0) angle = f32(angle + 360)

		const prevCenter = new PointF(f32Div(prev.left + prev.right, 2), f32Div(prev.top + prev.bottom, 2))

		const m = Math.tan(angle / A + Math.PI / 2.0)
		const b = prevCenter.y - m * prevCenter.x

		let start: Point
		let direction: number
		if (Math.abs(m) >= 1) {
			if (angle < 90 || angle > 270) {
				direction = Room.TOP
				start = new Point(javaRound((prev.top - b) / m), prev.top)
			} else {
				direction = Room.BOTTOM
				start = new Point(javaRound((prev.bottom - b) / m), prev.bottom)
			}
		} else {
			if (angle < 180) {
				direction = Room.RIGHT
				start = new Point(prev.right, javaRound(m * prev.right + b))
			} else {
				direction = Room.LEFT
				start = new Point(prev.left, javaRound(m * prev.left + b))
			}
		}

		if (direction === Room.TOP || direction === Room.BOTTOM) {
			start.x = Math.max(prev.left + 1, Math.min(start.x, prev.right - 1))
		} else {
			start.y = Math.max(prev.top + 1, Math.min(start.y, prev.bottom - 1))
		}

		const space = Builder.findFreeSpace(start, collision, Math.max(next.maxWidth(), next.maxHeight()))
		if (!next.setSizeWithLimit(space.width() + 1, space.height() + 1)) {
			return -1
		}

		if (direction === Room.TOP) {
			const targetCenterY = f32Sub(prev.top, f32Div(next.height() - 1, 2))
			const targetCenterX = f32((targetCenterY - b) / m)
			next.setPos(
				javaRound(f32Sub(targetCenterX, f32Div(next.width() - 1, 2))),
				prev.top - (next.height() - 1),
			)
		} else if (direction === Room.BOTTOM) {
			const targetCenterY = f32Add(prev.bottom, f32Div(next.height() - 1, 2))
			const targetCenterX = f32((targetCenterY - b) / m)
			next.setPos(
				javaRound(f32Sub(targetCenterX, f32Div(next.width() - 1, 2))),
				prev.bottom,
			)
		} else if (direction === Room.RIGHT) {
			const targetCenterX = f32Add(prev.right, f32Div(next.width() - 1, 2))
			const targetCenterY = f32(m * targetCenterX + b)
			next.setPos(
				prev.right,
				javaRound(f32Sub(targetCenterY, f32Div(next.height() - 1, 2))),
			)
		} else {
			const targetCenterX = f32Sub(prev.left, f32Div(next.width() - 1, 2))
			const targetCenterY = f32(m * targetCenterX + b)
			next.setPos(
				prev.left - (next.width() - 1),
				javaRound(f32Sub(targetCenterY, f32Div(next.height() - 1, 2))),
			)
		}

		if (direction === Room.TOP || direction === Room.BOTTOM) {
			if (next.right < prev.left + 2) next.shift(prev.left + 2 - next.right, 0)
			else if (next.left > prev.right - 2) next.shift(prev.right - 2 - next.left, 0)

			if (next.right > space.right) next.shift(space.right - next.right, 0)
			else if (next.left < space.left) next.shift(space.left - next.left, 0)
		} else {
			if (next.bottom < prev.top + 2) next.shift(0, prev.top + 2 - next.bottom)
			else if (next.top > prev.bottom - 2) next.shift(0, prev.bottom - 2 - next.top)

			if (next.bottom > space.bottom) next.shift(0, space.bottom - next.bottom)
			else if (next.top < space.top) next.shift(0, space.top - next.top)
		}

		if (next.connect(prev)) {
			return angleBetweenRooms(prev, next)
		}
		return -1
	}
}

export abstract class RegularBuilder extends Builder {
	protected pathVariance = 45
	protected pathLength = 0.25
	protected pathLenJitterChances: readonly number[] = [0, 0, 0, 1]
	protected pathTunnelChances: readonly number[] = [2, 2, 1]
	protected branchTunnelChances: readonly number[] = [1, 1, 0]
	protected extraConnectionChance = 0.30

	protected entrance: Room | null = null
	protected exit: Room | null = null
	protected mainPathRooms: Room[] = []
	protected multiConnections: Room[] = []
	protected singleConnections: Room[] = []

	setPathVariance(variance: number): this {
		this.pathVariance = variance
		return this
	}

	setPathLength(length: number, jitter: readonly number[]): this {
		this.pathLength = length
		this.pathLenJitterChances = [...jitter]
		return this
	}

	setTunnelLength(path: readonly number[], branch: readonly number[]): this {
		this.pathTunnelChances = [...path]
		this.branchTunnelChances = [...branch]
		return this
	}

	setExtraConnectionChance(chance: number): this {
		this.extraConnectionChance = chance
		return this
	}

	protected setupRooms(rooms: Room[]): void {
		for (const r of rooms) r.setEmpty()

		this.entrance = null
		this.exit = null
		this.mainPathRooms = []
		this.singleConnections = []
		this.multiConnections = []

		for (const r of rooms) {
			if (r.isEntrance()) {
				this.entrance = r
			} else if (r.isExit()) {
				this.exit = r
			} else if (r.maxConnections(Room.ALL) > 1) {
				this.multiConnections.push(r)
			} else if (r.maxConnections(Room.ALL) === 1) {
				this.singleConnections.push(r)
			}
		}

		this.weightRooms(this.multiConnections)
		currentGenerationRandom().shuffle(this.multiConnections)
		this.multiConnections = [...new Set(this.multiConnections)]
		currentGenerationRandom().shuffle(this.multiConnections)

		let roomsOnMainPath =
			Math.trunc(this.multiConnections.length * this.pathLength) +
			currentGenerationRandom().chances(this.pathLenJitterChances)

		while (roomsOnMainPath > 0 && this.multiConnections.length > 0) {
			const r = this.multiConnections.shift()!
			if (r instanceof StandardRoom) {
				roomsOnMainPath -= r.sizeFactor()
			} else {
				roomsOnMainPath--
			}
			this.mainPathRooms.push(r)
		}
	}

	protected weightRooms(rooms: Room[]): void {
		for (const r of [...rooms]) {
			if (r instanceof StandardRoom) {
				for (let i = 1; i < r.connectionWeight(); i++) rooms.push(r)
			}
		}
	}

	protected createBranches(
		rooms: Room[],
		branchable: Room[],
		roomsToBranch: Room[],
		connChancesInput: readonly number[],
	): boolean {
		let i = 0
		let angle: number
		let tries: number
		let curr: Room
		const connectingRoomsThisBranch: Room[] = []
		let failedBranchAttempts = 0
		const connectionChances = [...connChancesInput]

		while (i < roomsToBranch.length) {
			if (failedBranchAttempts > 100) return false

			const r = roomsToBranch[i]!
			connectingRoomsThisBranch.length = 0

			do {
				curr = currentGenerationRandom().element(branchable)
			} while (r instanceof SecretRoom && curr instanceof ConnectionRoom)

			let connectingRooms = currentGenerationRandom().chances(connectionChances)
			if (connectingRooms === -1) {
				connectionChances.length = 0
				connectionChances.push(...connChancesInput)
				connectingRooms = currentGenerationRandom().chances(connectionChances)
			}
			if (connectingRooms < 0) throw new Error('builder could not select a tunnel count')
			connectionChances[connectingRooms] = (connectionChances[connectingRooms] ?? 0) - 1

			for (let j = 0; j < connectingRooms; j++) {
				const t = this.createConnectionRoom(r)
				tries = 3
				do {
					angle = Builder.placeRoom(rooms, curr, t, this.randomBranchAngle(curr))
					tries--
				} while (angle === -1 && tries > 0)

				if (angle === -1) {
					t.clearConnections()
					for (const c of connectingRoomsThisBranch) {
						c.clearConnections()
						removeRoom(rooms, c)
					}
					connectingRoomsThisBranch.length = 0
					break
				} else {
					connectingRoomsThisBranch.push(t)
					rooms.push(t)
				}
				curr = t
			}

			if (connectingRoomsThisBranch.length !== connectingRooms) {
				failedBranchAttempts++
				continue
			}

			tries = 10
			do {
				angle = Builder.placeRoom(rooms, curr, r, this.randomBranchAngle(curr))
				tries--
			} while (angle === -1 && tries > 0)

			if (angle === -1) {
				r.clearConnections()
				for (const t of connectingRoomsThisBranch) {
					t.clearConnections()
					removeRoom(rooms, t)
				}
				connectingRoomsThisBranch.length = 0
				failedBranchAttempts++
				continue
			}

			for (const connectingRoom of connectingRoomsThisBranch) {
				if (currentGenerationRandom().Int(3) <= 1) branchable.push(connectingRoom)
			}
			if (r.maxConnections(Room.ALL) > 1 && currentGenerationRandom().Int(3) === 0) {
				if (r instanceof StandardRoom) {
					for (let j = 0; j < r.connectionWeight(); j++) branchable.push(r)
				} else {
					branchable.push(r)
				}
			}

			i++
		}
		return true
	}

	private createConnectionRoom(branchRoot: Room): ConnectionRoom {
		if (branchRoot instanceof SecretRoom) {
			if (!this.mazeConnectionRoomFactory) throw new Error('maze connection factory is not installed')
			return this.mazeConnectionRoomFactory()
		}
		if (!this.connectionRoomFactory) throw new Error('connection room factory is not installed')
		return this.connectionRoomFactory()
	}

	protected randomBranchAngle(_r: Room): number {
		return currentGenerationRandom().Float(360)
	}

	protected addExtraConnections(rooms: Room[]): void {
		Builder.findNeighbours(rooms)
		for (const r of rooms) {
			for (const n of [...r.neigbours]) {
				if (!n.connected.has(r) && currentGenerationRandom().Float() < this.extraConnectionChance) {
					r.connect(n)
				}
			}
		}
	}
}

function removeRoom(rooms: Room[], room: Room): void {
	const index = rooms.indexOf(room)
	if (index >= 0) rooms.splice(index, 1)
}

export class LoopBuilder extends RegularBuilder {
	private curveExponent = 0
	private curveIntensity = 1
	private curveOffset = 0
	private loopCenter: PointF | null = null

	setLoopShape(exponent: number, intensity: number, offset: number): this {
		this.curveExponent = Math.abs(exponent)
		this.curveIntensity = f32(intensity % 1)
		this.curveOffset = f32(offset % 0.5)
		return this
	}

	private targetAngle(percentAlongInput: number): number {
		const percentAlong = f32(percentAlongInput + this.curveOffset)
		const equation = this.curveIntensity * this.curveEquation(percentAlong)
		const linear = f32Mul(f32Sub(1, this.curveIntensity), percentAlong)
		return f32Mul(360, f32(equation + linear - this.curveOffset))
	}

	private curveEquation(x: number): number {
		return (
			Math.pow(4, 2 * this.curveExponent) *
				Math.pow((x % 0.5) - 0.25, 2 * this.curveExponent + 1) +
			0.25 +
			0.5 * Math.floor(2 * x)
		)
	}

	build(rooms: Room[]): Room[] | null {
		this.setupRooms(rooms)
		if (!this.entrance) return null

		this.entrance.setSize()
		this.entrance.setPos(0, 0)

		const startAngle = currentGenerationRandom().Float(0, 360)
		this.mainPathRooms.unshift(this.entrance)
		if (this.exit) this.mainPathRooms.splice(Math.trunc((this.mainPathRooms.length + 1) / 2), 0, this.exit)

		const loop: Room[] = []
		const pathTunnels = [...this.pathTunnelChances]
		for (const r of this.mainPathRooms) {
			loop.push(r)
			let tunnels = currentGenerationRandom().chances(pathTunnels)
			if (tunnels === -1) {
				pathTunnels.length = 0
				pathTunnels.push(...this.pathTunnelChances)
				tunnels = currentGenerationRandom().chances(pathTunnels)
			}
			if (tunnels < 0) throw new Error('loop builder tunnel selection failed')
			pathTunnels[tunnels] = (pathTunnels[tunnels] ?? 0) - 1
			for (let j = 0; j < tunnels; j++) loop.push(this.connectionRoomFactory!())
		}

		let prev: Room = this.entrance
		for (let i = 1; i < loop.length; i++) {
			const r = loop[i]!
			const targetAngle = f32Add(startAngle, this.targetAngle(f32(i / loop.length)))
			if (Builder.placeRoom(rooms, prev, r, targetAngle) !== -1) {
				prev = r
				if (!rooms.includes(prev)) rooms.push(prev)
			} else {
				return null
			}
		}

		while (!prev.connect(this.entrance)) {
			const c = this.connectionRoomFactory!()
			if (Builder.placeRoom(loop, prev, c, angleBetweenRooms(prev, this.entrance)) === -1) {
				return null
			}
			loop.push(c)
			rooms.push(c)
			prev = c
		}

		this.loopCenter = new PointF()
		for (const r of loop) {
			this.loopCenter.x = f32Add(this.loopCenter.x, f32Div(r.left + r.right, 2))
			this.loopCenter.y = f32Add(this.loopCenter.y, f32Div(r.top + r.bottom, 2))
		}
		this.loopCenter.x = f32Div(this.loopCenter.x, loop.length)
		this.loopCenter.y = f32Div(this.loopCenter.y, loop.length)

		const branchable = [...loop]
		const roomsToBranch = [...this.multiConnections, ...this.singleConnections]
		this.weightRooms(branchable)
		if (!this.createBranches(rooms, branchable, roomsToBranch, this.branchTunnelChances)) return null

		this.addExtraConnections(rooms)
		return rooms
	}

	protected override randomBranchAngle(r: Room): number {
		if (!this.loopCenter) return super.randomBranchAngle(r)
		let toCenter = angleBetweenPoints(
			new PointF(f32Div(r.left + r.right, 2), f32Div(r.top + r.bottom, 2)),
			this.loopCenter,
		)
		if (toCenter < 0) toCenter = f32(toCenter + 360)
		let currAngle = currentGenerationRandom().Float(360)
		for (let i = 0; i < 4; i++) {
			const newAngle = currentGenerationRandom().Float(360)
			if (Math.abs(toCenter - newAngle) < Math.abs(toCenter - currAngle)) currAngle = newAngle
		}
		return currAngle
	}
}

export class FigureEightBuilder extends RegularBuilder {
	private curveExponent = 0
	private curveIntensity = 1
	private curveOffset = 0
	private landmarkRoom: Room | null = null
	private firstLoop: Room[] = []
	private secondLoop: Room[] = []
	private firstLoopCenter: PointF | null = null
	private secondLoopCenter: PointF | null = null

	setLoopShape(exponent: number, intensity: number, offset: number): this {
		this.curveExponent = Math.abs(exponent)
		this.curveIntensity = f32(intensity % 1)
		this.curveOffset = f32(offset % 0.5)
		return this
	}

	setLandmarkRoom(room: Room): this {
		this.landmarkRoom = room
		return this
	}

	private targetAngle(percentAlongInput: number): number {
		const percentAlong = f32(percentAlongInput + this.curveOffset)
		const equation = this.curveIntensity * this.curveEquation(percentAlong)
		const linear = f32Mul(f32Sub(1, this.curveIntensity), percentAlong)
		return f32Mul(360, f32(equation + linear - this.curveOffset))
	}

	private curveEquation(x: number): number {
		return (
			Math.pow(4, 2 * this.curveExponent) *
				Math.pow((x % 0.5) - 0.25, 2 * this.curveExponent + 1) +
			0.25 +
			0.5 * Math.floor(2 * x)
		)
	}

	build(rooms: Room[]): Room[] | null {
		this.setupRooms(rooms)
		if (!this.landmarkRoom) {
			for (const r of this.mainPathRooms) {
				if (
					r.maxConnections(Room.ALL) >= 4 &&
					(!this.landmarkRoom ||
						this.landmarkRoom.minWidth() * this.landmarkRoom.minHeight() <
							r.minWidth() * r.minHeight())
				) {
					this.landmarkRoom = r
				}
			}
			if (this.multiConnections.length > 0) this.mainPathRooms.push(this.multiConnections.shift()!)
		}
		if (!this.landmarkRoom) return null
		this.mainPathRooms = this.mainPathRooms.filter(r => r !== this.landmarkRoom)
		this.multiConnections = this.multiConnections.filter(r => r !== this.landmarkRoom)

		const startAngle = currentGenerationRandom().Float(0, 360)

		let roomsOnFirstLoop = Math.trunc(this.mainPathRooms.length / 2)
		if (this.mainPathRooms.length % 2 === 1) roomsOnFirstLoop += currentGenerationRandom().Int(2)

		const roomsToLoop = [...this.mainPathRooms]
		const firstLoopTemp: Room[] = [this.landmarkRoom]
		for (let i = 0; i < roomsOnFirstLoop; i++) firstLoopTemp.push(roomsToLoop.shift()!)
		firstLoopTemp.splice(Math.trunc((firstLoopTemp.length + 1) / 2), 0, this.entrance!)

		const pathTunnels = [...this.pathTunnelChances]
		this.firstLoop = []
		for (const r of firstLoopTemp) {
			this.firstLoop.push(r)
			let tunnels = currentGenerationRandom().chances(pathTunnels)
			if (tunnels === -1) {
				pathTunnels.length = 0
				pathTunnels.push(...this.pathTunnelChances)
				tunnels = currentGenerationRandom().chances(pathTunnels)
			}
			if (tunnels < 0) throw new Error('figure-eight builder tunnel selection failed')
			pathTunnels[tunnels] = (pathTunnels[tunnels] ?? 0) - 1
			for (let j = 0; j < tunnels; j++) this.firstLoop.push(this.connectionRoomFactory!())
		}

		const secondLoopTemp: Room[] = [this.landmarkRoom, ...roomsToLoop]
		if (this.exit) secondLoopTemp.splice(Math.trunc((secondLoopTemp.length + 1) / 2), 0, this.exit)
		this.secondLoop = []
		for (const r of secondLoopTemp) {
			this.secondLoop.push(r)
			let tunnels = currentGenerationRandom().chances(pathTunnels)
			if (tunnels === -1) {
				pathTunnels.length = 0
				pathTunnels.push(...this.pathTunnelChances)
				tunnels = currentGenerationRandom().chances(pathTunnels)
			}
			if (tunnels < 0) throw new Error('figure-eight builder tunnel selection failed')
			pathTunnels[tunnels] = (pathTunnels[tunnels] ?? 0) - 1
			for (let j = 0; j < tunnels; j++) this.secondLoop.push(this.connectionRoomFactory!())
		}

		this.landmarkRoom.setSize()
		this.landmarkRoom.setPos(0, 0)

		let prev: Room = this.landmarkRoom
		for (let i = 1; i < this.firstLoop.length; i++) {
			const r = this.firstLoop[i]!
			const targetAngle = f32Add(startAngle, this.targetAngle(f32(i / this.firstLoop.length)))
			if (Builder.placeRoom(rooms, prev, r, targetAngle) !== -1) {
				prev = r
				if (!rooms.includes(prev)) rooms.push(prev)
			} else {
				return null
			}
		}

		while (!prev.connect(this.landmarkRoom)) {
			const c = this.connectionRoomFactory!()
			if (Builder.placeRoom(rooms, prev, c, angleBetweenRooms(prev, this.landmarkRoom)) === -1) {
				return null
			}
			this.firstLoop.push(c)
			rooms.push(c)
			prev = c
		}

		prev = this.landmarkRoom
		const secondStartAngle = f32(startAngle + 180)
		for (let i = 1; i < this.secondLoop.length; i++) {
			const r = this.secondLoop[i]!
			const targetAngle = f32Add(secondStartAngle, this.targetAngle(f32(i / this.secondLoop.length)))
			if (Builder.placeRoom(rooms, prev, r, targetAngle) !== -1) {
				prev = r
				if (!rooms.includes(prev)) rooms.push(prev)
			} else {
				return null
			}
		}

		while (!prev.connect(this.landmarkRoom)) {
			const c = this.connectionRoomFactory!()
			if (Builder.placeRoom(rooms, prev, c, angleBetweenRooms(prev, this.landmarkRoom)) === -1) {
				return null
			}
			this.secondLoop.push(c)
			rooms.push(c)
			prev = c
		}

		this.firstLoopCenter = new PointF()
		for (const r of this.firstLoop) {
			this.firstLoopCenter.x = f32Add(this.firstLoopCenter.x, f32Div(r.left + r.right, 2))
			this.firstLoopCenter.y = f32Add(this.firstLoopCenter.y, f32Div(r.top + r.bottom, 2))
		}
		this.firstLoopCenter.x = f32Div(this.firstLoopCenter.x, this.firstLoop.length)
		this.firstLoopCenter.y = f32Div(this.firstLoopCenter.y, this.firstLoop.length)

		this.secondLoopCenter = new PointF()
		for (const r of this.secondLoop) {
			this.secondLoopCenter.x = f32Add(this.secondLoopCenter.x, f32Div(r.left + r.right, 2))
			this.secondLoopCenter.y = f32Add(this.secondLoopCenter.y, f32Div(r.top + r.bottom, 2))
		}
		this.secondLoopCenter.x = f32Div(this.secondLoopCenter.x, this.secondLoop.length)
		this.secondLoopCenter.y = f32Div(this.secondLoopCenter.y, this.secondLoop.length)

		const branchable = [...this.firstLoop, ...this.secondLoop]
		const landmarkIndex = branchable.indexOf(this.landmarkRoom)
		if (landmarkIndex >= 0) branchable.splice(landmarkIndex, 1)

		const roomsToBranch = [...this.multiConnections, ...this.singleConnections]
		this.weightRooms(branchable)
		if (!this.createBranches(rooms, branchable, roomsToBranch, this.branchTunnelChances)) return null

		this.addExtraConnections(rooms)
		return rooms
	}

	protected override randomBranchAngle(r: Room): number {
		const center = this.firstLoop.includes(r) ? this.firstLoopCenter : this.secondLoopCenter
		if (!center) return super.randomBranchAngle(r)
		let toCenter = angleBetweenPoints(
			new PointF(f32Div(r.left + r.right, 2), f32Div(r.top + r.bottom, 2)),
			center,
		)
		if (toCenter < 0) toCenter = f32(toCenter + 360)
		let currAngle = currentGenerationRandom().Float(360)
		for (let i = 0; i < 4; i++) {
			const newAngle = currentGenerationRandom().Float(360)
			if (Math.abs(toCenter - newAngle) < Math.abs(toCenter - currAngle)) currAngle = newAngle
		}
		return currAngle
	}
}

export class LineBuilder extends RegularBuilder {
	build(rooms: Room[]): Room[] | null {
		this.setupRooms(rooms)
		if (!this.entrance) return null

		const direction = currentGenerationRandom().Float(0, 360)
		const branchable: Room[] = []

		this.entrance.setSize()
		this.entrance.setPos(0, 0)

		this.mainPathRooms.unshift(this.entrance)
		if (this.exit) this.mainPathRooms.push(this.exit)

		let prev: Room = this.entrance

		const pathTunnels = [...this.pathTunnelChances]
		for (let i = 1; i < this.mainPathRooms.length; i++) {
			const r = this.mainPathRooms[i]!
			let tunnels = currentGenerationRandom().chances(pathTunnels)
			if (tunnels === -1) {
				pathTunnels.length = 0
				pathTunnels.push(...this.pathTunnelChances)
				tunnels = currentGenerationRandom().chances(pathTunnels)
			}
			if (tunnels < 0) throw new Error('line builder tunnel selection failed')
			pathTunnels[tunnels] = (pathTunnels[tunnels] ?? 0) - 1
			for (let j = 0; j < tunnels; j++) {
				const t = this.connectionRoomFactory!()
				Builder.placeRoom(rooms, prev, t, f32Add(direction, currentGenerationRandom().Float(-this.pathVariance, this.pathVariance)))
				branchable.push(t)
				rooms.push(t)
				prev = t
			}
			Builder.placeRoom(rooms, prev, r, f32Add(direction, currentGenerationRandom().Float(-this.pathVariance, this.pathVariance)))
			branchable.push(r)
			prev = r
		}

		const roomsToBranch = [...this.multiConnections, ...this.singleConnections]
		this.weightRooms(branchable)
		if (!this.createBranches(rooms, branchable, roomsToBranch, this.branchTunnelChances)) return null

		this.addExtraConnections(rooms)
		return rooms
	}
}

export class BranchesBuilder extends RegularBuilder {
	build(rooms: Room[]): Room[] | null {
		this.setupRooms(rooms)
		if (!this.entrance) return null

		const branchable: Room[] = []
		this.entrance.setSize()
		this.entrance.setPos(0, 0)
		branchable.push(this.entrance)

		const mainBranchRooms = Math.max(currentGenerationRandom().Int(2, 3), this.mainPathRooms.length)
		const pathTunnels = [...this.pathTunnelChances]
		for (let i = 1; i < mainBranchRooms; i++) {
			let prev: Room = this.entrance
			const r = this.mainPathRooms[0]
			if (!r) break

			let tunnels = currentGenerationRandom().chances(pathTunnels)
			if (tunnels === -1) {
				pathTunnels.length = 0
				pathTunnels.push(...this.pathTunnelChances)
				tunnels = currentGenerationRandom().chances(pathTunnels)
			}
			if (tunnels < 0) throw new Error('branches builder tunnel selection failed')
			pathTunnels[tunnels] = (pathTunnels[tunnels] ?? 0) - 1

			for (let j = 0; j < tunnels; j++) {
				const t = this.connectionRoomFactory!()
				let result: number
				do {
					result = Builder.placeRoom(rooms, prev, t, currentGenerationRandom().Float(360))
				} while (result === -1)
				branchable.push(t)
				rooms.push(t)
				prev = t
			}

			let result: number
			do {
				result = Builder.placeRoom(rooms, prev, r, currentGenerationRandom().Float(360))
			} while (result === -1)
			branchable.push(r)
			removeRoom(this.mainPathRooms, r)
		}

		const roomsToBranch = [...this.mainPathRooms, ...this.multiConnections, ...(this.exit ? [this.exit] : []), ...this.singleConnections]
		if (!this.createBranches(rooms, branchable, roomsToBranch, this.branchTunnelChances)) return null

		this.addExtraConnections(rooms)
		return rooms
	}

	protected override randomBranchAngle(r: Room): number {
		if (!this.entrance) return super.randomBranchAngle(r)
		const entranceCenter = new PointF(this.entrance.center())
		let toCenter = angleBetweenPoints(
			new PointF(f32Div(r.left + r.right, 2), f32Div(r.top + r.bottom, 2)),
			entranceCenter,
		)
		if (toCenter < 0) toCenter = f32(toCenter + 360)
		let currAngle = currentGenerationRandom().Float(360)
		for (let i = 0; i < 4; i++) {
			const newAngle = currentGenerationRandom().Float(360)
			if (Math.abs(toCenter - newAngle) < Math.abs(toCenter - currAngle)) currAngle = newAngle
		}
		return currAngle
	}
}

/** Exposed for tests that need an independent reference of the angle helper. */
export const builderMath = Object.freeze({ angleBetweenPoints, angleBetweenRooms })
