<script setup lang="ts">
/*
 * WndQuickBag (Chrome.Type.TOAST_TR) as a Web window.
 *
 * Contents/sort come from quickbag.ts (WndQuickBag.quickBagComparator).
 * A normal click executes the item's default action, matching upstream's
 * `InventorySlot.onClick -> item.execute(hero)`. Long-press/right-click opens
 * the read-only WndUseItem-style detail; cancellation never fires an action.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ItemIcon from './ItemIcon.vue'
import { useItemAppearances } from './item-appearance-context'
import { actionName, itemPresentation } from './presentation'
import { artifactStatusText, itemStatLines } from './item-stats'
import { contentDescriptionHtml } from './content-descriptions'
import { QUICK_BAG_NOTE } from './quickbag'
import type { ItemState } from '../../game/contracts'
import { t } from './i18n'

const props = defineProps<{ items: readonly ItemState[]; disabled: boolean }>()
const appearances = useItemAppearances()
function present(item: ItemState) { return itemPresentation(item, appearances.value?.[item.typeId] ?? null) }
const emit = defineEmits<{ use: [item: ItemState] }>()

const detailId = ref<string | null>(null)
const detail = computed(() => props.items.find(item => item.id === detailId.value) ?? null)
const grid = ref<HTMLElement>()
const detailBack = ref<HTMLButtonElement>()
let pressTimer: ReturnType<typeof setTimeout> | undefined
let suppressClick = false

watch(() => props.items.map(item => item.id).join(','), () => {
  if (detailId.value && !props.items.some(item => item.id === detailId.value)) detailId.value = null
})

function showDetail(item: ItemState): void {
  detailId.value = item.id
  void nextTick(() => detailBack.value?.focus())
}

function closeDetail(): void {
  detailId.value = null
  void nextTick(() => focusFirstSlot())
}

function focusFirstSlot(): void {
  grid.value?.querySelector<HTMLButtonElement>('button')?.focus()
}

function pressStart(item: ItemState): void {
  clearPress()
  pressTimer = setTimeout(() => {
    suppressClick = true
    showDetail(item)
  }, 450)
}

function clearPress(): void {
  if (pressTimer !== undefined) {
    clearTimeout(pressTimer)
    pressTimer = undefined
  }
}

function choose(item: ItemState): void {
  if (suppressClick) {
    suppressClick = false
    return
  }
  if (props.disabled) return
  emit('use', item)
}

function useDetail(): void {
  if (!detail.value || props.disabled) return
  emit('use', detail.value)
}

function actionLabel(item: ItemState): string {
  const action = present(item).action
  return action ? actionName[action] : t('ui.quickbagView')
}

/** Return only from the nested item window; the next Back closes the bag. */
function back(): boolean {
  if (!detailId.value) return false
  closeDetail()
  return true
}
defineExpose({ back })

onMounted(() => {
  requestAnimationFrame(focusFirstSlot)
})
onBeforeUnmount(clearPress)
</script>

<template>
  <section comp-name="QuickBagWindow" class="quickbag-panel" data-testid="quickbag-panel" :data-item-count="items.length">
    <div ref="grid" class="quickbag-grid" role="grid" :aria-label="t('ui.quickbagAria')" data-testid="quickbag-grid">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        role="gridcell"
        class="quickbag-slot" data-ui-click="slot"
        :class="{ equipped: item.location.kind === 'equipped' }"
        :data-testid="`quickbag-slot-${item.id}`"
        :data-item-id="item.id"
        :data-action="present(item).action ?? ''"
        :title="`${present(item).name} · ${actionLabel(item)}`"
        :aria-label="t('ui.quickbagItemAria',{name:present(item).name,action:actionLabel(item)})"
        :disabled="disabled"
        @click="choose(item)"
        @pointerdown="pressStart(item)"
        @pointerup="clearPress"
        @pointerleave="clearPress"
        @pointercancel="clearPress"
        @contextmenu.prevent="showDetail(item)"
        @keydown.shift.enter.prevent="showDetail(item)"
      >
        <ItemIcon :item="item" :scale="2" />
        <span class="quickbag-count" v-if="item.quantity > 1">×{{ item.quantity }}</span>
        <span class="quickbag-artifact" v-if="artifactStatusText(item)">{{ artifactStatusText(item) }}</span>
        <span class="quickbag-equipped" v-if="item.location.kind === 'equipped'" aria-hidden="true">E</span>
      </button>
      <p v-if="!items.length" class="quickbag-empty" data-testid="quickbag-empty">{{ t('ui.quickbagEmpty') }}</p>
    </div>
    <p class="quickbag-note">{{ QUICK_BAG_NOTE }}</p>

    <div v-if="detail" class="quickbag-detail" data-testid="quickbag-detail" :data-item-id="detail.id">
      <div class="quickbag-detail-head">
        <ItemIcon :item="detail" :scale="4" />
        <div>
          <h3>{{ present(detail).name }}</h3>
          <small>{{ t('ui.quickbagMeta',{category:present(detail).category,quantity:detail.quantity}) }}<template v-if="detail.location.kind === 'equipped'"> · {{ t('ui.equipped') }}</template></small>
        </div>
      </div>
      <p class="quickbag-description" v-html="contentDescriptionHtml(detail.typeId, detail)"></p>
      <dl v-if="itemStatLines(detail).length" class="quickbag-stats">
        <div v-for="line in itemStatLines(detail)" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></div>
      </dl>
      <div class="button-row quickbag-detail-actions">
        <button ref="detailBack" type="button" data-testid="quickbag-detail-back" @click="closeDetail">{{ t('ui.backToQuickbar') }}</button>
        <button type="button" class="primary" data-testid="quickbag-detail-use" :disabled="disabled" @click="useDetail">{{ actionLabel(detail) }}</button>
      </div>
    </div>
  </section>
</template>
