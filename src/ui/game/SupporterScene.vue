<script setup lang="ts">
/*
 * Presentation-only port of `scenes/SupporterScene` (SPD 57a4e06a).
 * Text comes from the upstream `scenes` bundle so it stays identical to the
 * Java game's localized copy; the Patreon link carries the same UTM tags.
 */
import { computed, onMounted, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import { hasMessage, messageText } from './messages'

const props = defineProps<{ motion: boolean }>()
const emit = defineEmits<{ back: [] }>()
const root = ref<HTMLElement | null>(null)
onMounted(() => root.value?.focus())

function text(key: string, fallback: string): string {
  return hasMessage(key) ? messageText(key) : fallback
}

const title = computed(() => text('scenes.supporterscene.title', '支持游戏开发'))
const intro = computed(() => text(
  'scenes.supporterscene.intro',
  '我不希望破碎的像素地牢沾染任何广告或侵入性微交易要素。那些东西毁了不知多少免费游戏。相应地，我希望玩家们能对本游戏进行直接的支持！',
))
const patreon = computed(() => text(
  'scenes.supporterscene.patreon_msg',
  '如果您喜欢玩破碎的像素地牢并且想要帮助我持续地开发它，请考虑考虑在_Patreon_上支持我吧！',
))
const englishOnly = computed(() => text(
  'scenes.supporterscene.patreon_english',
  '(请注意：Patreon回报仅提供英文内容)',
))
const linkLabel = computed(() => text('scenes.supporterscene.supporter_link', '前往在Patreon上的主页。'))

/** `RenderedTextBlock` highlight markup plus hard line breaks. */
function marked(source: string): string {
  return source
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/_([^_]+)_/g, '<span class="em">$1</span>')
}

const body = computed(() => `${marked(intro.value)}\n\n${marked(patreon.value)}\n${marked(englishOnly.value)}\n\n- Evan`)

function openPatreon(): void {
  const url = 'https://www.patreon.com/ShatteredPixel'
    + '?utm_source=shatteredpd'
    + '&utm_medium=supporter_page'
    + '&utm_campaign=ingame_link'
  window.open(url, '_blank', 'noopener,noreferrer')
}

void props
</script>

<template>
  <section ref="root" comp-name="SupporterScene" class="title-scene supporter-scene" data-testid="supporter-scene" tabindex="-1" @keydown.esc="emit('back')">
    <TitleBackdrop :motion="motion" />
    <div class="supporter-layout">
      <button type="button" class="supporter-exit" data-testid="supporter-back" aria-label="关闭" @click="emit('back')"><span class="pixel-ui-icon pixel-close" aria-hidden="true" /></button>
      <h1 class="supporter-title" data-testid="supporter-title">{{ title }}</h1>
      <div class="supporter-message" data-testid="supporter-message">
        <span class="supporter-icon" aria-hidden="true" />
        <p class="supporter-text" v-html="body" />
      </div>
      <button type="button" class="supporter-link" data-testid="supporter-link" @click="openPatreon">
        <span class="supporter-coin" aria-hidden="true" />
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
.supporter-coin {
  width: 18px; height: 18px; image-rendering: pixelated;
  background-image: url('/assets/interfaces/icons.png');
  background-size: 768px 384px; background-position: -456px -21px;
}
@media (max-width: 560px) {
  .supporter-title { font-size: 13px; }
  .supporter-message { max-height: 60vh; font-size: 8.5px; }
}
</style>