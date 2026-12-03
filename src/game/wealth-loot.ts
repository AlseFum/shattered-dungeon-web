/**
 * `RingOfWealth.genEquipmentDrop`'s ARTIFACT case without a deck.
 *
 * Upstream `Generator.random(Category.ARTIFACT)` consumes the run's artifact
 * deck and returns null once it is empty (the caller then falls back to a ring).
 * The Web has no runtime deck, so the same "no artifact left" outcome is
 * approximated by excluding artifacts already present in the world.
 */
import type { ContentId } from './contracts'
import { insideMap, neighbours8, neighbours9 } from './grid'
import { equippedRingBuffedBonus } from './ring-bonus'

export interface WealthArtifactRandom {
  /** Java `Random.Int(bound)`; `bound` is always > 0 here. */
  Int(bound: number): number
}

export interface WealthArtifactDefinition {
  readonly category?: string
  readonly status?: string
}

export function pickWealthArtifact(
  rng: WealthArtifactRandom,
  definitions: Iterable<readonly [string, WealthArtifactDefinition | undefined]>,
  ownedTypeIds: ReadonlySet<string>,
): ContentId | null {
  const pool: ContentId[] = []
  for (const [id, definition] of definitions) {
    if (definition?.category !== 'artifact') continue
    if (definition.status === 'unimplemented') continue
    if (ownedTypeIds.has(id)) continue
    pool.push(id as ContentId)
  }
  if (pool.length === 0) return null
  const index = rng.Int(pool.length)
  return pool[index] ?? null
}

/* -------------------------------------------------------------------------- */
/* RingOfWealth.tryForBonusDrop loot generation                               */
/* -------------------------------------------------------------------------- */

import { exoticCrystalsConsumableChance, shardOfOblivionLootChanceMultiplier, TRINKET_IDS } from './trinkets'
import { randomAnyUsingDefaults, randomMobLootUsingDefaults, type MobLootDraw } from './mob-loot'
import { attachEquipmentAffix, rollEquipmentRandom, rollNormalAffix, type EquipmentAffixRoll, type EquipmentFactoryFamily } from './item-generator-equipment'
import type { CharState, Mutable, ComponentState, ItemState, MapState, MobState, WorldState } from './contracts'

/** Random surface used by wealth loot (the engine's `GameRandom`). */
export interface WealthLootRandom {
  Float(): number
  Int(bound: number): number
  IntRange(min: number, max: number): number
  NormalIntRange(min: number, max: number): number
  chances(weights: readonly number[]): number
  /** `Armor.random()` / `Weapon.random()` push an effect generator. */
  Long(): bigint
  pushGenerator(seed?: bigint | number | string): void
  popGenerator(): boolean
}

export interface WealthLootItemDefinition {
  readonly category?: string
  readonly status?: string
  readonly ring?: { readonly effect?: string }
  readonly wand?: { readonly initialCharges?: number }
}

/**
 * Everything the wealth-loot generators need from the engine. Kept narrow so
 * engine.ts only keeps a small delegate method per entry point.
 */
export interface WealthLootContext {
  readonly random: WealthLootRandom
  readonly w: Mutable<WorldState>
  readonly definitions: ReadonlyMap<string, WealthLootItemDefinition>
  map(): Mutable<MapState>
  spawnItem(typeId: ContentId, cell: number, quantity: number, mutate?: (item: Mutable<ItemState>) => void): void
  emit(kind: string, actor: unknown, target: unknown, data: Record<string, unknown>, from: number | null, to: number | null): void
  trinketLevel(id: string): number
  /** `spiritRingLevel(effect)` for the Wealth/Arcana ring bonuses. */
  spiritRingLevel(effect: string): number
}

export interface WealthLootDrop {
  readonly typeId: ContentId
  readonly quantity: number
}

/** `RingOfWealth.genConsumableDrop`: one Float then the tier switch. */
export function genWealthConsumableDrop(ctx: WealthLootContext, level: number, origin: number): WealthLootDrop | null {
  const roll = ctx.random.Float()
  if (roll < Math.fround(0.6 - 0.04 * level)) return genLowValueConsumable(ctx)
  if (roll < Math.fround(0.9 - 0.02 * level)) return genMidValueConsumable(ctx, origin)
  return genHighValueConsumable(ctx, origin)
}

