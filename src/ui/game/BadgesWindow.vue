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
        全局成就
        <span class="badges-count" data-testid="badges-count">{{ unlocked }} / {{ total }}</span>
      </p>
      <p class="muted" data-testid="badges-shell-note">
        已接入 {{ coverage.visibleImplemented }} / {{ coverage.visibleTotal }} 个可见徽章：可由本局统计、Boss 等级、物品等级、护符胜利与挑战直接推导的条件会在冒险中解锁。其余 {{ coverage.visibleGaps.length }} 个解锁条件仍是明确缺口，点开徽章可查看原因。
      </p>
      <p v-if="storageError" class="warning callout" data-testid="badges-storage-error">{{ storageError }}</p>
    </div>

    <div class="badges-grid" role="group" aria-label="成就徽章">
      <button
        v-for="entry in display"
        :key="entry.badge.id"
        type="button"
        class="badge-button"
        :class="{ locked: !entry.unlocked }"
        :data-badge-id="entry.badge.id"
        :data-unlocked="entry.unlocked"
        :aria-label="`${entry.badge.title}（${entry.unlocked ? '已解锁' : '未解锁'}）`"
        :title="entry.badge.title ?? ''"
        @click="open(entry)"
      >
        <span class="badge-sprite" :class="{ dim: !entry.unlocked }" :style="iconStyle(entry.badge.image!, 3)" aria-hidden="true"></span>
      </button>
    </div>

    <div v-if="selected" class="badge-detail-layer" data-testid="badge-detail" @click.self="selected = null">
      <div class="badge-detail-card" role="dialog" aria-modal="true" :aria-label="selected.badge.title ?? '成就'">
        <span class="badge-sprite" :class="{ dim: !selected.unlocked }" :style="iconStyle(selected.badge.image!, 4)" aria-hidden="true"></span>
        <h3 data-testid="badge-detail-title">{{ selected.badge.title }}</h3>
        <p data-testid="badge-detail-desc">{{ selected.badge.description }}</p>
        <p v-if="selectedGap" class="badge-detail-gap" data-testid="badge-detail-gap">
          未接入：{{ selectedGap }}
        </p>
        <p class="badge-detail-status" :class="{ unlocked: selected.unlocked }" data-testid="badge-detail-status">
          {{ selected.unlocked ? '已解锁' : '未解锁' }}
        </p>
        <button ref="closeButton" type="button" data-testid="badge-detail-close" @click="selected = null">关闭</button>
      </div>
    </div>
  </section>
</template>
