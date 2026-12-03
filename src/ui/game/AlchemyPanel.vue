<script setup lang="ts">
import { computed, ref } from 'vue'
import GameIcon from './GameIcon.vue'
import { t } from './i18n'

export interface AlchemyRecipeView {
  recipe: { id: string; output: { quantity: number }; energyCost: number }
  outputName: string
  inputNames: string
  missingInputs: readonly string[]
  available: boolean
}
export interface AlchemySeedView {
  typeId: string
  name: string
  quantity: number
}
export interface TrinketUpgradeView {
  name: string
  nextLevel: number
  cost: number
}

const emit = defineEmits<{
  energize: []
  brew: [recipeId: string]
  brewSeeds: [seedTypeIds: string[]]
}>()

const props = defineProps<{
  energy: number
  mysteryMeat: number
  pot: boolean
  canAct: boolean
  energizeTitle: string
  upgrade: TrinketUpgradeView | null
  recipes: readonly AlchemyRecipeView[]
  seeds: readonly AlchemySeedView[]
}>()
const selected = ref<string[]>([])
const seedById = computed(() => new Map(props.seeds.map(seed => [seed.typeId, seed])))
const selectedCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const typeId of selected.value) counts.set(typeId, (counts.get(typeId) ?? 0) + 1)
  return counts
})
const canBrewSeeds = computed(() => props.canAct && props.pot && selected.value.length === 3)
function addSeed(typeId: string) {
  if (selected.value.length >= 3) return
  const seed = seedById.value.get(typeId)
  if (!seed || (selectedCounts.value.get(typeId) ?? 0) >= seed.quantity) return
  selected.value = [...selected.value, typeId]
}
function removeSeed(index: number) {
  selected.value = selected.value.filter((_, at) => at !== index)
}
function brewSelected() {
  if (!canBrewSeeds.value) return
  emit('brewSeeds', [...selected.value])
  selected.value = []
}
</script>

<template>
  <section data-testid="alchemy-panel" class="alchemy-panel">
    <div class="panel-summary">
      <span><GameIcon name="coin" /> {{ t('alchemy.energy', { value: energy }) }}</span>
      <button class="alchemy-energize" data-testid="alchemy-energize-open" :disabled="!canAct || !pot" :title="energizeTitle" @click="emit('energize')">+</button>
      <span class="muted">{{ t('alchemy.mysteryMeat', { value: mysteryMeat }) }}</span>
    </div>
    <div class="inv-section alchemy-seeds" data-testid="alchemy-seeds">
      <div class="section-head"><h3>{{ t('alchemy.seedTitle') }}</h3><span class="muted">{{ t('alchemy.seedHint') }}</span></div>
      <div v-if="seeds.length" class="alchemy-seed-grid">
        <button
          v-for="seed in seeds"
          :key="seed.typeId"
          class="item-action"
          :data-testid="`alchemy-seed-${seed.typeId.replace('item:', '')}`"
          :disabled="!canAct || !pot || selected.length >= 3 || (selectedCounts.get(seed.typeId) ?? 0) >= seed.quantity"
          @click="addSeed(seed.typeId)"
        >
          {{ seed.name }} ×{{ seed.quantity }}
          <small v-if="selectedCounts.get(seed.typeId)" class="muted">{{ t('alchemy.seedChosen', { count: selectedCounts.get(seed.typeId) ?? 0 }) }}</small>
        </button>
      </div>
      <p v-else class="muted">{{ t('alchemy.seedEmpty') }}</p>
      <div v-if="selected.length" class="alchemy-picks">
        <button v-for="(typeId, index) in selected" :key="`${typeId}-${index}`" class="alchemy-pick" :data-testid="`alchemy-seed-pick-${index}`" @click="removeSeed(index)">
          {{ index + 1 }}. {{ seedById.get(typeId)?.name ?? typeId }} ×
        </button>
      </div>
      <button class="item-action" data-testid="alchemy-seed-brew" :disabled="!canBrewSeeds" @click="brewSelected">
        {{ selected.length === 3 ? t('alchemy.seedBrew') : t('alchemy.seedNeed', { count: 3 - selected.length }) }}
      </button>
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

<style scoped>
.alchemy-seed-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; }
.alchemy-seeds .item-action { text-align: left; }
.alchemy-picks { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.alchemy-pick { border: 1px solid var(--line, #5a5147); background: transparent; color: inherit; padding: 3px 7px; cursor: pointer; }
@media (max-width: 760px) { .alchemy-seed-grid { grid-template-columns: 1fr; } }
</style>
