<script setup lang="ts">
/*
 * Pixel Dungeon Copyright (C) 2012-2015 Oleg Dolya
 * Shattered Pixel Dungeon Copyright (C) 2014-2026 Evan Debenham
 * GPL-3.0-or-later. Modified Web Canvas stage, 2026.
 * Sprite rects come from src/renderer/game/scene.ts (pinned upstream sources).
 */
import type { DomainEvent } from '../../game/contracts'
import { SpritePlayer } from '../../renderer/game/sprite-player'
import { SceneMotion } from '../../renderer/game/motion'
import { SpellEffects } from '../../renderer/game/spell-effects'
import { ScreenFlash } from '../../renderer/game/screen-flash'
import { ScreenShake } from '../../renderer/game/screen-shake'
import { AlertEffects } from '../../renderer/game/alert-effects'
import { DeathRayEffects } from '../../renderer/game/death-ray'
import { LightningArcs } from '../../renderer/game/lightning-arcs'
import { MissileEffects, collectMissiles, missileFlight } from '../../renderer/game/missile-effects'
import { CombatEffects } from '../../renderer/game/combat-effects'
import { ParticleBursts } from '../../renderer/game/particle-bursts'
import { BlastWaveEffects } from '../../renderer/game/blast-wave-effects'
import { superchargeSparks } from '../../renderer/game/dm300-sparks'
import { FloatingTextEffects, TEXT_ICONS_PATH } from '../../renderer/game/floating-text'
import { gameAudio } from '../../renderer/game/audio'
import { drawBlobHazards, hasBlobAnimation } from '../../renderer/game/blob-effects'
import { drawAmbientParticles, hasAmbientParticles } from '../../renderer/game/ambient-effects'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ITEMS_ATLAS_URL, ITEM_ICONS_ATLAS_URL, worldItemIcon } from '../../ui/game/item-icons'
import { SPRITE_SHEETS, spriteFrameRect, type GameSceneVM, type SceneActor, type SpriteSheet } from '../../renderer/game/scene'
import { TERRAIN_FEATURES_ATLAS } from '../../renderer/game/trap-visuals'
import { t } from './i18n'
const props = defineProps<{ scene: GameSceneVM | null; selected: number | null; grid: boolean; targeting?: boolean; motion?: boolean; events?: readonly DomainEvent[]; insetTop?: number; insetBottom?: number }>()
const emit = defineEmits<{ cell: [number]; inspect: [number]; hover: [number | null]; error: [string] }>()
const canvas = ref<HTMLCanvasElement>(); const host = ref<HTMLElement>(); const degraded = ref(false)
let observer: ResizeObserver | undefined; let zoom = 3; let ox = 0; let oy = 0; let scale = 3; let follow = true
let needsFit = true, backdrop: CanvasGradient | null = null, backdropKey = ''
const images: Record<string, HTMLImageElement> = {}
let pointer: { id:number; x:number; y:number; ox:number; oy:number; moved:boolean } | null = null
const LONG_PRESS_MS = 500
let longPressTimer: ReturnType<typeof setTimeout> | undefined
let longPressCell: number | null = null
let longPressFired = false
const pointers = new Map<number, { x: number; y: number }>()
let pinch: { distance: number; zoom: number; ox: number; oy: number; midX: number; midY: number } | null = null
let pinched = false
const ASSET_BASE = `${import.meta.env.BASE_URL}assets/`
const TILE_PATH = 'environment/tiles_sewers.png'
const WATER_PATH = 'environment/water0.png'
const GRASS_PATH = 'environment/raised_terrain.png'
const CARPET_PATH = 'environment/custom_tiles/carpet.png'
const WEAK_FLOOR_PATH = 'environment/custom_tiles/weak_floor.png'
const CAVES_QUEST_PATH = 'environment/custom_tiles/caves_quest.png'
const RAT_KING_PATH = 'environment/custom_tiles/rat_king_room.png'
const ALERT_PATH = 'effects/effects.png'
const SPECKS_PATH = 'effects/specks.png'
const motion = new SceneMotion()
const sprites = new SpritePlayer()
// Shared with the UI click channel so one mute/volume covers every SFX.
const audio = gameAudio
const effects = new SpellEffects()
const screenFlash = new ScreenFlash()
const screenShake = new ScreenShake()
const alerts = new AlertEffects()
const deathRays = new DeathRayEffects()
const lightning = new LightningArcs()
const combat = new CombatEffects()
const bursts = new ParticleBursts()
const blastWaves = new BlastWaveEffects()
const floating = new FloatingTextEffects()
const missiles = new MissileEffects()
let raf = 0, animationOn = false, animStart = 0, lastFrameKey = '', motionQuery: MediaQueryList | undefined
// A landing event, not a heap merely entering the FOV, drives the fall. Cells
// map to when the item reaches the floor; `seenLandingIds` keeps old events
// from replaying. A thrown item waits for its missile, so the heap is hidden
// during the flight and only drops when the projectile actually arrives.
const HEAP_DROP_MS = 320
const heapDropStart = new Map<number, number>()
const seenLandingIds = new Set<string>()
function startHeapDrops(events: readonly DomainEvent[], scene: GameSceneVM | null, now: number): void {
 for (const event of events) {
  if (!scene || event.levelId !== scene.id || event.type !== 'item' || event.to === null || seenLandingIds.has(event.id)) continue
  const action = event.data.action
  const drop = action === 'drop' && event.data.visible === true
  const thrown = action === 'throw' && event.data.well !== true && event.data.stuck !== true
  if (!drop && !thrown) continue
  seenLandingIds.add(event.id)
  // With motion off the heap stays at rest; remember the event so toggling the
  // setting later does not replay old landings.
  if (!motionAllowed() || !scene.heaps.some(heap => heap.cell === event.to)) continue
  if (drop) { heapDropStart.set(event.to, now); continue }
  const spawn = collectMissiles(event, scene)[0]
  // A throw without a visible projectile has nothing to wait for.
  if (!spawn || !missileIcon(scene, spawn.iconKey)) { heapDropStart.set(event.to, now); continue }
  const flight = missileFlight(spawn.from, spawn.to, scene.width, {
   angularSpeed: spawn.angularSpeed,
   ...(spawn.angle === undefined ? {} : { angle: spawn.angle }),
  })
  heapDropStart.set(event.to, now + flight.durationMs)
 }
}
/** Fall from just above the tile; no upward hop, since the heap is landing. */
function heapDropOffset(cell: number, now: number, size: number): number {
 const start = heapDropStart.get(cell)
 if (start === undefined) return 0
 const progress = (now - start) / HEAP_DROP_MS
 if (progress >= 1) { heapDropStart.delete(cell); return 0 }
 // A frame timestamp can predate the event that started the fall; treat it as
 // progress zero instead of snapping the heap to its resting place for a frame.
 const fall = Math.max(0, progress)
 return -size * .9 * (1 - fall) ** 2
}
function hasHeapDrop(now: number): boolean {
 for (const [cell, start] of heapDropStart) if (now - start >= HEAP_DROP_MS) heapDropStart.delete(cell)
 return heapDropStart.size > 0
}
function recenter() { follow = true; draw() }
/** Bounds of explored/visible tiles, so the initial camera frames actual content. */
function knownBounds(scene: GameSceneVM) {
 let minX = scene.width, minY = scene.height, maxX = -1, maxY = -1
 scene.tiles.forEach((tile, cell) => {
  if (!tile) return
  const x = cell % scene.width, y = Math.floor(cell / scene.width)
  minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
 })
 return maxX < minX ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}
