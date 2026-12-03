<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch, onBeforeUnmount, onMounted } from 'vue'
import { provideItemAppearances } from './ui/game/item-appearance-context'
import { createBrowserAudioAdapter, hashMusicSeed, isMusicBossType, selectMusic, type MusicBossView, type MusicSceneView } from './adapters/browser-audio'
import { createPlaytestGame as createGame, createTestScenario, restorePlaytestGame as restoreGame } from './game/bootstrap'
import { browserBonesStorage, loadBones, persistBonesLeave } from './adapters/bones-store'
import { ARMOR_CHARGE_MAX, armorAbilityCost } from './game/class-armor'
import { berserkerRageMax } from './game/subclass'
import { monkEnergyCapOf } from './game/monk-energy'
import { itemAllowsBaseActions } from './game/item-actions'
import { challengeMaskFromSystems } from './game/challenges'
import { CONTENT_DEFINITIONS, HERO_CLASS_NAMES, ITEM_DEFINITIONS_BY_ID, type ItemDefinition } from './game/content'
import type { ContentDefinition, ContentId, Depth, EquipmentSlot, GameEngine, GameEngineModule, HeroClass, ItemState, WorldState } from './game/contracts'
import DungeonStage from './ui/game/DungeonStage.vue'
import CellInspector from './ui/game/CellInspector.vue'
import ShopTradeWindow from './ui/game/ShopTradeWindow.vue'
import JournalScene from './ui/game/JournalScene.vue'
import RankingsScene from './ui/game/RankingsScene.vue'
import JournalTabs from './ui/game/JournalTabs.vue'
import JournalTabBar from './ui/game/JournalTabBar.vue'
import { IN_GAME_JOURNAL_TABS, type CatalogTab, type JournalTab } from './ui/game/journal-content'
import { journalPageRefForStoryId } from './game/journal-pages'
import { JOURNAL_DOCUMENT_REGISTRY } from './game/journal-state'
import TitleScene from './ui/game/TitleScene.vue'
import HeroSelectScene from './ui/game/HeroSelectScene.vue'
import HeroInfoWindow from './ui/game/HeroInfoWindow.vue'
import StartScene from './ui/game/StartScene.vue'
import ScenarioSelect from './ui/game/ScenarioSelect.vue'
import TalentsPane from './ui/game/TalentsPane.vue'
import TalentIcon from './ui/game/TalentIcon.vue'
import { CLASS_TALENT_TIERS, TALENT_DEFINITIONS } from './game/talent-data'
import { ABOUT_NOTICE, APP_VERSION, CHANGES_NOTICE, NEWS_NOTICE, SUPPORT_NOTICE, type TitleNotice } from './ui/game/title-content'
import { randomDungeonSeed } from './ui/game/hero-select-content'
import { TEST_SCENARIOS, type TestScenarioId } from './game/test-scenarios'
import ItemIcon from './ui/game/ItemIcon.vue'
import HeroAvatar from './ui/game/HeroAvatar.vue'
import GameIcon from './ui/game/GameIcon.vue'
import BuffIcon from './ui/game/BuffIcon.vue'
import ComboMovePanel from './ui/game/ComboMovePanel.vue'
import InspectWindow from './ui/game/InspectWindow.vue'
import PauseMenuWindow from './ui/game/PauseMenuWindow.vue'
import ChallengesWindow from './ui/game/ChallengesWindow.vue'
import TitledMessageWindow from './ui/game/TitledMessageWindow.vue'
import StoryWindow from './ui/game/StoryWindow.vue'
import BuffInfoWindow from './ui/game/BuffInfoWindow.vue'
import SubclassInfoWindow from './ui/game/SubclassInfoWindow.vue'
import MonkAbilitiesWindow from './ui/game/MonkAbilitiesWindow.vue'
import { monkAbilityRows, type MonkAbilityId } from './ui/game/monk-abilities'
import QuickBagWindow from './ui/game/QuickBagWindow.vue'
import VictoryCongratsWindow from './ui/game/VictoryCongratsWindow.vue'
import WindowIcon from './ui/game/WindowIcon.vue'
import { projectActorBuffViews, projectBuffViews } from './ui/game/buff-presentation'
import { buffDescription } from './ui/game/buff-description'
import { bagTabsFor, preferredBagForRequest, resolveBagTab, type BagTabView } from './ui/game/bag-tabs'
import { quickBagItems } from './ui/game/quickbag'
import { markVictoryNagged, runSummary, victoryNagged } from './ui/game/run-summary'
import { subclassDefinition } from './ui/game/subclass-content'
import { introPageForDepth, type StoryPage } from './ui/game/story-content'
import type { WindowIconSpec } from './ui/game/window-icons'
import {
 COMBO_BAD_TARGET_MESSAGE, COMBO_WINDOW_TITLE, comboMoveFromTargetingKind, comboMoveIntent,
 comboTargetingKind, projectComboPanel, type ComboMoveId, type ComboTargetingKind,
} from './ui/game/combo-presentation'
import { clericBasicSpellViews, clericTier3SpellViews, clericAscendedSpellViews, holyTomeChargeView, type ClericBasicSpellId, type ClericTier3SpellId, type ClericAscendedSpellId } from './ui/game/cleric-spell-presentation'
import { GameSession, type Intent } from './ui/game/session'
import { actionName, confirmationLeadText, differences, itemAffixDescriptionKey, itemName, itemPresentation, logText } from './ui/game/presentation'
import { hasMessage, loadZhMessages, messageText } from './ui/game/messages'
import { RESURRECT_REQUEST_PREFIX, RESURRECT_TITLE_KEY } from './game/ankh'
import { ENERGIZE_REQUEST_PREFIX } from './game/engine-constants'
import { artifactActionCommand, artifactActionViews, artifactRequestPrompt, artifactRequestTitle, type ArtifactActionView } from './ui/game/artifact-actions'
import { contentDescriptionHtml } from './ui/game/content-descriptions'
import { QUICKSLOT_SIZE, isQuickslotPlaceholder, nextFreeQuickslot, quickslotItemId, quickslotSlotOf } from './game/quickslot'
import { artifactStatusText, itemStatLines } from './ui/game/item-stats'
import { projectInspect, type InspectView } from './ui/game/inspect-presentation'
import { trapInfo } from './ui/game/trap-info'
import { itemValue, shopBuyPrice } from './game/item-value'
import { stealOffer } from './game/engine-shop'
import { shopkeeperDialogue } from './game/shop-dialogue'
import { ALCHEMY_RECIPES } from './game/alchemy'
import { carriedTrinkets, trinketUpgradeEnergyCostFor, type TrinketId } from './game/trinkets'
import { projectScene, terrainNames } from './renderer/game/scene'
import { experienceForLevel } from './game/combat'
import { BADGE_BY_ID, BADGE_ATLAS_COLUMNS, BADGE_ATLAS_ROWS, BADGE_IMAGE_SIZE, emptyBadgeProfile, isBadgeUnlocked, localBadgeDisplay, unlockBadge, type BadgeProfile, type BadgeRecord } from './game/badges'
import { loadBrowserBadgeProfile, saveBrowserBadgeProfile } from './adapters/badge-profile'
import { earnedCompletionBadges, earnedHighScoreBadges, gamesPlayedBadges, readRunBadges } from './game/badge-triggers'
import { earnedCatalogBadges } from './game/catalog-progress'
import { catalogUseCounts } from './game/catalog-uses'
import RunStatsPanel from './ui/game/RunStatsPanel.vue'
import RunSummaryWindow from './ui/game/RunSummaryWindow.vue'
import { backfillJournalProfile, countEncounter, countItemUses, emptyJournalProfile, loadJournalProfile, markDiscovered, syncJournalReadPages, type JournalProfile } from './adapters/journal-profile'
import { bestiaryEncountersFromEvents } from './ui/game/bestiary-events'
import { journalDiscoveryPages } from './game/journal-pages'
import { clearRankings as clearStoredRankings, loadDailyHistory, loadRankings, recordRunRanking, type DailyHistoryView, type RankingRow } from './adapters/rankings'
import { dailyDateFromSeed, dailyDateText } from './game/daily'
import { MAX_GAME_SLOTS, deleteGameSlot, firstEmptyGameSlot, listGameSlots, loadSlotSort, readGameSlot, saveSlotSort, writeGameSlot, type GameSlotInfo, type SlotSort } from './adapters/game-slots'
import { loadGameSettings, saveGameSettings, volumeGain, type MotionMode, type WebGameSettings } from './adapters/settings-store'
import { gameAudio } from './renderer/game/audio'
import { playUiClick } from './renderer/game/ui-sounds'
const props = defineProps<{ engineModule?: Pick<GameEngineModule, 'createGame' | 'restoreGame'>; content?: readonly ContentDefinition[] }>()
/** Load before creating the audio adapter so a reload starts with the saved mix. */
const initialSettings = loadGameSettings()
// `Rankings.load()` raises the stored `lastDaily` to the newest daily-history
// date; do the same before the hero-select gate reads it.
const initialDailyHistory = loadDailyHistory()
const initialDailyDate = initialDailyHistory.history.reduce((latest, entry) => Math.max(latest, entry.seed), 0)
const lastDaily = ref(Math.max(initialSettings.settings.lastDaily, initialDailyDate))
const settingsNotice = ref<string|null>(initialSettings.error)
const settingsError = ref<string|null>(null)
const soundEnabled = ref(initialSettings.settings.soundEnabled)
const soundVolume = ref(initialSettings.settings.soundVolume)
/** `SPDSettings.music` / `musicVol`: 0..10, volume = (value/10)^2 like upstream. */
const musicEnabled = ref(initialSettings.settings.musicEnabled)
const musicVolume = ref(initialSettings.settings.musicVolume)
const motionMode = ref<MotionMode>(initialSettings.settings.motionMode)
const grid = ref(initialSettings.settings.grid)
/** `Dungeon.daily` / `Dungeon.dailyReplay` for the active run and the daily it belongs to. */
const currentDaily = ref(false)
const currentDailyReplay = ref(false)
const currentDailyDate = ref<number | null>(null)
const rankingDaily = ref<DailyHistoryView>(initialDailyHistory)
/** `RankingsScene` opens `WndDailies` automatically after a daily run. */
const rankingsAutoDailies = ref(false)
const audio = createBrowserAudioAdapter({
  volume: volumeGain(soundVolume.value),
  muted: !soundEnabled.value,
  music: { enabled: musicEnabled.value, volume: volumeGain(musicVolume.value) },
})
// `Sample.INSTANCE` is one global channel: SFX mute/volume cover UI clicks too.
gameAudio.setMuted(!soundEnabled.value)
gameAudio.setVolume(volumeGain(soundVolume.value))
function currentSettings(): WebGameSettings {
  return {
    musicEnabled: musicEnabled.value,
    musicVolume: musicVolume.value,
    soundEnabled: soundEnabled.value,
    soundVolume: soundVolume.value,
    motionMode: motionMode.value,
    grid: grid.value,
    lastDaily: lastDaily.value,
  }
}
function persistSettings(): void {
  const result = saveGameSettings(currentSettings())
  if (result.ok) {
    settingsError.value = null
    settingsNotice.value = null
  } else {
    settingsError.value = result.error
  }
}
// Repair a corrupt record once so the safe fallbacks become the new baseline.
if (initialSettings.repaired) {
  const repaired = saveGameSettings(initialSettings.settings)
  if (!repaired.ok) settingsError.value = repaired.error
}
onBeforeUnmount(()=>audio.destroy())
watch(soundEnabled,value=>{audio.setMuted(!value);gameAudio.setMuted(!value);persistSettings()})
watch(soundVolume,value=>{audio.setVolume(volumeGain(value));gameAudio.setVolume(volumeGain(value));persistSettings()})
watch(musicEnabled,value=>{audio.setMusicEnabled(value);persistSettings()})
watch(musicVolume,value=>{audio.setMusicVolume(volumeGain(value));persistSettings()})
watch([motionMode,grid,lastDaily],persistSettings)
const presentationEpoch = ref(0)
// Load the pinned zh bundles once; logs re-render when the catalog arrives.
const messagesEpoch = ref(0)
void loadZhMessages().then(()=>{messagesEpoch.value++}).catch(error=>console.warn('[messages] load failed',error))
const state = shallowRef<WorldState | null>(null)
/** `Dungeon.challenges` for the attached run; the pre-run mask until a run exists. */
const activeChallengeMask = computed(()=>state.value ? challengeMaskFromSystems(state.value.systems) ?? 0 : challengesMask.value)
// One run-level appearance table for every item icon in this app.
const itemAppearances = provideItemAppearances(() => state.value?.seed, () => state.value?.runId)
const error = ref(''), storageError = ref(''), notice = ref(''), seed = ref(''), developer = ref(false), heroClass = ref<HeroClass>('warrior'), selectedClass = ref<HeroClass | null>(null), customSeedSet = ref(false), challengesMask = ref(0), randomizedStart = ref(false)
const panel = ref<'inventory'|'settings'|'developer'|'log'|'items'|'pause'|'challenges'|'inspect'|'alchemy'|'talk'|'hero'|'journal'|'title-notice'|'combo'|'quickbag'|'buff'|'subclass'|'monk'|'victory'|'hero-info'|null>(null)
const screen = ref<'title'|'hero'|'start'|'journal'|'rankings'>('title')
const rankingRows = ref<RankingRow[]>([])
const journalTab = ref<JournalTab>('badges')
/** `GameScene.flashForDocument`: a newly discovered page makes the journal button blink. */
const journalFlash = ref(false)
let journalFlashTimer: ReturnType<typeof setTimeout> | undefined
const journalAutoTab = ref<JournalTab | null>(null)
const journalCatalogSubtab = ref<CatalogTab | null>(null)
const journalNewestPageId = ref<string | null>(null)
function flashJournal(events: readonly { readonly type: string; readonly data: Record<string, unknown> }[]): void {
  const pageIds = journalDiscoveryPages(events as never)
  if (pageIds.length === 0) return
  let tab: JournalTab = 'catalog'
  let newest: string | null = null
  for (const event of events) {
    if (event.type !== 'item') continue
    const action = event.data.action
    if (action !== 'journal-document' && action !== 'journal-page') continue
    const document = event.data.document
    if (document === 'adventurers_guide') tab = 'guide'
    else if (document === 'alchemy_guide') tab = 'alchemy'
    else tab = 'catalog'
    if (action === 'journal-document' && Array.isArray(event.data.pageIds) && typeof event.data.pageIds[0] === 'string') {
      newest = event.data.pageIds[0]
    } else if (action === 'journal-page' && typeof event.data.pageId === 'string') {
      newest = event.data.pageId
    }
  }
  journalNewestPageId.value = newest
  journalAutoTab.value = tab
  journalCatalogSubtab.value = tab === 'catalog' ? 'lore' : null
  journalFlash.value = true
  if (journalFlashTimer !== undefined) clearTimeout(journalFlashTimer)
  journalFlashTimer = setTimeout(() => { journalFlash.value = false; journalFlashTimer = undefined }, 2400)
}
function openJournalPanel(): void {
  if (journalAutoTab.value) { journalTab.value = journalAutoTab.value; journalAutoTab.value = null }
  journalFlash.value = false
  if (journalFlashTimer !== undefined) { clearTimeout(journalFlashTimer); journalFlashTimer = undefined }
  panel.value = 'journal'
}
const titleNotice = ref<TitleNotice | null>(null)
const selected = ref<number|null>(null), itemId = ref<string|null>(null), targetingItemId = ref<string|null>(null), targetingKind = ref<'zap'|'scry'|'throw'|'shoot'|'drink'|'ratmogrify'|'heroic-leap'|'elemental-blast'|'smoke-bomb'|'spectral-blades'|'feint'|'warp-beacon'|'death-mark'|'challenge'|'guiding-light'|'shield-of-light'|'sunray'|'lay-on-hands'|'holy-lance'|'mnemonic-prayer'|'bless'|'hallowed-ground'|'wall-of-light'|'ally-warp'|'smite'|'flash'|'weapon-ability'|'power-of-many'|'spirit-hawk'|'monk-flurry'|'monk-dash'|'monk-dragon-kick'|'shockwave'|'wild-magic'|'shadow-clone'|'elemental-strike'|'trinity-mind'|'sandals-root'|ComboTargetingKind|null>(null)
const walkTarget = ref<number|null>(null)
const actionMenu = ref(false)
let walkTimer: ReturnType<typeof setTimeout> | undefined
const outcomeDismissed = ref(false)
const modal = ref<HTMLDialogElement>(), root = ref<HTMLElement>(), logEl = ref<HTMLOListElement>()
const stageRef = ref<InstanceType<typeof DungeonStage> | null>(null)
const statusPane = ref<HTMLElement>(), toolbar = ref<HTMLElement>()
const insetTop = ref(0), insetBottom = ref(0)
const cancelConfirm = ref(false), restartConfirm = ref(false)
type TradeState = { kind: 'buy'; cell: number } | { kind: 'sell' } | null
const trade = ref<TradeState>(null)
const devDepth = ref(1), devCell = ref(0), spawnId = ref(''), spawnQuantity = ref(1)
const devPick = ref<'teleport'|'spawn'|null>(null)
const itemQuery = ref(''), itemCategory = ref(''), debugLevel = ref(0), debugQuantity = ref(1), debugCharges = ref(20)
const scenarioOpen = ref(false)
const settingsTab = ref<'prefs'|'audio'|'data'|'camera'|'controls'|'developer'>('prefs')
const settingsOrigin = ref<'pause'|null>(null)
const inspectView = ref<InspectView|null>(null)
const devTab = ref<'overview'|'location'|'items'>('overview')
const slotSort = ref<SlotSort>(loadSlotSort())
const playSlots = ref<GameSlotInfo[]>([])
const currentSlot = ref<number|null>(null)
const pendingSlot = ref<number|null>(null)
const currentCustomSeed = ref<string|null>(null)
const badgeProfile = ref<BadgeProfile>(emptyBadgeProfile())
const badgeProfileError = ref<string|null>(null)
/** `BadgeBanner.show` queue: one badge at a time; only run unlocks are added. */
const badgeToastQueue = ref<BadgeRecord[]>([])
const badgeToast = computed(() => badgeToastQueue.value[0] ?? null)
let badgeToastTimer: ReturnType<typeof setTimeout>|null = null
let knownRunBadges = new Set<string>()
/** LOCAL badges in pinned enum order; lower tiers replaced like WndRanking.BadgesTab. */
const runBadgeRecords = computed(() => state.value ? localBadgeDisplay(readRunBadges(state.value)) : [])
const journalProfile = ref<JournalProfile>(emptyJournalProfile())
let previousFocus: HTMLElement | null = null
const session = new GameSession(s => { state.value = s }, message => { error.value = message })
const scene = computed(()=> state.value ? projectScene(state.value) : null)
/** Momentum is a real buff actor; the hero summary is a read-only projection. */
const momentum = computed(() => {
 const view = { stacks: 0, freerunTurns: 0, freerunCooldown: 0 }
 const s = state.value
 if (!s) return view
 const actor = s.actors.find(a => a.active && a.typeId === 'buff:momentum' && a.components[0]?.data.targetId === s.hero.id)
 const data = actor?.components[0]?.data
 return { stacks: Number(data?.stacks ?? 0), freerunTurns: Number(data?.freerunTurns ?? 0), freerunCooldown: Number(data?.freerunCooldown ?? 0) }
})
/** The real persisted Gladiator combo actor, decoded by the pinned pure rules. */
const comboView = computed(()=> state.value ? projectComboPanel(state.value) : null)
/** Cleric tier-1 spells with a real engine command; effects/charges stay in the engine. */
const clericSpells = computed(()=>[...clericBasicSpellViews(), ...clericTier3SpellViews(state.value?.hero.subclass), ...(state.value ? clericAscendedSpellViews(state.value.hero, state.value.scheduler.now) : [])])
const clericTome = computed(() => state.value ? holyTomeChargeView(state.value) : null)
const heroClassName = computed(()=>HERO_CLASS_NAMES[state.value?.hero.heroClass ?? 'warrior'])
const floorName = computed(()=>state.value ? ((map.value?.depth ?? 1) >= 21 ? '大厅' : (map.value?.depth ?? 1) >= 16 ? '城区' : (map.value?.depth ?? 1) >= 11 ? '洞穴' : (map.value?.depth ?? 1) >= 6 ? '监狱' : '下水道') : '下水道')
const depthTitle = computed(()=>`${floorName.value} · 第 ${map.value?.depth ?? '？'} 层`)
const depthIconStyle = { width:'18px', height:'21px', backgroundImage:`url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`, backgroundSize:'768px 384px', backgroundPosition:'-96px -240px', imageRendering:'pixelated' as const }
const presentationEvents = computed(()=> state.value ? session.events.slice() : [])
let uiObserver: ResizeObserver | undefined
function measureInsets() {
 const viewportHeight = window.innerHeight
 const status = statusPane.value?.getBoundingClientRect()
 const bar = toolbar.value?.getBoundingClientRect()
 let top = 0, bottom = 0
 // Status is a compact overlay; it intentionally does not reserve a full top strip.
 if (status && status.top >= viewportHeight / 2) bottom = Math.max(bottom, viewportHeight - status.top)
 if (bar) bottom = Math.max(bottom, viewportHeight - bar.top)
 insetTop.value = Math.ceil(top)
 insetBottom.value = Math.ceil(bottom)
}
function observeInsets() {
 uiObserver?.disconnect()
 if (typeof ResizeObserver !== 'undefined') {
  uiObserver = new ResizeObserver(measureInsets)
  if (statusPane.value) uiObserver.observe(statusPane.value)
  if (toolbar.value) uiObserver.observe(toolbar.value)
 }
 measureInsets()
}
const stairs = computed(()=>map.value?.transitions.find(t=>(t.kind==='exit'||(t.type==='branch-exit'&&map.value?.tileset==='caves'&&(map.value?.depth??0)>=11&&(map.value?.depth??0)<=14))&&t.cells.includes(state.value?.hero.pos??-1)))
const map = computed(()=>state.value?.levels.find(l=>l.id===state.value?.currentLevelId))
const request = computed(()=>state.value?.phase.kind==='awaiting-selection'?state.value.phase.request:null)
const requestTitle = computed(()=>{
 const current=request.value
 if(!current) return '选择目标'
 const artifact=artifactRequestTitle(current,state.value?.items??[])
 if(artifact) return artifact
 if(current.kind==='confirmation'){
  if(current.messageKey === 'items.scrolls.exotic.scrollofmetamorphosis.cancel_warn') return '蜕变'
  if(current.messageKey.startsWith('windows.wndresurrect')) return hasMessage(RESURRECT_TITLE_KEY) ? messageText(RESURRECT_TITLE_KEY) : '复活'
  if(current.messageKey.startsWith('escape-crystal-keep-confirm')) return '逃脱棱晶'
  if(current.messageKey.startsWith('escape-crystal')) return '离开宝库'
  if(current.messageKey.startsWith('vault-token-door|')) return '奇怪的门'
  if(current.messageKey.startsWith('vault-mirror|')) return '奇怪的黑镜'
  if(current.requestId.startsWith('imp-enter|')) return '野心小鬼'
 }
 if(current.kind==='item'&&current.requestId.startsWith('escape-crystal-keep|')) return '逃脱棱晶'
 if(current.kind==='talent') return current.stage==='choose' ? '蜕变：选择要替换的天赋' : '蜕变：选择新的天赋'
 return '选择目标'
})
/** `WndMetamorphChoose` / `WndMetamorphReplace` tier groups. */
const talentChoiceBlocks = computed(()=>{
 const current=request.value
 if(!current||current.kind!=='talent') return []
 const blocks: { tier: number; entries: { id: string; title: string; icon: number; points: number }[] }[]=[]
 for(let tier=1;tier<=3;tier++){
  const entries=current.candidates
   .filter(id=>tierOfTalent(id)===tier)
   .map(id=>({ id, title: TALENT_DEFINITIONS[id as keyof typeof TALENT_DEFINITIONS]?.title ?? id, icon: TALENT_DEFINITIONS[id as keyof typeof TALENT_DEFINITIONS]?.icon ?? 0, points: state.value?.hero.talents?.[id] ?? 0 }))
  if(entries.length) blocks.push({ tier, entries })
 }
 return blocks
})
function tierOfTalent(id: string): number {
 for(const cls of Object.values(CLASS_TALENT_TIERS)){
  for(let index=0;index<cls.length;index++) if((cls[index] as readonly string[]).includes(id)) return index+1
 }
 return 0
}
function selectTalent(id: string){ const current=request.value; if(current?.kind==='talent') dispatch({ type: 'select-item', requestId: current.requestId, itemId: id }) }
const requestLeadText = computed(()=>{
 const current=request.value
 if(!current) return ''
 const artifactPrompt=artifactRequestPrompt(current,state.value?.items??[])
 if(artifactPrompt) return artifactPrompt
 // Port deviation: WndResurrect's two item slots are fixed to the equipped
 // weapon+armor, so the upstream "choose two items" text would mislead.
 if (current.requestId.startsWith(RESURRECT_REQUEST_PREFIX)) return '你倒下了，但安卡把你的灵魂拉回躯体。你的武器与护甲会留在身边，其余装备会掉落在死亡处，需要返回拾取。'
 if (current.kind === 'talent') {
  if (current.stage === 'choose') return '选择你要蜕变的天赋。下一步会列出其他职业同阶层的可选天赋。'
  const replacing = current.replacing ? TALENT_DEFINITIONS[current.replacing as keyof typeof TALENT_DEFINITIONS]?.title ?? current.replacing : ''
  return `选择用来替代「${replacing}」的天赋。替换后原天赋会被移除，并保留已投入的天赋点。`
 }
 if (current.kind === 'confirmation') {
  if (current.messageKey === 'items.scrolls.exotic.scrollofmetamorphosis.cancel_warn') return '取消仍会消耗你的蜕变卷轴，确定吗？'
  const prompt = current.promptMessageKey ? confirmationLeadText(current.promptMessageKey) : null
  if (prompt) return prompt
  const catalogPrompt = current.messageKeys?.map(key=>confirmationLeadText(key)??key).join('\n\n') ?? confirmationLeadText(current.messageKey)
  if (catalogPrompt) return catalogPrompt
 }
 return current.kind==='item' ? (current.requestId.startsWith('escape-crystal-keep|') && hasMessage('items.quest.escapecrystal.prompt') ? messageText('items.quest.escapecrystal.prompt') : current.requestId.startsWith(ENERGIZE_REQUEST_PREFIX) && hasMessage('windows.wndenergizeitem.prompt') ? messageText('windows.wndenergizeitem.prompt') : '请选择一件物品。不可选的物品不会消耗操作。') : current.kind==='subclass' ? '天狗的面具正在等待你的选择：请选择一条专精道路。' : current.kind==='crown' ? '鼠王想用一项护甲能力交换你的皇冠。' : current.kind==='armor-ability' ? '选择你的护甲能力。' : current.kind==='warp-beacon' ? '信标已放置：传送、清除或取消。' : current.kind==='talent-tier' ? '选择要获得两点额外天赋点的阶层。每个阶层只能使用一次神启药剂。' : current.kind==='trinity-form' ? '选择要存储为 Trinity 形态的物品。' : current.kind==='confirmation' && (current.messageKey === 'scenes.amuletscene.text' || current.messageKey === 'items.amulet.ac_end') ? '你握住了 Yendor 护符：结束游戏，还是继续探索？' : current.kind === 'confirmation' && current.messageKey === 'windows.wndsadghost.select_reward' ? '从幽灵的遗物中选择一件。' : current.kind === 'confirmation' && current.messageKey === 'windows.wndwandmaker.select_reward' ? '选择一把法杖作为报酬。' : '请确认你的选择。'
})
const comboMoveTarget = computed(()=>comboMoveFromTargetingKind(targetingKind.value))
const targetingPromptText = computed(()=>comboMoveTarget.value?'选择目标 · 点击视野内的敌人施放连击战技':targetingKind.value==='drink'?'选择吐息目标 · 点击视野内格子':targetingKind.value==='sandals-root'?'选择目标 · 点击 3 格视野内的格子扎根':'选择目标 · 点击视野内格子施放')
const ended = computed(()=>state.value?.phase.kind==='ended'?state.value.phase.reason:null)
const outcomeReady = ref(true)
let outcomeTimer: ReturnType<typeof setTimeout> | undefined
watch([ended, motionMode], ([reason, mode]) => {
 clearTimeout(outcomeTimer)
 const animate = reason === 'hero-dead' && mode !== 'off' && !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
 outcomeReady.value = !animate
 if (animate) outcomeTimer = setTimeout(() => { outcomeReady.value = true }, 350)
})
onBeforeUnmount(() => clearTimeout(outcomeTimer))
/**
 * Presentation-only music projection. It reads fields the UI already renders:
 * screen, floor depth/type/locked flag, the boss-bar mob, statistics and the
 * persisted Sad Ghost quest component. It never derives gameplay outcomes or
 * touches the engine RNG; track chances use the adapter's presentation PRNG.
 */
