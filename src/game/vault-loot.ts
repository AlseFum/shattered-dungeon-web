/**
 * `VaultLevel` loot decks at the pinned commit (levels/VaultLevel.java):
 * `setupEquipment/setupEquipmentAtTier/createEquipment` and
 * `setupConsumables/createConsumabe`.
 *
 * The vault guarantees an even tier distribution: every six items from T2/T3
 * (and from T0/T1) are 2 melee weapons, 1 thrown weapon, 1 armor, 1 wand and
 * 1 ring. Equipment is drawn with `Generator.randomUsingDefaults` and duplicate
 * classes are rejected (T2 weapons excepted). Every drawn weapon, missile and
 * wand/ring replays its class `random()` stream before the duplicate check;
 * forced `enchant()`/`inscribe()` rolls then replace the rolled affix, matching
 * upstream `setupEquipmentAtTier`.
 *
 * Pure data: the caller (vault rooms) drops the descriptors onto the map.
 */
import { ITEM_IDS } from './content-ids'
import { itemDefinition } from './content'
import type { ContentId } from './contracts'
import { randomMobLootUsingDefaults } from './mob-loot'
import type { GeneratorCategory, GeneratorRandom } from './item-generator'
import {
  equipmentUpstreamClassFor,
  rollEquipmentRandom,
  rollNormalAffix,
  type EquipmentAffixRoll,
} from './item-generator-equipment'
import { rollRingOrWand } from './item-generator-factories'

export interface VaultLootRandom extends GeneratorRandom {
  Float(): number
  Float(max: number): number
  Float(min: number, max: number): number
  shuffle<T>(array: T[]): void
}

export interface VaultItemDescriptor {
  readonly typeId: ContentId
  /** `Item.level`. */
  readonly level: number
  readonly quantity: number
  readonly identified: boolean
  readonly levelKnown: boolean
  readonly cursedKnown: boolean
  readonly cursed: boolean
  /** `Weapon.enchant()` / `Armor.inscribe()` hit. */
  readonly enchant: boolean
  /** `Armor.inscribe()` hit. */
  readonly glyph: boolean
  /** Runtime enchantment id (`Weapon.enchant()` result), when supported. */
  readonly enchantment?: string
  /** Runtime glyph id (`Armor.inscribe()` result), when supported. */
  readonly glyphId?: string
  /** `curCharges`; wands are dropped with `curCharges = maxCharges`. */
  readonly charges: number | null
  /** Equipment decks reject duplicate upstream classes. */
  readonly upstreamClass: string
}

export interface VaultLootState {
  readonly generated: Set<string>
  readonly equipment: (VaultItemDescriptor | null)[][]
  higherIdx: number
  lowerIdx: number
  readonly consumables: VaultItemDescriptor[][]
}

const WEP_FIRST = ['WEP_T2', 'WEP_T2', 'WEP_T3', 'WEP_T4'] as const
const WEP_SECOND = ['WEP_T2', 'WEP_T3', 'WEP_T4', 'WEP_T5'] as const
const MIS_TIER = ['MIS_T2', 'MIS_T3', 'MIS_T4', 'MIS_T5'] as const
const ARMOR_TIER: readonly ContentId[] = Object.freeze([ITEM_IDS.leatherArmor, ITEM_IDS.mailArmor, ITEM_IDS.scaleArmor, ITEM_IDS.plateArmor])

/** `WandOfRegrowth`, `WandOfTransfusion`, `WandOfCorruption` are banned in the vault. */
const BANNED_WANDS = new Set(['WandOfRegrowth', 'WandOfTransfusion', 'WandOfCorruption'])
/** `RingOfWealth`, `RingOfMight`, `RingOfForce` are banned in the vault. */
const BANNED_RINGS = new Set(['RingOfWealth', 'RingOfMight', 'RingOfForce'])

const EQUIPMENT_DRAW_LIMIT = 1000

export function createVaultLootState(): VaultLootState {
  return { generated: new Set(), equipment: [[], [], [], []], higherIdx: 0, lowerIdx: 0, consumables: [] }
}

