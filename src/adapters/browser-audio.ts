/**
 * Browser audio adapter (Web Audio API) for the fixed Shattered Pixel Dungeon
 * revision 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 *
 * Upstream: Shattered Pixel Dungeon, Oleg Dolya / Evan Debenham,
 * GPL-3.0-or-later. This is an original Web adapter, not a line-by-line Java
 * translation; the exact upstream trigger points are recorded in
 * the pinned upstream source and in `SOUND_ASSETS` below.
 *
 * This module is presentation-only by contract:
 * - it never imports the engine, WorldState, a scheduler or an RNG;
 * - it reads `DomainEvent` objects without mutating them;
 * - it never acknowledges presentation tickets, saves, or changes game state;
 * - it plays at most one cue per distinct domain event id, so re-rendering or
 *   re-feeding an event array cannot replay past sounds.
 *
 * Deliberately omitted sounds are not guessed. Every sound
 * whose upstream trigger cannot be reconstructed from the event payload alone
 * is *not* guessed here (for example HIT vs MISS vs HIT_PARRY, step terrain,
 * descend depth checks, eat vs drink, and hero death vs mob death).
 *
 * The same module owns the music channel (the `Music*` section below). Music
 * selection is a pure projection of presentation state (screen, floor, the
 * existing boss-bar projection, statistics) onto the pinned upstream
 * `Level.playLevelMusic()` and scene `Music.INSTANCE.playTracks()` calls. It
 * never reads or consumes the gameplay RNG: track chances use an explicit,
 * separately seeded presentation PRNG.
 */

import type { DomainEvent } from '../game/contracts'

/** Stable id for diagnostics/reporting. */
export const BROWSER_AUDIO_SCHEMA = 'shattered-web:browser-audio' as const
/** Schema version of the adapter diagnostics/API surface. */
export const BROWSER_AUDIO_VERSION = 1 as const
/** Voices kept alive at once; older voices are stopped when the limit is hit. */
export const DEFAULT_MAX_VOICES = 8
/** Default public asset directory, relative to the document base. */
export const DEFAULT_SOUNDS_DIRECTORY = 'assets/sounds/'

/** Sounds that currently have an event-driven mapping. */
export type SoundId = 'levelup' | 'read' | 'chargeup' | 'zap' | 'unlock' | 'teleport' | 'eat' | 'drink' | 'dewdrop'

/** Why a cue was produced; useful for reports and dedupe diagnostics. */
export type SoundCause =
  | 'hero-level-up'
  | 'scroll-identify'
  | 'scroll-upgrade'
  | 'goo-pump-up'
  | 'wand-zap'
  | 'skeleton-key-unlock'
  | 'skeleton-key-teleport'
  | 'food-eat'
  | 'potion-drink'
  | 'scroll-read'
  | 'dewdrop-collect'

export interface SoundAsset {
  /** File name below the sounds directory. */
  readonly file: string
  /** Pinned upstream file and line of the trigger. */
  readonly upstream: string
}

/**
 * Only assets which are actually reachable through the finite mapping are
 * listed. public/assets/sounds contains the full 67-file upstream set; do not
 * add entries here before their trigger is understood.
 */
export const SOUND_ASSETS: Readonly<Record<SoundId, SoundAsset>> = Object.freeze({
  levelup: Object.freeze({ file: 'levelup.mp3', upstream: 'actors/hero/Hero.java:2095' }),
  read: Object.freeze({ file: 'read.mp3', upstream: 'items/scrolls/InventoryScroll.java:134, windows/WndUpgrade.java:442' }),
  chargeup: Object.freeze({ file: 'chargeup.mp3', upstream: 'sprites/GooSprite.java:97' }),
  zap: Object.freeze({ file: 'zap.mp3', upstream: 'items/wands/Wand.java:447' }),
  unlock: Object.freeze({ file: 'unlock.mp3', upstream: 'items/artifacts/SkeletonKey.java:177' }),
  teleport: Object.freeze({ file: 'teleport.mp3', upstream: 'items/artifacts/SkeletonKey.java:377' }),
  eat: Object.freeze({ file: 'eat.mp3', upstream: 'items/food/Food.java:98' }),
  drink: Object.freeze({ file: 'drink.mp3', upstream: 'items/potions/Potion.java:296' }),
  dewdrop: Object.freeze({ file: 'dewdrop.mp3', upstream: 'items/Dewdrop.java:76' }),
})

/** Stable, deterministic playback order used by preload and diagnostics. */
export const MAPPED_SOUND_IDS: readonly SoundId[] = Object.freeze(['levelup', 'read', 'chargeup', 'zap', 'unlock', 'teleport', 'eat', 'drink', 'dewdrop'])

/* ------------------------------------------------------------------------- */
/* Music channel                                                             */
/* ------------------------------------------------------------------------- */

/** Stable id for music diagnostics/reporting. */
export const BROWSER_MUSIC_SCHEMA = 'shattered-web:browser-music' as const
/** Schema version of the music diagnostics/API surface. */
export const BROWSER_MUSIC_VERSION = 1 as const
/** Default public music directory, relative to the document base. */
export const DEFAULT_MUSIC_DIRECTORY = 'assets/music/'
/**
 * Web-only anti-click ramp. Upstream starts a track at full gain; a decoded
 * Web Audio buffer starts abruptly, so the adapter ramps 0 -> 1 over 50 ms.
 */
export const MUSIC_DECLICK_SECONDS = 0.05
/** `DM300.loseSupercharge` / `DwarfKing` / `YogDzewa` fade 0.5s into a finale. */
export const BOSS_FINALE_FADE_SECONDS = 0.5
/** `Level.unseal()` fades the boss track out over 5s. */
export const BOSS_END_FADE_SECONDS = 5

interface MusicAsset {
  readonly file: string
  /** Pinned upstream constant, with the class that consumes it. */
  readonly upstream: string
}

/**
 * Every constant in `Assets.Music` (Assets.java:120-157). The pinned snapshot
 * ships exactly these 29 `.ogg` files in public/assets/music. There is no mp3
 * alternative in the snapshot, so iOS/Safari without Ogg Vorbis decoding gets
 * the adapter's explicit missing-track fallback instead of a silent guess.
 */
const MUSIC_ASSET_ENTRIES = {
  theme_1: { file: 'theme_1.ogg', upstream: 'Assets.java:121 (THEME_1); TitleScene.java:89' },
  theme_2: { file: 'theme_2.ogg', upstream: 'Assets.java:122 (THEME_2); TitleScene.java:89' },
  theme_finale: { file: 'theme_finale.ogg', upstream: 'Assets.java:123 (THEME_FINALE); LastLevel.java:59; SewerLevel.java:78' },
  sewers_1: { file: 'sewers_1.ogg', upstream: 'Assets.java:125 (SEWERS_1); SewerLevel.java:70-73' },
  sewers_2: { file: 'sewers_2.ogg', upstream: 'Assets.java:126 (SEWERS_2); SewerLevel.java:70-73' },
  sewers_3: { file: 'sewers_3.ogg', upstream: 'Assets.java:127 (SEWERS_3); SewerLevel.java:70-73' },
  sewers_tense: { file: 'sewers_tense.ogg', upstream: 'Assets.java:128 (SEWERS_TENSE); SewerLevel.java:76,80' },
  sewers_boss: { file: 'sewers_boss.ogg', upstream: 'Assets.java:129 (SEWERS_BOSS); SewerBossLevel.java:64' },
  prison_1: { file: 'prison_1.ogg', upstream: 'Assets.java:131 (PRISON_1); PrisonLevel.java:68-71' },
  prison_2: { file: 'prison_2.ogg', upstream: 'Assets.java:132 (PRISON_2); PrisonLevel.java:68-71' },
  prison_3: { file: 'prison_3.ogg', upstream: 'Assets.java:133 (PRISON_3); PrisonLevel.java:68-71' },
  prison_tense: { file: 'prison_tense.ogg', upstream: 'Assets.java:134 (PRISON_TENSE); PrisonLevel.java:76' },
  prison_boss: { file: 'prison_boss.ogg', upstream: 'Assets.java:135 (PRISON_BOSS); PrisonBossLevel.java:99' },
  caves_1: { file: 'caves_1.ogg', upstream: 'Assets.java:137 (CAVES_1); CavesLevel.java:75-78' },
  caves_2: { file: 'caves_2.ogg', upstream: 'Assets.java:138 (CAVES_2); CavesLevel.java:75-78' },
  caves_3: { file: 'caves_3.ogg', upstream: 'Assets.java:139 (CAVES_3); CavesLevel.java:75-78' },
  caves_tense: { file: 'caves_tense.ogg', upstream: 'Assets.java:140 (CAVES_TENSE); CavesLevel.java:83; MiningLevel.java:87' },
  caves_boss: { file: 'caves_boss.ogg', upstream: 'Assets.java:141 (CAVES_BOSS); CavesBossLevel.java:86' },
  caves_boss_finale: { file: 'caves_boss_finale.ogg', upstream: 'Assets.java:142 (CAVES_BOSS_FINALE); CavesBossLevel.java:84; DM300.java:559' },
  city_1: { file: 'city_1.ogg', upstream: 'Assets.java:144 (CITY_1); CityLevel.java:78-81' },
  city_2: { file: 'city_2.ogg', upstream: 'Assets.java:145 (CITY_2); CityLevel.java:78-81' },
  city_3: { file: 'city_3.ogg', upstream: 'Assets.java:146 (CITY_3); CityLevel.java:78-81' },
  city_tense: { file: 'city_tense.ogg', upstream: 'Assets.java:147 (CITY_TENSE); CityLevel.java:86; VaultLevel.java:127' },
  city_boss: { file: 'city_boss.ogg', upstream: 'Assets.java:148 (CITY_BOSS); CityBossLevel.java:96' },
  city_boss_finale: { file: 'city_boss_finale.ogg', upstream: 'Assets.java:149 (CITY_BOSS_FINALE); CityBossLevel.java:94; DwarfKing.java:532' },
  halls_1: { file: 'halls_1.ogg', upstream: 'Assets.java:151 (HALLS_1); HallsLevel.java:72-75' },
  halls_2: { file: 'halls_2.ogg', upstream: 'Assets.java:152 (HALLS_2); HallsLevel.java:72-75' },
  halls_3: { file: 'halls_3.ogg', upstream: 'Assets.java:153 (HALLS_3); HallsLevel.java:72-75' },
  halls_tense: { file: 'halls_tense.ogg', upstream: 'Assets.java:154 (HALLS_TENSE); HallsLevel.java:81' },
  halls_boss: { file: 'halls_boss.ogg', upstream: 'Assets.java:155 (HALLS_BOSS); HallsBossLevel.java:85' },
  halls_boss_finale: { file: 'halls_boss_finale.ogg', upstream: 'Assets.java:156 (HALLS_BOSS_FINALE); HallsBossLevel.java:83; YogDzewa.java:373' },
} as const

