<script setup lang="ts">
import type { IconFrame } from './presentation'
/*
 * TitleScene — layout/menu port of scenes/TitleScene.java.
 *
 * Composition follows the pinned upstream: full-screen TitleBackground,
 * portrait/landscape TITLE banner (interfaces/banners.png), TITLE_GLOW overlay,
 * two Fireball torches, then the upstream button order/rows:
 *   play + support, rankings/journal/news, settings/changes/about
 * in landscape, and the five portrait rows. Buttons use the pinned
 * Chrome.GREY_BUTTON_TR slice and interfaces/icons.png crops.
 *
 * The web port has no ExitButton (no desktop process) and no News/Update
 * services; those destinations are explicit not-implemented panels in
 * GameApp. Play opens the temporary Web hero-select panel until
 * HeroSelectScene is ported.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import TitleTorch from './TitleTorch.vue'
import { t } from './i18n'

const props = defineProps<{ motion: boolean; version: string }>()
const propsMotion = computed(() => props.motion)
const emit = defineEmits<{
  play: []
  support: []
  rankings: []
  journal: []
  news: []
  changes: []
  settings: []
  about: []
}>()


const ICONS: Record<string, IconFrame> = {
  enter: { x: 0, y: 0, w: 16, h: 16 },
  gold: { x: 17, y: 0, w: 17, h: 16 },
  rankings: { x: 34, y: 0, w: 17, h: 16 },
  news: { x: 68, y: 0, w: 16, h: 15 },
  changes: { x: 85, y: 0, w: 15, h: 15 },
  prefs: { x: 102, y: 0, w: 14, h: 14 },
  shpx: { x: 119, y: 0, w: 16, h: 16 },
  journal: { x: 136, y: 0, w: 17, h: 15 },
  chevron: { x: 240, y: 16, w: 13, h: 10 },
}

// Computed so switching the UI locale relabels the menu in place.
const BUTTONS = computed(() => [
  { id: 'play', label: t('ui.menuPlay'), icon: 'enter', event: 'play' },
  { id: 'support', label: t('ui.menuSupport'), icon: 'gold', event: 'support' },
  { id: 'rankings', label: t('ui.menuRankings'), icon: 'rankings', event: 'rankings' },
  { id: 'journal', label: t('ui.menuJournal'), icon: 'journal', event: 'journal' },
  { id: 'news', label: t('ui.menuNews'), icon: 'news', event: 'news' },
  { id: 'settings', label: t('ui.menuSettings'), icon: 'prefs', event: 'settings' },
  { id: 'changes', label: t('ui.menuChanges'), icon: 'changes', event: 'changes' },
  { id: 'about', label: t('ui.menuAbout'), icon: 'shpx', event: 'about' },
] as const)

const emitAction: Record<string, () => void> = {
  play: () => emit('play'),
  support: () => emit('support'),
  rankings: () => emit('rankings'),
  journal: () => emit('journal'),
  news: () => emit('news'),
  changes: () => emit('changes'),
  settings: () => emit('settings'),
  about: () => emit('about'),
}

const viewport = ref({ w: typeof window === 'undefined' ? 1280 : window.innerWidth, h: typeof window === 'undefined' ? 800 : window.innerHeight })
const faded = ref(false)
const reducedMotion = ref(false)
const animate = computed(() => propsMotion.value && !reducedMotion.value)

function measure(): void {
  viewport.value = { w: window.innerWidth, h: window.innerHeight }
}

const layout = computed(() => {
  const { w, h } = viewport.value
  const landscape = w > h
  // BannerSprites: TITLE_LAND = uvRect(0,100,240,157) -> 240x57 frames;
  // TITLE_PORT = uvRect(0,0,139,100) -> 139x100.
  const frameW = landscape ? 240 : 139
  const frameH = landscape ? 57 : 100
  const targetW = landscape ? Math.min(w * 0.46, 700) : Math.min(w * 0.82, 380)
  const heightCap = landscape ? h * 0.40 : h * 0.40
  const scale = Math.max(1.05, Math.min(targetW / frameW, heightCap / frameH, landscape ? 3 : 2.8))
  const bannerW = frameW * scale
  const bannerH = frameH * scale
  const topRegion = Math.max(bannerH - 6 * scale, h * 0.45)
  const titleY = Math.max(6, (topRegion - bannerH) / 2)
  const buttonHeight = Math.max(38, Math.min(56, 20 * scale * 0.92))
  const gap = Math.max(7, Math.min(18, 5.5 * scale))
  const areaW = landscape ? Math.min(700, 234 * scale) : Math.min(380, 133 * scale)
  const rows = landscape ? 3 : 5
  const buttonsHeight = rows * buttonHeight + (rows - 1) * gap
  const buttonsTop = Math.max(titleY + bannerH + gap, Math.min(h - buttonsHeight - 64, topRegion + gap * 1.6))
  const iconScale = Math.max(1.15, Math.min(2.2, scale * 0.78))
  const fontSize = Math.max(13, Math.min(18, scale * 5.6))
  const torchSize = (landscape ? 61 : 47) * scale
  return {
    landscape, w, h, scale, bannerW, bannerH, titleY, gap, buttonHeight, areaW,
    buttonsTop, iconScale, fontSize, torchSize,
  }
})

const uiStyle = computed(() => ({
  '--title-btn-height': `${layout.value.buttonHeight}px`,
  '--title-gap': `${layout.value.gap}px`,
  '--title-font': `${layout.value.fontSize}px`,
}))

const bannerStyle = computed(() => ({
  width: `${layout.value.bannerW}px`,
  height: `${layout.value.bannerH}px`,
  backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/banners.png)`,
  backgroundSize: `${512 * layout.value.scale}px ${256 * layout.value.scale}px`,
  backgroundPosition: layout.value.landscape
    ? `${-0 * layout.value.scale}px ${-100 * layout.value.scale}px`
    : '0px 0px',
}))

const glowStyle = computed(() => ({
  width: `${layout.value.bannerW}px`,
  height: `${layout.value.bannerH}px`,
  backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/banners.png)`,
  backgroundSize: `${512 * layout.value.scale}px ${256 * layout.value.scale}px`,
  backgroundPosition: layout.value.landscape
    ? `${-240 * layout.value.scale}px ${-100 * layout.value.scale}px`
    : `${-139 * layout.value.scale}px 0px`,
}))

const stageStyle = computed(() => ({
  width: `${layout.value.bannerW}px`,
  height: `${layout.value.bannerH}px`,
  top: `${layout.value.titleY}px`,
}))

function torchStyle(side: 'left' | 'right') {
  const l = layout.value
  const inset = l.landscape ? 30 * l.scale : 16 * l.scale
  const left = side === 'left' ? inset : l.bannerW - inset
  const top = l.landscape ? 35 * l.scale : 70 * l.scale
  return {
    left: `${left}px`,
    top: `${top - l.torchSize}px`,
  }
}

const buttonsStyle = computed(() => ({
  width: `${layout.value.areaW}px`,
  top: `${layout.value.buttonsTop}px`,
  gridTemplateAreas: layout.value.landscape
    ? '"play play play support support support" "rankings rankings journal journal news news" "settings settings changes changes about about"'
    : '"play play" "support support" "rankings journal" "news changes" "settings about"',
  gridAutoRows: `${layout.value.buttonHeight}px`,
}))

function iconStyle(name: string) {
  const icon = ICONS[name]!
  const scale = layout.value.iconScale
  return {
    width: `${icon.w * scale}px`,
    height: `${icon.h * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `${-icon.x * scale}px ${-icon.y * scale}px`,
  }
}

let motionQuery: MediaQueryList | null = null
function syncMotion(): void {
  reducedMotion.value = motionQuery?.matches ?? false
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  if (typeof window.matchMedia === 'function') {
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    syncMotion()
    motionQuery.addEventListener?.('change', syncMotion)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  motionQuery?.removeEventListener?.('change', syncMotion)
})
</script>

<template>
  <section comp-name="TitleScene" class="title-scene" data-testid="title-scene" :data-landscape="layout.landscape" :data-motion="animate ? 'on' : 'off'">
    <TitleBackdrop :motion="animate" />

    <div class="title-ui" data-testid="title-ui" :class="{ faded }" :style="uiStyle">
      <div class="title-stage" :style="stageStyle">
        <div class="title-banner" data-testid="title-banner" :data-banner="layout.landscape ? 'land' : 'port'" :style="bannerStyle" role="img" :aria-label="t('ui.gameTitle')"></div>
        <div class="title-glow" data-testid="title-glow" :style="glowStyle" aria-hidden="true"></div>
        <TitleTorch
          class="title-torch title-torch-left"
          :tall="layout.landscape"
          :pixel-size="layout.torchSize"
          :motion="animate"
          :style="torchStyle('left')"
          data-testid="title-torch-left"
        />
        <TitleTorch
          class="title-torch title-torch-right"
          :tall="layout.landscape"
          :pixel-size="layout.torchSize"
          :motion="animate"
          flipped
          :style="torchStyle('right')"
          data-testid="title-torch-right"
        />
      </div>

      <nav class="title-buttons" :style="buttonsStyle" :aria-label="t('ui.titleMenuAria')">
        <button
          v-for="button in BUTTONS"
          :key="button.id"
          type="button"
          class="title-button"
          :class="[`title-${button.id}`, { 'title-primary': button.id === 'play', 'title-support': button.id === 'support' }]"
          :data-testid="`title-${button.id}`"
          :style="{ gridArea: button.id }"
          @click="emitAction[button.event]?.()"
        >
          <span class="title-button-icon" :style="iconStyle(button.icon)" aria-hidden="true"></span>
          <span>{{ button.label }}</span>
        </button>
      </nav>

      <span class="title-version" data-testid="title-version" :style="{ fontSize: `${Math.max(11, layout.fontSize - 5)}px` }">v{{ version }}</span>

      <button type="button" class="title-fade" data-testid="title-fade" :aria-label="t('ui.hideTitleMenu')" :title="t('ui.hideTitleMenu')" @click="faded = true">
        <span class="title-button-icon title-fade-icon" :style="iconStyle('chevron')" aria-hidden="true"></span>
      </button>
    </div>

    <button
      v-if="faded"
      type="button"
      class="title-fade-reset"
      data-testid="title-fade-reset"
      :aria-label="t('ui.showTitleMenu')"
      @click="faded = false"
    ></button>
  </section>
</template>
