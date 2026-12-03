/*
 * Read-only icon descriptors for the ported WndInfo / WndTitledMessage family.
 *
 * Sprite frame sizes come from the pinned upstream sprite classes:
 *   GhostSprite 14x15, WandmakerSprite 12x14, BlacksmithSprite 13x16,
 *   ImpSprite 12x14, ShopkeeperSprite 14x14, SheepSprite 16x15,
 *   RatKingSprite 16x16 (default, non-holiday), StatueSprite 12x15,
 *   SpawnerSprite 16x16.
 * Hero icons use interfaces/hero_icons.png at 16px (HeroIcon).
 */
import type { ArmorAbilityId, SubclassId } from '../../game/contracts'

export type WindowIconSpec =
  | { readonly kind: 'item'; readonly typeId: string; readonly identified?: boolean }
  | { readonly kind: 'talent'; readonly icon: number }
  | { readonly kind: 'buff'; readonly icon: number; readonly text?: string }
  | { readonly kind: 'subclass'; readonly subclass: SubclassId }
  | { readonly kind: 'ability'; readonly ability: ArmorAbilityId }
  | { readonly kind: 'npc'; readonly typeId: string }
  | {
    readonly kind: 'atlas'
    readonly url: string
    readonly sx: number
    readonly sy: number
    readonly sw: number
    readonly sh: number
    readonly sheetWidth: number
    readonly sheetHeight: number
  }

export interface NpcIconSpec {
  readonly url: string
  readonly sheetWidth: number
  readonly sheetHeight: number
  readonly frameWidth: number
  readonly frameHeight: number
  readonly frame: number
}

const SPRITES = (name: string): string => `${import.meta.env.BASE_URL}assets/sprites/${name}.png`

/** Upstream NPC sprites used by WndQuest/WndJournal NotesTab. */
export const NPC_ICONS: Readonly<Record<string, NpcIconSpec>> = Object.freeze({
  'mob:sad-ghost': Object.freeze({ url: SPRITES('ghost'), sheetWidth: 128, sheetHeight: 16, frameWidth: 14, frameHeight: 15, frame: 0 }),
  'mob:wandmaker': Object.freeze({ url: SPRITES('wandmaker'), sheetWidth: 64, sheetHeight: 16, frameWidth: 12, frameHeight: 14, frame: 0 }),
  'mob:blacksmith': Object.freeze({ url: SPRITES('blacksmith'), sheetWidth: 64, sheetHeight: 16, frameWidth: 13, frameHeight: 16, frame: 0 }),
  'mob:imp': Object.freeze({ url: SPRITES('imp'), sheetWidth: 64, sheetHeight: 16, frameWidth: 12, frameHeight: 14, frame: 0 }),
  'mob:imp-shopkeeper': Object.freeze({ url: SPRITES('imp'), sheetWidth: 64, sheetHeight: 16, frameWidth: 12, frameHeight: 14, frame: 0 }),
  'mob:shopkeeper': Object.freeze({ url: SPRITES('shopkeeper'), sheetWidth: 32, sheetHeight: 16, frameWidth: 14, frameHeight: 14, frame: 1 }),
  'mob:rat-king': Object.freeze({ url: SPRITES('ratking'), sheetWidth: 128, sheetHeight: 128, frameWidth: 16, frameHeight: 16, frame: 0 }),
  'mob:statue': Object.freeze({ url: SPRITES('statue'), sheetWidth: 256, sheetHeight: 64, frameWidth: 12, frameHeight: 15, frame: 0 }),
  'mob:armored-statue': Object.freeze({ url: SPRITES('statue'), sheetWidth: 256, sheetHeight: 64, frameWidth: 12, frameHeight: 15, frame: 0 }),
  'mob:demon-spawner': Object.freeze({ url: SPRITES('spawner'), sheetWidth: 256, sheetHeight: 16, frameWidth: 16, frameHeight: 16, frame: 0 }),
  'mob:sheep': Object.freeze({ url: SPRITES('sheep'), sheetWidth: 64, sheetHeight: 16, frameWidth: 16, frameHeight: 15, frame: 0 }),
})

