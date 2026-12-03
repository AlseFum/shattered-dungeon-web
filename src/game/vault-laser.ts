/**
 * `VaultLaser.act` at the pinned commit (actors/mobs/npcs/VaultLaser.java).
 *
 * A laser is an immovable, invulnerable NPC that fires a `Ballistica.STOP_SOLID`
 * beam along one of its `laserDirs` on a cooldown. The beam destroys flamable
 * cells and hits every ally for `NormalIntRange(10, 20)`; after firing it cycles
 * the direction and either scans again next turn or waits `afterShotCooldown`.
 * `giveWarning` marks the next beam on the turn before it fires.
 *
 * Pure rules: the engine applies damage/terrain and events.
 */
import type { Cell } from './contracts'
import { BallisticaFlags, ballistica, ballisticaSubPath } from './grid'

export interface VaultLaserState {
  readonly pos: Cell
  readonly dirs: readonly Cell[]
  readonly dirIdx: number
  readonly curCooldown: number
  readonly afterShotCooldown: number
  readonly shotsAfterCooldown: number
  readonly shotsFired: number
  readonly giveWarning: boolean
}

export interface VaultLaserWorld {
  readonly width: number
  readonly height: number
  readonly passable: readonly boolean[]
  readonly solid: readonly boolean[]
}

export interface VaultLaserChar {
  readonly id: number
  readonly cell: Cell
  readonly alignment: string
}

export interface VaultLaserInput {
  readonly state: VaultLaserState
  readonly world: VaultLaserWorld
  readonly chars: readonly VaultLaserChar[]
  readonly heroFov: readonly boolean[]
  /** `Level.flamable[cell]` (grass, doors, barricades, region deco). */
  readonly flamable: (cell: Cell) => boolean
  readonly rng: { NormalIntRange(min: number, max: number): number }
}

export interface VaultLaserZap {
  readonly charId: number
  readonly damage: number
}

export interface VaultLaserResult {
  readonly state: VaultLaserState
  readonly zaps: readonly VaultLaserZap[]
  readonly destroyedCells: readonly Cell[]
  readonly warnedCells: readonly Cell[]
  /** Beam end when a shot fired; null on a cooldown turn. */
  readonly beam: { readonly from: Cell; readonly to: Cell } | null
}

export function vaultLaserAct(input: VaultLaserInput): VaultLaserResult {
  const s = input.state
  let cooldown = s.curCooldown - 1
  let dirIdx = s.dirIdx
  let shotsFired = s.shotsFired
  const zaps: VaultLaserZap[] = []
  const destroyedCells: number[] = []
  let beam: { from: Cell; to: Cell } | null = null

  if (cooldown <= 0) {
    const beamResult = ballistica(s.pos, s.dirs[dirIdx] ?? s.pos, BallisticaFlags.STOP_SOLID, input.world)
    beam = { from: s.pos, to: beamResult.collisionPos }
    for (const cell of ballisticaSubPath(beamResult, 1, beamResult.dist)) {
      if (input.flamable(cell)) destroyedCells.push(cell)
      for (const ch of input.chars) {
        if (ch.cell !== cell || ch.alignment !== 'ally') continue
        zaps.push({ charId: ch.id, damage: input.rng.NormalIntRange(10, 20) })
      }
    }
    dirIdx = (dirIdx + 1) % Math.max(1, s.dirs.length)
    shotsFired += 1
    if (shotsFired < s.shotsAfterCooldown) cooldown = 1
    else { shotsFired = 0; cooldown = s.afterShotCooldown }
  }

  const warnedCells: number[] = []
  if (cooldown === 1 && s.giveWarning) {
    const next = ballistica(s.pos, s.dirs[dirIdx] ?? s.pos, BallisticaFlags.STOP_SOLID, input.world)
    const cells = ballisticaSubPath(next, 1, next.dist)
    if (cells.some(cell => input.heroFov[cell] === true)) warnedCells.push(...cells)
  }

  return {
    state: { ...s, dirIdx, curCooldown: cooldown, shotsFired },
    zaps,
    destroyedCells,
    warnedCells,
    beam,
  }
}
