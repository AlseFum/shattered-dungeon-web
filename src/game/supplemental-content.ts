/*
 *
 * Supplemental content for generators that already emit ids absent from
 * `content.ts`. This module deliberately does not edit or augment the original
 * content module at import time: it exports a separate definition map and an
 * explicit composition function.
 *
 * Covered ids:
 *   mob:rat-king      levels/rooms/secret/RatKingRoom.java -> RatKing
 *   item:gold         levels/rooms/secret/RatKingRoom.java -> Gold
 *
 * `mob:thief`, `mob:albino`, `mob:hermit-crab`, `mob:caustic-slime` and
 * `mob:gnoll-exile` moved to `content-mobs.ts`; they are ordinary real content now.
 *
 * `status: 'ported'` means only the pinned static data and the pure instance
 * factory are implemented here. It is not a behavior/parity claim. Every
 * unsupported behavior is listed in the definition's `unavailable` field.
 *
 * No DOM, wall clock, gameplay RNG, id allocation or engine mutation is used.
 */
import type {
  ActorId,
  Cell,
  CharState,
  ComponentState,
  ContentDefinition,
  ContentId,
  EquipmentSlot,
  ItemId,
  ItemLocation,
  ItemState,
  JsonObject,
  MapState,
  MobState,
  WorldState,
} from './contracts'
import type { CombatProfile } from './combat'
import type { ItemAction, ItemCategory, MobDefinition } from './content'
import { ContentError } from './content'

const SRC = 'core/src/main/java/com/shatteredpixel/shatteredpixeldungeon'

export const SUPPLEMENTAL_SCHEMA = 'shattered-dungeon-web/supplemental-content' as const
export const SUPPLEMENTAL_VERSION = 1 as const

/** Stable ids already emitted by generation.ts / loot-generation.ts. */
export const SUPPLEMENTAL_MOB_IDS = {
  ratKing: 'mob:rat-king',
} as const satisfies Record<string, ContentId>
export type SupplementalMobContentId = (typeof SUPPLEMENTAL_MOB_IDS)[keyof typeof SUPPLEMENTAL_MOB_IDS]

export const SUPPLEMENTAL_ITEM_IDS = {
  gold: 'item:gold',
} as const satisfies Record<string, ContentId>
export type SupplementalItemContentId = (typeof SUPPLEMENTAL_ITEM_IDS)[keyof typeof SUPPLEMENTAL_ITEM_IDS]

export type SupplementalContentId = SupplementalMobContentId | SupplementalItemContentId

const MOB_BASE_SOURCES = [
  `${SRC}/actors/mobs/Mob.java`,
  `${SRC}/actors/Char.java`,
  `${SRC}/actors/Actor.java`,
] as const

function mobSources(...relativePaths: readonly string[]): readonly string[] {
  return [...relativePaths.map(path => `${SRC}/${path}`), ...MOB_BASE_SOURCES]
}

const ITEM_BASE_SOURCES = [
  `${SRC}/items/Item.java`,
] as const

function itemSources(...relativePaths: readonly string[]): readonly string[] {
  return [...relativePaths.map(path => `${SRC}/${path}`), ...ITEM_BASE_SOURCES]
}

export interface SupplementalAttackProc {
  readonly kind: 'albino-bleeding' | 'caustic-ooze'
  readonly trigger: string
  readonly effect: string
  readonly helper: string | null
}

/**
 * RatKing is an NPC, not an enemy. `hostile: false` is the integration
 * discriminator: a caller must not route this mob through Mob.act's
 * sleeping -> hunting transition. `ratKing` records the dialogue-only subset.
 */
export interface SupplementalRatKingRules {
  readonly npc: true
  readonly neutralAlignment: true
  readonly initialState: 'sleeping'
  readonly awakeState: 'wandering'
  readonly firstContactMessageKey: string
  readonly repeatMessageKey: string
  readonly firstContactNotice: true
  readonly choosesNoEnemy: true
  readonly ignoresDamage: true
  readonly rejectsBuffs: true
  readonly infiniteEvasion: true
  readonly speed: number
}

