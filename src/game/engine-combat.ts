/**
 * `Char.attack` / `Char.damage` pipeline extracted from engine.ts.
 *
 * The body is a mechanical move: `ctx` is the owning Engine instance passed as an
 * untyped facade. Combat rules still live here only; new rules should be added
 * to typed helper modules instead of this file.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
// @ts-nocheck
import type { AttackOptions, AttackOutcome, CharState, HeroState, Mutable } from './contracts'
import { runWeaponEnchantProc, type WeaponEnchantProcOutcome } from './weapon-proc'
import type { WeaponDamageTrackers } from './weapon-trackers'
import { EARTH_GUARDIAN_MOB_ID, WARD_MOB_ID } from './engine-constants'
import { ROSE_GHOST_TYPE_ID } from './artifact-spellbook-rose'
import { PRISMATIC_IMAGE_TYPE_ID } from './prismatic-image'
import { isStatueMob, statueArmorEvasion } from './armored-statue'
import {
  PARALYSIS_RESIST_ACTOR_TYPE_ID, PARALYSIS_RESIST_COMPONENT_ID, createParalysisResistActor,
  paralysisResistAfterDamage, paralysisResistComponent, readParalysisResistComponent,
} from './paralysis-resist'
import { vaultBossBracketAfterImpl, vaultBossIncomingDamageImpl } from './engine-vault'
import { phantomPiranhaAfterDamageImpl } from './phantom-piranha'
import { crystalGuardianDefenseProc, crystalGuardianRecoveryTick } from './crystal-guardian'
import { TALENT_DEFINITIONS, upgradedTalents, canUpgradeTalent, pointsInTalent, talentImplemented, blessAllyCombatFactor, ironStomachDamage, foodEatingTime, FOOD_TIME_TO_EAT, effectiveStrength, rejuvenatingCooldown, searchRadius, searchIsCircular, silentStepsPreventsWake, roguesForesightChance, divineSenseRange, farsightViewRadius, durableProjectileUses, durableTipsUses, cachedRationsCap, sharedUpgradeLevel, endureDamageMultiplier, pointBlankFactor, type TalentId } from './talents'
import { hitReasonFor, missReasonFor, type HitReasonCandidate, type MissReasonCandidate } from './hit-reason'
import { reasonSourceCandidates } from './combat-reason-sources'
import { equippedRingBuffedBonus } from './ring-bonus'
import { berserkerRageDamageMultiplier, berserkerRageMax, enragedCatalystMultiplier } from './subclass'
import { monkEnergyCapOf } from './monk-energy'
import { brawlersStanceFightsUnarmed, brawlersStanceGetsWeaponEnchantment } from './brawlers-stance'
import { monkUnarmedAbilityActive } from './monk-unarmed-ability'
import { preparationBountyHunterLootBonus } from './rogue-subclass'
import { assassinPreparationMultiplier, assassinSurpriseDamage, battlemageWandCharge, berserkerMeleeDamage, berserkerRageDecay, championAccuracy, monksBreakthrough, twinUpgradeLevel, weaponChargeCap, monkAttackCost, paladinDamageReduction, priestKillHeal, sniperRangedDamage, wardenEvasion, warlockKillHeal } from './subclass'
import { swarmSplit, readSwarmGeneration, slimeCompressedDamage, mobDefenseSkill, mobSurprisedBy, albinoAttackProc } from './mob-specials'
import { Terrain, discoverTerrain, terrainFlags, TerrainFlag } from './terrain'
import { ballistica, BallisticaFlags, ballisticaSubPath, circle8, computeFov, distanceMap, FOV_ROUNDING, isAdjacent, neighbours4, neighbours8, neighbours9, UNREACHABLE, type BallisticaResult } from './grid'
import { championMobKindFor, findGnollGuardSapper, gnollGuardIncomingDamage } from './content-mobs'
import { beginBruteRage, bruteRageDamageRange, isBruteType } from './brute-rage'
import {
  buyback, impShopkeeperGreetingCheck, isImpShopkeeperType, isShopkeeperType, restockImpShop,
  sell, shopkeeperFlee, shopkeeperHarm, shopkeeperState, shopkeeperTalkText, steal as stealFromShop,
  type ShopContext,
} from './engine-shop'
import { itemBuffedLevel } from './degrade'
import { experienceForLevel, gooAttackDecision, gooProfile, rollMelee, type AttackOptions, type CombatProfile } from './combat'
import { canonical, clone, CONTENT_VERSION, ENGINE_VERSION, isRecord, isSeed, requireRule, RuleError, validateSave, type ValidationRegistry } from './validation'
import { isElementalDamageSource, ringElementsMultiplier } from './ring-elements'
import { affectionDuration, affectionProcChance, ANTI_ENTROPY_BURN_TURNS, ANTI_ENTROPY_PROC_CHANCE, CORROSION_OOZE_TURNS, CORROSION_PROC_CHANCE, DISPLACEMENT_PROC_CHANCE, METABOLISM_PROC_CHANCE, metabolismHealing, MULTIPLICITY_PROC_CHANCE, OVERGROWTH_PROC_CHANCE, potentialProcChance, STENCH_GAS_VOLUME, STENCH_PROC_CHANCE, stoneGlyphDamage } from './glyph-effects'
import { charGlyphLevelImpl, glyphProcChanceMultiplierImpl } from './engine-plants'
import { antiMagicDrRoll, isAntiMagicResistedSource } from './antimagic'
import { applyViscosityDeferral } from './viscosity'
import { armorDrRange, armorTier, isBlandfruitPotionType, weaponDamage, weaponEffectiveLevel, weaponStrengthRequirement, type ItemDefinition, type MobDefinition } from './content'
import {
  TRINKET_IDS, TRINKET_CATALYST_OPTION_COUNT, TRINKET_CATALYST_RECIPE_COST, TRINKET_UPGRADE_RECIPE_ID,
  carriedTrinkets, fillTrinketCatalystOptions, eyeOfNewtViewDistance, eyeOfNewtMindVisionRange,
  ferretTuftEvasionMultiplier, resolveTrinketCatalystSelection, thirteenLeafCloverHeroDamageIntRange,
  trinketCarriedLevel, trinketUpgradeEnergyCostFor,
  vialOfBloodHealingTick, vialOfBloodPotionHealing, vialOfBloodWaterskinDropsNeeded,
  vialOfBloodMaxHealPerTurn, vialOfBloodTotalHealMultiplier, saltCubeHungerGainMultiplier,
  petrifiedSeedGrassLootMultiplier, petrifiedSeedStoneInsteadOfSeedChance,
  CENSER_TRACKER_INITIAL_LEFT, chaoticCenserAverageTurnsUntilGas, chaoticCenserProduceGas,
  type CenserGas,
  wondrousResinPositiveCurseChance,
  type CatalystOption, type TrinketId,
} from './trinkets'
import {
  CLERIC_BUFFS, HOLY_TOME_CHARGE_CAP, applyHolyWardBlock, auraOfProtectionCovers, genericProcChanceMultiplier, guidingLightCast, holyWardCast, holyWeaponCast,
  holyWeaponProcAmount, illuminatedDefenseSkill, smiteBonusDamage, illuminatedPhysicalHit, shieldOfLightCast, shieldOfLightDamageReduction,
  type ClericBuffState, type ClericEffect, type ClericHero, type ClericSpellCastInput, type ClericTarget,
} from './cleric-spells'
import {
  COMBO_ACT_PRIORITY, PARRY_TRACKER_PRIORITY, PARRY_TRACKER_DURATION, RIPOSTE_TRACKER_PRIORITY,
  applyLethalDefense, beginComboMove, comboAct, comboAddTime, comboAfterAttack, comboAttackParameters,
  comboFromSave, comboLogMessage, comboOnHit, comboRiposte, comboTargetVerdict, comboToSave, createComboState,
  clobberKnockback, crushAoeHits, lethalDefenseAoeTrigger, lethalDefensePrimaryTrigger, parryAfterDefenseVerb,
  parryOnIncomingAttack, parryTrackerExpired, readComboTalents, shouldBuildCombo, throwCharPlan,
  type CombatAlignment, type ComboHitResult, type ComboMoveId, type ComboState, type ComboTalents, type CrushAoeTarget,
} from './gladiator'
import {
  ASCENSION_BUFF_CONTENT_IDS, ASCENSION_BUFF_TYPE_IDS,
  ascensionKillExperienceFor, ascensionMobSpeedModifierFromWorld, ascensionMobStatModifierFromWorld, defaultAscensionSpawningWeight, isAscensionComponent,
  onAscensionLevelSwitch, processAscensionKill, readAscensionState, sayAscensionSwitch,
  scaleAscensionMobOnFirstAdd, startAscension, tickAscension,
  type AscensionContext, type AscensionSpawnOutcome,
} from './engine-ascension'
import { mobResistsDamageSource, resistedDamage } from './mob-resistances'
import { dustWraithAttackCountImpl } from './corpse-dust'
import { eatFood, hungerIsStarving, readSurvivalState, survivalComponents, tickHunger, tickRegeneration, tickLockedFloor, tickWarriorShield, applyIncomingDamage, isSurvivalComponent, lockedFloorAllowsRegeneration, lockedFloorAddTime, SURVIVAL_CODEC_IDS, createSurvivalState, type SurvivalState, type SurvivalTickResult, type WarriorArmorContext } from './survival'
import { CURSE_ENCHANTMENTS, enchantRawProcChance, friendlyStrike, polarizedStrike, trinityEnchantment } from './enchant-chances'
import { isEnemyMagicDeathSource } from './badge-triggers'
import { progressItemIdentification } from './item-identification'
import { CHALLENGE_ARENA_ACTOR_TYPE_ID, CHARM_DURATION } from './exotic-scrolls'
import { CROSSBOW_ID } from './darts'
import { ActorState, CharState, HeroState, ItemState, MobState, Mutable, SHAKE_ENTANGLE, SHAKE_GOO, SHAKE_LIGHTNING } from './contracts'
import { absorbEarthrootArmor, activatePlant, plantForSeed, type PlantChar } from './plants'
import { addHazard } from './engine-fire'
import { applyKineticAfterDamage, bloomingProc, corruptDefender, corruptionImmune, crystalProc, kineticStoredBonus, vampiricProc } from './enchant-procs'
import { applyLuckProc } from './wealth-loot'
import {
  CHALLENGE_BITS, CHAMPION_MOBS_TO_CHAMPION_INITIAL, CHAMPION_TYPES, CHAMPION_TYPE_DEFINITIONS,
  championDamageTaken, championEvasionAccuracyFactor, championExtraReach, championGrantsLargeProperty,
  championMeleeMultiplier, challengeMaskFromSystems, challengeStateComponent, clampChallengeMask,
  DEWDROP_UPSTREAM_CLASS, growingChampionMultiplier, hornSatietyPerCharge, isChallengeStateComponent, isChallenged,
  levelDropAllowed, levelViewDistance, rollForChampion, yogViewDistance,
  dwarfKingCooldownRange, dwarfKingSummonDelay, dwarfKingSummonKind, dwarfKingPhase1HpFloor,
  dwarfKingPhase2Plan, dwarfKingKingDamagerDamage, dwarfKingLockTimeForDamage, dwarfKingPhase3SummonDelay,
  yogDeathGazeRange, yogRegularSummonSequence, yogLockTimeForDamage, yogFistLockTimeForDamage,
} from './challenges'

  export function attackImpl(ctx: any, attacker: Mutable<CharState>, defender: Mutable<CharState>, optionsOrMultiplier: AttackOptions | number = {}, legacyAccuracyMultiplier = 1, comboMove?: ComboMoveId): AttackOutcome {
    // `RotLasher.attack`: every attack against the hero costs 100 wandmaker points.
    if (attacker.typeId === 'mob:rot-lasher' && defender.kind === 'hero') ctx.addQuestScore(1, -100)
    // `CrystalGuardian.attack`: hitting the hero away from a damaged CrystalSpire
    // (within 8 tiles) costs 100 mining quest points before the attack resolves.
    if (attacker.typeId === 'mob:crystal-guardian' && defender.kind === 'hero') {
      const spireNear = ctx.w.mobs.some(m => m.typeId === 'mob:crystal-spire' && m.levelId === attacker.levelId && m.hp > 0 && m.hp !== m.ht && ctx.distance(attacker.pos, m.pos) <= 8)
      if (!spireNear) ctx.addQuestScore(2, -100)
    }
    if (defender.typeId === 'mob:great-crab' && attacker.kind === 'hero') {
      const crab = defender as Mutable<MobState>
      if (crab.enemySeen && crab.ai !== 'sleeping' && crab.paralysed === 0 && crab.enemyId === attacker.id && attacker.invisible === 0) {
        ctx.addQuestScore(0, -50)
        ctx.emit('attack', attacker, defender, { hit: false, damage: 0, parry: true, greatCrabBlock: true }, attacker.pos, defender.pos)
        return { hit: false, enemyAlive: true, wasAlly: false, enemyAlignment: defender.alignment, heroAlignment: attacker.alignment, canAttack: true, paralysed: false }
      }
    }
    if (defender.typeId === 'mob:crystal-spire' || defender.typeId === 'mob:vault-laser' || (defender.typeId === 'mob:gnoll-geomancer' && ctx.gnollGeomancerInvulnerable(defender as Mutable<MobState>))) {
      ctx.emit('attack', attacker, defender, { hit: false, damage: 0, invulnerable: true }, attacker.pos, defender.pos)
      return { hit: false, enemyAlive: true, wasAlly: defender.alignment === attacker.alignment, enemyAlignment: defender.alignment, heroAlignment: attacker.alignment, canAttack: ctx.heroCanAttack(defender), paralysed: ctx.w.hero.paralysed !== 0 }
    }
    let options: AttackOptions = typeof optionsOrMultiplier === 'number'
      ? { damageMultiplier: optionsOrMultiplier, accuracyMultiplier: legacyAccuracyMultiplier }
      : optionsOrMultiplier
    // `Hero.onAttackComplete`/`Hero.shoot` capture `wasEnemy` before the attack;
    // a Mimic is still NEUTRAL at that point and only becomes an enemy on damage.
    // `Char.attack` PowerBuff branch: a powered ally deals 25% more melee
    // damage; against the enemy stored in its `BeamingRayBoost.object` the
    // factor is `1.3 + 0.05 * points(BEAMING_RAY)` instead.
    if (ctx.hasBuff(attacker, 'buff:power-buff')) {
      const boost = ctx.w.actors.find((actor: ActorState) => actor.active
        && actor.typeId === 'buff:beaming-ray-boost'
        && actor.components[0]?.data.targetId === attacker.id)
      const boosted = Number(boost?.components[0]?.data.object ?? 0) === defender.id
      const factor = boosted
        ? Math.fround(1.3 + Math.fround(0.05 * pointsInTalent(ctx.w.hero.talents, 'beaming-ray')))
        : 1.25
      options = { ...options, damageMultiplier: Math.fround(Math.fround(options.damageMultiplier ?? 1) * factor) }
    }
    // `Char.attack` friendly Aura branch: a melee attack against the hero or a
    // covered ally is scaled before defenseProc/DR. `Char.damage` only applies
    // Aura to non-Char sources, so this is the only reduction for melee.
    const auraReduction = ctx.w.hero.auraReduction ?? 0
    if (auraReduction > 0
      && (ctx.w.hero.auraUntil ?? 0) > ctx.w.scheduler.now
      && (defender.kind === 'hero' || (defender.kind === 'mob' && defender.alignment === ctx.w.hero.alignment))
      && auraOfProtectionCovers(ctx.distance(defender.pos, ctx.w.hero.pos), ctx.hasBuff(defender, 'buff:life-link-spell'))) {
      const factor = Math.fround(1 - auraReduction)
      options = { ...options, damageMultiplier: Math.fround(Math.fround(options.damageMultiplier ?? 1) * factor) }
    }
    const targetAlignment = defender.alignment
    const targetIsMimic = ctx.isMimicTarget(defender)
    const wasAlly = defender.alignment === attacker.alignment
    const parryTracker = defender.kind === 'hero' ? ctx.parryTrackerActor() : undefined
    let parryRiposte = false
    if (parryTracker) {
      const decision = parryOnIncomingAttack({
        canAttack: ctx.heroCanAttack(attacker as Mutable<CharState>),
        charmedByEnemy: ctx.isCharmedBy(defender.id, attacker.id),
      })
      parryRiposte = decision.riposte
      if (decision.riposte) ctx.attachRiposteTracker(attacker.id)
      // `Hero.defenseSkill` returns INFINITE_EVASION; Char.hit short-circuits
      // before either accuracy/evasion draw.
      options = { ...options, infiniteEvasion: true }
    }
    const focus = defender.kind === 'mob' && (defender.typeId === 'mob:monk' || defender.typeId === 'mob:senior' || defender.typeId === 'mob:dk-monk') && (defender as Mutable<MobState>).focused
    const profile = (a: CharState) => a.typeId === 'mob:goo' ? gooProfile(a as MobState) : ctx.dep.combatProfile(a, ctx.w)
    const attackProfile = profile(attacker), defenseProfile = profile(defender)
    // `MonkEnergy.MonkAbility.UnarmedAbilityTracker` suppresses the regular
    // weapon accuracy talents for the whole ability strike.
    const monkUnarmedAbility = attacker.kind === 'hero' && monkUnarmedAbilityActive(ctx.w)
    // `GnollGuard.damageRoll` uses the actual enemy, including Amok targets.
    if (attacker.typeId === 'mob:gnoll-guard' && !isAdjacent(ctx.map().width, attacker.pos, defender.pos)) {
      attackProfile.damageMin = 16
      attackProfile.damageMax = 22
    }
    // `WandOfLivingEarth.EarthGuardian`: attackSkill = 2*defenseSkill + 5,
    // damageRoll = NormalIntRange(2, 4 + scalingDepth/2), drRoll adds
    // NormalIntRange(wandLevel, 3 + 3*wandLevel). The content definition only
    // carries placeholder stats; the real values are per-summon state.
    if (attacker.kind === 'mob' && attacker.typeId === EARTH_GUARDIAN_MOB_ID) {
      const guardianState = ctx.earthGuardianState(attacker as unknown as MobState)
      attackProfile.accuracy = 2 * guardianState.defenseSkill + 5
      attackProfile.damageMin = 2
      attackProfile.damageMax = 4 + Math.trunc(ctx.map().depth / 2)
      attackProfile.armorRolls = []
    }
    if (attacker.kind === 'mob' && isStatueMob(attacker.typeId) && (attacker as MobState).statueWeapon) {
      const spec = (attacker as MobState).statueWeapon!
      const definition = ctx.dep.definitions.get(spec.typeId) as ItemDefinition | undefined
      const damage = definition?.weapon?.damage
      if (damage) {
        attackProfile.damageMin = damage.minBase + spec.level * damage.minPerLevel
        attackProfile.damageMax = damage.maxBase + spec.level * damage.maxPerLevel
      }
      attackProfile.accuracy = (9 + ctx.map().depth) * (definition?.weapon?.accuracyFactor ?? 1)
    }
    if (attacker.kind === 'mob' && attacker.typeId === 'mob:bee') {
      const level = (attacker as MobState).beeLevel ?? 1
      attackProfile.accuracy = 9 + level
      attackProfile.damageMin = Math.trunc(attacker.ht / 10)
      attackProfile.damageMax = Math.trunc(attacker.ht / 4)
    }
    if (attacker.kind === 'mob' && attacker.typeId === 'mob:vault-boss-elemental' && (attacker as MobState).vaultBossForm === 'frost') {
      attackProfile.damageMin = 15
      attackProfile.damageMax = 20
    }
    if (attacker.kind === 'mob' && isBruteType(attacker.typeId)) {
      const brute = attacker as MobState
      if (brute.hp <= 0 && brute.hasRaged && brute.shielding > 0) {
        const range = bruteRageDamageRange(true)
        attackProfile.damageMin = range.min
        attackProfile.damageMax = range.max
      }
    }
    if (defender.kind === 'mob' && defender.typeId === EARTH_GUARDIAN_MOB_ID) {
      const guardianState = ctx.earthGuardianState(defender as unknown as MobState)
      const wandLevel = Math.max(0, guardianState.wandLevel)
      defenseProfile.evasion = guardianState.defenseSkill
      defenseProfile.armorRolls = [{ min: wandLevel, max: 3 + 3 * wandLevel }]
    }
    if (defender.kind === 'mob' && defender.typeId === WARD_MOB_ID) {
      const wardState = ctx.wardState(defender as unknown as MobState)
      defenseProfile.evasion = wardState.tier > 3 ? 4 + ctx.map().depth : 0
      defenseProfile.armorRolls = wardState.tier > 3 ? [{ min: 0, max: 3 + Math.trunc(ctx.map().depth / 2) }] : []
    }
    // `GhostHero.attackSkill/attackDelay/damageRoll`: rose-level strength plus the
    // weapon the rose holds. The generic mob profile above stays the fallback.
    if (attacker.kind === 'mob' && attacker.typeId === ROSE_GHOST_TYPE_ID) {
      const ghostCombat = ctx.roseGhostCombat()
      attackProfile.accuracy = ghostCombat.accuracy
      attackProfile.damageMin = ghostCombat.damageMin
      attackProfile.damageMax = ghostCombat.damageMax
      attackProfile.excessStrength = ghostCombat.excessStrength
    }
    if (defender.kind === 'hero') defenseProfile.evasion = wardenEvasion(defender as unknown as HeroState, defenseProfile.evasion)
    if (defender.kind === 'hero' && ((defender as unknown as HeroState).monkFocusUntil ?? 0) > ctx.w.scheduler.now) {
      defenseProfile.evasion = 1000
      ;(defender as unknown as Mutable<HeroState>).monkFocusUntil = undefined
    }
    if (defender.kind === 'mob' && defender.typeId === 'mob:hawk-ally' && attacker.kind === 'mob') {
      const swift = pointsInTalent(ctx.w.hero.talents, 'swift-spirit')
      if (swift > 0 && ((defender as unknown as MobState).hawkDodgesUsed ?? 0) < 2 * swift) {
        defenseProfile.evasion = 1000
        ;(defender as unknown as Mutable<MobState>).hawkDodgesUsed = ((defender as unknown as MobState).hawkDodgesUsed ?? 0) + 1
      }
    }
    // `GhostHero.defenseSkill`: super.defenseSkill (= hero.lvl+4) then, only when
    // the surprise/paralysis check did not zero it, Armor.evasionFactor.
    const roseGhostDefense = defender.kind === 'mob' && defender.typeId === ROSE_GHOST_TYPE_ID ? ctx.roseGhostCombat() : null
    if (roseGhostDefense) {
      defenseProfile.evasion = roseGhostDefense.evasion
      defenseProfile.armorRolls = [...roseGhostDefense.armorRolls]
    }
    if (defender.kind === 'mob') defenseProfile.evasion = mobDefenseSkill(defenseProfile.evasion, { ...(defender as unknown as MobState), levelLength: ctx.map().terrain.length, sleeping: (defender as unknown as MobState).ai === 'sleeping' }, { isHero: attacker.kind === 'hero', pos: attacker.pos, invisible: attacker.invisible, canSurpriseAttack: attackProfile.canSurpriseAttack ?? true })
    if (defender.kind === 'mob' && isStatueMob(defender.typeId)) {
      // `Statue.defenseSkill` is depth+4; `ArmoredStatue.defenseSkill` runs that
      // through `Armor.evasionFactor`, whose NONE augment adds nothing.
      const statueArmor = (defender as MobState).statueArmor
      defenseProfile.evasion = statueArmor ? statueArmorEvasion(4 + ctx.map().depth, statueArmor.glyph) : 4 + ctx.map().depth
    }
    if (defender.kind === 'mob' && defender.typeId === 'mob:bee') {
      defenseProfile.evasion = 9 + ((defender as MobState).beeLevel ?? 1)
    }
    if (defender.kind === 'mob' && defender.typeId === 'mob:vault-boss-elemental') {
      const form = (defender as MobState).vaultBossForm
      const weaponId = ctx.w.hero.equipment.weapon
      const weaponItem = weaponId ? ctx.w.items.find(entry => entry.id === weaponId) : undefined
      const weaponDefinition = weaponItem ? ctx.dep.definitions.get(weaponItem.typeId) as ItemDefinition | undefined : undefined
      const missile = weaponDefinition?.weapon?.weaponClass === 'missile'
      if (form === 'fire' && attacker.kind === 'hero' && missile && ctx.distance(attacker.pos, defender.pos) > 1) defenseProfile.evasion = 0
      else if (form === 'frost' && attacker.kind === 'hero' && !missile) defenseProfile.evasion = Math.trunc(defenseProfile.evasion / 2)
    }
    if (roseGhostDefense && defenseProfile.evasion !== 0 && roseGhostDefense.evasionAugment !== 0) {
      defenseProfile.evasion = Math.round(Math.fround(defenseProfile.evasion + roseGhostDefense.evasionAugment))
    }
    // `Mob.defenseSkill` illuminated branch: while the dungeon hero is a Cleric an
    // illuminated defender's defenseSkill is 0 (the cleric must use a Weapon whose
    // STR requirement is met). `rollMelee` still draws both hit rolls.
    if (defender.kind === 'mob' && ctx.hasBuff(defender, CLERIC_BUFFS.Illuminated)) {
      const weaponId = ctx.w.hero.equipment.weapon
      const weaponItem = weaponId ? ctx.w.items.find(entry => entry.id === weaponId) : undefined
      const weaponDefinition = weaponItem ? ctx.dep.definitions.get(weaponItem.typeId) as ItemDefinition | undefined : undefined
      const illuminatedEvasion = illuminatedDefenseSkill({
        defenderIlluminated: true,
        heroClass: ctx.w.hero.heroClass,
        attackerIsHero: attacker.kind === 'hero',
        attackingWeaponIsWeapon: !!weaponDefinition?.weapon,
        weaponStrengthRequirement: weaponItem ? weaponStrengthRequirement(weaponItem) : 0,
        attackerStrength: effectiveStrength(ctx.w.hero),
      })
      if (illuminatedEvasion !== null) defenseProfile.evasion = illuminatedEvasion
    }
    if (ctx.hasBuff(attacker, 'buff:hex')) attackProfile.accuracy = Math.round(attackProfile.accuracy * 0.8)
    if (ctx.hasBuff(defender, 'buff:hex')) defenseProfile.evasion = Math.round(defenseProfile.evasion * 0.8)
    // Char.hit L646-L678: `acuRoll *= 0.5f` / `defRoll *= 0.5f` under Daze.
    // Halving the stat is distributionally identical to halving the single
    // Random.Float(stat) draw (same number of draws), matching the existing
    // Hex reduction above.
    if (ctx.hasBuff(attacker, 'buff:daze')) attackProfile.accuracy = Math.round(attackProfile.accuracy * 0.5)
    if (ctx.hasBuff(defender, 'buff:daze')) defenseProfile.evasion = Math.round(defenseProfile.evasion * 0.5)
    if (attacker.invisible > 0 && (attackProfile.canSurpriseAttack ?? true)) attackProfile.infiniteAccuracy = true
    const weapon = attacker.kind === 'hero' ? ctx.weaponStats() : undefined
    const surprised = !(defender.typeId === 'mob:crystal-guardian' && (defender as unknown as MobState).crystalGuardianRecovering) && !!weapon && !weapon.noSurprise && defender.kind === 'mob' && attacker.kind === 'hero'
      ? mobSurprisedBy({ ...(defender as unknown as MobState), levelLength: ctx.map().terrain.length }, { isHero: true, pos: attacker.pos, invisible: attacker.invisible, canSurpriseAttack: attackProfile.canSurpriseAttack ?? true })
      : false
    // Dagger/Dirk/Assassin's Blade roll from a higher floor on a surprise attack.
    if (surprised && weapon?.surpriseFloor !== undefined) {
      const diff = attackProfile.damageMax - attackProfile.damageMin
      attackProfile.damageMin += Math.round(diff * weapon.surpriseFloor)
    }
    if (focus) defenseProfile.evasion = 1000
    // `FloatingText.getHitReasonIcon` bookkeeping for the talent/stance
    // multipliers applied below; `combat-reason-sources.ts` turns these into
    // candidates. Infinity mirrors upstream's tracker shortcut.
    let swordDance = false
    let preciseAssaultMultiplier = 0
    let preciseAssaultInfinite = false
    let liquidAccuracyMultiplier = 0
    let liquidAccuracyInfinite = false
    if (attacker.kind === 'hero') {
      attackProfile.accuracy = championAccuracy(attacker as unknown as HeroState, attackProfile.accuracy)
      // `Crossbow.accuracyFactor`: the charged crossbow's next regular attack is
      // guaranteed to hit (Float.POSITIVE_INFINITY upstream).
      const chargedWeaponId = (attacker as unknown as HeroState).equipment.weapon
      const chargedWeapon = chargedWeaponId ? ctx.w.items.find(entry => entry.id === chargedWeaponId) : undefined
      if ((attacker as unknown as HeroState).crossbowCharged === true && chargedWeapon?.typeId === CROSSBOW_ID) attackProfile.infiniteAccuracy = true
      if (((attacker as unknown as HeroState).swordDanceUntil ?? 0) > ctx.w.scheduler.now) {
        swordDance = true
        attackProfile.accuracy = Math.round(attackProfile.accuracy * 1.5)
      }
      if (((attacker as unknown as HeroState).flailSpinUntil ?? 0) > ctx.w.scheduler.now) attackProfile.accuracy = 1000
      const precise = pointsInTalent((attacker as unknown as HeroState).talents, 'precise-assault')
      if (precise > 0 && !monkUnarmedAbility && ((attacker as unknown as HeroState).preciseAssaultUses ?? 0) > 0) {
        if (precise >= 3) {
          attackProfile.infiniteAccuracy = true
          preciseAssaultInfinite = true
        } else {
          preciseAssaultMultiplier = precise >= 2 ? 5 : 2
          attackProfile.accuracy = attackProfile.accuracy * preciseAssaultMultiplier
        }
        ;(attacker as unknown as Mutable<HeroState>).preciseAssaultUses = 0
      }
      const agility = pointsInTalent((attacker as unknown as HeroState).talents, 'liquid-agility')
      if (agility > 0 && !monkUnarmedAbility && ((attacker as unknown as HeroState).liquidAccuracyUses ?? 0) > 0) {
        if (agility >= 2) {
          attackProfile.infiniteAccuracy = true
          liquidAccuracyInfinite = true
        } else {
          liquidAccuracyMultiplier = 3
          attackProfile.accuracy = attackProfile.accuracy * liquidAccuracyMultiplier
        }
        ;(attacker as unknown as Mutable<HeroState>).liquidAccuracyUses = ((attacker as unknown as HeroState).liquidAccuracyUses ?? 0) - 1
      }
      const weaponId = ctx.w.hero.equipment.weapon
      const weapon = weaponId ? ctx.w.items.find(entry => entry.id === weaponId) : undefined
      if (weapon?.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment === 'precise') attackProfile.accuracy = Math.round(attackProfile.accuracy * 1.2)
    }
    // `Hero.defenseSkill` (`Hero.java:583-588`): `LiquidAgilEVATracker` triples
    // evasion (1 point) or returns INFINITE_EVASION (2 points) before the
    // armor/paralysis steps. The profile already applies the x3, but the
    // infinite branch must skip both hit draws like upstream `Char.hit`.
    let liquidEvasionMultiplier = 0
    let liquidEvasionInfinite = false
    if (defender.kind === 'hero') {
      const heroDefender = defender as unknown as HeroState
      const agility = pointsInTalent(heroDefender.talents, 'liquid-agility')
      if (agility > 0 && (heroDefender.liquidAgilityUntil ?? 0) >= ctx.w.scheduler.now) {
        if (agility >= 2) {
          defenseProfile.infiniteEvasion = true
          liquidEvasionInfinite = true
        } else {
          liquidEvasionMultiplier = 3
        }
      }
    }
    // Char.hit: `defRoll *= FerretTuft.evasionMultiplier()` runs after every
    // other defRoll multiplier. Scaling the stat is distributionally identical
    // (one Random.Float(defStat) draw either way).
    const ferretLevel = ctx.trinketLevel(TRINKET_IDS.ferretTuft)
    if (ferretLevel >= 0) {
      defenseProfile.evasion = Math.fround(defenseProfile.evasion * ferretTuftEvasionMultiplier(ferretLevel))
    }
    // `Char.hit` champion loop: `acuRoll *= evasionAndAccuracyFactor` for the
    // attacker and `defRoll *= ...` for the defender. Scaling the stat is the
    // same single `Random.Float(stat)` draw with the same float product.
    if (attacker.kind === 'mob' && (attacker as unknown as MobState).championType) {
      attackProfile.accuracy = Math.fround(attackProfile.accuracy * championEvasionAccuracyFactor((attacker as unknown as MobState).championType!, (attacker as unknown as MobState).championMultiplier))
    }
    if (defender.kind === 'mob' && (defender as unknown as MobState).championType) {
      defenseProfile.evasion = Math.fround(defenseProfile.evasion * championEvasionAccuracyFactor((defender as unknown as MobState).championType!, (defender as unknown as MobState).championMultiplier))
    }
    const championMelee = attacker.kind === 'mob' && (attacker as unknown as MobState).championType
      ? championMeleeMultiplier((attacker as unknown as MobState).championType!, (attacker as unknown as MobState).championMultiplier)
      : 1
    const guardianRecovering = defender.typeId === 'mob:crystal-guardian' && (defender as unknown as MobState).crystalGuardianRecovering === true
    if (guardianRecovering) defenseProfile.evasion = 0
    // Char.attack checks invulnerability before hit/DR/proc. Visible audio pitch RNG remains unported.
    if (guardianRecovering && attacker.kind === 'mob' && attacker.typeId !== 'mob:crystal-spire') {
      ctx.emit('attack', attacker, defender, { hit: false, damage: 0, invulnerable: true }, attacker.pos, defender.pos)
      return { hit: false, enemyAlive: true, wasAlly, enemyAlignment: defender.alignment, heroAlignment: attacker.alignment, canAttack: ctx.heroCanAttack(defender), paralysed: ctx.w.hero.paralysed !== 0 }
    }
    // `Flail.accuracyFactor`/`damageRoll`: the spin tracker makes the next
    // attack unavoidable and adds `spins * (8 + 2*buffedLvl)` damage, then
    // detaches whether the attack hits or misses.
    let flailSpins = 0
    if (attacker.kind === 'hero') {
      const weaponId = attacker.equipment.weapon
      const weapon = weaponId ? ctx.w.items.find((item: ItemState) => item.id === weaponId) : undefined
      const spins = attacker.flailSpins ?? 0
      if (weapon?.typeId === 'item:flail' && spins > 0 && (attacker.flailSpinUntil ?? 0) >= ctx.w.scheduler.now) {
        flailSpins = spins
        const bonus = spins * (8 + 2 * Math.max(0, itemBuffedLevel(ctx.w, weapon, weaponEffectiveLevel(weapon))))
        attackProfile.damageMin += bonus
        attackProfile.damageMax += bonus
        attackProfile.infiniteAccuracy = true
      }
    }
    // Char.hit L645-L678: Bless multiplies BOTH the accuracy and evasion rolls
    // by 1.25. The hero's `blessUntil` deadline predates the buff actor, so
    // honour either representation. Non-Cleric Talent.BLESS then adds
    // +3%/+5% accuracy and evasion to allied characters.
    const blessFactor = (actor: CharState): number => {
      const until = actor.kind === 'hero' ? ((actor as unknown as HeroState).blessUntil ?? 0) : 0
      return ctx.hasBuff(actor, 'buff:bless') || until > ctx.w.scheduler.now ? 1.25 : 1
    }
    const hero = ctx.w.hero
    const blessPoints = hero.heroClass !== 'cleric' ? pointsInTalent(hero.talents, 'bless') : 0
    const allyFactor = (actor: CharState): number => blessAllyCombatFactor(hero.heroClass, blessPoints, actor.alignment)
    const rollOptions: AttackOptions = {
      ...options,
      accuracyMultiplier: Math.fround(Math.fround(options.accuracyMultiplier ?? 1) * Math.fround(blessFactor(attacker) * allyFactor(attacker))),
      evasionMultiplier: Math.fround(blessFactor(defender) * allyFactor(defender)),
    }
    // `Armor.evasionFactor` returns 0 for a Stone glyph unless the caller is
    // `Stone.proc` itself (`testingEvasion`). Capture the real evasion first;
    // `Stone.proc` turns it back into the damage multiplier after the hit.
    const heroStoneGlyph = defender.kind === 'hero'
      && charGlyphLevelImpl.call(ctx, defender, 'stone', false) !== -1
    const statueStoneGlyph = defender.kind === 'mob'
      && (defender as MobState).statueArmor?.glyph === 'stone'
    const stoneGlyph = (heroStoneGlyph || statueStoneGlyph)
      && options.infiniteEvasion !== true
      && defenseProfile.infiniteEvasion !== true
      && Number.isFinite(defenseProfile.evasion)
    const stoneEvasion = stoneGlyph ? defenseProfile.evasion : 0
    if (stoneGlyph) defenseProfile.evasion = 0
    const result = rollMelee(ctx.random, attackProfile, defenseProfile, rollOptions)
    if (flailSpins > 0) {
      delete (attacker as Mutable<HeroState>).flailSpins
      delete (attacker as Mutable<HeroState>).flailSpinUntil
    }
    // `Char.attack` champion loop runs after dmgMulti/dmgBonus but before the
    // single Math.round. Replaying those exact float steps here keeps both
    // multiplicative orders without touching the shared combat helper.
    // `Hero.damageRoll`: hero melee adds PhysicalEmpower after the roll factors.
    // `Hero.java:687-690`: an empowered roll also plays `HIT_STRONG` before the
    // weapon's own hit sample, so the event carries the fact.
    let empoweredHit = false
    if (result.hit && attacker.kind === 'hero') {
      const boost = ctx.consumePhysicalEmpowerHit()
      if (boost > 0) {
        result.preArmorDamage += boost
        result.damage = Math.max(0, result.damage + boost)
        empoweredHit = true
      }
    }
    if (result.hit && championMelee !== 1) {
      const scaled = Math.fround(result.rolledDamage * Math.fround(options.damageMultiplier ?? 1))
      const withBonus = Math.fround(scaled + Math.fround(options.damageBonus ?? 0))
      const preArmorDamage = Math.round(Math.fround(withBonus * championMelee))
      result.preArmorDamage = preArmorDamage
      result.damage = Math.max(0, preArmorDamage - result.armor)
    }
    // `Ward.drRoll`: tier > 3 divides its NormalIntRange(0, 3+depth/2) roll by
    // (7 - tier). rollMelee can only add integral armor, so rescale it here
    // right after the draw.
    if (defender.kind === 'mob' && defender.typeId === WARD_MOB_ID && result.hit) {
      const wardState = ctx.wardState(defender as unknown as MobState)
      if (wardState.tier > 3) {
        const scaledArmor = Math.round(Math.fround(result.armor / Math.fround(7 - wardState.tier)))
        result.damage = Math.max(0, result.preArmorDamage - scaledArmor)
        result.armor = scaledArmor
      }
    }
    // `Stone.proc`: the glyph has already forced the hit roll to land. Recreate
    // the `testing=true` attack/defense skills (Bless, ally talent, champion,
    // FerretTuft and Hex/Daze are already in the profiles) and scale the
    // pre-DR damage by the resulting hit chance.
    if (result.hit && stoneGlyph) {
      const stoneAccuracy = Math.fround(Math.fround(attackProfile.accuracy) * Math.fround(blessFactor(attacker) * allyFactor(attacker)))
      const stoneDefense = Math.fround(Math.fround(stoneEvasion) * Math.fround(blessFactor(defender) * allyFactor(defender)))
      const reduced = stoneGlyphDamage(result.preArmorDamage, stoneAccuracy, stoneDefense, glyphProcChanceMultiplierImpl.call(ctx, defender))
      result.preArmorDamage = reduced
      result.damage = Math.max(0, reduced - result.armor)
    }
    // `Char.attack` `drRoll` (`Char.java:400`): a hero with the Monk ability
    // tracker ignores the defender's damage reduction entirely. The roll was
    // still drawn by `rollMelee` above, so only the subtraction changes.
    if (result.hit && monkUnarmedAbility) {
      result.armor = 0
      result.damage = Math.max(0, result.preArmorDamage)
    }
    if (parryTracker && !result.hit) ctx.resolveParryDefense(attacker, parryRiposte)
    if (attacker.kind === 'mob' && result.hit && ((attacker as unknown as MobState).shadowBladeBonus ?? 0) > 0) result.damage += (attacker as unknown as MobState).shadowBladeBonus!
    if (attacker.kind === 'hero' && ((attacker as unknown as HeroState).flailSpinUntil ?? 0) > ctx.w.scheduler.now && result.hit) {
      const spins = (attacker as unknown as HeroState).flailSpins ?? 0
      result.damage += spins * (8 + 2 * (ctx.w.hero.equipment.weapon ? (ctx.w.items.find(entry => entry.id === ctx.w.hero.equipment.weapon)?.level ?? 0) : 0))
      ;(attacker as unknown as Mutable<HeroState>).flailSpins = 0
      ;(attacker as unknown as Mutable<HeroState>).flailSpinUntil = undefined
    }
    // Upstream applies dmgMulti/dmgBonus before defenseProc and DR (inside
    // rollMelee now). Do not re-apply them to this already-post-armor value.
    // `Char.attack` Illuminated branch, on a landed physical attack: detach the
    // buff, add the SEARING_LIGHT flat bonus (hero only, after damage
    // multipliers), and let a Priest deal 5 + lvl magic damage when anything
    // else strikes an illuminated enemy.
    if (result.hit && ctx.hasBuff(defender, CLERIC_BUFFS.Illuminated)) {
      const before = result.damage
      const strike = illuminatedPhysicalHit({ attacker: { id: attacker.id }, hero: ctx.clericHero(), defender: ctx.clericTarget(defender), damage: result.damage })
      result.damage = strike.damage
      ctx.applyClericEffects(strike.effects)
      if (result.damage !== before) ctx.emit('buff', attacker, defender, { action: 'searing-light', bonus: result.damage - before }, attacker.pos, defender.pos)
    }
    if (result.hit && guardianRecovering) {
      const proc = crystalGuardianDefenseProc({ hp: defender.hp, ht: defender.ht, recovering: true }, result.preArmorDamage)
      defender.hp = proc.state.hp
      const mob = defender as Mutable<MobState>
      if (mob.ai !== 'fleeing') { mob.ai = 'hunting'; mob.enemyId = attacker.id; mob.target = attacker.pos }
      result.damage = proc.damageForBaseDefenseProc
      ctx.emit('damage', attacker, defender, { amount: result.preArmorDamage, absorbed: 0, action: 'crystal-guardian-defense-proc', bypassArmor: true, bypassShield: true }, attacker.pos, defender.pos)
    }
    // `Char.defenseProc` ShieldOfLightTracker branch (Char.java L730-L737). The
    // tracker lives on the DEFENDER and only reduces damage from the attacker
    // stored in `object`; `points` is always the hero's talent even when the
    // carrier is a LifeLink ally. `defenseProc` runs after `drRoll` and
    // `damageRoll` (both already drawn by `rollMelee`) and before
    // `max(effectiveDamage - dr, 0)`. Both steps are flat subtractions clamped at
    // zero, so reducing the armour-reduced value gives the same final number
    // while keeping the roll in upstream's draw order:
    // hit -> drRoll -> damageRoll -> defenseProc -> subtract dr. (Hero.defenseProc's
    // glyph/HolyWard reductions still run later inside `damage` — a pre-existing
    // engine ordering outside this batch.) The roll must also happen when the
    // post-armour damage is already 0: upstream draws it unconditionally for a
    // matching tracker, and skipping the draw would shift the RNG stream.
    if (result.hit) {
      const tracker = ctx.clericBuffOf(defender, CLERIC_BUFFS.ShieldOfLight)
      if (tracker) {
        const before = result.damage
        result.damage = shieldOfLightDamageReduction(ctx.random, result.damage, {
          points: pointsInTalent(ctx.w.hero.talents, 'shield-of-light'),
          trackerTurns: Number(tracker.components[0]!.data.left ?? 0),
          trackerTargetId: Number.isSafeInteger(tracker.components[0]!.data.object) ? Number(tracker.components[0]!.data.object) : null,
          attackerId: attacker.id,
        })
        if (result.damage !== before) {
          ctx.emit('buff', defender, attacker, {
            action: 'shield-of-light-block',
            absorbed: before - result.damage,
            damage: result.damage,
            targetObject: Number(tracker.components[0]!.data.object),
          }, defender.pos, attacker.pos)
        }
      }
    }
    if (guardianRecovering && result.hit && result.damage < 0) {
      ctx.emit('attack', attacker, defender, { hit: true, damage: -1, preArmorDamage: result.preArmorDamage, armor: result.armor, surprised: false }, attacker.pos, defender.pos)
      if (attacker.kind === 'hero') { if (ctx.timeFreezeActive()) ctx.detachHourglassActive('attack'); ctx.dispelCloakStealth() }
      attacker.invisible = 0
      if (comboMove === undefined && attacker.kind === 'hero') ctx.recordComboHit(defender, 'melee', targetAlignment, targetIsMimic)
      return { hit: true, enemyAlive: true, wasAlly, enemyAlignment: defender.alignment, heroAlignment: attacker.alignment, canAttack: ctx.heroCanAttack(defender), paralysed: ctx.w.hero.paralysed !== 0 }
    }
    // `Char.attack` Viscosity deferral (Char.java L488-L491): the glyph splits
    // the post-armour, post-DR hit before Vulnerable (applied in `damage`) and
    // before `attackProc`'s on-hit bonuses. `charGlyphLevelImpl` already folds
    // in MagicImmune, HolyWard and the BodyForm glyph; Iron Stomach skips the
    // glyph entirely (`ViscosityTracker.deferDamage`).
    if (result.hit && defender.kind === 'hero' && result.damage > 0) {
      const viscosityLevel = charGlyphLevelImpl.call(ctx, defender, 'viscosity', false)
      if (viscosityLevel !== -1) {
        const deadline = (defender as HeroState).foodImmunityUntil
        const ironStomach = deadline !== undefined && ctx.w.scheduler.now < deadline && pointsInTalent(ctx.w.hero.talents, 'iron-stomach') > 0
        const split = applyViscosityDeferral({
          damage: result.damage,
          armorLevel: viscosityLevel,
          procMultiplier: glyphProcChanceMultiplierImpl.call(ctx, defender),
          ironStomach,
        })
        if (split.deferred > 0) {
          const pool = ((defender as HeroState).viscosityDeferred ?? 0) + split.deferred
          ;(defender as Mutable<HeroState>).viscosityDeferred = pool
          result.damage = split.dealt
          ctx.emit('buff', defender, attacker, { action: 'glyph-viscosity-defer', deferred: split.deferred, pool }, defender.pos, attacker.pos)
        }
      }
    }
    if (attacker.kind === 'hero') {
      const heroAttacker = attacker as Mutable<HeroState>
      // `Wand.procChanceMultiplier` reads EmpoweredStrikeTracker; MagesStaff.proc
      // calls it before the tracker detaches, so capture that state first.
      const empoweredStrikeActive = (heroAttacker.empoweredStrikeUses ?? 0) > 0
      if (result.hit) {
        result.damage = berserkerMeleeDamage(attacker, result.damage)
        result.damage = Math.round(result.damage * berserkerRageDamageMultiplier(heroAttacker.rage ?? 0))
        result.damage = assassinSurpriseDamage(attacker as unknown as HeroState, result.damage, surprised)
        if (surprised && (attacker as unknown as HeroState).subclass === 'assassin') {
          const prepTurns = heroAttacker.preparation ?? 0
          result.damage = Math.round(result.damage * assassinPreparationMultiplier(prepTurns))
          // `Char.attack`: a prepared strike with Bounty Hunter attaches the
          // zero-duration tracker before damage. `Mob.lootChance` then adds the
          // preparation-scaled bonus while it is active.
          const bountyPoints = pointsInTalent(heroAttacker.talents, 'bounty-hunter')
          if (prepTurns > 0 && bountyPoints > 0) {
            heroAttacker.bountyHunterLootBonus = preparationBountyHunterLootBonus(prepTurns, bountyPoints)
            heroAttacker.bountyHunterTrackerUntil = ctx.w.scheduler.now + 1
            ctx.emit('buff', heroAttacker, null, { action: 'bounty-hunter-tracker', bonus: heroAttacker.bountyHunterLootBonus }, heroAttacker.pos, defender.pos)
          }
          heroAttacker.preparation = 0
        }
        if (surprised) result.damage += 2 * pointsInTalent(heroAttacker.talents, 'assassins-reach')
        if (heroAttacker.subclass === 'monk' && !ctx.w.hero.equipment.weapon && monksBreakthrough(heroAttacker.innerEnergy ?? 0, monkEnergyCapOf(heroAttacker.level), pointsInTalent(heroAttacker.talents, 'monastic-vigor'))) result.damage += 2 * pointsInTalent(heroAttacker.talents, 'monastic-vigor')
        // The Duelist's PhysicalEmpower is the `uses` counter form of the same
        // buff, and `Hero.java:690` sounds the same `HIT_STRONG` for it.
        if ((heroAttacker.physicalEmpowerUses ?? 0) > 0) { result.damage += 3; heroAttacker.physicalEmpowerUses = (heroAttacker.physicalEmpowerUses ?? 0) - 1; empoweredHit = true }
        const followupStrike = pointsInTalent(heroAttacker.talents, 'followup-strike')
        if (followupStrike > 0 && heroAttacker.followupStrikeTargetId === defender.id) { result.damage += 1 + followupStrike; heroAttacker.followupStrikeTargetId = undefined }
        const followup = pointsInTalent(heroAttacker.talents, 'deadly-followup')
        if (followup > 0 && heroAttacker.deadlyFollowupTargetId === defender.id) { result.damage = Math.round(result.damage * (1 + 0.1 * followup)); heroAttacker.deadlyFollowupTargetId = undefined }
        if (heroAttacker.soulMarkTargetId === defender.id) {
          const siphon = pointsInTalent(heroAttacker.talents, 'soul-siphon')
          if (siphon > 0) { const heal = Math.max(1, Math.round(result.damage * (0.13 + 0.135 * (siphon - 1)))); heroAttacker.hp = Math.min(heroAttacker.ht, heroAttacker.hp + heal); ctx.emit('heal', heroAttacker, heroAttacker, { amount: heal, action: 'soul-siphon' }) }
        }
        const barrier = pointsInTalent(heroAttacker.talents, 'aggressive-barrier')
        if (barrier > 0 && heroAttacker.hp <= heroAttacker.ht / 2) { const shield = 1 + 2 * barrier; heroAttacker.shielding += shield; ctx.emit('buff', heroAttacker, null, { action: 'aggressive-barrier', shielding: shield }, heroAttacker.pos, defender.pos) }
        const sucker = pointsInTalent(heroAttacker.talents, 'sucker-punch')
        if (sucker > 0 && surprised) { const bonus = ctx.random.IntRange(sucker, 2); result.damage += bonus; ctx.emit('buff', heroAttacker, defender, { action: 'sucker-punch', bonus }, heroAttacker.pos, defender.pos) }
        const lingering = pointsInTalent(heroAttacker.talents, 'lingering-magic')
        if (lingering > 0 && heroAttacker.lingeringMagic) { result.damage += ctx.random.IntRange(lingering, 2); heroAttacker.lingeringMagic = false }
        if (pointsInTalent(heroAttacker.talents, 'mystical-charge') > 0 && ctx.w.hero.equipment.weapon && ctx.w.items.find(entry => entry.id === ctx.w.hero.equipment.weapon)?.typeId === 'item:mages-staff') {
          const artifactId = ctx.w.hero.equipment.artifact
          const artifact = artifactId ? ctx.w.items.find(entry => entry.id === artifactId) : undefined
          const part = artifact?.components.find(entry => entry.typeId === 'content:artifact')
          if (part) { part.data.charge = Math.min(10, Number(part.data.charge ?? 0) + pointsInTalent(heroAttacker.talents, 'mystical-charge')); ctx.emit('item', heroAttacker, null, { action: 'mystical-charge', charge: Number(part.data.charge) }, heroAttacker.pos, defender.pos) }
        }
        if ((heroAttacker.empoweredStrikeUses ?? 0) > 0 && ctx.w.hero.equipment.weapon && ctx.w.items.find(entry => entry.id === ctx.w.hero.equipment.weapon)?.typeId === 'item:mages-staff') {
          const empowered = pointsInTalent(heroAttacker.talents, 'empowered-strike')
          result.damage = Math.round(result.damage * (1 + [0.16, 0.33, 0.5][Math.min(2, empowered - 1)]!))
          heroAttacker.empoweredStrikeUses = 0
        }
        if (heroAttacker.subclass === 'monk' && pointsInTalent(heroAttacker.talents, 'combined-energy') > 0 && (heroAttacker.monkAbilityAt ?? 0) > ctx.w.scheduler.now - 5) {
          const cap = monkEnergyCapOf(heroAttacker.level)
          heroAttacker.innerEnergy = Math.min(cap, (heroAttacker.innerEnergy ?? 0) + 1)
          heroAttacker.monkAbilityAt = undefined
          ctx.emit('buff', heroAttacker, null, { action: 'combined-energy', energy: heroAttacker.innerEnergy }, heroAttacker.pos, defender.pos)
        }
        const combined = pointsInTalent(heroAttacker.talents, 'combined-lethality')
        if (combined > 0 && defender.kind === 'mob' && (heroAttacker.lastWeaponAbilityAt ?? 0) > ctx.w.scheduler.now - 5 && heroAttacker.lastWeaponAbility && ctx.w.hero.equipment.weapon) {
          const weaponItem = ctx.w.items.find(entry => entry.id === ctx.w.hero.equipment.weapon)
          const properties = (ctx.dep.definitions.get(defender.typeId) as { properties?: readonly string[] } | undefined)?.properties ?? []
          if (weaponItem && weaponItem.typeId !== heroAttacker.lastWeaponAbility && !properties.includes('BOSS') && defender.hp / defender.ht < [0.13, 0.27, 0.4][Math.min(2, combined - 1)]!) {
            result.damage = Math.max(result.damage, defender.hp)
            ctx.emit('buff', heroAttacker, defender, { action: 'combined-lethality' }, heroAttacker.pos, defender.pos)
          }
          heroAttacker.lastWeaponAbility = undefined
        }
        if ((heroAttacker.evenTheOddsUntil ?? 0) > ctx.w.scheduler.now) result.damage = Math.round(result.damage * (1 + (heroAttacker.evenTheOddsBonus ?? 0)))
        const patient = pointsInTalent(heroAttacker.talents, 'patient-strike')
        if (patient > 0 && heroAttacker.patientStrike) { result.damage += ctx.random.IntRange(patient, 2); heroAttacker.patientStrike = false }
        const provoked = pointsInTalent(heroAttacker.talents, 'provoked-anger')
        if (provoked > 0 && heroAttacker.provokedAnger) {
          result.damage += 1 + 2 * provoked
          heroAttacker.provokedAnger = false
          ctx.emit('buff', heroAttacker, null, { action: 'provoked-anger' }, heroAttacker.pos, defender.pos)
        }
      }
      if (result.hit) {
        // `MagesStaff.proc` -> `Wand.onHit` for the ported wands, while the
        // target is still alive (upstream runs attackProc before damage).
        const procMultiplier = empoweredStrikeActive ? 1 + pointsInTalent(heroAttacker.talents, 'empowered-strike') / 2 : 1
        ctx.wandStaffOnHit(attacker, defender, result.damage, procMultiplier)
      }
      if (surprised && heroAttacker.subclass === 'assassin') heroAttacker.preparation = 0
    }
    if (focus && !result.hit) {
      const monk = defender as Mutable<MobState>
      monk.focused = false
      monk.focusCooldown = 6 + ctx.random.Int(2)
      ctx.emit('buff', monk, attacker, { action: 'monk-parry' }, monk.pos, attacker.pos)
    }
    if (attacker.typeId === 'mob:gnoll-guard' && defender.kind === 'hero' && result.hit && result.damage > 12
      && !isAdjacent(ctx.map().width, attacker.pos, defender.pos)) {
      ctx.emit('log', attacker, defender, { action: 'gnoll-guard-spear-warning', messageKey: 'actors.mobs.gnollguard.spear_warn' }, attacker.pos, defender.pos)
    }
    // `FloatingText.getHitReasonIcon`/`getMissReasonIcon` unwind the modifiers
    // from the final rolls and report the one that decided the outcome. The
    // engine reports only that id; the icon table stays in the renderer. Only
    // modifiers this pipeline actually applied are offered as candidates.
    const championFactorOf = (actor: CharState): number => {
      const championType = actor.kind === 'mob' ? (actor as MobState).championType : undefined
      return championType ? championEvasionAccuracyFactor(championType, (actor as MobState).championMultiplier) : 1
    }
    const combatBoost = (actor: CharState): number => {
      const champion = championFactorOf(actor)
      return (champion > 1 ? champion : 1) * blessFactor(actor) * allyFactor(actor)
    }
    const hitReasonCandidates: HitReasonCandidate[] = []
    const missReasonCandidates: MissReasonCandidate[] = []
    // Rings/stances/talent trackers: `combat-reason-sources.ts` owns the table.
    const reasonSources = reasonSourceCandidates({
      accuracyRingBonus: attacker.kind === 'hero' ? equippedRingBuffedBonus(ctx.w, 'accuracy') : 0,
      evasionRingBonus: defender.kind === 'hero' ? equippedRingBuffedBonus(ctx.w, 'evasion') : 0,
      swordDance,
      preciseAssaultUses: preciseAssaultMultiplier,
      liquidAgilityAccuracy: liquidAccuracyMultiplier,
      defensiveStance: defender.kind === 'hero'
        && ((defender as unknown as HeroState).defensiveStanceUntil ?? 0) > ctx.w.scheduler.now,
      liquidAgilityEvasion: liquidEvasionMultiplier,
      paralysedHero: defender.kind === 'hero' && defender.paralysed > 0,
      weaponAccuracyFactor: attackProfile.weaponAccuracyFactor,
      armorEvasionRatio: defenseProfile.armorEvasionRatio,
      // `defender.buff(Momentum.class)`: the armour miss icon becomes `MISS_RUN`.
      momentum: defender.kind === 'hero' && ctx.w.actors.some((actor: CharState) =>
        actor.active && actor.typeId === 'buff:momentum' && (actor.components[0]?.data as { targetId?: number } | undefined)?.targetId === defender.id),
    })
    hitReasonCandidates.push(...reasonSources.hit)
    missReasonCandidates.push(...reasonSources.miss)
    const attackerBoost = combatBoost(attacker)
    if (attackerBoost > 1) hitReasonCandidates.push({ reason: 'bless', multiplier: attackerBoost })
    if (ctx.hasBuff(defender, 'buff:hex')) hitReasonCandidates.push({ reason: 'hex', multiplier: 0.8 })
    if (ctx.hasBuff(defender, 'buff:daze')) hitReasonCandidates.push({ reason: 'daze', multiplier: 0.5 })
    const defenderBoost = combatBoost(defender)
    if (defenderBoost > 1) missReasonCandidates.push({ reason: 'bless', multiplier: defenderBoost })
    const ferretFactor = ferretLevel >= 0 ? ferretTuftEvasionMultiplier(ferretLevel) : 1
    if (ferretFactor > 1) missReasonCandidates.push({ reason: 'tuft', multiplier: ferretFactor })
    if (ctx.hasBuff(attacker, 'buff:hex')) missReasonCandidates.push({ reason: 'hex', multiplier: 0.8 })
    if (ctx.hasBuff(attacker, 'buff:daze')) missReasonCandidates.push({ reason: 'daze', multiplier: 0.5 })
    const rollFacts = { accuracyRoll: result.accuracyRoll, evasionRoll: result.evasionRoll }
    const hitReason = !result.hit ? undefined : hitReasonFor({
      ...rollFacts,
      illuminated: ctx.hasBuff(defender, CLERIC_BUFFS.Illuminated),
      attackerInvisible: attacker.invisible > 0,
      surprised,
      defenderParalysed: defender.kind === 'mob' && defender.paralysed > 0,
      stoneGlyphArmor: stoneGlyph,
      preciseAssaultInfinite,
      liquidAgilityInfinite: liquidAccuracyInfinite,
    }, hitReasonCandidates)
    const missReason = result.hit ? undefined : missReasonFor({
      ...rollFacts,
      liquidAgilityInfinite: liquidEvasionInfinite,
    }, missReasonCandidates)
    // `Hero.hitSound` picks the sample from `belongings.attackingWeapon()`, so the
    // event carries the equipped weapon id for the presentation-layer table.
    const heroWeaponId = attacker.kind === 'hero' && ctx.w.hero.equipment.weapon
      ? ctx.w.items.find(entry => entry.id === ctx.w.hero.equipment.weapon)?.typeId
      : undefined
    // `Hero.defenseVerb` (`Hero.java:614-624`): a hero with a Combo `ParryTracker`
    // answers every miss with "parried" -- the text is printed on the defender's
    // sprite, so the fact rides on the attack event rather than the `buff` one.
    const parried = parryTracker !== undefined && !result.hit
    // `Goo.attackProc`: a landed hit while pumped up shakes `3, 0.2f`.
    const gooShake = result.hit && attacker.typeId === 'mob:goo' && ((attacker as Mutable<MobState>).goo?.pumpedUp ?? 0) > 0 ? { shake: SHAKE_GOO } : {}
    ctx.emit('attack', attacker, defender, { hit: result.hit, damage: result.damage, surprised: surprised && result.hit, ...(missReason ? { missReason } : {}), ...(parried ? { parried: true } : {}), ...(empoweredHit ? { empowered: true } : {}), ...(comboMove ? { comboMove } : {}), ...(heroWeaponId ? { weaponId: heroWeaponId } : {}), ...gooShake }, attacker.pos, defender.pos)
    if (result.hit) {
      // `Char.attackProc`: FireImbue/IcyTouch imbue procs run before the main
      // melee damage. FireImbue has a 1/2 reignite chance; FrostImbue always
      // applies Chill 3 (matching `Buff.affect(Chill, 3f)`).
      if (ctx.hasBuff(attacker, 'buff:fire-imbue') && ctx.random.Int(2) === 0) {
        ctx.addBuff(defender, 'burning', 8)
        ctx.emit('buff', attacker, defender, { action: 'fire-imbue-proc' }, attacker.pos, defender.pos)
      }
      if (ctx.hasBuff(attacker, 'buff:frost-imbue') && !ctx.hasBuff(defender, 'buff:frost-imbue') && !ctx.isCleansed(defender)) {
        const chill = ctx.w.actors.find(actor => actor.active && actor.typeId === 'buff:chill' && actor.components[0]?.data.targetId === defender.id)
        if (chill) chill.components[0]!.data.left = Number(chill.components[0]!.data.left ?? 0) + 3
        else ctx.addBuff(defender, 'chill', 3)
        ctx.emit('buff', attacker, defender, { action: 'frost-imbue-proc', turns: 3 }, attacker.pos, defender.pos)
      }
      const eyes = pointsInTalent(ctx.w.hero.talents, 'go-for-the-eyes')
      if (eyes > 0 && attacker.typeId === 'mob:hawk-ally' && (attacker as unknown as MobState).summonerId === ctx.w.hero.id && defender.kind === 'mob' && defender.hp > 0) {
        ctx.addBuff(defender, 'blindness', eyes >= 2 ? 5 : 2)
        if (eyes >= 3) ctx.addBuff(defender, 'cripple', eyes >= 4 ? 5 : 2)
      }
      if (defender.typeId === 'mob:swarm') {
        const split = swarmSplit({ ...defender, levelId: ctx.w.currentLevelId, generation: readSwarmGeneration(defender.components) ?? 0 }, result.preArmorDamage, { ...ctx.map(), avoid: ctx.map().terrain.map(t => !!(terrainFlags(t) & TerrainFlag.AVOID)) }, new Set(ctx.occupied()), ctx.random, ctx.w.scheduler.now)
        if (split.clone) {
          defender.hp = split.parentHpAfterSplit
          const born = clone(ctx.dep.createMob('mob:swarm', ctx.w.scheduler.nextActorId++, ctx.map(), split.clone.pos, ctx.random)) as Mutable<MobState>
          Object.assign(born, clone(split.clone)); ctx.w.mobs.push(born); ctx.map().mobIds.push(born.id); ctx.w.scheduler.actorOrder.push(born.id); ctx.ascensionOnMobAdded(born)
          // `Swarm.split`: Burning is reignited at full duration, Poison resets to 2.
          const hasBuffType = (typeId: string) => ctx.w.actors.some(actor => actor.active && actor.typeId === typeId && actor.components[0]?.data.targetId === defender.id)
          if (hasBuffType('buff:burning')) ctx.addBuff(born, 'burning', 8)
          if (hasBuffType('buff:poison')) ctx.addBuff(born, 'poison', 2)
          // `ChampionEnemy.revivePersists`: the split clone keeps the champion type.
          const parentChampion = (defender as unknown as MobState).championType
          if (parentChampion) {
            ;(born as Mutable<MobState>).championType = parentChampion
            ;(born as Mutable<MobState>).championMultiplier = (defender as unknown as MobState).championMultiplier
            ;(born as Mutable<MobState>).championActs = 0
          }
          ctx.emit('log', defender, born, { action: 'swarm-split' })
        }
      }
      if (attacker.typeId === 'mob:albino') {
        const current = ctx.w.actors.find(a => a.active && a.typeId === 'buff:bleeding' && a.components[0]?.data.targetId === defender.id)
        const proc = albinoAttackProc(result.damage, ctx.random, Number(current?.components[0]?.data.left ?? 0))
        if (proc.bleeding) ctx.addBuff(defender, 'bleeding', proc.bleeding.storedLevel)
      }
      // `EarthGuardian.attackProc`: make the struck mob hunt the guardian.
      if (attacker.typeId === EARTH_GUARDIAN_MOB_ID && defender.kind === 'mob') ctx.guardianAggro(attacker as unknown as Mutable<MobState>, defender)
      // `PrismaticImage.attackProc`: `((Mob)enemy).aggro(this)`, so the struck
      // mob switches to the image. The shared guardian helper sets enemy/state
      // (and also target + a notice event; see the content `unavailable` note).
      if (attacker.typeId === PRISMATIC_IMAGE_TYPE_ID && defender.kind === 'mob') ctx.guardianAggro(attacker as unknown as Mutable<MobState>, defender)
      if (attacker.typeId === 'mob:goo' && ctx.random.Int(3) === 0) ctx.addBuff(defender, 'ooze', 20)
      if (attacker.typeId === 'mob:gnoll-trickster') {
        const combo = (attacker as unknown as MobState).gnollTricksterCombo ?? 0
        if (combo >= 1) ctx.addQuestScore(0, -50)
        const next = combo + 1
        ;(attacker as unknown as MobState).gnollTricksterCombo = next
        const effect = ctx.random.Int(4) + next
        if (effect > 2) {
          const burning = ctx.w.actors.some(actor => actor.active && actor.typeId === 'buff:burning' && actor.components[0]?.data.targetId === defender.id)
          if (effect >= 6 && !burning && !ctx.map().water[defender.pos]) {
            ctx.igniteFire([{ cell: defender.pos, intensity: 4 }])
            ctx.addBuff(defender, 'burning', 8)
          } else {
            ctx.addBuff(defender, 'poison', Math.max(1, effect - 2))
          }
        }
      }
      if (attacker.typeId === 'mob:fetid-rat' && ctx.random.Int(3) === 0) {
        ctx.addBuff(defender, 'ooze', 20)
        if (defender.kind === 'hero' && !ctx.map().water[defender.pos]) ctx.addQuestScore(0, -50)
      }
      if (attacker.typeId === 'mob:caustic-slime' && ctx.random.Int(2) === 0) ctx.addBuff(defender, 'ooze', 20)
      if (attacker.typeId === 'mob:acidic') ctx.addBuff(defender, 'ooze', 20)
      if (attacker.typeId === 'mob:spinner' && ctx.random.Int(2) === 0) {
        // `Spinner.attackProc`: 7-8 poison, scaled by half the ascension
        // modifier, then the spinner instantly resets its web and flees.
        const modifier = ascensionMobStatModifierFromWorld(ctx.w, attacker as Mutable<MobState>)
        const duration = Math.round(ctx.random.IntRange(7, 8) * (modifier / 2 + 0.5))
        ctx.addBuff(defender, 'poison', Math.max(1, duration))
        ;(attacker as Mutable<MobState>).webCooldown = 0
        ;(attacker as Mutable<MobState>).ai = 'fleeing'
      }
      if (attacker.typeId === 'mob:scorpio' && ctx.random.Int(2) === 0) ctx.addBuff(defender, 'cripple', 10)
      if (attacker.typeId === 'mob:acidic' && ctx.random.Int(2) === 0) ctx.addBuff(defender, 'cripple', 10)
      if ((attacker.typeId === 'mob:fire-elemental' || attacker.typeId === 'mob:vault-fire-elemental' || (attacker.typeId === 'mob:newborn-fire-elemental' && (attacker as unknown as MobState).summonedAlly === true)) && ctx.random.Int(2) === 0 && !ctx.map().water[defender.pos]) {
        ctx.addBuff(defender, 'burning', 8)
        // `FireElemental.meleeProc`: after the reignite, `if (enemy.sprite.visible)
        // Splash.at(enemy.sprite.center(), sprite.blood(), 5)` — display only.
        ctx.emit('buff', attacker, defender, { action: 'elemental-splash', element: 'fire' }, attacker.pos, defender.pos)
      }
      if ((attacker.typeId === 'mob:frost-elemental' || attacker.typeId === 'mob:vault-frost-elemental') && (ctx.random.Int(3) === 0 || ctx.map().water[defender.pos])) {
        ctx.freezeCell(defender.pos)
        // `FrostElemental.meleeProc`: the same five-speck splash after Freezing.
        ctx.emit('buff', attacker, defender, { action: 'elemental-splash', element: 'frost' }, attacker.pos, defender.pos)
      }
      // `ChaosElemental.meleeProc`: a random valid curse aimed at the defender.
      if (attacker.typeId === 'mob:chaos-elemental') ctx.mobCursedWandProc(attacker, defender.pos, false)
      // `RotLasher.attackProc`: Buff.affect(enemy, Cripple.class, 2f).
      if (defender.typeId === 'mob:acidic' && ctx.distance(attacker.pos, defender.pos) <= 1) ctx.addBuff(attacker, 'ooze', 20)
      if (attacker.typeId === 'mob:rot-lasher') ctx.addBuff(defender, 'cripple', 2)
      // `YogFist.RottingFist.attackProc`: only the rotting fist has a melee
      // proc (1/2 Ooze). The other fists' elemental effects are their zaps.
      if (attacker.typeId === 'mob:yog-fist-rotting' && ctx.random.Int(2) === 0) ctx.addBuff(defender, 'ooze', 20)
      // `Enchantment.genericProcChanceMultiplier`, shared by the weapon procs.
      const catalyst = pointsInTalent(ctx.w.hero.talents, 'enraged-catalyst') > 0
        ? enragedCatalystMultiplier(pointsInTalent(ctx.w.hero.talents, 'enraged-catalyst'), ctx.w.hero.rage ?? 0)
        : 1
      const enchantChance = ctx.enchantPowerMultiplier() + (options.enchantChanceBonus ?? 0)
      const enchantMultiplier = enchantChance * catalyst
      // `Hero.attackProc` -> `Weapon.proc` -> `Enchantment.proc` runs before
      // `enemy.damage`. Polarized is the one modelled proc that rewrites the
      // strike itself, so it lands here instead of in the post-hit block.
      let strikeDamage = result.damage
      // `Weapon.proc` reads the equipped melee weapon and, while `BodyForm` is
      // up, the enchantment stored on the buff. The kinetic tracker is read
      // before the hit, so one weapon/body snapshot feeds the whole proc chain.
      const weaponId = attacker.kind === 'hero' ? ctx.w.hero.equipment.weapon : null
      const weapon = attacker.kind === 'hero' && weaponId ? ctx.w.items.find(entry => entry.id === weaponId) : undefined
      const body = attacker.kind === 'hero' && ((attacker as unknown as HeroState).bodyFormUntil ?? 0) > ctx.w.scheduler.now ? (attacker as unknown as HeroState).bodyFormEnchant : undefined
      // `Hero.attackProc`: while fighting unarmed, the equipped weapon only
      // procs its enchantment when BrawlersStance grants it. BodyForm's trinity
      // enchantment still runs through the `WornShortsword` branch.
      const unarmedSkipsWeaponEnchant = attacker.kind === 'hero'
        && brawlersStanceFightsUnarmed(ctx.w) && !brawlersStanceGetsWeaponEnchantment(ctx.w)
      const weaponEnchant = unarmedSkipsWeaponEnchant ? undefined : weapon?.components.find(entry => entry.typeId === 'content:weapon')?.data.enchantment
      // `Weapon.proc`: BodyForm's stored enchantment procs too, unless it is the
      // same enchantment the weapon already ran.
      const trinityEnchant = trinityEnchantment(weaponEnchant, body)
      // `Weapon.proc` checks `MagicImmune` once around every branch; while
      // `HolyWepBuff` is up only a Paladin or a curse enchantment still procs.
      const holyWeapon = attacker.kind === 'hero' && ctx.hasBuff(attacker, CLERIC_BUFFS.HolyWeapon)
      const holySkipsEnchant = holyWeapon && (attacker as unknown as HeroState).subclass !== 'paladin'
        && !(weaponEnchant !== undefined && CURSE_ENCHANTMENTS.has(weaponEnchant))
      const enchantment = holySkipsEnchant ? undefined : weaponEnchant
      // `Kinetic.ConservedDamage` rides on `Kinetic.proc`, which only runs when
      // the weapon or its BodyForm trinity enchantment is kinetic; the stored
      // bonus joins the strike so every later proc sees the boosted damage.
      const kineticProc = attacker.kind === 'hero' && !ctx.hasBuff(attacker, 'buff:magic-immune')
        && (enchantment === 'kinetic' || trinityEnchant === 'kinetic')
      const kineticBonus = kineticProc ? ctx.kineticStoredBonus(attacker) : 0
      const kineticStrike = strikeDamage + kineticBonus
      if (attacker.kind === 'hero' && defender.hp > 0 && !ctx.hasBuff(attacker, 'buff:magic-immune')) {
        // `Weapon.proc` feeds each proc the previous proc's damage, so the weapon
        // enchantment runs before BodyForm's trinity enchantment.
        for (const procEnchant of [weaponEnchant, trinityEnchant]) {
          // `Polarized.java`: `Math.round(1.5f*damage)` on proc, else no damage.
          if (procEnchant === 'polarized') strikeDamage = polarizedStrike(strikeDamage, enchantMultiplier, ctx.random.Float())
          // `Friendly.proc`: a charmed attacker deals no damage to its charmer, and
          // the `1/10f * multiplier` roll charms both ways.
          else if (procEnchant === 'friendly') {
            const charmed = ctx.w.actors.some((entry: ActorState) => entry.active && entry.typeId === 'buff:charm'
              && entry.components[0]?.data.targetId === attacker.id && Number(entry.components[0]?.data.charmerId) === defender.id)
            const effect = friendlyStrike(strikeDamage, charmed, enchantMultiplier, ctx.random.Float())
            strikeDamage = effect.damage
            if (effect.charm) {
              ctx.addCharm(attacker, defender, CHARM_DURATION)
              ctx.addCharm(defender, attacker, CHARM_DURATION / 2, { ignoreNextHit: true })
            }
          }
        }
      }
      const defenderHpBefore = defender.hp
      // `DustWraith.attack`: count hero attacks (the 2nd/3rd cost quest points).
      if (attacker.kind === 'mob') dustWraithAttackCountImpl.call(ctx, attacker as Mutable<MobState>, defender)
      // `Corrupting.proc` runs in attackProc (before damage), so the tracker is
      // present while a statue's die() decides whether to drop its gear.
      if (result.hit && attacker.kind === 'hero' && defender.kind === 'mob' && defender.hp > 0 && !ctx.hasBuff(attacker, 'buff:magic-immune')) {
        for (const corruptingEnchant of [weaponEnchant, trinityEnchant]) {
          if (corruptingEnchant !== 'corrupting') continue
          const rawChance = enchantRawProcChance('corrupting', Math.max(0, weapon ? weaponEffectiveLevel(weapon) : 0), enchantMultiplier) ?? 0
          if (ctx.random.Float() < Math.min(1, rawChance) && !corruptionImmune(ctx, defender) && !(defender as Mutable<MobState>).corrupted) {
            ;(defender as Mutable<MobState>).corruptingTracker = true
            ;(defender as Mutable<MobState>).corruptingPowerMulti = Math.max(1, rawChance)
          }
        }
      }
      // `Thief.defenseProc`: a fleeing thief/bandit drops one Gold when struck.
      if (defender.kind === 'mob' && ((defender as MobState).typeId === 'mob:thief' || (defender as MobState).typeId === 'mob:bandit')
        && (defender as MobState).ai === 'fleeing') ctx.spawnItem('item:gold', defender.pos, 1)
      // `Weapon.proc` runs inside `attackProc`, i.e. before `Char.damage`, and
      // gates the whole enchant chain on `MagicImmune`.
      const trackers: WeaponDamageTrackers = {}
      let procDamageBonus = 0
      let unstableKinetic = false
      if (attacker.kind === 'hero' && !ctx.hasBuff(attacker, 'buff:magic-immune')) {
        const runEnchantProc = (procEnchant: string | undefined): void => {
          if (procEnchant === undefined) return
          const outcome = runWeaponEnchantProc(ctx, {
            enchantment: procEnchant, attacker, defender, weapon, damage: result.damage,
            enchantMultiplier, enchantChance, catalyst, kineticStrike,
            badgeEligible: procEnchant === 'grim' && (weaponEnchant === 'grim' || trinityEnchant === 'grim'),
          })
          procDamageBonus += outcome.damageBonus
          if (outcome.kineticSelected) unstableKinetic = true
          Object.assign(trackers, outcome.trackers)
        }
        runEnchantProc(enchantment)
        if (defender.hp > 0) runEnchantProc(trinityEnchant)
        // `Weapon.proc` HolyWeapon branch: `round((paladin ? 6 : 2) * mult)` lands as
        // a separate damage instance before the main melee damage.
        if (holyWeapon && defender.hp > 0) {
          const multiplier = genericProcChanceMultiplier(1, ctx.hasBuff(attacker, CLERIC_BUFFS.SmiteTracker))
          const holyDamage = holyWeaponProcAmount((attacker as unknown as HeroState).subclass, multiplier)
          if (holyDamage > 0) {
            ctx.emit('buff', attacker, defender, { action: 'holy-weapon-proc', damage: holyDamage }, attacker.pos, defender.pos)
            damageImpl(ctx, defender, holyDamage, null, false, { trackers })
          }
        }
        // `Weapon.proc` Smite branch: `Smite.bonusDmg` while the tracker is attached.
        if (defender.hp > 0 && ctx.hasBuff(attacker, CLERIC_BUFFS.SmiteTracker)) {
          const properties = (ctx.dep.definitions.get(defender.typeId) as { readonly properties?: readonly string[] } | undefined)?.properties
          damageImpl(ctx, defender, smiteBonusDamage(ctx.random, attacker.level, properties, ctx.trinketLevel(TRINKET_IDS.thirteenLeafClover)), null, false, { trackers })
        }
      }
      // `Crossbow.proc` runs after `Weapon.proc` (HolyWeapon/Smite included)
      // and before the main hit damage: a charged crossbow melee hit knocks the
      // defender away, then the strike still lands if it survived.
      if (attacker.kind === 'hero' && defender.hp > 0) ctx.crossbowChargedMeleeProc(attacker, defender)
      // The hit icon rides on the same damage event, exactly like upstream's
      // static `hitMissIcon` being consumed by the next `Char.damage`.
      const finalStrike = kineticStrike + procDamageBonus
      if (defender.hp > 0) damageImpl(ctx, defender, finalStrike, attacker, true, { trackers, ...(hitReason ? { hitReason } : {}), ...(monkUnarmedAbility ? { noBlock: true } : {}) })
      // `Kinetic.KineticTracker` books the overflow inside `Char.damage`, so the
      // conserved bonus is only computed once the hit has landed. Unstable
      // already detached the buff, so its tracker restarts from zero.
      if (kineticProc || unstableKinetic) ctx.applyKineticAfterDamage(attacker, defender, unstableKinetic ? 0 : kineticBonus, defenderHpBefore, finalStrike)
      if (defender.typeId === 'mob:vault-boss-elemental' && (defender as MobState).vaultBossForm === 'shock'
        && attacker.kind === 'hero' && ctx.weaponStats()?.weaponClass !== 'missile' && ctx.distance(attacker.pos, defender.pos) <= 1
        && attacker.active && attacker.hp > 0) {
        const counter = ctx.random.IntRange(5, 10)
        damageImpl(ctx, attacker, counter, defender as Mutable<CharState>, false, { sourceBuff: 'effect:vault-boss-shock' })
        ctx.emit('log', defender, attacker, { action: 'vault-boss-shock-resist', messageKey: 'actors.mobs.quest.vault.vaultbosselemental.shock_resist', damage: counter, shake: SHAKE_LIGHTNING }, defender.pos, attacker.pos)
      }
      if (result.hit && surprised && attacker.kind === 'hero' && defender.kind === 'mob') ctx.stats().sneakAttacks = (ctx.stats().sneakAttacks ?? 0) + 1
      // `CorruptingTracker.detach`: a killed enemy becomes a corrupted ally.
      if (defender.hp <= 0 && defender.kind === 'mob' && (defender as MobState).corruptingTracker === true) {
        const powerMulti = Number((defender as MobState).corruptingPowerMulti ?? 1)
        ;(defender as Mutable<MobState>).corruptingTracker = false
        delete (defender as Mutable<MobState>).corruptingPowerMulti
        const corrupted = ctx.corruptDefender(defender as Mutable<MobState>)
        // `CorruptingTracker.detach`: >100% proc chance grants adrenaline
        // (one turn per 20% above 100%).
        if (corrupted && powerMulti > 1.1) ctx.attachTimedBuff(corrupted, 'buff:adrenaline', 'engine:adrenaline', Math.round(5 * (powerMulti - 1)))
      }
      // `ChampionEnemy.Blazing.onAttackProc`: reignite a living target unless
      // it is standing in water.
      if (result.hit && defender.hp > 0 && attacker.kind === 'mob' && (attacker as unknown as MobState).championType === 'blazing'
        && !ctx.map().water[defender.pos]) {
        ctx.addBuff(defender, 'burning', 8)
      }
      if (attacker.kind === 'hero' && defender.hp <= 0 && (attacker as unknown as HeroState).soulMarkTargetId === defender.id && pointsInTalent((attacker as unknown as HeroState).talents, 'necromancers-minions') > 0 && ctx.random.Int(100) < [13, 27, 40][Math.min(2, pointsInTalent((attacker as unknown as HeroState).talents, 'necromancers-minions') - 1)]!) {
        const minion = clone(ctx.dep.createMob('mob:wraith', ctx.w.scheduler.nextActorId++, ctx.map(), defender.pos, ctx.random)) as Mutable<MobState>
        minion.alignment = 'ally'; minion.summonerId = attacker.id; minion.lifetime = 30
        minion.ht = Math.max(1, Math.round(defender.ht / 2)); minion.hp = minion.ht
        ctx.w.mobs.push(minion); ctx.map().mobIds.push(minion.id); ctx.w.scheduler.actorOrder.push(minion.id)
        ctx.emit('buff', attacker, minion, { action: 'necromancers-minions' }, attacker.pos, defender.pos)
      }
      if (attacker.kind === 'hero' && defender.hp <= 0 && (attacker as unknown as HeroState).soulMarkTargetId === defender.id && pointsInTalent((attacker as unknown as HeroState).talents, 'soul-eater') > 0 && ctx.random.Int(10) < pointsInTalent((attacker as unknown as HeroState).talents, 'soul-eater')) {
        const eater = pointsInTalent((attacker as unknown as HeroState).talents, 'soul-eater')
        attacker.hp = Math.min(attacker.ht, attacker.hp + 5 * eater)
        ctx.emit('heal', attacker, attacker, { amount: 5 * eater, action: 'soul-eater' })
        ;(attacker as unknown as Mutable<HeroState>).soulMarkTargetId = undefined
      }
      if (attacker.kind === 'hero' && defender.hp <= 0 && (attacker as unknown as HeroState).subclass === 'monk') {
        const cap = monkEnergyCapOf((attacker as unknown as HeroState).level)
        const properties = (ctx.dep.definitions.get(defender.typeId) as { properties?: readonly string[] } | undefined)?.properties ?? []
        const gain = properties.includes('BOSS') ? 5 : 1
        // `MonkEnergy.gainEnergy`: a kill during an unarmed ability is not
        // capped until the ability has finished and its energy is spent.
        ;(attacker as Mutable<HeroState>).innerEnergy = monkUnarmedAbilityActive(ctx.w)
          ? ((attacker as unknown as HeroState).innerEnergy ?? 0) + gain
          : Math.min(cap, ((attacker as unknown as HeroState).innerEnergy ?? 0) + gain)
      }
      if (attacker.typeId === 'mob:shock-elemental' || attacker.typeId === 'mob:vault-shock-elemental') ctx.shockArc(attacker, defender, result.damage)
      if (attacker.kind === 'hero' && !ctx.hasBuff(attacker, 'buff:magic-immune')) {
        const heroAttacker = attacker as unknown as HeroState
        const healed = warlockKillHeal(heroAttacker, !defender.active || defender.hp <= 0) + priestKillHeal(heroAttacker, !defender.active || defender.hp <= 0)
        if (healed > 0 && attacker.hp < attacker.ht) { attacker.hp = Math.min(attacker.ht, attacker.hp + healed); ctx.emit('heal', attacker, attacker, { amount: healed, action: 'warlock-soul' }) }
        if (heroAttacker.subclass === 'battlemage') {
          const wand = ctx.w.items.find(item => item.typeId.startsWith('item:wand-') && (item.location.kind === 'inventory' || item.location.kind === 'equipped') && item.location.ownerId === heroAttacker.id)
          const wandDefinition = wand ? ctx.dep.definitions.get(wand.typeId) as ItemDefinition | undefined : undefined
          const max = wandDefinition?.wand ? wandDefinition.wand.maxCharges + wand!.level : 0
          if (wand && max > 0 && (wand.charges ?? 0) < max) {
            ;(wand as Mutable<ItemState>).charges = battlemageWandCharge(wand.charges ?? 0, max)
            ctx.emit('item', attacker, null, { action: 'battlemage-recharge', itemId: wand.id, charges: wand.charges ?? 0 })
          }
        }
      }
      if (attacker.typeId === 'mob:bat') {
        const heal = Math.max(0, Math.min(result.damage - 4, attacker.ht - attacker.hp))
        if (heal > 0) { attacker.hp += heal; ctx.emit('heal', attacker, attacker, { amount: heal }) }
      }
      if (attacker.typeId === 'mob:succubus' && defender.kind === 'hero' && result.hit) {
        const charmed = ctx.w.actors.some(a => a.active && a.typeId === 'buff:charm' && a.components[0]?.data.targetId === defender.id && a.components[0]?.data.charmerId === attacker.id)
        if (charmed) {
          // `Succubus.java:80-95`: missing HP is refilled first, the remainder of
          // `5 + damage` becomes a `Barrier` grant (`setShield`). A partial
          // refill floats `5 - shield` HEALING; an overflowing refill floats the
          // literal "5" HEALING even though `5 + damage` was applied.
          const shield = (attacker.hp - attacker.ht) + (5 + result.damage)
          if (shield > 0) {
            attacker.hp = attacker.ht
            if (shield < 5) ctx.emit('heal', attacker, attacker, { action: 'succubus-heal-partial', amount: 5 - shield }, attacker.pos, attacker.pos)
            ctx.applyBarrier(attacker as Mutable<MobState>, shield)
            ctx.emit('buff', attacker, null, { action: 'succubus-barrier', amount: shield, shielding: attacker.shielding }, attacker.pos, attacker.pos)
          } else {
            attacker.hp += 5 + result.damage
            ctx.emit('heal', attacker, attacker, { action: 'succubus-heal', amount: 5 }, attacker.pos, attacker.pos)
          }
        // `Succubus.defenseProc`: `ignoreNextHit` so the triggering hit does
          // not immediately spend five charm turns.
        } else if (ctx.random.Int(3) === 0) ctx.addCharm(defender, attacker, 5, { ignoreNextHit: true })
      }
      if ((attacker.typeId === 'mob:thief' || attacker.typeId === 'mob:bandit') && defender.kind === 'hero' && defender.hp > 0 && !(attacker as Mutable<MobState>).carriedItemId) ctx.thiefSteal(attacker as Mutable<MobState>)
      if (attacker.typeId === 'mob:crystal-mimic' && defender.kind === 'hero' && defender.hp > 0 && !(attacker as Mutable<MobState>).carriedItemId) ctx.mimicSteal(attacker as Mutable<MobState>)
    }
    if (attacker.kind === 'mob' && (attacker as Mutable<MobState>).goo) (attacker as Mutable<MobState>).goo!.pumpedUp = 0
    // `Hero.onAttackComplete`/`Hero.shoot` call `Invisibility.dispel()` after
    // the hit resolves; that also dispels the cloak's `cloakStealth`.
    if (attacker.kind === 'hero') {
      // `Invisibility.dispel()` also detaches TimeFreeze.
      if (ctx.timeFreezeActive()) ctx.detachHourglassActive('attack')
      ctx.dispelCloakStealth()
    }
    attacker.invisible = 0
    // `Hero.onAttackComplete`: a successful Gladiator melee hit accumulates
    // combo after the whole attack (including its damage) has resolved. Combo
    // moves use their own `Combo.hit` path and must not double-increment here.
    if (comboMove === undefined && attacker.kind === 'hero' && result.hit) {
      ctx.recordComboHit(defender, 'melee', targetAlignment, targetIsMimic)
    }
    if (result.hit) {
      if (attacker.kind === 'hero') {
        const weaponId = attacker.equipment.weapon
        const weapon = weaponId ? ctx.w.items.find((item: Mutable<ItemState>) => item.id === weaponId) : undefined
        if (weapon) progressItemIdentification(ctx, weapon, 'melee', attacker.talents)
      }
      if (defender.kind === 'hero') {
        const armorId = (defender as Mutable<HeroState>).equipment.armor
        const armor = armorId ? ctx.w.items.find((item: Mutable<ItemState>) => item.id === armorId) : undefined
        if (armor) progressItemIdentification(ctx, armor, 'armor', (defender as Mutable<HeroState>).talents)
      }
    }
    return {
      hit: result.hit,
      enemyAlive: defender.active && defender.hp > 0,
      wasAlly,
      enemyAlignment: defender.alignment,
      heroAlignment: attacker.alignment,
      canAttack: ctx.heroCanAttack(defender),
      paralysed: ctx.w.hero.paralysed !== 0,
    }
  }
  /**
   * `AntiMagic.RESISTS.contains(src.getClass())` approximation. Hero wand zaps
   * set `wandZapContext`; the recorded magic mob ids are the ported bolt/gaze
   * sources. Scroll/bomb/trap magic sources are not classified yet.
   */

  export function damageImpl(ctx: any, target: Mutable<CharState>, amount: number, source: CharState | null, physical = false, options: { readonly skipVulnerable?: boolean; readonly skipWandEmpower?: boolean; readonly skipLifelink?: boolean; readonly sourceBuff?: string; readonly noBlock?: boolean; readonly hitReason?: string; readonly deferred?: number; readonly magicDeath?: 'friendly' | 'enemy' | 'falling'; readonly trackers?: WeaponDamageTrackers } = {}): void {
    // `Char.lastDamageSrc`: the ranking row names the failure cause.
    if (target.kind === 'hero' && amount > 0) {
      ctx.lastHeroDamageCause = source?.kind === 'mob' ? source.typeId : options.sourceBuff ?? null
      // `Badges.validateDeathFromFriendlyMagic/EnemyMagic` are separate from the
      // ranking cause, so the caller names the badge class explicitly.
      ctx.lastHeroDamageMagic = options.magicDeath ?? null
    }
    const geo = target.typeId === 'mob:gnoll-geomancer' ? target as Mutable<MobState> : null
    const oldBracket = geo ? Math.min(2, Math.trunc(geo.hp / Math.trunc(geo.ht / 3))) : 0
    const vaultBossHp = target.typeId === 'mob:vault-boss-elemental' ? target.hp : 0
    damageBaseImpl(ctx, target, amount, source, physical, options)
    if (target.typeId === 'mob:vault-boss-elemental') vaultBossBracketAfterImpl.call(ctx, target as Mutable<MobState>, vaultBossHp)
    if (target.typeId === 'mob:phantom-piranha') phantomPiranhaAfterDamageImpl.call(ctx, target as Mutable<MobState>, source)
    if (geo) {
      requireRule(geo.gnollGeomancerAbilityCooldown !== undefined, 'unimplemented', 'Geomancer requires constructor cooldown')
      geo.gnollGeomancerAbilityCooldown = Math.trunc(Math.fround(geo.gnollGeomancerAbilityCooldown - Math.fround(amount / 10)))
      const bracket = Math.trunc(geo.ht / 3)
      if (Math.min(2, Math.trunc(geo.hp / bracket)) !== oldBracket) {
        if (geo.hp <= (oldBracket - 1) * bracket) geo.hp = (oldBracket - 1) * bracket + 1
        ctx.gnollGeomancerDash(geo)
        const shield = Math.max(geo.gnollGeomancerRockArmor ?? 0, 25)
        geo.shielding += shield - (geo.gnollGeomancerRockArmor ?? 0); geo.gnollGeomancerRockArmor = shield
      }
    }
    if (target.typeId === 'mob:gnoll-sapper') {
      const sapper = target as Mutable<MobState>
      // GnollSapper.damage calls super first; the original method parameter is
      // unchanged by parent modifiers. Compound int -= float truncates each call.
      if (sapper.gnollSapperAbilityCooldown === undefined) sapper.gnollSapperAbilityCooldown = ctx.random.NormalIntRange(4, 6)
      sapper.gnollSapperAbilityCooldown = Math.trunc(Math.fround(sapper.gnollSapperAbilityCooldown - Math.fround(amount / 10)))
    }
  }
  export function damageBaseImpl(ctx: any, target: Mutable<CharState>, amount: number, source: CharState | null, physical = false, options: { readonly skipVulnerable?: boolean; readonly skipWandEmpower?: boolean; readonly skipLifelink?: boolean; readonly sourceBuff?: string; readonly deferred?: number; readonly trackers?: WeaponDamageTrackers } = {}): void {
    // `Char.damage` keeps the original integer `dmg` for Vorpal's bleed size,
    // even after LifeLink/Doom/other modifiers change the applied amount.
    const bleedBase = amount
    // `Hero.damage`: any damage interrupts rest except Hunger and
    // Viscosity.DeferedDamage. This happens before damage reduction/shields.
    if (target.kind === 'hero' && !(options.sourceBuff ?? '').includes('hunger') && options.sourceBuff !== 'glyph-viscosity') ctx.heroResting = false
    if (target.kind === 'hero' && options.sourceBuff?.startsWith('trap:') && ctx.w.mobs.some((mob: MobState) => mob.active && mob.typeId === 'mob:tengu' && mob.levelId === ctx.w.currentLevelId)) {
      const stats = ctx.stats() as { bossChallengeFailed?: Record<string, boolean> }
      stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '10': true }
      // `PoisonDartTrap`: the depth-10 dart traps are part of the Tengu fight,
      // so a hero hit costs 100 boss score as well.
      ctx.addBossScore(1, -100)
    }
    if (target.kind === 'mob') {
      ;(target as Mutable<MobState>).lastDamageByHero = source?.kind === 'hero' || options.sourceBuff?.startsWith('wand:') || options.sourceBuff?.startsWith('item:wand') || false
    }
    if (target.typeId === 'mob:dwarf-king') {
      const sourceBuff = options.sourceBuff ?? ''
      // `DwarfKing.damage`: any Cleric spell fails the challenge; wands other
      // than WandOfLightning also fail (lightning has no wand marker here).
      const clericSpell = sourceBuff.startsWith('spell:')
      const wandOrSpell = sourceBuff.startsWith('wand:') || sourceBuff.startsWith('item:wand')
      const weapon = ctx.w.items.find((item: ItemState) => item.id === ctx.w.hero.equipment.weapon)
      if (clericSpell || (source?.kind === 'hero' && (weapon || wandOrSpell))) {
        const stats = ctx.stats() as { bossChallengeFailed?: Record<string, boolean> }
        stats.bossChallengeFailed = { ...(stats.bossChallengeFailed ?? {}), '20': true }
      }
    }
    if ((target.typeId === 'mob:rot-heart' || target.typeId === 'mob:rot-lasher') && options.sourceBuff === 'blob:toxic-gas') return
    if (target.typeId === 'mob:fetid-rat') ctx.addHazard('stench-gas', [target.pos], 99, [20])
    if (target.typeId === 'mob:rot-heart') {
      const map = ctx.map()
      const offsets = [-map.width - 1, -map.width, -map.width + 1, -1, 1, map.width - 1, map.width, map.width + 1]
      const openNearby = offsets.filter(offset => {
        const cell = target.pos + offset
        return cell >= 0 && cell < map.terrain.length && !map.solid[cell]
      }).length
      ctx.addHazard('toxic-gas', [target.pos], 99, [5 + 3 * openNearby])
    }
    if (target.typeId === 'mob:gnoll-geomancer' && ctx.gnollGeomancerInvulnerable(target as Mutable<MobState>, options.sourceBuff === 'item:pickaxe')) return
    if (target.typeId === 'mob:crystal-spire' && options.sourceBuff !== 'item:pickaxe') return
    if (target.typeId === 'mob:vault-laser') return
    if ((target as CharState).invulnerableUntil !== undefined && (target as CharState).invulnerableUntil! > ctx.w.scheduler.now) {
      ctx.emit('buff', target, source, { action: 'invulnerable' }, target.pos, source?.pos ?? target.pos)
      return
    }
    if (target.typeId === 'mob:vault-boss-elemental') amount = vaultBossIncomingDamageImpl.call(ctx, target as Mutable<MobState>, amount, source as never, options.sourceBuff)
    if (target.typeId === 'mob:phantom-piranha' && (!source || ctx.distance(target.pos, source.pos) > 1)) amount = Math.round(amount / 2)
    ctx.collapseCrystalGuardian(target)
    // Only explicit physical Char sources can be classified here. A caster is
    // not the effect class; sourceBuff and wand effects must never infer Char.
    if (target.typeId === 'mob:crystal-guardian' && (target as unknown as MobState).crystalGuardianRecovering
      && physical && source?.kind === 'mob' && source.typeId !== 'mob:crystal-spire' && !options.sourceBuff) return
    // Char.damage L830-L832: negative damage is ignored, never a heal.
    if (amount < 0) return
    // `Sheep.damage` / `Sentry.damage` / `Lotus.damage` are no-ops.
    if (target.typeId === 'mob:sheep' || target.typeId === 'mob:sentry' || target.typeId === 'mob:lotus') return
    // Subclass damage transforms happen before Char.damage and its shields.
    if (target.typeId === 'mob:gnoll-guard') amount = gnollGuardIncomingDamage(amount, ctx.gnollGuardSapper(target as unknown as MobState) !== null)
    if (target.typeId === 'mob:demon-spawner') {
      if (amount >= 20) amount = 19 + Math.trunc(Math.trunc(Math.sqrt(8 * (amount - 19) + 1) - 1) / 2)
      const spawner = target as Mutable<MobState>
      spawner.demonSpawnerCooldown = Math.fround((spawner.demonSpawnerCooldown ?? 0) - amount)
    }
    if ((target.typeId === 'mob:eye' || target.typeId === 'mob:yog-eye') && (target as unknown as MobState).eyeBeamCharged) amount = Math.trunc(amount / 4)
    // `Shopkeeper.damage` never reduces HP: it warns once, then flees on the next harm.
    if (target.kind === 'mob' && isShopkeeperType(target.typeId)) {
      ctx.shopkeeperHarm(target as Mutable<MobState>)
      return
    }
    if (target.kind === 'mob' && target.typeId === 'mob:dm300' && (target as unknown as MobState).dm300Supercharged) {
      ctx.emit('buff', target, null, { action: 'dm300-invulnerable' }, target.pos, target.pos)
      return
    }
    if (target.kind === 'mob' && target.typeId === 'mob:pylon' && !(target as unknown as MobState).pylonActive) {
      ctx.emit('buff', target, null, { action: 'pylon-invulnerable' }, target.pos, target.pos)
      return
    }
    // `Tengu.damage` returns while Tengu is not in `Dungeon.level.mobs`
    // (start/pause states). `DM300` only exists after `seal()` upstream.
    if (target.kind === 'mob' && target.typeId === 'mob:tengu') {
      const state = ctx.prisonFightState()
      if (state !== 'fight_start' && state !== 'arena') {
        ctx.emit('buff', target, null, { action: 'tengu-invulnerable', state }, target.pos, target.pos)
        return
      }
    }
    if (target.kind === 'mob' && target.typeId === 'mob:dm300' && !ctx.map().locked) {
      ctx.emit('buff', target, null, { action: 'dm300-invulnerable', sealed: false }, target.pos, target.pos)
      return
    }
    // `YogDzewa.isInvulnerable`: phase 0 and any living fist block all damage.
    if (target.kind === 'mob' && target.typeId === 'mob:yog') {
      const yog = target as Mutable<MobState>
      if ((yog.yogPhase ?? 0) === 0 || ctx.findYogFist(yog.levelId) !== null) {
        ctx.emit('buff', yog, null, { action: 'yog-invulnerable', phase: yog.yogPhase ?? 0 }, yog.pos, yog.pos)
        return
      }
    }
    // `YogFist.isInvulnerable`: fists within 4 cells of Yog-Dzewa ignore damage.
    if (ctx.isYogFist(target.typeId) && ctx.yogFistNearYog(target as Mutable<MobState>)) {
      const fist = target as Mutable<MobState>
      if (!fist.yogFistInvulnWarned) {
        fist.yogFistInvulnWarned = true
        ctx.emit('log', fist, null, { action: 'yog-fist-invuln-warn' }, fist.pos, fist.pos)
      }
      ctx.emit('buff', fist, null, { action: 'yog-fist-invulnerable' }, fist.pos, ctx.yogCellFor(fist.levelId))
      return
    }
    // `DwarfKing.isInvulnerable`: phase 2 ignores everything except KingDamager,
    // which is applied by the minion-death helper rather than Char.damage.
    if (target.kind === 'mob' && target.typeId === 'mob:dwarf-king') {
      const king = target as Mutable<MobState>
      if (king.dwarfPhase === 2) {
        ctx.emit('buff', king, null, { action: 'dwarf-king-invulnerable', shielding: king.shielding }, king.pos, king.pos)
        return
      }
      // `src instanceof Viscosity.DeferedDamage` bypasses the phase-3 deferral.
      if (king.dwarfPhase === 3 && amount > 0 && options.sourceBuff !== 'deferred-damage') {
        king.dwarfDeferred = (king.dwarfDeferred ?? 0) + amount
        ctx.emit('buff', king, null, { action: 'dwarf-king-deferred', deferred: king.dwarfDeferred }, king.pos, king.pos)
        return
      }
    }
    // `YogFist.SoiledFist.damage`: grass around the fist soaks damage first,
    // and Burning specifically deals no damage (it can still be applied).
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-soiled' && options.sourceBuff === 'buff:burning') return
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-soiled' && amount > 0) {
      const map = ctx.map()
      let grassCells = 0
      for (const offset of neighbours9(map.width)) {
        const terrain = map.terrain[target.pos + offset]
        if (terrain === Terrain.FURROWED_GRASS || terrain === Terrain.HIGH_GRASS) grassCells++
      }
      if (grassCells > 0) amount = Math.round(amount * (6 - grassCells) / 6)
    }
    // `YogFist.RustedFist.damage`: damage is deferred through Viscosity.
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-rusted' && amount > 0 && options.sourceBuff !== 'deferred-damage') {
      const fist = target as Mutable<MobState>
      fist.yogFistDeferred = (fist.yogFistDeferred ?? 0) + amount
      ctx.emit('buff', fist, null, { action: 'yog-fist-deferred', deferred: fist.yogFistDeferred }, fist.pos, fist.pos)
      return
    }
    // `YogFist.RottingFist.damage`: direct damage becomes Bleeding instead.
    // Bleeding's own tick bypasses the conversion, so the fist can die.
    if (target.kind === 'mob' && target.typeId === 'mob:yog-fist-rotting' && amount > 0 && options.sourceBuff !== 'buff:bleeding') {
      const fist = target as Mutable<MobState>
      const bleeding = Math.round(amount * 0.6)
      const existing = ctx.w.actors.find(actor => actor.active && actor.typeId === 'buff:bleeding' && actor.components[0]?.data.targetId === fist.id)
      if (existing) existing.components[0]!.data.left = Number(existing.components[0]!.data.left ?? 0) + bleeding
      else ctx.addBuff(fist, 'bleeding', bleeding)
      ctx.emit('buff', fist, null, { action: 'yog-fist-bleeding', amount: bleeding }, fist.pos, fist.pos)
      return
    }
    // `ChampionEnemy.AntiMagic` immunity set: magic damage is ignored.
    if (target.kind === 'mob' && (target as unknown as MobState).championType === 'antimagic' && ctx.isMagicDamageSource(source, options.sourceBuff)) {
      ctx.emit('buff', target, source, { action: 'champion-immune', champion: 'antimagic' }, target.pos, source?.pos ?? null)
      return
    }
    // `Char.damage`: after rounding, each champion buff applies
    // `dmg = ceil(dmg * damageTakenFactor())`. Ceil favours the player.
    if (target.kind === 'mob' && (target as unknown as MobState).championType && amount > 0) {
      amount = championDamageTaken(amount, [(target as unknown as MobState).championType!], (target as unknown as MobState).championMultiplier)
    }
    // `Char.attack` / `Hero.damage`: ChallengeArena reduces incoming hero
    // damage by 0.67 (float multiplication then Math.round).
    if (target.kind === 'hero' && amount > 0 && ctx.hasBuff(target, CHALLENGE_ARENA_ACTOR_TYPE_ID)) {
      amount = Math.round(Math.fround(amount * Math.fround(0.67)))
    }
    // `Char.damage`: AntiMagic's `drRoll` then ArcaneArmor, after rounding and
    // champion factors. Upstream calls `drRoll` whenever the source class is
    // resisted, even for a zero-damage hit, so the random draws stay in order.
    if (isAntiMagicResistedSource(options.sourceBuff)) {
      const level = charGlyphLevelImpl.call(ctx, target, 'antimagic', true)
      let absorbed = level === -1 ? 0 : antiMagicDrRoll(level, glyphProcChanceMultiplierImpl.call(ctx, target), ctx.random)
      const glyphBlocked = absorbed
      const afterGlyph = Math.max(0, amount - glyphBlocked)
      const arcaneArmor = ctx.w.actors.find(actor => actor.active && actor.typeId === 'buff:arcane-armor' && actor.components[0]?.data.targetId === target.id)
      if (arcaneArmor) {
        const reduction = ctx.random.NormalIntRange(0, Math.max(0, Number(arcaneArmor.components[0]?.data.level ?? 0)))
        if (reduction > 0) ctx.emit('buff', target, source, { action: 'arcane-armor-absorb', blocked: reduction, damage: Math.max(0, afterGlyph - reduction) }, target.pos, source?.pos ?? target.pos)
        absorbed += reduction
      }
      amount = Math.max(0, amount - absorbed)
      if (glyphBlocked > 0) ctx.emit('buff', target, source, { action: 'glyph-antimagic', blocked: glyphBlocked, damage: afterGlyph }, target.pos, source?.pos ?? target.pos)
    }
    // `Char.damage`: Terror/Dread recover() shortens fear by five turns on hit.
    if (target.kind === 'mob' && amount > 0) ctx.recoverFear(target as Mutable<MobState>)
    // `Char.damage` also calls `Charm.recover(src)` before mitigation.
    if (target.kind === 'mob') ctx.recoverCharm(target as Mutable<MobState>, source)
    // `Char.defenseProc`: Earthroot.Armor absorbs physical damage first.
    if (physical && amount > 0) {
      const armor = ctx.w.actors.find(entry => entry.active && entry.typeId === 'buff:earthroot-armor' && entry.components[0]?.data.targetId === target.id)
      if (armor) {
        const absorbed = absorbEarthrootArmor(
          { pos: Number(armor.components[0]!.data.pos), level: Number(armor.components[0]!.data.level) },
          target.pos, amount, readAscensionState(ctx.w) !== null ? 26 : ctx.map().depth,
        )
        if (absorbed.blocked > 0) {
          ctx.emit('buff', target, source, { action: 'earthroot-absorb', blocked: absorbed.blocked, damage: absorbed.damage }, target.pos, source?.pos ?? target.pos)
        }
        amount = absorbed.damage
        if (absorbed.state === null) {
          armor.active = false
          target.buffIds = target.buffIds.filter(id => id !== armor.id)
          ctx.w.scheduler.actorOrder = ctx.w.scheduler.actorOrder.filter(id => id !== armor.id)
        } else {
          armor.components[0]!.data.level = absorbed.state.level
          armor.components[0]!.data.pos = absorbed.state.pos
        }
      }
    }
    // `Hero.defenseProc` -> `WandOfLivingEarth.RockArmor.absorb`: half of the
    // incoming physical damage (rounded up) is blocked while armor lasts.
    // Upstream runs this inside defenseProc before DR; the port's damage
    // pipeline applies it after the rollMelee armor subtraction.
    if (physical && target.kind === 'hero' && amount > 0 && ctx.rockArmorState()) {
      const before = amount
      amount = ctx.absorbRockArmor(amount)
      if (amount !== before) ctx.emit('buff', target, source, { action: 'rock-armor-absorb', blocked: before - amount, armor: ctx.rockArmorState()?.armor ?? 0 }, target.pos, source?.pos ?? target.pos)
    }
    // `Armor.proc` / `Hero.defenseProc` HolyArmBuff branch: physical attacks only,
    // after the armor dr roll (already applied by `rollMelee`). `setShield`-style
    // clamping is equivalent to the upstream `Math.max(damage, 0)`.
    if (physical && target.kind === 'hero' && amount > 0 && ctx.hasBuff(target, CLERIC_BUFFS.HolyWard)) {
      const reduced = applyHolyWardBlock(amount, { subclass: ctx.w.hero.subclass, genericProcMultiplier: 1 })
      if (reduced !== amount) ctx.emit('buff', target, source, { action: 'holy-ward-block', blocked: amount - reduced, damage: reduced }, target.pos, source?.pos ?? target.pos)
      amount = reduced
    }
    if (target.kind === 'mob' && target.typeId === 'mob:pylon' && amount > 14) {
      amount = Math.floor(14 + (Math.sqrt(8 * (amount - 14) + 1) - 1) / 2)
    }
    if (ctx.wandZapContext && source?.kind === 'hero' && target.kind === 'mob' && (ctx.w.hero.inscribedPowerUses ?? 0) > 0) {
      amount += ctx.w.hero.inscribedPowerBonus ?? 0
      ;(ctx.w.hero as Mutable<HeroState>).inscribedPowerUses = (ctx.w.hero.inscribedPowerUses ?? 0) - 1
    }
    if (!options.skipWandEmpower && ctx.wandZapContext && source?.kind === 'hero' && target.kind === 'mob' && (ctx.w.hero.wandEmpowerUses ?? 0) > 0) {
      amount += ctx.w.hero.wandEmpowerBonus ?? 0
      ;(ctx.w.hero as Mutable<HeroState>).wandEmpowerUses = (ctx.w.hero.wandEmpowerUses ?? 0) - 1
      ctx.emit('buff', ctx.w.hero, target, { action: 'wand-empower', bonus: ctx.w.hero.wandEmpowerBonus ?? 0 }, ctx.w.hero.pos, target.pos)
    }
    if (target.kind === 'mob' && (target as unknown as MobState).afterImage && source?.kind === 'mob') {
      const retreat = pointsInTalent(ctx.w.hero.talents, 'feigned-retreat')
      if (retreat > 0) ctx.prolongBuff(ctx.w.hero, 'haste', 2 * retreat)
      const expose = pointsInTalent(ctx.w.hero.talents, 'expose-weakness')
      if (expose > 0) { ctx.addBuff(source as Mutable<CharState>, 'weakness', 2 * expose); ctx.addBuff(source as Mutable<CharState>, 'vulnerable', 2 * expose) }
      if (pointsInTalent(ctx.w.hero.talents, 'counter-ability') > 0) (ctx.w.hero as Mutable<HeroState>).counterAbilityUntil = ctx.w.scheduler.now + 3
    }
    if (target.kind === 'hero' && amount > 0 && ((target as unknown as HeroState).guardUntil ?? 0) > ctx.w.scheduler.now) {
      ;(target as Mutable<HeroState>).guardUntil = undefined
      ctx.emit('buff', target, source, { action: 'weapon-guard-block' }, target.pos, source?.pos ?? null)
      amount = 0
    }
    if (target.kind === 'hero' && amount > 0 && ((target as unknown as HeroState).endureUntil ?? 0) > ctx.w.scheduler.now) amount = Math.max(1, Math.round(amount * endureDamageMultiplier(pointsInTalent(ctx.w.hero.talents, 'shrug-it-off'))))
    if (target.kind === 'hero' && amount > 0 && ((target as unknown as HeroState).holdFastUntil ?? 0) > ctx.w.scheduler.now) amount = Math.max(1, amount - pointsInTalent(ctx.w.hero.talents, 'hold-fast'))
    if (target.kind === 'hero' && amount > 0 && !(options.sourceBuff ?? '').includes('hunger')) {
      // `Potential.proc`: chance `(level+1)/(level+6)` to charge every carried wand.
      const armorId = ctx.w.hero.equipment.armor
      const armor = armorId ? ctx.w.items.find((entry: ItemState) => entry.id === armorId) : undefined
      const glyph = armor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
      if (armor && glyph === 'potential' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')) {
        const chance = potentialProcChance(armor.level)
        if (ctx.random.Float() < chance) {
          const power = Math.max(1, chance)
          let charged = 0
          for (const wand of ctx.w.items) {
            if ((wand.location.kind !== 'inventory' && wand.location.kind !== 'equipped') || wand.location.ownerId !== ctx.w.hero.id) continue
            const definition = ctx.dep.definitions.get(wand.imbuedWand ?? wand.typeId)
            if (definition?.wand === undefined) continue
            ctx.gainWandCharge(wand, power)
            charged++
          }
          if (charged > 0) ctx.emit('buff', target, source, { action: 'glyph-potential', wands: charged, power }, target.pos, source?.pos ?? target.pos)
        }
      }
      // `Affection.proc`: charm the attacker for `round(10*power)` turns.
      {
        const ringArmorId = ctx.w.hero.equipment.armor
        const armorItem = ringArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === ringArmorId) : undefined
        const armorGlyph = armorItem?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (armorItem && armorGlyph === 'affection' && source && source.kind === 'mob' && source.hp > 0
          && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune') && ctx.random.Float() < affectionProcChance(armorItem.level)) {
          const duration = affectionDuration(armorItem.level)
          ctx.addCharm(source as Mutable<CharState>, target, duration)
          ctx.emit('buff', source, target, { action: 'glyph-affection', turns: duration }, source.pos, target.pos)
        }
      }
      // `Multiplicity.proc`: 1/20 chance to duplicate the hero or attacker.
      {
        const multiplicityArmorId = ctx.w.hero.equipment.armor
        const multiplicityArmor = multiplicityArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === multiplicityArmorId) : undefined
        const multiplicityGlyph = multiplicityArmor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (multiplicityGlyph === 'multiplicity' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
          && ctx.random.Float() < MULTIPLICITY_PROC_CHANCE) {
          const map = ctx.map()
          const spawnPoints: Cell[] = []
          for (const offset of neighbours8(map.width)) {
            const cell = target.pos + offset
            if (cell < 0 || cell >= map.terrain.length) continue
            if (ctx.charAtCell(cell) !== null) continue
            if (map.passable[cell] || ctx.levelAvoid()[cell]) spawnPoints.push(cell)
          }
          if (spawnPoints.length > 0) {
            const spawn = spawnPoints[ctx.random.Int(spawnPoints.length)]!
            if (ctx.random.Int(2) === 0 || !source || source.kind !== 'mob') {
              const image = clone(ctx.dep.createMob('mob:mirror-image', ctx.w.scheduler.nextActorId++, map, spawn, ctx.random)) as Mutable<MobState>
              image.alignment = 'ally'
              image.summonerId = ctx.w.hero.id
              image.lifetime = 25
              image.ht = Math.max(1, Math.round(ctx.w.hero.ht / 2))
              image.hp = image.ht
              ctx.w.mobs.push(image); map.mobIds.push(image.id); ctx.w.scheduler.actorOrder.push(image.id)
            } else if (!ctx.charProperties(source).includes('BOSS') && !ctx.charProperties(source).includes('MINIBOSS')
              && source.typeId !== 'mob:mimic' && source.typeId !== 'mob:statue' && source.typeId !== 'mob:shopkeeper') {
              const duplicate = clone(source) as Mutable<MobState>
              duplicate.id = ctx.w.scheduler.nextActorId++
              duplicate.levelId = map.id
              duplicate.pos = spawn
              duplicate.hp = duplicate.ht
              duplicate.buffIds = []
              duplicate.enemyId = ctx.w.hero.id
              ctx.w.mobs.push(duplicate); map.mobIds.push(duplicate.id); ctx.w.scheduler.actorOrder.push(duplicate.id)
            }
            ctx.emit('buff', target, source, { action: 'glyph-multiplicity' }, target.pos, spawn)
          }
        }
      }
      // `Stench.proc`: 1/8 chance to seed a 250-volume ToxicGas blob.
      {
        const stenchArmorId = ctx.w.hero.equipment.armor
        const stenchArmor = stenchArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === stenchArmorId) : undefined
        const stenchGlyph = stenchArmor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (stenchGlyph === 'stench' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
          && ctx.random.Float() < STENCH_PROC_CHANCE) {
          ctx.addHazard('toxic-gas', [target.pos], 99, [STENCH_GAS_VOLUME])
          ctx.emit('buff', target, source, { action: 'glyph-stench' }, target.pos, source?.pos ?? target.pos)
        }
      }
      // `Overgrowth.proc`: 1/20 chance to instantly activate a random seed.
      {
        const overgrowthArmorId = ctx.w.hero.equipment.armor
        const overgrowthArmor = overgrowthArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === overgrowthArmorId) : undefined
        const overgrowthGlyph = overgrowthArmor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (overgrowthGlyph === 'overgrowth' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
          && ctx.random.Float() < OVERGROWTH_PROC_CHANCE) {
          const plant = plantForSeed(ctx.drawPlantSeedDeck())
          const wasWarden = ctx.w.hero.subclass
          if (wasWarden === 'warden') (ctx.w.hero as Mutable<HeroState>).subclass = undefined
          activatePlant(ctx.plantContext(), { kind: plant.kind, pos: target.pos }, ctx.plantChar(target))
          if (wasWarden === 'warden') (ctx.w.hero as Mutable<HeroState>).subclass = wasWarden
          ctx.emit('buff', target, source, { action: 'glyph-overgrowth', kind: plant.kind }, target.pos, source?.pos ?? target.pos)
        }
      }
      // `AntiEntropy.proc`: 1/8 chance to freeze the 8 neighbours and burn a dry
      // hero.
      {
        const entropyArmorId = ctx.w.hero.equipment.armor
        const entropyArmor = entropyArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === entropyArmorId) : undefined
        const entropyGlyph = entropyArmor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (entropyGlyph === 'anti-entropy' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
          && ctx.random.Float() < ANTI_ENTROPY_PROC_CHANCE) {
          for (const offset of neighbours8(ctx.map().width)) ctx.freezePlantCell(target.pos + offset)
          if (!ctx.map().water[target.pos]) ctx.addBuff(target, 'burning', ANTI_ENTROPY_BURN_TURNS)
          ctx.emit('buff', target, source, { action: 'glyph-anti-entropy' }, target.pos, source?.pos ?? target.pos)
        }
      }
      // `Corrosion.proc`: 1/10 chance to ooze every character in the 3x3 area.
      {
        const corrosionArmorId = ctx.w.hero.equipment.armor
        const corrosionArmor = corrosionArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === corrosionArmorId) : undefined
        const corrosionGlyph = corrosionArmor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (corrosionGlyph === 'corrosion' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
          && ctx.random.Float() < CORROSION_PROC_CHANCE) {
          for (const offset of neighbours9(ctx.map().width)) {
            const char = ctx.charAtCell(target.pos + offset)
            if (char) ctx.addBuff(char, 'ooze', CORROSION_OOZE_TURNS)
          }
          ctx.emit('buff', target, source, { action: 'glyph-corrosion' }, target.pos, source?.pos ?? target.pos)
        }
      }
      // `Displacement.proc`: 1/20 chance to teleport the hero and negate the hit.
      {
        const displacementArmorId = ctx.w.hero.equipment.armor
        const displacementArmor = displacementArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === displacementArmorId) : undefined
        const displacementGlyph = displacementArmor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (displacementGlyph === 'displacement' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
          && ctx.random.Float() < DISPLACEMENT_PROC_CHANCE) {
          ctx.teleportChar(target, 'glyph-displacement')
          ctx.emit('buff', target, source, { action: 'glyph-displacement' }, target.pos, source?.pos ?? target.pos)
          amount = 0
        }
      }
      // `Metabolism.proc`: 1/6 chance to convert 10*healing satiety into HP.
      {
        const metabolismArmorId = ctx.w.hero.equipment.armor
        const metabolismArmor = metabolismArmorId ? ctx.w.items.find((entry: ItemState) => entry.id === metabolismArmorId) : undefined
        const metabolismGlyph = metabolismArmor?.components.find((component: ComponentState) => component.typeId === 'content:armor')?.data.glyph
        if (metabolismGlyph === 'metabolism' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
          && ctx.random.Float() < METABOLISM_PROC_CHANCE) {
          const healing = metabolismHealing(target.hp, target.ht)
          if (healing > 0) {
            const hungerActor = ctx.w.actors.find((actor: ActorState) => actor.active && actor.components[0]?.typeId === 'survival:hunger')
            const hungerData = hungerActor?.components[0]?.data as Record<string, unknown> | undefined
            const level = Number(hungerData?.level ?? 0)
            if (level < 450 && hungerData) {
              hungerData.level = Math.max(0, level - healing * 10)
              target.hp = Math.min(target.ht, target.hp + healing)
              ctx.emit('heal', target, source, { action: 'glyph-metabolism', amount: healing, hunger: hungerData.level }, target.pos, source?.pos ?? target.pos)
            }
          }
        }
      }
      // `RingOfElements.resist`: Burning/Chill/Frost/Ooze/Paralysis/Poison/
      // Corrosion/ToxicGas/Electricity and AntiMagic.RESISTS. Classify by the
      // engine's sourceBuff or elemental mob id.
      const ringId = ctx.w.hero.equipment.ring
      const ring = ringId ? ctx.w.items.find((entry: ItemState) => entry.id === ringId) : undefined
      const definition = ring ? ctx.dep.definitions.get(ring.typeId) : undefined
      if (ring && definition?.ring?.effect === 'elements' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')
        && isElementalDamageSource(options.sourceBuff, source?.typeId)) {
        const bonus = 1 + Math.max(0, ring.level) + ctx.spiritRingLevel('elements')
        const reduced = Math.max(1, Math.round(amount * ringElementsMultiplier(bonus)))
        ctx.emit('buff', target, source, { action: 'ring-elements-resist', blocked: amount - reduced, multiplier: ringElementsMultiplier(bonus) }, target.pos, source?.pos ?? target.pos)
        amount = reduced
      }
    }
    if (target.kind === 'hero' && amount > 0 && !(options.sourceBuff ?? '').includes('hunger')) {
      // `Char.damage` -> `BrokenSeal.WarriorShield.activate()`.
      const armorId = ctx.w.hero.equipment.armor
      const armor = armorId ? ctx.w.items.find((entry: ItemState) => entry.id === armorId) : undefined
      const sealed = armor?.components.some((component: ComponentState) => component.typeId === 'content:seal-attachment') === true
      const hp = (target as unknown as HeroState).hp
      const ht = (target as unknown as HeroState).ht
      const survival = ctx.w.actors.find((actor: ActorState) => actor.components[0]?.typeId === SURVIVAL_CODEC_IDS.warriorShield)
      const cooldown = Number(survival?.components[0]?.data.cooldown ?? 0)
      if (sealed && cooldown <= 0 && (hp * 2 <= ht || (hp + target.shielding - amount) * 2 <= ht)) {
        const shield = 3 + 2 * armorTier(armor!) + pointsInTalent(ctx.w.hero.talents, 'iron-will')
        target.shielding += shield
        // The survival `warriorShield` component owns cooldown/decay and its
        // validator requires a positive initialShield whenever shielding > 0.
        if (survival) {
          const data = survival.components[0]!.data as Record<string, unknown>
          data.initialShield = shield
          data.cooldown = 150
          data.turnsSinceEnemies = 0
        }
        ctx.emit('buff', target, source, { action: 'warrior-shield-activate', amount: shield, shielding: shield, cooldown: 150 }, target.pos, source?.pos ?? target.pos)
      }
    }
    if (target.kind === 'hero' && amount > 0) {
      // `Barkskin.currentLevel`: the strongest Barkskin instance applies. The
      // Warden talent stores its flat value in the hero and the potion in a
      // timed buff actor; take the max of both.
      const barkskin = Math.max((target as unknown as HeroState).barkskin ?? 0, ctx.barkskinLevel(target))
      if (barkskin > 0) amount = Math.max(1, amount - barkskin)
    }
    // Talent.WarriorFoodImmunity (Talent.java L598-L600, L679; Hero.java L1670-L1673).
    // Iron Stomach attaches the immunity buff for `hero.cooldown()` after the eat,
    // so the deadline is exclusive: at that time the buff acts (detaches) before the
    // hero's next action. It protects every damage source, not just Hunger.
    if (target.kind === 'hero' && amount > 0) {
      const deadline = (target as unknown as HeroState).foodImmunityUntil
      const points = pointsInTalent(ctx.w.hero.talents, 'iron-stomach')
      if (deadline !== undefined && ctx.w.scheduler.now < deadline && points > 0) {
        const reduced = ironStomachDamage(amount, points)
        ctx.emit('buff', target, source, { action: 'iron-stomach', absorbed: amount - reduced, points }, target.pos, source?.pos ?? null)
        amount = reduced
      }
    }
    if (target.kind === 'hero' && (target as unknown as HeroState).subclass === 'berserker' && pointsInTalent(ctx.w.hero.talents, 'deathless-fury') > 0 && ((target as unknown as HeroState).rage ?? 0) >= 100 && ((target as unknown as HeroState).deathlessFuryReadyLevel ?? 0) <= (target as unknown as HeroState).level && target.hp - amount <= 0) {
      amount = Math.max(0, target.hp - 1)
      ;(target as Mutable<HeroState>).rage = 0
      ;(target as Mutable<HeroState>).deathlessFuryReadyLevel = (target as unknown as HeroState).level + Math.max(1, 4 - pointsInTalent(ctx.w.hero.talents, 'deathless-fury'))
      const armorId = ctx.w.hero.equipment.armor
      const armor = armorId ? ctx.w.items.find(entry => entry.id === armorId) : undefined
      const shield = Math.round((8 + 2 * (armor?.level ?? 0)) * 3)
      target.shielding += shield
      ;(target as Mutable<HeroState>).berserkUntil = ctx.w.scheduler.now + 10
      ctx.emit('buff', target, null, { action: 'deathless-fury', shielding: shield }, target.pos, target.pos)
    }
    // `Char.damage`: every LifeLink divides the hit by links+1 and passes the
    // same amount to each linked character. Dwarf King links are symmetric.
    if (!options.skipLifelink && amount > 0) amount = ctx.lifeLinkSplit(target as Mutable<CharState>, amount)
    // Aura of Protection runs after the LifeLink split (upstream order).
    const aura = ctx.w.hero.auraReduction ?? 0
    if (source === null && aura > 0 && (ctx.w.hero.auraUntil ?? 0) > ctx.w.scheduler.now && (target.kind === 'hero' || (target.kind === 'mob' && target.alignment === 'ally' && auraOfProtectionCovers(ctx.distance(target.pos, ctx.w.hero.pos), ctx.hasBuff(target, 'buff:life-link-spell'))))) amount = Math.max(1, Math.round(amount * (1 - aura)))
    // `Char.damage` PowerBuff block: 25% reduction, or 70% - 5%*LifeLink points
    // while the ally also carries LifeLinkSpellBuff.
    if (amount > 0 && ctx.hasBuff(target, 'buff:power-buff')) {
      const multiplier = ctx.hasBuff(target, 'buff:life-link-spell')
        ? Math.fround(0.70 - Math.fround(0.05 * pointsInTalent(ctx.w.hero.talents, 'life-link')))
        : 0.75
      const reduced = Math.max(1, Math.round(Math.fround(amount * multiplier)))
      ctx.emit('buff', target, source, { action: 'power-buff-absorb', blocked: amount - reduced, damage: reduced }, target.pos, source?.pos ?? target.pos)
      amount = reduced
    }
    if (amount > 0 && source && ctx.w.actors.some(a => a.active && a.typeId === 'buff:weakness' && a.components[0]?.data.targetId === source.id)) amount = Math.round(amount * 2 / 3)
    if (!options.skipVulnerable && amount > 0 && ctx.w.actors.some(a => a.active && a.typeId === 'buff:vulnerable' && a.components[0]?.data.targetId === target.id)) amount = Math.round(amount * 4 / 3)
    // `Char.damage`: `damage *= resist(srcClass)` (0.5 for a resisted class).
    if (target.kind === 'mob' && amount > 0 && options.sourceBuff && mobResistsDamageSource(target.typeId, options.sourceBuff)) {
      const resisted = resistedDamage(target.typeId, options.sourceBuff, amount)
      ctx.emit('buff', target, source, { action: 'resisted-damage', source: options.sourceBuff, absorbed: amount - resisted, damage: resisted }, target.pos, source?.pos ?? target.pos)
      amount = resisted
    }
    if (target.kind === 'mob' && isStatueMob(target.typeId)) {
      // `Statue.damage`: PASSIVE -> HUNTING (ArmoredStatue inherits it).
      const mob = target as Mutable<MobState>
      if (mob.ai === 'passive') { mob.ai = 'hunting'; mob.alerted = true; mob.enemySeen = true; mob.target = ctx.w.hero.pos }
    }
    if (target.kind === 'mob' && (target.typeId === 'mob:mimic' || target.typeId === 'mob:golden-mimic' || target.typeId === 'mob:ebony-mimic' || target.typeId === 'mob:crystal-mimic') && target.alignment === 'neutral') ctx.revealMimic(target as Mutable<MobState>)
    if (target.kind === 'hero' && amount > 0 && pointsInTalent(ctx.w.hero.talents, 'provoked-anger') > 0) {
      ;(target as Mutable<HeroState>).provokedAnger = true
    }
    if (target.kind === 'hero' && amount > 0) {
      amount = paladinDamageReduction(target as unknown as HeroState, amount)
      const ring = ctx.w.items.find(entry => entry.id === ctx.w.hero.equipment.ring)
      const definition = ring ? ctx.dep.definitions.get(ring.typeId) as ItemDefinition | undefined : undefined
      if (ring && definition?.ring?.effect === 'tenacity' && !ctx.hasBuff(ctx.w.hero, 'buff:magic-immune')) amount = Math.max(1, Math.round(amount * Math.max(0.35, 1 - 0.15 * (1 + Math.max(0, ring.level) + ctx.spiritRingLevel('tenacity')))))
      const elementalSource = source?.typeId === 'mob:fire-elemental' || source?.typeId === 'mob:frost-elemental' || source?.typeId === 'mob:shock-elemental' || source?.typeId === 'mob:vault-fire-elemental' || source?.typeId === 'mob:vault-frost-elemental' || source?.typeId === 'mob:vault-shock-elemental'
      if (ring && definition?.ring?.effect === 'elements' && elementalSource) amount = Math.max(1, Math.round(amount * Math.max(0.4, 1 - 0.15 * (1 + Math.max(0, ring.level) + ctx.spiritRingLevel('elements')))))
      }
    if (target.typeId === 'mob:slime' || target.typeId === 'mob:caustic-slime') amount = slimeCompressedDamage(amount, ascensionMobStatModifierFromWorld(ctx.w, target as Mutable<MobState>))
    let thorns = 0
    if (target.kind === 'hero' && source?.kind === 'mob' && amount > 0 && ctx.distance(target.pos, source.pos) <= 1) {
      const cape = ctx.equippedArtifact('thorns')
      if (cape) {
        const data = cape.data.data
        if (Number(data.cooldown) === 0) {
          data.charge = Number(data.charge) + amount * (0.5 + cape.item.level * 0.05)
          if (Number(data.charge) >= cape.stats.chargeCap) {
            data.charge = 0
            data.cooldown = 10 + cape.item.level
            ctx.emit('buff', target, null, { action: 'artifact-thorns', cooldown: data.cooldown })
          }
        }
        if (Number(data.cooldown) > 0) {
          const max = Math.max(0, Math.floor(amount))
          thorns = ctx.random.NormalIntRange(0, max)
          amount -= thorns
          ctx.gainArtifactExp(cape.item, cape.data, cape.stats, thorns, level => (level + 1) * 5)
        }
      }
    }
    if (target.kind === 'mob') {
      const mob = target as Mutable<MobState>
      if (mob.ai === 'sleeping') {
        // `Char.damage` detaches MagicalSleep before `Mob.damage` flips SLEEPING
        // to WANDERING, and `MagicalSleep.detach` releases the paralysed turn it
        // added. The port models a magically sleeping mob as SLEEPING AI plus
        // that one paralysis counter instead of a buff actor.
        mob.ai = 'wandering'
        if (mob.paralysed > 0) mob.paralysed -= 1
      }
      if (mob.ai !== 'hunting') mob.alerted = true
      // `Mob.defenseProc`/`Mob.damage`: a damaged mob aggros its attacker, or
      // records it as a recent attacker while already hunting. Wand/spell/
      // armor-ability sources are attributed to the hero, as upstream assumes.
      const sourceBuff = options.sourceBuff ?? ''
      const abilitySource = sourceBuff.startsWith('wand:') || sourceBuff.startsWith('item:wand')
        || sourceBuff.startsWith('spell:') || sourceBuff.startsWith('armor:')
      const attacker = source ?? (abilitySource ? ctx.w.hero as Mutable<CharState> : null)
      if (attacker && attacker.id !== mob.id && mob.ai !== 'fleeing' && !ctx.charmedByHero(mob)) {
        if (mob.ai !== 'hunting') {
          mob.enemyId = attacker.id
          mob.target = attacker.pos
          mob.enemySeen = true
          mob.alerted = true
          if (mob.ai !== 'passive') mob.ai = 'hunting'
        } else {
          const ids = [...(mob.recentAttackerIds ?? [])]
          if (!ids.includes(attacker.id)) ids.push(attacker.id)
          mob.recentAttackerIds = ids.slice(-8)
        }
      }
    }
    // `Char.damage`: taking damage detaches MagicalSleep (waking the hero and
    // releasing its paralysis).
    if (amount > 0 && !ctx.w.developer.invulnerable && target.kind === 'hero' && ctx.hasBuff(target, 'buff:magical-sleep')) {
      ctx.removeBuffType(target, 'buff:magical-sleep')
      target.paralysed = Math.max(0, target.paralysed - 1)
    }
    if (target.typeId === 'mob:goo') { ctx.map().locked = true; ctx.ensureLockedFloor() }
    if (target.kind === 'hero' && ctx.w.developer.invulnerable) amount = 0
    // Upstream `Hero.damage` does NOT dispel Invisibility: only attacking
    // (`Hero.attack`/`shoot`), explicit dispels, charge exhaustion and unequip/
    // drop end cloak stealth. Do not add a damage-based detach here.
    // Frost.description: the ice breaks as soon as the target takes damage.
    if (amount > 0) ctx.detachFrost(target)
    // `Char.damage`: Doom multiplies incoming damage by 1.67. DwarfKing's
    // `isImmune(Doom.class)` override ignores the amplification from phase 2,
    // even though the buff remains attached.
    if (amount > 0 && ctx.hasBuff(target, 'buff:doom')
      && !(target.typeId === 'mob:dwarf-king' && ((target as unknown as MobState).dwarfPhase ?? 0) > 1)) {
      amount = Math.trunc(amount * 1.67)
    }
    // `Char.damage`: a paralysed target rolls its accumulated ParalysisResist
    // pool against current HP, and can break out of the paralysis early. The
    // buff is created by the first hit even when that hit deals no damage.
    if (ctx.hasBuff(target, 'buff:paralysis')) {
      const resist = ctx.w.actors.find(actor => actor.active
        && actor.typeId === PARALYSIS_RESIST_ACTOR_TYPE_ID
        && actor.components[0]?.data.targetId === target.id)
      const current = (resist && readParalysisResistComponent(resist.components[0]!.data))?.damage ?? 0
      const rolled = paralysisResistAfterDamage(current, amount, target.hp, (min, max) => ctx.random.NormalIntRange(min, max))
      if (resist) resist.components[0] = paralysisResistComponent(target.id, rolled.damage) as any
      else {
        const id = ctx.w.scheduler.nextActorId++
        const actor = createParalysisResistActor(id, target.id, target.levelId, ctx.w.scheduler.now, rolled.damage)
        ctx.w.actors.push(actor)
        target.buffIds.push(id)
        ctx.w.scheduler.actorOrder.push(id)
      }
      if (rolled.detach) ctx.removeBuffType(target, 'buff:paralysis')
    }
    // `Vorpal.VorpalTracker` / `Char.damage`: the bleed is calculated from the
    // original integer damage and replaces the direct hit when it is not lethal.
    // The tracker is always consumed, and a lethal strike continues normally so
    // the proc hit itself can kill.
    const vorpalPower = options.trackers?.vorpalPower
    if (vorpalPower !== undefined) {
      options.trackers!.vorpalPower = undefined
      const properties = ctx.charProperties(target) as readonly string[]
      if (bleedBase > 0 && !properties.includes('INORGANIC')) {
        const lethal = amount > target.shielding + target.hp
        if (!lethal) {
          const bleedAmount = Math.fround(Math.fround(vorpalPower) * Math.fround(2 + bleedBase / 2))
          ctx.setBleeding(target, bleedAmount, 'vorpal')
          ctx.emit('buff', source, target, { action: 'enchant-vorpal', amount: bleedAmount }, source?.pos ?? null, target.pos)
          return
        }
      }
    }
    const previousHp = target.hp
    // `Hero.damage` measures the low-HP cue against `HP + shielding()`, so the
    // damage event carries both sides of the pool change for the renderer.
    const previousShielding = target.shielding
    let absorbed = 0
    if (target.kind === 'hero') {
      const result = applyIncomingDamage(ctx.survival(), { target: { hp: target.hp, ht: target.ht, shielding: target.shielding }, now: ctx.w.scheduler.now, amount, source: 'other', armor: ctx.dep.warriorArmor?.(ctx.w) ?? null })
      requireRule(result.ok, result.ok ? 'invalid-save' : result.error.code, result.ok ? '' : result.error.message)
      // The survival codec reports a generic `damage` event for its own
      // simulation harness. Committing that event would float the same hit a
      // second time; the canonical `damage` event at the end of this function
      // carries the HP/shield snapshot the renderer needs. Keep the other
      // survival events (shield activation/absorption) intact.
      ctx.commitSurvival({ ...result, events: result.events.filter(event => event.type !== 'damage') })
      absorbed = result.absorbed; amount = result.unabsorbed
    } else {
      absorbed = Math.min(target.shielding, amount); target.shielding -= absorbed; amount -= absorbed
      if (target.typeId === 'mob:gnoll-geomancer') {
        const geo = target as Mutable<MobState>
        geo.gnollGeomancerRockArmor = Math.max(0, (geo.gnollGeomancerRockArmor ?? 0) - absorbed)
        // isAlive override: parent cannot die while entering a non-final bracket.
        const bracket = Math.trunc(geo.ht / 3), current = Math.min(2, Math.trunc(previousHp / bracket))
        target.hp = Math.max(0, target.hp - amount)
        if (current > 0 && target.hp <= 0) target.hp = (current - 1) * bracket + 1
      } else target.hp = Math.max(0, target.hp - amount)
      ctx.collapseCrystalGuardian(target)
    }
    // `Char.damage` Grim block: after shielding/HP subtraction, only while the
    // defender survives. The extra damage is direct (no shield absorption, no
    // recursive damage call) and is folded into the displayed total.
    const grimMaxChance = options.trackers?.grimMaxChance
    if (grimMaxChance !== undefined) {
      options.trackers!.grimMaxChance = undefined
      if (target.hp > 0 && target.ht > 0) {
        const missing = (target.ht - target.hp) / target.ht
        if (ctx.random.Float() < grimMaxChance * missing * missing) {
          const extra = Math.round(target.hp)
          target.hp = Math.max(0, target.hp - extra)
          amount += extra
          ctx.emit('buff', source, target, { action: 'enchant-grim', damage: extra }, source?.pos ?? null, target.pos)
          if (target.hp <= 0 && options.trackers!.grimBadge) ctx.stats().grimWeaponKill = true
        }
      }
    }
    if (target.kind === 'hero' && source?.kind === 'mob' && ((target as unknown as HeroState).endureUntil ?? 0) > ctx.w.scheduler.now) {
      const retribution = pointsInTalent(ctx.w.hero.talents, 'sustained-retribution')
      if (retribution > 0 && ctx.distance(target.pos, source.pos) <= 1) damageImpl(ctx, source as Mutable<CharState>, 5 * retribution, ctx.w.hero)
    }
    if (target.kind === 'mob' && target.hp <= 0 && ctx.w.hero.challengeTargetId === String(target.id)) {
      const invigorating = pointsInTalent(ctx.w.hero.talents, 'invigorating-victory')
      if (invigorating > 0) {
        const heal = 5 * invigorating + Math.round((ctx.w.hero.challengeDamageTaken ?? 0) * [0.3, 0.5, 0.65, 0.75][Math.min(3, invigorating - 1)]!)
        ctx.w.hero.hp = Math.min(ctx.w.hero.ht, ctx.w.hero.hp + heal)
        if (heal > 0) ctx.emit('heal', ctx.w.hero, ctx.w.hero, { amount: heal, action: 'invigorating-victory' })
      }
      ctx.emit('buff', ctx.w.hero, target, { action: 'challenge-victory' }, ctx.w.hero.pos, target.pos)
      ;(ctx.w.hero as Mutable<HeroState>).challengeEndedAt = ctx.w.scheduler.now
      ;(ctx.w.hero as Mutable<HeroState>).challengeTargetId = undefined
      ;(ctx.w.hero as Mutable<HeroState>).challengeUntil = undefined
      ;(ctx.w.hero as Mutable<HeroState>).challengeDamageTaken = 0
    }
    if (target.kind === 'hero' && amount > 0 && (target as unknown as HeroState).challengeTargetId) (target as Mutable<HeroState>).challengeDamageTaken = ((target as unknown as HeroState).challengeDamageTaken ?? 0) + amount
    if (target.kind === 'hero' && amount > 0 && (target as unknown as HeroState).subclass === 'berserker' && ((target as unknown as HeroState).berserkUntil ?? 0) <= ctx.w.scheduler.now) {
      const max = berserkerRageMax(pointsInTalent(ctx.w.hero.talents, 'endless-rage'))
      ;(target as Mutable<HeroState>).rage = Math.min(max, ((target as unknown as HeroState).rage ?? 0) + amount * 25 / Math.max(1, target.ht))
      ;(target as Mutable<HeroState>).rageLossBuffer = 3
    }
    if (target.kind === 'mob' && target.hp <= 0 && ctx.w.hero.deathMarkTargetId === String(target.id)) {
      // `DeathMark.detach`: see engine-damage.ts — flash + `bloodBurstA(center, HT*2)`.
      ctx.emit('buff', target, null, { action: 'death-mark-kill', damage: target.ht * 2 }, target.pos, target.pos)
      const fear = pointsInTalent(ctx.w.hero.talents, 'fear-the-reaper')
      if (fear > 0) {
        ctx.addBuff(target, 'cripple', 5)
        if (fear >= 2) ctx.addBuff(target, 'amok', 5)
        if (fear >= 3) for (const mob of ctx.w.mobs) if (mob.active && mob.hp > 0 && mob.id !== target.id && mob.levelId === ctx.w.currentLevelId && mob.alignment === 'enemy' && ctx.distance(mob.pos, target.pos) <= 3) ctx.addBuff(mob, 'cripple', 5)
      }
      const durability = pointsInTalent(ctx.w.hero.talents, 'deathly-durability')
      if (durability > 0) ctx.w.hero.shielding += Math.round((ctx.w.hero.deathMarkInitialHp ?? 0) * 0.125 * durability)
      ;(ctx.w.hero as Mutable<HeroState>).deathMarkTargetId = undefined
      ;(ctx.w.hero as Mutable<HeroState>).deathMarkInitialHp = undefined
    }
    if (target.kind === 'hero' && source?.kind === 'mob' && amount > 0 && ctx.distance(target.pos, source.pos) <= 1) {
      const armorId = ctx.w.hero.equipment.armor
      const armor = armorId ? ctx.w.items.find(entry => entry.id === armorId) : undefined
      const bodyGlyph = target.kind === 'hero' && ((target as unknown as HeroState).bodyFormUntil ?? 0) > ctx.w.scheduler.now ? (target as unknown as HeroState).bodyFormGlyph : undefined
      const glyph = bodyGlyph ?? armor?.components.find(entry => entry.typeId === 'content:armor')?.data.glyph
      if (armor && glyph === 'thorns') damageImpl(ctx, source as Mutable<CharState>, 2 + Math.max(0, armor.level), target)
      else if (armor && glyph === 'entanglement') {
        // `Entanglement.proc`: 1/4 * genericProcChanceMultiplier, then
        // Earthroot.Armor.level(round((5 + 2*level) * max(1, chance))).
        const chance = Math.fround(0.25 * Math.fround(glyphProcChanceMultiplierImpl.call(ctx, target)))
        if (ctx.random.Float() < chance) {
          const power = Math.max(1, chance)
          const armorLevel = Math.max(1, Math.round(Math.fround((5 + 2 * Math.max(0, armor.level)) * Math.fround(power))))
          ctx.plantEarthrootArmor(target as unknown as PlantChar, armorLevel)
          ctx.emit('buff', source, target, { action: 'glyph-entanglement', shake: SHAKE_ENTANGLE, earth: true }, source.pos, target.pos)
        }
      }
      else if (armor && glyph === 'stasis' && source.kind === 'mob' && ctx.random.Int(4) === 0) {
        const mob = source as Mutable<MobState>
        mob.rooted = true
        mob.rootedTurns = Math.max(mob.rootedTurns ?? 0, 3)
        ctx.emit('buff', source, target, { action: 'glyph-stasis' }, source.pos, target.pos)
      }
      else if (armor && glyph === 'repulsion' && source.kind === 'mob') {
        const dx = Math.sign(source.pos % ctx.map().width - target.pos % ctx.map().width)
        const dy = Math.sign(Math.floor(source.pos / ctx.map().width) - Math.floor(target.pos / ctx.map().width))
        const destination = source.pos + dx + dy * ctx.map().width
        if (destination >= 0 && destination < ctx.map().passable.length && ctx.map().passable[destination] && !ctx.occupied().includes(destination)) {
          ctx.move(source as Mutable<MobState>, destination)
          ctx.emit('buff', source, target, { action: 'glyph-repulsion' }, source.pos, target.pos)
        }
      }
    }
    if (target.typeId === 'mob:yog') ctx.yogPostDamage(target as Mutable<MobState>, previousHp)
    if (target.typeId === 'mob:dm300' && target.hp > 0) {
      const dm = target as Mutable<MobState>
      const total = 2
      const activated = dm.dm300Phase ?? 0
      // `DM300.damage`: HT/3 * (2 - pylonsActivated) on normal difficulty.
      const threshold = Math.floor(target.ht / 3) * (2 - activated)
      if (!dm.dm300Supercharged && activated < total && threshold > 0 && target.hp <= threshold) {
        target.hp = threshold
        dm.dm300Phase = activated + 1
        dm.dm300Supercharged = true
        dm.dm300Cooldown = ctx.random.NormalIntRange(5, 9)
        ctx.activatePylons(dm)
        ctx.spend(dm, 3)
        ctx.emit('buff', dm, ctx.w.hero, {
          action: dm.dm300Phase === 1 ? 'dm300-phase' : 'dm300-phase-2',
          invulnerable: true, pylonsActivated: dm.dm300Phase,
        }, dm.pos, ctx.w.hero.pos)
        ctx.emit('buff', dm, ctx.w.hero, { action: 'dm300-charging', pylons: dm.dm300Phase }, dm.pos, ctx.w.hero.pos)
      }
    }
    if (target.typeId === 'mob:dwarf-king') ctx.dwarfKingPostDamage(target as Mutable<MobState>, previousHp)
    // BrightFist/DarkFist half-HP teleport and death flash run after the hit.
    if (ctx.isYogFist(target.typeId)) ctx.yogFistPostDamage(target as Mutable<MobState>, previousHp)
    if (target.typeId === 'mob:tengu') {
      const tengu = target as Mutable<MobState>
      const state = ctx.prisonFightState()
      // `Tengu.damage`: int division, and a hit can never cross more than one
      // of the eight HP brackets.
      const bracket = Math.max(1, Math.floor(target.ht / 8))
      const currentBracket = Math.floor(previousHp / bracket)
      if (target.hp <= (currentBracket - 1) * bracket) target.hp = (currentBracket - 1) * bracket + 1
      const newBracket = Math.floor(target.hp / bracket)
      if (state === 'fight_start' && target.hp <= Math.floor(target.ht / 2)) {
        target.hp = Math.floor(target.ht / 2)
        tengu.tenguPhase = 1
        ctx.beginTenguPause()
        ctx.emit('buff', tengu, ctx.w.hero, { action: 'tengu-phase', arena: 'pause' }, tengu.pos, ctx.w.hero.pos)
      } else if (state === 'fight_start' && target.hp < previousHp && newBracket !== currentBracket) {
        ctx.tenguPhaseOneJump(tengu)
      } else if (state === 'arena' && target.hp === 0) {
        ctx.finishTenguFight()
        ctx.emit('buff', tengu, ctx.w.hero, { action: 'tengu-defeated' }, tengu.pos, ctx.w.hero.pos)
      } else if (state === 'arena' && target.hp < previousHp && newBracket !== currentBracket && (tengu.tenguJumps ?? 0) < 4) {
        ctx.tenguArenaJump(tengu)
      }
    }
    if (target.kind === 'hero') {
      // Facts only: `Hero.damage` (Hero.java:1689-1710) derives the flash
      // intensity from the pre/post pool, and `audio-cues.ts` derives the cue.
      ctx.emit('damage', source, target, {
        amount, absorbed, thorns,
        hp: target.hp, ht: target.ht, shielding: target.shielding,
        hpBefore: previousHp, shieldingBefore: previousShielding,
        // `GrimTrap.java:117` plays `CURSED` from inside the missile callback,
        // i.e. after this damage landed on the hero; the fact is the source tag.
        ...(options.sourceBuff ? { sourceBuff: options.sourceBuff } : {}),
        ...(options.noBlock ? { noBlock: true } : {}),
        ...(options.hitReason ? { hitReason: options.hitReason } : {}),
        ...(options.deferred !== undefined ? { deferred: options.deferred } : {}),
      })
    } else {
      // `Char.damage` picks the floating-text icon from the damage source, so
      // mobs keep the same source tag the hero branch already carries.
      ctx.emit('damage', source, target, {
        amount, absorbed, thorns,
        ...(options.sourceBuff ? { sourceBuff: options.sourceBuff } : {}),
        // `Char.java:1031-1037`: armour-piercing sources show the no-block icon.
        ...(options.noBlock ? { noBlock: true } : {}),
        ...(options.hitReason ? { hitReason: options.hitReason } : {}),
        ...(options.deferred !== undefined ? { deferred: options.deferred } : {}),
      })
    }
    if (target.hp === 0 && isBruteType(target.typeId) && beginBruteRage(target as Mutable<MobState>)) {
      const brute = target as Mutable<MobState>
      // `Brute.java:104-107` / `ArmoredBrute.java:60-63` float `HT/2` even
      // though the ShieldBuff itself is set to `HT/2 + 4` (+1 armored).
      ctx.emit('buff', brute, null, { action: 'brute-rage', amount: Math.trunc(brute.ht / 2), shielding: brute.shielding })
      // `triggerEnrage` calls `spend(TICK)` in the same actor turn.
      ctx.spend(brute, 1)
    } else if (target.hp === 0 && target.shielding === 0) {
      if (target.kind === 'mob' && source?.kind === 'hero') {
        const haste = pointsInTalent(ctx.w.hero.talents, 'lethal-haste')
        if (haste > 0 && (ctx.w.hero.lethalHasteCooldown ?? 0) <= ctx.w.scheduler.now) {
          ctx.prolongBuff(ctx.w.hero, 'haste', 2 + 2 * haste)
          ;(ctx.w.hero as Mutable<HeroState>).lethalHasteCooldown = ctx.w.scheduler.now + 100
          ctx.emit('buff', ctx.w.hero, null, { action: 'lethal-haste', turns: 2 + 2 * haste }, ctx.w.hero.pos, target.pos)
        }
        const points = pointsInTalent(ctx.w.hero.talents, 'lethal-momentum')
        if (points > 0 && ctx.random.Float() < Math.fround(0.34 + 0.33 * Math.min(2, points))) {
          ;(ctx.w.hero as Mutable<HeroState>).lethalMomentum = true
          ctx.emit('buff', ctx.w.hero, null, { action: 'lethal-momentum' }, ctx.w.hero.pos, target.pos)
        }
      }
      // `Badges.validateDeathFromEnemyMagic`: validated at the specific magic
      // attack sites (DM100 zap, Eye death gaze, Yog rays, sentry zap).
      if (target.kind === 'hero' && isEnemyMagicDeathSource(options.sourceBuff)) {
        ctx.unlockRunBadges(['badge:death-from-enemy-magic'])
      }
      ctx.die(target)
    }
    if (thorns > 0 && source && source.active) damageImpl(ctx, source as Mutable<CharState>, thorns, target)
  }