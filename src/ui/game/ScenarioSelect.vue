<script setup lang="ts">
/*
 * Manual QA scenario picker. These are fixed-map test fixtures, not normal
 * gameplay content; starting one goes straight into the world (like loading a
 * save) without touching a game slot.
 */
import { HERO_CLASS_NAMES } from '../../game/content'
import { TEST_SCENARIOS, type TestScenarioId } from '../../game/test-scenarios'

const emit = defineEmits<{ select: [id: TestScenarioId]; close: [] }>()

function dimensions(layout: readonly string[]): string {
  return `${layout[0]?.length ?? 0}×${layout.length}`
}
function featureLabel(scenario: { mobs: readonly unknown[]; shopDepth?: number; alchemyEnergy?: number; hazardPatches?: readonly unknown[]; showcaseAppearanceItems?: boolean }): string {
  if (scenario.hazardPatches?.length) return `${scenario.hazardPatches.length} 块气体/环境 + 物品外观`
  if (scenario.shopDepth !== undefined) return '生成商店'
  if (scenario.alchemyEnergy !== undefined) return '生成炼金台'
  if (scenario.showcaseAppearanceItems) return '物品外观展示'
  return `${scenario.mobs.length} 个测试生物`
}
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}
if (typeof window !== 'undefined') window.addEventListener('keydown', onKeydown)
import { onBeforeUnmount } from 'vue'
onBeforeUnmount(() => { if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown) })
</script>

<template>
  <div comp-name="ScenarioSelect" class="scenario-select" data-testid="scenario-select" @click.self="emit('close')">
    <section class="scenario-card" role="dialog" aria-modal="true" aria-label="测试场景">
      <header class="scenario-header">
        <h2 data-testid="scenario-title">测试场景</h2>
        <button type="button" class="scenario-close" data-testid="scenario-close" aria-label="关闭" @click="emit('close')">×</button>
      </header>
      <p class="scenario-note">人工测试用固定地图，直接载入，不占用存档槽。场景默认启用开发工具。</p>
      <div class="scenario-list">
        <article v-for="scenario in TEST_SCENARIOS" :key="scenario.id" class="scenario-entry" :data-testid="`scenario-${scenario.id}`">
          <div class="scenario-copy">
            <h3>{{ scenario.name }}</h3>
            <p>{{ scenario.description }}</p>
            <p class="scenario-meta">{{ dimensions(scenario.layout) }} · {{ HERO_CLASS_NAMES[scenario.heroClass] }} · {{ featureLabel(scenario) }}</p>
          </div>
          <button type="button" class="scenario-start" :data-testid="`scenario-start-${scenario.id}`" @click="emit('select', scenario.id)">载入</button>
        </article>
      </div>
      <footer class="scenario-footer">
        <span>仅用于开发/验收；正常游戏内容不受影响。</span>
        <button type="button" data-testid="scenario-cancel" @click="emit('close')">返回</button>
      </footer>
    </section>
  </div>
</template>
