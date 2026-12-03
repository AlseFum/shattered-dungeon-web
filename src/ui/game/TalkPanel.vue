<script setup lang="ts">
import type { WindowIconSpec } from './window-icons'
import TitledMessageWindow from './TitledMessageWindow.vue'

defineProps<{
  title: string
  icon: WindowIconSpec | null
  body: string
}>()
</script>

<template>
  <section data-testid="talk-panel" class="talk-panel">
    <TitledMessageWindow :title="title" :icon="icon" :body="body" />
  </section>
</template>