function fitToContent() { needsFit = true; follow = true; draw() }
function spriteSheet(actor: SceneActor) { return actor.sprite === 'other' ? undefined : SPRITE_SHEETS[actor.sprite] }
function hasHeapGlow(scene: GameSceneVM | null): boolean { return !!scene?.heaps.some(heap => !!heap.glow) }
function idleFrame(sheet: SpriteSheet, now: number) {
 if (!animationOn || sheet.idle.length < 2) return sheet.idle[0] ?? 0
 const index = Math.floor(Math.max(0, now - animStart) * sheet.fps / 1000) % sheet.idle.length
 return sheet.idle[index] ?? 0
}
function motionAllowed() { return props.motion !== false && !document.hidden && !motionQuery?.matches }
function hasIdleAnimation(scene: GameSceneVM | null) { return !!scene?.actors.some(actor => { const sheet = spriteSheet(actor); return !!sheet && sheet.idle.length > 1 }) }
function animationKey(now: number) {
 const scene = props.scene
 if (!scene) return ''
 return scene.actors.map(actor => {
  const sheet = spriteSheet(actor)
  if (!sheet || sheet.idle.length < 2) return '0'
  return String(Math.floor(Math.max(0, now - animStart) * sheet.fps / 1000) % sheet.idle.length)
 }).join(',')
}
function tick(now: number) {
 raf = window.requestAnimationFrame(tick)
 const key = animationKey(now)
 const moving = hasHeapDrop(now) || motion.active(now) || sprites.active(now) || effects.active(now) || alerts.active(now) || combat.active(now) || bursts.active(now) || blastWaves.active(now) || lightning.active(now) || missiles.active(now) || floating.active(now) || screenFlash.active(now) || screenShake.active(now)
 const blobs = hasBlobAnimation(props.scene)
  if (blobs || moving || key !== lastFrameKey) { lastFrameKey = moving || blobs ? '' : key; paint(now) }
}
function stopAnimation() {
 animationOn = false
 if (raf) { window.cancelAnimationFrame(raf); raf = 0 }
}
/** The only scene actor with a `tier` row is the hero; upstream gives a
 * footstep/`DEATH` cue to the hero alone and leaves mobs to their own overrides. */
function heroActorId(scene: GameSceneVM | null | undefined): number | null {
 const hero = scene?.actors.find(actor => actor.tier !== undefined)
 return hero ? hero.id : null
}
function typeIdLookup(scene: GameSceneVM | null | undefined): (id: number | null) => string | undefined {
 const typeIds = new Map((scene?.actors ?? []).map(actor => [actor.id, actor.typeId] as const))
 return id => (id === null ? undefined : typeIds.get(id))
}
/** `MissileSprite.view(item)`: the thrown item's own frame, resolved by scene.ts. */
function missileIcon(scene: GameSceneVM | null | undefined, key: string) {
 return scene?.itemIcons[key] ?? worldItemIcon({ typeId: key }) ?? null
}
function startAnimation() {
 stopAnimation()
 if (!motionAllowed() || (!hasIdleAnimation(props.scene) && !hasBlobAnimation(props.scene) && !hasAmbientParticles(props.scene) && !hasHeapDrop(performance.now()) && !hasHeapGlow(props.scene) && !motion.active(performance.now()) && !sprites.active(performance.now()) && !effects.active(performance.now()) && !alerts.active(performance.now()) && !combat.active(performance.now()) && !bursts.active(performance.now()) && !blastWaves.active(performance.now()) && !lightning.active(performance.now()) && !missiles.active(performance.now()) && !floating.active(performance.now()) && !screenFlash.active(performance.now()) && !screenShake.active(performance.now()))) return
 animationOn = true; lastFrameKey = ''
 raf = window.requestAnimationFrame(tick)
}
function onMotionChange() {
 if (!motionAllowed()) heapDropStart.clear()
 sprites.reset(); sprites.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); motion.reset(); motion.update(props.scene, performance.now(), motionAllowed()); effects.reset(); effects.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); alerts.reset(); alerts.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); combat.reset(); combat.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); bursts.reset(); bursts.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); lightning.reset(); lightning.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); missiles.reset(); missiles.update(props.scene, props.events ?? [], performance.now(), motionAllowed(), key => missileIcon(props.scene, key)); floating.reset(); floating.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); screenFlash.reset(); screenFlash.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); screenShake.reset(); screenShake.update(props.scene, props.events ?? [], performance.now(), motionAllowed()); startAnimation(); draw() }
