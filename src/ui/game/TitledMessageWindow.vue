<script setup lang="ts">
/*
 * WndTitledMessage / WndQuest / WndMessage content.
 *
 * Upstream renders an optional IconTitle then a RenderedTextBlock. This
 * component keeps the same hierarchy: optional icon+title row, body paragraphs,
 * optional action row. It is read-only and never dispatches a command.
 */
import { computed } from 'vue'
import WindowIcon from './WindowIcon.vue'
import { emphasisHtml } from './hero-select-content'
import type { WindowIconSpec } from './window-icons'

const props = withDefaults(defineProps<{
  title?: string
  icon?: WindowIconSpec | null
  body?: string
  paragraphs?: readonly string[]
  /** WndMessage has no icon title; WndTitledMessage/WndQuest do. */
  plain?: boolean
}>(), { title: '', icon: null, body: '', paragraphs: undefined, plain: false })

const paragraphs = computed(() => {
  const explicit = props.paragraphs
  if (explicit && explicit.length > 0) return explicit
  return props.body.split(/\n{2,}/).filter(Boolean)
})
const heading = computed(() => props.title.trim())
</script>

<template>
  <section comp-name="TitledMessageWindow" class="titled-message" :class="{ 'titled-message-plain': plain || !heading }" data-testid="titled-message-window">
    <header v-if="!plain && heading" class="titled-message-head" data-testid="titled-message-head">
      <WindowIcon v-if="icon" :icon="icon" :scale="2" />
      <h3 data-testid="titled-message-title">{{ heading }}</h3>
    </header>
    <div class="titled-message-body" data-testid="titled-message-body">
      <p v-for="(paragraph, index) in paragraphs" :key="index" v-html="emphasisHtml(paragraph)"></p>
    </div>
    <div v-if="$slots.footer" class="titled-message-actions">
      <slot name="footer" />
    </div>
  </section>
</template>
