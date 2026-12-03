/**
 * `Honeypot` / `ShatteredPot` / `Bee` slice at the pinned commit.
 *
 * Shattering or throwing a honeypot spawns one Bee scaled to the current depth
 * and leaves a ShatteredPot. `ShatteredPot`'s bee-home link follows the pot:
 * pickup moves it to the holder, drop/throw/trap relocation to the cell, and a
 * heap explosion clears it. `Bee.chooseEnemy`/`getCloser` use those fields.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Cell, type Mutable, type ItemState, type MobState } from './contracts'
import { neighbours4, ballistica, BallisticaFlags } from './grid'
import { requireRule } from './validation'

const HONEYPOT = 'item:honeypot'
const SHATTERED_POT = 'item:shattered-pot'
const BEE = 'mob:bee'

/** `Bee.spawn(level)`: HT=(2+level)*4, defenseSkill=9+level. */
export function spawnBeeImpl(this: Engine, pos: Cell, level: number, potPos: number, potHolder: number): Mutable<MobState> {
  const map = this.map()
  const id = this.w.scheduler.nextActorId++
  const bee = this.dep.createMob(BEE as never, id, map, pos) as Mutable<MobState>
  bee.pos = pos
  bee.ht = (2 + level) * 4
  bee.hp = bee.ht
  bee.flying = true
  bee.ai = 'hunting'
  bee.alerted = true
  bee.enemyId = this.w.hero.id
  bee.beeLevel = level
  bee.beePotPos = potPos
  bee.beePotHolder = potHolder
  bee.time = this.w.scheduler.now
  bee.active = true
  this.w.mobs.push(bee)
  ;(map as Mutable<typeof map>).mobIds = [...map.mobIds, id]
  this.w.scheduler.actorOrder.push(id)
  this.emit('buff', bee, this.w.hero, { action: 'bee-spawn', level, potPos }, pos, pos)
  return bee
}

/** `Honeypot.shatter`: choose a free adjacent cell, else leave the pot intact. */
function shatterAt(this: Engine, pos: Cell, potHolder: number): boolean {
  const map = this.map()
  let landing = pos
  if (this.occupied().includes(pos)) {
    const candidates = neighbours4(map.width).map(offset => pos + offset)
      .filter(cell => cell >= 0 && cell < map.terrain.length && map.passable[cell] && !map.solid[cell] && !this.occupied().includes(cell))
    if (candidates.length === 0) return false
    landing = candidates[this.random.Int(candidates.length)]!
  }
  const level = this.map().depth
  spawnBeeImpl.call(this, landing, level, pos, potHolder)
  return true
}

/** `Honeypot.execute(AC_SHATTER)`. */
export function shatterHoneypotImpl(this: Engine, item: Mutable<ItemState>): void {
  requireRule(item.typeId === HONEYPOT && item.location.kind === 'inventory' && item.location.ownerId === this.w.hero.id, 'invalid-target', 'The honeypot must be carried')
  const hero = this.w.hero
  if (!shatterAt.call(this, hero.pos, hero.id)) return
  this.consume(item, 'consume')
  this.giveItem(SHATTERED_POT as never)
  this.spend(hero, 1)
  this.emit('item', hero, null, { action: 'honeypot-shatter', cell: hero.pos }, hero.pos, hero.pos)
}

/** `Honeypot.onThrow`: pit throws fall through (item lost), otherwise shatter. */
export function throwHoneypotImpl(this: Engine, item: Mutable<ItemState>, cell: Cell): void {
  const map = this.map()
  requireRule(this.validCell(cell) && cell !== this.w.hero.pos, 'invalid-target', 'Target must be a different map cell')
  requireRule(!!map.heroFov[cell], 'invalid-target', 'Target cell is not visible')
  const shot = ballistica(this.w.hero.pos, cell, BallisticaFlags.PROJECTILE, {
    width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit,
    hasChar: c => this.occupied().includes(c),
  })
  const landing = shot.collisionPos
  this.consume(item, 'throw')
  if (!map.pit[landing]) {
    shatterAt.call(this, landing, -1)
    this.spawnItem(SHATTERED_POT as never, landing, 1)
  }
  this.spend(this.w.hero, 1)
  this.emit('item', this.w.hero, null, { action: 'honeypot-throw', cell: landing, shattered: !map.pit[landing] }, this.w.hero.pos, landing)
}


