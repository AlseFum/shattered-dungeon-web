/**
 * NPC quests: ghost, wandmaker, blacksmith, imp — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { SHAKE_MINE, type MobState, type ComponentState, type Mutable, type JsonObject, type ItemLocation, type ItemState, type ContentId, type MapState, type ItemId, type HeroState, type GameCommand, type SelectionRequest } from './contracts'
import { GHOST_QUEST_COMPONENT, type GhostQuestComponentState, isGhostQuestComponentData, GHOST_QUEST_ENEMY_COMPONENT, GHOST_QUEST_REWARD_OPTIONS, GHOST_QUEST_REWARD_MESSAGE_KEY, GHOST_MOB_TYPE_ID, type GhostQuestRewardOption, type WandmakerQuestComponentData, WANDMAKER_REWARD_MESSAGE_KEY, type WandmakerRewardSlot, WANDMAKER_MOB_TYPE_ID, type BlacksmithQuestComponentData, BLACKSMITH_MOB_TYPE_ID, BLACKSMITH_DARK_GOLD_TYPE_ID, BLACKSMITH_PICKAXE_TYPE_ID, BLACKSMITH_REQUEST_PREFIX, BLACKSMITH_DELIVERY_MESSAGE_KEY, BLACKSMITH_DELIVERY_OPTIONS, BLACKSMITH_MENU_MESSAGE_KEY, BLACKSMITH_MENU_OPTIONS, BLACKSMITH_ITEM_SOURCE, isBlacksmithMenuOption, type BlacksmithMenuOption, type ImpQuestComponentData, IMP_MOB_TYPE_ID, DWARF_TOKEN_TYPE_ID, IMP_DIALOGUE, IMP_QUEST_REQUEST_PREFIX, IMP_REWARD_MESSAGE_KEY, IMP_REWARD_OPTIONS } from './engine-constants'
import { requireRule, clone, isRecord } from './validation'
import { type GhostQuestSave, GhostQuest, ghostQuestOpenSpace, type GhostQuestDependencies, ghostQuestRandomRespawnCell, isGhostQuestSpawnDepth, GHOST_QUEST_FAREWELL } from './quest-ghost'
import { createEquipmentGeneratorFactoryRegistry } from './item-generator-equipment'
import { ItemGenerator } from './item-generator'
import { WANDMAKER_QUEST_COMPONENT_ID, validateWandmakerQuestComponent, BLACKSMITH_QUEST_COMPONENT_ID, validateBlacksmithQuestComponent, IMP_QUEST_COMPONENT_ID, type ImpQuestSave, validateImpQuestComponent, IMP_QUEST_STATIC_GAPS, isImpQuestSpawnDepth } from './generation'
import { type WandmakerQuestSave, WandmakerQuest, type WandmakerDependencies, type WandmakerQuestType, WANDMAKER_MATERIALS, isWandmakerQuestSpawnDepth, type WandmakerHeroClass } from './quest-wandmaker'
import { createItemGeneratorFactoryRegistry } from './item-generator-factories'
import { Terrain } from './terrain'
import { type BlacksmithQuestSave, BlacksmithQuest, type BlacksmithQuestDependencies, type BlacksmithUpgradeDefinition, BLACKSMITH_STATIC_GAPS, type BlacksmithHeroClass, BLACKSMITH_DIALOGUE_KEYS, BLACKSMITH_DIALOGUE_TEXT, blacksmithCashoutVerifyText, isBlacksmithReforgeSelectable, isBlacksmithHardenSelectable, isBlacksmithUpgradeSelectable, BLACKSMITH_SMITH_COST, applyBlacksmithAffix } from './quest-blacksmith'
import { type ItemDefinition } from './content'
import { ITEM_IDS } from './content-ids'
import { planMiningAction } from './mining'
import { readWellFedData, wellFedComponent, drainWellFed } from './well-fed'
import { miningWallHunger } from './mining-hunger'
import { discoverableMask } from './artifact-chains-toolkit'
import { isShopkeeperType, shopkeeperTalkText } from './engine-shop'
import { ratKingWakeDialogue, ratKingCrownDialogue, ratKingDialogue, sheepDialogue } from './npc'

/** `Ghost.Quest`'s bundle lives on the Ghost mob, mirroring upstream's static quest. */
export function ghostQuestComponentImpl(this: Engine, ghost: MobState): ComponentState | undefined {
    return ghost.components.find(entry => entry.typeId === GHOST_QUEST_COMPONENT)
  }

export function readGhostQuestStateImpl(this: Engine, ghost: MobState): GhostQuestComponentState | null {
    const component = this.ghostQuestComponent(ghost)
    if (!component) return null
    const data = component.data
    requireRule(isGhostQuestComponentData(data) && Number(data.ghostId) === ghost.id, 'invalid-save', 'Malformed Sad Ghost quest state')
    return {
      quest: data.quest as unknown as GhostQuestSave,
      ghostId: Number(data.ghostId),
      bossId: data.bossId === null ? null : Number(data.bossId),
      score: Number(data.score),
    }
  }

export function writeGhostQuestStateImpl(this: Engine, ghost: Mutable<MobState>, state: GhostQuestComponentState): void {
    const data = clone(state) as unknown as Mutable<JsonObject>
    const component: Mutable<ComponentState> = { typeId: GHOST_QUEST_COMPONENT, version: 1, data }
    const components = ghost.components as Mutable<ComponentState>[]
    const index = components.findIndex(entry => entry.typeId === GHOST_QUEST_COMPONENT)
    if (index >= 0) components[index] = component
    else components.push(component)
  }

/**
   * `GhostQuest` against this run's random stream, content factory and a real
   * equipment ItemGenerator. `saved` restores without consuming RNG.
   */
export function ghostQuestInstanceImpl(this: Engine, ghost: MobState, saved: GhostQuestSave | undefined): GhostQuest {
    const level = this.w.levels.find(entry => entry.id === ghost.levelId)
    requireRule(!!level, 'invalid-save', 'Sad Ghost level is missing')
    const map = level!
    const openSpace = ghostQuestOpenSpace({ width: map.width, height: map.height, solid: map.solid })
    const exitCell = map.transitions.find(transition => transition.kind === 'exit')?.cells.find(cell => map.passable[cell]) ?? -1
    const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
    const rooms = generation && Array.isArray(generation.data.rooms) ? generation.data.rooms : []
    const exitRoom = rooms.find(room => isRecord(room) && (room as Record<string, unknown>).exit === true) as Record<string, unknown> | undefined
    const location: ItemLocation = { kind: 'pending', requestId: `quest:sad-ghost:${ghost.id}` }
    const factories = createEquipmentGeneratorFactoryRegistry({
      createItem: (typeId, id, target, quantity, options) => this.dep.createItem(typeId, id, target, quantity, options),
      nextItemId: () => this.nextItemId(),
      location,
    })
    const dependencies: GhostQuestDependencies = {
      rng: this.random,
      // See quest-ghost.ts GHOST_QUEST_GAPS: a normal run has no live floor-loot
      // Generator, so the quest owns one real generator built from the run RNG.
      generatorFactory: ({ depth }) => new ItemGenerator<ItemState>({ rng: this.random, depth, classFactories: factories.classFactories }),
      createItem: (typeId, id, target, quantity, options) => this.dep.createItem(typeId, id, target, quantity, options),
      nextItemId: () => this.nextItemId(),
      location,
      randomRoomCell: () => {
        if (!exitRoom) return -1
        const left = Number(exitRoom.left)
        const right = Number(exitRoom.right)
        const top = Number(exitRoom.top)
        const bottom = Number(exitRoom.bottom)
        if (![left, right, top, bottom].every(Number.isSafeInteger)) return -1
        if (right - left - 1 <= 0 || bottom - top - 1 <= 0) return -1
        const x = left + 1 + this.random.Int(right - left - 1)
        const y = top + 1 + this.random.Int(bottom - top - 1)
        return x + y * map.width
      },
      isGhostCellValid: cell => {
        if (!Number.isSafeInteger(cell) || cell < 0 || cell >= map.terrain.length) return false
        if (map.solid[cell] || !openSpace[cell]) return false
        return cell !== exitCell
      },
      // `Level.randomRespawnCell(Ghost)`: the Ghost has Property.LARGE, so
      // `openSpace` is required for the quest boss placement.
      randomRespawnCell: () => ghostQuestRandomRespawnCell({
        rng: this.random,
        length: map.terrain.length,
        heroFov: map.heroFov,
        passable: map.passable,
        openSpace,
        occupied: cell => this.occupied().includes(cell),
        large: true,
      }),
      // No trinket state exists; ParchmentScrap.trinketLevel() is -1 upstream.
      parchmentScrapLevel: -1,
    }
    return saved === undefined ? new GhostQuest(dependencies) : new GhostQuest(dependencies, { save: saved })
  }

/**
   * `Ghost.interact(hero)`: intro (first talk, spawns the quest boss), reminder
   * (given but not processed) or WndSadGhost (processed). Generation already
   * placed the Ghost, so the first talk also runs `Quest.spawn`'s reward half.
   */
