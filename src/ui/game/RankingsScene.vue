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
import RankingDetailWindow from './RankingDetailWindow.vue'
import { interfaceIcon } from './window-icons'
import type { DailyHistoryView, RankingRow } from '../../adapters/rankings'
import { t } from './i18n'
import { rankingsCauseText } from './rankings-cause'
import { dailyDateText } from '../../game/daily'
import {
  rankingDateText as dateText, rankingDepthText as depthText, rankingHeroName,
  rankingIsCustom as isCustom, rankingIsDaily as isDaily, rankingIsPartial as isPartial,
  rankingResultText as resultText, rankingRowClass as rowClass, rankingRowKey as rowKey,
  rankingScoreTitle as scoreTitle,
} from './ranking-row-view'

const props = defineProps<{ rows: readonly RankingRow[]; daily: DailyHistoryView; autoDailies: boolean; motion: boolean }>()
const emit = defineEmits<{ back: []; clear: [] }>()
/** `RankingsScene.calendar` opens `WndDailies`; the daily-run flow opens it on entry. */
const dailiesOpen = ref(props.autoDailies)
const latestOpen = ref(false)
const calendarIcon = interfaceIcon('calendar')
/** Title icon: Icons.RANKINGS from interfaces/icons.png, sampled at 1.5x. */
const titleIconStyle = {
  width: '25.5px',
  height: '24px',
  backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
  backgroundSize: '384px 192px',
  backgroundPosition: '-51px 0',
}
/** `WndRanking` detail for the row the player activated; null closes the window. */
const detail = ref<RankingRow | null>(null)
function heroName(row: RankingRow): string { return rankingHeroName(row.record.heroClass) }
function openDetail(row: RankingRow): void { detail.value = row }
/** `WndDailies` iterates the reversed `dailyScoreHistory`. */
const dailyRows = computed(() => [...props.daily.history].reverse())
</script>

<template>
  <section comp-name="RankingsScene" class="title-scene title-window-scene rankings-scene" data-testid="rankings-scene">
    <TitleBackdrop :motion="motion" />
    <div class="title-window-shade" aria-hidden="true" />
    <header class="title-window-header rankings-heading">
      <span class="title-window-icon rankings-title-icon" :style="titleIconStyle" aria-hidden="true"></span>
      <h1 data-testid="rankings-title">{{ t('rankings.title') }}</h1>
    </header>
    <button type="button" class="title-window-exit rankings-exit" data-testid="rankings-back" :aria-label="t('rankings.back')" @click="emit('back')"><span class="pixel-ui-icon pixel-close" aria-hidden="true"></span></button>
    <div class="title-window-panel rankings-panel">
      <div v-if="daily.latestDaily || rows.length" class="rankings-toolbar">
        <button v-if="daily.latestDaily" type="button" class="rankings-calendar" data-testid="rankings-dailies" :aria-label="t('rankings.dailiesAria')" @click="dailiesOpen = !dailiesOpen"><WindowIcon :icon="calendarIcon" :scale="1.5" /></button>
        <button v-if="rows.length" type="button" class="rankings-clear" data-testid="rankings-clear" @click="emit('clear')">{{ t('rankings.clear') }}</button>
      </div>
      <p class="rankings-note">{{ t('rankings.note') }}</p>
      <div v-if="rows.length" class="rankings-table" role="table" :aria-label="t('rankings.tableAria')">
        <div class="rankings-row rankings-head" role="row"><span>#</span><span>{{ t('rankings.hero') }}</span><span>{{ t('rankings.reached') }}</span><span>{{ t('rankings.score') }}</span><span>{{ t('rankings.result') }}</span></div>
        <div
          v-for="(row, index) in rows"
          :key="rowKey(row)"
          class="rankings-row rankings-row-clickable"
          :class="rowClass(row)"
          role="row"
          tabindex="0"
          :aria-label="t('rankings.openDetail', { hero: heroName(row), depth: depthText(row), score: row.record.score })"
          :data-testid="`rankings-row-${index}`"
          @click="openDetail(row)"
          @keydown.enter.prevent="openDetail(row)"
          @keydown.space.prevent="openDetail(row)"
        >
          <span>{{ row.kind === 'legacy' ? t('rankings.legacy') : index + 1 }}</span>
          <span>{{ heroName(row) }}</span>
          <span>{{ depthText(row) }}</span>
          <span :title="scoreTitle(row)" :class="{ 'rank-partial': isPartial(row) }">{{ row.record.score }}<template v-if="isPartial(row)"> †</template></span>
          <span :class="rowClass(row)">{{ resultText(row) }} · {{ dateText(row) }}<span v-if="isCustom(row)" class="rankings-tag">{{ t('rankings.custom') }}</span><span v-if="isDaily(row)" class="rankings-tag">{{ t('rankings.daily') }}</span></span>
        </div>
      </div>
      <p v-else class="rankings-empty" data-testid="rankings-empty">{{ t('rankings.empty') }}</p>
    </div>

    <RankingDetailWindow v-if="detail" :row="detail" @close="detail = null" />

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
