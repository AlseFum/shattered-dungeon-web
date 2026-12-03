/**
 * Spinner web placement.
 *
 * Pinned source: actors/mobs/Spinner.java L136-L226 (`webPos`, `shootWeb`,
 * `left`/`right`). The web is aimed at the cell the enemy is moving into (or
 * between spinner and enemy when it stands still), then spread to that cell and
 * its two circle-8 neighbours around the enemy.
 *
 * Pure rules only; the caller owns hazards and spending.
 */
import { ballistica, BallisticaFlags, circle8 } from './grid'

export interface SpinnerMapFacts {
	readonly width: number
	readonly height: number
	readonly passable: readonly boolean[]
	readonly solid: readonly boolean[]
	readonly pit: readonly boolean[]
}

function world(map: SpinnerMapFacts) {
	return {
		width: map.width,
		height: map.height,
		passable: map.passable,
		solid: map.solid,
		avoid: map.pit,
		hasChar: () => false,
	}
}

/**
 * `Spinner.webPos()`. `canAttackEnemy` is the spinner's own adjacency check;
 * `fleeing` skips the "don't web a stationary target we are about to hit" rule.
 * Returns -1 when no legal web cell exists.
 */
export function spinnerWebCell(
	map: SpinnerMapFacts,
	mobPos: number,
	enemyPos: number,
	lastEnemyPos: number,
	canAttackEnemy: boolean,
	fleeing: boolean,
): number {
	if (!fleeing && enemyPos === lastEnemyPos && canAttackEnemy) return -1
	const facts = world(map)
	const bolt = lastEnemyPos === enemyPos
		? ballistica(enemyPos, mobPos, BallisticaFlags.WONT_STOP, facts)
		: ballistica(lastEnemyPos, enemyPos, BallisticaFlags.WONT_STOP, facts)
	const path = bolt.path
	let index = 0
	for (let i = 0; i < path.length; i++) {
		if (path[i] === enemyPos) { index = i; break }
	}
	if (path.length <= index + 1) return -1
	const webPos = path[index + 1]
	if (webPos === undefined || webPos === enemyPos) return -1
	const projectile = ballistica(mobPos, webPos, BallisticaFlags.STOP_TARGET | BallisticaFlags.STOP_SOLID, facts)
	if (projectile.collisionPos !== webPos) return -1
	return map.passable[webPos] ? webPos : -1
}

/**
 * `Spinner.shootWeb` cells in application order: `left`, `web`, `right`
 * circle-8 neighbours of the enemy (only passable cells are seeded).
 */
export function spinnerWebCells(map: SpinnerMapFacts, enemyPos: number, webPos: number): number[] {
	const offsets = circle8(map.width)
	const delta = webPos - enemyPos
	let direction = offsets.indexOf(delta)
	if (direction < 0) return []
	const left = (direction + 7) % 8
	const right = (direction + 1) % 8
	return [enemyPos + offsets[left]!, enemyPos + offsets[direction]!, enemyPos + offsets[right]!]
		.filter(cell => map.passable[cell] === true)
}
