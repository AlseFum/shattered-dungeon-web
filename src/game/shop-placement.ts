/**
 * `ShopRoom.placeItems` clockwise placement, extracted so the CityBoss
 * `ImpShopRoom` can stock itself after the Dwarf King dies (the room is only
 * painted at levelgen time and has no doors to derive an entrance from).
 *
 * Bounds follow upstream `Room`: `right`/`bottom` are the values stored on the
 * room (`Rect` fields), while `width()`/`height()` add one. The walk steps on
 * `left+inset`/`right-inset`, so it always lands one cell inside the room.
 */

export interface ShopBounds {
	readonly left: number
	readonly top: number
	readonly right: number
	readonly bottom: number
}

export interface ShopPoint {
	readonly x: number
	readonly y: number
}

/** `ShopRoom.placeItems`: step the entrance one cell into the room. */
export function shopEntranceInset(bounds: ShopBounds, entrance: ShopPoint): { x: number; y: number } {
	let x = entrance.x
	let y = entrance.y
	if (y === bounds.top) y++
	else if (y === bounds.bottom) y--
	else if (x === bounds.left) x++
	else x--
	return { x, y }
}

/**
 * `ImpShopRoom.entrance()`: a room bundled without connections returns the
 * synthetic door at `((left+right)/2 + 1, bottom-1)`.
 */
export function shopUnconnectedEntrance(bounds: ShopBounds): ShopPoint {
	return { x: Math.trunc((bounds.left + bounds.right) / 2) + 1, y: bounds.bottom - 1 }
}

/**
 * Cells in the exact order `ShopRoom.placeItems` drops them: clockwise from the
 * entrance inset, one ring at a time, stopping when `inset` passes
 * `(min(width, height) - 3) / 2`.
 */
export function shopSpiralPoints(bounds: ShopBounds, entrance: ShopPoint): ShopPoint[] {
	const width = bounds.right - bounds.left + 1
	const height = bounds.bottom - bounds.top + 1
	const insetLimit = (Math.min(width, height) - 3) / 2
	const entry = shopEntranceInset(bounds, entrance)
	const points: ShopPoint[] = []
	let inset = 1
	let current = { x: entry.x, y: entry.y }
	const step = (): void => {
		if (current.x === bounds.left + inset && current.y !== bounds.top + inset) current.y--
		else if (current.y === bounds.top + inset && current.x !== bounds.right - inset) current.x++
		else if (current.x === bounds.right - inset && current.y !== bounds.bottom - inset) current.y++
		else current.x--
	}
	while (points.length < width * height) {
		step()
		if (current.x === entry.x && current.y === entry.y) {
			if (entry.y === bounds.top + inset) entry.y++
			else if (entry.y === bounds.bottom - inset) entry.y--
			if (entry.x === bounds.left + inset) entry.x++
			else if (entry.x === bounds.right - inset) entry.x--
			inset++
			if (inset > insetLimit) break
			current = { x: entry.x, y: entry.y }
			step()
		}
		points.push({ x: current.x, y: current.y })
	}
	return points
}

/** `ShopRoom.placeItems` fallback: interior cells in row-major order. */
export function shopInteriorPoints(bounds: ShopBounds): ShopPoint[] {
	const points: ShopPoint[] = []
	for (let y = bounds.top + 1; y < bounds.bottom; y++) {
		for (let x = bounds.left + 1; x < bounds.right; x++) points.push({ x, y })
	}
	return points
}

/**
 * `CityBossLevel.spawnShop`: the ImpShopRoom grows one row at a time until the
 * 7 interior columns can hold `spacesNeeded` cells.
 */
export function shopGrownBounds(bounds: ShopBounds, spacesNeeded: number): ShopBounds {
	let bottom = bounds.bottom
	while (spacesNeeded >= 7 * (bottom - bounds.top + 1 - 2)) bottom++
	return { ...bounds, bottom }
}