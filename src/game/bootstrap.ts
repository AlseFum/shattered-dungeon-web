import type { CharState, ContentId, HazardState, HeapState, ItemState, MapState, MobState, Mutable, WorldState, NewGameOptions, ComponentState } from './contracts'
import { ringForceDamageRange, ringForceTier } from './ring-force'
import { brawlersStanceDamageBonus, brawlersStanceFightsUnarmed, brawlersStanceGetsWeaponAugment, brawlersStanceState } from './brawlers-stance'
import { monkUnarmedAbilityActive } from './monk-unarmed-ability'
import { HERO_INFINITE_EVASION, heroDefenseSkill } from './hero-defense'
import { hasMagicImmunity } from './magic-immunity'
import { flowSpeedMultiplier } from './glyph-effects'
import { championMobsFromWorld, createGame as createEngineGame, createTestScenarioGame as createEngineTestScenario, restoreGame as restoreEngineGame, replayGame as replayEngineGame, installEngineDependencies, momentumStateFromWorld, type EngineDependencies, type GeneratedFloor, type TestScenarioOptions } from './engine'
import { generateLevel as generateSewer, initializeRunRooms, validateSewerGenerationComponent, validateWandmakerQuestComponent, validateBlacksmithQuestComponent, validateImpQuestComponent, type RunRoomState } from './generation'
import { ballistica, BallisticaFlags, computeFov, findStep } from './grid'
import { Terrain, terrainFlags, TerrainFlag } from './terrain'
import { GameRandom } from './random'
import { seedForDepth } from './generation'
import { PORTED_SPECIAL_ROOM_KINDS } from './rooms/special'
import { PORTED_SECRET_ROOM_KINDS } from './rooms/secret'
import { assembleVaultFloor } from './vault-generation'
import { validateVaultFinalComponent } from './vault-final'
import { validateVaultStorageComponent } from './vault-storage'
import { validateVaultEnvComponent } from './vault-boss-env'
import { validateImpShopStockComponent } from './engine-shop'
import { prepareMiningFloor } from './mining-preparation'
import { chooseShopBag, shopBagLimitedDropKey, shopOnLevel, SHOP_BAG_IDS } from './shop'
import type { MiningBonesItem } from './mining-items'
import { assembleCrystalMiningFloor } from './mining-floor'
import { assembleGnollMiningFloor } from './mining-gnoll-floor'
import { crystalGuardianSpeed } from './crystal-guardian'
import { ghostQuestOpenSpace } from './quest-ghost'
import { generateCrackedSpyglassLoot, generateFloorLoot, emptyLootQuota, isOrdinaryLootDepth, validateLootQuota, type LootItemSpawn, type LootRunQuota } from './loot-generation'
import { ItemGenerator, ITEM_GENERATOR_SCHEMA, ITEM_GENERATOR_VERSION, type ItemGeneratorState } from './item-generator'
import { createItemGeneratorFactoryRegistry } from './item-generator-factories'
import { createEquipmentGeneratorFactoryRegistry } from './item-generator-equipment'
import type { GeneratedItemSpawn } from './rooms/room'
import { GHOST_QUEST_COMPONENT } from './engine-constants'
import { ITEM_IDS } from './content-ids'
import { roseDropsPetals, roseQuestRecordCompleted, type RoseQuestRecord } from './artifact-spellbook-rose'
import { RuleError, validateLastLevelMap } from './validation'
import { decodePlants, PLANTS_SAVE_VERSION } from './plants'
import { LAST_LEVEL_TYPE_ID } from './last-level'
import { integrateSupplementalContent } from './supplemental-content'
import { effectiveStrength, pointsInTalent } from './talents'
import { resetMissileAfterUpgrade } from './upgraded-sets'
import { wandLevel, wandMaxCharges } from './wand-level'
import { momentumEvasionBonus, momentumSpeedMultiplier, readRogueTalentsFromRecord } from './rogue-subclass'
import { ascensionHeroMoveDelayFromWorld, ascensionMobSpeedModifierFromWorld, ascensionMobStatModifierFromWorld, readAscensionState } from './engine-ascension'
import { trinketCarriedLevel, TRINKET_IDS, type TrinketId } from './trinkets'
import { PRISMATIC_IMAGE_TYPE_ID, prismaticImageAccuracy, prismaticImageDamageRange, prismaticImageEvasion } from './prismatic-image'
import { isElementalMobType } from './elemental'
import { CONTENT_CREATION_BLOCKERS, CONTENT_DEFINITIONS, CONTENT_IDS, MOB_DEFINITIONS_BY_ID, ITEM_DEFINITIONS_BY_ID, type MobDefinition, createHero, createMob, createItem, validateContentComponent, itemEquipmentSlot, weaponDamage, weaponEffectiveLevel, armorDrRange, armorStrengthRequirement, armorAugmentEvasion, armorTier, armorEffectiveLevel, weaponStrengthRequirement, type ItemDefinition } from './content'
import { itemBuffedLevel } from './degrade'
import { CHALLENGE_BITS, challengeMaskFromSystems, isChallengeStateComponent, isChallenged } from './challenges'
import { validateRunBadgeComponent } from './badge-triggers'
import { validateMiningVisuals } from './mining-map'
import { applySpawnedItemAffix } from './spawned-item-affix'
import { isStatueMob, statueArmorDrRange, statueArmorEvasion } from './armored-statue'
import { emptyJournalState, journalStateFromSystems, markLoreDocumentDropped, writeJournalStateToSystems } from './journal-state'
import { tormentedSpiritCombat } from './tormented-spirit'
import { equippedRingBuffedBonus, ringAccuracyMultiplier, ringEvasionMultiplier } from './ring-bonus'

/** Content provider owns real hero/item/mob factories and combat/equipment rules. */
export type BootstrapContent = Pick<EngineDependencies, 'definitions' | 'contentIds' | 'validateComponent' | 'createHero' | 'createMob' | 'createItem' | 'combatProfile' | 'equipmentSlot' | 'actionDelay' | 'creationBlockers' | 'upgradeItem' | 'isUpgradable' | 'warriorArmor' | 'experimental'>


/** `Trinket.trinketLevel`: passive carried lookup; -1 when absent or no world. */
function trinketLevelIn(world: WorldState | undefined, id: TrinketId): number {
  return world ? trinketCarriedLevel(world.items, world.hero.id, id) : -1
}

