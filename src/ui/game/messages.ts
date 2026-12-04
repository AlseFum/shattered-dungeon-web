/*
 * Upstream messages catalog (zh first).
 *
 * Shattered Pixel Dungeon stores all player-facing strings in Java
 * `.properties` bundles under `core/src/main/assets/messages/<bundle>/`.
 * `Messages.java` resolves `Class + "." + key` to lower case and formats the
 * value with `String.format(locale, ...)`; `RenderedTextBlock` treats `_` (and
 * `**`) as emphasis toggles.
 *
 * This module mirrors the lookup/formatting side of that contract for the Web
 * client:
 *   - parse the pinned Java properties syntax (continuations, escapes, \uXXXX)
 *   - load only the zh bundles at runtime, so the 17 MB `public/assets/messages`
 *     tree is not duplicated into the JS bundle
 *   - support Java format strings (`%s`, `%d`, `%1$s`, `%,d`, `%.2f`, `%%`)
 *   - clean `_emphasis_` markers for plain log text, or render them as `<em>`
 *     through the same convention as `emphasisHtml` in the UI
 *   - missing keys are surfaced as the key itself and recorded once
 *
 * This is presentation infrastructure only. It does not implement game rules
 * and never changes authoritative world state.
 */
import { shallowRef } from 'vue'
import { ITEM_DEFINITIONS_BY_ID } from '../../game/content'

/** `Messages.prop_files` (Messages.java L66-L76), in upstream order. */
export const MESSAGE_BUNDLES = [
  'actors',
  'items',
  'journal',
  'levels',
  'misc',
  'plants',
  'scenes',
  'ui',
  'windows',
] as const

export type MessageBundle = (typeof MESSAGE_BUNDLES)[number]

/** The first implemented locale. `Languages.CHI_SMPL` uses the code `zh`. */
export const DEFAULT_MESSAGE_LOCALE = 'zh'

export type MessageArg = string | number | bigint | boolean | null | undefined
export type MessageArgs = readonly MessageArg[]

/** Grammatical gender slot. The pinned zh bundles have no gender variants. */
export type MessageGender = 'male' | 'female' | 'neutral'

export interface MessageVariantOptions {
  /**
   * Plural count. Upstream zh spells the variants as explicit `_one`/`_many`
   * keys (`items.wands.wand.resin_one`, `...resin_many`); this selects them
   * without letting a caller guess the suffix.
   */
  readonly plural?: number | null
  /** Tries `_male`/`_female` (and `_m`/`_f`) before the base key. */
  readonly gender?: MessageGender | null
}

export interface MessageFormatError {
  readonly key: string
  readonly format: string
  readonly args: MessageArgs
  readonly reason: string
}

/** `fallback` is an explicit Web copy for a key the pinned zh bundle lacks. */
export type MessageRenderStatus = 'ok' | 'fallback' | 'missing' | 'error'

export interface MessageRenderResult {
  readonly text: string
  readonly status: MessageRenderStatus
  /** Pinned key that actually produced the text (alias target or requested key). */
  readonly resolvedKey?: string
}

export interface MessageCatalogOptions {
  readonly locale?: string
  /** Called once per missing key. Defaults to a `console.warn`. */
  readonly onMissing?: (key: string) => void
  readonly onFormatError?: (error: MessageFormatError) => void
}

export interface MessageCatalog {
  readonly locale: string
  has(key: string): boolean
  raw(key: string): string | undefined
  /** Formatted raw text; a missing key renders as the key itself. */
  format(key: string, args?: MessageArgs): string
  /** Formatted text with upstream `_emphasis_` markers removed. */
  text(key: string, args?: MessageArgs): string
  /** Formatted text with `_emphasis_` converted to escaped `<em>`. */
  html(key: string, args?: MessageArgs): string
  /**
   * Raw text (never formatted) with emphasis markers removed. Upstream
   * `Messages.get` only formats when at least one argument is supplied, so
   * descriptions that contain `%` placeholders stay readable.
   */
  textRaw(key: string): string
  /** Raw text with emphasis converted to escaped `<em>`, never formatted. */
  htmlRaw(key: string): string
  /** Format with an explicit status, used by the log projection. */
  result(key: string, args?: MessageArgs): MessageRenderResult
  readonly missingKeys: readonly string[]
  readonly formatErrors: readonly MessageFormatError[]
}

/* -------------------------------------------------------------------------- */
/* Java .properties parsing                                                   */
/* -------------------------------------------------------------------------- */

function hasTrailingContinuation(line: string): boolean {
  let backslashes = 0
  for (let i = line.length - 1; i >= 0 && line[i] === '\\'; i--) backslashes++
  return backslashes % 2 === 1
}

function isPropertyComment(line: string): boolean {
  const trimmed = line.trimStart()
  return trimmed.startsWith('#') || trimmed.startsWith('!')
}

/** Java `.properties` value escapes (`Properties.load`). */
export function unescapePropertyValue(value: string): string {
  let result = ''
  for (let i = 0; i < value.length; i++) {
    const char = value[i]!
    if (char !== '\\') {
      result += char
      continue
    }
    const next = value[i + 1]
    if (next === undefined) break
    i++
    switch (next) {
      case 't': result += '\t'; break
      case 'n': result += '\n'; break
      case 'r': result += '\r'; break
      case 'f': result += '\f'; break
      case 'u': {
        const hex = value.slice(i + 1, i + 5)
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          // Java throws; keep the text visible instead of losing the bundle.
          result += '\\u' + hex
        } else {
          result += String.fromCharCode(parseInt(hex, 16))
          i += 4
        }
        break
      }
      default:
        // `\\`, `\:`, `\=`, `\ `, `\#`, `\!` and unknown escapes all collapse.
        result += next
    }
  }
  return result
}

