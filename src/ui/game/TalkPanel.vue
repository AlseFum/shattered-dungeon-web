<script setup lang="ts">
/*
 * Quest/shopkeeper dialogue. Upstream shows one `WndTitledMessage` page at a
 * time for these intros (`Blacksmith`, `Wandmaker`, `Imp` v4 emit `pages`), so
 * the panel keeps a page cursor instead of dumping every paragraph at once.
 * A single-page dialogue renders exactly like before, without a pager.
 */
import { computed, ref, watch } from 'vue'
import type { WindowIconSpec } from './window-icons'
import TitledMessageWindow from './TitledMessageWindow.vue'
import { t } from './i18n'

const props = defineProps<{
  title: string
  icon: WindowIconSpec | null
  pages: readonly string[]
}>()

const index = ref(0)
const pageCount = computed(() => Math.max(props.pages.length, 1))
const current = computed(() => props.pages[Math.min(index.value, pageCount.value - 1)] ?? '')
const canPrev = computed(() => index.value > 0)
const canNext = computed(() => index.value < pageCount.value - 1)
function step(delta: number): void {
  index.value = Math.min(pageCount.value - 1, Math.max(0, index.value + delta))
}

// A new log entry (another NPC line, or a follow-up talk page) restarts paging.
watch(() => props.pages, () => { index.value = 0 })
</script>

<template>
  <section data-testid="talk-panel" class="talk-panel">
    <TitledMessageWindow :title="title" :icon="icon" :body="current" />
    <nav v-if="pageCount > 1" class="talk-pager" data-testid="talk-pager" :aria-label="t('talk.pageNav')">
      <button type="button" class="talk-page-button" data-testid="talk-page-prev" :disabled="!canPrev" @click="step(-1)">{{ t('talk.prevPage') }}</button>
      <span class="talk-page-counter" data-testid="talk-page-counter">{{ index + 1 }} / {{ pageCount }}</span>
      <button type="button" class="talk-page-button" data-testid="talk-page-next" :disabled="!canNext" @click="step(1)">{{ t('talk.nextPage') }}</button>
    </nav>
  </section>
</template>