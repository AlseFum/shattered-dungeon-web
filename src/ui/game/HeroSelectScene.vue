<script setup lang="ts">
import type { IconFrame } from './presentation'
/*
 * HeroSelectScene — layout/interaction port of scenes/HeroSelectScene.java.
 *
 * Landscape: class splash fills the screen, left third holds the title, the
 * 3x2 class grid, selected hero name + short description, then the start button
 * with the fade chevron and options button. Portrait: dark background, class
 * row along the bottom, start/info/options above it, and the title only before
 * a class is chosen. Exit returns to TitleScene.
 *
 * The class button opens the ported four-tab WndHeroInfo; the subclass and
 * armor tabs follow the upstream BOSS_SLAIN_2/4 badge gates (developer mode
 * bypasses them). The daily flow mirrors HeroSelectScene: victory gate,
 * future-clock gate, one active daily, new/replay dialog, and the UTC
 * countdown. The challenge window is a minimal WndChallenges port: only the
 * four challenge rules wired into the engine can be selected.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import HeroAvatar from './HeroAvatar.vue'
import HeroInfoWindow from './HeroInfoWindow.vue'
import type { HeroClass } from '../../game/contracts'
import { activeChallenges, toggleChallenge, type ChallengeNameId } from '../../game/challenges'
import { dailyDateText, dailyLaunch, dailySeed } from '../../game/daily'
import {
  CHALLENGE_SELECT_ROWS,
  challengeSelectName,
  heroSelectInfo,
  HERO_SELECT_ORDER,
  emphasisHtml,
  heroSplashPath,
  normalizeDungeonSeed,
  randomDungeonSeed,
} from './hero-select-content'
import { t } from './i18n'

const props = defineProps<{
  initialSeed: string
  initialDeveloper: boolean
  initialClass?: HeroClass | null
  /** `SPDSettings.lastDaily()`: UTC midnight of the latest daily start, 0 when never. */
  lastDaily: number
  /** `Badges.isUnlocked(VICTORY)`; developer mode bypasses the gate. */
  victoryUnlocked: boolean
  /** `GamesInProgress.checkAll()` contains a `daily` game. */
  hasDailySave: boolean
  /** `Badges.BOSS_SLAIN_2`: unlocks the WndHeroInfo subclass tab. */
  subclassUnlocked?: boolean
  /** `Badges.BOSS_SLAIN_4`: unlocks the WndHeroInfo armor-ability tab. */
  armorUnlocked?: boolean
  motion: boolean
}>()
const emit = defineEmits<{
  start: [payload: { heroClass: HeroClass; seed: string; developer: boolean; customSeed: boolean; challengesMask: number; randomizedClass: boolean; daily: boolean; dailyReplay: boolean; dailyDate: number | null }]
  back: []
  scenarios: []
}>()

type Dialog =
  | { kind: 'seed' }
  | { kind: 'info'; cls: HeroClass }
  | { kind: 'message'; title: string; body: string }
  | { kind: 'challenges' }
  | { kind: 'randomize' }
  | { kind: 'daily'; date: number; replay: boolean }

const selected = ref<HeroClass | null>(props.initialClass ?? null)
const customSeed = ref(props.initialSeed ?? '')
const developer = ref(props.initialDeveloper)
const optionsOpen = ref(false)
const dialog = ref<Dialog | null>(null)
const seedDraft = ref('')
const seedError = ref('')
const randomizeHero = ref(true)
const randomizedStart = ref(false)
/** `SPDSettings.challenges()`: persists while the hero-select scene stays mounted. */
const challengesMask = ref(0)
const challengeDraft = ref(0)
/** `SPDSettings.lastDaily()` countdown target, refreshed while the scene is open. */
const now = ref(Date.now())
const dailyState = computed(() => dailyLaunch(props.lastDaily, now.value))
const fading = ref(false)
const faded = ref(false)
const fastFade = ref(false)
const viewport = ref({ w: typeof window === 'undefined' ? 1280 : window.innerWidth, h: typeof window === 'undefined' ? 800 : window.innerHeight })

const landscape = computed(() => viewport.value.w > viewport.value.h)
const selectedInfo = computed(() => (selected.value ? heroSelectInfo(selected.value) : null))
const startLabel = computed(() => {
  if (!selected.value) return ''
  return landscape.value ? t('heroSelect.start') : heroSelectInfo(selected.value).name
})
const splashStyle = computed(() => selected.value
  ? { backgroundImage: `url(${import.meta.env.BASE_URL}${heroSplashPath(selected.value)})` }
  : {})
