/**
 * Fresh `VaultLevel` assembly: `generateVaultLayout` -> MapState + actors/items.
 *
 * Upstream `Level.createItems` places room drops first and then `itemsToSpawn`
 * at `randomDropCell()`; the port resumes the layout's post-paint RNG for the
 * initial-item placement. Item IDs are allocated in source order.
 *
 * Scope: normal fresh branch floor only. The final-room boss trigger, Imp v4
 * reward options and EscapeCrystal belongings flow are separate batches.
 */
import { createItem, createMob } from './content'
import type { ActorId, ComponentState, Depth, HeroClass, ItemState, MapState, Mutable, MobState } from './contracts'
import { terrainFlags, TerrainFlag, Terrain } from './terrain'
import { GameRandom, type GameRandomState } from './random'
import { generateVaultLayout } from './vault-layout'
import type { GeneratedFloor } from './engine-constants'
import { requireRule } from './validation'
import { vaultFinalComponent } from './vault-final'

export interface VaultFloorInput {
  readonly depth: number
  readonly layerSeed: string
  readonly levelId: string
  readonly nextActorId: number
  readonly nextItemSequence: number
  readonly heroClass?: HeroClass
  readonly challengesMask?: number
  readonly rewardOptions?: import('./rooms/room').LevelContext['impRewardOptions']
}

export interface VaultFloorResult extends GeneratedFloor {
  readonly randomState: GameRandomState
}

function buildVaultFlags(width: number, height: number, terrain: readonly number[]): Pick<MapState, 'passable' | 'solid' | 'water' | 'pit' | 'discoverable'> {
  const passable: boolean[] = []
  const solid: boolean[] = []
  const water: boolean[] = []
  const pit: boolean[] = []
  const discoverable: boolean[] = []
  for (let cell = 0; cell < width * height; cell++) {
    const border = cell < width || cell >= width * (height - 1) || cell % width === 0 || cell % width === width - 1
    const flags = terrainFlags(terrain[cell] ?? Terrain.WALL)
    passable.push(!border && (flags & TerrainFlag.PASSABLE) !== 0)
    solid.push(border || (flags & TerrainFlag.SOLID) !== 0)
    water.push(!border && (flags & TerrainFlag.LIQUID) !== 0)
    pit.push(!border && (flags & TerrainFlag.PIT) !== 0)
    discoverable.push(!border && (terrain[cell] ?? Terrain.WALL) !== Terrain.WALL)
  }
  return { passable, solid, water, pit, discoverable }
}

function buildVaultTransitions(levelId: string, level: { readonly width: number; readonly transitions: readonly { type: string; destType: string | null; destDepth: number; destBranch: number; cell: number; left: number; top: number; right: number; bottom: number }[] }): MapState['transitions'] {
  return level.transitions.map((transition, index) => {
    const cells: number[] = []
    for (let y = transition.top; y <= transition.bottom; y++) {
      for (let x = transition.left; x <= transition.right; x++) cells.push(x + y * level.width)
    }
    return {
      id: `${levelId}:transition:${index}`,
      type: transition.type as MapState['transitions'][number]['type'],
      centerCell: transition.cell,
      cells,
      destinationType: transition.destType as MapState['transitions'][number]['destinationType'],
      destinationDepth: transition.destDepth,
      destinationBranch: transition.destBranch,
      destinationCell: null,
      kind: transition.type === 'regular-entrance' ? 'entrance' : transition.type === 'regular-exit' ? 'exit' : 'branch',
    }
  })
}

