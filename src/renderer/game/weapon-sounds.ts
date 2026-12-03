/*
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Per-weapon hit sound table, 2026.
 *
 * `KindOfWeapon` (`KindOfWeapon.java:120-121`) ships `hitSound = HIT` and
 * `hitSoundPitch = 1f`; every weapon subclass that wants a different sample
 * assigns the field in its constructor. `Hero.hitSound` (`Hero.java:432-440`)
 * then plays `belongings.attackingWeapon().hitSound(pitch)`, so the sample is a
 * property of the weapon, not of the hit. This module mirrors that table for the
 * port's weapon type ids (one upstream class each, see `content-items.ts`
 * `sourcePaths`). Presentation only: no world mutation and no `Math.random`.
 *
 * `KindOfWeapon` also ships `hitSoundPitch = 1f`; the weapons that override it
 * are listed in `WEAPON_HIT_PITCHES`. The caller multiplies it by the per-swing
 * `Random.Float(0.87,1.15)` from `Char.attack`.
 */
import type { SoundName } from './audio-cues'

/** Weapons grouped by the sample upstream assigns, in `Assets.Sounds` order. */
const WEAPONS_BY_SOUND: Readonly<Record<string, readonly string[]>> = Object.freeze({
	// `HIT_SLASH`: bladed melee weapons and the bladed missiles.
	hit_slash: [
		'item:battleaxe', 'item:glaive', 'item:greataxe', 'item:greatsword', 'item:handaxe',
		'item:katana', 'item:longsword', 'item:rapier', 'item:runic-blade', 'item:scimitar',
		'item:shortsword', 'item:sickle', 'item:sword', 'item:war-scythe', 'item:worn-shortsword',
		'item:throwing-knife', 'item:tomahawk', 'item:trident',
	],
	// `HIT_STAB`: daggers, spears and the piercing missiles.
	hit_stab: [
		'item:assassins-blade', 'item:dagger', 'item:dirk', 'item:sai', 'item:spear',
		'item:fishing-spear', 'item:javelin', 'item:kunai', 'item:shuriken',
		'item:throwing-spear', 'item:throwing-spike',
	],
	// `HIT_CRUSH`: blunt melee weapons and the blunt missiles.
	hit_crush: [
		'item:cudgel', 'item:flail', 'item:gauntlet', 'item:mace', 'item:quarterstaff',
		'item:warhammer', 'item:heavy-boomerang', 'item:throwing-club', 'item:throwing-hammer',
	],
	// `HIT_ARROW`: `Dart` (all twelve tipped variants inherit it) and `SpiritBow`.
	hit_arrow: [
		'item:dart', 'item:rot-dart', 'item:spirit-bow',
		'item:adrenaline-dart', 'item:blinding-dart', 'item:chilling-dart', 'item:cleansing-dart',
		'item:displacing-dart', 'item:healing-dart', 'item:holy-dart', 'item:incendiary-dart',
		'item:paralytic-dart', 'item:poison-dart', 'item:shocking-dart',
	],
	// Weapons that keep the `KindOfWeapon` default.
	hit: [
		'item:crossbow', 'item:gloves', 'item:mages-staff', 'item:roundshield', 'item:whip',
		'item:bolas', 'item:throwing-stone', 'item:force-cube', 'item:pickaxe', 'item:greatshield',
	],
})

/** Weapon type id -> the sample `Hero.hitSound` plays with it equipped. */
export const WEAPON_HIT_SOUNDS: Readonly<Record<string, SoundName>> = Object.freeze(
	Object.entries(WEAPONS_BY_SOUND).reduce<Record<string, SoundName>>((table, [sound, ids]) => {
		for (const id of ids) table[id] = sound as SoundName
		return table
	}, {}),
)

/** Weapons whose `hitSoundPitch` is not the `1f` default. */
export const WEAPON_HIT_PITCHES: Readonly<Record<string, number>> = Object.freeze({
	// Melee (`items/weapon/melee/*.java`, constructor assignment).
	'item:worn-shortsword': 1.1, 'item:shortsword': 1.1, 'item:battleaxe': 0.9,
	'item:war-scythe': 0.9, 'item:glaive': 0.8, 'item:katana': 1.1, 'item:rapier': 1.3,
	'item:scimitar': 1.2, 'item:assassins-blade': 0.9, 'item:dagger': 1.1, 'item:sai': 1.3,
	'item:spear': 0.9, 'item:cudgel': 1.2, 'item:flail': 0.8, 'item:gauntlet': 1.2,
	'item:gloves': 1.3, 'item:mages-staff': 1.1, 'item:whip': 1.1,
	// Missiles (`items/weapon/missiles/*.java`); `Dart` covers every tipped dart.
	'item:fishing-spear': 1.1, 'item:kunai': 1.1, 'item:shuriken': 1.2,
	'item:throwing-club': 1.1, 'item:throwing-hammer': 0.8, 'item:throwing-knife': 1.2,
	'item:throwing-spike': 1.2, 'item:throwing-stone': 1.1, 'item:tomahawk': 0.9,
	'item:trident': 0.9, 'item:dart': 1.3,
})

/**
 * The sample a hero attack should play, or `null` when the attacker is not
 * carrying a weapon (unarmed attacks keep `Char.hitSound`'s `HIT`, which the
 * caller supplies). Missiles pass their own type id, mirroring
 * `attackingWeapon()` returning the thrown item during `Hero.shoot`.
 */
export function weaponHitSound(typeId: string | undefined): SoundName | null {
	if (!typeId) return null
	return WEAPON_HIT_SOUNDS[typeId] ?? 'hit'
}

/** `KindOfWeapon.hitSoundPitch` for a weapon type id (`1f` when not overridden). */
export function weaponHitPitch(typeId: string | undefined): number {
	if (!typeId) return 1
	return WEAPON_HIT_PITCHES[typeId] ?? 1
}