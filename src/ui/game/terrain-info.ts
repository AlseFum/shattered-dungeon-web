/*
 * Pinned upstream Level.tileName()/tileDesc() and Blob.tileDesc() strings for
 * WndInfoCell. Source: levels/Level.java, assets/messages/levels/levels_zh.properties
 * and assets/messages/actors/actors_zh.properties at
 * 57a4e06a4caf162446d1c28caa7983f0493fecf0. Presentation data only.
 */
import type { MapState, HazardState } from '../../game/contracts'
import { Terrain } from '../../game/terrain'
import { hasMessage, messageRawText } from './messages'

export interface TerrainText {
  readonly name: string
  readonly description: string
}

const BASE_NAMES: Readonly<Record<number, string>> = Object.freeze({
  [Terrain.CHASM]: '深渊',
  [Terrain.EMPTY]: '地板',
  [Terrain.GRASS]: '草',
  [Terrain.WATER]: '水潭',
  [Terrain.WALL]: '墙壁',
  [Terrain.DOOR]: '关着的门',
  [Terrain.OPEN_DOOR]: '开着的门',
  [Terrain.ENTRANCE]: '楼层入口',
  [Terrain.ENTRANCE_SP]: '楼层入口',
  [Terrain.EXIT]: '楼层出口',
  [Terrain.EMBERS]: '余烬',
  [Terrain.FURROWED_GRASS]: '枯萎的植被',
  [Terrain.LOCKED_DOOR]: '锁着的门',
  [Terrain.HERO_LKD_DR]: '锁着的门',
  [Terrain.CRYSTAL_DOOR]: '水晶之门',
  [Terrain.PEDESTAL]: '基座',
  [Terrain.BARRICADE]: '路障',
  [Terrain.HIGH_GRASS]: '高草',
  [Terrain.LOCKED_EXIT]: '锁着的楼层出口',
  [Terrain.UNLOCKED_EXIT]: '开放的楼层出口',
  [Terrain.WELL]: '井',
  [Terrain.EMPTY_WELL]: '干涸的井',
  [Terrain.STATUE]: '雕像',
  [Terrain.STATUE_SP]: '雕像',
  [Terrain.INACTIVE_TRAP]: '已触发的陷阱',
  [Terrain.BOOKSHELF]: '书架',
  [Terrain.ALCHEMY]: '炼金釜',
  [Terrain.EMPTY_SP]: '地板',
  [Terrain.EMPTY_DECO]: '地板',
  [Terrain.CUSTOM_DECO_EMPTY]: '地板',
  [Terrain.SECRET_TRAP]: '地板',
  [Terrain.SECRET_DOOR]: '墙壁',
  [Terrain.WALL_DECO]: '墙壁',
  [Terrain.REGION_DECO]: '雕像',
  [Terrain.REGION_DECO_ALT]: '雕像',
  [Terrain.MINE_CRYSTAL]: '水晶尖刺',
  [Terrain.MINE_BOULDER]: '岩砾',
})

const BASE_DESCRIPTIONS: Readonly<Record<number, string>> = Object.freeze({
  [Terrain.CHASM]: '你看不到底。',
  [Terrain.WATER]: '进入水潭中可熄灭身上的火焰。',
  [Terrain.ENTRANCE]: '通向上一层的楼梯。',
  [Terrain.ENTRANCE_SP]: '通向上一层的楼梯。',
  [Terrain.EXIT]: '通向下一层的楼梯。',
  [Terrain.UNLOCKED_EXIT]: '通向下一层的楼梯。',
  [Terrain.EMBERS]: '地上散落着余烬。',
  [Terrain.HIGH_GRASS]: '茂密的植被遮挡了你的视线。',
  [Terrain.FURROWED_GRASS]: '茂密的植被遮挡了你的视线。',
  [Terrain.LOCKED_DOOR]: '这扇门锁着，而你需要匹配的钥匙才能打开它。',
  [Terrain.HERO_LKD_DR]: '这扇门锁着，而你需要匹配的钥匙才能打开它。',
  [Terrain.CRYSTAL_DOOR]: '这扇锁着的门由魔力水晶铸造而成。你的视线可以穿过它，但你的身体不能，还是找找对应的水晶钥匙吧。',
  [Terrain.LOCKED_EXIT]: '沉重的铁栏杆封锁住了通往下一层的楼梯。',
  [Terrain.BARRICADE]: '木栅栏依然坚固，但早已风干多年。或许可以点燃烧掉？',
  [Terrain.INACTIVE_TRAP]: '这个陷阱已经被触发过了，现在一点也不危险。',
  [Terrain.STATUE]: '有人想装饰一下这里，很显然，它没能成功...',
  [Terrain.STATUE_SP]: '有人想装饰一下这里，很显然，它没能成功...',
  [Terrain.ALCHEMY]: '这口炼金釜中充满了魔力之水。物品可以在里面共炼以制造新的物品。',
  [Terrain.EMPTY_WELL]: '这座井已经枯竭了。',
  [Terrain.BOOKSHELF]: '这个书架可能是监狱图书馆的残留物。烧掉怎么样？',
  [Terrain.MINE_CRYSTAL]: '这里冒出了一个硕大的彩色水晶。这种水晶很脆弱，可以使用镐子轻易地破坏掉。挖掘其临近位置也可以将其破坏。',
  [Terrain.MINE_BOULDER]: '这里有一块巨大的岩砾阻挡了去路。用镐子应当可以轻易地破坏掉它。',
})

