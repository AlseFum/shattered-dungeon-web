/*
 * Pixel Dungeon
 * Copyright (C) 2012-2015 Oleg Dolya
 *
 * Shattered Pixel Dungeon
 * Copyright (C) 2014-2026 Evan Debenham
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 *
 * Modified 2026: translate base sprite action definitions to TypeScript.
 * Upstream: 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 * Timing semantics and dynamic exceptions are translated from the pinned
 * commit above.
 */

import type { SpriteKey } from './scene'

export interface SpriteAnimation {
	readonly frames: readonly number[]
	readonly fps: number
	readonly loop: boolean
}

/**
 * Exact base upstream Animation definitions, with atlas offsets applied.
 * Hero frames remain relative to its armor-tier band. Rat King uses the
 * default c=0, height=16 film, matching SPRITE_SHEETS.
 *
 * A nonlooping sequence nominally completes after frames.length / fps seconds,
 * including its final sample. Run is a loop, not a movement-duration contract.
 * Dynamic variants (hero sprint/flying, Rat King holidays and Ratmogrify)
 * require separate selection; these entries do not approximate them.
 * Goo's separate pumpAttack is included for explicit charged-attack selection.
 */
export const SPRITE_ACTIONS: Record<SpriteKey, {
	run?: SpriteAnimation
	attack?: SpriteAnimation
	charge?: SpriteAnimation
	die?: SpriteAnimation
	pumpAttack?: SpriteAnimation
	/** `HeroSprite.operate`: lever/container/item-use gesture. */
	operate?: SpriteAnimation
	/** `HeroSprite.read`: scroll read pose. */
	read?: SpriteAnimation
	/** `HeroSprite.fly`: single hovering frame while `Char.flying`. */
	fly?: SpriteAnimation
}> = {
	hero: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [8, 9, 10, 11, 12, 11], fps: 20, loop: false },
		operate: { frames: [16, 17, 16, 17], fps: 8, loop: false },
		read: { frames: [19, 20, 20, 20, 20, 20, 20, 20, 20, 19], fps: 20, loop: false },
		fly: { frames: [18], fps: 1, loop: true },
	},
	warrior: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [8, 9, 10, 11, 12, 11], fps: 20, loop: false },
		operate: { frames: [16, 17, 16, 17], fps: 8, loop: false },
		read: { frames: [19, 20, 20, 20, 20, 20, 20, 20, 20, 19], fps: 20, loop: false },
		fly: { frames: [18], fps: 1, loop: true },
	},
	mage: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [8, 9, 10, 11, 12, 11], fps: 20, loop: false },
		operate: { frames: [16, 17, 16, 17], fps: 8, loop: false },
		read: { frames: [19, 20, 20, 20, 20, 20, 20, 20, 20, 19], fps: 20, loop: false },
		fly: { frames: [18], fps: 1, loop: true },
	},
	rogue: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [8, 9, 10, 11, 12, 11], fps: 20, loop: false },
		operate: { frames: [16, 17, 16, 17], fps: 8, loop: false },
		read: { frames: [19, 20, 20, 20, 20, 20, 20, 20, 20, 19], fps: 20, loop: false },
		fly: { frames: [18], fps: 1, loop: true },
	},
	huntress: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [8, 9, 10, 11, 12, 11], fps: 20, loop: false },
		operate: { frames: [16, 17, 16, 17], fps: 8, loop: false },
		read: { frames: [19, 20, 20, 20, 20, 20, 20, 20, 20, 19], fps: 20, loop: false },
		fly: { frames: [18], fps: 1, loop: true },
	},
	duelist: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [8, 9, 10, 11, 12, 11], fps: 20, loop: false },
		operate: { frames: [16, 17, 16, 17], fps: 8, loop: false },
		read: { frames: [19, 20, 20, 20, 20, 20, 20, 20, 20, 19], fps: 20, loop: false },
		fly: { frames: [18], fps: 1, loop: true },
	},
	cleric: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [8, 9, 10, 11, 12, 11], fps: 20, loop: false },
		operate: { frames: [16, 17, 16, 17], fps: 8, loop: false },
		read: { frames: [19, 20, 20, 20, 20, 20, 20, 20, 20, 19], fps: 20, loop: false },
		fly: { frames: [18], fps: 1, loop: true },
	},

	rat: {
		run: { frames: [6, 7, 8, 9, 10], fps: 10, loop: true },
		attack: { frames: [2, 3, 4, 5, 0], fps: 15, loop: false },
		die: { frames: [11, 12, 13, 14], fps: 10, loop: false },
	},
	albino: {
		run: { frames: [22, 23, 24, 25, 26], fps: 10, loop: true },
		attack: { frames: [18, 19, 20, 21], fps: 15, loop: false },
		die: { frames: [27, 28, 29, 30], fps: 10, loop: false },
	},
	gnoll: {
		run: { frames: [4, 5, 6, 7], fps: 12, loop: true },
		attack: { frames: [2, 3, 0], fps: 12, loop: false },
		die: { frames: [8, 9, 10], fps: 12, loop: false },
	},
	'gnoll-guard': {
		run: { frames: [4, 5, 6, 7], fps: 12, loop: true },
		attack: { frames: [2, 3, 0], fps: 12, loop: false },
		die: { frames: [8, 9, 10], fps: 12, loop: false },
	},
	'gnoll-sapper': {
		run: { frames: [4, 5, 6, 7], fps: 12, loop: true },
		attack: { frames: [2, 3, 0], fps: 12, loop: false },
		die: { frames: [8, 9, 10], fps: 12, loop: false },
	},
	// GnollTricksterSprite keeps the GNOLL film at c = 42.
	'gnoll-trickster': {
		run: { frames: [46, 47, 48, 49], fps: 12, loop: true },
		attack: { frames: [44, 45, 42], fps: 12, loop: false },
		die: { frames: [50, 51, 52], fps: 12, loop: false },
	},
	'gnoll-exile': {
		run: { frames: [25, 26, 27, 28], fps: 12, loop: true },
		attack: { frames: [23, 24, 21], fps: 12, loop: false },
		die: { frames: [29, 30, 31], fps: 12, loop: false },
	},
	crab: {
		run: { frames: [3, 4, 5, 6], fps: 15, loop: true },
		attack: { frames: [7, 8, 9], fps: 12, loop: false },
		die: { frames: [10, 11, 12, 13], fps: 12, loop: false },
	},
	'great-crab': {
		run: { frames: [35, 36, 37, 38], fps: 10, loop: true },
		attack: { frames: [39, 40, 41], fps: 12, loop: false },
		die: { frames: [42, 43, 44, 45], fps: 12, loop: false },
	},
	'hermit-crab': {
		run: { frames: [19, 20, 21, 22], fps: 10, loop: true },
		attack: { frames: [23, 24, 25], fps: 12, loop: false },
		die: { frames: [26, 27, 28, 29], fps: 12, loop: false },
	},
	swarm: {
		run: { frames: [0, 1, 2, 3, 4, 5], fps: 15, loop: true },
		attack: { frames: [6, 7, 8, 9], fps: 20, loop: false },
		die: { frames: [10, 11, 12, 13, 14], fps: 15, loop: false },
	},
	snake: {
		run: { frames: [4, 5, 6, 7], fps: 8, loop: true },
		attack: { frames: [8, 9, 10, 9, 0], fps: 15, loop: false },
		die: { frames: [11, 12, 13], fps: 10, loop: false },
	},
	slime: {
		run: { frames: [0, 2, 3, 3, 2, 0], fps: 10, loop: true },
		attack: { frames: [2, 3, 4, 6, 5], fps: 15, loop: false },
		die: { frames: [0, 5, 6, 7], fps: 10, loop: false },
	},
	'caustic-slime': {
		run: { frames: [9, 11, 12, 12, 11, 9], fps: 10, loop: true },
		attack: { frames: [11, 12, 13, 15, 14], fps: 15, loop: false },
		die: { frames: [9, 14, 15, 16], fps: 10, loop: false },
	},
	ratking: {
		run: { frames: [2, 3, 4, 5, 6], fps: 10, loop: true },
		attack: { frames: [0], fps: 15, loop: false },
		die: { frames: [0], fps: 10, loop: false },
	},
	goo: {
		run: { frames: [3, 2, 1, 2], fps: 15, loop: true },
		attack: { frames: [8, 9, 10], fps: 10, loop: false },
		die: { frames: [5, 6, 7], fps: 10, loop: false },
		pumpAttack: { frames: [4, 3, 2, 1, 0, 7], fps: 20, loop: false },
	},
	thief: {
		run: { frames: [0, 0, 2, 3, 3, 4], fps: 15, loop: true },
		attack: { frames: [10, 11, 12, 0], fps: 12, loop: false },
		die: { frames: [5, 6, 7, 8, 9], fps: 10, loop: false },
	},
	piranha: {
		run: { frames: [0, 1, 2, 1], fps: 8, loop: true },
		attack: { frames: [3, 4, 5, 6, 7, 8, 9, 10, 11], fps: 20, loop: false },
		die: { frames: [12, 13, 14], fps: 4, loop: false },
	},
	mimic: {
		run: { frames: [3, 4, 5, 6, 6, 5, 4], fps: 10, loop: true },
		attack: { frames: [3, 7, 8, 9], fps: 10, loop: false },
		die: { frames: [10, 11, 12], fps: 5, loop: false },
	},
	'golden-mimic': {
		run: { frames: [19, 20, 21, 22, 22, 21, 20], fps: 10, loop: true },
		attack: { frames: [19, 23, 24, 25], fps: 10, loop: false },
		die: { frames: [26, 27, 28], fps: 5, loop: false },
	},
	'ebony-mimic': {
		run: { frames: [51, 52, 53, 54, 54, 53, 52], fps: 10, loop: true },
		attack: { frames: [51, 55, 56, 57], fps: 10, loop: false },
		die: { frames: [58, 59, 60], fps: 5, loop: false },
	},
	'crystal-mimic': {
		run: { frames: [35, 36, 37, 38, 38, 37, 36], fps: 10, loop: true },
		attack: { frames: [35, 39, 40, 41], fps: 10, loop: false },
		die: { frames: [42, 43, 44], fps: 5, loop: false },
	},
	// CrystalWispSprite.Blue (c = 0): run 0,0,0,1; attack 2..5; die 6..12,11.
	'crystal-wisp': {
		run: { frames: [0, 0, 0, 1], fps: 12, loop: true },
		attack: { frames: [2, 3, 4, 5], fps: 16, loop: false },
		die: { frames: [6, 7, 8, 9, 10, 11, 12, 11], fps: 15, loop: false },
	},
	// CrystalGuardianSprite.Blue (c = 0): run 2..7; attack 8..10; die 11..15,15.
	'crystal-guardian': {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 15, loop: true },
		attack: { frames: [8, 9, 10], fps: 12, loop: false },
		die: { frames: [11, 12, 13, 14, 15, 15], fps: 5, loop: false },
	},
	// CrystalSpireSprite.Blue (c = 0): run/attack/zap are `idle.clone()`, so the
	// single idle frame; die is frame 4 at 1 fps.
	'crystal-spire': {
		run: { frames: [0], fps: 1, loop: true },
		attack: { frames: [0], fps: 1, loop: false },
		die: { frames: [4], fps: 1, loop: false },
	},
	// BeeSprite: idle 0,1,1,0,2,2 @12; run @15; attack 3..6 @20; die 7..10 @20.
	bee: {
		run: { frames: [0, 1, 1, 0, 2, 2], fps: 15, loop: true },
		attack: { frames: [3, 4, 5, 6], fps: 20, loop: false },
		die: { frames: [7, 8, 9, 10], fps: 20, loop: false },
	},
	// BlacksmithSprite / WandmakerSprite are stationary NPCs: run and die are
	// both frame 0, and there is no attack animation.
	blacksmith: {
		run: { frames: [0], fps: 1, loop: true },
		die: { frames: [0], fps: 1, loop: false },
	},
	wandmaker: {
		run: { frames: [0], fps: 1, loop: true },
		die: { frames: [0], fps: 1, loop: false },
	},
	// ImpSprite: idle(10, true); run(20, true) is frame 0; die(10, false) is 0.
	imp: {
		run: { frames: [0], fps: 20, loop: true },
		die: { frames: [0], fps: 10, loop: false },
	},
	// GhostSprite: idle 0,1 @2; run 0,1; attack 0,2,3; die 0,4..7.
	'sad-ghost': {
		run: { frames: [0, 1], fps: 10, loop: true },
		attack: { frames: [0, 2, 3], fps: 10, loop: false },
		die: { frames: [0, 4, 5, 6, 7], fps: 8, loop: false },
	},
	// RipperSprite: run 3..8 @15; attack/stab 0,9,10,9 @15; die 1,13..16.
	ripper: {
		run: { frames: [3, 4, 5, 6, 7, 8], fps: 15, loop: true },
		attack: { frames: [0, 9, 10, 9], fps: 12, loop: false },
		die: { frames: [1, 13, 14, 15, 16], fps: 15, loop: false },
	},
	// RotHeartSprite: everything but `die` is frame 0; die 1..7,7,7 @8.
	'rot-heart': {
		run: { frames: [0], fps: 1, loop: true },
		attack: { frames: [0], fps: 1, loop: false },
		die: { frames: [1, 2, 3, 4, 5, 6, 7, 7, 7], fps: 8, loop: false },
	},
	// RotLasherSprite: attack 0,1,2,2,1 @15; die 3..6.
	'rot-lasher': {
		run: { frames: [0], fps: 1, loop: true },
		attack: { frames: [0, 1, 2, 2, 1], fps: 24, loop: false },
		die: { frames: [3, 4, 5, 6], fps: 12, loop: false },
	},
	// GnollGeomancerSprite (live, ofs = 0): run 4..7 @12; attack 2,3,0 @12; die 8..10.
	'gnoll-geomancer': {
		run: { frames: [4, 5, 6, 7], fps: 12, loop: true },
		attack: { frames: [2, 3, 0], fps: 12, loop: false },
		die: { frames: [8, 9, 10], fps: 12, loop: false },
	},
	// SpawnerSprite only defines idle (8, true) over frames 0..15.
	'demon-spawner': {
		run: { frames: [0], fps: 8, loop: true },
		die: { frames: [0], fps: 8, loop: false },
	},
	// PhantomPiranhaSprite (c = 21): run(20) c+0,c+1,c+2,c+1; attack(20) c+3..c+11;
	// die(4) c+12..c+14.
	'phantom-piranha': {
		run: { frames: [21, 22, 23, 22], fps: 20, loop: true },
		attack: { frames: [24, 25, 26, 27, 28, 29, 30, 31, 32], fps: 20, loop: false },
		die: { frames: [33, 34, 35], fps: 4, loop: false },
	},
	// ElementalSprite.Chaos (c = 56): run c+0,c+1,c+3 @12; attack c+4..c+6 @15;
	// die c+7..c+13,c+12 @15.
	'chaos-elemental': {
		run: { frames: [56, 57, 59], fps: 12, loop: true },
		attack: { frames: [60, 61, 62], fps: 15, loop: false },
		die: { frames: [63, 64, 65, 66, 67, 68, 69, 68], fps: 15, loop: false },
	},
	// ElementalSprite.NewbornFire (c = 14): same animation layout.
	'newborn-fire-elemental': {
		run: { frames: [14, 15, 17], fps: 12, loop: true },
		attack: { frames: [18, 19, 20], fps: 15, loop: false },
		die: { frames: [21, 22, 23, 24, 25, 26, 27, 26], fps: 15, loop: false },
	},
	// ShamanSprite.Vault (c = 63): run c+4..c+7 @12; attack c+2,c+3,c+0 @12; die c+8..c+10.
	'shaman-vault': {
		run: { frames: [67, 68, 69, 70], fps: 12, loop: true },
		attack: { frames: [65, 66, 63], fps: 12, loop: false },
		die: { frames: [71, 72, 73], fps: 12, loop: false },
	},
	// SkeletonSprite.Vault (c = 21): run 4+c..9+c @15; attack 14+c,15+c,16+c; die 10+c..13+c.
	'skeleton-vault': {
		run: { frames: [25, 26, 27, 28, 29, 30], fps: 15, loop: true },
		attack: { frames: [35, 36, 37], fps: 15, loop: false },
		die: { frames: [31, 32, 33, 34], fps: 12, loop: false },
	},
	// DM100Sprite.Vault (c = 16): run 6+c..9+c @12; attack 2+c,3+c,4+c,0+c; die 10+c..15+c.
	'dm100-vault': {
		run: { frames: [22, 23, 24, 25], fps: 12, loop: true },
		attack: { frames: [18, 19, 20, 16], fps: 12, loop: false },
		die: { frames: [26, 27, 28, 29, 30, 31], fps: 12, loop: false },
	},
	// DM200Sprite.Vault (c = 24): run c+2,c+3 @10; attack c+4..c+6 @15; die c+9..c+11 @8.
	'dm200-vault': {
		run: { frames: [26, 27], fps: 10, loop: true },
		attack: { frames: [28, 29, 30], fps: 15, loop: false },
		die: { frames: [33, 34, 35], fps: 8, loop: false },
	},
	// SentrySprite: run/attack/die are `idle.clone()`, i.e. the same single frame.
	sentry: {
		run: { frames: [0], fps: 1, loop: true },
		die: { frames: [0], fps: 1, loop: false },
	},
	'sentry-vault': {
		run: { frames: [1], fps: 1, loop: true },
		die: { frames: [1], fps: 1, loop: false },
	},
	'sentry-laser': {
		run: { frames: [2], fps: 1, loop: true },
		die: { frames: [2], fps: 1, loop: false },
	},
	// VaultMirrorSprite / VaultTokenDoorSprite: every action is `idle.clone()`,
	// so a single idle sample is representative for the die/run hooks.
	'vault-mirror': {
		run: { frames: [0], fps: 15, loop: true },
		die: { frames: [0], fps: 15, loop: false },
	},
	'vault-token-door': {
		run: { frames: [0], fps: 1, loop: true },
		die: { frames: [0], fps: 1, loop: false },
	},
	// VaultBossElementalSprite (form 0, c = 0): run c+0..c+3 @12; attack c+4..c+6;
	// die c+7..c+13,c+12 @15.
	'vault-boss-elemental': {
		run: { frames: [0, 1, 2, 3], fps: 12, loop: true },
		attack: { frames: [4, 5, 6], fps: 12, loop: false },
		die: { frames: [7, 8, 9, 10, 11, 12, 13, 12], fps: 15, loop: false },
	},
	// FetidRatSprite: RAT film 16x15, frames 32..46; attack ends back on 32.
	'fetid-rat': {
		run: { frames: [38, 39, 40, 41, 42], fps: 10, loop: true },
		attack: { frames: [34, 35, 36, 37, 32], fps: 15, loop: false },
		die: { frames: [43, 44, 45, 46], fps: 10, loop: false },
	},
	skeleton: {
		run: { frames: [4, 5, 6, 7, 8, 9], fps: 15, loop: true },
		attack: { frames: [14, 15, 16], fps: 15, loop: false },
		die: { frames: [10, 11, 12, 13], fps: 12, loop: false },
	},
	dm100: {
		run: { frames: [6, 7, 8, 9], fps: 12, loop: true },
		attack: { frames: [2, 3, 4, 0], fps: 12, loop: false },
		die: { frames: [10, 11, 12, 13, 14, 15], fps: 12, loop: false },
	},
	guard: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 15, loop: true },
		attack: { frames: [8, 9, 10], fps: 12, loop: false },
		die: { frames: [11, 12, 13, 14], fps: 8, loop: false },
	},
	necromancer: {
		run: { frames: [0, 0, 0, 2, 3, 4], fps: 8, loop: true },
		attack: { frames: [5, 6, 7, 8], fps: 10, loop: false },
		die: { frames: [9, 10, 11, 12], fps: 10, loop: false },
	},
	'necro-skeleton': {
		run: { frames: [4, 5, 6, 7, 8, 9], fps: 15, loop: true },
		attack: { frames: [14, 15, 16], fps: 15, loop: false },
		die: { frames: [10, 11, 12, 13], fps: 12, loop: false },
	},
	bat: {
		run: { frames: [0, 1], fps: 12, loop: true },
		attack: { frames: [2, 3, 0, 1], fps: 12, loop: false },
		die: { frames: [4, 5, 6], fps: 12, loop: false },
	},
	bandit: {
		run: { frames: [21, 21, 23, 24, 24, 25], fps: 15, loop: true },
		attack: { frames: [31, 32, 33], fps: 12, loop: false },
		die: { frames: [25, 27, 28, 29, 30], fps: 10, loop: false },
	},
	'spectral-necromancer': {
		run: { frames: [16, 16, 16, 18, 19, 20], fps: 8, loop: true },
		attack: { frames: [21, 22, 23, 24], fps: 10, loop: false },
		die: { frames: [25, 26, 27, 28], fps: 10, loop: false },
	},
	wraith: {
		run: { frames: [0, 1], fps: 10, loop: true },
		attack: { frames: [0, 2, 3], fps: 10, loop: false },
		die: { frames: [0, 4, 5, 6, 7], fps: 8, loop: false },
	},
	// TormentedSpiritSprite: wraith.png with c = 9 (idle 5fps, run/attack 10fps, die 8fps).
	'tormented-spirit': {
		run: { frames: [9, 10], fps: 10, loop: true },
		attack: { frames: [9, 11, 12], fps: 10, loop: false },
		die: { frames: [9, 13, 14, 15, 16], fps: 8, loop: false },
	},
	brute: {
		run: { frames: [4, 5, 6, 7], fps: 12, loop: true },
		attack: { frames: [2, 3, 0], fps: 12, loop: false },
		die: { frames: [8, 9, 10], fps: 12, loop: false },
	},
	'shaman-red': {
		run: { frames: [4, 5, 6, 7], fps: 12, loop: true },
		attack: { frames: [2, 3, 0], fps: 12, loop: false },
		die: { frames: [8, 9, 10], fps: 12, loop: false },
	},
	'shaman-blue': {
		run: { frames: [25, 26, 27, 28], fps: 12, loop: true },
		attack: { frames: [23, 24, 21], fps: 12, loop: false },
		die: { frames: [29, 30, 31], fps: 12, loop: false },
	},
	'shaman-purple': {
		run: { frames: [46, 47, 48, 49], fps: 12, loop: true },
		attack: { frames: [44, 45, 42], fps: 12, loop: false },
		die: { frames: [50, 51, 52], fps: 12, loop: false },
	},
	'armored-brute': {
		run: { frames: [25, 26, 27, 28], fps: 12, loop: true },
		attack: { frames: [23, 24], fps: 12, loop: false },
		die: { frames: [29, 30, 31], fps: 12, loop: false },
	},
	spinner: {
		run: { frames: [0, 2, 0, 3], fps: 1000, loop: true },
		attack: { frames: [0, 4, 5, 0], fps: 1000, loop: false },
		die: { frames: [6, 7, 8, 9], fps: 1000, loop: false },
	},
	dm200: {
		run: { frames: [2, 3], fps: 10, loop: true },
		attack: { frames: [4, 5, 6], fps: 15, loop: false },
		die: { frames: [9, 10, 11], fps: 8, loop: false },
	},
	dm201: {
		run: { frames: [12, 13], fps: 2, loop: true },
		attack: { frames: [16, 17, 18], fps: 15, loop: false },
		die: { frames: [21, 22, 23], fps: 8, loop: false },
	},
	ghoul: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 5, loop: true },
		attack: { frames: [0, 8, 9], fps: 5, loop: false },
		die: { frames: [0, 10, 11, 12, 13], fps: 5, loop: false },
	},
	warlock: {
		run: { frames: [0, 2, 3, 4], fps: 10, loop: true },
		attack: { frames: [0, 5, 6], fps: 10, loop: false },
		die: { frames: [0, 7, 8, 8, 9, 10], fps: 10, loop: false },
	},
	'fire-elemental': {
		run: { frames: [0, 1, 3], fps: 10, loop: true },
		attack: { frames: [4, 5, 6], fps: 10, loop: false },
		die: { frames: [7, 8, 9, 10, 11, 12, 13, 12], fps: 10, loop: false },
	},
	monk: {
		run: { frames: [11, 12, 13, 14, 15, 16], fps: 10, loop: true },
		attack: { frames: [3, 4, 3, 4], fps: 10, loop: false },
		die: { frames: [1, 7, 8, 8, 9, 10], fps: 10, loop: false },
	},
	golem: {
		run: { frames: [2, 3, 4, 5], fps: 10, loop: true },
		attack: { frames: [6, 7, 8], fps: 10, loop: false },
		die: { frames: [9, 10, 11, 12, 13], fps: 10, loop: false },
	},
	senior: {
		run: { frames: [28, 29, 30, 31, 32, 33], fps: 15, loop: true },
		attack: { frames: [20, 21, 20, 21], fps: 12, loop: false },
		die: { frames: [18, 24, 25, 25, 26, 27], fps: 10, loop: false },
	},
	succubus: {
		run: { frames: [3, 4, 5, 6, 7, 8], fps: 10, loop: true },
		attack: { frames: [9, 10, 11], fps: 10, loop: false },
		die: { frames: [12], fps: 10, loop: false },
	},
	eye: {
		run: { frames: [5, 6], fps: 10, loop: true },
		attack: { frames: [4, 3], fps: 10, loop: false },
		die: { frames: [7, 8, 9], fps: 10, loop: false },
	},
	scorpio: {
		run: { frames: [5, 5, 6, 6], fps: 10, loop: true },
		attack: { frames: [0, 3, 4], fps: 10, loop: false },
		die: { frames: [0, 7, 8, 9, 10], fps: 10, loop: false },
	},
	acidic: {
		run: { frames: [20, 21], fps: 4, loop: true },
		attack: { frames: [15, 18, 19], fps: 15, loop: false },
		die: { frames: [15, 22, 23, 24, 25], fps: 12, loop: false },
	},
	tengu: {
		run: { frames: [2, 3, 4, 5, 0], fps: 10, loop: true },
		attack: { frames: [6, 7, 7, 0], fps: 10, loop: false },
		die: { frames: [8, 9, 10, 10, 10, 10, 10, 10], fps: 10, loop: false },
	},
	dm300: {
		run: { frames: [0, 2], fps: 10, loop: true },
		attack: { frames: [3, 4, 5], fps: 15, loop: false },
		// `DM300Sprite.charge` is an unaffected 4fps loop over the normal and
		// supercharged frames; the renderer keeps it until movement/attack.
		charge: { frames: [0, 10], fps: 4, loop: true },
		// `DM300Sprite.die` alternates both charge bands twenty times.
		die: { frames: [0, 10, 0, 10, 0, 10, 0, 10, 0, 10, 0, 10, 0, 10, 0, 10, 0, 10, 0, 10], fps: 20, loop: false },
	},
	pylon: {
		run: { frames: [0], fps: 1, loop: true },
		die: { frames: [0, 1, 2], fps: 10, loop: false },
	},
	king: {
		run: { frames: [3, 4, 5, 6, 7, 8], fps: 15, loop: true },
		attack: { frames: [9, 10, 11], fps: 15, loop: false },
		die: { frames: [12, 13, 14, 15], fps: 8, loop: false },
	},
	yog: {
		run: { frames: [0], fps: 8, loop: true },
		attack: { frames: [0], fps: 8, loop: false },
		die: { frames: [0, 7, 8, 9], fps: 8, loop: false },
	},
	larva: {
		run: { frames: [0, 1, 2, 3], fps: 12, loop: true },
		attack: { frames: [6, 5, 7], fps: 15, loop: false },
		die: { frames: [8], fps: 10, loop: false },
	},
	'yog-fist': {
		run: { frames: [0, 1], fps: 8, loop: true },
		attack: { frames: [0], fps: 8, loop: false },
		die: { frames: [0, 2, 3, 4], fps: 8, loop: false },
	},
	'frost-elemental': {
		run: { frames: [14, 15, 17], fps: 10, loop: true },
		attack: { frames: [18, 19, 20], fps: 10, loop: false },
		die: { frames: [21, 22, 23, 24, 25, 26, 27, 26], fps: 10, loop: false },
	},
	'shock-elemental': {
		run: { frames: [28, 29, 31], fps: 10, loop: true },
		attack: { frames: [32, 33, 34], fps: 10, loop: false },
		die: { frames: [35, 36, 37, 38, 39, 40, 41, 40], fps: 10, loop: false },
	},
	// ShopkeeperSprite: run/attack clone the idle animation; die is frame 0 at 20fps.
	shopkeeper: {
		run: { frames: [1, 1, 1, 1, 1, 0, 0, 0, 0], fps: 10, loop: true },
		attack: { frames: [1, 1, 1, 1, 1, 0, 0, 0, 0], fps: 10, loop: true },
		die: { frames: [0], fps: 20, loop: false },
	},
	// StatueSprite: run(15) 2..7, attack(12) 8..10, die(5) 11..15.
	guardian: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 15, loop: true },
		attack: { frames: [8, 9, 10], fps: 12, loop: false },
		die: { frames: [11, 12, 13, 14, 15, 15], fps: 5, loop: false },
	},
	// Same StatueSprite film. ArmoredStatue.setArmor's tier offset (tierFrames
	// 0/21/32/43/54/65 and armorless death) is a recorded presentation gap.
	statue: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 15, loop: true },
		attack: { frames: [8, 9, 10], fps: 12, loop: false },
		die: { frames: [11, 12, 13, 14, 15, 15], fps: 5, loop: false },
	},
	// SheepSprite: run/attack are idle clones; die is frame 0 at 20fps.
	sheep: {
		run: { frames: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 0], fps: 8, loop: true },
		attack: { frames: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 0], fps: 8, loop: true },
		die: { frames: [0], fps: 20, loop: false },
	},
	// LotusSprite: run/attack/die all sample frame 0.
	lotus: {
		run: { frames: [0], fps: 1, loop: true },
		attack: { frames: [0], fps: 1, loop: false },
		die: { frames: [0], fps: 1, loop: false },
	},
	// SpiritHawk.HawkSprite: run is the idle pair; attack ends on idle frames.
	'hawk-ally': {
		run: { frames: [0, 1], fps: 8, loop: true },
		attack: { frames: [2, 3, 0, 1], fps: 12, loop: false },
		die: { frames: [4, 5, 6], fps: 12, loop: false },
	},
	// SmokeBomb.NinjaLogSprite: everything but death is frame 0.
	'ninja-log': {
		run: { frames: [0], fps: 1, loop: true },
		attack: { frames: [0], fps: 1, loop: false },
		die: { frames: [1, 2, 3, 4], fps: 12, loop: false },
	},
	// ShadowClone.ShadowSprite: run/attack from HeroSprite, death is frame 0.
	shadow: {
		run: { frames: [2, 3, 4, 5, 6, 7], fps: 20, loop: true },
		attack: { frames: [13, 14, 15, 0], fps: 15, loop: false },
		die: { frames: [0], fps: 20, loop: false },
	},
}

/**
 * `PowerOfMany.LightAllySprite.die`: `die = new Animation(20, false)` with
 * `die.frames(film, 0)`, i.e. the one idle frame. It is not the party hero's
 * multi-frame death clip.
 */
export const LIGHT_ALLY_DIE: SpriteAnimation = { frames: [0], fps: 20, loop: false }