export function talkToGhostImpl(this: Engine, ghost: Mutable<MobState>): boolean {
    const map = this.map()
    const depth = map.depth
    requireRule(map.id === ghost.levelId && isGhostQuestSpawnDepth(depth), 'unimplemented', 'Sad Ghost only exists on sewer depths 2-4')
    const previous = this.readGhostQuestState(ghost)
    const quest = this.ghostQuestInstance(ghost, previous?.quest)
    if (!quest.snapshot().spawned) {
      const spawned = quest.spawn(depth, { preplacedCell: ghost.pos })
      requireRule(spawned.spawned, 'unimplemented', `Sad Ghost quest could not initialize (${spawned.reason})`)
      // A real generator gap (e.g. WEP_T4 Crossbow has no content id) is
      // reported, never substituted with a fake reward.
      for (const gap of spawned.gaps) {
        this.emit('log', ghost, this.w.hero, {
          action: 'ghost-quest-gap', npcTypeId: ghost.typeId, gapCode: gap.code, gapDetail: gap.detail,
        }, ghost.pos, this.w.hero.pos)
      }
    }
    const outcome = quest.interact({ isHero: true, heroName: '英雄' })
    const bossId = previous?.bossId ?? null
    const score = previous?.score ?? 0
    if (outcome.kind === 'quest-dialogue') {
      const boss = outcome.boss!
      const typeId = boss.spec.suggestedContentId as ContentId
      const definition = this.dep.definitions.get(typeId)
      requireRule(definition?.kind === 'mob' && definition.status !== 'unimplemented', 'unimplemented', `Sad Ghost quest enemy ${typeId} is not implemented`)
      const mob = clone(this.dep.createMob(typeId, this.w.scheduler.nextActorId++, map, boss.cell, this.random)) as Mutable<MobState>
      mob.time = this.w.scheduler.now
      mob.components.push({ typeId: GHOST_QUEST_ENEMY_COMPONENT, version: 1, data: { ghostId: ghost.id, type: boss.type } })
      this.w.mobs.push(mob)
      map.mobIds.push(mob.id)
      this.w.scheduler.actorOrder.push(mob.id)
      this.writeGhostQuestState(ghost, { quest: quest.save(), ghostId: ghost.id, bossId: mob.id, score })
      this.emit('log', ghost, this.w.hero, {
        action: 'npc-talk', npcTypeId: ghost.typeId,
        messageKey: outcome.dialogue!.textKey, text: outcome.dialogue!.text,
        questType: boss.type, bossId: mob.id, sound: 'ghost',
      }, ghost.pos, this.w.hero.pos)
      return false
    }
    if (outcome.kind === 'quest-reminder') {
      this.writeGhostQuestState(ghost, { quest: quest.save(), ghostId: ghost.id, bossId, score })
      this.emit('log', ghost, this.w.hero, {
        action: 'npc-talk', npcTypeId: ghost.typeId,
        messageKey: outcome.dialogue!.textKey, text: outcome.dialogue!.text,
        questType: outcome.state.type, sound: 'ghost',
      }, ghost.pos, this.w.hero.pos)
      return false
    }
    if (outcome.kind === 'reward-window') {
      this.writeGhostQuestState(ghost, { quest: quest.save(), ghostId: ghost.id, bossId, score })
      const options = GHOST_QUEST_REWARD_OPTIONS.filter(slot => outcome.rewardOptions.some(option => option.slot === slot))
      requireRule(options.length > 0, 'invalid-target', 'Sad Ghost has no reward left')
      const requestId = `ghost-reward:${ghost.id}:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'confirmation', requestId, messageKey: GHOST_QUEST_REWARD_MESSAGE_KEY, options, cancel: 'allowed' } }
      this.emit('log', ghost, this.w.hero, {
        action: 'ghost-reward-window', npcTypeId: ghost.typeId,
        messageKey: outcome.rewardDialogue!.messageKey, text: outcome.rewardDialogue!.message,
        questType: outcome.state.type, options,
      }, ghost.pos, this.w.hero.pos)
      return true
    }
    if (outcome.kind === 'boss-placement-failed') {
      // `Level.randomRespawnCell` returned -1: upstream keeps Quest.given false
      // and shows no window, so the player can interact again. The rolled reward
      // state is persisted and never re-rolled.
      this.writeGhostQuestState(ghost, { quest: quest.save(), ghostId: ghost.id, bossId: null, score })
      requireRule(false, 'invalid-target', 'No free cell for the Sad Ghost quest enemy; talk again')
    }
    if (outcome.kind === 'silent') {
      this.writeGhostQuestState(ghost, { quest: quest.save(), ghostId: ghost.id, bossId, score })
      this.emit('log', ghost, this.w.hero, {
        action: 'ghost-quest-silent', npcTypeId: ghost.typeId,
        gaps: outcome.gaps.map(gap => gap.code),
      }, ghost.pos, this.w.hero.pos)
      return false
    }
    return false
  }

/** `FetidRat/GnollTrickster/GreatCrab.die` -> `Ghost.Quest.process()`. */
export function processGhostQuestKillImpl(this: Engine, mob: MobState, component: ComponentState): void {
    const ghost = this.w.mobs.find(entry => entry.id === Number(component.data.ghostId) && entry.typeId === GHOST_MOB_TYPE_ID) as Mutable<MobState> | undefined
    if (!ghost) return
    const previous = this.readGhostQuestState(ghost)
    if (!previous) return
    const depth = this.w.levels.find(level => level.id === mob.levelId)?.depth ?? this.map().depth
    const quest = this.ghostQuestInstance(ghost, previous.quest)
    const outcome = quest.process(depth)
    if (!outcome.processed) return
    this.writeGhostQuestState(ghost, { ...previous, quest: quest.save(), score: previous.score + outcome.scoreDelta })
    // `Ghost.Quest.process()`: `Statistics.questScores[0] += 1000` when the
    // quest enemy dies on its depth.
    this.addQuestScore(0, outcome.scoreDelta)
    this.emit('log', ghost, this.w.hero, {
      action: 'ghost-quest-progress', npcTypeId: ghost.typeId,
      messageKey: outcome.message?.key ?? 'actors.mobs.npcs.ghost.find_me',
      text: outcome.message?.text ?? '',
      questType: previous.quest.type ?? null, scoreDelta: outcome.scoreDelta,
      restoreLevelMusic: outcome.restoreLevelMusic, sound: outcome.sound,
    }, ghost.pos, this.w.hero.pos)
  }

/** `WndSadGhost.RewardWindow` confirm: apply the affix, identify, give it, finish. */
export function claimGhostQuestRewardImpl(this: Engine, option: GhostQuestRewardOption): void {
    const ghost = this.w.mobs.find(mob => mob.active && mob.hp > 0
      && mob.typeId === GHOST_MOB_TYPE_ID && mob.levelId === this.w.currentLevelId
      && this.ghostQuestComponent(mob) !== undefined) as Mutable<MobState> | undefined
    requireRule(!!ghost, 'invalid-target', 'No Sad Ghost is offering a reward')
    const previous = this.readGhostQuestState(ghost!)
    requireRule(!!previous, 'invalid-save', 'Sad Ghost quest state is missing')
    const quest = this.ghostQuestInstance(ghost!, previous!.quest)
    const outcome = quest.selectReward({
      slot: option,
      heroId: this.w.hero.id,
      levelId: this.w.currentLevelId,
      ghostCell: ghost!.pos,
      canPickUp: item => this.containerFor(item) !== undefined,
    })
    requireRule(outcome.selected && outcome.item !== null,
      'invalid-target', outcome.reason === 'slot-empty' ? 'That Sad Ghost reward was already taken' : 'The Sad Ghost reward window is not open')
    const reward = outcome.item!
    const container = this.containerFor(reward)
    requireRule(reward.location.kind !== 'inventory' || container !== undefined, 'unimplemented', 'No bag has room for the Sad Ghost reward')
    const item = clone(reward) as Mutable<ItemState>
    if (item.location.kind === 'inventory') {
      item.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container ?? null }
      this.stackIntoInventory(item, container ?? null)
      this.w.items.push(item)
      this.w.hero.inventory.unshift(item.id)
    } else {
      item.location = { kind: 'heap', levelId: this.map().id, cell: ghost!.pos }
      this.w.items.push(item)
      let heap = this.map().heaps.find(entry => entry.cell === ghost!.pos)
      if (!heap) {
        heap = { cell: ghost!.pos, type: 'heap', seen: false, itemIds: [], components: [] }
        this.map().heaps.push(heap)
      }
      heap.itemIds.unshift(item.id)
    }
    // `Quest.complete()` clears both reward slots; the ghost then dies.
    this.addQuestScore(0, outcome.scoreDelta)
    this.writeGhostQuestState(ghost!, {
      quest: quest.save(), ghostId: ghost!.id, bossId: previous!.bossId, score: previous!.score + outcome.scoreDelta,
    })
    this.emit('item', this.w.hero, ghost!, {
      action: 'ghost-reward', itemId: item.id, typeId: item.typeId, slot: option, itemLevel: item.level,
      equipped: false,
    }, ghost!.pos, this.w.hero.pos)
    this.emit('log', ghost!, this.w.hero, {
      action: 'npc-talk', npcTypeId: ghost!.typeId,
      messageKey: GHOST_QUEST_FAREWELL.key, text: GHOST_QUEST_FAREWELL.text,
    }, ghost!.pos, this.w.hero.pos)
    this.removeGhostNpc(ghost!)
    this.w.phase = { kind: 'awaiting-command' }
    this.advance()
  }

/** `Ghost.die(null)` for a NEUTRAL NPC: keeps the mob record, no kill stats/XP. */
export function removeGhostNpcImpl(this: Engine, ghost: Mutable<MobState>): void {
    ghost.active = false
    ghost.hp = 0
    const floor = this.w.levels.find(level => level.id === ghost.levelId)
    if (floor) this.unnoteLandmark('GHOST', floor.depth)
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== ghost.id && !ghost.buffIds.includes(id))
    for (const buff of this.w.actors.filter(actor => ghost.buffIds.includes(actor.id))) buff.active = false
    this.emit('log', ghost, this.w.hero, { action: 'sad-ghost-depart', npcTypeId: ghost.typeId }, ghost.pos, ghost.pos)
  }

/** The generated `quest:wandmaker` map component, if this floor has one. */
export function wandmakerQuestComponentImpl(this: Engine, map: MapState): ComponentState | undefined {
    return map.components.find(entry => entry.typeId === WANDMAKER_QUEST_COMPONENT_ID)
  }

export function readWandmakerQuestStateImpl(this: Engine, map: MapState): WandmakerQuestSave | null {
    const component = this.wandmakerQuestComponent(map)
    if (!component) return null
    requireRule(validateWandmakerQuestComponent(component), 'invalid-save', 'Malformed Wandmaker quest state')
    const data = component.data as unknown as Partial<WandmakerQuestComponentData>
    requireRule(isRecord(data.quest), 'invalid-save', 'Wandmaker quest payload is missing')
    return data.quest as WandmakerQuestSave
  }

export function writeWandmakerQuestStateImpl(this: Engine, map: MapState, quest: WandmakerQuestSave): void {
    const components = map.components as Mutable<ComponentState>[]
    const index = components.findIndex(entry => entry.typeId === WANDMAKER_QUEST_COMPONENT_ID)
    requireRule(index >= 0, 'invalid-save', 'Wandmaker quest state is missing')
    const component = components[index]!
    components[index] = {
      typeId: component.typeId,
      version: component.version,
      data: { ...component.data, quest } as unknown as Mutable<JsonObject>,
    }
  }

/**
   * Rebuild the quest state machine from the level component. Reward wands were
   * rolled during generation, so `generatorFactory` is a lazy real factory and
   * is never invoked by the talk/claim path.
   */
export function wandmakerQuestInstanceImpl(this: Engine, map: MapState, saved: WandmakerQuestSave): WandmakerQuest {
    const width = map.width
    const entrance = map.transitions.find(transition => transition.kind === 'entrance')?.cells[0] ?? 0
    const trapComponent = map.components.find(component => component.typeId === 'engine:traps')
    const trapCells = trapComponent && Array.isArray(trapComponent.data.traps)
      ? trapComponent.data.traps.filter(isRecord).map(trap => Number(trap.cell))
      : []
    const dependencies: WandmakerDependencies = {
      rng: this.random,
      generatorFactory: () => {
        const generator = new ItemGenerator<ItemState>({
          rng: this.random,
          depth: map.depth,
          classFactories: createItemGeneratorFactoryRegistry({
            createItem: (typeId, id, target, quantity, options) => this.dep.createItem(typeId, id, target, quantity, options),
            nextItemId: () => this.nextItemId(),
            location: { kind: 'pending', requestId: 'quest:wandmaker' },
          }).classFactories,
        })
        return {
          random: category => generator.random(category),
          undoDrop: upstreamClass => generator.undoDrop(upstreamClass),
        }
      },
      placementRoom: {
        upstreamClass: 'EntranceRoom' as const,
        left: 1,
        top: 1,
        right: width - 2,
        bottom: map.height - 2,
      },
      pointToCell: (x, y) => x + y * width,
      entranceCell: entrance,
      isNpcCellValid: cell => cell >= 0 && cell < map.terrain.length
        && map.solid[cell] !== true && map.passable[cell] === true
        && map.terrain[cell] !== Terrain.EMPTY_SP
        && !trapCells.includes(cell),
    }
    return new WandmakerQuest(dependencies, { save: saved })
  }

/** `Dungeon.hero.belongings.getItem(<quest material class>)`. */
export function carriedWandmakerMaterialImpl(this: Engine, type: WandmakerQuestType): Mutable<ItemState> | undefined {
    const typeId = WANDMAKER_MATERIALS[type].suggestedContentId as ContentId
    return this.w.items.find(item => item.typeId === typeId && item.quantity > 0
      && item.location.kind === 'inventory' && item.location.ownerId === this.w.hero.id) as Mutable<ItemState> | undefined
  }

/**
   * `questItem.detach(Dungeon.hero.belongings.backpack)`: a stack loses one
   * unit, a single item leaves the belongings entirely.
   */
export function detachWandmakerMaterialImpl(this: Engine, item: Mutable<ItemState>): ItemId {
    if (item.quantity > 1) {
      item.quantity -= 1
      return item.id
    }
    this.w.items = this.w.items.filter(entry => entry.id !== item.id)
    this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== item.id)
    return item.id
  }

/**
   * `Wandmaker.interact(hero)`: intro (sets `Quest.given` immediately, exactly
   * like upstream), reminder, or `WndWandmaker` with the two rolled wands.
   */
export function talkToWandmakerImpl(this: Engine, wandmaker: Mutable<MobState>): boolean {
    const map = this.map()
    requireRule(map.id === wandmaker.levelId, 'invalid-target', 'The Wandmaker is not on this floor')
    requireRule(isWandmakerQuestSpawnDepth(map.depth), 'unimplemented', 'The Wandmaker only exists on prison depths 7-9')
    const saved = this.readWandmakerQuestState(map)
    requireRule(saved !== null, 'invalid-target', 'This floor has no Wandmaker quest')
    const quest = this.wandmakerQuestInstance(map, saved!)
    const type = saved!.type
    requireRule(type !== undefined, 'invalid-save', 'Wandmaker quest type is missing')
    const material = this.carriedWandmakerMaterial(type!)
    const outcome = quest.interact({
      isHero: true,
      hasQuestItem: material !== undefined,
      heroClass: this.w.hero.heroClass as WandmakerHeroClass,
      heroName: '英雄',
    })
    if (outcome.kind === 'quest-dialogue') {
      // `WndQuest(msg1)` closes into `WndQuest(msg2)`; both are dismissable and
      // `Quest.given` is already true, so the next talk is the reminder.
      this.writeWandmakerQuestState(map, quest.save())
      const pages = outcome.introPages.map(page => ({ messageKey: page.textKey, text: page.text }))
      const first = pages[0]
      this.emit('log', wandmaker, this.w.hero, {
        action: 'npc-talk', npcTypeId: wandmaker.typeId,
        messageKey: first?.messageKey ?? 'actors.mobs.npcs.wandmaker.intro_1',
        text: first?.text ?? '',
        pages, questType: outcome.state.type, sound: 'wandmaker',
      }, wandmaker.pos, this.w.hero.pos)
      return false
    }
    if (outcome.kind === 'quest-reminder') {
      this.writeWandmakerQuestState(map, quest.save())
      this.emit('log', wandmaker, this.w.hero, {
        action: 'npc-talk', npcTypeId: wandmaker.typeId,
        messageKey: outcome.reminder!.textKey, text: outcome.reminder!.text,
        questType: outcome.state.type, sound: 'wandmaker',
      }, wandmaker.pos, this.w.hero.pos)
      return false
    }
    if (outcome.kind === 'reward-window') {
      this.writeWandmakerQuestState(map, quest.save())
      const options = outcome.rewardOptions.map(option => option.slot)
      requireRule(options.length > 0, 'invalid-target', 'The Wandmaker has no reward left')
      const requestId = `wandmaker-reward:${wandmaker.id}:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = {
        kind: 'awaiting-selection',
        request: { kind: 'confirmation', requestId, messageKey: WANDMAKER_REWARD_MESSAGE_KEY, options, cancel: 'allowed' },
      }
      this.emit('log', wandmaker, this.w.hero, {
        action: 'wandmaker-reward-window', npcTypeId: wandmaker.typeId,
        messageKey: outcome.rewardDialogue!.messageKey, text: outcome.rewardDialogue!.message,
        questType: outcome.state.type, options,
        wands: outcome.rewardOptions.map(option => ({
          slot: option.slot, itemId: option.item.id, typeId: option.item.typeId,
          level: option.item.level, cursed: option.item.cursed, charges: option.item.charges ?? null,
        })),
      }, wandmaker.pos, this.w.hero.pos)
      return true
    }
    // quest-completed / not-spawned / silent have no window. A destroyed NPC is
    // never selectable again, so this is a genuine rejection.
    requireRule(false, 'invalid-target', outcome.kind === 'quest-completed'
      ? 'The Wandmaker quest is already complete'
      : 'The Wandmaker cannot talk right now')
  }

