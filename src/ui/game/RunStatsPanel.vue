<script setup lang="ts">
/*
 * Run statistics page — Web equivalent of `WndRanking.StatsTab` for a finished
 * run, plus the `Badges.filterReplacedBadges(false)` badge list the same window
 * shows in its BadgesTab.
 *
 * The page renders only authoritative `WorldState.statistics` fields. Upstream
 * StatsTab values the engine does not track (score, duration, exploration, boss
 * and quest sub-scores, item value) are listed as explicit gaps from
 * `src/game/statistics.ts`; no partial Rankings score is presented as the real
 * upstream score.
 */
import { computed } from 'vue'
import type { BadgeRecord } from '../../game/badges'
import { BADGE_ATLAS_COLUMNS, BADGE_ATLAS_ROWS, BADGE_IMAGE_SIZE } from '../../game/badges'
import { badgeCoverage } from '../../game/badge-triggers'
import { ITEM_DEFINITIONS_MAP } from '../../game/content'
import { runStatisticsSummary } from '../../game/statistics'
import type { ContentId, WorldState } from '../../game/contracts'
import { t } from './i18n'

const props = defineProps<{
  state: WorldState
  badges: readonly BadgeRecord[]
}>()

const summary = computed(() => runStatisticsSummary(props.state, typeId => ITEM_DEFINITIONS_MAP.get(typeId as ContentId)))
const coverage = badgeCoverage()

function badgeStyle(image: number, scale = 2) {
  const size = BADGE_IMAGE_SIZE * scale
  const col = image % BADGE_ATLAS_COLUMNS
  const row = Math.floor(image / BADGE_ATLAS_COLUMNS)
  return {
    width: `${size}px`,
    height: `${size}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/badges.png)`,
    backgroundSize: `${BADGE_IMAGE_SIZE * BADGE_ATLAS_COLUMNS * scale}px ${BADGE_IMAGE_SIZE * BADGE_ATLAS_ROWS * scale}px`,
    backgroundPosition: `-${col * size}px -${row * size}px`,
  }
}
</script>

<template>
  <section comp-name="RunStatsPanel" class="run-stats" data-testid="run-stats">
    <header class="run-stats-head">
      <h3>{{ t('ui.runStatsTitle') }}</h3>
      <span data-testid="run-stats-title">{{ summary.title }}</span>
    </header>
    <p class="run-stats-outcome" data-testid="run-stats-outcome">{{ summary.outcome }}</p>

    <dl class="run-stats-grid" data-testid="run-stats-fields">
      <div v-for="field in summary.fields" :key="field.key">
        <dt>{{ field.label }}</dt>
        <dd>{{ field.value }}</dd>
      </div>
    </dl>

    <section class="run-stats-badges">
      <h4>{{ t('ui.runBadges') }} <small data-testid="run-stats-badge-count">{{ badges.length }}</small></h4>
      <p v-if="!badges.length" class="run-stats-empty" data-testid="run-stats-badges-empty">{{ t('ui.runBadgesEmpty') }}</p>
      <ul v-else data-testid="run-stats-badges">
        <li v-for="badge in badges" :key="badge.id" :data-badge-id="badge.id" :title="badge.description ?? ''">
          <span class="run-stat-badge-sprite" :style="badgeStyle(badge.image!, 2)" aria-hidden="true"></span>
          <span>{{ badge.title }}</span>
        </li>
      </ul>
    </section>

    <details class="run-stats-gaps" data-testid="run-stats-gaps">
      <summary>{{ t('ui.runGaps',{count:summary.gaps.length}) }}</summary>
      <ul>
        <li v-for="gap in summary.gaps" :key="gap.code"><strong>{{ gap.label }}</strong>：{{ gap.reason }}</li>
      </ul>
    </details>

    <details class="run-stats-gaps" data-testid="run-stats-badge-gaps">
      <summary>{{ t('ui.runBadgeGaps',{gaps:coverage.visibleGaps.length,total:coverage.visibleTotal}) }}</summary>
      <p>{{ t('ui.runBadgeCoverage',{implemented:coverage.visibleImplemented,total:coverage.visibleTotal}) }}</p>
      <ul>
        <li v-for="gap in coverage.visibleGaps" :key="gap.id"><strong>{{ gap.title }}</strong>：{{ gap.reason }}</li>
      </ul>
    </details>
  </section>
</template>

<style scoped>
.run-stats { display: grid; gap: 8px; margin: 8px 0; padding: 8px; color: #e8dcc0; background: #0b0d0acc; border: 1px solid #5b604f; text-align: left; }
.run-stats-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.run-stats-head h3 { margin: 0; color: #f4e6b0; font-size: 13px; letter-spacing: .06em; }
.run-stats-head span { color: #c6b26b; font-size: 11px; }
.run-stats-outcome { margin: 0; color: #d8c78e; font-size: 11px; }
.run-stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(92px, 1fr)); gap: 2px 10px; margin: 0; }
.run-stats-grid div { display: flex; justify-content: space-between; gap: 6px; border-bottom: 1px dotted #3e4238; padding: 2px 0; }
.run-stats-grid dt { color: #a9a284; font-size: 11px; }
.run-stats-grid dd { margin: 0; color: #f0e2b4; font-size: 11px; font-variant-numeric: tabular-nums; }
.run-stats-badges h4 { margin: 2px 0; color: #d3c194; font-size: 12px; }
.run-stats-badges h4 small { color: #8f8a76; font-size: 10px; }
.run-stats-badges ul { display: flex; flex-wrap: wrap; gap: 6px 10px; margin: 0; padding: 0; list-style: none; }
.run-stats-badges li { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: #f4e6b0; }
.run-stat-badge-sprite { display: block; image-rendering: pixelated; background-repeat: no-repeat; }
.run-stats-empty { margin: 0; color: #8f8a76; font-size: 11px; }
.run-stats-gaps { color: #a9a284; font-size: 11px; }
.run-stats-gaps summary { cursor: pointer; color: #c6b26b; }
.run-stats-gaps ul { margin: 4px 0 0; padding-left: 16px; display: grid; gap: 2px; }
.run-stats-gaps p { margin: 4px 0 0; }
</style>
