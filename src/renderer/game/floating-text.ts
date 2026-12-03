/*
 * Pixel Dungeon © 2012–2015 Oleg Dolya
 * Shattered Pixel Dungeon © 2014–2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web presentation, 2026.
 *
 * Port of `effects/FloatingText.java` (the subset fed by combat damage and misses).
 *
 * - `LIFESPAN = 1f`, `DISTANCE = DungeonTilemap.SIZE` (16px): the block rises one
 *   tile over its life and fades only in the last half (`p > 0.5f ? 1 : p * 2`).
 * - `Char.damage` shows `dmg + shielded` with `CharSprite.NEGATIVE` (0xFF0000)
 *   and the 7x8 `effects/text_icons.png` frame for the damage source.
 * - `Char.attack` misses show `enemy.defenseVerb()` with `NEUTRAL` (0xFFFF00):
 *   `dodged` by default, `blocked` for the `def_verb` overrides below. The
 *   invulnerable hit branch shows `invulnerable` in `POSITIVE`.
 * - `push()` keys texts by tile: a new text takes the base slot and nudges every
 *   overlapping text above it by `height + 4`, shortening their remaining life to
 *   `LIFESPAN - numBelow/5` (a fifth of a second per pushed line).
 *
 * The engine has no damage-source class (`content-mobs` records that gap), so
 * every number uses `PHYS_DMG` here instead of upstream's per-source icon.
 */
import type { DomainEvent } from '../../game/contracts'
import type { GameSceneVM } from './scene'

export const TEXT_ICONS_PATH = 'effects/text_icons.png'
export const ICON_WIDTH = 7
export const ICON_HEIGHT = 8
const ICONS_PER_ROW = 18
export const LIFESPAN_MS = 1000
export const RISE_WORLD = 16
/** `RenderedTextBlock` line height for the 9px pixel font. */
export const LINE_WORLD = 9
export const GAP_WORLD = 4

/** `CharSprite` status colours (`DEFAULT`, `POSITIVE`, `NEGATIVE`, `WARNING`, `NEUTRAL`). */
export const STATUS = {
  default: 0xffffff,
  positive: 0x00ff00,
  negative: 0xff0000,
  warning: 0xff8800,
  neutral: 0xffff00,
} as const

/** `FloatingText` icon indices in `text_icons.png`. */
export const ICON = {
  none: -1,
  physical: 0,
  physicalNoBlock: 1,
  magic: 2,
  pick: 3,
  // Debuff damage icons, `FloatingText.java:85-96`.
  hunger: 5,
  burning: 6,
  shocking: 7,
  frost: 8,
  water: 9,
  bleeding: 10,
  toxic: 11,
  corrosion: 12,
  poison: 13,
  ooze: 14,
  deferred: 15,
  healing: 18,
  shielding: 19,
  // `FloatingText.HIT_*` / `MISS_*`: which modifier decided a melee outcome.
  hitWeapon: 36,
  hitArmor: 37,
  hitBless: 38,
  hitHex: 39,
  hitDaze: 40,
  hitAccuracy: 41,
  hitEvasion: 42,
  hitLiquidAgility: 43,
  hitSwordDance: 44,
  hitSurprise: 45,
  hitPreciseAssault: 46,
  hitMomentum: 47,
  missWeapon: 72,
  missArmor: 73,
  missBless: 74,
  missHex: 75,
  missDaze: 76,
  missAccuracy: 77,
  missEvasion: 78,
  missLiquidAgility: 79,
  missDefense: 80,
  missTuft: 81,
  missRun: 82,
} as const

/**
 * `FloatingText.java:111-137`. The engine reports which modifier decided the
 * hit/miss (`src/game/hit-reason.ts`) and this table owns the sprite index.
 */
