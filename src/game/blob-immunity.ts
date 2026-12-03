/**
 * `BlobImmunity` for the mobs that declare it at the pinned commit.
 *
 * `Piranha` (and `PhantomPiranha`) start from the full `BlobImmunity` list but
 * explicitly do **not** gain Electricity/Freezing immunity, and additionally
 * gain Burning immunity. Pinned sources: actors/mobs/Piranha.java L170-L180,
 * actors/buffs/BlobImmunity.java.
 */
const PIRANHA_TYPES: ReadonlySet<string> = new Set(['mob:piranha', 'mob:phantom-piranha'])

/** Hazard kinds (`Blob` classes) a piranha cannot be affected by. */
export const PIRANHA_IMMUNE_HAZARDS: ReadonlySet<string> = new Set([
	'blizzard', 'confusion-gas', 'corrosive-gas', 'fire', 'eternal-fire', 'inferno',
	'paralytic-gas', 'regrowth', 'smoke-screen', 'stench-gas', 'storm-cloud', 'toxic-gas', 'vault-flame', 'web',
])

export function isPiranhaType(typeId: string): boolean {
	return PIRANHA_TYPES.has(typeId)
}

export function piranhaImmuneToHazard(typeId: string, hazardKind: string): boolean {
	return PIRANHA_TYPES.has(typeId) && PIRANHA_IMMUNE_HAZARDS.has(hazardKind)
}
