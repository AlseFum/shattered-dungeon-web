/**
 * `Weapon.proc` enchantment chain, shared by melee attacks and the Crossbow.
 *
 * `Dart.proc` delegates to `bow.proc(attacker, defender, damage)` upstream, so
 * the crossbow's own enchantment runs the identical chain on a dart hit. The
 * dispatcher is extracted here so both call sites execute one implementation
 * instead of the darts keeping a hand-written subset of enchant ids.
 *
 * `ctx` is the owning Engine, the same untyped facade `engine-combat.ts` uses.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { WHITE_SCREEN_FLASH, type CharState, type HeroState, type ItemState, type MobState, type Mutable } from './contracts'
import { ballistica, BallisticaFlags, insideMap, neighbours8, trueDistance } from './grid'
import { CURSED_POSITIVE_CHANCE, drawCursedEffect, executeCursedEffect } from './cursed-wand'
import { CURSE_ENCHANTMENTS, curseStrikeChance, enchantRawProcChance } from './enchant-chances'
import { blazingProc, shockingProc } from './enchant-procs'
import type { WeaponDamageTrackers } from './weapon-trackers'
import { unstableProc } from './unstable'
import { weaponEffectiveLevel } from './content'
import { detonateAt } from './engine-bombs'

export interface WeaponEnchantProcParams {
  readonly enchantment: string | undefined
  readonly attacker: Mutable<CharState>
  readonly defender: Mutable<CharState>
  readonly weapon: ItemState | undefined
  readonly damage: number
  readonly enchantMultiplier: number
  readonly enchantChance: number
  readonly catalyst: number
  readonly kineticStrike: number
  /** Grim's badge requires `weapon.hasEnchant(Grim, attacker)`, which is false
   * for an Unstable roll and true for a BodyForm trinity enchant. */
  readonly badgeEligible?: boolean
  /** True when the caller already folded normal Kinetic's conserved damage
   * into `kineticStrike`; Unstable captures it separately. */
  readonly kineticAlreadyApplied?: boolean
}

export interface WeaponEnchantProcOutcome {
  /** Extra damage that the caller must add to the strike (Unstable/Kinetic). */
  readonly damageBonus: number
  /** Unstable selected Kinetic, so its tracker needs the post-hit overflow. */
  readonly kineticSelected: boolean
  /** Vorpal/Grim trackers to hand to the next `Char.damage` call. */
  readonly trackers: WeaponDamageTrackers
}