const HIT_REASON_ICON: ReadonlyMap<string, number> = new Map([
  ['weapon', ICON.hitWeapon], // HIT_WEP
  ['armor', ICON.hitArmor], // HIT_ARM
  ['bless', ICON.hitBless], // HIT_BLS
  ['hex', ICON.hitHex], // HIT_HEX
  ['daze', ICON.hitDaze], // HIT_DAZE
  ['accuracy', ICON.hitAccuracy], // HIT_ACC
  ['evasion', ICON.hitEvasion], // HIT_EVA
  ['liquid-agility', ICON.hitLiquidAgility], // HIT_LIQ
  ['sword-dance', ICON.hitSwordDance], // HIT_DANCE
  ['surprise', ICON.hitSurprise], // HIT_SUPR
  ['precise-assault', ICON.hitPreciseAssault], // HIT_PRES
  ['momentum', ICON.hitMomentum], // HIT_MOMEN
])

const MISS_REASON_ICON: ReadonlyMap<string, number> = new Map([
  ['weapon', ICON.missWeapon], // MISS_WEP
  ['armor', ICON.missArmor], // MISS_ARM
  ['bless', ICON.missBless], // MISS_BLS
  ['hex', ICON.missHex], // MISS_HEX
  ['daze', ICON.missDaze], // MISS_DAZE
  ['accuracy', ICON.missAccuracy], // MISS_ACC
  ['evasion', ICON.missEvasion], // MISS_EVA
  ['liquid-agility', ICON.missLiquidAgility], // MISS_LIQ
  ['defense', ICON.missDefense], // MISS_DEF
  ['tuft', ICON.missTuft], // MISS_TUFT
  ['run', ICON.missRun], // MISS_RUN
])

export interface IconFrame {
  readonly sx: number
  readonly sy: number
  readonly sw: number
  readonly sh: number
}

/** `TextureFilm(text_icons.png, 7, 8)` frame rect. */
export function iconFrame(index: number): IconFrame {
  const col = index % ICONS_PER_ROW
  const row = Math.floor(index / ICONS_PER_ROW)
  return { sx: col * ICON_WIDTH, sy: row * ICON_HEIGHT, sw: ICON_WIDTH, sh: ICON_HEIGHT }
}

