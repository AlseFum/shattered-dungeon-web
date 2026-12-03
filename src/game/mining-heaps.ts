import { createItem } from './content'
import type { HeapState, ItemState, MapState } from './contracts'
import type { PreparedMiningFloor } from './mining-preparation'

/** Normal fresh mine drops only; Bones REMAINS/haunting are not supported.
 * Web allocation contract: every source-order descriptor consumes one stable ID,
 * including items consumed by Item.merge. Only surviving stacks enter `items`;
 * nextItemSequence tracks allocations, not survivors. This is not a claim about
 * upstream's lazy Item IDs or GameScene's presentation-time allocation.
 */
export function assembleMiningHeaps(packet: PreparedMiningFloor, map: MapState, firstItemSequence: number): {
  readonly items: readonly ItemState[]
  readonly heaps: readonly HeapState[]
  readonly nextItemSequence: number
} {
  if (map.typeId !== 'level:mining' || map.branch !== 1 || map.depth !== packet.depth || map.width !== packet.width || map.height !== packet.height || map.heaps.length) throw new Error('Expected matching fresh mining map')
  if (!Number.isSafeInteger(firstItemSequence) || firstItemSequence < 1 || !Number.isSafeInteger(firstItemSequence + packet.items.length)) throw new RangeError('Invalid mining item ID range')
  const items = new Map<string, ItemState>()
  const heaps = new Map<number, { cell: number; type: string; seen: boolean; haunted?: boolean; itemIds: string[]; components: [] }>()
  for (const [index, spawn] of packet.items.entries()) {
    if (!Number.isSafeInteger(spawn.cell) || spawn.cell < 0 || spawn.cell >= packet.terrain.length) throw new Error('Invalid mining heap cell')
    const heapType = spawn.heapType ?? 'heap'
    if (!['heap', 'chest', 'remains'].includes(heapType)) throw new Error('Unsupported mining heap type')
    // Remains heaps carry arbitrary prior-run items; ordinary mine drops stay pinned.
    if (heapType !== 'remains' && !['item:dark-gold', 'item:food', 'item:pasty'].includes(spawn.typeId)) throw new Error('Unsupported mining item assembly')
    const id = `item:${firstItemSequence + index}`
    const incoming = createItem(spawn.typeId, id, { kind: 'heap', levelId: map.id, cell: spawn.cell }, spawn.quantity, {
      ...(spawn.level === undefined ? {} : { level: spawn.level }),
      ...(spawn.cursed === undefined ? {} : { cursed: spawn.cursed }),
      ...(spawn.cursedKnown === undefined ? {} : { cursedKnown: spawn.cursedKnown }),
    })
    let heap = heaps.get(spawn.cell)
    if (!heap) {
      heap = { cell: spawn.cell, type: 'heap', seen: false, itemIds: [], components: [] }
      heaps.set(spawn.cell, heap)
    }
    // Heap.drop / Item.isSimilar: all three supported classes are stackable,
    // inherit exact-class similarity (no level/curse checks), and do not drop
    // down heaps. Retain the first matching object's fields, then move it to
    // the top, even when it was below another type. Never insert it twice.
    const similarIndex = heap.itemIds.findIndex(itemId => items.get(itemId)!.typeId === incoming.typeId)
    if (similarIndex >= 0) {
      const existingId = heap.itemIds.splice(similarIndex, 1)[0]!
      const existing = items.get(existingId)!
      items.set(existingId, { ...existing, quantity: existing.quantity + incoming.quantity })
      heap.itemIds.unshift(existingId)
    } else {
      items.set(id, incoming)
      heap.itemIds.unshift(id)
    }
    // MineSecretRoom assigns CHEST to Level.drop's returned heap. A normal
    // MiningLevel food drop has no corresponding HEAP assignment and therefore
    // preserves a chest already at that cell.
    if (heapType === 'chest') heap.type = 'chest'
    else if (heapType === 'remains') { heap.type = 'remains'; if (spawn.haunted) heap.haunted = true }
  }
  return { items: [...items.values()], heaps: [...heaps.values()], nextItemSequence: firstItemSequence + packet.items.length }
}