export function installBootstrapContent(content: BootstrapContent): EngineDependencies {
  // Ordinary-floor special/secret rooms are an experimental playtest layer: the
  // strict real-content path keeps upstream's "special/secret rooms omitted"
  // blocker instead of silently generating them.
  const specialRooms = content.experimental !== undefined
  const generateLevel: EngineDependencies['generateLevel'] = (depth, seed, _random, nextActorId, nextItemSequence, world, challengesMask, bones, initialJournal): GeneratedFloor => {
    // `Dungeon.challenges`: createGame passes the new-run mask for floor 1;
    // later floors read the persisted systems codec from the world.
    const mask = challengesMask ?? (world ? challengeMaskFromSystems(world.systems) ?? 0 : 0)
    // `journal/Document` page state (per-save port deviation): floor 1 has no
    // world yet, so `createGame` passes the profile-seeded state explicitly.
    const journal = initialJournal ?? (world ? journalStateFromSystems(world.systems) : null)
    // Upstream trinkets read `Dungeon.hero.belongings.getItem(...)` on every
    // generation call. The first floor has no world yet, so every lookup is -1.
    const trinketLevel = (id: TrinketId): number => trinketLevelIn(world, id)
    const previousRunRooms = world?.levels
      .flatMap(level => level.components)
      .filter(component => component.typeId === RUN_ROOMS_COMPONENT)
      .at(-1)
    const runRooms = previousRunRooms ? runRoomsFromComponent(previousRunRooms, seed) : initializeRunRooms(seed)
    // `Ghost.Quest.spawn` runs at most once per run (`if (!spawned ...)`).
    // Every ghost mob record is kept for the run, including the dead one after
    // the reward, so an existing mob of that id means the quest already spawned.
    const ghostQuestSpawned = (world?.mobs ?? []).some(mob => mob.typeId === 'mob:sad-ghost')
    // `Wandmaker.Quest` also spawns at most once per run across depths 7-9.
    // Detect the generated quest component (it survives completion and is not
    // confused by a developer-spawned NPC).
    const wandmakerQuestSpawned = (world?.levels ?? []).some(level =>
      level.components.some(component => component.typeId === 'quest:wandmaker'))
    // `Blacksmith.Quest` also spawns at most once per run across Caves 12-14.
    const blacksmithQuestSpawned = (world?.levels ?? []).some(level =>
      level.components.some(component => component.typeId === 'quest:blacksmith'))
    // `Imp.Quest` also spawns at most once per run across City 17-19. The old
    // quest component survives completion, so a developer-spawned Imp cannot
    // trick a later City floor into rerolling the quest.
    const impQuestSpawned = (world?.levels ?? []).some(level =>
      level.components.some(component => component.typeId === 'quest:imp'))
    // MossyClump/TrapMechanism feeling queues persist on the carried item.
    const trinketFeelingState = (typeId: string): { level: number; queue: import('./trinkets').LevelFeelingQueue } | null => {
      const item = world?.items.find(entry => entry.typeId === typeId && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped') && entry.location.ownerId === world.hero.id)
      if (!item) return null
      const component = item.components.find(entry => entry.typeId === 'content:trinket-feelings')
      if (!component) return null
      const feels = Array.isArray(component.data.feels) ? component.data.feels as boolean[] : []
      const shuffles = Number(component.data.shuffles ?? 0)
      return { level: item.level, queue: { feels, shuffles } }
    }
    const mossyClump = trinketFeelingState(TRINKET_IDS.mossyClump)
    const trapMechanismFeeling = trinketFeelingState(TRINKET_IDS.trapMechanism)
    const numericSeed = /^[+-]?\d+$/.test(seed.trim()) ? BigInt(seed.trim()) : undefined
    // `ShopRoom.ChooseBag(Dungeon.hero.belongings)` runs during ShopRoom.paint.
    let shopBag: ContentId | null = null
    let shopSandBags = 0
    if (world && (shopOnLevel(depth) || depth === 20)) {
      const heroItems = world.hero.inventory
        .map(id => world.items.find(item => item.id === id))
        .filter((item): item is ItemState => !!item)
      const limited = world.systems.find(component => component.typeId === 'engine:limited-drops') as Mutable<ComponentState> | undefined
      const dropped = SHOP_BAG_IDS.filter(id => Number(limited?.data[shopBagLimitedDropKey(id)] ?? 0) > 0)
      shopBag = chooseShopBag({ items: heroItems, definitions: CONTENT_DEFINITIONS, droppedBagIds: dropped })
      if (shopBag) {
        const component = limited ?? { typeId: 'engine:limited-drops', version: 1, data: { skeletons: 0, guards: 0, slimes: 0, swarms: 0, bats: 0, necromancers: 0 } } as Mutable<ComponentState>
        ;(component.data as Record<string, unknown>)[shopBagLimitedDropKey(shopBag)] = 1
        if (!limited) (world as Mutable<WorldState>).systems = [...world.systems, component] as any
      }
      const hourglass = world.items.find(item => item.typeId === 'item:timekeepers-hourglass'
        && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === world.hero.id)
      const hourglassData = hourglass?.components.find(component => component.typeId === 'content:artifact')?.data
      if (hourglass && hourglassData && hourglass.identified && !hourglass.cursed) {
        const sandBags = Number(hourglassData.sandBags ?? 0)
        const fraction = depth === 6 ? 0.2 : depth === 11 ? 0.25 : depth === 16 ? 0.5 : 0.8
        shopSandBags = Math.ceil((5 - sandBags) * fraction)
        ;(hourglassData as Mutable<Record<string, unknown>>).sandBags = sandBags + shopSandBags
      }
    }
    // `RegularLevel.createItems` DriedRose petal block: the gate reads the
    // carried rose (`Hero.belongings.getItem`) and `Ghost.Quest.completed()` at
    // generation time. The pure gate lives in artifact-spellbook-rose.ts.
    const carriedRose = world?.items.find(item => item.typeId === ITEM_IDS.driedRose
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === world.hero.id)
    const carriedRoseData = carriedRose?.components.find(component => component.typeId === 'content:artifact')
    const roseQuestDone = (world?.mobs ?? []).some(mob => roseQuestRecordCompleted(
      mob.components.find(component => component.typeId === GHOST_QUEST_COMPONENT)?.data.quest as RoseQuestRecord | null | undefined))
    const rosePetals = carriedRose && carriedRoseData && roseDropsPetals({
      hasRose: true,
      identified: carriedRose.identified,
      cursed: carriedRose.cursed === true,
      questCompleted: roseQuestDone,
    }) ? Math.max(0, Math.trunc(Number(carriedRoseData.data.droppedPetals ?? 0))) : undefined
    const generated = generateSewer(depth, seed, {
      challengesMask: mask,
      ratSkullLevel: trinketLevel(TRINKET_IDS.ratSkull),
      trapMechanismLevel: trinketLevel(TRINKET_IDS.trapMechanism),
      mimicToothLevel: trinketLevel(TRINKET_IDS.mimicTooth),
      mobsToChampion: championMobsFromWorld(world),
      // `Level.create` feeling roll on ordinary floors (depth > 1, non-boss).
      rollFeeling: depth > 1,
      ...(mossyClump ? { mossyClumpLevel: mossyClump.level, mossyClumpQueue: mossyClump.queue } : {}),
      ...(trapMechanismFeeling ? { trapMechanismFeelingLevel: trapMechanismFeeling.level, trapMechanismQueue: trapMechanismFeeling.queue } : {}),
      ...(numericSeed === undefined ? {} : { feelingSeed: BigInt.asIntN(64, numericSeed) }),
      ...(specialRooms ? { specialRooms: true, runRooms } : {}),
      ...(journal ? { journal } : {}),
      ...(ghostQuestSpawned ? { ghostQuestSpawned: true } : {}),
      ...(wandmakerQuestSpawned ? { wandmakerQuestSpawned: true } : {}),
      ...(blacksmithQuestSpawned ? { blacksmithQuestSpawned: true } : {}),
      ...(impQuestSpawned ? { impQuestSpawned: true } : {}),
      ...(shopBag ? { shopBag } : {}),
      ...(shopSandBags > 0 ? { shopSandBags } : {}),
      ...(rosePetals === undefined ? {} : { rosePetals }),
    })
    // `Dungeon.LimitedDrops.LORE_*`: RegularLevel.createItems reports the lore
    // drop; persist its one-per-region bookkeeping in the per-save journal
    // component so a later floor of the same region cannot drop it again.
    if (world && generated.loreDropped && generated.loreDropped.length > 0) {
      let journalState = journal ?? emptyJournalState()
      for (const drop of generated.loreDropped) journalState = markLoreDocumentDropped(journalState, drop.document)
      writeJournalStateToSystems(world.systems, journalState)
    }
    const writeFeelingQueue = (typeId: string, queue: import('./trinkets').LevelFeelingQueue | undefined): void => {
      if (!queue || !world) return
      const item = world.items.find(entry => entry.typeId === typeId && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped') && entry.location.ownerId === world.hero.id)
      const component = item?.components.find(entry => entry.typeId === 'content:trinket-feelings')
      if (!component) return
      ;(component as { data: Record<string, unknown> }).data.feels = [...queue.feels]
      ;(component as { data: Record<string, unknown> }).data.shuffles = queue.shuffles
    }
    writeFeelingQueue(TRINKET_IDS.mossyClump, generated.feelingQueues?.mossyClump)
    writeFeelingQueue(TRINKET_IDS.trapMechanism, generated.feelingQueues?.trapMechanism)

    const map = structuredClone(generated.map) as MapState & { mobIds: number[]; heaps: HeapState[] }
    if (generated.hazards.length > 0) {
      ;(map as MapState & { hazards?: HazardState[] }).hazards = generated.hazards.map(hazard => ({
        id: nextActorId++, kind: hazard.kind, levelId: map.id,
        cells: [...hazard.cells], intensity: [...hazard.intensity],
        turns: hazard.turns, lastTick: 0,
        ...(hazard.vaultFlameCooldowns ? { vaultFlameCooldowns: [...hazard.vaultFlameCooldowns] } : {}),
        ...(hazard.vaultFlameAfter ? { vaultFlameAfter: [...hazard.vaultFlameAfter] } : {}),
        ...(hazard.vaultFlameTriggers ? { vaultFlameTriggers: [...hazard.vaultFlameTriggers] } : {}),
        ...(hazard.sacrificialFire ? { sacrificialFire: structuredClone(hazard.sacrificialFire) } : {}),
      }))
    }
    if (generated.traps.length > 0) {
      ;(map.components as ComponentState[]).push({ typeId: 'engine:traps', version: 1, data: { traps: generated.traps.map(trap => ({ typeId: trap.typeId, cell: trap.cell, visible: trap.visible, active: trap.active, ...(trap.disarmedByActivation === false ? { disarmedByActivation: false } : {}) })) } })
    }
    const mobs: MobState[] = []
    const items: ItemState[] = []
    for (const spawn of generated.mobSpawns) {
      // Strict realContent intentionally omits the remaining supplemental rare
      // variants. Do not fail a floor just because the MobSpawner rolled one.
      const fallback: Readonly<Record<string, string>> = {
        'mob:bandit': 'mob:skeleton', 'mob:spectral-necromancer': 'mob:necromancer', 'mob:wraith': 'mob:skeleton',
      }
      let typeId = spawn.typeId as ContentId
      let definition = content.definitions.get(typeId)
      if (!definition || definition.status === 'unimplemented') {
        typeId = (fallback[typeId] ?? typeId) as ContentId
        definition = content.definitions.get(typeId)
      }
      if (!definition || definition.status === 'unimplemented') throw new RuleError('unimplemented', `Generated mob ${spawn.typeId} is not playable`)
      const mob = content.createMob(typeId, nextActorId++, map, spawn.cell) as Mutable<MobState>
      // VaultLevel room paint constructor overrides (stealth patrol, scan setup).
      if (spawn.ai) mob.ai = spawn.ai
      if (spawn.maxLevel !== undefined) mob.maxLevel = spawn.maxLevel
      if (spawn.stealthWanderPositions) {
        mob.stealthWanderPositions = [...spawn.stealthWanderPositions]
        mob.stealthWanderIdx = spawn.stealthWanderIdx ?? 0
      }
      if (spawn.vaultMirrorReward) mob.vaultMirrorReward = JSON.parse(JSON.stringify(spawn.vaultMirrorReward))
      if (spawn.statueWeapon) mob.statueWeapon = JSON.parse(JSON.stringify(spawn.statueWeapon))
      if (spawn.statueArmor) mob.statueArmor = JSON.parse(JSON.stringify(spawn.statueArmor))
      if (spawn.mimicItem) mob.mimicItem = JSON.parse(JSON.stringify(spawn.mimicItem))
      if (spawn.lootCategory) mob.lootCategory = spawn.lootCategory
      if (spawn.beePotPos !== undefined) {
        // `Bee.spawn(level)` + `SecretHoneypotRoom`'s HP=HT/setPotInfo calls.
        // Defense is derived from `beeLevel` by engine-combat, as in
        // `spawnBeeImpl`; the bee starts with its normal wandering AI.
        mob.ht = (2 + depth) * 4
        mob.hp = mob.ht
        mob.beeLevel = depth
        mob.beePotPos = spawn.beePotPos
        mob.beePotHolder = spawn.beePotHolder ?? -1
      }
      if (spawn.vaultLaser) {
        mob.vaultLaserDirs = [...spawn.vaultLaser.dirs]
        mob.vaultLaserDirIdx = 0
        mob.vaultLaserCooldown = spawn.vaultLaser.curCooldown
        mob.vaultLaserAfterShotCooldown = spawn.vaultLaser.afterShotCooldown
        mob.vaultLaserShotsAfterCooldown = spawn.vaultLaser.shotsAfterCooldown ?? 1
        mob.vaultLaserShotsFired = 0
        mob.vaultLaserWarning = spawn.vaultLaser.giveWarning ?? true
      }
      if (spawn.vaultSentry) {
        mob.vaultSentryScanDirs = spawn.vaultSentry.scanDirs.map(dir => [...dir])
        mob.vaultSentryScanDirIdx = 0
        mob.vaultSentryScanLength = spawn.vaultSentry.scanLength
        mob.vaultSentryScanWidth = spawn.vaultSentry.scanWidth
        mob.vaultSentryAfterScanCooldown = spawn.vaultSentry.afterScanCooldown
        mob.vaultSentryCooldown = spawn.vaultSentry.curCooldown
        mob.vaultSentryScansAfterCooldown = spawn.vaultSentry.scansAfterCooldown ?? 1
        mob.vaultSentryScansMade = 0
        mob.vaultSentryRecentZaps = []
        mob.vaultSentryWarning = spawn.vaultSentry.giveWarning ?? false
      }
      if (spawn.champion) {
        mob.championType = spawn.champion.type
        mob.championMultiplier = spawn.champion.multiplier
        mob.championActs = 0
        // `ChampionEnemy.rollForChampion`: a non-PASSIVE mob wakes into WANDERING.
        if (mob.ai !== 'passive') mob.ai = 'wandering'
      }
      mobs.push(mob); map.mobIds.push(mob.id)
    }
    // `Mimic.spawnAt` sets `stealthy` for every variant while MimicTooth is held.
    const mimicToothLevel = trinketLevel(TRINKET_IDS.mimicTooth)
    if (mimicToothLevel >= 0) {
      for (const mob of mobs) {
        if (mob.typeId === 'mob:mimic' || mob.typeId === 'mob:golden-mimic' || mob.typeId === 'mob:ebony-mimic' || mob.typeId === 'mob:crystal-mimic') {
          (mob as Mutable<MobState>).mimicStealthy = true
        }
      }
    }
    const spawns: (GeneratedItemSpawn | LootItemSpawn)[] = [...generated.itemSpawns]
    if (content.experimental && isOrdinaryLootDepth(depth)) {
      const previous = world?.levels.flatMap(l => l.components).filter(c => c.typeId === 'playtest:loot').at(-1)
      const quota = (previous?.data.quota ?? emptyLootQuota()) as unknown as LootRunQuota
      // Upstream `Level.create()` pushes `Dungeon.seedCurDepth()` and runs the
      // whole floor's item generation inside it. The web engine already has a
      // deterministic post-generation floor stream, so the Generator decks and
      // the planner share that one object; anything else would interleave two
      // different streams.
      const lootRng = GameRandom.fromState(generated.randomState, { seedSource: () => seed })
      const factoryDependencies = {
        createItem: content.createItem,
        nextItemId: () => `item:${nextItemSequence++}`,
        location: { kind: 'heap' as const, levelId: map.id, cell: 0 },
        // ParchmentScrap is read once per equipment factory call, so a trinket
        // acquired on this run changes later floors without rebuilding decks.
        parchmentScrapLevel: () => trinketLevel(TRINKET_IDS.parchmentScrap),
      }
      const classFactories = {
        ...createEquipmentGeneratorFactoryRegistry(factoryDependencies).classFactories,
        ...createItemGeneratorFactoryRegistry(factoryDependencies).classFactories,
      }
      const generator = new ItemGenerator<ItemState>({ rng: lootRng, depth, classFactories })
      // ExoticCrystals.trinketLevel is read by every POTION/SCROLL conversion.
      generator.setExoticCrystalsLevel(trinketLevel(TRINKET_IDS.exoticCrystals))
      const previousGenerator = previous?.data.itemGenerator as ItemGeneratorState | undefined
      if (previousGenerator !== undefined) generator.restoreState(previousGenerator)
      const loot = generateFloorLoot({ depth, map, rooms: generated.rooms, runQuota: quota, rng: lootRng, generator, feeling: generated.feeling, mobCells: generated.mobSpawns.map(m => m.cell), traps: generated.traps, existingItemCells: generated.itemSpawns.map(spawn => spawn.cell), noScrollsChallenge: isChallenged(mask, CHALLENGE_BITS.NO_SCROLLS), mimicToothLevel: trinketLevel(TRINKET_IDS.mimicTooth) })
      spawns.push(...loot.itemSpawns)
      for (const patch of loot.terrainPatches) (map.terrain as number[])[patch.cell] = patch.to
      // `RegularLevel.createItems` extra-loot block (CrackedSpyglass).
      const spyglass = generateCrackedSpyglassLoot({
        map,
        rooms: generated.rooms,
        rng: lootRng,
        generator,
        level: trinketLevel(TRINKET_IDS.crackedSpyglass),
        mobCells: generated.mobSpawns.map(mob => mob.cell),
        existingItemCells: [...generated.itemSpawns.map(spawn => spawn.cell), ...loot.itemSpawns.map(spawn => spawn.cell)],
        traps: generated.traps,
      })
      spawns.push(...spyglass.itemSpawns)
      for (const patch of spyglass.terrainPatches) (map.terrain as number[])[patch.cell] = patch.to
      ;(map.components as ComponentState[]).push({ typeId: 'playtest:loot', version: 1, data: JSON.parse(JSON.stringify({ quota: loot.quota.after, unsupported: [...loot.unsupported, ...spyglass.unsupported], fidelity: loot.fidelity, itemGenerator: generator.exportState(), containers: [...loot.itemSpawns, ...spyglass.itemSpawns].filter(i => i.heapType !== 'heap').map(i => ({ cell: i.cell, upstreamType: i.heapType, playtestType: i.heapType })) })) })

      // `Mimic.spawnAt(cell, item, ...)`: the mimic carries the item plus its
      // generated prize; the engine drops the carried inventory on death.
      for (const mimicSpawn of loot.mobSpawns) {
        const mimic = content.createMob(mimicSpawn.typeId, nextActorId++, map, mimicSpawn.cell) as Mutable<MobState>
        mobs.push(mimic)
        map.mobIds.push(mimic.id)
        for (const carried of mimicSpawn.items) {
          ;(carried as Mutable<ItemState>).location = { kind: 'inventory', ownerId: mimic.id, containerId: null }
          items.push(carried)
        }
        if (mimicSpawn.stealthy) (mimic as Mutable<MobState>).mimicStealthy = true
      }
    }
    if (generated.runRooms) {
      ;(map.components as ComponentState[]).push({
        typeId: RUN_ROOMS_COMPONENT,
        version: 1,
        data: JSON.parse(JSON.stringify({
          specialQueue: generated.runRooms.specialQueue,
          secretRegionSecrets: generated.runRooms.secretRegionSecrets,
          secretQueue: generated.runRooms.secretQueue,
        })),
      })
    }
    for (const spawn of spawns) {
      // Upstream-generator loot already ran the real item factory (id, setID,
      // rolled level/cursed/charges/affix), so only the destination cell is
      // known at this point. Generation/legacy spawns still use createItem.
      const materialized = 'item' in spawn ? spawn.item : undefined
      if (materialized === undefined) {
        const definition = content.definitions.get(spawn.typeId)
        if (!definition || definition.status === 'unimplemented') throw new RuleError('unimplemented', `Generated item ${spawn.typeId} is not playable`)
      }
      const item = materialized === undefined
        ? content.createItem(spawn.typeId, `item:${nextItemSequence++}`, { kind: 'heap', levelId: map.id, cell: spawn.cell }, spawn.quantity, {
            ...(spawn.depth !== undefined ? { depth: spawn.depth } : {}),
            ...(spawn.level !== undefined ? { level: spawn.level } : {}),
            ...(spawn.cursed !== undefined ? { cursed: spawn.cursed } : {}),
            ...(spawn.identified !== undefined ? { identified: spawn.identified } : {}),
            ...(spawn.levelKnown !== undefined ? { levelKnown: spawn.levelKnown } : {}),
            ...(spawn.cursedKnown !== undefined ? { cursedKnown: spawn.cursedKnown } : {}),
            ...(spawn.charges !== undefined ? { charges: spawn.charges } : {}),
            ...('journalPage' in spawn && spawn.journalPage !== undefined ? { journalPage: spawn.journalPage } : {}),
          })
        : { ...materialized, location: { kind: 'heap' as const, levelId: map.id, cell: spawn.cell } }
      if (materialized === undefined) applySpawnedItemAffix(item, spawn)
      items.push(item)
      let heap = map.heaps.find(h => h.cell === spawn.cell)
      if (!heap) { heap = { cell: spawn.cell, type: spawn.heapType ?? 'heap', seen: false, itemIds: [], components: [] }; map.heaps.push(heap) }
      if ((spawn as any).haunted === true) { (heap as any).haunted = (item as any).cursed === true }
      (heap.itemIds as string[]).push(item.id)
    }
    // The petal block's `rose.droppedPetals++` runs on the live item upstream;
    // the port advances the carried rose by the petals this floor placed.
    if (rosePetals !== undefined && carriedRoseData) {
      const placedPetals = generated.itemSpawns.filter(spawn => spawn.typeId === ITEM_IDS.driedRosePetal).length
      if (placedPetals > 0) (carriedRoseData.data as Record<string, unknown>).droppedPetals = rosePetals + placedPetals
    }
    // `RegularLevel.createItems` bones block: a Long-seeded sub-stream chooses the
    // drop cell, then every remains item lands on one REMAINS heap (haunted when
    // one of them is cursed). Main-floor room/deck generation itself is still the
    // documented partial slice, so this is not upstream's shared floor item stream.
    if (bones !== undefined && bones !== null && bones.length > 0) {
      const stream = _random.Long()
      _random.pushGenerator(stream)
      let dropCell = -1
      try {
        const candidates: number[] = []
        for (const room of generated.rooms ?? []) {
          if (room.entrance === true) continue
          for (let y = room.top + 1; y < room.bottom; y++) for (let x = room.left + 1; x < room.right; x++) {
            const cell = x + y * map.width
            if (!map.passable[cell] || map.solid[cell]) continue
            if (map.heaps.some(heap => heap.cell === cell)) continue
            if (map.transitions.some(transition => transition.cells.includes(cell))) continue
            if (mobs.some(mob => mob.pos === cell)) continue
            candidates.push(cell)
          }
        }
        if (candidates.length > 0) dropCell = candidates[_random.Int(candidates.length)]!
      } finally { _random.popGenerator() }
      if (dropCell >= 0) {
        const remains: ItemState[] = bones.map(descriptor => {
          const definition = content.definitions.get(descriptor.typeId)
          if (!definition || definition.status === 'unimplemented') throw new RuleError('unimplemented', `Bones item ${descriptor.typeId} is not playable`)
          return content.createItem(descriptor.typeId as ContentId, `item:${nextItemSequence++}`, { kind: 'heap', levelId: map.id, cell: dropCell }, descriptor.quantity, {
            ...(descriptor.level === undefined ? {} : { level: descriptor.level }),
            ...(descriptor.cursed === undefined ? {} : { cursed: descriptor.cursed }),
          })
        })
        // `Level.createItems`: high/furrowed grass under the remains becomes grass.
        const underlying = map.terrain[dropCell]!
        if (underlying === Terrain.HIGH_GRASS || underlying === Terrain.FURROWED_GRASS) {
          ;(map.terrain as number[])[dropCell] = Terrain.GRASS
          const flags = terrainFlags(Terrain.GRASS)
          ;(map.passable as boolean[])[dropCell] = !!(flags & TerrainFlag.PASSABLE)
          ;(map.solid as boolean[])[dropCell] = !!(flags & TerrainFlag.SOLID)
        }
        const haunted = remains.some(item => item.cursed === true)
        const heap: MapState['heaps'][number] = { cell: dropCell, type: 'remains', seen: false, itemIds: [], components: [], ...(haunted ? { haunted: true } : {}) }
        for (const item of remains) {
          if (haunted && item.cursed) (item as { cursedKnown: boolean }).cursedKnown = true
          items.push(item)
          // `Heap.drop` unshifts, so the last dropped remains item is on top.
          ;(heap.itemIds as string[]).unshift(item.id)
        }
        ;(map.heaps as MapState['heaps'][number][]).push(heap)
      }
    }
    return { map, mobs, items, entryCell: generated.entranceCell, nextActorId, nextItemSequence, mobsToChampion: generated.mobsToChampion, ...(generated.loreDropped && generated.loreDropped.length > 0 ? { loreDropped: generated.loreDropped.map(drop => ({ document: drop.document })) } : {}) }
  }
  const definitions = content.definitions
  const baseCombatProfile = content.combatProfile
  const baseActionDelay = content.actionDelay
  const mobDefinition = (typeId: string) => definitions.get(typeId) as (MobDefinition & {
    readonly armorBonus?: number
    readonly extraArmorRolls?: readonly { readonly min: number; readonly max: number }[]
    readonly attackDelayFactor?: number
  }) | undefined
  const combatProfile: BootstrapContent['combatProfile'] = (actor, world) => {
    if (actor.kind !== 'mob') {
      const profile = { ...baseCombatProfile(actor, world) }
      const armorId = world.hero.equipment.armor
      const armor = armorId ? world.items.find(item => item.id === armorId) : undefined
      if (armor?.components.find(entry => entry.typeId === 'content:armor')?.data.glyph === 'guard') profile.evasion += 2
      if (monkUnarmedAbilityActive(world)) {
        // `RingOfForce.damageRoll` / `Hero.attackSkill`: with
        // `UnarmedAbilityTracker` the hero rolls plain STR-based unarmed damage
        // and skips the weapon accuracy factor/strength penalty. Ring accuracy
        // still applies below.
        profile.accuracy = 9 + world.hero.level
        profile.weaponAccuracyFactor = 1
        profile.damageMin = 1
        profile.damageMax = Math.max(1, effectiveStrength(world.hero) - 8)
      }
      const ring = world.items.find(item => item.id === world.hero.equipment.ring)
      const ringDefinition = ring && ITEM_DEFINITIONS_BY_ID.get(ring.typeId)
      if (ring && ringDefinition?.ring) {
        // `RingOfAccuracy/RingOfEvasion.accuracyMultiplier/evasionMultiplier`,
        // keyed off `Ring.getBuffedBonus` (negative while cursed) rather than
        // the raw item level.
        const bonus = equippedRingBuffedBonus(world, ringDefinition.ring.effect)
        if (ringDefinition.ring.effect === 'accuracy') profile.accuracy = Math.max(1, Math.round(profile.accuracy * ringAccuracyMultiplier(bonus)))
        if (ringDefinition.ring.effect === 'evasion') profile.evasion = Math.max(1, Math.round(profile.evasion * ringEvasionMultiplier(bonus)))
        // `Hero.damageRoll`: while the stance makes an equipped weapon fight
        // unarmed, RingOfForce replaces the weapon roll and the damage augment
        // then applies to that force roll.
        if (ringDefinition.ring.effect === 'force' && !monkUnarmedAbilityActive(world) && brawlersStanceFightsUnarmed(world)) {
          const range = ringForceDamageRange(effectiveStrength(world.hero), bonus)
          let min = range.min
          let max = range.max
          const stance = brawlersStanceState(world.actors, world.hero.id)
          if (stance?.active) {
            const added = brawlersStanceDamageBonus(ringForceTier(effectiveStrength(world.hero)), bonus)
            min += added
            max += added
          }
          const weapon = world.items.find(item => item.id === world.hero.equipment.weapon)
          const augment = weapon?.components.find(entry => entry.typeId === 'content:weapon')?.data.augment
          // `unarmedGetsWeaponAugment` is false when the weapon's own augment
          // is overridden: only an active stance with the Force buff keeps it.
          if (brawlersStanceGetsWeaponAugment(world) && augment === 'damage') {
            min = Math.round(min * 1.5)
            max = Math.round(max * 1.5)
          }
          profile.damageMin = min
          profile.damageMax = max
        }
      }
      return profile
    }
    const mob = mobDefinition(actor.typeId)
    if (!mob || mob.kind !== 'mob') throw new RuleError('unimplemented', `Mob combat ${actor.typeId} is not integrated`)
    const profile = ((): { accuracy: number; evasion: number; damageMin: number; damageMax: number; armorRolls: { min: number; max: number; penalty?: number }[] } => {
      if (mob.special?.kind === 'guardian-depth') {
        const depth = world.levels.find(level => level.id === actor.levelId)?.depth ?? 1
        const special = mob.special
        return {
          accuracy: special.attackBase + depth * special.attackPerDepth,
          evasion: special.defenseBase + depth * special.defensePerDepth,
          damageMin: special.damageMinBase,
          damageMax: special.damageMaxBase + depth * special.damageMaxPerDepth,
          armorRolls: depth > 0 ? [{ min: 0, max: depth * special.armorPerDepth }] : [],
        }
      }
      if (actor.typeId === 'mob:piranha' && mob.special?.kind === 'piranha-depth') {
        const depth = world.levels.find(level => level.id === actor.levelId)?.depth ?? 1
        const special = mob.special
        const armorRolls = depth > 0 ? [{ min: 0, max: depth }] : []
        return { accuracy: special.attackSkillBase + depth * special.attackSkillPerDepth, evasion: special.defenseBase + depth * special.defensePerDepth,
          damageMin: special.damageMinBase, damageMax: special.damageMaxBase + depth * special.damageMaxPerDepth, armorRolls }
      }
      if (mob.special?.kind === 'wraith-depth') {
        // `Wraith.adjustStats(Dungeon.scalingDepth())`: 26 while ascending.
        const depth = world.levels.find(level => level.id === actor.levelId)?.depth ?? 1
        const stats = tormentedSpiritCombat(readAscensionState(world) !== null ? 26 : depth)
        return {
          accuracy: stats.attackSkill,
          evasion: stats.defenseSkill,
          damageMin: stats.damageMin,
          damageMax: stats.damageMax,
          armorRolls: [],
        }
      }
      if (mob.special?.kind === 'mimic-depth') {
        const depth = world.levels.find(level => level.id === actor.levelId)?.depth ?? 1
        const special = mob.special
        const level = special.levelFactor ? Math.round(depth * special.levelFactor) : depth
        const neutral = actor.alignment === 'neutral'
        const surpriseMultiplier = actor.typeId === 'mob:ebony-mimic' && neutral ? 2 : 1
        return {
          accuracy: neutral ? 1_000_000 : special.attackBase + level,
          evasion: special.defenseBase + Math.trunc(level / 2),
          damageMin: neutral ? (2 + 2 * level) * surpriseMultiplier : special.damageMinBase + level,
          damageMax: neutral && surpriseMultiplier > 1 ? (2 + 2 * level) * surpriseMultiplier : special.damageMaxBase + level * special.damageMaxPerLevel,
          armorRolls: [{ min: 0, max: Math.trunc(special.drPerTwoLevels * level / 2) }],
        }
      }
      const armorRolls: { min: number; max: number }[] = []
      if (mob.armorRollMax > 0) armorRolls.push({ min: mob.armorRollMin, max: mob.armorRollMax })
      for (const roll of mob.extraArmorRolls ?? []) if (roll.max > 0) armorRolls.push({ ...roll })
      if ((mob.armorBonus ?? 0) > 0) armorRolls.push({ min: mob.armorBonus!, max: mob.armorBonus! })
      const mirrorBonus = actor.typeId === 'mob:mirror-image' || actor.typeId === 'mob:rose-ghost' ? Math.floor(world.hero.level / 2) : 0
      return { accuracy: mob.attackSkill, evasion: mob.defenseSkill, damageMin: mob.damageMin + mirrorBonus, damageMax: mob.damageMax + mirrorBonus, armorRolls }
    })()
    // `Elemental.setSummonedALly`: the summoned variant scales defense, HP
    // (set at summon time), accuracy and damage with `Dungeon.scalingDepth()`.
    if (isElementalMobType(actor.typeId) && (actor as MobState).summonedAlly === true) {
      const depth = readAscensionState(world) !== null ? 26 : (world.levels.find(level => level.id === actor.levelId)?.depth ?? 1)
      const regionScale = Math.max(2, 1 + Math.trunc(depth / 5))
      profile.evasion = 5 * regionScale
      profile.accuracy = 5 + 5 * regionScale
      profile.damageMin = 5 * regionScale
      profile.damageMax = 5 + 5 * regionScale
    }
    // `PrismaticImage.damageRoll/attackSkill/defenseSkill/drRoll`: the guard copy
    // derives its combat stats from the hero that summoned it (`duplicate()` sets
    // heroID). `super.defenseSkill`'s surprise/paralysis/illuminated zeroing and
    // `super.drRoll`'s Barkskin roll stay in engine-combat/rollMelee. A mob with
    // no hero reference (dev spawn) keeps the content definition's base stats,
    // exactly upstream's `hero == null` fallback (attackSkill 0, NormalIntRange(2,4)).
    if (actor.typeId === PRISMATIC_IMAGE_TYPE_ID && (actor as MobState).summonerId !== undefined) {
      const hero = world.hero
      const damage = prismaticImageDamageRange(hero.level)
      const armorId = hero.equipment.armor
      const armor = armorId ? world.items.find(item => item.id === armorId) : undefined
      const armorEvasion = armor && ITEM_DEFINITIONS_BY_ID.get(armor.typeId)?.armor
        ? armorAugmentEvasion(armor, itemBuffedLevel(world, armor, armorEffectiveLevel(armor))) : 0
      // `hero.drRoll()`: the hero's armor/weapon rolls after the image's own
      // always-present Barkskin roll (rollMelee draws that one for every defender).
      profile.accuracy = prismaticImageAccuracy(hero.level, equippedRingBuffedBonus(world, 'accuracy'))
      profile.evasion = prismaticImageEvasion(mob.defenseSkill, hero.level, equippedRingBuffedBonus(world, 'evasion'), armorEvasion)
      profile.damageMin = damage.min
      profile.damageMax = damage.max
      profile.armorRolls = [...baseCombatProfile(hero, world).armorRolls]
    }
    // `ArmoredStatue`: the generated armor's DR roll is appended after
    // `Statue.drRoll`'s own 0..depth roll, then `Armor.evasionFactor` (NONE
    // augment) passes the base defenseSkill through. A Stone glyph forces that
    // evasion to zero; `engine-combat` applies Stone's damage reduction. Other
    // glyph procs on a mob are not ported (content `unavailable`).
    const statueArmor = (actor as MobState).statueArmor
    if (statueArmor) {
      const dr = statueArmorDrRange(statueArmor, challengeMaskFromSystems(world.systems) ?? 0)
      profile.armorRolls.push({ min: dr.min, max: dr.max })
      profile.evasion = statueArmorEvasion(profile.evasion, statueArmor.glyph)
    }
    // `PowerOfMany.LightAlly`: `defenseSkill = heroLevel + 4` and
    // `attackSkill = defenseSkill + 5`; both are persisted on the summon so a
    // save/restore keeps the ally's original level. `damageRoll` is
    // NormalIntRange(5, 30) and `drRoll` appends NormalIntRange(1, 5) to the
    // base roll. The profile carries integer ranges; rollMelee keeps its own
    // uniform draw for now (see the content entry's `unavailable` list).
    if (actor.typeId === 'mob:light-ally') {
      const defenseSkill = (actor as MobState).lightAllyDefenseSkill ?? world.hero.level + 4
      profile.accuracy = defenseSkill + 5
      profile.evasion = defenseSkill
      profile.damageMin = 5
      profile.damageMax = 30
      profile.armorRolls.push({ min: 1, max: 5 })
    }
    // `ShadowClone.ShadowAlly`: `defenseSkill = heroLevel + 4` frozen at summon,
    // `attackSkill = defenseSkill + 5`, damage NormalIntRange(10,20) plus the
    // Shadow Blade bonus applied in engine-combat.
    if (actor.typeId === 'mob:shadow-ally') {
      const defenseSkill = (actor as MobState).shadowDefenseSkill ?? world.hero.level + 4
      profile.accuracy = defenseSkill + 5
      profile.evasion = defenseSkill
      profile.damageMin = 10
      profile.damageMax = 20
    }
    // `SpiritHawk.HawkAlly`: attackSkill/defenseSkill are both 60 and damage is
    // NormalIntRange(5,10). The first 2*SWIFT_SPIRIT dodges are handled by the
    // existing INFINITE_EVASION branch in engine-combat.
    if (actor.typeId === 'mob:hawk-ally') {
      profile.accuracy = 60
      profile.evasion = 60
      profile.damageMin = 5
      profile.damageMax = 10
    }
    // `SmokeBomb.NinjaLog.drRoll`: base drRoll plus NormalIntRange(points, 3*points).
    if (actor.typeId === 'mob:ninja-log') {
      const points = (actor as MobState).ninjaLogPoints ?? 0
      if (points > 0) profile.armorRolls.push({ min: points, max: 3 * points })
    }
    // AscensionChallenge.statModifier: Char.attack multiplies the defender's
    // drRoll and the attacker's damage by statModifier; Char.hit multiplies the
    // accuracy/evasion ROLLS. Scaling a `Random.Float(stat)` stat is exactly
    // equivalent to scaling its roll (same draw, same value), so accuracy and
    // evasion are exact here. Damage and armor rolls are integer ranges:
    // scaling them is the closest profile-level equivalent to upstream's
    // post-roll `round(x * modifier)` (combat.ts is not modified in this batch).
    const modifier = ascensionMobStatModifierFromWorld(world, actor as MobState)
    if (modifier === 1) return profile
    return {
      ...profile,
      accuracy: profile.accuracy * modifier,
      evasion: profile.evasion * modifier,
      damageMin: Math.round(profile.damageMin * modifier),
      damageMax: Math.round(profile.damageMax * modifier),
      armorRolls: profile.armorRolls.map(roll => ({ ...roll, min: Math.round(roll.min * modifier), max: Math.round(roll.max * modifier) })),
    }
  }
  const actionDelay: BootstrapContent['actionDelay'] = (actor, action, world) => {
    if (actor.kind !== 'mob') {
      let delay = baseActionDelay(actor, action, world)
      if ((world.hero.naturesPowerUntil ?? 0) > world.scheduler.now) {
        const growing = pointsInTalent(world.hero.talents, 'growing-power')
        if (action === 'move') delay = Math.fround(delay / (2 + 0.25 * growing))
        else if (action === 'attack') delay = Math.fround(delay / (1.33 + 0.05 * growing))
      }
      if (action === 'move') {
        const armorId = world.hero.equipment.armor
        const armor = armorId ? world.items.find(entry => entry.id === armorId) : undefined
        const bodyGlyph = (world.hero.bodyFormUntil ?? 0) > world.scheduler.now ? world.hero.bodyFormGlyph : undefined
        const glyph = bodyGlyph ?? armor?.components.find(entry => entry.typeId === 'content:armor')?.data.glyph
        if (glyph === 'sprint') delay = Math.fround(delay * 0.85)
        // Hero.speed(): AscensionChallenge.modifyHeroSpeed runs last.
        delay = ascensionHeroMoveDelayFromWorld(world, delay)
      }
      return delay
    }
    const definition = mobDefinition(actor.typeId)
    if (action === 'move') {
      if (actor.typeId === 'mob:crystal-guardian') {
        const has = (id: string) => world.actors.some(a => a.active && a.typeId === id && actor.buffIds.includes(a.id))
        let speed = ascensionMobSpeedModifierFromWorld(world, actor as MobState)
        if (has('buff:cripple')) speed /= 2
        if (has('buff:stamina')) speed *= 1.5
        if (has('buff:adrenaline')) speed *= 2
        if (has('buff:haste')) speed *= 3
        if (has('buff:dread')) speed *= 2
        const map = world.levels.find(m => m.id === actor.levelId)!
        return Math.fround(1 / crystalGuardianSpeed(Math.fround(speed), ghostQuestOpenSpace(map)[actor.pos] === true))
      }
      const thiefDelay = actor.typeId === 'mob:thief' && (actor as MobState).carriedItemId ? 1.2 : 1
      let mobSpeed = definition?.speed ?? 1
      // `HawkAlly.baseSpeed = 2 + SWIFT_SPIRIT/2`, refreshed every turn.
      if (actor.typeId === 'mob:hawk-ally') mobSpeed = 2 + pointsInTalent(world.hero.talents, 'swift-spirit') / 2
      // `LightAlly`/`ShadowAlly.speed`: doubles while wandering back to the hero
      // with no defend position and more than one tile away.
      if (actor.typeId === 'mob:light-ally' || actor.typeId === 'mob:shadow-ally') {
        const ally = actor as MobState
        const hero = world.hero
        if (ally.ai === 'wandering' && (ally.defendingPos ?? -1) === -1
          && ally.levelId === hero.levelId && (() => {
            const map = world.levels.find(level => level.id === ally.levelId)
            if (!map || map.width <= 0) return false
            const dx = Math.abs((ally.pos % map.width) - (hero.pos % map.width))
            const dy = Math.abs(Math.floor(ally.pos / map.width) - Math.floor(hero.pos / map.width))
            return Math.max(dx, dy) > 1
          })()) {
          mobSpeed *= 2
        }
      }
      const delay = Math.fround(Math.fround(1 / mobSpeed) * thiefDelay)
      // Mob.speed() multiplies the base speed by AscensionChallenge.enemySpeedModifier.
      const speed = ascensionMobSpeedModifierFromWorld(world, actor as MobState)
      return speed === 1 ? delay : Math.fround(delay / speed)
    }
    if (action === 'attack') {
      const statue = isStatueMob(actor.typeId) ? (actor as MobState).statueWeapon : undefined
      if (statue) {
        const weapon = content.definitions.get(statue.typeId) as ItemDefinition | undefined
        if (weapon?.weapon) return weapon.weapon.delayFactor
      }
      return definition?.attackDelayFactor ?? 1
    }
    return 1
  }
  const dependencies: EngineDependencies = {
    ...content,
    // `NPC` (Ghost's parent) sets Alignment.NEUTRAL; content.createMob has no
    // per-mob NPC alignment branch, so the Sad Ghost is aligned here. Its
    // content definition is PASSIVE, matching that neutral NPC state.
    createMob: (typeId, id, map, cell, random) => {
      const mob = content.createMob(typeId, id, map, cell, random)
      return typeId === 'mob:sad-ghost' || typeId === 'mob:wandmaker' ? { ...mob, alignment: 'neutral' as const } : mob
    },
    combatProfile,
    actionDelay,
    // Mining is recognized for branch-save validation only; generation is not dispatched here.
    contentIds: new Set([...content.contentIds, 'level:sewer', 'level:sewer-boss', 'level:prison-boss', 'level:caves-boss', 'level:city-boss', 'level:halls-boss', 'level:mining', 'level:vault', 'buff:vault-env']),
    validateComponent: component => isChallengeStateComponent(component) || validatePlaytestLoot(component) || validateRunRooms(component) || validateBombFuses(component) || validateShopkeeperState(component) || validateAlchemyEnergy(component) || validateTraps(component) || validateSewerGenerationComponent(component) || validateBossArena(component) || validateKeyWallsComponent(component) || validateWandmakerQuestComponent(component) || validateBlacksmithQuestComponent(component) || validateImpQuestComponent(component) || validateMiningVisuals(component) || validateVaultFinalComponent(component) || validateVaultStorageComponent(component) || validateVaultEnvComponent(component) || validateImpShopStockComponent(component) || validateRunBadgeComponent(component) || validateCenserTracker(component) || validateLimitedDrops(component) || validateWealthTracker(component) || (component.typeId === 'engine:recharging' && Number.isInteger(component.data.turns) && Number(component.data.turns) >= 0) || content.validateComponent(component),
    generateLevel,
    generateVaultLevel: (depth, seed, nextActorId, nextItemSequence, heroClass, challengesMask, rewardOptions) => assembleVaultFloor({
      depth, layerSeed: seedForDepth(seed, depth, 1), levelId: `level:${depth}:1`,
      nextActorId, nextItemSequence, heroClass, challengesMask, rewardOptions,
    }),
    generateMiningLevel: (depth, seed, quest, nextActorId, nextItemSequence, bones) => {
      // The engine resolves `Bones.get` into descriptors; the mining item stream
      // only requires the fields it forwards (typeId/quantity/level/cursed/...).
      const packet = prepareMiningFloor({ depth, quest: quest === 1 ? 'crystal' : 'gnoll', layerSeed: seedForDepth(seed, depth, 1), bones: bones === undefined || bones === null ? null : bones.map(entry => ({ typeId: entry.typeId, quantity: entry.quantity, ...(entry.level === undefined ? {} : { level: entry.level }), ...(entry.cursed === undefined ? {} : { cursed: entry.cursed }), ...(entry.cursedKnown === undefined ? {} : { cursedKnown: entry.cursedKnown }) })) as unknown as readonly MiningBonesItem[] })
      const floor = (quest === 1 ? assembleCrystalMiningFloor : assembleGnollMiningFloor)(packet, { levelId: `level:${depth}:1`, nextActorId, nextItemSequence })
      return { ...floor, entryCell: packet.entrance }
    },
    nextStep: (map, from, to, occupied, flying = false) => {
      // `Dungeon.findPassable`: `BArray.or(pass, level.avoid, passable)` for
      // flying chars, so AVOID cells (chasm/trap/well) are legal steps.
      const avoid = map.terrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.AVOID) !== 0)
      const passable = map.passable.map((value, cell) => (value || (flying && avoid[cell] === true)) && !occupied.includes(cell))
      passable[to] = (map.passable[to] ?? false) || (flying && avoid[to] === true)
      const step = findStep(map.width, map.height, from, to, passable)
      return step < 0 || step === from ? null : step
    },
    fieldOfView: (map, cell, radius = 8) => computeFov(map.width, map.height, cell % map.width, Math.floor(cell / map.width), map.terrain.map(terrain => !!(terrainFlags(terrain) & TerrainFlag.LOS_BLOCKING)), radius),
    lineOfSight: (map, from, to) => ballistica(from, to, BallisticaFlags.STOP_SOLID | BallisticaFlags.STOP_TARGET, { width: map.width, height: map.height, passable: map.passable, solid: map.solid }).collisionPos === to,
    // LastLevel overrides `Level.buildFlagMaps()` after the terrain pass, so its
    // own passability/solid rules must be checked instead of re-derived flags.
    validateMap: map => validateMapPlants(map) && (map.typeId === LAST_LEVEL_TYPE_ID ? validateLastLevelMap(map) : map.terrain.every((terrain, cell) => {
      const border = cell < map.width || cell >= map.width * (map.height - 1) || cell % map.width === 0 || cell % map.width === map.width - 1
      const flags = terrainFlags(terrain)
      return map.passable[cell] === (border ? false : !!(flags & TerrainFlag.PASSABLE)) && map.solid[cell] === (border ? true : !!(flags & TerrainFlag.SOLID)) && map.water[cell] === !!(flags & TerrainFlag.LIQUID) && map.pit[cell] === !!(flags & TerrainFlag.PIT)
    })),
  }
  installEngineDependencies(dependencies)
  // Returned so focused tests can exercise the exact combatProfile/actionDelay
  // the engine uses (including the ascension modifiers) without rebuilding them.
  return dependencies
}

