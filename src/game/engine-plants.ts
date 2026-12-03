/**
 * Plants, seeds and grass terrain — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { camouflageDuration, genericProcChanceMultiplier } from './glyph-effects'
import { hasMagicImmunity } from './magic-immunity'
import { SHAKE_EARTHROOT, type Cell, type Mutable, type MapState, type CharState, type MobAiState, type HeroState, type MobState, type ComponentState, type JsonObject, type HazardState, type ItemState, type ContentId, type ActorState, type Depth } from './contracts'
import { pressCell as pressLevelCell, type PlantState as RuntimePlantState, isPlantKind, type PlantKind, type PlantMobState, type PlantChar, type PlantTrapInfo, type PlantCuredBuff, levelEarthrootArmor, boostSungrassHealth, createSungrassHealthState, type TimeBubbleState, decodeTimeBubble, encodeTimeBubble, resetTimeBubble, PLANT_DURATIONS, processTimeBubble, triggerTimeBubblePresses, disarmTimeBubble, type PlantSeedKind, PLANT_SEED_DEFAULT_PROBS, PLANT_SEED_DECK_ORDER, type PlantDropItem, PLANT_SEEDS, type PlantWorldContext, type PlantHero } from './plants'
import { Terrain } from './terrain'
import { type ItemDefinition } from './content'
import { sandalsGrassCharge, sandalsGrassChargeGain, type SandalsState, type SandalsSeedKind, isSandalsSeedKind } from './artifact-passives'
import { PLANT_EARTHROOT_ARMOR_COMPONENT, PLANT_SUNGRASS_HEALTH_COMPONENT, PLANT_TIME_BUBBLE_COMPONENT, PLANT_SEED_DECK_COMPONENT, plantDeckChances } from './engine-constants'
import { JavaRandom } from './random'
import { levelDropAllowed, DEWDROP_UPSTREAM_CLASS, CHALLENGE_BITS } from './challenges'
import { ITEM_IDS } from './content-ids'
import { readAscensionState } from './engine-ascension'
import { pointsInTalent } from './talents'
import { petrifiedSeedGrassLootMultiplier, TRINKET_IDS, petrifiedSeedStoneInsteadOfSeedChance } from './trinkets'

/**
 * `Hero.glyphLevel` (`Hero.java:1615-1627`): the worn armor's `hasGlyph`
 * result wins; otherwise a matching BodyForm glyph reports the armor's level
 * (or 0 when no armor is worn). `MagicalImmune` suppresses `Armor.hasGlyph`,
 * and HolyWard suppresses non-curse glyphs on non-Paladin heroes.
 */
function heroGlyphLevelImpl(this: Engine, glyph: string, curseGlyph: boolean): number {
    const hero = this.w.hero
    const armorId = hero.equipment.armor
    const armor = armorId ? this.w.items.find(item => item.id === armorId) : undefined
    const armorGlyph = armor?.components.find(component => component.typeId === 'content:armor')?.data.glyph
    const holyWard = !curseGlyph && hero.subclass !== 'paladin' && this.hasBuff(hero, 'buff:holy-ward')
    if (armor && armorGlyph === glyph && !hasMagicImmunity(this.w.actors, hero.id) && !holyWard) {
      return Math.max(-1, armor.level)
    }
    const bodyGlyph = (hero.bodyFormUntil ?? 0) > this.w.scheduler.now ? hero.bodyFormGlyph : undefined
    if (bodyGlyph === glyph) return armor ? armor.level : 0
    return -1
  }

/** `Char.glyphLevel` (`Char.java:759-774`): Aura lets allies borrow the hero's armor glyph. */
export function charGlyphLevelImpl(this: Engine, actor: CharState, glyph: string, curseGlyph: boolean): number {
    const hero = this.w.hero
    if (actor.id === hero.id) return heroGlyphLevelImpl.call(this, glyph, curseGlyph)
    if (actor.alignment !== hero.alignment) return -1
    if ((hero.auraUntil ?? 0) <= this.w.scheduler.now) return -1
    if (this.distance(actor.pos, hero.pos) > 2 && !this.hasBuff(actor, 'buff:life-link-spell')) return -1
    return heroGlyphLevelImpl.call(this, glyph, curseGlyph)
  }

/** `Glyph.genericProcChanceMultiplier`: Ring of Arcana plus Aura of Protection. */
export function glyphProcChanceMultiplierImpl(this: Engine, actor: CharState): number {
    const hero = this.w.hero
    const arcana = actor.kind === 'hero' ? this.enchantPowerMultiplier() : 1
    const auraCovers = actor.alignment === hero.alignment
      && (hero.auraUntil ?? 0) > this.w.scheduler.now
      && (this.distance(actor.pos, hero.pos) <= 2 || this.hasBuff(actor, 'buff:life-link-spell'))
    return genericProcChanceMultiplier(arcana, auraCovers, pointsInTalent(hero.talents, 'aura-of-protection'))
  }

export function camouflageGlyphLevelImpl(this: Engine, target: PlantChar): number {
    const actor = this.mutablePlantChar(target)
    return actor ? charGlyphLevelImpl.call(this, actor, 'camouflage', false) : -1
  }

/** `Camouflage.activate`: `Buff.prolong(Invisibility)` for a glyph-bearing trampler. */
export function activateCamouflageImpl(this: Engine, target: PlantChar, level: number): void {
    if (level === -1) return
    const actor = this.mutablePlantChar(target)
    if (!actor) return
    const turns = camouflageDuration(level, glyphProcChanceMultiplierImpl.call(this, actor))
    if (turns <= 0) return
    actor.invisible = Math.max(actor.invisible, turns)
    this.emit('buff', actor, null, { action: 'glyph-camouflage', turns }, actor.pos, actor.pos)
  }

