/**
 * Enchantment proc effects that mutate the world (Vampiric, Grim, Kinetic).
 *
 * Extracted from engine.ts so the enormous Engine class keeps shrinking; the
 * engine passes a narrow context and keeps one delegate per entry point.
 */
import type { CharState, ComponentState, HeroState, ItemState, MapState, MobState, Mutable, RunStatistics, WorldState } from './contracts'
import { clone } from './validation'
import { Terrain } from './terrain'
import { distanceMap, isAdjacent, neighbours8, UNREACHABLE } from './grid'
import { vampiricHealChance } from './enchant-chances'
import { weaponEffectiveLevel } from './content'

export interface EnchantProcContext {
  readonly random: { Float(): number; Int(bound: number): number; NormalFloat(min: number, max: number): number; NormalIntRange(min: number, max: number): number }
  readonly w: Mutable<WorldState>
  readonly definitions: ReadonlyMap<string, { readonly properties?: readonly string[] }>
  emit(kind: string, actor: unknown, target: unknown, data: Record<string, unknown>, from: number | null, to: number | null): void
  damage(target: Mutable<CharState>, amount: number, source: CharState | null, physical?: boolean, options?: { readonly sourceBuff?: string }): void
  die(target: Mutable<CharState>): void
  stats(): Mutable<RunStatistics>
  enchantPowerMultiplier(): number
  map(): Mutable<MapState>
  hasBuff(target: CharState, typeId: string): boolean
  charProperties(target: CharState): readonly string[]
  addBuff(target: Mutable<CharState>, kind: 'burning', left: number): void
  scalingDepth(): number
  plantAtCell(cell: number): unknown
  setTerrain(cell: number, terrain: number): void
  refreshVision(): void
  actionDelay(actor: CharState, action: 'move' | 'attack' | 'equip', world: Mutable<WorldState>): number
  createMob(typeId: string, id: number, map: Mutable<MapState>, cell: number, random: unknown): CharState
  grantAllyLoot(mob: Mutable<MobState>, wasEnemy?: boolean): void
}

/**
 * `Char.isImmune(Corruption.class)` for the `AllyBuff` family: BOSS, MINIBOSS
 * and STATIC properties grant immunity. `Corruption` extends `AllyBuff`.
 */
export function corruptionImmune(ctx: EnchantProcContext, target: CharState): boolean {
  if (target.kind !== 'mob') return false
  const properties = ctx.definitions.get(target.typeId)?.properties ?? []
  return properties.includes('BOSS') || properties.includes('MINIBOSS') || properties.includes('STATIC')
}

/** Vampiric.proc: heal 50% of damage when the missing-HP chance rolls. */
export function vampiricProc(ctx: EnchantProcContext, attacker: CharState, defender: CharState, damage: number, multiplier: number): void {
  if (attacker.alignment === defender.alignment) return
  if (defender.alignment === 'neutral' && attacker.kind === 'hero') return
  const missingPercent = attacker.ht > 0 ? (attacker.ht - attacker.hp) / attacker.ht : 0
  const chance = vampiricHealChance(missingPercent, multiplier)
  if (ctx.random.Float() >= chance) return
  const heal = Math.min(Math.max(0, attacker.ht - attacker.hp), Math.round(damage * 0.5 * Math.max(1, chance)))
  if (heal > 0) {
    ;(attacker as Mutable<CharState>).hp += heal
    ctx.emit('heal', attacker, attacker, { amount: heal, action: 'enchant-vampiric' }, null, null)
  }
}

/**
 * `Blazing.proc`. The caller has already rolled the level-scaled proc chance
 * (`enchantProcChance`), so this applies the effect without a second draw:
 * only a target that is not already Burning is reignited; otherwise the
 * remaining power is dealt as direct burn damage. Both the buff and the damage
 * are separate AntiMagic-resisted sources upstream.
 */
export function blazingProc(ctx: EnchantProcContext, defender: Mutable<CharState>, procChance: number): void {
  const powerMulti = Math.max(1, procChance)
  let remainingPower = powerMulti
  if (!ctx.hasBuff(defender, 'buff:burning')) {
    ctx.addBuff(defender, 'burning', 8)
    remainingPower -= 1
  }
  if (remainingPower > 0) {
    let burnDamage = ctx.random.NormalIntRange(1, 3 + Math.trunc(ctx.scalingDepth() / 4))
    burnDamage = Math.round(Math.fround(Math.fround(burnDamage * Math.fround(0.67)) * Math.fround(remainingPower)))
    if (burnDamage > 0) ctx.damage(defender, burnDamage, null, false, { sourceBuff: 'enchant:blazing' })
  }
}

