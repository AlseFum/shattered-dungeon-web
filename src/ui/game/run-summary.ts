/*
 * Read-only WndScoreBreakdown / run summary projection and the Web equivalent
 * of SPDSettings.victoryNagged.
 *
 * Score facts come from the existing pure `projectRankingFacts` projection; no
 * category is invented. Gaps that make the score partial are surfaced in the
 * window. The victory flag only controls whether WndVictoryCongrats is shown
 * once, matching upstream TitleScene/HeroSelectScene/RankingsScene.
 */
import type { WorldState } from '../../game/contracts'
import { projectRankingFacts, type RankingFactGap, type RankingFactOptions } from '../../game/ranking-facts'
import type { ScoreBreakdown } from '../../game/rankings'

export interface RunSummaryStats {
  readonly heroClass: string
  readonly level: number
  readonly depth: number
  readonly turns: number
  readonly goldCollected: number
  readonly monstersSlain: number
  readonly bossesSlain: number
  readonly itemsCrafted: number
  readonly foodEaten: number
  readonly seed: string
  readonly challenges: number
}

export interface RunSummary {
  readonly stats: RunSummaryStats
  readonly breakdown: ScoreBreakdown
  readonly gaps: readonly RankingFactGap[]
  readonly scoreComplete: boolean
  readonly won: boolean
}

const HERO_CLASS_LABELS: Readonly<Record<string, string>> = Object.freeze({
  warrior: '战士', duelist: '决斗家', mage: '法师', rogue: '盗贼', huntress: '女猎手', cleric: '牧师',
})

export function runSummary(state: WorldState, options: RankingFactOptions = {}): RunSummary {
  const facts = projectRankingFacts(state, options)
  const stats = state.statistics
  return {
    stats: {
      heroClass: HERO_CLASS_LABELS[state.hero.heroClass] ?? state.hero.heroClass,
      level: state.hero.level,
      depth: stats?.deepestFloor ?? Math.max(...state.levels.map(level => level.depth)),
      turns: state.scheduler.now,
      goldCollected: stats?.goldCollected ?? 0,
      monstersSlain: stats?.monstersSlain ?? 0,
      bossesSlain: stats?.bossesSlain ?? 0,
      itemsCrafted: stats?.itemsCrafted ?? 0,
      foodEaten: stats?.foodEaten ?? 0,
      seed: state.seed,
      challenges: facts.breakdown.activeChallenges,
    },
    breakdown: facts.breakdown,
    gaps: facts.gaps,
    scoreComplete: facts.scoreComplete,
    won: facts.score.gameWon,
  }
}

export interface ScoreLine {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly description?: string
  readonly highlight: boolean
}

const numberFormat = new Intl.NumberFormat('zh-CN')

export function scoreBreakdownLines(breakdown: ScoreBreakdown): readonly ScoreLine[] {
  const lines: ScoreLine[] = [
    { id: 'progress', label: '游戏', value: numberFormat.format(breakdown.progressScore), description: '基于最深层数与英雄等级。', highlight: breakdown.progressScore >= 50_000 },
    { id: 'treasure', label: '寻宝', value: numberFormat.format(breakdown.treasureScore), description: '基于收集的金币与随身物品的价值。', highlight: breakdown.treasureScore >= 20_000 },
    { id: 'explore', label: '探索', value: numberFormat.format(breakdown.exploreScore), description: '基于已探索的楼层。遗漏物品、隐藏门道与未解谜题会降低分数。', highlight: breakdown.exploreScore >= 20_000 },
    { id: 'bosses', label: 'Boss战', value: numberFormat.format(breakdown.totalBossScore), description: '基于已击败的Boss。在Boss战中受到可规避的攻击会降低分数。', highlight: breakdown.totalBossScore >= 15_000 },
    { id: 'quests', label: '任务', value: numberFormat.format(breakdown.totalQuestScore), description: '基于已完成的任务。受到可规避的攻击或未完成任务目标会降低分数。', highlight: breakdown.totalQuestScore >= 10_000 },
  ]
  if (breakdown.winMultiplier > 1) {
    lines.push({ id: 'win', label: '通关倍率', value: `${formatMultiplier(breakdown.winMultiplier)}x`, highlight: false })
  }
  if (breakdown.challengeMultiplier > 1) {
    lines.push({ id: 'challenge', label: '挑战倍率', value: `${formatMultiplier(breakdown.challengeMultiplier)}x`, highlight: false })
  }
  lines.push({ id: 'total', label: '总分', value: numberFormat.format(breakdown.totalScore), highlight: false })
  return lines
}

function formatMultiplier(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

export const VICTORY_NAGGED_KEY = 'shattered-dungeon-web:victory-nagged:v1'

export function victoryNagged(): boolean {
  try {
    return globalThis.localStorage?.getItem(VICTORY_NAGGED_KEY) === '1'
  } catch {
    return false
  }
}

export function markVictoryNagged(): void {
  try {
    globalThis.localStorage?.setItem(VICTORY_NAGGED_KEY, '1')
  } catch {
    // Storage may be unavailable; showing the window again is harmless.
  }
}
