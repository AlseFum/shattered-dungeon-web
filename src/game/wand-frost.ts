/*
 * Wand of Frost rules, pinned upstream 57a4e06a4caf162446d1c28caa7983f0493fecf0.
 *
 * Upstream sources read in full for this module:
 *   items/wands/WandOfFrost.java
 *   items/wands/DamageWand.java
 *   items/wands/Wand.java
 *   actors/buffs/Frost.java
 *   actors/buffs/Chill.java
 *   actors/buffs/Buff.java (affect/prolong/detach/cooldown)
 *   actors/buffs/FlavourBuff.java
 *   actors/Actor.java (actPriority/TICK/cooldown)
 *   actors/Char.java (damage, immunity, resist)
 *   actors/mobs/Elemental.java (harmfulBuffs)
 *   items/Heap.java (freeze)
 *   items/potions/Potion.java (shatter)
 *   items/food/FrozenCarpaccio.java (cook)
 *   items/bombs/Bomb.java (Fuse.freeze)
 *   actors/blobs/Fire.java / Freezing.java (clear/freeze)
 *   levels/rooms/special/MagicalFireRoom.java (EternalFire.clear)
 *   levels/Level.java (pressCell)
 *   actors/hero/Hero.java (heroDamageIntRange)
 *   items/weapon/melee/MagesStaff.java (Battlemage proc)
 *
 * This module stays engine-free: the engine calls `resolveWandOfFrostZap`
 * from its wand-zap branch and `onWandOfFrostStaffHit` from the Battlemage
 * melee-proc path. Every world mutation stays an explicit context callback, so
 * the engine remains the only owner of item creation, buff attachment, damage
 * and scheduling.
 *
 * Key upstream behaviours modelled here:
 *   - heap.freeze / Fire.clear / EternalFire.clear happen BEFORE the frozen
 *     target check;
 *   - Heap.freeze's `frozen = frozen || fuse.freeze()` is short-circuit
 *     (Heap.java L337), so a lit bomb fuse is only snuffed while no earlier
 *     item in the snapshot already froze the heap. When something froze, an
 *     emptied heap is destroyed and a non-empty heap is re-placed only if it
 *     has a sprite (`sprite != null`);
 *   - damageRoll (including WandEmpower) happens BEFORE the frozen check, so a
 *     frozen target still consumes the damage RNG and WandEmpower charge;
 *   - a frozen target takes no damage, no Chill and no wandProc;
 *   - Chill reduces damage by pow(0.9333f, min(10, cooldown));
 *   - Chill duration is 4+buffedLvl on water and 2+buffedLvl otherwise;
 *   - staff onHit only rolls RNG when Chill exists, uses
 *     (floor(cooldown)-1)/9 * procChanceMultiplier, and the Frost application
 *     is a delayed VFX_PRIO actor so the staff hit's own damage does not break
 *     the freeze.
 *
 * Deliberately NOT hidden here (engine has to provide the exact effect):
 *   - Buff.affect semantics for Chill: an existing Chill is extended by
 *     `turns * resist(Chill)`, not maxed; a new Chill detaches Burning first;
 *     Elemental.harmfulBuffs (FireElemental) damages and refuses the buff;
 *     ICY/Frost immunity refuses it. There is no 10-turn Chill cap.
 *   - Frost.attachTo: detach Burning/Chill, paralysed++, freeze one hero
 *     backpack potion/MysteryMeat (not in VaultLevel), Thief held-item rules.
 *     Frost.detach: paralysed--, and 5 Chill when standing on water.
 *   - Wand.wandProc: Arcane Vision, Warlock SoulMark, Searing Light, Sunray,
 *     Guiding Light/Priest. The caller must run the real talent/subclass rules.
 *   - WandEmpower read/write is modelled at damage-roll time. The current
 *     engine applies its flat `wandEmpowerBonus` after Chill reduction inside
 *     `damage`; that is not equivalent and must move to this callback.
 *   - Hero.heroDamageIntRange rolls the ThirteenLeafClover chance first; when
 *     the trinket is absent (level -1) the chance is 0 but the draw is still
 *     consumed, keeping the RNG stream byte-identical.
 *   - Fire.clear is implemented directly over MapState.hazards. EternalFire
 *     does not exist in the Web state, so it stays a callback.
 */