interface VaultEquipmentDraw {
  typeId: ContentId
  upstreamClass: string
  equipment: ReturnType<typeof rollEquipmentRandom> | null
}

function draw(random: VaultLootRandom, category: GeneratorCategory): VaultEquipmentDraw {
  // `randomUsingDefaults` for a fixed tier deck ignores depth.
  const drawn = randomMobLootUsingDefaults(random, category, 0)
  const isWeapon = category.startsWith('WEP_') || category.startsWith('MIS_')
  if (isWeapon) {
    // `Generator.randomUsingDefaults` calls the selected class `random()`
    // before the duplicate/banned checks.
    const equipment = rollEquipmentRandom(equipmentUpstreamClassFor(drawn.contentId), random)
    return { typeId: drawn.contentId, upstreamClass: drawn.upstreamClass, equipment }
  }
  if (category === 'WAND' || category === 'RING') {
    // `Wand.random()` / `Ring.random()`; the level is overwritten below but the
    // rolls still belong to the generation stream.
    rollRingOrWand(random)
    return { typeId: drawn.contentId, upstreamClass: drawn.upstreamClass, equipment: null }
  }
  return { typeId: drawn.contentId, upstreamClass: drawn.upstreamClass, equipment: null }
}

function tierDescriptor(
  draw: VaultEquipmentDraw,
  level: number,
  options: { charges?: number; enchantment?: EquipmentAffixRoll | null; glyph?: EquipmentAffixRoll | null } = {},
): VaultItemDescriptor {
  const enchantment = options.enchantment?.runtimeId
  const glyphId = options.glyph?.runtimeId
  return {
    typeId: draw.typeId, level, quantity: 1, identified: true, levelKnown: true, cursedKnown: true, cursed: false,
    enchant: options.enchantment !== undefined && options.enchantment !== null,
    glyph: options.glyph !== undefined && options.glyph !== null,
    ...(enchantment ? { enchantment } : {}),
    ...(glyphId ? { glyphId } : {}),
    charges: options.charges ?? null,
    upstreamClass: draw.upstreamClass,
  }
}

/**
 * `VaultLevel.setupEquipmentAtTier`: two melee weapons, a missile weapon, one
 * armor, one wand and one ring, with level/duplicate/enchant rolls in source
 * order. T0 weapons always stay at +0; the first weapon gets tier+1 levels.
 */
function setupEquipmentAtTier(state: VaultLootState, tier: number, random: VaultLootRandom): void {
  const loot: VaultItemDescriptor[] = []
  const drawUnique = (category: GeneratorCategory, allowDuplicate: (drawn: { upstreamClass: string }) => boolean, banned?: ReadonlySet<string>) => {
    for (let attempt = 0; attempt < EQUIPMENT_DRAW_LIMIT; attempt++) {
      const drawn = draw(random, category)
      if (banned?.has(drawn.upstreamClass)) continue
      if (allowDuplicate(drawn)) return drawn
    }
    throw new RangeError(`Vault ${category} deck exhausted`)
  }

  // first weapon (lower tier, more upgrades); T2 duplicates allowed for tiers 0/1
  const weapon1 = drawUnique(WEP_FIRST[tier]!, drawn => tier > 1 ? !state.generated.has(drawn.upstreamClass) : true)
  state.generated.add(weapon1.upstreamClass)
  loot.push(tierDescriptor(weapon1, tier === 0 ? 0 : tier + 1, {
    enchantment: random.Int(3) < tier
      ? rollNormalAffix(random, 'enchantment', weapon1.equipment?.affix?.upstreamClass)
      : (tier === 0 ? null : weapon1.equipment?.affix ?? null),
  }))

  // second weapon (higher tier, fewer upgrades); T2 duplicates allowed at tier 0
  const weapon2 = drawUnique(WEP_SECOND[tier]!, drawn => tier > 0 ? !state.generated.has(drawn.upstreamClass) : true)
  state.generated.add(weapon2.upstreamClass)
  loot.push(tierDescriptor(weapon2, tier, {
    enchantment: random.Int(3) < tier
      ? rollNormalAffix(random, 'enchantment', weapon2.equipment?.affix?.upstreamClass)
      : weapon2.equipment?.affix ?? null,
  }))

  // missile weapon, same tier/level rules as the second weapon
  const missile = drawUnique(MIS_TIER[tier]!, drawn => !state.generated.has(drawn.upstreamClass))
  state.generated.add(missile.upstreamClass)
  // `content:missile` has no runtime enchantment field; consume the forced
  // `enchant()` roll so the stream stays exact, but keep it metadata-only.
  if (random.Int(3) < tier) rollNormalAffix(random, 'enchantment', missile.equipment?.affix?.upstreamClass)
  loot.push(tierDescriptor(missile, tier))

  // armor (only one per tier, direct constructor; no `Armor.random()`)
  const armor = { typeId: ARMOR_TIER[tier]!, upstreamClass: `ArmorT${tier}`, equipment: null }
  state.generated.add(armor.upstreamClass)
  loot.push(tierDescriptor(armor, tier, {
    glyph: random.Int(3) < tier ? rollNormalAffix(random, 'glyph') : null,
  }))

  // wand: some wands are banned, duplicates rejected
  const wand = drawUnique('WAND', drawn => !state.generated.has(drawn.upstreamClass), BANNED_WANDS)
  state.generated.add(wand.upstreamClass)
  const wandCharges = (itemDefinition(wand.typeId).wand?.initialCharges ?? 0) + tier
  loot.push(tierDescriptor(wand, tier, { charges: wandCharges }))

  // ring: some rings are banned, duplicates rejected. `createEquipment` only
  // sets levelKnown/cursedKnown, so the ring stays unidentified.
  const ring = drawUnique('RING', drawn => !state.generated.has(drawn.upstreamClass), BANNED_RINGS)
  state.generated.add(ring.upstreamClass)
  loot.push({ ...tierDescriptor(ring, tier), identified: false })

  state.equipment[tier] = loot
}

