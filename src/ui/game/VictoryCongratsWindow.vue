<script setup lang="ts">
/*
 * WndVictoryCongrats. Shown once after the first victory badge, on the title
 * screen / rankings / hero select (upstream TitleScene, RankingsScene,
 * HeroSelectScene). Text is the pinned windows_zh.properties bundle.
 *
 * The Web has no SupporterScene, so "赞助" opens the existing support notice.
 * No gameplay command is dispatched.
 */
import { onMounted, ref } from 'vue'
import WindowIcon from './WindowIcon.vue'
import { emphasisHtml } from './hero-select-content'
import { t } from './i18n'
import { interfaceIcon } from './window-icons'

const emit = defineEmits<{ support: []; close: [] }>()
const closeButton = ref<HTMLButtonElement>()
const amulet = { kind: 'item' as const, typeId: 'item:amulet', identified: true }
const seed = { kind: 'item' as const, typeId: 'item:seed-sungrass', identified: true }
const challenge = interfaceIcon('challenge')
const calendar = interfaceIcon('calendar')
onMounted(() => requestAnimationFrame(() => closeButton.value?.focus()))
</script>

<template>
  <section comp-name="VictoryCongratsWindow" class="victory-congrats" data-testid="victory-congrats">
    <header class="victory-head">
      <WindowIcon :icon="amulet" :scale="4" />
      <h3>{{ t('victory.title') }}</h3>
    </header>
    <p class="victory-lead" v-html="emphasisHtml(t('victory.lead'))"></p>
    <ul class="victory-list">
      <li><WindowIcon :icon="challenge" :scale="1.5" /><p v-html="emphasisHtml(t('victory.challenges'))"></p></li>
      <li><WindowIcon :icon="seed" :scale="1.5" /><p v-html="emphasisHtml(t('victory.seed'))"></p></li>
      <li><WindowIcon :icon="calendar" :scale="1.5" /><p v-html="emphasisHtml(t('victory.daily'))"></p></li>
    </ul>
    <p class="victory-thanks" v-html="emphasisHtml(t('victory.thanks'))"></p>
    <p class="victory-support" v-html="emphasisHtml(t('victory.support'))"></p>
    <div class="button-row victory-actions">
      <button type="button" class="primary" data-testid="victory-support" @click="emit('support')">{{ t('victory.supportButton') }}</button>
      <button ref="closeButton" type="button" data-testid="victory-close" @click="emit('close')">{{ t('victory.close') }}</button>
    </div>
  </section>
</template>