import type { HazardState, MapState, Mutable } from './contracts'
import type { ItemCategory } from './content'
import { thirteenLeafCloverHeroDamageIntRange } from './trinkets'

export const WAND_OF_FROST_ID = 'item:wand-of-frost' as const
export const WAND_OF_FROST_CHARGES_PER_CAST = 1 as const
export const MYSTERY_MEAT_ID = 'item:mystery-meat' as const
export const FROZEN_CARPACCIO_ID = 'item:frozen-carpaccio' as const

/** `Chill.DURATION`. Only used for documentation/tests of the buff contract. */
export const CHILL_DURATION = 10
/** `Frost.DURATION`. */
export const FROST_DURATION = 10
/** `Math.min(10, ch.buff(Chill.class).cooldown())` in WandOfFrost.onZap. */
export const CHILL_DAMAGE_TURN_CAP = 10
/** The Java float literal `0.9333f`, kept float32-rounded. */
export const CHILL_DAMAGE_FACTOR = Math.fround(0.9333)
/** `Actor.VFX_PRIO` used by the delayed staff-freeze FlavourBuff. */
export const FROST_STAFF_PROC_PRIORITY = 100

/** The RNG subset used by WandOfFrost and DamageWand. */
export interface WandFrostRng {
  Float(): number
  NormalIntRange(min: number, max: number): number
}

export interface WandFrostTarget {
  readonly id: number
  readonly cell: number
}

/** `Ballistica` fields consumed by WandOfFrost.onZap. */
export interface WandFrostBolt {
  readonly collisionPos: number
  /** Full projectile path, including tiles after collision (`Ballistica.path`). */
  readonly path: readonly number[]
  /** Index of collisionPos in `path` (`Ballistica.dist`). */
  readonly dist: number
}

export interface WandFrostHeapItem {
  readonly id: string
  readonly typeId: string
  readonly category: ItemCategory
  readonly unique: boolean
  readonly quantity: number
  /** Upstream `((Bomb) item).fuse != null`; absent/false means the fuse is out. */
  readonly fuseLit?: boolean
}

export interface WandFrostHeap {
  readonly cell: number
  /** Upstream `Heap.Type`; only the plain `heap` type is freezeable. */
  readonly type: string
  readonly items: readonly WandFrostHeapItem[]
}

export interface WandFrostEmpower {
  /** Upstream `WandEmpower.dmgBoost`. */
  readonly bonus: number
  /** Upstream `WandEmpower.left`; decremented per damage roll, detached at 0. */
  readonly left: number
}

/** `WandOfFrost.min(int lvl)`. */
export function wandOfFrostMin(level: number): number {
  return 2 + level
}

/** `WandOfFrost.max(int lvl)`. */
export function wandOfFrostMax(level: number): number {
  return 8 + 5 * level
}

/**
 * `DamageWand.damageRoll` without the sound/UI branch:
 * `Hero.heroDamageIntRange(min, max)`, then `WandEmpower.dmgBoost`, then
 * `emp.left--` and detach at <= 0.
 *
 * `Hero.heroDamageIntRange` is the ThirteenLeafClover entry point: it consumes
 * the chance Float and, when the trinket alters the roll, `alterDamageRoll`
 * instead of `NormalIntRange`. `readCloverLevel` is optional so callers that do
 * not model trinkets keep the chance-0 draw (level -1). The caller-owned
 * empower read/write keeps the engine's hero state authoritative.
 */
