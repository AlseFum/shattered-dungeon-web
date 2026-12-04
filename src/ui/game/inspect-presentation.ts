/*
 * Read-only projection for the Web WndInfoItem/WndInfoMob/WndInfoPlant/
 * WndInfoCell/WndInfoTrap windows.
 *
 * Pinned upstream sources (57a4e06a4caf162446d1c28caa7983f0493fecf0):
 *   scenes/GameScene.java examineCell()/examineObject()/defaultCellListener
 *   windows/WndInfoItem.java, WndInfoMob.java, WndInfoPlant.java, WndInfoCell.java
 *   windows/WndInfoTrap.java, ui/IconTitle.java
 *
 * It only reads WorldState/GameSceneVM and builds display data. It never
 * dispatches a command, consumes RNG, or mutates the authoritative state.
 */
import type {
  HeroClass,
  ItemState,
  MapState,
  MobState,
  WorldState,
} from '../../game/contracts'
import { ITEM_DEFINITIONS_BY_ID, MOB_DEFINITIONS_BY_ID, type ItemDefinition } from '../../game/content'
import { Terrain } from '../../game/terrain'
import { heroClassName } from './i18n'
import {
  SPRITE_SHEETS,
  spriteFrameRect,
  tileFrames,
  type GameSceneVM,
  type SceneActor,
  type SceneHeap,
} from '../../renderer/game/scene'
import { trapFrame } from '../../renderer/game/trap-visuals'
import { buffView, type BuffView } from './buff-presentation'
import { contentDescription } from './content-descriptions'
import { messageMarkupToHtml } from './messages'
import { itemPresentation } from './presentation'
import { itemStatLines } from './item-stats'
import { plantInfo } from './plant-info'
import { EMPTY_CELL_DESCRIPTION, hazardDescription, hazardName, terrainText } from './terrain-info'
import { trapInfo } from './trap-info'
import { trinketStatsText } from './trinket-stats'
import { pinCushionStuckCount } from '../../game/pin-cushion'

const ASSET_BASE = `${import.meta.env.BASE_URL}assets/`
const TERRAIN_FEATURES_ATLAS = 'environment/terrain_features.png'
const TILESET_ATLAS: Readonly<Record<string, string>> = Object.freeze({
  sewer: 'environment/tiles_sewers.png',
  prison: 'environment/tiles_prison.png',
  caves: 'environment/tiles_caves.png',
  city: 'environment/tiles_city.png',
  halls: 'environment/tiles_halls.png',
})
const WATER_ATLAS: Readonly<Record<string, string>> = Object.freeze({
  sewer: 'environment/water0.png',
  prison: 'environment/water1.png',
  caves: 'environment/water2.png',
  city: 'environment/water3.png',
  halls: 'environment/water4.png',
})

export interface InspectStat {
  readonly label: string
  readonly value: string
}

export type InspectIcon =
  | { readonly kind: 'item'; readonly item: ItemState }
  | { readonly kind: 'hero'; readonly heroClass: HeroClass }
  | {
      readonly kind: 'atlas'
      readonly url: string
      readonly sx: number
      readonly sy: number
      readonly sw: number
      readonly sh: number
      readonly sheetWidth: number
      readonly sheetHeight: number
    }

export type InspectObjectKind = 'item' | 'container' | 'mob' | 'plant' | 'trap' | 'hero' | 'cell'

export interface InspectObject {
  readonly id: string
  readonly kind: InspectObjectKind
  readonly title: string
  readonly category: string
  readonly description: string
  readonly icon: InspectIcon | null
  readonly stats: readonly InspectStat[]
  readonly hp?: { readonly hp: number; readonly ht: number; readonly shielding: number }
  readonly buffs?: readonly BuffView[]
}

export interface InspectView {
  readonly cell: number
  /** Upstream GameScene.choose_examine prompt when multiple objects share a cell. */
  readonly lead: string
  readonly objects: readonly InspectObject[]
}

export const MULTIPLE_EXAMINE_PROMPT = '这里引人注意的东西不止一件，你想检查哪个？'

const ALIGNMENT_NAMES: Readonly<Record<MobState['alignment'], string>> = Object.freeze({
  enemy: '敌对',
  ally: '友方',
  neutral: '中立',
})

