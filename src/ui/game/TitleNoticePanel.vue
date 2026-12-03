<script setup lang="ts">
import type { TitleNotice } from './title-content'
import { t } from './i18n'

defineProps<{ notice: TitleNotice }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <section data-testid="title-notice-panel" class="title-notice-panel">
    <p v-for="(paragraph, index) in notice.body" :key="index" class="section-lead">{{ paragraph }}</p>
    <div v-if="notice.links.length" class="title-notice-links">
      <a v-for="link in notice.links" :key="link.href" :href="link.href" target="_blank" rel="noopener noreferrer">{{ link.label }}</a>
    </div>
    <p v-if="notice.note" class="muted">{{ notice.note }}</p>
    <button data-testid="title-notice-close" @click="emit('close')">{{ t('common.close') }}</button>
  </section>
</template>
