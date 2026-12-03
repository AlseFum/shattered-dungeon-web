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
import { t } from './i18n'
import { dailyDateText } from '../../game/daily'

const props = defineProps<{ rows: readonly RankingRow[]; daily: DailyHistoryView; autoDailies: boolean; motion: boolean }>()
const emit = defineEmits<{ back: []; clear: [] }>()
/** `RankingsScene.calendar` opens `WndDailies`; the daily-run flow opens it on entry. */
const dailiesOpen = ref(props.autoDailies)
const latestOpen = ref(false)
const calendarIcon = interfaceIcon('calendar')
/** `WndDailies` iterates the reversed `dailyScoreHistory`. */
const dailyRows = computed(() => [...props.daily.history].reverse())

const heroNames: Record<string, string> = { warrior: t('heroName.warrior'), duelist: t('heroName.duelist'), rogue: t('heroName.rogue'), huntress: t('heroName.huntress'), mage: t('heroName.mage'), cleric: t('heroName.cleric') }
const gapNames: Record<RankingFactGapCode, string> = {
  'statistics-missing': t('rankings.gapStatistics'),
  exploration: t('rankings.gapExploration'),
  'boss-scores': t('rankings.gapBoss'),
  'quest-scores': t('rankings.gapQuest'),
  challenges: t('rankings.gapChallenges'),
  'item-values': t('rankings.gapItemValues'),
  'custom-seed': t('rankings.gapCustomSeed'),
  daily: t('rankings.gapDaily'),
  'death-cause': t('rankings.gapDeathCause'),
  'game-data': t('rankings.gapGameData'),
}

function heroName(row: RankingRow): string { return heroNames[row.record.heroClass] ?? row.record.heroClass }
function rowKey(row: RankingRow): string { return row.kind === 'legacy' ? `legacy:${row.record.runId}` : `upstream:${row.record.gameID}` }
function dateText(row: RankingRow): string { return row.kind === 'legacy' ? row.record.endedAt.slice(0, 10) : (row.record.date || row.meta?.endedAt.slice(0, 10) || '') }
function depthText(row: RankingRow): string {
  if (row.kind === 'legacy') return t('rankings.depth',{depth:row.record.depth})
  return row.record.ascending ? t('rankings.depthAscended',{depth:row.record.depth}) : t('rankings.depth',{depth:row.record.depth})
}
function isPartial(row: RankingRow): boolean { return row.kind === 'upstream' && row.meta !== null && !row.meta.scoreComplete }
function isCustom(row: RankingRow): boolean { return row.kind === 'upstream' && row.record.customSeed.length > 0 }
function isDaily(row: RankingRow): boolean { return row.kind === 'upstream' && row.record.daily }
function rowClass(row: RankingRow): string {
  if (row.kind === 'legacy') return row.record.won ? 'rank-win rank-legacy-row' : 'rank-dead rank-legacy-row'
  return row.record.win ? 'rank-win' : 'rank-dead'
}
function resultText(row: RankingRow): string {
  if (row.kind === 'legacy') return row.record.won ? t('rankings.win') : t('rankings.dead')
  if (row.record.win) return row.record.ascending ? t('rankings.ascended') : t('rankings.win')
  // Web-slice specific: the port can end a run without a terminal hero state.
  if (row.meta?.phaseReason === 'slice-complete') return t('rankings.sliceEnd')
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
    return t('rankings.legacyFormula',{depth:row.record.depth,level:row.record.heroLevel,gold:row.record.gold,bosses:row.record.bosses})
  }
  const meta = row.meta
  if (!meta) return t('rankings.metaMissing')
  const score = meta.breakdown
  const formula = t('rankings.formula',{progress:score.progressScore,treasure:score.treasureScore,explore:score.exploreScore,boss:score.totalBossScore,quest:score.totalQuestScore,win:multiplier(score.winMultiplier),challenge:multiplier(score.challengeMultiplier),total:score.totalScore})
  const missing = gapList(meta, true)
  const recordGaps = gapList(meta, false)
  return `${formula}。${meta.scoreComplete ? t('rankings.complete') : t('rankings.incomplete',{missing})}${recordGaps ? t('rankings.recordGaps',{gaps:recordGaps}) : ''}`
}
</script>