export const REAL_CONTENT_BLOCKERS = [
  ...CONTENT_CREATION_BLOCKERS,
  'Strict real-content generation omits ordinary-floor special/secret rooms; the specialRooms layer is only enabled for the experimental playtest entry, and the Level.create pre-build RNG prefix is omitted even there',
] as const

export const realContent: BootstrapContent = {
  definitions: CONTENT_DEFINITIONS, contentIds: CONTENT_IDS, creationBlockers: REAL_CONTENT_BLOCKERS,
  validateComponent: validateContentComponent, createHero, createMob,
  createItem: (typeId, id, location, quantity, options) => createItem(typeId, id, location, quantity, {
    ...(typeId === 'item:worn-key' && location.kind === 'heap' ? { depth: 5 } : {}),
    ...options,
  }),
  equipmentSlot: item => itemEquipmentSlot(item.typeId),
  isUpgradable: item => {
    // `BrokenSeal.isUpgradable`: level 0 only, once.
    if (item.typeId === 'item:broken-seal') return item.level === 0
    const definition = ITEM_DEFINITIONS_BY_ID.get(item.typeId)
    return !!definition?.upgradable && ['weapon', 'armor', 'wand'].includes(definition.category)
      && item.components.every(c => c.data.enchantment == null && c.data.glyph == null)
  },
  upgradeItem: (item, random) => {
    // `BrokenSeal` upgrade: `Item.upgrade()` only raises the seal level.
    if (item.typeId === 'item:broken-seal' && item.level === 0) return { ...item, level: 1 }
    const definition = ITEM_DEFINITIONS_BY_ID.get(item.typeId)
    if (!definition?.upgradable || !['weapon', 'armor', 'wand'].includes(definition.category)
      || item.components.some(c => c.data.enchantment != null || c.data.glyph != null)) {
      throw new RuleError('unimplemented', 'Only plain ported weapons, armor and wands can be upgraded')
    }
    // Weapon.upgrade()/Armor.upgrade(): level++, curse removed, seal follows the first upgrade.
    // Wand.upgrade(): level++, one resinBonus consumed, updateLevel(), one charge
    // restored (capped), 1/3 chance to clear the curse.
    const components = item.components.map(c => c.typeId === 'content:seal-attachment' && c.data.level === 0 ? { ...c, data: { ...c.data, level: 1 } } : c)
    if (definition.category === 'wand') {
      const charger = components.find(c => c.typeId === 'content:wand-charger')
      const resinBonus = Math.max(0, Math.trunc(Number(charger?.data.resinBonus ?? 0)))
      const upgraded = charger && resinBonus > 0
        ? components.map(c => c === charger ? { ...c, data: { ...c.data, resinBonus: resinBonus - 1 } } : c)
        : components
      // `Wand.upgrade`: the 1/3 curse-clear draw happens before updateLevel(), so
      // a curse-infusion level term that this upgrade removes is already gone.
      const cursed = random.Int(3) === 0 ? false : item.cursed
      const curseBonus = cursed && item.components.some(c => c.typeId === 'content:curse-infusion')
      const level = item.level + 1
      const maxCharges = wandMaxCharges(definition.wand?.initialCharges ?? 0, wandLevel(level, Math.max(0, resinBonus - 1), curseBonus))
      return { ...item, level, charges: Math.min((item.charges ?? 0) + 1, maxCharges), cursed, components: upgraded }
    }
    return resetMissileAfterUpgrade({ ...item, level: item.level + 1, cursed: false, components }, definition)
  },
  warriorArmor: world => {
    const armor = world.items.find(item => item.id === world.hero.equipment.armor)
    if (!armor) return null
    const definition = ITEM_DEFINITIONS_BY_ID.get(armor.typeId)
    return definition?.armor ? { tier: armorTier(armor), equipped: true, sealAffixed: armor.components.some(c => c.typeId === 'content:seal-attachment'), ironWillTalentPoints: Number(world.hero.talents?.['iron-will'] ?? 0) } : null
  },
  combatProfile: (actor: CharState, world: WorldState) => {
    if (actor.kind === 'mob') {
      const mob = MOB_DEFINITIONS_BY_ID.get(actor.typeId)
      if (!mob) throw new RuleError('unimplemented', `Mob combat ${actor.typeId} is not integrated`)
      return { accuracy: mob.attackSkill, evasion: mob.defenseSkill, damageMin: mob.damageMin, damageMax: mob.damageMax, armorRolls: mob.armorRollMax ? [{ min: mob.armorRollMin, max: mob.armorRollMax }] : [] }
    }
    const weapon = world.items.find(item => item.id === world.hero.equipment.weapon)
    const armor = world.items.find(item => item.id === world.hero.equipment.armor)
    const weaponDefinition = weapon && ITEM_DEFINITIONS_BY_ID.get(weapon.typeId)
    const armorDefinition = armor && ITEM_DEFINITIONS_BY_ID.get(armor.typeId)
    const strength = effectiveStrength(world.hero)
    if (weaponDefinition?.weapon && weaponDefinition.weapon.weaponClass !== 'melee') throw new RuleError('unimplemented', 'Missile melee profile is not integrated')
    const weaponComponent = weapon?.components.find(component => component.typeId === 'content:weapon')
    const weaponAugment = weaponComponent?.data.augment === 'damage' || weaponComponent?.data.augment === 'speed'
      ? weaponComponent.data.augment : 'none'
    // `Item.buffedLvl()`: Degrade lowers the carried weapon/armor for every
    // combat formula, but never the strength requirement or max charges.
    const weaponLevel = weapon && weaponDefinition?.weapon
      ? itemBuffedLevel(world, weapon, weaponEffectiveLevel(weapon)) : 0
    const armorLevel = armor && armorDefinition?.armor
      ? itemBuffedLevel(world, armor, armorEffectiveLevel(armor)) : 0
    const baseDamage = weaponDefinition?.weapon && weapon ? weaponDamage(weapon.typeId, weaponLevel) : { min: 1, max: Math.max(1, strength - 8) }
    // `MeleeWeapon.damageRoll`: `augment.damageFactor(super.damageRoll(owner))`,
    // rounded after the roll; rounding the endpoints here is equivalent for
    // the integer NormalIntRange draw.
    const augmentedDamage = weaponAugment === 'damage'
      ? { min: Math.round(baseDamage.min * 1.5), max: Math.round(baseDamage.max * 1.5) }
      : baseDamage
    // `Hero.damageRoll`: an armed melee roll adds `RingOfForce.armedDamageBonus`
    // (= `Ring.getBuffedBonus(Force)`, negative while cursed) after the weapon
    // roll. The augment factor only multiplies, so adding the bonus to both
    // endpoints is equivalent for the integer NormalIntRange draw.
    const armedForce = weaponDefinition?.weapon && weapon ? equippedRingBuffedBonus(world, 'force') : 0
    const damage = armedForce === 0
      ? augmentedDamage
      : { min: Math.max(0, augmentedDamage.min + armedForce), max: Math.max(0, augmentedDamage.max + armedForce) }
    // `Hero.drRoll` -> `Armor.DRMin/DRMax`, which read Dungeon.challenges
    // (NO_ARMOR). The run's mask is persisted in the systems codec.
    const dr = armorDefinition?.armor && armor ? armorDrRange(armor, armorLevel, challengeMaskFromSystems(world.systems) ?? 0) : null
    const armorStrength = armorDefinition?.armor && armor ? armorStrengthRequirement(armor) : null
    const strengthPenalty = weaponDefinition?.weapon && weapon ? Math.max(0, weaponStrengthRequirement(weapon) - strength) : 0
    // `Greatshield.defenseFactor` is level-dependent (6 + 2*lvl), not a static
    // content field like the other defensive weapons.
    const weaponDefenseFactor = weapon?.typeId === 'item:greatshield'
      ? 6 + 2 * Math.max(0, weaponLevel)
      : (weaponDefinition?.weapon?.defenseFactor ?? 0)
    const armorPenalty = armorStrength === null ? 0 : Math.max(0, armorStrength - strength)
    // `Hero.defenseSkill`: base 5 + 1/level, talent multipliers, `paralysed` halving,
    // then `Armor.evasionFactor`. The weapon defenseFactor is only a `drRoll` term
    // (the `armorRolls` entry below), never part of evasion.
    const momentumState = momentumStateFromWorld(world)
    const agilityPoints = Number(world.hero.talents?.['liquid-agility'] ?? 0)
    const evasionInputs = {
      level: world.hero.level,
      paralysed: actor.paralysed > 0,
      armorPenalty,
      liquidAgilityPoints: agilityPoints > 0 && (world.hero.liquidAgilityUntil ?? 0) >= world.scheduler.now ? agilityPoints : 0,
      defensiveStance: (world.hero.defensiveStanceUntil ?? 0) > world.scheduler.now,
      momentumBonus: armor && momentumState ? momentumEvasionBonus(momentumState, world.hero.level, Math.max(0, strength - (armorStrength ?? 0)), readRogueTalentsFromRecord(world.hero.talents)) : 0,
      augmentEvasion: armorDefinition?.armor && armor ? armorAugmentEvasion(armor, armorLevel) : 0,
    }
    const evasion = heroDefenseSkill(evasionInputs)
    // `Armor.testingNoArmDefSkill`: the same value with every armour term
    // skipped, so `FloatingText` can express the armour factor as a ratio.
    const armorEvasionRatio = armorDefinition?.armor && armor
      ? evasion / heroDefenseSkill({ ...evasionInputs, armorPenalty: 0, momentumBonus: 0, augmentEvasion: 0 })
      : 1
    // `Weapon.accuracyFactor`: while a live Wayward debuff is up and the weapon is
    // enchanted with it, ACC is divided by 5 before the encumbrance division.
    const wayward = (world.hero.waywardUntil ?? 0) > world.scheduler.now
      && weapon?.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment === 'wayward'
    const weaponAccuracyFactor = (weaponDefinition?.weapon?.accuracyFactor ?? 1) / (wayward ? 5 : 1) / Math.pow(1.5, strengthPenalty)
    return { accuracy: Math.max(1, Math.round(Math.fround((9 + world.hero.level) * Math.fround(weaponAccuracyFactor)))), evasion, damageMin: damage.min, damageMax: damage.max,
      weaponAccuracyFactor,
      armorEvasionRatio,
      // `Hero.defenseSkill`'s two-point Liquid Agility returns INFINITE_EVASION,
      // so every `Char.hit` caller must short-circuit (not merely roll a big stat).
      infiniteEvasion: evasion >= HERO_INFINITE_EVASION,
      armorRolls: [...(dr ? [{ ...dr, penalty: 2 * armorPenalty }] : []), ...(weapon ? [{ min: 0, max: weaponDefenseFactor, penalty: 2 * strengthPenalty }] : [])],
      heroDamage: true, cloverLevel: trinketLevelIn(world, TRINKET_IDS.thirteenLeafClover), canSurpriseAttack: strengthPenalty === 0, excessStrength: weaponDefinition?.weapon && weapon ? Math.max(0, strength - weaponStrengthRequirement(weapon)) : 0 }
  },
  actionDelay: (actor, action, world) => {
    const strength = effectiveStrength(world.hero)
    let baseDelay = (() => {
    if (actor.kind === 'mob') {
      if (actor.typeId === 'mob:thief') {
        if (action === 'attack') return 0.5
        if (action === 'move') return (actor as MobState).carriedItemId ? 1.2 : 1
      }
      return action === 'move' ? Math.fround(1 / (MOB_DEFINITIONS_BY_ID.get(actor.typeId)?.speed ?? 1)) : 1
    }
    if (action === 'equip') return 1
    if (action === 'move') {
      const armor = world.items.find(item => item.id === world.hero.equipment.armor)
      const armorDefinition = armor && ITEM_DEFINITIONS_BY_ID.get(armor.typeId)
      const penalty = armor && armorDefinition?.armor ? Math.max(0, armorStrengthRequirement(armor) - strength) : 0
      const momentum = momentumStateFromWorld(world)
      const speedMultiplier = momentum
        ? momentumSpeedMultiplier(momentum, { invisible: world.hero.invisible, talents: readRogueTalentsFromRecord(world.hero.talents) })
        : 1
      const armorCost = Math.fround(1 / Math.fround(1 / Math.pow(1.2, penalty)))
      return speedMultiplier === 1 ? armorCost : Math.fround(armorCost / Math.fround(speedMultiplier))
    }
    const weapon = world.items.find(item => item.id === world.hero.equipment.weapon)
    const definition: ItemDefinition | undefined = weapon && ITEM_DEFINITIONS_BY_ID.get(weapon.typeId)
    // `Weapon.delayFactor`: SPEED 2/3, DAMAGE 5/3, NONE 1.
    const augmentDelay = weapon?.components.find(component => component.typeId === 'content:weapon')?.data.augment === 'speed'
      ? 2 / 3
      : weapon?.components.find(component => component.typeId === 'content:weapon')?.data.augment === 'damage' ? 5 / 3 : 1
    // `Hero.attackDelay`: unarmed starts from 1 and ignores the equipped
    // weapon's own delay/strength penalty. BrawlersStance applies only that
    // weapon's augment factor (`unarmedGetsWeaponAugment`).
    if (brawlersStanceFightsUnarmed(world)) return Math.fround(brawlersStanceGetsWeaponAugment(world) ? augmentDelay : 1)
    return Math.fround(Math.fround((definition?.weapon?.delayFactor ?? 1) * augmentDelay) * Math.pow(1.2, weapon && definition?.weapon ? Math.max(0, weaponStrengthRequirement(weapon) - strength) : 0))
    })()
    if (actor.kind !== 'hero') return baseDelay
    const ring = world.items.find(item => item.id === world.hero.equipment.ring)
    const ringDefinition = ring && ITEM_DEFINITIONS_BY_ID.get(ring.typeId)
    const ringActive = !hasMagicImmunity(world.actors, world.hero.id)
    const armor = world.items.find(item => item.id === world.hero.equipment.armor)
    const armorGlyph = armor?.components.find(component => component.typeId === 'content:armor')?.data.glyph
    const currentLevel = world.levels.find(level => level.id === world.currentLevelId)
    if (armor && armorGlyph === 'flow' && currentLevel?.water[world.hero.pos] && ringActive) {
      baseDelay = Math.fround(baseDelay / flowSpeedMultiplier(armor.level))
    }
    // `Bulk.speedBoost`: 1/3 speed in doors (time x3).
    if (armor && armorGlyph === 'bulk' && ringActive) {
      const terrain = currentLevel?.terrain[world.hero.pos]
      if (terrain === Terrain.DOOR || terrain === Terrain.OPEN_DOOR) baseDelay = Math.fround(baseDelay * 3)
    }
    if (ringActive && ring && ringDefinition?.ring?.effect === 'haste') return Math.fround(baseDelay / Math.pow(1.15, equippedRingBuffedBonus(world, 'haste')))
    if (ringActive && ring && ringDefinition?.ring?.effect === 'furor' && action === 'attack') return Math.fround(baseDelay / Math.pow(1.15, equippedRingBuffedBonus(world, 'furor')))
    return baseDelay
  },
}

