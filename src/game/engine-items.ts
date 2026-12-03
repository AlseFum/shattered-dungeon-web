// @ts-nocheck
/**
 * Scroll/potion use paths extracted from engine.ts.
 *
 * `ctx` is the owning Engine instance passed as an untyped facade; this module is
 * mechanical extraction, not a new abstraction. New features should add typed
 * helpers instead of growing this file.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { WHITE_SCREEN_FLASH, CharState, ComponentState, ContentId, Depth, ItemId, ItemLocation, ItemState, MapState, MobState, Mutable } from './contracts'
import { clone, requireRule } from './validation'
import { parseRoomSummaries } from './engine-explore'
import { preferringUnseenCell, nonRegularTeleportCell, isSecretCell } from './teleport-scroll'
import { discoverableMask } from './artifact-chains-toolkit'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { hasMagicImmunity } from './magic-immunity'
import {
  ARTIFACT_RECHARGE_ACTOR_TYPE_ID, ARTIFACT_RECHARGE_DURATION, CHARM_DURATION,
  FORESIGHT_ACTOR_TYPE_ID, FORESIGHT_DURATION, PRISMATIC_GUARD_ACTOR_TYPE_ID,
  allyBuffImmune, artifactRechargeComponent, divinationPicks, dreadImmune, foresightComponent,
  passageReturnDepth, prismaticGuardComponent, prismaticGuardMaxHp, psionicHeroDamage, psionicMobDamage,
  readForesightData,
} from './exotic-scrolls'
import { POTION_APPEARANCE_CLASSES, RING_APPEARANCE_CLASSES, SCROLL_APPEARANCE_CLASSES } from './item-appearance'
import { addHazard, igniteFire } from './engine-fire'
import { TRINKET_IDS } from './trinkets'
import { PRISMATIC_IMAGE_TYPE_ID } from './prismatic-image'
import { adjacentTormentedSpirit, rollCleansePrize } from './tormented-spirit'
import { detachPinCushionAtCell } from './engine-pin-cushion'

export function readScroll(ctx: any, id: string, cell?: number): void {
    const item = ctx.owned(id)
    const hero = ctx.w.hero
    // `Scroll.execute`: exact upstream guards, evaluated before consume/spend.
    if (hasMagicImmunity(ctx.w.actors, hero.id)) {
      ctx.emit('log', hero, null, { action: 'scroll-no-magic', messageKey: 'items.scrolls.no_magic', itemId: item.id }, hero.pos, hero.pos)
      return
    }
    if (ctx.hasBuff(hero, 'buff:blindness')) {
      ctx.emit('log', hero, null, { action: 'scroll-blinded', messageKey: 'items.scrolls.blinded', itemId: item.id }, hero.pos, hero.pos)
      return
    }
    if (item.typeId === 'item:scroll-of-remove-curse') {
      // `ScrollOfRemoveCurse.doRead`: an adjacent TormentedSpirit takes priority
      // over the normal inventory uncurse path.
      const spirit = adjacentTormentedSpirit(ctx.w.mobs, hero.pos, ctx.map().width, ctx.map().terrain.length, ctx.w.currentLevelId)
      if (spirit) {
        const unknown = ctx.startScrollRead(item)
        ctx.finishScrollRead(item, unknown)
        // `Degrade.detach(curUser, Degrade.class)` in the spirit branch.
        if (ctx.hasBuff(hero, 'buff:degrade')) ctx.removeBuffType(hero, 'buff:degrade')
        ctx.emit('log', hero, null, {
          action: 'remove-curse-spirit',
          messageKey: 'items.scrolls.scrollofremovecurse.spirit',
          mobId: spirit.id,
        }, hero.pos, spirit.pos)
        // `spirit.cleanse()`: the prize is generated with the real equipment
        // factories and the same run RNG, then dropped on the spirit's cell.
        const dependencies = {
          createItem: (typeId: ContentId, itemId: ItemId, location: ItemLocation, quantity: number, options?: Record<string, unknown>) =>
            ctx.dep.createItem(typeId, itemId, location, quantity, options),
          nextItemId: () => ctx.nextItemId(),
          location: { kind: 'heap' as const, levelId: ctx.w.currentLevelId, cell: spirit.pos },
          parchmentScrapLevel: () => ctx.trinketLevel(TRINKET_IDS.parchmentScrap),
        }
        const prize = rollCleansePrize(ctx.random, ctx.map().depth, dependencies)
        ;(ctx.w.items as Mutable<ItemState[]>).push(prize.item)
        ctx.placeHeapItem(prize.item, spirit.pos)
        ctx.emit('item', null, null, {
          action: 'tormented-spirit-prize', itemId: prize.item.id, typeId: prize.item.typeId,
          level: prize.item.level, upgraded: prize.upgraded,
        }, null, spirit.pos)
        // `destroy(); sprite.die()`: no XP, loot or Statistics counters.
        const mutableSpirit = spirit as Mutable<MobState>
        mutableSpirit.active = false
        mutableSpirit.hp = 0
        ctx.w.scheduler.actorOrder = ctx.w.scheduler.actorOrder.filter(id => id !== spirit.id && !spirit.buffIds.includes(id))
        for (const buff of ctx.w.actors.filter(actor => spirit.buffIds.includes(actor.id))) buff.active = false
        // Like `Char.die`, the inactive mob keeps its `Level.mobs` reference
        // (the save validator requires every stored mob to stay listed).
        ctx.emit('death', mutableSpirit, null, { action: 'tormented-spirit-cleanse' }, spirit.pos, spirit.pos)
        return
      }
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      let procced = false
      for (const entry of ctx.w.items) {
        if (!(entry.location.kind === 'inventory' || entry.location.kind === 'equipped')) continue
        if (!entry.cursed) continue
        ;(entry as Mutable<ItemState>).cursed = false
        ;(entry as Mutable<ItemState>).cursedKnown = true
        procced = true
        ctx.emit('item', ctx.w.hero, null, { action: 'remove-curse', itemId: entry.id, typeId: entry.typeId })
      }
      // `ScrollOfRemoveCurse.onItemSelected`: the selected equipped item and
      // the Degrade debuff are both cleansed; Degrade alone sets `procced`.
      if (ctx.hasBuff(ctx.w.hero, 'buff:degrade')) {
        ctx.removeBuffType(ctx.w.hero, 'buff:degrade')
        procced = true
      }
      if (procced) (ctx.stats() as { unlockedCleric?: boolean }).unlockedCleric = true
      return
    }
    if (item.typeId === 'item:scroll-of-rage') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1)
      let count = 0, amoked = 0
      for (const mob of ctx.w.mobs) {
        if (!mob.active || mob.hp <= 0 || mob.levelId !== ctx.w.currentLevelId) continue
        // `Mob.beckon`: set target, preserve HUNTING/FLEEING, otherwise wander.
        mob.target = ctx.w.hero.pos
        if (mob.ai !== 'hunting' && mob.ai !== 'fleeing') mob.ai = 'wandering'
        if (mob.alignment !== 'ally' && ctx.map().heroFov[mob.pos]) {
          ctx.addBuff(mob, 'amok', 5)
          // `Mob.add(Amok)` switches the state to HUNTING.
          mob.ai = 'hunting'
          amoked++
        }
        count++
      }
      ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      ctx.emit('log', ctx.w.hero, null, { action: 'rage', count, amoked })
      // Rage resolves immediately (no InventoryScroll choice): let the world act.
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-retribution') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1)
      const hero = ctx.w.hero
      // `ScrollOfRetribution`: scales from 0x to 1x power, maxing at ~10% HP.
      const hpPercent = Math.fround((hero.ht - hero.hp) / hero.ht)
      const power = Math.min(4, Math.fround(4.45 * hpPercent))
      // Targets are computed before damaging/blinding, in case vision changes.
      const targets = ctx.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === ctx.w.currentLevelId && ctx.map().heroFov[mob.pos])
      for (const mob of targets) {
        const amount = Math.round(Math.fround(Math.fround(mob.ht / 10) + Math.fround(Math.fround(mob.hp * power) * 0.225)))
        ctx.damage(mob, amount, null, false, { sourceBuff: 'item:scroll-of-retribution' })
        if (mob.active && mob.hp > 0) ctx.addBuff(mob, 'blindness', 10)
      }
      ctx.addBuff(hero, 'weakness', 20)
      ctx.addBuff(hero, 'blindness', 10)
      ctx.identifyType(item)
      if (unknown) ctx.emit('item', hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      ctx.emit('log', hero, null, { action: 'retribution', count: targets.length, power, flash: WHITE_SCREEN_FLASH })
      // Retribution resolves immediately (no InventoryScroll choice): let the world act.
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-terror') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      let count = 0
      for (const mob of ctx.w.mobs) {
        if (!mob.active || mob.levelId !== ctx.w.currentLevelId || !ctx.map().heroFov[mob.pos]) continue
        ctx.affectTerror(mob)
        ctx.emit('buff', mob, ctx.w.hero, { action: 'terror' }, mob.pos, ctx.w.hero.pos)
        count++
      }
      ctx.emit('log', ctx.w.hero, null, { action: 'terror', count })
      return
    }
    if (item.typeId === 'item:scroll-of-lullaby') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      // `ScrollOfLullaby`: `Drowsy` (5 turns) on every visible mob and on the
      // hero; `Drowsy.act` then attaches MagicalSleep on the next turn.
      for (const mob of ctx.w.mobs) {
        if (!mob.active || mob.levelId !== ctx.w.currentLevelId || !ctx.map().heroFov[mob.pos]) continue
        ctx.addBuff(mob, 'drowsy', 5)
        ctx.emit('buff', mob, ctx.w.hero, { action: 'lullaby' }, mob.pos, ctx.w.hero.pos)
      }
      ctx.addBuff(ctx.w.hero, 'drowsy', 5)
      return
    }
    if (item.typeId === 'item:scroll-of-recharging') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      const systems = ctx.w.systems as Mutable<ComponentState>[]
      const existing = systems.find(component => component.typeId === 'engine:recharging')
      if (existing) existing.data.turns = Math.max(Number(existing.data.turns ?? 0), 30)
      else systems.push({ typeId: 'engine:recharging', version: 1, data: { turns: 30 } } as Mutable<ComponentState>)
      ctx.emit('buff', ctx.w.hero, null, { action: 'recharging', turns: 30 })
      return
    }
    if (item.typeId === 'item:scroll-of-divination') {
      const unknown = ctx.startScrollRead(item)
      // `Potion.getUnknown()/Scroll.getUnknown()/Ring.getUnknown()` are the base
      // Generator category class lists; exotic scrolls share their base rune and
      // are never separate entries in the unknown pool.
      const isKnownType = (typeId: string): boolean => ctx.typeIsKnown(typeId)
      const pools = {
        potions: POTION_APPEARANCE_CLASSES.filter(typeId => !isKnownType(typeId)),
        scrolls: SCROLL_APPEARANCE_CLASSES.filter(typeId => !isKnownType(typeId)),
        rings: RING_APPEARANCE_CLASSES.filter(typeId => !isKnownType(typeId)),
      }
      const picks = divinationPicks(ctx.random, pools, 4)
      for (const typeId of picks) ctx.markTypeKnown(typeId)
      ctx.finishScrollRead(item, unknown)
      ctx.emit('log', ctx.w.hero, null, { action: picks.length === 0 ? 'divination-nothing' : 'divination', identified: picks }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-antimagic') {
      // ScrollOfAntiMagic: MagicImmune for 20 turns, then its attach hook
      // detaches the six magic buffs in AntiMagic.RESISTS. It does not cleanse
      // poison/burning/bleeding/chill and it does not remove curses.
      const unknown = ctx.startScrollRead(item)
      ctx.attachMagicImmunity()
      ctx.finishScrollRead(item, unknown)
      ctx.emit('log', ctx.w.hero, null, { action: 'antimagic', turns: 20 }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-enchantment') {
      // `ScrollOfEnchantment.doRead`: identify an unknown scroll, detach it,
      // then open `GameScene.selectItem` over every enchantable weapon/armor.
      // A known scroll stays in the bag until a target is picked, so closing
      // the bag costs nothing (`identifiedByUse` stays false).
      requireRule(item.location.kind === 'inventory', 'invalid-target', 'Scroll must be carried')
      const candidates = ctx.candidates(item.typeId)
      requireRule(candidates.length > 0, 'invalid-target', 'No enchantable weapon or armor')
      const requestId = `enchant-scroll|${ctx.saveData.payload.nextRequestSequence++}`
      const unknown = !item.identified
      let sourceItemId = item.id
      if (unknown) {
        ctx.identifyType(item)
        ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
        if (item.quantity > 1) {
          item.quantity--
          const detached = clone(item)
          detached.id = `item:${ctx.saveData.payload.nextItemSequence++}`
          detached.quantity = 1
          detached.location = { kind: 'pending', requestId }
          ctx.w.items.push(detached)
          sourceItemId = detached.id
        } else {
          ctx.w.hero.inventory = ctx.w.hero.inventory.filter(entry => entry !== item.id)
          item.location = { kind: 'pending', requestId }
        }
      }
      ctx.w.phase = { kind: 'awaiting-selection', request: {
        kind: 'item', requestId, sourceItemId, candidates, cancel: 'allowed',
      } }
      ctx.emit('item', ctx.w.hero, null, { action: 'read-select', itemId: item.id, requestId })
      return
    }
    if (item.typeId === 'item:scroll-of-mirror-image') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      const occupied = new Set(ctx.occupied())
      const cells = ctx.cellsWithin(ctx.w.hero.pos, 2).filter(cell => cell !== ctx.w.hero.pos && ctx.map().passable[cell] && !occupied.has(cell)).slice(0, 2)
      for (const cell of cells) {
        const image = clone(ctx.dep.createMob('mob:mirror-image', ctx.w.scheduler.nextActorId++, ctx.map(), cell, ctx.random)) as Mutable<MobState>
        image.alignment = 'ally'
        image.summonerId = ctx.w.hero.id
        image.lifetime = 25
        image.ht = Math.max(1, Math.round(ctx.w.hero.ht / 2))
        image.hp = image.ht
        ctx.w.mobs.push(image); ctx.map().mobIds.push(image.id); ctx.w.scheduler.actorOrder.push(image.id)
      }
      ctx.emit('log', ctx.w.hero, null, { action: 'mirror-image', count: cells.length })
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-magic-mapping') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      // `ScrollOfMagicMapping.doRead`: only `discoverable` cells are mapped.
      // Secret doors/traps are turned into their real terrain and their trap
      // entry is revealed; `noticed` drives the in-FOV discovery sound.
      const map = ctx.map() as Mutable<MapState>
      const discoverable = map.discoverable ?? discoverableMask(map.terrain, map.width)
      const trapComponent = (map.components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
      let noticed = false
      for (let cell = 0; cell < map.terrain.length; cell++) {
        if (!discoverable[cell]) continue
        ;(map.mapped as boolean[])[cell] = true
        const terrain = map.terrain[cell]
        if ((terrainFlags(terrain) & TerrainFlag.SECRET) === 0) continue
        if (terrain === Terrain.SECRET_DOOR) ctx.revealSecretDoor(cell)
        else if (terrain === Terrain.SECRET_TRAP) {
          ;(map.terrain as number[])[cell] = Terrain.TRAP
          if (trapComponent && Array.isArray(trapComponent.data.traps)) {
            for (const trap of trapComponent.data.traps as Mutable<JsonObject>[]) {
              if (Number(trap.cell) === cell && trap.active === true) trap.visible = true
            }
          }
        }
        if (map.heroFov[cell]) noticed = true
      }
      ctx.emit('terrain', ctx.w.hero, null, { action: 'magic-mapping', noticed }, ctx.w.hero.pos, null)
      return
    }
    if (item.typeId === 'item:scroll-of-teleportation') {
      const unknown = !item.identified
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      const map = ctx.map()
      const hero = ctx.w.hero
      const occupied = (cell: number) => ctx.occupied().includes(cell)
      const generation = map.components.find((component: ComponentState) => component.typeId === 'level:sewer-generation')
      const rooms = generation ? parseRoomSummaries(generation.data.rooms) : []
      const regular = rooms.length > 0 && !map.locked
      const facts = {
        width: map.width,
        height: map.height,
        terrain: map.terrain,
        passable: map.passable,
        solid: map.solid,
        water: map.water,
        visited: map.visited,
        heroFov: map.heroFov,
        plantCells: new Set((map.plants ?? []).map((plant: MapPlantState) => plant.pos)),
        toxicGasCells: new Set((map.hazards ?? []).filter((hazard: HazardState) => hazard.kind === 'toxic-gas').flatMap((hazard: HazardState) => hazard.cells)),
        eternalFireCells: new Set((map.hazards ?? []).filter((hazard: HazardState) => hazard.kind === 'fire').flatMap((hazard: HazardState) => hazard.cells)),
        exitCell: map.transitions.find((transition: LevelTransition) => transition.kind === 'exit')?.centerCell ?? map.transitions.find((transition: LevelTransition) => transition.kind === 'exit')?.cells[0] ?? -1,
        emptySp: Terrain.EMPTY_SP,
        openSpace: null as readonly boolean[] | null,
      }
      let destination = -1
      if (regular) {
        destination = preferringUnseenCell(rooms, facts, ctx.random, occupied)
        if (destination === -1) {
          // `teleportChar`: up to 20 `randomRespawnCell` draws rejecting secrets.
          let count = 20
          do {
            destination = ctx.randomRespawnCell(hero)
            if (count-- <= 0) break
          } while (destination === -1 || isSecretCell(facts, destination))
        }
      } else {
        destination = nonRegularTeleportCell(facts, hero.pos, false, ctx.random, occupied)
      }
      requireRule(destination !== -1, 'unimplemented', 'No teleport destination')
      ctx.move(hero, destination)
      // `Buff.detach(Roots)`: teleporting frees a rooted character.
      ;(hero as Mutable<HeroState>).rooted = false
      ;(hero as Mutable<HeroState>).rootedTurns = 0
      ctx.emit('move', hero, null, { action: 'teleport' }, hero.previousPos, hero.pos)
      return
    }
    if (item.typeId === 'item:scroll-of-transmutation') {
      requireRule(item.location.kind === 'inventory', 'invalid-target', 'Scroll must be carried')
      const unknown = !item.identified
      ctx.identifyType(item)
      if (unknown) ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      const candidates = ctx.candidates(item.typeId)
      requireRule(candidates.length > 0, 'invalid-target', 'No transmutable items')
      const requestId = `request:${ctx.saveData.payload.nextRequestSequence++}`
      ctx.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: item.id, candidates, cancel: 'allowed' } }
      ctx.emit('item', ctx.w.hero, null, { action: 'read-select', itemId: item.id, requestId })
      return
    }
    if (item.typeId === 'item:scroll-of-challenge') {
      // ScrollOfChallenge.doRead: beckon every mob, then `Buff.affect(hero,
      // ChallengeArena).setup(hero.pos)` (existing arena positions are kept and
      // `left` is reset to 100).
      const unknown = ctx.startScrollRead(item)
      ctx.beckonAll(ctx.w.hero.pos)
      ctx.attachChallengeArena()
      ctx.finishScrollRead(item, unknown)
      ctx.emit('log', ctx.w.hero, null, { action: 'challenge' }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-dread') {
      // ScrollOfDread.doRead: every visible non-ally mob is feared. Dread-immune
      // mobs (Property.BOSS/MINIBOSS/STATIC) get Terror instead for 20 turns.
      const unknown = ctx.startScrollRead(item)
      let feared = 0, terrified = 0
      for (const mob of ctx.w.mobs) {
        if (!mob.active || mob.hp <= 0 || mob.levelId !== ctx.w.currentLevelId || mob.alignment === 'ally' || !ctx.map().heroFov[mob.pos]) continue
        if (dreadImmune(ctx.mobProperties(mob))) {
          if (ctx.attachTerror(mob)) terrified++
        } else if (ctx.attachDread(mob)) feared++
      }
      ctx.finishScrollRead(item, unknown)
      ctx.emit('log', ctx.w.hero, null, { action: 'dread', feared, terrified }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-foresight') {
      // ScrollOfForesight.doRead: Buff.affect(hero, Foresight, 400). Re-reading
      // adds another 400 turns. The attach hook runs the same search the buff
      // enables, and every later step re-runs it through `foresightScan`.
      const unknown = ctx.startScrollRead(item)
      const existing = ctx.w.actors.find(actor => actor.active && actor.typeId === FORESIGHT_ACTOR_TYPE_ID && actor.components[0]?.data.targetId === ctx.w.hero.id)
      const current = existing && readForesightData(existing.components[0]!.data)
      const left = (current?.left ?? 0) + FORESIGHT_DURATION
      const buff = ctx.ensureBuffActor(ctx.w.hero, FORESIGHT_ACTOR_TYPE_ID, foresightComponent({ targetId: ctx.w.hero.id, left }))
      buff.components[0] = foresightComponent({ targetId: ctx.w.hero.id, left }) as Mutable<ComponentState>
      ctx.foresightScan()
      ctx.finishScrollRead(item, unknown)
      ctx.emit('buff', ctx.w.hero, null, { action: 'foresight', turns: left }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-metamorphosis') {
      // ScrollOfMetamorphosis.doRead: identify by use (the item is only
      // consumed after a replacement is chosen), then open the class-talent
      // choose window. The Web protocol exposes that window as a `talent`
      // selection request; cancelling keeps an already-identified scroll.
      requireRule(item.location.kind === 'inventory', 'invalid-target', 'Scroll must be carried')
      const unknown = !item.identified
      if (unknown) {
        ctx.identifyType(item)
        ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      }
      const candidates = ctx.metamorphChooseCandidates()
      requireRule(candidates.length > 0, 'invalid-target', 'Hero has no class talents to metamorphose')
      const requestId = `request:${ctx.saveData.payload.nextRequestSequence++}`
      if (unknown) {
        // `ScrollOfMetamorphosis.doRead`: an unidentified scroll is detached to
        // `curItem` and only consumed once the replacement is confirmed; its
        // cancel warning exists precisely because it is no longer in the pack.
        ctx.w.hero.inventory = ctx.w.hero.inventory.filter(id => id !== item.id)
        ;(item as Mutable<ItemState>).location = { kind: 'pending', requestId }
      }
      ctx.w.phase = { kind: 'awaiting-selection', request: { kind: 'talent', requestId, sourceItemId: item.id, stage: 'choose', identifiedByUse: unknown, candidates, cancel: 'allowed' } }
      ctx.emit('item', ctx.w.hero, null, { action: 'read-select', itemId: item.id, requestId, candidates }, ctx.w.hero.pos, ctx.w.hero.pos)
      return
    }
    if (item.typeId === 'item:scroll-of-mystical-energy') {
      // ScrollOfMysticalEnergy.doRead: ArtifactRecharge.set(30) (only raises the
      // remaining time), then identify. `ignoreHornOfPlenty = false`.
      const unknown = ctx.startScrollRead(item)
      const current = ctx.artifactRechargeState()
      const left = Math.max(current?.left ?? 0, ARTIFACT_RECHARGE_DURATION)
      const buff = ctx.ensureBuffActor(ctx.w.hero, ARTIFACT_RECHARGE_ACTOR_TYPE_ID, artifactRechargeComponent({ targetId: ctx.w.hero.id, left, ignoreHornOfPlenty: false }))
      buff.components[0] = artifactRechargeComponent({ targetId: ctx.w.hero.id, left, ignoreHornOfPlenty: false }) as Mutable<ComponentState>
      ctx.finishScrollRead(item, unknown)
      ctx.emit('buff', ctx.w.hero, null, { action: 'artifact-recharge', turns: left }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-passage') {
      // ScrollOfPassage.doRead consumes and identifies before checking
      // `Dungeon.interfloorTeleportAllowed()`. `returnPos = -1` places the hero
      // at the destination level's entrance.
      const unknown = ctx.startScrollRead(item)
      ctx.finishScrollRead(item, unknown)
      if (!ctx.artifactInterfloorAllowed()) {
        ctx.emit('log', ctx.w.hero, null, { action: 'passage-blocked', messageKey: 'items.scrolls.scrollofteleportation.no_tele' }, ctx.w.hero.pos, ctx.w.hero.pos)
        ctx.advance()
        return
      }
      const depth = passageReturnDepth(ctx.map().depth) as Depth
      const target = ctx.w.levels.find(level => level.depth === depth && level.branch === 0)
      requireRule(!!target, 'unimplemented', 'Scroll of Passage return level has not been generated')
      const occupied = new Set(ctx.occupied())
      const entrance = target!.transitions.find(entry => entry.kind === 'entrance' && entry.cells.some(cell => target!.passable[cell] && !occupied.has(cell)))
      const cell = entrance?.cells.find(candidate => target!.passable[candidate] && !occupied.has(candidate))
      requireRule(cell !== undefined, 'invalid-target', 'Return level has no free entrance')
      ctx.changeFloor(depth, cell!)
      ctx.emit('level', ctx.w.hero, null, { action: 'passage', depth }, ctx.w.hero.pos, cell!)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-prismatic-image') {
      // ScrollOfPrismaticImage.doRead: heal every existing PrismaticImage to
      // full, otherwise attach PrismaticGuard with maxHP(hero).
      const unknown = ctx.startScrollRead(item)
      let healed = 0
      for (const mob of ctx.w.mobs) {
        if (!mob.active || mob.hp <= 0 || mob.levelId !== ctx.w.currentLevelId || mob.typeId !== PRISMATIC_IMAGE_TYPE_ID) continue
        mob.hp = mob.ht
        healed++
        ctx.emit('heal', mob, ctx.w.hero, { action: 'prismatic-image-heal', amount: mob.ht }, mob.pos, ctx.w.hero.pos)
      }
      if (healed === 0) {
        const hp = prismaticGuardMaxHp(ctx.w.hero.level)
        const buff = ctx.ensureBuffActor(ctx.w.hero, PRISMATIC_GUARD_ACTOR_TYPE_ID, prismaticGuardComponent({ targetId: ctx.w.hero.id, hp }))
        buff.components[0] = prismaticGuardComponent({ targetId: ctx.w.hero.id, hp }) as Mutable<ComponentState>
        ctx.emit('buff', ctx.w.hero, null, { action: 'prismatic-guard' }, ctx.w.hero.pos, ctx.w.hero.pos)
      }
      ctx.finishScrollRead(item, unknown)
      ctx.emit('log', ctx.w.hero, null, { action: 'prismatic-image', healed }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-psionic-blast') {
      // ScrollOfPsionicBlast.doRead: compute visible targets first, damage each
      // by round(HT/2 + HP/2), blind survivors, then damage the hero by
      // round(HT * 0.5 * 0.9^targets), blind + weaken 100 turns if alive.
      const unknown = ctx.startScrollRead(item)
      const targets = ctx.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === ctx.w.currentLevelId && ctx.map().heroFov[mob.pos])
      for (const mob of targets) {
        ctx.damage(mob, psionicMobDamage(mob.ht, mob.hp), null)
        if (mob.active && mob.hp > 0) ctx.addBuff(mob, 'blindness', 10)
      }
      const selfDamage = psionicHeroDamage(ctx.w.hero.ht, targets.length)
      ctx.damage(ctx.w.hero, selfDamage, null, false, { sourceBuff: 'item:scroll-of-psionic-blast' })
      const alive = ctx.w.hero.active && ctx.w.hero.hp > 0
      if (alive) {
        ctx.addBuff(ctx.w.hero, 'blindness', 10)
        ctx.addBuff(ctx.w.hero, 'weakness', 100)
        ctx.refreshVision()
      } else {
        ctx.emit('log', ctx.w.hero, null, { action: 'psionic-blast-death', messageKey: 'items.scrolls.scrollofpsionicblast.ondeath' }, ctx.w.hero.pos, ctx.w.hero.pos)
      }
      ctx.finishScrollRead(item, unknown)
      ctx.emit('log', ctx.w.hero, null, { action: 'psionic-blast', targets: targets.length, selfDamage, flash: WHITE_SCREEN_FLASH }, ctx.w.hero.pos, ctx.w.hero.pos)
      if (alive) ctx.advance()
      return
    }
    if (item.typeId === 'item:scroll-of-sirens-song') {
      // ScrollOfSirensSong.doRead: identify-by-use, then the CellSelector. All
      // other visible non-allies are Charmed for 10 turns; the targeted mob
      // becomes an `Enthralled` ally (BOSS/MINIBOSS/STATIC are immune to
      // AllyBuff and are Charmed instead). A known scroll cancelled on the empty
      // selector is not consumed; the port's no-cell path targets the nearest
      // visible non-ally and documents that deviation.
      const unknown = !item.identified
      if (unknown) {
        ctx.identifyType(item)
        ctx.emit('item', ctx.w.hero, null, { action: 'identify', itemId: item.id, typeId: item.typeId, identified: true })
      }
      const visible = ctx.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === ctx.w.currentLevelId && mob.alignment !== 'ally' && ctx.map().heroFov[mob.pos])
      let target: Mutable<MobState> | undefined
      if (ctx.validCell(cell)) target = ctx.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === ctx.w.currentLevelId && mob.pos === cell && mob.alignment !== 'ally') as Mutable<MobState> | undefined
      if (!target && visible.length > 0) {
        target = visible.reduce((best, mob) => ctx.distance(mob.pos, ctx.w.hero.pos) < ctx.distance(best.pos, ctx.w.hero.pos) ? mob : best) as Mutable<MobState>
      }
      // Known scroll + empty selector: `onSelect(null)` cancels without use. An
      // unknown scroll was already identified and detached by `doRead`, so it is
      // lost even when no target is selected.
      if (!target && !unknown) {
        ctx.emit('log', ctx.w.hero, null, { action: 'sirens-song-no-target', messageKey: 'items.scrolls.scrollofsirenssong.cancel' }, ctx.w.hero.pos, ctx.w.hero.pos)
        return
      }
      ctx.consume(item, 'read'); ctx.spend(ctx.w.hero, 1); ctx.w.hero.invisible = 0
      // `ScrollOfSirensSong.java:84,91`: the hero and every other charmed mob
      // get five hearts; the targeted mob gets ten after the charm.
      const hearted = visible.filter(mob => mob !== target).map(mob => mob.pos)
      for (const mob of visible) if (mob !== target) ctx.addCharm(mob as Mutable<CharState>, ctx.w.hero, CHARM_DURATION)
      let enthralled = false
      if (target) {
        if (allyBuffImmune(ctx.mobProperties(target))) {
          ctx.addCharm(target, ctx.w.hero, CHARM_DURATION)
        } else {
          const index = ctx.w.mobs.findIndex(entry => entry.id === target!.id)
          const mob = ctx.w.mobs[index] as Mutable<MobState>
          // `AllyBuff.affectAndLoot` checks the pre-conversion alignment.
          const wasEnemy = mob.alignment === 'enemy'
          // `AllyBuff.affectAndLoot` calls `Mob.rollToDropLoot`; the mob must
          // still be an enemy because base loot gates on alignment.
          if (wasEnemy) ctx.rollToDropLoot(mob)
          mob.alignment = 'ally'
          // `AllyBuff.attachTo`: switching sides detaches PinCushion, so every
          // stuck missile is dropped at the mob's cell before the ally turn.
          detachPinCushionAtCell.call(ctx, mob, mob.pos, 'ally-pin-cushion-drop')
          mob.enthralled = true
          mob.summonerId = ctx.w.hero.id
          mob.ai = 'hunting'; mob.target = null; mob.enemySeen = true; mob.alerted = true
          ctx.grantAllyLoot(mob, wasEnemy)
          enthralled = true
          ctx.emit('buff', mob, ctx.w.hero, { action: 'enthralled' }, mob.pos, ctx.w.hero.pos)
        }
      } else {
        ctx.emit('log', ctx.w.hero, null, { action: 'sirens-song-no-target', messageKey: 'items.scrolls.scrollofsirenssong.no_target' }, ctx.w.hero.pos, ctx.w.hero.pos)
      }
      ctx.emit('log', ctx.w.hero, null, { action: 'sirens-song', charmed: hearted.length, others: hearted, enthralled }, ctx.w.hero.pos, ctx.w.hero.pos)
      ctx.advance()
      return
    }
    requireRule(item.typeId === 'item:scroll-of-identify' || item.typeId === 'item:scroll-of-upgrade', 'unimplemented', `Scroll ${item.typeId} is not implemented`)
    if (item.typeId === 'item:scroll-of-upgrade') requireRule(ctx.dep.upgradeItem && ctx.dep.isUpgradable, 'unimplemented', 'Upgrade item rules require content provider')
    requireRule(item.location.kind === 'inventory', 'invalid-target', 'Scroll must be carried')
    const requestId = `request:${ctx.saveData.payload.nextRequestSequence++}`
    const unknown = !item.identified
    ctx.identifyType(item)
    // Pending selection source remains a real item; save is forbidden until resolved.
    if (unknown) {
      if (item.quantity > 1) {
        item.quantity--
        const detached = clone(item); detached.id = `item:${ctx.saveData.payload.nextItemSequence++}`; detached.quantity = 1; detached.location = { kind: 'pending', requestId }; ctx.w.items.push(detached)
        ctx.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: detached.id, candidates: ctx.candidates(detached.typeId), cancel: 'confirm-consumption' } }
      } else {
        ctx.w.hero.inventory = ctx.w.hero.inventory.filter(i => i !== id); item.location = { kind: 'pending', requestId }
        ctx.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: id, candidates: ctx.candidates(item.typeId), cancel: 'confirm-consumption' } }
      }
    } else ctx.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: id, candidates: ctx.candidates(item.typeId), cancel: 'allowed' } }
    ctx.emit('item', ctx.w.hero, null, { action: 'read-select', itemId: id, requestId })
  }
export function shatterPotion(ctx: any, cell: number, typeId: string): void {
    // UnstableBrew.shatter picks an anonymous potion and delegates without its
    // own splash; AquaBrew.shatter runs GeyserTrap without a splash either.
    if (typeId === 'item:unstable-brew') {
      const chosen = ctx.rollUnstablePotion('shatter')
      ctx.emit('item', null, null, { action: 'unstable-brew', mode: 'throw', typeId: chosen, cell }, cell, cell)
      shatterPotion(ctx, cell, chosen)
      return
    }
    if (typeId === 'item:aqua-brew') {
      ctx.geyserTrap(cell)
      ctx.emit('item', null, null, { action: 'geyser', cell }, cell, cell)
      return
    }
    ctx.potionSplash(cell)
    if (typeId === 'item:blizzard-brew' || typeId === 'item:infernal-brew') {
      // BlizzardBrew/InfernalBrew: 120 volume on the landing cell and every
      // non-solid NEIGHBOURS8 cell; solid neighbours add their 120 to the centre.
      const kind = typeId === 'item:blizzard-brew' ? 'blizzard' : 'inferno'
      const map = ctx.map()
      let centerVolume = 120
      const cells: number[] = []
      const values: number[] = []
      for (const offset of [-map.width - 1, -map.width, -map.width + 1, -1, 1, map.width - 1, map.width, map.width + 1]) {
        const candidate = cell + offset
        if (candidate < 0 || candidate >= map.terrain.length || map.solid[candidate]) { centerVolume += 120; continue }
        cells.push(candidate)
        values.push(120)
      }
      cells.push(cell)
      values.push(centerVolume)
      ctx.addHazard(kind, cells, 99, values)
    }
    if (typeId === 'item:caustic-brew') {
      // CausticBrew.shatter: Ooze.set(20) on every character within PathFinder
      // distance 3 through non-solid cells (all alignments included).
      for (const candidate of ctx.cellsWithin(cell, 3)) {
        const target = ctx.actorAt(candidate)
        if (target) ctx.addBuff(target as Mutable<CharState>, 'ooze', 20)
      }
    }
    if (typeId === 'item:shocking-brew') {
      // ShockingBrew.shatter: Blob.seed(cell or distance <3, 20, Electricity).
      const cells = ctx.cellsWithin(cell, 2)
      if (cells.length > 0) ctx.addHazard('electricity', cells, 99, cells.map(() => 20))
    }
    if (typeId === 'item:elixir-of-honeyed-healing') {
      // ElixirOfHoneyedHealing.shatter: cure/heal the character on the landing
      // cell; an enemy Bee becomes an ally and forgets its pot home.
      const target = ctx.actorAt(cell)
      if (target) {
        ctx.potionOfHealingEffect(target as Mutable<CharState>)
        if (target.kind === 'mob' && target.typeId === 'mob:bee' && target.alignment !== 'ally') {
          ;(target as Mutable<MobState>).alignment = 'ally'
          ;(target as Mutable<MobState>).beePotPos = -1
          ;(target as Mutable<MobState>).beePotHolder = -1
          ;(target as Mutable<MobState>).enemyId = null
          ;(target as Mutable<MobState>).ai = 'wandering'
          ctx.emit('buff', target, ctx.w.hero, { action: 'bee-calmed' }, target.pos, target.pos)
        }
      }
    }
    if (typeId === 'item:potion-of-purity') ctx.clearHazardsAround(cell, 3)
    if (typeId === 'item:potion-of-paralytic-gas') ctx.addHazard('paralytic-gas', [cell], 99, [1000])
    if (typeId === 'item:potion-of-levitation') ctx.addHazard('confusion-gas', [cell], 99, [1000])
    if (typeId === 'item:potion-of-toxic-gas') ctx.addHazard('toxic-gas', [cell], 99, [1000])
    if (typeId === 'item:potion-of-corrosive-gas') {
      // PotionOfCorrosiveGas.shatter: 25 per non-solid NEIGHBOURS8 cell; every
      // solid neighbour's share is added to the centre seed.
      const map = ctx.map()
      const width = map.width
      let centerVolume = 25
      const cells: number[] = []
      const intensity: number[] = []
      for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
        const candidate = cell + offset
        if (candidate < 0 || candidate >= map.terrain.length) { centerVolume += 25; continue }
        if (map.solid[candidate]) { centerVolume += 25; continue }
        cells.push(candidate)
        intensity.push(25)
      }
      cells.push(cell)
      intensity.push(centerVolume)
      if (cells.length > 0) ctx.addHazard('corrosive-gas', cells, 99, intensity, 2 + Math.floor(map.depth / 5))
    }
    if (typeId === 'item:potion-of-shrouding-fog' || typeId === 'item:potion-of-storm-clouds') {
      // PotionOfShroudingFog 180 / PotionOfStormClouds 120: solid neighbours
      // add their volume to the centre cell.
      const volume = typeId === 'item:potion-of-shrouding-fog' ? 180 : 120
      const kind = typeId === 'item:potion-of-shrouding-fog' ? 'smoke-screen' : 'storm-cloud'
      const map = ctx.map()
      const width = map.width
      let centerVolume = volume
      const cells: number[] = []
      const intensity: number[] = []
      for (const offset of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
        const candidate = cell + offset
        if (candidate < 0 || candidate >= map.terrain.length || map.solid[candidate]) { centerVolume += volume; continue }
        cells.push(candidate)
        intensity.push(volume)
      }
      cells.push(cell)
      intensity.push(centerVolume)
      if (cells.length > 0) ctx.addHazard(kind, cells, 99, intensity)
    }
    if (typeId === 'item:potion-of-snap-freeze') {
      // PotionOfSnapFreeze.shatter: every non-solid NEIGHBOURS9 cell gets
      // Freezing.affect (Frost, Fire clear) and Roots.prolong(10).
      const map = ctx.map()
      const width = map.width
      for (const offset of [-width - 1, -width, -width + 1, -1, 0, 1, width - 1, width, width + 1]) {
        const candidate = cell + offset
        if (candidate < 0 || candidate >= map.terrain.length || map.solid[candidate]) continue
        ctx.clearFireCell(candidate)
        const target = ctx.actorAt(candidate)
        if (!target) continue
        const mutable = target as Mutable<CharState>
        ctx.freezingAffect(mutable)
        ctx.prolongRoots(mutable, 10)
      }
    }
    if (typeId === 'item:potion-of-frost') {
      const map = ctx.map()
      const cells = [-map.width - 1, -map.width, -map.width + 1, -1, 0, 1, map.width - 1, map.width, map.width + 1]
        .map(offset => cell + offset)
        .filter(candidate => candidate >= 0 && candidate < map.terrain.length && !map.solid[candidate])
      if (cells.length > 0) ctx.addHazard('freezing', cells, 99, cells.map(() => 10))
    }
    if (typeId === 'item:potion-of-liquid-flame') {
      const map = ctx.map()
      const width = map.width
      const seeds: { cell: number; intensity: number }[] = []
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = cell % width + dx
        const y = Math.floor(cell / width) + dy
        if (x < 0 || y < 0 || x >= width || y >= map.height) continue
        const target = x + y * width
        if (!map.solid[target]) seeds.push({ cell: target, intensity: 2 })
      }
      if (seeds.length > 0) ctx.igniteFire(seeds)
    }
    if (typeId === 'item:potion-of-cleansing') {
      const target = [ctx.w.hero, ...ctx.w.mobs].find(actor => actor.active && actor.hp > 0 && actor.levelId === ctx.w.currentLevelId && actor.pos === cell)
      if (target) ctx.cleanseActor(target)
    }
    ctx.emit('item', null, null, { action: 'shatter', cell, typeId }, cell, cell)
  }