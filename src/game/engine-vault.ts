/**
 * Dwarven-vault runtime wiring: `VaultFinalRoom.processHeroStep`, the
 * `VaultBossElemental` form/bracket slice and `VaultLevel.unseal`.
 *
 * The boss slice covers spawn form draw, HP-bracket form cycling and death
 * unsealing. Form-specific special/environment attacks and resist/weak
 * modifiers are explicit gaps in the content definition.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { SHAKE_LIGHTNING, type Mutable, type MapState, type MobState } from './contracts'
import type { ItemDefinition } from './content'
import { Terrain } from './terrain'
import { BallisticaFlags, ballistica, ballisticaSubPath, neighbours8, neighbours9, trueDistance } from './grid'
import { coneAoe } from './cone'
import { readVaultFinal } from './vault-final'
import { consumeVaultHazardFreebieImpl } from './engine-imp-vault'
import { setupVaultEnvironmentImpl } from './vault-boss-env'
import { vaultBossPinCushionRemoverImpl } from './engine-pin-cushion'

const BOSS_TYPE_ID = 'mob:vault-boss-elemental'
const BOSS_FORMS = ['fire', 'frost', 'shock'] as const

/** `VaultFinalRoom.processHeroStep`: warnings, preparation check and summon. */
export function vaultFinalStepImpl(this: Engine): void {
  const map = this.map()
  if (map.typeId !== 'level:vault') return
  const final = readVaultFinal(map)
  if (!final || final.data.lockTriggered) return
  const hero = this.w.hero
  const width = map.width
  const hx = hero.pos % width, hy = Math.trunc(hero.pos / width)
  const lx = final.data.lockedDoor % width, ly = Math.trunc(final.data.lockedDoor / width)
  const distance = Math.max(Math.abs(hx - lx), Math.abs(hy - ly))
  const data = final.data as Mutable<typeof final.data>
  if (distance <= 3) {
    let bossCell = final.data.bossCell
    if (this.w.mobs.some(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.pos === bossCell) || hero.pos === bossCell) {
      const candidates = neighbours8(width).map(offset => bossCell + offset)
        .filter(cell => cell >= 0 && cell < map.terrain.length && map.passable[cell] && !map.solid[cell]
          && !this.w.mobs.some(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.pos === cell)
          && hero.pos !== cell)
      if (candidates.length === 0) return
      bossCell = candidates[this.random.Int(candidates.length)]!
    }
    this.setTerrain(final.data.entryDoor, Terrain.LOCKED_DOOR)
    const id = this.w.scheduler.nextActorId++
    const boss = this.dep.createMob(BOSS_TYPE_ID, id, map, bossCell) as Mutable<MobState>
    boss.pos = bossCell
    boss.active = true
    boss.ai = 'hunting'
    boss.alerted = true
    boss.enemyId = hero.id
    const form = this.random.Int(3)
    ;(boss as Mutable<MobState>).vaultBossForm = BOSS_FORMS[form]!
    ;(boss as Mutable<MobState>).vaultBossFormChances = [2, 2, 2].map((chance, index) => index === form ? chance - 1 : chance)
    ;(boss as Mutable<MobState>).vaultBossEnvCooldown = this.random.NormalIntRange(10, 15)
    ;(boss as Mutable<MobState>).vaultBossSpCooldown = this.random.NormalIntRange(6, 10)
    ;(boss as Mutable<MobState>).vaultBossSpTarget = -1
    ;(boss as Mutable<MobState>).vaultBossLastEnemyPos = hero.pos
    ;(boss as Mutable<MobState>).vaultBossLightningOfs = 0
    boss.time = Math.fround(this.w.scheduler.now + 1)
    this.w.mobs.push(boss)
    ;(map as Mutable<MapState>).mobIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    data.lockTriggered = true
    ;(map as Mutable<typeof map>).locked = true
    this.setTerrain(final.data.lockedDoor, Terrain.LOCKED_DOOR)
    this.refreshVision()
    this.emit('level', boss, hero, { action: 'vault-boss-summoned', form: BOSS_FORMS[form]! }, bossCell, final.data.entryDoor)
    return
  }
  if (distance === 4 && data.warnState < 2) {
    this.emit('log', null, null, { action: 'vault-final-warning', messageKey: 'levels.rooms.quest.vault.vaultfinalroom.final_warning' })
    data.warnState = 2
    return
  }
  if (distance >= 5 && data.warnState === 2) { data.warnState = 1; return }
  if (distance <= 10 && data.warnState < 1) {
    const prepared = vaultHeroPrepared.call(this)
    this.emit('log', null, null, {
      action: 'vault-imp-warning', prepared,
      messageKey: prepared ? 'levels.rooms.quest.vault.vaultfinalroom.imp_warning_prepared' : 'levels.rooms.quest.vault.vaultfinalroom.imp_warning_unprepared',
    })
    data.warnState = 1
    return
  }
  if (distance > 12) data.warnState = 0
}