const RUN_ROOMS_COMPONENT = 'playtest:run-rooms'
// Derived from the room registries so save validation cannot drift from the
// generated/ported content set.
const PORTED_ROOM_KINDS: ReadonlySet<string> = new Set(PORTED_SPECIAL_ROOM_KINDS)
const PORTED_SECRET_KINDS: ReadonlySet<string> = new Set(PORTED_SECRET_ROOM_KINDS)

function runRoomsFromComponent(component: ComponentState, seed: string): RunRoomState {
  const queue = Array.isArray(component.data.specialQueue) ? component.data.specialQueue : []
  const budgets = Array.isArray(component.data.secretRegionSecrets) ? component.data.secretRegionSecrets : []
  if (queue.length === 0 || budgets.length !== 5) throw new RuleError('invalid-command', 'playtest:run-rooms component is malformed')
  // Saves written before the real SecretRoom queue existed have no secretQueue.
  // Reconstruct the run-seed order that upstream would have shuffled at run start.
  const legacySecretQueue = initializeRunRooms(seed).secretQueue
  const secretQueue = Array.isArray(component.data.secretQueue) ? component.data.secretQueue : legacySecretQueue
  return {
    specialQueue: queue.map(value => {
      if (typeof value !== 'string' || !PORTED_ROOM_KINDS.has(value)) throw new RuleError('invalid-command', `playtest:run-rooms has an unknown room kind: ${String(value)}`)
      return value as RunRoomState['specialQueue'][number]
    }),
    secretRegionSecrets: budgets.map(Number),
    secretQueue: secretQueue.map(value => {
      if (typeof value !== 'string' || !PORTED_SECRET_KINDS.has(value)) throw new RuleError('invalid-command', `playtest:run-rooms has an unknown secret room kind: ${String(value)}`)
      return value as RunRoomState['secretQueue'][number]
    }),
  }
}