export function wandOfFrostDamageRoll(
  ctx: {
    readonly rng: WandFrostRng
    readWandEmpower(): WandFrostEmpower | null
    writeWandEmpower(value: WandFrostEmpower | null): void
    readonly readCloverLevel?: () => number
  },
  level: number,
): number {
  let damage = thirteenLeafCloverHeroDamageIntRange(
    ctx.rng,
    wandOfFrostMin(level),
    wandOfFrostMax(level),
    ctx.readCloverLevel?.() ?? -1,
  )
  const empower = ctx.readWandEmpower()
  if (empower !== null) {
    damage += empower.bonus
    const left = empower.left - 1
    ctx.writeWandEmpower(left <= 0 ? null : { bonus: empower.bonus, left })
  }
  return damage
}

/**
 * `Math.pow(0.9333f, Math.min(10, cooldown))`.
 *
 * 0.9333f is converted to double by Java before Math.pow; keeping the fround
 * here matters for exact damage parity at the 10-turn boundary.
 */
export function chillDamageFactor(remainingTurns: number): number {
  return Math.pow(CHILL_DAMAGE_FACTOR, Math.min(CHILL_DAMAGE_TURN_CAP, remainingTurns))
}

/** `(int)Math.round(damage * Math.pow(0.9333f, chillturns))`. */
export function chillDamageAfterReduction(rawDamage: number, remainingTurns: number): number {
  return Math.round(rawDamage * chillDamageFactor(remainingTurns))
}

/** WandOfFrost.onZap: `water ? 4+buffedLvl() : 2+buffedLvl()`. */
export function chillTurnsForZap(level: number, onWater: boolean): number {
  return (onWater ? 4 : 2) + level
}

/**
 * `Wand.procChanceMultiplier`: only an active EmpoweredStrikeTracker changes
 * the chance; the tracker value is `1f + pointsInTalent/2f`.
 */
export function wandProcChanceMultiplier(
  pointsInEmpoweredStrike: number,
  hasEmpoweredStrikeTracker: boolean,
): number {
  if (!hasEmpoweredStrikeTracker) return 1
  return Math.fround(1 + Math.fround(pointsInEmpoweredStrike / 2))
}

export interface WandFrostHeapFreezeContext {
  replaceHeapItem(
    heap: WandFrostHeap,
    item: WandFrostHeapItem,
    replacement: { readonly typeId: string; readonly quantity: number },
  ): void
  removeHeapItem(heap: WandFrostHeap, item: WandFrostHeapItem): void
  shatterPotion(cell: number, item: WandFrostHeapItem): void
  /** `Bomb.Fuse.freeze()`: true only when a live fuse was snuffed. */
  freezeBombFuse(item: WandFrostHeapItem): boolean
  heapIsEmpty(heap: WandFrostHeap): boolean
  destroyHeap(heap: WandFrostHeap): void
  /**
   * Upstream only re-places the existing heap sprite (`sprite != null`); no
   * gameplay state. The callback must not create a sprite for a heap that has
   * none.
   */
  refreshHeap(heap: WandFrostHeap): void
}

/**
 * `Heap.freeze()`.
 *
 * Only plain heaps are affected. The item snapshot is important because
 * upstream uses `items.toArray(...)`: a MysteryMeat replacement and potion
 * removals must not disturb iteration. Returns whether anything was frozen
 * (upstream's local `frozen`, which controls destroy/re-place).
 */
export function freezeHeap(ctx: WandFrostHeapFreezeContext, heap: WandFrostHeap): boolean {
  if (heap.type !== 'heap') return false

  let frozen = false
  for (const item of [...heap.items]) {
    if (item.typeId === MYSTERY_MEAT_ID) {
      ctx.replaceHeapItem(heap, item, { typeId: FROZEN_CARPACCIO_ID, quantity: item.quantity })
      frozen = true
    } else if (item.category === 'potion' && !item.unique) {
      ctx.removeHeapItem(heap, item)
      ctx.shatterPotion(heap.cell, item)
      frozen = true
    } else if (item.category === 'bomb' && item.fuseLit === true) {
      // Upstream is `frozen = frozen || ((Bomb) item).fuse.freeze();`. Java
      // `||` short-circuits, so once an earlier item froze this heap a later
      // lit fuse keeps burning. Replicate that side effect exactly.
      if (!frozen && ctx.freezeBombFuse(item)) frozen = true
    }
  }

  if (frozen) {
    if (ctx.heapIsEmpty(heap)) ctx.destroyHeap(heap)
    else ctx.refreshHeap(heap)
  }
  return frozen
}