/** T2 melee/thrown/armor/wand check plus `Imp.Quest.mirrorUsed`. */
function vaultHeroPrepared(this: Engine): boolean {
  const criteria = [false, false, false, false]
  const hero = this.w.hero
  const ids = [...hero.inventory, ...Object.values(hero.equipment).filter((id): id is string => !!id)]
  for (const id of ids) {
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.level < 2) continue
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    if (!definition || definition.kind !== 'item') continue
    if (item.typeId === 'item:mages-staff') criteria[2] = true
    else if (definition.weapon) criteria[definition.weapon.weaponClass === 'missile' ? 1 : 0] = true
    else if (definition.category === 'armor') criteria[2] = true
    else if (definition.category === 'wand') criteria[3] = true
  }
  return criteria.every(Boolean) && hero.vaultMirrorUsed === true
}

/** `VaultBossElemental.changeForm`: weighted form reroll, cooldown reset. */
export function vaultBossChangeFormImpl(this: Engine, mob: Mutable<MobState>): void {
  const chances = [...(mob.vaultBossFormChances ?? [2, 2, 2])]
  const current = BOSS_FORMS.indexOf((mob.vaultBossForm ?? 'fire') as typeof BOSS_FORMS[number])
  let next = current
  for (let attempt = 0; attempt < 100 && next === current; attempt++) next = this.random.chances(chances)
  if (next === current) next = (current + 1) % 3
  chances[next] = Math.max(0, chances[next]! - 1)
  mob.vaultBossForm = BOSS_FORMS[next]!
  mob.vaultBossFormChances = chances
  mob.vaultBossEnvCooldown = Math.trunc((mob.vaultBossEnvCooldown ?? 10) / 2)
  mob.vaultBossSpCooldown = 0
  mob.vaultBossSpTarget = -1
  mob.vaultBossWeakAnnounced = false
  const opposing = BOSS_FORMS[next] === 'fire' ? ['buff:chill', 'buff:frost'] : BOSS_FORMS[next] === 'frost' ? ['buff:burning'] : []
  if (opposing.length > 0) {
    for (const buff of this.w.actors.filter(actor => mob.buffIds.includes(actor.id) && opposing.includes(actor.typeId))) buff.active = false
    ;(mob as Mutable<MobState>).buffIds = mob.buffIds.filter(id => {
      const buff = this.w.actors.find(actor => actor.id === id)
      return !buff || !opposing.includes(buff.typeId)
    })
  }
  this.emit('buff', mob, null, { action: 'vault-boss-form', form: BOSS_FORMS[next]! }, mob.pos, mob.pos)
  // `setElementalForm` always affects `PinCushionRemover` ("always remove
  // pincushion as we're either leaving or entering frost form"), so a form
  // change clears the stuck missiles even when the result is frost. Upstream
  // reads `this.form` before the assignment, so grouping follows the form
  // being left.
  vaultBossPinCushionRemoverImpl.call(this, mob, BOSS_FORMS[current] === 'fire')
}

/**
 * `VaultBossElemental.damage` bracket gate: HP is capped at the previous
 * bracket boundary and the form changes when a new 120-HP bracket is entered.
 */
export function vaultBossBracketDamageImpl(this: Engine, mob: Mutable<MobState>, amount: number, previousHp: number): void {
  const bracket = Math.trunc(mob.ht / 5)
  mob.hp = Math.max(0, mob.hp - amount)
  if (bracket > 0 && mob.hp > 0) {
    const current = Math.ceil(previousHp / bracket)
    if (mob.hp <= (current - 1) * bracket) {
      mob.hp = Math.max(mob.hp, (current - 2) * bracket)
      vaultBossChangeFormImpl.call(this, mob)
    }
  }
}