/**
   * `Level.pressCell(cell, hard)`: terrain switch (trap/high grass/well/door),
   * then the trap press, then the plant press, then the hard-press web clear.
   * `plants.ts` owns the ordering and every effect parameter; the engine only
   * supplies the world callbacks and emits the event log.
   */
export function pressCellImpl(this: Engine, cell: Cell, hard = true): void {
    const plantBefore = this.plantAtCell(cell)
    const result = pressLevelCell(this.plantContext(), cell, hard)
    // Web compatibility: fixed test scenarios and old saves can carry an armed
    // trap on plain terrain (upstream painters always pair a trap with TRAP or
    // SECRET_TRAP terrain, so a generated floor never reaches this branch). Hard
    // presses still trigger those traps exactly once.
    if (hard && !result.trapTriggered && !result.trapDelayed && this.plantTrapAt(cell) !== null) {
      const terrain = this.map().terrain[cell]
      if (terrain !== Terrain.TRAP && terrain !== Terrain.SECRET_TRAP && terrain !== Terrain.INACTIVE_TRAP) {
        this.triggerTrap(cell)
      }
    }
    if (result.trampled) {
      const trampler = this.charAtCell(cell) ?? this.w.hero
      this.emit('terrain', trampler, null, { action: 'grass-trample', cell }, cell, cell)
      // `HighGrass.trample` calls `Camouflage.activate(ch, ch.glyphLevel(...))`
      // for the trampler; the plant module invokes the same callback.
    }
    if (result.plantTriggered && plantBefore !== null) {
      // `Earthroot.activate` (`:58`): the burst and `PixelScene.shake(1, 0.4f)`
      // only play while the plant sits in the hero's field of view.
      const earthrootVisible = plantBefore.kind === 'earthroot' && this.map().heroFov[cell] === true
      const shake: JsonObject = earthrootVisible ? { shake: SHAKE_EARTHROOT, earth: true } : {}
      this.emit('terrain', this.w.hero, null, { action: 'plant-trigger', kind: plantBefore.kind, cell, ...shake }, cell, cell)
    }
  }

/** `Level.plants` snapshot for the current floor, filtered through the codec's kind check. */
export function levelPlantsImpl(this: Engine): RuntimePlantState[] {
    const raw = this.map().plants
    if (!raw) return []
    return raw.filter(plant => isPlantKind(plant.kind)).map(plant => ({ kind: plant.kind as PlantKind, pos: plant.pos }))
  }

export function writeLevelPlantsImpl(this: Engine, plants: readonly RuntimePlantState[]): void {
    const map = this.map() as Mutable<MapState>
    map.plants = [...plants]
      .sort((a, b) => a.pos - b.pos)
      .map(plant => ({ kind: plant.kind, pos: plant.pos }))
  }

export function plantAtCellImpl(this: Engine, cell: number): RuntimePlantState | null {
    return this.levelPlants().find(plant => plant.pos === cell) ?? null
  }

export function storeLevelPlantImpl(this: Engine, plant: RuntimePlantState): void {
    const plants = this.levelPlants().filter(entry => entry.pos !== plant.pos)
    plants.push(plant)
    this.writeLevelPlants(plants)
    this.emit('terrain', this.w.hero, null, { action: 'plant-planted', kind: plant.kind, cell: plant.pos }, null, plant.pos)
  }

export function uprootLevelPlantImpl(this: Engine, cell: number): void {
    this.writeLevelPlants(this.levelPlants().filter(plant => plant.pos !== cell))
  }

export function charAtCellImpl(this: Engine, cell: number): Mutable<CharState> | null {
    if (this.w.hero.active && this.w.hero.hp > 0 && this.w.hero.pos === cell) return this.w.hero
    return this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.pos === cell) ?? null
  }

export function plantHeroSpeedImpl(this: Engine): number {
    const delay = Number(this.dep.actionDelay(this.w.hero, 'move', this.w))
    return Number.isFinite(delay) && delay > 0 ? Math.fround(1 / delay) : 1
  }

export function plantMobStateImpl(this: Engine, ai: MobAiState): PlantMobState {
    switch (ai) {
      case 'sleeping': return 'sleeping'
      case 'hunting': return 'hunting'
      case 'fleeing': return 'fleeing'
      case 'passive': return 'passive'
      default: return 'wandering'
    }
  }