export interface SupplementalMobDefinition extends MobDefinition {
  readonly role: 'enemy' | 'neutral-npc'
  /** False means the engine must use an NPC/dialogue turn, never hostile AI. */
  readonly hostile: boolean
  /** Flat DR added after the ordinary armor rolls (HermitCrab.drRoll +2). */
  readonly armorBonus: number
  /** Ordered additional armor rolls after armorRollMin/Max (Gnoll + GnollExile). */
  readonly extraArmorRolls: readonly { readonly min: number; readonly max: number }[]
  /** Mob.attackDelay() multiplier; Thief.attackDelay is 0.5. */
  readonly attackDelayFactor: number
  readonly attackProc?: SupplementalAttackProc
  readonly ratKing?: SupplementalRatKingRules
}

export interface GoldRules {
  readonly currency: true
  readonly stackable: true
  readonly quantitySource: 'ItemState.quantity'
  readonly pickupDestination: 'world.gold'
  readonly pickupConsumesItem: true
  readonly actionCost: 1
  readonly requiresInventorySlot: false
  /** Heap.drop merges same-class stackable items before insertion. */
  readonly heapMerge: 'same-type stack merge'
  readonly engineOwner: 'src/game/engine.ts pickup() item:gold branch'
}

export interface SupplementalItemDefinition extends ContentDefinition {
  readonly kind: 'item'
  readonly nameKey: string
  readonly descriptionKey: string
  readonly displayName: string
  readonly category: ItemCategory | 'currency'
  readonly stackable: boolean
  readonly unique: boolean
  readonly bones: boolean
  readonly upgradable: boolean
  readonly identifiedByDefault: boolean
  readonly levelKnownByDefault: boolean
  readonly cursedKnownByDefault: boolean
  readonly defaultAction: ItemAction | null
  readonly equipmentSlot: EquipmentSlot | null
  readonly value: { readonly base: number; readonly perQuantity: boolean; readonly formula?: string }
  readonly actions: readonly ItemAction[]
  readonly implementedActions: readonly ItemAction[]
  readonly unavailable: readonly string[]
  readonly gold?: GoldRules
}

export const RAT_KING_MESSAGE_KEYS = {
  firstContact: 'actors.mobs.npcs.ratking.not_sleeping',
  repeat: 'actors.mobs.npcs.ratking.what_is_it',
} as const

/**
 * Everything beyond the neutral/sleeping/wake-and-repeat dialogue subset. This
 * list is copied into the definition's `unavailable` field so no caller can
 * mistake a registered id for a ported sidequest.
 */
export const RAT_KING_UNSUPPORTED: readonly string[] = [
  'KingsCrown turn-in and Ratmogrify armor-ability grant (crown branch)',
  'WndOptions/WndInfoArmorAbility render-thread confirmation windows',
  'Ratmogrify-granted neutral conversion of rats and desc_crown description',
  'Badges.validateRatmogrify / Statistics.qualifiedForRandomVictoryBadge side effects',
  'Notes.Landmark.RAT_KING journal registration',
  'Holiday APRIL_FOOLS and WINTER_HOLIDAYS alternate descriptions',
  'onAdd confused yell and distortion-trap summon/relocation above or below depth 5',
  'damage() no-op and add(Buff)=false immunity enforcement in the engine',
  'Mob.heroShouldInteract() neutral targeting: engine attack has no NPC guard',
  'interact(Char) fallback for characters other than the hero',
  'there is no interact/talk PlayerCommand; dialogue is a pure reducer only',
]

/**
 * Upstream values are copied from the pinned class initializers. `armorRollMin/
 * Max` is the first additional Char.drRoll() roll; `extraArmorRolls` preserves
 * the second roll an inheritance chain performs (GnollExile = Gnoll roll + own
 * roll). A max of 0 means no extra roll of that kind.
 */