export function genLowValueConsumable(ctx: WealthLootContext): WealthLootDrop | null {
  const depth = ctx.map().depth
  switch (ctx.random.Int(4)) {
    case 1: return { typeId: randomMobLootUsingDefaults(ctx.random, 'STONE', depth).contentId, quantity: 1 }
    case 2: return { typeId: randomMobLootUsingDefaults(ctx.random, 'POTION', depth, 0).contentId, quantity: 1 }
    case 3: return { typeId: randomMobLootUsingDefaults(ctx.random, 'SCROLL', depth, 0).contentId, quantity: 1 }
    default: return { typeId: 'item:gold', quantity: Math.trunc(ctx.random.IntRange(30 + depth * 10, 60 + depth * 20) / 2) }
  }
}

export function genMidValueConsumable(ctx: WealthLootContext, origin: number): WealthLootDrop | null {
  const depth = ctx.map().depth
  switch (ctx.random.Int(6)) {
    case 1: {
      const draw = randomMobLootUsingDefaults(ctx.random, 'POTION', depth, 0)
      return { typeId: exoticConversionTargetSafe(draw.upstreamClass) ?? draw.contentId, quantity: 1 }
    }
    case 2: {
      const draw = randomMobLootUsingDefaults(ctx.random, 'SCROLL', depth, 0)
      return { typeId: exoticConversionTargetSafe(draw.upstreamClass) ?? draw.contentId, quantity: 1 }
    }
    case 3: return { typeId: ctx.random.Int(2) === 0 ? 'item:unstable-brew' : 'item:unstable-spell', quantity: 1 }
    case 4: return { typeId: 'item:bomb', quantity: 1 }
    case 5: ctx.emit('log', null, null, { action: 'wealth-unsupported-drop', item: 'Honeypot' }, origin, origin); return null
    default: {
      const base = genLowValueConsumable(ctx)
      return base ? { typeId: base.typeId, quantity: base.quantity * 2 } : null
    }
  }
}

export function genHighValueConsumable(ctx: WealthLootContext, origin: number): WealthLootDrop | null {
  const exoticChance = exoticCrystalsConsumableChance(ctx.trinketLevel(TRINKET_IDS.exoticCrystals))
  switch (ctx.random.Int(4)) {
    case 1: return { typeId: 'item:stone-of-enchantment', quantity: 1 }
    case 2: return { typeId: ctx.random.Float() < exoticChance ? 'item:potion-of-divine-inspiration' : 'item:potion-of-experience', quantity: 1 }
    case 3: return { typeId: ctx.random.Float() < exoticChance ? 'item:scroll-of-metamorphosis' : 'item:scroll-of-transmutation', quantity: 1 }
    default: {
      const base = genMidValueConsumable(ctx, origin)
      if (!base) return null
      if (base.typeId === 'item:bomb') return { typeId: 'item:double-bomb', quantity: 1 }
      return { typeId: base.typeId, quantity: base.quantity * 2 }
    }
  }
}

export interface WealthEquipmentDrop {
  readonly typeId: ContentId
  readonly level: number
  readonly cursed: boolean
  readonly affix: EquipmentAffixRoll | null
  readonly family?: EquipmentFactoryFamily
}

/**
 * `RingOfWealth.genEquipmentDrop(level)`.
 *
 * `Generator.randomWeapon/randomArmor/randomUsingDefaults` all call the chosen
 * class's `random()`. The class draw alone is not enough: replaying that stream
 * here keeps the following `Int(10)` and later drops aligned with upstream.
 * Artifact decks are still approximated by `pickWealthArtifact`.
 */
