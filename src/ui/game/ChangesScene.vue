<script setup lang="ts">
/*
 * ChangesScene — port of the pinned upstream `scenes/ChangesScene.java`.
 *
 * The 195 sections and 593 entries come from the upstream `changelist`
 * package, grouped into the same nine page buttons (v4.X down to v0.5-).
 * Upstream keeps this authored changelog in English for every locale, so the
 * page labels are translated from `scenes.changesscene.*` while the entry text
 * stays English and the upstream `lang_warn` note is shown above the list.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import { hasMessage, messageText } from './messages'
import { t } from './i18n'
import { CHANGELOG_SECTIONS, type ChangeEntry, type ChangeSection } from './changelog-data'

const emit = defineEmits<{ back: [] }>()

interface ChangeTab {
  readonly id: string
  readonly label: string
  readonly sources: readonly string[]
}

const TABS: readonly ChangeTab[] = [
  { id: 'v4', label: 'v4.X', sources: ['v4_X_Changes'] },
  { id: 'v3', label: 'v3.X', sources: ['v3_X_Changes'] },
  { id: 'v2', label: 'v2.X', sources: ['v2_X_Changes'] },
  { id: 'v1', label: 'v1.X', sources: ['v1_X_Changes'] },
  { id: 'v0.9', label: 'v0.9', sources: ['v0_9_X_Changes'] },
  { id: 'v0.8', label: 'v0.8', sources: ['v0_8_X_Changes'] },
  { id: 'v0.7', label: 'v0.7', sources: ['v0_7_X_Changes'] },
  { id: 'v0.6', label: 'v0.6', sources: ['v0_6_X_Changes'] },
  {
    id: 'v0.5',
    label: 'v0.5-',
    sources: [
      'v0_5_X_Changes', 'v0_4_X_Changes', 'v0_3_X_Changes',
      'v0_2_X_Changes', 'v0_1_X_Changes', 'Pixel_Dungeon_Changes',
    ],
  },
]

function lookup(key: string, fallback: string): string {
  return hasMessage(key) ? messageText(key) : fallback
}

const activeTab = ref('v4')
const selected = ref<{ section: ChangeSection; entry: ChangeEntry } | null>(null)
const root = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)

const title = computed(() => lookup('scenes.changesscene.title', t('title.changes')))
const rightTitle = computed(() => lookup('scenes.changesscene.right_title', t('title.changesDetails')))
const rightBody = computed(() => lookup('scenes.changesscene.right_body', t('title.changesDetailsBody')))
const langWarn = computed(() => lookup('scenes.changesscene.lang_warn', ''))

const sections = computed(() => {
  const tab = TABS.find(item => item.id === activeTab.value) ?? TABS[0]!
  return CHANGELOG_SECTIONS.filter(section => tab.sources.includes(section.source) && section.title.trim().length > 0)
})

const entryCount = computed(() => sections.value.reduce((sum, section) => sum + section.buttons.length, 0))

function localize(text: string): string {
  return text.replace(/\{\{([^}]+)\}\}/g, (_, key: string) => lookup(key, key))
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function formatBody(text: string): string {
  return escapeHtml(localize(text)).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
}

function openEntry(section: ChangeSection, entry: ChangeEntry): void {
  selected.value = { section, entry }
}

function chooseTab(id: string): void {
  if (activeTab.value === id) return
  activeTab.value = id
  selected.value = null
  if (list.value) list.value.scrollTop = 0
}

function iconStyle() {
  const scale = 1.5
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
  if (selected.value) selected.value = null
  else emit('back')
}

onMounted(() => {
  root.value?.focus()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <section ref="root" class="title-scene title-window-scene changes-scene" data-testid="changes-scene" tabindex="-1">
    <TitleBackdrop :motion="false" />
    <div class="title-window-shade" aria-hidden="true"></div>
    <header class="title-window-header changes-heading">
      <span class="title-window-icon changes-title-icon" :style="iconStyle()" aria-hidden="true"></span>
      <h1 data-testid="changes-title">{{ title }}</h1>
    </header>
    <button type="button" class="title-window-exit changes-exit" data-testid="changes-back" :aria-label="t('common.backToTitle')" @click="emit('back')"><span class="pixel-ui-icon pixel-close" aria-hidden="true"></span></button>

    <div class="title-window-panel changes-frame">
      <p v-if="langWarn" class="changes-warning" data-testid="changes-lang-warn">{{ langWarn }}</p>

      <div class="changes-columns" :class="{ 'with-detail': !!selected }">
        <div ref="list" class="changes-scroll" data-testid="changes-list">
          <div v-for="section in sections" :key="`${section.source}-${section.title}`" class="changes-section" :data-major="section.major" :data-testid="`changes-section-${section.title}`">
            <h2 v-if="section.major" class="changes-major">{{ localize(section.title) }}</h2>
            <h3 v-else class="changes-minor">{{ localize(section.title) }}</h3>
            <p v-if="section.text" class="changes-section-text">{{ localize(section.text) }}</p>
            <div class="changes-entries">
              <button
                v-for="(entry, index) in section.buttons"
                :key="`${entry.title}-${index}`"
                type="button"
                class="changes-entry"
                :class="{ selected: selected?.entry === entry }"
                data-testid="changes-entry"
                :data-title="entry.title"
                @click="openEntry(section, entry)"
              >{{ localize(entry.title) }}</button>
            </div>
          </div>
          <p v-if="!entryCount" class="changes-empty">{{ t('news.empty') }}</p>
        </div>

        <aside v-if="selected" class="changes-detail" data-testid="changes-detail">
          <header class="changes-detail-head">
            <span class="changes-title-icon" :style="iconStyle()" aria-hidden="true"></span>
            <h2 data-testid="changes-detail-title">{{ localize(selected.entry.title) }}</h2>
            <button type="button" class="changes-detail-close-top" data-testid="changes-detail-close-top" :aria-label="t('common.back')" @click="selected = null">×</button>
          </header>
          <div class="changes-detail-body" data-testid="changes-detail-body" v-html="formatBody(selected.entry.body)"></div>
          <button type="button" class="changes-detail-close" data-testid="changes-detail-close" @click="selected = null">{{ t('common.back') }}</button>
        </aside>

        <aside v-else class="changes-detail changes-detail-idle" data-testid="changes-detail-idle">
          <header class="changes-detail-head">
            <span class="changes-title-icon" :style="iconStyle()" aria-hidden="true"></span>
            <h2>{{ rightTitle }}</h2>
          </header>
          <p class="changes-idle-body">{{ rightBody }}</p>
        </aside>
      </div>

      <nav class="changes-tabs" :aria-label="title" data-testid="changes-tabs">
        <button
          v-for="tab in TABS"
          :key="tab.id"
          type="button"
          class="changes-tab"
          :class="{ active: tab.id === activeTab }"
          :aria-pressed="tab.id === activeTab"
          :data-testid="`changes-tab-${tab.id}`"
          @click="chooseTab(tab.id)"
        >{{ tab.label }}</button>
      </nav>
    </div>
  </section>
</template>

<style scoped>
.changes-frame { overflow: hidden; }
.changes-heading { position: absolute; }
.changes-title-icon { display: inline-block; image-rendering: pixelated; flex: none; }
.changes-warning {
  margin: 0 0 8px;
  padding: 5px 8px;
  color: #ffcc66;
  font-size: 11px;
  line-height: 1.5;
  background: #4a3a1a;
  border-left: 3px solid #ffcc66;
}
.changes-columns { position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.changes-scroll { min-height: 0; overflow-y: auto; padding: 0 4px 4px 0; scrollbar-gutter: stable; }
.changes-section { margin: 0 0 10px; }
.changes-major { margin: 8px 0 5px; padding-bottom: 3px; color: #ffff44; font-size: 16px; border-bottom: 1px solid #5d6253; }
.changes-section:first-child .changes-major { margin-top: 0; }
.changes-minor { margin: 6px 0 4px; color: #d8d3c4; font-size: 13px; font-weight: 700; }
.changes-section-text { margin: 2px 0 6px; color: #c8c3b2; font-size: 12px; white-space: pre-wrap; line-height: 1.6; }
.changes-entries { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 3px; }
.changes-entry {
  min-height: 32px;
  padding: 5px 8px;
  text-align: left;
  color: #d8d3c4;
  background: #33352f;
  border: 1px solid #5d6253;
  border-radius: 0;
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.changes-entry:hover, .changes-entry:focus-visible { background: #41443a; border-color: #8b826a; color: #fff; }
.changes-entry:focus-visible { outline: 1px solid #ffff44; outline-offset: -2px; }
.changes-entry.selected { border-color: #ffff44; color: #ffff44; background: #4a4a1a; }
.changes-detail {
  display: none;
  min-height: 0;
  overflow-y: auto;
  padding: 8px 10px;
  background: #2c2e29;
  border: 1px solid #5d6253;
}
.changes-detail-head { display: flex; gap: 8px; align-items: flex-start; margin-bottom: 8px; position: relative; padding-right: 26px; }
.changes-detail-head h2 { flex: 1; }
.changes-detail-close-top {
  position: absolute;
  right: -4px;
  top: -4px;
  width: 24px;
  height: 24px;
  padding: 0;
  color: #ffff44;
  background: #1e211c;
  border: 1px solid #5d6253;
  font: 16px/1 var(--pixel-font);
  cursor: pointer;
}
.changes-detail h2 { margin: 0; color: #ffff44; font-size: 15px; line-height: 1.4; }
.changes-detail-body { color: #d8d3c4; font-size: 12px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.changes-detail-body :deep(strong) { color: #fff; }
.changes-idle-body { margin: 0; color: #a9a48f; font-size: 12px; line-height: 1.6; }
.changes-detail-close {
  margin-top: 12px;
  min-height: 34px;
  padding: 4px 12px;
  font: inherit;
  font-size: 12px;
  color: #f1ecda;
  background: transparent;
  border: 4px solid transparent;
  border-image: url('/assets/interfaces/derived/button-grey.png') 2 fill / 4px / 0 stretch;
  border-radius: 0;
  box-shadow: none;
  cursor: pointer;
}
.changes-empty { color: #a9a48f; font-size: 12px; }
.changes-tabs { display: flex; flex-wrap: wrap; gap: 2px; margin-top: 8px; padding-top: 8px; border-top: 1px solid #5d6253; }
.changes-tab {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 28px;
  padding: 3px 6px;
  font: inherit;
  font-size: 11px;
  color: #d8d3c4;
  background: #33352f;
  border: 1px solid #5d6253;
  border-radius: 0;
  cursor: pointer;
  white-space: nowrap;
}
.changes-tab:hover, .changes-tab:focus-visible { background: #41443a; border-color: #8b826a; color: #fff; }
.changes-tab.active { color: #ffff44; border-color: #ffff44; background: #4a4a1a; }
@media (min-width: 760px) {
  .changes-columns { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); }
  .changes-detail, .changes-detail-idle { display: block; }
  .changes-detail-close-top { display: none; }
}
@media (max-width: 759px) {
  .changes-detail {
    display: block;
    position: absolute;
    inset: 0;
    z-index: 2;
    padding: 8px;
    background: #33352f;
    border: 1px solid #5d6253;
  }
  .changes-detail-idle { display: none; }
}
@media (max-width: 560px) {
  .changes-heading h1 { font-size: 20px; }
  .changes-entries { grid-template-columns: 1fr; }
  .changes-entry { min-height: 40px; }
  .changes-tab { flex: 1 1 30%; min-height: 40px; font-size: 11px; }
  .changes-warning { font-size: 11px; }
  .changes-detail-close-top { width: 40px; height: 40px; right: -8px; top: -8px; font-size: 22px; }
}
</style>