export const SUPPLEMENTAL_MOB_DEFINITIONS = {
  [SUPPLEMENTAL_MOB_IDS.ratKing]: {
    id: SUPPLEMENTAL_MOB_IDS.ratKing, kind: 'mob', status: 'ported',
    sourcePaths: mobSources(
      'actors/mobs/npcs/RatKing.java',
      'actors/mobs/npcs/NPC.java',
      'levels/rooms/secret/RatKingRoom.java',
    ),
    validation: [],
    nameKey: 'actors.mobs.npcs.ratking.name',
    descriptionKey: 'actors.mobs.npcs.ratking.desc',
    displayName: '鼠王',
    role: 'neutral-npc', hostile: false,
    hp: 1, ht: 1,
    // RatKing.defenseSkill(Char) returns Char.INFINITE_EVASION.
    defenseSkill: 1_000_000, attackSkill: 0, damageMin: 1, damageMax: 1,
    armorRollMin: 0, armorRollMax: 0,
    armorBonus: 0, extraArmorRolls: [], attackDelayFactor: 1,
    speed: 2, flying: false,
    experience: 0, maxLevel: 29,
    initialAi: 'sleeping', loot: null,
    ratKing: {
      npc: true, neutralAlignment: true,
      initialState: 'sleeping', awakeState: 'wandering',
      firstContactMessageKey: RAT_KING_MESSAGE_KEYS.firstContact,
      repeatMessageKey: RAT_KING_MESSAGE_KEYS.repeat,
      firstContactNotice: true,
      choosesNoEnemy: true, ignoresDamage: true, rejectsBuffs: true,
      infiniteEvasion: true, speed: 2,
    },
    unavailable: [...RAT_KING_UNSUPPORTED],
  },
} as const satisfies Record<string, SupplementalMobDefinition>

export const SUPPLEMENTAL_ITEM_DEFINITIONS = {
  [SUPPLEMENTAL_ITEM_IDS.gold]: {
    id: SUPPLEMENTAL_ITEM_IDS.gold, kind: 'item', status: 'ported',
    sourcePaths: itemSources('items/Gold.java'),
    validation: [],
    nameKey: 'items.gold.name', descriptionKey: 'items.gold.desc',
    displayName: '金币',
    category: 'currency',
    stackable: true, unique: false, bones: false, upgradable: false,
    identifiedByDefault: true, levelKnownByDefault: false, cursedKnownByDefault: false,
    defaultAction: null, equipmentSlot: null,
    // Gold does not override Item.value(); it stays 0.
    value: { base: 0, perQuantity: false },
    // Gold.actions() returns an empty list.
    actions: [], implementedActions: ['pickup'],
    gold: {
      currency: true, stackable: true, quantitySource: 'ItemState.quantity',
      pickupDestination: 'world.gold', pickupConsumesItem: true,
      actionCost: 1, requiresInventorySlot: false,
      heapMerge: 'same-type stack merge',
      engineOwner: 'src/game/engine.ts pickup() item:gold branch',
    },
    unavailable: [
      'Catalog/Statistics/Badges, pickup sprite, floating text, gold sound and quickslot updates',
      'Gold.random() depth formula (30+depth*10 .. 60+depth*20); generators here pass an explicit quantity',
      'heap stack merge is delegated to the map/heap owner; this factory emits one stack',
      'drop/throw actions (Gold.actions returns empty)',
    ],
  },
} as const satisfies Record<SupplementalItemContentId, SupplementalItemDefinition>

const MOB_BY_ID: Readonly<Record<string, SupplementalMobDefinition>> = SUPPLEMENTAL_MOB_DEFINITIONS
const ITEM_BY_ID: Readonly<Record<string, SupplementalItemDefinition>> = SUPPLEMENTAL_ITEM_DEFINITIONS

export const SUPPLEMENTAL_DEFINITIONS: ReadonlyMap<string, ContentDefinition> = new Map<string, ContentDefinition>([
  ...Object.values(SUPPLEMENTAL_MOB_DEFINITIONS).map(definition => [definition.id, definition] as const),
  ...Object.values(SUPPLEMENTAL_ITEM_DEFINITIONS).map(definition => [definition.id, definition] as const),
])

export const SUPPLEMENTAL_CONTENT_IDS: ReadonlySet<string> = new Set(SUPPLEMENTAL_DEFINITIONS.keys())