/**
 * Parse a Java `.properties` file. Keys stay as written (upstream `I18NBundle`
 * lower-cases lookups, and every pinned key is already lower case).
 */
export function parseJavaProperties(source: string): Map<string, string> {
  const text = source.replace(/^\uFEFF/, '')
  const physical = text.split(/\r\n|\r|\n/)
  const properties = new Map<string, string>()
  let index = 0
  while (index < physical.length) {
    let line = physical[index++]!
    if (line.trim().length === 0 || isPropertyComment(line)) continue
    // A logical line continues while it ends in an odd number of backslashes.
    while (hasTrailingContinuation(line)) {
      line = line.slice(0, -1)
      if (index >= physical.length) break
      line += physical[index++]!.replace(/^\s+/, '')
    }

    let split = -1
    for (let i = 0; i < line.length; i++) {
      const char = line[i]!
      if (char === '\\') {
        i++
        continue
      }
      if (char === '=' || char === ':' || char === ' ' || char === '\t' || char === '\f') {
        split = i
        break
      }
    }

    let rawKey: string
    let rawValue: string
    if (split < 0) {
      rawKey = line
      rawValue = ''
    } else {
      rawKey = line.slice(0, split)
      let valueStart = split
      while (valueStart < line.length) {
        const char = line[valueStart]!
        if (char === '=' || char === ':' || char === ' ' || char === '\t' || char === '\f') valueStart++
        else break
      }
      rawValue = line.slice(valueStart)
    }
    const key = unescapePropertyValue(rawKey)
    if (key.length === 0) continue
    properties.set(key, unescapePropertyValue(rawValue))
  }
  return properties
}

/* -------------------------------------------------------------------------- */
/* Java String.format                                                         */
/* -------------------------------------------------------------------------- */

interface FormatSpecifier {
  readonly explicitIndex: number | null
  readonly previous: boolean
  readonly leftAlign: boolean
  readonly zeroPad: boolean
  readonly plusSign: boolean
  readonly spaceSign: boolean
  readonly grouping: boolean
  readonly width: number | null
  readonly precision: number | null
  readonly conversion: string
}

function groupDigits(digits: string): string {
  let result = ''
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) result += ','
    result += digits[i]!
  }
  return result
}

function pad(body: string, spec: FormatSpecifier, numeric: boolean): string {
  if (spec.width === null || body.length >= spec.width) return body
  const count = spec.width - body.length
  if (spec.leftAlign) return body + ' '.repeat(count)
  if (spec.zeroPad && numeric) {
    const sign = body[0] === '-' || body[0] === '+' || body[0] === ' ' ? body[0]! : ''
    const rest = sign ? body.slice(1) : body
    return sign + '0'.repeat(count) + rest
  }
  return ' '.repeat(count) + body
}

function integerBody(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value
  if (typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value)) {
    // Java `%d` rejects Float; JS callers pass integer counts/damage.
    return BigInt(value)
  }
  return null
}

function floatingBody(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return null
}

function applyNumericSign(body: string, negative: boolean, spec: FormatSpecifier): string {
  if (negative) return '-' + body
  if (spec.plusSign) return '+' + body
  if (spec.spaceSign) return ' ' + body
  return body
}

/**
 * Format one conversion. Returns `null` when the spec or argument is invalid;
 * `Messages.format` catches the Java exception and returns the raw string, and
 * callers mirror that fallback.
 */
function convert(spec: FormatSpecifier, value: unknown): string | null {
  switch (spec.conversion) {
    case 's': {
      if (spec.precision !== null && spec.precision < 0) return null
      let body = value === null || value === undefined ? 'null' : String(value)
      if (spec.precision !== null) body = body.slice(0, spec.precision)
      return pad(body, spec, false)
    }
    case 'd': {
      if (spec.precision !== null) return null
      const integer = integerBody(value)
      if (integer === null) return null
      const negative = integer < 0n
      let digits = (negative ? -integer : integer).toString(10)
      if (spec.grouping) digits = groupDigits(digits)
      return pad(applyNumericSign(digits, negative, spec), spec, true)
    }
    case 'f': {
      const number = floatingBody(value)
      if (number === null) return null
      const precision = spec.precision ?? 6
      if (precision < 0) return null
      const negative = number < 0
      const fixed = Math.abs(number).toFixed(precision)
      const dot = fixed.indexOf('.')
      let integerPart = dot < 0 ? fixed : fixed.slice(0, dot)
      const fraction = dot < 0 ? '' : fixed.slice(dot)
      if (spec.grouping) integerPart = groupDigits(integerPart)
      return pad(applyNumericSign(integerPart + fraction, negative, spec), spec, true)
    }
    case 'x':
    case 'X': {
      if (spec.precision !== null) return null
      const integer = integerBody(value)
      if (integer === null) return null
      const negative = integer < 0n
      let digits = (negative ? -integer : integer).toString(16)
      if (spec.conversion === 'X') digits = digits.toUpperCase()
      return pad(applyNumericSign(digits, negative, spec), spec, true)
    }
    case 'o': {
      if (spec.precision !== null) return null
      const integer = integerBody(value)
      if (integer === null) return null
      const negative = integer < 0n
      const digits = (negative ? -integer : integer).toString(8)
      return pad(applyNumericSign(digits, negative, spec), spec, true)
    }
    case 'b':
      return pad(String(Boolean(value)), spec, false)
    case 'c': {
      const body = String(value ?? '')
      if (body.length === 0) return null
      return pad(body.slice(0, 1), spec, false)
    }
    default:
      return null
  }
}