function shockingFlying(actor: CharState): boolean {
  return actor.flying || (actor.kind === 'hero' && ((actor as HeroState).levitating ?? 0) > 0)
}

/**
 * `Shocking.proc`. Arcs start at the defender through non-solid cells, chain
 * recursively (range 2 over water for non-flying characters, otherwise 1), and
 * hurt every affected character that is not on the attacker's alignment. The
 * defender itself is removed before damage, exactly like upstream.
 */
export function shockingProc(ctx: EnchantProcContext, attacker: CharState, defender: CharState, strikeDamage: number, procChance: number): void {
  const powerMulti = Math.max(1, procChance)
  const map = ctx.map()
  const nonSolid = map.solid.map(value => !value)
  const charsByCell = new Map<number, CharState>()
  for (const actor of [ctx.w.hero as CharState, ...(ctx.w.mobs as readonly CharState[])]) {
    if (!actor.active || actor.hp <= 0 || actor.levelId !== map.id) continue
    charsByCell.set(actor.pos, actor)
  }
  const affected = new Set<CharState>()
  // Every node of the lightning tree sparks its sprite, including the defender
  // and the cells that end up on our alignment; `Shocking.arc` bursts before the
  // damage loop.
  const arcCells: number[] = [defender.pos]
  const arc = (center: CharState, range: number): void => {
    const distance = distanceMap(map.width, map.height, center.pos, nonSolid, range)
    const hitThisArc: CharState[] = []
    for (let cell = 0; cell < distance.length; cell++) {
      if (distance[cell] === UNREACHABLE) continue
      const other = charsByCell.get(cell)
      if (other !== undefined && other !== attacker && !affected.has(other)) hitThisArc.push(other)
    }
    for (const other of hitThisArc) affected.add(other)
    for (const other of hitThisArc) arcCells.push(other.pos)
    for (const other of hitThisArc) arc(other, map.water[other.pos] && !shockingFlying(other) ? 2 : 1)
  }
  // Upstream's first arc also sees the defender itself (distance 0) and adds
  // it before recursing; that recursion is a no-op because all cells in the
  // same radius are already affected. Seed it up front so nested arcs cannot
  // re-add the defender as a fresh chain node.
  affected.add(defender)
  arc(defender, 2)
  affected.delete(defender)
  for (const other of affected) {
    if (other.alignment === attacker.alignment) continue
    const damage = Math.round(Math.fround(Math.fround(strikeDamage * 0.5) * Math.fround(powerMulti)))
    if (damage > 0) ctx.damage(other as Mutable<CharState>, damage, null, false, { sourceBuff: 'enchant:shocking' })
  }
  // `Shocking.proc`: the lightning and its LIGHTNING sample play once when the
  // attacker, defender or any arced char is visible.
  const visible = [attacker, defender, ...affected].some(actor => ctx.map().heroFov[actor.pos] === true)
  ctx.emit('buff', attacker, defender, { action: 'shocking-arc', cells: [...new Set(arcCells)], visible }, defender.pos, defender.pos)
}

/** Kinetic.ConservedDamage bonus; `Kinetic.proc` reads it without any gate. */
export function kineticStoredBonus(ctx: EnchantProcContext, attacker: CharState): number {
  if (attacker.kind !== 'hero') return 0
  const buff = ctx.w.actors.find(actor => actor.active && actor.typeId === 'buff:conserved-damage'
    && actor.components[0]?.data.targetId === ctx.w.hero.id)
  return buff ? Math.ceil(Number(buff.components[0]!.data.preserved ?? 0)) : 0
}

function removeConservedDamageActor(ctx: EnchantProcContext, id: number): void {
  const hero = ctx.w.hero
  hero.buffIds = hero.buffIds.filter(entry => entry !== id)
  ctx.w.scheduler.actorOrder = ctx.w.scheduler.actorOrder.filter(entry => entry !== id)
  ctx.w.actors = ctx.w.actors.filter(entry => entry.id !== id)
}

