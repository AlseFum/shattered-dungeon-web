/*
 * Pure projection of `Ghost.Quest.completed()` from saved mob components.
 *
 * The engine keeps the Sad Ghost's quest codec on the (possibly inactive) mob
 * record. Both the UI action projection and floor generation need the same
 * answer, so the scan lives next to the rose model rather than being duplicated.
 */
import type { MobState } from './contracts'
import { GHOST_QUEST_COMPONENT } from './engine-constants'
import { roseQuestRecordCompleted, type RoseQuestRecord } from './artifact-spellbook-rose'

/** True when any saved mob carries a completed Sad Ghost quest record. */
export function roseQuestCompletedFromMobs(mobs: readonly MobState[]): boolean {
  return mobs.some(mob => roseQuestRecordCompleted(
    mob.components.find(component => component.typeId === GHOST_QUEST_COMPONENT)?.data.quest as RoseQuestRecord | null | undefined,
  ))
}