/**
 * A focused port of `java.util.Formatter` for the conversions used by the
 * pinned messages (s, d, f, x, o, b, c, %%, %n). Returns `null` on invalid
 * syntax, missing arguments, or a conversion/argument type mismatch.
 */
export function formatJavaString(format: string, args: MessageArgs = []): string | null {
  let result = ''
  let implicitIndex = 0
  let previousIndex: number | null = null
  let i = 0
  while (i < format.length) {
    const char = format[i]!
    if (char !== '%') {
      result += char
      i++
      continue
    }
    i++
    if (i >= format.length) return null
    if (format[i] === '%') {
      result += '%'
      i++
      continue
    }
    if (format[i] === 'n') {
      result += '\n'
      i++
      continue
    }

    // [argument_index$]
    let explicitIndex: number | null = null
    let digits = ''
    let cursor = i
    while (cursor < format.length && format[cursor]! >= '0' && format[cursor]! <= '9') {
      digits += format[cursor]!
      cursor++
    }
    if (digits.length > 0 && format[cursor] === '$') {
      explicitIndex = Number(digits)
      if (!Number.isSafeInteger(explicitIndex) || explicitIndex < 1) return null
      i = cursor + 1
    }

    // flags
    let leftAlign = false
    let zeroPad = false
    let plusSign = false
    let spaceSign = false
    let grouping = false
    let previous = false
    let scanningFlags = true
    while (scanningFlags && i < format.length) {
      switch (format[i]) {
        case '-': leftAlign = true; i++; break
        case '0': zeroPad = true; i++; break
        case '+': plusSign = true; i++; break
        case ' ': spaceSign = true; i++; break
        case ',': grouping = true; i++; break
        case '(': i++; break
        case '#': i++; break
        case '<': previous = true; i++; break
        default: scanningFlags = false
      }
    }

    // width
    let width: number | null = null
    let widthDigits = ''
    while (i < format.length && format[i]! >= '0' && format[i]! <= '9') {
      widthDigits += format[i]!
      i++
    }
    if (widthDigits.length > 0) width = Number(widthDigits)

    // precision
    let precision: number | null = null
    if (format[i] === '.') {
      i++
      let precisionDigits = ''
      while (i < format.length && format[i]! >= '0' && format[i]! <= '9') {
        precisionDigits += format[i]!
        i++
      }
      precision = precisionDigits.length === 0 ? 0 : Number(precisionDigits)
    }

    if (i >= format.length) return null
    const conversion = format[i]!
    i++

    const spec: FormatSpecifier = {
      explicitIndex,
      previous,
      leftAlign,
      zeroPad,
      plusSign,
      spaceSign,
      grouping,
      width,
      precision,
      conversion,
    }

    let argumentIndex: number
    if (previous) {
      if (previousIndex === null) return null
      argumentIndex = previousIndex
    } else if (explicitIndex !== null) {
      argumentIndex = explicitIndex - 1
      previousIndex = argumentIndex
    } else {
      argumentIndex = implicitIndex++
      previousIndex = argumentIndex
    }
    if (argumentIndex < 0 || argumentIndex >= args.length) return null

    const converted = convert(spec, args[argumentIndex])
    if (converted === null) return null
    result += converted
  }
  return result
}

/* -------------------------------------------------------------------------- */
/* Emphasis markup                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Remove upstream emphasis toggles (`_text_`, `**text**`) for plain text
 * surfaces such as the log list. Unpaired markers are dropped, matching
 * `RenderedTextBlock`'s "markers are never rendered" rule.
 */
export function stripMessageMarkup(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/[_*]/g, '')
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Same visual contract as `emphasisHtml`: escape untrusted text first, then
 * turn `_emphasis_` into `<em>`. Kept local so the message module does not
 * pull the hero-select content graph into every import.
 */
export function messageMarkupToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<em>$1</em>')
    .replace(/_([^_\n]+)_/g, '<em>$1</em>')
    .replace(/[_*]/g, '')
}

/* -------------------------------------------------------------------------- */
/* Key resolution: bundles, aliases, variants and explicit fallbacks          */
/* -------------------------------------------------------------------------- */

/**
 * Top-level namespace -> bundle subdirectory. Upstream keeps all nine files in
 * `assets/messages/<bundle>/<bundle>_<locale>.properties`; a handful of
 * namespaces share a file (`challenges`/`badges` live in `misc`, `tiles` in
 * `levels`).
 */
const NAMESPACE_BUNDLE: Readonly<Record<string, MessageBundle>> = Object.freeze({
  actors: 'actors',
  items: 'items',
  journal: 'journal',
  levels: 'levels',
  tiles: 'levels',
  misc: 'misc',
  challenges: 'misc',
  badges: 'misc',
  plants: 'plants',
  scenes: 'scenes',
  ui: 'ui',
  windows: 'windows',
})

/**
 * Bundle that contains `key`, or `null` when the namespace is not a pinned
 * bundle namespace. Used for diagnostics and partial loading only; lookup itself
 * searches the merged zh map.
 */
