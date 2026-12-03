/**
 * Save codecs, validation registry and save envelope — extracted from `engine.ts`.
 *
 * Data and pure helpers only; no Engine instance is involved.
 */
import { RuleError, type ValidationRegistry, requireRule, CONTENT_VERSION, ENGINE_VERSION } from './validation'
import { type ComponentState, type WorldState, type SaveEnvelope, SAVE_FORMAT, CONTRACT_VERSION, UPSTREAM_COMMIT, type ContentId } from './contracts'
import { WELL_FED_COMPONENT_ID, readWellFedData, WELL_FED_ACTOR_TYPE_ID } from './well-fed'
import { isChallengeStateComponent } from './challenges'
import { CHAMPION_STATE_COMPONENT, SWARM_SEEN_COMPONENT, type EngineDependencies, dependencies } from './engine'
import { MAGIC_IMMUNE_COMPONENT_ID, readMagicImmuneComponent } from './magic-immunity'
import { CHALLENGE_ARENA_COMPONENT_ID, readChallengeArenaData, DREAD_COMPONENT_ID, readDreadData, TERROR_COMPONENT_ID, readTerrorData, FORESIGHT_COMPONENT_ID, readForesightData, ARTIFACT_RECHARGE_COMPONENT_ID, readArtifactRechargeData, PRISMATIC_GUARD_COMPONENT_ID, readPrismaticGuardData } from './exotic-scrolls'
import { AGGRESSION_COMPONENT_ID, CORROSION_COMPONENT, REGROWTH_CHARGES_COMPONENT, MAGIC_CHARGE_COMPONENT, ROCK_ARMOR_COMPONENT, TRANSFUSION_FREE_COMPONENT, WARD_COMPONENT, EARTH_GUARDIAN_COMPONENT, isGhostQuestComponentData, PLANT_SEED_DECK_COMPONENT, PLANT_TIME_BUBBLE_COMPONENT, PLANT_EARTHROOT_ARMOR_COMPONENT, PLANT_SUNGRASS_HEALTH_COMPONENT } from './engine-constants'
import { comboFromSave } from './gladiator'
import { PLANT_SEED_DECK_ORDER, decodeTimeBubble } from './plants'
import { ASCENSION_BUFF_CONTENT_IDS, isAscensionComponent } from './engine-ascension'
import { isSurvivalComponent } from './survival'
import { validateRunBadgeComponent } from './badge-triggers'
import { type BonesLootDescriptor, resolveBonesLoot } from './bones'
import { type ItemDefinition } from './content'
import { SACRIFICIAL_MARKED_COMPONENT_TYPE, validateSacrificialMarkedComponent } from './sacrificial-fire'
import { LOST_INVENTORY_COMPONENT_ID, validateLostInventoryComponent } from './ankh'
import { JOURNAL_COMPONENT_ID, validateJournalComponent } from './journal-state'
import { NOTES_COMPONENT_ID, validateNotesComponent } from './notes'
import { UPGRADED_SETS_COMPONENT_ID, validateUpgradedSetsComponent } from './upgraded-sets'
import { DOOM_COMPONENT_ID, readDoomState } from './doom'
import { BRAWLERS_STANCE_ACTOR_TYPE_ID, BRAWLERS_STANCE_COMPONENT_TYPE_ID, readBrawlersStanceComponent } from './brawlers-stance'
import { MONK_UNARMED_ABILITY_ACTOR_TYPE_ID, MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID, readMonkUnarmedAbilityComponent } from './monk-unarmed-ability'

export const errorResult = (error: unknown): { ok: false; error: ReturnType<RuleError['toJSON']> } => ({ ok: false, error: error instanceof RuleError ? error.toJSON() : { code: 'unimplemented', message: error instanceof Error ? error.message : String(error), details: {} } })

