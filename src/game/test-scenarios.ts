/*
 * Fixed manual-test scenarios. These are explicit QA fixtures, not normal
 * gameplay content: they are loaded directly (like a save) so testers can
 * inspect detection/pathing/shop/alchemy on known maps without fighting
 * procedural generation. The engine still builds and validates the same
 * WorldState and uses the real shop-stock generator.
 */
import type { ContentId, Depth, HazardState, HeroClass, ItemState, LevelId, MapState, MobState } from './contracts'
import type { EngineDependencies, GeneratedFloor } from './engine'
import type { ItemContentId } from './content'
import { generateShopStock } from './shop'
import { Terrain, TerrainFlag, terrainFlags } from './terrain'
import type { GameRandom } from './random'

export type TestScenarioId = 'test1' | 'test2' | 'test3' | 'test4' | 'test5' | 'test6' | 'test7'

export interface TestScenarioMob {
  readonly typeId: ContentId
  readonly x: number
  readonly y: number
  readonly note?: string
}

export interface TestScenarioItem {
  readonly typeId: ItemContentId
  readonly quantity: number
  /** Defaults to identified so most fixtures are readable; set false to test identification. */
  readonly identified?: boolean
}

export interface TestScenarioDefinition {
  readonly id: TestScenarioId
  readonly name: string
  readonly description: string
  readonly seed: string
  readonly heroClass: HeroClass
  readonly levelDepth: Depth
  readonly layout: readonly string[]
  readonly hero: readonly [number, number]
  readonly mobs: readonly TestScenarioMob[]
  /** Extra starting inventory gear; the normal class kit is still created. */
  readonly startingItems?: readonly TestScenarioItem[]
  readonly startingGold?: number
  readonly alchemyEnergy?: number
  readonly shopDepth?: number
  /** Fixed blob/hazard cells for visual QA. */
  readonly hazardPatches?: readonly {
    readonly kind: HazardState['kind']
    readonly left: number
    readonly top: number
    readonly width: number
    readonly height: number
    readonly intensity?: number
  }[]
  /** Floor heaps of unidentified potions/scrolls/rings for appearance QA. */
  readonly showcaseAppearanceItems?: boolean
}