export function genWealthEquipmentDrop(ctx: WealthLootContext, level: number, origin: number): WealthEquipmentDrop | null {
  const depth = ctx.map().depth
  const floorSet = Math.trunc((depth + level) / 5)
  const category = ctx.random.Int(5)
  if (category <= 1) {
    const draw = randomMobLootUsingDefaults(ctx.random, 'WEAPON', depth, 0, floorSet)
    const roll = rollEquipmentRandom(draw.upstreamClass, ctx.random, { parchmentScrapLevel: ctx.trinketLevel(TRINKET_IDS.parchmentScrap) })
    let affix = roll.affix
    const good = affix !== null && !affix.curse
    if (!good && ctx.random.Int(10) < level) affix = rollNormalAffix(ctx.random, 'enchantment', affix?.curse ? affix.upstreamClass : undefined)
    else if (affix?.curse) affix = null
    return { typeId: roll.contentId, level: roll.level, cursed: false, affix, family: roll.family }
  }
  if (category === 2) {
    const draw = randomMobLootUsingDefaults(ctx.random, 'ARMOR', depth, 0, floorSet)
    const roll = rollEquipmentRandom(draw.upstreamClass, ctx.random, { parchmentScrapLevel: ctx.trinketLevel(TRINKET_IDS.parchmentScrap) })
    let affix = roll.affix
    const good = affix !== null && !affix.curse
    if (!good && ctx.random.Int(10) < level) affix = rollNormalAffix(ctx.random, 'glyph', affix?.curse ? affix.upstreamClass : undefined)
    else if (affix?.curse) affix = null
    return { typeId: roll.contentId, level: roll.level, cursed: false, affix, family: roll.family }
  }
  if (category === 3) {
    const draw = randomMobLootUsingDefaults(ctx.random, 'RING', depth)
    // Ring.random(): level 0/1/2 then the 30% curse Float.
    let ringLevel = 0
    if (ctx.random.Int(3) === 0) {
      ringLevel++
      if (ctx.random.Int(5) === 0) ringLevel++
    }
    ctx.random.Float() // Ring.random() curse draw; genEquipmentDrop clears it below.
    return { typeId: draw.contentId, level: ringLevel, cursed: false, affix: null }
  }
  const artifact = pickWealthArtifact(ctx.random, ctx.definitions as Iterable<readonly [string, WealthArtifactDefinition | undefined]>, new Set(ctx.w.items.map(item => item.typeId)))
  if (artifact) {
    // Artifact.random(): always +0, then the 30% curse Float.
    ctx.random.Float() // Artifact.random() curse draw; genEquipmentDrop clears it below.
    return { typeId: artifact, level: 0, cursed: false, affix: null }
  }
  // The port keeps a ring fallback where the legacy deck-less approximation
  // would otherwise return null; upstream has no matching random() draw here.
  ctx.emit('log', null, null, { action: 'wealth-artifact-gap' }, origin, origin)
  return { typeId: 'item:ring-of-wealth', level: 0, cursed: false, affix: null }
}

/** `Weapon.Enchantment.random` rarity draw mapped to ported enchantments. */
export function randomWeaponEnchantment(ctx: WealthLootContext, quiet = false): string | undefined {
  const common = ['blazing', 'chilling', 'kinetic', 'shocking', 'venomous']
  const uncommon = ['blocking', 'blooming', 'eldritch', 'elastic', 'lucky', 'projecting', 'unstable', 'vorpal']
  const rare = ['corrupting', 'crystal', 'grim', 'vampiric']
  const tier = ctx.random.chances([50, 40, 10])
  const pool = tier === 0 ? common : tier === 1 ? uncommon : rare
  const picked = pool[ctx.random.Int(pool.length)]!
  const mapped = picked === 'blazing' ? 'burning' : picked
  const supported = ['burning', 'chilling', 'shocking', 'venomous', 'blooming', 'blocking', 'elastic', 'lucky', 'unstable', 'grim', 'vampiric', 'vorpal', 'eldritch', 'projecting']
  if (supported.includes(mapped)) return mapped
  if (!quiet) ctx.emit('log', null, null, { action: 'wealth-enchant-gap', enchantment: mapped }, null, null)
  return undefined
}

/** Enchantment.random for scroll/stone paths: reroll until a ported enchantment. */
export function randomSupportedWeaponEnchantment(ctx: WealthLootContext): string {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    const enchantment = randomWeaponEnchantment(ctx, true)
    if (enchantment) return enchantment
  }
  throw new Error('no supported weapon enchantment drawn')
}

let cachedExoticTarget: ((upstreamClass: string) => { readonly contentId: ContentId } | null) | null = null

/**
 * Lazily bind `exoticConversionTarget` to avoid a module cycle between
 * wealth-loot and item-generator in tests that only use `pickWealthArtifact`.
 */
function exoticConversionTargetSafe(upstreamClass: string): ContentId | null {
  if (!cachedExoticTarget) throw new Error('exotic conversion lookup was not installed')
  return cachedExoticTarget(upstreamClass)?.contentId ?? null
}

export function installWealthExoticLookup(lookup: (upstreamClass: string) => { readonly contentId: ContentId } | null): void {
  cachedExoticTarget = lookup
}
/* -------------------------------------------------------------------------- */
/* Mob.lootChance rolls and the run's LimitedDrops counters                   */
/* -------------------------------------------------------------------------- */

import { slimeLootChance, swarmLootChance, readSwarmGeneration } from './mob-specials'

/**
 * `Generator.randomWeapon/randomArmor/randomMissile` minus the category draw:
 * materializes one already-drawn class and replays its `random()` stream
 * (level, curse/glyph rolls). `afterRoll` runs afterwards for overrides such as
 * `Slime.createLoot()`, which keeps the RNG stream but resets the level to 0.
 */
