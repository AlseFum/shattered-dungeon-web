<script setup lang="ts">
/*
 * `WndBlacksmith` — the six service rows the engine exposes on the
 * `blacksmith:menu:*` confirmation request. Costs, labels and enabled flags are
 * authoritative engine data (`BlacksmithWindowState`); this component only
 * renders them and forwards the chosen option through the normal confirm path.
 */
import { computed } from 'vue'
import { stripMessageMarkup } from './messages'

export interface BlacksmithMenuButton {
  readonly option: string
  readonly labelKey: string
  readonly label: string
  readonly cost: number | null
  readonly enabled: boolean
}
export interface BlacksmithMenuState {
  readonly favor: number
  readonly prompt: string
  readonly buttons: readonly BlacksmithMenuButton[]
}

const props = defineProps<{ window: BlacksmithMenuState }>()
const emit = defineEmits<{ choose: [option: string] }>()

const prompt = computed(() => stripMessageMarkup(props.window.prompt).trim())
const rows = computed(() => props.window.buttons.map(button => ({
  ...button,
  text: stripMessageMarkup(button.label).trim(),
})))
</script>

<template>
  <section class="blacksmith-menu" data-testid="blacksmith-menu" :data-favor="window.favor">
    <p class="section-lead blacksmith-prompt" data-testid="blacksmith-prompt">{{ prompt }}</p>
    <div class="blacksmith-services">
      <button
        v-for="row in rows"
        :key="row.option"
        type="button"
        class="blacksmith-service"
        data-testid="blacksmith-option"
        :data-option="row.option"
        :data-cost="row.cost ?? ''"
        :data-enabled="row.enabled ? 'true' : 'false'"
        :disabled="!row.enabled"
        @click="emit('choose', row.option)"
      >
        <span class="blacksmith-service-label">{{ row.text }}</span>
        <span v-if="row.cost !== null" class="blacksmith-service-cost">{{ row.cost }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.blacksmith-menu { display: grid; gap: 10px; }
.blacksmith-prompt { margin: 0; white-space: pre-wrap; }
.blacksmith-services { display: grid; gap: 7px; }
.blacksmith-service {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  width: 100%; padding: 7px 10px; text-align: left;
  background: #3b3b3b; border: 2px solid #6b6b6b; color: #eee;
  box-shadow: inset 0 1px 0 #777, 0 2px 0 #191919;
}
.blacksmith-service:hover:not(:disabled) { background: #484848; border-color: #8a8a8a; }
.blacksmith-service:disabled { color: #888; border-color: #4d4d4d; background: #2f2f2f; }
.blacksmith-service-label { white-space: pre-wrap; line-height: 1.45; }
.blacksmith-service-cost {
  flex: none; min-width: 42px; padding: 1px 6px; text-align: right;
  color: #ffdf6b; border-left: 2px solid #6b6b6b; font-size: 11px;
}
.blacksmith-service:disabled .blacksmith-service-cost { color: #7d7250; }
@media (max-width: 560px) {
  .blacksmith-service { padding: 8px; }
  .blacksmith-service-label { font-size: 11px; }
}
</style>