/** `Challenges.activeChallenges()` for the header/option row. */
const challengeCount = computed(() => activeChallenges(challengesMask.value))
/** Upstream gates the subclass/armor tabs on BOSS_SLAIN_2/4 or debug. */
const subclassUnlocked = computed(() => props.subclassUnlocked === true)
const armorUnlocked = computed(() => props.armorUnlocked === true)

const ICONS: Record<string, IconFrame> = {
  enter: { x: 0, y: 0, w: 16, h: 16 },
  info: { x: 16, y: 32, w: 14, h: 14 },
  prefs: { x: 102, y: 0, w: 14, h: 14 },
  chevron: { x: 240, y: 16, w: 13, h: 10 },
  exit: { x: 0, y: 16, w: 15, h: 11 },
  seed: { x: 176, y: 16, w: 15, h: 10 },
  calendar: { x: 224, y: 16, w: 15, h: 12 },
  challenge: { x: 144, y: 16, w: 15, h: 12 },
  scroll: { x: 160, y: 16, w: 15, h: 14 },
  shuffle: { x: 240, y: 32, w: 15, h: 12 },
}

function iconStyle(name: string, scale: number) {
  const icon = ICONS[name]!
  return {
    width: `${icon.w * scale}px`,
    height: `${icon.h * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `${-icon.x * scale}px ${-icon.y * scale}px`,
  }
}

function measure(): void {
  viewport.value = { w: window.innerWidth, h: window.innerHeight }
}

let fadeTimer: ReturnType<typeof setTimeout> | undefined
let fadeDone: ReturnType<typeof setTimeout> | undefined
function clearFadeTimers(): void {
  clearTimeout(fadeTimer)
  clearTimeout(fadeDone)
}
function resetFade(): void {
  clearFadeTimers()
  fading.value = false
  faded.value = false
  fastFade.value = false
  if (optionsOpen.value || dialog.value) return
  // Portrait UI stays fully opaque for four seconds, then fades out over four.
  if (!landscape.value && !props.motion) return
  if (!landscape.value) {
    fadeTimer = setTimeout(() => {
      fastFade.value = false
      fading.value = true
      fadeDone = setTimeout(() => { faded.value = true }, 4000)
    }, 4000)
  }
}
function noteActivity(): void {
  if (fading.value || faded.value) {
    fading.value = false
    faded.value = false
    fastFade.value = false
  }
  resetFade()
}
function chevronFade(): void {
  clearFadeTimers()
  fastFade.value = true
  fading.value = true
  fadeDone = setTimeout(() => { faded.value = true }, 500)
}

function choose(cls: HeroClass): void {
  noteActivity()
  if (selected.value === cls) {
    dialog.value = { kind: 'info', cls }
    optionsOpen.value = false
    return
  }
  selected.value = cls
  randomizedStart.value = false
  optionsOpen.value = false
  dialog.value = null
  resetFade()
}

function openOptions(): void {
  noteActivity()
  optionsOpen.value = !optionsOpen.value
}

function openSeedDialog(): void {
  seedDraft.value = customSeed.value
  seedError.value = ''
  dialog.value = { kind: 'seed' }
  optionsOpen.value = false
}
function applySeed(): void {
  const normalized = normalizeDungeonSeed(seedDraft.value)
  if (normalized === null) {
    seedError.value = t('heroSelect.seedError')
    return
  }
  customSeed.value = normalized
  seedError.value = ''
  dialog.value = null
  resetFade()
}
function clearSeed(): void {
  customSeed.value = ''
  seedError.value = ''
  dialog.value = null
  resetFade()
}

function showMessage(title: string, body: string): void {
  dialog.value = { kind: 'message', title, body }
  optionsOpen.value = false
}
const DAILY_DESC = () => t('heroSelect.dailyDesc')
const DAILY_REPEAT = () => t('heroSelect.dailyRepeat')

function openDaily(): void {
  if (!props.victoryUnlocked && !developer.value) {
    showMessage(t('heroSelect.dailyChallenge'), t('heroSelect.dailyNoWin'))
    return
  }
  const launch = dailyState.value
  if (launch.kind === 'unavailable') {
    showMessage(t('heroSelect.dailyChallenge'), t('heroSelect.dailyUnavailable',{days:launch.days}))
    return
  }
  if (props.hasDailySave) {
    showMessage(t('heroSelect.dailyChallenge'), t('heroSelect.dailyInProgress'))
    return
  }
  dialog.value = { kind: 'daily', date: launch.date, replay: launch.kind === 'replay' }
  optionsOpen.value = false
}
function confirmDaily(date: number, replay: boolean): void {
  if (!selected.value) return
  dialog.value = null
  const seed = dailySeed(date)
  emit('start', {
    heroClass: selected.value,
    seed,
    developer: developer.value,
    customSeed: false,
    challengesMask: challengesMask.value,
    randomizedClass: false,
    daily: true,
    dailyReplay: replay,
    dailyDate: date,
  })
}
/** `StyledButton.update` countdown, UTC `HH:mm:ss` capped at `30:00:00+`. */
const dailyLabel = computed(() => {
  const diff = props.lastDaily + 86_400_000 - now.value
  if (diff <= 0) return t('heroSelect.dailyChallenge')
  if (diff > 30 * 3_600_000) return '30:00:00+'
  const value = new Date(diff)
  return `${value.getUTCHours().toString().padStart(2, '0')}:${value.getUTCMinutes().toString().padStart(2, '0')}:${value.getUTCSeconds().toString().padStart(2, '0')}`
})
function openChallenges(): void {
  challengeDraft.value = challengesMask.value
  dialog.value = { kind: 'challenges' }
  optionsOpen.value = false
}
function toggleDraftChallenge(nameId: ChallengeNameId, enabled: boolean): void {
  challengeDraft.value = toggleChallenge(challengeDraft.value, nameId, enabled)
}
function applyChallenges(): void {
  challengesMask.value = challengeDraft.value
  dialog.value = null
  resetFade()
}
function clearChallenges(): void {
  challengeDraft.value = 0
  challengesMask.value = 0
  dialog.value = null
  resetFade()
}
function openRandomize(): void {
  randomizeHero.value = true
  dialog.value = { kind: 'randomize' }
  optionsOpen.value = false
}
function confirmRandomize(): void {
  if (randomizeHero.value) {
    const pool = HERO_SELECT_ORDER
    const next = pool[Math.floor(Math.random() * pool.length)]!
    selected.value = next
    randomizedStart.value = true
  }
  dialog.value = null
  resetFade()
}

function start(): void {
  if (!selected.value) return
  const seed = customSeed.value || randomDungeonSeed()
  emit('start', { heroClass: selected.value, seed, developer: developer.value, customSeed: customSeed.value !== '', challengesMask: challengesMask.value, randomizedClass: randomizedStart.value, daily: false, dailyReplay: false, dailyDate: null })
}

watch(() => props.initialClass, cls => { if (cls) selected.value = cls })
watch([optionsOpen, dialog], ([open, activeDialog]) => {
  if (open || activeDialog) {
    clearFadeTimers()
    fading.value = false
    faded.value = false
  } else {
    resetFade()
  }
})
let dailyClock: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  dailyClock = setInterval(() => { now.value = Date.now() }, 1_000)
  resetFade()
})
onBeforeUnmount(() => {
  clearFadeTimers()
  if (dailyClock !== undefined) clearInterval(dailyClock)
  window.removeEventListener('resize', measure)
})
</script>

<template>
  <section
    comp-name="HeroSelectScene"
    class="hero-select"
    data-testid="hero-select"
    :data-landscape="landscape"
    :data-selected="selected ?? ''"
    @pointerdown="noteActivity"
  >
    <div class="hero-splash" :class="{ visible: !!selected }" :style="splashStyle" aria-hidden="true"></div>
    <div class="hero-splash-left" :class="{ visible: !!selected && landscape }" aria-hidden="true"></div>
    <div class="hero-splash-right" :class="{ visible: !!selected && landscape }" aria-hidden="true"></div>

    <div class="hero-ui" :class="{ fading, faded, 'fast-fade': fastFade }" data-testid="hero-ui">
      <template v-if="landscape">
        <div class="hero-left-panel">
          <h1 class="hero-title" data-testid="hero-title">{{ t('heroSelect.selectHero') }}</h1>
          <div class="hero-class-grid" data-testid="hero-class-grid">
            <button
              v-for="cls in HERO_SELECT_ORDER"
              :key="cls"
              type="button"
              class="hero-class"
              :class="{ selected: selected === cls }"
              :data-testid="`hero-class-${cls}`"
              :aria-label="heroSelectInfo(cls).name"
              :aria-pressed="selected === cls"
              @click="choose(cls)"
            >
              <HeroAvatar :hero-class="cls" :scale="2" />
            </button>
          </div>
          <div v-if="selectedInfo" class="hero-name-row">
            <span class="hero-name" data-testid="hero-name">{{ selectedInfo.name }}</span>
            <button type="button" class="hero-icon-button" data-testid="hero-info" :aria-label="t('heroSelect.heroInfo')" @click="dialog = { kind: 'info', cls: selected! }">
              <span class="hero-icon" :style="iconStyle('info', 1.5)" aria-hidden="true"></span>
            </button>
          </div>
          <p v-if="selectedInfo" class="hero-desc" data-testid="hero-desc" v-html="emphasisHtml(selectedInfo.shortDesc)"></p>
          <div v-if="selected" class="hero-start-row">
            <button type="button" class="hero-fade-button" data-testid="hero-fade" :aria-label="t('heroSelect.hideMenu')" @click="chevronFade">
              <span class="hero-icon" :style="iconStyle('chevron', 1.5)" aria-hidden="true"></span>
            </button>
            <button type="button" class="hero-start" data-testid="hero-start" @click="start">
              <span class="hero-icon" :style="iconStyle('enter', 1.5)" aria-hidden="true"></span>
              <span>{{ startLabel }}</span>
            </button>
            <button type="button" class="hero-icon-button" data-testid="hero-options" :aria-label="t('heroSelect.gameOptions')" :class="{ active: optionsOpen, 'custom-options': customSeed || developer }" @click="openOptions">
              <span class="hero-icon" :style="iconStyle('prefs', 1.5)" aria-hidden="true"></span>
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="hero-portrait-stack">
          <h1 v-if="!selected" class="hero-title portrait-title" data-testid="hero-title">{{ t('heroSelect.selectHero') }}</h1>
          <div v-if="selected" class="hero-start-row portrait-start-row">
            <button type="button" class="hero-icon-button" data-testid="hero-options" :aria-label="t('heroSelect.gameOptions')" :class="{ active: optionsOpen, 'custom-options': customSeed || developer }" @click="openOptions">
              <span class="hero-icon" :style="iconStyle('prefs', 1.5)" aria-hidden="true"></span>
            </button>
            <button type="button" class="hero-start" data-testid="hero-start" @click="start">
              <span class="hero-icon" :style="iconStyle('enter', 1.5)" aria-hidden="true"></span>
              <span>{{ startLabel }}</span>
            </button>
            <button type="button" class="hero-icon-button" data-testid="hero-info" :aria-label="t('heroSelect.heroInfo')" @click="dialog = { kind: 'info', cls: selected! }">
              <span class="hero-icon" :style="iconStyle('info', 1.5)" aria-hidden="true"></span>
            </button>
          </div>
          <div class="hero-class-row" data-testid="hero-class-grid">
            <button
              v-for="cls in HERO_SELECT_ORDER"
              :key="cls"
              type="button"
              class="hero-class"
              :class="{ selected: selected === cls }"
              :data-testid="`hero-class-${cls}`"
              :aria-label="heroSelectInfo(cls).name"
              :aria-pressed="selected === cls"
              @click="choose(cls)"
            >
              <HeroAvatar :hero-class="cls" :scale="2" />
            </button>
          </div>
        </div>
      </template>

      <button type="button" class="hero-exit" data-testid="hero-back" :aria-label="t('common.backToTitle')" @click="emit('back')">
        <span class="hero-icon" :style="iconStyle('exit', 1.5)" aria-hidden="true"></span>
      </button>
    </div>

    <div v-if="optionsOpen" class="hero-options-pane" data-testid="hero-options-pane">
      <button type="button" class="hero-option-row" data-testid="hero-option-seed" @click="openSeedDialog">
        <span class="hero-icon" :style="iconStyle('seed', 1.2)" aria-hidden="true"></span>
        <span>{{ t('heroSelect.customSeed') }}</span>
        <small v-if="customSeed">{{ t('heroSelect.seedSet') }}</small>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-option-daily" @click="openDaily">
        <span class="hero-icon" :style="iconStyle('calendar', 1.2)" aria-hidden="true"></span>
        <span>{{ t('heroSelect.dailyChallenge') }}</span>
        <small>{{ dailyLabel }}</small>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-option-challenges" @click="openChallenges">
        <span class="hero-icon" :style="iconStyle('challenge', 1.2)" aria-hidden="true"></span>
        <span>{{ t('heroSelect.challenge') }}</span>
        <small>{{ challengeCount > 0 ? t('heroSelect.enabledCount',{count:challengeCount}) : t('heroSelect.disabled') }}</small>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-option-random" @click="openRandomize">
        <span class="hero-icon" :style="iconStyle('shuffle', 1.2)" aria-hidden="true"></span>
        <span>{{ t('heroSelect.random') }}</span>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-test-scenarios" :title="t('heroSelect.fixedMap')" @click="emit('scenarios')">
        <span class="hero-icon" :style="iconStyle('scroll', 1.2)" aria-hidden="true"></span>
        <span>{{ t('heroSelect.testScenarios') }}</span>
        <small>{{ t('heroSelect.fixedMap') }}</small>
      </button>
      <span class="hero-option-separator"></span>
      <label class="hero-option-row hero-dev-row">
        <input v-model="developer" type="checkbox" data-testid="hero-developer" />
        <span>{{ t('heroSelect.developerRun') }}</span>
      </label>
    </div>

    <button v-if="faded" type="button" class="hero-fade-reset" data-testid="hero-fade-reset" :aria-label="t('heroSelect.showMenu')" @click="noteActivity"></button>

    <div v-if="dialog" class="hero-dialog-layer" data-testid="hero-dialog" @click.self="dialog = null">
      <div class="hero-dialog-card" :class="{ 'hero-dialog-card-info': dialog.kind === 'info' }" role="dialog" aria-modal="true">
        <template v-if="dialog.kind === 'seed'">
          <h2>{{ t('heroSelect.seedTitle') }}</h2>
          <p>{{ t('heroSelect.seedBody') }}</p>
          <input v-model="seedDraft" data-testid="seed-input" class="hero-seed-input" :placeholder="t('heroSelect.seedPlaceholder')" autocomplete="off" />
          <p v-if="seedError" class="hero-dialog-error" role="alert">{{ seedError }}</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-seed-set" @click="applySeed">{{ t('heroSelect.set') }}</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-seed-clear" @click="clearSeed">{{ t('common.clear') }}</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-seed-cancel" @click="dialog = null">{{ t('common.cancel') }}</button>
          </div>
        </template>

        <template v-else-if="dialog.kind === 'info'">
          <HeroInfoWindow
            :hero-class="dialog.cls"
            :subclass-unlocked="subclassUnlocked || developer"
            :armor-unlocked="armorUnlocked || developer"
            @close="dialog = null"
          />
        </template>

        <template v-else-if="dialog.kind === 'message'">
          <h2>{{ dialog.title }}</h2>
          <p>{{ dialog.body }}</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-message-close" @click="dialog = null">{{ t('common.close') }}</button>
          </div>
        </template>

        <template v-else-if="dialog.kind === 'challenges'">
          <h2>{{ t('heroSelect.challengesTitle') }}</h2>
          <p class="hero-dialog-muted">{{ t('heroSelect.challengesBody') }}</p>
          <label v-for="row in CHALLENGE_SELECT_ROWS" :key="row.nameId" class="hero-check" :class="{ 'hero-check-disabled': !row.implemented }">
            <input
              type="checkbox"
              :data-testid="`hero-challenge-${row.nameId}`"
              :disabled="!row.implemented"
              :checked="(challengeDraft & row.bit) !== 0"
              @change="toggleDraftChallenge(row.nameId, ($event.target as HTMLInputElement).checked)"
            />
            {{ challengeSelectName(row.nameId) }}
            <small v-if="!row.implemented">{{ t('heroSelect.unimplemented') }}</small>
          </label>
          <p v-if="challengeDraft === 0" class="hero-dialog-muted">{{ t('heroSelect.noneEnabled') }}</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-challenges-confirm" @click="applyChallenges">{{ t('common.confirm') }}</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-challenges-clear" @click="clearChallenges">{{ t('common.clear') }}</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-challenges-cancel" @click="dialog = null">{{ t('common.cancel') }}</button>
          </div>
        </template>

        <template v-else-if="dialog.kind === 'daily'">
          <h2>{{ t('heroSelect.dailyChallenge') }}</h2>
          <p class="hero-dialog-muted daily-copy">{{ dialog.replay ? DAILY_REPEAT() : DAILY_DESC() }}</p>
          <p class="hero-dialog-muted">{{ dailyDateText(dialog.date) }}（UTC）</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-daily-confirm" @click="confirmDaily(dialog.date, dialog.replay)">{{ t('heroSelect.dailyGo') }}</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-daily-cancel" @click="dialog = null">{{ t('heroSelect.dailyCancel') }}</button>
          </div>
        </template>

        <template v-else>
          <h2>{{ t('heroSelect.randomTitle') }}</h2>
          <label class="hero-check"><input v-model="randomizeHero" type="checkbox" /> {{ t('heroSelect.randomHero') }}</label>
          <label class="hero-check"><input type="checkbox" disabled /> {{ t('heroSelect.randomChallenges') }}</label>
          <p class="hero-dialog-muted">{{ t('heroSelect.randomNote') }}</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-random-confirm" @click="confirmRandomize">{{ t('common.confirm') }}</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-random-cancel" @click="dialog = null">{{ t('common.cancel') }}</button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