export const builtinCodecs = (c: ComponentState): boolean => {
  // `engine:notes` owns a versioned codec: v1 (landmarks only) saves are read
  // as v2, so it validates before the v1-only generic guard below.
  if (c.typeId === NOTES_COMPONENT_ID) return validateNotesComponent(c as { typeId: string; version: number; data: Record<string, unknown> })
  if (c.typeId === UPGRADED_SETS_COMPONENT_ID) return validateUpgradedSetsComponent(c)
  if (c.typeId === BRAWLERS_STANCE_COMPONENT_TYPE_ID) return readBrawlersStanceComponent(c) !== null
  if (c.typeId === MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID) return readMonkUnarmedAbilityComponent(c) !== null
  if (c.version !== 1) return false
  const d = c.data
  if (c.typeId === 'engine:experimental') return d.label === 'experimental' && Array.isArray(d.differences) && d.differences.every(v => typeof v === 'string')
  if (c.typeId === 'engine:floor-clock') return typeof d.pausedAt === 'number' && Number.isFinite(d.pausedAt)
  if (c.typeId === WELL_FED_COMPONENT_ID) return readWellFedData(c as { typeId: string; version: number; data: Record<string, unknown> }) !== null
  if (c.typeId === 'engine:mining-respawner') return typeof d.ownerLevelId === 'string' && ['crystal', 'gnoll'].includes(String(d.quest)) && typeof d.initialized === 'boolean' && Array.isArray(d.rooms) && d.rooms.length > 0 && d.rooms.every(room => room !== null && typeof room === 'object' && !Array.isArray(room) && typeof room.type === 'string' && ['left', 'top', 'right', 'bottom'].every(key => Number.isSafeInteger(room[key])))
  // `Dungeon.challenges` systems codec (challenges.ts owns the mask bounds).
  if (c.typeId === 'engine:challenges') return isChallengeStateComponent(c)
  // Per-save `journal/Document` page states (journal-state.ts owns the registry).
  if (c.typeId === JOURNAL_COMPONENT_ID) return validateJournalComponent(c as { typeId: string; version: number; data: Record<string, unknown> })
  if (c.typeId === CHAMPION_STATE_COMPONENT) return typeof d.mobsToChampion === 'number' && Number.isFinite(d.mobsToChampion)
  if (c.typeId === SWARM_SEEN_COMPONENT) return typeof d.seenAt === 'number' && Number.isFinite(d.seenAt)
  // Exotic scroll batch buff codecs (items/scrolls/exotic/*).
  if (c.typeId === MAGIC_IMMUNE_COMPONENT_ID) return readMagicImmuneComponent(c) !== null
  if (c.typeId === CHALLENGE_ARENA_COMPONENT_ID) return readChallengeArenaData(d) !== null
  if (c.typeId === DREAD_COMPONENT_ID) return readDreadData(d) !== null
  if (c.typeId === TERROR_COMPONENT_ID) return readTerrorData(d) !== null
  if (c.typeId === FORESIGHT_COMPONENT_ID) return readForesightData(d) !== null
  if (c.typeId === ARTIFACT_RECHARGE_COMPONENT_ID) return readArtifactRechargeData(d) !== null
  if (c.typeId === PRISMATIC_GUARD_COMPONENT_ID) return readPrismaticGuardData(d) !== null
  // `StoneOfAggression.Aggression`: FlavourBuff cooldown stored as float turns.
  if (c.typeId === AGGRESSION_COMPONENT_ID) return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number.isFinite(d.left) && d.left > 0
  // `SacrificialFire.Marked`: FlavourBuff with DURATION 2 (remaining turns).
  if (c.typeId === SACRIFICIAL_MARKED_COMPONENT_TYPE) return validateSacrificialMarkedComponent(c as { typeId: string; version: number; data: Record<string, unknown> })
  // Unblessed-ankh LostInventory: versioned equipment slot -> item id mapping.
  if (c.typeId === LOST_INVENTORY_COMPONENT_ID) return validateLostInventoryComponent(c as { typeId: string; version: number; data: Record<string, unknown> })
  if (c.typeId === 'engine:bleeding') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0
  // `MagicalSleep` has no timer: it detaches on wake-up or damage.
  if (c.typeId === 'engine:magical-sleep') return Number.isSafeInteger(d.targetId)
  // `CorpseDust.DustGhostSpawner`: target hero + accumulated spawn power.
  if (c.typeId === 'engine:dust-ghost-spawner') return Number.isSafeInteger(d.targetId)
    && typeof d.spawnPower === 'number' && Number.isFinite(d.spawnPower) && d.spawnPower >= 0
  // Healing.java fields: `left`/`percent`/`flat` (and the pre-v4.0 vial level).
  // Saves written before the Healing extension only carry targetId+left; the
  // missing percent/flat keep the legacy 25%-of-left tick (see buffTurn).
  if (c.typeId === 'engine:healing') return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.left) && Number(d.left) > 0
    && (d.percent === undefined || (typeof d.percent === 'number' && Number.isFinite(d.percent) && d.percent >= 0))
    && (d.flat === undefined || (Number.isSafeInteger(d.flat) && Number(d.flat) >= 0))
    && (d.vialLevel === undefined || (Number.isSafeInteger(d.vialLevel) && Number(d.vialLevel) >= -1))
  if (c.typeId === 'engine:ooze') return Number.isSafeInteger(d.targetId) && Number.isInteger(d.left) && Number(d.left) > 0 && typeof d.acted === 'boolean'
  if (c.typeId === 'engine:hex') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number(d.left) > 0
  if (c.typeId === 'engine:haste') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number(d.left) > 0
  if (c.typeId === 'engine:charm') return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.charmerId) && typeof d.left === 'number' && Number(d.left) > 0
    && (d.ignoreHeroAllies === undefined || typeof d.ignoreHeroAllies === 'boolean')
    && (d.ignoreNextHit === undefined || typeof d.ignoreNextHit === 'boolean')
  if (c.typeId === 'engine:illuminated') return Number.isSafeInteger(d.targetId)
  // `Light` (Torch): targetId plus remaining float turns (DURATION 250).
  if (c.typeId === 'engine:gnoll-rockfall') return Number.isSafeInteger(d.targetId) && Array.isArray(d.cells) && d.cells.every(cell => Number.isSafeInteger(cell) && Number(cell) >= 0)
  if (c.typeId === 'engine:light') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number.isFinite(d.left) && d.left > 0
  if (c.typeId === 'engine:combo') {
    if (!Number.isSafeInteger(d.targetId)) return false
    try { comboFromSave(d); return true } catch { return false }
  }
  if (c.typeId === 'engine:parry-tracker') return Number.isSafeInteger(d.targetId) && typeof d.parried === 'boolean'
  if (c.typeId === 'engine:riposte-tracker') return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.enemyId)
  if (c.typeId === 'engine:momentum') return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.stacks) && Number(d.stacks) >= 0 && Number(d.stacks) <= 10 && Number.isSafeInteger(d.freerunTurns) && Number(d.freerunTurns) >= 0 && Number.isSafeInteger(d.freerunCooldown) && Number(d.freerunCooldown) >= 0
  if (c.typeId === 'engine:holy-weapon' || c.typeId === 'engine:holy-ward' || c.typeId === 'engine:guiding-light-cooldown' || c.typeId === 'engine:divine-sense') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0
  // `Slow`/`Paralysis`: FlavourBuff timers, `Buff.append` duration in turns.
  if (c.typeId === 'engine:slow' || c.typeId === 'engine:paralysis') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number.isFinite(d.left) && d.left > 0
  // `Doom`: a permanent marker with no timer at all.
  if (c.typeId === DOOM_COMPONENT_ID) return readDoomState(d) !== null
  // ShieldOfLightTracker: the carrier (`targetId`) plus the stored enemy id
  // (`object`, upstream's saved `object` int; 0 is upstream's default).
  if (c.typeId === 'engine:shield-of-light') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0 && Number.isSafeInteger(d.object) && Number(d.object) >= 0
  // `LifeLink`: the carrier (`targetId`), remaining turns and the linked
  // character id in `object`. `LifeLinkSpellBuff` only has the carrier + turns.
  if (c.typeId === 'engine:life-link') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0 && Number.isSafeInteger(d.object) && Number(d.object) >= 0
  if (c.typeId === 'engine:life-link-spell') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0
  // `BeamingRayBoost.object`: 0/absent when the cast found no enemy.
  if (c.typeId === 'engine:beaming-ray-boost') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0 && (d.object === undefined || (Number.isSafeInteger(d.object) && Number(d.object) >= 0))
  if (c.typeId === 'engine:power-buff') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0
  // `Stasis.StasisBuff`: hero carrier + remaining turns + dormant ally id.
  if (c.typeId === 'engine:stasis') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && d.left > 0 && Number.isSafeInteger(d.stasisAllyId)
  if (c.typeId === 'engine:poison' || c.typeId === 'engine:burning' || c.typeId === 'engine:weakness' || c.typeId === 'engine:vulnerable' || c.typeId === 'engine:cripple' || c.typeId === 'engine:drowsy' || c.typeId === 'engine:blindness' || c.typeId === 'engine:chill' || c.typeId === 'engine:frost' || c.typeId === 'engine:amok' || c.typeId === 'engine:vertigo' || c.typeId === 'engine:daze') return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number(d.left) > 0
  // `Kinetic.ConservedDamage`: preserved damage decays every tick.
  if (c.typeId === 'engine:conserved-damage') return Number.isSafeInteger(d.targetId) && typeof d.preserved === 'number' && Number.isFinite(d.preserved) && Number(d.preserved) >= 0
  // `Corrosion`: damage is a float (`set` never lowers it) and left is float turns.
  if (c.typeId === CORROSION_COMPONENT) {
    return Number.isSafeInteger(d.targetId) && typeof d.damage === 'number' && Number.isFinite(d.damage) && d.damage >= 1
      && typeof d.left === 'number' && Number.isFinite(d.left) && d.left > 0
      && (d.source === null || d.source === undefined || typeof d.source === 'string')
  }
  // `WandOfRegrowth.storeInBundle`: totChrgUsed + chargesOverLimit.
  if (c.typeId === REGROWTH_CHARGES_COMPONENT) {
    return Number.isSafeInteger(d.total) && Number(d.total) >= 0
      && Number.isSafeInteger(d.over) && Number(d.over) >= 0
  }
  // `WandOfMagicMissile.MagicCharge`: the upgraded wand level and the float
  // FlavourBuff timer (`wandJustApplied` is runtime-only upstream too).
  if (c.typeId === MAGIC_CHARGE_COMPONENT) {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.level) && Number(d.level) >= 0
      && typeof d.left === 'number' && Number.isFinite(d.left) && d.left > 0
  }
  // `WandOfLivingEarth.RockArmor`: wandLevel, current armor, powerOfManyTurns.
  if (c.typeId === ROCK_ARMOR_COMPONENT) {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.wandLevel) && Number(d.wandLevel) >= 0
      && Number.isSafeInteger(d.armor) && Number(d.armor) >= 0
      && typeof d.powerOfManyTurns === 'number' && Number.isFinite(d.powerOfManyTurns) && d.powerOfManyTurns >= 0
  }
  // `WandOfTransfusion.storeInBundle`: the free-staff-use flag.
  if (c.typeId === TRANSFUSION_FREE_COMPONENT) return typeof d.free === 'boolean'
  // `WandOfWarding.Ward`: tier / wandLevel / totalZaps.
  if (c.typeId === WARD_COMPONENT) {
    return Number.isSafeInteger(d.tier) && Number(d.tier) >= 1 && Number(d.tier) <= 6
      && Number.isSafeInteger(d.wandLevel)
      && Number.isSafeInteger(d.totalZaps) && Number(d.totalZaps) >= 0
  }
  // `WandOfLivingEarth.EarthGuardian`: saved defenseSkill / wandLevel.
  if (c.typeId === EARTH_GUARDIAN_COMPONENT) {
    return Number.isSafeInteger(d.wandLevel) && Number.isSafeInteger(d.defenseSkill) && Number(d.defenseSkill) >= 0
  }
  if (c.typeId === 'quest:sad-ghost') return isGhostQuestComponentData(d)
  if (c.typeId === 'quest:ghost-enemy') return Number.isSafeInteger(d.ghostId) && Number(d.ghostId) > 0 && (d.type === 1 || d.type === 2 || d.type === 3)
  // `Generator.Category.SEED` deck (plants.ts owns the classes/weights).
  if (c.typeId === PLANT_SEED_DECK_COMPONENT) {
    return (d.seed === null || (typeof d.seed === 'string' && /^-?\d+$/.test(d.seed)))
      && Number.isSafeInteger(d.dropped) && Number(d.dropped) >= 0
      && Array.isArray(d.probs) && d.probs.length === PLANT_SEED_DECK_ORDER.length
      && d.probs.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)
  }
  // `Swiftthistle.TimeBubble` stores left+presses on the carrier's components.
  if (c.typeId === PLANT_TIME_BUBBLE_COMPONENT) {
    try { decodeTimeBubble({ version: c.version, left: d.left, presses: d.presses }); return true } catch { return false }
  }
  if (c.typeId === PLANT_EARTHROOT_ARMOR_COMPONENT) {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.pos) && Number(d.pos) >= 0
      && Number.isSafeInteger(d.level) && Number(d.level) > 0
  }
  // `Sungrass.Health` float fields (`pos`/`partialHeal`/`level`).
  if (c.typeId === PLANT_SUNGRASS_HEALTH_COMPONENT) {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.pos) && Number(d.pos) >= 0
      && typeof d.partialHeal === 'number' && Number.isFinite(d.partialHeal) && d.partialHeal >= 0
      && Number.isSafeInteger(d.level) && Number(d.level) >= 0
  }
  if (c.typeId === 'engine:fire-imbue' || c.typeId === 'engine:frost-imbue' || c.typeId === 'engine:toxic-imbue' || c.typeId === 'engine:adrenaline-surge') {
    return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number(d.left) > 0
      && ((c.typeId !== 'engine:adrenaline-surge') || (Number.isSafeInteger(d.boost) && Number.isSafeInteger(d.interval) && Number(d.interval) > 0))
  }
  // `AdrenalineDart` -> Adrenaline (10 turns) and `HolyDart` -> Bless (30
  // turns): pure FlavourBuff timers, stored on the target's buff actor.
  if (c.typeId === 'engine:adrenaline' || c.typeId === 'engine:bless') {
    return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number.isFinite(d.left) && Number(d.left) > 0
  }
  // `WandOfLightning.LightningCharge`: FlavourBuff DURATION 10, float turns.
  if (c.typeId === 'engine:frost-delay') {
    return Number.isSafeInteger(d.targetId) && typeof d.frostTurns === 'number' && Number(d.frostTurns) > 0 && typeof d.left === 'number'
  }
  // `Degrade`: the 30-turn debuff has no payload beyond its timer.
  if (c.typeId === 'engine:degrade') {
    return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number.isFinite(d.left) && Number(d.left) > 0
  }
  if (c.typeId === 'engine:bwave-on-hit-tracker') {
    return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number(d.left) > 0
  }
  if (c.typeId === 'engine:lightning-charge') {
    return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number.isFinite(d.left) && Number(d.left) > 0
  }
  // ElixirOfAquaticRejuvenation.AquaHealing: an int heal pool.
  if (c.typeId === 'engine:aqua-healing') {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.left) && Number(d.left) > 0
  }
  // ElixirOfArcaneArmor.ArcaneArmor: level and the 80-turn interval.
  if (c.typeId === 'engine:arcane-armor') {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.level) && Number(d.level) > 0
      && Number.isSafeInteger(d.interval) && Number(d.interval) > 0
  }
  // ElixirOfFeatherFall.FeatherBuff: remaining fall budget.
  if (c.typeId === 'engine:feather-fall') {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.left) && Number(d.left) > 0
  }
  // ElixirOfMight.HTBoost: remaining levels and the currently applied HT delta.
  if (c.typeId === 'engine:ht-boost') {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.left) && Number(d.left) > 0
      && Number.isSafeInteger(d.boost) && Number(d.boost) >= 0
  }
  // Exotic potion FlavourBuffs: Stamina (100), MagicalSight (50).
  if (c.typeId === 'engine:stamina' || c.typeId === 'engine:magical-sight') {
    return Number.isSafeInteger(d.targetId) && typeof d.left === 'number' && Number.isFinite(d.left) && Number(d.left) > 0
  }
  // `Barkskin`: level is the flat armor, left the 50-turn interval.
  if (c.typeId === 'engine:barkskin') {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.level) && Number(d.level) > 0
      && typeof d.left === 'number' && Number.isFinite(d.left) && Number(d.left) > 0
  }
  // `Barrier.partialLostShield`: the shield itself stays in HeroState.shielding.
  if (c.typeId === 'engine:barrier') {
    return Number.isSafeInteger(d.targetId) && typeof d.partialLostShield === 'number' && Number.isFinite(d.partialLostShield) && Number(d.partialLostShield) >= 0
  }
  // `DivineInspirationTracker`: a permanent boolean[5] with no timer.
  if (c.typeId === 'engine:divine-inspiration') {
    return Number.isSafeInteger(d.targetId) && Array.isArray(d.tiers)
      && d.tiers.length <= 4 && d.tiers.every(tier => Number.isSafeInteger(tier) && Number(tier) >= 1 && Number(tier) <= 4)
      && new Set(d.tiers).size === d.tiers.length
  }
  // `Paralysis.ParalysisResist`: an accumulated damage pool, no timer.
  if (c.typeId === 'engine:paralysis-resist') {
    return Number.isSafeInteger(d.targetId) && Number.isSafeInteger(d.damage) && Number(d.damage) >= 0
  }
  return false
}

