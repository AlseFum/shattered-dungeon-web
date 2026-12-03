<script setup lang="ts">
/*
 * One read-only icon renderer for the WndTitledMessage/WndInfo window family.
 * Every branch uses the pinned upstream atlas frame: ItemSpriteSheet,
 * TalentIcon, BuffIcon, HeroIcon, interfaces/icons or a mob sprite frame.
 */
import { computed } from 'vue'
import ItemIcon from './ItemIcon.vue'
import TalentIcon from './TalentIcon.vue'
import BuffIcon from './BuffIcon.vue'
import AtlasSprite from './AtlasSprite.vue'
import { ARMOR_ABILITY_ICON_INDEX, SUBCLASS_ICON_INDEX, HERO_ICON_URL, npcIcon, type WindowIconSpec } from './window-icons'

const props = withDefaults(defineProps<{ icon: WindowIconSpec; scale?: number }>(), { scale: 2 })
const npc = computed(() => props.icon.kind === 'npc' ? npcIcon(props.icon.typeId) : null)
const subclass = computed(() => props.icon.kind === 'subclass' ? SUBCLASS_ICON_INDEX[props.icon.subclass] ?? 0 : 0)
const subclassFrame = computed(() => ({ x: (subclass.value % 8) * 16, y: Math.floor(subclass.value / 8) * 16 }))
const ability = computed(() => props.icon.kind === 'ability' ? ARMOR_ABILITY_ICON_INDEX[props.icon.ability] : 0)
const abilityFrame = computed(() => ({ x: (ability.value % 8) * 16, y: Math.floor(ability.value / 8) * 16 }))
const npcFrame = computed(() => {
  const spec = npc.value
  if (!spec) return { x: 0, y: 0 }
  const columns = Math.max(1, Math.floor(spec.sheetWidth / spec.frameWidth))
  return { x: (spec.frame % columns) * spec.frameWidth, y: Math.floor(spec.frame / columns) * spec.frameHeight }
})
</script>

<template>
  <span v-if="icon.kind === 'item'" comp-name="WindowIcon" class="window-icon" data-testid="window-icon-item">
    <ItemIcon :type-id="icon.typeId" :identified="icon.identified ?? true" :scale="scale" />
  </span>
  <span v-else-if="icon.kind === 'talent'" comp-name="WindowIcon" class="window-icon" data-testid="window-icon-talent">
    <TalentIcon :icon="icon.icon" :scale="scale" />
  </span>
  <span v-else-if="icon.kind === 'buff'" comp-name="WindowIcon" class="window-icon" data-testid="window-icon-buff">
    <BuffIcon :icon="icon.icon" :label="icon.text" :scale="scale" />
  </span>
  <span v-else-if="icon.kind === 'subclass'" comp-name="WindowIcon" class="window-icon" data-testid="window-icon-subclass">
    <AtlasSprite :url="HERO_ICON_URL" :sx="subclassFrame.x" :sy="subclassFrame.y" :sw="16" :sh="16" :sheet-width="128" :sheet-height="256" :scale="scale" />
  </span>
  <span v-else-if="icon.kind === 'ability'" comp-name="WindowIcon" class="window-icon" data-testid="window-icon-ability">
    <AtlasSprite :url="HERO_ICON_URL" :sx="abilityFrame.x" :sy="abilityFrame.y" :sw="16" :sh="16" :sheet-width="128" :sheet-height="256" :scale="scale" />
  </span>
  <span v-else-if="icon.kind === 'npc' && npc" comp-name="WindowIcon" class="window-icon" data-testid="window-icon-npc" :data-npc="icon.typeId">
    <AtlasSprite :url="npc.url" :sx="npcFrame.x" :sy="npcFrame.y" :sw="npc.frameWidth" :sh="npc.frameHeight" :sheet-width="npc.sheetWidth" :sheet-height="npc.sheetHeight" :scale="scale" />
  </span>
  <span v-else-if="icon.kind === 'atlas'" comp-name="WindowIcon" class="window-icon" data-testid="window-icon-atlas">
    <AtlasSprite :url="icon.url" :sx="icon.sx" :sy="icon.sy" :sw="icon.sw" :sh="icon.sh" :sheet-width="icon.sheetWidth" :sheet-height="icon.sheetHeight" :scale="scale" />
  </span>
  <span v-else comp-name="WindowIcon" class="window-icon window-icon-fallback" data-testid="window-icon-fallback" aria-hidden="true">?</span>
</template>

<style scoped>
.window-icon { display: grid; place-items: center; flex: none; }
.window-icon-fallback { width: 32px; height: 32px; border: 1px solid #5b604f; color: #b9b29a; font: 18px/1 var(--pixel-font); }
</style>
