/**
 * Artifact ticks, dried rose, censer, hourglass/beacon/skeleton key — mechanically extracted from `engine.ts`.
 *
 * `this` is the owning Engine instance (typed facade); the Engine class keeps
 * same-named one-line delegating methods.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Engine } from './engine'
import { type ItemState, type Mutable, type ComponentState, type HeroState, type WorldState, type MobState, type HazardKind, type ContentId, type CharState, type ItemId, type ActorId, type JsonObject, type MapState, type Depth } from './contracts'
import { type ItemDefinition } from './content'
import { chainsRechargeTick, talismanSensesSearchableTrap, trapCanBeSearched, TALISMAN_MESSAGE_KEYS, talismanChargeTick, toolkitWarmUpTick, chainsChargeFromAmount, toolkitChargeFromAmount, talismanChargeFromAmount, chainsGainExp, CHAINS_MESSAGE_KEYS, toolkitGainCharge } from './artifact-chains-toolkit'
import { lockedFloorAllowsRegeneration, eatFood, hungerIsStarving } from './survival'
import { artifactCleanseTriggered, pointsInTalent, foodEatingTime, FOOD_TIME_TO_EAT } from './talents'
import { cloakStealthActive, CLOAK_STEALTH_TURNS_KEY, cloakStealthTick, cloakNormalizeCharge, cloakRechargeTick, cloakChargeMultiplier, cloakChargeCap } from './artifact-cloak'
import { HOLY_TOME_CHARGE_CAP } from './cleric-spells'
import { TRINKET_IDS, CENSER_TRACKER_INITIAL_LEFT, type CenserGas, chaoticCenserAverageTurnsUntilGas, chaoticCenserProduceGas } from './trinkets'
import { distanceMap, neighbours8, circle8, ballistica, BallisticaFlags, trueDistance } from './grid'
import { DRIED_ROSE_TYPE_ID, ROSE_GHOST_TYPE_ID, type RoseGhostCombat, roseGhostCombat, roseHealTick, ROSE_CHARGE_CAP, roseRechargeTick, ROSE_MESSAGE_KEYS, spellbookChargeCap, spellbookRechargeGain, SPELLBOOK_READ_ACTION, SPELLBOOK_MESSAGE_KEYS, spellbookRollScroll, ROSE_SUMMON_ACTION, ROSE_DIRECT_ACTION, ROSE_OUTFIT_ACTION, roseGhostMaxHp, ROSE_GHOST_MESSAGE_KEYS, roseGhostBossKey, roseGhostAppearedKey, roseGhostStrength, roseCanOutfit, roseOutfitVerdict, roseGhostSpeedMultiplier, spellbookChargeFromAmount, SPELLBOOK_ADD_ACTION, SPELLBOOK_ADD_REQUEST_PREFIX, spellbookSetupScrolls, spellbookTrimDeck, spellbookAddVerdict, spellbookAddSlot, spellbookScrollSelectable, roseChargeFromAmount, roseHealFromAmount, roseQuestRecordCompleted, rosePetalVerdict, roseDroppedPetalsOnUpgrade, roseGhostHpOnUpgrade, ROSE_PETAL_MESSAGE_KEYS, ARTIFACT_LEVEL_CAP, type RosePetalVerdict } from './artifact-spellbook-rose'
import { isRecord, clone, requireRule, RuleError } from './validation'
import { terrainFlags, Terrain, TerrainFlag, type TerrainCode } from './terrain'
import { readAscensionState } from './engine-ascension'
import { hornGainCharge, HORN_MESSAGE_KEYS, type HornAction, hornChargeCap, hornChargesToEat, hornSpriteFrame, HORN_LEVEL_CAP, hornFeedFood, hornGainExpCharge } from './artifact-horn'
import { addArtifactCharge, type EquippedHourglass, type HourglassActive, HOURGLASS_MESSAGE_KEYS, TIMEKEEPERS_HOURGLASS_TYPE_ID, BEACON_MESSAGE_KEYS, SKELETON_MESSAGE_KEYS } from './engine-constants'
import { hornSatietyPerCharge } from './challenges'
import { spendTime } from './scheduler'
import { ITEM_IDS } from './content-ids'
import { experienceForLevel } from './combat'
import { armbandGainCharge } from './artifact-armband'
import { applyArtifactRecharge } from './artifact-recharge'
import { ARTIFACT_RECHARGE_ACTOR_TYPE_ID, readArtifactRechargeData } from './exotic-scrolls'
import { triggerPlant } from './plants'
import { blastWaveOpenSpace } from './engine-geometry'
import { throwCharPlan } from './gladiator'

export function artifactComponentImpl(this: Engine, item: ItemState): Mutable<ComponentState> | undefined {
    return item.components.find(component => component.typeId === 'content:artifact') as Mutable<ComponentState> | undefined
  }

export function equippedArtifactImpl(this: Engine, passive: 'thorns' | 'foresight' | 'chalice' | 'rose' | 'horn' | 'chains' | 'toolkit' | 'spellbook' | 'sandals' | 'hourglass' | 'beacon' | 'key' | 'armband'): { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> } | null {
    const id = this.w.hero.equipment.artifact
    if (!id) return null
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.location.kind !== 'equipped' || item.cursed) return null
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const stats = definition?.kind === 'item' ? definition.artifact : undefined
    const data = this.artifactComponent(item)
    if (!stats || stats.passive !== passive || !data) return null
    return { item: item as Mutable<ItemState>, data, stats }
  }

/**
   * Equipped artifact including a cursed one. `Artifact.ArtifactBuff` stays
   * attached while cursed, so the chains/toolkit/talisman passive ticks and
   * their own cursed branches must still run (`equippedArtifact` deliberately
   * filters cursed items for the passives that upstream simply skips).
   */
export function wornArtifactByPassiveImpl(this: Engine, passive: 'thorns' | 'foresight' | 'chalice' | 'rose' | 'horn' | 'chains' | 'toolkit' | 'spellbook' | 'sandals' | 'hourglass' | 'beacon' | 'key' | 'armband'): { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> } | null {
    const id = this.w.hero.equipment.artifact
    if (!id) return null
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.location.kind !== 'equipped') return null
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const stats = definition?.kind === 'item' ? definition.artifact : undefined
    const data = this.artifactComponent(item)
    if (!stats || stats.passive !== passive || !data) return null
    return { item: item as Mutable<ItemState>, data, stats }
  }

/** Attached artifact passives, once per hero turn (foresight/thorns/cloak/tome/rose/spellbook/toolkit). */
export function tickArtifactsImpl(this: Engine): void {
    // `cloakStealth.detach` is only reached through `Invisibility.dispel`, which
    // every item/spell/ability path models by zeroing this counter. Capture it
    // before the generic duration decrement so the cloak branch can tell an
    // explicit dispel apart from the ordinary per-turn fade.
    const invisibleAtTickStart = this.w.hero.invisible
    if (this.w.hero.invisible > 0) this.w.hero.invisible--
    if (this.w.hero.mindVision && this.w.hero.mindVision > 0) this.w.hero.mindVision--
    if (this.w.hero.purityTurns && this.w.hero.purityTurns > 0) this.w.hero.purityTurns--
    if (this.w.hero.cleanseTurns && this.w.hero.cleanseTurns > 0) this.w.hero.cleanseTurns--
    if (this.w.hero.levitating && this.w.hero.levitating > 0) {
      this.w.hero.levitating--
      // `Levitation.detach` sets `flying = false` and calls `Level.occupyCell`;
      // a hero standing on a chasm at that instant falls immediately.
      if (this.w.hero.levitating <= 0) {
        this.w.hero.levitating = 0
        const map = this.map()
        if (this.w.hero.flying || (map.pit[this.w.hero.pos] && !map.solid[this.w.hero.pos])) {
          this.w.hero.flying = false
          if (map.pit[this.w.hero.pos] && !map.solid[this.w.hero.pos]) {
            this.emit('log', this.w.hero, null, { action: 'levitation-expire-fall' }, this.w.hero.pos, this.w.hero.pos)
            this.heroLandAfterFall(this.w.hero.pos)
            return
          }
        }
      }
    }
    if (this.w.hero.rooted) {
      const left = (this.w.hero.rootedTurns ?? 1) - 1
      this.w.hero.rootedTurns = left
      if (left <= 0) this.w.hero.rooted = false
    }
    // `TalismanOfForesight.CharAwareness` / `HeapAwareness` are FlavourBuffs on
    // the hero; their durations tick with the hero's turns.
    this.tickAwareness()
    // `MasterThievesArmband.Thievery.act`: a cursed armband steals one gold at
    // a 1/5 chance per hero turn. Draw order within the hero-turn passive list
    // is engine-defined; the branch itself matches upstream.
    const armband = this.wornArtifactByPassive('armband')
    if (armband && armband.item.cursed && this.w.gold > 0 && this.random.Int(5) === 0) {
      this.w.gold--
      this.emit('buff', this.w.hero, null, { action: 'armband-gold-loss', gold: this.w.gold }, this.w.hero.pos, this.w.hero.pos)
    }
    // `EtherealChains.chainsRecharge.act` (EtherealChains.java L293-L318).
    const chains = this.wornArtifactByPassive('chains')
    if (chains) {
      const data = chains.data.data
      const cursed = chains.item.cursed
      // `Random.Int(100)` is only drawn by the cursed branch.
      const tick = chainsRechargeTick({
        level: chains.item.level,
        charge: Number(data.charge ?? 0),
        partialCharge: Number(data.partialCharge ?? 0),
        cursed,
        magicImmune: this.hasBuff(this.w.hero, 'buff:magic-immune'),
        regenerationOn: lockedFloorAllowsRegeneration(this.survival()),
        chargeMultiplier: this.artifactChargeMultiplier(),
        crippleRoll: cursed ? this.random.Int(100) === 0 : false,
      })
      data.charge = tick.charge
      data.partialCharge = tick.partialCharge
      if (tick.cripple) {
        this.addBuff(this.w.hero, 'cripple', 10)
        this.emit('log', this.w.hero, null, { action: 'chains-cursed-cripple', itemId: chains.item.id }, this.w.hero.pos, this.w.hero.pos)
      }
    }
    // `TalismanOfForesight.Foresight.act` (L264-L356): checkAwareness first,
    // then the 0.05 + 0.005*level charge gain while Regeneration is on.
    const talisman = this.wornArtifactByPassive('foresight')
    if (talisman) {
      const data = talisman.data.data
      const cursed = talisman.item.cursed
      const magicImmune = this.hasBuff(this.w.hero, 'buff:magic-immune')
      const map = this.map()
      const traps = this.trapEntries()
      const smthFound = talismanSensesSearchableTrap(
        this.w.hero.pos, map.width, map.height, map.heroFov, map.terrain,
        cell => {
          const trap = traps.find(entry => Number(entry.cell) === cell)
          return trap !== undefined && trapCanBeSearched(String(trap.typeId))
        },
      )
      if (smthFound && !cursed && !magicImmune) {
        if (data.warn !== true) {
          this.emit('log', this.w.hero, null, { action: 'talisman-uneasy', itemId: talisman.item.id, messageKey: TALISMAN_MESSAGE_KEYS.uneasy }, this.w.hero.pos, this.w.hero.pos)
        }
        data.warn = true
      } else {
        data.warn = false
      }
      const tick = talismanChargeTick({
        level: talisman.item.level,
        charge: Number(data.charge ?? 0),
        partialCharge: Number(data.partialCharge ?? 0),
        cursed,
        magicImmune,
        regenerationOn: lockedFloorAllowsRegeneration(this.survival()),
        chargeMultiplier: this.artifactChargeMultiplier(),
      })
      data.charge = tick.charge
      data.partialCharge = tick.partialCharge
      if (tick.full) {
        this.emit('log', this.w.hero, null, { action: 'talisman-full', itemId: talisman.item.id, messageKey: TALISMAN_MESSAGE_KEYS.fullCharge }, this.w.hero.pos, this.w.hero.pos)
      }
    }
    const cape = this.equippedArtifact('thorns')
    if (cape && Number(cape.data.data.cooldown) > 0) cape.data.data.cooldown = Number(cape.data.data.cooldown) - 1
    // `CloakOfShadows.cloakStealth` / `cloakRecharge`, once per hero turn. The
    // active stealth spends one charge every four ticks; the passive recharge
    // is attached while worn, or while carried with Light Cloak.
    const lightCloakPoints = pointsInTalent(this.w.hero.talents, 'light-cloak')
    for (const cloak of this.ownedCloaks()) {
      const data = cloak.data.data
      const activeAtStart = cloakStealthActive(data[CLOAK_STEALTH_TURNS_KEY])
      if (activeAtStart) {
        if (invisibleAtTickStart <= 0) {
          // Zeroed by one of the engine's `Invisibility.dispel()` call sites.
          this.finishCloakStealth(cloak.item, cloak.data, 'dispel')
          continue
        }
        const tick = cloakStealthTick({
          charge: cloakNormalizeCharge(cloak.item.level, data.charge),
          exp: Math.floor(Number(data.exp ?? 0)),
          level: cloak.item.level,
          turnsToCost: Number(data[CLOAK_STEALTH_TURNS_KEY]),
          heroLevel: this.w.hero.level,
        })
        data.charge = tick.charge
        data.exp = tick.exp
        if (tick.level !== cloak.item.level) {
          cloak.item.level = tick.level
          cloak.item.levelKnown = true
          this.emit('log', this.w.hero, null, {
            action: 'artifact-level-up', itemId: cloak.item.id, typeId: cloak.item.typeId, level: tick.level,
            messageKey: 'items.artifacts.cloakofshadows$cloakstealth.levelup',
          }, this.w.hero.pos, this.w.hero.pos)
        }
        if (tick.ended) {
          this.finishCloakStealth(cloak.item, cloak.data, 'no-charge')
          this.emit('log', this.w.hero, null, {
            action: 'cloak-no-charge', itemId: cloak.item.id,
            messageKey: 'items.artifacts.cloakofshadows$cloakstealth.no_charge',
          }, this.w.hero.pos, this.w.hero.pos)
        } else {
          data[CLOAK_STEALTH_TURNS_KEY] = tick.turnsToCost
          ;(this.w.hero as Mutable<HeroState>).invisible = Math.max(this.w.hero.invisible, 1)
        }
        continue
      }
      // `cloakRecharge.act`: the passive is attached while equipped, or while
      // carried with Light Cloak (`collect`/`doUnequip`). The active stealth
      // never recharges (upstream gates on `activeBuff == null`).
      const equipped = cloak.item.location.kind === 'equipped' && cloak.item.location.slot === 'artifact'
      if (!equipped && lightCloakPoints <= 0) continue
      const recharge = cloakRechargeTick({
        charge: cloakNormalizeCharge(cloak.item.level, data.charge),
        partialCharge: Number(data.partialCharge ?? 0),
        level: cloak.item.level,
        cursed: cloak.item.cursed,
        magicImmune: this.hasBuff(this.w.hero, 'buff:magic-immune'),
        regenerationOn: lockedFloorAllowsRegeneration(this.survival()),
        equipped,
        lightCloakPoints,
        chargeMultiplier: cloakChargeMultiplier(this.armorChargeMultiplier(), this.w.hero.heroClass, lightCloakPoints),
      })
      data.charge = recharge.charge
      data.partialCharge = recharge.partialCharge
    }
    // `DriedRose.roseRecharge.act` and `UnstableSpellbook.bookRecharge.act`.
    // The former "auto-summon a ghost" / "auto-drop a scroll every 45 turns"
    // behavior was an infrastructure demo, not upstream behavior.
    this.tickDriedRose()
    this.tickUnstableSpellbook()
    // `AlchemistsToolkit.kitEnergy.act` warm-up (AlchemistsToolkit.java
    // L224-L246). The former "add one alchemy energy every 30 turns" behavior
    // was an infrastructure demo; the real kit only cools down while equipped
    // and gains energy from `Hero.earnExp` (see chargeHornOnExperience).
    const toolkit = this.wornArtifactByPassive('toolkit')
    if (toolkit) {
      const data = toolkit.data.data
      data.warmUpDelay = toolkitWarmUpTick({
        warmUpDelay: Number(data.warmUpDelay ?? 0),
        level: toolkit.item.level,
        cursed: toolkit.item.cursed,
        magicImmune: this.hasBuff(this.w.hero, 'buff:magic-immune'),
      })
    }
    // `HornOfPlenty` has no per-turn passive. Its charge grows from
    // `Hero.earnExp` (see chargeHornOnExperience); the former 60-turn food drop
    // was an infrastructure demo, not upstream behavior.
    // `ChaliceOfBlood` has no per-turn passive of its own. Its `chaliceRegen`
    // buff only shortens `Regeneration`'s delay (Regeneration.java L57-L78,
    // modeled by survival.tickRegeneration + artifact-passives.ts). The former
    // "1 HP every 5 turns" heal was an infrastructure approximation.
    // `HolyTome.TomeRecharge.act` (HolyTome.java L287-L319). `holyTome()` models the
    // passive being attached while equipped, or while carried with Light Reading
    // (`HolyTome.collect` / `doUnequip`). `MagicImmune` has no buff model in this
    // port, so the upstream magic-immunity guard is an explicit gap, not invented.
    const tome = this.holyTome()
    if (tome?.typeId === 'item:holy-tome') {
      const data = this.artifactComponent(tome)
      if (data) {
        const level = tome.level
        const chargeCap = Math.min(level + 3, HOLY_TOME_CHARGE_CAP)
        let charge = Number(data.data.charge ?? 0)
        let partialCharge = Math.fround(Number(data.data.partialCharge ?? 0))
        if (charge < chargeCap && !tome.cursed) {
          if (lockedFloorAllowsRegeneration(this.survival())) {
            // Java `float` evaluation order: missing, turnsToCharge, chargeToGain.
            let missing = Math.fround(chargeCap - charge)
            if (level > 7) missing = Math.fround(missing + Math.fround(5 * (level - 7) / 3))
            let turnsToCharge = Math.fround(45 - missing)
            // `RingOfEnergy.artifactChargeMultiplier`: Energy ring bonus, then the
            // non-Rogue Light Cloak talent bonus.
            let multiplier = Math.fround(this.armorChargeMultiplier())
            const lightCloak = pointsInTalent(this.w.hero.talents, 'light-cloak')
            if (this.w.hero.heroClass !== 'rogue' && lightCloak > 0) {
              multiplier = Math.fround(multiplier * Math.fround(1 + Math.fround(Math.fround(0.2 * lightCloak) / 3)))
            }
            turnsToCharge = Math.fround(turnsToCharge / multiplier)
            let chargeToGain = Math.fround(1 / turnsToCharge)
            if (tome.location.kind !== 'equipped') {
              const lightReading = pointsInTalent(this.w.hero.talents, 'light-reading')
              chargeToGain = Math.fround(chargeToGain * Math.fround(Math.fround(0.75 * lightReading) / 3))
            }
            partialCharge = Math.fround(partialCharge + chargeToGain)
          }
          while (partialCharge >= 1) {
            charge++
            partialCharge = Math.fround(partialCharge - 1)
            if (charge === chargeCap) partialCharge = 0
          }
        } else {
          partialCharge = 0
        }
        data.data.charge = charge
        data.data.partialCharge = partialCharge
      }
    }
    // `Regeneration.act` attaches the CenserGasTracker; the Web drives it from
    // the hero-turn artifact hook instead of a second buff actor.
    this.tickCenser()
    this.tickConservedDamage()
    this.tickCrystalRepair()
  }

