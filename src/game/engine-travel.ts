/**
 * Movement, teleport, floor transitions — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type Mutable, type CharState, type HeroState, type MobState, type Cell, type Depth, type MapState, type GameCommand, type ConfirmationSelectionRequest, type ItemState, type ActorState } from './contracts'
import { vaultFinalStepImpl as vaultFinalStep } from './engine-vault'
import { impBranchEnterImpl } from './engine-imp-vault'
import { ensureCityImpShopImpl } from './engine-shop'
import { terrainFlags, Terrain, TerrainFlag } from './terrain'
import { heroFootstepSurface } from './surfaces'
import { neighbours8, distanceMap, UNREACHABLE } from './grid'
import { blastWaveOpenSpace } from './engine-geometry'
import { parseRoomSummaries } from './engine-explore'
import { roomRespawnCell } from './respawn-cell'
import { ascensionMobSpeedModifierFromWorld, readAscensionState, onAscensionLevelSwitch, sayAscensionSwitch } from './engine-ascension'
import { pointsInTalent, rejuvenatingCooldown, cachedRationsCap, roguesForesightChance } from './talents'
import { type BlacksmithQuestSave } from './quest-blacksmith'
import { requireRule, clone } from './validation'
import { normalizeLevelTransition } from './level-transitions'
import { planMiningExit } from './mining-exit'
import { AMULET_ASCENT_MESSAGE_KEY, AMULET_ASCENT_OPTIONS } from './engine-constants'
import { findLevelAt, sameLevelAddress } from './level-address'
import { CHALLENGE_ARENA_ACTOR_TYPE_ID } from './exotic-scrolls'
import { DEAD_END_LEVEL_TYPE_ID, DEAD_END_RESPAWN_CELL, generateDeadEndFloor } from './dead-end-level'
import { LAST_LEVEL_ENTRANCE_CELL, LAST_LEVEL_TYPE_ID } from './last-level'

/**
   * `ScrollOfTeleportation.teleportChar` (regular-level path): up to 21
   * `randomRespawnCell` attempts, each of which draws up to 30 random cells and
   * rejects hero-FOV, non-passable, secret and occupied cells.
   */
export function teleportCharImpl(this: Engine, actor: Mutable<CharState>, action: 'cursed-wand-teleport' | 'beacon-teleport' | 'phase-shift' | 'curse-displacing' | 'teleport-trap' = 'cursed-wand-teleport'): boolean {
    const map = this.map()
    const properties = (this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
    if (properties.includes('IMMOVABLE')) return false
    let pos = -1
    let count = 20
    do {
      pos = this.randomRespawnCell(actor)
      if (count-- <= 0) break
    } while (pos === -1 || (terrainFlags(map.terrain[pos] ?? Terrain.WALL) & TerrainFlag.SECRET) !== 0)
    if (pos === -1) return false
    const from = actor.pos
    this.move(actor, pos)
    this.emit('move', actor, null, { action }, from, pos)
    if (actor.kind === 'hero') this.refreshVision()
    return true
  }

/**
 * `Level.randomRespawnCell`. On regular floors this is the `RegularLevel`
 * override: 30 attempts of `Random.shuffle(rooms)` + first standard room +
 * `room.random(1)`, rejecting hero FOV, characters, solid/exit cells and
 * LARGE-incompatible space. Maps without generation rooms (boss levels,
 * mining/vault shells) keep the base uniformly random passable cell.
 * `excludedCell` is only used by `InterlevelScene.resurrect`, where upstream's
 * `Actor.findChar` still sees the dead hero at its previous candidate cell.
 * The post-shuffle room order is not written back to the generation component
 * (documented deviation; upstream persists the `rooms` order).
 */
export function randomRespawnCellImpl(this: Engine, actor: Mutable<CharState> | null, excludedCell: number | null = null, mapOverride?: MapState, occupiedOverride?: readonly number[]): number {
    const map = mapOverride ?? this.map()
    const occupied = new Set(occupiedOverride ?? this.occupied())
    if (excludedCell !== null) occupied.add(excludedCell)
    // `DeadEndLevel.randomRespawnCell` and `LastLevel.randomRespawnCell` are
    // fixed/neighbourhood rules, not the base uniform scan.
    if (map.typeId === DEAD_END_LEVEL_TYPE_ID) return DEAD_END_RESPAWN_CELL
    if (map.typeId === LAST_LEVEL_TYPE_ID) return lastLevelRandomRespawnCellImpl.call(this, actor, map, occupied)
    const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
    if (generation) {
      const rooms = parseRoomSummaries(generation.data.rooms).map(room => ({ ...room }))
      if (rooms.length > 0) {
        // `DisarmingTrap` passes a null char: `Char.hasProp(null, LARGE)` is false.
        const large = actor ? this.charProperties(actor).includes('LARGE') : false
        const facts = {
          width: map.width,
          height: map.height,
          terrain: map.terrain,
          passable: map.passable,
          solid: map.solid,
          water: map.water,
          heroFov: map.heroFov,
          plantCells: new Set((map.plants ?? []).map(plant => plant.pos)),
          toxicGasCells: new Set((map.hazards ?? []).filter(hazard => hazard.kind === 'toxic-gas').flatMap(hazard => hazard.cells)),
          eternalFireCells: new Set((map.hazards ?? []).filter(hazard => hazard.kind === 'fire').flatMap(hazard => hazard.cells)),
          exitCell: map.transitions.find(transition => transition.kind === 'exit')?.centerCell ?? map.transitions.find(transition => transition.kind === 'exit')?.cells[0] ?? -1,
          emptySp: Terrain.EMPTY_SP,
          openSpace: large ? blastWaveOpenSpace(map.width, map.height, map.solid) : null,
        }
        const cell = roomRespawnCell(rooms, facts, this.random, candidate => occupied.has(candidate), large)
        if (cell >= 0) return cell
      }
    }
    // `Level.randomRespawnCell` base: `Random.Int(length())` until valid.
    for (let count = 0; count < 30; count++) {
      const cell = this.random.Int(map.terrain.length)
      if (map.heroFov[cell] || !map.passable[cell] || occupied.has(cell)) continue
      return cell
    }
    return -1
  }

/** `Room.inside(Point)`: strict interior, matching the upstream PitRoom scan. */
export function generationRoomAtImpl(map: MapState, cell: number): { readonly type: string; readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } | null {
    const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
    if (!generation) return null
    const x = cell % map.width
    const y = Math.floor(cell / map.width)
    return parseRoomSummaries(generation.data.rooms).find(room => x > room.left && y > room.top && x < room.right && y < room.bottom) ?? null
}

/** `Level.traps.get(cell)`, including inactive and hidden traps. */
function mapTrapAt(map: MapState, cell: number): boolean {
    const component = map.components.find(entry => entry.typeId === 'engine:traps')
    const traps = component?.data.traps
    return Array.isArray(traps) && traps.some(trap => isRecord(trap) && Number(trap.cell) === cell)
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object'
}

/**
 * `LastLevel.randomRespawnCell`: collect the passable, unoccupied
 * `PathFinder.NEIGHBOURS8` cells around `entrance()` (LARGE actors additionally
 * need `openSpace`) and pick one with `Random.element`. Returns -1 when the
 * entrance is boxed in.
 */
function lastLevelRandomRespawnCellImpl(this: Engine, actor: Mutable<CharState> | null, map: MapState, occupied: ReadonlySet<number>): number {
    const large = actor ? this.charProperties(actor).includes('LARGE') : false
    const openSpace = large ? blastWaveOpenSpace(map.width, map.height, map.solid) : null
    const candidates: number[] = []
    for (const offset of neighbours8(map.width)) {
      const cell = LAST_LEVEL_ENTRANCE_CELL + offset
      if (cell < 0 || cell >= map.terrain.length) continue
      if (!map.passable[cell] || occupied.has(cell)) continue
      if (large && !openSpace?.[cell]) continue
      candidates.push(cell)
    }
    return candidates.length > 0 ? candidates[this.random.Int(candidates.length)]! : -1
}

/**
 * `RegularLevel.fallCell` + `Level.fallCell`. PitRoom candidates use the
 * persisted room summaries in `RegularLevel.rooms` order and `Rect.getPoints()`
 * order, then one `Random.element` draw. The base fallback consumes the normal
 * `randomRespawnCell` rule and rejects any trap on the returned cell.
 */
function fallCellImpl(this: Engine, map: MapState, fallIntoPit: boolean): number {
    // `DeadEndLevel.randomRespawnCell()` is the fixed cell 31, and
    // `LastLevel.randomRespawnCell` only samples the 8 cells around its
    // entrance (no whole-map base scan, no trap retry).
    if (map.typeId === DEAD_END_LEVEL_TYPE_ID) return DEAD_END_RESPAWN_CELL
    if (map.typeId === LAST_LEVEL_TYPE_ID) return lastLevelRandomRespawnCellImpl.call(this, this.w.hero, map, new Set(this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === map.id).map(mob => mob.pos)))
    if (fallIntoPit) {
      const generation = map.components.find(component => component.typeId === 'level:sewer-generation')
      const rooms = generation ? parseRoomSummaries(generation.data.rooms) : []
      const mobs = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === map.id).map(mob => mob.pos)
      const occupied = new Set(mobs)
      for (const room of rooms) {
        if (room.type !== 'SpecialRoom:pit') continue
        const candidates: number[] = []
        for (let x = room.left; x <= room.right; x++) {
          for (let y = room.top; y <= room.bottom; y++) {
            const cell = x + y * map.width
            if (cell < 0 || cell >= map.terrain.length) continue
            if (map.passable[cell] && !occupied.has(cell)) candidates.push(cell)
          }
        }
        if (candidates.length > 0) return candidates[this.random.Int(candidates.length)]!
      }
    }
    const occupied = this.w.mobs.filter(mob => mob.active && mob.hp > 0 && mob.levelId === map.id).map(mob => mob.pos)
    // A loaded level starts with an all-false `heroFOV` (upstream does not
    // persist it), while the port keeps the last visit's field on the map. The
    // destination is not visible yet, so the fall selection ignores it.
    const selectionMap = map.heroFov.some(Boolean) ? { ...map, heroFov: map.heroFov.map(() => false) } : map
    for (;;) {
      const cell = randomRespawnCellImpl.call(this, this.w.hero, null, selectionMap, occupied)
      if (cell === -1) return -1
      if (!mapTrapAt(map, cell)) return cell
    }
}

