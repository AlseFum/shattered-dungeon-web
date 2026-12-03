<script setup lang="ts">
/*
 * WndScoreBreakdown. The category order, highlight thresholds and copy are the
 * pinned upstream window. Values are a read-only RankingFacts projection;
 * incomplete categories are explicitly marked instead of being invented.
 */
import { computed } from 'vue'
import { scoreBreakdownLines, type RunSummary } from './run-summary'
import { t } from './i18n'

const props = defineProps<{ summary: RunSummary }>()
const lines = computed(() => scoreBreakdownLines(props.summary.breakdown))
const missing = computed(() => [...new Set(props.summary.gaps.filter(gap => gap.affectsScore).map(gap => gap.detail))])
</script>

<template>
  <section comp-name="ScoreBreakdownWindow" class="score-breakdown" data-testid="score-breakdown" :data-complete="summary.scoreComplete ? 'true' : 'false'">
    <div class="score-breakdown-head"><h3>{{ t('ui.scoreTitle') }}</h3><small class="muted">{{ summary.scoreComplete ? t('ui.scoreComplete') : t('ui.scorePartial') }}</small></div>
    <dl class="score-breakdown-lines">
      <div v-for="line in lines" :key="line.id" :class="{ 'score-highlight': line.highlight, 'score-total': line.id === 'total' }" :data-testid="`score-line-${line.id}`">
        <dt>{{ line.label }}<small v-if="line.description">{{ line.description }}</small></dt>
        <dd>{{ line.value }}</dd>
      </div>
    </dl>
    <details v-if="missing.length" class="score-gaps" data-testid="score-gaps">
      <summary>{{ t('ui.scoreWhy') }}</summary>
      <ul><li v-for="note in missing" :key="note">{{ note }}</li></ul>
    </details>
    <p class="score-note muted">{{ t('ui.scoreNote') }}</p>
  </section>
</template>
