/*
 * WndInfoBuff description projection.
 *
 * `Buff.desc()` is localized with arguments. This module resolves the pinned
 * `actors.buffs.*`/item/plant/spell description key and formats the runtime
 * numbers the text expects (`%s`/`%d`, including positional forms). No Chinese
 * description is duplicated here; `messages.ts` owns the catalog and the
 * explicit fallback list.
 *
 * Pinned sources: actors/buffs/*.java, items/**, plants/**, actors_zh.properties,
 * items_zh.properties, plants_zh.properties (commit 57a4e06...).
 */
import type { JsonObject } from '../../game/contracts'
import { formatJavaString, hasMessage, rawMessage } from './messages'
import { buffMessageBase, type BuffView } from './buff-presentation'

export interface BuffDescriptionContext {
  readonly view: Pick<BuffView, 'name' | 'text' | 'tone'>
  readonly data?: JsonObject
  readonly remainingTurns?: number | null
  /** Battlemage/other state may add a suffix; currently unused. */
  readonly extra?: string
}

function numberValue(data: JsonObject | undefined, keys: readonly string[]): number | null {
  if (!data) return null
  for (const key of keys) {
    const value = data[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return null
}

/** Highest argument index a Java format string consumes. */
function requiredArgCount(format: string): number {
  let required = 0
  let sequential = 0
  let i = 0
  while (i < format.length) {
    if (format[i] !== '%') { i++; continue }
    i++
    if (i >= format.length) break
    if (format[i] === '%' || format[i] === 'n') { i++; continue }
    let digits = ''
    while (i < format.length) {
      const char = format[i]!
      if (char < '0' || char > '9') break
      digits += char
      i++
    }
    if (digits.length > 0 && format[i] === '$') {
      required = Math.max(required, Number(digits))
      i++
    } else {
      while (i < format.length && '-#+ 0,(<'.includes(format[i]!)) i++
      while (i < format.length) {
        const char = format[i]!
        if (char < '0' || char > '9') break
        i++
      }
      if (format[i] === '.') {
        i++
        while (i < format.length) {
          const char = format[i]!
          if (char < '0' || char > '9') break
          i++
        }
      }
      if (i < format.length) i++
      sequential++
      required = Math.max(required, sequential)
    }
  }
  return required
}

/** Java-style `%s`, `%d`, `%1$s`, `%2$d` substitution (kept for callers). */
export function formatBuffText(template: string, args: readonly (number | string | null | undefined)[]): string {
  return formatJavaString(template, args) ?? template
}

function buffArgs(typeId: string, ctx: BuffDescriptionContext): (number | string | null)[] {
  const data = ctx.data
  const time = ctx.remainingTurns ?? numberValue(data, ['left', 'cooldown', 'comboTime'])
  const level = numberValue(data, ['level', 'damage', 'amount', 'boost', 'armor', 'stacks', 'count', 'hp'])
  switch (typeId) {
    case 'buff:adrenaline-surge': return [numberValue(data, ['boost', 'amount', 'level']), time]
    case 'buff:arcane-armor':
    case 'buff:barkskin': return [level, time]
    case 'buff:combo': return [numberValue(data, ['count', 'stacks']), time]
    case 'buff:bleeding': return [numberValue(data, ['damage', 'amount'])]
    case 'buff:chill':
    case 'buff:corrosion': return [time, numberValue(data, ['speed', 'damage'])]
    case 'buff:prismatic-guard': return [numberValue(data, ['hp']), numberValue(data, ['hpMax', 'maxHp', 'ht'])]
    case 'buff:rock-armor': return [numberValue(data, ['armor']), numberValue(data, ['armorMax', 'threshold'])]
    case 'buff:ht-boost': return [numberValue(data, ['boost', 'amount', 'level']), numberValue(data, ['left'])]
    case 'buff:magic-charge': return [numberValue(data, ['level', 'boost']), time]
    case 'buff:barrier': return [numberValue(data, ['shielding', 'amount'])]
    case 'buff:healing': return [numberValue(data, ['next', 'amount']), numberValue(data, ['left'])]
    case 'buff:earthroot-armor': return [level, level]
    case 'buff:sungrass-health': return [numberValue(data, ['left', 'level'])]
    case 'buff:aqua-healing': return [numberValue(data, ['left', 'amount'])]
    default: return [time, level, numberValue(data, ['max', 'ht', 'hpMax'])]
  }
}

/** Format a pinned description key, padding missing args so `%1$d/%2$s` stays readable. */
function formatDescription(key: string, args: readonly (number | string | null)[]): string | null {
  if (!hasMessage(key)) return null
  const format = rawMessage(key)
  if (format === undefined) return null
  const padded = [...args]
  while (padded.length < requiredArgCount(format)) padded.push(0)
  return formatBuffText(format, padded)
}

export function buffDescription(typeId: string, ctx: BuffDescriptionContext): string | null {
  if (typeId === 'buff:hunger') {
    const starving = ctx.view.name.includes('极度')
    const introKey = `actors.buffs.hunger.${starving ? 'desc_intro_starving' : 'desc_intro_hungry'}`
    const intro = formatDescription(introKey, [])
    const body = formatDescription('actors.buffs.hunger.desc', [])
    return [intro, body?.trim()].filter(Boolean).join('\n\n') || null
  }
  if (typeId === 'buff:momentum') {
    const key = ctx.view.name.includes('逸动')
      ? 'actors.buffs.momentum.running_desc'
      : ctx.view.name.includes('恢复')
        ? 'actors.buffs.momentum.resting_desc'
        : 'actors.buffs.momentum.momentum_desc'
    const value = ctx.remainingTurns ?? numberValue(ctx.data, ['left', 'stacks', 'freerunTurns', 'freerunCooldown']) ?? 0
    return formatDescription(key, [value])
  }
  if (typeId === 'buff:warrior-shield') {
    const shielding = Number(ctx.view.text ?? 0)
    if (!Number.isFinite(shielding)) return formatDescription('items.brokenseal$warriorshield.desc_active', [0, 0])
    const positive = shielding > 0
    return formatDescription(
      positive ? 'items.brokenseal$warriorshield.desc_active' : 'items.brokenseal$warriorshield.desc_cooldown',
      positive ? [shielding, 0] : [Math.abs(shielding)],
    )
  }
  const base = buffMessageBase(typeId)
  if (!base) return null
  return formatDescription(`${base}.desc`, buffArgs(typeId, ctx))
}
