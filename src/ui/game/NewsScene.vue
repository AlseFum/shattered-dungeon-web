<script setup lang="ts">
/*
 * NewsScene — the title-screen news feed.
 *
 * Pinned upstream (`scenes/NewsScene.java`) fetches
 * `https://shatteredpixel.com/feed_by_tag/SHPD_INGAME.xml` through the
 * `shatteredNews` service, shows one row per article (two columns in
 * landscape), marks entries newer than `newsLastRead` with the SHPX green, and
 * opens `WndArticle` (title icon, summary, "read more" link).
 *
 * The Web port uses the same public Atom feed. It keeps the upstream
 * English-warning note for non-English UI locales, and falls back to the
 * `no_internet` message when the request fails. Article icons are mapped from
 * the `SHPD_ICON_v<code>` categories when the icon is a known `ICONS` name;
 * item-sheet ids and unknown icon names fall back to the news icon, which is
 * also upstream's parse-failure behaviour.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import TitleBackdrop from './TitleBackdrop.vue'
import { hasMessage, messageText } from './messages'
import { t } from './i18n'

const emit = defineEmits<{ back: [] }>()

interface NewsArticle {
  readonly title: string
  readonly date: string
  readonly summary: string
  readonly url: string
  readonly icon: string | null
}

interface FeedCache { readonly at: number; readonly articles: readonly NewsArticle[] }
const FEED_URL = 'https://shatteredpixel.com/feed_by_tag/SHPD_INGAME.xml'
const SITE_URL = 'https://ShatteredPixel.com'
const LAST_READ_KEY = 'shattered-dungeon-web:news-last-read:v1'
const CACHE_TTL = 60 * 60 * 1000
const VERSION_CODE = 922

let cache: FeedCache | null = null

const ICON_FRAMES: Record<string, { x: number; y: number; w: number; h: number }> = {
  NEWS: { x: 68, y: 0, w: 16, h: 15 },
  CHANGES: { x: 85, y: 0, w: 15, h: 15 },
  SHPX: { x: 119, y: 0, w: 16, h: 16 },
  CALENDAR: { x: 224, y: 16, w: 16, h: 16 },
  DISPLAY_LAND: { x: 224, y: 0, w: 16, h: 16 },
}

function readLastRead(): number {
  try {
    const value = Number(localStorage.getItem(LAST_READ_KEY))
    return Number.isFinite(value) ? value : 0
  } catch {
    return 0
  }
}

function iconFor(term: string): string | null {
  const version = /SHPD_ICON_v(\d+)/.exec(term)
  if (version && Number(version[1]) > VERSION_CODE) return null
  const name = /ICON:\s*([A-Z_]+)/.exec(term)
  return name && ICON_FRAMES[name[1]!] ? name[1]! : null
}

function parseFeed(xml: string): NewsArticle[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('invalid-feed')
  const articles: NewsArticle[] = []
  for (const entry of Array.from(doc.querySelectorAll('entry'))) {
    const title = entry.querySelector('title')?.textContent?.trim() ?? ''
    const published = entry.querySelector('published')?.textContent?.trim() ?? ''
    const summaryHtml = entry.querySelector('summary')?.textContent ?? ''
    const url = entry.querySelector('link[rel="alternate"]')?.getAttribute('href') ?? ''
    if (!title || !published || !url) continue
    let icon: string | null = null
    for (const category of Array.from(entry.querySelectorAll('category'))) {
      const found = iconFor(category.getAttribute('term') ?? '')
      if (found) icon = found
    }
    articles.push({
      title,
      date: published.slice(0, 10),
      summary: htmlToText(summaryHtml),
      url,
      icon,
    })
  }
  return articles
}

function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script,style').forEach(node => node.remove())
  const blocks: string[] = []
  for (const node of Array.from(doc.body.children)) {
    const tag = node.tagName.toLowerCase()
    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (!text) continue
    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') continue
    if (tag === 'ul' || tag === 'ol') {
      for (const li of Array.from(node.querySelectorAll('li'))) {
        const item = (li.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (item) blocks.push(`• ${item}`)
      }
    } else {
      blocks.push(text)
    }
  }
  return (blocks.length ? blocks.join('\n\n') : doc.body.textContent ?? '').trim()
}

function cachedFeed(): FeedCache | null { return cache }
const initialCache = cachedFeed()
const loading = ref(!initialCache)
const failed = ref(false)
const articles = ref<NewsArticle[]>(initialCache ? [...initialCache.articles] : [])
const lastRead = ref(readLastRead())
const selected = ref<NewsArticle | null>(null)
const root = ref<HTMLElement | null>(null)
let controller: AbortController | null = null

async function loadNews(): Promise<void> {
  if (cache && Date.now() - cache.at < CACHE_TTL) {
    articles.value = [...cache.articles]
    loading.value = false
    return
  }
  loading.value = true
  failed.value = false
  controller = new AbortController()
  const timer = window.setTimeout(() => controller?.abort(), 12_000)
  try {
    const response = await fetch(FEED_URL, { signal: controller.signal, headers: { Accept: 'application/atom+xml, application/xml, text/xml' } })
    if (!response.ok) throw new Error(`news-http-${response.status}`)
    const parsed = parseFeed(await response.text())
    if (!parsed.length) throw new Error('news-empty')
    cache = { at: Date.now(), articles: parsed }
    articles.value = parsed
  } catch {
    failed.value = true
  } finally {
    window.clearTimeout(timer)
    controller = null
    loading.value = false
  }
}

function unread(article: NewsArticle): boolean {
  return Date.parse(article.date) > lastRead.value
}

function openArticle(article: NewsArticle): void {
  selected.value = article
  const when = Date.parse(article.date)
  if (Number.isFinite(when) && when > lastRead.value) {
    lastRead.value = when
    try { localStorage.setItem(LAST_READ_KEY, String(when)) } catch { /* storage unavailable */ }
  }
}