/**
   * `WndWandmaker.selectReward`: detach the material, identify and grant the
   * chosen wand, yell the farewell, destroy the NPC and `Quest.complete()`.
   */
export function claimWandmakerQuestRewardImpl(this: Engine, slot: WandmakerRewardSlot): void {
    const map = this.map()
    const wandmaker = this.w.mobs.find(mob => mob.active && mob.hp > 0
      && mob.typeId === WANDMAKER_MOB_TYPE_ID && mob.levelId === map.id
      && this.wandmakerQuestComponent(map) !== undefined) as Mutable<MobState> | undefined
    requireRule(!!wandmaker, 'invalid-target', 'No Wandmaker is offering a reward')
    requireRule(isWandmakerQuestSpawnDepth(map.depth), 'unimplemented', 'The Wandmaker only exists on prison depths 7-9')
    const saved = this.readWandmakerQuestState(map)
    requireRule(saved !== null, 'invalid-target', 'This floor has no Wandmaker quest')
    const type = saved!.type
    requireRule(type === 1 || type === 2 || type === 3, 'invalid-save', 'Wandmaker quest type is missing')
    const quest = this.wandmakerQuestInstance(map, saved!)
    const state = quest.snapshot()
    requireRule(state.spawned && state.given && !quest.completed(), 'invalid-target', 'The Wandmaker quest is not ready for a reward')
    const chosen = slot === 'wand1' ? state.wand1 : state.wand2
    requireRule(chosen !== null, 'invalid-target', 'That Wandmaker reward was already taken')
    const material = this.carriedWandmakerMaterial(type)
    requireRule(material !== undefined, 'invalid-target', 'The Wandmaker quest material is not carried')

    const detachedId = this.detachWandmakerMaterial(material!)
    const outcome = quest.selectReward({
      slot,
      heroId: this.w.hero.id,
      levelId: map.id,
      npcCell: wandmaker!.pos,
      questItemId: detachedId,
      hasQuestItem: true,
      canPickUp: item => this.containerFor(item) !== undefined,
    })
    requireRule(outcome.selected && outcome.item !== null, 'invalid-target',
      outcome.reason === 'slot-empty' ? 'That Wandmaker reward was already taken' : 'The Wandmaker reward window is not open')
    const reward = clone(outcome.item!) as Mutable<ItemState>
    const container = this.containerFor(reward)
    requireRule(reward.location.kind !== 'inventory' || container !== undefined, 'unimplemented', 'No bag has room for the Wandmaker reward')
    if (reward.location.kind === 'inventory') {
      reward.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container ?? null }
      this.stackIntoInventory(reward, container ?? null)
      this.w.items.push(reward)
      this.w.hero.inventory.unshift(reward.id)
    } else {
      reward.location = { kind: 'heap', levelId: map.id, cell: wandmaker!.pos }
      this.w.items.push(reward)
      let heap = map.heaps.find(entry => entry.cell === wandmaker!.pos)
      if (!heap) {
        heap = { cell: wandmaker!.pos, type: 'heap', seen: false, itemIds: [], components: [] }
        map.heaps.push(heap)
      }
      heap.itemIds.unshift(reward.id)
    }
    // `Quest.complete()` clears both reward slots; the NPC is destroyed.
    this.addQuestScore(1, outcome.scoreDelta)
    this.writeWandmakerQuestState(map, quest.save())
    this.emit('item', this.w.hero, wandmaker!, {
      action: 'wandmaker-reward', itemId: reward.id, typeId: reward.typeId, slot,
      itemLevel: reward.level, cursed: reward.cursed, charges: reward.charges ?? null, equipped: false,
    }, wandmaker!.pos, this.w.hero.pos)
    this.emit('log', wandmaker!, this.w.hero, {
      action: 'npc-talk', npcTypeId: wandmaker!.typeId,
      messageKey: outcome.farewell!.key, text: outcome.farewell!.text,
      questType: type, scoreDelta: outcome.scoreDelta,
    }, wandmaker!.pos, this.w.hero.pos)
    this.removeWandmakerNpc(wandmaker!)
    this.w.phase = { kind: 'awaiting-command' }
    this.advance()
  }

/** `Wandmaker.destroy()` + `sprite.die()`: keeps the mob record like Ghost.die. */
export function removeWandmakerNpcImpl(this: Engine, wandmaker: Mutable<MobState>): void {
    wandmaker.active = false
    wandmaker.hp = 0
    const floor = this.w.levels.find(level => level.id === wandmaker.levelId)
    if (floor) this.unnoteLandmark('WANDMAKER', floor.depth)
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== wandmaker.id && !wandmaker.buffIds.includes(id))
    for (const buff of this.w.actors.filter(actor => wandmaker.buffIds.includes(actor.id))) buff.active = false
    this.emit('log', wandmaker, this.w.hero, { action: 'wandmaker-depart', npcTypeId: wandmaker.typeId }, wandmaker.pos, wandmaker.pos)
  }

/** The generated `quest:blacksmith` map component, if this floor has one. */
export function blacksmithQuestComponentImpl(this: Engine, map: MapState): ComponentState | undefined {
    return map.components.find(entry => entry.typeId === BLACKSMITH_QUEST_COMPONENT_ID)
  }

export function readBlacksmithQuestStateImpl(this: Engine, map: MapState): BlacksmithQuestSave | null {
    const component = this.blacksmithQuestComponent(map)
    if (!component) return null
    requireRule(validateBlacksmithQuestComponent(component), 'invalid-save', 'Malformed Blacksmith quest state')
    const data = component.data as unknown as Partial<BlacksmithQuestComponentData>
    requireRule(isRecord(data.quest), 'invalid-save', 'Blacksmith quest payload is missing')
    return data.quest as BlacksmithQuestSave
  }

export function writeBlacksmithQuestStateImpl(this: Engine, map: MapState, quest: BlacksmithQuestSave): void {
    const components = map.components as Mutable<ComponentState>[]
    const index = components.findIndex(entry => entry.typeId === BLACKSMITH_QUEST_COMPONENT_ID)
    requireRule(index >= 0, 'invalid-save', 'Blacksmith quest state is missing')
    const component = components[index]!
    components[index] = {
      typeId: component.typeId,
      version: component.version,
      data: { ...component.data, quest } as unknown as Mutable<JsonObject>,
    }
  }

/** The Blacksmith on the current floor, if the quest room was generated here. */
export function blacksmithNpcImpl(this: Engine): Mutable<MobState> | undefined {
    return this.w.mobs.find(mob => mob.active && mob.hp > 0
      && mob.typeId === BLACKSMITH_MOB_TYPE_ID && mob.levelId === this.w.currentLevelId
      && this.blacksmithQuestComponent(this.map()) !== undefined) as Mutable<MobState> | undefined
  }

/**
   * Rebuild `Blacksmith.Quest` from the level component. Rewards are generated
   * lazily with the run RNG on the first interaction (upstream rolls them at
   * spawn, which the port cannot do without a live item factory in generation).
   */
export function blacksmithQuestInstanceImpl(this: Engine, map: MapState, saved: BlacksmithQuestSave): BlacksmithQuest {
    const location: ItemLocation = { kind: 'pending', requestId: 'quest:blacksmith' }
    const dependencies: BlacksmithQuestDependencies = {
      rng: this.random,
      depth: map.depth,
      generatorFactory: ({ depth }) => {
        const registry = createEquipmentGeneratorFactoryRegistry({
          createItem: (typeId, id, target, quantity, options) => this.dep.createItem(typeId, id, target, quantity, options),
          nextItemId: () => this.nextItemId(),
          location,
        })
        const generator = new ItemGenerator<ItemState>({ rng: this.random, depth, classFactories: registry.classFactories })
        return {
          randomWeapon: (floorSet, useDecks) => generator.randomWeapon(floorSet, !useDecks),
          randomMissile: (floorSet, useDecks) => generator.randomMissile(floorSet, !useDecks),
          randomArmor: floorSet => generator.randomArmor(floorSet),
          undoDrop: upstreamClass => generator.undoDrop(upstreamClass),
        }
      },
      createItem: (typeId, id, target, quantity, options) => {
        const created = this.dep.createItem(typeId as ContentId, id, target, quantity, {
          ...(options?.level !== undefined ? { level: options.level } : {}),
          ...(options?.cursed !== undefined ? { cursed: options.cursed } : {}),
          ...(options?.identified !== undefined ? { identified: options.identified } : {}),
        }) as Mutable<ItemState>
        if (options?.levelKnown === true) created.levelKnown = true
        if (options?.cursedKnown === true) created.cursedKnown = true
        return created
      },
      nextItemId: () => this.nextItemId(),
      location,
      parchmentScrapLevel: -1,
    }
    return new BlacksmithQuest(dependencies, { save: saved })
  }

export function blacksmithDefinitionImpl(this: Engine, item: ItemState): ItemDefinition | undefined {
    return this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
  }

export function blacksmithUpgradeDefinitionImpl(this: Engine, item: ItemState): BlacksmithUpgradeDefinition {
    const definition = this.blacksmithDefinition(item)
    requireRule(!!definition && definition.upgradable, 'invalid-target', 'This item cannot be upgraded by the Blacksmith')
    return {
      category: definition!.category,
      upgradable: definition!.upgradable,
      ...(definition!.weapon ? { weaponClass: definition!.weapon.weaponClass } : {}),
      ...(definition!.wand ? { initialWandCharges: definition!.wand.initialCharges } : {}),
    }
  }