/** `Integer.toString(int)` colour as a CSS hex string. */
export function colorCss(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`
}

export interface FloatingSpawn {
  readonly cell: number
  readonly text: string
  readonly color: number
  readonly icon: number
}

interface Entry {
  readonly id: string
  readonly key: number
  readonly cell: number
  readonly text: string
  readonly color: number
  readonly icon: number
  readonly start: number
  /** Remaining life in ms; `push()` may shorten it. */
  life: number
  /** World-px offset above the base slot, set by `push()`. */
  lift: number
}

export interface VisibleText {
  readonly id: string
  readonly cell: number
  readonly text: string
  readonly color: number
  readonly icon: number
  readonly lift: number
  /** Remaining-life alpha, `1` while `p > 0.5f`, else `p * 2`. */
  readonly alpha: number
  readonly elapsed: number
}

/**
 * `Char.java:1026-1058` overwrites the damage icon per damage source class, and
 * our damage events carry the matching source tag. Only sources whose upstream
 * class is unambiguous are listed here.
 */
const DAMAGE_ICON_BY_SOURCE: ReadonlyMap<string, number> = new Map([
  ['item:pickaxe', ICON.pick], // `src instanceof Pickaxe`
  ['buff:burning', ICON.burning], // `src instanceof Burning`
  ['buff:bleeding', ICON.bleeding], // `src instanceof Bleeding`
  ['buff:poison', ICON.poison], // `src instanceof Poison`
  ['trap:geyser', ICON.water], // `src instanceof GeyserTrap`
])

/** `AntiMagic.java:80-137`; these damage numbers use `FloatingText.MAGIC_DMG`. */
const MAGIC_DAMAGE_SOURCES: ReadonlySet<string> = new Set([
  'effect:enemy-magic',
  'effect:dm100-lightning-bolt', // `DM100.LightningBolt`
  'effect:shaman-earthen-bolt', // `Shaman.EarthenBolt`
  'effect:crystal-wisp-light-beam', // `CrystalWisp.LightBeam`
  'effect:warlock-dark-bolt', // `Warlock.DarkBolt`
  'effect:death-gaze', // `Eye.DeathGaze`
  'effect:yog-light-beam', // `YogFist.BrightFist.LightBeam`
  'effect:yog-dark-bolt', // `YogFist.DarkFist.DarkBolt`
  'ability:elemental-blast', // `ElementalBlast`
  'ability:warp-beacon', // `WarpBeacon`
  'item:arcane-bomb', // `ArcaneBomb`
  'item:holy-bomb', // `HolyBomb.HolyDamage`
  'item:scroll-of-retribution', // `ScrollOfRetribution`
  'item:scroll-of-psionic-blast', // `ScrollOfPsionicBlast`
  'item:chalice-of-blood', // `ChaliceOfBlood`
  'trap:disintegration', // `DisintegrationTrap`
  'trap:grim', // `GrimTrap`
  'spell:cleric', // `GuidingLight`/`Sunray`/`HolyLance`/`Smite`/`Judgement`
  'enchant:blazing', // `Blazing`
  'enchant:shocking', // `Shocking`
  'enchant:crystal', // `Crystal`
  'wand:blast-wave', // `WandOfBlastWave`
  'wand:disintegration', // `WandOfDisintegration`
  'wand:fireblast', // `WandOfFireblast`
  'wand:frost', // `WandOfFrost`
  'wand:lightning', // `WandOfLightning`
  'wand:living-earth', // `WandOfLivingEarth`
  'wand:magic-missile', // `WandOfMagicMissile`
  'wand:prismatic-light', // `WandOfPrismaticLight`
  'wand:transfusion', // `WandOfTransfusion`
  'wand:warding', // `WandOfWarding.Ward`
])

/**
 * `Char.java:1079-1090`; these damage numbers use `PHYS_DMG_NO_BLOCK`. Sniper
 * ranged hits set the `noBlock` event fact instead of a source tag.
 */
const NO_BLOCK_DAMAGE_SOURCES: ReadonlySet<string> = new Set([
  'chasm', // `Chasm`
  'buff:life-link', // `LifeLink`
  'effect:spire-spike', // `CrystalSpire.SpireSpike`
  'effect:gnoll-boulder', // `GnollGeomancer.Boulder`
  'effect:gnoll-rockfall', // `GnollGeomancer.GnollRockFall`
  'trap:gnoll-rockfall', // `GnollRockfallTrap`
])

/** `Char.java:1026-1062` icon order: specific class, magic, armour-piercing. */
function damageIconFor(event: DomainEvent, source: string | undefined): number {
  // `Viscosity.DeferedDamage` ticks: hero armour glyph, Dwarf King phase 3 and the
  // Yog fist all defer through that buff, so every tick carries the remaining pool
  // as `deferred` and floats with `FloatingText.DEFERRED` (`Char.java:1056`).
  if (event.data.action === 'glyph-viscosity' || typeof event.data.deferred === 'number') return ICON.deferred
  if (event.data.noBlock === true) return ICON.physicalNoBlock
  const specific = source === undefined ? undefined : DAMAGE_ICON_BY_SOURCE.get(source)
  if (specific !== undefined) return specific
  if (source !== undefined && MAGIC_DAMAGE_SOURCES.has(source)) return ICON.magic
  if (source !== undefined && NO_BLOCK_DAMAGE_SOURCES.has(source)) return ICON.physicalNoBlock
  return ICON.physical
}

/** Upstream `Char.damage` text payload, or null when there is nothing to show. */
export function damageSpawn(event: DomainEvent): { text: string; color: number; icon: number } | null {
  if (event.type !== 'damage') return null
  const amount = event.data.amount
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return null
  const absorbed = event.data.absorbed
  const total = amount + (typeof absorbed === 'number' && Number.isFinite(absorbed) ? absorbed : 0)
  if (total <= 0) return null
  const source = typeof event.data.sourceBuff === 'string' ? event.data.sourceBuff : undefined
  let icon = damageIconFor(event, source)
  // `Char.java:1060-1061`: the reason icon only replaces a plain or no-block
  // physical icon, and the no-block row sits 18 icons below it.
  if (icon === ICON.physical || icon === ICON.physicalNoBlock) {
    const reason = typeof event.data.hitReason === 'string' ? HIT_REASON_ICON.get(event.data.hitReason) : undefined
    if (reason !== undefined) icon = icon === ICON.physicalNoBlock ? reason + 18 : reason
  }
  return { text: String(Math.round(total)), color: STATUS.negative, icon }
}

/**
 * `sprite.showStatusWithIcon(POSITIVE, Integer.toString(n), FloatingText.HEALING)`
 * sites that our engine already reports as a `heal` event with an amount.
 * Everything else (WellFed satiety, AquaBrew, MagicalSleep, vampiric, monk
 * meditation, boss heals) is silent upstream and must stay silent here.
 */
const HEAL_TEXT_ACTIONS: ReadonlySet<string> = new Set([
  'sungrass-heal', // `Sungrass.java:102`
  'hearty-meal', // `Talent.java:593`
  'elemental-strike', // `ElementalStrike.java:283`
  'bless-heal', // `BlessSpell.java:115,124`
  'hallowed-ground-heal', // `HallowedGround.java:149`
  'lay-on-hands-heal', // `LayOnHands.java:122,135`
  'transfusion-blast-heal', // `ElementalBlast.java:349`
  'transfusion-heal', // `WandOfTransfusion.java:105`
  'dewdrop-heal', // `Dewdrop.java:113`
  'succubus-heal', // `Succubus.java:92` (upstream floats the literal "5")
  'succubus-heal-partial', // `Succubus.java:87`
])

/** The same for `FloatingText.SHIELDING`; `buff` events carry the gained amount. */
const SHIELD_TEXT_ACTIONS: ReadonlySet<string> = new Set([
  'aggressive-barrier', // `Hero.java:1476`
  'warrior-shield-activate', // `Char.java:964`
  'liquid-willpower', // `Talent.java:715`
  // `DM300.java:341`: the boss shows the grant, not its cumulative barrier.
  'dm300-barrier',
  'elemental-strike-blocking', // `ElementalStrike.java:272`
  'bless-shield', // `BlessSpell.java:104,121`
  'hallowed-ground-shield', // `HallowedGround.java:144,152`
  'lay-on-hands-shield', // `LayOnHands.java:116,130`
  'reactive-barrier', // `ElementalBlast.java:423`
  'transfusion-blast-shield', // `ElementalBlast.java:352`
  'transfusion-shield', // `WandOfTransfusion.java:99`
  'transfusion-self-shield', // `WandOfTransfusion.java:125`
  'excess-charge', // `Wand.java:485`
  'shield-battery', // `Wand.java:698`
  'backup-barrier', // `Wand.java:734,748`
  'enchant-blocking', // `Blocking.java:57`
  'berserk', // `Berserk.java:204`
  'shielding-dew', // `Dewdrop.java:119`
  'remains-seal-shard', // `SealShard.java:42`
  'death-mark-shield', // `DeathMark.java:201` / `:219`
  'potion-shielding', // `PotionOfShielding.java:49`
  'brute-rage', // `Brute.java:106` / `ArmoredBrute.java:62`
  'succubus-barrier', // `Succubus.java:91`
])

/** Healing over a char: green number with the `HEALING` icon. */
export function healSpawn(event: DomainEvent): { text: string; color: number; icon: number } | null {
  if (event.type !== 'heal') return null
  if (typeof event.data.action !== 'string' || !HEAL_TEXT_ACTIONS.has(event.data.action)) return null
  const amount = event.data.amount
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null
  return { text: String(Math.round(amount)), color: STATUS.positive, icon: ICON.healing }
}

/** Gained barrier over a char: green number with the `SHIELDING` icon. */
export function shieldSpawn(event: DomainEvent): { text: string; color: number; icon: number } | null {
  if (event.type !== 'buff') return null
  if (typeof event.data.action !== 'string' || !SHIELD_TEXT_ACTIONS.has(event.data.action)) return null
  const amount = event.data.amount ?? event.data.shielding
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null
  return { text: String(Math.round(amount)), color: STATUS.positive, icon: ICON.shielding }
}

/**
 * `def_verb` overrides in `assets/messages/actors/actors.properties`; every
 * other char keeps `actors.char.def_verb=dodged`. Keyed by renderer sheet,
 * because the renderer never sees the upstream class name.
 */
const BLOCKED_VERB_SPRITES: ReadonlySet<string> = new Set([
  'blacksmith', 'sheep', 'wandmaker', 'vault-mirror', 'vault-token-door',
  'brute', 'crystal-guardian', 'dm300', 'gnoll-guard', 'golem', 'great-crab',
  'guard', 'hermit-crab', 'monk', 'skeleton', 'slime', 'statue',
])

/** Misses that show no verb upstream: wand blasts, thrown weapons, boss bolts. */
const SILENT_MISS_FLAGS = ['wand', 'thrown', 'shot', 'bolt', 'beam', 'arc'] as const

/** Ranged misses that still show `enemy.defenseVerb()` (zaps, leap, death gaze). */
const VERBED_MISS_FLAGS = ['zap', 'leap', 'deathGaze', 'greatCrabBlock'] as const

/**
 * `Char.attack` miss payload. Melee misses always print the defender's verb;
 * ranges print one only for the `defenseVerb()` call sites ported above.
 */
export function missSpawn(
  event: DomainEvent,
  targetSprite?: string | null,
): { text: string; color: number; icon: number } | null {
  if (event.type !== 'attack' || event.data.hit !== false) return null
  if (event.data.invulnerable === true) {
    return { text: 'invulnerable', color: STATUS.positive, icon: ICON.none }
  }
  if (SILENT_MISS_FLAGS.some(flag => event.data[flag] === true)) return null
  if (event.data.ranged === true && !VERBED_MISS_FLAGS.some(flag => event.data[flag] === true)) return null
  // `Char.java:573-583`: the dodge verb keeps the reason icon when there is one.
  const icon = typeof event.data.missReason === 'string'
    ? MISS_REASON_ICON.get(event.data.missReason) ?? ICON.none
    : ICON.none
  // `Hero.defenseVerb` (`Hero.java:621`): a Combo parry answers with "parried"
  // instead of the default `dodged`; the same text rides the miss event.
  if (event.data.parried === true) return { text: 'parried', color: STATUS.neutral, icon }
  const blocked = event.data.greatCrabBlock === true
    || (typeof targetSprite === 'string' && BLOCKED_VERB_SPRITES.has(targetSprite))
  return { text: blocked ? 'blocked' : 'dodged', color: STATUS.neutral, icon }
}

export class FloatingTextEffects {
  private sceneId: string | null = null
  private seen = new Set<string>()
  private entries: Entry[] = []
  private count = 0

  reset(): void {
    this.sceneId = null
    this.seen.clear()
    this.entries = []
    this.count = 0
  }

  update(scene: GameSceneVM | null, events: readonly DomainEvent[], now: number, enabled: boolean): void {
    if (!enabled) {
      this.reset()
      this.sceneId = scene?.id ?? null
      for (const event of events) this.seen.add(event.id)
      return
    }
    if (!scene) { this.reset(); return }
    if (this.sceneId !== scene.id) {
      this.reset()
      this.sceneId = scene.id
      for (const event of events) this.seen.add(event.id)
      return
    }
    this.prune(now)
    for (const event of events) {
      if (this.seen.has(event.id)) continue
      this.seen.add(event.id)
      if (event.levelId !== scene.id) continue
      const actor = event.targetId === null ? undefined : scene.actors.find(entry => entry.id === event.targetId)
      const cell = actor?.cell ?? event.to ?? null
      if (cell === null || !scene.tiles[cell] || scene.tiles[cell]!.visibility !== 'visible') continue
      const payload = damageSpawn(event) ?? healSpawn(event) ?? shieldSpawn(event)
        ?? missSpawn(event, actor?.sprite)
      if (!payload) continue
      this.spawn({ cell, ...payload }, now)
    }
  }

  /** Add one text at the base slot, pushing older texts of the same tile upward. */
  spawn(spawn: FloatingSpawn, now: number): void {
    const entry: Entry = {
      id: `floating:${this.count++}`,
      key: spawn.cell,
      cell: spawn.cell,
      text: spawn.text,
      color: spawn.color,
      icon: spawn.icon,
      start: now,
      life: LIFESPAN_MS,
      lift: 0,
    }
    // `push()` walks the stack from the newest text upwards. `belowTop` is the
    // current top edge in world px, measured up from the base slot's bottom.
    let belowTop = -LINE_WORLD
    let numBelow = 0
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const above = this.entries[i]!
      if (above.key !== entry.key) continue
      const aboveBottom = -above.lift
      if (aboveBottom + GAP_WORLD <= belowTop) break
      numBelow++
      above.lift = GAP_WORLD - belowTop
      above.life = Math.max(0, Math.min(above.life, LIFESPAN_MS - numBelow * (LIFESPAN_MS / 5)))
      belowTop = -above.lift - LINE_WORLD
    }
    this.entries.push(entry)
  }

  active(now: number): boolean {
    this.prune(now)
    return this.entries.length > 0
  }

  snapshot(now: number): readonly VisibleText[] {
    this.prune(now)
    return this.entries.map(entry => {
      const left = Math.max(0, entry.life - (now - entry.start))
      const p = left / LIFESPAN_MS
      return {
        id: entry.id,
        cell: entry.cell,
        text: entry.text,
        color: entry.color,
        icon: entry.icon,
        lift: entry.lift,
        alpha: p > 0.5 ? 1 : p * 2,
        elapsed: now - entry.start,
      }
    })
  }

  draw(
    ctx: CanvasRenderingContext2D,
    scene: GameSceneVM,
    ox: number,
    oy: number,
    size: number,
    scale: number,
    now: number,
    icons: CanvasImageSource | undefined,
  ): void {
    const texts = this.snapshot(now)
    if (texts.length === 0) return
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    // 9 virtual px at `PixelScene.defaultZoom`-equivalent device scale.
    ctx.font = `${Math.max(1, Math.round(LINE_WORLD * scale))}px PixelDungeon, sans-serif`
    for (const text of texts) {
      const cx = text.cell % scene.width
      const cy = Math.floor(text.cell / scene.width)
      const baseX = ox + (cx + 0.5) * size
      // Sprite top edge: `destinationCenter().y - height()/2` with a 16px sprite.
      const baseBottom = oy + (cy + 0.5) * size - size / 2 - RISE_WORLD * scale * (text.elapsed / LIFESPAN_MS)
      const top = baseBottom - (LINE_WORLD + text.lift) * scale
      const iconWidth = text.icon === ICON.none ? 0 : (ICON_WIDTH - 0.5) * scale
      const textWidth = ctx.measureText(text.text).width
      const left = baseX - (textWidth + iconWidth) / 2
      ctx.globalAlpha = Math.max(0, Math.min(1, text.alpha))
      if (text.icon !== ICON.none && icons) {
        const frame = iconFrame(text.icon)
        ctx.drawImage(icons, frame.sx, frame.sy, frame.sw, frame.sh, left, top, ICON_WIDTH * scale, ICON_HEIGHT * scale)
      }
      ctx.fillStyle = colorCss(text.color)
      ctx.fillText(text.text, left + iconWidth, top)
    }
    ctx.restore()
  }

  private prune(now: number): void {
    this.entries = this.entries.filter(entry => now - entry.start < entry.life)
  }
}