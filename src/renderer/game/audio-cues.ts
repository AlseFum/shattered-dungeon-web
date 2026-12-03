/*
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Web audio cue projection, 2026.
 *
 * Sound choice is a presentation decision derived from the authoritative event
 * stream, exactly like the sprite/blood effect modules: it never mutates world
 * state, never draws gameplay RNG (`Math.random` is banned here) and stays free
 * of DOM APIs so the mapping can be unit tested in Node.
 *
 * Scope: the sounds upstream plays unconditionally for *any* character, the
 * per-mob ranged-attack/death cues from `mob-sounds.ts` (upstream sprite
 * overrides), and the per-weapon hero hit sample from `weapon-sounds.ts`
 * (`Hero.hitSound` -> `attackingWeapon().hitSound()`). Pitch is not ported; see
 * `weapon-sounds.ts`.
 */
import { GOLD_ITEM_ID } from '../../game/content-ids'
import type { ActorId, DomainEvent } from '../../game/contracts'
import { mobAttackSounds, mobDeathSounds } from './mob-sounds'
import { weaponHitPitch, weaponHitSound } from './weapon-sounds'

/**
 * One `Sample.INSTANCE.play(...)` call: the sample plus the optional volume and
 * pitch that upstream passes for it. `volume` defaults to 1, `pitch` to 1.
 */
export interface SoundCue {
	readonly name: SoundName
	readonly volume?: number
	readonly pitch?: number
}

/** `Assets.Sounds` constants used by this slice (filename stems under `public/assets`). */
export type SoundName =
	| 'step' | 'hit' | 'miss' | 'hit_parry' | 'death' | 'gold' | 'item' | 'click'
	| 'eat' | 'drink' | 'dewdrop' | 'lullaby' | 'charms' | 'bee' | 'burning'
	| 'read' | 'chargeup' | 'challenge'
	| 'falling' | 'mimic' | 'alert' | 'puff' | 'sheep'
	| 'meld' | 'scan' | 'beacon' | 'mastery'
	| 'hit_slash' | 'hit_stab' | 'hit_crush' | 'hit_arrow' | 'hit_magic' | 'hit_strong'
	| 'open' | 'unlock' | 'tomb' | 'bones' | 'trap' | 'cursed' | 'secret' | 'plant' | 'mine'
	| 'evoke'
	| 'atk_spiritbow' | 'atk_crossbow'
	| 'zap' | 'lightning' | 'teleport' | 'shatter' | 'water' | 'grass'
	| 'trample' | 'sturdy' | 'ghost' | 'chains' | 'debuff' | 'degrade' | 'levelup' | 'descend'
	| 'ray' | 'gas' | 'rocks' | 'blast' | 'badge' | 'boss'
	| 'health_warn' | 'health_critical'

/** Upstream `Assets.Sounds` path stems; all files ship under `public/assets/sounds`. */
export const SOUND_FILES: Readonly<Record<SoundName, string>> = Object.freeze({
	step: 'sounds/step.mp3',
	hit: 'sounds/hit.mp3',
	miss: 'sounds/miss.mp3',
	hit_parry: 'sounds/hit_parry.mp3',
	hit_slash: 'sounds/hit_slash.mp3',
	hit_stab: 'sounds/hit_stab.mp3',
	hit_crush: 'sounds/hit_crush.mp3',
	hit_arrow: 'sounds/hit_arrow.mp3',
	hit_magic: 'sounds/hit_magic.mp3',
	hit_strong: 'sounds/hit_strong.mp3',
	death: 'sounds/death.mp3',
	gold: 'sounds/gold.mp3',
	item: 'sounds/item.mp3',
	click: 'sounds/click.mp3',
	eat: 'sounds/eat.mp3',
	drink: 'sounds/drink.mp3',
	dewdrop: 'sounds/dewdrop.mp3',
	lullaby: 'sounds/lullaby.mp3',
	charms: 'sounds/charms.mp3',
	bee: 'sounds/bee.mp3',
	burning: 'sounds/burning.mp3',
	read: 'sounds/read.mp3',
	chargeup: 'sounds/chargeup.mp3',
	challenge: 'sounds/challenge.mp3',
	open: 'sounds/door_open.mp3',
	atk_spiritbow: 'sounds/atk_spiritbow.mp3',
	atk_crossbow: 'sounds/atk_crossbow.mp3',
	unlock: 'sounds/unlock.mp3',
	tomb: 'sounds/tomb.mp3',
	bones: 'sounds/bones.mp3',
	trap: 'sounds/trap.mp3',
	cursed: 'sounds/cursed.mp3',
	secret: 'sounds/secret.mp3',
	plant: 'sounds/plant.mp3',
	mine: 'sounds/mine.mp3',
	evoke: 'sounds/evoke.mp3',
	zap: 'sounds/zap.mp3',
	lightning: 'sounds/lightning.mp3',
	teleport: 'sounds/teleport.mp3',
	shatter: 'sounds/shatter.mp3',
	water: 'sounds/water.mp3',
	grass: 'sounds/grass.mp3',
	trample: 'sounds/trample.mp3',
	sturdy: 'sounds/sturdy.mp3',
	ghost: 'sounds/ghost.mp3',
	chains: 'sounds/chains.mp3',
	debuff: 'sounds/debuff.mp3',
	degrade: 'sounds/degrade.mp3',
	levelup: 'sounds/levelup.mp3',
	descend: 'sounds/descend.mp3',
	ray: 'sounds/ray.mp3',
	gas: 'sounds/gas.mp3',
	rocks: 'sounds/rocks.mp3',
	blast: 'sounds/blast.mp3',
	badge: 'sounds/badge.mp3',
	boss: 'sounds/boss.mp3',
	falling: 'sounds/falling.mp3',
	mimic: 'sounds/mimic.mp3',
	alert: 'sounds/alert.mp3',
	puff: 'sounds/puff.mp3',
	sheep: 'sounds/sheep.mp3',
	meld: 'sounds/meld.mp3',
	scan: 'sounds/scan.mp3',
	beacon: 'sounds/beacon.mp3',
	mastery: 'sounds/mastery.mp3',
	health_warn: 'sounds/health_warn.mp3',
	health_critical: 'sounds/health_critical.mp3',
})