export function messageBundleForKey(key: string): MessageBundle | null {
  const dot = key.indexOf('.')
  if (dot <= 0) return null
  return NAMESPACE_BUNDLE[key.slice(0, dot)] ?? null
}

/**
 * Web content/engine keys that never existed upstream, mapped to the exact
 * pinned zh key that holds the same text. Most come from flattened nested-class
 * names (`Bomb.DoubleBomb` -> `bomb$doublebomb`) or from a class that upstream
 * moved into a sub-package (`ScrollOfAntimagic` -> `exotic`).
 */
export const MESSAGE_KEY_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  // `Bomb.DoubleBomb` / `Blandfruit.Chunks` nested classes.
  'items.bombs.doublebomb.name': 'items.bombs.bomb$doublebomb.name',
  'items.bombs.doublebomb.desc': 'items.bombs.bomb$doublebomb.desc',
  'items.food.blandchunks.name': 'items.food.blandfruit$chunks.name',
  'items.food.blandchunks.desc': 'items.food.blandfruit$chunks.desc',
  // Exotic scrolls live in `items.scrolls.exotic`.
  'items.scrolls.scrollofantimagic.name': 'items.scrolls.exotic.scrollofantimagic.name',
  'items.scrolls.scrollofantimagic.desc': 'items.scrolls.exotic.scrollofantimagic.desc',
  'items.scrolls.scrollofdivination.name': 'items.scrolls.exotic.scrollofdivination.name',
  'items.scrolls.scrollofdivination.desc': 'items.scrolls.exotic.scrollofdivination.desc',
  'items.scrolls.scrollofenchantment.name': 'items.scrolls.exotic.scrollofenchantment.name',
  'items.scrolls.scrollofenchantment.desc': 'items.scrolls.exotic.scrollofenchantment.desc',
  'items.scrolls.scrollofpsionicblast.ondeath': 'items.scrolls.exotic.scrollofpsionicblast.ondeath',
  'items.scrolls.scrollofsirenssong.cancel': 'items.scrolls.exotic.scrollofsirenssong.cancel',
  'items.scrolls.scrollofsirenssong.no_target': 'items.scrolls.exotic.scrollofsirenssong.no_target',
  // `InventoryStone` classes live in `items.stones`.
  'items.stoneofblink.name': 'items.stones.stoneofblink.name',
  'items.stoneofblink.desc': 'items.stones.stoneofblink.desc',
  'items.stoneofenchantment.name': 'items.stones.stoneofenchantment.name',
  'items.stoneofenchantment.desc': 'items.stones.stoneofenchantment.desc',
  // Elementals and nested summon classes.
  'actors.mobs.fireelemental.name': 'actors.mobs.elemental$fireelemental.name',
  'actors.mobs.fireelemental.desc': 'actors.mobs.elemental$fireelemental.desc',
  'actors.mobs.frostelemental.name': 'actors.mobs.elemental$frostelemental.name',
  'actors.mobs.frostelemental.desc': 'actors.mobs.elemental$frostelemental.desc',
  'actors.mobs.shockelemental.name': 'actors.mobs.elemental$shockelemental.name',
  'actors.mobs.shockelemental.desc': 'actors.mobs.elemental$shockelemental.desc',
  'actors.mobs.larva.name': 'actors.mobs.yogdzewa$larva.name',
  'actors.mobs.larva.desc': 'actors.mobs.yogdzewa$larva.desc',
  'actors.mobs.mirrorimage.name': 'actors.mobs.npcs.mirrorimage.name',
  'actors.mobs.mirrorimage.desc': 'actors.mobs.npcs.mirrorimage.desc',
  'actors.mobs.necroskeleton.name': 'actors.mobs.necromancer$necroskeleton.name',
  'actors.mobs.necroskeleton.desc': 'actors.mobs.necromancer$necroskeleton.desc',
  'actors.mobs.shamanred.name': 'actors.mobs.shaman.name',
  'actors.mobs.shamanred.desc': 'actors.mobs.shaman.desc',
  'actors.mobs.shamanblue.name': 'actors.mobs.shaman.name',
  'actors.mobs.shamanblue.desc': 'actors.mobs.shaman.desc',
  'actors.mobs.shamaanpurple.name': 'actors.mobs.shaman.name',
  'actors.mobs.shamaanpurple.desc': 'actors.mobs.shaman.desc',
  'actors.mobs.yog.name': 'actors.mobs.yogdzewa.name',
  'actors.mobs.yog.desc': 'actors.mobs.yogdzewa.desc',
  // ComboMove event keys refer to the move's upstream name.
  'actors.buffs.combo$combomove.clobber': 'actors.buffs.combo$combomove.clobber.name',
  'actors.buffs.combo$combomove.slam': 'actors.buffs.combo$combomove.slam.name',
  'actors.buffs.combo$combomove.parry': 'actors.buffs.combo$combomove.parry.name',
  'actors.buffs.combo$combomove.crush': 'actors.buffs.combo$combomove.crush.name',
  'actors.buffs.combo$combomove.fury': 'actors.buffs.combo$combomove.fury.name',
  // Nested artifact buff/subclass keys.
  'items.artifacts.etherealchains.levelup': 'items.artifacts.etherealchains$chainsrecharge.levelup',
  'items.artifacts.talismanofforesight.uneasy': 'items.artifacts.talismanofforesight$foresight.uneasy',
  // Base-class keys (`Potion.shatter`, `Scroll.blinded`, `Hero.leave`).
  'items.potions.shatter': 'items.potions.potion.shatter',
  'items.scrolls.blinded': 'items.scrolls.scroll.blinded',
  'items.scrolls.no_magic': 'items.scrolls.scroll.no_magic',
  'actors.hero.leave': 'actors.hero.hero.leave',
  'actors.hero.abilities.huntress.spirithawk.nospace': 'actors.hero.abilities.huntress.spirithawk.no_space',
  'actors.mobs.shopkeeper.flee': 'actors.mobs.npcs.shopkeeper.flee',
  // `Plant.Seed.desc()` is the shared `Plant.Seed.info` text.
  'plants.blindweed$seed.desc': 'plants.plant$seed.info',
  'plants.earthroot$seed.desc': 'plants.plant$seed.info',
  'plants.fadeleaf$seed.desc': 'plants.plant$seed.info',
  'plants.firebloom$seed.desc': 'plants.plant$seed.info',
  'plants.icecap$seed.desc': 'plants.plant$seed.info',
  'plants.mageroyal$seed.desc': 'plants.plant$seed.info',
  'plants.rotberry$seed.desc': 'plants.plant$seed.info',
  'plants.sorrowmoss$seed.desc': 'plants.plant$seed.info',
  'plants.starflower$seed.desc': 'plants.plant$seed.info',
  'plants.stormvine$seed.desc': 'plants.plant$seed.info',
  'plants.sungrass$seed.desc': 'plants.plant$seed.info',
  'plants.swiftthistle$seed.desc': 'plants.plant$seed.info',
  // Web artifact description; the resolver picks `desc_<level+1>` and appends
  // the equipped/seed sections. Kept here so a bare lookup still resolves.
  'items.artifacts.sandalsofnature.desc': 'items.artifacts.sandalsofnature.desc_1',
})