/**
 * `Fire.clear(cell)` over the Web `MapState.hazards` fire blob.
 *
 * Upstream decrements `volume` and zeroes `cur[cell]`; the Web hazard stores
 * per-cell intensity aligned with cells. Removing the last cell removes the
 * hazard. A zero/absent intensity at the cell is a no-op, mirroring
 * `Fire.clear` on a cell that has no fire (WandOfFrost only calls it when the
 * blob volume is non-zero, not per-cell).
 */
export function clearFireHazardCell(map: Mutable<MapState>, cell: number): boolean {
  const hazards = [...(map.hazards ?? [])] as Mutable<HazardState>[]
  let cleared = false

  for (let index = 0; index < hazards.length; index++) {
    const hazard = hazards[index]!
    if (hazard.kind !== 'fire') continue

    const intensity = hazard.intensity
    const nextCells: number[] = []
    const nextIntensity: number[] = []
    let removed = false

    hazard.cells.forEach((candidate, position) => {
      const value = intensity === undefined ? 1 : (intensity[position] ?? 0)
      if (candidate === cell && value > 0) {
        removed = true
        return
      }
      nextCells.push(candidate)
      if (intensity !== undefined) nextIntensity.push(value)
    })

    if (!removed) continue
    cleared = true
    if (nextCells.length === 0) {
      hazards.splice(index, 1)
      index--
    } else if (intensity === undefined) {
      hazards[index] = { ...hazard, cells: nextCells }
    } else {
      hazards[index] = { ...hazard, cells: nextCells, intensity: nextIntensity }
    }
  }

  if (cleared) map.hazards = hazards
  return cleared
}

export interface WandFrostZapContext extends WandFrostHeapFreezeContext {
  readonly rng: WandFrostRng
  readonly map: Mutable<MapState>
  heapAt(cell: number): WandFrostHeap | null
  /** `EternalFire.clear(cell)`; it fully clears the whole blob when it hits. */
  clearEternalFire(cell: number): boolean
  /** `Actor.findChar(bolt.collisionPos)`, including the hero. */
  findCharacter(cell: number): WandFrostTarget | null
  hasFrost(target: WandFrostTarget): boolean
  /** `ch.buff(Chill.class).cooldown()`, or null when Chill is absent. */
  chillRemaining(target: WandFrostTarget): number | null
  readWandEmpower(): WandFrostEmpower | null
  writeWandEmpower(value: WandFrostEmpower | null): void
  /**
   * ThirteenLeafClover level for `Hero.heroDamageIntRange`; omitted/-1 keeps
   * the chance-0 check draw.
   */
  readonly readCloverLevel?: () => number
  /** `wandProc(ch, chargesPerCast())`; must run the real talent/subclass rules. */
  wandProc(target: WandFrostTarget, charges: number): void
  /** `ch.damage(damage, WandOfFrost.this)`, including source immunity/resist. */
  damage(target: WandFrostTarget, amount: number): void
  isAlive(target: WandFrostTarget): boolean
  /** `Buff.affect(target, Chill.class, turns)` with exact Chill semantics. */
  affectChill(target: WandFrostTarget, turns: number): void
  /** `Dungeon.level.pressCell(cell)` when the bolt hits no character. */
  pressCell(cell: number): void
  /** `sprite.burst(0xFF99CCFF, buffedLvl()/2 + 2)` when Chill was absent. */
  burst?(target: WandFrostTarget, quantity: number): void
  /**
   * Optional parity hook for `Assets.Sounds.HIT_MAGIC`'s
   * `Random.Float(0.87f, 1.15f)` draw. The Web audio layer may leave this
   * unset to keep presentation randomness out of the gameplay RNG; upstream
   * consumes the draw, so a strict replay should implement it.
   */
  playHitMagicSound?(): void
}

