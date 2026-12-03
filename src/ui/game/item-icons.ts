/**
 * Item icon atlas projection (first batch).
 *
 * Upstream: Shattered Pixel Dungeon, (C) 2014-2026 Evan Debenham,
 * GPL-3.0-or-later. Modified TypeScript adaptation; see
 * the pinned upstream source.
 *
 * This is a pure lookup/geometry module. It performs no rendering, no I/O and
 * no gameplay decisions. Coordinates come from the pinned
 * sprites/ItemSpriteSheet.java and were checked against the shipped PNGs:
 *   public/assets/sprites/items.png       256x512, 16x16 cells
 *   public/assets/sprites/item_icons.png  128x64,   8x8 cells
 */

/** Site/base-relative URL of the main item atlas (upstream sprites/items.png). */
export const ITEMS_ATLAS_URL = `${import.meta.env.BASE_URL}assets/sprites/items.png`
/** Site/base-relative URL of the secondary identity-icon atlas (upstream sprites/item_icons.png). */
export const ITEM_ICONS_ATLAS_URL = `${import.meta.env.BASE_URL}assets/sprites/item_icons.png`
/** ItemSpriteSheet.CHEST = CONTAINERS+4: xy(1,3)=16,48, frame 16x14. */
export const CHEST_ICON: ItemIcon = { url: ITEMS_ATLAS_URL, sx: 80, sy: 48, sw: 16, sh: 14 }
/** ItemSpriteSheet.CRYSTAL_CHEST = CONTAINERS+6: (112,48), 16x14. */
export const CRYSTAL_CHEST_ICON: ItemIcon = { url: ITEMS_ATLAS_URL, sx: 112, sy: 48, sw: 16, sh: 14 }
/**
 * ItemSpriteSheet container frames assigned by `assignItemRect`:
 * BONES = CONTAINERS+0 (16,48) 14x11, REMAINS = +1 (32,48) 14x11,
 * TOMB = +2 (48,48) 14x15.
 */
export const BONES_ICON: ItemIcon = { url: ITEMS_ATLAS_URL, sx: 16, sy: 48, sw: 14, sh: 11 }
export const REMAINS_ICON: ItemIcon = { url: ITEMS_ATLAS_URL, sx: 32, sy: 48, sw: 14, sh: 11 }
export const TOMB_ICON: ItemIcon = { url: ITEMS_ATLAS_URL, sx: 48, sy: 48, sw: 14, sh: 15 }

export interface ItemIcon {
  readonly url: string
  readonly sx: number
  readonly sy: number
  readonly sw: number
  readonly sh: number
}

/**
 * Potion colour, scroll rune and ring gem labels live in the domain module so
 * the engine/headless adapters can name the same run-level appearance table
 * without importing UI code. Re-exported here for existing UI callers.
 */
export {
  POTION_COLORS,
  RING_GEMS,
  SCROLL_RUNES,
  type ItemAppearance,
  type PotionColor,
  type RingGem,
  type ScrollRune,
} from '../../game/item-appearance'
import type { ItemAppearance, PotionColor, RingGem, ScrollRune } from '../../game/item-appearance'

export interface ItemIconRequest {
  /**
   * Content type id when it is known to the caller. `null`/`undefined` means
   * the identity is redacted or unknown; never infer it from a string prefix.
   */
  readonly typeId: string | null | undefined
  /**
   * Whether the authoritative state says the identity is known. Defaults to
   * false. Potions and scrolls never show their identity icon unless this is
   * exactly true, so a forgotten flag cannot leak secret identity.
   */
  readonly identified?: boolean
  /**
   * Appearance for unidentified potions/scrolls. Ignored for identified
   * potions/scrolls and for fixed-sprite items.
   */
  readonly appearance?: ItemAppearance | null
}

function rect(url: string, sx: number, sy: number, sw: number, sh: number): ItemIcon {
  return Object.freeze({ url, sx, sy, sw, sh })
}

function lookup(table: Readonly<Record<string, ItemIcon>>, key: string): ItemIcon | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined
}

/**
 * Type ids whose upstream `Item.image` is fixed and whose sprite does not by
 * itself reveal a secret identity. `identified` does not change them (upstream
 * keeps the same `image`; identification only changes name/stats/curses).
 */