/** `move` actions that are a relocation, not a footstep (`ScrollOfTeleportation`, `Blink`). */
const TELEPORT_MOVE_ACTIONS: ReadonlySet<string> = new Set([
	'cursed-wand-teleport', 'beacon-teleport', 'phase-shift', 'teleport-trap', 'blink',
	'warp-beacon-return', 'beacon-return', 'ally-warp', 'beaming-ray', 'spirit-hawk-direct',
])

/**
 * `levels/features/Door.java:41` plays `OPEN` when a door swings open;
 * `Hero.java:1227`/`:1293` and `VaultTokenDoor.java:95` play `UNLOCK` for locks.
 */
function openCue(action: string): SoundName | null {
	if (action === 'skeleton-key-unlock-door' || action === 'skeleton-key-lock-door') return 'unlock'
	if (action.startsWith('skeleton-key-open')) return 'open'
	if (action.startsWith('unlock')) return 'unlock'
	if (action === 'door-open' || action === 'dragons-breath-door') return 'open'
	return null
}

/**
 * `Hero.onOperateComplete` heap branch (`Hero.java:1217`): TOMB plays `TOMB`,
 * SKELETON/REMAINS are silent, every other container (chest, locked/crystal
 * chest) plays `UNLOCK`. Locked/crystal chests are opened with their key in the
 * same action, so they belong to the default branch.
 */
/** `Hero.java:1218-1224` TOMB for a tomb heap, `Hero.java:2458-2460` BONES for
 * skeleton/remains heaps; every other container opens with UNLOCK. */
function containerCue(container: unknown): SoundName | null {
	if (container === 'tomb') return 'tomb'
	if (container === 'skeleton' || container === 'remains') return 'bones'
	return 'unlock'
}

/**
 * The samples a scroll plays when it resolves. Almost every scroll ends with
 * `READ`: `InventoryScroll.java:134` after a successful item selection,
 * `WndUpgrade.java:442` for the upgrade scroll, and each `Scroll.doRead` that
 * does not extend `InventoryScroll` (`ScrollOfTeleportation.java:63`,
 * `ScrollOfMagicMapping.java:81`, `ScrollOfMirrorImage.java:57`,
 * `ScrollOfTerror.java:47`). The exotic scrolls repeat `READ`
 * (`ScrollOfDivination`, `ScrollOfDread`, `ScrollOfEnchantment`,
 * `ScrollOfForesight`, `ScrollOfMetamorphosis`, `ScrollOfPrismaticImage`), while
 * `ScrollOfMysticalEnergy` and `ScrollOfRecharging` add `CHARGEUP` right after
 * it (`ScrollOfRecharging.java:49-50`). The rest swap `READ` for their own
 * sample: `ScrollOfLullaby.java:46` LULLABY, `ScrollOfSirensSong.java:85-86`
 * CHARMS + LULLABY, `ScrollOfRage.java:57` and `ScrollOfChallenge`
 * CHALLENGE, `ScrollOfRetribution.java:54` and `ScrollOfPsionicBlast` BLAST.
 * `ScrollOfAntiMagic` and `ScrollOfPassage` never call `readAnimation`, so they
 * stay silent. Anything that is not a scroll keeps the empty list.
 */
const SCROLL_READ_CUES: Readonly<Record<string, readonly SoundName[]>> = {
	'item:scroll-of-identify': ['read'],
	'item:scroll-of-upgrade': ['read'],
	'item:scroll-of-terror': ['read'],
	'item:scroll-of-mirror-image': ['read'],
	'item:scroll-of-enchantment': ['read'],
	'item:scroll-of-divination': ['read'],
	'item:scroll-of-teleportation': ['read'],
	// `ScrollOfMagicMapping` is silent here: its SECRET+READ pair is ordered off
	// the `magic-mapping` terrain event instead.
	'item:scroll-of-magic-mapping': [],
	'item:scroll-of-recharging': ['read', 'chargeup'],
	'item:scroll-of-remove-curse': ['read'],
	'item:scroll-of-transmutation': ['read'],
	'item:scroll-of-dread': ['read'],
	'item:scroll-of-foresight': ['read'],
	'item:scroll-of-metamorphosis': ['read'],
	'item:scroll-of-mystical-energy': ['read', 'chargeup'],
	'item:scroll-of-prismatic-image': ['read'],
	'item:scroll-of-lullaby': ['lullaby'],
	// The CHARMS + LULLABY pair is carried by the `sirens-song` log event, which
	// only fires on the branch that actually plays it.
	'item:scroll-of-sirens-song': [],
	'item:scroll-of-rage': ['challenge'],
	'item:scroll-of-challenge': ['challenge'],
	'item:scroll-of-retribution': ['blast'],
	'item:scroll-of-psionic-blast': ['blast'],
	'item:scroll-of-antimagic': [],
	'item:scroll-of-passage': [],
}

function scrollReadCues(typeId: unknown): SoundName[] {
	return typeof typeId === 'string' ? [...(SCROLL_READ_CUES[typeId] ?? [])] : []
}

