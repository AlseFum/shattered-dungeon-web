/*
 * `Rankings.Record.desc()` projection (`core/.../Rankings.java:514-527`).
 *
 * Upstream stores the killing `Class` and renders
 * `Messages.get(cause, "rankings_desc", Messages.get(cause, "name"))`; that
 * lookup walks the superclass chain, so e.g. every Bomb subclass resolves
 * `items.bombs.bomb.rankings_desc`, and an unresolved key falls back to
 * `rankings$record.something`.
 *
 * This port stores a source-class tag (see `Antimagic`-style `sourceBuff` ids)
 * instead of a Class. Each tag therefore maps to the `rankings_desc` key of the
 * upstream class that produced the damage. Tags the port invented for damage
 * that upstream attributes to a nested class or to the attacking mob
 * (`effect:warlock-dark-bolt`, `effect:vault-laser`, `ability:*`, `spell:*`)
 * have no faithful key here, so they use the same `something` fallback that
 * upstream uses when no bundle entry resolves.
 *
 * Presentation only: the stored `deathCause` encoding is unchanged.
 */
import { ITEM_DEFINITIONS } from '../../game/content-items'
import { MOB_DEFINITIONS } from '../../game/content-mobs'
import type { ItemDefinition, MobDefinition } from '../../game/content'
import { messageText } from './messages'
import type { MessageArgs } from './messages'
import { trapInfo } from './trap-info'

export type CauseMessageLookup = (key: string, args?: MessageArgs) => string

export interface RankingsCauseDeps {
  /** Defaults to the loaded message catalog (`messages.messageText`). */
  readonly message?: CauseMessageLookup
  /** Defaults to `trapInfo(typeId).name` from the pinned level bundles. */
  readonly trapName?: (typeId: string) => string
}

/** `Record.desc()`'s no-cause fallback, also used for unresolvable classes. */
const SOMETHING_KEY = 'rankings$record.something'
const MOB_FALLBACK_KEY = 'actors.mobs.mob.rankings_desc'
const TRAP_DESC_KEY = 'levels.traps.trap.rankings_desc'
const ITEM_DESC_KEY = 'items.item.rankings_desc'
const WEAPON_ENCHANT_DESC_KEY = 'items.weapon.weapon$enchantment.rankings_desc'
const ARMOR_GLYPH_DESC_KEY = 'items.armor.armor$glyph.rankings_desc'
const BOMB_DESC_KEY = 'items.bombs.bomb.rankings_desc'

/**
 * Nested upstream mob classes whose port name key is flattened, so
 * `<nameKey>.rankings_desc` would miss the real bundle entry.
 */
const MOB_DESC_KEYS: Readonly<Record<string, string>> = Object.freeze({
  'mob:yog': 'actors.mobs.yogdzewa.rankings_desc',
  'mob:larva': 'actors.mobs.yogdzewa$larva.rankings_desc',
  'mob:yog-ripper': 'actors.mobs.yogdzewa$yogripper.rankings_desc',
  'mob:yog-eye': 'actors.mobs.yogdzewa$yogeye.rankings_desc',
  'mob:yog-scorpio': 'actors.mobs.yogdzewa$yogscorpio.rankings_desc',
  'mob:dk-ghoul': 'actors.mobs.dwarfking$dkghoul.rankings_desc',
  'mob:dk-monk': 'actors.mobs.dwarfking$dkmonk.rankings_desc',
  'mob:dk-warlock': 'actors.mobs.dwarfking$dkwarlock.rankings_desc',
  'mob:dk-golem': 'actors.mobs.dwarfking$dkgolem.rankings_desc',
})

/** Damage-over-time buffs with their own upstream `rankings_desc`. */
const BUFF_DESC_KEYS: Readonly<Record<string, string>> = Object.freeze({
  'buff:berserk': 'actors.buffs.berserk.rankings_desc',
  'buff:bleeding': 'actors.buffs.bleeding.rankings_desc',
  'buff:burning': 'actors.buffs.burning.rankings_desc',
  'buff:corrosion': 'actors.buffs.corrosion.rankings_desc',
  // `CorrosionWand` damage is the same `Corrosion` class.
  'buff:corrosion-wand': 'actors.buffs.corrosion.rankings_desc',
  'buff:hunger': 'actors.buffs.hunger.rankings_desc',
  'buff:ooze': 'actors.buffs.ooze.rankings_desc',
  'buff:poison': 'actors.buffs.poison.rankings_desc',
})