export function moveImpl(this: Engine, actor: Mutable<CharState>, cell: number): void {
    const ignoresWeb = actor.kind === 'hero' && (((actor as Mutable<CharState> & { levitating?: number; purityTurns?: number }).levitating ?? 0) > 0 || ((actor as Mutable<CharState> & { purityTurns?: number }).purityTurns ?? 0) > 0)
    // `BlobImmunity` (Spinner Web immunity) and the piranha/shopkeeper blob
    // immunities skip web rooting entirely.
    const webImmune = actor.typeId === 'mob:spinner' || actor.typeId === 'mob:piranha'
      || actor.typeId === 'mob:phantom-piranha' || actor.typeId === 'mob:shopkeeper' || actor.typeId === 'mob:imp-shopkeeper'
    const web = !ignoresWeb && !webImmune && this.map().hazards?.some(h => h.kind === 'web' && h.turns > 0 && h.cells.includes(cell))
    if (web) { actor.rooted = true; actor.rootedTurns = 5; this.emit('buff', actor, null, { action: 'web-rooted' }, actor.pos, cell) }
    const from = actor.pos
    if (actor.kind === 'mob' && actor.typeId === 'mob:gnoll-trickster') (actor as Mutable<MobState>).gnollTricksterCombo = 0
    actor.previousPos = from; actor.pos = cell
    if (actor.kind === 'hero' && (actor as unknown as HeroState).subclass === 'freerunner') this.gainMomentumStack(actor)
    this.emit('move', actor, null, {}, from, cell)
    if (this.map().terrain[cell] === Terrain.DOOR) this.setTerrain(cell, Terrain.OPEN_DOOR)
    if (actor.kind === 'mob' && actor.typeId === 'mob:dm300' && !actor.flying
      && (actor as unknown as MobState).ai === 'hunting' && this.map().terrain[cell] === Terrain.INACTIVE_TRAP
      && !this.pylonEnergyCells().includes(cell)) {
      // `DM300.move`: the grant is `30 + (HT - HP)/10`; the sound and the
      // SHIELDING text only happen when the hero can see the cell.
      const dm = actor as Mutable<MobState>
      const granted = 30 + Math.floor((dm.ht - dm.hp) / 10)
      dm.shielding += granted
      this.emit('buff', dm, null, { action: 'dm300-barrier', shielding: dm.shielding, amount: granted, visible: this.map().heroFov[cell] === true }, dm.pos, dm.pos)
    }
    // `Level.occupyCell` -> `Level.pressCell(ch.pos, hard)`. Hard presses are
    // the hero's and the magic sheep's; every other mob uses a soft press.
    // Grass trampling, wells, doors, traps and plants all resolve here, before
    // the hero's arrival interactions below.
    if (actor.kind === 'hero') this.refreshVision()
    const levelBeforePress = this.w.currentLevelId
    // `Hero.move` captures the pre-move terrain to pick TRAMPLE afterwards.
    const wasHighGrass = this.map().terrain[cell] === Terrain.HIGH_GRASS
    this.pressCell(cell, actor.kind === 'hero' || (actor.kind === 'mob' && actor.typeId === 'mob:sheep'))
    // A pressed trap or plant can move the character to another floor
    // (PitfallTrap, Fadeleaf's Warden return). Do not run arrival interactions
    // against the new level from this old move call.
    if (this.w.currentLevelId !== levelBeforePress) return
    // `Hero.move` (`Hero.java:2334-2352`): a travelling, non-flying hero plays
    // the footstep sample for the terrain it now stands on. The engine only
    // names the surface; pitch and playback stay in the renderer.
    if (actor.kind === 'hero' && !actor.flying) {
      const surface = heroFootstepSurface(this.map(), cell, wasHighGrass)
      this.emit('terrain', actor, null, { action: 'footstep', surface }, cell, cell)
    }
    if (actor.typeId === 'mob:crystal-guardian' && this.map().terrain[actor.pos] === Terrain.MINE_CRYSTAL) {
      this.setTerrain(actor.pos, Terrain.EMPTY)
      const baseSpeed = this.crystalGuardianParentSpeed(actor)
      this.spend(actor, Math.fround(1 / baseSpeed))
      this.emit('terrain', actor, null, { action: 'crystal-guardian-break' }, actor.pos, actor.pos)
    }
    // Door.leave: shut the door behind the last character, but never over a heap
    // or another character still standing on it.
    if (this.map().terrain[from] === Terrain.OPEN_DOOR && !this.occupied().includes(from) && !this.map().heaps.some(heap => heap.cell === from)) {
      this.setTerrain(from, Terrain.DOOR)
    }
    if (actor.kind === 'hero') {
      if (!actor.flying) this.random.Float()
      this.refreshVision()
      this.autoPickup()
      const bossChanged = this.bossArenaEntry()
      if (!bossChanged) this.autoTransition()
    }
  }