export function registry(dep: EngineDependencies): ValidationRegistry {
  return { contentIds: new Set([...dep.contentIds, 'actor:mining-respawner', 'buff:healing', 'buff:bleeding', 'buff:ooze', 'buff:poison', 'buff:burning', 'buff:weakness', 'buff:vulnerable', 'buff:cripple', 'buff:blindness', 'buff:chill', 'buff:frost', 'buff:slow', 'buff:paralysis', 'buff:doom', 'buff:charm', 'buff:hex', 'buff:haste', 'buff:amok', 'buff:vertigo', 'buff:daze', 'buff:drowsy', 'buff:magical-sleep', 'buff:dust-ghost-spawner', 'buff:earthroot-armor', 'buff:sungrass-health', 'buff:fire-imbue', 'buff:frost-imbue', 'buff:toxic-imbue', 'buff:adrenaline-surge', 'buff:hunger', 'buff:regeneration', 'buff:warrior-shield', 'buff:locked-floor', 'buff:illuminated', 'buff:light', 'buff:holy-weapon', 'buff:holy-ward', 'buff:guiding-light-cooldown', 'buff:shield-of-light', 'buff:life-link', 'buff:life-link-spell', 'buff:power-buff', 'buff:beaming-ray-boost', 'buff:stasis', 'engine:stasis', 'buff:divine-sense', 'engine:divine-sense', 'buff:momentum', 'buff:combo', 'buff:parry-tracker', 'buff:riposte-tracker', 'buff:corrosion', 'buff:stamina', 'buff:magical-sight', 'buff:barkskin', 'buff:barrier', 'buff:aqua-healing', 'buff:arcane-armor', 'buff:feather-fall', 'buff:ht-boost', 'buff:divine-inspiration', 'buff:magic-immune', 'buff:challenge-arena', 'buff:dread', 'buff:terror', 'buff:foresight', 'buff:artifact-recharge', 'buff:prismatic-guard', 'buff:magic-charge', 'buff:conserved-damage', 'buff:rock-armor', 'buff:aggression', 'buff:adrenaline', 'buff:bless', 'buff:lightning-charge', 'engine:lightning-charge', 'buff:frost-delay', 'engine:frost-delay', 'buff:bwave-on-hit-tracker', 'engine:bwave-on-hit-tracker', 'buff:degrade', 'engine:degrade', 'buff:gnoll-rockfall', 'buff:sacrificial-marked', 'buff:paralysis-resist', 'engine:paralysis-resist', BRAWLERS_STANCE_ACTOR_TYPE_ID, BRAWLERS_STANCE_COMPONENT_TYPE_ID, MONK_UNARMED_ABILITY_ACTOR_TYPE_ID, MONK_UNARMED_ABILITY_COMPONENT_TYPE_ID, WELL_FED_ACTOR_TYPE_ID, ...ASCENSION_BUFF_CONTENT_IDS]), validateComponent: c => builtinCodecs(c) || isSurvivalComponent(c) || isAscensionComponent(c) || validateRunBadgeComponent(c) || dep.validateComponent(c) }
}

