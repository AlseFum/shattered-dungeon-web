/** Fixed upstream NPC dialogue lines for the ported NPC subset. */
export function ratKingWakeDialogue(): string {
  return '我可不是在睡觉！'
}

export function ratKingCrownDialogue(): string {
  return '哇，那个皇冠是要给本王的吗！？它看上去比我的皇冠更闪更亮，那我就好心好意地接受了！\n\n当然，我堂堂鼠王也不会白拿的。作为交换，本王能赐你一项配得上“英雄”之称的强大能力！怎么样？要不要？'
}

export function ratKingDialogue(): string {
  return '你这是想干什么？我可没时间管这些破事。我的王国可不会自己运转下去！'
}

/** Sheep.LINE_KEYS = {"Baa!", "Baa?", "Baa.", "Baa..."}. */
export const SHEEP_LINES = ['Baa!', 'Baa?', 'Baa.', 'Baa...'] as const

export function sheepDialogue(index: number): string {
  return SHEEP_LINES[Math.abs(index) % SHEEP_LINES.length]!
}
