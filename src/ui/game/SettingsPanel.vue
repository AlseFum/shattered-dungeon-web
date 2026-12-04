<script setup lang="ts">
import type { ContentDefinition, MapState, WorldState } from '../../game/contracts'
import type { MotionMode } from '../../adapters/settings-store'
import DeveloperPane from './DeveloperPane.vue'
import type { Intent } from './session'
import { t, type UiLocale } from './i18n'

type SettingsTab = 'prefs' | 'audio' | 'data' | 'camera' | 'controls' | 'langs' | 'developer'

const props = defineProps<{
  state: WorldState | null
  map?: MapState
  selected: number | null
  canAct: boolean
  stable: boolean
  currentSlot: number | null
  importName: string
  notice: string
  settingsError: string | null
  settingsNotice: string | null
  origin: 'pause' | null
  devCell: number
  locale: string
  locales: readonly UiLocale[]
  languageError: string | null
  content?: readonly ContentDefinition[]
}>()
const tab = defineModel<SettingsTab>('tab', { required: true })
const devTab = defineModel<'overview' | 'location' | 'items'>('devTab', { required: true })
const grid = defineModel<boolean>('grid', { required: true })
const motion = defineModel<MotionMode>('motion', { required: true })
const musicEnabled = defineModel<boolean>('musicEnabled', { required: true })
const musicVolume = defineModel<number>('musicVolume', { required: true })
const soundEnabled = defineModel<boolean>('soundEnabled', { required: true })
const soundVolume = defineModel<number>('soundVolume', { required: true })
const emit = defineEmits<{
  back: []
  save: []
  export: []
  import: [file: File]
  fit: []
  recenter: []
  dispatch: [intent: Intent]
  report: []
  pick: [kind: 'teleport' | 'spawn']
  notice: [text: string]
  locale: [code: string]
}>()

function onImport(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) emit('import', file)
  input.value = ''
}
</script>

