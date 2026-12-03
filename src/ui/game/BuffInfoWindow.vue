<script setup lang="ts">
/*
 * WndInfoBuff. IconTitle uses the large BuffIcon atlas frame and the description
 * comes from the pinned Buff.desc() text (buff-description.ts). Read-only.
 */
import { computed } from 'vue'
import WindowIcon from './WindowIcon.vue'
import { emphasisHtml } from './hero-select-content'
import type { BuffView } from './buff-presentation'
import { t } from './i18n'

const props = defineProps<{
  view: BuffView
  description: string | null
  remainingTurns: number | null
}>()
const toneName = computed(() => ({ positive: t('ui.buffPositive'), negative: t('ui.buffNegative'), neutral: t('ui.buffNeutral') } as const)[props.view.tone])
const body = computed(() => props.description ?? t('ui.buffMissing'))
</script>

<template>
  <section comp-name="BuffInfoWindow" class="buff-info" data-testid="buff-info" :data-buff-type="view.typeId" :data-tone="view.tone">
    <header class="buff-info-head">
      <WindowIcon :icon="{ kind: 'buff', icon: view.icon, ...(view.text ? { text: view.text } : {}) }" :scale="3" />
      <div class="buff-info-heading">
        <h3 data-testid="buff-info-name">{{ view.name }}</h3>
        <small>{{ toneName }}<template v-if="remainingTurns !== null && remainingTurns > 0">{{ t('ui.buffRemaining',{turns:remainingTurns}) }}</template></small>
      </div>
    </header>
    <p class="buff-info-description" data-testid="buff-info-description" v-html="emphasisHtml(body)"></p>
  </section>
</template>