export function spawnEquipmentLoot(
  ctx: WealthLootContext,
  upstreamClass: string,
  cell: number,
  afterRoll?: (item: Mutable<ItemState>) => void,
): void {
  const roll = rollEquipmentRandom(upstreamClass, ctx.random, {
    parchmentScrapLevel: ctx.trinketLevel(TRINKET_IDS.parchmentScrap),
  })
  ctx.spawnItem(roll.contentId, cell, 1, item => {
    item.level = roll.level
    item.cursed = roll.cursed
    item.components = [...attachEquipmentAffix(item, roll.affix, roll.family).components] as typeof item.components
    afterRoll?.(item)
  })
}

/** `DM200`/`Golem` constructor category, with a lazy fallback for direct spawns. */
function equipmentLootCategory(ctx: WealthLootContext, mob: Mutable<MobState>): 'WEAPON' | 'ARMOR' {
    if (mob.lootCategory === 'WEAPON' || mob.lootCategory === 'ARMOR') return mob.lootCategory
    return ctx.random.Int(2) === 0 ? 'WEAPON' : 'ARMOR'
}

/**
 * `Ring.random()` stream, used by Thief and the no-artifact fallback. A
 * pre-drawn `draw` skips the deck draw (already consumed by the caller).
 */
function spawnRingLoot(ctx: WealthLootContext, cell: number, draw = randomMobLootUsingDefaults(ctx.random, 'RING', ctx.map().depth)): void {
    let level = 0
    if (ctx.random.Int(3) === 0) {
        level++
        if (ctx.random.Int(5) === 0) level++
    }
    const cursed = ctx.random.Float() < 0.3
    ctx.spawnItem(draw.contentId, cell, 1, item => {
        item.level = level
        if (cursed) item.cursed = true
    })
}

/** `Wand.random()` (`WAND` default deck draw already happened). */
function spawnWandLoot(ctx: WealthLootContext, cell: number, draw = randomMobLootUsingDefaults(ctx.random, 'WAND', ctx.map().depth)): void {
    let level = 0
    if (ctx.random.Int(3) === 0) {
        level++
        if (ctx.random.Int(5) === 0) level++
    }
    const cursed = ctx.random.Float() < 0.3
    const initialCharges = ctx.definitions.get(draw.contentId)?.wand?.initialCharges ?? 2
    ctx.spawnItem(draw.contentId, cell, 1, item => {
        item.level = level
        item.charges = Math.min(initialCharges + level, 10)
        if (cursed) item.cursed = true
    })
}

/**
 * Materializes one already-drawn generic item and replays its `random()` stream:
 * equipment re-rolls level/affix, rings and wands roll level/curse/charges, and
 * the remaining categories (potions, scrolls, stones, bombs, food, exotic) keep
 * the base `Item.random()` no-op. Gold carries its quantity in the draw.
 */
function spawnDrawnItem(ctx: WealthLootContext, draw: MobLootDraw, cell: number): void {
    switch (draw.category) {
        case 'GOLD':
            ctx.spawnItem(draw.contentId, cell, draw.quantity ?? 1)
            return
        case 'WEAPON':
        case 'ARMOR':
        case 'MISSILE':
            spawnEquipmentLoot(ctx, draw.upstreamClass, cell)
            return
        case 'WAND':
            spawnWandLoot(ctx, cell, draw)
            return
        case 'RING':
            spawnRingLoot(ctx, cell, draw)
            return
        case 'ARTIFACT': {
            const cursed = ctx.random.Float() < 0.3
            ctx.spawnItem(draw.contentId, cell, 1, item => { if (cursed) item.cursed = true })
            return
        }
        default:
            ctx.spawnItem(draw.contentId, cell, 1)
    }
}

/**
 * `DM200`/`Golem` `createLoot()`: the constructor already chose WEAPON or
 * ARMOR; the limited counter decays each future drop to 1/3.
 */
function dropConstructedEquipment(ctx: WealthLootContext, mob: Mutable<MobState>, key: string, floorSet: number, chance: (base: number) => number): void {
    const decayed = Math.fround(chance(0.2) * Math.pow(1 / 3, limitedDropCount(ctx, key)))
    if (ctx.random.Float() >= decayed) return
    incrementLimitedDrop(ctx, key)
    const category = equipmentLootCategory(ctx, mob)
    const draw = randomMobLootUsingDefaults(ctx.random, category, ctx.map().depth, 0, floorSet)
    spawnEquipmentLoot(ctx, draw.upstreamClass, mob.pos)
}