export function runWeaponEnchantProc(ctx: any, params: WeaponEnchantProcParams): WeaponEnchantProcOutcome {
  const { enchantment, attacker, defender, weapon, damage, enchantMultiplier, enchantChance, catalyst, kineticStrike } = params
  const trackers: WeaponDamageTrackers = {}
  let damageBonus = 0
  let kineticSelected = false
  // RingOfArcana.enchantPowerMultiplier: 1.175^buffedBonus (1 when absent).
  if (enchantment === 'crystal') ctx.crystalProc(defender, kineticStrike)
  if (enchantment === 'vampiric') ctx.vampiricProc(attacker, defender, kineticStrike, enchantMultiplier)
  // `Grim.proc`: attach the tracker; the actual execute happens after the hit
  // in `Char.damage` so it can use the true post-mitigation HP.
  if (enchantment === 'grim' && !ctx.charProperties(defender).includes('BOSS')) {
    trackers.grimMaxChance = (0.5 + 0.05 * Math.max(0, weapon ? weaponEffectiveLevel(weapon) : 0)) * enchantMultiplier
    trackers.grimBadge = params.badgeEligible === true
  }
  const weaponLevel = Math.max(0, weapon ? weaponEffectiveLevel(weapon) : 0)
  // `Displacing.java`: `1/12f*mult` teleports the defender away (the roll is
  // drawn before the IMMOVABLE check, matching upstream's `&&` order).
  if (enchantment === 'displacing' && ctx.random.Float() < curseStrikeChance(12, enchantMultiplier)
    && !(ctx.dep.definitions.get(defender.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties?.includes('IMMOVABLE')) {
    if (ctx.teleportChar(defender, 'curse-displacing') && defender.kind === 'mob' && (defender as Mutable<MobState>).ai === 'hunting') {
      ;(defender as Mutable<MobState>).ai = 'wandering'
    }
  }
  // `Dazzling.java`: `1/10f*mult` blinds everyone who can see the defender,
  // the attacker for 10 turns and everyone else for 5.
  if (enchantment === 'dazzling' && ctx.random.Float() < curseStrikeChance(10, enchantMultiplier)) {
    const map = ctx.map()
    // The flash gate reads the *pre-blindness* field of view: upstream keeps
    // `level.heroFOV` static while `Buff.affect(Blindness)` runs, whereas the
    // port refreshes vision inside `addBuff`.
    const flash = map.heroFov[defender.pos] === true
    const heard = flash || map.heroFov[attacker.pos] === true
    for (const ch of [ctx.w.hero, ...ctx.w.mobs] as Mutable<CharState>[]) {
      if (!ch.active || ch.hp <= 0 || ch.levelId !== ctx.w.currentLevelId) continue
      const fov = ch.kind === 'hero' ? map.heroFov : ctx.dep.fieldOfView(map, ch.pos, 8)
      if (!fov[defender.pos]) continue
      ctx.addBuff(ch, 'blindness', ch.id === attacker.id ? 10 : 5)
    }
    // `Dazzling.java:49-54`: the hero's screen flashes white when the hero is
    // among the blinded, and BLAST plays while either end of the strike is in
    // view.
    if (heard) {
      ctx.emit('buff', attacker, defender, { action: 'dazzling-curse', ...(flash ? { flash: WHITE_SCREEN_FLASH } : {}) }, attacker.pos, defender.pos)
    }
  }
  // `Wayward.java`: `1/4f*mult`; the curse toggles a 10-turn debuff that
  // divides the wielder's weapon accuracy by 5 (see `accuracyFactor`), and a
  // proc while it is up clears it instead.
  if (enchantment === 'wayward') {
    const wayward = attacker as unknown as Mutable<HeroState>
    if ((wayward.waywardUntil ?? 0) > ctx.w.scheduler.now) wayward.waywardUntil = 0
    else if (ctx.random.Float() < curseStrikeChance(4, enchantMultiplier)) wayward.waywardUntil = ctx.w.scheduler.now + 10
  }
  // `Wondrous.java`: `1/8f*mult` then one `CursedWand` effect aimed at the
  // defender, with the WondrousResin positive-only Float drawn first.
  if (enchantment === 'wondrous' && ctx.random.Float() < curseStrikeChance(8, enchantMultiplier)) {
    const aim = ballistica(attacker.pos, defender.pos, BallisticaFlags.STOP_TARGET, ctx.ballisticaWorld())
    const host = ctx.cursedWandHostFor(attacker, weapon ?? null, aim.collisionPos, false)
    const positiveOnly = ctx.random.Float() < (host.positiveCurseChance ?? CURSED_POSITIVE_CHANCE)
    const roll = drawCursedEffect(host, positiveOnly)
    executeCursedEffect(host, roll.effect, positiveOnly)
  }
  // `Sacrificial.java`: `1/10f*mult`; the blood cost scales with the square
  // of the wielder's HP fraction, then a second roll decides the bleed.
  if (enchantment === 'sacrificial' && ctx.random.Float() < curseStrikeChance(10, enchantMultiplier)) {
    const missingPercent = Math.fround(attacker.hp / attacker.ht)
    const bleedAmt = Math.fround(Math.fround(Math.pow(missingPercent, 2) * attacker.ht) / 8)
    if (ctx.random.Float() < bleedAmt) {
      const level = Math.max(1, bleedAmt)
      ctx.addBuff(attacker, 'bleeding', level)
      ctx.markBleedSource(attacker, 'sacrificial', level)
    }
  }
  // `Explosive.java`: no proc roll. Each hit removes `IntRange(0,10)*mult`
  // durability from the enchantment (100 on a fresh weapon), warning at 50
  // and 10, and detonating a range-1 bomb when it reaches 0, then +100.
  if (enchantment === 'explosive') {
    const component = weapon?.components.find(entry => entry.typeId === 'content:weapon')
    const durability = Number(component?.data.enchantDurability ?? 100)
    const left = durability - Math.round(ctx.random.IntRange(0, 10) * enchantMultiplier)
    if (component) (component.data as Record<string, unknown>).enchantDurability = left
    if (durability > 50 && left <= 50) {
      ctx.emit('log', attacker, null, { action: 'explosive-curse-warm', messageKey: 'items.weapon.curses.explosive.desc_warm' }, attacker.pos, defender.pos)
    } else if (durability > 10 && left <= 10) {
      ctx.emit('log', attacker, null, { action: 'explosive-curse-hot', messageKey: 'items.weapon.curses.explosive.desc_hot' }, attacker.pos, defender.pos)
    } else if (left <= 0) {
      const map = ctx.map()
      let cell = defender.pos
      let best = Number.POSITIVE_INFINITY
      for (const offset of neighbours8(map.width)) {
        const candidate = defender.pos + offset
        if (!insideMap(candidate, map.width, map.height) || map.solid[candidate]) continue
        const distance = trueDistance(map.width, attacker.pos, candidate)
        if (distance < best) { best = distance; cell = candidate }
      }
      detonateAt(ctx.bombContext(), cell, 1)
      if (component) (component.data as Record<string, unknown>).enchantDurability = left + 100
    }
  }
  // `Pressurized.java`: `1/8f*mult` drops a GeyserTrap under the defender; a
  // melee weapon aims the centre knock-back one cell past the target.
  if (enchantment === 'pressurized' && ctx.random.Float() < curseStrikeChance(8, enchantMultiplier)) {
    const map = ctx.map()
    const definition = weapon ? ctx.dep.definitions.get(weapon.typeId) as { readonly weapon?: { readonly weaponClass?: string } } | undefined : undefined
    let centerDirection: number | undefined
    if (definition?.weapon?.weaponClass === 'melee') {
      const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit, hasChar: (candidate: number) => ctx.occupied(attacker.id).includes(candidate) }
      const aim = ballistica(attacker.pos, defender.pos, BallisticaFlags.STOP_TARGET, world)
      if (aim.path.length > aim.dist + 1) centerDirection = aim.path[aim.dist + 1]
    }
    ctx.geyserTrap(defender.pos, centerDirection)
  }
  // `Annoying.java`: `1/20f*mult` beckons every mob to the hero, breaks
  // invisibility, then draws a decorative flavour line.
  if (enchantment === 'annoying' && ctx.random.Float() < curseStrikeChance(20, enchantMultiplier)) {
    ctx.beckonMobs(attacker.pos)
    if (ctx.timeFreezeActive()) ctx.detachHourglassActive('attack')
    ctx.dispelCloakStealth()
    attacker.invisible = 0
    const line = ctx.random.Int(33) === 0 ? ctx.random.IntRange(11, 13) : ctx.random.IntRange(1, 10)
    ctx.emit('log', attacker, null, { action: 'annoying', messageKey: 'items.weapon.curses.annoying.msg_' + line }, attacker.pos, defender.pos)
  }
  const enchantRaw = enchantment ? enchantRawProcChance(String(enchantment), weaponLevel, enchantMultiplier) : null
  const enchantRoll = enchantRaw === null ? null : Math.min(1, enchantRaw)
  let blockingShield = 0
  if (enchantment && enchantment !== 'kinetic' && enchantment !== 'crystal' && enchantment !== 'vampiric' && enchantment !== 'grim' && enchantment !== 'corrupting' && !CURSE_ENCHANTMENTS.has(String(enchantment)) && ctx.random.Float() < (enchantRoll ?? Math.min(1, (enchantChance / 3) * catalyst))) {
    if (enchantment === 'chilling') ctx.addBuff(defender, 'chill', 10)
    else if (enchantment === 'venomous') {
      ctx.addBuff(defender, 'poison', 8)
      ctx.emit('buff', attacker, defender, { action: 'poison-splash', count: 5 }, defender.pos, defender.pos)
    }
    else if (enchantment === 'burning') blazingProc(ctx, defender, enchantRaw ?? 0)
    else if (enchantment === 'shocking') shockingProc(ctx, attacker, defender, kineticStrike, enchantRaw ?? 0)

    else if (enchantment === 'blooming') ctx.bloomingProc(attacker, defender)
    else if (enchantment === 'eldritch') {
      // `Eldritch`: every other character that can see either combatant
      // panics; the hero instead leaves the defender vertiginous.
      const map = ctx.map()
      for (const ch of [ctx.w.hero, ...ctx.w.mobs] as Mutable<CharState>[]) {
        if (!ch.active || ch.hp <= 0 || ch.id === attacker.id || ch.id === defender.id) continue
        if (ch.alignment === attacker.alignment) continue
        const fov = ch.kind === 'hero' ? map.heroFov : ctx.dep.fieldOfView(map, ch.pos, 8)
        if (!fov[attacker.pos] && !fov[defender.pos]) continue
        if (ch.kind === 'hero') ctx.addBuff(defender, 'vertigo', 5)
        else {
          const mob = ch as Mutable<MobState>
          ctx.affectTerror(mob, 5)
          ctx.emit('buff', mob, attacker, { action: 'terror' }, mob.pos, attacker.pos)
        }
      }
    }
    else if (enchantment === 'vorpal') {
      // `Vorpal.proc`: the shared enchant gate supplies the flat 25% roll;
      // `powerMulti` uses the unclamped proc chance. The bleed itself is
      // applied after damage mitigation, so only the tracker is set here.
      if (!ctx.charProperties(defender).includes('INORGANIC')) {
        trackers.vorpalPower = Math.max(1, enchantRaw ?? 0.25)
      }
    }
    else if (enchantment === 'lucky') {
      const weaponId = attacker.kind === 'hero' ? (attacker as unknown as HeroState).equipment.weapon : null
      const weapon = weaponId ? ctx.w.items.find((entry: ItemState) => entry.id === weaponId) : undefined
      ctx.applyLuckProc(defender, Math.max(0, weapon ? weaponEffectiveLevel(weapon) : 0), catalyst)
    }
    else if (enchantment === 'unstable') {
      const outcome = unstableProc(ctx, attacker, defender, damage, enchantMultiplier,
        weapon ? weaponEffectiveLevel(weapon) : 0, ctx.weaponStats()?.weaponClass !== 'missile')
      damageBonus += outcome.damageBonus
      kineticSelected = outcome.kineticSelected
      Object.assign(trackers, outcome.trackers)
    }

    else if (enchantment === 'blocking') {
      // `Blocking.java:44-60`: the attacker shields itself for
      // `round(max(1, procChance) * (2 + level))`, not the defender.
      blockingShield = Math.round(Math.max(1, enchantRaw ?? 0) * (2 + weaponLevel))
      ctx.applyBarrier(attacker as Mutable<HeroState>, blockingShield)
      ctx.emit('buff', attacker, null, { action: 'enchant-blocking', amount: blockingShield, shielding: attacker.shielding }, attacker.pos, attacker.pos)
    }

    else if (enchantment === 'elastic' && defender.kind === 'mob') {
      const dx = Math.sign(defender.pos % ctx.map().width - attacker.pos % ctx.map().width)
      const dy = Math.sign(Math.floor(defender.pos / ctx.map().width) - Math.floor(attacker.pos / ctx.map().width))
      const destination = defender.pos + dx + dy * ctx.map().width
      if (destination >= 0 && destination < ctx.map().passable.length && ctx.map().passable[destination] && !ctx.occupied().includes(destination)) ctx.move(defender, destination)
    }
    // Blocking already emitted its own self-shield fact above.
    if (blockingShield === 0) ctx.emit('buff', attacker, defender, { action: `enchant-${enchantment}` }, attacker.pos, defender.pos)
  }
  return { damageBonus, kineticSelected, trackers }
}
