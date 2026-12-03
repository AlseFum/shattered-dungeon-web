<script setup lang="ts">
import { emphasisHtml } from './hero-select-content'
import type { ComboMoveId, ComboMoveView } from './combo-presentation'
import { t } from './i18n'

defineProps<{
  count: number
  moves: readonly ComboMoveView[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  select: [move: ComboMoveId]
  cancel: []
}>()
</script>

<template>
  <section comp-name="ComboMovePanel" class="combo-panel" data-testid="combo-panel" :data-combo-count="count">
    <div class="panel-summary">
      <span><strong>{{ t('ui.comboCount',{count}) }}</strong></span>
      <span class="muted">{{ t('ui.comboChoose') }}</span>
    </div>
    <div class="combo-move-list" role="group" :aria-label="t('ui.comboAria')">
      <button
        v-for="move in moves"
        :key="move.id"
        type="button"
        class="item-action"
        style="text-align: left"
        :data-testid="`combo-move-${move.id}`"
        :data-combo-move="move.id"
        :data-available="move.available"
        :disabled="disabled || !move.available"
        @click="emit('select', move.id)"
      >
        <span><strong>{{ move.name }}</strong> {{ move.requirement }}</span>
        <br />
        <span class="item-description" v-html="emphasisHtml(move.description)" />
        <br />
        <small class="muted">{{ move.needsTarget ? t('ui.comboNeedsTarget') : t('ui.comboNoTarget') }}</small>
      </button>
    </div>
    <button type="button" class="text-back" data-testid="combo-cancel" @click="emit('cancel')">{{ t('common.cancel') }}</button>
  </section>
</template>
