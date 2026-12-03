/**
 * Field of view, scry and awareness ticks — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { yogViewDistance, levelViewDistance } from './challenges'
import { farsightViewRadius, pointsInTalent, divineSenseRange } from './talents'
import { eyeOfNewtViewDistance, TRINKET_IDS, eyeOfNewtMindVisionRange } from './trinkets'
import { terrainFlags, TerrainFlag, Terrain } from './terrain'
import { computeFov, neighbours9, BallisticaFlags, FOV_ROUNDING } from './grid'
import { type Mutable, type HeroState, type JsonObject, type ComponentState, type ActorId, type Cell, type Depth } from './contracts'
import { requireRule } from './validation'
import { type ItemDefinition } from './content'
import { TALISMAN_MIN_SCRY_CHARGE, TALISMAN_MESSAGE_KEYS, talismanAdjustScryTarget, talismanConeAngle, discoverableMask, talismanSecretExp, talismanAwarenessDuration, talismanScryExp, talismanScryCharge } from './artifact-chains-toolkit'
import { coneAoe } from './cone'
import { MIMIC_TYPE_IDS } from './engine-constants'
import { addLandmarkToSystems, discoverVisibleLandmarks } from './notes'
import { CLERIC_BUFFS } from './cleric-spells'
import { poweredAllyImpl } from './cleric-allies'

export function refreshVisionImpl(this: Engine): void {
    const map = this.map()
    const blind = this.w.actors.some(a => a.active && a.typeId === 'buff:blindness' && a.components[0]?.data.targetId === this.w.hero.id)
    const bossArena = map.typeId === 'level:prison-boss' || map.typeId === 'level:caves-boss' || map.typeId === 'level:city-boss' || map.typeId === 'level:halls-boss'
    const yog = map.typeId === 'level:halls-boss' ? this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === map.id && mob.typeId === 'mob:yog') : undefined
    // `Level.viewDistance` is 2 under Into Darkness; YogDzewa clamps its own
    // boss-arena distance to 2 while DARKNESS is on.
    let levelRadius = map.typeId === 'level:halls-boss'
      ? yogViewDistance(yog ? (yog.yogPhase ?? 0) : 0, this.challengeMask(), !!yog)
      : levelViewDistance(this.challengeMask())
    // `Level.create` DARK feeling: viewDistance = round(5*viewDistance/8f).
    if (this.mapFeeling() === 'dark') levelRadius = Math.max(1, Math.round(5 * levelRadius / 8))
    // `Dungeon.observe`: `hero.viewDistance = light == null ? level.viewDistance
    // : Math.max(Light.DISTANCE=6, level.viewDistance)`, then `Level.updateFieldOfView`
    // applies Farsight and EyeOfNewt multipliers.
    const heroViewDistance = this.hasBuff(this.w.hero, 'buff:light') ? Math.max(6, levelRadius) : levelRadius
    const baseViewRadius = farsightViewRadius(heroViewDistance, pointsInTalent(this.w.hero.talents, 'farsight'))
    // Level.updateFieldOfView: hero viewDist = farsight * EyeOfNewt multiplier.
    const viewRadius = map.typeId === 'level:halls-boss'
      ? baseViewRadius
      : eyeOfNewtViewDistance(baseViewRadius, this.trinketLevel(TRINKET_IDS.eyeOfNewt))
    // `Level.updateFieldOfView`: the Warden sees through HIGH_GRASS and
    // FURROWED_GRASS (except during the unported MiningLevel fungi quest). The
    // dependency FOV has no blocking override, so the grass-aware map is built
    // here from the same LOS flags.
    const wardenGrassSight = this.w.hero.subclass === 'warden' && !blind && !this.w.developer.fullVision
    const wardenFov = (): boolean[] => {
      const blocking = map.terrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.LOS_BLOCKING) !== 0
        && terrain !== Terrain.HIGH_GRASS && terrain !== Terrain.FURROWED_GRASS)
      const x = this.w.hero.pos % map.width
      const y = Math.floor(this.w.hero.pos / map.width)
      return computeFov(map.width, map.height, x, y, blocking, viewRadius)
    }
    const fov = blind
      ? new Array<boolean>(map.terrain.length).fill(false)
      : this.w.developer.fullVision || (bossArena && map.typeId !== 'level:halls-boss')
        ? new Array<boolean>(map.terrain.length).fill(true)
        : wardenGrassSight
          ? wardenFov()
          : [...this.dep.fieldOfView(map, this.w.hero.pos, viewRadius)]
    map.heroFov = fov
    if (blind) map.heroFov[this.w.hero.pos] = true
    else for (const hawk of this.w.mobs) {
      if (!hawk.active || hawk.hp <= 0 || hawk.levelId !== map.id || hawk.summonerId !== this.w.hero.id || !hawk.hawkView) continue
      const hawkFov = this.dep.fieldOfView(map, hawk.pos, hawk.hawkView)
      for (let i = 0; i < hawkFov.length; i++) if (hawkFov[i]) map.heroFov[i] = true
    }
    // `Level.updateFieldOfView` merges `heroMindFov` into the hero's field of
    // view: `TalismanOfForesight.CharAwareness` marks the 3x3 around the sensed
    // char and `HeapAwareness` the 3x3 around a heap on the same floor. The
    // extra FOV is what reveals aware mobs/heaps through walls; `visited`,
    // `heap.seen` and fog all derive from `heroFov` below.
    for (const aware of this.w.hero.charAwareness ?? []) {
      if (aware.turns <= 0) continue
      const awareChar = this.w.hero.id === aware.charId
        ? this.w.hero
        : this.w.mobs.find(mob => mob.id === aware.charId && mob.active && mob.hp > 0 && mob.levelId === map.id)
      if (!awareChar || this.charProperties(awareChar).includes('OBJECT')) continue
      for (const offset of neighbours9(map.width)) {
        const cell = awareChar.pos + offset
        if (cell >= 0 && cell < map.heroFov.length) map.heroFov[cell] = true
      }
    }
    for (const aware of this.w.hero.heapAwareness ?? []) {
      if (aware.turns <= 0 || aware.depth !== map.depth || aware.branch !== map.branch) continue
      for (const offset of neighbours9(map.width)) {
        const cell = aware.pos + offset
        if (cell >= 0 && cell < map.heroFov.length) map.heroFov[cell] = true
      }
    }
    // `Level.updateFieldOfView`: MagicalSight.DISTANCE = 12. Upstream copies
    // `Level.discoverable` (non-wall-adjacent cells) in a rounded radius into
    // the field of view; it does not reveal mobs through walls.
    const magicalSight = this.magicalSightActive(this.w.hero) ? 12 : 0
    if (magicalSight > 0) {
      const discoverable = map.discoverable ?? discoverableMask(map.terrain, map.width)
      const rounding = FOV_ROUNDING[magicalSight]!
      const cx = this.w.hero.pos % map.width
      const cy = Math.floor(this.w.hero.pos / map.width)
      for (let y = Math.max(0, cy - magicalSight); y <= Math.min(map.height - 1, cy + magicalSight); y++) {
        const dy = Math.abs(cy - y)
        let left: number
        if (rounding[dy]! < dy) left = cx - rounding[dy]!
        else {
          left = magicalSight
          while (rounding[left]! < rounding[dy]!) left--
          left = cx - left
        }
        let right = Math.min(map.width - 1, cx + cx - left)
        left = Math.max(0, left)
        for (let cell = left + y * map.width; cell <= right + y * map.width; cell++) {
          if (discoverable[cell]) map.heroFov[cell] = true
        }
      }
    }
    // `Level.updateFieldOfView` heroMindFov: MindVision is unlimited, otherwise
    // Heightened Senses / an active DivineSenseTracker / EyeOfNewt. A powered
    // ally with its own tracker extends the same radius from its position.
    const hero = this.w.hero
    const heightened = pointsInTalent(hero.talents, 'heightened-senses')
    const divine = pointsInTalent(hero.talents, 'divine-sense')
    const tracker = this.clericBuffOf(hero, CLERIC_BUFFS.DivineSenseTracker)
    let mind = 0
    if ((hero.mindVision ?? 0) > 0) mind = Number.MAX_SAFE_INTEGER
    else {
      if (heightened > 0) mind = 1 + heightened
      if (tracker) mind = Math.max(mind, divineSenseRange(hero.heroClass, divine))
      mind = Math.max(mind, eyeOfNewtMindVisionRange(this.trinketLevel(TRINKET_IDS.eyeOfNewt)))
    }
    const powered = poweredAllyImpl.call(this)
    const ally = powered && this.clericBuffOf(powered, CLERIC_BUFFS.DivineSenseTracker) ? powered : undefined
    if (mind >= 1) {
      const chebyshev = (a: Cell, b: Cell): number => Math.max(
        Math.abs((a % map.width) - (b % map.width)),
        Math.abs(Math.floor(a / map.width) - Math.floor(b / map.width)),
      )
      const seen = new Set<number>()
      for (const mob of this.w.mobs) {
        if (!mob.active || mob.hp <= 0 || mob.levelId !== map.id || seen.has(mob.id)) continue
        seen.add(mob.id)
        if (MIMIC_TYPE_IDS.includes(mob.typeId) && mob.alignment === 'neutral' && mob.mimicStealthy === true) continue
        if (this.charProperties(mob).includes('OBJECT')) continue
        const p = mob.pos
        if (map.heroFov[p]) continue
        if (chebyshev(hero.pos, p) > mind && !(ally && chebyshev(ally.pos, p) <= mind)) continue
        for (const offset of neighbours9(map.width)) {
          const cell = p + offset
          if (cell >= 0 && cell < map.heroFov.length) map.heroFov[cell] = true
        }
      }
    }
    hero.fieldOfView = [...map.heroFov]
    // `Hero.checkVisibleMobs` landmark half runs after the FOV/fog update: only
    // what is visible now is recorded, once per (landmark, depth).
    for (const landmark of discoverVisibleLandmarks(this.w, map)) addLandmarkToSystems(this.w.systems, landmark, map.depth)
    map.visited = map.visited.map((v, i) => v || map.heroFov[i]!)
    for (const heap of map.heaps) if (map.heroFov[heap.cell]) heap.seen = true
    // Kept as a derived diagnostic (`Level` computes it locally upstream). It
    // includes MagicalSight's discoverable radius, which does not reveal mobs.
    const reportedMind = Math.max(mind, magicalSight)
    if (reportedMind > 0) (hero as Mutable<HeroState>).mindVisionRange = reportedMind
    else delete (hero as Partial<Mutable<HeroState>>).mindVisionRange
  }

/**
   * `Level.updateFieldOfView` SmokeScreen branch: smoke cells become LOS
   * blockers for non-ally characters. The Web hero is `ally`, so only mobs use
   * this path; the hero keeps normal sight.
   */