/** Non-class-shaped tags with a single upstream `rankings_desc`. */
const DIRECT_DESC_KEYS: Readonly<Record<string, string>> = Object.freeze({
  chasm: 'levels.features.chasm.rankings_desc',
  'glyph-viscosity': 'items.armor.glyphs.viscosity$defereddamage.rankings_desc',
  'blob:electricity': 'actors.blobs.electricity.rankings_desc',
  'blob:toxic-gas': 'actors.blobs.toxicgas.rankings_desc',
})

/** `Bomb` subclasses share `items.bombs.bomb.rankings_desc`. */
const BOMB_IDS: ReadonlySet<string> = new Set(['item:bomb', 'item:arcane-bomb', 'item:holy-bomb'])

const MOB_BY_ID = new Map<string, MobDefinition>(
  Object.values(MOB_DEFINITIONS).map(definition => [definition.id, definition]),
)
const ITEM_BY_ID = new Map<string, ItemDefinition>(
  Object.values(ITEM_DEFINITIONS).map(definition => [definition.id, definition]),
)

/**
 * Upstream `Record.desc()` for a non-winning record, as plain text.
 *
 * `null` cause renders `rankings$record.something`, exactly like
 * `Record.desc()`; the record-metadata gap (`death-cause`) still reports that
 * the encoded cause is missing.
 */
export function rankingsCauseText(cause: string | null, deps: RankingsCauseDeps = {}): string {
  const lookup = deps.message ?? messageText
  const trapName = deps.trapName ?? ((typeId: string) => trapInfo(typeId).name)

  /** Missing keys come back as the key itself; treat that as "not in bundle". */
  const text = (key: string, args?: MessageArgs): string | null => {
    const value = lookup(key, args)
    return value === key ? null : value
  }
  const something = (): string => text(SOMETHING_KEY) ?? SOMETHING_KEY

  if (cause === null) return something()

  const direct = DIRECT_DESC_KEYS[cause]
  if (direct) return text(direct) ?? something()

  if (cause.startsWith('mob:')) {
    const definition = MOB_BY_ID.get(cause)
    if (!definition) return something()
    const descKey = MOB_DESC_KEYS[cause] ?? `${definition.nameKey.replace(/\.name$/, '')}.rankings_desc`
    const own = text(descKey)
    if (own !== null) return own
    const name = text(definition.nameKey) ?? definition.displayName
    return text(MOB_FALLBACK_KEY, [name]) ?? something()
  }

  if (cause.startsWith('trap:')) {
    return text(TRAP_DESC_KEY, [trapName(cause)]) ?? something()
  }

  if (cause.startsWith('buff:')) {
    const descKey = BUFF_DESC_KEYS[cause]
    return descKey ? text(descKey) ?? something() : something()
  }

  if (cause.startsWith('enchant:')) return text(WEAPON_ENCHANT_DESC_KEY) ?? something()
  if (cause.startsWith('glyph:')) return text(ARMOR_GLYPH_DESC_KEY) ?? something()

  if (cause.startsWith('item:')) {
    if (BOMB_IDS.has(cause)) return text(BOMB_DESC_KEY) ?? something()
    const definition = ITEM_BY_ID.get(cause)
    return definition ? text(ITEM_DESC_KEY, [definition.displayName]) ?? something() : something()
  }

  // `wand:<segment>` is this port's tag for a wand class; the content id keeps
  // the same segment (`wand:living-earth` -> `item:wand-of-living-earth`).
  if (cause.startsWith('wand:')) {
    const definition = ITEM_BY_ID.get(`item:wand-of-${cause.slice('wand:'.length)}`)
    return definition ? text(ITEM_DESC_KEY, [definition.displayName]) ?? something() : something()
  }

  return something()
}