/**
 * Explicit Web fallbacks. Every key here is absent from the pinned zh bundles
 * (`MESSAGE_KEY_ALIASES` already applied). Two groups:
 *  - synthetic engine/presentation keys (`engine.*`, `hero.*`, `item.pickup`);
 *  - ported Web content whose upstream key is not in the pinned zh file.
 * Log projections and content panels must keep working when the catalog is
 * unavailable, so these strings stay in the client instead of being invented
 * at render time.
 */
export const MESSAGE_FALLBACKS: Readonly<Record<string, string>> = Object.freeze({
  // Synthetic engine log keys (no upstream `GLog` line exists).
  'engine.attack': '一次攻击。',
  'engine.damage': '战斗造成了伤害。',
  'engine.heal': '生命正在恢复。',
  'engine.death': '一个生命倒下了。',
  'engine.item': '物品状态发生变化。',
  'engine.terrain': '周围的地形发生变化。',
  'engine.level': '你进入了新的楼层。',
  'engine.buff': '状态效果发生变化。',
  'hero.wait': '你稍作等待。',
  'hero.move': '你继续向前探索。',
  'hero.dead': '你倒下了。',
  'item.pickup': '你拾起了物品。',
  'level.descend': '你走向更深的地牢。',
  'goo.pump': 'Goo 正在蓄力！',
  // Web reward-selection prompts (the engine reuses WndSadGhost/WndWandmaker
  // confirmation requests; upstream never names these request keys).
  'windows.wndsadghost.select_reward': '从幽灵的遗物中选择一件。',
  'windows.wndwandmaker.select_reward': '选择一把法杖作为报酬。',
  // Summoned/room mobs whose upstream class has no zh name or desc entry.
  'actors.mobs.ward.name': '守护守卫',
  'actors.mobs.ward.desc': '由守护法杖召唤出的魔法守卫，会向附近敌人发射魔法弹。',
  'actors.mobs.rockguardian.name': '岩石守卫',
  'actors.mobs.rockguardian.desc': '由大地法杖召唤出的岩石守卫。',
  'actors.mobs.roseghost.name': '玫瑰幽灵',
  'actors.mobs.roseghost.desc': '由干枯玫瑰召唤出的幽灵盟友。',
  'actors.mobs.sentry.name': '哨兵',
  'actors.mobs.sentry.desc': '守卫房间中的固定哨戒单位，靠近的敌人会被电击。',
  'actors.mobs.yogfist.name': '尤格之拳',
  'actors.mobs.yogripper.name': '尤格开膛魔',
  'actors.mobs.yogripper.desc': '由尤格-德泽瓦生成的恶魔爪牙，会撕咬并吞噬敌人。',
  'actors.mobs.yogeye.name': '尤格邪眼',
  'actors.mobs.yogeye.desc': '由尤格-德泽瓦召唤的恶魔眼魔，会向敌人发射邪能射线。',
  'actors.mobs.yogscorpio.name': '尤格毒蝎',
  'actors.mobs.yogscorpio.desc': '由尤格-德泽瓦召唤的恶魔毒蝎，会以毒刺攻击敌人。',
  'actors.mobs.pylon.desc': '这是一座用于分配区域内机械用电的能量塔。未被激活时无法受到伤害；激活后会顺时针释放电弧，并维持 DM-300 的超载状态。',
  // Plants without zh entries (their fixed text predates the message catalog).
  'plants.dewcatcher.name': '结露草',
  'plants.dewcatcher.desc': '结露草是一种蓄满了魔法露水的奇妙植物。它们想将自己伪装成杂草来避开注意，但其鼓胀的集露苞却出卖了它们。',
  'plants.dewcatcher.warden_desc': '守望者踩踏这株植物不会获得额外效果。',
  'plants.seedpod.name': '种子荚',
  'plants.seedpod.desc': '种子荚是一种会结出其他各类植物种子的魔法植物。它们没有自己的种子，却还是以某种方式传播扩散开了。',
  'plants.seedpod.warden_desc': '守望者踩踏这株植物不会获得额外效果。',
  // Tengu's dart trap has no `levels.traps.*` entry in zh.
  'levels.traps.tengudarttrap.name': '天狗飞镖陷阱',
  'levels.traps.tengudarttrap.desc': '天狗设下的飞镖陷阱，触发后会向目标射出一支飞镖。',
})