/** `Char` projection the plants module reasons about. */
export function plantCharImpl(this: Engine, actor: CharState): PlantChar {
    if (actor.kind === 'hero') {
      const hero = actor as HeroState
      return {
        kind: 'hero', id: hero.id, pos: hero.pos, hp: hero.hp, ht: hero.ht,
        heroClass: hero.heroClass, subclass: hero.subclass ?? 'none', level: hero.level,
        speed: this.plantHeroSpeed(), rooted: hero.rooted,
        flying: hero.flying || (hero.levitating ?? 0) > 0,
      }
    }
    const properties = (this.dep.definitions.get(actor.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties ?? []
    return {
      kind: 'mob', id: actor.id, pos: actor.pos, hp: actor.hp, ht: actor.ht,
      immovable: properties.includes('IMMOVABLE'), state: this.plantMobState((actor as MobState).ai),
    }
  }

export function mutablePlantCharImpl(this: Engine, target: PlantChar): Mutable<CharState> | null {
    if (target.kind === 'hero') return this.w.hero.id === target.id ? this.w.hero : null
    return this.w.mobs.find(mob => mob.id === target.id) ?? null
  }

/** `Level.entrance()` / `Level.exit()` for the plant context. */
export function transitionCellImpl(this: Engine, kind: 'entrance' | 'exit'): number {
    const transition = this.map().transitions.find(entry => entry.kind === kind)
    return transition?.cells[0] ?? 0
  }

/** `Level.traps.get(cell)` plus `Trap.disarmedByActivation`. */
export function plantTrapAtImpl(this: Engine, cell: number): PlantTrapInfo | null {
    const component = (this.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
    const traps = component && Array.isArray(component.data.traps) ? component.data.traps as readonly JsonObject[] : []
    const trap = traps.find(entry => Number(entry.cell) === cell)
    return trap ? { disarmedByActivation: trap.disarmedByActivation !== false } : null
  }

export function discoverTrapImpl(this: Engine, cell: number): void {
    const terrain = this.map().terrain[cell]
    if (terrain === Terrain.SECRET_TRAP) this.setTerrain(cell, Terrain.TRAP)
    else if (terrain === Terrain.SECRET_DOOR) this.setTerrain(cell, Terrain.DOOR)
    const component = (this.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
    const traps = component && Array.isArray(component.data.traps) ? component.data.traps as Mutable<JsonObject>[] : []
    for (const trap of traps) if (Number(trap.cell) === cell) trap.visible = true
    this.emit('terrain', this.w.hero, null, { action: 'discover', cell }, null, cell)
  }

export function disarmTrapImpl(this: Engine, cell: number): void {
    this.setTerrain(cell, Terrain.INACTIVE_TRAP)
    const component = (this.map().components as readonly ComponentState[]).find(entry => entry.typeId === 'engine:traps')
    const traps = component && Array.isArray(component.data.traps) ? component.data.traps as Mutable<JsonObject>[] : []
    for (const trap of traps) if (Number(trap.cell) === cell) trap.active = false
    this.emit('terrain', this.w.hero, null, { action: 'trap-disarmed', cell }, null, cell)
  }

export function clearWebImpl(this: Engine, cell: number): void {
    const map = this.map() as Mutable<MapState>
    const hazards = map.hazards as Mutable<Mutable<HazardState>>[] | undefined
    if (!hazards) return
    for (const hazard of hazards) {
      if (hazard.kind !== 'web') continue
      const index = hazard.cells.indexOf(cell)
      if (index < 0) continue
      hazard.cells = hazard.cells.filter((_, position) => position !== index)
      if (hazard.intensity) hazard.intensity = hazard.intensity.filter((_, position) => position !== index)
    }
  }

export function enterDoorImpl(this: Engine, cell: number): void {
    if (this.map().terrain[cell] !== Terrain.DOOR) return
    this.setTerrain(cell, Terrain.OPEN_DOOR)
    this.emit('terrain', this.w.hero, null, { action: 'door-open', cell }, null, cell)
  }

/**
   * `WellWater.affectCell` is a blob interaction (WaterOfHealth/WaterOfAwareness)
   * that this port does not model; the press is recorded instead of silently
   * pretending the well ran.
   */
export function affectWellImpl(this: Engine, cell: number): void {
    this.emit('log', this.w.hero, null, { action: 'well-water-unimplemented', cell })
  }

/** `Level.randomDestination`: `Int(length)` until a passable cell is found. */
export function plantRandomDestinationImpl(this: Engine, _actor: Mutable<CharState> | null): number {
    const map = this.map()
    for (;;) {
      const cell = this.random.Int(map.terrain.length)
      // `openSpace` is not represented in MapState; LARGE mobs use the same set.
      if (map.passable[cell] === true) return cell
    }
  }

/** `Mob.beckon(cell)`: notice() then keep HUNTING/FLEEING, otherwise WANDER. */
export function beckonPlantMobImpl(this: Engine, target: PlantChar, cell: number): void {
    const actor = this.mutablePlantChar(target)
    if (!actor || actor.kind !== 'mob') return
    const mob = actor as Mutable<MobState>
    if (mob.typeId === 'mob:crystal-guardian' && mob.ai === 'sleeping') return
    mob.alerted = true
    mob.enemySeen = true
    if (mob.ai !== 'hunting' && mob.ai !== 'fleeing') mob.ai = 'wandering'
    mob.target = cell
  }

/** `SandalsOfNature.Naturalism`: item level of the worn Sandals, null when absent. */
export function plantNaturalismImpl(this: Engine, target: PlantChar): { readonly itemLevel: number; readonly cursed: boolean } | null {
    if (target.kind !== 'hero') return null
    const artifactId = this.w.hero.equipment.artifact
    const sandals = artifactId ? this.w.items.find(item => item.id === artifactId) : undefined
    const definition = sandals ? this.dep.definitions.get(sandals.typeId) as ItemDefinition | undefined : undefined
    if (!sandals || definition?.artifact?.passive !== 'sandals') return null
    return { itemLevel: sandals.level, cursed: sandals.cursed }
  }

/**
   * `SandalsOfNature.Naturalism.charge()` (SandalsOfNature.java L272-L286):
   * each trampled high-grass cell adds `(3f + 2*level())/6f` charge (0.5 at +0,
   * 1.5 at +3) times `RingOfEnergy.artifactChargeMultiplier`. `Naturalism`
   * returns early for cursed sandals or MagicImmune; `equippedArtifact`
   * already filters cursed artifacts and this port has no MagicImmune buff.
   */
export function plantChargeNaturalismImpl(this: Engine, target: PlantChar): void {
    if (target.kind !== 'hero') return
    const sandals = this.equippedArtifact('sandals')
    if (!sandals) return
    const state = this.sandalsState(sandals.item, sandals.data)
    const gained = sandalsGrassCharge(state, sandalsGrassChargeGain(sandals.item.level, this.artifactChargeMultiplier()))
    if (gained.charge === state.charge && gained.partialCharge === state.partialCharge) return
    sandals.data.data.charge = gained.charge
    sandals.data.data.partialCharge = gained.partialCharge
    this.emit('item', this.w.hero, null, {
      action: 'sandals-charge', itemId: sandals.item.id, charge: gained.charge, partialCharge: gained.partialCharge,
    }, this.w.hero.pos, this.w.hero.pos)
  }

/** Reads the persisted `SandalsOfNature.seeds`/`curSeedEffect`/charge state. */
export function sandalsStateImpl(this: Engine, item: ItemState, data: ComponentState): SandalsState {
    const rawSeeds = Array.isArray(data.data.seeds) ? data.data.seeds : []
    const seeds: SandalsSeedKind[] = []
    for (const seed of rawSeeds) if (isSandalsSeedKind(seed) && !seeds.includes(seed)) seeds.push(seed)
    return {
      level: Math.trunc(item.level),
      charge: Math.trunc(Number(data.data.charge ?? 0)),
      partialCharge: Number(data.data.partialCharge ?? 0),
      seeds,
      curSeedEffect: isSandalsSeedKind(data.data.curSeedEffect) ? data.data.curSeedEffect : null,
    }
  }

/** The equipped `ChaliceOfBlood.chaliceRegen` snapshot for `Regeneration`. */
export function chaliceRegenInputImpl(this: Engine): { level: number; cursed: boolean; artifactChargeMultiplier: number } | null {
    const artifactId = this.w.hero.equipment.artifact
    const item = artifactId ? this.w.items.find(entry => entry.id === artifactId) : undefined
    const definition = item ? this.dep.definitions.get(item.typeId) as ItemDefinition | undefined : undefined
    if (!item || item.location.kind !== 'equipped' || item.location.slot !== 'artifact') return null
    if (definition?.kind !== 'item' || definition.artifact?.passive !== 'chalice') return null
    return { level: item.level, cursed: item.cursed, artifactChargeMultiplier: this.artifactChargeMultiplier() }
  }

export function detachPlantBuffImpl(this: Engine, target: PlantChar, buff: PlantCuredBuff): void {
    const actor = this.mutablePlantChar(target)
    if (!actor) return
    // `drowsy`/`slow` have no standalone buff in this port; the rest map 1:1.
    if (buff === 'drowsy' || buff === 'slow') return
    this.removeBuffType(actor, `buff:${buff}`)
  }

/** `Buff.prolong`: add turns to an existing buff, otherwise attach it. */
export function prolongNamedBuffImpl(this: Engine, actor: Mutable<CharState>, kind: 'blindness' | 'cripple' | 'vertigo' | 'frost' | 'haste' | 'chill', turns: number): void {
    const existing = this.w.actors.find(entry => entry.active && entry.typeId === `buff:${kind}` && entry.components[0]?.data.targetId === actor.id)
    if (existing) { existing.components[0]!.data.left = Number(existing.components[0]!.data.left) + turns; return }
    this.addBuff(actor, kind, turns)
  }

export function attachPlantBuffImpl(this: Engine, actor: Mutable<CharState>, typeId: ContentId, componentId: ContentId, data: Mutable<JsonObject>, priority = -30): void {
    if (actor.typeId === 'mob:crystal-spire' || (actor.typeId === 'mob:gnoll-geomancer' && (actor as Mutable<MobState>).ai === 'sleeping')) return
    const id = this.w.scheduler.nextActorId++
    const buff: Mutable<ActorState> = {
      id, typeId, kind: 'buff', levelId: actor.levelId, time: this.w.scheduler.now, priority, active: true,
      components: [{ typeId: componentId, version: 1, data }],
    }
    this.w.actors.push(buff)
    actor.buffIds.push(id)
    this.w.scheduler.actorOrder.push(id)
    this.emit('buff', actor, null, { action: 'attach', typeId }, actor.pos, actor.pos)
  }

export function plantBarkskinImpl(this: Engine, target: PlantChar, level: number): void {
    const actor = this.mutablePlantChar(target)
    if (!actor || actor.kind !== 'hero') return
    // `Barkskin.conditionallyAppend`: only the strongest level applies. The Web
    // hero stores a flat armor value; Barkskin's own interval/decay is not
    // modeled (see the batch report).
    const hero = actor as Mutable<HeroState>
    hero.barkskin = Math.max(hero.barkskin ?? 0, Math.max(0, Math.trunc(level)))
    this.emit('buff', hero, null, { action: 'barkskin', armor: hero.barkskin }, hero.pos, hero.pos)
  }

/** `Earthroot.Armor.level(ch.HT)`: re-anchor on the target's cell, raise only. */
export function plantEarthrootArmorImpl(this: Engine, target: PlantChar, hitPoints: number): void {
    const actor = this.mutablePlantChar(target)
    if (!actor) return
    const existing = this.w.actors.find(entry => entry.active && entry.typeId === 'buff:earthroot-armor' && entry.components[0]?.data.targetId === actor.id)
    if (existing) {
      const state = levelEarthrootArmor(
        { pos: Number(existing.components[0]!.data.pos), level: Number(existing.components[0]!.data.level) },
        actor.pos, hitPoints,
      )
      existing.components[0]!.data.pos = state.pos
      existing.components[0]!.data.level = state.level
      return
    }
    this.attachPlantBuff(actor, 'buff:earthroot-armor', PLANT_EARTHROOT_ARMOR_COMPONENT, {
      targetId: actor.id, pos: actor.pos, level: Math.max(1, Math.trunc(hitPoints)),
    })
  }

/** `Sungrass.Health.boost(ch.HT)`: add healing and re-anchor. */
export function plantSungrassHealthImpl(this: Engine, target: PlantChar, hitPoints: number): void {
    const actor = this.mutablePlantChar(target)
    if (!actor) return
    const existing = this.w.actors.find(entry => entry.active && entry.typeId === 'buff:sungrass-health' && entry.components[0]?.data.targetId === actor.id)
    if (existing) {
      const state = boostSungrassHealth(
        { pos: Number(existing.components[0]!.data.pos), partialHeal: Number(existing.components[0]!.data.partialHeal), level: Number(existing.components[0]!.data.level) },
        Math.max(1, Math.trunc(hitPoints)), actor.pos,
      )
      existing.components[0]!.data.pos = state.pos
      existing.components[0]!.data.partialHeal = state.partialHeal
      existing.components[0]!.data.level = state.level
      return
    }
    const state = createSungrassHealthState(actor.pos, Math.max(1, Math.trunc(hitPoints)))
    this.attachPlantBuff(actor, 'buff:sungrass-health', PLANT_SUNGRASS_HEALTH_COMPONENT, {
      targetId: actor.id, pos: state.pos, partialHeal: state.partialHeal, level: state.level,
    }, -1)
  }

/**
   * `FireImbue`/`FrostImbue`/`ToxicImbue`: the Warden-only plant buffs. Their
   * on-hit procs are not modeled yet; the timed buff itself is real state so a
   * later batch can hook it without moving the attachment.
   */
export function plantImbueImpl(this: Engine, target: PlantChar, kind: 'fire-imbue' | 'frost-imbue' | 'toxic-imbue', duration: number): void {
    const actor = this.mutablePlantChar(target)
    if (!actor) return
    const typeId = `buff:${kind}` as ContentId
    const existing = this.w.actors.find(entry => entry.active && entry.typeId === typeId && entry.components[0]?.data.targetId === actor.id)
    if (existing) { existing.components[0]!.data.left = Number(existing.components[0]!.data.left) + duration; return }
    this.attachPlantBuff(actor, typeId, `engine:${kind}` as ContentId, { targetId: actor.id, left: duration })
  }

/** `AdrenalineSurge.reset(boost, interval)`: storage + duration; the speed boost is not modeled. */
export function plantAdrenalineSurgeImpl(this: Engine, target: PlantChar, boost: number, interval: number): void {
    const actor = this.mutablePlantChar(target)
    if (!actor) return
    const existing = this.w.actors.find(entry => entry.active && entry.typeId === 'buff:adrenaline-surge' && entry.components[0]?.data.targetId === actor.id)
    if (existing) {
      existing.components[0]!.data.left = interval
      existing.components[0]!.data.boost = boost
      existing.components[0]!.data.interval = interval
      return
    }
    this.attachPlantBuff(actor, 'buff:adrenaline-surge', 'engine:adrenaline-surge', { targetId: actor.id, left: interval, boost, interval })
  }

export function readTimeBubbleImpl(this: Engine, target: PlantChar): TimeBubbleState | null {
    const actor = this.mutablePlantChar(target)
    if (!actor) return null
    const component = actor.components.find(entry => entry.typeId === PLANT_TIME_BUBBLE_COMPONENT)
    if (!component) return null
    try {
      return decodeTimeBubble({ version: component.version, left: component.data.left, presses: component.data.presses })
    } catch {
      return null
    }
  }

export function writeTimeBubbleImpl(this: Engine, target: PlantChar, state: TimeBubbleState | null): void {
    const actor = this.mutablePlantChar(target)
    if (!actor) return
    const components = actor.components as Mutable<ComponentState>[]
    const index = components.findIndex(entry => entry.typeId === PLANT_TIME_BUBBLE_COMPONENT)
    if (state === null) {
      if (index >= 0) components.splice(index, 1)
      return
    }
    const encoded = encodeTimeBubble(state)
    const data: Mutable<JsonObject> = { left: encoded.left, presses: [...encoded.presses] }
    if (index >= 0) components[index] = { typeId: PLANT_TIME_BUBBLE_COMPONENT, version: 1, data }
    else components.push({ typeId: PLANT_TIME_BUBBLE_COMPONENT, version: 1, data })
  }

/** `Swiftthistle.activate`: `Buff.affect(TimeBubble).reset()`. */
export function plantTimeBubbleImpl(this: Engine, target: PlantChar): void {
    const actor = this.mutablePlantChar(target)
    if (actor === null) return
    const next = resetTimeBubble(this.readTimeBubble(target), PLANT_DURATIONS.timeBubbleTurns)
    this.writeTimeBubble(target, next)
    this.emit('buff', actor, null, { action: 'time-bubble', left: next.left }, actor.pos, actor.pos)
  }

/**
   * `Char.spendConstant` hook: while a TimeBubble is active, spent time drains
   * `left` instead of the ordinary constant and detaches (triggering the stored
   * presses) once it is exhausted.
   */
export function processTimeBubbleImpl(this: Engine, actor: Mutable<ActorState>, time: number): boolean {
    if (time <= 0 || (actor.kind !== 'hero' && actor.kind !== 'mob')) return false
    const char = actor as Mutable<CharState>
    const component = char.components.find(entry => entry.typeId === PLANT_TIME_BUBBLE_COMPONENT)
    if (!component) return false
    let state: TimeBubbleState
    try {
      state = decodeTimeBubble({ version: component.version, left: component.data.left, presses: component.data.presses })
    } catch {
      // A malformed codec still owns this actor's constant: upstream has a
      // TimeBubble buff and therefore does not advance actor time.
      return true
    }
    const result = processTimeBubble(state, time)
    if (result.state !== null) {
      component.data.left = result.state.left
      component.data.presses = [...result.state.presses]
      return true
    }
    char.components = char.components.filter(entry => entry.typeId !== PLANT_TIME_BUBBLE_COMPONENT) as Mutable<ComponentState>[]
    this.emit('buff', char, null, { action: 'time-bubble-detach' }, char.pos, char.pos)
    // `TimeBubble.detach` -> `triggerPresses()` at VFX priority; the port
    // resolves them synchronously because there is no presentation queue.
    triggerTimeBubblePresses(this.plantContext(), state.presses)
    return true
  }

/** `Level.beforeTransition`: disarm TimeBubble presses without detaching the buff. */
export function disarmTimeBubbleOnHeroImpl(this: Engine): void {
    const hero = this.w.hero
    const target = this.plantChar(hero)
    const state = this.readTimeBubble(target)
    if (state === null) return
    disarmTimeBubble(this.plantContext(), target, state)
  }

/** `Fadeleaf` Warden branch: `InterlevelScene.Mode.RETURN` one floor up at the exit. */
export function plantReturnOneFloorImpl(this: Engine): void {
    const depth = Math.max(1, this.map().depth - 1)
    if (depth === this.map().depth) {
      this.emit('log', this.w.hero, null, { action: 'fadeleaf-return-blocked', depth })
      return
    }
    try {
      // `returnPos = -2` resolves to the destination's regular exit cell, which
      // `changeFloor(depth, null)` selects for an upward transition.
      this.changeFloor(depth as Depth, null)
    } catch {
      this.emit('log', this.w.hero, null, { action: 'fadeleaf-return-blocked', depth })
    }
  }

/** `Freezing.affect(cell)`: Frost (x3 in water), extinguish Fire, freeze heaps. */
export function freezePlantCellImpl(this: Engine, cell: number): void {
    const map = this.map() as Mutable<MapState>
    const hazards = map.hazards as Mutable<Mutable<HazardState>>[] | undefined
    if (hazards) {
      for (const hazard of hazards) {
        if (hazard.kind !== 'fire') continue
        const index = hazard.cells.indexOf(cell)
        if (index < 0) continue
        hazard.cells = hazard.cells.filter((_, position) => position !== index)
        if (hazard.intensity) hazard.intensity = hazard.intensity.filter((_, position) => position !== index)
      }
    }
    const actor = this.charAtCell(cell)
    if (actor) this.prolongNamedBuff(actor, 'frost', map.water[cell] ? 30 : 10)
    // Heap.freeze is not represented in HeapState; recorded as a gap.
  }

/** The `Generator.Category.SEED` deck draw used by HighGrass and Seedpod. */
export function drawPlantSeedDeckImpl(this: Engine): PlantSeedKind {
    const systems = this.w.systems as Mutable<ComponentState>[]
    let deck = systems.find(entry => entry.typeId === PLANT_SEED_DECK_COMPONENT)
    if (!deck) {
      deck = {
        typeId: PLANT_SEED_DECK_COMPONENT, version: 1,
        data: { seed: null, dropped: 0, probs: [...PLANT_SEED_DEFAULT_PROBS] },
      }
      systems.push(deck)
    }
    // `Generator.fullReset` draws `cat.seed = Random.Long()` once per run. The
    // Web engine has no run-scoped Generator, so the long is drawn lazily on the
    // first SEED deck use (recorded as a deviation).
    if (deck.data.seed === null) deck.data.seed = this.random.Long().toString(10)
    const stream = new JavaRandom(String(deck.data.seed))
    const dropped = Number(deck.data.dropped)
    for (let index = 0; index < dropped; index++) stream.nextLong()
    let probs = deck.data.probs as number[]
    let index = plantDeckChances(stream, probs)
    if (index < 0) {
      probs = [...PLANT_SEED_DEFAULT_PROBS]
      deck.data.probs = probs
      index = plantDeckChances(stream, probs)
    }
    probs[index] = probs[index]! - 1
    deck.data.dropped = dropped + 1
    return PLANT_SEED_DECK_ORDER[index]!
  }

/** `Level.drop` for the plants module's seed/dew/berry drops. */
export function dropPlantItemImpl(this: Engine, item: PlantDropItem, cell: number, _fromCell?: number): void {
    switch (item.kind) {
      case 'seed': this.spawnItem(PLANT_SEEDS[item.seed].typeId as ContentId, cell, 1); return
      case 'random-seed': this.spawnItem(PLANT_SEEDS[this.drawPlantSeedDeck()].typeId as ContentId, cell, 1); return
      case 'dewdrop':
        // `Level.drop` -> `Challenges.isItemBlocked`: NO_HERBALISM swallows
        // every Dewdrop (plants and high-grass) but not other drops.
        if (!levelDropAllowed(this.challengeMask(), { typeId: ITEM_IDS.dewdrop, upstreamClass: DEWDROP_UPSTREAM_CLASS })) {
          this.emit('log', this.w.hero, null, { action: 'dewdrop-blocked', cell, messageKey: 'challenges.no_herbalism' }, this.w.hero.pos, cell)
          return
        }
        this.spawnItem('item:dewdrop', cell, 1); return
      case 'berry': this.spawnItem('item:berries', cell, 1); return
      case 'random-stone':
        // `Generator.Category.STONE` has no registered content ids/factories.
        this.emit('log', this.w.hero, null, { action: 'plant-stone-drop-unimplemented', cell })
        return
      case 'blandfruit':
        // Blandfruit item content is not registered yet.
        this.emit('log', this.w.hero, null, { action: 'plant-blandfruit-drop-unimplemented', cell })
        return
    }
  }

/** `Plant.Seed.execute(AC_PLANT)` helper: detach one seed from the backpack. */
export function detachPlantSeedImpl(this: Engine, seed: PlantSeedKind): void {
    const typeId = PLANT_SEEDS[seed].typeId
    const item = this.w.items.find(entry => entry.typeId === typeId && entry.location.kind === 'inventory' && entry.location.ownerId === this.w.hero.id)
    if (!item) return
    this.consume(item as Mutable<ItemState>, 'consume')
  }

/** Explicit adapter for every `PlantWorldContext` callback. */
export function plantContextImpl(this: Engine): PlantWorldContext {
    const map = () => this.map()
    return {
      rng: { float: () => this.random.Float(), int: max => this.random.Int(max) },
      depth: () => map().depth,
      // `Dungeon.scalingDepth()`: 26 during the ascension challenge.
      scalingDepth: () => readAscensionState(this.w) !== null ? 26 : map().depth,
      width: () => map().width,
      length: () => map().terrain.length,
      terrain: cell => map().terrain[cell] ?? Terrain.WALL,
      setTerrain: (cell, terrain) => this.setTerrain(cell, terrain),
      updateMap: () => {},
      solid: cell => map().solid[cell] === true,
      passable: cell => map().passable[cell] === true,
      pit: cell => map().pit[cell] === true,
      heroFov: cell => map().heroFov[cell] === true,
      entrance: () => this.transitionCell('entrance'),
      exit: () => this.transitionCell('exit'),
      hasHeap: cell => map().heaps.some(heap => heap.cell === cell),
      targetAt: cell => {
        const actor = this.charAtCell(cell)
        return actor ? this.plantChar(actor) : null
      },
      hero: () => this.w.hero.active && this.w.hero.hp > 0 ? this.plantChar(this.w.hero) as PlantHero : null,
      lotuses: () => this.w.mobs
        .filter(mob => mob.active && mob.hp > 0 && mob.typeId === 'mob:lotus' && mob.levelId === map().id)
        .map(mob => ({ pos: mob.pos, wandLevel: mob.lotusWandLevel ?? 0 })),
      talentPoints: talent => pointsInTalent(this.w.hero.talents, talent),
      interruptHero: () => { this.w.hero.ready = false },
      clearHeroAction: () => {},
      interfloorTeleportAllowed: () => !map().locked && !this.heroCarriesAmulet(),
      beforeLevelTransition: () => this.disarmTimeBubbleOnHero(),
      returnOneFloor: () => this.plantReturnOneFloor(),
      teleport: target => {
        const actor = this.mutablePlantChar(target)
        if (actor) this.teleportChar(actor)
      },
      mobRandomDestination: target => this.plantRandomDestination(this.mutablePlantChar(target)),
      beckonMob: (target, cell) => this.beckonPlantMob(target, cell),
      setMobState: (target, state) => {
        const actor = this.mutablePlantChar(target)
        if (actor && actor.kind === 'mob') (actor as Mutable<MobState>).ai = state
      },
      heroSpeed: () => this.plantHeroSpeed(),
      heroSelfTrampleReady: () => this.heroSelfTrampleReady,
      setHeroSelfTrampleReady: ready => { this.heroSelfTrampleReady = ready },
      plantAt: cell => this.plantAtCell(cell),
      storePlant: plant => this.storeLevelPlant(plant),
      uproot: cell => this.uprootLevelPlant(cell),
      trapAt: cell => this.plantTrapAt(cell),
      triggerTrap: cell => this.triggerTrap(cell),
      discoverTrap: cell => this.discoverTrap(cell),
      disarmTrap: cell => this.disarmTrap(cell),
      clearWeb: cell => this.clearWeb(cell),
      enterDoor: cell => this.enterDoor(cell),
      affectWell: cell => this.affectWell(cell),
      // `Level.plant`: NO_HERBALISM normalizes terrain but never roots the seed.
      challengeNoHerbalism: () => this.hasChallenge(CHALLENGE_BITS.NO_HERBALISM),
      levelKind: () => 'regular',
      feeling: () => 'none',
      isFungiQuestActive: () => false,
      // PetrifiedSeed trinket is not integrated; no grass multiplier / stone roll.
      petrifiedSeedGrassLootMultiplier: () => petrifiedSeedGrassLootMultiplier(this.trinketLevel(TRINKET_IDS.petrifiedSeed)),
      petrifiedSeedStoneChance: () => petrifiedSeedStoneInsteadOfSeedChance(this.trinketLevel(TRINKET_IDS.petrifiedSeed)),
      naturalism: target => this.plantNaturalism(target),
      chargeNaturalism: target => this.plantChargeNaturalism(target),
      berriesDropped: () => this.w.hero.naturesBountyDropped ?? 0,
      countBerryDropped: () => { (this.w.hero as Mutable<HeroState>).naturesBountyDropped = (this.w.hero.naturesBountyDropped ?? 0) + 1 },
      camouflageGlyphLevel: target => this.camouflageGlyphLevel(target),
      activateCamouflage: (target, level) => this.activateCamouflage(target, level),
      isTrampleFrozen: () => this.trampleFrozen,
      setTrampleFrozen: frozen => { this.trampleFrozen = frozen },
      detachBuff: (target, buff) => this.detachPlantBuff(target, buff),
      applyPoison: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor) this.addBuff(actor, 'poison', duration)
      },
      // `Trap.HazardAssistTracker` is not modeled.
      prolongHazardAssist: () => {},
      applyInvisibility: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor && actor.kind === 'hero') {
          const hero = actor as unknown as Mutable<HeroState>
          hero.invisible = hero.invisible + duration
        }
      },
      prolongBlindness: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor) this.prolongNamedBuff(actor, 'blindness', duration)
      },
      prolongCripple: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor) this.prolongNamedBuff(actor, 'cripple', duration)
      },
      applyLevitation: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor && actor.kind === 'hero') {
          const hero = actor as unknown as Mutable<HeroState>
          hero.levitating = (hero.levitating ?? 0) + duration
        }
      },
      applyVertigo: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor) this.addBuff(actor, 'vertigo', duration)
      },
      applyBlobImmunity: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor && actor.kind === 'hero') {
          const hero = actor as unknown as Mutable<HeroState>
          hero.purityTurns = (hero.purityTurns ?? 0) + duration
        }
      },
      prolongBless: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor && actor.kind === 'hero') {
          const hero = actor as Mutable<HeroState>
          hero.blessUntil = Math.max(hero.blessUntil ?? this.w.scheduler.now, this.w.scheduler.now) + duration
        }
      },
      prolongRecharging: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (actor && actor.kind === 'hero') this.addRechargingTurns(duration)
      },
      applyFireImbue: (target, duration) => this.plantImbue(target, 'fire-imbue', duration),
      applyFrostImbue: (target, duration) => this.plantImbue(target, 'frost-imbue', duration),
      applyToxicImbue: (target, duration) => this.plantImbue(target, 'toxic-imbue', duration),
      applyAdrenalineSurge: (target, boost, interval) => this.plantAdrenalineSurge(target, boost, interval),
      applyHealing: (target, amount, percentPerTick, flatPerTick) => {
        const actor = this.mutablePlantChar(target)
        if (actor) this.setHealing(actor.id, Math.max(1, Math.round(amount)), percentPerTick, flatPerTick)
      },
      applyBarkskin: (target, level) => this.plantBarkskin(target, level),
      applyEarthrootArmor: (target, hitPoints) => this.plantEarthrootArmor(target, hitPoints),
      applySungrassHealth: (target, hitPoints) => this.plantSungrassHealth(target, hitPoints),
      applyHaste: (target, duration) => {
        const actor = this.mutablePlantChar(target)
        if (!actor) return
        if (actor.kind === 'hero') this.prolongBuff(actor, 'haste', duration)
        else this.prolongNamedBuff(actor, 'haste', duration)
      },
      applyTimeBubble: target => this.plantTimeBubble(target),
      freezeCell: cell => this.freezePlantCell(cell),
      addBlob: (cell, kind, amount) => {
        if (kind === 'fire') this.igniteFire([{ cell, intensity: amount }])
        else this.addHazard('toxic-gas', [cell], 99, [amount])
      },
      dropItem: (item, cell, fromCell) => this.dropPlantItem(item, cell, fromCell),
      countSeedUse: () => {},
      detachSeedFromBackpack: seed => this.detachPlantSeed(seed),
      busyHero: () => {},
      spendHero: time => this.spend(this.w.hero, time),
      spendAndNextHero: time => { this.spend(this.w.hero, time) },
      operateHero: () => {},
      timeBubble: target => this.readTimeBubble(target),
      setTimeBubble: (target, state) => this.writeTimeBubble(target, state),
      hasTimeFreeze: () => this.timeFreezeActive(),
      delayTimeFreezePress: cell => this.addHourglassPress(cell),
      queueVfxAction: () => {},
      nextTurn: () => {},
      logHeroRefreshed: () => this.emit('log', this.w.hero, null, { action: 'plant-refreshed' }),
      // Bestiary/Catalog persistence and plant sprites are presentation/journal.
      bestiarySeen: () => {},
      bestiaryCount: () => {},
      playPlantSound: () => {},
      markPlantSpawned: () => {},
      burstLeaves: (cell, count) => this.emit('terrain', this.w.hero, null, { action: 'plant-leaves', cell, count }, cell, null),
      burstFlames: (cell, count) => this.emit('terrain', this.w.hero, null, { action: 'plant-flames', cell, count }, cell, null),
      burstPoison: (cell, count) => this.emit('buff', this.w.hero, null, { action: 'poison-splash', count }, this.w.hero.pos, cell),
      burstShaft: (cell, count) => this.emit('terrain', this.w.hero, null, { action: 'plant-shaft', cell, count }, cell, null),
      burstLights: (cell, count, gap) => this.emit('terrain', this.w.hero, null, { action: 'plant-lights', cell, count, gap }, cell, null),
      observe: () => {},
    }
  }
