/**
 * Game creation, restore/replay and the engine module — extracted from `engine.ts`.
 *
 * Data and pure helpers only; no Engine instance is involved.
 */
import { type NewGameOptions, type CreateGameResult, type HeroClass, type ActorState, type ContentId, type Mutable, type HeroState, type ItemState, type MobState, type WorldState, CONTRACT_VERSION, type SaveEnvelope, type ReplayResult, REPLAY_FORMAT, type GameEngineModule } from './contracts'
import { requireRule, isRecord, isSeed, clone, validateSave, RuleError, canonical } from './validation'
import { clampChallengeMask, challengeStateComponent, CHAMPION_MOBS_TO_CHAMPION_INITIAL } from './challenges'
import { needDependencies, resolveBonesDescriptors, errorResult, envelope, registry } from './engine-save'
import { GameRandom } from './random'
import { testScenario, buildTestScenarioFloor, type TestScenarioDefinition } from './test-scenarios'
import { type GeneratedFloor } from './engine-constants'
import { type EngineDependencies, championStateComponent, Engine } from './engine'
import { createSurvivalState, survivalComponents, SURVIVAL_CODEC_IDS } from './survival'
import { type ItemDefinition } from './content'
import { runBadgeComponent } from './badge-triggers'
import { emptyJournalState, journalComponent, journalStateFromProfilePages, markLoreDocumentDropped, type JournalState } from './journal-state'
import { emptyQuickslots } from './quickslot'
import { emptyNotesState, notesComponent } from './notes'

export function createGame(options: NewGameOptions): CreateGameResult {
  try {
    requireRule(isRecord(options) && isSeed(options.seed) && typeof options.runId === 'string' && options.runId.length > 0 && (['warrior', 'duelist', 'rogue', 'mage', 'huntress', 'cleric'] as string[]).includes(options.heroClass) && typeof options.developer === 'boolean', 'invalid-command', 'Invalid new-game options')
    requireRule(options.challengesMask === undefined || (Number.isSafeInteger(options.challengesMask) && options.challengesMask >= 0), 'invalid-command', 'challengesMask must be a non-negative integer')
    requireRule(options.journalPages === undefined || (Array.isArray(options.journalPages) && options.journalPages.every(page => typeof page === 'string' && page.length > 0 && page.length <= 64)), 'invalid-command', 'journalPages must be an array of non-empty page ids')
    // `Dungeon.init`: `challenges = SPDSettings.challenges()` (clamped 0..511).
    const challengesMask = clampChallengeMask(options.challengesMask ?? 0)
    const dep = needDependencies()
    requireRule(dep.creationBlockers.length === 0, 'unimplemented', dep.creationBlockers.join('; '))
    const random = new GameRandom({ seedSource: () => options.seed })
    random.pushGenerator(options.seed)
    // Upstream `Document` page state is install-wide, so floor 1 already sees
    // the browser profile's discovered pages (Guidebook/GuidePage/lore gates).
    let journal = journalStateFromProfilePages(options.journalPages ?? [])
    // \`Level.createItems\` runs on the starting floor too; a matching record is
    // consumed there, so the world must not keep it for a later floor.
    const startBones = options.bones === undefined ? null : resolveBonesDescriptors(dep, options.bones, 1, 0)
    const floor = dep.generateLevel(1, options.seed, random, 2, 1, undefined, challengesMask, startBones, journal)
    // Floor 1 has no world yet, so its one-per-region lore bookkeeping comes
    // back on the floor and is folded into the same initial journal state.
    for (const drop of floor.loreDropped ?? []) journal = markLoreDocumentDropped(journal, drop.document)
    requireRule(dep.validateMap(floor.map), 'unimplemented', 'Generated terrain cache disagrees with grid rules')
    return buildEngineFromFloor({ ...options, challengesMask, ...(startBones ? { bones: undefined } : {}) } as NewGameOptions, floor, random, dep, undefined, journal)
  } catch (error) { return errorResult(error) }
}

/**
 * Manual QA scenarios. They use a fixed map and fixed actors but the same
 * engine world builder, validation, scheduler and save format as normal games.
 * They are not reachable from the normal hero-select flow.
 */
export interface TestScenarioOptions {
  readonly runId: string
  readonly heroClass?: HeroClass
  readonly developer?: boolean
}

