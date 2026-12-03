<script setup lang="ts">
import { computed, ref } from 'vue'
import { CONTENT_DEFINITIONS, type ItemDefinition } from '../../game/content'
import type { ContentDefinition, ContentId, Depth, MapState, WorldState } from '../../game/contracts'
import type { Intent } from './session'
import ItemIcon from './ItemIcon.vue'
import { t } from './i18n'

const props = defineProps<{
  state: WorldState
  map?: MapState
  selected: number | null
  canAct: boolean
  devCell: number
  content?: readonly ContentDefinition[]
}>()
const tab = defineModel<'overview' | 'location' | 'items'>('tab', { required: true })
const emit = defineEmits<{
  dispatch: [intent: Intent]
  report: []
  pick: [kind: 'teleport' | 'spawn']
  notice: [text: string]
}>()

const CATEGORY_NAMES: Record<string, string> = {
  weapon: t('category.weapon'),
  armor: t('category.armor'),
  food: t('category.food'),
  potion: t('category.potion'),
  scroll: t('category.scroll'),
  bag: t('category.bag'),
  quest: t('category.quest'),
  key: t('category.key'),
  wand: t('category.wand'),
  ring: t('category.ring'),
  artifact: t('category.artifact'),
  bomb: t('category.bomb'),
  runestone: t('category.runestone'),
}
const categoryName = (category: string) => CATEGORY_NAMES[category] ?? category

const devDepth = ref(1)
const itemQuery = ref('')
const itemCategory = ref('')
const debugLevel = ref(0)
const debugQuantity = ref(1)
const debugCharges = ref(20)
const itemDefinitions = computed(() => [...CONTENT_DEFINITIONS.values()].filter((entry): entry is ItemDefinition => entry.kind === 'item'))
const itemCategories = computed(() => [...new Set(itemDefinitions.value.map(entry => entry.category))])
const itemCatalog = computed(() => {
  const query = itemQuery.value.trim().toLowerCase()
  return itemDefinitions.value
    .filter(entry => (!itemCategory.value || entry.category === itemCategory.value) && (!query || entry.displayName.toLowerCase().includes(query) || entry.id.toLowerCase().includes(query)))
    .slice()
    .sort((a, b) => a.category.localeCompare(b.category) || a.displayName.localeCompare(b.displayName))
})
function giveDebugItem(entry: ItemDefinition): void {
  if (entry.status === 'unimplemented') return
  const charges = entry.wand || entry.artifact ? Math.max(0, Math.min(999, debugCharges.value || 0)) : undefined
  emit('dispatch', {
    type: 'dev:give-item',
    typeId: entry.id,
    level: debugLevel.value,
    quantity: entry.stackable ? Math.max(1, debugQuantity.value) : 1,
    ...(charges === undefined ? {} : { charges }),
  })
  emit('notice', t('notice.itemGained', { name: entry.displayName }))
}

const spawnable = computed(() => (props.content ?? [...CONTENT_DEFINITIONS.values()]).filter(c => (c.kind === 'mob' || c.kind === 'item') && c.status !== 'unimplemented'))
const spawnId = ref(''), spawnQuery = ref(''), spawnQuantity = ref(1), spawnOpen = ref(false), spawnActive = ref(0)
function spawnName(entry: ContentDefinition): string {
  const definition = CONTENT_DEFINITIONS.get(entry.id) as (ContentDefinition & { displayName?: string }) | undefined
  return definition?.displayName ?? entry.id
}
const spawnOptions = computed(() => spawnable.value.map(entry => ({ id: entry.id, kind: entry.kind, status: entry.status, name: spawnName(entry) })).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'zh-Hans-CN')))
const spawnFiltered = computed(() => {
  const query = spawnQuery.value.trim().toLowerCase()
  if (!query) return spawnOptions.value
  return spawnOptions.value.filter(entry => entry.name.toLowerCase().includes(query) || entry.id.toLowerCase().includes(query) || entry.kind.includes(query) || entry.status.includes(query))
})
const spawnSelected = computed(() => spawnOptions.value.find(entry => entry.id === spawnId.value) ?? null)
function openSpawn(): void { spawnOpen.value = true; spawnActive.value = 0 }
function onSpawnInput(): void { spawnId.value = ''; spawnOpen.value = true; spawnActive.value = 0 }
function selectSpawn(entry: { id: string; name: string }): void { spawnId.value = entry.id; spawnQuery.value = ''; spawnOpen.value = false; spawnActive.value = 0 }
function clearSpawn(): void { spawnId.value = ''; spawnQuery.value = ''; spawnOpen.value = false }
function spawnKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') { event.preventDefault(); spawnOpen.value = true; spawnActive.value = Math.min(spawnActive.value + 1, Math.max(0, spawnFiltered.value.length - 1)) }
  else if (event.key === 'ArrowUp') { event.preventDefault(); spawnOpen.value = true; spawnActive.value = Math.max(0, spawnActive.value - 1) }
  else if (event.key === 'Enter') { event.preventDefault(); const option = spawnFiltered.value[spawnActive.value]; if (spawnOpen.value && option) selectSpawn(option) }
  else if (event.key === 'Escape') { spawnOpen.value = false }
}
function spawn(): void {
  const definition = spawnable.value.find(entry => entry.id === spawnId.value)
  if (!definition) return
  emit('dispatch', definition.kind === 'mob'
    ? { type: 'dev:spawn-mob', typeId: definition.id as ContentId, cell: props.devCell }
    : { type: 'dev:spawn-item', typeId: definition.id as ContentId, cell: props.devCell, quantity: spawnQuantity.value })
}
</script>