/**
 * `Thief.createLoot()`: limited-drop RING or ARTIFACT. `Generator.random`
 * consumes the artifact deck; the port's approximation falls back to a ring
 * when no unowned artifact remains, as upstream does.
 */
function dropThiefLoot(ctx: WealthLootContext, mob: Mutable<MobState>, chance: (base: number) => number, base: number): void {
    const decayed = Math.fround(chance(base) * Math.pow(1 / 3, limitedDropCount(ctx, 'thieves')))
    if (ctx.random.Float() >= decayed) return
    incrementLimitedDrop(ctx, 'thieves')
    const category = mob.lootCategory === 'ARTIFACT' ? 'ARTIFACT' : mob.lootCategory === 'RING' ? 'RING' : ctx.random.Int(2) === 0 ? 'RING' : 'ARTIFACT'
    if (category === 'RING') {
        spawnRingLoot(ctx, mob.pos)
        return
    }
    const artifact = pickWealthArtifact(ctx.random, ctx.definitions as Iterable<readonly [string, WealthArtifactDefinition | undefined]>, new Set(ctx.w.items.map(item => item.typeId)))
    if (!artifact) {
        spawnRingLoot(ctx, mob.pos)
        return
    }
    const cursed = ctx.random.Float() < 0.3
    ctx.spawnItem(artifact, mob.pos, 1, item => { if (cursed) item.cursed = true })
}

