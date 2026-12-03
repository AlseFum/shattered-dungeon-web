<script setup lang="ts">
/*
 * StartScene — in-progress game slots, layout port of scenes/StartScene.java.
 *
 * Upstream shows up to GamesInProgress.MAX_SLOTS (6) 120x22 slot buttons plus a
 * new-game slot, a level/time sort button when there are >= 2 games, and the
 * title background. Clicking a slot opens WndGameInProgress (continue/erase);
 * clicking new opens HeroSelectScene with that slot.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import HeroAvatar from './HeroAvatar.vue'
import ItemIcon from './ItemIcon.vue'
import { experienceForLevel } from '../../game/combat'
import { HERO_CLASS_NAMES } from '../../game/content'
import type { HeroClass } from '../../game/contracts'
import { formatPlayTime, lastPlayedText, slotChallengeCount, type GameSlotInfo, type SlotSort } from '../../adapters/game-slots'
import { seedToCode } from '../../game/seed-code'
import { t } from './i18n'

const props = defineProps<{
  slots: readonly GameSlotInfo[]
  sort: SlotSort
  newSlot: number | null
  motion: boolean
}>()
const emit = defineEmits<{
  continue: [slot: number]
  'new-game': [slot: number]
  delete: [slot: number]
  sort: []
  back: []
}>()

const detail = ref<GameSlotInfo | null>(null)
const confirmDelete = ref(false)
const viewport = ref({ w: typeof window === 'undefined' ? 1280 : window.innerWidth, h: typeof window === 'undefined' ? 800 : window.innerHeight })
const landscape = computed(() => viewport.value.w > viewport.value.h)
const decorative = computed(() => !landscape.value)
const avatarScale = computed(() => landscape.value ? 3 : 2)

const CLASS_SIGNATURE: Readonly<Record<HeroClass, string>> = {
  warrior: 'item:broken-seal',
  mage: 'item:mages-staff',
  rogue: 'item:cloak-of-shadows',
  huntress: 'item:spirit-bow',
  duelist: 'item:rapier',
  cleric: 'item:holy-tome',
}

const ICONS = {
  enter: { x: 0, y: 0, w: 16, h: 16 },
  stairs: { x: 0, y: 64, w: 15, h: 16 },
  exit: { x: 0, y: 16, w: 15, h: 11 },
  close: { x: 192, y: 16, w: 14, h: 9 },
  challenge: { x: 144, y: 16, w: 15, h: 12 },
}
function iconStyle(name: keyof typeof ICONS, scale = 1.5) {
  const icon = ICONS[name]
  return {
    width: `${icon.w * scale}px`,
    height: `${icon.h * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `${-icon.x * scale}px ${-icon.y * scale}px`,
  }
}

const sortLabel = computed(() => props.sort === 'level' ? t('start.sortLevel') : t('start.sortTime'))
const detailMaxExp = computed(() => {
  const slot = detail.value
  if (!slot) return 0
  return experienceForLevel(slot.level + 1)
})
/** `WndGameInProgress`: the challenge strip only exists when challenges > 0. */
const detailChallengeCount = computed(() => detail.value ? slotChallengeCount(detail.value) : 0)

/** `WndGameInProgress` seed row: custom seed when set, dungeon seed otherwise. */
function slotSeedText(slot: GameSlotInfo): string {
  return slot.customSeed ? t('start.customSeedValue',{seed:slot.customSeed}) : t('start.dungeonSeedValue',{seed:seedToCode(slot.seed) ?? slot.seed})
}
function slotSubText(slot: GameSlotInfo): string {
  const played = lastPlayedText(slot.lastPlayed)
  return played ? `${slotSeedText(slot)} · ${played}` : slotSeedText(slot)
}

function openSlot(slot: GameSlotInfo): void {
  detail.value = slot
  confirmDelete.value = false
}
function close(): void {
  detail.value = null
  confirmDelete.value = false
}
function continueGame(): void {
  const slot = detail.value
  if (!slot) return
  emit('continue', slot.slot)
  close()
}
function erase(): void {
  const slot = detail.value
  if (!slot) return
  emit('delete', slot.slot)
  close()
}
function newGame(): void {
  if (props.newSlot !== null && props.newSlot > 0) emit('new-game', props.newSlot)
}

watch(() => props.slots, slots => {
  if (detail.value && !slots.some(slot => slot.slot === detail.value!.slot)) close()
})

function measure(): void {
  viewport.value = { w: window.innerWidth, h: window.innerHeight }
}
if (typeof window !== 'undefined') window.addEventListener('resize', measure)
onBeforeUnmount(() => { if (typeof window !== 'undefined') window.removeEventListener('resize', measure) })
</script>