const AI_NAMES: Readonly<Record<MobState['ai'], string>> = Object.freeze({
  sleeping: '沉睡',
  wandering: '游荡',
  investigating: '调查',
  hunting: '追猎',
  fleeing: '逃跑',
  passive: '被动',
})

const CONTAINER_NAMES: Readonly<Record<string, string>> = Object.freeze({
  chest: '箱子',
  'locked-chest': '上锁的箱子',
  'crystal-chest': '水晶箱子',
  'locking-chest': '上锁的箱子',
  remains: '残骸',
  'skeletal-remains': '骸骨',
  tomb: '墓碑',
  bones: '骸骨',
})

function atlasFromFrame(path: string, frame: number, sheetWidth = 256, sheetHeight = 256, columns = 16): InspectIcon | null {
  if (frame < 0) return null
  return {
    kind: 'atlas',
    url: `${ASSET_BASE}${path}`,
    sx: (frame % columns) * 16,
    sy: Math.floor(frame / columns) * 16,
    sw: 16,
    sh: 16,
    sheetWidth,
    sheetHeight,
  }
}

function atlasFromItemIcon(icon: { readonly url: string; readonly sx: number; readonly sy: number; readonly sw: number; readonly sh: number }): InspectIcon {
  const icons = icon.url.includes('item_icons')
  return {
    kind: 'atlas',
    url: icon.url,
    sx: icon.sx,
    sy: icon.sy,
    sw: icon.sw,
    sh: icon.sh,
    sheetWidth: icons ? 128 : 256,
    sheetHeight: icons ? 64 : 512,
  }
}

function atlasFromWater(map: MapState | undefined): InspectIcon | null {
  const path = WATER_ATLAS[map?.tileset ?? 'sewer'] ?? WATER_ATLAS.sewer!
  return {
    kind: 'atlas',
    url: `${ASSET_BASE}${path}`,
    sx: 0,
    sy: 0,
    sw: 16,
    sh: 16,
    sheetWidth: 32,
    sheetHeight: 32,
  }
}

function spriteIcon(actor: SceneActor): InspectIcon | null {
  if (actor.sprite === 'other') return null
  const sheet = SPRITE_SHEETS[actor.sprite]
  if (!sheet) return null
  const rect = spriteFrameRect(sheet, sheet.idle[0] ?? 0, actor.tier ?? 0)
  return {
    kind: 'atlas',
    url: `${ASSET_BASE}${sheet.path}`,
    ...rect,
    sheetWidth: sheet.sheetWidth,
    sheetHeight: sheet.sheetHeight,
  }
}

function itemDefinition(item: ItemState): ItemDefinition | undefined {
  return ITEM_DEFINITIONS_BY_ID.get(item.typeId) as ItemDefinition | undefined
}

function artifactCharge(item: ItemState): number | null {
  const definition = itemDefinition(item)
  if (!definition?.artifact) return null
  const part = item.components.find(component => component.typeId === 'content:artifact')
  return part ? Number(part.data.charge) || 0 : 0
}

function wandChargeMax(item: ItemState): number | null {
  const definition = itemDefinition(item)
  if (!definition?.wand) return null
  return Math.min(definition.wand.initialCharges + Math.max(0, item.level), 10)
}

function itemStats(item: ItemState, heap?: SceneHeap): InspectStat[] {
  const presentation = itemPresentation(item)
  const stats: InspectStat[] = [
    { label: '类别', value: presentation.category },
    { label: '数量', value: String(item.quantity) },
  ]
  if (item.levelKnown && item.level !== 0) stats.push({ label: '等级', value: `${item.level > 0 ? '+' : ''}${item.level}` })
  if (item.cursedKnown) stats.push({ label: '诅咒', value: item.cursed ? '已诅咒' : '无诅咒' })
  if (item.identified) {
    for (const line of itemStatLines(item)) stats.push({ label: line.label, value: line.value })
    const wandMax = wandChargeMax(item)
    if (wandMax !== null) stats.push({ label: '充能', value: `${item.charges ?? 0}/${wandMax}` })
    const artifact = artifactCharge(item)
    if (artifact !== null) {
      const cap = itemDefinition(item)?.artifact?.chargeCap ?? 0
      stats.push({ label: '充能', value: `${artifact}/${cap}` })
    }
  }
  if (heap?.type === 'for_sale') stats.push({ label: '来源', value: '商店物品' })
  return stats
}

