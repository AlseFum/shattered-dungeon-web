import type { Cell, LevelTransition, LevelTransitionType } from './contracts'

export type { LevelTransitionType } from './contracts'

export type NormalizedLevelTransition = LevelTransition & {
  readonly type: LevelTransitionType
  readonly destinationType: LevelTransitionType | null
  readonly centerCell: Cell
}

/** Compatibility projection; exact upstream types remain on the transition. */
export function transitionKind(type: LevelTransitionType): LevelTransition['kind'] {
  switch (type) {
    case 'surface':
    case 'regular-entrance': return 'entrance'
    case 'regular-exit': return 'exit'
    case 'branch-entrance':
    case 'branch-exit': return 'branch'
  }
}

/**
 * Regular defaults follow LevelTransition's common constructor. Branch anchors
 * are paired as in the explicit quest-room constructors, for legacy metadata.
 */
export function defaultDestinationType(type: LevelTransitionType): LevelTransitionType | null {
  switch (type) {
    case 'surface': return null
    case 'regular-entrance': return 'regular-exit'
    case 'regular-exit': return 'regular-entrance'
    case 'branch-entrance': return 'branch-exit'
    case 'branch-exit': return 'branch-entrance'
  }
}

/** Recover the source anchor type without inventing depth or branch changes. */
export function sourceTransitionType(transition: LevelTransition, sourceBranch: number): LevelTransitionType {
  if (transition.type !== undefined) return transition.type
  if (transition.destinationDepth === 0) return 'surface'
  switch (transition.kind) {
    case 'entrance': return 'regular-entrance'
    case 'exit': return 'regular-exit'
    case 'branch': return transition.destinationBranch > sourceBranch ? 'branch-exit' : 'branch-entrance'
  }
}

/**
 * Add metadata to an already specified transition. The caller owns destination
 * depth/branch/cell and legacy kind; normalization neither reroutes nor enables
 * transitions. Upstream centerCell is a chosen anchor, not a geometric center.
 */
export function normalizeLevelTransition(transition: LevelTransition, sourceBranch: number): NormalizedLevelTransition {
  const type = sourceTransitionType(transition, sourceBranch)
  const centerCell = transition.centerCell ?? transition.cells[0]
  if (centerCell === undefined) throw new Error('Level transition requires a centerCell or at least one cell')
  return {
    ...transition,
    type,
    destinationType: transition.destinationType === undefined ? defaultDestinationType(type) : transition.destinationType,
    centerCell,
  }
}