export function setConservedDamage(ctx: EnchantProcContext, value: number): void {
  const existing = ctx.w.actors.find(actor => actor.active && actor.typeId === 'buff:conserved-damage'
    && actor.components[0]?.data.targetId === ctx.w.hero.id)
  if (value <= 0) {
    if (existing) removeConservedDamageActor(ctx, existing.id)
    return
  }
  if (existing) { existing.components[0]!.data.preserved = value; return }
  const id = ctx.w.scheduler.nextActorId++
  ctx.w.actors.push({
    id, typeId: 'buff:conserved-damage', kind: 'buff', levelId: ctx.w.hero.levelId,
    time: ctx.w.scheduler.now, priority: -30, active: true,
    components: [{ typeId: 'engine:conserved-damage', version: 1, data: { targetId: ctx.w.hero.id, preserved: value } }],
  })
  ctx.w.hero.buffIds.push(id)
  ctx.w.scheduler.actorOrder.push(id)
  ctx.emit('buff', ctx.w.hero, null, { action: 'conserved-damage', amount: value }, ctx.w.hero.pos, ctx.w.hero.pos)
}

/** ConservedDamage.act: 2.5%/tick decay with a 0.1 floor. */
export function tickConservedDamage(ctx: EnchantProcContext): void {
  const buff = ctx.w.actors.find(actor => actor.active && actor.typeId === 'buff:conserved-damage'
    && actor.components[0]?.data.targetId === ctx.w.hero.id)
  if (!buff) return
  const data = buff.components[0]!.data as Mutable<Record<string, unknown>>
  const preserved = Number(data.preserved ?? 0)
  const next = preserved - Math.max(preserved * 0.025, 0.1)
  if (next <= 0) removeConservedDamageActor(ctx, buff.id)
  else data.preserved = next
}

/** Char.damage KineticTracker block after the hit lands. */
export function applyKineticAfterDamage(ctx: EnchantProcContext, attacker: CharState, defender: CharState, bonusUsed: number, hpBefore: number, strikeDamage: number): void {
  if (attacker.kind !== 'hero') return
  // Port HP is clamped at 0, so overkill is reconstructed from the pre-hit HP.
  const died = defender.hp <= 0 && defender.alignment !== attacker.alignment
  const overflow = died ? Math.max(0, strikeDamage - hpBefore) : 0
  const add = Math.round((overflow - bonusUsed) * ctx.enchantPowerMultiplier())
  setConservedDamage(ctx, Math.max(0, add))
}

/* -------------------------------------------------------------------------- */
/* Crystal / Corrupting / Blooming                                            */
/* -------------------------------------------------------------------------- */

export function crystalProc(ctx: EnchantProcContext, defender: CharState, strikeDamage: number): void {
    const hero = ctx.w.hero
    const weapon = hero.equipment.weapon ? ctx.w.items.find(item => item.id === hero.equipment.weapon) : undefined
    const component = weapon?.components.find(entry => entry.typeId === 'content:weapon') as Mutable<ComponentState> | undefined
    if (!component) return
    const data = component.data as Mutable<Record<string, unknown>>
    const level = weapon ? Math.max(0, weaponEffectiveLevel(weapon)) : 0
    const avgUses = 50 - Math.min(20, (20 * level) / 6)
    const delayFactor = ctx.actionDelay(hero, 'attack', ctx.w)
    const durability = Number(data.crystalDurability ?? 100) - ctx.random.NormalFloat(0.5, 1.5) * (1 / avgUses) * delayFactor
    let visual = Number(data.crystalVisual ?? durability)
    const previousVisual = visual
    visual = Math.min(Math.max(durability - 10, visual), durability)
    if (previousVisual > 50 && visual <= 50) ctx.emit('log', hero, null, { action: 'crystal-flawed' }, hero.pos, hero.pos)
    else if (previousVisual > 10 && visual <= 10) {
      data.crystalDurability = Math.max(durability, 1)
      visual = Math.max(visual, 1)
      ctx.emit('log', hero, null, { action: 'crystal-cracked' }, hero.pos, hero.pos)
    } else if (visual <= 0) {
      data.crystalDurability = 0
      shatterCrystalWeapon(ctx, weapon!)
    }
    data.crystalDurability = Math.max(0, Math.min(100, durability))
    data.crystalVisual = Math.max(0, Math.min(100, visual))
    if (defender.hp > 0) ctx.damage(defender as Mutable<CharState>, Math.ceil(strikeDamage * 0.33 * ctx.enchantPowerMultiplier()), null, false, { sourceBuff: 'enchant:crystal' })
  }
