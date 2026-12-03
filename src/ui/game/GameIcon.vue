<script setup lang="ts">
/*
 * Shared line icons for the Web HUD. Inline SVG keeps glyph rendering
 * independent of installed symbol/CJK fonts; presentation only.
 */
defineProps<{ name: 'bag' | 'wait' | 'pickup' | 'down' | 'up' | 'inspect' | 'coin' | 'shield' | 'gear' | 'sword' }>()
</script>

<template>
  <svg comp-name="GameIcon" class="game-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <template v-if="name === 'bag'">
      <path d="M5 8h14l-1.2 11.2a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3Z" />
      <path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8M9 12.5h6" />
    </template>
    <template v-else-if="name === 'wait'">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </template>
    <template v-else-if="name === 'pickup'">
      <path d="M12 4v9m0 0 3.2-3.2M12 13 8.8 9.8" />
      <path d="M4.5 14.5v3A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-3" />
    </template>
    <template v-else-if="name === 'down'">
      <path d="M12 4v15m0 0 5-5m-5 5-5-5" />
    </template>
    <template v-else-if="name === 'up'">
      <path d="M12 20V5m0 0 5 5m-5-5-5 5" />
    </template>
    <template v-else-if="name === 'inspect'">
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 4.5 4.5M8.5 10.5h4M10.5 8.5v4" />
    </template>
    <template v-else-if="name === 'coin'">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5v9M9.5 9.5h3.7a1.8 1.8 0 0 1 0 3.6H9.5" />
    </template>
    <template v-else-if="name === 'shield'">
      <path d="M12 3 5.5 5.8v5.4c0 4.3 2.6 7.6 6.5 9.3 3.9-1.7 6.5-5 6.5-9.3V5.8Z" />
    </template>
    <template v-else-if="name === 'gear'">
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2.2" />
      <circle cx="9" cy="17" r="2.2" />
    </template>
    <template v-else-if="name === 'sword'">
      <path d="m14.5 4.5 5 5-8 8-5 1 1-5Z" />
      <path d="m6.5 15.5 2 2M5 19l1.5-1.5" />
    </template>
  </svg>
</template>

<style scoped>
.game-icon { width: 1.15em; height: 1.15em; display: inline-block; vertical-align: -0.18em; flex: none; }
</style>
