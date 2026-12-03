<script setup lang="ts">
/*
 * WndTextInput content: a single text area stacked over the window that opened
 * it. Upstream opens this when an item gets a custom note and when a journal
 * note is written; the dialog owns focus, the character counter and the
 * confirm/cancel buttons, while the caller keeps the engine command.
 */
import { nextTick, onMounted, ref } from 'vue'
import { t } from './i18n'

const props = withDefaults(defineProps<{
  title: string
  label?: string
  initial?: string
  maxlength?: number
}>(), { label: '', initial: '', maxlength: 500 })

const emit = defineEmits<{ confirm: [value: string]; cancel: [] }>()
const value = ref(props.initial)
const field = ref<HTMLTextAreaElement>()

onMounted(() => { void nextTick(() => field.value?.focus()) })

function confirm(): void {
  emit('confirm', value.value)
}
</script>

<template>
  <div class="text-input-overlay" data-testid="text-input-overlay" @click.self="emit('cancel')">
    <section class="text-input-window" role="dialog" aria-modal="true" :aria-label="title" data-testid="text-input-window">
      <header class="text-input-head">
        <h3>{{ title }}</h3>
        <button type="button" class="text-input-close" data-testid="text-input-close" :aria-label="t('common.cancel')" @click="emit('cancel')">×</button>
      </header>
      <label class="text-input-field">
        <span>{{ label || t('note.bodyLabel') }}</span>
        <textarea
          ref="field"
          v-model="value"
          :maxlength="maxlength"
          rows="4"
          data-testid="text-input-field"
          :placeholder="t('note.placeholder')"
          @keydown.esc.prevent.stop="emit('cancel')"
          @keydown.ctrl.enter.prevent="confirm"
          @keydown.meta.enter.prevent="confirm"
        ></textarea>
      </label>
      <div class="text-input-meta">
        <small data-testid="text-input-count">{{ value.length }}/{{ maxlength }}</small>
        <small>{{ t('note.shortcutHint') }}</small>
      </div>
      <div class="button-row text-input-actions">
        <button type="button" class="primary" data-testid="text-input-confirm" @click="confirm">{{ t('common.confirm') }}</button>
        <button type="button" data-testid="text-input-cancel" @click="emit('cancel')">{{ t('common.cancel') }}</button>
      </div>
    </section>
  </div>
</template>