<script setup lang="ts">
/*
 * JournalScene — full-screen journal (scenes/JournalScene.java): title
 * background, journal panel and the four bottom icon tabs
 * Badges/Catalog/Guide/Alchemy with Exit back to TitleScene.
 */
import { computed, onBeforeUnmount, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import JournalTabs from './JournalTabs.vue'
import JournalTabBar from './JournalTabBar.vue'
import type { JournalTab } from './journal-content'
import type { BadgeProfile } from '../../game/badges'
import type { StoryPage } from './story-content'
import { t } from './i18n'

defineProps<{
  tab: JournalTab
  profile: BadgeProfile
  storageError?: string | null
  discoveredItems: ReadonlySet<string>
  discoveredMobs: ReadonlySet<string>
  discoveredPages: ReadonlySet<string>
  itemUses: Readonly<Record<string, number>>
  encounters: Readonly<Record<string, number>>
  motion: boolean
}>()
const emit = defineEmits<{ select: [tab: JournalTab]; back: []; 'discover-page': [pageId: string]; 'open-story': [page: StoryPage] }>()

const tabsRef = ref<InstanceType<typeof JournalTabs> | null>(null)
function back(): void { if (!tabsRef.value?.back()) emit('back') }

const viewport = ref({ w: typeof window === 'undefined' ? 1280 : window.innerWidth, h: typeof window === 'undefined' ? 800 : window.innerHeight })
const landscape = computed(() => viewport.value.w > viewport.value.h)
const ICONS = {
  journal: { x: 136, y: 0, w: 17, h: 15 },
  exit: { x: 0, y: 16, w: 15, h: 11 },
}
function iconStyle(name: keyof typeof ICONS, scale = 2) {
  const icon = ICONS[name]
  return {
    width: `${icon.w * scale}px`,
    height: `${icon.h * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `${-icon.x * scale}px ${-icon.y * scale}px`,
  }
}
function measure(): void { viewport.value = { w: window.innerWidth, h: window.innerHeight } }
if (typeof window !== 'undefined') window.addEventListener('resize', measure)
onBeforeUnmount(() => { if (typeof window !== 'undefined') window.removeEventListener('resize', measure) })
</script>

<template>
  <section comp-name="JournalScene" @keydown.esc.stop.prevent="back" class="journal-scene" data-testid="journal-scene" :data-landscape="landscape">
    <TitleBackdrop :motion="motion" />
    <div class="journal-scene-shade" aria-hidden="true"></div>

    <header class="journal-scene-header">
      <span class="journal-scene-icon" :style="iconStyle('journal')" aria-hidden="true"></span>
      <h1 data-testid="journal-title">{{ t('ui.journal') }}</h1>
    </header>
    <button type="button" class="journal-scene-exit" data-testid="journal-back" :aria-label="t('common.backToTitle')" @click="back">
      <span class="journal-scene-icon" :style="iconStyle('exit', 1.5)" aria-hidden="true"></span>
    </button>

    <div class="journal-scene-panel" :class="{ portrait: !landscape }">
      <div class="journal-scene-content">
        <JournalTabs ref="tabsRef" :tab="tab" :profile="profile" :storage-error="storageError" :discovered-items="discoveredItems" :discovered-mobs="discoveredMobs" :discovered-pages="discoveredPages" :item-uses="itemUses" :encounters="encounters" @discover-page="emit('discover-page', $event)" @open-story="emit('open-story', $event)" />
      </div>
      <JournalTabBar :tab="tab" @select="emit('select', $event)" />
    </div>
  </section>
</template>
