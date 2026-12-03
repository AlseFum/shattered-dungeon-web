<script setup lang="ts">
import { computed } from 'vue'
import { itemIcon, journalPageIconType } from './item-icons'
import { useItemAppearance } from './item-appearance-context'
import type { ItemState } from '../../game/contracts'
const props = defineProps<{ item?: ItemState; typeId?: string; identified?: boolean; scale?: number }>()
const appearance = useItemAppearance(() => props.item?.typeId ?? props.typeId)
const icon = computed(() => itemIcon({
  typeId: journalPageIconType(
    props.item?.typeId ?? props.typeId,
    props.item?.components.find(component => component.typeId === 'content:journal-page')?.data.document,
  ),
  identified: props.item?.identified ?? props.identified ?? false,
  appearance: appearance.value,
}))
const style = computed(() => {
  const iconValue = icon.value
  if (!iconValue) return {}
  // Atlas sources are 2x pixel art; `scale` controls display magnification only.
  const scale = Math.max(1, Math.min(6, props.scale ?? 2))
  const atlas = iconValue.url.includes('item_icons') ? { w: 128, h: 64 } : { w: 256, h: 512 }
  return {
    width: `${iconValue.sw * scale}px`, height: `${iconValue.sh * scale}px`,
    backgroundImage: `url(${iconValue.url})`,
    backgroundPosition: `${-iconValue.sx * scale}px ${-iconValue.sy * scale}px`,
    backgroundSize: `${atlas.w * scale}px ${atlas.h * scale}px`,
  }
})
</script>
<template><span v-if="icon" comp-name="ItemIcon" class="item-atlas-icon" :style="style" aria-hidden="true"/><span v-else comp-name="ItemIcon" class="item-icon-fallback" aria-hidden="true">◇</span></template>
<style scoped>.item-atlas-icon { display: inline-block; flex-shrink: 0; image-rendering: pixelated; background-repeat: no-repeat; vertical-align: middle; }
.item-icon-fallback { display: grid; place-items: center; width: 36px; height: 36px; border: 1px dashed #57614d; border-radius: 4px; color: #b9a97c; }</style>