export const ITEM_SPRITES: Readonly<Record<string, ItemIcon>> = Object.freeze({
  // ItemSpriteSheet.WORN_SHORTSWORD = xy(1,7) = 96; frame 13x13
  'item:worn-shortsword': rect(ITEMS_ATLAS_URL, 0, 96, 13, 13),
  // ItemSpriteSheet.ARMOR_CLOTH = xy(1,12) = 176; frame 15x12
  'item:cloth-armor': rect(ITEMS_ATLAS_URL, 0, 176, 15, 12),
  'item:leather-armor': rect(ITEMS_ATLAS_URL, 16, 176, 14, 13),
  'item:mail-armor': rect(ITEMS_ATLAS_URL, 32, 176, 14, 12),
  'item:scale-armor': rect(ITEMS_ATLAS_URL, 48, 176, 14, 11),
  'item:cleric-armor': rect(ITEMS_ATLAS_URL, 160, 208, 13, 14),
  'item:duelist-armor': rect(ITEMS_ATLAS_URL, 144, 208, 12, 13),
  'item:huntress-armor': rect(ITEMS_ATLAS_URL, 128, 208, 13, 15),
  'item:rogue-armor': rect(ITEMS_ATLAS_URL, 112, 208, 14, 12),
  'item:mage-armor': rect(ITEMS_ATLAS_URL, 96, 208, 15, 15),
  'item:warrior-armor': rect(ITEMS_ATLAS_URL, 80, 208, 12, 12),
  'item:plate-armor': rect(ITEMS_ATLAS_URL, 64, 176, 12, 12),
  // Food.image = ItemSpriteSheet.RATION = xy(1,28)+5 = 437; frame 16x12
  'item:food': rect(ITEMS_ATLAS_URL, 80, 432, 16, 12),
  // ItemSpriteSheet.BERRY = FOOD+10 = 447; frame 9x11
  'item:berries': rect(ITEMS_ATLAS_URL, 160, 432, 9, 11),
  // ItemSpriteSheet.WATERSKIN = xy(1,31) = 480; frame 16x14
  'item:waterskin': rect(ITEMS_ATLAS_URL, 0, 480, 16, 14),
  // ItemSpriteSheet.BACKPACK = BAGS+1 = 481; frame 16x16 (`LostBackpack.image`)
  'item:lost-backpack': rect(ITEMS_ATLAS_URL, 16, 480, 16, 16),
  // VelvetPouch.image = ItemSpriteSheet.POUCH = xy(1,31)+2 = 482; frame 14x15
  'item:velvet-pouch': rect(ITEMS_ATLAS_URL, 32, 480, 14, 15),
  // ScrollHolder.image = ItemSpriteSheet.HOLDER = BAGS+3 = 483; frame 16x16
  'item:scroll-holder': rect(ITEMS_ATLAS_URL, 48, 480, 16, 16),
  // PotionBandolier.image = ItemSpriteSheet.BANDOLIER = BAGS+4 = 484; frame 15x16
  'item:potion-bandolier': rect(ITEMS_ATLAS_URL, 64, 480, 15, 16),
  // MagicalHolster.image = ItemSpriteSheet.HOLSTER = BAGS+5 = 485; frame 15x16
  'item:magical-holster': rect(ITEMS_ATLAS_URL, 80, 480, 15, 16),
  // ItemSpriteSheet.THROWING_STONE = xy(1,10)+3 = 147; frame 12x10
  'item:throwing-stone': rect(ITEMS_ATLAS_URL, 48, 144, 12, 10),
  // BrokenSeal.image = ItemSpriteSheet.SEAL = xy(1,4)+2 = 50; frame 13x13
  'item:broken-seal': rect(ITEMS_ATLAS_URL, 32, 48, 13, 13),
  'item:kings-crown': rect(ITEMS_ATLAS_URL, 192, 48, 13, 7),
  'item:metal-shard': rect(ITEMS_ATLAS_URL, 128, 464, 8, 10),
  'item:tengus-mask': rect(ITEMS_ATLAS_URL, 176, 48, 11, 9),
  // ItemSpriteSheet.WORN_KEY = xy(1,4)+10 = 58; frame 8x14
  'item:worn-key': rect(ITEMS_ATLAS_URL, 160, 48, 8, 14),
  'item:iron-key': rect(ITEMS_ATLAS_URL, 112, 48, 8, 14),
  // ItemSpriteSheet.STEAK = FOOD+1 / STEWED = FOOD+2 (xy(1,28)); frames 15x11
  'item:chargrilled-meat': rect(ITEMS_ATLAS_URL, 16, 432, 15, 11),
  'item:stewed-meat': rect(ITEMS_ATLAS_URL, 32, 432, 15, 11),
  'item:pasty': rect(ITEMS_ATLAS_URL, 96, 432, 16, 11),
  // CARPACCIO = FOOD+4 (64,432,15,11); SmallRation uses OVERPRICED = +3
  // (48,432,14,11); BLANDFRUIT = +8 (128,432,9,12); BLAND_CHUNKS = +9
  // (144,432,14,6); PHANTOM_MEAT = +11 (176,432,15,11); SUPPLY_RATION = +12
  // (192,432,16,12)
  'item:frozen-carpaccio': rect(ITEMS_ATLAS_URL, 64, 432, 15, 11),
  'item:small-ration': rect(ITEMS_ATLAS_URL, 48, 432, 14, 11),
  'item:blandfruit': rect(ITEMS_ATLAS_URL, 128, 432, 9, 12),
  'item:bland-chunks': rect(ITEMS_ATLAS_URL, 144, 432, 14, 6),
  'item:phantom-meat': rect(ITEMS_ATLAS_URL, 176, 432, 15, 11),
  'item:supply-ration': rect(ITEMS_ATLAS_URL, 192, 432, 16, 12),
  'item:meat-pie': rect(ITEMS_ATLAS_URL, 112, 432, 16, 12),
  // WndStory / WndJournal page icons from ItemSpriteSheet:
  // MASTERY = MISC_CONSUMABLE+14 = 62 -> 224,48 (13x16);
  // TRINKET_CATA = MISC_CONSUMABLE+22 = 70 -> 96,64 (12x11);
  // WAND_FIREBOLT = WANDS+1 = 209 -> 16,208 (14x14);
  // RING_EMERALD = RINGS+3 = 227 -> 48,224 (8x10);
  // DOCUMENTS = xy(1,32) -> 0,496 (10x11), ALCH_PAGE = +1 -> 16,496.
  // AMULET = MISC_CONSUMABLE+13 = 61 -> 208,48 (16x16);
  // SEED_SUNGRASS = SEEDS+3 = 387 -> 48,384 (10x10).
  'item:amulet': rect(ITEMS_ATLAS_URL, 208, 48, 16, 16),
  'item:seed-sungrass': rect(ITEMS_ATLAS_URL, 48, 384, 10, 10),
  'item:mastery': rect(ITEMS_ATLAS_URL, 224, 48, 13, 16),
  'item:trinket-catalyst': rect(ITEMS_ATLAS_URL, 96, 64, 12, 11),
  'item:wand-of-firebolt': rect(ITEMS_ATLAS_URL, 16, 208, 14, 14),
  'item:ring-emerald': rect(ITEMS_ATLAS_URL, 48, 224, 8, 10),
  'item:guide-page': rect(ITEMS_ATLAS_URL, 0, 496, 10, 11),
  'item:alch-page': rect(ITEMS_ATLAS_URL, 16, 496, 10, 11),
  // Guidebook.image = ItemSpriteSheet.MASTERY (13x16). Region lore pages share
  // one content id but keep the five upstream document frames
  // (SEWER/PRISON/CAVES/CITY/HALLS_PAGE = DOCUMENTS+2..+6, 10x11 each).
  'item:guidebook': rect(ITEMS_ATLAS_URL, 224, 48, 13, 16),
  'item:region-lore-page': rect(ITEMS_ATLAS_URL, 0, 496, 10, 11),
  'item:region-lore-page#sewers_guard': rect(ITEMS_ATLAS_URL, 32, 496, 10, 11),
  'item:region-lore-page#prison_warden': rect(ITEMS_ATLAS_URL, 48, 496, 10, 11),
  'item:region-lore-page#caves_explorer': rect(ITEMS_ATLAS_URL, 64, 496, 10, 11),
  'item:region-lore-page#city_warlock': rect(ITEMS_ATLAS_URL, 80, 496, 10, 11),
  'item:region-lore-page#halls_king': rect(ITEMS_ATLAS_URL, 96, 496, 10, 11),
  // ItemSpriteSheet.TOMB = CONTAINERS+2 = 34 -> 32,32 (14x15).
  'item:tomb': rect(ITEMS_ATLAS_URL, 32, 32, 14, 15),
  // ItemSpriteSheet.ENERGY = UNCOLLECTIBLE+1; frame 16x16
  'item:energy-crystal': rect(ITEMS_ATLAS_URL, 48, 16, 16, 16),
  // ItemSpriteSheet.DEWDROP = UNCOLLECTIBLE+3 = 21; frame 10x9
  'item:dewdrop': rect(ITEMS_ATLAS_URL, 80, 16, 10, 9),
  // ItemSpriteSheet.PETAL = UNCOLLECTIBLE+4 = 22; frame 8x8
  'item:dried-rose-petal': rect(ITEMS_ATLAS_URL, 96, 16, 8, 8),
  // ItemSpriteSheet.TORCH = MISC_CONSUMABLE+3 = 51; frame 12x15
  'item:torch': rect(ITEMS_ATLAS_URL, 48, 48, 12, 15),
  // ARTIFACT_ROSE1 = ARTIFACTS+20 = 260; 14x14
  'item:dried-rose': rect(ITEMS_ATLAS_URL, 32, 128, 14, 14),
  // ARTIFACT_ARMBAND = ARTIFACTS+1 = 241; 16x13
  'item:master-thieves-armband': rect(ITEMS_ATLAS_URL, 8, 120, 16, 13),
  // ARTIFACT_SANDALS = ARTIFACTS+16 = 256; 16x6
  'item:sandals-of-nature': rect(ITEMS_ATLAS_URL, 0, 128, 16, 6),
  // ARTIFACT_TOOLKIT = ARTIFACTS+5 = 245; 15x13
  'item:alchemists-toolkit': rect(ITEMS_ATLAS_URL, 40, 120, 15, 13),
  // ARTIFACT_SPELLBOOK = ARTIFACTS+6 = 246; 13x16
  'item:unstable-spellbook': rect(ITEMS_ATLAS_URL, 48, 120, 13, 16),
  // ARTIFACT_HORN1 = ARTIFACTS+9 = 249; 15x15
  'item:horn-of-plenty': rect(ITEMS_ATLAS_URL, 72, 120, 15, 15),
  // ARTIFACT_CHAINS = ARTIFACTS+8 = 248; 16x16
  'item:ethereal-chains': rect(ITEMS_ATLAS_URL, 64, 120, 16, 16),
  // ARTIFACT_CHALICE1 = ARTIFACTS+13 = 253; 12x15
  'item:chalice-of-blood': rect(ITEMS_ATLAS_URL, 104, 120, 12, 15),
  // ItemSpriteSheet.STYLUS = MISC_CONSUMABLE+1 = 49; 12x13
  'item:stylus': rect(ITEMS_ATLAS_URL, 16, 48, 12, 13),
  // items/remains/*: MISC_CONSUMABLE +16..21, assignItemRect sizes.
  'item:seal-shard': rect(ITEMS_ATLAS_URL, 0, 64, 12, 12),
  'item:broken-staff': rect(ITEMS_ATLAS_URL, 16, 64, 14, 10),
  'item:cloak-scrap': rect(ITEMS_ATLAS_URL, 32, 64, 9, 9),
  'item:bow-fragment': rect(ITEMS_ATLAS_URL, 48, 64, 12, 9),
  'item:broken-hilt': rect(ITEMS_ATLAS_URL, 64, 64, 9, 9),
  'item:torn-page': rect(ITEMS_ATLAS_URL, 80, 64, 11, 13),
  // STONES = xy(1,22) -> (0,336); the static block assigns 14x12 to all 16 slots.
  // ItemSpriteSheet.STONE_ENCHANT = STONES+8 -> (128,336)
  'item:stone-of-enchantment': rect(ITEMS_ATLAS_URL, 128, 336, 14, 12),
  // ItemSpriteSheet.STONE_BLINK = STONES+4 -> (64,336)
  'item:stone-of-blink': rect(ITEMS_ATLAS_URL, 64, 336, 14, 12),
  // STONE_AGGRESSION +0, STONE_AUGMENTATION +1, STONE_FEAR +2, STONE_BLAST +3,
  // STONE_CLAIRVOYANCE +5, STONE_SLEEP +6, STONE_DETECT +7, STONE_FLOCK +9,
  // STONE_INTUITION +10, STONE_SHOCK +11
  'item:stone-of-aggression': rect(ITEMS_ATLAS_URL, 0, 336, 14, 12),
  'item:stone-of-augmentation': rect(ITEMS_ATLAS_URL, 16, 336, 14, 12),
  'item:stone-of-fear': rect(ITEMS_ATLAS_URL, 32, 336, 14, 12),
  'item:stone-of-blast': rect(ITEMS_ATLAS_URL, 48, 336, 14, 12),
  'item:stone-of-clairvoyance': rect(ITEMS_ATLAS_URL, 80, 336, 14, 12),
  'item:stone-of-deep-sleep': rect(ITEMS_ATLAS_URL, 96, 336, 14, 12),
  'item:stone-of-detect-magic': rect(ITEMS_ATLAS_URL, 112, 336, 14, 12),
  'item:stone-of-flock': rect(ITEMS_ATLAS_URL, 144, 336, 14, 12),
  'item:stone-of-intuition': rect(ITEMS_ATLAS_URL, 160, 336, 14, 12),
  'item:stone-of-shock': rect(ITEMS_ATLAS_URL, 176, 336, 14, 12),
  // TRINKETS = xy(1,18) -> (0,272), 32 slots; the row wraps after 16 slots,
  // so SPYGLASS (+16) sits at the start of the next band: (0,288).
  // Frames are the per-trinket `assignItemRect` sizes below.
  // ItemSpriteSheet.RAT_SKULL = TRINKETS+0; 16x11
  'item:rat-skull': rect(ITEMS_ATLAS_URL, 0, 272, 16, 11),
  // ItemSpriteSheet.PARCHMENT_SCRAP = TRINKETS+1; 10x14
  'item:parchment-scrap': rect(ITEMS_ATLAS_URL, 16, 272, 10, 14),
  // ItemSpriteSheet.PETRIFIED_SEED = TRINKETS+2; 9x9
  'item:petrified-seed': rect(ITEMS_ATLAS_URL, 32, 272, 9, 9),
  // ItemSpriteSheet.EXOTIC_CRYSTALS = TRINKETS+3; 15x13
  'item:exotic-crystals': rect(ITEMS_ATLAS_URL, 48, 272, 15, 13),
  // ItemSpriteSheet.MOSSY_CLUMP = TRINKETS+4; 12x11
  'item:mossy-clump': rect(ITEMS_ATLAS_URL, 64, 272, 12, 11),
  // ItemSpriteSheet.SUNDIAL = TRINKETS+5; 16x12
  'item:dimensional-sundial': rect(ITEMS_ATLAS_URL, 80, 272, 16, 12),
  // ItemSpriteSheet.CLOVER = TRINKETS+6; 11x15
  'item:thirteen-leaf-clover': rect(ITEMS_ATLAS_URL, 96, 272, 11, 15),
  // ItemSpriteSheet.TRAP_MECHANISM = TRINKETS+7; 13x15
  'item:trap-mechanism': rect(ITEMS_ATLAS_URL, 112, 272, 13, 15),
  // ItemSpriteSheet.MIMIC_TOOTH = TRINKETS+8; 8x15
  'item:mimic-tooth': rect(ITEMS_ATLAS_URL, 128, 272, 8, 15),
  // ItemSpriteSheet.WONDROUS_RESIN = TRINKETS+9; 12x11
  'item:wondrous-resin': rect(ITEMS_ATLAS_URL, 144, 272, 12, 11),
  // ItemSpriteSheet.EYE_OF_NEWT = TRINKETS+10; 12x12
  'item:eye-of-newt': rect(ITEMS_ATLAS_URL, 160, 272, 12, 12),
  // ItemSpriteSheet.SALT_CUBE = TRINKETS+11; 12x13
  'item:salt-cube': rect(ITEMS_ATLAS_URL, 176, 272, 12, 13),
  // ItemSpriteSheet.BLOOD_VIAL = TRINKETS+12; 6x15
  'item:vial-of-blood': rect(ITEMS_ATLAS_URL, 192, 272, 6, 15),
  // ItemSpriteSheet.OBLIVION_SHARD = TRINKETS+13; 7x14
  'item:shard-of-oblivion': rect(ITEMS_ATLAS_URL, 208, 272, 7, 14),
  // ItemSpriteSheet.CHAOTIC_CENSER = TRINKETS+14; 13x15
  'item:chaotic-censer': rect(ITEMS_ATLAS_URL, 224, 272, 13, 15),
  // ItemSpriteSheet.FERRET_TUFT = TRINKETS+15; 16x15
  'item:ferret-tuft': rect(ITEMS_ATLAS_URL, 240, 272, 16, 15),
  // ItemSpriteSheet.SPYGLASS = TRINKETS+16; 15x15
  'item:cracked-spyglass': rect(ITEMS_ATLAS_URL, 0, 288, 15, 15),
  // ItemSpriteSheet.ANKH = MISC_CONSUMABLE+0 = 48; frame 10x16
  'item:ankh': rect(ITEMS_ATLAS_URL, 0, 48, 10, 16),
  // ItemSpriteSheet.BOMB = BOMBS+0 = xy(1,6) = 80; frame 10x13
  'item:bomb': rect(ITEMS_ATLAS_URL, 0, 80, 10, 13),
  // ItemSpriteSheet.DBL_BOMB = BOMBS+1; frame 14x13
  'item:double-bomb': rect(ITEMS_ATLAS_URL, 16, 80, 14, 13),
  'item:firebomb': rect(ITEMS_ATLAS_URL, 32, 80, 13, 12),
  // FLASHBANG = BOMBS+6 (96,80); HOLY_BOMB = +7 (112,80); ARCANE_BOMB = +10 (160,80)
  'item:flashbang-bomb': rect(ITEMS_ATLAS_URL, 96, 80, 10, 13),
  'item:holy-bomb': rect(ITEMS_ATLAS_URL, 112, 80, 10, 13),
  'item:arcane-bomb': rect(ITEMS_ATLAS_URL, 160, 80, 10, 13),
  'item:frostbomb': rect(ITEMS_ATLAS_URL, 48, 80, 13, 12),
  'item:shrapnel-bomb': rect(ITEMS_ATLAS_URL, 176, 80, 10, 13),
  // REGROWTH_BOMB = BOMBS+4 (64,80,13,12); SMOKE_BOMB = +5 (80,80,13,12);
  // WOOLY_BOMB = +8 (128,80,10,13); NOISEMAKER = +9 (144,80,10,13)
  'item:regrowth-bomb': rect(ITEMS_ATLAS_URL, 64, 80, 13, 12),
  'item:smoke-bomb': rect(ITEMS_ATLAS_URL, 80, 80, 13, 12),
  'item:woolly-bomb': rect(ITEMS_ATLAS_URL, 128, 80, 10, 13),
  'item:noisemaker-bomb': rect(ITEMS_ATLAS_URL, 144, 80, 10, 13),
  // ItemSpriteSheet.GOLDEN_KEY = xy(1,4)+8 = 128; frame 8x14
  'item:golden-key': rect(ITEMS_ATLAS_URL, 128, 48, 8, 14),
  'item:crystal-key': rect(ITEMS_ATLAS_URL, 144, 48, 8, 14),
  // GooBlob.image = ItemSpriteSheet.BLOB = xy(1,30)+7 = 471; frame 10x9
  'item:goo-blob': rect(ITEMS_ATLAS_URL, 112, 464, 10, 9),
  // ItemSpriteSheet.PICKAXE = QUEST+4 = 468 -> (64,464); frame 14x14
  'item:pickaxe': rect(ITEMS_ATLAS_URL, 64, 464, 14, 14),
  // Quest items in the QUEST row (xy(1,30) -> (0,464)): DUST+1, CANDLE+2,
  // EMBER+3, TOKEN+6, ESCAPE+9, STATUE+10; DarkGold reuses ORE (+5).
  'item:corpse-dust': rect(ITEMS_ATLAS_URL, 16, 464, 12, 11),
  'item:ceremonial-candle': rect(ITEMS_ATLAS_URL, 32, 464, 12, 12),
  'item:embers': rect(ITEMS_ATLAS_URL, 48, 464, 12, 11),
  'item:dark-gold': rect(ITEMS_ATLAS_URL, 80, 464, 15, 15),
  'item:dwarf-token': rect(ITEMS_ATLAS_URL, 96, 464, 12, 12),
  'item:escape-crystal': rect(ITEMS_ATLAS_URL, 144, 464, 8, 16),
  'item:imp-statue': rect(ITEMS_ATLAS_URL, 160, 464, 10, 16),
  // HONEYPOT = MISC_CONSUMABLE+5 and Honeypot.ShatteredPot = +6: (80,48)/(96,48)
  'item:honeypot': rect(ITEMS_ATLAS_URL, 80, 48, 14, 12),
  'item:shattered-pot': rect(ITEMS_ATLAS_URL, 96, 48, 14, 12),
  // ARCANE_RESIN = SCROLLS+13 -> (208,304); LIQUID_METAL = POTIONS+13 -> (208,352)
  'item:arcane-resin': rect(ITEMS_ATLAS_URL, 208, 304, 12, 11),
  'item:liquid-metal': rect(ITEMS_ATLAS_URL, 208, 352, 8, 15),
  // SANDBAG = UNCOLLECTIBLE+5 -> (112,16); TimekeepersHourglass' bag frame 10x10
  'item:sand-bag': rect(ITEMS_ATLAS_URL, 112, 16, 10, 10),
  // SEEDS = xy(1,25) -> (0,384), 16 slots all 10x10: ROTBERRY+0, FIREBLOOM+1,
  // SWIFTTHISTLE+2, SUNGRASS+3, ICECAP+4, STORMVINE+5, SORROWMOSS+6,
  // MAGEROYAL+7, EARTHROOT+8, STARFLOWER+9, FADELEAF+10, BLINDWEED+11
  'item:rotberry-seed': rect(ITEMS_ATLAS_URL, 0, 384, 10, 10),
  'item:firebloom-seed': rect(ITEMS_ATLAS_URL, 16, 384, 10, 10),
  'item:swiftthistle-seed': rect(ITEMS_ATLAS_URL, 32, 384, 10, 10),
  'item:sungrass-seed': rect(ITEMS_ATLAS_URL, 48, 384, 10, 10),
  'item:icecap-seed': rect(ITEMS_ATLAS_URL, 64, 384, 10, 10),
  'item:stormvine-seed': rect(ITEMS_ATLAS_URL, 80, 384, 10, 10),
  'item:sorrowmoss-seed': rect(ITEMS_ATLAS_URL, 96, 384, 10, 10),
  'item:mageroyal-seed': rect(ITEMS_ATLAS_URL, 112, 384, 10, 10),
  'item:earthroot-seed': rect(ITEMS_ATLAS_URL, 128, 384, 10, 10),
  'item:starflower-seed': rect(ITEMS_ATLAS_URL, 144, 384, 10, 10),
  'item:fadeleaf-seed': rect(ITEMS_ATLAS_URL, 160, 384, 10, 10),
  'item:blindweed-seed': rect(ITEMS_ATLAS_URL, 176, 384, 10, 10),
  'item:throwing-knife': rect(ITEMS_ATLAS_URL, 32, 144, 12, 13),
  'item:throwing-spike': rect(ITEMS_ATLAS_URL, 16, 144, 11, 10),
  'item:throwing-spear': rect(ITEMS_ATLAS_URL, 112, 144, 13, 13),
  'item:javelin': rect(ITEMS_ATLAS_URL, 160, 144, 16, 16),
  'item:trident': rect(ITEMS_ATLAS_URL, 208, 144, 16, 16),
  'item:throwing-club': rect(ITEMS_ATLAS_URL, 96, 144, 12, 12),
  // ItemSpriteSheet.THROWING_HAMMER = MISSILE_WEP+14 = 224; frame 12x12
  'item:throwing-hammer': rect(ITEMS_ATLAS_URL, 224, 144, 12, 12),
  // ItemSpriteSheet.FORCE_CUBE = MISSILE_WEP+15 = 240; frame 11x12
  'item:force-cube': rect(ITEMS_ATLAS_URL, 240, 144, 11, 12),
  'item:tomahawk': rect(ITEMS_ATLAS_URL, 176, 144, 13, 13),
  // ItemSpriteSheet.BOOMERANG = MISSILE_WEP+12 = xy(1,10)+12; frame 14x14
  'item:heavy-boomerang': rect(ITEMS_ATLAS_URL, 192, 144, 14, 14),
  'item:kunai': rect(ITEMS_ATLAS_URL, 144, 144, 15, 15),
  'item:shuriken': rect(ITEMS_ATLAS_URL, 80, 144, 12, 12),
  'item:fishing-spear': rect(ITEMS_ATLAS_URL, 64, 144, 11, 11),
  'item:bolas': rect(ITEMS_ATLAS_URL, 128, 144, 15, 14),
  'item:mages-staff': rect(ITEMS_ATLAS_URL, 80, 98, 15, 14),
  'item:cloak-of-shadows': rect(ITEMS_ATLAS_URL, 0, 240, 9, 15),
  'item:spirit-bow': rect(ITEMS_ATLAS_URL, 0, 144, 16, 16),
  'item:holy-tome': rect(ITEMS_ATLAS_URL, 112, 256, 14, 16),
  'item:mystery-meat': rect(ITEMS_ATLAS_URL, 16, 448, 15, 11),
  // WandOfMagicMissile.image = ItemSpriteSheet.WAND_MAGIC_MISSILE = xy(1,14) = 208; default 16x16
  'item:wand-of-magic-missile': rect(ITEMS_ATLAS_URL, 0, 208, 14, 14),
  'item:wand-of-fireblast': rect(ITEMS_ATLAS_URL, 16, 208, 14, 14),
  'item:wand-of-frost': rect(ITEMS_ATLAS_URL, 32, 208, 14, 14),
  'item:wand-of-lightning': rect(ITEMS_ATLAS_URL, 48, 208, 14, 14),
  // WandOfDisintegration.image = ItemSpriteSheet.WAND_DISINTEGRATION = WANDS+4 = 212; frame 14x14 at (64,208)
  'item:wand-of-disintegration': rect(ITEMS_ATLAS_URL, 64, 208, 14, 14),
  'item:wand-of-corrosion': rect(ITEMS_ATLAS_URL, 96, 208, 14, 14),
  'item:wand-of-prismatic-light': rect(ITEMS_ATLAS_URL, 40, 208, 14, 14),
  'item:wand-of-transfusion': rect(ITEMS_ATLAS_URL, 96, 208, 14, 14),
  'item:wand-of-blast-wave': rect(ITEMS_ATLAS_URL, 64, 208, 14, 14),
  'item:wand-of-regrowth': rect(ITEMS_ATLAS_URL, 88, 208, 14, 14),
  'item:wand-of-corruption': rect(ITEMS_ATLAS_URL, 72, 208, 14, 14),
  'item:wand-of-warding': rect(ITEMS_ATLAS_URL, 80, 208, 14, 14),
  'item:wand-of-living-earth': rect(ITEMS_ATLAS_URL, 56, 208, 14, 14),
  // ItemSpriteSheet.ARTIFACT_CAPE = ARTIFACTS+2 = 242; frame 16x14 at (32,240)
  'item:cape-of-thorns': rect(ITEMS_ATLAS_URL, 32, 240, 16, 14),
  // ItemSpriteSheet.ARTIFACT_TALISMAN = ARTIFACTS+3 = 243; frame 15x13 at (48,240)
  'item:talisman-of-foresight': rect(ITEMS_ATLAS_URL, 48, 240, 15, 13),
  // ARTIFACT_HOURGLASS = ARTIFACTS+4 -> (64,240) 13x16; LloydsBeacon uses
  // ARTIFACT_BEACON = +7 -> (112,240) 16x16; ARTIFACT_KEY = +24 wraps to the
  // second ARTIFACTS row -> (128,256) 8x16
  'item:timekeepers-hourglass': rect(ITEMS_ATLAS_URL, 64, 240, 13, 16),
  'item:lloyds-beacon': rect(ITEMS_ATLAS_URL, 112, 240, 16, 16),
  'item:skeleton-key': rect(ITEMS_ATLAS_URL, 128, 256, 8, 16),
  // ItemSpriteSheet.GOLD = xy(3,2) = 18; frame 15x13
  'item:gold': rect(ITEMS_ATLAS_URL, 32, 16, 15, 13),
  // ItemSpriteSheet.CUDGEL: 16,96 15x15
  'item:cudgel': rect(ITEMS_ATLAS_URL, 16, 96, 15, 15),
  // ItemSpriteSheet.GLOVES: 32,96 12x16
  'item:gloves': rect(ITEMS_ATLAS_URL, 32, 96, 12, 16),
  // ItemSpriteSheet.RAPIER: 48,96 13x14
  'item:rapier': rect(ITEMS_ATLAS_URL, 48, 96, 13, 14),
  // ItemSpriteSheet.DAGGER: 64,96 12x13
  'item:dagger': rect(ITEMS_ATLAS_URL, 64, 96, 12, 13),
  // ItemSpriteSheet.SHORTSWORD: 128,96 13x13
  'item:shortsword': rect(ITEMS_ATLAS_URL, 128, 96, 13, 13),
  // ItemSpriteSheet.HAND_AXE: 144,96 12x14
  'item:handaxe': rect(ITEMS_ATLAS_URL, 144, 96, 12, 14),
  // ItemSpriteSheet.SPEAR: 160,96 16x16
  'item:spear': rect(ITEMS_ATLAS_URL, 160, 96, 16, 16),
  // ItemSpriteSheet.QUARTERSTAFF: 176,96 16x16
  'item:quarterstaff': rect(ITEMS_ATLAS_URL, 176, 96, 16, 16),
  // ItemSpriteSheet.DIRK: 192,96 13x14
  'item:dirk': rect(ITEMS_ATLAS_URL, 192, 96, 13, 14),
  // ItemSpriteSheet.SICKLE: 208,96 15x15
  'item:sickle': rect(ITEMS_ATLAS_URL, 208, 96, 15, 15),
  // ItemSpriteSheet.SWORD: 0,112 14x14
  'item:sword': rect(ITEMS_ATLAS_URL, 0, 112, 14, 14),
  // ItemSpriteSheet.MACE: 16,112 15x15
  'item:mace': rect(ITEMS_ATLAS_URL, 16, 112, 15, 15),
  // ItemSpriteSheet.SCIMITAR: 32,112 13x16
  'item:scimitar': rect(ITEMS_ATLAS_URL, 32, 112, 13, 16),
  // ItemSpriteSheet.ROUND_SHIELD: 48,112 16x16
  'item:roundshield': rect(ITEMS_ATLAS_URL, 48, 112, 16, 16),
  // ItemSpriteSheet.SAI: 64,112 16x16
  'item:sai': rect(ITEMS_ATLAS_URL, 64, 112, 16, 16),
  // ItemSpriteSheet.WHIP: 80,112 14x14
  'item:whip': rect(ITEMS_ATLAS_URL, 80, 112, 14, 14),
  // ItemSpriteSheet.LONGSWORD: 128,112 15x15
  'item:longsword': rect(ITEMS_ATLAS_URL, 128, 112, 15, 15),
  // ItemSpriteSheet.BATTLE_AXE: 144,112 16x16
  'item:battleaxe': rect(ITEMS_ATLAS_URL, 144, 112, 16, 16),
  // ItemSpriteSheet.FLAIL: 160,112 14x14
  'item:flail': rect(ITEMS_ATLAS_URL, 160, 112, 14, 14),
  // ItemSpriteSheet.RUNIC_BLADE: 176,112 14x14
  'item:runic-blade': rect(ITEMS_ATLAS_URL, 176, 112, 14, 14),
  // ItemSpriteSheet.ASSASSINS_BLADE: 192,112 14x15
  'item:assassins-blade': rect(ITEMS_ATLAS_URL, 192, 112, 14, 15),
  // ItemSpriteSheet.KATANA: 224,112 15x16
  'item:katana': rect(ITEMS_ATLAS_URL, 224, 112, 15, 16),
  // ItemSpriteSheet.CROSSBOW = WEP_TIER4+5 -> (208,112); frame 15x15
  'item:crossbow': rect(ITEMS_ATLAS_URL, 208, 112, 15, 15),
  // ItemSpriteSheet.GREATSWORD: 0,128 16x16
  'item:greatsword': rect(ITEMS_ATLAS_URL, 0, 128, 16, 16),
  // ItemSpriteSheet.WAR_HAMMER: 16,128 16x16
  'item:warhammer': rect(ITEMS_ATLAS_URL, 16, 128, 16, 16),
  // ItemSpriteSheet.GLAIVE: 32,128 16x16
  'item:glaive': rect(ITEMS_ATLAS_URL, 32, 128, 16, 16),
  // ItemSpriteSheet.GREATAXE: 48,128 12x16
  'item:greataxe': rect(ITEMS_ATLAS_URL, 48, 128, 12, 16),
  // ItemSpriteSheet.GREATSHIELD: 64,128 12x16
  'item:greatshield': rect(ITEMS_ATLAS_URL, 64, 128, 12, 16),
  // ItemSpriteSheet.GAUNTLET: 80,128 13x15
  'item:gauntlet': rect(ITEMS_ATLAS_URL, 80, 128, 13, 15),
  // ItemSpriteSheet.WAR_SCYTHE: 96,128 14x15
  'item:war-scythe': rect(ITEMS_ATLAS_URL, 96, 128, 14, 15),
  // `xy(x,y)` subtracts 1 from both: BREWS = xy(1,26) = 400 -> (0,400), and
  // the frames are 16px cells. BREW_INFERNAL +0 11x13, BLIZZARD +1 11x13,
  // SHOCKING +2 12x14, CAUSTIC +3 12x14, AQUA +4 9x11, UNSTABLE +5 11x13.
  'item:infernal-brew': rect(ITEMS_ATLAS_URL, 0, 400, 11, 13),
  'item:blizzard-brew': rect(ITEMS_ATLAS_URL, 16, 400, 11, 13),
  'item:shocking-brew': rect(ITEMS_ATLAS_URL, 32, 400, 12, 14),
  'item:caustic-brew': rect(ITEMS_ATLAS_URL, 48, 400, 12, 14),
  'item:aqua-brew': rect(ITEMS_ATLAS_URL, 64, 400, 9, 11),
  'item:unstable-brew': rect(ITEMS_ATLAS_URL, 80, 400, 11, 13),
  // ELIXIRS = xy(9,26) = 408 -> (128,400). ELIXIR_HONEY +0, AQUA +1, MIGHT +2,
  // DRAGON +3, TOXIC +4, ICY +5, ARCANE +6, FEATHER +7; all 12x14.
  'item:elixir-of-honeyed-healing': rect(ITEMS_ATLAS_URL, 128, 400, 12, 14),
  'item:elixir-of-aquatic-rejuvenation': rect(ITEMS_ATLAS_URL, 144, 400, 12, 14),
  'item:elixir-of-might': rect(ITEMS_ATLAS_URL, 160, 400, 12, 14),
  'item:elixir-of-dragons-blood': rect(ITEMS_ATLAS_URL, 176, 400, 12, 14),
  'item:elixir-of-toxic-essence': rect(ITEMS_ATLAS_URL, 192, 400, 12, 14),
  'item:elixir-of-icy-touch': rect(ITEMS_ATLAS_URL, 208, 400, 12, 14),
  'item:elixir-of-arcane-armor': rect(ITEMS_ATLAS_URL, 224, 400, 12, 14),
  // DARTS = xy(1,11) -> (0,160), 16 slots; the static block assigns 15x15 to
  // every slot, so each frame is a 15x15 crop of the 16px cell.
  // ItemSpriteSheet.DART
  'item:dart': rect(ITEMS_ATLAS_URL, 0, 160, 15, 15),
  // ItemSpriteSheet.ROT_DART = DARTS+1
  'item:rot-dart': rect(ITEMS_ATLAS_URL, 16, 160, 15, 15),
  // ItemSpriteSheet.INCENDIARY_DART = DARTS+2
  'item:incendiary-dart': rect(ITEMS_ATLAS_URL, 32, 160, 15, 15),
  // ItemSpriteSheet.ADRENALINE_DART = DARTS+3
  'item:adrenaline-dart': rect(ITEMS_ATLAS_URL, 48, 160, 15, 15),
  // ItemSpriteSheet.HEALING_DART = DARTS+4
  'item:healing-dart': rect(ITEMS_ATLAS_URL, 64, 160, 15, 15),
  // ItemSpriteSheet.CHILLING_DART = DARTS+5
  'item:chilling-dart': rect(ITEMS_ATLAS_URL, 80, 160, 15, 15),
  // ItemSpriteSheet.SHOCKING_DART = DARTS+6
  'item:shocking-dart': rect(ITEMS_ATLAS_URL, 96, 160, 15, 15),
  // ItemSpriteSheet.POISON_DART = DARTS+7
  'item:poison-dart': rect(ITEMS_ATLAS_URL, 112, 160, 15, 15),
  // ItemSpriteSheet.CLEANSING_DART = DARTS+8
  'item:cleansing-dart': rect(ITEMS_ATLAS_URL, 128, 160, 15, 15),
  // ItemSpriteSheet.PARALYTIC_DART = DARTS+9
  'item:paralytic-dart': rect(ITEMS_ATLAS_URL, 144, 160, 15, 15),
  // ItemSpriteSheet.HOLY_DART = DARTS+10
  'item:holy-dart': rect(ITEMS_ATLAS_URL, 160, 160, 15, 15),
  // ItemSpriteSheet.DISPLACING_DART = DARTS+11
  'item:displacing-dart': rect(ITEMS_ATLAS_URL, 176, 160, 15, 15),
  // ItemSpriteSheet.BLINDING_DART = DARTS+12
  'item:blinding-dart': rect(ITEMS_ATLAS_URL, 192, 160, 15, 15),
  'item:elixir-of-feather-fall': rect(ITEMS_ATLAS_URL, 240, 400, 12, 14),
  // SPELLS = xy(1,27) -> (0,416); frames from the `assignItemRect` block:
  // WILD_ENERGY 6x15, PHASE_SHIFT 12x10, TELE_GRAB 10x10, UNSTABLE 12x13,
  // CURSE_INFUSE 10x16, MAGIC_INFUSE 10x14, ALCHEMIZE 12x12, RECYCLE 12x13,
  // RECLAIM_TRAP 14x11, RETURN_BEACON 8x16, SUMMON_ELE 8x16
  'item:wild-energy': rect(ITEMS_ATLAS_URL, 0, 416, 6, 15),
  'item:phase-shift': rect(ITEMS_ATLAS_URL, 16, 416, 12, 10),
  'item:telekinetic-grab': rect(ITEMS_ATLAS_URL, 32, 416, 10, 10),
  'item:unstable-spell': rect(ITEMS_ATLAS_URL, 48, 416, 12, 13),
  'item:curse-infusion': rect(ITEMS_ATLAS_URL, 64, 416, 10, 16),
  'item:magical-infusion': rect(ITEMS_ATLAS_URL, 80, 416, 10, 14),
  'item:alchemize': rect(ITEMS_ATLAS_URL, 96, 416, 12, 12),
  'item:recycle': rect(ITEMS_ATLAS_URL, 112, 416, 12, 13),
  'item:reclaim-trap': rect(ITEMS_ATLAS_URL, 128, 416, 14, 11),
  // Both BeaconOfReturning and quest VaultBeacon use RETURN_BEACON (+9); the
  // vault variant only adds a white `ItemSprite.Glowing` overlay.
  'item:beacon-of-returning': rect(ITEMS_ATLAS_URL, 144, 416, 8, 16),
  'item:vault-beacon': rect(ITEMS_ATLAS_URL, 144, 416, 8, 16),
  'item:summon-elemental': rect(ITEMS_ATLAS_URL, 160, 416, 8, 16),
})