export const TEST_SCENARIOS: readonly TestScenarioDefinition[] = Object.freeze([
  Object.freeze({
    id: 'test1' as const,
    name: 'test1 · 空房间（索敌）',
    description: '5×5 空房间，无内部障碍；英雄在中央，左上角放一只睡眠的啮齿小鼠，用于测试视野、索敌与直线追击。',
    seed: '1001',
    heroClass: 'warrior' as const,
    levelDepth: 1 as Depth,
    layout: Object.freeze([
      '#######',
      '#.....#',
      '#.....#',
      '#.....#',
      '#.....#',
      '#.....#',
      '#######',
    ]),
    hero: Object.freeze([3, 3] as const),
    mobs: Object.freeze([Object.freeze({ typeId: 'mob:rat' as ContentId, x: 1, y: 1, note: '索敌目标（睡眠）' })]),
  }),
  Object.freeze({
    id: 'test2' as const,
    name: 'test2 · 迷宫',
    description: '11×11 固定迷宫；英雄从左下角进入，右上角放一只啮齿小鼠，用于测试寻路、卡位与视野遮挡。',
    seed: '1002',
    heroClass: 'warrior' as const,
    levelDepth: 1 as Depth,
    layout: Object.freeze([
      '###########',
      '#.........#',
      '#.###.###.#',
      '#.#...#...#',
      '#.#.#.#.#.#',
      '#...#.#...#',
      '###.#.#.#.#',
      '#...#...#.#',
      '#.#####.#.#',
      '#.........#',
      '###########',
    ]),
    hero: Object.freeze([1, 9] as const),
    mobs: Object.freeze([Object.freeze({ typeId: 'mob:rat' as ContentId, x: 9, y: 1, note: '迷宫目标（睡眠）' })]),
  }),
  Object.freeze({
    id: 'test3' as const,
    name: 'test3 · 商店房（真实库存）',
    description: '一个起始房间 + 一间商店房，中间用门连接；商店库存使用真实第 6 层 generateShopStock，含店主与 FOR_SALE 货架。',
    seed: '1003',
    heroClass: 'warrior' as const,
    levelDepth: 6 as Depth,
    shopDepth: 6,
    layout: Object.freeze([
      '###############',
      '#.....#.......#',
      '#.....#.......#',
      '#.....#.......#',
      '#.....o.......#',
      '#.....#.......#',
      '#.....#.......#',
      '#.....#.......#',
      '###############',
    ]),
    hero: Object.freeze([5, 4] as const),
    mobs: Object.freeze([]),
    startingGold: 300,
    startingItems: Object.freeze([
      Object.freeze({ typeId: 'item:potion-of-healing' as ItemContentId, quantity: 2 }),
      Object.freeze({ typeId: 'item:scroll-of-upgrade' as ItemContentId, quantity: 1 }),
      Object.freeze({ typeId: 'item:leather-armor' as ItemContentId, quantity: 1 }),
      Object.freeze({ typeId: 'item:dagger' as ItemContentId, quantity: 1 }),
    ]),
  }),
  Object.freeze({
    id: 'test4' as const,
    name: 'test4 · 炼金房（真实炼金台）',
    description: '一个起始房间 + 一间炼金房，中间用门连接；炼金房内有真实 ALCHEMY 地形与初始炼金能量/材料。',
    seed: '1004',
    heroClass: 'warrior' as const,
    levelDepth: 1 as Depth,
    layout: Object.freeze([
      '###############',
      '#.....#.......#',
      '#.....#.......#',
      '#.....#.......#',
      '#.....o.A.....#',
      '#.....#.......#',
      '#.....#.......#',
      '#.....#.......#',
      '###############',
    ]),
    hero: Object.freeze([5, 4] as const),
    mobs: Object.freeze([]),
    alchemyEnergy: 3,
    startingItems: Object.freeze([
      Object.freeze({ typeId: 'item:mystery-meat' as ItemContentId, quantity: 3 }),
      Object.freeze({ typeId: 'item:potion-of-healing' as ItemContentId, quantity: 1 }),
      Object.freeze({ typeId: 'item:leather-armor' as ItemContentId, quantity: 1 }),
    ]),
  }),
  Object.freeze({
    id: 'test5' as const,
    name: 'test5 · 气体与物品外观展示场',
    description: '固定展示场：上排是未鉴定药水/卷轴/戒指外观，场中摆放毒气、腐蚀、麻痹、幻惑、电击、火焰与蛛网，用于核对 Blob 粒子和 ItemSprite。',
    seed: '1005',
    heroClass: 'warrior' as const,
    levelDepth: 1 as Depth,
    layout: Object.freeze([
      '#################',
      '#...............#',
      '#...............#',
      '#...............#',
      '#...............#',
      '#...............#',
      '#...............#',
      '#...............#',
      '#...............#',
      '#...............#',
      '#################',
    ]),
    hero: Object.freeze([8, 9] as const),
    mobs: Object.freeze([]),
    showcaseAppearanceItems: true,
    hazardPatches: Object.freeze([
      Object.freeze({ kind: 'toxic-gas' as const, left: 2, top: 2, width: 3, height: 2 }),
      Object.freeze({ kind: 'corrosive-gas' as const, left: 8, top: 2, width: 3, height: 2 }),
      Object.freeze({ kind: 'confusion-gas' as const, left: 14, top: 2, width: 2, height: 2 }),
      Object.freeze({ kind: 'paralytic-gas' as const, left: 2, top: 5, width: 3, height: 2 }),
      Object.freeze({ kind: 'electricity' as const, left: 8, top: 5, width: 3, height: 2 }),
      Object.freeze({ kind: 'fire' as const, left: 2, top: 7, width: 3, height: 2, intensity: 5 }),
      Object.freeze({ kind: 'web' as const, left: 8, top: 7, width: 3, height: 2 }),
    ]),
  }),
  Object.freeze({
    id: 'test6' as const,
    name: 'test6 · 门与走廊',
    description: '固定小走廊，中间一扇关闭的门；用于验证开门、离门后自动关闭以及门上有物品时不关闭。',
    seed: '1006',
    heroClass: 'warrior' as const,
    levelDepth: 1 as Depth,
    layout: Object.freeze([
      '#######',
      '#..#..#',
      '#..D..#',
      '#..#..#',
      '#######',
    ]),
    hero: Object.freeze([1, 2] as const),
    mobs: Object.freeze([]),
  }),
  Object.freeze({
    id: 'test7' as const,
    name: 'test7 · 注魔秘卷（附魔/刻印）',
    description: '空房间内携带 1 张未鉴定 + 2 张已鉴定的注魔秘卷、短剑与皮甲；用于验证附魔目标选择、三选一附魔/刻印、取消警告与已鉴定卷轴免费取消。',
    seed: '1007',
    heroClass: 'warrior' as const,
    levelDepth: 1 as Depth,
    layout: Object.freeze([
      '#######',
      '#.....#',
      '#.....#',
      '#.....#',
      '#.....#',
      '#.....#',
      '#######',
    ]),
    hero: Object.freeze([3, 3] as const),
    mobs: Object.freeze([]),
    startingItems: Object.freeze([
      Object.freeze({ typeId: 'item:scroll-of-enchantment' as ItemContentId, quantity: 1, identified: false }),
      Object.freeze({ typeId: 'item:scroll-of-enchantment' as ItemContentId, quantity: 2, identified: true }),
      Object.freeze({ typeId: 'item:shortsword' as ItemContentId, quantity: 1 }),
      Object.freeze({ typeId: 'item:leather-armor' as ItemContentId, quantity: 1 }),
    ]),
  }),
])

