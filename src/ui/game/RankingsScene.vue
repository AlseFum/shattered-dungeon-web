<script setup lang="ts">
/*
 * Local RankingsScene port. Upstream `scenes/RankingsScene.java` renders
 * `Rankings.INSTANCE.records`; this port shows the same 11-row upstream table
 * plus preserved pre-v2 Web-slice records.
 *
 * Scores are produced by `Rankings.calculateScore()` through the adapter. The
 * Statistics sources this port does not have (exploration, boss, quest,
 * challenge) are listed on each row's score title; rows with a partial score
 * carry a dagger and the page never calls the result a complete score.
 */
import { computed, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import WindowIcon from './WindowIcon.vue'
import { rankingsCauseText } from './rankings-cause'
import { interfaceIcon } from './window-icons'
import type { DailyHistoryView, RankingRow } from '../../adapters/rankings'
import type { RankingFactGapCode } from '../../game/ranking-facts'
import { dailyDateText } from '../../game/daily'

const props = defineProps<{ rows: readonly RankingRow[]; daily: DailyHistoryView; autoDailies: boolean; motion: boolean }>()
const emit = defineEmits<{ back: []; clear: [] }>()
/** `RankingsScene.calendar` opens `WndDailies`; the daily-run flow opens it on entry. */
const dailiesOpen = ref(props.autoDailies)
const latestOpen = ref(false)
const calendarIcon = interfaceIcon('calendar')
/** `WndDailies` iterates the reversed `dailyScoreHistory`. */
const dailyRows = computed(() => [...props.daily.history].reverse())

const heroNames: Record<string, string> = { warrior: '战士', duelist: '决斗者', rogue: '盗贼', huntress: '女猎手', mage: '法师', cleric: '牧师' }
const gapNames: Record<RankingFactGapCode, string> = {
  'statistics-missing': 'Statistics 统计',
  exploration: '探索度',
  'boss-scores': 'Boss 分',
  'quest-scores': '任务分',
  challenges: '挑战',
  'item-values': '物品价值',
  'custom-seed': '自定义种子标记',
  daily: '每日模式标记',
  'death-cause': '死因',
  'game-data': '回放存档',
}

function heroName(row: RankingRow): string { return heroNames[row.record.heroClass] ?? row.record.heroClass }
function rowKey(row: RankingRow): string { return row.kind === 'legacy' ? `legacy:${row.record.runId}` : `upstream:${row.record.gameID}` }
function dateText(row: RankingRow): string { return row.kind === 'legacy' ? row.record.endedAt.slice(0, 10) : (row.record.date || row.meta?.endedAt.slice(0, 10) || '') }
function depthText(row: RankingRow): string {
  if (row.kind === 'legacy') return `第 ${row.record.depth} 层`
  return row.record.ascending ? `第 ${row.record.depth} 层（升天）` : `第 ${row.record.depth} 层`
}
function isPartial(row: RankingRow): boolean { return row.kind === 'upstream' && row.meta !== null && !row.meta.scoreComplete }
function isCustom(row: RankingRow): boolean { return row.kind === 'upstream' && row.record.customSeed.length > 0 }
function isDaily(row: RankingRow): boolean { return row.kind === 'upstream' && row.record.daily }
function rowClass(row: RankingRow): string {
  if (row.kind === 'legacy') return row.record.won ? 'rank-win rank-legacy-row' : 'rank-dead rank-legacy-row'
  return row.record.win ? 'rank-win' : 'rank-dead'
}
function resultText(row: RankingRow): string {
  if (row.kind === 'legacy') return row.record.won ? '胜利' : '倒下'
  if (row.record.win) return row.record.ascending ? '升天' : '胜利'
  // Web-slice specific: the port can end a run without a terminal hero state.
  if (row.meta?.phaseReason === 'slice-complete') return '切片结束'
  // `Rankings.Record.desc()` renders the killing class' `rankings_desc` here;
  // a null cause is the upstream `rankings$record.something` line.
  return rankingsCauseText(row.record.cause)
}
function multiplier(value: number): string { return Number.isInteger(value) ? String(value) : value.toFixed(2) }
function gapList(meta: { readonly gaps: readonly { readonly code: RankingFactGapCode; readonly affectsScore: boolean }[] }, affectsScore: boolean): string {
  return [...new Set(meta.gaps.filter(gap => (affectsScore ? gap.affectsScore : !gap.affectsScore)).map(gap => gapNames[gap.code]))].join('、')
}
function scoreTitle(row: RankingRow): string {
  if (row.kind === 'legacy') {
    return `旧版 Web 切片分（未按上游公式重算）：层数 ${row.record.depth}×1000 + 等级 ${row.record.heroLevel}×100 + 金币 ${row.record.gold} + Boss ${row.record.bosses}×500`
  }
  const meta = row.meta
  if (!meta) return '上游公式记录；分数明细元数据缺失，无法判断分数是否完整。'
  const score = meta.breakdown
  const formula = `上游计算：进度 ${score.progressScore} + 宝物 ${score.treasureScore} + 探索 ${score.exploreScore} + Boss ${score.totalBossScore} + 任务 ${score.totalQuestScore}；胜利/升天倍率 ×${multiplier(score.winMultiplier)} × 挑战倍率 ${multiplier(score.challengeMultiplier)} = ${score.totalScore}`
  const missing = gapList(meta, true)
  const recordGaps = gapList(meta, false)
  return `${formula}。${meta.scoreComplete ? '分数来源完整' : `分数不完整，缺少：${missing}`}${recordGaps ? `；记录字段不完整：${recordGaps}` : ''}`
}
</script>

<template>
  <section comp-name="RankingsScene" class="rankings-scene" data-testid="rankings-scene">
    <TitleBackdrop :motion="motion" />
    <div class="rankings-shade" aria-hidden="true" />
    <header class="rankings-header">
      <button v-if="daily.latestDaily" type="button" class="rankings-calendar" data-testid="rankings-dailies" aria-label="每日挑战历史" @click="dailiesOpen = !dailiesOpen"><WindowIcon :icon="calendarIcon" :scale="1.5" /></button>
      <h1 data-testid="rankings-title">排行榜</h1>
      <button type="button" class="rankings-exit" data-testid="rankings-back" aria-label="返回标题" @click="emit('back')"><span class="pixel-ui-icon pixel-exit" aria-hidden="true"></span></button>
    </header>
    <div class="rankings-panel">
      <p class="rankings-note">新记录按上游 Rankings 公式计算进度、宝物、探索、Boss、任务分项和胜利/升天/挑战倍率。本移植缺少探索、Boss、任务与挑战分的权威来源，带 † 的记录只包含已知分项，不是完整上游评分。旧版 Web 切片记录保留原分数，未按上游重算。每日挑战记录保存在独立历史表中。</p>
      <div v-if="rows.length" class="rankings-actions"><button type="button" data-testid="rankings-clear" @click="emit('clear')">清除本地记录</button></div>
      <div v-if="rows.length" class="rankings-table" role="table" aria-label="本地排行榜">
        <div class="rankings-row rankings-head" role="row"><span>#</span><span>职业</span><span>到达</span><span>分数</span><span>结果</span></div>
        <div v-for="(row, index) in rows" :key="rowKey(row)" class="rankings-row" :class="rowClass(row)" role="row" :data-testid="`rankings-row-${index}`">
          <span>{{ row.kind === 'legacy' ? '旧' : index + 1 }}</span>
          <span>{{ heroName(row) }}</span>
          <span>{{ depthText(row) }}</span>
          <span :title="scoreTitle(row)" :class="{ 'rank-partial': isPartial(row) }">{{ row.record.score }}<template v-if="isPartial(row)"> †</template></span>
          <span :class="rowClass(row)">{{ resultText(row) }} · {{ dateText(row) }}<span v-if="isCustom(row)" class="rankings-tag">自定义</span><span v-if="isDaily(row)" class="rankings-tag">每日</span></span>
        </div>
      </div>
      <p v-else class="rankings-empty" data-testid="rankings-empty">还没有本地记录。完成一局冒险后会出现在这里。</p>
    </div>

    <div v-if="dailiesOpen" class="rankings-modal" data-testid="rankings-dailies-panel">
      <section comp-name="WndDailies" class="rankings-dailies" aria-label="每日挑战历史">
        <header class="rankings-dailies-head">
          <WindowIcon :icon="calendarIcon" :scale="1.5" />
          <h2>每日挑战历史</h2>
          <button v-if="daily.latestDailyReplay" type="button" class="rankings-daily-replay" data-testid="rankings-daily-replay" aria-label="本次会话的重玩记录" @click="latestOpen = !latestOpen"><WindowIcon :icon="calendarIcon" :scale="1" /></button>
          <button type="button" class="rankings-dailies-close" data-testid="rankings-dailies-close" aria-label="关闭" @click="dailiesOpen = false">×</button>
        </header>
        <div class="rankings-dailies-columns"><span>日期</span><span>得分</span></div>
        <div class="rankings-dailies-list">
          <button
            v-for="entry in dailyRows"
            :key="`daily:${entry.seed}`"
            type="button"
            class="rankings-dailies-row"
            :data-testid="`rankings-daily-${entry.seed}`"
            @click="latestOpen = false"
          >
            <span class="rankings-daily-info" aria-hidden="true">i</span>
            <span>{{ dailyDateText(entry.seed) }}</span>
            <span>{{ entry.score }}</span>
          </button>
          <p v-if="!dailyRows.length" class="rankings-dailies-empty">还没有每日挑战记录。</p>
        </div>
        <details v-if="daily.latestDaily" class="rankings-dailies-latest" :open="latestOpen">
          <summary @click.prevent="latestOpen = !latestOpen">最近一场：{{ daily.latestDaily.date || '日期未知' }} · {{ daily.latestDaily.score }} 分</summary>
          <p>{{ daily.latestDaily.win ? '胜利' : rankingsCauseText(daily.latestDaily.cause) }} · 第 {{ daily.latestDaily.depth }} 层 · {{ daily.latestDaily.heroClass }}</p>
          <p v-if="daily.latestDailyReplay" class="rankings-dailies-replay">本次会话的重玩记录：{{ daily.latestDailyReplay.score }} 分（关闭页面后删除）</p>
        </details>
      </section>
    </div>
  </section>
</template>

<style scoped>
.rank-partial { color: #e0c36b; }
.rank-legacy-row { opacity: .9; }
.rankings-tag { margin-left: 4px; padding: 0 3px; border: 1px solid #8b826a; color: #c6b26b; font-size: 10px; }
</style>