const SUPPLEMENTAL_MOB_ID_SET: ReadonlySet<string> = new Set(Object.values(SUPPLEMENTAL_MOB_DEFINITIONS).map(definition => definition.id))
const SUPPLEMENTAL_ITEM_ID_SET: ReadonlySet<string> = new Set(Object.values(SUPPLEMENTAL_ITEM_DEFINITIONS).map(definition => definition.id))

export function isSupplementalMob(typeId: ContentId): boolean {
  return SUPPLEMENTAL_MOB_ID_SET.has(typeId)
}

export function isSupplementalItem(typeId: ContentId): boolean {
  return SUPPLEMENTAL_ITEM_ID_SET.has(typeId)
}

export function supplementalMobDefinition(typeId: ContentId): SupplementalMobDefinition {
  const definition = MOB_BY_ID[typeId]
  assertContent(definition, 'unimplemented', `Supplemental mob content ${typeId} is not defined`, { typeId })
  return definition
}

export function supplementalItemDefinition(typeId: ContentId): SupplementalItemDefinition {
  const definition = ITEM_BY_ID[typeId]
  assertContent(definition, 'unimplemented', `Supplemental item content ${typeId} is not defined`, { typeId })
  return definition
}

export function goldDefinition(): SupplementalItemDefinition {
  return SUPPLEMENTAL_ITEM_DEFINITIONS[SUPPLEMENTAL_ITEM_IDS.gold]
}

export function isNeutralNpc(typeId: ContentId): boolean {
  return isSupplementalMob(typeId) && supplementalMobDefinition(typeId).hostile === false
}

// ---------------------------------------------------------------------------
// Small runtime validators (mirrors content.ts's pure factory contract)
// ---------------------------------------------------------------------------

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isPositiveInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const isUInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0

function assertContent(
  test: unknown,
  code: ContentError['code'],
  message: string,
  details: JsonObject = {},
): asserts test {
  if (!test) throw new ContentError(code, message, details)
}

function validateMapForFactory(map: MapState): void {
  assertContent(isRecord(map) && isNonEmptyString(map.id), 'invalid-command', 'Map must have a non-empty id')
  assertContent(
    Number.isSafeInteger(map.width) && map.width > 0 && Number.isSafeInteger(map.height) && map.height > 0,
    'invalid-command', 'Map dimensions must be positive integers',
  )
  assertContent(
    Array.isArray(map.terrain) && map.terrain.length === map.width * map.height,
    'invalid-command', 'Map terrain length must equal width*height',
  )
}

function copyLocation(location: ItemLocation): ItemLocation {
  switch (location.kind) {
    case 'inventory': return { kind: 'inventory', ownerId: location.ownerId, containerId: location.containerId }
    case 'equipped': return { kind: 'equipped', ownerId: location.ownerId, slot: location.slot }
    case 'heap': return { kind: 'heap', levelId: location.levelId, cell: location.cell }
    case 'pending': return { kind: 'pending', requestId: location.requestId }
    default: throw new ContentError('invalid-command', 'Unknown item location kind')
  }
}

function validateLocation(location: ItemLocation): void {
  assertContent(isRecord(location), 'invalid-command', 'Item location must be an object')
  const loc = location as unknown as Record<string, unknown>
  switch (loc.kind) {
    case 'inventory':
      assertContent(isPositiveInt(loc.ownerId) && (loc.containerId === null || isNonEmptyString(loc.containerId)), 'invalid-command', 'Invalid inventory location')
      return
    case 'equipped':
      // Gold.equipmentSlot is null: it can never be equipped.
      throw new ContentError('invalid-command', 'item:gold cannot be equipped')
    case 'heap':
      assertContent(isNonEmptyString(loc.levelId) && isUInt(loc.cell), 'invalid-command', 'Invalid heap location')
      return
    case 'pending':
      assertContent(isNonEmptyString(loc.requestId), 'invalid-command', 'Invalid pending location')
      return
    default:
      throw new ContentError('invalid-command', 'Unknown item location kind', { kind: String(loc.kind) })
  }
}

// ---------------------------------------------------------------------------
// Mob factory
// ---------------------------------------------------------------------------