export function npcIcon(typeId: string | null | undefined): NpcIconSpec | null {
  if (!typeId) return null
  return Object.hasOwn(NPC_ICONS, typeId) ? NPC_ICONS[typeId]! : null
}

export const HERO_ICON_URL = `${import.meta.env.BASE_URL}assets/interfaces/hero_icons.png`
/** Upstream HeroIcon subclass frames (HeroSubClass.icon()). */
export const SUBCLASS_ICON_INDEX: Readonly<Record<SubclassId, number>> = Object.freeze({
  berserker: 0,
  gladiator: 1,
  battlemage: 2,
  warlock: 3,
  assassin: 4,
  freerunner: 5,
  sniper: 6,
  warden: 7,
  champion: 8,
  monk: 9,
  priest: 10,
  paladin: 11,
})

/** Upstream HeroIcon armor-ability frames. */
export const ARMOR_ABILITY_ICON_INDEX: Readonly<Record<ArmorAbilityId, number>> = Object.freeze({
  'ratmogrify': 127,
  'heroic-leap': 16,
  shockwave: 17,
  endure: 18,
  'elemental-blast': 19,
  'wild-magic': 20,
  'warp-beacon': 21,
  'smoke-bomb': 22,
  'death-mark': 23,
  'shadow-clone': 24,
  'spectral-blades': 25,
  'natures-power': 26,
  'spirit-hawk': 27,
  challenge: 28,
  'elemental-strike': 29,
  feint: 30,
  'ascended-form': 31,
  trinity: 32,
  'power-of-many': 33,
})

/** interfaces/icons.png frames used by the ported windows. */
export const INTERFACE_ICON_FRAMES = Object.freeze({
  info: { sx: 16, sy: 32, sw: 14, sh: 14 },
  unchecked: { sx: 48, sy: 32, sw: 12, sh: 12 },
  checked: { sx: 64, sy: 32, sw: 12, sh: 12 },
  talent: { sx: 16, sy: 48, sw: 13, sh: 13 },
  magnify: { sx: 32, sy: 48, sw: 14, sh: 14 },
  snake: { sx: 48, sy: 48, sw: 9, sh: 13 },
  alchemy: { sx: 96, sy: 48, sw: 16, sh: 16 },
  backpackLrg: { sx: 0, sy: 48, sw: 16, sh: 16 },
  wellHealth: { sx: 128, sy: 64, sw: 16, sh: 16 },
  wellAwareness: { sx: 144, sy: 64, sw: 16, sh: 16 },
  sacrificeAltar: { sx: 160, sy: 64, sw: 16, sh: 16 },
  distantWell: { sx: 176, sy: 64, sw: 16, sh: 16 },
  stairs: { sx: 0, sy: 64, sw: 15, sh: 16 },
  grass: { sx: 240, sy: 48, sw: 16, sh: 16 },
  // `Icons.SCROLL_COLOR`, the TEXT `CustomRecord.icon()`.
  scrollColor: { sx: 160, sy: 32, sw: 15, sh: 14 },
  challenge: { sx: 144, sy: 32, sw: 15, sh: 12 },
  calendar: { sx: 176, sy: 16, sw: 12, sh: 12 },
  gold: { sx: 17, sy: 0, sw: 17, sh: 16 },
  exit: { sx: 0, sy: 16, sw: 15, sh: 11 },
  journal: { sx: 136, sy: 0, sw: 17, sh: 15 },
} as const)

export function interfaceIcon(name: keyof typeof INTERFACE_ICON_FRAMES): WindowIconSpec {
  const frame = INTERFACE_ICON_FRAMES[name]
  return {
    kind: 'atlas',
    url: `${import.meta.env.BASE_URL}assets/interfaces/icons.png`,
    sx: frame.sx,
    sy: frame.sy,
    sw: frame.sw,
    sh: frame.sh,
    sheetWidth: 256,
    sheetHeight: 128,
  }
}
