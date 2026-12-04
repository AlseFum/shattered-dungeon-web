<script setup lang="ts">
/*
 * `WndRanking` record detail, opened from a `RankingsScene` row.
 *
 * Upstream restores `record.gameData` and offers Stats/Talents/Items/Badges/
 * Challenges tabs. This port does not persist a run snapshot inside the record,
 * so the window shows the facts it does keep (result, depth, level, date,
 * version, seed) plus the authoritative score breakdown, and states plainly
 * that the replay tabs are unavailable. Nothing is invented.
 */
import { computed, onMounted, onUnmounted } from 'vue'
import WindowIcon from './WindowIcon.vue'
import { interfaceIcon } from './window-icons'
import { scoreBreakdownLines } from './run-summary'
import { t } from './i18n'
import {
  rankingDateText, rankingDepthText, rankingDetailTitle, rankingGapName,
  rankingHeroName, rankingIsDaily, rankingIsPartial, rankingLevelText, rankingResultText,
  rankingTimeText,
} from './ranking-row-view'
import type { RankingRow } from '../../adapters/rankings'

const props = defineProps<{ row: RankingRow }>()
const emit = defineEmits<{ close: [] }>()

const icon = interfaceIcon('info')
const title = computed(() => rankingDetailTitle(props.row))
const meta = computed(() => (props.row.kind === 'upstream' ? props.row.meta : null))
const lines = computed(() => (meta.value ? scoreBreakdownLines(meta.value.breakdown) : []))
const totalLine = computed(() => lines.value.find(line => line.id === 'total') ?? null)
const detailLines = computed(() => lines.value.filter(line => line.id !== 'total'))
const missing = computed(() => (meta.value ? [...new Set(meta.value.gaps.filter(gap => gap.affectsScore).map(gap => gap.detail))] : []))
const partial = computed(() => rankingIsPartial(props.row))

interface Fact { readonly id: string; readonly label: string; readonly value: string }

const facts = computed<Fact[]>(() => {
  const row = props.row
  const list: Fact[] = [
    { id: 'source', label: t('rankings.factSource'), value: row.kind === 'legacy' ? t('rankings.sourceLegacy') : t('rankings.sourceUpstream') },
    { id: 'class', label: t('rankings.factClass'), value: rankingHeroName(row.record.heroClass) },
    { id: 'level', label: t('rankings.factLevel'), value: String(rankingLevelText(row)) },
    { id: 'depth', label: t('rankings.factDepth'), value: rankingDepthText(row) },
    { id: 'result', label: t('rankings.factResult'), value: rankingResultText(row) },
    { id: 'score', label: t('rankings.factScore'), value: `${row.record.score}${partial.value ? ' †' : ''}` },
    { id: 'time', label: t('rankings.factTime'), value: rankingTimeText(row) || rankingDateText(row) },
  ]
  if (row.kind === 'legacy') {
    list.push({ id: 'gold', label: t('rankings.factGold'), value: String(row.record.gold) })
    list.push({ id: 'bosses', label: t('rankings.factBosses'), value: String(row.record.bosses) })
    list.push({ id: 'seed', label: t('rankings.factSeed'), value: row.record.seed || t('rankings.noSeed') })
    return list
  }
  list.push({ id: 'version', label: t('rankings.factVersion'), value: row.record.version || t('rankings.unknownVersion') })
  list.push({ id: 'seed', label: t('rankings.factSeed'), value: row.record.customSeed || t('rankings.noSeed') })
  list.push({ id: 'daily', label: t('rankings.factDaily'), value: rankingIsDaily(row) ? t('common.yes') : t('common.no') })
  return list
})

const scoreNote = computed(() => (props.row.kind === 'legacy' ? t('rankings.legacyDetailNote') : t('rankings.detailNote')))
const gapLabels = computed(() => (meta.value ? [...new Set(meta.value.gaps.map(gap => rankingGapName(gap.code)))] : []))

function close(): void { emit('close') }

/** Escape closes the detail window before `RankingsScene` leaves the screen. */
function onKey(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  close()
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onUnmounted(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <div class="rankings-modal" data-testid="ranking-detail" @click.self="close">
    <section comp-name="WndRanking" class="ranking-detail" role="dialog" aria-modal="true" :aria-label="t('rankings.detailAria')" data-testid="ranking-detail-window">
      <header class="ranking-detail-head">
        <WindowIcon :icon="icon" :scale="1.5" />
        <h2 data-testid="ranking-detail-title">{{ title }}</h2>
        <button type="button" class="ranking-detail-close" data-testid="ranking-detail-close" :aria-label="t('common.close')" @click="close"><span class="pixel-ui-icon pixel-close" aria-hidden="true"></span></button>
      </header>
      <div class="ranking-detail-body">
        <dl class="ranking-detail-facts">
          <div v-for="fact in facts" :key="fact.id" :data-testid="`ranking-fact-${fact.id}`"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div>
        </dl>
        <section v-if="lines.length" class="ranking-detail-score" data-testid="ranking-detail-score">
          <h3>{{ t('ui.scoreTitle') }} <small>{{ meta && !meta.scoreComplete ? t('ui.scorePartial') : t('ui.scoreComplete') }}</small></h3>
          <div v-if="totalLine" class="ranking-detail-total" data-testid="ranking-detail-line-total">
            <span>{{ totalLine.label }}</span><strong>{{ totalLine.value }}</strong>
          </div>
          <dl class="ranking-detail-lines">
            <div v-for="line in detailLines" :key="line.id" :data-testid="`ranking-detail-line-${line.id}`">
              <dt>{{ line.label }}</dt><dd>{{ line.value }}</dd>
            </div>
          </dl>
          <details v-if="missing.length" class="ranking-detail-gaps" data-testid="ranking-detail-gaps">
            <summary>{{ t('ui.scoreWhy') }}</summary>
            <ul><li v-for="note in missing" :key="note">{{ note }}</li></ul>
          </details>
        </section>
        <p v-else class="ranking-detail-note" data-testid="ranking-detail-no-breakdown">{{ row.kind === 'legacy' ? t('rankings.legacyNoBreakdown') : t('rankings.metaMissing') }}</p>
        <p v-if="gapLabels.length" class="ranking-detail-record-gaps" data-testid="ranking-detail-record-gaps">{{ t('rankings.detailRecordGaps', { gaps: gapLabels.join('、') }) }}</p>
        <p class="ranking-detail-note muted" data-testid="ranking-detail-note">{{ scoreNote }}</p>
      </div>
    </section>
  </div>
</template>