/**
 * Mirror of content.ts createMob for supplemental ids. It accepts a MapState
 * exactly like the original factory, does not allocate an actor id, does not
 * roll loot/champions, and never inserts into map.mobIds.
 *
 * RatKing is emitted with `alignment: 'neutral'` and `ai: 'sleeping'`. It is
 * never emitted as hunting/wandering, so a caller cannot accidentally start a
 * chase by constructing it.
 */
export function createSupplementalMob(typeId: ContentId, id: ActorId, map: MapState, cell: Cell): MobState {
  const definition = supplementalMobDefinition(typeId)
  assertContent(definition.status !== 'unimplemented', 'unimplemented', `Mob ${typeId} is not implemented`, { typeId })
  assertContent(isPositiveInt(id), 'invalid-command', 'Mob id must be a positive integer', { id })
  validateMapForFactory(map)
  assertContent(isUInt(cell) && cell < map.terrain.length, 'invalid-target', 'Mob cell is outside the map', { cell })

  return {
    id, typeId: definition.id, kind: 'mob',
    levelId: map.id, time: 0, priority: -20, active: true,
    pos: cell, previousPos: cell,
    hp: definition.hp, ht: definition.ht, shielding: 0,
    alignment: definition.hostile ? 'enemy' : 'neutral',
    buffIds: [], fieldOfView: Array(map.terrain.length).fill(false),
    flying: definition.flying, rooted: false, paralysed: 0, invisible: 0,
    ai: definition.initialAi,
    target: null, enemyId: null, enemySeen: false, alerted: false,
    maxLevel: definition.maxLevel, experience: definition.experience,
    goo: null,
    components: [],
  }
}

// ---------------------------------------------------------------------------
// RatKing neutral NPC state and dialogue
// ---------------------------------------------------------------------------

export interface RatKingConversationState {
  readonly ai: 'sleeping' | 'wandering'
  /** Upstream has no extra flag: state != SLEEPING means the first line was spoken. */
  readonly hasSpoken: boolean
}

export interface RatKingTurn {
  readonly action: 'idle'
  readonly ai: 'sleeping' | 'wandering'
  /** One TICK, matching NPC/Mob idle spending. */
  readonly cost: 1
  readonly target: null
  readonly chases: false
  readonly reason: 'dialogue-only'
}

export type RatKingInteractionResult =
  | {
      readonly ok: true
      readonly state: RatKingConversationState
      readonly messageKey: string
      readonly notice: boolean
      readonly firstContact: boolean
    }
  | {
      readonly ok: false
      readonly state: RatKingConversationState
      readonly reason: 'kings-crown' | 'ratmogrify'
      readonly unsupported: readonly string[]
    }

function assertRatKing(mob: MobState): SupplementalMobDefinition {
  const definition = supplementalMobDefinition(mob.typeId)
  assertContent(
    definition.role === 'neutral-npc' && definition.hostile === false,
    'invalid-target', `${mob.typeId} is not a neutral NPC`, { typeId: mob.typeId },
  )
  return definition
}

export function readRatKingState(mob: MobState): RatKingConversationState {
  assertRatKing(mob)
  assertContent(
    mob.alignment === 'neutral',
    'unimplemented', `Neutral NPC ${mob.typeId} has alignment ${mob.alignment}; ordinary chase AI is forbidden`,
    { alignment: mob.alignment },
  )
  assertContent(
    mob.ai === 'sleeping' || mob.ai === 'wandering',
    'unimplemented', `Neutral NPC ${mob.typeId} has hostile AI state ${mob.ai}`, { ai: mob.ai },
  )
  return { ai: mob.ai, hasSpoken: mob.ai !== 'sleeping' }
}

/**
 * Pure replacement for RatKing.act in a neutral-NPC turn: it never chooses an
 * enemy, never moves toward the hero and never enters hunting/fleeing.
 * Callers must route `hostile: false` actors here instead of engine.mobTurn.
 */
export function neutralNpcTurn(mob: MobState): RatKingTurn {
  assertRatKing(mob)
  assertContent(
    mob.alignment === 'neutral',
    'unimplemented', `Neutral NPC ${mob.typeId} has alignment ${mob.alignment}; ordinary chase AI is forbidden`,
    { alignment: mob.alignment },
  )
  const state = readRatKingState(mob)
  return { action: 'idle', ai: state.ai, cost: 1, target: null, chases: false, reason: 'dialogue-only' }
}

