/*
 * Shared presentation for `RankingsScene` rows and `WndRanking` detail.
 *
 * The ranking table and the record-detail window must agree on every derived
 * label (depth, result, score title, gaps), so both read this module instead of
 * each keeping its own copy. Nothing here is authoritative game state: it is a
 * read-only projection of the persisted `RankingRow`.
 */
import type { RankingRow, RankingRunMeta } from '../../adapters/rankings'
import type { RankingFactGapCode } from '../../game/ranking-facts'
import { rankingsCauseText } from './rankings-cause'
import { t, type UiKey } from './i18n'

const HERO_NAME_KEYS: Readonly<Record<string, UiKey>> = Object.freeze({
  warrior: 'heroName.warrior',
  duelist: 'heroName.duelist',
  rogue: 'heroName.rogue',
  huntress: 'heroName.huntress',
  mage: 'heroName.mage',
  cleric: 'heroName.cleric',
})

const GAP_NAME_KEYS: Readonly<Record<RankingFactGapCode, UiKey>> = Object.freeze({
  'statistics-missing': 'rankings.gapStatistics',
  exploration: 'rankings.gapExploration',
  'boss-scores': 'rankings.gapBoss',
  'quest-scores': 'rankings.gapQuest',
  challenges: 'rankings.gapChallenges',
  'item-values': 'rankings.gapItemValues',
  'custom-seed': 'rankings.gapCustomSeed',
  daily: 'rankings.gapDaily',
  'death-cause': 'rankings.gapDeathCause',
  'game-data': 'rankings.gapGameData',
})

// Resolve through `t()` at call time: the catalogs are swapped when the user
// changes the UI language, so module-level strings would freeze the first
// locale for the lifetime of the tab.
export function rankingGapName(code: RankingFactGapCode): string {
  const key = GAP_NAME_KEYS[code]
  return key ? t(key) : code
}

export function rankingHeroName(classId: string): string {
  const key = HERO_NAME_KEYS[classId]
  return key ? t(key) : classId
}

export function rankingRowKey(row: RankingRow): string {
  return row.kind === 'legacy' ? `legacy:${row.record.runId}` : `upstream:${row.record.gameID}`
}

export function rankingDateText(row: RankingRow): string {
  return row.kind === 'legacy' ? row.record.endedAt.slice(0, 10) : (row.record.date || row.meta?.endedAt.slice(0, 10) || '')
}

/**
 * Local timestamp when the record kept one; upstream `record.date` only stores
 * the local date, so a meta-less upstream record falls back to that.
 */
export function rankingTimeText(row: RankingRow): string {
  const raw = row.kind === 'legacy' ? row.record.endedAt : (row.meta?.endedAt ?? null)
  if (!raw) return rankingDateText(row)
  const time = new Date(raw)
  if (Number.isNaN(time.getTime())) return raw
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())} ${pad(time.getHours())}:${pad(time.getMinutes())}`
}

export function rankingDepthText(row: RankingRow): string {
  if (row.kind === 'legacy') return t('rankings.depth', { depth: row.record.depth })
  return row.record.ascending ? t('rankings.depthAscended', { depth: row.record.depth }) : t('rankings.depth', { depth: row.record.depth })
}

export function rankingLevelText(row: RankingRow): number {
  return row.kind === 'legacy' ? row.record.heroLevel : row.record.herolevel
}

export function rankingIsPartial(row: RankingRow): boolean {
  return row.kind === 'upstream' && row.meta !== null && !row.meta.scoreComplete
}

export function rankingIsCustom(row: RankingRow): boolean {
  return row.kind === 'upstream' && row.record.customSeed.length > 0
}

export function rankingIsDaily(row: RankingRow): boolean {
  return row.kind === 'upstream' && row.record.daily
}

export function rankingRowClass(row: RankingRow): string {
  if (row.kind === 'legacy') return row.record.won ? 'rank-win rank-legacy-row' : 'rank-dead rank-legacy-row'
  return row.record.win ? 'rank-win' : 'rank-dead'
}

export function rankingResultText(row: RankingRow): string {
  if (row.kind === 'legacy') return row.record.won ? t('rankings.win') : t('rankings.dead')
  if (row.record.win) return row.record.ascending ? t('rankings.ascended') : t('rankings.win')
  // Web-slice specific: the port can end a run without a terminal hero state.
  if (row.meta?.phaseReason === 'slice-complete') return t('rankings.sliceEnd')
  // `Rankings.Record.desc()` renders the killing class' `rankings_desc` here;
  // a null cause is the upstream `rankings$record.something` line.
  return rankingsCauseText(row.record.cause)
}

export function rankingGapList(meta: Pick<RankingRunMeta, 'gaps'>, affectsScore: boolean): string {
  return [...new Set(meta.gaps.filter(gap => (affectsScore ? gap.affectsScore : !gap.affectsScore)).map(gap => rankingGapName(gap.code)))].join('、')
}

function multiplier(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

/** The `title` of a score cell: the upstream formula plus the missing inputs. */
export function rankingScoreTitle(row: RankingRow): string {
  if (row.kind === 'legacy') {
    return t('rankings.legacyFormula', { depth: row.record.depth, level: row.record.heroLevel, gold: row.record.gold, bosses: row.record.bosses })
  }
  const meta = row.meta
  if (!meta) return t('rankings.metaMissing')
  const score = meta.breakdown
  const formula = t('rankings.formula', {
    progress: score.progressScore, treasure: score.treasureScore, explore: score.exploreScore,
    boss: score.totalBossScore, quest: score.totalQuestScore,
    win: multiplier(score.winMultiplier), challenge: multiplier(score.challengeMultiplier), total: score.totalScore,
  })
  const missing = rankingGapList(meta, true)
  const recordGaps = rankingGapList(meta, false)
  return `${formula}。${meta.scoreComplete ? t('rankings.complete') : t('rankings.incomplete', { missing })}${recordGaps ? t('rankings.recordGaps', { gaps: recordGaps }) : ''}`
}

/** `WndRanking`'s title: the record description, used for the aria-label too. */
export function rankingDetailTitle(row: RankingRow): string {
  // The result already says `升天`; repeating it in the depth (as the row
  // suffix does for narrow screens) would duplicate it in the dialog title.
  const depth = t('rankings.depth', { depth: row.record.depth })
  return `${rankingHeroName(row.record.heroClass)} · ${rankingResultText(row)} · ${depth}`
}