/** Items the player owns and the Blacksmith selection could target. */
export function blacksmithOwnedItemsImpl(this: Engine): Mutable<ItemState>[] {
    return this.w.items.filter(item =>
      (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === this.w.hero.id
      && item.quantity > 0) as Mutable<ItemState>[]
  }

export function carriedDarkGoldCountImpl(this: Engine): number {
    return this.w.items
      .filter(item => item.typeId === BLACKSMITH_DARK_GOLD_TYPE_ID
        && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
        && item.location.ownerId === this.w.hero.id)
      .reduce((sum, item) => sum + item.quantity, 0)
  }

export function carriedPickaxeImpl(this: Engine): Mutable<ItemState> | undefined {
    return this.w.items.find(item => item.typeId === BLACKSMITH_PICKAXE_TYPE_ID
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === this.w.hero.id) as Mutable<ItemState> | undefined
  }

/** `item.doPickUp(hero)`, falling back to `Level.drop(item, hero.pos)`. */
export function addBlacksmithItemToHeroImpl(this: Engine, item: Mutable<ItemState>, dropCell: number): Mutable<ItemState> {
    const container = this.containerFor(item)
    if (container === undefined) {
      this.dropBlacksmithItem(item, dropCell)
      return item
    }
    item.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container }
    this.stackIntoInventory(item, container)
    this.w.items.push(item)
    this.w.hero.inventory.push(item.id)
    return item
  }

export function dropBlacksmithItemImpl(this: Engine, item: Mutable<ItemState>, cell: number): void {
    const map = this.map()
    item.location = { kind: 'heap', levelId: map.id, cell }
    this.w.items.push(item)
    let heap = map.heaps.find(entry => entry.cell === cell)
    if (!heap) {
      heap = { cell, type: 'heap', seen: false, itemIds: [], components: [] }
      map.heaps.push(heap)
    }
    heap.itemIds.unshift(item.id)
  }

/** Remove one item (or its whole stack) from the hero's belongings and world. */
export function removeBlacksmithItemImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero as Mutable<HeroState>
    if (item.location.kind === 'equipped' && hero.equipment[item.location.slot] === item.id) {
      hero.equipment[item.location.slot] = null
    }
    this.w.items = this.w.items.filter(entry => entry.id !== item.id)
    hero.inventory = hero.inventory.filter(id => id !== item.id)
    this.syncCrossbowCharge()
  }

export function emitBlacksmithStaticGapsImpl(this: Engine, npc: Mutable<MobState>): void {
    for (const gap of BLACKSMITH_STATIC_GAPS) {
      this.emit('log', npc, this.w.hero, {
        action: 'blacksmith-quest-gap', npcTypeId: npc.typeId, gapCode: gap.code, gapDetail: gap.detail,
      }, npc.pos, this.w.hero.pos)
    }
  }

/**
   * `Blacksmith.interact(hero)`: intro + pickaxe, reminder, the hand-in warning
   * (upstream's mine-exit dialog), the WndBlacksmith menu, or get_lost.
   */
export function talkToBlacksmithImpl(this: Engine, blacksmith: Mutable<MobState>): boolean {
    const map = this.map()
    requireRule(map.id === blacksmith.levelId, 'invalid-target', 'The Blacksmith is not on this floor')
    const saved = this.readBlacksmithQuestState(map)
    requireRule(saved !== null, 'invalid-target', 'This floor has no Blacksmith quest')
    const quest = this.blacksmithQuestInstance(map, saved!)
    const rewards = quest.ensureRewards()
    for (const gap of rewards.gaps) {
      this.emit('log', blacksmith, this.w.hero, {
        action: 'blacksmith-reward-gap', npcTypeId: blacksmith.typeId, gapKind: gap.kind, gapClass: gap.upstreamClass,
      }, blacksmith.pos, this.w.hero.pos)
    }
    this.writeBlacksmithQuestState(map, quest.save())

    const outcome = quest.interact({
      isHero: true,
      heroClass: this.w.hero.heroClass as BlacksmithHeroClass,
      carriedDarkGold: this.carriedDarkGoldCount(),
    })
    // `Quest.given` and the handed-over pickaxe are part of the persisted state
    // even before the intro window is dismissed (upstream sets both on hide).
    this.writeBlacksmithQuestState(map, quest.save())
    switch (outcome.kind) {
      case 'intro': {
        const pickaxe = outcome.pickaxe
        requireRule(!!pickaxe, 'invalid-save', 'The Blacksmith quest produced no pickaxe')
        const item = this.addBlacksmithItemToHero(clone(pickaxe!) as Mutable<ItemState>, blacksmith.pos)
        this.emit('item', this.w.hero, blacksmith, {
          action: 'blacksmith-pickaxe', itemId: item.id, typeId: item.typeId,
        }, blacksmith.pos, this.w.hero.pos)
        const pages = outcome.introPages!.map(page => ({ messageKey: page.textKey, text: page.text }))
        this.emit('log', blacksmith, this.w.hero, {
          action: 'npc-talk', npcTypeId: blacksmith.typeId,
          messageKey: pages[0]!.messageKey, text: pages[0]!.text, pages, sound: 'blacksmith',
        }, blacksmith.pos, this.w.hero.pos)
        this.emitBlacksmithStaticGaps(blacksmith)
        return false
      }
      case 'reminder': {
        this.emit('log', blacksmith, this.w.hero, {
          action: 'npc-talk', npcTypeId: blacksmith.typeId,
          messageKey: outcome.reminder!.textKey, text: outcome.reminder!.text, sound: 'blacksmith',
        }, blacksmith.pos, this.w.hero.pos)
        return false
      }
      case 'delivery-prompt': {
        const requestId = `${BLACKSMITH_REQUEST_PREFIX}deliver:${blacksmith.id}:${this.saveData.payload.nextRequestSequence++}`
        this.w.phase = {
          kind: 'awaiting-selection',
          request: {
            kind: 'confirmation', requestId, messageKey: BLACKSMITH_DELIVERY_MESSAGE_KEY,
            options: [...BLACKSMITH_DELIVERY_OPTIONS], cancel: 'allowed',
          },
        }
        this.emit('log', blacksmith, this.w.hero, {
          action: 'npc-talk', npcTypeId: blacksmith.typeId,
          messageKey: outcome.delivery!.textKey, text: outcome.delivery!.text,
          options: [...BLACKSMITH_DELIVERY_OPTIONS], darkGold: this.carriedDarkGoldCount(), sound: 'blacksmith',
        }, blacksmith.pos, this.w.hero.pos)
        return true
      }
      case 'reward-window': {
        // `Blacksmith.interact`: a pending smith reward reopens WndSmith directly
        // (the "game closed during smith reward selection" guard).
        if (quest.smithRewards !== null && (quest.snapshot().smiths ?? 0) > 0) {
          this.openBlacksmithSmithRewards(blacksmith, quest)
          return true
        }
        this.openBlacksmithMenu(blacksmith, quest)
        return true
      }
      case 'get-lost': {
        this.emit('log', blacksmith, this.w.hero, {
          action: 'npc-talk', npcTypeId: blacksmith.typeId,
          messageKey: outcome.reminder!.textKey, text: outcome.reminder!.text, sound: 'blacksmith',
        }, blacksmith.pos, this.w.hero.pos)
        return false
      }
      default: {
        requireRule(false, 'invalid-target', 'The Blacksmith cannot talk right now')
      }
    }
    return false
  }

export function openBlacksmithMenuImpl(this: Engine, blacksmith: Mutable<MobState>, quest: BlacksmithQuest): void {
    const dialog = quest.windowState()
    const requestId = `${BLACKSMITH_REQUEST_PREFIX}menu:${blacksmith.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: {
        kind: 'confirmation', requestId, messageKey: BLACKSMITH_MENU_MESSAGE_KEY,
        options: [...BLACKSMITH_MENU_OPTIONS], cancel: 'allowed',
      },
    }
    this.emit('log', blacksmith, this.w.hero, {
      action: 'blacksmith-window', npcTypeId: blacksmith.typeId,
      messageKey: dialog.promptKey, text: dialog.prompt, favor: dialog.favor,
      buttons: dialog.buttons.map(button => ({
        option: button.option, labelKey: button.labelKey, label: button.label,
        cost: button.cost, enabled: button.enabled,
      })),
    }, blacksmith.pos, this.w.hero.pos)
  }

export function openBlacksmithSmithRewardsImpl(this: Engine, blacksmith: Mutable<MobState>, quest: BlacksmithQuest): void {
    const rewards = quest.smithRewards
    requireRule(!!rewards && rewards.length > 0, 'invalid-target', 'The Blacksmith has no reward prepared')
    const requestId = `${BLACKSMITH_REQUEST_PREFIX}smith:${blacksmith.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: {
        kind: 'item', requestId, sourceItemId: BLACKSMITH_ITEM_SOURCE,
        candidates: rewards!.map(item => item.id), cancel: 'allowed',
      },
    }
    this.emit('log', blacksmith, this.w.hero, {
      action: 'blacksmith-smith-window', npcTypeId: blacksmith.typeId,
      messageKey: BLACKSMITH_DIALOGUE_KEYS.smithPrompt, text: BLACKSMITH_DIALOGUE_TEXT.smithPrompt,
      rewards: rewards!.map(item => ({ itemId: item.id, typeId: item.typeId, level: item.level, cursed: item.cursed })),
    }, blacksmith.pos, this.w.hero.pos)
  }

/**
   * `Blacksmith.Quest.complete()`: the ore is converted into favor and the
   * pickaxe (with any upgrades) is taken back for the re-purchase. Triggered at
   * the hand-in because the MiningLevel branch is not ported.
   */
export function completeBlacksmithQuestImpl(this: Engine, blacksmith: Mutable<MobState> | null, map = this.map()): void {
    const saved = this.readBlacksmithQuestState(map)
    requireRule(saved !== null, 'invalid-target', 'This floor has no Blacksmith quest')
    const quest = this.blacksmithQuestInstance(map, saved!)
    const gold = this.w.items.filter(item => item.typeId === BLACKSMITH_DARK_GOLD_TYPE_ID
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === this.w.hero.id) as Mutable<ItemState>[]
    const quantity = gold.reduce((sum, item) => sum + item.quantity, 0)
    for (const stack of gold) this.removeBlacksmithItem(stack)

    const carriedPickaxe = this.carriedPickaxe()
    let storedPickaxe: ItemState | null = null
    if (carriedPickaxe) {
      const copy = clone(carriedPickaxe) as Mutable<ItemState>
      copy.location = { kind: 'pending', requestId: 'quest:blacksmith' }
      storedPickaxe = copy
      this.removeBlacksmithItem(carriedPickaxe)
    }

    const outcome = quest.complete({ darkGoldQuantity: quantity, pickaxe: storedPickaxe })
    this.writeBlacksmithQuestState(map, quest.save())
    // `Blacksmith.Quest.complete`: `Statistics.questScores[2] += favor`.
    this.addQuestScore(2, outcome.scoreDelta)
    this.emit('item', this.w.hero, blacksmith, {
      action: 'blacksmith-hand-in', darkGoldQuantity: outcome.darkGoldQuantity, favor: outcome.favor,
      darkGoldFavor: outcome.darkGoldFavor, bossBonus: outcome.bossBonus,
      freePickaxe: outcome.freePickaxe, pickaxeTaken: carriedPickaxe !== undefined,
    }, this.w.hero.pos, blacksmith?.pos ?? null)
    this.emit('log', blacksmith, this.w.hero, {
      action: 'blacksmith-quest-complete', npcTypeId: BLACKSMITH_MOB_TYPE_ID,
      messageKey: 'blacksmith:completed',
      text: `人情 +${outcome.favor}（暗金矿石 ${outcome.darkGoldQuantity} 块，${outcome.darkGoldFavor} 人情${outcome.bossBonus ? `，矿主 +${outcome.bossBonus}` : ''}）`,
      favor: outcome.favor, scoreDelta: outcome.scoreDelta,
    }, blacksmith?.pos ?? null, this.w.hero.pos)
  }