/** `Trap.java:97` + `Level.java:1272` play `TRAP` for triggered traps. */
function terrainCue(action: string): SoundName | null {
	const opened = openCue(action)
	if (opened) return opened
	if (action.startsWith('secret') || action === 'discover') return 'secret'
	if (action.startsWith('trap')) return 'trap'
	// `plants/Plant.java:195` PLANT for planted/triggered plants; `Hero.java:1361`
	// MINE for engraving; PRISMATIC_LIGHT/SECRET shared with `Hero.java:2626`.
	if (action.startsWith('plant') || action === 'blooming-grass' || action === 'regrowth-grass' || action === 'fire-imbue-grass') return 'plant'
	if (action.startsWith('mine')) return 'mine'
	// `HighGrass.trample` itself is silent; TRAMPLE comes from `Hero.move`
	// (`Hero.java:2340`), which is the `footstep` event below.
	if (action === 'zap' || action === 'living-earth-zap' || action === 'corruption-zap') return 'zap'
	// `WandOfDisintegration.fx` (`WandOfDisintegration.java:155-157`) plays RAY
	// as the beam is created, before its damage callback. The port emits the
	// terrain event after the damage in the same turn, so the cue still lands
	// with the zap rather than the next turn's other samples.
	if (action === 'disintegration') return 'ray'
	// `DM300Sprite.java:100` `GAS` on a gas vent, `:110` `ROCKS` on a tunnel dig;
	// `DM300.java:218/270` and `:231/279/622` are the same two samples.
	if (action === 'dm300-gas') return 'gas'
	if (action === 'dm300-dig' || action === 'dm300-rockfall') return 'rocks'
	if (action === 'lightning') return 'lightning'
	if (action === 'crystal-guardian-break' || action === 'caves-gate-break' || action === 'crystal-spire-defeated') return 'shatter'
	if (action === 'prismatic-light') return 'secret'
	// `Bomb.explode` (`Bomb.java:145`) plays BLAST unconditionally for every
	// bomb, including the fuse-less `ExplosiveTrap` blast and chained bombs.
	if (action === 'explosion') return 'blast'
	// `WandOfBlastWave.onZap` (`WandOfBlastWave.java:74`) plays BLAST before it
	// presses the 3x3 and throws the characters around.
	if (action === 'blast-wave-zap' || action === 'blast-wave-proc') return 'blast'
	// `SuperNovaTracker.java:99-101` plays BLAST then two 0.25s/0.5s delays; the
	// cue list is flat, so the port plays one BLAST when the halo detaches.
	if (action === 'super-nova') return 'blast'
	// `ScrollOfMagicMapping.doRead` (`ScrollOfMagicMapping.java:77`) plays SECRET
	// only when a secret was discovered inside the hero FOV, before the scroll's
	// own `READ` (`:81`); both are ordered off this event because the scroll
	// consumes before the reveal runs.
	if (action === 'magic-mapping') return null
	// `StoneOfClairvoyance.activate` (`StoneOfClairvoyance.java:85`) always plays
	// TELEPORT after the reveal; the `:82` SECRET comes from the per-cell
	// `secret-revealed` events emitted first.
	if (action === 'clairvoyance') return 'teleport'
	return null
}

/**
 * Presentation-only randomness: a stable value in [0,1) derived from the event
 * id, so a cue's pitch never depends on (and never advances) gameplay RNG and
 * the same event stream replays identically.
 */
function hashUnit(id: string, salt: number): number {
	let hash = 0x811c9dc5 ^ salt
	for (let index = 0; index < id.length; index += 1) {
		hash ^= id.charCodeAt(index)
		hash = Math.imul(hash, 0x01000193)
	}
	hash ^= hash >>> 13
	return (hash >>> 0) / 0x100000000
}

/** Distinct salts keep the per-cue draws independent of each other. */
const HIT_PITCH_SALT = 0x1a7
const PARRY_PITCH_SALT = 0x2b9
const THROW_PITCH_SALT = 0x3c1
const MAGIC_HIT_PITCH_SALT = 0x4d3
const LANCE_MAGIC_PITCH_SALT = 0x5e7
const LANCE_STAB_PITCH_SALT = 0x6f1
const SHEEP_PITCH_SALT = 0x7a3
const FOOTSTEP_PITCH_SALT = 0x8b5
const DROP_PITCH_SALT = 0x9c7
const DROP_GOLD_PITCH_SALT = 0xa31

/** `Random.Float(min, max)` for a cue: same contract, event-derived value. */
function randomFloat(event: DomainEvent, salt: number, min: number, max: number): number {
	return min + (max - min) * hashUnit(event.id, salt)
}

/**
 * `Hero.damage` (`Hero.java:1689-1710`) flashes the screen and warns the player
 * when a hit takes a large share of the pool: `percentDMG = effective/preHP`,
 * `percentHP = 1 - (HT - postHP)/HT`, `f = 0.25 * percentDMG^2 / percentHP`.
 * Both pools include shielding. `f < 0.05` is silent, `f` is capped at 1/3, and
 * the sample volume grows with it. Only living heroes are warned.
 */
