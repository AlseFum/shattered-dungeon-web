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
  HERO_SELECT_INFO,
  HERO_SELECT_ORDER,
  emphasisHtml,
  heroSplashPath,
  normalizeDungeonSeed,
  randomDungeonSeed,
} from './hero-select-content'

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
const selectedInfo = computed(() => (selected.value ? HERO_SELECT_INFO[selected.value] : null))
const startLabel = computed(() => {
  if (!selected.value) return ''
  return landscape.value ? '开始' : HERO_SELECT_INFO[selected.value].name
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
    seedError.value = '请输入十进制、9 位字母种子码或文本种子。'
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
const DAILY_DESC = '每天都会有一局对所有玩家都一样的新游戏可供游玩！“每日挑战”会为所有玩家生成相同的地牢(前提是他们所玩的游戏版本也相同)。\n\n你可以不受时限地完成每日挑战，但同时只能进行一局每日挑战。_每日挑战无法获得徽章，而享有独立的排行榜页面。_\n\n你想以当前选择的英雄与挑战开启今天的每日挑战吗？'
const DAILY_REPEAT = '你已经游玩过了今天的每日挑战。你当然可以反复游玩它，但仅有练习的意义，只有第一次游玩的数据能参与排位。\n\n当你再次完成今天的每日挑战之后，你依旧可以在排位界面查看其数据，只是该数据会很快被删除。\n\n你想要使用当前选中的英雄与挑战重玩今天的每日挑战吗？'
const DAILY_NOWIN = '每天都有一场新游戏，对每个人都是一样的！“每日挑战”会为每个玩家生成相同的地牢(前提是他们在游玩相同的游戏版本)。\n\n_你必须先正常通关至少一次，才能游玩每日挑战。_'
function openDaily(): void {
  if (!props.victoryUnlocked && !developer.value) {
    showMessage('每日挑战', DAILY_NOWIN)
    return
  }
  const launch = dailyState.value
  if (launch.kind === 'unavailable') {
    showMessage('每日挑战', `你似乎在未来开始了一场每日挑战！这种情况通常在你改变了时区的情况下发生，亦有可能是因为你篡改了系统时间。\n\n_你的下一场每日挑战将在${launch.days}天后可用。_`)
    return
  }
  if (props.hasDailySave) {
    showMessage('每日挑战', '你已有一场每日挑战在进行中。在开启下一场每日挑战之前，你必须先完成它。')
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
  if (diff <= 0) return '每日挑战'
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
          <h1 class="hero-title" data-testid="hero-title">选择一位英雄</h1>
          <div class="hero-class-grid" data-testid="hero-class-grid">
            <button
              v-for="cls in HERO_SELECT_ORDER"
              :key="cls"
              type="button"
              class="hero-class"
              :class="{ selected: selected === cls }"
              :data-testid="`hero-class-${cls}`"
              :aria-label="HERO_SELECT_INFO[cls].name"
              :aria-pressed="selected === cls"
              @click="choose(cls)"
            >
              <HeroAvatar :hero-class="cls" :scale="2" />
            </button>
          </div>
          <div v-if="selectedInfo" class="hero-name-row">
            <span class="hero-name" data-testid="hero-name">{{ selectedInfo.name }}</span>
            <button type="button" class="hero-icon-button" data-testid="hero-info" aria-label="英雄信息" @click="dialog = { kind: 'info', cls: selected! }">
              <span class="hero-icon" :style="iconStyle('info', 1.5)" aria-hidden="true"></span>
            </button>
          </div>
          <p v-if="selectedInfo" class="hero-desc" data-testid="hero-desc" v-html="emphasisHtml(selectedInfo.shortDesc)"></p>
          <div v-if="selected" class="hero-start-row">
            <button type="button" class="hero-fade-button" data-testid="hero-fade" aria-label="隐藏菜单" @click="chevronFade">
              <span class="hero-icon" :style="iconStyle('chevron', 1.5)" aria-hidden="true"></span>
            </button>
            <button type="button" class="hero-start" data-testid="hero-start" @click="start">
              <span class="hero-icon" :style="iconStyle('enter', 1.5)" aria-hidden="true"></span>
              <span>{{ startLabel }}</span>
            </button>
            <button type="button" class="hero-icon-button" data-testid="hero-options" aria-label="游戏选项" :class="{ active: optionsOpen, 'custom-options': customSeed || developer }" @click="openOptions">
              <span class="hero-icon" :style="iconStyle('prefs', 1.5)" aria-hidden="true"></span>
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="hero-portrait-stack">
          <h1 v-if="!selected" class="hero-title portrait-title" data-testid="hero-title">选择一位英雄</h1>
          <div v-if="selected" class="hero-start-row portrait-start-row">
            <button type="button" class="hero-icon-button" data-testid="hero-options" aria-label="游戏选项" :class="{ active: optionsOpen, 'custom-options': customSeed || developer }" @click="openOptions">
              <span class="hero-icon" :style="iconStyle('prefs', 1.5)" aria-hidden="true"></span>
            </button>
            <button type="button" class="hero-start" data-testid="hero-start" @click="start">
              <span class="hero-icon" :style="iconStyle('enter', 1.5)" aria-hidden="true"></span>
              <span>{{ startLabel }}</span>
            </button>
            <button type="button" class="hero-icon-button" data-testid="hero-info" aria-label="英雄信息" @click="dialog = { kind: 'info', cls: selected! }">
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
              :aria-label="HERO_SELECT_INFO[cls].name"
              :aria-pressed="selected === cls"
              @click="choose(cls)"
            >
              <HeroAvatar :hero-class="cls" :scale="2" />
            </button>
          </div>
        </div>
      </template>

      <button type="button" class="hero-exit" data-testid="hero-back" aria-label="返回标题" @click="emit('back')">
        <span class="hero-icon" :style="iconStyle('exit', 1.5)" aria-hidden="true"></span>
      </button>
    </div>

    <div v-if="optionsOpen" class="hero-options-pane" data-testid="hero-options-pane">
      <button type="button" class="hero-option-row" data-testid="hero-option-seed" @click="openSeedDialog">
        <span class="hero-icon" :style="iconStyle('seed', 1.2)" aria-hidden="true"></span>
        <span>自定义种子</span>
        <small v-if="customSeed">已设置</small>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-option-daily" @click="openDaily">
        <span class="hero-icon" :style="iconStyle('calendar', 1.2)" aria-hidden="true"></span>
        <span>每日挑战</span>
        <small>{{ dailyLabel }}</small>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-option-challenges" @click="openChallenges">
        <span class="hero-icon" :style="iconStyle('challenge', 1.2)" aria-hidden="true"></span>
        <span>挑战</span>
        <small>{{ challengeCount > 0 ? `${challengeCount} 项` : '未启用' }}</small>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-option-random" @click="openRandomize">
        <span class="hero-icon" :style="iconStyle('shuffle', 1.2)" aria-hidden="true"></span>
        <span>随机</span>
      </button>
      <span class="hero-option-separator"></span>
      <button type="button" class="hero-option-row" data-testid="hero-test-scenarios" title="人工测试用固定地图" @click="emit('scenarios')">
        <span class="hero-icon" :style="iconStyle('scroll', 1.2)" aria-hidden="true"></span>
        <span>测试场景</span>
        <small>固定地图</small>
      </button>
      <span class="hero-option-separator"></span>
      <label class="hero-option-row hero-dev-row">
        <input v-model="developer" type="checkbox" data-testid="hero-developer" />
        <span>开发测试局（Web 调试）</span>
      </label>
    </div>

    <button v-if="faded" type="button" class="hero-fade-reset" data-testid="hero-fade-reset" aria-label="显示菜单" @click="noteActivity"></button>

    <div v-if="dialog" class="hero-dialog-layer" data-testid="hero-dialog" @click.self="dialog = null">
      <div class="hero-dialog-card" :class="{ 'hero-dialog-card-info': dialog.kind === 'info' }" role="dialog" aria-modal="true">
        <template v-if="dialog.kind === 'seed'">
          <h2>自定义种子</h2>
          <p>游戏通过种子生成地牢；相同版本下相同种子会生成相同地牢。请输入十进制 64 位整数、9 位字母种子码或任意文本。</p>
          <input v-model="seedDraft" data-testid="seed-input" class="hero-seed-input" placeholder="例如 7、AAA-AAA-AAB 或文本种子" autocomplete="off" />
          <p v-if="seedError" class="hero-dialog-error" role="alert">{{ seedError }}</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-seed-set" @click="applySeed">设置</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-seed-clear" @click="clearSeed">清除</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-seed-cancel" @click="dialog = null">取消</button>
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
            <button type="button" class="hero-dialog-button" data-testid="hero-message-close" @click="dialog = null">关闭</button>
          </div>
        </template>

        <template v-else-if="dialog.kind === 'challenges'">
          <h2>挑战</h2>
          <p class="hero-dialog-muted">挑战会写入存档与排行榜；同一开局内的所有楼层使用同一个挑战掩码。灰显项属于后续阶段，暂不可选。</p>
          <label v-for="row in CHALLENGE_SELECT_ROWS" :key="row.nameId" class="hero-check" :class="{ 'hero-check-disabled': !row.implemented }">
            <input
              type="checkbox"
              :data-testid="`hero-challenge-${row.nameId}`"
              :disabled="!row.implemented"
              :checked="(challengeDraft & row.bit) !== 0"
              @change="toggleDraftChallenge(row.nameId, ($event.target as HTMLInputElement).checked)"
            />
            {{ row.name }}
            <small v-if="!row.implemented">后续阶段</small>
          </label>
          <p v-if="challengeDraft === 0" class="hero-dialog-muted">当前未启用任何挑战。</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-challenges-confirm" @click="applyChallenges">确定</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-challenges-clear" @click="clearChallenges">清除</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-challenges-cancel" @click="dialog = null">取消</button>
          </div>
        </template>

        <template v-else-if="dialog.kind === 'daily'">
          <h2>每日挑战</h2>
          <p class="hero-dialog-muted daily-copy">{{ dialog.replay ? DAILY_REPEAT : DAILY_DESC }}</p>
          <p class="hero-dialog-muted">{{ dailyDateText(dialog.date) }}（UTC）</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-daily-confirm" @click="confirmDaily(dialog.date, dialog.replay)">出发！</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-daily-cancel" @click="dialog = null">算了</button>
          </div>
        </template>

        <template v-else>
          <h2>随机</h2>
          <label class="hero-check"><input v-model="randomizeHero" type="checkbox" /> 随机英雄</label>
          <label class="hero-check"><input type="checkbox" disabled /> 随机挑战（后续阶段）</label>
          <p class="hero-dialog-muted">随机化目前只影响英雄；挑战请在“挑战”窗口中手动选择。</p>
          <div class="hero-dialog-actions">
            <button type="button" class="hero-dialog-button" data-testid="hero-random-confirm" @click="confirmRandomize">确定</button>
            <button type="button" class="hero-dialog-button" data-testid="hero-random-cancel" @click="dialog = null">取消</button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