/** `WndReforge`/`HardenSelector`/`UpgradeSelector`/`WndSmith` request dispatch. */
export function resolveBlacksmithSelectionImpl(this: Engine, c: GameCommand, request: SelectionRequest): void {
    requireRule(c.type === 'select-item' || c.type === 'confirm' || c.type === 'cancel', 'busy', 'Selection must be resolved first')
    const blacksmith = this.blacksmithNpc()
    requireRule(!!blacksmith, 'invalid-target', 'No Blacksmith is offering service')
    const map = this.map()
    const saved = this.readBlacksmithQuestState(map)
    requireRule(saved !== null, 'invalid-target', 'This floor has no Blacksmith quest')
    const quest = this.blacksmithQuestInstance(map, saved!)
    const payload = request.requestId.slice(BLACKSMITH_REQUEST_PREFIX.length)
    const kind = payload.slice(0, payload.indexOf(':'))
    const closeSelection = (): void => {
      this.w.phase = { kind: 'awaiting-command' }
    }
    const ensureCanServe = (): void => {
      requireRule(quest.snapshot().completed, 'invalid-target', 'The Blacksmith quest is not complete')
      requireRule(quest.rewardsAvailable(), 'invalid-target', 'The Blacksmith has no work left for you')
    }

    if (kind === 'deliver') {
      if (c.type === 'cancel' || (c.type === 'confirm' && c.option === 'not-yet')) {
        closeSelection()
        this.emit('log', blacksmith!, this.w.hero, {
          action: 'blacksmith-delivery-declined', npcTypeId: blacksmith!.typeId,
          messageKey: BLACKSMITH_DIALOGUE_KEYS.cancel, text: BLACKSMITH_DIALOGUE_TEXT.cancel,
        }, blacksmith!.pos, this.w.hero.pos)
        return
      }
      requireRule(c.type === 'confirm' && c.option === 'done', 'invalid-target', 'Finish handing in the dark gold or cancel')
      this.completeBlacksmithQuest(blacksmith!)
      closeSelection()
      return
    }

    if (kind === 'menu') {
      if (c.type === 'cancel') {
        closeSelection()
        return
      }
      requireRule(c.type === 'confirm' && isBlacksmithMenuOption(c.option), 'invalid-target', 'Choose a Blacksmith service')
      ensureCanServe()
      const option = c.option as BlacksmithMenuOption
      if (option === 'pickaxe') {
        const outcome = quest.buyPickaxe()
        const pickaxe = this.addBlacksmithItemToHero(clone(outcome.pickaxe) as Mutable<ItemState>, blacksmith!.pos)
        this.writeBlacksmithQuestState(map, quest.save())
        closeSelection()
        this.emit('item', this.w.hero, blacksmith!, {
          action: 'blacksmith-pickaxe', itemId: pickaxe.id, typeId: pickaxe.typeId, cost: outcome.cost,
        }, blacksmith!.pos, this.w.hero.pos)
        return
      }
      if (option === 'cashout') {
        this.emit('log', blacksmith!, this.w.hero, {
          action: 'blacksmith-cashout-confirm', npcTypeId: blacksmith!.typeId,
          messageKey: BLACKSMITH_DIALOGUE_KEYS.cashoutVerify,
          text: blacksmithCashoutVerifyText(quest.favor), favor: quest.favor,
        }, blacksmith!.pos, this.w.hero.pos)
        const outcome = quest.cashOut()
        this.w.gold += outcome.gold
        this.stats().goldCollected += outcome.gold
        this.writeBlacksmithQuestState(map, quest.save())
        closeSelection()
        this.emit('item', this.w.hero, blacksmith!, {
          action: 'blacksmith-cashout', gold: outcome.gold, favor: 0,
        }, blacksmith!.pos, this.w.hero.pos)
        return
      }
      if (option === 'reforge') {
        const candidates = this.blacksmithOwnedItems()
          .filter(item => isBlacksmithReforgeSelectable(item, this.blacksmithDefinition(item)))
        requireRule(candidates.length >= 2, 'invalid-target', 'Two identified, uncursed, upgradable items are required')
        const requestId = `${BLACKSMITH_REQUEST_PREFIX}reforge-first:${this.saveData.payload.nextRequestSequence++}`
        this.w.phase = {
          kind: 'awaiting-selection',
          request: { kind: 'item', requestId, sourceItemId: BLACKSMITH_ITEM_SOURCE, candidates: candidates.map(item => item.id), cancel: 'allowed' },
        }
        this.emit('log', blacksmith!, this.w.hero, {
          action: 'blacksmith-reforge-window', npcTypeId: blacksmith!.typeId,
          messageKey: BLACKSMITH_DIALOGUE_KEYS.reforgeMessage, text: BLACKSMITH_DIALOGUE_TEXT.reforgeMessage,
          favor: quest.favor,
        }, blacksmith!.pos, this.w.hero.pos)
        return
      }
      if (option === 'harden') {
        const candidates = this.blacksmithOwnedItems()
          .filter(item => isBlacksmithHardenSelectable(item, this.blacksmithDefinition(item)))
        requireRule(candidates.length > 0, 'invalid-target', 'No identified, uncursed item can be hardened')
        const requestId = `${BLACKSMITH_REQUEST_PREFIX}harden:${this.saveData.payload.nextRequestSequence++}`
        this.w.phase = {
          kind: 'awaiting-selection',
          request: { kind: 'item', requestId, sourceItemId: BLACKSMITH_ITEM_SOURCE, candidates: candidates.map(item => item.id), cancel: 'allowed' },
        }
        this.emit('log', blacksmith!, this.w.hero, {
          action: 'blacksmith-harden-window', npcTypeId: blacksmith!.typeId,
          messageKey: BLACKSMITH_DIALOGUE_KEYS.hardenPrompt, text: BLACKSMITH_DIALOGUE_TEXT.hardenPrompt,
        }, blacksmith!.pos, this.w.hero.pos)
        return
      }
      if (option === 'upgrade') {
        const candidates = this.blacksmithOwnedItems()
          .filter(item => isBlacksmithUpgradeSelectable(item, this.blacksmithDefinition(item)))
        requireRule(candidates.length > 0, 'invalid-target', 'No identified, uncursed item below +2 can be upgraded')
        const requestId = `${BLACKSMITH_REQUEST_PREFIX}upgrade:${this.saveData.payload.nextRequestSequence++}`
        this.w.phase = {
          kind: 'awaiting-selection',
          request: { kind: 'item', requestId, sourceItemId: BLACKSMITH_ITEM_SOURCE, candidates: candidates.map(item => item.id), cancel: 'allowed' },
        }
        this.emit('log', blacksmith!, this.w.hero, {
          action: 'blacksmith-upgrade-window', npcTypeId: blacksmith!.typeId,
          messageKey: BLACKSMITH_DIALOGUE_KEYS.upgradePrompt, text: BLACKSMITH_DIALOGUE_TEXT.upgradePrompt,
        }, blacksmith!.pos, this.w.hero.pos)
        return
      }
      // 'smith'
      this.emit('log', blacksmith!, this.w.hero, {
        action: 'blacksmith-smith-verify', npcTypeId: blacksmith!.typeId,
        messageKey: BLACKSMITH_DIALOGUE_KEYS.smithVerify, text: BLACKSMITH_DIALOGUE_TEXT.smithVerify,
        cost: BLACKSMITH_SMITH_COST, favor: quest.favor,
      }, blacksmith!.pos, this.w.hero.pos)
      const outcome = quest.beginSmith()
      this.writeBlacksmithQuestState(map, quest.save())
      this.openBlacksmithSmithRewards(blacksmith!, quest)
      this.emit('log', blacksmith!, this.w.hero, {
        action: 'blacksmith-smith-paid', npcTypeId: blacksmith!.typeId, cost: outcome.cost, favor: quest.favor,
      }, blacksmith!.pos, this.w.hero.pos)
      return
    }

    if (kind === 'reforge-first') {
      if (c.type === 'cancel') {
        closeSelection()
        return
      }
      requireRule(c.type === 'select-item' && request.kind === 'item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a reforge candidate')
      const first = this.owned(c.itemId) as Mutable<ItemState>
      const secondCandidates = this.blacksmithOwnedItems()
        .filter(item => item.id !== first.id && item.typeId === first.typeId
          && isBlacksmithReforgeSelectable(item, this.blacksmithDefinition(item)))
      requireRule(secondCandidates.length > 0, 'invalid-target', 'The Blacksmith needs a second item of the same type')
      const requestId = `${BLACKSMITH_REQUEST_PREFIX}reforge-second:${first.id}:${this.saveData.payload.nextRequestSequence++}`
      this.w.phase = {
        kind: 'awaiting-selection',
        request: { kind: 'item', requestId, sourceItemId: BLACKSMITH_ITEM_SOURCE, candidates: secondCandidates.map(item => item.id), cancel: 'allowed' },
      }
      this.emit('log', blacksmith!, this.w.hero, {
        action: 'blacksmith-reforge-second', npcTypeId: blacksmith!.typeId,
        messageKey: BLACKSMITH_DIALOGUE_KEYS.reforgeMessage, text: BLACKSMITH_DIALOGUE_TEXT.reforgeMessage,
        firstItemId: first.id,
      }, blacksmith!.pos, this.w.hero.pos)
      return
    }

    if (kind === 'reforge-second') {
      if (c.type === 'cancel') {
        closeSelection()
        return
      }
      requireRule(c.type === 'select-item' && request.kind === 'item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a reforge candidate')
      const rest = payload.slice('reforge-second:'.length)
      const split = rest.lastIndexOf(':')
      const firstId = split >= 0 ? rest.slice(0, split) : rest
      const first = this.owned(firstId) as Mutable<ItemState>
      const second = this.owned(c.itemId) as Mutable<ItemState>
      const outcome = quest.reforge(first, second, {
        first: this.blacksmithUpgradeDefinition(first),
        second: this.blacksmithUpgradeDefinition(second),
      })
      const strongerId = outcome.upgraded.id
      const index = this.w.items.findIndex(entry => entry.id === strongerId)
      requireRule(index >= 0, 'invalid-save', 'Reforged item is missing')
      this.w.items[index] = clone(outcome.upgraded) as Mutable<ItemState>
      const destroyed = this.w.items.find(entry => entry.id === outcome.destroyed.id) as Mutable<ItemState> | undefined
      if (destroyed) this.removeBlacksmithItem(destroyed)
      if (outcome.sealLevel !== null) {
        const seal = this.dep.createItem(ITEM_IDS.brokenSeal, this.nextItemId(), { kind: 'heap', levelId: map.id, cell: this.w.hero.pos }, 1, { level: outcome.sealLevel }) as Mutable<ItemState>
        this.dropBlacksmithItem(seal, this.w.hero.pos)
      }
      this.writeBlacksmithQuestState(map, quest.save())
      closeSelection()
      this.emit('item', this.w.hero, blacksmith!, {
        action: 'blacksmith-reforge', itemId: strongerId, typeId: outcome.upgraded.typeId,
        level: outcome.upgraded.level, destroyedItemId: outcome.destroyed.id, cost: outcome.cost,
      }, blacksmith!.pos, this.w.hero.pos)
      return
    }

    if (kind === 'harden' || kind === 'upgrade') {
      if (c.type === 'cancel') {
        closeSelection()
        return
      }
      requireRule(c.type === 'select-item' && request.kind === 'item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a selection candidate')
      const item = this.owned(c.itemId) as Mutable<ItemState>
      const outcome = kind === 'harden' ? quest.harden(item) : quest.upgrade(item, this.blacksmithUpgradeDefinition(item))
      const index = this.w.items.findIndex(entry => entry.id === outcome.item.id)
      requireRule(index >= 0, 'invalid-save', 'Blacksmith target item is missing')
      this.w.items[index] = clone(outcome.item) as Mutable<ItemState>
      this.writeBlacksmithQuestState(map, quest.save())
      closeSelection()
      this.emit('item', this.w.hero, blacksmith!, {
        action: kind === 'harden' ? 'blacksmith-harden' : 'blacksmith-upgrade',
        itemId: outcome.item.id, typeId: outcome.item.typeId, level: outcome.item.level, cost: outcome.cost,
      }, blacksmith!.pos, this.w.hero.pos)
      return
    }

    if (kind === 'smith') {
      if (c.type === 'cancel') {
        closeSelection()
        this.emit('log', blacksmith!, this.w.hero, {
          action: 'blacksmith-smith-declined', npcTypeId: blacksmith!.typeId,
          messageKey: BLACKSMITH_DIALOGUE_KEYS.cancel, text: BLACKSMITH_DIALOGUE_TEXT.cancel,
        }, blacksmith!.pos, this.w.hero.pos)
        return
      }
      requireRule(c.type === 'select-item' && request.kind === 'item' && request.candidates.includes(c.itemId), 'invalid-target', 'Item is not a smith reward')
      const rewards = quest.smithRewards
      requireRule(!!rewards, 'invalid-target', 'The Blacksmith has no reward prepared')
      const index = rewards!.findIndex(item => item.id === c.itemId)
      requireRule(index >= 0, 'invalid-target', 'Unknown smith reward')
      const outcome = quest.claimSmithReward(index)
      const reward = clone(outcome.reward) as Mutable<ItemState>
      const definition = this.blacksmithDefinition(reward)
      let granted: ItemState = reward
      if (definition?.weapon?.weaponClass === 'melee') {
        granted = applyBlacksmithAffix(granted, 'weapon', outcome.enchant)
        if (outcome.enchant && !outcome.enchant.runtimeSupported) {
          this.emit('log', blacksmith!, this.w.hero, {
            action: 'blacksmith-reward-affix-gap', npcTypeId: blacksmith!.typeId,
            affix: outcome.enchant.upstreamClass, gapCode: 'unported-reward-affix',
          }, blacksmith!.pos, this.w.hero.pos)
        }
      } else if (definition?.armor) {
        granted = applyBlacksmithAffix(granted, 'armor', outcome.glyph)
        if (outcome.glyph && !outcome.glyph.runtimeSupported) {
          this.emit('log', blacksmith!, this.w.hero, {
            action: 'blacksmith-reward-affix-gap', npcTypeId: blacksmith!.typeId,
            affix: outcome.glyph.upstreamClass, gapCode: 'unported-reward-affix',
          }, blacksmith!.pos, this.w.hero.pos)
        }
      } else if (definition?.weapon?.weaponClass === 'missile' && outcome.enchant) {
        this.emit('log', blacksmith!, this.w.hero, {
          action: 'blacksmith-reward-affix-gap', npcTypeId: blacksmith!.typeId,
          affix: outcome.enchant.upstreamClass, gapCode: 'missile-affix-not-modeled',
        }, blacksmith!.pos, this.w.hero.pos)
      }
      const finalItem = clone({ ...granted, identified: true, levelKnown: true, cursedKnown: true }) as Mutable<ItemState>
      const placed = this.addBlacksmithItemToHero(finalItem, blacksmith!.pos)
      this.writeBlacksmithQuestState(map, quest.save())
      closeSelection()
      this.emit('item', this.w.hero, blacksmith!, {
        action: 'blacksmith-reward', itemId: placed.id, typeId: placed.typeId,
        level: placed.level, cursed: placed.cursed,
        enchantment: outcome.enchant?.runtimeId ?? null, glyph: outcome.glyph?.runtimeId ?? null,
      }, blacksmith!.pos, this.w.hero.pos)
      this.emit('log', blacksmith!, this.w.hero, {
        action: 'npc-talk', npcTypeId: blacksmith!.typeId,
        messageKey: BLACKSMITH_DIALOGUE_KEYS.confirm, text: BLACKSMITH_DIALOGUE_TEXT.confirm,
      }, blacksmith!.pos, this.w.hero.pos)
      return
    }

    requireRule(false, 'invalid-target', 'Unknown Blacksmith selection')
  }

