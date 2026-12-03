<script setup lang="ts">
import { computed } from 'vue'
const props = withDefaults(defineProps<{
  url: string
  sx: number
  sy: number
  sw: number
  sh: number
  sheetWidth: number
  sheetHeight: number
  scale?: number
}>(), { scale: 1 })
/** Upstream Image.frame(uv): crop one frame from an existing atlas. */
const style = computed(() => ({
  width: `${props.sw * props.scale}px`,
  height: `${props.sh * props.scale}px`,
  backgroundImage: `url(${props.url})`,
  backgroundPosition: `${-props.sx * props.scale}px ${-props.sy * props.scale}px`,
  backgroundSize: `${props.sheetWidth * props.scale}px ${props.sheetHeight * props.scale}px`,
}))
</script>

<template>
  <span comp-name="AtlasSprite" class="atlas-sprite" :style="style" aria-hidden="true"></span>
</template>

<style scoped>
.atlas-sprite { display: inline-block; flex: none; background-repeat: no-repeat; image-rendering: pixelated; }
</style>
