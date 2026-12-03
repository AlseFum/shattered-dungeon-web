<script setup lang="ts">
/*
 * End-of-run summary shown by the Web shell. The statistics and score breakdown
 * replace the old one-line death/victory outcome; both are read-only
 * WorldState/RankingFacts projections.
 */
import { computed } from 'vue'
import WindowIcon from './WindowIcon.vue'
import ScoreBreakdownWindow from './ScoreBreakdownWindow.vue'
import type { RunSummary } from './run-summary'
import type { EndedPhase } from '../../game/contracts'
import { t } from './i18n'

type EndReason = EndedPhase['reason']
const props = defineProps<{ summary: RunSummary; reason: EndReason; tainted: boolean }>()
const emit = defineEmits<{ inspect: []; report: []; restart: []; rankings: [] }>()

const defeat = computed(() => props.reason === 'hero-dead')
const title = computed(() => defeat.value ? t('ui.runDead') : props.reason === 'victory' ? t('ui.runVictory') : t('ui.runSlice'))
const icon = computed(() => defeat.value
  ? { kind: 'item' as const, typeId: 'item:tomb', identified: true }
  : { kind: 'item' as const, typeId: 'item:amulet', identified: true })
const stats = computed(() => props.summary.stats)
</script>

<template>
  <section comp-name="RunSummaryWindow" class="run-summary" data-testid="run-outcome" :data-reason="reason" :data-score-complete="summary.scoreComplete ? 'true' : 'false'">
    <header class="run-summary-head">
      <WindowIcon :icon="icon" :scale="4" />
      <div>
        <h3>{{ title }}</h3>
        <small>{{ t('ui.runHeadMeta',{status:defeat ? t('ui.runEnded') : reason === 'victory' ? t('ui.runCleared') : t('ui.runSliceSummary'),depth:stats.depth,hero:stats.heroClass,level:stats.level}) }}</small>
      </div>
    </header>
    <p v-if="tainted" class="badge danger">{{ t('ui.runTainted') }}</p>
    <dl class="run-summary-stats" data-testid="run-summary-stats">
      <div><dt>{{ t('ui.deepest') }}</dt><dd>{{ stats.depth }}</dd></div>
      <div><dt>{{ t('ui.level') }}</dt><dd>{{ stats.level }}</dd></div>
      <div><dt>{{ t('ui.turns') }}</dt><dd>{{ stats.turns }}</dd></div>
      <div><dt>{{ t('ui.goldCollected') }}</dt><dd>{{ stats.goldCollected }}</dd></div>
      <div><dt>{{ t('ui.monstersSlain') }}</dt><dd>{{ stats.monstersSlain }}</dd></div>
      <div><dt>{{ t('ui.bossesSlain') }}</dt><dd>{{ stats.bossesSlain }}</dd></div>
      <div><dt>{{ t('ui.itemsCrafted') }}</dt><dd>{{ stats.itemsCrafted }}</dd></div>
      <div><dt>{{ t('ui.foodEaten') }}</dt><dd>{{ stats.foodEaten }}</dd></div>
      <div><dt>{{ t('ui.challenges') }}</dt><dd>{{ stats.challenges }}</dd></div>
      <div class="seed-line"><dt>{{ t('ui.seed') }}</dt><dd data-testid="run-summary-seed">{{ stats.seed }}</dd></div>
    </dl>
    <ScoreBreakdownWindow :summary="summary" />
    <div class="button-row run-summary-actions">
      <button type="button" data-testid="outcome-inspect" @click="emit('inspect')">{{ t('ui.inspectRun') }}</button>
      <button type="button" data-testid="outcome-report" @click="emit('report')">{{ t('ui.exportReport') }}</button>
      <button type="button" data-testid="outcome-rankings" @click="emit('rankings')">{{ t('ui.rankings') }}</button>
      <button type="button" class="danger-action" data-testid="outcome-restart" @click="emit('restart')">{{ t('ui.restart') }}</button>
    </div>
  </section>
</template>

<style scoped>
.run-summary {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  max-width: 460px;
  margin: 0 auto;
  text-align: center;
}
.run-summary-head {
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
}
.run-summary-head h3 {
  margin: 0;
  font-size: 17px;
  color: #e6d6ae;
}
.run-summary-head small {
  color: #b9ad91;
}
.run-summary-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 18px;
  margin: 0;
  padding: 0;
  width: 100%;
  text-align: left;
}
.run-summary-stats > div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.run-summary-stats dt {
  color: #b9ad91;
}
.run-summary-stats dd {
  margin: 0;
  color: #e8e0cb;
}
.run-summary-stats .seed-line {
  grid-column: 1 / -1;
  word-break: break-all;
}
.run-summary-actions {
  justify-content: center;
}
</style>