/**
   * `Hero.actMine`'s WALL_DECO branch: while the Blacksmith quest is active and
   * the pickaxe is carried, a Caves gold vein can be mined for one DarkGold.
   * This accepted ordinary-Caves deviation stays separate from MiningLevel digging.
   */
export function blacksmithMiningAllowedImpl(this: Engine): boolean {
    if (!this.carriedPickaxe()) return false
    const saved = this.readBlacksmithQuestState(this.map())
    return saved !== null && saved.spawned === true && saved.given === true && saved.completed !== true
  }

/** Adjacent Hero.actMine. Nonadjacent getCloser remains an adapter gap. */
export function mineMiningTerrainImpl(this: Engine, cell: number): void {
    const map = this.map(), hero = this.w.hero
    requireRule(map.typeId === 'level:mining' && map.branch === 1 && !!this.carriedPickaxe(), 'invalid-target', 'The pickaxe cannot mine here')
    const plan = planMiningAction({ width: map.width, height: map.height, terrain: map.terrain, heroCell: hero.pos, targetCell: cell })
    requireRule(plan !== null, 'invalid-target', 'Mining requires an adjacent interior target')
    // `Hero.actMine`: only the `WALL` and `WALL_DECO` branches shake (0.5, 0.5);
    // crystals and boulders only splash. Read the terrain before `setTerrain`.
    const minedTerrain = map.terrain[cell]
    const minedShake: JsonObject = minedTerrain === Terrain.WALL || minedTerrain === Terrain.WALL_DECO ? { shake: SHAKE_MINE } : {}
    if (plan.extraHunger) {
      const state = this.survival()
      // `Hunger.affectHunger(-3)`: with WellFed attached the energy drains the
      // buff's remaining turns instead of raising hunger.
      const wellFed = this.wellFedActor()
      const wellFedData = wellFed ? readWellFedData(wellFed.components[0] as { typeId: string; version: number; data: Record<string, unknown> }) : null
      const result = miningWallHunger({ ...state.hunger, ht: hero.ht, ...(wellFedData ? { wellFedLeft: wellFedData.left } : {}) })
      if (wellFed && wellFedData && result.wellFedLeft !== undefined) {
        wellFed.components[0] = wellFedComponent({ targetId: hero.id, left: drainWellFed(wellFedData, -plan.extraHunger).left }) as Mutable<ComponentState>
        this.emit('buff', hero, null, { action: 'well-fed-drained', left: result.wellFedLeft }, hero.pos, hero.pos)
      } else {
        this.commitSurvival({ state: { ...state, hunger: { level: result.level, partialDamage: result.partialDamage } },
          target: { hp: Math.max(0, hero.hp - result.damage), ht: hero.ht, shielding: hero.shielding },
          events: [
            ...(result.warning ? [{ at: this.w.scheduler.now, type: result.warning === 'hungry' ? 'hunger-hungry' as const : 'hunger-starving' as const, targetId: hero.id, data: { level: result.level } }] : []),
            ...(result.damage ? [{ at: this.w.scheduler.now, type: 'hunger-damage' as const, targetId: hero.id, data: { amount: result.damage, fatal: hero.hp <= result.damage } }] : []),
          ], detach: false, inactive: false, skipped: false })
      }
    }
    if (plan.goldQuantity) {
      const gold = clone(this.dep.createItem(BLACKSMITH_DARK_GOLD_TYPE_ID, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, { identified: true })) as Mutable<ItemState>
      this.addBlacksmithItemToHero(gold, plan.goldDropCell!)
      // addBlacksmithItemToHero has no spend: source doPickUp(+TICK) and
      // spend(-TICK) cancel before the final spendAndNext(TICK).
      const total = this.carriedDarkGoldCount()
      this.emit('item', hero, null, { action: 'mine-dark-gold', itemId: gold.id, typeId: gold.typeId, quantity: 1, total }, hero.pos, cell)
      if (gold.location.kind === 'inventory' && total % 5 === 0) this.emit('log', hero, null, {
        action: 'dark-gold-total', messageKey: 'items.quest.darkgold.you_now_have',
        text: `你身上现在有 ${total} 块暗金矿石。`, total, important: total >= 40,
      }, hero.pos, cell)
    }
    // Legacy mining saves may predate the optional discoverable cache.
    map.discoverable ??= discoverableMask(map.terrain, map.width)
    for (const change of plan.terrainChanges) this.setTerrain(change.cell, change.to)
    for (const candidate of plan.discoverableCells) map.discoverable[candidate] = true
    this.refreshVision()
    this.spend(hero, plan.actionTime)
    this.emit('terrain', hero, null, { action: 'mine-terrain', cell, cells: plan.terrainChanges.map(change => change.cell), ...minedShake }, hero.pos, cell)
    // `Hero.actMine`: only the plain `WALL` branch sprays `Speck ROCK` x2 at the
    // dug cell (`WALL_DECO` shakes alone), so the burst gets its own event.
    if (minedTerrain === Terrain.WALL) this.emit('terrain', hero, null, { action: 'mined-wall', cell }, hero.pos, cell)
  }

export function mineBlacksmithVeinImpl(this: Engine, cell: number): void {
    const map = this.map()
    const hero = this.w.hero
    requireRule(this.blacksmithMiningAllowed(), 'invalid-target', 'The pickaxe cannot mine here')
    requireRule(this.distance(hero.pos, cell) === 1, 'invalid-target', 'The gold vein is out of reach')
    requireRule(map.terrain[cell] === Terrain.WALL_DECO, 'invalid-target', 'There is no gold vein here')
    const plan = planMiningAction({ width: map.width, height: map.height, terrain: map.terrain, heroCell: hero.pos, targetCell: cell })
    requireRule(plan !== null && plan.goldQuantity === 1, 'invalid-target', 'There is no mineable gold vein here')
    const gold = clone(this.dep.createItem(BLACKSMITH_DARK_GOLD_TYPE_ID, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, { identified: true })) as Mutable<ItemState>
    this.addBlacksmithItemToHero(gold, plan.goldDropCell!)
    for (const change of plan.terrainChanges) this.setTerrain(change.cell, change.to)
    this.spend(hero, plan.actionTime)
    this.emit('terrain', hero, null, { action: 'mine-gold-vein', cell, shake: SHAKE_MINE }, hero.pos, cell)
    const total = this.carriedDarkGoldCount()
    this.emit('item', hero, null, {
      action: 'mine-dark-gold', itemId: gold.id, typeId: gold.typeId, quantity: gold.quantity, total,
    }, hero.pos, cell)
    if (total % 5 === 0) {
      this.emit('log', hero, null, {
        action: 'dark-gold-total', messageKey: 'items.quest.darkgold.you_now_have',
        text: `你身上现在有 ${total} 块暗金矿石。`, total, important: total >= 40,
      }, hero.pos, cell)
    }
  }

/** The generated `quest:imp` map component, if this floor has one. */
export function impQuestComponentImpl(this: Engine, map: MapState): ComponentState | undefined {
    return map.components.find(entry => entry.typeId === IMP_QUEST_COMPONENT_ID)
  }

export function readImpQuestStateImpl(this: Engine, map: MapState): ImpQuestSave | null {
    const component = this.impQuestComponent(map)
    if (!component) return null
    requireRule(validateImpQuestComponent(component), 'invalid-save', 'Malformed Imp quest state')
    const data = component.data as unknown as Partial<ImpQuestComponentData>
    requireRule(isRecord(data.quest), 'invalid-save', 'Imp quest payload is missing')
    return data.quest as ImpQuestSave
  }

export function writeImpQuestStateImpl(this: Engine, map: MapState, quest: ImpQuestSave): void {
    const components = map.components as Mutable<ComponentState>[]
    const index = components.findIndex(entry => entry.typeId === IMP_QUEST_COMPONENT_ID)
    requireRule(index >= 0, 'invalid-save', 'Imp quest state is missing')
    const component = components[index]!
    components[index] = {
      typeId: component.typeId,
      version: component.version,
      data: { ...component.data, quest } as unknown as Mutable<JsonObject>,
    }
  }

/** `Imp.Quest` is a static run field upstream; the component lives on the spawn floor. */
export function findImpQuestAcrossLevelsImpl(this: Engine): { readonly level: MapState; readonly quest: ImpQuestSave } | undefined {
    for (const level of this.w.levels) {
      const component = this.impQuestComponent(level)
      if (!component) continue
      requireRule(validateImpQuestComponent(component), 'invalid-save', 'Malformed Imp quest state')
      const data = component.data as unknown as Partial<ImpQuestComponentData>
      requireRule(isRecord(data.quest), 'invalid-save', 'Imp quest payload is missing')
      return { level, quest: data.quest as ImpQuestSave }
    }
    return undefined
  }

export function impNpcImpl(this: Engine): Mutable<MobState> | undefined {
    return this.w.mobs.find(mob => mob.active && mob.hp > 0
      && mob.typeId === IMP_MOB_TYPE_ID && mob.levelId === this.w.currentLevelId
      && this.impQuestComponent(this.map()) !== undefined) as Mutable<MobState> | undefined
  }

export function carriedDwarfTokensImpl(this: Engine): number {
    return this.w.items
      .filter(item => item.typeId === DWARF_TOKEN_TYPE_ID
        && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
        && item.location.ownerId === this.w.hero.id)
      .reduce((sum, item) => sum + item.quantity, 0)
  }