/**
 * RatKing.interact first two branches:
 *   SLEEPING -> notice(); yell(not_sleeping); state = WANDERING
 *   else with no crown/Ratmogrify -> yell(what_is_it)
 *
 * The crown and Ratmogrify branches are explicitly unsupported. Upstream checks
 * SLEEPING first, so a sleeping king still speaks the first line even if the
 * hero already carries a crown; this reducer preserves that ordering.
 */
export function interactWithRatKing(
  mob: MobState,
  options: { readonly hasKingsCrown?: boolean; readonly hasRatmogrify?: boolean } = {},
): RatKingInteractionResult {
  assertRatKing(mob)
  const state = readRatKingState(mob)
  if (state.ai === 'sleeping') {
    return {
      ok: true,
      state: { ai: 'wandering', hasSpoken: true },
      messageKey: RAT_KING_MESSAGE_KEYS.firstContact,
      notice: true,
      firstContact: true,
    }
  }
  if (options.hasKingsCrown) {
    return {
      ok: false, state, reason: 'kings-crown',
      unsupported: [
        'crown_clothes when the hero has no armor',
        'WndOptions crown_desc/crown_yes/crown_info/crown_no',
        'crown.upgradeArmor(..., new Ratmogrify()) and crown_thankyou',
        'Statistics.qualifiedForRandomVictoryBadge and RatKingSprite.resetAnims',
      ],
    }
  }
  if (options.hasRatmogrify) {
    return {
      ok: false, state, reason: 'ratmogrify',
      unsupported: ['crown_after line and Ratmogrify/armor-ability state'],
    }
  }
  return {
    ok: true, state,
    messageKey: RAT_KING_MESSAGE_KEYS.repeat,
    notice: false,
    firstContact: false,
  }
}

/**
 * Applies a successful interaction without mutating the input. Even when the
 * king wakes it stays neutral with no enemy/target, so the next turn is still a
 * dialogue-only turn.
 */
export function applyRatKingInteraction(mob: MobState, result: RatKingInteractionResult): MobState {
  assertRatKing(mob)
  if (!result.ok) return mob
  return {
    ...mob,
    ai: result.state.ai,
    alignment: 'neutral',
    target: null,
    enemyId: null,
    enemySeen: false,
    alerted: false,
    buffIds: [...mob.buffIds],
    fieldOfView: [...mob.fieldOfView],
    components: [...mob.components],
  }
}

// ---------------------------------------------------------------------------
// Gold factory and pickup semantics
// ---------------------------------------------------------------------------

/** Creates one Gold stack. Quantity is preserved verbatim (the RatKing room uses 5..20). */
export function createGold(id: ItemId, location: ItemLocation, quantity: number): ItemState {
  const definition = goldDefinition()
  assertContent(isNonEmptyString(id), 'invalid-command', 'Item id must be a non-empty string')
  assertContent(isPositiveInt(quantity), 'invalid-command', 'Gold quantity must be a positive integer', { quantity })
  validateLocation(location)
  return {
    id, typeId: definition.id, quantity,
    level: 0, levelKnown: false, cursed: false, cursedKnown: false, identified: true,
    location: copyLocation(location),
    components: [],
  }
}

/** MapState-aware heap factory for generator integration. */
export function createGoldDrop(id: ItemId, map: MapState, cell: Cell, quantity: number): ItemState {
  validateMapForFactory(map)
  assertContent(isUInt(cell) && cell < map.terrain.length, 'invalid-target', 'Gold cell is outside the map', { cell })
  return createGold(id, { kind: 'heap', levelId: map.id, cell }, quantity)
}

export interface GoldPickupSemantics {
  readonly itemId: ItemId
  readonly amount: number
  readonly destination: 'world.gold'
  readonly consumesItem: true
  readonly requiresInventorySlot: false
  readonly actionCost: 1
  readonly engineOwner: string
}