/**
   * `Char.move` Vertigo redirect: while the buff is active, an adjacent
   * travelling step is replaced by `NEIGHBOURS8[Random.Int(8)]`. If that cell
   * is not passable or is occupied the move is aborted (the turn is still
   * spent). Chasm/avoid cells stay excluded here; voluntary chasm entry is
   * resolved by the adjacent-pit branch in hero movement, not by Vertigo.
   */
export function vertigoTravelImpl(this: Engine, actor: Mutable<CharState>, step: number): number | null {
    if (!this.hasBuff(actor, 'buff:vertigo')) return step
    const map = this.map()
    const candidate = actor.pos + neighbours8(map.width)[this.random.Int(8)]!
    if (candidate < 0 || candidate >= map.terrain.length) return null
    if (!map.passable[candidate] || this.occupied(actor.id).includes(candidate)) return null
    return candidate
  }

/** Mob movement through `Vertigo`: may redirect to a random adjacent cell. */
export function crystalGuardianParentSpeedImpl(this: Engine, actor: CharState): number {
    let speed = ascensionMobSpeedModifierFromWorld(this.w, actor as MobState)
    if (this.hasBuff(actor, 'buff:cripple')) speed /= 2
    if (this.hasBuff(actor, 'buff:stamina')) speed *= 1.5
    if (this.hasBuff(actor, 'buff:adrenaline')) speed *= 2
    if (this.hasBuff(actor, 'buff:haste')) speed *= 3
    if (this.hasBuff(actor, 'buff:dread')) speed *= 2
    return Math.fround(speed)
  }

/**
 * `Dungeon.findPassable(ch, pass, vis, chars=false, considerLarge=true)` without
 * the character pass: flying/Amok may enter AVOID cells and LARGE needs open
 * space. Crystal mobs then apply `modifyPassable`.
 */
export function mobPathPassableImpl(this: Engine, mob: MobState): boolean[] {
    const map = this.map()
    const flyingOrAmok = mob.flying || this.hasBuff(mob, 'buff:amok')
    const avoid = this.levelAvoid()
    let passable = map.passable.map((p, cell) => p || (flyingOrAmok && avoid[cell] === true))
    if (this.charProperties(mob).includes('LARGE')) {
      const open = blastWaveOpenSpace(map.width, map.height, map.solid)
      passable = passable.map((p, cell) => p && open[cell] === true)
    }
    // `Piranha.getCloser`/`getFurther`: the fish only paths through water
    // (`BArray.and(water, passable)`, PhantomPiranha inherits it).
    if (mob.typeId === 'mob:piranha' || mob.typeId === 'mob:phantom-piranha') {
      passable = passable.map((p, cell) => p && map.water[cell] === true)
    }
    return passable
  }

export function crystalGuardianNextStepImpl(this: Engine, mob: MobState, target: Cell): Cell | null {
    const map = this.map()
    const occupied = this.occupied(mob.id)
    let passable = mobPathPassableImpl.call(this, mob)
    // CrystalWisp.modifyPassable always permits mine crystals; it passes
    // through them without destroying them.
    if (mob.typeId === 'mob:crystal-wisp') passable = passable.map((p, cell) => p || map.pit[cell] || map.terrain[cell] === Terrain.MINE_CRYSTAL)
    if (mob.typeId === 'mob:crystal-guardian' && mob.ai === 'hunting') {
      const distance = distanceMap(map.width, map.height, target, passable)[mob.pos]!
      if (distance > 2 * this.distance(mob.pos, target)) passable = passable.map((p, cell) => p || map.terrain[cell] === Terrain.MINE_CRYSTAL)
    }
    const fullStep = this.dep.nextStep({ ...map, passable }, mob.pos, target, occupied)
    // `Mob.getCloser`: while hunting/investigating, other characters may force a
    // path more than twice as long as the route that ignores them. Then step
    // along the shorter route; if its first cell is occupied, wait a turn.
    if ((mob.ai === 'hunting' || mob.ai === 'investigating') && occupied.length > 0) {
      const chebyshev = this.distance(mob.pos, target)
      const walkable = passable.map((p, cell) => p && !occupied.includes(cell))
      const fullDistance = distanceMap(map.width, map.height, target, walkable)[mob.pos]!
      if (fullDistance === UNREACHABLE || fullDistance > 2 * chebyshev) {
        const ignoreDistance = distanceMap(map.width, map.height, target, passable)[mob.pos]!
        if (ignoreDistance !== UNREACHABLE && (fullDistance === UNREACHABLE || fullDistance > 2 * ignoreDistance)) {
          const ignoreStep = this.dep.nextStep({ ...map, passable }, mob.pos, target, [])
          if (ignoreStep === null) return fullStep
          // `cellIsPathable`: the first ignored-character step must be free.
          if (!passable[ignoreStep] || occupied.includes(ignoreStep)) return null
          return ignoreStep
        }
      }
    }
    return fullStep
  }

