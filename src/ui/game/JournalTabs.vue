<script setup lang="ts">
/*
 * Content of the four JournalScene tabs (WndJournal.BadgesTab/CatalogTab/
 * GuideTab/AlchemyTab). The badge grid is real; catalog and bestiary rows use
 * the install-level discovery/use/encounter profile and mask unseen rows as
 * `???`; the guide uses the pinned Chinese guide pages; alchemy lists the
 * implemented recipes plus the nine `Document.ALCHEMY_GUIDE` pages found from
 * LaboratoryRoom drops.
 */
import { computed, nextTick, ref, watch } from 'vue'
import BadgesWindow from './BadgesWindow.vue'
import ItemIcon from './ItemIcon.vue'
import WindowIcon from './WindowIcon.vue'
import { GUIDE_PAGES, GUIDE_TITLE } from './guide-content'
import {
  ALCHEMY_GUIDE_STORY_PAGES,
  ALCHEMY_GUIDE_STORY_TITLE,
  GUIDE_STORY_PAGES,
  INTRO_STORY_PAGES,
  REGION_LORE_STORY_GROUPS,
  type StoryPage,
} from './story-content'
import { questLogEntries, type QuestLogEntry } from './quest-log'
import { contentDescriptionHtml } from './content-descriptions'
import { isPlantKind, PLANT_DEFINITIONS } from '../../game/plants'
import { trapInfo } from './trap-info'
import { mobStatLines } from './mob-stats'
import { CATALOG_KIND_LABELS, CATALOG_TABS, alchemyViewsForPage, catalogCounts, catalogSections, journalCustomNotes, journalLandmarkDetail, journalLandmarkGroups, type CatalogEntry, type CatalogTab, type JournalCustomNote, type JournalLandmarkEntry, type JournalTab } from './journal-content'
import { hasMessage, messageRawText, messageText } from './messages'
import type { BadgeProfile } from '../../game/badges'
import type { WorldState } from '../../game/contracts'
import { ITEM_DEFINITIONS_MAP } from '../../game/content'
import { CUSTOM_NOTE_BODY_MAX, CUSTOM_NOTE_LIMIT, CUSTOM_NOTE_TITLE_MAX } from '../../game/notes'
import { t } from './i18n'

const props = defineProps<{
  tab: JournalTab
  /** External catalog sub-tab request (region lore auto-open). */
  catalogSubtab?: CatalogTab
  /** Newest discovered journal page, highlighted and scrolled into view. */
  newestPageId?: string
  profile: BadgeProfile
  storageError?: string | null
  discoveredItems: ReadonlySet<string>
  discoveredMobs: ReadonlySet<string>
  discoveredPages: ReadonlySet<string>
  itemUses: Readonly<Record<string, number>>
  encounters: Readonly<Record<string, number>>
  state?: WorldState
  /** A pot is adjacent, so the in-game journal can jump to the workbench. */
  alchemyAvailable?: boolean
}>()
const emit = defineEmits<{
  'discover-page': [pageId: string]
  'open-story': [page: StoryPage]
  'note-add': [note: { title: string; body: string; depth?: number }]
  'note-edit': [note: { id: number; title: string; body: string }]
  'note-remove': [note: { id: number }]
}>()