/**
 * Identity icons for potions, from ItemSpriteSheet.Icons (item_icons.png).
 * Upstream stores these in `Item.icon`; ItemSlot shows them only for
 * identified items. Do not render these tables directly: itemIcon() enforces
 * the identified check.
 */
const POTION_IDENTITY: Readonly<Record<string, ItemIcon>> = Object.freeze({
  // Icons.POTION_STRENGTH = xy(1,6)+0 = 80; frame 7x7
  'item:potion-of-strength': rect(ITEM_ICONS_ATLAS_URL, 0, 40, 7, 7),
  // Icons.POTION_HEALING = xy(1,6)+1 = 81; frame 6x7
  'item:potion-of-healing': rect(ITEM_ICONS_ATLAS_URL, 8, 40, 6, 7),
  // Icons.POTION_LIQFLAME = xy(1,6)+4 = 84; frame 5x7
  'item:potion-of-liquid-flame': rect(ITEM_ICONS_ATLAS_URL, 32, 40, 5, 7),
  // Icons.POTION_FROST = xy(1,6)+3; frame 7x7
  'item:potion-of-frost': rect(ITEM_ICONS_ATLAS_URL, 24, 40, 7, 7),
  // Icons.POTION_TOXICGAS = xy(1,6)+5; frame 7x7
  'item:potion-of-toxic-gas': rect(ITEM_ICONS_ATLAS_URL, 40, 40, 7, 7),
  // Icons.POTION_PURITY = xy(1,6)+10; frame 5x7
  'item:potion-of-purity': rect(ITEM_ICONS_ATLAS_URL, 80, 40, 5, 7),
  // Exotic potions: Icons.EXOTIC_POTIONS = xy(1,7) = index 96, y=48.
  // POTION_MASTERY = +0; frame 7x7
  'item:potion-of-mastery': rect(ITEM_ICONS_ATLAS_URL, 0, 48, 7, 7),
  // POTION_SHIELDING = +1; frame 6x6
  'item:potion-of-shielding': rect(ITEM_ICONS_ATLAS_URL, 8, 48, 6, 6),
  // POTION_MAGISIGHT = +2; frame 7x5
  'item:potion-of-magical-sight': rect(ITEM_ICONS_ATLAS_URL, 16, 48, 7, 5),
  // POTION_SNAPFREEZ = +3; frame 7x7
  'item:potion-of-snap-freeze': rect(ITEM_ICONS_ATLAS_URL, 24, 48, 7, 7),
  // POTION_DRGBREATH = +4; frame 7x7
  'item:potion-of-dragons-breath': rect(ITEM_ICONS_ATLAS_URL, 32, 48, 7, 7),
  // POTION_CORROGAS = +5; frame 7x7
  'item:potion-of-corrosive-gas': rect(ITEM_ICONS_ATLAS_URL, 40, 48, 7, 7),
  // POTION_STAMINA = +6; frame 6x6
  'item:potion-of-stamina': rect(ITEM_ICONS_ATLAS_URL, 48, 48, 6, 6),
  // POTION_SHROUDFOG = +7; frame 7x7
  'item:potion-of-shrouding-fog': rect(ITEM_ICONS_ATLAS_URL, 56, 48, 7, 7),
  // POTION_STRMCLOUD = +8; frame 7x7
  'item:potion-of-storm-clouds': rect(ITEM_ICONS_ATLAS_URL, 64, 48, 7, 7),
  // POTION_EARTHARMR = +9; frame 6x6
  'item:potion-of-earthen-armor': rect(ITEM_ICONS_ATLAS_URL, 72, 48, 6, 6),
  // Icons.POTION_CLEANSE = EXOTIC_POTIONS+10 = xy(1,7)+10: (80,48) 7x7
  'item:potion-of-cleansing': rect(ITEM_ICONS_ATLAS_URL, 80, 48, 7, 7),
  // POTION_DIVINE = +11; frame 7x7
  'item:potion-of-divine-inspiration': rect(ITEM_ICONS_ATLAS_URL, 88, 48, 7, 7),
  // Icons.POTION_MINDVIS = xy(1,6)+2; frame 7x5
  'item:potion-of-mind-vision': rect(ITEM_ICONS_ATLAS_URL, 16, 40, 7, 5),
  // Icons.POTION_LEVITATE = xy(1,6)+8; frame 6x7
  'item:potion-of-levitation': rect(ITEM_ICONS_ATLAS_URL, 64, 40, 6, 7),
  // Icons.POTION_PARAGAS = xy(1,6)+9; frame 7x7
  'item:potion-of-paralytic-gas': rect(ITEM_ICONS_ATLAS_URL, 72, 40, 7, 7),
  // Icons.POTION_INVIS = xy(1,6)+7 = 87; frame 5x7
  'item:potion-of-invisibility': rect(ITEM_ICONS_ATLAS_URL, 56, 40, 5, 7),
  // Icons.POTION_HASTE = xy(1,6)+6 = 86; frame 6x6
  'item:potion-of-haste': rect(ITEM_ICONS_ATLAS_URL, 48, 40, 6, 6),
  // Icons.POTION_EXP = xy(1,6)+11 = 91; frame 7x7
  'item:potion-of-experience': rect(ITEM_ICONS_ATLAS_URL, 88, 40, 7, 7),
})