export function mobTravelImpl(this: Engine, mob: Mutable<MobState>, step: number): boolean {
    // `Mob.getCloser`/`getFurther` bail out before any RNG or vertigo roll.
    if (mob.rooted) return false
    const actual = this.vertigoTravel(mob, step)
    if (actual === null) return false
    if ((mob.typeId === 'mob:piranha' || mob.typeId === 'mob:phantom-piranha') && !this.map().water[actual]) return false
    if (this.occupied(mob.id).includes(actual)) return false
    if (actual !== step) this.emit('log', mob, null, { action: 'vertigo-redirect', intended: step, actual }, mob.pos, actual)
    this.move(mob, actual)
    return true
  }

export function heroTravelImpl(this: Engine, step: number, cost: number): void {
    const hero = this.w.hero
    const actual = this.vertigoTravel(hero, step)
    if (actual === null) {
      this.emit('log', hero, null, { action: 'vertigo-blocked', intended: step })
      this.spend(hero, cost)
      return
    }
    if (actual !== step) this.emit('log', hero, null, { action: 'vertigo-redirect', intended: step, actual }, hero.pos, actual)
    const levelBeforeMove = this.w.currentLevelId
    // `Hero.getCloser` succeeds: `canSelfTrample = false`.
    this.heroSelfTrampleReady = false
    this.move(hero, actual)
    ;(hero as Mutable<HeroState>).patientStrike = false
    vaultFinalStep.call(this)
    // A pressed Fadeleaf can return the Warden to the floor above mid-step.
    if (this.w.currentLevelId !== levelBeforeMove) {
      this.spend(hero, cost)
      return
    }
    // `Hero.actMove` calls search(false) after every successful step; with
    // Foresight that scan is the guaranteed radius-8 sweep.
    this.foresightScan()
    const rejuv = pointsInTalent(hero.talents, 'rejuvenating-steps')
    if (rejuv > 0 && (this.map().terrain[actual] === Terrain.GRASS || this.map().terrain[actual] === Terrain.EMBERS) && (hero.rejuvCooldownUntil ?? 0) <= this.w.scheduler.now) {
      this.setTerrain(actual, Terrain.HIGH_GRASS)
      ;(hero as Mutable<HeroState>).rejuvCooldownUntil = this.w.scheduler.now + rejuvenatingCooldown(rejuv)
      this.emit('buff', hero, null, { action: 'rejuvenating-steps', cell: actual }, hero.pos, actual)
    }
    this.spend(hero, cost)
  }