/** `tokens.detachAll(Dungeon.hero.belongings.backpack)`: removes every token stack. */
export function detachAllDwarfTokensImpl(this: Engine): void {
    const hero = this.w.hero as Mutable<HeroState>
    const owned = this.w.items.filter(item => item.typeId === DWARF_TOKEN_TYPE_ID
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === hero.id)
    for (const token of owned) {
      if (token.location.kind === 'equipped') hero.equipment[token.location.slot] = null
      this.w.items = this.w.items.filter(entry => entry.id !== token.id)
      hero.inventory = hero.inventory.filter(id => id !== token.id)
    }
  }

export function emitImpStaticGapsImpl(this: Engine, imp: Mutable<MobState>): void {
    for (const gap of IMP_QUEST_STATIC_GAPS) {
      this.emit('log', imp, this.w.hero, {
        action: 'imp-quest-gap', npcTypeId: imp.typeId, gapCode: gap.code, gapDetail: gap.detail,
      }, imp.pos, this.w.hero.pos)
    }
  }

export function impTokenRequirementImpl(this: Engine, quest: ImpQuestSave): number {
    // `tokens.quantity() >= 5 || (!alternative && tokens.quantity() >= 4)`
    return quest.alternative ? 5 : 4
  }

export function impDialogueTextImpl(this: Engine, template: string): string {
    return template.split('%s').join('英雄')
  }

/**
   * `Imp.interact(hero)`'s pinned legacy branch: intro (sets `Quest.given`
   * immediately), reminder, or `WndImpOld` once enough DwarfTokens are carried.
   */
export function talkToImpImpl(this: Engine, imp: Mutable<MobState>): boolean {
    const map = this.map()
    requireRule(map.id === imp.levelId, 'invalid-target', 'The Imp is not on this floor')
    requireRule(isImpQuestSpawnDepth(map.depth), 'unimplemented', 'The Imp only exists on City depths 17-19')
    const saved = this.readImpQuestState(map)
    requireRule(saved !== null, 'invalid-target', 'This floor has no Imp quest')
    const quest = saved!
    if (quest.oldQuest !== true) return talkToVaultImp.call(this, imp, quest)
    requireRule(!quest.completed, 'invalid-target', 'The Imp quest is already complete')
    const required = this.impTokenRequirement(quest)

    if (!quest.given) {
      const next: ImpQuestSave = { ...quest, given: true, completed: false }
      this.writeImpQuestState(map, next)
      const rivalKey = quest.alternative ? IMP_DIALOGUE.oldMonks1Key : IMP_DIALOGUE.oldGolems1Key
      const rivalText = quest.alternative ? IMP_DIALOGUE.oldMonks1 : IMP_DIALOGUE.oldGolems1
      this.emit('log', imp, this.w.hero, {
        action: 'npc-talk', npcTypeId: imp.typeId,
        messageKey: IMP_DIALOGUE.oldIntroKey,
        text: `${IMP_DIALOGUE.oldIntro}\n\n${rivalText}`,
        textKeys: [IMP_DIALOGUE.oldIntroKey, rivalKey],
        questAlternative: quest.alternative === true, tokenRequired: required, sound: 'imp',
      }, imp.pos, this.w.hero.pos)
      this.emitImpStaticGaps(imp)
      return false
    }

    const tokenCount = this.carriedDwarfTokens()
    if (tokenCount < required) {
      this.emit('log', imp, this.w.hero, {
        action: 'npc-talk', npcTypeId: imp.typeId,
        messageKey: quest.alternative ? IMP_DIALOGUE.oldMonks2Key : IMP_DIALOGUE.oldGolems2Key,
        text: this.impDialogueText(quest.alternative ? IMP_DIALOGUE.oldMonks2 : IMP_DIALOGUE.oldGolems2),
        questAlternative: quest.alternative === true, tokenCount, tokenRequired: required, sound: 'imp',
      }, imp.pos, this.w.hero.pos)
      return false
    }

    const requestId = `${IMP_QUEST_REQUEST_PREFIX}reward:${imp.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: {
        kind: 'confirmation', requestId, messageKey: IMP_REWARD_MESSAGE_KEY,
        options: [...IMP_REWARD_OPTIONS], cancel: 'allowed',
      },
    }
    this.emit('log', imp, this.w.hero, {
      action: 'imp-reward-window', npcTypeId: imp.typeId,
      messageKey: IMP_DIALOGUE.rewardMessageKey, text: IMP_DIALOGUE.rewardMessage,
      rewardLabelKey: IMP_DIALOGUE.rewardLabelKey, rewardLabel: IMP_DIALOGUE.rewardLabel,
      rewardTypeId: quest.reward?.typeId ?? null, rewardLevel: quest.reward?.level ?? null,
      tokenCount, tokenRequired: required, questAlternative: quest.alternative === true,
    }, imp.pos, this.w.hero.pos)
    return true
  }

/**
   * `WndImpOld.takeReward`: detach all tokens, identify and collect the ring
   * (drop at the Imp's cell when the backpack is full), yell the farewell,
   * destroy the Imp and run `Quest.oldComplete()`.
   */
export function claimImpQuestRewardImpl(this: Engine): void {
    const imp = this.impNpc()
    requireRule(!!imp, 'invalid-target', 'No Imp is offering a reward')
    const map = this.map()
    const quest = this.readImpQuestState(map)
    requireRule(quest !== null, 'invalid-target', 'This floor has no Imp quest')
    requireRule(quest!.given && !quest!.completed, 'invalid-target', 'The Imp quest is not ready for a reward')
    requireRule(quest!.reward !== null, 'invalid-save', 'The Imp reward ring is missing')
    const required = this.impTokenRequirement(quest!)
    const tokenCount = this.carriedDwarfTokens()
    requireRule(tokenCount >= required, 'invalid-target', 'Not enough dwarf tokens')
    const spec = quest!.reward!

    const reward = clone(this.dep.createItem(spec.typeId, this.nextItemId(), {
      kind: 'inventory', ownerId: this.w.hero.id, containerId: null,
    }, 1, {
      level: spec.level, cursed: true, identified: false,
    })) as Mutable<ItemState>
    // `Item.identify(false)`: level and curse become known; the ring gem type
    // stays unknown (Ring.setKnown is a separate pickup/equip rule).
    reward.levelKnown = true
    reward.cursedKnown = true
    reward.cursed = true
    reward.identified = false

    this.detachAllDwarfTokens()
    const container = this.containerFor(reward)
    if (container === undefined) {
      reward.location = { kind: 'heap', levelId: map.id, cell: imp!.pos }
      this.w.items.push(reward)
      this.placeHeapItem(reward, imp!.pos)
    } else {
      reward.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: container }
      this.stackIntoInventory(reward, container)
      this.w.items.push(reward)
      this.w.hero.inventory.unshift(reward.id)
    }

    this.emit('item', this.w.hero, imp!, {
      action: 'imp-reward', itemId: reward.id, typeId: reward.typeId, level: reward.level,
      cursed: reward.cursed, tokensSpent: tokenCount, tokenRequired: required,
      questAlternative: quest!.alternative === true, dropped: container === undefined,
    }, imp!.pos, this.w.hero.pos)
    this.emit('log', imp!, this.w.hero, {
      action: 'npc-talk', npcTypeId: imp!.typeId,
      messageKey: IMP_DIALOGUE.cyaKey, text: this.impDialogueText(IMP_DIALOGUE.cya),
      questAlternative: quest!.alternative === true, scoreDelta: 4000, sound: 'imp',
    }, imp!.pos, this.w.hero.pos)
    this.removeImpNpc(imp!)
    this.writeImpQuestState(map, { ...quest!, completed: true, reward: null, score: 4000 })
    this.w.phase = { kind: 'awaiting-command' }
  }

/** `Imp.flee()`: `destroy()` + `sprite.die()`; the mob record survives inactive. */
export function removeImpNpcImpl(this: Engine, imp: Mutable<MobState>): void {
    imp.active = false
    imp.hp = 0
    const floor = this.w.levels.find(level => level.id === imp.levelId)
    if (floor) this.unnoteLandmark('IMP', floor.depth)
    this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== imp.id && !imp.buffIds.includes(id))
    for (const buff of this.w.actors.filter(actor => imp.buffIds.includes(actor.id))) buff.active = false
    this.emit('log', imp, this.w.hero, { action: 'imp-depart', npcTypeId: imp.typeId }, imp.pos, imp.pos)
  }

/**
   * `Monk.rollToDropLoot`/`Golem.rollToDropLoot` -> `Imp.Quest.oldProcess`:
   * after the quest is accepted, the matching enemy drops one DwarfToken.
   * Senior is a Monk subclass upstream, so it counts too.
   */
export function dropImpQuestTokenImpl(this: Engine, mob: Mutable<MobState>, suppressDrops: boolean): void {
    if (suppressDrops) return
    // `Mob.die` only rolls loot for enemies; the level gate in
    // `Mob.rollToDropLoot` runs after this subclass override.
    if (mob.alignment !== 'enemy') return
    if (this.map().depth === 20) return
    const entry = this.findImpQuestAcrossLevels()
    if (!entry) return
    const quest = entry.quest
    if (!quest.spawned || !quest.oldQuest || !quest.given || quest.completed) return
    const matches = quest.alternative
      ? mob.typeId === 'mob:monk' || mob.typeId === 'mob:senior' || mob.typeId === 'mob:dk-monk'
      : mob.typeId === 'mob:golem' || mob.typeId === 'mob:dk-golem'
    if (!matches) return
    this.spawnItem(DWARF_TOKEN_TYPE_ID, mob.pos, 1)
  }

export function talkImpl(this: Engine): boolean {
    const npc = this.w.mobs.find(mob => mob.active && mob.hp > 0
      && (isShopkeeperType(mob.typeId) || mob.typeId === 'mob:rat-king' || mob.typeId === 'mob:sheep'
        || mob.typeId === GHOST_MOB_TYPE_ID || mob.typeId === WANDMAKER_MOB_TYPE_ID || mob.typeId === BLACKSMITH_MOB_TYPE_ID
        || mob.typeId === IMP_MOB_TYPE_ID || mob.typeId === 'mob:vault-token-door' || mob.typeId === 'mob:vault-mirror')
      && mob.levelId === this.w.currentLevelId && this.distance(this.w.hero.pos, mob.pos) <= 1)
    requireRule(!!npc, 'invalid-target', 'Stand next to an NPC to talk')
    if (npc!.typeId === GHOST_MOB_TYPE_ID) return this.talkToGhost(npc as Mutable<MobState>)
    if (npc!.typeId === WANDMAKER_MOB_TYPE_ID) return this.talkToWandmaker(npc as Mutable<MobState>)
    if (npc!.typeId === BLACKSMITH_MOB_TYPE_ID) return this.talkToBlacksmith(npc as Mutable<MobState>)
    if (npc!.typeId === IMP_MOB_TYPE_ID) return this.talkToImp(npc as Mutable<MobState>)
    if (npc!.typeId === 'mob:vault-token-door') return talkToVaultTokenDoorImpl.call(this, npc as Mutable<MobState>)
    if (npc!.typeId === 'mob:vault-mirror') return talkToVaultMirrorImpl.call(this, npc as Mutable<MobState>)
    if (npc!.typeId === 'mob:rat-king') {
      // `RatKing.interact` checks SLEEPING first and returns before any crown
      // branch; a sleeping king only wakes and yells `not_sleeping`.
      if (npc!.ai === 'sleeping') {
        npc!.ai = 'wandering'
        this.emit('log', npc, this.w.hero, { action: 'npc-talk', npcTypeId: npc!.typeId, messageKey: 'actors.mobs.npcs.ratking.not_sleeping', text: ratKingWakeDialogue() }, npc!.pos, this.w.hero.pos)
        return false
      }
      const crown = this.ownedKingsCrown()
      if (crown) {
        // Upstream requires `hero.belongings.armor()` before showing the offer;
        // the crown is only detached by the confirmed `upgradeArmor` call.
        const armor = this.equippedArmor()
        if (!armor) {
          this.emit('log', npc, this.w.hero, { action: 'npc-talk', npcTypeId: npc!.typeId, messageKey: 'actors.mobs.npcs.ratking.crown_clothes' }, npc!.pos, this.w.hero.pos)
          return false
        }
        this.emit('log', npc, this.w.hero, { action: 'npc-talk', npcTypeId: npc!.typeId, messageKey: 'actors.mobs.npcs.ratking.crown_desc', text: ratKingCrownDialogue() }, npc!.pos, this.w.hero.pos)
        const requestId = `crown:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
        this.w.phase = { kind: 'awaiting-selection', request: { kind: 'crown', requestId, itemId: crown.id, options: ['exchange', 'cancel'], cancel: 'allowed' } }
        return true
      }
      if (this.w.hero.armorAbility === 'ratmogrify') {
        this.emit('log', npc, this.w.hero, { action: 'npc-talk', npcTypeId: npc!.typeId, messageKey: 'actors.mobs.npcs.ratking.crown_after' }, npc!.pos, this.w.hero.pos)
      } else {
        this.emit('log', npc, this.w.hero, { action: 'npc-talk', npcTypeId: npc!.typeId, messageKey: 'actors.mobs.npcs.ratking.what_is_it', text: ratKingDialogue() }, npc!.pos, this.w.hero.pos)
      }
    } else if (npc!.typeId === 'mob:sheep') {
      // `Sheep.interact` always calls `Bestiary.setSeen(getClass())`; the
      // one-shot marker keeps the projection from creating duplicate events.
      if (npc!.bestiarySeen !== true) {
        npc!.bestiarySeen = true
        this.emit('buff', npc, this.w.hero, { action: 'bestiary-seen', typeId: npc!.typeId, count: 0 }, npc!.pos, this.w.hero.pos)
      }
      this.emit('log', npc, this.w.hero, { action: 'npc-talk', npcTypeId: npc!.typeId, text: sheepDialogue(this.random.Int(4)) }, npc!.pos, this.w.hero.pos)
      // Sheep.interact: interacting with a sheep costs the hero one turn.
      this.spend(this.w.hero, 1)
      // Sheep.interact: woolly-bomb sheep (lifespan >= 20) are dispelled by
      // `spend(-cooldown())`, so their next `act` destroys them immediately.
      if ((npc!.sheepLifespan ?? 0) >= 20) npc!.time = this.w.scheduler.now
    } else {
      const ascension = this.w.hero.buffIds.some(id => this.w.actors.find(actor => actor.id === id && actor.active)?.typeId === 'buff:ascension-challenge')
      const text = shopkeeperTalkText(this.map().depth, this.w.hero.heroClass, ascension)
      this.emit('log', npc, this.w.hero, {
        action: 'shopkeeper-talk', npcTypeId: npc!.typeId,
        messageKey: 'actors.mobs.npcs.shopkeeper.talk',
        text,
      }, npc!.pos, this.w.hero.pos)
    }
    return false
  }


