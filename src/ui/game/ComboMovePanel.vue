<script setup lang="ts">
import { emphasisHtml } from './hero-select-content'
import type { ComboMoveId, ComboMoveView } from './combo-presentation'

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
      <span><strong>连击 {{ count }}</strong></span>
      <span class="muted">选择连击战技</span>
    </div>
    <div class="combo-move-list" role="group" aria-label="连击战技">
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
        <small class="muted">{{ move.needsTarget ? '需要目标' : '无需目标' }}</small>
      </button>
    </div>
    <button type="button" class="text-back" data-testid="combo-cancel" @click="emit('cancel')">取消</button>
  </section>
</template>
