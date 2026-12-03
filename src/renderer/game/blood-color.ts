/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * `CharSprite.blood()` defaults to 0xFFBB0000, and `bloodBurstA` feeds it to
 * `Splash.at(...)`, so melee hits splash the defender's own blood colour. The
 * pinned sprite classes override it for inorganic / elemental mobs:
 *   AcidicSprite 0xFF66FF22, BeeSprite 0xffd500, CrabSprite 0xFFFFEA80,
 *   DM100/200/201/300 0xFFFFFF88, EarthGuardianSprite 0xFF966400,
 *   ElementalSprite Fire 0xFFFFBB33, Frost 0xFF8EE3FF, Shock 0xFFFFFF85,
 *   Chaos 0xFFE3E3E3, GooSprite 0xFF000000, GolemSprite 0xFF80706c,
 *   LarvaSprite 0xbbcc66, PylonSprite 0xFFFFFF88, ScorpioSprite 0xFF44FF22,
 *   SkeletonSprite 0xFFcccccc, SlimeSprite 0xFF88CC44, SpinnerSprite 0xFFBFE5B8,
 *   CrystalWispSprite.Blue 0xFF66B3FF, CrystalGuardian/Spire.Blue 0xFF8EE3FF,
 *   GreatCrabSprite 0xFFFFEA80,
 *   BeeSprite 0xffd500, GhostSprite 0xFFFFFF, RotHeart/RotLasherSprite 0xFF88CC44,
 *   StatueSprite 0xFFcdcdb7, SwarmSprite 0xFF8BA077, TormentedSpiritSprite
 *   0x88BB0000, WraithSprite 0x88000000.
 * The alpha byte matters: wraiths and tormented spirits splash translucent.
 */

/** `CharSprite.blood()`. */
export const DEFAULT_BLOOD = 0xffbb0000

/** `CharSprite.blood()` overrides keyed by renderer sprite sheet (`SPRITE_SHEETS`). */
const BLOOD_BY_SPRITE: Readonly<Record<string, number>> = Object.freeze({
  crab: 0xffffea80,
  'hermit-crab': 0xffffea80,
  'great-crab': 0xffffea80,
  bee: 0xffd500,
  'sad-ghost': 0xffffff,
  'rot-heart': 0xff88cc44,
  'rot-lasher': 0xff88cc44,
  // CrystalWispSprite.Blue / CrystalGuardianSprite.Blue / CrystalSpireSprite.Blue.
  'crystal-wisp': 0xff66b3ff,
  'crystal-guardian': 0xff8ee3ff,
  'crystal-spire': 0xff8ee3ff,
  swarm: 0xff8ba077,
  slime: 0xff88cc44,
  goo: 0xff000000,
  skeleton: 0xffcccccc,
  'necro-skeleton': 0xffcccccc,
  dm100: 0xffffff88,
  dm200: 0xffffff88,
  dm201: 0xffffff88,
  dm300: 0xffffff88,
  pylon: 0xffffff88,
  wraith: 0x88000000,
  'tormented-spirit': 0x88bb0000,
  spinner: 0xffbfe5b8,
  golem: 0xff80706c,
  scorpio: 0xff44ff22,
  acidic: 0xff66ff22,
  larva: 0xbbcc66,
  statue: 0xffcdcdb7,
  guardian: 0xffcdcdb7,
  'fire-elemental': 0xffffbb33,
  'frost-elemental': 0xff8ee3ff,
  'shock-elemental': 0xffffff85,
})

/** `blood()` for a renderer sheet key; unknown sheets keep the base colour. */
export function bloodColor(sprite: string): number {
  return BLOOD_BY_SPRITE[sprite] ?? DEFAULT_BLOOD
}

/** CSS colour for a packed 0xAARRGGBB value (alpha comes from the high byte). */
export function bloodCss(color: number): string {
  const r = (color >> 16) & 0xff, g = (color >> 8) & 0xff, b = color & 0xff
  return `rgba(${r}, ${g}, ${b}, ${((color >>> 24) & 0xff) / 255})`
}