function validateRunRooms(c: ComponentState): boolean {
  if (c.typeId !== RUN_ROOMS_COMPONENT || c.version !== 1 || !Array.isArray(c.data.specialQueue) || !Array.isArray(c.data.secretRegionSecrets)) return false
  return c.data.specialQueue.length > 0
    && c.data.specialQueue.every(value => typeof value === 'string' && PORTED_ROOM_KINDS.has(value))
    && c.data.secretRegionSecrets.length === 5
    && c.data.secretRegionSecrets.every(value => typeof value === 'number' && Number.isFinite(value) && Number(value) >= 0)
    && (c.data.secretQueue === undefined
      || (Array.isArray(c.data.secretQueue) && c.data.secretQueue.length > 0
        && c.data.secretQueue.every(value => typeof value === 'string' && PORTED_SECRET_KINDS.has(value))))
}

/**
 * `MapState.plants` codec (`plants.ts`): every entry must decode as a
 * `PlantKind` at a unique in-map cell. This runs on generated floors and on
 * restore, so a malformed plant list can never load into the engine.
 */
function validateMapPlants(map: MapState): boolean {
  if (map.plants === undefined) return true
  if (!Array.isArray(map.plants)) return false
  try {
    const plants = decodePlants({ version: PLANTS_SAVE_VERSION, plants: map.plants })
    return plants.every(plant => plant.pos < map.width * map.height)
  } catch {
    return false
  }
}