/** `VaultLevel.setupEquipment`: fill every empty tier array. */
export function setupVaultEquipment(state: VaultLootState, random: VaultLootRandom): void {
  for (let tier = 0; tier < state.equipment.length; tier++) {
    // Upstream treats an array of consumed (null) slots as empty and rebuilds.
    if (state.equipment[tier]!.every(slot => slot === null)) setupEquipmentAtTier(state, tier, random)
  }
}

/**
 * `VaultLevel.createEquipment(lootTier)`: T2/T3 use the higher-tier cursor, T0/T1
 * the lower one; wrap when exhausted, skip nulls, then consume the slot.
 */
export function createVaultEquipment(state: VaultLootState, tier: number, random: VaultLootRandom): VaultItemDescriptor {
  setupVaultEquipment(state, random)
  const list = state.equipment[tier]
  if (!list) throw new RangeError(`Vault equipment tier ${tier} is invalid`)
  const higher = tier >= 2
  let index = higher ? state.higherIdx : state.lowerIdx
  if (index >= list.length) {
    index = 0
    if (higher) state.higherIdx = 0
    else state.lowerIdx = 0
  } else if (higher) state.higherIdx++
  else state.lowerIdx++
  while (list[index] === null) {
    index++
    if (index >= list.length) index = 0
  }
  const loot = list[index]!
  list[index] = null
  return loot
}

const pick = <T>(random: VaultLootRandom, values: readonly T[]): T => values[random.Int(values.length)]!

const HEALING = ITEM_IDS.potionOfHealing

