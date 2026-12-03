import type { MapState } from './contracts'

/** Dungeon.generatedLevels identifies floors by depth + 1000*branch. */
export interface LevelAddress {
  readonly depth: number
  readonly branch: number
}

export function levelAddressKey(address: LevelAddress): number {
  if (!Number.isSafeInteger(address.depth) || address.depth < 0 || address.depth >= 1000
    || !Number.isSafeInteger(address.branch) || address.branch < 0
    || !Number.isSafeInteger(address.depth + 1000 * address.branch)) {
    throw new RangeError('Invalid dungeon level address')
  }
  return address.depth + 1000 * address.branch
}

export function sameLevelAddress(a: LevelAddress, b: LevelAddress): boolean {
  return a.depth === b.depth && a.branch === b.branch
}

/** Never substitute another branch at the same depth. No map is generated here. */
export function findLevelAt<T extends Pick<MapState, 'depth'> & { readonly branch: number }>(
  levels: readonly T[], address: LevelAddress,
): T | undefined {
  return levels.find(level => sameLevelAddress(level, address))
}