const catalogTab = ref<CatalogTab>('equipment')
const journalRoot = ref<HTMLElement>()
watch(() => props.catalogSubtab, value => { if (value) catalogTab.value = value })
watch([() => props.tab, () => props.catalogSubtab, () => props.newestPageId], async () => {
  await nextTick()
  journalRoot.value?.querySelector('[data-newest="true"]')?.scrollIntoView({ block: 'nearest' })
})
const sections = computed(() => catalogSections(catalogTab.value))
const counts = computed(() => catalogCounts(sections.value))
const seenCounts = computed(() => {
  let items = 0
  let mobs = 0
  for (const section of sections.value) for (const entry of section.entries) {
    if (entry.kind === 'item' && props.discoveredItems.has(entry.id)) items++
    if (entry.kind !== 'item' && props.discoveredMobs.has(entry.id)) mobs++
  }
  return { items, mobs }
})
function sectionSeen(section: ReturnType<typeof catalogSections>[number]): number {
  return section.entries.filter(entry => isDiscovered(entry)).length
}
const seenGuideCount = computed(() => GUIDE_PAGES.filter(page => props.discoveredPages.has(page.id)).length)
// Region lore pages use their story id (`sewers_guard:new_position`) as the
// profile page id, so the discovered marker is a direct set lookup.
const loreGroups = computed(() => REGION_LORE_STORY_GROUPS.map(group => {
  const seen = group.pages.filter(page => props.discoveredPages.has(page.id)).length
  return {
    document: group.document,
    // WndJournal.CatalogTab shows `???` for a document with no page found.
    title: seen > 0 ? group.title : '？？？',
    seen,
    pages: group.pages,
  }
}))
function isDiscovered(entry: CatalogEntry): boolean {
  return entry.kind === 'item' ? props.discoveredItems.has(entry.id) : props.discoveredMobs.has(entry.id)
}
/** Catalog detail text: traps and plants use their pinned Bestiary descriptions. */
function catalogDescription(entry: CatalogEntry): string {
  if (entry.kind === 'trap') return trapInfo(entry.id).description
  if (entry.kind === 'plant') {
    const kind = entry.id.startsWith('plant:') ? entry.id.slice('plant:'.length) : ''
    if (!isPlantKind(kind)) return t('journal.plantMissing')
    const definition = PLANT_DEFINITIONS[kind]
    return hasMessage(definition.descKey) ? messageRawText(definition.descKey) : t('journal.plantMissing')
  }
  return contentDescriptionHtml(entry.id)
}

function openCatalogEntry(entry: CatalogEntry): void {
  if (isDiscovered(entry)) selectedCatalog.value = entry
}
function guideStory(pageId: string): StoryPage | undefined {
  return GUIDE_STORY_PAGES.find(page => page.id === `guide:${pageId}`)
}
function openGuide(pageId: string): void {
  selectedGuide.value = pageId
  emit('discover-page', pageId)
  const page = guideStory(pageId)
  if (page) emit('open-story', page)
}
function openStory(page: StoryPage): void {
  if (page.source === 'guide') emit('discover-page', page.id.replace(/^guide:/, ''))
  emit('open-story', page)
}
function openQuest(entry: QuestLogEntry): void {
  selectedQuest.value = entry
  void nextTick(() => questCloseButton.value?.focus())
}
function openLandmark(entry: JournalLandmarkEntry): void {
  selectedLandmark.value = entry
  void nextTick(() => landmarkCloseButton.value?.focus())
}
// Alchemy guide profile ids are the story ids (`alchemy:potions`):
// `journalProfilePageId` only strips the legacy `guide:` prefix, so the
// discovered marker is a direct set lookup just like the region lore groups.
const alchemySeenCount = computed(() => ALCHEMY_GUIDE_STORY_PAGES.filter(page => props.discoveredPages.has(page.id)).length)
/** User-selected page; `null` means "first found page", like upstream's cursor. */
const alchemySelectedPage = ref<number | null>(null)
const alchemyPageFound = (index: number): boolean => {
  const page = ALCHEMY_GUIDE_STORY_PAGES[index]
  return !!page && props.discoveredPages.has(page.id)
}
/** `WndJournal.AlchemyTab.currentPageIdx`: -1 when the page is not found. */
const alchemyPageIndex = computed(() => {
  const selected = alchemySelectedPage.value
  if (selected !== null && alchemyPageFound(selected)) return selected
  return ALCHEMY_GUIDE_STORY_PAGES.findIndex((_page, index) => alchemyPageFound(index))
})
const alchemyStoryPage = computed(() => alchemyPageIndex.value >= 0 ? ALCHEMY_GUIDE_STORY_PAGES[alchemyPageIndex.value] : undefined)
const alchemyPageRecipes = computed(() => alchemyPageIndex.value >= 0 ? alchemyViewsForPage(alchemyPageIndex.value) : [])
const alchemyParagraphs = computed(() => (alchemyStoryPage.value?.body ?? '').split(/\n{2,}/))
function selectAlchemyPage(index: number): void {
  if (alchemyPageFound(index)) alchemySelectedPage.value = index
}
const selectedCatalog = ref<CatalogEntry | null>(null)
const selectedQuest = ref<QuestLogEntry | null>(null)
const selectedLandmark = ref<JournalLandmarkEntry | null>(null)
const questCloseButton = ref<HTMLButtonElement>()
const landmarkCloseButton = ref<HTMLButtonElement>()
const quests = computed(() => questLogEntries(props.state))
const selectedGuide = ref(GUIDE_PAGES[0]?.id ?? '')
const guidePage = computed(() => GUIDE_PAGES.find(page => page.id === selectedGuide.value) ?? GUIDE_PAGES[0])
const guideParagraphs = computed(() => (guidePage.value?.body ?? '').split(/\n{2,}/))
const currentMap = computed(() => props.state?.levels.find(level => level.id === props.state!.currentLevelId))
const journalKeys = computed(() => {
  const state = props.state
  if (!state) return []
  return state.items
    .filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === state.hero.id)
    .filter(item => ITEM_DEFINITIONS_MAP.get(item.typeId)?.category === 'key')
    .map(item => {
      const depth = item.components.find(component => component.typeId === 'content:key')?.data.depth
      return { id: item.id, name: ITEM_DEFINITIONS_MAP.get(item.typeId)?.displayName ?? item.typeId, depth: typeof depth === 'number' ? depth : null }
    })
})
const noteGroups = computed(() => journalLandmarkGroups(props.state))
function landmarkTitle(entry: JournalLandmarkEntry): string {
  return messageText(entry.titleKey)
}
// `WndJournalItem` resolves both landmark strings through `Messages`; a key the
// pinned bundle lacks is reported as missing instead of printed verbatim.
function lookupMessage(key: string): string | null {
  return hasMessage(key) ? messageText(key) : null
}
const landmarkDetail = computed(() => selectedLandmark.value ? journalLandmarkDetail(selectedLandmark.value, lookupMessage) : null)

