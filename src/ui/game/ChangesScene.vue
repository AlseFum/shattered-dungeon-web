<script setup lang="ts">
/*
 * ChangesScene — project-local changelog placeholder.
 *
 * The upstream `scenes/ChangesScene.java` changelist is intentionally not
 * shipped: this is a separate Web project and its release notes will be
 * authored here. Until that content exists the title-menu destination stays
 * available with an explicit empty state instead of upstream ShPD history.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import { t } from './i18n'

const props = defineProps<{ motion?: boolean }>()
const emit = defineEmits<{ back: [] }>()

const root = ref<HTMLElement | null>(null)

function iconStyle() {
  const scale = 3
  return {
    width: `${15 * scale}px`,
    height: `${15 * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `${-85 * scale}px 0px`,
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  emit('back')
}

onMounted(() => {
  root.value?.focus()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <section ref="root" class="title-scene title-window-scene changes-scene" data-testid="changes-scene" tabindex="-1">
    <TitleBackdrop :motion="props.motion ?? false" />
    <div class="title-window-shade" aria-hidden="true"></div>
    <header class="title-window-header changes-heading">
      <span class="title-window-icon changes-title-icon" :style="iconStyle()" aria-hidden="true"></span>
      <h1 data-testid="changes-title">{{ t('title.changes') }}</h1>
    </header>
    <button type="button" class="title-window-exit changes-exit" data-testid="changes-back" :aria-label="t('common.backToTitle')" @click="emit('back')"><span class="pixel-ui-icon pixel-close" aria-hidden="true"></span></button>

    <div class="title-window-panel changes-frame">
      <div class="changes-empty" data-testid="changes-empty">
        <span class="changes-empty-icon" :style="iconStyle()" aria-hidden="true"></span>
        <h2>{{ t('changes.emptyTitle') }}</h2>
        <p>{{ t('changes.emptyBody') }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.game-app .changes-frame {
  top: 50%;
  bottom: auto;
  transform: translate(-50%, -50%);
  width: min(520px, calc(100vw - 32px));
  min-height: 260px;
  align-items: center;
  justify-content: center;
  padding: 24px 20px;
  text-align: center;
}
.changes-heading { position: absolute; }
.changes-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 360px; }
.changes-empty-icon { display: block; image-rendering: pixelated; flex: none; }
.changes-empty h2 { margin: 4px 0 0; color: #ffff44; font-size: 18px; line-height: 1.4; }
.changes-empty p { margin: 0; color: #c6c1ac; font-size: 12px; line-height: 1.7; }
@media (max-width: 640px) {
  .game-app .changes-frame { top: 50%; bottom: auto; width: calc(100vw - 24px); min-height: 240px; padding: 20px 16px; }
  .changes-empty h2 { font-size: 16px; }
  .changes-empty p { font-size: 11px; }
}
</style>
