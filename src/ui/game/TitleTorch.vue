<script setup lang="ts">
/*
 * TitleScene torch — presentation-only port of effects/Fireball.java.
 * 24 frames at 24 fps from effects/fireball-tall.png (61x61) in landscape or
 * fireball-short.png (47x47) in portrait. The second torch is flipped and
 * starts 12 frames ahead, exactly like Fireball(boolean second).
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ tall: boolean; flipped?: boolean; pixelSize: number; motion: boolean }>()
const canvas = ref<HTMLCanvasElement | null>(null)
let raf = 0
let image: HTMLImageElement | null = null
let frameIndex = 0
let timer = 0
let last = 0
let ctx: CanvasRenderingContext2D | null = null
const frameSize = () => (props.tall ? 61 : 47)
const sheet = () => (props.tall ? 'assets/effects/fireball-tall.png' : 'assets/effects/fireball-short.png')

function draw(): void {
  if (!ctx || !image || !image.complete) return
  const size = frameSize()
  const cols = Math.floor(image.naturalWidth / size)
  const sx = (frameIndex % cols) * size
  const sy = Math.floor(frameIndex / cols) * size
  if (sy + size > image.naturalHeight) return
  ctx.clearRect(0, 0, size, size)
  ctx.save()
  if (props.flipped) {
    ctx.translate(size, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(image, sx, sy, size, size, 0, 0, size, size)
  ctx.restore()
}

function tick(time: number): void {
  const seconds = time / 1000
  const delta = last === 0 ? 0 : Math.min(0.1, seconds - last)
  last = seconds
  if (props.motion && props.motion) {
    timer += delta
    if (timer >= 1 / 24) {
      timer %= 1 / 24
      frameIndex = (frameIndex + 1) % 24
      draw()
    }
  }
  raf = requestAnimationFrame(tick)
}

let loadToken = 0
function loadSheet(): void {
  const el = canvas.value
  if (!el) return
  const size = frameSize()
  el.width = size
  el.height = size
  ctx = el.getContext('2d')
  if (ctx) ctx.imageSmoothingEnabled = false
  const token = ++loadToken
  const next = new Image()
  next.src = `${import.meta.env.BASE_URL}${sheet()}`
  next.onload = () => {
    if (token !== loadToken) return
    image = next
    frameIndex = props.flipped ? 12 : 0
    draw()
  }
}

onMounted(() => {
  loadSheet()
  raf = requestAnimationFrame(tick)
})

// The title layout starts from a desktop fallback and measures on mount; on
// portrait screens the torch must switch from the 61x61 tall sheet to the
// 47x47 short sheet, otherwise the flame is stretched into the wrong box.
watch(() => props.tall, () => loadSheet())

onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <canvas
    comp-name="TitleTorch"
    ref="canvas"
    class="title-torch"
    :class="{ flipped }"
    :style="{ width: `${pixelSize}px`, height: `${pixelSize}px` }"
    aria-hidden="true"
  ></canvas>
</template>
