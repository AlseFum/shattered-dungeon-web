<script setup lang="ts">
/*
 * BuffIndicator large-film icon (16x16 frames, 16 columns).
 * Source: assets/interfaces/large_buffs.png, pinned upstream revision
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0. Presentation only.
 */
import { computed } from 'vue'
const props = defineProps<{ icon: number; scale?: number; label?: string }>()
const style = computed(() => {
  if (props.icon < 0) return {}
  const scale = Math.max(1, Math.min(4, props.scale ?? 2))
  const columns = 16
  return {
    width: `${16 * scale}px`,
    height: `${16 * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/large_buffs.png)`,
    backgroundPosition: `${-(props.icon % columns) * 16 * scale}px ${-Math.floor(props.icon / columns) * 16 * scale}px`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
  }
})
</script>
<template>
  <span v-if="icon >= 0" comp-name="BuffIcon" class="buff-atlas-icon" :style="style" aria-hidden="true"><span v-if="label" class="buff-atlas-text">{{ label }}</span></span>
  <span v-else comp-name="BuffIcon" class="buff-unknown" aria-hidden="true">?</span>
</template>
<style scoped>
.buff-atlas-icon { position: relative; display: block; flex: none; image-rendering: pixelated; background-repeat: no-repeat; }
.buff-atlas-text { position: absolute; right: 2px; bottom: 0; color: #a9e2ad; font: 10px/1 ui-monospace, monospace; text-shadow: 0 1px 0 #000, 0 0 3px #000; }
.buff-unknown { display: grid; place-items: center; width: 32px; height: 32px; border: 1px dashed #6a7458; border-radius: 4px; color: #c6b887; font: 15px/1 ui-monospace, monospace; }
</style>
