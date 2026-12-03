/*
 * Read-only WndJournal.NotesTab quest projection.
 *
 * Upstream Notes stores one Landmark record per quest giver (GHOST, WANDMAKER,
 * TROLL, IMP) and the quest classes keep the details. The Web engine stores the
 * same state in components:
 *   mob components:  quest:sad-ghost   { quest: GhostQuestSave, bossId, score }
 *   map components:  quest:wandmaker   { quest: WandmakerQuestSave, ... }
 *                    quest:blacksmith  { quest: BlacksmithQuestSave, ... }
 *                    quest:imp         { quest: ImpQuestSave, ... }
 *
 * Nothing here mutates state, dispatches a command or consumes random numbers.
 */
import type { ComponentState, ContentId, ItemState, MapState, MobState, WorldState } from '../../game/contracts'
import { GHOST_QUEST_ENEMY_INFO } from '../../game/quest-ghost'
import { ITEM_IDS } from '../../game/content-ids'
import { ITEM_DEFINITIONS_BY_ID } from '../../game/content'

export type QuestStage = 'available' | 'active' | 'ready' | 'completed'

export interface QuestLogEntry {
  readonly id: 'sad-ghost' | 'wandmaker' | 'blacksmith' | 'imp'
  readonly title: string
  readonly npcTypeId: ContentId
  readonly depth: number
  readonly stage: QuestStage
  readonly stageLabel: string
  /** Short line shown in the notes list. */
  readonly objective: string
  /** Full read-only detail body for the quest window. */
  readonly body: string
  readonly reward?: string
}

const STAGE_LABEL: Readonly<Record<QuestStage, string>> = Object.freeze({
  available: '待接取',
  active: '进行中',
  ready: '待交付',
  completed: '已完成',
})