function itemDescription(item: ItemState, heroMaxHp: number): string {
  if (!item.identified) return '这件物品尚未鉴定，无法看清它的真实用途。'
  const base = contentDescription(item.typeId, item)
  // `Trinket.desc` appends `statsDesc()` for every trinket.
  if (itemDefinition(item)?.category === 'trinket') {
    const stats = trinketStatsText(item.typeId, item.level, heroMaxHp)
    if (stats) return `${base}\n\n${stats}`
  }
  return base
}

function heapItems(state: WorldState, heap: SceneHeap, level: MapState): readonly ItemState[] {
  const stateHeap = level.heaps.find(entry => entry.cell === heap.cell)
  if (!stateHeap) return []
  const byId = new Map(state.items.map(item => [item.id, item] as const))
  return stateHeap.itemIds.flatMap(id => {
    const item = byId.get(id)
    return item ? [item] : []
  })
}

function projectMobBuffs(state: WorldState, mob: MobState): readonly BuffView[] {
  const actors = new Map(state.actors.map(actor => [actor.id, actor] as const))
  const views: BuffView[] = []
  for (const id of mob.buffIds ?? []) {
    const actor = actors.get(id)
    if (!actor) continue
    const view = buffView(actor.typeId, {
      hungerLevel: null,
      shielding: mob.shielding,
      shieldCooldown: null,
      data: actor.components[0]?.data,
    })
    if (view) views.push({ ...view, id: String(id) })
  }
  return views
}

function mobObject(state: WorldState, actor: SceneActor, mob: MobState): InspectObject {
  const definition = MOB_DEFINITIONS_BY_ID.get(mob.typeId)
  const title = actor.name || definition?.displayName || '生物'
  const stats: InspectStat[] = [
    { label: '阵营', value: ALIGNMENT_NAMES[mob.alignment] ?? mob.alignment },
    { label: '状态', value: AI_NAMES[mob.ai] ?? mob.ai },
  ]
  if (mob.shielding > 0) stats.push({ label: '护盾', value: String(mob.shielding) })
  // `PinCushion.desc()` appends one line per stuck item; the Web projection
  // keeps a single read-only count instead of the item titles.
  const stuckDarts = pinCushionStuckCount(mob.pinCushion)
  if (stuckDarts > 0) stats.push({ label: '飞镖', value: `身上插着 ${stuckDarts} 支飞镖` })
  const buffs = projectMobBuffs(state, mob)
  // `Thief.description()` names the carried item while one is stolen.
  const carried = mob.carriedItemId === undefined ? undefined : state.items.find(entry => entry.id === mob.carriedItemId)
  return {
    id: `mob:${mob.id}`,
    kind: 'mob',
    title,
    category: '生物',
    description: contentDescription(
      mob.typeId, undefined, mob.ai === 'passive',
      carried ? itemPresentation(carried).name : undefined,
      mob,
    ),
    icon: spriteIcon(actor),
    stats,
    hp: { hp: mob.hp, ht: mob.ht, shielding: mob.shielding },
    ...(buffs.length ? { buffs } : {}),
  }
}

function itemObject(state: WorldState, item: ItemState, heap: SceneHeap, level: MapState): InspectObject {
  const all = heapItems(state, heap, level)
  const stats = itemStats(item, heap)
  if (all.length > 1) {
    stats.push({
      label: '堆叠',
      value: all.map(entry => `${itemPresentation(entry).name} ×${entry.quantity}`).join('、'),
    })
  }
  return {
    id: `item:${item.id}`,
    kind: 'item',
    title: itemPresentation(item).name,
    category: '物品',
    description: itemDescription(item, state.hero.ht),
    icon: { kind: 'item', item },
    stats,
  }
}

function containerObject(heap: SceneHeap): InspectObject {
  const title = CONTAINER_NAMES[heap.type] ?? '容器'
  return {
    id: `container:${heap.cell}:${heap.type}`,
    kind: 'container',
    title,
    category: '容器',
    description: `这里有一个${title}。`,
    icon: heap.icon ? atlasFromItemIcon(heap.icon) : null,
    stats: [],
  }
}

