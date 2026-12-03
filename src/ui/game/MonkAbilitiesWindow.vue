<script setup lang="ts">
/*
 * WndMonkAbilities: the Monk's inner-energy action window. Upstream shows the
 * title `选择一门武功` and one full-width RedButton per `MonkAbility`, disabled
 * unless `usable()`. Clicking a row hides the window and either starts targeting
 * (dash) or performs the ability at once; the result text carries `_emphasis_`
 * markup straight from the ability's `desc()` / `empower_desc()`.
 */
import { emphasisHtml } from './hero-select-content'
import type { MonkAbilityId, MonkAbilityRow } from './monk-abilities'
import { t } from './i18n'

defineProps<{ abilities: readonly MonkAbilityRow[] }>()
const emit = defineEmits<{ (event: 'select', id: MonkAbilityId): void }>()
</script>

<template>
  <section comp-name="MonkAbilitiesWindow" class="monk-abilities" data-testid="monk-abilities">
    <button
      v-for="ability in abilities"
      :key="ability.id"
      type="button"
      class="monk-ability"
      :data-testid="`monk-ability-${ability.id}`"
      :disabled="!ability.enabled"
      @click="emit('select', ability.id)"
    >
      <strong class="monk-ability-name">{{ t('ui.monkAbility',{name:ability.name,cost:ability.cost}) }}</strong>
      <span class="monk-ability-desc" v-html="emphasisHtml(ability.description)"></span>
    </button>
  </section>
</template>