function validateTraps(c: ComponentState): boolean {
  if (c.typeId !== 'engine:traps' || c.version !== 1 || !Array.isArray(c.data.traps)) return false
  return c.data.traps.every(trap => trap !== null && typeof trap === 'object'
    && typeof (trap as { typeId?: unknown }).typeId === 'string'
    && Number.isInteger((trap as { cell?: unknown }).cell) && Number((trap as { cell: number }).cell) >= 0
    && typeof (trap as { visible?: unknown }).visible === 'boolean'
    && typeof (trap as { active?: unknown }).active === 'boolean'
    && ((trap as { disarmedByActivation?: unknown }).disarmedByActivation === undefined || typeof (trap as { disarmedByActivation?: unknown }).disarmedByActivation === 'boolean'))
}

function validateAlchemyEnergy(c: ComponentState): boolean {
  return c.typeId === 'engine:alchemy-energy' && c.version === 1
    && Number.isInteger(c.data.energy) && Number(c.data.energy) >= 0
}

function validateShopkeeperState(c: ComponentState): boolean {
  if (c.typeId !== 'engine:shopkeeper' || c.version !== 1) return false
  const ids = c.data.buybackItemIds
  return Array.isArray(ids)
    && ids.every(id => typeof id === 'string' && id.length > 0)
    && Number.isInteger(c.data.turnsSinceHarmed)
    && Number(c.data.turnsSinceHarmed) >= -1
}

