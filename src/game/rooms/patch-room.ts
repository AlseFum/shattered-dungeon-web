/*
 * Shattered Dungeon Web — upstream PatchRoom support for standard rooms.
 *
 * Derived from:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/levels/rooms/standard/PatchRoom.java
 * at the pinned upstream commit.
 *
 */

import { LevelContext, StandardRoom, currentGenerationRandom } from './room'
import { buildDistanceMap, generatePatch, UNREACHABLE } from './patch'

export abstract class PatchRoom extends StandardRoom {
	protected patch: boolean[] = []

	protected abstract fill(): number
	protected abstract clustering(): number
	protected abstract ensurePath(): boolean
	protected abstract cleanEdges(): boolean

	protected setupPatch(level: LevelContext): void {
		let attempts = 0
		if (this.ensurePath()) {
			let fill = this.fill()
			let valid: boolean
			do {
				const patchWidth = this.width() - 2
				const patchHeight = this.height() - 2
				this.patch = generatePatch(currentGenerationRandom(), patchWidth, patchHeight, fill, this.clustering(), true)
				let startPoint = level.pointToCell(this.center())
				for (const door of this.connected.values()) {
					if (!door) continue
					if (door.x === this.left) {
						startPoint = this.xyToPatchCoords(door.x + 1, door.y)
						this.patch[this.xyToPatchCoords(door.x + 1, door.y)] = false
						this.patch[this.xyToPatchCoords(door.x + 2, door.y)] = false
					} else if (door.x === this.right) {
						startPoint = this.xyToPatchCoords(door.x - 1, door.y)
						this.patch[this.xyToPatchCoords(door.x - 1, door.y)] = false
						this.patch[this.xyToPatchCoords(door.x - 2, door.y)] = false
					} else if (door.y === this.top) {
						startPoint = this.xyToPatchCoords(door.x, door.y + 1)
						this.patch[this.xyToPatchCoords(door.x, door.y + 1)] = false
						this.patch[this.xyToPatchCoords(door.x, door.y + 2)] = false
					} else if (door.y === this.bottom) {
						startPoint = this.xyToPatchCoords(door.x, door.y - 1)
						this.patch[this.xyToPatchCoords(door.x, door.y - 1)] = false
						this.patch[this.xyToPatchCoords(door.x, door.y - 2)] = false
					}
				}

				const passable = this.patch.map(value => !value)
				const distance = buildDistanceMap(this.width() - 2, this.height() - 2, startPoint, passable)
				valid = true
				for (let i = 0; i < this.patch.length; i++) {
					if (!this.patch[i] && distance[i] === UNREACHABLE) {
						valid = false
						break
					}
				}
				attempts++
				if (attempts > 100) {
					fill = Math.fround(fill - 0.01)
					attempts = 0
				}
			} while (!valid)
		} else {
			this.patch = generatePatch(
				currentGenerationRandom(),
				this.width() - 2,
				this.height() - 2,
				this.fill(),
				this.clustering(),
				true,
			)
		}
		if (this.cleanEdges()) this.cleanDiagonalEdges()
	}

	protected fillPatch(level: LevelContext, terrain: number): void {
		for (let y = this.top + 1; y < this.bottom; y++) {
			for (let x = this.left + 1; x < this.right; x++) {
				if (this.patch[this.xyToPatchCoords(x, y)]) {
					level.map[y * level.width + x] = terrain
				}
			}
		}
	}

	protected cleanDiagonalEdges(): void {
		if (!this.patch.length) return
		const pWidth = this.width() - 2
		for (let i = 0; i < this.patch.length - pWidth; i++) {
			if (!this.patch[i]) continue
			if (i % pWidth !== 0) {
				if (this.patch[i - 1 + pWidth] && !(this.patch[i - 1] || this.patch[i + pWidth])) {
					this.patch[i - 1 + pWidth] = false
				}
			}
			if ((i + 1) % pWidth !== 0) {
				if (this.patch[i + 1 + pWidth] && !(this.patch[i + 1] || this.patch[i + pWidth])) {
					this.patch[i + 1 + pWidth] = false
				}
			}
		}
	}

	protected xyToPatchCoords(x: number, y: number): number {
		return x - this.left - 1 + (y - this.top - 1) * (this.width() - 2)
	}
}