function closeModal(): void {
  selected.value = null
}

function openUrl(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer')
}

function iconStyle(name: string | null) {
  const frame = ICON_FRAMES[name ?? 'NEWS'] ?? ICON_FRAMES.NEWS!
  const scale = 1.5
  return {
    width: `${frame.w * scale}px`,
    height: `${frame.h * scale}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundSize: `${256 * scale}px ${128 * scale}px`,
    backgroundPosition: `${-frame.x * scale}px ${-frame.y * scale}px`,
  }
}

const title = computed(() => hasMessage('scenes.newsscene.title') ? messageText('scenes.newsscene.title') : t('ui.menuNews'))
const readMore = computed(() => hasMessage('scenes.newsscene.read_more') ? messageText('scenes.newsscene.read_more') : t('news.readMore'))
const englishWarn = computed(() => hasMessage('scenes.newsscene$newsinfo.english_warn') ? messageText('scenes.newsscene$newsinfo.english_warn') : '')
const noInternet = computed(() => hasMessage('scenes.newsscene$newsinfo.no_internet') ? messageText('scenes.newsscene$newsinfo.no_internet') : t('news.offline'))
const readArticle = computed(() => hasMessage('scenes.newsscene.read_more') ? messageText('scenes.newsscene.read_more') : t('news.readMore'))

onMounted(() => {
  root.value?.focus()
  void loadNews()
})
onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <section ref="root" class="title-scene news-scene" data-testid="news-scene" tabindex="-1" @keydown.esc="selected ? closeModal() : emit('back')">
    <TitleBackdrop :motion="false" />
    <div class="news-shade" aria-hidden="true"></div>
    <div class="news-frame">
      <header class="news-heading">
        <span class="news-title-icon" :style="iconStyle('NEWS')" aria-hidden="true"></span>
        <h1 data-testid="news-title">{{ title }}</h1>
      </header>

      <p v-if="englishWarn" class="news-warning" data-testid="news-english-warn">{{ englishWarn }}</p>

      <div class="news-scroll" data-testid="news-list">
        <p v-if="loading" class="news-status" data-testid="news-loading">{{ t('news.loading') }}</p>
        <template v-else-if="articles.length">
          <button
            v-for="article in articles"
            :key="article.url"
            type="button"
            class="news-entry"
            :class="{ unread: unread(article) }"
            :data-testid="`news-article-${article.date}`"
            :data-url="article.url"
            @click="openArticle(article)"
          >
            <span class="news-icon" :style="iconStyle(article.icon)" aria-hidden="true"></span>
            <span class="news-entry-text">{{ article.title }}</span>
            <time class="news-date" :datetime="article.date">{{ article.date }}</time>
          </button>
        </template>
        <p v-else class="news-status" data-testid="news-offline">{{ failed ? noInternet : t('news.empty') }}</p>
      </div>

      <footer class="news-actions">
        <button type="button" class="news-site" data-testid="news-site" @click="openUrl(SITE_URL)">
          <span class="news-site-icon" :style="iconStyle('NEWS')" aria-hidden="true"></span>
          {{ readMore }}
        </button>
        <button type="button" class="news-back" data-testid="news-back" @click="emit('back')">{{ t('common.back') }}</button>
      </footer>
    </div>

    <div v-if="selected" class="news-modal-backdrop" data-testid="news-article-modal" @click.self="closeModal">
      <article class="news-modal" role="dialog" aria-modal="true" :aria-label="selected.title">
        <header class="news-modal-head">
          <span class="news-icon" :style="iconStyle(selected.icon)" aria-hidden="true"></span>
          <h2 data-testid="news-article-title">{{ selected.title }}</h2>
        </header>
        <time class="news-date" :datetime="selected.date">{{ selected.date }}</time>
        <div class="news-summary" data-testid="news-article-summary">{{ selected.summary }}</div>
        <div class="news-modal-actions">
          <button type="button" class="primary" data-testid="news-article-link" @click="openUrl(selected.url)">{{ readArticle }}</button>
          <button type="button" data-testid="news-article-close" @click="closeModal">{{ t('common.back') }}</button>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.news-scene {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  background: #000;
  color: #eee;
  outline: none;
}
.news-shade { position: absolute; inset: 0; background: #000000aa; }
.news-frame {
  position: relative;
  width: min(760px, calc(100vw - 24px));
  max-height: calc(100vh - 24px);
  display: flex;
  flex-direction: column;
  padding: 14px;
  background: #000000dd;
  border: 2px solid #5a5a5a;
  box-shadow: 0 0 0 2px #171717, 0 0 0 4px #3a3a3a;
}
.news-heading { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 0 0 8px; }
.news-heading h1 { margin: 0; font-size: 18px; line-height: 1.3; color: #ffff44; font-weight: 700; letter-spacing: .04em; }
.news-title-icon, .news-icon, .news-site-icon { display: inline-block; image-rendering: pixelated; flex: none; }
.news-warning { margin: 0 0 8px; padding: 6px 8px; color: #ffcc66; font-size: 12px; background: #2a1c00; border-left: 3px solid #ffcc66; }
.news-scroll { overflow-y: auto; min-height: 120px; display: grid; gap: 4px; padding-right: 2px; }
.news-entry {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 34px;
  padding: 5px 8px;
  text-align: left;
  color: #ddd;
  background: #121212;
  border: 1px solid #3d3d3d;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.news-entry:hover, .news-entry:focus-visible { background: #1d1d1d; border-color: #767676; color: #fff; }
.news-entry.unread .news-entry-text { color: #33bb33; }
.news-entry-text { line-height: 1.35; overflow-wrap: anywhere; }
.news-date { color: #888; font-size: 11px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.news-status { margin: 12px 4px; color: #aaa; font-size: 13px; line-height: 1.5; }
.news-actions { display: flex; gap: 8px; margin-top: 10px; }
.news-site, .news-back {
  min-height: 30px;
  padding: 4px 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font: inherit;
  font-size: 13px;
  color: #ddd;
  background: #1c1c1c;
  border: 1px solid #555;
  cursor: pointer;
}
.news-site { flex: 1; color: #ffff44; }
.news-site:hover, .news-back:hover, .news-site:focus-visible, .news-back:focus-visible { background: #2a2a2a; border-color: #999; }
.news-modal-backdrop { position: fixed; inset: 0; display: grid; place-items: center; padding: 12px; background: #000000aa; z-index: 3; }
.news-modal {
  width: min(560px, 100%);
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  padding: 14px;
  background: #101010;
  border: 2px solid #6a6a6a;
  box-shadow: 0 0 0 2px #050505;
  color: #ddd;
}
.news-modal-head { display: flex; gap: 8px; align-items: flex-start; }
.news-modal h2 { margin: 0 0 4px; font-size: 16px; line-height: 1.35; color: #ffff44; }
.news-summary { margin: 10px 0; white-space: pre-wrap; line-height: 1.55; font-size: 13px; }
.news-modal-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.news-modal-actions button { min-height: 30px; padding: 4px 12px; font: inherit; font-size: 13px; color: #ddd; background: #1c1c1c; border: 1px solid #555; cursor: pointer; }
.news-modal-actions button.primary { color: #ffff44; }
@media (min-width: 720px) {
  .news-scroll { grid-template-columns: 1fr 1fr; align-content: start; }
}
@media (max-width: 560px) {
  .news-frame { width: calc(100vw - 12px); max-height: calc(100vh - 12px); padding: 10px; }
  .news-heading h1 { font-size: 16px; }
  .news-entry { grid-template-columns: auto minmax(0, 1fr); }
  .news-date { grid-column: 2; }
}
</style>