function plantObject(level: MapState, cell: number, warden: boolean): InspectObject | null {
  const plant = level.plants?.find(entry => entry.pos === cell)
  if (!plant) return null
  const info = plantInfo(plant.kind)
  const description = warden && info.wardenDescription
    ? `${info.description}\n\n${info.wardenDescription}`
    : info.description
  return {
    id: `plant:${plant.kind}:${cell}`,
    kind: 'plant',
    title: info.name,
    category: '植物',
    description,
    icon: atlasFromFrame(TERRAIN_FEATURES_ATLAS, info.image + 7 * 16),
    stats: [],
  }
}

function trapAt(level: MapState, cell: number): { readonly typeId: string; readonly active: boolean } | null {
  const component = level.components.find(entry => entry.typeId === 'engine:traps')
  const traps = component && Array.isArray(component.data.traps)
    ? component.data.traps as readonly { readonly cell?: unknown; readonly visible?: unknown; readonly typeId?: unknown; readonly active?: unknown }[]
    : []
  const trap = traps.find(entry => Number(entry.cell) === cell && entry.visible === true)
  if (!trap || typeof trap.typeId !== 'string') return null
  return { typeId: trap.typeId, active: trap.active === true }
}

function trapObject(trap: { readonly typeId: string; readonly active: boolean }, cell: number): InspectObject {
  const info = trapInfo(trap.typeId)
  const frame = trapFrame(trap.typeId, trap.active)
  return {
    id: `trap:${trap.typeId}:${cell}`,
    kind: 'trap',
    title: info?.name ?? '陷阱',
    category: '陷阱',
    description: info?.description ?? '这个陷阱尚未接入固定上游说明。',
    icon: frame === null ? null : atlasFromFrame(TERRAIN_FEATURES_ATLAS, frame),
    stats: [{ label: '状态', value: trap.active ? '已就绪' : '已触发' }],
  }
}

function heroObject(state: WorldState): InspectObject {
  const hero = state.hero
  return {
    id: `hero:${hero.id}`,
    kind: 'hero',
    title: `${heroClassName(hero.heroClass)} Lv.${hero.level}`,
    category: '英雄',
    description: '这是你。',
    icon: { kind: 'hero', heroClass: hero.heroClass },
    stats: [
      { label: '生命', value: `${hero.hp}/${hero.ht}` },
      { label: '力量', value: String(hero.strength) },
      { label: '金币', value: String(state.gold) },
      { label: '经验', value: String(hero.experience) },
    ],
    hp: { hp: hero.hp, ht: hero.ht, shielding: hero.shielding },
  }
}

function ratKingDecoObject(scene: GameSceneVM, cell: number): InspectObject | null {
  const rect = (scene.customTiles ?? []).find(tile => tile.kind === 'rat-king-deco')
  if (!rect) return null
  const x = cell % scene.width
  const y = Math.floor(cell / scene.width)
  if (x < rect.left || x >= rect.left + rect.width || y < rect.top || y >= rect.top + rect.height) return null
  const terrain = scene.tiles[cell]?.terrain
  const frame = terrain === Terrain.CUSTOM_DECO ? 0 : x === rect.left + 2 && y === rect.top + 2 ? 3 : -1
  if (frame < 0) return null
  return {
    id: `rat-king-deco:${cell}`,
    kind: 'cell',
    title: frame === 3 ? '皇家枕头' : '老鼠雕像',
    category: '场景',
    description: frame === 3
      ? '这个蓬松的紫色枕头或许对你来说太小了，但对世界上最受尊敬的老鼠来说非常适合。'
      : '一个看起来像鼠王的雕像，这是谁打造的？',
    icon: {
      kind: 'atlas',
      url: `${ASSET_BASE}environment/custom_tiles/rat_king_room.png`,
      // Statues use RatKingRoomDeco.image()'s frame(64, 0) examine art; the
      // pillow keeps its world frame.
      sx: (frame === 3 ? 3 : 4) * 16,
      sy: 0,
      sw: 16,
      sh: 16,
      sheetWidth: 128,
      sheetHeight: 16,
    },
    stats: [],
  }
}