export type MusicTrackId = keyof typeof MUSIC_ASSET_ENTRIES

export const MUSIC_ASSETS = Object.freeze(MUSIC_ASSET_ENTRIES) as Readonly<Record<MusicTrackId, MusicAsset>>

/** Stable order for preload-independent diagnostics and tests. */
export const MUSIC_TRACK_IDS: readonly MusicTrackId[] = Object.freeze(
  Object.keys(MUSIC_ASSET_ENTRIES) as MusicTrackId[],
)

export interface MusicTrackList {
  /** Track order, including upstream's intentional duplicate entries. */
  readonly tracks: readonly MusicTrackId[]
  /** `Random.Float() < chance` per entry; duplicates weight the roll. */
  readonly chances: readonly number[]
  readonly shuffle: boolean
}

export type MusicRegion = 'sewers' | 'prison' | 'caves' | 'city' | 'halls'

/**
 * `XLevel.TRACK_LIST` / `TRACK_CHANCES` (pinned `.java` lines in the region
 * source strings below). The duplicated entries are part of the upstream list
 * and weight the random queue roll; do not deduplicate them.
 */
const REGION_TRACK_LISTS: Readonly<Record<MusicRegion, MusicTrackList>> = Object.freeze({
  sewers: Object.freeze({
    tracks: Object.freeze(['sewers_1', 'sewers_2', 'sewers_2', 'sewers_1', 'sewers_3', 'sewers_3'] as MusicTrackId[]),
    chances: Object.freeze([1, 1, 0.5, 0.25, 1, 0.5]),
    shuffle: false,
  }),
  prison: Object.freeze({
    tracks: Object.freeze(['prison_1', 'prison_2', 'prison_2', 'prison_1', 'prison_3', 'prison_3'] as MusicTrackId[]),
    chances: Object.freeze([1, 1, 0.5, 0.25, 1, 0.5]),
    shuffle: false,
  }),
  caves: Object.freeze({
    tracks: Object.freeze(['caves_1', 'caves_2', 'caves_2', 'caves_1', 'caves_3', 'caves_3'] as MusicTrackId[]),
    chances: Object.freeze([1, 1, 0.5, 0.25, 1, 0.5]),
    shuffle: false,
  }),
  city: Object.freeze({
    tracks: Object.freeze(['city_1', 'city_2', 'city_2', 'city_1', 'city_3', 'city_3'] as MusicTrackId[]),
    chances: Object.freeze([1, 1, 0.5, 0.25, 1, 0.5]),
    shuffle: false,
  }),
  halls: Object.freeze({
    tracks: Object.freeze(['halls_1', 'halls_2', 'halls_2', 'halls_1', 'halls_3', 'halls_3'] as MusicTrackId[]),
    chances: Object.freeze([1, 1, 0.5, 0.25, 1, 0.5]),
    shuffle: false,
  }),
})

const REGION_TENSE_TRACKS: Readonly<Record<MusicRegion, MusicTrackId>> = Object.freeze({
  sewers: 'sewers_tense',
  prison: 'prison_tense',
  caves: 'caves_tense',
  city: 'city_tense',
  halls: 'halls_tense',
})

const REGION_LEVEL_SOURCE: Readonly<Record<MusicRegion, string>> = Object.freeze({
  sewers: 'SewerLevel.java:75-85',
  prison: 'PrisonLevel.java:73-81',
  caves: 'CavesLevel.java:80-87',
  city: 'CityLevel.java:83-90',
  halls: 'HallsLevel.java:78-85',
})

const TITLE_TRACK_LIST: MusicTrackList = Object.freeze({
  tracks: Object.freeze(['theme_1', 'theme_2'] as MusicTrackId[]),
  chances: Object.freeze([1, 1]),
  shuffle: false,
})

/** `AmuletScene.btnExit` / `SurfaceScene` play the title list shifted by one. */
const ENDING_TRACK_LIST: MusicTrackList = Object.freeze({
  tracks: Object.freeze(['theme_2', 'theme_1'] as MusicTrackId[]),
  chances: Object.freeze([1, 1]),
  shuffle: false,
})

const TITLE_SOURCE = 'TitleScene.java:89; WelcomeScene.java:89; JournalScene.java:73; RankingsScene.java:68'
const ENDING_SOURCE = 'AmuletScene.java:102 (btnExit); SurfaceScene.java:90'

/**
 * Screens the Web app can show. `HeroSelectScene` and `StartScene` have no
 * `Music.INSTANCE` call in the pinned revision, so they inherit the title
 * theme exactly like upstream.
 */
export type MusicScreen = 'title' | 'hero' | 'start' | 'journal' | 'rankings' | 'game'

export type MusicBossType = 'mob:goo' | 'mob:tengu' | 'mob:dm300' | 'mob:dwarf-king' | 'mob:yog'

const MUSIC_BOSS_TYPES: readonly MusicBossType[] = Object.freeze([
  'mob:goo',
  'mob:tengu',
  'mob:dm300',
  'mob:dwarf-king',
  'mob:yog',
])

export function isMusicBossType(typeId: string): typeId is MusicBossType {
  return (MUSIC_BOSS_TYPES as readonly string[]).includes(typeId)
}

/**
 * The subset of `MobState` that the existing boss health bar already projects.
 * `phase` is the per-boss phase field (`tenguPhase`, `dm300Phase`,
 * `dwarfPhase`, `yogPhase`) and `supercharged` is `dm300Supercharged`.
 */
export interface MusicBossView {
  readonly typeId: MusicBossType
  readonly hp: number
  readonly ht: number
  readonly phase?: number
  readonly supercharged?: boolean
}

/**
 * `BossHealthBar.bleed` is a presentation flag set by each boss's phase code.
 * The Web state does not persist that flag, so it is projected from the same
 * phase fields that already drive the boss bar:
 * - DM-300: `loseSupercharge()` runs once all pylons are destroyed.
 * - Dwarf King: `phase == 3` (`DwarfKing.java:150`).
 * - Yog-Dzewa: final phase. The engine stops at `yogPhase == 3` and only emits
 *   the `yog-phase-5` event, so phase 3 is the closest persisted equivalent.
 *   This starts the finale a little earlier than upstream's last-fist death.
 */
export function bossMusicBleeding(boss: MusicBossView): boolean {
  const phase = boss.phase ?? 0
  switch (boss.typeId) {
    case 'mob:dm300':
      return phase >= 1 && boss.supercharged !== true
    case 'mob:dwarf-king':
      return phase >= 3
    case 'mob:yog':
      return phase >= 3
    default:
      return false
  }
}

/**
 * Presentation-only view of the app. The integrator fills it from state that
 * the UI already renders; it is not a gameplay model and the selector never
 * mutates it.
 */
export interface MusicSceneView {
  readonly screen: MusicScreen
  readonly depth?: number | null
  readonly levelTypeId?: string | null
  /** `MapState.tileset`: ordinary floors share `level:sewer`, so this is the region truth. */
  readonly levelTileset?: 'sewer' | 'prison' | 'caves' | 'city' | 'halls' | null
  /** `MapState.locked`; only Goo currently seals the arena in the Web port. */
  readonly floorLocked?: boolean
  readonly boss?: MusicBossView | null
  readonly amuletObtained?: boolean
  /**
   * `Ghost.Quest.active()`: spawned && given && !processed && depth matches.
   * Read from the persisted `quest:sad-ghost` mob component when available.
   */
  readonly ghostQuestActive?: boolean
  readonly ended?: 'hero-dead' | 'slice-complete' | 'victory' | null
  readonly ascended?: boolean
}