/** `VaultLevel.setupConsumables`: four shuffled tiers, each with a healing potion. */
export function setupVaultConsumables(state: VaultLootState, random: VaultLootRandom): void {
  if (state.consumables.length === 0) for (let i = 0; i < 4; i++) state.consumables.push([])

  if (state.consumables[0]!.length === 0) {
    const tier = [
      itemDescriptor(pick(random, [ITEM_IDS.potionOfFrost, ITEM_IDS.potionOfLevitation]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.mageroyalSeed, ITEM_IDS.icecapSeed, ITEM_IDS.stormvineSeed]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.scrollOfMirrorImage, ITEM_IDS.scrollOfTeleportation]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.stoneOfFlock, ITEM_IDS.stoneOfShock, ITEM_IDS.stoneOfFear]), 0),
    ]
    random.shuffle(tier)
    tier.unshift(itemDescriptor(HEALING, 0))
    state.consumables[0] = tier
  }
  if (state.consumables[1]!.length === 0) {
    const tier = [
      itemDescriptor(pick(random, [ITEM_IDS.potionOfToxicGas, ITEM_IDS.potionOfParalyticGas]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.firebloomSeed, ITEM_IDS.sorrowmossSeed, ITEM_IDS.blindweedSeed]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.scrollOfRecharging, ITEM_IDS.scrollOfTerror]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.stoneOfDeepSleep, ITEM_IDS.stoneOfClairvoyance, ITEM_IDS.stoneOfAggression]), 0),
    ]
    random.shuffle(tier)
    tier.unshift(itemDescriptor(HEALING, 0))
    state.consumables[1] = tier
  }
  if (state.consumables[2]!.length === 0) {
    const tier = [
      itemDescriptor(pick(random, [ITEM_IDS.potionOfMindVision, ITEM_IDS.potionOfLiquidFlame]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.swiftthistleSeed, ITEM_IDS.sungrassSeed]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.scrollOfLullaby, ITEM_IDS.scrollOfMagicMapping]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.stoneOfBlast, ITEM_IDS.stoneOfBlink]), 0),
    ]
    random.shuffle(tier)
    tier.unshift(itemDescriptor(HEALING, 0))
    state.consumables[2] = tier
  }
  if (state.consumables[3]!.length === 0) {
    const tier = [
      itemDescriptor(pick(random, [ITEM_IDS.potionOfExperience, ITEM_IDS.potionOfInvisibility]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.earthrootSeed, ITEM_IDS.starflowerSeed]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.scrollOfRetribution, ITEM_IDS.scrollOfTransmutation]), 0),
      itemDescriptor(pick(random, [ITEM_IDS.stoneOfEnchantment, ITEM_IDS.stoneOfAugmentation]), 0),
      itemDescriptor(HEALING, 0),
    ]
    random.shuffle(tier)
    state.consumables[3] = tier
  }
}

function itemDescriptor(typeId: ContentId, level: number): VaultItemDescriptor {
  return { typeId, level, quantity: 1, identified: true, levelKnown: true, cursedKnown: true, cursed: false, enchant: false, glyph: false, charges: null, upstreamClass: typeId }
}

/** `VaultLevel.createConsumabe(tier)`: shift the first item, rebuilding when empty. */
/**
 * `VaultLevel.findT3SolveItem`: shuffles `{StoneOfBlink, PotionOfInvisibility}`
 * and returns the first registered prize item. No quest prize items exist in
 * the port yet, so the shuffle is consumed and the result is null.
 */
/**
 * `VaultLevel.findT2SolveItem`: shuffles the T2 solve pair, then falls back to
 * `findT3SolveItem` (another shuffle). No prize items are registered, so both
 * shuffles are consumed and the result is null.
 */
export function findVaultT2SolveItem(random: Pick<VaultLootRandom, 'shuffle'>): VaultItemDescriptor | null {
  const candidates = [ITEM_IDS.stoneOfBlink, ITEM_IDS.potionOfInvisibility]
  random.shuffle(candidates)
  const fallback = [ITEM_IDS.stoneOfBlink, ITEM_IDS.potionOfInvisibility]
  random.shuffle(fallback)
  return null
}

export function findVaultT3SolveItem(random: Pick<VaultLootRandom, 'shuffle'>): VaultItemDescriptor | null {
  const candidates = [ITEM_IDS.stoneOfBlink, ITEM_IDS.potionOfInvisibility]
  random.shuffle(candidates)
  return null
}

export function createVaultConsumable(state: VaultLootState, tier: number, random: VaultLootRandom): VaultItemDescriptor {
  if (state.consumables.length === 0 || state.consumables[tier]!.length === 0) setupVaultConsumables(state, random)
  const list = state.consumables[tier]
  if (!list) throw new RangeError(`Vault consumable tier ${tier} is invalid`)
  const result = list.shift()
  if (!result) throw new RangeError(`Vault consumable tier ${tier} is empty`)
  return result
}