/** Regional Level.tileName() overrides (CavesLevel/HallsLevel/etc.). */
function regionalName(map: MapState | undefined, terrain: number): string | undefined {
  const region = map?.tileset
  if (terrain === Terrain.WATER) {
    return region === 'prison' ? '阴冷水潭'
      : region === 'caves' ? '冰冷水潭'
        : region === 'city' ? '异色水潭'
          : region === 'halls' ? '低温岩浆'
            : region === 'sewer' ? '浑浊水潭'
              : undefined
  }
  if (terrain === Terrain.GRASS) {
    return region === 'caves' ? '荧光苔藓' : region === 'halls' ? '余烬苔藓' : undefined
  }
  if (terrain === Terrain.HIGH_GRASS) {
    return region === 'caves' ? '荧光蘑菇' : region === 'city' ? '茂盛花朵' : region === 'halls' ? '余烬蘑菇' : undefined
  }
  if (terrain === Terrain.STATUE || terrain === Terrain.STATUE_SP) {
    return region === 'halls' ? '台柱' : undefined
  }
  return undefined
}

export function terrainText(map: MapState | undefined, terrain: number): TerrainText {
  const name = regionalName(map, terrain) ?? BASE_NAMES[terrain] ?? '???'
  const description = BASE_DESCRIPTIONS[terrain] ?? ''
  return { name, description }
}

/** WndInfoCell's "nothing interesting" fallback. */
export const EMPTY_CELL_DESCRIPTION = '这里没什么有趣的东西。'

/** Web hazard kind -> pinned `actors.blobs.<class>` segment. */
const HAZARD_CLASS: Readonly<Partial<Record<HazardState['kind'], string>>> = Object.freeze({
  'toxic-gas': 'toxicgas',
  'web': 'web',
  'fire': 'fire',
  'freezing': 'freezing',
  'paralytic-gas': 'paralyticgas',
  'electricity': 'electricity',
  'confusion-gas': 'confusiongas',
  'corrosive-gas': 'corrosivegas',
  'smoke-screen': 'smokescreen',
  'regrowth': 'regrowth',
  'storm-cloud': 'stormcloud',
  'blizzard': 'blizzard',
  'inferno': 'inferno',
  'stench-gas': 'stenchgas',
  'vault-flame': 'vaultflametraps',
  'sacrificial-fire': 'sacrificialfire',
})

/** Fixed names for blobs whose zh entry is absent (never invented per-frame). */
const HAZARD_NAME_FALLBACK: Readonly<Partial<Record<HazardState['kind'], string>>> = Object.freeze({
  'regrowth': '草木再生',
  'vault-flame': '宝库火焰喷口',
})

export function hazardName(kind: HazardState['kind']): string {
  const segment = HAZARD_CLASS[kind]
  const key = `actors.blobs.${segment}.name`
  if (segment !== undefined && hasMessage(key)) return messageRawText(key)
  return HAZARD_NAME_FALLBACK[kind] ?? '环境效果'
}

export function hazardDescription(kind: HazardState['kind']): string {
  const segment = HAZARD_CLASS[kind]
  const key = `actors.blobs.${segment}.desc`
  if (segment !== undefined && hasMessage(key)) return messageRawText(key)
  // `Blob.tileDesc()` returns "" for regrowth; the UI keeps that empty line.
  return kind === 'regrowth' ? '' : '这个环境效果尚未接入固定上游说明。'
}
