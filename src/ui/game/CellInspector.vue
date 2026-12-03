<script setup lang="ts">
/*
 * Developer-only cell inspector. Vue/DOM overlay, never drawn into the Canvas.
 * Dragging must not reach the map input layer; all pointer events stay on the panel.
 */
import { nextTick, onMounted, ref, watch } from 'vue'
import { t } from './i18n'

const props = defineProps<{ cell: number | null; details: string; collapsed: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const root = ref<HTMLElement | null>(null)
const x = ref(12)
const y = ref(72)
let drag: { pointerId: number; dx: number; dy: number } | null = null

function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(Math.max(min, max), value)) }
function parentRect(): DOMRect | null {
  const el = root.value?.parentElement
  return el ? el.getBoundingClientRect() : null
}
function placeInitial() {
  const rect = parentRect()
  const el = root.value
  if (!rect || !el) return
  x.value = clamp(rect.width - el.offsetWidth - 12, 4, Math.max(4, rect.width - el.offsetWidth - 4))
  y.value = clamp(110, 4, Math.max(4, rect.height - el.offsetHeight - 4))
}
function startDrag(event: PointerEvent) {
  if (event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  const el = root.value
  if (!el) return
  el.setPointerCapture(event.pointerId)
  drag = { pointerId: event.pointerId, dx: event.clientX - el.getBoundingClientRect().left, dy: event.clientY - el.getBoundingClientRect().top }
}
function moveDrag(event: PointerEvent) {
  if (!drag || drag.pointerId !== event.pointerId) return
  event.preventDefault()
  event.stopPropagation()
  const rect = parentRect()
  const el = root.value
  if (!rect || !el) return
  x.value = clamp(event.clientX - rect.left - drag.dx, 0, Math.max(0, rect.width - el.offsetWidth))
  y.value = clamp(event.clientY - rect.top - drag.dy, 0, Math.max(0, rect.height - el.offsetHeight))
}
function endDrag(event: PointerEvent) {
  if (!drag || drag.pointerId !== event.pointerId) return
  drag = null
  root.value?.releasePointerCapture(event.pointerId)
}
watch(() => props.collapsed, async () => {
  const el = root.value
  const rect = parentRect()
  if (!el || !rect) return
  const right = x.value + el.offsetWidth
  await nextTick()
  x.value = clamp(right - el.offsetWidth, 0, Math.max(0, rect.width - el.offsetWidth))
})
onMounted(async () => { await nextTick(); placeInitial() })
</script>

<template>
  <aside
    comp-name="CellInspector"
    ref="root"
    class="cell-inspector"
    :class="{ collapsed }"
    data-testid="cell-inspector"
    :style="{ left: `${x}px`, top: `${y}px` }"
    @pointerdown.stop
    @pointermove.stop="moveDrag"
    @pointerup.stop="endDrag"
    @pointercancel.stop="endDrag"
  >
    <header class="cell-inspector-head" @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag">
      <strong>{{ t('ui.cellHeader') }}</strong>
      <span v-if="!collapsed" class="cell-inspector-coords">{{ cell === null ? '—' : `#${cell}` }}</span>
      <button type="button" class="cell-inspector-close" :aria-label="collapsed ? t('ui.cellExpand') : t('ui.cellCollapse')" :aria-expanded="!collapsed" data-testid="cell-inspector-toggle" @pointerdown.stop @click.stop="emit('toggle')">{{ collapsed ? '▸' : '▾' }}</button>
    </header>
    <template v-if="!collapsed">
      <pre v-if="cell !== null" class="cell-inspector-body" data-testid="cell-inspector-body">{{ details }}</pre>
      <p v-else class="cell-inspector-empty">{{ t('ui.cellEmpty') }}</p>
    </template>
  </aside>
</template>

<style scoped>
.cell-inspector {
  position: absolute;
  z-index: 9;
  width: min(220px, calc(100% - 16px));
  max-height: min(42%, 230px);
  overflow: hidden;
  border: 1px solid #4b584b;
  border-radius: 6px;
  background: #0c1714ed;
  box-shadow: 0 8px 26px #000a;
  backdrop-filter: blur(5px);
  color: #d8d2bd;
  font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  touch-action: none;
}
.cell-inspector.collapsed { width: fit-content; max-width: 220px; }
.cell-inspector-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  padding: 3px 5px 3px 8px;
  border-bottom: 1px solid #34443a;
  background: #19281f;
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.cell-inspector.collapsed { width: fit-content; max-width: 220px; }
.cell-inspector-head:active { cursor: grabbing; }
.cell-inspector-head strong { color: #d9c483; font: 600 12px/1.2 ui-monospace, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cell-inspector-coords { color: #9fb39a; font-size: 11px; }
.cell-inspector-close { margin-left: auto; width: 22px; height: 22px; padding: 0; border: 0; background: transparent; color: #cbbf9d; font: 17px/1 ui-monospace, monospace; cursor: pointer; }
.cell-inspector-close:hover { color: #fff1c9; }
.cell-inspector-body { margin: 0; padding: 6px 7px; max-height: 195px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.cell-inspector-empty { margin: 0; padding: 8px; color: #a9a58e; }
</style>