function shatterCrystalWeapon(ctx: EnchantProcContext, weapon: Mutable<ItemState>): void {
    const hero = ctx.w.hero
    if (hero.equipment.weapon !== weapon.id) return
    hero.equipment.weapon = null
    weapon.location = { kind: 'inventory', ownerId: hero.id, containerId: null }
    hero.inventory.push(weapon.id)
    ctx.emit('log', hero, null, { action: 'crystal-shattered', itemId: weapon.id }, hero.pos, hero.pos)
  }
export function tickCrystalRepair(ctx: EnchantProcContext): void {
    if (ctx.map().locked) return
    for (const item of ctx.w.items) {
      if (item.location.kind !== 'inventory' && item.location.kind !== 'equipped') continue
      if (item.location.ownerId !== ctx.w.hero.id) continue
      const component = item.components.find(entry => entry.typeId === 'content:weapon') as Mutable<ComponentState> | undefined
      if (component?.data.enchantment !== 'crystal') continue
      // CrystalRepair only exists after the first proc damaged the weapon.
      if (component.data.crystalDurability === undefined) continue
      const data = component.data as Mutable<Record<string, unknown>>
      const durability = Math.min(100, Number(data.crystalDurability ?? 100) + 0.2)
      data.crystalDurability = durability
      data.crystalVisual = Math.min(100, Math.max(Number(data.crystalVisual ?? durability), durability - 10))
      if (durability === 100) { data.crystalVisual = 100 }
    }
  }
export function corruptDefender(ctx: EnchantProcContext, defender: Mutable<MobState>): Mutable<MobState> | null {
    if (defender.alignment !== 'enemy') return null
    const created = clone(ctx.createMob(defender.typeId, ctx.w.scheduler.nextActorId++, ctx.map(), defender.pos, ctx.random)) as Mutable<MobState>
    created.active = true; created.hp = created.ht; created.pos = defender.pos
    created.alignment = 'ally'; created.enthralled = true; created.corrupted = true
    created.summonerId = ctx.w.hero.id
    created.ai = 'hunting'; created.target = null; created.enemySeen = true; created.alerted = true
    created.time = ctx.w.scheduler.now
    ctx.w.mobs.push(created); ctx.map().mobIds.push(created.id); ctx.w.scheduler.actorOrder.push(created.id)
    ctx.emit('buff', created, ctx.w.hero, { action: 'corrupted' }, created.pos, ctx.w.hero.pos)
    return created
  }
export function bloomingProc(ctx: EnchantProcContext, attacker: CharState, defender: CharState): void {
    const weaponId = attacker.kind === 'hero' ? (attacker as unknown as HeroState).equipment.weapon : null
    const weapon = weaponId ? ctx.w.items.find(entry => entry.id === weaponId) : undefined
    const level = weapon ? Math.max(0, weaponEffectiveLevel(weapon)) : 0
    let plants = Math.fround(Math.fround(1.5 + 0.1 * level))
    plants = ctx.random.Float() < plants % 1 ? Math.ceil(plants) : Math.floor(plants)
    if (plantBloomingGrass(ctx, defender.pos)) plants--
    if (plants <= 0) return
    const map = ctx.map()
    const positions = neighbours8(map.width)
      .map(offset => defender.pos + offset)
      .filter(cell => cell !== attacker.pos)
    // Random.shuffle: Fisher-Yates with one Random.Int per step.
    for (let i = positions.length - 1; i > 0; i--) {
      const j = ctx.random.Int(i + 1)
      const swap = positions[i]!
      positions[i] = positions[j]!
      positions[j] = swap
    }
    if (isAdjacent(map.width, attacker.pos, defender.pos)) positions.push(attacker.pos)
    for (const cell of positions) {
      if (plantBloomingGrass(ctx, cell)) plants--
      if (plants <= 0) return
    }
  }
function plantBloomingGrass(ctx: EnchantProcContext, cell: number): boolean {
    const map = ctx.map()
    if (cell < 0 || cell >= map.terrain.length) return false
    const terrain = map.terrain[cell]
    const plantable = terrain === Terrain.EMPTY || terrain === Terrain.EMPTY_DECO || terrain === Terrain.EMBERS
      || terrain === Terrain.GRASS || terrain === Terrain.FURROWED_GRASS
    if (!plantable || ctx.plantAtCell(cell) !== null) return false
    ctx.setTerrain(cell, map.locked ? Terrain.FURROWED_GRASS : Terrain.HIGH_GRASS)
    ctx.refreshVision()
    ctx.emit('terrain', null, null, { action: 'blooming-grass', cell }, null, cell)
    return true
  }