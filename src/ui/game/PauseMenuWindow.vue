<script setup lang="ts">
/*
 * WndGame: the in-game adventure menu. Button order and visibility match the
 * pinned upstream class: Settings, Challenges (only with an active mask),
 * Start/Rankings when there is no living hero, then Main menu. Upstream has no
 * save button; the browser slot store autosaves after each action, and the Main
 * menu action persists before returning to the title.
 */
import { computed } from 'vue'
import { t } from './i18n'
import { hasMessage, messageText } from './messages'

defineProps<{ notice?: string; storageError?: string; dead: boolean; challengeMask: number }>()
const emit = defineEmits<{ settings: []; challenges: []; start: []; rankings: []; title: [] }>()

function label(key: string, fallback: string): string {
  return hasMessage(key) ? messageText(key) : fallback
}
const labels = computed(() => ({
  settings: label('windows.wndgame.settings', t('pause.settings')),
  challenges: label('windows.wndgame.challenges', t('pause.challenges')),
  start: label('windows.wndgame.start', t('pause.start')),
  rankings: label('windows.wndgame.rankings', t('pause.rankings')),
  menu: label('windows.wndgame.menu', t('pause.menu')),
}))
</script>

<template>
  <section comp-name="PauseMenuWindow" class="pause-panel" data-testid="pause-panel">
    <div class="pause-menu">
      <button type="button" data-testid="pause-settings" @click="emit('settings')">
        <span class="pixel-ui-icon pixel-prefs" aria-hidden="true"></span>
        <span class="pause-label"><strong>{{ labels.settings }}</strong></span>
      </button>
      <button v-if="challengeMask > 0" type="button" data-testid="pause-challenges" @click="emit('challenges')">
        <span class="pixel-ui-icon pixel-challenge" aria-hidden="true"></span>
        <span class="pause-label"><strong>{{ labels.challenges }}</strong></span>
      </button>
      <button v-if="dead" type="button" class="start-action" data-testid="pause-start" @click="emit('start')">
        <span class="pixel-ui-icon pixel-enter" aria-hidden="true"></span>
        <span class="pause-label"><strong>{{ labels.start }}</strong></span>
      </button>
      <button v-if="dead" type="button" data-testid="pause-rankings" @click="emit('rankings')">
        <span class="pixel-ui-icon pixel-ranking" aria-hidden="true"></span>
        <span class="pause-label"><strong>{{ labels.rankings }}</strong></span>
      </button>
      <button type="button" data-testid="pause-menu" @click="emit('title')">
        <span class="pixel-ui-icon pixel-display" aria-hidden="true"></span>
        <span class="pause-label"><strong>{{ labels.menu }}</strong></span>
      </button>
    </div>
    <p v-if="notice" class="pause-status" role="status" data-testid="pause-status">{{ notice }}</p>
    <p v-else-if="storageError" class="pause-status warning" role="alert" data-testid="pause-storage-error">{{ storageError }}</p>
  </section>
</template>