function draw() { paint(performance.now()) }
function paint(now: number) {
 const el = canvas.value, container = host.value, scene = props.scene
 if (!el || !container) return
 const dpr = window.devicePixelRatio || 1; const rect = container.getBoundingClientRect()
 const width = Math.max(1, Math.round(rect.width*dpr)), height = Math.max(1, Math.round(rect.height*dpr))
 // Avoid reallocating the backing store on every animation frame.
 if (el.width !== width) el.width = width
 if (el.height !== height) el.height = height
 const ctx = el.getContext('2d'); if (!ctx) { emit('error', t('ui.canvasError')); return }
 ctx.imageSmoothingEnabled = false
 const sizeKey = `${el.width}x${el.height}`
 if (sizeKey !== backdropKey) {
  backdrop = ctx.createRadialGradient(el.width/2, el.height*.42, 0, el.width/2, el.height*.42, Math.max(el.width, el.height)*.78)
  backdrop.addColorStop(0, '#0e1a1e'); backdrop.addColorStop(1, '#05090b'); backdropKey = sizeKey
 }
 ctx.fillStyle = backdrop ?? '#080e13'; ctx.fillRect(0,0,el.width,el.height)
 if (!scene) return
 const topInset = Math.max(0, Math.round((props.insetTop ?? 0) * dpr))
 const bottomInset = Math.max(0, Math.round((props.insetBottom ?? 0) * dpr))
 const usableTop = topInset
 // Keep a little breathing room above the bottom UI so a panned bottom row is
 // comfortably clickable instead of sitting exactly on the status bar edge.
 const usableHeight = Math.max(1, el.height - topInset - bottomInset - Math.round(12 * dpr))
 if (needsFit) {
  const bounds = knownBounds(scene)
  if (bounds) {
   const fit = Math.min(el.width / (bounds.w * 16 * dpr), usableHeight / (bounds.h * 16 * dpr)) * .94
   zoom = Math.max(1, Math.min(6, Math.round(fit)))
  }
  needsFit = false
 }
 scale = Math.max(1, Math.round(zoom*dpr)); const size = 16*scale
 const hero = scene.actors.find(actor => actor.sprite === 'hero')
 const heroPosition = hero ? motion.position(hero, scene.width, now) : { x: scene.heroCell % scene.width, y: Math.floor(scene.heroCell / scene.width) }
 const bounds = knownBounds(scene)
 const view = bounds ?? { x: 0, y: 0, w: scene.width, h: scene.height }
 const contentWidth = view.w * size, contentHeight = view.h * size
 if (follow) {
  // Centre inside the area not covered by the status bar/toolbar; follow the
  // hero only once exploration exceeds that usable viewport.
  ox = contentWidth <= el.width ? (el.width - contentWidth)/2 - view.x*size : el.width/2 - (heroPosition.x+.5)*size
  oy = contentHeight <= usableHeight ? usableTop + (usableHeight - contentHeight)/2 - view.y*size : usableTop + usableHeight/2 - (heroPosition.y+.5)*size
  if (contentWidth > el.width) ox = Math.min(-view.x*size, Math.max(el.width - (view.x + view.w)*size, ox))
  if (contentHeight > usableHeight) oy = Math.min(usableTop - view.y*size, Math.max(usableTop + usableHeight - (view.y + view.h)*size, oy))
 }
 // Manual drags are intentionally unclamped: mobile users need to bring any
 // tile into the clear area, even if that leaves empty space or overscrolls the
 // level. "回到英雄"/"适应" remain the explicit recovery actions.
 ox = Math.round(ox)
 oy = Math.round(oy)
 const cameraKey = `${ox},${oy},${zoom},${follow ? 1 : 0}`
 if (host.value && host.value.dataset.camera !== cameraKey) host.value.dataset.camera = cameraKey
 if (host.value) host.value.dataset.tileSize = String((16 * scale) / (devicePixelRatio || 1))
 const tilePath = scene.tileset === 'halls' ? 'environment/tiles_halls.png' : scene.tileset === 'city' ? 'environment/tiles_city.png' : scene.tileset === 'caves' ? 'environment/tiles_caves.png' : scene.tileset === 'prison' ? 'environment/tiles_prison.png' : TILE_PATH
 const waterPath = scene.tileset === 'halls' ? 'environment/water4.png' : scene.tileset === 'city' ? 'environment/water3.png' : scene.tileset === 'caves' ? 'environment/water2.png' : scene.tileset === 'prison' ? 'environment/water1.png' : WATER_PATH
 const atlas = images[tilePath], water = images[waterPath]
 // `Camera.main` shake is a display-only world-pixel offset (16 px per tile);
 // it never folds into `ox`/`oy`, so `cellAt` hit-testing stays exact.
 const shake = screenShake.offset(now)
 ctx.save()
 if (shake.x !== 0 || shake.y !== 0) ctx.translate(shake.x * scale, shake.y * scale)
 const drawTile = (image: HTMLImageElement | undefined, frame: number, columns: number, cell: number, frameHeight = 16) => {
  if (!image || frame < 0 || !scene.tiles[cell]) return
  const x = ox + cell % scene.width * size, y = oy + Math.floor(cell / scene.width) * size
  if (x + size < 0 || y + size < 0 || x > el.width || y > el.height) return
  ctx.drawImage(image, (frame % columns) * 16, Math.floor(frame / columns) * frameHeight, 16, frameHeight, x, y + size - frameHeight * scale, size, frameHeight * scale)
 }
 scene.tiles.forEach((tile,cell) => {
  if (!tile) return
  const x = ox+cell%scene.width*size, y = oy+Math.floor(cell/scene.width)*size
  if (x+size<0 || y+size<0 || x>el.width || y>el.height) return
  ctx.fillStyle = tile.terrain === 29 ? '#204d57' : tile.terrain === 0 ? '#080e13' : '#303b36'; ctx.fillRect(x,y,size,size)
  if (water) ctx.drawImage(water,(cell%scene.width%2)*16,(Math.floor(cell/scene.width)%2)*16,16,16,x,y,size,size)
  drawTile(atlas,scene.visuals.base[cell] ?? -1,16,cell)
 })
 scene.visuals.raised.forEach((frame,cell)=>drawTile(atlas,frame,16,cell))
 // MiningLevel BorderTopDarken/BorderWallsDarken (caves_quest sheet, 4 columns).
 const cavesQuest = images[CAVES_QUEST_PATH]
 if (cavesQuest) {
  for (const tile of scene.customTiles ?? []) {
   if (tile.kind === 'mine-border-top-darken') {
    for (let xx = tile.left; xx < tile.left + tile.width; xx++) ctx.drawImage(cavesQuest, 16, 0, 16, 16, ox + xx * size, oy + tile.top * size, size, size)
   } else if (tile.kind === 'mine-quest-exit') {
    // MineEntrance.QuestExit: 3x3 frames start at (textureX,textureY) in the 4-column sheet.
    const texX = Number(tile.data?.textureX ?? 0), texY = Number(tile.data?.textureY ?? 1)
    for (let ly = 0; ly < tile.height; ly++) for (let lx = 0; lx < tile.width; lx++) {
     ctx.drawImage(cavesQuest, (texX + lx) * 16, (texY + ly) * 16, 16, 16, ox + (tile.left + lx) * size, oy + (tile.top + ly) * size, size, size)
    }
   }
  }
  for (const tile of scene.customWalls ?? []) {
   if (tile.kind !== 'mine-border-walls-darken') continue
   for (let yy = tile.top; yy < tile.top + tile.height; yy++) for (let xx = tile.left; xx < tile.left + tile.width; xx++) {
    const local = xx - tile.left
    const frame = local === 0 || local === tile.width - 1 ? 1 : yy - tile.top >= tile.height - 2 ? 2 : -1
    if (frame < 0) continue
    ctx.drawImage(cavesQuest, (frame % 4) * 16, Math.floor(frame / 4) * 16, 16, 16, ox + xx * size, oy + yy * size, size, size)
   }
  }
 }
 // WeakFloorRoom's HiddenWell custom tile: depth/5 selects the atlas row.
 const weakFloor = images[WEAK_FLOOR_PATH]
 if (weakFloor) for (const tile of scene.customTiles ?? []) {
   if (tile.kind !== 'weak-floor') continue
   const frame = Math.max(0, Math.min(7, Math.trunc(scene.depth / 5)))
   ctx.drawImage(weakFloor, frame * 16, 0, 16, 16, ox + tile.left * size, oy + tile.top * size, size, size)
 }
 // City carpet custom tilemaps (base fill; border flags are approximated).
 const carpet = images[CARPET_PATH]
 if (carpet) for (const tile of scene.customTiles ?? []) {
   if (tile.kind !== 'carpet' && tile.kind !== 'rat-king-carpet') continue
   for (let yy = tile.top; yy < tile.top + tile.height; yy++) for (let xx = tile.left; xx < tile.left + tile.width; xx++) {
     const cell = xx + yy * scene.width
     const frame = 48 + (yy === tile.top ? 1 : 0) + (xx === tile.left + tile.width - 1 ? 2 : 0) + (yy === tile.top + tile.height - 1 ? 4 : 0) + (xx === tile.left ? 8 : 0)
     ctx.drawImage(carpet, (frame % 16) * 16, Math.floor(frame / 16) * 16, 16, 16, ox + xx * size, oy + yy * size, size, size)
     void cell
   }
 }
 // RatKingRoom (sewer boss 5): deco rect covers `(left+1, top, width-2, height)`.
 // Upstream stacks RatKingRoomDeco (frame 0 statues, frame 3 pillow) and
 // RatKingStatues (frame 1) on the same CUSTOM_DECO cells; StatueOverhang
 // (frame 2) is drawn later with the wall layer.
 const ratKing = images[RAT_KING_PATH]
 if (ratKing) for (const tile of scene.customTiles ?? []) {
   if (tile.kind !== 'rat-king-deco') continue
   for (let yy = tile.top; yy < tile.top + tile.height; yy++) for (let xx = tile.left; xx < tile.left + tile.width; xx++) {
     const cell = xx + yy * scene.width
     if (!scene.tiles[cell]) continue
     const frameAt = (frame: number) => ctx.drawImage(ratKing, frame * 16, 0, 16, 16, ox + xx * size, oy + yy * size, size, size)
     if (scene.tiles[cell]!.terrain === 23) { frameAt(0); frameAt(1) }
     if (xx === tile.left + 2 && yy === tile.top + 2) frameAt(3)
   }
 }
 // Map hazards and ambient level emitters are blobs above terrain, below heaps/actors.
 drawBlobHazards(ctx, scene, ox, oy, size, scale, animationOn ? now : 0, images[SPECKS_PATH])
 drawAmbientParticles(ctx, scene, ox, oy, size, scale, animationOn ? now : 0)
 // Heaps entering the field of view stay at rest; only a landing event
 // above applies the falling offset.
 for (const heap of scene.heaps) {
  const dropStart = heapDropStart.get(heap.cell)
  // A thrown heap exists in the engine state as soon as the turn resolves, but
  // the projectile is still crossing the room. Hide it until the missile lands.
  if (dropStart !== undefined && now < dropStart) continue
  const x = ox+(heap.cell%scene.width)*size, y = oy+Math.floor(heap.cell/scene.width)*size
  const icon = heap.icon, iconAtlas = icon ? images[icon.url] : undefined
  if (icon && iconAtlas) {
   // ItemSprite.worldToCamera: bottom-centred with a 5px perspective raise;
   // sprites shorter than 8px get extra raise so they stay visible.
   const iw = icon.sw*scale, ih = icon.sh*scale
   const raise = (5 + (icon.sh < 8 ? 8 - icon.sh : 0)) * scale
   const iy = Math.round(y+size-ih-raise+heapDropOffset(heap.cell, now, size))
   if (heap.glow) {
    // ItemSprite.Glowing: additive pulse behind the world sprite.
    const cx = x+size*.5, cy = iy+ih*.5
    const pulse = .3 + .18 * Math.sin(now/420)
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, size*.8)
    gradient.addColorStop(0, heap.glow); gradient.addColorStop(1, 'transparent')
    ctx.save(); ctx.globalAlpha = pulse; ctx.globalCompositeOperation = heap.glow === '#111111' ? 'source-over' : 'lighter'
    ctx.fillStyle = gradient; ctx.fillRect(cx-size*.8, cy-size*.8, size*1.6, size*1.6); ctx.restore()
   }
   // ItemSprite shadow: shadowWidth 1, shadowHeight 0.25 at the sprite base.
   ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = '#000'
   ctx.beginPath(); ctx.ellipse(x+size*.5, iy+ih-scale*.5, iw*.3, Math.max(1, scale*.9), 0, 0, Math.PI*2); ctx.fill(); ctx.restore()
   ctx.drawImage(iconAtlas, icon.sx, icon.sy, icon.sw, icon.sh, Math.round(x+(size-iw)/2), iy, iw, ih)
  } else {
   const cx = x+size*.5, cy = y+size*.65
   ctx.fillStyle='#e1bd73';ctx.beginPath();ctx.arc(cx,cy,size*.13,0,Math.PI*2);ctx.fill()
  }
 }
 for (const actor of sprites.actors(scene, now).sort((a,b)=>a.cell-b.cell || a.id-b.id)) {
  ctx.save(); ctx.globalAlpha = sprites.opacity(actor.id, now) * (actor.alpha ?? 1)
  const position = motion.position(actor, scene.width, now)
   const x=Math.round(ox+position.x*size), y=Math.round(oy+position.y*size-6*scale)
  const sheet = spriteSheet(actor), rect = sheet ? spriteFrameRect(sheet, sprites.frame(actor, now, motion.movingSince(actor.id, now)) ?? idleFrame(sheet, now) + (actor.enraged && actor.sprite === 'dm300' ? 10 : 0), actor.tier ?? 0) : null
  const image = sheet ? images[sheet.path] : undefined
  const shadow = Math.min(1.5, (rect?.sw ?? 16) / 16) * size * .3
  ctx.fillStyle='#0006';ctx.beginPath();ctx.ellipse(x+size/2,y+size*.88,shadow,size*.1,0,0,Math.PI*2);ctx.fill()
  if (image && rect) {
   const w = rect.sw*scale, h = rect.sh*scale
   ctx.save(); ctx.translate(x+size/2, y+size); if (sprites.flipped(actor.id)) ctx.scale(-1,1)
    // `PrismaticSprite.update` cycles a rainbow tint; approximate the upstream
    // per-frame `tint(r,g,b,0.5)` with a hue rotation over the hero sprite.
    if (actor.tint === 'prismatic') {
      const interval = ((now / 1000) % 9) / 3
      const hue = interval > 2 ? (interval - 2) * 120 + 240 : Math.max(0, 1 - interval) * 120
      ctx.filter = `hue-rotate(${Math.round(hue)}deg) saturate(1.6)`
    } else if (actor.tint === 'shadow') {
      // `ShadowSprite.resetColor`: `brightness(0)` over the rogue sheet.
      ctx.filter = 'brightness(0)'
    } else if (actor.tint === 'light') {
      // `LightAllySprite.resetColor`: alpha 0.8 (actor.alpha) plus
      // `tint(1.33,1.33,0.8,0.6)` with `rm=gm=bm=0`. Canvas cannot multiply
      // RGB channels independently, so this warm/bright filter approximates the
      // red/green boost and blue attenuation; it is not pixel-exact.
      ctx.filter = 'brightness(1.33) sepia(0.35) saturate(1.45) hue-rotate(-12deg)'
    }
    ctx.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, -w/2, -h, w, h)
    if (actor.enraged && actor.sprite === 'dm300') {
      // `superchargeSparks.visible = visible`: the pour only runs on screen.
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#fff'
      for (const spark of superchargeSparks(actor.id, now)) {
        ctx.globalAlpha = spark.alpha
        const sx = x + size / 2 + spark.dx * scale, sy = y + size * .5 + spark.dy * scale
        ctx.fillRect(Math.round(sx), Math.round(sy), Math.max(1, Math.round(spark.size * scale / 2)), Math.max(1, Math.round(spark.size * scale / 2)))
      }
      ctx.restore()
    }
    // CharSprite.flash(): additive white (ra=ga=ba=1) held 0.05s, then resetColor().
    const flash = combat.flashed(actor.id, now)
    if (flash > 0) {
      ctx.globalAlpha = sprites.opacity(actor.id, now) * (actor.alpha ?? 1) * flash
      ctx.filter = 'brightness(0) invert(1)'
      ctx.drawImage(image, rect.sx, rect.sy, rect.sw, rect.sh, -w/2, -h, w, h)
    }
    ctx.restore()
  } else {
   ctx.fillStyle=actor.sprite==='hero'?'#e8d8ad':'#d57c70';ctx.font=`${Math.max(12,7*scale)}px sans-serif`;ctx.textAlign='center'
   ctx.fillText(actor.sprite==='hero'?t('ui.heroGlyph'):(actor.name[0] ?? t('ui.enemyGlyph')),x+size/2,y+size*.8)
  }
  if (!sprites.dying(actor.id) && actor.hp<actor.ht) {ctx.fillStyle='#371a1b';ctx.fillRect(x+size*.15,y-3*scale,size*.7,2*scale);ctx.fillStyle='#d97462';ctx.fillRect(x+size*.15,y-3*scale,size*.7*Math.max(0,actor.hp/actor.ht),2*scale)}
   if(actor.charging){ctx.strokeStyle='#ffaf52';ctx.lineWidth=2*scale;ctx.strokeRect(x,y,size,size)}
   ctx.restore()
 }
 scene.visuals.vegetation.forEach((frame,cell)=>drawTile(images[GRASS_PATH],frame,4,cell))
 for (const trap of scene.traps ?? []) drawTile(images[TERRAIN_FEATURES_ATLAS], trap.frame, 16, trap.cell)
 scene.visuals.walls.forEach((frame,cell)=>drawTile(atlas,frame,16,cell))
 // RatKingRoom StatueOverhang: frame 2 one tile above each CUSTOM_DECO statue.
 if (ratKing) for (const tile of scene.customTiles ?? []) {
   if (tile.kind !== 'rat-king-deco') continue
   for (let yy = tile.top; yy < tile.top + tile.height; yy++) for (let xx = tile.left; xx < tile.left + tile.width; xx++) {
     const cell = xx + yy * scene.width
     if (yy <= 0 || !scene.tiles[cell] || scene.tiles[cell]!.terrain !== 23) continue
     if (!scene.tiles[cell - scene.width]) continue
     ctx.drawImage(ratKing, 2 * 16, 0, 16, 16, ox + xx * size, oy + (yy - 1) * size, size, size)
   }
 }
 scene.tiles.forEach((tile,cell)=>{
  if (!tile) return
  const x=ox+cell%scene.width*size,y=oy+Math.floor(cell/scene.width)*size
  if (tile.wallFog) {
   tile.wallFog.forEach((shade,half)=>{if(shade){ctx.fillStyle=shade===3?'#080e13':shade===1?'#080d16aa':'#17304cbb';ctx.fillRect(x+half*size/2,y,size/2,size)}})
  } else if (tile.visibility !== 'visible') { ctx.fillStyle=tile.visibility==='visited'?'#080d16aa':'#17304cbb';ctx.fillRect(x,y,size,size) }
  if (props.grid) { ctx.strokeStyle='#94a6ae30';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,size-1,size-1) }
 })
 if(props.selected!==null && scene.tiles[props.selected]) {
  const sx=ox+props.selected%scene.width*size,sy=oy+Math.floor(props.selected/scene.width)*size
  if(props.targeting){
   ctx.fillStyle='#e8d39822';ctx.fillRect(sx,sy,size,size)
   ctx.strokeStyle='#f4e4b0';ctx.lineWidth=3*scale;ctx.strokeRect(sx+scale,sy+scale,size-2*scale,size-2*scale)
   ctx.strokeStyle='#f4e4b0';ctx.lineWidth=2*scale
   const arm=Math.max(3*scale,size*.22)
   ctx.beginPath();ctx.moveTo(sx+size/2-arm,sy+size/2);ctx.lineTo(sx+size/2+arm,sy+size/2);ctx.moveTo(sx+size/2,sy+size/2-arm);ctx.lineTo(sx+size/2,sy+size/2+arm);ctx.stroke()
  } else { ctx.strokeStyle='#e8d398';ctx.lineWidth=2*scale;ctx.strokeRect(sx+scale,sy+scale,size-2*scale,size-2*scale) }
 }
 // `MissileSprite` lives in the world sprite group: above tiles, fog and actors.
 missiles.draw(ctx, scene, ox, oy, size, scale, now, icon => images[icon.url])
 effects.draw(ctx, ox, oy, size, scale, now)
 deathRays.draw(ctx, scene, ox, oy, size, scale, now, images[ALERT_PATH])
 lightning.draw(ctx, scene, ox, oy, size, scale, now, images[ALERT_PATH])
 combat.draw(ctx, ox, oy, size, scale, now)
 bursts.draw(ctx, ox, oy, size, scale, now)
 blastWaves.draw(ctx, scene, ox, oy, size, now, images[ALERT_PATH])
 alerts.draw(ctx, scene, ox, oy, size, scale, now, images[ALERT_PATH])
 floating.draw(ctx, scene, ox, oy, size, scale, now, images[TEXT_ICONS_PATH])
 ctx.restore()
 // The flash is a screen-space overlay (`GameScene.flash` draws on the UI
 // camera), so it stays outside the shaken world transform.
 screenFlash.draw(ctx, el.width, el.height, now)
}
function cellAt(e: PointerEvent): number | null {
 const el = canvas.value, s = props.scene
 if (!el || !s) return null
 const r = el.getBoundingClientRect()
 const x = Math.floor(((e.clientX - r.left) * el.width / r.width - ox) / (16 * scale))
 const y = Math.floor(((e.clientY - r.top) * el.height / r.height - oy) / (16 * scale))
 if (x < 0 || y < 0 || x >= s.width || y >= s.height) return null
 return x + y * s.width
}
function clearLongPress(){if(longPressTimer!==undefined){clearTimeout(longPressTimer);longPressTimer=undefined}longPressCell=null}
/** GameScene right-click examine / mobile long-press: open the info window only. */
function scheduleLongPress(cell: number | null){
 clearLongPress()
 if(cell===null)return
 longPressCell=cell
 longPressTimer=setTimeout(()=>{
  longPressTimer=undefined
  if(longPressCell!==cell)return
  longPressFired=true
  emit('inspect',cell)
 },LONG_PRESS_MS)
}
function contextMenu(e: MouseEvent){
 e.preventDefault()
 clearLongPress()
 const cell=cellAt(e as unknown as PointerEvent)
 if(cell!==null)emit('inspect',cell)
}
function down(e: PointerEvent) {
 (host.value?.closest('[data-testid="game-root"]') as HTMLElement | null)?.focus()
 if (e.pointerType === 'mouse' && e.button !== 0) return
 pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
 canvas.value?.setPointerCapture(e.pointerId)
 emit('hover', cellAt(e))
 if (pointers.size === 1) {
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, ox, oy, moved: false }
  pinched = false
  scheduleLongPress(cellAt(e))
 } else if (pointers.size === 2) {
  clearLongPress()
  pointer = null
  pinched = true
  const pair = [...pointers.values()]
  const a = pair[0]!, b = pair[1]!
  pinch = { distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), zoom, ox, oy, midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 }
 }
}
function move(e: PointerEvent) {
 if (!pointers.has(e.pointerId)) { emit('hover', cellAt(e)); return }
 pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
 if (pointers.size >= 2 && pinch) {
  clearLongPress()
  const dpr = devicePixelRatio || 1
  const pair = [...pointers.values()]
  const a = pair[0]!, b = pair[1]!
  const distance = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y))
  const nextZoom = Math.round(Math.max(1, Math.min(6, pinch.zoom * distance / pinch.distance)) * 1000) / 1000
  const startSize = 16 * Math.max(1, Math.round(pinch.zoom * dpr))
  const nextSize = 16 * Math.max(1, Math.round(nextZoom * dpr))
  const midX = (a.x + b.x) / 2 * dpr, midY = (a.y + b.y) / 2 * dpr
  // Keep the world point under the pinch midpoint fixed while scaling.
  ox = midX - (pinch.midX * dpr - pinch.ox) / startSize * nextSize
  oy = midY - (pinch.midY * dpr - pinch.oy) / startSize * nextSize
  zoom = nextZoom
  follow = false
  draw()
  return
 }
 if (!pointer || pointer.id !== e.pointerId) return
 const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y
 if (Math.hypot(dx, dy) > 8) { pointer.moved = true; clearLongPress() }
 if (pointer.moved) { follow = false; ox = pointer.ox + dx * (devicePixelRatio || 1); oy = pointer.oy + dy * (devicePixelRatio || 1); draw() }
}
function wheel(e: WheelEvent) {
 e.preventDefault()
 const el = canvas.value
 if (!el) return
 const dpr = devicePixelRatio || 1
 const rect = el.getBoundingClientRect()
 const cx = (e.clientX - rect.left) * el.width / rect.width
 const cy = (e.clientY - rect.top) * el.height / rect.height
 const nextZoom = Math.max(1, Math.min(6, zoom * Math.exp(-e.deltaY * 0.0015)))
 if (nextZoom === zoom) return
 const startSize = 16 * Math.max(1, Math.round(zoom * dpr))
 const nextSize = 16 * Math.max(1, Math.round(nextZoom * dpr))
 ox = cx - (cx - ox) / startSize * nextSize
 oy = cy - (cy - oy) / startSize * nextSize
 zoom = nextZoom
 follow = false
 draw()
}
function up(e: PointerEvent) {
 pointers.delete(e.pointerId)
 if (pointers.size < 2) pinch = null
 const longPressed = longPressFired
 longPressFired = false
 clearLongPress()
 if (pointers.size === 0) {
  const p = pointer
  pointer = null
  const suppress = pinched
  pinched = false
  if (!p || p.id !== e.pointerId || p.moved || suppress || longPressed) return
  const cell = cellAt(e)
  if (cell !== null) emit('cell', cell)
  return
 }
 // A pinch ends with one finger still down; don't turn that into a drag/click.
 pointer = null
 pinched = true
}
function resetPointer(){clearLongPress();longPressFired=false;pointers.clear();pinch=null;pinched=false;pointer=null}
function loadAsset(key: string, src: string) {
 const image = new Image()
 image.onload = () => { images[key] = image; draw() }
 image.onerror = () => { degraded.value = true; emit('error', t('ui.assetMissing',{key})); draw() }
 image.src = src
}
onMounted(()=>{ observer=new ResizeObserver(draw);if(host.value)observer.observe(host.value);window.addEventListener('resize',draw);window.addEventListener('blur',resetPointer)
 const paths = new Set<string>([TILE_PATH, 'environment/tiles_prison.png', 'environment/tiles_caves.png', 'environment/tiles_city.png', 'environment/tiles_halls.png', WATER_PATH, 'environment/water1.png', 'environment/water2.png', 'environment/water3.png', 'environment/water4.png', GRASS_PATH, CARPET_PATH, WEAK_FLOOR_PATH, CAVES_QUEST_PATH, RAT_KING_PATH, ALERT_PATH, SPECKS_PATH, TEXT_ICONS_PATH, ...Object.values(SPRITE_SHEETS).map(sheet => sheet.path), TERRAIN_FEATURES_ATLAS])
 for (const path of paths) loadAsset(path, `${ASSET_BASE}${path}`)
 loadAsset(ITEMS_ATLAS_URL, ITEMS_ATLAS_URL); loadAsset(ITEM_ICONS_ATLAS_URL, ITEM_ICONS_ATLAS_URL)
 document.fonts?.load('9px PixelDungeon').then(draw).catch(() => {})
 if (typeof window.matchMedia === 'function') { motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)'); motionQuery.addEventListener('change', onMotionChange) }
 document.addEventListener('visibilitychange', onMotionChange)
  animStart = performance.now(); startHeapDrops(props.events ?? [], props.scene, animStart); sprites.update(props.scene, props.events ?? [], animStart, motionAllowed()); motion.update(props.scene, animStart, motionAllowed()); effects.update(props.scene, props.events ?? [], animStart, motionAllowed()); deathRays.update(props.scene, props.events ?? [], animStart, motionAllowed()); lightning.update(props.scene, props.events ?? [], animStart, motionAllowed()); missiles.update(props.scene, props.events ?? [], animStart, motionAllowed(), key => missileIcon(props.scene, key)); alerts.update(props.scene, props.events ?? [], animStart, motionAllowed()); combat.update(props.scene, props.events ?? [], animStart, motionAllowed()); bursts.update(props.scene, props.events ?? [], animStart, motionAllowed()); blastWaves.update(props.scene, props.events ?? [], animStart, motionAllowed()); floating.update(props.scene, props.events ?? [], animStart, motionAllowed()); screenFlash.update(props.scene, props.events ?? [], animStart, motionAllowed()); screenShake.update(props.scene, props.events ?? [], animStart, motionAllowed()); draw(); startAnimation()
})
onBeforeUnmount(()=>{ clearLongPress(); stopAnimation(); motion.reset(); sprites.reset(); effects.reset(); deathRays.reset(); lightning.reset(); missiles.reset(); alerts.reset(); combat.reset(); bursts.reset(); floating.reset(); audio.reset(); screenFlash.reset(); screenShake.reset(); document.removeEventListener('visibilitychange', onMotionChange); observer?.disconnect();window.removeEventListener('resize',draw);window.removeEventListener('blur',resetPointer);motionQuery?.removeEventListener('change',onMotionChange) })
watch(()=>[props.scene,props.selected,props.grid],()=>{startHeapDrops(props.events ?? [],props.scene,performance.now());draw()},{flush:'post'})
watch(()=>props.scene?.id,()=>{heapDropStart.clear();follow=true;needsFit=true;screenFlash.reset();screenShake.reset();bursts.reset();missiles.reset();draw()},{flush:'post'})
watch(()=>[props.scene,props.events] as const,([scene,events])=>{ audio.update(events ?? [], heroActorId(scene), typeIdLookup(scene)); startHeapDrops(events ?? [], scene, performance.now()); sprites.update(scene, events ?? [], performance.now(), motionAllowed()); motion.update(scene, performance.now(), motionAllowed()); effects.update(scene, events ?? [], performance.now(), motionAllowed()); deathRays.update(scene, events ?? [], performance.now(), motionAllowed()); lightning.update(scene, events ?? [], performance.now(), motionAllowed()); missiles.update(scene, events ?? [], performance.now(), motionAllowed(), key => missileIcon(scene, key)); alerts.update(scene, events ?? [], performance.now(), motionAllowed()); combat.update(scene, events ?? [], performance.now(), motionAllowed()); bursts.update(scene, events ?? [], performance.now(), motionAllowed()); floating.update(scene, events ?? [], performance.now(), motionAllowed()); screenFlash.update(scene, events ?? [], performance.now(), motionAllowed()); screenShake.reset(); screenShake.update(scene, events ?? [], performance.now(), motionAllowed()); if(!scene){stopAnimation();draw()} else { startAnimation(); draw() } },{flush:'post'})
watch(()=>props.motion,onMotionChange)
defineExpose({recenter, fitToContent})
</script>
<template><div comp-name="DungeonStage" class="dungeon-stage" data-testid="dungeon-stage" ref="host"><canvas ref="canvas" data-testid="dungeon-canvas" :aria-label="t('ui.canvasAria')" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="resetPointer" @contextmenu.prevent="contextMenu" @wheel.prevent="wheel"/><span v-if="degraded" class="asset-notice" data-testid="asset-notice">{{ t('ui.assetDegraded') }}</span></div></template>
<style scoped>.dungeon-stage{position:relative;width:100%;height:100%;min-height:180px;overflow:hidden;background:#080e13}canvas{display:block;width:100%;height:100%;touch-action:none;image-rendering:pixelated}.asset-notice{position:absolute;left:10px;top:10px;color:#edc38a;background:#231f19;padding:5px;font-size:12px}
</style>
