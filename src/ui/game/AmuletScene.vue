<script setup lang="ts">
import { onMounted, ref } from 'vue'
import WindowIcon from './WindowIcon.vue'

defineProps<{ text: string | null; exitLabel: string; stayLabel: string }>()
const emit = defineEmits<{ end: []; stay: [] }>()
const root = ref<HTMLElement | null>(null)

onMounted(() => root.value?.focus())
</script>

<template>
  <section
    ref="root"
    class="game-app amulet-scene"
    data-testid="amulet-scene"
    role="dialog"
    aria-modal="true"
    :aria-label="text ? undefined : exitLabel"
    tabindex="-1"
    @keydown.esc.prevent="emit('stay')"
  >
    <div class="amulet-card">
      <div class="amulet-glow" aria-hidden="true">
        <WindowIcon :icon="{ kind: 'item', typeId: 'item:amulet', identified: true }" :scale="4" />
      </div>
      <p v-if="text" class="amulet-text" data-testid="amulet-scene-text">{{ text }}</p>
      <div class="amulet-actions">
        <button type="button" class="primary" data-testid="amulet-end" @click="emit('end')">{{ exitLabel }}</button>
        <button type="button" data-testid="amulet-stay" @click="emit('stay')">{{ stayLabel }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.game-app.amulet-scene {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 20px;
  background: radial-gradient(circle at 50% 42%, rgba(26, 22, 12, .58), rgba(3, 5, 10, .9) 72%);
  animation: amulet-in .4s steps(5, end) both;
}
.amulet-card {
  display: grid;
  justify-items: center;
  gap: 18px;
  width: min(420px, 100%);
  padding: 24px 18px 18px;
  text-align: center;
}
.amulet-glow {
  position: relative;
  display: grid;
  place-items: center;
  padding: 14px;
  filter: drop-shadow(0 0 14px #ffd27a) drop-shadow(0 0 34px #ffab2e);
  animation: amulet-pulse 2.6s ease-in-out infinite;
}
.amulet-glow::before {
  content: '';
  position: absolute;
  inset: -8px;
  border: 1px solid #ffd27a66;
  transform: rotate(45deg);
  box-shadow: 0 0 18px #ffcf5a55 inset;
}
.amulet-text {
  margin: 0;
  color: #f1e8cd;
  font-size: 14px;
  line-height: 1.85;
  white-space: pre-line;
  text-align: center;
  text-shadow: 1px 1px 0 #000a;
}
.amulet-actions { display: grid; gap: 8px; width: min(260px, 100%); }
.amulet-actions button { min-height: 40px; }
@keyframes amulet-in { from { opacity: 0 } to { opacity: 1 } }
@keyframes amulet-pulse { 0%, 100% { filter: drop-shadow(0 0 12px #ffd27a) drop-shadow(0 0 30px #ffab2e) } 50% { filter: drop-shadow(0 0 20px #ffe6a8) drop-shadow(0 0 44px #ffb63d) } }
@media (prefers-reduced-motion: reduce) {
  .game-app.amulet-scene, .amulet-glow { animation: none; }
}
</style>