<template>
  <section data-testid="settings-dialog" class="settings-panel">
    <nav class="settings-tabs" role="tablist" :aria-label="t('settings.tabsAria')">
      <button type="button" class="settings-tab" :class="{ active: tab === 'prefs' }" data-testid="settings-tab-prefs" role="tab" :aria-selected="tab === 'prefs'" @click="tab = 'prefs'">{{ t('settings.display') }}</button>
      <button type="button" class="settings-tab" :class="{ active: tab === 'audio' }" data-testid="settings-tab-audio" role="tab" :aria-selected="tab === 'audio'" @click="tab = 'audio'">{{ t('settings.audio') }}</button>
      <button type="button" class="settings-tab" :class="{ active: tab === 'data' }" data-testid="settings-tab-data" role="tab" :aria-selected="tab === 'data'" @click="tab = 'data'">{{ t('settings.data') }}</button>
      <button type="button" class="settings-tab" :class="{ active: tab === 'camera' }" data-testid="settings-tab-camera" role="tab" :aria-selected="tab === 'camera'" @click="tab = 'camera'">{{ t('settings.camera') }}</button>
      <button type="button" class="settings-tab" :class="{ active: tab === 'controls' }" data-testid="settings-tab-controls" role="tab" :aria-selected="tab === 'controls'" @click="tab = 'controls'">{{ t('settings.controls') }}</button>
      <button type="button" class="settings-tab" :class="{ active: tab === 'langs' }" data-testid="settings-tab-langs" role="tab" :aria-selected="tab === 'langs'" @click="tab = 'langs'">{{ t('settings.language') }}</button>
      <button v-if="state?.developer.enabled" type="button" class="settings-tab" :class="{ active: tab === 'developer' }" data-testid="dev-toggle" role="tab" :aria-selected="tab === 'developer'" @click="devTab = 'overview'; tab = 'developer'">{{ t('settings.developer') }}</button>
    </nav>

    <div class="settings-body">
      <template v-if="tab === 'prefs'">
        <p v-if="!state" class="muted" data-testid="title-settings-note">{{ t('settings.titleNote') }}</p>
        <div class="settings-section">
          <h3>{{ t('settings.display') }}</h3>
          <label class="check"><input v-model="grid" type="checkbox" data-testid="setting-grid" /> {{ t('settings.showGrid') }}</label>
          <label>{{ t('settings.motion') }}<select v-model="motion" data-testid="setting-motion"><option value="auto">{{ t('settings.motionAuto') }}</option><option value="off">{{ t('settings.motionOff') }}</option></select></label>
        </div>
      </template>

      <template v-else-if="tab === 'audio'">
        <div class="settings-section">
          <h3>{{ t('settings.music') }}</h3>
          <label class="check"><input v-model="musicEnabled" type="checkbox" data-testid="setting-music" /> {{ t('settings.musicEnabled') }}</label>
          <label class="settings-slider">{{ t('settings.musicVolume') }}<output>{{ musicVolume }}</output><input v-model.number="musicVolume" type="range" min="0" max="10" step="1" data-testid="setting-music-volume" :disabled="!musicEnabled" /></label>
          <h3>{{ t('settings.sound') }}</h3>
          <label class="check"><input v-model="soundEnabled" type="checkbox" data-testid="setting-sound" /> {{ t('settings.soundEnabled') }}</label>
          <label class="settings-slider">{{ t('settings.soundVolume') }}<output>{{ soundVolume }}</output><input v-model.number="soundVolume" type="range" min="0" max="10" step="1" data-testid="setting-sfx-volume" :disabled="!soundEnabled" /></label>
          <p class="muted">{{ t('settings.volumeNote') }}</p>
          <p class="muted">{{ t('settings.persistNote') }}</p>
          <p v-if="settingsError" class="warning callout" data-testid="settings-error" role="alert">{{ settingsError }}</p>
          <p v-else-if="settingsNotice" class="inline-notice" data-testid="settings-notice" role="status">{{ settingsNotice }}</p>
        </div>
      </template>

      <template v-else-if="tab === 'data'">
        <div class="settings-section">
          <h3>{{ t('settings.slots') }}</h3>
          <p v-if="state" class="muted">{{ t('settings.currentSlot', { slot: currentSlot ?? '—' }) }}</p>
          <p v-else class="muted">{{ t('settings.noGame') }}</p>
          <div class="button-row">
            <button v-if="state" data-testid="save-button" :disabled="!stable" @click="emit('save')">{{ t('settings.save') }}</button>
            <button v-if="state" data-testid="export-save" :disabled="!stable" @click="emit('export')">{{ t('settings.export') }}</button>
          </div>
          <label class="file-picker">
            <input class="visually-hidden" type="file" accept="application/json,.json" data-testid="import-save" @change="onImport" />
            <span class="file-button">{{ t('settings.chooseFile') }}</span>
            <span class="file-name" :class="{ muted: !importName }">{{ importName || t('settings.noFile') }}</span>
          </label>
          <p v-if="notice" class="inline-notice" role="status">{{ notice }}</p>
        </div>
      </template>

      <template v-else-if="tab === 'camera'">
        <div v-if="state" class="settings-section">
          <h3>{{ t('settings.cameraTitle') }}</h3>
          <p class="muted">{{ t('settings.cameraHelp') }}</p>
          <div class="button-row">
            <button data-testid="setting-camera-fit" @click="emit('fit')">{{ t('settings.fit') }}</button>
            <button data-testid="setting-camera-recenter" @click="emit('recenter')">{{ t('settings.recenter') }}</button>
          </div>
        </div>
        <p v-else class="muted">{{ t('settings.cameraUnavailable') }}</p>
      </template>

      <template v-else-if="tab === 'controls'">
        <div class="settings-section">
          <h3>{{ t('settings.controlsTitle') }}</h3>
          <dl class="shortcuts">
            <div><dt>{{ t('settings.move') }}</dt><dd><kbd>WASD</kbd> / <kbd>{{ t('settings.arrowKeys') }}</kbd></dd></div>
            <div><dt>{{ t('settings.attack') }}</dt><dd>{{ t('settings.attackValue') }}</dd></div>
            <div><dt>{{ t('settings.wait') }}</dt><dd><kbd>{{ t('settings.space') }}</kbd></dd></div>
            <div><dt>{{ t('settings.bag') }}</dt><dd><kbd>B</kbd></dd></div>
            <div><dt>{{ t('settings.quickbag') }}</dt><dd>{{ t('settings.quickbagValue', { shift: 'Shift', b: 'B' }) }}</dd></div>
            <div><dt>{{ t('settings.log') }}</dt><dd><kbd>J</kbd></dd></div>
            <div><dt>{{ t('settings.map') }}</dt><dd>{{ t('settings.mapValue', { zoom: '±' }) }}</dd></div>
          </dl>
        </div>
      </template>

      <template v-else-if="tab === 'langs'">
        <div class="settings-section">
          <h3>{{ t('settings.language') }}</h3>
          <p class="muted">{{ t('settings.languageHelp') }}</p>
          <p v-if="languageError" class="inline-notice" data-testid="settings-language-error">{{ languageError }}</p>
          <div class="locale-list" role="list" :aria-label="t('settings.languageAria')">
            <button
              v-for="entry in locales"
              :key="entry.code"
              type="button"
              class="locale-option"
              :class="{ active: locale === entry.code }"
              :aria-pressed="locale === entry.code"
              :data-testid="`settings-locale-${entry.code}`"
              @click="emit('locale', entry.code)"
            >
              <span class="locale-name">{{ entry.label }}</span>
              <span v-if="locale === entry.code" class="locale-current">{{ t('settings.languageCurrent') }}</span>
            </button>
          </div>
        </div>
      </template>

      <template v-else-if="tab === 'developer'">
        <DeveloperPane
          v-if="state"
          v-model:tab="devTab"
          :state="state"
          :map="map"
          :selected="selected"
          :can-act="canAct"
          :dev-cell="devCell"
          :content="content"
          @dispatch="emit('dispatch', $event)"
          @report="emit('report')"
          @pick="emit('pick', $event)"
          @notice="emit('notice', $event)"
        />
      </template>
    </div>

    <div class="button-row settings-actions">
      <button data-testid="settings-back" @click="emit('back')">{{ origin === 'pause' ? t('settings.backToPause') : state ? t('settings.close') : t('settings.backToTitle') }}</button>
    </div>
  </section>
</template>