/** `VaultTokenDoor.interact`: description + confirmation when 10 DwarfTokens are carried. */
export function talkToVaultTokenDoorImpl(this: Engine, npc: Mutable<MobState>): boolean {
  const hero = this.w.hero
  const tokens = this.w.items.filter(item => item.typeId === 'item:dwarf-token'
    && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === hero.id)
  const count = tokens.reduce((total, item) => total + item.quantity, 0)
  const suffix = count === 0 ? 'no_tokens' : count < 10 ? 'too_few_tokens' : 'enough_tokens'
  this.emit('log', npc, hero, {
    action: 'npc-talk', npcTypeId: npc.typeId,
    messageKey: `actors.mobs.npcs.vaulttokendoor.${suffix}`,
  }, npc.pos, hero.pos)
  if (count < 10) return false
  const requestId = `vault-token-door:${npc.id}:${this.saveData.payload.nextEventSequence}`
  this.w.phase = { kind: 'awaiting-selection', request: {
    kind: 'confirmation', requestId,
    messageKey: `vault-token-door|${npc.id}`,
    promptMessageKey: 'actors.mobs.npcs.vaulttokendoor.desc',
    options: ['open', 'not_yet'], cancel: 'allowed',
    messageKeys: ['actors.mobs.npcs.vaulttokendoor.open', 'actors.mobs.npcs.vaulttokendoor.not_yet'],
  } }
  return true
}

/** Resolve the `vault-token-door|` confirmation: 10 tokens pay for a real DOOR. */
export function resolveVaultTokenDoorImpl(this: Engine, command: { readonly type: string; readonly option?: string }, request: { readonly messageKey: string }): void {
  const hero = this.w.hero
  const mobId = Number(request.messageKey.split('|')[1])
  const door = this.w.mobs.find(mob => mob.id === mobId && mob.active && mob.typeId === 'mob:vault-token-door')
  requireRule(!!door && door.levelId === this.w.currentLevelId && this.distance(hero.pos, door.pos) <= 1, 'invalid-target', 'The vault door is no longer in reach')
  if (command.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
  requireRule(command.type === 'confirm' && command.option === 'open', 'invalid-target', 'Choose a listed vault door option')
  const tokens = this.w.items.filter(item => item.typeId === 'item:dwarf-token'
    && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === hero.id)
  const count = tokens.reduce((total, item) => total + item.quantity, 0)
  requireRule(count >= 10, 'invalid-target', 'Ten DwarfTokens are required')
  const removed = new Set(tokens.map(item => item.id))
  this.w.items = this.w.items.filter(item => !removed.has(item.id))
  hero.inventory = hero.inventory.filter(id => !removed.has(id))
  this.setTerrain(door!.pos, Terrain.DOOR)
  door!.active = false
  this.map().mobIds = this.map().mobIds.filter(id => id !== door!.id)
  this.w.scheduler.actorOrder = this.w.scheduler.actorOrder.filter(id => id !== door!.id)
  this.w.phase = { kind: 'awaiting-command' }
  this.emit('log', door!, hero, { action: 'vault-token-door-unlocked', messageKey: 'actors.mobs.npcs.vaulttokendoor.unlocked' }, door!.pos, hero.pos)
  this.emit('terrain', door!, null, { action: 'vault-token-door-open', cell: door!.pos }, door!.pos, door!.pos)
  this.refreshVision()
}

/** `VaultMirror.interact`: class-scene dialogue + take confirmation. */
export function talkToVaultMirrorImpl(this: Engine, npc: Mutable<MobState>): boolean {
  const hero = this.w.hero
  if (!npc.vaultMirrorReward) {
    this.emit('log', npc, hero, { action: 'npc-talk', npcTypeId: npc.typeId, messageKey: 'actors.mobs.npcs.vaultmirror.scene_nothing' }, npc.pos, hero.pos)
    return false
  }
  this.emit('log', npc, hero, { action: 'npc-talk', npcTypeId: npc.typeId, messageKey: 'actors.mobs.npcs.vaultmirror.approach' }, npc.pos, hero.pos)
  this.emit('log', npc, hero, { action: 'npc-talk', npcTypeId: npc.typeId, messageKey: `actors.mobs.npcs.vaultmirror.scene_${hero.heroClass}` }, npc.pos, hero.pos)
  this.emit('log', npc, hero, { action: 'npc-talk', npcTypeId: npc.typeId, messageKey: 'actors.mobs.npcs.vaultmirror.scene_final' }, npc.pos, hero.pos)
  const requestId = `vault-mirror:${npc.id}:${this.saveData.payload.nextEventSequence}`
  this.w.phase = { kind: 'awaiting-selection', request: {
    kind: 'confirmation', requestId,
    messageKey: `vault-mirror|${npc.id}`,
    promptMessageKey: 'actors.mobs.npcs.vaultmirror.scene_final',
    options: ['take'], cancel: 'allowed',
    messageKeys: ['actors.mobs.npcs.vaultmirror.take'],
  } }
  return true
}

/** Materialize `VaultMirror.reward` and mark the mirror taken. */
export function resolveVaultMirrorImpl(this: Engine, command: { readonly type: string; readonly option?: string }, request: { readonly messageKey: string }): void {
  const hero = this.w.hero
  const mobId = Number(request.messageKey.split('|')[1])
  const mirror = this.w.mobs.find(mob => mob.id === mobId && mob.active && mob.typeId === 'mob:vault-mirror')
  requireRule(!!mirror && mirror.levelId === this.w.currentLevelId && this.distance(hero.pos, mirror.pos) <= 1, 'invalid-target', 'The vault mirror is no longer in reach')
  if (command.type === 'cancel') { this.w.phase = { kind: 'awaiting-command' }; return }
  requireRule(command.type === 'confirm' && command.option === 'take', 'invalid-target', 'Choose a listed vault mirror option')
  const reward = mirror!.vaultMirrorReward
  requireRule(!!reward, 'invalid-target', 'The vault mirror reward was already taken')
  const before = new Set(this.w.items.map(item => item.id))
  try {
    this.giveItem(reward!.typeId, 1, reward!.level, reward!.charges)
  } catch {
    this.spawnItem(reward!.typeId, hero.pos, 1)
  }
  const created = this.w.items.filter(item => !before.has(item.id) && item.typeId === reward!.typeId).at(-1)
  if (created) {
    if (reward!.enchantment) {
      const component = created.components.find(entry => entry.typeId === 'content:weapon')
      if (component) (component.data as Mutable<JsonObject>).enchantment = reward!.enchantment
    }
    if (reward!.glyph) {
      const component = created.components.find(entry => entry.typeId === 'content:seal')
      if (component) (component.data as Mutable<JsonObject>).glyph = reward!.glyph
    }
  }
  mirror!.vaultMirrorReward = undefined
  ;(hero as Mutable<HeroState>).vaultMirrorUsed = true
  const city = this.w.levels.find(level => level.branch === 0 && level.depth === this.map().depth)
  if (city) {
    const quest = this.readImpQuestState(city)
    if (quest) this.writeImpQuestState(city, { ...quest, mirrorUsed: true })
  }
  this.w.phase = { kind: 'awaiting-command' }
  this.emit('log', mirror!, hero, { action: 'vault-mirror-take', messageKey: 'actors.mobs.npcs.vaultmirror.scene_take' }, mirror!.pos, hero.pos)
  this.emit('item', mirror!, hero, { action: 'vault-mirror-reward', typeId: reward!.typeId }, mirror!.pos, hero.pos)
}


/** `Imp.interact` v4 branch: intro, in-progress, completed score text. */
function talkToVaultImp(this: Engine, imp: Mutable<MobState>, quest: ImpQuestSave): boolean {
  if (!quest.given) {
    const next: ImpQuestSave = { ...quest, given: true, completed: false }
    this.writeImpQuestState(this.map(), next)
    this.emit('log', imp, this.w.hero, {
      action: 'npc-talk', npcTypeId: imp.typeId,
      messageKey: 'actors.mobs.npcs.imp.quest_intro_1',
      textKeys: ['actors.mobs.npcs.imp.quest_intro_1'], sound: 'imp',
      window: 'wnd-quest', questIntro: true,
    }, imp.pos, this.w.hero.pos)
    this.emit('log', imp, this.w.hero, {
      action: 'npc-talk', npcTypeId: imp.typeId,
      messageKey: 'actors.mobs.npcs.imp.quest_intro_2',
      textKeys: ['actors.mobs.npcs.imp.quest_intro_2'], sound: 'imp',
      window: 'wnd-quest', questIntro: true,
    }, imp.pos, this.w.hero.pos)
    this.emitImpStaticGaps(imp)
    return false
  }
  if (!quest.completed) {
    this.emit('log', imp, this.w.hero, {
      action: 'npc-talk', npcTypeId: imp.typeId,
      messageKey: 'actors.mobs.npcs.imp.quest_in_progress',
      textKeys: ['actors.mobs.npcs.imp.quest_in_progress'], sound: 'imp',
      window: 'wnd-quest',
    }, imp.pos, this.w.hero.pos)
    return false
  }
  const score = quest.score
  const key = score <= 2000 ? 'quest_completed_bad' : score < 4000 ? 'quest_completed_good' : 'quest_completed_great'
  this.emit('log', imp, this.w.hero, {
    action: 'npc-talk', npcTypeId: imp.typeId,
    messageKey: `actors.mobs.npcs.imp.${key}`,
    textKeys: [`actors.mobs.npcs.imp.${key}`], sound: 'imp',
    window: 'wnd-quest', questScore: score,
  }, imp.pos, this.w.hero.pos)
  return false
}