const SCROLL_IDENTITY: Readonly<Record<string, ItemIcon>> = Object.freeze({
  // Icons.SCROLL_UPGRADE = xy(1,3)+0 = 32; frame 7x7
  'item:scroll-of-upgrade': rect(ITEM_ICONS_ATLAS_URL, 0, 16, 7, 7),
  // Icons.SCROLL_IDENTIFY = xy(1,3)+1 = 33; frame 4x7
  'item:scroll-of-identify': rect(ITEM_ICONS_ATLAS_URL, 8, 16, 4, 7),
  // Icons.SCROLL_TELEPORT = xy(1,3)+5 = 37; frame 7x7
  'item:scroll-of-teleportation': rect(ITEM_ICONS_ATLAS_URL, 40, 16, 7, 7),
  // Icons.SCROLL_MAGICMAP = xy(1,3)+7 = 39; frame 7x7
  'item:scroll-of-magic-mapping': rect(ITEM_ICONS_ATLAS_URL, 56, 16, 7, 7),
  // Icons.SCROLL_RECHARGE = xy(1,3)+4 = 36; frame 7x5
  'item:scroll-of-recharging': rect(ITEM_ICONS_ATLAS_URL, 32, 16, 7, 5),
  // Icons.SCROLL_LULLABY = xy(1,3)+6 = 38; frame 7x6
  'item:scroll-of-lullaby': rect(ITEM_ICONS_ATLAS_URL, 48, 16, 7, 6),
  // Icons.SCROLL_RAGE = xy(1,3)+8 = 40; frame 6x6
  'item:scroll-of-rage': rect(ITEM_ICONS_ATLAS_URL, 64, 16, 6, 6),
  // Icons.SCROLL_RETRIB = xy(1,3)+9 = 41; frame 5x6
  'item:scroll-of-retribution': rect(ITEM_ICONS_ATLAS_URL, 72, 16, 5, 6),
  // Icons.SCROLL_MIRRORIMG = xy(1,3)+3 = 35; frame 5x7
  'item:scroll-of-mirror-image': rect(ITEM_ICONS_ATLAS_URL, 24, 16, 5, 7),
  // Icons.SCROLL_ENCHANT/DIVINATE/ANTIMAGIC = EXOTIC_SCROLLS+0..2: y=24
  'item:scroll-of-enchantment': rect(ITEM_ICONS_ATLAS_URL, 0, 24, 7, 7),
  'item:scroll-of-divination': rect(ITEM_ICONS_ATLAS_URL, 8, 24, 7, 6),
  'item:scroll-of-antimagic': rect(ITEM_ICONS_ATLAS_URL, 16, 24, 7, 7),
  // Icons.SCROLL_REMCURSE = xy(1,3)+2 = 34 -> (16,16); frame 7x7
  'item:scroll-of-remove-curse': rect(ITEM_ICONS_ATLAS_URL, 16, 16, 7, 7),
  // EXOTIC_SCROLLS+3..11 -> y=24, x advances 8px per slot; frames from
  // `assignIconRect`: PRISIMG 5x7, MYSTENRG 7x5, PASSAGE 5x7, SIREN 7x6,
  // FORESIGHT 7x5, CHALLENGE 7x7, PSIBLAST 5x6, DREAD 5x7, METAMORPH 7x7
  'item:scroll-of-prismatic-image': rect(ITEM_ICONS_ATLAS_URL, 24, 24, 5, 7),
  'item:scroll-of-mystical-energy': rect(ITEM_ICONS_ATLAS_URL, 32, 24, 7, 5),
  'item:scroll-of-passage': rect(ITEM_ICONS_ATLAS_URL, 40, 24, 5, 7),
  'item:scroll-of-sirens-song': rect(ITEM_ICONS_ATLAS_URL, 48, 24, 7, 6),
  'item:scroll-of-foresight': rect(ITEM_ICONS_ATLAS_URL, 56, 24, 7, 5),
  'item:scroll-of-challenge': rect(ITEM_ICONS_ATLAS_URL, 64, 24, 7, 7),
  'item:scroll-of-psionic-blast': rect(ITEM_ICONS_ATLAS_URL, 72, 24, 5, 6),
  'item:scroll-of-dread': rect(ITEM_ICONS_ATLAS_URL, 80, 24, 5, 7),
  'item:scroll-of-metamorphosis': rect(ITEM_ICONS_ATLAS_URL, 88, 24, 7, 7),
  // Icons.SCROLL_TERROR = xy(1,3)+10 = 42; frame 5x7
  'item:scroll-of-terror': rect(ITEM_ICONS_ATLAS_URL, 80, 16, 5, 7),
  // Icons.SCROLL_TRANSMUTE = xy(1,3)+11 = 43; frame 7x7
  'item:scroll-of-transmutation': rect(ITEM_ICONS_ATLAS_URL, 88, 16, 7, 7),
})

