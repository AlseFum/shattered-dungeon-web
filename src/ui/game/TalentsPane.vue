<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { HeroClass, SubclassId } from '../../game/contracts'
import { TALENT_DEFINITIONS } from '../../game/talent-data'
import { availableTalentPoints, canUpgradeTalent, pointsInTalent, talentImplemented, tierTalents, TALENT_TIER_THRESHOLDS, type TalentId, type TalentPoints, type TalentTier } from '../../game/talents'
import TalentIcon from './TalentIcon.vue'
import { emphasisHtml } from './hero-select-content'
import { t } from './i18n'

const props = defineProps<{
  heroClass: HeroClass
  subclass?: SubclassId
  level: number
  armorAbility?: string
  talents?: TalentPoints
  /** Tier numbers boosted by PotionOfDivineInspiration (2 bonus points each). */
  boostedTiers?: readonly number[]
  disabled?: boolean
}>()
const emit = defineEmits<{ upgrade: [talentId: TalentId] }>()

const points = computed(() => availableTalentPoints(props.level, props.heroClass, props.subclass, props.armorAbility, props.talents, props.boostedTiers))
const maxTier = computed<TalentTier>(() => {
  if (props.level >= 21 && props.armorAbility) return 4
  if (props.level >= 13 && props.subclass) return 3
  if (props.level >= 7) return 2
  return 1
})
const tiers = computed(() => ([1, 2, 3, 4] as const).filter(tier => tier <= maxTier.value).map(tier => {
  const talents = tierTalents(props.heroClass, props.subclass, tier, props.armorAbility)
  const available = points.value[tier]
  const spent = talents.reduce((sum, id) => sum + pointsInTalent(props.talents, id), 0)
  const regular = TALENT_TIER_THRESHOLDS[tier + 1]! - TALENT_TIER_THRESHOLDS[tier]!
  const total = Math.max(regular, available + spent)
  return {
    tier,
    talents,
    available,
    stars: Array.from({ length: total }, (_, index) => index < available ? 'open' : index < available + spent ? 'used' : 'empty'),
  }
}))
const selectedId = ref<TalentId | null>(null)
const closeButton = ref<HTMLButtonElement>()
const selected = computed(() => selectedId.value ? TALENT_DEFINITIONS[selectedId.value] : null)
const selectedPoints = computed(() => selectedId.value ? pointsInTalent(props.talents, selectedId.value) : 0)
const selectedCanUpgrade = computed(() => selectedId.value ? !props.disabled && canUpgradeTalent(props.level, props.heroClass, props.subclass, props.armorAbility, props.talents, selectedId.value, props.boostedTiers) : false)
const selectedReason = computed(() => {
  if (!selectedId.value || selectedCanUpgrade.value) return ''
  if (!talentImplemented(selectedId.value)) return t('ui.talentNotImplemented')
  if (selectedPoints.value >= selected.value!.maxPoints) return t('ui.talentMaxed')
  return t('ui.talentNoPoints')
})
const unlockHint = computed(() => {
  if (maxTier.value === 1) return t('ui.talentTier2')
  if (maxTier.value === 2) return t('ui.talentTier3')
  if (maxTier.value === 3) return t('ui.talentTier4')
  return ''
})
function def(id: TalentId) { return TALENT_DEFINITIONS[id] }
function iconFor(id: TalentId) {
  if (id !== 'heroic-energy') return def(id).icon
  const icons: Record<HeroClass, number> = { warrior: 26, mage: 58, rogue: 90, huntress: 122, duelist: 154, cleric: 186 }
  return icons[props.heroClass]
}
function spent(id: TalentId) { return pointsInTalent(props.talents, id) }
function select(id: TalentId) {
  selectedId.value = id
  void nextTick(() => closeButton.value?.focus())
}
function close() { selectedId.value = null }
function upgradeSelected() {
  if (!selectedId.value || !selectedCanUpgrade.value) return
  emit('upgrade', selectedId.value)
  // WndInfoTalent hides the window before `buttonCallback.call()`.
  close()
}
</script>

<template>
  <section comp-name="TalentsPane" class="talents-pane" data-testid="talents-pane">
    <div class="section-head"><h3>{{ t('ui.talents') }}</h3><span class="muted">{{ t('ui.talentPoints',{points:tiers.reduce((sum, entry) => sum + entry.available, 0)}) }}</span></div>
    <div v-for="entry in tiers" :key="entry.tier" class="talent-tier" :data-testid="`talent-tier-${entry.tier}`">
      <div class="talent-tier-head">
        <span class="talent-tier-star" aria-hidden="true" />
        <strong>{{ t('ui.talentTier',{tier:entry.tier}) }}</strong>
        <span class="talent-stars" aria-hidden="true">
          <i v-for="(state, index) in entry.stars" :key="index" :class="`talent-star talent-star-${state}`" />
        </span>
      </div>
      <div v-if="entry.talents.length" class="talent-buttons">
        <button v-for="id in entry.talents" :key="id" type="button" class="talent-slot" :class="{ 'talent-slot-locked': !talentImplemented(id) }" :data-testid="`talent-${id}`" :title="def(id).title" :aria-label="def(id).title" @click="select(id)">
          <TalentIcon class="talent-slot-icon" :icon="iconFor(id)" />
          <i class="talent-slot-fill" :style="{ width: `${(spent(id) / def(id).maxPoints) * 24}px` }" />
          <i class="talent-slot-bg" :style="{ backgroundPosition: `${-32 * (def(id).maxPoints - 1)}px 0` }" />
        </button>
      </div>
      <p v-else class="talent-tier-empty">{{ t('ui.talentUnlock') }}</p>
    </div>
    <p v-if="unlockHint" class="talent-blocker">{{ unlockHint }}</p>

    <div v-if="selected" class="talent-info-backdrop" @click.self="close">
      <div class="talent-info" role="dialog" aria-modal="true" :aria-label="t('ui.talentDetailAria',{title:selected.title})" :data-testid="`talent-info-${selected.id}`" @keydown.esc.prevent="close">
        <div class="talent-info-head">
          <TalentIcon :icon="iconFor(selected.id)" :scale="2" />
          <strong data-testid="talent-info-title">{{ selected.title }}<span v-if="selectedPoints"> +{{ selectedPoints }}</span></strong>
          <span class="talent-info-max muted">{{ t('ui.talentMax',{points:selected.maxPoints}) }}</span>
          <button ref="closeButton" type="button" class="talent-info-close" data-testid="talent-info-close" :aria-label="t('ui.closeTalent')" @click="close">×</button>
        </div>
        <p class="talent-info-desc" data-testid="talent-info-desc" v-html="emphasisHtml(selected.description)"></p>
        <button v-if="selectedCanUpgrade" type="button" class="talent-info-upgrade" data-testid="talent-info-upgrade" @click="upgradeSelected">{{ t('ui.upgrade') }}</button>
        <p v-else class="talent-info-reason">{{ selectedReason }}</p>
      </div>
    </div>
  </section>
</template>
