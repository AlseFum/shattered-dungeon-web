<script setup lang="ts">
import type { LogEntry } from '../../game/contracts'
import { logText } from './presentation'
import { t } from './i18n'

defineProps<{ entries: readonly LogEntry[] }>()
</script>

<template>
  <section data-testid="log-panel" class="log-panel">
    <ol class="full-log" role="log" aria-live="polite">
      <li v-for="entry in entries" :key="entry.sequence" :class="entry.level">{{ logText(entry) }}</li>
      <li v-if="!entries.length" class="log-empty">{{ t('hud.logEmptyShort') }}</li>
    </ol>
  </section>
</template>