/**
 * Ring identity icons, from ItemSpriteSheet.Icons (item_icons.png). Upstream
 * stores these in `Ring.icon`; the world sprite and unidentified slots keep the
 * gem appearance instead, so this table is only for identified item slots.
 */
const RING_IDENTITY: Readonly<Record<string, ItemIcon>> = Object.freeze({
  // Icons.RINGS = xy(1,1) = frame 0: y=0, x = 8 * index.
  // RING_ACCURACY = RINGS+0; frame 7x7
  'item:ring-of-accuracy': rect(ITEM_ICONS_ATLAS_URL, 0, 0, 7, 7),
  // RING_ARCANA = RINGS+1
  'item:ring-of-arcana': rect(ITEM_ICONS_ATLAS_URL, 8, 0, 7, 7),
  // RING_ELEMENTS = RINGS+2
  'item:ring-of-elements': rect(ITEM_ICONS_ATLAS_URL, 16, 0, 7, 7),
  // RING_ENERGY = RINGS+3; frame 7x5
  'item:ring-of-energy': rect(ITEM_ICONS_ATLAS_URL, 24, 0, 7, 5),
  // RING_EVASION = RINGS+4
  'item:ring-of-evasion': rect(ITEM_ICONS_ATLAS_URL, 32, 0, 7, 7),
  // RING_FORCE = RINGS+5; frame 5x6
  'item:ring-of-force': rect(ITEM_ICONS_ATLAS_URL, 40, 0, 5, 6),
  // RING_FUROR = RINGS+6; frame 7x6
  'item:ring-of-furor': rect(ITEM_ICONS_ATLAS_URL, 48, 0, 7, 6),
  // RING_HASTE = RINGS+7; frame 6x6
  'item:ring-of-haste': rect(ITEM_ICONS_ATLAS_URL, 56, 0, 6, 6),
  // RING_MIGHT = RINGS+8
  'item:ring-of-might': rect(ITEM_ICONS_ATLAS_URL, 64, 0, 7, 7),
  // RING_SHARPSHOOT = RINGS+9
  'item:ring-of-sharpshooting': rect(ITEM_ICONS_ATLAS_URL, 72, 0, 7, 7),
  // RING_TENACITY = RINGS+10; frame 6x6
  'item:ring-of-tenacity': rect(ITEM_ICONS_ATLAS_URL, 80, 0, 6, 6),
  // RING_WEALTH = RINGS+11; frame 7x6
  'item:ring-of-wealth': rect(ITEM_ICONS_ATLAS_URL, 88, 0, 7, 6),
})

