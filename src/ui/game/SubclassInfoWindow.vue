<script setup lang="ts">
/*
 * WndInfoSubclass: HeroIcon + subclass title/description, then the tier-3
 * subclass talents in TalentButton.Mode.INFO (no upgrade button). Clicking a
 * talent toggles its WndInfoTalent-style description inline.
 */
import { computed, ref, watch } from 'vue'
import WindowIcon from './WindowIcon.vue'
import TalentIcon from './TalentIcon.vue'
import { emphasisHtml } from './hero-select-content'
import { subclassDefinition } from './subclass-content'
import { TALENT_DEFINITIONS, type TalentId } from '../../game/talent-data'
import { pointsInTalent, type TalentPoints } from '../../game/talents'
import type { SubclassId } from '../../game/contracts'
import { t } from './i18n'

const props = defineProps<{ subclass: SubclassId; talents?: TalentPoints }>()
const definition = computed(() => subclassDefinition(props.subclass))
const selected = ref<TalentId | null>(null)
watch(() => props.subclass, () => { selected.value = null })
const selectedTalent = computed(() => selected.value ? TALENT_DEFINITIONS[selected.value] : null)
function toggle(id: TalentId): void {
  selected.value = selected.value === id ? null : id
}
function back(): boolean {
  if (!selected.value) return false
  selected.value = null
  return true
}
defineExpose({ back })

function points(id: TalentId): number {
  return pointsInTalent(props.talents, id)
}
</script>

<template>
  <section v-if="definition" comp-name="SubclassInfoWindow" class="subclass-info" data-testid="subclass-info" :data-subclass="definition.id">
    <header class="subclass-head">
      <WindowIcon :icon="{ kind: 'subclass', subclass: definition.id }" :scale="4" />
      <div class="subclass-heading">
        <h3 data-testid="subclass-title">{{ definition.title }}</h3>
        <small>{{ t('ui.subclassDetail') }}</small>
      </div>
    </header>
    <p class="subclass-description" data-testid="subclass-description" v-html="emphasisHtml(definition.description)"></p>

    <div class="subclass-talents" data-testid="subclass-talents">
      <div class="section-head"><h3>{{ t('ui.subclassTalents') }}</h3><span class="muted">{{ t('ui.subclassTier3') }}</span></div>
      <div class="subclass-talent-grid">
        <button
          v-for="id in definition.talents"
          :key="id"
          type="button"
          class="subclass-talent"
          :class="{ active: selected === id }"
          :data-testid="`subclass-talent-${id}`"
          :aria-expanded="selected === id"
          :title="TALENT_DEFINITIONS[id].title"
          @click="toggle(id)"
        >
          <TalentIcon :icon="TALENT_DEFINITIONS[id].icon" :scale="1" />
          <span>{{ TALENT_DEFINITIONS[id].title }}</span>
          <small v-if="points(id) > 0">+{{ points(id) }}</small>
        </button>
      </div>
      <div v-if="selectedTalent" class="subclass-talent-info" role="region" :aria-label="t('ui.subclassTalentAria',{title:selectedTalent.title})" data-testid="subclass-talent-info">
        <div class="subclass-talent-info-head">
          <TalentIcon :icon="selectedTalent.icon" :scale="2" />
          <strong>{{ selectedTalent.title }}<template v-if="points(selectedTalent.id) > 0"> +{{ points(selectedTalent.id) }}</template></strong>
          <span class="muted">{{ t('ui.talentMax',{points:selectedTalent.maxPoints}) }}</span>
        </div>
        <p v-html="emphasisHtml(selectedTalent.description)"></p>
      </div>
    </div>
  </section>
</template>