export function dropSimpleMobLoot(ctx: WealthLootContext, mob: Mutable<MobState>, suppress: boolean): void {
    if (suppress || mob.alignment !== 'enemy' || ctx.w.hero.level > mob.maxLevel + 2) return
    const depth = ctx.map().depth
    const bonus = mobLootDropBonus(ctx)
    const chance = (base: number): number => Math.fround(Math.fround(base) * bonus)
    switch (mob.typeId) {
      case 'mob:dm200':
      case 'mob:dm201':
        dropConstructedEquipment(ctx, mob, 'dm200', 4, chance)
        return
      case 'mob:golem':
      case 'mob:dk-golem':
        dropConstructedEquipment(ctx, mob, 'golems', 5, chance)
        return
      case 'mob:thief':
      case 'mob:bandit':
        // `Bandit.lootChance = 1f`; both share `LimitedDrops.THEIF_MISC`.
        dropThiefLoot(ctx, mob, chance, mob.typeId === 'mob:bandit' ? 1 : 0.03)
        return
      case 'mob:ghoul':
      case 'mob:dk-ghoul': {
        if (ctx.random.Float() >= chance(0.2)) return
        const quantity = ctx.random.IntRange(30 + depth * 10, 60 + depth * 20)
        ctx.spawnItem('item:gold', mob.pos, quantity)
        return
      }
      case 'mob:monk':
      case 'mob:dk-monk': {
        if (ctx.random.Float() >= chance(0.083)) return
        ctx.spawnItem('item:food', mob.pos, 1)
        return
      }
      case 'mob:senior': {
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:pasty', mob.pos, 1)
        return
      }
      case 'mob:piranha': {
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:mystery-meat', mob.pos, 1)
        return
      }
      case 'mob:phantom-piranha': {
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:phantom-meat', mob.pos, 1)
        return
      }
      case 'mob:albino': {
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:mystery-meat', mob.pos, 1)
        return
      }
      case 'mob:great-crab': {
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:mystery-meat', mob.pos, 2)
        return
      }
      case 'mob:fire-elemental':
      case 'mob:newborn-fire-elemental': {
        if (ctx.random.Float() >= chance(0.125)) return
        ctx.spawnItem('item:potion-of-liquid-flame', mob.pos, 1)
        return
      }
      case 'mob:frost-elemental': {
        if (ctx.random.Float() >= chance(0.125)) return
        ctx.spawnItem('item:potion-of-frost', mob.pos, 1)
        return
      }
      case 'mob:shock-elemental': {
        if (ctx.random.Float() >= chance(0.25)) return
        ctx.spawnItem('item:scroll-of-recharging', mob.pos, 1)
        return
      }
      case 'mob:chaos-elemental': {
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:scroll-of-transmutation', mob.pos, 1)
        return
      }
      case 'mob:gnoll':
      case 'mob:brute': {
        if (ctx.random.Float() >= chance(0.5)) return
        const quantity = ctx.random.IntRange(30 + depth * 10, 60 + depth * 20)
        ctx.spawnItem('item:gold', mob.pos, quantity)
        return
      }
      case 'mob:gnoll-guard': {
        if (ctx.random.Float() >= chance(0.1)) return
        ctx.spawnItem('item:spear', mob.pos, 1)
        return
      }
      case 'mob:armored-brute': {
        // `ArmoredBrute.createLoot()`: always one ARMOR, 1/4 PlateArmor and
        // 3/4 ScaleArmor, then the class's own `random()` level/glyph roll.
        if (ctx.random.Float() >= chance(1)) return
        spawnEquipmentLoot(ctx, ctx.random.Int(4) === 0 ? 'PlateArmor' : 'ScaleArmor', mob.pos)
        return
      }
      case 'mob:crab': {
        if (ctx.random.Float() >= chance(0.167)) return
        ctx.spawnItem('item:mystery-meat', mob.pos, 1)
        return
      }
      case 'mob:hermit-crab': {
        // `HermitCrab.lootChance = 0.5f` overrides Crab's 0.167.
        if (ctx.random.Float() >= chance(0.5)) return
        ctx.spawnItem('item:mystery-meat', mob.pos, 1)
        return
      }
      case 'mob:spinner': {
        if (ctx.random.Float() >= chance(0.125)) return
        ctx.spawnItem('item:mystery-meat', mob.pos, 1)
        return
      }
      case 'mob:skeleton': {
        if (ctx.random.Float() >= chance(Math.fround(Math.fround(0.1667) * Math.pow(1 / 3, limitedDropCount(ctx, 'skeletons'))))) return
        incrementLimitedDrop(ctx, 'skeletons')
        const draw = randomMobLootUsingDefaults(ctx.random, 'WEAPON', depth)
        spawnEquipmentLoot(ctx, draw.upstreamClass, mob.pos)
        return
      }
      case 'mob:guard': {
        if (ctx.random.Float() >= chance(Math.fround(Math.fround(0.2) * Math.pow(1 / 3, limitedDropCount(ctx, 'guards'))))) return
        incrementLimitedDrop(ctx, 'guards')
        const draw = randomMobLootUsingDefaults(ctx.random, 'ARMOR', depth)
        spawnEquipmentLoot(ctx, draw.upstreamClass, mob.pos)
        return
      }
      case 'mob:caustic-slime':
      case 'mob:slime': {
        // `Slime.lootChance`: 0.2 * (1/4)^SLIME_WEP.count; the drop is a T2 weapon.
        const slimeDrop = ctx.random.Float() < chance(slimeLootChance(limitedDropCount(ctx, 'slimes')))
        setLimitedDrop(ctx, 'slimes', limitedDropCount(ctx, 'slimes') + (slimeDrop ? 1 : 0))
        if (!slimeDrop) return
        const draw = randomMobLootUsingDefaults(ctx.random, 'WEP_T2', depth)
        // `Slime.createLoot()` keeps the class's random() stream but zeroes level.
        spawnEquipmentLoot(ctx, draw.upstreamClass, mob.pos, item => { item.level = 0 })
        return
      }
      case 'mob:swarm': {
        const generation = readSwarmGeneration(mob.components) ?? 0
        const swarmDrop = ctx.random.Float() < chance(swarmLootChance(generation, limitedDropCount(ctx, 'swarms')))
        setLimitedDrop(ctx, 'swarms', limitedDropCount(ctx, 'swarms') + (swarmDrop ? 1 : 0))
        if (swarmDrop) ctx.spawnItem('item:potion-of-healing', mob.pos, 1)
        return
      }
      case 'mob:bat':
      case 'mob:necromancer': {
        const key = mob.typeId === 'mob:bat' ? 'bats' : 'necromancers'
        const max = mob.typeId === 'mob:bat' ? 7 : 6
        const base = mob.typeId === 'mob:bat' ? Math.fround(0.1667) : Math.fround(0.2)
        if (ctx.random.Float() >= chance(Math.fround(base * Math.fround((max - limitedDropCount(ctx, key)) / max)))) return
        incrementLimitedDrop(ctx, key)
        ctx.spawnItem('item:potion-of-healing', mob.pos, 1)
        return
      }
      case 'mob:acidic': {
        // `Acidic.createLoot()` always returns a Potion of Experience; the
        // 100% `lootChance` Float is still consumed.
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:potion-of-experience', mob.pos, 1)
        return
      }
      case 'mob:shaman-red':
      case 'mob:shaman-blue':
      case 'mob:shaman-purple': {
        const decayed = Math.fround(chance(0.03) * Math.pow(1 / 3, limitedDropCount(ctx, 'shamans')))
        if (ctx.random.Float() >= decayed) return
        incrementLimitedDrop(ctx, 'shamans')
        spawnWandLoot(ctx, mob.pos)
        return
      }
      case 'mob:rot-lasher': {
        // `RotLasher` has `loot = SEED`, `lootChance = 0.75`.
        if (ctx.random.Float() >= chance(0.75)) return
        const draw = randomMobLootUsingDefaults(ctx.random, 'SEED', depth)
        ctx.spawnItem(draw.contentId, mob.pos, 1)
        return
      }
      case 'mob:snake': {
        if (ctx.random.Float() >= chance(0.25)) return
        const draw = randomMobLootUsingDefaults(ctx.random, 'SEED', depth)
        ctx.spawnItem(draw.contentId, mob.pos, 1)
        return
      }
      case 'mob:dm100': {
        if (ctx.random.Float() >= chance(0.25)) return
        const draw = randomMobLootUsingDefaults(ctx.random, 'SCROLL', depth)
        ctx.spawnItem(draw.contentId, mob.pos, 1)
        return
      }
      case 'mob:vault-skeleton':
      case 'mob:vault-dm100':
      case 'mob:vault-rat':
      case 'mob:vault-ghoul':
      case 'mob:vault-golem':
      case 'mob:vault-dm200':
      case 'mob:vault-shaman':
      case 'mob:vault-fire-elemental':
      case 'mob:vault-frost-elemental':
      case 'mob:vault-shock-elemental': {
        // Vault enemies override `Mob.createLoot()` to a DwarfToken and keep
        // `lootChance = 1`; the ring multiplier still feeds `lootChance()`, and
        // the Float draw is consumed even when it cannot fail.
        if (ctx.random.Float() >= chance(1)) return
        ctx.spawnItem('item:dwarf-token', mob.pos, 1)
        return
      }
      default: return
    }
}