/**
 * Interface consumed by the existing engine pickup branch:
 *   if (item.typeId === 'item:gold') { world.gold += item.quantity; remove item }
 * The engine owns the mutation; this module only certifies the item shape and
 * returns the amount. It never touches WorldState.
 */
export function goldPickupSemantics(item: ItemState): GoldPickupSemantics {
  assertContent(
    isRecord(item) && item.typeId === SUPPLEMENTAL_ITEM_IDS.gold,
    'invalid-target', 'Gold pickup semantics require item:gold', { typeId: item?.typeId },
  )
  assertContent(isPositiveInt(item.quantity), 'invalid-target', 'Gold stack quantity must be a positive integer', { quantity: item.quantity })
  return {
    itemId: item.id,
    amount: item.quantity,
    destination: 'world.gold',
    consumesItem: true,
    requiresInventorySlot: false,
    actionCost: 1,
    engineOwner: 'src/game/engine.ts pickup() item:gold branch',
  }
}

/** Recorded, engine-owned pickup contract. */
export const GOLD_PICKUP_INTERFACE = Object.freeze({
  destination: 'world.gold',
  quantitySource: 'ItemState.quantity',
  consumesItem: true,
  requiresInventorySlot: false,
  actionCost: 1,
  stackInInventory: false,
  engineOwner: 'src/game/engine.ts pickup() item:gold branch',
  heapMergeOwner: 'map/heap owner (Heap.drop merges same-type stackable items)',
  sourcePath: `${SRC}/items/Gold.java`,
} as const)

// ---------------------------------------------------------------------------
// Supplemental combat/equipment integration
// ---------------------------------------------------------------------------

export function supplementalCombatProfile(typeId: ContentId): CombatProfile {
  const definition = supplementalMobDefinition(typeId)
  const armorRolls: { min: number; max: number; penalty?: number }[] = []
  if (definition.armorRollMax > 0 || definition.armorBonus !== 0) {
    armorRolls.push({
      min: definition.armorRollMin,
      max: definition.armorRollMax,
      // HermitCrab.drRoll adds a flat +2, not another random roll.
      ...(definition.armorBonus !== 0 ? { penalty: -definition.armorBonus } : {}),
    })
  }
  for (const roll of definition.extraArmorRolls) armorRolls.push({ min: roll.min, max: roll.max })
  return {
    accuracy: definition.attackSkill,
    evasion: definition.defenseSkill,
    damageMin: definition.damageMin,
    damageMax: definition.damageMax,
    armorRolls,
    ...(definition.hostile ? {} : { infiniteEvasion: true }),
  }
}

export function supplementalActionDelay(typeId: ContentId, action: 'move' | 'attack' | 'equip'): number {
  const definition = supplementalMobDefinition(typeId)
  if (action === 'move') return Math.fround(1 / definition.speed)
  if (action === 'attack') return Math.fround(definition.attackDelayFactor)
  return 1
}

/**
 * No supplemental id currently needs a private component codec. The function is
 * exported so the integration wrapper can explicitly answer "false" instead of
 * pretending an unknown component is safe to load.
 */
export function validateSupplementalComponent(_component: ComponentState): boolean {
  return false
}

// ---------------------------------------------------------------------------
// Composition with the existing content provider
// ---------------------------------------------------------------------------

export interface SupplementalContentBase {
  readonly definitions: ReadonlyMap<string, ContentDefinition>
  readonly contentIds: ReadonlySet<string>
  validateComponent(component: ComponentState): boolean
  createMob(typeId: ContentId, id: ActorId, map: MapState, cell: Cell, random?: { NormalIntRange(min: number, max: number): number; Int?(bound: number): number }, generated?: { readonly crystalSpireVariant?: 'blue' | 'green' | 'red'; readonly gnollGeomancerAbilityCooldown?: number; readonly gnollGeomancerRockArmor?: number }): MobState
  createItem(
    typeId: ContentId,
    id: ItemId,
    location: ItemLocation,
    quantity: number,
    options?: { readonly depth?: number; readonly level?: number; readonly cursed?: boolean },
  ): ItemState
  combatProfile(actor: CharState, world: WorldState): CombatProfile
  equipmentSlot(item: ItemState): EquipmentSlot | null
  actionDelay(actor: CharState, action: 'move' | 'attack' | 'equip', world: WorldState): number
  readonly creationBlockers: readonly string[]
}

