<script setup lang="ts">
/*
 * Global achievement/badge window — web equivalent of
 * ui/BadgesGrid.java + windows/WndBadge.java for the title-screen journal.
 *
 * Shell scope: the pinned registry, global profile and locked/unlocked grid are
 * real. The engine now validates the run-scoped subset of `Badges.validate*`
 * whose inputs exist; badges outside that subset keep an explicit gap reason
 * from `src/game/badge-triggers.ts` instead of pretending the condition works.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  BADGE_ATLAS_COLUMNS,
  BADGE_ATLAS_ROWS,
  BADGE_IMAGE_SIZE,
  VISIBLE_BADGE_COUNT,
  badgeDisplay,
  unlockedVisibleCount,
  type BadgeDisplayEntry,
  type BadgeProfile,
} from '../../game/badges'
import { badgeCoverage, badgeGap } from '../../game/badge-triggers'
import { t } from './i18n'

const props = defineProps<{ profile: BadgeProfile; storageError?: string | null }>()

const selected = ref<BadgeDisplayEntry | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const display = computed(() => badgeDisplay(props.profile))
const unlocked = computed(() => unlockedVisibleCount(props.profile))
const coverage = badgeCoverage()
const selectedGap = computed(() => selected.value ? badgeGap(selected.value.badge.id) : null)
const total = VISIBLE_BADGE_COUNT
const atlasUrl = `${import.meta.env.BASE_URL}assets/interfaces/badges.png`

function iconStyle(image: number, scale: number) {
  const size = BADGE_IMAGE_SIZE * scale
  const col = image % BADGE_ATLAS_COLUMNS
  const row = Math.floor(image / BADGE_ATLAS_COLUMNS)
  return {
    width: `${size}px`,
    height: `${size}px`,
    backgroundImage: `url(${atlasUrl})`,
    backgroundSize: `${BADGE_IMAGE_SIZE * BADGE_ATLAS_COLUMNS * scale}px ${BADGE_IMAGE_SIZE * BADGE_ATLAS_ROWS * scale}px`,
    backgroundPosition: `-${col * size}px -${row * size}px`,
  }
}

async function open(entry: BadgeDisplayEntry) {
  selected.value = entry
  await nextTick()
  closeButton.value?.focus()
}

// Escape closes WndBadge first, not the whole achievement window.
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !selected.value) return
  event.preventDefault()
  event.stopPropagation()
  selected.value = null
}

watch(selected, active => {
  if (active) window.addEventListener('keydown', onKeydown, true)
  else window.removeEventListener('keydown', onKeydown, true)
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<template>
  <section comp-name="BadgesWindow" class="badges-panel" data-testid="badges-panel">
    <div class="badges-summary">
      <p class="section-lead">
        {{ t('ui.badgesTitle') }}
        <span class="badges-count" data-testid="badges-count">{{ unlocked }} / {{ total }}</span>
      </p>
      <p class="muted" data-testid="badges-shell-note">
        {{ t('ui.badgesNote',{implemented:coverage.visibleImplemented,total:coverage.visibleTotal,gaps:coverage.visibleGaps.length}) }}
      </p>
      <p v-if="storageError" class="warning callout" data-testid="badges-storage-error">{{ storageError }}</p>
    </div>

    <div class="badges-grid" role="group" :aria-label="t('ui.badgesAria')">
      <button
        v-for="entry in display"
        :key="entry.badge.id"
        type="button"
        class="badge-button"
        :class="{ locked: !entry.unlocked }"
        :data-badge-id="entry.badge.id"
        :data-unlocked="entry.unlocked"
        :aria-label="t('ui.badgeAria',{title:entry.badge.title ?? '',state:entry.unlocked ? t('ui.unlocked') : t('ui.locked')})"
        :title="entry.badge.title ?? ''"
        @click="open(entry)"
      >
        <span class="badge-sprite" :class="{ dim: !entry.unlocked }" :style="iconStyle(entry.badge.image!, 3)" aria-hidden="true"></span>
      </button>
    </div>

    <div v-if="selected" class="badge-detail-layer" data-testid="badge-detail" @click.self="selected = null">
      <div class="badge-detail-card" role="dialog" aria-modal="true" :aria-label="t('ui.badgeDetailAria',{title:selected.badge.title ?? ''})">
        <span class="badge-sprite" :class="{ dim: !selected.unlocked }" :style="iconStyle(selected.badge.image!, 4)" aria-hidden="true"></span>
        <h3 data-testid="badge-detail-title">{{ selected.badge.title }}</h3>
        <p data-testid="badge-detail-desc">{{ selected.badge.description }}</p>
        <p v-if="selectedGap" class="badge-detail-gap" data-testid="badge-detail-gap">
          {{ t('ui.badgeGap',{gap:selectedGap}) }}
        </p>
        <p class="badge-detail-status" :class="{ unlocked: selected.unlocked }" data-testid="badge-detail-status">
          {{ selected.unlocked ? t('ui.unlocked') : t('ui.locked') }}
        </p>
        <button ref="closeButton" type="button" data-testid="badge-detail-close" @click="selected = null">{{ t('common.close') }}</button>
      </div>
    </div>
  </section>
</template>