/** `ChaoticCenser.CenserGasTracker.act` driven by the hero-turn hook. */
export function tickCenserImpl(this: Engine): void {
    const level = this.trinketLevel(TRINKET_IDS.chaoticCenser)
    const existing = this.w.systems.find(entry => entry.typeId === 'engine:censer-tracker')
    if (level < 0) {
      if (existing) (this.w as Mutable<WorldState>).systems = this.w.systems.filter(entry => entry !== existing)
      return
    }
    const state = existing ?? (() => {
      const created = { typeId: 'engine:censer-tracker', version: 1, data: { left: CENSER_TRACKER_INITIAL_LEFT, delay: 1 } } as unknown as Mutable<ComponentState>
      ;(this.w as Mutable<WorldState>).systems = [...this.w.systems, created]
      return created
    })()
    const data = state.data as Mutable<Record<string, unknown>>

    // `GasSpewer.act`: seed on the next hero turn if still on the same floor.
    const spew = data.spew as { cell?: number; depth?: number; branch?: number; gas?: CenserGas; quantity?: number } | undefined
    if (spew && Number.isInteger(spew.cell) && Number.isInteger(spew.depth) && Number.isInteger(spew.branch)) {
      const map = this.map()
      if (spew.depth === map.depth && spew.branch === map.branch) this.seedCenserGas(spew.gas!, Number(spew.cell), Number(spew.quantity))
      delete data.spew
    }

    const delay = Math.trunc(Number(data.delay ?? 0))
    if (delay > 0) { data.delay = delay - 1; return }
    const avgTurns = chaoticCenserAverageTurnsUntilGas(level)
    let left = Math.trunc(Number(data.left ?? CENSER_TRACKER_INITIAL_LEFT))
    if (left > avgTurns * 1.2) left = this.random.IntRange(Math.trunc(avgTurns * 0.833), Math.trunc(avgTurns * 1.2))
    if (left <= 0) {
      const target = this.censerTarget()
      if (target) {
        const result = this.produceCenserGas(level, target)
        if (result !== null) {
          data.spew = { cell: result.cell, depth: this.map().depth, branch: this.map().branch, gas: result.gas, quantity: result.quantity }
          left += this.random.IntRange(Math.trunc(avgTurns * 0.9), Math.trunc(avgTurns * 1.1))
        }
      }
    }
    const nextDelay = this.random.NormalIntRange(1, 3)
    data.delay = nextDelay
    data.left = Math.trunc(Math.max(left - nextDelay, -avgTurns / 3))
  }

/** `TargetHealthIndicator`: nearest visible non-passive enemy. */
export function censerTargetImpl(this: Engine): Mutable<MobState> | null {
    const map = this.map()
    let best: Mutable<MobState> | null = null
    let bestDistance = Number.POSITIVE_INFINITY
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId) continue
      if (mob.alignment !== 'enemy' || mob.ai === 'passive') continue
      if (!map.heroFov[mob.pos]) continue
      const distance = this.distance(this.w.hero.pos, mob.pos)
      if (distance < bestDistance) { bestDistance = distance; best = mob as Mutable<MobState> }
    }
    return best
  }

/** `ChaoticCenser.produceGas` via the shared trinket helpers. */
export function produceCenserGasImpl(this: Engine, level: number, target: Mutable<MobState>): { cell: number; gas: CenserGas; quantity: number } | null {
    const map = this.map()
    const passable = map.solid.map(solid => !solid)
    const distances = distanceMap(map.width, map.height, this.w.hero.pos, passable, 6)
    const candidateCells: number[] = []
    for (let cell = 0; cell < map.terrain.length; cell++) {
      const distance = distances[cell]!
      if (distance >= 2 && distance <= 6 && map.heroFov[cell]) candidateCells.push(cell)
    }
    const result = chaoticCenserProduceGas({
      rng: this.random, level, regenOn: !map.locked,
      target: { width: map.width, solid: map.solid, heroPos: this.w.hero.pos, targetPos: target.pos, candidateCells },
    })
    if (result === null || result.cell === null) return null
    return { cell: result.cell, gas: result.gas, quantity: result.quantity }
  }

export function seedCenserGasImpl(this: Engine, gas: CenserGas, cell: number, quantity: number): void {
    const kind: HazardKind = gas === 'toxic' ? 'toxic-gas'
      : gas === 'confusion' ? 'confusion-gas'
        : gas === 'corrosive' ? 'corrosive-gas'
          : gas === 'stench' ? 'stench-gas'
            : gas
    const strength = gas === 'corrosive' ? 2 + Math.trunc(this.map().depth / 5) : undefined
    this.addHazard(kind, [cell], 99, [Math.max(1, quantity)], strength)
    this.emit('terrain', this.w.hero, null, { action: 'censer-gas', gas, cell }, this.w.hero.pos, cell)
  }

/** The hero-owned rose, equipped or carried (`Hero.belongings.getItem`). */
export function heroRoseItemImpl(this: Engine): Mutable<ItemState> | undefined {
    return this.w.items.find(item => item.typeId === DRIED_ROSE_TYPE_ID
      && (item.location.kind === 'inventory' || item.location.kind === 'equipped')
      && item.location.ownerId === this.w.hero.id) as Mutable<ItemState> | undefined
  }

/** The rose in the artifact slot, including a cursed one (ArtifactBuff stays attached). */
export function wornRoseImpl(this: Engine): { item: Mutable<ItemState>; data: Mutable<ComponentState> } | null {
    const id = this.w.hero.equipment.artifact
    if (!id) return null
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.typeId !== DRIED_ROSE_TYPE_ID || item.location.kind !== 'equipped' || item.location.slot !== 'artifact') return null
    const data = this.artifactComponent(item)
    return data ? { item: item as Mutable<ItemState>, data } : null
  }

/**
 * `DriedRose.upgrade()`: the level-4/9 `image` swap has no Web counterpart (the
 * port keeps one atlas frame per item type), then `droppedPetals =
 * max(level(), droppedPetals)` and the live ghost's HT/HP refill read the OLD
 * level, and only afterwards does `Artifact.upgrade()` raise the level.
 */
export function roseUpgradeImpl(this: Engine, item: Mutable<ItemState>, data: Mutable<ComponentState>): void {
    const level = item.level
    data.data.droppedPetals = roseDroppedPetalsOnUpgrade(level, Number(data.data.droppedPetals ?? 0))
    const ghost = this.findRoseGhost(data)
    if (ghost) {
      // `GhostHero.updateRose()` derives HT from the pre-upgrade level.
      ghost.ht = roseGhostMaxHp(level)
      ghost.hp = roseGhostHpOnUpgrade(ghost.hp, ghost.ht)
    }
    item.level = level + 1
    item.levelKnown = true
  }

/**
 * `DriedRose.Petal.doPickUp` minus the turn spend, which the pickup driver owns
 * (`hero.spendAndNext(pickupDelay())` in both branches that consume the petal).
 * `no_rose` leaves the petal on the heap, matching upstream's `return false`.
 */
export function collectRosePetalImpl(this: Engine, petal: ItemState): RosePetalVerdict {
    const hero = this.w.hero
    const rose = this.heroRoseItem()
    const verdict = rosePetalVerdict({ hasRose: rose !== undefined, level: rose?.level ?? 0, levelCap: ARTIFACT_LEVEL_CAP })
    if (verdict === 'no_rose' || !rose) {
      this.emit('log', hero, null, { action: 'rose-petal-no-rose', itemId: petal.id, messageKey: ROSE_PETAL_MESSAGE_KEYS.noRose }, hero.pos, hero.pos)
      return 'no_rose'
    }
    if (verdict === 'no_room') {
      this.emit('log', hero, null, { action: 'rose-petal-no-room', itemId: petal.id, messageKey: ROSE_PETAL_MESSAGE_KEYS.noRoom }, hero.pos, hero.pos)
      return 'no_room'
    }
    const data = this.artifactComponent(rose)
    requireRule(!!data, 'invalid-save', 'Carried DriedRose has no artifact component')
    this.roseUpgrade(rose, data!)
    this.emit('item', hero, null, { action: 'artifact-level-up', itemId: rose.id, typeId: rose.typeId, level: rose.level }, hero.pos, hero.pos)
    this.emit('log', hero, null, {
      action: 'rose-petal-level-up', itemId: rose.id, level: rose.level,
      messageKey: rose.level >= ARTIFACT_LEVEL_CAP ? ROSE_PETAL_MESSAGE_KEYS.maxLevel : ROSE_PETAL_MESSAGE_KEYS.levelUp,
    }, hero.pos, hero.pos)
    return 'level_up'
  }

export function roseEquippedImpl(this: Engine, item: ItemState): boolean {
    return item.location.kind === 'equipped' && item.location.slot === 'artifact' && this.w.hero.equipment.artifact === item.id
  }

export function spellbookEquippedImpl(this: Engine, item: ItemState): boolean {
    return item.location.kind === 'equipped' && item.location.slot === 'artifact' && this.w.hero.equipment.artifact === item.id
  }

/**
   * `Ghost.Quest.completed() = processed() && weapon == null && armor == null`.
   * The port keeps the (possibly inactive) Sad Ghost mob record with its quest
   * codec, so completion survives the quest NPC leaving the floor.
   */
export function roseQuestCompletedImpl(this: Engine): boolean {
    return this.w.mobs.some(mob => {
      const component = this.ghostQuestComponent(mob)
      if (!component || !isRecord(component.data)) return false
      const quest = component.data.quest as { readonly spawned?: unknown; readonly processed?: unknown; readonly weapon?: unknown; readonly armor?: unknown } | null
      return roseQuestRecordCompleted(quest)
    })
  }

/** `DriedRose.findGhost()`: the live ghost actor behind `ghostID`, if any. */
export function findRoseGhostImpl(this: Engine, data: ComponentState): Mutable<MobState> | null {
    const ghostId = Math.trunc(Number(data.data.ghostId ?? 0))
    if (ghostId === 0) return null
    return (this.w.mobs.find(mob => mob.id === ghostId && mob.typeId === ROSE_GHOST_TYPE_ID && mob.active && mob.hp > 0) as Mutable<MobState> | undefined) ?? null
  }

/** Nested rose-held `weapon`/`armor` item (`DriedRose.storeInBundle`). */
export function roseHeldItemImpl(this: Engine, data: ComponentState, slot: 'weapon' | 'armor'): ItemState | null {
    const value = data.data[slot]
    return isRecord(value) ? value as unknown as ItemState : null
  }

export function setRoseHeldItemImpl(this: Engine, data: Mutable<ComponentState>, slot: 'weapon' | 'armor', item: ItemState | null): void {
    Object.assign(data.data, { [slot]: item === null ? null : clone(item) })
  }

/** `GhostHero` stats from the rose level and the gear the rose holds. */
export function roseGhostCombatImpl(this: Engine): RoseGhostCombat {
    const rose = this.heroRoseItem()
    const data = rose ? this.artifactComponent(rose) : undefined
    return roseGhostCombat({
      heroLevel: this.w.hero.level,
      roseLevel: rose?.level ?? 0,
      weapon: data ? this.roseHeldItem(data, 'weapon') : null,
      armor: data ? this.roseHeldItem(data, 'armor') : null,
    })
  }

/** `BossHealthBar.isAssigned()`: a live boss on the current floor. */
export function roseBossActiveImpl(this: Engine): boolean {
    const bosses = new Set(['mob:goo', 'mob:tengu', 'mob:dm300', 'mob:dwarf-king', 'mob:yog'])
    return this.w.mobs.some(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && bosses.has(mob.typeId))
  }

/**
   * `DriedRose.roseRecharge.act`. The passive is attached while the rose is
   * equipped; a cursed rose still runs its 1% wraith branch. This replaces the
   * former "summon a ghost automatically" demo behavior.
   */
export function tickDriedRoseImpl(this: Engine): void {
    const rose = this.wornRose()
    if (!rose) return
    const data = rose.data
    const hero = this.w.hero
    const cursed = rose.item.cursed
    const magicImmune = this.hasBuff(hero, 'buff:magic-immune')
    const regenerationOn = lockedFloorAllowsRegeneration(this.survival())
    const multiplier = this.artifactChargeMultiplier()
    let ghost = this.findRoseGhost(data)
    if (ghost && (ghost.hp <= 0 || !ghost.active)) ghost = null
    if (!ghost && Math.trunc(Number(data.data.ghostId ?? 0)) !== 0) {
      // `findGhost()` when the actor is gone: `ghostID = 0` (Stasis is not ported).
      data.data.ghostId = 0
    }
    if (ghost && !cursed && !magicImmune) {
      // The rose never charges while the ghost lives; it heals it instead.
      const tick = roseHealTick({
        ghostHp: ghost.hp,
        ghostHt: ghost.ht,
        partialCharge: Math.fround(Number(data.data.partialCharge ?? 0)),
        canHeal: regenerationOn,
        chargeMultiplier: multiplier,
      })
      ghost.hp = tick.ghostHp
      data.data.partialCharge = tick.partialCharge
      return
    }
    if (cursed) {
      if (this.random.Int(100) === 0) this.spawnCursedRoseWraith()
      return
    }
    if (magicImmune || !regenerationOn || ghost) return
    const charge = Math.trunc(Number(data.data.charge ?? 0))
    if (charge >= ROSE_CHARGE_CAP) return
    const tick = roseRechargeTick({
      charge,
      partialCharge: Math.fround(Number(data.data.partialCharge ?? 0)),
      canCharge: charge < ROSE_CHARGE_CAP,
      chargeMultiplier: multiplier,
    })
    data.data.charge = tick.charge
    data.data.partialCharge = tick.partialCharge
    if (tick.full) this.emit('log', hero, null, { action: 'rose-charged', itemId: rose.item.id, messageKey: ROSE_MESSAGE_KEYS.charged }, hero.pos, hero.pos)
  }