/** Assemble one fresh vault branch floor; the caller installs it via changeFloor. */
export function assembleVaultFloor(input: VaultFloorInput): VaultFloorResult {
  const layout = generateVaultLayout(input.depth, input.layerSeed, {
    heroClass: input.heroClass, challengesMask: input.challengesMask, rewardOptions: input.rewardOptions,
  })
  const level = layout.level
  const width = level.width
  const height = level.height
  const terrain = [...level.map] as number[]
  const flags = buildVaultFlags(width, height, terrain)
  const map: MapState = {
    id: input.levelId as MapState['id'],
    typeId: 'level:vault',
    depth: input.depth as Depth,
    branch: 1,
    tileset: 'city',
    width, height,
    terrain,
    ...flags,
    heroFov: Array(width * height).fill(false),
    visited: Array(width * height).fill(false),
    mapped: Array(width * height).fill(false),
    locked: false,
    transitions: buildVaultTransitions(input.levelId, level),
    heaps: [],
    mobIds: [],
    components: [] as ComponentState[],
    hazards: [],
  } as MapState

  // Actors: apply the room-paint constructor options to the created mob.
  const mobs: MobState[] = []
  let nextActorId = input.nextActorId
  for (const spawn of level.mobs) {
    const mob = createVaultMob(spawn.typeId, nextActorId++, map, spawn.cell) as Mutable<MobState>
    if (spawn.ai) mob.ai = spawn.ai
    if (spawn.maxLevel !== undefined) mob.maxLevel = spawn.maxLevel
    if (spawn.stealthWanderPositions) {
      mob.stealthWanderPositions = [...spawn.stealthWanderPositions]
      mob.stealthWanderIdx = spawn.stealthWanderIdx ?? 0
    }
    if (spawn.vaultSentry) {
      mob.vaultSentryScanDirs = spawn.vaultSentry.scanDirs.map(dir => [...dir])
      mob.vaultSentryScanDirIdx = 0
      mob.vaultSentryScanLength = spawn.vaultSentry.scanLength
      mob.vaultSentryScanWidth = spawn.vaultSentry.scanWidth
      mob.vaultSentryAfterScanCooldown = spawn.vaultSentry.afterScanCooldown
      mob.vaultSentryCooldown = spawn.vaultSentry.curCooldown
      mob.vaultSentryScansAfterCooldown = spawn.vaultSentry.scansAfterCooldown ?? 1
      mob.vaultSentryScansMade = 0
      mob.vaultSentryRecentZaps = []
      mob.vaultSentryWarning = spawn.vaultSentry.giveWarning ?? false
    }
    if (spawn.vaultLaser) {
      mob.vaultLaserDirs = [...spawn.vaultLaser.dirs]
      mob.vaultLaserDirIdx = 0
      mob.vaultLaserCooldown = spawn.vaultLaser.curCooldown
      mob.vaultLaserAfterShotCooldown = spawn.vaultLaser.afterShotCooldown
      mob.vaultLaserShotsAfterCooldown = spawn.vaultLaser.shotsAfterCooldown ?? 1
      mob.vaultLaserShotsFired = 0
      mob.vaultLaserWarning = spawn.vaultLaser.giveWarning ?? true
    }
    if (spawn.vaultMirrorReward) mob.vaultMirrorReward = JSON.parse(JSON.stringify(spawn.vaultMirrorReward))
    mobs.push(mob)
  }

  // Items: room drops first, then itemsToSpawn at random drop cells.
  const items: ItemState[] = []
  const heapMap = new Map<number, { cell: number; type: string; seen: boolean; itemIds: string[]; components: [] }>()
  const random = GameRandom.fromState(layout.randomState, { seedSource: () => 0n })
  let nextItemSequence = input.nextItemSequence
  const occupied = new Set(mobs.map(mob => mob.pos))
  const dropCell = (): number => {
    for (let attempt = 0; attempt < 1000; attempt++) {
      const cell = random.Int(width * height)
      if (!map.passable[cell] || map.solid[cell] || occupied.has(cell)) continue
      if (map.heaps.some(heap => heap.cell === cell)) continue
      return cell
    }
    return map.passable.findIndex(passable => passable)
  }
  const place = (typeId: string, cell: number, quantity: number, heapType: string, extra: { level?: number; cursed?: boolean; identified?: boolean; levelKnown?: boolean; cursedKnown?: boolean; charges?: number; enchantment?: string; glyph?: string; haunted?: boolean } = {}): void => {
    const id = `item:${nextItemSequence++}`
    const item = createItem(typeId as ItemState['typeId'], id, { kind: 'heap', levelId: map.id, cell }, quantity, {
      ...(extra.level === undefined ? {} : { level: extra.level }),
      ...(extra.cursed === undefined ? {} : { cursed: extra.cursed }),
      ...(extra.identified === undefined ? {} : { identified: extra.identified }),
      ...(extra.cursedKnown === undefined ? {} : { cursedKnown: extra.cursedKnown }),
    })
    if (extra.levelKnown !== undefined) (item as Mutable<ItemState>).levelKnown = extra.levelKnown
    if (extra.charges !== undefined) (item as Mutable<ItemState>).charges = extra.charges
    if (extra.enchantment) {
      const component = item.components.find(entry => entry.typeId === 'content:weapon')
      if (component) (component.data as Mutable<Record<string, unknown>>).enchantment = extra.enchantment
    }
    if (extra.glyph) {
      const component = item.components.find(entry => entry.typeId === 'content:armor')
      if (component) (component.data as Mutable<Record<string, unknown>>).glyph = extra.glyph
    }
    let heap = heapMap.get(cell)
    if (!heap) {
      heap = { cell, type: 'heap', seen: false, itemIds: [], components: [] }
      heapMap.set(cell, heap)
    }
    const similarIndex = heap.itemIds.findIndex(itemId => items.find(entry => entry.id === itemId)!.typeId === item.typeId)
    if (similarIndex >= 0) {
      const existing = items.find(entry => entry.id === heap!.itemIds[similarIndex])!
      ;(existing as Mutable<ItemState>).quantity += quantity
      heap.itemIds.splice(similarIndex, 1)
      heap.itemIds.unshift(existing.id)
    } else {
      items.push(item)
      heap.itemIds.unshift(id)
    }
    if (heapType === 'chest') heap.type = 'chest'
    if (extra.haunted === true && item.cursed) (heap as unknown as { haunted?: boolean }).haunted = true
  }
  for (const spawn of level.items) {
    place(spawn.typeId, spawn.cell, spawn.quantity, spawn.heapType ?? 'heap', {
      ...(spawn.level === undefined ? {} : { level: spawn.level }),
      ...(spawn.cursed === undefined ? {} : { cursed: spawn.cursed }),
      ...(spawn.identified === undefined ? {} : { identified: spawn.identified }),
      ...(spawn.levelKnown === undefined ? {} : { levelKnown: spawn.levelKnown }),
      ...(spawn.cursedKnown === undefined ? {} : { cursedKnown: spawn.cursedKnown }),
      ...(spawn.charges === undefined ? {} : { charges: spawn.charges }),
      ...(spawn.enchantment === undefined ? {} : { enchantment: spawn.enchantment }),
      ...(spawn.glyph === undefined ? {} : { glyph: spawn.glyph }),
    })
  }
  for (const spawn of level.itemsToSpawn) {
    const cell = dropCell()
    requireRule(cell >= 0, 'unimplemented', 'Vault has no free item cell')
    place(spawn.typeId, cell, spawn.quantity, 'heap', spawn.options ?? {})
  }
  ;(map as Mutable<MapState>).heaps = [...heapMap.values()] as unknown as Mutable<MapState>['heaps']

  // Hazards (vault flame vents) with their cooldown payload.
  const hazards = level.hazards.map((hazard, index) => ({
    id: nextActorId++,
    kind: hazard.kind,
    levelId: map.id,
    cells: [...hazard.cells],
    intensity: [...hazard.intensity],
    turns: hazard.turns,
    lastTick: 0,
    ...(hazard.vaultFlameCooldowns ? { vaultFlameCooldowns: [...hazard.vaultFlameCooldowns] } : {}),
    ...(hazard.vaultFlameAfter ? { vaultFlameAfter: [...hazard.vaultFlameAfter] } : {}),
    ...(hazard.vaultFlameTriggers ? { vaultFlameTriggers: [...hazard.vaultFlameTriggers] } : {}),
    index,
  }))
  ;(map as { hazards?: typeof hazards }).hazards = hazards

  const finalComponent = vaultFinalComponent(level)
  if (finalComponent) (map as Mutable<MapState>).components.push(finalComponent as unknown as Mutable<MapState>['components'][number])
  const entry = map.transitions.find(transition => transition.type === 'branch-entrance')?.centerCell
    ?? layout.rooms.find(room => room.isEntrance())?.center()
  const entryCell = typeof entry === 'number' ? entry : level.pointToCell(layout.rooms.find(room => room.isEntrance())!.center())
  return {
    map: { ...map, mobIds: mobs.map(mob => mob.id) },
    mobs,
    items,
    entryCell,
    nextActorId,
    nextItemSequence,
    randomState: random.exportState(),
  }
}

/** Content mob factory with actor-id bookkeeping shared by all vault spawn kinds. */
function createVaultMob(typeId: string, id: ActorId, map: MapState, cell: number): MobState {
  // `content.createMob` is deterministic for every vault type (no constructor RNG
  // beyond the form/colour draws of mobs that cannot spawn in the vault).
  return createMob(typeId as never, id, map, cell) as MobState
}
