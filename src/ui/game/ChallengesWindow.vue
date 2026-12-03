<script setup lang="ts">
/*
 * WndChallenges (read-only form) — upstream layout is a vertical stack of nine
 * CheckBox rows (Challenges.NAME_IDS order) with a 16px info button on the
 * right. In-game `WndGame` opens it with `editable = false`, so the rows are
 * static and every info button opens the challenge description.
 */
import { computed, ref } from 'vue'
import TitledMessageWindow from './TitledMessageWindow.vue'
import { CHALLENGE_DEFINITIONS } from '../../game/challenges'
import { CHALLENGE_SELECT_NAMES } from './hero-select-content'
import { hasMessage, messageText } from './messages'
import { t } from './i18n'

const props = defineProps<{ mask: number; editable?: boolean }>()
const emit = defineEmits<{ toggle: [nameId: string, checked: boolean] }>()

const detail = ref<string | null>(null)
const heading = computed(() => hasMessage('windows.wndchallenges.title') ? messageText('windows.wndchallenges.title') : t('ui.challengeFallback'))
const rows = computed(() => CHALLENGE_DEFINITIONS.map(definition => ({
  nameId: definition.nameId,
  checked: (props.mask & definition.bit) !== 0,
  name: hasMessage(definition.nameKey) ? messageText(definition.nameKey) : CHALLENGE_SELECT_NAMES[definition.nameId],
  descKey: definition.descKey,
})))
const detailRow = computed(() => rows.value.find(row => row.nameId === detail.value) ?? null)

/** Back from the description to the challenge list, mirroring WndMessage → WndChallenges. */
function back(): boolean {
  if (!detail.value) return false
  detail.value = null
  return true
}
defineExpose({ back })
const detailBody = computed(() => detailRow.value && hasMessage(detailRow.value.descKey) ? messageText(detailRow.value.descKey) : '')

function toggle(nameId: string, checked: boolean): void {
  if (props.editable) emit('toggle', nameId, checked)
}
</script>

<template>
  <section comp-name="ChallengesWindow" class="challenges-window" data-testid="challenges-window">
    <h2 class="challenges-title" data-testid="challenges-title">{{ heading }}</h2>
    <template v-if="detailRow">
      <TitledMessageWindow plain :body="detailBody" />
      <div class="challenge-detail-actions">
        <button type="button" data-testid="challenge-detail-back" @click="detail = null">{{ t('common.back') }}</button>
      </div>
    </template>
    <template v-else>
      <div class="challenge-list">
        <div v-for="row in rows" :key="row.nameId" class="challenge-line">
          <button
            type="button"
            class="challenge-row"
            :class="{ checked: row.checked, readonly: !editable }"
            :data-testid="`challenge-row-${row.nameId}`"
            :aria-pressed="row.checked"
            :disabled="!editable"
            @click="toggle(row.nameId, !row.checked)"
          >
            <span class="challenge-name">{{ row.name }}</span>
            <span class="pixel-ui-icon challenge-check" :class="row.checked ? 'pixel-checked' : 'pixel-unchecked'" aria-hidden="true"></span>
          </button>
          <button
            type="button"
            class="challenge-info"
            :data-testid="`challenge-info-${row.nameId}`"
            :aria-label="t('ui.challengeInfoAria',{name:row.name})"
            @click="detail = row.nameId"
          ><span class="pixel-ui-icon pixel-info" aria-hidden="true"></span></button>
        </div>
      </div>
    </template>
  </section>
</template>
