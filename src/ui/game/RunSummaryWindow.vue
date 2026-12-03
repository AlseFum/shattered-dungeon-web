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

type EndReason = EndedPhase['reason']
const props = defineProps<{ summary: RunSummary; reason: EndReason; tainted: boolean }>()
const emit = defineEmits<{ inspect: []; report: []; restart: []; rankings: [] }>()

const defeat = computed(() => props.reason === 'hero-dead')
const title = computed(() => defeat.value ? '你倒下了' : props.reason === 'victory' ? '你带着 Yendor 护符结束了远征' : '本版切片已完成')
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
        <small>{{ defeat ? '本次冒险结束' : reason === 'victory' ? '通关结算' : '切片结算' }} · 第 {{ stats.depth }} 层 · {{ stats.heroClass }} Lv.{{ stats.level }}</small>
      </div>
    </header>
    <p v-if="tainted" class="badge danger">开发测试局（成绩仍记录，但来源含调试改动）</p>
    <dl class="run-summary-stats" data-testid="run-summary-stats">
      <div><dt>最深楼层</dt><dd>{{ stats.depth }}</dd></div>
      <div><dt>等级</dt><dd>{{ stats.level }}</dd></div>
      <div><dt>行动耗时</dt><dd>{{ stats.turns }}</dd></div>
      <div><dt>收集金币</dt><dd>{{ stats.goldCollected }}</dd></div>
      <div><dt>击杀生物</dt><dd>{{ stats.monstersSlain }}</dd></div>
      <div><dt>击败 Boss</dt><dd>{{ stats.bossesSlain }}</dd></div>
      <div><dt>炼金物品</dt><dd>{{ stats.itemsCrafted }}</dd></div>
      <div><dt>进食</dt><dd>{{ stats.foodEaten }}</dd></div>
      <div><dt>挑战</dt><dd>{{ stats.challenges }}</dd></div>
      <div class="seed-line"><dt>种子</dt><dd data-testid="run-summary-seed">{{ stats.seed }}</dd></div>
    </dl>
    <ScoreBreakdownWindow :summary="summary" />
    <div class="button-row run-summary-actions">
      <button type="button" data-testid="outcome-inspect" @click="emit('inspect')">查看本局</button>
      <button type="button" data-testid="outcome-report" @click="emit('report')">导出问题报告</button>
      <button type="button" data-testid="outcome-rankings" @click="emit('rankings')">排行榜</button>
      <button type="button" class="danger-action" data-testid="outcome-restart" @click="emit('restart')">重新开始</button>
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
