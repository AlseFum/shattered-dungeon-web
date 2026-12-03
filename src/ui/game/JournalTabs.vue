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
import { CATALOG_KIND_LABELS, CATALOG_TABS, alchemyViews, catalogCounts, catalogSections, journalCustomNotes, journalLandmarkDetail, journalLandmarkGroups, type CatalogEntry, type CatalogTab, type JournalCustomNote, type JournalLandmarkEntry, type JournalTab } from './journal-content'
import { hasMessage, messageRawText, messageText } from './messages'
import type { BadgeProfile } from '../../game/badges'
import type { WorldState } from '../../game/contracts'
import { ITEM_DEFINITIONS_MAP } from '../../game/content'
import { CUSTOM_NOTE_BODY_MAX, CUSTOM_NOTE_LIMIT, CUSTOM_NOTE_TITLE_MAX } from '../../game/notes'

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
    if (!isPlantKind(kind)) return '该植物尚未接入固定上游说明。'
    const definition = PLANT_DEFINITIONS[kind]
    return hasMessage(definition.descKey) ? messageRawText(definition.descKey) : '该植物尚未接入固定上游说明。'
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
const recipes = computed(() => alchemyViews())
// Alchemy guide profile ids are the story ids (`alchemy:potions`):
// `journalProfilePageId` only strips the legacy `guide:` prefix, so the
// discovered marker is a direct set lookup just like the region lore groups.
const alchemySeenCount = computed(() => ALCHEMY_GUIDE_STORY_PAGES.filter(page => props.discoveredPages.has(page.id)).length)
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
  TEXT: '文本笔记',
  DEPTH: '楼层笔记',
  ITEM_TYPE: '物品类型笔记',
  SPECIFIC_ITEM: '单件物品笔记',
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
  return note.type === 'DEPTH' && note.depth > 0 ? `${label} · 第 ${note.depth} 层` : label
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
    noteError.value = `自定义笔记已达上限（${CUSTOM_NOTE_LIMIT} 条），删除一条后才能新建。`
    return
  }
  emit('note-add', { title: `第 ${depth} 层`, body: '', depth })
}