<template>
  <p v-if="!state.developer.enabled" class="warning">{{ t('settings.noDeveloper') }}</p>
  <template v-else>
    <nav class="dev-tabs" role="tablist" :aria-label="t('settings.devTabAria')">
      <button type="button" class="dev-tab" :class="{ active: tab === 'overview' }" data-testid="dev-tab-overview" role="tab" :aria-selected="tab === 'overview'" @click="tab = 'overview'">{{ t('settings.overview') }}</button>
      <button type="button" class="dev-tab" :class="{ active: tab === 'location' }" data-testid="dev-tab-location" role="tab" :aria-selected="tab === 'location'" @click="tab = 'location'">{{ t('settings.location') }}</button>
      <button type="button" class="dev-tab" :class="{ active: tab === 'items' }" data-testid="dev-tab-items" role="tab" :aria-selected="tab === 'items'" @click="tab = 'items'">{{ t('settings.items') }}</button>
    </nav>

    <div v-if="tab === 'overview'" class="dev-body" data-testid="dev-pane-overview">
      <dl class="debug-facts">
        <dt>{{ t('settings.seed') }}</dt><dd>{{ state.seed }}</dd>
        <dt>{{ t('settings.runId') }}</dt><dd>{{ state.runId }}</dd>
        <dt>{{ t('settings.position') }}</dt><dd>{{ t('settings.positionValue', { depth: map?.depth ?? '?', pos: state.hero.pos }) }}</dd>
        <dt>{{ t('settings.logicalTime') }}</dt><dd>{{ state.scheduler.now }}</dd>
        <dt>{{ t('settings.schema') }}</dt><dd>{{ state.schemaVersion }}</dd>
        <dt>RNG</dt><dd>{{ state.random.algorithm }} · {{ state.random.stack.map(entry => entry.draws).join('/') }}{{ t('settings.rngDraws', { count: '' }) }}</dd>
      </dl>
      <fieldset :disabled="!state.developer.enabled || !canAct">
        <legend>{{ t('settings.testControls') }}</legend>
        <div class="button-row">
          <button data-testid="dev-full-vision" :aria-pressed="state.developer.fullVision" @click="emit('dispatch', { type: 'dev:full-vision', enabled: !state.developer.fullVision })">{{ t('settings.fullVision', { state: state.developer.fullVision ? t('common.on') : t('common.off') }) }}</button>
          <button data-testid="dev-invulnerable" :aria-pressed="state.developer.invulnerable" @click="emit('dispatch', { type: 'dev:invulnerable', enabled: !state.developer.invulnerable })">{{ t('settings.invulnerable', { state: state.developer.invulnerable ? t('common.on') : t('common.off') }) }}</button>
          <button data-testid="dev-heal" @click="emit('dispatch', { type: 'dev:heal' })">{{ t('settings.heal') }}</button>
        </div>
      </fieldset>
      <div class="button-row"><button data-testid="dev-export-report" @click="emit('report')">{{ t('settings.exportReport') }}</button></div>
      <p class="muted">{{ t('settings.inspectorHelp') }}</p>
    </div>

    <div v-else-if="tab === 'location'" class="dev-body" data-testid="dev-pane-location">
      <dl class="debug-facts">
        <dt>{{ t('settings.currentPosition') }}</dt><dd>{{ t('settings.positionValue', { depth: map?.depth ?? '?', pos: state.hero.pos }) }}</dd>
        <dt>{{ t('settings.selectedCell') }}</dt><dd data-testid="dev-selected-cell">{{ selected ?? '—' }}</dd>
      </dl>
      <div class="button-row"><button data-testid="dev-pick-cell" @click="emit('pick', 'teleport')">{{ t('settings.pickTeleport') }}</button></div>
      <div class="form-row">
        <label>{{ t('settings.targetDepth') }}<input v-model.number="devDepth" type="number" min="1" max="24" /></label>
        <button data-testid="dev-goto-depth" @click="emit('dispatch', { type: 'dev:goto-depth', depth: devDepth as Depth })">{{ t('settings.gotoDepth') }}</button>
      </div>
      <div class="button-row">
        <button data-testid="dev-goo-scenario" :disabled="!state.developer.enabled || !canAct" @click="emit('dispatch', { type: 'dev:goto-depth', depth: 5 })">{{ t('settings.gooScenario') }}</button>
        <button data-testid="dev-prison-scenario" :disabled="!state.developer.enabled || !canAct" @click="emit('dispatch', { type: 'dev:goto-depth', depth: 6 })">{{ t('settings.prisonScenario') }}</button>
      </div>
    </div>

    <div v-else class="dev-body" data-testid="dev-pane-items">
      <div class="debug-item-filters">
        <label class="field">{{ t('settings.search') }}<input v-model="itemQuery" data-testid="item-debug-search" :placeholder="t('settings.searchPlaceholder')" /></label>
        <label class="field">{{ t('settings.category') }}<select v-model="itemCategory" data-testid="item-debug-category"><option value="">{{ t('settings.all') }}</option><option v-for="category in itemCategories" :key="category" :value="category">{{ categoryName(category) }}</option></select></label>
        <label class="field">{{ t('settings.level') }}<input v-model.number="debugLevel" data-testid="item-debug-level" type="number" min="-3" max="24" /></label>
        <label class="field">{{ t('settings.quantity') }}<input v-model.number="debugQuantity" data-testid="item-debug-quantity" type="number" min="1" max="999" /></label>
        <label class="field">{{ t('settings.charge') }}<input v-model.number="debugCharges" data-testid="item-debug-charges" type="number" min="0" max="999" /></label>
      </div>
      <div class="debug-item-summary"><span>{{ t('settings.itemCount', { shown: itemCatalog.length, total: itemDefinitions.length }) }}</span><span class="muted">{{ t('settings.itemSource') }}</span></div>
      <ul class="debug-item-list">
        <li v-for="entry in itemCatalog" :key="entry.id" class="debug-item" :data-item-id="entry.id">
          <ItemIcon :type-id="entry.id" :identified="true" :scale="2" />
          <div class="debug-item-main">
            <strong>{{ entry.displayName }}</strong>
            <code>{{ entry.id }}</code>
            <span>{{ categoryName(entry.category) }} · {{ entry.status }}<template v-if="entry.wand">{{ t('settings.maxCharge', { value: Math.min(entry.wand.initialCharges + Math.max(0, debugLevel), 10) }) }}</template><template v-if="entry.artifact">{{ t('settings.chargeCap', { value: entry.artifact.chargeCap }) }}</template></span>
          </div>
          <button data-testid="debug-give-item" :data-item="entry.id" :disabled="entry.status === 'unimplemented' || !state.developer.enabled" @click="giveDebugItem(entry)">{{ entry.status === 'unimplemented' ? t('settings.unimplemented') : t('settings.giveItem') }}</button>
        </li>
      </ul>
      <p v-if="!itemCatalog.length" class="muted">{{ t('settings.noItems') }}</p>
      <details>
        <summary>{{ t('settings.spawnSection') }}</summary>
        <div class="dev-combobox" data-testid="dev-spawn-combobox" :data-selected="spawnId">
          <label class="field">{{ t('settings.spawnSection') }}<input v-model="spawnQuery" type="search" data-testid="dev-spawn-search" :placeholder="t('settings.spawnSearchPlaceholder')" autocomplete="off" role="combobox" aria-controls="dev-spawn-list" :aria-expanded="spawnOpen" @focus="openSpawn" @blur="spawnOpen = false" @input="onSpawnInput" @keydown="spawnKeydown" /></label>
          <div v-if="spawnOpen" id="dev-spawn-list" class="dev-spawn-list" role="listbox" data-testid="dev-spawn-list">
            <button v-for="(entry, index) in spawnFiltered" :key="entry.id" type="button" class="dev-spawn-option" :class="{ active: index === spawnActive }" role="option" :aria-selected="spawnId === entry.id" data-testid="dev-spawn-option" :data-spawn-id="entry.id" @mouseenter="spawnActive = index" @mousedown.prevent="selectSpawn(entry)"><ItemIcon v-if="entry.kind === 'item'" :type-id="entry.id" :identified="true" :scale="1" /><span class="dev-spawn-option-name">{{ entry.name }}</span><small>{{ entry.id }} · {{ entry.status }}</small></button>
            <p v-if="!spawnFiltered.length" class="dev-spawn-empty">{{ t('settings.noSpawn') }}</p>
          </div>
          <div v-if="spawnSelected" class="dev-spawn-selected" data-testid="dev-spawn-selected"><span>{{ t('settings.selected', { name: spawnSelected.name }) }}</span><small>{{ spawnSelected.id }}</small><button type="button" data-testid="dev-spawn-clear" @click="clearSpawn">{{ t('common.clear') }}</button></div>
        </div>
        <label>{{ t('settings.quantity') }}<input v-model.number="spawnQuantity" type="number" min="1" /></label>
        <p class="muted">{{ t('settings.spawnCell', { cell: devCell }) }} <button data-testid="dev-pick-spawn-cell" @click="emit('pick', 'spawn')">{{ t('settings.pickOnMap') }}</button></p>
        <button data-testid="dev-spawn" :disabled="!spawnId" @click="spawn">{{ t('settings.spawn') }}</button>
      </details>
    </div>
  </template>
</template>