/**
 * `HermitCrab.rollToDropLoot()`: after the ordinary roll, a guaranteed
 * `Generator.randomArmor()` on the mob's cell while `hero.lvl <= maxLvl + 2`.
 */
export function dropGuaranteedArmorLoot(ctx: WealthLootContext, mob: Mutable<MobState>): void {
  const draw = randomMobLootUsingDefaults(ctx.random, 'ARMOR', ctx.map().depth)
  spawnEquipmentLoot(ctx, draw.upstreamClass, mob.pos)
}

/**
 * `CausticSlime.rollToDropLoot()`: after the ordinary roll, a `GooBlob` on a
 * random NEIGHBOURS8 cell. Upstream retries while the cell is solid and not
 * passable; out-of-map seats are retried instead of throwing.
 */
export function dropGuaranteedGooBlobLoot(ctx: WealthLootContext, mob: Mutable<MobState>): void {
  const map = ctx.map()
  const offsets = neighbours8(map.width)
  let cell = mob.pos
  for (;;) {
    cell = mob.pos + offsets[ctx.random.Int(8)]!
    if (!insideMap(cell, map.width, map.height)) continue
    if (map.solid[cell] && !map.passable[cell]) continue
    break
  }
  ctx.spawnItem('item:goo-blob', cell, 1)
}

/**
 * `GnollExile.rollToDropLoot` tail (L98-L118): two `Generator.randomUsingDefaults()`
 * items plus a third on `Random.Int(2) == 0`, each dropped on a random
 * NEIGHBOURS9 cell that is not solid-and-passable. The `Int(2)` sits between the
 * second and the optional third draw, before any placement roll.
 */
export function dropGnollExileLoot(ctx: WealthLootContext, mob: Mutable<MobState>): void {
  const depth = ctx.map().depth
  const exoticChance = exoticCrystalsConsumableChance(ctx.trinketLevel(TRINKET_IDS.exoticCrystals))
  // `Generator.random(ARTIFACT)` consumes the run's artifact deck; the port
  // approximates that deck with the same unowned-artifact pool as Thief loot.
  const pickArtifact = (): MobLootDraw | null => {
    const artifact = pickWealthArtifact(ctx.random, ctx.definitions as Iterable<readonly [string, WealthArtifactDefinition | undefined]>, new Set(ctx.w.items.map(item => item.typeId)))
    return artifact ? { upstreamClass: 'Artifact', contentId: artifact } : null
  }
  const draws: MobLootDraw[] = []
  for (let i = 0; i < 2; i++) draws.push(randomAnyUsingDefaults(ctx.random, depth, exoticChance, pickArtifact))
  if (ctx.random.Int(2) === 0) draws.push(randomAnyUsingDefaults(ctx.random, depth, exoticChance, pickArtifact))
  const map = ctx.map()
  const offsets = neighbours9(map.width)
  for (const draw of draws) {
    let cell = mob.pos
    for (;;) {
      cell = mob.pos + offsets[ctx.random.Int(9)]!
      if (!insideMap(cell, map.width, map.height)) continue
      if (map.solid[cell] && !map.passable[cell]) continue
      break
    }
    spawnDrawnItem(ctx, draw, cell)
  }
}

  /** `Dungeon.LimitedDrops` counters relevant to mob loot, persisted per run. */
  /**
   * `Mob.lootChance` drop bonus: RingOfWealth `1.20^buffedBonus`, plus the
   * BountyHunterTracker bonus from a prepared strike, then
   * `ShardOfOblivion.lootChanceMultiplier() - 1`.
   */
