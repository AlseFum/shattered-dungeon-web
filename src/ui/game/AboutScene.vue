<script setup lang="ts">
/*
 * Presentation-only port of `scenes/AboutScene` (SPD 57a4e06a).
 *
 * Upstream hard-codes every credits string in Java rather than reading a message
 * bundle, so this scene keeps the same English credits. The icon frames come
 * from `interfaces/icons.png` (Icons.java), and the two-column landscape /
 * single-column portrait split mirrors CreditsBlock layout.
 */
import { onMounted, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'

defineProps<{ motion: boolean }>()
const emit = defineEmits<{ back: [] }>()
const root = ref<HTMLElement | null>(null)
onMounted(() => root.value?.focus())

interface Credit {
  id: string
  large?: boolean
  color: string
  title: string | null
  icon: { x: number; y: number; w: number; h: number } | null
  body: string
  linkText?: string
  linkUrl?: string
  wide?: boolean
  ruleBefore?: boolean
}

const ICONS = {
  shpx: { x: 119, y: 0, w: 16, h: 16 },
  aleks: { x: 16, y: 96, w: 16, h: 13 },
  lumine: { x: 64, y: 96, w: 32, h: 32 },
  pumpkin: { x: 17, y: 112, w: 14, h: 15 },
  celesti: { x: 32, y: 96, w: 32, h: 32 },
  alastair: { x: 192, y: 96, w: 32, h: 32 },
  wata: { x: 0, y: 112, w: 17, h: 12 },
  cube: { x: 160, y: 96, w: 27, h: 30 },
  gdx: { x: 0, y: 96, w: 16, h: 13 },
  arcnor: { x: 96, y: 96, w: 32, h: 32 },
  purigro: { x: 128, y: 96, w: 32, h: 32 },
}

const SHPX = '#33bb33'
const WATA = '#55aaff'
const GDX = '#e44d3c'
const TITLE = '#ffff44'

const credits: Credit[] = [
  {
    id: 'shpx', large: true, color: SHPX, title: 'Shattered Pixel Dungeon', icon: ICONS.shpx,
    body: 'Developed by: _Evan Debenham_\nBased on Pixel Dungeon\'s open source',
    linkText: 'ShatteredPixel.com', linkUrl: 'https://ShatteredPixel.com',
  },
  {
    id: 'aleks', color: SHPX, title: 'Splash & Dungeon Art:', icon: ICONS.aleks,
    body: 'Aleksandar Komitov', linkText: 'alekskomitov.com', linkUrl: 'https://www.alekskomitov.com/',
  },
  {
    id: 'lumine', color: SHPX, title: 'Composer:', icon: ICONS.lumine,
    body: 'Lumine Haaristo', linkText: 'youtube.com/@Lumine...', linkUrl: 'https://www.youtube.com/@LumineThomasHaaristo',
  },
  {
    id: 'pumpkin', color: SHPX, title: 'Item Pixel Art:', icon: ICONS.pumpkin,
    body: 'PumpkinVolt',
  },
  {
    id: 'celesti', color: SHPX, title: 'Sound Effects:', icon: ICONS.celesti,
    body: 'Celesti', linkText: 'celesti-whispers.itch.io', linkUrl: 'https://celesti-whispers.itch.io/',
  },
  {
    id: 'alastair', color: SHPX, title: 'Additional Pixel Art:', icon: ICONS.alastair,
    body: 'Alastair Braun',
  },
  {
    id: 'wata', large: true, color: WATA, title: 'Pixel Dungeon', icon: ICONS.wata,
    body: 'Developed by: _Watabou_\nInspired by Brian Walker\'s Brogue',
    linkText: 'watabou.itch.io', linkUrl: 'https://watabou.itch.io/',
    ruleBefore: true,
  },
  {
    id: 'cube', color: WATA, title: 'Music:', icon: ICONS.cube,
    body: 'Cube Code',
  },
  {
    id: 'gdx', large: true, color: GDX, title: 'libGDX', icon: ICONS.gdx,
    body: 'ShatteredPD is powered by _libGDX_!',
    linkText: 'libgdx.com', linkUrl: 'https://libgdx.com/',
    ruleBefore: true,
  },
  {
    id: 'arcnor', color: GDX, title: 'Pixel Dungeon GDX:', icon: ICONS.arcnor,
    body: 'Edu García', linkText: 'gamedev.place/@arcnor', linkUrl: 'https://mastodon.gamedev.place/@arcnor',
  },
  {
    id: 'purigro', color: GDX, title: 'Shattered GDX Help:', icon: ICONS.purigro,
    body: 'Kevin MacMartin', linkText: 'github.com/prurigro', linkUrl: 'https://github.com/prurigro/',
  },
  {
    id: 'transifex', wide: true, color: TITLE, title: null, icon: null,
    body: 'ShatteredPD is community-translated via _Transifex_! Thank you so much to all of Shattered\'s volunteer translators!',
    linkText: 'transifex.com/shattered-pixel/...', linkUrl: 'https://explore.transifex.com/shattered-pixel/shattered-pixel-dungeon/',
    ruleBefore: true,
  },
  {
    id: 'freesound', wide: true, color: TITLE, title: null, icon: null,
    body:
      'Shattered Pixel Dungeon uses the following sound samples from _freesound.org_:\n\n' +
      'Creative Commons Attribution License:\n' +
      '_SFX ATTACK SWORD 001.wav_ by _JoelAudio_\n' +
      '_Pack: Slingshots and Longbows_ by _saturdaysoundguy_\n' +
      '_Cracking/Crunching, A.wav_ by _InspectorJ_\n' +
      '_Extracting a sword.mp3_ by _Taira Komori_\n' +
      '_Pack: Uni Sound Library_ by _timmy h123_\n\n' +
      'Creative Commons Zero License:\n' +
      '_Pack: Movie Foley: Swords_ by _Black Snow_\n' +
      '_machine gun shot 2.flac_ by _qubodup_\n' +
      '_m240h machine gun burst 4.flac_ by _qubodup_\n' +
      '_Pack: Onomatopoeia_ by _Adam N_\n' +
      '_Pack: Watermelon_ by _lolamadeus_\n' +
      '_metal chain_ by _Mediapaja2009_\n' +
      '_Pack: Sword Clashes Pack_ by _JohnBuhr_\n' +
      '_Pack: Metal Clangs and Pings_ by _wilhellboy_\n' +
      '_Pack: Stabbing Stomachs & Crushing Skulls_ by _TheFilmLook_\n' +
      '_Sheep bleating_ by _zachrau_\n' +
      '_Lemon,Juicy,Squeeze,Fruit.wav_ by _Filipe Chagas_\n' +
      '_Lemon,Squeeze,Squishy,Fruit.wav_ by _Filipe Chagas_',
    linkText: 'freesound.org', linkUrl: 'https://www.freesound.org',
    ruleBefore: true,
  },
]

function iconStyle(icon: Credit['icon']) {
  if (!icon) return undefined
  const scale = 3
  // Large avatars are 32px source art scaled to 16px, matching `icon.scale 0.49`.
  const smallAvatar = icon.w >= 27
  const factor = smallAvatar ? 1.5 : scale
  return {
    width: `${icon.w * factor}px`,
    height: `${icon.h * factor}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * factor}px ${128 * factor}px`,
    backgroundPosition: `${-icon.x * factor}px ${-icon.y * factor}px`,
  }
}

/** `RenderedTextBlock` highlight markup: `_text_` becomes colored emphasis. */
function marked(text: string, color: string): string {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/_([^_]+)_/g, `<span style="color:${color}">$1</span>`)
}
</script>

