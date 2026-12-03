import type { ComponentState, MobState } from './contracts'
import { MINING_ENCOUNTERS_ID } from './mining-encounters'

/** Fresh-floor only: preserve the constructor draw already consumed by room paint. */
export function assembleMiningGuardians(component: ComponentState, mapLength: number, levelId: string, mobs: readonly MobState[]): readonly MobState[] {
  if (component.typeId !== MINING_ENCOUNTERS_ID || component.version !== 1 || !Number.isSafeInteger(mapLength) || mapLength <= 0 || !Array.isArray(component.data.guardians)) throw new Error('Invalid mining guardian handoff')
  const patches = new Map<number, MobState>()
  const cells = new Set<number>()
  for (const raw of component.data.guardians) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid mining guardian entry')
    const entry = raw as Record<string, unknown>
    if (!Number.isSafeInteger(entry.cell) || Number(entry.cell) < 0 || Number(entry.cell) >= mapLength || !['blue', 'green', 'red'].includes(String(entry.variant)) || cells.has(Number(entry.cell))) throw new Error('Invalid mining guardian entry')
    cells.add(Number(entry.cell))
    const matches = mobs.filter(mob => mob.levelId === levelId && mob.pos === entry.cell && mob.typeId === 'mob:crystal-guardian' && mob.active && mob.hp > 0)
    if (matches.length !== 1) throw new Error('Mining guardian must resolve to exactly one actor')
    const guardian = matches[0]!
    if (mobs.filter(mob => mob.id === guardian.id).length !== 1 || patches.has(guardian.id)) throw new Error('Duplicate mining guardian actor')
    if (guardian.crystalGuardianVariant !== undefined || guardian.crystalGuardianRecovering || guardian.hp !== guardian.ht) throw new Error('Mining guardian assembly requires an uninitialized fresh actor')
    patches.set(guardian.id, { ...guardian, crystalGuardianVariant: entry.variant as 'blue' | 'green' | 'red' })
  }
  return mobs.map(mob => patches.get(mob.id) ?? mob)
}