export interface WandFrostZapResult {
  readonly hadTarget: boolean
  readonly frozenHeap: boolean
  readonly clearedFire: boolean
  readonly clearedEternalFire: boolean
  /** Damage before the frozen check and before Chill reduction; null with no target. */
  readonly rolledDamage: number | null
  /** Damage passed to `Char.damage`; null when frozen or no target. */
  readonly dealtDamage: number | null
  readonly frozen: boolean
  /** `min(10, cooldown)` used for reduction; null if no Chill/no target. */
  readonly chillReductionTurns: number | null
  /** Raw turns passed to `Buff.affect(Chill)`, 4+lvl on water / 2+lvl otherwise. */
  readonly chillAppliedTurns: number | null
  readonly pressedCell: boolean
}

/**
 * `WandOfFrost.onZap(Ballistica)`.
 *
 * Order is critical and follows upstream exactly:
 *   1. heap.freeze()
 *   2. Fire.clear(collisionPos)
 *   3. EternalFire.clear(collisionPos) and, if the path continues past the
 *      collision, EternalFire.clear(path[dist+1])
 *   4. find target; if none pressCell and stop
 *   5. damageRoll() (RNG + WandEmpower happen even for a frozen target)
 *   6. frozen target stops here
 *   7. Chill reduction (min 10 turns) or the visual burst
 *   8. wandProc, damage, HIT_MAGIC sound
 *   9. if still alive, apply 4+lvl (water) / 2+lvl Chill
 */
export function resolveWandOfFrostZap(
  ctx: WandFrostZapContext,
  bolt: WandFrostBolt,
  level: number,
): WandFrostZapResult {
  const heap = ctx.heapAt(bolt.collisionPos)
  const frozenHeap = heap !== null && freezeHeap(ctx, heap)

  const clearedFire = clearFireHazardCell(ctx.map, bolt.collisionPos)

  let clearedEternalFire = ctx.clearEternalFire(bolt.collisionPos)
  if (bolt.path.length > bolt.dist + 1) {
    const next = bolt.path[bolt.dist + 1]
    if (next !== undefined && ctx.clearEternalFire(next)) clearedEternalFire = true
  }

  const target = ctx.findCharacter(bolt.collisionPos)
  if (target === null) {
    ctx.pressCell(bolt.collisionPos)
    return {
      hadTarget: false,
      frozenHeap,
      clearedFire,
      clearedEternalFire,
      rolledDamage: null,
      dealtDamage: null,
      frozen: false,
      chillReductionTurns: null,
      chillAppliedTurns: null,
      pressedCell: true,
    }
  }

  // DamageWand.damageRoll() runs before the Frost check upstream, so a frozen
  // target still consumes the RNG draws and WandEmpower charge.
  const rolledDamage = wandOfFrostDamageRoll(ctx, level)

  if (ctx.hasFrost(target)) {
    return {
      hadTarget: true,
      frozenHeap,
      clearedFire,
      clearedEternalFire,
      rolledDamage,
      dealtDamage: null,
      frozen: true,
      chillReductionTurns: null,
      chillAppliedTurns: null,
      pressedCell: false,
    }
  }

  const remainingChill = ctx.chillRemaining(target)
  let dealtDamage = rolledDamage
  let chillReductionTurns: number | null = null
  if (remainingChill !== null) {
    chillReductionTurns = Math.min(CHILL_DAMAGE_TURN_CAP, remainingChill)
    dealtDamage = chillDamageAfterReduction(rolledDamage, chillReductionTurns)
  } else {
    ctx.burst?.(target, Math.trunc(level / 2) + 2)
  }

  ctx.wandProc(target, WAND_OF_FROST_CHARGES_PER_CAST)
  ctx.damage(target, dealtDamage)
  ctx.playHitMagicSound?.()

  let chillAppliedTurns: number | null = null
  if (ctx.isAlive(target)) {
    chillAppliedTurns = chillTurnsForZap(level, ctx.map.water[target.cell] === true)
    ctx.affectChill(target, chillAppliedTurns)
  }

  return {
    hadTarget: true,
    frozenHeap,
    clearedFire,
    clearedEternalFire,
    rolledDamage,
    dealtDamage,
    frozen: false,
    chillReductionTurns,
    chillAppliedTurns,
    pressedCell: false,
  }
}

