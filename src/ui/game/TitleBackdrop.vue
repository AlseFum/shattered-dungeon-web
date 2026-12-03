<script setup lang="ts">
/*
 * TitleScene background — presentation-only port of ui/TitleBackground.java.
 *
 * Upstream layers (drawn bottom-to-top):
 *   splashes/title/archs.png (333x100) -> back_clusters.png (450x250, dark 0.5)
 *   -> back_clusters.png (0.75) -> front_small.png (112x116, 0.8)
 *   -> mid_mixed.png (273x242, 0.9) -> mid_mixed.png (1.0)
 *   -> front_small.png (2x-2.5x)
 * The exact per-sprite density/angle bookkeeping is simplified; layer order,
 * assets, scroll direction/speeds, frame sizes and brightness are upstream.
 * A fixed presentation PRNG keeps screenshots reproducible; gameplay RNG is
 * never touched.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ motion: boolean }>()
const canvas = ref<HTMLCanvasElement | null>(null)

interface Sprite {
  frame: number
  x: number
  y: number
  scale: number
  angle: number
}

interface FloatingLayer {
  image: HTMLImageElement | null
  frames: number
  frameW: number
  frameH: number
  scaleMin: number
  scaleMax: number
  alpha: number
  speed: number
  sprites: Sprite[]
  padding: number
}

interface ArchRow {
  y: number
  tiles: { frame: number; x: number; w: number }[]
}

let ctx: CanvasRenderingContext2D | null = null
let raf = 0
let last = 0
let start = 0
let width = 0
let height = 0
let dpr = 1
let scale = 1
let density = 1
let seed = 0x51a7e
let archs: ArchRow[] = []
const layers: FloatingLayer[] = []
let loaded = false

const images: Record<string, HTMLImageElement> = {
  archs: load('assets/splashes/title/archs.png'),
  clusters: load('assets/splashes/title/back_clusters.png'),
  small: load('assets/splashes/title/front_small.png'),
  mids: load('assets/splashes/title/mid_mixed.png'),
}

function load(path: string): HTMLImageElement {
  const image = new Image()
  image.src = `${import.meta.env.BASE_URL}${path}`
  image.onload = () => { loaded = Object.values(images).every(entry => entry.complete && entry.naturalWidth > 0) }
  return image
}

/** Deterministic presentation RNG (mulberry32). */
function random(): number {
  seed = (seed + 0x6d2b79f5) >>> 0
  let t = seed
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

function rand(min: number, max: number): number {
  return min + random() * (max - min)
}

function int(min: number, max: number): number {
  return Math.floor(rand(min, max + 1))
}

function resetSeed(): void {
  seed = 0x51a7e
}

function setupFloating(
  imageKey: string,
  frames: number,
  frameW: number,
  frameH: number,
  scaleMin: number,
  scaleMax: number,
  alpha: number,
  speedMultiplier: number,
  padding: number,
): FloatingLayer {
  const layer: FloatingLayer = {
    image: images[imageKey] ?? null,
    frames, frameW, frameH, scaleMin, scaleMax, alpha,
    speed: 15 * scale * speedMultiplier,
    sprites: [], padding,
  }
  let bottom = 0
  while (bottom < height + padding) {
    const sprite = spawn(layer, bottom)
    layer.sprites.push(sprite)
    bottom = sprite.y + frameH * sprite.scale
  }
  return layer
}

function spawn(layer: FloatingLayer, bottom: number): Sprite {
  const spriteScale = scale * rand(layer.scaleMin, layer.scaleMax)
  const sprite: Sprite = {
    frame: int(0, layer.frames - 1),
    x: rand(-width / 3, width - (2 * layer.frameW * spriteScale) / 3),
    y: 0,
    scale: spriteScale,
    angle: rand(-20, 20),
  }
  sprite.y = bottom - layer.frameH * sprite.scale + rand((layer.frameH * sprite.scale) / 2, layer.frameH * sprite.scale) / density
  return sprite
}

function rebuild(): void {
  const el = canvas.value
  if (!el) return
  width = el.clientWidth || window.innerWidth
  height = el.clientHeight || window.innerHeight
  dpr = Math.min(1.5, window.devicePixelRatio || 1)
  el.width = Math.floor(width * dpr)
  el.height = Math.floor(height * dpr)
  ctx = el.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingEnabled = false

  scale = height / 450
  if (width <= height) scale /= 1.5
  density = width / (800 * scale)
  density = (density + 0.5) / 1.5

  resetSeed()
  archs = []
  let bottom = 0
  while (bottom < height) {
    archs.push(createArchRow(bottom))
    bottom += 100 * scale
  }

  layers.length = 0
  layers.push(setupFloating('clusters', 2, 450, 250, 0.5, 0.5, 0.5, 1.33, 300))
  layers.push(setupFloating('clusters', 2, 450, 250, 1, 1, 0.75, 1.5, 300))
  layers.push(setupFloating('small', 20, 112, 116, 0.75, 1.25, 0.8, 1.33, 150))
  layers.push(setupFloating('mids', 24, 273, 242, 0.75, 1.25, 0.9, 1.33, 300))
  layers.push(setupFloating('mids', 24, 273, 242, 1.25, 1.75, 1, 1.33, 300))
  layers.push(setupFloating('small', 20, 112, 116, 2, 2.5, 1, 1.33, 150))
  draw(0)
}

function createArchRow(bottom: number): ArchRow {
  const row: ArchRow = { y: bottom - 5 * scale, tiles: [] }
  const tileW = 333 * scale
  let left = -5 + (-33.334 * int(1, 9) * scale)
  while (left < width) {
    row.tiles.push({ frame: int(0, 5), x: left, w: tileW })
    left += tileW - 9 * scale
  }
  return row
}

function draw(dt: number): void {
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#0a0f14'
  ctx.fillRect(0, 0, width, height)

  // Background arches scroll upward and recycle at the bottom.
  const archShift = 15 * scale * dt
  let bottom = 0
  for (const row of archs) {
    row.y -= archShift
    for (const tile of row.tiles) {
      drawFrame(images.archs, tile.frame, 333, 100, tile.x, row.y, scale, 0, 1)
    }
    if (row.y + 100 * scale > bottom) bottom = row.y + 100 * scale
  }
  for (let i = archs.length - 1; i >= 0; i--) {
    if (archs[i]!.y + 100 * scale < 0) archs.splice(i, 1)
  }
  while (bottom < height) {
    archs.push(createArchRow(bottom))
    bottom += 100 * scale
  }

  // Darkness gradient: upstream draws it between the arches and the floaters.
  const gradient = ctx.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, 'rgba(0,0,0,0)')
  gradient.addColorStop(0.35, 'rgba(0,0,0,0.10)')
  gradient.addColorStop(0.65, 'rgba(0,0,0,0.22)')
  gradient.addColorStop(1, 'rgba(0,0,0,0.53)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, width, height)

  const baseShift = 15 * scale * dt
  const multipliers = [1.333, 1.5, 1.333, 1.333, 1.333, 1.333]
  let shift = baseShift
  for (let index = 0; index < layers.length; index++) {
    const layer = layers[index]!
    shift *= multipliers[index] ?? 1.333
    layer.speed = shift
    let layerBottom = 0
    for (const sprite of layer.sprites) {
      sprite.y -= shift
      if (sprite.y + layer.frameH * sprite.scale > layerBottom) layerBottom = sprite.y + layer.frameH * sprite.scale
    }
    for (let i = layer.sprites.length - 1; i >= 0; i--) {
      if (layer.sprites[i]!.y + layer.frameH * layer.sprites[i]!.scale < -20) {
        layer.sprites.splice(i, 1)
      }
    }
    while (layerBottom < height + layer.padding) {
      const sprite = spawn(layer, layerBottom)
      layer.sprites.push(sprite)
      layerBottom = sprite.y + layer.frameH * sprite.scale
    }
    for (const sprite of layer.sprites) {
      drawFrame(layer.image, sprite.frame, layer.frameW, layer.frameH, sprite.x, sprite.y, sprite.scale, sprite.angle, layer.alpha)
    }
  }
}

function drawFrame(
  image: HTMLImageElement | null | undefined,
  frame: number,
  frameW: number,
  frameH: number,
  x: number,
  y: number,
  spriteScale: number,
  angle: number,
  alpha: number,
): void {
  if (!ctx || !image || !image.complete || image.naturalWidth === 0) return
  const cols = Math.max(1, Math.floor(image.naturalWidth / frameW))
  const sx = (frame % cols) * frameW
  const sy = Math.floor(frame / cols) * frameH
  if (sy + frameH > image.naturalHeight) return
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(x + (frameW * spriteScale) / 2, y + (frameH * spriteScale) / 2)
  if (angle !== 0) ctx.rotate((angle * Math.PI) / 180)
  ctx.drawImage(
    image, sx, sy, frameW, frameH,
    (-frameW * spriteScale) / 2, (-frameH * spriteScale) / 2,
    frameW * spriteScale, frameH * spriteScale,
  )
  ctx.restore()
}

let drawAccumulator = 0
function frame(time: number): void {
  if (!loaded) { raf = requestAnimationFrame(frame); return }
  const now = time / 1000
  const dt = Math.min(0.05, Math.max(0, now - last))
  last = now
  drawAccumulator += dt
  // 30 fps is plenty for a slow parallax backdrop and halves mobile GPU work.
  if (props.motion && drawAccumulator >= 1 / 30) {
    draw(drawAccumulator)
    drawAccumulator = 0
  }
  raf = requestAnimationFrame(frame)
}

let observer: ResizeObserver | null = null

onMounted(() => {
  rebuild()
  start = performance.now() / 1000
  last = start
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => { rebuild() })
    if (canvas.value) observer.observe(canvas.value)
  } else {
    window.addEventListener('resize', rebuild)
  }
  raf = requestAnimationFrame(frame)
})

watch(() => props.motion, enabled => {
  if (!enabled) draw(0)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  observer?.disconnect()
  window.removeEventListener('resize', rebuild)
})
</script>

<template>
  <canvas comp-name="TitleBackdrop" ref="canvas" class="title-backdrop" data-testid="title-backdrop" aria-hidden="true"></canvas>
</template>