function cellObject(_state: WorldState, scene: GameSceneVM, level: MapState, cell: number): InspectObject {
  const tile = scene.tiles[cell]
  const terrain = tile?.terrain ?? level.terrain[cell] ?? -1
  const text = terrainText(level, terrain)
  const hazards = (level.hazards ?? []).filter(hazard => hazard.cells.includes(cell))
  const descriptionParts: string[] = []
  if (level.water[cell]) descriptionParts.push(terrainText(level, Terrain.WATER).description)
  else if (text.description) descriptionParts.push(text.description)
  for (const hazard of hazards) {
    const line = hazardDescription(hazard.kind)
    if (line) descriptionParts.push(line)
  }
  const stats: InspectStat[] = [
    { label: '坐标', value: `${cell % level.width}, ${Math.floor(cell / level.width)}` },
    { label: '通行', value: level.passable[cell] ? '可通行' : '不可通行' },
    { label: '探索', value: level.visited[cell] ? '已探索' : level.mapped[cell] ? '已地图标记' : '未知' },
  ]
  if (hazards.length) stats.push({ label: '环境', value: hazards.map(hazard => hazardName(hazard.kind)).join('、') })
  const transition = level.transitions.find(entry => entry.cells.includes(cell))
  if (transition) stats.push({ label: '楼梯', value: transition.kind === 'entrance' ? '上行' : transition.kind === 'exit' ? '下行' : '分支' })
  let icon: InspectIcon | null
  if (level.water[cell]) icon = atlasFromWater(level)
  else if (level.pit[cell]) icon = atlasFromFrame(TILESET_ATLAS[level.tileset ?? 'sewer'] ?? TILESET_ATLAS.sewer!, tileFrames[Terrain.CHASM] ?? 24)
  else {
    const frame = scene.visuals.base[cell] ?? tileFrames[terrain] ?? -1
    icon = atlasFromFrame(TILESET_ATLAS[level.tileset ?? 'sewer'] ?? TILESET_ATLAS.sewer!, frame)
  }
  return {
    id: `cell:${cell}`,
    kind: 'cell',
    title: text.name,
    category: '地块',
    description: descriptionParts.length ? descriptionParts.join('\n\n') : EMPTY_CELL_DESCRIPTION,
    icon,
    stats,
  }
}

/**
 * Upstream GameScene.examineCell(): known cell -> at most one object window,
 * or the multi-object chooser. Returns null for an unseen/out-of-range cell.
 */
export function projectInspect(state: WorldState | null | undefined, scene: GameSceneVM | null | undefined, cell: number): InspectView | null {
  if (!state || !scene) return null
  const level = state.levels.find(entry => entry.id === state.currentLevelId)
  if (!level) return null
  if (!Number.isInteger(cell) || cell < 0 || cell >= level.terrain.length) return null
  const tile = scene.tiles[cell]
  if (!tile) return null

  const objects: InspectObject[] = []
  const actor = scene.actors.find(entry => entry.cell === cell && entry.id !== state.hero.id)
  const mob = actor ? state.mobs.find(entry => entry.id === actor.id) : undefined
  if (actor && mob && (tile.visibility === 'visible' || state.developer?.fullVision === true)) {
    objects.push(mobObject(state, actor, mob))
  }

  const heap = scene.heaps.find(entry => entry.cell === cell)
  if (heap) {
    const items = heapItems(state, heap, level)
    const item = items[0]
    if (item) objects.push(itemObject(state, item, heap, level))
    else if (!(heap.type === 'heap' || heap.type === 'for_sale')) objects.push(containerObject(heap))
  }

  if (level.plants?.some(entry => entry.pos === cell) && (tile.visibility === 'visible' || level.visited[cell])) {
    const plant = plantObject(level, cell, state.hero.subclass === 'warden')
    if (plant) objects.push(plant)
  }

  if (state.hero.pos === cell) objects.push(heroObject(state))

  const trap = trapAt(level, cell)
  if (trap) objects.push(trapObject(trap, cell))

  // `RatKingRoomDeco` name()/desc(): statue cells (CUSTOM_DECO) and the
  // central purple pillow under the Rat King.
  const deco = ratKingDecoObject(scene, cell)
  if (deco) objects.push(deco)

  if (!objects.length) objects.push(cellObject(state, scene, level, cell))
  return {
    cell,
    lead: objects.length > 1 ? MULTIPLE_EXAMINE_PROMPT : '',
    objects,
  }
}

/** Test/helper: the exact emphasis markup used by the description pane. */
export function inspectDescriptionHtml(text: string): string {
  return messageMarkupToHtml(text)
}