export function needDependencies(): EngineDependencies {
  requireRule(dependencies, 'unimplemented', 'Formal content/generation/grid providers have not been installed; no fixture fallback')
  return dependencies
}

export function envelope(world: WorldState): SaveEnvelope {
  return { format: SAVE_FORMAT, schemaVersion: CONTRACT_VERSION, upstreamCommit: UPSTREAM_COMMIT, contentVersion: CONTENT_VERSION, engineVersion: ENGINE_VERSION, runId: world.runId,
    payload: { world, acceptedCommandIds: [], nextEventSequence: 1, nextRequestSequence: 1, nextItemSequence: 1, nextLogSequence: 1 } }
}

/**
 * \`Bones.get\` descriptor normalization: the hero-class remains item plus the
 * stored item, with curse/+3/levelKnown rules from its content definition.
 */
export function resolveBonesDescriptors(dep: EngineDependencies, record: import('./bones').BonesIncoming, depth: number, branch: number): readonly BonesLootDescriptor[] | null {
  const descriptors = resolveBonesLoot(record, depth, branch)
  if (!descriptors) return null
  return descriptors.map((descriptor, index) => {
    if (index === 0) return descriptor
    const definition = dep.definitions.get(descriptor.typeId as ContentId) as ItemDefinition | undefined
    if (!definition || definition.kind !== 'item') throw new RuleError('unimplemented', `Bones item ${descriptor.typeId} is not registered`)
    if (!definition.upgradable) return descriptor
    const missile = definition.weapon?.weaponClass === 'missile'
    return {
      ...descriptor,
      level: Math.min(3, descriptor.level ?? 0),
      ...(missile ? { levelKnown: true } : { cursed: true, cursedKnown: true, levelKnown: false }),
    }
  })
}