/** Keys that only resolve through `MESSAGE_FALLBACKS`, in stable order. */
export const MESSAGE_FALLBACK_KEYS: readonly string[] = Object.freeze(Object.keys(MESSAGE_FALLBACKS))

/** Alias for {@link MESSAGE_FALLBACK_KEYS}: the remaining untranslated list. */
export const UNTRANSLATED_MESSAGE_KEYS: readonly string[] = MESSAGE_FALLBACK_KEYS

export type MessageResolutionSource = 'bundle' | 'alias' | 'fallback' | 'missing'

export interface ResolvedMessageKey {
  /** Key the caller asked for. */
  readonly key: string
  /** Key that produced the text (`key` when it resolves directly). */
  readonly resolvedKey: string
  readonly bundle: MessageBundle | null
  readonly source: MessageResolutionSource
}

/** Candidate keys for a plural/gender lookup, most specific first. */
export function messageVariantKeys(key: string, options: MessageVariantOptions = {}): readonly string[] {
  const candidates: string[] = []
  const plural = options.plural
  if (plural !== null && plural !== undefined && Number.isFinite(plural)) {
    const suffixes = Math.trunc(plural) === 1
      ? ['_one', '_other', '_plural']
      : ['_many', '_other', '_plural']
    for (const suffix of suffixes) candidates.push(`${key}${suffix}`)
  }
  if (options.gender === 'male' || options.gender === 'female') {
    candidates.push(`${key}_${options.gender}`)
    candidates.push(`${key}_${options.gender === 'male' ? 'm' : 'f'}`)
  }
  candidates.push(key)
  return candidates
}

/**
 * Resolve an alias and variant suffixes against the active catalog. Aliases are
 * applied before variant suffixes so `${alias}_many` also resolves.
 */
export function resolveMessageKey(
  key: string,
  options: MessageVariantOptions = {},
  catalog?: MessageCatalog,
): ResolvedMessageKey {
  const lookup = catalog ?? activeCatalog.value
  const alias = MESSAGE_KEY_ALIASES[key]
  const bases = alias === undefined ? [key] : [key, alias]
  for (const base of bases) {
    for (const candidate of messageVariantKeys(base, options)) {
      if (lookup.has(candidate)) {
        return {
          key,
          resolvedKey: candidate,
          bundle: messageBundleForKey(candidate),
          source: base === key ? 'bundle' : 'alias',
        }
      }
    }
  }
  const fallback = MESSAGE_FALLBACKS[key]
  if (fallback !== undefined) {
    return {
      key,
      resolvedKey: key,
      bundle: messageBundleForKey(key),
      source: 'fallback',
    }
  }
  return { key, resolvedKey: key, bundle: messageBundleForKey(key), source: 'missing' }
}

/** True when the pinned zh bundle (directly or via an alias) defines the key. */
export function hasPinnedMessage(key: string, options: MessageVariantOptions = {}): boolean {
  const source = resolveMessageKey(key, options).source
  return source === 'bundle' || source === 'alias'
}

/* -------------------------------------------------------------------------- */
/* Catalog                                                                    */
/* -------------------------------------------------------------------------- */

type PropertySource = ReadonlyMap<string, string> | Readonly<Record<string, string>>

function toMap(source: PropertySource): Map<string, string> {
  return source instanceof Map ? new Map(source) : new Map(Object.entries(source))
}