/** `DriedRose.roseRecharge.act` cursed branch (`Wraith.spawnAt(Random.element(spawnPoints))`). */
export function spawnCursedRoseWraithImpl(this: Engine): void {
    const map = this.map()
    const occupied = new Set(this.occupied())
    const cells: number[] = []
    for (const offset of neighbours8(map.width)) {
      const cell = this.w.hero.pos + offset
      if (cell < 0 || cell >= map.terrain.length) continue
      // `passable || avoid` (the wraith flies, so chasms are legal spawn cells).
      if (!map.passable[cell] && (terrainFlags(map.terrain[cell] ?? Terrain.WALL) & TerrainFlag.AVOID) === 0) continue
      if (occupied.has(cell)) continue
      cells.push(cell)
    }
    if (cells.length === 0) return
    const cell = cells[this.random.Int(cells.length)]!
    const wraith = clone(this.dep.createMob('mob:wraith', this.w.scheduler.nextActorId++, map, cell, this.random)) as Mutable<MobState>
    // `Wraith.spawnAt(pos, Wraith.class, true)` passes an explicit class, so
    // upstream does NOT roll the 1/100 Tormented Spirit chance here (only the
    // untyped `spawnAt(pos)` from haunted remains does).
    // adjustStats(scalingDepth), HUNTING and GameScene.add(w, 2f) follow.
    wraith.ai = 'hunting'
    wraith.target = this.w.hero.pos
    wraith.enemyId = this.w.hero.id
    wraith.enemySeen = true
    // `GameScene.add(w, SPAWN_DELAY = 2f)` -> Actor.addDelayed(ceil(now + 2)).
    wraith.time = Math.ceil(this.w.scheduler.now + 2)
    this.w.mobs.push(wraith); map.mobIds.push(wraith.id); this.w.scheduler.actorOrder.push(wraith.id)
    this.emit('buff', this.w.hero, wraith, { action: 'rose-cursed-wraith' }, this.w.hero.pos, cell)
  }

/** `UnstableSpellbook.bookRecharge.act`. Replaces the former auto-scroll demo. */
export function tickUnstableSpellbookImpl(this: Engine): void {
    const spellbook = this.equippedArtifact('spellbook')
    if (!spellbook) return
    // The stored-scroll deck is part of the artifact item, not of the charge
    // loop, but upstream creates it in the constructor; draw it here instead so
    // every equipped tick (and the later READ/ADD checks) sees a full deck.
    this.spellbookDeck(spellbook.data, spellbook.item.level)
    const cap = spellbookChargeCap(spellbook.item.level)
    const data = spellbook.data.data
    let charge = Math.trunc(Number(data.charge ?? 0))
    let partial = Math.fround(Number(data.partialCharge ?? 0))
    if (charge < cap && !this.hasBuff(this.w.hero, 'buff:magic-immune') && lockedFloorAllowsRegeneration(this.survival())) {
      partial = Math.fround(partial + spellbookRechargeGain(charge, cap, this.artifactChargeMultiplier()))
      while (partial >= 1) {
        partial = Math.fround(partial - 1)
        charge++
        if (charge === cap) partial = 0
      }
    }
    data.charge = charge
    data.partialCharge = partial
  }

/**
 * `UnstableSpellbook.scrolls`: the stored-scroll deck. Upstream fills it in the
 * item constructor (`setupScrolls()`); the port's item factory is pure, so the
 * deck is drawn lazily from the engine RNG at the first tick/use. Order is the
 * same as upstream (`defaultProbsTotal` without replacement, transmutation
 * dropped), so a given seed only differs in *when* the Floats are consumed.
 */
export function spellbookDeckImpl(this: Engine, data: Mutable<ComponentState>, level: number): ContentId[] {
    const stored = data.data.scrolls
    if (Array.isArray(stored) && stored.every(entry => typeof entry === 'string')) {
      return stored as ContentId[]
    }
    // A book that was upgraded before this lazy draw would already have been
    // trimmed to `levelCap-1-level()`, so clamp the fresh deck the same way.
    const deck = spellbookTrimDeck(spellbookSetupScrolls(this.random), level)
    data.data.scrolls = deck
    return deck
  }

/**
 * `UnstableSpellbook.upgrade()`: chargeCap is derived from `level()` on read,
 * so only the deck trim is left before the level advances. The trim uses the
 * pre-upgrade level, like `DriedRose.upgrade`.
 */
export function spellbookUpgradeImpl(this: Engine, item: Mutable<ItemState>, data: Mutable<ComponentState>): void {
    const level = item.level
    const deck = this.spellbookDeck(data, level)
    const trimmed = spellbookTrimDeck(deck, level)
    if (trimmed.length !== deck.length) data.data.scrolls = trimmed
    item.level = level + 1
    item.levelKnown = true
  }

/** `UnstableSpellbook.execute(AC_ADD)`: `GameScene.selectItem(itemSelector)`. */
export function spellbookOpenAddImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    requireRule(this.spellbookEquipped(item), 'invalid-target', 'Equip the spellbook before adding scrolls')
    requireRule(!item.cursed, 'invalid-target', 'The spellbook is cursed')
    requireRule(item.level < ARTIFACT_LEVEL_CAP, 'invalid-target', 'The spellbook is at its level cap')
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Spellbook artifact state is missing')
    const deck = this.spellbookDeck(data!, item.level)
    // `itemSelector.itemSelectable`: a carried scroll, identified and part of the
    // stored deck. The ScrollHolder `preferredBag` is a UI ordering only.
    const candidates = this.w.items.filter(entry => {
      if (entry.location.kind !== 'inventory' && entry.location.kind !== 'equipped') return false
      if (entry.location.ownerId !== hero.id) return false
      const definition = this.dep.definitions.get(entry.typeId) as ItemDefinition | undefined
      return definition?.category === 'scroll' && spellbookScrollSelectable(deck, entry)
    }).map(entry => entry.id)
    const requestId = `${SPELLBOOK_ADD_REQUEST_PREFIX}${hero.id}:${this.saveData.payload.nextEventSequence}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: item.id, candidates, cancel: 'allowed' } }
    this.emit('item', hero, null, {
      action: 'spellbook-add-open', itemId: item.id, requestId, candidates, messageKey: SPELLBOOK_MESSAGE_KEYS.prompt,
    }, hero.pos, hero.pos)
  }

/**
 * `UnstableSpellbook.itemSelector.onSelect`. Returns true only when the scroll
 * was consumed (and two turns spent); the unable/unknown branches log and do
 * not advance the scheduler.
 */
export function spellbookAddScrollImpl(this: Engine, item: Mutable<ItemState>, selected: Mutable<ItemState>): boolean {
    const hero = this.w.hero
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Spellbook artifact state is missing')
    const deck = this.spellbookDeck(data!, item.level)
    const verdict = spellbookAddVerdict(deck, selected)
    if (verdict === 'unknown') {
      this.emit('log', hero, null, { action: 'spellbook-add-unknown', itemId: selected.id, messageKey: SPELLBOOK_MESSAGE_KEYS.unknownScroll }, hero.pos, hero.pos)
      return false
    }
    const slot = spellbookAddSlot(deck, selected.typeId)
    if (verdict !== 'ok' || slot < 0) {
      this.emit('log', hero, null, { action: 'spellbook-add-unable', itemId: selected.id, messageKey: SPELLBOOK_MESSAGE_KEYS.unableScroll }, hero.pos, hero.pos)
      return false
    }
    // Upstream spends the two turns before consuming the scroll.
    this.spend(hero, 2)
    const next = deck.slice()
    next.splice(slot, 1)
    data!.data.scrolls = next
    // `item.detach(hero.belongings.backpack)`
    if (selected.location.kind === 'equipped') this.w.hero.equipment[selected.location.slot] = null
    else this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== selected.id)
    this.w.items = this.w.items.filter(entry => entry.id !== selected.id)
    this.spellbookUpgrade(item, data!)
    // `Catalog.countUse(UnstableSpellbook.class)` — the port counts artifact
    // level-ups, so this single event covers the ADD.
    this.emit('item', hero, null, { action: 'artifact-level-up', itemId: item.id, typeId: item.typeId, level: item.level }, hero.pos, hero.pos)
    this.emit('log', hero, null, {
      action: 'spellbook-infuse', itemId: item.id, scrollTypeId: selected.typeId, scrollItemId: selected.id,
      messageKey: SPELLBOOK_MESSAGE_KEYS.infuseScroll,
    }, hero.pos, hero.pos)
    return true
  }

/** `UnstableSpellbook.execute(hero, action)`. */
export function useUnstableSpellbookImpl(this: Engine, item: Mutable<ItemState>, action: 'read' | 'add' | undefined): void {
    const hero = this.w.hero
    requireRule(action === undefined || action === SPELLBOOK_READ_ACTION || action === SPELLBOOK_ADD_ACTION,
      'invalid-target', 'The spellbook only offers READ and ADD')
    // Upstream `execute` returns silently on MagicImmune, before any action check.
    if (this.hasBuff(hero, 'buff:magic-immune')) return
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Spellbook artifact state is missing')
    if (action === SPELLBOOK_ADD_ACTION) {
      this.spellbookOpenAdd(item)
      return
    }
    if (this.hasBuff(hero, 'buff:blindness')) {
      this.emit('log', hero, null, { action: 'spellbook-blinded', itemId: item.id, messageKey: SPELLBOOK_MESSAGE_KEYS.blinded }, hero.pos, hero.pos)
      return
    }
    if (!this.spellbookEquipped(item)) {
      this.emit('log', hero, null, { action: 'spellbook-need-equip', itemId: item.id, messageKey: SPELLBOOK_MESSAGE_KEYS.needToEquip }, hero.pos, hero.pos)
      return
    }
    const charge = Math.trunc(Number(data!.data.charge ?? 0))
    if (charge <= 0) {
      this.emit('log', hero, null, { action: 'spellbook-no-charge', itemId: item.id, messageKey: SPELLBOOK_MESSAGE_KEYS.noCharge }, hero.pos, hero.pos)
      return
    }
    if (item.cursed) {
      this.emit('log', hero, null, { action: 'spellbook-cursed', itemId: item.id, messageKey: SPELLBOOK_MESSAGE_KEYS.cursed }, hero.pos, hero.pos)
      return
    }
    // `doReadEffect`: charge--, then roll the anonymous scroll.
    data!.data.charge = charge - 1
    const cap = spellbookChargeCap(item.level)
    const deck = this.spellbookDeck(data!, item.level)
    const roll = spellbookRollScroll(this.random)
    this.emit('item', hero, null, {
      action: 'spellbook-read', itemId: item.id, scrollTypeId: roll.contentId, scrollClass: roll.upstreamClass,
      charge: data!.data.charge, chargeCap: cap, deck: deck.slice(),
      // Upstream opens a WndOptions prompt when a charge remains and the rolled
      // scroll is *not* in the deck. The Web port has no scroll-choice prompt,
      // so it always performs the base read (the first window option).
      empoweredPromptUnavailable: data!.data.charge > 0 && !deck.includes(roll.contentId),
    }, hero.pos, hero.pos)
    this.castSpellbookScroll(item, roll.contentId)
    this.onArtifactUsed()
  }

/**
   * The spellbook's anonymous scroll cast. Upstream creates a real `Scroll`
   * instance, sets `anonymize()` + `talentChance = 0` and calls `doRead()`; the
   * port creates the same transient scroll in the backpack so the existing
   * `readScroll` effect path runs unchanged (and consumes it), while
   * `anonymousScrollCast` suppresses type identification and on-scroll talents.
   * The identify scroll needs a target window, so it opens the same generic
   * item selection the real scroll uses, with the spellbook as the request
   * source (nothing is consumed there; the charge was already spent).
   */
export function castSpellbookScrollImpl(this: Engine, spellbook: Mutable<ItemState>, scrollTypeId: ContentId): void {
    const hero = this.w.hero
    // Neither is reachable from `defaultProbsTotal` (upgrade weight 0, the
    // do-while excludes transmutation); fail loudly rather than opening a
    // selection for a transient item.
    requireRule(scrollTypeId !== 'item:scroll-of-upgrade' && scrollTypeId !== 'item:scroll-of-transmutation',
      'unimplemented', 'The spellbook cannot cast this scroll')
    if (scrollTypeId === 'item:scroll-of-identify') {
      this.spend(hero, 1)
      this.w.hero.invisible = 0
      const candidates = this.w.items.filter(entry => (entry.location.kind === 'inventory' || entry.location.kind === 'equipped')
        && entry.location.ownerId === hero.id && !entry.identified).map(entry => entry.id)
      const requestId = `spellbook:${hero.id}:${this.saveData.payload.nextEventSequence}`
      this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: spellbook.id, candidates, cancel: 'allowed' } }
      this.emit('item', hero, null, { action: 'spellbook-identify-window', itemId: spellbook.id, requestId, candidates }, hero.pos, hero.pos)
      return
    }
    // `Scroll.readAnimation`: Invisibility.dispel before the scroll effect.
    this.w.hero.invisible = 0
    const scroll = clone(this.dep.createItem(scrollTypeId, this.nextItemId(), { kind: 'inventory', ownerId: hero.id, containerId: null }, 1, { identified: true })) as Mutable<ItemState>
    this.w.items.push(scroll)
    this.w.hero.inventory.unshift(scroll.id)
    this.anonymousScrollCast = true
    try {
      this.readScroll(scroll.id)
    } finally {
      this.anonymousScrollCast = false
    }
    // Every rollable scroll consumes its instance in readScroll. Guard against a
    // future branch leaving the transient scroll in the backpack.
    if (this.w.items.some(entry => entry.id === scroll.id)) {
      this.w.items = this.w.items.filter(entry => entry.id !== scroll.id)
      this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== scroll.id)
    }
  }

/** `DriedRose.execute(hero, action)`. */
export function useDriedRoseImpl(this: Engine, item: Mutable<ItemState>, action: 'summon' | 'direct' | 'outfit' | undefined, cell?: number): void {
    requireRule(action === undefined || action === ROSE_SUMMON_ACTION || action === ROSE_DIRECT_ACTION || action === ROSE_OUTFIT_ACTION,
      'invalid-target', 'The rose only offers SUMMON, DIRECT and OUTFIT')
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Rose artifact state is missing')
    const selected = action ?? (this.findRoseGhost(data!) ? ROSE_DIRECT_ACTION : ROSE_SUMMON_ACTION)
    if (selected === ROSE_SUMMON_ACTION) this.roseSummon(item, data!)
    else if (selected === ROSE_DIRECT_ACTION) this.roseDirect(item, data!, cell)
    else if (selected === ROSE_OUTFIT_ACTION) this.roseOpenOutfit(item)
    else throw new RuleError('invalid-target', 'Unknown rose action')
  }

/** `DriedRose.execute(AC_SUMMON)`. */
export function roseSummonImpl(this: Engine, item: Mutable<ItemState>, data: Mutable<ComponentState>): void {
    const hero = this.w.hero
    // `DriedRose.execute` returns silently on MagicImmune before dispatching.
    if (this.hasBuff(hero, 'buff:magic-immune')) return
    // Upstream shows WndUseItem(this) before the quest is complete; no turn is spent.
    if (!this.roseQuestCompleted()) {
      this.emit('item', hero, null, { action: 'rose-quest-incomplete', itemId: item.id }, hero.pos, hero.pos)
      return
    }
    if (this.findRoseGhost(data)) {
      this.emit('log', hero, null, { action: 'rose-spawned', itemId: item.id, messageKey: ROSE_MESSAGE_KEYS.spawned }, hero.pos, hero.pos)
      return
    }
    if (!this.roseEquipped(item)) {
      this.emit('log', hero, null, { action: 'rose-need-equip', itemId: item.id, messageKey: ROSE_MESSAGE_KEYS.needToEquip }, hero.pos, hero.pos)
      return
    }
    if (Math.trunc(Number(data.data.charge ?? 0)) !== ROSE_CHARGE_CAP) {
      this.emit('log', hero, null, { action: 'rose-no-charge', itemId: item.id, messageKey: ROSE_MESSAGE_KEYS.noCharge }, hero.pos, hero.pos)
      return
    }
    if (item.cursed) {
      this.emit('log', hero, null, { action: 'rose-cursed', itemId: item.id, messageKey: ROSE_MESSAGE_KEYS.cursed }, hero.pos, hero.pos)
      return
    }
    const map = this.map()
    const occupied = new Set(this.occupied())
    const spawnPoints: number[] = []
    for (const offset of neighbours8(map.width)) {
      const candidate = hero.pos + offset
      if (candidate < 0 || candidate >= map.terrain.length) continue
      const flags = terrainFlags(map.terrain[candidate] ?? Terrain.WALL)
      if (!map.passable[candidate] && (flags & TerrainFlag.AVOID) === 0) continue
      if (occupied.has(candidate)) continue
      spawnPoints.push(candidate)
    }
    if (spawnPoints.length === 0) {
      this.emit('log', hero, null, { action: 'rose-no-space', itemId: item.id, messageKey: ROSE_MESSAGE_KEYS.noSpace }, hero.pos, hero.pos)
      return
    }
    const cell = spawnPoints[this.random.Int(spawnPoints.length)]!
    const ghost = clone(this.dep.createMob(ROSE_GHOST_TYPE_ID, this.w.scheduler.nextActorId++, map, cell, this.random)) as Mutable<MobState>
    ghost.alignment = 'ally'
    ghost.summonerId = hero.id
    ghost.ai = 'hunting'
    ghost.target = null
    ghost.enemyId = null
    ghost.enemySeen = false
    ghost.alerted = false
    ghost.defendingPos = -1
    ghost.movingToDefendPos = false
    // `new GhostHero(rose)`: updateRose() then HP = HT.
    ghost.ht = roseGhostMaxHp(item.level)
    ghost.hp = ghost.ht
    ghost.fieldOfView = [...this.dep.fieldOfView(map, cell)]
    // `GameScene.add(ghost, 1f)` -> Actor.addDelayed(ceil(now + 1)).
    ghost.time = Math.ceil(this.w.scheduler.now + 1)
    this.w.mobs.push(ghost); map.mobIds.push(ghost.id); this.w.scheduler.actorOrder.push(ghost.id)
    data.data.ghostId = ghost.id
    this.spend(hero, 1)
    hero.invisible = 0
    const firstSummon = data.data.firstSummon !== true
    if (firstSummon) {
      data.data.firstSummon = true
      this.emit('log', hero, ghost, { action: 'rose-ghost-appeared', messageKey: ROSE_GHOST_MESSAGE_KEYS.hello, ghostId: ghost.id }, hero.pos, ghost.pos)
    } else if (this.roseBossActive()) {
      const variant = this.random.IntRange(1, 3)
      this.emit('log', ghost, hero, { action: 'rose-ghost-boss', messageKey: roseGhostBossKey({ depth: map.depth, variant }), ghostId: ghost.id }, ghost.pos, hero.pos)
    } else {
      const ascension = readAscensionState(this.w) !== null
      const variant = ascension ? this.random.IntRange(1, 6) : map.depth % 5 === 1 ? this.random.IntRange(1, 3) : this.random.IntRange(1, 6)
      this.emit('log', ghost, hero, { action: 'rose-ghost-appeared', messageKey: roseGhostAppearedKey({ depth: map.depth, ascension, variant }), ghostId: ghost.id }, ghost.pos, hero.pos)
    }
    data.data.charge = 0
    data.data.partialCharge = 0
    this.onArtifactUsed()
    this.emit('item', hero, ghost, {
      action: 'rose-summon', itemId: item.id, ghostId: ghost.id, hp: ghost.hp, ht: ghost.ht,
      ghostStrength: roseGhostStrength(item.level), charge: data.data.charge,
    }, hero.pos, ghost.pos)
    this.advance()
  }

/** `DriedRose.execute(AC_DIRECT)` + `DirectableAlly.directTocell`. */
export function roseDirectImpl(this: Engine, item: Mutable<ItemState>, data: Mutable<ComponentState>, cell?: number): void {
    const hero = this.w.hero
    requireRule(this.roseQuestCompleted(), 'invalid-target', 'The Sad Ghost quest is not complete')
    const ghost = this.findRoseGhost(data)
    if (!ghost) {
      // `findGhost()` clears a stale ghostID when the actor is gone.
      data.data.ghostId = 0
      this.emit('log', hero, null, { action: 'rose-direct-no-ghost', itemId: item.id }, hero.pos, hero.pos)
      return
    }
    requireRule(ghost.levelId === this.w.currentLevelId, 'invalid-target', 'The ghost is not on this floor')
    requireRule(cell !== undefined && this.validCell(cell), 'invalid-target', 'DIRECT requires a target cell')
    const target = this.actorAt(cell!)
    let mode: 'defend' | 'follow' | 'attack'
    if (!this.map().heroFov[cell!] || !target || (target.id !== hero.id && target.alignment !== 'enemy')) {
      // `defendPos(cell)` then `aggro(null)`; the state is forced to WANDERING.
      ghost.defendingPos = cell!
      ghost.movingToDefendPos = true
      ghost.enemyId = null
      ghost.target = null
      ghost.ai = 'wandering'
      mode = 'defend'
      const variant = this.random.IntRange(1, 5)
      this.emit('log', ghost, hero, { action: 'rose-ghost-directed', messageKey: `${ROSE_GHOST_MESSAGE_KEYS.directedPosition}_${variant}`, cell: cell! }, ghost.pos, cell!)
    } else if (target.id === hero.id) {
      ghost.defendingPos = -1
      ghost.movingToDefendPos = false
      ghost.enemyId = null
      ghost.target = null
      ghost.ai = 'wandering'
      mode = 'follow'
      const variant = this.random.IntRange(1, 5)
      this.emit('log', ghost, hero, { action: 'rose-ghost-directed', messageKey: `${ROSE_GHOST_MESSAGE_KEYS.directedFollow}_${variant}` }, ghost.pos, cell!)
    } else {
      ghost.defendingPos = -1
      ghost.movingToDefendPos = false
      ghost.enemyId = target.id
      ghost.target = target.pos
      ghost.ai = 'hunting'
      mode = 'attack'
      const variant = this.random.IntRange(1, 5)
      this.emit('log', ghost, hero, { action: 'rose-ghost-directed', messageKey: `${ROSE_GHOST_MESSAGE_KEYS.directedAttack}_${variant}` }, ghost.pos, target.pos)
    }
    this.emit('item', hero, ghost, { action: 'rose-direct', itemId: item.id, mode, cell: cell! }, hero.pos, cell!)
  }

/** `DriedRose.execute(AC_OUTFIT)` -> `WndGhostHero` (reuses the item selection). */
export function roseOpenOutfitImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    requireRule(this.roseQuestCompleted(), 'invalid-target', 'The Sad Ghost quest is not complete')
    requireRule(roseCanOutfit({ identified: item.identified, cursed: item.cursed, vaultLevel: false }), 'invalid-target', 'The rose cannot be outfitted')
    const candidates = this.w.items.filter(entry => {
      if (entry.location.kind !== 'inventory' && entry.location.kind !== 'equipped') return false
      if (entry.location.ownerId !== hero.id) return false
      const definition = this.dep.definitions.get(entry.typeId) as ItemDefinition | undefined
      return !!definition && (definition.weapon?.weaponClass === 'melee' || definition.armor !== undefined)
    }).map(entry => entry.id)
    const requestId = `rose-outfit:${hero.id}:${this.saveData.payload.nextEventSequence}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: item.id, candidates, cancel: 'allowed' } }
    this.emit('item', hero, null, { action: 'rose-outfit-open', itemId: item.id, requestId, candidates }, hero.pos, hero.pos)
  }