/** HeroAction.LvlTransition convenience: take stairs on arrival when no hostile is visible. */
export function autoTransitionImpl(this: Engine): void {
    const map = this.map()
    if (map.locked || this.visibleHostile()) return
    const transition = map.transitions.find(entry => entry.cells.includes(this.w.hero.pos) && entry.kind !== 'branch' && (entry.kind === 'exit' || this.w.levels.some(level => level.depth === entry.destinationDepth && level.branch === 0)))
    if (!transition || transition.destinationBranch !== 0 || transition.destinationDepth < 1 || transition.destinationDepth > 26) return
    // The depth-25 exit is only revealed by `HallsBossLevel.unseal()`. The
    // ported map already carries `Terrain.EXIT`, so gate the automatic
    // transition on the living boss exactly like the explicit `descend` command.
    if (map.typeId === 'level:halls-boss' && transition.destinationDepth === 26
      && this.w.mobs.some(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:yog')) return
    // The depth-5 Goo exit is a deliberate completion action, not an auto transition.
    if (transition.kind === 'exit' && map.depth === 5 && transition.destinationDepth === 6) return
    // The depth-10 start map keeps its upstream wall-embedded exit transition;
    // it must never bypass the Tengu fight.
    if (map.typeId === 'level:prison-boss' && transition.destinationDepth === 11
      && this.w.mobs.some(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:tengu')) return
    this.changeFloor(transition.destinationDepth as Depth, transition.destinationCell)
  }

/**
 * `Levitation.detachesWithinDelay(1 / speed())`, as far as the port's integer
 * `hero.levitating` counter can express it. Upstream uses the buff's scheduled
 * cooldown, not its remaining duration; the counter decrements once per hero
 * turn, so one remaining turn is the closest equivalent of a step that reaches
 * the detach instant.
 *
 * `Swiftthistle.TimeBubble` and `TimekeepersHourglass.timeFreeze` both return
 * false before the cooldown check, so a frozen hero can still step over a
 * chasm without the jump prompt.
 */
export function heroLevitatesWithinDelayImpl(this: Engine): boolean {
    const levitating = this.w.hero.levitating ?? 0
    if (levitating <= 0) return false
    if (this.timeFreezeActive()) return false
    if (this.readTimeBubble(this.plantChar(this.w.hero))) return false
    return levitating <= 1
}

/**
 * `Hero.actMove` pit branch: the destination is a chasm, not solid, and the
 * hero is either not flying or Levitation is about to detach. Upstream shows
 * `Chasm.heroJump` instead of moving; the confirmed choice below performs the
 * same `flying = false` / `Buff.detach(Levitation)` / `Chasm.heroFall` sequence.
 */
export function openChasmJumpImpl(this: Engine, cell: number): void {
    const hero = this.w.hero
    this.w.phase = { kind: 'awaiting-selection', request: {
      kind: 'confirmation', requestId: `chasm:${this.saveData.payload.nextRequestSequence++}`,
      messageKey: 'levels.features.chasm.jump',
      options: ['levels.features.chasm.yes', 'levels.features.chasm.no'], cancel: 'allowed',
      chasmJump: { levelId: this.w.currentLevelId, from: hero.pos, cell },
    } }
}

/** `Chasm.heroJump` -> `Chasm.heroFall`: the hero steps into the pit and lands on the next floor. */
export function resolveChasmJumpImpl(this: Engine, c: GameCommand, request: ConfirmationSelectionRequest): void {
    const pending = request.chasmJump!
    if (c.type === 'cancel' || (c.type === 'confirm' && c.option === request.options[1])) { this.w.phase = { kind: 'awaiting-command' }; return }
    requireRule(c.type === 'confirm' && c.option === request.options[0], 'invalid-target', 'Choose a chasm jump option')
    requireRule(this.w.currentLevelId === pending.levelId && this.w.hero.pos === pending.from, 'invalid-target', 'Chasm confirmation position changed')
    const map = this.map()
    requireRule(this.validCell(pending.cell) && map.pit[pending.cell] && !map.solid[pending.cell]
      && this.distance(this.w.hero.pos, pending.cell) === 1, 'invalid-target', 'Chasm is no longer reachable')
    // Upstream sets `flying = false` and detaches Levitation before the fall.
    this.w.hero.flying = false
    this.w.hero.levitating = 0
    this.emit('log', this.w.hero, null, { action: 'chasm-jump' }, this.w.hero.pos, pending.cell)
    this.w.phase = { kind: 'awaiting-command' }
    this.heroLandAfterFall(pending.cell)
}

export function uniqueMiningOwnerImpl(this: Engine, depth: number): { map: Mutable<MapState>; quest: BlacksmithQuestSave } {
    const owners = this.w.levels.filter(map => map.branch === 0 && map.tileset === 'caves' && map.depth === depth && this.blacksmithQuestComponent(map))
    requireRule(owners.length === 1, 'invalid-target', 'Mining requires one main Caves quest owner')
    const map = owners[0]!
    const quest = this.readBlacksmithQuestState(map)!
    requireRule(quest?.spawned && (quest.type === 1 || quest.type === 2), 'invalid-target', 'Mining quest owner is unavailable')
    return { map, quest }
  }

/** CavesLevel / MiningLevel.activateTransition, with serializable callbacks. */
export function activateMiningTransitionImpl(this: Engine, id: string, kind: 'entry' | 'exit', accepted = false, ownerId?: string): void {
    const source = this.map()
    const transition = source.transitions.find(t => t.id === id)
    requireRule(transition && transition.cells.includes(this.w.hero.pos) && !source.locked, 'invalid-target', 'Mining stairs are unavailable')
    const t = normalizeLevelTransition(transition!, source.branch)
    requireRule(t.destinationDepth === source.depth && source.depth >= 11 && source.depth <= 14
      && (kind === 'entry' ? source.branch === 0 && source.tileset === 'caves' && t.type === 'branch-exit' && t.destinationBranch === 1 && t.destinationType === 'branch-entrance'
        : source.branch === 1 && source.typeId === 'level:mining' && t.type === 'branch-entrance' && t.destinationBranch === 0 && t.destinationType === 'branch-exit'),
      'unimplemented', 'Only the same-depth Caves and Mining branch is registered')
    const owner = this.uniqueMiningOwner(source.depth)
    requireRule(ownerId === undefined || owner.map.id === ownerId, 'invalid-target', 'Mining confirmation owner changed')
    let messageKeys: readonly string[] = []
    const prefix = 'actors.mobs.npcs.blacksmith.'
    if (kind === 'entry') {
      if (!owner.quest.given || owner.quest.completed || !owner.quest.started) {
        const blocked = !this.blacksmithNpc() || !owner.quest.given || owner.quest.completed
        if (!accepted && (blocked || !this.carriedPickaxe())) {
          this.emit('log', this.w.hero, null, { action: 'mining-entry-denied', messageKey: prefix + (blocked ? 'entrance_blocked' : 'lost_pick') }); return
        }
        requireRule(!blocked && !!this.carriedPickaxe(), 'invalid-target', prefix + 'lost_pick')
        messageKeys = [prefix + 'quest_start_prompt']
      }
    } else {
      const plan = planMiningExit({ branchEntrance: true, completed: !!owner.quest.completed, hasPickaxe: !!this.carriedPickaxe(), gold: this.carriedDarkGoldCount(), bossBeaten: !!owner.quest.bossBeaten, quest: owner.quest.type === 1 ? 'crystal' : 'gnoll' })
      if (plan.kind === 'missing-pickaxe' && !accepted) { this.emit('log', this.w.hero, null, { action: 'mining-exit-denied', messageKey: plan.messageKey }); return }
      requireRule(plan.kind !== 'missing-pickaxe', 'invalid-target', prefix + 'lost_pick')
      if (plan.kind === 'confirmation') messageKeys = plan.messageKeys
    }
    if (messageKeys.length > 0 && !accepted) {
      this.w.phase = { kind: 'awaiting-selection', request: {
        kind: 'confirmation', requestId: `mining:${this.saveData.payload.nextRequestSequence++}`, messageKey: messageKeys[0]!, messageKeys: [...messageKeys],
        options: [prefix + (kind === 'entry' ? 'enter_yes' : 'exit_yes'), prefix + (kind === 'entry' ? 'enter_no' : 'exit_no')], cancel: 'allowed',
        miningTransition: { kind, sourceLevelId: source.id, transitionId: id, ownerLevelId: owner.map.id },
      } }
      return
    }
    if (kind === 'entry' && !owner.quest.started) {
      const quest = this.blacksmithQuestInstance(owner.map, owner.quest)
      quest.start(); this.writeBlacksmithQuestState(owner.map, quest.save())
    } else if (kind === 'exit' && !owner.quest.completed) {
      requireRule(!!this.carriedPickaxe(), 'invalid-target', prefix + 'lost_pick')
      this.completeBlacksmithQuest(null, owner.map)
    }
    this.w.phase = { kind: 'awaiting-command' }
    this.changeFloor(t.destinationDepth as Depth, null, t.destinationBranch as 0 | 1, t.destinationType)
    this.spend(this.w.hero, 1)
  }

export function resolveMiningTransitionImpl(this: Engine, c: GameCommand, request: ConfirmationSelectionRequest): void {
    const pending = request.miningTransition!
    if (c.type === 'cancel' || (c.type === 'confirm' && c.option === request.options[1])) { this.w.phase = { kind: 'awaiting-command' }; return }
    requireRule(c.type === 'confirm' && c.option === request.options[0], 'invalid-target', 'Choose a mining transition option')
    requireRule(this.w.currentLevelId === pending.sourceLevelId, 'invalid-target', 'Mining confirmation source changed')
    this.activateMiningTransition(pending.transitionId, pending.kind, true, pending.ownerLevelId)
  }

export function descendImpl(this: Engine, id: string): void {
    const t = this.map().transitions.find(t => t.id === id && (t.kind === 'exit' || t.type === 'branch-exit'))
    requireRule(t && t.cells.includes(this.w.hero.pos) && !this.map().locked, 'invalid-target', 'No unlocked exit at hero position')
    if (t.type === 'branch-exit') {
      // AmbitiousImpRoom's central portal enters the Vault branch (depth 16-19).
      if (this.map().branch === 0 && this.map().tileset === 'city' && this.map().depth >= 16 && this.map().depth <= 19) {
        impBranchEnterImpl.call(this, t.id)
        return
      }
      requireRule(this.map().branch === 0 && this.map().tileset === 'caves'
        && this.map().depth >= 11 && this.map().depth <= 14, 'unimplemented', 'The Vault branch is not implemented')
      this.activateMiningTransition(t.id, 'entry'); return
    }
    if (this.map().depth === 5 && t.destinationDepth === 6) {
      // `SewerBossExitRoom` paints the depth-5 exit as `LOCKED_EXIT`; only
      // `Goo.die` -> WornKey -> `Hero.actUnlock` turns it into `UNLOCKED_EXIT`.
      // Upstream's transition itself is a normal `REGULAR_EXIT`, so once those
      // two facts hold the hero descends like on any other floor.
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:goo' && m.hp > 0), 'invalid-target', 'Goo is still alive')
      requireRule(this.map().terrain[this.w.hero.pos] === Terrain.UNLOCKED_EXIT, 'invalid-target', 'Stand on the unlocked exit after using the Worn Key')
    }
    if (this.map().typeId === 'level:prison-boss' && t.destinationDepth === 11) {
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:tengu' && m.hp > 0), 'invalid-target', 'Tengu is still alive')
    }
    if (this.map().typeId === 'level:caves-boss' && t.destinationDepth === 16) {
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:dm300' && m.hp > 0), 'invalid-target', 'DM-300 is still alive')
    }
    if (this.map().typeId === 'level:city-boss' && t.destinationDepth === 21) {
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:dwarf-king' && m.hp > 0), 'invalid-target', 'Dwarf King is still alive')
    }
    if (this.map().typeId === 'level:halls-boss' && t.destinationDepth === 26) {
      // `HallsBossLevel.unseal()` writes `Terrain.EXIT` at the centre cell only
      // after YogDzewa dies; the ported revealed layout already carries that
      // terrain, so the equivalent gate is the living boss itself.
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:yog' && m.active && m.hp > 0), 'invalid-target', 'Yog-Dzewa is still alive')
    }
    // InterlevelScene.descend switches to any generated main-branch level
    // (`levelHasBeenGenerated ? loadLevel : newLevel`). Depth 26 is the
    // generated LastLevel (Amulet floor), so the full main branch is 1-26.
    requireRule(t.destinationBranch === 0 && t.destinationDepth >= 1 && t.destinationDepth <= 26, 'unimplemented', 'Destination depth is outside the generated floors')
    this.changeFloor(t.destinationDepth as Depth, t.destinationCell)
    this.spend(this.w.hero, 1)
  }

export function ascendImpl(this: Engine, id: string): void {
    const t = this.map().transitions.find(t => t.id === id && (t.kind === 'entrance' || t.type === 'branch-entrance'))
    requireRule(t && t.cells.includes(this.w.hero.pos) && !this.map().locked, 'invalid-target', 'No unlocked upstairs at hero position')
    if (t.type === 'branch-entrance' && this.map().typeId === DEAD_END_LEVEL_TYPE_ID) {
      // `InterlevelScene.ascend` loads the main-branch floor at the same depth
      // and asks for `BRANCH_EXIT`. That floor has no branch exit, so
      // `Level.getTransition(BRANCH_EXIT)` falls back to `getTransition(null)`,
      // i.e. its regular entrance.
      requireRule(t.destinationBranch === 0, 'unimplemented', 'Dead-end branch transition must target the main branch')
      requireRule(findLevelAt(this.w.levels, { depth: t.destinationDepth, branch: 0 }) !== undefined, 'unimplemented', 'Cannot ascend into an unvisited floor')
      this.changeFloor(t.destinationDepth as Depth, null, 0, 'regular-entrance')
      this.spend(this.w.hero, 1)
      return
    }
    if (t.type === 'branch-entrance') { this.activateMiningTransition(t.id, 'exit'); return }
    // SewerLevel.activateTransition: the depth-1 SURFACE transition ends the run
    // only when the hero carries the Amulet; otherwise it only shows
    // `Messages.get(hero, "leave")` and no transition happens.
    if (t.destinationDepth === 0) {
      if (!this.heroCarriesAmulet()) {
        this.emit('log', this.w.hero, null, { action: 'surface-leave-denied', messageKey: 'actors.hero.leave' }, this.w.hero.pos, null)
        return
      }
      this.stats().ascended = true
      this.stats().gameWon = true
      // `Dungeon.win` starts with `updateLevelExplored()`.
      this.recordLevelExplored()
      this.w.phase = { kind: 'ended', reason: 'victory' }
      this.emit('level', this.w.hero, null, { action: 'surface-win' }, this.w.hero.pos, null)
      return
    }
    // HallsBossLevel.activateTransition: the first upstairs use from depth 25
    // while carrying the Amulet asks for the ascent confirmation instead of
    // transitioning. Confirming attaches AscensionChallenge and sets
    // Statistics.highestAscent = 25; declining changes nothing.
    if (this.map().depth === 25 && this.heroCarriesAmulet() && readAscensionState(this.w) === null) {
      const requestId = `ascension:${this.w.hero.id}:${this.saveData.payload.nextEventSequence}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'confirmation', requestId, messageKey: AMULET_ASCENT_MESSAGE_KEY, options: [...AMULET_ASCENT_OPTIONS], cancel: 'forbidden' } }
      this.emit('level', this.w.hero, null, { action: 'ascension-prompt' }, this.w.hero.pos, t.cells[0] ?? null)
      return
    }
    if (this.map().typeId === 'level:prison-boss' && t.destinationDepth === 11) {
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:tengu' && m.hp > 0), 'invalid-target', 'Tengu is still alive')
    }
    if (this.map().typeId === 'level:caves-boss' && t.destinationDepth === 16) {
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:dm300' && m.hp > 0), 'invalid-target', 'DM-300 is still alive')
    }
    if (this.map().typeId === 'level:city-boss' && t.destinationDepth === 21) {
      requireRule(!this.w.mobs.some(m => m.levelId === this.w.currentLevelId && m.typeId === 'mob:dwarf-king' && m.hp > 0), 'invalid-target', 'Dwarf King is still alive')
    }
    // InterlevelScene.ascend also loads an already-generated level and only
    // generates when the destination has never been visited. Ascending into 15
    // or 20 from 16/21 is the reverse of the normal `REGULAR_EXIT` transition.
    requireRule(t.destinationBranch === 0 && t.destinationDepth >= 1 && t.destinationDepth <= 26, 'unimplemented', 'Destination depth is outside the generated floors')
    requireRule(findLevelAt(this.w.levels, { depth: t.destinationDepth, branch: t.destinationBranch }) !== undefined, 'unimplemented', 'Cannot ascend into an unvisited floor')
    this.changeFloor(t.destinationDepth as Depth, t.destinationCell)
    this.spend(this.w.hero, 1)
  }

export function changeFloorImpl(this: Engine, depth: Depth, cell: number | null, branch: 0 | 1 = 0, destinationType?: import('./contracts').LevelTransitionType | null, falling?: boolean, regenerate?: boolean): void {
    // `Level.beforeTransition` disarms pending TimeFreeze presses (the buff
    // itself stays attached if the player is still frozen).
    this.disarmHourglassPresses()
    const departing = this.map()
    // `InterlevelScene.resurrect` calls `Dungeon.newLevel()` on a locked floor:
    // the current map is replaced by a fresh generation at the same depth. Drop
    // the old map so the lookup below takes the generation branch; the caller
    // removes its orphaned mobs/items after the new map exists.
    if (regenerate) this.w.levels = this.w.levels.filter(level => level.id !== departing.id)
    const destination = { depth, branch }
    const changingMap = !sameLevelAddress(departing, destination)
    const goingUp = depth < departing.depth
    if (changingMap) {
      // Upstream records the departing floor whenever the game saves; the port
      // has no separate save point, so leaving the floor is the equivalent.
      this.recordLevelExplored()
      departing.components = departing.components.filter(c => c.typeId !== 'engine:floor-clock')
      departing.components.push({ typeId: 'engine:floor-clock', version: 1, data: { pausedAt: this.w.hero.time } })
    }
    let map = findLevelAt(this.w.levels, destination)
    if (!map) {
      const miningBranch = depth >= 11 && depth <= 14 && !!this.dep.generateMiningLevel
      const vaultBranch = depth >= 16 && depth <= 19 && !!this.dep.generateVaultLevel
      // `Dungeon.newLevel` returns DeadEndLevel for a branch-1 depth outside the
      // mining/vault windows. With the ported 1..26 depth range the reachable
      // cases are exactly the floors below a 14->15 / 19->20 branch fall.
      const deadEndBranch = branch === 1 && !miningBranch && !vaultBranch && (depth === 15 || depth === 20)
      requireRule(branch === 0 || (branch === 1 && (miningBranch || vaultBranch || deadEndBranch)), 'unimplemented', 'Branch generation is not registered; destination must already exist')
      // DeadEndLevel.createItems has no floor item pipeline in the port; do not
      // resolve/clear a stored Bones record that could not be placed.
      const incomingBones = deadEndBranch ? null : this.pendingBones(depth, branch)
      const floor = branch === 1
        ? miningBranch
          ? this.dep.generateMiningLevel!(depth, this.w.seed, this.uniqueMiningOwner(depth).quest.type!, this.w.scheduler.nextActorId, this.saveData.payload.nextItemSequence, incomingBones)
          : deadEndBranch
            ? generateDeadEndFloor({ depth, branch: 1, levelId: `${DEAD_END_LEVEL_TYPE_ID}:${depth}:1`, nextActorId: this.w.scheduler.nextActorId, nextItemSequence: this.saveData.payload.nextItemSequence })
            : (() => {
                const city = this.w.levels.find(level => level.branch === 0 && level.depth === depth)
                const quest = city ? this.readImpQuestState(city) : null
                return this.dep.generateVaultLevel!(depth, this.w.seed, this.w.scheduler.nextActorId, this.saveData.payload.nextItemSequence, this.w.hero.heroClass, this.challengeMask(), quest?.rewardOptions)
              })()
        : this.dep.generateLevel(depth, this.w.seed, this.random, this.w.scheduler.nextActorId, this.saveData.payload.nextItemSequence, this.w, this.challengeMask(), incomingBones)
      // `Dungeon.newLevel` resets the flag, then `Bones.get` arms it only when
      // this boss floor actually received remains.
      ;(this.stats() as { qualifiedForBossRemainsBadge?: boolean }).qualifiedForBossRemainsBadge =
        Boolean(incomingBones) && branch === 0 && [5, 10, 15, 20, 25].includes(depth)
      requireRule(this.dep.validateMap(floor.map), 'unimplemented', 'Generated terrain cache disagrees with grid rules')
      map = clone(floor.map) as Mutable<MapState>; this.w.levels.push(map); const generatedMobs = clone(floor.mobs) as Mutable<MobState>[]; this.w.mobs.push(...generatedMobs); this.w.items.push(...clone(floor.items) as Mutable<ItemState>[]); this.w.actors.push(...clone(floor.actors ?? []) as Mutable<ActorState>[])
      this.w.scheduler.nextActorId = floor.nextActorId; this.saveData.payload.nextItemSequence = floor.nextItemSequence
      this.setChampionMobsToChampion(floor.mobsToChampion ?? this.championMobsToChampion())
      // Generated floors expose `entranceCell` (there is no `entryCell`); without
      // it a boss exit whose transition carries no `destinationCell` (the Goo
      // arena's) left `cell` undefined and descended nowhere.
      // Boss floors are built by a generator that returns no `entranceCell`;
      // keep `cell` null so the transition lookup below picks their entrance.
      if (cell === null && destinationType === undefined && falling === undefined) cell = (floor as { readonly entranceCell?: number }).entranceCell ?? null
      // Actor.init() adds every level mob when the floor loads, so Mob.onAdd
      // (firstAdded) scaling applies to a freshly generated floor. Floors that
      // already existed were added before the challenge started and keep
      // firstAdded=false upstream; they are not scaled here.
      for (const mob of generatedMobs) this.ascensionOnMobAdded(mob)
      this.initializeBossFloorState(map, generatedMobs)
      // `DemonSpawnerRoom.paint` increments Statistics.spawnersAlive and sets
      // spawnRecorded before `Level.create` returns. Reproduce that exactly for
      // each freshly generated floor (already-visited floors are not rebuilt).
      const spawners = generatedMobs.filter(mob => mob.typeId === 'mob:demon-spawner')
      for (const spawner of spawners) spawner.demonSpawnerSpawnRecorded = true
      if (spawners.length > 0) {
        const stats = this.stats()
        stats.spawnersAlive = Math.min(4, Number(stats.spawnersAlive ?? 0) + spawners.length)
      }
    }
    // `InterlevelScene.fall()` asks the freshly loaded level for `fallCell`
    // instead of using an entrance transition. `RegularLevel.fallCell` prefers
    // a passable, mob-free cell inside a PitRoom; the base rule retries
    // `randomRespawnCell` until the cell has no trap.
    if (cell === null && falling !== undefined) {
      cell = fallCellImpl.call(this, map, falling)
    }
    if (cell === null) {
      const transition = map.transitions.find(t => destinationType !== undefined ? normalizeLevelTransition(t, map!.branch).type === destinationType : branch === 1 ? t.type === 'branch-entrance' : t.kind === (goingUp ? 'exit' : 'entrance'))
      if (transition) cell = normalizeLevelTransition(transition, map.branch).centerCell
    }
    requireRule(cell !== null && Number.isInteger(cell) && cell >= 0 && cell < map.terrain.length && map.passable[cell] && !this.w.mobs.some(m => m.levelId === map!.id && m.hp > 0 && m.pos === cell), 'invalid-target', 'Destination entry is occupied or invalid')
    {
      const stats = this.stats() as { deepestFloor: number; qualifiedForNoKilling?: boolean; completedWithNoKilling?: boolean }
      if (branch === 0 && depth > stats.deepestFloor) stats.completedWithNoKilling = stats.qualifiedForNoKilling === true
      stats.qualifiedForNoKilling = branch === 0 && ![5, 10, 15, 20, 25].includes(depth)
    }
    this.stats().deepestFloor = Math.max(this.stats().deepestFloor, depth)
    this.w.currentLevelId = map.id; this.w.hero.levelId = map.id; this.w.hero.pos = cell; this.w.hero.previousPos = cell
    for (const mob of this.w.mobs) if (mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:demon-spawner') this.noteLandmark('DEMON_SPAWNER', map.depth)
    const paused = map.components.find(c => c.typeId === 'engine:floor-clock')
    const shift = changingMap ? this.w.hero.time - Number(paused?.data.pausedAt ?? 0) : 0
    for (const mob of this.w.mobs) { mob.active = mob.levelId === map.id && mob.hp > 0; if (mob.active) {
      mob.time = Math.fround(mob.time + shift)
      if (mob.hazardAssistUntil !== undefined) mob.hazardAssistUntil = Math.fround(mob.hazardAssistUntil + shift)
    } }
    map.components = map.components.filter(c => c.typeId !== 'engine:floor-clock')
    const locked = this.w.actors.find(a => a.active && a.typeId === 'buff:locked-floor')
    if (locked && !map.locked) { locked.active = false; this.w.hero.buffIds = this.w.hero.buffIds.filter(id => id !== locked.id) }
    // `Level.beforeTransition`: ChallengeArena does not persist between floors.
    const arena = this.w.actors.find(actor => actor.active && actor.typeId === CHALLENGE_ARENA_ACTOR_TYPE_ID && this.w.hero.buffIds.includes(actor.id))
    if (arena) {
      arena.active = false
      this.w.hero.buffIds = this.w.hero.buffIds.filter(id => id !== arena.id)
      this.w.actors = this.w.actors.filter(actor => actor.id !== arena.id)
    }
    for (const buff of this.w.actors) {
      if (buff.typeId === 'actor:mining-respawner') {
        const data = buff.components.find(c => c.typeId === 'engine:mining-respawner')!.data
        buff.active = buff.levelId === map.id
        if (buff.active && changingMap) {
          if (data.initialized !== true) { buff.time = Math.fround(this.w.hero.time + 150); data.initialized = true }
          else buff.time = Math.fround(Math.min(buff.time + shift, this.w.hero.time + 150))
        }
        continue
      }
      if (this.w.hero.buffIds.includes(buff.id)) buff.levelId = map.id
      else {
        const owner = this.w.mobs.find(mob => mob.buffIds.includes(buff.id))
        if (owner) {
          buff.active = owner.active && owner.hp > 0 && owner.levelId === map.id
          if (buff.active && changingMap) buff.time = Math.fround(buff.time + shift)
        } else buff.active = buff.levelId === map.id && buff.active
      }
    }
    this.w.scheduler.actorOrder = [this.w.hero.id, ...this.w.mobs.filter(m => m.active).map(m => m.id), ...this.w.actors.filter(a => a.active && a.levelId === map!.id).map(a => a.id)]
    // Dungeon.switchLevel: `hero.buff(AscensionChallenge).onLevelSwitch()` runs
    // after the hero position and actor list are installed; the GameScene enter
    // step below then calls `saySwitch()`.
    onAscensionLevelSwitch(this.ascensionContext())
    if (map.typeId === 'level:city-boss') ensureCityImpShopImpl.call(this)
    this.refreshVision(); this.emit('level', this.w.hero, null, { action: 'enter', depth })
    if (this.w.hero.active && this.w.hero.hp > 0) this.bossArenaEntry()
    if (this.w.hero.active && this.w.hero.hp > 0) sayAscensionSwitch(this.ascensionContext())
    const bounty = pointsInTalent(this.w.hero.talents, 'natures-bounty')
    if (bounty > 0) {
      const cap = 4 + 2 * (bounty - 1)
      const dropped = this.w.hero.naturesBountyDropped ?? 0
      if (dropped < cap) {
        const cell = map.terrain.findIndex(terrain => terrain === Terrain.HIGH_GRASS || terrain === Terrain.FURROWED_GRASS)
        if (cell >= 0) { this.spawnItem('item:berries', cell, 1); ;(this.w.hero as Mutable<HeroState>).naturesBountyDropped = dropped + 1 }
      }
    }
    const rations = pointsInTalent(this.w.hero.talents, 'cached-rations')
    if (rations > 0) {
      const cap = cachedRationsCap(rations)
      const dropped = this.w.hero.cachedRationsDropped ?? 0
      if (dropped < cap) {
        const cell = map.passable.findIndex((passable, index) => passable && !this.occupied().includes(index) && !map.heaps.some(heap => heap.cell === index))
        if (cell >= 0) { this.spawnItem('item:food', cell, 1); ;(this.w.hero as Mutable<HeroState>).cachedRationsDropped = dropped + 1 }
      }
    }
    const foresight = pointsInTalent(this.w.hero.talents, 'rogues-foresight')
    if (foresight > 0 && map.terrain.includes(Terrain.SECRET_DOOR) && this.random.Float() < roguesForesightChance(foresight)) {
      this.emit('log', this.w.hero, null, { action: 'rogues-foresight', depth })
    }
  }