export function createMessageCatalog(source: PropertySource, options: MessageCatalogOptions = {}): MessageCatalog {
  const values = toMap(source)
  const locale = options.locale ?? DEFAULT_MESSAGE_LOCALE
  const missing = new Set<string>()
  const formatErrors: MessageFormatError[] = []

  const reportMissing = (key: string): void => {
    if (missing.has(key)) return
    missing.add(key)
    if (options.onMissing) options.onMissing(key)
    else console.warn(`[messages] missing ${locale} key: ${key}`)
  }

  const raw = (key: string): string | undefined => {
    const value = values.get(key)
    if (value === undefined || value === '') {
      reportMissing(key)
      return undefined
    }
    return value
  }

  const result = (key: string, args: MessageArgs = []): MessageRenderResult => {
    const format = raw(key)
    if (format === undefined) return { text: key, status: 'missing' }
    // `Messages.get`: only call String.format when the caller passed arguments.
    // Formatting without arguments would throw on natural text such as
    // "护符至少要充能5%才能探查。" or leave descriptions untouched upstream.
    if (args.length === 0 || !format.includes('%')) return { text: format, status: 'ok' }
    const text = formatJavaString(format, args)
    if (text === null) {
      const error: MessageFormatError = {
        key,
        format,
        args,
        reason: `cannot apply ${format} to ${args.length} argument(s)`,
      }
      formatErrors.push(error)
      if (options.onFormatError) options.onFormatError(error)
      else console.warn(`[messages] format error for ${locale}.${key}: ${error.reason}`)
      return { text: format, status: 'error' }
    }
    return { text, status: 'ok' }
  }

  return {
    locale,
    has: (key) => {
      const value = values.get(key)
      return value !== undefined && value !== ''
    },
    raw,
    format: (key, args) => result(key, args).text,
    text: (key, args) => stripMessageMarkup(result(key, args).text),
    html: (key, args) => messageMarkupToHtml(result(key, args).text),
    textRaw: (key) => stripMessageMarkup(raw(key) ?? key),
    htmlRaw: (key) => messageMarkupToHtml(raw(key) ?? key),
    result,
    get missingKeys() {
      return [...missing]
    },
    get formatErrors() {
      return formatErrors
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Runtime loading (zh bundles)                                               */
/* -------------------------------------------------------------------------- */

const FETCHABLE_BUNDLES: readonly MessageBundle[] = MESSAGE_BUNDLES

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
}

/** Path of one pinned bundle, relative to `index.html` (`vite base: './'`). */
export function messageBundleUrl(bundle: MessageBundle, baseUrl: string, locale = DEFAULT_MESSAGE_LOCALE): string {
  return `${normalizeBaseUrl(baseUrl)}assets/messages/${bundle}/${bundle}_${locale}.properties`
}

export interface LoadMessagesOptions {
  readonly locale?: string
  readonly baseUrl?: string
  readonly fetchImpl?: typeof fetch
  readonly onFileError?: (bundle: MessageBundle, error: unknown) => void
  /** Set false when the caller needs to reject a stale out-of-order load. */
  readonly activate?: boolean
}

/** Reactive so content rendered through the helpers below refreshes on a switch. */
const activeCatalog = shallowRef<MessageCatalog>(createMessageCatalog(new Map()))

export function getActiveMessageCatalog(): MessageCatalog {
  return activeCatalog.value
}

export function setActiveMessageCatalog(catalog: MessageCatalog): void {
  activeCatalog.value = catalog
}

export function resetActiveMessageCatalog(): void {
  activeCatalog.value = createMessageCatalog(new Map())
}

const catalogCache = new Map<string, MessageCatalog>()
const loadPromises = new Map<string, Promise<MessageCatalog>>()

/**
 * Fetch and parse the nine bundles for one locale. Results are cached per
 * locale; failures are logged and skipped, so callers still get a catalog
 * (missing keys render as their keys) and the UI fallbacks keep working.
 */
export function loadMessages(options: LoadMessagesOptions = {}): Promise<MessageCatalog> {
  const locale = options.locale ?? DEFAULT_MESSAGE_LOCALE
  const cacheable = options.fetchImpl === undefined && options.baseUrl === undefined
  if (cacheable) {
    const cached = catalogCache.get(locale)
    if (cached) return Promise.resolve(cached)
    const pending = loadPromises.get(locale)
    if (pending) return pending
  }
  const request = loadMessagesUncached(locale, options, cacheable)
  if (cacheable) {
    loadPromises.set(locale, request)
    void request.finally(() => loadPromises.delete(locale))
  }
  return request
}

/** Backwards-compatible alias for the original Simplified Chinese-only loader. */
export function loadZhMessages(options: LoadMessagesOptions = {}): Promise<MessageCatalog> {
  return loadMessages({ ...options, locale: options.locale ?? DEFAULT_MESSAGE_LOCALE })
}

function loadMessagesUncached(
  locale: string,
  options: LoadMessagesOptions,
  cacheable: boolean,
): Promise<MessageCatalog> {
  const envBase = (import.meta as ImportMeta & { readonly env?: { readonly BASE_URL?: string } }).env?.BASE_URL
  const baseUrl = options.baseUrl ?? envBase ?? './'
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined)
  const values = new Map<string, string>()

  if (!fetchImpl) {
    console.warn('[messages] fetch is unavailable; message bundles were not loaded')
    return Promise.resolve(createMessageCatalog(values, { locale }))
  }

  const request = Promise.all(
    FETCHABLE_BUNDLES.map(async (bundle) => {
      const url = messageBundleUrl(bundle, baseUrl, locale)
      try {
        const response = await fetchImpl(url)
        if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
        const parsed = parseJavaProperties(await response.text())
        for (const [key, value] of parsed) values.set(key, value)
      } catch (error) {
        if (options.onFileError) options.onFileError(bundle, error)
        else console.warn(`[messages] failed to load ${url}`, error)
      }
    }),
  ).then(() => {
    const catalog = createMessageCatalog(values, { locale })
    if (cacheable) catalogCache.set(locale, catalog)
    if (options.activate !== false) setActiveMessageCatalog(catalog)
    return catalog
  })
  return request
}

/* -------------------------------------------------------------------------- */
/* Active catalog helpers                                                     */
/* -------------------------------------------------------------------------- */

function activeResolution(key: string, options: MessageVariantOptions = {}): ResolvedMessageKey {
  return resolveMessageKey(key, options, activeCatalog.value)
}

/** True when the key resolves directly, through an alias, or through a fallback. */
export function hasMessage(key: string, options: MessageVariantOptions = {}): boolean {
  return activeResolution(key, options).source !== 'missing'
}

export function rawMessage(key: string): string | undefined {
  const resolution = activeResolution(key)
  if (resolution.source === 'fallback' || resolution.source === 'missing') return undefined
  return activeCatalog.value.raw(resolution.resolvedKey)
}

/** Missing key renders as the key itself (and is recorded once). */
export function formatMessage(key: string, args?: MessageArgs, options?: MessageVariantOptions): string {
  return messageResult(key, args, options).text
}

/** Plain text: format + remove `_emphasis_` markers (falls back explicitly). */
export function messageText(key: string, args?: MessageArgs, options?: MessageVariantOptions): string {
  const resolution = activeResolution(key, options)
  if (resolution.source === 'fallback') return stripMessageMarkup(MESSAGE_FALLBACKS[key]!)
  if (resolution.source === 'missing') {
    activeCatalog.value.raw(key)
    return key
  }
  return activeCatalog.value.text(resolution.resolvedKey, args)
}

/** HTML text: format + escape + `<em>` emphasis (falls back explicitly). */
export function messageHtml(key: string, args?: MessageArgs, options?: MessageVariantOptions): string {
  const resolution = activeResolution(key, options)
  if (resolution.source === 'fallback') return messageMarkupToHtml(MESSAGE_FALLBACKS[key]!)
  if (resolution.source === 'missing') {
    activeCatalog.value.raw(key)
    return messageMarkupToHtml(key)
  }
  return activeCatalog.value.html(resolution.resolvedKey, args)
}

/**
 * Raw (never formatted) text with emphasis stripped. This mirrors plain
 * `Messages.get(key)` when no format arguments are supplied and is what item,
 * mob and buff description panels use so `%` placeholders stay intact.
 */
export function messageRawText(key: string, options?: MessageVariantOptions): string {
  const resolution = activeResolution(key, options)
  if (resolution.source === 'fallback') return stripMessageMarkup(MESSAGE_FALLBACKS[key]!)
  if (resolution.source === 'missing') {
    activeCatalog.value.raw(key)
    return key
  }
  return activeCatalog.value.textRaw(resolution.resolvedKey)
}

/** Raw (never formatted) HTML with emphasis rendered as escaped `<em>`. */
export function messageRawHtml(key: string, options?: MessageVariantOptions): string {
  const resolution = activeResolution(key, options)
  if (resolution.source === 'fallback') return messageMarkupToHtml(MESSAGE_FALLBACKS[key]!)
  if (resolution.source === 'missing') {
    activeCatalog.value.raw(key)
    return messageMarkupToHtml(key)
  }
  return activeCatalog.value.htmlRaw(resolution.resolvedKey)
}

export function messageResult(key: string, args?: MessageArgs, options?: MessageVariantOptions): MessageRenderResult {
  const resolution = activeResolution(key, options)
  if (resolution.source === 'fallback') {
    return { text: MESSAGE_FALLBACKS[key]!, status: 'fallback', resolvedKey: key }
  }
  if (resolution.source === 'missing') {
    // Record the requested key; `raw` already dedupes.
    activeCatalog.value.raw(key)
    return { text: key, status: 'missing', resolvedKey: key }
  }
  const result = activeCatalog.value.result(resolution.resolvedKey, args)
  return { ...result, resolvedKey: resolution.resolvedKey }
}

/** Record a key that has no bundle entry without needing a raw lookup. */
export function reportMissingMessageKey(key: string): void {
  // `raw` records through the catalog's own dedupe set.
  activeCatalog.value.raw(key)
}

/* -------------------------------------------------------------------------- */
/* Argument projection helpers used by the log layer                          */
/* -------------------------------------------------------------------------- */

/** `Ghost`/`Wandmaker`/`DriedRose` use `%s` for `Messages.titleCase(hero.name())`. */
export const HERO_NAME_MESSAGE_KEYS: ReadonlySet<string> = new Set([
  'actors.mobs.npcs.ghost.rat_1',
  'actors.mobs.npcs.ghost.gnoll_1',
  'actors.mobs.npcs.ghost.crab_1',
  'actors.mobs.npcs.imp.cya',
  'actors.mobs.npcs.wandmaker.intro_mage',
  'actors.mobs.npcs.wandmaker.reminder_dust',
  'actors.mobs.npcs.wandmaker.reminder_ember',
  'actors.mobs.npcs.wandmaker.reminder_berry',
  'windows.wndwandmaker.farewell',
  'items.artifacts.driedrose$ghosthero.hello',
])

/** Blacksmith window messages take the current favor as `%d`. */
export const BLACKSMITH_FAVOR_MESSAGE_KEYS: ReadonlySet<string> = new Set([
  'windows.wndblacksmith.cashout_verify',
  'windows.wndblacksmith.harden',
  'windows.wndblacksmith.pickaxe',
  'windows.wndblacksmith.prompt',
  'windows.wndblacksmith.reforge',
  'windows.wndblacksmith.smith',
  'windows.wndblacksmith.upgrade',
])

/** `Recycle` formats the resulting item's name. */
export const ITEM_NAME_MESSAGE_KEYS: ReadonlySet<string> = new Set([
  'items.spells.recycle.recycled',
])

/** Resolve an item display name without leaking unknown-item identity. */
export function messageItemName(typeId: unknown): string {
  if (typeof typeId !== 'string') return '物品'
  const definition = ITEM_DEFINITIONS_BY_ID.get(typeId as `${string}:${string}`)
  return definition?.displayName ?? '物品'
}