export interface WandFrostStaffHitContext {
  readonly rng: WandFrostRng
  chillRemaining(defender: WandFrostTarget): number | null
  /** `Wand.procChanceMultiplier(attacker)`, from the EmpoweredStrikeTracker. */
  procChanceMultiplier(attacker: WandFrostTarget): number
  /**
   * Attach the one-shot FlavourBuff at `priority` (Actor.VFX_PRIO). Its `act`
   * body must call `applyWandOfFrostStaffFreeze`; it must NOT apply Frost
   * during onHit, because the staff hit's own damage runs afterwards and
   * `Char.damage` would immediately detach the fresh Frost.
   */
  scheduleDelayedFreeze(defender: WandFrostTarget, duration: number, priority: number): void
}

export interface WandFrostStaffHitResult {
  readonly chillTurns: number | null
  readonly procChanceMultiplier: number | null
  readonly procChance: number | null
  readonly roll: number | null
  readonly triggered: boolean
  /** `Math.round(Frost.DURATION * max(1, procChance))`; null when not triggered. */
  readonly frostDuration: number | null
  readonly scheduled: boolean
}

/**
 * `WandOfFrost.onHit(MagesStaff, Char attacker, Char defender, int damage)`.
 *
 * The `damage` argument is unused upstream. RNG is drawn only when Chill is
 * present, even when the computed chance is <= 0. The freeze is never applied
 * here: upstream attaches a delayed FlavourBuff with `actPriority = VFX_PRIO`.
 */
export function onWandOfFrostStaffHit(
  ctx: WandFrostStaffHitContext,
  attacker: WandFrostTarget,
  defender: WandFrostTarget,
): WandFrostStaffHitResult {
  const chillTurns = ctx.chillRemaining(defender)
  if (chillTurns === null) {
    return {
      chillTurns: null,
      procChanceMultiplier: null,
      procChance: null,
      roll: null,
      triggered: false,
      frostDuration: null,
      scheduled: false,
    }
  }

  const multiplier = ctx.procChanceMultiplier(attacker)
  // ((int)Math.floor(chill.cooldown()) - 1)/9f, then float multiply.
  const baseChance = Math.fround((Math.floor(chillTurns) - 1) / 9)
  const procChance = Math.fround(baseChance * Math.fround(multiplier))
  const roll = ctx.rng.Float()
  const triggered = roll < procChance

  if (!triggered) {
    return {
      chillTurns,
      procChanceMultiplier: multiplier,
      procChance,
      roll,
      triggered: false,
      frostDuration: null,
      scheduled: false,
    }
  }

  const powerMulti = Math.max(1, procChance)
  const frostDuration = Math.round(Math.fround(FROST_DURATION * powerMulti))
  ctx.scheduleDelayedFreeze(defender, frostDuration, FROST_STAFF_PROC_PRIORITY)

  return {
    chillTurns,
    procChanceMultiplier: multiplier,
    procChance,
    roll,
    triggered: true,
    frostDuration,
    scheduled: true,
  }
}

/** The delayed FlavourBuff.act body: `Buff.affect(target, Frost.class, duration)`. */
export function applyWandOfFrostStaffFreeze(
  ctx: { affectFrost(target: WandFrostTarget, duration: number): void },
  target: WandFrostTarget,
  duration: number,
): void {
  ctx.affectFrost(target, duration)
}
