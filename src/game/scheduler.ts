import type { ActorState, SchedulerState } from './contracts'

/** Actor.spendConstant: Java float addition; only the near-zero remainder rounds. */
export function spendTime(time: number, cost: number): number {
  let result = Math.fround(Math.fround(time) + Math.fround(cost))
  if (!Number.isFinite(result)) throw new RangeError('Actor time overflow')
  if (Math.abs(result % 1) < Math.fround(0.001)) result = Math.floor(result + 0.5)
  return result
}

/** Saved Web traversal order breaks equal-time/equal-priority ties. */
export function nextActor(actors: readonly ActorState[], scheduler: SchedulerState): ActorState | null {
  const byId = new Map(actors.map(actor => [actor.id, actor]))
  let selected: ActorState | null = null
  for (const id of scheduler.actorOrder) {
    const actor = byId.get(id)
    if (!actor?.active) continue
    if (!selected || actor.time < selected.time || (actor.time === selected.time && actor.priority > selected.priority)) selected = actor
  }
  return selected
}

export function activateActors(actors: readonly ActorState[], previous: SchedulerState): SchedulerState {
  const ids = new Set(actors.filter(actor => actor.active).map(actor => actor.id))
  const order = previous.actorOrder.filter(id => ids.delete(id))
  return { ...previous, actorOrder: [...order, ...ids], currentActorId: null }
}
