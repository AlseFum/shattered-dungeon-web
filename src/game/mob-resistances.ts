/**
 * `Char.resistances` for the mobs that declare one at the pinned commit.
 *
 * `Buff.affect(target, clazz, duration)` / `Buff.prolong` multiply the duration
 * by `target.resist(clazz)`, which is 0.5 for a resisted class (immunities are
 * modelled separately by `Char.isImmune`). Sources: actors/mobs/DM300.java,
 * actors/mobs/Spinner.java.
 *
 * The port stores these durations as integer turns, so a halved duration is
 * rounded (half a turn cannot be represented; upstream keeps a float).
 */

/** BUFF kind (the `buff:<kind>` suffix) → mob types that take half duration. */
export const MOB_RESISTED_BUFFS: Readonly<Record<string, ReadonlySet<string>>> = {
	'mob:dm300': new Set(['terror', 'charm', 'vertigo', 'cripple', 'chill', 'frost', 'roots', 'slow']),
	'mob:spinner': new Set(['poison']),
}

export function mobResistsBuff(typeId: string, kind: string): boolean {
	return MOB_RESISTED_BUFFS[typeId]?.has(kind) === true
}

/** `duration * target.resist(clazz)` with the port's integer-turn duration. */
export function resistedBuffDuration(typeId: string, kind: string, duration: number): number {
	if (!mobResistsBuff(typeId, kind)) return duration
	return Math.max(1, Math.round(duration * 0.5))
}

/**
 * `Char.resistances` for damage-source classes (`Char.damage` multiplies by
 * `resist(srcClass)` — 0.5 for a resisted class). Port damage sources are
 * identified by the `sourceBuff` marker the caller passes.
 */
export const MOB_RESISTED_DAMAGE: Readonly<Record<string, ReadonlySet<string>>> = {
	'mob:eye': new Set(['wand:disintegration', 'trap:disintegration', 'effect:death-gaze']),
	'mob:yog-eye': new Set(['wand:disintegration', 'trap:disintegration', 'effect:death-gaze']),
	'mob:statue': new Set(['trap:grim']),
	'mob:armored-statue': new Set(['trap:grim']),
	'mob:yog-fist': new Set(['trap:geyser']),
	'mob:yog-fist-burning': new Set(['trap:geyser']),
	'mob:yog-fist-soiled': new Set(['trap:geyser']),
	'mob:yog-fist-rotting': new Set(['trap:geyser']),
	'mob:yog-fist-rusted': new Set(['trap:geyser']),
	'mob:yog-fist-bright': new Set(['trap:geyser']),
	'mob:yog-fist-dark': new Set(['trap:geyser']),
}

export function mobResistsDamageSource(typeId: string, sourceClass: string): boolean {
	return MOB_RESISTED_DAMAGE[typeId]?.has(sourceClass) === true
}

/** `Char.damage`: `damage * resist(srcClass)` with integer damage. */
export function resistedDamage(typeId: string, sourceClass: string, damage: number): number {
	if (!mobResistsDamageSource(typeId, sourceClass)) return damage
	return Math.max(1, Math.round(damage * 0.5))
}