export interface MusicProgram {
  readonly kind: 'track' | 'tracks'
  readonly tracks: readonly MusicTrackId[]
  readonly chances: readonly number[]
  readonly shuffle: boolean
  /** Only single-track programs loop (`Music.play(asset, looping)`). */
  readonly looping: boolean
  /** Seconds to fade the previous track out before this program starts. */
  readonly fadeOutSeconds: number
  /** Pinned upstream file:line that selected this program. */
  readonly source: string
}

export type MusicSelection =
  | { readonly kind: 'program'; readonly program: MusicProgram }
  | {
      readonly kind: 'silence'
      /** Pinned upstream call that ends the music. */
      readonly source: string
      readonly why: string
      readonly fadeOutSeconds: number
    }

function loopingTrack(track: MusicTrackId, source: string, fadeOutSeconds = 0): MusicProgram {
  return Object.freeze({
    kind: 'track',
    tracks: Object.freeze([track]),
    chances: Object.freeze([1]),
    shuffle: false,
    looping: true,
    fadeOutSeconds,
    source,
  })
}

function trackList(list: MusicTrackList, source: string, fadeOutSeconds = 0): MusicProgram {
  return Object.freeze({
    kind: 'tracks',
    tracks: list.tracks,
    chances: list.chances,
    shuffle: list.shuffle,
    looping: false,
    fadeOutSeconds,
    source,
  })
}

function chosen(program: MusicProgram): MusicSelection {
  return { kind: 'program', program }
}

function silence(source: string, why: string, fadeOutSeconds = 0): MusicSelection {
  return { kind: 'silence', source, why, fadeOutSeconds }
}

/** Depth -> region for the generated main branch (depths 1-26). */
export function musicRegionForDepth(depth: number): MusicRegion | null {
  if (!Number.isInteger(depth)) return null
  if (depth >= 1 && depth <= 5) return 'sewers'
  if (depth >= 6 && depth <= 10) return 'prison'
  if (depth >= 11 && depth <= 15) return 'caves'
  if (depth >= 16 && depth <= 20) return 'city'
  if (depth >= 21 && depth <= 25) return 'halls'
  return null
}

function bossOfType(view: MusicSceneView, typeId: MusicBossType): MusicBossView | null {
  return view.boss && view.boss.typeId === typeId ? view.boss : null
}

function regionMusic(
  view: MusicSceneView,
  region: MusicRegion,
  levelSource?: string,
  clearedBossFloor = false,
): MusicSelection {
  const depth = view.depth ?? 0
  // Boss level `playLevelMusic()` only checks lock/boss/exit state; unlike the
  // regular region classes they never substitute a tense track for the amulet
  // (HallsBossLevel even ends the music). A cleared boss arena therefore uses
  // the normal region list even while ascending.
  const amulet = !clearedBossFloor && view.amuletObtained === true
  if (region === 'sewers') {
    if (amulet) {
      // `SewerLevel.playLevelMusic`: amulet on depth 1 is the victory theme,
      // every other sewers floor uses the tense track.
      return depth === 1
        ? chosen(loopingTrack('theme_finale', 'SewerLevel.java:77-78'))
        : chosen(loopingTrack('sewers_tense', 'SewerLevel.java:76,80'))
    }
    if (!clearedBossFloor && view.ghostQuestActive === true) {
      return chosen(loopingTrack('sewers_tense', 'SewerLevel.java:76 (Ghost.Quest.active)'))
    }
    return chosen(trackList(REGION_TRACK_LISTS.sewers, levelSource ?? REGION_LEVEL_SOURCE.sewers))
  }
  if (amulet) {
    // PrisonLevel also checks Wandmaker.Quest.active(); that condition needs
    // room/buff/item state the UI does not project (see the research doc).
    return chosen(loopingTrack(
      REGION_TENSE_TRACKS[region],
      region === 'prison' ? 'PrisonLevel.java:76' : REGION_LEVEL_SOURCE[region],
    ))
  }
  return chosen(trackList(REGION_TRACK_LISTS[region], levelSource ?? REGION_LEVEL_SOURCE[region]))
}

function bossMusic(view: MusicSceneView, levelTypeId: string): MusicSelection | null {
  switch (levelTypeId) {
    case 'level:sewer-boss': {
      if (view.floorLocked === true) {
        return chosen(loopingTrack('sewers_boss', 'SewerBossLevel.java:62-65'))
      }
      if (bossOfType(view, 'mob:goo')) {
        return silence('SewerBossLevel.java:68-78', 'Goo alive; arena not sealed')
      }
      return regionMusic(view, 'sewers', 'SewerBossLevel.java:79', true)
    }
    case 'level:prison-boss': {
      // PrisonBossLevel has no `locked` field. Upstream plays PRISON_BOSS when
      // Tengu is triggered and the region list after WON; the port spawns Tengu
      // with the level, so a living Tengu is the fight signal.
      if (bossOfType(view, 'mob:tengu')) {
        return chosen(loopingTrack('prison_boss', 'PrisonBossLevel.java:93-100,463-467'))
      }
      return regionMusic(view, 'prison', 'PrisonBossLevel.java:97', true)
    }
    case 'level:caves-boss': {
      const boss = bossOfType(view, 'mob:dm300')
      if (boss) {
        return bossMusicBleeding(boss)
          ? chosen(loopingTrack('caves_boss_finale', 'CavesBossLevel.java:83-84; DM300.java:552-559', BOSS_FINALE_FADE_SECONDS))
          : chosen(loopingTrack('caves_boss', 'CavesBossLevel.java:85-86,342'))
      }
      return regionMusic(view, 'caves', 'CavesBossLevel.java:92', true)
    }
    case 'level:city-boss': {
      const boss = bossOfType(view, 'mob:dwarf-king')
      if (boss) {
        return bossMusicBleeding(boss)
          ? chosen(loopingTrack('city_boss_finale', 'CityBossLevel.java:93-94; DwarfKing.java:525-532', BOSS_FINALE_FADE_SECONDS))
          : chosen(loopingTrack('city_boss', 'CityBossLevel.java:95-96,362'))
      }
      return regionMusic(view, 'city', 'CityBossLevel.java:102', true)
    }
    case 'level:halls-boss': {
      const boss = bossOfType(view, 'mob:yog')
      if (boss) {
        return bossMusicBleeding(boss)
          ? chosen(loopingTrack('halls_boss_finale', 'HallsBossLevel.java:82-83; YogDzewa.java:366-373', BOSS_FINALE_FADE_SECONDS))
          : chosen(loopingTrack('halls_boss', 'HallsBossLevel.java:84-85,565'))
      }
      if (view.amuletObtained === true) {
        return silence('HallsBossLevel.java:88-89', 'Amulet obtained; exit music is ended')
      }
      // `HallsBossLevel.unseal()` fades the boss track out and plays the
      // finale theme after Yog-Dzewa dies.
      return chosen(loopingTrack('theme_finale', 'HallsBossLevel.java:314-317', BOSS_END_FADE_SECONDS))
    }
    default:
      return null
  }
}

/**
 * Pure scene/floor -> music program projection.
 *
 * This mirrors the pinned `playLevelMusic()` implementations:
 * - region track lists and chances from `Sewer/Prison/Caves/City/HallsLevel`;
 * - ghost-quest / amulet tense variants;
 * - boss tracks and boss finales from the level classes and boss phase code;
 * - `LastLevel` and the amulet ending;
 * - title/journal/rankings/Welcome theme, and the shifted ending theme.
 *
 * Known ports of upstream conditions that cannot be represented yet (the
 * Wandmaker tense check and the pre-fight boss-arena silent states) are
 * follow the pinned upstream source and fall back explicitly.
 */
export function selectMusic(view: MusicSceneView): MusicSelection {
  if (view.screen !== 'game') {
    // Hero select and the start/slot screen have no music call upstream and
    // simply inherit the title theme; the adapter's list-equality check keeps
    // the current track running instead of restarting it.
    return chosen(trackList(TITLE_TRACK_LIST, TITLE_SOURCE))
  }
  if (view.ended === 'victory') {
    return chosen(trackList(ENDING_TRACK_LIST, ENDING_SOURCE))
  }
  const depth = view.depth ?? 0
  if (!Number.isInteger(depth) || depth < 1 || depth > 26) {
    return silence('GameScene.java:232', 'No playable floor to select music for')
  }
  const typeId = view.levelTypeId ?? ''
  // Depth 26 is uniquely the generated LastLevel; accept the depth fallback so
  // an old save without a type id still gets the pinned ending music.
  if (typeId === 'level:last' || (typeId === '' && depth === 26)) {
    if (view.amuletObtained === true) {
      return silence('LastLevel.java:56-58', 'Amulet obtained; LastLevel ends the music')
    }
    return chosen(loopingTrack('theme_finale', 'LastLevel.java:59'))
  }
  const boss = bossMusic(view, typeId)
  if (boss) return boss
  if (typeId === 'level:mining') {
    // MiningLevel is a Blacksmith branch floor; it is not generated yet.
    return chosen(loopingTrack('caves_tense', 'MiningLevel.java:86-88'))
  }
  if (typeId === 'level:vault') {
    // VaultLevel is the City branch floor; it is not generated yet.
    return chosen(loopingTrack('city_tense', 'VaultLevel.java:126-128'))
  }
  // The engine keeps the historical `level:sewer` type id for every ordinary
  // floor and carries the real region in `tileset`; prefer it over the type id.
  const tilesetRegion = view.levelTileset === 'sewer' ? 'sewers' : view.levelTileset ?? null
  const region = tilesetRegion
    ?? (typeId === 'level:sewer' ? 'sewers'
      : typeId === 'level:prison' ? 'prison'
        : typeId === 'level:caves' ? 'caves'
          : typeId === 'level:city' ? 'city'
            : typeId === 'level:halls' ? 'halls'
              : musicRegionForDepth(depth))
  if (!region) {
    return silence('GameScene.java:232', `No region music for depth ${depth}`)
  }
  return regionMusic(view, region)
}