/*
 * `CustomNoteButton` / `CustomNoteWindow` inline equivalent. The journal note
 * list and form live in this tab instead of separate windows; creation emits a
 * `note-add` intent for the owning screen to dispatch through the same engine
 * command surface as every other action.
 */
const customNotes = computed(() => journalCustomNotes(props.state))
const NOTE_TYPE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  TEXT: t('journal.noteTypeText'),
  DEPTH: t('journal.noteTypeDepth'),
  ITEM_TYPE: t('journal.noteTypeItemType'),
  SPECIFIC_ITEM: t('journal.noteTypeSpecificItem'),
})
const noteEditorOpen = ref(false)
const noteEditorId = ref<number | null>(null)
const noteTitleInput = ref<HTMLInputElement>()
const noteTitle = ref('')
const noteBody = ref('')
const noteError = ref('')
const notePendingDelete = ref(false)
const noteLimitReached = computed(() => customNotes.value.length >= CUSTOM_NOTE_LIMIT)

function noteMeta(note: JournalCustomNote): string {
  const label = NOTE_TYPE_LABELS[note.type] ?? note.type
  return note.type === 'DEPTH' && note.depth > 0 ? t('journal.noteDepth',{label,depth:note.depth}) : label
}

function resetNoteEditor(): void {
  noteEditorOpen.value = false
  noteEditorId.value = null
  noteTitle.value = ''
  noteBody.value = ''
  noteError.value = ''
  notePendingDelete.value = false
}

function startDepthNote(): void {
  const depth = currentMap.value?.depth
  if (!depth) return
  if (noteLimitReached.value) {
    noteError.value = t('journal.noteLimit',{limit:CUSTOM_NOTE_LIMIT})
    return
  }
  emit('note-add', { title: t('journal.noteDefaultTitle',{depth}), body: '', depth })
}

function startNewNote(): void {
  resetNoteEditor()
  if (noteLimitReached.value) {
    noteError.value = t('journal.noteLimit',{limit:CUSTOM_NOTE_LIMIT})
    return
  }
  noteEditorOpen.value = true
  focusNoteTitle()
}

function focusNoteTitle(): void {
  void nextTick(() => noteTitleInput.value?.focus())
}

function editNote(note: JournalCustomNote): void {
  resetNoteEditor()
  noteEditorId.value = note.id
  noteTitle.value = note.title
  noteBody.value = note.body
  noteEditorOpen.value = true
  focusNoteTitle()
}

function saveNote(): void {
  const title = noteTitle.value
  const body = noteBody.value
  if (title.length === 0) { noteError.value = t('journal.noteTitleEmpty'); return }
  if (title.length > CUSTOM_NOTE_TITLE_MAX) { noteError.value = t('journal.noteTitleTooLong',{limit:CUSTOM_NOTE_TITLE_MAX}); return }
  if (body.length > CUSTOM_NOTE_BODY_MAX) { noteError.value = t('journal.noteBodyTooLong',{limit:CUSTOM_NOTE_BODY_MAX}); return }
  if (noteEditorId.value === null && noteLimitReached.value) {
    noteError.value = t('journal.noteLimit',{limit:CUSTOM_NOTE_LIMIT})
    return
  }
  if (noteEditorId.value === null) emit('note-add', { title, body })
  else emit('note-edit', { id: noteEditorId.value, title, body })
  resetNoteEditor()
}