/** `VaultLevel.unseal` + `VaultFinalRoom.unlock`. */
export function vaultBossDeathImpl(this: Engine, mob: Mutable<MobState>): void {
  const map = this.map() as Mutable<MapState>
  map.locked = false
  const final = readVaultFinal(map)
  if (final) {
    this.setTerrain(final.data.entryDoor, Terrain.DOOR)
    this.setTerrain(final.data.lockedDoor, Terrain.DOOR)
  }
  for (const heap of map.heaps) {
    for (const itemId of heap.itemIds) {
      const item = this.w.items.find(entry => entry.id === itemId)
      if (item?.typeId === 'item:ring' || item?.typeId.startsWith('item:ring-')) {
        ;(item as Mutable<typeof item>).levelKnown = true
        ;(item as Mutable<typeof item>).identified = true
      }
    }
  }
  const lockedFloor = this.w.actors.find(actor => actor.active && actor.typeId === 'buff:locked-floor')
  if (lockedFloor) {
    lockedFloor.active = false
    this.w.hero.buffIds = this.w.hero.buffIds.filter(id => id !== lockedFloor.id)
  }
  this.refreshVision()
  this.emit('level', mob, this.w.hero, { action: 'vault-boss-defeated' }, mob.pos, null)
}


/** Bracket gate when the caller already applied the HP loss. */
export function vaultBossBracketAfterImpl(this: Engine, mob: Mutable<MobState>, previousHp: number): void {
  if (mob.hp <= 0) return
  const bracket = Math.trunc(mob.ht / 5)
  if (bracket <= 0) return
  const current = Math.ceil(previousHp / bracket)
  if (mob.hp <= (current - 1) * bracket) {
    mob.hp = Math.max(mob.hp, (current - 2) * bracket)
    vaultBossChangeFormImpl.call(this, mob)
  }
}


/**
 * `VaultBossElemental.act` special-attack slice: fireball 3×3 ignition, frost
 * cone wave and shock bolt. Environment attacks (fire wall / frost vortex /
 * lightning chase) remain explicit gaps.
 */
export function vaultBossTurnImpl(this: Engine, mob: Mutable<MobState>): boolean {
  if (mob.typeId !== BOSS_TYPE_ID) return false
  const map = this.map()
  const hero = this.w.hero
  const form = mob.vaultBossForm ?? 'fire'
  // `PinCushionRemover` acts at VFX priority, before the boss's own action.
  // `add(PinCushion)` only schedules it outside frost form, so a stack stuck
  // while frozen survives until the next form change detaches it.
  if (form !== 'frost') vaultBossPinCushionRemoverImpl.call(this, mob, form === 'fire')
  const target = mob.vaultBossSpTarget ?? -1
  let shockedHero = false
  if (target >= 0) {
    const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid }
    const victims = [hero, ...this.w.mobs].filter(char => char.active && char.hp > 0 && char.levelId === map.id && char.id !== mob.id)
    if (form === 'fire') {
      const seeds: { cell: number; intensity: number }[] = []
      for (const offset of neighbours9(map.width)) {
        const cell = target + offset
        if (cell < 0 || cell >= map.terrain.length || map.solid[cell]) continue
        seeds.push({ cell, intensity: 2 })
        for (const victim of victims) {
          if (victim.pos !== cell) continue
          this.addBuff(victim, 'burning', 4)
          if (victim.id === hero.id && !consumeVaultHazardFreebieImpl.call(this)) this.addQuestScore(3, -100)
        }
      }
      this.igniteFire(seeds)
    } else if (form === 'frost') {
      const cone = coneAoe(mob.pos, target, 10, 50, BallisticaFlags.STOP_SOLID, world)
      const seen = new Set<number>()
      for (const cell of cone.cells) {
        if (seen.has(cell)) continue
        seen.add(cell)
        for (const victim of victims) {
          if (victim.pos !== cell || trueDistance(cell, mob.pos, map.width) > 10) continue
          this.damage(victim, this.random.NormalIntRange(10, 15), mob, false, { sourceBuff: 'effect:vault-boss-frost' })
          this.addBuff(victim, 'frost', 5)
          if (victim.id === hero.id && !consumeVaultHazardFreebieImpl.call(this)) this.addQuestScore(3, -100)
        }
      }
    } else {
      const beam = ballistica(mob.pos, target, BallisticaFlags.STOP_SOLID, world)
      const affected = new Set<number>(ballisticaSubPath(beam, 0, beam.dist))
      const ofs = mob.vaultBossLightningOfs ?? 0
      for (let index = ofs % 2; index < 8; index += 2) {
        const cell = target + neighbours8(map.width)[index]!
        if (cell >= 0 && cell < map.terrain.length) affected.add(cell)
      }
      for (const cell of affected) {
        for (const victim of victims) {
          if (victim.pos !== cell) continue
          this.damage(victim, this.random.NormalIntRange(20, 30), mob, false, { sourceBuff: 'effect:vault-boss-shock' })
          victim.paralysed = Math.max(victim.paralysed, 1)
          if (victim.id === hero.id) {
            shockedHero = true
            if (!consumeVaultHazardFreebieImpl.call(this)) this.addQuestScore(3, -100)
          }
        }
      }
      mob.vaultBossLightningOfs = (ofs + 1) % 8
      if (mob.vaultBossLightningOfs === 0) { /* keep in range */ }
    }
    mob.vaultBossSpTarget = -1
    const base = this.random.NormalIntRange(6, 10)
    mob.vaultBossSpCooldown = form === 'shock' ? Math.trunc(base * 0.67) : base
    this.emit('buff', mob, hero, { action: 'vault-boss-special', form, ...(shockedHero ? { shake: SHAKE_LIGHTNING } : {}) }, mob.pos, target)
    this.spend(mob, 1)
    return true
  }
  const cooldown = mob.vaultBossSpCooldown ?? 0
  if (cooldown > 0) {
    mob.vaultBossSpCooldown = cooldown - 1
    mob.vaultBossEnvCooldown = Math.max(0, (mob.vaultBossEnvCooldown ?? 0) - 1)
    if ((mob.vaultBossEnvCooldown ?? 1) <= 0 && mob.ai === 'hunting') {
      setupVaultEnvironmentImpl.call(this, mob)
      const base = this.random.NormalIntRange(10, 15)
      mob.vaultBossEnvCooldown = form === 'shock' ? Math.trunc(base * 0.67) : base
      this.spend(mob, 1)
      return true
    }
    return false
  }
  if (mob.ai !== 'hunting' || !hero.active || hero.hp <= 0) return false
  const last = mob.vaultBossLastEnemyPos ?? hero.pos
  let cell = hero.pos
  if (form === 'fire') {
    if (Math.max(Math.abs(hero.pos % map.width - last % map.width), Math.trunc(hero.pos / map.width) - Math.trunc(last / map.width)) <= 1) {
      cell = hero.pos + (hero.pos - last)
    } else {
      cell = hero.pos + neighbours8(map.width)[this.random.Int(8)]!
    }
  }
  mob.vaultBossSpTarget = cell
  mob.vaultBossLastEnemyPos = hero.pos
  this.emit('buff', mob, hero, { action: 'vault-boss-special-telegraph', form, cell }, mob.pos, cell)
  this.spend(mob, 1)
  return true
}


