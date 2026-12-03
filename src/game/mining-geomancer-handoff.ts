import type { MobState } from './contracts'
import type { MiningGiantEncounter } from './rooms/mining-giant'

/** Fresh constructor data only; never use this to restore/reset a live boss. */
export function assembleMiningGeomancer(encounter: MiningGiantEncounter, mapLength: number, levelId: string, mobs: readonly MobState[]): readonly MobState[] {
  if (encounter.kind !== 'gnoll') throw new Error('Expected gnoll mining giant encounter')
  const { geomancer, abilityCooldown, rockArmor } = encounter
  if (!Number.isSafeInteger(mapLength) || mapLength < 1 || !Number.isSafeInteger(geomancer.cell) || geomancer.cell < 0 || geomancer.cell >= mapLength || geomancer.typeId !== 'mob:gnoll-geomancer' || !Number.isInteger(abilityCooldown) || abilityCooldown < 3 || abilityCooldown > 5 || rockArmor.shield !== 50) throw new Error('Invalid mining geomancer constructor data')
  const matches = mobs.filter(mob => mob.typeId === geomancer.typeId && mob.levelId === levelId && mob.pos === geomancer.cell)
  if (matches.length !== 1) throw new Error('Mining geomancer must resolve to exactly one actor')
  const boss = matches[0]!
  if (mobs.filter(mob => mob.id === boss.id).length !== 1) throw new Error('Duplicate mining geomancer actor ID')
  if (boss.hp !== boss.ht || boss.ai !== 'sleeping' || boss.gnollGeomancerAbilityCooldown !== undefined || (boss.gnollGeomancerHits ?? 0) !== 0 || boss.gnollGeomancerSapperSpawns !== undefined || boss.gnollGeomancerThrowingRocksFromPos !== undefined || boss.gnollGeomancerSapperId != null || (boss.gnollGeomancerRockArmor ?? 50) !== 50 || boss.shielding !== 50) throw new Error('Mining geomancer assembly requires a fresh actor')
  return mobs.map(mob => mob.id === boss.id ? { ...mob, gnollGeomancerAbilityCooldown: abilityCooldown, gnollGeomancerRockArmor: 50, shielding: 50 } : mob)
}