/** Read-only view of the supported identity icons, for tests/tooling. */
export const IDENTITY_ICONS: Readonly<Record<string, ItemIcon>> = Object.freeze({
  ...POTION_IDENTITY,
  ...SCROLL_IDENTITY,
  ...RING_IDENTITY,
})

/** Potion appearance sprites: POTIONS = xy(1,23), y=352, x=16*i, 12x14. */
export const POTION_APPEARANCES: Readonly<Record<PotionColor, ItemIcon>> = Object.freeze({
  crimson: rect(ITEMS_ATLAS_URL, 0, 352, 12, 14),
  amber: rect(ITEMS_ATLAS_URL, 16, 352, 12, 14),
  golden: rect(ITEMS_ATLAS_URL, 32, 352, 12, 14),
  jade: rect(ITEMS_ATLAS_URL, 48, 352, 12, 14),
  turquoise: rect(ITEMS_ATLAS_URL, 64, 352, 12, 14),
  azure: rect(ITEMS_ATLAS_URL, 80, 352, 12, 14),
  indigo: rect(ITEMS_ATLAS_URL, 96, 352, 12, 14),
  magenta: rect(ITEMS_ATLAS_URL, 112, 352, 12, 14),
  bistre: rect(ITEMS_ATLAS_URL, 128, 352, 12, 14),
  charcoal: rect(ITEMS_ATLAS_URL, 144, 352, 12, 14),
  silver: rect(ITEMS_ATLAS_URL, 160, 352, 12, 14),
  ivory: rect(ITEMS_ATLAS_URL, 176, 352, 12, 14),
})

