<script setup lang="ts">
/*
 * WndStory: the pinned scroll-chrome story window used by WndJournal's guide
 * and lore tabs (also the opening region text). Presentation only.
 *
 * Upstream: `WndStory(icon, title, text)` uses `Chrome.Type.SCROLL`, an inverted
 * IconTitle and an inverted RenderedTextBlock, and closes on back/click. The
 * Web keeps the scroll nine-patch, closes on Escape/backdrop/Close, and never
 * dispatches a game command.
 */
import { ref } from 'vue'
import WindowIcon from './WindowIcon.vue'
import { emphasisHtml } from './hero-select-content'
import type { StoryPage } from './story-content'
import { t } from './i18n'

const dialogEl = ref<HTMLDialogElement>()
const closeButton = ref<HTMLButtonElement>()
const page = ref<StoryPage | null>(null)
const emit = defineEmits<{ close: [] }>()

function open(next: StoryPage): void {
  page.value = next
  const dialog = dialogEl.value
  if (!dialog) return
  if (!dialog.open) dialog.showModal()
  requestAnimationFrame(() => closeButton.value?.focus())
}

function close(): void {
  const dialog = dialogEl.value
  if (dialog?.open) dialog.close()
  page.value = null
  emit('close')
}

const SOURCE_LABELS: Readonly<Record<StoryPage['source'], { readonly heading: string; readonly footer: string }>> = Object.freeze({
  guide: { heading: t('ui.storyGuide'), footer: t('ui.storyGuideFooter') },
  alchemy: { heading: t('ui.storyAlchemy'), footer: t('ui.storyAlchemyFooter') },
  intro: { heading: t('ui.storyIntro'), footer: t('ui.storyIntroFooter') },
  lore: { heading: t('ui.storyLore'), footer: t('ui.storyLoreFooter') },
})
const sourceLabel = (source: StoryPage['source']) => SOURCE_LABELS[source].heading

defineExpose({ open, close })
</script>

<template>
  <dialog comp-name="StoryWindow" ref="dialogEl" class="game-dialog story-dialog" data-testid="story-dialog" aria-labelledby="story-title" @cancel.prevent="close" @click.self="close">
    <article v-if="page" comp-name="StoryWindow" class="story-scroll" data-testid="story-window" :data-page-id="page.id" :data-source="page.source">
      <header class="story-head">
        <WindowIcon :icon="page.icon" :scale="2" />
        <div class="story-heading">
          <h2 id="story-title" data-testid="story-title">{{ page.title }}</h2>
          <small>{{ sourceLabel(page.source) }}</small>
        </div>
      </header>
      <div class="story-body" data-testid="story-body">
        <p v-for="(paragraph, index) in page.body.split(/\n{2,}/)" :key="index" v-html="emphasisHtml(paragraph)"></p>
      </div>
      <footer class="story-footer">
        <span class="story-source">{{ SOURCE_LABELS[page.source].footer }}</span>
        <button ref="closeButton" type="button" class="story-close" data-testid="story-close" @click="close">{{ t('common.close') }}</button>
      </footer>
    </article>
  </dialog>
</template>
