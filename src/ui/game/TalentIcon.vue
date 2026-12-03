<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ icon: number; scale?: number }>()
const style = computed(() => {
  const scale = Math.max(1, Math.min(4, props.scale ?? 1))
  const index = Math.max(0, Math.floor(props.icon))
  const column = index % 32
  const row = Math.floor(index / 32)
  return {
    width: `${16 * scale}px`, height: `${16 * scale}px`,
    backgroundImage: "url('/assets/interfaces/talent_icons.png')",
    backgroundPosition: `${-column * 16 * scale}px ${-row * 16 * scale}px`,
    backgroundSize: `${512 * scale}px ${128 * scale}px`,
  }
})
</script>
<template><span comp-name="TalentIcon" class="talent-atlas-icon" :style="style" aria-hidden="true" /></template>
<style scoped>.talent-atlas-icon { display: block; image-rendering: pixelated; background-repeat: no-repeat; }</style>