export function createTestScenarioGame(id: string, options: TestScenarioOptions): CreateGameResult {
  try {
    requireRule(isRecord(options) && typeof options.runId === 'string' && options.runId.length > 0, 'invalid-command', 'Invalid test-scenario options')
    requireRule(options.heroClass === undefined || (['warrior', 'duelist', 'rogue', 'mage', 'huntress', 'cleric'] as string[]).includes(options.heroClass), 'invalid-command', 'Invalid test-scenario hero class')
    const dep = needDependencies()
    const scenario = testScenario(id)
    const seed = scenario.seed
    const random = new GameRandom({ seedSource: () => seed })
    random.pushGenerator(seed)
    const floor = buildTestScenarioFloor(scenario, dep, random)
    requireRule(dep.validateMap(floor.map), 'unimplemented', 'Test scenario terrain cache disagrees with grid rules')
    return buildEngineFromFloor({ seed, runId: options.runId, heroClass: options.heroClass ?? scenario.heroClass, developer: options.developer ?? true }, floor, random, dep, scenario)
  } catch (error) { return errorResult(error) }
}

export function buildEngineFromFloor(options: NewGameOptions, floor: GeneratedFloor, random: GameRandom, dep: EngineDependencies, extras?: Pick<TestScenarioDefinition, 'startingItems' | 'startingGold' | 'alchemyEnergy'>, journal?: JournalState): CreateGameResult {
  const start = dep.createHero(floor.map.id, floor.entryCell, floor.nextActorId, floor.nextItemSequence, options.heroClass)
  const survival = createSurvivalState({ targetId: start.hero.id, warriorShield: start.actors.some(a => a.typeId === 'buff:warrior-shield') ? {} : null })
  requireRule(survival.ok, 'unimplemented', 'Initial survival state could not be created')
  const survivalActors: ActorState[] = survivalComponents(survival.state).filter(component => !start.actors.some(a => a.components[0]?.typeId === component.typeId)).map((component, index) => ({ id: Math.max(start.nextActorId, floor.nextActorId) + index, typeId: component.typeId.replace('survival:', 'buff:') as ContentId, kind: 'buff', levelId: floor.map.id, time: 0, priority: component.typeId === SURVIVAL_CODEC_IDS.regeneration ? -1 : -30, active: true, components: [component] }))
  const hero = clone(start.hero) as Mutable<HeroState>
  hero.buffIds.push(...survivalActors.map(a => a.id))
  let nextItemSequence = start.nextItemSequence
  const extraItems: ItemState[] = []
  for (const entry of extras?.startingItems ?? []) {
    const definition = dep.definitions.get(entry.typeId) as ItemDefinition | undefined
    const identified = entry.identified ?? true
    const existing = [...start.items, ...extraItems].find(item =>
      definition?.stackable === true
      && item.typeId === entry.typeId
      && item.identified === identified
      && item.location.kind === 'inventory'
      && item.location.ownerId === hero.id
      && item.location.containerId === null,
    ) as Mutable<ItemState> | undefined
    if (existing) {
      existing.quantity += entry.quantity
      continue
    }
    const item = dep.createItem(entry.typeId, `item:${nextItemSequence++}`, { kind: 'inventory', ownerId: hero.id, containerId: null }, entry.quantity, { identified })
    extraItems.push(item)
    hero.inventory.push(item.id)
  }
  // `DemonSpawnerRoom.paint` counts its spawner in `Statistics.spawnersAlive`
  // and marks `spawnRecorded`; the engine owns Statistics, so it does the same
  // book-keeping for any floor it starts on (test scenarios and save restores
  // included).
  const generatedSpawners = floor.mobs.filter(mob => mob.typeId === 'mob:demon-spawner')
  for (const spawner of generatedSpawners) (spawner as Mutable<MobState>).demonSpawnerSpawnRecorded = true
  const world: WorldState = {
    schemaVersion: CONTRACT_VERSION, revision: 0, runId: options.runId, seed: options.seed, currentLevelId: floor.map.id,
    hero, mobs: floor.mobs, actors: [...(floor.actors ?? []), ...start.actors, ...survivalActors], items: [...start.items, ...floor.items, ...extraItems], levels: [floor.map], gold: extras?.startingGold ?? 0,
    phase: { kind: 'awaiting-command' }, quickslots: emptyQuickslots(), ...(options.customSeedText === undefined ? {} : { customSeedText: options.customSeedText }), ...(options.daily === undefined ? {} : { daily: options.daily }), ...(options.dailyReplay === undefined ? {} : { dailyReplay: options.dailyReplay }), ...(options.bones === undefined ? {} : { bones: structuredClone(options.bones) }), statistics: { goldCollected: 0, monstersSlain: 0, itemsCrafted: 0, foodEaten: 0, bossesSlain: 0, deepestFloor: floor.map.depth, piranhasKilled: 0, qualifiedForNoKilling: true, randomVictoryQualified: options.randomizedClass === true, ankhsUsed: 0, spawnersAlive: generatedSpawners.length, bossScores: [0, 0, 0, 0, 0], questScores: [0, 0, 0, 0, 0], floorsExplored: {} }, scheduler: { now: 0, currentActorId: start.hero.id, nextActorId: Math.max(start.nextActorId, floor.nextActorId) + survivalActors.length, actorOrder: [start.hero.id, ...floor.mobs.filter(m => m.active).map(m => m.id), ...start.actors.filter(a => a.active).map(a => a.id), ...survivalActors.map(a => a.id)] },
    random: random.exportState(), developer: { enabled: options.developer, tainted: false, fullVision: false, invulnerable: false }, log: [], systems: [...start.systems, challengeStateComponent(clampChallengeMask(options.challengesMask ?? 0)), championStateComponent(floor.mobsToChampion ?? CHAMPION_MOBS_TO_CHAMPION_INITIAL), runBadgeComponent([]), journalComponent(journal ?? emptyJournalState()), notesComponent(emptyNotesState()), ...(dep.experimental ? [{ typeId: 'engine:experimental' as const, version: 1, data: { label: 'experimental', differences: [...dep.experimental] } }] : []), ...(extras?.alchemyEnergy !== undefined ? [{ typeId: 'engine:alchemy-energy' as const, version: 1, data: { energy: extras.alchemyEnergy } }] : [])],
  }
  const save = envelope(world)
  const mutable = clone(save) as Mutable<SaveEnvelope>
  mutable.payload.nextItemSequence = Math.max(start.nextItemSequence, floor.nextItemSequence, nextItemSequence)
  const engine = new Engine(mutable, dep)
  engine.refreshVision()
  engine.resetInitial()
  validateSave(engine.checkpoint(), registry(dep))
  return { ok: true, engine }
}

