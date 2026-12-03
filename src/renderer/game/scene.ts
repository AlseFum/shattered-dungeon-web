import type { HeroClass, ItemState, WorldState } from '../../game/contracts'
import { ITEM_DEFINITIONS_BY_ID, MOB_DEFINITIONS_BY_ID } from '../../game/content'
import { SUPPLEMENTAL_MOB_DEFINITIONS } from '../../game/supplemental-content'
import { BONES_ICON, CHEST_ICON, CRYSTAL_CHEST_ICON, REMAINS_ICON, TOMB_ICON, worldItemIcon, type ItemIcon } from '../../ui/game/item-icons'
import { appearanceForType, appearancesForRun } from '../../game/item-appearance'
import { seedForDepth } from '../../game/generation'
import { projectTileVisuals, type TileVisuals } from './tile-visuals'
import { trapFrame } from './trap-visuals'
import { readKeyWalls } from '../../game/engine-artifacts'
import { CHALLENGE_ARENA_COMPONENT_ID, readChallengeArenaData } from '../../game/exotic-scrolls'

/**
 * Pixel Dungeon Copyright (C) 2012-2015 Oleg Dolya
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web scene projection, 2026.
 *
 * Sprite geometry is derived from the pinned sources:
 *   sprites/HeroSprite.java, RatSprite.java, GnollSprite.java, CrabSprite.java,
 *   SwarmSprite.java, SnakeSprite.java, SlimeSprite.java, AlbinoSprite.java,
 *   RatKingSprite.java, GooSprite.java, GnollExileSprite.java,
 *   HermitCrabSprite.java, CausticSlimeSprite.java, ThiefSprite.java
 * and `Assets.Sprites`. No guessed atlas indexing.
 *
 * This module is a pure projection: it never mutates WorldState, never uses
 * gameplay RNG and performs no rendering itself.
 */

/**
 * Sprite sheets used by the first batch. `idle` is the exact upstream idle
 * Animation sample order, including the per-sheet `c` offsets already applied
 * by the upstream sprite class. `fps` is the Animation delay value (upstream
 * `new Animation(fps, true)` is frames per second).
 */
export type SpriteKey =
	| 'hero'
	| 'warrior'
	| 'mage'
	| 'rogue'
	| 'huntress'
	| 'duelist'
	| 'cleric'
	| 'rat'
	| 'albino'
	| 'gnoll'
	| 'gnoll-exile'
	| 'gnoll-guard'
	| 'gnoll-sapper'
	| 'gnoll-trickster'
	| 'crab'
	| 'hermit-crab'
	| 'great-crab'
	| 'swarm'
	| 'snake'
	| 'slime'
	| 'caustic-slime'
	| 'ratking'
	| 'goo'
	| 'thief'
	| 'piranha'
	| 'mimic'
	| 'golden-mimic'
	| 'ebony-mimic'
	| 'crystal-mimic'
	| 'crystal-wisp'
	| 'crystal-spire'
	| 'crystal-guardian'
	| 'fetid-rat'
	| 'bee'
	| 'blacksmith'
	| 'imp'
	| 'wandmaker'
	| 'sad-ghost'
	| 'ripper'
	| 'rot-heart'
	| 'rot-lasher'
	| 'gnoll-geomancer'
	| 'demon-spawner'
	| 'phantom-piranha'
	| 'chaos-elemental'
	| 'newborn-fire-elemental'
	| 'shaman-vault'
	| 'skeleton-vault'
	| 'dm100-vault'
	| 'dm200-vault'
	| 'sentry'
	| 'sentry-vault'
	| 'sentry-laser'
	| 'vault-mirror'
	| 'vault-token-door'
	| 'vault-boss-elemental'
	| 'skeleton'
	| 'dm100'
	| 'guard'
	| 'necromancer'
	| 'necro-skeleton'
	| 'bat'
	| 'bandit'
	| 'spectral-necromancer'
	| 'wraith'
	| 'tormented-spirit'
	| 'brute'
	| 'shaman-red'
	| 'shaman-blue'
	| 'shaman-purple'
	| 'armored-brute'
	| 'spinner'
	| 'dm200'
	| 'dm201'
	| 'ghoul'
	| 'warlock'
	| 'fire-elemental'
	| 'frost-elemental'
	| 'shock-elemental'
	| 'monk'
	| 'golem'
	| 'senior'
	| 'succubus'
	| 'eye'
	| 'scorpio'
	| 'acidic'
	| 'tengu'
	| 'dm300'
	| 'pylon'
	| 'king'
	| 'yog'
	| 'yog-fist'
	| 'larva'
	| 'shopkeeper'
	| 'sheep'
	| 'lotus'
	| 'hawk-ally'
	| 'ninja-log'
	| 'shadow'
	| 'guardian'
	| 'statue'

export interface SpriteSheet {
	/** Upstream `Assets.Sprites` path, relative to public/assets. */
	readonly path: string
	readonly sheetWidth: number
	readonly sheetHeight: number
	readonly frameWidth: number
	readonly frameHeight: number
	/** Exact upstream idle frame order (already offset by the sprite's `c`). */
	readonly idle: readonly number[]
	/** Upstream Animation delay value, i.e. frames per second. */
	readonly fps: number
	/** HeroSprite tiers(): each armor tier is a full-width band, not a frame row. */
	readonly tierBand: boolean
}

export interface HeroSpriteSource {
	readonly heroClass: HeroClass
	readonly disguise?: { readonly heroClass: HeroClass }
}

function heroClassSprite(hero: HeroSpriteSource): SpriteKey {
	return hero.disguise?.heroClass ?? hero.heroClass
}

const HERO_CLASS_LABELS: Readonly<Record<string, string>> = Object.freeze({
	warrior: '战士', mage: '法师', rogue: '盗贼', huntress: '女猎手', duelist: '决斗家', cleric: '牧师',
})

