<script setup lang="ts">
/*
 * Project support screen.
 *
 * This intentionally does not reuse upstream `scenes/SupporterScene` copy or
 * its Patreon link: this Web port is free, has no monetization, and must not
 * present the original game's donation page as its own.
 */
import { computed, onMounted, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import { t } from './i18n'

const props = defineProps<{ motion: boolean }>()
const emit = defineEmits<{ back: [] }>()
const root = ref<HTMLElement | null>(null)
onMounted(() => root.value?.focus())

const PROJECT_URL = 'https://github.com/AlseFum/shattered-dungeon-web'

const title = computed(() => t('supporter.title'))
const body = computed(() => [
  marked(t('supporter.intro')),
  marked(t('supporter.body')),
  marked(t('supporter.note')),
].join('\n\n'))
const linkLabel = computed(() => t('supporter.action'))
const closeLabel = computed(() => t('supporter.close'))

/** `RenderedTextBlock` highlight markup plus hard line breaks. */
function marked(source: string): string {
  return source
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/_([^_]+)_/g, '<span class="em">$1</span>')
}

function openProject(): void {
  window.open(PROJECT_URL, '_blank', 'noopener,noreferrer')
}

void props
</script>

<template>
  <section ref="root" comp-name="SupporterScene" class="title-scene supporter-scene" data-testid="supporter-scene" tabindex="-1" @keydown.esc="emit('back')">
    <TitleBackdrop :motion="motion" />
    <div class="supporter-layout">
      <button type="button" class="supporter-exit" data-testid="supporter-back" :aria-label="closeLabel" @click="emit('back')"><span class="pixel-ui-icon pixel-close" aria-hidden="true" /></button>
      <h1 class="supporter-title" data-testid="supporter-title">{{ title }}</h1>
      <div class="supporter-message" data-testid="supporter-message">
        <span class="supporter-icon" aria-hidden="true" />
        <p class="supporter-text" v-html="body" />
      </div>
      <button type="button" class="supporter-link" data-testid="supporter-link" @click="openProject">
        <span class="supporter-star" aria-hidden="true">★</span>
        <span>{{ linkLabel }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.supporter-layout {
  position: absolute; inset: 0; z-index: 2;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 2px; padding: 40px 16px 20px; font-family: var(--pixel-font);
}
.supporter-exit {
  position: absolute; top: 8px; right: 8px;
  width: 30px; height: 22px; min-height: 22px; padding: 0; border: 0; background: transparent;
}
.supporter-title {
  margin: 0 0 14px; font-size: 15px; font-weight: 400; color: #ffff44;
  text-shadow: 1px 1px 0 #000;
}
.supporter-message {
  position: relative; width: min(430px, 100%); max-height: min(66vh, 430px); overflow-y: auto;
  padding: 12px 12px 16px;
  border: 4px solid transparent;
  border-image: url('/assets/interfaces/derived/button-grey.png') 2 fill / 4px / 0 stretch;
  background: #00000033; font-size: 9px; line-height: 1.6; color: #ddd;
}
.supporter-text { margin: 0; padding-bottom: 18px; }
.supporter-text :deep(.em) { color: #ffff44; }
.supporter-icon {
  position: absolute; right: 10px; bottom: 6px; width: 48px; height: 48px;
  background-image: url('/assets/interfaces/icons.png');
  background-size: 768px 384px; background-position: -357px 0;
  image-rendering: pixelated; opacity: .9;
}
.supporter-link {
  margin-top: 2px; width: min(430px, 100%); height: 44px;
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  border: 4px solid transparent;
  border-image: url('/assets/interfaces/derived/button-grey.png') 2 fill / 4px / 0 stretch;
  background: transparent; color: #ffff44; font-family: var(--pixel-font); font-size: 9px;
  text-shadow: 1px 1px 0 #000;
}
.supporter-link:hover { filter: brightness(1.2); }
.supporter-star { color: #ffff44; font-size: 13px; line-height: 1; }
@media (max-width: 560px) {
  .supporter-title { font-size: 16px; }
  .supporter-message { max-height: 64vh; padding: 14px 14px 20px; font-size: 11px; line-height: 1.7; }
  .supporter-link { height: 48px; font-size: 11px; }
  .supporter-star { font-size: 15px; }
  .supporter-exit { top: 6px; right: 6px; width: 40px; height: 40px; min-height: 40px; }
}
</style>