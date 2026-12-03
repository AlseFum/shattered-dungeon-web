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
      <h3>获胜！</h3>
    </header>
    <p class="victory-lead" v-html="emphasisHtml('恭喜您征服了这座地牢！新的游戏选项已经解锁，你可以在选择英雄时查看并设置：')"></p>
    <ul class="victory-list">
      <li><WindowIcon :icon="challenge" :scale="1.5" /><p v-html="emphasisHtml('您现在可以开启_挑战_功能了！挑战是一类通过各种方式为游戏增添难度的设置选项。')"></p></li>
      <li><WindowIcon :icon="seed" :scale="1.5" /><p v-html="emphasisHtml('您现在可以使用_自定义种子_进行游戏了！在版本不变的情况下，使用同一个种子将总是生成相同的地牢。')"></p></li>
      <li><WindowIcon :icon="calendar" :scale="1.5" /><p v-html="emphasisHtml('您现在可以参与_每日挑战_了！每天都有一场新游戏，对每个人都是一样的！')"></p></li>
    </ul>
    <p class="victory-thanks" v-html="emphasisHtml('万分感谢您能游玩破碎的像素地牢！')"></p>
    <p class="victory-support" v-html="emphasisHtml('_请考虑赞助这款游戏_，如果您还没有的话。忠实玩家的支持能让开发者不断对游戏进行打磨！')"></p>
    <div class="button-row victory-actions">
      <button type="button" class="primary" data-testid="victory-support" @click="emit('support')">赞助</button>
      <button ref="closeButton" type="button" data-testid="victory-close" @click="emit('close')">关闭</button>
    </div>
  </section>
</template>
