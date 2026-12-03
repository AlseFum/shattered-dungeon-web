/*
 * TerrainFeaturesTilemap trap frames for visible traps.
 * Source: levels/traps/*.java color/shape constants; atlas
 * Assets.Environment.TERRAIN_FEATURES (16x16 frames, frame = color + shape*16).
 */
export const TERRAIN_FEATURES_ATLAS = 'environment/terrain_features.png'

const COLORS = { red: 0, orange: 1, yellow: 2, green: 3, teal: 4, violet: 5, white: 6, grey: 7, black: 8 } as const
const SHAPES = { dots: 0, waves: 1, grill: 2, stars: 3, diamond: 4, crosshair: 5, largeDot: 6 } as const

const TRAPS: Readonly<Record<string, { readonly color: number; readonly shape: number }>> = Object.freeze({
  'trap:chilling': { color: COLORS.white, shape: SHAPES.dots },
  'trap:shocking': { color: COLORS.yellow, shape: SHAPES.dots },
  'trap:toxic': { color: COLORS.green, shape: SHAPES.grill },
  'trap:worn-dart': { color: COLORS.grey, shape: SHAPES.crosshair },
  'trap:alarm': { color: COLORS.red, shape: SHAPES.dots },
  'trap:ooze': { color: COLORS.green, shape: SHAPES.dots },
  'trap:confusion': { color: COLORS.teal, shape: SHAPES.grill },
  'trap:flock': { color: COLORS.white, shape: SHAPES.waves },
  'trap:summoning': { color: COLORS.teal, shape: SHAPES.waves },
  'trap:teleportation': { color: COLORS.teal, shape: SHAPES.dots },
  'trap:gateway': { color: COLORS.teal, shape: SHAPES.crosshair },
  'trap:burning': { color: COLORS.orange, shape: SHAPES.dots },
  'trap:explosive': { color: COLORS.orange, shape: SHAPES.diamond },
  'trap:poison-dart': { color: COLORS.green, shape: SHAPES.crosshair },
  'trap:gripping': { color: COLORS.grey, shape: SHAPES.dots },
  'trap:frost': { color: COLORS.white, shape: SHAPES.stars },
  'trap:storm': { color: COLORS.yellow, shape: SHAPES.stars },
  'trap:weakening': { color: COLORS.green, shape: SHAPES.waves },
  'trap:flashing': { color: COLORS.grey, shape: SHAPES.stars },
  'trap:blazing': { color: COLORS.orange, shape: SHAPES.stars },
  'trap:disintegration': { color: COLORS.violet, shape: SHAPES.crosshair },
  'trap:rockfall': { color: COLORS.grey, shape: SHAPES.diamond },
  'trap:gnoll-rockfall': { color: COLORS.grey, shape: SHAPES.diamond },
  'trap:warping': { color: COLORS.teal, shape: SHAPES.stars },
  'trap:geyser': { color: COLORS.teal, shape: SHAPES.diamond },
  'trap:disarming': { color: COLORS.red, shape: SHAPES.largeDot },
  'trap:cursing': { color: COLORS.violet, shape: SHAPES.waves },
  'trap:grim': { color: COLORS.grey, shape: SHAPES.largeDot },
  'trap:corrosion': { color: COLORS.grey, shape: SHAPES.grill },
  'trap:distortion': { color: COLORS.teal, shape: SHAPES.largeDot },
  'trap:pitfall': { color: COLORS.red, shape: SHAPES.diamond },
  'trap:guardian': { color: COLORS.red, shape: SHAPES.stars },
})

/** Upstream active trap uses its color; inactive uses Trap.BLACK. */
export function trapFrame(typeId: string, active: boolean): number | null {
  const trap = TRAPS[typeId]
  if (!trap) return null
  return (active ? trap.color : COLORS.black) + trap.shape * 16
}