export interface IntegrateSupplementalOptions {
  /**
   * Default false: composition only merges definitions/factories. Set true to
   * append SUPPLEMENTAL_CREATION_BLOCKERS for a strict provider; experimental
   * playtest composition (bootstrap.playtestContent) intentionally clears
   * blockers and can opt out.
   */
  readonly includeCreationBlockers?: boolean
}

export const SUPPLEMENTAL_CREATION_BLOCKERS: readonly string[] = [
  'engine.mobTurn has no neutral-NPC branch: mob:rat-king must be routed to neutralNpcTurn, never sleeping->hunting chase AI',
  'engine attack/heroShouldInteract has no neutral-NPC guard; attacking mob:rat-king must not apply damage or start a chase',
  'no interact/talk PlayerCommand exists, so RatKing dialogue is a pure reducer and is not reachable through the headless protocol yet',
  'RatKing crown/Ratmogrify/Badges/Notes/holiday/distortion-trap branches are unimplemented',
  'Gold pickup mutation is engine-owned (engine.ts pickup item:gold); this module only supplies the definition, factory and quantity semantics',
  'Thief steal/flee loot is unimplemented; Albino/HermitCrab/CausticSlime/GnollExile now live in content-mobs.ts with their loot and passive AI',
  'bootstrap.realContent hardcodes MOB_DEFINITIONS_BY_ID/ITEM_DEFINITIONS_BY_ID; use integrateSupplementalContent so supplemental combat/action rules are not bypassed',
]

/**
 * Returns a new provider with supplemental definitions/factories layered over
 * `base`. The input object and its maps are not mutated. Existing ids are never
 * overridden: a collision throws, because silently replacing content.ts data
 * would make the source audit lie.
 *
 * The returned object keeps every extra field of `base` (for example
 * createHero/generateLevel), so it can be passed to installBootstrapContent or
 * installEngineDependencies directly.
 */
export function integrateSupplementalContent<T extends SupplementalContentBase>(
  base: T,
  options: IntegrateSupplementalOptions = {},
): T {
  const collisions = [...SUPPLEMENTAL_CONTENT_IDS].filter(id => base.contentIds.has(id) || base.definitions.has(id))
  assertContent(
    collisions.length === 0,
    'invalid-command',
    `Supplemental ids are already registered: ${collisions.join(', ')}`,
    { ids: collisions },
  )

  const definitions = new Map<string, ContentDefinition>(base.definitions)
  for (const [id, definition] of SUPPLEMENTAL_DEFINITIONS) definitions.set(id, definition)
  const contentIds = new Set<string>([...base.contentIds, ...SUPPLEMENTAL_CONTENT_IDS])
  const blockers = options.includeCreationBlockers === true
    ? [...base.creationBlockers, ...SUPPLEMENTAL_CREATION_BLOCKERS]
    : [...base.creationBlockers]

  const provider: SupplementalContentBase = {
    definitions,
    contentIds,
    creationBlockers: blockers,
    validateComponent: component => base.validateComponent(component) || validateSupplementalComponent(component),
    createMob: (typeId, id, map, cell, random, generated) =>
      isSupplementalMob(typeId) ? createSupplementalMob(typeId, id, map, cell) : base.createMob(typeId, id, map, cell, random, generated),
    createItem: (typeId, id, location, quantity, options) =>
      isSupplementalItem(typeId)
        ? createGold(id, location, quantity)
        : base.createItem(typeId, id, location, quantity, options),
    combatProfile: (actor, world) =>
      isSupplementalMob(actor.typeId) ? supplementalCombatProfile(actor.typeId) : base.combatProfile(actor, world),
    equipmentSlot: item =>
      isSupplementalItem(item.typeId) ? null : base.equipmentSlot(item),
    actionDelay: (actor, action, world) =>
      isSupplementalMob(actor.typeId) ? supplementalActionDelay(actor.typeId, action) : base.actionDelay(actor, action, world),
  }
  return { ...base, ...provider } as T
}
