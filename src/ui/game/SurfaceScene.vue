<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { hasMessage, messageText } from './messages'
import { t } from './i18n'
import type { HeroClass } from '../../game/contracts'

const props = defineProps<{ heroClass: HeroClass }>()
const emit = defineEmits<{ finish: [] }>()

const SCALE = 3
// `SurfaceScene` counts daytime as 8:00-19:00 inclusive and uses `THEME_2`.
const atlas = `${import.meta.env.BASE_URL}assets/interfaces/surface.png`
const avatars = `${import.meta.env.BASE_URL}assets/sprites/avatars.png`
const root = ref<HTMLElement | null>(null)
const hour = new Date().getHours()
const daytime = ref(hour >= 8 && hour <= 19)
const exitLabel = computed(() =>
  hasMessage('scenes.surfacescene.exit') ? messageText('scenes.surfacescene.exit') : t('common.end'),
)

// `Avatar` uses a 24x32 frame from `Assets.Sprites.AVATARS`; the sheet orders
// hero classes by upstream ordinal, which differs from the port's union order.
const AVATAR_FRAME: Readonly<Record<HeroClass, number>> = { warrior: 0, mage: 1, rogue: 2, huntress: 3, duelist: 4, cleric: 5 }
const avatarStyle = computed(() => ({
  width: `${24 * SCALE}px`,
  height: `${32 * SCALE}px`,
  backgroundImage: `url(${avatars})`,
  backgroundSize: `${256 * SCALE}px ${32 * SCALE}px`,
  backgroundPosition: `${-AVATAR_FRAME[props.heroClass] * 24 * SCALE}px 0`,
}))

/** Deterministic star field; upstream places 100 one-pixel `ColorBlock`s. */
function makeStars(): { x: number; y: number; size: number; alpha: number }[] {
  let seed = 0x5f3759df
  const next = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000)
  return Array.from({ length: 100 }, () => {
    const size = next() * 2
    const x = next() * 80 - size / 2
    const y = next() * 112 - size / 2
    return { x, y, size, alpha: Math.max(0, size * (1 - y / 112)) }
  })
}
const stars = daytime.value ? [] : makeStars()

interface Cloud { frame: 0 | 1 | 2; x: number; y: number; scale: number; duration: number }
const CLOUD_FRAMES = [
  { top: 0, width: 49, height: 20 },
  { top: 20, width: 49, height: 22 },
  { top: 42, width: 50, height: 18 },
] as const
function makeClouds(): Cloud[] {
  let seed = 0x1234abcd
  const next = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 0x100000000)
  const range = (112 * 2) / 3
  return Array.from({ length: 5 }, (_, i) => {
    const y = (4 - i) * (range / 5) + next() * (range / 5)
    return {
      frame: (Math.floor(next() * 3) as 0 | 1 | 2),
      x: next() * (80 + 49) - 49,
      y,
      scale: 1 - y / 112,
      duration: 38 + next() * 24,
    }
  })
}
const clouds = makeClouds()
const cloudStyle = (cloud: Cloud): Record<string, string> => {
  const frame = CLOUD_FRAMES[cloud.frame]
  return {
    top: `${cloud.y * SCALE}px`,
    left: `${cloud.x * SCALE}px`,
    width: `${frame.width * SCALE}px`,
    height: `${frame.height * SCALE}px`,
    backgroundImage: `url(${atlas})`,
    backgroundPosition: `${-88 * SCALE}px ${-frame.top * SCALE}px`,
    backgroundSize: `${256 * SCALE}px ${128 * SCALE}px`,
    '--cloud-scale': `${cloud.scale}`,
    animationDuration: `${cloud.duration}s`,
    animationDirection: daytime.value ? 'normal' : 'reverse',
  }
}

onMounted(() => root.value?.focus())
</script>

<template>
  <section
    ref="root"
    class="game-app surface-scene"
    data-testid="surface-scene"
    :data-daytime="daytime"
    role="dialog"
    aria-modal="true"
    :aria-label="t('surface.arrival')"
    tabindex="-1"
  >
    <div class="surface-card">
      <div class="surface-frame">
        <div class="surface-sky" aria-hidden="true">
          <span v-for="(star, i) in stars" :key="`star-${i}`" class="surface-star" :style="{ left: `${star.x * SCALE}px`, top: `${star.y * SCALE}px`, width: `${star.size * SCALE}px`, height: `${star.size * SCALE}px`, opacity: star.alpha }" />
          <span v-for="(cloud, i) in clouds" :key="`cloud-${i}`" class="surface-cloud" :style="cloudStyle(cloud)" />
          <span class="surface-hero" :style="avatarStyle" data-testid="surface-hero" />
        </div>
        <img class="surface-atlas" :src="atlas" alt="" aria-hidden="true" />
      </div>
      <button type="button" class="primary surface-finish" data-testid="surface-finish" @click="emit('finish')">{{ exitLabel }}</button>
    </div>
  </section>
</template>

<style scoped>
.game-app.surface-scene {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: #05070d;
  color: #eee7d0;
  animation: surface-in .5s steps(6, end) both;
}
.surface-card { display: grid; justify-items: center; gap: 12px; }
.surface-frame {
  position: relative;
  width: 264px;
  height: 375px;
  overflow: hidden;
  image-rendering: pixelated;
}
.surface-sky {
  position: absolute;
  left: 12px;
  top: 27px;
  width: 240px;
  height: 336px;
  overflow: hidden;
  background: linear-gradient(#4488ff 0%, #cceeff 100%);
}
.surface-scene[data-daytime='false'] .surface-sky {
  background: linear-gradient(#001155 0%, #335980 100%);
}
.surface-atlas {
  position: absolute;
  left: 0;
  top: 0;
  width: 768px;
  height: 384px;
  max-width: none;
  pointer-events: none;
}
.surface-hero {
  position: absolute;
  left: 84px;
  bottom: 0;
  image-rendering: pixelated;
}
.surface-scene[data-daytime='true'] .surface-hero { filter: brightness(1.2); }
.surface-star { position: absolute; background: #fff; image-rendering: pixelated; }
.surface-cloud {
  position: absolute;
  background-repeat: no-repeat;
  image-rendering: pixelated;
  transform-origin: left top;
  animation-name: cloud-drift;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}
.surface-finish { width: 216px; min-height: 60px; }
@keyframes cloud-drift { from { transform: translateX(0) scale(var(--cloud-scale, 1)) } to { transform: translateX(360px) scale(var(--cloud-scale, 1)) } }
@keyframes surface-in { from { opacity: 0 } to { opacity: 1 } }
@media (prefers-reduced-motion: reduce) {
  .game-app.surface-scene { animation: none; }
  .surface-cloud { animation: none; }
}
</style>