export function smokeBlockedFovImpl(this: Engine, cell: number, radius = 8): readonly boolean[] {
    const map = this.map()
    const smoke = map.hazards?.find(hazard => hazard.kind === 'smoke-screen' && hazard.levelId === map.id && hazard.cells.length > 0)
    if (!smoke) return this.dep.fieldOfView(map, cell, radius)
    const blocking = map.terrain.map(terrain => (terrainFlags(terrain) & TerrainFlag.LOS_BLOCKING) !== 0)
    for (const smokeCell of smoke.cells) {
      if (smokeCell >= 0 && smokeCell < blocking.length) blocking[smokeCell] = true
    }
    return computeFov(map.width, map.height, cell % map.width, Math.floor(cell / map.width), blocking, radius)
  }

/**
   * `TalismanOfForesight.execute(AC_SCRY)` + `scry.onSelect`
   * (TalismanOfForesight.java L77-L232). The Web command carries the selected
   * cell directly. The target is reflected when adjacent, clamped to `maxDist`
   * along its Ballistica, then the real ConeAOE reveals mapped cells, secret
   * traps/doors and char/heap awareness.
   */
export function scryImpl(this: Engine, id: string, cell: number): void {
    const hero = this.w.hero
    const item = this.w.items.find(entry => entry.id === id)
    requireRule(item && item.location.kind === 'equipped' && item.location.slot === 'artifact', 'invalid-target', 'Artifact must be equipped')
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const stats = definition?.kind === 'item' ? definition.artifact : undefined
    requireRule(stats?.active === 'scry', 'invalid-target', 'Artifact has no scry action')
    const data = this.artifactComponent(item)
    requireRule(data, 'invalid-save', 'Artifact state is missing')
    // `execute` returns before the action gate while MagicImmune.
    if (this.hasBuff(hero, 'buff:magic-immune')) return
    // `actions()` only offers SCRY while equipped and uncursed.
    requireRule(!item.cursed, 'invalid-target', 'A cursed talisman cannot scry')
    const charge = Math.trunc(Number(data.data.charge ?? 0))
    if (charge < TALISMAN_MIN_SCRY_CHARGE) {
      this.emit('log', hero, null, { action: 'talisman-low-charge', itemId: item.id, messageKey: TALISMAN_MESSAGE_KEYS.lowCharge }, hero.pos, hero.pos)
      return
    }
    requireRule(this.validCell(cell), 'invalid-target', 'Invalid scry target')
    requireRule(cell !== hero.pos, 'invalid-target', 'Invalid scry target')
    const map = this.map()
    const world = { width: map.width, height: map.height, passable: map.passable, solid: map.solid, avoid: map.pit }
    const adjusted = talismanAdjustScryTarget(hero.pos, cell, map.width, map.height, charge, item.level, world)
    const target = adjusted.target
    const distance = adjusted.distance
    requireRule(distance > 0, 'invalid-target', 'Invalid scry distance')
    const angle = talismanConeAngle(distance)
    const cone = coneAoe(hero.pos, target, Number.POSITIVE_INFINITY, angle, BallisticaFlags.STOP_TARGET, world)
    const discoverable = discoverableMask(map.terrain, map.width)
    const checked: number[] = []
    let mapped = 0
    let earnedExp = 0
    let secret = false
    for (const coneCell of cone.cells) {
      checked.push(coneCell)
      // `if (discoverable[cell] && !(mapped || visited)) { mapped = true; exp++ }`
      if (discoverable[coneCell] && !(map.mapped[coneCell] || map.visited[coneCell])) {
        map.mapped[coneCell] = true
        mapped++
        earnedExp++
      }
      const oldValue = map.terrain[coneCell] ?? Terrain.WALL
      if ((terrainFlags(oldValue) & TerrainFlag.SECRET) !== 0) {
        // `Dungeon.level.discover(cell)` + ScrollOfMagicMapping.discover particle
        // hook. discoverTrap() applies the same SECRET_TRAP/SECRET_DOOR reveal
        // and marks the trap object visible.
        this.discoverTrap(coneCell)
        earnedExp += talismanSecretExp(oldValue)
        secret = true
      }
      const ch = this.charAtCell(coneCell)
      if (ch && ch.id !== hero.id
        && (ch.alignment !== 'neutral' || MIMIC_TYPE_IDS.includes(ch.typeId))
        && ch.alignment !== hero.alignment) {
        this.addCharAwareness(ch.id, talismanAwarenessDuration(item.level))
        this.artifactProc(ch)
        if (!hero.fieldOfView[ch.pos]) earnedExp += 10
      }
      const heap = map.heaps.find(entry => entry.cell === coneCell)
      if (heap) {
        this.addHeapAwareness(heap.cell, map.depth, map.branch, talismanAwarenessDuration(item.level))
        if (!heap.seen) earnedExp += 10
      }
    }
    const exp = talismanScryExp(item.level, Number(data.data.exp ?? 0), earnedExp)
    if (exp.level !== item.level) {
      item.level = exp.level
      item.levelKnown = true
      this.emit('item', hero, null, { action: 'artifact-level-up', itemId: item.id, typeId: item.typeId, level: item.level, messageKey: TALISMAN_MESSAGE_KEYS.levelUp }, hero.pos, hero.pos)
    }
    data.data.exp = exp.exp
    const next = talismanScryCharge(charge, Number(data.data.partialCharge ?? 0), distance)
    data.data.charge = next.charge
    data.data.partialCharge = next.partialCharge
    // `Invisibility.dispel(curUser)` then `Talent.onArtifactUsed`.
    this.w.hero.invisible = 0
    this.onArtifactUsed()
    this.refreshVision()
    this.spend(hero, 1)
    this.emit('terrain', hero, null, {
      action: 'scry', target, requested: cell, cells: checked, mapped, secret,
      charge: next.charge, partialCharge: next.partialCharge, earnedExp, itemId: item.id,
      angle, distance,
    }, hero.pos, target)
  }