/**
 * `VaultBossElemental.damage` form modifiers: fire resists magic / is weak to
 * thrown, frost resists thrown / is weak to melee, shock is weak to magic and
 * resists other non-thrown Char damage. Bracket capping runs separately.
 */
export function vaultBossIncomingDamageImpl(this: Engine, mob: Mutable<MobState>, amount: number, source: Mutable<{ kind: string }> | null, sourceBuff?: string): number {
  const form = mob.vaultBossForm ?? 'fire'
  const heroSource = source?.kind === 'hero'
  const magic = heroSource && this.isMagicDamageSource(source as never, sourceBuff)
  const missile = heroSource && this.weaponStats()?.weaponClass === 'missile'
  const announce = (key: string): void => {
    if (mob.vaultBossWeakAnnounced === true && (key.endsWith('_weak') || key.endsWith('_resist'))) {
      if (key.endsWith('_weak')) return
    }
    this.emit('log', mob, this.w.hero, { action: 'vault-boss-form-message', messageKey: `actors.mobs.quest.vault.vaultbosselemental.${key}` }, mob.pos, this.w.hero.pos)
    if (key.endsWith('_weak')) mob.vaultBossWeakAnnounced = true
  }
  if (form === 'fire') {
    if (magic) {
      amount = Math.trunc(amount / 4)
      if (this.wandZapContext || sourceBuff?.startsWith('item:wand') || sourceBuff?.startsWith('item:spell')) {
        announce('fire_resist')
        mob.vaultBossSpCooldown = Math.max(0, (mob.vaultBossSpCooldown ?? 0) - 3)
        mob.vaultBossEnvCooldown = Math.max(0, (mob.vaultBossEnvCooldown ?? 0) - 5)
      }
    } else if (heroSource && missile) {
      announce('fire_weak')
      amount += 10
    }
  } else if (form === 'frost') {
    if (heroSource && missile) {
      announce('frost_resist')
      amount = Math.trunc(amount / 4)
    } else if (heroSource && !missile && !magic) {
      announce('frost_weak')
      amount += 10
    }
  } else if (form === 'shock') {
    if (magic) {
      announce('shock_weak')
      amount += 10
      this.chargeWands(0.2)
    } else if (source && !(heroSource && missile)) {
      amount = Math.trunc(amount / 4)
    }
  }
  return amount
}
