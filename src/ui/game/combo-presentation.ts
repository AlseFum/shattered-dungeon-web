/**
 * Read-only Gladiator Combo projection for the Web HUD.
 *
 * The authoritative combo state lives in the engine's `buff:combo` actor
 * (`engine:combo` codec, exactly Combo.java's five fields). This module only
 * decodes that state and asks the pinned pure rules in `src/game/gladiator.ts`
 * which moves are legal. It never rolls damage, spends time, or mutates the
 * world; descriptions and requirement labels also come from that same module
 * so the UI cannot drift from Combo.WndCombo.
 */

import type { WorldState } from '../../game/contracts'
import {
  COMBO_MOVES,
  canUseComboMove,
  comboFromSave,
  comboMoveDescription,
  comboMoveSpec,
  comboRequirementLabel,
  highestComboMove,
  type ComboMoveId,
  type ComboState,
} from '../../game/gladiator'

export type { ComboMoveId } from '../../game/gladiator'
export { COMBO_BAD_TARGET_MESSAGE, COMBO_WINDOW_TITLE } from '../../game/gladiator'

export interface ComboMoveView {
  readonly id: ComboMoveId
  readonly name: string
  /** WndCombo's `windows.wndcombo.combo_req` text, e.g. `(2连击)`. */
  readonly requirement: string
  /** ComboMove.desc(count) from the pinned zh messages. */
  readonly description: string
  /** Combo.canUseMove: requirement met and not already used in this combo. */
  readonly available: boolean
  /** Parry is used immediately; all other moves ask for a target. */
  readonly needsTarget: boolean
}

export interface ComboPanelView {
  /** Combo.getComboCount(), the real persisted count. */
  readonly count: number
  /** Combo.getHighestMove(); null before the first move unlocks at 2 combo. */
  readonly highestMove: ComboMoveId | null
  /** All five ComboMove enum entries in upstream order. */
  readonly moves: readonly ComboMoveView[]
}

/** Clicks map to the engine's targetId through the same scene actor cells. */
export type ComboTargetingKind = `combo-${Exclude<ComboMoveId, 'parry'>}`

export interface ComboMoveIntent {
  readonly type: 'combo-move'
  readonly move: ComboMoveId
  /** Omitted for Parry, exactly as Combo.useMove(PARRY) has no CellSelector. */
  readonly targetId?: number
}

function comboStateFor(state: WorldState): ComboState | null {
  const actor = state.actors.find(
    actor =>
      actor.active &&
      actor.typeId === 'buff:combo' &&
      Number(actor.components[0]?.data.targetId) === state.hero.id,
  )
  if (!actor) return null
  try {
    return comboFromSave(actor.components[0]?.data)
  } catch {
    return null
  }
}

function enhancedComboPoints(state: WorldState): number {
  const points = Number(state.hero.talents?.['enhanced-combo'] ?? 0)
  return Number.isSafeInteger(points) && points >= 0 && points <= 3 ? points : 0
}

/**
 * Project the current combo into a WndCombo-shaped view. Returns null when the
 * hero has no Combo buff. A malformed/legacy component is also null rather
 * than guessing a count; the engine remains the only authority.
 */
export function projectComboPanel(state: WorldState | null | undefined): ComboPanelView | null {
  if (!state) return null
  const combo = comboStateFor(state)
  if (!combo) return null
  const talents = { enhancedCombo: enhancedComboPoints(state) }
  const moves = COMBO_MOVES.map(move => {
    const spec = comboMoveSpec(move.id)
    return Object.freeze({
      id: move.id,
      name: spec.name,
      requirement: comboRequirementLabel(spec.comboReq),
      description: comboMoveDescription(combo, move.id, talents),
      available: canUseComboMove(combo, move.id),
      needsTarget: move.id !== 'parry',
    })
  })
  return Object.freeze({
    count: combo.count,
    highestMove: highestComboMove(combo),
    moves: Object.freeze(moves),
  })
}

/** Parry spends its own turn; every other combo move enters cell targeting. */
export function comboMoveNeedsTarget(move: ComboMoveId): boolean {
  return move !== 'parry'
}

export function comboTargetingKind(move: ComboMoveId): ComboTargetingKind | null {
  return move === 'parry' ? null : (`combo-${move}` as ComboTargetingKind)
}

export function comboMoveFromTargetingKind(kind: string | null | undefined): ComboMoveId | null {
  if (!kind?.startsWith('combo-')) return null
  const move = kind.slice('combo-'.length)
  return move === 'clobber' || move === 'slam' || move === 'crush' || move === 'fury' ? move : null
}

/**
 * Build the exact PlayerCommand body. Parry intentionally carries no target,
 * matching `Combo.useMove(PARRY)`; the other moves require a targetId.
 */
export function comboMoveIntent(move: ComboMoveId, targetId?: number): ComboMoveIntent {
  return comboMoveNeedsTarget(move) && targetId !== undefined
    ? { type: 'combo-move', move, targetId }
    : { type: 'combo-move', move }
}