/** Scroll appearance sprites: SCROLLS = xy(1,20), y=304, x=16*i, 15x14. */
export const SCROLL_APPEARANCES: Readonly<Record<ScrollRune, ItemIcon>> = Object.freeze({
  KAUNAN: rect(ITEMS_ATLAS_URL, 0, 304, 15, 14),
  SOWILO: rect(ITEMS_ATLAS_URL, 16, 304, 15, 14),
  LAGUZ: rect(ITEMS_ATLAS_URL, 32, 304, 15, 14),
  YNGVI: rect(ITEMS_ATLAS_URL, 48, 304, 15, 14),
  GYFU: rect(ITEMS_ATLAS_URL, 64, 304, 15, 14),
  RAIDO: rect(ITEMS_ATLAS_URL, 80, 304, 15, 14),
  ISAZ: rect(ITEMS_ATLAS_URL, 96, 304, 15, 14),
  MANNAZ: rect(ITEMS_ATLAS_URL, 112, 304, 15, 14),
  NAUDIZ: rect(ITEMS_ATLAS_URL, 128, 304, 15, 14),
  BERKANAN: rect(ITEMS_ATLAS_URL, 144, 304, 15, 14),
  ODAL: rect(ITEMS_ATLAS_URL, 160, 304, 15, 14),
  TIWAZ: rect(ITEMS_ATLAS_URL, 176, 304, 15, 14),
})

/**
 * Exotic potion/scroll appearance frames. Upstream `ExoticPotion.reset()` and
 * `ExoticScroll.reset()` add +16 frames to the base class image, which is the
 * next 16px row of the same atlas column (`POTIONS+16`, `SCROLLS+16`).
 */
