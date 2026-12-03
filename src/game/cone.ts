/*
 * Shattered Dungeon Web — port of upstream `mechanics/ConeAOE.java`.
 *
 * Derived from the pinned upstream commit:
 *   core/src/main/java/com/shatteredpixel/shatteredpixeldungeon/mechanics/ConeAOE.java
 *   com/watabou/utils/PointF.java (distance/angle/inter/polar/G2R helpers)
 *   mechanics/Ballistica.java (ray construction; ported in ./grid.ts)
 *
 *
 */

import { ballistica, ballisticaSubPath, type BallisticaResult } from './grid'

const G2R = Math.PI / 180
const A = 180 / Math.PI
const f32 = Math.fround

export interface ConeWorld {
	readonly width: number
	readonly height: number
	readonly passable: readonly boolean[]
	readonly solid: readonly boolean[]
	readonly hasChar?: (cell: number) => boolean
}

export interface ConeAoeResult {
	readonly cells: readonly number[]
	readonly rays: readonly BallisticaResult[]
	readonly outerRays: readonly BallisticaResult[]
}

function cellPoint(cell: number, width: number): { x: number; y: number } {
	return { x: (cell % width) + 0.5, y: Math.floor(cell / width) + 0.5 }
}
function distance(from: { x: number; y: number }, to: { x: number; y: number }): number {
	return Math.sqrt((to.x - from.x) ** 2 + (to.y - from.y) ** 2)
}
function angle(from: { x: number; y: number }, to: { x: number; y: number }): number {
	return Math.atan2(to.y - from.y, to.x - from.x)
}
function gate(min: number, value: number, max: number): number {
	return Math.max(min, Math.min(value, max))
}

/**
 * Upstream `new ConeAOE(core, maxDist, degrees, ballisticaParams)`: an arc of
 * ballisticas from `sourcePos` toward `collisionPos`, with the cone clamped to
 * `maxDist` (true distance) and a half-degree scan of the outer arc.
 */
export function coneAoe(
	source: number,
	collision: number,
	maxDist: number,
	degrees: number,
	ballisticaParams: number,
	world: ConeWorld,
): ConeAoeResult {
	const fromP = cellPoint(source, world.width)
	let toP = cellPoint(collision, world.width)
	const fromToDistance = distance(fromP, toP)
	if (fromToDistance > maxDist && fromToDistance > 0) {
		const factor = maxDist / fromToDistance
		toP = { x: fromP.x + (toP.x - fromP.x) * factor, y: fromP.y + (toP.y - fromP.y) * factor }
	}
	// Bump by 0.5 so the cone reaches the edge of the target cell, not its centre.
	const circleRadius = f32(distance(fromP, toP) + 0.5)
	const initialAngle = angle(fromP, toP) * A

	const targetCells: number[] = []
	const outerCells = new Set<number>()
	const addCell = (x: number, y: number, outer: boolean): number => {
		const pointX = gate(0, Math.floor(x), world.width - 1)
		const pointY = gate(0, Math.floor(y), world.height - 1)
		const cell = pointX + pointY * world.width
		if (!targetCells.includes(cell)) targetCells.push(cell)
		if (outer) outerCells.add(cell)
		return cell
	}
	const scanAt = (degreesAngle: number, radius: number): { x: number; y: number } => {
		const x = fromP.x + Math.cos(degreesAngle * G2R) * radius
		const y = fromP.y + Math.sin(degreesAngle * G2R) * radius
		return { x: x + (fromP.x > x ? 0.5 : -0.5), y: y + (fromP.y > y ? 0.5 : -0.5) }
	}

	for (let a = initialAngle + degrees / 2; a >= initialAngle - degrees / 2; a -= 0.5) {
		const outer = scanAt(a, circleRadius)
		addCell(outer.x, outer.y, true)
		if (circleRadius >= 4) {
			const inner = scanAt(a, circleRadius - 1)
			addCell(inner.x, inner.y, false)
		}
	}

	const cells: number[] = []
	const rays: BallisticaResult[] = []
	const outerRays: BallisticaResult[] = []
	for (const cell of targetCells) {
		const ray = ballistica(source, cell, ballisticaParams, world)
		for (const step of ballisticaSubPath(ray, 1, ray.dist)) if (!cells.includes(step)) cells.push(step)
		rays.push(ray)
		if (outerCells.has(cell)) outerRays.push(ray)
	}
	return { cells, rays, outerRays }
}
