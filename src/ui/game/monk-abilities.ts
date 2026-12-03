/**
 * `WndMonkAbilities` row model. The window itself is a plain list of
 * `MonkAbility` buttons: title, then one full-width RedButton per ability whose
 * text is `_名字 (N内力)：_描述`. Rows are enabled by `MonkAbility.usable()`:
 * enough inner energy, plus Flurry's cooldown tracker and Focus's FocusBuff.
 * The numeric damage ranges in the descriptions come from each ability's
 * `desc()` override, so they follow STR and the empowered threshold.
 */
import type { HeroState } from '../../game/contracts'
import { monkEmpoweredOf } from '../../game/monk-energy'
import { hasMessage, messageText, type MessageArgs } from './messages'

export type MonkAbilityId = 'flurry' | 'focus' | 'dash' | 'dragon-kick' | 'meditate'

export interface MonkAbilityRow {
  readonly id: MonkAbilityId
  readonly name: string
  readonly cost: number
  readonly description: string
  readonly enabled: boolean
}

interface AbilitySpec {
  readonly id: MonkAbilityId
  readonly key: string
  readonly cost: number
}

/** `MonkAbility.abilities` order, with the message-key suffix each class uses. */
const ABILITY_SPECS: readonly AbilitySpec[] = [
  { id: 'flurry', key: 'flurry', cost: 1 },
  { id: 'focus', key: 'focus', cost: 2 },
  { id: 'dash', key: 'dash', cost: 3 },
  { id: 'dragon-kick', key: 'dragonkick', cost: 4 },
  { id: 'meditate', key: 'meditate', cost: 5 },
]

const FALLBACK_NAMES: Record<MonkAbilityId, string> = {
  flurry: '空振', focus: '凝神', dash: '登云', 'dragon-kick': '盘龙', meditate: '冥思',
}

function text(key: string, args?: MessageArgs): string | null {
  return hasMessage(key) ? messageText(key, args) : null
}

/** `Flurry.desc()` / `DragonKick.desc()` supply (min multiplier, max damage). */
function descriptionArgs(spec: AbilitySpec, strength: number, empowered: boolean): MessageArgs {
  const bonus = strength - 8
  if (spec.id === 'flurry') return [2, Math.round(1.5 * bonus)]
  if (spec.id === 'dragon-kick') return empowered ? [9, 9 * bonus] : [6, 6 * bonus]
  return []
}

export function monkAbilityRows(
  hero: Pick<HeroState, 'strength' | 'level' | 'talents' | 'innerEnergy' | 'monkFlurryCooldownUntil' | 'monkFocusUntil'>,
  now: number,
): MonkAbilityRow[] {
  const empowered = monkEmpoweredOf(hero)
  const energy = Math.floor(hero.innerEnergy ?? 0)
  return ABILITY_SPECS.map(spec => {
    const base = `actors.buffs.monkenergy$monkability$${spec.key}`
    const name = text(`${base}.name`) ?? FALLBACK_NAMES[spec.id]
    const descKey = empowered ? `${base}.empower_desc` : `${base}.desc`
    const description = text(descKey, descriptionArgs(spec, hero.strength, empowered)) ?? ''
    let usable = energy >= spec.cost
    if (spec.id === 'flurry') usable = usable && (hero.monkFlurryCooldownUntil ?? 0) <= now
    if (spec.id === 'focus') usable = usable && (hero.monkFocusUntil ?? 0) <= now
    return { id: spec.id, name, cost: spec.cost, description, enabled: usable }
  })
}