function startNewNote(): void {
  resetNoteEditor()
  if (noteLimitReached.value) {
    noteError.value = `自定义笔记已达上限（${CUSTOM_NOTE_LIMIT} 条），删除一条后才能新建。`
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
  if (title.length === 0) { noteError.value = '笔记标题不能为空。'; return }
  if (title.length > CUSTOM_NOTE_TITLE_MAX) { noteError.value = `标题不能超过 ${CUSTOM_NOTE_TITLE_MAX} 个字符。`; return }
  if (body.length > CUSTOM_NOTE_BODY_MAX) { noteError.value = `正文不能超过 ${CUSTOM_NOTE_BODY_MAX} 个字符。`; return }
  if (noteEditorId.value === null && noteLimitReached.value) {
    noteError.value = `自定义笔记已达上限（${CUSTOM_NOTE_LIMIT} 条），删除一条后才能新建。`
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
      <p class="journal-note">已发现的地标按楼层记录；自定义笔记、背包钥匙与本局任务记录。</p>
      <template v-if="state && currentMap">
        <section class="journal-note-section journal-custom-notes" data-testid="journal-custom-notes">
          <h4>自定义笔记 <small data-testid="journal-custom-note-count">{{ customNotes.length }}/{{ CUSTOM_NOTE_LIMIT }}</small></h4>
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
          <p v-else class="journal-note">还没有自定义笔记。点击“新建笔记”写第一条。</p>
          <p class="journal-note journal-custom-note-limit" data-testid="journal-custom-note-limit">
            最多 {{ CUSTOM_NOTE_LIMIT }} 条；标题 {{ CUSTOM_NOTE_TITLE_MAX }} 字符、正文 {{ CUSTOM_NOTE_BODY_MAX }} 字符以内。点击已有笔记可编辑或删除。
          </p>
          <button
            type="button"
            class="journal-custom-note-new"
            data-testid="journal-custom-note-new"
            :disabled="noteEditorOpen && noteEditorId === null"
            @click="startNewNote"
          >新建笔记</button>
          <button
            type="button"
            class="journal-custom-note-new"
            data-testid="journal-custom-note-depth"
            :disabled="!currentMap"
            @click="startDepthNote"
          >记录当前楼层</button>
          <p v-if="noteError" class="journal-custom-note-error" role="alert" data-testid="journal-custom-note-error">{{ noteError }}</p>
          <form v-if="noteEditorOpen" class="journal-custom-note-form" data-testid="journal-custom-note-form" @submit.prevent="saveNote" @keydown.esc.stop.prevent="resetNoteEditor">
            <label class="journal-custom-note-field">
              <span>标题</span>
              <input
                ref="noteTitleInput"
                v-model="noteTitle"
                type="text"
                :maxlength="CUSTOM_NOTE_TITLE_MAX"
                :aria-label="noteEditorId === null ? '新笔记标题' : '笔记标题'"
                data-testid="journal-custom-note-title"
              />
              <small class="journal-custom-note-counter" data-testid="journal-custom-note-title-count">{{ noteTitle.length }}/{{ CUSTOM_NOTE_TITLE_MAX }}</small>
            </label>
            <label class="journal-custom-note-field">
              <span>正文</span>
              <textarea
                v-model="noteBody"
                rows="4"
                :maxlength="CUSTOM_NOTE_BODY_MAX"
                aria-label="笔记正文"
                data-testid="journal-custom-note-body"
              ></textarea>
              <small class="journal-custom-note-counter" data-testid="journal-custom-note-body-count">{{ noteBody.length }}/{{ CUSTOM_NOTE_BODY_MAX }}</small>
            </label>
            <div class="journal-custom-note-buttons">
              <button type="submit" data-testid="journal-custom-note-save">保存</button>
              <button type="button" data-testid="journal-custom-note-cancel" @click="resetNoteEditor">取消</button>
              <button v-if="noteEditorId !== null" type="button" class="journal-custom-note-delete" data-testid="journal-custom-note-delete" @click="requestNoteDelete">删除</button>
            </div>
            <div v-if="notePendingDelete" class="journal-custom-note-confirm" data-testid="journal-custom-note-delete-confirm">
              <span>删除后无法恢复，确认删除？</span>
              <button type="button" data-testid="journal-custom-note-delete-confirm-yes" @click="confirmNoteDelete">确认删除</button>
              <button type="button" data-testid="journal-custom-note-delete-confirm-no" @click="notePendingDelete = false">取消</button>
            </div>
          </form>
        </section>
        <section class="journal-note-section">
          <h4>任务</h4>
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
          <p v-else class="journal-note">本局还没有已记录的任务。与层中的 NPC 交谈后会出现。</p>
        </section>
        <section class="journal-note-section">
          <h4>地标</h4>
          <div v-if="noteGroups.length" class="journal-landmark-groups" data-testid="journal-landmarks">
            <div v-for="group in noteGroups" :key="group.depth" class="journal-landmark-group">
              <h5>第 {{ group.depth }} 层</h5>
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
          <p v-else class="journal-note">尚未发现地标。</p>
        </section>
        <section class="journal-note-section">
          <h4>钥匙</h4>
          <p v-if="journalKeys.length" class="journal-note-list">
            <span v-for="key in journalKeys" :key="key.id">{{ key.name }}<template v-if="key.depth !== null">（第 {{ key.depth }} 层）</template> </span>
          </p>
          <p v-else class="journal-note">背包里没有钥匙。</p>
        </section>
      </template>
      <p v-else class="journal-note">开始冒险后可查看地标笔记与任务。</p>
      <div v-if="selectedLandmark && landmarkDetail" class="journal-detail-layer" data-testid="journal-landmark-detail" @click.self="selectedLandmark = null">
        <div class="journal-detail-card journal-landmark-detail" role="dialog" aria-modal="true" :aria-label="`${landmarkDetail.title} 地标详情`" @keydown.esc.stop.prevent="selectedLandmark = null">
          <div class="journal-detail-head">
            <WindowIcon :icon="landmarkDetail.icon" :scale="2" />
            <div><h3>{{ landmarkDetail.title }}</h3><small>地标 · 第 {{ landmarkDetail.depth }} 层</small></div>
          </div>
          <p class="journal-detail-desc" data-testid="journal-landmark-desc">{{ landmarkDetail.description }}</p>
          <button ref="landmarkCloseButton" type="button" data-testid="journal-landmark-close" @click="selectedLandmark = null">关闭</button>
        </div>
      </div>
      <div v-if="selectedQuest" class="journal-detail-layer" data-testid="journal-quest-detail" @click.self="selectedQuest = null">
        <div class="journal-detail-card journal-quest-detail" role="dialog" aria-modal="true" :aria-label="`${selectedQuest.title} 任务详情`" @keydown.esc.stop.prevent="selectedQuest = null">
          <div class="journal-detail-head">
            <WindowIcon :icon="{ kind: 'npc', typeId: selectedQuest.npcTypeId }" :scale="2" />
            <div><h3>{{ selectedQuest.title }}</h3><small>{{ selectedQuest.stageLabel }} · 第 {{ selectedQuest.depth }} 层</small></div>
          </div>
          <p class="journal-detail-desc" v-for="(paragraph, index) in selectedQuest.body.split(/\n{2,}/)" :key="index">{{ paragraph }}</p>
          <button ref="questCloseButton" type="button" data-testid="journal-quest-close" @click="selectedQuest = null">关闭</button>
        </div>
      </div>
    </div>

    <BadgesWindow v-else-if="tab === 'badges'" :profile="profile" :storage-error="storageError" />

    <div v-else-if="tab === 'catalog'" class="journal-catalog" data-testid="journal-catalog">
      <div class="journal-catalog-tabs" role="tablist" aria-label="图鉴分类">
        <button v-for="entry in CATALOG_TABS" :key="entry.id" type="button" class="journal-catalog-tab" :class="{ active: catalogTab === entry.id }" :data-testid="`journal-catalog-tab-${entry.id}`" :aria-selected="catalogTab === entry.id" @click="catalogTab = entry.id">{{ entry.label }}</button>
      </div>
      <p v-if="catalogTab === 'lore'" class="journal-note">已发现 {{ seenGuideCount }}/{{ GUIDE_PAGES.length }} 页文献；当前为便于测试全部可读。</p>
      <p v-else class="journal-note">
        已发现 {{ seenCounts.items }}/{{ counts.items }} 项物品、{{ seenCounts.mobs }}/{{ counts.mobs }} 个生物。
        未发现条目显示为 ???；点击已发现条目查看说明。
      </p>
      <div v-if="catalogTab === 'lore'" class="journal-lore">
        <div class="journal-story-group">
          <h3>{{ GUIDE_TITLE }}</h3>
          <nav class="journal-guide-pages" aria-label="指南文献页面">
            <button v-for="page in GUIDE_STORY_PAGES" :key="page.id" type="button" class="journal-guide-page" :data-testid="`journal-story-${page.id}`" :data-discovered="discoveredPages.has(page.id.replace(/^guide:/, ''))" :data-newest="page.id === newestPageId" @click="openStory(page)">{{ page.title }}</button>
          </nav>
        </div>
        <div class="journal-story-group">
          <h3>地牢区域介绍</h3>
          <nav class="journal-guide-pages" aria-label="区域故事页面">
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
          <nav class="journal-guide-pages" :aria-label="`${group.title}文献页面`">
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
        <p class="journal-note journal-lore-note">点击条目，在卷轴中阅读区域故事、指南与区域文献；文献书页需先在对应区域找到才会标记为已发现。</p>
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
          <p v-if="selectedCatalog.kind === 'item' && (itemUses[selectedCatalog.id] ?? 0) > 0" class="journal-detail-meta" data-testid="journal-catalog-uses">已使用 {{ itemUses[selectedCatalog.id] }} 次</p>
          <p v-if="selectedCatalog.kind !== 'item' && (encounters[selectedCatalog.id] ?? 0) > 0" class="journal-detail-meta" data-testid="journal-bestiary-encounters">已记录 {{ encounters[selectedCatalog.id] }} 次</p>
          <p class="journal-detail-desc" v-html="catalogDescription(selectedCatalog)"></p>
          <dl v-if="selectedCatalog.kind === 'mob'" class="journal-mob-stats" data-testid="journal-mob-stats">
            <div v-for="line in mobStatLines(selectedCatalog.id)" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></div>
          </dl>
          <button type="button" data-testid="journal-catalog-close" @click="selectedCatalog = null">关闭</button>
        </div>
      </div>
    </div>

    <div v-else-if="tab === 'guide'" class="journal-guide" data-testid="journal-guide">
      <p class="journal-note">{{ GUIDE_TITLE }}：已发现 {{ seenGuideCount }}/{{ GUIDE_PAGES.length }} 页；当前为便于测试全部可读，阅读会记录发现。点击页面会在固定的卷轴窗口中打开。</p>
      <div class="journal-guide-layout">
        <nav class="journal-guide-pages" aria-label="指南页面">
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
          <button v-if="guideStory(guidePage?.id ?? '')" type="button" class="journal-story-open" data-testid="journal-guide-open-story" @click="openGuide(guidePage?.id ?? '')">在卷轴窗口中阅读</button>
        </article>
      </div>
    </div>

    <div v-else class="journal-alchemy" data-testid="journal-alchemy">
      <section class="journal-story-group journal-alchemy-guide" data-testid="journal-alchemy-guide" :data-seen="alchemySeenCount">
        <h3>{{ ALCHEMY_GUIDE_STORY_TITLE }} <small data-testid="journal-alchemy-guide-count">{{ alchemySeenCount }}/{{ ALCHEMY_GUIDE_STORY_PAGES.length }}</small></h3>
        <nav class="journal-guide-pages" aria-label="炼金指南页面">
          <button
            v-for="page in ALCHEMY_GUIDE_STORY_PAGES"
            :key="page.id"
            type="button"
            class="journal-guide-page"
            :data-testid="`journal-alchemy-page-${page.id}`"
            :data-discovered="discoveredPages.has(page.id)"
            :data-newest="page.id === newestPageId"
            @click="openStory(page)"
          >{{ page.title }}</button>
        </nav>
      </section>
      <p class="journal-note">显示已接入的 {{ recipes.length }} 条配方；配方发现状态与完整配方书尚未实现。炼金指南书页需在炼金釜房间中找到（实验室掉落）。</p>
      <article v-for="view in recipes" :key="view.recipe.id" class="journal-recipe" :data-testid="`journal-recipe-${view.recipe.id}`">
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
        <span class="journal-recipe-energy">能量 {{ view.recipe.energyCost }}</span>
      </article>
    </div>
  </section>
</template>
