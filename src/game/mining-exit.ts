import type { MiningQuestType } from './rooms/mining'

export type MiningExitPlan =
  | { readonly kind: 'transition' }
  | { readonly kind: 'missing-pickaxe'; readonly messageKey: string }
  | { readonly kind: 'confirmation'; readonly messageKeys: readonly string[]; readonly options: readonly ['actors.mobs.npcs.blacksmith.exit_yes', 'actors.mobs.npcs.blacksmith.exit_no'] }

/** MiningLevel.activateTransition. Confirmation acceptance must complete the quest before transitioning. */
export function planMiningExit(input: {
  readonly branchEntrance: boolean
  readonly completed: boolean
  readonly hasPickaxe: boolean
  readonly gold: number
  readonly bossBeaten: boolean
  readonly quest: MiningQuestType
}): MiningExitPlan {
  if (!input.branchEntrance || input.completed) return { kind: 'transition' }
  if (!input.hasPickaxe) return { kind: 'missing-pickaxe', messageKey: 'actors.mobs.npcs.blacksmith.lost_pick' }
  const tier = input.gold < 10 ? 'none' : input.gold < 20 ? 'low' : input.gold < 30 ? 'med' : input.gold < 40 ? 'high' : 'full'
  const messageKeys = [`actors.mobs.npcs.blacksmith.exit_warn_${tier}`]
  if (!input.bossBeaten) messageKeys.push(`actors.mobs.npcs.blacksmith.exit_warn_${input.quest}`)
  return { kind: 'confirmation', messageKeys, options: ['actors.mobs.npcs.blacksmith.exit_yes', 'actors.mobs.npcs.blacksmith.exit_no'] }
}
