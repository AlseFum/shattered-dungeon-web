<script setup lang="ts">
/*
 * WndInfoItem / WndInfoMob / WndInfoPlant / WndInfoCell / WndInfoTrap /
 * GameScene examine chooser, as a read-only Web window. Data comes from
 * inspect-presentation.ts; this component never dispatches gameplay actions.
 */
import { computed, ref, watch } from 'vue'
import type { InspectObject, InspectView } from './inspect-presentation'
import { messageMarkupToHtml } from './messages'
import ItemIcon from './ItemIcon.vue'
import HeroAvatar from './HeroAvatar.vue'
import AtlasSprite from './AtlasSprite.vue'
import BuffIcon from './BuffIcon.vue'
import { t } from './i18n'

const props = defineProps<{ view: InspectView }>()
const emit = defineEmits<{ close: []; openHero: [] }>()
const index = ref(0)
watch(() => props.view, () => { index.value = 0 })
const multiple = computed(() => props.view.objects.length > 1)
const selected = computed<InspectObject | undefined>(() => props.view.objects[Math.min(index.value, props.view.objects.length - 1)])
const title = computed(() => selected.value?.title ?? t('ui.inspectTitle'))
const description = computed(() => messageMarkupToHtml(selected.value?.description ?? ''))
const hpRatio = computed(() => {
  const hp = selected.value?.hp
  return hp ? Math.max(0, Math.min(1, hp.hp / Math.max(1, hp.ht))) : 0
})
function select(entry: number) { index.value = entry }
function close() { emit('close') }
</script>

<template>
  <section comp-name="InspectWindow" class="inspect-panel" data-testid="inspect-panel" :data-cell="view.cell" :data-kind="selected?.kind ?? 'cell'">
    <p v-if="multiple" class="inspect-lead" data-testid="inspect-lead">{{ view.lead }}</p>
    <div v-if="multiple" class="inspect-targets" role="tablist" :aria-label="t('ui.inspectTargets')" data-testid="inspect-targets">
      <button
        v-for="(entry, entryIndex) in view.objects"
        :key="entry.id"
        type="button"
        class="inspect-target"
        :class="{ active: entryIndex === index }"
        role="tab"
        :aria-selected="entryIndex === index"
        :data-testid="`inspect-target-${entry.kind}`"
        :data-target-id="entry.id"
        @click="select(entryIndex)"
      >{{ entry.title }}<small>{{ entry.category }}</small></button>
    </div>

    <template v-if="selected">
      <header class="inspect-head">
        <span class="inspect-icon" data-testid="inspect-icon">
          <ItemIcon v-if="selected.icon && selected.icon.kind === 'item'" :item="selected.icon.item" :scale="4" />
          <HeroAvatar v-else-if="selected.icon && selected.icon.kind === 'hero'" :hero-class="selected.icon.heroClass" :scale="4" />
          <AtlasSprite v-else-if="selected.icon && selected.icon.kind === 'atlas'" :url="selected.icon.url" :sx="selected.icon.sx" :sy="selected.icon.sy" :sw="selected.icon.sw" :sh="selected.icon.sh" :sheet-width="selected.icon.sheetWidth" :sheet-height="selected.icon.sheetHeight" :scale="4" />
          <span v-else class="inspect-icon-fallback" aria-hidden="true">?</span>
        </span>
        <div class="inspect-heading">
          <h3 data-testid="inspect-title">{{ title }}</h3>
          <small>{{ selected.category }}</small>
          <div v-if="selected.hp" class="inspect-hp" role="progressbar" :aria-label="t('ui.inspectHpAria',{title})" :aria-valuenow="selected.hp.hp" :aria-valuemin="0" :aria-valuemax="selected.hp.ht" data-testid="inspect-hp">
            <i :style="{ width: `${hpRatio * 100}%` }" />
            <span>{{ selected.hp.hp }} / {{ selected.hp.ht }}<template v-if="selected.hp.shielding > 0"> (+{{ selected.hp.shielding }})</template></span>
          </div>
        </div>
      </header>

      <div v-if="selected.buffs && selected.buffs.length" class="inspect-buffs" :aria-label="t('ui.inspectBuffs')" data-testid="inspect-buffs">
        <span v-for="buff in selected.buffs" :key="buff.id" class="inspect-buff" :class="buff.tone" :title="buff.name">
          <BuffIcon :icon="buff.icon" :label="buff.text" :scale="1" />
          <span>{{ buff.name }}</span>
        </span>
      </div>

      <p class="inspect-description" data-testid="inspect-description" v-html="description"></p>

      <dl v-if="selected.stats.length" class="inspect-stats" data-testid="inspect-stats">
        <div v-for="line in selected.stats" :key="`${line.label}:${line.value}`">
          <dt>{{ line.label }}</dt>
          <dd>{{ line.value }}</dd>
        </div>
      </dl>

      <div class="inspect-actions">
        <button v-if="selected.kind === 'hero'" type="button" class="inspect-hero-detail" data-testid="inspect-open-hero" @click="emit('openHero')">{{ t('ui.inspectOpenHero') }}</button>
        <button type="button" class="inspect-close" data-testid="inspect-close" @click="close">{{ t('common.close') }}</button>
      </div>
    </template>
  </section>
</template>