<template>
  <section comp-name="StartScene" class="start-scene" data-testid="start-scene" :data-landscape="landscape">
    <TitleBackdrop :motion="motion" />
    <div class="start-scene-shade" aria-hidden="true"></div>

    <button type="button" class="start-scene-exit" data-testid="start-back" :aria-label="t('common.backToTitle')" @click="emit('back')">
      <span class="start-scene-icon" :style="iconStyle('exit', 1.5)" aria-hidden="true"></span>
    </button>

    <header class="start-scene-header">
      <span class="start-scene-icon" :style="iconStyle('enter', 2)" aria-hidden="true"></span>
      <h1 data-testid="start-title">{{ t('start.inProgress') }}</h1>
    </header>

    <div class="start-scene-body">
      <div class="start-slot-list" data-testid="start-slots" :class="{ portrait: decorative }">
      <button
        v-for="slot in slots"
        :key="slot.slot"
        type="button"
        class="start-slot"
        :data-testid="`start-slot-${slot.slot}`"
        :data-slot="slot.slot"
        :aria-label="t('start.slotAria',{name:HERO_CLASS_NAMES[slot.heroClass],level:slot.level,depth:slot.depth,gold:slot.gold,time:formatPlayTime(slot.playTimeMs),challenge:slotChallengeCount(slot) > 0 ? t('start.challengeAria',{count:slotChallengeCount(slot)}) : '',seed:slot.customSeed ? t('start.seedAria',{seed:slot.customSeed}) : ''})"
        @click="openSlot(slot)"
      >
        <HeroAvatar :hero-class="slot.heroClass" :scale="avatarScale" />
        <span class="start-slot-copy">
          <strong>{{ HERO_CLASS_NAMES[slot.heroClass] }} Lv.{{ slot.level }}</strong>
          <small class="start-slot-meta" data-testid="start-slot-meta">
            <span>{{ t('start.depth',{depth:slot.depth}) }}</span>
            <span data-testid="start-slot-gold">{{ t('start.gold',{gold:slot.gold}) }}</span>
            <span data-testid="start-slot-time">{{ formatPlayTime(slot.playTimeMs) }}</span>
            <span v-if="slotChallengeCount(slot) > 0" class="start-slot-challenge" data-testid="start-slot-challenge">{{ t('start.challengeCount',{count:slotChallengeCount(slot)}) }}</span>
          </small>
          <small class="start-slot-seed" :data-testid="slot.customSeed ? 'start-slot-seed' : 'start-slot-dungeon-seed'">{{ slotSubText(slot) }}</small>
        </span>
        <span class="start-slot-depth">
          <span class="start-scene-icon" :style="iconStyle('stairs', 2)" aria-hidden="true"></span>
          <b>{{ slot.depth }}</b>
        </span>
        <span class="start-slot-level">
          <ItemIcon :type-id="CLASS_SIGNATURE[slot.heroClass]" :identified="true" :scale="2" />
          <b>{{ slot.level }}</b>
        </span>
      </button>

      <button
        v-if="newSlot !== null"
        type="button"
        class="start-slot new-game"
        data-testid="start-new-game"
        @click="newGame"
      >
        <span>{{ t('start.newGame') }}</span>
      </button>
      </div>

      <button v-if="slots.length >= 2" type="button" class="start-sort" data-testid="start-sort" @click="emit('sort')">
        {{ sortLabel }}
      </button>
    </div>

    <div v-if="detail" class="start-dialog-layer" data-testid="start-detail" @click.self="close">
      <div class="start-dialog-card" role="dialog" aria-modal="true">
        <div class="start-detail-title">
          <HeroAvatar :hero-class="detail.heroClass" :scale="1.5" />
          <h2 data-testid="start-detail-title">{{ t('start.detailTitle',{level:detail.level,name:HERO_CLASS_NAMES[detail.heroClass]}) }}</h2>
        </div>
        <div v-if="detailChallengeCount > 0" class="start-challenge-slot" data-testid="start-detail-challenges">
          <span class="start-scene-icon" :style="iconStyle('challenge', 1.2)" aria-hidden="true"></span>
          <span>{{ t('start.challenges') }}</span>
          <b>{{ t('start.challengeItems',{count:detailChallengeCount}) }}</b>
        </div>
        <dl class="start-stats">
          <div><dt>{{ t('start.strength') }}</dt><dd>{{ detail.strength }}</dd></div>
          <div><dt>{{ t('start.health') }}</dt><dd>{{ detail.hp }}/{{ detail.ht }}</dd></div>
          <div><dt>{{ t('start.experience') }}</dt><dd>{{ detail.experience }}/{{ detailMaxExp }}</dd></div>
          <div><dt>{{ t('start.goldLabel') }}</dt><dd>{{ detail.gold }}</dd></div>
          <div><dt>{{ t('start.currentDepth') }}</dt><dd>{{ detail.depth }}</dd></div>
          <div><dt>{{ t('start.maxDepth') }}</dt><dd>{{ detail.maxDepth }}</dd></div>
          <div><dt>{{ t('start.playTime') }}</dt><dd data-testid="start-detail-play-time">{{ formatPlayTime(detail.playTimeMs) }}</dd></div>
          <div><dt>{{ detail.customSeed ? t('start.customSeed') : t('start.dungeonSeed') }}</dt><dd class="start-seed" data-testid="start-detail-seed">{{ detail.customSeed ?? seedToCode(detail.seed) ?? detail.seed }}</dd></div>
        </dl>
        <p v-if="detail.developer" class="start-dev-note">{{ t('start.developerRun') }}</p>

        <template v-if="!confirmDelete">
          <div class="start-dialog-actions">
            <button type="button" class="start-dialog-button gold" data-testid="start-continue" @click="continueGame">
              <span class="start-scene-icon" :style="iconStyle('enter', 1)" aria-hidden="true"></span>
              {{ t('start.continue') }}
            </button>
            <button type="button" class="start-dialog-button" data-testid="start-erase" @click="confirmDelete = true">
              <span class="start-scene-icon" :style="iconStyle('close', 1)" aria-hidden="true"></span>
              {{ t('start.delete') }}
            </button>
          </div>
        </template>
        <template v-else>
          <p class="start-warning">{{ t('start.eraseConfirmBody') }}<br />{{ t('start.eraseConfirmSub') }}</p>
          <div class="start-dialog-actions">
            <button type="button" class="start-dialog-button danger" data-testid="start-erase-confirm" @click="erase">{{ t('start.eraseConfirm') }}</button>
            <button type="button" class="start-dialog-button" data-testid="start-erase-cancel" @click="confirmDelete = false">{{ t('start.eraseCancel') }}</button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
