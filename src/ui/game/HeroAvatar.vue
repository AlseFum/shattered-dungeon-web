<script setup lang="ts">
import { computed } from 'vue'
import type { HeroClass } from '../../game/contracts'

const props = withDefaults(defineProps<{ heroClass: HeroClass; scale?: number }>(), { scale: 3 })
// HeroSelectScene.HeroBtn uses new Image(cl.spritesheet(), 0, 90, 12, 15).
const frame = computed(() => {
  const scale = props.scale
  return {
    width: `${12 * scale}px`,
    height: `${15 * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/sprites/${props.heroClass}.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `0 ${-90 * scale}px`,
  }
})
</script>

<template>
  <span comp-name="HeroAvatar" class="hero-avatar" :style="frame" :data-hero-class="heroClass" aria-hidden="true"></span>
</template>
