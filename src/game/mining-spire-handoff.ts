import type { ComponentState, MobState } from './contracts'
import type { MiningGiantEncounter } from './rooms/mining-giant'

export const MINING_SPIRE_HANDOFF_ID = 'level:mining-spire-handoff'

/** Inert fresh-floor handoff, not a registered map codec or live boss state. */
export function miningSpireComponent(encounter: MiningGiantEncounter): ComponentState {
  if (encounter.kind !== 'crystal') throw new Error('Geomancer assembly is not implemented')
  return { typeId: MINING_SPIRE_HANDOFF_ID, version: 1, data: { cell: encounter.spire.cell, variant: encounter.spriteVariant } }
}

/** Inject only the already drawn constructor color; never reset a live encounter. */
export function assembleMiningSpire(component: ComponentState, mapLength: number, levelId: string, mobs: readonly MobState[]): readonly MobState[] {
  const { cell, variant } = component.data
  if (component.typeId !== MINING_SPIRE_HANDOFF_ID || component.version !== 1 || !Number.isSafeInteger(mapLength) || mapLength <= 0 || !Number.isSafeInteger(cell) || Number(cell) < 0 || Number(cell) >= mapLength || !['blue', 'green', 'red'].includes(String(variant))) throw new Error('Invalid mining spire handoff')
  const matches = mobs.filter(mob => mob.levelId === levelId && mob.pos === cell && mob.typeId === 'mob:crystal-spire' && mob.active && mob.hp > 0)
  if (matches.length !== 1) throw new Error('Mining spire must resolve to exactly one living actor')
  const spire = matches[0]!
  if (mobs.filter(mob => mob.id === spire.id).length !== 1) throw new Error('Duplicate mining spire actor')
  if (spire.crystalSpireVariant !== undefined || spire.hp !== spire.ht || (spire.crystalSpireHits ?? 0) !== 0 || (spire.crystalSpireCooldown ?? 0) !== 0 || (spire.crystalSpireTargetedCells?.length ?? 0) !== 0) throw new Error('Mining spire assembly requires an uninitialized fresh actor')
  return mobs.map(mob => mob.id === spire.id ? { ...mob, crystalSpireVariant: variant as 'blue' | 'green' | 'red' } : mob)
}