function heroLowHealthCue(event: DomainEvent, heroId: ActorId | null): readonly SoundCue[] {
	if (heroId === null || event.targetId !== heroId) return []
	const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)
	const hp = number(event.data.hp)
	const ht = number(event.data.ht)
	const shielding = number(event.data.shielding)
	const hpBefore = number(event.data.hpBefore)
	const shieldingBefore = number(event.data.shieldingBefore)
	if (hp === null || ht === null || shielding === null || hpBefore === null || shieldingBefore === null) return []
	if (hp <= 0 || ht <= 0) return []
	const preHp = hpBefore + shieldingBefore
	const postHp = hp + shielding
	const effectiveDamage = preHp - postHp
	if (effectiveDamage <= 0 || preHp <= 0) return []
	const percentDamageTaken = effectiveDamage / preHp
	const percentHealthLeft = 1 - (ht - postHp) / ht
	const raw = 0.25 * percentDamageTaken * percentDamageTaken / percentHealthLeft
	if (!(raw >= 0.05)) return []
	const intensity = Math.min(1 / 3, raw)
	if (intensity >= 1 / 6) return [{ name: 'health_critical', volume: 1 / 3 + intensity * 2 }]
	return [{ name: 'health_warn', volume: 1 / 3 + intensity * 4 }]
}

/**
 * Maps one authoritative event to the sounds it should make. `heroId` is the
 * scene's hero actor id (the only actor upstream gives a footstep/`DEATH`
 * sound without a per-mob override). `typeIdOf` resolves an actor to its mob
 * type id so the per-sprite overrides in `mob-sounds.ts` can be applied.
 */
export function audioCuesFor(
	event: DomainEvent,
	heroId: ActorId | null,
	typeIdOf?: (id: ActorId | null) => string | undefined,
): readonly SoundCue[] {
	return cuesFor(event, heroId, typeIdOf).map(cue => (typeof cue === 'string' ? { name: cue } : cue))
}

