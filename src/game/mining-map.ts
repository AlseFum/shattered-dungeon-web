import type { ComponentState, Depth, MapState } from './contracts'
import type { PreparedMiningFloor } from './mining-preparation'

/** Persisted presentation descriptors; `MiningLevel.build`/`MineEntrance.QuestExit`. */
export const MINING_VISUALS_ID = 'level:mining-visuals'

type MiningVisualData = Readonly<Record<string, string | number | boolean>>
interface MiningVisualRect {
  readonly kind: string
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly data?: MiningVisualData
}

const MINING_TILE_KINDS = ['mine-quest-exit', 'mine-border-top-darken'] as const
const MINING_WALL_KINDS = ['mine-border-walls-darken'] as const

/**
 * `MiningLevel.build`: `BorderTopDarken` (0,0,width,1) in customTiles and
 * `BorderWallsDarken` (0,0,width,height) in customWalls; `MineEntrance` adds a
 * 3x3 `mine-quest-exit` (caves_quest frames from textureX/textureY). All use the
 * `environment/custom_tiles/caves_quest.png` overlay sheet.
 */
export function miningVisualsComponent(tiles: readonly MiningVisualRect[], walls: readonly MiningVisualRect[]): ComponentState {
  const clean = (list: readonly MiningVisualRect[]) => list.map(({ kind, left, top, width, height, data }) =>
    ({ kind, left, top, width, height, ...(data === undefined ? {} : { data: { ...data } }) }))
  return { typeId: MINING_VISUALS_ID, version: 1, data: { tiles: clean(tiles), walls: clean(walls) } }
}

/** Save restore: pinned mining kinds with well-formed rectangles and scalar data. */
export function validateMiningVisuals(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
  if (component.typeId !== MINING_VISUALS_ID || component.version !== 1) return false
  const check = (value: unknown, kinds: readonly string[]): boolean => Array.isArray(value) && value.every(rect => {
    if (!rect || typeof rect !== 'object' || Array.isArray(rect)) return false
    const r = rect as Record<string, unknown>
    const dataOk = r.data === undefined || (!!r.data && typeof r.data === 'object' && !Array.isArray(r.data)
      && Object.values(r.data as Record<string, unknown>).every(entry => ['string', 'number', 'boolean'].includes(typeof entry) && (typeof entry !== 'number' || Number.isFinite(entry))))
    return kinds.includes(String(r.kind)) && [r.left, r.top, r.width, r.height].every(Number.isSafeInteger)
      && Number(r.left) >= 0 && Number(r.top) >= 0 && Number(r.width) > 0 && Number(r.height) > 0 && dataOk
  })
  return check(component.data.tiles, MINING_TILE_KINDS) && check(component.data.walls, MINING_WALL_KINDS)
}

function visualsWithin(component: { readonly data: Record<string, unknown> }, width: number, height: number): boolean {
  const rects = [...(component.data.tiles as readonly { left: number; top: number; width: number; height: number }[]),
    ...(component.data.walls as readonly { left: number; top: number; width: number; height: number }[])]
  return rects.every(r => r.left + r.width <= width && r.top + r.height <= height)
}

/** Fresh map shell only: heaps, mobs and respawner must be assembled before use. */
export function createMiningMapShell(packet: PreparedMiningFloor, id: string): MapState {
  if (!id || packet.schema !== 'mining-preparation' || packet.version !== 1 || packet.branch !== 1 || packet.depth < 11 || packet.depth > 14 || !Number.isInteger(packet.depth)) throw new Error('Invalid mining map preparation')
  const size = packet.width * packet.height
  if (!Number.isSafeInteger(size) || packet.width < 3 || packet.height < 3 || packet.terrain.length !== size) throw new Error('Invalid mining map dimensions')
  for (const key of ['passable', 'solid', 'water', 'pit'] as const) if (packet.flags[key].length !== size) throw new Error('Invalid mining map flags')
  const components: MapState['components'][number][] = []
  if (packet.traps.length) components.push({ typeId: 'engine:traps', version: 1, data: { traps: packet.traps.map(trap => ({ typeId: trap.typeId, cell: trap.cell, visible: trap.visible, active: trap.active, ...(trap.disarmedByActivation === false ? { disarmedByActivation: false } : {}) })) } })
  const visuals = miningVisualsComponent(packet.customTiles, packet.customWalls)
  if (!validateMiningVisuals(visuals) || !visualsWithin(visuals, packet.width, packet.height)) throw new Error('Invalid mining custom visuals')
  components.push(visuals)
  const map: MapState = {
    id, typeId: 'level:mining', depth: packet.depth as Depth, branch: 1, tileset: 'caves',
    width: packet.width, height: packet.height, terrain: [...packet.terrain],
    passable: [...packet.flags.passable], solid: [...packet.flags.solid],
    water: [...packet.flags.water], pit: [...packet.flags.pit],
    heroFov: Array(size).fill(false), visited: Array(size).fill(false), mapped: Array(size).fill(false),
    discoverable: [...packet.flags.discoverable],
    locked: false, heaps: [], mobIds: [],
    components,
    hazards: [], plants: [],
    transitions: packet.transitions.map((transition, index) => {
      const cells: number[] = []
      for (let y = transition.top; y <= transition.bottom; y++) for (let x = transition.left; x <= transition.right; x++) cells.push(x + y * packet.width)
      return { id: `${id}:transition:${index}`, type: transition.type, centerCell: transition.cell, cells,
        destinationType: transition.destType, destinationDepth: transition.destDepth,
        destinationBranch: transition.destBranch, destinationCell: null,
        kind: transition.type === 'regular-entrance' ? 'entrance' : transition.type === 'regular-exit' ? 'exit' : 'branch' }
    }),
  }
  return map
}
