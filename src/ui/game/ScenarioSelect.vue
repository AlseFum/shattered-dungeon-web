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
  if (scenario.hazardPatches?.length) return t('ui.scenarioHazard',{count:scenario.hazardPatches.length})
  if (scenario.shopDepth !== undefined) return t('ui.scenarioShop')
  if (scenario.alchemyEnergy !== undefined) return t('ui.scenarioAlchemy')
  if (scenario.showcaseAppearanceItems) return t('ui.scenarioAppearance')
  return t('ui.scenarioMobs',{count:scenario.mobs.length})
}
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}
if (typeof window !== 'undefined') window.addEventListener('keydown', onKeydown)
import { onBeforeUnmount } from 'vue'
import { t } from './i18n'
onBeforeUnmount(() => { if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown) })
</script>

<template>
  <div comp-name="ScenarioSelect" class="scenario-select" data-testid="scenario-select" @click.self="emit('close')">
    <section class="scenario-card" role="dialog" aria-modal="true" :aria-label="t('ui.scenarioAria')">
      <header class="scenario-header">
        <h2 data-testid="scenario-title">{{ t('ui.scenarioTitle') }}</h2>
        <button type="button" class="scenario-close" data-testid="scenario-close" :aria-label="t('common.close')" @click="emit('close')">×</button>
      </header>
      <p class="scenario-note">{{ t('ui.scenarioNote') }}</p>
      <div class="scenario-list">
        <article v-for="scenario in TEST_SCENARIOS" :key="scenario.id" class="scenario-entry" :data-testid="`scenario-${scenario.id}`">
          <div class="scenario-copy">
            <h3>{{ scenario.name }}</h3>
            <p>{{ scenario.description }}</p>
            <p class="scenario-meta">{{ dimensions(scenario.layout) }} · {{ HERO_CLASS_NAMES[scenario.heroClass] }} · {{ featureLabel(scenario) }}</p>
          </div>
          <button type="button" class="scenario-start" :data-testid="`scenario-start-${scenario.id}`" @click="emit('select', scenario.id)">{{ t('ui.load') }}</button>
        </article>
      </div>
      <footer class="scenario-footer">
        <span>{{ t('ui.scenarioFooter') }}</span>
        <button type="button" data-testid="scenario-cancel" @click="emit('close')">{{ t('common.back') }}</button>
      </footer>
    </section>
  </div>
</template>