function cuesFor(
	event: DomainEvent,
	heroId: ActorId | null,
	typeIdOf?: (id: ActorId | null) => string | undefined,
): readonly (SoundName | SoundCue)[] {
	const data = event.data as { readonly action?: unknown; readonly typeId?: unknown; readonly weaponId?: unknown; readonly thrown?: unknown; readonly shot?: unknown; readonly hit?: unknown; readonly parry?: unknown; readonly greatCrabBlock?: unknown; readonly invulnerable?: unknown; readonly container?: unknown; readonly ranged?: unknown; readonly rocks?: unknown; readonly fireball?: unknown; readonly crossbow?: unknown; readonly triggered?: unknown; readonly visible?: unknown; readonly sourceBuff?: unknown; readonly holyLance?: unknown; readonly sunray?: unknown; readonly damaged?: unknown; readonly dm300?: unknown; readonly parried?: unknown; readonly empowered?: unknown; readonly upgraded?: unknown; readonly shattered?: unknown; readonly noticed?: unknown; readonly secrets?: unknown; readonly npcTypeId?: unknown; readonly source?: unknown; readonly secret?: unknown; readonly surface?: unknown; readonly ability?: unknown; readonly phase?: unknown; readonly hits?: unknown; readonly spins?: unknown; readonly form?: unknown }
	const action = typeof data.action === 'string' ? data.action : ''
	const isHero = heroId !== null && event.actorId === heroId
	switch (event.type) {
		case 'move': {
			// The footstep sample is emitted after `pressCell` as its own
			// `footstep` terrain event, so a plain move is silent here (mobs never
			// have a footstep sound upstream).
			if (!action) return []
			// `Guard.java:98-100` and both `EtherealChains` pulls (`:186-188`,
			// `:254-256`) call `throwSound()` (MISS, volume 0.6, pitch 1.5) and then
			// play CHAINS at default volume.
			if (action === 'guard-chain' || action === 'ethereal-chains-pull') {
				return [{ name: 'miss', volume: 0.6, pitch: 1.5 }, 'chains']
			}
			// `Dagger.duelistAbility` (`Dagger.java:138-139`) bursts WOOL and
			// plays PUFF as the hero blinks to the target cell.
			if (action === 'weapon-ability' && data.ability === 'dagger-sneak') return ['puff']
			return TELEPORT_MOVE_ACTIONS.has(action) ? ['teleport'] : []
		}
		case 'attack': {
			// `HolyLance.java:118-125`: the lance zaps, then the missile callback
			// plays `HIT_MAGIC, 1, Random.Float(0.8,1)` and right after
			// `HIT_STAB, 1, Random.Float(0.8,1)`. This is spell damage, not a
			// weapon hit, so none of the `Char.attack` sounds apply.
			if (data.holyLance === true) {
				return [
					'zap',
					{ name: 'hit_magic', pitch: randomFloat(event, LANCE_MAGIC_PITCH_SALT, 0.8, 1) },
					{ name: 'hit_stab', pitch: randomFloat(event, LANCE_STAB_PITCH_SALT, 0.8, 1) },
				]
			}
			// `Sunray.java:89/94` only plays `RAY`; the beam itself adds no hit
			// sample. The cast and the hit are the same turn here.
			if (data.sunray === true) return ['ray']
			// `DM300Sprite.slam` (`DM300Sprite.java:110`) plays `ROCKS` once when the
			// rocks are dropped; the individual falling-rock hits are silent, so the
			// drop (`dm300-rocks-targeted`) carries the sample.
			if (data.dm300 === true && data.rocks === true) return []
			// Ranged mob attacks never go through `Char.attack`, so upstream plays
			// only the sprite's `zap()` cue (`sprites/*Sprite.java`); an unknown
			// ranged attacker is silent rather than falling back to `HIT`/`MISS`.
			if (data.ranged === true && !isHero) {
				const cues = mobAttackSounds(typeIdOf?.(event.actorId), {
					rocks: data.rocks === true,
					fireball: data.fireball === true,
				})
				return cues ?? []
			}
			// `Hero.hitSound` (`Hero.java:432`) plays `attackingWeapon().hitSound()`,
			// so a hero hit uses the equipped weapon's sample; a throwing/shooting
			// hero carries the missile as `attackingWeapon()`, and the throw path
			// already reports it as `typeId`. Mobs keep `Char.hitSound`'s `HIT`.
			const weaponId = typeof data.weaponId === 'string'
				? data.weaponId
				: (data.thrown === true || data.shot === true) && typeof data.typeId === 'string' ? data.typeId : undefined
			// `Char.attack` (`Char.java:502`) plays the attacker's `hitSound`, whose
			// base is `HIT`; `Char.java:601` plays `MISS` for a miss. Monster
			// `blockSound` parries are `HIT_PARRY` in the base `Char` set.
			const parry = { name: 'hit_parry', pitch: randomFloat(event, PARRY_PITCH_SALT, 0.96, 1.05) } as const
			// `Hero.defenseVerb` (`Hero.java:617-640`) parries with `HIT_PARRY` while the
			// miss branch still plays `MISS` afterwards (`Char.java:601`, "miss plays
			// for monks/crab even when they parry"), so both samples sound here.
			if (data.parried === true) return [parry, 'miss']
			// `Char.java:383`: hitting an invulnerable target is `HIT_PARRY` too.
			if (data.hit === false) return data.parry === true || data.greatCrabBlock === true || data.invulnerable === true ? [parry] : ['miss']
			if (data.parry === true) return [parry]
			// `Char.attack` -> `hitSound(Random.Float(0.87,1.15))`, and `Hero.hitSound`
			// multiplies that by `attackingWeapon().hitSoundPitch`. `Hero.damageRoll`
			// (`Hero.java:690`) has already played `HIT_STRONG, 0.75, 1.2` for an
			// empowered roll, with constant volume and pitch, so it comes first.
			const weaponHit = { name: weaponHitSound(weaponId) ?? 'hit', pitch: weaponHitPitch(weaponId) * randomFloat(event, HIT_PITCH_SALT, 0.87, 1.15) }
			return data.empowered === true ? [{ name: 'hit_strong', volume: 0.75, pitch: 1.2 }, weaponHit] : [weaponHit]
		}
		case 'death': {
			// `Hero.java:2300`: only the hero has a generic `DEATH` cue; a few mob
			// sprites play their own death sound and the rest are silent.
			if (isHero) return ['death']
			// `TormentedSpirit.cleanse` (`TormentedSpirit.java:57`) plays GHOST before
			// it yells its thank-you; `destroy(); sprite.die()` adds no death sample.
			if (action === 'tormented-spirit-cleanse') return ['ghost']
			return mobDeathSounds(typeIdOf?.(event.actorId)) ?? []
		}
		case 'item': {
			// `Hero.shoot`/`Item.cast` call `throwSound()` when the missile leaves the
			// hand: `Item.java:638` is `MISS, 0.6f, 0.6f, 1.5f`, and `SpiritBow`'s inner
			// missile overrides it with `ATK_SPIRITBOW`.
			if (action === 'throw') {
				if (data.typeId === 'item:spirit-bow') {
					return [{ name: 'atk_spiritbow', pitch: randomFloat(event, THROW_PITCH_SALT, 0.87, 1.15) }]
				}
				// `Dart.throwSound` (`Dart.java:222-229`): a dart thrown while a
				// crossbow is equipped plays `ATK_CROSSBOW` at full volume with a
				// random pitch, instead of the generic `Item.throwSound` MISS.
				if (data.crossbow === true) {
					return [{ name: 'atk_crossbow', pitch: randomFloat(event, THROW_PITCH_SALT, 0.87, 1.15) }]
				}
				return [{ name: 'miss', volume: 0.6, pitch: 1.5 }]
			}
			// `WndBlacksmith.java:268`/`:399`/`:439`/`:524` play `EVOKE` when the
			// troll finishes a reforge, harden, upgrade or reward pickup; the pickaxe
			// hand-out itself is silent (`Hero.java:1350`).
			if (action === 'blacksmith-reforge' || action === 'blacksmith-harden'
				|| action === 'blacksmith-upgrade' || action === 'blacksmith-reward') return ['evoke']
			// `Hero.java:1350` plays `EVOKE` when a mined `WALL_DECO` yields dark gold.
			if (action === 'mine-dark-gold' || action === 'mine-gold-vein') return ['evoke']
			// `LloydsBeacon.java:154` and `BeaconOfReturning.java:139` play BEACON
			// when the return point is set.
			if (action === 'beacon-set') return ['beacon']
			// `KingsCrown.java:126` plays MASTERY once the class armor ability is set.
			if (action === 'crown-upgraded' || action === 'crown-ratgraded') return ['mastery']
			// `Food.eatSFX` (`Food.java:97-99`) plays EAT for every food;
			// `HornOfPlenty.eat` (`HornOfPlenty.java:143`) reuses the same sample.
			// `Pasty.eatSFX` (`Pasty.java:93-102`) swaps in DRINK only on the PRIDE and
			// NEW_YEARS holidays, which this port does not model.
			if (action === 'eat' || action === 'horn-eat') return ['eat']
			// `Potion.doDrink` (`Potion.java:296`) plays DRINK after the turn is spent;
			// every brew/elixir is a Potion subclass, and `Waterskin` (`Waterskin.java:124`)
			// plays it on a successful draw.
			if (action === 'drink') return ['drink']
			// `Dewdrop.doPickUp` (`Dewdrop.java:76`) plays DEWDROP on both the
			// waterskin-collect and the direct-consume branch.
			if (action === 'dew-collect') return ['dewdrop']
			// `DriedRose.Petal.doPickUp` (`DriedRose.java:500-528`) plays DEWDROP only in
			// the branch that upgrades the rose; the `no_room` branch is silent.
			if (action === 'rose-petal') return data.upgraded === true ? ['dewdrop'] : []
			// `TimekeepersHourglass.sandBag.doPickUp` (`TimekeepersHourglass.java:515`)
			// plays DEWDROP, and only on the successful upgrade branch.
			if (action === 'hourglass-sandbag') return ['dewdrop']
			// A resolved scroll read carries the scroll's own sample(s); see
			// `scrollReadCues` for the per-scroll map.
			if (action === 'read') return scrollReadCues(data.typeId)
			// `StoneOfDeepSleep.activate` (`StoneOfDeepSleep.java:56`) plays LULLABY for
			// every throw, whether or not a mob stood on the target cell.
			if (action === 'stone-deep-sleep') return ['lullaby']
			// `Torch.execute` (`Torch.java:73`) plays BURNING when the torch is lit and
			// the `Light` buff starts.
			if (action === 'torch-light') return ['burning']
			// `Honeypot.shatter` (`Honeypot.java:100`) plays SHATTER for an in-FOV pot,
			// then `:131` plays BEE once a bee found a cell to spawn on. A pot thrown
			// into a pit keeps both silent.
			if (action === 'honeypot-shatter') return ['shatter', 'bee']
			if (action === 'honeypot-throw') return data.shattered === true ? ['shatter', 'bee'] : []
			// `ItemSprite.drop` (`ItemSprite.java:332-356`): a heap that lands while seen
			// plays the terrain sample at volume 0.8, or immediately plays GOLD when the
			// heap holds gold (`:172-176`, pitch 0.9-1.1). An unseen heap is silent, and
			// so is a heap that lands after the drop interval already elapsed.
			if (action === 'drop') {
				if (data.visible !== true) return []
				if (data.typeId === GOLD_ITEM_ID) return [{ name: 'gold', pitch: randomFloat(event, DROP_GOLD_PITCH_SALT, 0.9, 1.1) }]
				const surface = data.surface
				if (surface === 'water') return [{ name: 'water', volume: 0.8, pitch: randomFloat(event, DROP_PITCH_SALT, 1, 1.45) }]
				if (surface === 'grass') return [{ name: 'grass', volume: 0.8, pitch: randomFloat(event, DROP_PITCH_SALT, 1.16, 1.25) }]
				if (surface === 'sturdy') return [{ name: 'sturdy', volume: 0.8, pitch: randomFloat(event, DROP_PITCH_SALT, 1.16, 1.25) }]
				if (surface === 'step') return [{ name: 'step', volume: 0.8, pitch: randomFloat(event, DROP_PITCH_SALT, 1.16, 1.25) }]
				return []
			}
			if (action !== 'pickup') return []
			// `LostBackpack.doPickUp` (`LostBackpack.java:79`) never calls super, so the
			// slot-restoring pickup plays DEWDROP instead of ITEM.
			if (data.typeId === 'item:lost-backpack') return ['dewdrop']
			return data.typeId === GOLD_ITEM_ID ? ['gold'] : ['item']
		}
		case 'buff': {
			// `HolyDart.proc` (`HolyDart.java:66`) plays BURNING for the undead/demonic
			// bonus hit only, and `ShockingDart.proc` (`ShockingDart.java:56`) plays
			// LIGHTNING together with the arc it draws.
			if (action === 'holy-dart') return ['burning']
			if (action === 'shocking-dart') return ['lightning']
			// `MnemonicPrayer.affectChar`: CHARGEUP for an ally, DEBUFF for an
			// enemy, each time the spell affects one character.
			if (action === 'mnemonic-prayer-charge') return ['chargeup']
			// `AscendedForm.java:55` plays CHARGEUP on activation; `Judgement.java:69`
			// plays BLAST after the damage lands; `DivineIntervention.java:65` plays
			// CHARGEUP at pitch 1.2.
			if (action === 'ascended-form') return ['chargeup']
			if (action === 'judgement') return ['blast']
			if (action === 'divine-intervention') return [{ name: 'chargeup', pitch: 1.2 }]
			if (action === 'mnemonic-prayer-debuff') return ['debuff']
			// `Challenge.DuelParticipant.detach` (`Challenge.java:258`) plays BOSS when
			// the challenged enemy dies; the port ends the duel as the killing blow
			// lands, so the sample rides that event.
			if (action === 'challenge-victory') return ['boss']
			// `Warlock.zap` (`Warlock.java:116`) plays DEGRADE when the hero is
			// actually degraded; the buff-attach event alone is silent.
			if (action === 'degrade') return ['degrade']
			// `DwarfKing.Summoning` resolve: CHARGEUP / CURSED / BURNING / BONES
			// depending on the minion family.
			if (action === 'dwarf-king-summon') {
				if (data.typeId === 'mob:dk-golem') return ['chargeup']
				if (data.typeId === 'mob:dk-warlock') return ['cursed']
				if (data.typeId === 'mob:dk-monk') return ['burning']
				return ['bones']
			}
			// `VaultBossElemental.setElementalForm` plays each form sample at volume 2.
			if (action === 'vault-boss-form') {
				const form = String(data.form ?? '').toUpperCase()
				if (form === 'FIRE') return [{ name: 'burning', volume: 2 }]
				if (form === 'FROST') return [{ name: 'shatter', volume: 2 }]
				if (form === 'SHOCK') return [{ name: 'lightning', volume: 2 }]
			}
			// `Flail.spinAbility` (`Flail.java:121`) plays CHAINS with pitch
			// 0.9 + 0.1*spins.
			if (action === 'weapon-flail-spin') return [{ name: 'chains', pitch: 0.9 + 0.1 * Number(data.spins ?? 1) }]
			// `BadgeBanner.setup` (`BadgeBanner.java:82`) plays BADGE for every
			// newly displayed badge.
			if (action === 'badge-unlocked') return ['badge']
			// `GuidingLight.java:78` plays `ZAP` on cast, and `:87` plays
			// `HIT_MAGIC, 1, Random.Float(0.87,1.15)` only when the bolt actually
			// hits a character (`damaged`).
			// `DM300Sprite.slam` (`DM300Sprite.java:110`): `ROCKS` when the boss
			// drops its load.
			if (action === 'dm300-rocks-targeted') return ['rocks']
			// `CavesBossLevel.java:913`: every pylon-energy shock plays `LIGHTNING`.
			if (action === 'pylon-energy-shock') return ['lightning']
			// `Pylon.act` (`Pylon.java:116-119`) plays one LIGHTNING for the whole
			// shock when the pylon or any shock cell is visible.
			if (action === 'pylon-shock') return data.visible === true ? ['lightning'] : []
			// `Shocking.proc` (`Shocking.java:69-70`): one LIGHTNING for the whole
			// chain, only while the attacker, defender or an arced char is in view.
			if (action === 'shocking-arc') return data.visible === true ? ['lightning'] : []
			// `DM300.java:338`: recharging on a pylon cell plays `LIGHTNING`, but
			// only while the hero can see the boss.
			if (action === 'dm300-barrier') return data.visible === true ? ['lightning'] : []
			// `Mimic.java:141`/`:220` play `MIMIC` as the chest stops hiding;
			// `EbonyMimic.java:81` and `GoldenMimic.java:80` pitch it 0.85,
			// `CrystalMimic.java:122` pitches it 1.25.
			if (action === 'mimic-reveal') {
				const pitch = data.typeId === 'mob:ebony-mimic' || data.typeId === 'mob:golden-mimic' ? 0.85
					: data.typeId === 'mob:crystal-mimic' ? 1.25 : undefined
				return pitch === undefined ? ['mimic'] : [{ name: 'mimic', pitch }]
			}
			// `FlockTrap.java:81-82`, `StoneOfFlock.java:69-70`, `WoollyBomb.java:74-75`
			// and `CursedWand.java:718-719` play `PUFF` and then `SHEEP` after the
			// flock is placed.
			if (action === 'stone-flock' || action === 'woolly-bomb' || action === 'flock-trap-spawned' || action === 'cursed-wand-sheep-polymorph') return ['puff', 'sheep']
			// `PotionOfInvisibility.apply` (`PotionOfInvisibility.java:44`), the
			// camouflage glyph (`Camouflage.java:47`), `CloakOfShadows` stealth
			// (`CloakOfShadows.java:98`), `Talent.INSCRIBED_STEALTH`
			// (`Talent.java:770`) and `HallowedGround.java:130` fade the hero in
			// with MELD; other invisibility sources (frozen carpaccio, phantom meat)
			// stay silent.
			if (action === 'invisibility' && data.source === 'item:potion-of-invisibility') return ['meld']
			// `Shaman.zap` (`Shaman.java:120-123`): the hero hears DEBUFF when the
			// earthen bolt hexes it, before the damage lands.
			if (action === 'shaman-hex') return ['debuff']
			// `WandOfLightning.onHit` (`WandOfLightning.java:119`) plays LIGHTNING
			// when the LightningCharge proc lands.
			if (action === 'staff-lightning-charge') return ['lightning']
			// `WandOfFireblast.onHit` (`WandOfFireblast.java:209`) plays BLAST after
			// the 3x3 fire is cleared and its damage dealt.
			if (action === 'staff-fireblast') return ['blast']
			// `Shockwave.java:101` plays BLAST pitched 0.5 when the cone fires.
			if (action === 'shockwave') return [{ name: 'blast', pitch: 0.5 }]
			// `Radiance.java:60-62` flashes the screen and plays BLAST on cast.
			if (action === 'radiance') return ['blast']
			// `Dazzling.java:54` plays BLAST when a dazzling-curse proc lands while
			// either the attacker or the defender is in the hero's view.
			if (action === 'dazzling-curse') return ['blast']
			if (action === 'glyph-camouflage' || action === 'cloak-stealth'
				|| action === 'inscribed-stealth' || action === 'hallowed-ground') return ['meld']
			if (action !== 'guiding-light') return []
			const cues: (SoundName | SoundCue)[] = ['zap']
			if (data.damaged === true) cues.push({ name: 'hit_magic', pitch: randomFloat(event, MAGIC_HIT_PITCH_SALT, 0.87, 1.15) })
			return cues
		}
		case 'open': {
			const cue = containerCue(data.container)
			return cue ? [cue] : []
		}
		case 'terrain': {
			if (action === 'magic-mapping') return data.noticed === true ? ['secret', 'read'] : ['read']
			// `TalismanOfForesight.scry` (`:243`) plays SCAN, then SECRET when the
			// scry noticed something (`:244`).
			if (action === 'scry') return data.secret === true ? ['scan', 'secret'] : ['scan']
			// `Hero.move` (`Hero.java:2334-2352`): WATER is quieter and has a wider
			// pitch range (0.8-1.25); STURDY/GRASS/TRAMPLE/STEP use 0.96-1.05.
			if (action === 'footstep') {
				const surface = data.surface
				if (surface === 'water') return [{ name: 'water', pitch: randomFloat(event, FOOTSTEP_PITCH_SALT, 0.8, 1.25) }]
				if (surface === 'sturdy') return [{ name: 'sturdy', pitch: randomFloat(event, FOOTSTEP_PITCH_SALT, 0.96, 1.05) }]
				if (surface === 'grass') return [{ name: 'grass', pitch: randomFloat(event, FOOTSTEP_PITCH_SALT, 0.96, 1.05) }]
				if (surface === 'trample') return [{ name: 'trample', pitch: randomFloat(event, FOOTSTEP_PITCH_SALT, 0.96, 1.05) }]
				if (surface === 'step') return [{ name: 'step', pitch: randomFloat(event, FOOTSTEP_PITCH_SALT, 0.96, 1.05) }]
				return []
			}
			// `VaultSentry.act`: ZAP at volume 0.5 once per scan that saw a cell
			// inside both FOVs (`:162`, throttled by 80 ms real time upstream).
			if (action === 'vault-sentry-scan') return [{ name: 'zap', volume: 0.5 }]
			// `FlashBangBomb.java:70`: LIGHTNING once, after the arcs are added.
			if (action === 'flashbang') return ['lightning']
			// `StoneOfShock.activate`: LIGHTNING before the distance map, then a
			// second LIGHTNING only when at least one character was hit.
			if (action === 'stone-shock') {
				if (data.phase === 'cast') return ['lightning']
				return data.phase === 'effect' && Number(data.hits) > 0 ? ['lightning'] : []
			}
			// `WandOfCorrosion.fx` (`:84-86`) plays ZAP when the bolt launches,
			// then `onZap` (`:63`) plays GAS as the cloud lands.
			if (action === 'corrosion-zap') return ['zap', 'gas']
			// `WandOfLightning.fx` (`:196`) plays LIGHTNING as the arcs are added.
			if (action === 'lightning-zap') return ['lightning']
			// `CursedWand.FireBall` (`:827-829`) blasts the floor, BLAST then BURNING.
			if (action === 'cursed-wand-fireball') return ['blast', 'burning']
			// `FlashingTrap.activate` (`FlashingTrap.java:64-67`): the white flash and
			// BLAST come after the debuffs, and only while the trap is in view.
			if (action === 'flashing-trap') return data.visible === true ? ['blast'] : []
			// `ForceCube.java:140`: the cube's burst plays BLAST.
			if (action === 'force-cube-blast') return ['blast']
			const cue = terrainCue(action)
			return cue ? [cue] : []
		}
		case 'damage': {
			const cues: (SoundName | SoundCue)[] = [...heroLowHealthCue(event, heroId)]
			// `GrimTrap.java:114-117`: the missile callback plays `CURSED` right after
			// the damage lands, and only when the hero is the victim (a mob victim
			// gets `BURNING`).
			if (data.sourceBuff === 'trap:grim' && heroId !== null && event.targetId === heroId) cues.push('cursed')
			// `VaultSentry.act`: one LIGHTNING per zapped char when either the
			// sentry or the victim sprite is visible.
			if (action === 'vault-sentry-zap' && data.visible === true) cues.push('lightning')
			return cues
		}
		case 'heal': {
			// `TornPage.doEffect` (`TornPage.java:45`) plays READ with the heal float.
			return action === 'remains-torn-page' ? ['read'] : []
		}
		case 'log': {
			// `Hero.java:2084`/`:2095` LEVELUP when a level is gained.
			if (action === 'level-up') return ['levelup']
			// `ScrollOfSirensSong.targeter` (`ScrollOfSirensSong.java:85-86`) plays CHARMS
			// and a LULLABY delayed by 0.1s; `SoundCue` has no delay, so both fire on the
			// resolve log. The cancel/no-target branch returns before the samples.
			if (action === 'sirens-song') return ['charms', 'lullaby']
			// `Trap.trigger` (`Trap.java:96-98`) plays `TRAP` when the pressed trap is
			// in view; a reclaimed trap activates without going through `trigger()`.
			if (action === 'trap') {
				const cues: SoundName[] = []
				if (data.triggered === true && data.visible === true) {
					cues.push('trap')
					// `CursingTrap.java:53` plays `CURSED` on top of that TRAP.
					if (data.typeId === 'trap:cursing') cues.push('cursed')
				}
				// `AlarmTrap.java:52`/`GuardianTrap.java:57` play `ALERT` from
				// `activate()`, which needs no field of view.
				if (data.typeId === 'trap:alarm' || data.typeId === 'trap:guardian') cues.push('alert')
				return cues
			}
			// `Sheep.interact` (`Sheep.java:84`) plays `SHEEP` pitched
			// `Random.Float(0.91, 1.1)` when the hero talks to it.
			if (action === 'npc-talk' && data.npcTypeId === 'mob:sheep') {
				return [{ name: 'sheep', pitch: randomFloat(event, SHEEP_PITCH_SALT, 0.91, 1.1) }]
			}
			return []
		}
		case 'level':
			// `GameScene.java:630` DESCEND when taking stairs down.
			if (action === 'passage') return ['descend']
			// `Chasm.heroFall` (`Chasm.java:99`) plays `FALLING`; the port resolves
			// the whole fall on landing, so the sample lands with `pitfall-fall`.
			if (action === 'pitfall-fall') return ['falling']
			// `PrisonBossLevel.java:484/:506/:556` play BLAST on each Tengu phase
			// switch: seal -> pause, pause -> arena, arena -> won.
			if (action === 'tengu-fight-start' || action === 'tengu-arena' || action === 'tengu-end') return ['blast']
			// `GameScene.bossSlain` (`GameScene.java:1632`) plays BOSS when a floor
			// boss dies and its arena unseals.
			if (action === 'boss-slain-unsealed') return ['boss']
			return []
		default:
			return []
	}
}