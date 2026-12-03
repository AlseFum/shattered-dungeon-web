/**
 * `actors/mobs/npcs/VaultSentry.java` at the pinned commit, as pure rules.
 *
 * The sentry cycles through `scanDirs` one entry per `act()`, projecting a
 * ballistica cone and zapping every ALLY character it sees inside its own FOV
 * and the hero's FOV. Recently zapped characters take the reduced roll. The
 * engine owns scheduling, field of view and damage application; this module
 * owns the draw order and the cooldown/direction state machine.
 */
import { coneAoe } from './cone'
import { ballistica } from './grid'

export const VAULT_SENTRY_ACTOR_TYPE_ID = 'mob:vault-sentry' as const
/** `Ballistica.STOP_SOLID | Ballistica.STOP_TARGET`. */
const CONE_FLAGS = 0x1 | 0x2
/** `Ballistica.WONT_STOP`. */
const WONT_STOP = 0

export interface VaultSentryWorld {
	readonly width: number
	readonly height: number
	readonly passable: readonly boolean[]
	readonly solid: readonly boolean[]
}

export interface VaultSentryChar {
	readonly id: number
	readonly cell: number
	readonly alignment: string
	readonly invisible: number
}

export interface VaultSentryState {
	readonly pos: number
	readonly scanDirs: readonly (readonly number[])[]
	readonly scanDirIdx: number
	readonly scanLength: number
	readonly scanWidth: number
	readonly curCooldown: number
	readonly afterScanCooldown: number
	readonly scansAfterCooldown: number
	readonly scansMade: number
	readonly recentZaps: readonly number[]
	readonly giveWarning: boolean
}

export interface VaultSentryInput {
	readonly state: VaultSentryState
	readonly world: VaultSentryWorld
	/** The sentry's own `Char.fieldOfView`. */
	readonly sentryFov: readonly boolean[]
	/** `Dungeon.level.heroFOV`. */
	readonly heroFov: readonly boolean[]
	readonly chars: readonly VaultSentryChar[]
	readonly rng: { NormalIntRange(min: number, max: number): number }
}

export interface VaultSentryZap {
	readonly charId: number
	readonly damage: number
}

export interface VaultSentryResult {
	readonly state: VaultSentryState
	readonly zaps: readonly VaultSentryZap[]
	/** Whether any scanned cell was visible to both the sentry and the hero. */
	readonly sawHero: boolean
	/** Cells the warning pass highlighted (`giveWarning` only). */
	readonly warnedCells: readonly number[]
}

function scanCells(input: VaultSentryInput, target: number): number[] {
	const world = input.world
	const aim = ballistica(input.state.pos, target, WONT_STOP, {
		width: world.width, height: world.height, passable: world.passable, solid: world.solid,
	})
	const cone = coneAoe(
		input.state.pos, target, input.state.scanLength, input.state.scanWidth, CONE_FLAGS,
		{ width: world.width, height: world.height, passable: world.passable, solid: world.solid },
	)
	const cells = [...cone.cells]
	// `if (scan.cells.isEmpty() && aim.path.size() >= 2) add(aim.path.get(1))`.
	if (cells.length === 0 && aim.path.length >= 2) cells.push(aim.path[1]!)
	return cells
}

/** One `VaultSentry.act()` (scheduling and `spend(TICK)` stay in the engine). */
export function vaultSentryAct(input: VaultSentryInput): VaultSentryResult {
	const s = input.state
	const dirs = s.scanDirs[s.scanDirIdx] ?? []
	const zaps: VaultSentryZap[] = []
	const curZaps: number[] = []
	let sawHero = false
	const cooldown = s.curCooldown - 1
	let curCooldown = cooldown
	let scanDirIdx = s.scanDirIdx
	let scansMade = s.scansMade
	let missingDirs = false

	if (cooldown <= 0) {
		if (dirs.length === 0) missingDirs = true
		for (const target of dirs) {
			const cells = scanCells(input, target)
			// `visible` is only decided by cells inside both FOVs.
			const visible = cells.some(cell => input.heroFov[cell] === true && input.sentryFov[cell] === true)
			if (visible) {
				sawHero = true
				for (const cell of cells) {
					if (input.sentryFov[cell] !== true) continue
					const ch = input.chars.find(entry => entry.cell === cell)
					if (!ch || ch.alignment !== 'ally' || ch.invisible !== 0) continue
					const damage = s.recentZaps.includes(ch.id)
						? input.rng.NormalIntRange(3, 6)
						: input.rng.NormalIntRange(6, 12)
					zaps.push({ charId: ch.id, damage })
					curZaps.push(ch.id)
				}
			}
		}
		// `scanDirIdx++` wraps; `scansMade` decides the next cooldown.
		scanDirIdx = (scanDirIdx + 1) % Math.max(1, s.scanDirs.length)
		scansMade += 1
		if (scansMade < s.scansAfterCooldown) curCooldown = 1
		else { scansMade = 0; curCooldown = s.afterScanCooldown }
	}

	const warnedCells: number[] = []
	if (curCooldown === 1 && s.giveWarning) {
		const next = s.scanDirs[scanDirIdx] ?? []
		for (const target of next) {
			const cells = scanCells({ ...input, state: { ...s, scanDirIdx } }, target)
			const visible = cells.some(cell => input.heroFov[cell] === true && input.sentryFov[cell] === true)
			if (visible) for (const cell of cells) if (input.sentryFov[cell] === true) warnedCells.push(cell)
		}
	}

	return {
		state: {
			...s,
			curCooldown: missingDirs ? cooldown : curCooldown,
			scanDirIdx,
			scansMade,
			recentZaps: curZaps,
		},
		zaps,
		sawHero,
		warnedCells,
	}
}