<template>
  <section comp-name="RankingsScene" class="rankings-scene" data-testid="rankings-scene">
    <TitleBackdrop :motion="motion" />
    <div class="rankings-shade" aria-hidden="true" />
    <header class="rankings-header">
      <button v-if="daily.latestDaily" type="button" class="rankings-calendar" data-testid="rankings-dailies" :aria-label="t('rankings.dailiesAria')" @click="dailiesOpen = !dailiesOpen"><WindowIcon :icon="calendarIcon" :scale="1.5" /></button>
      <h1 data-testid="rankings-title">{{ t('rankings.title') }}</h1>
      <button type="button" class="rankings-exit" data-testid="rankings-back" :aria-label="t('rankings.back')" @click="emit('back')"><span class="pixel-ui-icon pixel-exit" aria-hidden="true"></span></button>
    </header>
    <div class="rankings-panel">
      <p class="rankings-note">{{ t('rankings.note') }}</p>
      <div v-if="rows.length" class="rankings-actions"><button type="button" data-testid="rankings-clear" @click="emit('clear')">{{ t('rankings.clear') }}</button></div>
      <div v-if="rows.length" class="rankings-table" role="table" :aria-label="t('rankings.tableAria')">
        <div class="rankings-row rankings-head" role="row"><span>#</span><span>{{ t('rankings.hero') }}</span><span>{{ t('rankings.reached') }}</span><span>{{ t('rankings.score') }}</span><span>{{ t('rankings.result') }}</span></div>
        <div v-for="(row, index) in rows" :key="rowKey(row)" class="rankings-row" :class="rowClass(row)" role="row" :data-testid="`rankings-row-${index}`">
          <span>{{ row.kind === 'legacy' ? t('rankings.legacy') : index + 1 }}</span>
          <span>{{ heroName(row) }}</span>
          <span>{{ depthText(row) }}</span>
          <span :title="scoreTitle(row)" :class="{ 'rank-partial': isPartial(row) }">{{ row.record.score }}<template v-if="isPartial(row)"> †</template></span>
          <span :class="rowClass(row)">{{ resultText(row) }} · {{ dateText(row) }}<span v-if="isCustom(row)" class="rankings-tag">{{ t('rankings.custom') }}</span><span v-if="isDaily(row)" class="rankings-tag">{{ t('rankings.daily') }}</span></span>
        </div>
      </div>
      <p v-else class="rankings-empty" data-testid="rankings-empty">{{ t('rankings.empty') }}</p>
    </div>

    <div v-if="dailiesOpen" class="rankings-modal" data-testid="rankings-dailies-panel">
      <section comp-name="WndDailies" class="rankings-dailies" :aria-label="t('rankings.dailiesAria')">
        <header class="rankings-dailies-head">
          <WindowIcon :icon="calendarIcon" :scale="1.5" />
          <h2>{{ t('rankings.history') }}</h2>
          <button v-if="daily.latestDailyReplay" type="button" class="rankings-daily-replay" data-testid="rankings-daily-replay" :aria-label="t('rankings.replayAria')" @click="latestOpen = !latestOpen"><WindowIcon :icon="calendarIcon" :scale="1" /></button>
          <button type="button" class="rankings-dailies-close" data-testid="rankings-dailies-close" :aria-label="t('common.close')" @click="dailiesOpen = false">×</button>
        </header>
        <div class="rankings-dailies-columns"><span>{{ t('rankings.date') }}</span><span>{{ t('rankings.score') }}</span></div>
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
          <p v-if="!dailyRows.length" class="rankings-dailies-empty">{{ t('rankings.dailyEmpty') }}</p>
        </div>
        <details v-if="daily.latestDaily" class="rankings-dailies-latest" :open="latestOpen">
          <summary @click.prevent="latestOpen = !latestOpen">{{ t('rankings.latest',{date:daily.latestDaily.date || t('rankings.unknownDate'),score:daily.latestDaily.score}) }}</summary>
          <p>{{ t('rankings.latestLine',{result:daily.latestDaily.win ? t('rankings.win') : rankingsCauseText(daily.latestDaily.cause),depth:daily.latestDaily.depth,hero:daily.latestDaily.heroClass}) }}</p>
          <p v-if="daily.latestDailyReplay" class="rankings-dailies-replay">{{ t('rankings.replay',{score:daily.latestDailyReplay.score}) }}</p>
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