export const EXOTIC_POTION_APPEARANCES: Readonly<Record<PotionColor, ItemIcon>> = Object.freeze({
  crimson: rect(ITEMS_ATLAS_URL, 0, 368, 12, 14),
  amber: rect(ITEMS_ATLAS_URL, 16, 368, 12, 14),
  golden: rect(ITEMS_ATLAS_URL, 32, 368, 12, 14),
  jade: rect(ITEMS_ATLAS_URL, 48, 368, 12, 14),
  turquoise: rect(ITEMS_ATLAS_URL, 64, 368, 12, 14),
  azure: rect(ITEMS_ATLAS_URL, 80, 368, 12, 14),
  indigo: rect(ITEMS_ATLAS_URL, 96, 368, 12, 14),
  magenta: rect(ITEMS_ATLAS_URL, 112, 368, 12, 14),
  bistre: rect(ITEMS_ATLAS_URL, 128, 368, 12, 14),
  charcoal: rect(ITEMS_ATLAS_URL, 144, 368, 12, 14),
  silver: rect(ITEMS_ATLAS_URL, 160, 368, 12, 14),
  ivory: rect(ITEMS_ATLAS_URL, 176, 368, 12, 14),
})

export const EXOTIC_SCROLL_APPEARANCES: Readonly<Record<ScrollRune, ItemIcon>> = Object.freeze({
  KAUNAN: rect(ITEMS_ATLAS_URL, 0, 320, 15, 14),
  SOWILO: rect(ITEMS_ATLAS_URL, 16, 320, 15, 14),
  LAGUZ: rect(ITEMS_ATLAS_URL, 32, 320, 15, 14),
  YNGVI: rect(ITEMS_ATLAS_URL, 48, 320, 15, 14),
  GYFU: rect(ITEMS_ATLAS_URL, 64, 320, 15, 14),
  RAIDO: rect(ITEMS_ATLAS_URL, 80, 320, 15, 14),
  ISAZ: rect(ITEMS_ATLAS_URL, 96, 320, 15, 14),
  MANNAZ: rect(ITEMS_ATLAS_URL, 112, 320, 15, 14),
  NAUDIZ: rect(ITEMS_ATLAS_URL, 128, 320, 15, 14),
  BERKANAN: rect(ITEMS_ATLAS_URL, 144, 320, 15, 14),
  ODAL: rect(ITEMS_ATLAS_URL, 160, 320, 15, 14),
  TIWAZ: rect(ITEMS_ATLAS_URL, 176, 320, 15, 14),
})

/** Ring gem appearance sprites: RINGS = xy(1,15), y=224, x=16*i, 8x10. */
export const RING_APPEARANCES: Readonly<Record<RingGem, ItemIcon>> = Object.freeze({
  garnet: rect(ITEMS_ATLAS_URL, 0, 224, 8, 10),
  ruby: rect(ITEMS_ATLAS_URL, 16, 224, 8, 10),
  topaz: rect(ITEMS_ATLAS_URL, 32, 224, 8, 10),
  emerald: rect(ITEMS_ATLAS_URL, 48, 224, 8, 10),
  onyx: rect(ITEMS_ATLAS_URL, 64, 224, 8, 10),
  opal: rect(ITEMS_ATLAS_URL, 80, 224, 8, 10),
  tourmaline: rect(ITEMS_ATLAS_URL, 96, 224, 8, 10),
  sapphire: rect(ITEMS_ATLAS_URL, 112, 224, 8, 10),
  amethyst: rect(ITEMS_ATLAS_URL, 128, 224, 8, 10),
  quartz: rect(ITEMS_ATLAS_URL, 144, 224, 8, 10),
  agate: rect(ITEMS_ATLAS_URL, 160, 224, 8, 10),
  diamond: rect(ITEMS_ATLAS_URL, 176, 224, 8, 10),
})

/** Generic holders for unidentified potions/scrolls/rings (PLACEHOLDERS row). */
export const GENERIC_ICONS: Readonly<{ potion: ItemIcon; scroll: ItemIcon; ring: ItemIcon }> = Object.freeze({
  // ItemSpriteSheet.POTION_HOLDER = xy(1,1)+10 = 10; frame 12x14
  potion: rect(ITEMS_ATLAS_URL, 160, 0, 12, 14),
  // ItemSpriteSheet.SCROLL_HOLDER = xy(1,1)+12 = 12; frame 15x14
  scroll: rect(ITEMS_ATLAS_URL, 192, 0, 15, 14),
  // ItemSpriteSheet.RING_HOLDER = xy(1,1)+5 = 5; frame 8x10
  ring: rect(ITEMS_ATLAS_URL, 80, 0, 8, 10),
})

function appearanceIcon(
  appearance: ItemAppearance | null,
  kind?: 'potion' | 'scroll' | 'ring',
): ItemIcon | null {
  if (appearance === null) return null
  if (kind !== undefined && appearance.kind !== kind) return null
  switch (appearance.kind) {
    case 'potion': {
      const table = appearance.exotic === true ? EXOTIC_POTION_APPEARANCES : POTION_APPEARANCES
      return lookup(table, appearance.color) ?? null
    }
    case 'scroll': {
      const table = appearance.exotic === true ? EXOTIC_SCROLL_APPEARANCES : SCROLL_APPEARANCES
      return lookup(table, appearance.rune) ?? null
    }
    case 'ring':
      return lookup(RING_APPEARANCES, appearance.gem) ?? null
    default:
      return null
  }
}

/**
 * Resolve one drawable atlas rect for an item slot (inventory, quickbar, shop,
 * catalog, detail pane).
 *
 * Behaviour:
 * - fixed-sprite items return their ITEM_SPRITES entry regardless of
 *   `identified` (the sprite itself is not a secret);
 * - an identified potion/scroll/ring returns its identity icon (8x8-cell atlas);
 * - an unidentified potion/scroll/ring returns the supplied appearance sprite
 *   if it matches the category, otherwise the generic holder; the identity icon
 *   is unreachable while `identified` is not exactly true;
 * - a null/unknown type id returns the supplied appearance if any, else null
 *   (no prefix/substring inference, no invented identity).
 *
 * Returned objects are frozen and shared; callers must not mutate them.
 */
const REGION_LORE_ICON_DOCUMENTS = Object.freeze([
  'sewers_guard', 'prison_warden', 'caves_explorer', 'city_warlock', 'halls_king',
])

/**
 * `RegionLorePage.equalTo`/`Document.pageSprite`: the world item id is shared,
 * so the journal page component selects the per-document atlas frame.
 */
export function journalPageIconType(typeId: string | undefined, document: unknown): string | undefined {
  if (typeId !== 'item:region-lore-page' || typeof document !== 'string') return typeId
  return REGION_LORE_ICON_DOCUMENTS.includes(document) ? `${typeId}#${document}` : typeId
}

export function itemIcon(request: ItemIconRequest): ItemIcon | null {
  const typeId = request.typeId ?? null
  const identified = request.identified === true
  const appearance = request.appearance ?? null

  if (typeId !== null) {
    const fixed = lookup(ITEM_SPRITES, typeId)
    if (fixed !== undefined) return fixed

    const potion = lookup(POTION_IDENTITY, typeId)
    if (potion !== undefined) {
      return identified ? potion : (appearanceIcon(appearance, 'potion') ?? GENERIC_ICONS.potion)
    }

    const scroll = lookup(SCROLL_IDENTITY, typeId)
    if (scroll !== undefined) {
      return identified ? scroll : (appearanceIcon(appearance, 'scroll') ?? GENERIC_ICONS.scroll)
    }

    const ring = lookup(RING_IDENTITY, typeId)
    if (ring !== undefined) {
      return identified ? ring : (appearanceIcon(appearance, 'ring') ?? GENERIC_ICONS.ring)
    }
  }

  return appearanceIcon(appearance)
}

/**
 * Resolve the *world* sprite for a heap, following `ItemSprite.view(Heap)`.
 *
 * Potions, scrolls and rings always draw their run-level appearance sprite in
 * the world (upstream `Item.image`), even after identification: the identity
 * icon only belongs in item slots. Fixed-sprite/container items are unchanged.
 */
export function worldItemIcon(request: { readonly typeId: string | null | undefined; readonly appearance?: ItemAppearance | null }): ItemIcon | null {
  const typeId = request.typeId ?? null
  const appearance = request.appearance ?? null
  if (typeId !== null) {
    const fixed = lookup(ITEM_SPRITES, typeId)
    if (fixed !== undefined) return fixed
    if (lookup(POTION_IDENTITY, typeId) !== undefined) return appearanceIcon(appearance, 'potion') ?? GENERIC_ICONS.potion
    if (lookup(SCROLL_IDENTITY, typeId) !== undefined) return appearanceIcon(appearance, 'scroll') ?? GENERIC_ICONS.scroll
    if (lookup(RING_IDENTITY, typeId) !== undefined) return appearanceIcon(appearance, 'ring') ?? GENERIC_ICONS.ring
  }
  return appearanceIcon(appearance)
}