export function mobLootDropBonus(ctx: WealthLootContext): number {
    const hero = ctx.w.hero
    const wealth = Math.pow(1.2, equippedRingBuffedBonus(ctx.w, 'wealth'))
    const worn = (slot: 'weapon' | 'second-weapon' | 'armor' | 'ring' | 'misc'): boolean => {
      const id = hero.equipment[slot]
      const item = id ? ctx.w.items.find(entry => entry.id === id) : undefined
      return item !== undefined && item.identified !== true
    }
    const shard = shardOfOblivionLootChanceMultiplier({
      level: ctx.trinketLevel(TRINKET_IDS.shardOfOblivion),
      worn: {
        weapon: worn('weapon'), secondWep: worn('second-weapon'), armor: worn('armor'),
        ring: worn('ring'), misc: worn('misc'), wandUseTracker: false, thrownUseTracker: false,
      },
    })
    let bonus = Math.fround(wealth)
    if ((hero.bountyHunterTrackerUntil ?? 0) > ctx.w.scheduler.now) {
      bonus = Math.fround(bonus + Math.fround(hero.bountyHunterLootBonus ?? 0))
    }
    return Math.fround(bonus + Math.fround(shard - 1))
  }

function limitedDropsState(ctx: WealthLootContext, create = false): Mutable<ComponentState> | undefined {
    const existing = ctx.w.systems.find(entry => entry.typeId === 'engine:limited-drops') as Mutable<ComponentState> | undefined
    if (existing || !create) return existing
    const created = { typeId: 'engine:limited-drops', version: 1, data: { skeletons: 0, guards: 0, slimes: 0, swarms: 0, bats: 0, necromancers: 0, warlocks: 0, thieves: 0, dm200: 0, golems: 0, shamans: 0 } } as unknown as Mutable<ComponentState>
    ;(ctx.w as Mutable<WorldState>).systems = [...ctx.w.systems, created]
    return created
  }

export function limitedDropCount(ctx: WealthLootContext, key: string): number {
    const data = limitedDropsState(ctx)?.data
    const value = data?.[key]
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0
  }

function setLimitedDrop(ctx: WealthLootContext, key: string, count: number): void {
    const state = limitedDropsState(ctx, true)!
    ;(state.data as Mutable<Record<string, unknown>>)[key] = Math.max(0, Math.trunc(count))
  }

export function incrementLimitedDrop(ctx: WealthLootContext, key: string): void {
    setLimitedDrop(ctx, key, limitedDropCount(ctx, key) + 1)
  }


export function applyLuckProc(ctx: WealthLootContext, defender: CharState, weaponLevel: number, catalyst: number): void {
    if (defender.kind !== 'mob' || defender.hp <= 0) return
    const procChance = Math.fround(Math.fround(Math.fround(weaponLevel + 4) / Math.fround(weaponLevel + 40)) * catalyst)
    const powerMulti = Math.max(1, procChance)
    ;(defender as Mutable<MobState>).luckProcLevel = -10 + Math.round(5 * powerMulti)
    ctx.emit('buff', null, defender, { action: 'lucky-proc' }, defender.pos, defender.pos)
  }

/** `LuckProc.genLoot` -> `RingOfWealth.genConsumableDrop(ringLevel)`. */
export function dropLuckProcLoot(ctx: WealthLootContext, mob: Mutable<MobState>, level: number): void {
    const drop = genWealthConsumableDrop(ctx, level, mob.pos)
    if (!drop) return
    ctx.spawnItem(drop.typeId, mob.pos, Math.max(1, drop.quantity))
    ctx.emit('item', null, mob, { action: 'lucky-drop', typeId: drop.typeId }, mob.pos, mob.pos)
  }