/** `engine:wealth-tracker`: RingOfWealth tryForBonusDrop counters. */
function validateWealthTracker(c: ComponentState): boolean {
  if (c.typeId !== 'engine:wealth-tracker' || c.version !== 1) return false
  return Number.isSafeInteger(c.data.triesToDrop) && Number.isSafeInteger(c.data.dropsToEquip)
}

/** `Dungeon.LimitedDrops` counters that mob loot reads (per-run). */
function validateLimitedDrops(c: ComponentState): boolean {
  if (c.typeId !== 'engine:limited-drops' || c.version !== 1) return false
  if (!['skeletons', 'guards', 'slimes', 'swarms', 'bats', 'necromancers'].every(key => Number.isSafeInteger(c.data[key]) && Number(c.data[key]) >= 0)) return false
  return ['velvetPouch', 'scrollHolder', 'potionBandolier', 'magicalHolster'].every(key => {
    const value = c.data[key]
    return value === undefined || (Number.isSafeInteger(value) && Number(value) >= 0) || typeof value === 'boolean'
  })
}

/** `engine:censer-tracker`: `ChaoticCenser.CenserGasTracker` + pending GasSpewer. */
function validateCenserTracker(c: ComponentState): boolean {
  if (c.typeId !== 'engine:censer-tracker' || c.version !== 1) return false
  if (!Number.isSafeInteger(c.data.left) || !Number.isSafeInteger(c.data.delay) || Number(c.data.delay) < 0) return false
  const spew = c.data.spew
  if (spew === undefined) return true
  if (typeof spew !== 'object' || spew === null || Array.isArray(spew)) return false
  const record = spew as Record<string, unknown>
  if (!Number.isSafeInteger(record.cell) || Number(record.cell) < 0) return false
  if (!Number.isSafeInteger(record.depth) || !Number.isSafeInteger(record.branch)) return false
  if (typeof record.gas !== 'string' || !Number.isSafeInteger(record.quantity)) return false
  return ['toxic', 'confusion', 'stench', 'storm-cloud', 'smoke-screen', 'regrowth', 'inferno', 'blizzard', 'corrosive'].includes(record.gas)
}

