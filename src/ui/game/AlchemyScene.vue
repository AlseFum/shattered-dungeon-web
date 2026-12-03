<script setup lang="ts">
/*
 * AlchemyScene — full-screen alchemy workbench. Upstream `AlchemyScene`
 * opens next to the pot and returns to the game (or to the in-game journal
 * when it was entered from the alchemy guide tab).
 */
import { onMounted, ref } from 'vue'
import AlchemyPanel, { type AlchemyRecipeView, type AlchemySeedView, type TrinketUpgradeView } from './AlchemyPanel.vue'
import { t } from './i18n'

const props = defineProps<{
  energy: number
  mysteryMeat: number
  pot: boolean
  canAct: boolean
  energizeTitle: string
  upgrade: TrinketUpgradeView | null
  recipes: readonly AlchemyRecipeView[]
  seeds: readonly AlchemySeedView[]
  origin: 'game' | 'journal'
}>()
const emit = defineEmits<{
  close: []
  energize: []
  brew: [recipeId: string]
  brewSeeds: [seedTypeIds: string[]]
}>()

const backButton = ref<HTMLButtonElement | null>(null)
onMounted(() => backButton.value?.focus())
</script>

<template>
  <section
    comp-name="AlchemyScene"
    class="alchemy-scene"
    data-testid="alchemy-scene"
    :data-origin="origin"
    aria-labelledby="alchemy-scene-title"
    @keydown.esc.stop.prevent="emit('close')"
  >
    <div class="alchemy-scene-backdrop" aria-hidden="true"></div>
    <header class="alchemy-scene-header">
      <p class="alchemy-scene-kicker">{{ t('alchemy.laboratory') }}</p>
      <h1 id="alchemy-scene-title" data-testid="alchemy-scene-title">{{ t('panel.alchemy') }}</h1>
      <button ref="backButton" type="button" class="alchemy-scene-back" data-testid="alchemy-back" @click="emit('close')">
        <span aria-hidden="true">←</span> {{ origin === 'journal' ? t('common.back') : t('common.close') }}
      </button>
    </header>
    <div class="alchemy-scene-frame" data-testid="alchemy-scene-frame">
      <div class="alchemy-scene-body" data-testid="alchemy-scene-body">
        <AlchemyPanel
          :energy="props.energy"
          :mystery-meat="props.mysteryMeat"
          :pot="props.pot"
          :can-act="props.canAct"
          :energize-title="props.energizeTitle"
          :upgrade="props.upgrade"
          :recipes="props.recipes"
          :seeds="props.seeds"
          @energize="emit('energize')"
          @brew="emit('brew', $event)"
          @brew-seeds="emit('brewSeeds', $event)"
        />
      </div>
    </div>
    <p class="alchemy-scene-hint" data-testid="alchemy-scene-hint">{{ t('alchemy.sceneHint') }}</p>
  </section>
</template>