/**
 * `Music.playTracks` considers two lists equal when they are identical or
 * merely shifted (e.g. THEME_1/THEME_2 vs THEME_2/THEME_1), including chances.
 */
export function sameMusicList(a: MusicTrackList, b: MusicTrackList): boolean {
  const length = a.tracks.length
  if (length !== b.tracks.length || length !== a.chances.length || length !== b.chances.length) return false
  if (length === 0) return true
  for (let offset = 0; offset < length; offset++) {
    let same = true
    for (let index = 0; index < length; index++) {
      const shifted = (index + offset) % length
      if (a.tracks[shifted] !== b.tracks[index] || a.chances[shifted] !== b.chances[index]) {
        same = false
        break
      }
    }
    if (same) return true
  }
  return false
}

/** `Music.play`/`playTracks` early-return check, used to avoid restarts. */
export function musicProgramsEquivalent(a: MusicProgram, b: MusicProgram): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'track') {
    return a.looping === b.looping && a.tracks.length === 1 && b.tracks.length === 1 && a.tracks[0] === b.tracks[0]
  }
  return sameMusicList(
    { tracks: a.tracks, chances: a.chances, shuffle: a.shuffle },
    { tracks: b.tracks, chances: b.chances, shuffle: b.shuffle },
  )
}

/**
 * `Music.playTracks` queue roll: one draw per list entry, duplicates included,
 * queue order preserved. The caller supplies the presentation RNG; this never
 * touches the engine's random stream.
 */
export function rollMusicTrackQueue(program: MusicProgram, random: () => number): MusicTrackId[] {
  const queue: MusicTrackId[] = []
  for (let index = 0; index < program.tracks.length; index++) {
    const track = program.tracks[index]
    const chance = program.chances[index]
    if (track === undefined || chance === undefined) continue
    if (random() < chance) queue.push(track)
  }
  return queue
}

/** `Collections.shuffle(trackQueue)` replacement with the presentation RNG. */
export function shuffleMusicQueue(queue: readonly MusicTrackId[], random: () => number): MusicTrackId[] {
  const result = [...queue]
  for (let index = result.length - 1; index > 0; index--) {
    const pick = Math.min(index, Math.floor(random() * (index + 1)))
    const a = result[index]
    const b = result[pick]
    if (a === undefined || b === undefined) continue
    result[index] = b
    result[pick] = a
  }
  return result
}

/**
 * Consumes the next track that has not already been recorded as missing.
 * Missing tracks are skipped explicitly (the fallback is "next rolled track",
 * then silence) instead of retrying the same failed asset forever.
 */
export function takeNextPlayableMusicTrack(
  queue: MusicTrackId[],
  missing: ReadonlySet<MusicTrackId>,
): MusicTrackId | null {
  while (queue.length > 0) {
    const track = queue.shift()
    if (track && !missing.has(track)) return track
  }
  return null
}