const musicView = computed<MusicSceneView>(() => {
 const s = state.value
 if (!s) return { screen: screen.value }
 const map = s.levels.find(level => level.id === s.currentLevelId)
 const bossMob = map
   ? s.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && isMusicBossType(mob.typeId))
   : undefined
 const bossType = bossMob && isMusicBossType(bossMob.typeId) ? bossMob.typeId : null
 const boss: MusicBossView | null = bossMob && bossType
   ? {
       typeId: bossType,
       hp: bossMob.hp,
       ht: bossMob.ht,
       phase: bossMob.tenguPhase ?? bossMob.dm300Phase ?? bossMob.dwarfPhase ?? bossMob.yogPhase ?? 0,
       supercharged: bossMob.dm300Supercharged === true,
     }
   : null
 // `Ghost.Quest` is persisted on the Sad Ghost mob's `quest:sad-ghost` component.
 const ghostQuest = s.mobs
   .flatMap(mob => mob.components)
   .find(component => component.typeId === 'quest:sad-ghost')?.data.quest
 const quest = ghostQuest && typeof ghostQuest === 'object' && !Array.isArray(ghostQuest)
   ? ghostQuest as Record<string, unknown>
   : null
 return {
   screen: 'game',
   depth: map?.depth ?? null,
   levelTypeId: map?.typeId ?? null,
   levelTileset: map?.tileset ?? null,
   floorLocked: map?.locked === true,
   boss,
   amuletObtained: s.statistics?.amuletObtained === true,
   ghostQuestActive: !!quest && quest.spawned === true && quest.given === true && quest.processed !== true && Number(quest.depth) === map?.depth,
   ended: ended.value,
   ascended: s.statistics?.ascended === true,
 }
})
// A per-run presentation seed keeps the presentation playlist deterministic
// without reading or advancing the gameplay RNG.
watch(()=>state.value ? `${state.value.seed}:${state.value.runId}` : null, key=>{
 if (key) audio.resetMusicRandom(hashMusicSeed(key))
}, { immediate: true })
watch(musicView, view=>audio.setMusicSelection(selectMusic(view)), { immediate: true })
let audioUnlockInFlight = false
function unlockAudioFromGesture(): void {
  if (audio.state === 'running' || audioUnlockInFlight) return
  audioUnlockInFlight = true
  void audio.unlock().finally(()=>{ audioUnlockInFlight = false })
}
/*
 * Presentation-only play-time clock. The engine has no wall-clock reads, so
 * the StartScene summary accumulates active time in the UI adapter instead.
 * Hidden tabs freeze the clock; every slot write persists the current total.
 */
let playClockStartedAt: number | null = null
let playClockAccumulatedMs = 0
function playElapsedMs(): number {
  const segment = playClockStartedAt === null ? 0 : Math.max(0, Date.now() - playClockStartedAt)
  return playClockAccumulatedMs + segment
}
function resetPlayClock(playTimeMs = 0): void {
  playClockAccumulatedMs = Number.isFinite(playTimeMs) && playTimeMs > 0 ? playTimeMs : 0
  playClockStartedAt = Date.now()
}
function freezePlayClock(): void {
  playClockAccumulatedMs = playElapsedMs()
  playClockStartedAt = null
}
function resumePlayClock(): void {
  if (playClockStartedAt === null && state.value) playClockStartedAt = Date.now()
}
function handleAudioVisibility(): void {
  if (document.hidden) {
    audio.pauseMusic()
    // Flush the debounced autosave (and its play-time snapshot) immediately.
    persistCurrentSlot()
    freezePlayClock()
  } else {
    resumePlayClock()
    audio.resumeMusic()
  }
}
/**
 * Upstream buttons play CLICK from `onPointerDown` before the action runs, so
 * this listens in the capture phase for the whole app instead of per control.
 * `data-ui-click="slot"` selects the `0.7f/1.2f` variant used by inventory and
 * badge slots; `"none"` keeps controls that are silent upstream (quick slots).
 */
function handleUiClick(event: PointerEvent): void {
  if (event.button !== 0) return
  const target = event.target
  const element = target instanceof Element ? target.closest<HTMLElement>('button, [data-ui-click]') : null
  if (!element) return
  const marker = element.dataset.uiClick
  if (marker === 'none') return
  if (element instanceof HTMLButtonElement && element.disabled) return
  if (element.getAttribute('aria-disabled') === 'true') return
  playUiClick(marker === 'slot' ? 'slot' : 'default')
}
function handlePageHide(): void {
  persistCurrentSlot()
  freezePlayClock()
  audio.pauseMusic()
}
watch(()=>state.value,async()=>{await nextTick();observeInsets()})
onMounted(()=>{
  window.addEventListener('resize',measureInsets)
  window.addEventListener('pointerdown',unlockAudioFromGesture,{capture:true})
  window.addEventListener('keydown',unlockAudioFromGesture,{capture:true})
  window.addEventListener('pagehide',handlePageHide)
  window.addEventListener('pointerdown',handleUiClick,{capture:true,passive:true})
  document.addEventListener('visibilitychange',handleAudioVisibility)
  observeInsets()
  const loaded = loadBrowserBadgeProfile()
  badgeProfile.value = loaded.profile
  badgeProfileError.value = loaded.error
  journalProfile.value = loadJournalProfile()
  maybeShowVictoryCongrats()
})
onBeforeUnmount(()=>{
  stopWalk()
  clearTimeout(inventoryPressTimer)
  window.removeEventListener('resize',measureInsets)
  window.removeEventListener('pointerdown',unlockAudioFromGesture,{capture:true})
  window.removeEventListener('keydown',unlockAudioFromGesture,{capture:true})
  window.removeEventListener('pagehide',handlePageHide)
  window.removeEventListener('pointerdown',handleUiClick,{capture:true})
  document.removeEventListener('visibilitychange',handleAudioVisibility)
  if (badgeToastTimer) clearTimeout(badgeToastTimer)
  uiObserver?.disconnect()
})
const showDialog = computed(()=>!!panel.value || !!request.value || !!trade.value || (!!ended.value&&outcomeReady.value&&!outcomeDismissed.value) || restartConfirm.value)
watch(comboView,view=>{ if(panel.value==='combo'&&!view)panel.value=null })
const canAct = computed(()=>state.value?.phase.kind==='awaiting-command' && state.value.hero.ready)
const stable = computed(()=>state.value?.phase.kind==='awaiting-command'||state.value?.phase.kind==='ended')
const inventory = computed(()=>state.value?.items.filter(i=>(i.location.kind==='inventory'||i.location.kind==='equipped')&&i.location.ownerId===state.value?.hero.id)??[])
/** PotionOfDivineInspiration.DivineInspirationTracker boosted tiers. */
const divineTiers = computed<readonly number[]>(()=>{
 const actor=state.value?.actors.find(a=>a.active&&a.typeId==='buff:divine-inspiration'&&a.components[0]?.data.targetId===state.value?.hero.id)
 const tiers=actor?.components[0]?.data.tiers
 return Array.isArray(tiers)?tiers.map(Number).filter(tier=>Number.isInteger(tier)&&tier>=1&&tier<=4):[]
})
const selectedItem = computed(()=>inventory.value.find(i=>i.id===itemId.value))
const selectedAffixDescription = computed(()=>{
 const item = selectedItem.value
 if(!item) return null
 const key = itemAffixDescriptionKey(item)
 return key && hasMessage(key) ? messageText(key) : null
})
function displayItem(item: import('./game/contracts').ItemState){ return itemPresentation(item, itemAppearances.value?.[item.typeId] ?? null) }
/** Upstream `WndUseItem` action list for the ported artifact actions (no rules here). */
const selectedArtifactActions = computed(()=>selectedItem.value?artifactActionViews(selectedItem.value):[])
function wandMax(item: ItemState){const definition=CONTENT_DEFINITIONS.get(item.typeId) as {wand?:{initialCharges:number}}|undefined;return definition?.wand?Math.min(definition.wand.initialCharges+Math.max(0,item.level),10):null}
function artifactStats(item: ItemState){return (CONTENT_DEFINITIONS.get(item.typeId) as {artifact?:{chargeCap:number}}|undefined)?.artifact??null}
function artifactCharge(item: ItemState){const part=item.components.find(c=>c.typeId==='content:artifact');return part?Number(part.data.charge)||0:0}
const SUBCLASS_NAMES: Record<string,string> = { berserker:'狂战士', gladiator:'角斗士', battlemage:'战斗法师', warlock:'术士', assassin:'刺客', freerunner:'疾行者', sniper:'狙击手', warden:'守望者', champion:'勇士', monk:'武僧', priest:'祭司', paladin:'圣骑士' }
const ARMOR_ABILITY_SUMMARIES: Record<string,string> = {
  'heroic-leap': '沿弹道跃向目标，落地后消耗充能。',
  endure: '12 回合内受到的伤害减半。',
  'elemental-blast': '以自身为中心造成 360° 元素爆发并附加随机负面效果。',
  shockwave: '向目标方向释放 60° 震波，造成伤害并残废/击晕。',
  'wild-magic': '依次发射所有已充能法杖，最多 4 + 法力倾泻 次。',
  'shadow-clone': '召唤可指挥的暗影映像；再次使用可指挥移动。',
  'natures-power': '8 回合内提升灵能弓射速与移动速度。',
  'elemental-strike': '向目标方向释放元素锥形打击，效果取决于武器附魔。',
  trinity: '使用身体/心灵/精神形态；取决于当前武器附魔、法杖或神器。',
  'warp-beacon': '放置信标，再次使用返回；同层有效。',
  'smoke-bomb': '传送到 6 格内并致盲离开位置的敌人；暗影步可不致盲。',
  'death-mark': '标记敌人 5 回合，施加易伤与虚弱。',
  'spectral-blades': '沿射线攻击第一个可见敌人；飞刃可扇形扩散。',
  'spirit-hawk': '召唤可指挥的友方鹰；再次使用可指挥移动。',
  feint: '侧移到相邻空格并留下可吸引攻击的残影。',
  challenge: '发起 5 回合决斗，冻结其他敌人并拉近目标。',
  'power-of-many': '召唤一个带护盾的友方镜像；再次使用可指挥移动。',
  'ascended-form': '获得 30 护盾的 10 回合晋升形态。',
}
const SUBCLASS_SUMMARIES: Record<string,string> = {
  berserker: '受伤积累怒气，低生命时获得护盾与爆发伤害。',
  gladiator: '连续命中积累连击，消耗连击使用战技。',
  battlemage: '法杖近战附带法术效果并回复充能。',
  warlock: '法杖命中概率标记灵魂，攻击标记目标回血。',
  assassin: '隐身时准备致命一击。',
  freerunner: '移动积累动量，开启逸动获得速度与闪避。',
  sniper: '远程攻击穿透护甲，投掷后可追击。',
  warden: '草地与露珠强化防御与远程投掷。',
  champion: '双持武器与武技连携。',
  monk: '内力驱动武技与空手战斗。',
  priest: '圣典法术治疗、致盲与神圣领域。',
  paladin: '圣典法术护盾、减伤与神圣屏障。',
}
const pickup = computed(()=>map.value?.heaps.find(h=>h.cell===state.value?.hero.pos)?.itemIds[0])
const upStairs = computed(()=>map.value?.transitions.find(t=>(t.kind==='entrance'||(t.type==='branch-entrance'&&map.value?.typeId==='level:mining'))&&t.cells.includes(state.value?.hero.pos??-1)))
const gold = computed(()=>state.value?.gold ?? 0)
const shopkeeper = computed(()=>state.value?.mobs.find(mob=>mob.active&&mob.hp>0&&mob.typeId==='mob:shopkeeper'&&mob.levelId===state.value?.currentLevelId)??null)
function confirmationOptionLabel(request:{readonly messageKeys?:readonly string[];readonly energize?:{readonly energy:number;readonly unitEnergy:number}}, option:string, index:number):string {
 const key=request.messageKeys?.[index]
 // `WndEnergizeItem` labels carry the melted energy (`energize_1` the per-unit
 // value, `energize_all` the whole stack); those keys never reach
 // `confirmationLeadText` unformatted.
 if(key && request.energize && hasMessage(key)){
  const arg=option==='energize-one'?request.energize.unitEnergy:request.energize.energy
  return messageText(key,[arg])
 }
 if(key){const text=confirmationLeadText(key); if(text) return text}
 const labels:Record<string,string>={yes:'是',no:'否',confirm:'确认',cancel:'取消',consume:'确认消耗',continue:'继续选择',end:'结束游戏',stay:'再等等',prick:'血祭',weapon:'武器',armor:'护甲',seal:'纹章',wand1:'第一把法杖',wand2:'第二把法杖',energize:'转化','energize-one':'转化一个','energize-all':'转化全部'}
 return labels[option] ?? confirmationLeadText(option) ?? option
}
const talkText = computed(()=>{
 const s=state.value;if(!s)return ''
 const entries=[...s.log].reverse().filter(e=>e.args.action==='shopkeeper-talk'||e.args.action==='npc-talk')
 const entry=entries[0]
 if(!entry)return shopkeeperDialogue(map.value?.depth??1,s.hero.heroClass)
 const resolve=(e:typeof entry):string=>{
  if(typeof e.args.text==='string')return e.args.text
  const keys=Array.isArray(e.args.textKeys)?e.args.textKeys.map(String):(typeof e.args.messageKey==='string'?[e.args.messageKey]:[])
  return keys.filter(key=>hasMessage(key)).map(key=>messageText(key)).join('\n\n')
 }
 const text=resolve(entry)
 // Imp v4 intro emits the WndQuest page first, then the tell() page.
 if(entry.args.questIntro===true){
  const previous=entries.slice(1).find(e=>e.args.questIntro===true&&e.args.npcTypeId===entry.args.npcTypeId)
  if(previous){const joined=resolve(previous);if(joined)return `${joined}\n\n${text}`}
 }
 return text
})
const shopkeeperAdjacent = computed(()=>{const hero=state.value?.hero.pos;const keeper=shopkeeper.value;if(hero===undefined||!keeper||!map.value)return false;return Math.max(Math.abs(hero%map.value.width-keeper.pos%map.value.width),Math.abs(Math.floor(hero/map.value.width)-Math.floor(keeper.pos/map.value.width)))<=1})
const TALKABLE_NPC_TYPES = ['mob:shopkeeper','mob:rat-king','mob:sheep','mob:sad-ghost','mob:wandmaker','mob:blacksmith','mob:imp','mob:vault-token-door','mob:vault-mirror']
const TALKABLE_NPC_NAMES: Record<string,string> = { 'mob:shopkeeper':'店主', 'mob:rat-king':'鼠王', 'mob:sheep':'绵羊', 'mob:sad-ghost':'悲伤幽灵', 'mob:wandmaker':'老杖匠', 'mob:blacksmith':'巨魔铁匠', 'mob:imp':'野心小鬼', 'mob:vault-token-door':'奇怪的门', 'mob:vault-mirror':'奇怪的黑镜' }
const adjacentNpc = computed(()=>{
 const s=state.value, level=map.value, hero=s?.hero.pos
 if(!s||!level||hero===undefined) return null
 return s.mobs.find(m=>m.active&&m.hp>0&&m.levelId===s.currentLevelId&&TALKABLE_NPC_TYPES.includes(m.typeId)
  &&Math.max(Math.abs(hero%level.width-m.pos%level.width),Math.abs(Math.floor(hero/level.width)-Math.floor(m.pos/level.width)))<=1)??null
})
const talkNpcAdjacent = computed(()=>adjacentNpc.value!==null)
const talkNpcTitle = computed(()=>adjacentNpc.value?TALKABLE_NPC_NAMES[adjacentNpc.value.typeId]??'NPC':'店主')
const talkNpcIcon = computed<WindowIconSpec|null>(()=>adjacentNpc.value?{kind:'npc',typeId:adjacentNpc.value.typeId}:null)
const shopBuy = computed(()=>{
 const s=state.value,level=map.value
 if(!s||!level)return null
 const heap=level.heaps.find(entry=>entry.cell===s.hero.pos&&entry.type==='for_sale')
 if(!heap||heap.itemIds.length!==1)return null
 const item=s.items.find(entry=>entry.id===heap.itemIds[0])
 if(!item)return null
 const definition=CONTENT_DEFINITIONS.get(item.typeId) as ItemDefinition|undefined
 if(!definition)return null
 return { cell:heap.cell,item,price:shopBuyPrice(itemValue(item,definition),level.depth) }
})
const shopSteal = computed(()=>{
 const s=state.value,level=map.value,buy=shopBuy.value
 if(!s||!level||!buy)return null
 const armbandId=s.hero.equipment.artifact
 const armband=armbandId?s.items.find(entry=>entry.id===armbandId):undefined
 if(!armband)return null
 const definition=CONTENT_DEFINITIONS.get(armband.typeId) as ItemDefinition|undefined
 if(definition?.artifact?.passive!=='armband')return null
 const component=armband.components.find(entry=>entry.typeId==='content:artifact')
 const charge=component?Number(component.data.charge??0):0
 const definition2=CONTENT_DEFINITIONS.get(buy.item.typeId) as ItemDefinition|undefined
 if(!definition2)return null
 // `Thievery` uses item.value(), not the shop price.
 return stealOffer(itemValue(buy.item,definition2),armband.level,charge,armband.cursed)
})
const shopBuyback = computed(()=>{
 const s=state.value,keeper=shopkeeper.value
 if(!s||!keeper)return []
 const component=keeper.components.find(entry=>entry.typeId==='engine:shopkeeper')
 const ids=component&&Array.isArray(component.data.buybackItemIds)?component.data.buybackItemIds as string[]:[]
 return ids.flatMap(id=>{
  const item=s.items.find(entry=>entry.id===id&&entry.location.kind==='inventory'&&entry.location.ownerId===keeper.id)
  if(!item)return []
  const definition=CONTENT_DEFINITIONS.get(item.typeId) as ItemDefinition|undefined
  if(!definition)return []
  return [{item,value:itemValue(item,definition)}]
 })
})
const shopSell = computed(()=>{
 const s=state.value
 if(!s)return []
 return inventory.value.flatMap(item=>{
  const definition=CONTENT_DEFINITIONS.get(item.typeId) as ItemDefinition|undefined
  if(!definition)return []
  if(definition.unique&&!definition.stackable)return []
  if(item.location.kind==='equipped'&&item.cursed)return []
  const value=itemValue(item,definition)
  return value>0?[{item,value}]:[]
 })
})
const alchemyPot = computed(()=>{
 const level=map.value,hero=state.value?.hero.pos
 if(!level||hero===undefined)return null
 return [hero-1,hero+1,hero-level.width,hero+level.width].find(cell=>cell>=0&&cell<level.terrain.length&&level.terrain[cell]===28)??null
})
const alchemyEnergy = computed(()=>{
 const component=state.value?.systems.find(entry=>entry.typeId==='engine:alchemy-energy')
 return component?Number(component.data.energy):0
})
const mysteryMeatCount = computed(()=>state.value?.items.filter(item=>item.typeId==='item:mystery-meat'&&(item.location.kind==='inventory'||item.location.kind==='equipped')&&item.location.ownerId===state.value?.hero.id).reduce((sum,item)=>sum+item.quantity,0)??0)
const alchemyItemCount = (typeId:string)=>state.value?.items.filter(item=>item.typeId===typeId&&(item.location.kind==='inventory'||item.location.kind==='equipped')&&item.location.ownerId===state.value?.hero.id).reduce((sum,item)=>sum+item.quantity,0)??0
const alchemyRecipeViews = computed(()=>ALCHEMY_RECIPES.map(recipe=>({
 recipe,
 outputName: (CONTENT_DEFINITIONS.get(recipe.output.typeId) as ItemDefinition | undefined)?.displayName ?? recipe.output.typeId,
 inputNames: recipe.inputs.map(input=>`${(CONTENT_DEFINITIONS.get(input.typeId) as ItemDefinition | undefined)?.displayName ?? input.typeId} ×${input.quantity}`).join(' + '),
 missingInputs: recipe.inputs.filter(input=>alchemyItemCount(input.typeId)<input.quantity).map(input=>`${(CONTENT_DEFINITIONS.get(input.typeId) as ItemDefinition | undefined)?.displayName ?? input.typeId} ×${input.quantity}`),
 available: canAct.value&&alchemyPot.value!==null&&alchemyEnergy.value>=recipe.energyCost&&recipe.inputs.every(input=>alchemyItemCount(input.typeId)>=input.quantity),
})))
const trinketUpgrade = computed(()=>{
 const s=state.value
 if(!s)return null
 const carrier=carriedTrinkets(s.items,s.hero.id).filter(entry=>entry.level<3)[0]
 if(!carrier)return null
 const item=s.items.find(entry=>entry.id===carrier.id)
 if(!item)return null
 const definition=CONTENT_DEFINITIONS.get(item.typeId) as ItemDefinition|undefined
 return { item, nextLevel: carrier.level+1, cost: trinketUpgradeEnergyCostFor(item.typeId as TrinketId, carrier.level), name: definition?.displayName ?? item.typeId }
})
function brewRecipe(recipeId:string){dispatch({type:'brew',recipeId})}
function openBuy(){if(shopBuy.value)trade.value={kind:'buy',cell:shopBuy.value.cell}}
function openSell(){trade.value={kind:'sell'}}
function buyNow(){const current=trade.value;if(!current||current.kind!=='buy'||!shopBuy.value)return;dispatch({type:'buy',cell:current.cell});trade.value=null}
function stealNow(){const current=trade.value;if(!current||current.kind!=='buy'||!shopBuy.value)return;dispatch({type:'buy',cell:current.cell,steal:true});trade.value=null}
function sellNow(item:ItemState, quantity?:number){dispatch({type:'sell',itemId:item.id,...(quantity===1?{quantity:1}:{})})}
function buybackNow(item:ItemState){dispatch({type:'buyback',itemId:item.id})}
const buffViews = computed(()=>{
  const s=state.value
  if(!s) return []
  const views = [...projectBuffViews(s)]
  if ((s.hero.bodyFormUntil ?? 0) > s.scheduler.now) views.push({ id:'trinity-body', typeId:'buff:trinity-form', name:'身体形态', icon:82, tone:'positive', text:String((s.hero.bodyFormUntil ?? 0) - s.scheduler.now) })
  if ((s.hero.spiritFormUntil ?? 0) > s.scheduler.now) views.push({ id:'trinity-spirit', typeId:'buff:trinity-form', name:'精神形态', icon:82, tone:'positive', text:String((s.hero.spiritFormUntil ?? 0) - s.scheduler.now) })
  return views
})
const buffInfo = ref<string|null>(null)
const activeBuff = computed(()=>buffViews.value.find(buff=>buff.id===buffInfo.value)??null)
const activeBuffActor = computed(()=>{
 const buff=activeBuff.value
 if(!buff) return null
 return state.value?.actors.find(actor=>String(actor.id)===buff.id) ?? null
})
/** Counter buffs (levitation etc.) live on HeroState and expose turns as text. */
const activeBuffRemaining = computed<number|null>(()=>{
 const buff=activeBuff.value
 if(!buff) return null
 if(buff.id.startsWith('counter:')) return buff.text ? Number(buff.text) : null
 const actor=activeBuffActor.value
 const now=state.value?.scheduler.now
 if(!actor||now===undefined) return null
 const remaining=Math.ceil(actor.time-now)
 return Number.isFinite(remaining) ? Math.max(0, remaining) : null
})
const activeBuffDescription = computed(()=>{
 const buff=activeBuff.value
 if(!buff) return null
 return buffDescription(buff.typeId,{
  view:buff,
  data:activeBuffActor.value?.components[0]?.data,
  remainingTurns:activeBuffRemaining.value,
 })
})
const activeBuffIcon = computed<WindowIconSpec|null>(()=>activeBuff.value?{kind:'buff',icon:activeBuff.value.icon,...(activeBuff.value.text?{text:activeBuff.value.text}:{})}:null)
watch(buffViews,views=>{if(buffInfo.value&&!views.some(buff=>buff.id===buffInfo.value)){buffInfo.value=null;if(panel.value==='buff')panel.value=null}})
const quickBagItemsView = computed(()=>quickBagItems(state.value, quickBagContainer.value))
watch(panel, open => { if (open !== 'quickbag') quickBagContainer.value = undefined })
const selectedSubclass = computed(()=>subclassDefinition(state.value?.hero.subclass))
const runSummaryView = computed(()=>{
 const s=state.value
 if(!s) return null
 const customSeedText=currentCustomSeed.value ?? (currentSlot.value!==null ? '' : undefined)
 return runSummary(s,customSeedText===undefined?{}:{customSeedText})
})
/** `WndQuickBag.bag`: undefined walks all belongings, otherwise that container (`Bag.AC_OPEN`). */
const quickBagContainer = ref<string | null | undefined>(undefined)
const quickBagRef = ref<InstanceType<typeof QuickBagWindow> | null>(null)
const challengesRef = ref<InstanceType<typeof ChallengesWindow> | null>(null)
const heroInfoRef = ref<InstanceType<typeof HeroInfoWindow> | null>(null)
const subclassRef = ref<InstanceType<typeof SubclassInfoWindow> | null>(null)
const journalRef = ref<InstanceType<typeof JournalTabs> | null>(null)
const storyRef = ref<InstanceType<typeof StoryWindow> | null>(null)
const storyOpen = ref(false)
function openStory(page: StoryPage){
 storyOpen.value=true;storyRef.value?.open(page)
 // `WndJournal`/`WndDocument` mark a viewed page READ.
 const ref=journalPageRefForStoryId(page.id,JOURNAL_DOCUMENT_REGISTRY)
 if(ref)dispatch({type:'journal-read',document:ref.document,page:ref.page},false,true)
}
// `InterlevelScene` region intros: shown once when first descending into a new
// five-floor region, then marked READ in the install-wide Journal profile.
const introShownRegions = new Set<number>()
let introLastDepth = 0
// `journal/Notes.java` custom notes: the engine owns ids/limits/lengths and the
// persisted `engine:notes` component; the journal tab only projects them.
function addJournalNote(note:{title:string;body:string;depth?:number}){dispatch({type:'note-add',title:note.title,body:note.body,depth:note.depth as Depth|undefined},false,true)}
function addItemJournalNote(item:ItemState|undefined){
 if(!item||!canAct.value)return
 dispatch({type:'note-add',itemId:item.id,title:displayItem(item).name,body:''},false,true)
}
function editJournalNote(note:{id:number;title:string;body:string}){dispatch({type:'note-edit',noteId:note.id,title:note.title,body:note.body},false,true)}
function removeJournalNote(note:{id:number}){dispatch({type:'note-remove',noteId:note.id},false,true)}
const visibleLog = computed(()=>{
 messagesEpoch.value
 return state.value?state.value.log.filter(e=>e.level!=='debug' && e.messageKey!=='engine.move').slice(-40):[]
})
const equippedItems = computed(()=>inventory.value.filter(i=>i.location.kind==='equipped'))
const equipmentSlots: { slot: EquipmentSlot; label: string }[] = [
 { slot: 'weapon', label: '武器' },
 { slot: 'armor', label: '护甲' },
 { slot: 'artifact', label: '神器' },
 { slot: 'ring', label: '戒指' },
 { slot: 'misc', label: '杂项' },
]
const equipmentViews = computed(()=>equipmentSlots.map(entry=>({...entry,item:equippedItems.value.find(item=>item.location.kind==='equipped'&&item.location.slot===entry.slot)})))
const heroMaxExperience = computed(()=>state.value?experienceForLevel(state.value.hero.level):0)
const deepestDepth = computed(()=>state.value?Math.max(...state.value.levels.map(level=>level.depth)):0)
const BOSS_NAMES: Record<string,string> = { 'mob:goo':'粘咕', 'mob:tengu':'天狗', 'mob:dm300':'DM-300', 'mob:dwarf-king':'矮人国王', 'mob:yog':'Yog-Dzewa', 'mob:vault-boss-elemental':'巨型元素' }
const bossView = computed(()=>{
  const s=state.value
  if(!s) return null
  const map=s.levels.find(level=>level.id===s.currentLevelId)
  const vault=map?.typeId==='level:vault'
  if(!map?.typeId.includes('boss')&&!vault) return null
  const mob=s.mobs.find(entry=>entry.active&&entry.hp>0&&entry.levelId===map.id&&BOSS_NAMES[entry.typeId])
  if(!mob) return null
  // `BossHealthBar.update`: both fills are fractions of HT, renormalized when
  // health + shielding would exceed the bar. `Dot` (incomingDOT) has no generic
  // engine forecast yet, so the overlay stays empty.
  const max=Math.max(1,mob.ht), shielding=Math.max(0,mob.shielding ?? 0)
  let healthRatio=Math.max(0,mob.hp/max), shieldRatio=shielding/max
  if(healthRatio+shieldRatio>1){const excess=healthRatio+shieldRatio;healthRatio/=excess;shieldRatio/=excess}
  const base={ id:mob.id, cell:mob.pos, name:BOSS_NAMES[mob.typeId]!, hp:mob.hp, ht:mob.ht, shielding, healthRatio, shieldRatio, buffs:projectActorBuffViews(s,mob).slice(0,12) }
  if(mob.typeId==='mob:vault-boss-elemental'){
    const formLabel = mob.vaultBossForm==='frost' ? '冰霜形态' : mob.vaultBossForm==='shock' ? '电光形态' : '火焰形态'
    return { ...base, phase:0, phaseLabel:formLabel }
  }
  const phase = mob.typeId === 'mob:tengu' ? mob.tenguPhase : mob.typeId === 'mob:dm300' ? mob.dm300Phase : mob.typeId === 'mob:dwarf-king' ? mob.dwarfPhase : mob.typeId === 'mob:yog' ? mob.yogPhase : 0
  const phaseLabel = '阶段 ' + (mob.typeId === 'mob:dwarf-king' ? Math.min(3, (phase ?? 0) + 1) : (phase ?? 0) + 1)
  return { ...base, phase:phase ?? 0, phaseLabel }
})
const xpProgress = computed(()=>{const h=state.value?.hero;return h?Math.max(0,Math.min(1,h.experience/experienceForLevel(h.level))):0})