/** `Level.traps` snapshot from the map's `engine:traps` codec. */
export function trapEntriesImpl(this: Engine): readonly JsonObject[] {
    const component = (this.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
    return component && Array.isArray(component.data.traps) ? component.data.traps as readonly JsonObject[] : []
  }

/** `Buff.append(hero, TalismanOfForesight.CharAwareness, turns).charID`. */
export function addCharAwarenessImpl(this: Engine, charId: ActorId, turns: number): void {
    const hero = this.w.hero as Mutable<HeroState>
    hero.charAwareness = [...(hero.charAwareness ?? []), { charId, turns }]
  }

/**
   * `Buff.affect(hero, TalismanOfForesight.CharAwareness, turns).charID`:
   * `affect` keeps at most one instance per class, so an existing entry is
   * retargeted and its remaining duration extended instead of duplicated.
   */
export function affectCharAwarenessImpl(this: Engine, charId: ActorId, turns: number): void {
    const hero = this.w.hero as Mutable<HeroState>
    const entries = hero.charAwareness ?? []
    hero.charAwareness = entries.length === 0
      ? [{ charId, turns }]
      : [{ charId, turns: entries[0]!.turns + turns }, ...entries.slice(1)]
  }

/** `Buff.append(hero, TalismanOfForesight.HeapAwareness, turns).pos`. */
export function addHeapAwarenessImpl(this: Engine, pos: Cell, depth: Depth, branch: number, turns: number): void {
    const hero = this.w.hero as Mutable<HeroState>
    hero.heapAwareness = [...(hero.heapAwareness ?? []), { pos, depth, branch, turns }]
  }

/**
   * `CharAwareness.detach` / `HeapAwareness.detach` (each calls
   * `Dungeon.observe()` + `GameScene.updateFog()`), modelled by decrementing
   * the stored FlavourBuff durations once per hero turn and refreshing vision
   * when an entry expires.
   */
export function tickAwarenessImpl(this: Engine): void {
    const hero = this.w.hero as Mutable<HeroState>
    let changed = false
    if (hero.charAwareness !== undefined) {
      const next = hero.charAwareness.map(entry => ({ ...entry, turns: entry.turns - 1 })).filter(entry => entry.turns > 0)
      if (next.length !== hero.charAwareness.length || next.some((entry, index) => entry.turns !== hero.charAwareness![index]!.turns)) changed = true
      if (next.length === 0) delete (hero as Partial<Mutable<HeroState>>).charAwareness
      else hero.charAwareness = next
    }
    if (hero.heapAwareness !== undefined) {
      const next = hero.heapAwareness.map(entry => ({ ...entry, turns: entry.turns - 1 })).filter(entry => entry.turns > 0)
      if (next.length !== hero.heapAwareness.length || next.some((entry, index) => entry.turns !== hero.heapAwareness![index]!.turns)) changed = true
      if (next.length === 0) delete (hero as Partial<Mutable<HeroState>>).heapAwareness
      else hero.heapAwareness = next
    }
    if (changed) this.refreshVision()
  }