/** Explicit presentation PRNG (mulberry32); never the gameplay RNG. */
export function createPresentationRandom(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** FNV-1a hash used to derive a per-run presentation seed from the run seed. */
export function hashMusicSeed(text: string): number {
  let hash = 2166136261 >>> 0
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  return hash >>> 0
}

export interface BrowserMusicOptions {
  /** Music directory. Defaults to `${BASE_URL}assets/music/`. */
  readonly assetBaseUrl?: string
  /** Initial 0..1 music channel volume. Default 1 (`SPDSettings.musicVol` 10). */
  readonly volume?: number
  /** Initial enabled flag. Default true (`SPDSettings.music`). */
  readonly enabled?: boolean
  /** Initial presentation RNG seed. Default 0x5eed. */
  readonly seed?: number
  /** Explicit presentation RNG; overrides `seed` when supplied. */
  readonly random?: () => number
}

export type BrowserMusicState = 'idle' | 'playing' | 'paused' | 'stopped' | 'unsupported' | 'destroyed'

export interface MusicLogEntry {
  /** AudioContext time when the entry was produced, or 0 before unlock. */
  readonly at: number
  readonly action: string
  readonly track?: MusicTrackId
  readonly source?: string
  readonly detail?: string
}

export interface BrowserMusicDiagnostics {
  readonly schema: typeof BROWSER_MUSIC_SCHEMA
  readonly version: typeof BROWSER_MUSIC_VERSION
  readonly state: BrowserMusicState
  readonly enabled: boolean
  readonly volume: number
  readonly currentTrack: MusicTrackId | null
  readonly program: string | null
  readonly programSource: string | null
  readonly queueLength: number
  readonly missingTracks: readonly MusicTrackId[]
  readonly played: number
  readonly switched: number
  readonly failed: number
  readonly lastError: string | null
  readonly log: readonly MusicLogEntry[]
}

interface MusicVoice {
  readonly track: MusicTrackId
  readonly source: AudioBufferSourceNode
  readonly gain: GainNode
  readonly buffer: AudioBuffer
  readonly program: MusicProgram
  readonly startedAt: number
  readonly offset: number
  readonly loop: boolean
}

interface PausedMusic {
  readonly track: MusicTrackId
  readonly offset: number
  readonly program: MusicProgram
}

export interface SoundCue {
  readonly sound: SoundId
  readonly cause: SoundCause
  /** `Sample.play` volume argument; 1 unless upstream passes another value. */
  readonly volume: number
  /** `Sample.play` pitch argument (Web Audio `playbackRate`). */
  readonly pitch: number
  readonly upstream: string
}

function cue(sound: SoundId, cause: SoundCause, volume: number, pitch: number): SoundCue {
  return Object.freeze({ sound, cause, volume, pitch, upstream: SOUND_ASSETS[sound].upstream })
}

function stringData(event: DomainEvent, key: string): string | null {
  const value = event.data[key]
  return typeof value === 'string' ? value : null
}

function numberData(event: DomainEvent, key: string): number | null {
  const value = event.data[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * Pure event -> sound mapping. Returns `null` for every event whose upstream
 * sound is not fully determined by the event payload.
 *
 * Mapped trigger points (all one cue per event, all with deterministic
 * volume/pitch, so the adapter needs no presentation RNG):
 *
 * 1. `log` + `data.action === 'level-up'` -> LEVELUP.
 *    Engine: engine.ts emits during Hero level-up. Upstream: Hero.earnExp
 *    plays LEVELUP once per gained level (Hero.java:2095).
 * 2. `item` + `data.action === 'identify'` -> READ.
 *    Engine: successful Scroll of Identify target selection (engine.ts).
 *    Upstream: InventoryScroll.itemSelector plays READ after the selection
 *    (InventoryScroll.java:133-134); ScrollOfIdentify never plays READ before
 *    the selection, so the engine's earlier `read-select` event stays silent.
 * 3. `item` + `data.action === 'upgrade'` -> READ.
 *    Engine: confirmed Scroll of Upgrade application. Upstream: the confirm
 *    button in WndUpgrade plays READ after upgrading (WndUpgrade.java:438-442).
 * 4. `attack` + `data.stage === 'windup'` -> CHARGEUP with the upstream pitch.
 *    Engine: Goo two-step wind-up (engine.ts `gooAttackDecision`). Upstream:
 *    GooSprite.pumpUp(warnDist) plays CHARGEUP when warnDist > 0 with pitch
 *    0.8 for warnDist == 1 and 1.0 otherwise (GooSprite.java:95-98).
 *
 * Nothing else is mapped on purpose; rejected mappings stay out until the
 * event contract carries the data they would need.
 */
export function mapDomainEventToSound(event: DomainEvent): SoundCue | null {
  switch (event.type) {
    case 'log':
      return stringData(event, 'action') === 'level-up'
        ? cue('levelup', 'hero-level-up', 1, 1)
        : null
    case 'item': {
      const action = stringData(event, 'action')
      if (action === 'read') return cue('read', 'scroll-read', 1, 1)
      if (action === 'drink') return cue('drink', 'potion-drink', 1, 1)
      if (action === 'eat' || action === 'horn-eat') return cue('eat', 'food-eat', 1, 1)
      if (action === 'dew-collect') return cue('dewdrop', 'dewdrop-collect', 1, 1)
      if (action === 'upgrade') return cue('read', 'scroll-upgrade', 1, 1)
      return null
    }
    case 'attack': {
      if (event.data.wand === true) return cue('zap', 'wand-zap', 1, 1)
      if (stringData(event, 'stage') !== 'windup') return null
      const pumpedUp = numberData(event, 'pumpedUp')
      // The engine only emits pumpedUp 1 or 2. Do not invent a pitch for an
      // unknown value.
      if (pumpedUp !== 1 && pumpedUp !== 2) return null
      return cue('chargeup', 'goo-pump-up', 1, pumpedUp === 1 ? 0.8 : 1)
    }
    case 'terrain': {
      const action = stringData(event, 'action')
      if (action === 'zap') return cue('zap', 'wand-zap', 1, 1)
      if (action === 'skeleton-key-wall') return cue('teleport', 'skeleton-key-teleport', 1, 1)
      if (action?.startsWith('skeleton-key-')) return cue('unlock', 'skeleton-key-unlock', 1, 1)
      return null
    }
    default:
      return null
  }
}

export type BrowserAudioState =
  | 'idle'
  | 'unlocking'
  | 'running'
  | 'suspended'
  | 'unsupported'
  | 'destroyed'

export interface BrowserAudioOptions {
  /** Sounds directory. Defaults to `${BASE_URL}assets/sounds/`. */
  readonly assetBaseUrl?: string
  /** Initial 0..1 channel volume. Default 1. */
  readonly volume?: number
  /** Initial mute flag. Default false; persistence belongs to the caller. */
  readonly muted?: boolean
  /** Maximum concurrently playing voices. Default `DEFAULT_MAX_VOICES`. */
  readonly maxVoices?: number
  /** Preload the three mapped sounds after a successful unlock. Default true. */
  readonly preloadOnUnlock?: boolean
  /** Optional music channel configuration. Independent of the SFX channel. */
  readonly music?: BrowserMusicOptions
}

export type AudioUnlockResult =
  | {
      readonly ok: true
      readonly state: 'running'
      readonly failedSounds: readonly SoundId[]
    }
  | {
      readonly ok: false
      readonly reason: 'unsupported' | 'destroyed' | 'suspended' | 'context-failed'
      readonly detail: string
    }

export interface AudioDispatchReport {
  /** Cues that actually started a voice. */
  readonly played: number
  /** Events whose id had already been processed. */
  readonly duplicates: number
  /** Events with no explicit mapping. */
  readonly unmapped: number
  /** Mapped cues skipped because audio was not running (includes pre-gesture). */
  readonly dropped: number
  /** Mapped cues that failed to load/start. */
  readonly failed: number
}

export interface BrowserAudioDiagnostics {
  readonly schema: typeof BROWSER_AUDIO_SCHEMA
  readonly version: typeof BROWSER_AUDIO_VERSION
  readonly state: BrowserAudioState
  readonly contextState: AudioContextState | null
  readonly muted: boolean
  readonly volume: number
  readonly played: number
  readonly duplicates: number
  readonly unmapped: number
  readonly dropped: number
  readonly failed: number
  readonly failedSounds: readonly SoundId[]
  readonly activeVoices: number
  readonly lastError: string | null
}

interface Voice {
  readonly source: AudioBufferSourceNode
  readonly gain: GainNode
}

type AudioContextConstructor = new (options?: AudioContextOptions) => AudioContext

function resolveAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null
  const candidate = window as Window & { webkitAudioContext?: AudioContextConstructor }
  return window.AudioContext ?? candidate.webkitAudioContext ?? null
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 1
  if (value < 0) return 0
  if (value > 1) return 1
  return value
}

function normalizeDirectory(value: string): string {
  return value.endsWith('/') ? value : `${value}/`
}

function documentBaseUri(): string {
  return typeof document !== 'undefined' ? document.baseURI : 'http://localhost/'
}

function defaultSoundsDirectory(): string {
  const env = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env
  const basePath = env?.BASE_URL ?? './'
  return new URL(`${normalizeDirectory(basePath)}${DEFAULT_SOUNDS_DIRECTORY}`, documentBaseUri()).toString()
}

function defaultMusicDirectory(): string {
  const env = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env
  const basePath = env?.BASE_URL ?? './'
  return new URL(`${normalizeDirectory(basePath)}${DEFAULT_MUSIC_DIRECTORY}`, documentBaseUri()).toString()
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** `event:<n>` ids are monotonic per engine run; other ids fall back to a set. */
function eventOrdinal(id: string): number | null {
  const match = /^event:(\d+)$/.exec(id)
  if (!match) return null
  const value = Number(match[1])
  return Number.isSafeInteger(value) ? value : null
}

/**
 * Presentation-only Web Audio adapter.
 *
 * Lifecycle contract for integrators:
 * 1. `new BrowserAudioAdapter()` / `createBrowserAudioAdapter()` during UI setup.
 * 2. Call `unlock()` directly inside a real user gesture handler
 *    (pointerdown/keydown/submit), once. It creates and resumes the audio
 *    context synchronously before any await, then preloads mapped buffers.
 * 3. Call `handleEvents(session.events)` after a dispatch/acknowledge drain.
 *    Only new event ids produce sound; the full history can be passed safely.
 * 4. Call `reset()` when `GameSession.attach()` switches engine/save, so ids
 *    from a different run cannot suppress new ones.
 * 5. Call `suspend()`/`resume()` on tab visibility if desired.
 * 6. Call `destroy()` before dropping the page/session.
 *
 * If events arrive before `unlock()` succeeds they are dropped, not queued:
 * unlocking must not replay sounds for actions the player already completed
 * while the page was silent.
 */
export class BrowserAudioAdapter {
  private readonly assetBaseUrl: string | undefined
  private readonly maxVoices: number
  private readonly preloadOnUnlock: boolean
  private stateValue: BrowserAudioState = 'idle'
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private readonly buffers = new Map<SoundId, AudioBuffer>()
  private readonly loading = new Map<SoundId, Promise<AudioBuffer | null>>()
  private readonly failedSounds = new Set<SoundId>()
  private readonly voices = new Set<Voice>()
  private readonly seenIds = new Set<string>()
  private lastEventSequence = -1
  private epoch = 0
  private volumeValue: number
  private mutedValue: boolean
  private playedTotal = 0
  private duplicateTotal = 0
  private unmappedTotal = 0
  private droppedTotal = 0
  private failedTotal = 0
  private lastError: string | null = null

  // Music channel. Selections are stored even before unlock so the first
  // accepted gesture can start the track the current scene asked for.
  private readonly musicAssetBaseUrl: string | undefined
  private musicEnabledValue: boolean
  private musicVolumeValue: number
  private musicRandomValue: () => number
  private musicMaster: GainNode | null = null
  private readonly musicBuffers = new Map<MusicTrackId, AudioBuffer>()
  private readonly musicLoading = new Map<MusicTrackId, Promise<AudioBuffer | null>>()
  private readonly musicMissing = new Set<MusicTrackId>()
  private musicCurrent: MusicVoice | null = null
  private musicPaused: PausedMusic | null = null
  private musicSelection: MusicSelection | null = null
  private musicProgram: MusicProgram | null = null
  private musicQueue: MusicTrackId[] = []
  private musicStateValue: BrowserMusicState = 'idle'
  /** A program is waiting for its first buffer (prevents restart churn). */
  private musicPendingStart = false
  private musicEpoch = 0
  private musicFadeTimer: ReturnType<typeof setTimeout> | null = null
  private musicPlayedTotal = 0
  private musicSwitchedTotal = 0
  private musicFailedTotal = 0
  private musicLastError: string | null = null
  private readonly musicLog: MusicLogEntry[] = []

  constructor(options: BrowserAudioOptions = {}) {
    this.assetBaseUrl = options.assetBaseUrl
    this.maxVoices = Number.isSafeInteger(options.maxVoices) && (options.maxVoices ?? 0) > 0
      ? options.maxVoices!
      : DEFAULT_MAX_VOICES
    this.preloadOnUnlock = options.preloadOnUnlock !== false
    this.volumeValue = options.volume === undefined ? 1 : clamp01(options.volume)
    this.mutedValue = options.muted === true
    const music = options.music
    this.musicAssetBaseUrl = music?.assetBaseUrl
    this.musicEnabledValue = music?.enabled !== false
    this.musicVolumeValue = music?.volume === undefined ? 1 : clamp01(music.volume)
    this.musicRandomValue = music?.random ?? createPresentationRandom(music?.seed ?? 0x5eed)
  }

  get state(): BrowserAudioState {
    return this.stateValue
  }

  get muted(): boolean {
    return this.mutedValue
  }

  get volume(): number {
    return this.volumeValue
  }

  /**
   * Must be called from a user gesture. Safe to call repeatedly; an existing
   * suspended context is resumed instead of replaced.
   */
  async unlock(): Promise<AudioUnlockResult> {
    if (this.stateValue === 'destroyed') {
      return { ok: false, reason: 'destroyed', detail: 'Adapter was destroyed' }
    }

    if (this.context) {
      const resumed = await this.resumeContext()
      if (!resumed || this.stateValue !== 'running') {
        return {
          ok: false,
          reason: 'suspended',
          detail: `AudioContext is ${this.context.state}`,
        }
      }
      const failedSounds = this.preloadOnUnlock ? await this.preload() : []
      this.onAudioReady()
      return { ok: true, state: 'running', failedSounds }
    }

    const Constructor = resolveAudioContextConstructor()
    if (!Constructor) {
      this.stateValue = 'unsupported'
      return {
        ok: false,
        reason: 'unsupported',
        detail: 'Web Audio API is unavailable in this browser',
      }
    }

    this.stateValue = 'unlocking'
    let created: AudioContext | null = null
    try {
      // Construction happens synchronously inside the gesture; no await has
      // run yet, which is what browser autoplay policies require.
      const context = new Constructor({ latencyHint: 'interactive' })
      created = context
      const master = context.createGain()
      master.gain.value = this.mutedValue ? 0 : this.volumeValue
      master.connect(context.destination)
      // Music has its own gain stage so the SFX mute/volume cannot silence it
      // and vice versa, matching Sample.globalVolume vs Music.volume.
      const musicMaster = context.createGain()
      musicMaster.gain.value = this.effectiveMusicGain()
      musicMaster.connect(context.destination)
      this.context = context
      this.master = master
      this.musicMaster = musicMaster
      await context.resume()
    } catch (error) {
      this.lastError = `AudioContext creation failed: ${errorMessage(error)}`
      this.stateValue = 'unsupported'
      this.context = null
      this.master = null
      if (created && created.state !== 'closed') {
        void created.close().catch(() => undefined)
      }
      return { ok: false, reason: 'context-failed', detail: this.lastError }
    }

    const context = this.context
    if (!context) {
      return { ok: false, reason: 'context-failed', detail: 'AudioContext disappeared' }
    }

    if (context.state !== 'running') {
      this.stateValue = 'suspended'
      return {
        ok: false,
        reason: 'suspended',
        detail: `AudioContext is ${context.state}; retry unlock from a user gesture`,
      }
    }

    this.stateValue = 'running'
    const failedSounds = this.preloadOnUnlock ? await this.preload() : []
    this.onAudioReady()
    return { ok: true, state: 'running', failedSounds }
  }

  /** Load all mapped sounds; returns the ids that failed. Never throws. */
  async preload(): Promise<readonly SoundId[]> {
    if (!this.context || this.stateValue === 'destroyed') return MAPPED_SOUND_IDS.slice()
    const results = await Promise.all(MAPPED_SOUND_IDS.map(sound => this.loadSound(sound)))
    return MAPPED_SOUND_IDS.filter((_, index) => results[index] === null)
  }

  /**
   * Processes a batch of domain events. Duplicate ids (for example the UI
   * re-feeding `session.events` every render) are ignored. Events seen while
   * not running are recorded as processed and are never replayed after unlock.
   */
  async handleEvents(events: readonly DomainEvent[]): Promise<AudioDispatchReport> {
    let played = 0
    let duplicates = 0
    let unmapped = 0
    let dropped = 0
    let failed = 0

    const pending: SoundCue[] = []
    for (const event of events) {
      if (this.isDuplicate(event.id)) {
        duplicates++
        continue
      }
      this.markSeen(event.id)

      if (this.stateValue === 'destroyed') {
        dropped++
        continue
      }

      const ready = this.stateValue === 'running' && this.context?.state === 'running'
      const mapped = mapDomainEventToSound(event)
      if (!mapped) {
        unmapped++
        continue
      }
      if (!ready) {
        dropped++
        continue
      }
      pending.push(mapped)
    }

    const epoch = this.epoch
    for (const mapped of pending) {
      if (this.epoch !== epoch) {
        // reset()/destroy() happened while earlier cues were loading. Do not
        // start sounds from the replaced session.
        dropped++
        continue
      }
      if (await this.playCue(mapped, epoch)) played++
      else if (this.epoch !== epoch) dropped++
      else failed++
    }

    this.playedTotal += played
    this.duplicateTotal += duplicates
    this.unmappedTotal += unmapped
    this.droppedTotal += dropped
    this.failedTotal += failed

    return { played, duplicates, unmapped, dropped, failed }
  }

  setMuted(muted: boolean): void {
    this.mutedValue = muted
    this.applyMasterGain()
  }

  /** Clamps to 0..1. Non-finite input is ignored. */
  setVolume(volume: number): void {
    if (!Number.isFinite(volume)) return
    this.volumeValue = clamp01(volume)
    this.applyMasterGain()
  }

  async suspend(): Promise<void> {
    if (!this.context || this.stateValue === 'destroyed' || this.stateValue === 'unsupported') return
    this.pauseMusic()
    try {
      await this.context.suspend()
      if (!this.isDestroyed()) this.stateValue = 'suspended'
    } catch (error) {
      this.lastError = `AudioContext suspend failed: ${errorMessage(error)}`
    }
  }

  async resume(): Promise<boolean> {
    if (!this.context || this.stateValue === 'destroyed' || this.stateValue === 'unsupported') return false
    const resumed = await this.resumeContext()
    if (resumed) {
      this.applyMusicGain()
      this.resumeMusic()
    }
    return resumed
  }

  /**
   * Clears event-id dedupe and stops any active voices. Call this whenever the
   * UI attaches a different GameSession/engine (new run, load, restart).
   * Decoded buffers are kept.
   */
  reset(): void {
    this.epoch++
    this.stopAllVoices()
    this.seenIds.clear()
    this.lastEventSequence = -1
    // A new GameSession replaces the scene; the integrator immediately feeds a
    // new `setMusicSelection`. Decoded music buffers are kept.
    this.musicEpoch++
    this.musicPendingStart = false
    this.stopMusicVoice()
    this.musicSelection = null
    this.musicProgram = null
    this.musicPaused = null
    this.musicQueue = []
    // Upstream `Music.reset()` disposes every cached player; do the same for
    // decoded music so a full run cannot retain every region's audio. Clearing
    // the missing set lets a transient network failure retry next session.
    this.musicBuffers.clear()
    this.musicMissing.clear()
    if (this.musicStateValue !== 'destroyed' && this.musicStateValue !== 'unsupported') {
      this.musicStateValue = 'idle'
    }
  }

  /** Idempotent teardown. No sounds can start afterwards. */
  destroy(): void {
    if (this.stateValue === 'destroyed') return
    this.stateValue = 'destroyed'
    this.epoch++
    this.stopAllVoices()
    this.buffers.clear()
    this.loading.clear()
    this.failedSounds.clear()
    this.seenIds.clear()
    this.lastEventSequence = -1
    this.musicEpoch++
    this.musicPendingStart = false
    this.stopMusicVoice()
    this.musicBuffers.clear()
    this.musicLoading.clear()
    this.musicMissing.clear()
    this.musicSelection = null
    this.musicProgram = null
    this.musicPaused = null
    this.musicQueue = []
    this.musicStateValue = 'destroyed'
    this.musicMaster = null
    const context = this.context
    this.context = null
    this.master = null
    if (context && context.state !== 'closed') {
      void context.close().catch((error: unknown) => {
        this.lastError = `AudioContext close failed: ${errorMessage(error)}`
      })
    }
  }

  diagnostics(): BrowserAudioDiagnostics {
    return {
      schema: BROWSER_AUDIO_SCHEMA,
      version: BROWSER_AUDIO_VERSION,
      state: this.stateValue,
      contextState: this.context?.state ?? null,
      muted: this.mutedValue,
      volume: this.volumeValue,
      played: this.playedTotal,
      duplicates: this.duplicateTotal,
      unmapped: this.unmappedTotal,
      dropped: this.droppedTotal,
      failed: this.failedTotal,
      failedSounds: [...this.failedSounds],
      activeVoices: this.voices.size,
      lastError: this.lastError,
    }
  }

  /* -------------------------------- music -------------------------------- */

  get musicState(): BrowserMusicState {
    return this.musicStateValue
  }

  get musicEnabled(): boolean {
    return this.musicEnabledValue
  }

  get musicVolume(): number {
    return this.musicVolumeValue
  }

  get currentMusicTrack(): MusicTrackId | null {
    return this.musicCurrent?.track ?? this.musicPaused?.track ?? null
  }

  /**
   * Feeds the pure scene/floor projection. Safe to call on every state
   * revision: identical programs (including upstream's shifted-list equality)
   * never restart; a different program switches with the directive's fade.
   *
   * Before a successful `unlock()` the latest selection is retained and starts
   * once a gesture allows audio. This is music-specific: dropping it would
   * make the title theme impossible before the first click.
   */
  setMusicSelection(selection: MusicSelection): void {
    this.musicSelection = selection
    if (!this.musicEnabledValue) return
    if (!this.isMusicReady()) return
    this.evaluateMusic()
  }

  /** Mirrors `Music.enable`: disabling stops; enabling replays the program. */
  setMusicEnabled(enabled: boolean): void {
    if (this.musicEnabledValue === enabled) return
    this.musicEnabledValue = enabled
    this.applyMusicGain()
    if (!enabled) {
      this.musicEpoch++
      this.musicPendingStart = false
      this.stopMusicVoice()
      this.musicPaused = null
      if (this.musicStateValue !== 'destroyed' && this.musicStateValue !== 'unsupported') {
        this.musicStateValue = 'stopped'
      }
      this.logMusic('disabled')
      return
    }
    this.logMusic('enabled')
    if (!this.isMusicReady() || !this.musicSelection || this.musicSelection.kind !== 'program') return
    this.startMusicProgram(this.musicSelection.program)
  }

  /** Clamps to 0..1. Non-finite input is ignored. */
  setMusicVolume(volume: number): void {
    if (!Number.isFinite(volume)) return
    this.musicVolumeValue = clamp01(volume)
    this.applyMusicGain()
  }

  /** Re-seeds the presentation track RNG; never touches gameplay randomness. */
  resetMusicRandom(seed: number): void {
    this.musicRandomValue = createPresentationRandom(seed)
  }

  /** Visibility pause: stops the decoded voice and remembers its position. */
  pauseMusic(): void {
    if (this.musicStateValue !== 'playing') return
    this.musicPendingStart = false
    const voice = this.musicCurrent
    const context = this.context
    if (!voice || !context) {
      this.musicStateValue = 'paused'
      return
    }
    const elapsed = context.currentTime - voice.startedAt + voice.offset
    const duration = voice.buffer.duration
    const offset = voice.loop && duration > 0
      ? elapsed % duration
      : Math.min(elapsed, Math.max(0, duration - 0.01))
    this.musicPaused = { track: voice.track, offset, program: voice.program }
    this.musicPendingStart = false
    this.stopMusicVoice()
    this.musicStateValue = 'paused'
    this.logMusic('pause', voice.track, voice.program.source)
  }

  /** Visibility resume: continues the paused track at its saved offset. */
  resumeMusic(): void {
    if (this.musicStateValue !== 'paused') return
    const context = this.context
    if (!context || this.stateValue === 'destroyed') return
    if (context.state !== 'running') {
      void this.resumeContext().then(resumed => {
        if (resumed) this.resumeMusic()
      })
      return
    }
    if (!this.musicEnabledValue) {
      this.musicStateValue = 'stopped'
      return
    }
    const paused = this.musicPaused
    const selection = this.musicSelection
    this.musicStateValue = 'playing'
    this.musicPaused = null
    if (!paused) {
      // Paused while the first buffer was still loading; start the program
      // again instead of waiting for a completion that was cancelled.
      if (selection && selection.kind === 'program') this.startMusicProgram(selection.program)
      else this.evaluateMusic()
      return
    }
    if (!selection || selection.kind !== 'program' || !musicProgramsEquivalent(selection.program, paused.program)) {
      // The scene changed while hidden; the new selection wins.
      this.evaluateMusic()
      return
    }
    const epoch = this.musicEpoch
    void (async (): Promise<void> => {
      const buffer = await this.loadMusicBuffer(paused.track)
      if (epoch !== this.musicEpoch || this.musicStateValue !== 'playing') return
      if (!buffer) {
        await this.advanceMusicQueue(paused.program, epoch)
        return
      }
      this.startMusicVoice(paused.track, buffer, paused.program, epoch, paused.offset)
    })()
  }

  /** `Music.stop()`: stops playback but keeps the program/selection. */
  stopMusic(): void {
    this.musicEpoch++
    this.musicPendingStart = false
    this.stopMusicVoice()
    this.musicPaused = null
    if (this.musicStateValue !== 'destroyed' && this.musicStateValue !== 'unsupported') {
      this.musicStateValue = 'stopped'
    }
  }

  /** `Music.end()`: stops and forgets the program/selection. */
  endMusic(): void {
    this.musicSelection = null
    this.musicProgram = null
    this.musicQueue = []
    this.stopMusic()
  }

  musicDiagnostics(): BrowserMusicDiagnostics {
    const program = this.musicProgram
    return {
      schema: BROWSER_MUSIC_SCHEMA,
      version: BROWSER_MUSIC_VERSION,
      state: this.musicStateValue,
      enabled: this.musicEnabledValue,
      volume: this.musicVolumeValue,
      currentTrack: this.currentMusicTrack,
      program: program ? `${program.kind}:${program.tracks.join('>')}` : null,
      programSource: program?.source ?? null,
      queueLength: this.musicQueue.length,
      missingTracks: MUSIC_TRACK_IDS.filter(track => this.musicMissing.has(track)),
      played: this.musicPlayedTotal,
      switched: this.musicSwitchedTotal,
      failed: this.musicFailedTotal,
      lastError: this.musicLastError,
      log: [...this.musicLog],
    }
  }

  private effectiveMusicGain(): number {
    return this.musicEnabledValue ? this.musicVolumeValue : 0
  }

  private applyMusicGain(): void {
    if (!this.musicMaster) return
    this.musicMaster.gain.value = this.effectiveMusicGain()
  }

  private isMusicReady(): boolean {
    return this.stateValue === 'running' && !!this.musicMaster && this.context?.state === 'running'
  }

  private onAudioReady(): void {
    this.applyMusicGain()
    if (this.musicStateValue === 'paused') return
    if (!this.musicEnabledValue || !this.musicSelection) return
    this.evaluateMusic()
  }

  private evaluateMusic(): void {
    const selection = this.musicSelection
    if (!selection || !this.musicEnabledValue || !this.isMusicReady()) return
    if (this.musicStateValue === 'paused') return
    if (selection.kind === 'silence') {
      if (!this.musicCurrent && !this.musicProgram && !this.musicPaused) return
      this.musicProgram = null
      this.musicQueue = []
      this.musicPaused = null
      this.stopMusicWithFade(selection.fadeOutSeconds)
      return
    }
    const program = selection.program
    if (this.musicProgram && musicProgramsEquivalent(this.musicProgram, program)) {
      // Upstream keeps the current player for the same/shifted list.
      this.musicProgram = program
      if (this.musicCurrent || this.musicPaused || this.musicPendingStart || this.musicStateValue === 'stopped') return
      this.startMusicProgram(program)
      return
    }
    this.startMusicProgram(program)
  }

  private startMusicProgram(program: MusicProgram): void {
    const previous = this.musicCurrent
    const epoch = ++this.musicEpoch
    this.musicPaused = null
    this.musicStateValue = 'playing'
    this.musicProgram = program
    this.musicPendingStart = true
    this.musicSwitchedTotal++
    this.musicQueue = program.kind === 'track'
      ? (program.tracks[0] ? [program.tracks[0]] : [])
      : rollMusicTrackQueue(program, this.musicRandomValue)
    if (program.shuffle) this.musicQueue = shuffleMusicQueue(this.musicQueue, this.musicRandomValue)
    this.logMusic('play-program', undefined, program.source)
    this.retainMusicProgramBuffers(program)
    this.prefetchMusicProgram(program)
    const fade = Number.isFinite(program.fadeOutSeconds) ? Math.max(0, program.fadeOutSeconds) : 0
    if (fade > 0 && previous) {
      this.fadeOutCurrent(fade, () => {
        if (this.musicEpoch === epoch) void this.advanceMusicQueue(program, epoch)
      })
      return
    }
    this.stopMusicVoice()
    void this.advanceMusicQueue(program, epoch)
  }

  private async advanceMusicQueue(program: MusicProgram, epoch: number): Promise<void> {
    let rerolled = false
    for (;;) {
      if (this.musicEpoch !== epoch) return
      if (this.musicStateValue !== 'playing') return
      if (!this.context || this.stateValue === 'destroyed') return
      const track = this.nextMusicTrack()
      if (!track) {
        if (program.kind === 'tracks' && !rerolled) {
          rerolled = true
          const rolled = rollMusicTrackQueue(program, this.musicRandomValue)
          this.musicQueue = program.shuffle ? shuffleMusicQueue(rolled, this.musicRandomValue) : rolled
          continue
        }
        this.logMusic('no-playable-track', undefined, program.source)
        this.musicPendingStart = false
        this.stopMusicVoice()
        this.musicStateValue = 'stopped'
        return
      }
      const buffer = await this.loadMusicBuffer(track)
      if (this.musicEpoch !== epoch || this.musicStateValue !== 'playing') return
      if (!buffer) continue
      this.startMusicVoice(track, buffer, program, epoch, 0)
      return
    }
  }

  private nextMusicTrack(): MusicTrackId | null {
    return takeNextPlayableMusicTrack(this.musicQueue, this.musicMissing)
  }

  private startMusicVoice(track: MusicTrackId, buffer: AudioBuffer, program: MusicProgram, epoch: number, offset: number): void {
    const context = this.context
    if (!context || !this.musicMaster || this.musicStateValue === 'destroyed') return
    this.stopMusicVoice()
    const source = context.createBufferSource()
    source.buffer = buffer
    const loop = program.kind === 'track' && program.looping
    source.loop = loop
    const gain = context.createGain()
    const duration = buffer.duration
    const startOffset = duration > 0 ? Math.min(Math.max(0, offset), Math.max(0, duration - 0.01)) : 0
    const now = context.currentTime
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(1, now + MUSIC_DECLICK_SECONDS)
    source.connect(gain)
    gain.connect(this.musicMaster)
    const voice: MusicVoice = {
      track,
      source,
      gain,
      buffer,
      program,
      startedAt: now,
      offset: startOffset,
      loop,
    }
    this.musicCurrent = voice
    this.musicPendingStart = false
    this.musicPlayedTotal++
    this.logMusic('play', track, program.source)
    source.onended = () => {
      if (this.musicCurrent !== voice) return
      this.musicCurrent = null
      source.disconnect()
      gain.disconnect()
      if (this.musicEpoch !== epoch || this.musicStateValue !== 'playing' || voice.loop) return
      // `Music.trackLooper`: do not advance while a fade is running.
      if (this.musicFadeTimer !== null) return
      void this.advanceMusicQueue(program, epoch)
    }
    try {
      source.start(0, startOffset)
    } catch (error) {
      this.musicCurrent = null
      source.disconnect()
      gain.disconnect()
      this.musicLastError = `Failed to start music ${track}: ${errorMessage(error)}`
      this.logMusic('start-failed', track, program.source, this.musicLastError)
      this.musicPendingStart = false
      this.musicStateValue = 'stopped'
    }
  }

  private stopMusicVoice(): void {
    if (this.musicFadeTimer !== null) {
      clearTimeout(this.musicFadeTimer)
      this.musicFadeTimer = null
    }
    const voice = this.musicCurrent
    this.musicCurrent = null
    if (!voice) return
    voice.source.onended = null
    try {
      voice.source.stop()
    } catch {
      // Already stopped/ended; disconnect still applies.
    }
    voice.source.disconnect()
    voice.gain.disconnect()
  }

  private fadeOutCurrent(seconds: number, done: () => void): void {
    const voice = this.musicCurrent
    const context = this.context
    if (!voice || !context || seconds <= 0) {
      done()
      return
    }
    if (this.musicFadeTimer !== null) clearTimeout(this.musicFadeTimer)
    const now = context.currentTime
    try {
      voice.gain.gain.cancelScheduledValues(now)
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now)
      voice.gain.gain.linearRampToValueAtTime(0, now + seconds)
    } catch (error) {
      this.musicLastError = `Music fade failed: ${errorMessage(error)}`
    }
    this.musicFadeTimer = setTimeout(() => {
      this.musicFadeTimer = null
      if (this.musicCurrent === voice) this.stopMusicVoice()
      done()
    }, Math.max(0, seconds) * 1000)
  }

  private stopMusicWithFade(seconds: number): void {
    const epoch = ++this.musicEpoch
    this.musicPendingStart = false
    const fade = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
    this.musicQueue = []
    this.musicPaused = null
    this.logMusic('silence')
    if (!this.musicCurrent || fade <= 0) {
      this.musicPendingStart = false
      this.stopMusicVoice()
      this.musicStateValue = 'stopped'
      return
    }
    this.fadeOutCurrent(fade, () => {
      if (this.musicEpoch !== epoch) return
      this.musicStateValue = 'stopped'
    })
  }

  /** Bounds decoded audio to the active list, like `Music.reset()`'s dispose. */
  private retainMusicProgramBuffers(program: MusicProgram): void {
    const keep = new Set<MusicTrackId>(program.tracks)
    for (const track of [...this.musicBuffers.keys()]) {
      if (!keep.has(track) && this.musicCurrent?.track !== track) this.musicBuffers.delete(track)
    }
  }

  private prefetchMusicProgram(program: MusicProgram): void {
    if (!this.context) return
    for (const track of new Set(program.tracks)) {
      if (!this.musicMissing.has(track)) void this.loadMusicBuffer(track)
    }
  }

  private musicDirectory(): string {
    if (!this.musicAssetBaseUrl) return defaultMusicDirectory()
    return new URL(normalizeDirectory(this.musicAssetBaseUrl), documentBaseUri()).toString()
  }

  private musicUrlFor(track: MusicTrackId): string {
    return new URL(MUSIC_ASSETS[track].file, this.musicDirectory()).toString()
  }

  private loadMusicBuffer(track: MusicTrackId): Promise<AudioBuffer | null> {
    const cached = this.musicBuffers.get(track)
    if (cached) return Promise.resolve(cached)
    const pending = this.musicLoading.get(track)
    if (pending) return pending
    const context = this.context
    if (!context || this.stateValue === 'destroyed') return Promise.resolve(null)

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(this.musicUrlFor(track))
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${response.url}`)
        const encoded = await response.arrayBuffer()
        const decoded = await context.decodeAudioData(encoded)
        if (this.context === context && !this.isDestroyed()) {
          this.musicBuffers.set(track, decoded)
          this.musicMissing.delete(track)
          return decoded
        }
        return null
      } catch (error) {
        if (!this.musicMissing.has(track)) this.musicFailedTotal++
        this.musicMissing.add(track)
        this.musicLastError = `Failed to load music ${track}: ${errorMessage(error)}`
        this.logMusic('missing-track', track, undefined, this.musicLastError)
        return null
      } finally {
        this.musicLoading.delete(track)
      }
    })()

    this.musicLoading.set(track, promise)
    return promise
  }

  private logMusic(action: string, track?: MusicTrackId, source?: string, detail?: string): void {
    this.musicLog.push({
      at: this.context?.currentTime ?? 0,
      action,
      ...(track ? { track } : {}),
      ...(source ? { source } : {}),
      ...(detail ? { detail } : {}),
    })
    if (this.musicLog.length > 64) this.musicLog.shift()
  }

  private isDestroyed(): boolean {
    return this.stateValue === 'destroyed'
  }

  private isContextActive(context: AudioContext): boolean {
    return context.state === 'running'
  }

  private isContextRunning(context: AudioContext): boolean {
    return this.stateValue === 'running' && this.isContextActive(context)
  }

  private isDuplicate(id: string): boolean {
    const ordinal = eventOrdinal(id)
    if (ordinal !== null) return ordinal <= this.lastEventSequence
    return this.seenIds.has(id)
  }

  private markSeen(id: string): void {
    const ordinal = eventOrdinal(id)
    if (ordinal !== null) {
      if (ordinal > this.lastEventSequence) this.lastEventSequence = ordinal
      return
    }
    // Non-engine ids are not expected in production, but keep dedupe strict
    // with a bounded set so foreign id formats cannot grow without limit.
    if (this.seenIds.size >= 512) this.seenIds.clear()
    this.seenIds.add(id)
  }

  private async resumeContext(): Promise<boolean> {
    const context = this.context
    if (!context || this.stateValue === 'destroyed') return false
    if (this.isContextActive(context)) {
      this.stateValue = 'running'
      return true
    }
    try {
      await context.resume()
    } catch (error) {
      this.lastError = `AudioContext resume failed: ${errorMessage(error)}`
      return false
    }
    if (this.isContextActive(context)) {
      if (!this.isDestroyed()) this.stateValue = 'running'
      return true
    }
    return false
  }

  private applyMasterGain(): void {
    if (!this.master) return
    this.master.gain.value = this.mutedValue ? 0 : this.volumeValue
  }

  private soundsDirectory(): string {
    if (!this.assetBaseUrl) return defaultSoundsDirectory()
    return new URL(normalizeDirectory(this.assetBaseUrl), documentBaseUri()).toString()
  }

  private urlFor(sound: SoundId): string {
    return new URL(SOUND_ASSETS[sound].file, this.soundsDirectory()).toString()
  }

  private loadSound(sound: SoundId): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(sound)
    if (cached) return Promise.resolve(cached)
    const pending = this.loading.get(sound)
    if (pending) return pending
    const context = this.context
    if (!context || this.stateValue === 'destroyed') return Promise.resolve(null)

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(this.urlFor(sound))
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${response.url}`)
        const encoded = await response.arrayBuffer()
        const decoded = await context.decodeAudioData(encoded)
        if (this.context === context && !this.isDestroyed()) {
          this.buffers.set(sound, decoded)
          this.failedSounds.delete(sound)
          return decoded
        }
        return null
      } catch (error) {
        this.failedSounds.add(sound)
        this.lastError = `Failed to load ${sound}: ${errorMessage(error)}`
        return null
      } finally {
        this.loading.delete(sound)
      }
    })()

    this.loading.set(sound, promise)
    return promise
  }

  private async playCue(mapped: SoundCue, epoch: number): Promise<boolean> {
    const context = this.context
    if (!context || !this.master || !this.isContextRunning(context)) return false

    let buffer = this.buffers.get(mapped.sound)
    if (!buffer) {
      buffer = (await this.loadSound(mapped.sound)) ?? undefined
      if (!buffer) return false
      // The context/session may have been destroyed or replaced while loading.
      if (this.epoch !== epoch || this.context !== context || !this.isContextRunning(context)) return false
    }
    if (this.epoch !== epoch) return false

    if (this.voices.size >= this.maxVoices) {
      const oldest = this.voices.values().next().value
      if (oldest) this.stopVoice(oldest)
    }

    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = mapped.pitch
    const gain = context.createGain()
    gain.gain.value = clamp01(mapped.volume)
    source.connect(gain)
    gain.connect(this.master)
    const voice: Voice = { source, gain }
    source.onended = () => {
      this.voices.delete(voice)
      source.disconnect()
      gain.disconnect()
    }
    this.voices.add(voice)
    try {
      source.start()
      return true
    } catch (error) {
      this.voices.delete(voice)
      source.disconnect()
      gain.disconnect()
      this.lastError = `Failed to start ${mapped.sound}: ${errorMessage(error)}`
      return false
    }
  }

  private stopVoice(voice: Voice): void {
    this.voices.delete(voice)
    try {
      voice.source.stop()
    } catch {
      // Already stopped/ended; disconnect still applies.
    }
    voice.source.disconnect()
    voice.gain.disconnect()
  }

  private stopAllVoices(): void {
    for (const voice of [...this.voices]) this.stopVoice(voice)
  }
}

export function createBrowserAudioAdapter(options: BrowserAudioOptions = {}): BrowserAudioAdapter {
  return new BrowserAudioAdapter(options)
}