const carriedItems = computed(()=>inventory.value.filter(i=>i.location.kind!=='equipped'))
const selectedBag = ref<string|null>(null)
/**
 * `WndBag.lastBag`: tab the next bag window with no `preferredBag()` opens on.
 * Every bag window that opens updates it (WndBag ctor / InventoryPane).
 */
const lastBagId = ref<string|null>(null)
watch(selectedBag, id => { if (id !== null) lastBagId.value = id })
const bagDefinition = (item: ItemState) => (CONTENT_DEFINITIONS.get(item.typeId) as ItemDefinition | undefined)?.bag
const bagTabs = computed<readonly BagTabView[]>(()=>{ const s=state.value; return s ? bagTabsFor(s) : [] })
function tabBag(tab: BagTabView): ItemState | undefined { return tab.id === null ? undefined : state.value?.items.find(item => item.id === tab.id) }
/** Non-bag items placed in a container; `Bag.AC_OPEN` only opens non-empty bags. */
function bagContentsCount(bagId: string): number { return carriedItems.value.filter(item => item.location.kind === 'inventory' && item.location.containerId === bagId && !bagDefinition(item)).length }
/** Upstream WndBag: the Champion's secondWep is shown at the front of the main bag, not as an equipment slot. */
const secondWeapon = computed(()=>state.value?.hero.subclass === 'champion' ? inventory.value.find(item => item.location.kind === 'equipped' && item.location.slot === 'second-weapon') : undefined)
const containerItems = computed(()=>{
 const items = carriedItems.value.filter(item => item.location.kind === 'inventory' && item.location.containerId === selectedBag.value && !(selectedBag.value === null && bagDefinition(item)))
 return selectedBag.value === null && secondWeapon.value ? [secondWeapon.value, ...items] : items
})
const selectedBagName = computed(()=>bagTabs.value.find(tab => tab.id === selectedBag.value)?.label ?? '背包')
/** `WndBag` is also the item-selection window upstream (`WndBag.getBag(selector)`). */
const bagWindowOpen = computed(()=>request.value?.kind === 'item' || request.value?.kind === 'trinity-form')
/** Selection grid: equipped items take the backpack tab's first slots (WndBag.placeItems). */
const selectionItems = computed(()=>{
 const equipped = selectedBag.value === null ? inventory.value.filter(item => item.location.kind === 'equipped' && item.location.slot !== 'second-weapon') : []
 return [...equipped, ...containerItems.value]
})
const BAG_VISIBLE_SLOTS = 20
const emptyBagSlots = computed(()=>Math.max(0, BAG_VISIBLE_SLOTS - containerItems.value.length))
/** `Dungeon.quickslot` projection: six stable ids resolved to hero-owned items. */
const quickslotItems = computed<readonly (ItemState|null)[]>(()=>{
 const s=state.value
 if(!s)return Array.from({length:QUICKSLOT_SIZE},()=>null)
 const slots=s.quickslots ?? []
 return Array.from({length:QUICKSLOT_SIZE},(_,slot)=>{
  const entry=slots[slot]
  if(typeof entry!=='string')return null
  return s.items.find(item=>item.id===entry&&(item.location.kind==='inventory'||item.location.kind==='equipped')&&item.location.ownerId===s.hero.id) ?? null
 })
})
/** `QuickSlot.isPlaceholder` slots: quantity-0 type ids rendered greyed out. */
const quickslotPlaceholders = computed<readonly (ContentId|null)[]>(()=>{
 const slots=state.value?.quickslots ?? []
 return Array.from({length:QUICKSLOT_SIZE},(_,slot)=>{
  const entry=slots[slot]
  return isQuickslotPlaceholder(entry) ? entry.placeholder : null
 })
})
/** Toolbar label/hover text; a placeholder has no live item to present. */
function quickslotLabel(slot:number):string{
 const item=quickslotItems.value[slot]
 if(item) return item.typeId ? displayItem(item).name : '未鉴定物品'
 const placeholder=quickslotPlaceholders.value[slot]
 if(placeholder) return `${itemName(placeholder,true)}（已用尽）`
 return '空快捷栏'
}
/** `QuickSlotButton.set(item)`: first free slot, else slot 0 when full. */
function nextQuickslotFor(itemId:string):number{
 const free=nextFreeQuickslot(state.value?.quickslots ?? [])
 return free !== -1 ? free : (quickslotSlotOf(state.value?.quickslots ?? [],itemId) !== -1 ? quickslotSlotOf(state.value?.quickslots ?? [],itemId) : 0)
}
const selectedQuickslot = computed(()=>selectedItem.value?quickslotSlotOf(state.value?.quickslots ?? [],selectedItem.value.id):-1)
/** `QuickSlotButton.lastTarget`/`targetingSlot` per slot: cell memory for quick re-use. */
const quickslotLastTargets = ref<number[]>(Array.from({length:QUICKSLOT_SIZE},()=>-1))
const quickslotTargetingSlot = ref(-1)
const adjacentChest = computed(()=>{const s=scene.value;if(!s)return null;const hero=s.heroCell;const width=s.width;const found=s.heaps.find(h=>(h.type==='chest'||h.type==='locked-chest'||h.type==='crystal-chest')&&Math.max(Math.abs(h.cell%width-hero%width),Math.abs(Math.floor(h.cell/width)-Math.floor(hero/width)))===1);return found?.cell??null})
watch(()=>bagTabs.value.map(tab=>tab.id).join(','),()=>{ if (!bagTabs.value.some(tab=>tab.id===selectedBag.value)) selectedBag.value=resolveBagTab(bagTabs.value, null, lastBagId.value) })
/** Opening a bag window picks its tab with `WndBag.getBag(selector)` semantics. */
watch(()=>request.value?.requestId ?? null,()=>{
 const req=request.value
 if (!req || (req.kind !== 'item' && req.kind !== 'trinity-form')) return
 selectedBag.value=resolveBagTab(bagTabs.value, req.kind === 'item' ? preferredBagForRequest(req) : null, lastBagId.value)
})
const importName = ref('')
const spawnable = computed(()=>(props.content??[...CONTENT_DEFINITIONS.values()]).filter(c=>(c.kind==='mob'||c.kind==='item')&&c.status!=='unimplemented'))
const spawnQuery = ref(''), spawnOpen = ref(false), spawnActive = ref(0)
function spawnName(entry: ContentDefinition): string {
 const def = CONTENT_DEFINITIONS.get(entry.id) as (ContentDefinition & { displayName?: string }) | undefined
 return def?.displayName ?? entry.id
}
const spawnOptions = computed(()=>spawnable.value.map(entry=>({ id: entry.id, kind: entry.kind, status: entry.status, name: spawnName(entry) })).sort((a,b)=>a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name,'zh-Hans-CN')))
const spawnFiltered = computed(()=>{
 const q = spawnQuery.value.trim().toLowerCase()
 if(!q) return spawnOptions.value
 return spawnOptions.value.filter(entry => entry.name.toLowerCase().includes(q) || entry.id.toLowerCase().includes(q) || entry.kind.includes(q) || entry.status.includes(q))
})
const spawnSelected = computed(()=>spawnOptions.value.find(entry=>entry.id===spawnId.value) ?? null)
function openSpawn(){ spawnOpen.value=true; spawnActive.value=0 }
function onSpawnInput(){ spawnId.value=''; spawnOpen.value=true; spawnActive.value=0 }
function selectSpawn(entry: { id: string; name: string }){ spawnId.value=entry.id; spawnQuery.value=''; spawnOpen.value=false; spawnActive.value=0 }
function clearSpawn(){ spawnId.value=''; spawnQuery.value=''; spawnOpen.value=false }
function spawnKeydown(event: KeyboardEvent){
 if(event.key==='ArrowDown'){ event.preventDefault(); spawnOpen.value=true; spawnActive.value=Math.min(spawnActive.value+1, Math.max(0, spawnFiltered.value.length-1)) }
 else if(event.key==='ArrowUp'){ event.preventDefault(); spawnOpen.value=true; spawnActive.value=Math.max(0, spawnActive.value-1) }
 else if(event.key==='Enter'){ event.preventDefault(); const option=spawnFiltered.value[spawnActive.value]; if(spawnOpen.value && option) selectSpawn(option) }
 else if(event.key==='Escape'){ spawnOpen.value=false }
}
const categoryName = (category: string) => ({ weapon: '武器', armor: '护甲', food: '食物', potion: '药水', scroll: '卷轴', bag: '容器', quest: '任务', key: '钥匙', wand: '法杖', ring: '戒指', artifact: '神器', bomb: '炸弹', runestone: '符文石' } as Record<string, string>)[category] ?? category
const itemDefinitions = computed(()=> [...CONTENT_DEFINITIONS.values()].filter((entry): entry is ItemDefinition => entry.kind === 'item'))
const itemCategories = computed(()=> [...new Set(itemDefinitions.value.map(entry=>entry.category))])
const itemCatalog = computed(()=>{
 const query = itemQuery.value.trim().toLowerCase()
 return itemDefinitions.value
  .filter(entry => (!itemCategory.value || entry.category === itemCategory.value) && (!query || entry.displayName.toLowerCase().includes(query) || entry.id.toLowerCase().includes(query)))
  .slice().sort((a,b) => a.category.localeCompare(b.category) || a.displayName.localeCompare(b.displayName))
})
function giveDebugItem(entry: ItemDefinition) {
 if (entry.status === 'unimplemented') return
 const charges = entry.wand || entry.artifact ? Math.max(0, Math.min(999, debugCharges.value || 0)) : undefined
 dispatch({ type: 'dev:give-item', typeId: entry.id, level: debugLevel.value, quantity: entry.stackable ? Math.max(1, debugQuantity.value) : 1, ...(charges === undefined ? {} : { charges }) })
 notice.value = `已获得 ${entry.displayName}`
}
const inspectorCell = ref<number | null>(null)
const inspectorCollapsed = ref(false)
function trapInfoFor(c: number | null) {
 const s=state.value
 if(!s||c===null)return null
 const map=s.levels.find(level=>level.id===s.currentLevelId)
 const component=map?.components.find(entry=>entry.typeId==='engine:traps')
 const traps=component&&Array.isArray(component.data.traps)?component.data.traps as readonly {cell?:unknown;visible?:unknown;typeId?:unknown}[]:[]
 const trap=traps.find(entry=>Number(entry.cell)===c&&entry.visible===true)
 if(!trap)return null
 return trapInfo(String(trap.typeId))
}
function cellDetailsFor(c: number | null) {
 const s=state.value
 if(!s||c===null)return '尚未选择格子。'
 const level=s.levels.find(entry=>entry.id===s.currentLevelId)
 if(!level)return '尚未选择格子。'
 const coords=`坐标 ${c%level.width}, ${Math.floor(c/level.width)} · 格子 ${c}`
 const tile=scene.value?.tiles[c]
 const terrainId = tile?.terrain ?? level.terrain[c] ?? -1
 const terrain = (terrainNames as Record<number, string>)[terrainId] ?? String(terrainId)
 const lines=[coords, `地形：${terrain} · ${level.passable[c]?'可通行':'不可通行'}${level.visited[c]?' · 已探索':''}${level.heroFov[c]?' · 视野内':''}`]
 const mobs=s.mobs.filter(mob=>mob.active&&mob.levelId===level.id&&mob.pos===c)
 if(mobs.length) lines.push(`生物：${mobs.map(mob=>`${(CONTENT_DEFINITIONS.get(mob.typeId) as {displayName?:string}|undefined)?.displayName??mob.typeId} #${mob.id} HP ${mob.hp}/${mob.ht}`).join('；')}`)
 if(s.hero.pos===c) lines.push(`英雄：${HERO_CLASS_NAMES[s.hero.heroClass]} · HP ${s.hero.hp}/${s.hero.ht}${s.hero.shielding ? ` · 护盾 ${s.hero.shielding}` : ''}`)
 const heapItems=level.heaps.filter(heap=>heap.cell===c).flatMap(heap=>heap.itemIds.map(id=>s.items.find(item=>item.id===id)).filter((item): item is ItemState => !!item))
 if(heapItems.length) lines.push(`物品：${heapItems.map(item=>`${displayItem(item).name} ×${item.quantity}`).join('；')}`)
 const trap=trapInfoFor(c)
 if(trap) lines.push(`陷阱：${trap.name} — ${trap.description}`)
 const hazards=level.hazards?.filter(hazard=>hazard.cells.includes(c)).map(hazard=>hazard.kind)??[]
 if(hazards.length) lines.push(`环境：${hazards.join('、')}`)
 const transition=level.transitions.find(entry=>entry.cells.includes(c))
 if(transition) lines.push(`楼梯：${transition.kind}`)
 return lines.join('\n')
}
const inspectorDetails = computed(()=>cellDetailsFor(inspectorCell.value))
const title = computed(()=>{
 const panelTitles: Record<string,string> = {inventory:'背包',settings:'设置',pause:'冒险菜单',challenges:hasMessage('windows.wndchallenges.title') ? messageText('windows.wndchallenges.title') : '挑战',log:'冒险日志',developer:'开发工具',items:'物品调试',alchemy:'炼金',talk:talkNpcTitle.value,hero:'英雄',journal:'日志',combo:COMBO_WINDOW_TITLE,'title-notice':titleNotice.value?.title ?? '提示',quickbag:'快捷开袋',buff:activeBuff.value?.name ?? '状态说明',subclass:selectedSubclass.value?.title ?? '专精详情',monk:hasMessage('windows.wndmonkabilities.title') ? messageText('windows.wndmonkabilities.title') : '选择一门武功',victory:'获胜！',
 'hero-info':'英雄信息'}
 if (restartConfirm.value) return '重新开始冒险'
 if (request.value) return requestTitle.value
 if (trade.value) return trade.value.kind==='buy'?'购买物品':'出售物品'
 if (panel.value === 'talk') return talkNpcTitle.value
 if (panel.value) return panelTitles[panel.value] ?? '窗口'
 return ended.value==='hero-dead'?'你倒下了':ended.value==='victory'?'远征胜利':'试玩切片已完成'
})
function openTitleNotice(notice: TitleNotice){ titleNotice.value=notice; panel.value='title-notice' }
const dialogIcon = computed<WindowIconSpec|null>(()=>{
 if(panel.value==='talk') return talkNpcIcon.value
 if(panel.value==='buff') return activeBuffIcon.value
 if(panel.value==='subclass'&&selectedSubclass.value) return {kind:'subclass',subclass:selectedSubclass.value.id}
 if(panel.value==='victory') return {kind:'item',typeId:'item:amulet',identified:true}
 if(panel.value==='quickbag') return {kind:'item',typeId:'item:velvet-pouch',identified:true}
 return null
})
watch(()=>state.value?.revision,()=>{ clearTimeout(autosaveTimer); if(!state.value) return; autosaveTimer=setTimeout(()=>persistCurrentSlot(),250) })
function badgeSpriteStyle(image: number, scale = 3) {
 const size = BADGE_IMAGE_SIZE * scale
 const col = image % BADGE_ATLAS_COLUMNS
 const row = Math.floor(image / BADGE_ATLAS_COLUMNS)
 return {
  width: `${size}px`,
  height: `${size}px`,
  backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/badges.png)`,
  backgroundSize: `${BADGE_IMAGE_SIZE * BADGE_ATLAS_COLUMNS * scale}px ${BADGE_IMAGE_SIZE * BADGE_ATLAS_ROWS * scale}px`,
  backgroundPosition: `-${col * size}px -${row * size}px`,
 }
}
function showNextBadgeToast() {
 if (badgeToastTimer) { clearTimeout(badgeToastTimer); badgeToastTimer = null }
 if (!badgeToastQueue.value.length) return
 badgeToastTimer = setTimeout(() => {
  badgeToastQueue.value = badgeToastQueue.value.slice(1)
  badgeToastTimer = null
  showNextBadgeToast()
 }, 3200)
}
function queueBadgeToasts(ids: readonly string[]) {
 for (const id of ids) {
  const record = BADGE_BY_ID.get(id)
  if (!record || record.image === null || record.type === 'hidden') continue
  if (!badgeToastQueue.value.some(entry => entry.id === record.id)) badgeToastQueue.value.push(record)
 }
 if (!badgeToastTimer) showNextBadgeToast()
}
/**
 * `Badges.validateCatalogBadges` over the cross-run Journal profile
 * (game/catalog-progress.ts). JOURNAL badges unlock and toast even in seeded
 * runs — upstream `Badges.unlock` gates only non-JOURNAL badges — while the
 * LOCAL `badge:catalog-potions-scrolls` stays engine-owned through
 * `syncBadgeProfile`'s per-run merge above.
 */
function syncCatalogBadges() {
 const ids = earnedCatalogBadges({
  discoveredItems: journalProfile.value.items,
  discoveredMobs: journalProfile.value.mobs,
  discoveredPages: journalProfile.value.pages,
  readPages: journalProfile.value.readPages,
 })
 let profile = badgeProfile.value
 const newly: string[] = []
 for (const id of ids) {
  const result = unlockBadge(profile, id)
  profile = result.profile
  if (result.newlyUnlocked) newly.push(id)
 }
 // Upstream `displayBadge` shows only the highest researcher tier reached in
 // one validation (Badges.java:677), so the cascade toasts just that tier.
 const highestResearcher = [...newly].reverse().find(id => id.startsWith('badge:researcher-'))
 const toasts = highestResearcher === undefined
  ? newly
  : newly.filter(id => !id.startsWith('badge:researcher-') || id === highestResearcher)
 if (profile !== badgeProfile.value) {
  badgeProfile.value = profile
  const saved = saveBrowserBadgeProfile(profile)
  if (!saved.ok) badgeProfileError.value = saved.error
  if (toasts.length) queueBadgeToasts(toasts)
 }
}
watch(journalProfile, syncCatalogBadges)

/**
 * Merge the engine's authoritative per-run LOCAL set into the browser profile.
 * The engine owns "was this condition earned"; this function only persists it
 * and derives the GLOBAL all-classes/all-subclasses completion badges. On a
 * restored run with badges earned earlier, `silent` suppresses replayed banners.
 */
function syncBadgeProfile(silent = false) {
 const s = state.value
 if (!s) return
 const added = readRunBadges(s).filter(id => !knownRunBadges.has(id))
 for (const id of added) knownRunBadges.add(id)
 let profile = badgeProfile.value
 const newly: string[] = []
 for (const id of added) {
  if (currentCustomSeed.value && BADGE_BY_ID.get(id)?.type !== 'journal') continue
  const result = unlockBadge(profile, id)
  profile = result.profile
  if (result.newlyUnlocked) newly.push(id)
 }
 // `Badges.validateBossSlain` / `validateVictory` completion rules can cascade
 // once another class badge is present.
 for (const id of currentCustomSeed.value ? [] : earnedCompletionBadges(profile)) {
  const result = unlockBadge(profile, id)
  profile = result.profile
  if (result.newlyUnlocked) newly.push(id)
 }
 if (profile !== badgeProfile.value) {
  badgeProfile.value = profile
  const saved = saveBrowserBadgeProfile(profile)
  if (!saved.ok) badgeProfileError.value = saved.error
 }
 if (!silent && newly.length) queueBadgeToasts(newly)
}
/** Journal event stream cursor: pages are applied once per revision. */
let journalEventCursor = 0
/**
 * Restore the cross-run Journal display from the attached save's authoritative
 * `engine:journal` FOUND/READ pages. Upstream `Document` is install-wide, so a
 * loaded run must light everything its save knows; this runs only on attach
 * (start/load/import), never on floor changes, and both `markDiscovered` and
 * `markJournalRead` are add-only and write-free once recorded, so switching
 * saves never mixes pages backwards.
 */
function backfillJournalPages() {
 const s = state.value
 if (!s) return
 const profile = backfillJournalProfile(journalProfile.value, s)
 if (profile !== journalProfile.value) journalProfile.value = profile
}
/** Attach a new/restored engine and treat already-earned run badges as pre-existing. */
function attachEngine(engine: GameEngine) {
 session.attach(engine)
 const attachedMask=challengeMaskFromSystems(engine.snapshot().systems)
 if(attachedMask!==null) challengesMask.value=attachedMask
 journalEventCursor = 0
 knownRunBadges = new Set()
 quickslotLastTargets.value = Array.from({length:QUICKSLOT_SIZE},()=>-1)
 quickslotTargetingSlot.value = -1
 const attachDepth=engine.snapshot().levels.find(level=>level.id===engine.snapshot().currentLevelId)?.depth ?? 0
 introShownRegions.clear()
 introLastDepth=attachDepth
 syncBadgeProfile(true)
 backfillJournalPages()
}
watch(()=>state.value?.revision,()=>{ if(!state.value) return; syncBadgeProfile() })
watch(()=>map.value?.depth, depth=>{
 if(!depth||!state.value)return
 const previous=introLastDepth
 introLastDepth=depth
 if(depth<=previous)return
 const regionDepth=depth>=21?21:depth>=16?16:depth>=11?11:depth>=6?6:1
 if(depth!==regionDepth||introShownRegions.has(regionDepth))return
 const page=introPageForDepth(depth)
 if(journalProfile.value.pages.has(page.id)){introShownRegions.add(regionDepth);return}
 introShownRegions.add(regionDepth)
 if(!storyOpen.value)openStory(page)
 discoverJournalPage(page.id)
 const pageName=page.id.startsWith('intro:')?page.id.slice('intro:'.length):''
 if(pageName)dispatch({type:'journal-read',document:'intros',page:pageName[0]!.toUpperCase()+pageName.slice(1)},false,true)
})
// `Bones.leave()` is written by the engine on death; the browser is the profile store.
watch(()=>state.value?.bonesLeave,record=>{ if(record) persistBonesLeave(browserBonesStorage(),state.value!) })

watch(()=>state.value?.revision,()=>{
 const s=state.value
 if(!s) return
 // `Catalog.setSeen` fires from `Item.identify(byHero)` and from `Item.collect`
 // for `isIdentified()` items only (Item.java:239/269/466), so unidentified
 // pickups stay out of the profile. Shop gear is created with `identify(false)`
 // and therefore counts as seen when bought, exactly like upstream.
 const owned = s.items.filter(item => (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === s.hero.id && item.identified).map(item => item.typeId)
 const level = s.levels.find(entry => entry.id === s.currentLevelId)
 const seenMobs = level ? s.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === s.currentLevelId && level.heroFov[mob.pos]).map(mob => mob.typeId) : []
 // Only events added since the previous revision are scanned.
 const freshJournalEvents = session.events.slice(journalEventCursor)
 journalEventCursor = session.events.length
 let profile = markDiscovered(journalProfile.value, 'items', [...owned, ...identifiedTypeIds(freshJournalEvents)])
 profile = markDiscovered(profile, 'mobs', seenMobs)
 // `DocumentPage.doPickUp` / `Guidebook.doPickUp` page discovery arrives as
 // engine events; the Journal profile is the Web stand-in for Document state.
 profile = markDiscovered(profile, 'pages', journalDiscoveryPages(freshJournalEvents))
 // Mid-run `Document.readPage` state feeds `badge:rodney` and page totals.
 profile = syncJournalReadPages(profile, s)
 if(profile !== journalProfile.value) journalProfile.value = profile
 flashJournal(freshJournalEvents)
})
/** Item events whose handler flips a type's identified flag (`Item.identify` and the intuition talents). */
const IDENTIFY_ITEM_ACTIONS = new Set(['identify', 'identify-by-use', 'veterans-intuition', 'adventurers-intuition', 'thiefs-intuition', 'survivalists-intuition'])
function identifiedTypeIds(events: readonly { readonly type: string; readonly data: Record<string, unknown> }[]): string[] {
 const ids: string[] = []
 for (const event of events) {
  if (event.type !== 'item') continue
  const action = event.data.action
  if (typeof action !== 'string' || !IDENTIFY_ITEM_ACTIONS.has(action)) continue
  const typeId = event.data.typeId
  if (typeof typeId === 'string' && typeId.length > 0) ids.push(typeId)
 }
 return ids
}
function discoverJournalPage(pageId: string){ journalProfile.value = markDiscovered(journalProfile.value, 'pages', [pageId]) }
watch(ended,value=>{ if(!value) return; recordFinishedRun(); if(currentSlot.value!==null){ deleteGameSlot(currentSlot.value); currentSlot.value=null; refreshSlots() } })
watch(showDialog,async value=>{await nextTick();if(value){previousFocus=document.activeElement as HTMLElement;modal.value?.showModal()}else{modal.value?.close();previousFocus?.focus()}})
/** `Catalog.countUse` has no engine field: used-item events feed the browser profile. */
function recordCatalogUses(events: readonly { readonly type: string; readonly data: Record<string, unknown> }[]): void {
 const counts = catalogUseCounts(events)
 if (counts.size === 0) return
 let profile = journalProfile.value
 for (const [typeId, count] of counts) profile = countItemUses(profile, typeId, count)
 journalProfile.value = profile
}
function recordBestiaryEncounters(events: readonly { readonly type: string; readonly targetId: number | null; readonly data?: Record<string, unknown> }[]): void {
 const entries = bestiaryEncountersFromEvents(events, state.value?.mobs ?? [])
 if (entries.length === 0) return
 let profile = journalProfile.value
 // `Bestiary.setSeen`: seeing the entity also unlocks its catalog entry.
 profile = markDiscovered(profile, 'mobs', entries.map(entry => entry.id))
 for (const entry of entries) profile = countEncounter(profile, entry.id, entry.count)
 journalProfile.value = profile
}
function confirmRandom(request: { requestId: string; options: readonly unknown[] }) {
 const option = request.options[Math.floor(Math.random() * request.options.length)]
 if (option === undefined) return
 dispatch({ type: 'confirm', requestId: request.requestId, option: String(option), random: true })
}
function dispatch(intent: Intent, keepWalk = false, reportInvalidTarget = false){
 if(!keepWalk)stopWalk();actionMenu.value=false;error.value='';void audio.unlock()
 const before = session.events.length
 session.dispatch(intent, reportInvalidTarget ? { reportInvalidTarget: true } : undefined)
 recordCatalogUses(session.events.slice(before))
 recordBestiaryEncounters(session.events.slice(before))
 void audio.handleEvents(session.events)
}
function startScenario(id: TestScenarioId){
 const scenario=TEST_SCENARIOS.find(entry=>entry.id===id)
 if(!scenario) return
 const result=createTestScenario(id,{runId:`web-scenario-${id}-${crypto.randomUUID()}`,heroClass:scenario.heroClass,developer:true})
 if(!result.ok){ error.value=`无法载入测试场景：${result.error.message}`; scenarioOpen.value=false; return }
 stopWalk(); clearTimeout(autosaveTimer); audio.reset(); void audio.unlock()
 currentSlot.value=null; currentCustomSeed.value=null; currentDaily.value=false; currentDailyReplay.value=false; currentDailyDate.value=null; customSeedSet.value=false; challengesMask.value=0
 seed.value=scenario.seed; developer.value=true; heroClass.value=scenario.heroClass; selectedClass.value=scenario.heroClass
 attachEngine(result.engine); resetPlayClock(); presentationEpoch.value++; panel.value=null; restartConfirm.value=false; outcomeDismissed.value=false
 selected.value=null; itemId.value=null; targetingItemId.value=null; targetingKind.value=null; actionMenu.value=false
 scenarioOpen.value=false; screen.value='title'; notice.value=`测试场景 ${id} 已载入（不写入存档槽）`
 nextTick(()=>root.value?.focus())
}
function startFromHeroSelect(payload: { heroClass: HeroClass; seed: string; developer: boolean; customSeed: boolean; challengesMask: number; randomizedClass: boolean; daily: boolean; dailyReplay: boolean; dailyDate: number | null }){
 const slot = pendingSlot.value ?? firstEmptyGameSlot()
 if(slot < 1){ error.value='没有空闲的存档槽'; return }
 currentSlot.value=slot; pendingSlot.value=null
 randomizedStart.value=payload.randomizedClass
 currentDaily.value=payload.daily
 currentDailyReplay.value=payload.dailyReplay
 currentDailyDate.value=payload.daily ? payload.dailyDate : null
 // `HeroSelectScene` writes `SPDSettings.lastDaily(time)` before descending.
 if(payload.daily && !payload.dailyReplay && payload.dailyDate !== null) lastDaily.value=payload.dailyDate
 currentCustomSeed.value=payload.customSeed ? payload.seed : null
 heroClass.value=payload.heroClass; seed.value=payload.seed; developer.value=payload.developer; selectedClass.value=payload.heroClass; customSeedSet.value=payload.customSeed; challengesMask.value=payload.challengesMask; start()
}
function start(){
 stopWalk();audio.reset();void audio.unlock()
 error.value=''
 try {const result=(props.engineModule??{createGame,restoreGame}).createGame({seed:seed.value.trim() || randomDungeonSeed(),runId:`web-${crypto.randomUUID()}`,heroClass:heroClass.value,developer:developer.value,challengesMask:challengesMask.value,randomizedClass:randomizedStart.value,customSeedText:currentDaily.value&&currentDailyDate.value!==null?dailyDateText(currentDailyDate.value):(seed.value.trim() || undefined),daily:currentDaily.value||undefined,dailyReplay:currentDailyReplay.value||undefined,bones:loadBones(browserBonesStorage()) ?? undefined,journalPages:[...journalProfile.value.pages]});if(!result.ok){error.value=`此版本尚未开放此开局：${result.error.message}`;return}presentationEpoch.value++;attachEngine(result.engine);resetPlayClock();panel.value=null;restartConfirm.value=false;persistCurrentSlot();refreshSlots();selected.value=null;itemId.value=null;outcomeDismissed.value=false;targetingItemId.value=null;targetingKind.value=null;nextTick(()=>root.value?.focus())}catch(e){error.value=`无法开始冒险：${String(e)}`}
}
function restart(){restartConfirm.value=true}
function stopWalk(){ if(walkTimer!==undefined){clearTimeout(walkTimer);walkTimer=undefined} walkTarget.value=null }
function visibleEnemyIds(){ const s=state.value;if(!s)return new Set<number>();const level=s.levels.find(l=>l.id===s.currentLevelId);if(!level)return new Set<number>();return new Set(s.mobs.filter(m=>m.active&&m.hp>0&&m.alignment==='enemy'&&m.levelId===s.currentLevelId&&level.heroFov[m.pos]).map(m=>m.id)) }
function stepWalk(allowThreat=false){
 const target=walkTarget.value,s=state.value
 if(target===null||!s){stopWalk();return}
 if(s.phase.kind!=='awaiting-command'||s.hero.hp<=0){stopWalk();return}
 const level=s.levels.find(l=>l.id===s.currentLevelId)
 if(!level){stopWalk();return}
 if(s.hero.pos===target){stopWalk();return}
 // Stop for reinforcements that just entered view, and for adjacent threats.
 if(!allowThreat){
  const visible=visibleEnemyIds()
  for(const id of visible){ const m=s.mobs.find(entry=>entry.id===id); if(m&&Math.max(Math.abs(m.pos%level.width-s.hero.pos%level.width),Math.abs(Math.floor(m.pos/level.width)-Math.floor(s.hero.pos/level.width)))<=1){stopWalk();return} }
 }
 const before={pos:s.hero.pos,hp:s.hero.hp,level:s.currentLevelId}
 dispatch({type:'move',cell:target}, true)
 const after=state.value
 if(!after||after.phase.kind!=='awaiting-command'||after.hero.hp<before.hp||after.hero.pos===before.pos||after.currentLevelId!==before.level){stopWalk();return}
 if(after.hero.pos===target){stopWalk();return}
 walkTimer=setTimeout(()=>stepWalk(false),100)
}
function beginDevPick(kind: 'teleport'|'spawn'): void {
  devPick.value = kind
  actionMenu.value = false
  panel.value = null
}
function activate(cell:number){
  if (devPick.value) {
    const kind = devPick.value
    devPick.value = null
    devCell.value = cell
    selected.value = cell
    if (kind === 'teleport') {
      stopWalk()
      dispatch({ type: 'dev:teleport', depth: (map.value?.depth ?? 1) as Depth, cell })
      notice.value = `已传送到格子 ${cell}`
      return
    }
    settingsTab.value = 'developer'
    devTab.value = 'items'
    panel.value = 'settings'
    return
  }
 actionMenu.value=false
 selected.value=cell
 if(targetingKind.value?.startsWith('combo-')){
  const move=comboMoveFromTargetingKind(targetingKind.value)
  const actor=scene.value?.actors.find(a=>a.cell===cell&&a.id!==state.value?.hero.id)
  targetingKind.value=null;targetingItemId.value=null
  if(!move)return
  if(!actor){notice.value=COMBO_BAD_TARGET_MESSAGE;return}
  stopWalk();dispatch(comboMoveIntent(move,actor.id),false,true);return
 }
 if(targetingKind.value==='drink'){recordQuickslotTarget(cell);const targetItem=targetingItemId.value;targetingKind.value=null;targetingItemId.value=null;stopWalk();if(targetItem)dispatch({type:'drink',itemId:targetItem,cell});return}
 if(targetingKind.value==='ratmogrify'){const actor=scene.value?.actors.find(a=>a.cell===cell);if(actor){targetingKind.value=null;stopWalk();dispatch({type:'ratmogrify',targetId:actor.id})}return}
 if(targetingKind.value==='heroic-leap'){targetingKind.value=null;stopWalk();dispatch({type:'heroic-leap',cell});return}
 if(targetingKind.value==='elemental-blast'){targetingKind.value=null;stopWalk();dispatch({type:'elemental-blast',cell});return}
 if(targetingKind.value==='smoke-bomb'){targetingKind.value=null;stopWalk();dispatch({type:'smoke-bomb',cell});return}
 if(targetingKind.value==='spectral-blades'){targetingKind.value=null;stopWalk();dispatch({type:'spectral-blades',cell});return}
 if(targetingKind.value==='feint'){targetingKind.value=null;stopWalk();dispatch({type:'feint',cell});return}
 if(targetingKind.value==='warp-beacon'){targetingKind.value=null;stopWalk();dispatch({type:'warp-beacon',cell});return}
 if(targetingKind.value==='death-mark'){targetingKind.value=null;stopWalk();dispatch({type:'death-mark',cell});return}
 if(targetingKind.value==='challenge'){targetingKind.value=null;stopWalk();dispatch({type:'challenge',cell});return}
 if(targetingKind.value==='guiding-light'){targetingKind.value=null;stopWalk();dispatch({type:'guiding-light',cell}, false, true);return}
 if(targetingKind.value==='smite'){targetingKind.value=null;stopWalk();dispatch({type:'smite',cell});return}
 if(targetingKind.value==='flash'){targetingKind.value=null;stopWalk();dispatch({type:'flash',cell});return}
 if(targetingKind.value==='shield-of-light'){targetingKind.value=null;stopWalk();dispatch({type:'shield-of-light',cell});return}
 if(targetingKind.value==='sunray'){targetingKind.value=null;stopWalk();dispatch({type:'sunray',cell});return}
 if(targetingKind.value==='lay-on-hands'){targetingKind.value=null;stopWalk();dispatch({type:'lay-on-hands',cell});return}
 if(targetingKind.value==='holy-lance'){targetingKind.value=null;stopWalk();dispatch({type:'holy-lance',cell});return}
 if(targetingKind.value==='mnemonic-prayer'){targetingKind.value=null;stopWalk();dispatch({type:'mnemonic-prayer',cell});return}
 if(targetingKind.value==='bless'){targetingKind.value=null;stopWalk();dispatch({type:'bless',cell});return}
 if(targetingKind.value==='hallowed-ground'){targetingKind.value=null;stopWalk();dispatch({type:'hallowed-ground',cell});return}
 if(targetingKind.value==='wall-of-light'){targetingKind.value=null;stopWalk();dispatch({type:'wall-of-light',cell});return}
 if(targetingKind.value==='ally-warp'){targetingKind.value=null;stopWalk();dispatch({type:'ally-warp',cell});return}
 if(targetingKind.value==='weapon-ability'){targetingKind.value=null;stopWalk();dispatch({type:'weapon-ability',cell});return}
 if(targetingKind.value==='power-of-many'){targetingKind.value=null;stopWalk();dispatch({type:'power-of-many',cell});return}
 if(targetingKind.value==='spirit-hawk'){targetingKind.value=null;stopWalk();dispatch({type:'spirit-hawk',cell});return}
 if(targetingKind.value==='monk-flurry'){targetingKind.value=null;stopWalk();dispatch({type:'monk-ability',ability:'flurry',cell});return}
 if(targetingKind.value==='monk-dash'){targetingKind.value=null;stopWalk();dispatch({type:'monk-ability',ability:'dash',cell});return}
 if(targetingKind.value==='monk-dragon-kick'){targetingKind.value=null;stopWalk();dispatch({type:'monk-ability',ability:'dragon-kick',cell});return}
 if(targetingKind.value==='shockwave'){targetingKind.value=null;stopWalk();dispatch({type:'shockwave',cell});return}
 if(targetingKind.value==='wild-magic'){targetingKind.value=null;stopWalk();dispatch({type:'wild-magic',cell});return}
 if(targetingKind.value==='shadow-clone'){targetingKind.value=null;stopWalk();dispatch({type:'shadow-clone',cell});return}
 if(targetingKind.value==='elemental-strike'){targetingKind.value=null;stopWalk();dispatch({type:'elemental-strike',cell});return}
 if(targetingKind.value==='trinity-mind'){targetingKind.value=null;stopWalk();dispatch({type:'trinity',form:'mind',cell});return}
 if(targetingKind.value==='sandals-root'){const artifactId=targetingItemId.value;targetingKind.value=null;targetingItemId.value=null;stopWalk();if(artifactId)dispatch({type:'use',itemId:artifactId,action:'root',cell},false,true);return}
 if(targetingKind.value?.startsWith('use-action-')){recordQuickslotTarget(cell);const action=targetingKind.value.slice('use-action-'.length) as 'cast'|'insert';const targetItemId=targetingItemId.value;targetingKind.value=null;targetingItemId.value=null;stopWalk();if(targetItemId)dispatch({type:'use',itemId:targetItemId,action,cell},false,true);return}
 if(targetingItemId.value&&targetingKind.value){recordQuickslotTarget(cell);const itemId=targetingItemId.value,kind=targetingKind.value;targetingItemId.value=null;targetingKind.value=null;stopWalk();dispatch({type:kind as Exclude<typeof kind,ComboTargetingKind>,itemId,cell});return}
 if(panel.value||request.value||!canAct.value)return
 stopWalk()
 if(cell===state.value?.hero.pos)return
 const actor=scene.value?.actors.find(a=>a.cell===cell)
 if(actor){dispatch({type:'attack',targetId:actor.id});return}
 walkTarget.value=cell
 stepWalk(true)
}

function recordQuickslotTarget(cell:number){const slot=quickslotTargetingSlot.value;if(slot>=0){quickslotLastTargets.value=[...quickslotLastTargets.value];quickslotLastTargets.value[slot]=cell;quickslotTargetingSlot.value=-1}}
function cancelTargeting(){targetingItemId.value=null;targetingKind.value=null;quickslotTargetingSlot.value=-1;stopWalk()}
function key(e:KeyboardEvent){
 if(!state.value||e.isComposing||e.repeat||showDialog.value||storyOpen.value||e.ctrlKey||e.altKey||e.metaKey)return
 const el=e.target as HTMLElement;if(el.closest('input,textarea,select,button,[contenteditable=true]'))return
 const k=e.key.toLowerCase()
 if(k==='b'&&e.shiftKey){e.preventDefault();openQuickBag();return}
 if(k==='b'){e.preventDefault();panel.value='inventory';return}
 if(k==='j'){e.preventDefault();if(state.value)openJournalPanel();return}
 if(k==='escape'){if(actionMenu.value){actionMenu.value=false;return}if(targetingItemId.value||targetingKind.value){cancelTargeting();return}panel.value='pause';return}
 if(k==='e'||k==='i'){e.preventDefault();inspectHoveredCell();return}
 if(!canAct.value)return
 if(k===' '){e.preventDefault();dispatch({type:'wait'});return}
 if(k==='z'){e.preventDefault();dispatch({type:'rest'});return}
 const dirs:Record<string,[number,number]>={arrowup:[0,-1],w:[0,-1],arrowdown:[0,1],s:[0,1],arrowleft:[-1,0],a:[-1,0],arrowright:[1,0],d:[1,0]}
 const dir=dirs[k],s=scene.value;if(!dir||!s)return;e.preventDefault();const x=s.heroCell%s.width+dir[0],y=Math.floor(s.heroCell/s.width)+dir[1];if(x>=0&&y>=0&&x<s.width&&y<s.height)activate(x+y*s.width)
}
function cancelSelection(){const r=request.value;if(!r||r.cancel==='forbidden')return;if(r.cancel==='confirm-consumption'&&!cancelConfirm.value){cancelConfirm.value=true;return}dispatch({type:'cancel',requestId:r.requestId});cancelConfirm.value=false}
function close(){
 if(panel.value==='victory')return
 if(panel.value==='challenges'){if(challengesRef.value?.back())return;panel.value='pause';return}
 if(panel.value==='hero-info'){if(heroInfoRef.value?.back())return;panel.value=null;return}
 if(panel.value==='quickbag'&&quickBagRef.value?.back())return
 if(panel.value==='subclass'){
  if(subclassRef.value?.back())return
  panel.value='hero';return
 }
 if(panel.value==='journal'&&journalRef.value?.back())return
 if(panel.value==='inventory'&&itemId.value){itemId.value=null;return}
 if(request.value){cancelSelection();return}
 if(trade.value){trade.value=null;return}
 if(panel.value==='settings'){closeSettings();return}
 if(panel.value==='inspect'){panel.value=null;inspectView.value=null;return}
 if(panel.value==='buff')buffInfo.value=null
 panel.value=null;restartConfirm.value=false;if(ended.value)outcomeDismissed.value=true;itemId.value=null
}
function returnToMenu(){stopWalk();clearTimeout(autosaveTimer);persistCurrentSlot();freezePlayClock();state.value=null;currentSlot.value=null;screen.value='title';panel.value=null;restartConfirm.value=false;selected.value=null;itemId.value=null;targetingItemId.value=null;targetingKind.value=null;actionMenu.value=false;inspectView.value=null;settingsOrigin.value=null;notice.value='';refreshSlots();nextTick(()=>{root.value?.focus();maybeShowVictoryCongrats()})}
function selectItem(item:ItemState){const r=request.value;if(r?.kind==='item'||r?.kind==='trinity-form'){if(r.candidates.includes(item.id))dispatch({type:'select-item',requestId:r.requestId,itemId:item.id})}else itemId.value=item.id}
function beginRatmogrify(){if(!canAct.value)return;targetingKind.value='ratmogrify';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginHeroicLeap(){if(!canAct.value)return;targetingKind.value='heroic-leap';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginElementalBlast(){if(!canAct.value)return;dispatch({type:'elemental-blast'});panel.value=null}
function beginSmokeBomb(){if(!canAct.value)return;targetingKind.value='smoke-bomb';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginSpectralBlades(){if(!canAct.value)return;targetingKind.value='spectral-blades';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginFeint(){if(!canAct.value)return;targetingKind.value='feint';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginTrinity(form:'body'|'mind'|'spirit'){if(!canAct.value)return;if(form==='mind'){targetingKind.value='trinity-mind';targetingItemId.value=null;panel.value=null;itemId.value=null;return}dispatch({type:'trinity',form});panel.value=null}
function beginElementalStrike(){if(!canAct.value)return;targetingKind.value='elemental-strike';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginNaturesPower(){if(!canAct.value)return;dispatch({type:'natures-power'});panel.value=null}
function beginShadowClone(){if(!canAct.value)return;targetingKind.value='shadow-clone';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginWildMagic(){if(!canAct.value)return;targetingKind.value='wild-magic';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginShockwave(){if(!canAct.value)return;targetingKind.value='shockwave';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginPowerOfMany(){if(!canAct.value)return;targetingKind.value='power-of-many';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginWarpBeacon(){if(!canAct.value)return;targetingKind.value='warp-beacon';targetingItemId.value=null;panel.value=null;itemId.value=null}
function clearWarpBeacon(){if(!canAct.value)return;dispatch({type:'warp-beacon-clear'});panel.value=null}
function beginDeathMark(){if(!canAct.value)return;targetingKind.value='death-mark';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginChallenge(){if(!canAct.value)return;targetingKind.value='challenge';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginAscendedForm(){if(!canAct.value)return;dispatch({type:'ascended-form'});panel.value=null}
function beginClericSpell(id:ClericBasicSpellId|ClericTier3SpellId|ClericAscendedSpellId){if(!canAct.value)return;panel.value=null;itemId.value=null;targetingItemId.value=null;if(id==='guiding-light'){targetingKind.value='guiding-light';return}if(id==='smite'){targetingKind.value='smite';return}if(id==='flash'){targetingKind.value='flash';return}targetingKind.value=null;dispatch({type:id}, false, true)}
function beginShieldOfLight(){if(!canAct.value)return;targetingKind.value='shield-of-light';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginSunray(){if(!canAct.value)return;targetingKind.value='sunray';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginLayOnHands(){if(!canAct.value)return;targetingKind.value='lay-on-hands';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginHolyLance(){if(!canAct.value)return;targetingKind.value='holy-lance';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginMnemonicPrayer(){if(!canAct.value)return;targetingKind.value='mnemonic-prayer';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginBless(){if(!canAct.value)return;targetingKind.value='bless';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginHallowedGround(){if(!canAct.value)return;targetingKind.value='hallowed-ground';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginWallOfLight(){if(!canAct.value)return;targetingKind.value='wall-of-light';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginAllyWarp(){if(!canAct.value)return;targetingKind.value='ally-warp';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginCloakStealth(){if(!canAct.value)return;dispatch({type:'cloak-stealth'});panel.value=null}
function beginBerserk(){if(!canAct.value)return;dispatch({type:'berserk'});panel.value=null}
function beginFreerun(){if(!canAct.value)return;dispatch({type:'freerun'});panel.value=null}
/** `WndMonkAbilities` rows; the window replaces the inline buttons' long list. */
const monkAbilities = computed(()=> state.value && state.value.hero.subclass === 'monk'
 ? monkAbilityRows(state.value.hero, state.value.scheduler.now) : [])
function chooseMonkAbility(ability: MonkAbilityId){ panel.value = null; beginMonkAbility(ability) }
function beginMonkAbility(ability:'flurry'|'focus'|'dash'|'dragon-kick'|'meditate'){if(!canAct.value)return;if(ability==='focus'||ability==='meditate'){dispatch({type:'monk-ability',ability});panel.value=null;return}targetingKind.value=ability==='flurry'?'monk-flurry':ability==='dash'?'monk-dash':'monk-dragon-kick';targetingItemId.value=null;panel.value=null;itemId.value=null}
function openSettings(origin: 'pause'|null = null){
 settingsOrigin.value=origin
 panel.value='settings'
}
function closeSettings(){
 const origin=settingsOrigin.value
 settingsOrigin.value=null
 panel.value=origin==='pause'?'pause':null
}
/** Read-only WndInfo* projection; never dispatches a gameplay command. */
function openInspect(cell: number | null){
 if(cell===null||!state.value)return
 if(request.value||trade.value||restartConfirm.value)return
 const view=projectInspect(state.value,scene.value,cell)
 if(!view)return
 stopWalk();actionMenu.value=false;itemId.value=null
 inspectView.value=view
 panel.value='inspect'
}
function inspectHoveredCell(){openInspect(inspectorCell.value??selected.value??state.value?.hero.pos??null)}
function openHeroFromInspect(){panel.value='hero';inspectView.value=null}
/** WndInfoBuff: read-only description projection, opened from a status icon. */
function openBuff(id:string){
 if(!state.value)return
 stopWalk();actionMenu.value=false;itemId.value=null
 buffInfo.value=id
 panel.value='buff'
}
/** WndInfoSubclass: read-only subclass description + tier-3 talents. */
function openSubclass(){
 if(!state.value?.hero.subclass)return
 stopWalk();actionMenu.value=false;itemId.value=null
 panel.value='subclass'
}
/** WndQuickBag: long-press inventory button / Shift+B / action menu. */
function openQuickBag(containerId?: string | null){
 if(!state.value||request.value||trade.value||restartConfirm.value)return
 stopWalk();actionMenu.value=false;itemId.value=null;actionMenu.value=false
 quickBagContainer.value=containerId
 panel.value='quickbag'
}
/** `Bag.AC_OPEN`: show that bag's own contents, and nothing at all when it is empty. */
function openBagWindow(bag: ItemState){
 if(!bagDefinition(bag)||bagContentsCount(bag.id)===0)return
 itemId.value=null
 openQuickBag(bag.id)
}
function useQuickBagItem(item:ItemState){panel.value=null;useItemAction(item)}
let inventoryPressTimer: ReturnType<typeof setTimeout> | undefined
let suppressInventoryClick = false
function inventoryPressStart(){
 clearTimeout(inventoryPressTimer)
 if(!state.value)return
 inventoryPressTimer=setTimeout(()=>{suppressInventoryClick=true;openQuickBag()},450)
}
function inventoryPressEnd(){clearTimeout(inventoryPressTimer);inventoryPressTimer=undefined}
let waitPressTimer: ReturnType<typeof setTimeout> | undefined
let suppressWaitClick = false
function waitPressStart(){
 clearTimeout(waitPressTimer)
 if(!canAct.value)return
 waitPressTimer=setTimeout(()=>{suppressWaitClick=true;dispatch({type:'rest'})},450)
}
function waitPressEnd(){clearTimeout(waitPressTimer);waitPressTimer=undefined}
function waitToolbarClick(){
 if(suppressWaitClick){suppressWaitClick=false;return}
 dispatch({type:'wait'})
}
function openInventoryPanel(){
 if(suppressInventoryClick){suppressInventoryClick=false;return}
 actionMenu.value=false
 selectedBag.value=resolveBagTab(bagTabs.value, null, lastBagId.value)
 panel.value='inventory'
}
function maybeShowVictoryCongrats(){
 if(!isBadgeUnlocked(badgeProfile.value,'badge:victory')||victoryNagged())return
 markVictoryNagged()
 panel.value='victory'
}
function openCombo(){
 if(!canAct.value||!comboView.value||comboView.value.highestMove===null)return
 stopWalk();actionMenu.value=false;itemId.value=null;targetingItemId.value=null;targetingKind.value=null;panel.value='combo'
}
function chooseComboMove(move:ComboMoveId){
 const entry=comboView.value?.moves.find(entry=>entry.id===move)
 if(!canAct.value||!entry?.available)return
 panel.value=null;itemId.value=null;targetingItemId.value=null
 const kind=comboTargetingKind(move)
 if(kind===null){targetingKind.value=null;stopWalk();dispatch(comboMoveIntent(move),false,true);return}
 targetingKind.value=kind;stopWalk()
}
function weaponAbilityName(){ const id=state.value?.hero.equipment.weapon; const type=id?state.value?.items.find(item=>item.id===id)?.typeId:undefined; return ({'item:dagger':'突刺','item:shortsword':'顺劈','item:worn-shortsword':'顺劈','item:sword':'顺劈','item:mace':'重击','item:battle-axe':'重击','item:rapier':'突刺','item:round-shield':'格挡','item:spear':'刺击','item:gloves':'连击','item:sai':'连击','item:longsword':'顺劈','item:greatsword':'顺劈','item:quarterstaff':'防御姿态','item:scimitar':'剑舞','item:whip':'横扫','item:flail':'旋转','item:sickle':'收割','item:greataxe':'处决'} as Record<string,string>)[type??'']??'武器技能' }
function weaponAbilityNeedsTarget(){ const id=state.value?.hero.equipment.weapon; if(!id)return true; const type=state.value?.items.find(item=>item.id===id)?.typeId; return !['item:quarterstaff','item:round-shield','item:flail','item:scimitar'].includes(type??'') }
function beginWeaponAbility(){if(!canAct.value)return;if(!weaponAbilityNeedsTarget()){dispatch({type:'weapon-ability',cell:state.value?.hero.pos??0});panel.value=null;return}targetingKind.value='weapon-ability';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginAuraOfProtection(){if(!canAct.value)return;dispatch({type:'aura-of-protection'});panel.value=null}
function beginCleanse(){if(!canAct.value)return;dispatch({type:'cleanse'});panel.value=null}
function beginHolyIntuition(){if(!canAct.value)return;dispatch({type:'holy-intuition'});panel.value=null}
function beginSpiritHawk(){if(!canAct.value)return;targetingKind.value='spirit-hawk';targetingItemId.value=null;panel.value=null;itemId.value=null}
function beginEndure(){if(!canAct.value)return;dispatch({type:'endure'});panel.value=null}
function secondaryItemAction(item: ItemState | undefined): 'throw' | null {
 if(!item||!canAct.value)return null
 const definition=ITEM_DEFINITIONS_BY_ID.get(item.typeId)
 const primary=itemPresentation(item).action
 // Hero.throwItem accepts any carried item; the engine's generic throw path
 // supports non-weapons. Weapons only expose their missile throw action.
 if(!definition || primary==='throw' || definition.weapon || definition.category==='bag') return null
 return 'throw'
}
function canSealTransfer(item: ItemState | undefined){ return !!item && item.typeId === 'item:broken-seal' && item.location.kind === 'inventory' && !!state.value?.hero.talents?.['runic-transference'] && !!state.value?.hero.equipment.armor }
function sealTransferSelected(){ if(selectedItem.value&&canSealTransfer(selectedItem.value)) dispatch({type:'seal-transfer'}) }
function canImbue(item: ItemState | undefined){ const staff=state.value?.items.find(entry=>entry.id===state.value?.hero.equipment.weapon); return !!item && item.location.kind === 'inventory' && !!ITEM_DEFINITIONS_BY_ID.get(item.typeId)?.wand && staff?.typeId === 'item:mages-staff' }
function imbueSelected(){ const item=selectedItem.value; if(item&&canImbue(item)) dispatch({type:'imbue-wand',wandId:item.id}) }
function canEquipSecondary(item: ItemState | undefined){ return !!item && state.value?.hero.subclass === 'champion' && item.location.kind === 'inventory' && !!ITEM_DEFINITIONS_BY_ID.get(item.typeId)?.weapon }
function equipSecondarySelected(){ const item=selectedItem.value; if(item&&canEquipSecondary(item)) dispatch({type:'equip-secondary',itemId:item.id}) }
function useItemAction(item: ItemState | undefined, override?: 'throw'){stopWalk();if(!item)return;const action=override ?? itemPresentation(item).action;if(!action||!canAct.value)return;actionMenu.value=false;if(action==='drink'&&item.typeId==='item:potion-of-dragons-breath'){targetingItemId.value=item.id;targetingKind.value='drink';panel.value=null;itemId.value=null;return}if(action==='zap'||action==='scry'||action==='throw'||action==='shoot'){targetingItemId.value=item.id;targetingKind.value=action;panel.value=null;itemId.value=null;return}dispatch({type:action,itemId:item.id})}
/**
 * Runs one upstream artifact action from the item detail pane. Immediate
 * actions dispatch the same command headless uses; ROOT only arms the existing
 * cell-targeting overlay, so cancelling sends no command and cannot spend a
 * turn. Engine rejections are surfaced verbatim.
 */
function runArtifactAction(view: ArtifactActionView){
 const item=selectedItem.value
 if(!item||!canAct.value)return
 actionMenu.value=false
 if(view.needsTarget){
  stopWalk()
  targetingItemId.value=item.id
  targetingKind.value='sandals-root'
  panel.value=null
  itemId.value=null
  return
 }
 dispatch(artifactActionCommand(view,item.id),false,true)
}
function useSecondaryItemAction(){const item=selectedItem.value;const action=secondaryItemAction(item);if(item&&action)useItemAction(item,action)}
function dropSelected(){if(!selectedItem.value)return;dispatch({type:'drop',itemId:selectedItem.value.id});itemId.value=null}
function useItem(){useItemAction(selectedItem.value)}
/** `QuickSlotButton`/Toolbar: the engine owns the default action and errors. */
function clickQuickslot(slot:number){
 if(!canAct.value)return
 if(quickslotPlaceholders.value[slot]){
  // `QuickSlotButton.enableSlot` disables a quantity-0 placeholder; the engine
  // rejects `use-quickslot` with invalid-target, so the toolbar only hints why.
  notice.value='快捷栏物品已用尽，该槽位只是占位'
  return
 }
 if(!quickslotItems.value[slot])return
 stopWalk();actionMenu.value=false;error.value='';void audio.unlock()
 const result=session.dispatch({type:'use-quickslot',slot},{handledErrorCodes:['targeting-required']})
 void audio.handleEvents(session.events)
 if(result&&!result.ok&&result.error.code==='targeting-required'){
  const action=typeof result.error.details.action==='string'?result.error.details.action:''
  // `QuickSlotButton.onClick`: a second click on the same slot auto-aims at the
  // remembered target when it is still in view, otherwise it re-opens targeting.
  const last=quickslotLastTargets.value[slot] ?? -1
  if(last>=0&&map.value?.heroFov[last]){
    executeQuickslotTarget(slot,action,last)
  }else{
    armQuickslotTargeting(slot,action)
  }
 }
}
/** `QuickSlotButton.autoAim` slice: reuse the remembered cell if the engine accepts it. */
function executeQuickslotTarget(slot:number,action:string,cell:number){
 const id=quickslotItemId(state.value?.quickslots?.[slot] ?? null)
 if(!id)return
 if(action==='cast'||action==='insert'){dispatch({type:'use',itemId:id,action,cell},false,true);return}
 if(action==='zap'||action==='scry'||action==='throw'||action==='shoot'||action==='drink'){dispatch({type:action as Exclude<typeof action,'cast'|'insert'>,itemId:id,cell});return}
 notice.value='该物品需要目标，但 Web 端尚未接入这种目标类型'
}
/** Engine said the item needs a cell: reuse the existing target overlay. */
function armQuickslotTargeting(slot:number,action:string){
 const id=quickslotItemId(state.value?.quickslots?.[slot] ?? null)
 if(!id)return
 if(action==='cast'||action==='insert'){
  targetingKind.value=(`use-action-${action}`) as typeof targetingKind.value
 }else if(action==='zap'||action==='scry'||action==='throw'||action==='shoot'||action==='drink'){
  targetingKind.value=action
 }else{
  notice.value='该物品需要目标，但 Web 端尚未接入这种目标类型'
  return
 }
 targetingItemId.value=id
 quickslotTargetingSlot.value=slot
 panel.value=null
 itemId.value=null
 stopWalk()
}
/** Upstream `QuickSlotButton.itemSelector`: only items with a default action. */
function canAssignQuickslot(item:ItemState|undefined){
 if(!item||!canAct.value)return false
 const definition=ITEM_DEFINITIONS_BY_ID.get(item.typeId)
 return !!definition&&(definition.defaultAction!==null||definition.equipmentSlot!==null)
}
function assignQuickslotTo(item:ItemState|undefined,slot:number){
 if(!item||!canAssignQuickslot(item))return
 dispatch({type:'quick-slot',slot,itemId:item.id})
}
function assignQuickslotNext(item:ItemState|undefined){
 if(!item)return
 assignQuickslotTo(item,nextQuickslotFor(item.id))
}
function clearSelectedQuickslot(){
 const item=selectedItem.value
 const slot=selectedQuickslot.value
 if(!item||slot<0)return
 dispatch({type:'quick-slot',slot})
}
function refreshSlots(){ playSlots.value = listGameSlots(slotSort.value) }
const freeSlot = computed(()=>{ const used=new Set(playSlots.value.map(slot=>slot.slot)); for(let i=1;i<=MAX_GAME_SLOTS;i++) if(!used.has(i)) return i; return null })
let autosaveTimer: ReturnType<typeof setTimeout> | undefined
function persistCurrentSlot(){
 if(!state.value) return
 const slot=currentSlot.value
 if(!slot) return
 try { const r=session.save(); if(r.ok) writeGameSlot(slot,r.save,{customSeed:currentCustomSeed.value,playTimeMs:playElapsedMs()}) } catch {}
}
function saveLocal(){
 storageError.value=''
 try {
  if(!currentSlot.value) currentSlot.value=firstEmptyGameSlot()
  const r=session.save(); if(!r.ok) throw new Error(r.error.message)
  const written=writeGameSlot(currentSlot.value,r.save,{customSeed:currentCustomSeed.value,playTimeMs:playElapsedMs()})
  if(!written) throw new Error('写入存档槽失败（浏览器存储可能已满）')
  notice.value='存档已保存'; refreshSlots()
 } catch(e){ storageError.value=`保存失败：${String(e)}` }
}
function restore(value:unknown, slot: number | null = null, playTimeMs = 0){
 stopWalk(); audio.reset()
 const r=(props.engineModule??{createGame,restoreGame}).restoreGame(value)
 if(!r.ok) throw new Error(r.error.message)
 presentationEpoch.value++; attachEngine(r.engine); resetPlayClock(playTimeMs)
 const restoredWorld=r.engine.snapshot()
 currentDaily.value=restoredWorld.daily===true
 currentDailyReplay.value=restoredWorld.dailyReplay===true
 currentDailyDate.value=currentDaily.value ? dailyDateFromSeed(restoredWorld.seed) : null
 if(currentDaily.value && currentDailyDate.value !== null && currentDailyDate.value > lastDaily.value) lastDaily.value=currentDailyDate.value
 if(slot !== null) currentSlot.value=slot
 else if(!currentSlot.value) currentSlot.value=firstEmptyGameSlot()
 panel.value=null; outcomeDismissed.value=false; selected.value=null; itemId.value=null; targetingItemId.value=null; targetingKind.value=null; notice.value='存档已载入'
 persistCurrentSlot(); refreshSlots()
}
function continueSlot(slot: number){
 storageError.value=''
 const record=readGameSlot(slot)
 if(!record){ error.value='该存档已不存在'; refreshSlots(); return }
 currentSlot.value=slot; currentCustomSeed.value=record.customSeed
 try { restore(record.envelope, slot, record.playTimeMs) } catch(e){ error.value=`载入失败：${String(e)}` }
}
function newGameInSlot(slot: number){ pendingSlot.value=slot; selectedClass.value=null; screen.value='hero' }
function removeSlot(slot: number){ deleteGameSlot(slot); if(currentSlot.value===slot) currentSlot.value=null; refreshSlots() }
function clearRankings(){ rankingRows.value=[]; rankingDaily.value=loadDailyHistory(); if(!clearStoredRankings()) storageError.value='清除排行榜失败（浏览器存储不可用）'; else rankingDaily.value=loadDailyHistory() }
function openRankings(){ rankingRows.value = [...loadRankings()]; rankingDaily.value=loadDailyHistory(); screen.value = 'rankings' }
/** `WndGame` Start/Rankings only exist without a living hero. */
function openRankingsFromRun(){ returnToMenu(); openRankings() }
function startRunFromDeath(){
 const deadClass=state.value?.hero.heroClass ?? heroClass.value
 returnToMenu()
 heroClass.value=deadClass
 selectedClass.value=deadClass
 pendingSlot.value=firstEmptyGameSlot()
 customSeedSet.value=false
 screen.value='hero'
}
function recordFinishedRun(){
 const s=state.value; if(!s)return
 if(currentDaily.value) rankingsAutoDailies.value=true
 // A slot record with no custom seed means the run is known to be normal;
 // scenario/imported runs without a slot keep the adapter's explicit
 // "custom seed unknown" policy and report it in the row metadata.
 const customSeedText = currentDaily.value && currentDailyDate.value !== null
  ? dailyDateText(currentDailyDate.value)
  : currentCustomSeed.value ?? (currentSlot.value !== null ? '' : undefined)
 const outcome = recordRunRanking(s, { customSeedText, gameVersion: APP_VERSION, daily: currentDaily.value, dailyReplay: currentDailyReplay.value })
 rankingDaily.value=loadDailyHistory()
 rankingRows.value = [...outcome.rows]
 if(!outcome.saved && !outcome.duplicate) storageError.value='排行榜保存失败（浏览器存储不可用）'
 if(outcome.duplicate || !outcome.record) return
 let profile=badgeProfile.value
 const newly: string[]=[]
 // `Badges.validateHighScore` runs before upstream's daily early-return, so a
 // daily result is eligible. Only a fully authoritative score may unlock a
 // tier: `scoreComplete` is false for imported/pre-quest saves whose missing
 // statistics would make the total partial.
 const highScore = !currentCustomSeed.value && outcome.meta?.scoreComplete === true
  ? earnedHighScoreBadges(outcome.meta.breakdown.totalScore)
  : []
 for(const id of highScore){
  const result=unlockBadge(profile,id); profile=result.profile
  if(result.newlyUnlocked) newly.push(id)
 }
 if(profile!==badgeProfile.value){ badgeProfile.value=profile; saveBrowserBadgeProfile(profile); queueBadgeToasts(newly) }
 // `daily_desc`: daily runs are not eligible for the games-played/completion badges.
 if(currentDaily.value) return
 for(const id of currentCustomSeed.value ? [] : gamesPlayedBadges(outcome.totalNumber, outcome.wonNumber)){
  const result=unlockBadge(profile,id); profile=result.profile
  if(result.newlyUnlocked) newly.push(id)
 }
 for(const id of currentCustomSeed.value ? [] : earnedCompletionBadges(profile)){
  const result=unlockBadge(profile,id); profile=result.profile
  if(result.newlyUnlocked) newly.push(id)
 }
 if(profile!==badgeProfile.value){ badgeProfile.value=profile; saveBrowserBadgeProfile(profile); queueBadgeToasts(newly) }
}
function openJournal(){ journalTab.value = journalTab.value ?? 'badges'; screen.value = 'journal' }
function openPlay(){ refreshSlots(); if(playSlots.value.length>0){ screen.value='start' } else { pendingSlot.value=firstEmptyGameSlot(); screen.value='hero' } }
function toggleSlotSort(){ slotSort.value = slotSort.value==='level' ? 'recent' : 'level'; saveSlotSort(slotSort.value); refreshSlots() }
async function importFile(e:Event){storageError.value='';const input=e.target as HTMLInputElement;const file=input.files?.[0];if(!file)return;importName.value=file.name;try{if(file.size>20_000_000)throw new Error('存档文件超过 20 MB');restore(JSON.parse(await file.text()))}catch(err){storageError.value=`导入失败：${String(err)}`}finally{input.value=''}}
function download(value:unknown,name:string){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportSave(){try{const r=session.save();if(!r.ok)throw new Error(r.error.message);download(r.save,`dungeon-${r.save.runId}.json`)}catch(e){storageError.value=`导出失败：${String(e)}`}}
function downloadText(text:string,name:string){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function report(){
 const s=state.value, map=s?.levels.find(l=>l.id===s.currentLevelId)
 const now=new Date(), stamp=`${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}-${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}`
 const lines:string[]=[
  'Shattered Dungeon Web · 问题报告',
  `生成时间：${now.toISOString()}`,
  `页面：${location.href}`,
  `语言/视口/DPR：${navigator.language} · ${innerWidth}×${innerHeight} · ${devicePixelRatio}`,
  `UA：${navigator.userAgent}`,
  '',
  `种子：${s?.seed ?? '未开始'}`,
  `局 ID：${s?.runId ?? '无'}`,
  `版本/修订：schema ${s?.schemaVersion ?? '?'} · revision ${s?.revision ?? '?'}`,
  `当前层：第 ${map?.depth ?? '?'} 层 · ${map?.typeId ?? '无'}`,
  `英雄：Lv.${s?.hero.level ?? '?'} · HP ${s?.hero.hp ?? '?'}/${s?.hero.ht ?? '?'} · 力量 ${s?.hero.strength ?? '?'} · 位置 ${s?.hero.pos ?? '?'}`,
  `阶段：${s?.phase.kind ?? '无'} · 是否可行动：${canAct.value ? '是' : '否'}`,
  `开发局：${s?.developer.enabled ? (s.developer.tainted ? '启用（已产生调试改动）' : '启用') : '关闭'} · 全视野 ${s?.developer.fullVision ? '开' : '关'} · 无敌 ${s?.developer.invulnerable ? '开' : '关'}`,
  `动画/面板：${motionMode.value === 'off' ? '静态' : '动画'} · ${panel.value ?? '无'} · 提示：${notice.value || '无'}`,
  `当前错误：${error.value || '无'}`,
  `存储错误：${storageError.value || '无'}`,
  '',
  '已知差异：',
  ...differences.map(item=>`- ${item}`),
  '',
  '最近日志：',
  ...(s?.log.filter(entry=>entry.level!=='debug' && entry.messageKey!=='engine.move').slice(-40).map(entry=>`- ${logText(entry)}`) ?? ['- 无']),
  '',
  '最近命令：',
  ...(session.history.slice(-40).map(entry=>{const input=entry.input as {type?:string}|null;return `- ${input?.type ?? '?'} · ${entry.ok ? 'ok' : 'rejected'} · rev ${entry.revision}`})),
  '',
  '最近事件：',
  ...(session.events.slice(-30).map(event=>`- ${event.type} · actor ${event.actorId ?? '-'} → target ${event.targetId ?? '-'} · cell ${event.from ?? '-'}→${event.to ?? '-'}`)),
  '',
  '说明：这是紧凑诊断摘要，不包含完整世界状态；需要复现请另存存档。',
 ]
 downloadText(lines.join('\n'),`shattered-dungeon-report-${(s?.seed ?? 'title').replace(/[^0-9A-Za-z_-]/g,'_')}-${stamp}.txt`)
}
function spawn(){const def=spawnable.value.find(d=>d.id===spawnId.value);if(!def)return;dispatch(def.kind==='mob'?{type:'dev:spawn-mob',typeId:def.id as ContentId,cell:devCell.value}:{type:'dev:spawn-item',typeId:def.id as ContentId,cell:devCell.value,quantity:spawnQuantity.value})}
watch(notice,value=>{if(value)setTimeout(()=>{if(notice.value===value)notice.value=''},3000)})
watch(()=>visibleLog.value.length,async()=>{await nextTick();const el=logEl.value;if(el)el.scrollTop=el.scrollHeight})
watch(panel,async()=>{stopWalk();if(panel.value!=='inspect')inspectView.value=null;await nextTick();if(modal.value)modal.value.scrollTop=0})
</script>

<template>
<main comp-name="GameApp" ref="root" tabindex="0" :data-motion="motionMode" class="game-app" data-testid="game-root" :data-hero-cell="state?.hero.pos ?? ''" :data-map-width="scene?.width ?? ''" :data-walk-target="walkTarget ?? ''" :data-input-mode="showDialog?'modal':state?.phase.kind??'start'" @keydown="key">
  <TitleScene
    v-if="!state && screen === 'title'"
    :motion="motionMode !== 'off'"
    :version="APP_VERSION"
    @play="openPlay"
    @journal="openJournal"
    @settings="openSettings(null)"
    @rankings="openRankings"
    @news="openTitleNotice(NEWS_NOTICE)"
    @changes="openTitleNotice(CHANGES_NOTICE)"
    @about="openTitleNotice(ABOUT_NOTICE)"
    @support="openTitleNotice(SUPPORT_NOTICE)"
  />

  <JournalScene
    v-else-if="!state && screen === 'journal'"
    :tab="journalTab"
    :catalog-subtab="journalCatalogSubtab ?? undefined"
    :newest-page-id="journalNewestPageId ?? undefined"
    :profile="badgeProfile"
    :storage-error="badgeProfileError"
    :discovered-items="journalProfile.items"
    :discovered-mobs="journalProfile.mobs"
    :discovered-pages="journalProfile.pages"
    :item-uses="journalProfile.uses" :encounters="journalProfile.encounters"
    :motion="motionMode !== 'off'"
    @select="journalTab = $event"
    @discover-page="discoverJournalPage"
    @open-story="openStory"
    @back="screen = 'title'"
  />

  <StartScene
    v-else-if="!state && screen === 'start'"
    :slots="playSlots"
    :sort="slotSort"
    :new-slot="freeSlot"
    :motion="motionMode !== 'off'"
    @continue="continueSlot"
    @new-game="newGameInSlot"
    @delete="removeSlot"
    @sort="toggleSlotSort"
    @back="screen = 'title'"
  />

  <RankingsScene
    v-else-if="!state && screen === 'rankings'"
    :rows="rankingRows"
    :daily="rankingDaily"
    :auto-dailies="rankingsAutoDailies"
    :motion="motionMode !== 'off'"
    @back="screen = 'title'; rankingsAutoDailies = false"
    @clear="clearRankings"
  />

  <HeroSelectScene
    v-else-if="!state"
    :initial-seed="customSeedSet ? seed : ''"
    :initial-developer="developer"
    :initial-class="selectedClass"
    :last-daily="lastDaily"
    :victory-unlocked="isBadgeUnlocked(badgeProfile, 'badge:victory')"
    :has-daily-save="playSlots.some(slot => slot.daily)"
    :subclass-unlocked="isBadgeUnlocked(badgeProfile, 'badge:boss-slain-2')"
    :armor-unlocked="isBadgeUnlocked(badgeProfile, 'badge:boss-slain-4')"
    :motion="motionMode !== 'off'"
    @start="startFromHeroSelect"
    @back="screen = 'title'"
    @scenarios="scenarioOpen = true"
  />

  <template v-else>
    <div class="game-viewport">
      <DungeonStage ref="stageRef" :key="presentationEpoch" class="world-stage" :scene="scene" :events="presentationEvents" :inset-top="insetTop" :inset-bottom="insetBottom" :motion="motionMode !== 'off'" :selected="selected" :grid="grid" @cell="activate" @inspect="openInspect" @hover="inspectorCell = $event" @error="error = $event" />

      <button v-if="bossView" type="button" class="boss-health" data-testid="boss-health-bar" :data-boss-id="bossView.id" :aria-label="`${bossView.name} ${bossView.hp}/${bossView.ht}${bossView.shielding ? ` 护盾 ${bossView.shielding}` : ''}${bossView.phaseLabel ? `，${bossView.phaseLabel}` : ''}，查看信息`" :title="`${bossView.name}${bossView.phaseLabel ? ` · ${bossView.phaseLabel}` : ''}`" @click="openInspect(bossView.cell)">
        <span class="boss-health-art" aria-hidden="true">
          <span class="boss-health-hp" :style="{ width: `${bossView.healthRatio * 100}%` }" />
          <span class="boss-health-shield" :style="{ width: `${(bossView.healthRatio + bossView.shieldRatio) * 100}%`, clipPath: `inset(0 0 0 ${bossView.healthRatio * 100}%)` }" />
        </span>
        <span class="boss-health-skull" aria-hidden="true" />
        <span class="boss-health-text" data-testid="boss-health">{{ bossView.hp }}<template v-if="bossView.shielding">+{{ bossView.shielding }}</template>/{{ bossView.ht }}</span>
        <strong class="visually-hidden" data-testid="boss-name">{{ bossView.name }}</strong>
        <span v-if="bossView.buffs.length" class="boss-health-buffs" aria-hidden="true"><BuffIcon v-for="buff in bossView.buffs" :key="buff.id" :icon="buff.icon" :label="buff.text" :scale="1" /></span>
      </button>

      <CellInspector v-if="state.developer.enabled" :cell="inspectorCell" :details="inspectorDetails" :collapsed="inspectorCollapsed" @toggle="inspectorCollapsed = !inspectorCollapsed" />
      <div v-if="targetingItemId || targetingKind" class="cell-caption targeting-prompt" data-testid="targeting-prompt">
        <GameIcon name="inspect" />
        <span>{{ targetingPromptText }}</span>
        <button @click="cancelTargeting">取消</button>
      </div>

      <aside v-if="panel !== 'log'" class="log-peek">
        <ol ref="logEl" data-testid="game-log" role="log" aria-live="polite">
          <li v-for="entry in visibleLog.slice(-4)" :key="entry.sequence" data-testid="log-entry" :data-sequence="entry.sequence" :class="entry.level">{{ logText(entry) }}</li>
          <li v-if="!visibleLog.length" class="log-empty">地牢静静等待着你的第一步。用方向键或点击格子开始探索。</li>
        </ol>
      </aside>

      <div class="xp-edge" role="progressbar" aria-label="经验" :aria-valuenow="Math.round(xpProgress * 100)" aria-valuemin="0" aria-valuemax="100" data-testid="xp-edge"><i :style="{ width: `${xpProgress * 100}%` }" /></div>
      <div class="menu-pane" data-testid="menu-pane">
        <span class="menu-version">v{{ APP_VERSION }}</span>
        <button type="button" class="depth-corner" data-testid="depth-label" :aria-label="depthTitle" :title="depthTitle" @click="panel = 'log'">
          <span class="depth-sprite" :style="depthIconStyle" aria-hidden="true"></span>
          <span class="depth-number" aria-hidden="true">{{ map?.depth ?? '？' }}</span>
          <span class="visually-hidden">第 {{ map?.depth ?? '？' }} 层</span>
        </button>
        <button type="button" class="journal-corner" :class="{ flash: journalFlash }" data-testid="journal-toggle" aria-label="日志" title="日志" @click="openJournalPanel">
          <span class="journal-icon" aria-hidden="true"></span>
        </button>
        <button class="settings-corner" data-testid="settings-toggle" aria-label="冒险菜单" title="冒险菜单" @click="panel = 'pause'; actionMenu = false"></button>
      </div>

      <header ref="statusPane" class="hud status-pane">
        <div class="hero-row" data-testid="hero-summary" role="button" tabindex="0" aria-label="查看英雄详情" @click="panel = 'hero'" @keydown.enter.prevent="panel = 'hero'" @keydown.space.prevent="panel = 'hero'">
          <span class="hero-emblem" aria-hidden="true"><HeroAvatar :hero-class="state.hero.heroClass" :scale="2" /></span>
          <div class="hero-bars">
            <div class="hp-track" role="progressbar" aria-label="生命" :aria-valuenow="state.hero.hp" :aria-valuemin="0" :aria-valuemax="state.hero.ht" :class="{ 'low-health': state.hero.hp / state.hero.ht <= .25 }">
              <i :style="{ width: `${Math.max(0, Math.min(100, state.hero.hp / state.hero.ht * 100))}%` }" />
              <span class="hp-digits" data-testid="hero-hp">{{ state.hero.hp }}<span>/{{ state.hero.ht }}</span></span>
            </div>
            <div class="hero-name">
              <strong>{{ heroClassName }} Lv.{{ state.hero.level }}</strong>
            </div>
          </div>
        </div>
        <div v-if="buffViews.length" class="status-chips">
          <div class="buff-bar" role="group" aria-label="状态效果" data-testid="hero-buffs">
            <button v-for="buff in buffViews" :key="buff.id" class="buff-slot" :class="buff.tone" :title="`${buff.name}（查看说明）`" :aria-label="`${buff.name}，查看状态说明`" :aria-expanded="panel === 'buff' && buffInfo === buff.id" @click="openBuff(buff.id)">
              <BuffIcon :icon="buff.icon" :label="buff.text" :scale="1" />
            </button>
          </div>
        </div>
      </header>

      <nav ref="toolbar" class="action-bar toolbar" aria-label="冒险操作">
        <div class="quickbar" data-testid="quickbar" aria-label="快捷栏">
          <button v-for="slot in QUICKSLOT_SIZE" :key="slot" class="quick-slot" data-ui-click="none" :class="{ targeting: targetingItemId === (quickslotItems[slot - 1]?.id ?? ''), placeholder: !!quickslotPlaceholders[slot - 1] }" data-testid="quick-slot" :data-slot="slot - 1" :data-placeholder="quickslotPlaceholders[slot - 1] ?? undefined" :aria-label="quickslotLabel(slot - 1)" :title="quickslotLabel(slot - 1)" :disabled="(!quickslotItems[slot - 1] && !quickslotPlaceholders[slot - 1]) || !canAct" @click="clickQuickslot(slot - 1)">
            <template v-if="quickslotItems[slot - 1]">
              <ItemIcon :item="quickslotItems[slot - 1]!" :scale="2" />
              <span v-if="quickslotItems[slot - 1]!.quantity > 1" class="quick-count">×{{ quickslotItems[slot - 1]!.quantity }}</span>
              <span v-if="artifactStatusText(quickslotItems[slot - 1]!)" class="quick-artifact">{{ artifactStatusText(quickslotItems[slot - 1]!) }}</span>
            </template>
            <template v-else-if="quickslotPlaceholders[slot - 1]">
              <ItemIcon :type-id="quickslotPlaceholders[slot - 1]!" :identified="true" :scale="2" />
              <span class="quick-count quick-placeholder-count">×0</span>
            </template>
            <span v-else class="quick-empty" aria-hidden="true">+</span>
          </button>
        </div>
        <div class="toolbar-actions" data-testid="toolbar-actions" role="group" aria-label="游戏操作">
          <button class="toolbar-tool" data-testid="action-inventory" aria-label="背包（长按快捷开袋）" title="背包（长按快捷开袋）" @pointerdown="inventoryPressStart" @pointerup="inventoryPressEnd" @pointerleave="inventoryPressEnd" @pointercancel="inventoryPressEnd" @contextmenu.prevent="openQuickBag()" @click="openInventoryPanel"><span class="pixel-ui-icon pixel-toolbar pixel-inventory" aria-hidden="true"></span></button>
          <button class="toolbar-tool" data-testid="action-wait-toolbar" aria-label="等待（长按休息）" title="等待（长按休息）" :disabled="!canAct" @pointerdown="waitPressStart" @pointerup="waitPressEnd" @pointerleave="waitPressEnd" @pointercancel="waitPressEnd" @contextmenu.prevent="dispatch({ type: 'rest' })" @click="waitToolbarClick"><span class="pixel-ui-icon pixel-toolbar pixel-wait" aria-hidden="true"></span></button>
          <button class="toolbar-tool" data-testid="action-search-toolbar" aria-label="搜索" title="搜索" :disabled="!canAct" @click="dispatch({ type: 'search' })"><span class="pixel-ui-icon pixel-toolbar pixel-search" aria-hidden="true"></span></button>
          <button class="toolbar-tool" data-testid="action-menu" aria-label="更多操作" title="更多操作" :aria-expanded="actionMenu" @click="actionMenu = !actionMenu"><span class="pixel-ui-icon pixel-toolbar pixel-more" aria-hidden="true"></span></button>
        </div>
      </nav>

      <div v-if="actionMenu" class="action-menu" data-testid="action-menu-panel" role="menu">
        <div class="action-menu-title" aria-hidden="true"><span class="pixel-ranking"></span><span>操作</span></div>
        <button data-testid="action-wait" :disabled="!canAct" @click="dispatch({ type: 'wait' })"><span>等待</span><kbd>空格</kbd></button>
        <button data-testid="action-rest" :disabled="!canAct" @click="dispatch({ type: 'rest' })"><span>休息</span><kbd>Z</kbd></button>
        <button data-testid="action-search" :disabled="!canAct" @click="dispatch({ type: 'search' })"><span>搜索</span></button>
        <button data-testid="action-inspect" @click="inspectHoveredCell"><span>查看</span><kbd>E</kbd></button>
        <button v-if="comboView && comboView.highestMove" data-testid="action-combo" :disabled="!canAct" @click="openCombo"><span>连击战技</span><kbd>{{ comboView.count }}</kbd></button>
        <button data-testid="action-pickup" :disabled="!canAct || !pickup" @click="pickup && dispatch({ type: 'pickup', itemId: pickup })"><span>拾取</span></button>
        <button v-if="adjacentChest !== null" data-testid="action-open" :disabled="!canAct" @click="adjacentChest !== null && dispatch({ type: 'open', cell: adjacentChest })"><span>打开箱子</span></button>
        <button v-if="shopBuy" data-testid="action-shop-buy" :disabled="!canAct" @click="openBuy"><span>购买 {{ shopBuy.price }}</span></button>
        <button v-if="shopkeeperAdjacent" data-testid="action-shop-sell" :disabled="!canAct" @click="openSell"><span>出售物品</span></button>
        <button v-if="alchemyPot !== null" data-testid="action-alchemy" :disabled="!canAct" @click="panel = 'alchemy'"><span>炼金</span></button>
        <button v-if="talkNpcAdjacent" data-testid="action-talk" :disabled="!canAct" @click="dispatch({ type: 'talk' }); panel = 'talk'"><span>交谈</span></button>
        <button data-testid="action-quickbag" :disabled="!state" @click="openQuickBag()"><span>快捷开袋</span><kbd>Shift+B</kbd></button>
        <button data-testid="action-descend" :disabled="!canAct || !stairs || map?.locked" @click="stairs && dispatch({ type: 'descend', transitionId: stairs.id })"><span>下楼</span></button>
        <button data-testid="action-ascend" :disabled="!canAct || !upStairs || map?.locked || map?.depth === 1" @click="upStairs && dispatch({ type: 'ascend', transitionId: upStairs.id })"><span>上楼</span></button>
      </div>
    </div>
  </template>

  <div v-if="error" class="session-error" data-testid="session-error" role="alert">
    <span class="toast-mark" aria-hidden="true">!</span>
    <span class="toast-text">{{ error }}</span>
    <button aria-label="关闭错误提示" @click="error = ''">×</button>
  </div>
  <div v-if="notice" class="notice" role="status" @click="notice = ''">{{ notice }}</div>

  <dialog ref="modal" class="game-dialog" :class="{ silver: !!ended, 'compact-window': panel === 'log' || panel === 'alchemy' || panel === 'talk' || panel === 'combo' || panel === 'title-notice', 'pause-window': panel === 'pause', 'challenge-window': panel === 'challenges', 'hero-window': panel === 'hero', 'journal-window': panel === 'journal', 'inventory-window': panel === 'inventory' || panel === 'items', 'inventory-detail': panel === 'inventory' && !!selectedItem, 'info-window': panel === 'inspect', 'quickbag-window': panel === 'quickbag', 'buff-window': panel === 'buff', 'subclass-window': panel === 'subclass', 'monk-window': panel === 'monk', 'victory-window': panel === 'victory', 'text-log': panel === 'log', 'trade-window': !!trade, 'hero-info-window': panel === 'hero-info' }" @click.self="close" aria-labelledby="dialog-title" @cancel.prevent="close">
    <header class="dialog-header">
      <div class="dialog-title-group">
        <WindowIcon v-if="dialogIcon" class="dialog-header-icon" :icon="dialogIcon" :scale="2" />
        <h2 id="dialog-title">{{ title }}</h2>
      </div>
      <span v-if="panel === 'inventory'" class="inventory-gold" data-testid="inventory-gold" title="金币"><ItemIcon type-id="item:gold" :scale="1" />{{ gold }}</span>
      <button v-if="request?.cancel !== 'forbidden' && panel !== 'victory'" aria-label="关闭" data-testid="inventory-close" @click="close"><span class="pixel-ui-icon pixel-close" aria-hidden="true"></span></button>
    </header>
    <div class="dialog-body">
      <section v-if="restartConfirm" class="confirm-panel">
        <p>开始新冒险将替换当前局。请先在设置中保存需要保留的进度。</p>
        <label class="field">世界种子<input v-model="seed" data-testid="restart-seed" /></label>
        <label class="check"><input v-model="developer" type="checkbox" /> 开发测试局</label>
        <div class="button-row">
          <button class="primary" data-testid="restart-confirm" @click="start">确认重新开始</button>
          <button @click="restartConfirm = false">返回</button>
        </div>
      </section>

      <section v-else-if="request" data-testid="selection-dialog" :data-request-id="request.requestId" class="selection-panel">
        <p class="section-lead">{{ requestLeadText }}</p>
        <div v-if="request.kind === 'item' || request.kind === 'trinity-form'" class="inventory-grid">
          <button v-for="item in selectionItems" :key="item.id" data-ui-click="slot" data-testid="inventory-slot" :data-item-id="item.id" :disabled="!request.candidates.includes(item.id)" @click="selectItem(item)">
            <ItemIcon :item="item" :scale="2" />
            <span>{{ displayItem(item).name }}</span>
            <small v-if="artifactStats(item) !== null">充能 {{ artifactCharge(item) }}/{{ artifactStats(item)!.chargeCap }}</small>
                <small v-else-if="wandMax(item) !== null">充能 {{ item.charges ?? 0 }}/{{ wandMax(item) }}</small>
                <small v-else>×{{ item.quantity }}</small>
          </button>
        </div>
        <div v-else-if="request.kind === 'crown'" class="button-row">
          <button v-for="option in request.options" :key="option" data-testid="selection-option" :data-option="option" @click="dispatch({ type: 'confirm', requestId: request.requestId, option })">{{ option === 'exchange' ? '交换（获得 Ratmogrify）' : '取消' }}</button>
        </div>
        <div v-else-if="request.kind === 'armor-ability'" class="button-row"><button v-for="option in request.options" :key="option" data-testid="selection-option" :data-option="option" @click="dispatch({ type: 'confirm', requestId: request.requestId, option })"><span>{{ ({ 'heroic-leap': 'Heroic Leap', shockwave: 'Shockwave', 'wild-magic': 'Wild Magic', 'shadow-clone': 'Shadow Clone', 'natures-power': "Nature's Power", 'elemental-strike': 'Elemental Strike', trinity: 'Trinity', endure: 'Endure', 'elemental-blast': 'Elemental Blast', 'warp-beacon': 'Warp Beacon', 'smoke-bomb': 'Smoke Bomb', 'death-mark': 'Death Mark', 'spectral-blades': 'Spectral Blades', 'spirit-hawk': 'Spirit Hawk', feint: 'Feint', challenge: 'Challenge', 'power-of-many': 'Power of Many', 'ascended-form': 'Ascended Form' } as Record<string,string>)[option] ?? option }}</span><small>{{ ARMOR_ABILITY_SUMMARIES[option] }}</small></button><button type="button" data-testid="selection-random" @click="confirmRandom(request)">随机</button></div>
        <div v-else-if="request.kind === 'warp-beacon'" class="button-row">
          <button v-for="option in request.options" :key="option" data-testid="selection-option" :data-option="option" @click="dispatch({ type: 'confirm', requestId: request.requestId, option })">{{ ({ teleport: '传送', clear: '清除信标', cancel: '取消' } as Record<string,string>)[option] ?? option }}</button>
        </div>
        <div v-else-if="request.kind === 'subclass'" class="button-row">
          <button v-for="option in request.options" :key="option" data-testid="selection-option" :data-option="option" @click="dispatch({ type: 'confirm', requestId: request.requestId, option })"><span>{{ SUBCLASS_NAMES[option] ?? option }}</span><small>{{ SUBCLASS_SUMMARIES[option] }}</small></button><button type="button" data-testid="selection-random" @click="confirmRandom(request)">随机</button>
        </div>
        <div v-else-if="request.kind === 'talent-tier'" class="button-row">
          <button v-for="option in request.options" :key="option" data-testid="selection-option" :data-option="option" @click="dispatch({ type: 'confirm', requestId: request.requestId, option: String(option) })">天赋阶层 {{ option }}（+2 点）</button>
        </div>
        <div v-else-if="request.kind === 'talent'" class="talent-choice">
          <div v-for="block in talentChoiceBlocks" :key="block.tier" class="talent-choice-tier">
            <h4>第 {{ block.tier }} 阶层</h4>
            <div class="button-row">
              <button v-for="entry in block.entries" :key="entry.id" data-testid="selection-option" :data-option="entry.id" @click="selectTalent(entry.id)">
                <TalentIcon :icon="entry.icon" :scale="1" />
                <span>{{ entry.title }}</span>
                <small v-if="entry.points > 0">已投入 {{ entry.points }} 点</small>
              </button>
            </div>
          </div>
        </div>
        <div v-else-if="request.kind === 'confirmation'" class="button-row">
          <button v-for="(option, index) in request.options" :key="option" data-testid="selection-option" :data-option="option" @click="dispatch({ type: 'confirm', requestId: request.requestId, option })">{{ confirmationOptionLabel(request, option, index) }}</button>
        </div>
        <p v-if="cancelConfirm" class="warning callout">取消可能仍消耗卷轴或行动。</p>
        <button v-if="request.cancel !== 'forbidden'" :data-testid="cancelConfirm ? 'cancel-consumption-confirm' : 'selection-cancel'" @click="cancelSelection">{{ cancelConfirm ? '确认取消并接受消耗' : '取消选择' }}</button>
      </section>

      <ShopTradeWindow v-else-if="trade" :mode="trade.kind" :gold="gold" :can-act="canAct" :buy="shopBuy" :steal="shopSteal" :sell="shopSell" :buyback="shopBuyback" @buy="buyNow" @steal="stealNow" @sell="sellNow" @buyback="buybackNow" />

      <ComboMovePanel v-else-if="panel === 'combo' && comboView" :count="comboView.count" :moves="comboView.moves" :disabled="!canAct" @select="chooseComboMove" @cancel="panel = null" />

      <section v-else-if="panel === 'talk'" data-testid="talk-panel" class="talk-panel">
        <TitledMessageWindow :title="talkNpcTitle" :icon="talkNpcIcon" :body="talkText" />
      </section>

      <div v-else-if="panel === 'journal'" class="journal-panel" data-testid="journal-panel">
        <JournalTabs ref="journalRef" :tab="journalTab" :catalog-subtab="journalCatalogSubtab ?? undefined" :newest-page-id="journalNewestPageId ?? undefined" :profile="badgeProfile" :storage-error="badgeProfileError" :discovered-items="journalProfile.items" :discovered-mobs="journalProfile.mobs" :discovered-pages="journalProfile.pages" :item-uses="journalProfile.uses" :encounters="journalProfile.encounters" :state="state ?? undefined" @discover-page="discoverJournalPage" @open-story="openStory" @note-add="addJournalNote" @note-edit="editJournalNote" @note-remove="removeJournalNote" />
        <JournalTabBar :tab="journalTab" :tabs="IN_GAME_JOURNAL_TABS" @select="journalTab = $event" />
      </div>

      <section v-else-if="panel === 'title-notice' && titleNotice" data-testid="title-notice-panel" class="title-notice-panel">
        <p v-for="(paragraph, index) in titleNotice.body" :key="index" class="section-lead">{{ paragraph }}</p>
        <div v-if="titleNotice.links.length" class="title-notice-links">
          <a v-for="link in titleNotice.links" :key="link.href" :href="link.href" target="_blank" rel="noopener noreferrer">{{ link.label }}</a>
        </div>
        <p v-if="titleNotice.note" class="muted">{{ titleNotice.note }}</p>
        <button data-testid="title-notice-close" @click="panel = null">关闭</button>
      </section>

      <section v-else-if="panel === 'alchemy'" data-testid="alchemy-panel" class="alchemy-panel">
        <div class="panel-summary">
          <span><GameIcon name="coin" /> 炼金能量 {{ alchemyEnergy }}</span>
          <button class="alchemy-energize" data-testid="alchemy-energize-open" :disabled="!canAct || alchemyPot === null" :title="hasMessage('scenes.alchemyscene.energize') ? messageText('scenes.alchemyscene.energize') : '提炼物品'" @click="dispatch({ type: 'energize' })">+</button>
          <span class="muted">神秘肉 {{ mysteryMeatCount }}</span>
        </div>
        <div class="inv-section">
          <div class="section-head"><h3>可酿造</h3><span class="muted">Laboratory 炼金锅</span></div>
          <button v-if="trinketUpgrade" class="item-action" data-testid="alchemy-trinket-upgrade" :disabled="!canAct || alchemyPot === null || alchemyEnergy < trinketUpgrade.cost" @click="brewRecipe('trinket-upgrade')">
            升级 {{ trinketUpgrade.name }} 到 +{{ trinketUpgrade.nextLevel }} · {{ trinketUpgrade.cost }} 能量
          </button>
          <button v-for="view in alchemyRecipeViews" :key="view.recipe.id" class="item-action" :data-testid="`alchemy-recipe-${view.recipe.id}`" :disabled="!view.available" @click="brewRecipe(view.recipe.id)">
            {{ view.outputName }} ×{{ view.recipe.output.quantity }} · {{ view.inputNames }} + {{ view.recipe.energyCost }} 能量
            <small v-if="view.missingInputs.length" class="muted">缺少 {{ view.missingInputs.join('、') }}</small>
          </button>
          <p v-if="alchemyEnergy < 1" class="muted">需要能量晶体；拾取能量晶体可补充炼金能量。</p>
          <p v-else-if="mysteryMeatCount < 1" class="muted">需要神秘肉。</p>
        </div>
        <p class="muted">配方来自上游 StewedMeat / MeatPie / Bomb 系列；指南页与完整配方书尚未移植。</p>
      </section>

      <section v-else-if="panel === 'log'" data-testid="log-panel" class="log-panel">
        <ol class="full-log" role="log" aria-live="polite">
          <li v-for="entry in visibleLog" :key="entry.sequence" :class="entry.level">{{ logText(entry) }}</li>
          <li v-if="!visibleLog.length" class="log-empty">地牢静静等待着你的第一步。</li>
        </ol>
      </section>

      <section v-else-if="panel === 'hero'" data-testid="hero-panel" class="hero-panel">
        <template v-if="state">
        <div class="hero-detail-head">
          <HeroAvatar :hero-class="state.hero.heroClass" :scale="4" />
          <div class="hero-detail-title">
            <h3>{{ heroClassName }} Lv.{{ state.hero.level }}</h3>
            <small>生命 {{ state.hero.hp }}<span v-if="state.hero.shielding > 0"> +{{ state.hero.shielding }}</span> / {{ state.hero.ht }}</small>
            <button type="button" class="hero-info-link" data-testid="hero-info-open" @click="panel = 'hero-info'">英雄信息</button>
          </div>
        </div>
        <dl class="hero-stat-grid">
          <div><dt>力量</dt><dd data-testid="hero-stat-strength">{{ state.hero.strength }}</dd></div>
          <div><dt>经验</dt><dd data-testid="hero-stat-xp">{{ state.hero.experience }} / {{ heroMaxExperience }}</dd></div>
          <div><dt>金币</dt><dd data-testid="hero-stat-gold">{{ state.gold }}</dd></div>
          <div><dt>最深楼层</dt><dd data-testid="hero-stat-depth">第 {{ deepestDepth }} 层</dd></div>
          <div><dt>种子</dt><dd data-testid="hero-stat-seed">{{ state.seed }}</dd></div>
          <div v-if="state.hero.subclass"><dt>专精</dt><dd><button type="button" class="hero-subclass-link" data-testid="hero-subclass" @click="openSubclass">{{ SUBCLASS_NAMES[state.hero.subclass] ?? state.hero.subclass }} · 详情</button></dd></div>
          <div v-if="state.hero.heroClass === 'duelist'"><dt>武器充能</dt><dd data-testid="hero-weapon-charges">{{ state.hero.weaponCharges ?? 0 }}</dd></div>
          <div v-if="state.hero.subclass === 'monk'"><dt>内力</dt><dd data-testid="hero-inner-energy">{{ Math.floor(state.hero.innerEnergy ?? 0) }} / {{ monkEnergyCapOf(state.hero.level) }}</dd><button type="button" class="hero-subclass-link" data-testid="hero-monk-abilities" @click="panel = 'monk'">武功</button></div>
          <div v-if="(state.hero.bodyFormUntil ?? 0) > state.scheduler.now"><dt>身体形态</dt><dd data-testid="hero-body-form">{{ state.hero.bodyFormEnchant ?? state.hero.bodyFormGlyph ?? '' }} · {{ (state.hero.bodyFormUntil ?? 0) - state.scheduler.now }} 回合</dd></div>
          <div v-if="(state.hero.spiritFormUntil ?? 0) > state.scheduler.now"><dt>精神形态</dt><dd data-testid="hero-spirit-form">{{ (state.hero.spiritFormUntil ?? 0) - state.scheduler.now }} 回合</dd></div>
          <div v-if="state.hero.trinityBody"><dt>身体形态存储</dt><dd data-testid="hero-trinity-body">{{ state.hero.trinityBody }}</dd></div>
          <div v-if="state.hero.trinityMind"><dt>心灵形态存储</dt><dd data-testid="hero-trinity-mind">已存储法杖</dd></div>
          <div v-if="state.hero.trinitySpirit"><dt>精神形态存储</dt><dd data-testid="hero-trinity-spirit">已存储戒指/神器</dd></div>
          <div v-if="state.hero.subclass === 'assassin'"><dt>准备</dt><dd data-testid="hero-preparation">{{ state.hero.preparation ?? 0 }} / 9</dd></div>
          <div v-if="state.hero.subclass === 'freerunner'"><dt>动量</dt><dd data-testid="hero-momentum">{{ momentum.stacks }} / 10<span v-if="momentum.freerunTurns > 0"> · 逸动 {{ momentum.freerunTurns }} 回合</span><span v-else-if="momentum.freerunCooldown > 0"> · 恢复 {{ momentum.freerunCooldown }}</span></dd></div>
          <div v-if="state.hero.subclass === 'berserker' && state.hero.rage !== undefined"><dt>怒气</dt><dd data-testid="hero-rage">{{ Math.floor(state.hero.rage) }} / {{ berserkerRageMax(state.hero.talents?.['endless-rage'] ?? 0) }}<span v-if="(state.hero.berserkUntil ?? 0) > state.scheduler.now"> · 狂暴</span><span v-else-if="(state.hero.berserkRecoveringUntil ?? 0) > state.scheduler.now"> · 恢复</span></dd></div>
          <div v-if="state.hero.armorAbility"><dt>护甲能力</dt><dd data-testid="hero-armor-ability">{{ state.hero.armorAbility === 'ratmogrify' ? 'Ratmogrify' : state.hero.armorAbility === 'heroic-leap' ? 'Heroic Leap' : state.hero.armorAbility === 'shockwave' ? 'Shockwave' : state.hero.armorAbility === 'wild-magic' ? 'Wild Magic' : state.hero.armorAbility === 'shadow-clone' ? 'Shadow Clone' : state.hero.armorAbility === 'natures-power' ? "Nature's Power" : state.hero.armorAbility === 'elemental-strike' ? 'Elemental Strike' : state.hero.armorAbility === 'trinity' ? 'Trinity' : state.hero.armorAbility === 'elemental-blast' ? 'Elemental Blast' : state.hero.armorAbility === 'smoke-bomb' ? 'Smoke Bomb' : state.hero.armorAbility === 'spectral-blades' ? 'Spectral Blades' : state.hero.armorAbility === 'feint' ? 'Feint' : state.hero.armorAbility === 'power-of-many' ? 'Power of Many' : state.hero.armorAbility === 'warp-beacon' ? 'Warp Beacon' : state.hero.armorAbility === 'death-mark' ? 'Death Mark' : state.hero.armorAbility === 'spirit-hawk' ? 'Spirit Hawk' : state.hero.armorAbility === 'challenge' ? 'Challenge' : state.hero.armorAbility === 'ascended-form' ? 'Ascended Form' : state.hero.armorAbility === 'endure' ? 'Endure' : state.hero.armorAbility }} · 充能 {{ Math.floor(state.hero.armorAbilityCharge ?? 0) }}/{{ ARMOR_CHARGE_MAX }} · 消耗 {{ armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0) }}%</dd><button v-if="state.hero.armorAbility === 'ratmogrify'" data-testid="armor-ability-ratmogrify" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginRatmogrify">施放 Ratmogrify</button><button v-if="state.hero.armorAbility === 'heroic-leap'" data-testid="armor-ability-heroic-leap" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginHeroicLeap">施放 Heroic Leap</button><button v-if="state.hero.armorAbility === 'trinity' && state.hero.talents?.['body-form']" data-testid="body-form" :disabled="!canAct" @click="dispatch({type:'body-form'})">铭刻身体形态</button><button v-if="state.hero.armorAbility === 'trinity' && state.hero.talents?.['mind-form']" data-testid="mind-form" :disabled="!canAct" @click="dispatch({type:'mind-form'})">铭刻心灵形态</button><button v-if="state.hero.armorAbility === 'trinity' && state.hero.talents?.['spirit-form']" data-testid="spirit-form" :disabled="!canAct" @click="dispatch({type:'spirit-form'})">铭刻精神形态</button><button v-if="state.hero.armorAbility === 'trinity' && state.hero.trinityBody" data-testid="armor-ability-trinity" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginTrinity('body')">Trinity·身体</button><button v-if="state.hero.armorAbility === 'trinity' && state.hero.trinityMind" data-testid="trinity-mind" :disabled="!canAct" @click="beginTrinity('mind')">Trinity·心灵</button><button v-if="state.hero.armorAbility === 'trinity' && state.hero.trinitySpirit" data-testid="trinity-spirit" :disabled="!canAct" @click="beginTrinity('spirit')">Trinity·精神</button><button v-if="state.hero.armorAbility === 'elemental-strike'" data-testid="armor-ability-elemental-strike" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginElementalStrike">施放 Elemental Strike</button><button v-if="state.hero.armorAbility === 'natures-power'" data-testid="armor-ability-natures-power" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginNaturesPower">施放 Nature's Power</button><button v-if="state.hero.armorAbility === 'shadow-clone'" data-testid="armor-ability-shadow-clone" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginShadowClone">施放 Shadow Clone</button><button v-if="state.hero.armorAbility === 'wild-magic'" data-testid="armor-ability-wild-magic" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginWildMagic">施放 Wild Magic</button><button v-if="state.hero.armorAbility === 'shockwave'" data-testid="armor-ability-shockwave" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginShockwave">施放 Shockwave</button><button v-if="state.hero.armorAbility === 'elemental-blast'" data-testid="armor-ability-elemental-blast" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginElementalBlast">施放 Elemental Blast</button><button v-if="state.hero.armorAbility === 'smoke-bomb'" data-testid="armor-ability-smoke-bomb" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginSmokeBomb">施放 Smoke Bomb</button><button v-if="state.hero.armorAbility === 'spectral-blades'" data-testid="armor-ability-spectral-blades" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginSpectralBlades">施放 Spectral Blades</button><button v-if="state.hero.armorAbility === 'feint'" data-testid="armor-ability-feint" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginFeint">施放 Feint</button><button v-if="state.hero.armorAbility === 'power-of-many'" data-testid="armor-ability-power-of-many" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginPowerOfMany">施放 Power of Many</button><button v-if="state.hero.armorAbility === 'warp-beacon'" data-testid="armor-ability-warp-beacon" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginWarpBeacon">施放 Warp Beacon</button><button v-if="state.hero.armorAbility === 'warp-beacon' && state.hero.warpBeacon" data-testid="warp-beacon-clear" :disabled="!canAct" @click="clearWarpBeacon">清除信标</button><button v-if="state.hero.armorAbility === 'death-mark'" data-testid="armor-ability-death-mark" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginDeathMark">施放 Death Mark</button><button v-if="state.hero.armorAbility === 'spirit-hawk'" data-testid="armor-ability-spirit-hawk" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginSpiritHawk">施放 Spirit Hawk</button><button v-if="state.hero.armorAbility === 'challenge'" data-testid="armor-ability-challenge" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginChallenge">施放 Challenge</button><button v-if="state.hero.armorAbility === 'ascended-form'" data-testid="armor-ability-ascended-form" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginAscendedForm">施放 Ascended Form</button><button v-if="state.hero.talents?.['shield-of-light']" data-testid="shield-of-light" :disabled="!canAct" @click="beginShieldOfLight">施放 Shield of Light</button><button v-if="state.hero.talents?.['sunray']" data-testid="sunray" :disabled="!canAct" @click="beginSunray">施放 Sunray</button><button v-if="state.hero.talents?.['cleanse']" data-testid="cleanse" :disabled="!canAct" @click="beginCleanse">施放 Cleanse</button><button v-if="state.hero.talents?.['holy-intuition']" data-testid="holy-intuition" :disabled="!canAct" @click="beginHolyIntuition">施放 Holy Intuition</button><button v-if="state.hero.talents?.['lay-on-hands']" data-testid="lay-on-hands" :disabled="!canAct" @click="beginLayOnHands">施放 Lay on Hands</button><button v-if="state.hero.talents?.['aura-of-protection']" data-testid="aura-of-protection" :disabled="!canAct" @click="beginAuraOfProtection">施放 Aura of Protection</button><button v-if="state.hero.talents?.['holy-lance']" data-testid="holy-lance" :disabled="!canAct" @click="beginHolyLance">施放 Holy Lance</button><button v-if="state.hero.talents?.['mnemonic-prayer']" data-testid="mnemonic-prayer" :disabled="!canAct" @click="beginMnemonicPrayer">施放 Mnemonic Prayer</button><button v-if="state.hero.talents?.['bless']" data-testid="bless" :disabled="!canAct" @click="beginBless">施放 Bless</button><button v-if="state.hero.talents?.['hallowed-ground']" data-testid="hallowed-ground" :disabled="!canAct" @click="beginHallowedGround">施放 Hallowed Ground</button><button v-if="state.hero.talents?.['wall-of-light']" data-testid="wall-of-light" :disabled="!canAct" @click="beginWallOfLight">施放 Wall of Light</button><button v-if="state.hero.talents?.['ally-warp']" data-testid="ally-warp" :disabled="!canAct" @click="beginAllyWarp">施放 Ally Warp</button><button v-if="state.hero.talents?.['light-cloak'] || state.hero.equipment.artifact === 'item:cloak-of-shadows'" data-testid="cloak-stealth" :disabled="!canAct" @click="beginCloakStealth">潜行</button><button v-if="state.hero.subclass === 'berserker' && (state.hero.rage ?? 0) >= 100" data-testid="berserk" :disabled="!canAct || (state.hero.berserkUntil ?? 0) > state.scheduler.now || (state.hero.berserkRecoveringUntil ?? 0) > state.scheduler.now" @click="beginBerserk">狂暴</button><button v-if="state.hero.subclass === 'monk' && (state.hero.innerEnergy ?? 0) >= 1" data-testid="monk-flurry" :disabled="!canAct" @click="beginMonkAbility('flurry')">连击</button><button v-if="state.hero.subclass === 'monk' && (state.hero.innerEnergy ?? 0) >= 2" data-testid="monk-focus" :disabled="!canAct" @click="beginMonkAbility('focus')">专注</button><button v-if="state.hero.subclass === 'monk' && (state.hero.innerEnergy ?? 0) >= 3" data-testid="monk-dash" :disabled="!canAct" @click="beginMonkAbility('dash')">疾冲</button><button v-if="state.hero.subclass === 'monk' && (state.hero.innerEnergy ?? 0) >= 4" data-testid="monk-dragon-kick" :disabled="!canAct" @click="beginMonkAbility('dragon-kick')">龙踢</button><button v-if="state.hero.subclass === 'monk' && (state.hero.innerEnergy ?? 0) >= 5" data-testid="monk-meditate" :disabled="!canAct" @click="beginMonkAbility('meditate')">冥想</button><button v-if="state.hero.subclass === 'freerunner' && momentum.stacks > 0" data-testid="freerun" :disabled="!canAct" @click="beginFreerun">逸动</button><button v-if="state.hero.heroClass === 'duelist' && ((state.hero.weaponCharges ?? 0) >= 1 || (state.hero.cleaveFreeUntil ?? 0) > state.scheduler.now)" data-testid="weapon-ability" :disabled="!canAct" @click="beginWeaponAbility">{{ weaponAbilityName() }}</button><button v-if="state.hero.armorAbility === 'endure'" data-testid="armor-ability-endure" :disabled="!canAct || (state.hero.armorAbilityCharge ?? 0) < armorAbilityCost(state.hero.armorAbility, state.hero.talents?.['heroic-energy'] ?? 0)" @click="beginEndure">施放 Endure</button></div>
        </dl>
        <template v-if="state.hero.heroClass === 'cleric'">
          <div class="section-head"><h3>牧师法术</h3><span class="muted" data-testid="cleric-tome-charge">{{ clericTome?.available ? `圣典充能 ${clericTome.charge}/${clericTome.chargeCap}` : '圣典未装备' }}</span></div>
          <div class="button-row" data-testid="cleric-spells">
            <button v-for="spell in clericSpells" :key="spell.id" :data-testid="`cleric-spell-${spell.id}`" :disabled="!canAct" @click="beginClericSpell(spell.id)">{{ spell.name }}<template v-if="spell.needsTarget">（选择目标）</template></button>
          </div>
        </template>
        <TalentsPane :hero-class="state.hero.heroClass" :subclass="state.hero.subclass" :level="state.hero.level" :armor-ability="state.hero.armorAbility" :talents="state.hero.talents" :boosted-tiers="divineTiers" :disabled="!canAct" @upgrade="dispatch({ type: 'talent', talentId: $event })" />
        <template v-if="buffViews.length">
          <div class="section-head"><h3>状态</h3></div>
          <div class="hero-buffs" data-testid="hero-detail-buffs">
            <span v-for="buff in buffViews" :key="buff.id" class="chip" :class="buff.tone">{{ buff.name }}</span>
          </div>
        </template>
        </template>
      </section>

      <BuffInfoWindow v-else-if="panel === 'buff' && activeBuff" :view="activeBuff" :description="activeBuffDescription" :remaining-turns="activeBuffRemaining" />
      <HeroInfoWindow
        ref="heroInfoRef"
        v-else-if="panel === 'hero-info' && state"
        :hero-class="state.hero.heroClass"
        :subclass="state.hero.subclass"
        :armor-ability="state.hero.armorAbility"
        :subclass-unlocked="isBadgeUnlocked(badgeProfile, 'badge:boss-slain-2') || developer"
        :armor-unlocked="isBadgeUnlocked(badgeProfile, 'badge:boss-slain-4') || developer"
        @close="panel = null"
      />
      <SubclassInfoWindow ref="subclassRef" v-else-if="panel === 'subclass' && state?.hero.subclass" :subclass="state.hero.subclass" :talents="state.hero.talents" />
      <MonkAbilitiesWindow v-else-if="panel === 'monk' && state?.hero.subclass === 'monk'" :abilities="monkAbilities" @select="chooseMonkAbility" />
      <QuickBagWindow ref="quickBagRef" v-else-if="panel === 'quickbag'" :items="quickBagItemsView" :disabled="!canAct" @use="useQuickBagItem" />
      <VictoryCongratsWindow v-else-if="panel === 'victory'" @support="panel = null; openTitleNotice(SUPPORT_NOTICE)" @close="panel = null" />

      <PauseMenuWindow v-else-if="panel === 'pause'" :notice="notice" :storage-error="storageError" :dead="ended === 'hero-dead'" :challenge-mask="activeChallengeMask" @settings="openSettings('pause')" @challenges="panel = 'challenges'" @start="startRunFromDeath" @rankings="openRankingsFromRun" @title="returnToMenu" />

      <ChallengesWindow ref="challengesRef" v-else-if="panel === 'challenges'" :mask="activeChallengeMask" :editable="false" />

      <InspectWindow v-else-if="panel === 'inspect' && inspectView" :view="inspectView" @close="close" @open-hero="openHeroFromInspect" />

      <section v-else-if="panel === 'inventory'" data-testid="inventory-panel" class="inventory-panel">
        <div class="inventory-layout" :class="{ 'has-detail': !!selectedItem }">
          <div class="inventory-main">
            <div class="equipment-strip" data-testid="equipment-slots" aria-label="装备栏">
              <button v-for="slot in equipmentViews" :key="slot.slot" class="equipment-slot" data-ui-click="slot" :class="{ empty: !slot.item }" :data-slot="slot.slot" data-testid="equipment-slot" :disabled="!slot.item" :title="slot.item ? `${slot.label}：${itemPresentation(slot.item).name}` : `${slot.label}：未装备`" :aria-label="slot.item ? `${slot.label}：${itemPresentation(slot.item).name}` : `${slot.label}：未装备`" @click="slot.item && selectItem(slot.item)">
                <ItemIcon v-if="slot.item" :item="slot.item" :scale="2" />
              </button>
            </div>
            <div class="inv-section">
              <div class="inventory-section-head"><h3 data-testid="inventory-section-title">{{ selectedBagName }}</h3></div>
              <div class="inventory-grid">
                <button v-for="item in containerItems" :key="item.id" :class="{ selected: itemId === item.id, secondary: item.location.kind === 'equipped' && item.location.slot === 'second-weapon' }" :title="displayItem(item).name" :aria-label="displayItem(item).name" data-ui-click="slot" data-testid="inventory-slot" :data-item-id="item.id" @click="selectItem(item)">
                  <div class="item-icon-wrap">
                    <ItemIcon :item="item" :scale="2" />
                    <span v-if="item.quantity > 1" class="item-count">{{ item.quantity }}</span>
                    <span v-if="item.location.kind === 'equipped' && item.location.slot === 'second-weapon'" class="item-secondary-mark">副手</span>
                    <span v-if="artifactStats(item) !== null" class="item-charge"><span class="visually-hidden">充能 </span>{{ artifactCharge(item) }}/{{ artifactStats(item)!.chargeCap }}</span>
                    <span v-else-if="wandMax(item) !== null" class="item-charge"><span class="visually-hidden">充能 </span>{{ item.charges ?? 0 }}/{{ wandMax(item) }}</span>
                  </div>
                </button>
                <div v-for="slot in emptyBagSlots" :key="`empty-${slot}`" class="inventory-empty-slot" data-testid="inventory-empty-slot" aria-hidden="true"></div>
              </div>
            </div>
          </div>
          <aside v-if="selectedItem" data-testid="item-detail" class="inventory-detail-pane">
            <button class="text-back" @click="itemId = null">← 返回背包</button>
            <div class="item-hero">
              <ItemIcon :item="selectedItem" :scale="5" />
              <div class="item-heading">
                <h3>{{ displayItem(selectedItem).name }}</h3>
                <div class="item-meta">
                  <span class="chip">{{ itemPresentation(selectedItem).category }}</span>
                  <span class="chip">数量 {{ selectedItem.quantity }}</span>
                  <span v-if="selectedItem.levelKnown && selectedItem.level > 0" class="chip gold-chip">+{{ selectedItem.level }}</span>
                  <span v-if="selectedItem.location.kind === 'equipped'" class="chip gold-chip">已装备</span>
                  <span v-if="wandMax(selectedItem) !== null" class="chip">充能 {{ selectedItem.charges ?? 0 }} / {{ wandMax(selectedItem) }}</span>
                  <span v-if="artifactStats(selectedItem)" class="chip">充能 {{ artifactCharge(selectedItem) }} / {{ artifactStats(selectedItem)!.chargeCap }}</span>
                </div>
              </div>
            </div>
            <p v-if="selectedItem.cursedKnown" :class="selectedItem.cursed ? 'warning' : 'muted'">{{ selectedItem.cursed ? '这件物品带有诅咒。' : '没有发现诅咒。' }}</p>
            <p class="item-description" data-testid="item-description" v-html="contentDescriptionHtml(selectedItem.typeId, selectedItem)"></p>
            <p v-if="selectedAffixDescription" class="item-description" data-testid="item-affix-description" v-html="selectedAffixDescription"></p>
            <dl v-if="itemStatLines(selectedItem).length" class="item-stats" data-testid="item-stats">
              <div v-for="line in itemStatLines(selectedItem)" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></div>
            </dl>
            <button v-if="bagDefinition(selectedItem)" data-testid="item-open-container" :disabled="!canAct || bagContentsCount(selectedItem.id) === 0" class="primary item-action" @click="openBagWindow(selectedItem)">打开容器（{{ bagContentsCount(selectedItem.id) }}）</button>
            <template v-if="selectedArtifactActions.length">
              <button v-for="view in selectedArtifactActions" :key="view.id" data-testid="artifact-action" :data-action="view.id" :disabled="!canAct" class="item-action" :class="{ primary: view.primary }" @click="runArtifactAction(view)">{{ view.label }}<template v-if="view.needsTarget">（选择目标）</template></button>
            </template>
            <button v-else-if="itemPresentation(selectedItem).action" data-testid="item-action" :data-action="itemPresentation(selectedItem).action" :disabled="!canAct" class="primary item-action" @click="useItem">{{ actionName[itemPresentation(selectedItem).action!] }}</button>
            <button v-if="canSealTransfer(selectedItem)" data-testid="seal-transfer" :disabled="!canAct" class="item-action" @click="sealTransferSelected">转移刻印</button>
            <button v-if="canImbue(selectedItem)" data-testid="imbue-wand" :disabled="!canAct" class="item-action" @click="imbueSelected">注入法杖</button>
            <button v-if="canEquipSecondary(selectedItem)" data-testid="item-equip-secondary" :disabled="!canAct" class="item-action" @click="equipSecondarySelected">装备副手</button>
            <button v-if="secondaryItemAction(selectedItem)" data-testid="item-secondary-action" :data-action="secondaryItemAction(selectedItem)!" :disabled="!canAct" class="item-action" @click="useSecondaryItemAction">{{ actionName[secondaryItemAction(selectedItem)!] }}</button>
            <p v-else-if="bagDefinition(selectedItem)" class="muted">容器是空的。</p>
            <p v-else class="muted">此物品操作尚未接入。</p>
            <div v-if="canAssignQuickslot(selectedItem)" class="quickslot-assign" data-testid="quickslot-assign">
              <span class="quickslot-assign-label">放入快捷栏</span>
              <button v-for="slot in QUICKSLOT_SIZE" :key="slot" type="button" class="quickslot-assign-slot" :class="{ assigned: quickslotItems[slot - 1]?.id === selectedItem.id }" :data-slot="slot - 1" data-testid="quickslot-assign-slot" :title="quickslotItems[slot - 1] ? `快捷栏 ${slot}：${itemPresentation(quickslotItems[slot - 1]!).name}` : `快捷栏 ${slot}：空`" @click="assignQuickslotTo(selectedItem, slot - 1)">{{ slot }}</button>
              <button type="button" class="quickslot-assign-next" data-testid="quickslot-assign-next" @click="assignQuickslotNext(selectedItem)">下一个空槽</button>
              <button v-if="selectedQuickslot >= 0" type="button" class="quickslot-assign-clear" data-testid="quickslot-clear" @click="clearSelectedQuickslot">清空槽 {{ selectedQuickslot + 1 }}</button>
            </div>
            <button v-if="selectedItem.components.some(component => component.typeId === 'content:seal-attachment')" data-testid="item-seal-detach" :disabled="!canAct" class="item-action" @click="dispatch({ type: 'seal-detach' })">取下纹章</button>
            <button v-if="selectedItem.location.kind === 'equipped' && selectedItem.location.slot === 'armor' && state?.hero.armorAbility" data-testid="item-class-armor-transfer" :disabled="!canAct" class="item-action" @click="dispatch({ type: 'class-armor-transfer' })">转移升级</button>
            <button v-if="selectedItem.typeId === 'item:broken-seal'" data-testid="item-seal-affix" :disabled="!canAct" class="item-action" @click="dispatch({ type: 'seal-affix' })">固定到护甲</button>
            <button v-if="selectedItem.typeId === 'item:broken-seal'" data-testid="item-seal-transfer" :disabled="!canAct" class="item-action" @click="dispatch({ type: 'seal-transfer' })">转移 glyph</button>
            <button v-if="selectedItem.location.kind === 'inventory'" data-testid="item-journal-note" :disabled="!canAct" class="item-action" @click="addItemJournalNote(selectedItem)">添加物品笔记</button>
            <button v-if="selectedItem.location.kind === 'inventory' && itemAllowsBaseActions(ITEM_DEFINITIONS_BY_ID.get(selectedItem.typeId))" data-testid="item-drop" :disabled="!canAct" class="item-action" @click="dropSelected">丢弃</button>
          </aside>
        </div>
      </section>

      <section v-else-if="panel === 'settings'" data-testid="settings-dialog" class="settings-panel">
        <nav class="settings-tabs" role="tablist" aria-label="设置分类">
          <button type="button" class="settings-tab" :class="{ active: settingsTab==='prefs' }" data-testid="settings-tab-prefs" role="tab" :aria-selected="settingsTab==='prefs'" @click="settingsTab='prefs'">显示</button>
          <button type="button" class="settings-tab" :class="{ active: settingsTab==='audio' }" data-testid="settings-tab-audio" role="tab" :aria-selected="settingsTab==='audio'" @click="settingsTab='audio'">音频</button>
          <button type="button" class="settings-tab" :class="{ active: settingsTab==='data' }" data-testid="settings-tab-data" role="tab" :aria-selected="settingsTab==='data'" @click="settingsTab='data'">存档</button>
          <button type="button" class="settings-tab" :class="{ active: settingsTab==='camera' }" data-testid="settings-tab-camera" role="tab" :aria-selected="settingsTab==='camera'" @click="settingsTab='camera'">相机</button>
          <button type="button" class="settings-tab" :class="{ active: settingsTab==='controls' }" data-testid="settings-tab-controls" role="tab" :aria-selected="settingsTab==='controls'" @click="settingsTab='controls'">操作</button>
          <button v-if="state?.developer.enabled" type="button" class="settings-tab" :class="{ active: settingsTab==='developer' }" data-testid="dev-toggle" role="tab" :aria-selected="settingsTab==='developer'" @click="devTab='overview'; settingsTab='developer'">开发</button>
        </nav>

        <div class="settings-body">
          <template v-if="settingsTab==='prefs'">
            <p v-if="!state" class="muted" data-testid="title-settings-note">这里复用 Web 已有的呈现设置。</p>
            <div class="settings-section">
              <h3>显示</h3>
              <label class="check"><input v-model="grid" type="checkbox" data-testid="setting-grid" /> 显示地图网格</label>
              <label>呈现方式<select v-model="motionMode" data-testid="setting-motion"><option value="auto">动画呈现（跟随系统减少动态效果设置）</option><option value="off">静态快速呈现</option></select></label>
            </div>
          </template>

          <template v-else-if="settingsTab==='audio'">
            <div class="settings-section">
              <h3>音乐</h3>
              <label class="check"><input v-model="musicEnabled" type="checkbox" data-testid="setting-music" /> 播放音乐（区域、Boss 与结局）</label>
              <label class="settings-slider">音乐音量<output>{{ musicVolume }}</output><input v-model.number="musicVolume" type="range" min="0" max="10" step="1" data-testid="setting-music-volume" :disabled="!musicEnabled" /></label>
              <h3>音效</h3>
              <label class="check"><input v-model="soundEnabled" type="checkbox" data-testid="setting-sound" /> 播放音效（升级、读卷、Goo 蓄力）</label>
              <label class="settings-slider">音效音量<output>{{ soundVolume }}</output><input v-model.number="soundVolume" type="range" min="0" max="10" step="1" data-testid="setting-sfx-volume" :disabled="!soundEnabled" /></label>
              <p class="muted">音量采用上游 SPDSettings 的平方曲线：0–10 档映射到 0–100%。</p>
              <p class="muted">音乐、音效与显示设置保存在本机浏览器，重新打开页面后自动恢复。</p>
              <p v-if="settingsError" class="warning callout" data-testid="settings-error" role="alert">{{ settingsError }}</p>
              <p v-else-if="settingsNotice" class="inline-notice" data-testid="settings-notice" role="status">{{ settingsNotice }}</p>
            </div>
          </template>

          <template v-else-if="settingsTab==='data'">
            <div class="settings-section">
              <h3>存档</h3>
              <p v-if="state" class="muted">当前存档槽 {{ currentSlot ?? '—' }}；游戏会在行动后自动保存。</p>
              <p v-else class="muted">继续或删除进行中的游戏请回到开始界面。</p>
              <div class="button-row">
                <button v-if="state" data-testid="save-button" :disabled="!stable" @click="saveLocal">保存当前局</button>
                <button v-if="state" data-testid="export-save" :disabled="!stable" @click="exportSave">导出存档</button>
              </div>
              <label class="file-picker">
                <input class="visually-hidden" type="file" accept="application/json,.json" data-testid="import-save" @change="importFile" />
                <span class="file-button">选择文件</span>
                <span class="file-name" :class="{ muted: !importName }">{{ importName || '未选择任何文件' }}</span>
              </label>
              <p v-if="notice" class="inline-notice" role="status">{{ notice }}</p>
            </div>
          </template>

          <template v-else-if="settingsTab==='camera'">
            <div v-if="state" class="settings-section">
              <h3>地图相机</h3>
              <p class="muted">手机可用双指缩放/拖动；桌面可用滚轮缩放。</p>
              <div class="button-row">
                <button data-testid="setting-camera-fit" @click="stageRef?.fitToContent(); panel = null">适应地图</button>
                <button data-testid="setting-camera-recenter" @click="stageRef?.recenter(); panel = null">回到英雄</button>
              </div>
            </div>
            <p v-else class="muted">开始冒险后可调整地图相机。</p>
          </template>

          <template v-else-if="settingsTab==='controls'">
            <div class="settings-section">
              <h3>操作</h3>
              <dl class="shortcuts">
                <div><dt>移动</dt><dd><kbd>WASD</kbd> / <kbd>方向键</kbd></dd></div>
                <div><dt>攻击</dt><dd>点击敌人</dd></div>
                <div><dt>等待</dt><dd><kbd>空格</kbd></dd></div>
                <div><dt>背包</dt><dd><kbd>B</kbd></dd></div>
                <div><dt>快捷开袋</dt><dd><kbd>Shift</kbd>+<kbd>B</kbd> / 长按背包</dd></div>
                <div><dt>日志</dt><dd><kbd>J</kbd></dd></div>
                <div><dt>地图</dt><dd>拖动平移 · <kbd>±</kbd> 缩放</dd></div>
              </dl>
            </div>
          </template>

          <template v-else-if="settingsTab==='developer'">
            <p v-if="!state?.developer.enabled" class="warning">当前局未启用开发权限。请新建开发测试局。</p>
            <template v-else>
              <nav class="dev-tabs" role="tablist" aria-label="开发工具分类">
                <button type="button" class="dev-tab" :class="{ active: devTab==='overview' }" data-testid="dev-tab-overview" role="tab" :aria-selected="devTab==='overview'" @click="devTab='overview'">概览</button>
                <button type="button" class="dev-tab" :class="{ active: devTab==='location' }" data-testid="dev-tab-location" role="tab" :aria-selected="devTab==='location'" @click="devTab='location'">位置</button>
                <button type="button" class="dev-tab" :class="{ active: devTab==='items' }" data-testid="dev-tab-items" role="tab" :aria-selected="devTab==='items'" @click="devTab='items'">物品</button>
              </nav>

              <div v-if="devTab==='overview'" class="dev-body" data-testid="dev-pane-overview">
                <dl class="debug-facts"><dt>种子</dt><dd>{{state.seed}}</dd><dt>局 ID</dt><dd>{{state.runId}}</dd><dt>位置</dt><dd>第 {{map?.depth}} 层 / 格 {{state.hero.pos}}</dd><dt>逻辑时间</dt><dd>{{state.scheduler.now}}</dd><dt>契约版本</dt><dd>{{state.schemaVersion}}</dd><dt>RNG</dt><dd>{{state.random.algorithm}} · {{state.random.stack.map(s=>s.draws).join('/')}} 次</dd></dl>
                <fieldset :disabled="!state.developer.enabled||!canAct"><legend>测试控制</legend><div class="button-row"><button data-testid="dev-full-vision" :aria-pressed="state.developer.fullVision" @click="dispatch({type:'dev:full-vision',enabled:!state.developer.fullVision})">全视野 {{state.developer.fullVision?'开':'关'}}</button><button data-testid="dev-invulnerable" :aria-pressed="state.developer.invulnerable" @click="dispatch({type:'dev:invulnerable',enabled:!state.developer.invulnerable})">无敌 {{state.developer.invulnerable?'开':'关'}}</button><button data-testid="dev-heal" @click="dispatch({type:'dev:heal'})">恢复生命</button></div></fieldset>
                <div class="button-row"><button data-testid="dev-export-report" @click="report">导出报告</button></div>
                <p class="muted">把光标移到地图格子上，使用可拖动的格子信息浮窗查看地形、物品、生物、陷阱和环境效果。</p>
              </div>

              <div v-else-if="devTab==='location'" class="dev-body" data-testid="dev-pane-location">
                <dl class="debug-facts"><dt>当前位置</dt><dd>第 {{map?.depth}} 层 / 格 {{state.hero.pos}}</dd><dt>已选目标</dt><dd data-testid="dev-selected-cell">{{selected ?? '—'}}</dd></dl>
                <div class="button-row"><button data-testid="dev-pick-cell" @click="beginDevPick('teleport')">在地图上点击传送格</button></div>
                <div class="form-row"><label>目标层<input v-model.number="devDepth" type="number" min="1" max="24"/></label><button data-testid="dev-goto-depth" @click="dispatch({type:'dev:goto-depth',depth:devDepth as Depth})">跳到该层入口</button></div>
                <div class="button-row"><button data-testid="dev-goo-scenario" :disabled="!state.developer.enabled||!canAct" @click="dispatch({type:'dev:goto-depth',depth:5})">第 5 层 · Goo</button><button data-testid="dev-prison-scenario" :disabled="!state.developer.enabled||!canAct" @click="dispatch({type:'dev:goto-depth',depth:6})">第 6 层 · Prison</button></div>
              </div>

              <div v-else class="dev-body" data-testid="dev-pane-items">
                <div class="debug-item-filters">
                  <label class="field">搜索<input v-model="itemQuery" data-testid="item-debug-search" placeholder="名称或 typeId" /></label>
                  <label class="field">类别<select v-model="itemCategory" data-testid="item-debug-category"><option value="">全部</option><option v-for="category in itemCategories" :key="category" :value="category">{{ categoryName(category) }}</option></select></label>
                  <label class="field">等级<input v-model.number="debugLevel" data-testid="item-debug-level" type="number" min="-3" max="24" /></label>
                  <label class="field">数量<input v-model.number="debugQuantity" data-testid="item-debug-quantity" type="number" min="1" max="999" /></label>
                  <label class="field">充能<input v-model.number="debugCharges" data-testid="item-debug-charges" type="number" min="0" max="999" /></label>
                </div>
                <div class="debug-item-summary"><span>{{ itemCatalog.length }} / {{ itemDefinitions.length }} 项</span><span class="muted">直接放进行囊，不消耗回合</span></div>
                <ul class="debug-item-list">
                  <li v-for="entry in itemCatalog" :key="entry.id" class="debug-item" :data-item-id="entry.id">
                    <ItemIcon :type-id="entry.id" :identified="true" :scale="2" />
                    <div class="debug-item-main"><strong>{{ entry.displayName }}</strong><code>{{ entry.id }}</code><span>{{ categoryName(entry.category) }} · {{ entry.status }}<template v-if="entry.wand"> · 最大 {{ Math.min(entry.wand.initialCharges + Math.max(0, debugLevel), 10) }} 充能</template><template v-if="entry.artifact"> · 上限 {{ entry.artifact.chargeCap }} 充能</template></span></div>
                    <button data-testid="debug-give-item" :data-item="entry.id" :disabled="entry.status === 'unimplemented' || !state.developer.enabled" @click="giveDebugItem(entry)">{{ entry.status === 'unimplemented' ? '未实现' : '获得' }}</button>
                  </li>
                </ul>
                <p v-if="!itemCatalog.length" class="muted">没有匹配物品。</p>
                <details>
                  <summary>生成生物 / 其他内容</summary>
                  <div class="dev-combobox" data-testid="dev-spawn-combobox" :data-selected="spawnId">
                    <label class="field">搜索内容<input v-model="spawnQuery" type="search" data-testid="dev-spawn-search" placeholder="名称或 ID" autocomplete="off" role="combobox" aria-controls="dev-spawn-list" :aria-expanded="spawnOpen" @focus="openSpawn" @blur="spawnOpen = false" @input="onSpawnInput" @keydown="spawnKeydown" /></label>
                    <div v-if="spawnOpen" id="dev-spawn-list" class="dev-spawn-list" role="listbox" data-testid="dev-spawn-list">
                      <button v-for="(entry, index) in spawnFiltered" :key="entry.id" type="button" class="dev-spawn-option" :class="{ active: index === spawnActive }" role="option" :aria-selected="spawnId === entry.id" data-testid="dev-spawn-option" :data-spawn-id="entry.id" @mouseenter="spawnActive = index" @mousedown.prevent="selectSpawn(entry)"><ItemIcon v-if="entry.kind === 'item'" :type-id="entry.id" :identified="true" :scale="1" /><span class="dev-spawn-option-name">{{ entry.name }}</span><small>{{ entry.id }} · {{ entry.status }}</small></button>
                      <p v-if="!spawnFiltered.length" class="dev-spawn-empty">没有匹配的内容。</p>
                    </div>
                    <div v-if="spawnSelected" class="dev-spawn-selected" data-testid="dev-spawn-selected"><span>已选：{{ spawnSelected.name }}</span><small>{{ spawnSelected.id }}</small><button type="button" data-testid="dev-spawn-clear" @click="clearSpawn">清除</button></div>
                  </div>
                  <label>数量<input v-model.number="spawnQuantity" type="number" min="1"/></label>
                  <p class="muted">生成格：{{devCell}} <button data-testid="dev-pick-spawn-cell" @click="beginDevPick('spawn')">在地图上选择</button></p>
                  <button data-testid="dev-spawn" :disabled="!spawnId" @click="spawn">生成</button>
                </details>
              </div>
            </template>
          </template>
        </div>

        <div class="button-row settings-actions">
          <button data-testid="settings-back" @click="closeSettings">{{ settingsOrigin === 'pause' ? '返回冒险菜单' : state ? '关闭设置' : '返回标题' }}</button>
        </div>
      </section>

      <section v-else-if="ended" class="outcome" :data-reason="ended">
        <RunSummaryWindow v-if="runSummaryView" :summary="runSummaryView" :reason="ended" :tainted="state?.developer.tainted === true" @inspect="close" @report="report" @restart="restart" @rankings="openRankingsFromRun" />
        <p v-else class="outcome-title">{{ ended === 'hero-dead' ? '地牢记住了你的足迹。' : ended === 'victory' ? '你带着 Yendor 护符结束了远征。' : '本版切片已完成；后续内容尚未开放。' }}</p>
        <RunStatsPanel v-if="state" :state="state" :badges="runBadgeRecords" data-testid="run-outcome-stats" />
      </section>

      <p v-if="error" data-testid="dialog-error" role="alert" class="warning callout">{{ error }}</p>
      <p v-if="storageError" data-testid="storage-error" role="alert" class="warning callout">{{ storageError }}</p>
    </div>
    <nav v-if="panel === 'inventory' || (bagWindowOpen && !!request)" class="inventory-tabs inventory-tabs-window" role="tablist" aria-label="背包容器" data-testid="inventory-tabs">
      <button v-for="tab in bagTabs" :key="tab.id ?? 'backpack'" class="inventory-tab" :class="{ active: selectedBag === tab.id }" data-testid="inventory-tab" :data-bag="tab.id ?? 'backpack'" :title="tab.label" :aria-label="tab.label" @click="selectedBag = tab.id; itemId = null">
        <ItemIcon v-if="tabBag(tab)" :item="tabBag(tab)!" :scale="1" />
        <span v-else class="inventory-tab-backpack" aria-hidden="true" />
        <span class="tab-name visually-hidden">{{ tab.label }}</span>
      </button>
    </nav>
  </dialog>
  <ScenarioSelect v-if="scenarioOpen" @select="startScenario" @close="scenarioOpen = false" />
  <StoryWindow ref="storyRef" @close="storyOpen = false" />
  <div v-if="badgeToast" class="badge-toast" data-testid="badge-toast" role="status">
    <span class="badge-toast-sprite" :style="badgeSpriteStyle(badgeToast.image!, 3)" aria-hidden="true"></span>
    <span class="badge-toast-copy">
      <strong>新徽章</strong>
      <span data-testid="badge-toast-title">{{ badgeToast.title }}</span>
      <small>{{ badgeToast.description }}</small>
    </span>
  </div>
</main>
</template>
<style src="./ui/game/game.css"></style>