export function restoreGame(value: unknown): CreateGameResult {
  try {
    const dep = needDependencies()
    const save = validateSave(value, registry(dep))
    requireRule(!!dep.experimental === save.payload.world.systems.some(c => c.typeId === 'engine:experimental'), 'incompatible-version', 'Experimental saves require the playtest entry point')
    requireRule(save.payload.world.levels.every(l => dep.validateMap(l)), 'invalid-save', 'Terrain flags disagree with grid rules')
    return { ok: true, engine: new Engine(save, dep) }
  } catch (error) { return errorResult(error instanceof RuleError ? error : new RuleError('invalid-save', error instanceof Error ? error.message : 'Malformed save')) }
}

export function replayGame(value: unknown): ReplayResult {
  let sequence = 0
  try {
    requireRule(isRecord(value) && value.format === REPLAY_FORMAT && value.schemaVersion === CONTRACT_VERSION && Array.isArray(value.entries), 'invalid-save', 'Invalid replay envelope')
    const restored = restoreGame(value.initialSave)
    if (!restored.ok) return { ...restored, entrySequence: 0 }
    const engine = restored.engine as Engine
    for (const entry of value.entries) {
      sequence++
      requireRule(isRecord(entry) && entry.sequence === sequence && isRecord(entry.input), 'invalid-save', 'Invalid replay entry')
      const result = entry.input.kind === 'command' ? engine.dispatch(entry.input.command) : entry.input.kind === 'acknowledge' ? engine.acknowledge(entry.input.token) : null
      requireRule(result, 'invalid-save', 'Invalid replay input kind')
      requireRule(result.ok === entry.ok && (result.ok ? null : result.error.code) === entry.errorCode && result.state.revision === entry.revision && canonical(engine.checkpoint().payload) === entry.stateDigest, 'replay-diverged', `Replay differs at entry ${sequence}`)
    }
    return { ok: true, state: engine.snapshot() }
  } catch (error) { return { ...errorResult(error), entrySequence: sequence } }
}

export const gameEngineModule: GameEngineModule = { createGame, restoreGame, replayGame }
