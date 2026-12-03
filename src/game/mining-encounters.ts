import type { ComponentState, MobState } from './contracts'
import type { MiningLargeEncounter } from './rooms/mining-large'

/** Generation handoff only; not yet registered as a persisted map component. */
export const MINING_ENCOUNTERS_ID = 'level:mining-encounters'
export interface MiningPair {
  readonly sapperCell: number
  readonly guardCell: number
  readonly spawnPos: number
  readonly abilityCooldown: number
}

/** Store positions rather than object references before actor IDs are allocated. */
export function miningEncountersComponent(encounters: readonly MiningLargeEncounter[]): ComponentState {
  return {
    typeId: MINING_ENCOUNTERS_ID, version: 1,
    data: { guardians: encounters.filter(encounter => encounter.kind === 'crystal').map(encounter => ({ cell: encounter.guardian.cell, variant: encounter.spriteVariant })), pairs: encounters.filter(encounter => encounter.kind === 'gnoll').map(encounter => ({
      sapperCell: encounter.sapper.cell, guardCell: encounter.guard.cell,
      spawnPos: encounter.spawnPos, abilityCooldown: encounter.abilityCooldown,
    })) },
  }
}

export function readMiningPairs(component: ComponentState, mapLength: number): readonly MiningPair[] | null {
  if (component.typeId !== MINING_ENCOUNTERS_ID || component.version !== 1 || !Number.isSafeInteger(mapLength) || mapLength <= 0 || !Array.isArray(component.data.pairs)) return null
  const occupied = new Set<number>()
  const pairs: MiningPair[] = []
  for (const raw of component.data.pairs) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const value = raw as Record<string, unknown>
    for (const key of ['sapperCell', 'guardCell', 'spawnPos']) if (!Number.isSafeInteger(value[key]) || Number(value[key]) < 0 || Number(value[key]) >= mapLength) return null
    if (!Number.isSafeInteger(value.abilityCooldown) || Number(value.abilityCooldown) < 4 || Number(value.abilityCooldown) > 6) return null
    const pair = value as unknown as MiningPair
    if (pair.sapperCell === pair.guardCell || occupied.has(pair.sapperCell) || occupied.has(pair.guardCell)) return null
    occupied.add(pair.sapperCell); occupied.add(pair.guardCell)
    pairs.push({ sapperCell: pair.sapperCell, guardCell: pair.guardCell, spawnPos: pair.spawnPos, abilityCooldown: pair.abilityCooldown })
  }
  return pairs
}

/**
 * One-time fresh-floor assembly, after allocating actor IDs, before scheduling.
 * Call factories without RNG for these pre-rolled sappers. No RNG is consumed
 * here; restore paths must preserve live state rather than reapply this plan.
 * This adapter does not open MiningLevel or register its component codec.
 */
export function assembleMiningPairs(component: ComponentState, mapLength: number, levelId: string, mobs: readonly MobState[]): readonly MobState[] {
  const pairs = readMiningPairs(component, mapLength)
  if (!pairs) throw new Error('Invalid mining encounter handoff')
  const patched = new Map<number, MobState>()
  for (const pair of pairs) {
    const sappers = mobs.filter(mob => mob.levelId === levelId && mob.pos === pair.sapperCell && mob.typeId === 'mob:gnoll-sapper' && mob.active && mob.hp > 0)
    const guards = mobs.filter(mob => mob.levelId === levelId && mob.pos === pair.guardCell && mob.typeId === 'mob:gnoll-guard' && mob.active && mob.hp > 0)
    if (sappers.length !== 1 || guards.length !== 1) throw new Error('Mining pair must resolve to exactly one living sapper and guard')
    const sapper = sappers[0]!, guard = guards[0]!
    if (sapper.id === guard.id || patched.has(sapper.id) || patched.has(guard.id) || mobs.filter(mob => mob.id === sapper.id).length !== 1 || mobs.filter(mob => mob.id === guard.id).length !== 1) throw new Error('Duplicate mining pair actor')
    if (sapper.gnollSapperPartnerId != null || guard.gnollGuardSapperId != null) throw new Error('Mining pair assembly requires unlinked fresh actors')
    patched.set(sapper.id, { ...sapper, gnollSapperPartnerId: guard.id, gnollSapperSpawnPos: pair.spawnPos, gnollSapperAbilityCooldown: pair.abilityCooldown })
    patched.set(guard.id, { ...guard, gnollGuardSapperId: sapper.id })
  }
  return mobs.map(mob => patched.get(mob.id) ?? mob)
}