function stageLabel(stage: QuestStage): string {
  return STAGE_LABEL[stage]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function numberField(record: Record<string, unknown>, key: string): number | null {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function boolField(record: Record<string, unknown>, key: string): boolean {
  return record[key] === true
}

function mapDepth(state: WorldState, levelId: string | null): number | null {
  if (!levelId) return null
  return state.levels.find(level => level.id === levelId)?.depth ?? null
}

function component(components: readonly ComponentState[], typeId: string): ComponentState | undefined {
  return components.find(part => part.typeId === typeId)
}

function itemCount(state: WorldState, typeId: string): number {
  return state.items
    .filter((item: ItemState) => item.typeId === typeId
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === state.hero.id)
    .reduce((sum, item) => sum + item.quantity, 0)
}

function itemName(item: ItemState | null | undefined): string | null {
  return item ? ITEM_DEFINITIONS_BY_ID.get(item.typeId)?.displayName ?? item.typeId : null
}

function ghostEntry(state: WorldState): QuestLogEntry | null {
  const ghost = state.mobs.find((mob: MobState) => component(mob.components, 'quest:sad-ghost') !== undefined)
  if (!ghost) return null
  const part = component(ghost.components, 'quest:sad-ghost')!
  const raw = part.data.quest
  if (!isRecord(raw)) return null
  const depth = numberField(raw, 'depth') ?? mapDepth(state, ghost.levelId) ?? 0
  if (!boolField(raw, 'spawned')) {
    // The NPC exists but the quest was not initialized yet; it is still a
    // valid Notes landmark at this depth.
    return {
      id: 'sad-ghost', title: '悲伤幽灵', npcTypeId: ghost.typeId, depth, stage: 'available',
      stageLabel: stageLabel('available'), objective: '与悲伤幽灵交谈，了解它无法安息的原因。',
      body: '这个幽灵几乎不可见。它看起来像是由一片无定形的昏暗光斑和一张悲痛的面孔所组成的。\n\n悲伤幽灵似乎被某种未了的心愿束缚在原地。与它交谈以接受它的请求。',
    }
  }
  const type = numberField(raw, 'type')
  const info = type === 1 || type === 2 || type === 3 ? GHOST_QUEST_ENEMY_INFO[type] : null
  const given = boolField(raw, 'given')
  const processed = boolField(raw, 'processed')
  const completed = processed && !isRecord(raw.weapon) && !isRecord(raw.armor)
  const stage: QuestStage = completed ? 'completed' : !given ? 'available' : processed ? 'ready' : 'active'
  const objective = completed
    ? '悲伤幽灵已经安息。'
    : processed
      ? '回到悲伤幽灵身边，领取遗物。'
    : !given
      ? '与悲伤幽灵交谈，接受它的复仇请求。'
      : info
        ? `击败${info.displayName}，为悲伤幽灵复仇。`
        : '击败悲伤幽灵的仇敌。'
  const rewardName = itemName(isRecord(raw.weapon) ? raw.weapon as unknown as ItemState : null)
    ?? itemName(isRecord(raw.armor) ? raw.armor as unknown as ItemState : null)
  const body = [
    '这个幽灵几乎不可见。它看起来像是由一片无定形的昏暗光斑和一张悲痛的面孔所组成的。',
    `任务目标：${objective}`,
    info ? `仇敌：${info.displayName}（第 ${depth} 层）` : `所在楼层：第 ${depth} 层`,
    completed ? '状态：已完成。悲伤幽灵已经得到了安息。' : processed ? '状态：仇敌已击败，尚未领取奖励。' : given ? '状态：任务已接受。' : '状态：尚未接取。',
    rewardName ? `可选的复仇奖励：${rewardName}（原版会打开奖励选择窗口）。` : '完成后悲伤幽灵会打开奖励选择窗口。',
  ].join('\n\n')
  return {
    id: 'sad-ghost', title: '悲伤幽灵', npcTypeId: ghost.typeId, depth, stage, stageLabel: stageLabel(stage),
    objective, body, ...(rewardName ? { reward: rewardName } : {}),
  }
}

const WANDMAKER_QUEST_ITEM: Readonly<Record<number, { readonly typeId: string; readonly name: string }>> = Object.freeze({
  1: Object.freeze({ typeId: ITEM_IDS.corpseDust, name: '尸尘' }),
  2: Object.freeze({ typeId: ITEM_IDS.embers, name: '余烬' }),
  3: Object.freeze({ typeId: ITEM_IDS.rotberrySeed, name: '腐莓种子' }),
})

function mapQuest(state: WorldState, kind: 'wandmaker' | 'blacksmith' | 'imp'): { level: MapState; quest: Record<string, unknown> } | null {
  const typeId = `quest:${kind}` as ContentId
  for (const level of state.levels) {
    const part = component(level.components, typeId)
    if (!part) continue
    const raw = part.data.quest
    if (!isRecord(raw)) continue
    return { level, quest: raw }
  }
  return null
}

function wandmakerEntry(state: WorldState): QuestLogEntry | null {
  const found = mapQuest(state, 'wandmaker')
  if (!found) return null
  const { level, quest } = found
  const type = numberField(quest, 'type')
  const item = type !== null ? WANDMAKER_QUEST_ITEM[type] : undefined
  const given = boolField(quest, 'given')
  const carried = item ? itemCount(state, item.typeId) : 0
  const wand1 = isRecord(quest.wand1) ? quest.wand1 : null
  const wand2 = isRecord(quest.wand2) ? quest.wand2 : null
  const completed = given && wand1 === null && wand2 === null && carried === 0
  const stage: QuestStage = completed ? 'completed' : !given ? 'available' : carried > 0 ? 'ready' : 'active'
  const objective = completed
    ? '老杖匠的委托已经完成。'
    : !given
      ? '与老杖匠交谈并接受委托。'
      : item
        ? carried > 0 ? `将${item.name}交给老杖匠。` : `寻找${item.name}。`
        : '完成老杖匠的委托。'
  const wandNames = [wand1, wand2].filter((value): value is Record<string, unknown> => value !== null).map(value => ITEM_DEFINITIONS_BY_ID.get(String(value.typeId) as ContentId)?.displayName ?? '法杖')
  const body = [
    '这位精神矍铄的老先生神情有些困扰。他周身有着魔法屏障的保护。',
    `任务目标：${objective}`,
    `所在楼层：第 ${level.depth} 层`,
    item ? `任务物品：${item.name}${carried > 0 ? `（已持有 ${carried}）` : '（尚未持有）'}` : '任务物品：未记录',
    wandNames.length ? `完成后可选报酬：${wandNames.join('、')}（原版会打开两根法杖的选择窗口）。` : '完成后老杖匠会提供法杖作为报酬。',
  ].join('\n\n')
  return {
    id: 'wandmaker', title: '老杖匠', npcTypeId: 'mob:wandmaker', depth: level.depth, stage,
    stageLabel: stageLabel(stage), objective, body,
  }
}

function blacksmithEntry(state: WorldState): QuestLogEntry | null {
  const found = mapQuest(state, 'blacksmith')
  if (!found) return null
  const { level, quest } = found
  const given = boolField(quest, 'given')
  const bossBeaten = boolField(quest, 'bossBeaten')
  const completed = boolField(quest, 'completed')
  const favor = numberField(quest, 'favor') ?? 0
  const stage: QuestStage = completed ? 'completed' : !given ? 'available' : bossBeaten ? 'ready' : 'active'
  const objective = completed
    ? '巨魔铁匠的委托已经完成。'
    : !given
      ? '与巨魔铁匠交谈并接受委托。'
      : bossBeaten
        ? '回到巨魔铁匠处交付暗金并领取人情奖励。'
        : '在洞穴中开采暗金矿，再交给巨魔铁匠；矿井分支与首领尚未实现。'
  const body = [
    '这个巨魔铁匠看起来和任何其他巨魔一样：又高又瘦，皮肤的色泽和纹理都像是石头。这位巨魔铁匠正捏着一把与其体形极其不符的小锤子不停地修修补补。',
    `任务目标：${objective}`,
    `所在楼层：第 ${level.depth} 层`,
    `当前人情：${favor}`,
  ].join('\n\n')
  return {
    id: 'blacksmith', title: '巨魔铁匠', npcTypeId: 'mob:blacksmith', depth: level.depth, stage,
    stageLabel: stageLabel(stage), objective, body,
  }
}

function impEntry(state: WorldState): QuestLogEntry | null {
  const found = mapQuest(state, 'imp')
  if (!found) return null
  const { level, quest } = found
  const given = boolField(quest, 'given')
  const completed = boolField(quest, 'completed')
  const oldQuest = boolField(quest, 'oldQuest')
  if (!oldQuest) {
    const hasStatue = itemCount(state, 'item:imp-statue') > 0
    const current = state.levels.find(l => l.id === state.currentLevelId)
    const inVault = current?.typeId === 'level:vault' && current.branch === 1
    const stage: QuestStage = completed ? 'completed' : !given ? 'available' : hasStatue ? 'ready' : 'active'
    const objective = completed
      ? '野心小鬼的委托已经完成。'
      : !given
        ? '与野心小鬼交谈并接受委托。'
        : hasStatue
          ? '已取得黑曜石雕像，使用逃脱棱晶离开宝库。'
          : inVault
            ? '探索宝库，取得黑曜石雕像，并用逃脱棱晶离开。'
            : '进入野心小鬼开启的宝库（第 ' + level.depth + ' 层下方）。'
    const rewards = Array.isArray(quest.rewardOptions) ? quest.rewardOptions.length : 0
    const body = [
      '这个红色的小东西看起来像个小恶魔。小恶魔是一种低等恶魔，力量不强但头脑精明。',
      `任务目标：${objective}`,
      `所在楼层：第 ${level.depth} 层`,
      '宝库入口是野心小鬼房间中央的传送门；进入后装备会被暂时保管，只能使用宝库中找到的物资。',
      '取得黑曜石雕像后，使用逃脱棱晶离开宝库；最终房的宝座上还有可选奖励。',
      rewards > 0 ? `可选宝库奖励：${rewards} 件（黑曜石雕像之外还可带走一件）。` : '宝库奖励尚未生成。',
    ].join('\n\n')
    return {
      id: 'imp', title: '野心小鬼', npcTypeId: 'mob:imp', depth: level.depth, stage,
      stageLabel: stageLabel(stage), objective, body,
    }
  }
  const alternative = boolField(quest, 'alternative')
  const required = alternative ? 5 : 4
  const tokens = itemCount(state, ITEM_IDS.dwarfToken)
  const stage: QuestStage = completed ? 'completed' : !given ? 'available' : tokens >= required ? 'ready' : 'active'
  const objective = completed
    ? '野心小鬼的委托已经完成。'
    : !given
      ? '与野心小鬼交谈并接受委托。'
      : tokens >= required
        ? `将 ${required} 枚矮人代币交给野心小鬼。`
        : `收集 ${required} 枚矮人代币（当前 ${tokens} 枚）。`
  const body = [
    '这个红色的小东西看起来像个小恶魔。小恶魔是一种低等恶魔，力量不强但头脑精明。\n\n在古老的民间故事中，恶魔常常被描述为来自异世界的旅者。你仅仅是如是听闻过，从未见过能证明它们真正存在的证据，不过你面前的这位小恶魔貌似货真价实，而且还挺乐意见到你的。',
    `任务目标：${objective}`,
    `所在楼层：第 ${level.depth} 层`,
    alternative ? '本次任务需要击败 5 名武僧并取得其代币。' : '本次任务需要击败 4 名魔像并取得其代币。',
  ].join('\n\n')
  return {
    id: 'imp', title: '野心小鬼', npcTypeId: 'mob:imp', depth: level.depth, stage,
    stageLabel: stageLabel(stage), objective, body,
  }
}

/** All quests recorded in this run, newest/highest depth first like Notes. */
export function questLogEntries(state: WorldState | null | undefined): readonly QuestLogEntry[] {
  if (!state) return []
  return [ghostEntry(state), wandmakerEntry(state), blacksmithEntry(state), impEntry(state)]
    .filter((entry): entry is QuestLogEntry => entry !== null)
    .sort((a, b) => b.depth - a.depth)
}

/** Quest giver landmarks for the current floor (WndJournal NotesTab). */
export function currentFloorQuestLandmarks(state: WorldState | null | undefined): readonly string[] {
  if (!state) return []
  const current = state.levels.find(level => level.id === state.currentLevelId)
  if (!current) return []
  return questLogEntries(state).filter(entry => entry.depth === current.depth).map(entry => entry.title)
}
