<script setup lang="ts">
import GameIcon from './GameIcon.vue'
import { t } from './i18n'

export interface AlchemyRecipeView {
  recipe: { id: string; output: { quantity: number }; energyCost: number }
  outputName: string
  inputNames: string
  missingInputs: readonly string[]
  available: boolean
}
export interface TrinketUpgradeView {
  name: string
  nextLevel: number
  cost: number
}

defineProps<{
  energy: number
  mysteryMeat: number
  pot: boolean
  canAct: boolean
  energizeTitle: string
  upgrade: TrinketUpgradeView | null
  recipes: readonly AlchemyRecipeView[]
}>()
const emit = defineEmits<{
  energize: []
  brew: [recipeId: string]
}>()
</script>

<template>
  <section data-testid="alchemy-panel" class="alchemy-panel">
    <div class="panel-summary">
      <span><GameIcon name="coin" /> {{ t('alchemy.energy', { value: energy }) }}</span>
      <button class="alchemy-energize" data-testid="alchemy-energize-open" :disabled="!canAct || !pot" :title="energizeTitle" @click="emit('energize')">+</button>
      <span class="muted">{{ t('alchemy.mysteryMeat', { value: mysteryMeat }) }}</span>
    </div>
    <div class="inv-section">
      <div class="section-head"><h3>{{ t('alchemy.brewable') }}</h3><span class="muted">{{ t('alchemy.laboratory') }}</span></div>
      <button v-if="upgrade" class="item-action" data-testid="alchemy-trinket-upgrade" :disabled="!canAct || !pot || energy < upgrade.cost" @click="emit('brew', 'trinket-upgrade')">
        {{ t('alchemy.upgradeTrinket', { name: upgrade.name, level: upgrade.nextLevel, cost: upgrade.cost }) }}
      </button>
      <button v-for="view in recipes" :key="view.recipe.id" class="item-action" :data-testid="`alchemy-recipe-${view.recipe.id}`" :disabled="!view.available" @click="emit('brew', view.recipe.id)">
        {{ t('alchemy.recipeLine', { name: view.outputName, quantity: view.recipe.output.quantity, inputs: view.inputNames, cost: view.recipe.energyCost }) }}
        <small v-if="view.missingInputs.length" class="muted">{{ t('alchemy.missing', { inputs: view.missingInputs.join(t('common.enumSeparator')) }) }}</small>
      </button>
      <p v-if="energy < 1" class="muted">{{ t('alchemy.needEnergy') }}</p>
      <p v-else-if="mysteryMeat < 1" class="muted">{{ t('alchemy.needMeat') }}</p>
    </div>
    <p class="muted">{{ t('alchemy.note') }}</p>
  </section>
</template>
