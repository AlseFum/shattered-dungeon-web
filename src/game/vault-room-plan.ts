/**
 * `VaultLevel.initRooms` / `VaultTreasureRoom.generateRoomList` roster data at
 * the pinned commit.
 *
 * `VaultRoom.setupChances` [2,2,2,2,2, 1,1,1,1,1] and `VaultRoom.createRoom`
 * live with the room classes (they instantiate rooms, and the constructors
 * consume RNG). This file keeps the pattern order and the treasure shuffle:
 * each T1/T2/T3 tier is shuffled, then interleaved round-robin; `initRooms`
 * consumes the first seven (T1,T2,T3,T1,T2,T3,T1).
 */
import type { GenerationRandom } from './rooms/geometry'

export type VaultPatternRoomKind = 'ring' | 'cross' | 'quadrants' | 'rings' | 'enemy-center' | 'hallway' | 'long-rings' | 'circle' | 'alternating-fire' | 'lasers'
export type VaultTreasureRoomKind =
  | 'flame-path' | 'laser-treasure' | 'circle-scan'
  | 'single-enemy-treasure' | 'bookcase-treasure' | 'flames-treasure'
  | 'many-scans' | 'multiple-enemy-treasure' | 'hard-laser-treasure'
export type VaultRoomKind = 'entrance' | 'tokens' | 'simple-enemy-treasure' | 'final' | VaultPatternRoomKind | VaultTreasureRoomKind

/** `VaultRoom.rooms` order used by `Random.chances` indices. */
export const VAULT_PATTERN_ROOM_KINDS: readonly VaultPatternRoomKind[] = Object.freeze([
  'ring', 'cross', 'quadrants', 'rings', 'enemy-center',
  'hallway', 'long-rings',
  'circle', 'alternating-fire', 'lasers',
])

/** `VaultRoom.setupChances()` starting weights. */
export const VAULT_PATTERN_ROOM_CHANCES: readonly number[] = Object.freeze([2, 2, 2, 2, 2, 1, 1, 1, 1, 1])

/** `VaultTreasureRoom.T1/T2/T3_ROOMS`, in source order. */
const TREASURE_TIERS: readonly (readonly VaultTreasureRoomKind[])[] = [
  ['flame-path', 'laser-treasure', 'circle-scan'],
  ['single-enemy-treasure', 'bookcase-treasure', 'flames-treasure'],
  ['many-scans', 'multiple-enemy-treasure', 'hard-laser-treasure'],
]

/** `VaultTreasureRoom.generateRoomList`: shuffle tiers, then round-robin merge. */
export function vaultTreasureOrder(random: GenerationRandom): VaultTreasureRoomKind[] {
  const tiers = TREASURE_TIERS.map(tier => [...tier])
  for (const tier of tiers) random.shuffle(tier)
  const queue = tiers.map(tier => [...tier])
  const order: VaultTreasureRoomKind[] = []
  while (queue.length > 0) {
    const current = queue.shift()!
    order.push(current.shift()!)
    if (current.length > 0) queue.push(current)
  }
  return order
}