<template>
  <section ref="root" comp-name="AboutScene" class="title-scene about-scene" data-testid="about-scene" tabindex="-1" @keydown.esc="emit('back')">
    <TitleBackdrop :motion="motion" />
    <div class="about-shade" aria-hidden="true" />
    <button type="button" class="about-exit" data-testid="about-back" aria-label="关闭" @click="emit('back')"><span class="pixel-ui-icon pixel-close" aria-hidden="true" /></button>
    <div class="about-scroll" data-testid="about-credits">
      <div class="about-columns">
        <article
          v-for="credit in credits"
          :key="credit.id"
          class="credit-block"
          :class="{ large: credit.large, wide: credit.wide, rule: credit.ruleBefore }"
          :data-credit="credit.id"
          :style="{ '--credit-color': credit.color }"
        >
          <h2 v-if="credit.title" class="credit-title">{{ credit.title }}</h2>
          <span v-if="credit.icon" class="credit-icon" :style="iconStyle(credit.icon)" aria-hidden="true" />
          <p class="credit-body" v-html="marked(credit.body, credit.color)" />
          <a
            v-if="credit.linkText && credit.linkUrl"
            class="credit-link"
            :href="credit.linkUrl"
            target="_blank"
            rel="noreferrer noopener"
          >{{ credit.linkText }}</a>
        </article>
      </div>
    </div>
  </section>
</template>

<style scoped>
.about-scene { overflow: hidden; }
.about-shade { position: absolute; inset: 0; z-index: 1; background: #00000044; }
.about-scroll {
  position: absolute; inset: 0; z-index: 2; overflow-y: auto;
  padding: 44px 18px 26px; font-size: 9px; line-height: 1.55;
}
.about-columns { max-width: 640px; margin: 0 auto; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 18px; align-items: start; }
.credit-block { min-width: 0; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; }
.credit-block.large { grid-column: 1 / -1; }
.credit-block.wide { grid-column: 1 / -1; align-items: stretch; text-align: left; }
.credit-block.rule { border-top: 1px solid #333; padding-top: 12px; }
.credit-title { margin: 0; color: var(--credit-color); font-size: 10px; line-height: 1.4; }
.credit-block.large .credit-title { font-size: 12px; }
.credit-icon { display: block; image-rendering: pixelated; background-repeat: no-repeat; }
.credit-body { margin: 0; white-space: normal; word-break: break-word; }
.credit-link { color: var(--credit-color); text-decoration: underline; text-underline-offset: 1px; font-size: 9px; word-break: break-all; }
.about-exit {
  position: absolute; z-index: 3; top: 8px; right: 8px;
  width: 30px; height: 22px; min-height: 22px; padding: 0; border: 0; background: transparent;
}
@media (max-width: 560px) {
  .about-columns { grid-template-columns: minmax(0, 1fr); }
  .credit-block.large, .credit-block.wide { grid-column: auto; }
  .about-scroll { padding: 42px 14px 24px; }
}
</style>