function validateBombFuses(c: ComponentState): boolean {
  if (c.typeId !== 'engine:bomb-fuses' || c.version !== 1 || !Array.isArray(c.data.fuses)) return false
  return c.data.fuses.every(fuse =>
    typeof fuse === 'object' && fuse !== null
    && Number.isInteger((fuse as { cell?: unknown }).cell) && Number((fuse as { cell: number }).cell) >= 0
    && typeof (fuse as { itemId?: unknown }).itemId === 'string'
    && Number.isFinite(Number((fuse as { explodeAt?: unknown }).explodeAt))
    && Number.isInteger((fuse as { range?: unknown }).range) && Number((fuse as { range: number }).range) > 0,
  )
}

function validatePlaytestLoot(c: ComponentState): boolean {
  if (c.typeId !== 'playtest:loot' || c.version !== 1 || !Array.isArray(c.data.unsupported) || !Array.isArray(c.data.containers)) return false
  const generator = c.data.itemGenerator
  if (generator !== undefined) {
    if (typeof generator !== 'object' || generator === null) return false
    const state = generator as Record<string, unknown>
    if (state.schema !== ITEM_GENERATOR_SCHEMA || state.version !== ITEM_GENERATOR_VERSION) return false
    if (typeof state.firstDeck !== 'boolean' || !Array.isArray(state.generalProbs) || typeof state.categories !== 'object' || state.categories === null || Array.isArray(state.categories)) return false
  }
  try { validateLootQuota(c.data.quota as unknown as LootRunQuota); return true } catch { return false }
}

/**
 * `bossLevel()` stores the landmark cells consumed by the gate/door/throne/
 * portal rules. It emits the component only when at least one group is
 * non-empty, and every cell comes from a boss layout: 32x32 (prison/halls),
 * 33x42 (caves) or 15x48 (city). The component carries no map dimensions, so
 * bound each cell by the largest generated boss layout here. Consumers still
 * check the owning map's length before touching a cell.
 */
const BOSS_ARENA_MAX_CELLS = 33 * 42
function validateKeyWallsComponent(component: { readonly typeId: string; readonly version: number; readonly data: Record<string, unknown> }): boolean {
  if (component.typeId !== 'engine:key-walls' || component.version !== 1) return false
  const walls = component.data.walls
  if (!Array.isArray(walls)) return false
  return walls.every(wall => wall !== null && typeof wall === 'object'
    && Number.isInteger((wall as Record<string, unknown>).cell)
    && Number.isInteger((wall as Record<string, unknown>).terrain)
    && Number.isInteger((wall as Record<string, unknown>).left)
    && Number((wall as Record<string, unknown>).left) >= 0)
}

function validateBossArena(c: ComponentState): boolean {
  if (c.typeId !== 'engine:boss-arena' || c.version !== 1) return false
  const groups = [c.data.gateCells, c.data.doorCells, c.data.throneCells, c.data.portalCells]
  return groups.some(group => Array.isArray(group) && group.length > 0)
    && groups.every(group => Array.isArray(group)
      && group.every(cell => Number.isSafeInteger(cell) && Number(cell) >= 0 && Number(cell) < BOSS_ARENA_MAX_CELLS))
}
export const PLAYTEST_DIFFERENCES = [
  'Experimental warrior/sewers 1–5 slice; not upstream parity certification.',
  'All 21 special-room and 12 secret-room types are ported with the run-scoped queue, 6/3/1 selection, region budgets and Maze/Laboratory/Library generation; they only run on this experimental path (strict createGame generates none) and the Level.create pre-build RNG prefix is omitted, so ordinary floors do not match upstream on the same seed. Quest generation is ported; boss parity is unverified.',
  'Ordinary-floor loot draws the ported Generator category decks and item factories with persisted deck, quota and omission reports; Crossbow/ForceCube stay reported gaps. Chest/skeleton/locked-chest heaps are generated; Mimic/GoldenMimic prize generation is reported, not modelled.',
  'Full per-mob loot pools are not supported: only the generic Generator roll is modelled, and most of the 22 upstream Mob.createLoot overrides are reported gaps.',
  'Fire is a per-cell hazard with upstream ignition/intensity/barricade destruction, heap burning and fireblast cone ignition; ordinary fire does not burn plants (only VaultFlameTraps removes them), and Fire blob volume bookkeeping is not modelled.',
  'Shops exist on depths 6/11/16 with ported stock, buy/sell/buyback/steal commands, a trade window, buyback history, dialogue and flee-on-harm/cleanse. The Imp shop stocks itself when it spawns; upstream has no manual restock control, so the trade window exposes only the four trade actions. Bombs use the upstream fuse/explosion core including chained explosions and DoubleBomb.',
  'Item appearance is a renderer-side deterministic table rather than persisted ItemStatusHandler state; Statistics and badge validation are ported, per-run badges queue unlock banners, and global profiles persist in browser storage. Java equal-time HashSet actor order is not reproduced.',
] as const
export const playtestContent: BootstrapContent = integrateSupplementalContent({ ...realContent, creationBlockers: [], experimental: PLAYTEST_DIFFERENCES })
export function createGame(options: NewGameOptions) { installBootstrapContent(realContent); return createEngineGame(options) }
export function restoreGame(save: unknown) { installBootstrapContent(realContent); return restoreEngineGame(save) }
export function replayGame(replay: unknown) { installBootstrapContent(realContent); return replayEngineGame(replay) }
export function createPlaytestGame(options: NewGameOptions) { installBootstrapContent(playtestContent); return createEngineGame(options) }
export function createTestScenario(id: string, options: TestScenarioOptions) { installBootstrapContent(playtestContent); return createEngineTestScenario(id, options) }
export function restorePlaytestGame(save: unknown) { installBootstrapContent(playtestContent); return restoreEngineGame(save) }
export function replayPlaytestGame(replay: unknown) { installBootstrapContent(playtestContent); return replayEngineGame(replay) }
export const playtestGameEngineModule = { createGame: createPlaytestGame, restoreGame: restorePlaytestGame, replayGame: replayPlaytestGame }
installBootstrapContent(realContent)
export const gameEngineModule = { createGame, restoreGame, replayGame }
