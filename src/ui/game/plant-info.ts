/*
 * WndInfoPlant projection.
 *
 * Names/descriptions resolve from the pinned `plants/plants_zh.properties`
 * entries (`plants.<class>.name` / `.desc`, plus `warden_desc` for the Warden).
 * Only the Plant.image constant and the plant-kind -> upstream class map belong
 * to the Web port; dewcatcher/seedpod have no zh entry and use the explicit
 * fallback in `messages.ts`.
 *
 * Presentation only: no plant rules here.
 */
import type { PlantKind } from '../../game/plants'
import { hasMessage, messageRawText } from './messages'

export interface PlantInfo {
  readonly name: string
  readonly description: string
  /** Plant.desc() appends this only when the hero is a Warden. */
  readonly wardenDescription?: string
  /** Plant.image: TerrainFeaturesTilemap uses `image + 7*16`. */
  readonly image: number
}

/** `Plant.image` indices, in upstream plant order. */
const PLANT_IMAGES: Readonly<Record<PlantKind, number>> = Object.freeze({
  rotberry: 0,
  firebloom: 1,
  swiftthistle: 2,
  sungrass: 3,
  icecap: 4,
  stormvine: 5,
  sorrowmoss: 6,
  mageroyal: 7,
  earthroot: 8,
  starflower: 9,
  fadeleaf: 10,
  blindweed: 11,
  'blandfruit-bush': 12,
  dewcatcher: 13,
  seedpod: 14,
})

/** Web plant kind -> upstream `plants.<class>` segment. */
const PLANT_CLASS: Readonly<Record<PlantKind, string>> = Object.freeze({
  rotberry: 'rotberry',
  firebloom: 'firebloom',
  swiftthistle: 'swiftthistle',
  sungrass: 'sungrass',
  icecap: 'icecap',
  stormvine: 'stormvine',
  sorrowmoss: 'sorrowmoss',
  mageroyal: 'mageroyal',
  earthroot: 'earthroot',
  starflower: 'starflower',
  fadeleaf: 'fadeleaf',
  blindweed: 'blindweed',
  'blandfruit-bush': 'blandfruitbush',
  dewcatcher: 'dewcatcher',
  seedpod: 'seedpod',
})

const FALLBACK: PlantInfo = Object.freeze({ name: '植物', description: '这株植物尚未接入固定上游说明。', image: 0 })

function pinnedText(key: string, fallback: string): string {
  return hasMessage(key) ? messageRawText(key) : fallback
}

export function plantInfo(kind: string): PlantInfo {
  if (!Object.hasOwn(PLANT_CLASS, kind)) return FALLBACK
  const plantKind = kind as PlantKind
  const segment = PLANT_CLASS[plantKind]
  const wardenKey = `plants.${segment}.warden_desc`
  const warden = hasMessage(wardenKey) ? messageRawText(wardenKey) : undefined
  return {
    name: pinnedText(`plants.${segment}.name`, FALLBACK.name),
    description: pinnedText(`plants.${segment}.desc`, FALLBACK.description),
    ...(warden === undefined ? {} : { wardenDescription: warden }),
    image: PLANT_IMAGES[plantKind],
  }
}