function requestNoteDelete(): void {
  if (noteEditorId.value === null) return
  notePendingDelete.value = true
}

function confirmNoteDelete(): void {
  if (noteEditorId.value === null) return
  emit('note-remove', { id: noteEditorId.value })
  resetNoteEditor()
}

watch(() => props.tab, () => {
  selectedCatalog.value = null
  selectedQuest.value = null
  selectedLandmark.value = null
  resetNoteEditor()
})
watch(catalogTab, () => { selectedCatalog.value = null })
watch(customNotes, notes => {
  if (noteEditorId.value !== null && !notes.some(note => note.id === noteEditorId.value)) resetNoteEditor()
})

function back(): boolean {
  if (noteEditorOpen.value) { resetNoteEditor(); return true }
  if (selectedLandmark.value) { selectedLandmark.value = null; return true }
  if (selectedQuest.value) { selectedQuest.value = null; return true }
  if (selectedCatalog.value) { selectedCatalog.value = null; return true }
  return false
}
defineExpose({ back })

function itemId(entry: CatalogEntry): string | undefined {
  return entry.kind === 'item' ? entry.id : undefined
}
</script>

<template>
  <section ref="journalRoot" comp-name="JournalTabs" class="journal-tabs" :data-tab="tab">
    <div v-if="tab === 'notes'" class="journal-notes" data-testid="journal-notes">
      <p class="journal-note">{{ t('journal.notesIntro') }}</p>
      <template v-if="state && currentMap">
        <section class="journal-note-section journal-custom-notes" data-testid="journal-custom-notes">
          <h4>{{ t('journal.customNotes') }} <small data-testid="journal-custom-note-count">{{ customNotes.length }}/{{ CUSTOM_NOTE_LIMIT }}</small></h4>
          <div v-if="customNotes.length" class="journal-custom-note-list">
            <button
              v-for="note in customNotes"
              :key="note.id"
              type="button"
              class="journal-custom-note"
              :class="{ active: noteEditorOpen && noteEditorId === note.id }"
              :data-testid="`journal-custom-note-${note.id}`"
              @click="editNote(note)"
            >
              <span class="journal-custom-note-icons">
                <WindowIcon :icon="note.icon" :scale="1" />
                <small v-if="note.secondary?.kind === 'depth'" class="journal-custom-note-depth-badge">{{ note.secondary.depth }}</small>
                <WindowIcon v-else-if="note.secondary?.kind === 'item'" class="journal-custom-note-second-icon" :icon="note.secondary.icon" :scale="1" />
              </span>
              <span class="journal-custom-note-main"><strong>{{ note.title }}</strong><small>{{ noteMeta(note) }}</small></span>
            </button>
          </div>
          <p v-else class="journal-note">{{ t('journal.noCustomNotes') }}</p>
          <p class="journal-note journal-custom-note-limit" data-testid="journal-custom-note-limit">
            {{ t('journal.noteLimits',{limit:CUSTOM_NOTE_LIMIT,title:CUSTOM_NOTE_TITLE_MAX,body:CUSTOM_NOTE_BODY_MAX}) }}
          </p>
          <button
            type="button"
            class="journal-custom-note-new"
            data-testid="journal-custom-note-new"
            :disabled="noteEditorOpen && noteEditorId === null"
            @click="startNewNote"
          >{{ t('journal.newNote') }}</button>
          <button
            type="button"
            class="journal-custom-note-new"
            data-testid="journal-custom-note-depth"
            :disabled="!currentMap"
            @click="startDepthNote"
          >{{ t('journal.recordDepth') }}</button>
          <p v-if="noteError" class="journal-custom-note-error" role="alert" data-testid="journal-custom-note-error">{{ noteError }}</p>
          <form v-if="noteEditorOpen" class="journal-custom-note-form" data-testid="journal-custom-note-form" @submit.prevent="saveNote" @keydown.esc.stop.prevent="resetNoteEditor">
            <label class="journal-custom-note-field">
              <span>{{ t('journal.titleLabel') }}</span>
              <input
                ref="noteTitleInput"
                v-model="noteTitle"
                type="text"
                :maxlength="CUSTOM_NOTE_TITLE_MAX"
                :aria-label="noteEditorId === null ? t('journal.newNoteTitleAria') : t('journal.noteTitleAria')"
                data-testid="journal-custom-note-title"
              />
              <small class="journal-custom-note-counter" data-testid="journal-custom-note-title-count">{{ noteTitle.length }}/{{ CUSTOM_NOTE_TITLE_MAX }}</small>
            </label>
            <label class="journal-custom-note-field">
              <span>{{ t('journal.bodyLabel') }}</span>
              <textarea
                v-model="noteBody"
                rows="4"
                :maxlength="CUSTOM_NOTE_BODY_MAX"
                :aria-label="t('journal.noteBodyAria')"
                data-testid="journal-custom-note-body"
              ></textarea>
              <small class="journal-custom-note-counter" data-testid="journal-custom-note-body-count">{{ noteBody.length }}/{{ CUSTOM_NOTE_BODY_MAX }}</small>
            </label>
            <div class="journal-custom-note-buttons">
              <button type="submit" data-testid="journal-custom-note-save">{{ t('journal.save') }}</button>
              <button type="button" data-testid="journal-custom-note-cancel" @click="resetNoteEditor">{{ t('common.cancel') }}</button>
              <button v-if="noteEditorId !== null" type="button" class="journal-custom-note-delete" data-testid="journal-custom-note-delete" @click="requestNoteDelete">{{ t('journal.delete') }}</button>
            </div>
            <div v-if="notePendingDelete" class="journal-custom-note-confirm" data-testid="journal-custom-note-delete-confirm">
              <span>{{ t('journal.deleteConfirm') }}</span>
              <button type="button" data-testid="journal-custom-note-delete-confirm-yes" @click="confirmNoteDelete">{{ t('journal.confirmDelete') }}</button>
              <button type="button" data-testid="journal-custom-note-delete-confirm-no" @click="notePendingDelete = false">{{ t('common.cancel') }}</button>
            </div>
          </form>
        </section>
        <section class="journal-note-section">
          <h4>{{ t('journal.quests') }}</h4>
          <div v-if="quests.length" class="journal-quest-list" data-testid="journal-quests">
            <button
              v-for="quest in quests"
              :key="quest.id"
              type="button"
              class="journal-quest"
              :class="`journal-quest-${quest.stage}`"
              :data-testid="`journal-quest-${quest.id}`"
              :data-stage="quest.stage"
              @click="openQuest(quest)"
            >
              <WindowIcon :icon="{ kind: 'npc', typeId: quest.npcTypeId }" :scale="1" />
              <span class="journal-quest-main"><strong>{{ quest.title }}</strong><small>{{ quest.objective }}</small></span>
              <span class="journal-quest-stage">{{ quest.stageLabel }}</span>
            </button>
          </div>
          <p v-else class="journal-note">{{ t('journal.noQuests') }}</p>
        </section>
        <section class="journal-note-section">
          <h4>{{ t('journal.landmarks') }}</h4>
          <div v-if="noteGroups.length" class="journal-landmark-groups" data-testid="journal-landmarks">
            <div v-for="group in noteGroups" :key="group.depth" class="journal-landmark-group">
              <h5>{{ t('start.depth',{depth:group.depth}) }}</h5>
              <div class="journal-landmark-list">
                <button
                  v-for="entry in group.entries"
                  :key="`${entry.landmark}:${entry.depth}`"
                  type="button"
                  class="journal-landmark"
                  :data-testid="`journal-landmark-${entry.landmark}-${entry.depth}`"
                  @click="openLandmark(entry)"
                >
                  <WindowIcon :icon="entry.icon" :scale="1" />
                  <span>{{ landmarkTitle(entry) }}</span>
                </button>
              </div>
            </div>
          </div>
          <p v-else class="journal-note">{{ t('journal.noLandmarks') }}</p>
        </section>
        <section class="journal-note-section">
          <h4>{{ t('journal.keys') }}</h4>
          <p v-if="journalKeys.length" class="journal-note-list">
            <span v-for="key in journalKeys" :key="key.id">{{ key.name }}<template v-if="key.depth !== null">（{{ t('start.depth',{depth:key.depth}) }}）</template> </span>
          </p>
          <p v-else class="journal-note">{{ t('journal.noKeys') }}</p>
        </section>
      </template>
      <p v-else class="journal-note">{{ t('journal.idle') }}</p>
      <div v-if="selectedLandmark && landmarkDetail" class="journal-detail-layer" data-testid="journal-landmark-detail" @click.self="selectedLandmark = null">
        <div class="journal-detail-card journal-landmark-detail" role="dialog" aria-modal="true" :aria-label="t('journal.landmarkAria',{title:landmarkDetail.title})" @keydown.esc.stop.prevent="selectedLandmark = null">
          <div class="journal-detail-head">
            <WindowIcon :icon="landmarkDetail.icon" :scale="2" />
            <div><h3>{{ landmarkDetail.title }}</h3><small>{{ t('journal.landmarkMeta',{depth:landmarkDetail.depth}) }}</small></div>
          </div>
          <p class="journal-detail-desc" data-testid="journal-landmark-desc">{{ landmarkDetail.description }}</p>
          <button ref="landmarkCloseButton" type="button" data-testid="journal-landmark-close" @click="selectedLandmark = null">{{ t('journal.close') }}</button>
        </div>
      </div>
      <div v-if="selectedQuest" class="journal-detail-layer" data-testid="journal-quest-detail" @click.self="selectedQuest = null">
        <div class="journal-detail-card journal-quest-detail" role="dialog" aria-modal="true" :aria-label="t('journal.questAria',{title:selectedQuest.title})" @keydown.esc.stop.prevent="selectedQuest = null">
          <div class="journal-detail-head">
            <WindowIcon :icon="{ kind: 'npc', typeId: selectedQuest.npcTypeId }" :scale="2" />
            <div><h3>{{ selectedQuest.title }}</h3><small>{{ t('journal.questMeta',{stage:selectedQuest.stageLabel,depth:selectedQuest.depth}) }}</small></div>
          </div>
          <p class="journal-detail-desc" v-for="(paragraph, index) in selectedQuest.body.split(/\n{2,}/)" :key="index">{{ paragraph }}</p>
          <button ref="questCloseButton" type="button" data-testid="journal-quest-close" @click="selectedQuest = null">{{ t('journal.close') }}</button>
        </div>
      </div>
    </div>

    <BadgesWindow v-else-if="tab === 'badges'" :profile="profile" :storage-error="storageError" />

    <div v-else-if="tab === 'catalog'" class="journal-catalog" data-testid="journal-catalog">
      <div class="journal-catalog-tabs" role="tablist" :aria-label="t('journal.catalogTabsAria')">
        <button v-for="entry in CATALOG_TABS" :key="entry.id" type="button" class="journal-catalog-tab" :class="{ active: catalogTab === entry.id }" :data-testid="`journal-catalog-tab-${entry.id}`" :aria-selected="catalogTab === entry.id" @click="catalogTab = entry.id">{{ entry.label }}</button>
      </div>
      <p v-if="catalogTab === 'lore'" class="journal-note">{{ t('journal.loreSeen',{seen:seenGuideCount,total:GUIDE_PAGES.length}) }}</p>
      <p v-else class="journal-note">
        {{ t('journal.catalogSeen',{items:seenCounts.items,totalItems:counts.items,mobs:seenCounts.mobs,totalMobs:counts.mobs}) }}
        {{ t('journal.catalogHint') }}
      </p>
      <div v-if="catalogTab === 'lore'" class="journal-lore">
        <div class="journal-story-group">
          <h3>{{ GUIDE_TITLE }}</h3>
          <nav class="journal-guide-pages" :aria-label="t('journal.guidePagesAria')">
            <button v-for="page in GUIDE_STORY_PAGES" :key="page.id" type="button" class="journal-guide-page" :data-testid="`journal-story-${page.id}`" :data-discovered="discoveredPages.has(page.id.replace(/^guide:/, ''))" :data-newest="page.id === newestPageId" @click="openStory(page)">{{ page.title }}</button>
          </nav>
        </div>
        <div class="journal-story-group">
          <h3>{{ t('journal.regionIntro') }}</h3>
          <nav class="journal-guide-pages" :aria-label="t('journal.regionPagesAria')">
            <button v-for="page in INTRO_STORY_PAGES" :key="page.id" type="button" class="journal-guide-page" :data-testid="`journal-story-${page.id}`" :data-newest="page.id === newestPageId" @click="openStory(page)">{{ page.title }}</button>
          </nav>
        </div>
        <!-- Document lore documents (WndJournal.CatalogTab LORE_IDX): one group
             per region document, six page buttons each. `discoveredPages` is
             the browser discovery display; opening a page never discovers it. -->
        <div
          v-for="group in loreGroups"
          :key="group.document"
          class="journal-story-group journal-lore-group"
          :data-document="group.document"
          :data-seen="group.seen"
        >
          <h3>{{ group.title }} <small :data-testid="`journal-lore-count-${group.document}`">{{ group.seen }}/{{ group.pages.length }}</small></h3>
          <nav class="journal-guide-pages" :aria-label="t('journal.lorePagesAria',{title:group.title})">
            <button
              v-for="page in group.pages"
              :key="page.id"
              type="button"
              class="journal-guide-page"
              :data-testid="`journal-story-${page.id}`"
              :data-discovered="discoveredPages.has(page.id)"
              :data-newest="page.id === newestPageId"
              @click="openStory(page)"
            >{{ page.title }}</button>
          </nav>
        </div>
        <p class="journal-note journal-lore-note">{{ t('journal.loreNote') }}</p>
      </div>
      <div v-for="section in sections" :key="section.category" class="journal-catalog-section">
        <h3>{{ section.label }} <small>{{ sectionSeen(section) }}/{{ section.entries.length }}</small></h3>
        <div class="journal-catalog-grid">
          <button
            v-for="entry in section.entries"
            :key="entry.id"
            type="button"
            class="journal-catalog-entry"
            :data-testid="`journal-catalog-item-${entry.id}`"
            :data-discovered="isDiscovered(entry)"
            :disabled="!isDiscovered(entry)"
            :class="{ undiscovered: !isDiscovered(entry) }"
            @click="openCatalogEntry(entry)"
          >
            <ItemIcon v-if="itemId(entry) && isDiscovered(entry)" :type-id="itemId(entry)" :identified="true" :scale="2" />
            <span v-else class="journal-mob-letter" aria-hidden="true">{{ isDiscovered(entry) ? entry.name.slice(0, 1) : '?' }}</span>
            <span>{{ isDiscovered(entry) ? entry.name : '???' }}</span>
          </button>
        </div>
      </div>
      <div v-if="selectedCatalog" class="journal-detail-layer" data-testid="journal-catalog-detail" @click.self="selectedCatalog = null">
        <div class="journal-detail-card" role="dialog" aria-modal="true">
          <ItemIcon v-if="selectedCatalog.kind === 'item'" :type-id="selectedCatalog.id" :identified="true" :scale="3" />
          <h3>{{ selectedCatalog.name }}</h3>
          <p class="journal-detail-meta">{{ CATALOG_KIND_LABELS[selectedCatalog.kind] }} · {{ selectedCatalog.categoryLabel }}</p>
          <p class="journal-detail-meta">{{ selectedCatalog.id }}</p>
          <p v-if="selectedCatalog.kind === 'item' && (itemUses[selectedCatalog.id] ?? 0) > 0" class="journal-detail-meta" data-testid="journal-catalog-uses">{{ t('journal.usedCount',{count:itemUses[selectedCatalog.id] ?? 0}) }}</p>
          <p v-if="selectedCatalog.kind !== 'item' && (encounters[selectedCatalog.id] ?? 0) > 0" class="journal-detail-meta" data-testid="journal-bestiary-encounters">{{ t('journal.encounterCount',{count:encounters[selectedCatalog.id] ?? 0}) }}</p>
          <p class="journal-detail-desc" v-html="catalogDescription(selectedCatalog)"></p>
          <dl v-if="selectedCatalog.kind === 'mob'" class="journal-mob-stats" data-testid="journal-mob-stats">
            <div v-for="line in mobStatLines(selectedCatalog.id)" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></div>
          </dl>
          <button type="button" data-testid="journal-catalog-close" @click="selectedCatalog = null">{{ t('journal.close') }}</button>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'guide'" class="journal-guide" data-testid="journal-guide">
      <p class="journal-note">{{ t('journal.guideSeen',{title:GUIDE_TITLE,seen:seenGuideCount,total:GUIDE_PAGES.length}) }}</p>
      <div class="journal-guide-layout">
        <nav class="journal-guide-pages" :aria-label="t('journal.guideAria')">
          <button
            v-for="page in GUIDE_PAGES"
            :key="page.id"
            type="button"
            class="journal-guide-page"
            :class="{ active: page.id === selectedGuide }"
            :data-testid="`journal-guide-page-${page.id}`"
            :data-discovered="discoveredPages.has(page.id)"
            @click="openGuide(page.id)"
          >
            {{ page.title }}
          </button>
        </nav>
        <article class="journal-guide-body" data-testid="journal-guide-body">
          <h3>{{ guidePage?.title }}</h3>
          <p v-for="(paragraph, index) in guideParagraphs" :key="index">{{ paragraph }}</p>
          <button v-if="guideStory(guidePage?.id ?? '')" type="button" class="journal-story-open" data-testid="journal-guide-open-story" @click="openGuide(guidePage?.id ?? '')">{{ t('journal.readInScroll') }}</button>
        </article>
      </div>
    </div>

    <div v-else class="journal-alchemy" data-testid="journal-alchemy">
      <button v-if="alchemyAvailable" type="button" class="journal-story-open" data-testid="journal-open-alchemy" @click="emit('open-alchemy')">{{ t('journal.openAlchemy') }}</button>
      <section class="journal-story-group journal-alchemy-guide" data-testid="journal-alchemy-guide" :data-seen="alchemySeenCount">
        <h3>{{ ALCHEMY_GUIDE_STORY_TITLE }} <small data-testid="journal-alchemy-guide-count">{{ alchemySeenCount }}/{{ ALCHEMY_GUIDE_STORY_PAGES.length }}</small></h3>
        <nav class="journal-guide-pages" :aria-label="t('journal.alchemyAria')">
          <button
            v-for="(page, index) in ALCHEMY_GUIDE_STORY_PAGES"
            :key="page.id"
            type="button"
            class="journal-guide-page"
            :class="{ active: index === alchemyPageIndex }"
            :data-testid="`journal-alchemy-page-${page.id}`"
            :data-discovered="discoveredPages.has(page.id)"
            :data-newest="page.id === newestPageId"
            :data-page-index="index"
            :disabled="!alchemyPageFound(index)"
            :aria-pressed="index === alchemyPageIndex"
            @click="selectAlchemyPage(index)"
          >{{ page.title }}</button>
        </nav>
      </section>
      <p v-if="alchemyPageIndex < 0" class="journal-note" data-testid="journal-alchemy-locked">{{ t('journal.alchemyLocked') }}</p>
      <template v-else>
        <article class="journal-guide-body journal-alchemy-body" data-testid="journal-alchemy-body" :data-page-index="alchemyPageIndex">
          <h3 data-testid="journal-alchemy-body-title">{{ alchemyStoryPage?.title }}</h3>
          <p v-for="(paragraph, index) in alchemyParagraphs" :key="index">{{ paragraph }}</p>
          <button v-if="alchemyStoryPage" type="button" class="journal-story-open" data-testid="journal-alchemy-open-story" @click="openStory(alchemyStoryPage)">{{ t('journal.readInScroll') }}</button>
        </article>
        <p class="journal-note" data-testid="journal-alchemy-page-note">{{ t('journal.alchemyNote', { count: alchemyPageRecipes.length }) }}</p>
        <p v-if="alchemyPageRecipes.length === 0" class="journal-note" data-testid="journal-alchemy-page-empty">{{ t('journal.alchemyPageEmpty') }}</p>
        <article v-for="view in alchemyPageRecipes" :key="view.recipe.id" class="journal-recipe" :data-testid="`journal-recipe-${view.recipe.id}`" :data-page-index="view.page">
          <div class="journal-recipe-side journal-recipe-inputs">
            <template v-for="input in view.inputs" :key="input.typeId">
              <ItemIcon :type-id="input.typeId" :identified="true" :scale="2" />
              <span>{{ input.name }} ×{{ input.quantity }}</span>
            </template>
          </div>
          <span class="journal-recipe-arrow" aria-hidden="true">→</span>
          <div class="journal-recipe-side">
            <ItemIcon :type-id="view.recipe.output.typeId" :identified="true" :scale="2" />
            <span>{{ view.outputName }} ×{{ view.recipe.output.quantity }}</span>
          </div>
          <span class="journal-recipe-energy">{{ t('journal.energy',{value:view.recipe.energyCost}) }}</span>
        </article>
      </template>
    </div>
  </section>
</template>
