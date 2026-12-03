/*
 * WndInfoTrap projection.
 *
 * Names/descriptions resolve from the pinned `levels/levels_zh.properties`
 * entries (`levels.traps.<class>.name` / `.desc`) instead of duplicating them
 * in the JS bundle. Only the type-id -> upstream class map belongs to the Web
 * port. Unlisted traps fall back to an explicit generic line.
 *
 * Presentation only: no trap rules live here.
 */
import { hasMessage, messageRawText } from './messages'

export interface TrapInfo { readonly name: string; readonly description: string }

/** Web `trap:*` type id -> upstream `levels.traps.<class>` segment. */
const TRAP_CLASS: Readonly<Record<string, string>> = Object.freeze({
  'trap:worn-dart': 'worndarttrap',
  'trap:chilling': 'chillingtrap',
  'trap:toxic': 'toxictrap',
  'trap:ooze': 'oozetrap',
  'trap:shocking': 'shockingtrap',
  'trap:guardian': 'guardiantrap',
  'trap:alarm': 'alarmtrap',
  'trap:teleportation': 'teleportationtrap',
  'trap:burning': 'burningtrap',
  'trap:explosive': 'explosivetrap',
  'trap:summoning': 'summoningtrap',
  'trap:confusion': 'confusiontrap',
  'trap:flock': 'flocktrap',
  'trap:gateway': 'gatewaytrap',
  'trap:poison-dart': 'poisondarttrap',
  'trap:gripping': 'grippingtrap',
  'trap:frost': 'frosttrap',
  'trap:storm': 'stormtrap',
  'trap:weakening': 'weakeningtrap',
  'trap:flashing': 'flashingtrap',
  'trap:blazing': 'blazingtrap',
  'trap:disintegration': 'disintegrationtrap',
  'trap:rockfall': 'rockfalltrap',
  'trap:gnoll-rockfall': 'gnollrockfalltrap',
  'trap:corrosion': 'corrosiontrap',
  'trap:disarming': 'disarmingtrap',
  'trap:cursing': 'cursingtrap',
  'trap:grim': 'grimtrap',
  'trap:warping': 'warpingtrap',
  'trap:pitfall': 'pitfalltrap',
  'trap:geyser': 'geysertrap',
  'trap:distortion': 'distortiontrap',
  'trap:tengu-dart': 'tengudarttrap',
})

const FALLBACK: TrapInfo = Object.freeze({ name: '陷阱', description: '这个陷阱尚未接入固定上游说明。' })

export function trapInfo(typeId: string): TrapInfo {
  const segment = TRAP_CLASS[typeId]
  if (!segment) return FALLBACK
  const nameKey = `levels.traps.${segment}.name`
  const descKey = `levels.traps.${segment}.desc`
  return {
    name: hasMessage(nameKey) ? messageRawText(nameKey) : FALLBACK.name,
    description: hasMessage(descKey) ? messageRawText(descKey) : FALLBACK.description,
  }
}

/** Every trap type the projection knows about (dev/inspection helper). */
export const TRAP_INFO_KEYS: readonly string[] = Object.freeze(Object.keys(TRAP_CLASS))