/** `WndGhostHero.onSelect` for a weapon/armor: detach it into the rose. */
export function roseAssignOutfitImpl(this: Engine, rose: Mutable<ItemState>, data: Mutable<ComponentState>, selected: Mutable<ItemState>): void {
    const hero = this.w.hero
    const verdict = roseOutfitVerdict({
      item: selected,
      ghostStrength: roseGhostStrength(rose.level),
      hasSeal: selected.components.some(component => component.typeId === 'content:seal-attachment'),
    })
    if (!verdict.ok) {
      this.emit('log', hero, null, { action: 'rose-outfit-denied', itemId: selected.id, typeId: selected.typeId, messageKey: verdict.messageKey }, hero.pos, hero.pos)
      return
    }
    if (selected.location.kind === 'equipped') this.w.hero.equipment[selected.location.slot] = null
    else this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== selected.id)
    this.w.items = this.w.items.filter(entry => entry.id !== selected.id)
    const detached = clone(selected) as Mutable<ItemState>
    detached.location = { kind: 'inventory', ownerId: hero.id, containerId: null }
    // Upstream requires clearing the slot from the window before installing a
    // new item; the Web selector replaces in one step and returns the old item.
    const previous = this.roseHeldItem(data, verdict.slot)
    if (previous) this.returnRoseHeldItem(previous)
    this.setRoseHeldItem(data, verdict.slot, detached)
    this.emit('item', hero, null, { action: 'rose-outfit', itemId: selected.id, typeId: selected.typeId, slot: verdict.slot, ghostStrength: roseGhostStrength(rose.level) }, hero.pos, hero.pos)
  }

/** Return a rose-held item to the backpack (`doPickUp` / `Level.drop` adaptation). */
export function returnRoseHeldItemImpl(this: Engine, held: ItemState): void {
    const item = clone(held) as Mutable<ItemState>
    item.location = { kind: 'inventory', ownerId: this.w.hero.id, containerId: null }
    this.w.items.push(item)
    this.w.hero.inventory.unshift(item.id)
  }

/** `Mob.chooseEnemy` for an intelligent ally: closest recent enemy, else nearest hostile. */
export function roseGhostChooseEnemyImpl(this: Engine, ghost: Mutable<MobState>): Mutable<MobState> | null {
    const current = ghost.enemyId ? this.w.mobs.find(mob => mob.id === ghost.enemyId) as Mutable<MobState> | undefined : undefined
    if (ghost.ai === 'hunting' && current && current.active && current.hp > 0 && current.alignment === 'enemy'
      && current.invisible <= 0 && current.levelId === this.w.currentLevelId && ghost.fieldOfView[current.pos]) {
      return current
    }
    let best: Mutable<MobState> | null = null
    let bestDistance = Number.POSITIVE_INFINITY
    for (const mob of this.w.mobs) {
      if (!mob.active || mob.hp <= 0 || mob.id === ghost.id || mob.levelId !== this.w.currentLevelId) continue
      if (mob.alignment !== 'enemy' || mob.invisible > 0) continue
      if (!ghost.fieldOfView[mob.pos]) continue
      // DirectableAlly.isIntelligentAlly: never target passive/sleeping/wandering mobs.
      if (mob.ai === 'passive' || mob.ai === 'sleeping' || mob.ai === 'wandering') continue
      const distance = this.distance(ghost.pos, mob.pos)
      if (distance < bestDistance || (distance === bestDistance && best !== null && mob.id < best.id)) {
        best = mob as Mutable<MobState>
        bestDistance = distance
      }
    }
    return best
  }

/** `GhostHero.canAttack`: adjacent, or within weapon reach with line of sight. */
export function roseGhostCanAttackImpl(this: Engine, ghost: MobState, enemy: CharState): boolean {
    const distance = this.distance(ghost.pos, enemy.pos)
    if (distance <= 1) return true
    const reach = this.roseGhostCombat().reach
    return distance <= reach && this.dep.lineOfSight(this.map(), ghost.pos, enemy.pos)
  }

/**
   * `GhostHero.act` + `DirectableAlly.Wandering/Hunting`. The AI only moves,
   * attacks and spends time; the Web `GhostHero` has no lifetime and is never
   * auto-despawned (the former `lifetime = 100` was a demo approximation).
   */
export function roseGhostTurnImpl(this: Engine, ghost: Mutable<MobState>): void {
    const hero = this.w.hero
    const rose = this.heroRoseItem()
    const data = rose ? this.artifactComponent(rose) : undefined
    if (rose && data) {
      // `updateRose()`: the ghost re-links itself and refreshes HT.
      data.data.ghostId = ghost.id
      ghost.ht = roseGhostMaxHp(rose.level)
      if (ghost.hp > ghost.ht) ghost.hp = ghost.ht
    }
    if (!rose || !this.roseEquipped(rose) || this.hasBuff(hero, 'buff:magic-immune')) {
      // `GhostHero.NoRoseDamage`: 1 HP per turn, ignoring armor.
      this.damage(ghost, 1, null)
      if (!ghost.active || ghost.hp <= 0) return
    }
    ghost.fieldOfView = [...this.dep.fieldOfView(this.map(), ghost.pos)]
    const enemy = this.roseGhostChooseEnemy(ghost)
    if (enemy) {
      ghost.enemyId = enemy.id
      ghost.enemySeen = true
      ghost.alerted = true
    } else {
      ghost.enemyId = null
      ghost.enemySeen = false
    }
    const defend = ghost.defendingPos ?? -1
    if (ghost.ai === 'hunting') {
      // DirectableAlly.Hunting override: fall back to the defend order.
      if (enemy && defend !== -1 && this.map().heroFov[defend] && !this.roseGhostCanAttack(ghost, enemy)) {
        ghost.target = defend
        ghost.ai = 'wandering'
        return
      }
      if (enemy) {
        ghost.target = enemy.pos
        if (this.roseGhostCanAttack(ghost, enemy)) {
          this.attack(ghost, enemy)
          this.spend(ghost, this.roseGhostCombat().attackDelay)
          return
        }
        const step = this.dep.nextStep(this.map(), ghost.pos, enemy.pos, this.occupied(ghost.id))
        if (step !== null && this.mobTravel(ghost, step)) {
          this.spend(ghost, this.dep.actionDelay(ghost, 'move', this.w))
          return
        }
        this.spend(ghost, 1)
        return
      }
      // `Mob.Hunting` with no enemy: give up and wander toward the hero.
      ghost.ai = 'wandering'
      ghost.target = hero.pos
      this.spend(ghost, 1)
      return
    }
    // DirectableAlly.Wandering.
    if (enemy && !(ghost.movingToDefendPos ?? false)
      && (defend === -1 || !this.map().heroFov[defend] || this.roseGhostCanAttack(ghost, enemy))) {
      ghost.enemySeen = true
      ghost.ai = 'hunting'
      ghost.target = enemy.pos
      return
    }
    ghost.enemySeen = false
    const target = defend !== -1 ? defend : hero.pos
    ghost.target = target
    const step = this.dep.nextStep(this.map(), ghost.pos, target, this.occupied(ghost.id))
    if (step !== null && this.mobTravel(ghost, step)) {
      if (ghost.pos === defend) ghost.movingToDefendPos = false
      // `GhostHero.speed()`: 2x while returning to the hero.
      const speed = roseGhostSpeedMultiplier({ wandering: true, defendingPos: defend, distanceToHero: this.distance(ghost.pos, hero.pos) })
      this.spend(ghost, this.dep.actionDelay(ghost, 'move', this.w) / speed)
      return
    }
    if (ghost.movingToDefendPos) {
      ghost.defendingPos = ghost.pos
      ghost.movingToDefendPos = false
    }
    this.spend(ghost, 1)
  }

/** `GhostHero.destroy()`: sayDefeated + clear ghost/charge state on the rose. */
export function onRoseGhostDeathImpl(this: Engine, ghost: Mutable<MobState>): void {
    const variant = this.random.IntRange(1, 3)
    const key = this.roseBossActive() ? ROSE_GHOST_MESSAGE_KEYS.defeatedByBoss : ROSE_GHOST_MESSAGE_KEYS.defeatedByEnemy
    this.emit('log', ghost, this.w.hero, { action: 'rose-ghost-defeated', messageKey: `${key}_${variant}`, ghostId: ghost.id }, ghost.pos, this.w.hero.pos)
    const rose = this.heroRoseItem()
    const data = rose ? this.artifactComponent(rose) : undefined
    if (!data) return
    // Only the rose that owns this actor is cleared (Trinity's spirit-form ghost
    // is not the DriedRose GhostHero and has no rose reference).
    if (Math.trunc(Number(data.data.ghostId ?? 0)) !== ghost.id) return
    data.data.ghostId = 0
    data.data.charge = 0
    data.data.partialCharge = 0
  }

/**
   * `ArtifactRecharge.charge` for the equipped artifact. `HornOfPlenty` overrides
   * `Artifact.charge`, so eating normal food with Mystical/Enlightening Meal adds
   * 0.25 charge progress per recharge turn instead of widening the generic
   * level-based estimate. A cursed horn ignores the recharge (HornOfPlenty.java
   * L176), matching `ArtifactBuff.isCursed`.
   */