export function testScenario(id: string): TestScenarioDefinition {
  const scenario = TEST_SCENARIOS.find(entry => entry.id === id)
  if (!scenario) throw new Error(`Unknown test scenario: ${id}`)
  return scenario
}

/** Build the fixed map, shop stock and actors; hero creation stays in the engine. */
export function buildTestScenarioFloor(scenario: TestScenarioDefinition, dep: Pick<EngineDependencies, 'createMob' | 'createItem'>, random: GameRandom): GeneratedFloor {
  const layout = scenario.layout
  const height = layout.length
  const width = layout[0]?.length ?? 0
  if (height === 0 || width === 0 || layout.some(row => row.length !== width)) {
    throw new Error(`Scenario ${scenario.id} has a ragged layout`)
  }
  const terrain: number[] = []
  const passable: boolean[] = []
  const solid: boolean[] = []
  const water: boolean[] = []
  const pit: boolean[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = layout[y]![x]!
      if (ch !== '#' && ch !== '.' && ch !== 'o' && ch !== 'D' && ch !== 'A') throw new Error(`Scenario ${scenario.id} has unknown tile ${ch}`)
      const code = ch === '#' ? Terrain.WALL : ch === 'o' ? Terrain.OPEN_DOOR : ch === 'D' ? Terrain.DOOR : ch === 'A' ? Terrain.ALCHEMY : Terrain.EMPTY
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1
      const flags = terrainFlags(code)
      terrain.push(code)
      passable.push(!border && !!(flags & TerrainFlag.PASSABLE))
      solid.push(border || !!(flags & TerrainFlag.SOLID))
      water.push(!!(flags & TerrainFlag.LIQUID))
      pit.push(!!(flags & TerrainFlag.PIT))
    }
  }
  const map: MapState = {
    id: `level:scenario:${scenario.id}` as LevelId,
    typeId: 'level:sewer' as ContentId,
    depth: scenario.levelDepth,
    tileset: scenario.levelDepth >= 6 ? 'prison' : 'sewer',
    branch: 0,
    width,
    height,
    terrain,
    passable,
    solid,
    water,
    pit,
    heroFov: new Array(width * height).fill(false),
    visited: new Array(width * height).fill(true),
    mapped: new Array(width * height).fill(true),
    locked: false,
    transitions: [],
    heaps: [],
    mobIds: [],
    components: [],
  }
  const mobs: MobState[] = []
  let nextActorId = 2
  let nextItemSequence = 1
  const items: ItemState[] = []
  const addMob = (typeId: ContentId, cell: number): void => {
    if (!passable[cell]) throw new Error(`Scenario ${scenario.id} mob spawn is not passable`)
    const mob = dep.createMob(typeId, nextActorId++, map, cell)
    mobs.push(mob)
    ;(map.mobIds as number[]).push(mob.id)
  }
  for (const spawn of scenario.mobs) addMob(spawn.typeId, spawn.y * width + spawn.x)

  if (scenario.shopDepth !== undefined) {
    addMob('mob:shopkeeper' as ContentId, 10 + 4 * width)
    const stock = generateShopStock(scenario.shopDepth, random)
    const spots: Array<readonly [number, number]> = [
      [8, 1], [9, 1], [10, 1], [11, 1], [12, 1], [13, 1],
      [13, 2], [13, 3], [12, 2], [12, 3], [12, 5], [12, 6],
      [11, 7], [10, 7], [9, 7], [8, 7],
      [8, 6], [8, 5], [8, 3], [8, 2],
    ]
    for (let index = 0; index < stock.length; index++) {
      const spot = spots[index]
      if (!spot) throw new Error(`Scenario ${scenario.id} has too little shop space`)
      const cell = spot[0] + spot[1] * width
      const entry = stock[index]!
      const item = dep.createItem(entry.typeId, `item:${nextItemSequence++}`, { kind: 'heap', levelId: map.id, cell }, entry.quantity, {
        level: entry.level, cursed: entry.cursed,
        ...(entry.identified === undefined ? {} : { identified: entry.identified }),
        ...(entry.cursedKnown === undefined ? {} : { cursedKnown: entry.cursedKnown }),
      })
      items.push(item)
      ;(map.heaps as unknown as Array<{ cell: number; type: string; seen: boolean; itemIds: string[]; components: [] }>).push({ cell, type: 'for_sale', seen: false, itemIds: [item.id], components: [] })
    }
  }

  if (scenario.hazardPatches?.length) {
    const hazards: HazardState[] = []
    for (const patch of scenario.hazardPatches) {
      const cells: number[] = []
      for (let y = patch.top; y < patch.top + patch.height; y++) {
        for (let x = patch.left; x < patch.left + patch.width; x++) {
          const cell = x + y * width
          if (x < 0 || x >= width || y < 0 || y >= height) throw new Error(`Scenario ${scenario.id} has an out-of-bounds hazard patch`)
          if (!passable[cell]) throw new Error(`Scenario ${scenario.id} hazard patch covers an impassable cell`)
          cells.push(cell)
        }
      }
      if (cells.length === 0) continue
      hazards.push({
        id: nextActorId++, kind: patch.kind, levelId: map.id, cells, turns: 999, lastTick: 0,
        ...(patch.kind === 'fire' ? { intensity: cells.map(() => patch.intensity ?? 5) } : {}),
      })
    }
    ;(map as MapState & { hazards?: readonly HazardState[] }).hazards = hazards
  }

  if (scenario.showcaseAppearanceItems) {
    const showcase: readonly ItemContentId[] = [
      'item:potion-of-healing', 'item:potion-of-strength', 'item:potion-of-frost', 'item:potion-of-toxic-gas',
      'item:scroll-of-identify', 'item:scroll-of-upgrade', 'item:scroll-of-teleportation', 'item:scroll-of-magic-mapping',
      'item:ring-of-might', 'item:ring-of-accuracy', 'item:ring-of-haste', 'item:ring-of-wealth',
    ]
    showcase.forEach((typeId, index) => {
      const cell = (index + 1) + 4 * width
      if (!passable[cell]) throw new Error(`Scenario ${scenario.id} showcase item cell is impassable`)
      const item = dep.createItem(typeId, `item:${nextItemSequence++}`, { kind: 'heap', levelId: map.id, cell }, 1, { identified: false })
      items.push(item)
      ;(map.heaps as unknown as Array<{ cell: number; type: string; seen: boolean; itemIds: string[]; components: [] }>).push({ cell, type: 'heap', seen: false, itemIds: [item.id], components: [] })
    })
  }

  const hero = scenario.hero
  if (!hero) throw new Error(`Scenario ${scenario.id} has no hero spawn`)
  const entryCell = hero[1] * width + hero[0]
  if (!passable[entryCell]) throw new Error(`Scenario ${scenario.id} hero spawn is not passable`)
  return { map, mobs, items, entryCell, nextActorId, nextItemSequence }
}
