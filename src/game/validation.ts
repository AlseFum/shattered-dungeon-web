import { CONTRACT_VERSION, SAVE_FORMAT, UPSTREAM_COMMIT, type ComponentState, type GameError, type JsonObject, type MapState, type SaveEnvelope } from './contracts'
import { readSurvivalState, isSurvivalComponent } from './survival'
import { levelAddressKey } from './level-address'
import { terrainFlags, TerrainFlag } from './terrain'
import { LAST_LEVEL_DEPTH, LAST_LEVEL_LOWER_BLOCK_START_CELL, LAST_LEVEL_TYPE_ID } from './last-level'
import { validateSacrificialFireState } from './sacrificial-fire'
import { LOST_INVENTORY_COMPONENT_ID } from './ankh'
import { JOURNAL_COMPONENT_ID } from './journal-state'
import { NOTES_COMPONENT_ID } from './notes'
import { validatePinCushionState } from './pin-cushion'
import { isValidQuickslots } from './quickslot'
export const ENGINE_VERSION = 'astra-headless-1'
export const CONTENT_VERSION = 'sewers-port-1'
export class RuleError extends Error {
  constructor(readonly code: GameError['code'], message: string, readonly details: JsonObject = {}) { super(message) }
  toJSON(): GameError { return { code: this.code, message: this.message, details: this.details } }
}
export function requireRule(test: unknown, code: GameError['code'], message: string): asserts test {
  if (!test) throw new RuleError(code, message)
}
export function clone<T>(value: T): T { return structuredClone(value) }
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`
}
export function isRecord(value: unknown): value is Record<string, any> { return typeof value === 'object' && value !== null && !Array.isArray(value) }
export function isSeed(value: unknown): value is string {
  return typeof value === 'string' && /^(0|-?[1-9]\d*)$/.test(value) && value.length <= 20 && BigInt(value) >= -(1n << 63n) && BigInt(value) < (1n << 63n)
}
const uint = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0
const positive = (v: unknown): v is number => uint(v) && v > 0
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const bools = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(x => typeof x === 'boolean')

/**
 * Validate the two flag maps that `LastLevel` overrides after the generic
 * `Level.buildFlagMaps()` pass. They intentionally disagree with terrain:
 *
 * - every chasm is solid/unpassable even though `Terrain.CHASM` is not SOLID;
 * - every cell after `(height-ROOM_TOP+2)*width` (896) is solid/unpassable
 *   even though rows 56..63 are painted EMPTY/ENTRANCE;
 * - the border override still applies.
 *
 * `water` and `pit` stay terrain-derived. Runtime `updateCellFlags` mutations
 * are not checked because they are not part of map generation.
 */
export function validateLastLevelMap(map: MapState): boolean {
  if (map.typeId !== LAST_LEVEL_TYPE_ID || map.depth !== LAST_LEVEL_DEPTH || map.width !== 16 || map.height !== 64) return false
  const width = map.width
  const length = width * map.height
  if (map.terrain.length !== length || map.passable.length !== length || map.solid.length !== length || map.water.length !== length || map.pit.length !== length) return false
  for (let cell = 0; cell < length; cell++) {
    const flags = terrainFlags(map.terrain[cell]!)
    const border = cell < width || cell >= length - width || cell % width === 0 || cell % width === width - 1
    const pit = (flags & TerrainFlag.PIT) !== 0
    const forcedSolid = pit || cell > LAST_LEVEL_LOWER_BLOCK_START_CELL
    const passable = !border && !forcedSolid && (flags & TerrainFlag.PASSABLE) !== 0
    const solid = border || forcedSolid || (flags & TerrainFlag.SOLID) !== 0
    if (map.passable[cell] !== passable || map.solid[cell] !== solid) return false
    if (map.water[cell] !== ((flags & TerrainFlag.LIQUID) !== 0) || map.pit[cell] !== pit) return false
  }
  return true
}
export type CodecValidator = (component: ComponentState) => boolean
export interface ValidationRegistry {
  contentIds: ReadonlySet<string>
  validateComponent: CodecValidator
}
export function validateSave(value: unknown, registry: ValidationRegistry): SaveEnvelope {
  const check: (condition: unknown, message: string) => asserts condition = (condition, message) => requireRule(condition, 'invalid-save', message)
  // Traverse before casts: rejects cycles, undefined, non-finite and prototype-bearing objects.
  const seen = new Set<object>()
  function json(v: unknown): void {
    if (v === null || typeof v === 'string' || typeof v === 'boolean' || finite(v)) return
    check(typeof v === 'object' && v !== null, 'Non-JSON save value')
    const o = v as object
    check(!seen.has(o), 'Cyclic save')
    check(Array.isArray(o) || Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null, 'Non-JSON object')
    seen.add(o); for (const child of Object.values(o)) json(child); seen.delete(o)
  }
  json(value)
  check(isRecord(value), 'Save must be an object')
  const s = value as Record<string, any>
  requireRule(s.format === SAVE_FORMAT && s.schemaVersion === CONTRACT_VERSION && s.upstreamCommit === UPSTREAM_COMMIT && s.engineVersion === ENGINE_VERSION && s.contentVersion === CONTENT_VERSION, 'incompatible-version', 'Save version/content mismatch')
  check(isRecord(s.payload), 'Missing payload')
  const p = s.payload
  check(isRecord(p.world), 'Missing world')
  const w = p.world
  check(w.schemaVersion === CONTRACT_VERSION && uint(w.revision) && text(w.runId) && w.runId === s.runId && isSeed(w.seed), 'Invalid world identity')
  for (const key of ['nextEventSequence', 'nextRequestSequence', 'nextItemSequence', 'nextLogSequence']) check(positive(p[key]), `Invalid ${key}`)
  check(Array.isArray(p.acceptedCommandIds) && p.acceptedCommandIds.every(text) && new Set(p.acceptedCommandIds).size === p.acceptedCommandIds.length, 'Invalid command deduplication')
  for (const key of ['mobs', 'actors', 'items', 'levels', 'log', 'systems']) check(Array.isArray(w[key]), `Missing ${key}`)
  check(isRecord(w.hero) && w.hero.kind === 'hero' && ['warrior', 'duelist', 'rogue', 'mage', 'huntress', 'cleric'].includes(String(w.hero.heroClass)), 'Invalid hero')
  check(w.hero.berrySeedCounter === undefined || uint(w.hero.berrySeedCounter), 'Invalid berry seed counter')
  // Optional Statistics fields ported for the Amulet/Ascension batch. Older
  // saves omit them; when present they use the upstream bundle types.
  if (w.statistics !== undefined) {
    check(isRecord(w.statistics), 'Invalid statistics')
    for (const key of ['amuletObtained', 'ascended', 'gameWon', 'qualifiedForBossRemainsBadge', 'bossRemainsBadgeEarned', 'bossChallengeQualified', 'qualifiedForNoKilling', 'completedWithNoKilling', 'unlockedCleric', 'randomVictoryQualified']) {
      check(w.statistics[key] === undefined || typeof w.statistics[key] === 'boolean', `Invalid statistics.${key}`)
    }
    check(w.statistics.highestAscent === undefined
      || (uint(w.statistics.highestAscent) && w.statistics.highestAscent <= 25),
    'Invalid statistics.highestAscent')
    check(w.statistics.hazardAssistedKills === undefined || uint(w.statistics.hazardAssistedKills), 'Invalid statistics.hazardAssistedKills')
    check(w.statistics.piranhasKilled === undefined || uint(w.statistics.piranhasKilled),
      'Invalid statistics.piranhasKilled')
    check(w.statistics.maxCombo === undefined || uint(w.statistics.maxCombo), 'Invalid statistics.maxCombo')
    check(w.statistics.boughtBags === undefined || (Array.isArray(w.statistics.boughtBags) && w.statistics.boughtBags.every((id: unknown) => text(id))), 'Invalid statistics.boughtBags')
    check(w.statistics.bossChallengeFailed === undefined || (isRecord(w.statistics.bossChallengeFailed)
      && Object.entries(w.statistics.bossChallengeFailed).every(([key, value]) => ['5', '10', '15', '20', '25'].includes(key) && typeof value === 'boolean')),
    'Invalid statistics.bossChallengeFailed')
    check(w.statistics.spawnersAlive === undefined
      || (uint(w.statistics.spawnersAlive) && w.statistics.spawnersAlive <= 4),
    'Invalid statistics.spawnersAlive')
    // `Statistics.questScores` is a five-int array; penalties may make slots negative.
    check(w.statistics.questScores === undefined || (Array.isArray(w.statistics.questScores)
      && w.statistics.questScores.length === 5
      && w.statistics.questScores.every((score: unknown) => Number.isSafeInteger(score))),
    'Invalid statistics.questScores')
    // `Statistics.bossScores` is a five-int array; hazards may make slots negative.
    check(w.statistics.bossScores === undefined || (Array.isArray(w.statistics.bossScores)
      && w.statistics.bossScores.length === 5
      && w.statistics.bossScores.every((score: unknown) => Number.isSafeInteger(score))),
    'Invalid statistics.bossScores')
    // `Statistics.floorsExplored`: SparseArray<Float> keyed by depth, values are
    // `levelExplorePercent` (0/0.2/0.5/1).
    check(w.statistics.floorsExplored === undefined || (isRecord(w.statistics.floorsExplored)
      && Object.entries(w.statistics.floorsExplored).every(([key, value]) =>
        /^([1-9]|1[0-9]|2[0-6])$/.test(key) && typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1)),
    'Invalid statistics.floorsExplored')
  }
  // `Bones.dat` record: depth/branch/heroClass plus at most one stored item.
  const validBones = (value: unknown): boolean => {
    if (!isRecord(value)) return false
    if (!uint(value.depth) || value.depth > 26 || !(value.branch === 0 || value.branch === 1) || !text(value.heroClass)) return false
    if (value.item === null) return true
    const item = value.item
    if (!isRecord(item) || !text(item.typeId) || !positive(item.quantity) || item.quantity > 16 || !uint(item.level)) return false
    return ['cursed', 'cursedKnown', 'levelKnown'].every(key => item[key] === undefined || typeof item[key] === 'boolean')
  }
  check(w.customSeedText === undefined || (typeof w.customSeedText === 'string' && w.customSeedText.length <= 64), 'Invalid custom seed text')
  check(w.deathCause === undefined || (typeof w.deathCause === 'string' && w.deathCause.length <= 64), 'Invalid death cause')
  check(w.daily === undefined || typeof w.daily === 'boolean', 'Invalid daily flag')
  check(w.dailyReplay === undefined || typeof w.dailyReplay === 'boolean', 'Invalid daily replay flag')
  check(w.bones === undefined || validBones(w.bones), 'Invalid bones record')
  check(w.bonesLeave === undefined || validBones(w.bonesLeave), 'Invalid bones leave record')
  const components = (v: unknown) => {
    check(Array.isArray(v), 'Missing components')
    for (const c of v as any[]) check(isRecord(c) && text(c.typeId) && positive(c.version) && isRecord(c.data) && registry.validateComponent(c as ComponentState), 'Unknown or invalid component codec')
  }
  components(w.systems)
  // The unblessed-ankh LostInventory slice is a single world-level codec.
  check((w.systems as ComponentState[]).filter(c => c.typeId === LOST_INVENTORY_COMPONENT_ID).length <= 1, 'Duplicate lost inventory codec')
  // `journal/Document` page states are one world-level codec per save.
  check((w.systems as ComponentState[]).filter(c => c.typeId === JOURNAL_COMPONENT_ID).length <= 1, 'Duplicate journal codec')
  // `journal/Notes` landmark records are one world-level codec per save.
  check((w.systems as ComponentState[]).filter(c => c.typeId === NOTES_COMPONENT_ID).length <= 1, 'Duplicate notes codec')
  const levels = new Map<string, any>()
  const levelAddresses = new Set<number>()
  const transitionTypes = ['surface', 'regular-entrance', 'regular-exit', 'branch-entrance', 'branch-exit']
  for (const l of w.levels) {
    check(isRecord(l) && text(l.id) && !levels.has(l.id) && registry.contentIds.has(l.typeId), 'Invalid level identity')
    check(positive(l.width) && positive(l.height) && l.width * l.height <= 1000000 && positive(l.depth) && l.depth <= 26
      && (l.branch === 0 || (l.branch === 1 && ((l.typeId === 'level:mining' && l.depth >= 11 && l.depth <= 14) || (l.typeId === 'level:vault' && l.depth >= 16 && l.depth <= 19)))), 'Invalid level dimensions/depth')
    const address = levelAddressKey({ depth: l.depth, branch: l.branch })
    check(!levelAddresses.has(address), 'Duplicate level depth/branch')
    levelAddresses.add(address)
    const size = l.width * l.height
    check(Array.isArray(l.terrain) && l.terrain.length === size && l.terrain.every(uint), 'Invalid terrain')
    for (const key of ['passable', 'solid', 'water', 'pit', 'heroFov', 'visited', 'mapped']) check(bools(l[key], size), `Invalid ${key}`)
    if (l.discoverable !== undefined) check(bools(l.discoverable, size), 'Invalid discoverable')
    // LastLevel deliberately overrides passable/solid after buildFlagMaps;
    // validate those exact rules instead of re-deriving flags from terrain.
    if (l.typeId === LAST_LEVEL_TYPE_ID) {
      check(l.depth === LAST_LEVEL_DEPTH && validateLastLevelMap(l as MapState), 'Invalid LastLevel flags')
    }
    check(typeof l.locked === 'boolean' && Array.isArray(l.heaps) && Array.isArray(l.mobIds) && Array.isArray(l.transitions), 'Invalid level collections')
    if (l.hazards !== undefined) {
      check(Array.isArray(l.hazards) && l.hazards.every((h: any) => {
        if (!isRecord(h) || !positive(h.id) || !['toxic-gas', 'web', 'fire', 'freezing', 'paralytic-gas', 'electricity', 'confusion-gas', 'corrosive-gas', 'smoke-screen', 'regrowth', 'storm-cloud', 'blizzard', 'inferno', 'stench-gas', 'vault-flame', 'sacrificial-fire', 'hallowed-terrain'].includes(h.kind) || h.levelId !== l.id) return false
        if (!Array.isArray(h.cells) || !h.cells.every((c: unknown) => uint(c) && c < size) || !(uint(h.turns) && h.turns > 0) || !finite(h.lastTick)) return false
        const volumeKind = ['toxic-gas', 'fire', 'freezing', 'paralytic-gas', 'electricity', 'confusion-gas', 'corrosive-gas', 'smoke-screen', 'regrowth', 'storm-cloud', 'blizzard', 'inferno', 'stench-gas', 'vault-flame', 'sacrificial-fire', 'hallowed-terrain'].includes(h.kind)
        if (!volumeKind) return h.intensity === undefined
        // Gas saves before the volume port omit intensity and tick by `turns`.
        if (h.intensity === undefined) return h.kind !== 'fire' && h.kind !== 'freezing' && h.kind !== 'regrowth' && h.kind !== 'sacrificial-fire'
        if (!Array.isArray(h.intensity) || h.intensity.length !== h.cells.length) return false
        if (h.kind === 'sacrificial-fire') {
          return h.intensity.every((value: unknown) => uint(value) && value > 0)
            && validateSacrificialFireState(h.sacrificialFire)
        }
        if (h.corrosiveSource !== undefined && typeof h.corrosiveSource !== 'string') return false
        if (h.kind === 'vault-flame') {
          if (!h.intensity.every((value: unknown) => uint(value))) return false
          const aligned = (values: unknown): values is number[] => Array.isArray(values) && values.length === h.cells.length
          return aligned(h.vaultFlameCooldowns) && h.vaultFlameCooldowns.every((value: unknown) => uint(value))
            && aligned(h.vaultFlameAfter) && h.vaultFlameAfter.every((value: unknown) => Number.isSafeInteger(value) && Number(value) >= -1)
            && aligned(h.vaultFlameTriggers) && h.vaultFlameTriggers.every((value: unknown) => uint(value))
        }
        return h.intensity.every((value: unknown) => uint(value) && value > 0)
      }), 'Invalid hazards')
    }
    const transitions = new Set<string>()
    for (const t of l.transitions) {
      check(isRecord(t) && text(t.id) && !transitions.has(t.id) && Array.isArray(t.cells) && t.cells.every((c: unknown) => uint(c) && c < size) && uint(t.destinationDepth) && uint(t.destinationBranch) && ['entrance', 'exit', 'branch'].includes(t.kind) && (t.destinationCell === null || uint(t.destinationCell)), 'Invalid transition')
      check(t.cells.length > 0 && new Set(t.cells).size === t.cells.length, 'Invalid transition cells')
      if (t.centerCell !== undefined) check(uint(t.centerCell) && t.cells.includes(t.centerCell), 'Invalid transition center')
      if (t.type !== undefined) {
        check(transitionTypes.includes(t.type), 'Invalid transition type')
        const kind = t.type === 'regular-exit' ? 'exit' : t.type.startsWith('branch-') ? 'branch' : 'entrance'
        check(t.kind === kind && (t.type !== 'surface' || (t.destinationDepth === 0 && t.destinationBranch === 0)), 'Transition type/kind disagree')
      }
      if (t.destinationType !== undefined) {
        check(t.destinationType === null || transitionTypes.includes(t.destinationType), 'Invalid transition destination type')
        check(t.destinationDepth === 0 ? t.destinationType === null : t.destinationType !== null && t.destinationType !== 'surface', 'Invalid transition destination anchor')
      }
      transitions.add(t.id)
    }
    components(l.components)
    // The `engine:boss-arena` codec only knows the largest generated boss
    // layout (33x42 = 1386) because the component carries no dimensions. Its
    // cell groups are map indices, so a small boss map (e.g. the 15x48 city
    // castle) must also reject cells past its own size here, where the owning
    // level is known.
    for (const c of l.components) {
      if (c.typeId !== 'engine:boss-arena') continue
      for (const key of ['gateCells', 'doorCells', 'throneCells', 'portalCells']) {
        check(Array.isArray(c.data[key]) && c.data[key].every((cell: unknown) => uint(cell) && cell < size), 'Invalid boss arena cell')
      }
    }
    levels.set(l.id, l)
  }
  check(levels.has(w.currentLevelId), 'Missing current level')
  const actors = new Map<number, any>()
  for (const a of [w.hero, ...w.mobs, ...w.actors]) {
    check(isRecord(a) && positive(a.id) && !actors.has(a.id) && registry.contentIds.has(a.typeId), 'Invalid/duplicate actor')
    check(finite(a.time) && Math.fround(a.time) === a.time && Number.isInteger(a.priority) && typeof a.active === 'boolean' && (a.levelId === null || levels.has(a.levelId)), 'Invalid actor state')
    components(a.components); actors.set(a.id, a)
    if (a.kind === 'hero' || a.kind === 'mob') {
      const l = levels.get(a.levelId)
      check(l && uint(a.pos) && a.pos < l.terrain.length && uint(a.previousPos) && a.previousPos < l.terrain.length && uint(a.hp) && positive(a.ht) && a.hp <= a.ht && uint(a.shielding), 'Invalid character')
      check(Array.isArray(a.buffIds) && bools(a.fieldOfView, l.terrain.length) && ['ally', 'neutral', 'enemy'].includes(a.alignment), 'Invalid character links/FOV')
      for (const k of ['flying', 'rooted']) check(typeof a[k] === 'boolean', 'Invalid character flag')
      for (const k of ['paralysed', 'invisible']) check(uint(a[k]), 'Invalid status counter')
      if (a.cleanseTurns !== undefined) check(uint(a.cleanseTurns), 'Invalid cleanse counter')
    }
  }
  const respawnerOwners = new Set<string>()
  for (const a of actors.values()) {
    const entries = a.components.filter((c: any) => c.typeId === 'engine:mining-respawner')
    if (a.kind !== 'respawner' && a.typeId !== 'actor:mining-respawner' && entries.length === 0) continue
    const c = entries[0], map = levels.get(a.levelId)
    check(a.kind === 'respawner' && a.typeId === 'actor:mining-respawner' && a.priority === -30 && entries.length === 1 && map?.typeId === 'level:mining' && map.branch === 1 && c.data.ownerLevelId === a.levelId && !respawnerOwners.has(a.levelId), 'Invalid mining respawner owner')
    check(a.active === (a.levelId === w.currentLevelId) && (!a.active || c.data.initialized === true), 'Invalid mining respawner lifecycle')
    const rooms = c.data.rooms
    const allowed = ['MineEntrance', 'MineSmallRoom', 'MineLargeRoom', 'MineGiantRoom', 'MineSecretRoom', 'ConnectionRoom', 'TunnelRoom']
    check(rooms.every((r: any) => allowed.includes(r.type) && uint(r.left) && uint(r.top) && r.right < map.width && r.bottom < map.height && r.right - r.left >= 2 && r.bottom - r.top >= 2) && rooms.filter((r: any) => r.type === 'MineEntrance').length === 1, 'Invalid mining respawner rooms')
    respawnerOwners.add(a.levelId)
  }
  const occupied = new Set<string>()
  for (const a of actors.values()) {
    if ((a.kind === 'hero' || a.kind === 'mob') && a.hp > 0) {
      const key = `${a.levelId}:${a.pos}`; check(!occupied.has(key), 'Characters overlap'); occupied.add(key)
    }
    for (const c of a.components) if (c.typeId === 'engine:gnoll-rockfall') {
      const owner = actors.get(c.data.targetId)
      const map = levels.get(a.levelId)
      check(a.kind === 'buff' && owner?.kind === 'mob' && ['mob:gnoll-sapper', 'mob:gnoll-geomancer'].includes(owner.typeId) && a.levelId === owner.levelId && (!a.active || (owner.active && owner.buffIds.includes(a.id))) && map && Array.isArray(c.data.cells) && new Set(c.data.cells).size === c.data.cells.length && c.data.cells.every((cell: unknown) => uint(cell) && cell < map.terrain.length), 'Invalid GnollSapper delayed rockfall')
    }
    for (const c of a.components) if (c.typeId === 'engine:healing' || c.typeId === 'engine:bleeding' || c.typeId === 'engine:ooze' || c.typeId === 'engine:aqua-healing' || c.typeId === 'engine:arcane-armor' || c.typeId === 'engine:feather-fall' || c.typeId === 'engine:ht-boost' || isSurvivalComponent(c)) {
      const target = actors.get(c.data.targetId)
      check(a.kind === 'buff' && target && (!a.active || (target.buffIds.includes(a.id) && a.levelId === target.levelId)), 'Buff target reference mismatch')
    }
  }
  check(w.mobs.every((m: any) => m.kind === 'mob') && w.actors.every((a: any) => !['hero', 'mob'].includes(a.kind)), 'Actor collection mismatch')
  const h = w.hero
  const survival = readSurvivalState(h.id, w.actors.filter((a: any) => a.active).flatMap((a: any) => a.components))
  check(survival.ok, 'Missing or duplicated hero survival codecs')
  check(h.levelId === w.currentLevelId && positive(h.level) && h.level <= 30 && uint(h.experience) && positive(h.strength) && typeof h.ready === 'boolean' && Array.isArray(h.inventory) && isRecord(h.equipment), 'Invalid hero progress')
  for (const key of ['mindVision', 'purityTurns', 'levitating', 'hallowedFurrow']) {
    if (h[key] !== undefined) check(uint(h[key]), `Invalid ${key} counter`)
  }
  if (h.disguise !== undefined) check(isRecord(h.disguise) && ['warrior', 'duelist', 'rogue', 'mage', 'huntress', 'cleric'].includes(String(h.disguise.heroClass)) && uint(h.disguise.turns), 'Invalid hero disguise')
  if (h.gravityChaos !== undefined) {
    check(isRecord(h.gravityChaos) && uint(h.gravityChaos.left) && typeof h.gravityChaos.positiveOnly === 'boolean'
      && uint(h.gravityChaos.idx) && h.gravityChaos.idx < 8 && Array.isArray(h.gravityChaos.blockedIds)
      && h.gravityChaos.blockedIds.every((id: unknown) => uint(id)) && uint(h.gravityChaos.delay), 'Invalid GravityChaos state')
  }
  if (h.superNova !== undefined) {
    const level = levels.get(h.levelId)
    check(isRecord(h.superNova) && uint(h.superNova.pos) && h.superNova.pos < level.terrain.length
      && uint(h.superNova.depth) && uint(h.superNova.branch) && Number.isSafeInteger(h.superNova.turnsLeft)
      && typeof h.superNova.harmsAllies === 'boolean', 'Invalid SuperNova state')
  }
  if (h.delayedPit !== undefined) {
    const level = levels.get(h.levelId)
    check(isRecord(h.delayedPit) && Array.isArray(h.delayedPit.positions)
      && h.delayedPit.positions.every((cell: unknown) => uint(cell) && Number(cell) < level.terrain.length)
      && uint(h.delayedPit.depth) && uint(h.delayedPit.branch) && typeof h.delayedPit.ignoreAllies === 'boolean', 'Invalid delayed pit state')
  }
  // `TalismanOfForesight.CharAwareness` / `HeapAwareness` buffs. Upstream keeps
  // them as actor buffs; the Web slice stores the buff duration and payload on
  // the hero. A heat/awareness entry refers to the char or heap cell it senses,
  // and a heap entry may belong to another floor (depth/branch are checked when
  // it is applied, not when it is saved).
  if (h.charAwareness !== undefined) {
    check(Array.isArray(h.charAwareness) && h.charAwareness.every((entry: unknown) => isRecord(entry) && positive(entry.charId) && finite(entry.turns) && entry.turns > 0), 'Invalid char awareness')
  }
  if (h.heapAwareness !== undefined) {
    check(Array.isArray(h.heapAwareness) && h.heapAwareness.every((entry: unknown) => isRecord(entry) && uint(entry.pos) && uint(entry.depth) && uint(entry.branch) && finite(entry.turns) && entry.turns > 0), 'Invalid heap awareness')
  }
  for (const a of actors.values()) {
    if (a.buffIds) check(a.buffIds.every((id: unknown) => actors.get(id as number)?.kind === 'buff') && new Set(a.buffIds).size === a.buffIds.length, 'Invalid buff reference')
    // `Mob.maxLvl` is a level threshold, not a count: Pylon and boss minions set
    // it to -2 so they never grant EXP, so any safe integer is a valid value.
    if (a.kind === 'mob') check(['sleeping','wandering','investigating','hunting','fleeing','passive'].includes(a.ai) && (a.enemyId === null || actors.has(a.enemyId)) && (a.target === null || (uint(a.target) && a.target < levels.get(a.levelId).terrain.length)) && uint(a.experience) && Number.isSafeInteger(a.maxLevel) && typeof a.enemySeen === 'boolean' && typeof a.alerted === 'boolean' && (a.goo === null || (isRecord(a.goo) && uint(a.goo.pumpedUp) && a.goo.pumpedUp <= 2 && positive(a.goo.healInc)))
        && (a.lastDamageByHero === undefined || typeof a.lastDamageByHero === 'boolean')
        && (a.greatCrabMoving === undefined || uint(a.greatCrabMoving))
        && (a.seenNotifyCooldown === undefined || Number.isSafeInteger(a.seenNotifyCooldown))
        && (a.gnollTricksterCombo === undefined || uint(a.gnollTricksterCombo))
        && (a.newbornTargetingPos === undefined || a.newbornTargetingPos === null || uint(a.newbornTargetingPos))
        && (a.levitationTurns === undefined || uint(a.levitationTurns))
        && (a.levitationWasFlying === undefined || typeof a.levitationWasFlying === 'boolean'), 'Invalid mob AI')
  }
  for (const mob of w.mobs) {
    check(mob.gnollGeomancerHits === undefined || uint(mob.gnollGeomancerHits), 'Invalid GnollGeomancer hits')
    check(mob.gnollGeomancerAbilityCooldown === undefined || Number.isSafeInteger(mob.gnollGeomancerAbilityCooldown), 'Invalid GnollGeomancer cooldown')
    check(mob.gnollGeomancerRockArmor === undefined || uint(mob.gnollGeomancerRockArmor), 'Invalid GnollGeomancer RockArmor')
    check(mob.gnollGeomancerSapperId === undefined || mob.gnollGeomancerSapperId === null || positive(mob.gnollGeomancerSapperId), 'Invalid GnollGeomancer sapper id')
    check(mob.gnollGeomancerLastAbilityWasRockfall === undefined || typeof mob.gnollGeomancerLastAbilityWasRockfall === 'boolean', 'Invalid GnollGeomancer last ability')
    for (const key of ['gnollGeomancerSapperSpawns', 'gnollGeomancerThrowingRocksFromPos']) check(mob[key] === undefined || (Array.isArray(mob[key]) && mob[key].length === 3 && mob[key].every((cell: unknown) => Number.isSafeInteger(cell) && Number(cell) >= -1 && Number(cell) < levels.get(mob.levelId).terrain.length)), `Invalid ${key}`)
    check(mob.gnollGeomancerThrowingRockToPos === undefined || (Number.isSafeInteger(mob.gnollGeomancerThrowingRockToPos) && mob.gnollGeomancerThrowingRockToPos >= -1 && mob.gnollGeomancerThrowingRockToPos < levels.get(mob.levelId).terrain.length), 'Invalid GnollGeomancer throw target')
    if (mob.typeId === 'mob:gnoll-geomancer') {
      check(mob.gnollGeomancerRockArmor !== undefined && mob.gnollGeomancerRockArmor <= mob.shielding, 'GnollGeomancer RockArmor exceeds shielding')
      check((mob.gnollGeomancerThrowingRocksFromPos !== undefined) === ((mob.gnollGeomancerThrowingRockToPos ?? -1) !== -1), 'Invalid GnollGeomancer queued throw')
    }
    check(mob.crystalSpireHits === undefined || uint(mob.crystalSpireHits), 'Invalid CrystalSpire hits')
    check(mob.crystalSpireCooldown === undefined || finite(mob.crystalSpireCooldown), 'Invalid CrystalSpire cooldown')
    check(mob.crystalSpireVariant === undefined || ['blue', 'green', 'red'].includes(mob.crystalSpireVariant), 'Invalid CrystalSpire variant')
    check(mob.crystalSpireTargetedCells === undefined || (Array.isArray(mob.crystalSpireTargetedCells) && mob.crystalSpireTargetedCells.length <= 3 && mob.crystalSpireTargetedCells.every((wave: unknown) => Array.isArray(wave) && new Set(wave).size === wave.length && wave.every((cell: unknown) => uint(cell) && Number(cell) < levels.get(mob.levelId).terrain.length))), 'Invalid CrystalSpire targets')
    check(mob.crystalWispVariant === undefined || ['blue', 'green', 'red'].includes(mob.crystalWispVariant), 'Invalid CrystalWisp variant')
    check(mob.crystalGuardianRecovering === undefined || typeof mob.crystalGuardianRecovering === 'boolean', 'Invalid CrystalGuardian recovery')
    check(mob.crystalGuardianVariant === undefined || ['blue', 'green', 'red'].includes(mob.crystalGuardianVariant), 'Invalid CrystalGuardian variant')
    // Like Actor.findById upstream, unresolved/dead links are legal and inactive.
    check(mob.gnollGuardSapperId === undefined || mob.gnollGuardSapperId === null || positive(mob.gnollGuardSapperId), 'Invalid GnollGuard sapper id')
    check(mob.gnollSapperPartnerId === undefined || mob.gnollSapperPartnerId === null || positive(mob.gnollSapperPartnerId), 'Invalid GnollSapper partner id')
    check(mob.gnollSapperAbilityCooldown === undefined || Number.isSafeInteger(mob.gnollSapperAbilityCooldown), 'Invalid GnollSapper cooldown')
    check(mob.gnollSapperLastAbilityWasRockfall === undefined || typeof mob.gnollSapperLastAbilityWasRockfall === 'boolean', 'Invalid GnollSapper last ability')
    for (const key of ['gnollSapperSpawnPos', 'gnollSapperThrowingRockFromPos', 'gnollSapperThrowingRockToPos']) check(mob[key] === undefined || (Number.isSafeInteger(mob[key]) && mob[key] >= (key === 'gnollSapperSpawnPos' ? 0 : -1) && mob[key] < levels.get(mob.levelId).terrain.length), `Invalid ${key}`)
    if (mob.typeId === 'mob:gnoll-sapper') check(((mob.gnollSapperThrowingRockFromPos ?? -1) === -1) === ((mob.gnollSapperThrowingRockToPos ?? -1) === -1), 'Invalid GnollSapper queued throw')
    for (const key of ['demonSpawnerCooldown', 'ripperLeapCooldown']) {
      check(mob[key] === undefined || finite(mob[key]), `Invalid ${key}`)
    }
    check(mob.hazardAssistUntil === undefined || (finite(mob.hazardAssistUntil) && mob.hazardAssistUntil >= 0), 'Invalid hazard assist expiration')
    check(mob.recentAttackerIds === undefined || (Array.isArray(mob.recentAttackerIds)
      && mob.recentAttackerIds.length <= 8 && mob.recentAttackerIds.every((id: unknown) => uint(id))),
    'Invalid recent attacker list')
    check(mob.spinnerLastEnemyPos === undefined || uint(mob.spinnerLastEnemyPos), 'Invalid spinner enemy position')
    check(mob.corruptingTracker === undefined || typeof mob.corruptingTracker === 'boolean', 'Invalid corrupting tracker')
    check(mob.corruptingPowerMulti === undefined || (typeof mob.corruptingPowerMulti === 'number' && Number.isFinite(mob.corruptingPowerMulti) && mob.corruptingPowerMulti >= 1), 'Invalid corrupting power multiplier')
    check(mob.dustWraith === undefined || typeof mob.dustWraith === 'boolean', 'Invalid dust wraith flag')
    check(mob.dustWraithAtkCount === undefined || uint(mob.dustWraithAtkCount), 'Invalid dust wraith attack count')
    check(mob.stealthGameplay === undefined || typeof mob.stealthGameplay === 'boolean', 'Invalid stealth gameplay flag')
    check(mob.stealthWanderPositions === undefined || (Array.isArray(mob.stealthWanderPositions) && mob.stealthWanderPositions.length > 0 && mob.stealthWanderPositions.every((cell: unknown) => uint(cell) && Number(cell) < levels.get(mob.levelId).terrain.length)), 'Invalid stealth patrol positions')
    check(mob.stealthWanderIdx === undefined || (uint(mob.stealthWanderIdx) && (mob.stealthWanderPositions === undefined || mob.stealthWanderIdx < mob.stealthWanderPositions.length)), 'Invalid stealth patrol index')
    check(mob.investigatingTurns === undefined || uint(mob.investigatingTurns), 'Invalid investigating turns')
    check(mob.vaultSentryScanDirs === undefined || (Array.isArray(mob.vaultSentryScanDirs) && mob.vaultSentryScanDirs.length > 0 && mob.vaultSentryScanDirs.every((dir: unknown) => Array.isArray(dir) && dir.length > 0 && dir.every((cell: unknown) => uint(cell) && Number(cell) < levels.get(mob.levelId).terrain.length))), 'Invalid VaultSentry scan directions')
    check(mob.vaultSentryScanDirIdx === undefined || (uint(mob.vaultSentryScanDirIdx) && (mob.vaultSentryScanDirs === undefined || mob.vaultSentryScanDirIdx < mob.vaultSentryScanDirs.length)), 'Invalid VaultSentry scan index')
    check(mob.vaultSentryScanLength === undefined || (finite(mob.vaultSentryScanLength) && mob.vaultSentryScanLength > 0), 'Invalid VaultSentry scan length')
    check(mob.vaultSentryScanWidth === undefined || (finite(mob.vaultSentryScanWidth) && mob.vaultSentryScanWidth > 0), 'Invalid VaultSentry scan width')
    for (const key of ['vaultSentryCooldown', 'vaultSentryAfterScanCooldown', 'vaultSentryScansAfterCooldown', 'vaultSentryScansMade']) {
      check(mob[key] === undefined || uint(mob[key]), `Invalid ${key}`)
    }
    check(mob.vaultSentryRecentZaps === undefined || (Array.isArray(mob.vaultSentryRecentZaps) && mob.vaultSentryRecentZaps.every((id: unknown) => positive(id))), 'Invalid VaultSentry recent zaps')
    check(mob.vaultSentryWarning === undefined || typeof mob.vaultSentryWarning === 'boolean', 'Invalid VaultSentry warning flag')
    check(mob.vaultLaserDirs === undefined || (Array.isArray(mob.vaultLaserDirs) && mob.vaultLaserDirs.length > 0 && mob.vaultLaserDirs.every((cell: unknown) => uint(cell) && Number(cell) < levels.get(mob.levelId).terrain.length)), 'Invalid VaultLaser directions')
    check(mob.vaultLaserDirIdx === undefined || (uint(mob.vaultLaserDirIdx) && (mob.vaultLaserDirs === undefined || mob.vaultLaserDirIdx < mob.vaultLaserDirs.length)), 'Invalid VaultLaser direction index')
    for (const key of ['vaultLaserCooldown', 'vaultLaserAfterShotCooldown', 'vaultLaserShotsAfterCooldown', 'vaultLaserShotsFired']) {
      check(mob[key] === undefined || (finite(mob[key]) && mob[key] >= 0), `Invalid ${key}`)
    }
    check(mob.vaultLaserWarning === undefined || typeof mob.vaultLaserWarning === 'boolean', 'Invalid VaultLaser warning flag')
    check(mob.vaultBossForm === undefined || ['fire', 'frost', 'shock'].includes(mob.vaultBossForm), 'Invalid VaultBoss form')
    check(mob.vaultBossFormChances === undefined || (Array.isArray(mob.vaultBossFormChances) && mob.vaultBossFormChances.length === 3 && mob.vaultBossFormChances.every((value: unknown) => finite(value) && value >= 0)), 'Invalid VaultBoss form chances')
    for (const key of ['vaultBossEnvCooldown', 'vaultBossSpCooldown', 'vaultBossSpTarget', 'vaultBossLastEnemyPos']) {
      check(mob[key] === undefined || (Number.isSafeInteger(mob[key]) && mob[key] >= -1), `Invalid ${key}`)
    }
    check(mob.vaultBossWeakAnnounced === undefined || typeof mob.vaultBossWeakAnnounced === 'boolean', 'Invalid VaultBoss weak flag')
    check(mob.vaultBossLightningOfs === undefined || (Number.isSafeInteger(mob.vaultBossLightningOfs) && mob.vaultBossLightningOfs >= 0 && mob.vaultBossLightningOfs < 8), 'Invalid VaultBoss lightning offset')
    check(mob.impSeenBefore === undefined || typeof mob.impSeenBefore === 'boolean', 'Invalid Imp seen latch')
    check(mob.bestiarySeen === undefined || typeof mob.bestiarySeen === 'boolean', 'Invalid Bestiary sight latch')
    check(mob.sheepLifespan === undefined || (Number.isSafeInteger(mob.sheepLifespan) && mob.sheepLifespan >= 0), 'Invalid Sheep lifespan')
    check(mob.beeLevel === undefined || (Number.isSafeInteger(mob.beeLevel) && mob.beeLevel >= 0), 'Invalid bee level')
    check(mob.beePotPos === undefined || (Number.isSafeInteger(mob.beePotPos) && mob.beePotPos >= -1), 'Invalid bee pot position')
    check(mob.beePotHolder === undefined || (Number.isSafeInteger(mob.beePotHolder) && mob.beePotHolder >= -1), 'Invalid bee pot holder')
    check(mob.mimicItem === undefined || (isRecord(mob.mimicItem) && text(mob.mimicItem.typeId) && uint(mob.mimicItem.quantity) && mob.mimicItem.quantity > 0 && (mob.mimicItem.level === undefined || Number.isSafeInteger(mob.mimicItem.level)) && (mob.mimicItem.cursed === undefined || typeof mob.mimicItem.cursed === 'boolean')), 'Invalid mimic item')
    check(mob.statueWeapon === undefined || (isRecord(mob.statueWeapon) && text(mob.statueWeapon.typeId) && Number.isSafeInteger(mob.statueWeapon.level) && mob.statueWeapon.level >= 0 && (mob.statueWeapon.enchantment === undefined || text(mob.statueWeapon.enchantment))), 'Invalid statue weapon')
    check(mob.statueArmor === undefined || (isRecord(mob.statueArmor) && text(mob.statueArmor.typeId) && Number.isSafeInteger(mob.statueArmor.level) && mob.statueArmor.level >= 0 && typeof mob.statueArmor.cursed === 'boolean' && typeof mob.statueArmor.cursedKnown === 'boolean' && (mob.statueArmor.glyph === undefined || text(mob.statueArmor.glyph))), 'Invalid statue armor')
    // `PinCushion` list: one entry per similar missile, dropped on death.
    check(mob.pinCushion === undefined || validatePinCushionState(mob.pinCushion, id => registry.contentIds.has(id)), 'Invalid pin cushion')
    check(mob.prismaticDeathTimer === undefined || (Number.isSafeInteger(mob.prismaticDeathTimer) && mob.prismaticDeathTimer > 0 && mob.prismaticDeathTimer <= 5), 'Invalid prismatic death timer')
    check(mob.vaultMirrorReward === undefined || (isRecord(mob.vaultMirrorReward) && text(mob.vaultMirrorReward.typeId) && Number.isSafeInteger(mob.vaultMirrorReward.level) && mob.vaultMirrorReward.level >= -3 && mob.vaultMirrorReward.level <= 10 && (mob.vaultMirrorReward.charges === undefined || uint(mob.vaultMirrorReward.charges)) && (mob.vaultMirrorReward.enchantment === undefined || text(mob.vaultMirrorReward.enchantment)) && (mob.vaultMirrorReward.glyph === undefined || text(mob.vaultMirrorReward.glyph))), 'Invalid VaultMirror reward')
    check(mob.eyeBeamCooldown === undefined || uint(mob.eyeBeamCooldown), 'Invalid eye beam cooldown')
    for (const key of ['eyeBeamTarget', 'ripperLastEnemyPos', 'ripperLeapPos']) {
      check(mob[key] === undefined || (Number.isSafeInteger(mob[key]) && mob[key] >= -1 && mob[key] < levels.get(mob.levelId).terrain.length), `Invalid ${key}`)
    }
    for (const key of ['eyeBeamCharged', 'demonSpawnerSpawnRecorded']) {
      check(mob[key] === undefined || typeof mob[key] === 'boolean', `Invalid ${key}`)
    }
  }
  for (const l of levels.values()) check(new Set(l.mobIds).size === l.mobIds.length && l.mobIds.every((id: number) => actors.get(id)?.kind === 'mob' && actors.get(id)?.levelId === l.id) && w.mobs.filter((m: any) => m.levelId === l.id).every((m: any) => l.mobIds.includes(m.id) || w.hero.stasisAllyId === m.id), 'Level mob references disagree')
  const items = new Map<string, any>(); const locations = new Map<string, number>()
  const mark = (id: string) => locations.set(id, (locations.get(id) ?? 0) + 1)
  for (const item of w.items) {
    check(isRecord(item) && text(item.id) && !items.has(item.id) && registry.contentIds.has(item.typeId) && positive(item.quantity) && Number.isInteger(item.level) && isRecord(item.location), 'Invalid item')
    for (const k of ['levelKnown','cursed','cursedKnown','identified']) check(typeof item[k] === 'boolean', 'Invalid item flag')
    check(item.charges === undefined || uint(item.charges), 'Invalid item charges')
    components(item.components); items.set(item.id, item)
  }
  for (const id of h.inventory) { check(items.get(id)?.location.kind === 'inventory' && items.get(id)?.location.ownerId === h.id, 'Inventory location mismatch'); mark(id) }
  for (const slot of ['weapon','second-weapon','armor','artifact','misc','ring']) {
    const id = h.equipment[slot]
    check(id === null || (items.get(id)?.location.kind === 'equipped' && items.get(id)?.location.ownerId === h.id && items.get(id)?.location.slot === slot), 'Equipment location mismatch')
    if (id !== null) mark(id)
  }
  // `Dungeon.quickslot`: six stable references, each real id hero-owned, each
  // placeholder a registered content id (`QuickSlot.isPlaceholder`). Old saves
  // omit the field entirely (six empty slots). This check only verifies
  // references; equipment changes never rewrite a slot automatically.
  if (w.quickslots !== undefined) {
    check(isValidQuickslots(w.quickslots, id => registry.contentIds.has(id)), 'Invalid quickslots')
    for (const entry of w.quickslots) {
      if (typeof entry !== 'string') continue
      const item = items.get(entry)
      check(item && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === h.id, 'Quick slot item mismatch')
    }
  }
  for (const l of levels.values()) {
    const cells = new Set<number>()
    for (const heap of l.heaps) {
      check(isRecord(heap) && uint(heap.cell) && heap.cell < l.terrain.length && !cells.has(heap.cell) && text(heap.type) && typeof heap.seen === 'boolean' && (heap.haunted === undefined || typeof heap.haunted === 'boolean') && (heap.autoExplored === undefined || typeof heap.autoExplored === 'boolean') && Array.isArray(heap.itemIds), 'Invalid heap')
      cells.add(heap.cell); components(heap.components)
      for (const id of heap.itemIds) { const loc = items.get(id)?.location; check(loc?.kind === 'heap' && loc.levelId === l.id && loc.cell === heap.cell, 'Heap location mismatch'); mark(id) }
    }
  }
  for (const a of actors.values()) {
    if (a.kind !== 'mob' || !a.carriedItemId) continue
    const loc = items.get(a.carriedItemId)?.location
    check(loc?.kind === 'inventory' && loc.ownerId === a.id, 'Thief carried item location mismatch')
    mark(a.carriedItemId)
  }
  for (const item of items.values()) {
    if (item.location.kind === 'inventory' && item.location.ownerId !== h.id) {
      // Mobile actors can hold items (e.g. Shopkeeper buyback history). A thief's
      // carried item is already marked by the carriedItemId check above.
      const owner = actors.get(item.location.ownerId)
      check(owner?.kind === 'mob' && item.location.containerId === null, 'Non-hero inventory owner must be a mob without a container')
      if (owner.carriedItemId !== item.id) mark(item.id)
    }
  }
  for (const item of items.values()) {
    check(locations.get(item.id) === 1, 'Item must have exactly one owner')
    if (item.location.kind === 'inventory' && item.location.containerId !== null) {
      const ancestors = new Set([item.id]); let containerId = item.location.containerId
      while (containerId !== null) {
        const container = items.get(containerId)
        // A Bag dropped on the floor keeps its contents (`Bag.items` is part of the
        // bag's own save data upstream); that chain ends at the heap location.
        const held = container && (container.location.kind === 'heap'
          || (container.location.kind === 'inventory' && container.location.ownerId === h.id))
        check(held && !ancestors.has(containerId), 'Invalid/cyclic container')
        ancestors.add(containerId)
        containerId = container.location.kind === 'heap' ? null : container.location.containerId
      }
    }
  }
  check(isRecord(w.scheduler) && finite(w.scheduler.now) && positive(w.scheduler.nextActorId) && w.scheduler.nextActorId > Math.max(...actors.keys()) && Array.isArray(w.scheduler.actorOrder), 'Invalid scheduler')
  const order = w.scheduler.actorOrder
  check(new Set(order).size === order.length && order.every((id: number) => actors.get(id)?.active) && [...actors.values()].filter(a => a.active).every(a => order.includes(a.id)) && (w.scheduler.currentActorId === null || order.includes(w.scheduler.currentActorId)), 'Invalid scheduler references')
  check(isRecord(w.random) && w.random.algorithm === 'java-random-48-mx3-v1' && Array.isArray(w.random.stack) && w.random.stack.length > 0, 'Invalid RNG')
  for (const r of w.random.stack) check(isRecord(r) && typeof r.seed48 === 'string' && /^(0|[1-9]\d*)$/.test(r.seed48) && r.seed48.length <= 15 && BigInt(r.seed48) < (1n << 48n) && typeof r.draws === 'string' && /^(0|[1-9]\d*)$/.test(r.draws), 'Invalid RNG frame')
  check(isRecord(w.developer) && ['enabled','tainted','fullVision','invulnerable'].every(k => typeof w.developer[k] === 'boolean'), 'Invalid developer state')
  let miningPending = false
  if (isRecord(w.phase) && w.phase.kind === 'awaiting-selection') {
    const r = w.phase.request
    check(isRecord(r) && r.kind === 'confirmation' && text(r.requestId) && r.cancel === 'allowed' && isRecord(r.miningTransition), 'Save not stable')
    const pending = r.miningTransition
    check((pending.kind === 'entry' || pending.kind === 'exit') && text(pending.sourceLevelId) && text(pending.transitionId) && text(pending.ownerLevelId), 'Invalid mining confirmation')
    const source = w.levels.find((map: MapState) => map.id === pending.sourceLevelId)
    const owners = w.levels.filter((map: MapState) => map.branch === 0 && map.tileset === 'caves' && map.depth === source?.depth && map.components.some(c => c.typeId === 'quest:blacksmith'))
    const t = source?.transitions.find((t: MapState['transitions'][number]) => t.id === pending.transitionId)
    const entry = pending.kind === 'entry'
    check(source && source.id === w.currentLevelId && !source.locked && source.depth >= 11 && source.depth <= 14 && owners.length === 1 && owners[0].id === pending.ownerLevelId && t && t.cells.includes(h.pos)
      && t.destinationDepth === source.depth && source.branch === (entry ? 0 : 1) && (entry ? source.tileset === 'caves' : source.typeId === 'level:mining')
      && t.type === (entry ? 'branch-exit' : 'branch-entrance') && t.destinationBranch === (entry ? 1 : 0) && t.destinationType === (entry ? 'branch-entrance' : 'branch-exit'), 'Invalid mining confirmation references')
    const prefix = 'actors.mobs.npcs.blacksmith.'
    const quest = owners[0].components.find((c: ComponentState) => c.typeId === 'quest:blacksmith').data.quest
    check(quest.given && !quest.completed && (quest.type === 1 || quest.type === 2) && (!entry || !quest.started), 'Invalid mining confirmation quest')
    const gold = w.items.filter((item: any) => item.typeId === 'item:dark-gold' && ['inventory','equipped'].includes(item.location.kind) && item.location.ownerId === h.id).reduce((sum: number, item: any) => sum + item.quantity, 0)
    const tier = gold < 10 ? 'none' : gold < 20 ? 'low' : gold < 30 ? 'med' : gold < 40 ? 'high' : 'full'
    const keys = entry ? [prefix + 'quest_start_prompt'] : [prefix + 'exit_warn_' + tier, ...(!quest.bossBeaten ? [prefix + 'exit_warn_' + (quest.type === 1 ? 'crystal' : 'gnoll')] : [])]
    check(Array.isArray(r.options) && canonical(r.options) === canonical([prefix + (entry ? 'enter_yes' : 'exit_yes'), prefix + (entry ? 'enter_no' : 'exit_no')]) && r.messageKey === keys[0] && canonical(r.messageKeys) === canonical(keys), 'Invalid mining confirmation presentation')
    miningPending = true
  }
  check(uint(w.gold) && isRecord(w.phase) && (miningPending || w.phase.kind === 'awaiting-command' || (w.phase.kind === 'ended' && ['hero-dead','slice-complete','victory'].includes(w.phase.reason))), 'Save not stable')
  let sequence = 0
  for (const log of w.log) { check(isRecord(log) && positive(log.sequence) && log.sequence > sequence && log.sequence < p.nextLogSequence && finite(log.time) && text(log.messageKey) && isRecord(log.args) && ['info','warning','positive','negative','debug'].includes(log.level) && (log.commandId === null || text(log.commandId)), 'Invalid log'); sequence = log.sequence }
  return clone(s as SaveEnvelope)
}
