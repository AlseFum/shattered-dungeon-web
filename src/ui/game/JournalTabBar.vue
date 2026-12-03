<script setup lang="ts">
import ItemIcon from './ItemIcon.vue'
import { JOURNAL_TABS, type JournalTab } from './journal-content'
import { t } from './i18n'

const props = defineProps<{ tab: JournalTab; tabs?: readonly { id: JournalTab; label: string }[] }>()
const tabs = props.tabs ?? JOURNAL_TABS
const emit = defineEmits<{ select: [tab: JournalTab] }>()

const ICONS = {
  badges: { x: 51, y: 0, w: 16, h: 16 },
  catalog: { x: 80, y: 48, w: 13, h: 16 },
  alchemy: { x: 96, y: 48, w: 16, h: 16 },
}
const journalIconStyle = {
  width: '25.5px', height: '22.5px',
  backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
  backgroundSize: '512px 256px', backgroundPosition: '-272px 0', imageRendering: 'pixelated' as const,
}
function iconStyle(name: 'badges' | 'catalog' | 'alchemy', scale = 1.5) {
  const icon = ICONS[name]
  return {
    width: `${icon.w * scale}px`,
    height: `${icon.h * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `${-icon.x * scale}px ${-icon.y * scale}px`,
  }
}
</script>

<template>
  <div comp-name="JournalTabBar" class="journal-tabbar" role="tablist" :aria-label="t('ui.journalTabsAria')">
    <button
      v-for="entry in tabs"
      :key="entry.id"
      type="button"
      class="journal-tab"
      :class="{ active: tab === entry.id }"
      :data-testid="`journal-tab-${entry.id}`"
      role="tab"
      :aria-selected="tab === entry.id"
      :aria-label="entry.label"
      :title="entry.label"
      @click="emit('select', entry.id)"
    >
      <span v-if="entry.id === 'notes'" class="journal-tab-icon" :style="journalIconStyle" aria-hidden="true"></span>
      <span v-else-if="entry.id === 'badges'" class="journal-tab-icon" :style="iconStyle('badges')" aria-hidden="true"></span>
      <span v-else-if="entry.id === 'catalog'" class="journal-tab-icon" :style="iconStyle('catalog')" aria-hidden="true"></span>
      <ItemIcon v-else-if="entry.id === 'guide'" type-id="item:holy-tome" :identified="true" :scale="2" />
      <span v-else class="journal-tab-icon" :style="iconStyle('alchemy')" aria-hidden="true"></span>
    </button>
  </div>
</template>