/** Minimal engine view needed by the pot/bee relinking helpers. */
interface PotWorld { readonly w: { readonly mobs: readonly MobState[] } }

/** `ShatteredPot.findBees`: enemy bees whose pot home is on `potPos`. */
export function potBeesAtImpl(this: PotWorld, potPos: Cell, limit: number): Mutable<MobState>[] {
  return (this.w.mobs.filter(mob => mob.active && mob.typeId === BEE && mob.alignment !== 'ally' && mob.beePotPos === potPos) as Mutable<MobState>[]).slice(0, limit)
}

/** `ShatteredPot.findBees`: enemy bees whose pot home is on `holderId`'s person. */
export function potBeesHeldByImpl(this: PotWorld, holderId: number, limit: number): Mutable<MobState>[] {
  return (this.w.mobs.filter(mob => mob.active && mob.typeId === BEE && mob.alignment !== 'ally' && mob.beePotHolder === holderId) as Mutable<MobState>[]).slice(0, limit)
}

/** `ShatteredPot.updateBee`: `-1` means "no cell", `null` means "no holder". */
function updatePotBee(bee: Mutable<MobState>, cell: Cell, holderId: number): void {
  bee.beePotPos = cell
  bee.beePotHolder = holderId
}

/** `ShatteredPot.pickupPot`: the carried pot reclaims `quantity` bees at `potPos`. */
export function pickupPotImpl(this: PotWorld, pot: Mutable<ItemState>, potPos: Cell, holderId: number): void {
  for (const bee of potBeesAtImpl.call(this, potPos, pot.quantity)) updatePotBee(bee, -1, holderId)
}

/** `ShatteredPot.dropPot`: the holder lets go, so `quantity` bees home on `dropPos`. */
export function dropPotImpl(this: PotWorld, pot: Mutable<ItemState>, holderId: number, dropPos: Cell): void {
  for (const bee of potBeesHeldByImpl.call(this, holderId, pot.quantity)) updatePotBee(bee, dropPos, -1)
}

/** `ShatteredPot.movePot`: a trap relocated the pot; its bees follow the new cell. */
export function movePotImpl(this: PotWorld, pot: Mutable<ItemState>, oldPos: Cell, newPos: Cell): void {
  for (const bee of potBeesAtImpl.call(this, oldPos, pot.quantity)) updatePotBee(bee, newPos, -1)
}

/** `ShatteredPot.destroyPot`: the pot was blown up, so its bees lose the home. */
export function destroyPotImpl(this: PotWorld, pot: Mutable<ItemState>, potPos: Cell): void {
  for (const bee of potBeesAtImpl.call(this, potPos, pot.quantity)) updatePotBee(bee, -1, -1)
}

/** `Bee.chooseEnemy` / `getCloser` pot-home slice before the generic AI turn. */
export function beePreTurnImpl(this: Engine, mob: Mutable<MobState>): void {
  if (mob.typeId !== 'mob:bee' || mob.alignment === 'ally') return
  const pot = mob.beePotPos ?? -1
  if (pot < 0) return
  const map = this.map()
  const holder = mob.beePotHolder ?? -1
  if (holder >= 0) {
    const target = holder === this.w.hero.id ? this.w.hero : this.w.mobs.find(entry => entry.id === holder && entry.active && entry.hp > 0)
    if (target) { mob.enemyId = target.id; mob.ai = 'hunting'; return }
  }
  const nearby = this.w.mobs.filter(entry => entry.active && entry.hp > 0 && entry.levelId === map.id && entry.id !== mob.id
    && entry.alignment !== 'neutral' && entry.alignment !== mob.alignment && this.distance(entry.pos, pot) <= 3)
  let closest: Mutable<MobState> | null = null
  for (const candidate of nearby) {
    if (!closest || this.distance(candidate.pos, mob.pos) < this.distance(closest.pos, mob.pos)) closest = candidate
  }
  if (closest) { mob.enemyId = closest.id; mob.ai = 'hunting'; return }
  if (this.distance(this.w.hero.pos, pot) <= 3 && this.w.hero.active && this.w.hero.hp > 0) {
    mob.enemyId = this.w.hero.id
    mob.ai = 'hunting'
    return
  }
  mob.enemyId = null
  mob.ai = 'wandering'
  mob.target = pot
}
