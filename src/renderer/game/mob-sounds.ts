/*
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Per-mob sound tables, 2026.
 *
 * Upstream has no `Char`-level mob sound hooks: a mob's ranged attack sound is
 * played by its `CharSprite.zap()` override (`sprites/*Sprite.java`), and a few
 * sprites also add a death cue. This module is the presentation-side table for
 * those overrides, keyed by the engine's mob type ids (one upstream class each).
 * Presentation only: no world mutation and no `Math.random`.
 */
import type { SoundName } from './audio-cues'

/**
 * `CharSprite.zap()` sound overrides, by mob type id. Everything listed here
 * replaces the generic `HIT`/`MISS` cue, because upstream `zap` never calls
 * `Char.attack` and therefore plays only the sprite's own sound.
 */
export const MOB_ATTACK_SOUNDS: Readonly<Record<string, readonly SoundName[]>> = Object.freeze({
	// `ShamanSprite.java:77` plays ZAP for every shaman variant.
	'mob:shaman-red': ['zap'],
	'mob:shaman-blue': ['zap'],
	'mob:shaman-purple': ['zap'],
	'mob:vault-shaman': ['zap'],
	// `ElementalSprite.java:121` ZAP; `Shock` (`:213`) adds the RAY beam.
	'mob:fire-elemental': ['zap'],
	'mob:frost-elemental': ['zap'],
	'mob:newborn-fire-elemental': ['zap'],
	'mob:chaos-elemental': ['zap'],
	'mob:shock-elemental': ['zap', 'ray'],
	// `VaultBossElementalSprite.java:149/153/164`: fire ZAP, frost SHATTER, shock LIGHTNING.
	'mob:vault-fire-elemental': ['zap'],
	'mob:vault-frost-elemental': ['shatter'],
	'mob:vault-shock-elemental': ['lightning'],
	// `EyeSprite.java:134` RAY when the death ray completes.
	'mob:eye': ['ray'],
	// `WarlockSprite.java:71` ZAP; the dwarf-king variant shares the sprite.
	'mob:warlock': ['zap'],
	'mob:dk-warlock': ['zap'],
	// `SpinnerSprite.java:87` MISS for the web shot.
	'mob:spinner': ['miss'],
	// `CrystalWispSprite.java:77` RAY.
	'mob:crystal-wisp': ['ray'],
	// `SentrySprite.java:70` RAY. (`mob:ward-sentry` is still unimplemented, so it
	// has no scene sprite yet.)
	'mob:sentry': ['ray'],
	// `WardSprite.java:74` RAY for the ward's bolt.
	'mob:ward': ['ray'],
	// `GolemSprite.java:122` ZAP (only the charmed ally golem zaps).
	'mob:golem': ['zap'],
	// `FistSprite.java:136` ZAP; `Bright` (`:273`) adds the RAY beam.
	'mob:yog-fist-burning': ['zap'],
	'mob:yog-fist-soiled': ['zap'],
	'mob:yog-fist-rotting': ['zap'],
	'mob:yog-fist-rusted': ['zap'],
	'mob:yog-fist-dark': ['zap'],
	'mob:yog-fist-bright': ['zap', 'ray'],
	// `DM100Sprite.java:99` LIGHTNING.
	'mob:dm100': ['lightning'],
	'mob:vault-dm100': ['lightning'],
	// `DM200Sprite.java:81` GAS.
	'mob:dm200': ['gas'],
	'mob:vault-dm200': ['gas'],
	// `DM201Sprite.java:85/89`: MISS up front, GAS when the corrosion bolt lands.
	'mob:dm201': ['miss', 'gas'],
	// `DM300Sprite.java:100` GAS for the toxic bolt.
	'mob:dm300': ['gas'],
})

/**
 * Sprite death cues. `DM300Sprite.java:128` and `PylonSprite.java:86` play BLAST
 * when the death animation starts; every other mob is silent (only `Hero` has a
 * generic `DEATH` sound, `Hero.java:2300`).
 */
export const MOB_DEATH_SOUNDS: Readonly<Record<string, readonly SoundName[]>> = Object.freeze({
	'mob:dm300': ['blast'],
	'mob:pylon': ['blast'],
})

/** Attack flags this table interprets, mirroring the upstream sprite overrides. */
export interface MobAttackFlags {
	/** `DM300Sprite.java:110` ROCKS on the slam animation, not the toxic zap. */
	readonly rocks?: boolean
	/** DM300's supercharged fireball has no sprite sound (`charge()` is silent). */
	readonly fireball?: boolean
}

/**
 * Sounds a mob's ranged attack should make, or `null` when the table has no
 * entry (unknown zaps are silent upstream unless their sprite plays a cue).
 */
export function mobAttackSounds(typeId: string | undefined, flags: MobAttackFlags = {}): readonly SoundName[] | null {
	if (!typeId) return null
	if (flags.rocks === true) return ['rocks']
	if (flags.fireball === true) return []
	return MOB_ATTACK_SOUNDS[typeId] ?? null
}

/** Sounds a mob's death should make, or `null` for the silent default. */
export function mobDeathSounds(typeId: string | undefined): readonly SoundName[] | null {
	if (!typeId) return null
	return MOB_DEATH_SOUNDS[typeId] ?? null
}