export function artifactRechargeFromMealImpl(this: Engine, artifact: Mutable<ItemState>, data: Mutable<ComponentState>, stats: NonNullable<ItemDefinition['artifact']>, turns: number): void {
    if (stats.passive === 'horn') {
      // `ArtifactRecharge` skips cursed ArtifactBuffs entirely.
      if (artifact.cursed) return
      const result = hornGainCharge({
        level: artifact.level,
        charge: Number(data.data.charge ?? 0),
        partialCharge: Number(data.data.partialCharge ?? 0),
        amount: turns,
      })
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      if (result.full) this.emit('log', this.w.hero, null, { action: 'horn-full', itemId: artifact.id, messageKey: HORN_MESSAGE_KEYS.full }, this.w.hero.pos, this.w.hero.pos)
      return
    }
    if (stats.passive === 'spellbook') {
      // `UnstableSpellbook.charge(Hero, float)`: 0.1f*amount partial charge per
      // recharge turn, integer charge, level-dependent cap.
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const result = spellbookChargeFromAmount(
        Number(data.data.charge ?? 0), Math.fround(Number(data.data.partialCharge ?? 0)),
        spellbookChargeCap(artifact.level), turns,
      )
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      return
    }
    if (stats.passive === 'rose') {
      // `DriedRose.charge(Hero, float)`: 4*amount partial charge, or heals the
      // living ghost by round((1 + level/3f)*amount).
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const ghost = this.findRoseGhost(data)
      if (!ghost) {
        const result = roseChargeFromAmount(Number(data.data.charge ?? 0), Math.fround(Number(data.data.partialCharge ?? 0)), turns)
        data.data.charge = result.charge
        data.data.partialCharge = result.partialCharge
        if (Number(data.data.charge) >= ROSE_CHARGE_CAP) this.emit('log', this.w.hero, null, { action: 'rose-charged', itemId: artifact.id, messageKey: ROSE_MESSAGE_KEYS.charged }, this.w.hero.pos, this.w.hero.pos)
      } else if (ghost.hp < ghost.ht) {
        const heal = roseHealFromAmount(artifact.level, turns)
        ghost.hp = Math.min(ghost.ht, ghost.hp + heal)
        this.emit('heal', ghost, ghost, { amount: heal, action: 'rose-charge' })
      }
      return
    }
    if (artifact.typeId === 'item:cloak-of-shadows') {
      // `CloakOfShadows.charge(Hero, float)`: ArtifactRecharge is the only other
      // way a cloak gains charge. Keep the integer charge/partial split and the
      // dynamic `min(level()+3,10)` cap; a carried cloak (Light Cloak) gets the
      // 25/50/75% discount.
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const cap = cloakChargeCap(artifact.level)
      let charge = cloakNormalizeCharge(artifact.level, data.data.charge)
      let partial = Math.fround(Number(data.data.partialCharge ?? 0))
      if (charge < cap) {
        let amount = Math.fround(turns)
        const equipped = artifact.location.kind === 'equipped' && artifact.location.slot === 'artifact' && this.w.hero.equipment.artifact === artifact.id
        if (!equipped) {
          const points = pointsInTalent(this.w.hero.talents, 'light-cloak')
          amount = Math.fround(amount * Math.fround(Math.fround(0.75 * points) / 3))
        }
        partial = Math.fround(partial + Math.fround(0.25 * amount))
        while (partial >= 1) {
          charge++
          partial = Math.fround(partial - 1)
        }
        if (charge >= cap) {
          charge = cap
          partial = 0
        }
      }
      data.data.charge = charge
      data.data.partialCharge = partial
      return
    }
    // `EtherealChains.charge(Hero, amount)` (EtherealChains.java L255-L266):
    // 0.5*amount partial charge below twice the soft cap, no clamp.
    if (stats.passive === 'chains') {
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const result = chainsChargeFromAmount({
        level: artifact.level,
        charge: Number(data.data.charge ?? 0),
        partialCharge: Number(data.data.partialCharge ?? 0),
        cursed: artifact.cursed,
        magicImmune: false,
        regenerationOn: true,
        chargeMultiplier: this.artifactChargeMultiplier(),
      }, turns)
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      return
    }
    // `AlchemistsToolkit.charge(Hero, amount)` (AlchemistsToolkit.java L144-L153):
    // 0.25*amount partial energy per recharge turn.
    if (stats.passive === 'toolkit') {
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const result = toolkitChargeFromAmount({
        level: artifact.level,
        charge: Number(data.data.charge ?? 0),
        partialCharge: Number(data.data.partialCharge ?? 0),
        cursed: artifact.cursed,
        magicImmune: false,
        chargeMultiplier: this.artifactChargeMultiplier(),
      }, turns)
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      return
    }
    // `TalismanOfForesight.charge(Hero, amount)` (TalismanOfForesight.java
    // L102-L117): 2*amount partial charge, clamped at 100.
    if (stats.passive === 'foresight') {
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const result = talismanChargeFromAmount({
        level: artifact.level,
        charge: Number(data.data.charge ?? 0),
        partialCharge: Number(data.data.partialCharge ?? 0),
        cursed: artifact.cursed,
        magicImmune: false,
        regenerationOn: true,
        chargeMultiplier: this.artifactChargeMultiplier(),
      }, turns)
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      if (result.full) {
        this.emit('log', this.w.hero, null, { action: 'talisman-full', itemId: artifact.id, messageKey: TALISMAN_MESSAGE_KEYS.fullCharge }, this.w.hero.pos, this.w.hero.pos)
      }
      return
    }
    if (stats.passive === 'hourglass') {
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const result = addArtifactCharge(Number(data.data.charge ?? 0), Number(data.data.partialCharge ?? 0), this.artifactChargeCap(stats, artifact.level), Math.fround(0.25 * turns))
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      return
    }
    if (stats.passive === 'beacon') {
      if (artifact.cursed) return
      const result = addArtifactCharge(Number(data.data.charge ?? 0), Number(data.data.partialCharge ?? 0), this.artifactChargeCap(stats, artifact.level), Math.fround(0.25 * turns))
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      return
    }
    if (stats.passive === 'key') {
      if (artifact.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
      const result = addArtifactCharge(Number(data.data.charge ?? 0), Number(data.data.partialCharge ?? 0), this.artifactChargeCap(stats, artifact.level), Math.fround(0.133 * turns))
      data.data.charge = result.charge
      data.data.partialCharge = result.partialCharge
      return
    }
    // Generic fallback for artifacts without a `charge()` override.
    const recharge = turns * (0.05 + artifact.level * 0.005)
    data.data.charge = Math.min(stats.chargeCap, Number(data.data.charge ?? 0) + recharge)
  }

/**
   * `Talent.onArtifactUsed` (Talent.java L804-L830). Enhanced Rings keeps its
   * timestamp field; the non-Cleric Divine Sense talent prolongs the same
   * tracker for `hero.cooldown() + 1`, i.e. the turn the artifact action just
   * took. The non-Cleric Cleanse talent then rolls 10/20/30% to detach every
   * NEGATIVE hero buff.
   */
export function onArtifactUsedImpl(this: Engine): void {
    const hero = this.w.hero
    const enhanced = pointsInTalent(hero.talents, 'enhanced-rings')
    if (enhanced > 0) {
      ;(hero as Mutable<HeroState>).enhancedRingsUntil = this.w.scheduler.now + 3 * enhanced
      this.emit('buff', hero, null, { action: 'enhanced-rings', turns: 3 * enhanced }, hero.pos, hero.pos)
    }
    if (hero.heroClass !== 'cleric' && pointsInTalent(hero.talents, 'divine-sense') > 0) {
      // `Buff.prolong` keeps the later deadline when a tracker already exists.
      const turns = Math.max(1, Math.fround(hero.time - this.w.scheduler.now + 1))
      this.attachClericBuff(hero, 'buff:divine-sense', 'prolong', turns, hero.id)
      this.refreshVision()
      this.emit('buff', hero, null, { action: 'divine-sense', turns, artifact: true }, hero.pos, hero.pos)
    }
    const cleanse = pointsInTalent(hero.talents, 'cleanse')
    // `hasTalent` short-circuits before the roll, so Clerics and heroes without
    // the talent must not consume a `Random.Int(10)` draw.
    if (hero.heroClass !== 'cleric' && cleanse > 0 && artifactCleanseTriggered(cleanse, this.random.Int(10))) {
      // Upstream only flares on an actual removal; the engine exposes the
      // removal as a buff event so the renderer can play the same cue.
      if (this.detachNegativeBuffs(hero)) {
        this.emit('buff', hero, null, { action: 'cleanse', talent: true }, hero.pos, hero.pos)
      }
    }
  }

/** `kindofMisc.isEquipped`: HornOfPlenty can sit in the artifact or misc slot. */
export function hornEquippedImpl(this: Engine, item: ItemState): boolean {
    return item.location.kind === 'equipped'
      && (item.location.slot === 'artifact' || item.location.slot === 'misc')
      && (this.w.hero.equipment[item.location.slot] === item.id)
  }

/** Equipped horn including a cursed one, which `equippedArtifact` deliberately filters out. */
export function wornHornImpl(this: Engine): { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> } | null {
    const candidates: readonly (ItemId | null)[] = [this.w.hero.equipment.artifact, this.w.hero.equipment.misc]
    for (const id of candidates) {
      if (!id) continue
      const item = this.w.items.find(entry => entry.id === id)
      if (!item || item.location.kind !== 'equipped' || !this.hornEquipped(item)) continue
      const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
      const stats = definition?.kind === 'item' ? definition.artifact : undefined
      const data = this.artifactComponent(item)
      if (!stats || stats.passive !== 'horn' || !data) continue
      return { item: item as Mutable<ItemState>, data, stats }
    }
    return null
  }

/**
   * `HornOfPlenty.execute(hero, action)` (HornOfPlenty.java L90-L125).
   * SNACK/EAT only log when the horn is unequipped or empty (no turn is spent);
   * STORE opens the WndBag item selector, modelled by an `item` selection request.
   */
export function hornUseImpl(this: Engine, item: Mutable<ItemState>, action?: HornAction): void {
    const hero = this.w.hero
    if (this.hasBuff(hero, 'buff:magic-immune')) return
    if (action === 'store') {
      this.hornOpenStore(item)
      return
    }
    if (!this.hornEquipped(item)) {
      this.emit('log', hero, null, { action: 'horn-need-equip', itemId: item.id, messageKey: HORN_MESSAGE_KEYS.needToEquip }, hero.pos, hero.pos)
      return
    }
    const horn = this.wornHorn()
    if (!horn || horn.item.id !== item.id) return
    if (Math.trunc(Number(horn.data.data.charge ?? 0)) <= 0) {
      this.emit('log', hero, null, { action: 'horn-no-food', itemId: item.id, messageKey: HORN_MESSAGE_KEYS.noFood }, hero.pos, hero.pos)
      return
    }
    this.hornEat(horn, action !== 'eat')
    this.advance()
  }

/**
   * `HornOfPlenty.doEatEffect` (HornOfPlenty.java L127-L167). `Hunger.satisfy`
   * runs first, then Statistics, then the charge is consumed before the turn is
   * spent, then `Talent.onFoodEaten`. The horn's own satisfy() has no cursed
   * multiplier (only `Food.satisfy` has that) but DOES divide its per-charge
   * satiety by 3 under `Challenges.NO_FOOD`.
   */
export function hornEatImpl(this: Engine, horn: { item: Mutable<ItemState>; data: Mutable<ComponentState> }, snack: boolean, chargesOverride?: number): void {
    const hero = this.w.hero
    const chargeCap = hornChargeCap(horn.item.level)
    const charge = Math.min(chargeCap, Math.trunc(Number(horn.data.data.charge ?? 0)))
    if (charge <= 0) return
    const challengesMask = this.challengeMask()
    const chargesToUse = Math.min(charge, chargesOverride ?? hornChargesToEat({ hungerLevel: this.survival().hunger.level, charge, snack, challengesMask }))
    // `satietyPerCharge = (int)(Hunger.STARVING/5f)`, `/= 3` under NO_FOOD
    // (HornOfPlenty.java L128-L131).
    const energy = hornSatietyPerCharge(challengesMask) * chargesToUse
    const result = eatFood(this.survival(), { target: { hp: hero.hp, ht: hero.ht, shielding: hero.shielding }, now: this.w.scheduler.now, energy })
    requireRule(result.ok, result.ok ? 'invalid-save' : result.error.code, result.ok ? '' : result.error.message)
    // Same re-timing as Food.execute: eating time is not scaled by hero speed.
    const actionTime = foodEatingTime(FOOD_TIME_TO_EAT, hero.talents)
    const eaten = {
      ...result,
      actionTime,
      events: result.events.map(entry => entry.type === 'food-eaten' ? { ...entry, data: { ...entry.data, actionTime } } : entry),
    }
    this.commitSurvival(eaten)
    this.stats().foodEaten++
    horn.data.data.charge = charge - chargesToUse
    this.onArtifactUsed()
    this.emit('item', hero, null, {
      action: 'horn-eat', itemId: horn.item.id, typeId: horn.item.typeId, snack,
      chargesToUse, energy, charge: horn.data.data.charge, chargeCap,
      frame: hornSpriteFrame(Number(horn.data.data.charge)),
    }, hero.pos, hero.pos)
    this.emit('log', hero, null, { action: 'horn-eat', itemId: horn.item.id, messageKey: HORN_MESSAGE_KEYS.eat }, hero.pos, hero.pos)
    const frozenAtHornEat = this.timeFreezeActive()
    this.spend(hero, actionTime)
    if (!frozenAtHornEat) this.w.hero.time = spendTime(this.w.scheduler.now, actionTime)
    this.applyOnFoodEaten(energy, true)
  }

/**
   * `HornOfPlenty.itemSelector` (HornOfPlenty.java L314-L348): WndBag filtered to
   * carried Food, opened by AC_STORE. Reuses the existing `item` selection request
   * and `select-item` command, so no new UI protocol is needed.
   */
export function hornOpenStoreImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    requireRule(this.hornEquipped(item) && this.wornHorn()?.item.id === item.id, 'invalid-target', 'Equip the horn of plenty first')
    const horn = this.wornHorn()!
    requireRule(!horn.item.cursed, 'invalid-target', 'A cursed horn cannot store food')
    requireRule(horn.item.level < HORN_LEVEL_CAP, 'invalid-target', 'The horn has consumed all the food it can')
    const candidates = this.w.items
      .filter(entry => entry.location.kind === 'inventory' && entry.location.ownerId === hero.id
        && (this.dep.definitions.get(entry.typeId) as ItemDefinition | undefined)?.food !== undefined)
      .map(entry => entry.id)
    const requestId = `request:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = { kind: 'awaiting-selection', request: { kind: 'item', requestId, sourceItemId: item.id, candidates, cancel: 'allowed' } }
    this.emit('item', hero, null, { action: 'horn-store-select', itemId: item.id, requestId, candidates: candidates.length }, hero.pos, hero.pos)
  }

/**
   * `HornOfPlenty.gainFoodValue` + itemSelector.onSelect (HornOfPlenty.java
   * L227-L252, L332-L344): spends Food.TIME_TO_EAT, adds the item's energy (plus
   * the Pasty/PhantomMeat/MeatPie bonus), levels the horn, then detaches exactly
   * one item from the stack.
   */
export function hornStoreFoodImpl(this: Engine, horn: { item: Mutable<ItemState>; data: Mutable<ComponentState> }, food: Mutable<ItemState>): void {
    const hero = this.w.hero
    const definition = this.dep.definitions.get(food.typeId) as ItemDefinition | undefined
    requireRule(definition?.food !== undefined && food.location.kind === 'inventory' && food.location.ownerId === hero.id, 'invalid-target', 'The horn can only store carried food')
    // `HornOfPlenty.itemSelector.onSelect`: a raw Blandfruit is rejected before
    // any turn is spent.
    if (food.typeId === ITEM_IDS.blandfruit && this.blandfruitPotionType(food) === null) {
      this.emit('log', hero, null, { action: 'horn-reject-blandfruit', messageKey: 'items.artifacts.hornofplenty.reject' }, hero.pos, hero.pos)
      return
    }
    // `hero.spend(Food.TIME_TO_EAT)` happens before gainFoodValue upstream.
    const frozenAtHornStore = this.timeFreezeActive()
    this.spend(hero, FOOD_TIME_TO_EAT)
    if (!frozenAtHornStore) this.w.hero.time = spendTime(this.w.scheduler.now, FOOD_TIME_TO_EAT)
    const result = hornFeedFood({
      state: { level: horn.item.level, storedFoodEnergy: Number(horn.data.data.storedFoodEnergy ?? 0) },
      foodTypeId: food.typeId,
      energy: definition!.food!.energy,
    })
    const previousLevel = horn.item.level
    horn.item.level = result.level
    if (result.level > previousLevel) horn.item.levelKnown = true
    horn.data.data.storedFoodEnergy = result.storedFoodEnergy
    if (result.level > previousLevel) {
      this.emit('item', hero, null, { action: 'artifact-level-up', itemId: horn.item.id, typeId: horn.item.typeId, level: result.level }, hero.pos, hero.pos)
    }
    this.emit('item', hero, null, {
      action: 'horn-store', itemId: food.id, typeId: food.typeId, energy: definition!.food!.energy,
      storedFoodEnergy: result.storedFoodEnergy, level: result.level, chargeCap: hornChargeCap(result.level),
    }, hero.pos, hero.pos)
    if (result.outcome === 'feed') this.emit('log', hero, null, { action: 'horn-feed', messageKey: HORN_MESSAGE_KEYS.feed }, hero.pos, hero.pos)
    else if (result.outcome === 'level-up') this.emit('log', hero, null, { action: 'horn-level-up', level: result.level, messageKey: HORN_MESSAGE_KEYS.levelUp }, hero.pos, hero.pos)
    else if (result.outcome === 'max-level') this.emit('log', hero, null, { action: 'horn-max-level', level: result.level, messageKey: HORN_MESSAGE_KEYS.maxLevel }, hero.pos, hero.pos)
    // `item.detach(hero.belongings.backpack)` removes one unit of the stack.
    if (--food.quantity === 0) {
      this.w.items = this.w.items.filter(entry => entry.id !== food.id)
      this.w.hero.inventory = this.w.hero.inventory.filter(id => id !== food.id)
    }
  }

/**
   * `Hero.earnExp`'s on-gain artifact hooks (Hero.java L2010-L2029):
   * `chainsRecharge.gainExp`, `hornRecharge.gainCharge` and
   * `kitEnergy.gainCharge`, all before the level-up loop. The port originally
   * used this helper for the horn only; the chains/toolkit hooks share the same
   * `levelPortion = exp / maxExp`.
   */
export function chargeHornOnExperienceImpl(this: Engine, amount: number): void {
    const percent = amount / experienceForLevel(this.w.hero.level)
    const horn = this.wornHorn()
    if (horn && !horn.item.cursed) {
      const result = hornGainExpCharge({
        level: horn.item.level,
        charge: Number(horn.data.data.charge ?? 0),
        partialCharge: Number(horn.data.data.partialCharge ?? 0),
        expPercent: percent,
        chargeMultiplier: this.hornChargeMultiplier(),
      })
      horn.data.data.charge = result.charge
      horn.data.data.partialCharge = result.partialCharge
      if (result.full) this.emit('log', this.w.hero, null, { action: 'horn-full', itemId: horn.item.id, messageKey: HORN_MESSAGE_KEYS.full }, this.w.hero.pos, this.w.hero.pos)
      if (result.gained > 0) {
        this.emit('item', this.w.hero, null, {
          action: 'horn-charge', itemId: horn.item.id, charge: result.charge, chargeCap: hornChargeCap(horn.item.level),
          partialCharge: result.partialCharge, gained: result.gained, frame: hornSpriteFrame(result.charge),
        }, this.w.hero.pos, this.w.hero.pos)
      }
    }
    // `EtherealChains.chainsRecharge.gainExp` (EtherealChains.java L321-L340).
    const chains = this.wornArtifactByPassive('chains')
    if (chains) {
      const data = chains.data.data
      const result = chainsGainExp({
        level: chains.item.level,
        exp: Number(data.exp ?? 0),
        charge: Number(data.charge ?? 0),
        partialCharge: Number(data.partialCharge ?? 0),
        levelPortion: percent,
        cursed: chains.item.cursed,
        magicImmune: this.hasBuff(this.w.hero, 'buff:magic-immune'),
      })
      data.exp = result.exp
      data.charge = result.charge
      data.partialCharge = result.partialCharge
      if (result.leveledUp) {
        chains.item.level = result.level
        chains.item.levelKnown = true
        // `EtherealChains.java:358` is a `countUses(..., 2)`: one level-up
        // earns two catalog uses.
        this.emit('item', this.w.hero, null, {
          action: 'artifact-level-up', itemId: chains.item.id, typeId: chains.item.typeId,
          level: result.level, uses: 2, messageKey: CHAINS_MESSAGE_KEYS.levelUp,
        }, this.w.hero.pos, this.w.hero.pos)
      }
    }
    // `MasterThievesArmband.Thievery.gainCharge` (MasterThievesArmband.java L272-L297).
    const armband = this.wornArtifactByPassive('armband')
    if (armband) {
      const data = armband.data.data
      const result = armbandGainCharge({
        level: armband.item.level,
        charge: Number(data.charge ?? 0),
        partialCharge: Number(data.partialCharge ?? 0),
        levelPortion: percent,
        chargeMultiplier: this.artifactChargeMultiplier(),
        cursed: armband.item.cursed,
        magicImmune: this.hasBuff(this.w.hero, 'buff:magic-immune'),
      })
      data.charge = result.charge
      data.partialCharge = result.partialCharge
      if (result.full) this.emit('log', this.w.hero, null, { action: 'armband-full', itemId: armband.item.id }, this.w.hero.pos, this.w.hero.pos)
    }
    // `AlchemistsToolkit.kitEnergy.gainCharge` (AlchemistsToolkit.java L249-L266).
    const toolkit = this.wornArtifactByPassive('toolkit')
    if (toolkit) {
      const data = toolkit.data.data
      const result = toolkitGainCharge({
        level: toolkit.item.level,
        charge: Number(data.charge ?? 0),
        partialCharge: Number(data.partialCharge ?? 0),
        cursed: toolkit.item.cursed,
        magicImmune: this.hasBuff(this.w.hero, 'buff:magic-immune'),
        chargeMultiplier: this.artifactChargeMultiplier(),
      }, percent)
      data.charge = result.charge
      data.partialCharge = result.partialCharge
    }
  }

/** `RingOfEnergy.artifactChargeMultiplier`: Energy ring plus non-Rogue Light Cloak. */
export function hornChargeMultiplierImpl(this: Engine): number {
    let multiplier = this.armorChargeMultiplier()
    const lightCloak = pointsInTalent(this.w.hero.talents, 'light-cloak')
    if (this.w.hero.heroClass !== 'rogue' && lightCloak > 0) multiplier *= 1 + (0.2 * lightCloak) / 3
    return multiplier
  }

/**
   * `ArtifactRecharge.act` charges each active `Artifact.ArtifactBuff`. The Web
   * port only attaches an ArtifactBuff while the artifact is equipped, so the
   * equipped artifact's `Artifact.charge` is applied here. The hourglass,
   * beacon and skeleton key use their real 0.25/0.25/0.133 overrides; every
   * other artifact keeps the generic +amount path (documented in its item).
   */
export function chargeEquippedArtifactImpl(this: Engine, amount: number): void {
    if (!(amount > 0)) return
    const hero = this.w.hero
    const id = hero.equipment.artifact
    if (!id) return
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.location.kind !== 'equipped') return
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const data = this.artifactComponent(item)
    if (!definition?.artifact || !data) return
    const ghost = this.w.mobs.find(mob => mob.active && mob.hp > 0 && mob.levelId === this.w.currentLevelId && mob.typeId === 'mob:rose-ghost')
    const result = applyArtifactRecharge({
      typeId: item.typeId, level: item.level, cursed: item.cursed,
      magicImmune: this.hasBuff(hero, 'buff:magic-immune'), equipped: true,
      charge: Number(data.data.charge ?? 0), partialCharge: Number(data.data.partialCharge ?? 0),
      amount, lightReadingPoints: pointsInTalent(hero.talents, 'light-reading'),
      ghostMissingHp: ghost !== undefined && ghost.hp < ghost.ht, ghostHt: ghost?.ht ?? 0,
      cooldown: Number(data.data.cooldown ?? 0),
    })
    if (!result.ok) return
    data.data.charge = result.charge
    data.data.partialCharge = result.partialCharge
    if (result.ghostHeal > 0 && ghost) ghost.hp = Math.min(ghost.ht, ghost.hp + result.ghostHeal)
    if (result.radiating === true && result.cooldown !== undefined) {
      data.data.cooldown = result.cooldown
      this.emit('buff', hero, null, { action: 'artifact-thorns', itemId: item.id, cooldown: result.cooldown }, hero.pos, hero.pos)
    }
    this.emit('buff', hero, null, { action: 'artifact-recharge-charge', typeId: item.typeId, charge: data.data.charge }, hero.pos, hero.pos)
  }

/** `Buff.affect(hero, MagicImmune.class, 20f)` plus its attach detaches. */
export function artifactRechargeStateImpl(this: Engine): { readonly targetId: ActorId; readonly left: number; readonly ignoreHornOfPlenty: boolean } | null {
    const actor = this.w.actors.find(entry => entry.active && entry.typeId === ARTIFACT_RECHARGE_ACTOR_TYPE_ID && entry.components[0]?.data.targetId === this.w.hero.id)
    return actor ? readArtifactRechargeData(actor.components[0]!.data) : null
  }

/**
   * Per-level `chargeCap` for the three artifacts added in this batch. The
   * static `ArtifactStats.chargeCap` is the level-cap maximum (used by the
   * generic trinity/status projections); the live cap is `5+level`,
   * `3+level`, `3+level/2` respectively.
   */
export function artifactChargeCapImpl(this: Engine, stats: NonNullable<ItemDefinition['artifact']>, level: number): number {
    switch (stats.passive) {
      case 'hourglass': return 5 + level
      case 'beacon': return 3 + level
      case 'key': return 3 + Math.trunc(level / 2)
      default: return stats.chargeCap
    }
  }

/** The `charge` field seeded by each constructor at a given item level. */
export function artifactInitialChargeImpl(this: Engine, stats: NonNullable<ItemDefinition['artifact']>, level: number): number {
    switch (stats.passive) {
      case 'hourglass': return 5 + level
      case 'key': return 3 + Math.trunc(level / 2)
      case 'beacon': return 0
      default: return stats.initialCharge
    }
  }

/** Equipped hourglass, including a cursed one and any active TimeStasis/Freeze. */
export function equippedHourglassImpl(this: Engine): EquippedHourglass | null {
    const id = this.w.hero.equipment.artifact
    if (!id) return null
    const item = this.w.items.find(entry => entry.id === id)
    if (!item || item.location.kind !== 'equipped' || item.location.slot !== 'artifact') return null
    const definition = this.dep.definitions.get(item.typeId) as ItemDefinition | undefined
    const stats = definition?.kind === 'item' ? definition.artifact : undefined
    const data = this.artifactComponent(item)
    if (!stats || stats.passive !== 'hourglass' || !data) return null
    const buff = data.data.hourglassBuff
    const active: HourglassActive | null = buff === 'stasis' || buff === 'freeze' ? buff : null
    return { item: item as Mutable<ItemState>, data, stats, active }
  }

/** `Dungeon.hero.buff(TimekeepersHourglass.timeFreeze.class) != null`. */
export function timeFreezeActiveImpl(this: Engine): boolean {
    return this.equippedHourglass()?.active === 'freeze'
  }

export function hourglassStasisActiveImpl(this: Engine): boolean {
    return this.equippedHourglass()?.active === 'stasis'
  }

/**
   * `TimekeepersHourglass.timeFreeze.processTime(float)`. The hero's own
   * `spendConstant` is redirected here while frozen, so the scheduler never
   * advances and every other actor stays at its current time.
   */
export function processHourglassTimeImpl(this: Engine, time: number): void {
    const state = this.equippedHourglass()
    if (!state || state.active !== 'freeze') return
    let turnsToCost = Math.fround(Number(state.data.data.hourglassTurnsToCost ?? 2))
    let charge = Math.trunc(Number(state.data.data.charge ?? 0))
    turnsToCost = Math.fround(turnsToCost - Math.fround(time))
    while (turnsToCost < -0.001) {
      turnsToCost = Math.fround(turnsToCost + 2)
      charge--
    }
    state.data.data.hourglassTurnsToCost = turnsToCost
    state.data.data.charge = charge
    if (charge < 0 || (charge === 0 && turnsToCost <= 0)) {
      state.data.data.charge = 0
      this.detachHourglassActive('exhausted')
    }
  }

/** Clear the active hourglass buff, restoring stasis counters or firing freeze presses. */
export function detachHourglassActiveImpl(this: Engine, reason: 'deactivate' | 'attack' | 'dispel' | 'unequip' | 'exhausted' | 'stasis-end'): void {
    const state = this.equippedHourglass()
    if (!state || state.active === null) return
    const active = state.active
    const presses = Array.isArray(state.data.data.hourglassPresses)
      ? state.data.data.hourglassPresses.map(Number).filter(Number.isInteger)
      : []
    delete state.data.data.hourglassBuff
    delete state.data.data.hourglassStasisTurns
    delete state.data.data.hourglassTurnsToCost
    delete state.data.data.hourglassPresses
    const hero = this.w.hero
    if (active === 'stasis') {
      if (hero.invisible > 0) hero.invisible--
      if (hero.paralysed > 0) hero.paralysed--
    } else {
      this.triggerHourglassPresses(presses)
    }
    this.emit('buff', hero, null, { action: 'hourglass-detach', mode: active, reason }, hero.pos, hero.pos)
    this.refreshVision()
  }

/** `Level.beforeTransition` -> `timeFreeze.disarmPresses()`. */
export function disarmHourglassPressesImpl(this: Engine): void {
    const state = this.equippedHourglass()
    if (!state || state.active !== 'freeze') return
    const presses = Array.isArray(state.data.data.hourglassPresses)
      ? state.data.data.hourglassPresses.map(Number).filter(Number.isInteger)
      : []
    for (const cell of presses) {
      const plant = this.plantAtCell(cell)
      if (plant && plant.kind !== 'rotberry') this.uprootLevelPlant(cell)
      const trap = this.plantTrapAt(cell)
      if (trap?.disarmedByActivation) this.disarmTrap(cell)
    }
    state.data.data.hourglassPresses = []
    if (presses.length > 0) this.emit('terrain', this.w.hero, null, { action: 'hourglass-disarm-presses', cells: presses }, this.w.hero.pos, null)
  }

/** `timeFreeze.triggerPresses()`: plant.trigger() then trap.trigger() per cell. */
export function triggerHourglassPressesImpl(this: Engine, presses: readonly number[]): void {
    if (presses.length === 0) return
    for (const cell of presses) {
      const plant = this.plantAtCell(cell)
      if (plant) triggerPlant(this.plantContext(), plant)
      this.triggerTrap(cell)
    }
    this.emit('terrain', this.w.hero, null, { action: 'hourglass-trigger-presses', cells: [...presses] }, this.w.hero.pos, null)
  }

/** `timeFreeze.setDelayedPress(cell)` (duplicates are ignored, order is kept). */
export function addHourglassPressImpl(this: Engine, cell: number): void {
    const state = this.equippedHourglass()
    if (!state || state.active !== 'freeze') return
    const presses = Array.isArray(state.data.data.hourglassPresses)
      ? state.data.data.hourglassPresses.map(Number).filter(Number.isInteger)
      : []
    if (!presses.includes(cell)) {
      presses.push(cell)
      state.data.data.hourglassPresses = presses
    }
  }

/** One `timeStasis` skipped hero turn; detaches when the 5*usedCharge window ends. */
export function tickHourglassStasisImpl(this: Engine): void {
    const state = this.equippedHourglass()
    if (!state || state.active !== 'stasis') return
    const left = Math.max(0, Math.trunc(Number(state.data.data.hourglassStasisTurns ?? 0)) - 1)
    if (left <= 0) this.detachHourglassActive('stasis-end')
    else state.data.data.hourglassStasisTurns = left
  }

/** `TimekeepersHourglass.hourglassRecharge.act`. */
export function tickHourglassRechargeImpl(this: Engine): void {
    const state = this.equippedHourglass()
    // TimeFreeze stops the hero's clock, so its passive actor never reaches its
    // next tick. TimeStasis still advances time, so the hourglass recharges.
    if (!state || state.active === 'freeze') return
    if (state.item.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
    if (!lockedFloorAllowsRegeneration(this.survival())) return
    const cap = this.artifactChargeCap(state.stats, state.item.level)
    let charge = Math.trunc(Number(state.data.data.charge ?? 0))
    let partial = Math.fround(Number(state.data.data.partialCharge ?? 0))
    if (charge < cap) {
      const missing = cap - charge
      const turns = Math.fround(90 - Math.fround(missing * 3))
      let gain = Math.fround(1 / turns)
      gain = Math.fround(gain * this.artifactChargeMultiplier())
      partial = Math.fround(partial + gain)
      while (partial >= 1) {
        charge++
        partial = Math.fround(partial - 1)
        if (charge === cap) partial = 0
      }
    }
    state.data.data.charge = charge
    state.data.data.partialCharge = partial
  }

/** `LloydsBeacon.beaconRecharge.act` (no MagicImmune check upstream). */
export function tickBeaconRechargeImpl(this: Engine): void {
    const state = this.wornArtifactByPassive('beacon')
    if (!state || state.item.cursed || !lockedFloorAllowsRegeneration(this.survival())) return
    const cap = this.artifactChargeCap(state.stats, state.item.level)
    let charge = Math.trunc(Number(state.data.data.charge ?? 0))
    let partial = Math.fround(Number(state.data.data.partialCharge ?? 0))
    if (charge < cap) {
      const missing = cap - charge
      const turns = Math.fround(100 - Math.fround(missing * 10))
      partial = Math.fround(partial + Math.fround(1 / turns))
      while (partial >= 1) {
        charge++
        partial = Math.fround(partial - 1)
        if (charge === cap) partial = 0
      }
    }
    state.data.data.charge = charge
    state.data.data.partialCharge = partial
  }

/** `SkeletonKey.keyRecharge.act`. */
export function tickSkeletonKeyRechargeImpl(this: Engine): void {
    const state = this.wornArtifactByPassive('key')
    if (!state || state.item.cursed || this.hasBuff(this.w.hero, 'buff:magic-immune')) return
    if (!lockedFloorAllowsRegeneration(this.survival())) return
    const cap = this.artifactChargeCap(state.stats, state.item.level)
    let charge = Math.trunc(Number(state.data.data.charge ?? 0))
    let partial = Math.fround(Number(state.data.data.partialCharge ?? 0))
    if (charge < cap) {
      const missing = cap - charge
      const turns = Math.fround(120 - Math.fround(missing * 7.5))
      let gain = Math.fround(1 / turns)
      gain = Math.fround(gain * this.artifactChargeMultiplier())
      partial = Math.fround(partial + gain)
      while (partial >= 1) {
        charge++
        partial = Math.fround(partial - 1)
        if (charge === cap) partial = 0
      }
    }
    state.data.data.charge = charge
    state.data.data.partialCharge = partial
  }

/** Once-per-hero-turn passive entries for the three artifacts in this batch. */
export function tickMissingArtifactsImpl(this: Engine): void {
    this.tickHourglassRecharge()
    this.tickBeaconRecharge()
    this.tickSkeletonKeyRecharge()
  }

/** One artifact message through the standard DomainEvent/log pipeline. */
export function artifactLogImpl(this: Engine, action: string, messageKey: string, extra: JsonObject = {}): void {
    this.emit('log', this.w.hero, null, { action, messageKey, ...extra }, this.w.hero.pos, this.w.hero.pos)
  }

/** `Invisibility.dispel()` slice used by the hourglass and beacon zappers. */
export function dispelHeroForArtifactImpl(this: Engine): void {
    this.dispelCloakStealth()
    this.w.hero.invisible = 0
    this.detachHourglassActive('dispel')
  }

/** `TimekeepersHourglass.execute(AC_ACTIVATE)` gates + WndOptions prompt. */
export function hourglassUseImpl(this: Engine, item: Mutable<ItemState>, _action: 'activate' | undefined): void {
    if (this.hasBuff(this.w.hero, 'buff:magic-immune')) return
    const state = this.equippedHourglass()
    if (!state || state.item.id !== item.id) {
      this.artifactLog('hourglass-need-equip', 'items.artifacts.artifact.need_to_equip', { itemId: item.id })
      return
    }
    if (state.active === 'stasis') return
    if (state.active === 'freeze') {
      this.detachHourglassActive('deactivate')
      this.artifactLog('hourglass-deactivate', HOURGLASS_MESSAGE_KEYS.deactivate, { itemId: item.id })
      return
    }
    const charge = Math.trunc(Number(state.data.data.charge ?? 0))
    if (charge <= 0) {
      this.artifactLog('hourglass-no-charge', HOURGLASS_MESSAGE_KEYS.noCharge, { itemId: item.id })
      return
    }
    if (state.item.cursed) {
      this.artifactLog('hourglass-cursed', HOURGLASS_MESSAGE_KEYS.cursed, { itemId: item.id })
      return
    }
    const requestId = `hourglass:${this.w.hero.id}:${this.saveData.payload.nextRequestSequence++}`
    this.w.phase = {
      kind: 'awaiting-selection',
      request: {
        kind: 'confirmation', requestId, messageKey: HOURGLASS_MESSAGE_KEYS.prompt,
        options: ['stasis', 'freeze'], cancel: 'forbidden',
      },
    }
    this.emit('item', this.w.hero, null, {
      action: 'hourglass-prompt', itemId: item.id, charge,
      chargeCap: this.artifactChargeCap(state.stats, state.item.level),
    }, this.w.hero.pos, this.w.hero.pos)
  }

/** `WndOptions.onSelect`: 0 = TimeStasis, 1 = TimeFreeze. */
export function resolveHourglassChoiceImpl(this: Engine, option: string): void {
    const state = this.equippedHourglass()
    requireRule(!!state && state.active === null && !state.item.cursed && Math.trunc(Number(state.data.data.charge ?? 0)) > 0, 'invalid-target', 'The hourglass can no longer be activated')
    if (option === 'stasis') this.startHourglassStasis(state!)
    else if (option === 'freeze') this.startHourglassFreeze(state!)
    else throw new RuleError('invalid-target', 'Choose stasis or freeze')
    this.w.phase = { kind: 'awaiting-command' }
    this.advance()
  }

/** `TimekeepersHourglass.timeStasis.attachTo` (5*usedCharge turns). */
export function startHourglassStasisImpl(this: Engine, state: EquippedHourglass): void {
    const hero = this.w.hero
    const charge = Math.trunc(Number(state.data.data.charge ?? 0))
    const usedCharge = Math.min(charge, 2)
    const turns = 5 * usedCharge
    state.data.data.charge = charge - usedCharge
    this.dispelHeroForArtifact()
    if (!hungerIsStarving(this.survival())) {
      const fed = eatFood(this.survival(), {
        target: { hp: hero.hp, ht: hero.ht, shielding: hero.shielding },
        now: this.w.scheduler.now, energy: turns,
      })
      requireRule(fed.ok, fed.ok ? 'invalid-save' : fed.error.code, fed.ok ? '' : fed.error.message)
      this.commitSurvival({ ...fed, events: fed.events.filter(event => event.type !== 'food-eaten') })
    }
    hero.invisible += 1
    hero.paralysed += 1
    state.data.data.hourglassBuff = 'stasis'
    state.data.data.hourglassStasisTurns = turns
    this.onArtifactUsed()
    this.emit('buff', hero, null, { action: 'hourglass-stasis', turns, usedCharge }, hero.pos, hero.pos)
    this.artifactLog('hourglass-stasis', HOURGLASS_MESSAGE_KEYS.onStasis, { turns, usedCharge })
    this.refreshVision()
  }

/** `TimekeepersHourglass.timeFreeze.attachTo` + `charge--` + `processTime(0)`. */
export function startHourglassFreezeImpl(this: Engine, state: EquippedHourglass): void {
    const hero = this.w.hero
    for (const mob of [...this.w.mobs]) {
      if (!mob.active || mob.hp <= 0 || mob.levelId !== this.w.currentLevelId) continue
      if (this.map().heroFov[mob.pos]) this.artifactProc(mob)
    }
    this.artifactLog('hourglass-freeze', HOURGLASS_MESSAGE_KEYS.onFreeze, { itemId: state.item.id })
    this.dispelHeroForArtifact()
    state.data.data.hourglassBuff = 'freeze'
    state.data.data.hourglassTurnsToCost = 2
    state.data.data.hourglassPresses = []
    state.data.data.charge = Math.max(0, Math.trunc(Number(state.data.data.charge ?? 0)) - 1)
    this.onArtifactUsed()
    this.emit('buff', hero, null, { action: 'hourglass-freeze', charge: state.data.data.charge }, hero.pos, hero.pos)
    this.processHourglassTime(0)
  }

/**
   * `TimekeepersHourglass.sandBag.doPickUp`: a carried/equipped uncursed
   * hourglass is upgraded (cap +1, sandBags tracking); the bag is consumed and
   * never enters the backpack. A missing/cursed hourglass leaves it on the heap.
   */
export function collectHourglassSandbagImpl(this: Engine, heap: Mutable<MapState['heaps'][number]>, item: ItemState): boolean {
    const hero = this.w.hero
    const hourglass = this.w.items.find(entry => entry.typeId === TIMEKEEPERS_HOURGLASS_TYPE_ID
      && (entry.location.kind === 'inventory' || entry.location.kind === 'equipped')
      && entry.location.ownerId === hero.id) as Mutable<ItemState> | undefined
    if (!hourglass || hourglass.cursed) {
      this.artifactLog('hourglass-sandbag-no-hourglass', HOURGLASS_MESSAGE_KEYS.sandNoHourglass, { itemId: item.id })
      return false
    }
    const data = this.artifactComponent(hourglass)
    requireRule(!!data, 'invalid-save', 'Hourglass artifact state is missing')
    const level = hourglass.level
    data!.data.sandBags = Math.max(Number(data!.data.sandBags ?? 0), level + 1)
    hourglass.level = level + 1
    hourglass.levelKnown = true
    heap.itemIds.shift()
    if (heap.itemIds.length === 0) this.map().heaps = this.map().heaps.filter(entry => entry !== heap)
    this.w.items = this.w.items.filter(entry => entry.id !== item.id)
    const definition = this.dep.definitions.get(hourglass.typeId) as ItemDefinition | undefined
    const maxLevel = definition?.kind === 'item' ? definition.artifact?.levelCap : undefined
    const messageKey = maxLevel !== undefined && hourglass.level === maxLevel ? HOURGLASS_MESSAGE_KEYS.sandMaxLevel : HOURGLASS_MESSAGE_KEYS.sandLevelUp
    this.emit('item', hero, null, {
      action: 'hourglass-sandbag', itemId: hourglass.id, bagId: item.id, typeId: item.typeId,
      level: hourglass.level, sandBags: Number(data!.data.sandBags),
      chargeCap: definition?.kind === 'item' && definition.artifact ? this.artifactChargeCap(definition.artifact, hourglass.level) : 0,
    }, hero.pos, hero.pos)
    // `TimekeepersHourglass.java:514` counts two uses of the hourglass (the
    // sand bag itself is not a catalog item); the presentation event above
    // names the bag, so the two are kept apart.
    this.emit('item', hero, null, { action: 'catalog-use', typeId: hourglass.typeId, uses: 2, itemId: hourglass.id }, hero.pos, hero.pos)
    this.artifactLog('hourglass-sandbag', messageKey, { itemId: hourglass.id, level: hourglass.level })
    return true
  }

/** `TimekeepersHourglass.doUnequip` / replacing it in the artifact slot. */
export function handleHourglassEquipmentChangeImpl(this: Engine, item: ItemState): void {
    if (item.typeId !== TIMEKEEPERS_HOURGLASS_TYPE_ID) return
    if (this.equippedHourglass()?.active) this.detachHourglassActive('unequip')
  }

/** `Dungeon.bossLevel()`: the five seal floors. */
export function artifactBossLevelImpl(this: Engine): boolean {
    return [5, 10, 15, 20, 25].includes(this.map().depth)
  }

/** `Dungeon.scalingDepth()`: 26 during AscensionChallenge, otherwise depth. */
export function artifactScalingDepthImpl(this: Engine): number {
    return readAscensionState(this.w) !== null ? 26 : this.map().depth
  }

/** `Dungeon.interfloorTeleportAllowed()` (Mining/Vault levels are not ported). */
export function artifactInterfloorAllowedImpl(this: Engine): boolean {
    return !this.map().locked && this.map().typeId !== 'level:mining' && this.map().typeId !== 'level:vault' && !this.heroCarriesAmulet()
  }

/** Shared SET/RETURN gates: boss/interfloor rejection, then adjacent enemies. */
export function beaconTravelBlockedImpl(this: Engine): boolean {
    const hero = this.w.hero
    if (this.artifactBossLevel() || !this.artifactInterfloorAllowed()) {
      this.spend(hero, 1)
      this.artifactLog('beacon-preventing', BEACON_MESSAGE_KEYS.preventing)
      return true
    }
    for (const offset of circle8(this.map().width)) {
      const ch = this.charAtCell(hero.pos + offset)
      if (ch && ch.alignment === 'enemy') {
        this.artifactLog('beacon-creatures', BEACON_MESSAGE_KEYS.creatures)
        return true
      }
    }
    return false
  }

/** `LloydsBeacon.execute`: ZAP targets a cell; SET/RETURN are free actions. */
export function beaconUseImpl(this: Engine, item: Mutable<ItemState>, action: 'zap' | 'set' | 'return' | undefined, cell?: number): void {
    const chosen = action ?? 'zap'
    if (chosen === 'zap') { this.beaconZap(item, cell); return }
    if (this.beaconTravelBlocked()) return
    if (chosen === 'set') { this.beaconSet(item); return }
    if (chosen === 'return') { this.beaconReturn(item); return }
    throw new RuleError('invalid-target', 'The beacon only offers ZAP, SET and RETURN')
  }

/** `AC_SET`: store the current depth/cell and spend one turn. */
export function beaconSetImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Beacon artifact state is missing')
    data!.data.returnDepth = this.map().depth
    data!.data.returnPos = hero.pos
    this.spend(hero, 1)
    this.emit('item', hero, null, { action: 'beacon-set', itemId: item.id, depth: this.map().depth, cell: hero.pos }, hero.pos, hero.pos)
    this.artifactLog('beacon-set', BEACON_MESSAGE_KEYS.returnSet, { depth: this.map().depth, cell: hero.pos })
    this.advance()
  }

/** `AC_RETURN`: in-floor appear + mob displacement, or an InterlevelScene RETURN. */
export function beaconReturnImpl(this: Engine, item: Mutable<ItemState>): void {
    const hero = this.w.hero
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Beacon artifact state is missing')
    const depth = Number(data!.data.returnDepth ?? -1)
    const pos = Number(data!.data.returnPos ?? 0)
    requireRule(Number.isInteger(depth) && depth >= 1 && depth <= 26, 'invalid-target', 'The beacon has no set location')
    if (depth === this.map().depth) {
      requireRule(this.validCell(pos) && this.map().passable[pos], 'invalid-target', 'The beacon location is blocked')
      const map = this.map()
      const from = hero.pos
      this.move(hero, pos)
      if (this.w.currentLevelId === map.id) {
        // `AC_RETURN` displaces a mob standing on the appear cell to the first
        // free NEIGHBOURS8 cell (the upstream loop leaves it in place otherwise).
        for (const mob of this.w.mobs) {
          if (!mob.active || mob.hp <= 0 || mob.levelId !== map.id || mob.pos !== hero.pos) continue
          for (const offset of circle8(map.width)) {
            const candidate = hero.pos + offset
            if (candidate < 0 || candidate >= map.terrain.length || !map.passable[candidate] || this.occupied().includes(candidate)) continue
            const old = mob.pos
            mob.previousPos = old
            mob.pos = candidate
            this.emit('move', mob, null, { action: 'beacon-displace' }, old, candidate)
            break
          }
        }
        this.refreshVision()
      }
      this.emit('move', hero, null, { action: 'beacon-return', depth }, from, hero.pos)
      return
    }
    this.changeFloor(depth as Depth, pos)
    this.emit('level', hero, null, { action: 'beacon-return', depth }, hero.pos, pos)
  }

/** `AC_ZAP`: consume charge, then teleport the target or the hero. */
export function beaconZapImpl(this: Engine, item: Mutable<ItemState>, cell: number | undefined): void {
    const hero = this.w.hero
    const equipped = item.location.kind === 'equipped' && item.location.slot === 'artifact' && hero.equipment.artifact === item.id
    if (!equipped) {
      this.artifactLog('beacon-need-equip', 'items.artifacts.artifact.need_to_equip', { itemId: item.id })
      return
    }
    const data = this.artifactComponent(item)
    requireRule(!!data, 'invalid-save', 'Beacon artifact state is missing')
    const gateCost = this.map().depth > 20 ? 2 : 1
    const charge = Math.trunc(Number(data!.data.charge ?? 0))
    if (charge < gateCost) {
      this.artifactLog('beacon-no-charge', BEACON_MESSAGE_KEYS.noCharge, { itemId: item.id, charge, required: gateCost })
      return
    }
    requireRule(cell !== undefined && this.validCell(cell), 'invalid-target', 'ZAP requires a target cell')
    const cost = this.artifactScalingDepth() > 20 ? 2 : 1
    this.dispelHeroForArtifact()
    // Upstream subtracts `scalingDepth()>20 ? 2 : 1` after a `depth>20` gate, so
    // an ascension cast at depth 20 can overdraw; clamp to keep the save codec
    // (charge >= 0) valid.
    data!.data.charge = Math.max(0, charge - cost)
    this.emit('item', hero, null, { action: 'beacon-zap', itemId: item.id, cell: cell!, cost, charge: data!.data.charge }, hero.pos, cell!)
    if (cell === hero.pos) {
      this.teleportChar(hero, 'beacon-teleport')
    } else {
      const projectile = ballistica(hero.pos, cell!, BallisticaFlags.MAGIC_BOLT, this.ballisticaWorld())
      const target = this.charAtCell(projectile.collisionPos)
      if (target && target.id === hero.id) this.teleportChar(hero, 'beacon-teleport')
      else if (target) this.beaconTeleportTarget(target)
    }
    this.spend(hero, 1)
    this.advance()
  }

/** `LloydsBeacon.zapper` MagicMissile callback for a non-hero target. */
export function beaconTeleportTargetImpl(this: Engine, target: Mutable<CharState>): void {
    const properties = this.charProperties(target)
    let pos = -1
    let count = 10
    do {
      pos = this.beaconRandomRespawnCell(target)
      if (count-- <= 0) break
    } while (pos === -1)
    if (pos === -1 || this.artifactBossLevel()) {
      this.artifactLog('beacon-no-tele', BEACON_MESSAGE_KEYS.noTele)
      return
    }
    if (properties.includes('IMMOVABLE')) {
      this.artifactLog('beacon-tele-fail', BEACON_MESSAGE_KEYS.teleFail)
      return
    }
    const from = target.pos
    if (target.kind === 'mob' && (target as Mutable<MobState>).ai === 'hunting') (target as Mutable<MobState>).ai = 'wandering'
    target.previousPos = from
    target.pos = pos
    this.emit('move', target, null, { action: 'beacon-teleport' }, from, pos)
  }

/** `Level.randomRespawnCell(Char)`: 30 draws, FOV/passable/LARGE/occupancy. */
export function beaconRandomRespawnCellImpl(this: Engine, actor: Mutable<CharState>): number {
    const map = this.map()
    const large = this.charProperties(actor).includes('LARGE')
    const openSpace = large ? blastWaveOpenSpace(map.width, map.height, map.solid) : null
    const occupied = new Set(this.occupied())
    for (let count = 0; count < 30; count++) {
      const cell = this.random.Int(map.terrain.length)
      if (map.heroFov[cell] || !map.passable[cell] || occupied.has(cell)) continue
      if (large && openSpace![cell] !== true) continue
      return cell
    }
    return -1
  }

/** Shared MagicMissile/Ballistica world view. */
export function ballisticaWorldImpl(this: Engine) {
    const map = this.map()
    return {
      width: map.width, height: map.height, passable: map.passable, solid: map.solid,
      avoid: this.levelAvoid(), hasChar: (cell: number) => this.charAtCell(cell) !== null,
    }
  }

/** `SkeletonKey.execute(AC_INSERT)` gates followed by the targeter branches. */
export function skeletonKeyUseImpl(this: Engine, item: Mutable<ItemState>, _action: 'insert' | undefined, cell?: number): void {
    if (this.hasBuff(this.w.hero, 'buff:magic-immune')) return
    const key = this.wornArtifactByPassive('key')
    if (!key || key.item.id !== item.id) {
      this.artifactLog('skeleton-key-need-equip', 'items.artifacts.artifact.need_to_equip', { itemId: item.id })
      return
    }
    if (key.item.cursed) {
      this.artifactLog('skeleton-key-cursed', SKELETON_MESSAGE_KEYS.cursed, { itemId: item.id })
      return
    }
    requireRule(cell !== undefined && this.validCell(cell), 'invalid-target', 'INSERT requires a target cell')
    const hero = this.w.hero
    const map = this.map()
    if (!map.visited[cell!] && !map.mapped[cell!]) {
      this.artifactLog('skeleton-key-invalid', SKELETON_MESSAGE_KEYS.invalidTarget, { cell: cell! })
      return
    }
    if (cell === hero.pos) {
      this.artifactLog('skeleton-key-invalid', SKELETON_MESSAGE_KEYS.invalidTarget, { cell: cell! })
      return
    }
    if (this.distance(hero.pos, cell!) === 1) {
      this.skeletonKeyAdjacent(key, cell!)
      return
    }
    this.skeletonKeyWall(key, cell!)
  }

/** The adjacent `targeter.onSelect` branches (doors, chests, locking). */
export function skeletonKeyAdjacentImpl(this: Engine, key: { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> }, cell: number): void {
    const hero = this.w.hero
    const map = this.map()
    const charge = (): number => Math.trunc(Number(key.data.data.charge ?? 0))
    const terrain = map.terrain[cell]
    if (terrain === Terrain.LOCKED_EXIT) {
      this.artifactLog('skeleton-key-wont-open', SKELETON_MESSAGE_KEYS.wontOpen, { cell })
      return
    }
    if (terrain === Terrain.LOCKED_DOOR) {
      if (map.locked || map.branch !== 0) {
        this.artifactLog('skeleton-key-wont-open', SKELETON_MESSAGE_KEYS.wontOpen, { cell })
        return
      }
      if (charge() < 1) {
        this.artifactLog('skeleton-key-iron-charges', SKELETON_MESSAGE_KEYS.ironCharges, { charge: charge() })
        return
      }
      this.setTerrain(cell, Terrain.DOOR)
      key.data.data.charge = charge() - 1
      this.skeletonKeyGainExp(key, 3)
      this.onArtifactUsed()
      this.spend(hero, 1)
      this.emit('terrain', hero, null, { action: 'skeleton-key-unlock-door', cell }, hero.pos, cell)
      this.advance()
      return
    }
    if (terrain === Terrain.HERO_LKD_DR) {
      this.setTerrain(cell, Terrain.DOOR)
      this.spend(hero, 1)
      this.emit('terrain', hero, null, { action: 'skeleton-key-open-hero-lock', cell }, hero.pos, cell)
      this.advance()
      return
    }
    if (terrain === Terrain.CRYSTAL_DOOR) {
      if (charge() < 5) {
        this.artifactLog('skeleton-key-crystal-charges', SKELETON_MESSAGE_KEYS.crystalCharges, { charge: charge() })
        return
      }
      this.setTerrain(cell, Terrain.EMPTY)
      key.data.data.charge = charge() - 5
      this.skeletonKeyGainExp(key, 7)
      this.onArtifactUsed()
      this.spend(hero, 1)
      this.unnoteLandmark('DISTANT_WELL', this.map().depth)
      this.emit('terrain', hero, null, { action: 'skeleton-key-open-crystal-door', cell }, hero.pos, cell)
      this.advance()
      return
    }
    if (terrain === Terrain.DOOR || terrain === Terrain.OPEN_DOOR) {
      if (charge() < 2) {
        this.artifactLog('skeleton-key-lock-charges', SKELETON_MESSAGE_KEYS.lockCharges, { charge: charge() })
        return
      }
      const occupant = this.charAtCell(cell)
      if (occupant) {
        const properties = this.charProperties(occupant)
        const large = properties.includes('LARGE')
        const openSpace = large ? blastWaveOpenSpace(map.width, map.height, map.solid) : null
        const fits = (candidate: number): boolean => candidate >= 0 && candidate < map.terrain.length
          && !map.solid[candidate] && this.charAtCell(candidate) === null
          && (!large || openSpace![candidate] === true)
        let pushCell = -1
        const opposite = cell + (cell - hero.pos)
        if (fits(opposite)) pushCell = opposite
        else for (const offset of neighbours8(map.width)) {
          const candidate = cell + offset
          if (fits(candidate) && (pushCell === -1 || trueDistance(map.width, hero.pos, pushCell) < trueDistance(map.width, hero.pos, candidate))) {
            pushCell = candidate
          }
        }
        if (pushCell === -1 || properties.includes('IMMOVABLE')) {
          this.artifactLog('skeleton-key-lock-no-space', SKELETON_MESSAGE_KEYS.lockNoSpace, { cell })
          return
        }
        const trajectory = ballistica(cell, pushCell, BallisticaFlags.PROJECTILE, this.ballisticaWorld())
        const plan = throwCharPlan({
          dist: trajectory.dist,
          occupiedAt: index => {
            const candidate = trajectory.path[index]
            return candidate !== undefined && candidate !== occupant.pos && this.charAtCell(candidate) !== null
          },
          openSpaceAt: index => {
            const candidate = trajectory.path[index]
            return candidate !== undefined && openSpace !== null && openSpace[candidate] === true
          },
        }, {
          power: 1,
          boss: properties.includes('BOSS'),
          rooted: occupant.rooted,
          immovable: properties.includes('IMMOVABLE'),
          large,
        })
        if (plan.moved) {
          const destination = trajectory.path[plan.distance]
          if (destination !== undefined) {
            this.resolveBlastPush({
              character: occupant, from: cell, destination, distance: plan.distance,
              collided: plan.collided, collideDmg: false, closeDoors: false,
            })
          }
        }
        this.artifactProc(occupant)
      }
      this.setTerrain(cell, Terrain.HERO_LKD_DR)
      key.data.data.charge = charge() - 2
      this.skeletonKeyGainExp(key, 2)
      this.onArtifactUsed()
      this.spend(hero, 1)
      this.skeletonKeyScatterHeap(cell)
      this.emit('terrain', hero, null, { action: 'skeleton-key-lock-door', cell }, hero.pos, cell)
      this.advance()
      return
    }
    const heap = map.heaps.find(entry => entry.cell === cell)
    if (heap?.type === 'locked-chest') {
      if (charge() < 2) {
        this.artifactLog('skeleton-key-gold-charges', SKELETON_MESSAGE_KEYS.goldCharges, { charge: charge() })
        return
      }
      ;(heap as Mutable<MapState['heaps'][number]>).type = 'heap'
      ;(heap as Mutable<MapState['heaps'][number]>).seen = true
      key.data.data.charge = charge() - 2
      this.skeletonKeyGainExp(key, 4)
      this.onArtifactUsed()
      this.spend(hero, 1)
      this.emit('open', hero, null, { cell, container: 'locked-chest', artifact: true }, hero.pos, cell)
      this.advance()
      return
    }
    if (heap?.type === 'crystal-chest') {
      if (charge() < 5) {
        this.artifactLog('skeleton-key-crystal-charges', SKELETON_MESSAGE_KEYS.crystalCharges, { charge: charge() })
        return
      }
      ;(heap as Mutable<MapState['heaps'][number]>).type = 'heap'
      ;(heap as Mutable<MapState['heaps'][number]>).seen = true
      key.data.data.charge = charge() - 5
      this.skeletonKeyGainExp(key, 7)
      this.onArtifactUsed()
      this.spend(hero, 1)
      this.emit('open', hero, null, { cell, container: 'crystal-chest', artifact: true }, hero.pos, cell)
      this.advance()
      return
    }
    // Upstream falls through to the temporary KeyWall branch for every other
    // adjacent target. That blob is not modelled; report it without charging.
    this.skeletonKeyWall(key, cell)
  }

/** `SkeletonKey.gainExp` (strict `exp > 4 + level`, one level per gain). */
export function skeletonKeyGainExpImpl(this: Engine, key: { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> }, xpGain: number): void {
    if (key.item.level >= key.stats.levelCap) return
    const threshold = 4 + key.item.level
    let exp = Number(key.data.data.exp ?? 0) + xpGain
    if (exp > threshold) {
      exp -= threshold
      key.item.level++
      key.item.levelKnown = true
      this.emit('item', this.w.hero, null, {
        action: 'artifact-level-up', itemId: key.item.id, typeId: key.item.typeId,
        level: key.item.level, messageKey: SKELETON_MESSAGE_KEYS.levelUp,
      }, this.w.hero.pos, this.w.hero.pos)
    }
    key.data.data.exp = exp
  }

/** `SkeletonKey.KeyWall` is not modelled; never substitute a fake wall. */
export const KEY_WALLS_COMPONENT_ID = 'engine:key-walls' as const

export interface KeyWallEntry {
  readonly cell: number
  readonly terrain: number
  left: number
}

export function readKeyWalls(map: MapState): KeyWallEntry[] {
  const component = map.components.find(entry => entry.typeId === KEY_WALLS_COMPONENT_ID)
  if (!component || !Array.isArray(component.data.walls)) return []
  return component.data.walls as KeyWallEntry[]
}

function writeKeyWalls(map: MapState, walls: readonly KeyWallEntry[]): void {
  const existing = map.components.find(entry => entry.typeId === KEY_WALLS_COMPONENT_ID)
  if (walls.length === 0) {
    const index = map.components.findIndex(entry => entry.typeId === KEY_WALLS_COMPONENT_ID)
    if (index >= 0) (map.components as ComponentState[]).splice(index, 1)
    return
  }
  if (existing) { (existing.data as Record<string, unknown>).walls = walls; return }
  ;(map.components as ComponentState[]).push({ typeId: KEY_WALLS_COMPONENT_ID, version: 1, data: { walls: walls as unknown as JsonObject } })
}

export function validateKeyWallsComponent(component: ComponentState): boolean {
  if (component.typeId !== KEY_WALLS_COMPONENT_ID || component.version !== 1) return false
  const walls = component.data.walls
  if (!Array.isArray(walls)) return false
  return walls.every(wall => wall && Number.isInteger(wall.cell) && Number.isInteger(wall.terrain) && Number.isInteger(wall.left) && wall.left >= 0)
}

/** `SkeletonKey.KeyWall`: three or five cells in front of the hero, 10 turns each. */
export function skeletonKeyWallImpl(this: Engine, key: { item: Mutable<ItemState>; data: Mutable<ComponentState>; stats: NonNullable<ItemDefinition['artifact']> }, cell: number): void {
    const hero = this.w.hero
    const map = this.map()
    const charge = Math.trunc(Number(key.data.data.charge ?? 0))
    if (charge < 2) {
      this.artifactLog('skeleton-key-wall-charges', SKELETON_MESSAGE_KEYS.wallCharges, { charge })
      return
    }
    let closest = hero.pos
    let closestIdx = -1
    const circle = circle8(map.width)
    for (let index = 0; index < circle.length; index++) {
      const candidate = hero.pos + circle[index]!
      if (trueDistance(map.width, cell, candidate) < trueDistance(map.width, cell, closest)) {
        closest = candidate
        closestIdx = index
      }
    }
    if (closestIdx === -1 || map.solid[closest]) {
      this.artifactLog('skeleton-key-invalid', SKELETON_MESSAGE_KEYS.invalidTarget, { cell })
      return
    }
    const walls = readKeyWalls(map)
    const walledCells: number[] = []
    const place = (index: number): void => {
      const position = hero.pos + circle[index]!
      if (position < 0 || position >= map.terrain.length || map.solid[position]) return
      const existing = walls.find(entry => entry.cell === position)
      if (existing) { existing.left = 10; return }
      walls.push({ cell: position, terrain: map.terrain[position]!, left: 10 })
      this.setTerrain(position, Terrain.WALL)
      walledCells.push(position)
    }
    place(closestIdx)
    place((closestIdx + 7) % 8)
    place((closestIdx + 1) % 8)
    if (closestIdx % 2 === 0) {
      const left = hero.pos + 2 * circle[(closestIdx + 7) % 8]!
      const right = hero.pos + 2 * circle[(closestIdx + 1) % 8]!
      for (const position of [left, right]) {
        if (position < 0 || position >= map.terrain.length || map.solid[position]) continue
        const existing = walls.find(entry => entry.cell === position)
        if (existing) { existing.left = 10; continue }
          walls.push({ cell: position, terrain: map.terrain[position]!, left: 10 })
          this.setTerrain(position, Terrain.WALL)
          walledCells.push(position)
        }
      }
    writeKeyWalls(map, walls)
    const occupy = new Set(this.occupied())
    for (const cell of walledCells) {
      const occupant = this.charAtCell(cell)
      if (!occupant || occupant.kind !== 'mob' || occupant.alignment !== 'enemy') continue
      const properties = this.charProperties(occupant)
      if (!occupant.rooted && !properties.includes('IMMOVABLE')) {
        const destination = cell + circle[closestIdx]!
        if (destination >= 0 && destination < map.terrain.length && map.passable[destination] && !occupy.has(destination) && !map.solid[destination]) {
          this.resolveBlastPush({
            character: occupant as Mutable<CharState>, from: cell, destination, distance: 1,
            collided: false, collideDmg: false, closeDoors: false,
          })
        } else {
          const amount = this.random.NormalIntRange(1, 2)
          this.emit('damage', null, occupant, { action: 'knockback-collision', damage: amount, distance: 1 }, cell, cell)
          // `WandOfBlastWave.Knockback` is armour-piercing for the damage icon.
          this.damage(occupant as Mutable<CharState>, amount, null, false, { noBlock: true })
          if (this.charAlive(occupant)) {
            occupant.paralysed = Math.max(occupant.paralysed, 1)
            this.emit('buff', occupant, null, { action: 'paralysis', turns: occupant.paralysed }, occupant.pos, occupant.pos)
          }
        }
      }
      this.artifactProc(occupant as Mutable<CharState>)
    }
    key.data.data.charge = charge - 2
    this.skeletonKeyGainExp(key, 2)
    this.onArtifactUsed()
    this.spend(hero, 1)
    this.refreshVision()
    this.emit('terrain', hero, null, { action: 'skeleton-key-wall', cells: walls.map(entry => entry.cell), left: 10 }, hero.pos, cell)
    this.advance()
  }

export function tickKeyWallsImpl(this: Engine): void {
    const map = this.map()
    const walls = readKeyWalls(map)
    if (walls.length === 0) return
    const expired: number[] = []
    for (const wall of walls) {
      wall.left -= 1
      if (wall.left <= 0) {
        this.setTerrain(wall.cell, wall.terrain as TerrainCode)
        expired.push(wall.cell)
      }
    }
    writeKeyWalls(map, walls.filter(wall => wall.left > 0))
    if (expired.length > 0) {
      this.refreshVision()
      this.emit('terrain', this.w.hero, null, { action: 'key-wall-expired', cells: expired }, this.w.hero.pos, this.w.hero.pos)
    }
  }

export function skeletonKeyScatterHeapImpl(this: Engine, cell: number): void {
    const map = this.map()
    const heap = map.heaps.find(entry => entry.cell === cell) as Mutable<MapState['heaps'][number]> | undefined
    if (!heap || heap.itemIds.length === 0) return
    const candidates = neighbours8(map.width)
      .map(offset => cell + offset)
      .filter(candidate => candidate >= 0 && candidate < map.terrain.length && map.passable[candidate])
    if (candidates.length === 0) return
    while (heap.itemIds.length > 0) {
      const id = heap.itemIds[0]!
      heap.itemIds.shift()
      const target = candidates[this.random.Int(candidates.length)]!
      let destination = map.heaps.find(entry => entry.cell === target) as Mutable<MapState['heaps'][number]> | undefined
      if (!destination) {
        destination = { cell: target, type: 'heap', seen: true, itemIds: [], components: [] }
        ;(map.heaps as Mutable<MapState['heaps'][number]>[]).push(destination)
      }
      destination.itemIds = [id, ...destination.itemIds]
      const item = this.w.items.find(entry => entry.id === id)
      if (item) (item as Mutable<ItemState>).location = { kind: 'heap', levelId: map.id, cell: target }
    }
    ;(map as Mutable<MapState>).heaps = map.heaps.filter(entry => entry !== heap)
    this.emit('item', this.w.hero, null, { action: 'skeleton-key-scatter-heap', cell }, cell, cell)
  }