export const SPRITE_SHEETS: Readonly<Record<SpriteKey, SpriteSheet>> = Object.freeze({
	// HeroSprite: TextureFilm(tiers(), tier, 12, 15); tiers are 256x15 bands.
	hero: {
		path: 'sprites/warrior.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
	warrior: {
		path: 'sprites/warrior.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
	mage: {
		path: 'sprites/mage.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
	rogue: {
		path: 'sprites/rogue.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
	huntress: {
		path: 'sprites/huntress.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
	duelist: {
		path: 'sprites/duelist.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
	cleric: {
		path: 'sprites/cleric.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
	// RatSprite: TextureFilm(texture, 16, 15); idle(2, true) 0,0,0,1.
	rat: {
		path: 'sprites/rat.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 15,
		idle: [0, 0, 0, 1], fps: 2, tierBand: false,
	},
	// AlbinoSprite: same RAT texture, frames 16..30.
	albino: {
		path: 'sprites/rat.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 15,
		idle: [16, 16, 16, 17], fps: 2, tierBand: false,
	},
	// GnollSprite: TextureFilm(texture, 12, 15); idle(2, true).
	gnoll: {
		path: 'sprites/gnoll.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	// GnollExileSprite: same GNOLL texture, c = 21.
	'gnoll-exile': {
		path: 'sprites/gnoll.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [21, 21, 21, 22, 21, 21, 22, 22], fps: 2, tierBand: false,
	},
	// GnollGuardSprite: `TextureFilm(GNOLL_GUARD, 12, 16)`; idle(2, true).
	'gnoll-guard': {
		path: 'sprites/gnoll_guard.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 12, frameHeight: 16,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	// GnollSapperSprite: `TextureFilm(GNOLL_SAPPER, 12, 15)`; idle(2, true).
	'gnoll-sapper': {
		path: 'sprites/gnoll_sapper.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	// GnollTricksterSprite: same GNOLL texture, c = 42, film 12x15; idle(2, true).
	'gnoll-trickster': {
		path: 'sprites/gnoll.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [42, 42, 42, 43, 42, 42, 43, 43], fps: 2, tierBand: false,
	},
	// CrabSprite: TextureFilm(texture, 16, 16); idle(5, true) 0,1,0,2.
	crab: {
		path: 'sprites/crab.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 1, 0, 2], fps: 5, tierBand: false,
	},
	// HermitCrabSprite: same CRAB texture, c = 16.
	'hermit-crab': {
		path: 'sprites/crab.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [16, 17, 16, 18], fps: 5, tierBand: false,
	},
	// GreatCrabSprite: same CRAB texture, c = 32; idle(5, true) 0,1,0,2 (+c).
	'great-crab': {
		path: 'sprites/crab.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [32, 33, 32, 34], fps: 5, tierBand: false,
	},
	// SwarmSprite: TextureFilm(texture, 16, 16); idle(15, true) 0..5.
	swarm: {
		path: 'sprites/swarm.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 1, 2, 3, 4, 5], fps: 15, tierBand: false,
	},
	// SnakeSprite: TextureFilm(texture, 12, 11); exact 30-sample idle.
	snake: {
		path: 'sprites/snake.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 12, frameHeight: 11,
		idle: [
			0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
			1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 2, 1, 1,
		], fps: 10, tierBand: false,
	},
	// SlimeSprite: TextureFilm(texture, 14, 12); idle(3, true) 0,1,1,0.
	slime: {
		path: 'sprites/slime.png', sheetWidth: 128, sheetHeight: 32,
		frameWidth: 14, frameHeight: 12,
		idle: [0, 1, 1, 0], fps: 3, tierBand: false,
	},
	// CausticSlimeSprite: same SLIME texture, c = 9.
	'caustic-slime': {
		path: 'sprites/slime.png', sheetWidth: 128, sheetHeight: 32,
		frameWidth: 14, frameHeight: 12,
		idle: [9, 10, 10, 9], fps: 3, tierBand: false,
	},
	// RatKingSprite: default (non-holiday, non-Ratmogrify) c = 0, height 16.
	ratking: {
		path: 'sprites/ratking.png', sheetWidth: 128, sheetHeight: 128,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 0, 0, 1], fps: 2, tierBand: false,
	},
	// GooSprite: TextureFilm(texture, 20, 14); idle(10, true) 2,1,0,0,1.
	goo: {
		path: 'sprites/goo.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 20, frameHeight: 14,
		idle: [2, 1, 0, 0, 1], fps: 10, tierBand: false,
	},
	// CrystalWispSprite.Blue: `TextureFilm(CRYSTAL_WISP, 12, 14)`, c = 0; idle(1, true).
	'crystal-wisp': {
		path: 'sprites/crystal_wisp.png', sheetWidth: 512, sheetHeight: 16,
		frameWidth: 12, frameHeight: 14,
		idle: [0], fps: 1, tierBand: false,
	},
	// CrystalGuardianSprite.Blue: `TextureFilm(CRYSTAL_GUARDIAN, 12, 15)`, c = 0;
	// idle(2, true) 0,0,0,0,0,1,1.
	'crystal-guardian': {
		path: 'sprites/crystal_guardian.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	// CrystalSpireSprite.Blue: `TextureFilm(CRYSTAL_SPIRE, 29, 40)`, c = 0; idle(1, true)
	// is a single frame. Upstream `updateIdle()` swaps that frame by HP band; the
	// renderer keeps the full-HP frame (no HP-driven sheet selection yet).
	'crystal-spire': {
		path: 'sprites/crystal_spire.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 29, frameHeight: 40,
		idle: [0], fps: 1, tierBand: false,
	},
	// FetidRatSprite: same RAT texture, film 16x15, frames 32..46; idle(2, true).
	'fetid-rat': {
		path: 'sprites/rat.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 15,
		idle: [32, 32, 32, 33], fps: 2, tierBand: false,
	},
	// BeeSprite: `TextureFilm(BEE, 16, 16)`; idle(12, true) 0,1,1,0,2,2.
	bee: {
		path: 'sprites/bee.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 1, 1, 0, 2, 2], fps: 12, tierBand: false,
	},
	// BlacksmithSprite: `TextureFilm(TROLL, 13, 16)`; idle(1, true), 12 samples.
	blacksmith: {
		path: 'sprites/blacksmith.png', sheetWidth: 64, sheetHeight: 16,
		frameWidth: 13, frameHeight: 16,
		idle: [0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 2, 3], fps: 1, tierBand: false,
	},
	// ImpSprite: `TextureFilm(IMP, 12, 14)`; idle(10, true), 53 samples.
	imp: {
		path: 'sprites/imp.png', sheetWidth: 64, sheetHeight: 16,
		frameWidth: 12, frameHeight: 14,
		idle: [
			0, 1, 2, 3, 0, 1, 2, 3, 0, 0, 0, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4,
			0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 3, 0, 0, 0, 4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0, 4, 4, 4, 4, 4, 4, 4, 4,
		], fps: 10, tierBand: false,
	},
	// WandmakerSprite: `TextureFilm(MAKER, 12, 14)`; idle(1, true), 24 samples.
	wandmaker: {
		path: 'sprites/wandmaker.png', sheetWidth: 64, sheetHeight: 16,
		frameWidth: 12, frameHeight: 14,
		idle: [
			0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 3, 3, 3, 3, 3, 2, 1,
		], fps: 1, tierBand: false,
	},
	// GhostSprite (sad ghost): `TextureFilm(GHOST, 14, 15)`; idle(5, true) 0,1.
	'sad-ghost': {
		path: 'sprites/ghost.png', sheetWidth: 128, sheetHeight: 16,
		frameWidth: 14, frameHeight: 15,
		idle: [0, 1], fps: 5, tierBand: false,
	},
	// RipperSprite: `TextureFilm(RIPPER, 15, 14)`; idle(4, true) 1,0,1,2.
	ripper: {
		path: 'sprites/ripper.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 15, frameHeight: 14,
		idle: [1, 0, 1, 2], fps: 4, tierBand: false,
	},
	// RotHeartSprite: `TextureFilm(ROT_HEART, 16, 16)`; idle(2, true) is frame 0.
	'rot-heart': {
		path: 'sprites/rot_heart.png', sheetWidth: 128, sheetHeight: 16,
		frameWidth: 16, frameHeight: 16,
		idle: [0], fps: 2, tierBand: false,
	},
	// RotLasherSprite: `TextureFilm(ROT_LASH, 12, 16)`; idle(2, true) is frame 0.
	'rot-lasher': {
		path: 'sprites/rot_lasher.png', sheetWidth: 128, sheetHeight: 16,
		frameWidth: 12, frameHeight: 16,
		idle: [0], fps: 2, tierBand: false,
	},
	// GnollGeomancerSprite: `TextureFilm(GNOLL_GEOMANCER, 12, 16)`, ofs = 0 (live);
	// idle(2, true) / run 12 / attack 12 / die 12.
	'gnoll-geomancer': {
		path: 'sprites/gnoll_geomancer.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 16,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	// SpawnerSprite: `TextureFilm(SPAWNER, 16, 16)`; idle(8, true) 0..15.
	'demon-spawner': {
		path: 'sprites/spawner.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], fps: 8, tierBand: false,
	},
	// PhantomPiranhaSprite: PIRANHA film 12x16, c = 21; idle(8, true) c+0,c+1,c+2,c+1.
	'phantom-piranha': {
		path: 'sprites/piranha.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 16,
		idle: [21, 22, 23, 22], fps: 8, tierBand: false,
	},
	// ElementalSprite.Chaos: ELEMENTAL film 12x14, c = 56; idle(10, true) c+0..c+2.
	'chaos-elemental': {
		path: 'sprites/elemental.png', sheetWidth: 512, sheetHeight: 32,
		frameWidth: 12, frameHeight: 14,
		idle: [56, 57, 58], fps: 10, tierBand: false,
	},
	// ElementalSprite.NewbornFire: same ELEMENTAL film, c = 14.
	'newborn-fire-elemental': {
		path: 'sprites/elemental.png', sheetWidth: 512, sheetHeight: 32,
		frameWidth: 12, frameHeight: 14,
		idle: [14, 15, 16], fps: 10, tierBand: false,
	},
	// ShamanSprite.Vault: same SHAMAN film, c = 63; idle(2, true) c+0,c+0,c+0,c+1,c+0,c+0,c+1,c+1.
	'shaman-vault': {
		path: 'sprites/shaman.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [63, 63, 63, 64, 63, 63, 64, 64], fps: 2, tierBand: false,
	},
	// SkeletonSprite.Vault: same SKELETON film, c = 21; idle(12, true) is 0+c
	// thirteen times then 1+c, 2+c, 3+c.
	'skeleton-vault': {
		path: 'sprites/skeleton.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 15,
		idle: [21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 21, 22, 23, 24], fps: 12, tierBand: false,
	},
	// DM100Sprite.Vault: same DM100 film (16x14), c = 16; idle(1, true) 0+c,1+c.
	'dm100-vault': {
		path: 'sprites/dm100.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 16, frameHeight: 14,
		idle: [16, 17], fps: 1, tierBand: false,
	},
	// DM200Sprite.Vault: same DM200 film (21x18), c = 24; idle(10, true) c+0,c+1.
	'dm200-vault': {
		path: 'sprites/dm200.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 21, frameHeight: 18,
		idle: [24, 25], fps: 10, tierBand: false,
	},
	// SentrySprite: SENTRY film 8x15, `idle.frames(uvRect(ofs*8, 0, ...))` so the
	// whole animation is the single frame at index `texOffset()` (Red 0,
	// VaultScan 1, VaultLaser 2). run/attack/die are clones of idle.
	sentry: {
		path: 'sprites/sentry.png', sheetWidth: 32, sheetHeight: 16,
		frameWidth: 8, frameHeight: 15,
		idle: [0], fps: 1, tierBand: false,
	},
	'sentry-vault': {
		path: 'sprites/sentry.png', sheetWidth: 32, sheetHeight: 16,
		frameWidth: 8, frameHeight: 15,
		idle: [1], fps: 1, tierBand: false,
	},
	'sentry-laser': {
		path: 'sprites/sentry.png', sheetWidth: 32, sheetHeight: 16,
		frameWidth: 8, frameHeight: 15,
		idle: [2], fps: 1, tierBand: false,
	},
	// VaultMirrorSprite: `TextureFilm(VAULT_MIRROR, 16, 23)`; idle(15, true) is 48
	// blank samples followed by the shine frames 1..9.
	'vault-mirror': {
		path: 'sprites/vault_mirror.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 16, frameHeight: 23,
		idle: [
			0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
			0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
			1, 2, 3, 4, 5, 6, 7, 8, 9,
		], fps: 15, tierBand: false,
	},
	// VaultTokenDoorSprite: `TextureFilm(VAULT_TOKENS_DOOR, 16, 16)`; idle(1, false) frame 0.
	'vault-token-door': {
		path: 'sprites/vault_tokens_door.png', sheetWidth: 16, sheetHeight: 16,
		frameWidth: 16, frameHeight: 16,
		idle: [0], fps: 1, tierBand: false,
	},
	// VaultBossElementalSprite: `TextureFilm(VAULT_BOSS_ELEMENTAL, 31, 30)` with
	// `c = 16*form.ordinal()` chosen per instance at random. The renderer keeps
	// the first form (`c = 0`); per-instance element choice is not projected.
	'vault-boss-elemental': {
		path: 'sprites/vault_boss_elemental.png', sheetWidth: 512, sheetHeight: 128,
		frameWidth: 31, frameHeight: 30,
		idle: [0, 1, 2, 3], fps: 10, tierBand: false,
	},
	// ThiefSprite: TextureFilm(texture, 12, 13); idle(1, true).
	thief: {
		path: 'sprites/thief.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 13,
		idle: [0, 0, 0, 1, 0, 0, 0, 0, 1], fps: 1, tierBand: false,
	},
	// PiranhaSprite: TextureFilm(texture, 12, 16); idle(8, true) 0,1,2,1.
	piranha: {
		path: 'sprites/piranha.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 16,
		idle: [0, 1, 2, 1], fps: 8, tierBand: false,
	},
	// MimicSprite: TextureFilm(texture, 16, 16); revealed idle 3,3,3,4,4.
	mimic: {
		path: 'sprites/mimic.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [3, 3, 3, 4, 4], fps: 5, tierBand: false,
	},
	// MimicSprite.Golden/Ebony/Crystal: same film with c=16/48/32.
	'golden-mimic': {
		path: 'sprites/mimic.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [19, 19, 19, 20, 20], fps: 5, tierBand: false,
	},
	'ebony-mimic': {
		path: 'sprites/mimic.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [51, 51, 51, 52, 52], fps: 5, tierBand: false,
	},
	'crystal-mimic': {
		path: 'sprites/mimic.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [35, 35, 35, 36, 36], fps: 5, tierBand: false,
	},
	// SkeletonSprite: TextureFilm(texture, 12, 15); idle 13x0 then 1,2,3 at 12fps.
	skeleton: {
		path: 'sprites/skeleton.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3], fps: 12, tierBand: false,
	},
	dm100: {
		path: 'sprites/dm100.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 16, frameHeight: 14,
		idle: [0, 1], fps: 1, tierBand: false,
	},
	guard: {
		path: 'sprites/guard.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 12, frameHeight: 16,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	necromancer: {
		path: 'sprites/necromancer.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 0, 0, 1, 0, 0, 0, 0, 1], fps: 1, tierBand: false,
	},
	'necro-skeleton': {
		path: 'sprites/skeleton.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3], fps: 12, tierBand: false,
	},
	bat: {
		path: 'sprites/bat.png', sheetWidth: 128, sheetHeight: 16,
		frameWidth: 15, frameHeight: 15,
		idle: [0, 1], fps: 8, tierBand: false,
	},
	bandit: {
		path: 'sprites/thief.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 13,
		idle: [21, 21, 21, 22, 21, 21, 21, 21, 22], fps: 1, tierBand: false,
	},
	'spectral-necromancer': {
		path: 'sprites/necromancer.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 16, frameHeight: 16,
		idle: [16, 16, 16, 17, 16, 16, 16, 16, 17], fps: 1, tierBand: false,
	},
	wraith: {
		path: 'sprites/wraith.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 14, frameHeight: 15,
		idle: [0, 1], fps: 5, tierBand: false,
	},
	// `TormentedSpiritSprite`: same wraith.png film, frame offset c = 9.
	'tormented-spirit': {
		path: 'sprites/wraith.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 14, frameHeight: 15,
		idle: [9, 10], fps: 5, tierBand: false,
	},
	brute: {
		path: 'sprites/brute.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 16,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	'shaman-red': {
		path: 'sprites/shaman.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	'shaman-blue': {
		path: 'sprites/shaman.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [21, 21, 21, 22, 21, 21, 22, 22], fps: 2, tierBand: false,
	},
	'armored-brute': {
		path: 'sprites/brute.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 12, frameHeight: 16,
		idle: [21, 21, 21, 22, 21, 21, 22, 22], fps: 2, tierBand: false,
	},
	spinner: {
		path: 'sprites/spinner.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 0, 0, 0, 0, 1, 0, 1], fps: 2, tierBand: false,
	},
	dm200: {
		path: 'sprites/dm200.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 21, frameHeight: 18,
		idle: [0, 1], fps: 10, tierBand: false,
	},
	warlock: {
		path: 'sprites/warlock.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	monk: {
		path: 'sprites/monk.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 15, frameHeight: 14,
		idle: [1, 0, 1, 2], fps: 2, tierBand: false,
	},
	succubus: {
		path: 'sprites/succubus.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 2, 2, 1], fps: 2, tierBand: false,
	},
	yog: {
		path: 'sprites/yog.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 20, frameHeight: 19,
		idle: [0, 1, 2, 2, 1, 0, 3, 4, 4, 3, 0, 5, 6, 6, 5], fps: 8, tierBand: false,
	},
	larva: {
		path: 'sprites/larva.png', sheetWidth: 128, sheetHeight: 8,
		frameWidth: 12, frameHeight: 8,
		idle: [4, 4, 4, 4, 4, 5, 5], fps: 5, tierBand: false,
	},
	'yog-fist': {
		path: 'sprites/yog_fists.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 24, frameHeight: 17,
		idle: [0, 0, 1], fps: 8, tierBand: false,
	},
	pylon: {
		path: 'sprites/pylon.png', sheetWidth: 32, sheetHeight: 32,
		frameWidth: 10, frameHeight: 20,
		idle: [0], fps: 1, tierBand: false,
	},
	king: {
		path: 'sprites/king.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 16, frameHeight: 16,
		idle: [0, 0, 0, 0, 0, 1, 2], fps: 12, tierBand: false,
	},
	dm300: {
		path: 'sprites/dm300.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 25, frameHeight: 22,
		idle: [0, 1], fps: 10, tierBand: false,
	},
	tengu: {
		path: 'sprites/tengu.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 14, frameHeight: 16,
		idle: [0, 0, 0, 1], fps: 2, tierBand: false,
	},
	acidic: {
		path: 'sprites/scorpio.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 17, frameHeight: 17,
		idle: [15, 15, 15, 15, 15, 15, 15, 15, 16, 17, 16, 17, 16, 17], fps: 12, tierBand: false,
	},
	scorpio: {
		path: 'sprites/scorpio.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 17, frameHeight: 17,
		idle: [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 1, 2, 1, 2], fps: 2, tierBand: false,
	},
	eye: {
		path: 'sprites/eye.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 16, frameHeight: 18,
		idle: [0, 1, 2], fps: 2, tierBand: false,
	},
	senior: {
		path: 'sprites/monk.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 15, frameHeight: 14,
		idle: [18, 17, 18, 19], fps: 6, tierBand: false,
	},
	golem: {
		path: 'sprites/golem.png', sheetWidth: 256, sheetHeight: 32,
		frameWidth: 17, frameHeight: 19,
		idle: [0, 1], fps: 2, tierBand: false,
	},
	'fire-elemental': {
		path: 'sprites/elemental.png', sheetWidth: 512, sheetHeight: 32,
		frameWidth: 12, frameHeight: 14,
		idle: [0, 1, 2], fps: 10, tierBand: false,
	},
	'frost-elemental': {
		path: 'sprites/elemental.png', sheetWidth: 512, sheetHeight: 32,
		frameWidth: 12, frameHeight: 14,
		idle: [14, 15, 16], fps: 10, tierBand: false,
	},
	'shock-elemental': {
		path: 'sprites/elemental.png', sheetWidth: 512, sheetHeight: 32,
		frameWidth: 12, frameHeight: 14,
		idle: [28, 29, 30], fps: 10, tierBand: false,
	},
	ghoul: {
		path: 'sprites/ghoul.png', sheetWidth: 256, sheetHeight: 16,
		frameWidth: 12, frameHeight: 14,
		idle: [0, 0, 0, 1], fps: 2, tierBand: false,
	},
	dm201: {
		path: 'sprites/dm200.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 21, frameHeight: 18,
		idle: [12, 13], fps: 2, tierBand: false,
	},
	'shaman-purple': {
		path: 'sprites/shaman.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [42, 42, 42, 43, 42, 42, 43, 43], fps: 2, tierBand: false,
	},
	// StatueSprite (GuardianTrap.Guardian): TextureFilm(texture, 12, 15);
	// idle(2, true) 0,0,0,0,0,1,1. GuardianSprite adds a blue tint; the Web
	// currently draws the untinted statue frames.
	guardian: {
		path: 'sprites/statue.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	// StatueSprite (Statue/ArmoredStatue): the same 12x15 film and idle frames.
	// `ArmoredStatue.sprite()` calls StatueSprite.setArmor(tier) to draw the armor
	// overlay; that tier layer is not drawn here (presentation gap), so both
	// statue variants render the base statue frames.
	statue: {
		path: 'sprites/statue.png', sheetWidth: 256, sheetHeight: 64,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 0, 0, 1, 1], fps: 2, tierBand: false,
	},
	// ShopkeeperSprite: TextureFilm(texture, 14, 14); idle(10, true) 1,1,1,1,1,0,0,0,0.
	shopkeeper: {
		path: 'sprites/shopkeeper.png', sheetWidth: 32, sheetHeight: 16,
		frameWidth: 14, frameHeight: 14,
		idle: [1, 1, 1, 1, 1, 0, 0, 0, 0], fps: 10, tierBand: false,
	},
	// SheepSprite: TextureFilm(texture, 16, 15); idle(8, true)
	// 0x12,1,2,3,0. run/attack clone idle; die is frame 0 at 20fps.
	sheep: {
		path: 'sprites/sheep.png', sheetWidth: 64, sheetHeight: 16,
		frameWidth: 16, frameHeight: 15,
		idle: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 0], fps: 8, tierBand: false,
	},
	// LotusSprite: TextureFilm(texture, 19, 16); every animation is frame 0.
	lotus: {
		path: 'sprites/lotus.png', sheetWidth: 32, sheetHeight: 16,
		frameWidth: 19, frameHeight: 16,
		idle: [0], fps: 1, tierBand: false,
	},
	// SpiritHawk.HawkSprite: TextureFilm(texture, 15, 15).
	'hawk-ally': {
		path: 'sprites/spirit_hawk.png', sheetWidth: 128, sheetHeight: 16,
		frameWidth: 15, frameHeight: 15,
		idle: [0, 1], fps: 6, tierBand: false,
	},
	// SmokeBomb.NinjaLogSprite: TextureFilm(texture, 11, 12).
	'ninja-log': {
		path: 'sprites/ninja_log.png', sheetWidth: 64, sheetHeight: 16,
		frameWidth: 11, frameHeight: 12,
		idle: [0], fps: 1, tierBand: false,
	},
	// `ShadowClone.ShadowSprite` reuses the hero-class sheet with a tier band.
	shadow: {
		path: 'sprites/rogue.png', sheetWidth: 256, sheetHeight: 128,
		frameWidth: 12, frameHeight: 15,
		idle: [0, 0, 0, 1, 0, 0, 1, 1], fps: 1, tierBand: true,
	},
})

export interface SpriteFrameRect { readonly sx: number; readonly sy: number; readonly sw: number; readonly sh: number }

/**
 * Pixel rect for an upstream TextureFilm frame. `tier` is used only for the
 * HeroSprite tier-band film; mob sheets ignore it.
 *
 * TextureFilm computes `cols = floor(textureWidth / frameWidth)` and stores
 * frames row-major, so e.g. gnoll (12px frames in a 256px sheet) has 21
 * columns and frame 21 is at (0, 15), not column 5 of row 1.
 */
export function spriteFrameRect(sheet: SpriteSheet, frame: number, tier = 0): SpriteFrameRect {
	const columns = Math.max(1, Math.floor(sheet.sheetWidth / sheet.frameWidth))
	const row = Math.floor(frame / columns) + (sheet.tierBand ? Math.max(0, Math.min(6, tier)) : 0)
	return { sx: (frame % columns) * sheet.frameWidth, sy: row * sheet.frameHeight, sw: sheet.frameWidth, sh: sheet.frameHeight }
}

/** Stable typeId -> verified sprite sheet. Unknown ids stay on the fallback marker. */
export const MOB_SPRITES: Readonly<Record<string, SpriteKey>> = Object.freeze({
	'mob:rat': 'rat',
	'mob:albino': 'albino',
	'mob:gnoll': 'gnoll',
	'mob:gnoll-exile': 'gnoll-exile',
	'mob:gnoll-guard': 'gnoll-guard',
	'mob:gnoll-sapper': 'gnoll-sapper',
	'mob:gnoll-trickster': 'gnoll-trickster',
	'mob:gnoll-geomancer': 'gnoll-geomancer',
	'mob:crab': 'crab',
	'mob:hermit-crab': 'hermit-crab',
	'mob:great-crab': 'great-crab',
	'mob:swarm': 'swarm',
	'mob:snake': 'snake',
	'mob:slime': 'slime',
	'mob:caustic-slime': 'caustic-slime',
	'mob:rat-king': 'ratking',
	'mob:goo': 'goo',
	'mob:thief': 'thief',
	'mob:piranha': 'piranha',
	'mob:mimic': 'mimic',
	'mob:golden-mimic': 'golden-mimic',
	'mob:ebony-mimic': 'ebony-mimic',
	'mob:crystal-mimic': 'crystal-mimic',
	'mob:crystal-wisp': 'crystal-wisp',
	'mob:crystal-spire': 'crystal-spire',
	'mob:crystal-guardian': 'crystal-guardian',
	'mob:fetid-rat': 'fetid-rat',
	'mob:bee': 'bee',
	'mob:blacksmith': 'blacksmith',
	'mob:imp': 'imp',
	// ImpShopkeeper reuses ImpSprite; only the dialogue differs.
	'mob:imp-shopkeeper': 'imp',
	'mob:wandmaker': 'wandmaker',
	// quest/sad-ghost: Ghost.java -> GhostSprite (`sprites/ghost.png`).
	'mob:sad-ghost': 'sad-ghost',
	'mob:ripper-demon': 'ripper',
	// YogDzewa.java: `YogRipper extends RipperDemon`.
	'mob:yog-ripper': 'ripper',
	'mob:rot-heart': 'rot-heart',
	'mob:rot-lasher': 'rot-lasher',
	'mob:demon-spawner': 'demon-spawner',
	'mob:phantom-piranha': 'phantom-piranha',
	'mob:chaos-elemental': 'chaos-elemental',
	'mob:newborn-fire-elemental': 'newborn-fire-elemental',
	'mob:vault-shaman': 'shaman-vault',
	'mob:vault-skeleton': 'skeleton-vault',
	'mob:vault-dm100': 'dm100-vault',
	'mob:vault-dm200': 'dm200-vault',
	'mob:sentry': 'sentry',
	'mob:vault-sentry': 'sentry-vault',
	'mob:vault-laser': 'sentry-laser',
	'mob:vault-mirror': 'vault-mirror',
	'mob:vault-token-door': 'vault-token-door',
	'mob:vault-boss-elemental': 'vault-boss-elemental',
	// `LightAllySprite` uses the stored random `HeroClass` sheet with the
	// `HeroSprite.tiers()` key 6 (ClassArmor band); `mobActorVisuals` projects
	// that. This entry is only the static fallback.
	'mob:light-ally': 'hero',
	'mob:skeleton': 'skeleton',
	'mob:dm100': 'dm100',
	'mob:guard': 'guard',
	'mob:necromancer': 'necromancer',
	'mob:necro-skeleton': 'necro-skeleton',
	'mob:bat': 'bat',
	'mob:bandit': 'bandit',
	'mob:spectral-necromancer': 'spectral-necromancer',
	'mob:wraith': 'wraith',
	// YogDzewa.java: `YogEye extends Eye`, `YogScorpio extends Scorpio`. No
	// tint is applied upstream beyond the base sprite.
	'mob:yog-eye': 'eye',
	'mob:yog-scorpio': 'scorpio',
	'mob:tormented-spirit': 'tormented-spirit',
	'mob:brute': 'brute',
	'mob:shaman-red': 'shaman-red',
	'mob:shaman-blue': 'shaman-blue',
	'mob:shaman-purple': 'shaman-purple',
	'mob:armored-brute': 'armored-brute',
	'mob:spinner': 'spinner',
	'mob:dm200': 'dm200',
	'mob:dm201': 'dm201',
	'mob:ghoul': 'ghoul',
	// DwarfKing.java summons extend the base mobs without a sprite override
	// (`DKGhoul extends Ghoul` etc., see Bestiary `classConversions`).
	'mob:dk-ghoul': 'ghoul',
	'mob:dk-golem': 'golem',
	'mob:dk-monk': 'monk',
	'mob:dk-warlock': 'warlock',
	'mob:warlock': 'warlock',
	'mob:fire-elemental': 'fire-elemental',
	'mob:frost-elemental': 'frost-elemental',
	'mob:shock-elemental': 'shock-elemental',
	'mob:monk': 'monk',
	'mob:golem': 'golem',
	'mob:senior': 'senior',
	'mob:succubus': 'succubus',
	'mob:eye': 'eye',
	'mob:scorpio': 'scorpio',
	'mob:acidic': 'acidic',
	'mob:tengu': 'tengu',
	'mob:dm300': 'dm300',
	'mob:pylon': 'pylon',
	'mob:dwarf-king': 'king',
	'mob:yog': 'yog',
	'mob:yog-fist': 'yog-fist',
	'mob:yog-fist-burning': 'yog-fist',
	'mob:yog-fist-soiled': 'yog-fist',
	'mob:yog-fist-rotting': 'yog-fist',
	'mob:yog-fist-rusted': 'yog-fist',
	'mob:yog-fist-bright': 'yog-fist',
	'mob:yog-fist-dark': 'yog-fist',
	'mob:ward': 'pylon',
	'mob:guardian': 'guardian',
	'mob:statue': 'statue',
	'mob:armored-statue': 'statue',
	'mob:rock-guardian': 'golem',
	'mob:mirror-image': 'hero',
	// PrismaticSprite extends MirrorSprite (hero layers + a rainbow tint that is
	// not ported); the renderer reuses the hero frame like mirror-image.
	'mob:prismatic-image': 'hero',
	'mob:rose-ghost': 'wraith',
	'mob:larva': 'larva',
	// quest/vault: `VaultRat`/`VaultGhoul`/`VaultGolem` inherit the base mobs'
	// spriteClass; `VaultElemental.Fire/Frost/Shock` inherit ElementalSprite's
	// per-element offsets. (VaultSkeleton/VaultShaman/VaultDM* override their
	// sprite with a distinct `c` and get their own sheets.)
	'mob:vault-rat': 'rat',
	'mob:vault-ghoul': 'ghoul',
	'mob:vault-golem': 'golem',
	'mob:vault-fire-elemental': 'fire-elemental',
	'mob:vault-frost-elemental': 'frost-elemental',
	'mob:vault-shock-elemental': 'shock-elemental',
	'mob:shopkeeper': 'shopkeeper',
	'mob:sheep': 'sheep',
	'mob:lotus': 'lotus',
	'mob:hawk-ally': 'hawk-ally',
	'mob:ninja-log': 'ninja-log',
	// `ShadowClone.ShadowSprite` uses the rogue spritesheet, blackened and 80% alpha.
	'mob:shadow-ally': 'shadow',
})

/**
 * Chinese display names are the existing authoritative content displayNames
 * (`content.ts`, `supplemental-content.ts`), not renderer inventions.
 */
const MOB_NAMES: Readonly<Record<string, string>> = Object.freeze({
	...Object.fromEntries([...MOB_DEFINITIONS_BY_ID.values()].map(definition => [definition.id, definition.displayName])),
	...Object.fromEntries(Object.values(SUPPLEMENTAL_MOB_DEFINITIONS).map(definition => [definition.id, definition.displayName])),
})

function mobName(typeId: string): string {
	return Object.hasOwn(MOB_NAMES, typeId) ? MOB_NAMES[typeId]! : '生物'
}

export interface SceneTile { terrain: number; visibility: 'visible' | 'visited' | 'mapped'; wallFog?: readonly [number, number] }
export interface SceneActor {
	readonly id: number
	readonly cell: number
	readonly sprite: SpriteKey | 'other'
	/** Engine mob type id; presentation tables (sounds) key off the upstream class. */
	readonly typeId?: string
	readonly name: string
	readonly hp: number
	readonly ht: number
	readonly charging: boolean
	/** `Char.flying`/Levitation: HeroSprite substitutes its hovering frame. */
	readonly flying?: boolean
	/** `DM300Sprite.updateChargeState(true)`: supercharged sprite band + sparks. */
	readonly enraged?: boolean
	/** HeroSprite tier row (Hero.tier()); only set for the hero, 0 without armor. */
	readonly tier?: number
	/** `PrismaticImage.act` fade alpha `(deathTimer + 3) / 8` while destroyed. */
	readonly alpha?: number
	/**
	 * `PrismaticSprite.update` cycling rainbow tint, `ShadowSprite`'s blackened
	 * rogue sheet, or `LightAllySprite`'s warm translucent hero sheet.
	 */
	readonly tint?: 'prismatic' | 'shadow' | 'light'
}

/** Inputs used by {@link mobActorVisuals}; kept structural so tests need no engine. */
export interface MobVisualSource {
	readonly typeId: string
	readonly lightAllyClass?: HeroClass
	readonly prismaticDeathTimer?: number
}

export interface MobActorVisuals {
	readonly sprite: SpriteKey | 'other'
	readonly tier?: number
	readonly tint?: 'prismatic' | 'shadow' | 'light'
	readonly alpha?: number
}

/**
 * `PowerOfMany.LightAlly` stores the random `HeroClass` used by
 * `LightAllySprite.setup(cls)`, which builds
 * `new TextureFilm(HeroSprite.tiers(), 6, 12, 15)`. The second argument is the
 * film key: tier 6, the `ClassArmor` band (not tier 0). `resetColor()` sets
 * alpha 0.8 and `tint(1.33f, 1.33f, 0.8f, 0.6f)` with `rm = gm = bm = 0`, and
 * `draw()` clamps alpha to 0.8. Canvas has no per-channel multiply, so
 * `tint: 'light'` is drawn with an approximate warm/bright filter plus alpha 0.8.
 */
export function mobActorVisuals(mob: MobVisualSource, hero: HeroSpriteSource, heroTier = 0): MobActorVisuals {
	if (mob.typeId === 'mob:light-ally') {
		return { sprite: mob.lightAllyClass ?? heroClassSprite(hero), tint: 'light', alpha: 0.8, tier: 6 }
	}
	const sprite = mob.typeId === 'mob:mirror-image' || mob.typeId === 'mob:prismatic-image'
		? heroClassSprite(hero)
		: MOB_SPRITES[mob.typeId] ?? 'other'
	return {
		sprite,
		...(mob.typeId === 'mob:prismatic-image' ? { tint: 'prismatic' as const, tier: heroTier } : {}),
		...(mob.typeId === 'mob:shadow-ally' ? { tint: 'shadow' as const, alpha: 0.8 } : {}),
		...(mob.prismaticDeathTimer !== undefined ? { alpha: (mob.prismaticDeathTimer + 3) / 8 } : {}),
	}
}

/** Upstream ItemSprite.view(Heap) shows heap.peek(), i.e. the top item. */
export interface SceneHeap { readonly cell: number; readonly type: string; readonly icon: ItemIcon | null; readonly glow?: string; readonly itemId?: string }
export interface GameSceneVM {
	readonly id: string
	readonly depth: number
	readonly width: number
	readonly height: number
	readonly tiles: readonly (SceneTile | null)[]
	readonly visuals: TileVisuals
	readonly actors: readonly SceneActor[]
	readonly heaps: readonly SceneHeap[]
	/**
	 * `MissileSprite` flies the thrown object's own `ItemSprite` frame. Keyed by
	 * item type id, resolved with the run's ItemStatusHandler appearances. Items
	 * that are not in the world (trap darts) are absent; the stage falls back to
	 * `worldItemIcon({typeId})` for those.
	 */
	readonly itemIcons: Readonly<Record<string, ItemIcon>>
	readonly heroCell: number
	/** CavesBoss `PylonEnergy`: the Pylon/DM-300 sprite all sparks fly toward. */
	readonly energySource?: number
	/** Pylon-energy cells (subset of the `electricity` hazard) using directed sparks. */
	readonly energyCells?: readonly number[]
	readonly tileset?: 'sewer' | 'prison' | 'caves' | 'city' | 'halls'
	readonly hazards?: readonly {
		readonly kind: 'toxic-gas' | 'web' | 'fire' | 'freezing' | 'paralytic-gas' | 'electricity' | 'confusion-gas' | 'corrosive-gas' | 'smoke-screen' | 'regrowth' | 'storm-cloud' | 'blizzard' | 'inferno' | 'stench-gas' | 'vault-flame' | 'sacrificial-fire'
		readonly cells: readonly number[]
		/** Fire intensity, aligned with `cells`. Other hazard kinds leave it absent. */
		readonly intensity?: readonly number[]
	}[]
	readonly traps?: readonly { readonly cell: number; readonly frame: number }[]
	readonly customTiles?: readonly { readonly kind: string; readonly left: number; readonly top: number; readonly width: number; readonly height: number; readonly data?: Readonly<Record<string, string | number | boolean>> }[]
	/** Custom wall overlays (upstream `customWalls`), drawn above the wall layer. */
	readonly customWalls?: readonly { readonly kind: string; readonly left: number; readonly top: number; readonly width: number; readonly height: number }[]
	/** `SkeletonKey.KeyWall` cells; each emits `SpectralWallParticle`. */
	readonly spectralWalls?: readonly number[]
	/** `ScrollOfChallenge.ChallengeArena.positions` with their ambient emitters active. */
	readonly challengeArena?: readonly number[]
	/** `Level.addVisuals`: chasm and prison alt-deco cells with a `Wind` emitter. */
	readonly windCells?: readonly number[]
	/** `Level.addVisuals`: water directly above a chasm cell, with a `Flow` emitter. */
	readonly flowCells?: readonly number[]
}

function heroArmorTier(state: WorldState): number {
	const armorId = state.hero.equipment?.armor
	if (!armorId) return 0
	const armor = (state.items ?? []).find(item => item.id === armorId)
	if (!armor) return 0
	const component = armor.components.find(part => part.typeId === 'content:armor')
	const componentTier = component?.data.tier
	const tier = typeof componentTier === 'number' && Number.isFinite(componentTier)
		? Math.trunc(componentTier)
		: ITEM_DEFINITIONS_BY_ID.get(armor.typeId)?.armor?.tier ?? 0
	// Hero.tier(): armor.tier for ordinary armor, 6 for ClassArmor. Current
	// content has no ClassArmor subtype, so only the 0..6 band is reachable.
	return Math.max(0, Math.min(6, tier))
}

/** Ported `Weapon.glowing()` colours; world ItemSprites pulse with this tint. */
const ENCHANTMENT_GLOW: Readonly<Record<string, string>> = Object.freeze({
  chilling: '#00ffff', venomous: '#4400aa', shocking: '#ffffff', burning: '#ff6600',
  vampiric: '#660022', elastic: '#ff00ff', grim: '#111111', precise: '#ffd700',
  lucky: '#00ff00', blocking: '#0000ff', unstable: '#999999', antimagic: '#88eeff',
})
const ARMOR_GLYPH_GLOW: Readonly<Record<string, string>> = Object.freeze({
  thorns: '#660022', entanglement: '#663300', stone: '#222222', brimstone: '#ff4400',
  viscosity: '#8844cc', sprint: '#ffff00', repulsion: '#ffffff', antimagic: '#88eeff',
})
export function itemGlow(item: ItemState): string | undefined {
  const weapon = item.components.find(component => component.typeId === 'content:weapon')
  const enchantment = weapon?.data.enchantment
  if (typeof enchantment === 'string') return ENCHANTMENT_GLOW[enchantment]
  const armor = item.components.find(component => component.typeId === 'content:armor')
  const glyph = armor?.data.glyph
  return typeof glyph === 'string' ? ARMOR_GLYPH_GLOW[glyph] : undefined
}

export function projectScene(state: WorldState): GameSceneVM | null {
	const map = state.levels.find(level => level.id === state.currentLevelId)
	if (!map) return null
	const devFull = state.developer?.enabled === true && state.developer?.fullVision === true
	const visible = (cell: number) => !!map.heroFov[cell] || devFull
	const itemsById = new Map((state.items ?? []).map(item => [item.id, item] as const))
	const armorTier = heroArmorTier(state)
	const storedSeed = map.components.find(c => c.typeId === 'level:sewer-generation')?.data.layerSeed
	const layerSeed = typeof storedSeed === 'string' && /^[+-]?\d+$/.test(storedSeed)
		? storedSeed : seedForDepth(state.seed, map.depth)
	const visuals = projectTileVisuals(map.terrain, map.width, map.height, layerSeed, Math.trunc((map.depth - 1) / 5))
	const known = (cell: number) => visible(cell) || !!map.visited[cell] || !!map.mapped[cell]
	// Until half-cell wall fog is ported, do not expose an unexplored object's
	// overhang through the explored cell above it.
	const wallCodes = new Set([4,12,16,21,22,27])
	const wall = (cell: number) => wallCodes.has(map.terrain[cell] ?? -1)
	const fog = (cell: number) => visible(cell) ? 0 : map.visited[cell] ? 1 : map.mapped[cell] ? 2 : 3
	const wallFog = (cell: number): readonly [number,number] | undefined => {
		if (!wall(cell)) return undefined
		const below=cell+map.width, own=fog(cell)
		if (below>=map.terrain.length) return [3,3]
		if (!wall(below)) { const shade=Math.max(own,fog(below));return [shade,shade] }
		const half=(dir:number) => {
			if ((dir<0&&cell%map.width===0)||(dir>0&&(cell+1)%map.width===0)) return 3
			const side=cell+dir, diagonal=below+dir
			if (wall(side)) return wall(diagonal)?3:Math.max(own,fog(side),fog(diagonal))
			return Math.max(own,fog(side))
		}
		return [half(-1),half(1)]
	}
	const walls = visuals.walls.map((frame,cell) => {
		const below = cell + map.width
		return frame >= 192 && frame !== 230 && below < map.terrain.length && !known(below) ? -1 : frame
	})
	const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
	const miningVisuals = map.components.find(component => component.typeId === 'level:mining-visuals')
	type CustomRect = { readonly kind: string; readonly left: number; readonly top: number; readonly width: number; readonly height: number }
	const generationTiles: readonly CustomRect[] = generation && Array.isArray(generation.data.customTiles)
		? (generation.data.customTiles as readonly CustomRect[])
		: []
	const miningTiles: readonly CustomRect[] = miningVisuals && Array.isArray(miningVisuals.data.tiles)
		? (miningVisuals.data.tiles as readonly CustomRect[])
		: []
	const customTiles = [...generationTiles, ...miningTiles]
	const customWalls: readonly CustomRect[] = miningVisuals && Array.isArray(miningVisuals.data.walls)
		? (miningVisuals.data.walls as readonly CustomRect[])
		: []
	const spectralWalls = readKeyWalls(map).map(wall => wall.cell).filter(cell => visible(cell))
	const challengeActor = state.actors.find(actor => actor.active && actor.levelId === map.id
		&& actor.typeId === 'buff:challenge-arena'
		&& actor.components.some(component => component.typeId === CHALLENGE_ARENA_COMPONENT_ID))
	const challengeData = challengeActor
		? readChallengeArenaData(challengeActor.components.find(component => component.typeId === CHALLENGE_ARENA_COMPONENT_ID)!.data)
		: null
	const challengeArena = challengeData ? challengeData.positions.filter(cell => visible(cell)) : []
	const windCells: number[] = []
	const flowCells: number[] = []
	map.terrain.forEach((terrain, cell) => {
		if (!visible(cell)) return
		if (terrain === 0 || terrain === 38) windCells.push(cell)
		// `Level.addVisuals`: Flow is created on the water cell above a pit, but
		// only when `i >= width()`; the emitter itself is positioned on the water.
		if (terrain === 29 && cell >= map.width && map.terrain[cell - map.width] === 0) flowCells.push(cell)
	})
	// `CavesBossLevel.PylonEnergy.DIRECTED_SPARKS` attracts every spark to a
	// non-neutral Pylon (preferred) or DM-300, even when that sprite is offscreen.
	const bossArena = map.components.find(component => component.typeId === 'engine:boss-arena')
	const energyCells = bossArena && Array.isArray(bossArena.data.pylonEnergyCells)
		? (bossArena.data.pylonEnergyCells as unknown[]).map(Number).filter(cell => Number.isSafeInteger(cell) && cell >= 0 && cell < map.terrain.length)
		: []
	const energySourceId = Number(bossArena?.data.pylonEnergySourceId)
	const energyMob = Number.isSafeInteger(energySourceId)
		? state.mobs.find(mob => mob.id === energySourceId && mob.active && mob.levelId === map.id)
		: state.mobs.find(mob => mob.active && mob.levelId === map.id && mob.typeId === 'mob:pylon' && mob.alignment !== 'neutral')
			?? state.mobs.find(mob => mob.active && mob.levelId === map.id && mob.typeId === 'mob:dm300')
	// Upstream ItemStatusHandler is one table per run; the Web replacement is
	// deterministic from the persisted seed + runId (presentation-only).
	const appearances = appearancesForRun(state.seed, state.runId)
	// `MissileSprite.view(item)` keeps the thrown object's own frame. Resolve it
	// here, where the run appearance table lives, so the stage never has to know
	// about ItemStatusHandler. Trap darts are not in `state.items`; the stage
	// falls back to the type-keyed sprite table for those.
	const itemIcons: Record<string, ItemIcon> = {}
	for (const item of state.items) {
		if (itemIcons[item.typeId] !== undefined) continue
		const icon = worldItemIcon({ typeId: item.typeId, appearance: appearanceForType(appearances, item.typeId) })
		if (icon !== null) itemIcons[item.typeId] = icon
	}
	return {
		id: map.id,
		depth: map.depth,
		width: map.width,
		height: map.height,
		heroCell: state.hero.pos,
		...(energyMob ? { energySource: energyMob.pos } : {}),
		...(energyCells.length > 0 ? { energyCells } : {}),
		tileset: map.tileset ?? 'sewer',
		hazards: (map.hazards ?? []).flatMap(h => {
			// `HallowedTerrain` only recolours tiles (grass/furrowed grass); the
			// upstream blob emits no per-cell particle, so it is not an overlay.
			if (h.kind === 'hallowed-terrain') return []
			const cells: number[] = []
			const intensity: number[] = []
			h.cells.forEach((cell, index) => {
				if (!visible(cell)) return
				cells.push(cell)
				if (h.intensity !== undefined) intensity.push(h.intensity[index] ?? 1)
			})
			if (cells.length === 0) return []
			return [{ kind: h.kind, cells, ...(h.intensity !== undefined ? { intensity } : {}) }]
		}),
		traps: (() => {
			const component = map.components.find(entry => entry.typeId === 'engine:traps')
			const values = component && Array.isArray(component.data.traps) ? component.data.traps as readonly { cell?: unknown; typeId?: unknown; active?: unknown; visible?: unknown }[] : []
			return values.flatMap(trap => {
				const cell = Number(trap.cell)
				if (trap.visible !== true || !Number.isSafeInteger(cell) || !known(cell)) return []
				const frame = trapFrame(String(trap.typeId), trap.active === true)
				return frame === null ? [] : [{ cell, frame }]
			})
		})(),
		visuals: {
			base: visuals.base.map((frame,cell)=>known(cell)?frame:-1),
			raised: visuals.raised.map((frame,cell)=>known(cell)?frame:-1),
			walls: walls.map((frame,cell)=>known(cell)?frame:-1),
			vegetation: visuals.vegetation.map((frame,cell)=>known(cell)?frame:-1),
		},
		tiles: map.terrain.map((terrain, cell) => visible(cell) || map.visited[cell] || map.mapped[cell]
			? {
				terrain: terrain === 16 ? 4 : terrain === 17 ? 1 : terrain,
				visibility: visible(cell) ? 'visible' as const : map.visited[cell] ? 'visited' as const : 'mapped' as const,
				...(wall( cell ) ? { wallFog: wallFog(cell) } : {}),
			}
			: null),
		itemIcons,
		heaps: [
			...map.heaps.filter(heap => visible(heap.cell)).map(heap => {
			// HeapState.itemIds[0] is the authoritative top item: engine pickup
			// only accepts it and unshifts new drops. Matches Heap.peek().
			const itemId = heap.itemIds[0]
			const item = itemId ? itemsById.get(itemId) : undefined
			// Only the upstream HEAP/FOR_SALE branch draws the top item; chests and
			// bones/tombs use their own ItemSpriteSheet container frames.
			const container = heap.type === 'chest' || heap.type === 'locked-chest'
				? CHEST_ICON
				: heap.type === 'crystal-chest'
					? CRYSTAL_CHEST_ICON
				: heap.type === 'tomb'
					? TOMB_ICON
					: heap.type === 'skeleton'
						? BONES_ICON
						: heap.type === 'remains'
							? REMAINS_ICON
							: null
			// `ItemSprite.view(Heap)` draws `heap.peek().image`; potions, scrolls
			// and rings use their run-level appearance even when identified.
			const icon = container ?? (item && (heap.type === 'heap' || heap.type === 'for_sale')
				? worldItemIcon({ typeId: item.typeId, appearance: appearanceForType(appearances, item.typeId) })
				: null)
			const glow = item && heap.type !== 'chest' && heap.type !== 'locked-chest' ? itemGlow(item) : undefined
			return { cell: heap.cell, type: heap.type, icon, ...(glow ? { glow } : {}), ...(itemId ? { itemId } : {}) }
			}),
			// MimicSprite.hideMimic(): a neutral Mimic is drawn as the chest heap,
			// not as a mob actor. It becomes an actor again after reveal.
			...state.mobs
				.filter(mob => mob.active && mob.levelId === map.id && visible(mob.pos) && ['mob:mimic', 'mob:golden-mimic', 'mob:ebony-mimic', 'mob:crystal-mimic'].includes(mob.typeId) && mob.alignment === 'neutral')
				.map(mob => ({ cell: mob.pos, type: 'chest', icon: CHEST_ICON })),
		],
		customTiles,
		customWalls,
		...(spectralWalls.length > 0 ? { spectralWalls } : {}),
		...(challengeArena.length > 0 ? { challengeArena } : {}),
		...(windCells.length > 0 ? { windCells } : {}),
		...(flowCells.length > 0 ? { flowCells } : {}),
		actors: [
			{
				id: state.hero.id, cell: state.hero.pos,
				sprite: heroClassSprite(state.hero),
				name: HERO_CLASS_LABELS[state.hero.disguise?.heroClass ?? state.hero.heroClass] ?? '冒险者',
				hp: state.hero.hp, ht: state.hero.ht, charging: false, tier: armorTier,
				...(state.hero.flying || (state.hero.levitating ?? 0) > 0 ? { flying: true } : {}),
			},
			...state.mobs
				.filter(mob => mob.active && mob.levelId === map.id && (visible(mob.pos) || (state.hero.arcaneVisionTargetId === mob.id && (state.hero.arcaneVisionUntil ?? 0) >= state.scheduler.now)) && (mob.hp > 0 || (mob.prismaticDeathTimer ?? 0) > 0) && !(['mob:mimic', 'mob:golden-mimic', 'mob:ebony-mimic', 'mob:crystal-mimic'].includes(mob.typeId) && mob.alignment === 'neutral')
					&& (mob.invisible <= 0 || devFull))
				.map((mob): SceneActor => {
					const visuals = mobActorVisuals(mob, state.hero, armorTier)
					return {
						id: mob.id,
						cell: mob.pos,
						typeId: mob.typeId,
						sprite: visuals.sprite,
						name: mobName(mob.typeId),
						hp: mob.hp,
						ht: mob.ht,
						charging: !!mob.goo?.pumpedUp,
						...(mob.typeId === 'mob:dm300' && mob.dm300Supercharged ? { enraged: true } : {}),
						...(visuals.tier !== undefined ? { tier: visuals.tier } : {}),
						...(visuals.tint !== undefined ? { tint: visuals.tint } : {}),
						...(visuals.alpha !== undefined ? { alpha: visuals.alpha } : {}),
					}
				}),
		],
	}
}

/**
 * Legacy static mapping retained only for existing consumers; world rendering
 * uses layered projectTileVisuals instead of these terrain-only defaults.
 * Pixel Dungeon © Oleg Dolya; Shattered Pixel Dungeon © Evan Debenham. GPL-3.0-or-later.
 */
export const tileFrames: Record<number, number> = { 0:24, 1:0, 2:2, 3:19, 4:48, 5:56, 6:57, 7:16, 8:17, 9:3, 10:58, 11:20, 12:49, 13:65, 14:4, 15:66, 20:1, 21:61, 22:60, 24:18, 25:72, 26:73, 27:50, 28:64, 29:32, 30:67, 31:59, 37:22, 38:58 }
export const terrainNames: Record<number, string> = { 0:'深渊', 1:'地面', 2:'草地', 4:'墙壁', 5:'门', 6:'敞开的门', 7:'上行阶梯', 8:'下行阶梯', 10:'锁门', 15:'高草', 29:'水域' }
